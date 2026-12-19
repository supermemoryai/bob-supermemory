const { runMigrationWorker } = require('./vendor/core.cjs');
const { getAuthToken } = require('./lib/settings');

runMigrationWorker(({ cwd }) => getAuthToken(cwd)).catch(() => {});
