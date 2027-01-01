// Who stands under the folded Inbox's number (askers.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { askersOf, facesIn } from "./askers.js";

const one = (row, key, app = { animal: key }) => ({ row, who: { key, name: key, app } }),
  keys = (askers) => askers.map(({ key }) => key);

test("a session that asks three things stands there once, with all three", () => {
  const askers = askersOf([one("q1", "lion"), one("q2", "bear"), one("q3", "lion")]);
  assert.deepEqual(
    askers.map(({ key, rows }) => [key, rows]),
    [
      ["lion", ["q1", "q3"]],
      ["bear", ["q2"]],
    ],
  );
});

test("each keeps its place as others are answered, and a new one comes last", () => {
  const before = askersOf([one("q1", "lion"), one("q2", "bear"), one("q3", "fox")]);
  assert.deepEqual(keys(askersOf([one("q4", "owl"), one("q3", "fox"), one("q2", "bear")], before)), [
    "bear",
    "fox",
    "owl",
  ]);
});

test("nobody moves up under the pointer when the one over them is answered", () => {
  const before = askersOf([one("q1", "lion"), one("q2", "bear")]),
    held = askersOf([one("q2", "bear")], before, true);
  assert.deepEqual(keys(held), ["lion", "bear"]);
  assert.deepEqual(held[0].rows, [], "it has nothing left to open");
  assert.deepEqual(keys(askersOf([one("q2", "bear")], held)), ["bear"], "and goes once the pointer has left");
});

test("what has no picture only counts in the number", () => {
  assert.deepEqual(askersOf([one("doc", "gone", null)]), []);
});

test("they never take more than the room there is, and the rest are counted", () => {
  for (let many = 0; many <= 100; many++)
    for (let room = -20; room <= 300; room += 7) {
      const { shown, more, tall } = facesIn(many, room);
      assert.ok(tall <= Math.max(0, room), `${many} in ${room}`);
      if (shown) assert.equal(shown + more, many);
      else assert.deepEqual([more, tall], [0, 0], "with nobody in sight the number says it alone");
    }
  assert.equal(facesIn(8, 1000).more, 1);
  assert.equal(facesIn(7, 1000).more, 0);
});
