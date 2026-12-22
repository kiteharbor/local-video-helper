# Setup and troubleshooting

You need only the editor: VS Code with GitHub Copilot, or Cursor. `./video status` shows what is
ready, `./video doctor --fix` fetches what is missing, and `./video doctor --fix --clone` adds the
voice-clone engine. The assistant runs these for you. This page lists what gets fetched, and what
to do when something fails. (In cmd, type `video` instead of `./video`.)

## What the tool fetches

Nothing needs admin rights, and nothing is installed system-wide. Each download is checked
against the checksum its publisher posts.

| What | Why | Where | Size |
| --- | --- | --- | --- |
| Node.js (portable, current LTS) | Runs the tools and HyperFrames. Fetched by `./video` on its first run when there is no Node.js with the fix for CVE-2026-111497 (22.23.4, 24.22.1, 26.12.1 or newer), and again when the portable one has no fix. | `.local/node` | 30 MB |
| npm packages | HyperFrames, GSAP, the Inter font, PptxGenJS for the slides | `node_modules` | 125 MB |
| FFmpeg (portable) | Encodes the video, cleans up recordings. Skipped when FFmpeg is on PATH. | `.local/ffmpeg` | 100 MB download, 200 MB on disk |
| uv and Python 3.12 | uv makes the Python environments and brings its own Python. | `.local/uv`, `.local/python` | 40 MB |
| Voice packages | kokoro-onnx and soundfile, for the ready voices | `.local/venvs/kokoro` | 40 MB |
| Voice model | Kokoro and its voices | `~/.cache/hyperframes/tts` | 340 MB |
| Chrome for rendering | Captures the frames (headless) | `~/.cache/puppeteer` | 150 MB |
| Voice-clone engine (only with `--clone`) | PyTorch (the CUDA build on NVIDIA) and Chatterbox, and its model | `.local/venvs/chatterbox`, `~/.cache/huggingface` | about 9 GB |

After that, everything works offline. To remove it all, delete this folder, and the
`hyperframes` and `puppeteer` folders in `~/.cache` (on Windows `~` is `C:\Users\<you>`).

## Privacy

- HyperFrames sends anonymous usage telemetry by default. `./video` turns it off for every
  command (`HYPERFRAMES_NO_TELEMETRY=1`, `DO_NOT_TRACK=1`), and `doctor --fix` turns it off for
  HyperFrames commands run by hand too.
- `snapshot` can send frames to Gemini when `GEMINI_API_KEY` is set. `snap` always passes
  `--describe false`.
- Voices run locally; narration text and recordings do not leave the machine.
- The recording page and the video page listen on 127.0.0.1 only, answer only pages they served
  themselves, and serve only files from `out/` and the pages' own look from `tools/ui/`. The
  pages load nothing from the internet. The video page server stops after 30 minutes without a
  request.

## Working in the editor

- **GitHub Copilot (VS Code):** use Agent mode. `.vscode/settings.json` turns on `AGENTS.md` and,
  once you trust the folder, lets the assistant run the safe `./video` commands without asking
  each time. Fetching tools (`doctor --fix`) still asks. `/new-video` and `/voice` are ready-made
  prompts.
- **Cursor:** the agent reads `AGENTS.md` and `.cursor/rules/`. `/new-video` and `/voice` are
  ready-made commands. Add `./video` to the agent's auto-run allowlist in the Cursor settings to
  skip the approval for each command.

## Problems

| Symptom | Cause and fix |
| --- | --- |
| A download fails with a certificate error | A company network that inspects HTTPS. The tool trusts the computer's own certificate store, so this usually works. If not, export the company root certificate to a `.pem` file and set `NODE_EXTRA_CA_CERTS` to its path. |
| `./video` says "running scripts is disabled" or "not digitally signed" | A company policy blocks PowerShell scripts, so Node.js cannot be fetched. Install Node.js LTS from the company software portal, then run `./video` again. |
| `./video` says "permission denied" (macOS, Linux) | The ZIP lost the executable flag. Run `sh video status` once, or `chmod +x video`. |
| `'.' is not recognized` | That is cmd. Type `video status` there, or open a PowerShell terminal. |
| `npm install` hangs with TLS retries | The npm config of another folder applies (an internal registry with its own `cafile`). Run it from this folder. If it still fails: `npm install --registry=https://registry.npmjs.org/`. |
| `npm warn allow-scripts ... esbuild` | npm 11 blocks install scripts by default. Nothing here needs that script. |
| The first voice line is slow | Kokoro loads its model for each line, about 5 to 8 seconds per line. Lines are cached afterwards. |
| The recording page says "No microphone access" | Allow the microphone for 127.0.0.1 in the browser's address bar, then press Record again. |
| The video page does not load | Its server stopped (30 minutes without use, or a restart). Run `./video gallery`, or ask the assistant to show your videos. |
| `check` warns `nested_structure_needs_subcomposition` | A Studio timeline hint. Ignore it. |
| `status` says it could not check for updates | The computer is offline, or cannot reach github.com (a proxy or firewall). The check needs no account and never asks for a password. When github.com is reachable again it works by itself; until then, update from a ZIP: download it from the repo's GitHub page and run `./video update --from <the ZIP file>`. |
| `update` says "git pull did not work" | Your copy has commits or changes that main does not have. Ask the assistant to look at `git status` with you; nothing was changed. |