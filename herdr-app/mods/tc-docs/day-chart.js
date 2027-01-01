// The day as a picture, on Today: a lane for each part of your work with a column for each half hour, the hours you were around behind them, a number
// over each thing that's told under it, and what broke under the hours. shared/day-hours.js has what's on it and how it's said.
//
// What went wrong stands only under the hours, never through the lanes, so its red never meets a number or a bar.
//
// Under the hours too, and on the same ones, is what's ahead (shared/plan-hours.js), a row each: about when in the lanes' own column, what it is in the room
// the morning leaves, and its bar after Now. So what happened is over the hours and what's planned under them. A guess is a thin bar that fades
// out between when it may end and when it likely has, and a set time a sharp mark with its time in full.

import { h_flex } from "gpui-base";
import { div } from "gpui-kit";
import { hue } from "./shared/charts.js";
import {
  HALF,
  columnOf,
  columnSays,
  countSays,
  inColumn,
  labelled,
  lengthOf,
  liveIn,
  saysTime,
} from "./shared/day-hours.js";
import { textPx, wordLines } from "./shared/lines.js";
import { LINE_TALL, SMALL_TALL, TEXT, lookOf, mix, typeSize, textStyle, tallAt } from "./shared/look.js";
import { pretty } from "./shared/pretty.js";
import { curly } from "./shared/quotes.js";
import { across, at as alpha, paint, pathOf } from "./shared/shapes.js";
import { nameOf } from "./shared/steps.js";
import { stepLine } from "./shared/steps-view.js";
import { ended } from "./shared/today-front.js";

export const CHART = "front-hours";
const LANE = 28,
  NAME = Number.parseInt(SMALL_TALL, 10),
  PIN = 20,
  PINS = PIN + 8, // The row of numbers over the lanes.
  NAMES = 140, // As wide as the names of the lanes and the times of what's ahead get.
  AXIS = 30, // The hours under them.
  LABEL = 18, // One row of what broke.
  LABELS = 4, // As many rows of them as there can be, so each says what broke where it's narrow too.
  LABEL_MOST = 300,
  ROW = 28, // One thing ahead, as tall as a lane,
  STACKED = 48, // or with its bar under its words, where the morning leaves them no room.
  STEP_SAYS = 440, // From how much room for the words of a row what it's at is said beside its steps.
  WORDS = 340, // As little room as words get beside their bar.
  OVER_PLAN = 10, // What's ahead starts this far under the hours.
  BAR = 10, // Its bar, half as tall as what went live gets.
  EVERY = 6; // Hours between two that are named.
const set = (words) => pretty(curly(words));
const small = (words, color) =>
  div().whitespace_nowrap().text_size(typeSize.small).line_height(SMALL_TALL).text_color(color).child(words);
const at = (left, top, el) => div().absolute().left(left).top(top).child(el);

// The same number on the chart and beside what it stands for. While the pointer is on either, both are lit.
export const pin = (t, number, isLit = false) =>
  h_flex()
    .size(PIN)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded_full()
    .bg(isLit ? hue(t, "shipped", 0) : t.foreground)
    .text_color(t.background)
    .text_size(typeSize.small)
    .line_height(SMALL_TALL)
    .map(textStyle.name)
    .child(String(number));

// Where each number goes over its column, pushed apart so none covers another, and back from the edge.
export function pinsAt(middles, room) {
  const least = PIN + 4,
    lefts = [];
  for (const middle of middles) lefts.push(Math.max(middle - PIN / 2, (lefts.at(-1) ?? -Infinity) + least));
  for (let i = lefts.length - 1, most = room - PIN; i >= 0 && lefts[i] > most; i--, most -= least) lefts[i] = most;
  return lefts;
}

// How tall it all is, for the page's guess before it's measured.
export const chartTall = ({ lanes }, plan) =>
  PINS + lanes.length * LANE + AXIS + LABEL + 40 + (plan?.rows.length ?? 0) * ROW;

// What the pointer is on besides a column: a number over the hours, or a row of what's ahead.
const PINNED = "pin:",
  PLAN = "plan:";
export const pinId = (number) => PINNED + number;
const pinOver = (over, cards) => cards.find(({ number }) => number && pinId(number) === over) ?? null;
export const planOver = (over, plan) =>
  typeof over === "string" ? (plan?.rows.find(({ id }) => PLAN + id === over) ?? null) : null;

// `hours` are the day's (`hoursIn`), `cards` those told under it (`placed`), `now` in minutes or null for a day that's over, `over` the column the pointer is on
// and `point(column, cx)` says so. `open(id, cx)` shows that hour in Activity. `plan` is what's ahead (`planOn` in today-front.js) or null, and `goTo(row, cx)`
// opens what one of it is about. `lit` is the number that's pointed at, here or on its card, and `toCard(number, cx)` goes to that card.
export function dayChart(
  t,
  { hours, cards, now, room, over, point, open, plan = null, way = new Map(), goTo, lit = null, toCard },
) {
  const { lanes, here, wrong } = hours,
    ahead = plan ? [] : hours.ahead, // Each has a row of its own there.
    planRows = plan?.rows ?? [],
    long = lengthOf(
      { ...hours, ahead: [...hours.ahead, ...planRows.flatMap(({ high }) => (high ? [{ at: high }] : []))] },
      now,
    ),
    columns = (long * 60) / HALF,
    name =
      Math.min(
        NAMES,
        Math.max(
          0,
          ...[...lanes.map(({ name }) => name), ...planRows.map(({ when }) => when)].map((one) =>
            textPx(one, typeSize.small),
          ),
        ),
        Math.round(room * 0.3),
      ) + 12,
    plot = room - name,
    step = plot / columns,
    x = (minute) => name + Math.round((Math.min(minute, long * 60) / (long * 60)) * plot),
    pinned = cards.filter(({ number }) => number),
    top = pinned.length ? PINS : 0,
    high = lanes.length * LANE,
    foot = top + high + AXIS,
    many = lanes.map(({ its }) => {
      const counts = Array(columns).fill(0);
      for (const [minute] of its) counts[Math.min(columns - 1, columnOf(minute))]++;
      return counts;
    }),
    most = Math.max(3, ...many.flat()),
    wide = Math.max(2, Math.floor(step) - (step < 10 ? 2 : 4)),
    isTold = (lane, column) =>
      !pinned.length || pinned.some((card) => card.lane === lane && columnOf(card.at) === column),
    bar = (n, column, lane) => {
      const h = 10 + Math.round(((n - 1) / (most - 1)) * (LANE - 18)); // Level with its lane's name.
      return {
        x: name + Math.round(column * step + (step - wide) / 2),
        y: top + lane * LANE + Math.round((LANE - h) / 2),
        w: wide,
        h,
        r: 2,
      };
    },
    bars = (told) =>
      many.flatMap((counts, lane) =>
        counts.flatMap((n, column) => (n && isTold(lane, column) === told ? [bar(n, column, lane)] : [])),
      );
  const marks = [
      ...wrong.map((one) => ({ ...one, color: t.wrong })),
      ...ahead.map((one) => ({ ...one, color: t.muted })),
    ]
      .toSorted((a, b) => a.at - b.at)
      .map((one) => {
        const whole = `${saysTime(one.at)}: ${one.says}`,
          left = x(one.at),
          words = wordLines(whole, typeSize.small, Math.min(LABEL_MOST, Math.max(left, room - left) - 8), 1)[0]; // On its wider side.
        return { ...one, words, x: left, wide: textPx(words, typeSize.small) };
      }),
    places = labelled(marks, { room, rows: LABELS }),
    // Its line stops over the labels where it would go through the words of another, or has none of its own.
    isCrossed = (mark, i) =>
      !places[i] ||
      places.some(
        (one, n) => one && one.row < places[i].row && mark.x > one.left - 4 && mark.x < one.left + marks[n].wide + 4,
      ),
    rows = Math.max(0, ...places.map((place) => (place ? place.row + 1 : 0)), marks.length ? 1 : 0),
    named = Array.from({ length: Math.floor(long / EVERY) + 1 }, (_, i) => i * EVERY).map((hour) => {
      const words = saysTime(hour * 60),
        px = textPx(words, typeSize.small);
      return { words, px, left: Math.min(room - px, Math.max(0, x(hour * 60) - Math.round(px / 2))) };
    }),
    nowPx = textPx("Now", typeSize.small),
    isFree = ({ left, px }) => !marks.some((mark) => mark.x > left - 5 && mark.x < left + px + 5),
    // Beside its line, where nothing has happened yet, or among the hours where the day has no room left.
    isBeside = now !== null && lanes.length > 0 && x(now) + 8 + nowPx <= room,
    nowNamed =
      now === null || isBeside
        ? null
        : { px: nowPx, left: Math.min(room - nowPx, Math.max(name, x(now) - Math.round(nowPx / 2))) },
    // One that "Now" or the tick of a mark would stand on stays out, since the mark says the time itself.
    hoursNamed = named.filter(
      (one) =>
        isFree(one) && !(nowNamed && one.left < nowNamed.left + nowPx + 8 && one.left + one.px + 8 > nowNamed.left),
    ),
    lefts = pinsAt(
      pinned.map((card) => name + Math.round((columnOf(card.at) + 0.5) * step)),
      room,
    ),
    timed = planRows.filter(({ kind, from }) => kind !== "none" && from !== undefined).length,
    // With nothing that has an hour, like two at work on a morning with no schedule, there are only the rows.
    isBare = !lanes.length && !marks.length && !here.length && !timed,
    planTop = isBare ? 0 : foot + rows * LABEL + OVER_PLAN,
    isStacked = !isBare && now !== null && x(now) - name < WORDS,
    tall = isStacked ? STACKED : ROW,
    first = Math.max(
      0,
      planRows.findIndex(({ from }) => from !== undefined),
    ),
    // The lines of the hours go on between the bars, and not where nothing has a time.
    planLines =
      isStacked || !timed
        ? []
        : [
            ...named
              .map((_one, i) => x(i * EVERY * 60))
              .filter((left) => left > x(now) + 2)
              .map((left) => [left, lookOf(t).over]),
            [x(now), t.dim],
          ],
    planned = [
      ...planLines.map(([left, color]) =>
        div()
          .absolute()
          .left(left)
          .top(planTop + first * tall)
          .w(1)
          .h(timed * tall)
          .bg(color),
      ),
      ...planRows.map((row, i) =>
        planRow(t, row, {
          top: planTop + i * tall,
          tall,
          name,
          room,
          x,
          now,
          isStacked,
          isOver: over === PLAN + row.id,
          isLast: i === first + timed - 1,
          at: way.get(row.who),
          isSame: !isStacked && i > 0 && row.when === planRows[i - 1].when, // Said once for those that share it, as a calendar does.
        }),
      ),
    ],
    has = (column) => many.some((counts) => counts[column]) || marks.some((mark) => columnOf(mark.at) === column),
    columnAt = (e) => {
      if (!e.bounds?.width || !e.local_position) return null;
      const y = (e.local_position.y * room) / e.bounds.width,
        across = (e.local_position.x * room) / e.bounds.width,
        number = y < top ? lefts.findIndex((left) => across >= left - 2 && across < left + PIN + 2) : -1;
      if (number >= 0) return pinId(pinned[number].number);
      if (planRows.length && y >= planTop) {
        const row = planRows[Math.floor((y - planTop) / tall)];
        return row ? PLAN + row.id : null;
      }
      const column = Math.floor((across - name) / step);
      return column >= 0 && has(column) ? column : null;
    },
    pinLit = pinned.find(({ number }) => number === lit),
    column = pinLit ? columnOf(pinLit.at) : typeof over === "number" ? over : null;
  return div()
    .id(CHART)
    .relative()
    .flex_none()
    .w(room)
    .h(planRows.length ? planTop + planRows.length * tall : foot + rows * LABEL)
    .when(over !== null, (el) => el.cursor_pointer())
    .children(
      here.map(([from, to]) =>
        div()
          .absolute()
          .left(x(from))
          .w(Math.max(3, x(to) - x(from)))
          .top(top)
          .h(high)
          .rounded(4)
          .bg(mix(t.background, t.foreground, 0.07)),
      ),
    )
    .children(
      column === null
        ? []
        : [
            div()
              .absolute()
              .left(name + Math.round(column * step))
              .w(Math.max(3, Math.round(step)))
              .top(top)
              .h(high)
              .rounded(4)
              .bg(mix(t.background, t.foreground, 0.18)), // Clearly not one of the hours you were around.
          ],
    )
    .children(
      lanes.flatMap((lane, i) => [
        div()
          .absolute()
          .left(name)
          .right(0)
          .top(top + (i + 1) * LANE)
          .h(1)
          .bg(i === lanes.length - 1 ? lookOf(t).rule : lookOf(t).over),
        at(
          0,
          top + i * LANE + Math.round((LANE - NAME) / 2),
          small(lane.name, t.muted)
            .w(name - 12)
            .truncate(),
        ),
      ]),
    )
    .children(
      [false, true].flatMap((told) => {
        const some = bars(told),
          full = hue(t, "shipped", 0);
        return some.length ? [paint(pathOf(some), told ? full : mix(t.background, full, 0.65))] : [];
      }),
    )
    .children(
      now === null || isBare
        ? []
        : [
            div().absolute().left(x(now)).top(top).w(1).h(high).bg(t.dim),
            isBeside
              ? at(x(now) + 8, top + Math.round((LANE - NAME) / 2), small("Now", t.foreground))
              : at(nowNamed.left, top + high + 7, small("Now", t.foreground)),
          ],
    )
    .children((isBare ? [] : hoursNamed).map(({ words, left }) => at(left, top + high + 7, small(words, t.muted))))
    .children(
      marks.flatMap((mark, i) => [
        div()
          .absolute()
          .left(mark.x - 1)
          .top(top + high + 4)
          .w(2)
          .h(isCrossed(mark, i) ? AXIS - 8 : AXIS - 4 + places[i].row * LABEL + LABEL - 4)
          .rounded(1)
          .bg(mark.color),
        ...(places[i]
          ? [
              at(
                places[i].left,
                foot + places[i].row * LABEL - 2,
                small(set(mark.words), mark.color).when(places[i].left < mark.x, (el) => el.w(mark.wide).text_right()),
              ),
            ]
          : []),
      ]),
    )
    .children(pinned.map(({ number }, i) => at(lefts[i], 0, pin(t, number, number === lit))))
    .children(planned)
    .on_hover((isOver, cx) => {
      if (!isOver) point(null, cx);
    })
    .on_mouse_move((e, cx) => point(columnAt(e), cx))
    .on_click((_e, cx) => {
      const row = planOver(over, plan),
        card = pinOver(over, cards);
      point(null, cx); // A press leads away, where no leaving is heard.
      if (card) toCard(card.number, cx);
      else if (row) goTo(row, cx);
      else if (over !== null) open(columnId(hours, over), cx);
    });
}
// One thing ahead: about when, what it is, and its bar or its mark. Stacked, the words have a line of their own and the rest is under them.
function planRow(
  t,
  { who, says, when, kind, from, low, high, under, yours, isMany },
  { top, tall, name, room, x, now, isStacked, isOver, isLast, isSame, at: work },
) {
  const hasBar = from !== undefined,
    left = isStacked ? 0 : name,
    words = (isStacked || !hasBar ? room : x(now) - 12) - left, // Up to the line of Now, which never runs through them.
    line = Math.round((ROW - 20) / 2),
    middle = isStacked ? ROW + 6 : tall / 2,
    // What one with no time waits for stands where its bar would be, or its time.
    waits = !hasBar && under ? under : null,
    color = yours ? t.needs_words : t.muted,
    // How far one at work is, by its five steps, at the end of its words, and what it's at where that has room too.
    steps = work?.steps ?? null,
    step = steps?.find(({ at }) => at === "now"),
    stepSays = step && words >= STEP_SAYS ? nameOf(step) : null,
    time =
      isStacked && waits
        ? small(set(waits), color).w(room).truncate()
        : small(isSame ? "" : when, kind === "set" ? t.foreground : t.muted),
    body = (el, color) => el.text_size(TEXT).line_height(LINE_TALL).text_color(color);
  return (
    div()
      .absolute()
      .left(0)
      .top(top)
      .w(room)
      .h(tall)
      // A faint line between them, as the lanes have, since a bar can be far from its words.
      .children(
        hasBar && !isStacked && !isLast ? [div().absolute().left(name).right(0).bottom(0).h(1).bg(lookOf(t).over)] : [],
      )
      // Under its words there is no one line of Now to run through, so each has its piece of it.
      .children(
        hasBar && isStacked
          ? [
              div()
                .absolute()
                .left(x(now))
                .top(middle - 9)
                .w(1)
                .h(18)
                .bg(t.dim),
            ]
          : [],
      )
      .children(
        isOver
          ? [div().absolute().left(-8).right(-8).top(0).bottom(0).rounded(lookOf(t).corner).bg(lookOf(t).over)]
          : [],
      )
      .child(at(0, isStacked ? middle - NAME / 2 : line + 2, time))
      .child(
        at(
          left,
          line,
          h_flex()
            .w(words)
            .gap(12)
            .child(body(div().min_w(0).truncate(), isMany ? t.muted : t.foreground).child(set(says)))
            .children(
              waits && !isStacked
                ? [
                    body(
                      div()
                        .flex_none()
                        .max_w(Math.round(words * 0.5))
                        .truncate(),
                      color,
                    ).child(set(waits)),
                  ]
                : [],
            )
            .children(
              steps
                ? [
                    div().flex_1(),
                    ...(stepSays ? [small(stepSays, t.muted).flex_none()] : []),
                    h_flex()
                      .flex_none()
                      .h(20)
                      .items_center()
                      .child(stepLine(t, `front-${who}`, steps, work.state)),
                  ]
                : [],
            ),
        ),
      )
      .children(
        !hasBar
          ? []
          : kind === "set"
            ? [setMark(t, x(from), middle)]
            : [guessBar(t, kind, x(from), x(low), x(high), middle)],
      )
  );
}
const setMark = (t, left, middle) =>
  div()
    .absolute()
    .left(left - 1)
    .top(middle - 7)
    .w(2)
    .h(14)
    .rounded(1)
    .bg(t.foreground);
// Whole up to when half of such work is still going, and gone where most has ended.
function guessBar(t, kind, from, low, high, middle) {
  const left = from + (kind === "now" ? 1 : 2),
    wide = Math.max(12, high - left),
    color = kind === "now" ? mix(t.background, t.working, 0.75) : mix(t.background, t.foreground, 0.4);
  return paint(
    pathOf([{ x: left, y: middle - BAR / 2, w: wide, h: BAR, r: 2 }]),
    across(color, alpha(color, 0), Math.min(0.8, Math.max(0, (low - left) / wide)), 1),
  );
}
const marksIn = ({ wrong, ahead }, column) => [...wrong, ...ahead].filter((one) => columnOf(one.at) === column);
const columnId = (hours, column) => {
  const some = inColumn(hours.lanes, column);
  return some.length ? columnSays(some).id : (marksIn(hours, column)[0]?.id ?? null);
};

// The line over it: the day's count, or what the half hour under the pointer had.
// `isCounted` is for a page whose headline is that count already.
export function chartSays(t, { hours, cards = [], over, room, isCounted, plan = null, way = new Map() }) {
  const line = (words, color) =>
    div()
      .min_w(0)
      .truncate()
      .text_size(typeSize.lead)
      .line_height(tallAt(typeSize.lead))
      .text_color(color)
      .child(set(words));
  const row = h_flex().w(room).min_w(0).gap(8).min_h(LINE_TALL);
  const card = pinOver(over, cards);
  if (card)
    return row.child(line(saysTime(card.at), t.muted).flex_none()).child(line(card.title, t.foreground).flex_1());
  const ahead = planOver(over, plan);
  if (ahead) {
    const { next } = way.get(ahead.who) ?? {},
      more = [next && `Next: ${ended(next)}`, ahead.more].filter(Boolean).join(" ");
    return (
      row
        // What comes next is said nowhere else, so a long title leaves it half the line.
        .child(
          line(ahead.says, t.foreground)
            .flex_none()
            .max_w(next ? Math.round(room / 2) : room),
        )
        .children(more ? [line(more, t.muted)] : [])
    );
  }
  if (typeof over === "number") {
    const some = inColumn(hours.lanes, over),
      [mark] = marksIn(hours, over),
      its = some.length ? columnSays(some) : mark && { time: saysTime(mark.at), says: mark.says };
    if (its) return row.child(line(its.time, t.muted).flex_none()).child(line(its.says, t.foreground).flex_1());
  }
  const count = isCounted ? "Each green mark went live." : countSays(liveIn(hours)),
    notes = plan?.note
      ? [plan.note]
      : [
          hours.here.length ? "Shaded: you were around." : null,
          plan?.rows.some(({ high }) => high) ? "Fading: a guess." : null,
        ].filter(Boolean);
  // A note with no room for all of it stays out, and one that says why nothing starts is cut instead.
  let left = room - textPx(count, typeSize.lead);
  const shown = notes.filter((words) => {
    const needs = Math.ceil(textPx(words, typeSize.lead)) + 10;
    if (!plan?.note && needs > left) return false;
    left -= needs;
    return true;
  });
  return row.child(line(count, t.foreground).flex_none()).children(shown.map((words) => line(words, t.muted)));
}
