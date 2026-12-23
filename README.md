# Supermemory for IBM Bob

Give [Bob Shell](https://bob.ibm.com/docs/shell) project memory across tasks. Tell Bob about a decision, start a new task with `/clear`, and ask about it later.

## Install

You'll need [Bob Shell 2.1 or later](https://bob.ibm.com/docs/shell/getting-started/install-and-setup), Node.js 24 or later with npm, and a [Supermemory account](https://console.supermemory.ai).

If `npx supermemory@latest plugin --help` lists `bob`, run the following command.

```sh
npx supermemory@latest plugin --only bob
```

You can also install directly from GitHub with Git installed.

```sh
npx github:supermemoryai/bob-supermemory
```

If npm 12 reports `EALLOWGIT`, allow the GitHub package for this command with `npx --allow-git=root github:supermemoryai/bob-supermemory`.

The installer checks `bob --version` and copies the plugin to `~/.bob/plugins/supermemory`. You don't need to clone this repo or build anything.

1. Restart `bob chat` in a project you trust. Sign in to Bob if prompted. Stay in Agent mode.
2. If Bob asks about [folder trust](https://bob.ibm.com/docs/shell/security/trusted-folders), review the project before choosing **Trust folder**.
3. If you haven't signed in to Supermemory yet, complete sign-in in your browser. In Bob, type `$supermemory:status` to check the connection. Bob may ask you to approve the skill or command.

Once connected, the plugin automatically sends prompts and conversation turns to Supermemory. See [what gets shared](#what-gets-shared) before using it with sensitive projects.

### Try it

In a test project, tell Bob a fact it can't find in your files.

> Remember that the release mascot for this project is a cobalt heron.

Wait for Bob to finish, run `/clear`, then ask in the same folder.

> What is the release mascot for this project?

Bob should recall the cobalt heron. A ◪ next to an answer means Bob used Supermemory. Saves run in the background, so a new fact can take a moment to appear.

## What gets shared

- **Session start** loads your project profile, including when you resume a task or run `/clear`.
- **Prompt search** sends up to 500 characters of a prompt to find relevant memories and documents. It skips short prompts and commands starting with `/`, `!`, or `#`.
- **Automatic saving** reads the current task from Bob's local SQLite database and uploads new user and assistant text with task and project metadata. This can include code you paste or Bob repeats. It does not index your files during installation.
- **Tools** let Bob search, save, and manage memories through the Supermemory MCP server. The plugin allows read-only tools without a separate prompt. Explicit tool calls are separate from automatic search and saving.
- **Diagnostics** can include the API route, error response, request ID, plugin version, and operating system when a Cloud request fails.

The plugin filters common credentials before automatic search and saving. Wrap an entire message in `<private>…</private>` to skip automatic search for that message and automatic saving of that turn, including Bob's reply. In a mixed message, only the marked text is redacted. Bob still receives your message, and its reply or a tool call can repeat information. Keep secrets out of prompts.

The plugin keeps its sign-in, settings, recent search results, and session tracking under `~/.supermemory-bob/`. See the [Supermemory privacy policy](https://supermemory.ai/privacy/).

### Project memory

Clones of the same Git repository share a space in your Supermemory account, based on the `origin` remote. Other Supermemory coding plugins using the same space can recall those memories too. Without a remote, the plugin uses the local path.

A different space requested by `.bob/.supermemory/config.json` or `.claude/.supermemory-claude/config.json` stays off until you approve it. Check the requested spaces with `$supermemory:status` before running `$supermemory:allow-scope`.

### Sign-in and headless runs

For an API key, set `SUPERMEMORY_BOB_API_KEY` or `SUPERMEMORY_API_KEY` in the environment that starts Bob. The Bob-specific key takes precedence, followed by the shared key, then the saved browser login. Keep keys out of project files.

Automatic memory hooks skip ordinary headless runs (`bob run`) by default. Set `SUPERMEMORY_CAPTURE_HEADLESS=true` to opt in. Subagent capture is off by default.

## Skills

Type `$` and search for `supermemory`, or open `/skills`. These are [Bob skills](https://bob.ibm.com/docs/shell/tutorials/use-skills).

| Skill | What it does |
| --- | --- |
| `$supermemory:status` | Checks sign-in, the active memory space, and API and MCP access. |
| `$supermemory:login` | Opens the browser to connect or reconnect. |
| `$supermemory:logout` | Clears the saved login and pauses automatic sign-in. Unset any environment keys separately. |
| `$supermemory:index` | Asks Bob to read the project and save its structure and conventions. |
| `$supermemory:context-gatherer` | Summarizes past decisions and open work before a task. |
| `$supermemory:allow-scope` | Approves the extra memory spaces requested by the project. |

To also install the optional context gatherer as a project subagent, copy `~/.bob/plugins/supermemory/agents/context-gatherer.md` into your project's `.bob/agents/` directory.

## Update or uninstall

Run the install command again to update. To uninstall, run either command below and restart Bob.

```sh
npx github:supermemoryai/bob-supermemory uninstall
```

```sh
node ~/.bob/plugins/supermemory/scripts/install.mjs --uninstall
```

Uninstalling removes the plugin directory. Your saved login, local state, and memories in Supermemory remain. To clear the saved login first, run `$supermemory:logout` in Bob.

## Troubleshooting

- **The installer can't find Bob.** Check `bob --version` in the same terminal. If GitHub downloads through npm are blocked, clone [this repository](https://github.com/supermemoryai/bob-supermemory) over HTTPS and run `node scripts/install.mjs` inside it.
- **The skill is missing.** Quit and reopen Bob, check `/permissions`, then type `$` and search for `supermemory`. The old `/supermemory-status` command isn't a Bob Shell skill.
- **Recall is empty.** Run `$supermemory:status`. Confirm the active project space, finish sign-in if needed, and retry after the save finishes. Run `/mcp` to check the Supermemory tool connection.

For help, [open an issue](https://github.com/supermemoryai/bob-supermemory/issues). Include your Bob, Node.js, and plugin versions. Remove credentials and private conversation text.

## Development

Run `npm ci` and `npm run release:check` to lint, test, and package the plugin. The runtime is included in the repository. See [release instructions](https://github.com/supermemoryai/bob-supermemory/blob/main/RELEASING.md).

[MIT license](LICENSE)
