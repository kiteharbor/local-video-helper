// Pronunciation: words that the voice must say in another way than they are written, such as
// "GDScript" as "G D Script". A team list in config.json and a list per video in data.json, both
// as "pronounce": { "GDScript": "G D Script" }; the video's list wins. The narration keeps the written
// form for the subtitles, the slides' notes and the interactive page: only the voice gets the
// spoken form.

import { words } from "./speech.ts";
import type { Config, Line, VideoData } from "./types.ts";

/** The words to say in another way for one video: the team's list, then the video's own. */
export function pronunciations(config: Config | null, data: VideoData | null): Record<string, string> {
  const merged: Record<string, unknown> = { ...(config?.pronounce ?? {}), ...(data?.pronounce ?? {}) };
  for (const [written, spoken] of Object.entries(merged)) {
    if (!written.trim() || typeof spoken !== "string" || !spoken.trim()) {
      throw new Error(`"pronounce" needs words on both sides, like "GDScript": "G D Script". Check "${written}".`);
    }
    if (/[\u2013\u2014]/.test(spoken)) throw new Error(`"pronounce" has a long dash in "${written}". Use a hyphen or a space.`);
  }
  return merged as Record<string, string>;
}

/**
 * The text as the voice must say it. A written form counts only as a whole word: "GDScript's" and
 * "JWT-based" change, "GDScriptLint" does not. The longest form wins, so "SQLite" goes before "SQL".
 */
export function spokenText(text: string, dictionary: Record<string, string>): string {
  const forms = Object.keys(dictionary).sort((a, b) => b.length - a.length);
  if (!forms.length) return text;
  const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${forms.map(escape).join("|")})(?![\\p{L}\\p{N}_])`, "gu");
  return text.replace(pattern, (form) => dictionary[form]);
}

// 4 or more digits that are not part of a decimal or a grouped number (1.25, 10,000).
const ID_NUMBER = /(?<![\d.,])\d{4,}(?![\d.,]?\d)/g;

/**
 * Warnings for numbers that the voice reads as one big number. An ID (a log event, a PR or a
 * ticket) must be read digit by digit, or nobody can search for it; a year or an amount can stay.
 */
export function numberWarnings(lines: Line[], spoken: string[]): string[] {
  const warnings: string[] = [];
  lines.forEach(([, id], i) => {
    for (const number of new Set(spoken[i].match(ID_NUMBER) ?? [])) {
      const big = Number(number) < 1_000_000 ? `"${words(Number(number))}"` : "one big number";
      warnings.push(
        `Line ${id}: the voice reads ${number} as ${big}. If it is an ID (a log event, a PR or a ticket number), ` +
          `write it digit by digit with digits("${number}") in narration.mjs, or add it to "pronounce". A year or an amount can stay.`,
      );
    }
  });
  return warnings;
}
