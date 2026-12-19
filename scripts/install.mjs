#!/usr/bin/env node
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

copyPlugin();
installCommands();
console.log(`Installed Supermemory to ${pluginDest}`);
console.log(
  'Slash commands: /supermemory-index /supermemory-status /supermemory-allow-scope /supermemory-login /supermemory-logout',
);
console.log('Trust the project folder, then start a new Bob session.');
