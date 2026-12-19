---
description: Sign Supermemory out of IBM Bob
---

Sign out of Supermemory only when the user asked to disconnect it.

1. Run:
   ```
   node "$(node "$HOME/.bob/plugins/supermemory/hooks/which-root.js")/hooks/lib/auth.js" logout
   ```
2. Tell the user that memory is now off until they run `/supermemory-login`. Memories already saved stay in their Supermemory account.
