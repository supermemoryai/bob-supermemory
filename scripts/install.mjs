#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pluginDest = join(homedir(), '.bob', 'plugins', 'supermemory');
const commandsDest = join(homedir(), '.bob', 'commands');
const args = new Set(process.argv.slice(2));

function fail(message) {
  console.error(message);
  process.exit(1);
}

function nodeOk() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  return major > 22 || (major === 22 && minor >= 15);
}

function commandExists(name) {
  const result = spawnSync(name, ['--version'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return result.status === 0;
}

function copyPlugin() {
  mkdirSync(dirname(pluginDest), { recursive: true });
  rmSync(pluginDest, { recursive: true, force: true });
  cpSync(root, pluginDest, {
    recursive: true,
    filter: (src) => {
      const rel = src.slice(root.length);
      return !/(^|\/)(node_modules|\.git|test)(\/|$)/.test(rel);
    },
  });
}

function installCommands() {
  mkdirSync(commandsDest, { recursive: true });
  const srcDir = join(root, 'commands');
  for (const name of readdirSync(srcDir)) {
    if (!name.endsWith('.md')) continue;
    const destName = name.startsWith('supermemory-')
      ? name
      : `supermemory-${name}`;
    let body = readFileSync(join(srcDir, name), 'utf8');
    body = body.replaceAll(
      'node "$HOME/.bob/plugins/supermemory/hooks/which-root.js"',
      `node "${join(pluginDest, 'hooks', 'which-root.js')}"`,
    );
    writeFileSync(join(commandsDest, destName), body);
  }
}

if (args.has('--uninstall')) {
  rmSync(pluginDest, { recursive: true, force: true });
  if (existsSync(commandsDest)) {
    for (const name of readdirSync(commandsDest)) {
      if (name.startsWith('supermemory-') && name.endsWith('.md')) {
        rmSync(join(commandsDest, name), { force: true });
      }
    }
  }
  console.log('Removed the IBM Bob Supermemory plugin and its slash commands.');
  process.exit(0);
}

if (!nodeOk()) {
  fail(
    `Supermemory for IBM Bob needs Node.js 22.15 or later. This shell is running ${process.versions.node}.`,
  );
}
if (!existsSync(join(root, 'plugin.json'))) {
  fail(
    'plugin.json is missing. Run the installer from the bob-supermemory folder.',
  );
}
if (!commandExists('bob')) {
  fail(
    'IBM Bob Shell is not on PATH. Install it from https://bob.ibm.com/docs/shell/getting-started/install-and-setup, then run this installer again.',
  );
}

copyPlugin();
installCommands();

console.log(`Installed Supermemory to ${pluginDest}`);
console.log('');
console.log('Try it:');
console.log('  1. cd to your project');
console.log('  2. bob chat');
console.log('  3. If Bob asks, trust the folder');
console.log(
  '  4. Tell Bob a project fact, then start a new session and ask for it',
);
console.log('  5. Type /supermemory-status to confirm the connection');
console.log('');
console.log(
  'Slash commands: /supermemory-status  /supermemory-login  /supermemory-logout  /supermemory-index  /supermemory-allow-scope',
);
console.log(
  'Skills: $supermemory:status  $supermemory:index  $supermemory:context-gatherer',
);
