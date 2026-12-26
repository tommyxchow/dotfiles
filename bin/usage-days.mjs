// What Claude Code used each day, by session, for the Analytics page (analytics.mjs). Its files come to many GB, so they're read a piece at a
// time: each call goes on for `ms`, writes down how far it got, and says how much is left. The newest week comes first, so the page has that
// one long before the rest, and after the first time only what was added is read.
//
// Kept in `dir`: usage.json with the sums and how far each file was read, and for the last days also the ends of the message ids counted
// (ids-<day>.json), since a resumed session's file repeats what came before it. An older day is closed once all was read: its ids go, and
// nothing is added to it any more. Dollars are list prices, as in token-spend.mjs, and stay as they were counted when a price changes, unless a
// model with no price was among them.

import fs from "node:fs";
import path from "node:path";
import { listTranscripts } from "../plugins/tc/skills/hq/watch.mjs";
import { KEEP_DAYS, dayOf } from "../herdr-app/shared/activity.js";
import { PRICED, TYPES, costUnits, tokensOf, windowStart } from "./token-spend.mjs";

const VERSION = 1,
  CHUNK = 4 << 20,
  WEEK = 7 * 86_400_000,
  // A session that's resumed later than this repeats a day that's closed, which is then left as it is.
  OPEN_DAYS = 8,
  // Claude Code deletes a chat after 30 days, so an older day can't be counted again.
  CHATS_DAYS = 29,
  // Enough of a message id to tell it from every other one of its day.
  ID_END = 12;
const USED = Buffer.from('"usage":{'),
  NAMES = ['{"type":"agent-name"', '{"type":"custom-title"'].map((words) => Buffer.from(words));

const fresh = () => ({
  v: VERSION,
  priced: PRICED,
  files: {},
  sessions: {},
  days: {},
  closed: "",
  whole: null,
  unpriced: false,
});
export const usageFile = (dir) => path.join(dir, "usage.json");
export function loadUsage(dir, now = Date.now()) {
  try {
    const state = JSON.parse(fs.readFileSync(usageFile(dir), "utf8"));
    if (state?.v !== VERSION) return fresh();
    if (state.priced === PRICED) return state;
    if (!state.unpriced) return { ...state, priced: PRICED };
    // Counted anew at the new prices, but for the days whose chats may be gone.
    const gone = dayOf(windowStart(CHATS_DAYS + 1, now)),
      closed = state.closed < gone ? state.closed : gone,
      days = Object.fromEntries(Object.entries(state.days).filter(([day]) => day <= closed));
    return { ...fresh(), days, sessions: state.sessions, closed };
  } catch {
    return fresh();
  }
}
// Whole and then in place, so nobody reads half of it.
export function saveWhole(file, text) {
  const next = `${file}.${process.pid}`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(next, text);
    fs.renameSync(next, file);
    return true;
  } catch {
    fs.rmSync(next, { force: true }); // Windows refuses while another program has it open, and then this piece is only read again.
    return false;
  }
}

// The ids of each day that's still open, read when a line of that day first comes.
class Ids {
  constructor(dir) {
    this.dir = dir;
    this.days = new Map();
    this.beside = new Map(); // The days before and after each.
    this.changed = new Set();
  }
  file = (day) => path.join(this.dir, `ids-${day}.json`);
  of(day) {
    if (!this.days.has(day)) {
      let ids = [];
      try {
        ids = JSON.parse(fs.readFileSync(this.file(day), "utf8"));
      } catch {
        /* None yet. */
      }
      this.days.set(day, new Set(ids));
    }
    return this.days.get(day);
  }
  // Whether it's the first time. One reply is written as several lines, each with its own time, so around midnight it can be on two days.
  add(day, id) {
    const ids = this.of(day);
    if (!this.beside.has(day))
      this.beside.set(
        day,
        [-1, 1].map((n) => {
          const [year, month, date] = day.split("-").map(Number);
          return dayOf(new Date(year, month - 1, date + n, 12).getTime());
        }),
      );
    if (ids.has(id) || this.beside.get(day).some((other) => this.of(other).has(id))) return false;
    ids.add(id);
    this.changed.add(day);
    return true;
  }
  // Those of the days up to `last`, or of all.
  forget(last = "9") {
    let names = [];
    try {
      names = fs.readdirSync(this.dir);
    } catch {
      /* Nothing was kept yet. */
    }
    for (const name of names)
      if (/^ids-(.+)\.json$/.exec(name)?.[1] <= last) fs.rmSync(path.join(this.dir, name), { force: true });
  }
  save() {
    for (const day of this.changed) saveWhole(this.file(day), JSON.stringify([...this.days.get(day)]));
    this.changed.clear();
  }
}

// Each line of `buffer`, up to `end`, that has `words` in it. Looking for them in the bytes and making text only of those lines is most of what
// makes this quick: nearly all of a session's file is what its commands printed.
function* linesWith(buffer, end, words) {
  for (let at = buffer.indexOf(words); at >= 0 && at < end;) {
    const from = buffer.lastIndexOf(10, at) + 1,
      to = Math.min(end, buffer.indexOf(10, at));
    yield buffer.toString("utf8", from, to);
    at = buffer.indexOf(words, to);
  }
}
const parsed = (line) => {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
};

// The project a folder is in, by the name of its repo's main checkout, as the activity log has it (activity.mjs). Herdr's worktrees say it in
// their path, which still does once one is gone. No git is started, since this asks about hundreds of folders. "" is none.
const HERDR_TREE = /[\\/]\.herdr[\\/]worktrees[\\/]([^\\/]+)[\\/]/;
export function projectOf(cwd) {
  const tree = HERDR_TREE.exec(`${cwd}/`)?.[1];
  if (tree) return tree;
  for (let at = cwd; ; at = path.dirname(at)) {
    const git = path.join(at, ".git");
    try {
      if (fs.statSync(git).isDirectory()) return path.basename(at);
      // A worktree's says where it lives in the main one: gitdir: /code/shop/.git/worktrees/nav
      const main = /^gitdir: (.+?)[\\/](?:\.git|\.bare)[\\/]worktrees[\\/]/.exec(fs.readFileSync(git, "utf8"))?.[1];
      return path.basename(main ?? at);
    } catch {
      /* Not this one. */
    }
    if (path.dirname(at) === at) return "";
  }
}

// Counts what's in some whole lines of a session's file.
function count(state, ids, { id, main }, buffer, end, from) {
  const session = () => (state.sessions[id] ??= {});
  if (main)
    for (const [k, words] of NAMES.entries())
      for (const line of linesWith(buffer, end, words)) {
        const it = line.startsWith(words.toString()) && parsed(line),
          name = it && (k ? it.customTitle : it.agentName);
        if (name) session()[k ? "title" : "name"] = name;
      }
  for (const line of linesWith(buffer, end, USED)) {
    const entry = parsed(line),
      message = entry?.message,
      at = Date.parse(entry?.timestamp ?? "");
    if (entry?.type !== "assistant" || !message?.usage || !(at >= from)) continue;
    const day = dayOf(at),
      reply = (message.id ?? entry.requestId)?.slice(-ID_END);
    if (day <= state.closed || (reply && !ids.add(day, reply))) continue;
    const tokens = tokensOf(message.usage);
    if (!TYPES.some((type) => tokens[type])) continue;
    const units = costUnits(message.model, tokens, message.usage),
      its = (state.days[day] ??= { hours: Array(24).fill(0), by: {} });
    if (units === null) {
      its.unpriced = state.unpriced = true;
      continue;
    }
    its.hours[new Date(at).getHours()] += units;
    const own = (its.by[id] ??= [0, 0]);
    own[main ? 0 : 1] += units;
    const one = session();
    if (main && !one.cwd && entry.cwd) {
      one.cwd = entry.cwd;
      one.project = projectOf(entry.cwd);
    }
    if (!(one.start <= at)) one.start = at;
  }
}

// A file by its place under its session, since two runs of a workflow can have helpers' files of one name.
const nameOf = ({ file, id }) => file.slice(file.lastIndexOf(id));

// Reads on for `ms`. Gives { state, left, all, unread }: how many bytes there still are to read, and of how many, and `unread` has each file with
// some, by when it was last written.
export function readUsage(dir, { projectsDir, now = Date.now(), ms = Infinity, clock = Date.now }) {
  const state = loadUsage(dir, now),
    ids = new Ids(dir),
    from = windowStart(KEEP_DAYS, now),
    began = clock();
  // With the sums started over, what was counted before says nothing.
  if (!Object.keys(state.files).length) ids.forget();
  const files = listTranscripts(projectsDir, from),
    known = new Set(files.map(nameOf));
  // Newest week first, and in a week the oldest first, so a reply that a resumed session repeats counts for the session that made it.
  const weeksAgo = ({ mtimeMs }) => Math.floor(Math.max(0, now - mtimeMs) / WEEK),
    due = files
      .filter((one) => {
        const at = state.files[nameOf(one)] ?? [0, -1];
        // One that got shorter was written anew, and the ids keep what's the same in it from counting twice.
        if (one.size < at[0]) delete state.files[nameOf(one)];
        return one.size !== at[1];
      })
      .sort((a, b) => weeksAgo(a) - weeksAgo(b) || a.mtimeMs - b.mtimeMs);
  let buffer = Buffer.allocUnsafe(CHUNK),
    isOver = false;
  const unread = [];
  for (const one of due) {
    const name = nameOf(one);
    let at = state.files[name]?.[0] ?? 0;
    if (isOver) {
      unread.push({ ...one, left: one.size - at });
      continue;
    }
    let fd = null;
    try {
      fd = fs.openSync(one.file, "r");
      while (at < one.size) {
        const read = fs.readSync(fd, buffer, 0, buffer.length, at),
          end = read ? buffer.subarray(0, read).lastIndexOf(10) : -1;
        if (end < 0) {
          if (read < buffer.length) break; // Its last line is still being written.
          buffer = Buffer.allocUnsafe(buffer.length * 2); // One line longer than all that was read.
          continue;
        }
        count(state, ids, one, buffer.subarray(0, read), end, from);
        at += end + 1;
        if (clock() - began >= ms) {
          isOver = true;
          break;
        }
      }
      state.files[name] = [at, isOver && at < one.size ? -1 : one.size];
      if (isOver && at < one.size) unread.push({ ...one, left: one.size - at });
    } catch {
      /* It went away, or can't be read just now: the next call goes on from the same place. */
    } finally {
      if (fd !== null) fs.closeSync(fd);
    }
  }
  const left = unread.reduce((sum, one) => sum + one.left, 0);
  // Since when all is counted: the day after the newest file that isn't read to its end.
  const since = unread.length ? windowStart(0, Math.max(...unread.map(({ mtimeMs }) => mtimeMs))) : from;
  if (state.whole === null || since < state.whole) state.whole = since;
  const wasClosed = state.closed;
  if (!unread.length) state.closed = dayOf(windowStart(OPEN_DAYS + 1, now));
  const first = dayOf(from);
  for (const day of Object.keys(state.days)) if (day < first) delete state.days[day];
  for (const name of Object.keys(state.files)) if (!known.has(name)) delete state.files[name];
  // One whose name was read can have its first answer in the next piece.
  const used = new Set([
    ...files.map(({ id }) => id),
    ...Object.values(state.days).flatMap(({ by }) => Object.keys(by)),
  ]);
  for (const id of Object.keys(state.sessions)) if (!used.has(id)) delete state.sessions[id];
  // The sums first. Cut off between the two, a repeated reply can count twice, and the other way round it would be lost.
  // And a day's ids go once it's written down that the day is closed.
  if ((due.length || state.closed !== wasClosed) && saveWhole(usageFile(dir), JSON.stringify(state))) {
    ids.save();
    if (!unread.length) ids.forget(state.closed);
  }
  return {
    state,
    left,
    unread: unread.map(({ mtimeMs, left }) => ({ at: mtimeMs, left })),
    all: files.reduce((sum, { size }) => sum + size, 0),
    any: files.length > 0,
  };
}
