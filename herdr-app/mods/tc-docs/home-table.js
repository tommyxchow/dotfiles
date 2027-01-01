// The agents as a table: a line each, with the few facts you'd compare them by, sorted by whichever you press. What needs you stays on top whatever
// the sort. To change it: COLUMNS has each one's heading, how it's sorted and from how much room it's there.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { rowAnimal } from "./shared/plays.js";
import { goalOf } from "./shared/agent-card.js";
import { openDoc } from "./shared/open-page.js";
import { figures } from "./shared/figures.js";
import { day, duration } from "./shared/format.js";
import { textPx } from "./shared/lines.js";
import { LEAD_TALL, ICON, TEXT, buttonSide, distance, lookOf, shortCorner, WORDS_TALL } from "./shared/look.js";
import { lightsWords, lit } from "./shared/motion.js";
import { EVERYDAY } from "./shared/lanes.js";
import { sinceOf } from "./shared/steps-view.js";
import { tipOn } from "./shared/tip.js";
import { isLoud, taskWords } from "./shared/names.js";
import { inLine, namesOf } from "./shared/who.js";
import { stateMark, stateName, stateWords } from "./shared/work-states.js";
import { agentProject, goTo, groupHeading, inGroups, pressable, section, stepBesideState } from "./home-parts.js";
import { LEAD, SMALL } from "./home-style.js";

const TALL = 36,
  HEADS = TALL, // So the line under the headings has as much room over it as under it.
  TALL_TWO = 50, // With the project under the name. Details have another line even when empty, so rows stay put.
  GAP = distance.groups;
const UNDER_AT = 620; // Less room than this, and what it's doing goes under its name.
const SORT = "agents.sort";

// The board and table share the time at work in the sidebar's "Build for 2h 18m, longer than usual".
export function stepMs(time) {
  const [said, days, hours, minutes] = / for (?:(\d+)d ?)?(?:(\d+)h ?)?(?:(\d+)m)?/.exec(time ?? "") ?? [];
  if (said && (days || hours || minutes)) return ((+(days ?? 0) * 24 + +(hours ?? 0)) * 60 + +(minutes ?? 0)) * 60_000;
  return null;
}
// Only the table falls back to how long it's been at rest.
export function spentOf(row, now) {
  const spent = stepMs(row.time);
  if (spent !== null) return spent;
  const since = sinceOf(row);
  return since ? now - since : null;
}
export const shippedAt = ({ shippedAt, finished }) => shippedAt ?? (finished?.kind === "shipped" ? finished.at : null);
const doing = (row) => {
  const { isTurned, quiet } = namesOf(row.name, row.address);
  const detail = row.says || goalOf(row);
  return isTurned && quiet !== detail ? inLine(quiet, detail) : detail || "";
};
// How it stands, in the order the cards have, and then how far it's got: a hundred for each state, and its step on top.
const STATES = ["idle", "done", "shipped", "next", "waiting", "working", "wrong", "blocked"];
const standing = ({ steps, state }) =>
  STATES.indexOf(state) * 100 + (steps?.findIndex(({ at }) => at === "now") ?? -1) + 1;

// `by` is what a column sorts by, null where a row has nothing there, and `down` whether its most comes first. `px` is how wide it is at least, which
// for a number is its heading and the arrow beside that, and `most` how far it goes for what's in it. The ones with `grow` share what's left. `from` is the least room it's there from, and `lead` stands off a number before it.
/** @type {{ id: string, label: string, px: number, by: (row, now?) => unknown, grow?: number, most?: number, right?: boolean, from?: number, down?: boolean, lead?: number }[]} */
const COLUMNS = [
  { id: "name", label: "Session", px: 124, grow: 12, most: 270, by: ({ name }) => name.toLowerCase() },
  {
    id: "project",
    label: "Project",
    px: 60,
    most: 150,
    from: 680,
    by: (row) => agentProject(row)?.toLowerCase() ?? null,
  },
  { id: "doing", label: "Details", px: 100, grow: 4, from: UNDER_AT, by: (row) => doing(row).toLowerCase() || null },
  { id: "step", label: "Status", px: 116, most: 172, by: standing, down: true },
  { id: "time", label: "How long", px: 74, right: true, from: 320, by: spentOf, down: true },
  { id: "shipped", label: "Last shipped", px: 92, right: true, from: 780, by: shippedAt, down: true },
  {
    id: "context",
    label: "Context",
    px: 64,
    right: true,
    from: 480,
    by: ({ context }) => context?.percent ?? null,
    down: true,
  },
  {
    id: "doc",
    label: "Doc",
    px: 150,
    grow: 2.5,
    from: 960,
    lead: distance.blocks,
    by: ({ doc }) => doc?.title?.toLowerCase() ?? null,
  },
];

const SHIPPED_LEAST = 1 / 4; // Of the sessions. With fewer, Last shipped is a column of blanks that details and docs have more use for.
const FACTOR = 1.04; // How much wider a name's weight is than plain words.
// With no column for when one shipped, that stands beside Shipped.
const besideState = (row, timed) =>
  stepBesideState(row) || (timed && row.state === "shipped" && shippedAt(row) ? day(shippedAt(row)) : "");
const stands = (row, timed) => {
  const step = besideState(row, timed);
  return textPx(stateName(row.state) ?? "", TEXT) + (step ? distance.next + textPx(step, TEXT) : 0);
};
// How wide the longest of what's in a column is, for those whose words stay the same while a session works. Details change all day, so they
// take what's left, or every column after them would move each time.
export function longestIn(rows) {
  const most = (of) => Math.ceil(Math.max(0, ...rows.map(of))),
    fewShipped = rows.filter(shippedAt).length < rows.length * SHIPPED_LEAST;
  return {
    fewShipped,
    name: ICON + distance.next + most((row) => textPx(namesOf(row.name, row.id).lead, LEAD) * FACTOR),
    project: most((row) => textPx(agentProject(row) || EVERYDAY, TEXT)),
    step: ICON + distance.icon + most((row) => stands(row, fewShipped)),
    doc: distance.blocks + most(({ doc }) => (doc ? textPx(doc.title, TEXT) : 0)),
  };
}
// The columns there's room for, each with its width. Docs have one only while a session has a doc.
export function columnsIn(room, docs = true, longest = {}, by = null) {
  const has = { doc: docs, shipped: !longest.fewShipped || by === "shipped" },
    shown = COLUMNS.filter(({ id, from = 0 }) => room >= from && has[id] !== false).map((one) => ({ ...one }));
  // With no column of its own, a project is under the name.
  if (!shown.some(({ id }) => id === "project") && longest.project)
    longest = { ...longest, name: Math.max(longest.name, ICON + distance.next + longest.project) };
  let left = room - shown.reduce((sum, { px }) => sum + px, 0) - GAP * (shown.length - 1);
  const give = (column, px) => {
    const more = Math.max(0, Math.min(left, px));
    column.px += more;
    left -= more;
  };
  // Only after each heading fits, and with few columns the words need it more.
  if (room >= UNDER_AT)
    for (const column of shown)
      if (column.most && !column.grow)
        give(column, Math.min(column.most, longest[column.id] ?? column.most) - column.px);
  // What's left goes to the names, up to the longest, then to the docs, and the rest is for the details.
  const shares = (from) => from.reduce((sum, { grow = 0 }) => sum + grow, 0),
    words = shown
      .filter(({ grow }) => grow)
      .toSorted((a, b) => (a.id === "doing" ? 1 : 0) - (b.id === "doing" ? 1 : 0));
  words.forEach((column, i) => {
    const rest = words.slice(i),
      most = rest.length > 1 ? Math.min(longest[column.id] ?? Infinity, column.most ?? Infinity) : Infinity;
    give(column, Math.min((left * column.grow) / shares(rest), most - column.px));
  });
  return shown.map((column) => ({ ...column, wide: Math.floor(column.px) }));
}

// { id, down }, as it was left, or the longest at its step first.
export function sortOf(text) {
  const [, id, way] = /^(\w+) (down|up)$/.exec(text ?? "") ?? [];
  return COLUMNS.some((one) => one.id === id) ? { id, down: way === "down" } : { ...AT_REST };
}
const AT_REST = { id: "time", down: true };
// What a press on a heading makes of it: that column the way it's most use, then the other way round, and a third goes back to how it was.
export function pressed(sort, id) {
  const first = Boolean(COLUMNS.find((one) => one.id === id).down);
  if (sort.id !== id) return { id, down: first };
  return sort.down === first ? { id, down: !first } : { ...AT_REST };
}
// What needs you first, then by the column, with those that have nothing there last either way, and otherwise as they were.
export function sorted(rows, { id, down }, now) {
  const { by } = COLUMNS.find((one) => one.id === id),
    first = ({ state }) => (state === "blocked" ? 0 : 1),
    values = new Map(rows.map((row) => [row, by(row, now)]));
  return rows.toSorted((a, b) => {
    const [x, y] = [values.get(a), values.get(b)];
    if (first(a) !== first(b)) return first(a) - first(b);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return (x < y ? -1 : x > y ? 1 : 0) * (down ? -1 : 1);
  });
}

// ---- drawing

const cut = (words, size, room) => (textPx(words, size) > room ? words : null);
const cell = ({ wide, right = undefined, lead = 0 }) =>
  h_flex()
    .w(wide)
    .pl(lead)
    .flex_none()
    .items_center()
    .when(Boolean(right), (el) => el.justify_end());
// Words in a cell, whole on hover where they're cut.
const words = (t, id, says, { wide }, tip = cut(says, TEXT, wide)) =>
  div()
    .id(id)
    .min_w(0)
    .truncate()
    .map(tipOn(t, id, tip))
    .child(says);

const CELLS = {
  name: (t, row, column, { under, compact }) => {
    const { lead } = namesOf(row.name, row.id),
      room = column.wide - ICON - distance.next;
    return h_flex()
      .min_w(0)
      .gap(distance.next) // As in every list of the page. An animal is wider than an icon.
      .items_start()
      .child(
        h_flex()
          .size(20)
          .w(ICON)
          .flex_none()
          .items_center()
          .children([rowAnimal(t, { ...row.app, animal: row.animal }, row)].filter(Boolean)),
      )
      .child(
        v_flex()
          .min_w(0)
          .child(
            h_flex()
              .min_w(0)
              .h(20)
              .items_start()
              .child(
                div()
                  .id(`name-${row.id}`)
                  .min_w(0)
                  .line_height(LEAD_TALL)
                  .truncate()
                  .text_size(LEAD)
                  .map((el) => taskWords(t, el, { needs: isLoud(row) }))
                  .map(tipOn(t, `name-${row.id}`, cut(lead, LEAD, room) && lead))
                  .child(lead),
              ),
          )
          .when(compact, (el) => el.child(CELLS.project(t, row, { wide: room }).h(18).line_height(WORDS_TALL)))
          .when(Boolean(under), (el) =>
            el.child(
              words(t, `under-${row.id}`, under, { wide: room }).h(18).line_height(WORDS_TALL).text_color(t.muted),
            ),
          ),
      );
  },
  project: (t, row, column) =>
    words(t, `project-${row.id}`, agentProject(row) || EVERYDAY, column)
      .text_ellipsis_middle()
      .text_color(t.muted),
  doing: (t, row, column, { says }) =>
    says
      ? words(t, `doing-${row.id}`, says, column).text_color(row.state === "wrong" ? stateWords(t, "wrong") : t.muted)
      : div(),
  // Its state in the words its card has, and then its step.
  step: (t, row, column, { turned, timed }) => {
    const name = besideState(row, timed),
      loud = row.state === "blocked" || row.state === "wrong",
      says = stateName(row.state) ?? "",
      step = name && stands(row, timed) <= column.wide - ICON - distance.icon ? name : "";
    return h_flex()
      .min_w(0)
      .gap(distance.icon)
      .items_center()
      .child(
        h_flex()
          .w(ICON)
          .flex_none()
          .justify_center()
          .children(turned ? [] : [stateMark(t, row.state, true)].filter(Boolean)),
      )
      .child(
        words(t, `step-${row.id}`, says, { wide: column.wide - ICON - distance.icon }).text_color(
          loud ? stateWords(t, row.state) : row.state === "idle" ? lookOf(t).faint : t.muted,
        ),
      )
      .when(Boolean(step), (el) =>
        el.child(
          div()
            .flex_none()
            .pl(distance.next - distance.icon)
            .text_color(t.dim)
            .child(step),
        ),
      );
  },
  time: (t, row, _column, { now }) => {
    const spent = spentOf(row, now);
    return spent === null
      ? div()
      : div()
          .id(`time-${row.id}`)
          .text_color(t.muted)
          .map(tipOn(t, `time-${row.id}`, row.time))
          .child(figures(duration(spent), TEXT));
  },
  shipped: (t, row, _column, { now }) => {
    const at = shippedAt(row);
    return at
      ? div()
          .text_color(t.muted)
          .child(figures(day(at, { now }), TEXT))
      : div();
  },
  context: (t, { context }) =>
    context
      ? div()
          .text_color(context.high ? t.nearly_full_words : t.muted)
          .child(figures(`${context.percent}%`, TEXT))
      : div(),
  doc: (t, row, column) =>
    row.doc
      ? div()
          .id(`table-doc-${row.id}`)
          .map(lightsWords(t, `table-doc-${row.id}`, { inside: true }))
          .min_w(0)
          .text_color(t.muted)
          .hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => {
            cx.stop_propagation(); // The row goes to the session.
            openDoc(row.doc.path);
          })
          .child(words(t, `doc-${row.id}`, row.doc.title, { wide: column.wide - column.lead }))
      : div(),
};

// The headings, which stay as they are while a row changes. The one it's sorted by has an arrow, on the side its column isn't lined up on.
function headings(t, columns, sort, pick) {
  return h_flex()
    .gap(GAP)
    .h(HEADS)
    .items_center()
    .children(
      columns.map((column) => {
        const { id, label, right } = column,
          on = sort.id === id,
          arrow = on
            ? [
                svg(`mods/tc-docs/arrow-${sort.down ? "down" : "up"}.svg`)
                  .size(12)
                  .flex_none()
                  .text_color(t.foreground),
              ]
            : [];
        return cell(column).child(
          lit(t, `agents-sort-${id}`, h_flex(), { radius: shortCorner(t, 24) })
            .h(24)
            .mx(-buttonSide.short)
            .px(buttonSide.short)
            .gap(distance.near)
            .items_center()
            .cursor_pointer()
            .text_size(SMALL)
            .whitespace_nowrap()
            .text_color(on ? t.foreground : t.dim)
            .hover((s) => s.text_color(t.foreground))
            .on_click((_e, cx) => pick(id, cx))
            .children(right ? [...arrow, div().child(label)] : [div().child(label), ...arrow]),
        );
      }),
    );
}

// Where the page turns the ring of each row at work, from the corner of the table. Over the rows are the headings, a group by its project
// takes 20 and its room, and a row is 1 more than `high` for the rule over it.
function turningIn(groups, byProject, columns, high) {
  const at = columns.findIndex(({ id }) => id === "step"),
    x = columns.slice(0, at).reduce((sum, { wide }) => sum + wide + GAP, 0) + ICON / 2,
    spots = [];
  let top = HEADS;
  for (const group of groups) {
    if (byProject) top += 20 + distance.blocks + distance.near;
    for (const agent of group.agents) {
      if (agent.state === "working") spots.push({ key: `work-${agent.address}`, x, y: top + 1 + high / 2 });
      top += 1 + high;
    }
  }
  return Object.assign(spots, { high: top });
}

export function table(t, view) {
  const { crew, at, clicks } = view,
    now = Date.now(),
    sort = sortOf(localStorage.getItem(SORT)),
    longest = longestIn(crew.was), // As they were when the pointer came over the page, so no column moves under it.
    columns = columnsIn(
      at.main,
      crew.all.some(({ doc }) => doc),
      longest,
      sort.id,
    ),
    // By what they were as the pointer came over the page, so no row moves under it.
    groups = inGroups({ ...crew, was: sorted(crew.was, sort, crew.at) }, view.byProject, sort),
    two = !columns.some(({ id }) => id === "doing"),
    compact = !columns.some(({ id }) => id === "project"),
    timed = longest.fewShipped && !columns.some(({ id }) => id === "shipped"),
    { rule } = lookOf(t),
    high = two ? TALL_TWO + 18 : compact ? TALL_TWO : TALL;
  view.turns?.spot("table", () => turningIn(groups, view.byProject, columns, high), t.motion?.cx);
  const pick = (id, cx) => {
    const { id: by, down } = pressed(sort, id);
    localStorage.setItem(SORT, `${by} ${down ? "down" : "up"}`);
    cx.notify();
  };
  return section(
    "table",
    v_flex()
      .child(headings(t, columns, sort, pick))
      .children(
        groups.flatMap((group) => [
          ...(view.byProject ? [groupHeading(t, group).mt(distance.blocks).mb(distance.near)] : []),
          ...group.agents.map((agent) => {
            const row = { ...agent, id: agent.address },
              says = clicks.says(row.id) ?? doing(row),
              // Centering two lines beside three would move the name down 9px until details arrive.
              under = two ? says || (row.born ? `Opened ${day(row.born, { now, within: true })}` : "No details") : "";
            return div()
              .border_t(1)
              .border_color(rule)
              .child(
                pressable(t, `work-${row.id}`, h_flex(), (cx) => clicks.press(row, cx, goTo))
                  .h(high)
                  .gap(GAP)
                  .items_center()
                  .children(
                    columns.map((column) =>
                      cell(column).child(
                        CELLS[column.id](t, row, column, {
                          now,
                          says,
                          compact,
                          under,
                          timed,
                          turned: view.turns?.has(`work-${row.id}`),
                        }),
                      ),
                    ),
                  ),
              );
          }),
        ]),
      ),
  );
}
