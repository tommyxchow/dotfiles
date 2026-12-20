// Tests for the fake UI kit itself: it has to refuse what real Herdr refuses,
// or a panel render passes its tests and still fails Herdr's load.
import { test } from "node:test";
import assert from "node:assert/strict";
import { div, RAW } from "./fake-modules/gpui-kit.mjs";

const kids = (el) => el[RAW].children;

test("child refuses null and undefined, as real Herdr does", () => {
  assert.throws(() => div().child(null), /child\(value\) expects an element/);
  assert.throws(() => div().child(undefined), /child\(value\) expects an element/);
});

test("children refuses a null or undefined item in its list", () => {
  assert.throws(() => div().children([div(), null]), /children\(value\) expects an element/);
  assert.throws(() => div().children([undefined]), /children\(value\) expects an element/);
});

test("children refuses null in place of a list", () => {
  assert.throws(() => div().children(null), /children\(value\) expects an array/);
  assert.throws(() => div().children(undefined), /children\(value\) expects an array/);
});

test("a false child is drawn as the word, alone or in a list", () => {
  const label = div();
  assert.deepEqual(kids(div().child(false).child(label).children([false])), ["false", label, "false"]);
});
