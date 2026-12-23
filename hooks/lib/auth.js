const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { createAuth, getOAuthConfig } = require('../vendor/core.cjs');
const { OPENING_PROMPTS_FILE, RECALL_CACHE_FILE } = require('./dedupe');

const HOOK_WAIT_MS = 20000;

const auth = createAuth({
  dir: path.join(os.homedir(), '.supermemory-bob'),
  port: 19885,
  clientName: 'Supermemory for IBM Bob',
  clientUri: 'https://github.com/supermemoryai/bob-supermemory',
  softwareId: 'bob-supermemory',
  version: require('../../plugin.json').version,
  loginHint: 'AUTH_REQUIRED',
  loggedOutMarker: true,
  pages: {
    success: 'You can close this tab and return to IBM Bob.',
    denied:
      'You declined access, so Supermemory was not connected. Return to IBM Bob and run the login again to retry.',
    failed:
      'Supermemory could not finish signing you in. Return to IBM Bob and run the login again.',
  },
});

function clearCredentials() {
  fs.rmSync(RECALL_CACHE_FILE, { force: true });
  fs.rmSync(OPENING_PROMPTS_FILE, { force: true });
  return auth.clearCredentials();
}

function startBackgroundAuth(config, waitMs = HOOK_WAIT_MS) {
  return auth.startBackgroundAuth(
    config,
    path.join(__dirname, '../auth-server.js'),
    waitMs,
  );
}

module.exports = {
  CREDENTIALS_FILE: auth.credentialsFile,
  loadCredentials: auth.loadCredentialData,
  clearCredentials,
  getOAuthConfig,
  getAccessToken: auth.getAccessToken,
  isLoggedOut: auth.isLoggedOut,
  settleAuth: auth.settleAuth,
  startAuthFlow: auth.startAuthFlow,
  startBackgroundAuth,
};

if (require.main === module) {
  (async () => {
    const { getBaseUrl, getMcpUrl } = require('./settings');
    const command = process.argv[2];
    if (command === 'login') {
      await auth.startAuthFlow(getOAuthConfig(getBaseUrl(), getMcpUrl()), {
        printUrl: process.argv.includes('--print-url'),
      });
      console.log('Supermemory connected through OAuth.');
    } else if (command === 'logout') {
      await clearCredentials();
      console.log(
        'Saved login cleared. Automatic login is paused. If you use API keys, unset SUPERMEMORY_BOB_API_KEY and SUPERMEMORY_API_KEY and restart Bob to disconnect.',
      );
    } else if (command === 'status') {
      const credentials = auth.loadCredentialData();
      console.log(
        JSON.stringify(
          {
            authentication:
              credentials?.type === 'oauth'
                ? 'oauth'
                : credentials?.apiKey
                  ? 'api_key'
                  : 'none',
            clientId: credentials?.clientId,
            expiresAt: credentials?.expiresAt,
            reauthenticationRequired:
              credentials?.type === 'oauth' && !credentials.refreshToken,
          },
          null,
          2,
        ),
      );
    } else {
      throw new Error('Usage: node auth.js <login|logout|status>');
    }
  })().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
