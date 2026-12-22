// The types of node-ok.cjs, which stays CommonJS in plain old syntax: ./video and video.cmd run it with
// whatever Node.js a machine has.
declare const nodeOk: {
  /** Whether a Node.js release (such as "24.22.1") has the fix for CVE-2026-111497. */
  patched(version: string): boolean;
  /** The releases with the fix, for messages. */
  FIXED_RELEASES: string;
};
export = nodeOk;
