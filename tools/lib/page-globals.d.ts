// What the player (tools/player/player.js) puts on an exported page, for the slide export
// (export-pptx.ts), which drives that page in headless Chrome.

interface Window {
  __hfPlayer?: {
    seek(time: number): void;
    scenes: Array<{ id: string; start: number; dur: number }>;
    lines: Array<{ id: string; scene: string; start: number; dur: number; text: string }>;
    /** When the picture of each narration line is complete, in seconds. */
    built: number[];
    /** When a scene is complete: the picture of its last line. */
    settled(scene: { id: string; start: number; dur: number }): number;
  };
}
