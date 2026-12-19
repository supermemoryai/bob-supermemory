const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { loadCredentials, getAccessToken, getOAuthConfig } = require('./auth');
const { loadProjectConfig } = require('./project-config');

const SETTINGS_DIR = path.join(os.homedir(), '.supermemory-bob');
const SETTINGS_FILE = path.join(SETTINGS_DIR, 'settings.json');

const DEFAULT_SETTINGS = {
  maxProfileItems: 5,
  debug: false,
  injectProfile: true,
  recallDirective: null,
  captureSubagents: false,
  captureHeadless: false,
  captureOrchestrated: true,
  dedupeOpeningPrompt: true,
  dedupeRecallQueries: true,
};

const ENV_FLAGS = {
  captureSubagents: 'SUPERMEMORY_CAPTURE_SUBAGENTS',
  captureHeadless: 'SUPERMEMORY_CAPTURE_HEADLESS',
  captureOrchestrated: 'SUPERMEMORY_CAPTURE_ORCHESTRATED',
  dedupeOpeningPrompt: 'SUPERMEMORY_DEDUPE_OPENING_PROMPT',
  dedupeRecallQueries: 'SUPERMEMORY_DEDUPE_RECALL_QUERIES',
};
const ENV_TRUE = new Set(['true', '1', 'yes', 'on']);
const ENV_FALSE = new Set(['false', '0', 'no', 'off']);

function loadSettings() {
  const settings = { ...DEFAULT_SETTINGS };
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      Object.assign(
        settings,
        JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8')),
      );
    }
  } catch (err) {
    console.error(`Settings: Failed to load ${SETTINGS_FILE}: ${err.message}`);
  }
  if (process.env.SUPERMEMORY_DEBUG === 'true') settings.debug = true;
  for (const [key, name] of Object.entries(ENV_FLAGS)) {
    const value = process.env[name]?.trim().toLowerCase();
    if (ENV_TRUE.has(value)) settings[key] = true;
    else if (ENV_FALSE.has(value)) settings[key] = false;
  }
  return settings;
}

function envWithoutPlaceholders(env = process.env) {
  const cleaned = { ...env };
  for (const [name, value] of Object.entries(cleaned)) {
    if (typeof value === 'string' && /^\$\{.+\}$/.test(value.trim())) {
      delete cleaned[name];
    }
  }
  return cleaned;
}

function getConfig() {
  return require('../vendor/core.cjs').resolveConfig({
    keyEnv: ['SUPERMEMORY_BOB_API_KEY'],
    env: envWithoutPlaceholders(),
  });
}

async function getAuthToken(_cwd, _projectConfig, timeoutMs) {
  const { key } = getConfig();
  if (key) return key;

  const credentials = loadCredentials();
  if (credentials?.type === 'oauth') {
    return getAccessToken(getOAuthConfig(getBaseUrl(), getMcpUrl()), timeoutMs);
  }
  if (credentials?.apiKey) return credentials.apiKey;

  throw Object.assign(new Error('AUTH_REQUIRED'), { code: 'AUTH_REQUIRED' });
}

function normalizeBaseUrl(baseUrl) {
  if (typeof baseUrl !== 'string' || !baseUrl.trim()) return null;

  const trimmed = baseUrl.trim();
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return trimmed;
  } catch {
    return null;
  }
}

function getBaseUrl() {
  return getConfig().url;
}

function getMcpUrl(_cwd, _projectConfig, defaultUrl) {
  const mcpUrl = envWithoutPlaceholders().SUPERMEMORY_MCP_URL;
  if (mcpUrl) {
    const configured = normalizeBaseUrl(mcpUrl);
    if (!configured) throw new Error('Invalid SUPERMEMORY_MCP_URL');
    return configured;
  }
  const api = new URL(getBaseUrl());
  if (
    defaultUrl !== undefined &&
    api.href === new URL(require('../vendor/core.cjs').CLOUD_URL).href
  ) {
    const declared = normalizeBaseUrl(defaultUrl);
    if (!declared) throw new Error('Invalid default MCP URL');
    return declared;
  }
  if (api.hostname.startsWith('api.')) {
    api.hostname = api.hostname.replace(/^api\./, 'mcp.');
    api.pathname = '/mcp';
    api.search = '';
    api.hash = '';
    return api.toString();
  }
  throw new Error('Set SUPERMEMORY_MCP_URL for a custom Supermemory backend.');
}

function debugLog(settings, message, data) {
  if (settings.debug) {
    const timestamp = new Date().toISOString();
    console.error(
      data
        ? `[${timestamp}] ${message}: ${JSON.stringify(data)}`
        : `[${timestamp}] ${message}`,
    );
  }
}

function getRecallConfig(cwd) {
  const settings = loadSettings();
  const projectConfig = loadProjectConfig(cwd || process.cwd());
  return {
    directive:
      projectConfig?.recallDirective || settings.recallDirective || null,
  };
}

module.exports = {
  SETTINGS_DIR,
  SETTINGS_FILE,
  DEFAULT_SETTINGS,
  loadSettings,
  envWithoutPlaceholders,
  getConfig,
  getAuthToken,
  getBaseUrl,
  getMcpUrl,
  debugLog,
  getRecallConfig,
};
