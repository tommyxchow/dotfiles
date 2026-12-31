import { test } from "node:test";
import assert from "node:assert/strict";
import { find, icons, kids, loadMod, style, text, theme } from "../../test/fake-host.mjs";
import { div } from "../../test/fake-modules/gpui-kit.mjs";

const { stopsIn, barAt, placed, ChangesBar } = await loadMod("tc-docs/changes.js");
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

// The summary's blocks 1 to 3 are drawn in the header, with block 2 under the other two, and block 4 is the first below it.
test("a change from the summary on has a place wherever its end is drawn, and none without a height throws", () => {
  const card = (i) => ({ 1: { top: 100, tall: 20 }, 2: { top: 140, tall: 20 }, 3: { top: 120, tall: 20 } })[i] ?? null,
    tops = [0, 300, 300, 300, 300, 300, 400],
    at = (at, end) => placed([{ at, end, lead: at }], tops, card).map(({ top, bottom }) => [top, bottom]);
  assert.deepEqual(at(1, 4), [[100, 400]], "out of the summary");
  assert.deepEqual(at(2, 3), [[120, 160]], "its end drawn over its start");
  assert.deepEqual(at(1, 9), [[100, 120]], "an end the page doesn't have yet");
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
  const inside = kids(words)[0],
    extra = Math.max(held(words) - 2 * FLOAT_WORDS, held(inside) - 2 * (style(inside, "px") ?? 0)) - ink;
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

test("the switch says how many changed, and at a pane's narrowest a highlighter with the number", () => {
  const bar = new ChangesBar(),
    drawn = (n, room, shows) => {
      const { el, wide } = bar.row(
        theme(),
        { stops: Array.from({ length: n }, (_, i) => i), at: -1, next: 0, back: -1 },
        { room, shows, read: null, go() {}, turn() {} },
      );
      assert.ok(wide <= room, `${wide} in ${room}`);
      return [text(find(el, "highlights")), icons(find(el, "highlights")), Boolean(find(el, "changes-next")), wide];
    };
  assert.deepEqual(drawn(16, 500, false).slice(0, 3), ["16 changes", [], false]);
  assert.deepEqual(drawn(1, 500, true).slice(0, 3), ["1 change", [], true]);
  assert.deepEqual(drawn(16, 160, true).slice(0, 3), ["16 changes", [], true], "the words go last");
  assert.deepEqual(drawn(16, 120, true).slice(0, 3), ["16", ["highlighter.svg"], true]);
  assert.deepEqual(drawn(16, 70, true).slice(0, 3), ["16", ["highlighter.svg"], false]);
  assert.deepEqual(drawn(1234, 30, true), ["", ["highlighter.svg"], false, 28]);
  for (const room of [500, 200, 120, 70, 30])
    assert.equal(drawn(16, room, true)[3], drawn(16, room, false)[3], "as wide either way, so no row moves");
});

test("the bar says how many are left from the moment they show, so it never grows by itself", () => {
  const bar = new ChangesBar(),
    says = (seen) =>
      text(
        find(
          bar.row(
            theme(),
            { stops: [0, 1, 2, 3], at: -1, next: 0, back: -1 },
            { room: 500, read: null, seen: (i) => i < seen, go() {}, turn() {} },
          ).el,
          "changes-words",
        ),
      );
  assert.deepEqual([0, 1, 4].map(says), ["4 not seen yet", "3 not seen yet", "All 4 seen"]);
});

test("what the bar has no room to say of the changes is on the switch's hover", () => {
  const bar = new ChangesBar(),
    stops = Array.from({ length: 16 }, (_, i) => i),
    label = (room, at, seen) =>
      style(
        find(
          bar.row(
            theme(),
            { stops, at, next: 0, back: -1 },
            { room, read: null, seen: (i) => i < seen, go() {}, turn() {} },
          ).el,
          "highlights",
        ),
        "accessibility_label",
      );
  assert.equal(label(500, -1, 8), "Hide 16 changes since you read it", "the bar says it itself");
  assert.equal(label(227, -1, 8), "Hide 16 changes since you read it. 8 not seen yet.");
  assert.equal(label(227, -1, 16), "Hide 16 changes since you read it. All 16 seen.");
  assert.equal(label(120, 2, 8), "Hide 16 changes since you read it. 3 of 16.");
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
