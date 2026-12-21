// The agents by how far each has got: a table with a row each, the six steps across it, and how it stands now, and under
// them the work no agent here has. That work is also a line of its own under the cards, on Home and on Agents, since no
// card has it. A session's name is cut in the middle, since those of one job start alike.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { dayOf } from "./shared/activity.js";
import { clock } from "./shared/format.js";
import { appIcon } from "./shared/app-icon.js";
import { ICON, ROW, lookOf } from "./shared/look.js";
import { STEPS } from "./shared/steps.js";
import { stepBar, stepMark } from "./shared/steps-view.js";
import { tipOn } from "./shared/tip.js";
import { stateColor, stateMark, workColor } from "./shared/work-states.js";
import { goTo, heading, icon, leaves, pressable, section } from "./home-parts.js";
import { LEAD, SMALL, TABLE_AT, TABLE_ROW, columnsOf } from "./home-style.js";

const NO_AGENT = "No agent on it";
// One whose work nothing is known of yet, with every step still to come.
const NONE = STEPS.map(({ id, name }) => ({ id, name, at: "next" }));

// How it stands now, in words, and the color they take.
export function nowOf(t, { state, says, since }) {
  const at = since && dayOf(since) === dayOf(Date.now()) ? ` ${clock(since)}` : "";
  if (state === "blocked") return [says || "Needs an answer", stateColor(t, "blocked")];
  if (state === "wrong") return [says || "Went wrong", stateColor(t, "wrong")];
  if (state === "shipped") return [`Shipped${at}`, t.muted];
  return [says || { working: "Working", waiting: "Waiting", done: `Finished${at}` }[state] || "Idle", t.muted];
}

// The step it's at has the mark of the state the work is in, as the sidebar draws it.
const nowMark = (t, { state }) => (["blocked", "wrong", "working", "waiting"].includes(state) ? stateMark(t, state) : null);

function stepsOf(t, row, step) {
  const reached = row.steps.findLastIndex(({ at }) => at === "now" || at === "done");
  return h_flex().id(`steps-${row.id}`).flex_none().children(row.steps.map((one, i) => h_flex().id(`step-${row.id}-${one.id}`).w(step).h(20).flex_none().items_center()
    .when(Boolean(one.why), (e) => e.map(tipOn(t, `step-${row.id}-${one.id}`, `${one.name} skipped: ${one.why}`)))
    .child(h_flex().w(ICON).flex_none().justify_center().child(stepMark(t, one, t.foreground, nowMark(t, row))))
    // A step's line runs to the next one, and is brighter behind where the work is.
    .when(i < row.steps.length - 1, (e) => e.child(div().flex_1().h(1).mx(6).bg(i < reached ? t.dim : lookOf(t).rule)))));
}

function line(t, row, columns, table) {
  const [who, color] = nowOf(t, row), app = row.app && appIcon(row.app, ICON, t), own = row.app || row.taken ? row.task : NO_AGENT, under = columns.who > 0 ? own : own === NO_AGENT ? `${NO_AGENT}, ${who}` : who; // Never the same words twice on a row.
  const quiet = columns.who > 0 ? t.dim : color === t.muted ? t.dim : color;
  return pressable(t, `work-${row.id}`, h_flex(), (cx) => { if (row.url) cx.open_url(row.url); else goTo(row.address); }).h(TABLE_ROW).flex_none().items_center()
    .child(h_flex().when(table, (e) => e.w(columns.name).flex_none()).when(!table, (e) => e.flex_1().min_w(0)).pr(16).gap(8).items_start()
      .child(h_flex().size(20).w(ICON).flex_none().items_center().child(app ?? icon(row.icon, t.dim)))
      .child(v_flex().flex_1().min_w(0).child(h_flex().gap(4).child(div().id(`name-${row.id}`).min_w(0).map(tipOn(t, `name-${row.id}`, row.name)).h(20).line_height("20px").truncate().when(Boolean(row.app), (e) => e.text_ellipsis_middle()).text_size(LEAD).font_medium().text_color(t.foreground).child(row.name))
          .when(Boolean(row.url), (e) => e.child(leaves(t)))) // Work with no agent here opens in the browser.
        .when(Boolean(under), (e) => e.child(div().id(`under-${row.id}`).h(18).line_height("18px").truncate().text_color(quiet).map(tipOn(t, `under-${row.id}`, under)).child(under)))))
    .child(table ? stepsOf(t, row, columns.step) : stepBar(t, row.id, row.steps, workColor(t, row.state === "shipped" ? "idle" : row.state, row.wrong)))
    .when(columns.who > 0, (e) => e.child(div().id(`now-${row.id}`).flex_1().min_w(0).truncate().text_color(color).map(tipOn(t, `now-${row.id}`, who)).child(who)));
}

// Agents, by their steps: every one, a session that only sits there too, or the page would seem to have lost it.
export function steps(t, { work, at }) {
  const rows = [...work.agents.map((agent) => ({ ...agent, steps: agent.steps ?? NONE })), ...work.loose].map((row) => ({ ...row, id: row.id ?? row.address })), table = at.main >= TABLE_AT, columns = table ? columnsOf(at.main) : { who: 0 };
  return section("steps", v_flex().when(table, (el) => el.child(h_flex().h(20).text_size(SMALL).text_color(t.dim).child(div().w(columns.name).flex_none())
    .children(STEPS.map(({ id, name }) => div().w(columns.step).flex_none().whitespace_nowrap().child(name)))
    .when(columns.who > 0, (e) => e.child("Now")))).children(rows.map((row) => line(t, row, columns, table))));
}

// "Retry failed uploads  #37 in review, no agent on it": what it is, how it stands, and that nobody has it, unless someone does.
// Only one has its heading beside it, where that fits, so Home's Today stays in sight under it.
export function loose(t, { work, at }) {
  if (!work?.loose?.length) return null;
  const rows = work.loose.map((row) => {
    const [who, color] = nowOf(t, row);
    return pressable(t, `loose-${row.id}`, h_flex(), (cx) => { if (row.url) cx.open_url(row.url); else goTo(row.address); }).h(ROW).gap(8).items_center()
      .child(icon(row.icon, t.dim)).child(div().id(`loose-name-${row.id}`).min_w(0).truncate().when(!row.name.includes(", "), (e) => e.text_ellipsis_middle()).map(tipOn(t, `loose-name-${row.id}`, row.name)).text_size(LEAD).font_medium().text_color(t.foreground).child(row.name))
      .child(div().flex_none().text_color(color === t.muted ? t.dim : color).child(row.taken ? who : `${who}, ${NO_AGENT.toLowerCase()}`)).when(Boolean(row.url), (e) => e.child(leaves(t)));
  });
  if (rows.length === 1 && (at.two || at.abreast)) return section("loose", h_flex().gap(20).items_center().child(heading(t, "loose", "Other work")).child(rows[0].flex_1().min_w(0)));
  return section("loose", heading(t, "loose", "Other work", rows.length), v_flex().children(rows));
}
