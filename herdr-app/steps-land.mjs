// What each step is known by on the land Home's agents stand in (mods/tc-docs/home-land.js, whose land is in land-pictures.mjs), in the same blocks of 2px as the
// sidebar's hills. `node herdr-app/draw-sky.mjs` makes them, and a test fails while they differ from this: steps-<step>-<light or dark>.svg.
//
// To change one, change its rows: a letter is a color of LIGHTS, and a dot is none. Each stands on its last row, which the grass hides.

const CELL = 2;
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

// Every file, by name.
export function markFiles() {
  return Object.keys(MARKS).flatMap((mark) => {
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
}
