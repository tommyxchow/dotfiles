// node --test herdr-app/mods/tc-changes/diff.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { loadMod } from "../../test/fake-host.mjs";
import { under } from "../../test/under.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const {
  diffRows,
  hiddenReason,
  lineLabel,
  readOptions,
  parseNameStatus,
  parseNumstat,
  splitRaw,
  changedFiles,
  gitSays,
  defaultBranch,
  withGaps,
  untab,
  lineView,
  followMarks,
  spotsOf,
  withSquares,
  rowBreaks,
  segments,
  tokensOf,
  breakPieces,
  colorRows,
} = await loadMod("tc-changes/diff.js");

const { reviewMessage } = await loadMod("tc-changes/review-message.js");

const hunk = [
  "@@ -1,4 +1,5 @@",
  " export function nav(status) {",
  '-  if (status === "loading") return null;',
  '+  if (status === "loading") return skeleton();',
  '   return "links";',
  '+function skeleton() { return "..."; }',
  " }",
];

test("lockfiles, minified files, and very large diffs start hidden", () => {
  assert.equal(hiddenReason({ path: "pnpm-lock.yaml", add: 3, del: 1 }), "lockfile");
  assert.equal(hiddenReason({ path: "web/dist/app.min.js", add: 1, del: 1 }), "generated");
  assert.equal(hiddenReason({ path: "src/huge.ts", add: 3000, del: 1500 }), "large");
  assert.equal(hiddenReason({ path: "src/nav.ts", add: 30, del: 4 }), null);
  assert.equal(
    hiddenReason({ path: "src/old.ts", status: "D", add: 0, del: 4 }),
    "deleted",
    "a deleted file is one line",
  );
  assert.equal(
    hiddenReason({ path: "pnpm-lock.yaml", status: "D", add: 0, del: 5000 }),
    "deleted",
    "whatever its kind or size",
  );
  assert.equal(
    hiddenReason({ path: "src/empty.ts", status: "D", add: 0, del: 0 }),
    null,
    "with no lines, there is nothing to show",
  );
});

test("a selection is labelled by new line numbers, or old ones when only removed lines are picked", () => {
  const rows = diffRows(hunk);
  assert.equal(lineLabel(rows.slice(1, 5)), "1-3");
  assert.equal(lineLabel([rows[2]]), "2 (removed lines, old numbering)");
});

test("the review message lists each comment with its place, quoted code, and note", () => {
  const quote = Array.from({ length: 14 }, (_, i) => `+ line ${i}`);
  const message = reviewMessage(
    [
      { path: "src/nav.js", lines: "2", quote: ["+ return skeleton();"], text: "this hides the skeleton too" },
      { path: "a.js", lines: "1-14", quote, text: "long one" },
    ],
    "C:/work/review-demo",
  );
  assert.match(message, /^My review comments on your changes in review-demo,/);
  assert.match(message, /1\. src\/nav\.js:2\n   > \+ return skeleton\(\);\n   this hides the skeleton too/);
  assert.match(message, /   > … 2 more lines\n   long one$/);
});

test("a comment of several paragraphs keeps every line indented under its item in the message", () => {
  const text = "Two things here:\n\n- the guard runs after the fetch\n- and the retry never backs off";
  const message = reviewMessage(
    [{ path: "src/api.js", lines: "40-44", quote: ["+ await fetch(url);"], text }],
    "C:/work/api",
  );
  assert.match(
    message,
    /   > \+ await fetch\(url\);\n   Two things here:\n\n   - the guard runs after the fetch\n   - and the retry never backs off$/,
  );
});

test("saved options read back, and anything unreadable falls back to the defaults", () => {
  // Whitespace starts hidden; only a saved false shows it.
  const defaults = { compare: "branch", hideWhitespace: true, wholeFile: false };
  assert.deepEqual(readOptions(null), defaults);
  assert.deepEqual(readOptions("{not json"), defaults);
  assert.deepEqual(readOptions("7"), defaults);
  assert.deepEqual(readOptions('{"compare":"yesterday","hideWhitespace":"yes"}'), defaults);
  assert.deepEqual(readOptions('{"compare":"last","hideWhitespace":true,"wholeFile":true}'), {
    compare: "last",
    hideWhitespace: true,
    wholeFile: true,
  });
  assert.deepEqual(
    readOptions('{"compare":"last","hideWhitespace":false,"wholeFile":true}'),
    { compare: "last", hideWhitespace: true, wholeFile: true },
    "before version 2 every change saved every option, so a stored false wasn't a choice: whitespace hides, the rest keep",
  );
  assert.deepEqual(
    readOptions('{"compare":"branch","hideWhitespace":false,"wholeFile":false,"v":2}'),
    { ...defaults, hideWhitespace: false },
    "a choice to show whitespace made since keeps it shown",
  );
});

test("with no origin/HEAD the default branch is origin/main, origin/master, main, then master", () => {
  const listing = [
    "1111111111111111111111111111111111111111 commit refs/heads/main ",
    "3333333333333333333333333333333333333333 commit refs/remotes/origin/master ",
  ].join("\n");
  assert.deepEqual(defaultBranch(listing), { name: "origin/master", sha: "3333333333333333333333333333333333333333" });
});

test("a file with no new side, or a diff with no hunks, gets no gaps", () => {
  const deleted = diffRows(["@@ -1,2 +0,0 @@", "-a", "-b"]);
  const binary = diffRows(["Binary file changed"]);

  assert.equal(withGaps(deleted, null), deleted);
  assert.deepEqual(withGaps(binary, ["x"]), binary);
});

test("a very long unchanged line is cut like any other diff line when its gap opens", () => {
  const file = ["x".repeat(100000), "a", "B"];
  const key = withGaps(diffRows(["@@ -3,1 +3,1 @@", "-b", "+B"]), file)[0].gap.key;
  const opened = withGaps(diffRows(["@@ -3,1 +3,1 @@", "-b", "+B"]), file, new Set([key]));

  assert.equal(
    opened[1].text,
    "x".repeat(3999) + "… (line truncated)",
    "as a diff line, whose +, - or space counts toward the cap",
  );
});

// Inside Herdr this code runs about 100 times slower than in Node: the old pattern spent
// 80ms there on one such line, which froze the window on a Markdown file or a lockfile.
test("a long line with no tab costs no more than a short one to expand", () => {
  const paragraph = "A long unwrapped paragraph in a Markdown file. ".repeat(85);
  under(
    50,
    () => {
      for (let i = 0; i < 100; i++) untab(paragraph);
    },
    `100 lines of ${paragraph.length} characters`,
  );
});

test("a file git rm --cached took out of the index but left on disk is listed once, as a deletion still on disk", (t) => {
  const repo = tempFolder("tc-changes-");
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args) =>
    spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", ...args], {
      cwd: repo,
      encoding: "utf8",
    }).stdout;
  git("init", "-q", "-b", "main");
  writeFileSync(join(repo, "config.json"), "{}\n");
  writeFileSync(join(repo, "app.js"), "let a = 1;\n");
  git("add", ".");
  git("commit", "-q", "-m", "one");
  git("rm", "-q", "--cached", "config.json");
  writeFileSync(join(repo, "app.js"), "let a = 2;\n");
  writeFileSync(join(repo, "notes.md"), "new\n");

  const { names } = splitRaw(git("diff", "HEAD", "--raw", "--numstat", "-z"));
  assert.equal(names, git("diff", "HEAD", "--name-status", "-z"));
  const tracked = parseNameStatus(names);
  const status = git("status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all")
    .split("\0")
    .filter(Boolean);
  const files = changedFiles(tracked, status);

  assert.deepEqual(
    files.map((f) => [f.path, f.status, Boolean(f.fresh), Boolean(f.onDisk)]),
    [
      ["app.js", "M", false, false],
      ["config.json", "D", false, true],
      ["notes.md", "A", true, false],
    ],
  );
});

test("changed files are in the order you'd count them, each folder's together", () => {
  const paths = [
    "part-10.md",
    "part-2.md",
    "a01/y.js",
    "a1/x.js",
    "a01/x.js",
    "src/Zoo.js",
    "src/app.js",
    "src-old/a.js",
  ];
  assert.deepEqual(
    changedFiles(
      paths.map((path) => ({ letter: "M", path })),
      [],
    ).map(({ path }) => path),
    ["a01/x.js", "a01/y.js", "a1/x.js", "part-2.md", "part-10.md", "src/app.js", "src/Zoo.js", "src-old/a.js"],
  );
});

test("what Git couldn't do is said in plain words", () => {
  assert.equal(
    gitSays("error: bad signature 0x00000000\nfatal: index file corrupt\n"),
    "Git's index for this repository is damaged",
  );
  assert.equal(
    gitSays("fatal: Unable to create 'C:/x/.git/index.lock': File exists.\n\nAnother git process seems to be running"),
    "Another Git command is still busy in this repository",
  );
  assert.equal(gitSays("warning: a\nfatal: bad revision 'x'\n"), "Git says: bad revision 'x'");
  assert.equal(gitSays(""), "Git didn't say why");
});

test("files and their counts asked for at once are the ones git gives apart, moved ones and odd names too", (t) => {
  const repo = tempFolder("tc-changes-");
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args) =>
    spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", ...args], {
      cwd: repo,
      encoding: "utf8",
    }).stdout;
  const lines = Array.from({ length: 20 }, (_, i) => `line ${i}\n`).join("");
  git("init", "-q", "-b", "main");
  for (const name of ["moved.js", "same.js", "é [x].js", "gone.js"])
    writeFileSync(join(repo, name), `${name}\n${lines}`);
  writeFileSync(join(repo, "logo.png"), "\0one");
  git("add", ".");
  git("commit", "-q", "-m", "one");
  assert.deepEqual(splitRaw(git("diff", "HEAD", "--raw", "--numstat", "-z")), { names: "", counts: "" });
  git("mv", "moved.js", "1 2 new.js");
  writeFileSync(join(repo, "é [x].js"), "two\n");
  writeFileSync(join(repo, "logo.png"), "\0two");
  rmSync(join(repo, "gone.js"));

  const { names, counts } = splitRaw(git("diff", "HEAD", "--raw", "--numstat", "-z"));

  assert.equal(names, git("diff", "HEAD", "--name-status", "-z"));
  assert.match(names, /^R\d+\0moved\.js\0/m);
  assert.deepEqual(parseNumstat(counts), parseNumstat(git("diff", "HEAD", "--numstat", "-z")));
  assert.equal(Object.keys(parseNumstat(counts)).length, 4);
});

test("a comment on a new file's last closing brace stays on it when the agent adds lines above", () => {
  const draft = ["if a {", "}", "if b {", "}"],
    grown = ["package main", "", ...draft];
  const untracked = (lines) =>
    lineView(diffRows([`@@ -0,0 +1,${lines.length} @@`, ...lines.map((line) => `+${line}`)]), lines);
  const { marks, found } = followMarks(["+4"], ["+ }"], untracked(grown), untracked(draft), true);
  assert.deepEqual(marks, ["+6"]);
  assert.equal(found, true);
});

test("an added line that repeats another's text lands on itself when the agent edits above and below it", () => {
  const before = lineView(diffRows(["@@ -1,3 +1,5 @@", " one", "+}", " two", "+}", " three"]), [
    "one",
    "}",
    "two",
    "}",
    "three",
  ]);
  const after = lineView(diffRows(["@@ -1,3 +1,7 @@", "+zero", " one", "+}", " two", "+}", " three", "+four"]), [
    "zero",
    "one",
    "}",
    "two",
    "}",
    "three",
    "four",
  ]);
  assert.deepEqual(followMarks(["+4"], ["+ }"], after, before, true).marks, ["+5"]);
});

test("a comment on an added brace the agent deleted stays where it was, not on another brace", () => {
  const before = lineView(diffRows(["@@ -1,8 +1,9 @@", " }", "-a", "+A", " b", " c", " d", " e", " f", "+}", " g"]), [
    "}",
    "A",
    "b",
    "c",
    "d",
    "e",
    "f",
    "}",
    "g",
  ]);
  const after = lineView(diffRows(["@@ -1,5 +1,5 @@", " }", "-a", "+A", " b", " c", " d"]), [
    "}",
    "A",
    "b",
    "c",
    "d",
    "e",
    "f",
    "g",
  ]);
  const { marks, found } = followMarks(["+8"], ["+ }"], after, before, true);
  assert.deepEqual(marks, [" 8"], "next to where it was, not on the brace at line 1");
  assert.equal(found, false, "so its label stays as made");
});

test("in a new file the agent grows above and edits below, a comment on a repeated brace stays on its own brace", () => {
  const newFile = (lines) => lineView(diffRows([`@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`)]), lines);
  const draft = [];
  for (let f = 0; f < 5; f++) draft.push(`func f${f}() {`, `  work${f}()`, "}");
  draft.push("// end");
  const grown = (above) => [...Array.from({ length: above }, (_, i) => `added ${i}`), ...draft.slice(0, -1), "// end!"];

  assert.deepEqual(
    followMarks(["+6"], ["+ }"], newFile(grown(5)), newFile(draft), true).marks,
    ["+11"],
    "not the brace at 8",
  );
  const far = followMarks(["+6"], ["+ }"], newFile(grown(20)), newFile(draft), true);
  assert.deepEqual(far.marks, ["+26"], "20 lines above, past the near search, still found");
  assert.equal(far.found, true);
  assert.deepEqual(followMarks(["+5", "+6"], ["+   work1()", "+ }"], newFile(grown(20)), newFile(draft), true).marks, [
    "+25",
    "+26",
  ]);
});

test("a comment on an added line the agent deleted, matched by text alone, doesn't move onto a far line the old file had", () => {
  const base = Array.from({ length: 220 }, (_, i) => (i === 199 ? "return nil" : `b${i + 1}`));
  const after = lineView(diffRows(["@@ -218,3 +218,3 @@", " b218", " b219", "-b220", "+z"]), [
    ...base.slice(0, 219),
    "z",
  ]);
  const { marks, found } = followMarks(["+50"], ["+ return nil"], after, null, false);
  assert.deepEqual(marks, ["+50"], "not line 200, the only other return nil");
  assert.equal(found, false);
});

test("a comment beside a unique line the agent moved off doesn't follow it onto another brace", () => {
  const newFile = (lines) => lineView(diffRows([`@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`)]), lines);
  // In a new file: func b's y() moves up into func a.
  const moved = followMarks(
    ["+6"],
    ["+ }"],
    newFile(["func a() {", "  x()", "  y()", "}", "func b() {", "}", "end", "tail"]),
    newFile(["func a() {", "  x()", "}", "func b() {", "  y()", "}", "end"]),
    true,
  );
  assert.deepEqual(moved.marks, ["+6"], "b's brace, not a's at 4");
  assert.equal(moved.found, false, "nothing placed it, so its label stays");
  // In a changed file, the unchanged lines around it still place it.
  const before = lineView(diffRows(["@@ -1,6 +1,8 @@", " p1", " p2", " p3", "+  u()", "+}", " q1", " q2", " q3"]), [
    "p1",
    "p2",
    "p3",
    "  u()",
    "}",
    "q1",
    "q2",
    "q3",
  ]);
  const after = lineView(
    diffRows(["@@ -1,6 +1,8 @@", " p1", "+  u()", "+}", " p2", " p3", "+}", " q1", " q2", " q3"]),
    ["p1", "  u()", "}", "p2", "p3", "}", "q1", "q2", "q3"],
  );
  assert.deepEqual(
    followMarks(["+5"], ["+ }"], after, before, true).marks,
    ["+6"],
    "between p3 and q1, not by u() at 2",
  );
});

test("a row's colors get their squares, which wrap with them", () => {
  const row = { kind: "+", number: 1, text: 'const ink = "#0f62fe", paper = "#ffffff";' };
  colorRows([row], "slash");
  assert.deepEqual(
    spotsOf(row).map((one) => one.at),
    [13, 32],
  );
  const pieces = withSquares(segments(tokensOf(row), null), spotsOf(row));
  assert.equal(pieces.map((one) => one.text).join(""), row.text);
  assert.deepEqual(
    pieces.filter((one) => one.square).map((one) => one.text),
    ['#0f62fe"', '#ffffff"'],
  );
  // 41 letters, and 4 more for the squares.
  assert.deepEqual(rowBreaks({ ...row, columns: undefined }, 45), []);
  const breaks = rowBreaks({ ...row, columns: undefined }, 42);
  assert.deepEqual(
    breakPieces(pieces, breaks).map((line) => line.map((one) => one.text).join("")),
    ['const ink = "#0f62fe", paper =', '"#ffffff";'],
  );
  // One cut in two has its square once.
  const long = withSquares([{ text: "x oklch(1 0 0)", kind: "plain" }], [{ at: 2, color: "#ffffffff" }]);
  assert.deepEqual(
    breakPieces(long, [10]).map((line) => line.map((one) => Boolean(one.square))),
    [[false, true], [false]],
  );
  assert.deepEqual(
    spotsOf({ kind: " ", number: 1, text: '"#fff"' }),
    [],
    "none in a file that has no colors for its words",
  );
});
