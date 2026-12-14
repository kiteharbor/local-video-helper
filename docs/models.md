# Which AI model to use

The model in the chat writes the video: the brief, the narration and the scenes. It does not do
the rest. Choose it in the chat's model picker before you ask for a new video.

## What the model changes, and what it does not

These work in the same way with every model, on your computer, and use no AI tokens: the render
(HyperFrames and FFmpeg), the voices (the ready voices, your recording, your cloned voice), the
styles, the motion presets and the checks (layout, contrast).

The model changes what goes into the video:

| | A strong model | A smaller or faster model, or "Auto" |
| --- | --- | --- |
| Story and narration | One clear idea per scene, written for the audience | Often generic |
| Scenes (`composition.html`, about 20 KB of HTML and GSAP) | Richer charts and motion, fewer timeline errors | Plainer scenes, more errors |
| Checking its own frames (`snap`) | Finds cut-off or overlapping text | Misses more |
| Following `AGENTS.md` (the menu, MCP, real numbers only) | Reliably | Mostly, sometimes skips steps |
| Fix rounds before the video passes `check` | Usually one | Often two or three |

**Effort.** Some editors let you set how much the model thinks (effort). High effort helps when
the model writes a new video. For small changes ("use another voice", "change the style", "render
again"), low effort is enough: the assistant only runs commands.

**Our advice:** make a new video with a strong model. Use any model for small changes.

**In VS Code, the agent picks it.** `/new-video`, `/pr-video`, `/code-review-video` and
`/doc-video` run the **Video Maker** agent (`.github/agents/video-maker.agent.md`). It uses the
first strong model in its list that your account has, so nobody has to check the model picker.
`/edit-video` runs the **Video Editor** agent (`.github/agents/video-editor.agent.md`) on a light
model (GPT-6 Luna, else Gemini 3.8 Flash), for small changes to a video that exists. To change a
list, edit the `model:` line of that file. In Cursor, and in a chat without an agent, pick the
model yourself.

**The assistant tells you.** When a chat on a strong model gets a small change, the assistant
does it and says once that `/edit-video` costs less. When you describe a pull request, a code
review or a document in your own words, it says which recipe fits and uses it.

## How many tokens a video uses

An estimate for one new video of about 90 seconds. The assistant makes about 40 steps, and each
step sends the whole conversation again, so the totals grow quickly.

| | Read by the model | Written by the model (with its reasoning) |
| --- | --- | --- |
| A new video | about 2 million tokens | 50,000 to 85,000 tokens |
| A small change (voice, style, render again) | about 300,000 tokens | 3,000 to 5,000 tokens |

Higher effort adds to the written tokens. Each extra fix round (edit, `check`, `snap`, a look at
the frames) adds about 250,000 read tokens.
Treat these numbers as an order of size.

## How to use fewer tokens

1. **Turn off the MCP servers that this video does not need** (the tools picker in the chat). The
   editor sends the description of every tool of every server that is on with each step, which
   can be tens of thousands of tokens.
2. **Use one chat for one video.** A long chat sends all of its history with each step.
3. **Answer the menu in one message**, for example: "the puzzle game for testers, voice 1,
   style 2".
4. **Make the video with a strong model, then change it with a smaller one** (`/edit-video` in
   VS Code).
5. **Use a recipe when one fits** (`/pr-video`, `/code-review-video`, `/doc-video`). The scene
   list is ready, and the scene blocks (an HTTP call, a table, a log window) replace hundreds of
   lines of HTML and GSAP that the model would write and fix. That means fewer steps and fewer
   tokens.
