// Your requests: what you asked for, with where each stands and what came of it, so nothing you asked is lost track of. HQ or the session
// you asked keeps it, with one command for each change (`activity ask`, bin/activity.mjs). With none kept the section isn't there.
// What waits for you leads it, but for what a card at the top of Home asks already (`requests` in home-page.js). Then comes what
// finished while you were away, what's still open, and what's over. Every row does the same when it's pressed: it unfolds, with what you said and when, all that came of it, and a button for each place it can take you (asked-one.js).
// The same requests as a board are in asked-board.js.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings, window } from "herdr";
import { figures } from "./shared/figures.js";
import { entryMenu } from "./shared/activity-view.js";
import { STANDS, standsMark } from "./shared/asked-now.js";
import { hung, textButton } from "./shared/buttons.js";
import { capital, isHq } from "./shared/decision.js";
import { openActivity } from "./shared/open-page.js";
import { dayOf as dateOf, waitsFor, newestOnTop, unanswered } from "./shared/activity.js";
import { after } from "./shared/asked-settled.js";
import { clock, day, daysAgo } from "./shared/format.js";
import { called } from "./shared/session-name.js";
import { drawnPx, textPx, wordLines } from "./shared/lines.js";
import { named, namedPx } from "./shared/session-line.js";
import { LEAD_TALL, ROW, TEXT, lookOf, textStyle, FADE, distance } from "./shared/look.js";
import { foldArrow, putOut, shy, windowTall } from "./shared/motion.js";
import { AFTER_MS, undoEnds } from "./shared/undo-time.js";
import { headColor, stateMark } from "./shared/work-states.js";
import { inOnly, inRepo, placeOf } from "./shared/projects.js";
import { rowsIn } from "./shared/row-views.js";
import { answerOf, foldedSmall, isSmall, smallSays } from "./shared/small.js";
import { asksFor } from "./shared/stalls.js";
import { staysShut } from "./shared/stays-shut.js";
import { tipOn } from "./shared/tip.js";
import {
  BUTTONS_GAP,
  GROUPS,
  NEWS,
  LINE,
  MEDIUM,
  WHOLE,
  isWritten,
  knownIn,
  atWorkIn,
  fromDay,
  groupOf,
  needsName,
  oneOf,
  placeIn,
  sinceOf,
  standsNow,
  waitingFor,
  timesOf,
} from "./asked-one.js";
import { NEW, pressable, reaching, section, unreadDot } from "./home-parts.js";
import { cornerDot } from "./shared/news-dot.js";
import { landedOf } from "./asked-landed.js";
import { TIMELINE, askedHeading, earlierRequests } from "./home-board.js";
import { datesPx } from "./activity-dates.js";
import { dayHead, dayInSight, timelineOf, dayAtTop } from "./asked-timeline.js";
import { ASK_MARK as MARK, ASK_WORDS as WORDS, LEAD, REACH, whenPx } from "./home-style.js";

// A look lasts while Home is on screen in the window you're using, and going to a session and back within this is still
// the same one. So what's new stays marked until you've been away.
const OVER = new Set(["live", "done", "answered"]),
  AWAY_MS = 10 * 60_000,
  SAVE_MS = 10_000,
  LOOKED = "home.looked",
  LATE_MS = 3000,
  GOES_MS = 200; // Its heading has folded away by then.
const seenAs = ({ id, at }) => `${id} ${at}`; // With the next change of it, it's news again.
export class LastLook {
  constructor() {
    this.it = null; // As it's saved: { since, at, seen }, `seen` being what "Mark all as seen" took (`seenAs`).
    this.read();
    this.opened = new Set();
    this.marked = null; // "Mark all as seen" while it can be taken back: { at, rest, leaves, timed, its }, `its` being which (`seenAs`).
  }
  // Another Home that's open writes it too.
  read() {
    try {
      this.it = JSON.parse(localStorage.getItem(LOOKED));
    } catch {} // It goes on with what it has.
  }
  // What's from before this look is seen without being named.
  save() {
    const { since, seen } = this.it;
    if (seen) this.it.seen = seen.filter((one) => Number(one.split(" ").at(-1)) > since);
    localStorage.setItem(LOOKED, JSON.stringify(this.it));
  }
  // The ones on show are seen, and no other: one of another project, or that the log only has a moment later, is still new. They're in their place
  // with an Undo first, for as long as any press has one, and a restart ends that.
  markAll(asks, now = Date.now()) {
    this.read();
    const its = new Set(asks.map(seenAs));
    this.marked = { at: now, rest: null, leaves: false, timed: false, its };
    this.it = { ...this.it, seen: [...(this.it?.seen ?? []), ...its] };
    this.save();
  }
  unmark() {
    if (!this.marked || this.marked.leaves) return false;
    const { its } = this.marked;
    this.marked = null;
    this.read();
    this.it = { ...this.it, seen: (this.it?.seen ?? []).filter((one) => !its.has(one)) };
    this.save();
    return true;
  }
  rests(isOn) {
    if (this.marked) this.marked.rest = { isOn, left: Date.now() };
  }
  // From the draw it's in, whose timers and folds these are. The pointer can leave its Undo any time, so it's looked at again till it's over.
  look(cx, motion) {
    const { marked } = this;
    if (!marked || marked.timed) return;
    marked.timed = true;
    const goes = (cx) => {
      const left = undoEnds(marked, marked.rest) - Date.now();
      if (this.marked !== marked) return;
      if (left > 0) return void after(cx, Math.min(left, AFTER_MS), goes);
      // Its heading folds away first, and by then they're under Finished.
      marked.leaves = true;
      motion.fold(`asked-group-${NEWS}-gone`, false, cx);
      after(cx, GOES_MS, (cx) => {
        if (this.marked !== marked) return;
        this.isSeen();
        asksFor("Home's new requests, marked as seen", cx);
      });
    };
    after(cx, AFTER_MS, goes);
  }
  isSeen() {
    this.marked = null;
  }
  // Once a second while Home is the page.
  tick(now = Date.now()) {
    if (this.marked && now >= undoEnds(this.marked, this.marked.rest) + LATE_MS) this.isSeen(); // Its timer went with the page.
    if (!window()?.visible || !window()?.active) return;
    this.read();
    // Never looked before, so nothing is news yet. A look later than now is from before the clock went back.
    if (!(this.it?.at <= now)) this.it = { ...this.it, since: Math.min(this.it?.since || now, now), at: now };
    else if (now - this.it.at > AWAY_MS) {
      this.it = { ...this.it, since: this.it.at, at: now };
      this.opened.clear();
    } else if (now - this.it.at < SAVE_MS) return;
    else this.it = { ...this.it, at: now };
    this.save();
  }
  // One that was only added isn't news, since you just asked it, unless it was over by then, as when HQ answers in chat and notes both at once.
  // Neither is new wording for one nobody has started, or what you did to one yourself (`before`). One you open keeps its place and loses its
  // dot, so no row moves under your hand.
  isNews(ask) {
    return (
      Number.isFinite(this.it?.since) &&
      ask.at > this.it.since &&
      (ask.at > ask.asked || OVER.has(ask.stands)) &&
      ask.stands !== "next" &&
      !ask.before &&
      (this.marked?.its.has(seenAs(ask)) || !this.it.seen?.includes(seenAs(ask)))
    );
  }
  isNew(ask) {
    return this.isNews(ask) && !this.marked?.its.has(seenAs(ask)) && !this.opened.has(seenAs(ask));
  }
  // Yesterday's news stays until it's read, or until Mark all as seen can no longer be undone.
  keeps(ask) {
    return this.marked?.its.has(seenAs(ask)) || this.isNew(ask);
  }
  open(ask) {
    this.opened.add(seenAs(ask));
  }
}

// The mark of how one stands, in a column of its own. While its ring turns over the list its place is empty (home-rings.js).
const standIn = (t, state, isOver) =>
  h_flex()
    .w(MARK)
    .h(LINE)
    .flex_none()
    .items_center()
    .justify_center()
    .children(isOver ? [] : [state === NEWS ? unreadDot(t, "asked-group") : stateMark(t, state, true)]);

// Your requests under where they stand, by GROUPS (asked-one.js): { ...group, many, open, side, had, first, shown, next, left, news }. `open` is how many of them you
// didn't settle just now, `side` how many of those its heading says apart at its end, `had` what closing it by hand notes, `first`
// how many it shows by itself, `next` how many more a press adds, a few at a time, since a list of hundreds takes too long to draw while the pointer moves over it, and
// `news` whether one that isn't shown is new and unread.
// A group starts open when it needs you, holds something you haven't seen, or is at work now, and then with no more than that. Otherwise it's closed to its name and count.
// A day's small things are one of its rows, { small }, by `isQuiet`.
// `hand` is what you opened or closed yourself (`ByHand`), and `firsts` how many each group that starts open shows.
const ENDED = "finished",
  STEP = 20;
// Finished and answered while you were away. Those are over too, and with the others that are once you've been away again. What nobody asked for is never
// news here: it's there to be found.
const isNews = (ask, looked) => !ask.ship && looked.isNews(ask);

// What you opened and closed yourself, by group. An open one is { open, more, all, at }, `more` how many past its first few, `all` for one opened
// to its end, which stays so when another joins it. A closed one is { open, had }, what was in it by then (`keyIn`), or nothing at all where it
// starts closed. It holds through a reload, until something new lands in the group: one you closed opens then, and one you opened is as it
// starts again once you've been away. `shuts` has those folding away, drawn as they were till they're gone.
const HAND = "home.groups",
  // What a group was before it went into another, whose rows may be more than it had to its end. What closed one had isn't all the other has.
  WAS = { today: ENDED, answers: ENDED, earlier: ENDED, waits: "next", later: "next" },
  asNow = ([id, it]) =>
    it.open ? [[WAS[id] ?? id, WAS[id] ? { open: true, more: STEP, at: it.at } : it]] : WAS[id] ? [] : [[id, it]],
  isKept = (it, now) =>
    it?.open === true ? Number.isFinite(it.at) && it.at <= now : it?.open === false && Array.isArray(it.had);
export class ByHand {
  constructor() {
    this.shuts = new Map();
    try {
      const now = Date.now();
      this.it = new Map(
        (JSON.parse(localStorage.getItem(HAND)) ?? []).filter(([, it]) => isKept(it, now)).flatMap(asNow),
      );
    } catch {
      this.it = new Map();
    }
  }
  get = (id) => this.it.get(id);
  // Whether one shows more than it starts with, whose rows get views of their own.
  get isLong() {
    return [...this.it].some(([id, { open, more, all }]) => open && (more || all) && !this.shuts.has(id));
  }
  keep() {
    const all = [...new Map([...this.it, ...this.shuts])].filter(([, it]) => it);
    localStorage.setItem(HAND, JSON.stringify(all));
  }
  open(id, { more = 0, all = false } = {}) {
    this.shuts.delete(id);
    this.it.set(id, { open: true, more, all, at: Date.now() });
    this.keep();
  }
  // Pressed again on its way shut, it's as it was.
  stays(id) {
    this.shuts.delete(id);
    this.keep();
  }
  // `had` is null for one that starts closed.
  close(id, had) {
    this.shuts.set(id, had && { open: false, had });
    this.keep();
  }
  closed(id) {
    const it = this.shuts.get(id);
    if (it) this.it.set(id, it);
    else this.it.delete(id);
    this.shuts.delete(id);
  }
  drop(id) {
    this.it.delete(id);
    this.keep();
  }
}
// When each came to be in its group, so one that left and came back isn't the same.
const cameTo = (ask, looked) => (isNews(ask, looked) && OVER.has(ask.stands) ? ask.at : ask.went),
  keyIn = (ask, looked) => `${ask.number} ${cameTo(ask, looked)}`;
// A look is saved now and then, so the last one can be from a moment before the press.
const isOver = ({ open, at, had }, all, starts, looked) =>
  open
    ? looked.it?.since > at - SAVE_MS && all.some((ask) => cameTo(ask, looked) > at)
    : !staysShut(
        had,
        starts.map((ask) => keyIn(ask, looked)),
      );

// `aim` is the number of one to have in sight, and `aimed` its place in the group that has it, or -1.
export function askedIn(
  asks,
  { looked, aim = null, isQuiet = null, isOpened = null, ...work },
  firsts,
  hand = new Map(),
  now = Date.now(),
) {
  const late = (a, b) => b.at - a.at,
    // What's open goes by the time its row shows, the newest first (Tommy, 12/29).
    stood = (a, b) => (sinceOf(b) ?? 0) - (sinceOf(a) ?? 0) || b.number - a.number,
    isNew = (ask) => !ask.ship && looked.isNew(ask),
    // A heading takes about a row's room, so an open group never holds back just one.
    upTo = (n, all) => (all - n <= 1 ? all : n);
  // Each is looked at once, since this runs in every draw and there are hundreds.
  const under = new Map(GROUPS.map(({ id }) => [id, { news: [], rest: [], blocked: [], waits: [], later: [] }]));
  for (const ask of asks) {
    const place = placeIn(ask, work, now),
      group = groupOf(place),
      isIt = isNews(ask, looked),
      its = under.get(isIt && group === ENDED ? NEWS : group);
    (its[place] ?? (isIt ? its.news : its.rest)).push(ask);
  }
  return GROUPS.map((group) => {
    const { news, rest, blocked, waits, later } = under.get(group.id),
      isOpen = (ask) => !ask.settled,
      leads = [
        ...news.sort(late),
        ...(group.id === ENDED ? endedIn(rest, isQuiet) : rest.sort(stood)),
        ...blocked.sort(stood), // One session that stops can bring many, which would push what waits for you by itself out of sight.
      ],
      ordered = group.id === "next" ? leads.sort(newestOnTop) : leads,
      each = [...news, ...rest, ...blocked, ...waits, ...later],
      all = [
        ...ordered,
        ...waits.sort((a, b) => isNews(b, looked) - isNews(a, looked) || stood(a, b)),
        ...later.sort((a, b) => (waitsFor(a, now) ?? 0) - (waitsFor(b, now) ?? 0)), // One you put away is back tomorrow.
      ],
      starts = firsts[group.id] ? leads : [],
      first = starts.length ? upTo(Math.min(firsts[group.id], starts.length), all.length) : 0,
      was = hand.get(group.id),
      by = was && !isOver(was, all, starts, looked) ? was : null,
      most = by && !by.open ? 0 : by?.all ? all.length : first + (by?.more ?? 0),
      // One you have open goes on being there when others come over it, or its box would shut as you type.
      shown = all.filter((ask, i) => i < most || (most && isOpened?.(ask))),
      left = all.length - shown.length;
    return {
      ...group,
      all,
      many: each.length,
      had: starts.length ? () => starts.map((ask) => keyIn(ask, looked)) : () => null,
      open: each.filter(isOpen).length,
      put: each.filter((ask) => ask.settled === "later").length, // Still open, though it goes from here.
      side: later.filter(isOpen).length,
      first,
      most,
      shown,
      aimed: aim === null ? -1 : all.findIndex(({ number }) => number === aim),
      next: upTo(Math.min(STEP, left), left),
      left,
      news: all.some((ask) => isNew(ask) && !shown.includes(ask)),
      isOver: Boolean(was && !by),
    };
  }).filter(({ many }) => many);
}

// What's over, the latest first, with each day's small things as one row at its end.
function endedIn(rest, isQuiet) {
  const all = rest.sort((a, b) => b.went - a.went);
  if (!isQuiet || !all.some(isQuiet)) return all;
  return [...Map.groupBy(all, ({ went }) => dateOf(went))].flatMap(([day, those]) => foldedSmall(day, those, isQuiet));
}
// Those in sight, the small ones only where their line is open.
const eachIn = (shown, list) => shown.flatMap((one) => (one.small ? (list.small.has(one.id) ? one.small : []) : [one]));

// How many of them are still to be done, over groups that each count their own. With one of those it would say the same twice.
export function openIn(groups) {
  const some = groups.filter(({ id, open, put }) => open + put && id !== ENDED && id !== NEWS);
  return some.length > 1 ? `${some.reduce((sum, { open, put }) => sum + open + put, 0)} open` : null;
}

// What's open goes with what it was in: a group that has none to fold away any more, and a request that isn't in sight.
const numberIn = (key) => Number.parseInt(key, 10); // Of "41 said" too, for your own words shown whole.
function tidy(list, groups, shown) {
  for (const { id, isOver } of groups) if (isOver) list.hand.drop(id);
  const seen = new Map(shown.map((ask) => [ask.number, ask]));
  // One you settled stays open till it has folded away, and is shut where it stands from then on.
  for (const { number, leaves } of seen.values()) if (leaves) list.goes.add(number);
  for (const number of [...list.goes]) {
    if (seen.get(number)?.leaves) continue;
    list.goes.delete(number);
    list.turn(number, false);
  }
  for (const number of [...list.open]) if (!seen.has(number)) list.turn(number, false);
}

const PAD = 4, // Over and under a row, which makes it as tall as every other list's.
  HEAD = LINE + 2 * PAD,
  OVER_AIM = "asked-over-aim", // What stands over the one the page goes to, in its group or its day.
  APART_OPEN = 4, // Clear of the highlight of either neighbor. Two open rows are as far apart as the cards at the top.
  APART = 16, // Between two groups, and
  DAYS = 6, // between two days of one, which are nearer to each other.
  WHOM_MOST = 220, // Of who has it, or what it waits on. What's cut there is said whole once the row is open.
  WHOM_AT = 440, // With less room than this for a row's words, that waits for a press too.
  MARK_ALL = "Mark all as seen",
  NEWS_TIP = "These move to Finished once you've been away from Home for 10 minutes",
  MARK_TIP = "They move to Finished, as they do once you've been away for 10 minutes";

// Whether what was held under the pointer is what's there now, so letting go of it has nothing to draw.
export const areSame = (held, now) => held.length === now.length && held.every((ask, i) => ask === now[i]);

// While the top of a list is out of sight, keep the first surviving row where it was. Count from the
// last measured group heading, since an open question can be much taller than one line.
function reading(view, groups, days) {
  const { list, rings, at } = view,
    last = list.layout,
    keys = (asks) => asks.map(({ number }) => `asked-${number}`),
    lines = days
      ? days.map(({ at, asks }) => ({ id: `asked-day-${at}`, rows: keys(asks) }))
      : groups.map(({ id, shown }) => ({ id: `asked-group-${id}`, rows: keys(shown) })),
    same = last && last.scope === view.scope && last.width === at.main && last.held === view.held;
  if (
    same &&
    lines.length === last.lines.length &&
    lines.every(({ id, rows }, i) => id === last.lines[i].id && areSame(rows, last.lines[i].rows))
  )
    return view.shift && last.hold;
  const layout = (list.layout = { lines, scope: view.scope, width: at.main, held: view.held, hold: null });
  if (!same || !view.shift || !lines.length || list.aim || list.hand.shuts.size || rings?.held || view.held.asks)
    return null;
  const past = view.past("asked");
  if (!past) return null;
  const { starts } = past,
    first = starts.get(last.lines[0]?.id);
  if (!(first < 0)) return null;
  const heights = rings.parts.get("asked").heights;
  for (const { id, rows } of last.lines) {
    let y = starts.get(id);
    const index = lines.findIndex((line) => line.id === id);
    if (index < 0 || y === undefined) continue;
    let before = y - first;
    if (y < 0) {
      y += HEAD + (days ? APART : 0);
      const next = lines[index].rows;
      let row;
      for (const key of rows) {
        const high = heights.get(key) ?? HEAD;
        if (y + high > 0 && next.includes(key)) {
          row = key;
          break;
        }
        y += high;
        before += high;
      }
      if (!row) continue;
      for (const key of next) {
        if (key === row) break;
        before -= heights.get(key) ?? HEAD;
      }
    }
    if (!index && !before) return null;
    layout.hold = { index, before };
    return layout.hold;
  }
  return null;
}
// Finished has the days in it, which its rows then don't say again: the last week by name, and one for all before, whose rows have their date.
const dayIn = (at, now) => {
  const days = daysAgo(at, now);
  return days <= 0 ? "Today" : days < 7 ? capital(day(at, { now, spelled: true })) : "Earlier";
};
// On the timeline, one that isn't going to happen. In a list its words say so.
const wontBe = (t) =>
  h_flex().w(MARK).h(LINE).flex_none().items_center().justify_center().child(standsMark(t, "not-doing"));
// The timeline has each one in its place, also while what you pressed on it is on its way to the log. Only one you don't need goes, since that
// takes it off the log's list too.
const isLetGo = (settled, { number }) => settled.it.get(number)?.press.as === "dropped";
const everyOne = (asks, left, settled) => {
  const now = new Map(left.map((ask) => [ask.number, ask]));
  // A press still has its Undo even if a newer reading of the log no longer has that request.
  for (const ask of asks) {
    if (now.has(ask.number) || isLetGo(settled, ask)) continue;
    now.set(ask.number, settled.it.get(ask.number)?.press.as === "done" ? { ...ask, stands: "done" } : ask);
  }
  return [...now.values()];
};
// What a row says at its edge: when it came to stand there, or for one that can't be begun yet, from when it can.
function edgeOf(ask, place, isNew, now = Date.now()) {
  const at = sinceOf(ask),
    days = daysAgo(at, now);
  if (place === "later") return fromDay(ask, now) ?? day(at, { now });
  return place === "earlier" && !isNew && days < 7 ? clock(at) : day(at, { now });
}

export const noRequests = () => `Nothing you asked for${inOnly()} yet`;

// `whole` is the list's own theme and motion. What a press on "20 more" adds has a view for each row, which `t` is then for: with 80 of
// them every move of the pointer drew them all, for 19 ms.
export function asked(whole, view, cx) {
  const rows = view.onPage ? rowsIn(whole.motion) : null; // Not before the list has a view of its own.
  if (!rows || (!view.list.hand.isLong && !view.list.aim && !rows.views.size && view.askedAs.shown !== TIMELINE))
    return drawn(whole, view, cx);
  return rows.drawing(whole.motion.cx, () => drawn(whole, view, cx, rows));
}
function drawn(whole, view, cx, rows = null) {
  const { looked, list, at } = view,
    // One you just settled stays where it was, and so does one that's news.
    // One you came to from elsewhere stands by itself, out of a line that's shut.
    isApart = ({ number, went }) =>
      number === list.aim?.number || (list.open.has(number) && !list.small.has(`small-${dateOf(went)}`)),
    isQuiet = (ask) => !ask.settled && !isNews(ask, looked) && isSmall(ask, view.log.entries),
    by = { looked, ...atWorkIn(view), isQuiet: (ask) => isQuiet(ask) && !isApart(ask) },
    t = whole,
    moves = (id) => t.motion.folds.has(id) || Boolean(rows?.views.get(id)?.motion.folds.has(id)),
    kept = view.held.asks ?? view.requests,
    // By when you asked, where each has its hour in place of its group.
    isTimed = view.askedAs.shown === TIMELINE,
    // Pressed here or in the Inbox, a row goes the same way.
    folds = (ask) => (cx) => {
      if (isTimed && !isLetGo(list.settled, ask)) return; // It stays where it was asked.
      for (const part of [`asked-${ask.number}`, `asked-group-${groupOf(placeIn(ask, by, Date.now()))}`])
        whole.motion.fold(`${part}-gone`, false, cx);
    },
    left = list.settled.over(kept, view.requests, (number) => t.motion.folds.has(`asked-${number}-gone`)),
    asks = isTimed ? everyOne(kept, left, list.settled) : list.settled.ordered(left, view.requests, view.log.answers);
  list.settled.look(view.cx, folds);
  looked.look?.(view.cx, whole.motion);
  // With another list of work beside them the switch to that is here all the same.
  const unasked = landedOf(view);
  if (!asks.length && !unasked.length && view.hasHistory) return earlierRequests(t, view);
  if (!asks.length && (isTimed || !unasked.length))
    return view.askedAs?.other || (isTimed && unasked.length)
      ? section("asked", askedHeading(t, view, {}), div().text_color(t.dim).child(noRequests()))
      : null;
  for (const id of [...list.hand.shuts.keys()]) if (!t.motion.folds.has(`asked-group-${id}`)) list.hand.closed(id);
  // Marked as seen, its rows are gone once they've folded away, as in a group you close.
  const { marked } = looked,
    isShut = marked && !t.motion.folds.has(`asked-group-${NEWS}`);
  for (const number of [...list.whole])
    if (!list.open.has(numberIn(number)) && !moves(`asked-${numberIn(number)}`)) list.whole.delete(number);
  const hang = { left: REACH, width: at.main, right: REACH }, // Keep its background's sides as it folds away.
    speaks = { left: WORDS, right: 0, width: at.main - WORDS },
    words = at.main - WORDS, // Each starts beside the marks, which stand under the heading.
    { sessions } = by,
    line = isTimed ? timelineOf(asks, list.way, looked.it?.since, Date.now(), view.reach.from) : null,
    { aim } = list,
    isOpened = ({ number }) => list.open.has(number) || moves(`asked-${number}`),
    grouped = () => askedIn([...asks, ...unasked], { ...by, isOpened, aim: aim?.number }, at.rows.asked, list.hand);
  let all = isTimed ? [] : grouped();
  // Opened from elsewhere, its group opens just as far as it, so what else it holds back stays so.
  if (aim && !isTimed) {
    const its = all.find(({ aimed }) => aimed >= 0);
    if (its && its.aimed >= its.most) {
      list.hand.open(its.id, { more: Math.max(0, its.aimed + 1 - its.first) });
      all = grouped();
    }
  }
  const groups = isTimed
      ? []
      : all.map((group) =>
          group.id === "needs-you"
            ? { ...group, name: needsName(view.needs) }
            : group.id === NEWS && isShut
              ? { ...group, shown: [], next: 0 }
              : group,
        ),
    inSight = line ? line.days.flatMap(({ asks }) => asks) : groups.flatMap(({ shown }) => eachIn(shown, list));
  tidy(list, groups, inSight);
  list.sends = new Map();
  view.notes.look(list.hand.shuts.size || marked ? [] : inSight.filter((ask) => isWritten(ask, list)), cx);
  const known = knownIn(view.docs),
    sizes = [];
  // What a row says while it's shut, and how much room that leaves its words.
  const factsOf = (ask) => {
    const place = placeIn(ask, by, Date.now()),
      now = standsNow(ask, view, sessions, place, by.checks),
      { isYours, isAway, isNews, project, who } = now,
      isOpen = list.open.has(ask.number),
      has = groupOf(place) === "finished" ? placeOf(project) : now.has,
      // At the edge too, right before since when. Open, the line over what came of it says it, so its title has that room.
      fits = has && !isOpen && words >= WHOM_AT,
      hasPx = fits ? Math.min(WHOM_MOST, namedPx(has, who)) : 0,
      when = isTimed ? clock(ask.asked) : edgeOf(ask, place, isNews),
      // The dot lives in the space before the time. Reading it mustn't rewrap the title.
      // In the timeline each is an hour, so those keep one width and what's before them ends on one line.
      last =
        Math.max(isTimed ? whenPx() : 0, textPx(ask.startsNext ? "Starts next" : when, TEXT)) + NEW + distance.icon,
      atEdge = last + distance.next + (hasPx ? hasPx + 8 : 0),
      // A small one that's shut says what came of it after its title, where that has a line to itself.
      came =
        !isTimed && isQuiet(ask) && !isOpen && wordLines(ask.title, LEAD, words - atEdge, WHOLE).length === 1
          ? answerOf(ask)
          : null,
      stood =
        !isTimed && // Its mark says it there.
        (ask.stands === "not-doing" || (ask.stands === "answered" && !came) || (OVER.has(ask.stands) && isNews)) &&
        STANDS.get(ask.stands).says,
      // What its heading doesn't say.
      tail = [isYours && !project && placeOf(null), !isOpen && stood, isAway && "Put away"].filter(Boolean),
      ends = tail.reduce((sum, one) => sum + textPx(one, TEXT) + 8, atEdge),
      canMove = !isTimed && place === "next" && !ask.settled && !unanswered(ask, view.log.answers).length,
      own = words - ends,
      at = place === "blocked" || place === "working" ? place : "waiting";
    return {
      ...now,
      has,
      came,
      // Under a heading only one at work has a mark, as the ring says which of them moves. The red dot is on Needs you, right over it.
      stands:
        ask.stands === "working"
          ? isTimed || at !== "blocked"
            ? at
            : null
          : isTimed
            ? (STANDS.get(ask.stands)?.mark ?? "none")
            : null,
      tail,
      canMove,
      startsNext: ask.startsNext,
      hasPx,
      when,
      last,
      own,
    };
  };
  const row = (ask, t = whole) => {
    const facts = factsOf(ask),
      { isYours, isNew, stands, tail, who, has, hasPx, when, last, own, came } = facts,
      { id, gone, open, press, inMenu, does, main, behind, over, under, todos, todoLines, inside, next } = oneOf(ask, {
        t,
        whole,
        view,
        words,
        facts,
        sessions,
        known,
        folds,
        out: WORDS,
      });
    const titled = wordLines(ask.title, LEAD, own, WHOLE),
      lines = [...titled.map((line) => drawnPx(line, LEAD)), ...todos.map((line) => drawnPx(line, LEAD))];
    if (t === whole)
      sizes.push({
        lines,
        titles: lines.length,
        end: drawnPx(when, TEXT) + (hasPx ? hasPx + 8 : 0),
        up: PAD,
        low: PAD + (does.length || gone ? BUTTONS_GAP + ROW + 4 : 0),
        size: LEAD,
      });
    const title = titled.map((line) =>
      div()
        .h(LINE)
        .line_height(`${LINE + 1}px`) // Odd, as LEAD_TALL is.
        .whitespace_nowrap()
        .text_size(LEAD)
        .text_color(gone ? t.dim : came ? t.muted : t.foreground)
        .child(line),
    );
    // Only one that's over a line shut can take less room open. Any other keeps no height, or it would start from none or from an old one.
    const eases = !came && (open || title.length > 1 || t.motion.folds.has(`${id}-title`));
    if (!eases) t.motion.sizes.delete(`${id}-title`);
    const box = h_flex().py(PAD).items_start();
    // Both gaps move with the row as it opens.
    const around = t.motion.part(id, `${id}-air`, open);
    const time = h_flex()
      .id(`${id}-when`)
      .map(tipOn(t, `${id}-when`, timesOf(ask, view, facts), { within: id }))
      .w(last)
      .gap(distance.icon)
      .items_center()
      .justify_end()
      .children(isNew ? [unreadDot(t, id)] : [])
      .child(div().whitespace_nowrap().child(when));
    const el = (gone ? reaching(t, box.id(id)) : pressable(t, id, box, press))
      .when(!gone && inMenu.length > 0, (e) =>
        e.on_mouse_down("right", (e, cx) => {
          putOut(t, cx);
          view.menu(inMenu, e);
        }),
      )
      .when(open, (e) => e.bg(list.marked(ask.number, t) ? lookOf(t).fresh : t.hover))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            v_flex()
              .w_full()
              .relative()
              .pl(WORDS)
              // One place for the mark or the disclosure arrow.
              .children(
                // One that needs you has its steps up while it's shut, and an arrow to the side would say they aren't.
                gone || stands || (isYours && !open)
                  ? []
                  : [
                      h_flex()
                        .absolute()
                        .left(0)
                        .top(0)
                        .h(LINE)
                        .items_center()
                        .text_color(t.dim)
                        .child(open ? foldArrow(t, id, open) : shy(t, id, foldArrow(t, id, open))),
                    ],
              )
              .children(
                stands && !gone
                  ? [
                      (stands === "none" ? wontBe(t) : standIn(t, stands, Boolean(view.rings?.has(id))))
                        .map(
                          isTimed
                            ? tipOn(
                                t,
                                `${id}-stands`,
                                (facts.check && has) || waitingFor(facts.place) || STANDS.get(ask.stands)?.says,
                                { within: id },
                              )
                            : (e) => e,
                        )
                        .absolute()
                        .left(0)
                        .top(0),
                    ]
                  : [],
              )
              .child(
                h_flex()
                  .items_start()
                  .gap(distance.next)
                  .child(
                    came
                      ? h_flex()
                          .flex_1()
                          .min_w(0)
                          .gap(distance.next)
                          .child(title[0].flex_none())
                          .child(
                            div()
                              .h(LINE)
                              .line_height(`${LINE + 1}px`)
                              .min_w(0)
                              .truncate()
                              .text_size(LEAD)
                              .child(came),
                          )
                      : // Open, its words have more room and can take a line less, which has to go along with what opens under them.
                        v_flex()
                          .flex_1()
                          .min_w(0)
                          .children(eases ? [t.motion.eased(`${id}-title`, v_flex().children(title))] : title),
                  )
                  .child(
                    h_flex()
                      .h(LINE)
                      .flex_none()
                      .gap(distance.next)
                      .items_center()
                      .text_color(t.dim)
                      .children(tail)
                      .children(
                        hasPx
                          ? [
                              h_flex()
                                .max_w(hasPx)
                                .items_center()
                                .children(named(t, has, who)),
                            ]
                          : [],
                      )
                      .child(
                        facts.canMove
                          ? div()
                              .relative()
                              .top(1)
                              .child(next(time.relative().h(LINE)))
                          : time.relative().h_full(),
                      ),
                  ),
              )
              .children(isYours ? t.motion.folded(`${id}-who`, open, over, 0, speaks) : [])
              .children(todoLines())
              .children(t.motion.folded(id, open, inside, 0, speaks))
              .children(gone ? [behind()] : isYours && does.length ? [main()] : [])
              .children(isYours ? t.motion.folded(`${id}-low`, open && !gone, under, 0, speaks) : []),
          ),
      );
    const row = around ? v_flex().child(around.gap(APART_OPEN)).child(el).child(around.gap(APART_OPEN, 1)) : el;
    return gone ? t.motion.folded(`${id}-gone`, !ask.leaves, () => [row], 0, ask.leaves ? hang : null) : [row];
  };
  // One nobody asked for: a line, quieter than what you did ask for, that opens in Activity.
  const landed = ({ ship, title, went }, t = whole) => {
    const id = `landed-${ship.id}`,
      has = isHq(ship.by) ? null : ship.by,
      when = clock(went), // It's always of today.
      [name, place] = words >= WHOM_AT ? [has ? called(has) : "", inRepo(ship)] : ["", ""],
      whom = [name, place].filter(Boolean).join(" "),
      // More where a short title leaves it.
      most = Math.max(WHOM_MOST, words - drawnPx(title, LEAD) - Math.max(whenPx(), drawnPx(when, TEXT)) - 2 * 8);
    if (t === whole)
      sizes.push({
        lines: [drawnPx(title, LEAD)],
        titles: 1,
        end: drawnPx(when, TEXT) + (whom ? drawnPx(whom, TEXT) + 8 : 0),
        up: PAD,
        low: PAD,
        size: LEAD,
      });
    return [
      pressable(
        t,
        id,
        h_flex()
          .h(LINE + 2 * PAD)
          .gap(distance.next)
          .items_center(),
        () => openActivity(`shipped/${ship.id}`),
      )
        .map(entryMenu(ship, (cx) => putOut(t, cx)))
        .child(
          div()
            .ml(WORDS)
            .flex_1()
            .min_w(0)
            .truncate()
            .text_size(LEAD)
            .line_height(LEAD_TALL)
            .text_color(t.muted)
            .child(title),
        )
        .children(
          whom
            ? [
                h_flex()
                  .max_w(most)
                  .flex_none()
                  .gap(textPx(" ", TEXT))
                  .text_color(t.dim)
                  .children(name ? [div().min_w(0).truncate().child(name)] : [])
                  .children(place ? [div().flex_none().whitespace_nowrap().child(place)] : []), // Whole, however long the name.
              ]
            : [],
        )
        .child(h_flex().min_w(whenPx()).justify_end().flex_none().text_color(t.dim).child(when)),
    ];
  };
  // A day's small things, which open to a row each where the line stands.
  const smalls = ({ id, small, went }) => {
    const name = `asked-${id}`,
      isOpen = list.small.has(id),
      { title, names } = smallSays(small),
      now = Date.now(),
      when = daysAgo(went, now) < 7 ? "" : day(went, { now }); // Its day is over it, but for those from before a week.
    sizes.push({
      lines: [Math.min(words, drawnPx(title, LEAD) + distance.next + drawnPx(names, TEXT))],
      titles: 1,
      end: drawnPx(when, TEXT),
      up: PAD,
      low: PAD,
      size: LEAD,
    });
    return [
      pressable(
        t,
        name,
        h_flex()
          .h(LINE + 2 * PAD)
          .items_center(),
        (cx) => {
          if (isOpen) {
            list.small.delete(id);
            for (const { number } of small) list.turn(number, false); // Or an open one would stand by itself.
          } else list.small.add(id);
          t.motion.fold(name, !isOpen, cx);
        },
      )
        .child(
          div()
            .w(WORDS)
            .flex_none()
            .text_color(t.dim)
            .child(foldArrow(t, name, isOpen)),
        )
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .gap(distance.next)
            .child(div().flex_none().text_size(LEAD).line_height(LEAD_TALL).text_color(t.muted).child(title))
            .children(isOpen ? [] : [div().min_w(0).truncate().text_color(t.dim).child(names)]),
        )
        .children(when ? [div().pl(distance.next).flex_none().text_color(t.dim).child(when)] : []),
      ...t.motion.folded(name, isOpen, () => small.flatMap((ask) => row(ask))),
    ];
  };
  // One that's shut looks the same until something of this changes. One that needs you shows its answer shut too, and one you let go of folds away with the list.
  const apart = (ask) => {
    if (ask.small) return smalls(ask);
    if (rows && ask.ship)
      return [
        rows.row(t, `landed-${ask.ship.id}`, (t) => v_flex().children(landed(ask, t)), {
          look: JSON.stringify([ask, words, inRepo(ask.ship)]),
          tall: LINE + 2 * PAD,
        }),
      ];
    if (!rows && ask.ship) return landed(ask);
    if (!rows || ask.settled || ask.stands === "needs-you") return row(ask);
    const id = `asked-${ask.number}`,
      facts = factsOf(ask),
      { its, ...says } = facts,
      isShut = !list.open.has(ask.number) && !moves(id);
    return [
      rows.row(t, id, (t) => v_flex().children(row(ask, t)), {
        look: isShut ? JSON.stringify([ask, says, its?.address, words, view.rings?.has(id), isTimed]) : null,
        tall:
          rows.views.has(id) && !rows.isOld(id)
            ? null
            : 2 * PAD + LINE * wordLines(ask.title, LEAD, facts.own, WHOLE).length,
      }),
    ];
  };
  // At the end of what's new. Taking it back is beside where you pressed, so the second click of a double one isn't on it.
  const atEnd = (seen, markAll, back) =>
    seen
      ? [
          ...(seen.leaves
            ? []
            : [textButton("asked-seen-undo", "Undo", t, back).on_hover((over) => looked.rests(over))]),
          h_flex().justify_end().min_w(textPx(MARK_ALL, TEXT)).child("Marked as seen"),
        ]
      : [
          textButton("asked-mark-seen", MARK_ALL, t, markAll, null, true)
            .px(REACH)
            .mr(-REACH)
            .map(tipOn(t, "asked-mark-seen", MARK_TIP)),
        ];
  const group = ({ id, name, state, all, besides, open, side, first, shown, next, left, news, had }) => {
    const by = `asked-group-${id}`,
      seen = id === NEWS ? marked : null,
      shuts = list.hand.shuts.has(id) || Boolean(seen),
      isOpen = shown.length > 0 && !shuts,
      more = () => list.hand.open(id, next === left ? { all: true } : { more: shown.length - first + next }),
      head = h_flex().h(HEAD).flex_none().items_center();
    const back = (cx) => looked.unmark() && t.motion.fold(by, true, cx),
      markAll = (cx) => {
        looked.markAll(all);
        if (isOpen) t.motion.fold(by, false, cx);
      };
    const press = (cx) => {
      if (seen) return back(cx);
      if (isOpen) {
        view.keepHeading(kept, t.motion.sizes.get(by));
        list.hand.close(id, had());
      } else if (shown.length) list.hand.stays(id);
      else if (first) list.hand.open(id);
      else more();
      t.motion.fold(by, !isOpen, cx);
    };
    sizes.push({
      lines: [drawnPx(name, TEXT) * MEDIUM + 8 + drawnPx(String(open), TEXT)],
      titles: 0,
      end: id === NEWS ? drawnPx(MARK_ALL, TEXT) : side ? drawnPx(besides(side), TEXT) : 0,
      up: sizes.length ? PAD + APART : PAD,
      low: PAD,
    });
    // On its way shut no more than the window has room for is drawn, so a press answers as fast with hundreds of them as with ten.
    const inSight = shuts ? shown.slice(0, Math.ceil(windowTall() / (LINE + 2 * PAD))) : shown,
      measure = list.hand.isLong,
      turns = isOpen && state === "working",
      ids = inSight.map(({ number }) => `asked-${number}`),
      dayOf = (i) => (id === ENDED ? dayIn(inSight[i].went, Date.now()) : null);
    const line = (ask, i) => {
      const own = i < first && !ask.small ? (ask.ship ? landed(ask) : row(ask)) : apart(ask),
        day = dayOf(i);
      return [
        ...(day && (!i || dayOf(i - 1) !== day) ? [dayName(day, i)] : []),
        ...(turns || measure || ask.number === aim?.number ? [lay.sized(ids[i], v_flex().children(own))] : own),
      ];
    };
    const el = () =>
      lay(
        by,
        v_flex()
          .pb(APART)
          .child(
            pressable(t, by, head, press)
              .child(
                // In one box as wide as a row's words are in, or at 125% each part is rounded by itself and the name starts a pixel off them.
                h_flex()
                  .w(WORDS)
                  .flex_none()
                  .child(
                    standIn(t, state, Boolean(view.rings?.has(by))).when(Boolean(seen), (e) => e.opacity(FADE.rests)),
                  )
                  // Open, its rows say it. The new requests group already has a blue dot.
                  .when(news && !isOpen && id !== NEWS, (e) =>
                    e.relative().child(cornerDot(t, MARK / 2, LINE / 2).id(`new-${by}`)),
                  ),
              )
              .child(
                h_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(distance.next)
                  .items_center()
                  .child(
                    div()
                      .when(id === NEWS, (e) => e.id(`${by}-name`).map(tipOn(t, `${by}-name`, NEWS_TIP)))
                      .map(textStyle.group)
                      .text_color(seen ? t.dim : state === NEWS ? t.foreground : headColor(t, state))
                      .child(name),
                  )
                  .children(open ? [div().text_color(t.dim).child(figures(open, TEXT))] : [])
                  .child(
                    div()
                      .text_color(t.dim)
                      .child(foldArrow(t, by, isOpen)),
                  ),
              )
              .child(
                h_flex()
                  .flex_none()
                  .gap(distance.next)
                  .items_center()
                  .text_color(t.dim)
                  .children(side ? [besides(side)] : [])
                  .children(id === NEWS ? atEnd(seen, markAll, back) : []),
              ),
          )
          .children(
            t.motion.folded(by, isOpen, () => [
              ...overAim(ids, inSight.map(line)),
              ...(next > 0
                ? [
                    h_flex()
                      .pl(WORDS)
                      .child(
                        hung(
                          textButton(
                            `${by}-more`,
                            next < left ? `Show ${next} of ${left} more` : `Show ${next} more`,
                            t,
                            more,
                            null,
                            true,
                          ),
                        ),
                      ),
                  ]
                : []),
            ]),
          ),
        [
          ...aimIn(ids, HEAD),
          ...(state === "working" ? [{ key: by, mid: HEAD / 2, left: 0 }] : []),
          ...(turns ? turnsOf(inSight, ids, HEAD) : []),
        ],
      );
    const leaves = seen ? seen.leaves && all.every((ask) => !looked.isNew(ask)) : shown.every((ask) => ask.leaves);
    return open && !seen ? [el()] : t.motion.folded(`${by}-gone`, !leaves, () => [el()], 0, leaves ? hang : null);
  };
  // The rings of those at work among `asks`, each beside its row, whose ids are `ids`. `top` is how far the first row is under its thing's top.
  const turnsOf = (asks, ids, top) =>
    asks
      .filter((ask) => !ask.settled && !ask.small && factsOf(ask).stands === "working")
      .map((ask) => {
        const key = `asked-${ask.number}`,
          down = list.open.has(ask.number) ? APART_OPEN : 0;
        return { key, mid: top + PAD + LINE / 2 + down, left: 0, under: ids.slice(0, ids.indexOf(key)) };
      });
  // Nearer to its own rows than to those over it.
  const dayName = (name, i) =>
    h_flex()
      .h(HEAD)
      .mt(i ? DAYS : 0)
      .pl(WORDS)
      .items_center()
      .text_color(t.dim)
      .child(name);
  // Ask before lay replaces the previous order.
  const hold = reading(view, groups, line?.days);
  const anchored = (laid) => {
    if (!hold) return laid;
    const { index, before } = hold;
    // Herdr reports the new height after layout. Until then let the extra rows grow upwards, off screen.
    const above = v_flex()
      .id("above-reading")
      .flex_none()
      .children(laid.splice(0, index))
      .on_size_change(({ height }) => {
        if (list.layout?.hold !== hold) return;
        list.layout.hold = null;
        view.shift(height / (settings().zoom ?? 1) - before);
      });
    laid.unshift(v_flex().flex_none().justify_end().h(Math.max(0, before)).mb(Math.min(0, before)).child(above));
    return laid;
  };
  const lay =
    view.rings?.lay(
      "asked",
      t.motion,
      isTimed ? -PAD : -APART,
      // No ring shows over the day's name that stays at the top.
      isTimed && view.past
        ? () => {
            const stays = dayAtTop(line.days, view.past("asked"), { tall: HEAD, over: APART });
            return stays ? stays.y + HEAD : 0;
          }
        : null,
    ) ?? Object.assign((_id, el) => el, { sized: (_id, el) => el });
  // What's over the request the page goes to is measured as one, which says how far down that is.
  const over = `${OVER_AIM}-${aim?.number}`,
    aimAt = (ids) => (aim ? ids.indexOf(`asked-${aim.number}`) : -1),
    overAim = (ids, rows) => {
      const i = aimAt(ids);
      return i < 0
        ? rows.flat()
        : [lay.sized(over, v_flex().children(rows.slice(0, i).flat())), ...rows.slice(i).flat()];
    },
    aimIn = (ids, mid) => (aimAt(ids) < 0 ? [] : [{ key: over, isAim: true, number: aim.number, mid, under: [over] }]);
  // The timeline's: the days to go back to, then each day's own.
  const timed = () => {
    const { can, on } = view.reach;
    const days = line.days.map((day) => {
      const ids = day.asks.map(({ number }) => `asked-${number}`);
      sizes.push({ inset: 0, lines: [80], titles: 0, end: 0, up: PAD + APART, low: PAD });
      return lay(
        `asked-day-${day.at}`,
        v_flex()
          .pt(APART)
          .child(dayHead(t, day, HEAD))
          .child(
            v_flex().children(
              overAim(
                ids,
                day.asks.map((ask, i) => [lay.sized(ids[i], v_flex().children(apart(ask)))]),
              ),
            ),
          ),
        [...aimIn(ids, APART + HEAD), ...turnsOf(day.asks, ids, APART + HEAD)],
      );
    });
    const { next, left } = line,
      more = (label, press) =>
        h_flex()
          .pl(WORDS)
          .child(hung(textButton("asked-timeline-more", label, t, press, null, true))),
      rest =
        next > 0
          ? [
              lay(
                "asked-rest",
                more(next < left ? `Show ${next} of ${left} more` : `Show ${next} more`, (cx) => {
                  list.way.more += next;
                  cx.notify();
                }),
              ),
            ]
          : can && line.days.length // What's older isn't read yet, and the days would seem to end here.
            ? [lay("asked-rest", more("Show earlier", on))]
            : [];
    return section(
      "asked",
      askedHeading(t, view, {}, { px: datesPx, draw: (room) => view.dates.draw(t, room, t.motion.cx), under: true }),
      v_flex()
        .relative()
        .mb(-PAD)
        .children(anchored(days))
        .children(rest)
        .children(
          view.past
            ? [
                dayInSight(t, line.days, {
                  tall: HEAD,
                  over: APART,
                  side: REACH,
                  lines: () => view.past("asked"),
                  moved: () => view.rings?.soon(t.motion.cx),
                }),
              ]
            : [],
        ),
    );
  };
  const laid = isTimed ? [] : anchored(groups.flatMap(group)),
    drew = isTimed
      ? timed()
      : section("asked", askedHeading(t, view, { many: openIn(groups) }), v_flex().mt(-PAD).mb(-APART).children(laid));
  view.lists?.("asked", () => sizes.map((one) => ({ inset: WORDS, ...one })));
  return drew
    .on_mouse_move(() => view.held.hold(kept))
    .on_hover((over, cx) => {
      if (over) view.held.hold(kept);
      else {
        view.held.drop();
        if (!areSame(kept, view.requests)) asksFor("the pointer leaving Home's questions", cx);
      }
    });
}
