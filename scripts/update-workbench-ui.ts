// Copies the built files of Workbench UI, the look that Kite Harbor's internal tools share, into
// tools/ui/workbench-ui/: the stylesheet, its tokens, and the JS modules that the tool's own pages
// use, with the modules those import and their types. Each copy starts with a line that names the
// kit's version and commit. Never edit the copies: change the kit, then run this again.
//
//   node scripts/update-workbench-ui.ts [the workbench-ui folder]   (default: ../workbench-ui)
//
// It reads the kit's dist/ folder as it is on disk; build the kit first if its sources changed.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEST = join(ROOT, "tools", "ui", "workbench-ui");
/** The stylesheets: the whole kit for the tool's pages, the tokens alone for the interactive page's player. */
const STYLES = ["workbench.css", "tokens.css"];
/** The modules that the pages import. The modules they import come along. */
const MODULES = ["theme.js", "toast.js", "dialog.js", "icons.js"];

const kit = resolve(process.argv[2] ?? process.env.WORKBENCH_UI ?? join(ROOT, "..", "workbench-ui"));
const dist = join(kit, "dist");
if (!existsSync(join(dist, "workbench.css"))) {
  console.error(`No Workbench UI build in ${dist}. Give the kit's folder: node scripts/update-workbench-ui.ts <folder>`);
  process.exit(1);
}

const kitPackage: { name?: string; version?: string } = JSON.parse(readFileSync(join(kit, "package.json"), "utf8"));
const git = (args: string[]): string => {
  const r = spawnSync("git", ["-C", kit, ...args], { encoding: "utf8", windowsHide: true });
  return r.status === 0 ? r.stdout.trim() : "";
};
const commit = git(["rev-parse", "--short=7", "HEAD"]) || "unknown";
const changed = git(["status", "--porcelain", "--", "dist"]) ? ", with changes in dist that are not committed" : "";
const stamp = `Workbench UI ${kitPackage.version ?? "unknown"} (commit ${commit}${changed}). Copied by scripts/update-workbench-ui.ts: do not edit, run the script again.`;

// The modules the pages use, and every module they import, however deep.
const modules = new Set<string>();
const queue = [...MODULES];
while (queue.length) {
  const name = queue.shift() as string;
  if (modules.has(name)) continue;
  const file = join(dist, "js", name);
  if (!existsSync(file)) throw new Error(`The kit has no js/${name}.`);
  modules.add(name);
  for (const match of readFileSync(file, "utf8").matchAll(/\bfrom\s+["']\.\/([\w.-]+\.js)["']/g)) queue.push(match[1] as string);
}

rmSync(DEST, { recursive: true, force: true });
mkdirSync(join(DEST, "js"), { recursive: true });
const copied: string[] = [];
const copy = (from: string, to: string, comment: (line: string) => string): void => {
  writeFileSync(to, `${comment(stamp)}\n${readFileSync(from, "utf8")}`);
  copied.push(relative(ROOT, to).replaceAll("\\", "/"));
};
for (const css of STYLES) copy(join(dist, css), join(DEST, css), (line) => `/* ${line} */`);
for (const name of [...modules].sort()) {
  copy(join(dist, "js", name), join(DEST, "js", name), (line) => `// ${line}`);
  const types = name.replace(/\.js$/, ".d.ts");
  if (existsSync(join(dist, "js", types))) copy(join(dist, "js", types), join(DEST, "js", types), (line) => `// ${line}`);
}

console.log(stamp.split(". Copied")[0]);
for (const file of copied) console.log(`  ${file}`);
