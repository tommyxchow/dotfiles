import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, loadMod, style, theme } from "../test/fake-host.mjs";
import { div } from "../test/fake-modules/gpui-kit.mjs";

const { trade } = await loadMod("../shared/row-end.js"),
  { Motion } = await import("./motion.js"),
  { dress } = await import("./look.js");

// A row's end as it's drawn, with the pointer on the row or not.
function ending({ over = false, ...more } = {}) {
  const motion = new Motion(),
    did = [],
    cx = { notify() {}, spawn() {}, stop_propagation: () => did.push("stopped"), timer: { after() {} } };
  const t = dress(motion.on(theme(), cx));
  if (over) motion.over.add("row");
  const el = trade(t, "row", div().id("fact"), {
    id: "row-off",
    icon: "x.svg",
    tip: "Dismiss",
    line: 18,
    does: () => did.push("done"),
    ...more,
  });
  return { el, cx, did, seen: (id) => style(find(el, id), "opacity") };
}

test("a fact gives way to what you'd do with the row, for the pointer and while it's kept there", () => {
  for (const [how, fact, button] of [
    [{}, 1, 0],
    [{ over: true }, 0, 1],
    [{ keeps: true }, 0, undefined],
  ]) {
    const { el, seen } = ending(how);
    assert.equal(seen("fact"), fact, JSON.stringify(how));
    assert.equal(find(el, "row-off-spot") ? seen("row-off-spot") : undefined, button, JSON.stringify(how));
    assert.ok(find(el, "row-off"));
  }
});

test("the keyboard gets to it with nothing pointed at, and does it once without pressing the row", () => {
  const { el, cx, did } = ending(),
    stop = find(el, "row-off-stop"),
    key = (key, is_held = false) => stop.handlers.on_key_down({ key, is_held }, cx);
  assert.equal(style(stop, "tab_index"), 0);
  // One there with the button unseen would get a press meant for the row, and the next Enter would do it.
  assert.equal(style(stop, "size"), 0);
  key("tab");
  key("enter", true);
  assert.deepEqual(did, []);
  key("enter");
  assert.deepEqual(did, ["stopped", "done"]);
  find(el, "row-off").handlers.on_click({}, cx);
  assert.deepEqual(did, ["stopped", "done", "stopped", "done"]);
});

// `lights` makes what it's on `relative`, which undoes an `absolute` before it, and the button then stood at the fact's left.
test("the button stands at the row's end, whatever the fact's width, and takes no room of its own", () => {
  for (const how of [{}, { over: true }, { keeps: true }]) {
    const { el } = ending(how);
    const placed = findAll(el, (node) => style(node, "absolute"));
    assert.ok(placed.length >= 2);
    for (const node of placed) assert.equal(style(node, "relative"), undefined, JSON.stringify(how));
    const over = findAll(el, (node) => node !== el && find(node, "row-off"));
    assert.ok(
      over.some((node) => style(node, "absolute") && style(node, "right") === -4),
      JSON.stringify(how),
    );
  }
});
