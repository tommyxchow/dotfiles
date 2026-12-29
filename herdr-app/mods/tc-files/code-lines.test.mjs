// Where the reading view in Files breaks a line, what's under a spot, and how your place is kept as you start and stop typing.
// node --test herdr-app/mods/tc-files/code-lines.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, host, style } from "../../test/fake-host.mjs";
const find = (el, is) => findAll(el, is)[0];

const { CodeLines, Layout, wrapsOf } = await import("./code-lines.js"),
  { CodePlace, follow } = await import("./code-place.js"),
  { CodeView, TOP, codePitch } = await import("./code-view.js");

const START = { line: 0, at: 0 };
const read = (text, { path = "a.js", columns = 0, tab = 2 } = {}) => {
  const code = new CodeLines(text, path, tab);
  while (!code.reads());
  code.wrap(columns);
  return code;
};
const rowsOf = (text, columns) => {
  const cuts = [0, ...wrapsOf(text, columns), text.length];
  return cuts.slice(1).map((to, i) => text.slice(cuts[i], to));
};

test("a line breaks between words, as Herdr's code box does, and later rows have less room by the line's own indent", () => {
  assert.deepEqual(rowsOf("one two three", 13), ["one two three"]);
  assert.deepEqual(rowsOf("one two three", 12), ["one two ", "three"]);
  // A blank can't hang over the edge there.
  assert.deepEqual(rowsOf("one two three", 7), ["one ", "two ", "three"]);
  assert.deepEqual(rowsOf("    call(first, second, third)", 16), ["    call(first, ", "second, ", "third)"]);
  assert.deepEqual(rowsOf("abcdefghij", 4), ["abcd", "efgh", "ij"], "a word with no break in it is cut");
  assert.equal(
    rowsOf("        abcdefgh", 6).join(""),
    "        abcdefgh",
    "an indent wider than the view loses nothing",
  );
});

test("every letter of a file is found again where it's drawn, with tabs, emoji and wrapped lines", () => {
  const text =
      "a\n\tif (x) {\n\t\treturn one, two, three, four;\n日本 a 🎉 b\n    indented and long enough to wrap twice over\n",
    code = read(text, { columns: 18, tab: 4 });
  for (let offset = 0; offset <= text.length; offset++) {
    if (/[\udc00-\udfff]/.test(text[offset] ?? "")) continue; // Between the two halves of the emoji.
    const at = code.placeIn(offset);
    assert.equal(code.offsetOf(at), offset);
    const { row, across } = code.placeOf(at.line, code.drawnAt(at.line, at.at)),
      back = code.letterAt(row, across);
    assert.deepEqual({ line: back.line, at: code.rawAt(back.line, back.at) }, at, `letter ${offset}`);
  }
});

test("a color has room for its square, and Herdr's box, which has none, is still known row by row", () => {
  const text = "  --ink: #0f62fe;\n\tpaper: #fff; edge: #1a2b3c\nlast",
    code = read(text, { path: "a.css", columns: 17, tab: 4 }),
    plain = code.plain();
  assert.equal(code.line(0), "  --ink:   #0f62fe;");
  assert.equal(plain.line(0), "  --ink: #0f62fe;");
  assert.deepEqual([code.rowOf(1), plain.rowOf(1)], [2, 1]);
  assert.deepEqual(
    code.squares(0, code.rows).map((one) => one.color),
    ["#0f62feff", "#ffffffff", "#1a2b3cff"],
  );
  for (const { row, across } of code.squares(0, code.rows)) {
    const { line, at } = code.letterAt(row, across + 2);
    assert.equal(code.raw(line)[code.rawAt(line, at)], "#", "a square is on its color's row, right before it");
  }
  for (const lines of [code, plain])
    for (let offset = 0; offset <= text.length; offset++) {
      const { line, at } = lines.placeIn(offset),
        { row, across } = lines.placeOf(line, lines.drawnAt(line, at)),
        back = lines.letterAt(row, across);
      assert.equal(lines.offsetOf({ line: back.line, at: lines.rawAt(back.line, back.at) }), offset);
    }
});

test("copied words are the file's own, tabs and all, without Windows line endings", () => {
  const code = read("one\r\n\ttwo\r\nthree\r\n");
  assert.equal(code.words({ line: 2, at: 2 }, { line: 0, at: 1 }), "ne\n\ttwo\nth");
  assert.equal(code.words({ line: 0, at: 0 }, code.end()), "one\n\ttwo\nthree\n");
});

test("a string over many lines keeps its color, and what only looks like one doesn't start it", () => {
  const kinds = (text, path) => {
    const code = read(text, { path });
    return code.lines.map((_line, i) =>
      [
        ...new Set(
          code
            .tokensOf(i)
            .filter((one) => one.text.trim())
            .map((one) => one.kind),
        ),
      ].join(),
    );
  };
  assert.deepEqual(kinds("x = `a\nif ${b}\nc`\nif", "a.js"), ["plain,string", "string", "string", "keyword"]);
  assert.deepEqual(kinds("x = `${a ? `b` : `c`}`\nif", "a.ts"), ["plain,string", "keyword"]);
  assert.deepEqual(
    kinds("/[`/*]/.test(y)\nif\nz = 4 / 2 // `\nif", "a.js").filter((_k, i) => i % 2),
    ["keyword", "keyword"],
  );
  assert.deepEqual(kinds('"""doc\nif\n"""\nif', "a.py"), ["string", "string", "string", "keyword"]);
  assert.deepEqual(kinds("x := `\\`\nif", "a.go").at(-1), "keyword");
  assert.deepEqual(kinds("/* `\nif */\nif", "a.js"), ["comment", "comment", "keyword"]);
});

test("the pieces the list is drawn in cover all of it once, with a small one at the very place to scroll to", () => {
  const code = read("x\n".repeat(500)),
    layout = new Layout(code, 21, {
      under: [
        { line: 10, height: 60 },
        { line: 300, height: 33 },
      ],
      top: 6,
      foot: 200,
    });
  assert.equal(layout.total, 6 + 501 * 21 + 93 + 200);
  for (const middle of [null, 0, 1, 7, 341, 342, 343, 5000, layout.total - 1, layout.total + 50]) {
    const { sizes, starts, target } = layout.pieces(middle);
    assert.equal(
      sizes.reduce((a, b) => a + b, 0),
      layout.total,
    );
    assert.ok(sizes.every((size) => size > 0));
    if (middle > 1 && middle < layout.total)
      assert.ok(Math.abs(starts[target] + sizes[target] / 2 - middle) <= 1, `${middle}`);
  }
});

test("a row is found at its height, and so is what stands under a line", () => {
  const layout = new Layout(read("a\nb\nc\nd"), 20, { under: [{ line: 1, height: 50 }], top: 6 });
  assert.deepEqual(
    [0, 1, 2, 3].map((row) => layout.topOf(row)),
    [6, 26, 96, 116],
  );
  assert.deepEqual([layout.at(45).row, layout.at(45).under], [1, null]);
  assert.deepEqual([layout.at(46).row, layout.at(46).under.line, layout.at(95).down], [1, 1, 49]);
  assert.deepEqual([layout.at(96).row, layout.at(500).row, layout.at(500).past], [2, 3, true]);
});

// ---- where Herdr's code box has scrolled to

const lines = read(Array.from({ length: 200 }, (_, i) => `line ${i}`).join("\n")),
  at = (line) => lines.offsetOf({ line, at: 0 }),
  size = { height: 600, pitch: 20 },
  gone = (ops, y = 1005, more = {}) => follow({ y, ...more }, ops, lines, size);

test("the scroll bar below unwrapped code reaches the last character and disappears on wrap", async () => {
  const view = new CodeView("word ".repeat(200), "sample.txt", { width: 420, wraps: false }),
    cx = { notify() {}, stop_propagation() {}, sleep: async () => {} };
  await view.ready(cx);
  const [bar] = view.sideBar({ dim: "#666666" });
  assert.ok(find(bar, (n) => n.elementId === "code-sideways-over"));
  bar.handlers.on_mouse_down({ position: { x: 12 } }, cx);
  view.drag({ position: { x: 1000 }, pressed_button: "left" }, cx);
  assert.equal(view.left, view.furthest());
  view.set_soft_wrap(true);
  assert.deepEqual(view.sideBar({}), []);
});

test("your place is followed through the wheel and stops at both ends", () => {
  assert.equal(gone([{ at: at(60) }]), 1005, "nothing moved");
  const turns = (...by) => by.map((by) => ({ at: at(60), by }));
  assert.equal(gone(turns(63, -21)), 1047);
  assert.equal(gone(turns(-5000)), 0);
  assert.equal(gone(turns(90_000)), 200 * 20 - 600 + 300);
});

test("a caret that leaves the view brings it along with three rows to spare, and a press moves nothing", () => {
  assert.equal(gone([{ at: at(79) }]), 1005, "still in view");
  assert.equal(gone([{ at: at(90) }]), 90 * 20 + 60 - 600);
  assert.equal(gone([{ at: at(20) }]), 20 * 20 - 60);
  assert.equal(gone([{ at: at(90) }], 1005, { fresh: true }), 91 * 20 - 600, "none to spare for the first one");
  assert.equal(gone([{ at: at(52), y: TOP + 52 * 20 - 1005 + 3 }]), 1005);
  assert.equal(gone([{ at: at(53), y: TOP + 52 * 20 - 1005 + 3 }]), 1025, "a press says where the box really was");
});

test("a mouse's wheel counts in the code box's own lines, and a trackpad's in pixels", () => {
  const place = new CodePlace({ selected_range: () => ({ start: 0, end: 0 }) });
  place.wheel({ delta: { y: -63 }, delta_lines: { y: -3 } });
  place.wheel({ delta: { y: -10 } });
  assert.deepEqual(place.ops, [{ at: 0, by: 3 * codePitch() + 10 }]);
});

test("a minified stylesheet's line is gone through once, not once for each of its colors, and each letter keeps its place", () => {
  let css = "\ta{b:c}";
  for (let i = 0; css.length < 20_000; i++) css += `.c${i}{color:#${(i * 7919).toString(16).padStart(6, "0")};top:0}`;
  const code = read(css, { path: "a.css", columns: 100 });
  let gone = 0;
  const { indexOf } = String.prototype;
  String.prototype.indexOf = function (...args) {
    const at = indexOf.apply(this, args);
    if (args[0] === "\t") gone += (at < 0 ? this.length : at) - (args[1] ?? 0);
    return at;
  };
  try {
    code.made.clear();
    code.placed.clear();
    code.squares(0, code.rows);
    for (let at = 0; at < css.length; at += 7) code.rawAt(0, code.drawnAt(0, at));
  } finally {
    String.prototype.indexOf = indexOf;
  }
  const all = code.squares(0, code.rows);
  assert.ok(all.length > 100);
  assert.ok(gone < 3 * css.length, `${gone} letters gone through`);
  for (let row = 0; row < code.rows - 1; row++) {
    const { from, to } = code.part(0, row);
    assert.ok(to - from <= 100, `row ${row} is ${to - from} letters, which is past the edge`);
  }
  for (const { row, across, color } of all.slice(0, 20)) {
    const { line, at } = code.letterAt(row, across + 2);
    assert.equal(code.raw(line).slice(code.rawAt(line, at)).slice(0, 7), color.slice(0, 7));
  }
  for (const at of [0, 1, 5, 40, 3000, 19_000]) assert.equal(code.rawAt(0, code.drawnAt(0, at)), at);
});

test("only what a search found in the rows to draw is drawn, however long their line is", () => {
  const code = read("e = f(e); ".repeat(2000), { columns: 100 }),
    view = Object.create(CodeView.prototype);
  Object.assign(view, { code, letter: 8, left: 0, width: 800, wraps: true, anchor: START, caret: START });
  const hits = [...code.raw(0).matchAll(/e/g)].map(({ index }) => ({ line: 0, from: index, to: index + 1 }));
  view.marks = { hits, at: -1 };
  let looked = 0;
  const { band } = view;
  view.band = function (...args) {
    looked++;
    return band.apply(this, args);
  };
  const drawn = view.foundNow(
    { t: { background: "#000000", foreground: "#ffffff", match: "#fff000" }, pitch: 18 },
    32,
    48,
    0,
  );
  assert.equal(drawn.length, 16 * 20);
  assert.equal(looked, drawn.length);
});

test("a very long line is looked along for tabs once, as it's read, and not for each spot on it", () => {
  const code = read("e = f(e); ".repeat(5000), { columns: 100 }),
    { includes, indexOf } = String.prototype;
  let looks = 0;
  for (const [name, own] of Object.entries({ includes, indexOf }))
    String.prototype[name] = function (...args) {
      if (args[0] === "\t") looks++;
      return own.apply(this, args);
    };
  try {
    for (let at = 0; at < 500; at++) code.placeOf(0, code.drawnAt(0, at));
  } finally {
    Object.assign(String.prototype, { includes, indexOf });
  }
  assert.equal(looks, 0);
});

test("a letter's place is told by its own line's fonts, and a long line with another font is gone through once", () => {
  // As wide in all as it has letters, though none of them is where a line of one font has it.
  const mixed = read("\u6ce8\u610f\u4e8b\u9805\u3042\u26a0\ufe0f\u26a0\ufe0f\u26a0\ufe0f total");
  assert.equal(mixed.placeOf(0, 5).across, 8);
  const code = read(`${"a+b;".repeat(100)}\u6f22${"a+b;".repeat(4000)}`);
  let gone = 0;
  const each = String.prototype[Symbol.iterator];
  String.prototype[Symbol.iterator] = function () {
    gone += this.length;
    return each.call(this);
  };
  try {
    for (let at = 0; at < 16_000; at += 5) code.placeOf(0, at);
  } finally {
    String.prototype[Symbol.iterator] = each;
  }
  assert.ok(gone < 2 * code.line(0).length, `${gone} letters gone through`);
  assert.ok(Math.abs(code.placeOf(0, 1000).across - 1000.6) < 0.001);
});

// ---- the shapes behind the words

const colors = {
  background: "#000000",
  foreground: "#ffffff",
  match: "#fff000",
  selection: "#444444",
  hover: "#222222",
};
const viewOf = (source, more = {}, columns = 100) =>
  Object.assign(Object.create(CodeView.prototype), {
    code: read(source, { columns }),
    letter: 10,
    left: 0,
    width: 800,
    wraps: true,
    anchor: START,
    caret: START,
    lit: null,
    ...more,
  });
const look = { t: colors, pitch: 20 };
const corners = (el) =>
  ["tl", "tr", "bl", "br"].filter((at) => (style(el, `rounded_${at}`) ?? style(el, `rounded_${at[0]}`) ?? 0) > 0);

test("what's picked is one shape: a corner is round only where it stands free", () => {
  const view = viewOf("const from = 5;\nabcdefghijkl\nreturn from;", {
    anchor: { line: 0, at: 6 },
    caret: { line: 2, at: 6 },
  });
  const drawn = view.picked(look, 0, 3, 0);
  assert.deepEqual(drawn.map(corners), [
    ["tl", "tr", "br"], // Starts further in than the line under it, which goes on from there.
    ["tl", "br"],
    ["bl", "br"],
  ]);
  assert.deepEqual(
    view.picked(look, 1, 3, 0).map(corners),
    drawn.slice(1).map(corners),
    "and the same where the rows are drawn in two pieces",
  );
});

test("the line you're taken to is lit across the view as one shape, and one you pick yourself hugs its words", () => {
  const view = viewOf("one two three four five six seven\nshort", {}, 16);
  view.sees = () => true;
  view.set_selected_range({ start: 0, end: 33 });
  const rows = view.code.rowOf(1);
  assert.ok(rows > 1);
  const [lit, ...more] = view.litUp(look, 0, rows + 1, 0);
  assert.equal(more.length, 0);
  assert.deepEqual([style(lit, "h"), corners(lit)], [20 * rows, ["tl", "tr", "bl", "br"]]);
  assert.deepEqual(view.picked(look, 0, rows + 1, 0), []);
  assert.deepEqual(view.litUp(look, 0, 1, 0).map(corners), [["tl", "tr"]], "cut where another piece draws the rest");

  for (const source of ["\tone two\nmore", "color: #ff0000;\nmore"]) {
    const other = viewOf(source);
    other.sees = () => true;
    other.set_selected_range({ start: 0, end: source.indexOf("\n") });
    assert.equal(other.litUp(look, 0, 2, 0).length, 1, `${source}, which is drawn wider than it's written`);
  }

  // An agent saves the file, with a line more over it.
  const saved = viewOf("new\none two three four five six seven\nshort", { top: () => null }, 16);
  saved.follow(
    Object.assign(view, { scroll: { viewport_size: () => ({ height: 100 }) }, top: () => null }),
    (line) => line + 1,
  );
  assert.equal(saved.wholeLine(), 1);

  Object.assign(view, { anchor: { line: 0, at: 0 }, caret: { line: 0, at: 33 } }); // A sweep over the same letters.
  assert.deepEqual(view.litUp(look, 0, rows + 1, 0), []);
  assert.equal(view.picked(look, 0, rows + 1, 0).length, rows);
});

test("a row is a whole number of the screen's pixels at any zoom, so what's behind the words stays with them", () => {
  for (const zoom of [undefined, 0.9, 1, 1.1, 1.2, 1.25, 1.5]) {
    host.reset({ settings: { font_size: 14, zoom } });
    const tall = codePitch() * (zoom ?? 1);
    assert.ok(Math.abs(tall - Math.round(tall)) < 1e-9, `${zoom}: ${tall}`);
  }
});

test("a row is as tall as Herdr was seen to draw it, whatever the screen it's on makes of it", () => {
  host.reset({ settings: { font_size: 14, zoom: 1 } });
  assert.equal(codePitch(), 18);
  let drawn = 0;
  const cx = { notify: () => drawn++ },
    ruler = find(
      viewOf("a").ruler((el) => el, 14),
      (el) => el.handlers?.on_size_change,
    );
  ruler.handlers.on_size_change({ width: 840, height: 20 * 18.4 }, cx); // Windows at 125%, where a row of 22.5 is drawn on 23.
  assert.equal(codePitch(), 18.4);
  assert.equal(drawn, 1);
  host.reset({ settings: { font_size: 16, zoom: 1 } });
  assert.equal(codePitch(), 21, "and not for another size of letters");
});
