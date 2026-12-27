// What photos.sh puts in a private window's panels to find and press what they draw. Every panel loads it, and again at each reload.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Popover } from "../test/fake-modules/gpui-base.mjs";
import { host, loadMod } from "../test/fake-host.mjs";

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

test("marking, clearing and marking again reach the sidebar's nested lists", async () => {
  const { probe } = await loadMod("../parts/probe.js");
  let request, read;
  const told = [];
  host.reset({ readTextFile: async () => JSON.stringify(request) });
  const cx = {
    timer: { every: (_, fn) => (read = fn) },
    spawn: (fn) => fn(cx),
    notify: (part) => told.push(part),
  };
  probe({ over: ["inbox", "spaces"] }, cx, "tc-side");
  const mark = { "question-row-41": "#ff08ff" };
  let n = 0;
  const redraw = async (what) => {
    request = { n: ++n, ...what };
    told.length = 0;
    await read(cx);
    return told.filter(Boolean);
  };
  for (const color of [mark, null, mark]) assert.deepEqual(await redraw({ mark: color }), ["inbox", "spaces"]);
  assert.deepEqual(await redraw({ act: [] }), ["inbox", "spaces"], "photos clears marks with its next action");
  assert.deepEqual(await redraw({ film: [] }), [], "while filming, only the press triggers a draw");
  probe({ over: true }, cx, "tc-docs");
  assert.deepEqual(await redraw({ mark }), [], "only the sidebar keeps its lists in over");
});
