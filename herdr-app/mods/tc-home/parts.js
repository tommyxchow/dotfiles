// The pieces Home's sections are made of: a heading, a row's hit area, and the solid button.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, run } from "herdr";
import { figures } from "./shared/figures.js";
import { ICON, RADIUS, ROW, TEXT } from "./shared/look.js";
import { lights, lit } from "./shared/motion.js";
import { LEAD, REACH, solidOver, solidPress } from "./style.js";

// What the page says in place of the sidebar's facts, once those are known to be old.
export const HIDDEN = "The sidebar checks that, and it's hidden. Show it to see.";
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const CHECK = "mods/tc-docs/check.svg";
export const icon = (path, color, size = ICON) => svg(path).size(size).flex_none().text_color(color);

export const leaves = (t) => icon("mods/tc-home/arrow-up-right.svg", t.dim, 12);

// Shows a session: its pane, or a peek at one with none.
export const goTo = (address) => { const pane = agents().find((a) => a.address === address)?.pane; if (pane) run("pane.focus", { pane }); else if (address) run("terminal.peek", { terminal: address }); };

// A section's name, how many it has, and a way to all of them at the end, with the arrow of what leaves the page for `out`.
export function heading(t, id, name, many = null, more = null) {
  return h_flex().h(ROW).gap(8).flex_none().items_center().text_size(LEAD)
    .child(div().flex_none().font_semibold().text_color(t.foreground).child(name)).when(many !== null, (e) => e.child(div().flex_none().text_color(t.dim).child(typeof many === "number" ? figures(many, LEAD) : many)))
    .when(Boolean(more), (e) => e.child(div().flex_1()).child(lit(t, `${id}-more`, h_flex(), {}).h(ROW).px(8).mr(-8).flex_none().items_center().cursor_pointer().text_size(TEXT).text_color(t.muted)
      .hover((s) => s.text_color(t.foreground)).active((s) => s.top(1)).on_click((_e, cx) => { more.go(cx); cx.notify(); }).gap(4).child(more.says).when(Boolean(more.out), (e) => e.child(leaves(t)))));
}
export const section = (id, ...children) => v_flex().id(`section-${id}`).w_full().flex_none().gap(8).children(children);

// Something to press as wide as its section.
export const pressable = (t, id, el, onClick) => el.id(id).mx(-REACH).px(REACH).rounded(RADIUS).cursor_pointer().map(lights(t, id)).on_click((_e, cx) => { onClick(cx); cx.notify(); });

export const solid = (t, id, label, onClick) => lit(t, id, h_flex(), { color: solidOver(t), press: solidPress(t) }).h(ROW).px(12).min_w(72).flex_none().items_center().justify_center().cursor_pointer()
  .text_size(TEXT).font_semibold().bg(t.solid).text_color(t.solid_foreground).active((s) => s.top(1)).on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); cx.notify(); }).child(label);
