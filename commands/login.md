---
description: Connect Supermemory through a browser sign-in
---

Connect Supermemory.

1. Run, from the current project:
   ```
   node "$(node "$HOME/.bob/plugins/supermemory/hooks/which-root.js")/hooks/lib/auth.js" login
   ```
2. Relay the command's message. If a browser window opened, tell the user to finish signing in there.
3. If no browser can open, tell the user to set `SUPERMEMORY_API_KEY` or `SUPERMEMORY_BOB_API_KEY` to an API key from https://console.supermemory.ai instead.
