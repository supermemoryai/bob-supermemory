const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readMessages } = require('./lib/bob-db');
const { getSkipReason } = require('./lib/session-scope');
const { loadSettings, debugLog } = require('./lib/settings');
const { readStdin, writeOutput } = require('./lib/stdin');

function snapshotUntilMessageId(sessionId) {
  try {
    const messages = readMessages(sessionId);
    return messages.at(-1)?.id || null;
  } catch {
    return null;
  }
}

const PENDING_DIR = path.join(os.homedir(), '.supermemory-bob', 'pending');

// Bob waits for Stop to finish. Hand the upload to a detached worker so a
// slow network never holds up the turn, including `bob run` which exits next.
async function main() {
  const settings = loadSettings();
  try {
    const input = await readStdin();
    const skipReason = getSkipReason(input, settings);
    if (skipReason) {
      debugLog(settings, 'Supermemory skipped', { reason: skipReason });
      writeOutput({ continue: true });
      return;
    }
    if (!input.session_id) {
      writeOutput({ continue: true });
      return;
    }

    const job = {
      sessionId: input.session_id,
      cwd: input.cwd || process.cwd(),
      lastAssistantMessage: input.last_assistant_message || null,
      untilMessageId: snapshotUntilMessageId(input.session_id),
    };

    if (process.env.SUPERMEMORY_CAPTURE_SYNC === 'true') {
      await require('./capture-worker').runCapture(job);
      writeOutput({ continue: true });
      return;
    }

    fs.mkdirSync(PENDING_DIR, { recursive: true, mode: 0o700 });
    const jobFile = path.join(PENDING_DIR, `${crypto.randomUUID()}.json`);
    fs.writeFileSync(jobFile, JSON.stringify(job), { mode: 0o600, flag: 'wx' });
    const child = spawn(
      process.execPath,
      [path.join(__dirname, 'capture-worker.js'), jobFile],
      { detached: true, stdio: 'ignore', windowsHide: true },
    );
    child.unref();
    writeOutput({ continue: true });
  } catch (err) {
    debugLog(settings, 'Capture dispatch error', { error: err.message });
    writeOutput({ continue: true });
  }
}

main().catch(() => {
  writeOutput({ continue: true });
});
