// Compares your take of a line with the AI take of the same line, to show where your reading
// differs: how long each word takes (pace), where the voice pauses, where it goes up or down
// (intonation), and which words it leans on (stress). Everything runs in the page on the two
// decoded takes: no network, no speech recognition, no model. Pure functions on Float32Array
// samples with no DOM, so tools/lib/compare.test.ts runs them on made-up signals.
//
// How it works, in the order it runs:
//   1. Both takes go to 16 kHz and are trimmed to their speech (findSpeech, audio.js).
//   2. Every 10 ms a frame gets its spectral shape (12 mel cepstrum numbers), its loudness and its
//      pitch (normalised autocorrelation, in semitones from the take's own median).
//   3. Dynamic time warping lines the two takes up frame by frame. The spectral shape is what
//      says "the same sound", so the two voices need not be alike; each take's numbers are
//      centred and scaled first, so a deeper voice or a different microphone does not matter.
//   4. The words of the text are placed on the AI take: the text is split at its punctuation,
//      that is lined up with the AI take's pauses, and each phrase is shared out between its
//      words by syllable count. No recognition is needed: the AI take says the text we know.
//   5. For each word, the AI's stretch and yours (through the warp) are compared. A word is
//      flagged for its strongest difference only, and only when it is clear.
//
// What it cannot do: tell a wrong word from a right one (it does not know what you said), or tell
// a real difference from a different voice in every case. It is a guide for the ear, which
// decides.

import { findSpeech } from "./audio.js";

/** The rate the analysis runs at: speech needs nothing above 8 kHz. */
export const ANALYSIS_RATE = 16000;
/** One frame is this many seconds apart from the next. */
export const HOP_SECONDS = 0.01;
const HOP = 160;
const WINDOW = 400;
const FFT_SIZE = 512;
const MELS = 24;
const CEPS = 12;
/** A stretch of quiet this long inside the speech is a pause, in frames. */
const PAUSE_FRAMES = 15;
/** Pitch search range, as lags at the analysis rate: 400 Hz down to 70 Hz. */
const MIN_LAG = 40;
const MAX_LAG = 228;
const PITCH_WINDOW = 480;
/** The least of a voice's own pitch spread, in semitones, that a word's pitch is measured against. */
const MIN_SPREAD = 1.5;
/** A take shorter than this many seconds has too little to compare. */
const MIN_SECONDS = 0.3;

/** How different a word has to be, per kind, before it is flagged. */
export const THRESHOLDS = {
  /** Your word, against the AI's, relative to how your whole line compares (1.45 is almost half as long again). */
  slow: 1.45,
  fast: 0.66,
  /** Least difference in frames for a pace flag, so a short word is not flagged for a few hundredths. */
  paceFrames: 6,
  /** Pitch level, in spreads of each voice (1 is one standard deviation of that voice's own pitch). */
  level: 1.3,
  /** Pitch movement over the word, in the same spreads: how far the voice goes up or down across it. */
  move: 1.6,
  /** Loudness against the take's own median, in dB. */
  stress: 5,
};

// ------------------------------------------------------------------------------------------------
// Signal basics

/** The samples at another rate, each new sample the average of the old ones it covers. */
export function resample(samples, from, to) {
  if (from === to) return samples;
  const ratio = from / to;
  const n = Math.floor(samples.length / ratio);
  const sums = new Float64Array(samples.length + 1);
  for (let i = 0; i < samples.length; i++) sums[i + 1] = sums[i] + samples[i];
  const at = (x) => {
    const i = Math.min(samples.length, Math.floor(x));
    return sums[i] + (x - i) * (samples[i] ?? 0);
  };
  const out = new Float32Array(n);
  for (let k = 0; k < n; k++) out[k] = (at((k + 1) * ratio) - at(k * ratio)) / ratio;
  return out;
}

/** An in-place complex FFT of `size` points (a power of two), as a function of (re, im). */
function fftOf(size) {
  const bits = Math.log2(size);
  const reverse = new Uint32Array(size);
  for (let i = 0; i < size; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    reverse[i] = r;
  }
  const cos = new Float64Array(size / 2);
  const sin = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / size);
    sin[i] = -Math.sin((2 * Math.PI * i) / size);
  }
  return (re, im) => {
    for (let i = 0; i < size; i++) {
      const j = reverse[i];
      if (j > i) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    for (let half = 1; half < size; half *= 2) {
      const step = size / (half * 2);
      for (let start = 0; start < size; start += half * 2) {
        for (let k = 0; k < half; k++) {
          const wr = cos[k * step];
          const wi = sin[k * step];
          const a = start + k;
          const b = a + half;
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  };
}

/** Triangular mel filters over the FFT's bins: [{ from, weights }]. */
function melBank(rate, size, bands, lowHz = 80, highHz = 7600) {
  const mel = (hz) => 2595 * Math.log10(1 + hz / 700);
  const hz = (m) => 700 * (10 ** (m / 2595) - 1);
  const edges = [];
  for (let i = 0; i < bands + 2; i++) edges.push(hz(mel(lowHz) + ((mel(highHz) - mel(lowHz)) * i) / (bands + 1)));
  const bin = (f) => (f * size) / rate;
  return Array.from({ length: bands }, (_, b) => {
    const left = bin(edges[b]);
    const mid = bin(edges[b + 1]);
    const right = bin(edges[b + 2]);
    const from = Math.max(0, Math.floor(left));
    const to = Math.min(size / 2, Math.ceil(right));
    const weights = new Float32Array(Math.max(1, to - from + 1));
    for (let k = from; k <= to; k++) {
      const w = k <= mid ? (k - left) / Math.max(1e-9, mid - left) : (right - k) / Math.max(1e-9, right - mid);
      weights[k - from] = Math.max(0, w);
    }
    return { from, weights };
  });
}

const median = (values) => {
  if (values.length === 0) return 0;
  const sorted = Float64Array.from(values).sort();
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);

const spreadOf = (values) => {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(mean(values.map((v) => (v - m) ** 2)));
};

// ------------------------------------------------------------------------------------------------
// One take: what each 10 ms frame holds

/**
 * What a take is made of, frame by frame: its loudness (dB), its spectral shape (CEPS numbers),
 * its pitch (semitones from its own median, NaN where the voice is not voiced), and its pauses.
 * null when there is no speech to look at.
 */
export function analyse(samples, sampleRate) {
  const whole = resample(samples, sampleRate, ANALYSIS_RATE);
  const span = findSpeech(whole, ANALYSIS_RATE, { pad: 0.02 });
  if ((span.end - span.start) / ANALYSIS_RATE < MIN_SECONDS) return null;
  const x = whole.subarray(span.start, span.end);
  const frames = Math.floor((x.length - WINDOW) / HOP) + 1;
  if (frames < 10) return null;

  const fft = fftOf(FFT_SIZE);
  const bank = melBank(ANALYSIS_RATE, FFT_SIZE, MELS);
  const hamming = Float64Array.from({ length: WINDOW }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (WINDOW - 1)));
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  const logE = new Float32Array(frames);
  const cep = new Float32Array(frames * CEPS);
  const melLog = new Float64Array(MELS);
  for (let f = 0; f < frames; f++) {
    const start = f * HOP;
    let energy = 0;
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < WINDOW; i++) {
      const v = x[start + i];
      energy += v * v;
      // Pre-emphasis lifts the high end, where the consonants are.
      re[i] = (v - (i > 0 ? 0.97 * x[start + i - 1] : 0)) * hamming[i];
    }
    logE[f] = 10 * Math.log10(energy / WINDOW + 1e-10);
    fft(re, im);
    for (let b = 0; b < MELS; b++) {
      const { from, weights } = bank[b];
      let sum = 0;
      for (let k = 0; k < weights.length; k++) sum += weights[k] * (re[from + k] ** 2 + im[from + k] ** 2);
      melLog[b] = Math.log(sum + 1e-9);
    }
    for (let c = 1; c <= CEPS; c++) {
      let sum = 0;
      for (let b = 0; b < MELS; b++) sum += melLog[b] * Math.cos((Math.PI * c * (b + 0.5)) / MELS);
      cep[f * CEPS + c - 1] = sum;
    }
  }

  const { quiet, pauses, medianDb, loudest } = findPauses(logE);
  const st = pitchTrack(x, frames, logE, loudest);
  return { offset: span.start / ANALYSIS_RATE, frames, seconds: frames * HOP_SECONDS, logE, cep, st, quiet, pauses, medianDb };
}

/**
 * The quiet frames of a take and the pauses among them: a pause is a stretch of at least
 * PAUSE_FRAMES quiet frames inside the speech. "Quiet" adapts to the take: it is above the
 * noise floor by a margin, and far enough under the loudest sound.
 */
function findPauses(logE) {
  const sorted = Float64Array.from(logE).sort();
  const floor = sorted[Math.floor(sorted.length * 0.1)];
  const loudest = sorted[Math.floor(sorted.length * 0.95)];
  const threshold = Math.min(Math.max(floor + 8, loudest - 35), loudest - 18);
  const quiet = new Uint8Array(logE.length);
  const sound = [];
  for (let f = 0; f < logE.length; f++) {
    if (logE[f] < threshold) quiet[f] = 1;
    else sound.push(logE[f]);
  }
  const pauses = [];
  for (let f = 0; f < logE.length; ) {
    if (!quiet[f]) {
      f++;
      continue;
    }
    let end = f;
    while (end < logE.length && quiet[end]) end++;
    if (f > 0 && end < logE.length && end - f >= PAUSE_FRAMES) pauses.push({ start: f, end });
    f = end;
  }
  return { quiet, pauses, medianDb: median(sound), loudest };
}

/**
 * The pitch of each frame, in semitones from the take's own median: the first strong peak of the
 * normalised autocorrelation, which takes the shortest period (the highest note) that is nearly as
 * strong as the best, so an octave error is rare; then jumps of an octave from the median are
 * folded back and a short median filter smooths the rest. NaN where the voice is not voiced.
 */
function pitchTrack(x, frames, logE, loudest) {
  const squares = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) squares[i + 1] = squares[i] + x[i] * x[i];
  const f0 = new Float32Array(frames).fill(NaN);
  const r = new Float64Array(MAX_LAG + 2);
  for (let f = 0; f < frames; f++) {
    // The window is centred on the frame's own 25 ms window.
    const s = f * HOP + WINDOW / 2 - PITCH_WINDOW / 2;
    if (s < 0 || s + PITCH_WINDOW + MAX_LAG >= x.length || logE[f] < loudest - 40) continue;
    const e0 = squares[s + PITCH_WINDOW] - squares[s];
    let best = 0;
    for (let lag = MIN_LAG - 1; lag <= MAX_LAG + 1; lag++) {
      let sum = 0;
      for (let i = 0; i < PITCH_WINDOW; i++) sum += x[s + i] * x[s + i + lag];
      const e1 = squares[s + lag + PITCH_WINDOW] - squares[s + lag];
      r[lag] = sum / Math.sqrt(e0 * e1 + 1e-12);
      if (lag >= MIN_LAG && lag <= MAX_LAG && r[lag] > best) best = r[lag];
    }
    if (best < 0.45) continue;
    for (let lag = MIN_LAG; lag <= MAX_LAG; lag++) {
      if (r[lag] >= 0.9 * best && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1]) {
        const d = r[lag - 1] - 2 * r[lag] + r[lag + 1];
        const shift = d < 0 ? (0.5 * (r[lag - 1] - r[lag + 1])) / d : 0;
        f0[f] = ANALYSIS_RATE / (lag + shift);
        break;
      }
    }
  }
  const voiced = Array.from(f0).filter((v) => !Number.isNaN(v));
  const centre = median(voiced);
  const raw = new Float32Array(frames).fill(NaN);
  if (voiced.length === 0) return raw;
  for (let f = 0; f < frames; f++) {
    if (Number.isNaN(f0[f])) continue;
    let hz = f0[f];
    if (hz > centre * 1.8) hz /= 2;
    else if (hz < centre / 1.8) hz *= 2;
    raw[f] = 12 * Math.log2(hz / centre);
  }
  // A frame far from the voiced frames around it is an octave slip of the tracker, as a real
  // voice does not jump 7 semitones in 50 ms: fold it by an octave when that lands it among them,
  // and drop it when it does not.
  const clean = Float32Array.from(raw);
  for (let f = 0; f < frames; f++) {
    if (Number.isNaN(raw[f])) continue;
    const around = [];
    for (let k = Math.max(0, f - 6); k <= Math.min(frames - 1, f + 6); k++) if (k !== f && !Number.isNaN(raw[k])) around.push(raw[k]);
    if (around.length < 3) continue;
    const m = median(around);
    if (Math.abs(raw[f] - m) <= 7) continue;
    if (Math.abs(raw[f] - 12 - m) < 3.5) clean[f] = raw[f] - 12;
    else if (Math.abs(raw[f] + 12 - m) < 3.5) clean[f] = raw[f] + 12;
    else clean[f] = NaN;
  }
  // A voiced stretch under 50 ms is no vowel: a buzz in a consonant, or the tracker locking on noise.
  for (let f = 0; f < frames; ) {
    if (Number.isNaN(clean[f])) {
      f++;
      continue;
    }
    // The stretch goes on over gaps of up to two frames.
    let end = f;
    let count = 1;
    let gap = 0;
    for (let k = f + 1; k < frames && gap < 3; k++) {
      if (Number.isNaN(clean[k])) gap++;
      else {
        end = k;
        count++;
        gap = 0;
      }
    }
    if (count < 5) for (let k = f; k <= end; k++) clean[k] = NaN;
    f = end + 1;
  }
  const st = new Float32Array(frames).fill(NaN);
  for (let f = 0; f < frames; f++) {
    if (Number.isNaN(clean[f])) continue;
    const near = [];
    for (let k = Math.max(0, f - 2); k <= Math.min(frames - 1, f + 2); k++) if (!Number.isNaN(clean[k])) near.push(clean[k]);
    st[f] = median(near);
  }
  return st;
}

// ------------------------------------------------------------------------------------------------
// Lining the two takes up

/** The features a warp compares: each cepstrum number and the loudness, centred and scaled per take. */
function warpFeatures(take) {
  const dim = CEPS + 1;
  const out = new Float32Array(take.frames * dim);
  const use = [];
  for (let f = 0; f < take.frames; f++) if (!take.quiet[f]) use.push(f);
  if (use.length < 5) for (let f = 0; f < take.frames; f++) use.push(f);
  for (let d = 0; d < dim; d++) {
    const value = (f) => (d < CEPS ? take.cep[f * CEPS + d] : take.logE[f]);
    const m = mean(use.map(value));
    const s = Math.max(1e-3, spreadOf(use.map(value)));
    for (let f = 0; f < take.frames; f++) out[f * dim + d] = (value(f) - m) / s;
  }
  return { data: out, dim };
}

/**
 * Dynamic time warping of take b onto take a. Returns, for each frame of a, the first and last
 * frame of b it is lined up with. Frames may be matched one to one, one to several or several to
 * one; a small cost on every step that is not one to one keeps the path from wandering.
 */
export function warp(a, b) {
  const fa = warpFeatures(a);
  const fb = warpFeatures(b);
  const dim = fa.dim;
  const n = a.frames;
  const m = b.frames;
  const band = Math.max(60, Math.round(0.35 * Math.max(n, m)));
  const INF = 1e30;
  const step = new Uint8Array(n * m);
  let prev = new Float32Array(m).fill(INF);
  let cur = new Float32Array(m);
  for (let i = 0; i < n; i++) {
    cur.fill(INF);
    const centre = n > 1 ? (i * (m - 1)) / (n - 1) : 0;
    const lo = Math.max(0, Math.ceil(centre - band));
    const hi = Math.min(m - 1, Math.floor(centre + band));
    for (let j = lo; j <= hi; j++) {
      let sum = 0;
      for (let d = 0; d < dim; d++) {
        const diff = fa.data[i * dim + d] - fb.data[j * dim + d];
        sum += diff * diff;
      }
      let cost = Math.sqrt(sum / dim);
      // Silence has no spectral shape worth comparing: a pause matches a pause, and a pause against
      // a sound is a clear mismatch, so a pause one take makes and the other does not lands between words.
      if (a.quiet[i] && b.quiet[j]) cost = 0.3;
      else if (a.quiet[i] !== b.quiet[j]) cost = Math.max(cost, 2.5);
      if (i === 0 && j === 0) {
        cur[0] = cost;
        continue;
      }
      let best = INF;
      let how = 0;
      if (i > 0 && j > 0 && prev[j - 1] + 2 * cost < best) {
        best = prev[j - 1] + 2 * cost;
        how = 0;
      }
      if (i > 0 && prev[j] + cost + 0.3 < best) {
        best = prev[j] + cost + 0.3;
        how = 1;
      }
      if (j > 0 && cur[j - 1] + cost + 0.3 < best) {
        best = cur[j - 1] + cost + 0.3;
        how = 2;
      }
      cur[j] = best;
      step[i * m + j] = how;
    }
    [prev, cur] = [cur, prev];
  }
  const first = new Int32Array(n).fill(m);
  const last = new Int32Array(n).fill(-1);
  let i = n - 1;
  let j = m - 1;
  for (;;) {
    first[i] = Math.min(first[i], j);
    last[i] = Math.max(last[i], j);
    if (i === 0 && j === 0) break;
    const how = i === 0 ? 2 : j === 0 ? 1 : step[i * m + j];
    if (how === 0) {
      i--;
      j--;
    } else if (how === 1) i--;
    else j--;
  }
  return { first, last };
}

// ------------------------------------------------------------------------------------------------
// The words on the AI take

const VOWELS = /[aeiouyаеєиіїоуюяё]+/gi;

/** The words of a line with how long each is expected to take, from its syllables and letters. */
export function wordsOf(text) {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((raw, index, all) => {
      const letters = raw.replace(/[^\p{L}\p{N}]/gu, "");
      const digits = (letters.match(/\p{N}/gu) ?? []).length;
      const syllables = Math.max(1, (letters.match(VOWELS) ?? []).length + digits * 1.2);
      return {
        text: raw,
        weight: 0.6 + syllables + 0.08 * letters.length,
        // A comma, a colon or a full stop after the word: the voice usually pauses there.
        phraseEnd: index < all.length - 1 && /[,;:.!?…)]["')\]]*$/.test(raw),
      };
    });
}

/**
 * Where each word sits in the AI take, as frames [from, to). The words are shared out over the
 * time the AI is speaking (its pauses left out) by their expected length; each pause the AI
 * makes is tied to the nearest place in the text where punctuation says to pause, so a long
 * phrase after a pause does not bend the words before it.
 */
export function placeWords(text, frames, pauses) {
  const words = wordsOf(text);
  if (words.length === 0) return [];
  const cumulative = [];
  let total = 0;
  for (const w of words) cumulative.push((total += w.weight));
  const pauseFrames = pauses.reduce((sum, p) => sum + (p.end - p.start), 0);
  const voiced = Math.max(1, frames - pauseFrames);
  // Each pause as its place on the axis of speaking time.
  let before = 0;
  const places = pauses.map((p) => {
    const at = p.start - before;
    before += p.end - p.start;
    return { at, length: p.end - p.start };
  });
  const anchors = [{ text: 0, speech: 0 }];
  let next = 0;
  for (const place of places) {
    const g = place.at / voiced;
    let best = -1;
    let gap = 0.14;
    for (let w = next; w < words.length - 1; w++) {
      if (!words[w].phraseEnd) continue;
      const d = Math.abs(cumulative[w] / total - g);
      if (d < gap) {
        best = w;
        gap = d;
      }
    }
    if (best >= 0) {
      anchors.push({ text: cumulative[best] / total, speech: g });
      next = best + 1;
    }
  }
  anchors.push({ text: 1, speech: 1 });
  const toSpeech = (t) => {
    for (let k = 1; k < anchors.length; k++) {
      if (t <= anchors[k].text || k === anchors.length - 1) {
        const a = anchors[k - 1];
        const b = anchors[k];
        return b.text > a.text ? a.speech + ((t - a.text) / (b.text - a.text)) * (b.speech - a.speech) : b.speech;
      }
    }
    return 1;
  };
  // Speaking time back to real frames: every pause that lies before the point is added in.
  const toFrame = (speech, start) => {
    const at = speech * voiced;
    let frame = at;
    for (const place of places) if (start ? place.at <= at + 1e-6 : place.at < at - 1e-6) frame += place.length;
    return Math.round(frame);
  };
  return words.map((w, k) => {
    const from = toFrame(toSpeech(k ? cumulative[k - 1] / total : 0), true);
    const to = toFrame(toSpeech(cumulative[k] / total), false);
    return { text: w.text, from: Math.min(from, frames - 1), to: Math.min(frames, Math.max(from + 1, to)) };
  });
}

// ------------------------------------------------------------------------------------------------
// The comparison

/** The voiced pitch values of frames [from, to) as { t (seconds), v }. */
function pitchIn(take, from, to) {
  const out = [];
  for (let f = Math.max(0, from); f < Math.min(take.frames, to); f++) if (!Number.isNaN(take.st[f])) out.push({ t: f * HOP_SECONDS, v: take.st[f] });
  return out;
}

/** The slope of a straight line through points { t, v }, per second. */
function slopeOf(points) {
  const mt = mean(points.map((p) => p.t));
  const mv = mean(points.map((p) => p.v));
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.t - mt) * (p.v - mv);
    den += (p.t - mt) ** 2;
  }
  return den > 0 ? num / den : 0;
}

/** The loudness of the sounding frames in [from, to), in dB from the take's own median. */
function levelIn(take, from, to) {
  const values = [];
  for (let f = Math.max(0, from); f < Math.min(take.frames, to); f++) if (!take.quiet[f]) values.push(take.logE[f]);
  return values.length >= 3 ? mean(values) - take.medianDb : NaN;
}

/**
 * The comparison of your take with the AI take of the same text: `ai` and `you` are
 * { samples, sampleRate } (one channel each), `text` is the line. null when either take has too
 * little speech.
 *
 * Returns { ai, you, hop, warp, words, pauses, pace, pitch, curves }:
 *   words   [{ text, from, to, youFrom, youTo, flag }]: the frames the word has in each take,
 *           and flag, the word's one clear difference or null: { kind, size }. kind is slow
 *           (you take longer), fast (you rush), high or low (the AI's pitch is higher or lower
 *           than yours, each against its own voice), rise or fall (the AI's voice rises or falls
 *           where yours does not), loud or soft (the AI leans on the word more or less).
 *   pauses  { ai, you, missing, extra }: the AI's pauses and yours as { start, end } frames of each
 *           take; missing are the AI's you did not make, extra are yours it did not make, each
 *           with `word`, the index of the word it comes after.
 *   pace    { ratio, speaking, kind: same, slower or faster, percent }: ratio is your whole line against
 *           the AI's, speaking the same without the pauses of each
 *   pitch   { correlation, range, kind: close, flatter, livelier or different } or null
 *   curves  { ai, you }: the pitch of each AI frame and of the frame of yours lined up with it,
 *           for drawing; NaN where there is none.
 */
export function compareTakes(ai, you, text) {
  const a = analyse(ai.samples, ai.sampleRate);
  const b = analyse(you.samples, you.sampleRate);
  if (!a || !b) return null;
  const path = warp(a, b);
  const placed = placeWords(text, a.frames, a.pauses);
  const spreadA = Math.max(MIN_SPREAD, spreadOf(Array.from(a.st).filter((v) => !Number.isNaN(v))));
  const spreadB = Math.max(MIN_SPREAD, spreadOf(Array.from(b.st).filter((v) => !Number.isNaN(v))));
  const ratio = b.frames / a.frames;
  // Pace of a word is judged on the speaking time: a pause that only you make is reported as a
  // pause, and must not also make the word before it long.
  const inPause = (take) => {
    const sums = new Int32Array(take.frames + 1);
    const flags = new Uint8Array(take.frames);
    for (const p of take.pauses) flags.fill(1, p.start, p.end);
    for (let f = 0; f < take.frames; f++) sums[f + 1] = sums[f] + flags[f];
    return sums;
  };
  const pausedA = inPause(a);
  const pausedB = inPause(b);
  const speaking = (b.frames - pausedB[b.frames]) / Math.max(1, a.frames - pausedA[a.frames]);

  const words = placed.map((w) => {
    const youFrom = path.first[w.from];
    const youTo = Math.max(youFrom + 1, path.last[w.to - 1] + 1);
    const aiFrames = w.to - w.from - (pausedA[w.to] - pausedA[w.from]);
    const youFrames = youTo - youFrom - (pausedB[Math.min(b.frames, youTo)] - pausedB[youFrom]);
    return { text: w.text, from: w.from, to: w.to, youFrom, youTo, flag: flagOf(a, b, w, youFrom, youTo, { aiFrames, youFrames, speaking }, spreadA, spreadB) };
  });
  // Only the clearest differences stay, so a line that is mostly alike shows only what matters.
  const flagged = words.filter((w) => w.flag);
  const keep = Math.max(2, Math.ceil(words.length * 0.35));
  if (flagged.length > keep) {
    const cut = flagged.map((w) => w.flag.size).sort((x, y) => y - x)[keep - 1];
    for (const w of flagged) if (w.flag.size < cut) w.flag = null;
  }

  // Pauses: each of the AI's, is there one of yours where it lines up?
  // The word a pause comes after: the one whose end is nearest to the pause's place in the AI take.
  const wordAt = (frame) => {
    let best = 0;
    for (let k = 1; k < placed.length; k++) if (Math.abs(placed[k].to - frame) < Math.abs(placed[best].to - frame)) best = k;
    return best;
  };
  const missing = [];
  for (const p of a.pauses) {
    const from = path.first[p.start] - 8;
    const to = path.last[p.end - 1] + 8;
    if (!b.pauses.some((q) => q.start < to && q.end > from)) missing.push({ ...p, word: wordAt(p.start) });
  }
  // The AI frame each frame of yours is lined up with, for yours that the AI does not make.
  const back = new Int32Array(b.frames).fill(-1);
  for (let i = 0; i < a.frames; i++) for (let j = path.first[i]; j <= path.last[i]; j++) if (back[j] < 0) back[j] = i;
  const extra = [];
  for (const q of b.pauses) {
    const mid = Math.min(b.frames - 1, (q.start + q.end) >> 1);
    const at = back[mid] < 0 ? 0 : back[mid];
    if (!a.pauses.some((p) => p.start - 8 <= at && at <= p.end + 8)) extra.push({ ...q, word: wordAt(at) });
  }

  // Pitch: how alike are the two contours, and is yours as lively as the AI's?
  const curveYou = new Float32Array(a.frames).fill(NaN);
  const same = [];
  for (let i = 0; i < a.frames; i++) {
    const j = Math.round((path.first[i] + path.last[i]) / 2);
    curveYou[i] = b.st[j];
    if (!Number.isNaN(a.st[i]) && !Number.isNaN(b.st[j])) same.push([a.st[i], b.st[j]]);
  }
  let pitch = null;
  if (same.length >= 25) {
    const ma = mean(same.map((p) => p[0]));
    const mb = mean(same.map((p) => p[1]));
    let num = 0;
    let da = 0;
    let db = 0;
    for (const [x, y] of same) {
      num += (x - ma) * (y - mb);
      da += (x - ma) ** 2;
      db += (y - mb) ** 2;
    }
    const correlation = da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
    const range = spreadB / spreadA;
    const kind = range < 0.7 ? "flatter" : range > 1.45 ? "livelier" : correlation >= 0.45 ? "close" : "different";
    pitch = { correlation, range, kind };
  }
  const percent = Math.round(Math.abs(ratio - 1) * 100);
  const pace = { ratio, speaking, kind: Math.abs(ratio - 1) < 0.08 ? "same" : ratio > 1 ? "slower" : "faster", percent };
  return {
    ai: { offset: a.offset, frames: a.frames, seconds: a.seconds },
    you: { offset: b.offset, frames: b.frames, seconds: b.seconds },
    hop: HOP_SECONDS,
    warp: path,
    words,
    pauses: { ai: a.pauses, you: b.pauses, missing, extra },
    pace,
    pitch,
    curves: { ai: a.st, you: curveYou },
  };
}

/** The one clear difference of a word, or null. */
function flagOf(a, b, w, youFrom, youTo, { aiFrames, youFrames, speaking }, spreadA, spreadB) {
  const flags = [];
  // Pace: your word against the AI's, relative to how your whole line compares.
  if (aiFrames >= 8) {
    const relative = youFrames / aiFrames / speaking;
    const extra = youFrames - aiFrames * speaking;
    if (relative >= THRESHOLDS.slow && extra >= THRESHOLDS.paceFrames) flags.push({ kind: "slow", size: relative / THRESHOLDS.slow });
    else if (relative <= THRESHOLDS.fast && -extra >= THRESHOLDS.paceFrames) flags.push({ kind: "fast", size: THRESHOLDS.fast / Math.max(relative, 0.01) });
  }
  // Pitch: the word's level and movement, each against that voice's own spread.
  const pa = pitchIn(a, w.from, w.to);
  const pb = pitchIn(b, youFrom, youTo);
  if (pa.length >= 4 && pb.length >= 4) {
    const level = mean(pa.map((p) => p.v)) / spreadA - mean(pb.map((p) => p.v)) / spreadB;
    if (Math.abs(level) >= THRESHOLDS.level) flags.push({ kind: level > 0 ? "high" : "low", size: Math.abs(level) / THRESHOLDS.level });
    if (pa.length >= 12 && pb.length >= 12) {
      const across = (points, spread) => (slopeOf(points) * (points[points.length - 1].t - points[0].t)) / spread;
      const ma = across(pa, spreadA);
      const mb = across(pb, spreadB);
      const move = ma - mb;
      if (Math.abs(move) >= THRESHOLDS.move && Math.abs(ma) >= THRESHOLDS.move / 2) flags.push({ kind: move > 0 ? "rise" : "fall", size: Math.abs(move) / THRESHOLDS.move });
    }
  }
  // Stress: how far the word stands out from the rest of the line, in each take.
  const la = levelIn(a, w.from, w.to);
  const lb = levelIn(b, youFrom, youTo);
  if (!Number.isNaN(la) && !Number.isNaN(lb)) {
    const lean = la - lb;
    if (Math.abs(lean) >= THRESHOLDS.stress) flags.push({ kind: lean > 0 ? "loud" : "soft", size: Math.abs(lean) / THRESHOLDS.stress });
  }
  flags.sort((x, y) => y.size - x.size);
  return flags[0] ?? null;
}
