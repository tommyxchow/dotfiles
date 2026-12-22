// The six states work can be in, with one name and one mark each, the same in the sidebar, its hover
// card, the Home page and HQ's status. The list is the order they matter in.

import { div, svg } from "gpui-kit";
import { lookOf } from "./look.js";

const CHROME = "mods/workspace-chrome", OWN = "mods/tc-side";
// Halfway from the theme's red to its amber, which is orange in every theme, and no theme has one of its own.
const between = (a, b) => (/^#[0-9a-f]{6}/i.test(a ?? "") && /^#[0-9a-f]{6}/i.test(b ?? "") ? `#${[1, 3, 5].map((i) => Math.round((parseInt(a.slice(i, i + 2), 16) + parseInt(b.slice(i, i + 2), 16)) / 2).toString(16).padStart(2, "0")).join("")}` : a);
export const WORK_STATES = [
  { id: "blocked", name: "Needs you", color: (t) => t.ansi9, draw: (color, t) => div().size(lookOf(t).dot).flex_none().rounded_full().bg(color) },
  { id: "wrong", name: "Went wrong", color: (t) => between(t.ansi1, t.ansi3), icon: `${OWN}/triangle-alert.svg` },
  { id: "working", name: "Working", color: (t) => t.working, draw: (color, _t, still) => svg(`${CHROME}/spinner.svg`).size(12).flex_none().text_color(color).when(!still, (el) => el.spin(900)) },
  { id: "waiting", name: "Waiting", color: (t) => t.working, icon: `${OWN}/circle-dashed.svg` },
  { id: "next", name: "Up next", color: (t) => t.dim, draw: (color) => div().size(8).flex_none().rounded_full().border_1().border_color(color) },
  { id: "shipped", name: "Shipped", color: (t) => t.ansi2, icon: "mods/tc-docs/check.svg" },
];
// What a row says of an agent with no steps, and a card of any: the six, a finished turn, and one at rest.
const ENDED = { done: "Finished", idle: "Idle" };
export const stateName = (id) => ENDED[id] ?? byId.get(id)?.name;
const byId = new Map(WORK_STATES.map((state) => [state.id, state]));
export const workState = (id) => byId.get(id) ?? null;
// The ones that say something about now, whatever the work behind it came to.
export const LIVE = new Set(["blocked", "wrong", "working", "waiting"]);
export const stateColor = (t, id) => byId.get(id)?.color(t);
// Which of several to say when there's room for one, like a tab with two agents in it. "done" is a finished turn
// nobody has looked at yet, which has the shipped mark.
const RANK = { blocked: 4, wrong: 3.5, done: 3, working: 2, waiting: 1.5, idle: 1, shipped: 0.5 };
export const urgency = (status) => RANK[status] ?? 0;
// { address: state } for each agent whose row says more than Herdr knows of it, like a failed CI run after its turn
// ended. The sidebar keeps it in Herdr's shared state, so an agent's tab has the mark its row has. One with no tab is in
// it only as "wrong".
export const MARKS = "tc.marks";
// How work stands at its step, as the state its mark there goes by (steps-view.js): red while it needs you, amber while
// someone's on it, orange with an × when it stopped with something wrong, and none of them at rest.
export const stepState = (status, wrong) => (status === "blocked" ? "blocked" : status === "working" || status === "waiting" ? "working" : wrong ? "wrong" : null);
// What needs you where many stand in a row, like tabs. The full red on several of them at once is harsh, so it's a tint
// behind the usual words, and its dot is a step smaller. "29" is 16%.
export const needsTint = (t) => `${stateColor(t, "blocked")}29`;
export const rowMark = (t, id, still = false) => (id === "blocked" ? stateMark(t, id).size(lookOf(t).dot - 2) : stateMark(t, id, still));
// Its mark, for a 14px slot. A finished turn has the check of shipped work, and one at rest has none. `still` holds the
// working ring, for one something passes over: Herdr draws all that spins over everything else.
export function stateMark(t, id, still = false) {
  const state = byId.get(id === "done" ? "shipped" : id);
  return state ? state.draw?.(state.color(t), t, still) ?? svg(state.icon).size(12).flex_none().text_color(state.color(t)) : null;
}
