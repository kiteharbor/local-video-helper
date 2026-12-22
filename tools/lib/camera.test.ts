// A video read on camera: each line's take is cut so that its picture starts with its cleaned
// voice and runs until the next line cuts in, and the frame keeps the video's shape.
// Run: npm test.

import assert from "node:assert/strict";
import { test } from "node:test";
import { cameraFrame, cameraGraph, cameraSlots } from "./camera.ts";

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

test("each line's picture runs from its start to the next line's, from where its voice starts in the take", () => {
  // The video starts at 0 with 0.3 s of quiet before A1; A2 follows at 2.8 s, the video ends at 5.
  const lines = [
    { id: "A1", start: 0.3 },
    { id: "A2", start: 2.8 },
  ];
  const slots = cameraSlots(lines, 0, 5, { A1: 0.9, A2: 0.4 });
  // A1's part starts 0.3 s before its voice, so 0.3 s earlier in the take than the trimmed voice.
  assert.deepEqual(slots[0], { id: "A1", at: 0, slot: 2.8, from: 0.6, pre: 0, frames: 84 });
  assert.deepEqual(slots[1], { id: "A2", at: 2.8, slot: 2.2, from: 0.4, pre: 0, frames: 66 });
  assert.equal(slots.reduce((sum, s) => sum + s.slot, 0), 5, "the parts fill the video");
});

test("the parts never drift from the voice, however their lengths round", () => {
  // Ten lines a third of a frame longer than a whole frame count: rounded one by one they would
  // lose three frames by the end.
  const lines = Array.from({ length: 10 }, (_, i) => ({ id: `L${i}`, start: round3(i * 1.011) }));
  const slots = cameraSlots(lines, 0, round3(10 * 1.011), {});
  let frame = 0;
  for (const s of slots) {
    assert.equal(frame, Math.round(s.at * 30), `${s.id} starts on the frame of its line`);
    frame += s.frames;
  }
  assert.equal(frame, Math.round(10 * 1.011 * 30));
});

test("a take that starts too late for the quiet before its line holds its first frame", () => {
  const [first] = cameraSlots([{ id: "A1", start: 0.5 }], 0, 3, { A1: 0.2 });
  assert.deepEqual(first, { id: "A1", at: 0, slot: 3, from: 0, pre: 0.3, frames: 90 });
});

test("the frame is the video's shape unless data.json gives another", () => {
  assert.deepEqual(cameraFrame(true, "vertical"), { width: 1080, height: 1920, aspect: 9 / 16 });
  assert.deepEqual(cameraFrame(true, "landscape"), { width: 1920, height: 1080, aspect: 16 / 9 });
  // A face in the lower half of a vertical video: a wider slice of the camera.
  assert.deepEqual(cameraFrame({ aspect: "9:8", width: 1080 }, "vertical"), { width: 1080, height: 960, aspect: 9 / 8 });
  assert.throws(() => cameraFrame({ aspect: "wide" }, "vertical"), /aspect/);
});

test("a line with no take on camera is black for its time, and the parts join in order", () => {
  const slots = cameraSlots([{ id: "A1", start: 0 }, { id: "A2", start: 2 }], 0, 4, { A1: 0.5 });
  const graph = cameraGraph(slots, { A1: 0 }, cameraFrame(true, "vertical"));
  // Half a frame early, so the take's frame nearest to its start comes first.
  assert.match(graph, /^\[0:v\]setpts=PTS-STARTPTS,trim=start=0\.483,/);
  assert.match(graph, /color=c=black:s=1080x1920:r=30:d=3,setsar=1,trim=end_frame=60,setpts=PTS-STARTPTS\[v1\]/);
  assert.match(graph, /\[v0\]\[v1\]concat=n=2:v=1:a=0\[v\]$/);
  assert.ok(!graph.includes("hflip"));
  assert.ok(cameraGraph(slots, { A1: 0 }, cameraFrame(true, "vertical"), true).includes("hflip"));
});
