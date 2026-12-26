// The pictures of the land the agents stand on in Home's part for them (mods/tc-docs/home-land.js), in the same blocks of 2px as the sidebar's hills.
// `node herdr-app/draw-sky.mjs` makes them, and a test fails while they differ from this: steps-<layer>.svg for the land, each one color that Home gives it, and
// steps-<step>-<light or dark>.svg for what a step is known by.
//
// To change a mark, change its rows: a letter is a color of LIGHTS, and a dot is none. Each stands on its last row, which the grass hides.

const CELL = 2;
const WIDE = 700, // In cells. A card is never as wide, so each row of it can show another part.
  HIGH = 40;
const LIGHTS = {
  light: {
    ...{
      w: "#8d6b4b",
      W: "#6f5340",
      c: "#f6f1e4",
      r: "#b65f4d",
      d: "#4b5a43",
      g: "#dfeaf0",
      s: "#8dbfd0",
      S: "#c2e0e6",
    },
  },
  dark: {
    ...{
      w: "#7a6049",
      W: "#54433a",
      c: "#a9a698",
      r: "#94554a",
      d: "#18241d",
      g: "#e8c878",
      s: "#24405a",
      S: "#4d7390",
    },
  },
};
export const MARKS = {
  plan: `
wwwwwwwwwwww
wccccccccccw
wcrccccccdcw
wccrrccccdcw
wccccrccdccw
wccccccccccw
wwwwwwwwwwww
..W......W..
..W......W..
..W......W..
..W......W..
..W......W..`,
  build: `
......ww......
....ww..ww....
..ww......ww..
ww..........ww
wwwwwwwwwwwwww
w...w....w..Ww
w...w....w.WWw
w...wwwwww.W.w
w...w....wWW.w
w...w....wW..w
w...w....WW..w
w...w....W...w
w...w....W...w`,
  review: `
...rr...
..rrrr..
.rrrrrr.
rrrrrrrr
.w.gg.w.
.w.gg.w.
.wwwwww.
..W..W..
..WWWW..
..W..W..
..W.WW..
..WW.W..
..W..W..
..W..W..`,
  uat: `
..wccccccccw..
wwwwwwwwwwwwww
wW..........Ww
wWWW......WWWw
wWwW......WwWw
wWwW......WwWw
wWWW......WWWw
wWwW......WwWw
wWwW......WwWw
wWWW......WWWw
wW..........Ww
w............w`,
  "to-ship": `
.....wwwwww.
.....wccccw.
.....wwwwww.
wwwwwwwwwwww
wccccwwccccw
wcWWcwwcWWcw
wccccwwccccw
wwwwwwwwwwww
wwwwwwwwwwww`,
  // It lies in the grass and not on it, with a bank at either side.
  shipped: `
..............c................
..............cc...............
..............ccc..............
..............cccc.............
..............ccccc............
..............w................
...........rrrrrrrrrr..........
SSSSSSSSSSSSrrrrrrrrSSSSSSSSSSS
.sssssssSSssssssssssssssssssss.
.ssssssssssssssssssssssSSsssss.
..ssssssssssssssssssssssssss...
...sssssSSssssssssssssssssss...
....sssssssssssssssSSssssss....
.....sssssssssssssssssssss.....`,
};
const rowsOf = (mark) => MARKS[mark].trim().split("\n");
/** @returns {[number, number]} */
export const sizeOf = (mark) => [CELL * rowsOf(mark)[0].length, CELL * rowsOf(mark).length];

// The same chance for a cell each time.
const chance = (n) => (Math.sin(n * 127.1) * 43758.5453) % 1;
const wave = (x, ...all) => all.reduce((sum, [high, long, from]) => sum + high * Math.sin(x / long + from), 0);
// How high each stands over the picture's foot, in cells.
const FAR = (x) => Math.round(25 + wave(x, [4, 61, 4], [1.5, 23, 0])),
  NEAR = (x) => Math.round(20 + wave(x, [4, 47, 1], [2, 19, 0])),
  GRASS = (x) => Math.round(10 + wave(x, [0.8, 31, 0], [0.6, 13, 2]));

const pathOf = (cells) => {
  const all = cells.toSorted((a, b) => a[1] - b[1] || a[0] - b[0]);
  let d = "";
  for (let i = 0, n = 1; i < all.length; i += n) {
    const [x, y] = all[i];
    n = 1;
    while (all[i + n]?.[1] === y && all[i + n][0] === x + n) n++;
    d += `M${CELL * x} ${CELL * y}h${CELL * n}v${CELL}h-${CELL * n}z`;
  }
  return d;
};
const drawn = (wide, high, inside) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="${high}" viewBox="0 0 ${wide} ${high}">${inside}</svg>\n`;

// A layer has what's in it at each x, as how far each cell is over the foot. One under another goes on beneath it, so nothing shows between them.
const upTo = (high) => Array.from({ length: high }, (_, y) => y);
const LAYERS = {
  far: (x) => upTo(FAR(x)),
  near: (x) => upTo(NEAR(x)),
  grass: (x) => upTo(GRASS(x)),
  edge: (x) => [GRASS(x) - 1],
  tufts: (x) => {
    const foot = 1 + Math.floor(Math.abs(chance(3 * x)) * 5);
    return Math.abs(chance(x)) < 0.93 ? [] : [foot, foot + 1];
  },
};

// The rows of cells each picture has, from and up to, where home-land.js puts it (`LAYERS`). The rest of a layer is empty or under the next one, and
// Herdr paints a picture whole as it first shows, the empty part too: cut to these, Home first opens in 83ms and not 91.
// Always an even number, so each starts on a whole pixel at 125% and 150% as well.
export const ROWS = { far: [10, 28], near: [14, 32], grass: [28, 40], edge: [28, 32], tufts: [32, 40] };

// Every file, by name.
export function landFiles() {
  const layers = Object.entries(LAYERS).map(([name, at]) => {
    const [from, to] = ROWS[name],
      cells = Array.from({ length: WIDE }, (_, x) =>
        at(x)
          .map((up) => HIGH - 1 - up)
          .filter((y) => y < to)
          .map((y) => [x, y - from]),
      ).flat();
    return { name: `steps-${name}.svg`, its: drawn(CELL * WIDE, CELL * (to - from), `<path d="${pathOf(cells)}"/>`) };
  });
  const marks = Object.keys(MARKS).flatMap((mark) => {
    const cells = rowsOf(mark).flatMap((row, y) =>
      [...row].flatMap((own, x) => (own === "." ? [] : [{ own, at: [x, y] }])),
    );
    return Object.entries(LIGHTS).map(([light, colors]) => {
      const paths = [...Map.groupBy(cells, ({ own }) => own)].map(
        ([own, all]) => `<path fill="${colors[own]}" d="${pathOf(all.map(({ at }) => at))}"/>`,
      );
      return { name: `steps-${mark}-${light}.svg`, its: drawn(...sizeOf(mark), paths.join("")) };
    });
  });
  return [...layers, ...marks];
}
