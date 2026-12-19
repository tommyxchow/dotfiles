// node --test herdr-app/shared/markdown.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { frontBlock, splitFront, pageOf, pieceAt } from "./markdown.js";

const rows = (yaml) => frontBlock(`---\n${yaml}\n---\n`)[0]?.rows;

test("a header block reads as names and values, lists and folded text included", () => {
  assert.deepEqual(rows('name: pass\ndescription: "Closes: a slice"\ntags: [a, b]'), [["name", "pass"], ["description", "Closes: a slice"], ["tags", "a, b"]]);
  assert.deepEqual(rows("tags:\n  - one\n  - two\nmetadata:\n  type: user\n  version: 2"), [["tags", "one, two"], ["metadata", "type: user, version: 2"]]);
  assert.deepEqual(rows("description: >-\n  First part\n  and the rest.\n# a comment\nname: x"), [["description", "First part and the rest."], ["name", "x"]]);
  assert.equal(rows("empty:"), undefined, "nothing to show is no block");
});

test("a rule further down isn't a header block", () => {
  assert.equal(splitFront("# T\n\n---\na: b\n---\n").front, "");
});

test("a file's first heading is its title, and one after other text stays where it is", () => {
  const page = pageOf("\n# The `x` tool #\n\nText\n");
  assert.deepEqual([page.title, page.blocks.map((b) => b.text)], ["The x tool", ["Text"]]);
  const late = pageOf("Some text\n\n# Later\n");
  assert.deepEqual([late.title, late.blocks.map((b) => b.kind)], [null, ["text", "h2"]]);
  assert.equal(pageOf("```sh\n# not a title\n```\n").title, null);
});

test("a picture on the web is a link, since opening a file fetches nothing, and a local one is drawn", () => {
  const { blocks } = pageOf("[![CI](https://example.com/ci.svg)](https://example.com) ![](https://example.com/a.png)\n\n[![Shot](shot.png)](https://example.com)\n\n`![x](https://example.com/b.png)`\n");
  assert.deepEqual(blocks.map((b) => [b.kind, b.src ?? b.text]), [
    ["text", "[CI](https://example.com) [Image](https://example.com/a.png)"], ["image", "shot.png"], ["text", "`![x](https://example.com/b.png)`"]]);
});

test("a line of the file finds the piece it's drawn in", () => {
  const file = "---\nname: x\n---\n# Title\n\nOne\n\n- a\n- a\n\n## Two\n\nLong one\nits second line\n\n```js\nlet a;\nlet b;\n```\nSee ![p](p.png) end\n";
  const page = pageOf(file), lines = file.split("\n");
  const at = (line) => { const b = page.blocks[pieceAt(page, line)]; return b && [b.kind, b.src ?? b.text.split("\n")[0]]; };
  const line = (text, nth = 0) => lines.flatMap((l, i) => (l === text ? [i + 1] : []))[nth];
  assert.equal(at(2)[0], "front");
  assert.deepEqual(at(line("One")), ["text", "One"]);
  assert.notEqual(pieceAt(page, line("- a")), pieceAt(page, line("- a", 1)), "two that read the same are two pieces");
  assert.deepEqual(at(line("## Two")), ["h2", "Two"]);
  assert.deepEqual(at(line("its second line")), ["text", "Long one"]);
  assert.deepEqual(at(line("let b;")), ["code", "```js"]);
  assert.deepEqual(at(lines.length - 1), ["text", "end"]);
  assert.equal(pieceAt(pageOf("# Title\n\nOne\n"), 1), -1, "the title is above every piece");
});
