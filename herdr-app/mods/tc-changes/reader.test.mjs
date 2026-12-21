import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadMod } from "../../test/fake-host.mjs";

const { CAPS, COMMIT_FORMAT, DIFF_FORMAT, align, wordChanges, lostWording, oldText, comparePages, pageItems, codeItems, nameAbove, splitDiff, shownHere, fileNote, shortNames, parseCommits, subjectWords, pullText, lastSaid, opening, summaryOf, readSection, readSteps, whenAt, fullTime } = await loadMod("tc-changes/reader.js");
const { diffRows, splitLines, wrapBreaks, wrapIndent } = await loadMod("tc-changes/diff.js");

const cut = (text, ranges) => ranges.map(([from, to]) => text.slice(from, to));
const doc = (...pieces) => pieces.join("\n\n") + "\n";
const long = (word) => `${word} `.repeat(60).trim() + ".";
// An edit as git's lines of it, in one hunk that holds the whole file.
function hunksOf(was, now) {
  const a = splitLines(was), b = splitLines(now), out = [`@@ -1,${a.length} +1,${b.length} @@`];
  let i = 0, j = 0;
  for (const [atA, atB] of [...align(a, b), [a.length, b.length]]) {
    while (i < atA) out.push(`-${a[i++]}`);
    while (j < atB) out.push(`+${b[j++]}`);
    if (atA < a.length) { out.push(` ${a[i++]}`); j++; }
  }
  return out;
}
// The items of an edit, each as its kind and what it shows.
const show = (before, after, options) => pageItems(comparePages(before, after), options).map((item) => [item.kind, item.kind === "piece" ? item.blocks[item.index].text : item.text ?? item.count ?? item.changes]);

test("new words in a paragraph are marked where they are, joined when only a space parts them", () => {
  const before = "The panel opens on the list.", after = "The panel now opens first on the new page.";
  const { added, lost } = wordChanges(before, after);

  assert.deepEqual(cut(after, added), ["now", "first", "new page"]);
  assert.deepEqual(cut(before, lost), ["list"]);
});

test("only the sentences that lost something show again, and losing a joining word or a comma shows nothing", () => {
  const said = (before, after) => lostWording(before, wordChanges(before, after).lost);

  assert.equal(said("It waits 30 seconds. Then it stops.", "It waits 60 seconds. Then it stops."), "It waits 30 seconds.", "a number is a loss");
  assert.equal(said("Files, or folders, show.", "Files, folders show."), "");
  assert.equal(said("It opens the list.", "It opens the list. It also counts."), "", "nothing was lost");
  assert.equal(said("The old strip sits\nunder the header.\nNext.", "The picker sits\nin the header.\nNext."), "The old strip sits\nunder the header.", "a sentence wrapped by hand is whole");
  assert.equal(lostWording("run(old);\nstay();", [[4, 7]], true), "run(old);", "code goes by its lines");
});

test("two long lists that share no order are still matched by what each has once", () => {
  const a = Array.from({ length: 700 }, (_, i) => `a${i}`), b = ["x", ...a.slice(0, 350), "y", ...a.slice(352), "z"];
  const pairs = align(a, b);

  assert.equal(pairs.length, 698, "past the size that's compared item by item");
  assert.ok(pairs.every(([i, j]) => a[i] === b[j]));
});

test("a doc shows its edit under its heading, with the old wording first and the rest folded", () => {
  const before = doc("# Guide", long("intro"), "## Setup", "Install it with one command.", long("more"), "## Use", long("use"));
  const after = before.replace("Install it with one command.", "Install it with two commands.");

  assert.deepEqual(show(before, after), [
    ["fold", 4], ["piece", "Setup"], ["old", "Install it with one command."], ["piece", "Install it with two commands."], ["fold", 6],
  ]);
});

test("an edit right under a removed paragraph is still an edit", () => {
  const items = show(doc("# G", "This whole part goes away now.", "It waits thirty seconds here."), doc("# G", "It waits sixty seconds here."));

  assert.deepEqual(items.filter(([kind]) => kind !== "fold"), [["piece", "G"], ["gone", "This whole part goes away now."], ["old", "It waits thirty seconds here."], ["piece", "It waits sixty seconds here."]]);
});

test("a short neighbor of a change shows beside it, and a long one folds", () => {
  const before = doc("Short before.", "Old middle here now.", "Short after.", long("far"));
  const items = show(before, before.replace("Old middle", "New middle"));

  assert.deepEqual(items.map(([kind]) => kind), ["piece", "old", "piece", "piece", "fold"]);
});

test("an opened fold shows its own lines and keeps its place", () => {
  const before = doc("# Guide", long("intro"), "## Setup", "Install it with one command."), compared = comparePages(before, before.replace("one command", "two commands"));
  const [fold] = pageItems(compared, { path: "a.md" }), opened = pageItems(compared, { path: "a.md", opened: new Set([fold.key]) });

  assert.equal(opened[0].open, true);
  assert.deepEqual(opened.slice(1, 3).map((item) => item.blocks[item.index].text), ["Guide", long("intro")]);
  assert.deepEqual(opened[3].blocks[opened[3].index].text, "Setup", "the rest follows as before");
});

test("a removed section is one entry, named by its heading", () => {
  const before = doc("# Guide", "Stays.", "## Old part", "It did this.", "And that.", "## Kept", "Also stays.");
  const items = pageItems(comparePages(before, doc("# Guide", "Stays.", "## Kept", "Also stays.")));
  const gone = items.filter((item) => item.kind === "gone");

  assert.equal(gone.length, 1);
  assert.equal(gone[0].title, "Old part");
  assert.equal(gone[0].text, "Old part\nIt did this.\nAnd that.");
});

test("old prose wrapped by hand flows like the page, and its list items keep their lines", () => {
  const old = (before, after) => pageItems(comparePages(doc("# G", before), doc("# G", after))).find((item) => item.kind === "old" || item.kind === "gone");

  assert.equal(old("The old strip sits\nunder the header.", "The picker sits\nin the header.").text, "The old strip sits under the header.");
  const gone = old("It did this\nand that:\n- one thing\n  wrapped\n- two", "Stays.");
  assert.equal(gone.text, "It did this and that:\none thing wrapped\ntwo");
  assert.equal(gone.count, 5, "counted as git counts them");
});

test("a new doc shows its start with no tint, and a mostly rewritten one isn't tinted either", () => {
  const fresh = pageItems(comparePages(null, doc("# New", ...Array.from({ length: 30 }, (_, i) => `Paragraph ${i}.`))));
  assert.equal(fresh.filter((item) => item.kind === "piece").length, CAPS.newPieces);
  assert.ok(fresh.every((item) => !item.marks?.length));
  assert.equal(fresh.filter((item) => item.change).length, 1, "one change to step to");

  const rewritten = comparePages(doc("# Guide", "One two three."), doc("# Guide", long("wholly"), long("different")));
  assert.equal(rewritten.rewritten, true);
  assert.ok(pageItems(rewritten).every((item) => !item.marks?.length && item.kind !== "old"));
});

test("a changed value in a doc's header block is named, not struck through as text", () => {
  const front = (model) => `---\nname: critic\nmodel: ${model}\n---\n\nLooks at a screen.\n`;
  const item = pageItems(comparePages(front("opus"), front("fable"))).find((each) => each.blocks?.[each.index].kind === "front");

  assert.deepEqual(item.names, ["model"]);
});

test("a page past its cap says how many changes are in List instead of showing them", () => {
  const lines = Array.from({ length: 200 }, (_, i) => `${long(`w${i}`)}`), before = doc(...lines.flatMap((line, i) => [line, `Small ${i} old value.`]));
  const items = pageItems(comparePages(before, before.replaceAll("old value", "new value")));

  assert.equal(items.at(-1).kind, "more");
  assert.equal(items.filter((item) => item.change).length + items.at(-1).changes, 200, "none is dropped without a word");
});

test("a page edited in every paragraph is compared in short steps, each with its own old words", () => {
  const line = (i, word) => `Paragraph ${i} says the ${word} thing about item ${i} and goes on for a while.`, pages = (word) => doc(...Array.from({ length: 400 }, (_, i) => line(i, word)));
  const diff = ["@@ -1,799 +1,799 @@", ...pages("old").trimEnd().split("\n").map((text) => `-${text}`), ...pages("new").trimEnd().split("\n").map((text) => `+${text}`)];
  const steps = readSteps({ path: "a.md", status: "M", add: 400, del: 400 }, diff, pages("new"));
  let step = steps.next(), count = 0;
  for (; !step.done; step = steps.next()) count++;

  assert.equal(count, 400, "it can pause after each");
  assert.deepEqual(step.value.page.pieces.map((piece) => piece.old), Array.from({ length: 400 }, (_, i) => line(i, "old")));
});

// ---- code

const hunk = (text) => diffRows(text.split("\n"));

test("a code file shows each change with two lines around it, under the function it's in", () => {
  const lines = ["import a from 'a';", "", "export function first() {", "  const x = 1;", "  const y = 2;", "  const z = 4;", "  return x;", "}"];
  const { items, sections } = codeItems(hunk("@@ -3,6 +3,6 @@\n export function first() {\n   const x = 1;\n   const y = 2;\n-  const z = 3;\n+  const z = 4;\n   return x;\n }"), lines);

  assert.equal(items.length, 1);
  assert.equal(items[0].name, "first");
  assert.deepEqual(items[0].rows.map((row) => row.kind), [" ", " ", "-", "+", " ", " "]);
  assert.deepEqual(sections, ["first"]);
});

test("comments and imports at a file's top leave the room to the code under them", () => {
  const notes = Array.from({ length: 60 }, (_, i) => `+// note ${i}`).join("\n");
  const rows = hunk(`@@ -1,1 +1,61 @@\n${notes}\n a\n@@ -90,3 +150,4 @@\n b\n+run();\n c\n d`);
  const { items } = codeItems(rows);

  assert.deepEqual(items.filter((item) => item.kind === "code").map((item) => item.rows.some((row) => row.text === "run();")), [false, true]);
  assert.equal(items[0].cut, 60 - CAPS.partLines, "what's cut is counted");
});

test("a code file past its cap counts every changed line it leaves to List", () => {
  const hunks = Array.from({ length: 30 }, (_, i) => `@@ -${i * 100 + 1},2 +${i * 100 + 1},5 @@\n a\n+one(${i});\n+two(${i});\n+three(${i});\n b`).join("\n");
  const { items } = codeItems(hunk(hunks)), shown = items.filter((item) => item.kind === "code");
  const count = shown.reduce((sum, item) => sum + item.cut + item.rows.filter((row) => row.kind === "+").length, 0);

  assert.ok(shown.reduce((sum, item) => sum + item.rows.length, 0) <= CAPS.codeLines);
  assert.equal(count + items.at(-1).lines, 90);
});

test("the name over a change is what holds it, in the languages that put one there", () => {
  const at = (text, line) => nameAbove(text.split("\n"), line);

  assert.equal(at("class Panel {\n  draw(t) {\n    const a = 1;\n    return a;\n  }\n}", 4), "draw");
  assert.equal(at("def load(path):\n    text = read(path)\n\n    return text", 4), "load");
  assert.equal(at("func (s *Server) Start(ctx Context) error {\n\treturn nil\n}", 2), "Start");
  assert.equal(at("if (ready) {\n  go();\n}", 2), null, "an if isn't a name");
  assert.equal(at("# Title\n\nwords", 3), null);
});

// ---- git's answers, from git

const inRepo = (run) => {
  const dir = mkdtempSync(join(tmpdir(), "reader-")), git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", "-c", "commit.gpgsign=false", ...args], { cwd: dir, encoding: "utf8" });
  try { git("init", "-q"); return run(dir, git); } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); }
};

test("one git diff of many files comes apart by file, whatever they're called and hold", () => inRepo((dir, git) => {
  mkdirSync(join(dir, "a b"));
  writeFileSync(join(dir, "a b/c d.txt"), "one\ntwo\n");
  writeFileSync(join(dir, "naïve.md"), "# Old\n");
  writeFileSync(join(dir, "patch.txt"), "x\n");
  writeFileSync(join(dir, "same.txt"), Array.from({ length: 20 }, (_, i) => `line ${i}`).join("\n") + "\n");
  git("add", "."); git("commit", "-qm", "start");
  writeFileSync(join(dir, "a b/c d.txt"), "one\n2\n");
  writeFileSync(join(dir, "naïve.md"), "# New\n");
  writeFileSync(join(dir, "patch.txt"), "x\ndiff --git a/naïve.md b/naïve.md\n@@ -1 +1 @@\n");
  git("mv", "same.txt", "moved.txt");
  const files = [{ path: "a b/c d.txt", status: "M" }, { path: "naïve.md", status: "M" }, { path: "patch.txt", status: "M" }, { path: "moved.txt", oldPath: "same.txt", status: "R" }];
  const out = splitDiff(git("-c", "core.quotePath=false", "diff", "HEAD", ...DIFF_FORMAT, "--", ...files.flatMap((file) => [file.oldPath, file.path].filter(Boolean))), files);

  assert.deepEqual(out.get("a b/c d.txt").slice(1), [" one", "-two", "+2"]);
  assert.deepEqual(out.get("naïve.md").slice(1), ["-# Old", "+# New"]);
  assert.equal(out.get("patch.txt").length, 4, "a line that reads like git's own header stays the file's");
  assert.deepEqual(out.get("moved.txt"), [], "moved with nothing changed");
}));

test("the text before a change is rebuilt from its diff", () => inRepo((dir, git) => {
  const before = Array.from({ length: 60 }, (_, i) => `line ${i}`), after = ["first", ...before.slice(0, 20), "changed", ...before.slice(23, 58)];
  writeFileSync(join(dir, "a.md"), before.join("\n") + "\n");
  git("add", "."); git("commit", "-qm", "start");
  writeFileSync(join(dir, "a.md"), after.join("\n") + "\n");
  const rows = splitDiff(git("diff", "HEAD", ...DIFF_FORMAT), [{ path: "a.md", status: "M" }]).get("a.md");

  assert.equal(oldText(diffRows(rows), splitLines(after.join("\n") + "\n")), before.join("\n"));
}));

test("commits read as what they did, without their trailers", () => inRepo((dir, git) => {
  writeFileSync(join(dir, "a.txt"), "a\n");
  git("add", "."); git("commit", "-qm", "feat(panels)!: drop the strip\n\nThe picker replaces it.\n\n- One row: less to scan\n\nCo-Authored-By: Someone <a@example.com>\nReviewed-By: Someone");
  const [commit] = parseCommits(git("log", `--format=${COMMIT_FORMAT}`));

  assert.equal(commit.title, "Breaking: Drop the strip");
  assert.equal(commit.body, "The picker replaces it.\n\n- One row: less to scan");
  assert.equal(subjectWords("Merge branch 'main'"), "Merge branch 'main'");
}));

// ---- the summary

const commit = (title) => ({ sha: title, title, subject: title, body: `${title} body`, at: 5 });

test("the summary comes from the pull request, then the commits, then the session, then nothing", () => {
  const all = { compare: "branch", branch: "me/header-row", commits: [commit("A"), commit("B")], pull: { number: 12, title: "One row", body: "Why.", url: "https://example.com/12" }, said: { text: "Done.", at: 9 }, session: "nav" };

  assert.deepEqual([summaryOf(all).title, summaryOf(all).from], ["One row", "pull"]);
  assert.deepEqual([summaryOf({ ...all, pull: null }).title, summaryOf({ ...all, pull: null }).from], ["Header row", "commits"]);
  const one = summaryOf({ ...all, pull: null, commits: [commit("A")], loose: 1 });
  assert.deepEqual([one.title, one.body, one.note], ["A", "A body", " · 1 file also has uncommitted changes"]);
  const session = summaryOf({ ...all, pull: null, commits: [] });
  assert.deepEqual([session.title, session.body, session.session], ["Header row", "Done.", "nav"]);
  const loose = summaryOf({ compare: "uncommitted", branch: "me/quick-save" });
  assert.deepEqual([loose.title, loose.from], ["Uncommitted changes", null]);
  // Under Branch the page is about the branch, even while none of it is committed.
  assert.deepEqual(["me/quick-save", "main"].map((branch) => summaryOf({ compare: "branch", branch }).title), ["Quick save", "Changes on this branch"]);
  const named = (branch) => summaryOf({ ...all, pull: null, branch }).title;
  assert.deepEqual(["main", "HEAD", "ABC-123", "me/ABC-123-fix_the-menu"].map(named), ["2 commits", "2 commits", "ABC-123", "ABC-123 Fix the menu"]);
});

test("a pull request's template leaves its comments and test plan out", () => {
  assert.equal(pullText("<!-- Say why -->\nIt was slow.\r\n\r\n## Test plan\n- [ ] click it"), "It was slow.");
  assert.equal(pullText("It was slow.\n\n## Screenshots\n![a](a.png)\n### Dark\nb\n\n## Breaking changes\nThe key is renamed."), "It was slow.\n\n## Breaking changes\nThe key is renamed.");
  assert.equal(pullText(null), "");
});

test("a session's last words are the last turn it finished, not a tool step or a subagent's", () => {
  const entry = (text, rest = {}) => JSON.stringify({ type: "assistant", timestamp: "2026-12-19T10:00:00Z", ...rest, message: { stop_reason: "end_turn", content: [{ type: "text", text }], ...rest.message } });
  const tail = ['ut off"}', entry("Earlier."), entry("The menu works now."), entry("", { message: { content: [{ type: "thinking", thinking: "hm" }] } }), entry("Sub.", { isSidechain: true }), entry("Looking…", { message: { stop_reason: "tool_use" } })].join("\n");

  assert.equal(lastSaid(tail).text, "The menu works now.");
  assert.equal(lastSaid("nothing here"), null);
  assert.equal(opening("It works.\n\nIt was waiting.\n\n- a list\n\nChecks: ran."), "It works.\n\nIt was waiting.");
});

// ---- the lines about files

test("a file's line says where its changes are, or the one thing there is to say", () => {
  const file = (rest) => ({ path: "a.js", status: "M", add: 1, del: 1, ...rest });

  assert.equal(fileNote(file(), { sections: ["a", "b", "c"] }), "a, b and c");
  assert.equal(fileNote(file(), { sections: ["a", "b", "c", "d"] }), "a, b and 2 more");
  assert.equal(fileNote(file({ status: "D" })), "Deleted");
  assert.equal(fileNote(file({ path: "pnpm-lock.yaml" })), "Lockfile");
  assert.equal(fileNote(file({ status: "R", oldPath: "old/a.js" }), { noText: "No text changed" }), "Moved from old/a.js");
  assert.equal(fileNote(file({ status: "A", path: "shot.png", binary: true }), { noText: "Not text" }), "Picture");
});

test("files with one name keep as much folder as tells them apart", () => {
  assert.deepEqual(shortNames(["x/a/main.js", "y/a/main.js", "z/b/main.js", "readme.md"]), ["x/a/main.js", "y/a/main.js", "b/main.js", "readme.md"]);
  assert.deepEqual(shortNames(["a/index.ts", "b/a/index.ts", "index.ts"]), ["a/index.ts", "b/a/index.ts", "index.ts"], "one path can end another");
  assert.deepEqual(shortNames(["a/x.js", "a/x.js"]), ["a/x.js", "a/x.js"], "one listed twice has no more folder to add");
});

test("a huge change shows the files that fit and leaves deleted and generated ones as lines", () => {
  const files = Array.from({ length: 300 }, (_, i) => ({ path: `f${i}.js`, status: "M", add: 100, del: 0 }));

  assert.equal(shownHere(files).length, CAPS.files);
  assert.ok(shownHere(files.map((file) => ({ ...file, add: 900 }))).length * 900 <= CAPS.lines);
  assert.deepEqual(shownHere([{ path: "yarn.lock", status: "M", add: 5, del: 5 }, { path: "a.js", status: "D", add: 0, del: 9 }]), []);
});

test("a file with nothing to read as text says so and shows nothing", () => {
  assert.deepEqual(readSection({ path: "a.bin", status: "A", add: 0, del: 0, binary: true }, null, "a\0b"), { note: "Not text" });
  assert.deepEqual(readSection({ path: "run.sh", status: "M", add: 0, del: 0 }, [], "x"), { note: "No text changed" });
  assert.equal(readSection({ path: "empty.md", status: "A", add: 0, del: 0 }, null, "").note, "Empty");
});

test("a minified line shows its start, and a table's old rows keep a line each", () => {
  const { items } = readSection({ path: "min.js", status: "M", add: 1, del: 1 }, ["@@ -1 +1 @@", `-${"a".repeat(9000)}`, `+${"b".repeat(9000)}`], `${"b".repeat(9000)}\n`);
  assert.ok(items[0].rows.every((row) => row.text.length <= 401 && row.text.endsWith("…")));

  const table = (files, lines) => doc("# G", `| Name | Limit |\n| --- | --- |\n| Files | ${files} |\n| Lines | ${lines} |\n| Parts | 48 |`);
  assert.equal(pageItems(comparePages(table(50, 800), table(75, 900))).find((item) => item.kind === "old").text, "Files  50\nLines  800");
});

test("a moment reads as the time today, then by its day, with the whole of it to hover", () => {
  const now = new Date(2026, 11, 19, 0, 30).getTime(), at = (...when) => whenAt(new Date(...when).getTime(), { now });

  assert.deepEqual([at(2026, 11, 19, 0, 5), at(2026, 11, 18, 23, 50), at(2026, 11, 13, 9), at(2026, 11, 12, 9), at(2025, 11, 12, 9)], ["12:05am", "Yesterday", "Sun", "Dec 12", "Dec 12, 2025"]);
  assert.equal(whenAt(now - 3600000, { now, inSentence: true }), "yesterday");
  assert.equal(fullTime(new Date(2026, 11, 19, 15, 40).getTime()), "Saturday, December 19, 2026 at 3:40pm");
});

test("changes past a page's cap are counted even where they sit together, with no folds between them", () => {
  const many = (word, every = 1) => doc(...Array.from({ length: 400 }, (_, i) => `Paragraph ${i} says ${i % every ? "the same" : word} here, ${"at some length ".repeat(18)}.`));
  for (const every of [1, 5]) {
    const { page } = readSection({ path: "a.md", status: "M", add: 1, del: 1 }, hunksOf(many("old", every), many("new", every)), many("new", every)), items = pageItems(page);
    const more = items.at(-1), shown = items.filter((item) => item.kind === "piece" && item.changed).length;
    assert.equal(more.kind, "more");
    assert.equal(shown + more.changes, 400 / every);
    assert.notEqual(items.at(-2).kind, "fold");
  }
});

test("a doc whose change its page can't show says so, and what was removed without words has a name", () => {
  const read = (was, now) => readSection({ path: "a.md", status: "M", add: 1, del: 1 }, hunksOf(was, now), now), gone = (was, now) => pageItems(read(was, now).page).find((item) => item.kind === "gone").text;

  assert.equal(read("# A\n\n<!-- one -->\n\nText.\n", "# A\n\n<!-- two -->\n\nText.\n").note, "No visible text changed");
  assert.equal(gone("# A\n\nText.\n\n![](a.png)\n\nMore.\n", "# A\n\nText.\n\nMore.\n"), "Picture");
  assert.equal(gone("# A\n\nText.\n\n---\n\nMore.\n", "# A\n\nText.\n\nMore.\n"), "Divider");
});

test("a link that only goes somewhere else shows no old wording, since it reads the same", () => {
  const was = "# A\n\nSee [docs](https://a.example.com/x).\n", now = was.replace("/x", "/y"), items = pageItems(readSection({ path: "a.md", status: "M" }, hunksOf(was, now), now).page);
  assert.deepEqual(items.map((item) => [item.kind, Boolean(item.change)]), [["piece", false], ["piece", true]]);
});

test("a run of changed pieces shares one bar, its old words included, and only new words among old get a tint", () => {
  const was = doc("# A", "One stays the same here.", "Run it once a day.", "Last one."), now = doc("# A", "One stays the same here.", "Run it twice a day.", "A whole new paragraph.", "Last one.");
  const items = pageItems(readSection({ path: "a.md", status: "M" }, hunksOf(was, now), now).page).filter((item) => item.fresh);
  assert.deepEqual(items.map((item) => [item.kind, item.fresh.above, item.fresh.below, item.marks?.length ?? 0]), [["old", false, true, 0], ["piece", true, true, 1], ["piece", true, false, 0]]);
});

test("sentences lost from different places in a paragraph say something sat between them", () => {
  const text = "One goes. Two stays. Three goes.", at = (words) => [text.indexOf(words), text.indexOf(words) + words.length];
  assert.equal(lostWording(text, [at("One goes"), at("Three goes")], false), "One goes. … Three goes.");
});

test("a change to tests alone just says so, since a test's name is a sentence", () => {
  const was = 'test("it saves", () => {\n  go(1);\n});\n', now = was.replace("1", "2");
  assert.equal(readSection({ path: "a.test.js", status: "M", add: 1, del: 1 }, hunksOf(was, now), now).note, "Tests");
});

test("a file that can't be read isn't said to be unchanged", () => {
  assert.equal(readSection({ path: "a.csv", status: "A", fresh: true }, null, null).note, "Couldn't be read");
  assert.equal(readSection({ path: "a.zip", status: "A", fresh: true }, null, "PK\0").note, "Not text");
});

// Herdr's script engine ignores these options, so a date made with them would differ there.
test("dates are written without the engine's own formatting", () => {
  assert.doesNotMatch(readFileSync(new URL("./reader.js", import.meta.url), "utf8").replace(/^\/\/.*$/gm, ""), /toLocale|Intl/);
});

test("a long table shows its head and the rows around the change, and the rest on a click", () => {
  const was = `# A\n\n| Name | Where |\n|---|---|\n${Array.from({ length: 20 }, (_, i) => `| row ${i} | place ${i} |`).join("\n")}\n`, now = was.replace("place 9 ", "elsewhere ");
  const { page } = readSection({ path: "a.md", status: "M" }, hunksOf(was, now), now), table = (items) => items.find((item) => item.marks?.length), read = (options) => pageItems(page, { path: "a.md", ...options });
  const short = table(read()), { text } = short.blocks[short.index], fold = read().at(-1);

  assert.equal(text, "| Name | Where |\n|---|---|\n| row 8 | place 8 |\n| row 9 | elsewhere |\n| row 10 | place 10 |");
  assert.deepEqual(cut(text, short.marks), ["elsewhere"]);
  assert.deepEqual([fold.kind, fold.count, fold.open], ["fold", 17, false]);
  const open = table(read({ opened: new Set([fold.key]) }));
  assert.equal(open.blocks[open.index].text.split("\n").length, 22);
});

test("two small edits far apart in a long table, paragraph or code block are still an edit", () => {
  const row = (i, word) => `| setting ${i} | it is on by default | ${word} |`, rows = (word) => ["| Name | What | Value |", "|---|---|---|", ...Array.from({ length: 200 }, (_, i) => row(i, i === 4 || i === 190 ? word : "yes"))].join("\n");
  const prose = (word) => Array.from({ length: 200 }, (_, i) => `Step ${i} is the one of the ${i === 4 || i === 190 ? word : "set"} that is on.`).join(" ");
  for (const make of [rows, prose, (word) => `\`\`\`\n${rows(word)}\n\`\`\``]) {
    const { pieces } = comparePages(doc("# A", make("old")), doc("# A", make("new")));
    assert.deepEqual(pieces.map((piece) => [piece.state, piece.marks.length]), [["same", 0], ["edited", 2]]);
  }
});

test("matches run forward in both lists, and one item that moved far doesn't cost the rest", () => {
  const a = Array.from({ length: 600 }, (_, i) => `a${i}`), b = ["a599", ...a.slice(0, 599).flatMap((item, i) => (i % 3 ? [item] : [item, "x"]))], pairs = align(a, b);
  assert.equal(pairs.length, 599);
  assert.ok(pairs.every(([i, j], k) => a[i] === b[j] && (!k || i > pairs[k - 1][0] && j > pairs[k - 1][1])));
});

test("a mostly rewritten doc says how much it lost past what it shows", () => {
  const paragraphs = (word, n) => doc("# A", ...Array.from({ length: n }, (_, i) => `${word}${i} ${word}ly ${word}ing ${word}ed.`)), { page } = readSection({ path: "a.md", status: "M" }, hunksOf(paragraphs("was", 80), paragraphs("now", 20)), paragraphs("now", 20));
  assert.ok(page.rewritten);
  const gone = pageItems(page).filter((item) => item.kind === "gone");
  assert.equal(gone.reduce((sum, item) => sum + item.count, 0), 80);
});

test("a comment in a pull request's code isn't one of its headings", () => {
  const body = "Adds X.\n\n```sh\n# testing locally\nmake\n```\n\n## Test plan\n\n```sh\n# run it\nmake test\n```\n\n## Why\n\nBecause.";
  assert.equal(pullText(body), "Adds X.\n\n```sh\n# testing locally\nmake\n```\n\n## Why\n\nBecause.");
});

test("a code example on a bullet of a pull request doesn't hide the section to leave out after it", () => {
  assert.equal(pullText("- ```sh\n  make\n  ```\n\n## Test plan\n\nClick it."), "- ```sh\n  make\n  ```");
});

test("a long new or edited list is laid out in a time that grows with its length", () => {
  const items = Array.from({ length: 3999 }, (_, i) => `- item ${i}`), after = ["# List", "", "## Items", "", ...items].join("\n");
  for (const page of [comparePages(null, after), comparePages(after.replaceAll("item", "thing"), after), { ...comparePages(null, after), isNew: false, rewritten: false }]) {
    let looked = 0;
    page.pieces = page.pieces.map((entry) => ({ ...entry, get block() { looked++; return entry.block; } }));
    pageItems(page);
    assert.ok(looked < 40 * page.pieces.length, `${looked} looks at ${page.pieces.length} pieces`);
  }
});

test("a part is named for what was removed or added, not for what it sits above", () => {
  const foo = "function foo() {\n  a();\n  b();\n}\n", baz = "function baz() {\n  c();\n}\n", bar = "function bar() {\n  d();\n}\n", note = (was, now) => readSection({ path: "a.js", status: "M", add: 1, del: 1 }, hunksOf(was, now), now).note;
  assert.equal(note(foo + baz + bar, foo + bar), "baz");
  assert.equal(note(foo, foo.replace("  b();\n", "")), "foo");
  assert.equal(note(foo, `${foo}\n${baz}`), "baz");
  assert.equal(note("function was() {\n  a();\n}\n", "function now() {\n  a();\n}\n"), "now");
});

test("a deep line's later lines keep the indent that's cut off the left", () => {
  const text = `${" ".repeat(24)}something(alphaValue, betaValue, gammaValue)`;
  assert.equal(wrapIndent(text, 41, 2, 8), 8);
  assert.equal(wrapIndent("    short", 41, 2, 2), 6);
  const ends = wrapBreaks(text, 41, 2, 8), room = 41 - 8;
  assert.ok(ends.every((at, k) => (ends[k + 1] ?? text.length) - at <= room + 1));
});

test("a long table that repeats every word it has is still matched, by its rows", () => {
  const table = (changed) => ["| Tool | Mac | PC |", "|---|---|---|", ...Array.from({ length: 120 }, (_, i) => `| ${["git", "node", "gh"][i % 3]} | yes | ${changed.includes(i) ? "no" : "yes"} |`)].join("\n");
  const { pieces } = comparePages(doc("# A", table([])), doc("# A", table([10, 100])));
  assert.deepEqual(pieces.map((piece) => [piece.state, piece.marks.length]), [["same", 0], ["edited", 2]]);
});

test("text made to split forever stops in time", () => {
  // Each stretch has one word both sides have once, and it only shows once the ones around it are matched.
  const side = (n, tail) => { let out = ["m"]; for (let i = 0; i < n; i++) out = i % 2 ? [`w${i}`, ...out, `w${i + 1}`, tail] : [tail, `w${i + 1}`, ...out, `w${i}`]; return out; };
  const began = performance.now(), pairs = align(side(4000, "x"), side(4000, "y"));
  assert.ok(performance.now() - began < 500);
  assert.ok(pairs.every(([i, j], k) => !k || i > pairs[k - 1][0] && j > pairs[k - 1][1]));
});

test("a part in code set in by tabs is named for what holds it", () => {
  const was = "class Box {\n\tget size() { return this.n; }\n\twidth = 1;\n}\n", now = was.replace("1;", "2;");
  assert.equal(readSection({ path: "a.js", status: "M", add: 1, del: 1 }, hunksOf(was, now), now).note, "Box");
});

test("a fence in a pull request ends only at its own kind", () => {
  const body = "A.\n\n````md\n```sh\n# testing\n```\n````\n\n## Testing\n\n```\n~~~\n# no\n```\n\n## Why\n\nB.";
  assert.equal(pullText(body), "A.\n\n````md\n```sh\n# testing\n```\n````\n\n## Why\n\nB.");
});
