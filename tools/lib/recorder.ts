// A local recording page: the user reads each narration line (or a voice sample) into the
// microphone. A video's narration is recorded on the video page's server, at /record/<name>/, so
// the two pages link to each other; a voice sample gets a server of its own. Both listen on
// 127.0.0.1 only, and every take stays on this machine.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { ENTRY, ROOT, errorMessage, openInBrowser } from "./env.ts";
import { pronunciations, spokenText } from "./pronounce.ts";
import * as say from "./speech.ts";
import { lineFile } from "./tts.ts";
import type { Line } from "./types.ts";
import { UI_TEXT, langSwitch, receiveUiLang, uiLang, wireLangSwitch } from "./ui-text.ts";
import type { UiLang } from "./ui-text.ts";
import { CONFIG_FILE, PREFS_FILE, readConfig, referenceVoice, voiceLabel } from "./voice.ts";
import { ICONS, TOOL_ICONS, mark, pageHead, sendUiFile, themeToggle } from "./workbench.ts";

const MAX_TAKE_BYTES = 25 * 1024 * 1024;
/** A camera take is a video: 4K at the bitrate the page asks for is about 5 MB a second. */
const MAX_CAMERA_TAKE_BYTES = 2 * 1024 * 1024 * 1024;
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
  /** The take is a video from the camera, its sound the voice (record --camera). */
  camera?: boolean;
}

/** One take: its file (relative to the takes folder), the hash of the text it was read from, and when. */
interface TakeEntry {
  file: string;
  hash: string;
  savedAt: string;
  camera?: boolean;
}

/**
 * The takes of a session: for each id, the take in use and the earlier ones, newest first, whose
 * files wait in history/ for Restore.
 */
type TakeIndex = Record<string, TakeEntry & { history?: TakeEntry[] }>;

const TYPE_FOR: Record<string, string> = { ".webm": "audio/webm", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".mp3": "audio/mpeg" };
const EXT_FOR: Record<string, string> = { "audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".m4a", "audio/wav": ".wav", "audio/mpeg": ".mp3" };
/**
 * A camera take: the picture and the voice in one file, as the browser recorded it. Chrome names
 * its H.264 recording video/x-matroska: WebM is a kind of Matroska, and H.264 is not a WebM codec.
 */
const CAMERA_TYPE_FOR: Record<string, string> = { ".webm": "video/webm", ".mkv": "video/x-matroska", ".mp4": "video/mp4" };
const CAMERA_EXT_FOR: Record<string, string> = { "video/webm": ".webm", "video/x-matroska": ".mkv", "video/mp4": ".mp4" };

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
    return { id, status: take.hash === textHash(text) ? "ok" : "stale", file, ...(take.camera ? { camera: true } : {}) };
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
  /**
   * Read on camera: each take is a video of the reader, its sound the voice. The page shows the
   * camera under the text, like a teleprompter (data.json "camera", or record --camera).
   */
  camera?: boolean;
  /** The video's frame, so the camera view marks what a vertical video keeps. */
  format?: string;
  /** The AI take of each line, to listen to before reading and to compare your take with. */
  reference?: Reference;
}

/**
 * The AI voice of a video's lines (data.json "reference", else its voice: voice.ts,
 * referenceVoice): the page plays its take of a line, and compares yours with it.
 */
export interface Reference {
  /** The voice's short spec, such as elevenlabs:<voice id>. */
  voice: string;
  /** Where a line's AI take is. The file is there once the line has been spoken. */
  file: (id: string) => string;
  /** Voices passed over on the way to this one, and why. */
  warnings: string[];
  /** Speaks the lines that have none yet, in a process of its own. */
  make: () => void;
  /** What the process that makes them is doing: running, or how it ended. */
  progress: () => { running: boolean; error: string | null };
}

export const NARRATION_TIPS =
  "Read each line as if you explain it to a new colleague. Leave a short pause before and after. Retake a line as often as you like: the newest take is used, and the earlier ones can be brought back.";

export const CAMERA_TIPS =
  "Look into the lens, not at the screen: the line sits right under the camera so your eyes stay close to it. Light in front of you, the microphone close. Leave a second of quiet before and after each line; the cut keeps only the words, so a line is one take and a slip is just another take.";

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
  // The reference voice depends on the team default and on this user's choice, too.
  const key = [...files, CONFIG_FILE, PREFS_FILE].map((f) => (existsSync(f) ? statSync(f).mtimeMs : 0)).join("|");
  const cached = loaded.get(name);
  if (cached?.key === key) return cached.recording;
  const data = JSON.parse(readFileSync(files[1]!, "utf8"));
  const narration = (await import(`${pathToFileURL(files[0]!).href}?t=${encodeURIComponent(key)}`)).default;
  const lines: Line[] = narration(data, say);
  const title = existsSync(files[2]!) ? (readFileSync(files[2]!, "utf8").match(/^#\s+(.+)$/m)?.[1] ?? name) : name;
  const camera = Boolean(data.camera);
  const recording: Recording = {
    items: lines.map(([scene, id, text]) => ({ id, scene, text })),
    dir: join(dir, "recordings"),
    title: `Narration: ${title}`,
    mode: "lines",
    tips: camera ? CAMERA_TIPS : NARRATION_TIPS,
    video: name,
    camera,
    format: typeof data.format === "string" ? data.format : "landscape",
    reference: referenceOf(name, dir, data, lines),
  };
  loaded.set(name, { key, recording });
  return recording;
}

/** The AI take of each line of a video, spoken by its reference voice into the build's own audio folder. */
function referenceOf(name: string, dir: string, data: Record<string, unknown>, lines: Line[]): Reference | undefined {
  const config = readConfig();
  const picked = referenceVoice({ config, data });
  if (!picked) return undefined;
  const dictionary = pronunciations(config, data);
  const text = new Map(lines.map(([, id, said]) => [id, spokenText(said, dictionary)]));
  // The build's own cache: a line the build spoke in this voice is the AI take at once.
  const audioDir = join(dir, ".build", "audio");
  return {
    voice: voiceLabel(picked.voice),
    warnings: picked.warnings,
    file: (id) => lineFile(text.get(id) ?? "", picked.voice, audioDir).out,
    make: () => makeReference(name),
    progress: () => ({ running: making.get(name)?.running ?? false, error: making.get(name)?.error ?? null }),
  };
}

/** The processes that speak the reference takes of a video, by its name. */
const making = new Map<string, { running: boolean; error: string | null }>();

/**
 * Speaks the lines of a video that have no AI take yet, as `video reference <name>` in a process
 * of its own: a cloud voice can take a minute, and the page must stay alive meanwhile.
 */
function makeReference(name: string): void {
  if (making.get(name)?.running) return;
  const job = { running: true, error: null as string | null };
  making.set(name, job);
  let output = "";
  const child = spawn(process.execPath, [ENTRY, "reference", name, "--no-open"], { cwd: ROOT, windowsHide: true });
  child.stdout.on("data", (c) => (output += c));
  child.stderr.on("data", (c) => (output += c));
  child.on("error", (err) => (output += String(err)));
  child.on("close", (code) => {
    job.running = false;
    // The last line that says something: the cause comes last, under the line that names the job.
    const said = output
      .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "")
      .split("\n")
      .map((l) => l.replace(/^[|o]\s{2,}/, "").trim())
      .filter((l) => /[\p{L}\p{N}]/u.test(l));
    job.error = code === 0 ? null : (said.at(-1) ?? `The voice stopped with code ${code}.`).slice(0, 300);
  });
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
      cameraTips: CAMERA_TIPS,
      video: rec.video ?? null,
      camera: rec.camera === true,
      format: rec.format ?? "landscape",
      reference: referenceState(rec),
      items: rec.items.map((item, i) => ({
        ...item,
        status: status[i]!.status,
        camera: status[i]!.camera === true,
        // The AI take of the line: when it was made, or null while it has not been spoken.
        ai: aiTakeAt(rec, item.id),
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
  // The AI takes: the one of a line (GET), and the order to speak the lines that have none (POST).
  if (req.method === "POST" && path === "/api/reference/make") {
    if (!rec.reference) return json({ error: "no AI voice" }, 404);
    rec.reference.make();
    return json(state());
  }
  // A line's id comes from narration.mjs and may hold any character; only the video's own ids match.
  const ai = path.match(/^\/api\/ai\/([^/]+)$/);
  if (ai) {
    const id = decodeURIComponent(ai[1] as string);
    const file = rec.reference && rec.items.some((i) => i.id === id) ? rec.reference.file(id) : "";
    if (req.method !== "GET" || !file || !existsSync(file)) return json({ error: "no AI take" }, 404);
    res.writeHead(200, { "content-type": "audio/wav", "content-length": statSync(file).size, "cache-control": "no-store" });
    sendStream(file, res);
    return;
  }
  const match = path.match(/^\/api\/take\/([^/]+?)(\/restore)?$/);
  const item = match && rec.items.find((i) => i.id === decodeURIComponent(match[1] as string));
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
    // A take in use whose file is gone has nothing to keep; the earlier one still comes back.
    const history = existsSync(join(dir, now.file)) ? [toHistory(now, item.id, dir), ...rest] : rest;
    index[item.id] = { ...back, history };
    writeFileSync(indexFile, JSON.stringify(index, null, 2));
    return json(state());
  }

  if (req.method === "GET") {
    const take = readIndex(indexFile)[item.id];
    const file = take && join(dir, take.file);
    if (!file || !existsSync(file)) return json({ error: "no take yet" }, 404);
    const type = (take.camera ? CAMERA_TYPE_FOR : TYPE_FOR)[extname(file)] ?? "application/octet-stream";
    res.writeHead(200, { "content-type": type, "content-length": statSync(file).size, "cache-control": "no-store" });
    sendStream(file, res);
    return;
  }

  if (req.method === "PUT") {
    const type = ((req.headers["content-type"] ?? "").split(";")[0] as string).trim();
    const camera = type in CAMERA_EXT_FOR;
    const ext = camera ? CAMERA_EXT_FOR[type] : EXT_FOR[type];
    if (!ext) return json({ error: "unsupported audio or video type" }, 415);
    const limit = camera ? MAX_CAMERA_TAKE_BYTES : MAX_TAKE_BYTES;
    // The take streams to a file of its own first, so a camera take never sits in memory and a
    // broken upload never replaces a good take.
    mkdirSync(dir, { recursive: true });
    const part = join(dir, `.${item.id}-${Date.now()}.part`);
    const sink = createWriteStream(part);
    let size = 0;
    let failed = false;
    const fail = (code: number, error: string): void => {
      if (failed) return;
      failed = true;
      req.unpipe(sink);
      sink.destroy();
      rmSync(part, { force: true });
      if (!res.headersSent) json({ error }, code);
      req.resume();
    };
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) fail(413, "the take is too large");
    });
    req.on("error", () => fail(400, "the upload broke off"));
    sink.on("error", (err) => fail(500, err.message));
    req.pipe(sink);
    sink.on("finish", () => {
      if (failed) return;
      // This runs later, outside the request's try/catch: a full disk or a locked file must
      // answer this take with an error, not end the server.
      try {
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
        renameSync(part, join(dir, file));
        index[item.id] = { file, hash: textHash(item.text), savedAt: new Date().toISOString(), ...(camera ? { camera: true } : {}), history: history.slice(0, KEPT_TAKES) };
        writeFileSync(indexFile, JSON.stringify(index, null, 2));
        json(state());
      } catch (err) {
        rmSync(part, { force: true });
        if (!res.headersSent) json({ error: errorMessage(err) }, 500);
      }
    });
    return;
  }
  json({ error: "method not allowed" }, 405);
}

/** Sends a file. It may move between the check and the read, which must not end the server. */
function sendStream(file: string, res: ServerResponse): void {
  createReadStream(file)
    .on("error", () => res.destroy())
    .pipe(res);
}

/** When a line's AI take was made (ms), or null while it has not been spoken. */
function aiTakeAt(rec: Recording, id: string): number | null {
  const file = rec.reference?.file(id);
  return file && existsSync(file) ? Math.round(statSync(file).mtimeMs) : null;
}

/** What the page shows of the AI voice: which one, and whether its takes are there, being made, or failed. */
function referenceState(rec: Recording): { voice: string; warnings: string[]; made: number; state: "ready" | "partial" | "none" | "making" | "failed"; error: string | null } | null {
  if (!rec.reference) return null;
  const made = rec.items.filter((i) => aiTakeAt(rec, i.id) !== null).length;
  const { running, error } = rec.reference.progress();
  const state = running ? "making" : made === rec.items.length ? "ready" : error ? "failed" : made ? "partial" : "none";
  return { voice: rec.reference.voice, warnings: rec.reference.warnings, made, state, error };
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
