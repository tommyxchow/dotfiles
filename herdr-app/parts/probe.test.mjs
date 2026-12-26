// What photos.sh puts in a private window's panels to find and press what they draw. Every panel loads it, and again at each reload.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Popover } from "../test/fake-modules/gpui-base.mjs";
import { loadMod } from "../test/fake-host.mjs";

test("a menu is as many calls deep after many loads as after one, since Herdr ends the whole window at about 95", async () => {
  const own = Popover.new;
  let deep = 0;
  Popover.new = (id) => {
    deep = new Error().stack.split("\n").length;
    return own(id);
  };
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = Infinity;
  try {
    await loadMod("../parts/probe.js");
    Popover.new("menu");
    const once = deep;
    for (let i = 0; i < 9; i++) await loadMod("../parts/probe.js");
    Popover.new("menu");
    assert.equal(deep, once);
  } finally {
    Error.stackTraceLimit = limit;
    Popover.new = own;
    delete globalThis.partsMenu;
  }
});
