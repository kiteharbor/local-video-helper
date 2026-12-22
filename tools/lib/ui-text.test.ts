// The words of the tool's pages: both languages complete, the plural forms, the language a page
// picks, and both pages drawn in each language with nothing left in English or unfilled.
// Run: npm test.

import assert from "node:assert/strict";
import { test } from "node:test";
import { galleryHtml, when } from "./gallery.ts";
import { recorderPage } from "./recorder.ts";
import { UI_LANGS, UI_TEXT, fill, pickLang, plural } from "./ui-text.ts";

const LONG_DASH = String.fromCharCode(0x2014);

/** Every text with its path: "gallery.title" and so on. */
function texts(value: unknown, path = ""): Array<[string, string]> {
  if (typeof value === "string") return [[path, value]];
  return Object.entries(value as object).flatMap(([k, v]) => texts(v, path ? `${path}.${k}` : k));
}

test("both languages say everything, with the same {places}", () => {
  const en = new Map(texts(UI_TEXT.en));
  const uk = new Map(texts(UI_TEXT.uk));
  assert.deepEqual([...uk.keys()], [...en.keys()]);
  const places = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).sort();
  for (const [key, english] of en) {
    const ukrainian = uk.get(key)!;
    assert.ok(english.trim() && ukrainian.trim(), `empty: ${key}`);
    assert.deepEqual(places(ukrainian), places(english), key);
    assert.ok(!english.includes(LONG_DASH) && !ukrainian.includes(LONG_DASH), `long dash: ${key}`);
  }
  assert.equal(UI_TEXT.uk.gallery.months.length, 12);
});

test("fill puts values into their places and leaves unknown ones", () => {
  assert.equal(fill("{n} of {total} recorded", { n: 3, total: 7 }), "3 of 7 recorded");
  assert.equal(fill("{a} {b}", { a: 1 }), "1 {b}");
});

test("a count takes the right word", () => {
  const uk = UI_TEXT.uk.gallery.versions;
  const forms = [1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 101, 111].map((n) => `${n} ${plural("uk", n, uk)}`);
  assert.deepEqual(forms, ["1 версія", "2 версії", "4 версії", "5 версій", "11 версій", "12 версій", "14 версій", "21 версія", "22 версії", "25 версій", "101 версія", "111 версій"]);
  const en = UI_TEXT.en.gallery.versions;
  assert.deepEqual([1, 2, 21].map((n) => plural("en", n, en)), ["version", "versions", "versions"]);
});

test("a page speaks the language picked on its switch, else the browser's, else English", () => {
  assert.equal(pickLang("uk", "en-GB,en"), "uk");
  assert.equal(pickLang("en", "uk-UA,uk;q=0.9"), "en");
  assert.equal(pickLang(undefined, "uk-UA,uk;q=0.9,en;q=0.8"), "uk");
  assert.equal(pickLang(undefined, "de-DE,de;q=0.9,uk;q=0.5"), "uk");
  assert.equal(pickLang(undefined, "de-DE,fr;q=0.5"), "en");
  assert.equal(pickLang("fr", ""), "en");
  assert.equal(pickLang(undefined, undefined), "en");
});

test("a date reads in the page's language", () => {
  const now = new Date(2026, 10, 2, 18, 0);
  assert.equal(when(new Date(2026, 10, 2, 14, 8).toISOString(), UI_TEXT.uk.gallery, now), "Сьогодні 14:08");
  assert.equal(when(new Date(2026, 10, 1, 9, 30).toISOString(), UI_TEXT.uk.gallery, now), "Учора 09:30");
  assert.equal(when(new Date(2026, 9, 20, 14, 8).toISOString(), UI_TEXT.uk.gallery, now), "20 жов 14:08");
  assert.equal(when(new Date(2025, 9, 20, 14, 8).toISOString(), UI_TEXT.en.gallery, now), "20 Oct 2025 14:08");
});

for (const lang of UI_LANGS) {
  const t = UI_TEXT[lang];

  test(`the video page in ${t.name}`, () => {
    const html = galleryHtml(lang);
    assert.match(html, new RegExp(`<html lang="${lang}">`));
    assert.ok(html.includes(`<title>${t.gallery.title}</title>`));
    assert.ok(html.includes(`value="${lang}" aria-label="${t.name}" checked`), "the switch shows this language");
    assert.ok(html.includes(t.theme.light) && html.includes(t.gallery.openFolder));
    if (lang === "uk") {
      for (const english of ["Open the folder", "Made on this computer", "Light</span>", "Show in folder"]) assert.ok(!html.includes(english), english);
    }
  });

  test(`the recording page in ${t.name}`, () => {
    const html = recorderPage(lang);
    assert.match(html, new RegExp(`<html lang="${lang}">`));
    assert.ok(!/\{\{\w+\}\}/.test(html), "a {{place}} is left");
    assert.ok(!html.includes("/* ui-text */") && !html.includes("/* lang-switch-script */") && !html.includes("<!-- lang-switch -->"));
    assert.ok(html.includes(`<span>${t.recorder.record}</span>`) && html.includes(`aria-label="${t.recorder.lines}"`));
    assert.ok(html.includes(JSON.stringify(t.recorder.status.stale)), "the script has the states");
    if (lang === "uk") {
      for (const english of [">Record<", ">Play<", "Go to the next line", "Your takes stay"]) assert.ok(!html.includes(english), english);
    }
  });
}
