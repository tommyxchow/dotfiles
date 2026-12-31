// token-spend live <address[:pid]>...: what each of these Herdr terminals' Claude Code sessions has used, helpers counted in, for the card
// over an agent (herdr-app/mods/tc-side/spent.js), which asks about once a minute.
//
//   { at, total, by: { <address>: { pid, all, today, helpers, worked, when } | null }, others: [today, …] }
//   { at, unpriced } once a session has used a model today with no price in token-spend.mjs, since every share would be off
//
// The numbers are dollars at list price, which only compare one session with another: a plan's own limits count everywhere it's used, and
// nothing here knows that. `today` is since local midnight, `total` is all of this computer's, `others` what each session that wasn't asked
// about used of it, `helpers` is the part of `all` that subagents used, and `worked` how long its turns took, in ms. One with no session file, like OpenCode's, is null,
// and so is one that used a model with no price before today. `when` is `all` over the time from its first answer to its last, for a chart, or
// null with none yet: { from, until, start, step, cost: [all, …], helpers: [part, …] }, where a column is `step` ms long and the first starts at `start`.
//
// Session files are hundreds of MB, so each is read once and then only what was added to it. How far that got, and the sums, are in FILE,
// with the ends of the message ids already counted. Nothing else of a session is kept or printed.

import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { listTranscripts } from "../plugins/tc/skills/hq/transcripts.mjs";
import { replaceFile } from "./replace-file.mjs";
import { PRICED, TYPES, UNITS_PER_DOLLAR, costUnits, tokensOf, windowStart } from "./token-spend.mjs";

const VERSION = 2;
const STATE = path.join(process.env.XDG_STATE_HOME ?? path.join(os.homedir(), ".local", "state"));
export const FILE = path.join(STATE, "live-spend.json");
const CHUNK = 8 << 20;
// A session nobody has open is forgotten after this long, and read again whole if it ever comes back.
const FORGET_MS = 2 * 86_400_000;
// How long another window's count may run before it's taken to have died. The first one of a day reads a few GB.
const LOCK_MS = 5 * 60_000;
// Enough of a message id to tell it from every other one in its session.
const ID_END = 12;
// When something was used is kept to ten seconds, and only where something was, so a session has at most as many of these as answers.
const CELL_MS = 10_000;
// The most columns a chart has, each 4px and the gap after it across an agent's card, and how long one can stand for: the shortest that takes
// no more of them. So any session fills it, and a column is a length of time people say.
export const COLUMNS = 48;
const MIN = 60_000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR,
  STEPS = [
    ...[CELL_MS, 2 * CELL_MS, 3 * CELL_MS],
    ...[1, 2, 3, 5, 10, 15, 20, 30].map((n) => n * MIN),
    ...[1, 2, 3, 4, 6, 12].map((n) => n * HOUR),
  ];

const fresh = (now) => ({ v: VERSION, priced: PRICED, day: windowStart(1, now), sessions: {} });
const newSession = () => ({
  files: {},
  ids: [],
  all: 0,
  today: 0,
  helpers: 0,
  cells: {}, // By the cell's number since 1970: what was used in it, and the helpers' part.
  turns: 0,
  clock: 0,
  open: null,
  last: null,
});

// What was saved, or null where it says nothing now: none yet, another version's, or sums at other prices than today's.
function saved(file) {
  try {
    const state = JSON.parse(fs.readFileSync(file, "utf8"));
    return state?.v === VERSION && state.priced === PRICED ? state : null;
  } catch {
    return null;
  }
}
export function load(file, now) {
  const state = saved(file);
  if (!state) return fresh(now);
  const day = windowStart(1, now);
  if (state.day !== day) {
    state.day = day;
    for (const session of Object.values(state.sessions)) session.today = 0;
  }
  return state;
}
// Whole and then in place, so nobody reads half of it.
function save(file, state) {
  const next = `${file}.${process.pid}`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(next, JSON.stringify(state));
    replaceFile(next, file);
  } catch {
    fs.rmSync(next, { force: true }); // Windows refuses while another one has it open, and then this part is only read again.
  }
}

// Each whole line from byte `from`, and where the next one starts. The last one can have no end yet, whether it's all there or still being
// written, so it's handed over as `last` and read again the next time.
function linesFrom(file, from, each) {
  const fd = fs.openSync(file, "r");
  try {
    let at = from,
      size = CHUNK;
    for (;;) {
      const buffer = Buffer.allocUnsafe(size),
        read = fs.readSync(fd, buffer, 0, size, at),
        end = buffer.subarray(0, read).lastIndexOf(10);
      if (end < 0) {
        if (read < size) {
          if (read) each(buffer.toString("utf8", 0, read), true);
          return at;
        }
        size *= 2; // One line longer than all that was read.
        continue;
      }
      for (const line of buffer.toString("utf8", 0, end).split("\n")) each(line);
      at += end + 1;
      size = CHUNK;
    }
  } finally {
    fs.closeSync(fd);
  }
}

const STOPS = /\[Request interrupted by user|<local-command-stdout>/;
// A turn runs from what started it to the entry Claude Code writes as it ends, or to its last answer where it was stopped or still runs. How
// long that entry says it took is no use: it counts from the last words typed, so it has the hours before a turn that a message started.
// Entries can be written out of order, so the clock never goes back.
function clocked(session, type, at) {
  at = session.clock = Math.max(at, session.clock);
  if (type === "assistant") {
    session.open ??= at;
    session.last = at;
    return;
  }
  if (session.open !== null) session.turns += (type === "system" ? at : (session.last ?? session.open)) - session.open;
  session.open = type === "user" ? at : null; // Not for an interruption, or what a local command printed: nothing runs after those.
  session.last = null;
}

// A file by its place under its session, since two runs of a workflow can have helpers' files of one name.
const nameOf = ({ file, id }) => file.slice(file.lastIndexOf(id));

// `own` are the ids of this session's that were counted, and `seen` everyone's. A resumed or forked session's file repeats what came before
// it: that's in what the session used in all, and in today's only for the one that was read first, so the shares add up.
export function count(session, { file, id, main }, { day, own, seen }) {
  const name = nameOf({ file, id });
  session.files[name] = linesFrom(file, session.files[name] ?? 0, (line, last = false) => {
    const usage = line.includes('"usage":{'),
      timed =
        main &&
        !last &&
        (usage ||
          line.includes('"turn_duration"') ||
          (line.includes('"type":"user"') && !line.includes('"tool_result"') && !line.includes('"isMeta":true')));
    if (!usage && !timed) return;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      return;
    }
    const at = Date.parse(entry.timestamp ?? "");
    if (!at) return;
    if (timed && (entry.type === "user" || entry.type === "assistant" || entry.subtype === "turn_duration"))
      clocked(session, entry.type === "user" && STOPS.test(line) ? "stop" : entry.type, at);
    const message = entry.message;
    if (entry.type !== "assistant" || !message?.usage) return;
    const reply = (message.id ?? entry.requestId)?.slice(-ID_END);
    if (last && !reply) return;
    const isRepeated = Boolean(reply) && seen.has(reply);
    if (reply) {
      if (own.has(reply)) return;
      own.add(reply);
      seen.add(reply);
      session.ids.push(reply);
    }
    const tokens = tokensOf(message.usage),
      units = TYPES.some((type) => tokens[type]) ? costUnits(message.model, tokens, message.usage) : 0;
    if (units === null) {
      if (!(session.unpriced?.at >= at)) session.unpriced = { model: message.model, at };
      return;
    }
    session.all += units;
    if (at >= day && !isRepeated) session.today += units;
    if (!main) session.helpers += units;
    if (units) {
      const cell = (session.cells[Math.floor(at / CELL_MS)] ??= [0, 0]);
      cell[0] += units;
      if (!main) cell[1] += units;
      session.from = Math.min(session.from ?? at, at);
      session.until = Math.max(session.until ?? at, at);
    }
  });
}

// Reads what's new of today's sessions and of all of the ones in `open`, by session id.
export function catchUp(state, { projectsDir, open, now }) {
  const by = Map.groupBy(listTranscripts(projectsDir, 0), ({ id }) => id),
    newestOf = (files) => Math.max(...files.map(({ mtimeMs }) => mtimeMs)),
    everyone = () => new Set(Object.values(state.sessions).flatMap(({ ids }) => ids));
  let seen = everyone();
  for (const [id, files, newest] of [...by]
    .map(([id, files]) => [id, files, newestOf(files)])
    .sort((a, b) => a[2] - b[2])) {
    if (!open.has(id) && newest < now - FORGET_MS) delete state.sessions[id];
    const due = files.filter(({ mtimeMs }) => open.has(id) || mtimeMs >= state.day);
    if (!due.length) continue;
    let session = (state.sessions[id] ??= newSession());
    // One that got shorter was written anew.
    if (due.some((one) => one.size < (session.files[nameOf(one)] ?? 0))) {
      session = state.sessions[id] = newSession();
      seen = everyone();
    }
    const own = new Set(session.ids);
    for (const one of due) {
      if (one.size === (session.files[nameOf(one)] ?? 0)) continue;
      try {
        count(session, one, { day: state.day, own, seen });
      } catch {
        /* It went away, or can't be read just now: the next count goes on from the same place. */
      }
    }
  }
  for (const id of Object.keys(state.sessions)) if (!by.has(id)) delete state.sessions[id];
}

const dollars = (units) => Number((units / UNITS_PER_DOLLAR).toFixed(4));
// Steps start where a clock's do, by the time zone the session began in, so one of 15 minutes starts at 3:15pm and one of a day at midnight.
export function chartOf({ cells, from, until }) {
  if (from === undefined) return null;
  const zone = new Date(from).getTimezoneOffset() * MIN,
    startOf = (step) => Math.floor((from - zone) / step) * step + zone,
    fits = (step) => Math.floor((until - startOf(step)) / step) < COLUMNS,
    step = STEPS.find(fits) ?? DAY * daysFor(fits),
    start = startOf(step),
    columns = Array.from({ length: Math.floor((until - start) / step) + 1 }, () => [0, 0]);
  for (const [cell, [all, helpers]] of Object.entries(cells)) {
    const column = columns[Math.max(0, Math.floor((cell * CELL_MS - start) / step))];
    column[0] += all;
    column[1] += helpers;
  }
  return {
    from,
    until,
    start,
    step,
    cost: columns.map(([all]) => dollars(all)),
    helpers: columns.map(([, helpers]) => dollars(helpers)),
  };
}
function daysFor(fits) {
  let days = 1;
  while (!fits(days * DAY)) days++;
  return days;
}

// `asked` is [{ address, pid, id }], with no id for one that has no session here.
export function answer(state, asked, now) {
  const ids = new Set(asked.map(({ id }) => id)),
    unpriced = Object.values(state.sessions).find((one) => one.unpriced?.at >= state.day)?.unpriced.model;
  if (unpriced) return { at: now, unpriced };
  return {
    at: now,
    total: dollars(Object.values(state.sessions).reduce((sum, { today }) => sum + today, 0)),
    by: Object.fromEntries(
      asked.map(({ address, pid, id }) => {
        const one = state.sessions[id];
        return [
          address,
          one && !one.unpriced
            ? {
                pid,
                all: dollars(one.all),
                today: dollars(one.today),
                helpers: dollars(one.helpers),
                worked: one.turns + (one.open !== null ? (one.last ?? one.open) - one.open : 0),
                when: chartOf(one),
              }
            : null,
        ];
      }),
    ),
    others: Object.entries(state.sessions)
      .filter(([id, { today, unpriced }]) => today > 0 && (unpriced || !ids.has(id)))
      .map(([, { today }]) => dollars(today))
      .sort((a, b) => b - a),
  };
}

// Which session a terminal runs: Claude Code writes that down by process. The number its panel had can be of one that ended since.
async function sessionOf(words) {
  const [address, had] = words.split(":"),
    read = (pid) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(os.homedir(), ".claude", "sessions", `${pid}.json`), "utf8"))
          .sessionId;
      } catch {
        return undefined;
      }
    };
  if (had && read(had)) return { address, pid: Number(had), id: read(had) };
  try {
    const { stdout } = await promisify(execFile)("hc", ["get", address, "--json"], {
        windowsHide: true,
        timeout: 10_000,
      }),
      pid = JSON.parse(stdout).foreground?.pid;
    return { address, pid, id: read(pid) };
  } catch {
    return { address };
  }
}

// Only one counts at a time. Another window that asks meanwhile gets what's known, and null for all of it before the first count is done.
export function locked(file, now, work) {
  const lock = `${file}.lock`;
  try {
    if (now - fs.statSync(lock).mtimeMs > LOCK_MS) fs.rmSync(lock, { force: true });
  } catch {
    /* Nobody has it. */
  }
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.closeSync(fs.openSync(lock, "wx"));
  } catch {
    return false;
  }
  try {
    work();
  } finally {
    fs.rmSync(lock, { force: true });
  }
  return true;
}

export async function live(
  words,
  {
    file = FILE,
    projectsDir = path.join(os.homedir(), ".claude", "projects"),
    now = Date.now(),
    find = sessionOf,
  } = {},
) {
  const asked = await Promise.all(words.map(find)),
    open = new Set(asked.map(({ id }) => id).filter(Boolean));
  let state = null;
  const counted = locked(file, now, () => {
    state = load(file, now);
    catchUp(state, { projectsDir, open, now });
    save(file, state);
  });
  if (!counted) {
    state = saved(file);
    if (state?.day !== windowStart(1, now) || asked.some(({ id }) => id && !state.sessions[id])) return null;
  }
  return answer(state, asked, now);
}

export async function main(words) {
  try {
    os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    /* It only takes longer to get out of the way. */
  }
  console.log(JSON.stringify(await live(words)));
}
