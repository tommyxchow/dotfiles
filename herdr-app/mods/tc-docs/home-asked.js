// Your requests: what you asked for, with where each stands and what came of it, so nothing you asked is lost track of. HQ or the session
// you asked keeps it, with one command for each change (`activity ask`, bin/activity.mjs). With none kept the section isn't there.
// What waits for you leads it, but for what a card at the top of Home asks already (`requests` in home-page.js). Then comes what changed since you last looked, what's still open, and what was finished today. Every row does the
// same when it's pressed: it unfolds, with what you said and when, all that came of it, and a button for each place it can take you.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { window } from "herdr";
import { ASK_LINKS_MOST } from "./shared/activity.js";
import { figures } from "./shared/figures.js";
import { fileOf, linkName, running } from "./shared/activity-view.js";
import { hung, textButton } from "./shared/buttons.js";
import { clock, day, dayAt, daysAgo } from "./shared/format.js";
import { called, isHq } from "./shared/hq.js";
import { LETTER } from "./shared/choice-letter.js";
import { drawnPx, textPx, wordLines } from "./shared/lines.js";
import { capital } from "./shared/decision.js";
import { linkTip } from "./shared/link-says.js";
import { PICTURE, linkLabels } from "./shared/request-links.js";
import { isOut, outArrow, outAtEnd } from "./shared/outward.js";
import { sentences } from "./shared/gist.js";
import { named, namedLines, namedPx } from "./shared/session-line.js";
import { ROW, TEXT } from "./shared/look.js";
import { foldArrow, shy } from "./shared/motion.js";
import { headColor, stateMark } from "./shared/work-states.js";
import { inProject, placeOf, projectOf } from "./shared/projects.js";
import { rowsIn } from "./shared/row-views.js";
import { tipOn } from "./shared/tip.js";
import { isWorkedOn } from "./shared/at-work.js";
import { askGroup } from "./shared/today.js";
import {
  DID,
  NOT_NEEDED,
  NOT_NOW,
  TURNS,
  checkSays,
  isChecked,
  isPutAway,
  isStarted,
  mayOpen,
  missedSays,
  start,
  startOf,
} from "./shared/request-do.js";
import { pasted, stepList } from "./shared/request-parts.js";
import { draftOf, notesOut } from "./shared/request-notes.js";
import { asksFor } from "./shared/stalls.js";
import { staysShut } from "./shared/stays-shut.js";
import { PEEK, forget, peek, pictureOf } from "./asked-pictures.js";
import { docLink } from "./docs.js";
import { NEW, goTo, heading, pressable, reaching, section, unreadDot } from "./home-parts.js";
import { LEAD, REACH } from "./home-style.js";
import { dressedAs, wornIn } from "./shared/who.js";

// Where an ask can stand, the ones still open first and in the order they matter: its mark, as every session's
// (work-states.js), what the row says, and `came`, how it says when it came to stand there.
const STANDS = new Map(
  Object.entries({
    "needs-you": { mark: "blocked", says: "Needs you", came: "waiting for you since" },
    working: { mark: "working", says: "Being worked on", came: "being worked on since" },
    next: { mark: "next", says: "Not started", came: "not started since" },
    live: { mark: "shipped", says: "Live", came: "live since" },
    done: { mark: "done", says: "Done", came: "done at" },
    answered: { mark: "done", says: "Answered", came: "answered at" },
    "not-doing": { says: "Not doing", came: "turned down at" },
  }),
);
const ORDER = [...STANDS.keys()];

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

// Your requests under where they stand: { id, name, mark, many, had, open, first, shown, next, left, news }, `had` what closing it by hand notes, `open` how many of them you didn't settle
// just now, `mark` what its rows stand at, where its name doesn't say it all, `first` how many a group shows by itself, `next` how many more a press adds, a few at a time, since a list of hundreds takes too
// long to draw while the pointer moves over it, and `news` whether one that isn't shown is new and unread.
// A group starts open when it needs you, holds something you haven't seen, or is at work now, and otherwise it's closed to its name and count.
// `head` is the state whose color its words have, for those that are the agents' groups by another name (`headColor`).
// `hand` is what you opened or closed yourself (`ByHand`), and `firsts` how many each group that starts open shows.
/** @type {{ id: string, name: string, mark: string | null, head?: string }[]} */
export const GROUPS = [
  { id: "needs-you", name: "Needs you", mark: "blocked", head: "blocked" },
  // Finished and answered while you were away. They go under the closed ones once you've been away again.
  { id: "new", name: "New since you looked", mark: "done" },
  { id: "working", name: "Being worked on", mark: "working", head: "working" },
  { id: "waits", name: "Waiting their turn", mark: null }, // Begun or given to a session, and nobody is on it now.
  { id: "next", name: "Not started", mark: null },
  { id: "later", name: "Waits for a date", mark: null }, // Apart, so the count over it is what could be begun now.
  { id: "today", name: "Finished today", mark: "done", head: "done" },
  { id: "answers", name: "Answered today", mark: "done" }, // What you asked and were told, apart from work that's done, to find it again.
  { id: "earlier", name: "Finished earlier", mark: "done" },
];
const ENDED = ["today", "answers", "earlier"],
  STEP = 20;
// One you put away waits for tomorrow, beside what waits for another date.
// Once the sidebar has said who is at work (`atWork`), a request whose session isn't has a group of its own, as a pick has a line.
function groupOf(ask, { looked, atWork = null }, now) {
  if (!ask.settled && isPutAway(ask)) return "later";
  const id = askGroup(ask, now);
  if (id === "working" && atWork && !isWorkedOn(atWork, { by: ask.by, at: ask.at }, now)) return "waits";
  return ENDED.includes(id) && !ask.settled && looked.isNews(ask) ? "new" : id;
}

// What you opened and closed yourself, by group. An open one is { open, more, all, at }, `more` how many past its first few, `all` for one opened
// to its end, which stays so when another joins it. A closed one is { open, had }, what was in it by then (`keyIn`), or nothing at all where it
// starts closed. It holds through a reload, until something new lands in the group: one you closed opens then, and one you opened is as it
// starts again once you've been away. `shuts` has those folding away, drawn as they were till they're gone.
const HAND = "home.groups",
  isKept = (it, now) =>
    it?.open === true ? Number.isFinite(it.at) && it.at <= now : it?.open === false && Array.isArray(it.had);
export class ByHand {
  constructor() {
    this.shuts = new Map();
    try {
      const now = Date.now();
      this.it = new Map((JSON.parse(localStorage.getItem(HAND)) ?? []).filter(([, it]) => isKept(it, now)));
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
const cameTo = (id, ask) => (id === "new" ? ask.at : ask.went),
  keyIn = (id, ask) => `${ask.number} ${cameTo(id, ask)}`;
// A look is saved now and then, so the last one can be from a moment before the press.
const isOver = ({ open, at, had }, id, all, looked) =>
  open
    ? looked.it?.since > at - SAVE_MS && all.some((ask) => cameTo(id, ask) > at)
    : !staysShut(
        had,
        all.map((ask) => keyIn(id, ask)),
      );

export function askedIn(asks, by, firsts, hand = new Map(), now = Date.now()) {
  const { looked } = by,
    late = (a, b) => b.at - a.at,
    isNew = (ask) => looked.isNew(ask),
    // A heading takes about a row's room, so an open group never holds back just one.
    upTo = (n, all) => (all - n <= 1 ? all : n);
  // Each is looked at once, since this runs in every draw and there are hundreds.
  const under = new Map(GROUPS.map(({ id }) => [id, { news: [], rest: [] }]));
  for (const ask of asks) under.get(groupOf(ask, by, now))[looked.isNews(ask) ? "news" : "rest"].push(ask);
  return GROUPS.map((group) => {
    const { news, rest } = under.get(group.id),
      all = [...news.sort(late), ...(ENDED.includes(group.id) ? rest.sort(late) : rest)],
      first = firsts[group.id] ? upTo(firsts[group.id], all.length) : 0,
      was = hand.get(group.id),
      by = was && !isOver(was, group.id, all, looked) ? was : null,
      shown = all.slice(0, by && !by.open ? 0 : by?.all ? all.length : first + (by?.more ?? 0)),
      left = all.length - shown.length;
    return {
      ...group,
      many: all.length,
      had: group.id in firsts ? () => all.map((ask) => keyIn(group.id, ask)) : () => null,
      open: all.filter((ask) => !ask.settled).length,
      put: all.filter((ask) => ask.settled === "later").length, // Still open, though it goes from here.
      first,
      shown,
      next: upTo(Math.min(STEP, left), left),
      left,
      news: all.slice(shown.length).some(isNew),
      isOver: Boolean(was && !by),
    };
  }).filter(({ many }) => many);
}

// How many of them are still to be done, over groups that each count their own. With one of those it would say the same twice.
export function openIn(groups) {
  const some = groups.filter(({ id, open, put }) => open + put && !["new", ...ENDED].includes(id));
  return some.length > 1 ? `${some.reduce((sum, { open, put }) => sum + open + put, 0)} open` : null;
}

// What's open goes with what it was in: a group that has none to fold away any more, and a request that isn't in sight.
function tidy(list, groups) {
  for (const { id, isOver } of groups) if (isOver) list.hand.drop(id);
  const seen = new Map(groups.flatMap(({ shown }) => shown.map((ask) => [ask.number, ask])));
  // One you settled stays open till it has folded away, and is shut where it stands from then on.
  for (const { number, leaves } of seen.values()) if (leaves) list.goes.add(number);
  for (const number of [...list.goes]) {
    if (seen.get(number)?.leaves) continue;
    list.goes.delete(number);
    list.turn(number, false);
  }
  for (const number of [...list.open]) if (!seen.has(number)) list.turn(number, false);
}

// Since when a row stands where it does, or for one that isn't started when you asked, which is what its edge says.
const sinceOf = ({ stands, asked, went }) => (stands === "next" ? asked : went);
// "Asked yesterday at 9:12pm, live since 1:52am", in two halves, since the second goes under the first where both don't fit. What the row's
// edge says already isn't said again, so a time of today is only there, and an older one, whose edge has just the day, has its clock here.
function datesOf(ask) {
  const { stands, asked: from, went } = ask,
    says = `Asked ${dayAt(from)}`,
    { came } = STANDS.get(stands),
    isToday = daysAgo(sinceOf(ask), Date.now()) <= 0;
  if (stands === "next" || !(went - from > 60_000)) return isToday ? [] : [says];
  if (isToday) return [says];
  const sameDay = daysAgo(went, from) === 0;
  return [says, `${sameDay ? came : came.replace(/ at$/, "")} ${sameDay ? clock(went) : dayAt(went)}`];
}

// What you typed for one, once it's sent, and what's left of it where it can't be any more.
const WROTE = "You wrote",
  TYPED_MOST = 4,
  WAITS = "You wrote, and it hasn't gone yet",
  UNSENT = "You wrote this and didn't send it";
const NAME = "Your requests",
  SAYS = "What you asked for in chat, where it stands, and what came of it";
const MARK = 14,
  GAP = 10,
  LINE = 20,
  PAD = 4, // Over and under a row, which makes it as tall as every other list's.
  APART = 8, // Between two groups.
  COPIED_MS = 2000,
  WHOLE = Infinity, // As many lines as it takes.
  BUTTON_MOST = 220,
  BUTTONS_GAP = 8,
  // As wide as the longest time, so the names beside them end in one line too.
  WHEN = textPx("12:00pm", TEXT),
  WHOM_MOST = 220, // Of who has it, or what it waits on. What's cut there is said whole once the row is open.
  WHOM_AT = 440, // With less room than this for a row's words, that waits for a press too.
  READS = 520, // About 75 letters, the longest line that's easy to read.
  READS_LEAST = 260, // Narrower than this beside a picture, the words go over it.
  BESIDE = 24,
  SAID_MOST = 8, // Of your own words. A dictated ask is three to six.
  NARROW_LETTER = 4, // Narrower than a letter is on average in any text.
  LINES_MOST = 4, // What came of one shows whole up to here, which the longest so far (12/24) needs beside a picture in a narrow pane.
  MEDIUM = 1.06; // How much wider a new one's title is than the weight the lines are measured in.

// What came of it, each sentence from a line of its own, in the lines it takes, and whether that's all of it. Every line is as far from the
// next, or one that starts a sentence reads as further away than one that wraps.
function cameOf(more, room, whole, most = LINES_MOST) {
  const all = sentences(more).map((one) => wordLines(one, LEAD, room, WHOLE));
  if (whole || all.flat().length <= most) return { paragraphs: all, all: true };
  const shown = [];
  for (const lines of all) {
    if (shown.flat().length + lines.length > most) break;
    shown.push(lines);
  }
  return { paragraphs: shown.length ? shown : [wordLines(sentences(more)[0], LEAD, room, most)], all: false };
}

// Whether what was held under the pointer is what's there now, so letting go of it has nothing to draw.
export const areSame = (held, now) => held.length === now.length && held.every((ask, i) => ask === now[i]);

// What you said with your own breaks kept, and whether that's all of it: the first lines as they're cut, or each paragraph whole, which Herdr
// wraps by itself. Finding where each line of a long one ends takes most of what a draw may, so only what can show is measured.
function saidOf(said, room, whole) {
  const all = said
    .split("\n")
    .map((one) => one.trim())
    .filter(Boolean);
  if (whole) return { lines: all, all: true };
  const most = Math.ceil(((SAID_MOST + 1) * room) / NARROW_LETTER),
    lines = [];
  let isCut = false;
  for (const one of all) {
    if (lines.length > SAID_MOST) break;
    lines.push(...wordLines(one.slice(0, most), LEAD, room, SAID_MOST + 1 - lines.length));
    if (one.length > most) isCut = true;
  }
  if (!isCut && lines.length <= SAID_MOST) return { lines, all: true };
  const shown = lines.slice(0, SAID_MOST),
    last = shown.pop().replace(/[\s,.;:…]+$/, "");
  return { lines: [...shown, ...wordLines(`${last}…`, LEAD, room, 1)], all: false };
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
    // None hops to another group under the pointer.
    working = view.needs?.atWork && !view.needs.stale ? view.needs.atWork.join("\n") : null,
    names = view.rest ? view.rest.keep("asked-at-work", working) : working,
    by = { looked, atWork: names === null ? null : new Set(names.split("\n")) },
    t = whole,
    moves = (id) => t.motion.folds.has(id) || Boolean(rows?.views.get(id)?.motion.folds.has(id)),
    kept = view.held.asks ?? view.requests,
    // Pressed here or in the Inbox, a row goes the same way.
    folds = (ask) => (cx) => {
      for (const part of [`asked-${ask.number}`, `asked-group-${groupOf(ask, by, Date.now())}`])
        whole.motion.fold(`${part}-gone`, false, cx);
    },
    asks = list.settled.over(kept, view.requests, (number) => t.motion.folds.has(`asked-${number}-gone`));
  list.settled.look(view.cx, folds);
  if (!asks.length) return null;
  for (const id of [...list.hand.shuts.keys()]) if (!t.motion.folds.has(`asked-group-${id}`)) list.hand.closed(id);
  for (const number of [...list.whole])
    if (!list.open.has(number) && !moves(`asked-${number}`)) list.whole.delete(number);
  const hang = { left: REACH, width: at.main, right: REACH }, // So one keeps its background's sides as it folds away.
    words = at.main - MARK - GAP,
    sessions = running(),
    groups = askedIn(asks, by, at.rows.asked, list.hand);
  tidy(list, groups);
  list.sends = new Map();
  const isWritten = (ask) =>
    ask.stands === "needs-you" && !ask.settled && list.open.has(ask.number) && !isPutAway(ask) && !list.hand.shuts.size;
  view.notes.look(
    groups.flatMap(({ shown }) => shown.filter(isWritten)),
    cx,
  );
  // What a link is called, by the page's own rule for docs. Only the docs whose paths are as long are compared, since each unfolded row asks again in every draw.
  const known = (link) => {
    if (/^https?:/i.test(link)) return { name: linkName(link) };
    const file = fileOf(link),
      near = view.docs?.filter(({ path }) => path.length === file.length) ?? [],
      path = docLink(
        file,
        file,
        near.map((doc) => doc.path),
      ),
      doc = path && near.find((one) => one.path === path);
    return { name: doc?.title ?? linkName(file) };
  };
  const sizes = [];
  // What a row says while it's shut, and how much room that leaves its words.
  const factsOf = (ask) => {
    const gone = ask.settled,
      isAway = !gone && isPutAway(ask),
      isYours = ask.stands === "needs-you" && !isAway,
      check = !gone && isChecked(ask) ? (view.needs?.checks?.[ask.number] ?? {}) : null, // You did your part.
      isNew = looked.isNew(ask),
      its = sessions.get(ask.by),
      project = projectOf({ name: ask.by }),
      whom = ask.stands === "working" && ask.by && !check ? called(ask.by, its?.address) : null, // The only ones that say who.
      // What its heading doesn't say.
      tail = [
        isYours && !project && placeOf(null),
        (ask.stands === "not-doing" ||
          groupOf(ask, by, Date.now()) === "new" ||
          (ask.stands === "answered" && daysAgo(ask.went, Date.now()) > 0)) &&
          STANDS.get(ask.stands).says,
        isAway && "Put away",
      ].filter(Boolean),
      waits =
        ask.stands === "next" &&
        ask.questions?.length > 0 &&
        `after question${ask.questions.length > 1 ? "s" : ""} ${ask.questions.join(" and ")}`,
      where = inProject(project),
      who = whom
        ? [
            {
              name: whom,
              app:
                dressedAs(its?.program, its?.address) ?? wornIn(view.log.apps?.names.get(ask.by.toLowerCase()), ask.by),
            },
          ]
        : [],
      has = check ? checkSays(check) : whom ? [whom, where].filter(Boolean).join(" ") : waits && capital(waits),
      // At the edge too, right before since when.
      fits = has && words >= WHOM_AT,
      hasPx = fits ? Math.min(WHOM_MOST, namedPx(has, who)) : 0,
      isWhole = fits && namedPx(has, who) <= WHOM_MOST,
      when = day(sinceOf(ask)); // At the edge, as when a thing shipped is, till the arrow takes its place.
    const isNews = looked.isNews(ask),
      last = Math.max(WHEN, textPx(when, TEXT)),
      ends = tail.reduce((sum, one) => sum + textPx(one, TEXT) + 8, last + 10 + (hasPx ? hasPx + 8 : 0)),
      own = isNews ? (words - ends - NEW - 8) / MEDIUM : words - ends;
    return {
      isYours,
      isAway,
      check,
      isNew,
      isNews,
      its,
      project,
      whom,
      tail,
      waits,
      who,
      has,
      hasPx,
      isWhole,
      when,
      last,
      own,
    };
  };
  const row = (ask, t = whole) => {
    const {
        isYours,
        isAway,
        check,
        isNew,
        isNews,
        its,
        project,
        whom,
        tail,
        waits,
        who,
        has,
        hasPx,
        isWhole,
        when,
        last,
        own,
      } = factsOf(ask),
      id = `asked-${ask.number}`,
      gone = ask.settled,
      open = list.open.has(ask.number),
      draft = isYours && !gone ? view.notes.wordsOf(ask).replace(/\s+/g, " ") : "",
      links = ask.links.slice(0, ASK_LINKS_MOST);
    const press = (cx) => {
      if (!open) {
        looked.open(ask);
        links.forEach(forget);
      }
      turn(!open, cx);
    };
    // What it says and what you can do with it are over and under its main button, so they fold together.
    const turn = (on, cx) => {
      list.turn(ask.number, on);
      if (on) view.notes.opens(ask);
      for (const part of [id, `${id}-low`]) t.motion.fold(part, on, cx);
    };
    // Nobody is on these two yet, so you can take one off the list yourself.
    // With `box`, what its note box shows goes along: for a button beside that, and not for one in the menu of a right-click.
    const settling = (as, box) => (cx) => {
      // It's drawn in the list from here on, which hasn't seen how tall it is.
      if (open && isYours) {
        whole.motion.sizes.set(`${id}-low`, t.motion.sizes.get(`${id}-low`));
        whole.motion.fold(`${id}-low`, false, cx);
      }
      list.settled.settle(ask, as, cx, folds(ask), box);
      cx.notify();
    };
    const undo = (cx) => {
      if (list.settled.undo(ask, cx) && open && isYours) t.motion.fold(`${id}-low`, true, cx);
    };
    // On the page, since the row's own view and its timers go once it's settled or the group folds.
    const onList = (press) => (t === whole ? press : () => view.onPage(press));
    const settle = (as) => ({ action: onList(settling(as, view.notes)), inMenu: onList(settling(as, null)) });
    if (open && isYours) list.sends.set(ask.number, settling("did", view.notes));
    const drop = { id: `${id}-drop`, label: NOT_NEEDED, ...settle("dropped") },
      done = { id: `${id}-done`, label: "Mark as done", ...settle("done") },
      did = { id: `${id}-did`, label: DID, ...settle("did") };
    const settles = isAway
      ? [
          {
            id: `${id}-back`,
            label: "Bring back",
            action: onList((cx) => (list.settled.bringBack(ask), cx.notify())),
          },
          drop,
        ]
      : isYours
        ? [did, { id: `${id}-later`, label: NOT_NOW, ...settle("later"), tip: "Back tomorrow" }, drop]
        : check && check.who === null
          ? [done] // With nobody there to check it, you can say yourself that it's right.
          : ask.stands === "next"
            ? [drop, done]
            : [];
    const inMenu = settles.map(({ action, inMenu = action, ...one }) => ({ ...one, action: inMenu }));
    // `what` is its own words, or a link that isn't opened.
    const copiesOf = (what) =>
      onList((cx) => {
        cx.write_to_clipboard(what);
        list.copied = `${ask.number} ${what}`;
        cx.notify();
        cx.timer.after(COPIED_MS, (cx) => {
          if (list.copied === `${ask.number} ${what}`) list.copied = null;
          cx.notify();
        });
      });
    const isCopied = (what) => list.copied === `${ask.number} ${what}`,
      copies = copiesOf(ask.copy);
    // What you do about one that needs you, the likeliest first, as in the Inbox (tc-side/request-rows.js): one press starts it, and then it's
    // the one that says you did it.
    const first = isYours && !gone ? startOf(ask) : null,
      isOn = Boolean(first) && isStarted(ask);
    const begin = onList((cx) => {
      start(ask);
      looked.open(ask);
      if (!open) turn(true, cx);
      if (ask.copy) copies(cx);
      if (first.page) view.follow(first.page, cx);
      cx.notify();
      cx.timer.after(TURNS, (cx) => cx.notify());
    });
    const wasCopied = isCopied(ask.copy);
    const steps = () => {
      const labels = linkLabels(
          links,
          links.map((link) => known(link).name),
        ),
        own = its && !isHq(its) ? its : null,
        // With nothing else to press, only HQ knows what it's about.
        session = own ?? (links.length || ask.copy ? null : [...sessions.values()].find((one) => isHq(one)));
      return [
        ...(isOn ? [did] : []),
        ...(first && !isOn
          ? [
              {
                id: `${id}-start`,
                label: wasCopied ? "Copied" : first.label,
                usual: first.label,
                tip: first.tip,
                out: Boolean(first.page),
                action: begin,
              },
            ]
          : []),
        ...(ask.copy && isOn
          ? [{ id: `${id}-copy`, label: wasCopied ? "Copied" : "Copy again", usual: "Copy again", action: copies }]
          : []),
        ...links.flatMap((link, i) =>
          link === first?.page && !isOn
            ? []
            : [
                {
                  id: `${id}-link-${i}`,
                  label: !mayOpen(link)
                    ? isCopied(link)
                      ? "Copied"
                      : "Copy its address"
                    : link === first?.page
                      ? `Open ${linkName(link)}`
                      : labels[i],
                  tip: linkTip(t, link),
                  out: isOut(link) && mayOpen(link),
                  action: (cx) => (mayOpen(link) ? view.follow(link, cx) : copiesOf(link)(cx)),
                },
              ],
        ),
        ...(session
          ? [
              {
                id: `${id}-session`,
                label: own ? "Go to session" : "Go to HQ",
                tip: own ? `Go to ${whom ?? called(ask.by, own.address)}` : null,
                action: () => goTo(session.address),
              },
            ]
          : []),
      ];
    };
    const asButton = ({ id, label, usual = null, tip = null, out = false, action }, quiet) =>
      textButton(id, div().min_w(0).truncate().text_ellipsis_middle().child(label), t, action, null, quiet)
        .max_w(Math.min(words, BUTTON_MOST + (usual ? 40 : 0)))
        // As wide while it says "Copied", so what's beside it stays put.
        .when(Boolean(usual), (e) => e.min_w(textPx(usual, TEXT) + (out ? 40 : 24)).justify_center())
        .children(out ? [outArrow(t)] : [])
        .map(tipOn(t, id, tip === label ? null : tip));
    const all = isYours && !gone ? steps() : [],
      // Where there's more to press, the session is in the quiet line under it, or it would wrap there by itself.
      session = all.slice(1).find((one) => one.id === `${id}-session`),
      does = all.filter((one) => one !== session);
    // In the place of the buttons, so it's in sight where you pressed one, however short the pane is: what's over it stays as it is till it goes.
    const taken = () =>
      h_flex()
        .id(`${id}-taken`)
        .w_full()
        .h(ROW)
        .gap(BUTTONS_GAP)
        .items_center()
        .child(div().min_w(0).truncate().text_color(t.muted).child(ask.says))
        .children(
          ask.leaves
            ? []
            : [textButton(`${id}-undo`, "Undo", t, undo).on_hover((over) => list.settled.rests(ask, over))],
        );
    // Your words, to read over while you can still take them back.
    const typedLines = gone && ask.typed ? ask.typed.split("\n") : [],
      typed = typedLines.slice(0, TYPED_MOST).map((line, i) =>
        div()
          .id(`${id}-typed-${i}`)
          .max_w(READS)
          .line_height(`${LINE}px`)
          .text_size(LEAD)
          .text_color(t.muted)
          .child(`${line || "\u00a0"}${i === TYPED_MOST - 1 && typedLines.length > TYPED_MOST ? " …" : ""}`),
      );
    // The likeliest is there with the row shut too.
    const main = () =>
      h_flex()
        .w_full()
        .flex_wrap()
        .gap(BUTTONS_GAP)
        .pt(BUTTONS_GAP)
        .pb(4)
        .children((open ? does : does.slice(0, 1)).map((one, i) => asButton(one, i > 0)))
        .children(
          // It goes only from its box, which a press on the row opens.
          draft && !open
            ? [
                h_flex()
                  .id(`${id}-draft`)
                  .relative()
                  .top(1) // The button beside it has its words this much lower.
                  .h(ROW)
                  .flex_1()
                  .min_w(0)
                  .items_center()
                  .child(div().min_w(0).truncate().text_color(t.muted).child(`Unsent note: ${draft}`)),
              ]
            : [],
        );
    const rest = () =>
      h_flex()
        .flex_wrap()
        .gap(BUTTONS_GAP)
        .pb(4)
        .children(
          [...settles, session]
            .filter((one) => one && !(isOn && one === did))
            .map((one, i) => (i ? asButton(one, true) : hung(asButton(one, true)))),
        );
    // As tall as a question's, and as wide as what's over it.
    const noteBox = () =>
      view.notes
        .box(t, id, ask, onList, {
          padX: 8,
          padY: (ROW - 2 - LINE) / 2,
          gap: 10,
          line: LINE,
          mark: LETTER.box,
        })
        .max_w(READS)
        .mt(4)
        .mb(4);
    const written = () => {
      const { note } = ask,
        said = [
          ...notesOut()
            .filter(({ number }) => number === ask.number)
            .map(({ words }) => [WAITS, words]),
          ...(note ? [[WROTE, note.words]] : []),
          ...(!isYours && draftOf(ask.number) ? [[UNSENT, draftOf(ask.number)]] : []),
        ];
      return said.map(([says, words], i) =>
        v_flex()
          .id(`${id}-wrote-${i}`)
          .pt(8)
          .max_w(READS)
          .line_height(`${LINE}px`)
          .child(div().text_color(t.dim).child(says))
          .children(
            words.split("\n").map((line) =>
              div()
                .text_size(LEAD)
                .text_color(t.muted)
                .child(line || "\u00a0"),
            ),
          ),
      );
    };
    const buttons = (shown) => {
      if (isYours) return []; // They're under it, in sight with the row shut too.
      const found = links.map(known),
        labels = linkLabels(
          links,
          found.map(({ name }) => name),
        );
      const own = its && !isHq(its) ? its : null; // HQ keeps this list, and has nothing more to say about it.
      const to = links.flatMap((link, i) => {
        if (link === shown) return []; // It's in sight.
        const name = `${id}-link-${i}`,
          says = linkTip(t, link),
          opens = !ask.did || mayOpen(link), // The same as while it needed you.
          out = isOut(link) && opens;
        const button = textButton(
          name,
          div()
            .min_w(0)
            .truncate()
            .text_ellipsis_middle()
            .child(opens ? labels[i] : "Copy its address"),
          t,
          (cx) => (opens ? view.follow(link, cx) : cx.write_to_clipboard(link)),
          null,
          true,
        )
          .max_w(Math.min(words, BUTTON_MOST))
          .children(out ? [outArrow(t)] : [])
          .map(tipOn(t, name, says));
        return [{ button, out }];
      });
      const here = to.filter(({ out }) => !out),
        away = to.filter(({ out }) => out),
        leaves = away.map(({ button }) => button);
      const stays = [
        ...(ask.copy
          ? [
              // As wide as "Copied", so what's beside it stays put.
              textButton(`${id}-copy`, isCopied(ask.copy) ? "Copied" : "Copy", t, copies)
                .min_w(textPx("Copied", TEXT) * MEDIUM + 22)
                .justify_center(),
            ]
          : []),
        ...here.map(({ button }) => button),
        ...(own
          ? [
              textButton(`${id}-session`, "Go to session", t, () => goTo(own.address), null, true).map(
                tipOn(t, `${id}-session`, `Go to ${whom ?? called(ask.by, own.address)}`),
              ),
            ]
          : []),
      ];
      // First on the row with no fill, its words start where the row's do.
      const near = [
          ...stays,
          ...settles.filter((one) => isAway || one !== settles[1]).map((one) => asButton(one, true)),
        ],
        lead = near.length ? near : leaves;
      if (lead.length && !ask.copy) lead[0] = hung(lead[0]);
      return outAtEnd(near, leaves, BUTTONS_GAP, BUTTONS_GAP);
    };
    // What came of it is what you opened the row for, so that's the bright part and your own words step back.
    // What came of one starts with the line that matters. What you have to do is all of it.
    const cameLines = ({ paragraphs }, bright) =>
      paragraphs.flatMap((lines, i) =>
        lines.map((line) =>
          div()
            .h(LINE)
            .line_height(`${LINE}px`)
            .whitespace_nowrap()
            .text_size(LEAD)
            .text_color(gone ? t.dim : bright && (!i || isYours) ? t.foreground : t.muted)
            .child(line),
        ),
      );
    // The lines of it past the first `from`, which a row that needs you shows closed too.
    const more = missedSays(ask);
    const showAll = (name) =>
      h_flex().child(hung(textButton(`${id}-${name}`, "Show all", t, () => list.all(ask.number), null, true)));
    // `cut` is whether what's over it, your own words, isn't all there either, since one press shows all of both.
    const came = (room, { from = 0, cut = false } = {}) => {
      const it = cameOf(more, room, list.whole.has(ask.number));
      return [...cameLines(it, true).slice(from), ...(it.all && !cut ? [] : [showAll("all")])];
    };
    const yourWords = ({ lines }, room) =>
      v_flex()
        .id(`${id}-said`)
        .w(room)
        .line_height(`${LINE}px`)
        .child(
          div()
            .text_color(t.dim)
            .child(`You said ${dayAt(ask.asked)}`),
        )
        .children(lines.map((line) => div().text_size(LEAD).text_color(t.foreground).child(line)));
    // On one that needs you they come after its buttons, or opening it would push down the one you're about to press.
    const yoursUnder = () => {
      const your = saidOf(ask.said, todoRoom, list.whole.has(ask.number));
      return v_flex()
        .pt(4)
        .pb(8)
        .child(yourWords(your, todoRoom))
        .children(your.all ? [] : [showAll("said-all")]);
    };
    // What you have to do never waits for a press.
    const todoRoom = Math.min(READS, words),
      todo = isYours && more ? cameOf(more, todoRoom, false, 2) : { paragraphs: [] },
      todos = todo.paragraphs.flat();
    const inside = () => {
      const picture = links.find((link) => PICTURE.test(link)),
        found = picture && pictureOf(picture, cx),
        shown = found === null ? undefined : picture, // One that can't be drawn keeps its button.
        beside = Boolean(shown) && words - PEEK - BESIDE >= READS_LEAST,
        room = Math.min(READS, beside ? words - PEEK - BESIDE : words),
        all = gone ? [] : buttons(shown),
        your = ask.said && !isYours ? saidOf(ask.said, room, list.whole.has(ask.number)) : null,
        cut = Boolean(your) && !your.all,
        hasCome = Boolean(ask.more) && !isYours,
        // Over your words is when you said them.
        dates = [...datesOf(ask).slice(ask.said ? 1 : 0), ...(has && !isWhole ? [waits || `with ${has}`] : [])],
        said = dates.length || ask.said || ask.more || all.length || shown ? dates : [`Asked ${dayAt(ask.asked)}`], // So a press always shows something.
        line = capital(said.join(", ")),
        see = shown && peek(t, `${id}-picture`, shown, found);
      return [
        ...(todos.length ? came(todoRoom, { from: todos.length }) : []),
        // Once you've settled it these are behind you, and quieter than what its line says.
        ...[
          isYours && ask.steps && stepList(t, id, ask.steps, { tall: LINE, size: LEAD }),
          isYours && ask.copy && pasted(t, id, ask.copy, { tall: LINE }),
        ].flatMap((el) => (el ? [el.max_w(READS).when(Boolean(gone), (e) => e.opacity(0.5))] : [])),
        h_flex()
          .items_start()
          .gap(BESIDE)
          .pt(isYours ? 6 : 4)
          .pb(4)
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .children(your ? [yourWords(your, room)] : [])
              .children(cut && !hasCome ? [showAll("said-all")] : [])
              .children(
                hasCome
                  ? [
                      v_flex()
                        .when(Boolean(your), (e) => e.pt(8))
                        .children(came(room, { cut })),
                    ]
                  : [],
              )
              .when(said.length > 0, (e) =>
                e.child(
                  v_flex()
                    .when(hasCome || Boolean(your), (e) => e.pt(8))
                    .line_height(`${LINE}px`)
                    .text_color(t.dim)
                    .children(
                      (namedPx(line, who) <= room ? [line] : said.map(capital)).map((one) => namedLines(t, one, who)),
                    ),
                ),
              )
              .children(written())
              .when(Boolean(see) && !beside, (e) => e.child(h_flex().pt(12).child(see)))
              .when(all.length > 0, (e) =>
                e.child(
                  h_flex()
                    .w_full()
                    .flex_wrap()
                    .gap(BUTTONS_GAP)
                    .pt(isYours || ask.copy ? 12 : 4) // Words with no fill have a button's height around them already.
                    .children(all),
                ),
              ),
          )
          .when(beside, (e) => e.child(see)),
      ];
    };
    // One you open still has a new one's room, so its lines stay as they are.
    const titled = wordLines(ask.title, LEAD, own, WHOLE),
      lines = [
        ...titled.map((line) => drawnPx(line, LEAD) * (isNew ? MEDIUM : 1)),
        ...todos.map((line) => drawnPx(line, LEAD)),
      ];
    if (t === whole)
      sizes.push({
        inset: MARK + GAP,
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
        .text_color(gone ? t.dim : open && ask.more && !isYours ? t.muted : t.foreground)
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
          .pl(MARK + GAP)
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
          .child(
            h_flex()
              .items_start()
              .gap(10)
              .child(v_flex().flex_1().min_w(0).children(title))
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
          .children(cameLines(open && todos.length ? cameOf(more, todoRoom, true) : todo, open).slice(0, todos.length))
          .children(t.motion.folded(id, open, inside))
          .children(
            gone
              ? [v_flex().pt(BUTTONS_GAP).pb(4).child(taken()).children(typed)]
              : isYours && does.length
                ? [main()]
                : [],
          )
          .children(
            isYours
              ? t.motion.folded(`${id}-low`, open && !gone, () => [
                  rest(),
                  noteBox(),
                  ...(ask.said ? [yoursUnder()] : []),
                ])
              : [],
          ),
      );
    return gone ? t.motion.folded(`${id}-gone`, !ask.leaves, () => [el], 0, ask.leaves ? hang : null) : [el];
  };
  // One that's shut looks the same until something of this changes. One that needs you shows its answer shut too, and one you let go of folds away with the list.
  const apart = (ask) => {
    if (!rows || ask.settled || ask.stands === "needs-you") return row(ask);
    const id = `asked-${ask.number}`,
      facts = factsOf(ask),
      { its, ...says } = facts,
      isShut = !list.open.has(ask.number) && !moves(id);
    return [
      rows.row(t, id, (t) => v_flex().children(row(ask, t)), {
        look: isShut ? JSON.stringify([ask, says, its?.address, words]) : null,
        tall:
          rows.views.has(id) && !rows.isOld(id)
            ? null
            : 2 * PAD + LINE * wordLines(ask.title, LEAD, facts.own, WHOLE).length,
      }),
    ];
  };
  const group = ({ id, name, mark, head: state = undefined, open, first, shown, next, left, news, had }) => {
    const by = `asked-group-${id}`,
      turns = mark === "working",
      isDrawn = turns && Boolean(view.rings?.has(by)),
      isOpen = shown.length > 0 && !list.hand.shuts.has(id),
      more = () => list.hand.open(id, next === left ? { all: true } : { more: shown.length - first + next }),
      head = h_flex()
        .h(LINE + 2 * PAD)
        .flex_none()
        .gap(GAP)
        .items_center();
    const press = (cx) => {
      if (isOpen) list.hand.close(id, had());
      else if (shown.length) list.hand.stays(id);
      else if (first) list.hand.open(id);
      else more();
      t.motion.fold(by, !isOpen, cx);
    };
    sizes.push({
      mark: true,
      lines: [drawnPx(name, TEXT) * MEDIUM + 8 + drawnPx(String(open), TEXT)],
      titles: 0,
      up: sizes.length ? PAD + APART : PAD,
      low: PAD,
    });
    const el = () =>
      lay(
        by,
        v_flex()
          .pb(APART)
          .child(
            pressable(t, by, head, press)
              .child(
                div()
                  .flex_none()
                  .text_color(t.dim)
                  .child(foldArrow(t, by, isOpen)),
              )
              .child(
                h_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(8)
                  .items_center()
                  .child(
                    div()
                      .font_medium()
                      .text_color(state ? headColor(t, state) : t.muted)
                      .child(name),
                  )
                  .children(open ? [div().text_color(t.dim).child(figures(open, TEXT))] : []),
              )
              .children(news && !isOpen ? [unreadDot(t, by)] : []) // Open, its rows say it.
              .children(
                mark
                  ? [
                      h_flex()
                        .size(MARK)
                        .flex_none()
                        .items_center()
                        .justify_center()
                        .children(isDrawn ? [] : [stateMark(t, mark, "held")]),
                    ]
                  : [],
              ),
          )
          .children(
            t.motion.folded(by, isOpen, () => [
              ...shown.slice(0, first).flatMap((ask) => row(ask)),
              ...shown.slice(first).flatMap(apart),
              ...(next > 0
                ? [
                    h_flex()
                      .pl(MARK + GAP)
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
        turns ? { key: by, mid: LINE / 2 + PAD } : null,
      );
    const leaves = shown.every((ask) => ask.leaves);
    return open ? [el()] : t.motion.folded(`${by}-gone`, !leaves, () => [el()], 0, leaves ? hang : null);
  };
  const lay = view.rings?.lay("asked", t.motion, -APART) ?? ((_id, el) => el);
  const all = groups.flatMap(group);
  view.lists?.("asked", () => sizes);
  return section(
    "asked",
    div()
      .id("asked-heading")
      .self_start()
      .max_w_full()
      .map(tipOn(t, "asked-heading", SAYS))
      .child(heading(t, "asked", NAME, openIn(groups))),
    v_flex().mt(-PAD).mb(-APART).children(all),
  )
    .on_mouse_move(() => view.held.hold(kept))
    .on_hover((over, cx) => {
      if (over) view.held.hold(kept);
      else {
        view.held.drop();
        if (!areSame(kept, view.requests)) asksFor("the pointer leaving Home's questions", cx);
      }
    });
}
