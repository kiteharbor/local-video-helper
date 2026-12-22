// Says whether a Node.js release has the fix for CVE-2026-111497, a bug in its Brotli decoder: 22.23.4, 24.22.1,
// 26.12.1 or newer in the same line. Node.js 23, 25 and lines older than 22 get no fix. ./video and video.cmd run this
// file with whatever Node.js a machine has, to decide whether they can use it, so it is CommonJS in plain old syntax.
// Run directly, it exits 0 when the Node.js that runs it has the fix, and 1 when it does not.
"use strict";

var FIXED = { 22: [23, 4], 24: [22, 1], 26: [12, 1] };

function patched(version) {
  var parts = String(version).replace(/^v/, "").split(".").map(Number);
  var major = parts[0];
  var minor = parts[1];
  var patch = parts[2];
  if (major > 26) return true;
  var fixed = FIXED[major];
  if (!fixed) return false;
  return minor > fixed[0] || (minor === fixed[0] && patch >= fixed[1]);
}

module.exports = { patched: patched, FIXED_RELEASES: "22.23.4, 24.22.1, 26.12.1 or newer" };

if (require.main === module) process.exit(patched(process.versions.node) ? 0 : 1);
