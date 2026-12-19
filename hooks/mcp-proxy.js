#!/usr/bin/env node
const readline = require('node:readline');
const { getContainerTag } = require('./lib/container-tag');
const { settleAuth } = require('./lib/auth');
const { clearRecallCache } = require('./lib/dedupe');
const { getAuthToken, getConfig, getMcpUrl } = require('./lib/settings');

for (const [name, value] of Object.entries(process.env)) {
  if (typeof value === 'string' && /^\$\{.+\}$/.test(value.trim())) {
    delete process.env[name];
  }
}
const { version } = require('../plugin.json');
const {
  createClient,
  memoryTools,
  runMcpServer,
} = require('./vendor/core.cjs');
const REQUEST_TIMEOUT_MS = 30000;
const AUTH_WAIT_MS = 25000;
const DEFAULT_MCP_URL = process.argv[2];

const REPO_SCOPED_TOOLS = new Set([
  'search_memory',
  'add_memory',
  'forget_memory',
  'get_profile',
  'listDocuments',
  'listMemories',
  'memory-graph',
  'fetch-graph-data',
  'save-memory',
]);

let sessionId = null;

// Hosted MCP omits to activeSpace; default space-scoped calls to this repo instead.
function injectRepoContainerTag(message, containerTag) {
  if (!containerTag || message.method !== 'tools/call') return;
  const params = message.params;
  if (!params || typeof params !== 'object') return;
  if (!REPO_SCOPED_TOOLS.has(params.name)) return;

  let args = params.arguments;
  let encoded = false;
  if (args == null) {
    params.arguments = { containerTag };
    return;
  }
  if (typeof args === 'string') {
    try {
      args = JSON.parse(args);
      encoded = true;
    } catch {
      return;
    }
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return;
  if (typeof args.containerTag === 'string' && args.containerTag.trim()) return;

  args.containerTag = containerTag;
  params.arguments = encoded ? JSON.stringify(args) : args;
}

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function sendResult(id, result) {
  if (id === undefined || id === null) return;
  send({ jsonrpc: '2.0', id, result });
}

// Bob starts MCP while SessionStart is still opening the browser login.
// initialize must succeed without a key, or Bob marks the server failed
// before the user can finish signing in.
function handleUnauthenticated(message) {
  if (message.method === 'initialize') {
    sendResult(message.id, {
      protocolVersion: message.params?.protocolVersion || '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: 'supermemory', version },
    });
    return true;
  }
  if (
    message.method === 'notifications/initialized' ||
    message.method === 'ping'
  ) {
    if (message.method === 'ping') sendResult(message.id, {});
    return true;
  }
  return false;
}

async function waitForAuth(cwd) {
  const deadline = Date.now() + AUTH_WAIT_MS;
  while (true) {
    try {
      return await getAuthToken(cwd);
    } catch (err) {
      if (err.code !== 'AUTH_REQUIRED' || Date.now() >= deadline) throw err;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
}

function sendError(id, code, message) {
  if (id === undefined || id === null) return;
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

function emitSseData(text) {
  for (const event of text.split('\n\n')) {
    for (const line of event.split('\n')) {
      if (line.startsWith('data:')) {
        const data = line.slice(5).trim();
        if (data) process.stdout.write(`${data}\n`);
      }
    }
  }
}

async function forward(message, apiKey) {
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (sessionId) headers['Mcp-Session-Id'] = sessionId;

  const response = await fetch(
    getMcpUrl(undefined, undefined, DEFAULT_MCP_URL),
    {
      method: 'POST',
      headers,
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  );

  const newSessionId = response.headers.get('mcp-session-id');
  if (newSessionId) sessionId = newSessionId;

  if (response.status === 202) return;
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    sendError(
      message.id,
      -32000,
      `Supermemory MCP ${response.status}: ${text.slice(0, 200) || 'request failed'}`,
    );
    return;
  }

  const contentType = response.headers.get('content-type') || '';
  const body = await response.text();
  if (!body.trim()) return;

  if (contentType.includes('text/event-stream')) {
    emitSseData(body);
  } else {
    process.stdout.write(`${body.trim()}\n`);
  }
}

// Servers without hosted MCP get the same tools from a local stdio server.
async function runLocalServer(cwd) {
  await runMcpServer({
    name: 'supermemory',
    version: require('../plugin.json').version,
    tools: memoryTools({
      namespace: getContainerTag(cwd),
      client: async () => {
        const apiKey = await getAuthToken(cwd).catch((err) => {
          throw err.code === 'AUTH_REQUIRED'
            ? new Error(
                'Supermemory is not authenticated. Set SUPERMEMORY_API_KEY to your server key.',
              )
            : err;
        });
        return createClient({
          ...getConfig(),
          key: apiKey,
          source: 'ibm-bob',
          version,
          timeoutMs: REQUEST_TIMEOUT_MS,
        });
      },
    }),
  });
  await settleAuth();
  process.exit(0);
}

async function main() {
  const cwd = process.cwd();
  try {
    getMcpUrl(cwd);
  } catch {
    return runLocalServer(cwd);
  }
  let repoContainerTag = null;
  try {
    repoContainerTag = getContainerTag(cwd);
  } catch {
    repoContainerTag = null;
  }

  let queue = Promise.resolve();
  const rl = readline.createInterface({ input: process.stdin });

  rl.on('line', (line) => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }

    queue = queue.then(async () => {
      try {
        // Re-read on every message: the SessionStart hook may finish login
        // after this process starts, and OAuth tokens expire during sessions.
        let apiKey;
        try {
          apiKey = await getAuthToken(cwd);
        } catch (err) {
          if (err.code === 'AUTH_REQUIRED' && handleUnauthenticated(message)) {
            return;
          }
          if (err.code !== 'AUTH_REQUIRED') throw err;
          apiKey = await waitForAuth(cwd);
        }
        injectRepoContainerTag(message, repoContainerTag);
        await forward(message, apiKey);
        const toolName = message?.params?.name;
        if (
          message.method === 'tools/call' &&
          (toolName === 'add_memory' ||
            toolName === 'save-memory' ||
            toolName === 'forget_memory')
        ) {
          clearRecallCache();
        }
      } catch (err) {
        if (err.code === 'AUTH_REQUIRED') {
          sessionId = null;
          sendError(
            message.id,
            -32001,
            'Supermemory is not authenticated. Start an IBM Bob session with the supermemory plugin to log in, or set SUPERMEMORY_BOB_API_KEY.',
          );
          return;
        }
        sendError(
          message.id,
          -32000,
          `Supermemory MCP proxy error: ${err.message}`,
        );
      }
    });
  });

  rl.on('close', () => {
    // Let a refresh that is still rotating tokens save them before exiting.
    queue.then(settleAuth).then(() => process.exit(0));
  });
}

main();
