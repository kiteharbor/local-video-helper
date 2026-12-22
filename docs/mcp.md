# MCP servers and tools that help

Once you know the topic of a video, offer the MCP servers that fit it, by name, and ask before you
read anything (`AGENTS.md` section 2). Your own tool list in the chat is the truth. `./video
status --json` also lists, under `mcp.servers`, the servers configured in this computer's VS Code
and Cursor settings, with the kind of material each can give. It reads only their names.

| Server or tool | Use in a video | Rules |
| --- | --- | --- |
| GitHub (MCP or `gh` CLI) | Explain a PR, a release, a repo or a pipeline (GitHub Actions) | Read only. Show code as short, readable excerpts. |
| An issue tracker or a wiki (Jira, Confluence, Linear, Notion) | Process steps, definitions, the ticket behind the topic | Read only. Link the page or ticket in `brief.md`. Do not copy personal data. |
| Metrics and logs (Grafana, Sentry and the like) | Real numbers for metric videos | Read only. Aggregates only. Write the query, the time range and the dashboard name in `data.json`. |
| Playwright or another browser tool | Screenshots of a web flow | Test environments and test accounts only. Crop to the part that matters. Save under `videos/<name>/assets/`. |
| Figma | Designs, icons, brand assets | Export SVG or PNG into `assets/`. |
| draw.io | Architecture and flow diagrams | Export SVG into `videos/<name>/assets/` and animate parts with GSAP. |
| Slack | Context only | Never post. |

## How to see what you have

- **VS Code with Copilot:** Command Palette, "MCP: List Servers". Servers live in
  `.vscode/mcp.json` (this repo) or in the user's `mcp.json`. The tools picker in Copilot Chat
  shows which tools are on.
- **Cursor:** Cursor Settings, "MCP". Servers live in `.cursor/mcp.json` (this repo) or in
  `~/.cursor/mcp.json`.

## Recommend, do not install

When a server would help, tell the user what it adds and where to get it. Do not add servers,
API keys or tokens yourself. Most servers need a personal token, and the user decides on its
scope (read only where possible).
