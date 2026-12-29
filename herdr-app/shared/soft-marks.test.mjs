import { test } from "node:test";
import assert from "node:assert/strict";
import { find, host, kids, loadMod, style, text, theme } from "../test/fake-host.mjs";

const { runsOf } = await loadMod("../shared/word-boxes.js"),
  { codeMarks, codeStrikes, softMark, softMarks, softly, wetOver } = await loadMod("../shared/soft-marks.js"),
  { dress, lookOf } = await loadMod("../shared/look.js"),
  { Motion } = await import("./motion.js");
const t = dress(theme()),
  { fresh, small, now } = lookOf(t).marks,
  style16 = { room: 500, size: 16, line: 1.6, font: (el) => el };

test("until it's known where the words are, and with no page to find it on, Herdr's own mark stands there", () => {
  const marks = [
    [4, 8, fresh.fill, fresh],
    [9, 9, fresh.fill, fresh],
    [0, 3, "#123456"],
  ];
  const { square, behind, boxes } = softMarks(t, "a", "The last day.", marks, style16);
  assert.deepEqual(
    [square.map(([from, to]) => [from, to]), behind, boxes],
    [
      [
        [0, 3],
        [4, 8],
      ],
      [],
      null,
    ],
  );
});

test("a mark follows its words before the new font is saved", async () => {
  const { setReadingFont } = await loadMod("../shared/reading-font.js");
  host.reset({});
  const own = { ...t, motion: new Motion() },
    draw = () => softMarks(own, "a", "The last day.", [[4, 8, fresh.fill, fresh]], style16);
  draw();
  const [[key]] = own.motion.marks.wants;
  own.motion.marks.keep(key, [{ ref: { i: 0 }, x: 40, y: 0, width: 60, height: 26, first: true, last: true }]);
  assert.equal(draw().boxes.length, 1);
  setReadingFont({ font: "libron", serif: "roboto" });
  assert.equal(draw().boxes, null);
  host.reset({});
});

// What a page that found the places gives, for one mark.
async function found(source, from, to, box) {
  const own = { ...t, motion: new Motion() };
  softMarks(own, "a", source, [[from, to, fresh.fill, fresh]], style16);
  const [[key]] = [...own.motion.marks.wants];
  own.motion.marks.keep(key, [{ ref: { i: 0 }, x: 40, y: 0, width: 60, height: 26, first: true, last: true, ...box }]);
  return softMarks(own, "a", source, [[from, to, fresh.fill, fresh]], style16);
}
const across = ({ behind: [mark] }) => [style(mark, "left"), style(mark, "w")];
test("the two halves of a wrapped line of removed code fade together", () => {
  const motion = new Motion(),
    cx = { notify() {}, timer: { after: (_, run) => run(cx) } },
    spots = [0, 0, 1].map((line, row) => ({ row, from: 0, to: 10, look: { line } })),
    draw = () => codeStrikes(Object.assign(Object.create(t), { motion }), "code", spots, 8, t.background),
    lines = () => draw().map((el, i) => style(find(el, `code-strike-${i}`), "opacity"));
  find(draw()[1], "code-hit-1").handlers.on_hover(true, cx);
  assert.deepEqual(lines(), [0, 0, 1]);
  find(draw()[1], "code-hit-1").handlers.on_hover(false, cx);
  assert.deepEqual(lines(), [1, 1, 1]);
});
test("a mark goes past its words into a space, and never over a comma or the rest of a word", async () => {
  assert.deepEqual(across(await found("The last day.", 4, 8)), [38, 64]);
  assert.deepEqual(across(await found("The last, day.", 4, 8)), [38, 62], "a comma after it");
  assert.deepEqual(across(await found("Until today.", 8, 11)), [40, 60], "part of a word");
  const { square, boxes } = await found("The last day.", 4, 8);
  assert.deepEqual([square, boxes.length], [[], 1], "and Herdr draws none of its own then");
});

test("where the words can't be laid out Herdr's mark stays, and what stood there is beside the top", async () => {
  const own = { ...t, motion: new Motion() },
    source = "- One.\n\n  More of it.\n- Two is here.",
    marks = [
      [10, 14, fresh.fill, { ...fresh, was: "Less" }],
      [24, 27, fresh.fill, { ...fresh, was: "Three" }],
    ],
    draw = () => softMarks(own, "a", source, marks, style16);
  assert.equal(draw().beside, null, "not before that's known");
  const [[key]] = [...own.motion.marks.wants],
    says = ({ square, beside }) => [square.length, beside.map(({ y, look }) => [y, look.was])];
  own.motion.marks.keep(key, [{ ref: { i: 1 }, x: 20, y: 52, width: 30, height: 26, first: true, last: true }]);
  assert.deepEqual(says(draw()), [
    1,
    [
      [0, "Less"],
      [52, "Three"],
    ],
  ]);
  const [wet] = softMarks(
    own,
    "a",
    source,
    [[...marks[0].slice(0, 3), { ...marks[0][3], wet: true }], marks[1]],
    style16,
  ).square;
  assert.equal(wet[2], fresh.strong, "as bright as the others while it's to be read");
  own.motion.marks.known.set(key, null);
  assert.deepEqual(says(draw()), [
    2,
    [
      [0, "Less"],
      [0, "Three"],
    ],
  ]);
});

test("identical words in a detail and a heading get measured and cached in their own weights", () => {
  const own = { ...t, motion: new Motion() },
    draw = (weight) => softMarks(own, "a", "Next day", [[0, 4, fresh.fill, fresh]], { ...style16, weight });
  draw("detail");
  draw("section");
  const { marks } = own.motion;
  assert.equal(marks.wants.size, 2);
  const asks = [...marks.wants.values()].map((style) => ({ id: style.weight, words: style.source, style }));
  const [detail, heading] = kids(marks.laid(own, { asks }));
  assert.equal(style(detail, "font_normal"), true);
  assert.equal(style(heading, "font_semibold"), true);
  for (const [key, ask] of marks.wants) {
    marks.keep(key, [{ ref: { i: 0 }, x: 0, y: 0, width: ask.weight === "section" ? 36 : 32, height: 26 }]);
  }
  assert.equal(draw("section").boxes[0].width, 36);
  assert.equal(draw("detail").boxes[0].width, 32);
});

test("words taken out after a bold word at the end are found there", () => {
  const own = { ...t, motion: new Motion() },
    source = "It is **done**";
  softMarks(own, "a", source, [[14, 14, fresh.fill, fresh]], style16);
  const [[, { pick }]] = [...own.motion.marks.wants];
  assert.deepEqual(pick(runsOf(source), "", source), [{ i: 0, from: 10, to: 10 }]);
});

test("a page with very many marks keeps the places of all it draws, and lets go of the ones it left", () => {
  const own = { ...t, motion: new Motion() },
    draw = (name, count) => {
      for (let i = 0; i < count; i++) softMarks(own, "a", `${name} ${i}`, [[0, 1, fresh.fill, fresh]], style16);
      const { marks } = own.motion;
      marks.layer(own, null);
      for (const [key] of marks.wants) marks.keep(key, []);
      marks.wants.clear();
      return marks.known.size;
    };
  draw("One", 700);
  assert.equal(draw("One", 700), 700);
  assert.equal(own.motion.marks.wants.size, 0);
  for (const n of [1, 2, 3, 4]) draw(`Page ${n}`, 200);
  assert.ok(own.motion.marks.known.size <= 700);
  assert.ok(![...own.motion.marks.known.keys()].some((key) => key.endsWith("|One 0")));
});

test("a mark on two lines has a tooltip of its own on each", () => {
  const own = { ...t, motion: new Motion() },
    asks = [],
    draw = () =>
      softMarks(own, "a", "The last day.", [[4, 8, fresh.fill, fresh]], style16, (_look, n) => (asks.push(n), null));
  draw();
  const [[key]] = [...own.motion.marks.wants],
    line = { ref: { i: 0 }, x: 0, width: 60, height: 26 };
  own.motion.marks.keep(key, [
    { ...line, y: 0, first: true, last: false },
    { ...line, y: 26, first: false, last: true },
  ]);
  draw();
  assert.deepEqual(asks, [0, 1]);
});

// A page of so many marked paragraphs. One that `moves` is drawn again after each few that are laid out.
async function pageOf(count, moves) {
  const own = { ...t, motion: new Motion() },
    laidOut = new Map(),
    shown = [];
  const draw = () => {
    const boxes = Array.from(
      { length: count },
      (_, i) => softMarks(own, `a${i}`, `Parcel ${i} leaves today.`, [[0, 6, fresh.fill, fresh]], style16).boxes,
    );
    shown.push(boxes.filter(Boolean).length);
  };
  draw();
  const { marks } = own.motion,
    { lay } = marks;
  marks.lay = function (ask, list) {
    laidOut.set(ask.source, (laidOut.get(ask.source) ?? 0) + 1);
    return lay.call(this, ask, list);
  };
  marks.pass = async () => {
    const jobs = marks.queue.splice(0, 5);
    for (const { done, list } of jobs) done(list.map(() => ({ width: 30, height: 25.6 })));
    await new Promise((next) => setImmediate(next));
    if (moves) draw();
    return jobs.length > 0;
  };
  let work;
  const cx = { spawn: (run) => (work = run(cx)), sleep: async () => {}, new: () => ({}), notify: draw };
  marks.layer(own, cx);
  await work;
  return { shown, times: [...new Set(laidOut.values())], left: marks.wants.size };
}
test("each paragraph's words are looked for once, and the first ones show before the last are found", async () => {
  const still = await pageOf(1, false),
    { shown, times, left } = await pageOf(40, true);
  assert.deepEqual([shown.at(-1), left], [40, 0]);
  assert.deepEqual(times, still.times, "no more often for a page that moves meanwhile");
  assert.ok(
    shown.findIndex(Boolean) < shown.length / 3,
    `the first after ${shown.findIndex(Boolean)} of ${shown.length} draws`,
  );
});

test("words that were only taken out leave a thin line where they stood", () => {
  const line = softMark(t, "a", { look: fresh, x: 40, y: 0, width: 0, height: 26 }, 16);
  assert.deepEqual([style(line, "w"), style(line, "bg")], [2, fresh.line]);
});

test("the strong mark over the quiet one fades by opacity alone, and a small change has none", () => {
  const [wet] = wetOver("a", { ...fresh, wet: true }),
    [dry] = wetOver("a", { ...fresh, wet: false });
  assert.deepEqual([style(wet, "opacity"), style(dry, "opacity"), wet.elementId === dry.elementId], [1, 0, true]);
  assert.equal(style(dry, "transition")[0], "opacity");
  assert.deepEqual(wetOver("a", { ...small, wet: true }), []);
});

test("the match you're on has an edge, so it isn't told by its color alone", () => {
  const mark = softMark(t, "a", { look: { ...now, found: true }, x: 0, y: 0, width: 30, height: 26 }, 16);
  assert.equal(style(mark, "border_color"), now.edge);
});

test("a mark in code stands under as many lines as are over it", () => {
  const [mark] = codeMarks(t, "a", [{ row: 2, from: 3, to: 7, look: fresh }], 8);
  assert.deepEqual([style(mark, "left"), style(mark, "w")], [22, 36]);
  assert.ok(text(mark).startsWith("0\n0"));
});

test("a paragraph with no marks is only itself", () => {
  let drawn = 0;
  softly(t, "a", "Plain.", [], style16, (left) => (drawn++, assert.deepEqual(left, []), "it"));
  assert.equal(drawn, 1);
});
