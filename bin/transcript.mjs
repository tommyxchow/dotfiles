// What docs-history and activity read from a Claude Code transcript, and docs-history from a Codex one.
import fs from "node:fs";

// The last turn and the session's name are near the end, and a long session's file runs to
// hundreds of megabytes.
const TAIL = 16 * 1024 * 1024;

export const transcriptTail = (file, most = TAIL) =>
  read(file, (size) => [Math.max(0, size - most), Math.min(size, most)]);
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

// A Codex turn: when it began, in ms, and what each of its tool calls ran. Codex doesn't promise this format, so one that reads
// differently gives no calls. A turn longer than the tail begins where the tail does.
export function codexTurn(file, id) {
  const lines = transcriptTail(file),
    start = lines.findLastIndex((line) => line.includes('"task_started"') && line.includes(id)),
    rows = [];
  for (const line of lines.slice(Math.max(0, start))) {
    if (rows.length && !/"type":"(?:custom_tool_call|function_call)"/.test(line)) continue;
    try {
      rows.push(JSON.parse(line));
    } catch {} // The tail starts in the middle of a line.
  }
  return {
    began: Date.parse(rows[0]?.timestamp),
    calls: rows.map(({ payload }) => payload?.input ?? payload?.arguments).filter((call) => typeof call === "string"),
  };
}

// Two times in the end of a transcript, in ms, each 0 when there's none: when a person or HQ first wrote after `held`, which is
// when a session stopped with its work ready, and when the first final review after `began` was started. What another worker
// says is no go, like one that has the turn before it.
export function landingIn(lines, { held, began }) {
  const first = (after, marks, is) => {
    if (!after) return 0;
    for (const line of lines) {
      if (!marks.test(line)) continue;
      let said;
      try {
        said = JSON.parse(line);
      } catch {
        continue;
      }
      const at = Date.parse(said.timestamp);
      if (at > after && is(said)) return at;
    }
    return 0;
  };
  const isGo = ({ origin, attachment }) =>
      [origin ?? attachment?.origin].some(
        (one) => one?.kind === "human" || (one?.kind === "peer" && one.name === "hq"),
      ),
    isReview = ({ message }) =>
      Array.isArray(message?.content) &&
      message.content.some(
        ({ type, input }) => type === "tool_use" && /^(tc:)?reviewer(-quick|-deep)?$/.test(input?.subagent_type),
      );
  return {
    resumed: first(held, /"kind":\s*"(human|peer)"/, isGo),
    reviewed: first(began, /"subagent_type":\s*"(tc:)?reviewer(-quick|-deep)?"/, isReview),
  };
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

// Whether a person typed a message since then: false when the last line with these words says something else sent it, like
// another session, a `claude -p` or a reminder a session set for itself, and null when no line since has them.
const words = (text) => text.replace(/\s+/g, " ").trim();
export const sameWords = (one, other) => words(one) === words(other);
export function typedByPerson(lines, message, since) {
  for (const line of lines.toReversed()) {
    // One typed while a turn runs is an attachment.
    if (!line.includes('"promptSource"') && !line.includes('"queued_command"')) continue;
    let said;
    try {
      said = JSON.parse(line);
    } catch {
      continue;
    }
    if (Date.parse(said.timestamp) < since) continue;
    const { attachment } = said,
      isQueued = attachment?.type === "queued_command",
      content = isQueued ? attachment.prompt : said.message?.content,
      texts = Array.isArray(content) ? content.map((part) => part.text) : [content];
    if (texts.some((text) => typeof text === "string" && sameWords(text, message)))
      return (isQueued ? attachment : said).origin?.kind === "human";
  }
  return null;
}
