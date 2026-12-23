import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, sep } from 'node:path';
import { test } from 'node:test';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const files = ['package.json', ...pkg.files].sort();
const windows = process.platform === 'win32';

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'bob install '));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const bin = join(home, 'bin');
  const project = join(home, 'project');
  const plugin = join(home, '.bob', 'plugins', 'supermemory');
  mkdirSync(bin);
  mkdirSync(project);
  function bob(version) {
    writeFileSync(
      join(bin, windows ? 'bob.cmd' : 'bob'),
      windows ? `@echo ${version}\r\n` : `#!/bin/sh\necho ${version}\n`,
      { mode: 0o755 },
    );
  }
  bob('2.1.0');
  const env = {
    HOME: home,
    USERPROFILE: home,
    PATH: [bin, dirname(process.execPath), process.env.PATH].join(delimiter),
    ...(windows && {
      SystemRoot: process.env.SystemRoot,
      ComSpec: process.env.ComSpec,
    }),
    npm_config_cache: join(home, 'cache'),
    npm_config_offline: 'true',
    npm_config_audit: 'false',
    npm_config_fund: 'false',
  };
  const run = (...args) =>
    spawnSync(
      process.execPath,
      [join(process.cwd(), 'scripts/install.mjs'), ...args],
      { env, cwd: project, encoding: 'utf8' },
    );
  return { home, env, bin, project, plugin, run, bob };
}

function put(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function checkFiles(plugin) {
  const installed = readdirSync(plugin, {
    recursive: true,
    withFileTypes: true,
  })
    .filter((item) => !item.isDirectory())
    .map((item) =>
      join(item.parentPath, item.name)
        .slice(plugin.length + 1)
        .split(sep)
        .join('/'),
    );
  assert.deepEqual(installed.sort(), files);
  for (const file of files) {
    assert.deepEqual(
      readFileSync(join(plugin, file)),
      readFileSync(file),
      file,
    );
  }
}

test('npx installs the packed plugin offline without development files or local drafts', (t) => {
  const { home, env, plugin, project } = fixture(t);
  const checkout = join(home, 'source');
  for (const file of files) {
    const target = join(checkout, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(file, target);
  }
  for (const file of [
    'launch/POST.md',
    '.env.local',
    'hooks/dev.js',
    'skills/status/notes.md',
    'test/test.mjs',
  ]) {
    put(join(checkout, file), 'local only');
  }
  const npm = (args, cwd) =>
    execFileSync('npm', args, {
      cwd,
      env,
      shell: windows,
      encoding: 'utf8',
      timeout: 30000,
    });
  const [packed] = JSON.parse(
    npm(['pack', '--ignore-scripts', '--json'], checkout),
  );
  assert.deepEqual(packed.files.map(({ path }) => path).sort(), files);
  assert.equal(packed.filename, `bob-supermemory-${pkg.version}.tgz`);
  npm(
    [
      'exec',
      '--yes',
      '--offline',
      `--package=${join(checkout, packed.filename)}`,
      '--',
      'bob-supermemory',
    ],
    project,
  );
  checkFiles(plugin);
  const probe = execFileSync(
    process.execPath,
    [join(plugin, 'hooks/status.js')],
    { cwd: project, env, encoding: 'utf8' },
  );
  assert.equal(JSON.parse(probe).authenticated, false);
  const installer = join(plugin, 'scripts/install.mjs');
  execFileSync(process.execPath, [installer, '--uninstall'], {
    cwd: project,
    env,
  });
  assert.equal(existsSync(plugin), false);
});

test('updates replace stale code and leave Bob commands, skills and sign-in alone', (t) => {
  const { home, plugin, run } = fixture(t);
  const keep = [
    '.bob/commands/supermemory-custom.md',
    '.bob/commands/supermemory-status.md',
    '.bob/skills/supermemory-index/SKILL.md',
    '.bob/plugins/another/plugin.json',
    '.supermemory-bob/credentials.json',
  ];
  for (const path of keep) put(join(home, path), 'keep');
  for (const args of [[], ['install'], ['update']]) {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr);
    checkFiles(plugin);
    put(join(plugin, 'hooks/old.js'), 'stale');
  }
  for (const flag of ['uninstall', '--uninstall']) {
    const result = run(flag);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(existsSync(plugin), false);
  }
  for (const path of keep)
    assert.equal(readFileSync(join(home, path), 'utf8'), 'keep');
});

test('help, version, mistakes and old Bob versions leave the machine alone', (t) => {
  const { home, run, bob, bin } = fixture(t);
  bob('2.0.9');
  assert.match(run().stderr, /Bob Shell 2.1/);
  rmSync(bin, { recursive: true });
  assert.equal(run('--version').stdout.trim(), pkg.version);
  assert.match(run('--help').stdout, /Usage:/);
  assert.equal(run('uninstal').status, 1);
  assert.equal(run('--uninstall', 'install').status, 1);
  assert.equal(existsSync(join(home, '.bob')), false);
});

test('a damaged update leaves the previous installation intact', (t) => {
  const { env, home, plugin, project, run } = fixture(t);
  assert.equal(run().status, 0);
  const source = join(home, 'incomplete');
  for (const file of files) {
    if (file === 'hooks/vendor/core.cjs') continue;
    const target = join(source, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(file, target);
  }
  const update = spawnSync(
    process.execPath,
    [join(source, 'scripts/install.mjs')],
    { cwd: project, env, encoding: 'utf8' },
  );
  assert.equal(update.status, 1);
  assert.match(update.stderr, /core\.cjs/);
  checkFiles(plugin);
  assert.deepEqual(readdirSync(dirname(plugin)), ['supermemory']);
});

test('never removes an unrelated directory, checkout or symlink', (t) => {
  const { plugin, project, run } = fixture(t);
  const marker = join(plugin, 'my-work');
  put(marker, 'keep');
  assert.equal(run().status, 1);
  assert.equal(run('uninstall').status, 1);
  copyFileSync('plugin.json', join(plugin, 'plugin.json'));
  put(join(plugin, '.git'), 'worktree');
  assert.equal(run().status, 1);
  assert.equal(run('uninstall').status, 1);
  assert.equal(readFileSync(marker, 'utf8'), 'keep');
  rmSync(plugin, { recursive: true });
  copyFileSync('plugin.json', join(project, 'plugin.json'));
  symlinkSync(project, plugin, windows ? 'junction' : 'dir');
  assert.equal(run().status, 1);
  assert.equal(run('uninstall').status, 1);
  assert.equal(existsSync(join(plugin, 'plugin.json')), true);
});
