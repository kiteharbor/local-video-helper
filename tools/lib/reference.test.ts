// The AI voice of the recording page: which voice speaks the lines (voice.ts, referenceVoice), and
// where a line's speech is kept (tts.ts, lineFile), which a build and the page share. Run: npm test.

import assert from "node:assert/strict";
import { test } from "node:test";
import { lineFile } from "./tts.ts";
import type { Config } from "./types.ts";
import { parseVoice, referenceVoice, voiceLabel } from "./voice.ts";

const config: Config = { voice: "kokoro:af_heart", pauses: { lead: 0.3, gap: 0.5, tail: 0.8 } };
const KEY = "ELEVENLABS_API_KEY";

/** Runs `fn` with the ElevenLabs key unset, then as it was. */
function withoutKey<T>(fn: () => T): T {
  const kept = process.env[KEY];
  delete process.env[KEY];
  try {
    return fn();
  } finally {
    if (kept !== undefined) process.env[KEY] = kept;
  }
}

test("the video's reference voice speaks, before the voice the video is read in", () => {
  const picked = referenceVoice({ config, data: { voice: "kokoro:am_michael", reference: "kokoro:bf_emma" } })!;
  assert.equal(voiceLabel(picked.voice), "kokoro:bf_emma");
  assert.match(picked.from, /reference/);
});

test("a video read in your own voice is spoken by another voice for the reference", () => {
  const picked = referenceVoice({ config, data: { voice: "recorded" } })!;
  assert.notEqual(picked.voice.engine, "recorded");
  assert.notEqual(picked.voice.engine, "silent");
  // Without a reference, a video with a voice of its own is spoken in it.
  assert.equal(voiceLabel(referenceVoice({ config, data: { voice: "kokoro:am_michael" } })!.voice), "kokoro:am_michael");
});

test("--voice comes first", () => {
  const picked = referenceVoice({ config, data: { reference: "kokoro:bf_emma" }, flag: "kokoro:bm_george" })!;
  assert.equal(voiceLabel(picked.voice), "kokoro:bm_george");
});

test("a cloud voice with no key is passed over, with the reason, for the next voice", () => {
  const picked = withoutKey(() => referenceVoice({ config, data: { reference: "elevenlabs:abcdefghijklmnopqrst", voice: "kokoro:am_fenrir" } }))!;
  assert.equal(voiceLabel(picked.voice), "kokoro:am_fenrir");
  assert.equal(picked.warnings.length, 1);
  assert.match(picked.warnings[0]!, /elevenlabs:abcdefghijklmnopqrst/);
  assert.match(picked.warnings[0]!, /ELEVENLABS_API_KEY/);
});

test("a voice that cannot be read is passed over with a warning", () => {
  const picked = referenceVoice({ config, data: { reference: "not a voice" } })!;
  assert.equal(picked.warnings.length, 1);
  assert.match(picked.warnings[0]!, /Unknown voice "not a voice"/);
  assert.equal(picked.voice.engine === "recorded" || picked.voice.engine === "silent", false);
});

test("a line's speech has one file for one voice and one text, shared by a build and the page", () => {
  const voice = parseVoice("kokoro:af_heart");
  const a = lineFile("Hello there.", voice, "/audio");
  assert.equal(lineFile("Hello there.", parseVoice("kokoro:af_heart"), "/audio").out, a.out);
  assert.notEqual(lineFile("Hello there!", voice, "/audio").out, a.out);
  assert.notEqual(lineFile("Hello there.", parseVoice("kokoro:bf_emma"), "/audio").out, a.out);
  assert.match(a.out, /line-[0-9a-f]{12}\.wav$/);
});
