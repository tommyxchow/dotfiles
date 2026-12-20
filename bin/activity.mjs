#!/usr/bin/env node
// activity: the log of what agents shipped, decided, got wrong, and left to read.
//
//   activity                      today's entries, newest first
//   activity 2026-12-19           that day's
//   activity --json [day]         the same, one JSON object a line
//   activity add <kind> "<title>" [--more "<text>"] [--link <url or file>]... [--by <name>] [--id <id>]
//
// `add` prints the entry's id, and adding with that id again changes the entry: only what is named
// changes, and it moves to the top. `--more -` reads the text from stdin, which spares it the
// shell's quoting. Git Bash rewrites text that starts with a /, like a slash command, into a path, so
// such a title is refused: put a word before it.
//
// The log is a file a day in ~/.local/state/activity, on this computer only. Its format, its kinds
// and how long it is kept are in herdr-app/shared/activity.js.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { ACTIVITY_DIR, KINDS, REPORTS, dayFile, dayIn, dayOf, entriesIn, firstDay, kindOf, oneLine } from "../herdr-app/shared/activity.js";

// A title is one plain sentence that a sidebar shows in two lines. The longest on 12/19, picked by
// hand, had 66 characters, so twice that is already a story and belongs in --more.
const TITLE_MAX = 140;

export const logDir = () => path.join(os.homedir(), ACTIVITY_DIR);

// Adds one line. The system puts a whole append at the file's end, so writers never mix: twelve at
// once kept every line on Windows, and the test repeats that on each platform CI has.
export function append(line, now = Date.now(), dir = logDir()) {
  const file = path.join(dir, dayFile(dayOf(now)));
  fs.mkdirSync(path.join(dir, REPORTS), { recursive: true });
  // The day's first line is a good moment to let the oldest day go.
  if (!fs.existsSync(file)) prune(dir, now);
  // On a line of its own even after one that a full disk cut off.
  fs.appendFileSync(file, `\n${JSON.stringify({ ...line, at: new Date(now).toISOString() })}\n`);
}

function prune(dir, now) {
  const first = firstDay(now);
  for (const [folder, type] of [[dir, ".jsonl"], [path.join(dir, REPORTS), ".md"]]) {
    for (const name of fs.readdirSync(folder)) {
      const day = name.endsWith(type) ? dayIn(name) : null;
      // Another writer may have just deleted it, or have it open.
      if (day && day < first) try { fs.unlinkSync(path.join(folder, name)); } catch {}
    }
  }
}

// What `read` gives, or `none` when there is no such file or folder.
function ifThere(read, none) {
  try { return read(); } catch (err) { if (err.code === "ENOENT") return none; throw err; }
}

// Every entry kept, the newest first. A day's file can go while this reads, when a new day begins.
export function allEntries(dir = logDir()) {
  const files = ifThere(() => fs.readdirSync(dir, { withFileTypes: true }), []).filter((file) => file.isFile() && file.name.endsWith(".jsonl") && dayIn(file.name));
  return entriesIn(files.map((file) => file.name).sort().map((name) => ifThere(() => fs.readFileSync(path.join(dir, name), "utf8"), "")));
}
export const entriesOn = (day, dir) => allEntries(dir).filter((entry) => dayOf(entry.at) === day);

export const newId = (now = Date.now()) => `${now.toString(36)}-${randomBytes(3).toString("hex")}`;

// Who is writing: in Herdr the session's name there, as its lists say it. Elsewhere nothing says.
function whoami() {
  const terminal = process.env.HC_TERMINAL_ID;
  if (!terminal) return "";
  try {
    const me = JSON.parse(execFileSync("hc", ["get", terminal, "--json"], { encoding: "utf8", timeout: 5000, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }));
    return me.name || me.labels?.["tc.agent"] || "";
  } catch { return ""; }
}

const USAGE = `usage: activity [--json] [YYYY-MM-DD]
       activity add <${KINDS.map((kind) => kind.id).join("|")}> "<title>" [--more "<text>"] [--link <url or file>]... [--by <name>] [--id <id>]`;

class Misuse extends Error {}

// A web address as it is, and a file by its full path, since whoever opens it is in another folder.
function linkFrom(value) {
  if (/^https?:\/\//i.test(value)) return value;
  const file = path.resolve(value.replace(/^~(?=[\\/])/, os.homedir()));
  if (!fs.existsSync(file)) throw new Misuse(`--link ${value} is neither a web address nor a file that exists`);
  return file.replaceAll("\\", "/");
}

// Text as it was typed. Git Bash makes a path of what starts with a /, which can't be undone here.
function typed(value, what) {
  if (process.env.MSYSTEM && /^[A-Z]:\//.test(value)) throw new Misuse(`${what} starts with a path, "${value.slice(0, 40)}", which Git Bash makes of text that starts with a /: put a word before it`);
  return value;
}

function add(args) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { more: { type: "string" }, link: { type: "string", multiple: true }, by: { type: "string" }, id: { type: "string" } } });
  const [kind, words, ...rest] = positionals, title = oneLine(typed(words, "the title"));
  if (!kindOf(kind)) throw new Misuse(`${kind === undefined ? "a kind is missing" : `"${kind}" isn't a kind`}, use ${KINDS.map((k) => k.id).join(", ")}`);
  if (!title) throw new Misuse("a title is missing");
  if (rest.length) throw new Misuse(`one title, in quotes, not also "${rest[0]}"`);
  if (title.length > TITLE_MAX) throw new Misuse(`the title has ${title.length} characters and ${TITLE_MAX} is the most: say it in one sentence and put the rest in --more`);
  const more = values.more === "-" ? fs.readFileSync(0, "utf8") : typed(values.more, "--more"), links = values.link?.map(linkFrom);
  if (more?.trim() === "") throw new Misuse("--more is empty");
  // Changing an entry doesn't change whose it is.
  const id = oneLine(values.id) || newId(), by = values.by ?? (values.id && allEntries().some((entry) => entry.id === id) ? "" : whoami());
  append({ id, kind, title, ...(more && { more }), ...(by && { by }), ...(links && { links }) });
  console.log(id);
}

function clock(at) {
  const d = new Date(at), hour = d.getHours();
  return `${hour % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
}

function list(args) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { json: { type: "boolean" }, help: { type: "boolean", short: "h" } } });
  if (values.help) return console.log(USAGE);
  const [day = dayOf(Date.now()), ...rest] = positionals;
  if (rest.length || !/^\d{4}-\d\d-\d\d$/.test(day)) throw new Misuse(`"${positionals.join(" ")}" isn't a day like 2026-12-19`);
  const entries = entriesOn(day);
  if (values.json) return entries.forEach((entry) => console.log(JSON.stringify(entry)));
  if (!entries.length) return console.log(`Nothing in the log for ${day}.`);
  for (const entry of entries) console.log(`${clock(entry.at).padStart(7)}  ${kindOf(entry.kind).says.padEnd(10)}  ${entry.title}${entry.by ? `  (${entry.by})` : ""}`);
}

function main(argv) {
  try {
    if (argv[0] === "add") add(argv.slice(1));
    else list(argv);
    return 0;
  } catch (err) {
    const misuse = err instanceof Misuse || err.code?.startsWith("ERR_PARSE_ARGS");
    console.error(`activity: ${err.message}${misuse ? `\n${USAGE}` : ""}`);
    return misuse ? 64 : 1;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
