// Voices: the ready list, the spec strings people and data.json use, and which voice a build gets.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLI, ROOT, chatterboxPython, repoPath } from "./env.ts";
import { KEY_VARIABLE, isVoiceId } from "./elevenlabs.ts";
import type { Config, VideoData, Voice } from "./types.ts";

/** A ready voice we offer by name. */
export interface ReadyVoice {
  id: string;
  name: string;
  accent: string;
  gender: string;
  note?: string;
}

/** What this person chose on this computer (.local/preferences.json). */
export interface Prefs {
  voice?: string;
  style?: string;
  /** The language of the tool's pages, picked on their switch (ui-text.ts). */
  uiLang?: string;
}

/**
 * The ready voices we offer first. All are Kokoro voices; the order follows the quality grades
 * the Kokoro authors publish. Any other Kokoro voice id works too (kokoro:af_sky).
 */
export const READY_VOICES: ReadyVoice[] = [
  { id: "af_heart", name: "Heart", accent: "American", gender: "female", note: "rated best by the Kokoro authors" },
  { id: "af_bella", name: "Bella", accent: "American", gender: "female", note: "rated second best" },
  { id: "bf_emma", name: "Emma", accent: "British", gender: "female" },
  { id: "am_michael", name: "Michael", accent: "American", gender: "male" },
  { id: "am_fenrir", name: "Fenrir", accent: "American", gender: "male" },
  { id: "bm_george", name: "George", accent: "British", gender: "male" },
];

export const VOICES_DIR = join(ROOT, "voices");
export const CONFIG_FILE = join(ROOT, "config.json");
export const PREFS_FILE = join(ROOT, ".local", "preferences.json");

/** The team's defaults (config.json). */
export const readConfig = (): Config => JSON.parse(readFileSync(CONFIG_FILE, "utf8"));

/**
 * Turns a voice spec into settings. Specs:
 *   kokoro:af_heart (or just af_heart)   a ready voice
 *   clone:<name>                         Chatterbox speaking like voices/<name>.wav
 *   recorded                             the user's own recordings of each line
 *   silent                               no voice
 *   chatterbox, chatterbox:turbo         Chatterbox's built-in voice
 *   elevenlabs:<voice id>                a cloud voice of ElevenLabs, with your own API key
 * An object with an "engine" field passes through unchanged.
 */
export function parseVoice(spec: unknown): Voice {
  if (spec && typeof spec === "object") {
    if (!("engine" in spec) || !spec.engine) throw new Error(`A voice object needs an "engine": ${JSON.stringify(spec)}`);
    return spec as Voice;
  }
  const s = String(spec ?? "").trim();
  if (s === "silent" || s === "none") return { engine: "silent" };
  if (s === "recorded") return { engine: "recorded" };
  // Kokoro voice ids: a language letter, f or m, then a name (af_heart, bm_george).
  const kokoroId = /^[a-z][fm]_[a-z]+$/;
  if (kokoroId.test(s)) return { engine: "kokoro", name: s };
  const [kind, value] = s.split(":");
  if (kind === "kokoro" && kokoroId.test(value ?? "")) return { engine: "kokoro", name: value };
  if (kind === "clone" && /^[a-z0-9-]+$/.test(value ?? "")) {
    return { engine: "chatterbox", model: "standard", reference: `voices/${value}.wav`, clone: value };
  }
  if (kind === "chatterbox") return { engine: "chatterbox", model: value === "turbo" ? "turbo" : "standard" };
  if (kind === "elevenlabs" && isVoiceId(value ?? "")) return { engine: "elevenlabs", voice_id: value };
  throw new Error(`Unknown voice "${s}". Use kokoro:<voice>, clone:<name>, elevenlabs:<voice id>, recorded or silent.`);
}

function tryParseVoice(spec: unknown): Voice | null {
  try {
    return parseVoice(spec);
  } catch {
    return null;
  }
}

/** The short spec for a voice, for messages and file names: kokoro:af_heart, clone:anna, recorded. */
export function voiceLabel(voice: Voice): string {
  if (voice.engine === "kokoro") return `kokoro:${voice.name}`;
  if (voice.engine === "chatterbox") return voice.clone ? `clone:${voice.clone}` : `chatterbox:${voice.model ?? "standard"}`;
  if (voice.engine === "elevenlabs") return `elevenlabs:${voice.voice_id}`;
  return voice.engine;
}

/** Cloned voices on this machine: voices/<name>.wav made by voice-add or record --sample. */
export function clonedVoices(): string[] {
  if (!existsSync(VOICES_DIR)) return [];
  return readdirSync(VOICES_DIR)
    .filter((f) => f.endsWith(".wav"))
    .map((f) => f.slice(0, -4))
    .filter((n) => /^[a-z0-9-]+$/.test(n))
    .sort();
}

export function readPrefs(): Prefs {
  try {
    return JSON.parse(readFileSync(PREFS_FILE, "utf8"));
  } catch {
    return {};
  }
}

export function writePrefs(prefs: Prefs): void {
  mkdirSync(join(ROOT, ".local"), { recursive: true });
  writeFileSync(PREFS_FILE, JSON.stringify(prefs, null, 2));
}

/** Why a voice cannot be used on this machine, or null when it can. */
export function voiceProblem(voice: Voice): string | null {
  if (voice.engine === "chatterbox" && !chatterboxPython()) {
    return `the voice-clone engine is not installed (${CLI} doctor --fix --clone)`;
  }
  if (voice.engine === "elevenlabs" && !process.env[KEY_VARIABLE]) {
    return `it is a cloud voice and needs your ElevenLabs API key in the ${KEY_VARIABLE} environment variable`;
  }
  if (voice.reference && !existsSync(repoPath(voice.reference))) {
    return `${voice.reference} is not on this machine (cloned voices are never committed)`;
  }
  return null;
}

/**
 * The voice for a build. Later layers win: the team default (config.json), this user's choice
 * (.local/preferences.json), the video (data.json), then --voice. A voice this machine cannot
 * use falls back to the team default, with a warning, so anyone can still build any video.
 */
export function resolveVoice({ config, data, flag }: { config: Config; data: VideoData | null; flag?: string }): { voice: Voice; from: string; warnings: string[] } {
  const layers: Array<{ from: string; spec: unknown }> = [
    { from: "team default (config.json)", spec: config.voice },
    { from: "your choice (use-voice)", spec: readPrefs().voice },
    { from: "this video (data.json)", spec: data?.voice },
    { from: "--voice", spec: flag },
  ].filter((l) => l.spec !== undefined && l.spec !== null && l.spec !== "");
  const top = layers[layers.length - 1];
  let voice = parseVoice(top.spec);
  // A --voice that names the voice of a layer below keeps that layer's settings (model, speed,
  // stability): "export" names a rendered version's voice by its short label, and must build with
  // the very voice that version was rendered with, or its timing would not fit the video.
  if (top.from === "--voice") {
    for (const layer of layers.slice(0, -1).reverse()) {
      const below = tryParseVoice(layer.spec);
      if (below && voiceLabel(below) === voiceLabel(voice)) {
        voice = below;
        break;
      }
    }
  }
  const warnings: string[] = [];
  const problem = voiceProblem(voice);
  if (problem) {
    const fallback = parseVoice(config.voice);
    warnings.push(`Voice ${voiceLabel(voice)} is not available: ${problem}. Using ${voiceLabel(fallback)} instead.`);
    return { voice: fallback, from: "team default (fallback)", warnings };
  }
  return { voice, from: top.from, warnings };
}

/**
 * The AI voice that speaks a video's lines for its recording page: the take to listen to, copy
 * the intonation of, and compare your own with. The first of these that speaks and can be used on
 * this machine: --voice, the video's "reference" (data.json), its "voice", your choice, the team
 * default. A video read in your own voice ("recorded") or with no voice ("silent") passes the
 * choice on to the next. A voice the machine cannot use is passed over with a warning. null when
 * none of them can speak.
 *
 * A reference voice with the same settings as the video's voice before it was recorded speaks
 * the very lines that voice spoke, so a build's earlier work is reused and costs nothing again.
 */
export function referenceVoice({ config, data, flag }: { config: Config; data: VideoData | null; flag?: string }): { voice: Voice; from: string; warnings: string[] } | null {
  const layers: Array<{ from: string; spec: unknown }> = [
    { from: "--voice", spec: flag },
    { from: "this video's reference (data.json)", spec: data?.reference },
    { from: "this video (data.json)", spec: data?.voice },
    { from: "your choice (use-voice)", spec: readPrefs().voice },
    { from: "team default (config.json)", spec: config.voice },
  ].filter((l) => l.spec !== undefined && l.spec !== null && l.spec !== "");
  const warnings: string[] = [];
  for (const layer of layers) {
    let voice: Voice;
    try {
      voice = parseVoice(layer.spec);
    } catch (err) {
      warnings.push(`${layer.from}: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    if (voice.engine === "recorded" || voice.engine === "silent") continue;
    const problem = voiceProblem(voice);
    if (problem) {
      warnings.push(`Voice ${voiceLabel(voice)} (${layer.from}) is not available: ${problem}.`);
      continue;
    }
    return { voice, from: layer.from, warnings };
  }
  return null;
}
