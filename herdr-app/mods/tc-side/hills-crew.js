// Whoever stands on the hills' ground (hills-strip.js): the agents of Home (shared/figure.js), each as a miniature of its animal in the land's own blocks
// (hills-pets.js), so it's a small creature on a hill and no giant beside a house. How it stands is told by the animal alone: one at work does what only it does,
// one that waits looks round, one that needs you looks out at you under a red mark, one whose work went wrong sits, and the rest lie down and sleep.
//
// To change what an animal does, change its line in hills-tricks.js. HQ's turns of its head are in GAZE, and the wave along its body goes on through them.

import { div } from "gpui-kit";
import { appIcon } from "./shared/app-icon.js";
import { frameOf, rippling } from "./shared/animal-moves.js";
import { animalPose } from "./shared/figure.js";
import { holiday } from "./shared/holidays.js";
import { CELL, HEART, headIn, isPet, measured, petOf } from "./shared/hills-pets.js";
import { Cells, painted, pathsOf } from "./hills-scene.js";
import { MOVES } from "./hills-tricks.js";

const ICON = 16, // One past the last animal is its program's icon.
  HAT = 4 * CELL, // The most a day's hat goes over a head.
  EDGE = "#241c1a", // As dark as the outline of an animal.
  DOT = 8, // The red mark of the rows, as large as a head is here.
  PLAIN = { icon: "icons/agent.svg" }; // And one with no icon.
// What that mark takes over a head, with its dark edge.
export const MARK = CELL + 1 + DOT + 2;
export const bodyIn = ({ animal }, size) => (isPet(animal) ? measured(animal, size) : { wide: ICON, tall: ICON });
// How far one comes up over its feet, with a hat on.
export const headOf = (pet, size) => bodyIn(pet, size).tall + (holiday() && isPet(pet.animal) ? HAT : 0);

const DRAWN = { works: "works", looks: "stands", peek: "lies", nap: "naps" };
// Its drawing for a pose of shared/figure.js.
export const drawnAs = (pet, pose) => (pet.hq ? pose : (DRAWN[pose] ?? animalPose(pet, pose)));

// HQ looks toward whoever reported last, and now and then round at the others.
const WAVE = 280,
  GAZE = [...Array(9).fill(null), "stands", "stands", "left", "left", "stands", "stands", null],
  gazeAt = (there) => ({ ms: WAVE, goes: GAZE.map((look, i) => rippling(look ?? there, i)) });
// One that waits looks round and back.
const ROUND = { ms: 980, goes: ["stands", "stands-left"] };
const listOf = ({ hq = false, animal, state }, as) =>
  hq
    ? gazeAt(as)
    : !isPet(animal)
      ? null
      : as === "works"
        ? MOVES[animal]
        : as === "stands" && state === "waiting"
          ? ROUND
          : null;
// What one drawn `as` so has on, `at` ms on the hills' clock or at rest without one, as { as, on, up } in cells: one of its drawings and how far that is from
// where it stands, or null for one that holds still. It starts `late`, so two beside each other aren't in step.
export function beatOf(pet, as, at, late = 0) {
  const list = listOf(pet, as);
  if (!list) return null;
  const { ms, goes } = list;
  return frameOf(goes[at === null ? 0 : Math.floor(Math.max(0, at / ms - late)) % goes.length]);
}

// The zs of one asleep, in blocks a px wide, a small one and a larger.
const Z = ["###", ".#.", "###"],
  Z_LARGE = ["####", "..#.", ".#..", "####"];
const dots = (rows, color, px) =>
  div()
    .absolute()
    .w(rows[0].length * px)
    .h(rows.length * px)
    .children(
      rows.flatMap((row, y) =>
        [...row.matchAll(/#+/g)].map(({ 0: run, index }) =>
          div()
            .absolute()
            .left(index * px)
            .top(y * px)
            .w(run.length * px)
            .h(px)
            .bg(color),
        ),
      ),
    );
// One of them as a drawing, in a box as large as it stands. The red mark of one that needs you is over its head unless it `says` so just now, and `pat` is how
// far up the heart is that a pat on it gives, in cells.
export function figure(t, pet, as, size, { says = false, pat = null } = {}) {
  const app = pet.app?.icon ? pet.app : PLAIN,
    { wide, tall } = bodyIn(pet, size),
    today = holiday(),
    isOne = isPet(pet.animal),
    head = (isOne && headIn(pet.animal, size, as)) || { x: wide / 2, up: tall },
    over = head.up + (isOne && today && !today.is ? HAT - CELL : 0),
    on = [];
  const isMarked = pet.state === "blocked" && !says;
  if (isMarked)
    on.push(
      div()
        .absolute()
        .left(Math.round(head.x) - DOT / 2 - 1)
        .bottom(over + CELL + 1)
        .size(DOT + 2)
        .rounded_full()
        .border_1()
        .border_color(EDGE) // Red on grass at night is the same shade, and dark on both it isn't.
        .bg(t.needs_words),
    );
  if (as === "naps")
    on.push(
      // By day white on grass or water is faint, so each has its own dark under it, a px down and to the right.
      ...[EDGE, "#ffffff"].flatMap((color, i) => [
        dots(Z, color, 1)
          .left(Math.round(head.x + CELL) + 1 - i)
          .bottom(over + i),
        dots(Z_LARGE, color, 1)
          .left(Math.round(head.x + 3 * CELL) + 1 - i)
          .bottom(over + 3 * CELL - 1 + i),
      ]),
    );
  if (pat !== null)
    on.push(
      dots(HEART, "#e8646e", CELL)
        .left(CELL * Math.round((head.x + 8) / CELL))
        .bottom(over + CELL * (pat - 6)), // Beside its head, since its tooltip is over that.
    );
  return div()
    .relative()
    .w(wide)
    .h(tall)
    .flex_none()
    .child(isOne ? petOf(pet.animal, size, as, today) : appIcon(app, ICON, t))
    .children(on);
}

// The colors of the rocket: each letter is a cell of 2px, and rows go from the top down.
const COLORS = { h: "#e9ecec", k: "#241c1a", r: "#cf5a45", y: "#e9c14b", o: "#ff9a4a", s: "#cdd6df" };
// Such rows as shapes.
export function shapesOf(rows) {
  const sheet = new Map();
  for (const [i, row] of rows.entries())
    for (const { 0: run, 1: letter, index } of row.matchAll(/([^.])\1*/g)) {
      if (!sheet.has(letter)) sheet.set(letter, new Cells());
      sheet.get(letter).put(index, rows.length - 1 - i, run.length);
    }
  return [...sheet].map(([letter, { runs }]) => ({ fill: COLORS[letter], runs }));
}
// The rocket on the card behind how many shipped today (shipped-card.js), with its flame and its smoke.
export const ROCKET = [
  "....h....",
  "...hhh...",
  "...hhh...",
  "..hhkhh..",
  "..hhkhh..",
  "..hhhhh..",
  "..hhhhh..",
  ".rhhhhhr.",
  "rrhhhhhrr",
  "rr.kkk.rr",
  "...yyy...",
  "...yoy...",
  "....o....",
  ".........",
  "...s.s...",
  "..s.s.s..",
  "...s.s...",
];
export const drawnRows = (rows, tint) =>
  div()
    .relative()
    .w(rows[0].length * CELL)
    .h(rows.length * CELL)
    .children(
      painted(
        pathsOf(
          shapesOf(rows).map(({ fill, runs }) => ({ fill: tint(fill), runs })),
          { from: 0, high: rows.length },
        ),
      ),
    );
