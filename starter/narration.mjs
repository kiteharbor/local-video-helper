// The voiceover, as [scene, line id, text]. One idea per line.
// Scenes are capital letters in the order they play. composition.html has one clip per scene,
// and starts each animation on its line with at("B1").
// Helpers: words(75), seconds(1674), percent(48.6), decimal(2.03), letters("API").

export default function narration(d, { words }) {
  const plain = (text) => text.replace(/\*\*/g, ""); // **word** marks a word on screen only
  return [
    ["A", "A1", d.title],
    ["B", "B1", `It takes ${words(d.fact.value)} ${d.fact.unit}.`],
    ["B", "B2", `First, the picture comes together. Then a short fact is read aloud. Then the region lights up on the map.`],
    ["C", "C1", plain(d.takeaway)],
  ];
}
