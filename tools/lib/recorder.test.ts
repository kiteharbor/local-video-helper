// The recording page: a take recorded over another keeps the old one, Restore swaps them, and the
// take preparation in the browser (tools/ui/recorder/audio.js) trims silence and evens loudness.
// Run: npm test.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { encodeWav, findSpeech, isClipped, loudness, prepareTake } from "../ui/recorder/audio.js";
import { KEPT_TAKES, answerRecording, takeStatus } from "./recorder.ts";
import type { Recording } from "./recorder.ts";

const RATE = 48000;

/** `seconds` of a 220 Hz tone at `amp`, with `silence` seconds of quiet noise before and after. */
function speechLike(seconds: number, amp: number, silence: number): Float32Array {
  const pad = Math.round(silence * RATE);
  const out = new Float32Array(pad * 2 + Math.round(seconds * RATE));
  let seed = 1;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.0004;
  for (let i = 0; i < out.length; i++) {
    const inside = i >= pad && i < out.length - pad;
    out[i] = noise() + (inside ? amp * Math.sin((2 * Math.PI * 220 * i) / RATE) : 0);
  }
  return out;
}

test("a take is trimmed to its speech and brought to the target loudness", () => {
  const take = prepareTake([speechLike(2, 0.05, 1)], RATE);
  assert.equal(take.silent, false);
  // 2 s of sound and 0.15 s of padding on each side are kept; the rest of the 2 s of quiet goes.
  assert.ok(Math.abs(take.duration - 2.3) < 0.05, `duration ${take.duration}`);
  assert.ok(take.trimmed > 1.6);
  assert.ok(Math.abs(loudness(take.samples, RATE) + 16) < 0.5, "about -16 dB");
  assert.equal(take.clipped, false);
});

test("a take with no speech is silent, so it replaces nothing", () => {
  assert.equal(prepareTake([speechLike(0, 0, 1)], RATE).silent, true);
  // A key click (10 ms) is no speech either.
  const click = speechLike(0.01, 0.5, 1);
  assert.deepEqual(findSpeech(click, RATE), { start: 0, end: 0 });
});

test("a take that hit full scale is marked clipped", () => {
  const loud = speechLike(1, 1.4, 0.2).map((x) => Math.max(-1, Math.min(1, x)));
  assert.equal(isClipped(loud), true);
});

test("a WAV file has the header and length of its samples", () => {
  const wav = encodeWav(new Float32Array(100), RATE);
  assert.equal(wav.length, 44 + 200);
  assert.equal(String.fromCharCode(...wav.subarray(0, 4)), "RIFF");
});

/** A recording server on a free port, for the requests below. */
async function serve(rec: Recording): Promise<{ url: string; close: () => void }> {
  const server = createServer((req, res) => answerRecording(req, res, rec, new URL(req.url!, "http://x").pathname, () => {}));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => server.close() };
}

test("a take recorded over another keeps the old one, and Restore swaps them", async () => {
  const dir = mkdtempSync(join(tmpdir(), "takes-"));
  const rec: Recording = { items: [{ id: "A1", scene: "1", text: "Hello." }], dir, title: "t", mode: "lines", tips: "" };
  const { url, close } = await serve(rec);
  const put = (body: string) => fetch(`${url}/api/take/A1`, { method: "PUT", headers: { "content-type": "audio/wav" }, body });
  const now = async () => (await fetch(`${url}/api/take/A1`)).text();
  try {
    await put("good");
    let state = await (await put("stray")).json();
    assert.equal(await now(), "stray");
    assert.equal(state.items[0].earlier, 1);

    state = await (await fetch(`${url}/api/take/A1/restore`, { method: "POST" })).json();
    assert.equal(await now(), "good");
    assert.equal(state.items[0].status, "ok");
    assert.equal(state.items[0].earlier, 1);
    // The take in use is what a render reads.
    assert.equal(readFileSync(takeStatus(rec.items, dir)[0]!.file!, "utf8"), "good");

    await fetch(`${url}/api/take/A1/restore`, { method: "POST" });
    assert.equal(await now(), "stray");

    // Only the newest earlier takes are kept.
    for (let i = 0; i < KEPT_TAKES + 3; i++) await put(`take ${i}`);
    const index = JSON.parse(readFileSync(join(dir, "index.json"), "utf8"));
    assert.equal(index.A1.history.length, KEPT_TAKES);
    assert.ok(index.A1.history.every((h: { file: string }) => existsSync(join(dir, h.file))));
  } finally {
    close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a camera take is kept as the video it is, and played back as a video", async () => {
  const dir = mkdtempSync(join(tmpdir(), "takes-"));
  const rec: Recording = { items: [{ id: "A1", scene: "1", text: "Hello." }], dir, title: "t", mode: "lines", tips: "", camera: true, format: "vertical" };
  const { url, close } = await serve(rec);
  try {
    const state = await (await fetch(`${url}/api/take/A1`, { method: "PUT", headers: { "content-type": "video/webm;codecs=h264,opus" }, body: "picture and voice" })).json();
    assert.equal(state.camera, true);
    assert.equal(state.format, "vertical");
    assert.equal(state.items[0].camera, true);
    const take = takeStatus(rec.items, dir)[0]!;
    assert.equal(take.camera, true);
    assert.ok(take.file!.endsWith("A1.webm"));
    const back = await fetch(`${url}/api/take/A1`);
    assert.equal(back.headers.get("content-type"), "video/webm");
    assert.equal(await back.text(), "picture and voice");

    // A take read into the microphone afterwards is a voice again, and no longer a camera take.
    await fetch(`${url}/api/take/A1`, { method: "PUT", headers: { "content-type": "audio/wav" }, body: "voice" });
    assert.equal(takeStatus(rec.items, dir)[0]!.camera, undefined);
    assert.equal((await fetch(`${url}/api/take/A1`)).headers.get("content-type"), "audio/wav");

    // No upload in a type the page never sends, and nothing is left behind by it.
    const refused = await fetch(`${url}/api/take/A1`, { method: "PUT", headers: { "content-type": "image/png" }, body: "x" });
    assert.equal(refused.status, 415);
    assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith(".part")), []);
  } finally {
    close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a recording with an AI voice offers the AI take of each line, and the way to make the missing ones", async () => {
  const dir = mkdtempSync(join(tmpdir(), "takes-"));
  const ai = mkdtempSync(join(tmpdir(), "ai-"));
  writeFileSync(join(ai, "A1.wav"), "the AI says it");
  let made = 0;
  let running = false;
  const rec: Recording = {
    items: [
      { id: "A1", scene: "1", text: "Hello." },
      { id: "A2", scene: "1", text: "Bye." },
    ],
    dir,
    title: "t",
    mode: "lines",
    tips: "",
    reference: {
      voice: "kokoro:af_heart",
      file: (id) => join(ai, `${id}.wav`),
      warnings: [],
      make: () => {
        made++;
        running = true;
      },
      progress: () => ({ running, error: null }),
    },
  };
  const { url, close } = await serve(rec);
  try {
    let state = await (await fetch(`${url}/api/state`)).json();
    assert.equal(state.reference.voice, "kokoro:af_heart");
    assert.equal(state.reference.state, "partial");
    assert.equal(state.reference.made, 1);
    assert.equal(typeof state.items[0].ai, "number");
    assert.equal(state.items[1].ai, null);

    const take = await fetch(`${url}/api/ai/A1`);
    assert.equal(take.headers.get("content-type"), "audio/wav");
    assert.equal(await take.text(), "the AI says it");
    // A line that has none, one that is not in the video, and an upload to it are refused.
    assert.equal((await fetch(`${url}/api/ai/A2`)).status, 404);
    assert.equal((await fetch(`${url}/api/ai/Z9`)).status, 404);
    assert.equal((await fetch(`${url}/api/ai/A1`, { method: "PUT", body: "x" })).status, 404);

    state = await (await fetch(`${url}/api/reference/make`, { method: "POST" })).json();
    assert.equal(made, 1);
    assert.equal(state.reference.state, "making");
    running = false;
    writeFileSync(join(ai, "A2.wav"), "and the second");
    state = await (await fetch(`${url}/api/state`)).json();
    assert.equal(state.reference.state, "ready");
  } finally {
    close();
    rmSync(dir, { recursive: true, force: true });
    rmSync(ai, { recursive: true, force: true });
  }
});

test("a recording with no AI voice has no AI takes, and says so", async () => {
  const dir = mkdtempSync(join(tmpdir(), "takes-"));
  const rec: Recording = { items: [{ id: "A1", scene: "1", text: "Hello." }], dir, title: "t", mode: "lines", tips: "" };
  const { url, close } = await serve(rec);
  try {
    const state = await (await fetch(`${url}/api/state`)).json();
    assert.equal(state.reference, null);
    assert.equal(state.items[0].ai, null);
    assert.equal((await fetch(`${url}/api/ai/A1`)).status, 404);
    assert.equal((await fetch(`${url}/api/reference/make`, { method: "POST" })).status, 404);
  } finally {
    close();
    rmSync(dir, { recursive: true, force: true });
  }
});
