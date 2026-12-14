# Example: a pull request summary for testers

An example of the pull request recipe (`/pr-video`, `AGENTS.md` section 6). Everything in it is
made up: Planet Quiz is a demo game, and pull request #42 does not exist. Copy it, then replace
the facts with the ones from your own pull request.

- **Audience:** the testers of a small quiz game. They know the app, not the code.
- **One thing to remember:** turn the flag on, deploy the server first, and check the streak.
- **Why now:** the pull request is ready for testing.
- **Length:** about 100 seconds.
- **Where it is shown:** in the pull request, and in the testers' chat.
- **Sources:** made up for this example (see `data.json`, `source`).

## Story

| Scene | Idea | Visual |
| --- | --- | --- |
| A | Pull request #42 adds a daily challenge | Title |
| B | Same five questions for everyone, and a streak | One sentence, two marked words |
| C | How it works | Four boxes with arrows, each on its line |
| D | The new endpoint | `Blocks.http`: the request, then the response |
| E | Before you test | `Blocks.table`: deploy order, the flag, test accounts, the date header |
| F | How to test it | Three steps |
| G | What the log shows | `Blocks.terminal`: served, finished, a replay |
| H | Edge cases | `Blocks.table` with tones |
| I | What to check | Three checks and the source |

## Notes

- The voice is `kokoro:am_michael`; the style is Modern. Try others with `--voice` and `--style`.
- "UTC" is in `pronounce`, so the voice spells it out.
