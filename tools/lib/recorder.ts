// A local recording page: the user reads each narration line (or a voice sample) into the
// microphone. A video's narration is recorded on the video page's server, at /record/<name>/, so
// the two pages link to each other; a voice sample gets a server of its own. Both listen on
// 127.0.0.1 only, and every take stays on this machine.

import { createHash } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, errorMessage, openInBrowser } from "./env.ts";
import * as say from "./speech.ts";
import type { Line } from "./types.ts";
import { UI_TEXT, langSwitch, receiveUiLang, uiLang, wireLangSwitch } from "./ui-text.ts";
import type { UiLang } from "./ui-text.ts";
import { ICONS, TOOL_ICONS, mark, pageHead, sendUiFile, themeToggle } from "./workbench.ts";

const MAX_TAKE_BYTES = 25 * 1024 * 1024;
/** How many earlier takes of a line are kept, so that a good take recorded over by mistake comes back. */
export const KEPT_TAKES = 5;
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** A line to read: its id, its scene, and the text. */
export interface TakeItem {
  id: string;
  scene: string;
  text: string;
}

/**
 * The recording page in one language: the look of the tool's pages, Workbench UI, goes into the
 * page's marked places (workbench.ts), and its words (ui-text.ts) into its {{name}} places. The
 * page of a video's narration gets a button to its video on the video page.
 */
export function recorderPage(lang: UiLang, video?: string): string {
  const template = readFileSync(join(ROOT, "tools", "recorder", "index.html"), "utf8");
  const ui = UI_TEXT[lang];
  const t = ui.recorder;
  // The {{name}} places take the plain texts; the script takes all of them, the states too.
  const words: Record<string, string> = { ...t, status: "", lang };
  const script = JSON.stringify({ ...t, close: ui.dialogClose }).replace(/</g, "\\u003c");
  return template
    .replace(/\{\{(\w+)\}\}/g, (all, key: string) => (key in words ? esc(words[key] as string) : all))
    .replace("<!-- workbench-head -->", () => pageHead(esc(t.title)))
    .replace("<!-- mark -->", () => mark(esc(t.mark)))
    .replace("<!-- done-icon -->", () => ICONS.check)
    .replace("<!-- video-link -->", () => (video ? `<a class="wb-btn" href="/#${esc(video)}">${TOOL_ICONS.video}<span>${esc(t.toVideo)}</span></a>` : ""))
    .replace("<!-- lang-switch -->", () => langSwitch(lang))
    .replace("<!-- theme-toggle -->", () => themeToggle(ui.theme))
    .replace("/* ui-text */", () => script)
    .replace("/* lang-switch-script */", () => wireLangSwitch);
}

/** Whether a line has a take for its current text (ok), one for an older text (stale), or none. */
export interface TakeStatus {
  id: string;
  status: "ok" | "stale" | "missing";
  file?: string;
}

/** One take: its file (relative to the takes folder), the hash of the text it was read from, and when. */
interface TakeEntry {
  file: string;
  hash: string;
  savedAt: string;
}

/**
 * The takes of a session: for each id, the take in use and the earlier ones, newest first, whose
 * files wait in history/ for Restore.
 */
type TakeIndex = Record<string, TakeEntry & { history?: TakeEntry[] }>;

const TYPE_FOR: Record<string, string> = { ".webm": "audio/webm", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".mp3": "audio/mpeg" };
const EXT_FOR: Record<string, string> = { "audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".m4a", "audio/wav": ".wav", "audio/mpeg": ".mp3" };

export const textHash = (text: string): string => createHash("sha1").update(text).digest("hex").slice(0, 12);

function readIndex(indexFile: string): TakeIndex {
  try {
    return JSON.parse(readFileSync(indexFile, "utf8"));
  } catch {
    return {};
  }
}

/** Status of each item: ok (recorded for this text), stale (text changed since), missing. */
export function takeStatus(items: Array<{ id: string; text: string }>, dir: string, indexFile = join(dir, "index.json")): TakeStatus[] {
  const index = readIndex(indexFile);
  return items.map(({ id, text }) => {
    const take = index[id];
    const file = take && join(dir, take.file);
    if (!take || !existsSync(file)) return { id, status: "missing" };
    return { id, status: take.hash === textHash(text) ? "ok" : "stale", file };
  });
}

/** What a recording page records: the lines, where the takes go, and the video they belong to. */
export interface Recording {
  /** [{ id, scene, text }] in reading order */
  items: TakeItem[];
  /** where the takes go */
  dir: string;
  title: string;
  mode: "lines" | "sample";
  tips: string;
  /** (id, ext) => file name of a take */
  fileName?: (id: string, ext: string) => string;
  /** JSON file that maps each id to its take and the text it was read from */
  indexFile?: string;
  /** The video whose narration this is: the page then links to the video page and back. */
  video?: string;
}

export const NARRATION_TIPS =
  "Read each line as if you explain it to a new colleague. Leave a short pause before and after. Retake a line as often as you like: the newest take is used, and the earlier ones can be brought back.";

const VIDEO_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const loaded = new Map<string, { key: string; recording: Recording }>();

/**
 * The narration of videos/<name> as a recording, for the video page's server; null when there is
 * no such video. The narration is read again only when narration.mjs, data.json or brief.md changed.
 */
export async function narrationRecording(name: string): Promise<Recording | null> {
  if (!VIDEO_NAME.test(name)) return null;
  const dir = join(ROOT, "videos", name);
  const files = ["narration.mjs", "data.json", "brief.md"].map((f) => join(dir, f));
  if (!existsSync(files[0]!) || !existsSync(files[1]!)) return null;
  const key = files.map((f) => (existsSync(f) ? statSync(f).mtimeMs : 0)).join("|");
  const cached = loaded.get(name);
  if (cached?.key === key) return cached.recording;
  const data = JSON.parse(readFileSync(files[1]!, "utf8"));
  const narration = (await import(`${pathToFileURL(files[0]!).href}?t=${encodeURIComponent(key)}`)).default;
  const lines: Line[] = narration(data, say);
  const title = existsSync(files[2]!) ? (readFileSync(files[2]!, "utf8").match(/^#\s+(.+)$/m)?.[1] ?? name) : name;
  const recording: Recording = {
    items: lines.map(([scene, id, text]) => ({ id, scene, text })),
    dir: join(dir, "recordings"),
    title: `Narration: ${title}`,
    mode: "lines",
    tips: NARRATION_TIPS,
    video: name,
  };
  loaded.set(name, { key, recording });
  return recording;
}

/**
 * Answers one request of a recording page. path is the request's path below the page: "/" for
 * the page itself, then api/state, api/take/<id> (GET, PUT), api/take/<id>/restore and api/done.
 * The caller has checked the Host and the Origin. onDone runs once the reply to Done has gone out.
 */
export function answerRecording(req: IncomingMessage, res: ServerResponse, rec: Recording, path: string, onDone: () => void): void {
  const dir = rec.dir;
  const indexFile = rec.indexFile ?? join(dir, "index.json");
  const fileName = rec.fileName ?? ((id: string, ext: string) => id + ext);
  const reply = (code: number, type: string, body: string): void => {
    res.writeHead(code, { "content-type": type, "cache-control": "no-store" });
    res.end(body);
  };
  const json = (body: unknown, code = 200): void => reply(code, "application/json", JSON.stringify(body));
  const state = () => {
    const status = takeStatus(rec.items, dir, indexFile);
    const index = readIndex(indexFile);
    return {
      title: rec.title,
      mode: rec.mode,
      tips: rec.tips,
      video: rec.video ?? null,
      items: rec.items.map((item, i) => ({
        ...item,
        status: status[i]!.status,
        // Changes with every take, so the page knows when to load a line's waveform again.
        savedAt: index[item.id]?.savedAt ?? null,
        earlier: earlierTakes(index, item.id, dir).length,
      })),
    };
  };

  if (req.method === "GET" && path === "/") return reply(200, "text/html; charset=utf-8", recorderPage(uiLang(req), rec.video));
  if (req.method === "GET" && path === "/api/state") return json(state());
  if (req.method === "POST" && path === "/api/done") {
    res.on("finish", onDone);
    return json({ ok: true });
  }
  const match = path.match(/^\/api\/take\/([A-Za-z0-9-]+)(\/restore)?$/);
  const item = match && rec.items.find((i) => i.id === match[1]);
  if (!item) return json({ error: "not found" }, 404);

  // Restore: the newest earlier take comes back, and the one in use becomes the newest earlier one,
  // so a second Restore undoes the first.
  if (match?.[2]) {
    if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
    const index = readIndex(indexFile);
    const current = index[item.id];
    const [back, ...rest] = earlierTakes(index, item.id, dir);
    if (!current || !back) return json({ error: "no earlier take" }, 404);
    const { history: _, ...now } = current;
    index[item.id] = { ...back, history: [toHistory(now, item.id, dir), ...rest] };
    writeFileSync(indexFile, JSON.stringify(index, null, 2));
    return json(state());
  }

  if (req.method === "GET") {
    const take = readIndex(indexFile)[item.id];
    const file = take && join(dir, take.file);
    if (!file || !existsSync(file)) return json({ error: "no take yet" }, 404);
    res.writeHead(200, { "content-type": TYPE_FOR[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    createReadStream(file).pipe(res);
    return;
  }

  if (req.method === "PUT") {
    const ext = EXT_FOR[((req.headers["content-type"] ?? "").split(";")[0] as string).trim()];
    if (!ext) return json({ error: "unsupported audio type" }, 415);
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_TAKE_BYTES) req.destroy();
      else chunks.push(chunk);
    });
    req.on("end", () => {
      mkdirSync(dir, { recursive: true });
      const index = readIndex(indexFile);
      // The take in use is not deleted: it goes to history/, and Restore brings it back.
      const old = index[item.id];
      let history = earlierTakes(index, item.id, dir);
      if (old && existsSync(join(dir, old.file))) {
        const { history: _, ...entry } = old;
        history = [toHistory(entry, item.id, dir), ...history];
      }
      for (const gone of history.slice(KEPT_TAKES)) rmSync(join(dir, gone.file), { force: true });
      const file = fileName(item.id, ext);
      writeFileSync(join(dir, file), Buffer.concat(chunks));
      index[item.id] = { file, hash: textHash(item.text), savedAt: new Date().toISOString(), history: history.slice(0, KEPT_TAKES) };
      writeFileSync(indexFile, JSON.stringify(index, null, 2));
      json(state());
    });
    return;
  }
  json({ error: "method not allowed" }, 405);
}

/** The earlier takes of a line whose files are still there, newest first. */
function earlierTakes(index: TakeIndex, id: string, dir: string): TakeEntry[] {
  return (index[id]?.history ?? []).filter((h) => existsSync(join(dir, h.file)));
}

/**
 * Moves a take's file into history/ (unless it is there already), so that the next take can use
 * the line's own file name, and returns its entry with the new place.
 */
function toHistory(take: TakeEntry, id: string, dir: string): TakeEntry {
  if (take.file.startsWith("history/")) return take;
  mkdirSync(join(dir, "history"), { recursive: true });
  const file = `history/${id}-${Date.now()}${extname(take.file)}`;
  renameSync(join(dir, take.file), join(dir, file));
  return { ...take, file };
}

/**
 * A recording page on a server of its own, for a voice sample, which belongs to no video. It
 * serves the page until the user clicks Done, then resolves with takeStatus(). A video's narration
 * is recorded on the video page's server instead (gallery-server.ts, /record/<name>/).
 */
export function recordSession({ open = true, ...rec }: Recording & { open?: boolean }): Promise<TakeStatus[]> {
  mkdirSync(rec.dir, { recursive: true });
  const indexFile = rec.indexFile ?? join(rec.dir, "index.json");

  return new Promise((resolveSession, reject) => {
    const server = createServer((req, res) => {
      try {
        // Only this page may talk to the server. A foreign Host means DNS rebinding; a foreign
        // Origin means another website posts to us. Both get a 403.
        const port = (server.address() as AddressInfo).port;
        const ownHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
        const forbid = (what: string): void => {
          res.writeHead(403, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: what }));
        };
        if (!ownHosts.includes(req.headers.host ?? "")) return forbid("forbidden host");
        const origin = req.headers.origin;
        if (origin && !ownHosts.some((h) => origin === `http://${h}`)) return forbid("forbidden origin");
        const url = new URL(req.url as string, `http://${req.headers.host}`);
        if (req.method === "POST" && url.pathname === "/api/ui-lang") return receiveUiLang(req, res);
        // The page's look: the mark and the copy of Workbench UI.
        if (req.method === "GET" && sendUiFile(url.pathname, res)) return;
        answerRecording(req, res, rec, url.pathname, () => {
          // A browser keeps the connection open after the reply, so close every socket ourselves.
          server.close();
          server.closeAllConnections();
          resolveSession(takeStatus(rec.items, rec.dir, indexFile));
        });
      } catch (err) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: errorMessage(err) }));
      }
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
      console.log(`Recording page: ${url}`);
      console.log("It opens in your browser. Click Done on the page when you finish. Ctrl+C stops it too.");
      if (open) openInBrowser(url);
    });
  });
}
