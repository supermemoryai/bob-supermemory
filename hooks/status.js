const { getProfile } = require('./lib/api');
const { getNamespace } = require('./lib/container-tag');
const {
  getPendingScopes,
  ignoredConnectionSettings,
  loadProjectConfig,
} = require('./lib/project-config');
const { loadCredentials, settleAuth } = require('./lib/auth');
const { getAuthToken, getConfig } = require('./lib/settings');
const { getUserFriendlyError } = require('./lib/error-helpers');

async function main() {
  const cwd = process.cwd();
  const projectConfig = loadProjectConfig(cwd);
  const namespace = getNamespace(cwd);
  const { url: baseUrl, mode } = getConfig();
  const ignored = ignoredConnectionSettings(projectConfig);
  const pendingScopes = getPendingScopes(cwd);
  const notes = {
    ...(ignored.length > 0 ? { ignoredProjectSettings: ignored } : {}),
    ...(pendingScopes.length > 0 ? { pendingScopes } : {}),
  };
  const apiOrigin = new URL(baseUrl).origin;
  const saved = loadCredentials();
  const keySource = process.env.SUPERMEMORY_BOB_API_KEY
    ? 'SUPERMEMORY_BOB_API_KEY'
    : process.env.SUPERMEMORY_API_KEY
      ? 'SUPERMEMORY_API_KEY'
      : saved?.type === 'oauth'
        ? 'oauth'
        : 'credentials.json';
  let apiKey;
  try {
    apiKey = await getAuthToken(cwd, projectConfig, 8000);
  } catch {
    console.log(
      JSON.stringify({
        authenticated: false,
        namespace,
        apiOrigin,
        mode,
        ...notes,
      }),
    );
    return;
  }
  try {
    await getProfile(baseUrl, apiKey, namespace, {
      timeoutMs: 8000,
    });
    console.log(
      JSON.stringify({
        authenticated: true,
        keySource,
        namespace,
        apiOrigin,
        mode,
        httpStatus: 200,
        ...notes,
      }),
    );
  } catch (err) {
    const httpStatus = err?.status ?? err?.statusCode ?? null;
    console.log(
      JSON.stringify({
        authenticated: httpStatus === 401 ? false : null,
        keySource,
        namespace: err?.code === 'INVALID_NAMESPACE' ? null : namespace,
        apiOrigin,
        mode,
        httpStatus,
        error: getUserFriendlyError(err),
        ...notes,
      }),
    );
  }
}

main()
  .catch((err) => {
    console.log(JSON.stringify({ error: getUserFriendlyError(err) }));
  })
  .finally(settleAuth);
