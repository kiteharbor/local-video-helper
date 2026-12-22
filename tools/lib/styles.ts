// Visual styles: the list people choose from, and which style a build gets.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./env.ts";
import { readPrefs } from "./voice.ts";
import type { Config, VideoData } from "./types.ts";

/** A style people choose from: what it looks like and what it suits. */
export interface Style {
  id: string;
  name: string;
  looks: string;
  for: string;
}

export const STYLES: Style[] = [
  {
    id: "business",
    name: "Business",
    looks: "calm and precise: dark graphite, one blue accent, soft blurred cuts between scenes",
    for: "reports, metrics, decisions",
  },
  {
    id: "modern",
    name: "Modern",
    looks: "light and clean: paper background, words rise into place, scenes slide on, chapter numbers",
    for: "explainers, how-to videos, documentation",
  },
  {
    id: "lively",
    name: "Lively",
    looks: "bold and energetic: night background, warm vivid colours, big kinetic type, zoom cuts",
    for: "onboarding, announcements, keeping attention",
  },
];

export function checkStyle(id: string): string {
  if (!STYLES.some((s) => s.id === id) || !existsSync(join(ROOT, "shared", "styles", `${id}.css`))) {
    throw new Error(`Unknown style "${id}". Styles: ${STYLES.map((s) => s.id).join(", ")}`);
  }
  return id;
}

/** Later layers win: the team default (config.json), this user's choice, the video, then --style. */
export function resolveStyle({ config, data, flag }: { config: Config; data: VideoData | null; flag?: string }): { style: string; from: string } {
  const layers: Array<{ from: string; id: string | undefined }> = [
    { from: "team default (config.json)", id: config.style },
    { from: "your choice (use-style)", id: readPrefs().style },
    { from: "this video (data.json)", id: data?.style },
    { from: "--style", id: flag },
  ].filter((l) => l.id);
  const top = layers[layers.length - 1] ?? { from: "built-in default", id: "business" };
  return { style: checkStyle(top.id as string), from: top.from };
}
