import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KEY_VARIABLE, request, speak } from "./elevenlabs.ts";
import { parseVoice, resolveVoice, voiceLabel, voiceProblem } from "./voice.ts";
import type { Config } from "./types.ts";

const VOICE_ID = "AbCdEf0123456789wxyz";

test("elevenlabs:<id> is a cloud voice and names itself back", () => {
  const voice = parseVoice(`elevenlabs:${VOICE_ID}`);
  assert.deepEqual(voice, { engine: "elevenlabs", voice_id: VOICE_ID });
  assert.equal(voiceLabel(voice), `elevenlabs:${VOICE_ID}`);
});

test("a voice id with a path in it is refused", () => {
  assert.throws(() => parseVoice("elevenlabs:../v1/user"), /Unknown voice/);
  assert.throws(() => request({ text: "Hi.", out: "x.wav", seed: 1 }, { engine: "elevenlabs", voice_id: "a/b" }), /voice id/);
});

test("without the key the voice says what is missing, so the build falls back", () => {
  const saved = process.env[KEY_VARIABLE];
  delete process.env[KEY_VARIABLE];
  try {
    assert.match(voiceProblem(parseVoice(`elevenlabs:${VOICE_ID}`)) ?? "", /ELEVENLABS_API_KEY/);
  } finally {
    if (saved !== undefined) process.env[KEY_VARIABLE] = saved;
  }
});

test("the request asks for a 24 kHz WAV and sends only the settings that are set", () => {
  const { url, body } = request(
    { text: "One line.", out: "x.wav", seed: 42 },
    { engine: "elevenlabs", voice_id: VOICE_ID, model: "eleven_multilingual_v2", speed: 1.08 },
  );
  assert.equal(url, `https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}?output_format=wav_24000`);
  assert.deepEqual(body, { text: "One line.", seed: 42, model_id: "eleven_multilingual_v2", voice_settings: { speed: 1.08 } });
  assert.deepEqual(request({ text: "Two.", out: "y.wav", seed: 7 }, { engine: "elevenlabs", voice_id: VOICE_ID }).body, { text: "Two.", seed: 7 });
});

test("speak sends the key in its header only and writes the WAV it gets back", async () => {
  const dir = mkdtempSync(join(tmpdir(), "vh-11-"));
  const wav = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(40)]);
  const calls: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
  try {
    await speak([{ text: "Hello.", out: join(dir, "a.wav"), seed: 3 }], { engine: "elevenlabs", voice_id: VOICE_ID }, "test-key", async (url, init) => {
      calls.push({ url, headers: init.headers, body: init.body });
      return { ok: true, status: 200, text: async () => "", arrayBuffer: async () => wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.length) };
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].headers["xi-api-key"], "test-key");
    assert.ok(!calls[0].url.includes("test-key") && !calls[0].body.includes("test-key"));
    assert.deepEqual(readFileSync(join(dir, "a.wav")), wav);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an error answer stops with ElevenLabs' own words", async () => {
  const fail = async () => ({ ok: false, status: 401, text: async () => '{"detail": {"message": "Invalid API key"}}', arrayBuffer: async () => new ArrayBuffer(0) });
  await assert.rejects(speak([{ text: "Hello.", out: "never.wav", seed: 1 }], { engine: "elevenlabs", voice_id: VOICE_ID }, "bad", fail), /401.*Invalid API key/);
});

test("no connection says where it tried to go", async () => {
  const down = async () => {
    throw new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } });
  };
  await assert.rejects(speak([{ text: "Hello.", out: "never.wav", seed: 1 }], { engine: "elevenlabs", voice_id: VOICE_ID }, "k", down), /api\.elevenlabs\.io \(ENOTFOUND\)/);
});

test("--voice with a video's own voice label keeps the video's settings, as export needs", () => {
  const saved = process.env[KEY_VARIABLE];
  process.env[KEY_VARIABLE] = "test-key";
  try {
    const own = { engine: "elevenlabs", voice_id: VOICE_ID, model: "eleven_multilingual_v2", speed: 1.08, stability: 0.5 };
    const config = { voice: "kokoro:af_heart" } as unknown as Config;
    const { voice } = resolveVoice({ config, data: { voice: own } as never, flag: `elevenlabs:${VOICE_ID}` });
    assert.deepEqual(voice, own);
    // Another voice on the flag still wins as it is.
    const other = resolveVoice({ config, data: { voice: own } as never, flag: "kokoro:bf_emma" });
    assert.deepEqual(other.voice, { engine: "kokoro", name: "bf_emma" });
  } finally {
    if (saved === undefined) delete process.env[KEY_VARIABLE];
    else process.env[KEY_VARIABLE] = saved;
  }
});
