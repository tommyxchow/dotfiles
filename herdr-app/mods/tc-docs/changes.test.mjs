import { test } from "node:test";
import assert from "node:assert/strict";
import { find, loadMod, style, theme } from "../../test/fake-host.mjs";

const { stopsIn, barAt, ChangesBar } = await loadMod("tc-docs/changes.js");
// "2" and "3" are headings of those levels and "." is a paragraph; a "!" after one says it changed.
const doc = (drawn) => {
  const parts = drawn.match(/[23.]!?/g);
  return [
    parts.map((c, i) => ({ kind: { 2: "h2", 3: "h3" }[c[0]] ?? "text", text: `${c[0]}#${i}` })),
    parts.map((c) => (c[1] ? [] : null)),
  ];
};
const stops = (drawn) => stopsIn(...doc(drawn)).map(({ at, end, lead, name }) => `${lead}>${at}-${end} ${name}`);

test("changes next to each other are one stop, and it lands on the heading right above it", () => {
  assert.deepEqual(stops(".!.!2..!.!.2.!"), ["0>0-1 null", "4>4-5 2#2", "7>8-8 2#7"]);
  assert.deepEqual(stops("2..2."), []);
});

// Four stops, 40 tall, in a view of 300.
const four = [100, 500, 900, 1300].map((top) => ({ top, from: top, bottom: top + 40 }));
const says = (at, y, tall = 300) => {
  const now = barAt(four, at, y, tall);
  return now && [now.at, now.back, now.next];
};

test("the arrows go to the nearest change off the screen, until one is stepped to", () => {
  assert.deepEqual(says(-1, 0), [-1, -1, 1], "the first is in view as it opens, so it's been seen");
  assert.deepEqual(says(-1, 200), [-1, 0, 1]);
  assert.deepEqual(says(-1, 640), [-1, 1, 3], "between two, with one in view");
  assert.deepEqual(says(-1, 1250), [-1, 2, -1]);
  assert.deepEqual(
    [says(0, 0), says(1, 400), says(3, 1200)],
    [
      [0, -1, 1],
      [1, 0, 2],
      [3, 2, -1],
    ],
  );
});

test("once all changes were seen the bar takes no more room than its words, and until then it holds it for its longest", () => {
  const bar = new ChangesBar(),
    now = { stops: four, at: -1, next: 1, back: -1 };
  const room = (seen) => {
    const { el } = bar.row(theme(), now, {
        read: null,
        room: 900,
        go: () => {},
        seen,
        turn: () => {},
      }),
      words = find(el, "changes-words");
    return style(words, "min_w");
  };
  assert.ok(room(() => true) < room(() => false) - 40, `${room(() => true)} and ${room(() => false)}`);
  assert.equal(
    room((stop) => stop === four[0]),
    room(() => false),
  );
});
