#!/usr/bin/env node
// What Tommy typed to the HQ before this one that the board may not have, for pickup.sh. After a /clear or a crash, what was only said in
// chat is lost to the next HQ. It prints each of their messages since the board's last change with the end of what HQ answered, and the last few
// before that, since the board can have been saved for something else. It only reads.
//
//   node last-chat.mjs [this session's id]
//
// session-start.sh keeps the ids of the last HQ sessions in ~/.local/state/hq/session-ids, the newest last. An HQ in OpenCode leaves none.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transcriptTail } from "../../../../bin/transcript.mjs";
import { isTyped } from "../../../../herdr-app/shared/chat-answers.js";

const BEFORE = 3, // How many from before the board's last change.
  MOST = 20, // And how many since it, the newest. The path says where the rest is.
  LONG = 600, // Letters of a message. One that's longer says where to read it whole.
  ANSWER = 200;

const oneLine = (text, most) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > most ? `${line.slice(0, most).trimEnd()}… (cut)` : line;
};
const textOf = (content) =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content
          .filter(({ type }) => type === "text")
          .map(({ text }) => text)
          .join("\n")
      : "";

// The messages a person typed in a transcript's lines, each { at, said, answer }. One typed while a turn runs is an attachment, and can be there
// twice. A slash command is no message, and neither is what Herdr types into the terminal, like a worker's words or an answer from Docs, though
// the transcript calls a person the one who wrote it.
export function typedIn(lines) {
  const all = [];
  let last = null;
  for (const line of lines) {
    const isSaid = line.includes('"human"');
    if (!isSaid && !line.includes('"assistant"')) continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      continue; // The first can be cut off.
    }
    if (row.isSidechain) continue;
    if (row.type === "assistant") {
      const text = textOf(row.message?.content);
      if (last && text.trim()) last.answer = text;
      continue;
    }
    const { attachment } = row,
      queued = attachment?.type === "queued_command";
    if ((queued ? (attachment.origin ?? row.origin) : row.origin)?.kind !== "human") continue;
    const said = textOf(queued ? attachment.prompt : row.message?.content).trim(),
      at = Date.parse(row.timestamp);
    if (!isTyped(said) || /^\/[a-z-]+$/.test(said)) continue;
    if (last?.said === said && last.queued !== queued && at - last.at < 2 * 60_000) continue; // The same one.
    all.push((last = { at, said, answer: "", queued }));
  }
  return all;
}

// A session's transcript, in either account's folder. Both can have one folder between them, by a link.
export function chatsOf(home, id) {
  const found = [".claude", ".claude2"].flatMap((account) => {
    const projects = path.join(home, account, "projects");
    let folders = [];
    try {
      folders = fs.readdirSync(projects);
    } catch {}
    return folders.map((folder) => path.join(projects, folder, `${id}.jsonl`)).filter((file) => fs.existsSync(file));
  });
  return [...new Set(found.map((file) => fs.realpathSync(file)))];
}

export function lastChat({ home, me = "" }) {
  const state = path.join(home, ".local/state/hq"),
    read = (name) => {
      try {
        return fs.readFileSync(path.join(state, name), "utf8").split(/\s+/).filter(Boolean);
      } catch {
        return [];
      }
    },
    ids = [...new Set([...read("session-ids"), ...read("session-id")])].filter(
      (id) => id !== me && /^[\w-]+$/.test(id),
    );
  let board;
  try {
    board = fs.statSync(path.join(state, "board.md")).mtimeMs;
  } catch {
    return "no board yet";
  }
  const files = ids.flatMap((id) => chatsOf(home, id));
  if (!files.length) return "no chat of an earlier HQ here";
  // One that ended before the board's last change has nothing since, but what it was told last is worth a look when it's the only one.
  const newest = files.map((file) => ({ file, at: fs.statSync(file).mtimeMs })).sort((a, b) => a.at - b.at),
    open = newest.filter(({ at }, i) => at > board || i === newest.length - 1),
    missed = [],
    typed = open
      .flatMap(({ file }) => {
        const lines = transcriptTail(file),
          first = lines.slice(1).find((line) => /"timestamp":"/.test(line)),
          from = Date.parse(/"timestamp":"([^"]+)"/.exec(first ?? "")?.[1]);
        if (fs.statSync(file).size > 16 * 1024 * 1024 && from > board) missed.push(file);
        return typedIn(lines).map((one) => ({ ...one, file }));
      })
      .sort((a, b) => a.at - b.at),
    since = typed.filter(({ at }) => at > board),
    before = typed.filter(({ at }) => at <= board).slice(-BEFORE),
    clock = (at) =>
      new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s/g, "").toLowerCase(),
    says = ({ at, said, answer }) =>
      `- ${clock(at)} "${oneLine(said, LONG)}"\n  ${answer ? `HQ: ${oneLine(answer, ANSWER)}` : "HQ never answered."}`,
    left = since.length - MOST;
  return [
    since.length
      ? `Typed after the board's last change, so it may miss them. Act on each that's still open, and tell Tommy which:`
      : "Nothing typed after the board's last change.",
    ...(left > 0 ? [`(${left} earlier ones are left out)`] : []),
    ...since.slice(-MOST).map(says),
    ...(before.length ? ["Just before it, in case the board was saved for something else:", ...before.map(says)] : []),
    ...missed.map(
      (file) => `Only the end of ${file} was read, and it starts after the board's last change, so look further back.`,
    ),
    `Whole chats: ${open.map(({ file }) => file).join(", ")}`,
  ].join("\n");
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)))
  console.log(lastChat({ home: os.homedir(), me: process.argv[2] }));
