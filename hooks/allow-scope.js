const {
  allowedScopesFile,
  allowRepoScopes,
  projectName,
} = require('./vendor/core.cjs');
const {
  loadClaudeConfig,
  loadRawProjectConfig,
} = require('./lib/project-config');

const cwd = process.cwd();
const allowed = allowRepoScopes(
  cwd,
  loadRawProjectConfig(cwd),
  loadClaudeConfig(cwd),
);
console.log(
  allowed.length > 0
    ? `Allowed ${allowed.join(', ')} for ${projectName(cwd)}, saved in ${allowedScopesFile()}. New sessions in this repo use it.`
    : `Nothing to allow: ${projectName(cwd)}'s config asks for no other memory space, or it is already allowed.`,
);
