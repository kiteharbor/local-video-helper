# What is new

The assistant reads this file after an update and tells you what changed. Newest first.

## 0.23.1 (2026-12-22)

- The recording page: a take that cannot be saved says so instead of staying silent, a full disk or
  a locked file no longer stops the server, a press of Record while the browser asks for the
  microphone opens it once, long sessions with the camera keep less in memory, a narration line
  with `_` or `.` in its id can be recorded, and an earlier take comes back even when the newer
  one's file is gone.
- A spoken number between -1 and 0 keeps its "minus".
- `status` and `doctor` work when one video's `data.json` is broken, footage with no cuts says
  which footage it is, and a second render in the same minute no longer collides with the first.
- In videos, lists of elements from `querySelectorAll` now animate like a list, the backdrop's
  waves no longer run past the end, and two typed subtitles never show at once.

## 0.23.0 (2026-12-21)

- Record your own voice after hearing the AI's. `./video record <name>` now speaks the lines with an
  AI voice first (only lines that are new or changed), and the recording page plays the AI take of
  each line before you read it, so you can copy how it sounds. The option "Play the AI take before
  each recording" is on by default, the key A plays the AI take at any time, and a press of Record
  skips the wait.
- After each take the page shows where yours differs from the AI take: the pace, the pauses, the
  intonation and the stress, with the words that differ underlined, a graph of the two voices'
  pitch, and a click on a word plays the AI's word and then yours. It hears timing, pitch and
  loudness, not words, so it is a guide for the ear.
- Which AI voice: `"reference"` in a video's `data.json` (a voice spec like `"voice"`). Without it
  the video's own voice speaks, when it is a voice, else your choice or the team default. To
  re-record a video that an AI voice read first, set `"voice": "recorded"` and move the old voice to
  `"reference"`: the lines it already spoke are reused, nothing is spoken again.
- `./video reference <name>` makes the AI takes without opening the page, `record --no-ai` skips
  them, and the page has a button that makes them when they are missing.

## 0.22.0 (2026-12-19)

- Be in the video yourself: `./video record <name> --camera` turns the recording page into a
  teleprompter. The line shows right under your webcam, the camera view under it (with the slice
  a vertical video keeps marked), and each take is a video of you, up to 4K. Retakes, Restore and
  playback work as for the voice. With `"camera": true` in the video's `data.json`, the build
  cuts your takes into one picture that follows your voice, a jump cut at each line, with your
  lips on the words to the frame. How to place it in a scene: `docs/authoring.md`, "Camera".
- A take now streams to the disk as it uploads, so a long camera take never sits in memory, and a
  broken upload never replaces a good take.

## 0.21.0 (2026-12-18)

- A footage cut can start somewhere else in a video's second cut: with `"hook": "B"` in
  `data.json` (a Trial Reel with another first line), a cut's `fromB` is used instead of its
  `from`. The first line of that cut is often shorter, and the moment the voice names has to come
  sooner. Nothing changes for a video without `fromB`.

## 0.20.0 (2026-12-14)

- A scene can open on pictures before the voice: `"pauses": { "before": { "I1": 5 } }` in the
  video's `data.json` waits 5 seconds inside the scene of line `I1` before the line is spoken, for
  a montage or a moment with only music. `after` still adds a pause after a line.
- A video whose voice has settings (an ElevenLabs voice with its speed, for example) gets its
  slides and interactive page again after a render. Before, the export rebuilt it with the voice's
  default settings, found that the video had changed, and made neither; it could also speak the
  lines again.

## 0.19.0 (2026-12-14)

- A cloud voice, if you want one: an ElevenLabs voice with your own API key. Put the key in the
  `ELEVENLABS_API_KEY` environment variable and set the voice to `elevenlabs:<voice id>` (the id
  is in your ElevenLabs voice library), or tell the assistant "use my ElevenLabs voice". Only the
  narration's text goes to ElevenLabs, and only lines that changed are spoken again. Everything
  else stays on your computer, and the local voices work as before.

## 0.18.0 (2026-12-14)

- Two example videos to copy from. `example-pr-summary` is a pull request summary for testers
  (landscape, about 2 minutes): the flow in boxes, the new endpoint, two tables and the log
  lines. `example-git-tip` is a 26-second vertical tip with subtitles drawn on the video and a
  cover on its first frame. Ask the assistant to render one, or to make yours from it.
- The tool has a license, MIT (`LICENSE`), and a security policy (`SECURITY.md`).
- Updates come from the repository named in `package.json`, so a copy updates from where it came
  from.
- On macOS and Linux, a fresh clone runs `./video` without `sh` in front of it.

Earlier versions were not public.
