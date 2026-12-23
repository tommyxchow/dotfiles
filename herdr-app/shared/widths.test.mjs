import { test } from "node:test";
import assert from "node:assert/strict";
import { Widths } from "./widths.js";

// An edge that's dragged: each `to` is a width it's told of, and `pass` lets time go by.
function edge(t) {
  t.mock.timers.enable({ apis: ["Date"], now: 10_000 });
  const widths = new Widths(), it = { width: 0, draws: 0, late: [], waits: [] };
  const cx = { timer: { after: (ms, fn) => it.waits.push({ at: Date.now() + ms, fn }) } };
  const to = (width) => widths.change(cx, () => { it.width = width; }, (_cx, drawn) => { if (drawn) it.late.push(it.width); else it.draws++; });
  const pass = (ms) => { for (const end = Date.now() + ms; Date.now() < end;) { t.mock.timers.setTime(Date.now() + 1); for (const one of it.waits.filter(({ at }) => at <= Date.now())) { it.waits.splice(it.waits.indexOf(one), 1); one.fn(cx); } } };
  return { it, widths, to, pass };
}

test("a page keeps its width all through a drag, and takes the last one once the edge is still", (t) => {
  const { it, to, pass } = edge(t);
  to(500);
  assert.deepEqual([it.width, it.draws], [500, 1], "the first one counts at once, as a fold is one change");
  for (let width = 510; width <= 700; width += 10) { pass(12); to(width); }
  assert.deepEqual([it.width, it.draws], [500, 1]);
  pass(199); assert.equal(it.draws, 1);
  pass(1); assert.deepEqual([it.width, it.draws], [700, 2]);
  pass(1000); assert.deepEqual([it.draws, it.waits.length], [2, 0], "and nothing goes on after it");
  to(400); assert.deepEqual([it.width, it.draws], [400, 3]);
});

test("a draw that comes by itself has the width of that moment, and isn't asked for twice", (t) => {
  const { it, widths, to, pass } = edge(t);
  to(500); pass(12); to(510); pass(12); to(520);
  widths.now();
  assert.deepEqual([it.width, it.draws], [520, 1]);
  pass(300);
  assert.deepEqual([it.draws, it.late], [1, [520]], "it hears of it, for what no draw may do");
});
