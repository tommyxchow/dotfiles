import { test } from "node:test";
import assert from "node:assert/strict";
import { fitted, scaledTo, toward } from "./zoom.js";

const room = { width: 1000, height: 800 },
  size = { width: 2000, height: 1000 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
const under = (view, point) => ({ x: (point.x - view.x) / view.scale, y: (point.y - view.y) / view.scale });

test("zooming keeps what's under the pointer there, all the way through the motion", () => {
  const point = { x: 500, y: 400 },
    from = scaledTo(fitted(size, room), 2, { x: 450, y: 420 }, size, room),
    goal = scaledTo(from, 5, point, size, room);
  const at = under(from, point);
  for (let view = from, i = 0; i < 60; i++, view = toward(view, goal, 16)) {
    near(under(view, point).x, at.x);
    near(under(view, point).y, at.y);
  }
});
