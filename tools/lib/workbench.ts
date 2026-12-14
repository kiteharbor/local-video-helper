// The look of the tool's own pages, the video page and the recording page: Workbench UI, the look
// that Kite Harbor's internal tools share. scripts/update-workbench-ui.ts copies the kit's built
// files into tools/ui/workbench-ui/, and both page servers serve tools/ui/ under /ui/. The pages are
// plain HTML with ES modules, with nothing to build. The interactive page's player takes only the
// kit's tokens (scopedTokens), inside the exported file.

import { existsSync, readFileSync, statSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { ICONS } from "../ui/workbench-ui/js/icons.js";
import { THEME_BOOT_SCRIPT } from "../ui/workbench-ui/js/theme.js";
import { ROOT } from "./env.ts";

export { ICONS };

/** The tool's own look: its mark (logo.png, the Kite Harbor Games emblem) and the copy of the kit (workbench-ui/). */
export const UI_DIR = join(ROOT, "tools", "ui");
export const WORKBENCH_DIR = join(UI_DIR, "workbench-ui");

const TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

/**
 * Answers a request for a file of the tool's look, under /ui/: the mark, the kit's stylesheet and
 * its modules. Returns false when the path is not under /ui/, so the server goes on with its own
 * routes. No path leaves tools/ui/, and only stylesheets, scripts and pictures are sent.
 */
export function sendUiFile(pathname: string, res: ServerResponse): boolean {
  if (!pathname.startsWith("/ui/")) return false;
  const file = resolve(UI_DIR, ...decodeURIComponent(pathname.slice("/ui/".length)).split("/").filter(Boolean));
  const type = TYPES[extname(file).toLowerCase()];
  if (!type || !file.startsWith(UI_DIR + sep) || !existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404, { "content-type": "text/plain", "cache-control": "no-store" });
    res.end("not found");
    return true;
  }
  // no-cache: the browser asks each time, so a page shows the kit that an update brought at once.
  res.writeHead(200, { "content-type": type, "cache-control": "no-cache" });
  res.end(readFileSync(file));
  return true;
}

/**
 * The head of a page: the mark as its icon, the theme set before the first paint (so a dark page
 * never flashes white), and the kit's stylesheet. The title is text, escaped by the caller.
 */
export const pageHead = (title: string): string => `
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <link rel="icon" href="/ui/logo.png" />
    <script>${THEME_BOOT_SCRIPT}</script>
    <link rel="stylesheet" href="/ui/workbench-ui/workbench.css" />`;

/** The mark in the head: a link of its own to the page's start; the picture in it is decorative. */
export const mark = (label: string): string =>
  `<a class="wb-head__mark" href="/" aria-label="${label}"><img src="/ui/logo.png" alt="" width="40" height="40" /></a>`;

/**
 * The kit's theme toggle, in the page's language. It shows the theme in use and keeps the choice
 * under "wb.theme", which the kit's theme.js wires (wireThemeToggles).
 */
export const themeToggle = (words: { label: string; light: string; dark: string }): string => `<button type="button" class="wb-theme" data-wb-theme-toggle role="switch" aria-checked="false" aria-label="${words.label}">
            <span class="wb-theme__label wb-theme__label--light">${words.light}</span>
            <span class="wb-theme__label wb-theme__label--dark">${words.dark}</span>
            <span class="wb-theme__knob"><span class="wb-theme__sun">${ICONS.sun}</span><span class="wb-theme__moon">${ICONS.moon}</span></span>
          </button>`;

const icon = (body: string): string =>
  `<svg class="wb-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

/** The tool's own icons, drawn as the kit draws its icons: 24x24, a stroke in currentColor. */
export const TOOL_ICONS = {
  folder: icon('<path d="M3 7.5a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  slides: icon('<path d="M3 4.5h18M4.5 4.5v10a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-10"/><path d="M12 15.5v3M8.5 21l3.5-2.5 3.5 2.5"/>'),
  mic: icon('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
  video: icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.5v5l4.5-2.5z"/>'),
};

/**
 * The kit's tokens on one element instead of the page's root. The player of an exported page
 * takes its colours, sizes and font from them, while the video around it keeps its own.
 */
export function scopedTokens(selector: string): string {
  return readFileSync(join(WORKBENCH_DIR, "tokens.css"), "utf8").replace(/:root\b/g, selector);
}
