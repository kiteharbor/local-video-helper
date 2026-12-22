# Video helper

Short narrated videos that explain one idea: a new feature, a pull request, a process, a metric,
a tip for social networks. Open this folder in your editor, say in the AI chat what the video is
about, and the assistant does the rest: it sets up the tools, asks a few questions, writes the
scenes, and opens a page where you watch the result. Everything runs on your own computer.

![Frames of the two example videos: a pull request summary for testers and a vertical tip](docs/images/examples.jpg)

- **Local.** Video, voice and rendering run on your computer. No cloud service, no account, no
  upload, and HyperFrames telemetry is off. A cloud voice is there only if you choose it.
- **Nothing to install first.** You need only the editor. The tool fetches what it needs into
  this folder, with no admin rights.
- **Your choice of voice.** Your real voice, read line by line on a recording page that plays the
  AI take of each line first, to copy its intonation, and shows where yours differs. Or a voice
  model on your own computer: six ready voices, or your own voice cloned from a 20-second
  recording. Or an ElevenLabs voice with your own API key. Or no voice.
- **Styles.** Modern (light and clean), Business (calm, dark) and Lively (bold). One video renders
  in any style, and you can compare a few drafts side by side.
- **Subtitles.** Every render writes the narration as a subtitles file next to the MP4, so the
  player's CC button can show it. On request, the subtitles are drawn on the video itself, for
  people who watch with the sound off.
- **Compact or rich.** A compact file (about 10 MB per 90 seconds) to share in chat, or a rich one
  with more motion and texture at 60 fps, when size does not matter.
- **Video, slides or a page.** Besides the MP4: PowerPoint slides with editable texts that build
  click by click, and one HTML file that plays in any browser and presents step by step.
- **Videos about development work.** A pull request summary for testers (`/pr-video`), a code
  review (`/code-review-video`), or a document explained (`/doc-video`). The assistant takes the
  facts from the PRs and the code, and changes nothing there. Ready scene blocks show an endpoint
  call, a table and log lines that type in as the voice names them.
- **Footage.** A screen or game recording plays in a frame, and the build cuts it to the
  narration, so the picture changes when the voice does.
- **Reviewable.** A video is plain files: a brief, the facts with sources, the narration, and one
  HTML page. A colleague reviews it like code and renders it again with new numbers.

## Quick start

You need **VS Code with GitHub Copilot** (signed in with your GitHub account) or **Cursor**.
Other coding agents that read `AGENTS.md` work too.
Nothing else: no Git, no Node.js, no Python.

1. On this repo's GitHub page, click **Code**, then **Download ZIP**, and unzip it, for example
   into `Documents`. If you use Git, clone the repo instead.
2. In the editor, click **File > Open Folder** and pick the unzipped folder. When the editor asks
   whether you trust the authors, click **Yes**.
3. Open the chat (in VS Code: **Ctrl+Alt+I**, on a Mac **Ctrl+Cmd+I**), choose **Agent** mode,
   and pick a strong model, not "Auto" ([why](docs/models.md)). Then write what you need, for
   example: *"Make a video that shows how the new puzzle game works, for the testers."* Or type
   `/new-video`. In VS Code, `/new-video` also picks a strong model by itself. For a small change
   later (a word, the voice, a new render), `/edit-video` uses a lighter model, for less.
4. The first time, the assistant sets up the tools on your computer: about 800 MB of downloads,
   5 to 10 minutes. If the editor asks to run a command, click **Allow**.
5. It offers the choices (voice, style, file size, one version or several, length), agrees the
   story with you, builds the scenes, checks the frames, and renders. Your browser then shows a
   page with a player for each version, the folder where the videos are, and a **Show in folder**
   button for each file. The next videos show in the same browser tab.
6. Each video also comes as PowerPoint slides (texts you can edit, one build per click, the
   voiceover in the speaker notes) and as an interactive page: one HTML file that plays the video
   in any browser and has a Present mode, one step per click. The buttons are on the video page.
7. After each video, the assistant asks what to make better and suggests one thing you have not
   tried yet. The video page shows these ideas too.

**To update:** the assistant checks for a new version (at most every 6 hours), tells you what it
brings, and installs it with `./video update` when you say yes. Your videos, voices and the tools
in `.local` stay. Then start a new chat, so the assistant knows the new features. What changed in
each version is in [CHANGELOG.md](CHANGELOG.md).

Without Git on your computer, the tool cannot see new versions by itself. Download the ZIP again
and tell the assistant where it is, for example: *"update from the ZIP in my Downloads"*. It runs
`./video update --from <the ZIP file>`.

## Examples

Two finished videos come with the tool, as plain files you can copy and change:

| Video | What it shows |
| --- | --- |
| [`videos/example-pr-summary/`](videos/example-pr-summary/) | A pull request summary for testers, about 2 minutes, landscape, Modern style: the flow in boxes, the new endpoint, what to set up, the log lines and the edge cases. The pull request is made up. |
| [`videos/example-git-tip/`](videos/example-git-tip/) | A 26-second tip for TikTok, Reels and Shorts, vertical, Lively style, with subtitles drawn on the video: a cover on the first frame and a terminal. |

To watch one, ask the assistant to render it: it sets up the tools first if they are missing. By
hand, set them up once with `./video doctor --fix` (about 800 MB of downloads, 5 to 10 minutes),
then run `./video render example-git-tip` (about two minutes on a laptop). The rendered files of
both are also on the [latest release](https://github.com/kiteharbor/local-video-helper/releases/latest).

## By hand

In a terminal in this folder (PowerShell, Git Bash, macOS or Linux; in cmd, type `video` instead
of `./video`). If macOS or Linux says "permission denied" (a ZIP download loses the executable
flag), type `sh video` instead of `./video`, or run `chmod +x video` once. On a new computer,
run `./video doctor --fix` first: the voice, render and export commands need the tools it
fetches (about 800 MB, 5 to 10 minutes).

```bash
./video status                 # what is ready, whether a new version is out, ideas to try
./video update                 # install the newest version (--check only looks)
./video update --from <the ZIP file>   # without Git: update from a new ZIP download
./video doctor --fix           # fetch what is missing (--clone adds voice cloning)
./video voices --audition      # out/voice-audition.mp3: six voices, one sentence each
./video voices --say "The GDScript code runs."   # out/voice-test.mp3: test how a word sounds
./video voices --say "Hello." --voice elevenlabs:<voice id>   # a cloud voice, key in ELEVENLABS_API_KEY
./video styles                 # modern, business, lively
./video new my-topic           # start videos/my-topic/ from the starter
./video record my-topic        # read the narration yourself on a local page, with the AI take to copy
./video check my-topic         # lint, runtime, layout and contrast checks
./video snap my-topic          # still frames and contact sheets, no render
./video render my-topic        # out/my-topic/<style>-<voice>.mp4 with its slides and page
./video render my-topic --finish rich                 # more motion, 60 fps, bigger file
./video render my-topic --subtitles                   # the narration drawn on the video
./video render my-topic --styles modern,lively --draft   # versions to compare
./video export my-topic        # slides and page again, for a video rendered before 0.3.0
./video gallery                # open the video page again
```

## How a video is made

```text
videos/<name>/
  brief.md          who it is for, the one thing to remember, the story
  data.json         numbers and facts with sources; voice and style if chosen
  narration.mjs     the voiceover, one line per beat
  composition.html  the scenes: HTML, CSS and a GSAP timeline cued to the narration lines
```

The build voices each narration line (or takes your recording), sizes each scene to its lines,
applies the style, and fills the timing into the composition. HyperFrames renders the page frame
by frame in headless Chrome, and FFmpeg encodes the MP4 with the voice.

`./video new <name>` copies `starter/`: three scenes that use every motion helper.

## Docs

- `AGENTS.md`: the guide the assistant follows (Copilot, Cursor and other agents read it)
- `docs/authoring.md`: how to write scenes, the `Motion` helpers, the motion rules
- `docs/narration.md`: how to write the voiceover, and the four voice options
- `docs/mcp.md`: MCP servers that help
- `docs/models.md`: which AI model to pick, what it changes and how many tokens a video uses
- `docs/setup.md`: what the tool fetches, privacy, editors and troubleshooting
- `docs/architecture.md`: how every part works, the traps we hit, and how another team can build
  a similar tool

## Status

We build and use this tool for our own videos at [Kite Harbor Games](https://kiteharborgames.com).
It is shared as it is: issues and ideas are welcome, answers may take a while.

## License

The tool is [MIT](LICENSE). Its pages wear Workbench UI, Kite Harbor's own look for its tools: the
copy in `tools/ui/workbench-ui/` is under the same MIT license. The recording page's take
preparation (`tools/ui/recorder/audio.js`) is adapted from Kite Harbor's
[godot-content-kit](https://github.com/kiteharbor/godot-content-kit), also MIT.
What the tool fetches onto your computer keeps its own license:
HyperFrames, Apache-2.0. Kokoro-82M and kokoro-onnx, Apache-2.0 and MIT. Chatterbox, MIT. GSAP,
the GSAP standard license (free, also for commercial use). PptxGenJS and JSZip, MIT. Puppeteer,
Apache-2.0. The Inter and Nunito fonts, SIL OFL 1.1. Node.js, MIT. uv, Apache-2.0 or MIT. FFmpeg,
LGPL or GPL, used as a separate program.
