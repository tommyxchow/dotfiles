import { test } from "node:test";
import assert from "node:assert/strict";
import { animalEdges, offLines, rowsIn } from "./lines.mjs";

const edges = await animalEdges();

const WIDE = 1000,
  HIGH = 400,
  SIDE = 480;
// A window with its sidebar and a page, drawn as plain boxes: { x, y, w, h, shade }.
function photo(boxes) {
  const data = Buffer.alloc(WIDE * HIGH * 4, 20);
  for (const { x, y, w, h, shade = 220 } of boxes)
    for (let row = y; row < y + h; row++) data.fill(shade, (row * WIDE + x) * 4, (row * WIDE + x + w) * 4);
  return { width: WIDE, height: HIGH, data };
}
// What stands on the lines, by name, so a test can move one.
const right = {
  "Home's button": { x: 13, y: 13, w: 80, h: 28, shade: 60 },
  "Home's icon": { x: 24, y: 21, w: 12, h: 12 },
  "Home's name": { x: 44, y: 22, w: 30, h: 10 },
  "the button that folds the sidebar": { x: 444, y: 21, w: 12, h: 12 },
  "the Inbox's icon": { x: 24, y: 56, w: 12, h: 12 },
  "the Inbox's name": { x: 45, y: 57, w: 30, h: 10 },
  "the Inbox's button": { x: 360, y: 52, w: 96, h: 22, shade: 40 },
  "the sidebar's row at y 100": { x: 24, y: 100, w: 14, h: 14 },
  "the sidebar's row at y 122": { x: 46, y: 122, w: 90, h: 10 },
  "the end of the sidebar's row at y 140": { x: 445, y: 140, w: 10, h: 10 },
  "the open tab's button": { x: 485, y: 13, w: 90, h: 28, shade: 60 },
  "the first tab": { x: 496, y: 21, w: 12, h: 12 },
  "the end of the tabs": { x: 940, y: 22, w: 36, h: 10 },
  "the bar at y 50": { x: 496, y: 56, w: 12, h: 12 },
  "the end of the bar at y 50": { x: 964, y: 56, w: 12, h: 12 },
};
const read = (moved = {}, side = SIDE) =>
  offLines(photo(Object.values({ ...right, ...moved })), { side, strips: [46], edges });

test("a window whose icons and words are on their lines has nothing off them", () => assert.deepEqual(read(), []));

test("any of them that's moved by three pixels, either way, is said by its name", () => {
  for (const [name, at] of Object.entries(right)) {
    // The buttons reach past their lines on purpose.
    if (/^(Home's|the open tab's) button$/.test(name)) continue;
    for (const by of name === "the end of the sidebar's row at y 140" ? [3] : [-3, 3]) {
      const off = read({ [name]: { ...at, x: at.x + by } });
      assert.ok(
        off.some((one) => one.startsWith(name)),
        `${name} by ${by}: ${off.join("; ") || "nothing said"}`,
      );
    }
  }
});

test("one that isn't drawn at all is a fault too, or a check that looks at the wrong place would pass", () => {
  for (const name of ["Home's icon", "the Inbox's name", "the first tab", "the bar at y 50"]) {
    const { [name]: _gone, ...rest } = right;
    const off = offLines(photo(Object.values(rest)), { side: SIDE, strips: [46] });
    assert.ok(
      off.some((one) => one.startsWith(name)),
      name,
    );
  }
});

test("the rim around a pinned tab's animal may be a pixel past the line on light, and nothing else may", () => {
  const first = (x, look) =>
    offLines(photo(Object.values({ ...right, "the first tab": { ...right["the first tab"], x } })), {
      side: SIDE,
      strips: [46],
      ...look,
    }).filter((one) => one.startsWith("the first tab"));
  assert.deepEqual(first(495, { light: true, animal: true }), []);
  for (const look of [{ light: true }, { animal: true }]) assert.equal(first(495, look).length, 1);
  assert.equal(first(494, { light: true, animal: true }).length, 1);
});

test("in the folded sidebar each of the first icons is in the middle", () => {
  const strip = (x) =>
    offLines(
      photo([
        { x, y: 20, w: 12, h: 12 },
        { x: 18, y: 60, w: 12, h: 12 },
        { x: 64, y: 21, w: 12, h: 12 },
      ]),
      { side: 48 },
    );
  assert.deepEqual(strip(18), []);
  assert.deepEqual(strip(14).length, 1);
});

test("a terminal's words start on the page's line, however little of a letter is there", () => {
  const terminal = (x) =>
    offLines(photo(Object.values({ ...right, words: { x, y: 110, w: 60, h: 10 } })), {
      side: SIDE,
      strips: [46],
      terminals: [96],
    });
  assert.deepEqual([terminal(496), terminal(498)], [[], []]);
  for (const x of [487, 495, 501]) assert.equal(terminal(x).length, 1, `at ${x}`);
});

test("a row of what's drawn is told from the one under it by a line with nothing in it", () => {
  const rows = rowsIn(photo([right["Home's icon"], right["the Inbox's name"]]), [2, 100], [0, 100]);
  assert.deepEqual(rows, [
    { y: [21, 32], x: [24, 35] },
    { y: [57, 66], x: [45, 74] },
  ]);
});

test("what the end of the looked-at part cuts through isn't judged by its upper half", () => {
  // An animal whose head is right of its feet: the lists end at 70% of the height, which is 280 here.
  const animal = (y) => ({ head: { x: 31, y, w: 5, h: 8 }, body: { x: 24, y: y + 8, w: 12, h: 6 } });
  assert.deepEqual(read(animal(272)), []);
  assert.deepEqual(read(animal(200)), [], "and whole it's on its line");
  assert.equal(read({ head: animal(200).head }).length, 1, "while a head with no feet is off it");
});

test("every animal stands on its line in every pose, and a wide one that's moved by three pixels is off it", () => {
  const at = ({ first, last }, by = 0) => ({
    "the sidebar's row at y 100": { x: 24 + first + by, y: 100, w: last - first + 1, h: 14 },
  });
  for (const one of edges) assert.deepEqual(read(at(one)), [], `${one.animal} ${one.as}`);
  // A narrow one that's moved can end up just where another stands, so it's the wide ones that prove it.
  const past = edges.filter(({ first, last }) => first < 0 && last - first >= 16);
  assert.ok(past.length > 20);
  for (const one of past) assert.equal(read(at(one, -3)).length, 1, `${one.animal} ${one.as}, moved`);
});

test("a sleeping animal's z and a waiting one's dots belong to the row below", () => {
  const marks = {
    dots: { x: 29, y: 97, w: 10, h: 2 },
    z: { x: 36, y: 185, w: 4, h: 4 },
    asleep: { x: 22, y: 193, w: 18, h: 10 },
    name: { x: 45, y: 193, w: 36, h: 10 },
  };
  assert.deepEqual(read(marks), []);
  // The z can reach farther right than the body, which is lower than the words beside it.
  const curled = { x: 22, y: 195, w: 16, h: 8 };
  assert.deepEqual(read({ ...marks, asleep: curled }), []);
  const moved = read({ ...marks, asleep: { ...marks.asleep, x: 21 } });
  assert.equal(moved.length, 1);
  assert.match(moved[0], /at 21,/);
  assert.equal(read({ z: marks.z }).length, 1, "a stray mark still counts");
  // The spray over one at work is two drops, one above the other.
  const spray = { z: { x: 36, y: 185, w: 5, h: 1 }, drop: { x: 40, y: 187, w: 1, h: 1 } },
    wet = { ...marks, ...spray, asleep: { x: 22, y: 191, w: 19, h: 11 } };
  assert.deepEqual(read(wet), []);
  assert.equal(
    read({ ...wet, asleep: { ...wet.asleep, x: 19 } }).length,
    1,
    "one under a spray still has its own line",
  );
  assert.equal(read(spray).length, 2, "a stray spray still counts");
  assert.equal(read({ icon: { x: 22, y: 198, w: 12, h: 14 } }).length, 1, "a lone icon still has its own line");
});
