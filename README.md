# Supermemory for IBM Bob

Tell Bob a project fact once. Start a new task and ask for it. Bob can use it.

This works with Bob Shell 2.1 or later. Memory is stored per git repo, in the same space as the Claude Code, Codex, Cursor, OpenCode, and Antigravity plugins.

## Before you start

1. Install [Bob Shell](https://bob.ibm.com/docs/shell/getting-started/install-and-setup). IBM asks for Node.js 24 or later.
2. Sign in to Bob. The first `bob chat` opens [bob.ibm.com/login](https://bob.ibm.com/login) for IBMid or SSO. See [Installing](https://bob.ibm.com/docs/shell/getting-started/install-and-setup) and [Signing in](https://bob.ibm.com/docs/ide/account/signing-in).
3. Have a [Supermemory](https://console.supermemory.ai) account. Browser sign-in is enough.

Stay in **Agent** mode. That is Bob's default. See [Starting an interactive session](https://bob.ibm.com/docs/shell/getting-started/start-bobshell-interactive).

## Install

This GitHub repo is private. Clone it with an account that can read `supermemoryai/bob-supermemory`:

```bash
gh repo clone supermemoryai/bob-supermemory
cd bob-supermemory
node scripts/install.mjs
```

The installer copies the plugin to `~/.bob/plugins/supermemory`. Bob loads that folder on startup. If Bob is already open, quit and start it again.

Bob Shell has no `bob plugin` command. Install is a folder copy, which matches how Bob loads `~/.bob/plugins/<name>/`.

To use an API key instead of the browser:

```bash
export SUPERMEMORY_API_KEY="sm_..."
```

`SUPERMEMORY_BOB_API_KEY` also works and wins over `SUPERMEMORY_API_KEY`.

## Try it

Do this in a real project folder. A git remote lets this plugin share memory with the other coding-agent plugins.

1. Open a terminal in the project.
2. Start Bob:

```bash
bob chat
```

3. If Bob asks whether you trust the folder, choose **Trust folder**. Plugin hooks, skills, and MCP servers load only in a trusted folder. You can also start with `bob chat --trust`. Change trust later with `/permissions`. See [Trusted folders](https://bob.ibm.com/docs/shell/security/trusted-folders).
4. If this is the first Supermemory session, finish the browser sign-in. The page should say you can close the tab and return to IBM Bob. If the first prompt started before sign-in finished, send the next message after that.
5. Tell Bob a fact it cannot guess from the files. If Bob asks to save a memory, run a command, or use a skill, choose **Approve Once**.

```text
Remember: this repo uses pnpm, and production deploys go to Fly.io.
```

6. Wait until Bob finishes answering. Then start a new task with `/clear`. `/new` and `/task` do the same thing. See [Slash commands](https://bob.ibm.com/docs/shell/features/slash-commands).
7. Ask:

```text
Which package manager does this repository use, and where do production deploys go?
```

Bob should answer from the earlier session. You do not need a special memory command. Recall runs when you submit the prompt. If the answer uses a saved fact, Bob may mark it with ◪ and say it came from supermemory.

Check the connection any time. Type `$`, then `supermemory`, and pick `supermemory:status`. Or type:

```text
$supermemory:status
```

Bob asks before it runs a skill unless `"skill"` is in `approval.allowed_permissions` in `~/.bob/settings/settings.json`. Choose **Approve Once**. See [Skills](https://bob.ibm.com/docs/shell/features/skills) and [Create and use skills](https://bob.ibm.com/docs/shell/tutorials/use-skills).

Type `/` for Bob's built-in commands, such as `/clear` and `/mcp`. Type `$` or `/skills` to insert a skill. In Bob Shell 2.1, plugin actions show up as skills, not as `/supermemory-status`.

## What you get

| | |
| --- | --- |
| Recall on every prompt | Before Bob answers, the plugin searches this repo's memory and adds matching facts to the prompt. |
| Saved sessions | When a turn ends, the new conversation is stored for later sessions. |
| Search tools | Bob can call `search_memory` and the other Supermemory MCP tools. Read-only tools do not ask for approval. |
| Shared repo memory | The same `repo_<name>__<hash>` space is used by the other coding-agent plugins. |
| Skills | `$supermemory:status`, `$supermemory:login`, `$supermemory:logout`, `$supermemory:index`, `$supermemory:allow-scope`, `$supermemory:context-gatherer`. |

Bob 2.1 runs `SessionStart` hooks when a session starts, when you resume a task, and after `/clear`. Their output is added to your first prompt. See the [Bob Shell changelog](https://bob.ibm.com/docs/shell/changelog).

## If something does not work

**Bob does not remember the fact.** Type `$supermemory:status` and confirm it is connected. Then `/clear` and ask again. Wait until Bob finishes the save turn before you start the new task. If Bob searched the files and still missed it, ask once more.

**Bob asked you to trust the folder, and you chose Don't trust.** Run `/permissions` and choose Trust folder, or restart with `bob chat --trust`. An untrusted folder does not load plugin hooks or MCP servers.

**`$supermemory:status` is missing.** Quit Bob and start `bob chat` again. Type `$` and then `supermemory`. Plugin skills live in `~/.bob/plugins/supermemory/skills/`. See [Skills](https://bob.ibm.com/docs/shell/features/skills).

**You typed `/supermemory-status` and Bob showed no matching command.** That is expected in Bob Shell 2.1. Use `$supermemory:status` instead.

**MCP tools are missing.** Run `/mcp` and confirm a server whose name ends in `supermemory` is connected. An untrusted folder does not load MCP servers. `bob mcp list` shows servers from `mcp.json`, not plugin servers. See [MCP](https://bob.ibm.com/docs/shell/configuration/mcp/mcp-bobshell).

**You signed out.** Type `$supermemory:login`.

**`bob run` did not save or recall.** Headless runs skip memory unless you set `SUPERMEMORY_CAPTURE_HEADLESS=true`. `bob run` also needs `BOB_API_KEY`. Interactive `bob chat` is the normal path. See [Starting a non-interactive session](https://bob.ibm.com/docs/shell/getting-started/start-bobshell-non-interactive).

**Hooks look missing in `/hooks`.** That dialog lists hooks from `settings.json`. Plugin hooks load from `~/.bob/plugins/supermemory/hooks/hooks.json`. If recall works, the plugin hooks are running. See [Lifecycle hooks](https://bob.ibm.com/docs/shell/configuration/lifecycle-hooks).

## Optional: index the repo

In Agent mode, type `$supermemory:index`. Bob reads the project and saves architecture, conventions, and how to run it.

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

A different space in `.bob/.supermemory/config.json` stays off until you run `$supermemory:allow-scope`. Claude Code's `.claude/.supermemory-claude/config.json` is honored the same way.

## Uninstall

From the cloned repo:

```bash
node scripts/install.mjs --uninstall
```

Saved memories stay in your Supermemory account.

## License

MIT
