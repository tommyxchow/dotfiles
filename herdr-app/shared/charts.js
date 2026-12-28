// The charts our pages and cards draw, out of Herdr's own shapes: columns by the day, a dot for each thing, hours as cells, a value against
// what's usual, and bars in a list. All of them follow the same few rules, so a page of them reads as one:
//
//   - Charts by the day share their columns to the pixel (`slotsIn`), and one `Pointed`: the day under the pointer is lit in all of them. What
//     that day had goes in the line of words a page has over each chart, so nothing ever covers one.
//   - A part is named beside its mark, never in a key. Parts of one chart are steps of one color, from strong to faint, so they tell apart
//     in gray too, and no chart needs red told from green.
//   - Red isn't a chart's color. It means something needs you now, and a chart is about what was.
//   - Bars start at zero. A scale that doesn't says so beside it.
//
// The numbers come already read and summed, since a draw has no time for that. Everything of one color in a chart by the day is one drawing, and
// it's kept for as long as the list it's of (`once`), so hold on to that from one draw to the next, and make a new one when the numbers change.
// Give each chart a view of its own (row-views.js), and have `Pointed` draw those that follow it.

import { div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings } from "herdr";
import {
  dotAt,
  dotsIn,
  namedOf,
  nearestSlot,
  onLog,
  scaleTicks,
  seriesSlots,
  stackOf,
  strengthOf,
} from "./chart-math.js";
import { thousands } from "./format.js";
import { figures } from "./figures.js";
import { textPx } from "./lines.js";
import { TEXT, lookOf, mix, typeSize } from "./look.js";
import { boxes, paint, pathOf } from "./shapes.js";
import { tipOn } from "./tip.js";

export const SMALL = typeSize.small, // The words under and beside a chart.
  AXIS = 22; // The room the days' names take under one.
const ROUND = 2;

// What color a chart has says what it's about, the same as that has elsewhere: usage is the gray of the plan's ring, what shipped is green, and
// what you did is the blue-green of a decision. `steps` are for its parts, the strongest first.
const HUES = { usage: "foreground", shipped: "finished", you: "decided", work: "muted" };
// Usage has steps of its own. It's nearly white, and at full strength its columns outshone every word on the page, while its last parts have to
// be seen against the page, or a column looks shorter than it is.
const STEPS = [0.92, 0.6, 0.38, 0.22, 0.13],
  OWN_STEPS = { usage: [0.61, 0.42, 0.31, 0.23, 0.17] };
export const hue = (t, name, step = 0) =>
  mix(t.background, t[HUES[name]], (OWN_STEPS[name] ?? STEPS)[Math.min(step, STEPS.length - 1)]);

// Which day the pointer is on, for every chart of a page. `draw(cx)` draws what follows it.
export class Pointed {
  constructor(draw) {
    this.at = null;
    this.over = null; // The chart it's on, by its id.
    this.draw = draw;
  }
  to(i, cx, chart) {
    this.over = chart;
    if (this.at === i) return;
    this.at = i;
    this.draw(cx);
  }
  // Herdr says a column was left after the next one was entered, and that can be the same day in the chart below, so only the one it's on puts
  // it out.
  leave(i, cx, chart) {
    if (this.at !== i || this.over !== chart) return;
    this.at = this.over = null;
    this.draw(cx);
  }
}

// What hears the pointer over a chart by the day: a strip for each, as wide as its column and half the gaps beside it, so it's always on one.
// `press(i, x, y)` is a press on that day's, from its column's left edge and the chart's top, in our own pixels, and `over` the pointer there, for the
// days `isOn` says have one.
function dayZones(t, id, { slots, tall, pointed, press = null, over: moved = null, isOn = (_i) => true }) {
  const edge = (i) =>
    i <= 0
      ? 0
      : i >= slots.length
        ? slots.at(-1).x + slots.at(-1).w
        : Math.round((slots[i - 1].x + slots[i - 1].w + slots[i].x) / 2);
  const at = (i, does) => (e, cx) => {
    if (!e.bounds?.width || !e.local_position) return;
    const zoom = e.bounds.width / (edge(i + 1) - edge(i));
    does(i, e.local_position.x / zoom + edge(i) - slots[i].x, e.local_position.y / zoom, cx);
  };
  return slots.map((_, i) =>
    div()
      .id(`${id}-day-${i}`)
      .absolute()
      .top(0)
      .left(edge(i))
      .w(edge(i + 1) - edge(i))
      .h(tall)
      .when(pointed.at === i, (el) => el.bg(lookOf(t).over).rounded(4))
      .on_hover((over, cx) => (over ? pointed.to(i, cx, id) : pointed.leave(i, cx, id)))
      .when(Boolean(press) && isOn(i), (el) =>
        el
          .cursor_pointer()
          .on_mouse_down("left", at(i, press))
          .when(Boolean(moved), (el) => el.on_mouse_move(at(i, moved))),
      ),
  );
}

// Something `room` wide and `tall` to draw a chart in, with the line it stands on.
const plot = (t, id, room, tall, floor = true) =>
  div()
    .id(id)
    .relative()
    .flex_none()
    .w(room)
    .h(tall)
    .when(floor, (el) => el.child(div().absolute().left(0).right(0).top(tall).h(1).bg(lookOf(t).rule)));
const word = (color, words, size = SMALL) =>
  div().absolute().whitespace_nowrap().text_size(size).line_height("16px").text_color(color).child(words);

// Under the last chart of a set, or each: the days' names, the last one and the one pointed at in ink.
export function dayNames(t, { slots, names, pointed }) {
  const widest = Math.max(...names.map((name) => textPx(name, SMALL))) + 8,
    slot = slots.length > 1 ? slots[1].x - slots[0].x : widest,
    shown = namedOf(slots.length, slot, widest),
    end = slots.at(-1).x + slots.at(-1).w,
    // In the middle under its day. The first goes no further left than the page's words, and the last can go past the chart, where nothing else is.
    px = (i) => Math.ceil(textPx(names[i], SMALL)) + 2,
    left = (i) => Math.max(0, Math.round(slots[i].x + slots[i].w / 2 - px(i) / 2)),
    // One that would touch the name of the day pointed at gives way to it, and so does one that would touch the last day's.
    meets = (i, other) => i !== other && left(i) < left(other) + px(other) + 4 && left(other) < left(i) + px(i) + 4,
    last = names.length - 1,
    { at } = pointed,
    isHidden = (i) => i !== at && ((at !== null && meets(i, at)) || meets(i, last));
  return div()
    .relative()
    .flex_none()
    .h(AXIS)
    .w(end)
    .children(
      names.flatMap((name, i) =>
        shown[i] || pointed.at === i
          ? [
              div()
                .absolute()
                .top(5)
                .left(left(i))
                .w(px(i))
                .text_center()
                .whitespace_nowrap()
                .text_size(SMALL)
                .line_height("16px")
                .text_color(pointed.at === i || i === slots.length - 1 ? t.foreground : t.dim)
                .when(isHidden(i), (el) => el.opacity(0))
                .child(name),
            ]
          : [],
      ),
    );
}

// What a chart works out from `data`, kept with it. The pointer has a chart drawn again at each step, and a month's dots alone are some ten
// thousand calls into Herdr.
const worked = new WeakMap();
function once(data, { slots, tall, more = "" }, make) {
  const key = [slots.length, slots[0].w, slots.at(-1).x, tall, more].join(" ");
  if (worked.get(data)?.key !== key) worked.set(data, { key, it: make() });
  return worked.get(data).it;
}

// One path per color. A stack can grow either way from zero. Separate columns each have a stack of one.
function columnPaths(slots, parts, high, most, floor, down = false, grouped = false) {
  const bars = parts.map(() => []);
  const heights = slots.map(({ x, w }, i) => {
    const values = parts.map((part) => Math.max(0, (down ? -1 : 1) * (part.values[i] ?? 0))),
      sizes = grouped ? values.map((n) => stackOf([n], high, most)[0]) : stackOf(values, high, most),
      width = grouped ? w / parts.length : w;
    let drawn = 0;
    for (const [k, h] of sizes.entries()) {
      if (!h) continue;
      const gap = !grouped && k && h > 2 ? 1 : 0;
      bars[k].push({
        x: x + (grouped ? k * width : 0),
        w: width - (grouped && width > 2 ? 1 : 0),
        y: down ? floor + drawn + gap : floor - drawn - h,
        h: h - gap,
        r: ROUND,
      });
      if (!grouped) drawn += h;
    }
    return drawn;
  });
  return { heights, paths: bars.map((all) => pathOf(all)) };
}

// How much each day had, in parts. `parts` are { name, values, color }, the first at the bottom, and a page's gap is left between two of them. `tops`
// are the words over each column, left out where they don't fit.
export function dayColumns(t, id, { room, tall, slots, parts, tops = [], most, pointed }) {
  const over = 18, // For the words over the tallest.
    high = tall - (tops.length ? over : 0),
    apart = slots.length > 1 ? slots[1].x - slots[0].x : room;
  const { heights, paths } = once(parts, { slots, tall, more: `${high} ${most}` }, () =>
    columnPaths(slots, parts, high, most, tall),
  );
  return plot(t, id, room, tall)
    .children(dayZones(t, id, { slots, tall, pointed }))
    .children(parts.map(({ color }, k) => paint(paths[k], color)))
    .children(
      tops.flatMap((words, i) => {
        const { x, w } = slots[i],
          px = textPx(words, SMALL);
        return px > apart - 4
          ? []
          : [
              word(pointed.at === i ? t.foreground : t.muted, words)
                .left(Math.round(x + (w - px) / 2))
                .top(tall - heights[i] - over),
            ];
      }),
    );
}

// A break stays a break, even where there's only one observation between two of them.
function linesOf(values, slots, y) {
  const path = PathBuilder.stroke(2),
    dots = [];
  let joining = false;
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (value === null) {
      joining = false;
      continue;
    }
    const x = slots[i].x,
      top = y(value);
    if (joining) path.line_to(x, top);
    else if (values[i + 1] == null) dots.push({ x: x - 2, y: top - 2, w: 4, h: 4, r: 2 });
    else path.move_to(x, top);
    joining = true;
  }
  return [path.build(), ...(dots.length ? [pathOf(dots)] : [])];
}

function dashed(width, y) {
  const path = PathBuilder.stroke(1.5);
  for (let x = 0; x < width; x += 10) path.move_to(x, y).line_to(Math.min(x + 6, width), y);
  return path.build();
}

// Keep the event above its row, outside the range of measured values.
function eventAt(t, id, { words }, x, width) {
  const left = x > width / 2;
  return [
    div()
      .id(`${id}-event`)
      .absolute()
      .left(x - 4)
      .top(-16)
      .size(8)
      .rounded_full()
      .bg(t.error),
    word(t.foreground, words)
      .top(-20)
      .truncate()
      .when(left, (e) => e.right(width - x + 10).max_w(x - 10))
      .when(!left, (e) => e.left(x + 10).max_w(width - x - 10))
      .map(tipOn(t, `${id}-event-label`, words, { cut: SMALL })),
  ];
}

// The series of a table. Only the marks and names that fit get elements, with one hit area for the whole plot.
export function seriesPlot(t, id, { chart, room, tall, pointed, colors, hidden, current = chart.names.length - 1 }) {
  const { names, kind, parts, scale } = chart,
    line = kind === "line";
  const { slots, width, ticks, paths, labels, y } = once(
    chart,
    {
      slots: [{ x: room, w: room }],
      tall,
      more: [...hidden].join(","),
    },
    () => {
      const ticks = scaleTicks(scale).map(({ at, value }) => ({
        at,
        value,
        says: (Number.isInteger(value) ? thousands(value) : String(value)).replace("-", "−"),
      }));
      const width = Math.max(24, room - 12 - Math.max(...ticks.map(({ says }) => textPx(says, SMALL)))),
        slots = seriesSlots(names.length, width, line),
        high = ticks.at(-1).value,
        low = ticks[0].value,
        y = (n) => ((high - n) / (high - low)) * tall,
        floor = Math.round(y(0)),
        visible = parts.filter((_, k) => !hidden.has(k)),
        paths = visible.map(() => []);
      if (line)
        visible.forEach(({ values, limit }, k) => {
          paths[k] = limit ? [dashed(width, y(values[0]))] : linesOf(values, slots, y);
        });
      else
        for (const down of [false, true]) {
          const most = down ? -low : high;
          if (!most || !visible.length) continue;
          const columns = columnPaths(
            slots,
            visible,
            down ? tall - floor : floor,
            most,
            floor,
            down,
            kind === "bar" && visible.length > 1,
          );
          columns.paths.forEach((path, k) => paths[k].push(path));
        }
      const labels = [],
        last = names.length - 1;
      // Lay out the two ends first, then fill the room between them.
      const span = Math.min(width / 2, 110),
        label = (i) => {
          const w = Math.min(span, textPx(names[i], SMALL) + 4);
          return { i, w, x: Math.max(0, Math.min(width - w, slots[i].x + (slots[i].w - w) / 2)) };
        };
      const end = label(last);
      for (let i = 0; i < last; i++) {
        const previous = labels.at(-1);
        if (previous && slots[i].x + slots[i].w / 2 < previous.x + previous.w + 16) continue;
        const next = label(i);
        if (next.x + next.w <= end.x - 12 && (!previous || next.x >= previous.x + previous.w + 16)) labels.push(next);
      }
      labels.push(end);
      return { slots, width, ticks, paths, labels, y };
    },
  );
  const ink = colors.filter((_, k) => !hidden.has(k)),
    { at } = pointed,
    x = at === null ? null : slots[at].x + slots[at].w / 2;
  const graph = plot(t, id, width, tall, false)
    .children(chart.event ? eventAt(t, id, chart.event, slots[chart.event.at].x, width) : [])
    .children(
      ticks.map((tick) =>
        div()
          .absolute()
          .left(0)
          .right(0)
          .top(Math.round(y(tick.value)))
          .h(1)
          .bg(tick.value ? lookOf(t).over : lookOf(t).rule),
      ),
    )
    .when(at !== null, (e) =>
      e.child(
        div()
          .absolute()
          .top(0)
          .h(tall)
          .left(line ? Math.round(x) : slots[at].x)
          .w(line ? 1 : Math.max(1, slots[at].w))
          .bg(line ? t.dim : t.hover),
      ),
    )
    .children(paths.flatMap((all, k) => all.map((p) => paint(p, ink[k]))))
    .children(
      !line || at === null
        ? []
        : parts.flatMap(({ values }, k) =>
            hidden.has(k) || values[at] === null
              ? []
              : [
                  div()
                    .absolute()
                    .left(x - 4)
                    .top(y(values[at]) - 4)
                    .size(8)
                    .rounded_full()
                    .bg(colors[k])
                    .border_1()
                    .border_color(t.background),
                ],
          ),
    )
    .on_mouse_move((e, cx) => {
      if (e.bounds?.width && e.local_position)
        pointed.to(nearestSlot(slots, (width * e.local_position.x) / e.bounds.width), cx, id);
    })
    .tab_index(0)
    .focus((s) => s.border_1().border_color(t.focus))
    .on_key_down((e, cx) => {
      if (e.key !== "left" && e.key !== "right") return;
      const last = names.length - 1;
      pointed.to(Math.min(last, Math.max(0, (pointed.at ?? current) + (e.key === "left" ? -1 : 1))), cx, id);
      cx.stop_propagation();
    });
  return v_flex()
    .w(room)
    .flex_none()
    .child(
      h_flex()
        .gap(10)
        .child(graph)
        .child(tickNames(t, { room: room - width - 10, tall, ticks, inset: 0 })),
    )
    .child(
      div()
        .relative()
        .w(width)
        .h(AXIS)
        .children(labels.map(({ x, w, i }) => word(t.muted, names[i]).left(x).w(w).top(6).truncate().text_center())),
    );
}
// The parts' names, each level with its own part of the last column, pushed apart where two would touch. `room` is the same for all that stand
// at the right of a chart, or what's beside them would start at another place in each.
export function partNames(t, { room, tall, parts, most, over = 18 }) {
  const heights = stackOf(
    parts.map(({ values }) => values.at(-1)),
    tall - over,
    most,
  );
  let low = tall + 4;
  const tops = heights.map((h, k) => {
    const middle = tall - heights.slice(0, k).reduce((all, h) => all + h, 0) - h / 2;
    return (low = Math.round(Math.min(low - 16, middle - 8)));
  });
  // Small parts on a big one would climb out over the chart, so the top one stops there and presses those under it down.
  for (let k = tops.length - 1, high = 0; k >= 0; k--, high += 16) tops[k] = Math.max(tops[k], high);
  return div()
    .relative()
    .flex_none()
    .h(tall)
    .w(room)
    .children(
      parts.map(({ name, color }, k) =>
        h_flex()
          .absolute()
          .left(0)
          .top(tops[k])
          .h(16)
          .gap(6)
          .items_center()
          .child(div().w(6).h(2).bg(color))
          .child(
            div()
              .w(room - 12)
              .truncate()
              .text_size(SMALL)
              .line_height("16px")
              .text_color(t.muted)
              .child(name)
              .map(tipOn(t, `part-${k}-name`, name, { cut: SMALL })),
          ),
      ),
    );
}

// A dot for each thing of a day, by how long it took, with a line at the day's middle one. `days` are { shares, middle }, each from 0 at the
// bottom to 1, and `ticks` are { at, says } on the same scale. A row of dots is as wide as its day at most, so where a day is narrow, as in a
// month, the busiest rows are full and no longer show how many there were.
// `onPick` is told of a press as { day, nth }, or null for one in the open, and `onNear` of the dot a press would pick, which is `near`.
export function dayDots(
  t,
  id,
  { room, tall, slots, days, ticks, color, pointed, picked = null, onPick = null, near = null, onNear = null },
) {
  const DOT = 4,
    y = (share) => Math.round((1 - share) * (tall - DOT)) + DOT / 2,
    zoom = settings().zoom ?? 1,
    // Each starts on a whole pixel of the screen, or at some zooms one row's are round and the next one's narrow.
    snap = (px) => Math.round(px * zoom) / zoom,
    { all, path } = once(days, { slots, tall, more: String(zoom) }, () => {
      const all = days.map(({ shares }, i) =>
        dotsIn(shares, { w: slots[i].w, tall, dot: DOT }).map(({ x, y, nth }) => ({
          x: snap(slots[i].x + x) - slots[i].x,
          y: snap(y),
          nth,
        })),
      );
      return {
        all,
        path: pathOf(
          all.flatMap((dots, i) => dots.map(({ x, y }) => ({ x: slots[i].x + x, y, w: DOT, h: DOT, r: DOT / 2 }))),
        ),
      };
    }),
    found = (at) => at && all[at.day]?.find(({ nth }) => nth === at.nth),
    spot = (at) => {
      const dot = dotAt(all[at.i], at.x, at.y, DOT);
      return dot && { day: at.i, nth: dot.nth };
    },
    // The one the pointer means has the look of the picked one before the press, since a dot is small and the next one close.
    lit = [picked, pointed.at === near?.day ? near : null].flatMap((at) => (found(at) ? [{ at, dot: found(at) }] : []));
  return (
    plot(t, id, room, tall)
      .children(ticks.map(({ at }) => div().absolute().left(0).right(0).top(y(at)).h(1).bg(lookOf(t).over)))
      .children(
        dayZones(t, id, {
          slots,
          tall,
          pointed,
          isOn: (i) => all[i].length > 0,
          press: onPick && ((i, x, y, cx) => onPick(spot({ i, x, y }), cx)),
          over: onNear && ((i, x, y, cx) => onNear(spot({ i, x, y }), cx)),
        }),
      )
      .child(paint(path, color))
      .children(
        days.flatMap(({ middle }, i) =>
          middle === null
            ? []
            : [
                div()
                  .absolute()
                  .left(slots[i].x)
                  .w(slots[i].w)
                  .top(y(middle) - 1)
                  .h(2)
                  .rounded(1)
                  .bg(t.foreground),
              ],
        ),
      )
      // In ink and with a ring of the page around it, so it stands out where dots lie close.
      .children(
        lit.map(({ at, dot }) =>
          div()
            .absolute()
            .left(slots[at.day].x + dot.x - 3)
            .top(dot.y - 3)
            .size(DOT + 6)
            .rounded_full()
            .border_2()
            .border_color(t.background)
            .bg(t.foreground),
        ),
      )
  );
}
// The scale's names at the right of a chart, each level with its line.
export const tickNames = (t, { room, tall, ticks, inset = 4 }) =>
  div()
    .relative()
    .flex_none()
    .h(tall)
    .w(room)
    .children(
      ticks.map(({ at, says }) =>
        word(t.dim, says)
          .left(0)
          .top(Math.round((1 - at) * (tall - inset)) + inset / 2 - 8),
      ),
    );

// What was going on at which hour: a row for each stretch of the day, a cell for each day. `rows` are lists by the day.
const CELL_STEPS = [0.06, 0.24, 0.42, 0.66, 0.95];
export function dayCells(t, id, { room, tall, slots, rows, most, color, pointed }) {
  const gap = 2,
    high = Math.floor((tall + gap) / rows.length) - gap,
    paths = once(rows, { slots, tall, more: most }, () => {
      const cells = rows.flatMap((values, row) =>
        values.map((value, i) => ({
          level: strengthOf(value, most, CELL_STEPS.length - 1),
          at: { x: slots[i].x, w: slots[i].w, y: row * (high + gap), h: high, r: ROUND },
        })),
      );
      return [...Map.groupBy(cells, ({ level }) => level)].map(([level, some]) => [
        level,
        pathOf(some.map(({ at }) => at)),
      ]);
    });
  return plot(t, id, room, tall, false)
    .children(dayZones(t, id, { slots, tall, pointed }))
    .children(paths.map(([level, path]) => paint(path, mix(t.background, level ? color : t.muted, CELL_STEPS[level]))));
}

// A value against what's usual: the band is the middle half of the weeks before, the thin line their middle one, and the dot is now. Only one
// outside the band is in ink, so the eye goes to what's different. The scale is times the usual one, from half to double, so dollars and minutes
// can stand under each other: every line's middle is at the same place, and how far a dot is from it means the same in each. With nothing usual
// yet it's only the line, since a dot's place would say something nobody knows, and with no `value` there's no dot.
export function usualLine(t, { room, value, usual, stands }) {
  const TALL = 20,
    middle = TALL / 2,
    line = div().relative().flex_none().w(room).h(TALL);
  const flat = div().absolute().left(0).w(room).top(middle).h(1).bg(lookOf(t).rule);
  if (!usual) return line.child(flat);
  // Where the middle week had none, any at all is far more than usual.
  const times = (n) => (usual.mid ? n / usual.mid : n ? 2 : 1),
    x = (n) => Math.round(onLog(times(n), 0.5, 2) * (room - 10)) + 5,
    low = x(usual.low);
  return line
    .child(flat)
    .child(
      div()
        .absolute()
        .left(low)
        .w(Math.max(6, x(usual.high) - low))
        .top(middle - 4)
        .h(9)
        .rounded(4)
        .bg(lookOf(t).steps.ahead),
    )
    .child(
      div()
        .absolute()
        .left(x(usual.mid))
        .w(1)
        .top(middle - 4)
        .h(9)
        .bg(t.dim),
    )
    .children(
      value === null
        ? []
        : [
            div()
              .absolute()
              .left(x(value) - 5)
              .top(middle - 4)
              .size(9)
              .rounded_full()
              .bg(stands === "usual" ? t.muted : t.foreground),
          ],
    );
}

const BAR_LEAST = 40; // Of the bars, or they say nothing, and of the names.
// Bars in a list, the longest first: names, bars and values each in a column, so every bar starts on one line. A row's `parts` are
// { value, color }, `from` is where its bar starts, for parts of one thing that came after each other, and `usual` is a thin line where it mostly is. One that's `isQuiet` is what's left, like "38 others", and has no bar: it would be the longest by far, and the ones it's under would all look the same.
// `where` and `note` stand quietly after a name, like its project and "5 chats". The note is always whole, and what's cut first is the project. `opens`
// puts a card on the row, which then has the whole name.
const WHERE = 52; // What a name keeps of its room beside a long project, and that beside a long name.
export function barRows(t, id, { room, rows, most, label: named, value = 56, tall = 28, thick = 10 }) {
  // In a narrow pane the names give way to the bars.
  const label = Math.min(named, Math.max(BAR_LEAST, room - value - 20 - BAR_LEAST)),
    wide = room - label - value - 20;
  return v_flex()
    .id(id)
    .w(room)
    .flex_none()
    .children(
      rows.map((row, i) => {
        const {
          name,
          says,
          parts,
          from = 0,
          usual = null,
          isQuiet = false,
          where = null,
          note = null,
          opens = null,
        } = row;
        let x = most > 0 ? Math.min(wide - 2, Math.round((from / most) * wide)) : 0;
        const all = stackOf(
          parts.map((part) => part.value),
          wide,
          most,
        ).flatMap((w, k) => {
          const it = { x, w: w - (k < parts.length - 1 && w > 2 ? 1 : 0), color: parts[k].color };
          x += w;
          return w ? [it] : [];
        });
        const quiet = (words) => div().pl(4).text_color(t.dim).child(words),
          after = note ? textPx(`· ${note}`, TEXT) + 4 : 0,
          its = where ? Math.min(WHERE, textPx(`· ${where}`, TEXT) + 4) : 0,
          words = [name, where].filter(Boolean).join(" · ");
        const drawn = h_flex()
          .id(`${id}-${i}`)
          .h(tall)
          .gap(10)
          .items_center()
          .text_size(TEXT)
          .child(
            h_flex()
              .w(label)
              .flex_none()
              .whitespace_nowrap()
              .child(
                div()
                  .truncate()
                  .when(!where, (el) => el.min_w(0))
                  .when(Boolean(where), (el) => el.flex_none().max_w(Math.max(WHERE, label - after - its)))
                  .text_color(isQuiet ? t.dim : t.foreground)
                  .child(name),
              )
              .children(where ? [quiet(`· ${where}`).min_w(0).truncate()] : [])
              .children(note ? [quiet(`· ${note}`).flex_none()] : [])
              .when(!opens, tipOn(t, `${id}-${i}-name`, words, { cut: TEXT })),
          )
          .child(
            div()
              .relative()
              .w(wide)
              .h(thick)
              .flex_none()
              .children(
                (isQuiet ? [] : all).map((it) => boxes([{ x: it.x, y: 0, w: it.w, h: thick, r: ROUND }], it.color)),
              )
              .when(usual !== null && most > 0, (el) =>
                el.child(
                  div()
                    .absolute()
                    .left(Math.max(0, Math.round(Math.min(1, usual / most) * wide) - 2))
                    .top(-4)
                    .w(2)
                    .h(thick + 8)
                    .rounded(1)
                    .bg(t.foreground),
                ),
              ),
          )
          .child(
            h_flex()
              .w(value)
              .flex_none()
              .justify_end()
              .text_color(isQuiet ? t.dim : t.muted)
              .child(figures(says, TEXT)),
          );
        return opens ? opens(drawn) : drawn;
      }),
    );
}

// A chart that hasn't been read yet: its columns as faint blocks, in their places.
export const waitingColumns = (t, { room, tall, slots }) =>
  plot(t, "chart-waits", room, tall).child(
    boxes(
      slots.map(({ x, w }, i) => ({
        x,
        w,
        y: tall - Math.round(tall * [0.4, 0.55, 0.35, 0.6, 0.5][i % 5]),
        h: Math.round(tall * [0.4, 0.55, 0.35, 0.6, 0.5][i % 5]),
        r: ROUND,
      })),
      t.selected,
    ),
  );
// One with nothing in it keeps its height and says why in a line, so what's under it doesn't move once it has something.
export const emptyChart = (t, { room, tall, words }) =>
  plot(t, "chart-empty", room, tall).child(
    h_flex().absolute().inset_0().items_center().justify_center().text_size(TEXT).text_color(t.dim).child(words),
  );
