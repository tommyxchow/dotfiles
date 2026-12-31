// What drives by itself in the hills at the sidebar's bottom, as facts: the cars on the highway. Herdr moves them with no draw of ours. They're on the
// rim of a wheel far larger than the road is long (draw-sky.mjs draws it), and only what's under the road's own cells shows of it. So near its top
// it goes by as good as straight, and one lane goes the other way by being at the foot of its wheel. No Herdr imports, since draw-sky.mjs reads it too.

const CELL = 2, // As in hills-scene.js.
  ROUNDS = 6; // So many times the same cars come by in one turn of it.
export const AGAIN = 156; // In cells: how far it is until the same car comes by again.
export const RIM = (AGAIN * ROUNDS * CELL) / (2 * Math.PI); // From its middle to the road's, in px.
export const TRAFFIC = [3, 5, 8]; // Late at night, by day and in the evening: how many there are in each lane until the same ones come again.
// Where each starts, the ones that also go late at night first and the ones that only go in the evening last. They're unevenly apart and stay so.
const STARTS = [12, 118, 58, 82, 34, 97, 141, 68];

// What's on a wheel for one car, from its own cell on in the direction it goes, as [from, how long, how strong], all in cells. By day it's its
// body, in one of two colors. Once it's dark it's only its lights and what they shed: the one that leaves is red from behind. A `lamp` is a light by itself,
// which is as strong in the first of the dusk as at night, when hardly anything is shed yet.
const PARTS = {
  a: [[0, 2.6, 1]],
  b: [[0, 2.6, 1]],
  lamp: [[0, 1.4, 1]],
  head: [
    [0, 1.2, 1],
    [1.2, 1, 0.8],
    [2.2, 1.6, 0.6],
    [3.8, 2, 0.38],
    [5.8, 2, 0.2],
    [7.8, 2, 0.09],
  ],
  tail: [
    [-2.4, 1.2, 0.13],
    [-1.2, 1.2, 0.34],
    [0, 1.2, 1],
  ],
  // Only the light of one on the bridge, a long way off.
  far: [[0, 1, 1]],
  // The ferry, by its rows from the water up.
  hull: [[0, 6, 1]],
  deck: [[1, 4, 1]],
  roof: [[2, 2, 1]],
  ahead: [
    [1.2, 1, 0.6],
    [2.2, 1.6, 0.4],
    [3.8, 2, 0.22],
    [5.8, 1.6, 0.1],
  ],
};
const FERRIES = 5; // How many of them in one turn, and of the bridge's lights.
const LONE = { hull: FERRIES, deck: FERRIES, roof: FERRIES, far: 9 };
export const carWheels = [
  ...TRAFFIC.flatMap((many) => ["a", "b", "lamp", "head", "tail", "ahead"].map((part) => `cars-${many}-${part}`)),
  ...Object.entries(LONE).map(([part, many]) => `cars-${many}-${part}`),
];
// One of those as { at, long, part }, each a stretch of its rim in degrees.
export function onWheel(name) {
  const [, many, part] = name.split("-"),
    degrees = 360 / (AGAIN * ROUNDS),
    on = (start) =>
      PARTS[part].map(([from, long, strong]) => ({ at: (start + from) * degrees, long: long * degrees, part: strong }));
  // Each a little early or late, or they'd come by like a clock.
  if (part in LONE)
    return Array.from({ length: LONE[part] }, (_, i) =>
      on(((i + 0.13 * (i % 3)) * AGAIN * ROUNDS) / LONE[part]),
    ).flat();
  return STARTS.slice(0, Number(many))
    .filter((_, n) => !["a", "b"].includes(part) || n % 2 === Number(part === "b"))
    .flatMap((start) => Array.from({ length: ROUNDS }, (_, round) => on(start + round * AGAIN)).flat());
}

// How long a turn takes in each lane, in ms: about six cells a second, and never the same in both.
const PACES = { 1: 168_000, "-1": 147_000 },
  PAINTS = { 1: ["#fbfaf5", "#3f6a94"], "-1": ["#2c3440", "#c0402f"] },
  RED = "#ff4d3d",
  BEAM = "#ffe4ac";
export const trafficAt = (now) => {
  const hour = new Date(now).getHours();
  return TRAFFIC[hour >= 17 && hour < 22 ? 2 : hour >= 23 || hour < 5 ? 0 : 1];
};
// The road's cells that are in sight as slots over those wheels. `lanes` are [{ goes, at }], with `at` a Map from x to { y, high, beside }, and `faint` makes a
// color weaker.
export function drives({ lanes, many, lamps, faint }) {
  const slots = [];
  for (const { goes, at } of lanes) {
    const all = [...at.keys()];
    if (!all.length) continue;
    const ys = [...at.values()].map(({ y }) => y),
      mid = { x: (Math.min(...all) + Math.max(...all) + 1) / 2, y: (Math.min(...ys) + Math.max(...ys) + 2) / 2 },
      // As boxes as long as the road stays level, and the grass by it, where a bit of light that short is only a speck.
      paved = level([...at].map(([x, { y, high }]) => ({ x, y, high }))),
      beside = level([...at].flatMap(([x, { beside }]) => beside.map((y) => ({ x, y, high: 1 })))).filter(
        ({ wide }) => wide > 3,
      ),
      add = (boxes, part, color, share) => {
        if (share < 0.03) return;
        for (const box of boxes)
          slots.push({ wheel: `cars-${many}-${part}`, ...box, color: faint(color, share), ms: PACES[goes], mid, goes });
      };
    // In the dusk they turn from what they look like by day into their lights.
    if (lamps < 0.3) for (const [i, part] of ["a", "b"].entries()) add(paved, part, PAINTS[goes][i], 1);
    else if (goes < 0) {
      add(paved, "head", BEAM, lamps);
      add(beside, "head", BEAM, 0.3 * lamps);
    } else {
      add(paved, "tail", RED, lamps);
      add(paved, "ahead", BEAM, lamps);
    }
    if (lamps >= 0.3 && lamps < 0.95) add(paved, "lamp", goes < 0 ? BEAM : RED, 1);
  }
  return slots;
}
// The ferry, and at night the lights of a car now and then on the bridge, as such slots. `sees(x, y)` says which cells are in sight, `sea` is how high the water's
// far edge is, and `span` where the bridge's road lies, as { from, to, y }.
const FERRY = { from: 12, to: 128, down: 9, ms: 760_000, rows: ["hull", "deck", "roof"] }, // No further, or it would leave the wheel's rim.
  CROSSES = [
    { goes: 1, ms: 176_000, color: "#ff8a70" },
    { goes: -1, ms: 149_000, color: "#fff3d6" },
  ];
export function sails({ from, to, aside, sees, sea, span, lamps, own, boat, hull, warm, faint }) {
  const slots = [],
    add = (part, y, one, [a, b] = [FERRY.from - aside, FERRY.to - aside]) => {
      const xs = Array.from({ length: b - a }, (_, i) => a + i).filter((x) => x >= from && x < to && sees(x, y));
      for (const run of runsOf(xs))
        slots.push({
          wheel: `cars-${LONE[part]}-${part}`,
          y,
          mid: { x: (a + b) / 2, y: y + 0.5 },
          goes: -1,
          ms: FERRY.ms,
          ...run,
          ...one,
        });
    };
  for (const [i, part] of FERRY.rows.entries()) add(part, sea - FERRY.down + i, { color: i ? boat : hull });
  if (lamps > 0.05) {
    add("deck", sea - FERRY.down + 1, { color: faint(warm, lamps) });
    add("deck", sea - FERRY.down - 1, { color: faint(warm, 0.45 * lamps) }); // On the water.
  }
  if (lamps > 0.5)
    for (const { color, ...one } of CROSSES)
      add("far", span.y, { ...one, color: faint(color, own) }, [span.from, span.to]);
  return slots;
}
// Cells as { x, y, high } as boxes, each as wide as those beside one another are as high up and as high.
function level(cells) {
  const boxes = [];
  for (const [key, some] of Map.groupBy(cells, ({ y, high }) => `${y} ${high}`)) {
    const [y, high] = key.split(" ").map(Number);
    for (const run of runsOf(some.map(({ x }) => x))) boxes.push({ ...run, y, high });
  }
  return boxes;
}
function runsOf(xs) {
  const runs = [];
  for (const x of xs.toSorted((a, b) => a - b)) {
    const last = runs.at(-1);
    if (last && last.x + last.wide === x) last.wide++;
    else runs.push({ x, wide: 1 });
  }
  return runs;
}
