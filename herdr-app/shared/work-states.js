// The six states work can be in, with one name and one mark each, the same in the sidebar, its hover
// card, the Home page and HQ's status. The list is the order they matter in.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { clock, day, dayAt, daysAgo, duration } from "./format.js";
import { lookOf } from "./look.js";

const OWN = "mods/tc-side";
// Herdr's own spinner.svg with room around it. The edges of a turning icon pick up specks of the one Herdr keeps beside it, so the drawing is
// larger than the ring's box, which cuts them off. Herdr turns it in ten steps a second, so a slower turn has smaller ones. A `loop`, which goes
// faster, draws the whole panel at each step (Herdr 0.1.21).
export const RING = 12;
const TURN = 1200,
  ACROSS = 22 / 40; // The ring's part of the drawing (ring.svg).
// It at any size, in a box `px` wide, which it fills. `held` is as it stands while what turns it moves.
export function turningRing(color, px = RING, held = false) {
  const drawn = 2 * Math.floor(px / ACROSS / 2);
  return div()
    .relative()
    .size(px)
    .flex_none()
    .overflow_hidden()
    .child(
      svg(`${OWN}/ring.svg`)
        .absolute()
        .top((px - drawn) / 2)
        .left((px - drawn) / 2)
        .size(drawn)
        .text_color(color)
        .when(!held, (el) => el.spin(TURN)),
    );
}
export const WORK_STATES = [
  {
    id: "blocked",
    name: "Needs you",
    color: (t) => t.needs_words,
    draw: (color, t) => div().size(lookOf(t).dot).flex_none().rounded_full().bg(color),
  },
  { id: "wrong", name: "Went wrong", color: (t) => t.wrong, icon: `${OWN}/circle-x.svg` },
  {
    id: "working",
    name: "Working",
    color: (t) => t.working,
    // One icon for it everywhere (461a, 12/26), so where it can't turn it's the same ring, holding still. A list or a board that can turns it over
    // the row, since a ring that stands still looks stuck ("the spinners on the homepage are frozen", Tommy, 12/25).
    draw: (color, _t, still, px) => turningRing(color, px, still),
  },
  { id: "waiting", name: "Waiting", color: (t) => t.waiting, icon: `${OWN}/circle-dots.svg` },
  {
    id: "next",
    name: "Up next",
    color: (t) => t.dim,
    draw: (color) => div().size(8).flex_none().rounded_full().border_1().border_color(color),
  },
  { id: "shipped", name: "Shipped", color: (t) => t.finished, icon: "mods/tc-docs/rocket.svg" },
];
// What a row says of an agent with no steps, and a card of any: the six, a finished turn, and one at rest.
// At rest once you've seen it, with nothing asked of you. It isn't "Done", as its work can still be partway, nor "Nothing for you", as
// only its own words can say that of a plain session.
const ENDED = { done: "Finished", idle: "Nothing new" };
export const stateName = (id) => ENDED[id] ?? byId.get(id)?.name;
// The numbers of the heading over a group of agents, by the state of each in it: { count, waits }. Working counts only those at work, so "Working 7"
// never stands over two rings, and beside that how many wait there still awake (tc-side/nods.js). One that just finished keeps its place
// under Working or Waiting for a moment (calm-order.js) and one that hasn't begun yet stands under Working, and neither is counted. A count with
// nothing in it is null, since "Working 0" says less than no number.
export const COUNTS_ITS_OWN = new Set(["working", "waiting"]);
export function headed(group, states) {
  const those = (state) => states.filter((one) => one === state).length;
  return {
    count: COUNTS_ITS_OWN.has(group) ? those(group) || null : states.length,
    waits: group === "working" ? those("waiting") : 0,
  };
}
// A check says something is done or passed, like a finished turn or a CI run. That it's live is the rocket, and on the five steps a check in a disc
// on the last of them (steps-view.js), which no turn that only finished has.
// It's a step quieter than Shipped, since what went live is what's worth noticing (464a, 12/26).
const DONE = { color: (t) => lookOf(t).steps.done, icon: "mods/tc-docs/check.svg" };
const byId = new Map(WORK_STATES.map((state) => [state.id, state]));
// The state with its time as one phrase, for a tooltip: "Working for 23 minutes", "Needs you since 11:20pm", "Finished 5 minutes ago".
// `since` is when it got that way. What's up next or shipped, a state under a minute old, and one whose time isn't known, is only its name.
const agoOf = (at, now) => (now - at < 60_000 ? "just now" : `${duration(now - at, { words: true })} ago`),
  lasts = (at, now) => (now - at < 60_000 ? "" : `for ${duration(now - at, { words: true })}`);
const sinceThen = (at, now) => `since ${now - at < 12 * 3_600_000 ? clock(at) : day(at, { now, within: true })}`;
const TIMED = {
  working: lasts,
  waiting: lasts,
  idle: sinceThen,
  done: agoOf,
  wrong: agoOf,
  blocked: sinceThen,
}; // The clock past midnight too, where "yesterday" would sound long ago.
export function stateSaid(id, { since = null } = {}, now = Date.now()) {
  return [stateName(id), since && TIMED[id]?.(since, now)].filter(Boolean).join(" ");
}
// The same as the sentence an agent's card has room for: "Finished at 10:18am, 12 minutes ago, after 1h 5m of work", "Working since 9:50am".
// `worked` is how long it was at work before it stopped, and `shippedAt` when its work went live, which a later turn doesn't move. Null
// where the time isn't known.
const OVER = new Set(["done", "shipped", "wrong"]);
export function timeSaid(id, { since = null, worked = null, shippedAt = null } = {}, now = Date.now()) {
  const at = id === "shipped" ? shippedAt : since;
  if (!at || !(TIMED[id] || id === "shipped")) return null;
  const today = daysAgo(at, now) <= 0,
    when = today ? clock(at) : dayAt(at, { now });
  if (!OVER.has(id)) return `${stateName(id)} since ${when}`;
  return [
    `${stateName(id)} ${today ? "at " : ""}${when}`,
    agoOf(at, now),
    id === "done" && worked >= 60_000 && `after ${duration(worked)} of work`,
  ]
    .filter(Boolean)
    .join(", ");
}
// The groups agents stand in wherever they're listed by state, from the top. One that has waited for CI or a command of its own till it
// fell asleep is neither at work nor finished, so it has a group between those two.
export const GROUPS = ["blocked", "wrong", "working", "waiting", "done", "idle"];
export const groupOf = (status) => (GROUPS.includes(status) ? status : "idle");
// The one of several states that says where they all stand, like a session's and its helpers'.
export const highest = (states) =>
  states.reduce((top, one) => (GROUPS.indexOf(groupOf(one)) < GROUPS.indexOf(groupOf(top)) ? one : top), "idle");
// The words of a group's heading, in the color of its state, so each is known before it's read (Tommy, 12/25: "it's all gray, so it looks almost the
// same"). Yellow and green have a deeper one for words, since the marks' own are 3:1 in light. Its count stays quiet, and one at rest has no color.
const HEADS = { working: "working_words", waiting: "waiting_words", shipped: "finished_words" };
export const headColor = (t, id) => (id === "done" ? lookOf(t).done_words : t[HEADS[id]]) ?? stateColor(t, id) ?? t.dim;
export const workState = (id) => byId.get(id) ?? null;
// The ones that say something about now, whatever the work behind it came to.
export const LIVE = new Set(["blocked", "wrong", "working", "waiting"]);
export const doneColor = DONE.color;
export const stateColor = (t, id) => byId.get(id)?.color(t);
// Words about it. The dot beside them has already said that it needs you, so those are ordinary: red on both made one
// question look like several things to do.
export const stateWords = (t, id, quiet = t.foreground) =>
  id === "wrong" ? stateColor(t, id) : id === "blocked" ? t.foreground : quiet;
// Which of several to say when there's room for one, like a tab with two agents in it. "done" is a finished turn
// nobody has looked at yet.
const RANK = { blocked: 4, wrong: 3.5, done: 3, working: 2, waiting: 1.5, idle: 1, shipped: 0.5 };
export const urgency = (status) => RANK[status] ?? 0;
// { address: state } for each agent whose row says more than Herdr knows of it, like a failed CI run after its turn
// ended. The sidebar keeps it in Herdr's shared state, so an agent's tab has the mark its row has. One with no tab is in
// it only as "wrong".
export const MARKS = "tc.marks";
// { address: { says, id, path, question, alone, turn } } for each session at rest that something open is asked for: a question on HQ's board, one in its
// own doc, its line there that ends in "me", or the question its last words end on (lastAsk in last-words.js), of the `turn` it's from. `says` is
// what to do, `id` the question's number, `path` the doc to answer in, if it's in one, and `alone` is set when the Inbox has no other row for it. The Inbox keeps it in Herdr's shared state (inbox.js).
export const YOURS = "tc.yours";
// What one has for you while it's at rest, or null. One at work has something else to do, so it isn't stopped yet.
const AT_REST = new Set(["done", "idle", "waiting"]);
export const yoursOf = (yours, address, status) => (AT_REST.has(status) ? (yours?.[address] ?? null) : null);
// How work stands at its step, as the state its mark there goes by (steps-view.js): red while it needs you, amber while
// someone's on it, orange with an × when it stopped with something wrong, and none of them at rest. Waiting has the same amber as working and
// holds still, since only what works moves.
export const stepState = (status, wrong) =>
  ["blocked", "working", "waiting"].includes(status) ? status : wrong ? "wrong" : status === "done" ? "done" : null;
// What needs you where many stand in a row, like tabs. The full red on several of them at once is harsh, so it's a tint
// behind the usual words, and its dot is a step smaller. "29" is 16%.
export const needsTint = (t) => `${stateColor(t, "blocked")}29`;
export const rowMark = (t, id, still = false) =>
  id === "blocked" ? stateMark(t, id).size(lookOf(t).dot - 2) : stateMark(t, id, still);
// Whether what turns is cheap where `t` draws. In a view within a panel's own, as a row or a part is (row-views.js), each step has Herdr lay
// out the whole panel: with Home on screen that took a quarter of a processor core all day (2026-12-24). So it stands still there, and a
// list that wants it to turn draws it over the row (docs/mods.md, "What a drawing costs"). A card that opened on a row is up only while you point
// at it, so there it does turn: `opened` is the row's theme for what's in one.
export const canTurn = (t) => t.isCard === true || !t.motion?.own;
export const opened = (t) => Object.assign(Object.create(t), { isCard: true });
// How far in the drawn part of a mark starts, in the box it's drawn in: the icons' own drawings don't reach it. So a mark can line up with what's over or under
// it by what's seen (`flushMark`). Keep it with the icons, whose paths it's from.
const EMPTY = { working: 0.6, waiting: 0, wrong: 0.6, shipped: 0.5, done: 1.7 };
// Its mark with the drawn part right at the left edge of a slot as wide as the widest one, so the words after each start in one place.
export const flushMark = (t, id, still = false) =>
  h_flex()
    .w(RING)
    .flex_none()
    .items_center()
    .child(
      h_flex()
        .ml(-(EMPTY[id] ?? 0))
        .flex_none()
        .child(stateMark(t, id, still)),
    );
// Its mark, for a 14px slot. A finished turn, or anything that passed, is "done" and has a check, and one at rest has none. `still` is for a
// place where nothing can turn, or that something passes over, since Herdr draws all that spins over everything else, and while the list that turns it
// moves (tc-docs/home-rings.js, the Inbox's `turning`).
export function stateMark(t, id, still = false, px = RING) {
  const state = id === "done" ? DONE : byId.get(id);
  return state
    ? (state.draw?.(state.color(t), t, still || !canTurn(t), px) ??
        svg(state.icon).size(px).flex_none().text_color(state.color(t)))
    : null;
}
