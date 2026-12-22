// Motion: style-aware animation helpers for compositions. The build copies this file to
// assets/motion.js and sets <html data-style="business|modern|lively">. A composition calls the
// same helpers in every style; the style decides the curves, distances and transitions.
//
// Rules from the motion doctrine (kept in every style):
//   - smooth long-tail eases (power3, expo), never bouncy;
//   - every element enters on the narration line that names it;
//   - scenes change with velocity-matched cuts (blur, slide or zoom through the cut);
//   - content holds still once it is in place; only the lively backdrop (Kite Harbor's sea) drifts;
//   - everything sits on the one paused timeline, so any frame can be seeked.

(function () {
  const root = document.documentElement;
  const style = root.dataset.style || "business";
  // "compact" keeps calm styles still (small files); "rich" lets every backdrop drift.
  const finish = root.dataset.finish || "compact";

  const PRESETS = {
    business: {
      enter: { distance: 28, scale: 1, blur: 0, duration: 0.7, ease: "power3.out" },
      stagger: 0.12,
      words: { mode: "fade", distance: 18, duration: 0.55, stagger: 0.035, ease: "power3.out" },
      scene: { kind: "blur", inDuration: 0.6, outDuration: 0.45 },
      backdrop: ["grid", "glow-a"],
      drift: false,
      chapters: false,
      count: { duration: 1.2, ease: "power2.out", grow: 0 },
      mark: { duration: 0.5, ease: "power2.out" },
    },
    modern: {
      enter: { distance: 48, scale: 1, blur: 0, duration: 0.8, ease: "expo.out" },
      stagger: 0.1,
      words: { mode: "rise", distance: 0, duration: 0.75, stagger: 0.05, ease: "expo.out" },
      scene: { kind: "slide", distance: 200, inDuration: 0.55, outDuration: 0.32 },
      backdrop: ["grid", "glow-a", "glow-b", "progress"],
      drift: false,
      chapters: true,
      count: { duration: 1.3, ease: "power3.out", grow: 0 },
      mark: { duration: 0.6, ease: "power3.inOut" },
    },
    lively: {
      enter: { distance: 90, scale: 0.88, blur: 8, duration: 0.6, ease: "expo.out" },
      stagger: 0.08,
      words: { mode: "slam", distance: 0, scale: 1.45, blur: 10, duration: 0.5, stagger: 0.07, ease: "expo.out" },
      scene: { kind: "zoom", inDuration: 0.55, outDuration: 0.24 },
      backdrop: ["harbor"],
      chapters: true,
      count: { duration: 1.1, ease: "expo.out", grow: 0.14 },
      mark: { duration: 0.35, ease: "expo.out", flip: true },
    },
  };
  const P = PRESETS[style] || PRESETS.business;
  const drift = finish === "rich" || P.drift !== false;

  const color = (name) => getComputedStyle(root).getPropertyValue(name.startsWith("--") ? name : `--${name}`).trim();
  const many = (targets) => Array.isArray(targets) || targets instanceof NodeList || targets instanceof HTMLCollection;
  const list = (targets) =>
    typeof targets === "string" ? [...document.querySelectorAll(targets)] : many(targets) ? [...targets].flatMap(list) : targets ? [targets] : [];
  const one = (target) => list(target)[0];

  /** **word** in a string becomes a marked word. Escapes the rest. */
  function md(text) {
    const escaped = String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return escaped.replace(/\*\*(.+?)\*\*/g, '<span class="mark">$1</span>');
  }

  /**
   * An element enters. from: "up" (default, rises), "down", "left", "right", "scale", "none"
   * (opacity only). Several targets enter one after another.
   */
  function enter(tl, targets, at, opts = {}) {
    const e = { ...P.enter, ...opts };
    const els = list(targets);
    if (!els.length) return tl;
    const fromState = { opacity: 0 };
    const toState = { opacity: 1, duration: e.duration, ease: e.ease, stagger: els.length > 1 ? opts.stagger ?? P.stagger : 0 };
    const both = (from, to) => {
      Object.assign(fromState, from);
      Object.assign(toState, to);
    };
    const d = e.distance;
    const dir = opts.from ?? "up";
    if (dir === "up") both({ y: d }, { y: 0 });
    if (dir === "down") both({ y: -d }, { y: 0 });
    if (dir === "left") both({ x: -d }, { x: 0 });
    if (dir === "right") both({ x: d }, { x: 0 });
    if (dir === "scale" || (e.scale !== 1 && dir !== "none")) both({ scale: e.scale === 1 ? 0.9 : e.scale }, { scale: 1 });
    if (e.blur && dir !== "none") both({ filter: `blur(${e.blur}px)` }, { filter: "blur(0px)" });
    tl.fromTo(els, fromState, toState, at);
    return tl;
  }

  /** Splits an element's text into word spans (.w > .wi), keeping inner markup. Returns the .wi spans. */
  function words(target) {
    const el = one(target);
    if (!el) return [];
    if (el.dataset.words !== "split") {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      for (const node of nodes) {
        const parts = node.textContent.split(/(\s+)/);
        const frag = document.createDocumentFragment();
        for (const part of parts) {
          if (!part) continue;
          if (/^\s+$/.test(part)) {
            frag.appendChild(document.createTextNode(" "));
            continue;
          }
          const w = document.createElement("span");
          w.className = "w";
          const wi = document.createElement("span");
          wi.className = "wi";
          wi.textContent = part;
          w.appendChild(wi);
          frag.appendChild(w);
        }
        node.parentNode.replaceChild(frag, node);
      }
      el.dataset.words = "split";
    }
    return [...el.querySelectorAll(".wi")];
  }

  /** A line of display text reveals word by word, in the style's way. */
  function revealWords(tl, target, at, opts = {}) {
    const ws = words(target);
    if (!ws.length) return tl;
    const w = { ...P.words, ...opts };
    // Long lines must not take forever: cap the spread of the whole line at 1.2 s.
    const stagger = Math.min(w.stagger, 1.2 / ws.length);
    if (w.mode === "rise") {
      tl.fromTo(ws, { yPercent: 110 }, { yPercent: 0, duration: w.duration, ease: w.ease, stagger }, at);
    } else if (w.mode === "slam") {
      tl.fromTo(
        ws,
        { opacity: 0, scale: w.scale, filter: `blur(${w.blur}px)`, transformOrigin: "50% 60%" },
        { opacity: 1, scale: 1, filter: "blur(0px)", duration: w.duration, ease: w.ease, stagger },
        at,
      );
    } else {
      tl.fromTo(ws, { opacity: 0, y: w.distance }, { opacity: 1, y: 0, duration: w.duration, ease: w.ease, stagger }, at);
    }
    return tl;
  }

  /** Sweeps a marker behind each .mark inside the target (or the target itself). */
  function mark(tl, target, at, opts = {}) {
    const m = { ...P.mark, ...opts };
    const marks = list(target).flatMap((el) => (el.classList.contains("mark") ? [el] : [...el.querySelectorAll(".mark")]));
    marks.forEach((el, i) => {
      let bg = el.querySelector(":scope > .mark-bg");
      el.setAttribute("data-layout-allow-overlap", ""); // the marker sits under the word on purpose
      if (!bg) {
        bg = document.createElement("span");
        bg.className = "mark-bg";
        el.prepend(bg);
      }
      tl.fromTo(bg, { scaleX: 0 }, { scaleX: 1, duration: m.duration, ease: m.ease }, at + i * 0.25);
      // A solid marker (lively) needs the word to turn dark as the block arrives.
      if (m.flip) tl.fromTo(el, { color: color("--text") }, { color: color("--on-accent"), duration: m.duration * 0.6, ease: "none" }, at + i * 0.25 + m.duration * 0.2);
    });
    return tl;
  }

  /** A rule or bar draws from the left. */
  function rule(tl, target, at, opts = {}) {
    tl.fromTo(list(target), { scaleX: 0, transformOrigin: "left center" }, { scaleX: 1, duration: opts.duration ?? 0.8, ease: opts.ease ?? "power3.inOut" }, at);
    return tl;
  }

  /** A number counts up while the voice says it. format(value) controls the text. */
  function count(tl, target, opts) {
    const el = one(target);
    if (!el) return tl;
    const c = { ...P.count, ...opts };
    const decimals = opts.decimals ?? 0;
    const format = opts.format ?? ((v) => (opts.prefix ?? "") + v.toFixed(decimals) + (opts.suffix ?? ""));
    const state = { v: opts.from ?? 0 };
    // Every digit as wide as the others, so a counting number does not jitter.
    el.style.fontVariantNumeric = "tabular-nums";
    el.textContent = format(state.v);
    tl.fromTo(state, { v: opts.from ?? 0 }, { v: opts.to, duration: c.duration, ease: c.ease, onUpdate: () => (el.textContent = format(state.v)) }, opts.at);
    if (c.grow) tl.fromTo(el, { scale: 1 - c.grow, transformOrigin: "left bottom" }, { scale: 1, duration: c.duration, ease: c.ease }, opts.at);
    return tl;
  }

  /** Swaps two groups inside one scene, with the style's cut. */
  function swap(tl, outTarget, inTarget, at) {
    const out = list(outTarget);
    const inn = list(inTarget);
    const k = P.scene.kind;
    if (k === "slide") {
      tl.to(out, { x: -P.scene.distance, duration: 0.32, ease: "power4.in" }, at - 0.32);
      tl.to(out, { opacity: 0, duration: 0.2, ease: "power1.in" }, at - 0.2);
      // The incoming group starts at opacity 0: GSAP renders a fromTo's start state whenever the
      // playhead is before it, and this group shares the scene with the outgoing one.
      tl.fromTo(inn, { x: P.scene.distance, opacity: 0 }, { x: 0, opacity: 1, duration: 0.5, ease: "power4.out" }, at);
    } else if (k === "zoom") {
      tl.to(out, { scale: 1.2, filter: "blur(10px)", duration: 0.22, ease: "power3.in" }, at - 0.22);
      tl.to(out, { opacity: 0, duration: 0.22, ease: "none" }, at - 0.22);
      tl.fromTo(inn, { scale: 0.75, opacity: 0, filter: "blur(10px)" }, { scale: 1, opacity: 1, filter: "blur(0px)", duration: 0.5, ease: "expo.out" }, at);
    } else {
      tl.to(out, { opacity: 0, duration: 0.4, ease: "power2.inOut" }, at - 0.4);
      tl.fromTo(inn, { opacity: 0 }, { opacity: 1, duration: 0.5, ease: "power2.inOut" }, at);
    }
    return tl;
  }

  function sceneIn(tl, stage, at) {
    const s = P.scene;
    if (s.kind === "slide") tl.fromTo(stage, { x: s.distance, opacity: 0.35 }, { x: 0, opacity: 1, duration: s.inDuration, ease: "power4.out" }, at);
    else if (s.kind === "zoom") tl.fromTo(stage, { scale: 0.78, opacity: 0.15, filter: "blur(10px)" }, { scale: 1, opacity: 1, filter: "blur(0px)", duration: s.inDuration, ease: "expo.out" }, at);
    else tl.fromTo(stage, { opacity: 0, scale: 0.985, filter: "blur(8px)" }, { opacity: 1, scale: 1, filter: "blur(0px)", duration: s.inDuration, ease: "power2.out" }, at);
  }

  function sceneOut(tl, stage, end) {
    const s = P.scene;
    const t = end - s.outDuration;
    if (s.kind === "slide") {
      tl.to(stage, { x: -s.distance, duration: s.outDuration, ease: "power4.in" }, t);
      tl.to(stage, { opacity: 0, duration: s.outDuration * 0.65, ease: "power1.in" }, end - s.outDuration * 0.65);
    } else if (s.kind === "zoom") {
      tl.to(stage, { scale: 1.2, filter: "blur(10px)", duration: s.outDuration, ease: "power3.in" }, t);
      tl.to(stage, { opacity: 0.15, duration: s.outDuration, ease: "none" }, t);
    } else {
      tl.to(stage, { opacity: 0, scale: 1.01, filter: "blur(8px)", duration: s.outDuration, ease: "power2.in" }, t);
    }
  }

  /**
   * Scene transitions for the whole video. Each scene is #s<ID> with its content in a .stage
   * child; T is the build's timing. Adds a chapter label (02 / 05) in styles that show one.
   */
  function flow(tl, T, opts = {}) {
    const vertical = root.dataset.format === "vertical";
    const ids = Object.keys(T.scene);
    ids.forEach((id, i) => {
      const stage = document.querySelector(`#s${id} > .stage`);
      if (!stage) return;
      const { start, dur } = T.scene[id];
      // A vertical video is a reel, not a deck: no chapter numbers.
      if (P.chapters && !vertical && i > 0 && opts.chapters !== false) {
        const label = document.createElement("div");
        label.className = "chapter";
        label.innerHTML = `<b>${String(i + 1).padStart(2, "0")}</b> / ${String(ids.length).padStart(2, "0")}`;
        stage.appendChild(label);
      }
      if (i > 0) sceneIn(tl, stage, start);
      if (i < ids.length - 1) sceneOut(tl, stage, start + dur);
    });
    return tl;
  }

  /**
   * The style's background layer, behind every scene. In the compact finish only the lively style
   * drifts: a drifting full-frame glow changes every pixel of every frame, which doubles the size
   * of the video file. The rich finish lets every style drift.
   */
  /**
   * Kite Harbor's night sea: the lantern's warm light and the sea's cool
   * one breathing slowly, fog bands drifting across, wisps rising in a fixed pattern (so every
   * render is the same), two slow wave lines at the bottom. Drifts in every finish.
   */
  function harbor(back, tl, total) {
    const add = (cls, styles = {}) => {
      const el = document.createElement("div");
      el.className = cls;
      el.setAttribute("data-layout-allow-overflow", "");
      Object.assign(el.style, styles);
      back.appendChild(el);
      return el;
    };
    tl.fromTo(add("lantern"), { x: 0, y: 0, scale: 1 }, { x: 60, y: 40, scale: 1.1, duration: total, ease: "sine.inOut" }, 0);
    tl.fromTo(add("moon"), { x: 0, y: 0 }, { x: -50, y: -30, duration: total, ease: "sine.inOut" }, 0);
    [
      { top: 360, width: 1500, from: -700, to: 200 },
      { top: 900, width: 1700, from: 0, to: -620 },
      { top: 1420, width: 1600, from: -500, to: 260 },
    ].forEach((f) => {
      const band = add("fog", { top: `${f.top}px`, width: `${f.width}px` });
      tl.fromTo(band, { x: f.from }, { x: f.to, duration: total, ease: "none" }, 0);
    });
    [
      [120, 1700, 0.0], [930, 1500, 0.15], [520, 1800, 0.3], [300, 1300, 0.45],
      [800, 1750, 0.55], [640, 1200, 0.7], [210, 1600, 0.85], [980, 1100, 0.25],
    ].forEach(([x, y, phase], i) => {
      const w = add("wisp", { left: `${x}px`, top: `${y}px`, opacity: 0 });
      const span = Math.max(8, total * 0.6);
      const start = phase * Math.max(0, total - span);
      tl.fromTo(w, { y: 0, opacity: 0, scale: 0.6 + (i % 3) * 0.2 }, { y: -900, opacity: 0.9, duration: span * 0.25, ease: "sine.out" }, start);
      tl.to(w, { y: -1200, opacity: 0, duration: span * 0.75, ease: "sine.in" }, start + span * 0.25);
    });
    const NS = "http://www.w3.org/2000/svg";
    const sea = document.createElementNS(NS, "svg");
    sea.setAttribute("class", "sea");
    sea.setAttribute("viewBox", "0 0 1480 220");
    sea.setAttribute("data-layout-allow-overflow", "");
    const wave = (y, amp, color, width) => {
      let d = `M0 ${y}`;
      for (let x = 0; x <= 1480; x += 185) d += ` Q ${x + 92} ${y - amp} ${x + 185} ${y}`;
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", d);
      p.setAttribute("fill", "none");
      p.setAttribute("stroke", color);
      p.setAttribute("stroke-width", width);
      sea.appendChild(p);
      return p;
    };
    const w1 = wave(90, 26, "rgba(120, 220, 230, 0.18)", 4);
    const w2 = wave(160, 20, "rgba(120, 220, 230, 0.10)", 3);
    back.appendChild(sea);
    tl.fromTo(w1, { x: 0 }, { x: -185, duration: Math.min(total, 12), ease: "none", repeat: Math.ceil(total / 12) - 1 }, 0);
    tl.fromTo(w2, { x: -90 }, { x: 95, duration: Math.min(total, 16), ease: "none", repeat: Math.ceil(total / 16) - 1 }, 0);
  }

  function backdrop(tl, T) {
    const host = document.getElementById("root");
    const layer = document.createElement("div");
    layer.className = "backdrop";
    // Glows and rings reach past the frame edge on purpose; tell the layout check so.
    layer.setAttribute("data-layout-allow-overflow", "");
    host.prepend(layer);
    const total = T.total;
    const add = (cls) => {
      const el = document.createElement("div");
      el.className = cls;
      el.setAttribute("data-layout-allow-overflow", "");
      layer.appendChild(el);
      return el;
    };
    for (const part of P.backdrop) {
      if (part === "grid") {
        const g = add("bd-grid");
        if (drift) tl.fromTo(g, { x: 0, y: 0 }, { x: -48, y: -32, duration: total, ease: "none" }, 0);
      } else if (part.startsWith("glow-")) {
        const which = part.slice(5);
        const g = add(`bd-glow ${which}`);
        const path = { a: { x: -140, y: 90 }, b: { x: 120, y: -70 }, c: { x: -90, y: -60 } }[which];
        if (drift) tl.fromTo(g, { x: 0, y: 0, scale: 1 }, { ...path, scale: 1.12, duration: total, ease: "sine.inOut" }, 0);
      } else if (part === "rings") {
        const a = add("bd-ring a");
        const b = add("bd-ring b");
        tl.fromTo(a, { rotation: 0, scale: 1 }, { rotation: 25, scale: 1.08, duration: total, ease: "none" }, 0);
        tl.fromTo(b, { rotation: 0 }, { rotation: -90, duration: total, ease: "none" }, 0);
      } else if (part === "harbor") {
        harbor(add("bd-harbor"), tl, total);
      } else if (part === "grain") {
        add("bd-grain");
      } else if (part === "logo" && P.logo) {
        const img = document.createElement("img");
        img.className = "bd-logo";
        img.src = P.logo;
        img.alt = "";
        layer.appendChild(img);
      } else if (part === "progress") {
        const p = add("bd-progress");
        tl.fromTo(p, { scaleX: 0 }, { scaleX: 1, duration: total, ease: "none" }, 0);
      }
    }
    return layer;
  }

  window.Motion = { style, finish, preset: P, color, md, enter, words, revealWords, mark, rule, count, swap, flow, backdrop };
})();
