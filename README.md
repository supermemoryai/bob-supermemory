# Supermemory for IBM Bob

Bob remembers this repository across sessions. Tell it a decision once. The next session can use it.

Works with Bob Shell 2.1+ and the same project memory space as the Claude Code, Codex, Cursor, OpenCode, and Antigravity plugins.

## Before you start

1. Install [Bob Shell](https://bob.ibm.com/docs/shell/getting-started/install-and-setup). IBM asks for Node.js 24 or later.
2. Sign in to Bob. Interactive sessions use IBMid or SSO. `bob run` needs `BOB_API_KEY`.
3. Have a [Supermemory](https://console.supermemory.ai) account. Browser sign-in is enough. An API key also works.

This installer needs Node.js 22.15 or later on your PATH, because the hooks read Bob's local task database.

## Install

The GitHub repo is private. Clone it with an account that can read `supermemoryai/bob-supermemory`:

```bash
gh repo clone supermemoryai/bob-supermemory
cd bob-supermemory
node scripts/install.mjs
```

The installer copies the plugin to `~/.bob/plugins/supermemory` and adds slash commands under `~/.bob/commands/`. Bob loads both on the next session. Restart Bob if a session is already open.

To use an API key instead of the browser:

```bash
export SUPERMEMORY_API_KEY="sm_..."
```

`SUPERMEMORY_BOB_API_KEY` also works and wins over `SUPERMEMORY_API_KEY`.

## Try it

1. Open a terminal in your project.
2. Start Bob:

```bash
bob chat
```

3. If Bob asks whether you trust the folder, choose **Trust folder**. Plugin hooks, skills, and MCP servers load only in a trusted folder. You can also start with `bob chat --trust`.
4. If this is the first Supermemory session, finish the browser sign-in. Memory turns on from your next message if the first prompt started before sign-in finished.
5. Tell Bob a fact it cannot guess from the files:

```text
Remember: this repo uses pnpm, and production deploys go to Fly.io.
```

6. Start a new task with `/clear`, or quit and run `bob chat` again.
7. Ask:

```text
Which package manager does this repository use, and where do production deploys go?
```

Bob should answer from the earlier session. Lines that came from Supermemory are marked with ◪.

Check the connection any time:

```text
/supermemory-status
```

## What you get

| | |
| --- | --- |
| Recall on every prompt | Before Bob answers, the plugin searches this repo's memory and adds matching facts to the prompt. No extra command. |
| Saved sessions | When a turn ends, the new conversation is stored for later sessions. |
| Search tools | Bob can call `search_memory` and the other Supermemory MCP tools. Read-only tools do not ask for approval. |
| Shared repo memory | The same `repo_<name>__<hash>` space is used by the other coding-agent plugins. |
| Commands | `/supermemory-status`, `/supermemory-login`, `/supermemory-logout`, `/supermemory-index`, `/supermemory-allow-scope`. |

Plugin skills also appear as `$supermemory:status`, `$supermemory:index`, and `$supermemory:context-gatherer`. Type `$` to open Bob's skill picker, or `/skills`. Bob asks before it runs a skill unless `"skill"` is in `approval.allowed_permissions`. See [Skills](https://bob.ibm.com/docs/shell/features/skills).

## If something does not work

**Bob does not remember the fact.** Confirm `/supermemory-status` says authenticated. Then ask again in a new task. The first save can take a short time to become searchable.

**`/supermemory-status` is missing.** Restart Bob after install. Type `/supermemory` and look for the command.

**MCP tools are missing.** Run `/mcp` and confirm the supermemory server is connected. Trusted-folder rules apply: an untrusted folder does not load MCP servers. See [Trusted folders](https://bob.ibm.com/docs/shell/security/trusted-folders) and [MCP](https://bob.ibm.com/docs/shell/configuration/mcp/mcp-bobshell).

**Hooks did not run.** In a session, run `/hooks` and confirm the Supermemory hooks are listed and on. See [Lifecycle hooks](https://bob.ibm.com/docs/shell/configuration/lifecycle-hooks).

**You signed out.** Run `/supermemory-login`.

**`bob run` did not save or recall.** Headless runs skip memory unless you set `SUPERMEMORY_CAPTURE_HEADLESS=true`. Interactive `bob chat` is the normal path.

## Optional: index the repo

In Agent mode, run `/supermemory-index`. Bob reads the project and saves architecture, conventions, and how to run it.

For a deeper memory brief before a large task, type `$supermemory:context-gatherer`.

Bob loads custom subagents from the project's `.bob/agents/` folder. To use the gatherer as a subagent in one repo:

```bash
mkdir -p .bob/agents
cp ~/.bob/plugins/supermemory/agents/context-gatherer.md .bob/agents/
```

## Shared memory

Each git repo gets one space:

```text
repo_<project-name>__<remote-hash>
```

A different space in `.bob/.supermemory/config.json` stays off until you run `/supermemory-allow-scope`. Claude Code's `.claude/.supermemory-claude/config.json` is honored the same way.

## Uninstall

From the cloned repo:

```bash
node scripts/install.mjs --uninstall
```

Saved memories stay in your Supermemory account.

## License

MIT
