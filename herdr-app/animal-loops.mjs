// What each animal does over and over while its agent works, for the agents list: a few cells of its drawing at work that come, go and change color. Herdr
// plays it by itself, each bit a slot over a wheel (shared/animal-loop.js), so it costs no draw, and that's why it has to be few: BITS at most.
// `node herdr-app/draw-sky.mjs` makes the drawing without what moves, animal-<look>-busy.svg, and shared/loop-bits.js, and a test fails while they differ.
//
// An entry is the drawing it starts `from` (animal-rows.mjs, or a file in tc-docs), its `inks`, and `goes`: each a picture of the loop as [how many of its TURN steps it lasts,
// what's another way in it]. That's "x,y:letters" from the left of row y, a letter a cell by `inks`, `_` for none. `other` or `third` in front of that is that drawing of it, and `~` the first as it is.
// Two quick beats and a rest read as work, and an even tick as a clock. The first picture is the one a still has.
import { cellsOf, svgFrom } from "./animal-cells.mjs";
import { handOf, headsOf, napsOf } from "./animal-states.mjs";
import { WHEEL, wheelFile } from "./shared/animal-moves.js";

export const TURN = 12, // Steps of a loop, as long as `ms` has them.
  BITS = 30; // Slots for one animal, as many as a gallop takes.
const WIDE = 18,
  TALL = 17;
const BITS_INK = { W: "#F4F7F9", S: "#8DC3DD", D: "#A98A5E", G: "#78B070", Y: "#E8CC6A", P: "#B59CE0" };

const digs = (b, l) => ({
  from: "digs",
  inks: { b, l },
  ms: 1320,
  goes: [
    [2, "12,13:bb 13,14:bb 13,15:ll 7,14:__ 6,15:__ 8,14:bb 8,15:ll 3,12:D 1,10:D"],
    [1, "11,13:bb_ 11,14:bb__ 11,15:ll__ 7,14:bb 6,15:ll 2,10:D 0,8:D 3,13:D"],
    [2, "12,13:bb 13,14:bb 13,15:ll 7,14:__ 6,15:__ 8,14:bb 8,15:ll 1,9:D 2,12:DD"],
    [1, "11,13:bb_ 11,14:bb__ 11,15:ll__ 7,14:bb 6,15:ll 0,9:D 1,11:DD"],
    [2, "12,13:bb 13,14:bb 13,15:ll 7,14:__ 6,15:__ 8,14:bb 8,15:ll 0,10:D 3,12:D"],
    [4, "12,13:bb 13,14:bb 13,15:ll 7,14:__ 6,15:__ 8,14:bb 8,15:ll 1,13:D"],
  ],
});
const stalks = (b, l) => ({
  from: "stalks",
  inks: { b, l, m: "#CFC6BA", v: "#A89C8E", k: "#2A2726" },
  ms: 1560,
  goes: [
    [3, ""],
    [2, "0,6:__b 0,7:__b 0,8:_b"],
    [1, "13,16:lll 16,15:__ 15,16:___ 16,13:vm 15,14:kmm"],
    [1, "13,16:lll 16,15:__ 15,16:___ 16,11:vm 15,12:kmm 0,6:__b 0,7:__b 0,8:_b"],
    [1, "16,15:__ 15,16:___ 16,13:vm 15,14:kmm 0,6:__b 0,7:__b 0,8:_b"],
    [4, "0,6:b 0,7:bb"],
  ],
});
export const LOOPS = {
  tiger: {
    from: "low",
    other: "creeps",
    inks: { a: "#3B2C27", b: "#E39A62", c: "#F0E2C8" },
    ms: 1440,
    goes: [
      [2, "~"],
      [1, "other 0,7:_aa 0,8:_bb 2,10:bababb"],
      [2, "~ 0,7:___aa 0,8:__bb 0,9:__a 2,9:_ababb 2,10:bababb"],
      [1, "other 0,7:_aa 0,8:_bb 2,10:bababb"],
      [2, "~ 0,7:___aa 0,8:__bb 0,9:__a 2,9:_ababb 2,10:bababb"],
      [1, "other 0,7:_aa 0,8:_bb 2,10:bababb"],
      [3, "~"],
    ],
  },
  lion: {
    from: "roars",
    inks: { d: "#F0E0C2", b: "#D9B27C" },
    ms: 1680,
    goes: [
      [2, "15,8:W 16,9:W"],
      [2, "16,7:W 16,11:W 17,9:W"],
      [1, "15,8:W 16,9:W"],
      [2, "16,7:W 16,11:W 17,9:W 17,5:W"],
      [5, "12,8:dd_ 12,9:bb_ "],
    ],
  },
  elephant: {
    from: "sprays",
    inks: { c: "#93A7C6", d: "#6C83A8" },
    ms: 1440,
    clear: "8,2:_____ 1,3:________ 4,4:_ 2,5:_ 14,2:_ 14,3:_ ",
    goes: [
      [2, "13,2:S 11,2:W 9,3:S"],
      [1, "11,1:S 9,1:W 7,3:S 13,3:S"],
      [2, "9,1:S 6,2:W 4,3:S 12,2:S"],
      [1, "15,4:__ 16,5:_ 16,6:_ 16,8:cc 3,3:W 2,5:S"],
      [4, "15,4:__ 16,5:_ 16,6:_ 16,7:_ 16,8:_ 15,10:cc 16,11:c 16,12:c 16,13:c 16,14:d"],
      [1, "15,4:__ 16,5:_ 16,6:_ 16,8:cc"],
      [1, ""],
    ],
  },
  giraffe: {
    from: "eats",
    other: "chews",
    inks: {},
    ms: 1440,
    goes: [
      [2, "~"],
      [1, "other 14,8:G"],
      [1, "~ 15,10:G"],
      [1, "other 14,12:G"],
      [1, "~ 15,14:G"],
      [1, "other 14,16:G"],
      [1, "~ 14,16:G"],
      [4, "other"],
    ],
  },
  panda: {
    from: "eats",
    inks: { a: "#3F434E", b: "#D9D8CE", f: "#2A2726", c: "#5F8F4E" },
    ms: 1440,
    goes: [
      [3, ""],
      [1, "8,9:bb 7,10:ff 14,5:__ 15,4:_ 16,6:_ 12,8:G"],
      [1, "14,5:__ 15,4:_ 16,6:_ 13,7:G 12,12:G"],
      [1, "8,9:bb 7,10:ff 14,5:__ 15,4:_ 16,6:_ 16,8:G 12,5:G"],
      [1, "14,5:__ 15,4:_ 16,6:_ 13,7:G 12,13:G"],
      [1, "8,9:bb 7,10:ff 14,5:__ 15,4:_ 16,6:_ 16,9:G"],
      [4, "14,5:__ 15,4:_ 16,6:_"],
    ],
  },
  bear: {
    from: "scratches",
    inks: { c: "#7A5340", f: "#573A2C" },
    ms: 1320,
    goes: [
      [2, "4,2:D 13,9:_"],
      [1, "11,9:__ 11,10:__ 11,7:cc 11,8:cc 5,1:D 3,3:D"],
      [2, "4,2:D 7,2:D"],
      [1, "11,9:__ 11,10:__ 11,7:cc 11,8:cc 5,1:D 9,3:D"],
      [2, "4,2:D 12,5:D"],
      [4, "14,13:D"],
    ],
  },
  wolf: {
    from: "howls",
    other: "lifts",
    inks: { a: "#2A2726", b: "#97A2B0", d: "#5E6977" },
    ms: 1920,
    goes: [
      [2, "other"],
      [1, "~ 15,2:W"],
      [2, "~ 15,1:W 17,2:W 0,10:d 0,11:dd 0,14:_ 1,15:_"],
      [2, "~ 15,2:W 14,0:W 17,0:W"],
      [2, "~ 15,1:W 17,2:W 0,10:d 0,11:dd 0,14:_ 1,15:_"],
      [1, "~ 14,0:W 17,0:W"],
      [2, "other"],
    ],
  },
  gorilla: {
    from: "beats",
    inks: { a: "#565A66", b: "#A08C84", d: "#7B7472" },
    ms: 1200,
    clear: "4,10:aaa 4,11:aaa 4,12:aaa 15,12:___ 15,13:___ 15,11:___ 14,10:aa_ 14,11:aa_ 14,12:aa",
    goes: [
      [1, "5,9:bbb 5,10:bbb 5,11:bbb 15,12:bbb 15,13:bbb 15,11:aa"],
      [1, "10,9:bbb 10,10:bbb 10,11:bbb 0,12:bbb 0,13:bbb 1,11:aa"],
      [1, "5,9:bbb 5,10:bbb 5,11:bbb 15,12:bbb 15,13:bbb 15,11:aa"],
      [1, "10,9:bbb 10,10:bbb 10,11:bbb 0,12:bbb 0,13:bbb 1,11:aa"],
      [1, "5,9:bbb 5,10:bbb 5,11:bbb 15,12:bbb 15,13:bbb 15,11:aa"],
      [1, "10,9:bbb 10,10:bbb 10,11:bbb 0,12:bbb 0,13:bbb 1,11:aa"],
      [6, "5,9:bbb 5,10:bbb 5,11:bbb 10,9:bbb 10,10:bbb 10,11:bbb"],
    ],
  },
  dog: digs("#E2A64C", "#F6DFAE"),
  eskimo: digs("#F4F1EA", "#FFFFFF"),
  collie: digs("#454A57", "#F4F1EA"),
  cat: stalks("#E8994E", "#FBF0DF"),
  blackcat: stalks("#363A46", "#E9E6DF"),
  whitecat: stalks("#F3F0EA", "#FFFFFF"),
  dolphin: {
    from: "leaps",
    inks: { a: "#377A93" },
    ms: 1440,
    clear: "2,13:_ 1,14:___ 15,13:_ 14,14:___",
    goes: [
      [2, "0,7:aa 0,8:aa 1,9:a 1,10:___ 0,11:__ 3,11:__ 1,13:W 3,13:W"],
      [1, "0,12:W 4,12:W 2,14:W 7,12:S"],
      [2, "0,7:aa 0,8:aa 1,9:a 1,10:___ 0,11:__ 3,11:__ 7,13:S 10,12:S"],
      [1, "10,13:S 15,14:W"],
      [2, "0,7:aa 0,8:aa 1,9:a 1,10:___ 0,11:__ 3,11:__ 14,13:W 16,13:W 15,12:W"],
      [1, "13,12:W 17,12:W 15,14:W"],
      [3, "13,14:W 17,14:W"],
    ],
  },
  whale: {
    from: "spouts",
    inks: { b: "#33507F" },
    ms: 1680,
    clear: "9,2:_______ 9,3:_______ 9,4:_______ 9,5:_______ 9,6:_______",
    goes: [
      [2, "12,3:S 12,4:S 12,5:S 12,6:S 11,2:S 13,2:S 10,3:S 14,3:S"],
      [1, "12,3:S 12,4:S 12,5:S 12,6:S 11,1:W 13,1:W 9,3:S 15,3:S"],
      [2, "12,5:S 12,6:S 9,5:W 15,5:W 0,4:b 3,4:b 0,5:bbbb 1,6:bb 0,7:_bb_ 0,8:_bb_"],
      [1, "12,6:S 9,6:W 15,6:W 0,4:b 3,4:b 0,5:bbbb 1,6:bb 0,7:_bb_ 0,8:_bb_"],
      [1, ""],
      [2, "0,4:b 3,4:b 0,5:bbbb 1,6:bb 0,7:_bb_ 0,8:_bb_"],
      [2, "0,13:W 0,14:W"],
      [1, "12,3:S 12,4:S 12,5:S 12,6:S"],
    ],
  },
  zebra: {
    from: "gallops",
    other: "gathers",
    inks: {},
    ms: 1200,
    goes: [
      [2, "~"],
      [2, "other"],
      [2, "~"],
      [2, "other"],
      [4, "~"],
    ],
  },
  horse: {
    from: "gallops",
    other: "gathers",
    inks: {},
    ms: 1080,
    goes: [
      [2, "~"],
      [2, "other"],
      [2, "~"],
      [2, "other"],
      [4, "~"],
    ],
  },
  rhino: {
    from: "low",
    other: "runs",
    inks: {},
    ms: 1200,
    goes: [
      [2, "~ 1,16:D"],
      [2, "other 0,15:D 2,16:D"],
      [2, "~ 0,12:D 1,14:D"],
      [2, "other 0,16:D 2,14:D"],
      [2, "~ 1,13:D"],
      [2, "other 0,15:D"],
    ],
  },
  eagle: {
    from: "glides",
    other: "soars",
    third: "dips",
    inks: {},
    ms: 1680,
    goes: [
      [3, "~"],
      [1, "other"],
      [1, "~"],
      [2, "third"],
      [1, "other"],
      [1, "~"],
      [2, "third"],
      [1, "~"],
    ],
  },
  kangaroo: {
    from: "stands",
    inks: { a: "#B28865", c: "#EADBC4", e: "#8C5F44" },
    ms: 1320,
    goes: [
      [3, "13,10:cc 13,11:cc"],
      [1, "13,8:aa 15,7:ccc 15,8:ccc"],
      [1, "13,10:cc 13,11:cc"],
      [1, "13,8:aa 15,7:ccc 15,8:ccc"],
      [2, "13,10:cc 13,11:cc"],
      [1, "13,8:aa 15,7:ccc 15,8:ccc 17,6:W"],
      [3, "13,10:cc 13,11:cc"],
    ],
  },
  monkey: {
    from: "soaks",
    inks: { c: "#B3A28E", d: "#DE9A94", e: "#2A2726" },
    ms: 1680,
    clear: "1,2:_ 2,3:_ 1,4:_ 16,2:_ 15,3:_ 16,4:_",
    goes: [
      [2, "0,11:W 16,8:W 14,9:dd 14,10:cc 14,11:cc 14,12:c"],
      [2, "0,9:W 16,5:W 2,9:dd 2,10:cc 2,11:cc 3,12:c"],
      [2, "1,5:W 16,8:W 14,9:dd 14,10:cc 14,11:cc 14,12:c"],
      [2, "1,4:W 16,6:W 2,9:dd 2,10:cc 2,11:cc 3,12:c"],
      [2, "2,2:W 15,4:W 6,8:d 10,8:d"],
      [2, "1,7:W 16,11:W 6,8:d 10,8:d"],
    ],
  },
  turtle: {
    from: "stands",
    other: "sweeps",
    inks: {},
    ms: 1440,
    goes: [
      [2, "~ 0,14:W"],
      [1, "other 1,13:W"],
      [2, "~ 0,13:W 2,14:W"],
      [1, "other 1,14:W"],
      [2, "~ 0,12:W"],
      [4, "other 1,13:W"],
    ],
  },
  fox: {
    from: "lands",
    inks: { a: "#F1E3CC", b: "#DB9158" },
    ms: 1320,
    goes: [
      [2, "15,13:W 7,14:W"],
      [1, "1,5:__ 1,6:___ 3,5:aa 3,6:bb 16,12:W 14,11:W 5,13:W"],
      [1, "17,11:W 14,9:W 6,15:W"],
      [1, "1,5:__ 1,6:___ 3,5:aa 3,6:bb 16,12:W 15,10:W 5,14:W"],
      [2, "15,13:W 17,13:W"],
      [5, "16,14:W"],
    ],
  },
  koala: {
    from: "climbs",
    inks: { c: "#9BA3B4", f: "#2A2726" },
    ms: 1560,
    goes: [
      [3, ""],
      [1, "9,3:__ 10,4:_ 12,10:___ 12,8:ccc 11,6:G"],
      [1, "9,3:__ 10,4:_ 11,8:G"],
      [1, "9,3:__ 10,4:_ 12,10:___ 12,8:ccc 3,9:G"],
      [1, "9,3:__ 10,4:_ 2,11:G"],
      [1, "9,3:__ 10,4:_ 12,10:___ 12,8:ccc 3,13:G"],
      [4, "9,3:__ 10,4:_ 2,15:G"],
    ],
  },
  penguin: {
    from: "stands",
    other: "flaps",
    inks: {},
    ms: 1200,
    goes: [
      [1, "other"],
      [1, "~"],
      [1, "other"],
      [1, "~"],
      [1, "other"],
      [1, "~"],
      [1, "other"],
      [5, "~"],
    ],
  },
  seal: {
    from: "catches",
    inks: { a: "#7FBFA6", c: "#D9EFE4" },
    ms: 1320,
    clear: "12,3:_____ 12,4:______ 12,5:_____",
    goes: [
      [3, "12,4:aaaa 12,5:_ccc 11,3:a 11,5:a"],
      [1, "13,2:aaaa 13,3:_ccc 12,1:a 12,3:a"],
      [2, "13,0:aaaa 13,1:_ccc 17,0:a 17,2:a"],
      [1, "13,2:aaaa 13,3:_ccc 17,1:a 17,3:a"],
      [5, "12,4:aaaa 12,5:_ccc 11,3:a 11,5:a"],
    ],
  },
  raccoon: {
    from: "washes",
    inks: { a: "#35363F", e: "#B98C82" },
    ms: 1320,
    goes: [
      [2, ""],
      [1, "13,12:_ 12,13:aa_ 12,14:_aa 13,15:aea 11,14:W 17,13:W"],
      [1, "10,13:_ 17,12:W 11,15:W"],
      [1, "13,12:_ 12,13:aa_ 12,14:_aa 13,15:aea 16,13:W"],
      [1, "15,12:W 17,14:W"],
      [1, "13,12:_ 12,13:aa_ 12,14:_aa 13,15:aea 11,14:W 17,13:W"],
      [5, ""],
    ],
  },
  capybara: {
    from: "grazes",
    inks: { a: "#5F8F4E", b: "#CDD35E", c: "#A8885E", d: "#75563A", e: "#2A2726", f: "#C4A57A" },
    ms: 1560,
    goes: [
      [3, ""],
      [1, "14,11:cd 14,12:ce 14,13:GG 12,5:a 11,6:bbb"],
      [1, "16,13:_ 17,10:G"],
      [1, "14,11:cd 14,12:ce 14,13:GG 12,5:a 11,6:bbb"],
      [1, "16,13:_ 16,10:G"],
      [1, "14,11:cd 14,12:ce 14,13:GG 12,5:a 11,6:bbb"],
      [4, ""],
    ],
  },
  octopus: {
    from: "stands",
    inks: { a: "#9A86CF" },
    ms: 1440,
    goes: [
      [2, "2,6:YY 2,7:YY 8,1:GG 8,2:GG 14,5:WW 14,6:WW"],
      [2, "4,3:YY 4,4:YY 13,2:GG 13,3:GG 15,8:WW"],
      [2, "8,1:YY 8,2:YY 14,5:GG 14,6:GG 2,6:WW 2,7:WW"],
      [2, "13,2:YY 13,3:YY 15,8:GG 4,3:WW 4,4:WW"],
      [2, "14,5:YY 14,6:YY 2,6:GG 2,7:GG 8,1:WW 8,2:WW"],
      [2, "15,8:YY 4,3:GG 4,4:GG 13,2:WW 13,3:WW"],
    ],
  },
  narwhal: {
    from: "rears",
    inks: { a: "#B8995F", b: "#D8BE8C" },
    ms: 1440,
    goes: [
      [2, "4,13:W"],
      [1, "16,2:_ 15,3:_ 15,4:_ 14,5:_ 17,5:b 16,6:a 15,7:b 15,8:a 14,6:_ 3,12:W"],
      [2, "4,13:W 15,13:W 16,11:W"],
      [1, "16,2:_ 15,3:_ 15,4:_ 14,5:_ 17,5:b 16,6:a 15,7:b 15,8:a 14,6:_ 17,12:W"],
      [2, "15,13:W"],
      [4, ""],
    ],
  },
};

function edited(cells, edits, inks) {
  const out = cells.map((row) => [...row]);
  for (const [, x, y, its] of (edits ?? "").matchAll(/(\d+),(\d+):([\w]+)/g))
    for (const [i, letter] of [...its].entries()) {
      if (+x + i >= WIDE) continue;
      out[y][+x + i] = letter === "_" ? null : (inks[letter] ?? BITS_INK[letter]);
    }
  return out;
}
// Its pictures for each step of the loop.
export function picturesOf(look) {
  const { from, other, third, inks, clear, goes } = LOOPS[look],
    plain = edited(cellsOf(look, from), clear, inks),
    others = { other: other && cellsOf(look, other), third: third && cellsOf(look, third) };
  return goes.flatMap(([steps, edits]) => {
    const its = edited(others[edits.split(" ")[0]] ?? plain, edits, inks);
    return Array(steps).fill(its);
  });
}
// As boxes, the fewest found by going down from each corner.
function boxesOf(cells) {
  const left = new Set(cells.map(([x, y]) => `${x},${y}`)),
    boxes = [];
  for (const [x, y] of cells.toSorted((a, b) => a[1] - b[1] || a[0] - b[0])) {
    if (!left.has(`${x},${y}`)) continue;
    const has = (wide, tall) => {
      for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) if (!left.has(`${x + i},${y + j}`)) return false;
      return true;
    };
    let best = [1, 1];
    for (let wide = 1; has(wide, 1); wide++)
      for (let tall = 1; has(wide, tall); tall++) if (wide * tall > best[0] * best[1]) best = [wide, tall];
    for (let j = 0; j < best[1]; j++) for (let i = 0; i < best[0]; i++) left.delete(`${x + i},${y + j}`);
    boxes.push([x, y, ...best]);
  }
  return boxes;
}
// What holds still, as rows of colors, and the bits that don't, each [x, y, wide, tall, color, its wheel, from which step].
export function loopOf(look) {
  const pictures = picturesOf(look),
    still = Array.from({ length: TALL }, () => Array(WIDE).fill(null)),
    bits = new Map();
  for (let y = 0; y < TALL; y++)
    for (let x = 0; x < WIDE; x++) {
      const seen = pictures.map((one) => one[y][x]),
        count = (color) => seen.filter((one) => one === color).length;
      // A bit can cover a cell and never empty it.
      still[y][x] = seen.includes(null) ? null : seen.toSorted((a, b) => count(b) - count(a))[0];
      for (const color of new Set(seen)) {
        if (!color || color === still[y][x]) continue;
        const key = `${color} ${seen.map((one) => Number(one === color)).join("")}`;
        bits.set(key, [...(bits.get(key) ?? []), [x, y]]);
      }
    }
  return {
    still,
    bits: [...bits].flatMap(([key, cells]) => {
      const [color, when] = key.split(" "),
        [wheel, from] = wheelOf(when);
      return boxesOf(cells).map((box) => [...box, color, wheel, from]);
    }),
  };
}
// When a bit shows, as the same turn of a wheel for all that only start at another step: [its steps from there, as 110100000000, the step it starts at].
function wheelOf(when) {
  const turns = Array.from({ length: when.length }, (_, i) => [when.slice(i) + when.slice(0, i), i]);
  return turns.reduce((most, one) => (one[0] > most[0] ? one : most));
}

// Such a wheel, lit where `when` has a 1. It turns clockwise, so what's lit later is further back from its top.
function wheelSvg(when) {
  const { size } = WHEEL,
    half = size / 2,
    spot = (step) => {
      const turned = (-step / when.length) * 2 * Math.PI;
      return [half + half * Math.sin(turned), half - half * Math.cos(turned)].map((n) => Math.round(n * 100) / 100);
    },
    lit = [...when.matchAll(/1+/g)].map(({ 0: run, index }) => {
      const long = run.length;
      return `M${half} ${half}L${spot(index).join(" ")}A${half} ${half} 0 ${long > when.length / 2 ? 1 : 0} 0 ${spot(index + long).join(" ")}z`;
    });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><path d="${lit.join("")}"/></svg>\n`;
}
// What one that needs you waves with, over its drawing `waving`: twice, and then it holds its paw up for a good while, or it would nag.
const WAVE = { ms: 7200, goes: "101011111111111111111111111111111111111111111111" };
const wavesOf = (look) =>
  handOf(look).map(([x, y, wide, tall, color, isLeft]) => [
    ...[x, y, wide, tall, color],
    ...wheelOf(isLeft ? [...WAVE.goes].map((on) => 1 - on).join("") : WAVE.goes),
  ]);
// And how one asleep breathes, over `naps`: its back goes up by a cell, slowly, and comes down. That's the cells over the top of it, left of its head, where it's
// flat enough to be a back.
const BREATH = { ms: 4800, goes: "111110000000" };
function breathsOf(look) {
  const cells = napsOf(look),
    top = (x) => cells.findIndex((row) => row[x]),
    highest = Math.min(...Array.from({ length: 9 }, (_, x) => top(x)).filter((y) => y > 0)),
    back = Array.from({ length: 11 }, (_, x) => x).filter((x) => top(x) >= highest && top(x) <= highest + 1),
    byLook = Map.groupBy(back, (x) => `${top(x) - 1} ${cells[top(x)][x]}`);
  return [...byLook].flatMap(([key, columns]) => {
    const [y, color] = key.split(" ");
    return boxesOf(columns.map((x) => [x, Number(y)])).map((box) => [...box, color, ...wheelOf(BREATH.goes)]);
  });
}
// The ring one makes on its pond on Home where its work has it touch the water: how far from the left of its drawing, and at which step. It's a short line that
// parts into two with a longer one in front, and is gone. Its drawing ends where that water starts, at row TALL. An octopus juggles and never touches it.
const RINGS = {
  dolphin: [15, 7], // Where it goes back in.
  whale: [1, 9], // Under its tail.
  narwhal: [12, 2], // By its head.
  turtle: [3, 1], // Behind the flipper it strokes with.
};
const RING = "#AFCFDD";
function ringsOf(look) {
  const lit = (from, long) =>
    wheelOf(Array.from({ length: TURN }, (_, i) => Number((i - from + TURN) % TURN < long)).join(""));
  const [x, from] = RINGS[look];
  return [
    [x - 1, TALL, 3, 1, RING, ...lit(from, 1)],
    ...[x - 4, x + 2].map((at) => [at, TALL, 3, 1, RING, ...lit(from + 1, 2)]),
    [x - 2, TALL + 1, 5, 1, RING, ...lit(from + 1, 2)],
  ];
}
// All the files that come of it, each with the mod whose folder it's in.
export function loopFiles() {
  const looks = Object.keys(LOOPS),
    all = looks.map((look) => ({ look, ...loopOf(look) })),
    loops = {
      busy: Object.fromEntries(all.map(({ look, bits }) => [look, { ms: LOOPS[look].ms, bits }])),
      waving: Object.fromEntries(looks.map((look) => [look, { ms: WAVE.ms, bits: wavesOf(look) }])),
      naps: Object.fromEntries(looks.map((look) => [look, { ms: BREATH.ms, bits: breathsOf(look) }])),
      rings: Object.fromEntries(Object.keys(RINGS).map((look) => [look, { ms: LOOPS[look].ms, bits: ringsOf(look) }])),
    },
    wheels = new Set(
      Object.values(loops).flatMap((its) => Object.values(its).flatMap(({ bits }) => bits.map((bit) => bit[5]))),
    );
  return [
    ...all.map(({ look, still }) => ({ mod: "tc-docs", name: `animal-${look}-busy.svg`, its: svgFrom(still) })),
    ...[...wheels].sort().map((when) => ({ mod: "tc-side", name: wheelFile(when), its: wheelSvg(when) })),
    {
      mod: "tc-side",
      name: "../../shared/loop-bits.js",
      its: `// What moves over an animal's drawing in the agents list (animal-loop.js), by that drawing: [x, y, wide, tall, color, its wheel, from which step], in cells. And where the
// head is in those that animal-states.mjs makes. Made from herdr-app/animal-loops.mjs, which says what each does.
// prettier-ignore
export const LOOPS = {
${Object.entries(loops)
  .map(
    ([as, its]) =>
      `  ${as}: {\n${Object.entries(its)
        .map(([look, one]) => `    ${look}: ${JSON.stringify(one)},`)
        .join("\n")}\n  },`,
  )
  .join("\n")}
};
// prettier-ignore
export const HEADS = {
${looks.map((look) => `  ${look}: ${JSON.stringify({ ...headsOf(look), works: LOOPS[look].from })},`).join("\n")}
};
`,
    },
  ];
}
