---
name: context-gatherer
description: >-
  Gather deep background from Supermemory before substantial work. Use when
  starting significant work in a repo, resuming after time away, or when one
  memory search cannot cover the needed history.
user-invocable: true
---

Assemble the background needed before substantial work, from memories captured across past sessions.

1. Search this project's container by default (`search_memory` with no `containerTag` is already scoped to the repo). If the caller names a different space, resolve it with `listSpaces` and pass that `containerTag`.
2. Run several `search_memory` calls from different angles:
   - the specific task or files named in the prompt
   - recent decisions and conventions in this repo
   - known problems, gotchas, or unfinished work
   - the user's preferences relevant to this kind of task
3. When results reference other projects, follow up with targeted searches.

Return a brief, not a dump:

- Directly relevant memories, each with relative age and container.
- Conventions and preferences the work must respect.
- Open threads.
- Omit empty sections. If memory has nothing useful, say exactly that.

Every claim must come from a retrieved memory. Keep the brief under 300 words.
