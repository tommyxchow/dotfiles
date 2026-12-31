// The day as a picture, on Today: a lane for each part of your work with a column for each half hour, the hours you were around behind them, a number
// over each thing that's told under it, and what broke or has a set time ahead under the hours. shared/day-hours.js has what's on it and how it's said.
//
// What went wrong stands only under the hours, never through the lanes, so its red never meets a number or a bar.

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
import { LINE_TALL, SMALL_TALL, lookOf, mix, typeSize, textStyle, tallAt } from "./shared/look.js";
import { pretty } from "./shared/pretty.js";
import { curly } from "./shared/quotes.js";
import { paint, pathOf } from "./shared/shapes.js";

export const CHART = "front-hours";
const LANE = 28,
  NAME = Number.parseInt(SMALL_TALL, 10),
  PIN = 20,
  PINS = PIN + 8, // The row of numbers over the lanes.
  NAMES = 132, // As wide as the names of the lanes get.
  AXIS = 30, // The hours under them.
  LABEL = 18, // One row of what broke.
  LABEL_MOST = 300,
  EVERY = 6; // Hours between two that are named.
const set = (words) => pretty(curly(words));
const small = (words, color) =>
  div().whitespace_nowrap().text_size(typeSize.small).line_height(SMALL_TALL).text_color(color).child(words);
const at = (left, top, el) => div().absolute().left(left).top(top).child(el);

// The same number on the chart and beside what it stands for.
export const pin = (t, number) =>
  h_flex()
    .size(PIN)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded_full()
    .bg(t.foreground)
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
export const chartTall = ({ lanes }) => PINS + lanes.length * LANE + AXIS + LABEL + 40;

// `hours` are the day's (`hoursIn`), `cards` those told under it (`placed`), `now` in minutes or null for a day that's over, `over` the column the pointer is on
// and `point(column, cx)` says so. `open(id, cx)` shows that hour in Activity.
export function dayChart(t, { hours, cards, now, room, over, point, open }) {
  const { lanes, here, wrong, ahead } = hours,
    long = lengthOf(hours, now),
    columns = (long * 60) / HALF,
    name =
      Math.min(NAMES, Math.max(...lanes.map(({ name }) => textPx(name, typeSize.small)), 0), Math.round(room * 0.3)) +
      12,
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
          words = wordLines(whole, typeSize.small, Math.min(LABEL_MOST, room), 1)[0];
        return { ...one, words, x: x(one.at), wide: textPx(words, typeSize.small) };
      }),
    places = labelled(marks, { room }),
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
      return { words, px, left: Math.min(room - px, Math.max(name, x(hour * 60) - Math.round(px / 2))) };
    }),
    nowPx = textPx("Now", typeSize.small),
    isFree = ({ left, px }) => !marks.some((mark) => mark.x > left - 5 && mark.x < left + px + 5),
    // Beside its line, where nothing has happened yet, or among the hours where the day has no room left.
    isBeside = now !== null && x(now) + 8 + nowPx <= room,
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
    has = (column) => many.some((counts) => counts[column]) || marks.some((mark) => columnOf(mark.at) === column),
    columnAt = (e) => {
      if (!e.bounds?.width || !e.local_position) return null;
      const column = Math.floor(((room * e.local_position.x) / e.bounds.width - name) / step);
      return column >= 0 && has(column) ? column : null;
    };
  return div()
    .id(CHART)
    .relative()
    .flex_none()
    .w(room)
    .h(foot + rows * LABEL)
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
      over === null
        ? []
        : [
            div()
              .absolute()
              .left(name + Math.round(over * step))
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
      now === null
        ? []
        : [
            div().absolute().left(x(now)).top(top).w(1).h(high).bg(t.dim),
            isBeside
              ? at(x(now) + 8, top + Math.round((LANE - NAME) / 2), small("Now", t.foreground))
              : at(nowNamed.left, top + high + 7, small("Now", t.foreground)),
          ],
    )
    .children(hoursNamed.map(({ words, left }) => at(left, top + high + 7, small(words, t.muted))))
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
    .children(pinned.map(({ number }, i) => at(lefts[i], 0, pin(t, number))))
    .on_hover((isOver, cx) => {
      if (!isOver) point(null, cx);
    })
    .on_mouse_move((e, cx) => point(columnAt(e), cx))
    .on_click((_e, cx) => {
      if (over !== null) open(columnId(hours, over), cx);
    });
}
const marksIn = ({ wrong, ahead }, column) => [...wrong, ...ahead].filter((one) => columnOf(one.at) === column);
const columnId = (hours, column) => {
  const some = inColumn(hours.lanes, column);
  return some.length ? columnSays(some).id : (marksIn(hours, column)[0]?.id ?? null);
};

// The line over it: the day's count, or what the half hour under the pointer had.
// `isCounted` is for a page whose headline is that count already.
export function chartSays(t, { hours, over, room, isCounted }) {
  const line = (words, color) =>
    div()
      .min_w(0)
      .truncate()
      .text_size(typeSize.lead)
      .line_height(tallAt(typeSize.lead))
      .text_color(color)
      .child(set(words));
  const row = h_flex().w(room).min_w(0).gap(8).min_h(LINE_TALL);
  if (over !== null) {
    const some = inColumn(hours.lanes, over),
      [mark] = marksIn(hours, over),
      its = some.length ? columnSays(some) : mark && { time: saysTime(mark.at), says: mark.says };
    if (its) return row.child(line(its.time, t.muted).flex_none()).child(line(its.says, t.foreground).flex_1());
  }
  return row
    .child(
      line(isCounted ? "Each mark is something that went live." : countSays(liveIn(hours)), t.foreground).flex_none(),
    )
    .children(hours.here.length ? [line("Shaded: you were around.", t.muted)] : []);
}
