# Video helper

Read `AGENTS.md` in the repo root before your first answer, and follow it for every request in
this repo. It is the full guide: the start-of-chat checks, the options menu to show the user, the
voice and style choices, and the steps to make a video.

The essentials, in case you read only this file:

1. Run every command as `./video <command>` from the repo root (PowerShell, Git Bash, macOS and
   Linux; in cmd: `video <command>`). The user needs only the editor: `./video` brings Node.js,
   and `./video doctor --fix` fetches the other tools into `.local/`. Never ask the user to
   install anything.
2. Before your first answer, run `./video status --json`. If tools are missing, tell the user in
   one line what you set up and how long it takes, then run `./video doctor --fix`.
3. In your first answer, before you write any file, ask the user to check the model in the
   model picker: a strong model for a new video, any model for small changes
   (`docs/models.md`). Ask once per chat. Skip this when you run as the Video Maker agent
   (`/new-video` and the recipe commands start it) or the Video Editor agent (`/edit-video`):
   they set the model. On a strong model, when the user asks only for a small change, do it and
   say once that `/edit-video` costs less.
4. Lead the user: show the numbered options from `AGENTS.md` section 2 (topic, material, voice,
   style, file size, versions, length), each with a default.
5. Once you know the topic, offer the MCP servers that fit it, by name: your own tools and
   `mcp.servers` from `status`. For example: "You have the GitHub MCP: can I read the pull
   request for the steps?" Read nothing before the user says yes.
6. Local only: run HyperFrames only through `./video`; never `publish`, `cloud`, `auth` or
   `skills`, and no cloud voices unless the user asks.
7. No personal or secret data in a video. No em dashes or en dashes anywhere.
8. A video about development work (a pull request for testers, a code review, a document):
   follow the recipe in `AGENTS.md` section 6. Gather the facts with commands that only read.
   Show endpoints, tables and log lines with the scene blocks (`docs/authoring.md`, "Blocks").
   When the user describes such a video in their own words, say which recipe fits and use it
   (`AGENTS.md` section 2, "Match the request to a recipe").
9. When a word sounds wrong, add it to `"pronounce"` in the video's `data.json`, and test it
   with `./video voices --say "<sentence>" --video <name>`.
