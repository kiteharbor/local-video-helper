# Writing composition.html

`composition.html` is a template. The build fills in the timing, the data and the style, and
writes `.build/index.html`, which HyperFrames renders. Start from `starter/composition.html`: it
uses every `Motion` helper. For videos about development work (a table, a log, an HTTP call),
use the blocks (see "Blocks" below); the recipe in `AGENTS.md` section 6 sets the scenes. Once
`videos/` has finished videos, copy patterns from the one closest to the new topic.

## The contract

- In `<head>`, in this order: `assets/theme.css`, `assets/style.css`, `assets/gsap.min.js`,
  `assets/motion.js`. The build copies them, picks `style.css` from the chosen style, and sets
  `<html data-style="...">`. A video that uses blocks also adds `assets/blocks.css` and
  `assets/blocks.js` (see "Blocks").
- One root element: `<div id="root" data-composition-id="main" data-start="0"
  data-duration="__TOTAL__" data-width="1920" data-height="1080">`. The build writes the size
  of the video's format into it (see "Vertical videos").
- One clip per scene, with the scene letter from `narration.mjs`, and all its content in a
  `.stage` child:
  `<div id="sB" class="clip" data-start="__B_START__" data-duration="__B_DUR__" data-track-index="0"><div class="stage">...</div></div>`.
  The build fails if a placeholder is left. `Motion.flow()` moves the `.stage` between scenes;
  never animate the `.clip` itself.
- `<!--NARRATION_AUDIO-->` inside `#root`, after the scenes.
- In the script: `const DATA = __DATA__;` and `const T = __TIMING__;`, with the helpers
  `at("B2")` (start of line B2) and `dur("B2")` (its length).
- One paused GSAP timeline: `const tl = gsap.timeline({ paused: true })`, then
  `Motion.backdrop(tl, T)` and `Motion.flow(tl, T)`, then the scene animations, then
  `window.__timelines["main"] = tl; tl.seek(0);`.

## Motion helpers

`const M = Motion;` They read the style, so one composition looks right in every style.

| Helper | What it does |
| --- | --- |
| `M.backdrop(tl, T)` | The style's background layer behind every scene: light, grain, grid, logo, progress bar; in the lively style Kite Harbor's night sea (a lantern glow, fog, wisps, waves). It drifts in the lively style and in the rich finish. |
| `M.flow(tl, T)` | Scene changes for the whole video (blur, slide or zoom through the cut, by style) and chapter numbers. |
| `M.enter(tl, el, at, { from })` | An element enters. `from`: `"up"` (default), `"down"`, `"left"`, `"right"`, `"scale"`, `"none"` (fade only). A list enters in a stagger. |
| `M.revealWords(tl, el, at)` | Display text appears word by word: fade (business), rise (modern), slam (lively). |
| `M.mark(tl, el, at)` | A marker sweeps behind each `.mark` inside `el`. In text from data, write `**word**` and use `M.md(text)`. |
| `M.rule(tl, el, at)` | A line or bar draws from the left. |
| `M.count(tl, el, { to, at, decimals, suffix })` | A number counts up while the voice says it. |
| `M.swap(tl, outEl, inEl, at)` | Two groups swap inside one scene, with the style's cut. Make both groups `position: absolute; inset: 0`. |
| `M.color("--series-a")` | A colour of the current style, for JavaScript (bars, dots). |

## Blocks

Ready scene parts for videos about development work. A block fills an empty element with data from
`data.json`, and adds its animations to the timeline: each step starts on the narration line that
names it. The colours come from the style.

Add them in `<head>`, after `motion.js`:

```html
<link rel="stylesheet" href="assets/blocks.css" />
<script src="assets/blocks.js"></script>
```

Give each block an empty element with a fixed place and size, under the heading and above the
subtitle space, for example `left: var(--safe-x); right: var(--safe-x); top: 270px; height: 570px`.
The block takes its text size from that size, and starts at its top.

| Block | Data in `data.json` | Call |
| --- | --- | --- |
| Table | `{ "columns": ["Setting", "Value"], "rows": [{ "cells": ["Flag", "on"], "tone": "good" }] }` | `Blocks.table(tl, "#cTable", DATA.settings, { at: at("C1"), rows: ["C2", "C3"].map(at) })` |
| Terminal or log | `{ "label": "server log", "lines": [{ "text": "10:15:02 INFO ...", "note": "..." }] }` | `Blocks.terminal(tl, "#dLog", DATA.log, { at: at("D1"), lines: ["D2", "D3"].map(at) })` |
| HTTP call | `{ "request": { "method", "url", "headers", "body" }, "response": { "status", "headers", "body", "note" } }` | `Blocks.http(tl, "#bCall", DATA.call, { at: at("B1"), response: at("B2"), note: at("B3") })` |

- **Table:** 2 to 6 rows, up to 6 columns. A row slides in at its time and glows while the voice
  talks about it, until the next row with a time. `tone` (`good`, `bad`, `warn`, `info`) puts an
  icon before the first cell. A row without a time comes in after the row before it and does not
  glow.
- **Terminal:** up to 8 lines. Each line types in at its time. The line the voice talks about gets
  a band in its tone, the others dim a little (they stay readable: 3:1 contrast or more), and its
  `note` shows beside the window. The tone (`ok`,
  `info`, `warn`, `error`, `cmd`) comes from the level word (`INFO`, `WARN`, `ERROR`) or a prompt
  (`$`), unless `tone` gives one. Timestamps, levels, `key=` names, strings and IDs get colours.
  Only a line with its own time shows its note.
- **HTTP call:** the request comes in at `at`; when there is time before the response, it stays in
  the middle first. At `response`, a packet runs along the arrow and the response comes in. A
  `body` is an object (laid out as JSON) or text. Request body up to 12 lines, response body up
  to 8. When the windows are too tall for the element, the code gets smaller (down to 24 px),
  and then a long body is cut, with a last line such as "(10 more lines)".
- **When a block does not fit** its element at its smallest size, `check` shows a warning under
  "Runtime" (for example `Blocks.terminal: 12 lines do not fit #dLog`). Use fewer lines, or a
  taller element, or two scenes.
- In all text: `` `code` `` shows as code, and `**word**` is marked when its row, line or note
  comes in. `{itemId}` and `<what goes here>` in a URL or a body show as placeholders.
- `until` (table, terminal) ends the focus at that time; without it, the last row or line keeps
  it to the end of the scene. `size` sets the text size in px.

## Footage

The feature itself, on screen: a screen or game recording that plays in a frame (a phone, a
browser) while the voice explains it. The build cuts it to the narration, so the picture changes
when the voice does, whatever the voice's pace. In `data.json`:

```json
"footage": {
  "phone": {
    "src": "footage/tour.mp4",
    "how": "the command that records it again",
    "sound": true,
    "cuts": [
      { "line": "C1", "from": 2.0, "to": 4.2 },
      { "line": "D1", "from": 4.6, "to": 8.4 }
    ]
  }
}
```

- `src` is relative to the video's folder. `videos/*/footage/` is not committed: write in `how`
  the command that makes the recording again, and the build shows it when the file is missing.
- Each cut plays its part of the recording (`from` and `to`, in seconds) from the start of its
  line until the next cut's line starts. The first cut starts with its scene, and the last one
  runs to the end of its scene. A part shorter than its time holds its last frame, a longer one
  stops early. The cuts follow the narration order.
- A video with a second first line (`"hook": "B"`, an Instagram Trial Reel cut) can start a cut
  elsewhere for it: `{ "line": "A1", "from": 0.9, "fromB": 1.5, "to": 8.9 }`. The composition
  reads the same choice from `DATA.footage.<id>.cuts[0]` when it times what it draws on the take.
- `sound: true` keeps the recording's sound (game notes, a fanfare); without it the footage is
  silent. Set the level with `data-volume` on the video.
- The build writes `assets/footage-<id>.mp4` and fills `__FOOTAGE_<ID>_START__` and
  `__FOOTAGE_<ID>_DUR__` (the id in capitals). Put the video in `#root`, outside the scenes, so
  it stays while the scenes change around it. Only the video is timed: a timed element must not
  hold it, so the frame around it shows and hides with tweens.

```html
<div class="phone" id="phone">
  <video src="assets/footage-phone.mp4" data-start="__FOOTAGE_PHONE_START__"
    data-duration="__FOOTAGE_PHONE_DUR__" data-track-index="1" data-has-audio="true"
    data-volume="0.35" playsinline></video>
</div>
```

To find the cut times, make a contact sheet of the recording, for example every half second:
`ffmpeg -i tour.mp4 -vf "fps=2,scale=160:-1,tile=12x4" -frames:v 1 sheet.png`.

## Camera

A video read on camera: the user talks to a webcam, line by line, and the build cuts the takes
into one picture that follows the voice, with a jump cut at each line. In `data.json`:

```json
"voice": "recorded",
"camera": true
```

or, for another shape than the video's own frame (here a face in the lower half of a vertical
video, 1080 x 960), `"camera": { "aspect": "9:8", "width": 1080, "mirror": false }`.

- Record with `./video record <name> --camera`. Each take is the picture and the voice in one file,
  kept as recorded in `recordings/`. The page shows the line right under the webcam and marks the
  slice that a vertical video keeps.
- The build trims each take's voice as it trims any recorded take, and starts its picture at the
  same point, so the lips stay on the words. A line's picture runs on into the take's quiet end
  until the next line starts: a jump cut, never a frozen frame. Keep `pauses.gap` short (0.1 to
  0.2 s) for the usual talking-head pace.
- The build writes `assets/footage-camera.mp4` (no sound: the voice is the narration's) and fills
  `__FOOTAGE_CAMERA_START__` and `__FOOTAGE_CAMERA_DUR__`. Put it in `#root`, under the scenes,
  and draw the cards, the band and the subtitles over it:

```html
<video id="camera" src="assets/footage-camera.mp4" data-start="__FOOTAGE_CAMERA_START__"
  data-duration="__FOOTAGE_CAMERA_DUR__" data-track-index="1" muted playsinline></video>
```

- A line with no camera take yet (a draft before the recording) is black, and so is every line
  when the video is built with another voice.
- A vertical video keeps a 9:16 slice of a landscape webcam: from a 4K webcam that is 1215 pixels
  wide and sharp; from a 1080p one only 608, and soft. Then use a split frame (`"aspect": "9:8"`:
  the face in one half, the pictures in the other), or record on a phone.

## Motion rules

These come from HyperFrames' explainer guidance. They are what makes a video feel produced
instead of a slideshow.

- **Reveal on the voice.** At a scene start show only what the voice says first. Every further
  element enters on the line that names it, across the whole scene. Never put the whole canvas on
  screen in the first second and then freeze.
- **Smooth, not bouncy.** Long-tail eases (`power3.out`, `expo.out`). No `back`, `bounce` or
  `elastic` eases.
- **Hold still once the content is in.** Only the backdrop drifts. No breathing cards, no slow
  pan or push over content in the second half of a scene.
- **Vary the entrances.** Do not bring every element up from below. Mix directions and helpers,
  in order of importance: the element that moves first reads as the most important.
- **Cuts at speed.** `Motion.flow()` already makes scene changes velocity-matched. Inside a scene,
  use `Motion.swap()` instead of a plain fade.

## Animation must be seekable

The renderer jumps to each frame on the timeline. Anything that runs on the wall clock breaks.

- Animate only with tweens on `tl`. No CSS `transition` or `@keyframes`, no `setTimeout`,
  `setInterval` or `requestAnimationFrame`.
- Use `fromTo` for entrances, so the start state is defined at every seek.
- No `Date.now()`, no `Math.random()`. For variation, derive it from the element index.
- No network: no CDN scripts, no web fonts or images by URL. Put images in
  `videos/<name>/assets/` and use `assets/<file>`. Prefer SVG for diagrams.

## Layout

- With subtitles on the video (`"subtitles": true` or `--subtitles`), the lowest 240 px hold the
  subtitle box, the logo and the chapter number: keep the content above them. `./video check
  <name> --subtitles` finds an overlap.
- Frame 1920 x 1080. Safe area: 160 px left and right, 90 px top and bottom (`--safe-x`,
  `--safe-y`). The lower 90 px hold the chapter number, and the logo in a brand style. A
  vertical video has its own frame and safe area: see "Vertical videos".
- Video sizes, not web sizes: headlines 58 px and up, body 32 to 42 px, labels 24 px. Nothing
  under 24 px.
- Fill the frame: the main visual covers 40 to 60 percent of it. Anchor content to the left or
  to the top; avoid a small block floating in the middle.
- A heading with a caption goes into one `<div class="titlebar">`, so the caption moves down
  when the heading wraps. A heading alone can stay a plain `.heading`.
- Two focal points per scene, so the eye has somewhere to travel. A scene heading says the point
  ("The new build loads twice as fast"), not the topic ("Devices").
- Colours come from the style: `var(--accent)`, `var(--text)`, `var(--muted)`, `var(--good)`,
  `var(--bad)`, `var(--warn)`, `var(--info)`, and one colour per data series (`--series-a`,
  `--series-b`, `--series-c`). Never write a hex colour in a composition; it breaks the other styles.
- Numbers on screen must match the spoken numbers after rounding. Give each number a visual
  weight: a bar, a fill, a shape. No pie charts, no gridlines, no legends you can avoid.
- The last scene shows the source: system, metric, scope, period and sample size.

## Vertical videos

For TikTok, Instagram Reels, YouTube Shorts and X: `./video new <name> --format vertical` starts
the video from `starter/composition.vertical.html` and writes `"format": "vertical"` into its
`data.json`. The format belongs to the video, because its scenes are laid out for it: a
landscape composition does not become vertical by a flag. The build sets `<html
data-format="vertical" data-resolution="portrait">`, the viewport and the size of `#root`, so
HyperFrames renders 1080 x 1920, and the slides come out 9:16.

- Frame 1080 x 1920. The apps cover the edges with their own buttons and the caption, so the
  safe area is 80 px left (`--safe-x`), 140 px right (`--safe-right`), 220 px top (`--safe-y`),
  and the content stays above the lowest 420 px (`--safe-bottom`). With subtitles on the video,
  above the lowest 680 px (the subtitle line sits about two thirds of the way down).
- The logo and the chapter number move to the top edge; `.source` sits on the free band's edge.
- One column, top to bottom: position blocks with `left: var(--safe-x); right: var(--safe-right)`
  and a `top`. Two columns side by side are too narrow to read on a phone.
- Bigger type than in landscape: the eye is about as far from a phone as from a laptop, and the
  frame is shown at a third of its size. Headlines 72 px and up, body 40 to 48 px.
- Enter from below or in place (`from: "up"`, `"none"`, `"scale"`) more than from the side.
- Phone footage fills most of the frame: its default width is 920 px instead of 720 px.
- No chapter numbers: `M.flow()` leaves them out of a vertical video, which is a reel, not a
  deck.

## Checks

- `check` runs lint, a runtime check, layout, motion and WCAG contrast. Fix every error, and
  every layout and contrast finding.
- The warning `nested_structure_needs_subcomposition` is about the HyperFrames Studio timeline
  view. We do not use Studio, so you can ignore it.
- `snap <name> --transitions` saves frames just before, at and after every scene change.

## Videos about a game, for social networks

What we learned from rounds of feedback on short videos about our own games. A video for TikTok,
Reels or Shorts about a game is not a course or a company report: it is the game on screen, a
voice over it, and subtitles for people who watch without sound. `videos/example-git-tip/` is a
short one to copy from.

- **The game fills the frame,** or the tool it was made in (the editor, a profiler, the code). No
  slides, no cards of bullet points.
- **The picture shows what the voice names.** When the voice says "the fog moved to C++", the
  screen shows the fog (or that code), not any stretch of play. Record footage for each point:
  a scenario run, a screen recording, the editor. Random clips under a named change read as
  filler.
- **The footage never stops.** A cut shorter than its narration holds its last frame, and a game
  that stands still while a counter moves looks broken. Cut each part long enough, or cut to
  another clip.
- **Story:** the problem as a question to the viewer ("Does your game get slower with every new
  feature?"), "ours did too", what we did, the result, then follow us and a place to play (the
  beta). Keep the end short: the game's name and two lines, no boxes that look like buttons.
- **Hook and payoff:** the first second raises a question that only the end of
  the video answers, and the end does answer it. Watch time decides reach, and an open question
  is what holds it. Never open with the logo, a greeting or a title card.
- **One call to action, and make it a share:** ask for one thing at the end, not
  "like, follow and comment". A share to a named person works best: "Send this to someone who
  would play this with you" for a game of two. A silent clip (music,
  no voice) carries that ask as its only caption, one line in the top third for the whole clip.
- **A proven format, our own footage:** a structure that went viral for others
  (before and after, a satisfying loop, "how it started") filled with our game. The structure
  is borrowed, never the other video's frames or sound.
- **The first frame is the cover:** a profile's grid on TikTok,
  Instagram and Shorts is the channel's shop window, and it shows each video by its first frame.
  So every new video opens on a cover with three things: the topic in big capitals ("MY GAME
  HERO / IN HD, FOR FREE"), the hook picture itself (for a before and after, the subject split
  down the middle with BEFORE and AFTER labels on its two halves), and a small studio logo. Keep
  all of it inside the middle 3:4 of the frame (y 240 to 1680 in 1080 x 1920), which the grid
  shows. It is not a title card: the hook plays under the title for about 2.5 s. Save that frame
  as `<name>-cover.png` beside the MP4 for a network that takes a cover picture.
- **A before and after wipe crosses the whole frame:** hold the whole
  before for about a second, move the line from one edge to the other in 1.2 to 1.5 s, then hold
  the whole after; never stop at the middle and cut. Label the two sides BEFORE and AFTER, and
  draw the line from the same expression as the mask (in ffmpeg, an `overlay` whose `x` uses
  `t`: `drawbox` has no time, its `t` is the thickness, so a line drawn with it stands still
  while the mask moves).
- **Name the tool and where to get it** when a video teaches one: its name on screen for the
  whole line that introduces it (not a one-second flash), who makes it, whether it is free, and
  where to download it, and the voice says it too ("you can download it online for free").
- **Name the engine early** (Godot, Unity): a tip for one engine is no use to someone on
  another, so the viewer should know in the first seconds.
- **Keep the bottom free of anything that matters:** the app's caption and
  buttons cover the lowest 420 px and the right 140 px (the safe area above). A game's own HUD
  at the bottom of its screen ends up under them: crop the footage, or show that HUD only where
  it lies above the line. When a person speaks to camera, the eyes go to the lens.
- **One subtitle, in the lower middle, two or three words at a time** (about two thirds of the
  way down, above the lowest 680 px, never in the lowest quarter). A vertical video with subtitles
  shows a short piece of the sentence in heavy rounded capitals, the word being said in yellow
  and the video's key words in blue (`"highlight": ["fog", "C++"]` in `data.json`). The build
  does this. Do not add plates that repeat what the voice says: two texts at once is the thing
  viewers hate most.
- **Little text on top:** one number or label above the game at most (an fps counter, a score),
  large and sharp. Draw it; an enlarged crop of the game's own small counter is blurry.
- **No dates** and other details nobody watches for. Numbers stay honest: from a real run, said
  as measured.
- **Before the render, the person who asked for the video approves the script and what is on
  screen, scene by scene.** When they will record the voice themselves, render without it first.

### What the reference reels do

Three reels we took as the look to follow (a tree generator in 26 s, a grass shader in 32 s,
"this water is lying to you" in 41 s). What they share:

- **Short:** 25 to 40 seconds, a new picture every 1 to 3 seconds. Each sentence is one claim,
  and the picture proves that claim while it is said: "you can choose any colour" while the
  colour changes, "it grows into the clouds" while the branches grow. A list of points without
  a demonstration of each is what to avoid.
- **A hard limit of 50 to 60 seconds:** the voice speaks briskly, and slows down only where the picture shows off a
  model or a result for the viewer to take in; a pause or a slow cut is never added elsewhere. A
  script that does not fit loses a scene, it is not read slower or faster than that.
- **The mechanism made visible:** the inside of the work, step by step in the order the voice
  tells it: a plain neutral stage (a grid floor and a dark backdrop, debug shapes), or the editor
  itself (the shader graph, the curve, the spline's debug line, the wireframe, the particle
  system), cut in for a second or two as the proof of what the voice just said. The finished,
  pretty result opens and closes the video.
- **Captions only:** no titles, labels or cards besides the subtitles. One to three words at a
  time, in heavy capitals with a dark edge and no box, the spoken word picked out in colour, key
  words in a second colour, and once a video at most one word punched in a red box ("FAKE"). They
  sit on a calm part of the frame, away from the subject, between a third and two thirds of the
  way down; never in the lowest quarter, which the app covers.
- **Before and after** as a wipe: a thin glowing line sweeps across the frame, the old look on
  one side and the new on the other.
- **The end:** the name or logo and one line on where to get it, over the blurred last shot.
- **The hook** is the first sentence: a surprising fact about the thing on screen ("Every tree in
  my game starts as invisible clouds", "This water is lying to you"), not a greeting.

## Lessons from earlier videos

- Content near the right edge collides with labels at the end of an axis. In one chart video the
  axis stops at 1510 px so the counters fit.
- A chart axis needs a cap for outliers. Show them at the edge with a "6 s+" label, not off screen.
- Dots built from quantile anchors look real and stay honest when the anchors pass through the
  real p50, p75 and threshold share.
- A group that moves must be `position: absolute; inset: 0`, or its children jump when it gets a
  transform.

## Reference

`node node_modules/hyperframes/bin/hyperframes.mjs docs <topic>`, offline. Topics:
`data-attributes`, `gsap`, `compositions`, `rendering`, `troubleshooting`.
