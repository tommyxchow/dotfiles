import { test } from "node:test";
import assert from "node:assert/strict";
import { kids, loadMod, style } from "../test/fake-host.mjs";

const { stateMark } = await loadMod("../shared/work-states.js");
const mark = (still) => stateMark({ working: "#fff" }, "working", still);

test("the edges of the working ring's drawing stay out of its box at every angle, where Herdr leaves specks", () => {
  const box = mark(),
    [ring] = kids(box),
    size = style(ring, "size");
  assert.ok(style(box, "overflow_hidden"));
  assert.ok(size > style(box, "size") * Math.SQRT2, "as far from the middle as the box's corners");
  assert.equal(style(ring, "top") + size / 2, style(box, "size") / 2, "in the middle of it");
  assert.equal(style(ring, "left"), style(ring, "top"));
});

test("a ring held still doesn't turn", () => {
  assert.ok(style(kids(mark())[0], "spin"));
  assert.equal(style(kids(mark(true))[0], "spin"), undefined);
});

test("a ring in a view within a panel stands still, since each step there has Herdr lay out the whole panel", () => {
  const ring = (motion) => style(kids(stateMark({ working: "#fff", motion }, "working"))[0], "spin");
  assert.ok(ring({}));
  assert.equal(ring({ own: { list: {} } }), undefined);
});
