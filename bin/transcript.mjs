// What docs-history and activity read from a Claude Code transcript.
import fs from "node:fs";

// The last turn and the session's name are near the end, and a long session's file runs to
// hundreds of megabytes.
const TAIL = 16 * 1024 * 1024;

export const transcriptTail = (file) => read(file, (size) => [Math.max(0, size - TAIL), Math.min(size, TAIL)]);
// The lines of one piece of the file, which `piece` gives as where it starts and how long it is.
function read(file, piece) {
  try {
    const fd = fs.openSync(file, "r");
    try {
      const [start, length] = piece(fs.fstatSync(fd).size),
        buffer = Buffer.alloc(length);
      fs.readSync(fd, buffer, 0, length, start);
      return buffer.toString("utf8").split("\n");
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return [];
  } // OpenCode has no such file.
}

// The session's name: the one it was started with, else the one it was given, else Claude's own title.
export function titleIn(lines) {
  const named = (key) =>
    lines.findLast((line) => line.includes(`"${key}":`))?.match(new RegExp(`"${key}":("(?:[^"\\\\]|\\\\.)*")`))?.[1];
  return ["agentName", "customTitle", "aiTitle"]
    .map(named)
    .filter(Boolean)
    .map((text) => JSON.parse(text))[0];
}

// When the first message a person typed after `after` was sent, in ms, or null when that can't be told: a part of the file
// this doesn't read could hold an earlier one. HQ's brief to a worker counts, and what other sessions and programs say doesn't.
const HEAD = 4 * 1024 * 1024;
export function firstTyped(file, after = 0) {
  const lines = after ? transcriptTail(file) : read(file, (size) => [0, Math.min(size, HEAD)]);
  let covered = !after;
  for (const line of lines) {
    if (!line.includes('"timestamp"')) continue;
    let said;
    try {
      said = JSON.parse(line);
    } catch {
      continue;
    } // The first and the last can be cut off.
    const at = Date.parse(said.timestamp);
    if (at <= after) {
      covered = true;
      continue;
    }
    if ((said.origin ?? said.attachment?.origin)?.kind === "human") return covered ? at : null;
  }
  return null;
}
