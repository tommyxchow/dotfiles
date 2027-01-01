import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { loadMod } from "../../test/fake-host.mjs";
import { under } from "../../test/under.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { toEnd } from "../../shared/activity.js";

const {
  CAPS,
  DIFF_FORMAT,
  align,
  wordChanges,
  lostWording,
  oldText,
  comparePages,
  pageItems,
  codeItems,
  splitDiff,
  shownHere,
  pullText,
  lastSaid,
  opening,
  summaryOf,
  readSteps,
} = await loadMod("tc-changes/reader.js");
const { diffRows, splitLines } = await loadMod("tc-changes/diff.js");

const cut = (text, ranges) => ranges.map(([from, to]) => text.slice(from, to));
const doc = (...pieces) => pieces.join("\n\n") + "\n";
const long = (word) => `${word} `.repeat(60).trim() + ".";
// The items of an edit, each as its kind and what it shows.
const show = (before, after, options) =>
  pageItems(comparePages(before, after), options).map((item) => [
    item.kind,
    item.kind === "piece" ? item.blocks[item.index].text : (item.text ?? item.count ?? item.changes),
  ]);

test("new words in a paragraph are marked where they are, joined when only a space parts them", () => {
  const before = "The panel opens on the list.",
    after = "The panel now opens first on the new page.";
  const { added, lost } = wordChanges(before, after);

  assert.deepEqual(cut(after, added), ["now", "first", "new page"]);
  assert.deepEqual(cut(before, lost), ["list"]);
});

test("only the sentences that lost something show again, and losing a joining word or a comma shows nothing", () => {
  const said = (before, after) => lostWording(before, wordChanges(before, after).lost);

  assert.equal(
    said("It waits 30 seconds. Then it stops.", "It waits 60 seconds. Then it stops."),
    "It waits 30 seconds.",
    "a number is a loss",
  );
  assert.equal(said("Files, or folders, show.", "Files, folders show."), "");
  assert.equal(said("It opens the list.", "It opens the list. It also counts."), "", "nothing was lost");
  assert.equal(
    said("The old strip sits\nunder the header.\nNext.", "The picker sits\nin the header.\nNext."),
    "The old strip sits\nunder the header.",
    "a sentence wrapped by hand is whole",
  );
  assert.equal(lostWording("run(old);\nstay();", [[4, 7]], true), "run(old);", "code goes by its lines");
});

test("a doc shows its edit under its heading, with the old wording first and the rest folded", () => {
  const before = doc(
    "# Guide",
    long("intro"),
    "## Setup",
    "Install it with one command.",
    long("more"),
    "## Use",
    long("use"),
  );
  const after = before.replace("Install it with one command.", "Install it with two commands.");

  assert.deepEqual(show(before, after), [
    ["fold", 4],
    ["piece", "Setup"],
    ["old", "Install it with one command."],
    ["piece", "Install it with two commands."],
    ["fold", 6],
  ]);
});

test("a removed section is one entry, named by its heading", () => {
  const before = doc("# Guide", "Stays.", "## Old part", "It did this.", "And that.", "## Kept", "Also stays.");
  const items = pageItems(comparePages(before, doc("# Guide", "Stays.", "## Kept", "Also stays.")));
  const gone = items.filter((item) => item.kind === "gone");

  assert.equal(gone.length, 1);
  assert.equal(gone[0].title, "Old part");
  assert.equal(gone[0].text, "Old part\nIt did this.\nAnd that.");
});

test("a page past its cap says how many changes are in List instead of showing them", () => {
  const lines = Array.from({ length: 200 }, (_, i) => `${long(`w${i}`)}`),
    before = doc(...lines.flatMap((line, i) => [line, `Small ${i} old value.`]));
  const items = pageItems(comparePages(before, before.replaceAll("old value", "new value")));

  assert.equal(items.at(-1).kind, "more");
  assert.equal(
    items.filter((item) => item.change).length + items.at(-1).changes,
    200,
    "none is dropped without a word",
  );
});

test("a page edited in every paragraph is compared in short steps, each with its own old words", () => {
  const line = (i, word) => `Paragraph ${i} says the ${word} thing about item ${i} and goes on for a while.`,
    pages = (word) => doc(...Array.from({ length: 400 }, (_, i) => line(i, word)));
  const diff = [
    "@@ -1,799 +1,799 @@",
    ...pages("old")
      .trimEnd()
      .split("\n")
      .map((text) => `-${text}`),
    ...pages("new")
      .trimEnd()
      .split("\n")
      .map((text) => `+${text}`),
  ];
  const steps = readSteps({ path: "a.md", status: "M", add: 400, del: 400 }, diff, pages("new"));
  let step = steps.next(),
    count = 0;
  for (; !step.done; step = steps.next()) count++;

  assert.equal(count, 400, "it can pause after each");
  assert.deepEqual(
    step.value.page.pieces.map((piece) => piece.old),
    Array.from({ length: 400 }, (_, i) => line(i, "old")),
  );
});

// ---- code

const hunk = (text) => diffRows(text.split("\n"));

test("a code file shows each change with two lines around it, under the function it's in", () => {
  const lines = [
    "import a from 'a';",
    "",
    "export function first() {",
    "  const x = 1;",
    "  const y = 2;",
    "  const z = 4;",
    "  return x;",
    "}",
  ];
  const { items, sections } = codeItems(
    hunk(
      "@@ -3,6 +3,6 @@\n export function first() {\n   const x = 1;\n   const y = 2;\n-  const z = 3;\n+  const z = 4;\n   return x;\n }",
    ),
    lines,
  );

  assert.equal(items.length, 1);
  assert.equal(items[0].name, "first");
  assert.deepEqual(
    items[0].rows.map((row) => row.kind),
    [" ", " ", "-", "+", " ", " "],
  );
  assert.deepEqual(sections, ["first"]);
});

test("a code file past its cap counts every changed line it leaves to List", () => {
  const hunks = Array.from(
    { length: 30 },
    (_, i) => `@@ -${i * 100 + 1},2 +${i * 100 + 1},5 @@\n a\n+one(${i});\n+two(${i});\n+three(${i});\n b`,
  ).join("\n");
  const { items } = codeItems(hunk(hunks)),
    shown = items.filter((item) => item.kind === "code");
  const count = shown.reduce((sum, item) => sum + item.cut + item.rows.filter((row) => row.kind === "+").length, 0);

  assert.ok(shown.reduce((sum, item) => sum + item.rows.length, 0) <= CAPS.codeLines);
  assert.equal(count + items.at(-1).lines, 90);
});

// ---- git's answers, from git

const inRepo = (run) => {
  const dir = tempFolder("reader-"),
    git = (...args) =>
      execFileSync(
        "git",
        [
          "-c",
          "user.name=t",
          "-c",
          "user.email=t@example.com",
          "-c",
          "core.autocrlf=false",
          "-c",
          "commit.gpgsign=false",
          ...args,
        ],
        { cwd: dir, encoding: "utf8" },
      );
  try {
    git("init", "-q");
    return run(dir, git);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
};

test("one git diff of many files comes apart by file, whatever they're called and hold", () =>
  inRepo((dir, git) => {
    mkdirSync(join(dir, "a b"));
    writeFileSync(join(dir, "a b/c d.txt"), "one\ntwo\n");
    writeFileSync(join(dir, "naïve.md"), "# Old\n");
    writeFileSync(join(dir, "patch.txt"), "x\n");
    writeFileSync(join(dir, "same.txt"), Array.from({ length: 20 }, (_, i) => `line ${i}`).join("\n") + "\n");
    git("add", ".");
    git("commit", "-qm", "start");
    writeFileSync(join(dir, "a b/c d.txt"), "one\n2\n");
    writeFileSync(join(dir, "naïve.md"), "# New\n");
    writeFileSync(join(dir, "patch.txt"), "x\ndiff --git a/naïve.md b/naïve.md\n@@ -1 +1 @@\n");
    git("mv", "same.txt", "moved.txt");
    const files = [
      { path: "a b/c d.txt", status: "M" },
      { path: "naïve.md", status: "M" },
      { path: "patch.txt", status: "M" },
      { path: "moved.txt", oldPath: "same.txt", status: "R" },
    ];
    const out = splitDiff(
      git(
        "-c",
        "core.quotePath=false",
        "diff",
        "HEAD",
        ...DIFF_FORMAT,
        "--",
        ...files.flatMap((file) => [file.oldPath, file.path].filter(Boolean)),
      ),
      files,
    );

    assert.deepEqual(out.get("a b/c d.txt").slice(1), [" one", "-two", "+2"]);
    assert.deepEqual(out.get("naïve.md").slice(1), ["-# Old", "+# New"]);
    assert.equal(out.get("patch.txt").length, 4, "a line that reads like git's own header stays the file's");
    assert.deepEqual(out.get("moved.txt"), [], "moved with nothing changed");
  }));

test("the text before a change is rebuilt from its diff", () =>
  inRepo((dir, git) => {
    const before = Array.from({ length: 60 }, (_, i) => `line ${i}`),
      after = ["first", ...before.slice(0, 20), "changed", ...before.slice(23, 58)];
    writeFileSync(join(dir, "a.md"), before.join("\n") + "\n");
    git("add", ".");
    git("commit", "-qm", "start");
    writeFileSync(join(dir, "a.md"), after.join("\n") + "\n");
    const rows = splitDiff(git("diff", "HEAD", ...DIFF_FORMAT), [{ path: "a.md", status: "M" }]).get("a.md");

    assert.equal(oldText(diffRows(rows), splitLines(after.join("\n") + "\n")), before.join("\n"));
  }));

// ---- the summary

const commit = (title) => ({ sha: title, title, subject: title, body: `${title} body`, at: 5 });

test("the summary comes from the pull request, then the commits, then the session, then nothing", () => {
  const all = {
    compare: "branch",
    branch: "me/header-row",
    commits: [commit("A"), commit("B")],
    pull: { number: 12, title: "One row", body: "Why.", url: "https://example.com/12" },
    said: { text: "Done.", at: 9 },
    session: "nav",
  };

  assert.deepEqual([summaryOf(all).title, summaryOf(all).from], ["One row", "pull"]);
  assert.deepEqual(
    [summaryOf({ ...all, pull: null }).title, summaryOf({ ...all, pull: null }).from],
    ["Header row", "commits"],
  );
  const one = summaryOf({ ...all, pull: null, commits: [commit("A")], loose: 1 });
  assert.deepEqual([one.title, one.body, one.note], ["A", "A body", ", and 1 file also has uncommitted changes"]);
  const session = summaryOf({ ...all, pull: null, commits: [] });
  assert.deepEqual([session.title, session.body, session.session], ["Header row", "Done.", "nav"]);
  const loose = summaryOf({ compare: "uncommitted", branch: "me/quick-save" });
  assert.deepEqual([loose.title, loose.from], ["Uncommitted changes", null]);
  // Under Branch the page is about the branch, even while none of it is committed.
  assert.deepEqual(
    ["me/quick-save", "main"].map((branch) => summaryOf({ compare: "branch", branch }).title),
    ["Quick save", "Changes on this branch"],
  );
  const named = (branch) => summaryOf({ ...all, pull: null, branch }).title;
  assert.deepEqual(["main", "HEAD", "ABC-123", "me/ABC-123-fix_the-menu"].map(named), [
    "2 commits",
    "2 commits",
    "ABC-123",
    "ABC-123 Fix the menu",
  ]);
});

test("a pull request's template leaves its comments and test plan out", () => {
  assert.equal(pullText("<!-- Say why -->\nIt was slow.\r\n\r\n## Test plan\n- [ ] click it"), "It was slow.");
  assert.equal(pullText("It was slow.\n\n## How it was checked\n- [x] click it"), "It was slow.");
  assert.equal(
    pullText("It was slow.\n\n## Screenshots\n![a](a.png)\n### Dark\nb\n\n## Breaking changes\nThe key is renamed."),
    "It was slow.\n\n## Breaking changes\nThe key is renamed.",
  );
  // The line every body ends with, in one with no heading over it too, and never the same word in a sentence of its own.
  assert.equal(
    pullText("It was slow.\n\nChecked: local check, fresh review\n\n🤖 Generated with it\n"),
    "It was slow.",
  );
  assert.equal(pullText("Checked: both sizes.\n\nIt was slow."), "Checked: both sizes.\n\nIt was slow.");
  assert.equal(pullText(null), "");
});

test("a session's last words are the last turn it finished, not a tool step or a subagent's", () => {
  const entry = (text, rest = {}) =>
    JSON.stringify({
      type: "assistant",
      timestamp: "2026-12-19T10:00:00Z",
      ...rest,
      message: { stop_reason: "end_turn", content: [{ type: "text", text }], ...rest.message },
    });
  const tail = [
    'ut off"}',
    entry("Earlier."),
    entry("The menu works now."),
    entry("", { message: { content: [{ type: "thinking", thinking: "hm" }] } }),
    entry("Sub.", { isSidechain: true }),
    entry("Looking…", { message: { stop_reason: "tool_use" } }),
  ].join("\n");

  assert.equal(lastSaid(tail).text, "The menu works now.");
  assert.equal(lastSaid("nothing here"), null);
  assert.equal(opening("It works.\n\nIt was waiting.\n\n- a list\n\nChecks: ran."), "It works.\n\nIt was waiting.");
});

// ---- the lines about files

test("a huge change shows the files that fit and leaves deleted and generated ones as lines", () => {
  const files = Array.from({ length: 300 }, (_, i) => ({ path: `f${i}.js`, status: "M", add: 100, del: 0 }));

  assert.equal(shownHere(files).length, CAPS.files);
  assert.ok(shownHere(files.map((file) => ({ ...file, add: 900 }))).length * 900 <= CAPS.lines);
  assert.deepEqual(
    shownHere([
      { path: "yarn.lock", status: "M", add: 5, del: 5 },
      { path: "a.js", status: "D", add: 0, del: 9 },
    ]),
    [],
  );
});

test("a file that can't be read isn't said to be unchanged", () => {
  assert.equal(toEnd(readSteps({ path: "a.csv", status: "A", fresh: true }, null, null)).note, "Couldn't be read");
  assert.equal(toEnd(readSteps({ path: "a.zip", status: "A", fresh: true }, null, "PK\0")).note, "Binary file");
});

// Herdr's script engine ignores these options, so a date made with them would differ there.
test("dates are written without the engine's own formatting", () => {
  for (const file of ["./reader-view.js", "../../shared/format.js"])
    assert.doesNotMatch(
      readFileSync(new URL(file, import.meta.url), "utf8").replace(/^\/\/.*$/gm, ""),
      /toLocale|Intl/,
      file,
    );
});

test("matches run forward in both lists, and one item that moved far doesn't cost the rest", () => {
  const a = Array.from({ length: 600 }, (_, i) => `a${i}`),
    b = ["a599", ...a.slice(0, 599).flatMap((item, i) => (i % 3 ? [item] : [item, "x"]))],
    pairs = align(a, b);
  assert.equal(pairs.length, 599);
  assert.ok(pairs.every(([i, j], k) => a[i] === b[j] && (!k || (i > pairs[k - 1][0] && j > pairs[k - 1][1]))));
});

test("a long new or edited list is laid out in a time that grows with its length", () => {
  const items = Array.from({ length: 3999 }, (_, i) => `- item ${i}`),
    after = ["# List", "", "## Items", "", ...items].join("\n");
  for (const page of [
    comparePages(null, after),
    comparePages(after.replaceAll("item", "thing"), after),
    { ...comparePages(null, after), isNew: false, rewritten: false },
  ]) {
    let looked = 0;
    page.pieces = page.pieces.map((entry) => ({
      ...entry,
      get block() {
        looked++;
        return entry.block;
      },
    }));
    pageItems(page);
    assert.ok(looked < 40 * page.pieces.length, `${looked} looks at ${page.pieces.length} pieces`);
  }
});

test("text made to split forever stops in time", () => {
  // Each stretch has one word both sides have once, and it only shows once the ones around it are matched.
  const side = (n, tail) => {
    const front = [],
      back = [];
    for (let i = 0; i < n; i++) {
      if (i % 2) {
        front.push(`w${i}`);
        back.push(`w${i + 1}`, tail);
      } else {
        front.push(`w${i + 1}`, tail);
        back.push(`w${i}`);
      }
    }
    return [...front.reverse(), "m", ...back];
  };
  // Without the limit this takes seconds, and with it a few milliseconds.
  const was = side(16000, "x"),
    now = side(16000, "y"),
    pairs = under(500, () => align(was, now));
  assert.ok(pairs.every(([i, j], k) => !k || (i > pairs[k - 1][0] && j > pairs[k - 1][1])));
});

test("a before and an after show together, also where only one of them is by a change, and the pair is where the change is", () => {
  const both = "![Before: a list](a.png) ![After: a menu](b.png)",
    far = [long("One"), long("Two"), long("Three"), long("Four")],
    items = (before, after) => pageItems(comparePages(doc(...before), doc(...after)));
  const beside = items([...far, both, "It opens."], [...far, both, "It opens at once."]).filter(
    ({ kind, blocks, index }) => kind === "piece" && blocks[index].side,
  );
  assert.deepEqual(
    beside.map(({ blocks, index }) => blocks[index].side),
    ["Before", "After"],
    "neither is in the fold",
  );
  const [was, now] = items([...far, "![Before: a list](a.png)"], [...far, both]).filter(
    ({ kind, blocks, index }) => kind === "piece" && blocks[index].side,
  );
  assert.ok(was.pairFresh, "one that's new marks the pair they're drawn as");
  assert.deepEqual([was.change, now.change], [true, false], "which is what the change is at");
});
