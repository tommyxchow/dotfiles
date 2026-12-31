// The agents by how far each has got: a table with a row each, the five steps across it, and how it stands now. Under it,
// and under the cards on Home and on Agents, the work no agent here has, as the sidebar lists it.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { dayOf } from "./shared/activity.js";
import { figuresPx, lineCounts } from "./shared/figures.js";
import { clock, pullAge, pullDates } from "./shared/format.js";
import { goalOf, hueIn } from "./shared/agent-card.js";
import { rowAnimal } from "./shared/plays.js";
import { textPx } from "./shared/lines.js";
import { leftOut, placeOf } from "./shared/projects.js";
import { LEAD_TALL, ICON, ROW, TEXT, lookOf, textStyle, WORDS_TALL } from "./shared/look.js";
import { STEPS } from "./shared/steps.js";
import { columnNames, columnsRoom, ringAt, sinceOf, statusBlock, statusPx, stepColumns } from "./shared/steps-view.js";
import { tipOn } from "./shared/tip.js";
import { RING, stateMark, stateName, stateWords, stepState } from "./shared/work-states.js";
import { called } from "./shared/session-name.js";
import { isLoud, taskWords, whoWords } from "./shared/names.js";
import { inLine, namesOf } from "./shared/who.js";
import { trade } from "./shared/row-end.js";
import {
  TO_SESSION,
  byline,
  changeMenu,
  grouped,
  isShown,
  pullMenu,
  shareline,
  showsCode,
  pageArrow,
} from "./shared/work-rows.js";
import { named as naming, namedPx, tipNaming, whoAre } from "./shared/session-line.js";
import { whoHas } from "./shared/failures.js";
import { failureCard, failureLine, failureMenu, rowButton } from "./shared/failure-view.js";
import { agentProject, goTo, groupHeading, heading, icon, inGroups, pressable, rows, section } from "./home-parts.js";
import { OUT_GAP, outArrow } from "./shared/outward.js";
import { LEAD, SECTION, SECTION_SHORT, SMALL, TABLE_AT, TABLE_ROW, columnsOf } from "./home-style.js";

// How it stands now, in words, and the color they take.
export function nowOf(t, { state, says, since, finished }) {
  const time = (at) => (at && dayOf(at) === dayOf(Date.now()) ? ` ${clock(at)}` : "");
  if (state === "blocked") return [says || "Needs an answer", stateWords(t, state)];
  if (state === "wrong") return [says || stateName(state), stateWords(t, state)];
  if (state === "shipped")
    return [`${stateName(state)}${finished?.kind === "shipped" ? time(finished.at) : ""}`, t.muted]; // `since` moves with a later turn.
  return [
    says || (state === "done" ? `${stateName(state)}${time(since)}` : (stateName(state) ?? stateName("idle"))),
    t.muted,
  ];
}

const NAME_LEAST = 90; // As in the sidebar.
const MEDIUM = 1.04; // How much wider the weight of a name is than plain words, as in answers.js.
const AFTER_STEPS = 16; // Between the last column and how it stands, so the two don't touch.
// A mark under each of the table's columns, joined. A skipped one says why on hover, Shipped what CI came to, and the one it's at how long it's been. With no step known it says so,
// since five empty marks would read as none of them done. Its state's mark goes with its words, clear of all five headings.
const stepsOf = (t, row, step, now, turned) =>
  !row.steps
    ? h_flex()
        .w(STEPS.length * step)
        .flex_none()
        .justify_center()
        .items_center()
        .text_color(t.dim)
        .child("No steps")
    : stepColumns(t, row.id, row.steps, now, step, {
        tall: 20,
        turned,
        each: ({ name, at, why, ci }, cell) => {
          const says = ci?.says ?? (at === "now" ? row.time : why && { title: `${name} skipped`, under: why });
          return cell.when(Boolean(says), (e) => e.map(tipOn(t, `why-${row.id}-${name}`, says)));
        },
      });

// Where the page turns the ring of a row at work, from the corner of all the rows. `row` is its top there.
function turningIn(t, row, top, columns, table, room) {
  if (stepState(row.state, row.wrong) !== "working") return null;
  const key = `work-${row.id}`,
    lead = room - statusPx(room);
  if (row.steps) {
    const at = table
      ? ringAt(t, row.id, row.steps, "working", columnsRoom(columns.step), { large: true })
      : ringAt(t, row.id, row.steps, "working", statusPx(room));
    // The table's line is at the middle of the row, the other's is the second of its two, 18 high each.
    const y = top + (table ? TABLE_ROW / 2 : (TABLE_ROW - 36) / 2 + 27);
    return at && { key, x: (table ? columns.name : lead) + at.x, y, px: at.px };
  }
  if (!table) return { key, x: lead + 7, y: top + TABLE_ROW / 2 }; // Before its words, in a slot 14 wide.
  // Before what it says now, or under its icon where there's no room for that column.
  if (columns.who > 0)
    return { key, x: columns.name + STEPS.length * columns.step + AFTER_STEPS - ICON / 2 - 8, y: top + TABLE_ROW / 2 };
  return { key, x: ICON / 2, y: top + (TABLE_ROW - 38) / 2 + 29 }; // The second line: 20, then 18.
}

function line(t, row, columns, table, room, clicks, turned = false) {
  const [stands, color] = nowOf(t, row),
    who = clicks.says(row.id) ?? stands,
    app = rowAnimal(t, { ...row.app, animal: row.animal }, row),
    { lead, quiet: beside, isTurned } = namesOf(row.name, row.id),
    repeated = !table && !row.steps && who === stateName(row.state),
    says = columns.who > 0 || repeated ? (row.task === who ? null : goalOf(row)) : who,
    under = isTurned ? inLine(beside, says) : says;
  const at = stepState(row.state, row.wrong);
  // What's cut has the whole of it on hover.
  const own = (table ? columns.name : room - statusPx(room)) - 16 - ICON - 8,
    whole = (words, size, room) => (textPx(words, size) > room ? words : null),
    full = inLine(lead, row.where),
    cut = whole(full, LEAD * MEDIUM, own),
    where = cut && row.place ? row.place : row.where;
  const quiet = columns.who > 0 ? t.muted : color === t.muted ? t.dim : color;
  // Use the space before Now, or under the app icon on a narrower row, without shortening either line.
  const mark = table && !row.steps && (turned ? div().size(RING) : stateMark(t, row.state));
  const marked = (words) =>
    mark
      ? h_flex()
          .items_center()
          .gap(8)
          .child(
            h_flex()
              .ml(-ICON - 8)
              .w(ICON)
              .flex_none()
              .justify_center()
              .child(mark),
          )
          .child(words.flex_1().min_w(0))
      : words;
  return pressable(t, `work-${row.id}`, h_flex(), (cx) => clicks.press(row, cx, goTo))
    .h(TABLE_ROW)
    .when(room >= 1200, (el) =>
      el.relative().child(div().absolute().left(0).right(0).bottom(0).h(1).bg(lookOf(t).rule)),
    )
    .flex_none()
    .items_center()
    .child(
      h_flex()
        .when(table, (e) => e.w(columns.name).flex_none())
        .when(!table, (e) => e.flex_1().min_w(0))
        .pr(16)
        .gap(8)
        .items_start()
        .child(h_flex().size(20).w(ICON).flex_none().items_center().children([app].filter(Boolean)))
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .child(
              h_flex()
                .gap(4)
                .child(
                  div()
                    .id(`name-${row.id}`)
                    .min_w(0)
                    .map(tipOn(t, `name-${row.id}`, row.hidden ? { title: cut || lead, under: row.hidden } : cut))
                    .h(20)
                    .line_height(LEAD_TALL)
                    .truncate()
                    .text_size(LEAD)
                    .map((e) => taskWords(t, e, { needs: isLoud(row) }))
                    .child(lead),
                )
                .when(Boolean(where), (e) =>
                  e.child(
                    whoWords(
                      t,
                      div()
                        .flex_none()
                        .max_w(Math.max(0, Math.floor(own / 2)))
                        .map(tipOn(t, `where-${row.id}`, cut || row.where, cut ? {} : { cut: LEAD }))
                        .truncate()
                        .text_ellipsis_middle()
                        .h(20)
                        .line_height(LEAD_TALL)
                        .text_size(LEAD),
                    ).child(where),
                  ),
                ),
            )
            .when(Boolean(under), (e) =>
              e.child(
                div()
                  .id(`under-${row.id}`)
                  .h(18)
                  .line_height(WORDS_TALL)
                  .truncate()
                  .text_color(quiet)
                  .map(tipOn(t, `under-${row.id}`, whole(under, TEXT, own)))
                  .child(under)
                  .map((words) => (columns.who ? words : marked(words))),
              ),
            ),
        ),
    )
    .child(
      table
        ? stepsOf(t, row, columns.step, at, turned)
        : statusBlock(
            t,
            row.id,
            { state: row.state, steps: row.steps, since: sinceOf(row), began: row.stepBegan, now: at },
            { width: statusPx(room), turned },
          ),
    )
    .when(columns.who > 0, (e) =>
      e.child(
        div()
          .id(`now-${row.id}`)
          .truncate()
          .text_color(color)
          .map(tipOn(t, `now-${row.id}`, whole(who, TEXT, columns.who - AFTER_STEPS)))
          .child(who)
          .map(marked)
          .ml(AFTER_STEPS)
          .flex_1()
          .min_w(0),
      ),
    );
}

// Agents, by their steps: every one, a session that only sits there too, or the page would seem to have lost it.
export function steps(t, { crew, at, clicks, byProject, usual, turns }) {
  const rowOf = (agent, grouped) => {
      const project = agentProject(agent),
        place = !grouped && placeOf(project, false, usual),
        hidden = !grouped && !place && leftOut(project, false, usual);
      return { ...agent, id: agent.address, where: place, place, hidden };
    },
    table = at.main >= TABLE_AT,
    columns = table ? columnsOf(at.main) : { who: 0 },
    groups = inGroups(crew, byProject),
    between = at.short ? SECTION_SHORT : SECTION;
  const spots = () => {
    const found = [];
    let top = table ? 28 : 0; // The columns' names and the room under them.
    for (const group of groups) {
      top += 20; // Its heading.
      for (const agent of group.agents) {
        const one = turningIn(t, rowOf(agent, group.name), top, columns, table, at.main);
        if (one) found.push(one);
        top += TABLE_ROW;
      }
      top += between;
    }
    return Object.assign(found, { high: top - between });
  };
  turns?.spot("steps", spots, t.motion?.cx);
  return section(
    "steps",
    v_flex()
      .when(table, (el) =>
        el.child(
          h_flex()
            .h(20)
            .text_size(SMALL)
            .text_color(t.dim)
            .child(div().w(columns.name).flex_none())
            .child(columnNames(STEPS, columns.step))
            .when(columns.who > 0, (e) => e.child(div().ml(AFTER_STEPS).child("Now"))),
        ),
      )
      .child(
        v_flex()
          .when(table, (el) => el.pt(8))
          .gap(between)
          .children(
            groups.map((group) =>
              v_flex()
                .child(groupHeading(t, group))
                .children(
                  group.agents.map((agent) => {
                    const row = rowOf(agent, group.name);
                    return line(t, row, columns, table, at.main, clicks, turns?.has(`work-${row.id}`));
                  }),
                ),
            ),
          ),
      ),
  );
}

function ageOf(t, row) {
  if (!row.number || !row.at) return [];
  const id = `loose-age-${row.id}`;
  return [
    div()
      .id(id)
      .flex_none()
      .text_color(t.dim)
      .map(tipOn(t, id, pullDates(row)))
      .child(pullAge(row.at)),
  ];
}
// One that CI failed: what it is, who has it and what failed, and Fix it at its end. Resting on it opens the card the sidebar has.
function failed(t, row, clicks, cards) {
  const id = `loose-${row.id}`,
    { failure } = row,
    has = whoHas(failure),
    leaving = (cx) => cards.hide(cx),
    clicked = clicks.says(row.id),
    goes = has.on && has.to?.address,
    button = rowButton(t, id, failure, leaving),
    age = ageOf(t, row);
  const el = pressable(t, id, h_flex(), (cx) => {
    leaving(cx);
    clicks.press(row, cx, goTo);
  })
    .map(failureMenu(t, failure, leaving, row.repo))
    .h(ROW)
    .gap(8)
    .items_center()
    .child(icon(row.icon, has.on ? t.dim : hueIn(t, "wrong")))
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .gap(8)
        .items_baseline()
        .child(
          div()
            .min_w(Math.min(NAME_LEAST, Math.ceil(textPx(row.name, LEAD))))
            .truncate()
            .text_size(LEAD)
            .line_height(LEAD_TALL)
            .map(textStyle.row)
            .text_color(t.foreground)
            .child(row.name),
        )
        .child(
          h_flex()
            .min_w(0)
            .text_color(t.muted)
            // Words come first, though none show, or the line would stand on the bottom of the icon a session has.
            .children(has.to?.address ? [div().w(0).overflow_hidden().child("\u200b")] : [])
            .children(clicked ? [div().child(clicked)] : failureLine(t, failure, has))
            // A failed push has no age, so the button still has the end of its row.
            .children(
              button && !age.length && !goes ? [h_flex().h(LEAD).flex_none().ml(OUT_GAP).child(outArrow(t))] : [],
            ),
        ),
    )
    .children(button ? [button] : [])
    .children(age)
    .children(
      button && !age.length ? [] : [goes ? icon("mods/tc-docs/arrow-right.svg", t.dim, 12) : pageArrow(t, row)],
    );
  return cards.card(id, t, el, () =>
    failureCard(t, { id: row.id, icon: row.icon, kind: row.kind, title: row.name, failure }, leaving),
  );
}

// The work no agent here has, as the sidebar has it: "Retry failed uploads  #37 in review", and which sessions it could be
// from. The only row has its heading beside it on a page with one column, so what's under it on Home stays in sight.
export function loose({ loose: all, at }) {
  const groups = grouped(all);
  return groups.length ? (t, { clicks, cards }) => looseIn(t, { all, groups, at, clicks, cards }) : null;
}
function looseIn(t, { all, groups, at, clicks, cards }) {
  const line = (row, room = at.main) => {
    if (row.failure) return failed(t, row, clicks, cards);
    const [who, color] = nowOf(t, row),
      hue = color === t.muted ? t.dim : color,
      clicked = clicks.says(row.id),
      counts = !clicked && row.counts,
      said = (by) => [who, by].filter(Boolean).join(", ");
    // The whole line or none of the names: cut, they were pieces of three. All of them are on hover then.
    const whole = said(byline(row.by)),
      left =
        room -
        2 * (ICON + 8) -
        textPx(row.name, LEAD * MEDIUM) -
        8 -
        (counts ? figuresPx(`${counts.added ?? ""}${counts.removed ?? ""}`, TEXT) + 10 : 0);
    const short = !clicked && namedPx(whole, whoAre(row.by)) > left && shareline(row.by),
      stands = clicked ?? (short ? said(short) : whole);
    const every =
      short &&
      tipOn(t, `loose-stands-${row.id}`, byline(row.by, Infinity).replace(/^s/, "S"), tipNaming(t, whoAre(row.by)));
    // The icon has the color it has in the sidebar. The name is larger than the words after it, so they share a baseline.
    // Sessions' names can be whole phrases, so those are cut first, then what isn't pushed. A pull request's
    // few words stay whole, and a name keeps a dozen letters.
    const code = showsCode(row);
    return pressable(t, `loose-${row.id}`, h_flex(), (cx) => clicks.press(row, cx, goTo))
      .when(isShown(row), (e) => e.bg(t.selected))
      .when(code, (e) => e.map(changeMenu(row)))
      .when(Boolean(row.repo), (e) => e.map(pullMenu(row)))
      .h(ROW)
      .gap(8)
      .items_center()
      .child(
        div()
          .id(`loose-kind-${row.id}`)
          .flex_none()
          .map(tipOn(t, `loose-kind-${row.id}`, row.kind))
          .child(icon(row.icon, hueIn(t, row.hue) ?? t.dim)),
      )
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .gap(8)
          .items_baseline()
          .child(
            div()
              .id(`loose-name-${row.id}`)
              .min_w(Math.min(NAME_LEAST, Math.ceil(textPx(row.name, LEAD))))
              .truncate()
              .text_ellipsis_middle()
              .map(tipOn(t, `loose-name-${row.id}`, row.name, { cut: LEAD }))
              .text_size(LEAD)
              .line_height(LEAD_TALL)
              .map(textStyle.row)
              .text_color(t.foreground)
              .child(row.name),
          )
          .when(Boolean(counts), (e) => e.child(lineCounts(t, counts, TEXT).mr(-3))) // As far from its words as from each other.
          .child(
            (row.by?.length && !clicked ? h_flex() : div())
              .id(`loose-stands-${row.id}`)
              .map((e) => (row.url && !row.by?.length && !row.parked ? e.flex_none() : e.min_w(0).truncate()))
              .map(every || tipOn(t, `loose-stands-${row.id}`, stands, { cut: TEXT }))
              .text_color(hue)
              .map((e) =>
                row.by?.length && !clicked ? e.children(naming(t, stands, whoAre(row.by))) : e.child(stands),
              ),
          ),
      )
      .children(ageOf(t, row))
      .children(
        !code
          ? [row.url ? pageArrow(t, row) : icon("mods/tc-docs/arrow-right.svg", t.dim, 12)]
          : row.address
            ? [
                trade(t, `loose-${row.id}`, null, {
                  id: `loose-${row.id}-session`,
                  icon: TO_SESSION.icon,
                  tip: row.opens ? `Go to ${called(row.opens)}` : TO_SESSION.label,
                  line: ICON,
                  keeps: isShown(row),
                  does: (cx) => clicks.go(row, cx, goTo),
                }),
              ]
            : [],
      );
  };
  if (all.length === 1 && at.abreast)
    return section(
      "loose",
      h_flex()
        .gap(20)
        .items_center()
        .child(heading(t, groups[0].id, groups[0].name, null, null, groups[0].says))
        .child(
          line(all[0], at.main - textPx(groups[0].name, LEAD * MEDIUM) - 20)
            .flex_1()
            .min_w(0),
        ),
    );
  return v_flex()
    .id("section-loose")
    .w_full()
    .flex_none()
    .gap(at.short ? SECTION_SHORT : SECTION)
    .children(
      groups.map((group) =>
        section(
          group.id,
          heading(t, group.id, group.name, group.rows.filter((row) => !row.parked).length, null, group.says),
          rows((ROW - 20) / 2, ...group.rows.map((row) => line(row))),
        ),
      ),
    );
}
