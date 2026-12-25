// node --test herdr-app/mods/tc-files/files.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { rankFiles, parseGrep, grepPlan, lineNow, editorCommand, wslAddress } from "./files.js";

const REPO = [
  "README.md",
  "install.sh",
  "docs/resync.md",
  "herdr-app/badge.mjs",
  "herdr-app/mods/tc-changes/main.js",
  "herdr-app/mods/tc-changes/diff.js",
  "herdr-app/mods/tc-files/main.js",
  "herdr-app/mods/tc-files/files.js",
  "plugins/tc/skills/review/SKILL.md",
  "plugins/tc/skills/review/references/domain-main-notes.md",
];

test("a file named like the query comes first, ahead of longer names that contain it", () => {
  const ranked = rankFiles(REPO, "diff").map((m) => m.path);
  assert.equal(ranked[0], "herdr-app/mods/tc-changes/diff.js");
  const main = rankFiles(REPO, "main").map((m) => m.path);
  assert.deepEqual(main.slice(0, 2), ["herdr-app/mods/tc-files/main.js", "herdr-app/mods/tc-changes/main.js"]);
  assert.equal(main[2], "plugins/tc/skills/review/references/domain-main-notes.md");
});

test("letters typed in order find a file across folders, and the hits mark those letters", () => {
  const [m] = rankFiles(["herdr-app/mods/tc-changes/main.js"], "tcmain");
  assert.ok(m, "expected tcmain to match");
  assert.equal(m.hits.map((i) => "herdr-app/mods/tc-changes/main.js"[i]).join(""), "tcmain");
});

test("quick open ignores case and spaces, and leaves out paths that don't contain the letters", () => {
  assert.deepEqual(
    rankFiles(REPO, "Re Sync").map((m) => m.path),
    ["docs/resync.md"],
  );
  assert.deepEqual(rankFiles(REPO, "zzz"), []);
  assert.deepEqual(rankFiles(REPO, "  "), []);
});

test("quick open returns the best matches up to the limit, wherever they sit in the list", () => {
  // Best last, so a scan that stopped at the first 50 matches would get it wrong.
  const many = Array.from({ length: 500 }, (_v, i) => `src/file-${i}.ts`).reverse();
  const ranked = rankFiles(many, "file", 50).map((m) => m.path);
  // Shorter paths win, and equal scores go by path: file-0 to file-9, then file-10 on.
  const expected = [
    ...Array.from({ length: 10 }, (_v, i) => `src/file-${i}.ts`),
    ...Array.from({ length: 40 }, (_v, i) => `src/file-${i + 10}.ts`),
  ];
  assert.deepEqual(ranked, expected);
});

test("search hits group by file in git's order, keeping colons in paths and text", () => {
  const out =
    'src/a:b.ts\u000012\u0000const url = "http://x";\nsrc/a:b.ts\u000040\u0000url()\r\nREADME.md\u00003\u0000see url\n';
  const { groups, count, limited } = parseGrep(out);
  assert.equal(count, 3);
  assert.equal(limited, false);
  assert.deepEqual(groups, [
    {
      path: "src/a:b.ts",
      hits: [
        { line: 12, text: 'const url = "http://x";' },
        { line: 40, text: "url()" },
      ],
    },
    { path: "README.md", hits: [{ line: 3, text: "see url" }] },
  ]);
});

test("search stops at the cap and says so, and cuts very long lines", () => {
  const out = Array.from({ length: 5 }, (_v, i) => `big.txt\u0000${i + 1}\u0000${"x".repeat(400)}`).join("\n");
  const { groups, count, limited } = parseGrep(out, 3);
  assert.equal(count, 3);
  assert.equal(limited, true);
  assert.equal(groups[0].hits[0].text.length, 301);
  assert.ok(groups[0].hits[0].text.endsWith("…"));

  const [
    {
      hits: [{ text }],
    },
  ] = parseGrep(`min.js\u00001\u0000${"x".repeat(900)}Panel${"y".repeat(900)}`, 3, "panel").groups;
  assert.match(text, /^…x+Panely+…$/, "keeping the part around the match");
});

test("search splits those files into batches that fit on a command line, keeping their order", () => {
  const counts = ["aaaa", "bbbb", "cccc", "a-very-long-name"].map((p) => `${p}\u00001`).join("\n");
  assert.deepEqual(grepPlan(counts, 2000, 16).batches, [["aaaa", "bbbb"], ["cccc"], ["a-very-long-name"]]);
});

test("VS Code opens the file at the line, with the Windows launcher named in full", () => {
  assert.deepEqual(editorCommand("C:/repo/a b.ts", 12, true), { cmd: "code.cmd", args: ["-g", "C:/repo/a b.ts:12"] });
  assert.deepEqual(editorCommand("/repo/a.ts", null, false), { cmd: "code", args: ["-g", "/repo/a.ts"] });
  assert.equal(wslAddress("Tux", "/home/me/a b&c.ts", 12), "vscode://vscode-remote/wsl+Tux/home/me/a%20b%26c.ts:12");
});

test("a line is found again after its file changed above it, below it, on both sides and right on it", () => {
  const old = ["a", "b", "same", "c", "same", "d", "e"],
    at = (now, line) => lineNow(old.join("\n"), now.join("\n"), line);
  assert.equal(at(["new", ...old], 4), 5);
  assert.equal(at([...old, "new"], 4), 4);
  assert.equal(at(["new", ...old.slice(1), "end"], 4), 4, "one replaced above, one added below");
  assert.equal(at(["x", "y", ...old, "end"], 5), 7, "a line that is in there twice goes by its neighbor");
  assert.equal(at(["a", "b", "same", "d", "e", "end"], 4), 4, "its own line gone, it's where that was");
  assert.equal(at(["z"], 6), 1, "never past the end");
});

test("what Go to file finds doesn't depend on what was typed before it", () => {
  const paths = [];
  for (let i = 0; i < 40; i++)
    paths.push(
      `src/cart/item${i}.js`,
      `docs/card-${i}.md`,
      `lib/c/a/r/t${i}.ts`,
      `cart${i}/index.js`,
      `Cargo${i}.toml`,
    );
  for (const typed of [
    ["c", "ca", "cart", "cart1", "ca", "x", "cat"],
    ["t", "ts", "i", "it", "item3"],
  ])
    for (const query of typed) {
      const best = rankFiles([...paths], query, 7);
      assert.deepEqual(rankFiles(paths, query, 7), best, query);
      assert.deepEqual(best, rankFiles([...paths], query, paths.length).slice(0, 7), `${query}, among all it fits`);
    }
});
