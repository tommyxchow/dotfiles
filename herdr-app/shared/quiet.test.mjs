import { test } from "node:test";
import assert from "node:assert/strict";
import { hush, hushed } from "./quiet.js";

test("what can wait does so until the slide is over, and a second slide only makes it longer", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10_000 });
  assert.equal(hushed(), 0);
  hush(300);
  hush(100);
  assert.equal(hushed(), 300);
  t.mock.timers.setTime(10_300);
  assert.equal(hushed(), 0);
  t.mock.timers.setTime(5_000);
  assert.equal(hushed(), 0, "a clock set back doesn't hold everything for good");
  t.mock.timers.setTime(10_000);
  hush(300);
  hush(0);
  assert.equal(hushed(), 0);
});

test("each mod waits for its own slides, and what's for every panel waits for anyone's", async () => {
  const { loadMod } = await import("../test/fake-host.mjs"),
    [docs, tabs] = [await loadMod("../shared/quiet.js"), await loadMod("../shared/quiet.js")];
  docs.hush(300);
  assert.deepEqual([docs.hushed() > 0, tabs.hushed(), tabs.sliding()], [true, 0, true]);
  docs.hush(0);
  assert.equal(tabs.sliding(), false);
});
