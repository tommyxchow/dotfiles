// node --test herdr-app/shared/markdown-pictures.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { codeOf, draftBlocks, pageOf, splitBlocks } from "./markdown.js";
import { dollars, forHerdr } from "./dollars.js";
import { loadMod } from "../test/fake-host.mjs";

const { markdown } = await loadMod("../shared/page.js");

const url = "https://example.test/shop.png";
const seeds = [
  `1.  Run it:\n\n    <img src="${url}">`,
  `![the new\nshop](${url})`,
  `![Shop [beta]](${url})`,
  `<img alt="a > b" src="${url}">`,
  `| a | b |\n|---|---|\n| x | ![a](${url} 't') |`,
  `![a][r]\n\n[r]:\n  ${url}`,
  `![a][r]\n\n[r]:${url}`,
  `![a][]\n\n[a]: ${url}`,
  `![a]\n\n[a]: ${url}`,
  `![a][my\nname]\n\n[my name]: ${url}`,
  `[![a](${url} 'title')](https://example.test)`,
  `![a \`]\` b](\n${url})`,
  `![a\\]b](${url} "a \\" b")`,
  `![a]( ${url} )`,
  `![a](https://example.test/a(b(c)).png)`,
  `![a](https\\://example.test/x)`,
  `![a](ftp://example.test/x)`,
  `<table><tr><td><img src="//example.test/x.png"></td></tr></table>`,
  `<table><img src="https&#58;//example.test/x.png"></table>`,
  `<img srcset="${url} 1x">`,
  `<picture><source srcset="${url}"></picture>`,
  `<video poster="${url}"></video>`,
  `<svg><image href="${url}"/></svg>`,
  `<input type="image" src="${url}">`,
  `<iframe src="${url}"></iframe>`,
  `<object data="${url}"></object>`,
  `<div style="background:url(${url})">x</div>`,
  `<style>@import url(${url});</style>`,
  `<img\n${'alt="x"\n'.repeat(14)}src="${url}">`,
  `Start \`on one line\nend\` <img src="${url}"> \`more`,
  `A \`tick\n\n<img src="${url}"> \``,
  `A \`tick\n> <img src="${url}"> \``,
  `| a | b |\n|---|---|\n| \` | <img src="${url}">\` |`,
  `\\\\![a](${url} 'title')`,
  `${"word ".repeat(1000)}<img src="${url}">`,
  `![a](<${url}> "caption")`,
  `![a](${url} (caption))`,
  `![a](${url}\n"caption")`,
  `![a [b](c)](${url})`,
  `![a \`b\`](${url})`,
  `![a](//example.test/shop.png)`,
  `![a](https&#58;//example.test/shop.png)`,
  `![a\nb][r]\n\n[r]: ${url}`,
  `![a][r\\]s]\n\n[r\\]s]: ${url}`,
  `![a][ẞ]\n\n[ss]: ${url}`,
  `![a][r]\n\n> [r]: ${url}`,
  `![a][r]\n\n- [r]: ${url}`,
  `![a][r]\n---\n[r]: ${url}`,
  `![a][r]\n\n***\n[r]: ${url}\n  "title"`,
  `![a][r]\n\n\`\`\`\nx\n\`\`\`\n[r]: ${url}`,
  `[![a][r]][l]\n\n[r]: ${url}\n[l]: https://example.test`,
  `[x ![a](${url}) y](https://example.test)`,
  `Hi[^1]\n\n[^1]: ![a](${url} 'title')`,
  `<IMG SRC=${url}>`,
  `<img/src="${url}">`,
  `<img\tsrc="${url}">`,
  `<img alt="a<b" src="${url}">`,
  `<img src="https&#58;//example.test/x.png">`,
  `<img alt="a" /> <img\nsrc="${url}"\n>`,
  `<table><img alt="a>b" src=" ${url}"></table>`,
  `<table>\n<tr><td>\n\n![a](${url})\n\n</td></tr></table>`,
  `<div>\n<img\n${'alt="x"\n'.repeat(14)}src="${url}">\n</div>`,
  `Hi \\\`<img src="${url}">\``,
  `Hi \` <img src="${url}">`,
  `${"word ".repeat(1000)}![a](${url})`,
  `${"word ".repeat(1000)}![a][r]\n\n[r]: ${url}`,
  `1.  Run it:\n\n    Hi ![a][r]\n\n[r]: ${url}`,
  `- a\n  - b\n\n    - c\n\n      ![a](${url}) and <img src="${url}">`,
  `-\ta\n\n\t![a](${url})`,
  `- a\n\n  b\n\n        ![a](${url})`,
  `para\n    ![a](${url})`,
  `> Hi ![a\n> b](${url})`,
  `## ![a][r]\n\n[r]: ${url}`,
  `![a](${url} 'title')\n===`,
  `<!-- open\n\n![a](${url} 'title')`,
  `> \`\`\`\n![a](${url})`,
  `- \`\`\`\n  x\n\n![a](${url})`,
  `\`\`\`a\`b\n![a](${url})`,
  `\`\`\`\`md\n\`\`\`\n\`\`\`\`\n![a](${url})`,
  `~~~a\`b\n~~~\n![a](${url})`,
  `- x\n  \`\`\`\n  y\n![a](${url})`,
  `---\nname: x\nimg: "![a](${url})"\n---\n\nhey`,
  `<custom-element data-url="${url}">`,
  `<a href="${url}" style="background:url(${url})">Shop</a>`,
  `<table background="${url}"><tr><td>Shop</td></tr></table>`,
];

// Include every example on its own, then mix list, quote, table and paragraph
// boundaries. Keep the same failures reproducible on all three platforms.
function* documents() {
  yield* seeds;
  let state = 728;
  const pick = (items) => items[(state = (Math.imul(1664525, state) + 1013904223) >>> 0) % items.length];
  const before = ["", "> ", "- ", "1.  Step:\n\n    ", "``", "x `", "\\`", "\\\\", "<table>\n", "| x | "],
    between = [" ", "\n", "\n\n", "`", "`\n", " |\n| ", "\n> ", "\n    "];
  for (let i = 0; i < 1200; i++)
    yield pick(before) + pick(seeds) + pick(between) + pick(seeds) + pick(["", "`", "``", " |", "\n</table>"]);
}

// Read each piece by itself, just as the text part does. Bun's Markdown parser
// keeps raw HTML here. Nothing in this test opens an address.
const parse = `
  const html = (words) => Bun.markdown.html(words, { tables: true, noHtml: false });
  const active = /<(?:img|image|source|video|svg|input|iframe|object|style|link|embed|audio|script)\\b|<[^>]*\\s(?:style|src|srcset|poster|background)\\s*=/i;
  const cases = JSON.parse(await Bun.stdin.text());
  const bad = cases.filter((words) => active.test(html(words)));
  console.log(JSON.stringify({ count: bad.length, first: bad.slice(0, 3).map(s => s.slice(-180)) }));
`;
function pictures(pieces) {
  const { status, stdout, stderr } = spawnSync("bun", ["-e", parse], {
    input: JSON.stringify(pieces),
    encoding: "utf8",
  });
  assert.equal(status, 0, stderr);
  return JSON.parse(stdout);
}

// Check every opener, even inside code. The host and Bun needn't agree on
// where a span ends for the output to be safe.
const allowed =
  /^<(?:\u2060|!---->|\/?(?:a|b|i|u|em|strong|s|del|ins|small|sub|sup|code|pre|kbd|p|div|span|blockquote|details|summary|table|thead|tbody|tfoot|tr|td|th|ul|ol|li|h[1-6]|br|hr)>|a href="[^"<>]*"(?: target="[\w.-]+")?>|https?:\/\/[^<>\s]+>)/i;
function checked(source) {
  const { text } = forHerdr(source);
  assert.ok(!text.includes("!["), text.slice(0, 240));
  for (const { index } of text.matchAll(/</g)) {
    const tag = allowed.exec(text.slice(index))?.[0];
    assert.ok(tag, text.slice(index, index + 180));
    const href = /^<a href="([^"]*)"/i.exec(tag)?.[1];
    if (href !== undefined) {
      const first = href.split(/[/?#]/, 1)[0];
      assert.doesNotMatch(first, /[&\\\x00-\x1f]/);
      if (first.includes(":")) assert.match(href, /^(?:https?:\/\/|mailto:)/i);
      assert.doesNotMatch(href, /&(?:lt;|gt;|#0*6[02];|#x0*3[ce];)/i);
    }
  }
  return text;
}

// Compare the words the two parsers leave on screen, including text in raw
// HTML. An extra level of escaping in a code sample must remain visible.
const compare = `
  const visible = (words, original = false) => {
    let out = "";
    let html = Bun.markdown.html(words, {tables:true,noHtml:false});
    // An unlisted tag in prose is a literal example. Check its name alone:
    // known tags may still have attributes here. Code is already escaped.
    if (original) html = html.replace(/<\\/?([a-z][\\w-]*)(?:\\s(?:[^"'<>]|"[^"]*"|'[^']*')*)?\\/?>/gi,
      (tag, name) => ${allowed}.test("<" + name + ">") ? tag : Bun.escapeHTML(tag));
    new HTMLRewriter().onDocument({text(t) { out += t.text }}).transform(html);
    return out.replaceAll("\\u2060", "").replace(/\\s+/g, " ").trim();
  };
  const bad = [];
  for (const [source, safe] of JSON.parse(await Bun.stdin.text())) {
    const before = visible(source, true), after = visible(safe);
    if (before === after) continue;
    let i = 0;
    while (before[i] === after[i]) i++;
    bad.push([before,after].map(s => s.slice(Math.max(0,i-35),i+60)));
  }
  console.log(JSON.stringify({count:bad.length, examples:bad.slice(0,6)}));
`;
function readsTheSame(strings) {
  const pairs = [];
  for (const source of strings) {
    const before = dollars(source).text,
      after = checked(source);
    if (before !== after) pairs.push([before, after]);
  }
  assert.ok(pairs.length > 0);
  const { status, stdout, stderr } = spawnSync("bun", ["-e", compare], {
    input: JSON.stringify(pairs),
    encoding: "utf8",
  });
  assert.equal(status, 0, stderr);
  const { count, examples } = JSON.parse(stdout);
  assert.equal(count, 0, JSON.stringify(examples));
}

test("code, escaped marks and ordinary words read the same after the gate", () => {
  const examples = [
    "- Use `Array<string>` here\n\n  Then more.",
    "- ```js\n  const a: Array<string> = []\n  ```",
    "<details>\n<summary>List</summary>\n\nUse `a < b` here.\n\n</details>",
    "    Array<string>",
    "\\<T\\>",
    "\\!\\[",
    "\\![a](b)",
    "\\".repeat(43) + "<T\\>",
    "Write `one\n<img src=x>` then `![a](b)`",
    'Keep `<h1 align="center">Hi</h1>` as code',
    "See `<a href='file.md'>` here",
    'Say "as of <today>" on <date>.',
    "Name it after <branch>, as the others are.",
    "Keep <package-name> and <session> visible beside <strong>this</strong>.",
  ];
  let state = 971;
  const pick = (items) =>
    items[Math.floor(((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32) * items.length)];
  const schemes = [
    "data:",
    "file:",
    "javascript:",
    "j&#97;vascript:",
    "data&#58;",
    "file\t:",
    "\\\\host",
    "https:",
    "mailto:",
    "#",
  ];
  const marks = [
    "<",
    "![",
    "`",
    "\\",
    ">",
    " ",
    "\n",
    "\n\n",
    ...seeds,
    ...schemes.map((s) => `<a href="${s}//example.test/a">go</a>`),
  ];
  for (let i = 0; i < 40000; i++) checked(pick(marks) + pick(marks) + pick(marks));
  const fragments = ["`Array<T>`", "`a < b`", "\\<T\\>", "\\![a](b)", "`![test](a)`", "<b>test</b>", "word"];
  for (let i = 0; i < 1200; i++)
    examples.push(pick(["- ", "1.  ", ""]) + pick(fragments) + pick(["\n\n  ", "\n", " and "]) + pick(fragments));
  readsTheSame(examples);
});

test("anchor destinations cannot turn into tags on a second HTML read", () => {
  for (const path of ["/&gt;&lt;style", "/><style", "/&#62;&#60;style", "/&#x03E;&#X3c;style", "/&GT;&LT;style"]) {
    assert.equal(checked(`<a href="${path}">More</a>`), '<a href="/%3E%3Cstyle">More</a>');
  }
  assert.equal(checked('<a href="&lt;file&gt;.md">More</a>'), '<a href="%3Cfile%3E.md">More</a>');
  for (const href of ["data:text/html,hello", "file:///example.md", "FILE&#58;///example.md", "data&colon;text/html"]) {
    assert.equal(checked(`<a href="${href}">More</a>`), "<a>More</a>");
  }
});

test("every text and table in the repository docs and plugins keeps its visible words", () => {
  const pieces = new Set();
  for (const dir of ["docs", "plugins"]) {
    const root = fileURLToPath(new URL(`../../${dir}/`, import.meta.url));
    for (const path of readdirSync(root, { recursive: true })) {
      if (!path.endsWith(".md")) continue;
      const source = readFileSync(join(root, path), "utf8");
      for (const { kind, text } of pageOf(source).blocks) if (kind === "text" || kind === "table") pieces.add(text);
    }
  }
  readsTheSame(pieces);
});

test("known HTML keeps its words and link destinations, dropping layout and loading attributes", () => {
  const source = [
    '<h1 align="center">Shop</h1>',
    "<details open><summary>More</summary>\n<!---->\n</details>",
    '<table><tr><td colspan="2" align=center>A</td></tr></table>',
    '<a name="install"></a>',
    '<a target="_blank" href="docs/guide.md">Guide</a>',
    "<a href='#install' title='Section'>Install</a>",
    '<a title="a > b" HREF=https://example.test/x target=_blank>Shop</a>',
    '<a style="background:url(x)" data-src="ignored" href="a?b=1&amp;c=2">Link</a>',
    '[a](<my file.md> "title")',
  ];
  assert.deepEqual(source.map(checked), [
    "<h1>Shop</h1>",
    "<details><summary>More</summary>\n<!---->\n</details>",
    "<table><tr><td>A</td></tr></table>",
    "<a></a>",
    '<a href="docs/guide.md" target="_blank">Guide</a>',
    '<a href="#install">Install</a>',
    '<a href="https://example.test/x" target="_blank">Shop</a>',
    '<a href="a?b=1&amp;c=2">Link</a>',
    '[a](my%20file.md "title")',
  ]);
  readsTheSame(source);
  assert.equal(checked('<a href="javascript:run()" target="_blank">No</a>'), "<a>No</a>");
  assert.equal(checked('<a href="guide.md" target="x src=y">Yes</a>'), '<a href="guide.md">Yes</a>');
  assert.equal(
    checked('<a title=" href=wrong " href="#right" target="guide">Yes</a>'),
    '<a href="#right" target="guide">Yes</a>',
  );
  const marked = forHerdr(source.join("\n") + "\nDone");
  const end = source.join("\n").length + 1;
  assert.equal(marked.text.slice(marked.to(end)), "Done");
  assert.equal(marked.from(marked.to(end)), end);
});

test("a lone carriage return cannot end code early in the Markdown reader", () => {
  const blocks = splitBlocks("```js\nx\r```\r![pic](https://example.test/x.png)\n```");
  const code = blocks.find((b) => b.kind === "code");
  assert.equal(pictures([code.text.replace("```js", "```")]).count, 0);
  assert.ok(!code.text.includes("\r"));
});

test("a Unicode line separator in the fence info still leaves the code readable", () => {
  const [block] = splitBlocks("```js\u2028title=sample.js\nhello\n```");
  assert.equal(codeOf(block).code, "hello");
  assert.equal(codeOf(block).file, "sample.js");
});

test("the parser sees both Markdown and raw HTML pictures before the reader handles them", () => {
  assert.equal(pictures([seeds[1], seeds[3], seeds[4], seeds[5], seeds[16]]).count, 5);
});

function check(read) {
  const pieces = new Set();
  for (const source of documents())
    for (const { kind, text } of read(source)) if (kind === "text" || kind === "table") pieces.add(text);
  const { count, first } = pictures([...pieces].map((text) => markdown("test", text).arg.text));
  assert.equal(count, 0, `${count} pieces could load something: ${JSON.stringify(first)}`);
}

test("opening a README never gives the Markdown parser a picture", () => check((source) => pageOf(source).blocks));
test("a folded or expanded draft never gives the Markdown parser a picture", () => {
  check((source) => draftBlocks(source, 5));
  check(draftBlocks);
});
test("a picture in a code span that started on the preceding line stays an example", () => {
  for (const example of [`<img src="${url}">`, "![cat](cat.png)"]) {
    const source = `Example \`one\n${example}\` then <img src="${url}">`;
    for (const blocks of [pageOf(source).blocks, draftBlocks(source), splitBlocks(source)]) {
      assert.equal(blocks.length, 1);
      assert.equal(blocks[0].text.split("`")[1], `one\n${example}`);
      assert.equal(pictures([markdown("example", blocks[0].text).arg.text]).count, 0);
    }
  }
});
test("a doc or reply split directly into pieces cannot load pictures through text or a table", () =>
  check(splitBlocks));

test("the gate keeps links and plain formatting, with no attributes other than a web address", () => {
  const text = `<details><summary>More</summary><br><a href="${url}">Shop</a></details>`;
  assert.equal(markdown("links", text).arg.text, text);
  // The host has to see the same links, even when the destination looks like a tag.
  const links = '[Guide](<my file.md> "title") [Next](<two more words.md>) [Shop](<img src=x>) [Notes](<note (2).md>)';
  const { status, stdout, stderr } = spawnSync(
    "bun",
    ["-e", "console.log(Bun.markdown.html(await Bun.stdin.text()))"],
    {
      input: markdown("paths", links).arg.text,
      encoding: "utf8",
    },
  );
  assert.equal(status, 0, stderr);
  assert.equal(
    stdout.trim(),
    '<p><a href="my%20file.md" title="title">Guide</a> <a href="two%20more%20words.md">Next</a> <a href="img%20src=x">Shop</a> <a href="note%20%282%29.md">Notes</a></p>',
  );
});

test("code across lines stays literal when selected and a mark still covers the words after it", () => {
  const words = `Write \`an example\n<img src="${url}">\` and <unknown src="x"> then done`,
    start = words.indexOf("done");
  let selected;
  const part = markdown("test", words, [[start, start + 4, "red"]], (s) => (selected = s));
  const [, [from, to]] = part.calls.find(([action]) => action === "highlight_range");
  assert.equal(part.arg.text.slice(from, to), "done");
  const code = part.arg.text.split("`")[1];
  const at = part.arg.text.indexOf(code);
  part.handlers.on_selection_change({ range: { start: at, end: at + code.length }, text: code });
  assert.equal(selected.text, words.split("`")[1]);
  assert.deepEqual(selected.range, { start: at, end: words.lastIndexOf("`") });
  assert.doesNotMatch(part.arg.text, /<unknown/);
  // A selection's words don't include the backticks, but its range does.
  const all = markdown("all", "A\u2060B and `![a](b)`", [], (s) => (selected = s));
  all.handlers.on_selection_change({
    range: { start: 0, end: all.arg.text.length },
    text: all.arg.text.replaceAll("`", ""),
  });
  assert.equal(selected.text, "A\u2060B and ![a](b)");
  const escaped = markdown("old", "Array\\<string\\>", [], (s) => (selected = s));
  escaped.handlers.on_selection_change({
    range: { start: 0, end: escaped.arg.text.length },
    text: escaped.arg.text.replaceAll("\\", ""),
  });
  assert.equal(selected.text, "Array<string>");
});
