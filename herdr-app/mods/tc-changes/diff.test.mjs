// node --test herdr-app/mods/tc-changes/diff.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { diffRows, mark, changedRange, tokenize, segments, syntaxFor, hiddenReason, filterFiles, rowAt, lineLabel, reviewMessage, sendFailure, readOptions, diffFlags, changeStarts, stepChange, applyViewed, parseNameStatus, parseNumstat, findMatches, oldNumber, splitRows, splitSelection, splitSide, rowPitch, lineNumberDigits, gutterWidth, LIMITS } from "./diff.js";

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
  assert.equal(removed.text.slice(...removed.change), "null");
  assert.equal(added.text.slice(...added.change), "skeleton()");
});

test("a rewritten line gets no word mark, since marking all of it says nothing", () => {
  assert.equal(changedRange("const a = 1;", "return fetch(url);"), null);
});

test("an unpaired added line has no word mark", () => {
  const rows = diffRows(hunk);
  assert.equal(rows[5].change, undefined);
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
});

test("the file filter needs every term somewhere in the path, case ignored", () => {
  const files = [{ path: "src/components/NavBar.tsx" }, { path: "src/lib/nav.ts" }, { path: "docs/README.md" }];
  assert.deepEqual(filterFiles(files, "nav tsx").map(f => f.path), ["src/components/NavBar.tsx"]);
  assert.deepEqual(filterFiles(files, "  ").map(f => f.path), files.map(f => f.path));
  assert.deepEqual(filterFiles(files, "zzz"), []);
});

test("the row under the pointer accounts for zoom and scroll, and stays in range", () => {
  // 25px rows, zoom 1.5, scrolled 100px: a press 75 window px down is 50 written px, row (50 + 100) / 25 = 6.
  assert.equal(rowAt(75, 1.5, 100, 25, 40), 6);
  assert.equal(rowAt(-30, 1, 0, 25, 40), 0);
  assert.equal(rowAt(99999, 1, 0, 25, 40), 39);
  assert.equal(rowAt(10, 1, 0, 25, 0), -1);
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

test("a failed send says why in plain words", () => {
  assert.equal(sendFailure({ code: 9, stdout: '{"error":{"kind":"blocked","message":"t4w is blocked (permission)"}}', stderr: "" }), "it's waiting on a prompt. Answer it there, then send again");
  assert.equal(sendFailure({ code: 3, stdout: '{"error":{"kind":"gone","message":"no terminal t9"}}', stderr: "" }), "no terminal t9");
  assert.equal(sendFailure({ code: 1, stdout: "", stderr: "boom\n" }), "boom");
});

test("saved options read back, and anything unreadable falls back to the defaults", () => {
  const defaults = { compare: "branch", hideWhitespace: false, wholeFile: false };
  assert.deepEqual(readOptions(null), defaults);
  assert.deepEqual(readOptions("{not json"), defaults);
  assert.deepEqual(readOptions("7"), defaults);
  assert.deepEqual(readOptions('{"compare":"yesterday","hideWhitespace":"yes"}'), defaults);
  assert.deepEqual(readOptions('{"compare":"last","hideWhitespace":true,"wholeFile":true}'), { compare: "last", hideWhitespace: true, wholeFile: true });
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
