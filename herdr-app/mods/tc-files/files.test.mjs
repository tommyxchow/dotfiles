// node --test herdr-app/mods/tc-files/files.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { KINDS, kindOf, rankFiles, isIgnored, parseGrep, grepPlan, matchRanges, hitText, lineNow, lineRange, editorCommand } from "./files.js";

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
  const [m] = rankFiles(["herdr-app/mods/tc-changes/main.js"], "tcmain");
  assert.ok(m, "expected tcmain to match");
  assert.equal(m.hits.map(i => "herdr-app/mods/tc-changes/main.js"[i]).join(""), "tcmain");
});

test("letters that all fit in the file name are marked there, and that beats a match spread across folders", () => {
  const [panel] = rankFiles(["src/changes-panel.js"], "chpan");
  assert.equal(panel.hits.map(i => "src/changes-panel.js"[i]).join(""), "chpan");
  assert.ok(panel.hits.every(i => i >= "src/".length), `expected every hit in the file name, got ${panel.hits}`);
  const [spread] = rankFiles(["src/c/h/p/a/n/long-name.ts"], "chpan");
  assert.ok(panel.score > spread.score, `expected ${panel.score} > ${spread.score}`);
});

test("quick open ignores case and spaces, and leaves out paths that don't contain the letters", () => {
  assert.deepEqual(rankFiles(REPO, "Re Sync").map(m => m.path), ["docs/resync.md"]);
  assert.deepEqual(rankFiles(REPO, "zzz"), []);
  assert.deepEqual(rankFiles(REPO, "  "), []);
});

test("quick open returns the best matches up to the limit, wherever they sit in the list", () => {
  // Best last, so a scan that stopped at the first 50 matches would get it wrong.
  const many = Array.from({ length: 500 }, (_v, i) => `src/file-${i}.ts`).reverse();
  const ranked = rankFiles(many, "file", 50).map(m => m.path);
  // Shorter paths win, and equal scores go by path: file-0 to file-9, then file-10 on.
  const expected = [...Array.from({ length: 10 }, (_v, i) => `src/file-${i}.ts`), ...Array.from({ length: 40 }, (_v, i) => `src/file-${i + 10}.ts`)];
  assert.deepEqual(ranked, expected);
});

test("any whitespace starts a word, and the length penalty counts the path as written", () => {
  assert.equal(rankFiles(["a/x　mxn.ts"], "mn")[0].score, rankFiles(["a/x mxn.ts"], "mn")[0].score);
  assert.equal(rankFiles(["İİİ/abc.ts"], "abc")[0].score, rankFiles(["III/abc.ts"], "abc")[0].score);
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

  const [{ hits: [{ text }] }] = parseGrep(`min.js\u00001\u0000${"x".repeat(900)}Panel${"y".repeat(900)}`, 3, "panel").groups;
  assert.match(text, /^…x+Panely+…$/, "keeping the part around the match");
});

test("search fetches lines only from the files its first hits come from, at most 20 a file", () => {
  // git grep --count -z: path NUL count, one file a line, in git's order.
  const counts = "a.txt\u0000500\nsrc/b:c.ts\u00003\nd.md\u000012\ne.md\u00001\n";
  assert.deepEqual(grepPlan(counts, 30), { batches: [["a.txt", "src/b:c.ts", "d.md"]], limited: true, capped: ["a.txt"] });
  assert.deepEqual(grepPlan(counts, 36), { batches: [["a.txt", "src/b:c.ts", "d.md", "e.md"]], limited: false, capped: ["a.txt"] });
  assert.deepEqual(grepPlan("", 2000), { batches: [], limited: false, capped: [] });
});

test("search splits those files into batches that fit on a command line, keeping their order", () => {
  const counts = ["aaaa", "bbbb", "cccc", "a-very-long-name"].map(p => `${p}\u00001`).join("\n");
  assert.deepEqual(grepPlan(counts, 2000, 16).batches, [["aaaa", "bbbb"], ["cccc"], ["a-very-long-name"]]);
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

test("VS Code opens the file at the line, with the Windows launcher named in full", () => {
  assert.deepEqual(editorCommand("C:/repo/a b.ts", 12, true), { cmd: "code.cmd", args: ["-g", "C:/repo/a b.ts:12"] });
  assert.deepEqual(editorCommand("/repo/a.ts", null, false), { cmd: "code", args: ["-g", "/repo/a.ts"] });
});

test("a search hit's line is cut to its row with the match whole and an ellipsis where text was lost", () => {
  assert.equal(hitText("open the panel", "panel", 14), "open the panel", "a line that fits is left alone");
  assert.equal(hitText("the panel opens wide", "panel", 12), "the panel o…");
  assert.equal(hitText("a long way in before the panel opens", "panel", 20), "…re the panel opens", "with what follows it");
  assert.equal(hitText("card.rounded(RADIUS).border(1).shadow()", "radius", 20), "…unded(RADIUS).bord…", "both sides of it, since the same words often come before each");
  assert.equal(hitText("x".repeat(30) + "panel", "panel", 8), "…xpanel", "a narrow row gives the match its room first");
  assert.equal(hitText("漢字".repeat(10) + "panel" + "漢字".repeat(10), "panel", 16), "…漢字panel漢字…", "a wide character takes two columns");
  assert.equal(hitText("😀😀😀😀😀", "", 6), "😀😀…", "never half a surrogate pair");
  assert.equal(hitText("the panel opens wide", "panel", 0), "the panel opens wide", "before the row is measured, nothing is cut");
});

test("a file's kind comes from its whole name first, then its longest ending", () => {
  const icon = (name) => kindOf(name).icon;
  assert.deepEqual(["nav.js", "nav.test.tsx", "total.py", "main.dart", "deploy.sh", "index.html", "shop.css", "logo.svg", "seed.sql"].map(icon),
    ["code", "code", "parentheses", "box", "terminal", "globe", "palette", "image", "database"]);
  assert.deepEqual([icon("package.json"), icon("package-lock.json")], ["braces", "lock"], "a lock before it's JSON");
  assert.deepEqual([icon("shop.min.css"), icon("user.g.dart"), icon("pnpm-lock.yaml")], ["lock", "lock", "lock"], "made by a tool before it's a language");
  assert.deepEqual([icon("README.MD"), icon("LICENSE"), icon("Dockerfile"), icon("Makefile")], ["file-text", "file-text", "settings", "terminal"], "whatever the case, and with no ending");
  assert.deepEqual([icon("requirements.txt"), icon("CMakeLists.txt"), icon("notes.txt")], ["settings", "settings", "file-text"], "a .txt a tool reads is its settings");
  assert.deepEqual([icon(".gitignore"), icon(".env.local"), icon(".eslintrc.js")], ["settings", "settings", "code"], "a dot at the start is a tool's settings, unless its ending says more");
  assert.deepEqual(["Allo.ttf", "notes.", "js", "", "constructor", "x.constructor", "__proto__"].map(icon), Array(7).fill("file"), "anything else keeps the plain page");
});

test("each kind has its icon in this folder, and no name or ending is in two kinds", () => {
  for (const { icon } of [...KINDS, kindOf("x")]) assert.ok(existsSync(new URL(`${icon}.svg`, import.meta.url)), icon);
  for (const list of ["names", "ends"]) {
    const all = KINDS.flatMap((kind) => kind[list]?.split(" ") ?? []);
    assert.deepEqual(all.filter((one, i) => all.indexOf(one) !== i), []);
  }
});

test("a line is found again after its file changed above it, below it, on both sides and right on it", () => {
  const old = ["a", "b", "same", "c", "same", "d", "e"], at = (now, line) => lineNow(old.join("\n"), now.join("\n"), line);
  assert.equal(at(["new", ...old], 4), 5);
  assert.equal(at([...old, "new"], 4), 4);
  assert.equal(at(["new", ...old.slice(1), "end"], 4), 4, "one replaced above, one added below");
  assert.equal(at(["x", "y", ...old, "end"], 5), 7, "a line that is in there twice goes by its neighbor");
  assert.equal(at(["a", "b", "same", "d", "e", "end"], 4), 4, "its own line gone, it's where that was");
  assert.equal(at(["z"], 6), 1, "never past the end");
});
