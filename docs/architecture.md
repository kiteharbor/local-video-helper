# Narrated video maker: how it works

A local tool that makes short narrated explainer videos (an architecture, a flow, a metric, an
onboarding topic). A user opens the repo in an AI-enabled editor, describes the video in the
chat, and the assistant does the work: it sets up the tools, asks a few questions, writes the
scenes, checks them and renders an MP4. This document describes every part: for the people who
maintain the tool, and for other teams that want a similar tool for their own topics.

## 1. Goals

| Goal | What it means in the design |
| --- | --- |
| Only the editor is needed | No Git, Node.js, Python or FFmpeg up front, and no admin rights. The tool fetches portable copies into one folder in the repo. |
| The AI leads | An instruction file tells the assistant what to check, which options to offer, and how to make and verify a video. The user answers questions. |
| Local and private | Voice, rendering and preview run on the computer. Telemetry of every library is off. Nothing is uploaded. |
| Reviewable | A video is four plain text files. A colleague reviews them like code and renders again with new numbers. |
| One video, any look | Scenes use shared motion helpers and style tokens, so the same video renders in any style. |

## 2. The big picture

```text
 User
  |  "Make a video about X for new developers"
  v
 AI chat in the editor (Copilot, Cursor)  <-- reads AGENTS.md (+ editor pointer files)
  |  runs ./video <command> in the terminal, writes files in videos/<name>/
  v
 ./video (video.cmd on Windows)  --first run-->  tools/bootstrap: portable Node.js into .local/
  |
  v
 tools/video.ts (one CLI, TypeScript that Node.js runs as it is)
  |-- doctor:  portable FFmpeg, uv + Python, voice packages, voice model, headless Chrome -> .local/
  |-- build:   narration -> one WAV per line -> timing -> filled HTML page in .build/
  |-- check:   lint, runtime errors, layout overlap, text contrast
  |-- snap:    still frames + contact sheets for the assistant to look at
  |-- render:  headless Chrome steps the animation frame by frame, FFmpeg encodes MP4
  |-- export:  the same version as one HTML page with a player, and as PowerPoint slides
  '-- gallery: local web page with a player for every version
```

## 3. Building blocks

| Part | What it does | Technology |
| --- | --- | --- |
| Renderer | Turns an HTML page with a paused GSAP timeline into frames and an MP4 | [HyperFrames](https://www.npmjs.com/package/hyperframes) (Apache-2.0): headless Chrome plus FFmpeg |
| Animation | Timelines, eases, staggered reveals | GSAP 3 |
| Ready voices | Text to speech, fast, works on any computer | Kokoro-82M through `kokoro-onnx` (CPU), called by `hyperframes tts` |
| Voice clone | Speaks in the voice of a 15-30 s sample | Chatterbox (`chatterbox-tts`, MIT) with PyTorch, on an NVIDIA GPU or Apple silicon if there is one |
| Own voice | The user reads each line on a local page, after hearing the AI take of it | Browser `MediaRecorder` + a small Node HTTP server, cleaned with FFmpeg |
| Comparison with the AI take | Shows where a take differs from the AI take: pace, pauses, intonation, stress | Plain JavaScript in the page (`tools/ui/recorder/compare.js`): spectral features, a pitch track and dynamic time warping; no network, no model |
| Cloud voice (optional) | Speaks each line with an ElevenLabs voice, on the user's own key | `tools/lib/elevenlabs.ts`: Node's `fetch` to the text-to-speech API, `wav_24000`; the key only from `ELEVENLABS_API_KEY` |
| Slides | Writes the PowerPoint file; reads the page in headless Chrome | [PptxGenJS](https://www.npmjs.com/package/pptxgenjs) (MIT) and `puppeteer-core` (Apache-2.0), with the renderer's Chrome |
| Python environments | Isolated venvs, with a managed Python | `uv` |
| CLI | All commands, the build, the servers | TypeScript with strict types, which Node.js (22.23.4, 24.22.1, 26.12.1 or newer) runs by stripping the types: no framework, no build step. `tsc` only checks (`npm run check`) |
| Instructions for the AI | What the assistant does and in which order | `AGENTS.md` + `.github/copilot-instructions.md` + `.cursor/rules/*.mdc` |

## 4. Repository layout

```text
video, video.cmd            the entry points (sh and Windows batch)
tools/bootstrap/            node.ps1 and node.sh: fetch a portable Node.js
tools/video.ts              every command
tools/lib/                  env (paths, child environment), portable downloads, voices, styles,
                            text-to-speech engines, speech helpers, audio (FFmpeg), recording
                            server, gallery page and server, MCP discovery, the pages' look
                            (workbench.ts), the shapes the parts share (types.ts)
tools/recorder/index.html   the recording page
tools/player/               the player of the interactive page (export)
tools/ui/                   the mark (logo.png, the studio emblem), the copy of Workbench UI (workbench-ui/),
                            and the recording page's take preparation (recorder/audio.js), which the
                            page servers serve under /ui/
tools/tts/chatterbox_batch.py   speaks a batch of lines in the clone venv
shared/theme.css            the base look of every video
shared/styles/*.css         one file per style: colours, type, backdrops, motion tokens
shared/motion.js            Motion: style-aware animation helpers for compositions
shared/blocks.js, .css      Blocks: a table, a terminal or log window, an HTTP call
                            (shared/, starter/ and videos/ are the content of the videos:
                            JavaScript and CSS that the renderer's browser runs as they are)
shared/brand/, shared/fonts/    logos and fonts of a brand style (optional, none yet)
starter/                    the template for a new video
videos/<name>/              one folder per video (the four files below)
config.json                 team defaults: voice, style, finish, pauses
tsconfig.json               the type check of the tool's code (npm run check)
out/                        rendered videos (ignored by git)
.local/                     everything the tool fetched (ignored by git)
voices/                     voice samples for cloning (ignored by git)
```

## 5. A video is four files

| File | Content |
| --- | --- |
| `brief.md` | The audience, the one thing to remember, the sources, the length, and a story table: one row per scene with its one idea. The assistant shows the table and waits for a yes before it writes scenes. |
| `data.json` | Every number and fact with its source and period, plus optional `voice`, `reference`, `style`, `finish` and `pauses`. The scenes and the narration read numbers only from here. |
| `narration.mjs` | A function that returns `[scene, lineId, text]` rows, one idea per line, scenes in play order. It gets `data` and speech helpers. |
| `composition.html` | One `.clip` element per scene, with the scene's start and length as placeholders, and a script that builds the GSAP timeline with the `Motion` helpers. |

The narration file:

```js
export default function narration(d, { words, seconds, percent, decimal, letters }) {
  return [
    ["A", "A1", d.title],
    ["B", "B1", `It takes ${words(d.fact.value)} ${d.fact.unit}.`],
    ["C", "C1", d.takeaway],
  ];
}
```

The speech helpers turn numbers and abbreviations into words that every voice reads correctly:
`decimal(2.03)` becomes "two point zero three", `seconds(1674)` becomes "one point six seven
seconds", `percent(48.6)` becomes "forty-nine percent", `letters("TTI")` becomes "T T I". A build
check rejects a line with an em or en dash, because some voices read it badly.

The composition, in short:

```html
<div id="sB" class="clip" data-start="__B_START__" data-duration="__B_DUR__" data-track-index="0">
  <div class="stage">...</div>
</div>
<!--NARRATION_AUDIO-->
<script>
  const DATA = __DATA__;          // the numbers from data.json
  const T = __TIMING__;           // when each scene and each line starts, and how long it is
  const at = (id) => T.line[id].start;
  const dur = (id) => T.line[id].dur;

  // One paused timeline. The renderer seeks it frame by frame, so animate only through it.
  const tl = gsap.timeline({ paused: true });
  Motion.backdrop(tl, T);         // the style's backdrop layers
  Motion.flow(tl, T);             // moves each scene's .stage in and out
  Motion.enter(tl, "#bValue", at("B1"), { from: "none" });
  Motion.count(tl, "#bValue", { to: DATA.fact.value, at: at("B1") });
  Motion.revealWords(tl, "#cLine", at("C1"));
  Motion.mark(tl, "#cLine", at("C1") + dur("C1") * 0.6);

  window.__timelines = window.__timelines || {};
  window.__timelines["main"] = tl;
  tl.seek(0);
</script>
```

## 6. The build: from narration to a timed page

1. **Resolve the settings.** Voice, style and finish come from layers, later ones win: the team
   default (`config.json`), the user's choice on this computer (`.local/preferences.json`), the
   video (`data.json`), and the command line (`--voice`, `--style`, `--finish`). A voice the
   computer cannot use falls back to the team default with a warning.
2. **Voice every line.** One WAV per line. The voice gets the spoken text: the narration with the
   `pronounce` lists of `config.json` and `data.json` applied (`tools/lib/pronounce.ts`, whole
   words only, the longest form first); the subtitles and the other formats keep the written text.
   The file name is a hash of the engine settings, the reference sample (size and date) and the
   spoken text, so only changed lines are spoken again, also when a list changes. Numbers with 4
   or more digits get a warning: the voice reads them as one big number, so an ID needs
   `digits()`.
3. **Measure and time.** Each line starts after the one before it. With `lead`, `gap` and `tail`
   from `config.json` (0.4 s, 0.45 s and 0.9 s):

   ```text
   scene.start = t
   t += lead (+ start, before the first scene only)
   for each line:  line.start = t;  t += line.duration + gap
   t += tail - gap
   scene.duration = t - scene.start
   ```

   `start` (optional, 0 by default) holds the first line back, such as for a cover the video
   opens on. A silent video estimates each line at 2.5 words per second.
4. **Fill the page.** The build replaces `__<SCENE>_START__`, `__<SCENE>_DUR__`, `__TOTAL__`,
   `__DATA__` and `__TIMING__`, and puts one `<audio>` element per line (with `data-start` and
   `data-duration`) where `<!--NARRATION_AUDIO-->` is. A placeholder left without a value is an
   error. JSON goes into the page with `<` escaped, so a value cannot end the script.
5. **Cut the footage** (`data.json` "footage"), when a video has a recording: FFmpeg cuts each
   part to the time of its narration line, holds the last frame when the part is shorter, and
   writes one MP4 per footage. The build fills `__FOOTAGE_<ID>_START__` and `_DUR__`, and keeps
   the cut under a hash of the source, the cuts and the timing, so it is made again only when one
   of them changes. A render with footage extracts the frames as PNG, which keeps flat UI colours
   clean. A video read on camera (`data.json` "camera", `tools/lib/camera.ts`) gets one more
   footage, `camera`: each line's camera take, cut from where its cleaned voice starts (the start
   that the clean-up trims, measured with the clean-up's own filters, `trimmedLead` in
   `audio.ts`) until the next line cuts in, each part ending on a frame count so the picture never
   drifts from the voice; a line with no camera take is black.
6. **Copy the assets** (GSAP, the Latin and Cyrillic parts of Inter, theme, style, motion
   helpers, blocks, logos, the footage, the video's own assets) into `videos/<name>/.build/`, the
   folder the renderer reads.

So the scenes follow the voice: a slower reader gets a longer video, without a change to the
composition.

## 7. Look: styles, motion and finish

- **Styles** are CSS files with tokens (`--bg`, `--accent`, `--heading-size`, backdrop layers,
  grain). The page gets `data-style` and `data-finish` attributes on `<html>`.
- **Motion helpers** (`shared/motion.js`) read the style's motion preset: eases (power3 and expo,
  never bouncy), durations, distances, stagger. Helpers: `enter` (from a side, scale or none),
  `revealWords` (a line word by word as the voice reads it), `mark` (highlight a word), `rule`,
  `count` (a number counts up), `swap` (one state replaces another), `flow` (scene changes) and
  `backdrop`. A composition calls helpers instead of raw GSAP, so it renders well in every style.
- **Blocks** (`shared/blocks.js` and `blocks.css`) are larger parts built on the helpers: a
  table, a terminal or log window, and an HTTP call. A block fills an element with data from
  `data.json` and cues each row or line to a narration line. Its text size comes from the size of
  the element, not from a measure of the text, so a frame does not depend on when the fonts load.
  A focus that moves (the row that glows, the line that has the band) is a list of `fromTo`
  tweens that do not render when they are made, so every seek shows the right state. The typing
  of a terminal line is one tween of a CSS variable: each character shows once the variable
  passes its index. When the content does not fit at the smallest size, a block calls
  `console.warn`, which `check` lists under "Runtime"; the HTTP block first cuts a long body.
- **Doctrine** (from explainer best practice, written in `docs/authoring.md`): every element
  enters on its narration line, cuts match the speed of the motion, nothing moves when it has no
  reason, two focal points per scene, type sized for video, and a heading states the point.
- **Finish** sets the file: `compact` keeps calm backdrops still and encodes at CRF 21 and 30
  fps (about 10 MB per 90 s); `rich` lets every backdrop drift, adds texture, and renders at top
  quality and 60 fps (several times larger, twice the render time). Moving full-frame glows, not
  the grain, are what make a file large.

## 8. Verify, then render

| Command | What it does |
| --- | --- |
| `check` | Builds, then runs the renderer's lint, runtime and layout checks and a WCAG AA contrast check of every text. It must end with 0 errors. |
| `snap` | Builds, then saves a frame at the end of each line (or inside each scene change with `--transitions`) and contact sheets. The assistant looks at them for cut-off or overlapping text and for a picture that does not match the voice. |
| `render` | Renders `out/<name>/<style>-<voice>[-rich][-draft].mp4`, a poster JPEG and a details JSON (length, size, voice, style, date). `--styles a,b --voices x,y --finish compact,rich` renders several versions to compare. |

A render goes to a hidden file first. At the end, the old version moves aside and the new one
takes its name. If a player holds the old file locked, the new one gets the time in its name.

## 9. Voices in detail

- **Specs** name a voice everywhere: `kokoro:af_heart`, `clone:<name>`, `elevenlabs:<voice id>`,
  `recorded`, `silent`.
- **Cloud voice** (`elevenlabs:<voice id>`, `tools/lib/elevenlabs.ts`): the one voice that leaves
  the computer, and only when a video names it. `tts.ts` writes a job file (the lines and the
  settings, never the key) and runs the module as a child process with `NODE_USE_ENV_PROXY=1`, so
  Node's `fetch` goes through a network's `HTTPS_PROXY`. Each line is one request with the line's
  seed, asking for a 24 kHz WAV, so the take sits in the same cache as a local voice's and is
  spoken again only when its text or the settings change. Without `ELEVENLABS_API_KEY` the voice
  is "not available" and the build falls back to the team's voice.
- **Ready voices** run in a uv venv with `kokoro-onnx`; the model (about 340 MB) downloads once.
- **Recording page** (`./video record <video>`): the video page's server serves it at
  `/record/<video>/`, with the list of lines, so the video page and the recording page share one
  address and link to each other; the command waits for Done (`/record/<video>/api/done-at`).
  A voice sample (`record --sample`) belongs to no video and gets a server of its own. Space records and stops (twice on a
  line recorded before), P plays and pauses, the arrows move. The page prepares each take before
  it uploads it (`tools/ui/recorder/audio.js`, adapted from the editor of Kite Harbor's
  [godot-content-kit](https://github.com/kiteharbor/godot-content-kit), MIT): mono, the
  DC offset out, the silence at both ends trimmed, the loudness brought to about -16 dB, a 16-bit
  WAV; a take with no speech is not uploaded. It is uploaded with `PUT api/take/<id>` (relative to
  the page) and stored with the hash of the text it was read from, so a changed line shows "text
  changed, record again". The take it replaces moves to `recordings/history/` (the last five
  are kept), and `POST api/take/<id>/restore` swaps the newest of them back in. The page draws
  each take's waveform from the file and plays it from memory, so a click on the waveform seeks. FFmpeg cleans each take: a high-pass at 80 Hz, silence
  trimmed at both ends, and loudness normalised to -18 LUFS. Drafts render with missing lines in
  the default voice; a final render needs every line. On camera (`"camera"` in `data.json`, or
  `?camera` on the page's address, which `record --camera` opens) the page asks for the webcam
  up to 4K, shows it under the line (mirrored, with the slice a vertical video keeps marked), and
  records the picture and the voice together, H.264 first because most computers encode it in
  hardware. Such a take is uploaded as it was recorded (Chrome calls its H.264 file
  `video/x-matroska`, saved as `.mkv`), streamed to a part file first, marked `camera` in the
  index, and played back in the camera view; the build trims it, picture and voice together.
- **The AI take to copy, and the comparison with it.** A video read in the user's own voice is
  spoken by an AI voice first, so the recording page can play it. `referenceVoice` (`voice.ts`)
  picks the voice: `--voice`, the video's `"reference"` (`data.json`), its `"voice"`, the user's
  choice, the team default; the first that speaks (not `recorded`, not `silent`) and works on this
  computer, a voice passed over named in a warning. `video reference <video>` speaks the lines into
  `videos/<name>/.build/audio/`, the build's own cache (`lineFile` in `tts.ts` names a line's file
  by voice settings and text), so lines a build already spoke in that voice are reused and only new
  or changed lines are spoken. `record` runs it before it opens the page; the page's button runs
  it as a process of its own (`POST api/reference/make`) and polls `api/state`, whose `reference`
  holds the voice, how many takes are made and `making`, `failed` or `ready`, and each item's `ai`
  (when its take was made). `GET api/ai/<id>` serves the AI take. The page plays it before a
  recording when "Play the AI take before each recording" is on: the microphone is opened first,
  the take plays, and the recording starts 350 ms after its end (a press of Record skips the wait).
  After each take the page compares the two in the browser (`compare.js`, run on the decoded
  takes): both are brought to 16 kHz and trimmed to their speech; every 10 ms a frame gets its mel
  cepstrum, loudness and pitch (normalised autocorrelation, in semitones from the take's own
  median, octave slips folded back); dynamic time warping lines the takes up on the cepstrum, each
  take centred and scaled first so that two voices need not be alike, with pauses matched to
  pauses; the words of the text are placed on the AI take (the text split at its punctuation,
  tied to the AI's pauses, each phrase shared out by syllables), so no speech recognition is
  needed. For each word the two takes' length (without pauses), pitch level, pitch movement and
  loudness are compared, each against its own take, and a word is marked only for its one clear
  difference; at most about a third of a line's words are marked. Pauses the AI makes and the user
  does not (missing) and the reverse (extra) are marked between words. What it cannot do: tell a
  wrong word from a right one, or a different voice from a different reading in every case, so the
  page says it is a guide for the ear. `compare.test.ts` runs it on made-up voices (tones shaped by
  formants), each with one known difference put in.
- **Clone** (`./video record --sample <name>`, or `voice-add <file> --name <name>`): a 15-30 s
  sample becomes `voices/<name>.wav` (24 kHz, cleaned). The clone engine is optional, about 9 GB
  (PyTorch with CUDA where there is an NVIDIA GPU, Chatterbox and its model), and runs a whole
  batch of lines in one process, so the model loads once. Use only your own voice or the voice of
  someone who agreed.

## 10. The video page

A small Node HTTP server on 127.0.0.1 (no framework):

- serves the page, the files under `out/` and the page's look under `/ui/` (`tools/ui/`), and no
  path can leave those folders;
- answers only its own host and origin, so other web pages cannot call it;
- sends video in parts of at most 4 MB and closes the file at once (see the traps);
- `POST /api/reveal` opens Explorer or Finder with the file selected;
- the page polls `/api/version` and reloads itself when a new version appears, but never while a
  video plays;
- a server started by older code is replaced, on the same port, so an open page keeps working;
- it notes when a page last polled (`/api/seen`), and a new server takes that over. After a
  render, the command opens the browser only when no page polled in the last 75 seconds (a
  browser slows a hidden tab down to one poll a minute), so a new version shows in the tab that
  is open. A page that reloads in a hidden tab says "(new)" in its title;
- `POST /api/export` makes the slides and the interactive page of an older video (it runs
  `./video export` for that version), for the "Make slides and page" button;
- `POST /api/ui-lang` keeps the language picked on the page's switch (see below);
- it stops after 30 minutes without a request.

The page shows where the files are on the computer, and for each version the style, the voice,
the length, the size and when it was made, with buttons for its slides and its interactive page
(unless the video was rendered again after them). Above the videos, "Not tried yet" shows up to
three things that nobody has used on this computer yet, with the words to say in the chat
(`tools/lib/tips.ts`). The renders in `out/` tell which voices, styles and finishes were used;
the server notes when someone opens slides or a page (`.local/usage.json`).

**The look of the tool's pages.** The video page and the recording page wear Workbench UI,
Kite Harbor's own look for its tools: its stylesheet, its markup for the head, buttons,
panels, tags, facts, notices, toasts and dialogs, and its theme toggle, which keeps the choice
under `wb.theme`. A copy of its built files is in `tools/ui/workbench-ui/`, under this repo's MIT
licence, with the kit's version in the first line of each file, and nobody edits the copies.
`tools/lib/workbench.ts` puts the head, the mark and the theme toggle
into both pages. The pages are plain HTML with ES modules, with nothing to build. The player of
the interactive page takes only the kit's tokens, set on the player alone, so the video in the
page keeps its own look.

**The language of the tool's pages.** Both pages speak English or Ukrainian. Their words live in
`tools/lib/ui-text.ts`, one object per language in the same shape (`npm test` checks that no
word is missing and that the `{places}` match). A segmented switch in each page's head sends the
choice to `POST /api/ui-lang` on the page's own server, which keeps it in
`.local/preferences.json` (`uiLang`) for both pages, and the page draws itself again. Until
someone picks a language, a page follows the browser's `Accept-Language`, and English is the
fallback. The servers draw each page per request: the video page in `gallery.ts`, the recording
page by filling the `{{name}}` places of `tools/recorder/index.html` (`recorderPage` in
`recorder.ts`); the words the pages' scripts need go into the script as JSON. "Not tried yet"
takes each idea's Ukrainian words from `tips.ts`. The videos, their narration and the chat are not
part of this: the assistant writes them in the language the user asks for. A new language is a
new object in `ui-text.ts` and in `tips.ts`, and a new entry in `UI_LANGS`.

## 11. Versions and updates

`package.json` has the version, and `CHANGELOG.md` says what each version brings, in plain words
for users. `tools/lib/update.ts`:

- `status` checks for a new version at most every 6 hours (30 minutes after a failed check),
  cached in `.local/update.json`. A Git clone runs `git fetch` and counts the commits on main
  that it does not have. A ZIP copy on a computer with Git fetches main into `.local/update.git`
  and compares the versions. Git never asks for a password here (`GIT_TERMINAL_PROMPT=0`,
  `GCM_INTERACTIVE=never`, an empty `GIT_ASKPASS` and `SSH_ASKPASS` with `-c core.askPass=`,
  and the user's SSH command in batch mode: `-o BatchMode=yes`, or `-batch` for plink): when it
  would need one, the check says that it could not check, with the first line of Git's message.
  The askpass part matters in an editor: VS Code sets its own `GIT_ASKPASS` in its terminal,
  which would open a sign-in prompt.
  Without Git, the tool cannot see new versions, and says how to update from a ZIP.
- `status` also tells what is new since the version this computer last saw
  (`.local/seen-version.json`), once.
- `./video update` installs: `git pull --ff-only --autostash` for a clone on main; `git archive`
  of the fetched main for a ZIP copy; or the ZIP file that the user downloaded (`--from`). A ZIP
  update copies the new files over the folder, but never `.local`, `out`, `voices`,
  `node_modules`, or a video folder that is already here, and `config.json` keeps the team's
  values and only gets new keys (a changed pause would change every video's timing). A clone
  whose own changes conflict with the update stops after the pull and lists the files; the
  changes stay in the stash. Then it runs `doctor --fix` with the
  new code, prints what is new, and asks the user to start a new chat, because the assistant
  keeps the old `AGENTS.md` for the rest of a chat.
- `video.cmd` ends with `... & goto :end` and a label. cmd reads a batch file line by line while
  it runs; without the jump, an update that replaces `video.cmd` would make the running cmd
  continue at its old place in the new file.

## 12. Other formats: the interactive page and the slides

Each render runs this export for the version it made (`--no-export` skips it); `./video export`
does it for an older video. Every command that builds a video (`build`, `check`, `snap`,
`render`, `export`) writes the same `videos/<name>/.build`, and the video page server starts
exports too, so they take turns (`tools/lib/lock.ts`). The lock is a name that only one
process can listen on, and that the operating system frees when the process ends, also after a
crash: a named pipe on Windows (`\\.\pipe\video-helper.lock.<video>`), an abstract
socket on Linux, and on macOS one local port per video (from the name, 20000 to 39999; busy
means busy). Whether the lock is taken does not depend on the holder answering: a render blocks
its own process for minutes while HyperFrames runs. There is no fallback place, so a freed
place can never let a second command in. A notes file in `.local/locks` says which command
holds a video, for the waiting message only. A render waits up to 15 minutes for its turn, the
others 30 seconds, then say which command holds the video.

Export builds the version again with its style, voice and finish (the voice
comes from the cache, so nothing is spoken again) and cuts the narration out of the MP4 as one
MP3 track. A render saves a hash of its build (the page and `timing.json`) in its details file;
when the new build has another hash, the sources changed after the render, and `export` stops
and asks for a new render. Then:

**The interactive page** (`tools/lib/export-html.ts`, `tools/player/`). The built page gets every
stylesheet, script, font, image and the narration track inlined as data URIs, so it is one file
that works from a disk, a mail or a chat. The player does what the renderer does while it
records: it seeks the paused GSAP timeline, and shows each timed element only inside its time
window. The narration track is the clock, so picture and voice stay in step. The stage stays at
the video's size (1920 x 1080, or 1080 x 1920 for a vertical video, read from `#root`) and is
scaled into any window. It has two modes:

- Video: plays like a video. The previous and next buttons, the arrow keys and Page Up / Page Down
  go one scene back or forward; a click on the picture plays or pauses. Paused at the start of a
  scene (also before the first play), the stage shows the scene complete, as a video poster does.
- Present: full screen, with a short note on what to press, and the voice off, because the
  presenter talks. Each click, right arrow, Space or Page Down (what presentation clickers send)
  plays the animation of the next narration line and stops when its picture is complete; still
  moments between the animations are skipped, so a step takes a second or two. A click during a
  step finishes it at once. `M` turns the voice on, and then a step lasts until its line is said.
  The left arrow goes one step back, Esc leaves the mode and puts the voice back as it was.
  `#present` in the address starts in this mode.

For keyboards and screen readers: a focused button takes Space and Enter itself, the track is a
slider with its value as "0:42 of 1:35", and the arrows move a focused track by 5 seconds. The
controls stay visible while one of them has keyboard focus. A mouse click leaves no focus behind,
so the arrows go by scene again after it.

When is a line's picture complete? The player reads the composition's GSAP timeline. Each line
owns the animations that start from 0.45 s before it (before its scene, for a scene's first line)
up to that moment of the next line, because a scene starts to change a little before the voice
says why. Loops and runs longer than 8 s (a drifting backdrop, a progress bar) do not count. The
picture of a line is complete when its own animations have ended, and still before the next
line's begin. Present mode stops there, a paused scene shows the picture of its last line, and
the slide export takes its pictures there.

**The slides** (`tools/lib/export-pptx.ts`). Headless Chrome opens the interactive page with
`#capture` (no controls, stage at 1:1). For each narration line of a scene it seeks to the moment
when the line's picture is complete (see above) and reads every text: its box, font, size, weight, colour, letter spacing, line height and alignment, with each styled part
as a run. Then it makes those texts transparent and takes a JPEG picture of the rest. Unchanged
parts of two pictures are the same pixels, so a fade of the next picture over the last one shows
only what is new. One step after another stays on one slide while the texts it keeps stay in
place; when texts move or most of them change, the step starts a new slide. A slide is its
pictures, one PowerPoint text box per text (with the step where it shows and the step where it
goes), and the narration in the notes with a `[Click]` mark per step. PptxGenJS writes no
animations, so the export adds the `p:timing` XML (a fade per click) and a fade transition to each
slide with JSZip. One stage pixel is 1/144 inch and half a point, so the 16:9 slide matches the
stage. Inter maps to Segoe UI, which every Windows computer has. The video's progress bar is
hidden on the slides.

## 13. Zero-install bootstrap

- `./video` (sh) and `video.cmd` look for `.local/node`, then for a Node.js on PATH. Each must have
  the fix for CVE-2026-111497 (22.23.4, 24.22.1, 26.12.1 or newer): `tools/bootstrap/node-ok.cjs`
  decides, and `doctor` checks the same. A portable Node.js without the fix is downloaded again.
  Windows keeps a `node.exe` that runs (a video page server from before, say), so `node.ps1` moves
  the old folder to `.local/node-old-<time>`, and the next command deletes it. `tools/video.ts`
  runs no command on a Node.js without the fix, and a video page server on another Node.js is
  replaced, because its code version includes the Node.js release (`gallery-server.ts`).
  Without one, they download the current LTS Node.js zip or tarball, check it against the official
  `SHASUMS256.txt`, and unpack it into `.local/node`. `./video` also works in PowerShell (it
  finds `video.cmd`) and in Git Bash (there it uses the Windows Node.js and the PowerShell
  bootstrap).
- `doctor --fix` installs, in order: the npm packages (with the portable npm), FFmpeg (portable
  builds, checked against the publisher's SHA-256), `uv` (from its GitHub release, checked),
  the voice venv (`uv venv --python 3.12`, with a uv-managed Python, then `uv pip install`), the
  voice model, and the headless Chrome for rendering. `doctor --fix --clone` adds the clone
  engine.
- Every child process gets one environment: the portable tools first on PATH, telemetry off,
  the computer's certificate store trusted (Node `--use-system-ca`, `UV_SYSTEM_CERTS`), and uv's
  Python, cache and downloads kept in `.local/`.
- `status --json` tells the assistant what is ready, the voices, the styles, the videos, and the
  MCP servers configured in the editor. A first-run marker in `.local/` lets the assistant greet
  a new user differently.

About 800 MB the first time, 5 to 10 minutes. The renderer keeps its voice model and its Chrome in
the user's cache folder (`~/.cache`); everything else is in `.local/`.

## 14. The AI layer

`AGENTS.md` is the product's real interface. It tells the assistant to:

1. Run `./video status --json` before the first answer, and set up missing tools without asking
   (they are standard tools), saying in one line what it installs and how long it takes. Offer
   an update when one is out, and tell what is new after one.
2. Ask the user to check the chat model before it writes anything: a strong model for a new
   video, any model for small changes. In VS Code the Video Maker agent
   (`.github/agents/video-maker.agent.md`) sets the model instead: its `model:` line is a list,
   and VS Code uses the first one that the account has. `/new-video` and the recipe prompts run
   it, so most users never see the question. `/edit-video` runs the Video Editor agent
   (`.github/agents/video-editor.agent.md`) on a light model, for small changes. On a strong
   model, a small change gets a one-line hint, once per chat, that `/edit-video` costs less.
3. Show a numbered menu, each item with a default: topic and audience, material, voice (ready,
   clone, own recording, none), style, file (compact or rich), one version or several, length.
   Ask only what is still open; never render several versions unless asked.
4. Offer the MCP servers that fit the topic, by name (for example Jira for a ticket, a metrics
   server for numbers), and read nothing before the user says yes.
5. Write the brief, show the story table, wait for a yes; then the facts, the narration and the
   scenes; never invent a number (placeholders are marked as examples on screen).
6. Run `check` and `snap`, look at the frames, fix, repeat; then render and show the video page
   (the render makes the slides and the interactive page too). After each render: say what was
   made, ask two or three feedback questions and turn the answer into a change with a table
   (choppy motion to the rich file, a flat voice to the user's own voice, and so on), and offer
   one thing that the user has not tried yet. Users repeat what they did the first time unless
   someone shows them the other options.
7. Keep the rules: local only, no personal or secret data in a video, no AI attribution in
   commits.
8. For videos about development work, follow a recipe (`AGENTS.md` section 6): a pull request
   summary for testers, a code review, or a document explained. Each recipe has its scene order, and the facts come from the PRs and the
   code with commands that only read, with a fact checklist (deployment order, flag and default,
   endpoint, log event IDs, database fields, error paths, known limitations). The screen shows the
   exact names; the narration explains them. A request in the user's own words is matched to its
   recipe first (a PR, a code review, a document, or a small change to a video that exists), and
   the assistant says which one it uses.

Editor files point to it: `.github/copilot-instructions.md`, `.cursor/rules/*.mdc` with
`alwaysApply: true`, the Video Maker and Video Editor agents in `.github/agents/`, ready-made
prompts (`/new-video`, `/edit-video`, `/voice`, `/pr-video`, `/code-review-video`, `/doc-video`) in
`.github/prompts/` and
`.cursor/commands/`, and `.vscode/settings.json` with `chat.useAgentsMdFile` and an auto-approve
list for the safe `./video` commands (VS Code applies it only after the user trusts the folder;
installs still ask).

MCP discovery reads only server names from the editors' config files (VS Code user, profiles and
workspace `mcp.json`, Cursor `~/.cursor/mcp.json`), parses JSON with comments, maps each name to
the kind of material it can give, and never reads URLs, keys or tokens.

## 15. Privacy

- The renderer's telemetry is off for every command (`HYPERFRAMES_NO_TELEMETRY=1`,
  `DO_NOT_TRACK=1`) and globally after `doctor --fix`.
- The snapshot command never sends frames to a cloud model (`--describe false`).
- Do not install the renderer's own agent skills: they push work to cloud services.
- Voices, recordings and previews stay on the computer; both local servers listen on 127.0.0.1
  only. Voice samples and recordings are ignored by git.
- The one exception is a cloud voice the user picks (`elevenlabs:<voice id>`): the text of each
  narration line goes to ElevenLabs under the user's own key, which is read from the environment
  and never written to a file, a job file or a log.

## 16. A similar tool for another team

Another team can use this repo with its own styles and videos, or build its own tool on
the same parts. This is the order we recommend for a new tool:

| Step | Result | Effort |
| --- | --- | --- |
| 1 | `video` / `video.cmd` + portable Node.js bootstrap | half a day |
| 2 | `doctor` with portable FFmpeg, uv, the Kokoro venv, the renderer's Chrome | 1 day |
| 3 | The four-file video format, the build and the timing, one starter video | 1-2 days |
| 4 | `check`, `snap`, `render` around the renderer's CLI | 1 day |
| 5 | Styles and motion helpers; the team's look (colours, font, logo) | 2-3 days |
| 6 | `AGENTS.md` with the menu and the verify loop, plus the editor files | 1 day, then tune it on real users |
| 7 | The video page server | 1 day |
| 8 | Recording page and clone engine | 2 days |
| 9 | Export: the one-file page with its player, then the slides | 2 days |
| 10 | Test on a clean machine: no Node.js, no Python, a company network, Windows and macOS | 1 day |

Start with steps 1 to 4 and one hand-written video: if the render is right, the rest is
convenience.

## 17. Traps we hit

| Trap | Fix |
| --- | --- |
| A paused `<video>` in Chrome keeps the server's read stream open, so on Windows the next render cannot replace the file (EPERM), although it can rename it. | Serve ranges of at most 4 MB from memory and close the file at once; render to a hidden file and move the old one aside before the final rename. |
| A detached page server keeps running old code after an update. | The server reports a hash of the tool's code; the CLI replaces an outdated server on the same port. |
| Git Bash puts GNU `tar` first on PATH; it cannot read zip files ("Cannot connect to C:"). | Call `%SystemRoot%\System32\tar.exe` by its full path. |
| A company network inspects HTTPS; Node.js and uv do not trust the system store by default. | `--use-system-ca` for Node.js, `UV_SYSTEM_CERTS=1` for uv. |
| A system Python differs on every machine. | `UV_PYTHON_PREFERENCE=only-managed`: the same uv-managed Python everywhere. |
| A pipe in a test script hides a failed exit code. | Write output to a file, then check the exit code. |
| A lock file per video needs a way to take over the lock of a crashed process, and every way to take it over had a race: two waiters could both remove what they thought was stale. | A name that the operating system frees when the process ends: a named pipe, an abstract socket, or a port on macOS. |
| The first port lock (0.3.0) asked the holder to greet, and tried the next port when no greeting came. A render blocks its process with spawnSync, so an export took the next port and built during the render. A freed first port could also let a second command in. | Taken means taken, whatever the holder does, and there is only one place per video (0.3.1). |
| A wrapped heading covers its caption. | Put heading and caption in one block, so the caption moves down. |
| A drifting full-frame backdrop doubles the file size. | Keep calm backdrops still in the compact finish. |
| Editor MCP configs contain secrets. | Read only the keys of the server maps. |
| The slide export merged a chart legend into one text ("AlphaBeta"): its colour swatches are empty inline blocks. | An element with no text that has a size of its own splits the text around it. |
| An absolute highlight layer inside a heading (the `mark` helper) split the heading into two text boxes. | Elements with no text and absolute position are decoration: the text reads through them. |
| A `span` wrapper that groups loose text took the composition's `span` styles (a fixed width). | Group with a custom element (`hf-text`), which no stylesheet targets. |
| PowerPoint measures text a little wider than Chrome, so a text box that fits exactly wraps. | Each box gets some extra width, on the side away from its alignment. |
| Without the font installed, PowerPoint shows Calibri. | Map Inter to Segoe UI. |
| The player's buttons did nothing while it played: each frame put new icons into them, and a click whose target leaves the page between press and release is never sent. | Change an icon only when the state changes; the icons take no pointer events. |
| Pictures taken "a moment after the line" caught the next line's changes as they began: a chart 34 px into its slide-out, labels half faded out. On a slide they stayed that way. | Take the moments from the GSAP timeline: after the line's own animations, before the next line's. |
| A step whose texts move or mostly change cannot be one click on the same slide. | It starts a new slide; the slides fade into each other, so it looks the same in the show. |
| In Present mode a step waited for the whole narration line, 5 to 15 s, even with the voice off. People read it as "it jumps and stops". | Voice off while presenting; a step plays its animations only and skips the still moments. |
| The previous button went to the start of the current scene first, and the arrows jumped 5 seconds: people read both as "not working". | Buttons and arrows go scene by scene; paused at a scene's start, the stage shows the scene complete. |
| New versions came out, but nobody knew: the assistant had nothing to compare with. | `status` checks main and reports the update and what it brings; `AGENTS.md` makes the assistant offer it. |
| After an update, the assistant in the same chat did not know the new features. | It keeps the old `AGENTS.md` for the whole chat: `update` asks for a new chat, and `status` tells what is new in the next one. |
| The slides and the page existed only after the user asked for them. | Each render makes them. |
| Ten renders opened ten browser tabs. | The server knows when a page polled; the render opens a tab only when none is open. |
| Users repeated their first choices (30 fps, one voice, one style) and did not know the other options. | After each render the assistant asks for feedback, maps it to an option, and offers one thing not tried yet; the video page shows those ideas too. |

## 18. Licenses to check

HyperFrames: Apache-2.0. GSAP: the GSAP standard license. PptxGenJS and JSZip: MIT. Puppeteer: Apache-2.0.
Kokoro-82M and kokoro-onnx: Apache-2.0 and MIT. Chatterbox: MIT. uv: Apache-2.0 or MIT. Node.js: MIT. FFmpeg: LGPL or GPL, used as a
separate program. Inter font: SIL OFL 1.1.
