// Portable tools for machines that do not have them: FFmpeg, and uv (which brings Python). Each
// goes into .local/, needs no admin rights, installs nothing outside this folder, and is checked
// against the checksum its publisher posts next to the download.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, createReadStream, createWriteStream, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebStream } from "node:stream/web";
import { IS_WINDOWS, LOCAL, trustSystemCertificates } from "./env.ts";

const DOWNLOADS = join(LOCAL, "download");
// Windows' own tar unpacks zip files; a GNU tar that Git puts on PATH cannot.
const TAR = IS_WINDOWS ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
let trusted = false;

/** Downloads a URL to a file with a simple progress line. Returns the final URL after redirects. */
async function download(url: string, file: string): Promise<string> {
  if (!trusted) trustSystemCertificates();
  trusted = true;
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`Download failed (HTTP ${res.status}): ${url}`);
  const total = Number(res.headers.get("content-length")) || 0;
  let received = 0;
  let shown = 0;
  const body = Readable.fromWeb(res.body as WebStream);
  body.on("data", (chunk: Buffer) => {
    received += chunk.length;
    const pct = total ? Math.floor((received * 100) / total) : 0;
    if (pct >= shown + 10) {
      shown = pct - (pct % 10);
      process.stdout.write(` ${shown}%`);
    }
  });
  await pipeline(body, createWriteStream(file));
  if (total) process.stdout.write("\n");
  return res.url;
}

async function sha256(file: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
}

/** Downloads and checks against the published SHA-256 (default: the final URL plus ".sha256"). */
async function downloadChecked(url: string, file: string, checksumUrl?: string): Promise<void> {
  const finalUrl = await download(url, file);
  const res = await fetch(checksumUrl ?? `${finalUrl}.sha256`, { redirect: "follow" });
  if (!res.ok) throw new Error(`No checksum published for ${url}`);
  const expected = (await res.text()).trim().split(/\s+/)[0].toLowerCase();
  if ((await sha256(file)) !== expected) {
    rmSync(file, { force: true });
    throw new Error(`The download does not match its checksum: ${url}`);
  }
}

/** Unpacks a zip or tar.gz with the system's tar (Windows 10+, macOS) or unzip (Linux zip files). */
function unpack(archive: string, dest: string): void {
  mkdirSync(dest, { recursive: true });
  const linuxZip = process.platform === "linux" && archive.endsWith(".zip");
  const r = linuxZip ? spawnSync("unzip", ["-q", "-o", archive, "-d", dest]) : spawnSync(TAR, ["-xf", archive, "-C", dest]);
  if (r.status !== 0) throw new Error(`Could not unpack ${archive}${linuxZip ? " (is unzip installed?)" : ""}: ${String(r.stderr || r.error || "")}`);
}

function find(dir: string, name: string): string | null {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      const hit = find(path, name);
      if (hit) return hit;
    } else if (entry === name) {
      return path;
    }
  }
  return null;
}

function freshDir(name: string): string {
  const dir = join(DOWNLOADS, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** FFmpeg and FFprobe into .local/ffmpeg/bin (about 100 MB on Windows, 60 MB on macOS). */
export async function installFfmpeg(): Promise<string> {
  const bin = join(LOCAL, "ffmpeg", "bin");
  mkdirSync(bin, { recursive: true });
  const work = freshDir("ffmpeg");
  if (IS_WINDOWS) {
    // The gyan.dev builds that ffmpeg.org links for Windows.
    const url = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip";
    const zip = join(work, "ffmpeg.zip");
    await downloadChecked(url, zip, `${url}.sha256`);
    unpack(zip, work);
    for (const exe of ["ffmpeg.exe", "ffprobe.exe"]) copyFileSync(find(work, exe) as string, join(bin, exe));
  } else {
    // The Martin Riedl builds that ffmpeg.org links for macOS and Linux.
    const os = process.platform === "darwin" ? "macos" : "linux";
    const arch = process.arch === "arm64" ? "arm64" : "amd64";
    for (const tool of ["ffmpeg", "ffprobe"]) {
      const zip = join(work, `${tool}.zip`);
      await downloadChecked(`https://ffmpeg.martin-riedl.de/redirect/latest/${os}/${arch}/release/${tool}.zip`, zip);
      unpack(zip, join(work, tool));
      copyFileSync(find(join(work, tool), tool) as string, join(bin, tool));
      chmodSync(join(bin, tool), 0o755);
    }
  }
  rmSync(work, { recursive: true, force: true });
  return bin;
}

/** uv, the Python manager, into .local/uv (about 20 MB). It downloads Python itself when needed. */
export async function installUv(): Promise<string> {
  const targets: Record<string, Record<string, string>> = {
    win32: { x64: "x86_64-pc-windows-msvc", arm64: "aarch64-pc-windows-msvc" },
    darwin: { x64: "x86_64-apple-darwin", arm64: "aarch64-apple-darwin" },
    linux: { x64: "x86_64-unknown-linux-gnu", arm64: "aarch64-unknown-linux-gnu" },
  };
  const target = targets[process.platform]?.[process.arch];
  if (!target) throw new Error(`There is no uv build for ${process.platform} ${process.arch}.`);
  const archive = `uv-${target}.${IS_WINDOWS ? "zip" : "tar.gz"}`;
  const url = `https://github.com/astral-sh/uv/releases/latest/download/${archive}`;
  const work = freshDir("uv");
  await downloadChecked(url, join(work, archive), `${url}.sha256`);
  unpack(join(work, archive), work);
  const dir = join(LOCAL, "uv");
  mkdirSync(dir, { recursive: true });
  const exe = IS_WINDOWS ? "uv.exe" : "uv";
  copyFileSync(find(work, exe) as string, join(dir, exe));
  if (!IS_WINDOWS) chmodSync(join(dir, exe), 0o755);
  rmSync(work, { recursive: true, force: true });
  return join(dir, exe);
}
