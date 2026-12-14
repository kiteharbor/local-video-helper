# Writing the narration, and the voice

`narration.mjs` returns a list of `[scene, line id, text]`. Each line becomes one voice clip (or
one recorded take), and the scenes last as long as their lines take to say.

The text is also the subtitles: one cue per sentence, in the WebVTT file next to each render and,
when the video asks for them, drawn on the video. When the voice needs another spelling than the
eye, give the line a fourth item, the text to show. The slides' notes and the interactive page show
that text too.

```js
["B", "B1", `The map opens in ${seconds(d.median)}.`, "The map opens in 1.6 s."],
```

```js
export default function narration(d, { seconds, words, percent, letters }) {
  return [
    ["A", "A1", "How fast does the map open?"],
    ["B", "B1", `The map opens in ${seconds(d.median)}.`],
  ];
}
```

## Style

- Plain English, close to ASD-STE100: one idea per sentence, active voice, present tense, simple
  words with one meaning, the same term for the same thing every time.
- Sentences of 20 words or fewer. One or two sentences per line; a line takes 2 to 10 seconds.
- About 140 words per minute. A 60 to 90 second video has 140 to 210 words.
- Start with the question the viewer has. End with the one thing to remember, said plainly.
- Say what a number means for the people who use the product, not only the number.
- No long dashes (em or en). The build rejects them.

## Delivery

A scale for judging a take, worst to best: rushing (every word the same, no pause), dragging (slow and flat), rhythmic (short groups with
pauses), and rhythm with tone (pauses, and a rise on the one key word of each group).

- Write the pauses into the text: a comma or a full stop between groups of three to six words.
- Each sentence has one key word, the one the voice lifts. For a calm topic, lift it gently.
- Judge every take, generated or recorded, on that scale, and keep only rhythm with tone.

## Numbers and words the voice gets wrong

Synthetic voices read digits and symbols badly. Write them out with the helpers:

| Helper | Example |
| --- | --- |
| `words(75)` | "seventy-five" (rounds; up to 999 999) |
| `seconds(1674)` | "one point six seven seconds" (milliseconds in) |
| `percent(48.6)` | "forty-nine percent"; `percent(48.6, 1)` keeps one decimal |
| `decimal(2.03)` | "two point zero three" |
| `letters("TTI")` | "T T I", for acronyms read letter by letter |
| `digits("43001")` | "four three zero zero one", for IDs: a log event, a PR or a ticket number |

- Round for speech: say "one point six seven seconds", not "one thousand six hundred seventy-four
  milliseconds".
- Define an acronym the first time: "We measure T T I: the time from ... ".
- Read an ID digit by digit with `digits()`: "forty-three thousand one" is hard to search for.
  `check` warns about every number with 4 or more digits. A year or an amount can stay.
- If a word sounds wrong, add it to a pronunciation list (below). Do not change the narration
  text: the subtitles show it.
- Listen to the first render. A comma or a shorter sentence usually fixes an odd stress.

## Pronunciation lists

A list says how the voice must say a word that is written in another way:

```json
"pronounce": { "GDScript": "G D Script", "SQL": "sequel", "SQLite": "S Q Lite" }
```

- **For one video:** in its `data.json`. **For every video of the team:** in `config.json`. When
  both have a word, the video's list wins.
- A word counts only when it stands alone: "GDScript's" and "GDScript-based" change,
  "GDScriptLint" does not. Capital letters must match. The longest form wins, so "SQLite" goes
  before "SQL".
- Only the voice gets the spoken form. The subtitles, the slides' notes and the interactive page
  show the written form.
- `build` prints the spoken form after a line that changes: `(said: The G D Script code ...)`.
- Test a word first: `./video voices --say "The GDScript code runs." --video <name>` writes
  `out/voice-test.mp3` in the voice of that video, and prints what the voice got. Without
  `--video`, only the team's list counts. `--voice <spec>` tries another voice.
- A line with a fourth item (the text to show) still gets the spoken forms in its voice text.

## The four voice options

Voices are written as specs. The default is in `config.json`; one video sets `"voice"` in its
`data.json`; `use-voice <spec>` remembers a choice for one person on one machine; `--voice <spec>`
tries one without editing files.

| Option | Spec | Notes |
| --- | --- | --- |
| Ready voice | `kokoro:af_heart` | Fast, works on every machine. `voices --audition` makes a sample of six. |
| Cloned voice | `clone:<name>` | Speaks like `voices/<name>.wav`. Needs the clone engine (`doctor --fix --clone`, about 9 GB). |
| Real voice | `recorded` | The user's own takes from `record <video>`. The most natural. |
| No voice | `silent` | Line lengths are estimated from the text. |

### Ready voices

| Spec | Voice |
| --- | --- |
| `kokoro:af_heart` | Heart, American, female (rated best by the Kokoro authors) |
| `kokoro:af_bella` | Bella, American, female |
| `kokoro:bf_emma` | Emma, British, female |
| `kokoro:am_michael` | Michael, American, male |
| `kokoro:am_fenrir` | Fenrir, American, male |
| `kokoro:bm_george` | George, British, male |

Any other Kokoro voice id works too, for example `kokoro:af_sky`.
`node node_modules/hyperframes/bin/hyperframes.mjs tts --list` lists more.

### Cloned voice

- The engine is Chatterbox (Resemble AI, MIT licence). It runs in `.local/venvs/chatterbox` and
  downloads its model (about 3 GB) once. On an NVIDIA GPU it voices a line in about its own
  length; on a CPU it is several times slower.
- The sample: 15 to 30 seconds of one person speaking normally, in a quiet room. `record --sample
  <name>` records it on a page, or `voice-add <file> --name <name>` prepares a file you already
  have (wav, mp3, m4a, ogg, webm).
- Use only your own voice, or the voice of someone who agreed. `voices/` is never committed.
- Chatterbox adds an inaudible watermark to its audio.

### Real voice

- Finish the narration first: a changed line needs a new take, and the build tells you which.
- `record <video>` opens a page that shows one line at a time. Space starts and stops a take, P
  plays and pauses it, the arrows move between lines. Each take shows as a waveform: a click on
  it listens from that point. On a line recorded before, Space records only when pressed twice,
  and the five takes before the newest are kept: "Bring back the earlier take" swaps them.
- The page trims the silence at both ends of a take and evens out its loudness before it saves
  it, and says when a take is distorted or very quiet. A take with no speech in it is not saved.
  "Play each take right after recording" plays each take as soon as it is saved, then goes on to
  the next line. Done goes back to the video page.
- Tips: a headset or a laptop in a quiet room is enough. Keep the same distance to the
  microphone. Read as if you explain it to a new colleague, and leave a short pause before and
  after each line. The build trims silence and evens out the volume.
- Takes stay in `videos/<name>/recordings/`, which is never committed.
