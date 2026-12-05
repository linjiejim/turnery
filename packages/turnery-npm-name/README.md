# turnery

**There is nothing to install here.** This package only holds the name `turnery` on npm.

[Turnery](https://github.com/linjiejim/turnery) is a macOS desktop app for parametric CAD — a feature tree, kernel-checked requirements, and a window that rebuilds as a coding agent works. Install it from the [latest release](https://github.com/linjiejim/turnery/releases/latest).

To connect an agent, the app's **Connect an agent** panel shows the command for yours. For Claude Code, Codex and WorkBuddy the plugin is the shortest route:

```
/plugin marketplace add linjiejim/turnery
/plugin install turnery@turnery
```

For any other MCP client, [`turnery-mcp`](https://www.npmjs.com/package/turnery-mcp) starts the server that ships inside the app:

```json
{ "mcpServers": { "turnery": { "command": "npx", "args": ["-y", "turnery-mcp"] } } }
```

MIT licensed. Source: <https://github.com/linjiejim/turnery>
