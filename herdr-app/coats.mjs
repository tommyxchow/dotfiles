// The large drawings of the dogs and the cats, for Home and beside a name (shared/animals.js): each has a few coats, and which one an agent has is in
// shared/agent-animals.js (`COATS`). `node herdr-app/draw-sky.mjs` makes a file of each, mods/tc-docs/animal-<coat>-<drawing>.svg, and a test fails while those differ
// from the rows here. The same ones as miniatures, for the hills, are in pets.mjs.
//
// A row is a string with a letter for each cell of 2px by the coat's INKS, and a dot for none, from its head down to its feet, 18 by 17 of them. `small` is on
// 14 by 14 cells of 1px. The dogs each have an outline of their own: hanging ears and a feathered tail, pointed ears and a tail curled over its back, and a white
// collar with a low tail. The cats are one drawing in three colors. A new coat needs its inks, its rows or whose it shares, and its miniature.

const DOG = { k: "#2A2726", p: "#E3A3AE", m: "#8F7350", n: "#8E877D", q: "#5F5854" },
  CAT = { p: "#E3A3AE", u: "#CFC6BA", k: "#2A2726", v: "#A89C8E" },
  GHOST = { w: "#E3E7EE", g: "#B7C0CF", k: "#2A2726" };
export const INKS = {
  dog: { ...DOG, b: "#DDA653", e: "#AF8446", l: "#F1D7A0", g: "#3AA99F", h: "#C79A52" },
  eskimo: { ...DOG, b: "#F4F1EA", e: "#E3DED6", l: "#FFFFFF", g: "#D5CFC8", h: "#CFC9C4" },
  collie: { ...DOG, b: "#454A57", e: "#5C6271", l: "#F4F1EA", h: "#363A45", o: "#E9A94F" },
  cat: { ...CAT, b: "#E8994E", e: "#94683C", l: "#FBF0DF", y: "#7FBF6A", n: "#7A4A2A" },
  blackcat: { ...CAT, b: "#363A46", e: "#444957", l: "#E9E6DF", y: "#E8CF4A", n: "#8A90A0" },
  whitecat: { ...CAT, b: "#F3F0EA", e: "#E8E2D8", l: "#FFFFFF", y: "#5BA7D6", n: "#A39B90" },
};
const ROWS = {
  dog: {
    ghost: `
      ..........wwww
      .........wwwwww
      ..w......wwwkwww
      .gw......wwwkwwww
      .gw......wwwwwwww
      .gw......wwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwgwwwgwwwgwwwgw
      .gwgwwwgwwwgwwwgw
      .gw.wwg.wwg.wwg`,
    small: `
      .......bbbb
      ......ebbbbb
      .b....eebkbb
      bb....eebbllkk
      bbl...eebblll
      bbbl..e.bbp
      .bbbbbbgggg
      ..bbbbbbbll
      ..bbbbbbbbl
      ..lbbbbbbbl
      ..bblb..bbb
      ..b..b..b.b
      ..l..l..l.l`,
    stands: `
      ...........bbbb
      ..........ebbbbb
      .b.......eebkbbb
      bb.......eebbllkk
      bbl......eebblll
      bbbl.....ee.bbp
      ..bbbbbbb.gggg
      ..bbbbbbbbbll
      ..bbbbbbbbbbll
      ..lbbbbbbbbbl
      ..bbllb..bblb
      ..bb..b..bb.b
      ..ll..l..ll.l`,
    calls: `
      ...........bbbb
      ..........ebbbbb
      .b.......eebkbbb
      bb.......eebbllkk
      bbl......eebblll
      bbbl.....ee.bbp
      ..bbbbbbb.gggg
      ..bbbbbbbbbll
      ..bbbbbbbbbbll.l
      ..lbbbbbbbbblbb
      ..bbllb..bb
      ..bb..b..bb
      ..ll..l..ll`,
    looks: `
      ..........bbbb
      .b.......bbbbbe
      bb.......bbbkbee
      bbl.....kkllbbee
      bbbl.....lllbbee
      ..bbbbbbb.pbb.ee
      ..bbbbbbbbbgggg
      ..bbbbbbbbbbll
      ..lbbbbbbbbbl
      ..bbllb..bblb
      ..bb..b..bb.b
      ..ll..l..ll.l`,
    naps: `
      .bb........bbbb
      bblbbbbbb.ebbbbb
      bbbbbbbbbeebbkkb
      .bbbbbbbbeebbllkk
      .bbbbbhhbeebblll
      .lbbbbbbbeelbbp`,
    peeks: `
      .bb........bbbb
      bblbbbbbb.ebbbbb
      bbbbbbbbbeebkbbb
      .bbbbbbbbeebbllkk
      .bbbbbhhbeebblll
      .lbbbbbbbeelbbp`,
    digs: `
      ..b
      ..bb
      ...bl
      ...bbbb
      ..bbbbbbb
      ..bbbbbbbbb
      ..bbbbbbbbgg
      ..bb.lbbbbgb
      m.bb....bbbbbbb
      .mbb.....bebkbbb
      m.bb.....eebbbbkk
      .mll....mme.lll
      .......mmmm...mmmm`,
    scoops: `
      .bl
      .bbl
      ..bb
      ...bbbb
      ..bbbbbbb
      ..bbbbbbbbb
      ..bbbbbbbbgg
      ..bb.lbbbbgb
      m.bb....bbbbbbb
      ..bb.....bebkbbb
      m.bb.....eebbbbkk
      ..ll...mmee.lll
      ......mmmm.mmmm`,
  },
  eskimo: {
    ghost: `
      ..........w..w
      ..........ww.ww
      ..........wwwww
      .........wwwwww
      ..w......wwwkwww
      .gw......wwwkwwww
      .gw......wwwwwwww
      .gw......wwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwgwwwgwwwgwwwgw
      .gwgwwwgwwwgwwwgw
      .gw.wwg.wwg.wwg`,
    small: `
      ........b..b
      .......bb.bb
      .bbb...bbbbb
      bbbbb..bbbbb
      bbebbb.bbkbblq
      bebbeb.bbbbll
      .bbbeb.ebbbpp
      ..bbbbbeebbp
      ..bbbbbbbbbb
      ..bbbbbbbbbb
      ..ebbbbbbbbb
      ..bbeb..bbeb
      ..bb.b..bb.b
      ..ll.l..ll.l`,
    stands: `
      ...........b..b
      ..........bb.bb
      ..........bbbbbb
      ..bbbbb..bbbbbbb
      .bbbbbbb.bbbkbbblq
      .bbeeebb.bbbbblll
      .bebbbee.ebbbbpp
      ..bbbbb..eebbbp
      ..bbbbbbbeeebbb
      ..bbbbbbbbbbbbb
      ..bbbbbbbbbbbbb
      ..ebbbbbbbbbbbb
      ..bbebb..bbebb
      ..bb.bb..bb.bb
      ..ll.ll..ll.ll`,
    calls: `
      ...........b..b
      ..........bb.bb
      ..........bbbbbb
      ..bbbbb..bbbbbbb
      .bbbbbbb.bbbkbbblq
      .bbeeebb.bbbbblll
      .bebbbee.ebbbbpp
      ..bbbbb..eebbbp
      ..bbbbbbbeeebbb
      ..bbbbbbbbbbbbb
      ..bbbbbbbbbbbbbl
      ..ebbbbbbbbbbbb
      ..bbebb..bb
      ..bb.bb..bb
      ..ll.ll..ll`,
    looks: `
      ..........b..b
      ..........bb.bb
      ..bbbbb..bbbbbb
      .bbbbbbb.bbbbbbb
      .bbeeebqlbbbkbbb
      .bebbbeelllbbbbb
      ..bbbbb..ppbbbbe
      ..bbbbbbbbpbbbee
      ..bbbbbbbbbbbeee
      ..bbbbbbbbbbbbb
      ..ebbbbbbbbbbbb
      ..bbebb..bbebb
      ..bb.bb..bb.bb
      ..ll.ll..ll.ll`,
    naps: `
      ..bbbbb....b..b
      .bbeeebb..bb.bb
      .bebbbeb..bbbbbb
      ...bbbbbbbbbbbbb
      ..bbbbbbbbbbnnbblq
      .bbbbbbbbbbbbblll
      .bbbbbhhbebbbbll
      .bbbbbbbbeebbbbl`,
    peeks: `
      ..bbbbb....b..b
      .bbeeebb..bb.bb
      .bebbbeb..bbbbbb
      ...bbbbbbbbbbbbb
      ..bbbbbbbbbbkbbblq
      .bbbbbbbbbbbbblll
      .bbbbbhhbebbbbpp
      .bbbbbbbbeebbbpl`,
    digs: `
      ..bbb
      .bbbbb
      .bbebb
      ..bebb
      ...bbbb
      ..bbbbbbb
      ..bbbbbbbbb
      ..bbbbbbbbbb.b
      ..bb.lbbbbbb.bb
      m.bb....bbbbbbbb
      .mbb.....bbkbbbblq
      m.bb.....bbbbblll
      .mll....mmbbbbl
      .......mmmm...mmmm`,
    scoops: `
      .bbb
      bbbbb
      bbebb
      .bebb
      ...bbbb
      ..bbbbbbb
      ..bbbbbbbbb
      ..bbbbbbbbbb.b
      ..bb.lbbbbbb.bb
      m.bb....bbbbbbbb
      ..bb.....bbkbbbblq
      m.bb.....bbbbblll
      ..ll...mmebbbbl
      ......mmmm.mmmm`,
  },
  collie: {
    ghost: `
      ..........w..w
      ..........ww.ww
      ..........wwwww
      .........wwwwww
      ..w......wwwkwww
      .gw......wwwkwwww
      .gw......wwwwwwww
      .gw......wwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwgwwwgwwwgwwwgw
      .gwgwwwgwwwgwwwgw
      .gw.wwg.wwg.wwg`,
    small: `
      .......ee.ee
      .......bbbbb
      .......bbbblb
      .......boblllq
      .......bbblll
      .......lbllpp
      ..bbbblllp
      .bbbbbblllll
      bbbbbbbbllll
      bb.bbbbbbll
      bb.bbe..bblb
      bb.bb...ll.l
      b..bb...ll.l`,
    stands: `
      ..........ee.ee
      ..........bbbbb
      ..........bbbblb
      .........bbboblllq
      .........bbbbblll
      .........lbblllpp
      .........lllllp
      ..bbbbbbblllll
      .bbbbbbbbblll
      bbbbbbbbbblll
      bb.bbbbbbbbll
      bb.bbe.b.bblb
      lb.bb..l.ll.l
      l..ll..l.ll.l`,
    calls: `
      ..........ee.ee
      ..........bbbbb
      ..........bbbblb
      .........bbboblllq
      .........bbbbblll
      .........lbblllpp
      .........lllllp
      ..bbbbbbblllll
      .bbbbbbbbblll
      bbbbbbbbbblll..l
      bb.bbbbbbbbllbb
      bb.bbe.b.bb
      lb.bb..l.ll
      l..ll..l.ll`,
    looks: `
      ..........ee.ee
      ..........bbbbb
      .........blbbbb
      .......qlllbobbb
      ........lllbbbbb
      ........pplllbbl
      ..bbbbbbblplllll
      .bbbbbbbbbllllll
      bbbbbbbbbblll
      bb.bbbbbbbbll
      bb.bbe.b.bblb
      lb.bb..l.ll.l
      l..ll..l.ll.l`,
    naps: `
      ..........ee.ee
      ..........bbbbb
      ...bbbbbb.bbbblb
      ..bbbbbbbbbnnblllq
      .bbbbbbbbbbbbblll
      bbbbbhhbblbbllll
      llbbbbbbblllllll`,
    peeks: `
      ..........ee.ee
      ..........bbbbb
      ...bbbbbb.bbbblb
      ..bbbbbbbbbboblllq
      .bbbbbbbbbbbbblll
      bbbbbhhbblbblllpp
      llbbbbbbblllllpl`,
    digs: `
      .l
      .bb
      .bb
      ..bb
      ...bbbb
      ..bbbbbbb
      ..bbbbbbbbll
      ..bbbbbbbbll
      ..bb.lbbbbee.ee
      m.bb....blbbbbl
      .mbb.....lbobblllq
      m.bb.....lbbbllll
      .mll....mmllllll
      .......mmmm...mmmm`,
    scoops: `
      l
      bb
      bbb
      .bbbbbb
      ..bbbbbbb
      ..bbbbbbbbll
      ..bbbbbbbbll
      ..bb.lbbbbee.ee
      m.bb....blbbbbl
      ..bb.....lbobblllq
      m.bb.....lbbbllll
      ..ll...mmbllllll
      ......mmmm.mmmm`,
  },
  cat: {
    ghost: `
      .w........w...w
      gw........ww.ww
      gw........wwwww
      gw........wwwwwww
      gw........wkwwkww
      gww.......wkwwkww
      gwwwwwwwwwwwwwwww
      gwwwwwwwwwwwwwwww
      gwwwwwwwwwwwwwwww
      gwwwwwwwwwwwwwwww
      gwgwwwgwwwgwwwgww
      gwgwwwgwwwgwwwgww
      gwg.wwg.wwg.wwg.w`,
    small: `
      .b......b...b
      b.......bb.bb
      b.......bbbbb
      b.......bybyb
      bb......bbpbb
      .bb.....lbbb
      ..bbbbbbbbb
      ..bebbebbbb
      ..bbebbebbb
      ..bbbbbbbb
      ..bb.b.b.bb
      ..b..b.b..b
      ..l..l.l..l`,
    calls: `
      .b........b...b
      b.........bb.bb
      b.........bpbpb
      b.........bbbbbb
      bb........bybbyb
      .bb.......bbbpbb
      ..bbbbbbbbbblb
      ...bbbbbbbbbb
      ...bebbebbebb..l
      ...bebbebbebbbb
      ...bb.b..b.b
      ...bb.b..b
      ...ll.l..l`,
    looks: `
      .b...........b...b
      b............bb.bb
      b............bpbpb
      b...........bbbbbb
      bb..........bybbyb
      .bb.........bbpbbb
      ..bbbbbbbbbbllb
      ...bbbbbbbbbb
      ...bebbebbebb
      ...bebbebbebb
      ...bb.b..b.bb
      ...bb.b..b.bb
      ...ll.l..l.ll`,
    naps: `
      ...........b...b
      ...........bb.bb
      ....bbbbb..bbbbb
      ..bbbbbbbbbbbbbb
      .bbebbebbbbnnbnnb
      .bbebbebbbbbbpbbl
      bbbbbbbbbbeblllb
      bbeeeeeeeeebblll
      .bbbbebbebbblll`,
    peeks: `
      ...........b...b
      ...........bb.bb
      ....bbbbb..bbbbb
      ..bbbbbbbbbbbbbb
      .bbebbebbbbybbyb
      .bbebbebbbbbbpbbl
      bbbbbbbbbbeblllb
      bbeeeeeeeeebblll
      .bbbbebbebbblll`,
    stalks: `
      b
      bb
      .b
      .bb.....b...b
      ..b.....bb.bb
      ..bbbb..bpbpb
      .bbbbbb.bbbbbb
      .bbebbebbybbyb
      .bbbbbbbbbbpbbl
      .bbb.bbbbbbllb..uv
      .ll..lll.lll...kuu`,
    stands: `
      .b........b...b
      b.........bb.bb
      b.........bpbpb
      b.........bbbbbb
      bb........bybbyb
      .bb.......bbbpbb
      ..bbbbbbbbbblb
      ...bbbbbbbbbb
      ...bebbebbebb
      ...bebbebbebb
      ...bb.b..b.bb
      ...bb.b..b.bb
      ...ll.l..l.ll`,
    wiggles: `
      ..b
      .bb
      .b
      .bbbbb..b...b
      .bbbbbb.bb.bb
      .bbebbebbpbpb
      ..bbbbbbbbbbbb
      ..bb.bebbybbyb
      ..bb.bbbbbbpbbl
      ..bb..bbbbbllb..uv
      ..ll..ll.lll...kuu`,
  },
};
const rowsFor = (coat) => ROWS[coat] ?? ROWS.cat;

// `rows` as a drawing: a path for each color, over a thin dark edge around all of it, but for under its feet.
function svgOf(rows, ink, small) {
  const cell = small ? 1 : 2,
    [wide, tall] = small ? [14, 14] : [18, 17],
    margin = cell,
    top = tall - rows.length,
    at = (x, y) => rows[Math.floor(y / cell) - top]?.[Math.floor(x / cell)] ?? ".",
    isOn = (x, y) => at(x, y) !== ".",
    // As boxes, each as tall as the same stretch goes on from line to line.
    runs = (is) => {
      const open = new Map(),
        boxes = [];
      for (let y = -margin; y < cell * tall + (small ? margin : 0); y++) {
        const seen = new Set();
        for (let x = -margin; x < cell * wide + margin; x++) {
          const from = x;
          while (x < cell * wide + margin && is(x, y)) x++;
          if (x === from) continue;
          const key = `${from} ${x}`;
          seen.add(key);
          if (open.has(key)) open.get(key).to = y + 1;
          else open.set(key, { from, y, x, to: y + 1 }) && boxes.push(open.get(key));
        }
        for (const key of open.keys()) if (!seen.has(key)) open.delete(key);
      }
      return boxes.map(({ from, y, x, to }) => `M${from} ${y}H${x}V${to}H${from}z`).join("");
    },
    edge = runs((x, y) => !isOn(x, y) && (isOn(x - 1, y) || isOn(x + 1, y) || isOn(x, y - 1) || isOn(x, y + 1))),
    letters = [...new Set(rows.join("").replaceAll(".", ""))];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${cell * wide + 2 * margin}" height="${cell * tall + (small ? 2 : 1) * margin}" viewBox="${-margin} ${-margin} ${cell * wide + 2 * margin} ${cell * tall + (small ? 2 : 1) * margin}"><path opacity=".45" fill="#1d211c" d="${edge}"/>${letters
    .map((letter) => `<path fill="${ink[letter]}" d="${runs((x, y) => at(x, y) === letter)}"/>`)
    .join("")}</svg>\n`;
}
// All the files that come of it, by name.
export const coatFiles = () =>
  Object.keys(INKS).flatMap((coat) =>
    Object.entries(rowsFor(coat)).map(([pose, text]) => ({
      name: `animal-${coat}-${pose === "small" ? 14 : pose}.svg`,
      its: svgOf(text.trim().split(/\s+/), pose === "ghost" ? GHOST : INKS[coat], pose === "small"),
    })),
  );
