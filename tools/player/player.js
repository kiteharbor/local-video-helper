// The player of an exported page: it plays the narrated scenes in any browser, without the tool.
// The export gives it window.__HF_EXPORT__ = { title, total, scenes: [{ id, start, dur }],
// lines: [{ id, scene, start, dur, text }] }, and the composition gives window.__timelines.main.
// It does what the renderer does while it records: it seeks the paused GSAP timeline, shows each
// timed element only inside its time window, and keeps the narration track in step.
//
// Two modes. The video mode plays like a video; the previous and next buttons, the arrow keys and
// Page Up / Page Down go one scene back or forward, and a click on the picture plays or pauses.
// The presentation mode goes full screen, turns the voice off and builds the picture one
// narration line at a time: a click, the right arrow or Page Down (what presentation clickers
// send) plays the next line's animation and stops. With the voice on, a step says its line.
// "#capture" in the address hides the controls and fixes the stage at 1:1, for the slide export,
// which takes its moments from "built"; "#present" starts in presentation mode.
(function () {
  "use strict";

  var X = window.__HF_EXPORT__;
  var tl = window.__timelines && window.__timelines.main;
  var root = document.getElementById("root");
  if (!X || !tl || !root) return;

  // The frame: 1920 x 1080, or 1080 x 1920 for a vertical video.
  var W = parseInt(root.getAttribute("data-width"), 10) || 1920;
  var H = parseInt(root.getAttribute("data-height"), 10) || 1080;
  var capture = /#capture\b/.test(location.href);
  var present = false;
  var audio = document.getElementById("hf-track");
  var total = X.total;
  var scenes = X.scenes;
  var lines = X.lines.slice().sort(function (a, b) { return a.start - b.start; });

  // Every timed element but the media, as the renderer treats them.
  var timed = [];
  Array.prototype.forEach.call(document.querySelectorAll("[data-start]"), function (el) {
    if (el === root || /^(AUDIO|VIDEO|IMG)$/.test(el.tagName)) return;
    var start = parseFloat(el.getAttribute("data-start")) || 0;
    var dur = parseFloat(el.getAttribute("data-duration"));
    timed.push({ el: el, start: start, end: isFinite(dur) ? start + dur : Infinity });
  });

  var t = 0;
  var playing = false;
  var stopAt = null;
  var last = performance.now();
  // While it is paused at the start of a scene, the stage shows the scene complete, as a video's
  // poster does: at its first moment most of a scene has not arrived yet.
  var poster = null;

  function visibleAt(time, item) {
    var started = time >= item.start - 1e-6;
    // The last clip stays on screen at the very end, as in the rendered video.
    return started && (time < item.end - 1e-6 || item.end >= total - 1e-6);
  }

  // The composition's animations that end, in timeline seconds. Loops (a drifting backdrop) and
  // long runs (a progress bar) never settle, so they do not count.
  function animationSpans() {
    var spans = [];
    if (!tl.getChildren) return spans;
    tl.getChildren(true, true, false).forEach(function (tween) {
      var start = tween.startTime();
      var loops = tween.repeat() === -1;
      for (var p = tween.parent; p && p !== tl; p = p.parent) {
        if (p.repeat() === -1) loops = true;
        start = p.startTime() + start / (p.timeScale() || 1);
      }
      var dur = tween.totalDuration();
      if (!loops && isFinite(dur) && dur <= 8) spans.push({ start: start, end: start + dur });
    });
    return spans;
  }

  // Each line owns the animations that start from a moment before it (before its scene, for the
  // first line of a scene) up to that moment of the next line: a scene starts to change a little
  // before the voice says why. built[i] is when the animations of line i have ended and those of
  // the next line have not started: the picture of that line, complete and still.
  var LEAD = 0.45;
  var sceneById = {};
  scenes.forEach(function (scene) { sceneById[scene.id] = scene; });
  var owns = lines.map(function (l, i) {
    var first = i === 0 || lines[i - 1].scene !== l.scene;
    var scene = sceneById[l.scene];
    return (first && scene ? Math.min(l.start, scene.start) : l.start) - LEAD;
  });
  var spans = animationSpans();
  var built = lines.map(function (l, i) {
    var until = i + 1 < lines.length ? owns[i + 1] : total;
    var end = l.start;
    spans.forEach(function (span) { if (span.start >= owns[i] && span.start < until) end = Math.max(end, span.end); });
    return Math.max(0, Math.min(Math.max(end + 0.05, l.start + 0.2), until - 0.01));
  });

  // A scene complete: the picture of its last line.
  function settled(scene) {
    var at = null;
    lines.forEach(function (l, i) { if (l.scene === scene.id) at = built[i]; });
    return at !== null ? at : Math.max(scene.start, scene.start + scene.dur - 0.75);
  }

  function render() {
    var at = poster === null ? t : poster;
    tl.seek(at, false);
    for (var i = 0; i < timed.length; i++) {
      timed[i].el.style.visibility = visibleAt(at, timed[i]) ? "" : "hidden";
    }
    if (ui) ui.update();
  }

  function clamp(value) {
    return Math.max(0, Math.min(total, value));
  }

  function seek(time) {
    poster = null;
    t = clamp(time);
    stopAt = null;
    if (audio) {
      try {
        audio.currentTime = t;
      } catch (e) {
        // The track is not ready yet; it follows on the next play.
      }
    }
    render();
  }

  function play(until) {
    if (t >= total - 0.01) seek(0);
    if (poster !== null) {
      poster = null;
      render();
    }
    stopAt = typeof until === "number" ? until : null;
    playing = true;
    last = performance.now();
    if (audio) {
      audio.currentTime = t;
      var started = audio.play();
      if (started && started.catch) started.catch(function () { /* Muted or blocked: the clock runs on its own. */ });
    }
    if (ui) ui.update();
  }

  function pause() {
    playing = false;
    stopAt = null;
    if (audio) audio.pause();
    if (ui) ui.update();
  }

  // A step without the voice skips the still moments between its animations: they wait for words
  // that nobody says.
  function skipStill() {
    var next = null;
    for (var i = 0; i < spans.length; i++) {
      var span = spans[i];
      if (span.start <= t && span.end > t) return;
      if (span.start > t && span.start < stopAt && (next === null || span.start < next)) next = span.start;
    }
    var to = next === null ? stopAt : next - 0.05;
    if (to - t > 0.2) {
      t = to;
      if (audio) audio.currentTime = t;
    }
  }

  function tick(now) {
    if (playing) {
      if (audio && !audio.paused && !audio.ended) t = audio.currentTime;
      else t += (now - last) / 1000;
      if (present && stopAt !== null && !voiceOn()) skipStill();
      if (stopAt !== null && t >= stopAt) {
        t = stopAt;
        pause();
      } else if (t >= total) {
        t = total;
        pause();
      }
      render();
    }
    last = now;
    requestAnimationFrame(tick);
  }

  // ---- video mode: scenes

  function sceneIndex() {
    for (var i = scenes.length - 1; i >= 0; i--) if (t >= scenes[i].start - 0.01) return i;
    return 0;
  }

  // Shows a scene: it keeps playing from the scene's start, or, paused, shows the scene complete.
  function showScene(i) {
    var scene = scenes[Math.max(0, Math.min(scenes.length - 1, i))];
    var wasPlaying = playing;
    pause();
    seek(scene.start);
    if (wasPlaying) return play();
    poster = settled(scene);
    render();
  }

  function goScene(delta) {
    showScene(sceneIndex() + delta);
  }

  // ---- presentation mode: one step per narration line

  function voiceOn() {
    return !!audio && !audio.muted;
  }

  // Where step i stops: without the voice, when its picture is complete; with it, after the line
  // is said.
  function stepStop(i) {
    if (!voiceOn()) return built[i];
    var next = lines[i + 1];
    var said = lines[i].start + lines[i].dur + 0.05;
    return Math.max(built[i], Math.min(said, next ? next.start - 0.01 : total));
  }

  function stepsDone() {
    var done = 0;
    for (var i = 0; i < lines.length; i++) if (built[i] <= t + 0.06) done = i + 1;
    return done;
  }

  function nextStep() {
    // A click during a step finishes it at once, as a click does in a slide show.
    if (playing && stopAt !== null) {
      var end = stopAt;
      pause();
      return seek(end);
    }
    var i = stepsDone();
    if (i >= lines.length) return;
    // Start where the line's animation starts: what is before it is still, and with the voice on
    // it would be the rest of the line before, which the presenter has moved past.
    if (t < owns[i]) seek(owns[i]);
    play(stepStop(i));
  }

  function previousStep() {
    pause();
    var done = stepsDone();
    seek(done >= 2 ? built[done - 2] : 0);
  }

  function fit() {
    if (capture) {
      root.style.transform = "";
      return;
    }
    var s = Math.min(window.innerWidth / W, window.innerHeight / H);
    var x = (window.innerWidth - W * s) / 2;
    var y = (window.innerHeight - H * s) / 2;
    root.style.transform = "translate(" + x + "px, " + y + "px) scale(" + s + ")";
  }

  var ui = capture ? null : buildUi();

  function buildUi() {
    var icons = {
      play: '<path d="M8 5.5v13l10.5-6.5z"/>',
      pause: '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>',
      prev: '<path d="M6 5h2v14H6zM19 5.5v13L9.5 12z"/>',
      next: '<path d="M16 5h2v14h-2zM5 5.5v13L14.5 12z"/>',
      sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path class="hfp-wave" d="M15 9a4.2 4.2 0 0 1 0 6M17.5 6.5a7.8 7.8 0 0 1 0 11"/>',
      muted: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path class="hfp-wave" d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>',
      full: '<path class="hfp-line" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    };
    var svg = function (name) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[name] + "</svg>"; };

    var box = document.createElement("div");
    box.className = "hfp";
    box.innerHTML =
      // The play mark of a poster: a press on it is a press on the picture, which plays. The bar's
      // own Play button is the control for the keyboard and screen readers.
      '<span class="hfp-big" aria-hidden="true">' + svg("play") + "</span>" +
      '<div class="hfp-intro" role="status">' +
      "<b>Presenting</b>" +
      "<p>Click, or press <kbd>&rarr;</kbd>, for the next step. The picture builds as in the video.</p>" +
      "<p>The voice is off, so you can talk. <kbd>M</kbd> turns it on: each step then says its line.</p>" +
      "<p><kbd>&larr;</kbd> one step back &middot; <kbd>Esc</kbd> stop</p>" +
      "</div>" +
      '<div class="hfp-bar">' +
      '<button type="button" data-act="toggle" aria-label="Play"></button>' +
      '<button type="button" data-act="prev"></button>' +
      '<button type="button" data-act="next"></button>' +
      '<span class="hfp-time"></span>' +
      '<div class="hfp-track" role="slider" tabindex="0" aria-label="Position" aria-valuemin="0" aria-valuemax="' + Math.round(total) + '"><div class="hfp-fill"></div></div>' +
      '<button type="button" class="hfp-mode" data-act="present" aria-pressed="false" title="Full screen, one step per click, voice off"><span>Present</span></button>' +
      '<button type="button" data-act="mute" aria-label="Mute"></button>' +
      '<button type="button" data-act="full" aria-label="Full screen">' + svg("full") + "</button>" +
      "</div>";
    document.body.appendChild(box);

    var q = function (sel) { return box.querySelector(sel); };
    var track = q(".hfp-track");
    var fill = q(".hfp-fill");
    var intro = q(".hfp-intro");
    scenes.forEach(function (scene, i) {
      if (i === 0) return;
      var mark = document.createElement("span");
      mark.className = "hfp-mark";
      mark.style.left = (scene.start / total) * 100 + "%";
      track.appendChild(mark);
    });

    var fmt = function (s) {
      s = Math.max(0, Math.round(s));
      return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
    };

    // The controls and the mouse pointer hide after a moment without input: while it plays, and
    // all the time in presentation mode, where the audience looks at the picture.
    var idle = null;
    function setIdle(on) {
      box.classList.toggle("hfp-idle", on);
      document.documentElement.classList.toggle("hfp-no-cursor", on);
    }
    function wake() {
      setIdle(false);
      clearTimeout(idle);
      idle = setTimeout(function () { if (playing || present) setIdle(true); }, 2500);
    }

    var introTimer = null;
    function showIntro(on) {
      intro.classList.toggle("hfp-show", on);
      clearTimeout(introTimer);
      if (on) introTimer = setTimeout(function () { showIntro(false); }, 7000);
    }

    var ownFullscreen = false;
    function fullscreen(on) {
      if (on && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        var asked = document.documentElement.requestFullscreen();
        ownFullscreen = true;
        if (asked && asked.catch) asked.catch(function () { ownFullscreen = false; });
      } else if (!on && document.fullscreenElement) {
        document.exitFullscreen();
      }
    }

    // The presenter talks, so the voice is off while presenting, and back as it was after.
    var mutedBefore = false;
    function setPresent(on) {
      if (audio && on !== present) {
        if (on) mutedBefore = audio.muted;
        audio.muted = on ? true : mutedBefore;
      }
      present = on;
      pause();
      if (on) {
        // Each click builds the next line, so the stage shows the real moment, not a poster.
        poster = null;
        render();
        fullscreen(true);
      } else if (ownFullscreen) {
        ownFullscreen = false;
        fullscreen(false);
      }
      showIntro(on);
      update();
      wake();
    }
    // Esc leaves full screen before the page sees the key; leaving it ends the presentation too.
    document.addEventListener("fullscreenchange", function () {
      if (!document.fullscreenElement && present && ownFullscreen) {
        ownFullscreen = false;
        setPresent(false);
      }
    });

    function forward() {
      showIntro(false);
      return present ? nextStep() : goScene(1);
    }
    function back() {
      showIntro(false);
      return present ? previousStep() : goScene(-1);
    }
    function toggle() {
      if (playing) return pause();
      return present ? forward() : play();
    }

    function act(name) {
      if (name === "toggle") return toggle();
      if (name === "prev") return back();
      if (name === "next") return forward();
      if (name === "present") return setPresent(!present);
      if (name === "mute" && audio) {
        audio.muted = !audio.muted;
        return update();
      }
      if (name === "full") return fullscreen(!document.fullscreenElement);
    }

    box.addEventListener("click", function (e) {
      var button = e.target.closest("button");
      if (!button) return;
      // After a mouse click the page shortcuts work again; a keyboard user keeps the focus.
      if (e.detail > 0) button.blur();
      act(button.getAttribute("data-act"));
    });
    // A click on the picture: the next line when presenting, play or pause otherwise.
    document.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest(".hfp-bar, .hfp button")) return;
      if (present) forward();
      else toggle();
    });

    var dragging = false;
    function seekFrom(e) {
      var r = track.getBoundingClientRect();
      seek(((e.clientX - r.left) / r.width) * total);
    }
    track.addEventListener("pointerdown", function (e) {
      dragging = true;
      track.setPointerCapture(e.pointerId);
      seekFrom(e);
    });
    track.addEventListener("pointermove", function (e) { if (dragging) seekFrom(e); });
    // After the mouse lets go, the arrows go scene by scene again; a keyboard user tabs to the track.
    track.addEventListener("pointerup", function () {
      dragging = false;
      track.blur();
    });

    document.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var k = e.key;
      // A focused button takes Space and Enter itself; a focused track moves by 5 seconds.
      if ((k === " " || k === "Enter") && e.target.closest && e.target.closest("button")) return;
      if (document.activeElement === track && (k === "ArrowLeft" || k === "ArrowRight")) {
        e.preventDefault();
        return seek(t + (k === "ArrowRight" ? 5 : -5));
      }
      var handled = true;
      if (k === " " || k === "k" || k === "K") toggle();
      else if (k === "ArrowRight" || k === "ArrowDown" || k === "PageDown") forward();
      else if (k === "ArrowLeft" || k === "ArrowUp" || k === "PageUp") back();
      else if (k === "Home") present ? (pause(), seek(0)) : showScene(0);
      else if (k === "End") { pause(); seek(total); }
      else if (k === "f" || k === "F") act("full");
      else if (k === "m" || k === "M") act("mute");
      else if (k === "p" || k === "P") act("present");
      else if (k === "Escape" && present) setPresent(false);
      else handled = false;
      if (handled) {
        e.preventDefault();
        wake();
      }
    });
    document.addEventListener("pointermove", wake);
    document.addEventListener("pointerdown", wake);
    box.addEventListener("focusin", wake);

    // update() runs on every frame while it plays. An icon that is replaced between the press and
    // the release of the mouse button cancels the click, so an icon changes only with the state.
    function setIcon(button, name) {
      if (button.getAttribute("data-icon") === name) return;
      button.setAttribute("data-icon", name);
      button.innerHTML = svg(name);
    }

    function update() {
      var toggleButton = q('[data-act="toggle"]');
      setIcon(toggleButton, playing ? "pause" : "play");
      toggleButton.setAttribute("aria-label", playing ? "Pause" : present ? "Next step" : "Play");
      setIcon(q('[data-act="prev"]'), "prev");
      setIcon(q('[data-act="next"]'), "next");
      q('[data-act="prev"]').setAttribute("aria-label", present ? "Previous step" : "Previous scene");
      q('[data-act="next"]').setAttribute("aria-label", present ? "Next step" : "Next scene");
      setIcon(q('[data-act="mute"]'), audio && audio.muted ? "muted" : "sound");
      q('[data-act="present"]').setAttribute("aria-pressed", String(present));
      box.classList.toggle("hfp-presenting", present);
      var label = fmt(t) + " / " + fmt(total);
      if (present) {
        var done = stepsDone();
        if (playing) label = "Step " + Math.min(done + 1, lines.length) + " of " + lines.length;
        else label = done === 0 ? lines.length + " steps" : "Step " + done + " of " + lines.length;
      }
      q(".hfp-time").textContent = label;
      fill.style.width = (t / total) * 100 + "%";
      var second = String(Math.round(t));
      if (track.getAttribute("aria-valuenow") !== second) {
        track.setAttribute("aria-valuenow", second);
        track.setAttribute("aria-valuetext", fmt(t) + " of " + fmt(total));
      }
      box.classList.toggle("hfp-playing", playing);
      box.classList.toggle("hfp-start", !playing && !present && t < 0.01);
      if (!playing && !present) setIdle(false);
    }

    document.title = X.title || document.title;
    return { update: update, setPresent: setPresent };
  }

  window.__hfPlayer = {
    seek: function (time) { pause(); seek(time); },
    play: play,
    pause: pause,
    get time() { return t; },
    get presenting() { return present; },
    total: total,
    scenes: scenes,
    lines: lines,
    built: built,
    settled: settled,
  };

  document.documentElement.classList.add(capture ? "hfp-capture" : "hfp-on");
  window.addEventListener("resize", fit);
  fit();
  if (!capture) poster = settled(scenes[0]);
  render();
  if (ui && /#present\b/.test(location.href)) ui.setPresent(true);
  requestAnimationFrame(tick);
})();
