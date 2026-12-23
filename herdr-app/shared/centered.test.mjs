import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { UI_FONT } from "../make-layout.mjs";
import { loadMod, style } from "../test/fake-host.mjs";

const { centered, startOf } = await loadMod("../shared/centered.js"), { LETTER, SMALL_LETTER } = await loadMod("../shared/choice-letter.js");

// Where each letter's ink starts and ends in its room, in em, from the font's own outlines.
function inkOf(weight) {
  const data = readFileSync(new URL(`../../fonts/allo-tt/AlloTT-${weight}.ttf`, import.meta.url)), tables = {};
  for (let i = 0; i < data.readUInt16BE(4); i++) { const at = 12 + 16 * i; tables[data.toString("latin1", at, at + 4)] = data.readUInt32BE(at + 8); }
  const { head, loca, glyf, cmap } = tables, em = data.readUInt16BE(head + 18), long = data.readInt16BE(head + 50) === 1;
  const maps = Array.from({ length: data.readUInt16BE(cmap + 2) }, (_, i) => cmap + data.readUInt32BE(cmap + 8 + 8 * i)), map = maps.find((at) => data.readUInt16BE(at) === 4), segments = data.readUInt16BE(map + 6) / 2;
  const glyphOf = (code) => {
    for (let i = 0; i < segments; i++) {
      const end = map + 14 + 2 * i, start = end + 2 * segments + 2, delta = start + 2 * segments, offset = delta + 2 * segments;
      if (code > data.readUInt16BE(end) || code < data.readUInt16BE(start)) continue;
      const range = data.readUInt16BE(offset);
      return range ? data.readUInt16BE(offset + range + 2 * (code - data.readUInt16BE(start))) : (code + data.readUInt16BE(delta)) & 0xffff;
    }
    return 0;
  };
  return (letter) => { const glyph = glyphOf(letter.codePointAt(0)), at = glyf + (long ? data.readUInt32BE(loca + 4 * glyph) : 2 * data.readUInt16BE(loca + 2 * glyph)); return [data.readInt16BE(at + 2) / em, data.readInt16BE(at + 6) / em]; };
}

test("every letter and number has its ink about half a pixel or less from the middle of its box, at both sizes", () => {
  assert.equal(UI_FONT, "Allo TT", "the table was measured in this font");
  for (const weight of ["SemiBold", "Bold"]) {
    const ink = inkOf(weight);
    for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") for (const { box, text } of [LETTER, SMALL_LETTER, { box: 18, text: 10.5 }]) {
      const [left, right] = ink(letter), at = startOf(letter, box, text, 1), off = at + ((left + right) / 2) * text - box / 2;
      assert.ok(Number.isInteger(at) && Math.abs(off) <= 0.6, `${letter} at ${box} in ${weight} is ${off.toFixed(2)}px off`);
    }
  }
});

test("a zoomed window rounds to its own pixels, and a letter that isn't measured is centered by its room", () => {
  assert.equal((startOf("A", 20, 13.75, 1.5) * 1.5) % 1, 0);
  assert.notEqual(startOf("A", 20, 13.75, 1.5), startOf("A", 20, 13.75, 1));
  assert.deepEqual([startOf("Ж", 20, 12, 1), style(centered("Ж", 20, 12), "left"), style(centered("Ж", 20, 12), "right")], [null, 0, 0]);
});
