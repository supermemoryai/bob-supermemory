# Releasing Supermemory for IBM Bob

`npx github:supermemoryai/bob-supermemory` installs from the default GitHub branch. Treat changes to that branch as user-facing. Keep this package private on npm. The Supermemory CLI downloads the public GitHub archive at a pinned commit.

## Prepare a version

1. Choose a new version. Update `plugin.json`, then run `npm version <version> --no-git-tag-version` to update both npm files. Skip this step if all three files already contain the intended version.
2. Add any new runtime file to `files` in `package.json`. The installer copies exactly those files and the package manifest. Keep tests, credentials, and local drafts out of the list.
3. Run the following in a clean checkout with Node.js 24.

```sh
npm ci --ignore-scripts
npm run release:check
(cd dist && shasum -a 256 -c bob-supermemory-*.tgz.sha256)
```

The check runs lint and tests, installs the packed plugin offline in a temporary home, and checks the archive file list and versions. It produces a tarball and a SHA-256 checksum in `dist/`. CI checks the same steps and rejects tags that do not match the plugin version.

The checked-in `hooks/vendor/core.cjs` is ready to use. Maintainers updating the shared runtime can run `npm run build:core -- /path/to/core/src/index.ts` before the checks. Review and commit the bundle along with the adapter changes.

## Check and publish

From a shell with Bob installed, test the exact revision using a temporary home.

```sh
revision=$(git rev-parse HEAD)
test_home=$(mktemp -d)
HOME="$test_home" npx --yes --allow-remote=root "https://codeload.github.com/supermemoryai/bob-supermemory/tar.gz/$revision" install
HOME="$test_home" node "$test_home/.bob/plugins/supermemory/hooks/status.js"
HOME="$test_home" node "$test_home/.bob/plugins/supermemory/scripts/install.mjs" --uninstall
```

Check that the fresh install reports `authenticated: false` unless you supplied an API key. With a test account, follow the [README](README.md) example and verify recall after `/clear`.

Once the revision is on the default branch and CI passes, create a draft from that same clean checkout. Review the notes, target commit, and both attachments before publishing the draft on GitHub.

```sh
version=$(node -p "require('./plugin.json').version")
archive="dist/bob-supermemory-$version.tgz"
gh release create "v$version" "$archive" "$archive.sha256" \
  --target "$(git rev-parse HEAD)" --draft --generate-notes \
  --title "Supermemory for IBM Bob v$version"
```

After publication, update the pinned revision and version in the Supermemory CLI together. Verify the bundled CLI with `npx supermemory@latest plugin --only bob` after its release.

Check the versioned install with `npx --allow-git=root "github:supermemoryai/bob-supermemory#v$version" --version`. To roll back, install the previous release tag. Keep published tags unchanged.
