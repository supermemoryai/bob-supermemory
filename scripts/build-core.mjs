import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = process.argv[2];
const api = [
  'CLOUD_URL',
  'resolveConfig',
  'createClient',
  'isFullyPrivate',
  'redactContent',
  'redactSecrets',
  'gitRoot',
  'projectIdentity',
  'projectName',
  'repoTag',
  'allowedScopesFile',
  'allowRepoScopes',
  'pendingRepoScopes',
  'screenRepoConfig',
  'createAuth',
  'getOAuthConfig',
  'memoryTools',
  'runMcpServer',
  'runMigrationWorker',
];

// The standalone plugin ships its runtime. Only maintainers refreshing the
// bundle need a shared core checkout and esbuild.
if (source) {
  const { build } = await import('esbuild');
  await build({
    stdin: {
      contents: `export { ${api.join(', ')} } from ${JSON.stringify(resolve(source))};`,
      resolveDir: here,
    },
    outfile: join(here, '../hooks/vendor/core.cjs'),
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    minify: true,
    legalComments: 'none',
  });
} else {
  console.log(
    'Using the bundled core. To rebuild, pass a core/src/index.ts path.',
  );
}

const core = createRequire(import.meta.url)('../hooks/vendor/core.cjs');
for (const name of api) {
  if (typeof core[name] !== (name === 'CLOUD_URL' ? 'string' : 'function')) {
    throw new Error(`Bundled core is missing ${name}`);
  }
}
