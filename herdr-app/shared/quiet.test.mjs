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
