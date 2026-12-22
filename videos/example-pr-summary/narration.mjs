// The voiceover, as [scene, line id, text]. One idea per line.
// An example of the pull request recipe: every fact in it is made up (data.json, "source").

export default function narration() {
  return [
    ["A", "A1", "Pull request forty-two adds a daily challenge to Planet Quiz. Here is what testers need to know."],
    ["B", "B1", "Every day, all players get the same five questions, and a streak counts the days in a row."],
    ["C", "C1", "The app asks the server for today's challenge."],
    ["C", "C2", "A new service picks five questions once a day, at midnight UTC, the same for everyone."],
    ["C", "C3", "When a player finishes, the server saves the score and moves the streak."],
    ["D", "D1", "There is one new endpoint: a GET request for today's challenge, with the player's ID in a header."],
    ["D", "D2", "It answers with the date, the five questions, and the player's streak."],
    ["E", "E1", "Before you test: deploy the server first, then the app."],
    ["E", "E2", "The feature sits behind a flag called daily challenge. It is off by default, so turn it on for your test account."],
    ["E", "E3", "On staging, a debug header sets the date, so you can test a streak without waiting a week."],
    ["F", "F1", "To test it, turn the flag on, and play today's challenge to the end."],
    ["F", "F2", "Open it again: the app shows your score, not new questions."],
    ["F", "F3", "Then set tomorrow's date and play once more. The streak goes up to two."],
    ["G", "G1", "The server log shows each step under its own event name."],
    ["G", "G2", "One line when the challenge is served, and one when it is finished, with the score and the streak."],
    ["G", "G3", "A second try on the same day is a warning, with status four oh nine.", "A second try on the same day is a warning, with status 409."],
    ["H", "H1", "Now the edge cases. With the flag off, the endpoint answers not found, and the app shows no challenge."],
    ["H", "H2", "A second try shows the score again, and a missed day starts the streak again at one."],
    ["H", "H3", "When the server does not answer in five seconds, the app says try later, and retries once."],
    ["I", "I1", "At the end, please check three things."],
    ["I", "I2", "The same five questions on two phones, the score after a second try, and the streak after a missed day."],
  ];
}
