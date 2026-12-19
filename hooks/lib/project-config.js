const fs = require('node:fs');
const path = require('node:path');
const {
  gitRoot: getGitRoot,
  pendingRepoScopes,
  screenRepoConfig,
} = require('../vendor/core.cjs');

const CONFIG_DIR = path.join('.bob', '.supermemory');
const CONFIG_FILE = 'config.json';
const CLAUDE_CONFIG = path.join(
  '.claude',
  '.supermemory-claude',
  'config.json',
);

function getBasePath(cwd) {
  return getGitRoot(cwd) || cwd;
}

function getConfigPath(cwd) {
  return path.join(getBasePath(cwd), CONFIG_DIR, CONFIG_FILE);
}

function readJson(file) {
  try {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {}
  return null;
}

function loadRawProjectConfig(cwd) {
  if (!cwd) return null;
  return readJson(getConfigPath(cwd));
}

function loadClaudeConfig(cwd) {
  if (!cwd) return null;
  return readJson(path.join(getBasePath(cwd), CLAUDE_CONFIG));
}

function allowProjectScopes(cwd) {
  return require('../vendor/core.cjs').allowRepoScopes(
    cwd,
    loadRawProjectConfig(cwd),
    loadClaudeConfig(cwd),
  );
}

function scopeOf(config) {
  return config?.namespace || config?.repoContainerTag || undefined;
}

function loadProjectConfig(cwd) {
  const own = screenRepoConfig(cwd, loadRawProjectConfig(cwd));
  const claude = screenRepoConfig(cwd, loadClaudeConfig(cwd));
  if (!own && !claude) return null;
  const scope = scopeOf(own) || scopeOf(claude);
  return scope ? { ...own, namespace: scope } : { ...own };
}

function getPendingScopes(cwd) {
  return pendingRepoScopes(
    cwd,
    loadRawProjectConfig(cwd),
    loadClaudeConfig(cwd),
  );
}

function saveProjectConfig(cwd, config) {
  const configPath = getConfigPath(cwd);
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  const existing = loadRawProjectConfig(cwd) || {};
  fs.writeFileSync(
    configPath,
    JSON.stringify({ ...existing, ...config }, null, 2),
  );
  return configPath;
}

function ignoredConnectionSettings(config) {
  return ['apiKey', 'baseUrl'].filter((key) => config?.[key] !== undefined);
}

module.exports = {
  allowProjectScopes,
  getConfigPath,
  getPendingScopes,
  ignoredConnectionSettings,
  loadClaudeConfig,
  loadProjectConfig,
  loadRawProjectConfig,
  saveProjectConfig,
};
