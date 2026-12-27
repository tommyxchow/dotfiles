// What a chart is worked out from: where its columns go, how tall a stack is, what's usual, and where a long tail lands. No Herdr imports, so
// Node can test it. charts.js draws them. What goes through a whole list runs once for each reading of it and not in each draw.

import { middle } from "./ship-times.js";

const sum = (list) => list.reduce((all, n) => all + n, 0);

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
