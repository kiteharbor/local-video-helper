// The video page: a player for every rendered video, grouped by video, newest first, with its
// slides and interactive page, and a few ideas that nobody has tried on this computer yet. The
// local gallery server (gallery-server.ts) serves it, with "Show in folder" buttons, and the page
// refreshes itself when a new version is rendered. It wears Workbench UI, the look of the tool's
// pages (workbench.ts), and speaks English or Ukrainian (ui-text.ts).

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { CLI, ROOT } from "./env.ts";
import { STYLES } from "./styles.ts";
import { tryNext } from "./tips.ts";
import { UI_TEXT, fill, langSwitch, plural, wireLangSwitch } from "./ui-text.ts";
import type { UiLang, UiText } from "./ui-text.ts";
import { currentVersion } from "./update.ts";
import { READY_VOICES } from "./voice.ts";
import { ICONS, TOOL_ICONS, mark, pageHead, themeToggle } from "./workbench.ts";
import type { RenderMeta } from "./types.ts";

/** A rendered version on the page: its details file, and the files beside it, relative to out/. */
interface Version extends Partial<RenderMeta> {
  file: string;
  at: string;
  poster: string | null;
  html: string | null;
  pptx: string | null;
  vtt: string | null;
}

/** A video and its rendered versions, newest first. */
interface Group {
  name: string;
  title: string;
  items: Version[];
}

export const OUT = join(ROOT, "out");
const esc = (s: unknown): string => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const NEW_FOR_MS = 20 * 60 * 1000;

/** Every render with its sidecar JSON, grouped by video, newest video and newest render first. */
function collect(): Group[] {
  const groups = new Map<string, Group>();
  for (const name of existsSync(OUT) ? readdirSync(OUT) : []) {
    const dir = join(OUT, name);
    if (!statSync(dir).isDirectory() || name === "voice-audition") continue;
    // Names that start with a dot are renders in progress and old versions waiting to be deleted.
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".mp4") && !f.startsWith("."))) {
      const sidecar = join(dir, file.replace(/\.mp4$/, ".json"));
      let meta: Partial<RenderMeta> = {};
      try {
        meta = JSON.parse(readFileSync(sidecar, "utf8"));
      } catch {
        // No sidecar yet: the file name and date still make a card.
      }
      const at = meta.renderedAt ?? statSync(join(dir, file)).mtime.toISOString();
      if (!groups.has(name)) groups.set(name, { name, title: meta.title ?? name, items: [] });
      // The poster, and the slides and interactive page that "video export" makes next to the video.
      // A render that replaces a version leaves its old exports behind: those are older than the video.
      const made = statSync(join(dir, file)).mtimeMs;
      const beside = (ext: string, fresh = false): string | null => {
        const f = file.replace(/\.mp4$/, ext);
        if (!existsSync(join(dir, f))) return null;
        return fresh && statSync(join(dir, f)).mtimeMs < made ? null : `${name}/${f}`;
      };
      groups.get(name)!.items.push({ file: `${name}/${file}`, at, ...meta, poster: beside(".jpg"), html: beside(".html", true), pptx: beside(".pptx", true), vtt: beside(".vtt", true) });
    }
  }
  const list = [...groups.values()];
  for (const g of list) g.items.sort((a, b) => b.at.localeCompare(a.at));
  return list.sort((a, b) => b.items[0]!.at.localeCompare(a.items[0]!.at));
}

/** Changes whenever a render or an export is added or replaced; the server page polls it to refresh itself. */
export function galleryVersion(): string {
  return collect()
    .flatMap((g) => g.items.map((it) => `${it.file}@${it.at}${it.html ? "+html" : ""}${it.pptx ? "+pptx" : ""}`))
    .join("|");
}

/** When a version was made, as people say it: "Today 14:08", "Yesterday 09:30", "20 Oct 14:08". */
export function when(iso: string, t: UiText["gallery"], now = new Date()): string {
  const d = new Date(iso);
  const pad = (n: number): string => String(n).padStart(2, "0");
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const day = (x: Date): number => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86400000);
  const date = days === 0 ? t.today : days === 1 ? t.yesterday : `${d.getDate()} ${t.months[d.getMonth()]}${d.getFullYear() === now.getFullYear() ? "" : ` ${d.getFullYear()}`}`;
  return `${date} ${time}`;
}

/** 95.3 seconds as "1:35". */
function length(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** A voice spec as people say it: kokoro:bf_emma is "Emma", clone:anna is "Anna (cloned)". */
function voiceName(spec: string, t: UiText["gallery"]): string {
  const [kind, value] = spec.split(":");
  if (kind === "kokoro") return READY_VOICES.find((v) => v.id === value)?.name ?? value ?? spec;
  if (kind === "clone") return fill(t.cloned, { name: `${(value as string).charAt(0).toUpperCase()}${(value as string).slice(1)}` });
  return ({ recorded: t.ownVoice, silent: t.noVoice } as Record<string, string>)[spec] ?? spec;
}

/** A path that may wrap after each folder, so a long one never scrolls the page sideways. */
const pathHtml = (path: string): string => esc(path).replace(/([\\/])/g, "$1<wbr>");

/** The page HTML, in English or Ukrainian. Versions rendered in the last 20 minutes are marked "new". */
export function galleryHtml(lang: UiLang = "en"): string {
  const ui = UI_TEXT[lang];
  const t = ui.gallery;
  const groups = collect();
  const now = Date.now();
  const isNew = (it: Version): boolean => now - Date.parse(it.at) < NEW_FOR_MS;
  const url = (rel: string): string => "/media/" + rel.split("/").map(encodeURIComponent).join("/");
  const styleName = (id: string | undefined): string => STYLES.find((s) => s.id === id)?.name ?? id ?? "";
  const card = (it: Version): string => `
            <article class="wb-panel version"${isNew(it) ? " data-new" : ""}${it.format === "vertical" ? ' data-format="vertical"' : ""}>
              <video controls preload="metadata" src="${esc(url(it.file))}"${it.poster ? ` poster="${esc(url(it.poster))}"` : ""}>${it.vtt && !it.subtitles ? `<track kind="captions" srclang="en" label="${esc(t.subtitles)}" src="${esc(url(it.vtt))}">` : ""}</video>
              <div class="version__body">
                <div class="version__tags">
                  ${isNew(it) ? `<span class="wb-pill" data-status="info">${esc(t.isNew)}</span>` : ""}
                  ${it.style ? `<span class="wb-tag">${esc(fill(t.style, { name: styleName(it.style) }))}</span>` : ""}
                  ${it.voice ? `<span class="wb-tag">${esc(voiceName(it.voice, t))}</span>` : ""}
                  ${it.format === "vertical" ? `<span class="wb-tag">${esc(t.vertical)}</span>` : ""}
                  ${it.finish === "rich" ? `<span class="wb-tag">${esc(t.rich)}</span>` : ""}
                  ${it.subtitles ? `<span class="wb-tag">${esc(t.subtitles)}</span>` : ""}
                  ${it.draft ? `<span class="wb-tag" data-kind="warn">${esc(t.draft)}</span>` : ""}
                </div>
                <dl class="wb-facts">
                  ${it.seconds ? `<dt>${esc(t.length)}</dt><dd>${length(it.seconds)}</dd>` : ""}
                  ${it.sizeMB ? `<dt>${esc(t.size)}</dt><dd>${it.sizeMB}&nbsp;${esc(t.megabytes)}</dd>` : ""}
                  <dt>${esc(t.made)}</dt><dd><time datetime="${esc(it.at)}">${esc(when(it.at, t))}</time></dd>
                </dl>
                <div class="wb-btn-row">
                  <button type="button" class="wb-btn" data-reveal="${esc(it.file)}" title="${esc(join(OUT, ...it.file.split("/")))}">${TOOL_ICONS.folder}<span>${esc(t.showInFolder)}</span></button>
                  ${it.html ? `<a class="wb-btn" href="${esc(url(it.html))}" target="_blank" rel="noopener" title="${esc(t.interactiveTitle)}">${ICONS.monitor}<span>${esc(t.interactive)}</span></a>` : ""}
                  ${it.pptx ? `<a class="wb-btn" href="${esc(url(it.pptx))}" download="${esc(it.pptx.replace("/", "-"))}" title="${esc(t.slidesTitle)}">${TOOL_ICONS.slides}<span>${esc(t.slides)}</span></a>` : ""}
                  ${!it.html || !it.pptx ? `<button type="button" class="wb-btn" data-tint="amber" data-make="${esc(it.file)}" title="${esc(t.makeTitle)}">${ICONS.plus}<span>${esc(t.make)}</span></button>` : ""}
                </div>
              </div>
            </article>`;
  const sections = groups
    .map(
      (g) => `
        <section class="video" id="${esc(g.name)}" aria-labelledby="title-${esc(g.name)}">
          <h2 id="title-${esc(g.name)}">${esc(g.title)}</h2>
          <div class="video__head">
            <p class="wb-lead">videos/${esc(g.name)} · ${g.items.length} ${esc(plural(lang, g.items.length, t.versions))}</p>
            ${existsSync(join(ROOT, "videos", g.name, "narration.mjs")) ? `<a class="wb-btn" href="/record/${esc(g.name)}/" title="${esc(t.recordVoiceTitle)}">${TOOL_ICONS.mic}<span>${esc(t.recordVoice)}</span></a>` : ""}
          </div>
          <div class="versions">${g.items.map(card).join("")}
          </div>
        </section>`,
    )
    .join("");

  // Ideas: what nobody has tried on this computer yet, with the words to say in the chat.
  const ideas = groups.length ? tryNext(3, lang) : [];
  const ideasHtml = ideas.length
    ? `
        <section class="ideas" aria-labelledby="ideas-title">
          <h2 id="ideas-title">${esc(t.notTried)}</h2>
          <div class="wb-grid">${ideas
            .map(
              (idea) => `
            <div class="wb-panel idea">
              <h3>${esc(idea.title)}</h3>
              <p class="wb-muted">${esc(idea.what)}</p>
              <p class="idea__say">${esc(t.inTheChat)} <em>${esc(lang === "uk" ? `«${idea.say}»` : `"${idea.say}"`)}</em></p>
            </div>`,
            )
            .join("")}
          </div>
        </section>`
    : "";

  const serverGone = fill(t.serverGone, { cli: CLI });
  // The words the page's script shows; the page writes them as JSON into the script.
  const words = JSON.stringify({ serverGone, revealFailed: t.revealFailed, making: t.making, madeWait: t.madeWait, makeFailed: t.makeFailed, title: t.title, newTitle: t.newTitle }).replace(/</g, "\\u003c");
  // "Show in folder" asks the server to open Explorer or Finder; the page reloads when a new
  // version appears (but never while a video is playing). What went wrong shows as a toast.
  const script = `
    <script type="module">
      import { showToast } from "/ui/workbench-ui/js/toast.js";
      import { wireThemeToggles } from "/ui/workbench-ui/js/theme.js";

      wireThemeToggles();${wireLangSwitch}
      const WORDS = ${words};
      // The recording page sends the person back here after Done, with what it saved.
      const toast = sessionStorage.getItem("videos.toast");
      if (toast) {
        sessionStorage.removeItem("videos.toast");
        showToast(toast, { kind: "ok", timeout: 8000 });
      }
      const playing = () => [...document.querySelectorAll("video")].some((x) => !x.paused);
      for (const b of document.querySelectorAll("[data-reveal]")) {
        b.addEventListener("click", async () => {
          try {
            const r = await fetch("/api/reveal", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ file: b.dataset.reveal }) });
            if (!r.ok) showToast(WORDS.revealFailed + (await r.text()), { kind: "error" });
          } catch {
            showToast(WORDS.serverGone, { kind: "error" });
          }
        });
      }
      // An older video: the server makes its slides and page, then the page shows the buttons.
      // Every way out of the busy state puts the label back.
      for (const b of document.querySelectorAll("[data-make]")) {
        b.addEventListener("click", async () => {
          const label = b.innerHTML;
          b.disabled = true;
          b.setAttribute("aria-busy", "true");
          b.innerHTML = '<span class="wb-spinner" aria-hidden="true"></span><span></span>';
          b.lastElementChild.textContent = WORDS.making;
          try {
            const r = await fetch("/api/export", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ file: b.dataset.make }) });
            if (r.ok) {
              if (!playing()) return location.reload();
              // A video plays: the poll below reloads the page when it stops.
              const note = document.createElement("span");
              note.className = "made";
              note.textContent = WORDS.madeWait;
              return b.replaceWith(note);
            }
            showToast(WORDS.makeFailed + (await r.text()), { kind: "error" });
          } catch {
            showToast(WORDS.serverGone, { kind: "error" });
          }
          b.disabled = false;
          b.removeAttribute("aria-busy");
          b.innerHTML = label;
        });
      }
      // A new version that comes while the tab is hidden shows in the tab title.
      if (sessionStorage.getItem("videos.new") && document.hidden) document.title = WORDS.newTitle;
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) {
          sessionStorage.removeItem("videos.new");
          document.title = WORDS.title;
        }
      });
      // The version this page shows. It stays until the page reloads, so a change that comes
      // while a video plays still reloads the page when the video stops.
      let version = null;
      setInterval(async () => {
        try {
          const v = await (await fetch("/api/version")).text();
          if (version === null) version = v;
          // While slides and a page are being made, the page writes the HTML first: it reloads
          // when both are done, not in between.
          const making = document.querySelector("[data-make][disabled]");
          if (v !== version && !playing() && !making) {
            // The part after "|" is the videos; the part before it is the server's code.
            if (document.hidden && v.split("|").slice(1).join("|") !== version.split("|").slice(1).join("|")) sessionStorage.setItem("videos.new", "1");
            location.reload();
          }
        } catch {
          // The server stopped or restarts; the page keeps working as it is.
        }
      }, 4000);
    </script>`;

  return `<!doctype html>
<html lang="${lang}">
  <head>${pageHead(esc(t.title))}
    <style>
      /* The video page's own parts; everything else is the kit's. */
      main > section { margin-top: 2rem; }
      main h2 { font-size: 1.05rem; }
      .video__head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem 1rem; margin-bottom: .75rem; }
      .video__head .wb-lead { margin: 0; }
      .where { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .6rem 1rem; }
      .where code { overflow-wrap: anywhere; }
      .hint { margin: 0; font-size: .86rem; }
      .ideas h2 { margin-bottom: .75rem; }
      .idea { display: flex; flex-direction: column; gap: .3rem; }
      .idea h3 { font-size: .95rem; }
      .idea p { font-size: .86rem; }
      .versions { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 400px), 1fr)); gap: 1rem; }
      .version { display: flex; flex-direction: column; padding: 0; overflow: hidden; }
      .version[data-new] { border-color: var(--wb-accent); }
      .version video { display: block; width: 100%; aspect-ratio: 16 / 9; background: var(--wb-panel-2); }
      /* A vertical video keeps its 9:16 frame, in the middle of a taller picture. */
      .version[data-format="vertical"] video { aspect-ratio: 3 / 4; object-fit: contain; background: #000; }
      .version__body { display: flex; flex: 1; flex-direction: column; gap: .8rem; padding: .85rem 1rem 1rem; }
      .version__tags { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem; }
      .version .wb-btn-row { margin-top: auto; }
      .made { align-self: center; color: var(--wb-muted); font-size: .85rem; }
      main > .wb-empty { margin-top: 2rem; }
    </style>
  </head>
  <body>
    <div class="wb-page">
      <header class="wb-head">
        <div class="wb-head__brand">
          ${mark(esc(t.mark))}
          <div class="wb-head__titles">
            <h1 class="wb-head__title">${esc(t.title)} <span class="wb-badge" title="${esc(t.versionBadge)}">${esc(currentVersion())}</span></h1>
            <p class="wb-head__sub">${esc(t.sub)}</p>
          </div>
        </div>
        <div class="wb-head__actions">
          ${langSwitch(lang)}
          ${themeToggle(ui.theme)}
        </div>
      </header>
      <main>
        <div class="wb-notice where">
          <p>${esc(t.whereBefore)} <code>${pathHtml(OUT)}</code>${esc(t.whereAfter)}</p>
          <button type="button" class="wb-btn" data-reveal="">${TOOL_ICONS.folder}<span>${esc(t.openFolder)}</span></button>
        </div>
        <p class="hint wb-muted">${esc(t.hint)} <em>${esc(t.hintExample)}</em>.</p>${ideasHtml}${
          sections ||
          `
        <div class="wb-empty wb-empty--boxed">
          <strong>${esc(t.empty)}</strong>
          <p>${esc(t.emptyHint)}</p>
        </div>`
        }
      </main>
    </div>${script}
  </body>
</html>
`;
}
