import { test } from "node:test";
import assert from "node:assert/strict";
import { flashIn, judge, movesOf, saysOf, still } from "./jumps.mjs";

const W = 160,
  H = 240;
// A picture with rows of made-up letters in it, each { y, x, seed }, so no two rows look alike.
function picture(rows) {
  const data = Buffer.alloc(W * H, 16);
  for (const { y, x = 0, seed } of rows)
    for (let r = 0; r < 24; r++)
      for (let c = 0; c + x < W; c++)
        data[(y + r) * W + c + x] = 40 + ((seed * 7919 + r * 131 + c * 37 + r * c * seed) % 197);
  return { width: W, height: H, data };
}
const step = (at, dy, spots = 100, box = [0, 0, 160, 200]) => ({ at, dx: 0, dy, spots, box });
const kinds = (moves) => judge(moves).map(({ kind }) => kind);

test("rows that stand elsewhere in the next picture moved by that much, and what stayed didn't", () => {
  const a = picture([
      { y: 0, seed: 3 },
      { y: 48, seed: 5 },
      { y: 96, seed: 11 },
    ]),
    b = picture([
      { y: 0, seed: 3 },
      { y: 84, seed: 5 },
      { y: 132, seed: 11 },
    ]);
  const [move, ...more] = movesOf(a, b);
  assert.deepEqual([move.dx, move.dy, more.length], [0, 36, 0]);
  assert.ok(move.box[1] >= 40, "the first row stayed");
  assert.deepEqual(movesOf(a, a), []);
});

test("a line across the page is never taken for another one like it", () => {
  const lined = (y) => {
    const it = picture([{ y: 0, seed: 3 }]);
    it.data.fill(90, y * W, (y + 1) * W);
    return it;
  };
  assert.deepEqual(movesOf(lined(60), lined(200)), []);
});

test("a step alone jumps, several one way are motion, and one that turns around says so", () => {
  assert.deepEqual(kinds([step(500, 36)]), ["jump"]);
  assert.deepEqual(kinds([step(500, 20), step(517, 12), step(533, 4)]), []);
  assert.deepEqual(kinds([step(500, 20), step(517, 12), step(650, -30), step(667, -20)]), ["back", "back"]);
  assert.deepEqual(
    kinds([step(500, 20), step(517, 12), step(517, -96, 18), step(533, 4)]),
    [],
    "one icon taken for another",
  );
});

test("one that turns around in small steps goes back too, by all of what it went", () => {
  const small = [step(500, -3), step(517, -3), step(533, -2), step(567, 2), step(583, 3), step(600, 3)],
    [back, ...more] = judge(small);
  assert.deepEqual([back.kind, back.dy, back.at, more.length], ["back", -8, 533, 0]);
  assert.deepEqual(kinds(small.slice(0, 3)), []);
  assert.deepEqual(
    kinds([step(500, 9), step(517, 5), step(533, 2), step(1200, -9), step(1217, -5)]),
    [],
    "two presses",
  );
});

test("what's there for one picture flashes, but not where something moves by", () => {
  const empty = picture([]),
    flash = {
      ...flashIn(
        empty,
        picture([
          { y: 48, seed: 3 },
          { y: 72, seed: 5 },
          { y: 96, seed: 7 },
        ]),
        empty,
      ),
      at: 500,
    };
  assert.ok(flash.spots >= 12, `${flash.spots}`);
  assert.equal(flashIn(empty, empty, empty), null);
  assert.deepEqual(still([flash], []), [flash]);
  assert.deepEqual(still([flash], [step(517, 12)]), []);
});

test("a jump is still one with a slide right after it, and with a glow that fades behind it", () => {
  assert.deepEqual(kinds([step(100, 36), step(180, 5), step(200, 6), step(220, 4)]), ["jump"]);
  assert.deepEqual(kinds([step(100, 20), step(117, 14), step(133, 8)]), [], "a slide that starts fast");
  const rows = [3, 5, 11].map((seed, i) => ({ y: 24 + i * 48, seed })),
    a = picture(rows),
    b = picture(rows.map(({ y, seed }) => ({ y: y + 36, seed })));
  b.data.forEach((v, i) => (b.data[i] = v + 1 + (Math.floor(i / W) % 3)));
  assert.deepEqual(
    movesOf(a, b).map(({ dy }) => dy),
    [36],
  );
});

test("it says where in the window and after which press, or that nothing jumps", () => {
  assert.deepEqual(saysOf([]), ["nothing jumps"]);
  const marks = [
    { at: 100, step: "click 1,2" },
    { at: 900, step: "click 3,4" },
  ];
  assert.deepEqual(saysOf([{ ...step(500, 36, 40, [0, 10, 20, 30]), kind: "jump" }], { part: [5, 100, 0, 0], marks }), [
    '0.50s: jumps 36px down at 5,110,20,30 (40 spots), 400ms after "click 1,2"',
  ]);
});
