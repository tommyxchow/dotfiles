#!/usr/bin/env node
// For a worker hq started in OpenCode, which can't message another session: a note to HQ before its close.
//
//   node note.mjs <worker's name> blocked|question|failed|ready "<note>"   HQ has to act, so it's typed to HQ at once
//   node note.mjs <worker's name> progress "<note>"                        kept for HQ's next round of news.mjs
//
// A note of - is read from stdin. Workers typed 249 notes into HQ in 14 hours on 2026-12-31, most of them progress, and each one woke it.
//
// Every note is a file before anything is sent, and stays one until news.mjs has printed it, so one that can't be typed just now, like while
// HQ stands at a prompt, or that a restart of HQ loses, is still read.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { replaceFile } from "../../../../bin/replace-file.mjs";

const AT_ONCE = ["blocked", "question", "failed", "ready"],
  KINDS = [...AT_ONCE, "progress"],
  // hc holds what it types for up to a minute while someone has a draft in HQ's box.
  MOST_MS = 90_000,
  NOTE = new RegExp(`^(\\d{13})-([a-z0-9-]+)-(${KINDS.join("|")})(-sent)?-[0-9a-f]{8}\\.md$`);
export const notesIn = (home) => path.join(home, ".local/state/hq/worker-notes");

// What a note's file name says, or null for any other file. `isUrgent` is one HQ has to act on and hasn't been typed yet.
export function noteOf(file) {
  const [, at, who, kind, sent] = NOTE.exec(file) ?? [];
  return kind
    ? { file, at: Number(at), who, kind, isSent: Boolean(sent), isUrgent: !sent && AT_ONCE.includes(kind) }
    : null;
}

export function keep(folder, who, kind, text, now = Date.now()) {
  fs.mkdirSync(folder, { recursive: true });
  const file = `${now}-${who}-${kind}-${randomUUID().slice(0, 8)}.md`,
    half = path.join(folder, `.${file}.tmp`);
  fs.writeFileSync(half, text, { flag: "wx" });
  replaceFile(half, path.join(folder, file));
  return file;
}
// HQ can have read it meanwhile, and then there's nothing left to mark.
function markSent(folder, file) {
  const to = file.replace(/(-[0-9a-f]{8}\.md)$/, "-sent$1");
  try {
    replaceFile(path.join(folder, file), path.join(folder, to));
  } catch {
    // It's read twice then, which is better than never.
  }
}

const runHc = (...args) =>
  new Promise((resolve) =>
    execFile("hc", args, { timeout: MOST_MS, windowsHide: true, maxBuffer: 32 << 20, encoding: "utf8" }, (error, out) =>
      resolve(error ? null : out),
    ),
  );
// By its label, since HQ can have moved to another terminal since this worker started.
async function whereIsHq(hc) {
  try {
    const live = JSON.parse(await hc("ls", "--label", "tc.agent=hq", "--json")).terminals.filter(
      ({ state }) => (state ?? "live") === "live",
    );
    return live.length === 1 ? live[0].address : null;
  } catch {
    return null;
  }
}

// `hc` gives what a command printed, or null when it failed. This gives what the worker is told.
export async function pass(folder, who, kind, text, hc = runHc, now = Date.now()) {
  const file = keep(folder, who, kind, text, now);
  if (!AT_ONCE.includes(kind)) return "Kept for HQ's next news round. Go on with your work.";
  const hq = await whereIsHq(hc);
  if (!hq || (await hc("send", hq, `${who}, ${kind}: ${text}`)) === null)
    return "Kept, but it couldn't be typed to HQ just now. HQ reads it in its next news round. Say it again in your last message.";
  markSent(folder, file);
  return "Sent to HQ.";
}

async function main([who, kind, ...words]) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(who ?? "") || !KINDS.includes(kind) || words.length !== 1) {
    console.error(
      `Nothing was sent or kept. Usage: node note.mjs <your name> ${KINDS.join("|")} "<note>", with the note in one pair of quotes, or - to read it from stdin`,
    );
    return 64;
  }
  const text = (words[0] === "-" ? fs.readFileSync(0, "utf8") : words[0]).trim();
  if (!text) {
    console.error("Nothing was sent or kept: the note is empty.");
    return 64;
  }
  console.log(await pass(notesIn(process.env.HOME || os.homedir()), who, kind, text));
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = await main(process.argv.slice(2));
