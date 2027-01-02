import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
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

// Tommy, 2027-01-02: "the spinners in the cards arent spinning, intentional?" One that holds still has to have a reason, and these do.
const HOLDS = {
  "mods/tc-docs/board-view.js": 2, // Drawn over the page, where it turns (home-rings.js).
  "mods/tc-docs/home-asked.js": 1, // The same.
  "mods/tc-docs/home-table.js": 1, // The same.
  "shared/pick-rows.js": 1, // The list draws it over the row.
  "shared/session-picker.js": 2, // Files' and Changes' button and its menu, whose whole panel would be laid out at each step.
};
test("a mark that's told to hold still is on the list with its reason, so no other spinner stands still", () => {
  const here = fileURLToPath(new URL("..", import.meta.url)),
    held = {};
  for (const file of globSync(["mods/*/*.js", "shared/*.js"], { cwd: here })) {
    const found = readFileSync(here + file, "utf8").match(
      /\b(?:stateMark|flushMark)\((?:[^()]|\([^()]*\))*, true[,)]/g,
    );
    if (found) held[file.replaceAll("\\", "/")] = found.length;
  }
  assert.deepEqual(held, HOLDS);
});
