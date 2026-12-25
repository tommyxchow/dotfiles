import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { breaksIn, CodeColors, Colored, wrapped } = await loadMod("../shared/code-colors.js");

const at = (text) => breaksIn(text).map((i) => text.slice(i));

test("a line of code breaks where Herdr breaks it", () => {
  assert.deepEqual(at("a = b"), ["= b", "b"]);
  assert.deepEqual(at("run(x, y)"), ["y)"], "not before a bracket, nor between a name and its own");
  assert.deepEqual(at("a/b-c|d"), ["b-c|d", "c|d", "d"]);
  assert.deepEqual(at("1/2 a/2"), ["a/2"], "a slash holds on to its number");
  assert.deepEqual(at('f("a b")'), ['b")'], "a quote holds on to what's inside it");
  assert.deepEqual(at("{a}b ( c"), ["b ( c", "( c"], "nothing after an open bracket, even past a space");
  assert.deepEqual(at("ls -n"), ["-n", "n"], "even after the hyphen of a flag");
  assert.deepEqual(at("a=${b}&c"), ["&c"], "a dollar holds on to its bracket");
  assert.deepEqual(at("  a"), ["a"]);
});

test("a long line is drawn as the lines Herdr makes of it", () => {
  assert.deepEqual(wrapped("one two three", 20), ["one two three"]);
  assert.deepEqual(wrapped("one two three", 9), ["one two ", "three"]);
  assert.deepEqual(wrapped("one two three", 7), ["one ", "two ", "three"], "the space after a word needs room too");
  assert.deepEqual(wrapped("abcdefghij", 4), ["abcd", "efgh", "ij"]);
  assert.deepEqual(wrapped("cut -abcdef", 8), ["cut -", "abcdef"]);
  assert.equal(wrapped("a — long line here", 8), null);
  assert.deepEqual(wrapped("anything", 0), null, "before the page has a width");
});

const colored = (code, columns, family = "slash") => {
  const it = new Colored(code, family, columns);
  while (!it.more());
  return it.parts;
};
// The block as it reads with every color over the others.
const whole = (part) => {
  const rows = Array.from({ length: part.rows }, () => []);
  for (const { text } of part.texts.values())
    text.split("\n").forEach((row, y) =>
      [...row].forEach((c, x) => {
        if (c === " ") return;
        assert.equal(rows[y][x], undefined, "two colors never draw the same letter");
        rows[y][x] = c;
      }),
    );
  return rows.map((row) => Array.from(row, (c) => c ?? " ").join(""));
};

test("the colors put every letter back in its place, wrapped or not", () => {
  const code = 'const a = 1; // one\n\n  if (a) say("two words", a);\n/* a\n  b */ let c = null;';
  const [part, ...more] = colored(code, 80);
  assert.equal(more.length, 0);
  assert.deepEqual(whole(part), code.split("\n"));
  assert.deepEqual([...part.texts.keys()].sort(), [
    "comment",
    "constant",
    "function",
    "keyword",
    "number",
    "plain",
    "string",
  ]);
  const [narrow] = colored(code, 12);
  assert.deepEqual(
    whole(narrow),
    code.split("\n").flatMap((line) => wrapped(line, 12).map((row) => row.trimEnd())),
  );
});

test("a comment over several lines stays one, and a block takes the same few texts at any length", () => {
  const [part] = colored(Array(500).fill('const a = say("b", 1); // c').join("\n"), 80);
  assert.equal(part.rows, 500);
  assert.ok(part.texts.size <= 8);
});

test("a line only Herdr can wrap is left to it, in one color, and the lines after it keep theirs", () => {
  const parts = colored("let a = 1;\n// an arrow → and words enough to wrap\nlet b = 2;", 20);
  assert.deepEqual(
    parts.map((part) => part.kind ?? part.rows),
    [1, "comment", 1],
  );
  const [short] = colored("a(); // é", 40);
  assert.deepEqual(
    [...short.texts].map(([kind, { text }]) => [kind, text]),
    [["plain", "a(); // é"]],
  );
});

const block = (code, info = "js") => ({ kind: "code", text: `\`\`\`${info}\n${code}\n\`\`\`` });
// A page's timers, run one by one.
const page = () => {
  const due = [],
    cx = { timer: { after: (_ms, then) => due.push(then) }, notify: () => cx.draws++, draws: 0 };
  return { cx, due, step: () => due.shift()(cx) };
};

test("a line with a tab or an accent in it isn't all the color of its first word", () => {
  const kinds = (code) => colored(code, 10).map((part) => part.kind ?? "in colors");
  assert.deepEqual(kinds('\treturn (await get("café"));'), ["plain"]);
  assert.deepEqual(kinds("// a café that is long"), ["comment"]);
});

test("a keyword inside a longer name is only part of the name", () => {
  const keywords = (code, family) =>
    ["keyword", "constant"].map((kind) => colored(code, 200, family)[0].texts.get(kind)?.text.trim() ?? null);
  assert.deepEqual(keywords("wait-for me --default 3 >/dev/null", "hash"), [null, null]);
  assert.deepEqual(keywords("align-items: flex-end;", "slash"), [null, null]);
  assert.deepEqual(keywords("for x", "hash"), ["for", null]);
  // After a minus it's the language's own.
  for (const code of ["x - this", "a-this.b", "--this.left", "i-- - this"])
    assert.deepEqual(keywords(code, "slash"), ["this", null]);
  assert.deepEqual(keywords("x-new Date()", "slash"), ["new", null]);
  assert.deepEqual(keywords("n-self.size", "hash"), ["self", null]);
  assert.equal(colored("a-$(date).json", 200, "hash")[0].texts.has("function"), false);
  for (const code of [".fade-in {", ".btn-default {", "transition: opacity 0.2s ease-in 0.1s;", ".is-new {"])
    assert.deepEqual(keywords(code, "slash"), [null, null], code);
  for (const code of ["./wait-for.sh db 5432", "bash scripts/check-in.sh", "node type-from.test.mjs"])
    assert.deepEqual(keywords(code, "hash"), [null, null], code);
});

test("a block that Herdr cut off within a line starts over, with every line in it", () => {
  const code = "let a = 1;\nlet b = 2;\nlet c = 3;",
    it = new Colored(code, "slash", 80),
    { put } = it;
  it.more();
  it.put = () => {
    throw new Error("cut off");
  };
  assert.throws(() => it.more());
  it.put = put;
  while (!it.more());
  assert.deepEqual(it.parts.map(whole), [code.split("\n")]);
});

test("a block's colors come between draws, once, and in the order the page drew its blocks", () => {
  const colors = new CodeColors(),
    { cx, due, step } = page(),
    [first, second] = [block("let a = 1;"), block("let b = 2;")];
  colors.draws(cx);
  assert.equal(colors.at(first, 40), null);
  assert.equal(colors.at(second, 40), null);
  assert.equal(due.length, 1);
  while (due.length) step();
  assert.ok(cx.draws >= 1);
  const parts = colors.at(first, 40);
  assert.equal(parts[0].rows, 1);
  assert.equal(colors.at(first, 40), parts);
  assert.ok(colors.at(second, 40));
  colors.draws(cx);
  while (due.length) step();
  assert.equal(colors.wanted.size, 0);
  assert.equal(colors.at(first, 30), parts, "it fits there too");
  assert.equal(colors.at(first, 4), null, "made again for a width it wraps in");
});

test("blocks that come up one after another share a draw, and take one that comes by itself", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 100_000 });
  const colors = new CodeColors(),
    { cx, due, step } = page(),
    comesUp = (code) => {
      colors.draws(cx);
      assert.equal(colors.at(block(code), 40), null);
      step();
    };
  comesUp("let a = 1;");
  assert.equal(cx.draws, 1, "the first ones show at once");
  t.mock.timers.tick(50);
  comesUp("let b = 1;");
  assert.equal(cx.draws, 1);
  assert.equal(due.length, 1);
  t.mock.timers.tick(200);
  step();
  assert.equal(cx.draws, 2);
  t.mock.timers.tick(50);
  comesUp("let c = 1;");
  colors.draws(cx); // The page was drawn for something else, with those in it.
  t.mock.timers.tick(200);
  while (due.length) step();
  assert.equal(cx.draws, 2);
});

test("colors that have to wait show at once where Herdr has no room for another timer", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 100_000 });
  const colors = new CodeColors(),
    { cx, step } = page();
  for (const code of ["let a = 1;", "let b = 1;"]) {
    colors.draws(cx);
    colors.at(block(code), 40);
    if (code.includes("b"))
      cx.timer.after = () => {
        throw new Error("too many");
      };
    step();
  }
  assert.equal(cx.draws, 2);
});

test("after an update a block has the last copy's colors until its own are made, at the width they're for", () => {
  const was = new CodeColors(),
    { cx, due, step } = page(),
    one = block("let abc = 1;");
  was.draws(cx);
  was.at(one, 40);
  while (due.length) step();
  const parts = was.at(one, 40),
    next = new CodeColors(),
    second = page();
  next.before = was.kept;
  next.draws(second.cx);
  assert.equal(next.at(one, 4), null, "none that wrap otherwise");
  assert.equal(next.at(one, 40), parts);
  while (second.due.length) second.step();
  assert.notEqual(next.at(one, 40), parts);
  assert.deepEqual(next.at(one, 40), parts);
});

test("a long block is made over several turns, and one that left the page is dropped", () => {
  const colors = new CodeColors(),
    { cx, due, step } = page(),
    { now } = Date;
  let at = 0;
  Date.now = () => (at += 1);
  try {
    const long = block(Array(40).fill('say("a", 1);').join("\n"));
    colors.draws(cx);
    colors.at(long, 40);
    step();
    assert.equal(cx.draws, 0);
    assert.equal(due.length, 1);
    colors.draws(cx);
    step();
    assert.equal(due.length, 0);
    assert.equal(cx.draws, 0);
    colors.draws(cx);
    assert.equal(colors.at(long, 40), null);
    while (due.length) step();
    assert.equal(cx.draws, 1);
    assert.equal(colors.at(long, 40)[0].rows, 40);
  } finally {
    Date.now = now;
  }
});

test("code in no language we know has no colors, and one named by its file has that one's", () => {
  const colors = new CodeColors(),
    asks = (info) => {
      colors.asked.clear();
      colors.at(block("let a", info), 40);
      return colors.asked.size;
    };
  assert.deepEqual(["", "mermaid", "text", "js", "src/a.ts", 'title="a.ts"'].map(asks), [0, 0, 0, 1, 1, 1]);
});

test("a block with a line too long for one step stays plain, and is never see-through", () => {
  const colors = new CodeColors(),
    { cx, due } = page();
  colors.draws(cx);
  assert.equal(colors.at(block("x = 1;" + "y".repeat(6000)), 80), null);
  while (due.length) due.shift()(cx);
  assert.equal(cx.draws, 0);
});

test("a page whose timer Herdr refused asks again on its next draw", () => {
  const colors = new CodeColors(),
    { cx, due } = page(),
    full = {
      timer: {
        after() {
          throw new Error("too many");
        },
      },
    };
  assert.throws(() => colors.draws(full));
  colors.draws(cx);
  assert.equal(due.length, 1);
});

test("two pages that show a doc at two widths each keep their own colors", () => {
  const one = block("let a = 1;"),
    [wide, narrow] = [new CodeColors(), new CodeColors()],
    { cx, due, step } = page();
  for (const [colors, columns] of [
    [wide, 40],
    [narrow, 6],
  ]) {
    colors.draws(cx);
    colors.at(one, columns);
  }
  while (due.length) step();
  const draws = () => [wide.at(one, 40)?.[0].rows, narrow.at(one, 6)?.[0].rows];
  assert.deepEqual(
    [draws(), draws()],
    [
      [1, 2],
      [1, 2],
    ],
  );
});
