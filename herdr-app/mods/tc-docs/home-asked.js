// Your requests: what you asked for, with where each stands and what came of it, so nothing you asked is lost track of. HQ or the session
// you asked keeps it, with one command for each change (`activity ask`, bin/activity.mjs). With none kept the section isn't there.
// What waits for you leads it, but for what a card at the top of Home asks already (`requests` in home-page.js). Then comes what
// finished while you were away, what's still open, and what's over. Every row does the same when it's pressed: it unfolds, with what you said and when, all that came of it, and a button for each place it can take you (asked-one.js).
// The same requests as a board are in asked-board.js.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { window } from "herdr";
import { figures } from "./shared/figures.js";
import { entryMenu, running } from "./shared/activity-view.js";
import { hung, textButton } from "./shared/buttons.js";
import { capital, isHq } from "./shared/decision.js";
import { openActivity } from "./shared/docs-open.js";
import { dayOf as dateOf, waitsFor } from "./shared/activity.js";
import { clock, day, daysAgo } from "./shared/format.js";
import { called } from "./shared/hq.js";
import { drawnPx, textPx, wordLines } from "./shared/lines.js";
import { named, namedPx } from "./shared/session-line.js";
import { ROW, TEXT } from "./shared/look.js";
import { foldArrow, putOut, shy, windowTall } from "./shared/motion.js";
import { headColor, stateMark } from "./shared/work-states.js";
import { placeOf } from "./shared/projects.js";
import { rowsIn } from "./shared/row-views.js";
import { answerOf, foldedSmall, isSmall, smallSays } from "./shared/small.js";
import { asksFor } from "./shared/stalls.js";
import { staysShut } from "./shared/stays-shut.js";
import {
  BUTTONS_GAP,
  GROUPS,
  NEWS,
  LINE,
  MEDIUM,
  STANDS,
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
  stuckOf,
} from "./asked-one.js";
import { NEW, pressable, reaching, section, unreadDot } from "./home-parts.js";
import { landedOf } from "./asked-landed.js";
import { askedHeading } from "./home-board.js";
import { LEAD, REACH } from "./home-style.js";

// A look lasts while Home is on screen in the window you're using, and going to a session and back within this is still
// the same one. So what's new stays marked until you've been away.
const OVER = new Set(["live", "done", "answered"]),
  AWAY_MS = 10 * 60_000,
  SAVE_MS = 10_000,
  LOOKED = "home.looked";
export class LastLook {
  constructor() {
    try {
      this.it = JSON.parse(localStorage.getItem(LOOKED));
    } catch {
      this.it = null;
    }
    this.opened = new Set();
  }
  // Once a second while Home is the page.
  tick(now = Date.now()) {
    if (!window()?.visible || !window()?.active) return;
    // Never looked before, so nothing is news yet. A look later than now is from before the clock went back.
    if (!(this.it?.at <= now)) this.it = { since: Math.min(this.it?.since || now, now), at: now };
    else if (now - this.it.at > AWAY_MS) {
      this.it = { since: this.it.at, at: now };
      this.opened.clear();
    } else if (now - this.it.at < SAVE_MS) return;
    else this.it = { ...this.it, at: now };
    localStorage.setItem(LOOKED, JSON.stringify(this.it));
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
      !ask.before
    );
  }
  isNew(ask) {
    return this.isNews(ask) && !this.opened.has(`${ask.id} ${ask.at}`);
  }
  open(ask) {
    this.opened.add(`${ask.id} ${ask.at}`);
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
    .children(isOver ? [] : [state === NEWS ? unreadDot(t, "asked-group") : stateMark(t, state, "held")]);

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
  WAS = { today: ENDED, answers: ENDED, earlier: ENDED, waits: "working", later: "next" },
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

export function askedIn(asks, { looked, atWork = null, isQuiet = null }, firsts, hand = new Map(), now = Date.now()) {
  const late = (a, b) => b.at - a.at,
    isNew = (ask) => !ask.ship && looked.isNew(ask),
    // A heading takes about a row's room, so an open group never holds back just one.
    upTo = (n, all) => (all - n <= 1 ? all : n);
  // Each is looked at once, since this runs in every draw and there are hundreds.
  const under = new Map(GROUPS.map(({ id }) => [id, { news: [], rest: [], waits: [], later: [] }]));
  for (const ask of asks) {
    const place = placeIn(ask, atWork, now),
      group = groupOf(place),
      isIt = isNews(ask, looked),
      its = under.get(isIt && group === ENDED ? NEWS : group);
    (its[place] ?? (isIt ? its.news : its.rest)).push(ask);
  }
  return GROUPS.map((group) => {
    const { news, rest, waits, later } = under.get(group.id),
      isOpen = (ask) => !ask.settled,
      leads = [...news.sort(late), ...(group.id === ENDED ? endedIn(rest, isQuiet) : rest)],
      each = [...news, ...rest, ...waits, ...later],
      all = [
        ...leads,
        ...waits.sort((a, b) => isNews(b, looked) - isNews(a, looked)),
        ...later.sort((a, b) => (waitsFor(a, now) ?? 0) - (waitsFor(b, now) ?? 0)), // One you put away is back tomorrow.
      ],
      starts = firsts[group.id] ? leads : [],
      first = starts.length ? upTo(Math.min(firsts[group.id], starts.length), all.length) : 0,
      was = hand.get(group.id),
      by = was && !isOver(was, all, starts, looked) ? was : null,
      shown = all.slice(0, by && !by.open ? 0 : by?.all ? all.length : first + (by?.more ?? 0)),
      left = all.length - shown.length;
    return {
      ...group,
      many: each.length,
      had: starts.length ? () => [...starts, ...waits].map((ask) => keyIn(ask, looked)) : () => null, // One that waits its turn is in it too.
      open: each.filter(isOpen).length,
      put: each.filter((ask) => ask.settled === "later").length, // Still open, though it goes from here.
      side: [...waits, ...later].filter(isOpen).length,
      first,
      shown,
      next: upTo(Math.min(STEP, left), left),
      left,
      news: all.slice(shown.length).some(isNew),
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
function tidy(list, groups) {
  for (const { id, isOver } of groups) if (isOver) list.hand.drop(id);
  const seen = new Map(groups.flatMap(({ shown }) => eachIn(shown, list).map((ask) => [ask.number, ask])));
  // One you settled stays open till it has folded away, and is shut where it stands from then on.
  for (const { number, leaves } of seen.values()) if (leaves) list.goes.add(number);
  for (const number of [...list.goes]) {
    if (seen.get(number)?.leaves) continue;
    list.goes.delete(number);
    list.turn(number, false);
  }
  for (const number of [...list.open]) if (!seen.has(number)) list.turn(number, false);
}

// A line's columns: its arrow, how it stands, and its words, which start where those of the cards at the top do.
const MARK = 14,
  STAND = MARK + 4,
  WORDS = STAND + MARK + 8,
  PAD = 4, // Over and under a row, which makes it as tall as every other list's.
  HEAD = LINE + 2 * PAD,
  MARKED = { mark: true, inset: STAND, gap: WORDS - STAND - MARK }, // For its bars while it loads (home-skeleton.js).
  APART = 16, // Between two groups, and
  DAYS = 6, // between two days of one, which are nearer to each other.
  // As wide as the longest time, so the names beside them end in one line too.
  WHEN = textPx("12:00pm", TEXT),
  WHOM_MOST = 220, // Of who has it, or what it waits on. What's cut there is said whole once the row is open.
  WHOM_AT = 440; // With less room than this for a row's words, that waits for a press too.

// Whether what was held under the pointer is what's there now, so letting go of it has nothing to draw.
export const areSame = (held, now) => held.length === now.length && held.every((ask, i) => ask === now[i]);
// Finished has the days in it, which its rows then don't say again: the last week by name, and one for all before, whose rows have their date.
const dayIn = (at, now) => {
  const days = daysAgo(at, now);
  return days <= 0 ? "Today" : days < 7 ? capital(day(at, { now, spelled: true })) : "Earlier";
};
// What a row says at its edge: when it came to stand there, or for one that can't be begun yet, from when it can.
function edgeOf(ask, place, isNew, now = Date.now()) {
  const at = sinceOf(ask),
    days = daysAgo(at, now);
  if (place === "later") return fromDay(ask, now) ?? day(at, { now });
  return place === "earlier" && !isNew && days < 7 ? clock(at) : day(at, { now });
}

// `whole` is the list's own theme and motion. What a press on "20 more" adds has a view for each row, which `t` is then for: with 80 of
// them every move of the pointer drew them all, for 19 ms.
export function asked(whole, view, cx) {
  const rows = view.onPage ? rowsIn(whole.motion) : null; // Not before the list has a view of its own.
  if (!rows || (!view.list.hand.isLong && !rows.views.size)) return drawn(whole, view, cx);
  return rows.drawing(whole.motion.cx, () => drawn(whole, view, cx, rows));
}
function drawn(whole, view, cx, rows = null) {
  const { looked, list, at } = view,
    // One you just settled stays where it was, and so does one that's news.
    isQuiet = (ask) => !ask.settled && !isNews(ask, looked) && isSmall(ask, view.log.entries),
    by = { looked, atWork: atWorkIn(view), isQuiet },
    t = whole,
    moves = (id) => t.motion.folds.has(id) || Boolean(rows?.views.get(id)?.motion.folds.has(id)),
    kept = view.held.asks ?? view.requests,
    // Pressed here or in the Inbox, a row goes the same way.
    folds = (ask) => (cx) => {
      for (const part of [`asked-${ask.number}`, `asked-group-${groupOf(placeIn(ask, by.atWork, Date.now()))}`])
        whole.motion.fold(`${part}-gone`, false, cx);
    },
    asks = list.settled.over(kept, view.requests, (number) => t.motion.folds.has(`asked-${number}-gone`));
  list.settled.look(view.cx, folds);
  // With another list of work beside them the switch to that is here all the same.
  const unasked = landedOf(view);
  if (!asks.length && !unasked.length)
    return view.askedAs?.other
      ? section("asked", askedHeading(t, view, {}), div().text_color(t.dim).child("Nothing you asked for yet"))
      : null;
  for (const id of [...list.hand.shuts.keys()]) if (!t.motion.folds.has(`asked-group-${id}`)) list.hand.closed(id);
  for (const number of [...list.whole])
    if (!list.open.has(number) && !moves(`asked-${number}`)) list.whole.delete(number);
  const hang = { left: REACH, width: at.main, right: REACH }, // So one keeps its background's sides as it folds away.
    words = at.main - WORDS,
    sessions = running(),
    groups = askedIn([...asks, ...unasked], by, at.rows.asked, list.hand).map((group) =>
      group.id === "needs-you" ? { ...group, name: needsName(view.needs) } : group,
    );
  tidy(list, groups);
  list.sends = new Map();
  view.notes.look(
    list.hand.shuts.size
      ? []
      : groups.flatMap(({ shown }) => eachIn(shown, list).filter((ask) => isWritten(ask, list))),
    cx,
  );
  const known = knownIn(view.docs),
    sizes = [];
  // What a row says while it's shut, and how much room that leaves its words.
  const factsOf = (ask) => {
    const now = standsNow(ask, view, sessions),
      { isYours, isAway, isNews, project, who, has } = now,
      // At the edge too, right before since when.
      fits = has && words >= WHOM_AT,
      hasPx = fits ? Math.min(WHOM_MOST, namedPx(has, who)) : 0,
      isWhole = fits && namedPx(has, who) <= WHOM_MOST,
      place = placeIn(ask, by.atWork, Date.now()),
      when = edgeOf(ask, place, isNews), // At the edge, as when a thing shipped is, till the arrow takes its place.
      last = Math.max(WHEN, textPx(when, TEXT)),
      edge = last + 10 + (hasPx ? hasPx + 8 : 0),
      // A small one that's shut says what came of it after its title, where that has a line to itself.
      came =
        isQuiet(ask) && !list.open.has(ask.number) && wordLines(ask.title, LEAD, words - edge, WHOLE).length === 1
          ? answerOf(ask)
          : null,
      // What its heading doesn't say.
      tail = [
        isYours && !project && placeOf(null),
        (ask.stands === "not-doing" || (ask.stands === "answered" && !came) || (OVER.has(ask.stands) && isNews)) &&
          STANDS.get(ask.stands).says,
        isAway && "Put away",
      ].filter(Boolean),
      ends = tail.reduce((sum, one) => sum + textPx(one, TEXT) + 8, edge),
      own = isNews ? (words - ends - NEW - 8) / MEDIUM : words - ends;
    return {
      ...now,
      came,
      stands: place === "waits" ? "waiting" : place === "working" ? (stuckOf(view, ask.by) ?? "working") : null,
      tail,
      hasPx,
      isWhole,
      when,
      last,
      own,
    };
  };
  const row = (ask, t = whole) => {
    const facts = factsOf(ask),
      { isYours, isNew, isNews, stands, tail, who, has, hasPx, when, last, own, came } = facts,
      { id, gone, open, press, settles, inMenu, does, main, behind, under, todos, todoLines, inside } = oneOf(ask, {
        cx,
        t,
        whole,
        view,
        words,
        facts,
        sessions,
        known,
        folds,
      });
    // One you open still has a new one's room, so its lines stay as they are.
    const titled = wordLines(ask.title, LEAD, own, WHOLE),
      lines = [
        ...titled.map((line) => drawnPx(line, LEAD) * (isNew ? MEDIUM : 1)),
        ...todos.map((line) => drawnPx(line, LEAD)),
      ];
    if (t === whole)
      sizes.push({
        ...(stands ? MARKED : { inset: WORDS }),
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
        .line_height(`${LINE}px`)
        .whitespace_nowrap()
        .text_size(LEAD)
        .when(isNew, (e) => e.font_medium())
        .text_color(gone ? t.dim : came || (open && ask.more && !isYours) ? t.muted : t.foreground)
        .child(line),
    );
    const box = h_flex().py(PAD).items_start();
    const el = (gone ? reaching(t, box.id(id)) : pressable(t, id, box, press))
      .when(!gone && settles.length > 0, (e) => e.on_mouse_down("right", (e) => view.menu(inMenu, e)))
      .when(open, (e) =>
        e
          .bg(t.hover)
          // A little into the row over it, so your words have air and still stay where they were, and apart from the row under it.
          .mt(-PAD / 2)
          .pt(PAD * 1.5)
          .mb(PAD),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .relative()
          .pl(WORDS)
          // Its arrow, where its group has one: there while it's open or the pointer is on it.
          .children(
            gone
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
                  standIn(t, stands, Boolean(view.rings?.has(id)))
                    .absolute()
                    .left(STAND)
                    .top(0),
                ]
              : [],
          )
          .child(
            h_flex()
              .items_start()
              .gap(10)
              .child(
                came
                  ? h_flex()
                      .flex_1()
                      .min_w(0)
                      .gap(10)
                      .child(title[0].flex_none())
                      .child(div().h(LINE).line_height(`${LINE}px`).min_w(0).truncate().text_size(LEAD).child(came))
                  : v_flex().flex_1().min_w(0).children(title),
              )
              .child(
                h_flex()
                  .h(LINE)
                  .flex_none()
                  .gap(8)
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
                  .children(isNew ? [unreadDot(t, id)] : isNews ? [div().id(`${id}-read`).w(NEW).flex_none()] : [])
                  .child(
                    h_flex()
                      .relative()
                      .w(last)
                      .h_full()
                      .items_center()
                      .justify_end()
                      .child(div().whitespace_nowrap().child(when)),
                  ),
              ),
          )
          .children(todoLines())
          .children(t.motion.folded(id, open, inside))
          .children(gone ? [behind()] : isYours && does.length ? [main()] : [])
          .children(isYours ? t.motion.folded(`${id}-low`, open && !gone, under) : []),
      );
    return gone ? t.motion.folded(`${id}-gone`, !ask.leaves, () => [el], 0, ask.leaves ? hang : null) : [el];
  };
  // One nobody asked for: a line, quieter than what you did ask for, that opens in Activity.
  const landed = ({ ship, title, went }, t = whole) => {
    const id = `landed-${ship.id}`,
      has = isHq(ship.by) ? null : ship.by,
      when = clock(went), // It's always of today.
      whom = has && words >= WHOM_AT ? called(has) : null;
    if (t === whole)
      sizes.push({
        inset: WORDS,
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
          .gap(8)
          .items_center(),
        () => openActivity(`shipped/${ship.id}`),
      )
        .map(entryMenu(ship, (cx) => putOut(t, cx)))
        .child(div().ml(WORDS).flex_1().min_w(0).truncate().text_size(LEAD).text_color(t.muted).child(title))
        .children(whom ? [div().max_w(WHOM_MOST).flex_none().truncate().text_color(t.dim).child(whom)] : [])
        .child(h_flex().min_w(WHEN).justify_end().flex_none().text_color(t.dim).child(when)),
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
      inset: WORDS,
      lines: [Math.min(words, drawnPx(title, LEAD) + 10 + drawnPx(names, TEXT))],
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
          if (isOpen) list.small.delete(id);
          else list.small.add(id);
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
            .gap(10)
            .child(div().flex_none().text_size(LEAD).text_color(t.muted).child(title))
            .children(isOpen ? [] : [div().min_w(0).truncate().text_color(t.dim).child(names)]),
        )
        .children(when ? [div().pl(10).flex_none().text_color(t.dim).child(when)] : []),
      ...t.motion.folded(name, isOpen, () => small.flatMap((ask) => row(ask))),
    ];
  };
  // One that's shut looks the same until something of this changes. One that needs you shows its answer shut too, and one you let go of folds away with the list.
  const apart = (ask) => {
    if (ask.small) return smalls(ask);
    if (rows && ask.ship)
      return [
        rows.row(t, `landed-${ask.ship.id}`, (t) => v_flex().children(landed(ask, t)), {
          look: JSON.stringify([ask, words]),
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
        look: isShut ? JSON.stringify([ask, says, its?.address, words, view.rings?.has(id)]) : null,
        tall:
          rows.views.has(id) && !rows.isOld(id)
            ? null
            : 2 * PAD + LINE * wordLines(ask.title, LEAD, facts.own, WHOLE).length,
      }),
    ];
  };
  const group = ({ id, name, state, besides, open, side, first, shown, next, left, news, had }) => {
    const by = `asked-group-${id}`,
      shuts = list.hand.shuts.has(id),
      isOpen = shown.length > 0 && !shuts,
      // The ring is for what moves, so with every one of them waiting its turn it's their mark.
      mark = state === "working" && side === open ? "waiting" : state,
      more = () => list.hand.open(id, next === left ? { all: true } : { more: shown.length - first + next }),
      head = h_flex().h(HEAD).flex_none().items_center();
    const press = (cx) => {
      if (isOpen) list.hand.close(id, had());
      else if (shown.length) list.hand.stays(id);
      else if (first) list.hand.open(id);
      else more();
      t.motion.fold(by, !isOpen, cx);
    };
    sizes.push({
      ...MARKED,
      lines: [drawnPx(name, TEXT) * MEDIUM + 8 + drawnPx(String(open), TEXT)],
      titles: 0,
      end: side ? drawnPx(besides(side), TEXT) : 0,
      up: sizes.length ? PAD + APART : PAD,
      low: PAD,
    });
    // On its way shut no more than the window has room for is drawn, so a press answers as fast with hundreds of them as with ten.
    const inSight = shuts ? shown.slice(0, Math.ceil(windowTall() / (LINE + 2 * PAD))) : shown,
      turning =
        isOpen && state === "working" ? inSight.filter((ask) => !ask.settled && factsOf(ask).stands === "working") : [],
      ids = inSight.map(({ number }) => `asked-${number}`),
      dayOf = (i) => (id === ENDED ? dayIn(inSight[i].went, Date.now()) : null);
    const line = (ask, i) => {
      const own = i < first && !ask.small ? (ask.ship ? landed(ask) : row(ask)) : apart(ask),
        day = dayOf(i);
      return [
        ...(day && (!i || dayOf(i - 1) !== day) ? [dayName(day, i)] : []),
        ...(turning.length ? [lay.sized(ids[i], v_flex().children(own))] : own),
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
                div()
                  .w(STAND)
                  .flex_none()
                  .text_color(t.dim)
                  .child(foldArrow(t, by, isOpen)),
              )
              .child(standIn(t, mark, Boolean(view.rings?.has(by))))
              .child(
                h_flex()
                  .ml(MARKED.gap)
                  .flex_1()
                  .min_w(0)
                  .gap(8)
                  .items_center()
                  .child(
                    div()
                      .font_medium()
                      .text_color(state === NEWS ? t.foreground : headColor(t, state))
                      .child(name),
                  )
                  .children(open ? [div().text_color(t.dim).child(figures(open, TEXT))] : []),
              )
              .child(
                h_flex()
                  .flex_none()
                  .gap(8)
                  .items_center()
                  .text_color(t.dim)
                  .children(news && !isOpen && id !== NEWS ? [unreadDot(t, by)] : []) // Open, its rows say it, and one is the new ones' own mark.
                  .children(side ? [besides(side)] : []),
              ),
          )
          .children(
            t.motion.folded(by, isOpen, () => [
              ...inSight.flatMap(line),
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
          ...(mark === "working" ? [{ key: by, mid: HEAD / 2, left: STAND }] : []),
          ...turning.map((ask) => {
            const key = `asked-${ask.number}`;
            return { key, mid: HEAD + PAD + LINE / 2, left: STAND, under: ids.slice(0, ids.indexOf(key)) };
          }),
        ],
      );
    const leaves = shown.every((ask) => ask.leaves);
    return open ? [el()] : t.motion.folded(`${by}-gone`, !leaves, () => [el()], 0, leaves ? hang : null);
  };
  // Nearer to its own rows than to those over it.
  const dayName = (name, i) =>
    h_flex()
      .h(HEAD)
      .mt(i ? DAYS : 0)
      .pl(WORDS)
      .items_center()
      .text_color(t.dim)
      .child(name);
  const lay = view.rings?.lay("asked", t.motion, -APART) ?? Object.assign((_id, el) => el, { sized: (_id, el) => el });
  const all = groups.flatMap(group);
  view.lists?.("asked", () => sizes);
  return section("asked", askedHeading(t, view, { many: openIn(groups) }), v_flex().mt(-PAD).mb(-APART).children(all))
    .on_mouse_move(() => view.held.hold(kept))
    .on_hover((over, cx) => {
      if (over) view.held.hold(kept);
      else {
        view.held.drop();
        if (!areSame(kept, view.requests)) asksFor("the pointer leaving Home's questions", cx);
      }
    });
}
