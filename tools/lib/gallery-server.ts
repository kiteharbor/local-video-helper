// The local gallery server: serves the video page and the videos on 127.0.0.1, the recording page
// of each video's narration at /record/<name>/ (recorder.ts), opens a file's
// folder in Explorer or Finder, and makes the slides and the interactive page of an older video on
// request. It runs detached and stops itself after 30 minutes without a request; an open page polls
// it, so it lives as long as someone watches, and the server knows that a page is open.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, createReadStream, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { ENTRY, IS_WINDOWS, ROOT, errorCode, errorMessage } from "./env.ts";
import { OUT, galleryHtml, galleryVersion } from "./gallery.ts";
import { answerRecording, narrationRecording } from "./recorder.ts";
import { noteOpened } from "./tips.ts";
import { receiveUiLang, uiLang } from "./ui-text.ts";
import { WORKBENCH_DIR, sendUiFile } from "./workbench.ts";

const STATE = join(ROOT, ".local", "gallery-server.json");
const IDLE_MS = 30 * 60 * 1000;
const CHUNK = 4 * 1024 * 1024;
// An open page polls every 4 seconds; a browser slows a hidden tab down to once a minute.
const OPEN_PAGE_MS = 75 * 1000;
const TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".html": "text/html; charset=utf-8",
  ".vtt": "text/vtt; charset=utf-8",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/**
 * Changes when the tool's code or its Node.js release changes, so a server started by older code, or on another
 * Node.js (one without the fix for CVE-2026-111497, say), is replaced by one on the Node.js of the command. The
 * code includes the copy of Workbench UI's modules, which the page takes its theme script and icons from.
 */
function codeVersion(): string {
  const lib = join(ROOT, "tools", "lib");
  const kit = join(WORKBENCH_DIR, "js");
  const hash = createHash("sha1");
  hash.update(process.version);
  for (const f of readdirSync(lib).filter((f) => f.endsWith(".ts")).sort()) hash.update(readFileSync(join(lib, f)));
  for (const f of readdirSync(kit).filter((f) => f.endsWith(".js")).sort()) hash.update(readFileSync(join(kit, f)));
  return hash.digest("hex").slice(0, 12);
}

/** The running server's port and process, and when a page last polled it (.local/gallery-server.json). */
interface ServerState {
  port: number;
  pid: number;
  seenAt: number;
}

function readState(): ServerState | null {
  try {
    return JSON.parse(readFileSync(STATE, "utf8"));
  } catch {
    return null;
  }
}

/** The URL of a gallery server that runs this code, or null. A server from older code is stopped. */
export async function runningGallery(): Promise<string | null> {
  const state = readState();
  if (!state) return null;
  const url = `http://127.0.0.1:${state.port}/`;
  let code;
  try {
    const r = await fetch(`${url}api/ping`, { signal: AbortSignal.timeout(800) });
    if (!r.ok) return null;
    code = await r.text();
  } catch {
    return null; // The server has stopped.
  }
  if (code === codeVersion()) return url;
  try {
    const r = await fetch(`${url}api/stop`, { method: "POST", signal: AbortSignal.timeout(800) });
    if (!r.ok) throw new Error("no stop endpoint");
  } catch {
    // A server too old to have /api/stop.
    try {
      process.kill(state.pid);
    } catch {
      // It has stopped by now.
    }
  }
  return null;
}

/** Whether a video page polled the server at url in the last 75 seconds: then a page is open. */
export async function pageOpenRecently(url: string): Promise<boolean> {
  try {
    const r = await fetch(`${url}api/seen`, { signal: AbortSignal.timeout(800) });
    const ms = Number(await r.text());
    return r.ok && ms >= 0 && ms < OPEN_PAGE_MS;
  } catch {
    return false;
  }
}

/** A path under out/ from the page, or null when it points anywhere else. */
function insideOut(rel: unknown): string | null {
  const full = resolve(OUT, ...String(rel ?? "").split("/").filter(Boolean));
  return full === OUT || full.startsWith(OUT + sep) ? full : null;
}

/** Opens Explorer or Finder with the file selected (or the folder itself). */
function reveal(target: string): void {
  const isDir = statSync(target).isDirectory();
  let child;
  if (IS_WINDOWS) {
    // explorer.exe parses its own command line: quote the path ourselves.
    child = spawn("explorer.exe", [isDir ? `"${target}"` : `/select,"${target}"`], { windowsVerbatimArguments: true, detached: true, stdio: "ignore" });
  } else if (process.platform === "darwin") {
    child = spawn("open", isDir ? [target] : ["-R", target], { detached: true, stdio: "ignore" });
  } else {
    child = spawn("xdg-open", [isDir ? target : dirname(target)], { detached: true, stdio: "ignore" });
  }
  child.on("error", () => {});
  child.unref();
}

/**
 * Sends a file, honouring Range requests so the players can seek. A player pauses its download
 * once it has enough, and a paused stream keeps the file open, which stops a new render from
 * replacing the file on Windows. So a range is read into memory, at most 4 MB, and the file is
 * closed at once; the player asks for the next part when it needs it.
 */
function sendFile(req: IncomingMessage, res: ServerResponse, file: string): void {
  const size = statSync(file).size;
  const type = TYPES[extname(file).toLowerCase()] ?? "application/octet-stream";
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (!range) {
    // Posters, and a video saved with "Save as": both read to the end and close the file.
    res.writeHead(200, { "content-type": type, "content-length": size, "accept-ranges": "bytes" });
    createReadStream(file).pipe(res);
    return;
  }
  let start = range[1] === "" ? size - Number(range[2]) : Number(range[1]);
  let end = range[1] !== "" && range[2] !== "" ? Number(range[2]) : size - 1;
  start = Math.max(0, start);
  end = Math.min(end, size - 1, start + CHUNK - 1);
  if (start > end) {
    res.writeHead(416, { "content-range": `bytes */${size}` });
    res.end();
    return;
  }
  const body = Buffer.alloc(end - start + 1);
  const fd = openSync(file, "r");
  try {
    readSync(fd, body, 0, body.length, start);
  } finally {
    closeSync(fd);
  }
  res.writeHead(206, { "content-type": type, "content-length": body.length, "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes" });
  res.end(body);
}

/** Runs the server until it has been idle for 30 minutes, or until a newer server replaces it. */
export function serveGallery(): void {
  const code = codeVersion();
  // The port of the server this one replaces: an open page then keeps working, and it reloads
  // itself because the version it polls now starts with the new code version.
  const previousPort = readState()?.port ?? 0;
  let lastRequest = Date.now();
  // When a page last polled. A new server takes it over, as the open page comes back to it.
  let seenAt = readState()?.seenAt ?? 0;
  const exporting = new Set<string>();
  // When the Done button of each video's recording page was last pressed: "video record" waits for it.
  const recordedAt = new Map<string, number>();

  const stop = ({ replaced }: { replaced: boolean }): void => {
    clearInterval(timer);
    // A server that a newer one replaces keeps the state file: the new one takes its port from it.
    if (replaced) writeFileSync(STATE, JSON.stringify({ ...readState(), seenAt }));
    else if (readState()?.pid === process.pid) rmSync(STATE, { force: true });
    server.close();
    server.closeAllConnections();
  };

  const server = createServer((req, res) => {
    lastRequest = Date.now();
    const reply = (status: number, type: string, body: string): void => {
      res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
      res.end(body);
    };
    try {
      // Same rule as the recording page: only this page may talk to the server.
      const port = (server.address() as AddressInfo).port;
      const ownHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      if (!ownHosts.includes(req.headers.host ?? "")) return reply(403, "text/plain", "forbidden host");
      const origin = req.headers.origin;
      if (origin && !ownHosts.some((h) => origin === `http://${h}`)) return reply(403, "text/plain", "forbidden origin");
      const url = new URL(req.url as string, `http://${req.headers.host}`);

      if (req.method === "GET" && url.pathname === "/") return reply(200, "text/html; charset=utf-8", galleryHtml(uiLang(req)));
      if (req.method === "POST" && url.pathname === "/api/ui-lang") return receiveUiLang(req, res);
      // The page's look: the mark and the copy of Workbench UI.
      if (req.method === "GET" && sendUiFile(url.pathname, res)) return;
      if (req.method === "GET" && url.pathname === "/api/ping") return reply(200, "text/plain", code);
      if (req.method === "GET" && url.pathname === "/api/version") {
        seenAt = Date.now();
        return reply(200, "text/plain", `${code}|${galleryVersion()}`);
      }
      if (req.method === "GET" && url.pathname === "/api/seen") return reply(200, "text/plain", String(seenAt ? Date.now() - seenAt : -1));
      if (req.method === "POST" && url.pathname === "/api/stop") {
        res.on("finish", () => stop({ replaced: true }));
        return reply(200, "text/plain", "stopping");
      }
      const record = /^\/record\/([^/]+)(\/.*)?$/.exec(url.pathname);
      if (record) {
        const name = record[1] as string;
        const path = record[2];
        // The page asks for api/... relative to itself, so its address ends in a slash.
        if (!path) {
          res.writeHead(301, { location: `/record/${encodeURIComponent(name)}/` });
          return res.end();
        }
        if (req.method === "GET" && path === "/api/done-at") return reply(200, "text/plain", String(recordedAt.get(name) ?? 0));
        narrationRecording(name)
          .then((rec) => {
            if (!rec) return reply(404, "text/plain", "no such video");
            answerRecording(req, res, rec, path, () => recordedAt.set(name, Date.now()));
          })
          .catch((err) => reply(500, "text/plain", errorMessage(err)));
        return;
      }
      if (req.method === "GET" && url.pathname.startsWith("/media/")) {
        const file = insideOut(decodeURIComponent(url.pathname.slice("/media/".length)));
        if (!file || !existsSync(file) || statSync(file).isDirectory()) return reply(404, "text/plain", "not found");
        // For the ideas to try next: slides and pages that someone opened count as tried.
        const kind = extname(file).toLowerCase().slice(1);
        if ((kind === "pptx" || kind === "html") && !req.headers.range) noteOpened(kind);
        return sendFile(req, res, file);
      }
      if (req.method === "POST" && url.pathname === "/api/export") {
        let body = "";
        req.on("data", (c) => (body += c).length > 10000 && req.destroy());
        req.on("end", () => {
          let file;
          try {
            file = insideOut(JSON.parse(body || "{}").file);
          } catch {
            return reply(400, "text/plain", "bad request");
          }
          if (!file || !file.endsWith(".mp4") || !existsSync(file)) return reply(404, "text/plain", "not found");
          // One export per video at a time: every version of a video builds in the same .build folder.
          const name = relative(OUT, file).split(sep)[0] as string;
          if (exporting.has(name)) return reply(409, "text/plain", "Slides and a page of this video are being made. Try again in a few seconds.");
          exporting.add(name);
          const child = spawn(process.execPath, [ENTRY, "export", name, "--version", basename(file, ".mp4"), "--no-open"], { cwd: ROOT, windowsHide: true });
          let output = "";
          child.stdout.on("data", (c) => (output += c));
          child.stderr.on("data", (c) => (output += c));
          child.on("error", (err) => (output += String(err)));
          child.on("close", (status) => {
            exporting.delete(name);
            if (status === 0) reply(200, "text/plain", "ok");
            else reply(500, "text/plain", output.trim().split("\n").slice(-4).join("\n"));
          });
        });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/reveal") {
        let body = "";
        req.on("data", (c) => (body += c).length > 10000 && req.destroy());
        req.on("end", () => {
          try {
            const target = insideOut(JSON.parse(body || "{}").file);
            if (!target || !existsSync(target)) return reply(404, "text/plain", "not found");
            reveal(target);
            reply(200, "text/plain", "ok");
          } catch (err) {
            reply(400, "text/plain", errorMessage(err));
          }
        });
        return;
      }
      reply(404, "text/plain", "not found");
    } catch (err) {
      reply(500, "text/plain", errorMessage(err));
    }
  });

  const announce = (): void => {
    mkdirSync(dirname(STATE), { recursive: true });
    writeFileSync(STATE, JSON.stringify({ port: (server.address() as AddressInfo).port, pid: process.pid, seenAt }));
  };
  // The old server may need a moment to let go of its port. After a second, any free port does.
  let tries = 0;
  server.on("error", (err) => {
    if (errorCode(err) !== "EADDRINUSE" || !previousPort) throw err;
    tries++;
    setTimeout(() => server.listen(tries < 10 ? previousPort : 0, "127.0.0.1"), 100);
  });
  server.on("listening", announce);
  server.listen(previousPort, "127.0.0.1");

  const timer = setInterval(() => {
    if (Date.now() - lastRequest >= IDLE_MS) stop({ replaced: false });
  }, 30 * 1000);
}
