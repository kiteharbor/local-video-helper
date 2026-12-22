#!/usr/bin/env node
// One entry point for everything in this repo. Run without arguments for help.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import nodeOk from "./bootstrap/node-ok.cjs";
import { CLEAN, cleanRecording, joinClips, posterFrame, trimmedLead, wavSeconds } from "./lib/audio.ts";
import { cameraFrame, cameraGraph, cameraSlots } from "./lib/camera.ts";
import { CHATTERBOX_VENV, CLI, ENTRY, HYPERFRAMES, IS_WINDOWS, KOKORO_VENV, LOCAL, ROOT, chatterboxPython, chromePath, errorMessage, ffmpeg, ffmpegDir, hyperframes, kokoroPython, npmCli, nvidiaGpu, openInBrowser, portableNode, run, uvPath, venvPython, which } from "./lib/env.ts";
import { exportHtml } from "./lib/export-html.ts";
import { installFfmpeg, installUv } from "./lib/portable.ts";
import { pageOpenRecently, runningGallery, serveGallery } from "./lib/gallery-server.ts";
import { withVideoLock } from "./lib/lock.ts";
import { numberWarnings, pronunciations, spokenText } from "./lib/pronounce.ts";
import { narrationRecording, recordSession, takeStatus, textHash } from "./lib/recorder.ts";
import type { TakeStatus } from "./lib/recorder.ts";
import * as say from "./lib/speech.ts";
import { mcpServers } from "./lib/mcp.ts";
import { STYLES, checkStyle, resolveStyle } from "./lib/styles.ts";
import { subtitleCues, webVtt } from "./lib/subtitles.ts";
import { tryNext } from "./lib/tips.ts";
import { lineFile, speakAll } from "./lib/tts.ts";
import { applyUpdate, changelog, checkUpdate, currentVersion, newer, whatsNew } from "./lib/update.ts";
import { READY_VOICES, VOICES_DIR, clonedVoices, parseVoice, readConfig, readPrefs, referenceVoice, resolveVoice, voiceLabel, voiceProblem, writePrefs } from "./lib/voice.ts";
import type { Config, Line, OptionalCommand, RenderMeta, Timing, VideoData, Voice } from "./lib/types.ts";
import { applyFormat, checkFormat, type Format } from "./lib/formats.ts";

/** A video's four files, read: its name and folders, the facts, the narration lines and the title. */
interface Video {
  name: string;
  dir: string;
  out: string;
  data: VideoData;
  lines: Line[];
  title: string;
}

/** What a build made in videos/<name>/.build, and with which settings. */
interface Built {
  name: string;
  title: string;
  out: string;
  timing: Timing;
  voice: Voice;
  style: string;
  finish: string;
  format: Format;
  subtitles: boolean;
  lines: Line[];
  warnings: string[];
  footage: boolean;
}

/** A rendered version: its details file, and its file name without .mp4. */
type Version = Partial<RenderMeta> & { base: string };

/** A step of a fix: a program to run ("uv", "venv" and "kokoro-venv" are found when it runs), or a download. */
type FixStep = { cmd: string; args: string[]; note?: string; shell?: boolean; run?: undefined } | { run: () => Promise<unknown>; note: string };

/** One line of doctor: what it checks, whether it is ready, and how to fix it when it is not. */
interface Check {
  name: string;
  ok: boolean;
  detail: string;
  fix?: FixStep[] | string;
  optional?: boolean;
}

// Commands that a copy of the tool may leave out: tools/lib/<name>.ts with { help, command }. The
// storyboard publishes its page to one chat service, so the public copy goes without it.
const OPTIONAL: Record<string, OptionalCommand> = {};
for (const name of ["storyboard"]) {
  const file = join(ROOT, "tools", "lib", `${name}.ts`);
  if (existsSync(file)) OPTIONAL[name] = (await import(pathToFileURL(file).href)) as OptionalCommand;
}
const OPTIONAL_HELP = Object.values(OPTIONAL)
  .map((c) => `${c.help}\n`)
  .join("");

const HELP = `Usage: ./video <command> [options]   (in PowerShell, Git Bash, macOS and Linux; in cmd: video)

Start here
  status [--json]              What is installed, which voices and videos exist, whether a new
                               version is out (checked at most every 6 hours), ideas to try.
  update [--check]             Install the newest version (a Git clone pulls main; a ZIP copy
                               fetches it with Git). --check only looks.
         [--from <zip>]        Without Git: install from a ZIP downloaded from GitHub.
  doctor [--fix] [--clone]     Check the tools. --fix installs what is missing. --clone also
                               covers the voice-clone engine (about 9 GB, asks no questions).

Voices
  voices                       List the ready voices, the cloned voices and the voice in use.
  voices --audition [specs]    Make out/voice-audition.mp3: each voice reads the same sentence.
                               Default: the six ready voices. Example specs: kokoro:bf_emma clone:anna
  voices --say "<sentence>"    Make out/voice-test.mp3: one sentence in the voice in use, with the
         [--voice <spec>] [--video <name>]   team's "pronounce" list (and the video's, with --video).
  use-voice <spec>             Remember a voice for your videos on this machine. --clear forgets it.
  voice-add <file> --name <n>  Prepare a 15-30 s recording for cloning, as voices/<n>.wav.
  record --sample <name>       Record that sample on a local page instead.

Styles
  styles                       List the styles: business, modern, lively.
  use-style <style>            Remember a style for your videos on this machine. --clear forgets it.

Videos
  new <name>                   Start videos/<name>/ from the starter.
               [--format vertical]  1080 x 1920 for TikTok, Instagram Reels, YouTube Shorts and X.
                               Default: landscape, 1920 x 1080. The format stays in data.json.
${OPTIONAL_HELP}  record <name>                Read the narration yourself, line by line, on a local page. The page
                               plays the AI take of each line first, to copy its intonation, and
                               shows where your take differs from it. The AI takes are spoken
                               first: only lines that are new or changed.
               [--camera]      On camera: the line shows right under the webcam, each take is a
                               video of you, and the build cuts the picture with the voice
                               ("camera" in data.json, docs/authoring.md "Camera").
               [--no-ai]       No AI takes: the page records on its own, as before.
               [--voice <spec>] Another AI voice than the video's ("reference" in data.json).
  reference <name>             Speak the narration with the AI voice for the recording page, without
                               opening it: "reference" in data.json, else the video's voice, else
                               your choice or the team default. A line spoken before is not spoken
                               again.
  build <name>                 Voice the narration and write videos/<name>/.build/.
  check <name>                 Build, then run the checks (lint, runtime, layout, contrast).
  snap <name> [--at 1,5.5]     Build, then save still frames and contact sheets.
               [--transitions] Frames inside every scene change instead.
  render <name> [--draft]      Build, render out/<name>/<style>-<voice>.mp4, make its slides and
                               interactive page, and show the video page (in the tab that is open,
                               or a new one). --no-open keeps it closed. --no-export skips the
                               slides and the page.
               [--finish compact|rich]        compact (default): smaller file. rich: more
                               motion and texture, 60 fps, several times larger.
               [--subtitles]   The narration drawn on the video, for people who watch with the
                               sound off. Every render also writes it as a WebVTT file (CC).
               [--styles a,b] [--voices x,y] [--finish compact,rich]  Several versions to compare.
  export <name>                Slides (PowerPoint: slides that build click by click, editable texts,
                               the narration in the notes) and an interactive page (one HTML file
                               with a player and a presentation mode) of a rendered version, next to
                               its MP4.
               [--version <file>] [--formats pptx,html]   Default: the newest final render, both.
  gallery                      Open the video page.
  list                         List the videos.

Voice specs: kokoro:<voice> (a ready voice), clone:<name>, recorded, silent, and
elevenlabs:<voice id> (a cloud voice, with your key in ELEVENLABS_API_KEY).
build, check, snap and render take --voice <spec>, --style <style> and --subtitles to try them without editing files.`;

const SAMPLE_TEXT =
  "Hello, this is a short recording of my voice. I read at a calm and natural pace, the way I explain " +
  "something to a new colleague. A new feature goes through a few steps: someone builds it, tests it, " +
  "shows it, and ships it. Each step should feel quick and clear. Thank you for listening.";

const VALUE_OPTIONS = /^--(at|voice|voices|name|sample|style|styles|finish|format|version|formats|from|say|video)$/;
const FINISHES: Record<string, { label: string; about: string; fps: number; encode: string[] }> = {
  compact: { label: "compact", about: "still backdrop, light grain, smaller file (about 10 MB per 90 s)", fps: 30, encode: ["--crf", "21"] },
  rich: { label: "rich", about: "every backdrop drifts, stronger grain, 60 fps, top quality (several times larger)", fps: 60, encode: ["-q", "looks"] },
};
const checkFinish = (id: string): string => {
  if (!FINISHES[id]) throw new Error(`Unknown finish "${id}". Finishes: ${Object.keys(FINISHES).join(", ")}`);
  return id;
};
const [command, ...rest] = process.argv.slice(2);
const flags = new Set(rest.filter((a) => a.startsWith("--")));
const positional = rest.filter((a, i) => !a.startsWith("--") && !VALUE_OPTIONS.test(rest[i - 1] ?? ""));
const option = (name: string): string | undefined => {
  const i = rest.indexOf(name);
  return i >= 0 ? rest[i + 1] : undefined;
};

// ------------------------------------------------------------------------------------------------
// tools: status, doctor

const KOKORO_MODEL = join(homedir(), ".cache", "hyperframes", "tts", "models", "kokoro-v1.0.onnx");

/**
 * The checks behind doctor and status. Everything a machine lacks goes into .local/ without admin
 * rights. A fix is a list of steps: { cmd, args } runs a program ("uv", "kokoro-venv" and "venv" are
 * resolved when the step runs), { run, note } calls a function (a download).
 */
function collectChecks({ clone = false }: { clone?: boolean } = {}): Check[] {
  mkdirSync(LOCAL, { recursive: true });
  const checks: Check[] = [];
  const add = (name: string, ok: unknown, detail: string, fix: FixStep[] | string, extra: { optional?: boolean } = {}): number => checks.push({ name, ok: Boolean(ok), detail, fix: ok ? undefined : fix, ...extra });

  // The video.cmd and ./video wrappers already bring a portable Node.js when there is none with the fix for CVE-2026-111497.
  add(`Node.js ${nodeOk.FIXED_RELEASES}`, nodeOk.patched(process.versions.node), `${process.version}${portableNode() ? " (portable, .local/node)" : ""}`, `Run the tool through ${CLI}: it brings its own Node.js.`);

  // Every pinned package, so an update that adds one (the slide export's) installs it too.
  const deps: Record<string, string> = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).dependencies;
  const versionOf = (dep: string): string | null => {
    try {
      return JSON.parse(readFileSync(join(ROOT, "node_modules", ...dep.split("/"), "package.json"), "utf8")).version;
    } catch {
      return null;
    }
  };
  const stale = Object.entries(deps).filter(([dep, want]) => versionOf(dep) !== want).map(([dep]) => dep);
  const installed = existsSync(HYPERFRAMES) ? versionOf("hyperframes") : null;
  const npm = npmCli();
  const npmDetail = stale.length ? `missing or out of date: ${stale.join(", ")}` : `hyperframes ${installed} and ${Object.keys(deps).length - 1} more`;
  // Only what the tool needs to run: the type checker and its Node.js types are for people who
  // change the tool (npm install brings them).
  add("npm packages", stale.length === 0, npmDetail, [
    npm ? { cmd: process.execPath, args: [npm, "install", "--omit=dev", "--no-fund", "--no-audit"], note: "about 120 MB" } : { cmd: "npm", args: ["install", "--omit=dev"], shell: IS_WINDOWS },
  ]);

  const ff = ffmpegDir();
  add("FFmpeg", ff, ff ?? "not found", [{ run: installFfmpeg, note: "downloads a portable FFmpeg into .local/ffmpeg: 100 MB download, 200 MB on disk" }]);

  const uv = uvPath();
  add("uv (brings Python)", uv, uv ?? "not found", [{ run: installUv, note: "downloads uv into .local/uv, about 20 MB" }]);

  // The ready voices run in their own Python environment, made by uv (it downloads Python itself).
  const kpy = kokoroPython();
  const kokoro = kpy && run(kpy, ["-c", "import kokoro_onnx, soundfile"]).status === 0;
  add("Voice packages (Kokoro)", kokoro, kokoro ? `${relative(ROOT, KOKORO_VENV)}: kokoro-onnx, soundfile` : "missing", [
    ...(kpy ? [] : [{ cmd: "uv", args: ["venv", KOKORO_VENV, "--python", "3.12"], note: "makes the voice environment, with Python if needed" }]),
    { cmd: "uv", args: ["pip", "install", "--python", venvPython(KOKORO_VENV), "kokoro-onnx", "soundfile"] },
  ]);
  add("Voice model (Kokoro, 340 MB)", existsSync(KOKORO_MODEL), existsSync(KOKORO_MODEL) ? "downloaded" : "not downloaded yet", [
    { cmd: process.execPath, args: [HYPERFRAMES, "tts", "Ready.", "-o", join(LOCAL, "warmup.wav")], note: "downloads the model once" },
  ]);

  if (installed) {
    const hf = run(process.execPath, [HYPERFRAMES, "doctor", "--json"]);
    let chrome: { name: string; ok?: boolean; detail?: string } | null | undefined = null;
    try {
      chrome = JSON.parse(hf.stdout).checks.find((c: { name: string }) => c.name === "Chrome");
    } catch {
      // Reported as unknown below.
    }
    add("Chrome for rendering", chrome?.ok, chrome?.detail ?? "unknown", [{ cmd: process.execPath, args: [HYPERFRAMES, "browser", "ensure"], note: "about 150 MB" }]);

    // Our commands always run HyperFrames with telemetry off. This check covers running it by hand.
    const telemetry = run(process.execPath, [HYPERFRAMES, "telemetry", "status"], { env: process.env });
    const off = /Status:\s+disabled/.test(telemetry.stdout.replace(/\x1b\[[0-9;]*m/g, ""));
    add("HyperFrames telemetry off", off, off ? "disabled" : "enabled", [{ cmd: process.execPath, args: [HYPERFRAMES, "telemetry", "disable"] }]);
  }

  // The clone engine is about 9 GB. It is required only with --clone; when a voice merely uses it,
  // it shows as optional, and `doctor --fix` without --clone never installs it.
  if (clone || cloneInUse()) {
    const cpy = chatterboxPython();
    const probe = cpy && run(cpy, ["-c", "import chatterbox, torch; print('NVIDIA GPU' if torch.cuda.is_available() else 'Apple GPU' if torch.backends.mps.is_available() else 'CPU only, slow')"]);
    const ok = probe && probe.status === 0;
    const detail = ok ? `${relative(ROOT, CHATTERBOX_VENV)}, ${probe.stdout.trim()}` : clone ? "not installed" : "not installed (add --clone to install, about 9 GB)";
    add("Voice-clone engine (Chatterbox)", ok, detail, chatterboxFix(), { optional: !clone });
  }
  return checks;
}

function cloneInUse(): boolean {
  const specs: unknown[] = [readConfig().voice, readPrefs().voice];
  for (const name of listDirs(join(ROOT, "videos"))) {
    const file = join(ROOT, "videos", name, "data.json");
    if (!existsSync(file)) continue;
    try {
      specs.push(JSON.parse(readFileSync(file, "utf8")).voice);
    } catch {
      // One broken data.json must not stop status and doctor; its own build names it.
    }
  }
  return specs.some((spec) => {
    try {
      return spec && parseVoice(spec).engine === "chatterbox";
    } catch {
      return false;
    }
  });
}

/** Its own venv with PyTorch (the CUDA build when there is an NVIDIA GPU), Chatterbox and its model. */
function chatterboxFix(): FixStep[] {
  const cuda = which("nvidia-smi") ? ["--index-url", "https://download.pytorch.org/whl/cu124"] : [];
  const py = venvPython(CHATTERBOX_VENV);
  return [
    ...(chatterboxPython() ? [] : [{ cmd: "uv", args: ["venv", CHATTERBOX_VENV, "--python", "3.12"] }]),
    { cmd: "uv", args: ["pip", "install", "--python", py, "torch==2.6.0", "torchaudio==2.6.0", ...cuda], note: "PyTorch, about 3 GB" },
    { cmd: "uv", args: ["pip", "install", "--python", py, "chatterbox-tts==0.1.7"] },
    { cmd: "venv", args: ["-c", "from chatterbox.tts import ChatterboxTTS; ChatterboxTTS.from_pretrained(device='cpu')"], note: "downloads the model once, about 3 GB" },
  ];
}

// A step as a short line for people: repo paths relative, Node.js as "node".
const describeStep = (s: FixStep): string => (s.run ? s.note : `${s.cmd === process.execPath ? "node" : s.cmd} ${s.args.map((a) => (a.startsWith(ROOT) ? relative(ROOT, a) : a)).join(" ")}`);
const describeFix = (fix: Check["fix"]): string => (typeof fix === "string" ? fix : (fix as FixStep[]).map(describeStep).join("  then  "));

async function runFix(check: Check): Promise<boolean> {
  if (typeof check.fix === "string") {
    console.log(`\n${check.name}: ${check.fix}`);
    return false;
  }
  const resolve: Record<string, () => string | null> = { uv: uvPath, venv: chatterboxPython, "kokoro-venv": kokoroPython };
  for (const step of check.fix as FixStep[]) {
    if (step.run) {
      console.log(`\n${check.name}: ${step.note} ...`);
      try {
        await step.run();
      } catch (err) {
        console.log(`${check.name}: ${errorMessage(err)}`);
        return false;
      }
      continue;
    }
    const cmd = resolve[step.cmd] ? resolve[step.cmd]() : step.cmd;
    if (!cmd) {
      console.log(`\n${check.name}: skipped, ${step.cmd} is not available yet.`);
      return false;
    }
    console.log(`\n${check.name}: ${step.note ? `${step.note}: ` : ""}${describeStep(step)}`);
    const r = run(cmd, step.args, { stdio: "inherit", cwd: ROOT, shell: step.shell });
    if (r.status !== 0) {
      console.log(`${check.name}: the command failed (exit ${r.status}).`);
      return false;
    }
  }
  return true;
}

function saveDoctor(checks: Check[]): Check[] {
  const missing = checks.filter((c) => !c.ok && !c.optional);
  mkdirSync(join(ROOT, ".local"), { recursive: true });
  writeFileSync(join(ROOT, ".local", "doctor.json"), JSON.stringify({ checkedAt: new Date().toISOString(), ok: missing.length === 0, checks }, null, 2));
  return missing;
}

async function doctor(): Promise<number> {
  const clone = flags.has("--clone");
  let checks = collectChecks({ clone });
  // Two passes: some checks only appear once an earlier fix is in (Chrome needs the npm packages).
  for (let pass = 0; pass < 2 && flags.has("--fix"); pass++) {
    // Optional checks (the clone engine without --clone) are reported, never installed.
    const open = checks.filter((x) => !x.ok && !x.optional);
    if (!open.length) break;
    for (const c of open) await runFix(c);
    checks = collectChecks({ clone });
  }
  const missing = saveDoctor(checks);
  const json = { ok: missing.length === 0, checks: checks.map((c) => ({ ...c, fix: c.fix && describeFix(c.fix) })) };
  if (flags.has("--json")) {
    console.log(JSON.stringify(json, null, 2));
  } else {
    for (const c of checks) console.log(`${c.ok ? "ok  " : c.optional ? "--  " : "MISS"}  ${c.name.padEnd(34)} ${c.detail}`);
    const open = checks.filter((c) => !c.ok);
    if (open.length) {
      console.log("\nTo fix:");
      for (const c of open) console.log(`  ${c.name}: ${describeFix(c.fix)}`);
      console.log(`\nOr run: ${CLI} doctor --fix${clone ? " --clone" : ""}`);
    } else {
      console.log("\nAll tools are ready.");
    }
  }
  return missing.length ? 1 : 0;
}

async function status(): Promise<number> {
  const firstRun = !existsSync(join(ROOT, ".local", "doctor.json"));
  const checks = collectChecks();
  const missing = saveDoctor(checks);
  const { voice, from, warnings } = resolveVoice({ config: readConfig(), data: null });
  const gpu = nvidiaGpu() ?? (process.platform === "darwin" && process.arch === "arm64" ? "Apple silicon" : null);
  const update = checkUpdate();
  const result = {
    firstRun,
    version: { current: currentVersion(), update },
    whatsNew: whatsNew({ firstRun }),
    tryNext: tryNext(3),
    tools: { ready: missing.length === 0, missing: missing.map((c) => c.name), fix: missing.length ? `${CLI} doctor --fix` : null },
    voice: {
      current: voiceLabel(voice),
      from,
      warnings,
      ready: READY_VOICES.map((v) => ({ spec: `kokoro:${v.id}`, name: v.name, accent: v.accent, gender: v.gender, note: v.note })),
      cloned: clonedVoices().map((n) => `clone:${n}`),
      cloneEngine: chatterboxPython() ? "installed" : `not installed (about 9 GB: ${CLI} doctor --fix --clone)`,
      gpu,
    },
    style: { current: resolveStyle({ config: readConfig(), data: null }).style, from: resolveStyle({ config: readConfig(), data: null }).from, options: STYLES },
    finish: { current: readConfig().finish ?? "compact", options: Object.values(FINISHES).map(({ label, about }) => ({ id: label, about })) },
    videos: videoSummaries(),
    mcp: {
      servers: mcpServers(),
      note: "From this computer's editor settings. Your own tool list in the chat is the truth: extensions can add servers that are not here. Offer each server that fits the topic by name, and read nothing before the user says yes (AGENTS.md section 2).",
    },
  };
  if (flags.has("--json")) {
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }
  console.log(`Version: ${result.version.current}.` + (update.available ? ` A newer version is out${update.latest ? ` (${update.latest})` : ""}. Install it: ${update.how}` : update.available === false ? " It is the newest." : ` ${update.problem ?? ""}`));
  for (const entry of result.whatsNew) console.log(`New in ${entry.version}: ${entry.items.join(" ")}`);
  console.log(result.tools.ready ? "Tools: ready." : `Tools: missing ${result.tools.missing.join(", ")}. Fix: ${result.tools.fix}`);
  console.log(`Voice in use: ${result.voice.current} (${from}).`);
  for (const w of warnings) console.log(`  ${w}`);
  console.log(`Cloned voices: ${result.voice.cloned.join(", ") || "none"}. Clone engine: ${result.voice.cloneEngine}. GPU: ${gpu ?? "none found"}.`);
  console.log(`Style in use: ${result.style.current} (${result.style.from}). Styles: ${STYLES.map((st) => st.id).join(", ")}.`);
  console.log(`Videos: ${result.videos.map((v) => v.name).join(", ") || "none yet"}.`);
  console.log(`MCP servers in your editor: ${result.mcp.servers.map((s) => `${s.name} (${s.kind})`).join(", ") || "none found"}.`);
  if (firstRun) console.log("First run on this machine.");
  if (result.tryNext.length) console.log(`Not tried yet: ${result.tryNext.map((t) => t.title).join(", ")}.`);
  return 0;
}

/** update: installs the newest version, then fetches what the new version needs. */
async function update(): Promise<number> {
  if (flags.has("--check")) {
    const u = checkUpdate({ force: true });
    if (u.available) console.log(`A newer version is out${u.latest ? `: ${u.latest}` : ""}${u.behind ? ` (${u.behind} new changes)` : ""}. You have ${u.current}. Install it: ${u.how}`);
    else if (u.available === false) console.log(`You have the newest version, ${u.current}.`);
    else console.log(`${u.problem}\n${u.how}`);
    for (const entry of u.coming) console.log(`  ${entry.version}: ${entry.items.join(" ")}`);
    return 0;
  }
  const from = option("--from");
  console.log(from ? `Installing the version in ${from} ...` : "Getting the newest version from GitHub ...");
  const { before, after } = applyUpdate({ from });
  console.log(before === after ? `Up to date: ${after}.` : `Updated from ${before} to ${after}.`);
  // The new version may need new packages; its own code checks that, in a new process.
  const doctorRun = run(process.execPath, [ENTRY, "doctor", "--fix"], { stdio: "inherit" });
  if (doctorRun.status !== 0) console.log(`Some tools are not ready yet. Run: ${CLI} doctor --fix`);
  const news = changelog().filter((e) => newer(e.version, before) && !newer(e.version, after));
  if (news.length) {
    console.log("\nWhat is new:");
    for (const entry of news) for (const item of entry.items) console.log(`  - ${item}`);
  }
  console.log("\nStart a new chat now, so the assistant reads the new instructions.");
  return 0;
}

// ------------------------------------------------------------------------------------------------
// voices

/**
 * One sentence in the voice in use (or --voice), with the team's "pronounce" list and, with
 * --video, that video's list: to hear a word before a whole video is rendered again.
 */
function sayOne(config: Config): number {
  const text = option("--say");
  if (!text?.trim() || text.startsWith("--")) throw new Error(`Give the sentence: ${CLI} voices --say "The build logs event four three zero zero one."`);
  const videoName = option("--video");
  if (flags.has("--video") && (!videoName?.trim() || videoName.startsWith("--"))) throw new Error(`Give the video name after --video. Existing videos: ${CLI} list`);
  let data: VideoData | null = null;
  if (videoName) {
    const file = join(ROOT, "videos", videoName, "data.json");
    if (!existsSync(file)) throw new Error(`videos/${videoName}/data.json not found. Existing videos: ${CLI} list`);
    data = JSON.parse(readFileSync(file, "utf8"));
  }
  // A clone that is not on this machine falls back to the team's voice: say so, as build does.
  const { voice, warnings } = resolveVoice({ config, data, flag: option("--voice") });
  for (const w of warnings) console.log(w);
  if (voice.engine === "silent" || voice.engine === "recorded") throw new Error(`The voice in use is "${voiceLabel(voice)}". Give one to test: --voice kokoro:af_heart`);
  const problem = voiceProblem(voice);
  if (problem) throw new Error(problem);
  const said = spokenText(text, pronunciations(config, data));
  const [wav] = speakAll([said], voice, join(ROOT, ".local", "cache", "audition"));
  const mp3 = join(ROOT, "out", "voice-test.mp3");
  mkdirSync(join(ROOT, "out"), { recursive: true });
  joinClips([wav], mp3);
  console.log(`Voice: ${voiceLabel(voice)}`);
  console.log(`Said:  ${said}`);
  for (const w of numberWarnings([["A", "say", text]], [said])) console.log(`Warning: ${w.replace("Line say: ", "")}`);
  console.log(`Listen: ${relative(ROOT, mp3)}`);
  return 0;
}

async function voices(): Promise<number> {
  const config = readConfig();
  if (flags.has("--say")) return sayOne(config);
  if (!flags.has("--audition")) {
    const { voice, from, warnings } = resolveVoice({ config, data: null });
    console.log(`Voice in use: ${voiceLabel(voice)} (${from})`);
    for (const w of warnings) console.log(`  ${w}`);
    console.log("\nReady voices (fast, work on every machine):");
    READY_VOICES.forEach((v, i) => console.log(`  ${i + 1}. kokoro:${v.id.padEnd(11)} ${v.name.padEnd(8)} ${`${v.accent} ${v.gender}`.padEnd(16)} ${v.note ?? ""}`));
    const clones = clonedVoices();
    console.log(`\nCloned voices on this machine: ${clones.length ? clones.map((n) => `clone:${n}`).join(", ") : "none yet (record --sample <name>, or voice-add <file> --name <name>)"}`);
    console.log(`Voice-clone engine: ${chatterboxPython() ? "installed" : `not installed (${CLI} doctor --fix --clone, about 9 GB)`}`);
    console.log("Also: recorded (read the lines yourself: record <video>) and silent.");
    return 0;
  }

  // Specs with spaces or commas between them, like render --voices.
  const given = positional.flatMap((p) => p.split(",")).map((s) => s.trim()).filter(Boolean);
  const specs = given.length ? given : READY_VOICES.map((v) => `kokoro:${v.id}`);
  const dir = join(ROOT, "out", "voice-audition");
  mkdirSync(dir, { recursive: true });
  const clips: Array<{ spec: string; file: string; seconds: number }> = [];
  for (const spec of specs) {
    const voice = parseVoice(spec);
    const problem = voiceProblem(voice);
    if (problem || voice.engine === "silent" || voice.engine === "recorded") {
      console.log(`Skipped ${spec}: ${problem ?? "this option has no sample voice"}.`);
      continue;
    }
    const ready = READY_VOICES.find((v) => v.id === voice.name);
    const intro = voice.clone ? "Hi, this is how my cloned voice sounds." : `Hi, I am ${ready?.name ?? voice.name}.`;
    const [wav] = speakAll([`${intro} This is how a short explainer video sounds in this voice.`], voice, join(ROOT, ".local", "cache", "audition"));
    const file = join(dir, `${voiceLabel(voice).replace(":", "-")}.wav`);
    copyFileSync(wav, file);
    clips.push({ spec: voiceLabel(voice), file, seconds: wavSeconds(wav) });
  }
  if (!clips.length) throw new Error("No voice to audition.");
  const mp3 = join(ROOT, "out", "voice-audition.mp3");
  joinClips(clips.map((c) => c.file), mp3);
  console.log(`\nListen: ${relative(ROOT, mp3)} (one file, in this order)`);
  let t = 0;
  clips.forEach((c, i) => {
    console.log(`  ${i + 1}. ${String(Math.floor(t)).padStart(3)} s  ${c.spec}`);
    t += c.seconds + 0.8;
  });
  console.log(`Single clips: ${relative(ROOT, dir)}`);
  return 0;
}

function useVoice(): number {
  const prefs = readPrefs();
  if (flags.has("--clear")) {
    delete prefs.voice;
    writePrefs(prefs);
    console.log(`Forgot your voice. Videos use the team default: ${readConfig().voice}.`);
    return 0;
  }
  const spec = positional[0];
  if (!spec) throw new Error(`Give a voice spec, for example: ${CLI} use-voice kokoro:bf_emma`);
  const voice = parseVoice(spec);
  const problem = voiceProblem(voice);
  if (problem) throw new Error(`Cannot use ${spec}: ${problem}.`);
  prefs.voice = voiceLabel(voice);
  writePrefs(prefs);
  console.log(`Saved. Your videos on this machine use ${prefs.voice}. A video that sets "voice" in its data.json still uses that one.`);
  return 0;
}

function voiceAdd(): number {
  const input = positional[0];
  const name = option("--name");
  if (!input || !existsSync(input)) throw new Error(`Give an audio file that exists, for example: ${CLI} voice-add voices/me.m4a --name anna`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name ?? "")) throw new Error("Give --name in lower case, for example --name anna");
  return prepareSample(input, name as string);
}

/** Cleans a voice sample into voices/<name>.wav and checks its length. */
function prepareSample(input: string, name: string): number {
  mkdirSync(VOICES_DIR, { recursive: true });
  const out = join(VOICES_DIR, `${name}.wav`);
  // Clean into a temporary file first: the input may be voices/<name>.wav itself, and FFmpeg
  // cannot write the file it reads. The old sample stays until the new one passes the check.
  const tmp = join(VOICES_DIR, `.${name}.preparing.wav`);
  let seconds: number;
  try {
    seconds = cleanRecording(input, tmp, { sampleRate: 24000, maxSeconds: 30 });
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
  if (seconds < 8) {
    rmSync(tmp, { force: true });
    throw new Error(`The sample has only ${seconds.toFixed(1)} s of speech. Record 15 to 30 seconds.`);
  }
  renameSync(tmp, out);
  console.log(`Saved voices/${name}.wav (${seconds.toFixed(1)} s of speech). It stays on this machine and is never committed.`);
  console.log(`Listen to the copy: ${CLI} voices --audition clone:${name}`);
  console.log(`Use it:             ${CLI} use-voice clone:${name}`);
  return 0;
}

// ------------------------------------------------------------------------------------------------
// recording

async function record(): Promise<number> {
  const sample = option("--sample");
  if (flags.has("--sample")) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(sample ?? "")) throw new Error(`Give a name in lower case, for example: ${CLI} record --sample anna`);
    const items = [{ id: sample as string, scene: "", text: SAMPLE_TEXT }];
    const result = await recordSession({
      items,
      dir: VOICES_DIR,
      fileName: (id, ext) => `${id}-sample${ext}`,
      indexFile: join(VOICES_DIR, ".samples.json"),
      title: `Voice sample: ${sample}`,
      open: !flags.has("--no-open"),
      mode: "sample",
      tips: "Quiet room, your normal speaking voice, 20 to 30 cm from the microphone. One take of the whole text is enough. Record only your own voice, or a voice whose owner agreed.",
    });
    if (result[0]!.status !== "ok") throw new Error("No sample was recorded.");
    return prepareSample(result[0]!.file as string, sample as string);
  }

  // A video's narration is recorded on the video page's server, so the two pages link to each
  // other. This command opens the page and waits until the user clicks Done there.
  const video = await loadVideo();
  const rec = await narrationRecording(video.name);
  if (!rec) throw new Error(`videos/${video.name} has no narration to record.`);
  const items = rec.items;
  // The AI takes first: the page plays them before you read, and compares your take with them.
  if (!flags.has("--no-ai")) {
    try {
      if (!(await withVideoLock(video.name, () => speakReference(video), { waitMs: 30000 }))) {
        console.log(`No AI voice can speak these lines on this computer, so the page has no AI takes. Set "reference" in videos/${video.name}/data.json to a voice that works here, or add --no-ai to hide this.`);
      }
    } catch (err) {
      const said = errorMessage(err).split("\n").filter((l) => /[\p{L}\p{N}]/u.test(l));
      console.log(`The AI takes could not be made: ${[said[0], said.length > 1 ? said.at(-1) : ""].filter(Boolean).join(" ")}\nThe page records without them; "${CLI} reference ${video.name}" tries again.`);
    }
  }
  let url = await galleryUrl();
  const camera = flags.has("--camera");
  const page = `${url}record/${video.name}/${camera ? "?camera" : ""}`;
  console.log(`Recording page: ${page}`);
  console.log(`It is part of the video page (${url}#${video.name}): each links to the other.`);
  console.log("Click Done on the recording page when you finish. Ctrl+C stops waiting; the page keeps working.");
  if (!flags.has("--no-open")) openInBrowser(page);
  const started = Date.now();
  for (;;) {
    await new Promise((r) => setTimeout(r, 1500));
    try {
      const r = await fetch(`${url}record/${video.name}/api/done-at`, { signal: AbortSignal.timeout(2000) });
      if (r.ok && Number(await r.text()) > started) break;
    } catch {
      // The server was replaced by a newer one, or stopped: find or start it again.
      url = await galleryUrl();
    }
  }
  const result = takeStatus(items, rec.dir);
  const count = (s: TakeStatus["status"]): number => result.filter((r) => r.status === s).length;
  console.log(`\nRecorded ${count("ok")} of ${items.length} lines${count("stale") ? `, ${count("stale")} need a new take (their text changed)` : ""}.`);
  const voiceIsRecorded = (() => {
    try {
      return parseVoice(video.data.voice).engine === "recorded";
    } catch {
      return false;
    }
  })();
  if (!voiceIsRecorded) console.log(`To use these takes, set "voice": "recorded" in videos/${video.name}/data.json, or add --voice recorded.`);
  if (camera && !video.data.camera) console.log(`To cut the picture of these takes into the video, set "camera": true in videos/${video.name}/data.json (docs/authoring.md, "Camera").`);
  return 0;
}

/**
 * Speaks the lines of a video with its reference voice into the build's audio folder (the same
 * files a build in that voice makes), so the recording page can play them. Only lines that are
 * new or changed are spoken. False when no voice can speak them here.
 */
function speakReference(video: Video): boolean {
  const config = readConfig();
  const picked = referenceVoice({ config, data: video.data, flag: option("--voice") });
  if (!picked) return false;
  for (const w of picked.warnings) console.log(w);
  const dictionary = pronunciations(config, video.data);
  const spoken = video.lines.map(([, , text]) => spokenText(text, dictionary));
  const audioDir = join(video.out, "audio");
  const todo = spoken.filter((text) => !existsSync(lineFile(text, picked.voice, audioDir).out)).length;
  console.log(`AI voice for the recording page: ${voiceLabel(picked.voice)} (${picked.from}). ${todo === 0 ? "Every line is spoken already." : `${todo} of ${spoken.length} lines to speak.`}`);
  if (todo) speakAll(spoken, picked.voice, audioDir);
  return true;
}

async function reference(): Promise<number> {
  const video = await loadVideo();
  if (!speakReference(video)) {
    throw new Error(`No AI voice can speak videos/${video.name} on this computer. Set "reference" in its data.json to a voice that works here (kokoro:af_heart, elevenlabs:<voice id> with your key), or run: ${CLI} doctor --fix`);
  }
  console.log(`Done. ${CLI} record ${video.name} plays these takes before you read each line.`);
  return 0;
}

// ------------------------------------------------------------------------------------------------
// new, list

function newVideo(): number {
  const name = positional[0];
  if (!name || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) throw new Error(`Give a name in kebab-case, for example: ${CLI} new feature-tour`);
  const dir = join(ROOT, "videos", name);
  if (existsSync(dir)) throw new Error(`videos/${name} already exists.`);
  const format = checkFormat(option("--format") ?? readConfig().format ?? "landscape");
  cpSync(join(ROOT, "starter"), dir, { recursive: true, filter: (src) => !src.endsWith(".vertical.html") });
  if (format.id !== "landscape") {
    // A tall frame needs its own layout: the starter's vertical page, and the format in data.json.
    copyFileSync(join(ROOT, "starter", `composition.${format.id}.html`), join(dir, "composition.html"));
    const data = JSON.parse(readFileSync(join(dir, "data.json"), "utf8"));
    writeFileSync(join(dir, "data.json"), JSON.stringify({ format: format.id, ...data }, null, 2) + "\n");
  }
  console.log(`Created videos/${name}/ (${format.id}, ${format.width} x ${format.height}). Write brief.md first, then data.json, narration.mjs and composition.html.`);
  return 0;
}

function listDirs(dir: string): string[] {
  try {
    return readdirSync(dir).filter((d) => statSync(join(dir, d)).isDirectory());
  } catch {
    return [];
  }
}

function videoSummaries(): Array<{ name: string; title: string; rendered: string[] | null }> {
  return listDirs(join(ROOT, "videos"))
    .filter((name) => existsSync(join(ROOT, "videos", name, "narration.mjs")))
    .sort()
    .map((name) => {
      const brief = join(ROOT, "videos", name, "brief.md");
      const title = existsSync(brief) ? (readFileSync(brief, "utf8").match(/^#\s+(.+)$/m)?.[1] ?? name) : name;
      const dir = join(ROOT, "out", name);
      const renders = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".mp4")).map((f) => `out/${name}/${f}`) : [];
      const rendered = renders.length ? renders : null;
      return { name, title, rendered };
    });
}

function list(): number {
  const videos = videoSummaries();
  if (!videos.length) console.log(`No videos yet. Start one: ${CLI} new <name>`);
  for (const v of videos) console.log(`${v.name.padEnd(44)} ${v.rendered ? `${v.rendered.length} render(s)` : "(not rendered)"}  ${v.title}`);
  return 0;
}

// ------------------------------------------------------------------------------------------------
// build

async function loadVideo(): Promise<Video> {
  const name = positional[0];
  if (!name) throw new Error(`Give the video name, for example: ${CLI} build feature-tour`);
  const dir = join(ROOT, "videos", name);
  if (!existsSync(join(dir, "narration.mjs"))) throw new Error(`videos/${name}/narration.mjs not found. Existing videos: ${CLI} list`);
  const data: VideoData = JSON.parse(readFileSync(join(dir, "data.json"), "utf8"));
  const narration = (await import(pathToFileURL(join(dir, "narration.mjs")).href + `?t=${Date.now()}`)).default;
  const lines: Line[] = narration(data, say);
  checkLines(lines);
  const brief = join(dir, "brief.md");
  const title = existsSync(brief) ? (readFileSync(brief, "utf8").match(/^#\s+(.+)$/m)?.[1] ?? name) : name;
  return { name, dir, out: join(dir, ".build"), data, lines, title };
}

/**
 * The user's own takes for each line, cleaned into WAV files. Lines without a take (or whose
 * text changed since) are spoken by the team default voice, so drafts work before recording is
 * done. A final render (strict) refuses to mix voices.
 */
function recordedAudio(video: Video, config: Config, strict: boolean, dictionary: Record<string, string>): string[] {
  const dir = join(video.dir, "recordings");
  const items = video.lines.map(([, id, text]) => ({ id, text }));
  const takes = takeStatus(items, dir);
  const open = takes.filter((t) => t.status !== "ok").map((t) => t.id);
  if (open.length && strict) {
    throw new Error(`${open.length} lines have no current recording: ${open.join(", ")}. Record them: ${CLI} record ${video.name} (or render with --draft).`);
  }
  const audioDir = join(video.out, "audio");
  mkdirSync(audioDir, { recursive: true });
  const wavs = takes.map((take, i) => {
    if (take.status !== "ok") return null;
    const file = take.file as string;
    const source = statSync(file);
    // The clean-up's filters are in the key, so a change to them cleans every take again.
    const key = textHash(`${file}|${source.size}|${source.mtimeMs}|${items[i]!.text}|${CLEAN}`);
    const out = join(audioDir, `rec-${take.id}-${key}.wav`);
    if (!existsSync(out)) cleanRecording(file, out);
    return out;
  });
  if (open.length) {
    const fallback = parseVoice(config.voice);
    console.log(`${open.length} lines have no current recording (${open.join(", ")}). They use ${voiceLabel(fallback)} for now.`);
    const spoken = speakAll(open.map((id) => spokenText(items.find((x) => x.id === id)!.text, dictionary)), fallback, audioDir);
    open.forEach((id, k) => (wavs[items.findIndex((x) => x.id === id)] = spoken[k]));
  }
  // Every line without a take was spoken just above, so no line is left without a file.
  return wavs as string[];
}

async function build({
  quiet = false,
  strict = false,
  voiceSpec = option("--voice"),
  styleId = option("--style"),
  finishId = option("--finish"),
  subtitlesOn,
}: { quiet?: boolean; strict?: boolean; voiceSpec?: string; styleId?: string; finishId?: string; subtitlesOn?: boolean } = {}): Promise<Built> {
  const video = await loadVideo();
  const { name, dir, out, data, lines } = video;
  const config = readConfig();
  const resolved = resolveVoice({ config, data, flag: voiceSpec });
  const voice: Voice = flags.has("--silent") ? { engine: "silent" } : resolved.voice;
  for (const w of resolved.warnings) console.log(w);
  const { style, from: styleFrom } = resolveStyle({ config, data, flag: styleId });
  const finish = checkFinish(finishId ?? data.finish ?? config.finish ?? "compact");
  // The frame belongs to the video, not to a render: its composition is laid out for it.
  const format = checkFormat(data.format ?? "landscape");
  const pauses = { ...config.pauses, ...data.pauses };
  // An export passes what its version was rendered with; otherwise the flag or data.json decides.
  const subtitles = subtitlesOn ?? (flags.has("--subtitles") || data.subtitles === true);
  if (!quiet) console.log(`Voice: ${voiceLabel(voice)} (${flags.has("--silent") ? "--silent" : resolved.from}). Style: ${style} (${styleFrom}). Finish: ${finish}. Format: ${format.id}.${subtitles ? " Subtitles: on the video." : ""}`);

  // The voice gets the spoken forms of the "pronounce" lists; everything else keeps the written text.
  const dictionary = pronunciations(config, data);
  const spoken = lines.map(([, , text]) => spokenText(text, dictionary));
  const warnings = numberWarnings(lines, spoken);
  const wavs = voice.engine === "silent" ? [] : voice.engine === "recorded" ? recordedAudio(video, config, strict, dictionary) : speakAll(spoken, voice, join(out, "audio"));

  // total comes last, when it is known, so timing.json keeps its order: scene, line, total.
  const timing = { scene: {}, line: {} } as Timing;
  const audioTags: string[] = [];
  let t = 0;
  for (const scene of [...new Set(lines.map(([s]) => s))]) {
    const start = t;
    t += pauses.lead + (start === 0 ? (pauses.start ?? 0) : 0);
    for (const [, id, text] of lines.filter(([s]) => s === scene)) {
      t += pauses.before?.[id] ?? 0;
      let dur: number;
      if (voice.engine === "silent") {
        dur = Math.max(1.2, text.split(/\s+/).length / 2.5);
      } else {
        const wav = wavs[lines.findIndex((l) => l[1] === id)];
        dur = wavSeconds(wav);
        audioTags.push(`      <audio id="vo-${id}" data-start="${t.toFixed(3)}" data-duration="${dur.toFixed(3)}" data-track-index="5" data-volume="1" src="audio/${relative(join(out, "audio"), wav)}"></audio>`);
      }
      timing.line[id] = { start: round(t), dur: round(dur), scene };
      const said = spoken[lines.findIndex((l) => l[1] === id)];
      if (!quiet) console.log(`${id.padEnd(4)} ${t.toFixed(2).padStart(6)}s ${dur.toFixed(2).padStart(5)}s  ${text}${said !== text ? `  (said: ${said})` : ""}`);
      t += dur + pauses.gap + (pauses.after?.[id] ?? 0);
    }
    t += pauses.tail - pauses.gap;
    timing.scene[scene] = { start: round(start), dur: round(t - start) };
  }
  timing.total = round(t);
  const cues = subtitleCues(lines, timing);
  const footage = cutFootage(video, timing);
  if (data.camera) footage.push(cutCamera(video, timing, voice));

  // Subtitles on the video: a layer in #root, with the narration audio, and a script after the
  // composition's own, which adds them to its timeline.
  const subtitleLayer = subtitles ? '      <div class="subtitles" id="subtitles"></div>\n' : "";
  const subtitleScript = subtitles ? `<script>window.subtitleCues = ${scriptJson(cues)}; window.subtitleHighlight = ${scriptJson(Array.isArray(data.highlight) ? data.highlight : [])};</script>\n    <script src="assets/subtitles.js"></script>\n  </body>` : "</body>";
  let html = applyFormat(readFileSync(join(dir, "composition.html"), "utf8"), format)
    .replace(/<html\b([^>]*)>/, (_, attrs) => `<html${attrs.replace(/\sdata-(style|finish)="[^"]*"/g, "")} data-style="${style}" data-finish="${finish}">`)
    .replaceAll("__TOTAL__", String(timing.total))
    .replace("<!--NARRATION_AUDIO-->", () => subtitleLayer + audioTags.join("\n"))
    .replace(/<\/body>/, () => subtitleScript)
    .replace("__DATA__", () => scriptJson(data))
    .replace("__TIMING__", () => scriptJson(timing));
  for (const [scene, s] of Object.entries(timing.scene)) {
    html = html.replaceAll(`__${scene}_START__`, String(s.start)).replaceAll(`__${scene}_DUR__`, String(s.dur));
  }
  for (const f of footage) {
    html = html.replaceAll(`__FOOTAGE_${f.key}_START__`, String(f.start)).replaceAll(`__FOOTAGE_${f.key}_DUR__`, String(f.dur));
  }
  const left = [...new Set(html.match(/__[A-Z0-9_]+__/g) ?? [])];
  if (left.length) throw new Error(`composition.html has placeholders with no value: ${left.join(", ")}. Scenes in the narration: ${Object.keys(timing.scene).join(", ")}`);

  mkdirSync(join(out, "assets", "fonts"), { recursive: true });
  copyFileSync(join(ROOT, "node_modules", "gsap", "dist", "gsap.min.js"), join(out, "assets", "gsap.min.js"));
  // Latin and Cyrillic: a video can show Ukrainian names and quotes.
  for (const subset of ["latin", "latin-ext", "cyrillic", "cyrillic-ext"]) {
    copyFileSync(join(ROOT, "node_modules", "@fontsource-variable", "inter", "files", `inter-${subset}-wght-normal.woff2`), join(out, "assets", "fonts", `inter-${subset}.woff2`));
    // Nunito: the rounded heavy letters of the vertical subtitles.
    copyFileSync(join(ROOT, "node_modules", "@fontsource-variable", "nunito", "files", `nunito-${subset}-wght-normal.woff2`), join(out, "assets", "fonts", `nunito-${subset}.woff2`));
  }
  copyFileSync(join(ROOT, "shared", "theme.css"), join(out, "assets", "theme.css"));
  copyFileSync(join(ROOT, "shared", "styles", `${style}.css`), join(out, "assets", "style.css"));
  copyFileSync(join(ROOT, "shared", "motion.js"), join(out, "assets", "motion.js"));
  copyFileSync(join(ROOT, "shared", "subtitles.js"), join(out, "assets", "subtitles.js"));
  copyFileSync(join(ROOT, "shared", "blocks.js"), join(out, "assets", "blocks.js"));
  copyFileSync(join(ROOT, "shared", "blocks.css"), join(out, "assets", "blocks.css"));
  // The logos and fonts of a brand style, when the repo has them.
  for (const part of ["brand", "fonts"]) {
    if (existsSync(join(ROOT, "shared", part))) cpSync(join(ROOT, "shared", part), join(out, "assets", part), { recursive: true });
  }
  if (existsSync(join(dir, "assets"))) cpSync(join(dir, "assets"), join(out, "assets"), { recursive: true });
  for (const f of footage) copyFileSync(f.file, join(out, "assets", `footage-${f.id}.mp4`));
  writeFileSync(join(out, "meta.json"), JSON.stringify({ id: name, name }, null, 2));
  writeFileSync(join(out, "timing.json"), JSON.stringify(timing, null, 2));
  writeFileSync(join(out, "subtitles.vtt"), webVtt(cues));
  writeFileSync(join(out, "index.html"), html);
  if (!quiet) {
    console.log(`\n${timing.total}s, ${lines.length} lines. Built videos/${name}/.build/`);
    for (const w of warnings) console.log(`Warning: ${w}`);
  }
  return { name, title: video.title, out, timing, voice, style, finish, format, subtitles, lines, warnings, footage: footage.length > 0 };
}

/**
 * Footage cut to the narration: a screen or game recording, from data.json "footage":
 *   { "phone": { "src": "footage/tour.mp4", "sound": true, "cuts": [{ "line": "C1", "from": 2, "to": 4.2 }] } }
 * Each cut plays from the start of its line until the next cut's line starts; the first cut starts
 * with its scene, so the picture is there when the scene comes in, and the last one runs to the
 * end of its scene. A cut shorter than its time holds its last frame, a longer one stops early, so
 * the picture always matches the voice whatever the voice's pace. The result goes to
 * assets/footage-<id>.mp4, and the page gets __FOOTAGE_<ID>_START__ and __FOOTAGE_<ID>_DUR__.
 * A cut is made again only when the source, the cuts or the timing change.
 */
function cutFootage(video: Video, timing: Timing): Array<{ id: string; key: string; file: string; start: number; dur: number }> {
  const made: Array<{ id: string; key: string; file: string; start: number; dur: number }> = [];
  for (const [id, spec] of Object.entries(video.data.footage ?? {})) {
    const src = isAbsolute(spec.src) ? spec.src : join(video.dir, spec.src);
    if (!existsSync(src)) throw new Error(`Footage "${id}": ${spec.src} not found.${spec.how ? ` Make it with: ${spec.how}` : ""}`);
    if (!spec.cuts?.length) throw new Error(`Footage "${id}": give at least one cut.`);
    const cuts = spec.cuts.map((given) => {
      const c = video.data.hook === "B" && typeof given.fromB === "number" ? { ...given, from: given.fromB } : given;
      const line = timing.line[c.line];
      if (!line) throw new Error(`Footage "${id}": no narration line ${c.line}.`);
      if (!(c.to > c.from)) throw new Error(`Footage "${id}", line ${c.line}: "to" must be after "from".`);
      return { ...c, at: line.start, scene: line.scene };
    });
    cuts.forEach((c, i) => {
      if (i > 0 && c.at <= cuts[i - 1].at) throw new Error(`Footage "${id}": the cuts must follow the narration, ${c.line} comes before ${cuts[i - 1].line}.`);
    });
    const first = timing.scene[cuts[0]!.scene]!;
    const last = timing.scene[cuts[cuts.length - 1]!.scene]!;
    const start = first.start;
    const end = round(last.start + last.dur);
    const slots = cuts.map((c, i) => round((i < cuts.length - 1 ? cuts[i + 1].at : end) - (i === 0 ? start : c.at)));
    // A phone recording fills most of a vertical frame; in a landscape one it sits beside the text.
    const width = spec.width ?? (video.data.format === "vertical" ? 920 : 720);
    const stat = statSync(src);
    const hash = createHash("sha1").update(JSON.stringify(["g30", stat.size, stat.mtimeMs, cuts.map((c) => [c.from, c.to]), slots, width, !!spec.sound])).digest("hex").slice(0, 12);
    const file = join(video.out, "footage", `${id}-${hash}.mp4`);
    if (!existsSync(file)) {
      mkdirSync(join(video.out, "footage"), { recursive: true });
      const parts = cuts.flatMap((c, i) => {
        const v = `[0:v]trim=start=${c.from}:end=${c.to},setpts=PTS-STARTPTS,fps=30,scale=${width}:-2,tpad=stop_mode=clone:stop_duration=${slots[i]},trim=duration=${slots[i]},setpts=PTS-STARTPTS[v${i}]`;
        const a = `[0:a]atrim=start=${c.from}:end=${c.to},asetpts=PTS-STARTPTS,apad=whole_dur=${slots[i]},atrim=duration=${slots[i]},asetpts=PTS-STARTPTS[a${i}]`;
        return spec.sound ? [v, a] : [v];
      });
      const joined = `${cuts.map((_, i) => `[v${i}]${spec.sound ? `[a${i}]` : ""}`).join("")}concat=n=${cuts.length}:v=1:a=${spec.sound ? 1 : 0}[v]${spec.sound ? "[a]" : ""}`;
      const audio = spec.sound ? ["-map", "[a]", "-c:a", "aac", "-b:a", "160k"] : ["-an"];
      const r = run(ffmpeg(), ["-y", "-v", "error", "-i", src, "-filter_complex", [...parts, joined].join(";"), "-map", "[v]", ...audio,
        "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-g", "30", "-keyint_min", "30", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file]);
      if (r.status !== 0) throw new Error(`Footage "${id}": FFmpeg could not cut ${spec.src}:\n${r.stderr.trim().split("\n").slice(-4).join("\n")}`);
    }
    const key = id.toUpperCase().replace(/[^A-Z0-9]/g, "_");
    made.push({ id, key, file, start, dur: round(end - start) });
  }
  return made;
}

/**
 * The picture of a video read on camera (data.json "camera"): each line's camera take, cut to the
 * narration (lib/camera.ts), as the footage "camera": assets/footage-camera.mp4, with
 * __FOOTAGE_CAMERA_START__ and __FOOTAGE_CAMERA_DUR__ in the page. A line with no camera take for
 * its text is black, and so is every line when the voice is not the recorded one, so a draft
 * builds before the recording is done. Made again only when a take or the timing changes.
 */
function cutCamera(video: Video, timing: Timing, voice: Voice): { id: string; key: string; file: string; start: number; dur: number } {
  if (video.data.footage?.camera) throw new Error(`data.json: "camera" makes the footage named "camera", so give the other footage another name.`);
  const frame = cameraFrame(video.data.camera, video.data.format ?? "landscape");
  const mirror = typeof video.data.camera === "object" && video.data.camera.mirror === true;
  const items = video.lines.map(([, id, text]) => ({ id, text }));
  const takes = voice.engine === "recorded" ? takeStatus(items, join(video.dir, "recordings")).filter((t) => t.status === "ok" && t.camera) : [];
  const scratch = join(video.out, "audio");
  mkdirSync(scratch, { recursive: true });
  const leads: Record<string, number> = {};
  const inputs: Record<string, number> = {};
  const files: string[] = [];
  const stamps: Array<[number, number]> = [];
  for (const take of takes) {
    const file = take.file as string;
    const source = statSync(file);
    // How much the clean-up cut from the take's start: measured once a take.
    const cache = join(scratch, `lead-${take.id}-${textHash(`${file}|${source.size}|${source.mtimeMs}|${CLEAN}`)}.json`);
    if (!existsSync(cache)) writeFileSync(cache, JSON.stringify({ lead: trimmedLead(file, join(scratch, `lead-${take.id}`)) }));
    leads[take.id] = JSON.parse(readFileSync(cache, "utf8")).lead;
    inputs[take.id] = files.push(file) - 1;
    stamps.push([source.size, source.mtimeMs]);
  }
  const black = video.lines.map(([, id]) => id).filter((id) => inputs[id] === undefined);
  if (black.length) console.log(`Camera: ${black.length === video.lines.length ? "no line" : black.join(", ")} ${black.length === video.lines.length ? "has" : "have"} no take on camera${voice.engine === "recorded" ? "" : " in this voice"}, so the picture is black there for now. Record: ${CLI} record ${video.name} --camera`);
  const start = timing.scene[video.lines[0]![0]]!.start;
  const end = timing.total;
  const slots = cameraSlots(video.lines.map(([, id]) => ({ id, start: timing.line[id]!.start })), start, end, leads);
  const hash = createHash("sha1").update(JSON.stringify(["cam3", stamps, slots, inputs, frame, mirror])).digest("hex").slice(0, 12);
  const file = join(video.out, "footage", `camera-${hash}.mp4`);
  if (!existsSync(file)) {
    mkdirSync(join(video.out, "footage"), { recursive: true });
    const r = run(ffmpeg(), ["-y", "-v", "error", ...files.flatMap((f) => ["-i", f]), "-filter_complex", cameraGraph(slots, inputs, frame, mirror), "-map", "[v]", "-an",
      "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-g", "30", "-keyint_min", "30", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file]);
    if (r.status !== 0) throw new Error(`Camera: FFmpeg could not cut the takes:\n${r.stderr.trim().split("\n").slice(-4).join("\n")}`);
  }
  return { id: "camera", key: "CAMERA", file, start, dur: round(end - start) };
}

/**
 * JSON for an inline <script>. "<" becomes <, so a value such as "</script>" cannot end
 * the script early; JavaScript still reads the same string.
 */
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function checkLines(lines: Line[]): void {
  if (!Array.isArray(lines) || !lines.length) throw new Error("narration.mjs must return a list of [scene, id, text].");
  const ids = new Set<string>();
  const closed = new Set<string>();
  let current: string | undefined;
  for (const line of lines) {
    const [scene, id, text, shown] = line;
    if (!/^[A-Z][A-Z0-9]*$/.test(scene ?? "")) throw new Error(`Scene "${scene}" must be capital letters or digits, starting with a letter (A, B, INTRO).`);
    if (!/^[A-Za-z0-9]+$/.test(id ?? "") || ids.has(id)) throw new Error(`Line id "${id}" must be letters or digits and unique.`);
    if (!text?.trim()) throw new Error(`Line ${id} has no text.`);
    if (/[\u2013\u2014]/.test(text)) throw new Error(`Line ${id} has a long dash. Use a comma, a colon or two sentences.`);
    if (shown !== undefined && (typeof shown !== "string" || !shown.trim())) throw new Error(`Line ${id}: its fourth item is the subtitle text, and must be words.`);
    if (/[\u2013\u2014]/.test(shown ?? "")) throw new Error(`Line ${id} has a long dash in its subtitle. Use a comma, a colon or two sentences.`);
    if (scene !== current) {
      if (closed.has(scene)) throw new Error(`Scene ${scene} comes back after another scene. Keep the lines of a scene together.`);
      if (current) closed.add(current);
      current = scene;
    }
    ids.add(id);
  }
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

// ------------------------------------------------------------------------------------------------
// check, snap, render

async function check(): Promise<number> {
  const { out, warnings } = await build({ quiet: true });
  for (const w of warnings) console.log(`Warning: ${w}`);
  if (warnings.length) console.log("");
  return hyperframes(["check", out]);
}

async function snap(): Promise<number> {
  const { out, timing } = await build({ quiet: true });
  const lineEnds = (): number[] => Object.values(timing.line).map((l) => round(Math.max(l.start, l.start + l.dur - 0.15)));
  // Inside each scene change: just before the cut, just after it, and as the new scene settles.
  const cuts = (): number[] => Object.values(timing.scene).slice(1).flatMap((sc) => [sc.start - 0.12, sc.start + 0.1, sc.start + 0.3].map(round));
  const at = option("--at") ?? (flags.has("--transitions") ? cuts() : lineEnds()).join(",");
  const dest = join(out, "snapshots");
  rmSync(dest, { recursive: true, force: true });
  // --describe false: never send frames to a cloud model, even when a GEMINI_API_KEY is set.
  const code = hyperframes(["snapshot", out, "--at", at, "--no-end", "--describe", "false", "-o", dest]);
  if (code === 0) console.log(`\nFrames: ${relative(ROOT, dest)}`);
  return code;
}

async function render(): Promise<number> {
  const draft = flags.has("--draft");
  const split = (v: string | undefined): Array<string | undefined> => (v ? v.split(",").map((x) => x.trim()).filter(Boolean) : [undefined]);
  const styles = split(option("--styles") ?? option("--style")).map((id) => (id ? checkStyle(id) : id));
  const voices = split(option("--voices") ?? option("--voice")).map((v) => (v ? voiceLabel(parseVoice(v)) : v));
  const finishes = split(option("--finish")).map((id) => (id ? checkFinish(id) : id));
  const runs = styles.flatMap((styleId) => voices.flatMap((voiceSpec) => finishes.map((finishId) => ({ styleId, voiceSpec, finishId }))));
  if (runs.length > 1) {
    console.log(`Rendering ${runs.length} versions. A compact one takes about 4 minutes per minute of video, a rich one about twice that, a draft less.`);
  }

  for (const { styleId, voiceSpec, finishId } of runs) {
    const { name, title, out, voice, style, timing, finish, format, subtitles, footage } = await build({ quiet: true, strict: !draft, voiceSpec, styleId, finishId });
    const dir = join(ROOT, "out", name);
    mkdirSync(dir, { recursive: true });
    removeOldVersions(dir);
    const wanted = `${style}-${voiceSlug(voice)}${finish === "rich" ? "-rich" : ""}${subtitles ? "-subtitles" : ""}${draft ? "-draft" : ""}`;
    // The new version renders under a hidden name, so the page keeps the old one until it is done.
    const temp = join(dir, `.${wanted}.rendering.mp4`);
    console.log(`\nRendering ${relative(ROOT, join(dir, `${wanted}.mp4`))} ...`);
    // Drafts stay quick at 30 fps whatever the finish.
    const encode = draft ? ["-q", "draft", "--fps", "30"] : [...FINISHES[finish].encode, "--fps", String(FINISHES[finish].fps)];
    // Screen and game footage has flat, saturated colours that JPEG frames smear.
    const frames = footage ? ["--video-frame-format", "png"] : [];
    const code = hyperframes(["render", out, "-o", temp, ...encode, ...frames, "--quiet"]);
    if (code !== 0) return code;
    const base = putInPlace(temp, dir, wanted);
    const file = join(dir, `${base}.mp4`);
    const sizeMB = Number((statSync(file).size / 1e6).toFixed(1));
    posterFrame(file, join(dir, `${base}.jpg`), Math.round(timing.total * 0.4));
    // The narration as text, for the player's CC button: next to every version, drawn on it or not.
    // Written anew, not copied: a copy keeps the build's time, and the video page skips files older than the video.
    writeFileSync(join(dir, `${base}.vtt`), readFileSync(join(out, "subtitles.vtt")));
    const meta: RenderMeta = { video: name, title, style, voice: voiceLabel(voice), finish, format: format.id, subtitles, draft, seconds: timing.total, sizeMB, renderedAt: new Date().toISOString(), build: buildFingerprint(out) };
    writeFileSync(join(dir, `${base}.json`), JSON.stringify(meta, null, 2));
    console.log(`Video: ${relative(ROOT, file)} (${sizeMB} MB, ${Math.round(timing.total)} s, ${format.id}, style ${style}, voice ${voiceLabel(voice)}, ${finish})`);
    // The slides and the interactive page come with every render, so their buttons are always there.
    if (!flags.has("--no-export")) {
      try {
        await exportVersion(name, { base, ...meta }, ["html", "pptx"]);
      } catch (err) {
        console.log(`Slides and interactive page: not made (${errorMessage(err).split("\n")[0]}). Later: ${CLI} export ${name} --version ${base}`);
      }
    }
  }
  const ideas = tryNext(2);
  if (ideas.length) {
    console.log("\nNot tried on this computer yet:");
    for (const idea of ideas) console.log(`  - ${idea.title}: ${idea.what} Say: "${idea.say}"`);
  }
  // The video page refreshes itself as each version lands, so it shows once, at the end.
  return showGallery({ reuseOpenPage: true });
}

/**
 * Moves a finished render to <base>.mp4 and returns the name it got. Windows cannot replace a
 * file that another program has open, but it can usually rename it, so the old version moves
 * aside first. Some players lock a file completely: the new version then gets the time in its name.
 */
function putInPlace(temp: string, dir: string, base: string): string {
  const file = join(dir, `${base}.mp4`);
  if (existsSync(file)) {
    const aside = join(dir, `.${base}.old-${Date.now()}.mp4`);
    try {
      renameSync(file, aside);
    } catch {
      const time = `${base}-${new Date().toTimeString().slice(0, 8).replaceAll(":", "")}`;
      let stamped = time;
      for (let n = 2; existsSync(join(dir, `${stamped}.mp4`)); n++) stamped = `${time}-${n}`;
      renameSync(temp, join(dir, `${stamped}.mp4`));
      console.log(`${base}.mp4 is open in a player, so this version is saved as ${stamped}.mp4.`);
      return stamped;
    }
    removeOldVersions(dir);
  }
  renameSync(temp, file);
  return base;
}

/** Deletes the old versions that putInPlace moved aside. One that is still open waits for the next render. */
function removeOldVersions(dir: string): void {
  for (const f of readdirSync(dir).filter((f) => /^\..+\.old-\d+\.mp4$/.test(f))) {
    try {
      rmSync(join(dir, f), { force: true });
    } catch {
      // Still open somewhere.
    }
  }
}

/** A short, readable voice name for file names: heart, emma, clone-anna, own-voice, no-voice. */
function voiceSlug(voice: Voice): string {
  if (voice.engine === "kokoro") return (READY_VOICES.find((v) => v.id === voice.name)?.name ?? (voice.name as string)).toLowerCase().replace(/_/g, "-");
  if (voice.engine === "chatterbox") return voice.clone ? `clone-${voice.clone}` : "chatterbox";
  if (voice.engine === "elevenlabs") return `elevenlabs-${(voice.voice_id ?? "").toLowerCase()}`;
  return ({ recorded: "own-voice", silent: "no-voice" } as Record<string, string>)[voice.engine] ?? voice.engine;
}

/** The URL of the local gallery server; starts it in the background if it does not run. */
async function galleryUrl(): Promise<string> {
  let url = await runningGallery();
  if (!url) {
    spawn(process.execPath, [ENTRY, "gallery", "--serve"], { cwd: ROOT, detached: true, stdio: "ignore", windowsHide: true }).unref();
    for (let i = 0; i < 40 && !url; i++) {
      await new Promise((r) => setTimeout(r, 150));
      url = await runningGallery();
    }
  }
  if (!url) throw new Error(`The video page server did not start. Run ${CLI} gallery --serve to see why.`);
  return url;
}

/**
 * The video page, served by the local gallery server; starts it in the background if needed. After
 * a render or an export (reuseOpenPage), a page that is already open shows the new version by
 * itself, so no new tab opens.
 */
async function showGallery({ reuseOpenPage = false }: { reuseOpenPage?: boolean } = {}): Promise<number> {
  const url = await galleryUrl();
  console.log(`\nVideo page: ${url}`);
  console.log(`Videos are in ${join(ROOT, "out")}, one folder per video.`);
  if (flags.has("--no-open")) return 0;
  if (reuseOpenPage && (await pageOpenRecently(url))) console.log("The video page is open in the browser: it shows the new version by itself.");
  else openInBrowser(url);
  return 0;
}

function gallery(): number | Promise<number> {
  if (flags.has("--serve")) {
    serveGallery(); // keeps this process alive until the server has been idle for 30 minutes
    return 0;
  }
  return showGallery();
}

function stylesList(): number {
  const { style, from } = resolveStyle({ config: readConfig(), data: null });
  console.log(`Style in use: ${style} (${from})\n`);
  STYLES.forEach((st, i) => console.log(`  ${i + 1}. ${st.id.padEnd(9)} ${st.looks}.\n               Good for ${st.for}.`));
  console.log(`\nTry them on a video: ${CLI} render <name> --styles business,modern,lively --draft`);
  return 0;
}

function useStyle(): number {
  const prefs = readPrefs();
  if (flags.has("--clear")) {
    delete prefs.style;
    writePrefs(prefs);
    console.log(`Forgot your style. Videos use the team default: ${readConfig().style ?? "business"}.`);
    return 0;
  }
  const id = positional[0];
  if (!id) throw new Error(`Give a style, for example: ${CLI} use-style lively`);
  prefs.style = checkStyle(id);
  writePrefs(prefs);
  console.log(`Saved. Your videos on this machine use the ${id} style. A video that sets "style" in its data.json still uses that one.`);
  return 0;
}

// ------------------------------------------------------------------------------------------------
// export: slides and an interactive page

/**
 * A short hash of a build: the page with its scenes, facts and timing, and the timing itself. The
 * same sources, voice and style give the same hash; "export" uses it to see whether a video
 * changed after a version was rendered.
 */
function buildFingerprint(buildDir: string): string {
  const hash = createHash("sha1");
  for (const file of ["index.html", "timing.json"]) hash.update(readFileSync(join(buildDir, file)));
  return hash.digest("hex").slice(0, 12);
}

/** The rendered versions of a video, newest first, from their details files. */
function renderedVersions(name: string): Version[] {
  const dir = join(ROOT, "out", name);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json") && !f.startsWith(".") && existsSync(join(dir, f.replace(/\.json$/, ".mp4"))))
    .map((f): Version | null => {
      try {
        return { base: f.slice(0, -5), ...JSON.parse(readFileSync(join(dir, f), "utf8")) };
      } catch {
        return null;
      }
    })
    .filter((v): v is Version => Boolean(v))
    .sort((a, b) => String(b.renderedAt).localeCompare(String(a.renderedAt)));
}

async function exportVideo(): Promise<number> {
  const name = positional[0];
  if (!name) throw new Error(`Give the video name, for example: ${CLI} export feature-tour`);
  const formats = (option("--formats") ?? "pptx,html").split(",").map((f) => f.trim().toLowerCase()).filter(Boolean);
  if (!formats.length || formats.some((f) => !["pptx", "html"].includes(f))) throw new Error("--formats takes pptx, html, or both: pptx,html");
  const versions = renderedVersions(name);
  if (!versions.length) throw new Error(`${name} has no rendered version yet. Render it first: ${CLI} render ${name}`);
  const wanted = option("--version");
  const version = wanted ? versions.find((v) => v.base === wanted) : (versions.find((v) => !v.draft) ?? versions[0]);
  if (!version) throw new Error(`There is no version "${wanted}". Versions: ${versions.map((v) => v.base).join(", ")}`);
  await exportVersion(name, version, formats);
  return showGallery({ reuseOpenPage: true });
}

/** Writes the interactive page and the slides of one rendered version (its details file) next to its MP4. */
async function exportVersion(name: string, version: Version, formats: string[]): Promise<void> {
  const chrome = formats.includes("pptx") ? chromePath() : null;
  if (formats.includes("pptx") && !chrome) throw new Error(`The slides need the rendering browser. Run: ${CLI} doctor --fix`);

  console.log(`Exporting ${version.base}: style ${version.style}, voice ${version.voice}.`);
  const built = await build({ quiet: true, strict: false, voiceSpec: version.voice, styleId: version.style, finishId: version.finish, subtitlesOn: version.subtitles === true });
  // The page and the slides take their voice from the MP4, so they need the sources of that render.
  // A render made before the hash was saved is checked by its length.
  const changed = version.build ? version.build !== buildFingerprint(built.out) : Math.abs(built.timing.total - Number(version.seconds)) > 0.05;
  if (changed) {
    const again = `${CLI} render ${name} --style ${version.style} --voice ${version.voice}${version.finish === "rich" ? " --finish rich" : ""}${version.subtitles ? " --subtitles" : ""}${version.draft ? " --draft" : ""}`;
    throw new Error(`The video changed after ${version.base} was rendered (narration, facts or scenes), so its voice no longer fits the pictures. Render it again first:\n  ${again}`);
  }
  const dir = join(ROOT, "out", name);
  // The narration as one track, cut from the video itself, so the page sounds like the video.
  const track = join(built.out, "narration.mp3");
  const cut = run(ffmpeg(), ["-y", "-v", "error", "-i", join(dir, `${version.base}.mp4`), "-vn", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "96k", track]);
  if (cut.status !== 0) throw new Error(`FFmpeg could not take the narration from the video:\n${cut.stderr.trim().split("\n").slice(-3).join("\n")}`);

  // The slides read the page too; without --formats html it stays in .build.
  const htmlFile = formats.includes("html") ? join(dir, `${version.base}.html`) : join(built.out, "export.html");
  const page = exportHtml({ buildDir: built.out, timing: built.timing, lines: built.lines, title: built.title, audioFile: track, outFile: htmlFile });
  if (page.missing.length) console.log(`Not found, so not in the page: ${page.missing.join(", ")}`);
  if (formats.includes("html")) console.log(`Interactive page: ${relative(ROOT, htmlFile)} (${(page.bytes / 1e6).toFixed(1)} MB, opens in any browser)`);
  if (formats.includes("pptx")) {
    // Loaded here: its packages may be missing until doctor --fix, and every other command must still run.
    const slidesLib = await import("./lib/export-pptx.ts").catch((err) => {
      if (err.code === "ERR_MODULE_NOT_FOUND") throw new Error(`The slides need packages that are not installed yet. Run: ${CLI} doctor --fix`);
      throw err;
    });
    const { exportPptx } = slidesLib;
    const pptxFile = join(dir, `${version.base}.pptx`);
    console.log("Making the slides ...");
    const slides = await exportPptx({ htmlFile, timing: built.timing, lines: built.lines, title: built.title, chrome: chrome as string, outFile: pptxFile, width: built.format.width, height: built.format.height });
    console.log(`Slides: ${relative(ROOT, pptxFile)} (${slides.slides} slides, ${slides.clicks} clicks, ${slides.texts} editable texts, ${(slides.bytes / 1e6).toFixed(1)} MB)`);
  }
}

// ------------------------------------------------------------------------------------------------
// run the command (last, so every helper above is defined)

const commands: Record<string, () => unknown> = {
  status,
  doctor,
  voices,
  "use-voice": useVoice,
  "voice-add": voiceAdd,
  record,
  reference,
  styles: stylesList,
  "use-style": useStyle,
  gallery,
  new: newVideo,
  build,
  check,
  snap,
  render,
  export: exportVideo,
  ...Object.fromEntries(Object.entries(OPTIONAL).map(([name, c]) => [name, () => c.command(loadVideo)])),
  update,
  list,
};
// Nothing runs on a Node.js without the fix for CVE-2026-111497: also not a command that a video page server from
// before the update starts with its own Node.js. ./video and video.cmd bring a Node.js with the fix.
if (!nodeOk.patched(process.versions.node)) {
  console.error(`This Node.js (${process.version}) has no fix for CVE-2026-111497. Run the tool through ${CLI}: it brings a Node.js with the fix (${nodeOk.FIXED_RELEASES}).`);
  process.exit(1);
}
// The portable Node.js folders that bootstrap/node.ps1 moved aside, because a process still ran on them.
try {
  for (const name of readdirSync(LOCAL)) if (name.startsWith("node-old-")) rmSync(join(LOCAL, name), { recursive: true, force: true });
} catch {
  // A process still runs on one: the next command tries again.
}
if (!command || !commands[command]) {
  console.log(HELP);
  process.exit(command ? 1 : 0);
}
// Commands that build a video take turns on it (lock.ts). A render waits long for another one.
const BUILDS: Record<string, number> = { build: 30000, check: 30000, snap: 30000, export: 30000, reference: 30000, render: 15 * 60 * 1000 };
try {
  const go = (): unknown => commands[command]!();
  const result = BUILDS[command] && positional[0] ? await withVideoLock(positional[0], go, { waitMs: BUILDS[command] }) : await go();
  process.exitCode = typeof result === "number" ? result : 0;
} catch (err) {
  console.error(`\n${errorMessage(err)}`);
  process.exitCode = 1;
}
