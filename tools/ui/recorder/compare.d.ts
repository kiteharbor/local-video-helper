// The types of compare.js, the comparison of your take with the AI take, for the tests and the type check.

export declare const ANALYSIS_RATE: number;
export declare const HOP_SECONDS: number;
export declare const THRESHOLDS: { slow: number; fast: number; paceFrames: number; level: number; move: number; stress: number };

export declare function resample(samples: Float32Array, from: number, to: number): Float32Array;

/** A stretch of quiet inside the speech, in frames of 10 ms. */
export interface Pause {
  start: number;
  end: number;
}

export interface Analysis {
  /** Seconds of the take before its speech starts, which the analysis left out. */
  offset: number;
  frames: number;
  seconds: number;
  logE: Float32Array;
  cep: Float32Array;
  /** The pitch of each frame in semitones from the take's own median; NaN where it is not voiced. */
  st: Float32Array;
  quiet: Uint8Array;
  pauses: Pause[];
  medianDb: number;
}
export declare function analyse(samples: Float32Array, sampleRate: number): Analysis | null;
export declare function warp(a: Analysis, b: Analysis): { first: Int32Array; last: Int32Array };

export declare function wordsOf(text: string): Array<{ text: string; weight: number; phraseEnd: boolean }>;
export declare function placeWords(text: string, frames: number, pauses: Pause[]): Array<{ text: string; from: number; to: number }>;

/** How a word differs: slow or fast (pace), high or low (pitch level), rise or fall (pitch movement), loud or soft (stress). */
export type FlagKind = "slow" | "fast" | "high" | "low" | "rise" | "fall" | "loud" | "soft";
export interface Flag {
  kind: FlagKind;
  /** How far past its threshold the difference is: 1 is just clear, 2 is twice as much. */
  size: number;
}
export interface WordComparison {
  text: string;
  /** The word's frames in the AI take, from first to last. */
  from: number;
  to: number;
  /** The frames of your take lined up with it. */
  youFrom: number;
  youTo: number;
  flag: Flag | null;
}
export interface PauseComparison extends Pause {
  /** The index of the word the pause comes after. */
  word: number;
}
export interface Comparison {
  ai: { offset: number; frames: number; seconds: number };
  you: { offset: number; frames: number; seconds: number };
  hop: number;
  warp: { first: Int32Array; last: Int32Array };
  words: WordComparison[];
  pauses: { ai: Pause[]; you: Pause[]; missing: PauseComparison[]; extra: PauseComparison[] };
  pace: { ratio: number; speaking: number; kind: "same" | "slower" | "faster"; percent: number };
  pitch: { correlation: number; range: number; kind: "close" | "flatter" | "livelier" | "different" } | null;
  curves: { ai: Float32Array; you: Float32Array };
}
export interface Take {
  samples: Float32Array;
  sampleRate: number;
}
export declare function compareTakes(ai: Take, you: Take, text: string): Comparison | null;
