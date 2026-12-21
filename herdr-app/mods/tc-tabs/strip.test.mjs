import { test } from "node:test";
import assert from "node:assert/strict";
import { aside, landing, starts, total } from "./strip.js";

// A wide tab among narrow ones.
const ids = ["a", "b", "c", "d"], widths = new Map([["a", 100], ["b", 200], ["c", 60], ["d", 80]]);

test("a tab takes another's place once it covers half of it, in either direction", () => {
  assert.equal(landing(ids, widths, "a", 0), 0);
  assert.equal(landing(ids, widths, "a", 100), 0, "half of b, to the pixel, is not past it");
  assert.equal(landing(ids, widths, "a", 101), 1);
  assert.equal(landing(ids, widths, "d", 361), 3);
  assert.equal(landing(ids, widths, "d", 330), 2, "back over the middle of c");
});

test("it reaches both ends from where the strip stops it", () => {
  for (const id of ids) {
    assert.equal(landing(ids, widths, id, 0), 0, id);
    assert.equal(landing(ids, widths, id, total(ids, widths) - widths.get(id)), 3, id);
  }
});

test("the tabs step aside to exactly where they'll be after the drop", () => {
  const now = starts(ids, widths), then = starts(["b", "c", "a", "d"], widths), step = aside(ids, widths, "a", 2);
  for (const id of ids) assert.equal(now.get(id) + step.get(id), then.get(id), id);
  assert.deepEqual([...aside(ids, widths, "b", 1).values()], [0, 0, 0, 0], "and nothing moves for its own place");
});
