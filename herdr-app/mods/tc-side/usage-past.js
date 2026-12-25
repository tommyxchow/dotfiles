// What the card at the sidebar's foot (usage-foot.js) knows of the last minute, and how it says what changes so nothing on it moves:
// the columns of its graphs, a speed in a unit that holds, and which program has which place. No Herdr imports, so Node can test it.

// Every graph is of one minute. This many columns make one across the card and one across half of it: with 2px between two each is a whole
// pixel wide, and stands for a little more than one of the card's readings does.
export const MINUTE = 60_000,
  WHOLE = 24,
  HALF_OF_IT = 21;
const KEEPS = MINUTE + 5000;

// `one` is { from, at, cpu, down, up }: when it was counted from and until, and what it came to, in percent and in bytes a second. `rough`
// is for the rings' own reading, which stands for longer and is all there is from before the card opened.
export const remember = (past, one, now) => [
  ...past.filter(({ at, rough }) => at > now - KEEPS && at <= now && (at !== one.at || rough !== one.rough)),
  one,
];

// The last `n` columns of `what`, the newest last, null where nothing was read. A column always covers the same moments, so one that's
// drawn doesn't change as the others come. The most in it counts, or a short burst would be a number that no column shows.
export function columns(past, what, n, now, step = MINUTE / n) {
  const all = past.filter((one) => one[what] != null),
    until = Math.ceil(now / step);
  return Array.from({ length: n }, (_, i) => {
    const to = (until - n + 1 + i) * step,
      from = to - step,
      middle = from + step / 2;
    for (const rough of [false, true]) {
      const its = all.filter((one) => Boolean(one.rough) === rough),
        ended = its.filter(({ at }) => at > from && at <= to);
      if (ended.length) return Math.max(...ended.map((one) => one[what]));
      const over = its.find((one) => one.from <= middle && one.at > to);
      if (over) return over[what];
    }
    // The rings show their reading until they have the next, so here it stands as long: a card that opens in between has no hole.
    return (
      all.findLast((one) => one.rough && one.at <= middle && middle < one.at + (one.at - one.from))?.[what] ?? null
    );
  });
}

// ---- speeds

/** @type {[string, number][]} */
const UNITS = [
  ["KB/s", 1e3],
  ["MB/s", 1e6],
  ["GB/s", 1e9],
];
// Down to a tenth of its unit, which is the least one decimal can say.
const HOLDS = 0.1;
// Two digits say how fast something goes. A third is never the same twice.
const rounded = (n) => {
  const by = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1);
  return Math.round(n / by) * by;
};
// As { n, unit }. `held` is the unit it had, which it keeps while it can, so a speed around 1 MB/s doesn't go back and forth between two.
export function speedOf(bytes, held = null) {
  const speed = rounded(bytes),
    own = Math.max(
      0,
      UNITS.findLastIndex(([, size]) => speed >= size),
    ),
    had = UNITS.findIndex(([unit]) => unit === held),
    at = had > own && speed >= HOLDS * UNITS[had][1] ? had : own,
    [unit, size] = UNITS[at],
    n = speed / size;
  return { n: at && n < 9.95 ? n.toFixed(1) : String(Math.round(n)), unit };
}

// ---- programs

// What a newcomer has to use to take a place from one that's still at work: this many times as much, and this much more.
const TIMES = 2,
  MORE = 3;
// Who's in each of `n` places, as { name, cpu } with whatever else it came with, or null. `was` is who had them, and `programs` the busiest now, the most first. One stays
// where it is while it's among them, and at 0% until somebody needs its place, so the names hold still and only their numbers change.
export function seated(was, programs, n) {
  const cpu = new Map(programs.map((one) => [one.name, one.cpu])),
    seats = Array.from({ length: n }, (_, i) => was[i] && { ...was[i], cpu: cpu.get(was[i].name) ?? 0 }).map(
      (one) => one || null,
    ),
    had = new Set(seats.map((one) => one?.name));
  for (const one of programs) {
    const { name, cpu } = one;
    if (had.has(name)) continue;
    const least = seats.reduce((low, one, i) => ((one?.cpu ?? -1) < (seats[low]?.cpu ?? -1) ? i : low), 0),
      its = seats[least]?.cpu ?? 0;
    if (its === 0 || (cpu >= TIMES * its && cpu - its >= MORE)) seats[least] = one;
  }
  return seats;
}
// What holds the most memory, the most first in `all`. The one that was shown stays while it's nearly the first, so two that hold about as
// much don't take turns.
const NEARLY_FIRST = 0.8;
export function holdsMost(was, all) {
  const its = all.find(({ name }) => name === was?.name);
  return its && its.bytes >= NEARLY_FIRST * all[0].bytes ? its : (all[0] ?? null);
}
