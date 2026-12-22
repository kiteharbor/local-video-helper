// Where the tools live on this machine, and the environment every child process gets.
// Tools the machine lacks are kept in .local/ (see portable.ts), so nothing needs admin rights.

import { existsSync, readdirSync } from "node:fs";
import { homedir, platform } from "node:os";
import { delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import tls from "node:tls";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import type { SpawnSyncOptions } from "node:child_process";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const LOCAL = join(ROOT, ".local");
export const IS_WINDOWS = platform() === "win32";
export const HYPERFRAMES = join(ROOT, "node_modules", "hyperframes", "bin", "hyperframes.mjs");
/** This tool's entry point, for the commands it starts in a new process. */
export const ENTRY = join(ROOT, "tools", "video.ts");
const EXE = IS_WINDOWS ? ".exe" : "";

/**
 * The command that runs this tool, for messages. ./video works in PowerShell too (it finds
 * video.cmd), in Git Bash, and on macOS and Linux. Only cmd needs plain "video".
 */
export const CLI = "./video";

/** Finds a program on PATH. Returns its full path, or null. */
export function which(name: string): string | null {
  const exts = IS_WINDOWS ? [".exe", ".cmd", ".bat", ""] : [""];
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    for (const ext of exts) {
      const candidate = join(dir, name + ext);
      if (dir && existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function listDir(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

/** Is this Node.js the portable one in .local/node? */
export const portableNode = () => process.execPath.startsWith(join(LOCAL, "node"));

/** npm's entry script next to the running Node.js, so a portable Node.js has its npm too. */
export function npmCli(): string | null {
  const base = dirname(process.execPath);
  for (const candidate of [join(base, "node_modules", "npm", "bin", "npm-cli.js"), join(base, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js")]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * The folder with ffmpeg and ffprobe: the portable one in .local/ffmpeg, then PATH, then the
 * winget folder (winget adds to PATH only for shells started after the install).
 */
export function ffmpegDir(): string | null {
  const local = join(LOCAL, "ffmpeg", "bin");
  if (existsSync(join(local, `ffmpeg${EXE}`))) return local;
  const onPath = which("ffmpeg");
  if (onPath) return dirname(onPath);
  if (!IS_WINDOWS) return null;
  const packages = join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "Microsoft", "WinGet", "Packages");
  for (const pkg of listDir(packages).filter((d) => d.startsWith("Gyan.FFmpeg"))) {
    for (const build of listDir(join(packages, pkg))) {
      const bin = join(packages, pkg, build, "bin");
      if (existsSync(join(bin, "ffmpeg.exe"))) return bin;
    }
  }
  return null;
}

export function ffmpeg(): string {
  const dir = ffmpegDir();
  return dir ? join(dir, `ffmpeg${EXE}`) : "ffmpeg";
}

/**
 * The headless Chrome that HyperFrames downloaded for rendering, the newest one, or null before
 * `doctor --fix` fetched it. The slide export drives the same browser.
 */
export function chromePath(): string | null {
  for (const name of ["HYPERFRAMES_BROWSER_PATH", "PRODUCER_HEADLESS_SHELL_PATH"]) {
    const set = process.env[name];
    if (set && existsSync(set)) return set;
  }
  const exe = `chrome-headless-shell${EXE}`;
  const found: Array<{ file: string; version: number[] }> = [];
  for (const base of [join(homedir(), ".cache", "hyperframes", "chrome", "chrome-headless-shell"), join(homedir(), ".cache", "puppeteer", "chrome-headless-shell")]) {
    for (const version of listDir(base)) {
      for (const build of listDir(join(base, version))) {
        const file = join(base, version, build, exe);
        if (existsSync(file)) found.push({ file, version: (version.match(/\d+(\.\d+)*/) ?? ["0"])[0].split(".").map(Number) });
      }
    }
  }
  const newer = (a: number[], b: number[]): number => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (b[i] ?? 0) - (a[i] ?? 0);
    return 0;
  };
  found.sort((a, b) => newer(a.version, b.version));
  return found[0]?.file ?? null;
}

/** uv, which makes the Python environments: the portable one in .local/uv, or one on PATH. */
export function uvPath(): string | null {
  const local = join(LOCAL, "uv", `uv${EXE}`);
  return existsSync(local) ? local : which("uv");
}

/** A path from config or data.json: absolute as given, otherwise relative to the repo. */
export function repoPath(path: string): string {
  return isAbsolute(path) ? path : join(ROOT, path);
}

export const venvPython = (venv: string): string => join(venv, IS_WINDOWS ? "Scripts/python.exe" : "bin/python");

/** The Python environment for the ready voices (Kokoro), made by uv. */
export const KOKORO_VENV = join(LOCAL, "venvs", "kokoro");

export function kokoroPython(): string | null {
  const py = venvPython(KOKORO_VENV);
  return existsSync(py) ? py : null;
}

/** The Python environment for the voice-clone engine (Chatterbox), made by uv. */
export const CHATTERBOX_VENV = join(LOCAL, "venvs", "chatterbox");

export function chatterboxPython(): string | null {
  const py = venvPython(CHATTERBOX_VENV);
  return existsSync(py) ? py : null;
}

/**
 * Environment for every child process: telemetry off, this Node.js and FFmpeg on PATH, the
 * Kokoro Python for `hyperframes tts`, the computer's certificate store trusted, and uv's own
 * Python, downloads and cache kept in .local/.
 */
export function childEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1" };
  const parts = (env.PATH ?? env.Path ?? "").split(delimiter);
  for (const dir of [ffmpegDir(), dirname(process.execPath)]) {
    if (dir && !parts.includes(dir)) parts.unshift(dir);
  }
  env.PATH = parts.join(delimiter);
  if (IS_WINDOWS) delete env.Path;
  const kokoro = kokoroPython();
  if (kokoro) env.HYPERFRAMES_PYTHON = kokoro;
  if (process.allowedNodeEnvironmentFlags.has("--use-system-ca") && !(env.NODE_OPTIONS ?? "").includes("--use-system-ca")) {
    env.NODE_OPTIONS = `${env.NODE_OPTIONS ?? ""} --use-system-ca`.trim();
  }
  env.UV_SYSTEM_CERTS = "1";
  // The same Python on every computer, whatever is installed there already.
  env.UV_PYTHON_PREFERENCE = "only-managed";
  env.UV_PYTHON_INSTALL_DIR = join(LOCAL, "python");
  env.UV_CACHE_DIR = join(LOCAL, "uv-cache");
  return env;
}

/**
 * Makes this process trust the computer's own certificate store as well, as browsers do. A company
 * network that inspects HTTPS adds its certificate there, and downloads would fail without it.
 * Child processes get the same through childEnv().
 */
export function trustSystemCertificates(): void {
  if (!tls.getCACertificates || !tls.setDefaultCACertificates) return;
  try {
    tls.setDefaultCACertificates([...new Set([...tls.getCACertificates("default"), ...tls.getCACertificates("system")])]);
  } catch {
    // The certificates that come with Node.js still work on a network that does not inspect HTTPS.
  }
}

/** The NVIDIA GPU name, or null. */
export function nvidiaGpu(): string | null {
  if (!which("nvidia-smi")) return null;
  const r = spawnSync("nvidia-smi", ["--query-gpu=name", "--format=csv,noheader"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim().split("\n")[0] || null : null;
}

/** What run() returns: the exit code (1 when the program did not start) and the output as text. */
export interface RunResult {
  status: number;
  stdout: string;
  stderr: string;
}

/** Runs a command, returns { status, stdout, stderr }. Never goes through a shell. */
export function run(cmd: string, args: readonly string[], opts: Omit<SpawnSyncOptions, "encoding"> = {}): RunResult {
  const r = spawnSync(cmd, args, { encoding: "utf8", env: childEnv(), ...opts });
  return { status: r.status ?? 1, stdout: r.stdout ?? "", stderr: (r.stderr ?? "") + (r.error ? String(r.error) : "") };
}

/** Runs the project's HyperFrames CLI with output shown to the user. Returns the exit code. */
export function hyperframes(args: readonly string[], opts: SpawnSyncOptions = {}): number {
  if (!existsSync(HYPERFRAMES)) {
    console.error(`HyperFrames is not installed. Run: ${CLI} doctor --fix`);
    return 1;
  }
  const r = spawnSync(process.execPath, [HYPERFRAMES, ...args], { stdio: "inherit", env: childEnv(), ...opts });
  return r.status ?? 1;
}

/** Opens a URL in the default browser. Never throws or crashes: the caller also prints the URL. */
export function openInBrowser(url: string): void {
  try {
    const [cmd, args]: [string, string[]] = IS_WINDOWS ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    // A missing launcher (no xdg-open on a minimal Linux) fails asynchronously: ignore it.
    child.on("error", () => {});
    child.unref();
  } catch {
    // The URL is printed anyway.
  }
}

/** The message of something thrown: an Error's message, or the value as text. */
export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** The Node.js error code of something thrown (ENOENT, EADDRINUSE), or undefined. */
export function errorCode(err: unknown): string | undefined {
  return err instanceof Error && "code" in err && typeof err.code === "string" ? err.code : undefined;
}
