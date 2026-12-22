// A video read on camera (data.json "camera"): the recording page saves each line as a video of
// the reader, and the build cuts those takes into one picture that follows the narration, the way
// cutFootage in video.ts cuts a screen recording. Each line's picture starts where its cleaned
// voice starts, so the lips match the sound, and runs on into the take's quiet end until the next
// line cuts in: jump cuts, with no frozen frames between lines.

import type { CameraSpec } from "./types.ts";

/** One line's part of the camera picture. */
export interface CameraSlot {
  id: string;
  /** Where the part starts in the video, in seconds. */
  at: number;
  /** How long it lasts. */
  slot: number;
  /** Where in the take it starts. */
  from: number;
  /** How long the take's first frame holds before the take plays, when the part starts before the take does. */
  pre: number;
  /**
   * How many frames the part has at 30 fps, counted from the frame its start falls on to the one
   * its end falls on: rounding each part on its own would let the picture drift a frame a line
   * away from the voice.
   */
  frames: number;
}

/** The frame rate of the camera picture. */
export const CAMERA_FPS = 30;

const round = (n: number): number => Math.round(n * 1000) / 1000;

/**
 * The parts of the camera picture, one a line, in the narration's order. A line's part runs from
 * its start to the next line's start; the first one starts with spanStart (its scene's start), the
 * last one ends with spanEnd. leads[id] is how much the clean-up cut from the start of the line's
 * take (trimmedLead): the take is that far ahead of the line's voice.
 */
export function cameraSlots(lines: Array<{ id: string; start: number }>, spanStart: number, spanEnd: number, leads: Record<string, number | undefined>): CameraSlot[] {
  return lines.map((line, i) => {
    const at = i === 0 ? spanStart : line.start;
    const end = i < lines.length - 1 ? lines[i + 1]!.start : spanEnd;
    // The part's first frame is the one its start falls on, so the take starts at that frame's time.
    const first = Math.round(at * CAMERA_FPS);
    const from = (leads[line.id] ?? 0) + (first / CAMERA_FPS - line.start);
    const frames = Math.round(end * CAMERA_FPS) - first;
    return { id: line.id, at: round(at), slot: round(end - at), from: round(Math.max(0, from)), pre: round(Math.max(0, -from)), frames };
  });
}

/** The size the camera picture is scaled to, and the shape kept from the camera's frame. */
export function cameraFrame(spec: CameraSpec | boolean | undefined, format: string): { width: number; height: number; aspect: number } {
  const given = typeof spec === "object" ? spec : {};
  const vertical = format === "vertical";
  const [w, h] = (given.aspect ?? (vertical ? "9:16" : "16:9")).split(":").map(Number);
  if (!(w! > 0 && h! > 0)) throw new Error(`data.json "camera": "aspect" must look like "9:16", not "${given.aspect}".`);
  const aspect = w! / h!;
  const width = Math.round((given.width ?? (vertical ? 1080 : 1920)) / 2) * 2;
  return { width, height: Math.round(width / aspect / 2) * 2, aspect };
}

/**
 * FFmpeg's filter graph for the camera picture: input k is the take of the slot whose id
 * inputs[id] names, and a line with no camera take is black for its time. The result is [v].
 */
export function cameraGraph(slots: CameraSlot[], inputs: Record<string, number | undefined>, frame: { width: number; height: number; aspect: number }, mirror = false): string {
  const { width, height, aspect } = frame;
  const a = aspect.toFixed(6);
  const parts = slots.map((s, i) => {
    const k = inputs[s.id];
    // Each part ends on its frame count, never on its length in seconds (see CameraSlot.frames).
    const end = `trim=end_frame=${s.frames},setpts=PTS-STARTPTS[v${i}]`;
    if (k === undefined) return `color=c=black:s=${width}x${height}:r=${CAMERA_FPS}:d=${round(s.slot + 1)},setsar=1,${end}`;
    return (
      // Half a frame early, so the take's frame nearest to "from" is the part's first one.
      `[${k}:v]setpts=PTS-STARTPTS,trim=start=${round(Math.max(0, s.from - 0.5 / CAMERA_FPS))},setpts=PTS-STARTPTS,fps=${CAMERA_FPS},` +
      `crop=w='min(iw,ih*${a})':h='min(ih,iw/${a})',scale=${width}:${height},setsar=1,${mirror ? "hflip," : ""}` +
      `tpad=start_mode=clone:start_duration=${s.pre}:stop_mode=clone:stop_duration=${round(s.slot + 1)},${end}`
    );
  });
  return [...parts, `${slots.map((_, i) => `[v${i}]`).join("")}concat=n=${slots.length}:v=1:a=0[v]`].join(";");
}
