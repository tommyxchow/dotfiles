import assert from "node:assert/strict";
import { test } from "node:test";
import { MAP_GAP, mapOf } from "./report-map.js";

const words = (size, long = 120) => ({ size, tall: (width) => 60 + Math.ceil((long * 7) / width) * 18 });

test("every block is there once, in order, across the whole width, with room for its words", () => {
  for (const room of [300, 420, 640, 900])
    for (const sizes of [[1], [0, 0], [400, 1], [9, 200, 30, 4], [1, 1, 1, 1, 1, 1, 1, 9000]]) {
      const parts = sizes.map((size) => words(size)),
        rows = mapOf(parts, room, 300);
      assert.deepEqual(
        rows.flatMap(({ from, widths }) => widths.map((_w, i) => from + i)),
        [...sizes.keys()],
      );
      for (const { from, widths, height } of rows) {
        const wide = widths.reduce((sum, one) => sum + one, 0) + MAP_GAP * (widths.length - 1);
        assert.ok(Math.abs(wide - room) < 0.5, `${sizes} in ${room}: ${wide}`);
        widths.forEach((width, i) => {
          assert.ok(width >= Math.min(230, room) - 0.5, `${sizes} in ${room}: ${width} wide`);
          assert.ok(height >= parts[from + i].tall(width) - 0.5, `${sizes} in ${room}: its words are cut`);
        });
      }
    }
});

test("a part with more lines gets more room", () => {
  const rows = mapOf([words(300, 40), words(60, 40), words(60, 40)], 640, 400),
    areas = rows.flatMap(({ widths, height }) => widths.map((width) => width * height));
  assert.ok(areas[0] > 1.5 * areas[1], `${areas}`);
});

test("each row is worked out once, since a draw has little time", () => {
  let asked = 0;
  const parts = Array.from({ length: 8 }, (_, i) => ({ size: 10 * (i + 1), tall: () => (asked++, 100) }));
  mapOf(parts, 960, 400);
  assert.ok(asked < 100, `${asked} blocks measured`);
});
