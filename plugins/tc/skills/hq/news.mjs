#!/usr/bin/env node
// For hq, after each piece of news: what its ended waits said, every close and worker's note (note.mjs) it hasn't read, who isn't working, main's last check, what's
// installed, and the time. HQ typed these as one long line of commands about 1,200 times in the week to 2027-01-01.
//
//   news.mjs                          all of that. A close moves to closes/seen/ only once it's printed whole
//   news.mjs read <name> <length>     files one that was too long to print, once HQ has read it from its file
//
// Never pipe it through head or cut: what they drop would count as read.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { replaceFile } from "../../../../bin/replace-file.mjs";
import { locked } from "../../../../herdr-app/mods/tc-side/owner-lock.mjs";
import { clock } from "../../../../herdr-app/shared/format.js";
import { noteOf, notesIn } from "./note.mjs";

// Claude Code shows 30,000 characters of a command and cuts the rest off. This leaves room for what else is printed.
const ALL = 27_000,
  MOST = 20_000, // One close, so that it always fits beside a few notes.
  // How long a reply may wait under a name of its own while save-close.sh joins it to the one before, as hq-wait.sh has it.
  JOINING_MS = 10_000,
  PENDING = /-pending-(\d{13})-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.md$/,
  // Its full close is still to come and takes this one's place.
  STILL_WAITS = "Turn waits on background work";

const textOf = (file) => {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
};

// Every reader takes a pending name for an unread reply, so a close carries one from before it's read until it's printed. A run that
// ends in between leaves it unread, and what its worker saves meanwhile gets a file of its own.
function claim(folder, file, now) {
  if (PENDING.test(file)) return file;
  const mine = `${file.slice(0, -3)}-pending-${now}-${randomUUID()}.md`;
  replaceFile(path.join(folder, file), path.join(folder, mine));
  return mine;
}

// The hook keeps the last read close of a worker in the archive as it saves the next one. One it saved since this was claimed didn't see
// this, so then this keeps its long name, or the next would go over it. While the hook holds the lock it may be past that look, and it has
// put its close there by the time it lets go, so the lock is looked for first.
function file(folder, from, claimed) {
  const saves = fs.existsSync(path.join(folder, `.${from.slice(0, -3)}.lock`)),
    taken = from !== claimed && (saves || fs.existsSync(path.join(folder, from)));
  replaceFile(path.join(folder, claimed), path.join(folder, "seen", taken ? claimed : from));
}

// `print` resolves once its words are handed over, and rejects when they can't be. `room` is how many characters this run can still show.
export async function readCloses(folder, print, now = Date.now(), room = ALL) {
  let names;
  try {
    names = fs.readdirSync(folder).filter((one) => one.endsWith(".md") && !one.startsWith("."));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    names = [];
  }
  const dated = names
    .flatMap((name) => {
      const stat = fs.lstatSync(path.join(folder, name), { throwIfNoEntry: false });
      return stat?.isFile() ? [{ name, at: stat.mtimeMs }] : [];
    })
    .sort((a, b) => a.at - b.at);
  fs.mkdirSync(path.join(folder, "seen"), { recursive: true });
  let left = 0;
  const say = async (text) => {
    await print(text);
    room -= text.length;
  };
  for (const { name } of dated) {
    const joins = PENDING.exec(name),
      who = name.replace(PENDING, "").replace(/\.md$/, "");
    if (joins && (now - Number(joins[1]) < JOINING_MS || locked(path.join(folder, `.${who}.lock`)))) continue;
    const peek = textOf(path.join(folder, name));
    if (peek === null) continue;
    if (peek.startsWith(STILL_WAITS)) {
      await say(`${who} still works, so its note stays. It ends: ${peek.trim().slice(-200).replace(/\s+/g, " ")}\n`);
      continue;
    }
    if (peek.length > MOST) {
      await say(
        `== ${who}: too long to print, so it isn't filed. Use the Read tool on ${path.join(folder, name).replaceAll("\\", "/")}, then run: news.mjs read ${name.slice(0, -3)} ${peek.length}\n`,
      );
      continue;
    }
    const shown = (text) => `== ${who}\n${text.trimEnd()}\n\n`;
    if (shown(peek).length > room) {
      left++;
      continue;
    }
    const claimed = claim(folder, name, now),
      text = textOf(path.join(folder, claimed));
    // It grew just now, and the longer one may no longer fit. It's unread under its new name.
    if (shown(text).length > room) {
      left++;
      continue;
    }
    await say(shown(text));
    file(folder, name, claimed);
  }
  if (left) await print(`${left} more ${left === 1 ? "close waits" : "closes wait"}: run news.mjs again.\n`);
  return room;
}

// The notes of OpenCode workers, oldest first, each filed once it's printed. One that was typed to HQ already is a line to compare, since a
// restart can have lost it. `urgent` are those that should have been typed and couldn't be.
const LINE = 160,
  NOTES_KEPT_MS = 7 * 864e5;
export async function readNotes(folder, print, { urgent = false, room = ALL } = {}) {
  const notes = fs.existsSync(folder) ? fs.readdirSync(folder).map(noteOf).filter(Boolean) : [],
    its = notes.filter((one) => one.isUrgent === urgent).sort((a, b) => a.at - b.at);
  for (const [i, { file, at, who, kind, isSent }] of its.entries()) {
    const seen = path.join(folder, "seen", file),
      text = textOf(path.join(folder, file));
    if (text === null) continue; // It was marked as typed just now, so the next look has it under that name.
    const line = text.replace(/\s+/g, " "),
      where = `the rest is in ${seen.replaceAll("\\", "/")}`;
    const said = isSent
      ? `Typed to you at ${clock(at)} by ${who}, ${kind}: ${line.length > LINE ? `${line.slice(0, LINE)}… (${where})` : line}\n`
      : `== ${who}, ${kind}, ${clock(at)}\n${text.length > MOST ? `${text.slice(0, MOST)}…\n(${where})` : text}\n\n`;
    if (said.length > room) {
      await print(`${its.length - i} more of the workers' notes: run news.mjs again.\n`);
      return 0;
    }
    await print(said);
    room -= said.length;
    fs.mkdirSync(path.dirname(seen), { recursive: true });
    try {
      fs.utimesSync(path.join(folder, file), new Date(), new Date()); // When it was read, for clearNotes.
      replaceFile(path.join(folder, file), seen);
    } catch (error) {
      if (error.code !== "ENOENT") throw error; // It was typed while this printed it, so it's told once more.
    }
  }
  return room;
}
// Read ones go after a week, and so does what a worker that was killed left half written.
export function clearNotes(folder, now = Date.now()) {
  for (const dir of [folder, path.join(folder, "seen")])
    for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      if (dir === folder && !name.startsWith(".")) continue;
      const stat = fs.lstatSync(path.join(dir, name), { throwIfNoEntry: false });
      if (stat?.isFile() && now - stat.mtimeMs > NOTES_KEPT_MS) fs.rmSync(path.join(dir, name), { force: true });
    }
}

// One HQ read from its file. It's filed only while it's as long as the one that was read.
export function fileRead(folder, name, length, now = Date.now()) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(name)) return "that isn't a close's name";
  const from = `${name}.md`;
  if (textOf(path.join(folder, from)) === null) return `there is no unread close named ${name}`;
  const claimed = claim(folder, from, now),
    has = textOf(path.join(folder, claimed)).length;
  if (has === length) {
    file(folder, from, claimed);
    return null;
  }
  return `it has ${has} characters now, so read it again: ${path.join(folder, claimed).replaceAll("\\", "/")}`;
}

// What each wait that ended since the last look printed, oldest first, with how much room is left after. Its file goes once that's out.
export async function readWaits(state, print, nameOf, room = ALL) {
  const files = fs
    .readdirSync(state)
    .filter((name) => /^wait-said-\d+-\d+$/.test(name))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  for (const [i, name] of files.entries()) {
    const at = path.join(state, name),
      said = `${waitSaid(textOf(at) ?? "", nameOf)}\n\n`;
    if (said.length > MOST) {
      const where = `One wait said too much to print. Use the Read tool on ${at.replaceAll("\\", "/")}, then remove that file.\n\n`;
      await print(where);
      room -= where.length;
      continue;
    }
    if (said.length > room) {
      const more = `${files.length - i} more of the ended waits: run news.mjs again.\n\n`;
      await print(more);
      return room - more.length;
    }
    await print(said);
    room -= said.length;
    fs.rmSync(at, { force: true });
  }
  return room;
}

// hc's own line is JSON, of which only who and how matters.
export function waitSaid(text, nameOf = (address) => address) {
  return text
    .split(/\r?\n/)
    .flatMap((line) => {
      if (!line.startsWith("{")) return line.trim() ? [line] : [];
      try {
        const { reason, children = [] } = JSON.parse(line);
        return children.length && reason !== "timeout"
          ? children.map((one) => `${nameOf(one.terminal)}: ${one.status ?? one.reason}`)
          : [`reason: ${reason}`];
      } catch {
        return [line];
      }
    })
    .join("\n");
}

const isAgent = ({ agent }) => /^(claude|opencode|codex)/.test(agent ?? "");
export function whoRests(terminals, me) {
  const mine = terminals.filter((one) => one.parent === me && (one.state ?? "live") === "live" && isAgent(one)),
    works = mine.filter(({ status }) => status === "working").length,
    rests = mine
      .filter(({ status }) => status !== "working")
      .map((one) => `${one.name ?? one.address} (${one.address}) ${one.status ?? "starting"}`);
  return `${works} working. ${rests.length ? `Not working: ${rests.join(", ")}.` : "Nobody rests."}`;
}

const short = (sha) => sha.slice(0, 9);
const CAME_TO = {
  success: "green",
  failure: "RED",
  timed_out: "RED, out of time",
  startup_failure: "RED, didn't start",
};
// `runs` come newest first. One that was called off says nothing of its commit.
export function mainSays({ tip, runs, installed, behind }) {
  const own = runs?.find((run) => run.headSha === tip && run.conclusion !== "cancelled"),
    over = runs?.find((run) => run.status === "completed" && CAME_TO[run.conclusion]),
    said = (run) => `${CAME_TO[run.conclusion]}${run.conclusion === "success" ? "" : ` (run ${run.databaseId})`}`;
  const check = !runs
    ? "GitHub didn't answer about its check"
    : own && own === over
      ? `its check is ${said(own)}`
      : `its check ${own ? (own.status === "in_progress" ? "runs" : "waits its turn") : "hasn't started"}, and the last one that ended was ${over ? `${short(over.headSha)}, ${said(over)}` : "too long ago to see"}`;
  const here = !installed
    ? ""
    : installed === tip
      ? " It's installed."
      : ` Installed: ${short(installed)}${behind ? `, ${behind} behind` : ""}.`;
  return `Main is at ${short(tip)}, ${check}.${here}`;
}

const run = (program, args, timeout = 8000) =>
  new Promise((resolve) =>
    execFile(program, args, { timeout, windowsHide: true, maxBuffer: 32 << 20, encoding: "utf8" }, (error, out) =>
      resolve(error ? null : out.trim()),
    ),
  );
const json = async (...command) => {
  try {
    return JSON.parse(await run(...command));
  } catch {
    return null;
  }
};

async function aboutMain(repo, home) {
  if (!fs.existsSync(path.join(repo, ".github/workflows/check.yml"))) return null;
  const git = (...args) => run("git", ["-C", repo, ...args]),
    url = await git("remote", "get-url", "origin"),
    name = /github\.com[:/](.+?)(?:\.git)?$/.exec(url ?? "")?.[1];
  if (!name) return null;
  const [fetched, runs] = await Promise.all([
      git("fetch", "-q", "origin", "main"),
      json("gh", [
        "run",
        "list",
        "-R",
        name,
        "-w",
        "check.yml",
        "-b",
        "main",
        "-L",
        "12",
        "--json",
        "databaseId,headSha,status,conclusion",
      ]),
    ]),
    tip = await git("rev-parse", "origin/main"),
    installed = textOf(path.join(home, ".config/herdr-app/commit.txt"))?.trim();
  if (!tip) return null;
  const behind = installed && installed !== tip ? await git("rev-list", "--count", `${installed}..${tip}`) : "";
  return `${mainSays({ tip, runs, installed, behind })}${fetched === null ? " GitHub wasn't reached, so main may be further." : ""}`;
}

const print = (text) =>
  new Promise((resolve, reject) => process.stdout.write(text, (error) => (error ? reject(error) : resolve())));

async function main(args) {
  const home = process.env.HOME || os.homedir(),
    state = path.join(home, ".local/state/hq"),
    closes = path.join(state, "closes");
  if (args[0] === "read" && args.length === 3) {
    const why = fileRead(closes, args[1], Number(args[2]));
    console.log(why ? `Not filed: ${why}` : `Filed ${args[1]}.`);
    return why ? 1 : 0;
  }
  if (args.length) {
    console.error("usage: news.mjs | news.mjs read <name> <length>");
    return 64;
  }
  // Asked first, since GitHub takes longest, and none of them holds up a close.
  const repo = fileURLToPath(new URL("../../../../", import.meta.url)),
    asksWho = json("hc", ["ls", "--json"]),
    asksMain = aboutMain(repo, home);
  const who = await asksWho,
    names = new Map((who?.terminals ?? []).map((one) => [one.address, `${one.name ?? "no name"} (${one.address})`]));
  fs.mkdirSync(state, { recursive: true });
  // What needs HQ comes first, and progress last, since there can be a lot of it.
  const notes = notesIn(home);
  let room = await readNotes(notes, print, { urgent: true });
  room = await readWaits(state, print, (address) => names.get(address) ?? address, room);
  room = await readCloses(closes, print, Date.now(), room);
  await readNotes(notes, print, { room });
  clearNotes(notes);
  await print(
    `${[who ? whoRests(who.terminals, process.env.HC_TERMINAL_ID) : "hc didn't answer, so who works isn't known.", await asksMain, `It's ${clock(Date.now())}.`].filter(Boolean).join("\n")}\n`,
  );
  return 0;
}

// The skill folder is a link in ~/.claude, so Node's path for this file and the one typed differ.
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.on("error", () => {}); // The write that failed says so itself.
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(`news: stopped early, and what wasn't printed is still unread: ${error.message}`);
    process.exitCode = 1;
  }
}
