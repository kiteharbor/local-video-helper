// Updates: which version this copy is, whether main on GitHub has a newer one, what changed, and
// how to install it. A Git clone updates with "git pull". A ZIP copy on a computer with Git fetches
// main into .local/update.git. A ZIP copy without Git updates from a new ZIP that the user downloads
// ("update --from"). A check runs at most every 6 hours, and Git never asks for a password: a check
// that needs one says that it could not check.

import { spawnSync } from "node:child_process";
import type { SpawnSyncOptionsWithStringEncoding, SpawnSyncReturns } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLI, IS_WINDOWS, LOCAL, ROOT, which } from "./env.ts";

/** Where updates come from: the GitHub repository in package.json, without "git+" and ".git". */
export const REPO_URL = repositoryUrl();
function repositoryUrl(): string {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { repository?: string | { url?: string } };
  const url = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  if (!url) throw new Error('package.json has no "repository": the tool needs it to look for updates.');
  return url.replace(/^git\+/, "").replace(/\.git$/, "");
}
const CACHE = join(LOCAL, "update.json");
const SEEN = join(LOCAL, "seen-version.json");
const BARE = join(LOCAL, "update.git");
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const RETRY_AFTER_FAIL_MS = 30 * 60 * 1000;
// What an update never touches: the tools this computer fetched, the user's videos and voices.
const KEEP = new Set([".git", ".local", "node_modules", "out", "voices"]);

/** A version and its lines in CHANGELOG.md. */
export interface ChangelogEntry {
  version: string;
  date: string;
  items: string[];
}

/** What checkUpdate() found, as cached in .local/update.json. */
export interface UpdateCheck {
  kind: string;
  current: string;
  latest: string | null;
  /** true or false, or null when this copy cannot check. */
  available: boolean | null;
  behind: number | null;
  coming: ChangelogEntry[];
  how: string;
  problem: string | null;
  checkedAt: string;
}

const TAR = IS_WINDOWS ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";

// The SSH command Git uses here: the one the user set up (or plain ssh), in batch mode, so a key
// with a passphrase or an unknown host makes the check fail at once instead of asking.
let batchSsh: string | null = null;
function sshCommand(): string {
  if (batchSsh) return batchSsh;
  const configured =
    process.env.GIT_SSH_COMMAND ||
    spawnSync("git", ["config", "--get", "core.sshCommand"], { cwd: ROOT, encoding: "utf8", windowsHide: true }).stdout?.trim() ||
    (process.env.GIT_SSH ? `"${process.env.GIT_SSH}"` : "ssh");
  batchSsh = /plink/i.test(configured) ? `${configured} -batch` : `${configured} -o BatchMode=yes`;
  return batchSsh;
}

/**
 * Git that never waits for a person: no terminal prompt, no credential manager window, no SSH
 * prompt, and no askpass helper. An editor sets its own GIT_ASKPASS in its terminal, which would
 * open a sign-in prompt; an empty GIT_ASKPASS also makes Git skip core.askPass and SSH_ASKPASS.
 */
function git(args: string[], opts: Partial<SpawnSyncOptionsWithStringEncoding> = {}): SpawnSyncReturns<string> {
  const env = {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GCM_INTERACTIVE: "never",
    GIT_ASKPASS: "",
    SSH_ASKPASS: "",
    SSH_ASKPASS_REQUIRE: "never",
    GIT_SSH_COMMAND: sshCommand(),
  };
  return spawnSync("git", ["-c", "core.askPass=", ...args], { cwd: ROOT, env, encoding: "utf8", timeout: 60000, windowsHide: true, ...opts });
}

// Git says the cause first ("Host key verification failed.") and the general advice after it.
const firstLine = (text: unknown): string => String(text ?? "").split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "no reason given";

const readJson = <T = unknown>(file: string): T | null => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};

export function currentVersion(): string {
  return readJson<{ version: string }>(join(ROOT, "package.json"))!.version;
}

/** Whether version a is newer than version b: 0.10.0 is newer than 0.9.2. */
export function newer(a: string, b: string): boolean {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}

/** The entries of a CHANGELOG.md, newest first: [{ version, date, items }]. */
export function changelog(text?: string): ChangelogEntry[] {
  const entries: ChangelogEntry[] = [];
  for (const line of (text ?? readFileSync(join(ROOT, "CHANGELOG.md"), "utf8")).split(/\r?\n/)) {
    const head = line.match(/^## (\d+\.\d+\.\d+) \((\d{4}-\d{2}-\d{2})\)/);
    const last = entries[entries.length - 1];
    if (head) entries.push({ version: head[1], date: head[2], items: [] });
    else if (last && line.startsWith("- ")) last.items.push(line.slice(2).trim());
    else if (last && last.items.length && /^ {2}\S/.test(line)) last.items[last.items.length - 1] += ` ${line.trim()}`;
  }
  // A note for the people who keep the file (an HTML comment) is not for users.
  return entries.map((e) => ({ ...e, items: e.items.map((item) => item.replace(/\s*<!--[\s\S]*?-->/g, "").trim()) }));
}

/**
 * What changed since the version this computer last saw, and marks the current version as seen. A
 * new user hears about everything in the welcome, so there is nothing new for them. A copy from
 * before 0.3.0 kept no version: it gets what came after 0.1.0.
 */
export function whatsNew({ firstRun }: { firstRun: boolean }): ChangelogEntry[] {
  const current = currentVersion();
  const seen = readJson<{ version?: string }>(SEEN)?.version ?? null;
  mkdirSync(LOCAL, { recursive: true });
  writeFileSync(SEEN, JSON.stringify({ version: current }));
  if (firstRun || (seen && !newer(current, seen))) return [];
  return changelog().filter((e) => newer(e.version, seen ?? "0.1.0") && !newer(e.version, current));
}

/** How this copy came to the computer: "clone" (Git), "zip" (Git is on the computer) or "zip-no-git". */
function copyKind(): "clone" | "zip" | "zip-no-git" {
  if (!which("git")) return "zip-no-git";
  if (existsSync(join(ROOT, ".git"))) {
    const remote = git(["remote", "get-url", "origin"]).stdout?.trim() ?? "";
    if (/video-helper/i.test(remote)) return "clone";
  }
  return "zip";
}

/** Fetches main for a ZIP copy into .local/update.git. Returns the error text, or null. */
function fetchIntoBare(): string | null {
  if (!existsSync(BARE)) {
    const init = git(["init", "--bare", "--quiet", BARE]);
    if (init.status !== 0) return (init.stderr || "git init failed").trim();
  }
  const r = git(["--git-dir", BARE, "fetch", "--quiet", "--depth", "1", `${REPO_URL}.git`, "main"]);
  return r.status === 0 ? null : (r.stderr || r.error?.message || "git fetch failed").trim();
}

/**
 * Whether main has something newer. Cached in .local/update.json for 6 hours (30 minutes after a
 * failed check). Returns { kind, current, latest, available, behind, coming, how, problem, checkedAt }:
 * available is true, false, or null when this copy cannot check.
 */
export function checkUpdate({ force = false }: { force?: boolean } = {}): UpdateCheck {
  const current = currentVersion();
  const cached = readJson<UpdateCheck>(CACHE);
  const age = cached ? Date.now() - Date.parse(cached.checkedAt) : Infinity;
  if (!force && cached?.current === current && age < (cached.problem ? RETRY_AFTER_FAIL_MS : CHECK_EVERY_MS)) return cached;

  const kind = copyKind();
  const result: UpdateCheck = { kind, current, latest: null, available: null, behind: null, coming: [], how: `${CLI} update`, problem: null, checkedAt: new Date().toISOString() };
  let remoteFile: ((path: string) => string) | null = null;
  if (kind === "clone") {
    const fetched = git(["fetch", "--quiet", "origin", "main"]);
    if (fetched.status !== 0) result.problem = `Could not reach GitHub: ${firstLine(fetched.stderr || fetched.error?.message)}`;
    else {
      result.behind = Number(git(["rev-list", "--count", "HEAD..origin/main"]).stdout.trim()) || 0;
      remoteFile = (path) => git(["show", `origin/main:${path}`]).stdout;
    }
  } else if (kind === "zip") {
    const problem = fetchIntoBare();
    if (problem) result.problem = `Could not reach GitHub: ${firstLine(problem)}`;
    else remoteFile = (path) => git(["--git-dir", BARE, "show", `FETCH_HEAD:${path}`]).stdout;
  } else {
    result.how = `Download the ZIP again (${REPO_URL}, Code, Download ZIP), then run: ${CLI} update --from <the ZIP file>`;
    result.problem = "Git is not on this computer, so the tool cannot see new versions by itself.";
  }

  if (remoteFile) {
    try {
      result.latest = JSON.parse(remoteFile("package.json")).version;
      result.coming = changelog(remoteFile("CHANGELOG.md") || "").filter((e) => newer(e.version, current));
    } catch {
      // A main from before 0.3.0 has no CHANGELOG.md: the version alone tells.
    }
    result.available = kind === "clone" ? (result.behind ?? 0) > 0 : Boolean(result.latest && newer(result.latest, current));
  }
  mkdirSync(LOCAL, { recursive: true });
  writeFileSync(CACHE, JSON.stringify(result, null, 2));
  return result;
}

/** The new settings with every value that this copy already has kept: only new keys are added. */
function keepSettings(current: unknown, next: unknown): unknown {
  if (!current || typeof current !== "object" || Array.isArray(current)) return current ?? next;
  const merged: Record<string, unknown> = { ...current };
  for (const [key, value] of Object.entries(next ?? {})) merged[key] = key in current ? keepSettings((current as Record<string, unknown>)[key], value) : value;
  return merged;
}

/**
 * Copies a new version over this folder. The tools in .local, the videos in out/, the voice samples
 * and node_modules stay. In videos/, only folders that are not here yet are copied, so the user's
 * changes to an example stay too. config.json keeps the team's values and gets only new keys: a
 * changed pause would also change the timing of every video. A file that the new version no longer
 * has stays behind.
 */
function copyOver(src: string): void {
  for (const entry of readdirSync(src)) {
    if (KEEP.has(entry)) continue;
    if (entry === "config.json" && existsSync(join(ROOT, entry))) {
      const merged = keepSettings(readJson(join(ROOT, entry)), readJson(join(src, entry)));
      writeFileSync(join(ROOT, entry), `${JSON.stringify(merged, null, 2)}\n`);
      continue;
    }
    if (entry === "videos") {
      for (const video of readdirSync(join(src, "videos"))) {
        if (!existsSync(join(ROOT, "videos", video))) cpSync(join(src, "videos", video), join(ROOT, "videos", video), { recursive: true });
      }
      continue;
    }
    cpSync(join(src, entry), join(ROOT, entry), { recursive: true, force: true });
  }
}

/** The folder in an unpacked archive that holds the tool: the one with our package.json. */
function toolFolder(dir: string): string | null {
  const isTool = (d: string): boolean => readJson<{ name?: string }>(join(d, "package.json"))?.name === "video-helper";
  if (isTool(dir)) return dir;
  for (const entry of readdirSync(dir)) {
    const sub = join(dir, entry);
    if (statSync(sub).isDirectory() && isTool(sub)) return sub;
  }
  return null;
}

function unpack(archive: string, dest: string): void {
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  const linuxZip = process.platform === "linux" && archive.toLowerCase().endsWith(".zip");
  const r = linuxZip ? spawnSync("unzip", ["-q", "-o", archive, "-d", dest]) : spawnSync(TAR, ["-xf", archive, "-C", dest]);
  if (r.status !== 0) throw new Error(`Could not unpack ${archive}${linuxZip ? " (is unzip installed?)" : ""}: ${String(r.stderr || r.error || "").trim()}`);
}

/**
 * Installs the newest version: "git pull" for a clone, main from GitHub for a ZIP copy with Git, or
 * the ZIP file the user downloaded (from). Returns { before, after }.
 */
export function applyUpdate({ from }: { from?: string } = {}): { before: string; after: string } {
  const before = currentVersion();
  const kind = from ? "file" : copyKind();
  const staging = join(LOCAL, "update-new");
  if (kind === "clone") {
    const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]).stdout.trim();
    if (branch !== "main") throw new Error(`This copy is on the branch "${branch}", not on main. Switch to main first (git checkout main), or update that branch yourself.`);
    // --autostash keeps changes to the example video and to the settings.
    const r = git(["pull", "--ff-only", "--autostash", "--quiet", "origin", "main"]);
    if (r.status !== 0) throw new Error(`git pull did not work:\n${(r.stderr || "").trim()}`);
    // The new version is in, but putting the user's changes back can conflict, with exit code 0.
    const conflicts = git(["diff", "--name-only", "--diff-filter=U"]).stdout.trim();
    if (conflicts) {
      throw new Error(
        `The new version is in, but your own changes to these files conflict with it:\n  ${conflicts.split("\n").join("\n  ")}\n` +
          "Your changes are safe in the stash (git stash list). Ask the assistant to merge the files, then run doctor --fix.",
      );
    }
  } else if (kind === "zip") {
    const problem = fetchIntoBare();
    if (problem) throw new Error(`Could not get the new version from GitHub: ${problem}`);
    const tarFile = join(LOCAL, "update-new.tar");
    const r = git(["--git-dir", BARE, "archive", "--format=tar", "-o", tarFile, "FETCH_HEAD"]);
    if (r.status !== 0) throw new Error(`git archive did not work: ${(r.stderr || "").trim()}`);
    unpack(tarFile, staging);
    copyOver(staging);
    rmSync(tarFile, { force: true });
  } else if (kind === "file" && from !== undefined) {
    if (!existsSync(from)) throw new Error(`There is no file ${from}.`);
    unpack(from, staging);
    const folder = toolFolder(staging);
    if (!folder) throw new Error(`${from} does not hold this tool. Download the ZIP from ${REPO_URL} (Code, Download ZIP).`);
    copyOver(folder);
  } else {
    throw new Error(`Git is not on this computer. Download the ZIP again (${REPO_URL}, Code, Download ZIP), then run: ${CLI} update --from <the ZIP file>`);
  }
  rmSync(staging, { recursive: true, force: true });
  rmSync(CACHE, { force: true });
  return { before, after: currentVersion() };
}
