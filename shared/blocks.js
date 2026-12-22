// Blocks: ready parts for scenes about development work: a table, a terminal or log window, and an
// HTTP request with its response. The build copies this file to assets/blocks.js and blocks.css
// next to it. A block fills its target element with data from data.json and adds its animations
// to the one timeline. Each step starts on a narration line:
//
//   Blocks.table(tl, "#bTable", DATA.settings, { at: at("B1"), rows: ["B2", "B3", "B4"].map(at) });
//   Blocks.terminal(tl, "#cLog", DATA.log, { at: at("C1"), lines: ["C2", "C3"].map(at) });
//   Blocks.http(tl, "#dCall", DATA.call, { at: at("D1"), response: at("D2") });
//
// The blocks are built on Motion: the colours come from the style, and every animation is a tween
// on the timeline, so the renderer can seek any frame. Sizes are estimated from the text, not measured,
// so a frame does not depend on when the fonts load.

(function () {
  const M = window.Motion;
  const CW = 0.6; // advance of a monospace character, in em
  // Opacity of the terminal lines that the voice is not talking about. Every text colour of every
  // style keeps 3:1 against the window at 0.75 or more.
  const DIM = 0.8;

  const one = (target) => (typeof target === "string" ? document.querySelector(target) : target);
  // A block that does not fit says so with console.warn: `check` lists it under Runtime.
  const where = (target) => (typeof target === "string" ? target : "its element");
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const plain = (s) => String(s ?? "").replace(/\*\*|`/g, "");
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const SEGMENTER = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter("en", { granularity: "grapheme" }) : null;
  const graphemes = (s) => (SEGMENTER ? Array.from(SEGMENTER.segment(s), (x) => x.segment) : Array.from(s));

  /**
   * Text from data.json: `code` becomes code, and **word** a mark, as in Motion.md. Long code may
   * break after a "." or a "/".
   */
  function rich(text) {
    return String(text ?? "")
      .split(/(`[^`\n]+`)/)
      .map((part) => (/^`[^`]+`$/.test(part) ? `<code>${esc(part.slice(1, -1)).replace(/([./])(?=\w)/g, "$1<wbr>")}</code>` : M.md(part)))
      .join("");
  }

  /**
   * A value that changes at several moments, such as the focus that moves from row to row. Each
   * change is a fromTo that does not render when it is made, so a seek to any frame shows the
   * value of that moment. changes: [[time, value], ...] in time order.
   */
  function track(tl, target, prop, first, changes, duration = 0.35) {
    gsap.set(target, { [prop]: first });
    let value = first;
    for (const [at, next] of changes) {
      if (next === value || !isFinite(at)) continue;
      tl.fromTo(target, { [prop]: value }, { [prop]: next, duration, ease: "power2.inOut", immediateRender: false }, at);
      value = next;
    }
  }

  /**
   * When each item starts: its own time (a narration line), or a moment after the item before it.
   * own[i] is the item's own time, or null.
   */
  function schedule(count, times, first, gap) {
    const own = Array.from({ length: count }, (_, i) => (typeof times?.[i] === "number" && isFinite(times[i]) ? times[i] : null));
    const start = [];
    for (let i = 0; i < count; i++) start.push(own[i] ?? (i ? start[i - 1] + gap(i - 1) : first));
    return { start, own };
  }

  /** The items with their own time have the focus in turn, until the next one (or until). */
  function focusSpans(own, until) {
    const timed = own.map((t, i) => ({ i, t })).filter((x) => x.t !== null).sort((a, b) => a.t - b.t);
    return timed.map((x, k) => ({ i: x.i, from: x.t, to: k + 1 < timed.length ? timed[k + 1].t : until ?? Infinity }));
  }

  // ----------------------------------------------------------------------------------------------
  // table

  const ICONS = {
    good: '<path pathLength="1" d="M10.5 21.5 L17.5 28.5 L31.5 13.5"/>',
    bad: '<path pathLength="1" d="M13.5 13.5 L28.5 28.5"/><path pathLength="1" d="M28.5 13.5 L13.5 28.5"/>',
    warn: '<path pathLength="1" d="M21 10 V23.5"/><circle cx="21" cy="31.5" r="3"/>',
    info: '<circle cx="21" cy="10.5" r="3"/><path pathLength="1" d="M21 18.5 V32"/>',
  };

  /**
   * A table: column labels over a rule, then one card per row. A row slides in on its own line
   * and glows while the voice talks about it. A tone (good, bad, warn, info) puts an icon before
   * the first cell. In a cell, `code` is code and **word** is marked when the row comes in.
   *   data: { columns: ["Setting", "Value"], rows: [{ cells: ["Flag", "`on`"], tone: "good" }, ["A", "B"]] }
   *   opts: { at, rows: [a time per row], until, size }
   * A row without a time comes in after the row before it, and does not glow. The last row glows
   * until `until`, or to the end of the scene. `size` sets the text size (32 to 40 px is chosen
   * from the target's size).
   */
  function table(tl, target, data, opts = {}) {
    const host = one(target);
    if (!host) return tl;
    const rows = (data.rows ?? []).map((r) => (Array.isArray(r) ? { cells: r } : r ?? { cells: [] }));
    const columns = (data.columns ?? []).map(String);
    const m = clamp(Math.max(columns.length, ...rows.map((r) => (r.cells ?? []).length), 1), 1, 6);
    const cells = rows.map((r) => Array.from({ length: m }, (_, j) => String((r.cells ?? [])[j] ?? "").trim()));
    const tones = rows.map((r) => (ICONS[r.tone] ? r.tone : null));
    const toned = tones.some(Boolean);

    // Column widths follow the amount of text in each column. A column is never narrower than its
    // label or its longest word (min-content in blocks.css).
    const weights = Array.from({ length: m }, (_, j) => {
      const lengths = cells.map((r) => plain(r[j]).length);
      const longest = Math.max(...lengths, 1);
      const average = lengths.reduce((a, b) => a + b, 0) / Math.max(1, lengths.length);
      return clamp(0.7 * longest + 0.3 * average + (j === 0 && toned ? 3 : 0), 7, 50);
    });
    const sum = weights.reduce((a, b) => a + b, 0);

    // The largest text size at which the rows fit the target.
    const W = host.clientWidth || 1600;
    const H = host.clientHeight || 590;
    const height = (fs) => {
      const inner = W - 1.8 * fs - (m - 1) * fs - (toned ? 1.9 * fs : 0);
      let h = columns.length ? Math.max(24, 0.62 * fs) * 1.25 + 20 : 0;
      for (const row of cells) {
        let lines = 1;
        row.forEach((text, j) => {
          const w = Math.max(60, (inner * weights[j]) / sum);
          lines = Math.max(lines, Math.ceil((plain(text).length * fs * (j === 0 ? 0.56 : 0.52)) / w));
        });
        h += lines * fs * 1.3 + 1.3 * fs + 4;
      }
      return h;
    };
    const fs = opts.size ?? [40, 36, 34, 32].find((s) => height(s) <= H) ?? 32;
    if (!opts.size && height(32) > H) console.warn(`Blocks.table: ${cells.length} rows do not fit ${where(target)} at 32 px. Use fewer rows, shorter cells, or a taller element.`);

    host.classList.add("blk", "blk-table");
    host.style.setProperty("--fs", `${fs}px`);
    const grid = el("div", toned ? "blk-grid toned" : "blk-grid");
    grid.style.gridTemplateColumns = weights.map((w) => `minmax(min-content, ${w.toFixed(2)}fr)`).join(" ");
    let head = null;
    let rule = null;
    if (columns.length) {
      head = el("div", "blk-head");
      for (let j = 0; j < m; j++) {
        const th = el("div", j === 0 ? "blk-th blk-th0" : "blk-th");
        th.innerHTML = rich(columns[j] ?? "");
        head.append(th);
      }
      rule = el("div", "blk-rule");
      head.append(rule);
      grid.append(head);
    }
    const cards = cells.map((row, i) => {
      const card = el("div", tones[i] ? `card blk-row tone-${tones[i]}` : "card blk-row");
      const glow = el("div", "blk-glow");
      glow.setAttribute("data-layout-allow-overlap", "");
      card.append(glow);
      row.forEach((text, j) => {
        const td = el("div", j === 0 ? "blk-td blk-td0" : "blk-td");
        if (j === 0 && toned) {
          const icon = el("span", "blk-icon");
          if (tones[i]) icon.innerHTML = `<svg viewBox="0 0 42 42">${ICONS[tones[i]]}</svg>`;
          td.append(icon);
        }
        const tx = el("span", "blk-tx");
        tx.innerHTML = rich(text);
        td.append(tx);
        card.append(td);
      });
      grid.append(card);
      return card;
    });
    host.append(grid);

    const at = opts.at ?? 0;
    if (head) {
      M.enter(tl, head.querySelectorAll(".blk-th"), at, { from: "none" });
      M.rule(tl, rule, at + 0.1);
    }
    const { start, own } = schedule(cards.length, opts.rows, at + (head ? 0.45 : 0), () => 0.12);
    cards.forEach((card, i) => {
      M.enter(tl, card, start[i], { from: "left" });
      const strokes = card.querySelectorAll(".blk-icon path");
      if (strokes.length) tl.fromTo(strokes, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.5, ease: "power2.inOut", stagger: 0.12 }, start[i] + 0.25);
      const dots = card.querySelectorAll(".blk-icon circle");
      if (dots.length) tl.fromTo(dots, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "power2.out" }, start[i] + 0.4);
      M.mark(tl, card, start[i] + 0.45);
    });
    for (const span of focusSpans(own, opts.until)) track(tl, cards[span.i].querySelector(".blk-glow"), "opacity", 0, [[span.from, 1], [span.to, 0]]);
    return tl;
  }

  // ----------------------------------------------------------------------------------------------
  // terminal

  const LINE_TONES = ["ok", "info", "warn", "error", "cmd"];
  const GLYPHS = {
    ok: "M6 12.5l4 4L18 8",
    info: "M12 11v6M12 7.2v.1",
    warn: "M12 6.5v6.5M12 17.3v.1",
    error: "M7.5 7.5l9 9M16.5 7.5l-9 9",
    cmd: "M6.5 7.5l4.5 4.5-4.5 4.5M13 17h5",
  };
  const PROMPT = /^(\s*(?:PS [^>]{0,80}>|[\w.-]+@[\w.-]+(?::[^\s$#]*)?[$#]|[$>%❯]))(?=\s|$)/;
  const LEVEL = "TRACE|TRC|VERBOSE|VRB|DEBUG|DBG|INFO|INF|NOTICE|WARN|WRN|WARNING|ERROR|ERR|FATAL|FTL|CRIT|CRITICAL|PANIC|SUCCESS|OK|PASS|PASSED|FAIL|FAILED";
  // Log and shell highlighting, first match wins: [class, pattern].
  const TOKENS = [
    ["t-str", /https?:\/\/[^\s"'<>()]+/],
    ["t-str", /"(?:[^"\\]|\\.)*"|(?<!\w)'[^'\n]{1,80}'(?!\w)/],
    ["t-ts", /\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?|\b\d{1,2}:\d{2}:\d{2}(?:[.,]\d+)?\b/],
    ["t-ts", /\b[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\b/],
    ["t-lv", new RegExp(`\\b(?:${LEVEL})\\b|^\\s*(?:info|warn|fail|crit|dbug|trce)(?=:)|^\\s*(?:Warning|Error|Fatal|Info|Debug|Success|Passed|Failed|Succeeded)(?=[:!\\s]|$)`)],
    ["t-ex", /\b[\w.]*(?:Exception|Error)\b/],
    ["t-kw", /\b(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/],
    ["t-key", /\b[A-Za-z_][\w.-]*(?==)|\b(?:[A-Z][\w.-]*|[a-z_][\w-]*[A-Z_.][\w.-]*)(?=:(?:\s|$))/],
    ["t-id", /#\d+\b|\b[A-Z][A-Za-z]{0,11}-\d[\w-]*/],
    ["flag", /(?<=\s)--?[A-Za-z][\w-]*/],
  ];
  const TOKEN = new RegExp(TOKENS.map(([, re]) => `(${re.source})`).join("|"), "g");

  function tokenize(text) {
    const out = [];
    let rest = text;
    const prompt = text.match(PROMPT);
    if (prompt) {
      out.push(["t-pr", prompt[1]]);
      rest = text.slice(prompt[1].length);
      const cmd = rest.match(/^(\s+)(\S+)/);
      if (cmd) {
        out.push([null, cmd[1]], ["t-cmd", cmd[2]]);
        rest = rest.slice(cmd[0].length);
      }
    }
    let i = 0;
    TOKEN.lastIndex = 0;
    for (let m = TOKEN.exec(rest); m; m = TOKEN.exec(rest)) {
      if (!m[0]) {
        TOKEN.lastIndex++;
        continue;
      }
      if (m.index > i) out.push([null, rest.slice(i, m.index)]);
      let cls = TOKENS[m.slice(1).findIndex((g) => g !== undefined)][0];
      if (cls === "flag") cls = prompt ? "t-kw" : null;
      out.push([cls, m[0]]);
      i = TOKEN.lastIndex;
    }
    if (i < rest.length) out.push([null, rest.slice(i)]);
    return { tokens: out, prompt: !!prompt };
  }

  // No tone in the data: take it from the level word at the start (ERROR is error, and so on).
  function inferTone(text, prompt) {
    if (prompt) return "cmd";
    const head = text.slice(0, 60);
    if (/\b(?:ERR|ERROR|FTL|FATAL|CRIT|CRITICAL|PANIC|FAIL|FAILED)\b|^\s*(?:fail|crit):|^\s*(?:Error|Failed|Fatal|Unhandled)\b|[✗✘]/.test(head) || /\w(?:Exception|Error)\b/.test(text)) return "error";
    if (/\b(?:WRN|WARN|WARNING)\b|^\s*(?:warn:|Warning\b)/.test(head)) return "warn";
    if (/\b(?:OK|SUCCESS|PASS|PASSED)\b|^\s*(?:Passed|Succeeded|Success|Done)\b|[✓✔]/.test(head)) return "ok";
    return "info";
  }

  /**
   * A terminal or log window. Each line types in at its own time. While the voice talks about a
   * line, it gets a band in its tone, the other lines dim, and its note shows beside the window.
   * The tone (ok, info, warn, error, cmd) comes from the level word when the data has none.
   *   data: { label: "server log", lines: ["$ npm test", { text: "...", tone: "warn", note: "..." }] }
   *   opts: { at, lines: [a time per line], until, size }
   * A line without a time types after the line before it and gets no focus, so its note does not
   * show. The focus stays on the last line until `until`, or to the end of the scene.
   */
  function terminal(tl, target, data, opts = {}) {
    const host = one(target);
    if (!host) return tl;
    const lines = (data.lines ?? []).map((item) => {
      const o = typeof item === "string" ? { text: item } : item ?? {};
      const text = String(o.text ?? "").replace(/\t/g, "    ").replace(/\s*\n\s*/g, " ").trimEnd();
      const { tokens, prompt } = tokenize(text);
      return { text, tokens, tone: LINE_TONES.includes(o.tone) ? o.tone : inferTone(text, prompt), note: o.note ? String(o.note) : "" };
    });
    const withNotes = lines.some((l) => l.note);

    // One text size for all lines, from 30 to 24 px: the largest at which every line fits on one
    // row, else the largest at which the wrapped lines fit the height.
    const W = host.clientWidth || 1600;
    const H = host.clientHeight || 590;
    const winW = W - (withNotes ? 480 : 0);
    const counts = lines.map((l) => graphemes(l.text).length);
    const perRow = (f) => Math.max(8, Math.floor((winW - 56 - 1.8 * f) / (f * CW)));
    const rowHeight = (c, f) => Math.ceil(Math.max(1, c) / perRow(f)) * f * 1.45 + 0.28 * f;
    const heightAt = (f) => 106 + counts.reduce((a, c) => a + rowHeight(c, f), 0);
    const sizes = [32, 31, 30, 29, 28, 27, 26, 25, 24];
    const fs = opts.size ?? sizes.find((f) => heightAt(f) <= H && Math.max(1, ...counts) <= perRow(f)) ?? sizes.find((f) => heightAt(f) <= H) ?? 24;
    if (!opts.size && heightAt(24) > H) console.warn(`Blocks.terminal: ${lines.length} lines do not fit ${where(target)} at 24 px. Use fewer or shorter lines, or a taller element.`);

    host.classList.add("blk", "blk-terminal");
    const win = el("div", "card blk-win");
    const bar = el("div", "blk-bar");
    bar.append(el("i"), el("i"), el("i"));
    if (data.label) bar.append(el("span", "blk-label", data.label));
    const body = el("div", "blk-term-body");
    body.style.fontSize = `${fs}px`;
    const rows = lines.map((l) => {
      const row = el("div", `blk-line tone-${l.tone}`);
      const band = el("div", "blk-band");
      band.setAttribute("data-layout-allow-overlap", "");
      const tag = el("div", "blk-tag");
      tag.innerHTML = `<svg viewBox="0 0 24 24"><path d="${GLYPHS[l.tone]}"/></svg>`;
      // Every character is an <i> with its index; the typing tween moves --n past them.
      const type = el("div", "blk-type");
      let k = 0;
      for (const [cls, s] of l.tokens) {
        const holder = cls ? el("span", cls) : type;
        for (const g of graphemes(s)) {
          const c = el("i", null, g);
          c.style.setProperty("--i", String(k++));
          holder.append(c);
        }
        if (cls) type.append(holder);
      }
      row.append(band, tag, type);
      body.append(row);
      return { row, band, tag, type, length: k };
    });
    win.append(bar, body);
    host.append(win);
    // Each note stands beside its line: its middle on the middle of the line (title bar 66 px, then
    // the top padding of the lines).
    const notes = rows.map(() => null);
    if (withNotes) {
      const panel = el("div", "blk-notes");
      let y = 84;
      lines.forEach((l, i) => {
        const h = rowHeight(counts[i], fs);
        y += h;
        if (!l.note) return;
        const note = el("div", `card blk-note tone-${l.tone}`);
        note.innerHTML = rich(l.note);
        note.style.top = `${Math.round(y - h / 2)}px`;
        panel.append(note);
        notes[i] = note;
      });
      host.append(panel);
    }

    const at = opts.at ?? 0;
    M.enter(tl, win, at, { from: "up" });
    // About 0.55 to 1 s per line, never longer than the time to the next line.
    const typing = rows.map((r) => clamp(0.28 + r.length * 0.0065, 0.55, 1.0));
    const { start, own } = schedule(rows.length, opts.lines, at + 0.5, (i) => typing[i] + 0.12);
    rows.forEach((r, i) => {
      const next = i + 1 < rows.length ? start[i + 1] : Infinity;
      const duration = Math.min(typing[i], Math.max(0.2, next - start[i] - 0.06));
      M.enter(tl, r.tag, start[i], { from: "scale" });
      tl.fromTo(r.type, { "--n": 0 }, { "--n": r.length, duration, ease: "none" }, start[i]);
      track(tl, r.type, "--caret", 0, [[start[i], 1], [Math.min(start[i] + duration + 0.6, next), 0]], 0);
    });
    const spans = focusSpans(own, opts.until);
    if (spans.length) {
      const end = spans[spans.length - 1].to;
      rows.forEach((r, i) => track(tl, r.row, "opacity", 1, [...spans.map((s) => [s.from, s.i === i ? 1 : DIM]), [end, 1]]));
      for (const s of spans) {
        track(tl, rows[s.i].band, "opacity", 0, [[s.from, 1], [s.to, 0]]);
        if (!notes[s.i]) continue;
        track(tl, notes[s.i], "opacity", 0, [[s.from, 1], [s.to, 0]]);
        M.mark(tl, notes[s.i], s.from + 0.45);
      }
    }
    return tl;
  }

  // ----------------------------------------------------------------------------------------------
  // http

  const METHOD_TONES = { GET: "info", POST: "good", PUT: "warn", PATCH: "warn", DELETE: "bad" };
  const STATUS_TONES = { 1: "muted", 2: "good", 3: "info", 4: "warn", 5: "bad" };
  const REASONS = {
    100: "Continue", 200: "OK", 201: "Created", 202: "Accepted", 204: "No Content", 301: "Moved Permanently",
    302: "Found", 303: "See Other", 304: "Not Modified", 307: "Temporary Redirect", 308: "Permanent Redirect",
    400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed",
    408: "Request Timeout", 409: "Conflict", 410: "Gone", 412: "Precondition Failed", 415: "Unsupported Media Type",
    422: "Unprocessable Entity", 423: "Locked", 429: "Too Many Requests", 500: "Internal Server Error",
    501: "Not Implemented", 502: "Bad Gateway", 503: "Service Unavailable", 504: "Gateway Timeout",
  };

  // A compact JSON layout: small objects and lists stay on one line, the rest is indented by 2.
  const inline = (v) =>
    v === null || typeof v !== "object"
      ? JSON.stringify(v)
      : Array.isArray(v)
        ? `[${v.map(inline).join(", ")}]`
        : Object.keys(v).length
          ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(", ")} }`
          : "{}";
  function pretty(v, indent = "", lead = 0) {
    const s = inline(v);
    if (v === null || typeof v !== "object" || lead + s.length <= 44 || !Object.keys(v).length) return s;
    const inner = `${indent}  `;
    const parts = Array.isArray(v)
      ? v.map((x) => inner + pretty(x, inner, inner.length))
      : Object.entries(v).map(([k, x]) => {
          const key = `${JSON.stringify(k)}: `;
          return inner + key + pretty(x, inner, inner.length + key.length);
        });
    const [open, close] = Array.isArray(v) ? ["[", "]"] : ["{", "}"];
    return `${open}\n${parts.join(",\n")}\n${indent}${close}`;
  }

  /** A body from data.json as lines. An object, or JSON on one line, is laid out. */
  function bodyLines(body) {
    if (body == null || body === "") return [];
    let text = typeof body === "string" ? body : pretty(body);
    if (typeof body === "string" && !body.includes("\n") && /^\s*[[{]/.test(body)) {
      try {
        text = pretty(JSON.parse(body));
      } catch {
        // Not JSON: keep the text as it is.
      }
    }
    const lines = text.replace(/\r/g, "").replace(/\t/g, "  ").replace(/\s+$/, "").split("\n");
    const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length));
    return lines.map((l) => l.slice(indent));
  }

  // A placeholder, {itemId} or <what goes here>, shows as a field to fill in.
  const PLACEHOLDER = /(\{[A-Za-z_][\w.-]{0,30}\}|<[A-Za-z][^<>\n]{0,40}>)/;
  const fill = (s) =>
    String(s)
      .split(PLACEHOLDER)
      .map((part, i) => (i % 2 ? `<span class="t-ph">${esc(part)}</span>` : esc(part)))
      .join("");
  const JSON_TOKEN = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|\b(true|false|null)\b|([{}[\],])/g;

  function jsonHtml(line) {
    let out = "";
    let i = 0;
    for (const m of line.matchAll(JSON_TOKEN)) {
      const [whole, str, colon, num, lit, punct] = m;
      out += fill(line.slice(i, m.index));
      if (str) out += `<span class="${colon ? "j-key" : "j-str"}">${fill(str)}</span>${colon ? `<span class="j-p">${esc(colon)}</span>` : ""}`;
      else if (num) out += `<span class="j-num">${num}</span>`;
      else if (lit) out += `<span class="j-num">${lit}</span>`;
      else out += `<span class="j-p">${esc(punct)}</span>`;
      i = m.index + whole.length;
    }
    return out + fill(line.slice(i));
  }

  // A header (Name: value), a form body (a=1&b=2) or plain text.
  function textHtml(line) {
    const header = line.match(/^([A-Za-z][\w-]*)(:)(\s*)(.*)$/);
    if (header) return `<span class="j-key">${esc(header[1])}</span><span class="j-p">:</span>${header[3]}${fill(header[4])}`;
    if (!/^[\w.-]+=/.test(line)) return fill(line);
    return line
      .split("&")
      .map((pair) => {
        const j = pair.indexOf("=");
        return j < 0 ? fill(pair) : `<span class="j-key">${esc(pair.slice(0, j))}</span><span class="j-p">=</span>${fill(pair.slice(j + 1))}`;
      })
      .join('<span class="j-p">&amp;</span>');
  }

  // A URL in parts: a long URL breaks before a "/", "?" or "&". A part breaks inside only when it
  // is wider than the window by itself (blocks.css).
  function urlHtml(url) {
    const m = url.match(/^([a-z][\w+.-]*:\/\/[^/?#\s]*)?([^?#]*)(\?[^#]*)?(#.*)?$/i) ?? [url, "", url, "", ""];
    const [, host = "", path = "", query = "", hash = ""] = m;
    const part = (s) => fill(s).replace(/^:([A-Za-z_]\w*)/, '<span class="t-ph">:$1</span>');
    const seg = (html) => `<span class="u-seg">${html}</span>`;
    const parts = [];
    if (host) parts.push(seg(`<span class="u-host">${esc(host)}</span>`));
    path.split("/").forEach((p, i) => {
      if (i === 0) {
        if (p) parts.push(seg(part(p)));
        return;
      }
      parts.push(seg(`<span class="j-p">/</span>${part(p)}`));
    });
    if (query) {
      query
        .slice(1)
        .split("&")
        .forEach((kv, i) => {
          const j = kv.indexOf("=");
          const key = `<span class="j-key">${part(j < 0 ? kv : kv.slice(0, j))}</span>`;
          const value = j < 0 ? "" : `<span class="j-p">=</span>${part(kv.slice(j + 1))}`;
          parts.push(seg(`<span class="j-p">${i ? "&amp;" : "?"}</span>${key}${value}`));
        });
    }
    if (hash) parts.push(seg(`<span class="u-host">${esc(hash)}</span>`));
    return parts.join("<wbr>");
  }

  /**
   * An HTTP call: the request window (method, URL, headers, body), an arrow, and the response
   * window (status, headers, body), with an optional note under the response. While the request
   * is alone on screen it stays in the middle; when the response comes, it moves left, a packet
   * runs along the arrow, and the response comes in.
   *   data: { request: { method, url, headers: ["Name: value"], body }, response: { status, text, headers, body, note } }
   *   opts: { at, response, note }  (the times of the request, the response and the note)
   * A body is an object (laid out as JSON) or text. {name} and <what goes here> show as
   * placeholders.
   */
  function http(tl, target, data, opts = {}) {
    const host = one(target);
    if (!host) return tl;
    const rq = data.request ?? {};
    const rs = data.response ?? {};
    const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => String(x).trim()).filter(Boolean);
    const method = String(rq.method ?? "GET").toUpperCase();
    const url = String(rq.url ?? "/").trim();
    const reqHeads = list(rq.headers);
    const resHeads = list(rs.headers);
    const reqBody = bodyLines(rq.body);
    const resBody = bodyLines(rs.body);
    const status = parseInt(rs.status, 10) || 200;
    const reason = String(rs.text ?? REASONS[status] ?? "").trim();
    const noteText = String(rs.note ?? "").trim();

    // What each window needs at one code size: its longest code line and the status must not wrap;
    // the URL would like one line, or two when it is long. The code gets the largest size from 30
    // to 24 px at which all of it fits. When it does not fit at 24 px, the code lines still get
    // their room and the URL takes more lines; only when the code alone is too wide, it wraps.
    const W = host.clientWidth || 1600;
    const GAP = 150;
    const PAD = 36;
    const BADGE = 160;
    const longest = (lines) => Math.max(1, ...lines.map((l) => l.length));
    const reqCode = longest([...reqHeads, ...reqBody]);
    const resCode = longest([...resHeads, ...resBody]);
    const urlChars = url.length > 46 ? Math.ceil(url.length / 2) + 4 : url.length;
    const hard = (s) => [2 * PAD + Math.max(BADGE + 16 * CW * s, reqCode * CW * s), 2 * PAD + Math.max(150 + reason.length * 0.6 * 44, resCode * CW * s)];
    const wish = (s) => Math.max(hard(s)[0], 2 * PAD + BADGE + urlChars * CW * s);
    const room = W - GAP;
    let S = 30;
    while (S > 24 && wish(S) + hard(S)[1] > room) S--;
    const [hq, hs] = hard(S);
    const wq = wish(S);
    let reqW;
    if (wq + hs <= room) reqW = Math.round((room * wq) / (wq + hs));
    else if (hq + hs <= room) reqW = room - Math.ceil(hs);
    else reqW = Math.round((room * hq) / (hq + hs));
    const resW = room - reqW;
    // The URL on one line when that keeps it at 26 px or more, else on two.
    const urlRoom = reqW - 2 * PAD - BADGE;
    const oneLine = Math.floor(urlRoom / (Math.max(1, url.length) * CW));
    const urlFit = oneLine >= 26 ? Math.min(32, oneLine) : clamp(Math.floor(urlRoom / ((Math.ceil(url.length / 2) + 4) * CW)), 24, 32);

    // The height, estimated like the widths: the request window, and the response window with the
    // note under it, must fit the element. The code gets smaller, down to 24 px. A body that still
    // does not fit is cut, with a last line that says how many lines are left out, and a warning
    // that `check` shows. The windows start at the top; the arrow points at the middle of the
    // shorter one, so it touches both.
    const H = host.clientHeight || 570;
    const rowsOf = (lines, w, s) => lines.reduce((a, l) => a + Math.max(1, Math.ceil((l.length * CW * s) / (w - 2 * PAD))), 0);
    const codeH = (lines, w, s, cut = false) => (lines.length || cut ? 44 + (rowsOf(lines, w, s) + (cut ? 1 : 0)) * s * 1.45 : 0);
    const urlH = (u) => Math.max(43, Math.max(1, Math.ceil((url.length * CW * u) / (urlRoom * 0.86))) * u * 1.35);
    const noteH = noteText ? 24 + 52 + Math.ceil((noteText.length * 0.52 * 32) / (resW - 70)) * 32 * 1.35 : 0;
    const reqTop = (s) => 97 + urlH(Math.min(urlFit, s + 2)) + codeH(reqHeads, reqW, s);
    const resTop = (s) => 177 + codeH(resHeads, resW, s);
    const tall = (s) => Math.max(reqTop(s) + codeH(reqBody, reqW, s), resTop(s) + codeH(resBody, resW, s) + noteH);
    while (S > 24 && tall(S) > H) S--;
    const U = Math.min(urlFit, S + 2);
    // How many lines of a body fit in the room left under the top of its window, with one row for
    // the line that says the rest is cut.
    const keep = (lines, w, top, limit) => {
      const fits = Math.floor((limit - top - 44) / (S * 1.45));
      if (rowsOf(lines, w, S) <= fits) return lines.length;
      let k = 0;
      while (k < lines.length && rowsOf(lines.slice(0, k + 1), w, S) <= fits - 1) k++;
      return k;
    };
    const reqKeep = keep(reqBody, reqW, reqTop(S), H);
    const resKeep = keep(resBody, resW, resTop(S), H - noteH);
    const reqH = reqTop(S) + codeH(reqBody.slice(0, reqKeep), reqW, S, reqKeep < reqBody.length);
    const resH = resTop(S) + codeH(resBody.slice(0, resKeep), resW, S, resKeep < resBody.length);
    if (reqKeep < reqBody.length) console.warn(`Blocks.http: the request body has ${reqBody.length} lines, and ${reqKeep} fit ${where(target)}. Shorten it, or show it in a scene of its own.`);
    if (resKeep < resBody.length) console.warn(`Blocks.http: the response body has ${resBody.length} lines, and ${resKeep} fit ${where(target)}. Shorten it, or show it in a scene of its own.`);

    host.classList.add("blk", "blk-http");
    host.style.gridTemplateColumns = `${reqW}px ${GAP}px ${resW}px`;
    const code = (win, lines, json, shown = lines.length) => {
      if (!lines.length) return [];
      win.append(el("div", "blk-sep"));
      const box = el("div", "blk-code");
      box.style.fontSize = `${S}px`;
      const rows = lines.slice(0, shown).map((line) => {
        const row = el("div", "blk-cl");
        row.innerHTML = (json ? jsonHtml(line) : textHtml(line)) || " ";
        box.append(row);
        return row;
      });
      if (shown < lines.length) {
        const more = el("div", "blk-cl blk-more", `(${lines.length - shown} more lines)`);
        box.append(more);
        rows.push(more);
      }
      win.append(box);
      return rows;
    };
    const isJson = (lines) => /^\s*[[{]/.test(lines[0] ?? "");

    const reqCol = el("div", "blk-col");
    const reqWin = el("div", `card blk-win tone-${METHOD_TONES[method] ?? "info"}`);
    reqWin.append(el("div", "blk-whead", rq.label ?? "Request"));
    const line1 = el("div", "blk-reqline");
    const badge = el("span", "blk-method", method);
    const urlEl = el("div", "blk-url");
    urlEl.innerHTML = urlHtml(url);
    urlEl.style.fontSize = `${U}px`;
    line1.append(badge, urlEl);
    reqWin.append(line1);
    const reqRows = [...code(reqWin, reqHeads, false), ...code(reqWin, reqBody, isJson(reqBody), reqKeep)];
    reqCol.append(reqWin);

    const arrow = el("div", "blk-arrow");
    arrow.style.marginTop = `${Math.round(Math.min(reqH, resH) / 2 - 22)}px`;
    arrow.innerHTML =
      '<svg viewBox="0 0 150 44" width="150" height="44"><path class="blk-arrow-line" pathLength="1" d="M16 22 H126"/>' +
      '<path class="blk-arrow-head" d="M110 8 L128 22 L110 36"/><circle class="blk-packet" cx="16" cy="22" r="10"/></svg>';

    const resCol = el("div", "blk-col");
    const resWin = el("div", `card blk-win tone-${STATUS_TONES[Math.floor(status / 100)] ?? "muted"}`);
    resWin.append(el("div", "blk-whead", rs.label ?? "Response"));
    const statusRow = el("div", "blk-status");
    const pill = el("span", "blk-pill", String(status));
    statusRow.append(pill);
    const reasonEl = reason ? el("span", "blk-reason", reason) : null;
    if (reasonEl) statusRow.append(reasonEl);
    resWin.append(statusRow);
    const resRows = [...code(resWin, resHeads, false), ...code(resWin, resBody, isJson(resBody), resKeep)];
    resCol.append(resWin);
    let note = null;
    if (noteText) {
      note = el("div", `card blk-note tone-${STATUS_TONES[Math.floor(status / 100)] ?? "muted"}`);
      note.innerHTML = rich(noteText);
      resCol.append(note);
    }
    host.append(reqCol, arrow, resCol);

    const tR = opts.at ?? 0;
    const tS = Math.max(opts.response ?? tR + 1.5, tR + 0.4);
    // With time alone on screen, the request starts in the middle and moves left for the response.
    const centred = tS - tR >= 1.6;
    const a0 = centred ? tS + 0.06 : tS - 0.2;
    const a1 = a0 + 0.45;
    const tIn = a1 - 0.12;
    if (centred) tl.fromTo(reqCol, { x: (W - reqW) / 2 }, { x: 0, duration: 0.55, ease: "power3.inOut" }, tS - 0.5);
    M.enter(tl, reqWin, tR, { from: "up" });
    M.enter(tl, badge, tR + 0.15, { from: "scale" });
    M.enter(tl, urlEl, tR + 0.25, { from: "none" });
    if (reqRows.length) M.enter(tl, reqRows, tR + 0.4, { from: "none", stagger: 0.04 });

    const svg = arrow.firstChild;
    tl.fromTo(svg.querySelector(".blk-arrow-line"), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: a1 - a0, ease: "power2.inOut" }, a0);
    M.enter(tl, svg.querySelector(".blk-arrow-head"), a1 - 0.12, { from: "none" });
    const packet = svg.querySelector(".blk-packet");
    tl.fromTo(packet, { attr: { cx: 16 } }, { attr: { cx: 126 }, duration: a1 - a0, ease: "power2.inOut" }, a0);
    track(tl, packet, "opacity", 0, [[a0, 1], [a1 + 0.05, 0]], 0.2);

    M.enter(tl, resWin, tIn, { from: "left" });
    M.enter(tl, pill, tIn + 0.15, { from: "scale" });
    if (reasonEl) M.enter(tl, reasonEl, tIn + 0.25, { from: "none" });
    if (resRows.length) M.enter(tl, resRows, tIn + 0.35, { from: "none", stagger: 0.04 });
    if (note) {
      const noteAt = opts.note ?? tIn + 0.6;
      M.enter(tl, note, noteAt, { from: "up" });
      M.mark(tl, note, noteAt + 0.4);
    }
    return tl;
  }

  window.Blocks = { table, terminal, http, rich };
})();
