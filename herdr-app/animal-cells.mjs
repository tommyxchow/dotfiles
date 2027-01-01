// An animal's large drawing as rows of colors, 18 by 17, and back as a file, for what makes more drawings of it (animal-loops.mjs, animal-states.mjs).
import { readFileSync } from "node:fs";
import { rowsOf, svgOf } from "./animal-rows.mjs";

const WIDE = 18,
  TALL = 17;
const kept = new Map();
// From its rows (animal-rows.mjs), or else from its file in tc-docs.
export function cellsOf(look, pose) {
  const key = `${look}-${pose}`;
  if (!kept.has(key)) kept.set(key, rowsOf(look, pose) ?? read(key));
  return kept.get(key);
}
function read(key) {
  const text = readFileSync(new URL(`./mods/tc-docs/animal-${key}.svg`, import.meta.url), "utf8"),
    cells = Array.from({ length: TALL }, () => Array(WIDE).fill(null));
  for (const [, more] of text.matchAll(/<path([^>]*)>/g)) {
    if (/opacity/.test(more)) continue; // The edge around it.
    const [, fill] = more.match(/fill="([^"]+)"/);
    for (const [, ...box] of more.matchAll(/M([-\d.]+) ([-\d.]+)H([-\d.]+)V([-\d.]+)/g)) {
      const [x0, y0, x1, y1] = box.map((n) => Number(n) / 2);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) cells[y][x] = fill;
    }
  }
  return cells;
}
export function svgFrom(cells) {
  const colors = [...new Set(cells.flat().filter(Boolean))],
    letter = (color) => String.fromCharCode(97 + colors.indexOf(color));
  return svgOf(
    cells.map((row) => row.map((color) => (color ? letter(color) : ".")).join("")),
    Object.fromEntries(colors.map((color) => [letter(color), color])),
    false,
  );
}
