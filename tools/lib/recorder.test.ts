// The recording page: a take recorded over another keeps the old one, Restore swaps them, and the
// take preparation in the browser (tools/ui/recorder/audio.js) trims silence and evens loudness.
// Run: npm test.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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
