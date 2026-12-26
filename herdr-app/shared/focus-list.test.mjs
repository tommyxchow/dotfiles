import { test } from "node:test";
import assert from "node:assert/strict";
import { listIn, withoutList } from "./focus-list.js";

const changed = (...paths) => paths.map((path) => ({ path, status: "M", add: 1, del: 1 }));
const moved = (oldPath, path) => ({ path, oldPath, status: "R", add: 1, del: 1 });
const FILES = [
  ...changed(
    "src/a.js",
    "src/b.js",
    "lib/search/rank.js",
    "lib/search/index.js",
    "lib/search-box.js",
    "lib/x/index.js",
    "README.md",
  ),
  moved("old/name.js", "new/name.js"),
];
const TITLED = "## Read these first\n";
// What a list picked, as [path, part, why], shortest where most of it is empty.
const picked = (description, files = FILES) =>
  listIn(description, files)?.items.map(({ file, part, why }) => [file.path, part, why]) ?? null;
const paths = (lines, files = FILES) => picked(TITLED + lines, files).map(([path]) => path);
const why = (rest) => picked(`${TITLED}- \`src/a.js\`${rest}`)[0][2];

test("the pr skill's own form is read whole, up to the heading after it", () => {
  const files = changed("src/lib/invoices/access.ts", "src/lib/invoices/access.test.ts");
  const description = `- **Viewers see no Edit button**, but "You can view this invoice, but not edit it."

### Read these first
**Permission check**
- \`src/lib/invoices/access.ts\`: the one rule both routes ask, so a mistake here opens every invoice

Can be skipped: the generated types and the lockfile.

## How it was checked
- [x] "Viewers can't edit" (covered by \`src/lib/invoices/access.test.ts\`, viewer is refused)
`;
  assert.deepEqual(picked(description, files), [
    [
      "src/lib/invoices/access.ts",
      "Permission check",
      "the one rule both routes ask, so a mistake here opens every invoice",
    ],
  ]);
  // What can be skipped, and why, is words of the author's that no row says.
  assert.doesNotMatch(withoutList(description, files), /Read these first|Permission check|the one rule/);
  assert.match(withoutList(description, files), /Can be skipped: the generated types[^]*How it was checked/);
});

test("a list gives its files in its own order, each with its part and why", () => {
  const text = [
    "# Faster search",
    "Some words about `README.md`.",
    "",
    "## Read these first",
    "",
    "- `src/b.js` starts it",
    "",
    "**Search**",
    "",
    "- `lib/search/rank.js`: puts the best first",
    "  and keeps ties steady",
    "- `gone.js` isn't here",
    "",
    "### The rest:",
    "1. `src/a.js`",
    "",
    "## Testing",
    "- `README.md` was read",
  ];
  const expected = [
    ["src/b.js", "", "starts it"],
    ["lib/search/rank.js", "Search", "puts the best first and keeps ties steady"],
    ["src/a.js", "The rest", ""],
  ];
  for (const end of ["\n", "\r\n", "\r"]) {
    assert.deepEqual(picked(text.join(end)), expected);
    assert.equal(listIn(text.join(end), FILES).unmatched, 1);
  }
  assert.equal(listIn(text.join("\n"), FILES).items[0].file, FILES[1]);
});

test("a description without a list gives none, and a list of files that didn't change says so", () => {
  for (const none of [
    null,
    undefined,
    "",
    7,
    "## Summary\n- `src/a.js` x",
    "Please read these first and `src/a.js`",
    "Read these first",
  ])
    assert.equal(listIn(none, FILES), null);
  assert.deepEqual(listIn(`${TITLED}- \`x.js\` a\n- \`y/z.js\` b`, FILES), { items: [], unmatched: 2 });
  assert.deepEqual(listIn(`${TITLED}\`y/z.js\` b\n\`run()\` c`, FILES), { items: [], unmatched: 1 });
  assert.equal(listIn(`${"x".repeat(200_000)}\n${TITLED}- \`src/a.js\``, FILES), null); // Longer than GitHub lets one be.
  assert.deepEqual(listIn(`${TITLED}- \`x.js\` a`, []), { items: [], unmatched: 1 });
});

test("the title is found at any level, in bold, or as a line with a colon", () => {
  for (const title of [
    "# Read these first",
    "###### READ THESE FIRST:",
    "## **Read these first** ##",
    "## 👀 Read these first!",
    "**Read these first**",
    "**Read these first:**",
    "__read these first__:",
    "Read these first:",
    "> ## Read these first",
  ])
    assert.deepEqual(picked(`${title}\n\n- \`src/a.js\` x`), [["src/a.js", "", "x"]], title);
  for (const not of [
    "##Read these first",
    "####### Read these first",
    "## Read these first of all",
    "## Don't read these first",
  ])
    assert.equal(picked(`${not}\n- \`src/a.js\` x`), null, not);
});

test("the list ends at the next heading like its own, and under a bold title also at words of their own", () => {
  assert.deepEqual(paths("- `src/a.js`\n\nSome words.\n\n- `src/b.js`\n# Next\n- `README.md`"), [
    "src/a.js",
    "src/b.js",
  ]);
  const of = (after) =>
    picked(`**Read these first**\n\n- \`src/a.js\` x\n${after}\n- \`README.md\``).map(([path]) => path);
  assert.deepEqual(of("###### Notes"), ["src/a.js"]);
  assert.deepEqual(of("\nTested by hand.\n"), ["src/a.js"]);
  assert.deepEqual(of("---"), ["src/a.js"]);
  assert.deepEqual(of("\n**Docs**"), ["src/a.js", "README.md"]);
});

test("of several lists, the first with a changed file is read", () => {
  const text = `${TITLED}- \`no.js\`\n${TITLED}- \`src/a.js\` this\n${TITLED}- \`src/b.js\` not this`;
  assert.deepEqual(listIn(text, FILES), { items: [{ file: FILES[0], part: "", why: "this" }], unmatched: 0 });
});

test("a list nobody sees on the page doesn't count", () => {
  const list = `${TITLED}- \`src/a.js\` x\n`;
  for (const hidden of [
    `<!--\n${list}-->`,
    `<!-- ${list}`,
    `text <!-- a\n\n${list}`,
    `\`\`\`md\n${list}\`\`\`\n`,
    `\`\`\`\n${list}`,
    `~~~~\n${list}~~~\n${list}~~~~`,
    `- \`\`\`\n${list}`,
  ])
    assert.equal(picked(hidden), null, hidden);
  for (const seen of [
    `<!-- a -->\n${list}`,
    `<!-->\n${list}`,
    `Use \`<!--\` here\n${list}`,
    `\`\`\`\nx\n\`\`\`\n${list}`,
    `\`\`\`a\`\`\`\n${list}`,
  ])
    assert.equal(picked(seen)?.length, 1, seen);
  assert.deepEqual(paths("<!-- - `src/b.js` -->\n- `src/a.js` x\n```\n- `README.md`\n```"), ["src/a.js"]);
  assert.equal(why(" one <!-- two --> three"), "one three");
});

test("a line may have any bullet, box, or mark between the path and why", () => {
  for (const line of [
    "- `src/a.js` why",
    "1. `src/a.js`: why",
    "2) `src/a.js` – why",
    "* [ ] `src/a.js` - why",
    "+ [x] `src/a.js` — why",
    "`src/a.js` why",
    "- `src/a.js` (why)",
    "- `src/a.js` (why",
    "- **`src/a.js`**: why",
    "- **`src/a.js`:** why",
    "- [`src/a.js`](https://x.y/a_(b)) why",
    "- [**`src/a.js`**](x) → why",
    "- ``src/a.js`` why",
    "  - `src/a.js`\n    why",
    "- `src/a.js`\nwhy",
    "- `src/a.js`\n\n  why",
    "- `src/a.js`\n  - why",
    "**`src/a.js`**\nwhy",
  ])
    assert.deepEqual(picked(TITLED + line), [["src/a.js", "", "why"]], line);
  assert.equal(why(" why\n---\nmore"), "why");
  assert.equal(why(" why\n  - a point of its own\n    and more"), "why");
  assert.equal(why(" (new) the core"), "(new) the core");
  assert.equal(why(" `--force` works"), "--force works");
  assert.equal(why(" (calls `run()` twice)"), "calls run() twice");
});

test("a group's name can be bold, bold after a bullet, or a folder", () => {
  for (const name of [
    "**Search**",
    "**Search:**",
    "__Search__",
    "**Search**:",
    "- **Search**",
    "#### Search ##",
    "**<b>Search</b>**",
  ])
    assert.deepEqual(picked(`${TITLED}${name}\n- \`src/a.js\` x`), [["src/a.js", "Search", "x"]], name);
  assert.deepEqual(picked(`${TITLED}**\`lib/search/\`**\n- \`lib/search/rank.js\` x`), [
    ["lib/search/rank.js", "lib/search/", "x"],
  ]);
  assert.deepEqual(picked(`${TITLED}**Search** is new\n- \`src/a.js\` x`), [["src/a.js", "", "x"]]);
});

test("a path is found however it's written, and never when it could be two", () => {
  const is = (written, ...expected) => assert.deepEqual(paths(`- \`${written}\` x`), expected, written);
  for (const same of [
    "src/a.js",
    "./src/a.js",
    "/src/a.js",
    "src\\a.js",
    "src/a.js:120",
    "src/a.js:10-20",
    "src/a.js:3:7",
    "src/a.js#L10",
    "src/a.js#L10-L20",
    " src/a.js ",
    "b/src/a.js",
    "a.js",
    "SRC/A.js",
    "A.JS",
  ])
    is(same, "src/a.js");
  for (const folder of ["lib/search", "lib/search/", "lib/search/*", "lib/search/**", "./lib/search/", "Lib/Search"])
    is(folder, "lib/search/index.js", "lib/search/rank.js");
  is("index.js");
  is("x/index.js", "lib/x/index.js");
  is("lib/sea");
  is("ank.js");
  for (const nothing of ["/", ".", "*", "**", "./", "..", "../src/a.js"]) is(nothing);
  // A changed file really in a folder called a wins over git's own a/.
  const both = changed("a/x.js", "x.js", "A/x.js", "dir/n:12", "dir/n");
  assert.deepEqual(paths("- `a/x.js`", both), ["a/x.js"]);
  assert.deepEqual(paths("- `x.js`", both), ["x.js"]);
  assert.deepEqual(paths("- `dir/n:12`", both), ["dir/n:12"]);
  const maps = changed("x/b.js.map", "x/b.js", "x/a/c.js");
  assert.deepEqual(paths("- `x`", maps), ["x/a/c.js", "x/b.js", "x/b.js.map"]);
  // Two folders that differ only in letter case aren't told apart by a third way to write them.
  assert.deepEqual(paths("- `SRC/x.js`\n- `SRC`", changed("src/x.js", "Src/x.js")), []);
});

test("a renamed file is found by either name and every way to write the move", () => {
  for (const line of [
    "`old/name.js` x",
    "`new/name.js` x",
    "`old/name.js` → `new/name.js` x",
    "`old/name.js` -> `new/name.js`: x",
    "`old/name.js => new/name.js` x",
    "`{old => new}/name.js` x",
    "`name.js` x",
    "`old/` x",
  ])
    assert.deepEqual(picked(`${TITLED}- ${line}`), [["new/name.js", "", "x"]], line);
  assert.deepEqual(paths("- `src/{ => in}/x.js`\n- `lib/{in => }/y.js`", changed("src/in/x.js", "lib/y.js")), [
    "src/in/x.js",
    "lib/y.js",
  ]);
  // Its old name is taken again by a new file, which a line about the move doesn't mean.
  assert.deepEqual(paths("- `old/name.js` → `new/name.js`", [...changed("old/name.js"), FILES.at(-1)]), [
    "new/name.js",
  ]);
  // Where a copy came from didn't change.
  assert.deepEqual(paths("- `from.js`", [{ path: "to.js", oldPath: "from.js", status: "C" }]), []);
});

test("paths joined at the start of a line all count, and those later in the why don't", () => {
  for (const line of [
    "`src/a.js`, `src/b.js`",
    "`src/a.js` and `src/b.js`:",
    "`src/a.js` & `src/b.js`",
    "`src/a.js` + `src/b.js` -",
    "`src/a.js`/`src/b.js`",
    "**`src/a.js`**, and [`src/b.js`](u)",
    "[`src/a.js`, `src/b.js`](u)",
  ])
    assert.deepEqual(
      picked(`${TITLED}- ${line} x`).map(([path]) => path),
      ["src/a.js", "src/b.js"],
      line,
    );
  assert.deepEqual(picked(`${TITLED}- \`src/a.js\` calls \`src/b.js\`\n  \`README.md\` too`), [
    ["src/a.js", "", "calls src/b.js README.md too"],
  ]);
  assert.equal(why(", `run()` changed"), "run() changed");
});

test("a file named twice keeps its first place, and a folder adds only what's left in it", () => {
  assert.deepEqual(picked(`${TITLED}- \`lib/search/rank.js\` one\n- \`lib/search/\` two\n- \`rank.js\` three`), [
    ["lib/search/rank.js", "", "one"],
    ["lib/search/index.js", "", "two"],
  ]);
  assert.equal(listIn(`${TITLED}- \`src/a.js\`\n- \`src/a.js\``, FILES).unmatched, 0);
});

test("what a stranger wrote is shown as plain words of a sane length", () => {
  assert.equal(
    why(' ![x](http://t/p.png)[![a](b)](c) <img src="x" onerror=y> see [the docs](http://e) <b>now</b>'),
    "see the docs now",
  );
  assert.equal(
    why(" **bold** _soft_ *it* ~~gone~~ snake_case 2 * 3 `__init__` `<T>` \\*star\\*"),
    "bold soft it gone snake_case 2 * 3 __init__ <T> *star*",
  );
  assert.equal(why(" a\u202eb\u200bc\u0007d\ue041\ufeff\t\t e"), "abcd e");
  assert.equal(why(" a < b and c > d"), "a < b and c > d");
  const long = why(` ${"x".repeat(298)}${"😀".repeat(50)}`);
  assert.equal(long, `${"x".repeat(298)}…`);
  assert.equal(why(` ${"word ".repeat(1000)}`).length, 300);
  assert.equal(picked(`${TITLED}**${"p".repeat(500)}**\n- \`src/a.js\``)[0][1].length, 60);
});

test("names every object has are only names", () => {
  const files = changed("__proto__", "constructor", "src/toString");
  assert.deepEqual(
    picked(
      `${TITLED}**__proto__**\n- \`__proto__\` a\n**constructor**\n- \`constructor\` b\n- \`hasOwnProperty\` c\n- \`toString\` d`,
      files,
    ),
    [
      ["__proto__", "proto", "a"],
      ["constructor", "constructor", "b"],
      ["src/toString", "constructor", "d"],
    ],
  );
});

const MOST = 65_536,
  fill = (piece, most = MOST) => piece.repeat(Math.ceil(most / piece.length)).slice(0, most);

test("a hostile description stays fast", () => {
  // One for each pattern in list.js that looks ahead for an end.
  const pieces = [
    "`",
    "[",
    "<!--",
    "**",
    "- ",
    "#",
    "_",
    "(",
    "<a",
    " ",
    "`a",
    "[a](",
    "![",
    "[a]((x)",
    "/",
    ":1",
    "`a`,",
    ". ",
  ];
  const starts = ["", `${TITLED}- \`src/a.js\` (`, `${TITLED}- \``];
  for (const piece of [...pieces, "~~~\n", "\n", TITLED, "Read these first:\n", "**a**\n", "- `src`\n"])
    for (const start of starts)
      for (const end of ["x", ")x"]) {
        const text = start + fill(piece) + end,
          from = process.cpuUsage(); // Its own work, since a busy computer takes longer over anything.
        listIn(text, FILES);
        const took = process.cpuUsage(from).user / 1000;
        assert.ok(took < 1000, `${JSON.stringify([start, piece, end])} took ${took}`);
      }
});

test("a huge description, and huge paths named by thousands of lines, stay fast", () => {
  const deep = fill("very-long-folder/", 3900);
  const files = Array.from({ length: 3000 }, (_, i) => ({
    path: `src/${deep}${i}/index.js`,
    oldPath: `was/${deep}${i}/index.js`,
    status: "R",
  }));
  const variants = Array.from({ length: 5000 }, (_, i) =>
    [..."srcfolder"].map((c, at) => ((i >> at) & 1 ? c.toUpperCase() : c)).join(""),
  );
  const texts = {
    "5 MB": fill("- `src/a.js` and more words\n", 5_000_000),
    "5 MB of one line": fill("`[<!--", 5_000_000),
    folder: fill("- `src` x\n", 2 * MOST),
    ambiguous: fill("- `index.js` x\n", 2 * MOST),
    "missing names": Array.from({ length: 9000 }, (_, i) => `- \`n${i}.js\``).join("\n"),
    "letter case": variants.map((name) => `- \`${name}\``).join("\n"),
    nested: Array.from({ length: 200 }, (_, i) => `- \`src/${"very-long-folder/".repeat(i)}\``).join("\n"),
    joined: `- ${fill("`src`, ", 2 * MOST)}`,
    "a long path": `- \`${files[7].path}\` x`,
  };
  const cased = files.map((file) => ({ ...file, path: file.path.replace("src", "SrcFolder") }));
  for (const [name, text] of Object.entries(texts)) {
    const from = process.cpuUsage(),
      { items } = listIn(TITLED + text, name === "letter case" ? cased : files);
    const took = process.cpuUsage(from).user / 1000;
    if (process.env.TIMES) console.log(name, Math.round(took), items.length);
    assert.ok(took < 4000, `${name} took ${took}`);
    if (["folder", "letter case", "nested", "joined"].includes(name)) assert.equal(items.length, 3000, name);
    if (name === "a long path") assert.equal(items[0].file, files[7]);
  }
});

test("no mix of these pieces makes it fail, or give a file that isn't there or is there twice", () => {
  const pieces = [
    "## Read these first\n",
    "**Read these first**\n",
    "Read these first:\n",
    "- ",
    "- `src/a.js` ",
    "\n- `src/b.js`",
    "\n`lib/search/`, ",
    "\n**Search**\n",
    "`name.js`",
    "`",
    "``",
    "src/a.js",
    "lib/search/",
    "old/name.js",
    " → ",
    "**",
    "__",
    "Search",
    "<!--",
    "-->",
    "```",
    "~~~",
    "\n",
    "\n",
    "\r\n",
    "\r",
    "  ",
    "[",
    "](",
    ")",
    "(",
    "#",
    "### x",
    ", ",
    " and ",
    "\\",
    ":12",
    "{old => new}/name.js",
    "why",
    "<b",
    ">",
    "\ud83d",
    "\ude00",
    "\u202e",
    "__proto__",
    "/",
    "*",
    "![",
    "a/",
    "\0",
    "\ue060",
  ];
  // The same mixes each time, so a failure can be run again.
  let seed = 7;
  const next = (most) => (seed = (seed * 48_271) % 2_147_483_647) % most;
  const known = new Set(FILES);
  let picks = 0;
  for (let run = 0; run < 20_000; run++) {
    const text = (run % 2 ? TITLED : "") + Array.from({ length: next(40) }, () => pieces[next(pieces.length)]).join("");
    const got = listIn(text, FILES);
    if (!got) continue;
    const files = got.items.map(({ file }) => file);
    picks += files.length;
    assert.ok(files.every((file) => known.has(file)) && new Set(files).size === files.length, JSON.stringify(text));
    for (const { part, why: says } of got.items)
      assert.ok(
        !/[\p{Cc}\p{Cf}\p{Co}\p{Cs}]|^\s|\s$/u.test(part + says) && says.length <= 300 && part.length <= 60,
        JSON.stringify([text, part, says]),
      );
  }
  assert.ok(picks > 5000, `${picks}`);
});

test("the list ends where the files to skip start", () => {
  for (const said of [
    "**You can skip**",
    "### Safe to ignore",
    "**Skipped:**",
    "Everything else can be skipped:",
    "No need to read these:",
  ])
    assert.deepEqual(paths(`- \`src/a.js\`: the core\n\n${said}\n- \`src/b.js\`: made by a tool`), ["src/a.js"], said);
  // A part can be about skipping.
  assert.deepEqual(picked(`${TITLED}**Skip links**\n- \`src/a.js\``), [["src/a.js", "Skip links", ""]]);
});

test("a line may get to its path after some words, which then are the why", () => {
  assert.deepEqual(
    picked(
      `${TITLED}- Start with \`src/a.js\`: the core\n- 🔥 \`src/b.js\`: next\n- **Core:** \`rank.js\` the order\n- See \`src/gone.js\`\n- Run \`npm test\``,
    ),
    [
      ["src/a.js", "", "Start with src/a.js: the core"],
      ["src/b.js", "", "next"],
      ["lib/search/rank.js", "", "Core: rank.js the order"],
    ],
  );
  assert.equal(listIn(`${TITLED}- See \`src/gone.js\`\n- Run \`npm test\``, FILES).unmatched, 1);
});

test("the title may say more, fold the list away or share a line with it, and the list may be a table", () => {
  const both = ["src/a.js", "src/b.js"],
    list = "\n- `src/a.js`\n- `src/b.js`",
    pathsOf = (text) => picked(text)?.map(([path]) => path);
  for (const title of [
    "## Read these first (in this order)",
    "## Read these first, in order",
    "**Read these first: the core**",
    "<details><summary>Read these first</summary>\n",
  ])
    assert.deepEqual(pathsOf(title + list), both, title);
  assert.deepEqual(pathsOf("**Read these first:** `src/a.js`, `src/b.js`\n\nMore words."), both);
  assert.deepEqual(picked(`${TITLED}| File | Why |\n| --- | --- |\n| \`src/a.js\` | the core |\n| \`src/b.js\` | |`), [
    ["src/a.js", "", "the core"],
    ["src/b.js", "", ""],
  ]);
  assert.equal(pathsOf(`## Why you should read these first${list}`), undefined);
});

test("a file listed again under another part belongs to both, and one repeated under the same part doesn't", () => {
  const text =
    "## Read these first\n### Chats\n- `src/a.js` merges\n- `src/a.js` again\n### Sign-in\n- `src/a.js` asks who";
  const files = [{ path: "src/a.js" }];
  assert.deepEqual(listIn(text, files).items, [
    { file: files[0], part: "Chats", why: "merges", also: [{ part: "Sign-in", why: "asks who" }] },
  ]);
});

test("the description without its list keeps every other line, a comment over it and what comes after", () => {
  const files = [{ path: "a.js" }],
    list = "## Read these first\n- `a.js` why\n\n",
    over = "What it does.\n\n<!--\nnot\nseen\n-->\n";
  assert.equal(withoutList(`${over}${list}## Testing\nBy hand.`, files), `${over}## Testing\nBy hand.`);
  assert.equal(withoutList(`${over}${list}You can skip the rest.`, files), `${over}You can skip the rest.`);
  assert.equal(withoutList(`${over}${list}`.replaceAll("\n", "\r\n"), files), over.trimEnd());
  assert.equal(withoutList(over, files), over);
});

test("a list written as a table has the path of its first cell and the why of another, with no bars", () => {
  const table = (...rows) => picked(TITLED + rows.join("\n")),
    both = [
      ["src/a.js", "", "the core"],
      ["src/b.js", "", "asks it"],
    ];
  assert.deepEqual(
    table(
      "",
      "| File | Size | Why |",
      "|---|--:|---|",
      "| `src/a.js` | +12 / -3 | the core |",
      "| `src/b.js` | +1 | asks it |",
    ),
    both,
  );
  // The why's own column is the one that counts, wherever it stands.
  assert.deepEqual(
    table(
      "| File | Why read it | Size |",
      "|:--|:-:|--:|",
      "| `src/a.js` | the core | 12 |",
      "| `src/b.js` | asks it | 1 |",
    ),
    both,
  );
  // With no name to go by it's the last cell with words in it.
  assert.deepEqual(table("| | | |", "|-|-|-|", "| `src/a.js` | 12 | the core |", "| `src/b.js` | asks it | 1 |"), both);
  assert.deepEqual(
    table("| # | File | Why |", "|-|-|-|", "| 1 | `src/a.js` | the core |", "| 2 | `src/b.js` | asks it |"),
    both,
  );
  // Nothing but a path stands in that cell, so it's one without its backticks too, or as a link's words.
  assert.deepEqual(
    table(
      "File | Why",
      "--- | ---",
      "src/a.js | the core",
      "[src/b.js](https://github.com/o/r/blob/x/src/b.js) | asks it",
    ),
    both,
  );
  assert.deepEqual(table("| File | Why |", "|-|-|", "| `src/a.js` | one \\| two |"), [["src/a.js", "", "one | two"]]);
  assert.deepEqual(table("| File | Why |", "|-|-|", "| `src/a.js` |"), [["src/a.js", "", ""]]);
  assert.deepEqual(table("| File | Why |", "|-|-|", "| **Sign-in** | |", "| `src/a.js` | the core |"), [
    ["src/a.js", "Sign-in", "the core"],
  ]);
  assert.equal(
    listIn(`${TITLED}| File | Why |\n|-|-|\n| src/gone.js | went |\n| \`src/a.js\` | is |`, FILES).unmatched,
    1,
  );
});

test("a table's paths need no backticks, however they're written", () => {
  const files = ["app/(auth)/page.tsx", "app/[id]/page.tsx", "src/a.ts", "src/b.ts", "Makefile"].map((path) => ({
      path,
    })),
    read = (cell) => {
      const { items, unmatched } = listIn(`${TITLED}| File | Why |\n|-|-|\n| ${cell} | the core |`, files);
      return [items.map(({ file, why }) => [file.path, why]), unmatched];
    };
  for (const [cell, ...paths] of [
    ["app/(auth)/page.tsx", "app/(auth)/page.tsx"],
    ["app/[id]/page.tsx", "app/[id]/page.tsx"],
    ["[app/[id]/page.tsx](https://github.com/o/r/blob/x/app/[id]/page.tsx)", "app/[id]/page.tsx"],
    ["**src/a.ts**", "src/a.ts"],
    ["Makefile", "Makefile"],
    ["src/a.ts, src/b.ts", "src/a.ts", "src/b.ts"],
    ["`src/a.ts` and `src/b.ts`", "src/a.ts", "src/b.ts"],
  ])
    assert.deepEqual(read(cell), [paths.map((path) => [path, "the core"]), 0], cell);
  for (const cell of ["src/(gone)/x.ts", "src/gone.ts"]) assert.deepEqual(read(cell), [[], 1], cell);
});

test("a description is gone through once, however often its list is asked for", () => {
  const files = [{ path: "src/a.js" }];
  let reads = 0;
  const found = new Proxy(files, {
    get(all, key) {
      if (key === "filter") reads++;
      return all[key];
    },
  });
  const text = `Words.\n\n${TITLED}- \`src/a.js\` why`;
  listIn(text, found);
  withoutList(text, found);
  listIn(text, found);
  assert.equal(reads, 1);
});

test("a table's title may be the name of its first column, and what comes after the table isn't in it", () => {
  const table = "| Read these first | Why |\n|---|---|\n| `src/a.js` | the core |\n",
    after = "\nCan be skipped: `src/b.js`.\n\n## Testing\n| `src/b.js` | by hand |";
  assert.deepEqual(picked(table + after), [["src/a.js", "", "the core"]]);
  assert.equal(withoutList(`What it does.\n\n${table}${after}`, FILES), `What it does.\n\n${after.slice(1)}`);
  const long = `| File | Why |\n|-|-|\n| ${".".repeat(100_000)} x | ${"|".repeat(20_000)}`,
    began = process.cpuUsage();
  assert.equal(listIn(TITLED + long, FILES).items.length, 0);
  assert.ok(process.cpuUsage(began).user < 500_000, "a table made to be slow isn't");
});
