---
name: login
description: >-
  Connect Supermemory to IBM Bob through a browser sign-in. Use when the user
  asks to sign in or reconnect Supermemory, or after a status check shows it is
  not connected.
user-invocable: true
disable-model-invocation: true
---

Connect Supermemory.

1. Run, from the current project:

   ```
   ROOT="$HOME/.bob/plugins/supermemory"
   [ -f "$ROOT/plugin.json" ] || ROOT=".bob/plugins/supermemory"
   node "$ROOT/hooks/lib/auth.js" login
   ```

2. Relay the command's message. If a browser window opened, tell the user to finish signing in there.
3. If no browser can open, tell the user to set `SUPERMEMORY_API_KEY` or `SUPERMEMORY_BOB_API_KEY` to an API key from https://console.supermemory.ai.
