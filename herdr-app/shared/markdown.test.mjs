// node --test herdr-app/shared/markdown.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { inShort, quoteLink, codeOf, frontBlock, headless, splitFront, pageOf, pieceLines, sectionAt, splitAt, wordCount } from "./markdown.js";

const pieceAt = (page, line) => pieceLines(page).findLastIndex((start) => start <= line);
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

test("a heading keeps a hash of its own, and loses the ones that close it", () => {
  assert.deepEqual(pageOf("Text\n\n## Learn C#\n\n### F# and C# ##\n\n## Closed ##  \n").blocks.map((b) => b.text), ["Text", "Learn C#", "F# and C#", "Closed"]);
  assert.equal(sectionAt(pageOf("Text\n\n## C#\n").blocks, "#c"), 1);
});

test("code set in under a list item is a piece of its own, however deep, and the item goes on after it", () => {
  const read = (text) => pageOf(text).blocks.map((b) => [b.kind, b.text]);
  assert.deepEqual(read("1. One\n   - Two\n\n     ```sh\n     pnpm dev\n       --open\n     ```\n     Then this.\n   - Three\n"),
    [["text", "1. One\n   - Two"], ["code", "```sh\npnpm dev\n  --open\n```"], ["text", "Then this."], ["text", "   - Three"]]);
  assert.deepEqual(read("10. Ten\n\n    ~~~\n    a\n\n  b\n    ~~~\n    ```\n    c\n    ```\n").map(([kind]) => kind), ["text", "code", "code"], "one after another, and code that sits further out");
  assert.deepEqual(read("1. One\n   ```\n   a\n   ```\n   Then this.\n2. Two\n").slice(2), [["text", "   Then this."], ["text", "2. Two"]], "the next item isn't part of the words before it");
  assert.deepEqual(read("1. One\n   ```\n   a\n   ```\n\nText.\n\n1. Parent\n    - sub\n").at(-1), ["text", "1. Parent\n    - sub"], "and a later list isn't cut");
  assert.deepEqual(read("Text.\n\n    ```\n    shown as it is\n    ```\n").map(([kind]) => kind), ["text"], "with no list over it, it's an example of a fence");
  assert.deepEqual(read("- One\n\nText.\n\n      ```\n      x\n      ```\n").map(([kind]) => kind).includes("code"), false, "nor once the list has ended");
});

test("a fence set in too far to be one, after a code block in the same item, is an example and hides nothing under it", () => {
  const read = (text) => pageOf(text).blocks.map((b) => [b.kind, b.text]);
  assert.deepEqual(read("- Run\n\n    ```sh\n    pnpm dev\n    ```\n\n      ```\n      words\n\n## After\n"),
    [["text", "- Run"], ["code", "```sh\npnpm dev\n```"], ["text", "    ```\n    words"], ["h2", "After"]]);
  assert.deepEqual(read("1. One\n   - Two\n\n       ~~~\n       a\n       ~~~\n\n         ~~~\n\n# After\n").map(([kind]) => kind), ["text", "code", "text", "h2"], "in a list within a list");
  assert.deepEqual(read("- Run\n\n    ```\n    a\n    ```\n    Then this.\n\n     ```\n     b\n     ```\n").slice(2), [["text", "Then this."], ["code", "```\nb\n```"]], "and one that can be a fence still is");
  assert.deepEqual(read("1. Run\n\n    ```\n    a\n    ```\n\n    | a |\n    |---|\n    | b |\n\n    ### Sub\n\n    One.\n\n    Two.\n").slice(2),
    [["table", "| a |\n|---|\n| b |"], ["h3", "Sub"], ["text", "One."], ["text", "Two."]], "and what else the item has after its code is what it was");
  assert.deepEqual(read("- Run\n\n      ```\n      x\n      ```\n\n  - nested\n  - two\n").at(-1), ["text", "- Run\n\n      ```\n      x\n      ```\n\n  - nested\n  - two"], "an example alone leaves the bullets under it set in");
  assert.deepEqual(read("- Run\n\n    ```\n    a\n    ```\n\n      ```\n      x\n      ```\n\n    ### Sub\n\n    | a |\n    |---|\n").slice(3).map(([kind]) => kind), ["h3", "table"], "and what follows one is read as before it");
  assert.deepEqual(read("- Run\n\n    ```\n    a\n    ```\n\n      ```\n      - one\n      - two\n      ```\n\n## After\n").slice(2), [["text", "    ```\n    - one\n    - two\n    ```"], ["h2", "After"]], "and a list in one is part of it");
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

test("what a comment hides stays hidden, a heading or a picture included, and one in code or never closed is text", () => {
  const blocks = (text) => pageOf(text).blocks.map((b) => [b.kind, b.src ?? b.text]);
  assert.deepEqual(blocks("One <!-- a --> two\n\n<!--\n# Old plan\n\n```\nx\n```\n-->\n\n<!-- ![old](old.png) -->\n\nThree"), [["text", "One  two"], ["text", "Three"]]);
  assert.deepEqual(blocks("`<!--` and `-->`\n\n```html\n<!-- kept -->\n```\n\na <!-- b"), [["text", "`<!--` and `-->`"], ["code", "```html\n<!-- kept -->\n```"], ["text", "a <!-- b"]]);
  const page = pageOf("<!--\nnote\n-->\n# T\n\nOne");
  assert.deepEqual([page.title, page.titleLine, pieceLines(page)], ["T", 4, [6]], "the lines after it keep their numbers");
});

test("a picture written as HTML is drawn, or is a link when it's on the web, without the tags that center it", () => {
  const { blocks } = pageOf('<p align="center">\n  <img src="logo.png" alt="Logo" width="200">\n</p>\n\n<a href="https://example.com"><img alt="CI" src="https://example.com/ci.svg"></a> <img src="https://example.com/a.png">\n\n`<img src="b.png">`\n');
  assert.deepEqual(blocks.map((b) => [b.kind, b.src ?? b.text]), [["image", "logo.png"], ["text", "[CI](https://example.com) [Image](https://example.com/a.png)"],
    ["text", '`<img src="b.png">`']]);
  assert.equal(pageOf("<details>\n<summary>More</summary>\n</details>").body, "<details>\n<summary>More</summary>\n</details>", "a tag that does something stays");
});

test("a link by name gets its address, wherever in the file that is, and any other brackets stay", () => {
  const { blocks } = pageOf("See [the guide][g], [Site][] and ![logo][pic], not a[0][1].\n\n## Next\n\n[g]: docs/guide.md\n[site]: <https://example.com>\n[pic]: https://example.com/l.png \"Logo\"\n");
  assert.deepEqual(blocks.map((b) => b.text), ["See [the guide](docs/guide.md), [Site](https://example.com) and [logo](https://example.com/l.png), not a[0][1].", "Next"]);
  assert.equal(pageOf("![a](<https://example.com/a.png>)").blocks[0].text, "[a](https://example.com/a.png)");
});

test("text between two rules at the top isn't a header block, so it shows", () => {
  const page = pageOf("---\n\nHello world.\n\n---\n\nrest");
  assert.deepEqual([page.above, page.blocks.map((b) => b.text)], [0, ["---", "Hello world.", "---", "rest"]]);
});

test("notes, short links and anything not fully an address stay as written", () => {
  const texts = (text) => pageOf(text).blocks.map((b) => b.text);
  assert.deepEqual(texts("Text[^1]\n\n## N\n\n[^1]: The study ran in May.\n\n## M\n\n[note]: this is what I meant"), ["Text[^1]", "N", "[^1]: The study ran in May.", "M", "[note]: this is what I meant"]);
  assert.deepEqual(texts("See [CONTRIBUTING] and [b].\n\n[CONTRIBUTING]: docs/c.md\n[b]: <my file.md>\n[b]: other.md"), ["See [CONTRIBUTING](docs/c.md) and [b](<my file.md>)."]);
  assert.deepEqual(texts("Uses [`serde`], [DOM Testing\nLibrary][dtl], [a [b] c][g] and [x [g] y][g].\n\n[`serde`]: https://example.net\n[dtl]: d\n[G]: g"),
    ["Uses [`serde`](https://example.net), [DOM Testing\nLibrary](d), [a [b] c](g) and [x [g](g) y][g](g)."]);
  assert.deepEqual(texts("An \\[g] and `[g]`, [in](x)[g], [g]: so.\n\n[g]: g"), ["An \\[g] and `[g]`, [in](x)[g](g), [g](g): so."]);
  assert.deepEqual(texts("Some text\n[b]: c.md\n\n## N\n\nAn \\[b] and [b]"), ["Some text\n[b]: c.md", "N", "An \\[b] and [b]"], "under a paragraph it's part of it");
  assert.deepEqual(pageOf("![][b] [![CI][b]][c] ![x][no]\n\n[b]: b.png\n[c]: c").blocks.map((b) => b.src ?? b.text), ["b.png", "b.png", "![x][no]"], "a picture by name");
});

test("code shows exactly as written, in a list, a quote, set in, or in double backticks", () => {
  for (const code of ["10. Ten\n\n    ```html\n    <div class=\"x\">\n    <!-- slot -->\n    <img src=\"a.png\">\n    </div>\n    ```", "> ```html\n> <!-- slot -->\n> <p>\n> ```", "- ```html\n  <!-- slot -->\n  <p>\n  ```",
    "Text\n\n    <!-- slot -->\n    <p>", "Write ``<!-- note -->``, ``<img src=\"a.png\">`` and ``[a][b]`` here"]) assert.equal(pageOf(code + "\n\n[b]: c").body.trim(), code);
  assert.equal(pageOf("> ```\n> a\n\n<!-- gone -->Text").blocks.at(-1).text, "Text", "a quote's code ends with the quote");
  assert.equal(pageOf("\\`a <!-- gone -->` b").blocks[0].text, "\\`a ` b", "an escaped backtick opens nothing");
});

test("a linked picture over several lines is one link, and the lines after it keep their numbers", () => {
  const page = pageOf('<a href="https://example.com/">\n  <picture>\n    <source srcset="https://example.com/dark.png">\n    <img width="320" alt="Site"\n      src="https://example.com/a.png" />\n  </picture>\n</a>\n\n## Two\n\n<a href="b">\nwords\n</a>');
  assert.deepEqual(page.blocks.map((b) => b.text), ["[Site](https://example.com/)", "Two", '<a href="b">\nwords\n</a>']);
  assert.deepEqual(pieceLines(page), [1, 9, 11]);
});

test("a picture's tag is read however it's written, and one among other tags stays HTML", () => {
  const first = (text) => { const b = pageOf(text).blocks[0]; return b.src ?? b.text; };
  assert.equal(first("<img src=a.png>"), "a.png");
  assert.equal(first('<img\n  alt="A"\n  src="b.png"\n>'), "b.png");
  assert.deepEqual(pageOf('<p align="center">\n    <b>Fast</b>\n    words\n</p>').body.trim(), "<b>Fast</b>\nwords", "set in under a tag that's gone, it isn't code");
  assert.equal(first('<img data-src="z.png" src="a (1).png" alt="It\'s">'), "a (1).png");
  assert.equal(first('<h1 align="center"><img src="https://example.com/l.png" alt="Logo"></h1>'), "[Logo](https://example.com/l.png)");
  assert.equal(first('<h1><img src="https://example.com/l.png" alt="Logo"> Name</h1>'), '<h1><a href="https://example.com/l.png">Logo</a> Name</h1>');
  assert.equal(first("a <!--> b\n\nrest --> more"), "a  b");
});

test("a long line of unclosed marks is split in no time", () => {
  for (const mark of ["![a](https:x ", "<a href='", "<p ", "`a`<!--x-->", "![", "<img "]) {
    const from = performance.now();
    pageOf(("<p>" + mark.repeat(20000)).slice(0, 200000)); pageOf(Array(50).fill(mark.repeat(400).slice(0, 3900)).join("\n"));
    assert.ok(performance.now() - from < 2000, mark);
  }
  const from = performance.now();
  pageOf("![a](x" + " ".repeat(190000)); pageOf("<p>[a](b) ![a](https://x" + " ".repeat(190000) + "x");
  assert.ok(performance.now() - from < 2000, "blanks");
});

test("a title or heading reads as its words, with no tags, addresses or badges' marks", () => {
  const title = (text) => pageOf(text).title;
  assert.equal(title("# Project [![npm](https://example.com/n.svg)](https://example.org/p)"), "Project npm");
  assert.equal(title('# <img src="https://example.com/l.png" alt="" width="32"> Project `<p>`'), "Project <p>");
  assert.equal(title("# The [guide][g] and [x][no]\n\n[g]: g.md"), "The guide and [x][no]");
  assert.equal(pageOf('A\n\n## <a name="x"></a>Install').blocks[1].text, "Install");
  const logo = pageOf("# ![](logo.png)\n\nText");
  assert.deepEqual([logo.title, logo.blocks.map((b) => b.src ?? b.text)], [null, ["logo.png", "Text"]], "a title that's only a picture is the picture");
});

test("a code example opened on a bullet ends at its own fence, and stays one piece with its bullet", () => {
  const blocks = (text) => pageOf(text).blocks.map((b) => [b.kind, b.text]);
  for (const item of ["- ```sh\n  # a note\n  run\n  ```", "1. ~~~\n   | a |\n   ~~~", "- one\n  - ````\n    ```\n    x\n    ````", "- [ ] ```sh\n  ![a](a.png)\n  ```"]) {
    assert.deepEqual(blocks(`${item}\n\n## After\n\nWords.`), [["text", item], ["h2", "After"], ["text", "Words."]], item);
  }
  assert.deepEqual(blocks("- ```sh\n  run\n  ```\n- next\n\n  ```js\n  b();\n  ```\n\nEnd."), [["text", "- ```sh\n  run\n  ```"], ["text", "- next"], ["code", "  ```js\n  b();\n  ```"], ["text", "End."]]);
  assert.deepEqual(blocks("- ```sh\n  run\n\n  more\n\n## After\n\nWords <!-- gone -->.").slice(1), [["h2", "After"], ["text", "Words ."]], "one never closed ends with its list");
  assert.equal(blocks("1. x\n\n    ```\n    a\n    ```\n\n    - ```js\n      b();\n      ```\n\nEnd.").at(-2)[1], "- ```js\n  b();\n  ```", "one further in loses what its item is set in by on every line");
  assert.deepEqual(blocks("- ```a``` is code\n\n## After")[1], ["h2", "After"], "a span on one line opens nothing");
});

test("a fence quoted deeper than the one around it is part of the example", () => {
  const item = "- ```md\n  > ```\n  text <!-- kept -->\n  ```";
  assert.deepEqual(pageOf(`${item}\n\n## After`).blocks.map((b) => [b.kind, b.text]), [["text", item], ["h2", "After"]]);
  assert.deepEqual(pageOf("```md\n> ```\nx <!-- kept -->\n```\n\n## After").blocks.map((b) => [b.kind, b.text]), [["code", "```md\n> ```\nx <!-- kept -->\n```"], ["h2", "After"]]);
  for (const lead of ["> ", "- > "]) {
    const rest = lead === "> " ? "> " : "  > ", text = `${lead}\`\`\`md\n${rest}> \`\`\`\n${rest}x <!-- kept -->\n${rest}\`\`\`\n${rest}y <!-- gone -->`;
    assert.match(pageOf(text).body, /x <!-- kept -->/, lead);
    assert.doesNotMatch(pageOf(text).body, /gone/, lead);
  }
});

test("a tag left open at a line's end doesn't take the code under it", () => {
  const text = "Where i <a\n```js\nconst f = (x) => x;\nf(1);\n```\nAfter";
  assert.equal(pageOf(text).body, text);
});

test("a picture on a bullet leaves the bullets under it set in", () => {
  assert.equal(pageOf('- <img src="https://example.com/a.png"> Foo\n  - bar\n    - baz').body, "- [Image](https://example.com/a.png) Foo\n  - bar\n    - baz");
});

test("a comment inside HTML doesn't end it", () => {
  assert.equal(pageOf("<table>\n<!-- head -->\n    <tr><td>a</td></tr>\n</table>").body, "<table>\n<!---->\n    <tr><td>a</td></tr>\n</table>");
  assert.equal(pageOf('<p align="center">\n<!-- x -->\n    <b>Fast</b>\n    words\n</p>').body.trim(), "<b>Fast</b>\nwords");
  assert.deepEqual(pageOf('<p align="center">\n  <!-- logo -->\n    <img src="a.png">\n</p>').blocks.map((b) => b.src), ["a.png"]);
});

test("links by name are found one paragraph at a time, and what isn't one is left", () => {
  const body = (text) => pageOf(`${text}\n\n[g]: g.md`).body.trim();
  assert.equal(body("- a `stray [g]\n- b ` [g]\n- [c][g]"), "- a `stray [g](g.md)\n- b ` [g](g.md)\n- [c](g.md)", "a stray backtick stops at its bullet");
  assert.equal(body("[![Build](https://example.com/b.svg)][Build\nStatus] ok\n\n[Build Status]: https://example.com"), "[Build](https://example.com)\n ok", "each line keeps its number");
  for (const same of ["[g](other.md)", "![two\nwords][g]", "<table>\n<tr><td>[g]</td></tr>\n</table>", "```\n[g]\n```", "~~~\n[g]\n~~~"]) assert.equal(body(same), same);
  assert.equal(body("> The [parse\n> phases][g]\n> - a `stray\n> - b ` [g]"), "> The [parse\n> phases](g.md)\n> - a `stray\n> - b ` [g](g.md)", "words that wrap in a quote");
});

test("a table has no header when every cell of its first row is blank, and only then", () => {
  const blank = (...rows) => headless({ kind: "table", text: rows.join("\n") });
  assert.ok(blank("| | |", "|---|---|", "| a | b |"));
  assert.ok(blank("|  |\t|  |  |  |", "|---|---|---|---|---|", "| a | b | c | d | e |"));
  assert.ok(!blank("| | Now |", "|---|---|", "| a | b |"));
  assert.ok(!blank("| a | b |", "|---|---|", "| | |"), "a blank row further down");
  assert.ok(!headless({ kind: "text", text: "" }));
});

test("a block of code says which file it is where its first line does, and whether it's words", () => {
  const of = (info) => { const { language, file, reads } = codeOf({ kind: "code", text: `\`\`\`${info}\nrun\n\`\`\`` }); return [language, file, reads]; };
  for (const info of ['js title="nav.js"', "js title='nav.js'", "js title=nav.js", 'js {1,3} filename="nav.js"', "js nav.js", "js nav.js {1,3}"]) assert.deepEqual(of(info), ["js", "nav.js", false], info);
  assert.deepEqual(of("tsx src/app/[id]/page.tsx"), ["tsx", "src/app/[id]/page.tsx", false]);
  assert.deepEqual(of("sh .env"), ["sh", ".env", false]);
  assert.deepEqual(of('title="nav.js"'), ["", "nav.js", false]); assert.deepEqual(of('title="notes.txt"'), ["", "notes.txt", true]);
  for (const title of ["Prompt", "Message to HQ", "v1.2 notes"]) assert.deepEqual(of(`title="${title}"`), ["", title, true], title);
  for (const info of ["js", "js{1,3}", "js showLineNumbers", "js /run/", "js 3.11", 'js title="', 'js title=""', "js Install it"]) assert.deepEqual(of(info), ["js", "", false], info);
  for (const info of ["", "text", "txt"]) assert.deepEqual(of(info), ["", "", true], info);
  assert.deepEqual(of("markdown"), ["markdown", "", true]); assert.deepEqual(of("md"), ["md", "", true]);
});

test("a long text is cut and counted the same as a split on the pattern does it", () => {
  const text = "One  two\tthree\n\n \t\nfour\r\n\n  five\n\n\nsix\n";
  assert.deepEqual(splitAt(text, /\n(?:[ \t]*\n)+(?=\S)/g), text.split(/\n(?:[ \t]*\n)+(?=\S)/));
  assert.equal(wordCount(text), 6);
  assert.equal(wordCount(" \n"), 0);
  const odd = "a\u00a0b\u3000c\u2028d\fe\vf\rg";
  assert.equal(wordCount(odd), odd.split(/\s+/).length);
  const nul = "one\0two\n\nthree";
  assert.deepEqual(splitAt(nul, /\n(?:[ \t]*\n)+(?=\S)/g), ["one\0two", "three"]);
});

test("words copied from a doc are one line that says where they are, and long ones keep how they start and end", () => {
  assert.equal(quoteLink("It waits\n\n  for the session", "~/docs/nav/plan.md", "Why"), '"It waits for the session" (~/docs/nav/plan.md, "Why")');
  assert.equal(quoteLink("It waits", "~/docs/nav/plan.md"), '"It waits" (~/docs/nav/plan.md)');
  // Quote marks in the words or the heading are single ones, so the line's own still show where each ends.
  assert.equal(quoteLink('He said "go" now', "~/docs/nav/plan.md", 'The "old" way'), `"He said 'go' now" (~/docs/nav/plan.md, "The 'old' way")`);
  const long = `The bar drew before the session had loaded. ${"Then more was said about it. ".repeat(20)}The sign-in test covers that case.`, short = inShort(long), [starts, ends] = short.split(" … ");
  assert.ok(short.length <= 140 && starts.length > 40 && ends.length > 20, short);
  assert.ok(long.startsWith(`${starts} `) && long.endsWith(` ${ends}`), "whole words, as they're written, so they can be searched for");
  // With no spaces to cut at, as in Chinese or a long address, it's still short, and no emoji is cut in half.
  for (const words of ["漢字".repeat(200), "😀".repeat(200), `https://example.com/${"a".repeat(300)}`]) assert.ok([...inShort(words)].length <= 140 && inShort(words).isWellFormed());
});
