import { test } from "node:test";
import assert from "node:assert/strict";
import { find, nested, style, text } from "../test/fake-host.mjs";

const { theme } = await import("herdr"),
  { dress } = await import("./look.js"),
  { Motion } = await import("./motion.js"),
  { solidButton } = await import("./buttons.js"),
  { metal } = await import("./metal.js"),
  { div } = await import("gpui-kit");

// A page with one main button on it. `draws` counts the page's own draws, and `told` the views that were drawn alone.
function page({ off = false } = {}) {
  const it = { off, there: true, clicks: 0, draws: 0, told: [], motion: new Motion(), waits: [] };
  const cx = {
    theme,
    stop_propagation() {},
    notify: (view) => (view ? it.told.push(view) : it.draws++),
    timer: { after: (_ms, then) => it.waits.push(then) },
    spawn() {},
    new: (View, props) => nested(View, props, cx),
  };
  it.draw = () => {
    const t = it.motion.on(dress(theme()), cx);
    return it.motion.drawing(cx, () =>
      it.held
        ? metal(t, "go", div().id("go"), "Send", {
            color: t.solid,
            words: t.solid_foreground,
            tall: 28,
            radius: 6,
            held: true,
          })
        : it.there
          ? solidButton("go", "Send", t, () => it.clicks++, it.off)
          : null,
    );
  };
  it.key = (event, ...args) => find(it.draw(), "go-key").handlers[event](...args, cx);
  it.wait = () => {
    for (const then of it.waits.splice(0)) then(cx);
  };
  it.over = (x) => {
    it.key("on_hover", true);
    it.key("on_mouse_move", { local_position: { x, y: 4 }, bounds: { width: 90, height: 28 } });
    it.wait();
  };
  return it;
}
const lit = (it) => style(find(it.draw(), "go-light"), "opacity"),
  low = (it) => [style(find(it.draw(), "go-sunk"), "opacity"), style(find(it.draw(), "go-words"), "top")];

test("the light comes to the pointer and follows it without drawing the page again", () => {
  const it = page();
  assert.equal(lit(it), 0);
  it.key("on_hover", true);
  it.key("on_mouse_move", { local_position: { x: 20, y: 4 }, bounds: { width: 90, height: 28 } });
  assert.equal(lit(it), 1);
  it.wait();
  assert.deepEqual([it.draws, it.told.length], [1, 0], "with one draw, the first time too");
  it.over(20);
  assert.equal(lit(it), 1);
  const { draws } = it;
  it.told = [];
  it.key("on_mouse_move", { local_position: { x: 60, y: 4 }, bounds: { width: 90, height: 28 } });
  assert.deepEqual([it.draws, it.told.length], [draws, 1]);
  it.key("on_hover", false);
  assert.equal(lit(it), 0);
  assert.ok(!style(find(it.draw(), "go-light"), "transition"), "at once, since each step of a fade lays out the panel");
});

test("one that's left before its light is up stays dark", () => {
  const it = page();
  it.key("on_hover", true);
  it.key("on_mouse_move", { local_position: { x: 9, y: 4 }, bounds: { width: 90, height: 28 } });
  it.key("on_hover", false);
  it.wait();
  assert.equal(lit(it), 0);
});

test("one held down while its work is on its way comes back up and dark, wherever the pointer went", () => {
  const it = page();
  it.over(20);
  it.key("on_mouse_down", {});
  assert.deepEqual([lit(it), ...low(it)], [1, 1, 1]);
  it.held = true;
  assert.deepEqual([lit(it), ...low(it)], [0, 1, 1]);
  it.held = false;
  assert.deepEqual([lit(it), ...low(it)], [0, 0, 0]);
});

test("a press takes the face and the words down, and a release or a pointer that leaves brings them back", () => {
  const it = page();
  it.over(20);
  assert.deepEqual(low(it), [0, 0]);
  it.key("on_mouse_down", {});
  assert.deepEqual(low(it), [1, 1]);
  it.key("on_window_mouse_up", {});
  it.wait();
  assert.deepEqual(low(it), [0, 0]);
  it.key("on_mouse_down", {});
  it.key("on_hover", false);
  assert.deepEqual(low(it), [0, 0]);
});

test("one that's off is flat, and one that went lets go of its view", () => {
  const off = page({ off: true });
  assert.equal(find(off.draw(), "go-sunk"), null);
  assert.equal(text(off.draw()), "Send");
  const it = page();
  it.over(20);
  const { view } = it.motion.keys.get("go");
  it.there = false;
  it.draw();
  it.draw();
  it.wait();
  assert.equal(view.released, true);
  it.there = true;
  const old = find(it.draw(), "go-key"),
    key = it.motion.keys.get("go");
  it.there = false;
  it.draw();
  it.draw();
  it.wait();
  old.handlers.on_mouse_move(
    { local_position: { x: 9, y: 4 }, bounds: { width: 90, height: 28 } },
    { new: () => assert.fail("a view for a button that went") },
  );
  assert.equal(key.view, null);
});
