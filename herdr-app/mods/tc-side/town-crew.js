// Whoever stands on the hills' ground (town-strip.js). They're the figures of Home (shared/figure.js), at the same size, in the same clothes and with
// the same tool, and here each has something to use it on, so what it's doing shows in a still picture: the hammer lies on a roof and the
// pencil on a plan. A tool in use is the drawing of the one in its hand, only turned, and what it works on stands beside it (`uses-` and `bench-` in tc-docs).
//
// To change what a step looks like, change its line in WORKS, or its tool in shared/figure.js.

import { div, image, svg } from "gpui-kit";
import { appIcon } from "./shared/app-icon.js";
import { animal } from "./shared/animals.js";
import { TOOLS, asleep, bodyOf, dressed, inHand, signAt, toolOf, zs } from "./shared/figure.js";
import { holiday } from "./shared/holidays.js";
import { stateMark } from "./shared/work-states.js";
import { CELL, Cells, painted, pathsOf } from "./town-scene.js";

// Its square, and HQ's, which is as much bigger as on Home. A sixth of that is the air under its feet.
const SIZE = 30,
  BIG = 36,
  ICON = 18; // One whose harness has no character is its icon, as there.
const PLAIN = { icon: "icons/agent.svg" }; // And one with no icon.
export const sizeOf = ({ hq = false }) => (hq ? BIG : SIZE);
export const airOf = (pet) => sizeOf(pet) / 6;
// What one at work has beside it, and where its tool goes as the town moves, each place `ms` long, in px from where it rests: null is up in its hand,
// as it holds it on Home. At rest it's at the first, where it touches what it works on. One whose step isn't known sits at a desk with nothing in hand.
const BENCH = { wide: 56, tall: 40, up: 10 }; // Beside a figure of SIZE, from its left and this far over it.
export const WORKS = {
  pencil: {
    ms: 280,
    goes: [
      [0, 0],
      [1, 0],
      [2, 0],
      [1, 0],
      [0, -1],
      [-1, -1],
    ],
  },
  hammer: { ms: 140, goes: [[0, 0], [0, 0], [0, 0], [0, 0], null, null, null, null] },
  glass: {
    ms: 280,
    goes: [
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 1],
      [0, 0],
      [0, -1],
    ],
  },
  pointer: {
    ms: 280,
    goes: [
      [0, 0],
      [0, 0],
      [-1, -1],
      [-1, -1],
    ],
  },
  box: { ms: 280, goes: [null] }, // It carries that as it does on Home, on its way out.
  laptop: { ms: 280, goes: [[0, 0]] },
};
// What each does there: it "works" with its tool, "waves" when it needs you, "naps" where it would on Home, or it "stands". HQ never does but stand.
export function poseOf(pet, now = Date.now()) {
  const { state, hq = false } = pet,
    tool = TOOLS[toolOf(pet)] ?? null;
  if (hq) return { does: "stands", tool };
  if (state === "working") return { does: "works", tool: tool ?? "laptop" };
  if (asleep(pet, now)) return { does: "naps", tool: null };
  return { does: state === "blocked" ? "waves" : "stands", tool };
}
export const wideOf = ({ does }) => (does === "works" ? BENCH.wide : SIZE);
// Where in its `goes` one is, `at` ms on the town's clock, or at rest without one. It starts `late`, so two beside each other aren't in step.
export function beatOf(tool, at, late = 0) {
  const { ms, goes } = WORKS[tool];
  return at === null ? goes[0] : goes[Math.floor(Math.max(0, at / ms - late)) % goes.length];
}

const placed = (art, left, top, { wide, tall }) =>
  image(`mods/tc-docs/${art}.svg`).absolute().left(left).top(top).w(wide).h(tall);
// One of them in its square, `pose` as `poseOf` says it, or `as` one of an animal's drawings (town-roam.js), and `beat` as `beatOf` does. Its state is at its shoulder where that asks something of you, as on Home.
export function figure(t, pet, { does, tool, as = null }, beat = null, next = []) {
  const app = pet.app?.icon ? pet.app : PLAIN,
    who = bodyOf({ ...pet, app }),
    size = sizeOf(pet),
    today = who ? holiday() : null,
    lies = does === "naps",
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
    sleeps = lies ? zs(size, today, "#ffffffd9") : [];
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
  const body = dressed(
      t,
      who,
      { naps: "nap", waves: "waves" }[does] ?? ((who.animal && as) || "stands"),
      () => appIcon(app, size, t),
      size,
      today,
      pet.wears,
    ),
    works = does === "works" && tool !== "box",
    left = -Math.round(((who.slim ?? 0) * size) / 24),
    held = Object.keys(TOOLS).find((step) => TOOLS[step] === tool);
  // With a thin dark edge, or a hammer's handle is lost in the grass.
  const hand = () => {
    const { left, top, el } = inHand(held, who, size);
    return div()
      .absolute()
      .left(left)
      .top(top)
      .w(1.5 * size)
      .h((28 * size) / 24)
      .children(
        [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ].map(([x, y]) =>
          svg(`mods/tc-docs/tool-${tool}.svg`).absolute().left(x).top(y).size_full().text_color("#1d211c").opacity(0.5),
        ),
      )
      .child(el.absolute().left(0).top(0));
  };
  return (
    box
      .children(works ? [placed(`bench-${tool}`, left, -BENCH.up, BENCH)] : [])
      .children(face)
      .child(div().absolute().inset_0().child(body))
      .children(
        !held ? [] : works && beat ? [placed(`uses-${tool}`, left + beat[0], beat[1] - BENCH.up, BENCH)] : [hand()],
      )
      .children([...sleeps, ...loud])
      // Read by now and not seen: what it will be in as it goes on.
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
