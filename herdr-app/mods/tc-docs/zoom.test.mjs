import { test } from "node:test";
import assert from "node:assert/strict";
import { fitted, placed, scaledTo, panned, closer, over, toward, MARGIN } from "./zoom.js";

const room = { width: 1000, height: 800 }, size = { width: 2000, height: 1000 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
const under = (view, point) => ({ x: (point.x - view.x) / view.scale, y: (point.y - view.y) / view.scale });

test("an image opens whole and in the middle, and a small one at its real size", () => {
  const view = fitted(size, room);
  near(view.x, MARGIN); near(view.x * 2 + size.width * view.scale, room.width); near(view.y * 2 + size.height * view.scale, room.height);
  assert.deepEqual(fitted({ width: 100, height: 100 }, room), { scale: 1, x: 450, y: 350 });
});

test("zooming keeps what's under the pointer there, all the way through the motion", () => {
  const point = { x: 500, y: 400 }, from = scaledTo(fitted(size, room), 2, { x: 450, y: 420 }, size, room), goal = scaledTo(from, 5, point, size, room);
  const at = under(from, point);
  for (let view = from, i = 0; i < 60; i++, view = toward(view, goal, 16)) { near(under(view, point).x, at.x); near(under(view, point).y, at.y); }
});

test("it stops at 32 times and never gets smaller than fitted", () => {
  const fit = fitted(size, room), point = { x: 500, y: 400 };
  assert.equal(scaledTo(fit, 400, point, size, room).scale, 32);
  assert.deepEqual(scaledTo(scaledTo(fit, 4, { x: 100, y: 300 }, size, room), 0.001, point, size, room), fit);
});

test("a large image can be dragged to each edge and no further, and a small one doesn't move", () => {
  const view = scaledTo(fitted(size, room), 1, { x: 500, y: 400 }, size, room);
  const corner = panned(view, 9999, 9999, size, room), other = panned(view, -9999, -9999, size, room);
  assert.deepEqual([corner.x, corner.y], [MARGIN, MARGIN]);
  assert.deepEqual([other.x + size.width, other.y + size.height], [room.width - MARGIN, room.height - MARGIN]);
  const small = { width: 100, height: 100 };
  assert.deepEqual(panned(fitted(small, room), 50, 50, small, room), fitted(small, room));
});

test("a pane made smaller pulls a zoomed image back into it", () => {
  const view = panned(scaledTo(fitted(size, room), 1, { x: 0, y: 0 }, size, room), -9999, 0, size, room);
  const less = { width: 400, height: 300 }, back = placed(view, size, less);
  assert.ok(back.x <= MARGIN && back.x + size.width >= less.width - MARGIN);
});

test("the motion arrives, at any frame rate", () => {
  for (const ms of [4, 16, 100]) {
    const goal = { scale: 8, x: -900, y: -400 };
    let view = { scale: 0.5, x: 10, y: 20 }, spent = 0;
    while (view !== goal && spent < 2000) { view = toward(view, goal, ms); spent += ms; }
    assert.equal(view, goal); assert.ok(spent <= 500, `${spent}ms`);
  }
});

test("a first click goes to the real size, or double when that's already showing", () => {
  assert.equal(closer(fitted(size, room)), 1);
  assert.equal(closer(fitted({ width: 100, height: 100 }, room)), 2);
  assert.ok(over(fitted(size, room), size, { x: 500, y: 400 }) && !over(fitted(size, room), size, { x: 500, y: 20 }));
});
