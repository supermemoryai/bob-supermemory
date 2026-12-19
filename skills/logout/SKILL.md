---
name: logout
description: >-
  Sign Supermemory out of IBM Bob and pause automatic login. Use only when the
  user explicitly asks to sign out or disconnect Supermemory.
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

2. Tell the user that memory is now off until they sign in again. Memories already saved stay in their Supermemory account.
