import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFormat, checkFormat } from "./formats.ts";

const page = `<!doctype html>
<html lang="en" data-resolution="landscape">
  <head><meta name="viewport" content="width=1920, height=1080" /></head>
  <body><div id="root" data-composition-id="main" data-start="0" data-duration="10" data-width="1920" data-height="1080"></div></body>
</html>`;

test("vertical writes the portrait frame into the page", () => {
  const html = applyFormat(page, checkFormat("vertical"));
  assert.match(html, /<html lang="en" data-format="vertical" data-resolution="portrait">/);
  assert.match(html, /content="width=1080, height=1920"/);
  assert.match(html, /data-width="1080" data-height="1920"/);
});

test("landscape keeps the page as it was, with the format named", () => {
  const html = applyFormat(page, checkFormat("landscape"));
  assert.match(html, /<html lang="en" data-format="landscape" data-resolution="landscape">/);
  assert.match(html, /data-width="1920" data-height="1080"/);
});

test("an unknown format names the ones there are", () => {
  assert.throws(() => checkFormat("square"), /Formats: landscape, vertical/);
});
