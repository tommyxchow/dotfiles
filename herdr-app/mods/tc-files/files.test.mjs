// node --test herdr-app/mods/tc-files/files.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { scorePath, rankFiles, isIgnored, parseGrep, matchRanges, lineRange, editorCommand } from "./files.js";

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
  const ranked = rankFiles(REPO, "diff").map(m => m.path);
  assert.equal(ranked[0], "herdr-app/mods/tc-changes/diff.js");
  const main = rankFiles(REPO, "main").map(m => m.path);
  assert.deepEqual(main.slice(0, 2), ["herdr-app/mods/tc-files/main.js", "herdr-app/mods/tc-changes/main.js"]);
  assert.equal(main[2], "plugins/tc/skills/review/references/domain-main-notes.md");
});

test("a query found in a folder name beats letters scattered along a path", () => {
  const ranked = rankFiles(REPO, "tc-files").map(m => m.path);
  assert.deepEqual(ranked.slice(0, 2).sort(), ["herdr-app/mods/tc-files/files.js", "herdr-app/mods/tc-files/main.js"]);
});

test("letters typed in order find a file across folders, and the hits mark those letters", () => {
  const m = scorePath("herdr-app/mods/tc-changes/main.js", "tcmain");
  assert.ok(m, "expected tcmain to match");
  assert.equal(m.hits.map(i => "herdr-app/mods/tc-changes/main.js"[i]).join(""), "tcmain");
});

test("letters that all fit in the file name are marked there, and that beats a match spread across folders", () => {
  const panel = scorePath("src/changes-panel.js", "chpan");
  assert.equal(panel.hits.map(i => "src/changes-panel.js"[i]).join(""), "chpan");
  assert.ok(panel.hits.every(i => i >= "src/".length), `expected every hit in the file name, got ${panel.hits}`);
  const spread = scorePath("src/c/h/p/a/n/long-name.ts", "chpan");
  assert.ok(panel.score > spread.score, `expected ${panel.score} > ${spread.score}`);
});

test("quick open ignores case and spaces, and leaves out paths that don't contain the letters", () => {
  assert.deepEqual(rankFiles(REPO, "Re Sync").map(m => m.path), ["docs/resync.md"]);
  assert.deepEqual(rankFiles(REPO, "zzz"), []);
  assert.deepEqual(rankFiles(REPO, "  "), []);
});

test("quick open returns at most the limit, best first", () => {
  const many = Array.from({ length: 500 }, (_v, i) => `src/file-${i}.ts`);
  const ranked = rankFiles(many, "file", 50);
  assert.equal(ranked.length, 50);
  assert.ok(ranked.every((m, i) => i === 0 || ranked[i - 1].score >= m.score));
});

test("an entry inside an ignored folder, the folder itself, and a listed file are ignored; a sibling isn't", () => {
  const ignored = new Set(["node_modules/", ".claude/worktrees/", "AGENTS.md"]);
  assert.equal(isIgnored("node_modules", true, ignored), true);
  assert.equal(isIgnored("node_modules/react/index.js", false, ignored), true);
  assert.equal(isIgnored(".claude/worktrees/a/b", true, ignored), true);
  assert.equal(isIgnored("AGENTS.md", false, ignored), true);
  assert.equal(isIgnored(".claude", true, ignored), false);
  assert.equal(isIgnored("node_modules_old", true, ignored), false);
});

test("search hits group by file in git's order, keeping colons in paths and text", () => {
  const out = "src/a:b.ts\u000012\u0000const url = \"http://x\";\nsrc/a:b.ts\u000040\u0000url()\r\nREADME.md\u00003\u0000see url\n";
  const { groups, count, limited } = parseGrep(out);
  assert.equal(count, 3);
  assert.equal(limited, false);
  assert.deepEqual(groups, [
    { path: "src/a:b.ts", hits: [{ line: 12, text: "const url = \"http://x\";" }, { line: 40, text: "url()" }] },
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
});

test("a search hit's query is found in its line whatever the case", () => {
  assert.deepEqual(matchRanges("Url and URL and url", "url"), [[0, 3], [8, 11], [16, 19]]);
  assert.deepEqual(matchRanges("nothing here", ""), []);
});

test("a line's range skips the CRLF ending and stays inside the file", () => {
  const text = "one\r\ntwo\r\nthree";
  assert.deepEqual(lineRange(text, 2), { start: 5, end: 8 });
  assert.deepEqual(lineRange(text, 3), { start: 10, end: 15 });
  assert.deepEqual(lineRange(text, 99), { start: 10, end: 15 });
  assert.deepEqual(lineRange("😀x\ny", 2), { start: 4, end: 5 });
});

test("each editor opens the file at the line, with the Windows launchers named in full", () => {
  assert.deepEqual(editorCommand("code", "C:/repo/a b.ts", 12, true), { cmd: "code.cmd", args: ["-g", "C:/repo/a b.ts:12"] });
  assert.deepEqual(editorCommand("cursor", "/repo/a.ts", 3, false), { cmd: "cursor", args: ["-g", "/repo/a.ts:3"] });
  assert.deepEqual(editorCommand("zed", "/repo/a.ts", 3, false), { cmd: "zed", args: ["/repo/a.ts:3"] });
  assert.deepEqual(editorCommand("code", "/repo/a.ts", null, false), { cmd: "code", args: ["-g", "/repo/a.ts"] });
});
