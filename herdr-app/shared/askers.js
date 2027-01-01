// Who stands under the folded Inbox's number: each session that waits on you, once, by its animal. No Herdr imports, so Node can read it.

import { CELL } from "./folded.js";

// An animal at twice the size it has beside words, so each of its dots is a whole number of pixels, in a cell with a hair around it.
export const FACE = 28,
  FACE_CELL = 34;
// The room under the last one, and how tall the line that says how many more there are is.
const END = 6,
  MORE = 22;
// More than these at once are a crowd and no longer somebody you know by sight. The number over them counts everything.
const MOST = 7;

// `rows` are what waits, in the list's order, each { row, who: { key, name, app } }. One that nothing can be drawn for has no place here. Each keeps
// the place it had in `before`, or a glance would find another one there every time something is answered. With `held` one that went stays, since
// the pointer may be on its way to the next.
export function askersOf(rows, before = [], held = false) {
  const now = new Map();
  for (const { row, who } of rows) {
    if (!who?.app) continue;
    const has = now.get(who.key);
    if (has) has.rows.push(row);
    else now.set(who.key, { ...who, rows: [row] });
  }
  const stood = new Set(before.map(({ key }) => key));
  return [
    ...before.flatMap((was) => now.get(was.key) ?? (held ? { ...was, rows: [] } : [])),
    ...[...now.values()].filter(({ key }) => !stood.has(key)),
  ];
}

// How many of `many` stand in `room` px, how many more there are, and how tall that is.
export function facesIn(many, room) {
  const tall = (shown, more) => shown * FACE_CELL + (more ? MORE : shown ? END : 0);
  let shown = Math.min(many, MOST);
  while (shown > 0 && tall(shown, shown < many) > room) shown--;
  const more = shown ? many - shown : 0;
  return { shown, more, tall: tall(shown, more) };
}
export const MORE_TALL = MORE;
export const inboxTall = (faces) => CELL + faces.tall;
