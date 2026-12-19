const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { getTask } = require('./bob-db');

const ORCHESTRATOR_ENV = [
  'CONDUCTOR_WORKSPACE_PATH',
  'CONDUCTOR_SESSION_ID',
  'VK_WORKSPACE_ID',
];

const TASK_NOTIFICATION_TAG = '<task-notification>';
const PRINT_FLAGS = new Set(['-p', '--print', '--prompt']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'fish']);
const VALUE_OPTIONS = new Set([
  '--workspace',
  '--config-dir',
  '--mode',
  '--max-cost',
  '--max-turns',
  '--log-level',
  '--team-id',
  '--disable-tool-groups',
  '--instance-id',
  '--format',
  '-f',
  '-r',
  '--resume',
  '--prompt',
  '-p',
]);

function isOrchestrated() {
  return ORCHESTRATOR_ENV.some((name) => process.env[name]);
}

function isHostNotificationEntry(entry) {
  return (
    entry?.type === 'user' &&
    typeof entry?.message?.content === 'string' &&
    entry.message.content.trimStart().startsWith(TASK_NOTIFICATION_TAG)
  );
}

function readArgs(pid) {
  if (process.platform === 'linux') {
    return fs
      .readFileSync(`/proc/${pid}/cmdline`, 'utf8')
      .split('\0')
      .filter(Boolean);
  }
  return execFileSync('ps', ['-o', 'args=', '-p', String(pid)], {
    encoding: 'utf8',
    timeout: 1000,
  })
    .trim()
    .split(/\s+/);
}

function readParentPid(pid) {
  if (process.platform === 'linux') {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    return Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
  }
  return Number(
    execFileSync('ps', ['-o', 'ppid=', '-p', String(pid)], {
      encoding: 'utf8',
      timeout: 1000,
    }).trim(),
  );
}

function scanOptions(args, exact) {
  const options = [];
  let i = 0;
  // ps output keeps the Bob binary or bob.js path in argv[0].
  if (args[0] && !args[0].startsWith('-')) i = 1;
  if (args[i] === 'run') {
    options.push('run');
    i += 1;
  }
  for (; i < args.length && args[i] !== '--'; i++) {
    if (!exact && !args[i].startsWith('-')) break;
    options.push(args[i]);
    if (!exact && VALUE_OPTIONS.has(args[i])) i++;
  }
  return options;
}

function hostArgv() {
  try {
    let pid = process.ppid;
    let args = readArgs(pid);
    if (SHELLS.has(path.basename(args[0] || '').replace(/^-/, ''))) {
      pid = readParentPid(pid);
      args = readArgs(pid);
    }
    const first = /^(node|bun)(\.exe)?$/.test(path.basename(args[0] || ''))
      ? 1
      : 0;
    return args.slice(first);
  } catch {
    return [];
  }
}

function isHeadless() {
  if (process.env.BOB_HEADLESS === '1' || process.env.BOB_RUN === '1') {
    return true;
  }
  const args = hostArgv();
  if (args.includes('run')) return true;
  const options = scanOptions(args, process.platform === 'linux');
  return options.some(
    (arg) => PRINT_FLAGS.has(arg) || arg.startsWith('--output-format'),
  );
}

function isSubagentSession(sessionId, settings) {
  if (settings.captureSubagents || !sessionId) return false;
  try {
    const task = getTask(sessionId);
    return task?.task_type === 'subagent' || task?.task_type === 'subtask';
  } catch {
    return false;
  }
}

function getSkipReason(input, settings) {
  const orchestrated = isOrchestrated();
  if (orchestrated && !settings.captureOrchestrated) return 'orchestrated';
  if (
    !settings.captureSubagents &&
    typeof input?.prompt === 'string' &&
    input.prompt.trimStart().startsWith(TASK_NOTIFICATION_TAG)
  ) {
    return 'subagent';
  }
  if (isSubagentSession(input?.session_id, settings)) return 'subagent';
  if (!orchestrated && !settings.captureHeadless && isHeadless()) {
    return 'headless';
  }
  return null;
}

module.exports = {
  getSkipReason,
  isHeadless,
  isHostNotificationEntry,
  scanOptions,
};
