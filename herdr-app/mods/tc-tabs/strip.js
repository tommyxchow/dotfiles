// Where each tab is in the strip, and where one being dragged would land. All of it is counted in script px from the
// strip's start, scrolled or not, and `widths` is how wide each tab was last drawn, by its id.

const width = (widths, id) => widths.get(id) ?? 0;

// How far in each tab starts.
export function starts(ids, widths) {
  const at = new Map();
  let x = 0;
  for (const id of ids) {
    at.set(id, x);
    x += width(widths, id);
  }
  return at;
}
export const total = (ids, widths) => ids.reduce((sum, id) => sum + width(widths, id), 0);

// The place `id` takes, from 0, dragged so far that it starts at `left`. It takes another's place once it covers half
// of it, so a wide tab doesn't have to be pulled all the way past a narrow one, or back.
export function landing(ids, widths, id, left) {
  const others = ids.filter((other) => other !== id),
    at = starts(others, widths);
  return others.filter((other) => at.get(other) + width(widths, other) / 2 < left).length;
}

// The order with `id` at `place`.
export function reordered(ids, id, place) {
  const rest = ids.filter((other) => other !== id);
  return [...rest.slice(0, place), id, ...rest.slice(place)];
}

// How far each tab steps aside to show `id` at `place`, `id` itself included, whose own is to the gap it would fill.
export function aside(ids, widths, id, place) {
  const now = starts(ids, widths),
    then = starts(reordered(ids, id, place), widths);
  return new Map(ids.map((other) => [other, then.get(other) - now.get(other)]));
}
