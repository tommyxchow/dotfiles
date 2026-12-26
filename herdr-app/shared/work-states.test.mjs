import { test } from "node:test";
import assert from "node:assert/strict";
import { kids, loadMod, style } from "../test/fake-host.mjs";

const { highest, stateMark } = await loadMod("../shared/work-states.js");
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

test("where a ring can't turn it's the same ring, holding still", () => {
  const turns = (el) => Boolean(style(kids(el)[0], "spin")),
    within = (motion) => stateMark({ working: "#fff", motion }, "working");
  assert.ok(turns(mark()) && !turns(mark(true)));
  assert.equal(style(kids(mark(true))[0], "size"), style(kids(mark())[0], "size"));
  assert.ok(turns(within({})));
  assert.ok(!turns(within({ own: { list: {} } })), "each step there has Herdr lay out the whole panel");
});

test("a ring that turns over its list is itself while that moves, and holds still", () => {
  const ring = kids(mark("held"))[0];
  assert.equal(style(ring, "spin"), undefined);
  assert.ok(style(ring, "size"));
});

test("a session stands as the most pressing of its helpers does, and one at work outranks one that's done", () => {
  assert.equal(highest(["done", "working"]), "working");
  assert.equal(highest(["idle", "waiting", "blocked"]), "blocked");
  assert.equal(highest(["idle", null]), "idle");
});
