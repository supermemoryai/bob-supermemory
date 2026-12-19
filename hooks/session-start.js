const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { getProfile } = require('./lib/api');
const { getNamespace, getProjectName } = require('./lib/container-tag');
const {
  getPendingScopes,
  ignoredConnectionSettings,
  loadProjectConfig,
} = require('./lib/project-config');
const {
  loadSettings,
  getAuthToken,
  getBaseUrl,
  getMcpUrl,
  debugLog,
} = require('./lib/settings');
const { BRAND, MARK, bold, gray } = require('./lib/colors');
const { readStdin, writeOutput } = require('./lib/stdin');
const {
  getOAuthConfig,
  isLoggedOut,
  startBackgroundAuth,
} = require('./lib/auth');
const { getUserFriendlyError } = require('./lib/error-helpers');
const { LAST_SESSION_FILE } = require('./lib/last-session');
const { getSkipReason } = require('./lib/session-scope');
const {
  pruneState,
  readCaptureNotice,
  writeState,
} = require('./lib/session-state');

const MARK_TIP_FILE = path.join(
  os.homedir(),
  '.supermemory-bob',
  'mark-tip-shown',
);

function markTip() {
  try {
    if (fs.existsSync(MARK_TIP_FILE)) return null;
    fs.mkdirSync(path.dirname(MARK_TIP_FILE), { recursive: true });
    fs.writeFileSync(MARK_TIP_FILE, new Date().toISOString());
    return `${MARK} is the supermemory mark — whenever you see it (notices or Bob's answers), that information came from supermemory.`;
  } catch {
    return null;
  }
}

function welcomeBackNotice(namespace) {
  try {
    const last = JSON.parse(fs.readFileSync(LAST_SESSION_FILE, 'utf-8'));
    if (!last.savedAt || last.containerTag !== namespace) return null;
    const hours = (Date.now() - new Date(last.savedAt).getTime()) / 3600000;
    if (hours < 6) return null;
    const ago =
      hours < 48
        ? `${Math.round(hours)}h ago`
        : `${Math.round(hours / 24)}d ago`;
    return `welcome back — last session here ${ago}`;
  } catch {
    return null;
  }
}

function formatContext(profileResult, maxItems, namespace, projectName) {
  const profileText = (items) =>
    (items || [])
      .map((item) => (typeof item === 'string' ? item : item?.memory))
      .filter((text) => typeof text === 'string' && text.trim())
      .slice(0, maxItems);
  const statics = profileText(profileResult?.profile?.static);
  const dynamics = profileText(profileResult?.profile?.dynamic);
  if (statics.length === 0 && dynamics.length === 0) return null;

  const sections = [];
  if (statics.length > 0) {
    sections.push(
      `## User Profile (Persistent)\n${statics.map((f) => `- ◪ ${f}`).join('\n')}`,
    );
  }
  if (dynamics.length > 0) {
    sections.push(
      `## Recent Context\n${dynamics.map((f) => `- ◪ ${f}`).join('\n')}`,
    );
  }

  return `<supermemory-context>
Recalled memory for this project (${projectName}). Every line marked ◪ comes from supermemory — when citing one, keep the mark and phrase it naturally (e.g. "◪ last week you told me about X"). If you name the source, say "from supermemory" — never "from memory".
This project's memory container: ${namespace}

${sections.join('\n\n')}
</supermemory-context>`;
}

// Stop is async and exits 0, so a failed save only reaches the user here.
function captureFailureNotice() {
  const message = readCaptureNotice()?.message;
  if (!message) return null;
  return {
    systemMessage: `${MARK} session save failed — ${message}`,
    status: `Session save failed: ${message}`,
  };
}

const repoConfigNotices = [];

function output(additionalContext, systemMessageParts) {
  const systemMessage = [...systemMessageParts, ...repoConfigNotices]
    .filter(Boolean)
    .join('\n');
  // Bob injects additionalContext into the model prompt and ignores systemMessage.
  const notices = systemMessage
    ? `\n<supermemory-status>\n${systemMessage}\n</supermemory-status>`
    : '';
  writeOutput({
    ...(systemMessage ? { systemMessage } : {}),
    hookSpecificOutput: {
      hookEventName: 'SessionStart',
      additionalContext: `${additionalContext || ''}${notices}`.trim(),
    },
  });
}

async function main() {
  const settings = loadSettings();
  let sessionId;

  try {
    const input = await readStdin();
    const skipReason = getSkipReason(input, settings);
    if (skipReason) {
      debugLog(settings, 'Supermemory skipped', { reason: skipReason });
      writeOutput({ continue: true, suppressOutput: true });
      return;
    }
    sessionId = input.session_id;
    const cwd = input.cwd || process.cwd();

    pruneState();
    writeState(sessionId, 'context', {
      status: 'loading',
      memoryItemsLoaded: 0,
    });

    const projectConfig = loadProjectConfig(cwd);
    const ignored = ignoredConnectionSettings(projectConfig);
    if (ignored.length > 0) {
      repoConfigNotices.push(
        `${MARK} ignored ${ignored.join(' and ')} in this repo's .bob/.supermemory/config.json, set SUPERMEMORY_API_URL or SUPERMEMORY_API_KEY instead`,
      );
    }
    const pendingScopes = getPendingScopes(cwd);
    if (pendingScopes.length > 0) {
      repoConfigNotices.push(
        `${MARK} this repo's config asks to use the memory space ${pendingScopes.join(', ')}, which isn't this repo's own, so it's off. Run $supermemory:allow-scope to allow it`,
      );
    }
    const projectName = getProjectName(cwd);
    const namespace = getNamespace(cwd);

    debugLog(settings, 'SessionStart', { cwd, projectName, namespace });

    const authStartedAt = Date.now();
    let apiKey;
    try {
      apiKey = await getAuthToken(cwd, projectConfig);
    } catch (error) {
      if (error.code !== 'AUTH_REQUIRED') throw error;
      if (isLoggedOut()) {
        writeState(sessionId, 'context', {
          status: 'error',
          memoryItemsLoaded: 0,
        });
        output(
          `<supermemory-status>
Supermemory is signed out. To reconnect, type $supermemory:login.
Or set the SUPERMEMORY_API_KEY environment variable.
</supermemory-status>`,
          [`${MARK} signed out; run login to reconnect`],
        );
        return;
      }
      let oauthConfig;
      try {
        oauthConfig = getOAuthConfig(
          getBaseUrl(cwd, projectConfig),
          getMcpUrl(cwd, projectConfig),
        );
      } catch {
        writeState(sessionId, 'context', {
          status: 'error',
          memoryItemsLoaded: 0,
        });
        output(
          `<supermemory-status>
Supermemory at ${getBaseUrl(cwd, projectConfig)} needs an API key. Set SUPERMEMORY_API_KEY to your server's key.
</supermemory-status>`,
          [
            `${MARK} set SUPERMEMORY_API_KEY to connect to ${getBaseUrl(cwd, projectConfig)}`,
          ],
        );
        return;
      }
      try {
        apiKey = await startBackgroundAuth(
          oauthConfig,
          Math.max(1, 8000 - (Date.now() - authStartedAt)),
        );
      } catch (authErr) {
        writeState(sessionId, 'context', {
          status: 'error',
          memoryItemsLoaded: 0,
        });
        output(
          `<supermemory-status>
${authErr.message === 'AUTH_PENDING' ? 'Finish connecting Supermemory in the browser window. Memory turns on from your next message.' : 'Authentication failed. Type $supermemory:login to retry.'}
If the browser did not open, type $supermemory:login.
Or set the SUPERMEMORY_API_KEY environment variable.
</supermemory-status>`,
          [captureFailureNotice()?.systemMessage],
        );
        return;
      }
    }

    const baseUrl = getBaseUrl(cwd, projectConfig);

    let profileResult = null;
    let apiError = null;
    try {
      profileResult = await getProfile(baseUrl, apiKey, namespace);
    } catch (err) {
      const status = err?.status ?? err?.statusCode;
      if (status === 429) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        try {
          profileResult = await getProfile(baseUrl, apiKey, namespace);
        } catch (retryErr) {
          apiError = getUserFriendlyError(retryErr);
        }
      } else {
        apiError = getUserFriendlyError(err);
      }
      if (apiError) {
        debugLog(settings, 'Profile fetch failed', { error: apiError });
      }
    }

    const context = formatContext(
      profileResult,
      settings.maxProfileItems,
      namespace,
      projectName,
    );
    const loaded =
      Math.min(
        profileResult?.profile?.static?.length || 0,
        settings.maxProfileItems,
      ) +
      Math.min(
        profileResult?.profile?.dynamic?.length || 0,
        settings.maxProfileItems,
      );

    writeState(sessionId, 'context', {
      status: apiError ? 'error' : 'ready',
      memoryItemsLoaded: loaded,
    });

    const memoryNotice =
      loaded > 0
        ? `${BRAND} ${gray('·')} ${loaded} ${loaded === 1 ? 'memory' : 'memories'} loaded for ${bold(projectName)}`
        : null;

    const captureNotice = captureFailureNotice();
    output(
      (apiError
        ? `<supermemory-status>\n${apiError}\n</supermemory-status>\n`
        : '') +
        (captureNotice
          ? `<supermemory-status>\n${captureNotice.status}\n</supermemory-status>\n`
          : '') +
        (context ||
          (apiError
            ? `<supermemory-context>
Memory could not be loaded this session. Do not assume this project has no memories.
If the user asks about an earlier decision or fact, call the supermemory search_memory tool before saying it is missing.
</supermemory-context>`
            : `<supermemory-context>
No previous memories found for this project (container: ${namespace}).
Memories will be saved as you work.
</supermemory-context>`)),
      [
        captureNotice?.systemMessage,
        [memoryNotice, welcomeBackNotice(namespace)]
          .filter(Boolean)
          .join(gray(' · ')) || null,
        markTip(),
      ],
    );
  } catch (err) {
    const friendly = getUserFriendlyError(err);
    console.error(`Supermemory: ${friendly}`);
    writeState(sessionId, 'context', { status: 'error', memoryItemsLoaded: 0 });
    output(
      `<supermemory-status>
Failed to load memories: ${friendly}
Session will continue without memory context.
</supermemory-status>`,
      [captureFailureNotice()?.systemMessage],
    );
  }
}

main().catch((err) => {
  console.error(`Supermemory fatal: ${err.message}`);
  process.exit(1);
});
