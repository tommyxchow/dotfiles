// Whoever stands on the hills' ground (town-strip.js). They're the figures of Home (shared/figure.js), at the same size, in the same clothes and doing the
// same, and here one at work goes on with it while the town moves: the dog digs, the horse gallops off and back (shared/animal-moves.js).
//
// To change what an animal does, change its line there. HQ's turns of its head are in GAZE, and the wave along its body goes on through them.

import { div } from "gpui-kit";
import { appIcon } from "./shared/app-icon.js";
import { MOVES, drawingsOf, frameOf, rippling } from "./shared/animal-moves.js";
import { animal } from "./shared/animals.js";
import { bodyOf, dressed, signAt, zs } from "./shared/figure.js";
import { holiday } from "./shared/holidays.js";
import { stateMark } from "./shared/work-states.js";
import { isAnimal } from "./shared/worn.js";
import { CELL, Cells, painted, pathsOf } from "./town-scene.js";

// Its square, and HQ's, which is as much bigger as on Home. A sixth of that is the air under its feet.
const SIZE = 30,
  BIG = 36,
  ICON = 18; // One whose harness has no character is its icon, as there.
const PLAIN = { icon: "icons/agent.svg" }; // And one with no icon.
export const sizeOf = ({ hq = false }) => (hq ? BIG : SIZE);
export const airOf = (pet) => sizeOf(pet) / 6;

// HQ looks toward whoever reported last, and now and then round at the others.
const GAZE = [...Array(9).fill(null), "stands", "stands", "left", "left", "stands", "stands", null],
  gazeAt = (there) => ({ ms: MOVES.dragon.ms, goes: GAZE.map((look, i) => rippling(look ?? there, i)) });
// One that waits looks round and back.
const ROUND = { ms: 980, goes: ["looks", "stands"] };
const listOf = ({ hq = false, wears }, does) =>
  hq ? gazeAt(does) : !isAnimal(wears) ? null : does === "works" ? MOVES[wears] : does === "looks" ? ROUND : null;
// What one that `does` so has on, `at` ms on the town's clock or at rest without one, as { as, on, up } in cells: one of its drawings and how far that is from
// where it stands, or null for one that holds still. It starts `late`, so two beside each other aren't in step.
export function beatOf(pet, does, at, late = 0) {
  const list = listOf(pet, does);
  if (!list) return null;
  const { ms, goes } = list;
  return frameOf(goes[at === null ? 0 : Math.floor(Math.max(0, at / ms - late)) % goes.length]);
}
// Every drawing that goes through, so none is read only as it's needed.
export const nextOf = (pet, does) => {
  const list = listOf(pet, does);
  return list ? drawingsOf(list) : [];
};

// One of them in its square, in a figure's pose or as one of an animal's drawings. Its state is at its shoulder where that asks something of you, as on Home. `next`
// are the drawings it will be in, and one that `isAfloat` is out in the bay.
export function figure(t, pet, does, next = [], isAfloat = false) {
  const app = pet.app?.icon ? pet.app : PLAIN,
    body = bodyOf({ ...pet, app }),
    who = isAfloat && body?.animal ? { ...body, isAfloat } : body,
    size = sizeOf(pet),
    today = who ? holiday() : null,
    lies = does === "nap" || does === "peek",
    box = div().relative().size(size).flex_none(),
    loud = ["blocked", "wrong"].includes(pet.state)
      ? [
          div()
            .absolute()
            .left(signAt(who, does === "waves"))
            .top(1)
            .child(stateMark(t, pet.state, true)),
        ]
      : [],
    sleeps = does === "nap" ? zs(size, today, "#ffffffd9") : [];
  if (!who)
    return box
      .child(
        div()
          .absolute()
          .left(6)
          .bottom(airOf(pet))
          .child(appIcon(app, ICON, t)),
      )
      .children([...sleeps, ...loud]);
  // What's behind it would show through a face that's cut out, so that has the window's own color, as it does on Home.
  const px = size / 30,
    [x, y, w, h] = who.face?.[lies ? "lies" : "stands"] ?? [],
    face =
      who.face && !today?.is
        ? [
            div()
              .absolute()
              .left(x * px)
              .top(y * px)
              .w(w * px)
              .h(h * px)
              .bg(t.background),
          ]
        : [];
  return (
    box
      .children(face)
      .child(
        div()
          .absolute()
          .inset_0()
          .child(dressed(t, who, does, () => appIcon(app, size, t), size, today)),
      )
      .children([...sleeps, ...loud])
      // Read by now and not seen.
      .children(who.animal ? next.map((as) => animal(who.animal, as, size).absolute().opacity(0)) : [])
  );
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
// The rocket on the card behind "48 shipped today" (shipped-card.js), with its flame and its smoke.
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
