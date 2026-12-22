// The interactive page: the built composition as ONE HTML file, with every style, font, image,
// script and the narration inlined, plus a small player (tools/player/). It opens offline in any
// browser, so it can be sent like the MP4. The slide export (export-pptx.ts) reads this file too.
// The player's controls wear Workbench UI's tokens, put on the player alone (workbench.ts).

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join, normalize, relative, sep } from "node:path";
import { ROOT } from "./env.ts";
import type { Line, Timing } from "./types.ts";
import { scopedTokens } from "./workbench.ts";

const TYPES: Record<string, string> = {
  ".css": "text/css",
  ".js": "text/javascript",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

/** A file under the build folder as a data URI, or null when the path leaves the folder or is missing. */
function dataUri(buildDir: string, fromDir: string, ref: string): string | null {
  const clean = ref.split(/[?#]/)[0];
  const file = normalize(join(fromDir, decodeURIComponent(clean)));
  if (!file.startsWith(buildDir + sep) || !existsSync(file)) return null;
  const type = TYPES[extname(file).toLowerCase()];
  if (!type) return null;
  return `data:${type};base64,${readFileSync(file).toString("base64")}`;
}

/** A stylesheet with every url() turned into a data URI, resolved from the stylesheet's folder. */
function inlineCss(buildDir: string, cssFile: string): string {
  const css = readFileSync(cssFile, "utf8");
  return css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (whole, _quote, ref) => {
    if (/^(data:|https?:|#)/.test(ref)) return whole;
    const uri = dataUri(buildDir, dirname(cssFile), ref);
    return uri ? `url("${uri}")` : whole;
  });
}

/** Text for an inline <script>: a "</script" inside it would end the element early. */
const scriptText = (js: string): string => js.replace(/<\/script/gi, "<\\/script");

/**
 * Writes the interactive page.
 *   buildDir   videos/<name>/.build, made by the build for this version
 *   timing     the build's timing ({ scene, line, total })
 *   lines      [scene, id, text, subtitle?] from the narration
 *   title      the video's title
 *   audioFile  the narration as one MP3 (cut from the rendered video)
 *   outFile    where the page goes
 */
export function exportHtml({ buildDir, timing, lines, title, audioFile, outFile }: { buildDir: string; timing: Timing; lines: Line[]; title: string; audioFile: string | null; outFile: string }): { outFile: string; bytes: number; missing: string[] } {
  let html = readFileSync(join(buildDir, "index.html"), "utf8");

  // The per-line narration clips give way to one track the player keeps in step.
  html = html.replace(/\s*<audio\b[^>]*\bid="vo-[^"]*"[^>]*>\s*<\/audio>/g, "");

  html = html.replace(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*\/?>/g, (whole, href) => {
    const file = normalize(join(buildDir, href));
    if (!file.startsWith(buildDir + sep) || !existsSync(file)) return whole;
    return `<style>\n${inlineCss(buildDir, file)}\n</style>`;
  });
  html = html.replace(/<script\b([^>]*)\bsrc="([^"]+)"([^>]*)>\s*<\/script>/g, (whole, _before, src) => {
    const file = normalize(join(buildDir, src));
    if (!file.startsWith(buildDir + sep) || !existsSync(file)) return whole;
    return `<script>\n${scriptText(readFileSync(file, "utf8"))}\n</script>`;
  });

  // Any other reference to a built asset (an <img>, a CSS url() in a <style>, a path in a script).
  html = html.replace(/(["'(])((?:\.\/)?(?:assets|audio)\/[^"')\s>]+)(?=["')])/g, (whole, open, ref) => {
    const uri = dataUri(buildDir, buildDir, ref);
    return uri ? open + uri : whole;
  });

  // The stage is scaled into any window by the player. The empty icon stops a request for
  // favicon.ico, which a file opened from a disk or a mail cannot answer.
  html = html.replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1" />\n    <link rel="icon" href="data:," />');

  const info = {
    title,
    total: timing.total,
    scenes: Object.entries(timing.scene).map(([id, s]) => ({ id, start: s.start, dur: s.dur })),
    lines: lines.map(([scene, id, text, shown]) => ({ id, scene, start: timing.line[id].start, dur: timing.line[id].dur, text: shown ?? text })),
  };
  const playerCss = [scopedTokens(".hfp"), readFileSync(join(ROOT, "tools", "player", "player.css"), "utf8")].join("\n");
  const playerJs = readFileSync(join(ROOT, "tools", "player", "player.js"), "utf8");
  const track = audioFile ? `<audio id="hf-track" preload="auto" src="data:audio/mpeg;base64,${readFileSync(audioFile).toString("base64")}"></audio>` : "";

  html = html.replace("</head>", () => `    <style>\n${playerCss}\n    </style>\n  </head>`);
  html = html.replace(/<\/body>(?![\s\S]*<\/body>)/, () =>
    [
      `    ${track}`,
      `    <script>window.__HF_EXPORT__ = ${JSON.stringify(info).replace(/</g, "\\u003c")};</script>`,
      `    <script>\n${scriptText(playerJs)}\n    </script>`,
      "  </body>",
    ].join("\n"),
  );

  const missing = [...new Set(html.match(/["'(](?:\.\/)?(?:assets|audio)\/[^"')\s>]+/g) ?? [])];
  writeFileSync(outFile, html);
  return { outFile, bytes: Buffer.byteLength(html), missing: missing.map((m) => relative(buildDir, join(buildDir, m.slice(1)))) };
}
