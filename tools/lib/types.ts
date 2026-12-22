// The shapes that pass between the parts of the tool: a video's files, its timing, a voice, and the
// details file next to each render. Types only: nothing here runs.

/** One narration line: [scene, line id, text the voice says, text to show when it differs]. */
export type Line = [scene: string, id: string, text: string, shown?: string];

/** When each scene and each narration line starts, and how long it lasts, in seconds. */
export interface Timing {
  scene: Record<string, { start: number; dur: number }>;
  line: Record<string, { start: number; dur: number; scene: string }>;
  total: number;
}

/** The pauses around the narration lines, in seconds (config.json and data.json "pauses"). */
export interface Pauses {
  lead: number;
  /** Seconds added before the first line only, such as for a cover the video opens on. */
  start?: number;
  gap: number;
  tail: number;
  /** A longer pause after some lines, by line id: seconds added to the gap (or the tail) after it. */
  after?: Record<string, number>;
  /** A pause before some lines, by line id, inside the line's scene: the scene starts, and its
   * pictures play for this many seconds before the voice. */
  before?: Record<string, number>;
}

/**
 * A voice's settings, from a spec such as kokoro:af_heart or clone:anna (voice.ts). "recorded" and
 * "silent" need no engine; a voice object in data.json may carry the settings of its engine.
 */
export interface Voice {
  engine: string;
  /** Kokoro: the voice id, such as af_heart. */
  name?: string;
  speed?: number;
  /** Chatterbox: "standard" or "turbo", a reference recording and its settings. */
  model?: string;
  reference?: string;
  clone?: string;
  exaggeration?: number;
  cfg_weight?: number;
  temperature?: number;
  /** ElevenLabs (a cloud voice): the voice id, and the voice settings it takes; model is model_id. */
  voice_id?: string;
  stability?: number;
  similarity_boost?: number;
  style?: number;
}

/** A recording cut to the narration (data.json "footage"). */
export interface FootageSpec {
  src: string;
  how?: string;
  sound?: boolean;
  width?: number;
  /** fromB: where the cut starts instead in the Trial Reel cut ("hook": "B"), whose first line has another length. */
  cuts: Array<{ line: string; from: number; to: number; fromB?: number }>;
}

/**
 * A video read on camera (data.json "camera"): the takes of the recording page are videos, and
 * the build cuts their picture to the narration as the footage "camera". aspect is the shape kept
 * from the camera's frame ("9:16" for a vertical video), width the width it is scaled to, mirror
 * flips it as a selfie camera shows it.
 */
export interface CameraSpec {
  aspect?: string;
  width?: number;
  mirror?: boolean;
}

/** The team's defaults in config.json. */
export interface Config {
  voice: string;
  style?: string;
  finish?: string;
  format?: string;
  pauses: Pauses;
  pronounce?: Record<string, string>;
}

/** A video's data.json: its facts for the scenes, and the settings it chose. */
export interface VideoData {
  voice?: string | Voice;
  /**
   * The AI voice of the recording page's reference takes (a voice spec, as "voice"): listened to,
   * copied and compared with your own. Used when the video's voice is "recorded", or another one
   * than the video's own is wanted; without it the video's voice speaks, when it speaks.
   */
  reference?: string | Voice;
  style?: string;
  finish?: string;
  format?: string;
  pauses?: Partial<Pauses>;
  pronounce?: Record<string, string>;
  subtitles?: boolean;
  /** Words the vertical subtitles colour as key words ("fog", "C++"). */
  highlight?: string[];
  recipe?: string;
  footage?: Record<string, FootageSpec>;
  camera?: boolean | CameraSpec;
  [fact: string]: unknown;
}

/** The details file next to each rendered MP4. */
export interface RenderMeta {
  video: string;
  title: string;
  style: string;
  voice: string;
  finish: string;
  /** landscape or vertical; a version rendered before 0.11.0 has none, and is landscape. */
  format?: string;
  subtitles: boolean;
  draft: boolean;
  seconds: number;
  sizeMB: number;
  renderedAt: string;
  build: string;
}

/** What an optional command gets of a video: tools/video.ts reads the rest. */
export interface VideoRef {
  name: string;
  dir: string;
  title: string;
  lines: Line[];
}

/** A command that a copy of the tool may leave out (tools/video.ts, OPTIONAL): its help lines and what it does. */
export interface OptionalCommand {
  help: string;
  command: (loadVideo: () => Promise<VideoRef>) => Promise<number>;
}
