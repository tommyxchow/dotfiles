import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, loadMod, style, text, theme } from "../test/fake-host.mjs";

const { rolling } = await loadMod("../shared/rolling.js"),
  { HELD, ROLL, setStill } = await import("./motion.js"),
  LINE = 20,
  LATER = 5000;

// A number as it's seen on a page of its own: the digits that stand in their slots once it's there, and by column its name, its top and how
// it gets there, from the left.
function page() {
  const t = Object.assign(Object.create(theme()), { motion: {} });
  return (n, now, id = "live") => {
    const columns = findAll(rolling(t, id, n, 13, LINE, { now }), (node) => node.elementId?.startsWith("roll-"));
    return {
      says: columns
        .map((one) => text(findAll(one, (node) => node !== one && style(node, "top") === -style(one, "top"))[0]))
        .join(""),
      columns: columns.map((one) => ({
        name: one.elementId,
        top: style(one, "top"),
        by: style(one, "transition")[1],
      })),
    };
  };
}
const moved = (was, is) => is.columns.map((one, i) => one.top - was.columns[i].top);

test("only a digit that changed rolls, up for more and down for less, and the first draw stands there at once", () => {
  const show = page(),
    first = show(12, 0),
    more = show(13, 1000);
  assert.equal(first.says, "12");
  assert.ok(first.columns.every(({ by }) => by === HELD));
  assert.equal(more.says, "13");
  assert.deepEqual(moved(first, more), [0, -LINE]);
  assert.ok(more.columns.every(({ by }) => by === ROLL));
  assert.deepEqual(
    more.columns.map(({ name }) => name),
    first.columns.map(({ name }) => name),
  ); // Herdr moves only what it drew before, by its name.
  const less = show(9, 1100);
  assert.equal(less.says, "9");
  assert.equal(less.columns[0].top - more.columns[1].top, LINE);
});

test("one that changes again halfway goes on from where it is, and always ends on the right number", () => {
  const show = page();
  let was = show(97, 0),
    now = 1000;
  for (const n of [98, 99, 100, 101, 99, 100, 7, 120]) {
    const is = show(n, (now += 60));
    assert.equal(is.says, String(n));
    const names = new Set(was.columns.map(({ name }) => name));
    assert.ok(
      is.columns.slice(-was.columns.length).every(({ name }) => names.has(name)),
      `${n} started over`,
    );
    was = is;
  }
});

test("once it has come to rest it starts over in its place, so nothing it draws grows through a day", () => {
  const show = page();
  show(1, 0);
  for (let n = 2; n < 40; n++) {
    show(n, n * LATER);
    const rests = show(n, n * LATER + LATER - 1);
    assert.equal(rests.says, String(n));
    assert.ok(rests.columns.every(({ top, by }) => Math.abs(top) === 0 && by === HELD));
  }
});

test("another project's number, and any with less motion asked for, is there at once", () => {
  const show = page();
  show(4, 0, "live-shop");
  assert.ok(show(9, 1000, "live-billing").columns.every(({ by }) => by === HELD));
  setStill(true);
  try {
    assert.deepEqual(show(5, 2000, "live-shop").columns, []);
  } finally {
    setStill(false);
  }
});
