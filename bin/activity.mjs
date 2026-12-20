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
// Two more are run by programs, and write nothing they aren't sure of:
//   activity close                the end of a turn, as a Claude Code hook gets it on stdin. A closing
//                                 message counts when it has the `Checks:` line every finished task ends with.
//   activity pushed <passed|failed> --branch <name> [--commit <sha>] [--since <seconds>] [--link <url>]
//                                 what CI said of a commit, from push-watch. Only a repo's main branch counts.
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
import { ACTIVITY_DIR, KINDS, LEAVE_OUT, REPORTS, SAME_WORK_MS, clock, dayFile, dayIn, dayOf, entriesIn, firstDay, kindOf, linesIn, oneLine } from "../herdr-app/shared/activity.js";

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

// The text of every day kept, the oldest first. A day's file can go while this reads, when a new day begins.
function dayTexts(dir) {
  const files = ifThere(() => fs.readdirSync(dir, { withFileTypes: true }), []).filter((file) => file.isFile() && file.name.endsWith(".jsonl") && dayIn(file.name));
  return files.map((file) => file.name).sort().map((name) => ifThere(() => fs.readFileSync(path.join(dir, name), "utf8"), ""));
}
// Every entry kept, the newest first.
export const allEntries = (dir = logDir()) => entriesIn(dayTexts(dir));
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

// ---- what programs write

// As plugins/tc/skills/retro/day.mjs finds it: any mark may lead it, and the text may be on the next line.
const CHECKS = /^[^\p{L}\p{N}\n]*Checks[*_`]*:[*_`]*[ \t]*\r?\n?[ \t]*([^\s*_].*)$/mu;
// A session started only to try something, by its name or its folder.
const TRIAL_NAME = /^test-|probe$/;
const real = (folder) => { try { return fs.realpathSync.native(folder); } catch { return path.resolve(folder); } };
const inside = (folder, file) => { const to = path.relative(folder, file); return !to.startsWith("..") && !path.isAbsolute(to); };
export const leaves = (cwd, by, repo, out = LEAVE_OUT) => isTrialFolder(cwd) || TRIAL_NAME.test(by) || out.includes(repo);
const isTrialFolder = (cwd) => /[\\/]scratchpad(?:[\\/]|$)|^(?:\/private)?\/tmp\//.test(cwd) || inside(real(os.tmpdir()), real(cwd));
const STORY_MAX = 600;

// Markdown as the words it shows.
const plain = (markdown) => markdown.replace(/!\[[^\]]*\]\([^)]*\)| \(\[[^\]]+\]\([^()]*\)\)/g, "").replace(/\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)/g, "$1").replace(/(\*\*|__|`)(.+?)\1/g, "$2").replace(/\s+/g, " ").trim();
// Cut after a whole word.
const cut = (text, most) => (text.length <= most ? text : `${text.slice(0, most).replace(/\s+\S*$/, "").replace(/[,;:]$/, "")}…`);

const uncoded = (message) => message.replace(/\r/g, "").replace(/^(```|~~~)[^]*?^\1.*$/gm, "");

// A closing message as its first sentence, the few after it, and what its first paragraph links. The
// rules it was written under put the whole outcome first.
export function storyIn(message) {
  const parts = uncoded(message).replace(/^#{1,6} .*$/gm, "\n").split(/\n\s*\n/).map((part) => part.split(CHECKS)[0].trim());
  const [first = "", ...rest] = parts.filter((part) => part && !/^(\||>|[-*] |\d+\. |!\[|-{3,}$)/.test(part)), words = plain(first);
  // A sentence ends at a mark before a capital or a digit, so "e.g. this" and "v2.1" don't end one.
  const end = /[.!?]["')\]]?(?=\s+["'(]?[\p{Lu}\p{N}])/u.exec(words), whole = end ? words.slice(0, end.index + end[0].length) : words;
  const title = cut(whole.replace(/[.:]$/, ""), TITLE_MAX - 1), after = words.slice(whole.length).trim();
  return { title, more: cut([title.endsWith("…") ? words : after, ...rest.map(plain)].filter(Boolean).join("\n"), STORY_MAX), links: linksIn(first) };
}
// What a paragraph links, and the docs it names by their path in code, each as it can be opened.
function linksIn(text) {
  const linked = [...text.matchAll(/\]\((?:<([^<>\n]+)>|((?:[^()\s]|\([^()\n]*\))+))\)/g)].map(([, angled, bare]) => angled ?? bare);
  const named = [...text.matchAll(/`((?:~|[A-Z]:|\/)[\\/]?[^`\n]+\.md)`/g)].map(([, file]) => file);
  return [...new Set([...linked.map((to) => (/^https?:/i.test(to) ? to : fileAt(to))), ...named.map(fileAt)])];
}
function fileAt(link) {
  let file = link.replace(/^file:\/\/\/?(?=[A-Z]:|\/)/i, "").replace(/(\.md)#.*$/i, "$1");
  try { file = decodeURIComponent(file); } catch {}
  return file.replace(/^~(?=[\\/])/, os.homedir()).replaceAll("\\", "/");
}
// A plan, research or report of the person's, in the folders they are kept in.
const isDoc = (link) => /\.md$/i.test(link) && ["docs", ".claude/plans"].some((folder) => inside(path.join(os.homedir(), folder), path.resolve(link)));

const git = (cwd, ...args) => {
  try { return execFileSync("git", args, { cwd, encoding: "utf8", timeout: 5000, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; }
};
// A repo by the folder of its main checkout, which every worktree of it shares.
function repoAt(cwd) {
  const common = git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir");
  return common ? path.basename(/[\\/]\.git$/.test(common) ? path.dirname(common) : common, ".git") : "";
}
const mainBranch = (cwd) => git(cwd, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").replace(/^origin\//, "") || ["main", "master"].find((name) => git(cwd, "rev-parse", "-q", "--verify", `refs/remotes/origin/${name}`)) || "main";

// What a push and a closing message of one session share. Claude Code gives both the session's id,
// and an OpenCode session its terminal's.
const sessionHere = () => process.env.CLAUDE_CODE_SESSION_ID || process.env.HC_TERMINAL_ID || "";

function close(input, now = Date.now()) {
  const said = JSON.parse(input), cwd = said.cwd || process.cwd(), message = said.last_assistant_message ?? "";
  // One entry a day, however many sessions it stops.
  const limit = said.hook_event_name === "StopFailure" && said.error === "rate_limit";
  if (!limit && (said.hook_event_name === "StopFailure" || !CHECKS.test(uncoded(message)))) return;
  const by = whoami(), repo = repoAt(cwd);
  if (leaves(cwd, by, repo)) return;
  if (limit) return append({ id: `limit-${dayOf(now)}`, kind: "wrong", title: "The usage limit stopped work", ...(message && { more: cut(oneLine(message), STORY_MAX) }), ...(by && { by }) }, now);

  const session = oneLine(said.session_id), { title, more, links } = storyIn(message);
  if (!title) return;
  const dir = logDir(), before = session && linesIn(dayTexts(dir).slice(-2)).findLast((line) => line.closed && line.session === session);
  const main = `origin/${mainBranch(cwd)}`, waiting = (commit) => Number(git(cwd, "rev-list", "--count", `${main}..${commit}`));
  const sha = git(cwd, "rev-parse", "-q", "--verify", "HEAD"), ahead = waiting("HEAD");
  // A doc handed over while its work still waits to go out is that work's plan, not something new to read.
  const doc = !ahead && links.some(isDoc);
  // Commits that wait after the last message's own went out are other work, and so is a doc after a message with none.
  const other = (ahead && !(before?.sha && waiting(before.sha))) || (doc && !before?.doc?.is);
  const same = before && now - before.at < SAME_WORK_MS && !other, id = same ? before.id : newId(now), report = (same && before.report) || `${dayOf(now)}-${id}.md`;
  fs.mkdirSync(path.join(dir, REPORTS), { recursive: true });
  fs.writeFileSync(path.join(dir, REPORTS, report), message);
  append({ id, closed: true, session, sha, ahead, title, more, by, repo, links, report, doc }, now);
}

function pushed(args) {
  const { values, positionals: [result] } = parseArgs({ args, allowPositionals: true, options: { branch: { type: "string" }, commit: { type: "string", default: "HEAD" }, since: { type: "string" }, link: { type: "string", multiple: true } } });
  if (!["passed", "failed"].includes(result) || !values.branch) throw new Misuse("pushed takes passed or failed, and --branch");
  const cwd = process.cwd(), repo = repoAt(cwd), by = whoami();
  if (values.branch !== mainBranch(cwd) || leaves(cwd, by, repo)) return;
  const sha = git(cwd, "rev-parse", "-q", "--verify", `${values.commit}^{commit}`);
  if (!sha) throw new Misuse(`${values.commit} isn't a commit here`);
  const since = Number(values.since) * 1000 || Date.now();
  append({ id: `push-${sha.slice(0, 12)}`, push: result, sha, since: new Date(since).toISOString(), session: sessionHere(), branch: values.branch, repo, by, title: git(cwd, "log", "-1", "--format=%s", sha), links: values.link ?? [] });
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
    else if (argv[0] === "close") close(fs.readFileSync(0, "utf8"));
    else if (argv[0] === "pushed") pushed(argv.slice(1));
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
