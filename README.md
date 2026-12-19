# bob-supermemory

Persistent memory for IBM Bob, powered by [Supermemory](https://supermemory.ai).

Bob recalls project context on every prompt, saves what you work on, and shares one memory space per repository with the Claude Code, Codex, Cursor, OpenCode, and Antigravity plugins.

## Installation

Requires Node.js 22.15+ (the same floor as Bob Shell) and Bob Shell 2.1+.

```bash
git clone https://github.com/supermemoryai/bob-supermemory.git
cd bob-supermemory
node scripts/install.mjs
```

That copies the plugin to `~/.bob/plugins/supermemory` and installs slash commands under `~/.bob/commands/`. Bob loads custom agents only from a workspace `.bob/agents/` folder, so copy `agents/context-gatherer.md` there if you want it as a subagent. The `supermemory:context-gatherer` skill works without that copy.

Trust the project folder (`--trust`, or `/permissions`). Bob runs plugin hooks only in trusted folders. `bob run` treats a folder as trusted unless that folder was marked untrusted.

Start a new Bob session. The first one opens the browser to connect Supermemory. To use an API key instead:

```bash
export SUPERMEMORY_API_KEY="sm_..."
```

`SUPERMEMORY_BOB_API_KEY` also works and wins over `SUPERMEMORY_API_KEY`.

Bob starts plugin MCP servers with a short environment list (`HOME`, `PATH`, and a few others). This plugin copies the Supermemory key and URL variables into the MCP server so an env key works for tools as well as hooks. After browser login, the saved credentials file is enough.

## Features

| | |
| --- | --- |
| Direct recall | Before Bob answers a prompt, the hook searches extracted memories and injects fresh matches. Until those memories exist, Bob can still search saved sessions with `search_memory`. |
| Hosted MCP tools | `search_memory`, `add_memory`, `whoAmI`, and the rest use the same credentials as the hooks. Read-only tools are always allowed. |
| Auto capture | When a turn ends, new conversation text is saved from Bob's local task database. |
| Shared repo memory | Captures use `repo_<name>__<hash>`, the same space as the other coding-agent plugins. |
| Skills and slash commands | `/supermemory-index`, `/supermemory-status`, `/supermemory-allow-scope`, `/supermemory-login`, `/supermemory-logout`. |
| Context gatherer | A skill fans out searches and returns a short brief. Copy `agents/context-gatherer.md` into `.bob/agents/` to use it as a subagent. |

## How it works

Bob plugins can bundle `plugin.json`, `skills/`, `mcp.json`, and `hooks/hooks.json`. This plugin registers four hooks:

| Hook | What it does |
| --- | --- |
| `SessionStart` | Signs in if needed and injects profile context for this project. |
| `UserPromptSubmit` | Searches Supermemory with the prompt and injects matches. |
| `PreToolUse` | Shows read-only Supermemory activity. It does not approve writes. |
| `Stop` | Hands the new turns to a background worker. Bob waits for Stop, so the worker keeps the turn short. |

Bob's Stop payload has no transcript path. Capture reads `~/.bob/db/bob.db` by task id (`~/.bob/dev-db/bob.db` when `NODE_ENV=development`), skips system rows, redacts secrets, and uploads the turns. Cloud does not yet parse IBM Bob session JSONL, so the plugin formats the turns before upload.

Headless runs (`bob run`, `-p`, `--prompt`) skip memory unless `SUPERMEMORY_CAPTURE_HEADLESS=true`. Subagent and subtask rows are skipped unless `SUPERMEMORY_CAPTURE_SUBAGENTS=true`.

## Shared memory

```text
repo_<project-name>__<remote-hash>
sm_scope: personal
```

A namespace pinned in `.bob/.supermemory/config.json` or Claude Code's `.claude/.supermemory-claude/config.json` is honored after you allow a foreign space with `/supermemory-allow-scope`.

## Configuration

Global settings live in `~/.supermemory-bob/settings.json`. Credentials live in `~/.supermemory-bob/credentials.json`.

| Variable | Purpose |
| --- | --- |
| `SUPERMEMORY_API_KEY` | Cloud or local server key |
| `SUPERMEMORY_BOB_API_KEY` | Bob-specific key; wins over `SUPERMEMORY_API_KEY` |
| `SUPERMEMORY_API_URL` | REST base URL |
| `SUPERMEMORY_MCP_URL` | Hosted MCP override |
| `SUPERMEMORY_CAPTURE_HEADLESS` | Capture `bob run` sessions |
| `SUPERMEMORY_DEBUG` | Debug logs on stderr |

## Uninstall

```bash
node scripts/install.mjs --uninstall
```

## License

MIT
