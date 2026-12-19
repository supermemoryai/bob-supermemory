---
description: Show Supermemory authentication and connection status
---

# Supermemory Status

Report the user's Supermemory status:

1. **Probe real connectivity** — a stored key proves nothing by itself. From the current project, run the bundled probe without reading or printing credentials:
   ```
   node "$(node "$HOME/.bob/plugins/supermemory/hooks/which-root.js")/hooks/status.js"
   ```
   If that path is missing, use `.bob/plugins/supermemory` in this workspace instead.
   It resolves the same key source, namespace, REST URL, and mode (`cloud` or `local`) as the hooks. Interpret `200` with `authenticated: true` as profile access working; `401` as authentication failed; `403` as permission denied, not proof of bad credentials. An error saying the server is too old means it lacks the v5 API: tell the user to run `supermemory local upgrade`; authentication remains unknown (`null`). Timeout / connection error / `5xx` means unavailable. `authenticated: false` without an HTTP status means no key was found. An invalid v5 namespace diagnostic means no request was sent: report the named scope-setting keys, never invent a new scope or suggest changing credentials. Never print credentials.
2. Call the `whoAmI` MCP tool if the supermemory MCP server is connected (on a local server, which has no `whoAmI`, call `get_profile`), and say whether the MCP path works too.
3. Report: authenticated, not authenticated, or unknown as the probe actually establishes, key source, the active project namespace, API reachability (with the probe's HTTP status), and MCP reachability.

If no key was found, tell the user a new session will open the browser login automatically, or they can set `SUPERMEMORY_API_KEY`. If they logged out, automatic login is paused: they reconnect with `node "$(node "$HOME/.bob/plugins/supermemory/hooks/which-root.js")/hooks/lib/auth.js" login`. Do not prescribe re-authentication for an outdated server or a namespace validation error.

If the probe returns `pendingScopes`, the repo's config asks for those memory spaces and they stay off until the user runs `/supermemory-allow-scope`. If it returns `ignoredProjectSettings`, those connection settings in the repo's config are ignored: the server URL and key come only from the environment or the saved login.
