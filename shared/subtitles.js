// Subtitles drawn on the video, when it asks for them ("subtitles": true in data.json, or
// --subtitles). The build puts the cues (one sentence each) in window.subtitleCues and loads this
// file after the composition's script, so the main timeline is there to add them to.
//
// Landscape: each sentence while it is spoken, in a box above the bottom of the frame.
// Vertical: the way short videos caption, two or three words at a time near the bottom, the word
// being said in yellow. A line stays until the next one starts, so there is always one subtitle on
// screen and never two.
(function () {
  const layer = document.getElementById("subtitles");
  const tl = window.__timelines && window.__timelines.main;
  if (!layer || !tl || !Array.isArray(window.subtitleCues)) return;

  if (document.documentElement.dataset.format === "vertical") typed();
  else boxed();

  function typed() {
    layer.classList.add("subtitles--typed");
    // Two or three words at a time, the way short videos caption: the line comes in whole with a
    // small pop, the word being said turns yellow, and the video's key words ("highlight" in
    // data.json) stay blue. A comma or a full stop ends a line early.
    const MAX_CHARS = 16;
    const MAX_WORDS = 3;
    const SAID = "#ffd43b";
    const keys = new Set((window.subtitleHighlight || []).map(clean));
    const lines = [];
    for (const cue of window.subtitleCues) {
      const words = cue.text.split(/\s+/).filter(Boolean);
      const groups = [];
      let group = [];
      for (const word of words) {
        const length = [...group, word].join(" ").length;
        const ended = group.length > 0 && /[,.;:?!]$/.test(group[group.length - 1]);
        if (group.length && (length > MAX_CHARS || group.length >= MAX_WORDS || ended)) {
          groups.push(group);
          group = [];
        }
        group.push(word);
      }
      if (group.length) groups.push(group);
      // The time of the cue is shared by the letters: a word starts when the voice gets to it.
      const total = words.join(" ").length + 1;
      let chars = 0;
      for (const g of groups) {
        const starts = g.map((word) => {
          const at = cue.start + ((cue.end - cue.start) * chars) / total;
          chars += word.length + 1;
          return at;
        });
        lines.push({ words: g, starts, end: cue.start + ((cue.end - cue.start) * chars) / total });
      }
    }
    lines.forEach((line, i) => {
      const box = document.createElement("div");
      box.className = "subtitle subtitle--typed";
      // Shown from its first word until the next line comes, or a moment after its last word.
      const next = lines[i + 1];
      const until = next && next.starts[0] - line.end < 0.6 ? next.starts[0] : line.end + 0.35;
      layer.appendChild(box);
      line.words.forEach((word, w) => {
        const span = document.createElement("span");
        span.textContent = word;
        if (keys.has(clean(word))) span.className = "key";
        box.appendChild(span);
        if (w < line.words.length - 1) box.appendChild(document.createTextNode(" "));
        // Yellow from the moment the voice gets to it until the next word.
        const base = getComputedStyle(span).color;
        const from = line.starts[w];
        const to = w < line.words.length - 1 ? line.starts[w + 1] : until;
        tl.fromTo(span, { color: base }, { color: SAID, duration: 0.04, immediateRender: false }, from);
        if (w < line.words.length - 1) tl.fromTo(span, { color: SAID }, { color: base, duration: 0.04, immediateRender: false }, to);
      });
      // A line the next one follows closely gets a shorter pop, and still leaves before it: never two.
      const shown = Math.max(0.02, until - line.starts[0]);
      const pop = Math.min(0.14, shown - 0.01);
      tl.fromTo(box, { opacity: 0, scale: 0.85 }, { opacity: 1, scale: 1, duration: pop, ease: "back.out(3)", immediateRender: false }, line.starts[0]);
      tl.fromTo(box, { opacity: 1 }, { opacity: 0, duration: 0.01, immediateRender: false }, line.starts[0] + shown - 0.01);
    });
  }

  // A word as the highlight list names it: lower case, without the punctuation around it.
  function clean(word) {
    return String(word).toLowerCase().replace(/^[^\p{L}\p{N}+#]+|[^\p{L}\p{N}+#]+$/gu, "");
  }

  function boxed() {
    const FADE = 0.12;
    for (const cue of window.subtitleCues) {
      const box = document.createElement("div");
      box.className = "subtitle";
      box.textContent = cue.text;
      layer.appendChild(box);
      // In at the start and out by the end, so two never show at once. A short cue gets shorter fades.
      const fade = Math.min(FADE, (cue.end - cue.start) / 2);
      tl.fromTo(box, { opacity: 0 }, { opacity: 1, duration: fade, ease: "power1.out", immediateRender: false }, cue.start);
      tl.fromTo(box, { opacity: 1 }, { opacity: 0, duration: fade, ease: "power1.in", immediateRender: false }, cue.end - fade);
    }

    // A subtitle on two lines gets the narrowest box that still holds it in two, so the lines come
    // out about even and no word hangs alone. Measured once the fonts are in.
    document.fonts.ready.then(() => {
      for (const box of layer.children) {
        const height = box.offsetHeight;
        let lo = 0;
        // max-width may be a percentage: count it against the layer.
        const max = getComputedStyle(box).maxWidth;
        let hi = max.endsWith("%") ? (layer.clientWidth * parseFloat(max)) / 100 : Math.min(parseFloat(max), layer.clientWidth);
        while (hi - lo > 2) {
          const mid = (lo + hi) / 2;
          box.style.maxWidth = `${mid}px`;
          if (box.offsetHeight > height) lo = mid;
          else hi = mid;
        }
        box.style.maxWidth = `${hi}px`;
      }
    });
  }
})();
