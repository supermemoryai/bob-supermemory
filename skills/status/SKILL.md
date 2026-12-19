---
name: status
description: >-
  Check whether Supermemory is connected: sign-in state, this project's memory
  space, and API reachability. Use when the user asks about Supermemory status
  or memory seems not to work.
user-invocable: true
---

Report the user's Supermemory status.

1. Resolve the plugin directory, then run the bundled probe from the current project. It never prints credentials:

   ```
   ROOT="$HOME/.bob/plugins/supermemory"
   [ -f "$ROOT/plugin.json" ] || ROOT=".bob/plugins/supermemory"
   node "$ROOT/hooks/status.js"
   ```

2. Interpret the result:
   - `200` with `authenticated: true` means profile access working.
   - `401` means authentication failed.
   - `403` is permission denied, not proof of bad credentials.
   - An error saying the server is too old means it lacks the v5 API: tell the user to run `supermemory local upgrade`. Authentication remains unknown.
   - Timeout / connection error / `5xx` means unavailable.
   - `authenticated: false` without an HTTP status means no key was found.
3. If the supermemory MCP server is connected, call `whoAmI` (or `get_profile` on a local server) and say whether the MCP path works too.
4. Report authenticated / not / unknown, key source, project namespace, API reachability, and MCP reachability. Never print credentials.

If no key was found, a new session opens browser login automatically, or the user can set `SUPERMEMORY_API_KEY`. If they logged out, they reconnect with `node "$ROOT/hooks/lib/auth.js" login`.

If the probe returns `pendingScopes`, those spaces stay off until the user runs the allow-scope skill or `/supermemory-allow-scope`.
