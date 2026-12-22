// The MCP servers that this computer's editors have configured, by name only, and what each could
// give a video. The assistant's own tool list in the chat is the truth (servers that extensions add
// are not in these files); this list is in `status` so the assistant looks at its tools and offers
// the ones that fit the topic. Only names are read: never URLs, keys, tokens or other values.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { IS_WINDOWS, ROOT } from "./env.ts";

/** An MCP server found in an editor's settings, by name, with what it could give a video. */
export interface McpServer {
  name: string;
  editor: string;
  scope: string;
  kind: string;
  gives: string;
}

/** The settings of an editor, as far as MCP servers go: only the keys of these maps are read. */
interface EditorConfig {
  servers?: Record<string, unknown>;
  mcpServers?: Record<string, unknown>;
  mcp?: { servers?: Record<string, unknown> };
  "mcp.servers"?: Record<string, unknown>;
}

/** What a kind of server can give a video, matched against the server's name. */
const KINDS = [
  { match: /atlassian|jira|confluence|rovo/i, kind: "Jira and Confluence", gives: "the ticket or the page behind the topic: the flow, the steps, the definitions" },
  { match: /coralogix|grafana|datadog|prometheus|new.?relic|sentry|kibana|elastic|splunk/i, kind: "metrics and logs", gives: "real numbers for the charts, with their source and period" },
  { match: /fullstory|amplitude|mixpanel|hotjar|posthog|analytics/i, kind: "product analytics", gives: "funnels, conversion and usage numbers" },
  { match: /github|gitlab|bitbucket|azure.?devops/i, kind: "code and pull requests", gives: "how something is built: repos, pull requests, pipelines" },
  { match: /teamcity|jenkins|circleci|argo/i, kind: "CI and deploys", gives: "the build and deploy steps and how long they take" },
  { match: /figma/i, kind: "designs", gives: "screens, icons and brand assets" },
  { match: /draw\.?io|mermaid|excalidraw|miro|lucid/i, kind: "diagrams", gives: "existing architecture and flow pictures to animate" },
  { match: /playwright|puppeteer|browser|chrome/i, kind: "browser", gives: "screenshots of a flow in a test environment, with a test account" },
  { match: /slack|teams|outlook|gmail|mail/i, kind: "messages", gives: "context from a thread or a decision (read only)" },
  { match: /notion|linear|clickup|monday|asana|trello/i, kind: "docs and tasks", gives: "the plan or the spec behind the topic" },
  { match: /postgres|mysql|bigquery|snowflake|databricks|redshift|\bhex\b/i, kind: "data", gives: "query results for the charts, as totals and shares" },
];

/** Runs `onCode` on every character outside strings and copies string characters as they are. */
function outsideStrings(text: string, onCode: (text: string, i: number) => { add: string; skip: number }): string {
  let out = "";
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      out += c;
      if (c === "\\") out += text[++i] ?? "";
      else if (c === '"') inString = false;
    } else if (c === '"') {
      inString = true;
      out += c;
    } else {
      const step = onCode(text, i);
      out += step.add;
      i += step.skip;
    }
  }
  return out;
}

/** JSON with comments and trailing commas, as VS Code and Cursor write it. */
function parseJsonc(text: string): unknown {
  // First the comments, so a comment after the last entry cannot hide a trailing comma.
  const noComments = outsideStrings(text.replace(/^﻿/, ""), (t, i) => {
    if (t[i] === "/" && t[i + 1] === "/") {
      const end = t.indexOf("\n", i);
      return { add: "\n", skip: (end < 0 ? t.length : end) - i };
    }
    if (t[i] === "/" && t[i + 1] === "*") {
      const end = t.indexOf("*/", i + 2);
      return { add: " ", skip: (end < 0 ? t.length : end + 2) - i - 1 };
    }
    return { add: t[i], skip: 0 };
  });
  const noTrailingCommas = outsideStrings(noComments, (t, i) => ({
    add: t[i] === "," && /^\s*[}\]]/.test(t.slice(i + 1)) ? "" : t[i],
    skip: 0,
  }));
  return JSON.parse(noTrailingCommas);
}

function userDir(app: string): string {
  if (IS_WINDOWS) return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), app, "User");
  if (process.platform === "darwin") return join(homedir(), "Library", "Application Support", app, "User");
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), app, "User");
}

function listDir(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

/** The editor config files that can hold MCP servers, with the key each one uses. */
function configFiles(): Array<{ file: string; editor: string; scope: string }> {
  const files: Array<{ file: string; editor: string; scope: string }> = [];
  for (const app of ["Code", "Code - Insiders"]) {
    const dir = userDir(app);
    const editor = app === "Code" ? "VS Code" : "VS Code Insiders";
    files.push({ file: join(dir, "mcp.json"), editor, scope: "user" });
    files.push({ file: join(dir, "settings.json"), editor, scope: "user" });
    for (const profile of listDir(join(dir, "profiles"))) {
      files.push({ file: join(dir, "profiles", profile, "mcp.json"), editor, scope: "user profile" });
    }
  }
  files.push({ file: join(ROOT, ".vscode", "mcp.json"), editor: "VS Code", scope: "this repo" });
  files.push({ file: join(homedir(), ".cursor", "mcp.json"), editor: "Cursor", scope: "user" });
  files.push({ file: join(ROOT, ".cursor", "mcp.json"), editor: "Cursor", scope: "this repo" });
  return files;
}

/** [{ name, editor, scope, kind, gives }] for every MCP server found, once per name. */
export function mcpServers(): McpServer[] {
  const found = new Map<string, McpServer>();
  for (const { file, editor, scope } of configFiles()) {
    if (!existsSync(file)) continue;
    let config: EditorConfig;
    try {
      config = parseJsonc(readFileSync(file, "utf8")) as EditorConfig;
    } catch {
      continue; // A file we cannot read gives no names; the assistant's own tool list still does.
    }
    const servers = config.servers ?? config.mcpServers ?? config.mcp?.servers ?? config["mcp.servers"] ?? {};
    for (const name of Object.keys(servers)) {
      if (found.has(name)) continue;
      const known = KINDS.find((k) => k.match.test(name));
      found.set(name, {
        name,
        editor,
        scope,
        kind: known?.kind ?? "other",
        gives: known?.gives ?? "unknown: ask the user what it holds",
      });
    }
  }
  return [...found.values()];
}
