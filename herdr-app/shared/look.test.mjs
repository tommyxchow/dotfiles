import { test } from "node:test";
import assert from "node:assert/strict";
import { BESIDE_AT, listColumn } from "./look.js";

test("a list's column grows with its panel, stops before names sit far from their counts, and is always even", () => {
  const widths = Array.from({ length: 3000 }, (_, i) => BESIDE_AT + i), columns = widths.map(listColumn);

  assert.equal(listColumn(830), 280, "at the side panel's usual width");
  assert.ok(columns.every((column, i) => !i || column >= columns[i - 1]));
  assert.equal(Math.max(...columns), 360);
  assert.ok(columns.every((column) => column % 2 === 0));
  assert.ok(BESIDE_AT - listColumn(BESIDE_AT) >= 500, "the diff keeps nearly 50 characters a line");
});
