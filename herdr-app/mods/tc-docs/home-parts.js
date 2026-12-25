// The pieces Home's sections are made of: a heading, a row's hit area, and an icon.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { changedDot } from "./shared/changed.js";
import { figures } from "./shared/figures.js";
import { textPx, twoLines, wordLines } from "./shared/lines.js";
import { ICON, ROW, TEXT, lookOf } from "./shared/look.js";
import { lights, lit, shy } from "./shared/motion.js";
import { inRepo } from "./shared/projects.js";
import { tipOn } from "./shared/tip.js";
import { GROUPS, groupOf, headColor, stateName } from "./shared/work-states.js";
import { LEAD, REACH } from "./home-style.js";

// What the page says in place of the sidebar's facts, once those are known to be old.
export const HIDDEN = "This comes from the sidebar, which is hidden. Show the sidebar to see it.";
export const CHECK = "mods/tc-docs/check.svg";
export const icon = (path, color, size = ICON) => svg(path).size(size).flex_none().text_color(color);
// How a doc's line says something came out (about.js's `sign`), as the icon that has everywhere else, before its words.
const SIGNS = {
  wrong: ["mods/tc-side/circle-x.svg", "wrong"],
  careful: ["mods/tc-docs/triangle-alert.svg", "wrong"],
  good: [CHECK, "finished"],
};
export const signIcon = (t, sign) => (sign ? [icon(SIGNS[sign][0], t[SIGNS[sign][1]])] : []);

export { goToSession as goTo } from "./shared/doc-session.js";

// A section's name, how many it has, and a way to all of them at the end, there while the pointer is on the heading.
export function heading(t, id, name, many = null, more = null, says = null) {
  const words = [
    div().flex_none().font_semibold().text_color(t.foreground).child(name),
    many !== null &&
      div()
        .flex_none()
        .text_color(t.dim)
        .child(typeof many === "number" ? figures(many, LEAD) : many),
  ].filter(Boolean);
  // The name goes where "See all" does, since a page's own name is what's reached for first.
  const lead = more
    ? lit(t, `${id}-name`, h_flex(), {})
        .h(ROW)
        .px(REACH)
        .ml(-REACH)
        .cursor_pointer()
        .on_click((_e, cx) => {
          more.go(cx);
          cx.notify();
        })
    : h_flex();
  // As wide as the highlights of its name and its link, which reach past the words, or the link would go under the pointer.
  const by = `${id}-heading`;
  return h_flex()
    .id(by)
    .h(ROW)
    .flex_none()
    .items_center()
    .text_size(LEAD)
    .when(Boolean(more), (e) => e.mx(-REACH).px(REACH).on_hover(t.motion.hovering(by)))
    .map(tipOn(t, by, says))
    .child(lead.gap(8).flex_none().items_center().children(words))
    .children(
      [changedDot(t, `home-${id}`)].filter(Boolean).map((dot) =>
        div()
          .flex_none()
          .ml(more ? -2 : 6)
          .child(dot),
      ),
    )
    .when(Boolean(more), (e) =>
      e.child(div().flex_1()).child(
        shy(
          t,
          by,
          lit(t, `${id}-more`, h_flex(), {})
            .h(ROW)
            .px(REACH)
            .mr(-REACH)
            .flex_none()
            .items_center()
            .cursor_pointer()
            .text_size(TEXT)
            .text_color(t.muted)
            .hover((s) => s.text_color(t.foreground))
            .on_click((_e, cx) => {
              more.go(cx);
              cx.notify();
            })
            .child(more.says),
        ),
      ),
    );
}
// Whether it waits on you or went wrong, which its name says in red.
export const isLoud = ({ needs, state }) => needs ?? ["blocked", "wrong"].includes(state);
// The agents of the Agents page by how each stands, under the headings the sidebar has and in its order, as [{ id, agents }]. While the pointer is
// on the page each stays in the group it was in (`was`), so none moves under it. A sidebar from before an update says no `group`.
export function inGroups({ all, was }) {
  const now = new Map(all.map((agent) => [agent.address, agent])),
    under = Map.groupBy(was, ({ group, state }) => group ?? groupOf(state));
  return GROUPS.map((id) => ({
    id,
    agents: (under.get(id) ?? []).map(({ address }) => now.get(address)).filter(Boolean),
  })).filter(({ agents }) => agents.length);
}
export const groupHeading = (t, { id, agents }) =>
  h_flex()
    .id(`group-${id}`)
    .h(20)
    .flex_none()
    .gap(8)
    .items_center()
    .child(div().font_medium().text_color(headColor(t, id)).child(stateName(id)))
    .child(div().text_color(t.dim).child(figures(agents.length, TEXT)));
export const section = (id, ...children) => v_flex().id(`section-${id}`).w_full().flex_none().gap(8).children(children);

// What's under a heading, in lines 20 high with `pad` over and under each. The first line sits as far under every heading, and the
// room a row keeps for its highlight adds nothing to the gap before the next section.
export const rows = (pad, ...children) =>
  v_flex()
    .mt(4 - pad)
    .mb(-pad)
    .children(children);

// A list's row: one line of words, with what's quieter at its end.
export const LINE = 28,
  LINE_PAD = 4;
export const line = (t, id, onClick) => pressable(t, id, h_flex().h(LINE).flex_none().gap(10).items_center(), onClick);
// Words that take a second line where one cuts them, for as long as `spare` has lines left (home-page.js), as { lines, cut }.
export const WORDS = 20;
export function spread(spare, text, size, room) {
  const { rest, cut } = twoLines(text, size, room);
  if (!rest || spare.left < 1) return { lines: [text], cut: Boolean(rest) };
  spare.left--;
  spare.used++;
  return { lines: wordLines(text, size, room, 2), cut };
}
export const spreadOut = (lines) =>
  v_flex()
    .min_w(0)
    .children(lines.map((words) => div().h(WORDS).line_height(`${WORDS}px`).truncate().child(words)));
// When a row's thing was, with the dot of one you haven't opened before it. In the margin the dot lay half on the row's highlight, and beside
// a status mark it read as a second one: how it stands is at the left, and that it's new, and since when, at the right. `widest` is how wide the
// widest time of the new ones is, so their dots stand in one column, no further off than that takes.
export const NEW = 8;
const NEW_GAP = 6;
export const NEW_ROOM = NEW + NEW_GAP;
export const unreadDot = (t, id) => div().id(`new-${id}`).size(NEW).flex_none().rounded_full().bg(t.unread);
export const whenAt = (t, id, at, isNew, widest) =>
  h_flex()
    .flex_none()
    .items_center()
    .text_color(t.dim)
    .when(isNew, (e) =>
      e
        .w(widest + NEW_ROOM)
        .justify_between()
        .child(unreadDot(t, id)),
    )
    .child(at);
// The project a row is from, before its time, but for the `usual` one of its list.
export const placeIn = (t, entry, usual) => {
    const place = inRepo(entry, false, usual);
    return place ? [div().flex_none().text_color(t.dim).child(place)] : [];
  },
  placePx = (entry, usual) => {
    const place = inRepo(entry, false, usual);
    return place ? textPx(place, TEXT) + 10 : 0;
  };
// Something to press as wide as its section.
export const pressable = (t, id, el, onClick) =>
  el
    .id(id)
    .mx(-REACH)
    .px(REACH)
    .rounded(lookOf(t).corner)
    .cursor_pointer()
    .map(lights(t, id))
    .on_click((_e, cx) => {
      onClick(cx);
      cx.notify();
    });
