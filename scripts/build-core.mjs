import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const candidates = [
  join(here, '../core/src/index.ts'),
  join(here, '../../worktrees/plugins-ibm-bob/core/src/index.ts'),
  join(here, '../../plugins/core/src/index.ts'),
];

function hasTrustExports(entry) {
  const index = readFileSync(entry, 'utf8');
  return (
    index.includes('screenRepoConfig') && index.includes('pendingRepoScopes')
  );
}

const entry = candidates.find(
  (path) => existsSync(path) && hasTrustExports(path),
);
if (!entry) {
  throw new Error(
    'Shared core with repo-scope trust helpers not found. Use supermemoryai/plugins origin/main, not a dirty checkout that dropped those exports.',
  );
}

await build({
  entryPoints: [entry],
  outfile: join(here, '../hooks/vendor/core.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  minify: true,
  legalComments: 'none',
  plugins: [
    {
      name: 'adapter-dependencies',
      setup(esbuild) {
        esbuild.onResolve({ filter: /^[^./]/ }, (args) =>
          args.resolveDir === process.cwd() ||
          args.importer.includes('node_modules')
            ? undefined
            : esbuild.resolve(args.path, {
                kind: args.kind,
                resolveDir: process.cwd(),
              }),
        );
      },
    },
  ],
});

const built = createRequire(import.meta.url)('../hooks/vendor/core.cjs');
if (typeof built.screenRepoConfig !== 'function') {
  throw new Error(`Built core from ${entry} is missing screenRepoConfig`);
}
