// What Claude Code and OpenCode used each day, by session, for Analytics (analytics.mjs). Claude's files come to many GB, so they're read a piece at a
// time: each call goes on for `ms`, writes down how far it got, and says how much is left. The newest week comes first, so the page has that
// one long before the rest, and after the first time only what was added is read.
//
// Kept in `dir`: usage.json with the sums and how far each file was read, and for the last days also the ends of the message ids counted
// (ids-<day>.json), since a resumed session's file repeats what came before it. An older day is closed once all was read: its ids go, and
// nothing is added to it any more. Dollars are list prices, as in token-spend.mjs, and stay as they were counted when a price changes.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileLines, listTranscripts } from "../plugins/tc/skills/hq/transcripts.mjs";
import { KEEP_DAYS, dayOf } from "../herdr-app/shared/activity.js";
import { isModelName } from "../herdr-app/shared/usage.js";
import { replaceFile } from "./replace-file.mjs";
import { BRIEF, PRICED, TYPES, costUnits, priceKey, tokensOf, windowStart } from "./token-spend.mjs";

const VERSION = 1,
  CHUNK = 4 << 20,
  WEEK = 7 * 86_400_000,
  // A session that's resumed later than this repeats a day that's closed, which is then left as it is.
  OPEN_DAYS = 8,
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
function snapshot(dir) {
  try {
    return fs.readFileSync(usageFile(dir), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}
export function loadUsage(dir, text = snapshot(dir)) {
  if (text === null) return fresh();
  const state = parsed(text);
  if (
    state?.v !== VERSION ||
    ![state.days, state.sessions, state.files].every(
      (value) => value && typeof value === "object" && !Array.isArray(value),
    )
  )
    throw new Error("Cannot read saved usage");
  // Even yesterday's chats may have disappeared. Never start the sum over on a price change.
  return { ...state, priced: PRICED };
}
// Whole and then in place. Null if another writer finished while we were counting or flushing.
export function saveWhole(file, text, current) {
  const next = `${file}.${process.pid}`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(next, text, { flush: true });
    if (!replaceFile(next, file, current)) {
      fs.rmSync(next, { force: true });
      return null;
    }
    return true;
  } catch {
    fs.rmSync(next, { force: true }); // Windows refuses while another program has it open, and then this piece is only read again.
    return false;
  }
}

// The ids of each day that's still open, read when a line of that day first comes.
class Ids {
  constructor(dir, fresh) {
    this.dir = dir;
    this.fresh = fresh;
    this.days = new Map();
    this.beside = new Map(); // The days before and after each.
    this.added = {};
  }
  file = (day) => path.join(this.dir, `ids-${day}.json`);
  of(day) {
    if (this.fresh && !this.days.has(day)) this.days.set(day, new Set());
    if (!this.days.has(day)) {
      let ids = [];
      try {
        ids = parsed(fs.readFileSync(this.file(day), "utf8"));
        if (!Array.isArray(ids)) throw new Error("Cannot read saved usage ids");
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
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
    (this.added[day] ??= []).push(id);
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
    for (const day of Object.keys(this.added)) saveWhole(this.file(day), JSON.stringify([...this.days.get(day)]));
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
  return HERDR_TREE.exec(`${cwd}/`)?.[1] ?? repoOf(cwd)?.name ?? "";
}
// The main checkout of the repo a folder is in, as { folder, name }, or null.
function repoOf(cwd) {
  const as = (folder) => ({ folder, name: path.basename(folder) });
  for (let at = cwd; ; at = path.dirname(at)) {
    const git = path.join(at, ".git");
    try {
      if (fs.statSync(git).isDirectory()) return as(at);
      // A worktree's says where it lives in the main one: gitdir: /code/shop/.git/worktrees/nav
      const main = /^gitdir: (.+?)[\\/](?:\.git|\.bare)[\\/]worktrees[\\/]/.exec(fs.readFileSync(git, "utf8"))?.[1];
      return as(main ?? at);
    } catch {
      /* Not this one. */
    }
    if (path.dirname(at) === at) return null;
  }
}

// Where throwaway repos are, each folder as it can be written.
const tempFolders = () => {
  const own = os.tmpdir(),
    all = [own, "/tmp", "/private/tmp", path.join(os.homedir(), ".local/state")]; // The last is where our programs keep theirs.
  try {
    all.push(fs.realpathSync(own));
  } catch {
    /* As it's written, then. */
  }
  return all;
};
const plain = (folder) => `${folder.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()}/`;
// A test run makes repos of its own in the temp folder, and each was listed as a project. Their usage counts, but without a project. One with the
// name of a repo that's worked on elsewhere is a copy of that, and has the name, which waits in `thrown` until that repo is seen. A worktree there
// is where its main checkout is, kept as `repo` since the worktree goes. Goes over every session kept, so days counted before this are right too.
function withoutThrowaways(sessions, temp) {
  const folders = temp.map(plain),
    isIn = (folder) => folders.some((one) => plain(folder).startsWith(one)),
    named = Object.values(sessions).filter(({ project, thrown }) => project || thrown),
    real = new Set(),
    inTemp = [];
  let changed = false;
  for (const one of named) {
    if (one.cwd && isIn(one.cwd) && one.repo === undefined) {
      one.repo = repoOf(one.cwd)?.folder ?? one.cwd;
      changed = true;
    }
    if (one.cwd && isIn(one.repo ?? one.cwd)) inTemp.push(one);
    else real.add(one.project);
  }
  for (const one of inTemp) {
    const name = one.project || one.thrown,
      isCopy = real.has(name);
    if (isCopy === Boolean(one.project)) continue;
    one.project = isCopy ? name : "";
    if (isCopy) delete one.thrown;
    else one.thrown = name;
    changed = true;
  }
  return changed;
}

function addModel(day, id, name, level, tokens, units) {
  const model = isModelName(name) ? name : null,
    effort = typeof level === "string" && /^[\w.:@+-]{1,256}$/.test(level) ? level : null,
    key = JSON.stringify([id, model, effort, units === null]),
    rows = (day.models ??= {}),
    row = (rows[key] ??= { id, model, effort, calls: 0, tokens: 0, units: units === null ? null : 0 });
  row.calls++;
  row.tokens += tokens;
  if (units !== null) row.units += units;
  return row;
}

// Same read-only source as retro. OpenCode has no Claude list price. Keep each
// session's counts even if it disappears or a later read has fewer messages.
function openCode(state, file, now) {
  if (!file || !fs.existsSync(file)) return false;
  const projects = new Map();
  let db,
    changed = false;
  try {
    const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
    db = new DatabaseSync(file, { readOnly: true });
    // Skip the bodies of earlier answers on each refresh. The most recent
    // one may still be streaming, so read it again along with any new ones.
    const last = new Map();
    for (const day of Object.values(state.days))
      for (const row of Object.values(day.models ?? {}))
        if (row.seq > (last.get(row.id)?.seq ?? -1)) last.set(row.id, row);
    db.function("last_seen", (id) => last.get(id)?.seq ?? 0);
    const read = db.prepare(`SELECT s.id, s.directory, m.seq, m.time_created AS at,
      json_extract(m.data,'$.model.id') AS model, json_extract(m.data,'$.model.variant') AS effort,
      json_extract(m.data,'$.tokens') AS usage
      FROM session_message m JOIN session_v2 s ON s.id = m.session_id
      WHERE m.type IN ('assistant','compaction') AND m.time_created BETWEEN ? AND ?
        AND m.seq >= last_seen(m.session_id) AND json_valid(m.data)
      ORDER BY m.session_id, m.seq`);
    for (const { id, directory, seq, at, model, effort, usage } of read.iterate(windowStart(30, now), now)) {
      const { input, output, reasoning, cache } = parsed(usage) ?? {},
        n = [input, output, reasoning, cache?.read, cache?.write]
          .filter((n) => Number.isSafeInteger(n) && n > 0)
          .reduce((a, b) => a + b, 0);
      if (!n || !Number.isSafeInteger(seq) || !/^ses_[\w-]+$/.test(id)) continue;
      const one = (state.sessions[id] ??= {});
      if (one.project === undefined || one.cwd === undefined) {
        if (!projects.has(directory)) projects.set(directory, directory ? projectOf(directory) : "");
        one.project ??= projects.get(directory);
        one.cwd = directory ?? "";
        changed = true;
      }
      // A reread belongs to the original row, even after travel or an effort change.
      const prior = last.get(id);
      if (seq === prior?.seq) {
        if (n <= prior.last) continue;
        prior.tokens += n - prior.last;
        prior.last = n;
      } else {
        const day = (state.days[dayOf(at)] ??= { hours: Array(24).fill(0), by: {} }),
          row = addModel(day, id, model, effort, n, null);
        row.seq = seq;
        row.last = n;
        last.set(id, row);
      }
      changed = true;
    }
  } catch (error) {
    if (error.code !== "ERR_SQLITE_ERROR") throw error;
    // Absent, busy or a different schema. Keep what was counted.
  } finally {
    db?.close();
  }
  return changed;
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
      key = message.id ?? entry.requestId;
    if (day <= state.closed || (key != null && typeof key !== "string")) continue;
    const tokens = tokensOf(message.usage);
    if (
      TYPES.some((type) => !Number.isSafeInteger(tokens[type]) || tokens[type] < 0) ||
      !TYPES.some((type) => tokens[type])
    )
      continue;
    if (key && !ids.add(day, key.slice(-ID_END))) continue;
    const units = costUnits(message.model, tokens, message.usage),
      its = (state.days[day] ??= { hours: Array(24).fill(0), by: {} }),
      model = priceKey(message.model);
    addModel(
      its,
      id,
      model ? `claude-${model}` : message.model,
      message.effort ?? entry.effort ?? entry.effortLevel ?? message.usage.effort,
      TYPES.reduce((n, type) => n + tokens[type], 0),
      units,
    );
    const one = session();
    if (main && !one.cwd && entry.cwd) {
      one.cwd = entry.cwd;
      one.project = projectOf(entry.cwd);
    }
    if (units === null) {
      its.unpriced = state.unpriced = true;
      continue;
    }
    its.hours[new Date(at).getHours()] += units;
    const own = (its.by[id] ??= [0, 0]);
    own[main ? 0 : 1] += units;
    if (!(one.start <= at)) one.start = at;
  }
}

// A file by its place under its session, since two runs of a workflow can have helpers' files of one name.
export const nameOf = ({ file, id }) => file.slice(file.lastIndexOf(id));

// Whether HQ started it, by how its first message ends. Null while it has none yet, or can't be read just now.
function isWorker(file) {
  try {
    for (const line of fileLines(file, 1 << 16)) {
      const { type, message } = (line.includes('"type":"user"') && parsed(line)) || {};
      if (type === "user") return JSON.stringify(message?.content ?? "").includes(BRIEF);
    }
  } catch {
    /* The next call tries again. */
  }
  return null;
}

// Local noon keeps the date stable across daylight saving changes.
function newestDay(state) {
  const dates = Object.keys(state.days).sort(),
    last = dates.at(-1),
    previous = dates.at(-2);
  // One stray timestamp must not retire real days. A second day back confirms a long break.
  const date = previous && Date.parse(last) - Date.parse(previous) > 2 * WEEK ? previous : last;
  return date ? new Date(`${date}T12:00`).getTime() : null;
}

// Reads on for `ms`. Gives { state, files, left, all, unread }: how many bytes there still are to read, and of how many, and `unread` has each file with
// some, by when it was last written. `files` are all there are. Null if another writer got there first.
export function readUsage(
  dir,
  { projectsDir, openCodeDb, now = Date.now(), ms = Infinity, clock = Date.now, temp = tempFolders() },
) {
  const before = snapshot(dir),
    state = loadUsage(dir, before),
    ids = new Ids(dir, before === null),
    from = windowStart(KEEP_DAYS, Math.min(now, newestDay(state) ?? now)),
    began = clock();
  // Finish an interrupted save before advancing a cursor. A second union is harmless.
  for (const [day, replies] of Object.entries(state.pending ?? {})) {
    if (!/^\d{4}-\d\d-\d\d$/.test(day)) throw new Error("Cannot read usage ids");
    if (day === state.closed) {
      const kept = ids.of(day);
      for (const id of replies) kept.add(id);
    } else if (day > state.closed) for (const id of replies) ids.add(day, id);
  }
  const files = listTranscripts(projectsDir, from);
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
    } catch (error) {
      if (fd !== null) throw error;
      /* It went away, or can't be read just now: the next call goes on from the same place. */
    } finally {
      if (fd !== null) fs.closeSync(fd);
    }
  }
  const left = unread.reduce((sum, one) => sum + one.left, 0);
  // Only the start of each file, once.
  let marked = false;
  for (const { main, id, file } of files) {
    const one = main && state.sessions[id];
    if (!one || one.worker !== undefined) continue;
    const worker = isWorker(file);
    if (worker === null) continue;
    one.worker = worker;
    marked = true;
  }
  // Since when all is counted: the day after the newest file that isn't read to its end.
  const since = unread.length ? windowStart(0, Math.max(...unread.map(({ mtimeMs }) => mtimeMs))) : from;
  if (state.whole === null || since < state.whole) state.whole = since;
  const added = openCode(state, openCodeDb, now),
    changed = withoutThrowaways(state.sessions, temp) || added,
    latest = newestDay(state),
    wasClosed = state.closed,
    closeThrough = latest === null ? "" : dayOf(windowStart(OPEN_DAYS + 1, latest));
  // Once the ids are retired, even a change of time zone cannot reopen the day.
  if (!unread.length && closeThrough > wasClosed) state.closed = closeThrough;
  const keepFrom = latest === null ? from : windowStart(KEEP_DAYS, latest),
    first = dayOf(keepFrom),
    kept = files.filter(({ mtimeMs }) => mtimeMs >= keepFrom),
    known = new Set(kept.map(nameOf));
  for (const day of Object.keys(state.days)) if (day < first) delete state.days[day];
  for (const name of Object.keys(state.files)) if (!known.has(name)) delete state.files[name];
  // One whose name was read can have its first answer in the next piece.
  const used = new Set([
    ...kept.map(({ id }) => id),
    ...Object.values(state.days).flatMap(({ by, models }) => [
      ...Object.keys(by),
      ...Object.values(models ?? {}).map((r) => r.id),
    ]),
  ]);
  for (const id of Object.keys(state.sessions)) if (!used.has(id)) delete state.sessions[id];
  // Commit new ids with the sums, then copy them to the old reader's day files.
  state.pending = Object.fromEntries(Object.entries(ids.added).filter(([day]) => day > state.closed));
  // After travel a closed day's replies can fall on the first open day.
  // Keep those ids here because the older writer also removes closed days' id files.
  if (state.days[state.closed]) state.pending[state.closed] = [...ids.of(state.closed)];
  // A long sleep can outlast the page lock. Don't publish stale totals, ids or spans.
  const current = () => snapshot(dir) === before;
  if (changed || marked || due.length || state.closed !== wasClosed) {
    const saved = saveWhole(usageFile(dir), JSON.stringify(state), current);
    if (saved === null) return null;
    if (saved) {
      if (before === null) ids.forget();
      ids.save();
      if (!unread.length) ids.forget(state.closed);
    }
  } else if (!current()) return null;
  return {
    state,
    files,
    left,
    unread: unread.map(({ mtimeMs, left }) => ({ at: mtimeMs, left })),
    all: files.reduce((sum, { size }) => sum + size, 0),
    any: files.length > 0 || Object.values(state.days).some((day) => day.unpriced || Object.keys(day.by).length),
  };
}
