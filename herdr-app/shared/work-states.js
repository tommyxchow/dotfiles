// The six states work can be in, with one name and one mark each, the same in the sidebar, its hover
// card, the Home page and HQ's status. The list is the order they matter in.

import { div, svg } from "gpui-kit";

const CHROME = "mods/workspace-chrome", OWN = "mods/tc-side";
// Halfway from the theme's red to its amber, which is orange in every theme, and no theme has one of its own.
const between = (a, b) => (/^#[0-9a-f]{6}/i.test(a ?? "") && /^#[0-9a-f]{6}/i.test(b ?? "") ? `#${[1, 3, 5].map((i) => Math.round((parseInt(a.slice(i, i + 2), 16) + parseInt(b.slice(i, i + 2), 16)) / 2).toString(16).padStart(2, "0")).join("")}` : a);
export const WORK_STATES = [
  { id: "blocked", name: "Needs you", color: (t) => t.ansi9, draw: (color) => div().size(8).flex_none().rounded_full().bg(color) },
  { id: "wrong", name: "Went wrong", color: (t) => between(t.ansi1, t.ansi3), icon: `${OWN}/triangle-alert.svg` },
  { id: "working", name: "Working", color: (t) => t.working, draw: (color) => svg(`${CHROME}/spinner.svg`).size(12).flex_none().text_color(color).spin(900) },
  { id: "waiting", name: "Waiting", color: (t) => t.working, icon: `${OWN}/circle-dashed.svg` },
  { id: "next", name: "Up next", color: (t) => t.dim, draw: (color) => div().size(8).flex_none().rounded_full().border_1().border_color(color) },
  { id: "shipped", name: "Shipped", color: (t) => t.ansi2, icon: "mods/tc-docs/check.svg" },
];
const byId = new Map(WORK_STATES.map((state) => [state.id, state]));
export const workState = (id) => byId.get(id) ?? null;
export const stateColor = (t, id) => byId.get(id)?.color(t);
// The color of the step work is at: red while it needs you, amber while someone's on it, orange when it stopped with
// something wrong.
export const workColor = (t, status, wrong) => (status === "blocked" ? stateColor(t, "blocked") : status === "working" || status === "waiting" ? stateColor(t, "working") : wrong ? stateColor(t, "wrong") : t.foreground);
// Its mark, for a 14px slot.
export function stateMark(t, id) {
  const state = byId.get(id);
  return state ? state.draw?.(state.color(t)) ?? svg(state.icon).size(12).flex_none().text_color(state.color(t)) : null;
}
