// Small FFmpeg jobs: clean up a recording, measure a WAV, join clips into one listening file.

import { readFileSync, rmSync } from "node:fs";
import { ffmpeg, run } from "./env.ts";

/** Length of a PCM WAV file in seconds, read from its header. */
export function wavSeconds(file: string): number {
  const buf = readFileSync(file);
  let byteRate = 0;
  for (let pos = 12; pos + 8 <= buf.length; ) {
    const id = buf.toString("ascii", pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    if (id === "fmt ") byteRate = buf.readUInt32LE(pos + 16);
    if (id === "data") return size / byteRate;
    pos += 8 + size + (size % 2);
  }
  throw new Error(`${file}: no audio data found`);
}

// Trim silence at both ends (keep 0.15 s), cut rumble, soften sharp "s" and "sh" sounds, and bring
// the level to a common loudness. The de-esser only works while a hiss is loud, so the rest of the
// voice is untouched. Its strength (i) was chosen by ear on real recorded takes, 2026-12-14: 0.3
// gentle, 0.45 medium, 0.6 strong; on the hissiest of them 0.45 takes the hiss peaks from -4 to -13.5 dBFS.
const TRIM = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15";
const DEESS = "deesser=i=0.45:m=0.5:f=0.5";
export const CLEAN = `highpass=f=80,${DEESS},${TRIM},areverse,${TRIM},areverse,loudnorm=I=-18:TP=-2:LRA=11`;

/**
 * Turns any recording (webm, m4a, mp3, wav, ogg) into a clean mono PCM WAV. Returns its length in
 * seconds. maxSeconds cuts long voice samples.
 */
export function cleanRecording(input: string, output: string, { sampleRate = 44100, maxSeconds }: { sampleRate?: number; maxSeconds?: number } = {}): number {
  const args = ["-y", "-v", "error", "-i", input, "-af", CLEAN, "-ac", "1", "-ar", String(sampleRate)];
  if (maxSeconds) args.push("-t", String(maxSeconds));
  args.push("-c:a", "pcm_s16le", output);
  const r = run(ffmpeg(), args);
  if (r.status !== 0) throw new Error(`FFmpeg could not read ${input}:\n${r.stderr.trim().split("\n").slice(-4).join("\n")}`);
  return wavSeconds(output);
}

/**
 * How much of a take's start the clean-up cuts away, in seconds. A camera take's picture has to
 * start where its cleaned voice does, so this is measured with the clean-up's own filters: the
 * length of the take, less its length once the silence at its start is trimmed.
 */
export function trimmedLead(input: string, scratch: string): number {
  const length = (filters: string, output: string): number => {
    const r = run(ffmpeg(), ["-y", "-v", "error", "-i", input, "-vn", "-af", filters, "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le", output]);
    if (r.status !== 0) throw new Error(`FFmpeg could not read ${input}:\n${r.stderr.trim().split("\n").slice(-4).join("\n")}`);
    const seconds = wavSeconds(output);
    rmSync(output, { force: true });
    return seconds;
  };
  const whole = length("highpass=f=80", `${scratch}-whole.wav`);
  const trimmed = length(`highpass=f=80,${DEESS},${TRIM}`, `${scratch}-trimmed.wav`);
  return Math.max(0, Math.round((whole - trimmed) * 1000) / 1000);
}

/** Saves one frame of a video as a JPEG, for a player's poster. */
export function posterFrame(video: string, output: string, atSeconds: number): boolean {
  const r = run(ffmpeg(), ["-y", "-v", "error", "-ss", String(atSeconds), "-i", video, "-frames:v", "1", "-vf", "scale=960:-2", "-q:v", "4", output]);
  return r.status === 0;
}

/** Joins clips into one MP3 with a short pause after each, so one file holds a whole audition. */
export function joinClips(inputs: string[], output: string, gapSeconds = 0.8): void {
  const filters = inputs.map((_, i) => `[${i}:a]aresample=24000,aformat=channel_layouts=mono,apad=pad_dur=${gapSeconds}[a${i}]`);
  const joined = `${inputs.map((_, i) => `[a${i}]`).join("")}concat=n=${inputs.length}:v=0:a=1[out]`;
  const args = ["-y", "-v", "error", ...inputs.flatMap((f) => ["-i", f]), "-filter_complex", [...filters, joined].join(";"), "-map", "[out]", "-c:a", "libmp3lame", "-q:a", "4", output];
  const r = run(ffmpeg(), args);
  if (r.status !== 0) throw new Error(`FFmpeg could not join the clips:\n${r.stderr.trim().split("\n").slice(-4).join("\n")}`);
}
