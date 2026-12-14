// Subtitles from a video's narration. One cue per sentence: a line of several sentences shares its
// time among them by their length. The same cues make the WebVTT file next to each render, which a
// player shows with its CC button, and the subtitles drawn on the video when it asks for them.

import type { Line, Timing } from "./types.ts";

/** One subtitle: a sentence and when it shows, in seconds. */
export interface Cue {
  start: number;
  end: number;
  text: string;
}

/**
 * The cues of a video: [{ start, end, text }] in seconds. A line is [scene, id, text] or
 * [scene, id, text, shown]: `shown` is the text for the eye when the voice needs another spelling
 * ("1.6 seconds" for "one point six seconds").
 */
export function subtitleCues(lines: Line[], timing: Timing): Cue[] {
  const cues: Cue[] = [];
  for (const [, id, text, shown] of lines) {
    const line = timing.line[id];
    if (!line) continue;
    // A sentence ends at ". ", "? " or "! ", so a number such as 1.58 stays in one piece.
    const sentences = (shown ?? text).trim().split(/(?<=[.?!])\s+/).filter(Boolean);
    const total = sentences.reduce((sum, sentence) => sum + sentence.length, 0);
    let at = line.start;
    for (const sentence of sentences) {
      const span = (line.dur * sentence.length) / total;
      cues.push({ start: round(at), end: round(at + span), text: sentence });
      at += span;
    }
  }
  return cues;
}

/** The cues as a WebVTT file. The text is escaped, so "<reference>" shows as written, not as a cue tag. */
export function webVtt(cues: Cue[]): string {
  const plain = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const stamp = (seconds: number): string => {
    const ms = Math.round(seconds * 1000);
    const pad = (value: number, size = 2): string => String(value).padStart(size, "0");
    return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
  };
  return `WEBVTT\n\n${cues.map((cue, i) => `${i + 1}\n${stamp(cue.start)} --> ${stamp(cue.end)}\n${plain(cue.text)}\n`).join("\n")}`;
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}
