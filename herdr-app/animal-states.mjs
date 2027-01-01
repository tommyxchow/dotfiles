// How an animal stands for each way its agent can be (shared/figure.js), made from drawings that are there, so it's the same animal each time and every one
// of them does the same thing in the same way. A new animal has all of these by itself, once it has `stands`, `naps`, `peeks` and a face (animal-faces.mjs).
//
//   sits    it waits for something: its behind is on the ground, and its head is high
//   rests   it's done, or has nothing to do: it lies there with its head up
//   naps    it's asleep: its head is on the ground, lower than in any other. `peeks` is that with an eye open
//   stuck   its work went wrong: its chin is on the ground between its paws, and it looks up at you, under a red cross
//   faces   it needs you: it looks out at you with a paw up. `waving` is the same without what moves of its hand (animal-loops.mjs)
//
// So each has an outline of its own, and nobody needs the z or the color to tell them apart. Nobody lies on its back: that reads as dead.
//
// `node herdr-app/draw-sky.mjs` makes the files, animal-<look>-<pose>.svg in tc-docs, and a test fails while those differ.
import { FACES, faceOf } from "./animal-faces.mjs";
import { cellsOf, svgFrom } from "./animal-cells.mjs";
import { RESTING } from "./animal-resting.mjs";

const WIDE = 18,
  TALL = 17,
  // Those in the water, which their last two rows are.
  SWIMS = new Set(["dolphin", "whale", "narwhal", "octopus", "turtle"]),
  // Those that sit as they stand, where they have no drawing for it (animal-resting.mjs).
  UPRIGHT = new Set(["koala", "penguin", "seal", "eagle", "kangaroo", "monkey", "octopus"]),
  // How long the legs are, where that isn't 3.
  LEGS = { giraffe: 4, zebra: 4, horse: 4, rhino: 2, tiger: 5 },
  SINKS = 4, // How far down a behind goes, and from which column on it doesn't. The wide ones go further, or they look like they stand.
  WIDE_ONES = new Set(["bear", "elephant", "gorilla", "panda", "rhino", "wolf", "tiger", "raccoon", "capybara"]),
  SHOULDER = 9,
  // Where a tail goes up over the back: the row that back starts in. It lies on the ground beside one that rests.
  TAIL_TO = { cat: 10, blackcat: 10, whitecat: 10, raccoon: 9, lion: 10, tiger: 7 },
  // How much lower one lies, where its chest is so high that it would still look like it sits.
  FLAT = { dog: 2, eskimo: 2, collie: 2, zebra: 2, horse: 1, giraffe: 1, gorilla: 2, rhino: 1, elephant: 2 },
  // Those whose head goes down on the ground as they sleep: the column it starts at, its first row and its last, and how much flatter the rest is.
  LAYS = {
    lion: [7, 4, 11, 1],
    elephant: [9, 4, 10, 4],
    giraffe: [10, 2, 6, 0],
    zebra: [8, 2, 6, 1],
    horse: [9, 2, 7, 0],
    rhino: [10, 5, 10, 4],
    gorilla: [8, 4, 10, 4],
    capybara: [9, 4, 11, 1],
  },
  EYE = "#2A2726",
  // Where one has its eye that has none as it stands.
  EYES = { zebra: [12, 4] };
const empty = () => Array(WIDE).fill(null),
  isThere = (row) => row.some(Boolean),
  onGround = (rows) => [...Array.from({ length: TALL - rows.length }, empty), ...rows];

function sits(cells, sinks) {
  const out = Array.from({ length: TALL }, empty);
  for (let x = 0; x < WIDE; x++) {
    const down = x < SHOULDER ? Math.round(sinks * (1 - x / SHOULDER)) : 0;
    for (let y = 0; y < TALL - down; y++) out[y + down][x] = cells[y][x];
    if (down && cells[TALL - 1][x]) out[TALL - 1][x] = cells[TALL - 1][x]; // Its feet stay feet.
  }
  return out;
}
// `cells` with the tail that's up over its back let down to the ground, behind it.
function tailDown(cells, back) {
  const out = cells.map((row, y) => row.map((own, x) => (y < back && x < 5 ? null : own)));
  for (let y = 0; y < back; y++) for (let x = 0; x < 5; x++) if (cells[y][x]) out[y + TALL - back][x] ??= cells[y][x];
  return out;
}
function rests(cells, legs, { back = 0, flat = 0, isPlain = false }) {
  const body = cells.slice(0, TALL - legs).toSpliced(-2 - flat, flat),
    feet = cells[TALL - 1],
    belly = body.at(-1),
    from = belly.findIndex(Boolean),
    to = feet.findLastIndex(Boolean),
    last = feet.map((own, x) => (x >= from && x <= to ? (belly[x] ?? own) : null));
  for (let x = to - 2; x <= Math.min(WIDE - 1, to + 2); x++) last[x] = feet[to]; // A paw in front of it.
  // A striped belly would look like legs.
  if (isPlain)
    for (const row of [body.length - 1, body.length - 2]) body[row] = body[row].map((own) => own && belly[from]);
  const out = onGround([...body, last]);
  return back ? tailDown(out, back + legs - 1 + flat) : out;
}
// Its body lies on the ground, with its head in front of it.
function lays(cells, legs, [from, first, last, flat]) {
  const isHead = (x, y) => x >= from && y <= last,
    body = cells
      .slice(0, TALL - legs)
      .map((row, y) => row.map((own, x) => (isHead(x, y) ? null : own)))
      .filter((row) => row.slice(3).some(Boolean)),
    feet = body.at(-1).map((own, x) => own && (cells[TALL - 1][x] ?? own)),
    out = onGround([...body.slice(0, 1), ...body.slice(1 + flat), feet]).map((row) => [...row]),
    down = TALL - 1 - last;
  for (let y = first; y <= last; y++) for (let x = from; x < WIDE; x++) if (cells[y][x]) out[y + down][x] = cells[y][x];
  return { cells: out, first: first + down };
}
// The same with its eye shut, which is a little darker than what's around it. Only its first is an eye: what's further down is a nose.
function shuts(cells, [from]) {
  const y = cells.findIndex((row) => row.some((own, x) => x >= from && own === EYE));
  if (y < 0) return cells;
  return cells.map((row, i) =>
    row.map((own, x) => (i === y && x >= from && own === EYE ? shade(lighter(row[x - 1], row[x + 1])) : own)),
  );
}
const lighter = (one, other) => (parseInt((other ?? one).slice(1), 16) > parseInt(one.slice(1), 16) ? other : one);
const shade = (color) =>
  `#${[1, 3, 5]
    .map((i) =>
      Math.round(Number.parseInt(color.slice(i, i + 2), 16) * 0.55)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

function standsOf(look) {
  const [x, y] = EYES[look] ?? [];
  return cellsOf(look, "stands").map((row, i) => (i === y ? row.with(x, EYE) : row));
}

// One of its drawings in animal-resting.mjs as rows of colors, with a `z` shut or open.
function drawn(look, pose, isOpen = false) {
  const its = RESTING[look]?.[pose];
  if (!its) return null;
  const { inks } = RESTING[look],
    rows = its.rows.trim().split(/\s+/);
  return onGround(
    rows.map((row) => Array.from({ length: WIDE }, (_, x) => inks[isOpen && row[x] === "z" ? "k" : row[x]] ?? null)),
  );
}

// Its chin is on the ground between its paws, and it looks up at you, with eyes that go down at their outer end.
// Less far for a long face, whose eyes are higher up.
const DOWN = { zebra: 2, horse: 2, giraffe: 2, narwhal: 2, capybara: 2, rhino: 3, whale: 2, dolphin: 2 };
// Its eyes as they go down at their outer end, for one whose eyes aren't four dark cells: [which row of its face, that row]. And no spout on a whale.
const CAT = [
  [5, "bbbkbbb"],
  [6, "bbkbbbp"],
  [7, "bbbbbbl"],
];
const GLUM = {
  cat: CAT,
  blackcat: [
    [5, "bbbybbb"],
    [6, "bbybbbp"],
    [7, "bbbbbbl"],
  ],
  whitecat: CAT,
  wolf: [
    [6, "dbbkbbb"],
    [7, "dckccbb"],
  ],
  gorilla: [
    [5, ".babbkb"],
    [6, ".babkbb"],
  ],
  raccoon: [
    [5, "bcaawca"],
    [6, "caawaab"],
  ],
  panda: [
    [4, ".bbbaab"],
    [5, "bbaaeab"],
    [6, "baaabbk"],
  ],
  octopus: [
    [5, "..aaaka"],
    [6, "..aekaa"],
  ],
  penguin: [
    [5, "..abbkd"],
    [6, "..abkdd"],
  ],
  whale: [0, 1, 2].map((row) => [row, "......."]),
};
function stuck(look) {
  const { inks, face, paw } = FACES[look],
    half = face
      .trim()
      .split(/\s+/)
      .map((row, y) => Object.fromEntries(GLUM[look] ?? [])[y] ?? row),
    isInWater = SWIMS.has(look),
    down = DOWN[look] ?? 4,
    ground = isInWater ? 2 : 0, // Rows of water, which stay where they are.
    top = TALL - half.length + down,
    out = Array.from({ length: TALL }, empty),
    eyes = GLUM[look]?.length && look !== "whale" ? -1 : half.findIndex((row) => row.includes("k")),
    put = (x, y, color) => (out[y][x] = out[y][WIDE - 1 - x] = color);
  for (const [i, row] of half.entries()) {
    const isWater = i >= half.length - ground,
      y = top + i - (isWater ? down : 0);
    if (y >= TALL - (isWater ? 0 : ground)) continue;
    for (const [x, letter] of [...row].entries()) {
      if (letter === ".") continue;
      const isCorner = i === eyes && letter === "k" && row[x - 1] !== "k" && row[x + 1] === "k";
      put(x + 2, y, inks[isCorner ? row[x - 1] : letter] ?? inks[letter]);
    }
  }
  // A paw at each side of it, or a flipper.
  const low = TALL - 1 - ground,
    from = out[low - 1].findIndex(Boolean),
    foot = isInWater || look === "eagle" ? paw : (inks[half.at(-1).match(/\w/)?.[0]] ?? paw);
  for (const x of [from - 2, from - 1, from, from + 1]) if (x >= 0) put(x, low, foot);
  if (from > 0) put(from - 1, low - 1, paw);
  return withCross(out);
}
// The red mark, by its head where there's room.
const CROSS = "#E5645A";
function withCross(out) {
  const at = [16, 3];
  for (const [x, y] of [
    [0, 0],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    out[at[1] + y][at[0] + x] = CROSS;
  return out;
}
// { pose: its rows of colors } of one of them. It has `naps` and `peeks` here only where those aren't drawn in animal-rows.mjs or a file of their own.
export function statesOf(look) {
  const stands = standsOf(look),
    legs = LEGS[look] ?? 3,
    [up, left] = [faceOf(look, true), faceOf(look, false)],
    laid = LAYS[look] && lays(stands, legs, LAYS[look]).cells,
    naps = drawn(look, "naps") ?? (laid && shuts(laid, LAYS[look])),
    peeks = drawn(look, "naps", true) ?? laid;
  return {
    sits: drawn(look, "sits") ?? (UPRIGHT.has(look) ? stands : sits(stands, WIDE_ONES.has(look) ? SINKS + 2 : SINKS)),
    rests:
      drawn(look, "rests") ??
      (RESTING[look] && !LAYS[look]
        ? stands
        : rests(stands, legs, { back: TAIL_TO[look], flat: FLAT[look], isPlain: /cat$/.test(look) })),
    ...(naps ? { naps, peeks } : {}),
    stuck: stuck(look),
    faces: up,
    waving: up.map((row, y) => row.map((own, x) => left[y][x] && own)),
  };
}
export const napsOf = (look) => statesOf(look).naps ?? cellsOf(look, "naps");
// What its hand adds as it waves, as boxes: [x, y, wide, tall, color, whether that's as it's further left].
export const handOf = (look) => {
  const [up, left] = [faceOf(look, true), faceOf(look, false)],
    of = (one, other) => one.flatMap((row, y) => row.flatMap((own, x) => (own && !other[y][x] ? [[x, y, own]] : [])));
  return [
    [of(up, left), false],
    [of(left, up), true],
  ].map(([cells, isLeft]) => [cells[0][0], cells[0][1], 1, cells.length, cells[0][2], isLeft]);
};
// Where its head is in those, for a day's hat, as its middle of 18 cells and how far down 17 it starts: as it `rests`, or how much further down than it stands, as
// it `naps` where that's made here, and as it `faces` you. And how far in it `starts` in the rows that the sign of one that needs you, or is `stuck`, is beside.
export function headsOf(look) {
  const { rests, faces, stuck } = statesOf(look),
    top = (cells) => cells.findIndex(isThere),
    own = RESTING[look],
    stands = standsOf(look),
    [from, first, last] = LAYS[look] ?? [];
  return {
    rests: own?.rests?.head ?? (own && !LAYS[look] ? 0 : (LEGS[look] ?? 3) - 1 + (FLAT[look] ?? 0)),
    ...(own?.naps ? { naps: own.naps.head } : {}),
    ...(from && !own?.naps ? { naps: [middleOf(stands[first], from), first + TALL - 1 - last] } : {}),
    ...(own?.sits ? { sits: own.sits.head } : {}),
    faces: [8, faces.findIndex((row) => row[8])],
    stuck: [9, stuck.findIndex((row) => row[8])],
    starts: Math.min(
      ...[faces, stuck]
        .flatMap((cells) => cells.slice(5, 11).map((row) => row.findIndex(Boolean)))
        .filter((x) => x >= 0),
    ),
  };
}
const middleOf = (row, from) => {
  const there = row.flatMap((own, x) => (own && x >= from ? [x] : []));
  return (there[0] + there.at(-1) + 1) / 2;
};
export const stateFiles = () =>
  Object.keys(FACES).flatMap((look) =>
    Object.entries(statesOf(look)).map(([pose, cells]) => ({
      name: `animal-${look}-${pose}.svg`,
      its: svgFrom(cells),
    })),
  );
