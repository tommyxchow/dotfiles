// A model that a drag turns: which of its pictures shows, and how few are open at once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, host, loadMod, nested } from "../../test/fake-host.mjs";

const SHOWS = {
  id: "d|1",
  path: "docs-ready/one.jpg",
  wide: 720,
  high: 400,
  file: "/docs/tank.turn/01.jpg",
  room: () => 720,
};
// `ready(n)` says whether frame `n` is there, and dropped files are read from Docs' own list.
async function model(ready = () => true) {
  host.reset({ appHome: "/home" });
  const { Turns, FRAMES, frameOf, isTurn, othersOf, turnedTo } = await loadMod("tc-docs/turn.js");
  const known = new Map(
    Array.from({ length: FRAMES }, (_, n) => [
      frameOf(SHOWS.file, n),
      { id: String(n), size: { width: 1440, height: 800 }, name: ready(n) ? `${n}.webp` : null },
    ]),
  );
  Object.assign(globalThis.tcDocPictures, { known });
  const cx = {
    new: (View, props) => nested(View, props, cx),
    notify() {},
    stop_propagation() {},
    spawn() {},
    sleep() {},
  };
  const turns = new Turns(),
    shown = () =>
      findAll(turns.now.view.view.render(cx), ({ elementId }) => String(elementId).startsWith("turn-frame-")).map(
        ({ elementId }) => Number(elementId.slice(11)),
      );
  turns.begin(SHOWS, cx);
  Object.assign(turns.now.own, { wide: 720, high: 400 });
  const { own, view } = turns.now,
    to = (share, pressed_button = "left") =>
      view.view.move({ pressed_button, local_position: { x: share * 720 }, bounds: { width: 720 } }, cx);
  return { turns, own, to, shown, cx, isTurn, othersOf, turnedTo, frameOf };
}

test("only the first picture in a .turn folder is a model", async () => {
  const { isTurn } = await model();
  for (const [src, is] of [
    ["tank.turn/01.jpg", true],
    ["a/b c.turn/01.jpeg", true],
    ["tank.turn/02.jpg", false],
    ["turn/01.jpg", false],
    ["tank.turn/01.png", false],
    [undefined, false],
  ])
    assert.equal(isTurn(src), is, src);
});

test("its width is once around, its front stays under the hand, and the nearest pictures are asked for first", async () => {
  const { turnedTo, othersOf } = await model();
  assert.deepEqual([turnedTo(0, 0.5), turnedTo(0, 1), turnedTo(0, -0.25), turnedTo(30, 0.25)], [18, 0, 9, 21]);
  const others = othersOf(SHOWS.file).map((file) => Number(/(\d+)\.jpg$/.exec(file)[1]));
  assert.deepEqual(others.slice(0, 4), [2, 36, 3, 35]);
  assert.equal(new Set(others).size, 35);
});

test("a drag turns it, lets go outside the window, and never has more than six pictures open", async () => {
  const { own, to, shown } = await model();
  own.drag = { x: 0.1, from: 0 };
  for (let share = 0.1; share < 1; share += 0.01) {
    to(share);
    const up = shown();
    assert.ok(up.length <= 6, `${up}`);
    assert.equal(up.at(-1), own.at, "the one that shows is on top");
  }
  assert.ok(own.at < 8);
  const { at } = own;
  to(0.2, null);
  assert.equal(own.drag, null);
  to(0.3);
  assert.equal(own.at, at);
});

test("one that isn't made yet is passed over, and what showed stays", async () => {
  const { own, to, shown } = await model((n) => n < 5);
  own.drag = { x: 0, from: 0 };
  to(-3 / 36);
  to(-9 / 36);
  assert.equal(own.at, 3);
  assert.deepEqual(shown().at(-1), 3);
});

test("another model takes the place of the first, and a saved one begins again", async () => {
  const { turns, cx } = await model(),
    first = turns.now;
  turns.begin(SHOWS, cx);
  assert.equal(turns.now, first);
  turns.begin({ ...SHOWS, path: "docs-ready/newer.jpg" }, cx);
  assert.notEqual(turns.now, first);
  turns.leave();
  assert.equal(turns.now, null);
});
