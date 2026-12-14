// The voiceover, as [scene, line id, text, text to show]. One idea per line.
// The fourth item is what the subtitles show when the voice needs other spelling ("C D" for "cd").

export default function narration() {
  return [
    ["A", "A1", "Stop typing long branch names just to go back."],
    ["B", "B1", "You were on your feature branch, and you jumped to a hotfix."],
    ["B", "B2", "Now you need the feature branch again, and its name is long."],
    ["C", "C1", "Type git switch, dash."],
    ["C", "C2", "Git takes you back to the branch you were on before."],
    ["D", "D1", "Run it again, and you are back on the hotfix."],
    ["D", "D2", "It works like C D dash in your shell.", "It works like cd dash in your shell."],
    ["E", "E1", "Send this to a teammate who still types branch names."],
  ];
}
