const { createClient, resolveConfig } = require('../vendor/core.cjs');
const { version } = require('../../plugin.json');

const AGENT_SUPPORTING_CONTEXT = `Shared coding-agent memory for one software repository.

RULES:
- Try to remember things that a human would remember — a teammate recalls decisions and lessons, not what state the working tree was in
- Preserve durable context that helps a coding agent continue the work
- Condense assistant responses into decisions, outcomes, and reusable knowledge
- Keep user preferences and project facts concise and independently understandable

EXTRACT:
- User preferences, accepted decisions, durable workflows, actions, and learnings
- Architecture: "uses monorepo with turborepo", "API in /apps/api"
- Conventions: "components in PascalCase", "hooks prefixed with use"
- Patterns: "all API routes use withAuth wrapper", "errors thrown as ApiError"
- Setup: "requires .env with DATABASE_URL", "run pnpm db:migrate first"
- Decisions: "chose Drizzle over Prisma for performance", "using RSC for data fetching"

SKIP:
- Transient repo state git already tracks: uncommitted file lists, current branch position, in-flight commit/push status
- Generic assistant suggestions the user did not accept
- Transient command output and low-value implementation chatter
- Granular details that do not help future work`;

const REQUEST_TIMEOUT_MS = 3000;

function client(baseUrl, apiKey, options = {}) {
  const { url, mode } = resolveConfig({ url: baseUrl, env: {} });
  return createClient({
    url,
    key: apiKey,
    mode,
    source: 'ibm-bob',
    version,
    timeoutMs: options.timeoutMs ?? REQUEST_TIMEOUT_MS,
  });
}

async function getProfile(baseUrl, apiKey, namespace, options = {}) {
  return client(baseUrl, apiKey, options).profile(namespace);
}

async function searchMemories(baseUrl, apiKey, namespace, query, options = {}) {
  return client(baseUrl, apiKey, options).search(namespace, query, {
    threshold: 0.55,
    limit: 15,
    searchMode: options.searchMode ?? 'memories',
  });
}

module.exports = {
  AGENT_SUPPORTING_CONTEXT,
  AGENT_ENTITY_CONTEXT: AGENT_SUPPORTING_CONTEXT,
  client,
  getProfile,
  searchMemories,
};
