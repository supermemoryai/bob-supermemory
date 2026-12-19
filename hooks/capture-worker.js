const fs = require('node:fs');
const { AGENT_SUPPORTING_CONTEXT, client } = require('./lib/api');
const {
  clearRecallCache,
  hasOpeningPrompt,
  rememberOpeningPrompt,
} = require('./lib/dedupe');
const { redactSecrets } = require('./vendor/core.cjs');
const { readRawDelta, withSessionLock } = require('./lib/session');
const { formatSession } = require('./lib/session-format');
const {
  getNamespace,
  getProjectIdentity,
  getProjectName,
} = require('./lib/container-tag');
const { loadProjectConfig } = require('./lib/project-config');
const {
  loadSettings,
  getAuthToken,
  getBaseUrl,
  debugLog,
} = require('./lib/settings');
const { getUserFriendlyError } = require('./lib/error-helpers');
const { saveLastSession } = require('./lib/last-session');
const {
  clearCaptureNotice,
  readState,
  writeCaptureNotice,
  writeState,
} = require('./lib/session-state');

const CAPTURE_TIMEOUT_MS = 25000;
const UPLOAD_RESERVE_MS = 10000;
// Stop can fire a beat before the last assistant row is flushed to bob.db.
const SETTLE_MS = 250;

async function runCapture(job) {
  const deadline = Date.now() + CAPTURE_TIMEOUT_MS;
  const settings = loadSettings();
  const sessionId = job.sessionId;
  const cwd = job.cwd || process.cwd();
  if (!job.untilMessageId) {
    debugLog(settings, 'Capture skipped; job has no Stop snapshot');
    return;
  }
  const projectConfig = loadProjectConfig(cwd);

  let apiKey;
  try {
    apiKey = await getAuthToken(cwd, projectConfig);
  } catch {
    return;
  }

  const namespace = getNamespace(cwd);
  const baseUrl = getBaseUrl();
  const api = client(baseUrl, apiKey);
  const metadata = {
    type: 'session_turn',
    project: getProjectName(cwd),
    sm_project_id: getProjectIdentity(cwd),
    sm_scope: 'personal',
    sm_capture_mode: 'automatic',
    timestamp: new Date().toISOString(),
  };
  const captured = readState(sessionId, 'capture')?.count || 0;
  const dedupeScope = [baseUrl, apiKey, namespace].join('\n');
  const isKnownOpeningPrompt = settings.dedupeOpeningPrompt
    ? (text) => hasOpeningPrompt(dedupeScope, text, sessionId)
    : null;

  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

  const acquired = await withSessionLock(
    sessionId,
    deadline - UPLOAD_RESERVE_MS,
    async () => {
      const session = readRawDelta(sessionId, {
        destination: `${baseUrl}\n${namespace}`,
        lastAssistantMessage: job.lastAssistantMessage,
        untilMessageId: job.untilMessageId,
        captureSubagents: settings.captureSubagents,
        isKnownOpeningPrompt,
      });
      if (session && !session.raw) session.commit();
      if (!session?.raw) {
        writeState(sessionId, 'capture', {
          status: 'no_content',
          count: captured,
        });
        debugLog(settings, 'No new content to save');
        return;
      }
      writeState(sessionId, 'capture', {
        status: 'saving',
        count: captured,
      });
      const formatted = formatSession(session.raw);
      if (!formatted) {
        session.commit();
        writeState(sessionId, 'capture', {
          status: 'no_content',
          count: captured,
        });
        debugLog(settings, 'No new content to save');
        return;
      }
      const result = await api.addSession(
        namespace,
        formatted,
        {
          id: sessionId,
          generation: session.generation,
          offset: session.offset,
          supportingContext: AGENT_SUPPORTING_CONTEXT,
          metadata,
        },
        Math.max(0, deadline - Date.now()),
      );
      session.commit();
      clearRecallCache();
      if (
        isKnownOpeningPrompt &&
        session.opening &&
        !session.opening.repeated
      ) {
        rememberOpeningPrompt(dedupeScope, session.opening.text, sessionId);
      }
      writeState(sessionId, 'capture', {
        status: 'saved',
        count: captured + 1,
      });
      clearCaptureNotice();
      try {
        saveLastSession({ id: result.id, containerTag: namespace });
      } catch {}
      debugLog(settings, 'Session sent', {
        bytes: session.raw.length,
        generation: session.generation,
        offset: session.offset,
      });
    },
  );
  if (!acquired) {
    debugLog(settings, 'Capture lock busy; delta left for the next Stop');
  }
}

async function main() {
  const jobFile = process.argv[2];
  if (!jobFile) return;
  try {
    const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
    await runCapture(job);
  } catch (err) {
    const status = err?.status ?? err?.statusCode;
    const friendly = redactSecrets(
      getUserFriendlyError(
        typeof status === 'number'
          ? { status, message: `Supermemory API returned HTTP ${status}.` }
          : err,
      ),
    );
    writeCaptureNotice(friendly);
    writeState(
      JSON.parse(fs.readFileSync(jobFile, 'utf8')).sessionId,
      'capture',
      {
        status: 'error',
      },
    );
  } finally {
    try {
      fs.unlinkSync(jobFile);
    } catch {}
  }
}

if (require.main === module) {
  main();
}

module.exports = { runCapture };
