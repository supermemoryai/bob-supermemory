#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..'));
const pluginDest = join(homedir(), '.bob', 'plugins', 'supermemory');
const pkg = readJson(join(root, 'package.json'));
const usage = `Usage: npx github:supermemoryai/bob-supermemory [install|uninstall]

Install or update Supermemory in ${pluginDest}.
Use --version to print the plugin version, or --help for this message.`;

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function checkRequirements() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 15)) {
    throw new Error(
      `Node.js ${process.versions.node} is too old. Install Node.js 24 or later.`,
    );
  }
  const bob = spawnSync('bob', ['--version'], {
    encoding: 'utf8',
    timeout: 10000,
    shell: process.platform === 'win32',
    windowsHide: true,
  });
  const version = /\b(?:v)?(\d+)\.(\d+)\.\d+/.exec(
    bob.stdout || bob.stderr || '',
  );
  if (
    bob.status !== 0 ||
    !version ||
    Number(version[1]) < 2 ||
    (Number(version[1]) === 2 && Number(version[2]) < 1)
  ) {
    throw new Error(
      'Could not find Bob Shell 2.1 or later. Check `bob --version` or install it from https://bob.ibm.com/docs/shell/getting-started/install-and-setup.',
    );
  }
}

function isInstalled() {
  const entry = lstatSync(pluginDest, { throwIfNoEntry: false });
  if (!entry) return false;
  const manifest = join(pluginDest, 'plugin.json');
  if (
    entry.isDirectory() &&
    !existsSync(join(pluginDest, '.git')) &&
    lstatSync(manifest, { throwIfNoEntry: false })?.isFile()
  ) {
    const current = readJson(manifest);
    if (
      current.name === 'supermemory' &&
      current.repository === 'https://github.com/supermemoryai/bob-supermemory'
    )
      return true;
  }
  throw new Error(
    `Refusing to replace or remove an unfamiliar folder at ${pluginDest}. Move it aside first.`,
  );
}

function install() {
  checkRequirements();
  const existing = isInstalled();
  const manifest = readJson(join(root, 'plugin.json'));
  if (manifest.name !== 'supermemory' || manifest.version !== pkg.version) {
    throw new Error(
      'The plugin and installer versions do not match. Download a fresh copy.',
    );
  }

  mkdirSync(dirname(pluginDest), { recursive: true });
  const staging = mkdtempSync(join(dirname(pluginDest), '.supermemory-'));
  const next = join(staging, 'next');
  const previous = join(staging, 'previous');
  try {
    // The same explicit list controls npm pack and installs from a checkout.
    for (const file of ['package.json', ...pkg.files]) {
      const source = join(root, file);
      if (
        !source.startsWith(root + sep) ||
        !lstatSync(source).isFile() ||
        realpathSync(source) !== source
      ) {
        throw new Error(`Expected a regular plugin file: ${file}`);
      }
      const target = join(next, file);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(source, target);
    }

    if (existing) renameSync(pluginDest, previous);
    try {
      renameSync(next, pluginDest);
    } catch (error) {
      if (existing) renameSync(previous, pluginDest);
      throw error;
    }
    if (existing) rmSync(previous, { recursive: true });
  } finally {
    if (existsSync(previous)) {
      console.error(`Your previous installation is at ${previous}.`);
    } else {
      rmSync(staging, { recursive: true, force: true });
    }
  }

  console.log(`${existing ? 'Updated' : 'Installed'} Supermemory ${pkg.version} in ${pluginDest}.
Restart Bob in a project you trust with "bob chat" and sign in to Supermemory.
The plugin sends prompts and conversation turns to Supermemory for recall.
Run $supermemory:status in Bob to check the connection.`);
}

function main(args) {
  if (args.length > 1) throw new Error(usage);
  switch (args[0] ?? 'install') {
    case 'install':
    case 'update':
      return install();
    case 'uninstall':
    case '--uninstall':
      if (isInstalled()) rmSync(pluginDest, { recursive: true });
      console.log(
        'Supermemory removed. Restart Bob. Your login and saved memories are unchanged.',
      );
      return;
    case '--version':
    case '-v':
      console.log(pkg.version);
      return;
    case '--help':
    case '-h':
      console.log(usage);
      return;
    default:
      throw new Error(usage);
  }
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
