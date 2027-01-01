// node --test herdr-app/shared/markdown.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { drawnTable, inShort, isSource, quoteLink, frontBlock, pageOf, pieceLines, sectionIn } from "./markdown.js";
import { under } from "../test/under.mjs";

const pieceAt = (page, line) => pieceLines(page).findLastIndex((start) => start <= line);
const rows = (yaml) => frontBlock(`---\n${yaml}\n---\n`)[0]?.rows;

test("a header block reads as names and values, lists and folded text included", () => {
  assert.deepEqual(rows('name: pass\ndescription: "Closes: a slice"\ntags: [a, b]'), [
    ["name", "pass"],
    ["description", "Closes: a slice"],
    ["tags", "a, b"],
  ]);
  assert.deepEqual(rows("tags:\n  - one\n  - two\nmetadata:\n  type: user\n  version: 2"), [
    ["tags", "one, two"],
    ["metadata", "type: user, version: 2"],
  ]);
  assert.deepEqual(rows("description: >-\n  First part\n  and the rest.\n# a comment\nname: x"), [
    ["description", "First part and the rest."],
    ["name", "x"],
  ]);
  assert.equal(rows("empty:"), undefined, "nothing to show is no block");
});

test("a file's first heading is its title, and one after other text stays where it is", () => {
  const page = pageOf("\n# The `x` tool #\n\nText\n");
  assert.deepEqual([page.title, page.blocks.map((b) => b.text)], ["The x tool", ["Text"]]);
  const late = pageOf("Some text\n\n# Later\n");
  assert.deepEqual([late.title, late.blocks.map((b) => b.kind)], [null, ["text", "h2"]]);
  assert.equal(pageOf("```sh\n# not a title\n```\n").title, null);
});

test("code set in under a list item is a piece of its own, however deep, and the item goes on after it", () => {
  const read = (text) => pageOf(text).blocks.map((b) => [b.kind, b.text]);
  assert.deepEqual(
    read("1. One\n   - Two\n\n     ```sh\n     pnpm dev\n       --open\n     ```\n     Then this.\n   - Three\n"),
    [
      ["text", "1. One\n   - Two"],
      ["code", "```sh\npnpm dev\n  --open\n```"],
      ["text", "Then this."],
      ["text", "   - Three"],
    ],
  );
  assert.deepEqual(
    read("10. Ten\n\n    ~~~\n    a\n\n  b\n    ~~~\n    ```\n    c\n    ```\n").map(([kind]) => kind),
    ["text", "code", "code"],
    "one after another, and code that sits further out",
  );
  assert.deepEqual(
    read("1. One\n   ```\n   a\n   ```\n   Then this.\n2. Two\n").slice(2),
    [
      ["text", "   Then this."],
      ["text", "2. Two"],
    ],
    "the next item isn't part of the words before it",
  );
  assert.deepEqual(
    read("1. One\n   ```\n   a\n   ```\n\nText.\n\n1. Parent\n    - sub\n").at(-1),
    ["text", "1. Parent\n    - sub"],
    "and a later list isn't cut",
  );
  assert.deepEqual(
    read("Text.\n\n    ```\n    shown as it is\n    ```\n").map(([kind]) => kind),
    ["text"],
    "with no list over it, it's an example of a fence",
  );
  assert.deepEqual(
    read("- One\n\nText.\n\n      ```\n      x\n      ```\n")
      .map(([kind]) => kind)
      .includes("code"),
    false,
    "nor once the list has ended",
  );
});

test("a picture on the web is a link, since opening a file fetches nothing, and a local one is drawn", () => {
  const { blocks } = pageOf(
    "[![CI](https://example.com/ci.svg)](https://example.com) ![](https://example.com/a.png)\n\n[![Shot](shot.png)](https://example.com)\n\n`![x](https://example.com/b.png)`\n",
  );
  assert.deepEqual(
    blocks.map((b) => [b.kind, b.src ?? b.text]),
    [
      ["text", "[CI](https://example.com) [Image](https://example.com/a.png)"],
      ["image", "shot.png"],
      ["text", "`![x](https://example.com/b.png)`"],
    ],
  );
});

test("a picture in a table is drawn as a link, since a cell can't have one, and the table's text stays the file's", () => {
  const file =
      "| What | Before |\n| - | - |\n| Hills | ![Old](a.png) and ![](<b c.png>) end |\n| Code | `![x](a.png)` |",
    [table] = pageOf(file).blocks,
    { block, at } = drawnTable(table);
  assert.equal(table.text, file);
  assert.match(block.text, /\|  \[Old\]\(a\.png\) and  \[Image\]\(<b c\.png>\) end \|/);
  assert.match(block.text, /`!\[x\]\(a\.png\)`/);
  for (const word of ["What", "Old", "and", "end", "Code"])
    assert.ok(block.text.slice(at(file.indexOf(word))).startsWith(word), word);
  assert.equal(drawnTable(table).block, block, "the same one each draw");
});

test("every row of a long table has its pictures as links, whatever a row before it left open", () => {
  const rows = Array.from({ length: 120 }, (_, i) => `| Row ${i} | ![](before-and-after-${i}.png) |`),
    file = ["| What | A lone \` |", "| - | - |", ...rows, "| Last | and \` |"].join("\n"),
    { block, at } = drawnTable({ kind: "table", text: file });
  assert.ok(file.length > 4000);
  assert.equal(block.text.includes("!["), false);
  assert.ok(block.text.slice(at(file.indexOf("Last"))).startsWith("Last"));
});

test("a line of the file finds the piece it's drawn in", () => {
  const file =
    "---\nname: x\n---\n# Title\n\nOne\n\n- a\n- a\n\n## Two\n\nLong one\nits second line\n\n```js\nlet a;\nlet b;\n```\nSee ![p](p.png) end\n";
  const page = pageOf(file),
    lines = file.split("\n");
  const at = (line) => {
    const b = page.blocks[pieceAt(page, line)];
    return b && [b.kind, b.src ?? b.text.split("\n")[0]];
  };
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

test("what a comment hides stays hidden, a heading or a picture included, and one in code or never closed is text", () => {
  const blocks = (text) => pageOf(text).blocks.map((b) => [b.kind, b.src ?? b.text]);
  assert.deepEqual(
    blocks("One <!-- a --> two\n\n<!--\n# Old plan\n\n```\nx\n```\n-->\n\n<!-- ![old](old.png) -->\n\nThree"),
    [
      ["text", "One  two"],
      ["text", "Three"],
    ],
  );
  assert.deepEqual(blocks("`<!--` and `-->`\n\n```html\n<!-- kept -->\n```\n\na <!-- b"), [
    ["text", "`<!--` and `-->`"],
    ["code", "```html\n<!-- kept -->\n```"],
    ["text", "a <!-- b"],
  ]);
  const page = pageOf("<!--\nnote\n-->\n# T\n\nOne");
  assert.deepEqual(
    [page.title, page.titleLine, pieceLines(page)],
    ["T", 4, [6]],
    "the lines after it keep their numbers",
  );
});

test("a picture written as HTML is drawn, or is a link when it's on the web, without the tags that center it", () => {
  const { blocks } = pageOf(
    '<p align="center">\n  <img src="logo.png" alt="Logo" width="200">\n</p>\n\n<a href="https://example.com"><img alt="CI" src="https://example.com/ci.svg"></a> <img src="https://example.com/a.png">\n\n`<img src="b.png">`\n',
  );
  assert.deepEqual(
    blocks.map((b) => [b.kind, b.src ?? b.text]),
    [
      ["image", "logo.png"],
      ["text", "[CI](https://example.com) [Image](https://example.com/a.png)"],
      ["text", '`<img src="b.png">`'],
    ],
  );
  assert.equal(
    pageOf("<details>\n<summary>More</summary>\n</details>").body,
    "<details>\n<summary>More</summary>\n</details>",
    "a tag that does something stays",
  );
});

test("a link by name gets its address, wherever in the file that is, and any other brackets stay", () => {
  const { blocks } = pageOf(
    'See [the guide][g], [Site][] and ![logo][pic], not a[0][1].\n\n## Next\n\n[g]: docs/guide.md\n[site]: <https://example.com>\n[pic]: https://example.com/l.png "Logo"\n',
  );
  assert.deepEqual(
    blocks.map((b) => b.text),
    [
      "See [the guide](docs/guide.md), [Site](https://example.com) and [logo](https://example.com/l.png), not a[0][1].",
      "Next",
    ],
  );
  assert.equal(pageOf("![a](<https://example.com/a.png>)").blocks[0].text, "[a](https://example.com/a.png)");
});

test("text between two rules at the top isn't a header block, so it shows", () => {
  const page = pageOf("---\n\nHello world.\n\n---\n\nrest");
  assert.deepEqual([page.above, page.blocks.map((b) => b.text)], [0, ["---", "Hello world.", "---", "rest"]]);
});

test("notes, short links and anything not fully an address stay as written", () => {
  const texts = (text) => pageOf(text).blocks.map((b) => b.text);
  assert.deepEqual(texts("Text[^1]\n\n## N\n\n[^1]: The study ran in May.\n\n## M\n\n[note]: this is what I meant"), [
    "Text[^1]",
    "N",
    "[^1]: The study ran in May.",
    "M",
    "[note]: this is what I meant",
  ]);
  assert.deepEqual(
    texts("See [CONTRIBUTING] and [b].\n\n[CONTRIBUTING]: docs/c.md\n[b]: <my file.md>\n[b]: other.md"),
    ["See [CONTRIBUTING](docs/c.md) and [b](<my file.md>)."],
  );
  assert.deepEqual(
    texts(
      "Uses [`serde`], [DOM Testing\nLibrary][dtl], [a [b] c][g] and [x [g] y][g].\n\n[`serde`]: https://example.net\n[dtl]: d\n[G]: g",
    ),
    ["Uses [`serde`](https://example.net), [DOM Testing\nLibrary](d), [a [b] c](g) and [x [g](g) y][g](g)."],
  );
  assert.deepEqual(texts("An \\[g] and `[g]`, [in](x)[g], [g]: so.\n\n[g]: g"), [
    "An \\[g] and `[g]`, [in](x)[g](g), [g](g): so.",
  ]);
  assert.deepEqual(
    texts("Some text\n[b]: c.md\n\n## N\n\nAn \\[b] and [b]"),
    ["Some text\n[b]: c.md", "N", "An \\[b] and [b]"],
    "under a paragraph it's part of it",
  );
  assert.deepEqual(
    pageOf("![][b] [![CI][b]][c] ![x][no]\n\n[b]: b.png\n[c]: c").blocks.map((b) => b.src ?? b.text),
    ["b.png", "b.png", "![x][no]"],
    "a picture by name",
  );
});

test("code shows exactly as written, in a list, a quote, set in, or in double backticks", () => {
  for (const code of [
    '10. Ten\n\n    ```html\n    <div class="x">\n    <!-- slot -->\n    <img src="a.png">\n    </div>\n    ```',
    "> ```html\n> <!-- slot -->\n> <p>\n> ```",
    "- ```html\n  <!-- slot -->\n  <p>\n  ```",
    "Text\n\n    <!-- slot -->\n    <p>",
    'Write ``<!-- note -->``, ``<img src="a.png">`` and ``[a][b]`` here',
  ])
    assert.equal(pageOf(code + "\n\n[b]: c").body.trim(), code);
  assert.equal(
    pageOf("> ```\n> a\n\n<!-- gone -->Text").blocks.at(-1).text,
    "Text",
    "a quote's code ends with the quote",
  );
  assert.equal(pageOf("\\`a <!-- gone -->` b").blocks[0].text, "\\`a ` b", "an escaped backtick opens nothing");
});

test("a long line of unclosed marks is split in no time", () => {
  for (const mark of ["![a](https:x ", "<a href='", "<p ", "`a`<!--x-->", "![", "<img "]) {
    under(
      2000,
      () => {
        pageOf(("<p>" + mark.repeat(20000)).slice(0, 200000));
        pageOf(Array(50).fill(mark.repeat(400).slice(0, 3900)).join("\n"));
      },
      mark,
    );
  }
  under(
    2000,
    () => {
      pageOf("![a](x" + " ".repeat(190000));
      pageOf("<p>[a](b) ![a](https://x" + " ".repeat(190000) + "x");
    },
    "blanks",
  );
});

test("words copied from a doc are one line that says where they are, and long ones keep how they start and end", () => {
  assert.equal(
    quoteLink("It waits\n\n  for the session", "~/docs/nav/plan.md", "Why"),
    '"It waits for the session" (~/docs/nav/plan.md, "Why")',
  );
  assert.equal(quoteLink("It waits", "~/docs/nav/plan.md"), '"It waits" (~/docs/nav/plan.md)');
  // Quote marks in the words or the heading are single ones, so the line's own still show where each ends.
  assert.equal(
    quoteLink('He said "go" now', "~/docs/nav/plan.md", 'The "old" way'),
    `"He said 'go' now" (~/docs/nav/plan.md, "The 'old' way")`,
  );
  const long = `The bar drew before the session had loaded. ${"Then more was said about it. ".repeat(20)}The sign-in test covers that case.`,
    short = inShort(long),
    [starts, ends] = short.split(" … ");
  assert.ok(short.length <= 140 && starts.length > 40 && ends.length > 20, short);
  assert.ok(
    long.startsWith(`${starts} `) && long.endsWith(` ${ends}`),
    "whole words, as they're written, so they can be searched for",
  );
  // With no spaces to cut at, as in Chinese or a long address, it's still short, and no emoji is cut in half.
  for (const words of ["漢字".repeat(200), "😀".repeat(200), `https://example.com/${"a".repeat(300)}`])
    assert.ok([...inShort(words)].length <= 140 && inShort(words).isWellFormed());
});

test("a link to a section goes to its heading, the top or an anchor in the text", () => {
  const page = pageOf('# Guide\n\nHi.\n\n## Steps\n\nText <a id="mid"></a> here.\n');
  assert.deepEqual(
    ["#steps", "#guide", "#", "#top", "#mid", "#gone"].map((link) => sectionIn(page, link)),
    [1, -1, -1, -1, 2, null],
  );
});

test("two pictures on one line that start with their names are a pair, and any others there aren't", () => {
  const sides = (text) =>
    pageOf(text, "", "")
      .blocks.filter((b) => b.kind === "image")
      .map(({ nth, side }) => side && `${nth} ${side}`);
  const pair = ["0 Before", "1 After"],
    apart = [undefined, undefined];
  assert.deepEqual(sides("![Before: the old list](a.png) ![After: the new one](b.png)"), pair);
  assert.deepEqual(sides("![Before](a.png)![After](b.png)"), pair);
  assert.deepEqual(sides("![Dark: at night](a.png) ![Light: by day](b.png)"), ["0 Dark", "1 Light"]);
  assert.deepEqual(
    sides("![a](a.png)\n![Before: x](a.png) ![After: y](b.png)"),
    [undefined, ...pair],
    "under a picture",
  );
  assert.deepEqual(sides("![a](a.png) ![b](b.png)"), apart);
  assert.deepEqual(sides("![Before: x](a.png)\n![After: y](b.png)"), apart, "a group, to go through");
  assert.deepEqual(sides("![Before: x](a.png) ![Before: y](b.png)"), apart);
  assert.deepEqual(sides("See ![Before: x](a.png) ![After: y](b.png)"), apart, "with words on the line");
  assert.deepEqual(sides("![CI: passing](//a.dev/ci.svg) ![License: MIT](//a.dev/l.svg)"), apart, "badges");
  assert.deepEqual(
    sides("![Before: x](a.mp4) ![After: y](b.png)"),
    sides("![Before: x](a.png) ![After: y](b.png)"),
    "a video too",
  );
});

test("pictures on lines that touch are a group, and any others are each their own", () => {
  const groups = (text) =>
    pageOf(`# A\n\n${text}\n`).blocks.flatMap((b) => (b.kind === "image" ? [b.nth ?? "own"] : []));
  assert.deepEqual(groups("![a](a.png)\n![b](b.png)\n![c](c.png)"), [0, 1, 2]);
  assert.deepEqual(groups("Words over it:\n![a](a.png)\n![b](b.png)\nWords under it."), [0, 1]);
  assert.deepEqual(groups("![a](a.png)\n\n![b](b.png)"), ["own", "own"]);
  assert.deepEqual(groups("![a](a.png) ![b](b.png)"), ["own", "own"], "side by side, as before and after are");
  assert.deepEqual(groups("![a](a.png)\nWords.\n![b](b.png)"), ["own", "own"]);
});

test("a link by itself right under a picture says where it's from, and no other link does", () => {
  const source = (doc) => {
    const { blocks } = pageOf(doc);
    return blocks.map((_b, i) => i).filter((i) => isSource(blocks, i));
  };
  const link = "[IWM Q 1, free to use](https://example.com/a_(b).jpg)",
    pair = "![Before: a](a.jpg) ![After: b](b.jpg)";
  assert.deepEqual(source(`${pair}\n\n${link}\n\nMore`), [2]);
  assert.deepEqual(source(`![a](a.jpg)\n\n${link}.`), [1]);
  for (const doc of [
    `Words\n\n${link}`,
    `![a](a.jpg)\n\nSee ${link}`,
    `![a](a.jpg)\n\n${link} and ${link}`,
    `![a](a.jpg)\n\nWords\n\n${link}`,
    "![a](a.jpg)\n\n[The plan](../other/plan.md)",
    `![build](https://example.com/badge.svg)\n\n${link}`,
  ])
    assert.deepEqual(source(doc), [], doc);
});
