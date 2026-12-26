// What both halves of Mac mode use: where it keeps its files, how it finds and runs programs, and what a person is asked.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

// Windows looks for a program in the folder it starts in before PATH, and that can be a cloned repo with a git.exe of its own.
process.env.NoDefaultCurrentDirectoryInExePath = "1";

export const windows = process.platform === "win32";
export const home = process.env.MAC_MODE_HOME || path.join(os.homedir(), ".local", "state", "mac-mode");
export const at = (...names) => path.join(home, ...names);

/** Something that's told as it is, with no stack: a person did or has something that stops it here. */
export class Told extends Error {
  constructor(message, code = 1) {
    super(message);
    this.code = code;
  }
}

/** Private to this user, since the PC's key is in it. */
export function makeHome() {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  if (!windows) fs.chmodSync(home, 0o700);
}
export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(at(file), "utf8"));
  } catch {
    return undefined;
  }
}
/** Whole or not at all, so a crash halfway never leaves half a file. */
export function save(file, text) {
  makeHome();
  fs.writeFileSync(at(`${file}.new`), text, { mode: 0o600 });
  fs.renameSync(at(`${file}.new`), at(file));
}
export const saveJson = (file, value) => save(file, `${JSON.stringify(value, null, 2)}\n`);
export const remove = (...files) => files.forEach((file) => fs.rmSync(at(file), { force: true, recursive: true }));

/** The whole path of a program, or undefined. `more` are folders that aren't on everyone's PATH, or with `only` the ones that count. */
export function find(name, more = [], only = false) {
  const folders = [...(only ? [] : (process.env.PATH || "").split(path.delimiter)), ...more].filter(Boolean);
  const names = windows ? [`${name}.exe`] : [name];
  for (const folder of folders)
    for (const each of names) {
      const file = path.join(folder, each);
      try {
        fs.accessSync(file, fs.constants.X_OK);
        if (fs.statSync(file).isFile()) return file;
      } catch {}
    }
  return undefined;
}
export function need(name, how, more) {
  const file = find(name, more);
  if (!file) throw new Told(`${name} isn't on this computer. ${how}`);
  return file;
}

/** What a program says, with no window of its own on Windows. Throws when it fails, with what it said. */
export const run = (file, args, options = {}) =>
  execFileSync(file, args, { encoding: "utf8", windowsHide: true, stdio: ["pipe", "pipe", "pipe"], ...options });
export const tryRun = (file, args, options = {}) =>
  spawnSync(file, args, { encoding: "utf8", windowsHide: true, ...options });

/** What one computer says of itself as twelve letters and digits, 60 bits, for a person to compare on two screens. */
export function code(...parts) {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const hash = createHash("sha256").update(JSON.stringify(parts)).digest();
  const twelve = Array.from(hash.subarray(0, 12), (byte) => letters[byte % 32]).join("");
  return twelve.replace(/(.{4})(?=.)/g, "$1-");
}
/** "ssh-ed25519 AAAA…" without its comment, or undefined for anything else. What comes from the repo is written into files of ssh's. */
export const cleanKey = (text) => /^ssh-ed25519 [A-Za-z0-9+/]{60,80}={0,2}(?=\s|$)/.exec(String(text ?? ""))?.[0];

let lines;
/** One line from a person, or "" once there's nobody to ask. */
export async function ask(question) {
  process.stdout.write(question);
  lines ??= readline.createInterface({ input: process.stdin })[Symbol.asyncIterator]();
  const { value, done } = await lines.next();
  if (done || !process.stdin.isTTY) process.stdout.write("\n");
  return done ? "" : value.trim();
}
export const yes = async (question) => /^y(es)?$/i.test(await ask(`${question} [y/N] `));

const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const day = new Intl.DateTimeFormat("en-US", { weekday: "short" });
/** "3:40 PM", with its day in front when that isn't today. */
export function time(ms, now = Date.now()) {
  const that = new Date(ms);
  const text = clock.format(that).replaceAll("\u202f", " ");
  return that.toDateString() === new Date(now).toDateString() ? text : `${day.format(that)} ${text}`;
}
