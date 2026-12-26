// Where each part of a pull request's report stands on its map: blocks in rows, read like words, each as big as its share of the changed lines, as far
// as its own words leave it a choice. Without Herdr, so Node tests it directly.

const LEAST = 230, // The narrowest a block gets, where a title still reads.
  STEP = 2; // Between two blocks, on every side.
export const MAP_GAP = 2 * STEP;

// Every way to break `n` blocks into rows of at most `most`, in order, as lists of how many each row has.
function* breaks(n, most) {
  if (!n) yield [];
  for (let first = 1; first <= Math.min(n, most); first++)
    for (const rest of breaks(n - first, most)) yield [first, ...rest];
}
// Widths that add up to `room`, by size, none under the narrowest.
function across(sizes, room) {
  const open = room - MAP_GAP * (sizes.length - 1),
    least = Math.min(LEAST, open / sizes.length),
    held = new Set();
  for (;;) {
    const free = sizes.filter((_size, i) => !held.has(i)),
      left = open - held.size * least,
      sum = free.reduce((all, one) => all + one, 0),
      small = sizes.findIndex((size, i) => !held.has(i) && (size / sum) * left < least - 0.01);
    if (small < 0) return sizes.map((size, i) => (held.has(i) ? least : (size / sum) * left));
    held.add(small);
  }
}

// `parts` as { size, tall(width) }, where `tall` is the height its words take. Gives rows of { from, height, widths }. Of all the ways, it's the one where blocks are
// closest to their share of the whole, with a little against a map that's tall.
export function mapOf(parts, room, height) {
  const sizes = parts.map(({ size }) => Math.max(1, size)),
    total = sizes.reduce((sum, one) => sum + one, 0),
    most = Math.max(1, Math.floor((room + MAP_GAP) / (LEAST + MAP_GAP)));
  // Many ways share a row, and each is measured once.
  const known = new Map();
  const rowOf = (from, n) => {
    const key = `${from} ${n}`;
    if (!known.has(key)) {
      const its = sizes.slice(from, from + n),
        widths = across(its, room),
        words = Math.max(...widths.map((width, i) => parts[from + i].tall(width)));
      known.set(key, {
        from,
        widths,
        height: Math.round(Math.max(words, (its.reduce((sum, one) => sum + one, 0) / total) * height)),
      });
    }
    return known.get(key);
  };
  let best = null;
  for (const counts of breaks(parts.length, most)) {
    let from = 0,
      tall = 0,
      off = 0;
    const rows = counts.map((n) => {
      const row = rowOf(from, n);
      from += n;
      tall += row.height + MAP_GAP;
      return row;
    });
    for (const row of rows)
      row.widths.forEach((width, i) => {
        off += Math.abs(Math.log((width * row.height * total) / (room * tall * sizes[row.from + i])));
      });
    const cost = off / parts.length + (tall / height) * 0.2;
    if (!best || cost < best.cost) best = { cost, rows };
  }
  return best?.rows ?? [];
}
