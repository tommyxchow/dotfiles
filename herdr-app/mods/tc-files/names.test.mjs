import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import "../../test/fake-host.mjs";
import { PATIENCE } from "../../test/patience.mjs";
const { CodeLines } = await import("./code-lines.js");
const names = await import("./names.js");

const codeOf = (text, path = "src/a.js") => {
  const code = new CodeLines(text, path);
  while (!code.reads());
  return code;
};
// The name at the ‸ in `text`, or what follows it.
function at(text, path) {
  const from = text.indexOf("‸"),
    code = codeOf(text.replace("‸", ""), path);
  return { code, name: names.nameAt(code, code.placeIn(from)) };
}
// The line, from 1, that makes the name at the ‸, or null.
const lineOf = (text, path) => {
  const { code, name } = at(text, path);
  return names.bindingOf(code, name)?.line + 1 || null;
};

test("a name in code is told from words, keywords, numbers and what's in a string or a comment", () => {
  const word = (text, path) => at(text, path).name?.word ?? null;
  assert.equal(word("go(‸count);"), "count");
  assert.equal(word("const say = `is ${‸count} now`;"), "count");
  for (const none of [
    "const say = `is ‸count now`;",
    "// ‸count",
    'say("‸count")',
    "‸return x",
    "say(‸12)",
    "/* a\n‸count */",
  ])
    assert.equal(word(none), null, none);
  assert.equal(word("code.‸end()"), "end", "a part can have any name");
  assert.deepEqual(
    [at("panel.side.‸open(x)").name.of, at("this.‸open(x)").name.of, at("[...‸open]").name.isMember],
    ["side", "this", false],
  );
  assert.equal(at('import { a } from "./‸there.js";').name.spec, "./there.js");
  assert.equal(word("echo ‸$HOME", "a.sh"), "HOME");
  assert.equal(word("‸words here", "a.txt"), null);
});

test("a name is the nearest one its place can see", () => {
  const file = `import { one, two as deux } from "./b.js";
import {
  three,
} from "./c.js";
const size = 1,
  tall = 2;
let { wide, kind: sort } = size;
const {
  deep,
} = tall;
function draw(size, { left, top }, ...rest) {
  if (size) {
    const inner = 1;
    use(inner);
  }
  SPOT
}
function long(
  first,
  second = 1,
) {
  LONG
}
const all = list.find((each) => each.on),
  each = 1;
for (const each of list) {
  LOOP
}
AFTER
class Box {
  size = 3;
}
later();
function later() {}`;
  const from = (spot, word) => lineOf(file.replace(spot, `use(‸${word})`));
  for (const [spot, word, line] of [
    ["SPOT", "size", 11],
    ["SPOT", "left", 11],
    ["SPOT", "rest", 11],
    ["SPOT", "tall", 6],
    ["SPOT", "deux", 1],
    ["SPOT", "three", 3],
    ["SPOT", "wide", 7],
    ["SPOT", "sort", 7],
    ["SPOT", "deep", 9],
    ["SPOT", "later", 34],
    ["SPOT", "inner", null],
    ["SPOT", "kind", null],
    ["LONG", "first", 19],
    ["LONG", "second", 20],
    ["LOOP", "each", 26],
    ["AFTER", "each", 25],
    ["AFTER", "size", 5],
    ["AFTER", "first", null],
  ])
    assert.equal(from(spot, word), line, `${word} from ${spot}`);
  const { code, name } = at(file.replace("SPOT", "use(‸deux)"));
  assert.deepEqual(names.bindingOf(code, name).from, { spec: "./b.js", name: "two" });
  assert.equal(lineOf("const a = (one) => {\n  one;\n};\nlist.map((one) => ‸one.x);"), 4);
  assert.equal(lineOf('test(async () => {\n  const { x } = await import("./b.js");\n  ‸x();\n});'), 2);
});

test("a part is where its class or object has it, never where it's only called", () => {
  const sure = (text, word = "open") => names.partIn(text, word, names.langOf("a.js"))?.sure ?? null;
  for (const [text, is] of [
    ["  open(file, cx) {", 3],
    ["  static async open(file) {", 3],
    ["  get open() {", 3],
    ["  open: async (file) => {", 3],
    ["  open = null;", 2],
    ["  this.open = null;", 1],
    ["  open: true,", 1],
    ["  open(file, () => {", 3], // Its head may go on, which only the next lines say.
    ["  open(file);", null],
    ["  if (open) {", null],
    ["  return open(file) {", null],
    ["  open === 1", null],
  ])
    assert.equal(sure(text), is, text);
  const code = codeOf(
    "class A {\n  go() {\n    this.open(1, () => {\n      x();\n    });\n  }\n  open(\n    a,\n  ) {\n    y();\n  }\n}",
  );
  assert.equal(names.partOf(code, { word: "open", line: 2 }).line, 6);
});

test("of several parts by one name, what's before the dot says which, and one everything has needs that", () => {
  const lang = names.langOf("a.js"),
    hit = (path, text, line = 1) => ({ path, line, text }),
    best = (word, of, hits) => names.rankParts(hits, { word, of, path: "src/a.js" }, lang)[0]?.path;
  const hits = [
    hit("src/near.js", "  open() {"),
    hit("lib/side-list.js", "  open(a) {"),
    hit("test/side.test.js", "  open() {"),
  ];
  assert.equal(best("open", "side", hits), "lib/side-list.js");
  assert.equal(best("open", null, hits), "src/near.js");
  assert.equal(best("map", "rows", [hit("src/b.js", "  map() {")]), undefined);
  assert.equal(best("map", "grid", [hit("src/grid.js", "  map() {")]), "src/grid.js");
  assert.equal(best("line", "row", [hit("src/b.js", "  line: 1,")]), undefined);
});

test("other languages say it their own way", () => {
  assert.equal(lineOf("import os\nclass A:\n    def go(self, size=1):\n        return ‸size\n", "a.py"), 3);
  assert.equal(lineOf("LIMIT = 3\ndef go():\n    return ‸LIMIT\n", "a.py"), 1);
  assert.equal(lineOf("func (b *Box) Open(n int) error {\n\tm := n\n\treturn use(‸m)\n}\n", "a.go"), 2);
  assert.equal(lineOf("func (b *Box) Open(n int) error {\n\treturn use(‸n)\n}\n", "a.go"), 1);
  assert.equal(lineOf("fn main() {\n    let mut total = 0;\n    ‸total += 1;\n}\n", "a.rs"), 2);
  assert.equal(
    lineOf(
      "class A {\n  int total = 0;\n  Widget build(BuildContext context) {\n    return Text(‸total);\n  }\n}\n",
      "a.dart",
    ),
    2,
  );
  assert.equal(
    lineOf("class A {\n  Widget build(BuildContext context) {\n    return Text(‸context);\n  }\n}\n", "a.dart"),
    2,
  );
  assert.equal(lineOf('name=x\nsay() {\n  echo "$name"\n}\n‸say\n', "a.sh"), 2);
});

test("an import's file is found as written, by another ending, or by its end", () => {
  const paths = ["src/a.js", "src/b.ts", "src/ui/index.tsx", "app/shared/look.js", "src/components/card.tsx"],
    file = (spec, from = "src/a.js") => names.fileOf(spec, from, paths);
  assert.equal(file("./b"), "src/b.ts");
  assert.equal(file("./b.js"), "src/b.ts");
  assert.equal(file("./ui"), "src/ui/index.tsx");
  assert.equal(file("../src/a.js", "app/x.js"), "src/a.js");
  assert.equal(file("./shared/look.js"), "app/shared/look.js", "linked there as it's installed");
  assert.equal(file("@/components/card"), "src/components/card.tsx");
  assert.equal(file("react"), null);
  assert.equal(file("./gone.js"), null);
  assert.deepEqual(
    names.specsOf(
      'import {\n  one,\n} from "./b.js";\nimport two from "./c.js";\nconst { one } = await import("./d.js");',
      "one",
    ),
    ["./b.js", "./d.js"],
  );
});

test("its uses leave out another one of that name, and what only looks like it", () => {
  const code = codeOf(
      "const row = 1;\nuse(row, x.row);\nconst f = (row) => row;\n// row\nconst o = { row: 2, a: row };\n",
    ),
    own = names.bindingOf(code, { word: "row", line: 1, from: 4 });
  assert.deepEqual(
    [...names.usesHere(code, "row", own)].filter(Boolean).map(({ line }) => line + 1),
    [2, 5],
  );
  assert.equal(names.isShared(code, own, "row"), false);
  const out = codeOf("const row = 1;\nexport { row };\n");
  assert.equal(names.isShared(out, names.bindingOf(out, { word: "row", line: 1, from: 9 }), "row"), true);
});

test("a definition shows with what's said over it, and ends where it does", () => {
  const show = (text, line, most) => names.linesOf(codeOf(text), { line }, most);
  assert.deepEqual(show("a;\n// Says.\n  // More.\n  go(x) {\n    y();\n  }\n  z();", 3), {
    said: 2,
    lines: ["// Says.", "  // More.", "  go(x) {", "    y();", "  }"],
  });
  assert.deepEqual(show("const a = 1;\nconst b = 2;", 0).lines, ["const a = 1;"]);
  assert.equal(show(`f(\n${"  a,\n".repeat(30)});`, 0, 8).lines.length, 8);
});

test("a definition whose first line inside isn't further in still ends", () => {
  // Stops what goes round for ever, which a test's own limit can't.
  const show = (text) =>
    runInNewContext("show()", { show: () => names.linesOf(codeOf(text), { line: 0 }) }, { timeout: PATIENCE });
  const ends = (text) => assert.deepEqual([...show(`${text}\nnext();`).lines], text.split("\n"));
  ends("function start() {\n// begin\n  go();\n}");
  ends("const all = [\n// one\n  1,\n];");
  ends("start(\n// begin\n  go,\n);");
  ends("const start = () =>\n// begin\n  go();");
  ends("function start(\n  one,\n) {\n// begin\n  go();\n}");
  assert.equal(show(`f(${"\n{".repeat(30)}`).lines.length, 8);
});

test("a line of minified code has no names to go from, since each look along it takes too long", () => {
  const code = codeOf(`const total = 1;\n${"x(total);".repeat(1000)}\ntotal;`);
  assert.equal(names.nameAt(code, { line: 1, at: 3 }), null);
  assert.equal(names.nameAt(code, { line: 2, at: 1 }).word, "total");
});
