// The pieces Home's sections are made of: a heading, a row's hit area, and an icon.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { shortButton, textButton, tickBox } from "./shared/buttons.js";
import { NEW, changedDot, unreadDot as dot } from "./shared/changed.js";
import { figures } from "./shared/figures.js";
import { textPx } from "./shared/lines.js";
import { LEAD_TALL, ICON, ROW, TEXT, lookOf, textStyle } from "./shared/look.js";
import { lights, lit, shy } from "./shared/motion.js";
import { openMenu } from "./shared/open-menu.js";
import { inRepo, projectOf, showOnly } from "./shared/projects.js";
import { EVERYDAY } from "./shared/lanes.js";
import { whereOf } from "./shared/steps.js";
import { whereIn } from "./shared/steps-view.js";
import { tipOn } from "./shared/tip.js";
import { GROUPS, groupOf, headColor, headed, stateName } from "./shared/work-states.js";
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

// The tab bar's + menu does the discovery and starts the one you choose.
export const START = "Start an agent";
export const startButton = (t) =>
  textButton(
    "agents-start",
    START,
    t,
    (_cx, e) => openMenu(e.bounds ?? e.position, { width: 250, height: 640 }, { tab: "new" }, "tc-menu", { gap: 4 }),
    null,
    true,
  );

const BY_PROJECT = "By project";
export const PROJECT_PAD = 6;
export const byProjectPx = () => textPx(BY_PROJECT, TEXT) + 14 + 6 + 2 * PROJECT_PAD;
export const projectButton = (t, view) =>
  shortButton(t, "agents-by-project", 26, { pad: PROJECT_PAD })
    .gap(6)
    .text_size(TEXT)
    .whitespace_nowrap()
    .on_click((_e, cx) => view.toggleProjects(cx))
    .child(tickBox(t, "agents-project-tick", view.byProject))
    .child(BY_PROJECT);

// A worktree can be identified while the pointer is moving. Keep even a null project until it rests.
export const agentProject = (agent) => (agent.heldProject === undefined ? projectOf(agent) : agent.heldProject);
// Match the count in agentsLine while a finished turn stays under Finished after it's been read.
export const onAgents = (agent) =>
  agent.state === "idle" && agent.group === "done" ? { ...agent, state: "done" } : agent;

// Cards and the table already say the state. A current step still counts if Shipped belongs to an earlier turn.
export function stepBesideState({ steps, state }) {
  const at = steps?.some(({ at }) => at === "now") ? whereOf(steps) : whereIn(steps, state);
  return at && at.name !== stateName(state) ? at.name : "";
}

// Use the same project as the picker. Keep unassigned work last in either direction.
export function byProject(agents, of, down = false) {
  return [...Map.groupBy(agents, of)]
    .sort(([a], [b]) => (!a || !b ? Number(!a) - Number(!b) : a.localeCompare(b) * (down ? -1 : 1)))
    .map(([project, agents], i) => ({ id: `project-${i}`, name: project || EVERYDAY, agents }));
}

// Smaller words in one row with a page's headline, on the line its letters stand on. Herdr's items_baseline() puts the ends of the boxes on one line
// and not the words, which stand 0.36 of their size under the middle of theirs: beside 30px, 14px would hang 1 to 2px low.
const under = (size, tall) => tall / 2 - 0.36 * size;
export const onHeadline = (el, headline, size = LEAD, tall = parseFloat(LEAD_TALL)) =>
  el.relative().bottom(under(headline, headline * 1.2) - under(size, tall));

// A section's name, how many it has, and a way to all of them at the end, there while the pointer is on the heading.
export function heading(t, id, name, many = null, more = null, says = null) {
  const change = changedDot(t, `home-${id}`);
  const words = [
    div()
      .flex_none()
      .map(textStyle.section)
      .text_color(t.foreground)
      .child(name)
      // No icon here. Sit over the gap before the count, even if the count is absent.
      .when(Boolean(change), (e) => e.relative().child(div().absolute().top(-5).right(-19).child(change)))
      .when(Boolean(says), (el) => el.id(`${id}-label`).map(tipOn(t, `${id}-label`, says))),
    many !== null &&
      div()
        .map((e) =>
          typeof many === "number"
            ? e.flex_none()
            : e
                .min_w(0)
                .truncate()
                .id(`${id}-many`)
                .map(tipOn(t, `${id}-many`, many, { cut: LEAD })),
        )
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
    .line_height(LEAD_TALL)
    .when(Boolean(more), (e) => e.mx(-REACH).px(REACH).on_hover(t.motion.hovering(by)))
    .child(
      lead
        .gap(8)
        .map((e) => (typeof many === "string" ? e.min_w(0) : e.flex_none()))
        .items_center()
        .children(words),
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
// The agents of the Agents page by how each stands, under the headings the sidebar has and in its order, as [{ id, agents }]. While the pointer is
// on the page each stays in the group it was in (`was`), so none moves under it. A sidebar from before an update says no `group`.
export function inGroups({ all, was }, grouped = false, table = null) {
  const now = new Map(all.map((agent) => [agent.address, agent])),
    under = Map.groupBy(was, ({ group, state }) =>
      table ? (state === "blocked" ? "blocked" : "rest") : (group ?? groupOf(state)),
    ),
    groups = (table ? ["blocked", "rest"] : GROUPS).flatMap((id) =>
      under.has(id) ? [{ id, name: null, agents: under.get(id) }] : [],
    );
  // Leave what needs attention at the top. Within a project keep the status order, or the table's chosen sort.
  const pinned = table ? ["blocked"] : ["blocked", "wrong"];
  const sections = grouped
    ? [
        ...groups.filter(({ id }) => pinned.includes(id)),
        ...byProject(
          groups.flatMap(({ id, agents }) => (pinned.includes(id) ? [] : agents)),
          agentProject,
          table?.id === "project" && table.down,
        ),
      ]
    : groups;
  // Home counts the whole project, including rows pinned above it here.
  const projects = grouped && Map.groupBy(all, (agent) => agentProject(agent) || EVERYDAY);
  return sections
    .map((group) => ({
      ...group,
      total: group.name ? projects.get(group.name)?.length : undefined,
      agents: group.agents.map(({ address }) => now.get(address)).filter(Boolean),
    }))
    .filter(({ agents }) => agents.length);
}
export function groupHeading(t, { id, agents, name = null, total = agents.length }) {
  if (name)
    return h_flex()
      .id(`group-${id}`)
      .w_full()
      .h(20)
      .gap(8)
      .items_center()
      .text_color(t.dim)
      .child(
        div()
          .min_w(0)
          .truncate()
          .text_ellipsis_middle()
          .map(tipOn(t, `group-${id}-name`, name, { cut: TEXT }))
          .map(textStyle.group)
          .text_color(t.foreground)
          .child(name),
      )
      .child(figures(total, TEXT));
  const { count, waits } = headed(
    id,
    agents.map(({ state, isNew }) => (isNew ? "new" : state)),
  );
  const waiting = () => h_flex().gap(4).child(figures(waits, TEXT)).child("waiting");
  return (
    h_flex()
      .id(`group-${id}`)
      .w_full()
      .h(20)
      .flex_none()
      .gap(8)
      .items_center()
      .child(div().map(textStyle.group).text_color(headColor(t, id)).child(stateName(id)))
      .text_color(t.dim)
      .children(count === null ? [] : [figures(count, TEXT)])
      .children(waits && count === null ? [waiting()] : [])
      // A second count is at the row's end, so the two aren't read as one.
      .children(waits && count !== null ? [div().flex_1(), waiting().id(`waits-${id}`)] : [])
  );
}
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
// Words in lines of one height.
export const WORDS = 20;
export const spreadOut = (lines) =>
  v_flex()
    .min_w(0)
    .children(lines.map((words) => div().h(WORDS).line_height(`${WORDS}px`).truncate().child(words)));
// The dot of one you haven't opened, before when it was. In the margin the dot lay half on the row's highlight, and beside
// a status mark it read as a second one: how it stands is at the left, and that it's new, and since when, at the right.
export { NEW };
export const unreadDot = (t, id) => dot(t).id(`new-${id}`);
// The room a row's background has past its words.
export const reaching = (t, el) => el.mx(-REACH).px(REACH).rounded(lookOf(t).corner);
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
  reaching(t, el.id(id))
    .cursor_pointer()
    .map(lights(t, id))
    .on_click((e, cx) => {
      onClick(cx, e);
      cx.notify();
    });
// What needs you in the lanes that aren't shown, a press from being so. Its dot is the one of what needs you, or it'd read as a footnote.
export const awayButton = (t, id, says) =>
  textButton(id, says, t, () => showOnly(null), div().size(8).flex_none().rounded_full().bg(t.needs), true);
