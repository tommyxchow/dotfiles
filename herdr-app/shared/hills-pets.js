// The hills' miniatures: every agent's animal and HQ's dragon as they stand on the land (hills-crew.js), in its own blocks of 2px. One in the row at the
// front is `near`, one up the hills is `far` and smaller, and one that flies is in the `air`. Each has one sheet with all its drawings, hills-<animal>.svg, and shows a box of it,
// so once that's read none is ever blank. herdr-app/pets.mjs has the rows they're made of, and hills-sizes.js what's where.

import { div, image } from "gpui-kit";
import { SIZES } from "./hills-sizes.js";

export const CELL = 2;
const FAR_UP = 32; // Up from here one is far: past the row at the front, and before the first place on the land.
// Out on the water that's further up, or the ones who live there would all be small. One that flies has drawings of its own.
const FAR_OUT = 56;
export const sizeAt = (up, { isSea = false, isUp = false } = {}) =>
  isUp ? "air" : up < (isSea ? FAR_OUT : FAR_UP) ? "near" : "far";
export const isPet = (animal) => Object.hasOwn(SIZES, animal ?? "") && animal !== "hats";
// How `wide` and `tall` one stands, in px.
export function measured(name, size) {
  const { wide, tall } = SIZES[name][size] ?? SIZES[name].near;
  return { wide: wide * CELL, tall: tall * CELL };
}
const poseIn = (as) => as.replace(/-left$/, "");
// Where the middle of its head is in a drawing, in px from its left and from its feet up, or null where that's under water.
export function headIn(name, size, as) {
  const { wide, heads } = SIZES[name][size] ?? SIZES[name].near,
    at = heads[poseIn(as)];
  return at && { x: CELL * (as.endsWith("-left") ? wide - at[0] : at[0]), up: CELL * at[1] };
}
// A box of a sheet, with its corner at `left` and `top`, all in cells.
const cut = (file, { across, down }, [x, y, wide, tall], left, top, px) =>
  div()
    .absolute()
    .left(left * px)
    .top(top * px)
    .w(wide * px)
    .h(tall * px)
    .overflow_hidden()
    .child(
      image(`mods/tc-side/hills-${file}.svg`)
        .absolute()
        .left(-x * px)
        .top(-y * px)
        .w(across * px)
        .h(down * px),
    );

// How far up a day's hat goes over a head, in cells. What's held is beside it, by its shoulder, and what's `behind` all of it is in its middle.
const SITS = 1;
function worn(name, size, as, { art, behind = false, isHeld = false, isFace = false }, px) {
  if (isFace) return null;
  const { wide, tall, heads } = SIZES[name][size],
    at = heads[poseIn(as)],
    its = SIZES.hats[art]?.[size === "air" ? "near" : size];
  if (!at || !its) return null;
  const [, , w, h] = its,
    isLeft = as.endsWith("-left"),
    x = isLeft ? wide - at[0] : at[0],
    [left, top] = behind
      ? [Math.round((wide - w) / 2), -Math.round(h / 2)]
      : isHeld
        ? [isLeft ? -w : wide, tall - h - 1]
        : [Math.round(x - w / 2), tall - at[1] - h + SITS];
  // With the edge around it, which is a part of the cell beside it.
  const [sheetX, sheetY] = its;
  return cut("hats", SIZES.hats, [sheetX - 1, sheetY - 1, w + 2, h + 2], left - 1, top - 1, px);
}
// One as one of its drawings, `as` it stands or looks to the `-left`, with what it wears `today` (shared/holidays.js), in a box as large as it stands.
export function petOf(name, size, as, today = null, px = CELL) {
  const sheet = SIZES[name],
    own = sheet[size] ? size : "near",
    { wide, tall, past, high, top, heads } = sheet[own],
    pose = today?.is === "ghost" ? "ghost" : poseIn(as),
    box = wide + 2 * past,
    nth = Math.max(0, Object.keys(heads).indexOf(pose)),
    itself = cut(
      name,
      sheet,
      [nth * box, top + (as.endsWith("-left") ? high : 0), box, high],
      -past,
      tall + 1 - high,
      px,
    ),
    hats = (isBehind) =>
      (today?.wears ?? [])
        .filter(({ behind = false }) => behind === isBehind)
        .map((one) => worn(name, own, as, one, px))
        .filter(Boolean);
  return div()
    .relative()
    .w(wide * px)
    .h(tall * px)
    .children([...hats(true), itself, ...hats(false)]);
}

// A bubble's edge or a small heart, as rows of `#` from the top down, in the hills' own cells.
export const HEART = [".#.#.", "#####", "#####", ".###.", "..#.."];
