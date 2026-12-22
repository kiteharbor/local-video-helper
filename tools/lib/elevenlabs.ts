// A cloud voice: ElevenLabs text to speech, with the user's own API key. The only voice that
// leaves the computer, and only when a video's voice is elevenlabs:<id>: each line's text goes
// to ElevenLabs, and a WAV comes back. The key is read from the
// ELEVENLABS_API_KEY environment variable and is never written to a file or a log.
//
// tts.ts runs this file as a child process with a job file ({ voice, items }), because speaking
// is a chain of web requests and the rest of the build is synchronous.

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Voice } from "./types.ts";

/** The environment variable that holds the key. */
export const KEY_VARIABLE = "ELEVENLABS_API_KEY";

const API = "https://api.elevenlabs.io/v1/text-to-speech";
/** 24 kHz mono WAV, as the local voices give, so the rest of the build treats it the same. */
const FORMAT = "wav_24000";

/** A line to speak, as tts.ts hands it over. */
export interface Item {
  text: string;
  out: string;
  seed: number;
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}>;

/** A voice id is letters and digits; the check also keeps a path out of the URL. */
export function isVoiceId(id: string): boolean {
  return /^[A-Za-z0-9]{8,64}$/.test(id);
}

/** The URL and the JSON body of one line's request. The key is not part of either. */
export function request(item: Item, voice: Voice): { url: string; body: Record<string, unknown> } {
  const id = voice.voice_id ?? "";
  if (!isVoiceId(id)) throw new Error(`An ElevenLabs voice needs its voice id (letters and digits): "${id}"`);
  const body: Record<string, unknown> = { text: item.text, seed: item.seed };
  if (voice.model) body.model_id = voice.model;
  const settings: Record<string, number> = {};
  for (const key of ["stability", "similarity_boost", "style", "speed"] as const) {
    const value = voice[key];
    if (typeof value === "number") settings[key] = value;
  }
  if (Object.keys(settings).length) body.voice_settings = settings;
  return { url: `${API}/${id}?output_format=${FORMAT}`, body };
}

/** Speaks each line with ElevenLabs and writes its WAV to the line's `out`. */
export async function speak(items: Item[], voice: Voice, key: string, fetchFn: Fetch = fetch): Promise<void> {
  if (!key) throw new Error(`Set ${KEY_VARIABLE} to your ElevenLabs API key first.`);
  for (const item of items) {
    const { url, body } = request(item, voice);
    let r: Awaited<ReturnType<Fetch>>;
    try {
      r = await fetchFn(url, {
        method: "POST",
        headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/wav" },
        body: JSON.stringify(body),
      });
    } catch (e) {
      const inner = e instanceof Error ? (e.cause as { code?: unknown; message?: unknown } | undefined) : undefined;
      const why = typeof inner?.code === "string" ? inner.code : typeof inner?.message === "string" ? inner.message : e instanceof Error ? e.message : String(e);
      throw new Error(`Could not reach api.elevenlabs.io (${why}). Check the connection, or HTTPS_PROXY on a network with a proxy.`);
    }
    if (!r.ok) {
      const detail = (await r.text()).replace(/\s+/g, " ").slice(0, 300);
      throw new Error(`ElevenLabs answered ${r.status} for "${item.text.slice(0, 60)}": ${detail}`);
    }
    const bytes = Buffer.from(await r.arrayBuffer());
    if (bytes.subarray(0, 4).toString("latin1") !== "RIFF") {
      throw new Error(`ElevenLabs sent no WAV for "${item.text.slice(0, 60)}" (${bytes.length} bytes)`);
    }
    writeFileSync(item.out, bytes);
    console.log(`  ${voice.voice_id}: ${item.text.slice(0, 60)}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const job = JSON.parse(readFileSync(process.argv[2], "utf8")) as { voice: Voice; items: Item[] };
  speak(job.items, job.voice, process.env[KEY_VARIABLE] ?? "").catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
}
