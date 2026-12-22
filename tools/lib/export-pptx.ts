// The slides: one PowerPoint slide per scene, with the scene's texts as real, editable text boxes
// over a picture of everything else (backdrop, charts, shapes, logos), and the scene's narration in
// the speaker notes. A slide builds the way its scene does: it opens with what the first narration
// line shows, and each click fades in what the next line adds. When a line moves the layout or
// replaces it, it starts a new slide, and the slides fade into each other.
//
// It opens the interactive page (export-html.ts) in headless Chrome. For each narration line it
// moves the scene to the moment when the line's picture is complete and still (the player works
// it out from the animations), reads where every text is and how it looks, hides the texts and
// takes a picture. Unchanged parts of two pictures are the same pixels, so fading in
// the next picture over the last one shows only what is new. PptxGenJS cannot write animations, so
// they go into the slide XML afterwards.

import { writeFileSync } from "node:fs";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import JSZip from "jszip";
import pptxgenjs from "pptxgenjs";
import puppeteer from "puppeteer-core";
import { errorCode } from "./env.ts";
import type { Line, Timing } from "./types.ts";

// The types of pptxgenjs describe its CommonJS build, where the class is the module's "default".
// Node.js loads its ES module build, whose default export is the class itself.
const PptxGenJS = pptxgenjs as unknown as typeof pptxgenjs.default;
type Slide = pptxgenjs.default.Slide;
type TextOptions = pptxgenjs.default.TextPropsOptions;

/** A piece of text with one look, as PowerPoint gets it. */
interface TextRun {
  br?: undefined;
  keepSpaces: boolean;
  text: string;
  color: string;
  alpha: number;
  weight: number;
  italic: boolean;
  size: number;
  family: string;
  letter: number;
  underline: boolean;
}

/** A line break inside a text block. */
interface LineBreak {
  br: true;
}

type Piece = TextRun | LineBreak;

/** A text block on the stage: where it is, in stage pixels, how it wraps, and its runs. */
export interface TextBlock {
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number;
  align: "left" | "center" | "right" | "justify";
  wrap: boolean;
  lineHeight: number;
  runs: Piece[];
}

/** One click on a slide: the shapes that fade in and the shapes that fade out, by name. */
interface Click {
  enter: string[];
  exit: string[];
}

/** One narration line's moment of a scene: the picture without its texts, and the texts. */
interface Step {
  picture: Uint8Array;
  blocks: TextBlock[];
}

// The frame in stage pixels comes with each export: 1920 x 1080, or 1080 x 1920 for a vertical video.
// A pixel is the same size on both slides: 1920 px is 13.333 in on a 16:9 slide, 1080 px is 7.5 in
// on a 9:16 one.
const IN = 13.333 / 1920; // inches per stage pixel
const PT = 0.5; // points per stage pixel: 1920 px is 960 pt
const FADE_MS = 400;

/**
 * Runs in the page: finds every visible text block, marks it for hiding, and returns its box and
 * its runs (pieces of text with one look). SVG text, rotated text and text painted with a gradient
 * stay in the picture.
 */
export function readTextBlocks(): TextBlock[] {
  const root = document.getElementById("root") as HTMLElement;
  const R = root.getBoundingClientRect();
  const INLINE = new Set(["SPAN", "B", "STRONG", "I", "EM", "SMALL", "SUB", "SUP", "MARK", "CODE", "A", "U", "S", "ABBR", "Q", "TIME", "BR", "WBR"]);
  const SKIP = new Set(["SCRIPT", "STYLE", "SVG", "CANVAS", "VIDEO", "AUDIO", "IMG", "NOSCRIPT", "TEMPLATE", "BUTTON"]);
  const ctx = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
  const blocks: TextBlock[] = [];

  const css = (el: Element): CSSStyleDeclaration => getComputedStyle(el);
  const tag = (el: Element): string => el.tagName.toUpperCase();
  const hasText = (node: Node): boolean => (node.textContent || "").trim().length > 0;
  // An empty layer out of the flow (a marker behind a word) is part of the picture: it neither
  // holds text nor moves the text, so it does not split a line.
  const decorative = (el: Element): boolean => !hasText(el) && /^(absolute|fixed)$/.test(css(el).position);
  // Text flows through inline elements and through inline boxes that hold text (word spans). An
  // empty inline box (a colour swatch in a legend) takes room between words, so it splits them.
  function isInlineEl(el: Element): boolean {
    if (!INLINE.has(tag(el))) return false;
    if (tag(el) === "BR") return true;
    const d = css(el).display;
    return d === "inline" || d === "contents" || (/^inline-/.test(d) && hasText(el));
  }
  function insideDecorative(el: Element, stop: Element): boolean {
    for (let e = el.parentElement; e && e !== stop; e = e.parentElement) if (decorative(e)) return true;
    return false;
  }
  const inlineOnly = (el: Element): boolean => [...el.querySelectorAll("*")].every((c) => isInlineEl(c) || decorative(c) || insideDecorative(c, el));
  // Where the text of a block sits: its content box, so that PowerPoint wraps where Chrome does.
  function contentRect(el: HTMLElement): { left: number; top: number; right: number; bottom: number; width: number; height: number } {
    const r = el.getBoundingClientRect();
    const s = css(el);
    const k = el.offsetWidth > 0 ? r.width / el.offsetWidth : 1;
    const px = (v: string): number => (parseFloat(v) || 0) * k;
    const left = px(s.paddingLeft) + px(s.borderLeftWidth);
    const right = px(s.paddingRight) + px(s.borderRightWidth);
    const top = px(s.paddingTop) + px(s.borderTopWidth);
    const bottom = px(s.paddingBottom) + px(s.borderBottomWidth);
    return { left: r.left + left, top: r.top + top, right: r.right - right, bottom: r.bottom - bottom, width: r.width - left - right, height: r.height - top - bottom };
  }

  function opacity(el: Element): number {
    let o = 1;
    for (let e: Element | null = el; e && e.nodeType === 1; e = e.parentElement) {
      const s = css(e);
      if (s.display === "none" || s.visibility === "hidden" || s.visibility === "collapse") return 0;
      o *= parseFloat(s.opacity);
    }
    return o;
  }
  function rotated(el: Element): boolean {
    for (let e: Element | null = el; e && e !== root.parentElement; e = e.parentElement) {
      const tr = css(e).transform;
      if (tr && tr !== "none") {
        const m = new DOMMatrixReadOnly(tr);
        if (Math.abs(m.b) > 0.01 || Math.abs(m.c) > 0.01) return true;
      }
    }
    return false;
  }
  function color(value: string): { hex: string; alpha: number } {
    ctx.fillStyle = "#000";
    ctx.fillStyle = value;
    const v = ctx.fillStyle as string;
    if (v.startsWith("#")) return { hex: v.slice(1).toUpperCase(), alpha: 1 };
    const m = v.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
    if (!m) return { hex: "FFFFFF", alpha: 1 };
    const hex = [m[1], m[2], m[3]].map((n) => Math.round(Number(n)).toString(16).padStart(2, "0")).join("");
    return { hex: hex.toUpperCase(), alpha: m[4] === undefined ? 1 : Number(m[4]) };
  }
  function transformText(text: string, s: CSSStyleDeclaration): string {
    if (s.textTransform === "uppercase") return text.toUpperCase();
    if (s.textTransform === "lowercase") return text.toLowerCase();
    if (s.textTransform === "capitalize") return text.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
    return text;
  }

  function runsOf(container: Element): Piece[] {
    const runs: Piece[] = [];
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === 1) {
        if (tag(node as Element) === "BR") runs.push({ br: true });
        continue;
      }
      const el = node.parentElement as Element;
      // A half-faded text is left in the picture; a dimmed one keeps its dimming in PowerPoint.
      const seen = opacity(el);
      if (!node.nodeValue || seen < 0.5) continue;
      const s = css(el);
      const c = color(s.webkitTextFillColor && s.webkitTextFillColor !== s.color ? s.webkitTextFillColor : s.color);
      // Code and log lines keep their spaces (an indent, "A  B"); other text collapses them.
      const keepSpaces = /^(pre|pre-wrap|break-spaces)$/.test(s.whiteSpace);
      runs.push({
        keepSpaces,
        text: transformText(keepSpaces ? node.nodeValue : node.nodeValue.replace(/\s+/g, " "), s),
        color: c.hex,
        alpha: c.alpha * seen,
        weight: parseInt(s.fontWeight, 10) || 400,
        italic: s.fontStyle !== "normal",
        size: parseFloat(s.fontSize),
        family: s.fontFamily,
        letter: s.letterSpacing === "normal" ? 0 : parseFloat(s.letterSpacing) || 0,
        underline: s.textDecorationLine.includes("underline"),
      });
    }
    // Spaces at the edges of a line are not drawn.
    const trimEdge = (i: number, re: RegExp): void => {
      const run = runs[i];
      if (run && !run.br && !run.keepSpaces) run.text = run.text.replace(re, "");
    };
    trimEdge(0, /^\s+/);
    trimEdge(runs.length - 1, /\s+$/);
    runs.forEach((r, i) => {
      if (r.br) {
        trimEdge(i - 1, /\s+$/);
        trimEdge(i + 1, /^\s+/);
      }
    });
    // Neighbours with the same look become one run.
    const same = (a: Piece, b: Piece): boolean => !a.br && !b.br && (["color", "alpha", "weight", "italic", "size", "family", "letter", "underline"] as const).every((k) => a[k] === b[k]);
    return runs.filter((r) => r.br || r.text).reduce<Piece[]>((out, r) => {
      const prev = out[out.length - 1];
      if (prev && !prev.br && !r.br && same(prev, r)) prev.text += r.text;
      else out.push({ ...r });
      return out;
    }, []);
  }

  function take(el: HTMLElement, blockEl: HTMLElement): void {
    const rect = el === blockEl ? contentRect(el) : el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    if (rect.right < R.left || rect.left > R.right || rect.bottom < R.top || rect.top > R.bottom) return;
    if (opacity(el) < 0.5 || rotated(el)) return;
    const s = css(blockEl);
    const own = css(el);
    if (/text/.test(own.backgroundClip || "") || /text/.test((own as CSSStyleDeclaration & { webkitBackgroundClip?: string }).webkitBackgroundClip || "")) return;
    const runs = runsOf(el);
    if (!runs.some((r) => !r.br && r.text.trim()) || runs.every((r) => r.br || r.alpha < 0.3)) return;
    // The scale of a transform: the drawn border box against the layout width (padding is no scale).
    // offsetWidth is a whole number, so a ratio close to 1 is rounding, not a transform.
    const ratio = el.offsetWidth > 0 ? el.getBoundingClientRect().width / el.offsetWidth : 1;
    const scale = Math.abs(ratio - 1) < 0.015 ? 1 : ratio;
    const size = (runs.find((r) => !r.br) as TextRun).size;
    const lineHeight = s.lineHeight === "normal" ? size * 1.2 : parseFloat(s.lineHeight);
    el.setAttribute("data-hf-pptx", "");
    blocks.push({
      x: rect.left - R.left,
      y: rect.top - R.top,
      w: rect.width,
      h: rect.height,
      scale,
      align: ({ center: "center", right: "right", end: "right", justify: "justify" } as Record<string, TextBlock["align"]>)[s.textAlign] || "left",
      // pre-wrap and break-spaces keep spaces and still wrap; only nowrap and pre do not.
      wrap: !/^(nowrap|pre)$/.test(s.whiteSpace),
      lineHeight: lineHeight * scale,
      runs: runs.map((r) => (r.br ? r : { ...r, size: r.size * scale, letter: r.letter * scale })),
    });
  }

  // Loose text and inline elements between block children become one wrapped group. The wrapper
  // is an element of our own: a <span> would pick up the composition's span rules (a legend swatch
  // is `.legend span`).
  function flush(group: ChildNode[], parent: HTMLElement): void {
    if (!group.length || !group.some(hasText)) return;
    const wrapper = document.createElement("hf-text");
    parent.insertBefore(wrapper, group[0]);
    group.forEach((n) => wrapper.appendChild(n));
    take(wrapper, parent);
  }

  function visit(el: HTMLElement): void {
    if (SKIP.has(tag(el)) || !hasText(el)) return;
    const s = css(el);
    if (s.display === "none") return;
    if (s.display !== "inline" && inlineOnly(el)) return take(el, el);
    let group: ChildNode[] = [];
    for (const child of [...el.childNodes]) {
      const inline = child.nodeType === 3 || (child.nodeType === 1 && ((isInlineEl(child as Element) && inlineOnly(child as Element)) || decorative(child as Element)));
      if (inline) {
        group.push(child);
        continue;
      }
      flush(group, el);
      group = [];
      if (child.nodeType === 1) visit(child as HTMLElement);
    }
    flush(group, el);
  }

  visit(root);
  return blocks;
}

/**
 * The PowerPoint font for a CSS font. Inter is not installed on most computers and the repo has it
 * only as a web font, so its slides use Segoe UI, the next font in the styles' own list, which
 * every Windows computer has.
 */
function fontFor(family: string, weight: number): { face: string; bold: boolean } {
  const first = family.split(",")[0].trim().replace(/^["']|["']$/g, "");
  if (/^inter\b/i.test(first)) {
    if (weight >= 800) return { face: "Segoe UI Black", bold: false };
    if (weight >= 700) return { face: "Segoe UI", bold: true };
    if (weight >= 600) return { face: "Segoe UI Semibold", bold: false };
    return { face: "Segoe UI", bold: false };
  }
  return { face: first, bold: weight >= 600 };
}

/** One text box: PowerPoint measures text a little wider than Chrome, so a box gets some room. */
function addBlock(slide: Slide, block: TextBlock, name: string): void {
  const runs: Array<{ text: string; options: TextOptions }> = [];
  block.runs.forEach((r, i) => {
    if (r.br) {
      if (runs.length) runs[runs.length - 1].options.breakLine = true;
      return;
    }
    const { face, bold } = fontFor(r.family, r.weight);
    runs.push({
      text: r.text,
      options: {
        fontFace: face,
        bold,
        italic: r.italic,
        underline: r.underline ? { style: "sng" } : undefined,
        color: r.color,
        transparency: r.alpha < 1 ? Math.round((1 - r.alpha) * 100) : undefined,
        fontSize: Math.round(r.size * PT * 10) / 10,
        charSpacing: r.letter ? Math.round(r.letter * PT * 10) / 10 : undefined,
        breakLine: block.runs[i + 1] === undefined ? undefined : false,
      },
    });
  });
  if (!runs.length) return;
  const room = block.wrap ? Math.max(6, block.w * 0.04) : Math.max(12, block.w * 0.12);
  let x = block.x;
  if (block.align === "center") x -= room / 2;
  else if (block.align === "right") x -= room;
  slide.addText(runs, {
    x: x * IN,
    y: block.y * IN,
    w: (block.w + room) * IN,
    h: Math.max(block.h, block.lineHeight) * IN,
    margin: 0,
    valign: "top",
    align: block.align,
    lineSpacing: Math.round(block.lineHeight * PT * 10) / 10,
    paraSpaceBefore: 0,
    paraSpaceAfter: 0,
    wrap: block.wrap,
    fit: "none",
    objectName: name,
  });
}

/**
 * The animations of a slide, as PowerPoint writes them: one click per step, each with fades.
 *   clicks  [{ enter: [shape names], exit: [shape names] }], the step's picture first
 *   ids     shape name to shape id, from the slide XML
 */
function timingXml(clicks: Click[], ids: Map<string, string>): string {
  if (!clicks.length) return "";
  let n = 2; // 1 and 2 are the root and the main sequence
  const id = () => ++n;
  const builds: string[] = [];
  const effect = (name: string, exit: boolean, first: boolean): string => {
    const spid = ids.get(name);
    if (!spid) return "";
    // A text box needs a build entry per animation; a picture does not.
    const group = exit ? 1 : 0;
    if (name.startsWith("Text")) builds.push(`<p:bldP spid="${spid}" grpId="${group}"/>`);
    const target = `<p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl>`;
    const outer = id();
    const visibility = (value: string, delay: number): string =>
      `<p:set><p:cBhvr><p:cTn id="${id()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="${delay}"/></p:stCondLst></p:cTn>${target}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="${value}"/></p:to></p:set>`;
    const fade = (): string => `<p:animEffect transition="${exit ? "out" : "in"}" filter="fade"><p:cBhvr><p:cTn id="${id()}" dur="${FADE_MS}"/>${target}</p:cBhvr></p:animEffect>`;
    const body = exit ? fade() + visibility("hidden", FADE_MS - 1) : visibility("visible", 0) + fade();
    return `<p:par><p:cTn id="${outer}" presetID="10" presetClass="${exit ? "exit" : "entr"}" presetSubtype="0" fill="hold" grpId="${group}" nodeType="${first ? "clickEffect" : "withEffect"}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${body}</p:childTnLst></p:cTn></p:par>`;
  };
  const pars = clicks.map((click) => {
    const outer = id();
    const inner = id();
    const effects = [...click.enter.map((name): [string, boolean] => [name, false]), ...click.exit.map((name): [string, boolean] => [name, true])]
      .map(([name, exit], i) => effect(name, exit, i === 0))
      .join("");
    return `<p:par><p:cTn id="${outer}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${inner}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${effects}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
  });
  const slideTarget = "<p:tgtEl><p:sldTgt/></p:tgtEl>";
  return (
    `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${pars.join("")}</p:childTnLst></p:cTn>` +
    `<p:prevCondLst><p:cond evt="onPrev" delay="0">${slideTarget}</p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0">${slideTarget}</p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>` +
    `${builds.length ? `<p:bldLst>${builds.join("")}</p:bldLst>` : ""}</p:timing>`
  );
}

/**
 * The same text across the steps of a slide: the same words in the same place, and for the same
 * text box also the same size and look. Layout moves by fractions of a pixel between two readings,
 * so places and sizes match within 3 px. A text that changes its look or its box on a step is a new
 * text box on that click: the old one goes, the new one comes.
 */
const wordsOf = (block: TextBlock): string => block.runs.map((r) => (r.br ? "\n" : r.text)).join("");
const styleOf = (block: TextBlock): string => block.runs.map((r) => (r.br ? "br" : [r.color, r.alpha.toFixed(2), r.size.toFixed(1), r.weight, r.italic, r.family, r.letter.toFixed(1), r.underline].join(","))).join(";");
const samePlace = (a: TextBlock, b: TextBlock): boolean => wordsOf(a) === wordsOf(b) && Math.abs(a.x - b.x) < 3 && Math.abs(a.y - b.y) < 3;
const sameBox = (a: TextBlock, b: TextBlock): boolean => samePlace(a, b) && Math.abs(a.w - b.w) < 3 && Math.abs(a.h - b.h) < 3 && styleOf(a) === styleOf(b);

/**
 * Splits a scene's steps into slides, as lists of step numbers. A step stays on the slide when the
 * texts it shares with the step before stay in their places, so a click can fade in what is new.
 * When a text moves, or most of them change, the step starts a new slide.
 */
function slideGroups(steps: Step[]): number[][] {
  const groups: number[][] = [[0]];
  for (let k = 1; k < steps.length; k++) {
    const before = steps[k - 1].blocks;
    const now = steps[k].blocks;
    const stays = (b: TextBlock): boolean => now.some((n) => samePlace(b, n));
    const kept = before.filter(stays).length;
    const moved = before.some((b) => !stays(b) && now.some((n) => wordsOf(n) === wordsOf(b)));
    if (moved || kept < before.length / 2) groups.push([k]);
    else groups[groups.length - 1].push(k);
  }
  return groups;
}

/**
 * Writes the slides.
 *   htmlFile  the interactive page of this version
 *   timing    the build's timing
 *   lines     [scene, id, text, subtitle?] from the narration
 *   title     the video's title
 *   chrome    the headless Chrome to use
 *   outFile   where the .pptx goes
 *   width, height  the frame in pixels (default 1920 x 1080); a tall frame makes 9:16 slides
 * Returns the number of slides (a scene can make more than one), of clicks and of editable text
 * boxes.
 */
export async function exportPptx({ htmlFile, timing, lines, title, chrome, outFile, width = 1920, height = 1080 }: { htmlFile: string; timing: Timing; lines: Line[]; title: string; chrome: string; outFile: string; width?: number; height?: number }): Promise<{ slides: number; clicks: number; texts: number; bytes: number }> {
  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: "shell",
    args: ["--hide-scrollbars", "--force-color-profile=srgb", "--allow-file-access-from-files"],
  });
  const W = width;
  const H = height;
  const pptx = new PptxGenJS();
  if (W >= H) {
    pptx.layout = "LAYOUT_WIDE";
  } else {
    pptx.defineLayout({ name: "TALL", width: W * IN, height: H * IN });
    pptx.layout = "TALL";
  }
  pptx.title = title;
  const animations: Click[][] = [];
  let texts = 0;
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
    await page.goto(`${pathToFileURL(htmlFile).href}#capture`, { waitUntil: "load", timeout: 120000 });
    await page.waitForFunction(() => window.__hfPlayer !== undefined, { timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    // The video's progress bar means nothing on a slide.
    await page.addStyleTag({ content: ".bd-progress { visibility: hidden !important; }" });

    // The moments to show: for each scene, the picture of each of its lines.
    const plan = await page.evaluate(() => {
      const p = window.__hfPlayer!;
      return p.scenes.map((scene) => {
        const times = p.lines.flatMap((line, i) => (line.scene === scene.id ? [p.built[i]] : []));
        return { sceneId: scene.id, times: times.length ? times : [p.settled(scene)] };
      });
    });

    for (const { sceneId, times } of plan) {
      const steps: Step[] = [];
      for (const time of times) {
        await page.evaluate((t) => window.__hfPlayer!.seek(t), time);
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        const blocks = await page.evaluate(readTextBlocks);
        await page.addStyleTag({
          content: "[data-hf-pptx], [data-hf-pptx] * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; }",
        });
        const picture = await page.screenshot({ type: "jpeg", quality: 90, clip: { x: 0, y: 0, width: W, height: H } });
        // Back to the page as it was, for the next step.
        await page.evaluate(() => {
          document.querySelectorAll("style").forEach((s) => s.textContent!.includes("[data-hf-pptx]") && s.remove());
          document.querySelectorAll("[data-hf-pptx]").forEach((el) => el.removeAttribute("data-hf-pptx"));
          document.querySelectorAll("hf-text").forEach((wrapper) => wrapper.replaceWith(...wrapper.childNodes));
        });
        steps.push({ picture, blocks });
      }

      // The scene's narration, one line per step, as the eye reads it.
      const said = lines
        .filter(([scene]) => scene === sceneId)
        .sort((a, b) => (timing.line[a[1]]?.start ?? 0) - (timing.line[b[1]]?.start ?? 0))
        .map(([, , text, shown]) => shown ?? text);

      for (const group of slideGroups(steps)) {
        const own = group.map((k) => steps[k]);
        // Each text, from the step where it first shows to the step where it last shows.
        const spans: Array<{ block: TextBlock; first: number; last: number }> = [];
        let shown: typeof spans = [];
        own.forEach((step, k) => {
          const now: typeof spans = [];
          for (const block of step.blocks) {
            if (now.some((span) => sameBox(span.block, block))) continue;
            let span = shown.find((s) => sameBox(s.block, block));
            if (span) span.last = k;
            else spans.push((span = { block, first: k, last: k }));
            now.push(span);
          }
          shown = now;
        });

        // Pictures first, so the texts stay on top of every one of them.
        const slide = pptx.addSlide();
        own.forEach((step, k) => {
          slide.addImage({ data: `image/jpeg;base64,${Buffer.from(step.picture).toString("base64")}`, x: 0, y: 0, w: W * IN, h: H * IN, objectName: `Step ${k + 1}` });
        });
        spans.forEach((span, i) => addBlock(slide, span.block, `Text ${i + 1}`));
        const final = own.length - 1;
        animations.push(
          own.slice(1).map((_, j) => ({
            enter: [`Step ${j + 2}`, ...spans.flatMap((span, i) => (span.first === j + 1 ? [`Text ${i + 1}`] : []))],
            exit: spans.flatMap((span, i) => (span.last === j && span.last < final ? [`Text ${i + 1}`] : [])),
          })),
        );
        texts += spans.length;

        // The notes: what is said on this slide, with a mark where a click comes.
        const notes = group.filter((k) => said[k] !== undefined).map((k, i) => (i === 0 ? said[k] : `[Click] ${said[k]}`));
        if (notes.length) slide.addNotes(notes.join("\n\n"));
      }
    }
  } finally {
    await browser.close();
  }

  // The animations and a fade between slides, into each slide's XML.
  const zip = await JSZip.loadAsync((await pptx.write({ outputType: "nodebuffer" })) as Buffer);
  for (const [i, clicks] of animations.entries()) {
    const path = `ppt/slides/slide${i + 1}.xml`;
    const xml = await zip.file(path)!.async("string");
    const ids = new Map([...xml.matchAll(/<p:cNvPr id="(\d+)" name="([^"]*)"/g)].map((m): [string, string] => [m[2] as string, m[1] as string]));
    zip.file(path, xml.replace("</p:sld>", `<p:transition spd="med"><p:fade/></p:transition>${timingXml(clicks, ids)}</p:sld>`));
  }
  const data = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  try {
    writeFileSync(outFile, data);
  } catch (err) {
    // Windows locks a file that PowerPoint has open.
    if (errorCode(err) === "EBUSY" || errorCode(err) === "EPERM") throw new Error(`${basename(outFile)} is open in another program, probably PowerPoint. Close it there, then run export again.`);
    throw err;
  }
  return { slides: animations.length, clicks: animations.reduce((sum, c) => sum + c.length, 0), texts, bytes: data.length };
}
