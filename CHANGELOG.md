# What is new

The assistant reads this file after an update and tells you what changed. Newest first.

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
