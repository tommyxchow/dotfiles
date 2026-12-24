// Herdr's list of terminals, read by one panel for all of them, so a change draws only what shows it.
// Herdr draws every panel that ever read that list each time anything in it changes, and with nine sessions at work something does once or
// twice a second: how full a context is, or what a session says it's doing. That was 60ms of drawing each time (2026-12-24).
//
// Which panel read it goes by which one is running, so the others can't ask without being drawn for it from then on. The row for Docs asks
// instead (`lend`), which is always there and draws in a millisecond: Herdr draws it at each change, it keeps what it read here, and it
// wakes the views whose last draw used just what's new. All our panels share one script engine, so what's kept is there for all of them.
// It's a frame behind Herdr's own list at most, or half a second while the sidebar is folded or the window can't be seen.
// With no such row, as in a window whose sidebar was never shown, each panel reads for itself and is drawn as Herdr does it.
//
// Only this file takes `terminals` from "herdr" (lists.test.mjs). A view reads it in its draw. What it read in a timer or a press wakes
// nothing.

import { checking, terminals as own } from "herdr";

// `lender` is { list, at, lost } of the row that keeps it now, and `ears` who to wake, held weakly, since Herdr never says that a panel is
// gone.
const all = (globalThis.tcLists ??= { lender: null, ears: new Set() });
const BEAT_MS = 500,
  LOST_MS = 5000; // A row that hasn't been heard of for this long, at two looks in a row, is gone.

const kept = () => (all.lender && !all.lender.lost ? all.lender.list : null);
// New objects at each call, as Herdr gives, so nobody changes another's.
export const terminals = () => kept()?.map((one) => ({ ...one })) ?? own();

// Herdr's own, for a panel that opens with the news it's about, before the row has looked, and is gone again at once (tc-notice). Any
// other would be drawn at each change from then on.
export const latest = own;
// For what reads the list as a panel starts: Herdr starts them all in one go and in any order, so the row may not be there yet. Then it's
// a moment later.
export const soon = (cx, work) => (kept() || checking() ? work(cx) : cx.timer.after(0, work));

// ---- what a draw used

const LIST = "terminals";
// What changes all the time and is on few panels: whoever draws one of these for a session is woken for it, and for that session only.
// Anything else in the list wakes everyone who used the list.
const OFTEN = [["labels", "ctx"], ["labels", "ctxhigh"], ["report", "msg"], ["status_ms"]];
const nameOf = (path, address) => `${path.join(".")} ${address}`;
const isPlain = (it) => it !== null && typeof it === "object";

// Has reading what changes often in `one` noted in `used`.
function noting(one, used) {
  for (const part of new Set(OFTEN.filter((path) => path[1]).map(([first]) => first)))
    if (isPlain(one[part])) one[part] = { ...one[part] };
  for (const path of OFTEN) {
    const last = path.at(-1),
      at = path[1] ? one[path[0]] : one;
    if (!isPlain(at)) continue;
    const there = last in at,
      value = at[last];
    Object.defineProperty(at, last, {
      configurable: true,
      enumerable: there, // One that isn't there yet is asked for as well, and may come.
      get() {
        used.add(nameOf(path, one.address));
        return value;
      },
    });
  }
}
// The list for a draw. `used` hears that it was read, and of what changes often once that's looked at.
export function terminalsFor(used) {
  const list = terminals();
  if (used && !checking()) {
    used.add(LIST);
    for (const one of list) noting(one, used);
  }
  return list;
}

// ---- what changed

function same(a, b) {
  if (a === b) return true;
  if (!isPlain(a) || !isPlain(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && same(a[key], b[key]));
}
// A terminal without what changes often, and that by its name.
function split(one) {
  const often = new Map(),
    rest = { ...one };
  for (const path of OFTEN) {
    const [first, second] = path;
    if (!second) {
      often.set(nameOf(path, one.address), rest[first]);
      delete rest[first];
    } else if (isPlain(rest[first])) {
      often.set(nameOf(path, one.address), rest[first][second]);
      if (rest[first] === one[first]) rest[first] = { ...rest[first] };
      delete rest[first][second];
    }
  }
  return { rest, often };
}
export function changes(was, is) {
  const [old, now] = [was, is].map((list) => list.map(split)),
    often = (list) => new Map(list.flatMap((one) => [...one.often])),
    [before, after] = [often(old), often(now)],
    rest = (list) => list.map((one) => one.rest);
  const news = new Set(same(rest(old), rest(now)) ? [] : [LIST]);
  for (const name of new Set([...before.keys(), ...after.keys()]))
    if (before.get(name) !== after.get(name)) news.add(name);
  return news;
}
const meets = (used, news) => {
  for (const one of used) if (news.has(one)) return true;
  return false;
};

// ---- the row that keeps the list, and the views that are woken

let mine = null; // What this copy of the file keeps, if it's that row's.
export function lend(motion, cx) {
  if (checking()) return;
  motion.lends = true;
  mine = { list: null, at: 0, lost: false };
  look();
  cx.timer.every(BEAT_MS, look);
}
// Herdr refuses a redraw asked for in a draw, and what's woken here asks from a task of its own.
function look() {
  const was = kept();
  mine.list = own();
  mine.at = Date.now();
  mine.lost = false;
  all.lender = mine;
  const news = was ? changes(was, mine.list) : new Set([LIST]);
  if (news.size) tellAll(news);
}
function tellAll(news) {
  for (const weak of all.ears) {
    const ear = weak.deref();
    if (ear) ear.hears(news);
    else all.ears.delete(weak);
  }
}

// Called after each draw of a view, whose `motion` has what it `used`. A row in a list (row-views.js) has no task of its own, since Herdr
// allows only so many: the view around it wakes it.
export function follow(motion, cx) {
  if (checking()) return;
  const { own: row } = motion;
  if (motion.lends) return void cx.timer?.after(0, look); // Herdr draws this one at each change.
  if (!row) return hearing(motion, cx);
  let top = row.list?.motion;
  while (top?.own) top = top.own.list?.motion;
  if (!top) return;
  if (!motion.used.size) top.within?.delete(row);
  else (top.within ??= new Map()).set(row, motion.used);
}
function hearing(motion, cx) {
  if (motion.ear || !cx?.spawn || !cx.timer?.every || !(motion.used.size || motion.within?.size)) return;
  let wake = null,
    lateAt = null;
  const heard = new Set(),
    ear = {
      hears(news) {
        if (!meets(motion.used, news) && ![...(motion.within?.values() ?? [])].some((used) => meets(used, news)))
          return;
        for (const one of news) heard.add(one);
        wake?.();
      },
    };
  motion.ear = ear; // It lives as long as its view does.
  all.ears.add(new WeakRef(ear));
  // Once the draw is over. What's heard until then waits in `heard`.
  cx.timer.after(0, (cx) => cx.spawn(listens));
  async function listens(cx) {
    for (;;) {
      if (!heard.size) await new Promise((go) => (wake = go));
      const news = new Set(heard);
      heard.clear();
      const whole = meets(motion.used, news);
      if (whole) {
        motion.byLists = true;
        cx.notify();
      }
      for (const [row, used] of [...(motion.within ?? [])]) {
        if (row.gone) motion.within.delete(row);
        else if (meets(whole ? [...used].filter((one) => one !== LIST) : used, news)) cx.notify(row.entity); // The list draws those that look different.
      }
    }
  }
  // Without the row this view reads for itself, which has Herdr draw it from then on.
  cx.timer.every(LOST_MS / 2, (cx) => {
    const { lender } = all;
    if (!lender || lender.lost) return;
    const late = Date.now() - lender.at >= LOST_MS;
    if (!late || lateAt !== lender.at) {
      lateAt = late ? lender.at : null;
      return;
    }
    lender.lost = true;
    tellAll(new Set([LIST]));
  });
}
