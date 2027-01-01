// What's planned, in one list that HQ works from and you read: plugins/tc/skills/hq/schedule.mjs keeps it in ~/.local/state/hq/schedule.json, Today
// draws it (tc-docs/today-front.js). It reads nothing and calls nothing of Herdr's.
//
// It has two kinds of line, as anyone's calendar does. Work has a place in an order and no time of its own: what comes before what is worked out for
// the list on Today (plan-order.js), from how long such work took, and is never written down here.
// What has a time, `at`, is an appointment: a reminder, a check, a limit that resets.
//
// { name, says, part, waits, why, start, main, alone, ahead, started } is work, and { name, says, at, every, cron, own } an appointment. `waits` is { on, says }, where
// `on` is "you", "job" with its `job`, or "else". `why` says why it moved. `start` is what starts its session, and HQ starts one without it by hand, which
// has `main`, the checkout whose screens it works on, or "" for none. Nothing else on the screens of its repo runs beside one that's `alone`. One that's `ahead`
// leads the order and may start with every place taken. `own` is one only HQ has to know of, and `note` what only HQ sees of any line.

import { STARTS } from "./today-front.js";
import { minutesFrom } from "./day-hours.js";
import { clock, longDay } from "./format.js";

export const PARTS = ["today", "tonight", "later"],
  NAMES = { today: "Rest of today", tonight: "Tonight", later: "Later" },
  WAITS = ["you", "job", "else"];
const HOUR = 60,
  DAY_ENDS = (24 + STARTS) * HOUR, // In minutes from its midnight.
  EVENING = 18, // From when tonight's work leads and may start.
  KEPT = 40, // How many finished lines stay.
  SHOWN = 5, // Of one part in the text of Today, line by line,
  SOON = 3; // and of what's for later, since the page is about today.
// Workers at once, however free the computer looks, but for one that goes ahead: fewer while Tommy is at it, so his window stays quick. Eleven ran at 1:58am 12/31, one's tests took
// 11 GB, and HQ's own jobs were killed. And four, since in the week to 12/31 more at once put no more live (docs/decisions.md, the two lanes).
export const AT_ONCE = { here: 4, away: 7 };

export const EMPTY = { lines: [], done: [] };
const isText = (one) => typeof one === "string" && one.trim() !== "",
  isLine = (one) =>
    isText(one?.name) &&
    isText(one.says) &&
    (one.at === undefined ? PARTS.includes(one.part) : Number.isFinite(one.at)) &&
    (one.waits === undefined || WAITS.includes(one.waits?.on)) &&
    (one.waits?.on !== "job" || isText(one.waits.job)) &&
    (one.waits?.on !== "else" || isText(one.waits.says));
// The list in a file's text, or null for one that isn't whole: nothing is written over that, and nothing drawn from it.
export function scheduleIn(text) {
  try {
    const { lines, done = [] } = JSON.parse(text);
    return Array.isArray(lines) && lines.every(isLine) && Array.isArray(done) ? { lines, done } : null;
  } catch {
    return null;
  }
}

export const isTimed = ({ at }) => at !== undefined;
const isQueued = (line) => !isTimed(line) && !line.started;
export function isNight(now) {
  const hour = new Date(now).getHours();
  return hour >= EVENING || hour < STARTS;
}
// One that comes every day is at its next time, by the clock on the wall.
export function timeOf({ at, every }, now) {
  if (every !== "day" || at > now) return at;
  const then = new Date(at),
    next = new Date(now);
  next.setHours(then.getHours(), then.getMinutes(), 0, 0);
  if (next.getTime() <= now) next.setDate(next.getDate() + 1);
  return next.getTime();
}

// ---- changing it

export class NotThere extends Error {}
const at = (lines, name) => {
  const i = lines.findIndex((line) => line.name === name);
  if (i < 0) throw new NotThere(`there is no line named ${name}`);
  return i;
};
// Puts `line` before the one named `before`, first in its part, or last in it.
function put(lines, line, { before = "", first = false }) {
  if (before) {
    const i = at(lines, before);
    if (lines[i].part !== line.part) throw new NotThere(`${before} isn't in ${NAMES[line.part].toLowerCase()}`);
    return lines.toSpliced(i, 0, line);
  }
  const i = first ? lines.findIndex(({ part }) => part === line.part) : -1;
  return i < 0 ? [...lines, line] : lines.toSpliced(i, 0, line);
}
export function added({ lines, done }, line, where = {}) {
  if (lines.some(({ name }) => name === line.name)) throw new NotThere(`there already is a line named ${line.name}`);
  return { lines: put(lines, line, where), done };
}
// A field that is null goes. The line keeps its place unless `where` or another part gives it one.
export function changed({ lines, done }, name, fields, where = {}) {
  const i = at(lines, name),
    line = Object.fromEntries(Object.entries({ ...lines[i], ...fields }).filter(([, value]) => value !== null)),
    moves = where.before || where.first || line.part !== lines[i].part;
  return { lines: moves ? put(lines.toSpliced(i, 1), line, where) : lines.with(i, line), done };
}
export const begun = (its, name, now) => changed(its, name, { started: now, waits: null, why: null });
// Once an appointment only HQ has to know of is gone, what waits on its name is all that still says it was private.
function without(lines, name) {
  const i = at(lines, name),
    rest = lines.toSpliced(i, 1);
  if (!lines[i].own) return rest;
  return rest.map((line) => (line.waits?.job === name ? { ...line, waits: { ...line.waits, own: true } } : line));
}
export function finished({ lines, done }, name, now) {
  const { says } = lines[at(lines, name)];
  return { lines: without(lines, name), done: [...done, { name, says, at: now }].slice(-KEPT) };
}
export const dropped = ({ lines, done }, name) => ({ lines: without(lines, name), done });

// ---- what starts next

// Whether what a line waits for is over. A job is once no line and no live session has its name, so with no word of who's `live` it isn't.
const isFree = ({ waits }, lines, live) =>
  !waits ||
  (waits.on === "job" && live !== null && !live.has(waits.job) && !lines.some(({ name }) => name === waits.job));
// Whose screens a line's work changes: its repo's main checkout, null for none, or "any" where that isn't said. `main` is kept as the line is typed
// (schedule.mjs), so a worktree counts as its repo, and paths are compared as start-worker.sh does. One HQ starts by hand has it on the line itself.
const screenOf = ({ start, main }) => {
  const options = start?.options ?? [],
    repo = start ? (start.main ?? options[options.indexOf("--repo") + 1 || options.length]) : main;
  if (options.includes("--no-screen") || repo === "") return null;
  return repo?.replaceAll("\\", "/").replace(/\/$/, "").toLowerCase() ?? "any";
};
const isBeside = (a, b) =>
  (a.alone || b.alone) && a.screen && b.screen && (a.screen === b.screen || [a.screen, b.screen].includes("any"));
// `some` in the order they may start, by whether every place is taken.
export const inTurn = (some, isFull) =>
  some.filter(({ ahead }) => ahead || !isFull).toSorted((a, b) => Number(Boolean(b.ahead)) - Number(Boolean(a.ahead)));
// The first of `some` that may start beside those `going`, each with its `alone` and `screen`. One that runs alone keeps its turn: nothing after it takes
// its screen, or it would wait until there's no other work. With `isHands` it says which one of those HQ starts keeps the rest waiting.
export function firstOf(some, going) {
  const turns = [];
  for (const line of some) {
    const isHeld = [...going, ...turns].some((one) => isBeside(line, one));
    if (!isHeld && !line.hand) return { line, hand: null };
    if (line.alone) turns.push({ ...line, isReady: !isHeld });
  }
  return { line: null, hand: turns.find(({ hand, isReady }) => hand && isReady) ?? null };
}
// The line to start now, or null. `waiting` says whether one could start later with nobody changing the list, and `hand` names one that runs alone and
// that only HQ can start now, while the rest waits for it.
export function nextUp({ lines }, { night, live, isFull = false }) {
  const some = PARTS.slice(0, 2)
      .flatMap((part) => lines.filter((line) => line.part === part))
      .filter(isQueued),
    told = (line) => ({ ...line, hand: !line.start, screen: screenOf(line) }),
    isDue = ({ part }) => part === "today" || night,
    { line, hand } = firstOf(
      inTurn(some, isFull)
        // One whose name a session still has would be refused, and waits for that to end.
        .filter((one) => isDue(one) && !live?.has(one.name) && isFree(one, lines, live))
        .map(told),
      // A session can be up a moment before its line says it began, or without it ever saying so.
      lines.filter((one) => one.started || (some.includes(one) && isDue(one) && live?.has(one.name))).map(told),
    );
  return {
    line: line && lines.find(({ name }) => name === line.name),
    waiting: some.some(({ start, waits }) => start && (!waits || waits.on === "job")),
    hand: hand?.name ?? null,
  };
}

// ---- how it's told

// Words that are written as a line of their own, in the middle of one. Only a word that can't be a name loses its capital.
const midway = (says) =>
  says?.replace(/^(?:An?|The|Every\w*|All|Your|Each|This|That|One|Two|Some|Any|What|When)(?= )/, (word) =>
    word.toLowerCase(),
  );
// `isForHq` is for HQ's own list. Everywhere else an appointment only HQ has to know of keeps its words to itself.
export function waitSays({ waits }, lines, isForHq = false) {
  if (!waits) return "";
  if (waits.on === "you") return waits.says ? `Waits on you: ${waits.says}` : "Waits on you";
  if (waits.on === "else") return `Waits for ${midway(waits.says)}`;
  const its = lines.find(({ name }) => name === waits.job);
  if (!waits.says && its?.own && !isForHq) return "After something else";
  return waits.says || its ? `After ${waits.says ? midway(waits.says) : `“${its.says}”`}` : "";
}
// What a line has under it: what it waits for, and why it moved.
function underOf(line, lines) {
  const its = [waitSays(line, lines), line.why?.replace(/\.$/, "")].filter(Boolean);
  return its.length > 1 ? `${its.join(". ")}.` : (its[0] ?? "");
}
// What waits on you comes first, since only that can't go on without you.
const inOrder = (lines, part) =>
  lines
    .filter((line) => isQueued(line) && line.part === part)
    .toSorted((a, b) => Number(b.waits?.on === "you") - Number(a.waits?.on === "you"));
const timed = ({ lines }, now) =>
  lines
    .filter(isTimed)
    .map((line) => ({ ...line, at: timeOf(line, now) }))
    .toSorted((a, b) => a.at - b.at);

// What's for later: what waits on you, then what has a time past the day that starts at `midnight`, and then the rest in HQ's order. What comes every day
// is on each day's own chart.
const laterOf = (its, { now, midnight }) => {
  const some = inOrder(its.lines, "later"),
    isYours = ({ waits }) => waits?.on === "you",
    dated = timed(its, now).filter(
      ({ at, every, own }) => at > now && !every && !own && minutesFrom(midnight, at) >= DAY_ENDS,
    );
  return [...some.filter(isYours), ...dated, ...some.filter((line) => !isYours(line))];
};
// What the text of Today is told: { today, tonight, later }, each { lines, rest } with a line { id, says, under, yours } and `rest` what only has its words
// there. Or null with nothing planned.
export function comingOf(its, { now, midnight }) {
  const { lines } = its,
    told = (line) => {
      const under = isTimed(line) ? whenSays(line, now) : underOf(line, lines);
      return {
        id: line.name,
        says: line.says,
        ...(under && { under }),
        ...(line.waits?.on === "you" && { yours: true }),
      };
    },
    partOf = (some, least) => {
      const most = some.length === least + 1 ? some.length : least; // Saying that there's one more takes the line it would have.
      return { lines: some.slice(0, most).map(told), rest: some.slice(most).map(({ says }) => says) };
    },
    later = laterOf(its, { now, midnight }),
    [today, tonight] = ["today", "tonight"].map((part) => inOrder(lines, part));
  return today.length || tonight.length || later.length
    ? { today: partOf(today, SHOWN), tonight: partOf(tonight, SHOWN), later: partOf(later, SOON) }
    : null;
}
// The same for the list under its chart (plan-order.js), in HQ's order and with what has begun: { lines, afterwards, away, held, took }, each line { id, says, part, waits, under,
// why, kind, hand, alone, ahead, screen, started }, with `hand` for one that HQ starts itself. `afterwards` has what's for later and what has a date, each { id, says, at, under, why }, `held` while no new work starts, and `took` what such work took (`tookIn`).
const ON_CHART = 40; // More than a night's work.
export function workOf({ lines }, { took, away = false, held = false }) {
  const some = lines.filter((line) => !isTimed(line) && (line.started || line.part !== "later")),
    // What runs is always told, or what can't start beside it would seem free to.
    shown = some.toSorted((a, b) => Number(Boolean(b.started)) - Number(Boolean(a.started))).slice(0, ON_CHART),
    shownNot = some.filter((line) => !shown.includes(line)),
    isLeft = new Set(lines.filter((line) => !shown.includes(line)).map(({ name }) => name)),
    // Which repo it is stays out of the page.
    screens = [...new Set(lines.map(screenOf))].filter((one) => one && one !== "any");
  return {
    lines: shown.map((line) => {
      const { name, says, part, waits, why, start, alone, ahead, started } = line,
        under = started ? "" : waitSays(line, lines),
        screen = screenOf(line);
      return {
        id: name,
        says,
        part,
        ...(waits &&
          // A private one that's over is told to nobody, and nothing waits for it any more.
          (isLeft.has(waits.job) || !waits.own) && {
            waits: { on: waits.on, ...(isLeft.has(waits.job) ? { never: true } : { job: waits.job }) },
          }),
        ...(under && { under }),
        ...(why && { why }),
        ...(start ? { kind: kindOf(start.model, start.effort) } : { hand: true }),
        ...(alone && { alone }),
        ...(ahead && { ahead }),
        ...(screen && { screen: screen === "any" ? screen : screens.indexOf(screen) + 1 }),
        ...(started && { started }),
      };
    }),
    // The page itself leaves out what's over by then, or still to come on its own day.
    afterwards: [
      ...inOrder(lines, "later"),
      ...lines.filter((line) => isTimed(line) && !line.every && !line.own),
      ...shownNot,
    ].map((line) => {
      const under = isTimed(line) ? "" : waitSays(line, lines);
      return {
        id: line.name,
        says: line.says,
        ...(isTimed(line) && { at: line.at }),
        ...(line.waits?.on === "you" && { yours: true }),
        ...(under && { under }),
        ...(line.why && { why: line.why }),
      };
    }),
    took,
    ...(away && { away }),
    ...(held && { held }),
  };
}
// "opus high", of a model's whole name or the short one a line has.
export const kindOf = (model, effort) => `${/opus|sonnet|haiku|fable/.exec(model ?? "")?.[0] ?? "other"} ${effort}`;
// The appointments still ahead on the page's day, for its chart, which goes on to where that day ends.
export function aheadOf(its, { now, midnight }) {
  return timed(its, now)
    .filter(({ at, own }) => at > now && !own)
    .map(({ at, says, name }) => ({ at: minutesFrom(midnight, at), says, id: name }))
    .filter(({ at }) => at < DAY_ENDS);
}

// "5pm", "Tomorrow, 1:18am", or the day.
/** @param {{ at: number, every?: string }} line */
export function whenSays({ at, every }, now) {
  const time = clock(at).replace(":00", "");
  if (every === "day") return `Every day, ${time}`;
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? time : days === 1 ? `Tomorrow, ${time}` : `${longDay(at)}, ${time}`;
}
