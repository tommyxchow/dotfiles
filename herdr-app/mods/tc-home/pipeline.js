// The work under way as a table: a row each, the six steps across it, and how it stands now. An agent's own work
// first and then what no agent here has, both as the sidebar knows them. A session's name is cut in the middle, since
// those of one job start alike.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { clock, dayOf } from "./shared/activity.js";
import { appIcon } from "./shared/app-icon.js";
import { ICON, TEXT } from "./shared/look.js";
import { STEPS } from "./shared/steps.js";
import { stepBar } from "./shared/steps-view.js";
import { tipOn } from "./shared/tip.js";
import { stateColor, stateMark, workColor } from "./shared/work-states.js";
import { CHECK, HIDDEN, goTo, heading, icon, leaves, pressable, section } from "./parts.js";
import { LEAD, SMALL, TABLE_AT, TABLE_ROW, columnsOf, skipped } from "./style.js";

// How many rows Home shows, and a short page, before the rest are one click away.
const MOST = 6, SHORT_MOST = 4;
const LOOSE_ICON = "mods/tc-side/git-pull-request.svg", SKIPPED = "mods/tc-docs/minus.svg";

export const rowsOf = (work) => [...(work?.agents ?? []).filter((agent) => agent.steps), ...(work?.loose ?? [])];

// How it stands now, in words, and the color they take.
export function nowOf(t, { state, says, since }) {
  const at = since && dayOf(since) === dayOf(Date.now()) ? ` ${clock(since)}` : "";
  if (state === "blocked") return [says || "Needs an answer", stateColor(t, "blocked")];
  if (state === "wrong") return [says || "Went wrong", stateColor(t, "wrong")];
  if (state === "shipped") return [`Shipped${at}`, t.muted];
  return [says || { working: "Working", waiting: "Waiting", done: `Finished${at}` }[state] || "Idle", t.muted];
}

// A step's mark. The one it's at has the mark of the state the work is in, as the sidebar draws it.
function mark(t, row, { id, at }) {
  if (at === "done") return icon(CHECK, id === "shipped" ? t.ansi2 : t.muted, 12);
  if (at === "now") return ["blocked", "wrong", "working", "waiting"].includes(row.state) ? stateMark(t, row.state) : div().size(8).flex_none().rounded_full().bg(t.foreground);
  if (at === "next") return div().size(8).flex_none().rounded_full().border_1().border_color(t.dim);
  return icon(SKIPPED, skipped(t), 10);
}

function steps(t, row, step) {
  const reached = row.steps.findLastIndex(({ at }) => at === "now" || at === "done");
  return h_flex().id(`steps-${row.id}`).flex_none().children(row.steps.map((one, i) => h_flex().id(`step-${row.id}-${one.id}`).w(step).h(20).flex_none().items_center()
    .when(Boolean(one.why), (e) => e.map(tipOn(t, `step-${row.id}-${one.id}`, `${one.name} skipped: ${one.why}`)))
    .child(h_flex().w(ICON).flex_none().justify_center().child(mark(t, row, one)))
    // A step's line runs to the next one, and is brighter behind where the work is.
    .when(i < row.steps.length - 1, (e) => e.child(div().flex_1().h(1).mx(6).bg(i < reached ? t.dim : t.border)))));
}

function line(t, row, columns, table) {
  const [who, color] = nowOf(t, row), app = row.app && appIcon(row.app, ICON, t), under = columns.who > 0 ? row.task : who; // Never the same words twice on a row.
  const quiet = columns.who > 0 ? t.dim : color === t.muted ? t.dim : color;
  return pressable(t, `work-${row.id}`, h_flex(), (cx) => { if (row.url) cx.open_url(row.url); else goTo(row.address); }).h(TABLE_ROW).flex_none().items_center()
    .child(h_flex().when(table, (e) => e.w(columns.name).flex_none()).when(!table, (e) => e.flex_1().min_w(0)).pr(16).gap(8).items_start()
      .child(h_flex().size(20).w(ICON).flex_none().items_center().child(app ?? icon(LOOSE_ICON, t.dim)))
      .child(v_flex().flex_1().min_w(0).child(h_flex().gap(4).child(div().id(`name-${row.id}`).min_w(0).map(tipOn(t, `name-${row.id}`, row.name)).h(20).line_height("20px").truncate().when(Boolean(row.app), (e) => e.text_ellipsis_middle()).text_size(LEAD).font_medium().text_color(t.foreground).child(row.name))
          .when(Boolean(row.url), (e) => e.child(leaves(t)))) // Work with no agent here opens in the browser.
        .when(Boolean(under), (e) => e.child(div().id(`under-${row.id}`).h(18).line_height("18px").truncate().text_color(quiet).map(tipOn(t, `under-${row.id}`, under)).child(under)))))
    .child(table ? steps(t, row, columns.step) : stepBar(t, row.id, row.steps, workColor(t, row.state === "shipped" ? "idle" : row.state, row.wrong)))
    .when(columns.who > 0, (e) => e.child(div().id(`now-${row.id}`).flex_1().min_w(0).truncate().text_color(color).map(tipOn(t, `now-${row.id}`, who)).child(who)));
}

export function pipeline(t, view, _cx, whole = false) {
  const rows = rowsOf(view.work).map((row) => ({ ...row, id: row.id ?? row.address })), { main: room, short } = view.at, most = whole ? rows.length : short ? SHORT_MOST : MOST;
  if (!rows.length) return whole ? empty(t, view.work) : null;
  const shown = rows.length > most + 1 ? rows.slice(0, most) : rows, table = room >= TABLE_AT, columns = table ? columnsOf(room) : { who: 0 };
  return section("pipeline", heading(t, "pipeline", "Pipeline", rows.length, shown.length < rows.length && { says: "See all", go: () => view.show("pipeline") }),
    v_flex().when(table, (el) => el.child(h_flex().h(20).text_size(SMALL).text_color(t.dim).child(div().w(columns.name).flex_none())
      .children(STEPS.map(({ id, name }) => div().w(columns.step).flex_none().whitespace_nowrap().child(name)))
      .when(columns.who > 0, (e) => e.child("Now")))).children(shown.map((row) => line(t, row, columns, table))));
}

// Nothing at all until the sidebar has shared, since that would read as an answer.
const empty = (t, work) => section("pipeline", heading(t, "pipeline", "Pipeline"), div().text_size(TEXT).text_color(t.muted).child(!work ? "" : work.stale ? HIDDEN : "Nothing is under way. An agent's work shows here once it has a plan, a change or a push."));
