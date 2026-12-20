// What docs-history and activity read from a Claude Code transcript.
import fs from "node:fs";

// The last turn and the session's name are near the end, and a long session's file runs to
// hundreds of megabytes.
const TAIL = 16 * 1024 * 1024;

export function transcriptTail(file) {
  try {
    const fd = fs.openSync(file, "r");
    try {
      const { size } = fs.fstatSync(fd), length = Math.min(size, TAIL), buffer = Buffer.alloc(length);
      fs.readSync(fd, buffer, 0, length, size - length);
      return buffer.toString("utf8").split("\n");
    } finally { fs.closeSync(fd); }
  } catch { return []; } // OpenCode has no such file.
}

// The session's name: the one it was started with, else the one it was given, else Claude's own title.
export function titleIn(lines) {
  const named = (key) => lines.findLast((line) => line.includes(`"${key}":`))?.match(new RegExp(`"${key}":("(?:[^"\\\\]|\\\\.)*")`))?.[1];
  return ["agentName", "customTitle", "aiTitle"].map(named).filter(Boolean).map((text) => JSON.parse(text))[0];
}
