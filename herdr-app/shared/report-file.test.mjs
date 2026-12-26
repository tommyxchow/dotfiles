// What a report on a pull request has to get right before it shows, against real git.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { before, test } from "node:test";
import { tempFolder } from "../test/temp-folder.mjs";
import { asLine, changesIn, checked, isOf, reportIn, reportPath, sinceReport } from "./report-file.js";

const URL_OF = "https://github.com/Ada/Shop/pull/7";
let root, base, head;
const git = (args) =>
  new Promise((done) =>
    execFile(
      "git",
      [
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.autocrlf=false",
        ...args,
      ],
      { cwd: root, maxBuffer: 1e8 },
      (error, stdout, stderr) => done({ code: error ? (error.code ?? 1) : 0, stdout, stderr }),
    ),
  );
const put = (path, words) => {
  mkdirSync(join(root, dirname(path)), { recursive: true });
  writeFileSync(join(root, path), words);
};
const commit = async (words) => {
  await git(["add", "-A"]);
  assert.equal((await git(["commit", "-qm", words])).code, 0);
  return (await git(["rev-parse", "HEAD"])).stdout.trim();
};
const LINES = Array.from({ length: 20 }, (_, i) => `line ${i}`).join("\n") + "\n";
before(async () => {
  root = tempFolder("report-file-");
  await git(["init", "-q", "-b", "main"]);
  put("src/a.js", "one\n");
  put("src/old name.js", LINES);
  put("src/gone.js", "x\ny\n");
  base = await commit("start");
  put("src/a.js", "two\nthree\n");
  await git(["mv", "src/old name.js", "src/nëw.js"]);
  await git(["rm", "-q", "src/gone.js"]);
  put("src/nëw.js", `${LINES}more\n`);
  put("logo.png", Buffer.from([0, 1, 2, 0]));
  put("made/one.js", "1\n");
  put("made/two.js", "2\n");
  head = await commit("change");
});

const written = (over = {}) => ({
  pull: URL_OF,
  commit: head,
  base,
  what: "Two chats with the same person become one.",
  risk: { level: "medium", why: "An old chat could show twice." },
  parts: [
    { title: "Merge them", says: "The newest copy wins.", risk: "high", files: ["src/a.js", "src/nëw.js"] },
    { title: "Drop the old way", says: "Nothing used it.", risk: "low", files: ["src/gone.js"] },
  ],
  left: [{ why: "Made by a program", files: ["made/", "logo.png"] }],
  ...over,
});
const readIn = (over) => reportIn(JSON.stringify(written(over)));
const held = async (over) => {
  const { report, wrong } = readIn(over);
  assert.deepEqual(wrong, []);
  return checked(git, report);
};

test("a report that holds has every file once, with git's own counts", async () => {
  const { report, wrong } = await held();
  assert.deepEqual(wrong, []);
  assert.deepEqual(
    report.parts.map(({ add, del, files }) => [add, del, files.map(({ path }) => path)]),
    [
      [3, 1, ["src/a.js", "src/nëw.js"]],
      [0, 2, ["src/gone.js"]],
    ],
  );
  assert.equal(report.parts[0].files[1].oldPath, "src/old name.js");
  assert.deepEqual(report.left[0].files.map(({ path }) => path).sort(), ["logo.png", "made/one.js", "made/two.js"]);
});

test("counts a session writes itself are never taken", async () => {
  const parts = written().parts.map((part) => ({ ...part, add: 900, del: 900 }));
  const { report } = await held({ parts });
  assert.deepEqual([report.parts[0].add, report.parts[0].del], [3, 1]);
});

test("a file in no part, in two, or not in the change is named", async () => {
  const [first, second] = written().parts;
  const missing = await held({ parts: [first] });
  assert.match(missing.wrong.join("\n"), /doesn't cover src\/gone\.js/);
  const twice = await held({ parts: [first, { ...second, files: ["src/gone.js", "src/a.js"] }] });
  assert.match(twice.wrong.join("\n"), /src\/a\.js is in part 1 and in part 2/);
  const strange = await held({ parts: [first, { ...second, files: ["src/gone.js", "src/b.js"] }] });
  assert.match(strange.wrong.join("\n"), /part 2 has src\/b\.js, which this pull request doesn't change/);
});

test("a left-out folder leaves the files a part names to that part", async () => {
  const [first, second] = written().parts;
  const { report, wrong } = await held({ parts: [{ ...first, files: [...first.files, "made/one.js"] }, second] });
  assert.deepEqual(wrong, []);
  assert.deepEqual(report.left[0].files.map(({ path }) => path).sort(), ["logo.png", "made/two.js"]);
});

test("a commit that isn't here is git's failure, not the report's", async () => {
  assert.equal(await checked(git, readIn({ commit: "0".repeat(40) }).report), null);
  assert.equal(await checked(git, readIn({ base: head, commit: base }).report), null, "the base isn't under it");
});

test("your own diff settings don't change what counts as moved", async () => {
  await git(["config", "diff.renames", "false"]);
  try {
    assert.equal((await changesIn(git, { base, commit: head })).get("src/nëw.js").status, "R");
  } finally {
    await git(["config", "--unset", "diff.renames"]);
  }
});

test("what isn't a report says why, whatever shape it has", () => {
  for (const text of ["", "[]", "null", "7", "{", '{"parts":7}', '{"parts":[null],"left":[null],"risk":7,"flow":{}}'])
    assert.ok(reportIn(text).wrong.length, text);
  const says = (over) => readIn(over).wrong.join("\n");
  assert.match(says({ what: "x".repeat(2000) }), /what is 2000 characters long/);
  assert.match(says({ what: "\u200b \u202e" }), /what is missing/);
  assert.match(says({ risk: { level: "dire", why: "x" } }), /risk's level is one of low, medium, high/);
  assert.match(says({ parts: [] }), /takes 1 to 8 parts/);
  assert.match(says({ commit: "main" }), /commit isn't a whole commit id/);
  assert.match(says({ flow: { before: ["One"], after: ["One", "Two"] } }), /flow's before takes 2 to 5 steps/);
});

test("words can't hide or turn the text round", () => {
  assert.equal(readIn({ what: "Safe\u202e \u200b\n to  read" }).report.what, "Safe to read");
});

test("a report is of one pull request, however its address is written", () => {
  assert.ok(isOf(readIn().report, "https://github.com/ada/shop/pull/7"));
  assert.ok(!isOf(readIn().report, "https://github.com/ada/shop/pull/8"));
  assert.equal(
    reportPath({ host: "github.com", repo: "Ada/Shop", number: 7 }, "/home/x/"),
    "/home/x/.local/state/tldr/reports/ada-shop-7.json",
  );
});

test("later commits name the parts they changed, new files, and a rewrite", async () => {
  const { report } = await held();
  assert.equal(await sinceReport(git, report, { base, to: head }), null);
  put("src/a.js", "two\nthree\nfour\n");
  put("src/fresh.js", "new\n");
  const later = await commit("more");
  assert.deepEqual(await sinceReport(git, report, { base, to: later }), {
    commits: 1,
    parts: [0],
    left: false,
    fresh: ["src/fresh.js"],
  });
  // The same change on other commits, as after a rebase.
  const tree = (await git(["rev-parse", `${head}^{tree}`])).stdout.trim(),
    again = (await git(["commit-tree", tree, "-p", base, "-m", "again"])).stdout.trim();
  assert.deepEqual(await sinceReport(git, report, { base, to: again }), {
    commits: null,
    parts: [],
    left: false,
    fresh: [],
  });
});

test("a retargeted pull request with the same last commit is told from one that's up to date", async () => {
  const { report } = await held();
  assert.equal(await sinceReport(git, report, { base, to: head }), null);
  await git(["switch", "-qc", "lower", base]);
  put("src/below.js", "below\n");
  await git(["rm", "-q", "src/gone.js"]);
  const lower = await commit("below");
  await git(["switch", "-qc", "upper"]);
  put("src/above.js", "above\n");
  const upper = await commit("above");
  const on = await checked(
    git,
    readIn({
      ...{ base: lower, commit: upper, left: [] },
      parts: [{ title: "Above", says: "It's new.", risk: "low", files: ["src/above.js"] }],
    }).report,
  );
  assert.deepEqual(on.wrong, []);
  const since = await sinceReport(git, on.report, { base, to: upper });
  assert.deepEqual([since.commits, since.parts, since.fresh.sort()], [0, [], ["src/below.js", "src/gone.js"]]);
  await git(["switch", "-q", "main"]);
});

test("a later commit to a left-out file, or to a file's mode alone, is noticed", async () => {
  const { report } = await held();
  await git(["switch", "-qc", "later", head]);
  put("made/one.js", "1 again\n");
  let since = await sinceReport(git, report, { base, to: await commit("made again") });
  assert.deepEqual([since.commits, since.parts, since.fresh, since.left], [1, [], [], true]);
  await git(["update-index", "--chmod=+x", "src/a.js"]);
  await git(["commit", "-qm", "it runs"]);
  since = await sinceReport(git, report, { base, to: (await git(["rev-parse", "HEAD"])).stdout.trim() });
  assert.deepEqual(since.parts, [0]);
  await git(["switch", "-qf", "main"]);
});

test("a name with a tab in it keeps its own count", async () => {
  const says = (words) => ({ code: 0, stdout: words, stderr: "" }),
    sha = "a".repeat(40);
  const fake = async (args) =>
    says(
      args.includes("--raw")
        ? `:100644 100644 ${sha} ${sha} M\0a\0:100644 100644 ${sha} ${sha} M\0a\tb\0`
        : "1\t0\ta\0" + "6\t0\ta\tb\0",
    );
  const files = await changesIn(fake, { base, commit: head });
  assert.deepEqual([files.get("a").add, files.get("a\tb").add], [1, 6]);
});

test("a huge file is turned down before its words or folders are gone through", () => {
  const first = written().parts[0],
    began = performance.now();
  const wrong = (text) => reportIn(text).wrong.join("\n");
  assert.match(wrong(JSON.stringify(written({ what: "w\u200b ".repeat(1e6) }))), /too big/);
  assert.match(wrong(JSON.stringify(written({ what: "w\u200b ".repeat(60_000) }))), /what is .* characters long/);
  const folders = Array.from({ length: 3000 }, () => "a/");
  assert.match(wrong(JSON.stringify(written({ parts: [{ ...first, files: folders }] }))), /folders/);
  assert.match(
    wrong(JSON.stringify(written({ parts: [{ ...first, files: Array.from({ length: 5000 }, (_, i) => `f${i}`) }] }))),
    /paths/,
  );
  assert.ok(performance.now() - began < 400);
});

test("a name that would break a line is written out", () => {
  assert.equal(asLine("src/a b.js"), "src/a b.js");
  assert.equal(asLine("new\nline > say hi"), '"new\\nline > say hi"');
  assert.equal(asLine("a\u2028b\u202ec"), '"a\\u2028b\\u202ec"');
});
