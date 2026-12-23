import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const pkg = readJson('package.json');
const plugin = readJson('plugin.json');
const lock = readJson('package-lock.json');
const tag = `v${plugin.version}`;

assert.match(plugin.version, /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/);
assert.equal(
  pkg.version,
  plugin.version,
  'Update package.json and plugin.json together',
);
assert.equal(pkg.name, 'bob-supermemory');
assert.notEqual(pkg.private, true, 'The installer must be publishable');
assert.equal(pkg.bin[pkg.name], 'scripts/install.mjs');
for (const entry of [lock, lock.packages['']]) {
  assert.equal(entry.name, pkg.name, 'Regenerate package-lock.json');
  assert.equal(entry.version, pkg.version, 'Regenerate package-lock.json');
}
if (process.env.GITHUB_REF_TYPE === 'tag') {
  assert.equal(process.env.GITHUB_REF_NAME, tag, `Expected tag ${tag}`);
}

const dist = resolve('dist');
mkdirSync(dist, { recursive: true });
const [packed] = JSON.parse(
  execFileSync(
    process.execPath,
    [
      process.env.npm_execpath,
      'pack',
      '--json',
      '--ignore-scripts',
      '--pack-destination',
      dist,
    ],
    { encoding: 'utf8' },
  ),
);
assert.deepEqual(
  packed.files.map((file) => file.path).sort(),
  ['package.json', ...pkg.files].sort(),
  'Archive does not match the plugin file list',
);
const archive = join(dist, packed.filename);
const sha256 = createHash('sha256').update(readFileSync(archive)).digest('hex');
writeFileSync(`${archive}.sha256`, `${sha256}  ${packed.filename}\n`);
console.log(
  `Verified ${packed.filename} (${packed.entryCount} files). SHA-256 ${sha256}`,
);
