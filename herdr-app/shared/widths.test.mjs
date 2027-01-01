// How a page's width follows the sidebar beside it, before Herdr has said it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { widthBeside } from "./widths.js";

test("a page that fills the window beside the sidebar gets what the sidebar gives up, and gives what it takes", () => {
  // With Pane gaps there are 8px at the page's other side.
  assert.equal(widthBeside(1112, { was: 480, now: 48, window: 1600 }), 1544);
  assert.equal(widthBeside(1544, { was: 48, now: 480, window: 1600 }), 1112);
  assert.equal(widthBeside(1120, { was: 480, now: 48, window: 1600 }), 1552, "and with none it goes to the edge");
});

test("a page that shares the window with another pane waits for Herdr to say, since the sidebar's px go to both", () => {
  assert.equal(widthBeside(552, { was: 480, now: 48, window: 1600 }), 552);
});

test("a width that isn't known, or a sidebar that stands still, changes nothing", () => {
  assert.equal(widthBeside(0, { was: 480, now: 48, window: 1600 }), 0);
  assert.equal(widthBeside(1112, { was: undefined, now: 48, window: 1600 }), 1112);
  assert.equal(widthBeside(1112, { was: 480, now: 480, window: 1600 }), 1112);
});
