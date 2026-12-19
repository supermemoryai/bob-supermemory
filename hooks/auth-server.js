// Detached OAuth login started by the SessionStart hook; see startBackgroundAuth.
const { getOAuthConfig, startAuthFlow } = require('./lib/auth');

const [baseUrl, mcpUrl, issuer] = process.argv.slice(2);

startAuthFlow(getOAuthConfig(baseUrl, mcpUrl, issuer), {
  background: true,
}).then(
  () => process.exit(0),
  () => process.exit(1),
);
