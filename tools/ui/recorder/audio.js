// A take, prepared in the browser before it is saved: mono, the DC offset out, the silence at both
// ends trimmed, faded at the cuts, the loudness evened out, written as a 16-bit PCM WAV. Also the
// peaks of a waveform. Adapted from the editor of Kite Harbor's godot-content-kit
// (https://github.com/kiteharbor/godot-content-kit, MIT licence), where it prepares the voice takes
// of the games. Pure functions on Float32Array samples with no DOM,
// so tools/lib/recorder-audio.test.ts runs them on made-up signals.

/** Loudness the spoken part is brought to, in dB (an RMS approximation of LUFS). */
export const TARGET_LOUDNESS = -16;
/** The highest sample after levelling, in dBFS. */
export const PEAK_LIMIT = -1;
/** A take whose spoken part is quieter than this before levelling gets a "too quiet" hint. */
export const QUIET_BELOW = -38;
/** A take with no 10 ms frame louder than this is silence. */
export const SILENCE_BELOW = -60;

/** Linear amplitude to dB (floor at -240 dB, so silence stays a number). */
export const toDb = (x) => 20 * Math.log10(Math.max(x, 1e-12));
/** dB to linear amplitude. */
export const fromDb = (db) => 10 ** (db / 20);
const powerDb = (p) => 10 * Math.log10(Math.max(p, 1e-24));

/** The average of the channels, as one channel. */
export function mixToMono(channels) {
  if (channels.length === 0) return new Float32Array(0);
  const n = Math.min(...channels.map((c) => c.length));
  const out = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) out[i] += ch[i];
  if (channels.length > 1) for (let i = 0; i < n; i++) out[i] /= channels.length;
  return out;
}

/** The samples with their mean (a DC offset some microphones add) taken out. */
export function removeDc(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i];
  const mean = samples.length ? sum / samples.length : 0;
  return samples.map((x) => x - mean);
}

/** The largest absolute sample. */
export function peakOf(samples) {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  return peak;
}

/** RMS level of each frame of `size` samples, in dB. */
function frameLevels(samples, size) {
  const count = Math.ceil(samples.length / size);
  const out = new Float64Array(count);
  for (let f = 0; f < count; f++) {
    const end = Math.min(samples.length, (f + 1) * size);
    let sum = 0;
    for (let i = f * size; i < end; i++) sum += samples[i] * samples[i];
    out[f] = powerDb(sum / Math.max(1, end - f * size));
  }
  return out;
}

/**
 * Where the speech is: from the first to the last stretch of sound, with a short pad on both
 * sides. Sound is a run of 10 ms frames above a threshold that adapts to the take: 10 dB over the
 * noise floor (the quietest tenth of the frames), but never more than 40 dB under the loudest
 * frame and always at least 15 dB under it. A run must last `minSound` seconds, so the click of a
 * key is not taken for speech. Returns sample indexes, end exclusive; equal when it is silence.
 */
export function findSpeech(samples, sampleRate, { pad = 0.15, minSound = 0.04 } = {}) {
  const size = Math.max(1, Math.round(sampleRate * 0.01));
  const levels = frameLevels(samples, size);
  if (levels.length === 0) return { start: 0, end: 0 };
  let loudest = -Infinity;
  for (const l of levels) loudest = Math.max(loudest, l);
  if (loudest < SILENCE_BELOW) return { start: 0, end: 0 };
  const sorted = Float64Array.from(levels).sort();
  const floor = sorted[Math.floor(sorted.length * 0.1)];
  const threshold = Math.min(Math.max(floor + 10, loudest - 40), loudest - 15);
  const run = Math.max(1, Math.round(minSound / 0.01));
  const loud = (f) => levels[f] > threshold;
  const scan = (from, step) => {
    let count = 0;
    for (let f = from; f >= 0 && f < levels.length; f += step) {
      count = loud(f) ? count + 1 : 0;
      if (count >= run) return f - step * (run - 1);
    }
    return -1;
  };
  const first = scan(0, 1);
  // Only clicks and other short sounds: nothing was said.
  if (first < 0) return { start: 0, end: 0 };
  const last = scan(levels.length - 1, -1);
  const padding = Math.round(pad * sampleRate);
  return { start: Math.max(0, first * size - padding), end: Math.min(samples.length, (last + 1) * size + padding) };
}

/**
 * Loudness of a take: an RMS approximation of integrated LUFS (ITU-R BS.1770 gating on 400 ms
 * blocks every 100 ms, absolute gate -70, relative gate -10 dB) without the K-weighting filter.
 * -Infinity for silence.
 */
export function loudness(samples, sampleRate) {
  const sums = new Float64Array(samples.length + 1);
  for (let i = 0; i < samples.length; i++) sums[i + 1] = sums[i] + samples[i] * samples[i];
  const block = Math.round(0.4 * sampleRate);
  const hop = Math.round(0.1 * sampleRate);
  const powers = [];
  if (samples.length <= block) {
    if (samples.length) powers.push(sums[samples.length] / samples.length);
  } else {
    for (let s = 0; s + block <= samples.length; s += hop) powers.push((sums[s + block] - sums[s]) / block);
  }
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const gated = powers.filter((p) => powerDb(p) > -70);
  if (gated.length === 0) return -Infinity;
  const relative = powerDb(mean(gated)) - 10;
  return powerDb(mean(gated.filter((p) => powerDb(p) > relative)));
}

/**
 * The take brought to `target` loudness, with the gain capped so the peak stays at or under
 * `peakLimit` dBFS and never raised by more than `maxGain` dB (that would mostly raise noise).
 */
export function normalize(samples, sampleRate, { target = TARGET_LOUDNESS, peakLimit = PEAK_LIMIT, maxGain = 30 } = {}) {
  const before = loudness(samples, sampleRate);
  const peak = peakOf(samples);
  if (!Number.isFinite(before) || peak === 0) return { samples: Float32Array.from(samples), gain: 0, before, after: before };
  const gain = Math.min(target - before, maxGain, peakLimit - toDb(peak));
  const k = fromDb(gain);
  return { samples: samples.map((x) => x * k), gain, before, after: before + gain };
}

/** A short linear fade at both ends, so a cut never clicks. Changes the samples in place. */
export function fadeEdges(samples, sampleRate, seconds = 0.01) {
  const n = Math.min(Math.round(seconds * sampleRate), Math.floor(samples.length / 2));
  for (let i = 0; i < n; i++) {
    const k = i / n;
    samples[i] *= k;
    samples[samples.length - 1 - i] *= k;
  }
  return samples;
}

/** Whether the take clipped: at least two runs of three or more samples at full scale. */
export function isClipped(samples) {
  let runs = 0;
  let run = 0;
  for (let i = 0; i < samples.length; i++) {
    run = Math.abs(samples[i]) >= 0.995 ? run + 1 : 0;
    if (run === 3) runs++;
  }
  return runs >= 2;
}

/** A mono 16-bit PCM WAV file; samples beyond [-1, 1] are clipped. */
export function encodeWav(samples, sampleRate) {
  const n = samples.length;
  const bytes = new Uint8Array(44 + n * 2);
  const v = new DataView(bytes.buffer);
  const ascii = (at, s) => {
    for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i);
  };
  ascii(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  ascii(36, "data");
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  return bytes;
}

/** The peak of each of `columns` equal slices, for drawing a waveform. */
export function waveform(samples, columns) {
  const out = new Float32Array(columns);
  if (samples.length === 0) return out;
  for (let c = 0; c < columns; c++) {
    const from = Math.floor((c * samples.length) / columns);
    const to = Math.max(from + 1, Math.floor(((c + 1) * samples.length) / columns));
    let peak = 0;
    for (let i = from; i < to && i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
    out[c] = Math.min(1, peak);
  }
  return out;
}

/**
 * The whole preparation of a take: mono, DC offset out, silence trimmed, faded at the cuts,
 * levelled. `channels` is the decoded audio at `sampleRate`, one array per channel. `silent`: no
 * speech in it, so there is nothing to save.
 */
export function prepareTake(channels, sampleRate) {
  const mono = removeDc(mixToMono(channels));
  const clipped = isClipped(mono);
  const { start, end } = findSpeech(mono, sampleRate);
  if (end <= start) {
    return { silent: true, samples: new Float32Array(0), sampleRate, duration: 0, trimmed: mono.length / sampleRate, before: -Infinity, after: -Infinity, quiet: false, clipped };
  }
  const level = normalize(fadeEdges(mono.slice(start, end), sampleRate), sampleRate);
  return {
    silent: false,
    samples: level.samples,
    sampleRate,
    duration: level.samples.length / sampleRate,
    trimmed: (mono.length - (end - start)) / sampleRate,
    before: level.before,
    after: level.after,
    quiet: level.before < QUIET_BELOW,
    clipped,
  };
}
