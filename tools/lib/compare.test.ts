// The comparison of your take with the AI take (tools/ui/recorder/compare.js): it lines the two
// takes up, finds where the words are, and flags the words that differ. Run on made-up voices:
// harmonic tones whose spectral shape (formants) picks the "vowel", so two takes of the same
// line match sound for sound, with a known difference put in each case. Run: npm test.

import assert from "node:assert/strict";
import { test } from "node:test";
import { analyse, compareTakes, placeWords, resample, wordsOf } from "../ui/recorder/compare.js";

const RATE = 16000;
const FORMANTS = [
  [700, 1200],
  [300, 2300],
  [500, 1000],
  [400, 800],
  [600, 1800],
];

/** A syllable: a vowel, how long, and the pitch it starts and ends at. */
interface Syllable {
  vowel: number;
  ms: number;
  from: number;
  to: number;
}
type Piece = Syllable | { pause: number };

/**
 * A voice: each syllable is a stack of harmonics of its pitch, shaped by two formants. `tract`
 * moves the formants and `pitch` the voice, so the same line in another voice is another sound.
 */
function voice(pieces: Piece[], { tract = 1, pitch = 1, gain = 0.3 } = {}): { samples: Float32Array; sampleRate: number } {
  const parts: Float32Array[] = [];
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.0006;
  let phase = 0;
  for (const piece of pieces) {
    if ("pause" in piece) {
      parts.push(Float32Array.from({ length: Math.round((piece.pause * RATE) / 1000) }, noise));
      continue;
    }
    const n = Math.round((piece.ms * RATE) / 1000);
    const [f1, f2] = FORMANTS[piece.vowel].map((f) => f * tract);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const f0 = (piece.from + ((piece.to - piece.from) * i) / n) * pitch;
      phase += (2 * Math.PI * f0) / RATE;
      let sum = 0;
      for (let h = 1; h * f0 < 6500; h++) {
        const at = h * f0;
        sum += Math.sin(h * phase) * (Math.exp(-(((at - f1) / 160) ** 2)) + 0.7 * Math.exp(-(((at - f2) / 260) ** 2)) + 0.03);
      }
      const edge = Math.min(1, i / 160, (n - i) / 160);
      out[i] = noise() + gain * 0.12 * sum * edge;
    }
    parts.push(out);
  }
  const samples = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) {
    samples.set(p, at);
    at += p.length;
  }
  return { samples, sampleRate: RATE };
}

/** Ten one-syllable words, a quarter of a second each, on a gentle pitch curve. */
function line(change: (index: number, syllable: Syllable) => Syllable | Syllable[] = (_, s) => s, pauseAfter: Record<number, number> = {}): Piece[] {
  const pieces: Piece[] = [];
  for (let i = 0; i < 10; i++) {
    const base: Syllable = { vowel: i % 5, ms: 250, from: 120 + (i % 3) * 4, to: 120 + ((i + 1) % 3) * 4 };
    pieces.push(...[change(i, base)].flat());
    if (pauseAfter[i]) pieces.push({ pause: pauseAfter[i] });
  }
  return pieces;
}

const TEXT = "ba da ka ma la ra na ta pa sa";

test("a take is cut into frames with its pitch and its pauses", () => {
  const take = analyse(...(Object.values(voice(line(undefined, { 4: 300 }))) as [Float32Array, number]))!;
  assert.ok(take.frames > 270 && take.frames < 290, `frames ${take.frames}`);
  assert.equal(take.pauses.length, 1);
  assert.ok(Math.abs(take.pauses[0]!.end - take.pauses[0]!.start - 30) <= 3);
  const voiced = Array.from(take.st).filter((v) => !Number.isNaN(v));
  assert.ok(voiced.length > take.frames * 0.7, "most of the speech is voiced");
  // 120 to 128 Hz: the pitch stays within about a semitone of the median.
  assert.ok(voiced.every((v) => Math.abs(v) < 1.5));
});

test("silence and a click have nothing to compare", () => {
  assert.equal(compareTakes({ samples: new Float32Array(RATE), sampleRate: RATE }, voice(line()), TEXT), null);
  assert.equal(compareTakes(voice(line()), voice([{ vowel: 0, ms: 100, from: 120, to: 120 }]), TEXT), null);
});

test("the same line in another voice is the same reading: nothing is flagged", () => {
  const result = compareTakes(voice(line()), voice(line(), { tract: 1.12, pitch: 0.75, gain: 0.5 }), TEXT)!;
  assert.deepEqual(result.words.filter((w) => w.flag).map((w) => [w.text, w.flag!.kind]), []);
  assert.equal(result.pace.kind, "same");
  assert.equal(result.pauses.missing.length + result.pauses.extra.length, 0);
  assert.equal(result.pitch!.kind, "close");
  assert.ok(result.pitch!.correlation > 0.8, `correlation ${result.pitch!.correlation}`);
});

test("a word that takes twice as long is flagged slow, and no other word is", () => {
  const you = voice(line((i, s) => (i === 4 ? { ...s, ms: 520 } : s)));
  const result = compareTakes(voice(line()), you, TEXT)!;
  const flagged = result.words.filter((w) => w.flag);
  assert.deepEqual(flagged.map((w) => [w.text, w.flag!.kind]), [["la", "slow"]]);
  assert.equal(result.pace.kind, "slower");
});

test("a word read in half the time is flagged fast", () => {
  const you = voice(line((i, s) => (i === 6 ? { ...s, ms: 110 } : s)));
  const result = compareTakes(voice(line()), you, TEXT)!;
  assert.deepEqual(result.words.filter((w) => w.flag).map((w) => [w.text, w.flag!.kind]), [["na", "fast"]]);
});

test("a pause the AI makes and you do not is missing, after the word it follows", () => {
  const text = "ba da ka ma la, ra na ta pa sa";
  const result = compareTakes(voice(line(undefined, { 4: 320 })), voice(line()), text)!;
  assert.equal(result.pauses.ai.length, 1);
  assert.equal(result.pauses.you.length, 0);
  assert.deepEqual(result.pauses.missing.map((p) => p.word), [4]);
  assert.equal(result.pauses.extra.length, 0);
});

test("a pause you make and the AI does not is extra", () => {
  const result = compareTakes(voice(line()), voice(line(undefined, { 6: 400 })), TEXT)!;
  assert.equal(result.pauses.extra.length, 1);
  assert.equal(result.pauses.extra[0]!.word, 6);
  assert.equal(result.pauses.missing.length, 0);
  // The pause is not also counted against the word before it.
  assert.deepEqual(result.words.filter((w) => w.flag).map((w) => w.flag!.kind), []);
});

test("a word where the AI's voice rises and yours falls is flagged rise", () => {
  const rising = (i: number, s: Syllable): Syllable => (i === 6 ? { ...s, from: 100, to: 170 } : s);
  const falling = (i: number, s: Syllable): Syllable => (i === 6 ? { ...s, from: 170, to: 100 } : s);
  const result = compareTakes(voice(line(rising)), voice(line(falling)), TEXT)!;
  const flagged = result.words.filter((w) => w.flag);
  assert.deepEqual(flagged.map((w) => [w.text, w.flag!.kind]), [["na", "rise"]]);
  // Same reading the other way round: your voice rises where the AI's falls.
  const back = compareTakes(voice(line(falling)), voice(line(rising)), TEXT)!;
  assert.deepEqual(back.words.filter((w) => w.flag).map((w) => [w.text, w.flag!.kind]), [["na", "fall"]]);
});

test("a flat reading is called flatter than a lively one", () => {
  const lively = (i: number, s: Syllable): Syllable => ({ ...s, from: 100 + (i % 4) * 25, to: 100 + ((i + 1) % 4) * 25 });
  const result = compareTakes(voice(line(lively)), voice(line()), TEXT)!;
  assert.equal(result.pitch!.kind, "flatter");
});

test("the words follow the AI's pauses, so a long phrase does not bend the words before it", () => {
  const words = wordsOf("one two, three four five");
  assert.deepEqual(words.map((w) => w.phraseEnd), [false, true, false, false, false]);
  // 100 frames, with a pause of 10 frames after 30 of speech.
  const placed = placeWords("one two, three four five", 100, [{ start: 30, end: 40 }]);
  assert.equal(placed.length, 5);
  assert.ok(placed[1]!.to <= 30 && placed[2]!.from >= 40, JSON.stringify(placed));
  assert.equal(placed[0]!.from, 0);
  assert.equal(placed[4]!.to, 100);
  // The words are in order and none is empty.
  placed.forEach((w, i) => {
    assert.ok(w.to > w.from);
    if (i) assert.ok(w.from >= placed[i - 1]!.to);
  });
});

test("a longer word gets more of the time than a short one", () => {
  const [short, long] = placeWords("go international", 100, []);
  assert.ok(long!.to - long!.from > 2 * (short!.to - short!.from));
});

test("resampling keeps the length in seconds and the level", () => {
  const out = resample(new Float32Array(48000).fill(0.5), 48000, 16000);
  assert.equal(out.length, 16000);
  assert.ok(Math.abs(out[100]! - 0.5) < 1e-6);
  const same = new Float32Array(10);
  assert.equal(resample(same, 16000, 16000), same);
});
