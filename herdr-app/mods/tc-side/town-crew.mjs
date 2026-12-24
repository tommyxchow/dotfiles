// The characters in the shipped card's town (town-blocks.mjs), out of the same blocks, and what they wear on a holiday.

import { KIND } from "./town-box.mjs";

// The characters. # is the body and o an eye, and Claude is all # but that.
const CLAUDE = {
  L: {
    stands: [
      "..############..",
      "..############..",
      "..##o######o##..",
      "..##o######o##..",
      "################",
      "################",
      "..############..",
      "..############..",
      "...#.#....#.#...",
      "...#.#....#.#...",
    ],
    cheers: [
      "##............##",
      "##............##",
      "##............##",
      "##.##########.##",
      "####ooo##ooo####",
      "####o#o##o#o####",
      "####o#o##o#o####",
      "..############..",
      "..############..",
      "...#.#....#.#...",
      "...#.#....#.#...",
    ],
    naps: [
      "..############..",
      "..############..",
      "################",
      "################",
      "..#ooo####ooo#..",
      "..############..",
      "..############..",
    ],
  },
  M: {
    stands: [
      ".##########.",
      ".##########.",
      ".##o####o##.",
      ".##o####o##.",
      "############",
      ".##########.",
      "..#.#..#.#..",
      "..#.#..#.#..",
    ],
    cheers: [
      "##........##",
      "##........##",
      "##.######.##",
      "############",
      "###o####o###",
      "###o####o###",
      ".##########.",
      "..#.#..#.#..",
      "..#.#..#.#..",
    ],
    naps: [".##########.", ".##########.", "############", ".#oo####oo#.", ".##########."],
    // One arm up, clear of its body and of a hat, so it can't be taken for an ear.
    waves: [
      "............###",
      "............###",
      "............##.",
      "............##.",
      "............##.",
      ".##########.##.",
      ".##########.##.",
      ".##o####o#####.",
      ".##o####o#####.",
      "############...",
      ".##########....",
      "..#.#..#.#.....",
      "..#.#..#.#.....",
    ],
  },
  S: {
    stands: [".######.", ".#o##o#.", "########", ".######.", ".#.##.#."],
    cheers: ["#......#", "#.####.#", "##o##o##", ".######.", ".######.", ".#.##.#."],
    naps: [".######.", "########", ".oo##oo.", ".######."],
  },
};

// OpenCode's face is the dark part, and its eyes are #.
const OPENCODE = {
  L: {
    stands: [
      "############",
      "############",
      "##oooooooo##",
      "##oooooooo##",
      "##oo#oo#oo##",
      "##oo#oo#oo##",
      "##oooooooo##",
      "############",
      "############",
      "..##....##..",
      "..##....##..",
    ],
    naps: [
      "############",
      "############",
      "##oooooooo##",
      "##o##oo##o##",
      "##oooooooo##",
      "############",
      "############",
    ],
  },
  M: {
    stands: ["##########", "#oooooooo#", "#oo#oo#oo#", "#oo#oo#oo#", "#oooooooo#", "##########", ".##....##."],
    naps: ["##########", "#oooooooo#", "#o##oo##o#", "#oooooooo#", "##########"],
    waves: [
      "............###",
      "............###",
      "............##.",
      "............##.",
      "............##.",
      ".##########.##.",
      ".#oooooooo#.##.",
      ".#oo#oo#oo####.",
      ".#oo#oo#oo####.",
      ".#oooooooo#....",
      ".##########....",
      "..##....##.....",
    ],
  },
  S: {
    stands: ["########", "#oooooo#", "#o#oo#o#", "#oooooo#", "########", ".##..##."],
    naps: ["########", "#oooooo#", "#oo##oo#", "########"],
  },
};

const DEEP = { L: 6, M: 4, S: 3 };
// How far its hands are over its head, where the hat goes.
const OVER = { cheers: { L: 3, M: 2, S: 1 }, waves: { M: 5 } };

// What they wear on a holiday, by its name in holidays.js: rows of a drawing with the colors of its letters, and how far in it sits.
const HATS = {
  "New Year's": {
    colors: { p: "#7b5cc9", g: "#f2c14e", y: "#fff1b8" },
    isMiddle: true,
    M: ["..yy..", "..pp..", "..pg..", ".gppp.", ".ppgp.", "pgpppg"],
    S: [".yy.", ".pg.", "gppp"],
  },
  "Lunar New Year": {
    colors: { r: "#d8392f", y: "#f4c65a", d: "#a82a26" },
    isMiddle: true,
    M: ["..yy..", ".rdrd.", "rdrdrd", "rdrdrd", ".rdrd.", "..yy.."],
    S: [".yy.", "rdrd", ".yy."],
  },
  "St. Patrick's Day": {
    colors: { g: "#3f9450", b: "#23331f", y: "#f2c14e" },
    isMiddle: true,
    M: [".gggggg.", ".gggggg.", ".bbyybb.", "gggggggg"],
    S: [".gggg.", ".byyb.", "gggggg"],
  },
  "The Fourth of July": {
    colors: { r: "#cf3f35", w: "#f6f3ea", b: "#3a5aa6" },
    isMiddle: true,
    M: [".rwrwrw.", ".rwrwrw.", ".bwbbwb.", "bbbbbbbb"],
    S: [".rwrw.", ".bwbb.", "bbbbbb"],
  },
  Christmas: {
    colors: { r: "#cf3f35", w: "#f6f3ea" },
    L: ["...rrrr...", "..rrrrrrr.", ".rrrrrrrww", ".rrrrrr.ww", "wwwwwwww.."],
    M: ["..rrr..", ".rrrrrw", "wwwwww."],
    S: [".rr.", "wwww"],
  },
};

export function character(b, { app, pose, size, x, y, z, wears }) {
  const isOpen = app === "opencode",
    its = (isOpen ? OPENCODE : CLAUDE)[size],
    art = its[pose] ?? its.stands,
    // Its body is where it would stand, however far an arm reaches.
    left = Math.round(x - (pose === "waves" ? 12 : art[0].length) / 2),
    raised = its[pose] ? (OVER[pose]?.[size] ?? 0) : 0,
    tone = wears === "Halloween" ? "#f3f1ea" : isOpen ? "#e9e6da" : "#ee8a64",
    legs = pose === "naps" ? 0 : 2;
  art.forEach((row, j) => {
    const high = y + art.length - 1 - j;
    [...row].forEach((what, i) => {
      if (what === ".") return;
      for (let k = 0; k < DEEP[size]; k++) {
        // Only its front and back legs, with air between them.
        if (j >= art.length - legs && k > 0 && k < DEEP[size] - 1) continue;
        const isEye = what === "o" && (isOpen || (k === 0 && pose !== "turned"));
        b.put(left + i, high, z + k, isEye ? (isOpen ? "#2a2927" : "#17120f") : tone, isEye ? KIND.solid : KIND.glows);
      }
    });
  });
  // It's dark under it, or snow behind its legs looks like teeth.
  if (legs) {
    const feet = [...art.at(-1)].flatMap((what, i) => (what === "." ? [] : [i]));
    b.box([left + feet[0], y, z + DEEP[size] - 1], [feet.at(-1) - feet[0] + 1, legs, 1], (i, j) =>
      art[art.length - 1 - j][feet[0] + i] === "." ? "#3a2a26" : tone,
    );
  }
  if (wears === "Thanksgiving") {
    const r = { L: 13, M: 10, S: 7 }[size];
    for (let i = -r; i <= r; i++)
      for (let j = 0; j <= r; j++) {
        const far = Math.hypot(i, j),
          its = Math.floor((Math.atan2(j, i) / Math.PI) * 9);
        if (far <= r - (its % 2 ? 0 : 1) && far > 2)
          b.put(x + i, y + 2 + j, z + DEEP[size], far > r - 2.5 ? "#f0c35c" : its % 2 ? "#b5432c" : "#8a4b2c");
      }
  }
  const hat = HATS[wears];
  if (!hat) return;
  const rows = hat[size] ?? hat.M,
    over = hat.isMiddle
      ? Math.round(x - rows[0].length / 2)
      : left + (size === "L" ? 5 : size === "M" ? (raised ? 3 : 5) : raised ? 2 : 3) - (isOpen && !raised ? 1 : 0),
    on = y + art.length - raised;
  rows.forEach((row, j) =>
    [...row].forEach((what, i) => {
      if (what !== ".")
        for (let k = 0; k < DEEP[size]; k++) b.put(over + i, on + rows.length - 1 - j, z + k, hat.colors[what]);
    }),
  );
}
