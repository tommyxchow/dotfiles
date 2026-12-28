import { test } from "node:test";
import assert from "node:assert/strict";
import { find, kids, loadMod, style, text, theme } from "../../test/fake-host.mjs";
import { div } from "../../test/fake-modules/gpui-kit.mjs";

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

const { figuresPx } = await loadMod("../shared/figures.js");
const { FLOAT_WORDS, findSteps } = await loadMod("../shared/float-bar.js");
const { TEXT } = await loadMod("../shared/look.js");

// Check the room a drawn count adds between its neighbours, including when it's last in its row.
function closeFit(words) {
  const says = text(words),
    ink = figuresPx(says, TEXT);
  const held = (node) => Math.max(style(node, "w") ?? 0, style(node, "min_w") ?? 0);
  const extra = Math.max(held(words) - 2 * FLOAT_WORDS, held(kids(words)[0])) - ink;
  assert.ok(extra <= FLOAT_WORDS, `${says}: ${extra}px left over`);
}

test("change counts fit their words at rest and choose the same rows throughout a read", () => {
  const bar = new ChangesBar(),
    stops = Array.from({ length: 28 }, (_, i) => ({ i }));
  for (const width of [576, 1344]) {
    for (const beside of [0, 288, 344]) {
      const widths = new Set();
      for (const [at, seen] of [
        [-1, 0],
        [-1, 1],
        [-1, 19],
        [-1, 28],
        [0, 1],
        [27, 28],
      ]) {
        const { el, wide } = bar.row(
          theme(),
          { stops, at, next: 1, back: -1 },
          {
            room: width - beside,
            read: Date.now(),
            seen: (stop) => stop.i < seen,
            kind: (stop) => (stop.i ? "Small change" : "New"),
            go() {},
            turn() {},
          },
        );
        widths.add(wide);
        closeFit(find(el, "changes-words"));
      }
      assert.equal(widths.size, 1);
    }
  }
});

test("a countdown stays still at ten and nine but doesn't leave hundreds of changes' digits behind", () => {
  const bar = new ChangesBar(),
    stops = Array.from({ length: 224 }, (_, i) => i);
  const drawn = (left) => {
    const { el } = bar.row(
      theme(),
      { stops, at: -1, next: 0, back: -1 },
      {
        room: 576,
        read: Date.now(),
        seen: (i) => i >= left,
        go() {},
        turn() {},
      },
    );
    closeFit(find(el, "changes-words"));
    return style(find(el, "changes-width"), "w");
  };
  assert.equal(drawn(10), drawn(9));
  assert.equal(drawn(9), drawn(1));
});

test("a short search count leaves no room for a longer result", () => {
  for (const count of [0, 1, 10, 4096]) {
    const state = {},
      row = (at) => findSteps(theme(), { typed: true, at, count, state }, div(), div(), div());
    closeFit(find(row(0), "find-count"));
    const width = (at) => style(find(row(at), "find-count"), "min_w");
    const first = width(0);
    row(0).handlers.on_hover(true, { notify() {} });
    assert.equal(width(Math.max(0, count - 1)), first);
    row(0).handlers.on_hover(false, { notify() {} });
    if (count >= 10) assert.ok(width(count - 1) > first);
  }
});
