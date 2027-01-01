// Notices that the window keeps standing still, and what it stood for, so HQ hears of it before you say it feels slow (2026-12-24: 405
// stalls over 50ms in 280 seconds, and nobody was told). A quick timer in the sidebar's foot comes as late as the window stood still, and
// every draw of ours and every job we do over and over says how long it took. It goes in the log of failed draws (error-log.js), which HQ is told of once a day.
// What it can't tell apart: a press, a job of ours that has no name here, Herdr laying out what we drew, and a stall of Herdr's own. They're
// all "not in what we time".

// It also says each minute which panels and rows drew and which jobs ran, how often and how long, so what draws with nobody there has a
// name (`herdr-draws.jsonl`, beside that log), and with it what was written to Herdr's shared state, since each write has every panel draw,
// and what the sidebar's lists drew for. What Herdr itself lays out, like each step of a fade, isn't in it. `stood` in that line has each
// time the window stood still for about 50ms or more, too short for the other log: when, how long, what of ours ran in it, what was written
// right before, and what had panels draw. That's kept for two hours, so each day's count of those over 100ms has a line of its own for the
// retro (`herdr-freezes.jsonl`): how many, how many over a second, the longest, and how many in each hour. Those over a second are in `long`
// there, each with what ran, what was written right before, and how full the processor and the memory were (`machineIs`), `read` seconds
// ago: a job of 2ms that took 3 seconds beside a full memory is the computer's doing and not that job's.

import { readTextFile, window, writeTextFile } from "herdr";
import { dayOf, errorFile, isKept, kindOf, noted, sumsOf } from "./error-log.js";

export const BEAT_MS = 25; // A stall starts somewhere in a beat, so it's measured short by this at most.
const STOOD_MS = 100 - BEAT_MS, // A shorter one is hardly felt.
  SHORT_MS = 60 - BEAT_MS, // From here it's in the minute's line.
  SHORTS = 60, // In one of those lines.
  ASLEEP_MS = 20_000, // The computer slept, or somebody held the window by its edge.
  WITHIN_MS = 10 * 60_000,
  MANY = 20, // In that time. On 12/24, before its causes were fixed, it was that many in two and a half minutes.
  STARTS_MS = 10_000, // Panels that load again after an install stand still for longer, which is no news.
  LONG_MS = 1000,
  LONGS = 40, // Of those a day, the longest. On 2026-12-30 there were two.
  TOLD_MS = 60_000, // A reading of the computer older than this says nothing of now.
  CUT_MS = 50, // What a draw had when Herdr cut it off, after which nothing of it runs.
  JOB_CUT_MS = 500, // And a job.
  TALLY_MS = 60_000,
  TALLIES = 120, // Two hours of them,
  TALLIES_LONG = 800_000; // as far as they fit in here, since Herdr reads no file over 1 MiB.

const all = (globalThis.tcStood ??= { at: 0, draws: null, job: null, drew: new Map(), stalls: [], startedAt: 0 });
// By panel, and the kind of row where it's a row: how often, and for how many ms. One that was cut off, or threw, says so.
all.tally ??= new Map();
all.shorts ??= [];
all.froze ??= new Map(); // By day, what the file doesn't have yet.
all.talliedAt ??= Date.now();
all.startedAt = Date.now(); // Each panel loads this file again as it starts.

// What was written to Herdr's shared state since the last beat, by name (one-read.js). Each write there has every panel draw, a moment later.
function written() {
  const { keys } = globalThis.tcWrote ?? {},
    now = [...(keys ?? [])];
  keys?.clear();
  return now;
}

const add = (to, panel, ms) => to.set(panel, (to.get(panel) ?? 0) + ms);
// A draw begins, and it's over. One that never says it's over was cut off.
export function draws(panel, row = "") {
  if (all.draws) {
    add(all.drew, all.draws, CUT_MS);
    tallied(all.draws, all.row, CUT_MS, true);
  }
  Object.assign(all, { draws: panel, row, parts: { done: [], open: [], after: null } });
}
// How full the computer is, as the sidebar's foot last read it: { busy, memory, at }, or null (usage-foot.js).
export const machineIs = (it) => void (all.machine = it);
const machineAt = (now) => {
  const { at, busy = null, memory = null } = all.machine ?? {},
    age = now - (at ?? 0);
  return age >= 0 && age < TOLD_MS ? { busy, memory, read: Math.round(age / 1000) } : { busy: null, memory: null };
};
// The parts of the draw under way, which its view keeps (motion.js): once Herdr has cut it off, nothing of it runs to say how far it got.
export const partsNow = () => all.parts;
// That in words, the longest part first, and how full the computer was. All but the reading is there only where a draw names its parts.
export function gotTo(parts, now = Date.now()) {
  const { done = [], open = [], after = null } = parts ?? {},
    { busy, memory } = parts ? machineAt(now) : {},
    at = open.at(-1) ?? (after && `what comes after ${after}`),
    took = done
      .toSorted((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([name, ms]) => `${name} ${ms}ms`);
  return [
    [at && `in ${at} when it was stopped`, took.length && `after ${took.join(", ")}`].filter(Boolean).join(", "),
    [busy != null && `processor ${busy}%`, memory != null && `memory ${memory}%`].filter(Boolean).join(", "),
  ]
    .filter(Boolean)
    .join("; ");
}
export function drew(panel, ms, row = "") {
  all.draws = all.parts = null;
  add(all.drew, panel, ms);
  tallied(panel, row, ms);
}
function tallied(panel, row, ms, cut = false) {
  const name = [panel, kindOf(row), cut && "cut"].filter(Boolean).join(" "),
    [n, sum] = all.tally.get(name) ?? [0, 0];
  all.tally.set(name, [n + 1, sum + ms]);
}
// Something that has panels draw, for the same minute's line. It takes no time of its own.
export const counts = (name) => {
  (all.why ??= new Set()).add(name);
  tallied(name, "", 0);
};
// Has a view draw for something no press and no news of a session's did, which that line then names.
export const asksFor = (why, cx) => {
  counts(`asked for by ${why}`);
  cx.notify();
};
export const drawsFile = () => errorFile().replace("herdr-errors", "herdr-draws");
// Reuse the sidebar's last measurement. A fresh allocation probe here could itself trigger a clearing.
function memoryAt(now) {
  const engine = globalThis.tcEngine,
    clearing = globalThis.tcClearing;
  if (!engine || !clearing) return;
  const age = (at) => (Number.isFinite(at) ? Math.max(0, Math.floor((now - at) / 1000)) : null);
  return {
    keptMB: clearing.left || null,
    secondsSinceClear: age(clearing.clearedAt),
    engineSeconds: age(engine.started),
    loads: engine.loads,
    pieces: globalThis.tcPieces?.made.size,
    urgent: Boolean(engine.urgent),
    failedClear: Boolean(clearing.over),
  };
}
export async function saveDraws(now = Date.now()) {
  if (now - all.talliedAt < TALLY_MS) return;
  const { tally, shorts } = all;
  Object.assign(all, { tally: new Map(), shorts: [], talliedAt: now });
  await saveFreezes(now);
  const memory = memoryAt(now);
  if (!tally.size && !memory) return;
  try {
    const path = drawsFile(),
      was = await readTextFile(path), // Null when there's none.
      lines = (was ?? "").split("\n").filter(Boolean),
      line = JSON.stringify({
        at: new Date(now).toISOString(),
        draws: Object.fromEntries(tally),
        stood: shorts,
        memory,
      }),
      kept = [...lines, line].slice(-TALLIES);
    let long = kept.reduce((sum, one) => sum + one.length + 1, 0);
    while (long > TALLIES_LONG && kept.length > 1) long -= kept.shift().length + 1;
    await writeTextFile(path, `${kept.join("\n")}\n`, was);
  } catch (e) {
    console.log(`What drew couldn't be saved: ${e?.message ?? e}`); // The next minute has its own.
  }
}
export const freezesFile = () => errorFile().replace("herdr-errors", "herdr-freezes");
function froze(ms, now, ran, before) {
  const day = dayOf(now),
    { busy, memory, read } = machineAt(now),
    one = {
      at: new Date(now).toISOString(),
      ms,
      ran: Object.fromEntries(ran),
      before: [...before],
      busy,
      memory,
      read,
    };
  addDay(all.froze, {
    ...{ day, since: one.at, count: 1, seconds: ms >= LONG_MS ? 1 : 0, longest: ms },
    hours: { [new Date(now).getHours()]: 1 },
    ...(ms >= LONG_MS && { long: [one] }),
  });
}
function addDay(to, one) {
  const was = to.get(one.day);
  if (!was) return to.set(one.day, one);
  const long = [...(was.long ?? []), ...(one.long ?? [])];
  to.set(one.day, {
    ...{ day: one.day, since: was.since < one.since ? was.since : one.since, count: was.count + one.count },
    ...{ seconds: was.seconds + one.seconds, longest: Math.max(was.longest, one.longest) },
    hours: sumsOf(was.hours, one.hours),
    ...(long.length && { long: long.toSorted((a, b) => b.ms - a.ms).slice(0, LONGS) }),
  });
}
// A line cut off halfway is left out, or no day after it would ever be saved.
const dayIn = (line) => {
  try {
    const one = JSON.parse(line);
    return one?.day ? [one] : [];
  } catch {
    return [];
  }
};
async function saveFreezes(now) {
  if (!all.froze.size) return;
  const mine = all.froze;
  all.froze = new Map();
  try {
    const path = freezesFile(),
      was = await readTextFile(path),
      lines = (was ?? "").split("\n").filter(Boolean),
      days = new Map(lines.flatMap(dayIn).map((one) => [one.day, one]));
    for (const one of mine.values()) addDay(days, one);
    const kept = [...days.values()].filter(({ day }) => isKept(day, now));
    await writeTextFile(path, `${kept.map((one) => JSON.stringify(one)).join("\n")}\n`, was);
  } catch (e) {
    for (const one of mine.values()) addDay(all.froze, one); // For the next minute.
    console.log(`The window's freezes couldn't be saved: ${e?.message ?? e}`);
  }
}
// Runs a part of a draw and gives what it gives, for the minute's line alone: the draw it's in counts for a stall already. The name says which draw,
// as "its rows, in tc-side lists", since what adds up all we do leaves out every part that says ", in ".
export function partOf(draw, name, work) {
  const from = Date.now(),
    { parts } = all;
  parts?.open.push(name);
  try {
    return work();
  } finally {
    const ms = Date.now() - from;
    parts?.open.pop();
    parts?.done.push([name, ms]);
    tallied(`${name}, in ${draw}`, "", ms);
  }
}

// The same for a draw too long to run part by part: each name it's told is what was done since the last one.
export function laps(draw) {
  let from = Date.now();
  return (name) => {
    const now = Date.now();
    tallied(`${name}, in ${draw}`, "", now - from);
    all.parts?.done.push([name, now - from]);
    if (all.parts) all.parts.after = name;
    from = now;
  };
}

// Runs a job that comes again and again, and gives what it gives. One within another counts as the outer one.
export function job(name, work) {
  const from = Date.now();
  if (all.job && from - all.job.from >= JOB_CUT_MS) wasCut();
  if (all.job) {
    const within = all.job.name;
    // A part of another counts as that one's for a stall, and only the minute's line has it by itself.
    try {
      return work();
    } finally {
      tallied(`${name}, in ${within}`, "", Date.now() - from);
    }
  }
  all.job = { name, from };
  all.parts = null; // Its own parts are none of the draw before it.
  try {
    return work();
  } finally {
    all.job = null;
    add(all.drew, name, Date.now() - from);
    tallied(name, "", Date.now() - from);
  }
}

function wasCut() {
  const ms = Math.min(JOB_CUT_MS, Date.now() - all.job.from);
  add(all.drew, all.job.name, ms);
  tallied(all.job.name, "", ms, true);
  all.job = null;
}

export function beat(now = Date.now()) {
  draws(null);
  if (all.job) wasCut(); // Or this wouldn't run yet.
  const late = now - all.at - BEAT_MS,
    first = !all.at,
    drawn = all.drew,
    before = all.wrote ?? [],
    asked = all.why ?? [];
  all.wrote = written();
  for (const key of all.wrote) counts(`wrote ${key}`);
  const wrote = new Set([...before, ...all.wrote]),
    why = new Set([...(all.whyBefore ?? []), ...asked]); // What asks for a draw can be a beat ahead of it.
  Object.assign(all, { at: now, drew: new Map(), whyBefore: asked, why: new Set() });
  if (!first && late >= SHORT_MS && late <= ASLEEP_MS && all.shorts.length < SHORTS)
    all.shorts.push([new Date(now).toISOString().slice(11, 23), late, Object.fromEntries(drawn), ...wrote, ...why]);
  if (first || late < STOOD_MS || late > ASLEEP_MS || now - all.startedAt < STARTS_MS || !window()?.visible) return;
  froze(late, now, drawn, why); // Which names each write too.
  all.stalls = all.stalls.filter(({ at }) => now - at < WITHIN_MS);
  all.stalls.push({ at: now, ms: late, drawn, wrote });
  if (all.stalls.length < MANY) return;
  noted(told(all.stalls));
  all.stalls = [];
}
function told(stalls) {
  const by = new Map(),
    keys = new Map();
  for (const { drawn, wrote } of stalls) {
    for (const [panel, ms] of drawn) add(by, panel, ms);
    for (const key of wrote ?? []) add(keys, key, 1);
  }
  const stood = stalls.reduce((sum, { ms }) => sum + ms, 0),
    ours = [...by.values()].reduce((sum, ms) => sum + ms, 0),
    // The sum above can hide that some were all ours and others not at all, and an install or a busy computer shows in when they came.
    others = stalls.filter(({ ms, drawn }) => [...drawn.values()].reduce((sum, took) => sum + took, 0) * 4 < ms),
    when = stalls.map(({ at, ms }) => `${new Date(at).toISOString().slice(11, 19)} ${ms}`),
    most = [...by].sort(([, a], [, b]) => b - a).slice(0, 3),
    alone = most[0]?.[1] * 2 >= stood ? most[0][0] : null,
    parts = [
      ...most.map(([panel, ms]) => `${panel} took ${ms}ms`),
      `${Math.max(0, stood - ours)}ms wasn't in what we time`,
    ],
    often = [...keys]
      .filter(([, n]) => n * 4 >= stalls.length) // Fewer come by chance.
      .sort(([, a], [, b]) => b - a)
      .slice(0, 3)
      .map(([key, n]) => `${key} ${n} times`);
  return {
    panel: alone ?? "window",
    says: `the window keeps standing still for over 100ms, ${alone ? "mostly for this" : ours * 2 >= stood ? "for several of ours" : "mostly not for ours"}`,
    trace: [
      `a rate of ${stalls.length} in ${Math.round((stalls.at(-1).at - stalls[0].at) / 1000)} seconds, the longest ${Math.max(...stalls.map(({ ms }) => ms))}ms and ${stood}ms in all: ${parts.join(", ")}${often.length ? `, written right before: ${often.join(", ")}` : ""}; ${others.length} of them, ${others.reduce((sum, { ms }) => sum + ms, 0)}ms, with next to none of ours; they came at ${when.join(", ")}`,
    ],
  };
}
