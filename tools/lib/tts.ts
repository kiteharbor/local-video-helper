// Text to speech. An engine turns narration lines into WAV files, one file per line.
// Voices are chosen with specs (see voice.ts): kokoro:<voice> uses Kokoro, clone:<name> uses
// Chatterbox with a reference recording. "recorded" and "silent" need no engine (see video.ts).
// To add an engine, add a function to ENGINES that takes ([{ text, out, seed }], voice, workDir).

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLI, HYPERFRAMES, ROOT, chatterboxPython, repoPath, run } from "./env.ts";
import type { Voice } from "./types.ts";

/** A line to speak: the text, the WAV file it goes to, and a seed from the text's hash. */
interface Item {
  text: string;
  out: string;
  seed: number;
}

type Engine = (items: Item[], voice: Voice, workDir: string) => void;

const ENGINES: Record<string, Engine> = {
  /** Kokoro-82M through `hyperframes tts`. Fast, clear, a bit synthetic. Voice: { name, speed }. */
  kokoro(items, voice) {
    for (const { text, out } of items) {
      const r = run(process.execPath, [HYPERFRAMES, "tts", text, "-v", voice.name as string, "-s", String(voice.speed ?? 1), "-o", out]);
      if (r.status !== 0) throw new Error(`Kokoro failed for "${text.slice(0, 60)}":\n${r.stderr || r.stdout}`);
    }
  },

  /**
   * Chatterbox (Resemble AI, MIT). With a reference recording it speaks in that voice. Runs in
   * .local/venvs/chatterbox, on an NVIDIA GPU or Apple silicon when there is one. Voice: { model:
   * "standard" | "turbo", reference: "voices/x.wav", exaggeration, cfg_weight, temperature }.
   */
  chatterbox(items, voice, workDir) {
    const py = chatterboxPython();
    if (!py) throw new Error(`The voice-clone engine is not installed. Run: ${CLI} doctor --fix --clone`);
    const turbo = voice.model === "turbo";
    const params = turbo
      ? { temperature: voice.temperature ?? 0.8 }
      : { exaggeration: voice.exaggeration ?? 0.5, cfg_weight: voice.cfg_weight ?? 0.5, temperature: voice.temperature ?? 0.8 };
    const reference = voice.reference ? repoPath(voice.reference) : null;
    if (reference && !existsSync(reference)) throw new Error(`Voice reference not found: ${reference}`);
    const job = join(workDir, "chatterbox-job.json");
    writeFileSync(job, JSON.stringify({ model: turbo ? "turbo" : "standard", reference, params, items }));
    const r = run(py, [join(ROOT, "tools", "tts", "chatterbox_batch.py"), job], { stdio: ["ignore", "inherit", "pipe"] });
    rmSync(job, { force: true });
    if (r.status !== 0) throw new Error(`Chatterbox failed:\n${r.stderr.split("\n").slice(-15).join("\n")}`);
  },
};

/**
 * Speaks every line that has no audio yet, and returns one WAV path per text. A file is reused
 * while the engine settings and the text stay the same, so only changed lines are spoken again.
 */
export function speakAll(texts: string[], voice: Voice, audioDir: string): string[] {
  const engine = ENGINES[voice.engine];
  if (!engine) throw new Error(`Unknown voice engine "${voice.engine}". Known: ${Object.keys(ENGINES).join(", ")}`);
  mkdirSync(audioDir, { recursive: true });
  // A new recording under the same voice name must not reuse clips spoken from the old one.
  const referenceFile = voice.reference && repoPath(voice.reference);
  const reference = referenceFile && existsSync(referenceFile) ? [statSync(referenceFile).size, statSync(referenceFile).mtimeMs] : null;
  const items = texts.map((text) => {
    const hash = createHash("sha1").update(JSON.stringify([voice, reference, text])).digest("hex");
    return { text, out: join(audioDir, `line-${hash.slice(0, 12)}.wav`), seed: parseInt(hash.slice(0, 8), 16) };
  });
  const missing = items.filter((i) => !existsSync(i.out));
  if (missing.length) engine(missing, voice, audioDir);
  return items.map((i) => i.out);
}
