// The work no agent here has, under the agents on Home and on Agents, as the sidebar lists it.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { dayOf } from "./shared/activity.js";
import { figuresPx, lineCounts } from "./shared/figures.js";
import { clock, pullAge, pullDates } from "./shared/format.js";
import { hueIn } from "./shared/agent-card.js";
import { textPx } from "./shared/lines.js";
import { LEAD_TALL, ICON, ROW, TEXT, distance, textStyle } from "./shared/look.js";
import { tipOn } from "./shared/tip.js";
import { stateName, stateWords } from "./shared/work-states.js";
import { called } from "./shared/session-name.js";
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
import { goTo, heading, icon, pressable, rows, section } from "./home-parts.js";
import { OUT_GAP, outArrow } from "./shared/outward.js";
import { LEAD, SECTION, SECTION_SHORT } from "./home-style.js";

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
    .gap(distance.next)
    .items_center()
    .child(icon(row.icon, has.on ? t.dim : hueIn(t, "wrong")))
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .gap(distance.next)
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
        2 * (ICON + distance.next) -
        textPx(row.name, LEAD * MEDIUM) -
        distance.next -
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
      .gap(distance.next)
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
          .gap(distance.next)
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
        .gap(distance.groups)
        .items_center()
        .child(heading(t, groups[0].id, groups[0].name, null, null, groups[0].says))
        .child(
          line(all[0], at.main - textPx(groups[0].name, LEAD * MEDIUM) - distance.groups)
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
