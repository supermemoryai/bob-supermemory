---
name: logout
description: >-
  Sign out of Supermemory. Use only when the user asks to sign out or
  disconnect.
user-invocable: true
disable-model-invocation: true
---

Sign out of Supermemory.

1. Run:

   ```
   ROOT="$HOME/.bob/plugins/supermemory"
   [ -f "$ROOT/plugin.json" ] || ROOT=".bob/plugins/supermemory"
   node "$ROOT/hooks/lib/auth.js" logout
   ```

2. Tell the user that the saved login was cleared and automatic sign-in is paused. If they configured `SUPERMEMORY_BOB_API_KEY` or `SUPERMEMORY_API_KEY`, they must also unset those keys and restart Bob to disconnect. Never display their values. Saved memories stay in their Supermemory account.
