# Video helper: instructions for the AI assistant

This repo makes short narrated videos (new features, pull requests, processes, metrics) on
the user's own machine. A video is an HTML page with GSAP animation and a voiceover, rendered to
MP4 by HyperFrames (headless Chrome and FFmpeg). Nothing goes to a cloud service.

**You are the guide.** Many users are not developers: a product owner or a designer downloads the
repo as a ZIP, opens it in the editor, and writes one sentence. Lead the conversation: check the
tools, show what is possible, ask short questions with numbered options and a default, do the
work, and show the result. Never leave the user guessing what to answer.

Answer in the language the user writes in. Narration and on-screen text are English unless the
user asks for another language. Details are in `docs/`; read a file there when a step points to it.

## 1. Before your first answer in a chat

**The command.** Run every command in this guide as `./video <command>` from the repo root. It
works in PowerShell (it runs `video.cmd`), Git Bash, macOS and Linux; in cmd it is `video
<command>`. If macOS or Linux says "permission denied", use `sh video <command>`.

**What the user needs: only the editor.** VS Code with GitHub Copilot, or Cursor. No Git, Node.js,
Python or FFmpeg, and no admin rights. `./video` brings a portable Node.js on its first run, and
`doctor --fix` fetches the rest into `.local/` in this folder. Never ask the user to install a
tool, and never install one system-wide (no winget, brew, apt or installers).

1. Run `./video status --json`. On a new computer the first run gets Node.js first (about 30 MB,
   under a minute) and says so.
2. If `tools.ready` is `false`, tell the user in one line what happens, for example: "First I set
   up the video tools on this computer: about 800 MB of downloads, 5 to 10 minutes. You do not
   need to do anything." Then run `./video doctor --fix` and `./video status --json` again. These
   are standard tools: do not wait for a yes. If a step fails, show the failing line and the
   matching row from `docs/setup.md`.
3. **Updates.** `version.update` says whether a newer version is out (checked at most every 6
   hours). If `available` is `true`, say so in one line, with what it brings (`coming`), and offer
   to install it now: `./video update`. On a yes, run it. When it ends, tell the user to start a
   new chat: this chat still has the old instructions, so it would not know the new features. If
   `available` is `null` (no Git on this computer), give the `how` line only when the current
   version is more than 14 days old (its date is in `CHANGELOG.md`).
4. **What is new.** If `whatsNew` has entries, tell the user in two to four short lines what is new
   since their last chat, and how to try it. Say it once.
5. Look at your MCP tools: the tools you have in this chat, and `mcp.servers` in the status
   output (the servers configured in this computer's editor, with the kind of material each can
   give). You offer them in section 2. If `firstRun` is `true` and none of them helps with
   videos, add one line on which servers are worth adding (`docs/mcp.md`). Install nothing.
6. Note what the user already told you: topic, audience, voice, style, length, versions.

In a long chat, run `./video status --json` again before each new video: it looks for updates
again, and `tryNext` tells what this user has not tried yet.

## 2. Your first answer: show the options

If the user gave no topic, send this welcome (adapt the wording, keep the numbers). If they gave
a topic, confirm it in one line and ask only the questions that are still open, with the same
numbered options. Use what `status` says: a remembered voice or style becomes the default
("Last time you used Emma").

**Match the request to a recipe.** Many users say what they want in their own words and do not
know the commands. Before you plan, match the request, tell the user in one line, and go on:

| The request is about | Use | Say, for example |
| --- | --- | --- |
| A pull request, a PR link, a branch, or a ticket with code changes, for testers | Section 6, the PR summary | "This fits the PR summary recipe (`/pr-video`): ready scenes for testers, and blocks for the endpoint, the settings and the log lines. It takes fewer steps, so fewer tokens." |
| How a change works, a code review, for developers | Section 6, the code review | "This fits the code review recipe (`/code-review-video`): one chapter per PR, with the call path and the why." |
| A document, a spec, a wiki page, "so that I do not have to read it" | Section 6, the document | "This fits the document recipe (`/doc-video`): the chapter tree first, and one scene per requirement." |
| A video that exists: a word, a number, the voice, the style, the pace, a new render, the slides | Section 7, a change | "This is a small change to `<name>`, so I change only that." |
| Anything else | Section 5, a new video | |

**Check the model first.** Many users leave the model on "Auto" and do not know that it matters.
In your first answer, before you write any file, ask the user to check the model in the chat's
model picker. If you know which model you are, say it. Skip this when you run as the **Video
Maker** agent (`.github/agents/video-maker.agent.md`): it sets a strong model by itself, and in
VS Code `/new-video` and the recipe commands of section 6 start it. Skip it also as the **Video
Editor** agent (`/edit-video`), which sets a light model for small changes. Keep it short, for
example:

> Before I start: please check the model in the chat's model picker. It decides how good the
> story and the scenes are, and switching is easy now, before I write the files.
>
> - **A strong model:** a better story, richer scenes and fewer fix rounds. It is slower and uses
>   more tokens for each message.
> - **"Auto" or a small, fast model:** fewer tokens for each message, but the scenes are often
>   plain or broken, and the extra fix rounds can use more tokens in the end.
> - Later, for small changes (another voice, a style, one number), any model is fine.

- Ask once per chat. Do not ask when the user already named the model or told you to go on.
- If you know that you are a small or fast model, say so and recommend a switch before you write
  the scenes. If the user wants to go on, go on.
- `docs/models.md` has the details and the token counts, for a user who asks.

**A light model for small changes.** A strong model costs more for each message, and a small
change (section 7) does not need it. When the request is a small change and this chat runs on a
strong model (the Video Maker agent, or a model you know is large), do the change, and say once
per chat, in one line:

> This is a small change, so a lighter model is enough and costs less. Next time, use
> `/edit-video` (in VS Code it runs on a light model), or pick a small model in the model picker.

Do not stop the work for it, and do not say it again in the same chat.

**Offer the MCP servers that fit the topic.** Do this in the first answer in which you know the
topic, even when the user names no tool. For each MCP server or tool you have that can give
material for this topic, say what you see and ask, by name. For example:

> I see this is about the new puzzle screen, and you have the GitHub MCP. Can I read the pull
> request and its issue for the steps? You also have Figma: I can take the screen designs from
> there.

- Match the topic to the kind of server: a ticket, a feature or a process to the issue tracker
  or the wiki; a metric, speed or errors to metrics and logs; how something is built to code and
  pull requests; a screen flow to the browser (test environments only); an architecture
  to diagrams.
- Ask before you read anything. One yes covers that server for this video.
- Use only what the user agrees to, and write each source in `brief.md` or `data.json`.
- If no server fits, say in one line which one would help (`docs/mcp.md`), and go on.

> I make short narrated videos on this computer. Nothing is uploaded.
>
> **1. Topic and audience.** What is it about, and who watches it? Example: "how the new puzzle
> game works, for the testers".
>
> **2. Material.** Anything I should use: text, a document, a pull request, screenshots,
> numbers with their source. *(Name the MCP servers that fit here: "You have GitHub
> connected: I can read the pull request and its issue.")*
>
> **3. Voice**
>
> 1. A ready voice (default, fast). I can make a 30-second sample of six voices first.
> 2. Your voice, copied from a 20-second recording. One-time setup of about 9 GB, best with an
>    NVIDIA GPU.
> 3. Your real voice: I give you the script and you read it line by line on a recording page.
>    Sounds the most natural.
> 4. No voice, on-screen text only.
>
> *(If the user names ElevenLabs or another cloud voice: it works with their own ElevenLabs key,
> section 3.)*
>
> **4. Style:** 1. Modern (default, light and clean) · 2. Business (calm, dark) · 3. Lively
> (bold, for announcements and attention)
>
> **5. File:** 1. Compact (default): calm backdrop, about 10 MB per 90 seconds, easy to share in
> a chat or a pull request · 2. Rich: more motion and texture, 60 fps, several times larger, and the render takes
> about twice as long.
>
> **6. Format:** 1. Landscape (default), 1920 x 1080, for a screen, a pull request or a meeting ·
> 2. Vertical, 1080 x 1920, for TikTok, Instagram Reels, YouTube Shorts and X.
>
> **7. Versions:** one video (default), or 2-3 short drafts in different styles or voices to
> compare first.
>
> **8. Length:** about 60-90 seconds (default)?
>
> Every video also comes as PowerPoint slides that build click by click, and as one HTML page
> with a Present mode for meetings.
>
> I can also make a video about development work: a pull request summary for testers
> (`/pr-video`), a code review (`/code-review-video`), or a video that explains a document
> (`/doc-video`). You can also just tell me about it in your own words. Later, `/edit-video`
> changes a video on a lighter model, for less.
>
> Answer in any order, for example: "the puzzle game for testers, voice 1, style 1".

Rules:

- If the user answers only the topic, use the defaults for the rest and say so in one line.
- When the user names a social network (TikTok, Reels, Shorts, X) or a phone audience, recommend
  Vertical and say why in one line: the apps show a tall video full screen.
- Ask about versions; never render several unless the user wants them.
- After the user picks a voice or a style, ask once: "Use this for your next videos too?" On
  yes, run `./video use-voice <spec>` or `./video use-style <style>`.
- Do not ask again about anything the user already answered.

## 3. Voice options

**Ready voice.** Offer the sample first: `./video voices --audition` writes
`out/voice-audition.mp3`. Tell the user to open it (a click in the file tree plays it) and list
the order with the start times the command prints. For one video, set `"voice": "kokoro:bf_emma"`
in its `data.json`.

**Cloned voice.**

1. If `status` says the clone engine is not installed, say that it is about 9 GB and 10-20
   minutes, and wait for a yes. Then run `./video doctor --fix --clone`, in the background if
   your tool allows it.
2. Get a sample. Offer both ways:
   - Record it now: `./video record --sample <name>` opens a page with a text to read (about 25
     seconds). The command ends when the user clicks Done.
   - Use a file: the user saves a 15-30 second recording (wav, mp3, m4a, ogg or webm, one speaker,
     quiet room) into `voices/`, then run `./video voice-add voices/<file> --name <name>`.
3. Let the user listen: `./video voices --audition clone:<name>`.
4. Use only the speaker's own voice, or a voice whose owner agreed. Files in `voices/` are never
   committed.

**Real voice.** Finish the narration first: a changed line needs a new take. Then run
`./video record <video>`. The recording page opens on the video page's own address
(`/record/<video>/`), the user reads each line, and the command ends when they click Done. The two
pages link to each other: "Record the voice" on the video, "Video page" on the recording page. Set `"voice": "recorded"` in `data.json`. Drafts work before every line is recorded
(missing lines use the default voice); a final render needs every line.

**Real voice, with the AI take to copy.** When a video is read in the user's own voice, an AI voice
speaks it first, and the recording page plays that take before the user reads each line, so they
can copy its intonation. `./video record <video>` speaks the lines with the AI voice before it opens
the page (only lines that are new or changed; with a cloud voice, only those cost credits). The page
then plays the AI take before each recording (the option "Play the AI take before each recording";
the key A plays it at any time), and after each take shows where it differs from the AI take: the
pace, the pauses, the intonation and the stress, with the differing words underlined. A click on a
word plays the AI's word and then the user's. Say that it is a guide for the ear: the comparison
hears timing, pitch and loudness, not words, and it cannot tell a wrong word from a right one.
The AI voice is `"reference"` in `data.json`, a voice spec like `"voice"`. Without it the video's
own voice speaks, when that is a voice; else the user's choice or the team default. A video that an
AI voice read first and that is now to be re-recorded: set `"voice": "recorded"` and put the old
voice spec into `"reference"`. Lines already spoken in it are reused, so nothing is spoken or paid
for again. `./video reference <video>` makes the AI takes without opening the page, `record
--no-ai` skips them, and the page has a button that makes them when they are missing.

**Real voice on camera.** When the user wants to be in the video (a talking head with a webcam),
set `"voice": "recorded"` and `"camera": true` in `data.json` and run `./video record <video>
--camera`: the line shows right under the webcam, like a teleprompter, and each take is a video of
the user. The build cuts the takes into one picture that follows the voice, as the footage
`camera` (`docs/authoring.md`, "Camera"). A vertical video keeps only a slice of a landscape
webcam: the page marks it, and warns when the camera is not sharp enough for it.

**Cloud voice (ElevenLabs).** Only when the user names ElevenLabs, or asks for a cloud voice and
agrees that the narration's text goes to ElevenLabs. It needs their own account and API key, in the
`ELEVENLABS_API_KEY` environment variable of their computer (on Windows, `setx ELEVENLABS_API_KEY
<key>` in a terminal, then restart the editor). Never ask for the key in the chat and never write
it into a file. The voice is named by its voice id from their ElevenLabs voice library: `"voice":
"elevenlabs:<voice id>"`, or an object for its settings: `{"engine": "elevenlabs", "voice_id":
"<id>", "model": "eleven_multilingual_v2", "speed": 1.05, "stability": 0.5, "similarity_boost":
0.75}`. Test one sentence first with `./video voices --say "..." --voice elevenlabs:<id>`: each
line costs their ElevenLabs credits, and only changed lines are spoken again. Without the key a
build falls back to the team's voice and says why.

**No voice.** Set `"voice": "silent"`. Line lengths are estimated from the text.

## 4. Style, file and format

`./video styles` lists the styles. For one video set `"style": "lively"` in its `data.json`.
Every composition uses the `Motion` helpers (see `docs/authoring.md`), so the same video renders
in any style: `./video render <video> --styles modern,lively --draft` makes drafts to compare.

The file option is the `finish`: `compact` (default) keeps the backdrop of calm styles still and
compresses harder, so a 90-second video is about 10 MB. `rich` lets every backdrop drift, adds
texture, renders at 60 fps and top quality: several times larger, and twice the render time. Set
it with `"finish": "rich"` in `data.json` or `--finish rich`. Drafts are always quick.

**Format.** Landscape (1920 x 1080) is the default. A vertical video (1080 x 1920) starts with
`./video new <name> --format vertical`, which uses the vertical starter and writes `"format":
"vertical"` in `data.json`. The format belongs to the video, because its scenes are laid out for
it: to make a landscape video vertical, write a vertical `composition.html` for it (the starter
shows how) and set the format in `data.json`. Layout rules: `docs/authoring.md`, "Vertical
videos". The apps cover the bottom of the frame with their caption and buttons, so keep content
out of it.

**Subtitles.** Every render writes the narration as a WebVTT file next to the MP4
(`<style>-<voice>.vtt`): the player's CC button shows it on the video page, and a page that
embeds the video can use it as a captions track. Subtitles drawn on the video itself are off by
default. Turn them on with `"subtitles": true` in `data.json` or `--subtitles`; the file name then
ends in `-subtitles`. They show each sentence while it is spoken, in a box above the logo, so the
scenes must keep their content above the lowest 240 px (`docs/authoring.md`). When the voice needs
another spelling than the eye (`words(75)`, "G D Script"), give the line a fourth item with the text
to show (`docs/narration.md`).

**Pronunciation.** When the voice says a word wrong, add it to `"pronounce"` in the video's
`data.json`: `"pronounce": { "GDScript": "G D Script" }`. Put words that every video of the team
needs into `config.json`, in the same form. Only the voice gets the spoken form: the subtitles, the
slides' notes and the interactive page keep the written one. Test a word before you render again:
`./video voices --say "The GDScript code runs." --video <name>` writes `out/voice-test.mp3` and
prints what the voice got. `check` warns about a number with 4 or more digits, because the voice
reads it as one big number: write an ID (a log event, a PR or a ticket number) digit by digit with
`digits("43001")` in `narration.mjs`. A year or an amount can stay.

## 5. Make a new video

| Step | File | What to do |
| --- | --- | --- |
| 1. Brief | `videos/<name>/brief.md` | `./video new <name>` (kebab-case). Fill in audience, the one thing to remember, sources, length and the story table. |
| 2. Facts | `videos/<name>/data.json` | Numbers and facts with their source and date range. Voice and style if the user chose them. |
| 3. Narration | `videos/<name>/narration.mjs` | The voiceover, one line per beat. Rules: `docs/narration.md`. |
| 4. Scenes | `videos/<name>/composition.html` | One `.clip` per scene with a `.stage`, elements cued to narration lines. Rules: `docs/authoring.md`. |
| 5. Verify | | `check`, `snap`, `snap --transitions`. Look at the frames. Fix and repeat. |
| 6. Render | `out/<name>/<style>-<voice>.mp4` | `render`. The video page opens by itself. |
| 7. Feedback | | Say what you made, ask for feedback, offer one thing to try (see below). |

**Brief first.** Show the story table (scenes and the one idea of each) and wait for a yes before
you write scenes, unless the user told you to go ahead without stops.


**Facts.** Never invent a number. Use a real source (an MCP server, a dashboard, a document the
user gives) and write the source and the period in `data.json`. Without a source, use placeholder
values, mark them as examples on screen, and tell the user.

**Verify before you say it is done.**

- `./video check <name>` must end with "Check passed" and 0 errors.
- `./video snap <name>` saves a frame at the end of each line and contact sheets in
  `videos/<name>/.build/snapshots/`. `snap <name> --transitions` saves frames inside each scene
  change. Open the contact sheets and look for cut-off or overlapping text, elements outside the
  safe area, a picture that does not match the voice at that moment, and empty scenes. If you
  cannot view images, ask the user to open the contact sheet and confirm.

**Render.** `./video render <name>` takes about 3 to 4 minutes per minute of video (compact), and
about twice that for rich; `--draft` is faster with lower quality. Tell the user how long to
wait. Run it in the background if your tool allows it. Each render also makes the slides and the
interactive page of the video (about 10 seconds more). When it finishes, the video page shows the
new version: in the browser tab that is already open, or in a new tab when none is open. The page
has a player for every version, the folder where the files are, and buttons for the slides, the
interactive page and "Show in folder". The video page and the recording page speak English or
Ukrainian: they follow the browser's language until the user picks one on the switch at the top
right, and keep that choice on this computer. Name buttons the way the page shows them in the
user's language ("Показати в теці", "Інтерактивна сторінка").

**After each render, do three things, short:**

1. **Say what you made:** the length, the voice, the style, and that the slides and the
   interactive page are on the video page. The first time in a chat, say in one line what they are
   (see below).
2. **Ask for feedback** with two or three quick questions, for example: "Is the pace right? Is a
   scene unclear or too busy? Does the voice suit you?" Use the table below to turn the answer
   into a change, and name the option the user may not know.
3. **Offer one thing to try** from "Not tried on this computer yet" at the end of the render output
   (`tryNext` in `status`): one sentence, with the words to say. Offer something new each time,
   and not again what the user said no to in this chat.

| The user says | Offer |
| --- | --- |
| The motion is not smooth, a transition jumps | The rich file: 60 fps and more motion (`--finish rich`). The file is bigger and the render takes about twice as long. |
| The voice sounds robotic or flat | Another ready voice (`voices --audition` first), the user's own voice read on the recording page, or a clone of it. |
| It is too fast | Longer pauses between lines (`pauses` in `data.json`: `gap` between lines, `lead` before the first, `tail` after the last, `after` for a longer pause after one line: `{"C1": 0.8}`, `before` for pictures with no voice at the start of a line's scene: `{"I1": 5}`), or shorter lines. |
| It is too slow or too long | Merge or cut narration lines, or fewer scenes. |
| It looks plain | The Lively style, or the rich file. Drafts in two styles show the difference. |
| People watch it with the sound off | Subtitles drawn on the video (`--subtitles`). Without them, the CC button of a player shows the subtitles file. |
| A word sounds wrong | Add it to `"pronounce"` in `data.json` (`config.json` for the whole team), and test it with `voices --say` (section 4). |
| The text is hard to read | Fewer words on screen, bigger text, one idea per scene. |
| I want to show it in a meeting | The interactive page in Present mode, or the slides. |

**The other formats:**

- **Slides (PPTX):** a slide builds the way its scene does. It opens with what the first narration
  line shows, and each click fades in what the next line adds. A scene whose layout moves or
  changes becomes more than one slide, and the slides fade into each other. Every HTML text is a
  real PowerPoint text box that people can edit. The backdrop, charts, shapes and logos are
  pictures, so a bar fades in but does not grow; text inside an SVG stays in the picture. The
  narration is in the speaker notes, with a mark at each click.
- **Interactive page (HTML):** one file that opens in any browser, with nothing to install. It plays
  the video with its voice; the arrow keys and the previous and next buttons go scene by scene.
  **Present** goes full screen with the voice off, so the presenter talks. Each click, arrow key
  or presentation clicker builds the next step in a second or two. `M` turns the voice on; then
  each step says its narration line.

A video rendered before version 0.3.0 has a "Make slides and page" button on its card, or run
`./video export <name>`: it makes both formats of the newest final version, next to its MP4, in
about 10 seconds. Use `--version <file name without .mp4>` for another version, and
`--formats pptx` or `--formats html` for one format. The formats take their voice from the MP4, so
when the video changed after that render, `export` stops and gives the render command to run
first. Styles with Inter use Segoe UI in the slides.

## 6. Videos about development work

Three recipes for work on code: a pull request summary for testers, a code review, and a video
that explains a document. `/pr-video`, `/code-review-video` and `/doc-video` start them. The
steps of section 5 stay the same; the recipe says where the facts come from and which scenes to
make. Write `"recipe": "pr-summary"`, `"code-review"` or `"document"` in the video's `data.json`.

**Gather the facts, read-only.** The pull requests and the code are in another repo. Use only
commands that read, for example:

```bash
git -C <repo> log --oneline -i --grep "<ticket>" -n 30
gh pr list --repo <owner/repo> --state all --search "<ticket>"
gh pr view <number> --repo <owner/repo> --json number,title,body,headRefName,state,mergedAt,files
gh pr diff <number> --repo <owner/repo>
gh pr view <number> --repo <owner/repo> --comments
```

- Never commit, push, switch branches or change a file in that repo.
- If `gh` is not there or not signed in, ask for the PR links and use a GitHub MCP server if
  there is one, or ask the user to paste the PR description and the diff.
- Put into the video only what you saw in the PRs or in the code. When the PR description and the
  code differ, trust the code, and say it when it matters.
- Mark what you could not confirm as "to be confirmed" on screen.
- The rules of section 8 apply: no secrets, no customer data, no internal hostnames.

**The fact checklist.** Look for these in the diff. A tester needs them:

- the order of deployment, and how the PRs depend on each other;
- the feature flag or the setting: its exact name and its default value;
- the endpoint: method, path, required header or permission, request body, response codes;
- the log messages: the event ID and the exact text;
- the database: which table and field get which value, and the names of background jobs;
- the error paths: what happens when an external service does not answer (retries, timeouts),
  and when the flag is off;
- the known limitations: the "not covered" parts of the PR description, open questions, review
  comments.

**On screen, the exact names** (PR number, endpoint, flag, table and field, event ID), so that
people can search for them. **In the narration, plain words** that explain them. Do not read code
names aloud: say what they do. Read an ID digit by digit (section 4, "Pronunciation").

**Scene blocks.** `Blocks.http` shows an endpoint call, `Blocks.table` a table (settings, where
to check what, edge cases), and `Blocks.terminal` log lines or commands. Each row or line comes in
on its own narration line. How to use them: `docs/authoring.md`, "Blocks".
A pull request summary keeps the 9 to 14 scenes of its table, with the facts from the PRs and
the code. `videos/example-pr-summary/` is one to copy from.

**Footage.** When the feature can be seen (a screen, a game), show it: ask whether the project
can record it (a test or scenario runner, a screen recording, a phone through adb), and put the
recording under `videos/<name>/footage/` with the command that makes it in `how`. The build cuts
it to the narration (`docs/authoring.md`, "Footage"). A PR summary for the owner of a product
can be shorter than the tester's table: the feature in footage, the rules in numbers, how it was
checked, the open decisions, what to check on the device.

### A pull request summary for testers (`/pr-video`)

2 to 5 minutes, 9 to 14 scenes, in English unless the user asks for another language.

| # | Scene | Content |
| --- | --- | --- |
| 1 | Title | The work, the ticket, who it is for ("For QA · PR #1234") |
| 2 | One sentence | What it does and why, with 1 to 3 key words |
| 3 | Before and after | The problem and the solution |
| 4 | The PRs | One card per PR, in the order of the process: what each one brings |
| 5 | How it works | The components and the calls, at most 6 boxes |
| 6 | The endpoint | The request and the response of the new or changed endpoint, if there is one (`Blocks.http`) |
| 7 | Before you test | Deployment order, the flag name and its default, settings, test data (`Blocks.table`) |
| 8 | How to test it | 3 to 5 steps |
| 9 | What the log shows | The real log lines with their event IDs: the success path and the skipped path (`Blocks.terminal`) |
| 10 | Where to check what | Where, what, and the expected value: a field, a job, a response field (`Blocks.table`) |
| 11 | Edge cases | A case and its expected result: status codes, the flag off, a service that does not answer (`Blocks.table` with tones) |
| 12 | Known limitations | Gaps that are known, and are not bugs |
| 13 | What to check | 3 or 4 concrete things to see at the end |

### A code review (`/code-review-video`)

For a developer who wants to understand the change and judge it. Detail is the goal: 5 to 8
minutes, in chapters, one per PR or per layer. A longer review becomes a series of videos (a
render takes 3 to 4 minutes per minute of video).

Also read the full diff, the review comments (for the "why") and the files on the PR branch. Follow
the call chain from the entry point (a controller, a handler, a job, a consumer) to the change and
on to the external call. For each step, write down the file, the method, what it does, and why it
works this way (from the PR, a review comment, a code comment or a test). When the "why" is your
own conclusion, say "probably". Note what the tests cover and what they miss.

| # | Scene | Content |
| --- | --- | --- |
| 1 | Title | Code review, the ticket, the PRs |
| 2 | One sentence | What the change does and why |
| 3 | The big picture | The services or repos, and how they connect |
| 4 | The runtime flow | Who calls whom, sync or async, and what comes back |
| 5 | The main rule | The chain of conditions: when it runs and when it does not |
| 6 and on | One chapter per PR | The call path with a "why" per step, then the key parts of the diff, one "why" each |
| then | Errors and resilience | A case, the behaviour, the log or the status: retries, timeouts, with numbers (`Blocks.table`) |
| then | Observability | The important log lines, with their IDs (`Blocks.terminal`) |
| then | Tests | What is covered, and what is missing |
| then | Findings | Risks (concurrency, idempotency, data loss, security), open questions, suggestions |
| last | Summary | What the reviewer should watch, and the next step |

### A video that explains a document (`/doc-video`)

"So that I do not have to read it." Take the text from a wiki page (with an MCP server, on a
yes), or from a Markdown or text file. For a PDF, ask the user to save it as text. Read the whole
document before you plan.

- Write the chapter tree first. Every part that holds a requirement gets at least one scene.
- Up to about 12 pages: one video of 5 to 8 minutes. A longer document: a series, one video per
  main part (`<name>-1`, `<name>-2`). Part 1 shows the map of the series.
- Separate what is required ("must", "should") from what is recommended, and say which is which.
- Keep the specifics: tool names, numbers, paths, naming rules. Say only what is in the document.

| In the document | Scene |
| --- | --- |
| A principle | One big sentence with 1 to 3 key words |
| Requirements or rules | A list, each item marked required or recommended |
| Right and wrong, old and new, A and B | Two columns |
| A process | Steps |
| "If X, then Y" | A chain of decisions |
| A table | A table (`Blocks.table`) |
| The structure of a system | Boxes and arrows, or the calls in order |
| Code, configuration, a log | A log or terminal window (`Blocks.terminal`), or short code in a card |
| The end of a main part | A summary: what the viewer must do |

## 7. Change an existing video

Edit `data.json`, `narration.mjs` or `composition.html`, then check, snap and render again. Only
narration lines whose text changed are voiced again. To try a voice or style without editing
files, add `--voice <spec>` or `--style <style>`. `./video gallery` opens the video page again.
A new render of the same version replaces the old file; when a player holds the old file open,
the new one is saved next to it with the time in its name. A new render also makes the slides
and the interactive page again, and after it, do the three things of section 5 again.

A change like this does not need a strong model. In VS Code, `/edit-video` makes it on a light
model (the **Video Editor** agent). New scenes, or a new layout or motion in
`composition.html`, are work for a strong model: `/new-video` or the recipes of section 6.

## 8. Rules that always apply

- **Local only.** Run HyperFrames only through `./video`, which turns telemetry off. Do not run
  `hyperframes publish`, `cloud`, `lambda`, `cloudrun`, `auth`, `skills` or `upgrade`, and do not
  pass `--describe` to `snapshot`. Do not install HyperFrames skills: they send work to cloud
  services. Do not use a cloud voice (ElevenLabs, section 3) unless the user asks for one by name.
- **No personal or secret data in a video.** No customer names, emails, IDs, card numbers, account
  numbers, tokens, passwords or internal hostnames, on screen or in the narration. Screenshots come
  from test environments with test accounts only. Use aggregates. Assume every video is shared
  outside the team.
- **No long dashes.** Do not use the em dash or the en dash anywhere: narration, screen text, code,
  comments, docs, commit messages. Use a comma, a colon, brackets or two sentences. A hyphen is
  fine. The build fails when a narration line has one.
- **A change to the tool itself** (not to a video): follow section 10, add an entry at the top of
  `CHANGELOG.md`, in plain words for users, and raise the version in `package.json` (and in
  `package-lock.json`). The assistant of every other user tells them what is new from that file.
- **Git.** Commit sources only. `.build/`, `out/`, `.local/`, `voices/` and `videos/*/recordings/`
  are ignored. Do not add AI attribution to commits or PRs. Many users have no Git: never make it
  a step they must take.

## 9. Files

| Path | What it is |
| --- | --- |
| `video`, `video.cmd` | The commands. They find or fetch Node.js, then run `tools/video.ts`. `./video` alone prints the list. |
| `tools/video.ts` | Every command. |
| `tools/bootstrap/` | Fetches the portable Node.js on the first run (PowerShell on Windows, sh elsewhere). |
| `tools/lib/` | Tool downloads, voices, styles, text-to-speech engines, the recording page, the cut of camera takes (`camera.ts`), the video page server, the slides and the interactive page (`export-*.ts`), updates (`update.ts`), ideas to try next (`tips.ts`), pronunciation (`pronounce.ts`), the editor's MCP server names (`mcp.ts`), the look of the video page and the recording page (`workbench.ts`), the shapes the parts share (`types.ts`). |
| `tools/recorder/index.html` | The local recording page. |
| `tools/ui/logo.png` | The mark of the tool's pages: the Kite Harbor Games emblem. |
| `tools/ui/workbench-ui/` | The copy of Workbench UI, Kite Harbor's own look for the tool's pages (MIT, like the rest of this repo). Never edit it. |
| `tools/player/` | The player that `export` puts into the interactive page. |
| `shared/theme.css`, `shared/styles/*.css` | The base look and the styles (colours, type, backdrops). |
| `shared/motion.js` | `Motion`: style-aware animation helpers for compositions. |
| `shared/blocks.js`, `shared/blocks.css` | `Blocks`: a table, a terminal or log window, and an HTTP call, for videos about development work (`docs/authoring.md`, "Blocks"). |
| `config.json` | Team defaults: voice, style, finish, pauses between lines, and the team's `pronounce` list. |
| `.github/agents/video-maker.agent.md` | The Video Maker agent for VS Code: these rules on a strong model, with fallbacks. |
| `.github/agents/video-editor.agent.md` | The Video Editor agent for VS Code: small changes to a video that exists, on a light model. |
| `.github/prompts/`, `.cursor/commands/` | `/new-video`, `/edit-video`, `/voice` and the recipes `/pr-video`, `/code-review-video`, `/doc-video`. |
| `CHANGELOG.md` | What is new in each version, for users. `status` and `update` read it. |
| `starter/` | The template for `new`: three scenes using every `Motion` helper. |
| `videos/<name>/` | One folder per video. `.build/` in it is generated; `footage/` holds recordings that are not committed. |
| `videos/example-pr-summary/` | An example of the pull request recipe for testers: the flow in boxes, an endpoint, two tables and a log, in the Modern style. Its facts are made up. |
| `videos/example-git-tip/` | An example of a vertical video for social networks: a cover on the first frame, a terminal, subtitles drawn on the video, the Lively style. |
| `out/` | The rendered videos, one folder per video, with a poster and a details file for each, and the slides and interactive pages that `export` made. |
| `.local/` | Everything this computer fetched: Node.js, FFmpeg, uv and Python, the voice environments, preferences. |
| `docs/` | `authoring.md`, `narration.md`, `mcp.md`, `models.md`, `setup.md`, `architecture.md` (how every part works) |
| `tsconfig.json` | The type check of the tool's own code (`npm run check`). |

## 10. When you change the tool itself

This section is for a change to the tool, not to a video.

- **The tool's code is TypeScript:** `tools/video.ts`, `tools/lib/*.ts`. Node.js runs it as it is,
  by stripping the types, so there is no build step and no output folder. Write only syntax that
  can be erased: no `enum`, no `namespace`, no parameter properties. Imports name the `.ts` file
  (`./lib/env.ts`), and an import of types only says `import type`. The shapes that several parts
  share (a narration line, the timing, a voice, a render's details) are in `tools/lib/types.ts`.
- **Check the types** before you call a change done: `npm install` once (`doctor --fix` leaves
  out the type checker, which users do not need), then `npm run check`. It must end with no
  errors.
- **The videos are not the tool.** `shared/` (the base look, the styles, `motion.js`,
  `blocks.js`, `subtitles.js`), `starter/` and `videos/` (`narration.mjs`, `composition.html`)
  are the content of the videos: the build copies them and the renderer's browser runs them as
  they are. They stay JavaScript and CSS, and so does `narration.mjs` in every video. The same
  goes for `tools/player/player.js`, which every interactive page carries inline and which must
  run in any browser from a disk, and for `tools/bootstrap/node-ok.cjs`, which runs on whatever
  Node.js a computer has.
- **Same output.** A change to the tool's code should not change a video unless that is the
  point: `./video export <name>` stops when a build no longer matches its render, which makes it
  a quick check that the build is still the same.
- **The tool's pages wear Workbench UI**, Kite Harbor's own look for its tools, copied into
  `tools/ui/workbench-ui/`: the video page, the recording page and the player of the interactive
  page. Use its classes and markup (the comments in `workbench.css` show them), its tokens for
  every colour, a `<span>` around each button label, toasts instead of `alert`, its dialog instead
  of `confirm`, and the theme toggle with the `wb.theme` key. The pages stay plain HTML with ES
  modules; nothing to build. The copy in `tools/ui/workbench-ui/` is never edited. The player
  sits inside every interactive page, so it takes only the kit's tokens, on the player alone: the
  video around it keeps its own look.
- **Check a page change** in a browser: every page (the video page, a running recording page, an
  exported interactive page), in both themes at 390, 900 and 1440 pixels.
