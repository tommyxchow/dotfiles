// Tests for the fake UI kit itself: it has to refuse what real Herdr refuses,
// or a panel render passes its tests and still fails Herdr's load.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./any-order.mjs";
import { div } from "./fake-modules/gpui-kit.mjs";

test("child refuses null and undefined, as real Herdr does", () => {
  assert.throws(() => div().child(null), /child\(value\) expects an element/);
  assert.throws(() => div().child(undefined), /child\(value\) expects an element/);
});

test("children refuses a null or undefined item in its list", () => {
  assert.throws(() => div().children([div(), null]), /children\(value\) expects an element/);
  assert.throws(() => div().children([undefined]), /children\(value\) expects an element/);
});

test("a look in a folder is back within the turn in a window with a clock of its own, however slow the disk", async () => {
  const { readdir } = await import("../shared/where.js?copy=0");
  let names = null;
  readdir(import.meta.dirname).then((found) => (names = found));
  for (let i = 0; i < 20; i++) await null; // No time goes by for real.
  assert.ok(names?.includes("fake-host.mjs"));
});
