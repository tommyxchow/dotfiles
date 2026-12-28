// What a chart is worked out from: where its columns go, how tall a stack is, what's usual, and where a long tail lands. No Herdr imports, so
// Node can test it. charts.js draws them. What goes through a whole list runs once for each reading of it and not in each draw.

import { middle } from "./ship-times.js";
import { thousands } from "./format.js";
import { textPx } from "./lines.js";
import { chartSize, contrast, inkOn, mix, typeSize } from "./look.js";

const sum = (list) => list.reduce((all, n) => all + n, 0);

// Keep the precision of the table. Only the integer part takes thousands separators.
export function chartNumber(cell) {
  const [whole, fraction] = String(cell).split(".");
  return thousands(whole.replaceAll(",", "")).replace("-", "−") + (fraction === undefined ? "" : `.${fraction}`);
}

// Usage has steps of its own: at full strength its columns outshone every word on the page.
const HUES = { usage: "foreground", shipped: "finished", you: "decided", work: "muted" };
const STEPS = [0.92, 0.6, 0.38, 0.22, 0.13],
  OWN_STEPS = { usage: [0.61, 0.42, 0.31, 0.23, 0.17] };
export const hue = (t, name, step = 0) =>
  mix(t.background, t[HUES[name]], (OWN_STEPS[name] ?? STEPS)[Math.min(step, STEPS.length - 1)]);

// Grouped and stacked bars use Analytics shades. A lone series stays teal unless a mark quiets the other rows.
export function seriesColor(t, chart, i) {
  if (chart.kind !== "line" && (chart.parts.length > 1 || i)) return hue(t, "usage", i);
  const inks = [t.decided, t.changed, t.waiting, t.finished, t.link, t.foreground];
  const color = i < inks.length ? inks[i] : mix(t.background, inks[i % inks.length], 0.7);
  return contrast(color, t.background) >= 3 ? color : inkOn(t, color, t.background);
}

export function markedBar({ kind, names, parts, mark }) {
  const at = names.indexOf(mark);
  return kind === "bar" &&
    parts.length === 1 &&
    at >= 0 &&
    names.lastIndexOf(mark) === at &&
    parts[0].values[at] !== null
    ? at
    : -1;
}

// One set of rectangles for Herdr paths and for a picture's SVG. Stacks can grow either way from zero.
export function columnsOf(slots, parts, high, most, floor, down = false, grouped = false) {
  const bars = parts.map(() => []);
  const heights = slots.map(({ x, w }, i) => {
    const values = parts.map((part) => Math.max(0, (down ? -1 : 1) * (part.values[i] ?? 0))),
      sizes = grouped ? values.map((n) => stackOf([n], high, most)[0]) : stackOf(values, high, most),
      width = grouped ? w / parts.length : w;
    let drawn = 0;
    for (const [k, h] of sizes.entries()) {
      if (!h) continue;
      const gap = drawn && h > 2 ? 1 : 0;
      bars[k].push({
        i,
        x: x + (grouped ? k * width : 0),
        w: width - (grouped && width > 2 ? 1 : 0),
        y: down ? floor + drawn + gap : floor - drawn - h,
        h: h - gap,
        r: chartSize.corner,
      });
      if (!grouped) drawn += h;
    }
    return drawn;
  });
  return { heights, bars };
}

// Keep the same scale and label space when a legend button hides a series. When even one value
// won't fit, use the scale for the whole chart. This also bounds the work on a table of thousands.
export function seriesLayout(chart, room, tall, hidden = new Set()) {
  const { names, kind, parts, scale = scaleFor(chart) } = chart,
    line = kind === "line",
    small = typeSize.small,
    valueAt = (part, i) => chartNumber(part.cells?.[i] ?? part.values[i]),
    share = !line && names.length * small <= room ? seriesSlots(names.length, room, false)[0].w / parts.length : 0,
    direct =
      (kind === "bar" || (kind === "stacked" && parts.length === 1)) &&
      share >= small + 4 &&
      parts.every((part) =>
        part.values.every((value, i) => value === null || textPx(valueAt(part, i), small) + 8 <= share),
      ),
    levels = scaleTicks(scale),
    ticks = direct ? [] : levels.map(({ at, value }) => ({ at, value, says: chartNumber(value) })),
    width = direct ? room : Math.max(24, room - 12 - Math.max(...ticks.map(({ says }) => textPx(says, small)))),
    slots = seriesSlots(names.length, width, line),
    high = levels.at(-1).value,
    low = levels[0].value,
    // A dense chart can share its scale with a labeled one. Reserve the same room on both.
    labelHeight = small + 8,
    margin = (gap) =>
      line ? 0 : Math.max(0, labelHeight - Math.floor((gap * (tall - 2 * labelHeight)) / (high - low))),
    above = margin(high - scale.high),
    height = tall - above - (low < 0 ? margin(scale.low - low) : 0),
    y = (n) => above + ((high - n) / (high - low)) * height,
    floor = Math.round(y(0)),
    visible = parts.filter((_, k) => !hidden.has(k)),
    bars = visible.map(() => []),
    values = [];
  for (const tick of ticks) tick.at = 1 - y(tick.value) / tall;
  if (!line && visible.length) {
    for (const down of [false, true]) {
      const most = down ? -low : high;
      if (!most) continue;
      const extent = down ? height + above - floor : floor - above;
      columnsOf(slots, visible, extent, most, floor, down, kind === "bar" && visible.length > 1).bars.forEach(
        (all, k) => {
          bars[k] = bars[k].concat(all);
        },
      );
    }
    if (direct)
      for (const [i, slot] of slots.entries()) {
        const w = slot.w / visible.length;
        visible.forEach((part, k) => {
          const n = part.values[i];
          if (n !== null)
            values.push({
              i,
              x: slot.x + k * w,
              w,
              top: Math.round(y(n)) + (n < 0 ? 3 : -labelHeight),
              says: valueAt(part, i),
            });
        });
      }
  }
  if (chart.mark && visible.length) {
    const at = markedBar(chart),
      [all] = bars;
    bars[0] = all.filter(({ i }) => i === at);
    bars.push(all.filter(({ i }) => i !== at));
  }
  const labels = [],
    last = names.length - 1;
  // Lay out the two ends first, then fill the room between them.
  const span = Math.min(width / 2, 110),
    label = (i) => {
      const w = Math.min(span, textPx(names[i], small) + 4);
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
  return { slots, width, ticks, bars, labels, values, visible, y };
}

// Adjacent tables with the same unit read as one comparison. Keep that scale when a series is hidden.
export function scaleFor({ kind, parts }, scale = { low: 0, high: 0 }) {
  for (let i = 0; i < parts[0].values.length; i++) {
    let low = 0,
      high = 0;
    for (const { values } of parts) {
      const n = values[i] ?? 0;
      if (kind !== "stacked") {
        high = Math.max(high, n);
        low = Math.min(low, n);
      } else if (n > 0) high += n;
      else low += n;
    }
    scale.low = Math.min(scale.low, low);
    scale.high = Math.max(scale.high, high);
  }
  return scale;
}

// About five intervals beside the plot, with round labels and a tick at zero.
export function scaleTicks({ low, high }) {
  const target = (high - low || 1) / 5,
    base = 10 ** Math.floor(Math.log10(target)),
    step = [1, 2, 5, 10].find((n) => n * base >= target) * base,
    first = Math.floor(low / step),
    last = Math.ceil((high || (low ? 0 : 1)) / step);
  return Array.from({ length: last - first + 1 }, (_, i) => ({
    at: i / (last - first),
    value: Number(((first + i) * step).toPrecision(12)),
  }));
}

// One slot per source row. Even where several share a pixel, a key can still reach each original value.
export function seriesSlots(n, room, line) {
  const pitch = room / n;
  if (!line && pitch >= 1) return slotsIn(n, room, Math.min(20, Math.floor(pitch / 4)));
  const inset = line ? 4 : 0;
  return Array.from({ length: n }, (_, i) =>
    line ? { x: inset + (i * (room - inset * 2)) / (n - 1), w: 0 } : { x: i * pitch, w: pitch },
  );
}

export function nearestSlot(slots, x) {
  // Rounding bars to whole pixels makes the gaps uneven. Split each actual gap in half.
  let low = 0,
    high = slots.length - 1;
  while (low < high) {
    const i = (low + high) >> 1;
    if (x < (slots[i].x + slots[i].w + slots[i + 1].x) / 2) high = i;
    else low = i + 1;
  }
  return low;
}

// `n` columns side by side in `room` px, as { x, w }, `apart` between them. All on whole pixels, and the last ends where the room does, so
// charts with as many over each other share their columns to the pixel.
export function slotsIn(n, room, apart) {
  const w = Math.max(1, Math.floor((room + apart) / n) - apart); // With no room for the gaps, they give way first.
  return Array.from({ length: n }, (_, i) => ({ x: n > 1 ? Math.round((i * (room - w)) / (n - 1)) : 0, w }));
}

// One column's parts as heights that add up to the height of their sum, to the pixel: rounded each by itself, a stack of four came out up
// to 2px off its own total. What's there shows, if only as a pixel, which a bigger part gives up for it.
export function stackOf(parts, tall, most) {
  const all = sum(parts);
  if (!(all > 0) || !(most > 0)) return parts.map(() => 0);
  let left = parts.filter((part) => part > 0).length, // How many are still to come, each with its pixel.
    under = 0,
    drawn = 0;
  const high = Math.max(left, Math.round((tall * Math.min(all, most)) / most));
  return parts.map((part) => {
    if (!(part > 0)) return 0;
    under += part;
    left -= 1;
    const to = Math.min(high - left, Math.max(drawn + 1, Math.round((high * under) / all))),
      own = to - drawn;
    drawn = to;
    return own;
  });
}

// What most weeks were: the middle half of those before this one, and the one in the middle. Under four of them there's no usual yet, and
// nothing says there is.
const WEEKS_LEAST = 4;
export function weeksUsual(before) {
  if (before.length < WEEKS_LEAST) return null;
  const sorted = [...before].sort((a, b) => a - b);
  return { low: middle(sorted, 0.25), mid: middle(sorted), high: middle(sorted, 0.75) };
}
// How a value stands to it: "more", "less" or "usual", or null with nothing to go by.
export const standsTo = (value, usual) =>
  !usual ? null : value > usual.high ? "more" : value < usual.low ? "less" : "usual";

// Where a value goes on a scale that gives each doubling as much room, from 0 to 1. Ten minutes and ten hours are both on one chart, and on
// an even scale nearly all of them would lie in its lowest tenth.
export const onLog = (value, from, to) => Math.min(1, Math.max(0, Math.log(value / from) / Math.log(to / from)));

// A dot for each value in a column `w` wide and `tall`, as { x, y }, from its left edge and its top: side by side around the middle where
// they'd lie over each other, and `nth`, which of `shares` it is. A row that's full takes no more, so a narrow column has fewer dots than values.
export function dotsIn(shares, { w, tall, dot, apart = 1 }) {
  const step = dot + apart,
    most = Math.max(1, Math.floor((w + apart) / step)),
    last = Math.max(1, Math.floor((tall - dot) / step)), // The lowest row, which ends where the chart does.
    rows = new Map();
  for (const [nth, share] of shares.entries()) {
    const row = Math.round((1 - share) * last);
    if (rows.has(row)) rows.get(row).push(nth);
    else rows.set(row, [nth]);
  }
  return [...rows].flatMap(([row, these]) => {
    const shown = Math.min(most, these.length),
      left = Math.round((w - (shown * step - apart)) / 2);
    return Array.from({ length: shown }, (_, k) => ({
      x: left + k * step,
      y: Math.round((row * (tall - dot)) / last),
      nth: these[k],
    }));
  });
}
// The dot of those a press at `x`, `y` means, which is the nearest, or null with none within a finger's width: a dot is 4 pixels.
const REACH = 14;
export function dotAt(dots, x, y, dot) {
  let near = null,
    least = REACH;
  for (const one of dots) {
    const away = Math.hypot(one.x + dot / 2 - x, one.y + dot / 2 - y);
    if (away <= least) [near, least] = [one, away];
  }
  return near;
}

// How strong a cell is, from 0 for none to `steps`: by even steps up to the most there is.
export const strengthOf = (value, most, steps) =>
  value > 0 && most > 0 ? Math.max(1, Math.min(steps, Math.ceil((value / most) * steps))) : 0;

// The names under the columns: all of them where each has its room, or else every so many, counted back from the last, which always has one.
export function namedOf(n, slot, widest) {
  const every = Math.max(1, Math.ceil(widest / slot));
  return Array.from({ length: n }, (_, i) => (n - 1 - i) % every === 0);
}
