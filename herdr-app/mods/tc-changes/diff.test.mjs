// node --test herdr-app/mods/tc-changes/diff.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sendFailure } from "../../shared/send.js";
import { textEm } from "../../shared/lines.js";
import { loadMod } from "../../test/fake-host.mjs";

const { displayColumns, diffRows, hunkLabel, mark, changedRange, changeOf, tokenize, segments, syntaxFor, hiddenReason, filterFiles, rowSpans, wrapBreaks, breakPieces, readWrap, wrapText, lineLabel, readOptions, diffFlags, changeStarts, stepChange, nextUnviewed, applyViewed, parseNameStatus, parseNumstat, changedFiles, defaultBranch, findMatches, drawnOffset, quoteRows, oldNumber, splitRows, splitSelection, splitSide, rowPitch, lineNumberDigits, gutterWidth, hunkRange, withGaps, untab, splitLines, lineView, followMarks, LIMITS } = await loadMod("tc-changes/diff.js");

const { reviewMessage } = await loadMod("tc-changes/review-message.js");

const hunk = [
  "@@ -1,4 +1,5 @@",
  " export function nav(status) {",
  '-  if (status === "loading") return null;',
  '+  if (status === "loading") return skeleton();',
  "   return \"links\";",
  "+function skeleton() { return \"...\"; }",
  " }",
];

test("diff rows number each side: removed lines by old line, the rest by new line", () => {
  const rows = diffRows(hunk);
  assert.deepEqual(rows.map(mark), ["@undefined", " 1", "-2", "+2", " 3", "+4", " 5"]);
});

test("a changed line pair marks only the words that differ", () => {
  const rows = diffRows(hunk);
  const removed = rows[2], added = rows[3];
  assert.equal(removed.text.slice(...changeOf(removed)), "null");
  assert.equal(added.text.slice(...changeOf(added)), "skeleton()");
});

test("a pair's word marks are the same whichever line is drawn first", () => {
  const rows = diffRows(hunk);
  const removed = rows[2], added = rows[3];
  assert.equal(added.text.slice(...changeOf(added)), "skeleton()");
  assert.equal(removed.text.slice(...changeOf(removed)), "null");
});

test("a line's width counts wide glyphs as two columns and other characters as one", () => {
  assert.equal(displayColumns("const a = 1;"), 12);
  assert.equal(displayColumns("café"), 4);
  assert.equal(displayColumns("行 10 日本語"), 12);
});

test("a rewritten line gets no word mark, since marking all of it says nothing", () => {
  assert.equal(changedRange("const a = 1;", "return fetch(url);"), null);
});

test("an unpaired added line has no word mark", () => {
  const rows = diffRows(hunk);
  assert.equal(changeOf(rows[5]), undefined);
});

test("a word mark never splits an identifier", () => {
  const range = changedRange("let userName = 1", "let userEmail = 1");
  assert.equal("let userEmail = 1".slice(...range.after), "userEmail");
});

test("code is split into keywords, strings, functions, types, numbers and comments", () => {
  const { tokens } = tokenize('const total = sum(items, 42); // Total', "slash");
  assert.deepEqual(tokens.filter(t => t.kind !== "plain"), [
    { text: "const", kind: "keyword" },
    { text: "sum", kind: "function" },
    { text: "42", kind: "number" },
    { text: "// Total", kind: "comment" },
  ]);
  assert.equal(tokens.map(t => t.text).join(""), 'const total = sum(items, 42); // Total');
});

test("strings keep escaped quotes inside them", () => {
  const { tokens } = tokenize('say("a \\" b") + x', "slash");
  assert.equal(tokens.find(t => t.kind === "string").text, '"a \\" b"');
});

test("a block comment carries over to the next line until it closes", () => {
  const first = tokenize("x = 1; /* start", "slash");
  assert.equal(first.inBlock, true);
  const second = tokenize("still comment */ y = Foo", "slash", true);
  assert.deepEqual(second.tokens.map(t => t.kind), ["comment", "plain", "type"]);
  assert.equal(second.inBlock, false);
});

test("hash-comment languages treat # as a comment, and JSON colors only values", () => {
  assert.equal(tokenize("x = 1  # note", "hash").tokens.at(-1).text, "# note");
  assert.deepEqual(tokenize('{"done": true, "n": 3}', "json").tokens.filter(t => t.kind !== "plain").map(t => t.kind), ["string", "constant", "string", "number"]);
});

test("an unknown file type and a very long line stay plain", () => {
  assert.equal(syntaxFor("README.md"), null);
  assert.equal(syntaxFor("src/app/page.tsx"), "slash");
  assert.equal(syntaxFor("scripts/build.sh"), "hash");
  const long = "const x = " + "1, ".repeat(LIMITS.tokenChars);
  assert.deepEqual(tokenize(long, "slash").tokens, [{ text: long, kind: "plain" }]);
});

test("segments cut tokens where the word mark starts and ends", () => {
  const tokens = [{ text: "return ", kind: "keyword" }, { text: "null;", kind: "plain" }];
  assert.deepEqual(segments(tokens, [7, 11]), [
    { text: "return ", kind: "keyword", changed: false, match: null },
    { text: "null", kind: "plain", changed: true, match: null },
    { text: ";", kind: "plain", changed: false, match: null },
  ]);
});

test("segments also cut at find matches, telling the current match from the rest", () => {
  const tokens = [{ text: "status === status", kind: "plain" }];
  assert.deepEqual(segments(tokens, null, [{ from: 0, to: 6, current: false }, { from: 11, to: 17, current: true }]), [
    { text: "status", kind: "plain", changed: false, match: "match" },
    { text: " === ", kind: "plain", changed: false, match: null },
    { text: "status", kind: "plain", changed: false, match: "current" },
  ]);
});

test("a find match and a word mark can overlap", () => {
  const tokens = [{ text: "return null;", kind: "plain" }];
  assert.deepEqual(segments(tokens, [7, 11], [{ from: 9, to: 12, current: true }]).map(p => [p.text, p.changed, p.match]), [
    ["return ", false, null], ["nu", true, null], ["ll", true, "current"], [";", false, "current"],
  ]);
});

test("find matches every occurrence in numbered rows, case ignored, and skips hunk headers", () => {
  const rows = diffRows(hunk);
  assert.deepEqual(findMatches(rows, "STATUS").map(m => [m.row, m.from]), [[1, 20], [2, 6], [3, 6]]);
  assert.deepEqual(findMatches(rows, "@@"), []);
  assert.deepEqual(findMatches(rows, ""), []);
  assert.equal(findMatches(rows, "s", 3).length, 3);
});

test("lockfiles, minified files, and very large diffs start hidden", () => {
  assert.equal(hiddenReason({ path: "pnpm-lock.yaml", add: 3, del: 1 }), "lockfile");
  assert.equal(hiddenReason({ path: "web/dist/app.min.js", add: 1, del: 1 }), "generated");
  assert.equal(hiddenReason({ path: "src/huge.ts", add: 3000, del: 1500 }), "large");
  assert.equal(hiddenReason({ path: "src/nav.ts", add: 30, del: 4 }), null);
  assert.equal(hiddenReason({ path: "src/old.ts", status: "D", add: 0, del: 4 }), "deleted", "a deleted file is one line");
  assert.equal(hiddenReason({ path: "pnpm-lock.yaml", status: "D", add: 0, del: 5000 }), "deleted", "whatever its kind or size");
  assert.equal(hiddenReason({ path: "src/empty.ts", status: "D", add: 0, del: 0 }), null, "with no lines, there is nothing to show");
});

test("the file filter needs every term somewhere in the path, case ignored", () => {
  const files = [{ path: "src/components/NavBar.tsx" }, { path: "src/lib/nav.ts" }, { path: "docs/README.md" }];
  assert.deepEqual(filterFiles(files, "nav tsx").map(f => f.path), ["src/components/NavBar.tsx"]);
  assert.deepEqual(filterFiles(files, "  ").map(f => f.path), files.map(f => f.path));
  assert.deepEqual(filterFiles(files, "zzz"), []);
});

test("the row under the pointer stays in range, and counts the comment space under the lines above it", () => {
  const plain = rowSpans(40, 25);
  assert.equal(plain.at((75 / 1.5) + 100).index, 6, "zoom 1.5, scrolled 100px: 50 written px down is row 6");
  assert.equal(plain.at(-30).index, 0);
  assert.equal(plain.at(99999).index, 39);
  assert.equal(rowSpans(0, 25).at(10).index, -1);
  assert.equal(plain.sizes, 25, "with nothing inline the list gets one size");

  // A 90px comment under row 2: rows 0-2 keep their place, row 3 starts at 75 + 90.
  const spans = rowSpans(10, 25, new Map([[2, 90]]));
  assert.deepEqual(spans.at(60), { index: 2, below: null });
  assert.deepEqual(spans.at(80), { index: 2, below: 5 }, "inside the comment under row 2");
  assert.deepEqual(spans.at(165), { index: 3, below: null });
  assert.equal(spans.top(3), 165);
  assert.equal(spans.total, 340);
  assert.deepEqual(spans.sizes.slice(1, 4), [25, 115, 25]);
});

test("a wrapped line is as tall as its lines, and the pointer finds it on any of them", () => {
  // Row 1 wraps to 3 lines and has a 40px comment under it; row 4 wraps to 2.
  const spans = rowSpans(8, 20, new Map([[1, 40]]), new Map([[1, 3], [4, 2]]));
  assert.equal(spans.line(1), 60);
  assert.equal(spans.line(0), 20);
  assert.equal(spans.top(2), 20 + 60 + 40);
  assert.deepEqual(spans.at(75), { index: 1, below: null }, "the third line of row 1");
  assert.deepEqual(spans.at(85), { index: 1, below: 5 }, "inside its comment");
  assert.deepEqual(spans.at(120), { index: 2, below: null });
  assert.equal(spans.top(4), 160);
  assert.deepEqual(spans.at(199), { index: 4, below: null }, "row 4's second line");
  assert.deepEqual(spans.at(200), { index: 5, below: null });
  assert.equal(spans.total, 8 * 20 + 40 + 40 + 20);
  assert.deepEqual(spans.sizes.slice(0, 5), [20, 100, 20, 20, 40]);
});

test("a long line breaks after a space that leaves its line at least half full, else at the column", () => {
  assert.deepEqual(wrapBreaks("const total = items.reduce(add, 0);", 40), [], "a line that fits doesn't break");
  // "const total = " is 14 columns of 20, so it breaks before "items"; the ";" past the edge hangs
  // there rather than starting a line alone.
  assert.deepEqual(wrapBreaks("const total = items.reduce(add, 0);", 20), [14]);
  // Minified code breaks after a closing brace or a comma, not mid-word.
  assert.deepEqual(wrapBreaks("function f(n){return n}function g(n){return m}", 30), [23]);
  // Later lines keep the line's indent, so they have that much less room.
  assert.deepEqual(wrapBreaks("    return aaaa bbbb cccc dddd", 16), [16, 26], "12 columns after the first line: \"bbbb cccc \" fits, \"dddd\" doesn't");
  // Minified code with no space breaks at the column.
  assert.deepEqual(wrapBreaks("a".repeat(25), 10), [10, 20]);
  // "x " fills too little of the line, so it cuts at the column instead.
  assert.deepEqual(wrapBreaks("x " + "b".repeat(20), 10), [10, 20]);
  // A space at the edge hangs there rather than starting the next line.
  assert.deepEqual(wrapBreaks("abcde fghij klmno", 11), [12]);
  // A CJK glyph counts 1.6 columns, nearer its drawn width than two; an emoji's two halves stay together.
  assert.deepEqual(wrapBreaks("漢字漢字漢字", 5), [3]);
  assert.deepEqual(wrapBreaks("ab😀😀", 3), [2, 4]);
  assert.deepEqual(wrapBreaks("anything", 0), [], "before the panel is measured, nothing breaks");
  assert.deepEqual(wrapBreaks("abcde fghij, klmno", 11), [13], "the space after a hung comma doesn't start the next line");
  // Punctuation never ends up alone on the last line: it takes the word before it along.
  assert.deepEqual(wrapBreaks("copied as `some/path.md`.", 24), [10], "from the break point, though it leaves the line short");
  assert.deepEqual(wrapBreaks("a".repeat(10) + "`.", 10), [9], "with no break point, the last letter");
  assert.deepEqual(wrapBreaks("a".repeat(9) + " =", 10), [10], "a lone sign after a space isn't worth splitting the word for");
  assert.deepEqual(wrapBreaks("-".repeat(12), 10), [10], "a rule of dashes has no word to take");
});

test("a wrapped row's pieces split at its breaks, keeping each piece's color and marks", () => {
  const pieces = [{ text: "const ", kind: "keyword", match: null }, { text: "value", kind: "plain", match: "current" }, { text: " = 1;", kind: "plain", match: null }];
  assert.deepEqual(breakPieces(pieces, [8]).map(line => line.map(p => [p.text, p.kind, p.match])), [
    [["const ", "keyword", null], ["va", "plain", "current"]],
    [["lue", "plain", "current"], [" = 1;", "plain", null]],
  ]);
  assert.deepEqual(breakPieces(pieces, [6]).map(line => line.map(p => p.text)), [["const"], ["value", " = 1;"]], "a break between pieces, the space it ends with not drawn");
  assert.deepEqual(breakPieces(pieces, []).map(line => line.length), [3]);
});

test("wrapping is on unless turned off", () => {
  assert.equal(readWrap(undefined), true);
  assert.equal(readWrap(true), true);
  assert.equal(readWrap(false), false);
});

test("a comment wraps at spaces, cuts a word too long for a line, and ends in an ellipsis past its last line", () => {
  assert.deepEqual(wrapText("rename this to fetchUser so it matches the hook", 20, 5), ["rename this to", "fetchUser so it", "matches the hook"]);
  assert.deepEqual(wrapText("see useSessionStatusWithFallback here", 12, 5), ["see", "useSessionSt", "atusWithFall", "back here"]);
  assert.deepEqual(wrapText("one two three four five six", 9, 2), ["one two", "three…"]);
  assert.deepEqual(wrapText("first line\nsecond", 40, 5), ["first line", "second"]);
});

test("a comment's lines fit its card by how wide their letters draw, not how many there are", () => {
  const text = "WHEN MMMM WWWW COMMAND MOMENT, then illicit little lilies fill it still; \u6f22\u5b57\u6f22\u5b57\u6f22\u5b57\u6f22\u5b57\u6f22\u5b57\u6f22\u5b57", lines = wrapText(text, 10.6, 20, textEm);
  assert.deepEqual(lines.filter((line) => textEm(line) > 10.6), []);
  assert.equal(lines.join("").replaceAll(" ", ""), text.replaceAll(" ", ""), "and no word is lost");
  const cut = wrapText(text, 10.6, 2, textEm);
  assert.ok(cut.length === 2 && cut[1].endsWith("…") && textEm(cut[1]) <= 10.6);
});

test("a selection is labelled by new line numbers, or old ones when only removed lines are picked", () => {
  const rows = diffRows(hunk);
  assert.equal(lineLabel(rows.slice(1, 5)), "1-3");
  assert.equal(lineLabel([rows[2]]), "2 (removed lines, old numbering)");
});

test("the review message lists each comment with its place, quoted code, and note", () => {
  const quote = Array.from({ length: 14 }, (_, i) => `+ line ${i}`);
  const message = reviewMessage([
    { path: "src/nav.js", lines: "2", quote: ["+ return skeleton();"], text: "this hides the skeleton too" },
    { path: "a.js", lines: "1-14", quote, text: "long one" },
  ], "C:/work/review-demo");
  assert.match(message, /^My review comments on your changes in review-demo,/);
  assert.match(message, /1\. src\/nav\.js:2\n   > \+ return skeleton\(\);\n   this hides the skeleton too/);
  assert.match(message, /   > … 2 more lines\n   long one$/);
});

test("a card keeps each line's own indent, as in a nested list or a pasted snippet", () => {
  assert.deepEqual(wrapText("Steps:\n- one\n  - nested\n\tif (x) {", 40, 12), ["Steps:", "- one", "  - nested", "  if (x) {"]);
  assert.deepEqual(wrapText("    a long indented line that wraps", 20, 12), ["    a long indented", "line that wraps"]);
  assert.deepEqual(wrapText("    abcdefgh\nnext", 10, 12), ["abcdefgh", "next"], "a word the indent would push past the edge drops it, with no blank row");
});

test("a comment of several paragraphs keeps every line indented under its item in the message", () => {
  const text = "Two things here:\n\n- the guard runs after the fetch\n- and the retry never backs off";
  const message = reviewMessage([{ path: "src/api.js", lines: "40-44", quote: ["+ await fetch(url);"], text }], "C:/work/api");
  assert.match(message, /   > \+ await fetch\(url\);\n   Two things here:\n\n   - the guard runs after the fetch\n   - and the retry never backs off$/);
});

test("a failed send says why in plain words", () => {
  assert.equal(sendFailure({ code: 9, stdout: "", stderr: '{"error":{"kind":"blocked","message":"t4w is blocked (permission)"}}\n' }), "it's waiting on a prompt. Answer it there, then send again");
  assert.equal(sendFailure({ code: 3, stdout: "", stderr: '{"error":{"kind":"not_found","message":"no terminal t9"}}\n' }), "no terminal t9");
  assert.equal(sendFailure({ code: 1, stdout: "", stderr: "boom\n" }), "boom");
});

test("saved options read back, and anything unreadable falls back to the defaults", () => {
  // Whitespace starts hidden; only a saved false shows it.
  const defaults = { compare: "branch", hideWhitespace: true, wholeFile: false };
  assert.deepEqual(readOptions(null), defaults);
  assert.deepEqual(readOptions("{not json"), defaults);
  assert.deepEqual(readOptions("7"), defaults);
  assert.deepEqual(readOptions('{"compare":"yesterday","hideWhitespace":"yes"}'), defaults);
  assert.deepEqual(readOptions('{"compare":"last","hideWhitespace":true,"wholeFile":true}'), { compare: "last", hideWhitespace: true, wholeFile: true });
  assert.deepEqual(readOptions('{"compare":"last","hideWhitespace":false,"wholeFile":true}'), { compare: "last", hideWhitespace: true, wholeFile: true },
    "before version 2 every change saved every option, so a stored false wasn't a choice: whitespace hides, the rest keep");
  assert.deepEqual(readOptions('{"compare":"branch","hideWhitespace":false,"wholeFile":false,"v":2}'), { ...defaults, hideWhitespace: false }, "a choice to show whitespace made since keeps it shown");
});

test("the file list's diffs take only the whitespace flag; a file's diff also takes the context flag", () => {
  const both = { compare: "branch", hideWhitespace: true, wholeFile: true };
  assert.deepEqual(diffFlags(both), ["-w"]);
  assert.deepEqual(diffFlags(both, { file: true }), ["-w", "-U1000000"]);
  assert.deepEqual(diffFlags({ compare: "branch", hideWhitespace: false, wholeFile: false }, { file: true }), []);
});

test("change blocks start at the first removed or added row of each run", () => {
  const rows = diffRows(hunk);
  assert.deepEqual(changeStarts(rows), [2, 5]);
  assert.deepEqual(changeStarts(diffRows(["@@ -1,2 +1,2 @@", " a", " b"])), []);
});

test("next and previous change step from the anchor and wrap around the file", () => {
  const starts = [2, 5, 9];
  assert.equal(stepChange(starts, 0, 1), 2);
  assert.equal(stepChange(starts, 2, 1), 5);
  assert.equal(stepChange(starts, 9, 1), 2);
  assert.equal(stepChange(starts, 5, -1), 2);
  assert.equal(stepChange(starts, 2, -1), 9);
  assert.equal(stepChange([], 0, 1), -1);
});

test("a viewed mark holds while the file's diff is unchanged and lapses when it changes", () => {
  const files = [
    { path: "a.ts", status: "M", add: 3, del: 1 },
    { path: "b.ts", status: "M", add: 5, del: 0 },
    { path: "new.ts", status: "A", add: 0, del: 0, fresh: true },
    { path: "c.ts", status: "M", add: 1, del: 1 },
  ];
  const stored = { "a.ts": "M:3:1", "b.ts": "M:4:0", "new.ts": "blob:abc", "gone.ts": "M:1:1" };
  const kept = applyViewed(files, stored, { "new.ts": "abc" });
  assert.deepEqual(files.map(f => f.viewed), [true, false, true, false]);
  assert.deepEqual(kept, { "a.ts": "M:3:1", "b.ts": "M:4:0", "new.ts": "blob:abc" });
});

test("an untracked file with no hash yet is never shown as viewed", () => {
  const files = [{ path: "new.ts", status: "A", add: 0, del: 0, fresh: true }];
  applyViewed(files, { "new.ts": "blob:abc" });
  assert.equal(files[0].viewed, false);
});

// Output copied from git 2.x on a repo with a moved-and-edited file and a modified one.
const NAME_STATUS = "R083\0keep.txt\0moved.txt\0M\0ws.txt\0";
const NUMSTAT = ["1\t1\t", "keep.txt", "moved.txt", "1\t1\tws.txt", "-\t-\tlogo.png", ""].join("\0");

test("the default branch is the one origin/HEAD names, ahead of main", () => {
  const listing = [
    "1111111111111111111111111111111111111111 commit refs/heads/main ",
    "2222222222222222222222222222222222222222 commit refs/remotes/origin/HEAD refs/remotes/origin/develop",
  ].join("\n");
  assert.deepEqual(defaultBranch(listing), { name: "origin/develop", sha: "2222222222222222222222222222222222222222" });
});

test("with no origin/HEAD the default branch is origin/main, origin/master, main, then master", () => {
  const listing = [
    "1111111111111111111111111111111111111111 commit refs/heads/main ",
    "3333333333333333333333333333333333333333 commit refs/remotes/origin/master ",
  ].join("\n");
  assert.deepEqual(defaultBranch(listing), { name: "origin/master", sha: "3333333333333333333333333333333333333333" });
});

test("an origin/HEAD that names no branch is passed over for origin/main", () => {
  const listing = [
    "5555555555555555555555555555555555555555 commit refs/remotes/origin/HEAD ",
    "6666666666666666666666666666666666666666 commit refs/remotes/origin/main ",
  ].join("\n");
  assert.deepEqual(defaultBranch(listing), { name: "origin/main", sha: "6666666666666666666666666666666666666666" });
});

test("a branch named under main/ is not the default branch", () => {
  assert.equal(defaultBranch("4444444444444444444444444444444444444444 commit refs/heads/main/wip \n"), null);
});

test("name-status entries carry a rename's old path", () => {
  assert.deepEqual(parseNameStatus(NAME_STATUS), [
    { letter: "R", oldPath: "keep.txt", path: "moved.txt" },
    { letter: "M", path: "ws.txt" },
  ]);
  assert.deepEqual(parseNameStatus(""), []);
});

test("numstat counts key a rename by its new path and mark binary files", () => {
  assert.deepEqual(parseNumstat(NUMSTAT), {
    "moved.txt": { add: 1, del: 1, binary: false },
    "ws.txt": { add: 1, del: 1, binary: false },
    "logo.png": { add: 0, del: 0, binary: true },
  });
});

test("numstat halves add up per file", () => {
  const stats = parseNumstat("2\t0\ta.ts\0", parseNumstat("1\t3\ta.ts\0"));
  assert.deepEqual(stats["a.ts"], { add: 3, del: 3, binary: false });
});

test("the file filter also matches a renamed file's old path", () => {
  const files = [{ path: "src/moved.ts", oldPath: "lib/keep.ts" }, { path: "src/other.ts" }];
  assert.deepEqual(filterFiles(files, "keep").map(f => f.path), ["src/moved.ts"]);
});

test("find offsets stay on the original text when lowercasing would shift them", () => {
  const rows = diffRows(["@@ -1 +1 @@", "+İstanbul stan"]);
  const hits = findMatches(rows, "stan").map(m => rows[m.row].text.slice(m.from, m.to));
  assert.deepEqual(hits, ["stan", "stan"]);
});

test("find treats the query as plain text, not a pattern", () => {
  const rows = diffRows(["@@ -1 +1 @@", "+a.b axb (c)"]);
  assert.deepEqual(findMatches(rows, "a.b").map(m => m.from), [0]);
  assert.deepEqual(findMatches(rows, "(c)").map(m => m.from), [8]);
});

test("side by side puts a removed line beside the added line that replaced it, and context on both sides", () => {
  const { cells } = splitRows(diffRows(hunk));
  assert.deepEqual(cells, [
    { hunk: 0 },
    { left: 1, right: 1 },
    { left: 2, right: 3 },
    { left: 4, right: 4 },
    { left: null, right: 5 },
    { left: 6, right: 6 },
  ]);
});

test("side by side leaves the other side blank when the removed and added runs differ in length", () => {
  const rows = diffRows(["@@ -1,3 +1,1 @@", "-a", "-b", "-c", "+A", " d", "+e"]);
  assert.deepEqual(splitRows(rows).cells, [
    { hunk: 0 },
    { left: 1, right: 4 },
    { left: 2, right: null },
    { left: 3, right: null },
    { left: 5, right: 5 },
    { left: null, right: 6 },
  ]);
});

test("side by side keeps a last-line change paired across git's no-newline notes", () => {
  const rows = diffRows(["@@ -1 +1 @@", "-old", "\\ No newline at end of file", "+new", "\\ No newline at end of file"]);
  const { cells, at } = splitRows(rows);
  assert.deepEqual(cells, [{ hunk: 0 }, { left: 1, right: 3 }]);
  assert.deepEqual(at, [0, 1, 1, 1, 1]);
});

test("side by side spans a message that isn't a diff line across both sides", () => {
  assert.deepEqual(splitRows(diffRows(["Binary file changed"])).cells, [{ note: 0 }]);
});

test("each row maps to the side-by-side row that shows it, so jumps land on the right line", () => {
  assert.deepEqual(splitRows(diffRows(hunk)).at, [0, 1, 2, 2, 3, 4, 5]);
});

test("a side-by-side selection takes one side's lines and skips blank cells", () => {
  const rows = diffRows(hunk);
  const { cells } = splitRows(rows);
  assert.deepEqual(splitSelection(rows, cells, 1, 4, "before").map(mark), [" 1", "-2", " 3"]);
  assert.deepEqual(splitSelection(rows, cells, 4, 1, "after").map(mark), [" 1", "+2", " 3", "+4"]);
});

test("a selection on the before side is labelled in the old file's numbering", () => {
  const rows = diffRows(hunk);
  assert.equal(oldNumber(rows[6]), 4);
  assert.equal(lineLabel([rows[4], rows[6]], "before"), "3-4 (old numbering)");
  assert.equal(lineLabel([rows[3], rows[4], rows[5]], "after"), "2-4");
});

test("the pointer's half of the diff picks the side", () => {
  assert.equal(splitSide(399, 800), "before");
  assert.equal(splitSide(400, 800), "after");
});

test("diff rows take the terminal's row height, following its line-height setting", () => {
  assert.equal(rowPitch(14), 18);
  assert.equal(rowPitch(14, 1.5), 27);
  assert.equal(rowPitch(12), 15);
});

test("the number column fits the file's largest line number, at 0.64em a digit plus 2px", () => {
  const nineLines = diffRows(["@@ -9,1 +9,1 @@", "-old", "+new"]);
  const tens = diffRows(["@@ -40,2 +40,2 @@", " a", "+b"]);
  const thousands = diffRows(["@@ -3998,2 +3998,3 @@", " a", "+b", " c"]);
  // An unchanged line shows its new number, but its old one counts too: lines were removed above.
  const oldSidePastTenThousand = diffRows(["@@ -10000,1 +9999,1 @@", " a"]);

  assert.equal(gutterWidth(lineNumberDigits(nineLines), 14), 11);
  assert.equal(gutterWidth(lineNumberDigits(tens), 14), 20);
  assert.equal(gutterWidth(lineNumberDigits(thousands), 14), 38);
  assert.equal(gutterWidth(lineNumberDigits(oldSidePastTenThousand), 14), 47);
});

// A 14-line file whose lines 5 and 11 changed, as `git diff -U1` shows it.
const fourteen = ["a", "b", "c", "d", "E", "f", "g", "h", "i", "j", "K", "l", "m", "n"];
const twoHunks = ["@@ -4,3 +4,3 @@", " d", "-e", "+E", " f", "@@ -10,3 +10,3 @@ function k()", " j", "-k", "+K", " l"];
const numbered = (rows) => rows.map(r => r.kind === "@" ? `@${r.gap?.count ?? ""}` : r.old === undefined ? `${r.kind}${r.number}` : `${r.kind}${r.old}/${r.number}`);

test("closed gaps add no lines: each hunk header and a row after the last hunk count what's hidden", () => {
  const rows = withGaps(diffRows(twoHunks), fourteen);

  assert.deepEqual(numbered(rows), ["@3", " 4/4", "-5", "+5", " 6/6", "@3", " 10/10", "-11", "+11", " 12/12", "@2"]);
  assert.equal(hunkLabel(rows.at(-1)).action, "Show 2 more lines");
});

test("a hunk header reads as its hidden lines and enclosing function, not git's @@ numbers", () => {
  const closed = withGaps(diffRows(twoHunks), fourteen);
  const opened = withGaps(diffRows(twoHunks), fourteen, new Set([closed[5].gap.key, "end"]));

  assert.deepEqual(hunkLabel(closed[0]), { action: "Show 3 lines", context: "", open: false });
  assert.deepEqual(hunkLabel(closed[5]), { action: "Show 3 lines", context: "function k()", open: false });
  assert.deepEqual(hunkLabel(opened[5]), { action: "Hide 3 lines", context: "function k()", open: true });
  assert.deepEqual(hunkLabel(opened.at(-3)), { action: "Hide 2 lines", context: "", open: true });
});

test("a hunk header with nothing hidden and no function says which lines it covers", () => {
  const one = ["@@ -1 +1 @@", "-a", "+b"];

  assert.deepEqual(hunkLabel(diffRows(["@@ -0,0 +1,1200 @@", "+x"])[0]), { action: null, context: "Lines 1–1,200", open: false });
  assert.deepEqual(hunkLabel(diffRows(["@@ -1,2 +0,0 @@", "-x", "-y"])[0]), { action: null, context: "Lines 1–2", open: false });
  assert.deepEqual(hunkLabel(diffRows(one)[0]), { action: null, context: "Line 1", open: false });
  assert.equal(hunkLabel(diffRows(["@@ -1233 +1234 @@", "-a", "+b"])[0]).context, "Line 1,234");
  assert.deepEqual(hunkLabel(diffRows(["@@ -0,0 +1,0 @@"])[0]), { action: null, context: "", open: false });
  assert.equal(hunkLabel({ kind: "@", text: "@@ -9,2 +9,2 @@", gap: { count: 1, open: false } }).action, "Show 1 line");
});

test("opening the gap between two hunks shows its lines right after the header that opened it", () => {
  const closed = withGaps(diffRows(twoHunks), fourteen);
  const rows = withGaps(diffRows(twoHunks), fourteen, new Set([closed[5].gap.key]));

  assert.deepEqual(numbered(rows).slice(5, 9), ["@3", " 7/7", " 8/8", " 9/9"]);
  assert.deepEqual(rows.slice(6, 9).map(r => r.text), ["g", "h", "i"]);
});

test("the first gap shows the file from line 1, and the end row shows the file's last lines", () => {
  const closed = withGaps(diffRows(twoHunks), fourteen);
  const rows = withGaps(diffRows(twoHunks), fourteen, new Set([closed[0].gap.key, "end"]));

  assert.deepEqual(rows.slice(0, 4).map(r => r.text), ["@@ -4,3 +4,3 @@", "a", "b", "c"]);
  assert.deepEqual(rows.slice(-2).map(r => r.text), ["m", "n"]);
  assert.equal(hunkLabel(rows.at(-3)).action, "Hide 2 lines");
});

test("a shown line carries its old number too, which differs once lines above were removed", () => {
  const removedLine = ["@@ -4,3 +4,2 @@", " d", "-x", " e", "@@ -11,3 +10,3 @@", " j", "-k", "+K", " l"];
  const file = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "K", "l"];
  const closed = withGaps(diffRows(removedLine), file);
  const rows = withGaps(diffRows(removedLine), file, new Set([closed[4].gap.key]));

  assert.deepEqual(numbered(rows).slice(4, 9), ["@4", " 7/6", " 8/7", " 9/8", " 10/9"]);
  assert.equal(mark(rows[5]), " 6", "a shown line is commented like a context line, by its new number");
});

test("an open gap stays open when an edit above renumbers its hunk", () => {
  const before = withGaps(diffRows(twoHunks), fourteen);
  const open = new Set([before[5].gap.key]);
  const lineAddedAtTop = ["@@ -1,1 +1,2 @@", "+new", " a", "@@ -4,3 +5,3 @@", " d", "-e", "+E", " f", "@@ -10,3 +11,3 @@ function k()", " j", "-k", "+K", " l"];
  const file = ["new", ...fourteen];

  const rows = withGaps(diffRows(lineAddedAtTop), file, open);

  assert.deepEqual(rows.slice(8, 12).map(r => r.text), ["@@ -10,3 +11,3 @@ function k()", "g", "h", "i"]);
});

test("a file with no new side, or a diff with no hunks, gets no gaps", () => {
  const deleted = diffRows(["@@ -1,2 +0,0 @@", "-a", "-b"]);
  const binary = diffRows(["Binary file changed"]);

  assert.equal(withGaps(deleted, null), deleted);
  assert.deepEqual(withGaps(binary, ["x"]), binary);
});

test("a gap next to the file's start or a hunk right after another has nothing to show", () => {
  const fromLineOne = ["@@ -1,2 +1,2 @@", "-a", "+A", " b"];

  const rows = withGaps(diffRows(fromLineOne), ["A", "b"]);

  assert.equal(rows[0].gap, undefined);
  assert.equal(rows.length, 4, "no end row when the last hunk reaches the file's end");
});

test("a hunk header that covers no lines on one side starts after the line git names", () => {
  assert.deepEqual(hunkRange("@@ -3,2 +2,0 @@"), { old: { first: 3, last: 4 }, new: { first: 3, last: 2 } });
  assert.deepEqual(hunkRange("@@ -7 +7 @@ x"), { old: { first: 7, last: 7 }, new: { first: 7, last: 7 } });
});

test("the number column also fits the lines an open gap shows", () => {
  const file = Array.from({ length: 120 }, (_, i) => `line ${i + 1}`);
  const rows = withGaps(diffRows(["@@ -2,1 +2,1 @@", "-x", "+line 2"]), file, new Set(["end"]));

  assert.equal(lineNumberDigits(rows), 3);
});

test("an open gap stays on its own hunk when a new hunk above starts with the same blank line", () => {
  const file = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`);
  file[9] = ""; file[10] = "X"; file[19] = ""; file[20] = "Y";
  const diff = ["@@ -10,3 +10,3 @@", " ", "-x", "+X", " line 12", "@@ -20,3 +20,3 @@", " ", "-y", "+Y", " line 22"];
  const closed = withGaps(diffRows(diff), file);
  const open = new Set([closed[5].gap.key]);
  const withNewTopHunk = ["@@ -1,1 +1,3 @@", " ", "+new", " line 1", "@@ -10,3 +12,3 @@", " ", "-x", "+X", " line 12", "@@ -20,3 +22,3 @@", " ", "-y", "+Y", " line 22"];
  const grown = ["", "new", ...file];

  const rows = withGaps(diffRows(withNewTopHunk), grown, open);

  assert.deepEqual(rows.filter(r => r.gap).map(r => r.gap.open), [false, true, false], "the line-20 hunk's gap is the open one");
});

test("a very long unchanged line is cut like any other diff line when its gap opens", () => {
  const file = ["x".repeat(100000), "a", "B"];
  const key = withGaps(diffRows(["@@ -3,1 +3,1 @@", "-b", "+B"]), file)[0].gap.key;
  const opened = withGaps(diffRows(["@@ -3,1 +3,1 @@", "-b", "+B"]), file, new Set([key]));

  assert.equal(opened[1].text, "x".repeat(3999) + "… (line truncated)", "as a diff line, whose +, - or space counts toward the cap");
});

test("an open gap above a block of added lines stays open while those lines are rewritten", () => {
  const file = ["a", "b", "c", "d", "first try", "e"];
  const closed = withGaps(diffRows(["@@ -4,1 +4,2 @@", " d", "+first try"]), file);
  const open = new Set([closed[0].gap.key]);

  const rows = withGaps(diffRows(["@@ -4,1 +4,2 @@", " d", "+second try"]), ["a", "b", "c", "d", "second try", "e"], open);

  assert.deepEqual(rows.slice(0, 4).map(r => r.text), ["@@ -4,1 +4,2 @@", "a", "b", "c"]);
});

test("the end of a 140,000-line file opens in full", () => {
  const file = Array.from({ length: 140000 }, (_, i) => `row ${i + 1}`);
  const diff = diffRows(["@@ -1,1 +1,1 @@", "-old", "+row 1"]);

  const rows = withGaps(diff, file, new Set(["end"]));

  assert.equal(rows.length, 4 + 139999, "the hunk's three rows, the end row, and every line after line 1");
  assert.equal(rows.at(-1).number, 140000);
});

test("a tab pads to the next 4-column stop, and a line with no tab comes back as it was", () => {
  assert.equal(untab("\treturn x;"), "    return x;");
  assert.equal(untab("ab\tc\td"), "ab  c   d");
  assert.equal(untab("abcd\tx"), "abcd    x");
  assert.equal(untab("  const total = 4;"), "  const total = 4;");
});

// Inside Herdr this code runs about 100 times slower than in Node: the old pattern spent
// 80ms there on one such line, which froze the window on a Markdown file or a lockfile.
test("a long line with no tab costs no more than a short one to expand", () => {
  const paragraph = "A long unwrapped paragraph in a Markdown file. ".repeat(85);
  // The best of five, since a busy machine can stop any one of them for longer than the whole test takes.
  const elapsed = Math.min(...Array.from({ length: 5 }, () => {
    const started = performance.now();
    for (let i = 0; i < 100; i++) untab(paragraph);
    return performance.now() - started;
  }));

  assert.ok(elapsed < 50, `100 lines of ${paragraph.length} characters took ${elapsed.toFixed(1)}ms`);
});

test("a file's lines drop the last newline and every line's \r, and keep a blank last line", () => {
  assert.deepEqual(splitLines("one\r\ntwo\r\n"), ["one", "two"]);
  assert.deepEqual(splitLines("one\ntwo"), ["one", "two"]);
  assert.deepEqual(splitLines("one\n\n"), ["one", ""]);
  assert.deepEqual(splitLines(""), []);
});

test("after ticking Viewed, the next file is the first unviewed one after it, wrapping to the top", () => {
  const files = [{ path: "a", viewed: false }, { path: "b", viewed: true }, { path: "c", viewed: true }, { path: "d", viewed: false }, { path: "e", viewed: true }];

  assert.equal(nextUnviewed(files, 1), 3, "skips c, already viewed");
  assert.equal(nextUnviewed(files, 3), 0, "past the last unviewed file it wraps to the top");
});

test("with every file viewed there is no next file", () => {
  assert.equal(nextUnviewed([{ path: "a", viewed: true }, { path: "b", viewed: true }], 0), -1);
});

test("when the filter hides the open file, the next file is the first unviewed one it shows, the last included", () => {
  assert.equal(nextUnviewed([{ path: "a", viewed: true }, { path: "b", viewed: false }], -1), 1);
});

test("copying a tab-indented Go line gives its tab back, and find reads the file's text, not the drawn spaces", () => {
  const rows = diffRows(["@@ -1,3 +1,4 @@", " func main() {", "+\tfmt.Println(\"hi\")", "+", " }"]);

  assert.deepEqual(quoteRows(rows.slice(1)), ["  func main() {", "+ \tfmt.Println(\"hi\")", "+ ", "  }"]);
  assert.deepEqual(findMatches(rows, " ").map(m => m.row), [1, 1], "one space hits the two in `func main() {`, not the empty line");
  assert.deepEqual(findMatches(rows, "    "), [], "four spaces don't match the tab they're drawn as");
  const [tab] = findMatches(rows, "\tfmt");
  assert.deepEqual([tab.from, tab.to], [0, 4]);
  assert.deepEqual([drawnOffset(rows[2], tab.from), drawnOffset(rows[2], tab.to)], [0, 7], "drawn, the hit covers the tab's four spaces and fmt");
});

test("a file git rm --cached took out of the index but left on disk is listed once, as a deletion still on disk", (t) => {
  const repo = mkdtempSync(join(tmpdir(), "tc-changes-"));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", ...args], { cwd: repo, encoding: "utf8" }).stdout;
  git("init", "-q", "-b", "main");
  writeFileSync(join(repo, "config.json"), "{}\n");
  writeFileSync(join(repo, "app.js"), "let a = 1;\n");
  git("add", ".");
  git("commit", "-q", "-m", "one");
  git("rm", "-q", "--cached", "config.json");
  writeFileSync(join(repo, "app.js"), "let a = 2;\n");
  writeFileSync(join(repo, "notes.md"), "new\n");

  const tracked = parseNameStatus(git("diff", "HEAD", "--name-status", "-z"));
  const status = git("status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all").split("\0").filter(Boolean);
  const files = changedFiles(tracked, status);

  assert.deepEqual(files.map(f => [f.path, f.status, Boolean(f.fresh), Boolean(f.onDisk)]), [
    ["app.js", "M", false, false],
    ["config.json", "D", false, true],
    ["notes.md", "A", true, false],
  ]);
});

test("a comment on a new file's last closing brace stays on it when the agent adds lines above", () => {
  const draft = ["if a {", "}", "if b {", "}"], grown = ["package main", "", ...draft];
  const untracked = (lines) => lineView(diffRows([`@@ -0,0 +1,${lines.length} @@`, ...lines.map((line) => `+${line}`)]), lines);
  const { marks, found } = followMarks(["+4"], ["+ }"], untracked(grown), untracked(draft), true);
  assert.deepEqual(marks, ["+6"]);
  assert.equal(found, true);
});

test("an added line that repeats another's text lands on itself when the agent edits above and below it", () => {
  const before = lineView(diffRows(["@@ -1,3 +1,5 @@", " one", "+}", " two", "+}", " three"]), ["one", "}", "two", "}", "three"]);
  const after = lineView(diffRows(["@@ -1,3 +1,7 @@", "+zero", " one", "+}", " two", "+}", " three", "+four"]), ["zero", "one", "}", "two", "}", "three", "four"]);
  assert.deepEqual(followMarks(["+4"], ["+ }"], after, before, true).marks, ["+5"]);
});

test("a comment on an added brace the agent deleted stays where it was, not on another brace", () => {
  const before = lineView(diffRows(["@@ -1,8 +1,9 @@", " }", "-a", "+A", " b", " c", " d", " e", " f", "+}", " g"]), ["}", "A", "b", "c", "d", "e", "f", "}", "g"]);
  const after = lineView(diffRows(["@@ -1,5 +1,5 @@", " }", "-a", "+A", " b", " c", " d"]), ["}", "A", "b", "c", "d", "e", "f", "g"]);
  const { marks, found } = followMarks(["+8"], ["+ }"], after, before, true);
  assert.deepEqual(marks, [" 8"], "next to where it was, not on the brace at line 1");
  assert.equal(found, false, "so its label stays as made");
});

test("a two-line comment whose lines both land on one line keeps its label", () => {
  const before = lineView(diffRows(["@@ -1,2 +1,4 @@", " a", "+}", "+}", " b"]), ["a", "}", "}", "b"]);
  const after = lineView(diffRows(["@@ -1,2 +1,4 @@", "+}", " a", "+}", " b"]), ["}", "a", "}", "b"]);
  const { marks, found } = followMarks(["+2", "+3"], ["+ }", "+ }"], after, before, true);
  assert.deepEqual(marks, ["+3", "+3"]);
  assert.equal(found, false);
});

test("an unchanged line between hunks moves by its old number, but isn't counted found when the panel didn't read its text", () => {
  const before = lineView(diffRows(["@@ -1,3 +1,3 @@", " a", "-b", "+B", " c"]), ["a", "B", "c", "d", "e", "f", "g", "h", "i", "j"]);
  // A diff cut off at the row cap reads no file lines.
  const after = lineView(diffRows(["@@ -1,3 +1,4 @@", " a", "+new", "-b", "+B", " c", "@@ -9 +10 @@", "-i", "+I"]), null);
  const { marks, found } = followMarks([" 6"], ["  f"], after, before, true);
  assert.deepEqual(marks, [" 7"]);
  assert.equal(found, false);
});

test("in a new file the agent grows above and edits below, a comment on a repeated brace stays on its own brace", () => {
  const newFile = (lines) => lineView(diffRows([`@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`)]), lines);
  const draft = [];
  for (let f = 0; f < 5; f++) draft.push(`func f${f}() {`, `  work${f}()`, "}");
  draft.push("// end");
  const grown = (above) => [...Array.from({ length: above }, (_, i) => `added ${i}`), ...draft.slice(0, -1), "// end!"];

  assert.deepEqual(followMarks(["+6"], ["+ }"], newFile(grown(5)), newFile(draft), true).marks, ["+11"], "not the brace at 8");
  const far = followMarks(["+6"], ["+ }"], newFile(grown(20)), newFile(draft), true);
  assert.deepEqual(far.marks, ["+26"], "20 lines above, past the near search, still found");
  assert.equal(far.found, true);
  assert.deepEqual(followMarks(["+5", "+6"], ["+   work1()", "+ }"], newFile(grown(20)), newFile(draft), true).marks, ["+25", "+26"]);
});

test("a comment on an added line the agent deleted, matched by text alone, doesn't move onto a far line the old file had", () => {
  const base = Array.from({ length: 220 }, (_, i) => i === 199 ? "return nil" : `b${i + 1}`);
  const after = lineView(diffRows(["@@ -218,3 +218,3 @@", " b218", " b219", "-b220", "+z"]), [...base.slice(0, 219), "z"]);
  const { marks, found } = followMarks(["+50"], ["+ return nil"], after, null, false);
  assert.deepEqual(marks, ["+50"], "not line 200, the only other return nil");
  assert.equal(found, false);
});

test("a comment beside a unique line the agent moved off doesn't follow it onto another brace", () => {
  const newFile = (lines) => lineView(diffRows([`@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`)]), lines);
  // In a new file: func b's y() moves up into func a.
  const moved = followMarks(["+6"], ["+ }"], newFile(["func a() {", "  x()", "  y()", "}", "func b() {", "}", "end", "tail"]), newFile(["func a() {", "  x()", "}", "func b() {", "  y()", "}", "end"]), true);
  assert.deepEqual(moved.marks, ["+6"], "b's brace, not a's at 4");
  assert.equal(moved.found, false, "nothing placed it, so its label stays");
  // In a changed file, the unchanged lines around it still place it.
  const before = lineView(diffRows(["@@ -1,6 +1,8 @@", " p1", " p2", " p3", "+  u()", "+}", " q1", " q2", " q3"]), ["p1", "p2", "p3", "  u()", "}", "q1", "q2", "q3"]);
  const after = lineView(diffRows(["@@ -1,6 +1,8 @@", " p1", "+  u()", "+}", " p2", " p3", "+}", " q1", " q2", " q3"]), ["p1", "  u()", "}", "p2", "p3", "}", "q1", "q2", "q3"]);
  assert.deepEqual(followMarks(["+5"], ["+ }"], after, before, true).marks, ["+6"], "between p3 and q1, not by u() at 2");
});

test("a comment on an unchanged line the agent deleted, matched by text alone, doesn't move onto a far copy", () => {
  const base = Array.from({ length: 220 }, (_, i) => i === 49 || i === 199 ? "return nil" : `b${i + 1}`);
  const now = base.filter((_, i) => i !== 49);
  const after = lineView(diffRows(["@@ -48,5 +48,4 @@", " b48", " b49", "-return nil", " b51", " b52"]), now);
  const { marks, found } = followMarks([" 50"], ["  return nil"], after, null, false);
  assert.notDeepEqual(marks, [" 199"]);
  assert.equal(found, false);
});

test("in a new file, a comment on a brace follows it when the agent adds lines above, one inside its function, and edits the end", () => {
  const newFile = (lines) => lineView(diffRows([`@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`)]), lines);
  const draft = [];
  for (let f = 0; f < 5; f++) draft.push(`func f${f}() {`, `  work${f}()`, "}");
  const grown = [...Array.from({ length: 5 }, (_, i) => `added ${i}`), ...draft.slice(0, 5), "  more1()", ...draft.slice(5, -1), "} // end"];
  const { marks, found } = followMarks(["+6"], ["+ }"], newFile(grown), newFile(draft), true);
  assert.deepEqual(marks, ["+12"], "f1's brace, not f0's at 8");
  assert.equal(found, true);
});
