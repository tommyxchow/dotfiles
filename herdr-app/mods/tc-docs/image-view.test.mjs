// What an enlarged picture is drawn as while it grows out of its place and goes back there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { find, kids, loadMod, style, text, theme } from "../../test/fake-host.mjs";

const { ImageView } = await loadMod("tc-docs/image-view.js"),
  { dress } = await loadMod("../shared/look.js");

test("a slow enlarged picture reserves its fitted size once known", () => {
  const view = new ImageView({ path: null, size: null, alt: "" }, () => {}),
    draw = () => view.draw(dress(theme()), { width: 1200, height: 900 }, "docs", () => {});
  view.loading = true;
  assert.ok(find(draw(), "waits-zoomed"));
  for (const size of [
    { width: 2240, height: 2920 },
    { width: 320, height: 200 },
  ]) {
    view.waits = size;
    const block = find(draw(), "waits-zoomed");
    view.size = size;
    view.path = "ready.png";
    const picture = find(draw(), "zoomed-picture");
    for (const side of ["w", "h"]) assert.equal(style(block, side), style(picture, side));
    view.size = view.path = null;
  }
});

test("the enlarged picture's bar fits its count and zoom at rest, and keeps the buttons still under the pointer", () => {
  const { width, height } = { width: 3840, height: 2160 };
  for (const across of [576, 1344]) {
    const view = new ImageView({ path: "large", size: { width, height }, alt: "" }, () => {});
    view.among = { at: 1, of: 120, step() {} };
    const draw = () => view.draw(dress(theme()), { width: across, height: 900 }, "docs", () => {}),
      left = () => style(find(draw(), "zoomed-tools"), "left"),
      hover = (on) => find(draw(), "zoomed-bar").handlers.on_hover(on, { notify() {} });
    const was = left();
    assert.ok(style(find(draw(), "zoomed-at"), "w") < 60, "1 of 120 fits without two unused digits");
    assert.ok(style(kids(find(draw(), "zoomed-real")).at(-1), "w") < 40, "no four-digit space for a two-digit zoom");
    hover(true);
    view.among.at = 120;
    assert.equal(left(), was);
    hover(false);
    assert.ok(left() < was);
  }
});

test("drag the comparison by either edge of its handle even when zoomed, and pan anywhere else", () => {
  const view = new ImageView({ path: "b", size: null, alt: "" }, () => {}),
    cx = { notify() {}, stop_propagation() {} },
    draw = () => view.draw(dress(theme()), { width: 1200, height: 900 }, "docs", () => {}),
    stage = (key, x, y) =>
      find(draw(), "zoomed").handlers[key]({ local_position: { x, y }, pressed_button: "left", click_count: 1 }, cx);
  view.compare(
    ["Before", "After"].map((name) => ({ name, path: name, size: { width: 300, height: 200 } })),
    0.6,
  );
  assert.equal(style(find(draw(), "zoomed-picture"), "w"), 1152);
  assert.equal(style(find(draw(), "zoomed-behind"), "bg"), `${dress(theme()).background}cc`);
  assert.ok(find(draw(), "zoomed-rim"));
  assert.equal(find(draw(), "zoomed-top"), null);
  view.pinch(10, view.middle(), cx);
  assert.equal(style(find(draw(), "zoomed-top"), "h"), 1);
  assert.equal(style(find(draw(), "zoomed-bottom"), "h"), 1);
  assert.equal(view.split().high, 900, "the slider reaches the foot of the pane");
  const handle = () => find(draw(), "pair-handle-zoomed"),
    press = (x) => handle().handlers["on_mouse_down left"]({ local_position: { x, y: 20 }, click_count: 1 }, cx);
  const was = view.shown();
  press(39);
  stage("on_window_mouse_move", 720 + 19 + 130, 700);
  assert.equal(style(handle(), "left"), 850 - 20);
  assert.deepEqual(view.shown(), was);
  stage("on_window_mouse_move", -50, 0);
  assert.ok(style(handle(), "left") >= 0);
  stage("on_mouse_up left", 0, 0);
  press(1);
  stage("on_window_mouse_move", style(handle(), "left") + 1 + 600, 300);
  stage("on_mouse_up left", 620, 300);
  assert.equal(style(handle(), "left"), 580);
  stage("on_mouse_down left", 200, 300);
  stage("on_window_mouse_move", 350, 350);
  stage("on_mouse_up left", 350, 350);
  assert.equal(view.shown().x, was.x + 150);
  assert.equal(style(handle(), "left"), 580);
  assert.match(text(find(draw(), "zoomed-bar")), /300 × 200/);
  view.jump({ scale: 2, x: 0, y: 0 });
  assert.doesNotMatch(text(find(draw(), "zoomed-bar")), /300 × 200/);
  view.jump({ scale: 2.01, x: 0, y: 0 });
  assert.match(text(find(draw(), "zoomed-bar")), /300 × 200/);
});

test("one cut to a box starts as that part of it, opens up as it grows, and ends as the box again", () => {
  const from = { x: 100, y: 200, width: 300, height: 150 },
    crop = { left: 0, top: 0, width: 300, height: 600 },
    view = new ImageView(
      { path: "/a.png", size: { width: 600, height: 1200 }, alt: "", from, crop, phase: "placed" },
      () => {},
    );
  const boxes = () => {
    const drawn = view.draw(dress(theme()), { width: 1000, height: 900 }, "mods/tc-docs", () => {}, {});
    return ["zoomed-picture", "zoomed-crop"].map((id) =>
      ["left", "top", "w", "h"].map((side) => style(find(drawn, id), side)),
    );
  };
  const home = [
    [100, 200, 300, 150],
    [0, 0, 300, 600],
  ];
  assert.deepEqual(boxes(), home);
  view.phase = "growing";
  const [place, whole] = boxes();
  assert.deepEqual(whole, [0, 0, place[2], place[3]], "all of it");
  assert.equal(place[3] / place[2], 2, "in its own shape");
  view.phase = "back";
  assert.deepEqual(boxes(), home);
  view.from = null; // Its place has moved, so it only fades.
  assert.equal(
    find(
      view.draw(dress(theme()), { width: 1000, height: 900 }, "x", () => {}, {}),
      "zoomed-crop",
    ),
    null,
  );
});
