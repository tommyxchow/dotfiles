// Whoever stands on the hills' ground (town-strip.js), one figure for each session, all of them on this one sheet: two bodies, and what
// they hold. A session at work is caught in the middle of something, so it looks busy in a still picture too, and what it does follows the
// step its work is at (DOES). To change what a step looks like, change its line there.
//
// Each letter is a cell of 2px in that color, and rows go from the top down.

import { div } from "gpui-kit";
import { CELL, Cells, painted, pathsOf } from "./town-scene.js";

const COLORS = {
  c: "#d97757", // Claude,
  a: "#f3b79f", // its hand held up,
  g: "#4a4d54", // and OpenCode with its light face.
  f: "#d9d7cf",
  k: "#241c1a",
  w: "#8a5f3c",
  m: "#b9c3cc",
  p: "#f0e9d8",
  b: "#4f7fae",
  y: "#e9c14b",
  t: "#c89058",
  l: "#e8dcc0",
  h: "#e9ecec", // The rocket.
  r: "#cf5a45",
  o: "#ff9a4a",
  s: "#cdd6df",
};
const BODIES = {
  claude: {
    skin: "c",
    up: [
      ".cccccccccc.",
      ".cccccccccc.",
      ".cckcccckcc.",
      ".cckcccckcc.",
      "cccccccccccc",
      ".cccccccccc.",
      "..c.c..c.c..",
      "..c.c..c.c..",
    ],
    asleep: [".cccccccccc.", ".cccccccccc.", ".ckkkcckkkc.", "cccccccccccc", ".cccccccccc."],
  },
  opencode: {
    skin: "g",
    up: [
      ".gggggggggg.",
      ".gffffffffg.",
      ".gffkffkffg.",
      ".gffkffkffg.",
      ".gffffffffg.",
      ".gggggggggg.",
      "...gg..gg...",
      "...gg..gg...",
    ],
    asleep: [".gggggggggg.", ".gffffffffg.", ".gfkkffkkfg.", ".gffffffffg.", ".gggggggggg."],
  },
};
// What each pose adds, `x` and `y` from the body's left foot, where # is the body's own color. `goes` are the places a thing in the hand goes
// through while the town moves, each `ms` long. It stands still at the first, which is the one that looks busiest.
export const HELD = {
  hammers: {
    wide: 22,
    ms: 140,
    stands: [{ x: 14, y: 0, rows: ["wwwwwwww", ".w....w.", ".w....w."] }],
    hand: {
      x: 10,
      y: 5,
      rows: ["..mmmmm", "..mmmmm", "..mmmmm", "...ww..", "...w...", "..ww...", "###....", "##....."],
    },
    goes: [
      [0, 3],
      [0, 3],
      [0, 3],
      [0, 2],
      [1, 0],
      [2, -2],
      [2, -2],
      [1, 0],
      [0, 1],
      [0, 2],
    ],
  },
  draws: {
    wide: 23,
    ms: 280,
    stands: [
      {
        x: 14,
        y: 0,
        rows: [
          "wwwwwwwww",
          "wpppppppw",
          "wpbbbpppw",
          "wpppppppw",
          "wppbbbbpw",
          "wpppppppw",
          "wpbbppppw",
          "wwwwwwwww",
          "w.......w",
          "w.......w",
        ],
      },
    ],
    hand: { x: 10, y: 4, rows: ["....yy", "...yy.", "###k..", "##...."] },
    goes: [
      [0, 2],
      [1, 2],
      [2, 2],
      [1, 1],
      [0, 0],
      [1, 0],
      [2, 0],
      [1, 1],
    ],
  },
  carries: {
    wide: 12,
    ms: 280,
    hand: {
      x: 0,
      y: 7,
      rows: [
        ".wwwwwwwwww.",
        ".wtttlltttw.",
        ".wtttlltttw.",
        ".wtttlltttw.",
        ".wwwwwwwwww.",
        "#..........#",
        "#..........#",
      ],
    },
    goes: [
      [0, 0],
      [0, 1],
    ],
  },
  waves: {
    wide: 14,
    ms: 280,
    hand: { x: 10, y: 5, rows: [".aaa", ".aaa", ".##.", ".##.", ".##.", "##.."] },
    goes: [
      [0, 1],
      [-1, 1],
    ],
  },
};
// What a session at work does, by the step it's at: Build is what it does while nothing says which.
export const DOES = { plan: "draws", build: "hammers", review: "draws", uat: "hammers", shipped: "carries" };
export const poseOf = ({ state, step }) =>
  state === "working"
    ? (DOES[step] ?? "hammers")
    : state === "blocked"
      ? "waves"
      : state === "idle"
        ? "naps"
        : "stands";
export const wideOf = (pose) => HELD[pose]?.wide ?? 12;
const HIGHEST = 18;
// Where in its `goes` one is. It starts `late`, so two beside each other aren't in step, and none jumps as the town starts to move.
const beatOf = ({ late = 0, ms, goes }, at) => Math.floor(Math.max(0, at / ms - late)) % goes.length;

// A few rows of letters as shapes, `flip` for the other way round in a place `wide` cells wide. Each piece is { x, y, rows }.
export function shapesOf(pieces, { skin = "", flip = false, wide = 0 } = {}) {
  const sheet = new Map();
  for (const { x, y, rows } of pieces)
    for (const [i, row] of rows.entries())
      for (const { 0: run, 1: letter, index } of row.matchAll(/([^.])\1*/g)) {
        const left = x + index,
          its = letter === "#" ? skin : letter;
        if (!sheet.has(its)) sheet.set(its, new Cells());
        sheet.get(its).put(flip ? wide - left - run.length : left, y + rows.length - 1 - i, run.length);
      }
  return [...sheet].map(([letter, { runs }]) => ({ fill: COLORS[letter], runs }));
}
// One of them from its left foot, `at` ms on the town's clock. A `flip` one looks the other way.
export function figure({ app, pose, flip = false, late = 0 }, at = 0) {
  const { skin, up, asleep } = BODIES[app] ?? BODIES.claude,
    { stands = [], hand, goes = [[0, 0]], ms = 1, wide } = HELD[pose] ?? { wide: 12 },
    [dx, dy] = goes[beatOf({ late, ms, goes }, at)];
  return shapesOf(
    [
      ...stands,
      { x: 0, y: 0, rows: pose === "naps" ? asleep : up },
      ...(hand ? [{ ...hand, x: hand.x + dx, y: hand.y + dy }] : []),
    ],
    { skin, flip, wide },
  );
}
const tinted = (shapes, tint, high) =>
  pathsOf(
    shapes.map(({ fill, runs }) => ({ fill: tint(fill), runs })),
    { from: 0, high },
  );
const kept = new Map();
// The same as something to draw, in a box as wide as `wideOf` and HIGHEST cells high, in the light of `tint`, which is that of `light`.
export function drawnFigure(its, at, tint, light) {
  const { ms = 1, goes = [0] } = HELD[its.pose] ?? {},
    key = JSON.stringify([its, light, beatOf({ late: its.late, ms, goes }, at)]);
  if (!kept.has(key)) {
    if (kept.size > 300) kept.clear();
    kept.set(key, tinted(figure(its, at), tint, HIGHEST));
  }
  return painted(kept.get(key));
}
export const TALL = HIGHEST * CELL;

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
    .children(painted(tinted(shapesOf([{ x: 0, y: 0, rows }]), tint, rows.length)));
