// One build of a video at a time. Every command that builds a video (build, check, snap, render,
// export) writes the same videos/<name>/.build folder, and the video page server starts exports
// of its own, so they take turns across processes.
//
// The lock is a name that only one process can listen on, and that the operating system frees when
// the process ends, also after a crash: a named pipe on Windows, an abstract socket on Linux, a
// local port on macOS. Whether it is taken does not depend on the holder: a render blocks its own
// process for minutes while HyperFrames runs, and the lock still holds. There is no lock file that
// a crash could leave behind, and no second place to try. A small notes file says which command
// holds a video, for the waiting message only.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import type { ListenOptions, Server } from "node:net";
import { join } from "node:path";
import { LOCAL, errorCode } from "./env.ts";

const NOTES = join(LOCAL, "locks");

/**
 * Where the lock of a video listens. A digest of the name keeps the address short: a Linux socket
 * address has at most 108 bytes, and a long pipe name fails on Windows.
 */
function address(name: string): ListenOptions {
  const digest = createHash("sha1").update(String(name)).digest();
  const id = digest.toString("hex").slice(0, 32);
  if (process.platform === "win32") return { path: `\\\\.\\pipe\\video-helper.lock.${id}` };
  if (process.platform === "linux") return { path: `\0video-helper.lock.${id}` };
  // macOS has no abstract sockets, and a socket file would stay after a crash: one port per video,
  // from a range below the ephemeral ports. Busy means busy, whatever listens there.
  return { port: 20000 + (digest.readUInt32BE(0) % 20000), host: "127.0.0.1" };
}

/**
 * Listens on the lock: it is ours. Null when it is taken (EADDRINUSE). Any other error is a real
 * problem, not a turn to wait for, so it stops the command at once.
 */
function take(where: ListenOptions): Promise<Server | null> {
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => socket.destroy());
    server.once("error", (err) => (errorCode(err) === "EADDRINUSE" ? resolve(null) : reject(new Error(`Could not lock the video: ${err.message}`))));
    server.listen({ ...where, exclusive: true }, () => {
      server.unref();
      resolve(server);
    });
  });
}

const notesFile = (name: string): string => join(NOTES, `${String(name).replace(/[^\w.-]/g, "_")}.json`);

function holderNote(name: string): string | null {
  try {
    return JSON.parse(readFileSync(notesFile(name), "utf8")).command;
  } catch {
    return null;
  }
}

/**
 * Runs fn while this process holds the lock of the video. Waits up to waitMs for another process
 * that holds it, then stops with a message that says what runs.
 */
export async function withVideoLock<T>(name: string, fn: () => T, { waitMs = 30000 }: { waitMs?: number } = {}): Promise<Awaited<T>> {
  const where = address(name);
  const start = Date.now();
  let told = false;
  let server = await take(where);
  while (!server) {
    const command = holderNote(name) ?? (where.port ? `or another program on port ${where.port}` : "another command");
    if (Date.now() - start > waitMs) throw new Error(`Another command works on ${name} now (${command}). Try again when it is done.`);
    if (!told) {
      console.log(`Waiting: another command works on ${name} now (${command}).`);
      told = true;
    }
    await new Promise((r) => setTimeout(r, 1000));
    server = await take(where);
  }
  const note = JSON.stringify({ pid: process.pid, command: process.argv.slice(2).join(" ") });
  try {
    mkdirSync(NOTES, { recursive: true });
    writeFileSync(notesFile(name), note);
  } catch {
    // The note is for the message only.
  }
  try {
    return await fn();
  } finally {
    try {
      if (readFileSync(notesFile(name), "utf8") === note) rmSync(notesFile(name), { force: true });
    } catch {
      // Gone already.
    }
    await new Promise((r) => server.close(r));
  }
}
