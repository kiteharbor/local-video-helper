// Things to try next: what the tool can do that nobody has used on this computer yet. The renders
// in out/ tell which voices, styles and finishes were used, the videos' data.json files tell which
// recipes were used, and the video page server notes when someone opens slides or an interactive
// page. The assistant offers one tip after each render, and
// the video page shows a few.

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LOCAL, ROOT } from "./env.ts";

const OUT = join(ROOT, "out");
const VIDEOS = join(ROOT, "videos");
const USAGE = join(LOCAL, "usage.json");

/** What this computer has used so far, from the renders, the videos and the notes of the video page. */
interface Usage {
  voices: Set<string>;
  styles: Set<string>;
  finishes: Set<string>;
  opened: Set<string>;
  recipes: Set<string>;
  subtitles: boolean;
  audition: boolean;
}

/** A thing to try: its words for people, and what it says in the chat to try it. */
export interface Idea {
  id: string;
  title: string;
  what: string;
  say: string;
}

/**
 * In the order the assistant offers them. "say" is what the user writes in the chat to try it.
 * "uk" is the same idea in Ukrainian, for the video page when it speaks Ukrainian (ui-text.ts).
 */
const FEATURES: Array<Idea & { uk: Omit<Idea, "id">; used: (u: Usage) => boolean }> = [
  { id: "subtitles", title: "Subtitles", what: "The narration drawn on the video, for people who watch with the sound off. Without them, the player's CC button still shows the narration as text.", say: "Render it with subtitles.", uk: { title: "Субтитри", what: "Текст диктора просто на відео, для тих, хто дивиться без звуку. Без них кнопка CC у плеєрі все одно показує текст диктора.", say: "Зроби його із субтитрами." }, used: (u) => u.subtitles },
  { id: "rich", title: "Smoother motion", what: "The rich file: 60 frames a second, more motion and texture. The file is bigger and the render takes about twice as long.", say: "Render it rich.", uk: { title: "Плавніший рух", what: "Файл rich: 60 кадрів на секунду, більше руху й фактури. Файл більший, а рендер триває приблизно вдвічі довше.", say: "Зроби його в rich." }, used: (u) => u.finishes.has("rich") },
  { id: "pr-video", title: "A video about a pull request", what: "For testers: what changed, how to test it, the log lines and the edge cases. Made from the PRs and the code, read-only.", say: "/pr-video <the PR link> for the testers", uk: { title: "Відео про pull request", what: "Для тестувальників: що змінилося, як це перевірити, рядки логів і крайні випадки. Зроблене з PR і коду, лише читання.", say: "/pr-video <посилання на PR> для тестувальників" }, used: (u) => u.recipes.has("pr-summary") || u.recipes.has("code-review") },
  { id: "own-voice", title: "Your own voice", what: "You read the narration line by line on a recording page. It sounds the most natural.", say: "I want to read the narration myself.", uk: { title: "Ваш власний голос", what: "Ви читаєте текст диктора рядок за рядком на сторінці запису. Звучить найприродніше.", say: "Я хочу прочитати текст диктора своїм голосом." }, used: (u) => u.voices.has("recorded") },
  { id: "present", title: "Present it live", what: 'Open "Interactive page" on the video page and press Present: full screen, one step per click, and you talk.', say: "How do I present this video?", uk: { title: "Показати наживо", what: "Відкрийте «Інтерактивна сторінка» на сторінці з відео й натисніть Present: на весь екран, один крок на клік, а говорите ви.", say: "Як показати це відео наживо?" }, used: (u) => u.opened.has("html") },
  { id: "slides", title: "Slides to edit", what: 'Click "Slides (PPTX)" on the video page: PowerPoint slides that build click by click, with texts you can edit.', say: "Open the slides of this video.", uk: { title: "Слайди, які можна змінити", what: "Натисніть «Слайди (PPTX)» на сторінці з відео: слайди PowerPoint, що з’являються клік за кліком, з текстом, який можна змінити.", say: "Відкрий слайди цього відео." }, used: (u) => u.opened.has("pptx") },
  { id: "styles", title: "Another look", what: "Three styles. Drafts in two or three of them show the same video side by side.", say: "Make drafts in two other styles.", uk: { title: "Інший вигляд", what: "Три стилі. Чернетки у двох-трьох із них показують те саме відео поруч.", say: "Зроби чернетки у двох інших стилях." }, used: (u) => u.styles.size > 1 },
  { id: "clone", title: "Your voice, cloned", what: "A 20-second recording, then every video speaks in your voice. One-time setup of about 9 GB.", say: "Clone my voice.", uk: { title: "Ваш голос, клонований", what: "Запис на 20 секунд, і далі кожне відео говорить вашим голосом. Одноразове налаштування, приблизно 9 ГБ.", say: "Клонуй мій голос." }, used: (u) => [...u.voices].some((v) => v.startsWith("clone:")) },
  { id: "doc-video", title: "A document, explained", what: "A video that explains a long document or a wiki page, so that people do not have to read it.", say: "/doc-video <the document>", uk: { title: "Документ, пояснений відео", what: "Відео, яке пояснює довгий документ або сторінку вікі, щоб людям не довелося її читати.", say: "/doc-video <документ>" }, used: (u) => u.recipes.has("document") },
  { id: "voices", title: "Other ready voices", what: "Six ready voices read the same sentence, so you can pick by ear.", say: "Let me hear the voices.", uk: { title: "Інші готові голоси", what: "Шість готових голосів читають те саме речення, щоб ви вибрали на слух.", say: "Дай послухати голоси." }, used: (u) => u.audition || [...u.voices].filter((v) => v.startsWith("kokoro:")).length > 1 },
];

/** Notes that someone opened slides ("pptx") or an interactive page ("html"). */
export function noteOpened(kind: string): void {
  let usage: { opened?: Record<string, string> } = {};
  try {
    usage = JSON.parse(readFileSync(USAGE, "utf8"));
  } catch {
    // No notes yet.
  }
  usage.opened = { ...usage.opened, [kind]: new Date().toISOString() };
  mkdirSync(LOCAL, { recursive: true });
  writeFileSync(USAGE, JSON.stringify(usage, null, 2));
}

function usage(): Usage {
  const u: Usage = { voices: new Set(), styles: new Set(), finishes: new Set(), opened: new Set(), recipes: new Set(), subtitles: false, audition: existsSync(join(OUT, "voice-audition.mp3")) };
  for (const name of existsSync(VIDEOS) ? readdirSync(VIDEOS) : []) {
    try {
      const recipe = JSON.parse(readFileSync(join(VIDEOS, name, "data.json"), "utf8")).recipe;
      if (recipe) u.recipes.add(recipe);
    } catch {
      // A folder without data.json.
    }
  }
  for (const name of existsSync(OUT) ? readdirSync(OUT) : []) {
    const dir = join(OUT, name);
    if (!statSync(dir).isDirectory()) continue;
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".json") && !f.startsWith("."))) {
      try {
        const meta = JSON.parse(readFileSync(join(dir, file), "utf8"));
        if (meta.voice) u.voices.add(meta.voice);
        if (meta.style) u.styles.add(meta.style);
        if (meta.finish && !meta.draft) u.finishes.add(meta.finish);
        if (meta.subtitles) u.subtitles = true;
      } catch {
        // Not a details file.
      }
    }
  }
  try {
    for (const kind of Object.keys(JSON.parse(readFileSync(USAGE, "utf8")).opened ?? {})) u.opened.add(kind);
  } catch {
    // Nothing opened yet.
  }
  return u;
}

/** Up to `count` things not tried on this computer yet: [{ id, title, what, say }], in English or Ukrainian. */
export function tryNext(count = 3, lang: "en" | "uk" = "en"): Idea[] {
  const u = usage();
  return FEATURES.filter((f) => !f.used(u))
    .slice(0, count)
    .map(({ id, title, what, say, uk }) => (lang === "uk" ? { id, ...uk } : { id, title, what, say }));
}
