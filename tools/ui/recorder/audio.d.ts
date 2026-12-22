// The types of audio.js, the recording page's take preparation, for the tests and the type check.

export declare const TARGET_LOUDNESS: number;
export declare const PEAK_LIMIT: number;
export declare const QUIET_BELOW: number;
export declare const SILENCE_BELOW: number;
export declare const toDb: (x: number) => number;
export declare const fromDb: (db: number) => number;
export declare function mixToMono(channels: Float32Array[]): Float32Array;
export declare function removeDc(samples: Float32Array): Float32Array;
export declare function peakOf(samples: Float32Array): number;
export declare function findSpeech(samples: Float32Array, sampleRate: number, options?: { pad?: number; minSound?: number }): { start: number; end: number };
export declare function loudness(samples: Float32Array, sampleRate: number): number;
export declare function normalize(
  samples: Float32Array,
  sampleRate: number,
  options?: { target?: number; peakLimit?: number; maxGain?: number },
): { samples: Float32Array; gain: number; before: number; after: number };
export declare function fadeEdges(samples: Float32Array, sampleRate: number, seconds?: number): Float32Array;
export declare function isClipped(samples: Float32Array): boolean;
export declare function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array;
export declare function waveform(samples: Float32Array, columns: number): Float32Array;
export interface PreparedTake {
  silent: boolean;
  samples: Float32Array;
  sampleRate: number;
  duration: number;
  trimmed: number;
  before: number;
  after: number;
  quiet: boolean;
  clipped: boolean;
}
export declare function prepareTake(channels: Float32Array[], sampleRate: number): PreparedTake;
