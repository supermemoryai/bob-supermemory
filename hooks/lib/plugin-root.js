const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function candidates(cwd) {
  const roots = [];
  if (process.env.PLUGIN_ROOT) roots.push(process.env.PLUGIN_ROOT);
  roots.push(path.join(os.homedir(), '.bob', 'plugins', 'supermemory'));
  if (cwd) {
    roots.push(path.join(cwd, '.bob', 'plugins', 'supermemory'));
  }
  roots.push(path.resolve(__dirname, '..', '..'));
  return roots;
}

function resolvePluginRoot(cwd = process.cwd()) {
  for (const root of candidates(cwd)) {
    if (fs.existsSync(path.join(root, 'plugin.json'))) return root;
  }
  throw new Error(
    'Supermemory plugin files not found. Install to ~/.bob/plugins/supermemory.',
  );
}

module.exports = { resolvePluginRoot };
