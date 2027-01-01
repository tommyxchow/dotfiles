// Herdr's list of terminals, read by one panel for all of them, so a change draws only what shows it.
// Herdr draws every panel that ever read that list each time anything in it changes, and with nine sessions at work something does once or
// twice a second: how full a context is, or what a session says it's doing. That was 60ms of drawing each time (2026-12-24).
//
// Which panel read it goes by which one is running, so the others can't ask without being drawn for it from then on. The row for Docs asks
// instead (`lend`), which is always there and draws in a millisecond: Herdr draws it at each change, it keeps what it read here, and it
// wakes the views whose last draw used just what's new. All our panels share one script engine, so what's kept is there for all of them.
// It's a frame behind Herdr's own list at most, or half a second while the sidebar is folded or the window can't be seen.
// With no such row, as in a window whose sidebar was never shown, or for a moment as panels load again, whoever asks first reads for all of
// them, so that only that one is drawn each time. When each asked for itself, the first install of this left them all like that until a restart.
//
// It reads what has the focus for them the same way, but for most of that they need nobody (focus.js).
//
// Only this file takes `terminals` or `focused` from "herdr" (lists.test.mjs). A view reads it in its draw. What it read in a timer or a press wakes
// nothing.

import { checking, focused as ownFocus, home, panes, spaces, terminals as whole } from "herdr";
import { keptOf, placeBy, toldBy } from "./focus.js";
import { hasHelp, onlyWaits, withActivity } from "./jobs.js";
import { scrolling, sliding } from "./quiet.js";
import { drewMeanwhile, stepped } from "./selecting.js";
import { counts } from "./stalls.js";

// The switch back: with this off each panel asks Herdr for the focus itself, and a step of a selection is news to all of them.
export const NO_SELECTION = true;

// `lender` is { list, focus, at, by, isRow, facts } of the row that keeps it now, or of whoever does in its place, and `ears` who to wake, held weakly, since Herdr never says that a panel is
// gone.
const all = (globalThis.tcLists ??= { lender: null, ears: new Set() });
const BEAT_MS = 500,
  LOST_MS = 5000, // A row that hasn't been heard of for this long, at two looks in a row, is gone.
  LATE_MS = 1500, // Three beats, after which a draw takes the second look sooner.
  AGAIN_MS = 100; // A row that was only held up has come by then, as its timer goes every PASS_MS.

const kept = () => all.lender?.list;
// What's selected in a terminal changes at each step of the pointer, and none of our panels shows it.
const own = () =>
  whole().map(({ selection, ...one }) => {
    // Git uses cwd for both the steps and the line counts. A moved session
    // can only point it at a local Herdr worktree, never an arbitrary path.
    const tree = one.labels?.["tc.tree"];
    if (tree && one.report?.app === "opencode" && !one.address.includes("/")) {
      const [id, folder] = tree.split(":");
      if (id === one.labels["tc.session"] && /^[\w-][\w.-]*\/[\w-][\w.-]*$/.test(folder))
        one.cwd = `${home().replaceAll("\\", "/")}/.herdr/worktrees/${folder}`;
    }
    return withActivity(NO_SELECTION ? one : { ...one, selection });
  });

// New objects at each call, as Herdr gives, so nobody changes another's.
export const terminals = () => listed();
function listed(used = null) {
  if (checking()) return own();
  askIn(used);
  return all.lender ? all.lender.list.map((one) => ({ ...one })) : own();
}
// Has the view under way read for all of them when nobody does. One that reads in the row's place is drawn by Herdr at each change, so it
// looks at each draw. When the row wasn't heard of for a while there's a second look (`follow`) before another takes its place: after
// the window stood still, or the computer slept, a panel often draws before the row, and it would be drawn at each change for good.
// Outside a draw nobody starts: panels ask as they start, in any order, and the row may be the last.
function askIn(used) {
  if (!used) return;
  const { lender } = all;
  const age = Date.now() - (lender?.at ?? 0);
  if (!lender || (!lender.isRow && age >= LOST_MS) || isInItsPlace(whose.get(used))) {
    look(used);
  } else if (lender.isRow && age >= LATE_MS) all.late = lender.at;
}
// Which view a draw is of. The file can't say: all the views of a mod share one copy of it, and any page of a doc is of the row's own.
const whose = new WeakMap();
function viewOf(motion) {
  let top = motion;
  while (top.own?.list?.motion) top = top.own.list.motion;
  return (top.itself ??= {});
}
export function drawOf(motion) {
  const used = new Set();
  whose.set(used, viewOf(motion));
  return used;
}
// Where you are, as Herdr's `focused()` but with no selection. `lists` gives the spaces and the panes, which a draw has already.
export function focusFor(used, lists = { spaces, panes }) {
  if (!NO_SELECTION || checking()) return ownFocus();
  askIn(used);
  const place = placeBy(lists.spaces(), lists.panes()),
    at = toldBy(place, all.lender?.focus);
  if (!at || !used) return at;
  // Only what the lists don't have is news from the row. For the rest Herdr has drawn whoever read them.
  for (const key of place ? TOLD : Object.keys(at)) {
    if (!(key in at)) continue;
    const value = at[key];
    Object.defineProperty(at, key, { enumerable: true, get: () => (used.add(FOCUS), value) });
  }
  return at;
}
const TOLD = ["terminal", "cwd", "shown", "agent", "isComing"];

// Herdr's own, for a panel that opens with the news it's about, before the row has looked, and is gone again at once (tc-notice). Any
// other would be drawn at each change from then on.
export const latest = own;
// For what reads the list as a panel starts: Herdr starts them all in one go and in any order, so the row may not be there yet. Then it's
// a moment later.
export const soon = (cx, work) => (kept() || checking() ? work(cx) : cx.timer.after(0, work));

// ---- what a draw used

const LIST = "terminals",
  FOCUS = "focus"; // Only what focus.js can't tell by itself: Herdr draws a panel by itself for the rest.
// What changes all the time and is on few panels: whoever draws one of these for a session is woken for it, and for that session only.
// Anything else in the list wakes everyone who used the list.
// The plan's limits come from every session at once, each time one of them moves by a percent or counts down a minute.
const OFTEN = [
  ["labels", "ctx"],
  ["labels", "ctxhigh"],
  ["labels", "ctxleft"],
  ["labels", "usage"],
  ["labels", "limits"],
  ["report", "msg"],
  ["status_ms"],
  ["records"], // Its background jobs.
];
// What of a session holds one of these. Worked out here, since each draw does this for every session.
const HOLDERS = [...new Set(OFTEN.filter((path) => path[1]).map(([first]) => first))];
// Of those jobs a panel shows only which are at work and the title of each (waiting.js), and not how far it says it is.
const atWork = (records) =>
  JSON.stringify(
    Object.entries(records ?? {}).flatMap(([id, one]) => (one?.state === "working" ? [[id, one.app, one.title]] : [])),
  );
// What many views ask of every session and is worked out from those: each is a yes or no that seldom changes, so whoever asks is woken as it
// does. Read from the jobs and the words themselves, each command an agent ran had all the sidebar's lists drawn (2026-12-25).
const FACTS = { waits: onlyWaits, helped: hasHelp };
const HEARD = Symbol("who hears of what's asked");
export function factOf(k, name) {
  const hears = k?.[HEARD];
  if (!hears) return FACTS[name](k); // A copy, or not one of a draw's.
  hears(name);
  return unheard(() => FACTS[name](k));
}
const nameOf = (path, address) => `${path.join(".")} ${address}`;
const isPlain = (it) => it !== null && typeof it === "object";

// For a look at what changes often that isn't for the draw itself: whether a row that draws in a view of its own has to. That view says what
// it uses, and the list around it was drawn again, whole, at each word an agent said.
let isUnheard = false;
export function unheard(read) {
  const was = isUnheard;
  isUnheard = true;
  try {
    return read();
  } finally {
    isUnheard = was;
  }
}
// Has reading what changes often in `one` noted in `used`. What's put in it must not hold `one` itself, or the whole session stays in memory
// until the engine clears, and each draw makes the list anew (docs/mods.md, "What a drawing costs").
function noting(one, used) {
  const { address } = one;
  // Unseen by whoever compares or copies it, so a copy has what it's worked out from noted in its place.
  Object.defineProperty(one, HEARD, { value: (fact) => void (isUnheard || used.add(nameOf([fact], address))) });
  for (const part of HOLDERS) if (isPlain(one[part])) one[part] = { ...one[part] };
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
        if (!isUnheard) used.add(nameOf(path, address));
        return value;
      },
    });
  }
}
// The list for a draw. `used` hears that it was read, and of what changes often once that's looked at.
export function terminalsFor(used) {
  const list = listed(used);
  if (used && !checking()) {
    used.add(LIST);
    for (const one of list) noting(one, used);
  }
  return list;
}

// ---- what changed

export function same(a, b) {
  if (a === b) return true;
  if (!isPlain(a) || !isPlain(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && same(a[key], b[key]));
}
// A terminal without what changes often, and that by its name.
function split(one) {
  const often = new Map(Object.entries(FACTS).map(([name, is]) => [nameOf([name], one.address), is(one)])),
    rest = { ...one };
  for (const path of OFTEN) {
    const [first, second] = path;
    if (!second) {
      often.set(nameOf(path, one.address), first === "records" ? atWork(rest[first]) : rest[first]);
      delete rest[first];
    } else if (isPlain(rest[first])) {
      often.set(nameOf(path, one.address), rest[first][second]);
      if (rest[first] === one[first]) rest[first] = { ...rest[first] };
      delete rest[first][second];
    }
  }
  return { rest, often };
}
// The list as one string, without what changes all the time, for work that waits until something else does.
export const steady = () => JSON.stringify(listed().map((one) => split(one).rest));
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
// One of these made in there at each change would hold itself, and with it both lists, until the engine clears (guide/installs.md).
function differ(a, b, lead, names) {
  for (const key of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]))
    if (!same(a?.[key], b?.[key]))
      if (!lead && ["labels", "report"].includes(key)) differ(a?.[key], b?.[key], `${key}.`, names);
      else names.add(lead + key);
}
// Which facts of the sessions those were, by name, for the minute's line (stalls.js): each has whoever shows the sessions draw. `labels.` says
// which label. Only the sessions something is new on are looked into, since this runs at each change.
export function namesOfNews(was, is) {
  const before = new Map(was.map((one) => [one.address, one])),
    names = new Set();
  if (is.length !== was.length || is.some(({ address }) => !before.has(address))) names.add("which there are");
  else if (is.some(({ address }, i) => address !== was[i].address)) names.add("their order");
  for (const one of is) {
    const old = before.get(one.address);
    if (old && !same(old, one)) differ(split(old).rest, split(one).rest, "", names);
  }
  return [...names].sort();
}
const meets = (used, news) => {
  for (const one of used) if (news.has(one)) return true;
  return false;
};

// ---- the row that keeps the list, and the views that are woken

const isInItsPlace = (view) => Boolean(view) && all.lender?.by === view && !all.lender.isRow;
export function lend(motion, cx) {
  if (checking()) return;
  motion.lends = true;
  const reads = () => look(null, motion);
  reads();
  cx.timer.every(BEAT_MS, reads);
  cx.timer.every(PASS_MS, () => {
    // The row isn't drawn while the sidebar is hidden, and after a sleep the beat can be the later of the two.
    if (hasMoved() || !within(all.lender?.at, BEAT_MS)) reads();
    pass();
  });
}
// Herdr refuses a redraw asked for in a draw, and what's woken here asks from a task of its own.
// What's new is told before it's kept, since Herdr can cut a draw off in here, and the next look then finds it again. `used` is that of the
// draw this is in, if it is in one.
function look(used, motion = null) {
  const was = kept(),
    list = own(),
    news = was ? changes(was, list) : new Set([LIST]);
  // One kept by an older version of this file, which told nobody of what it didn't know, as for a moment in each update.
  for (const fact of Object.keys(FACTS))
    if (was && !all.lender.facts?.includes(fact)) for (const { address } of list) news.add(nameOf([fact], address));
  const { focus, seen } = lookAtFocus(news);
  if (news.size) tellAll(news, used);
  if (was && news.has(LIST)) {
    counts(`the sessions' ${namesOfNews(was, list).join(", ")}`);
    all.saidAt = Date.now();
  }
  const by = motion ? viewOf(motion) : whose.get(used);
  all.lender = { list, focus, seen, at: Date.now(), by, isRow: Boolean(motion?.lends), facts: Object.keys(FACTS) };
}
const pick = (now) => JSON.stringify(now?.selection ?? null);
const plainly = (now) => JSON.stringify({ ...now, selection: null });
// `seen` of the lender is Herdr's last answer, as text.
const hasMoved = () => NO_SELECTION && plainly(ownFocus()) !== all.lender?.seen?.focus;
// The same for the focus, which is as Herdr says and seldom new.
function lookAtFocus(news) {
  if (!NO_SELECTION) return {};
  const now = ownFocus(),
    seen = { focus: plainly(now), picked: pick(now) },
    { focus: was, seen: before } = all.lender ?? {};
  if (seen.picked !== (before?.picked ?? "null")) stepped();
  if (seen.focus === before?.focus) return { focus: was, seen };
  const there = panes(),
    place = placeBy(spaces(), there),
    is = keptOf(now, there);
  if (!same(toldBy(place, was), toldBy(place, is))) news.add(FOCUS);
  return { focus: is, seen };
}
// Whether a session just changed. Herdr then has some panels draw by itself, and those never hear from here what they draw for.
export const justSaid = () => within(all.saidAt, SAID_MS);
// The same for a note that one panel leaves for others (`tellReaders` in tell.js): whoever's last draw read it is woken, by its key.
export const wakeReaders = (key) => tellAll(new Set([key]), null);
function tellAll(news, used) {
  for (const weak of all.ears) {
    const ear = weak.deref();
    if (ear) ear.hears(news, used);
    else all.ears.delete(weak);
  }
}

// Called after each draw of a view, whose `motion` has what it `used`. A row in a list (row-views.js) has no task of its own, since Herdr
// allows only so many: the view around it wakes it.
export function follow(motion, cx) {
  if (checking()) return;
  const { own: row } = motion;
  if (motion.lends) return void cx.timer?.after(0, () => look(null, motion)); // Herdr draws this one at each change.
  motion.took = motion.spent;
  motion.forNews = within(motion.newsAt, SOON_MS);
  motion.newsAt = null;
  drewNow(motion);
  if (all.late) {
    const { late } = all;
    all.late = null;
    cx.timer?.after(AGAIN_MS, () => void (all.lender?.at === late && look(null, motion)));
  }
  // In the row's place it looks as often as the row: when it's inside a panel, Herdr draws that panel at a change and not this.
  const view = viewOf(motion);
  if (!row && !motion.standsIn && isInItsPlace(view)) {
    motion.standsIn = true;
    cx.timer?.every?.(BEAT_MS, () => void (isInItsPlace(view) && look(null, motion)));
  }
  if (!row) {
    drewMeanwhile(motion.panel);
    if (motion.within?.size && !motion.pendingRows && cx.timer?.every) retryRows(motion, cx);
    return hearing(motion, cx);
  }
  let top = row.list?.motion;
  while (top?.own) top = top.own.list?.motion;
  if (!top) return;
  if (!motion.used.size) top.within?.delete(row);
  else (top.within ??= new Map()).set(row, motion.used);
}

// ---- one panel a frame

// Panels woken by the same news draw one after another: one alone takes about 45ms with what Herdr does for it, two in the same frame 63 and
// six 70 (2026-12-25), in which nothing you press or type shows. The one you're using draws by itself, and the rest after it. Small ones
// share a frame, going by their last draw, since each frame costs Herdr about 20ms. One that draws at every frame holds the others up for
// a while only, and so does a page that slides or that you scroll.
// They wait in a line that the row's timer goes through (`lend`), and none waits by itself: what runs when a view is woken is in the turn of
// the panel that woke it, so a sleep there ends with that one, and never comes back once it has closed.
export const APART_MS = 60;
const PASS_MS = 30,
  LONGEST_WAIT_MS = 400,
  LONGEST_SLIDE_MS = 1000,
  A_FRAME_MS = 12,
  SAID_MS = 150,
  SOON_MS = 250, // A draw later than this after news asked for it is of a panel that's back, or for something else.
  STOPPED_MS = 500; // With no pass for this long there's no row, or one from before this, and everyone draws at once.
const within = (from, ms) => {
  const since = Date.now() - (from ?? 0);
  return since >= 0 && since < ms;
};
// By what the draw used, which no other view has and which holds nothing in memory.
const drewNow = (motion) => Object.assign(all, { drewAt: Date.now(), drewBy: motion.used });
const takesTurn = (motion) => {
  all.takes = motion.took ?? Infinity;
  drewNow(motion);
};
const isMoving = () => sliding() || scrolling();
function lineUp(ear) {
  const line = (all.line ??= new Map());
  if (!within(all.passedAt, STOPPED_MS) || ear.isUnseen()) return ear.goes();
  if (!line.size && !isMoving() && !within(all.drewAt, APART_MS)) {
    takesTurn(ear.motion);
    return ear.goes();
  }
  if (!line.has(ear)) line.set(ear, Date.now());
}
function pass() {
  all.passedAt = Date.now();
  const { line } = all;
  if (!line?.size) return void (all.slidesFrom = null);
  if (isMoving() && within((all.slidesFrom ??= Date.now()), LONGEST_SLIDE_MS)) {
    for (const ear of line.keys()) line.set(ear, Date.now()); // From then on they wait as long as ever.
    return;
  }
  if (!isMoving()) all.slidesFrom = null; // One that goes on had its wait. Begun again after each pass, a long scroll kept news away for good.
  let isFirst = true;
  for (const [ear, from] of line) {
    // One that has drawn by now, as each does at a write up to Herdr 0.1.21, has it already.
    if (!ear.waits() || ear.isUnseen()) {
      line.delete(ear);
      ear.goes();
      continue;
    }
    if (isFirst) {
      const isLate = !within(from, LONGEST_WAIT_MS) && !within(all.wokeAt, APART_MS);
      if (within(all.drewAt, APART_MS) && all.drewBy !== ear.motion.used && !isLate) continue;
      takesTurn(ear.motion);
      all.wokeAt = Date.now();
      isFirst = false;
    } else {
      if (!(all.takes + (ear.motion.took ?? Infinity) <= A_FRAME_MS)) continue;
      all.takes += ear.motion.took;
    }
    line.delete(ear);
    ear.goes();
  }
}
// The same for a view that looks for news on a timer of its own: whether it may draw at this look, or at a later one.
export function hasRoom(motion) {
  motion.waitsSince ??= Date.now();
  if (within(all.drewAt, APART_MS) && all.drewBy !== motion.used && within(motion.waitsSince, LONGEST_WAIT_MS))
    return false;
  motion.waitsSince = null;
  motion.newsAt = Date.now();
  takesTurn(motion);
  return true;
}
// A task woken by another panel still runs in that panel's turn. Herdr accepts notify() there but rejects
// notify(entity) for a row in this panel. Only a list with listening rows needs a timer in its own turn.
function retryRows(motion, cx) {
  const pending = (motion.pendingRows = new Map()),
    failed = new Map();
  cx.timer.every(PASS_MS, (cx) => {
    if (!pending.size) return;
    const waiting = failed.size;
    for (const [row, used] of pending) {
      pending.delete(row);
      if (row.gone) motion.within.delete(row);
      else if (motion.within.get(row) === used) {
        try {
          cx.notify(row.entity);
        } catch {
          failed.set(row, used);
        }
      }
    }
    // Even our own turn failed. Give the list one draw for all those still waiting after a second.
    if (!waiting && failed.size)
      cx.timer.after(1000, (cx) => {
        let redraw = false;
        for (const [row, used] of failed) {
          if (row.gone || motion.within.get(row) !== used) continue;
          row.look = null; // RowViews would otherwise keep what it last showed.
          redraw = true;
        }
        failed.clear();
        if (redraw) cx.notify();
      });
  });
}
function hearing(motion, cx) {
  if (motion.ear || !cx?.spawn || !cx.timer?.every || !(motion.used.size || motion.within?.size)) return;
  let wake = null,
    lateAt = null,
    asked = null; // What the last draw had used as the next one was asked for.
  const heard = new Map(), // With what the last draw then had used: a later draw had the news already.
    drawing = new Set(), // What's heard in this view's own draw, which has it already. Its rows may not.
    // Those the last draw didn't have. One that Herdr cut off had none of them.
    late = () => [...heard].filter(([, used]) => used === motion.used || motion.whole === false).map(([one]) => one),
    rows = () => [...(motion.within?.values() ?? [])],
    ear = {
      motion,
      goes: () => wake?.(),
      // Asked to draw and never did, as in a tab behind another or once it's closed. It's asked again, for when it's back, and holds nobody up.
      isUnseen: () => asked === motion.used,
      waits: () => {
        const news = new Set([...heard.keys(), ...drawing]);
        return meets(motion.used, new Set(late())) || rows().some((used) => meets(used, news));
      },
      hears(news, used) {
        if (!meets(motion.used, news) && !rows().some((used) => meets(used, news))) return;
        for (const one of news)
          if (used && used === motion.used) drawing.add(one);
          else heard.set(one, motion.used);
        // Where you are is what you just pressed, so it never waits in line.
        if (news.has(FOCUS) && motion.used.has(FOCUS)) ear.goes();
        else lineUp(ear);
      },
    };
  motion.ear = ear; // It lives as long as its view does.
  all.ears.add(new WeakRef(ear));
  // Once the draw is over. What's heard until then waits in `heard`.
  cx.timer.after(0, (cx) => cx.spawn(listens));
  async function listens(cx) {
    for (;;) {
      if (!heard.size && !drawing.size) await new Promise((go) => (wake = go));
      const news = new Set([...heard.keys(), ...drawing]),
        asks = meets(motion.used, new Set(late())),
        whole = asks || meets(motion.used, drawing);
      heard.clear();
      drawing.clear();
      if (asks) {
        const facts = [...news].filter((name) => motion.used.has(name)).map((name) => name.split(" ")[0]),
          whose = facts.every((name) => name.startsWith("tc.")) ? "" : "the sessions' ";
        counts(`woken by ${whose}${[...new Set(facts)].sort().join(", ")}: ${motion.panel ?? "a panel"}`);
        motion.byLists = whose ? "a session" : "a note";
        // A press can have written a note, and what it changes moves together.
        motion.newsAt = whose ? Date.now() : null;
        asked = motion.used;
        cx.notify();
      }
      let beforeTimer = false;
      for (const [row, used] of [...(motion.within ?? [])]) {
        if (row.gone) motion.within.delete(row);
        else if (meets(whole ? [...used].filter((one) => one !== LIST) : used, news))
          // The list draws those that look different.
          try {
            cx.notify(row.entity);
            motion.pendingRows?.delete(row);
          } catch {
            if (motion.pendingRows) motion.pendingRows.set(row, used);
            else {
              row.look = null;
              beforeTimer = true;
            }
          }
      }
      if (beforeTimer && !asks) cx.notify(); // The first row appeared since its list drew. That draw starts the timer.
    }
  }
  // Without the row this one reads for all of them, which has Herdr draw it from then on.
  cx.timer.every(LOST_MS / 2, (cx) => {
    const { lender } = all;
    if (!within(all.passedAt, STOPPED_MS)) {
      const left = [...(all.line?.keys() ?? [])];
      all.line?.clear();
      for (const ear of left) ear.goes();
    }
    if (isInItsPlace(viewOf(motion))) return look(null, motion); // One that took its place out of sight, until its next draw.
    if (!lender) return;
    const late = Date.now() - lender.at >= LOST_MS;
    if (!late || lateAt !== lender.at) {
      lateAt = late ? lender.at : null;
      return;
    }
    look(null, motion);
  });
}
