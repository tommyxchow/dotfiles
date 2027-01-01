import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { findAll, host, loadMod, theme } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
const { blameArgs, byLine, historyArgs, isNew, parseBlame, parseHistory, shortened, titleOf, whyOf } =
  await import("../../shared/blame.js");
const { whoAsked } = await import("./who-asked.mjs");

const root = tempFolder("blame-"),
  git = (...args) =>
    execFileSync("git", ["-c", "user.name=Sam Lee", "-c", "user.email=s@example.com", ...args], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
const write = (name, text) => writeFileSync(join(root, name), text);
const commit = (subject) => (git("add", "."), git("commit", "-qm", subject), git("rev-parse", "HEAD").trim());
const blame = (name, line) => parseBlame(git(...blameArgs(name, line)));

test("a line is whose it was, through a rename and a new indent, and one in no commit says so", () => {
  git("init", "-q", "-b", "main");
  const rest = "rest();\n".repeat(9);
  write("a b.js", `one();\ntwo();\n${rest}`);
  const first = commit("feat(cart): two at once (#12)\n\nBecause of this.");
  renameSync(join(root, "a b.js"), join(root, "c.js"));
  write("c.js", `one();\n  two();\nthree();\n${rest}`);
  const second = commit("three");
  write("c.js", `one();\n  two();\nthree();\nfour();\n${rest}`);
  assert.deepEqual(
    [blame("c.js", 2), blame("c.js", 3)].map(({ sha, author, path, line }) => [sha, author, path, line]),
    [
      [first, "Sam Lee", "a b.js", 2],
      [second, "Sam Lee", "c.js", 3],
    ],
  );
  assert.deepEqual(blame("c.js", 4), { loose: true });
  write("new.js", "x();\n");
  assert.throws(
    () => git(...blameArgs("new.js", 1)),
    (e) => isNew(e.stderr),
  );
  assert.deepEqual(
    parseHistory(git(...historyArgs("c.js"))).map(({ sha, path, author }) => [sha, path, author]),
    [
      [second, "c.js", "Sam Lee"],
      [first, "a b.js", "Sam Lee"],
    ],
  );
});

test("a commit is told without its kind and its number, by its session or else its author", () => {
  const now = new Date(2026, 11, 25, 12).getTime(),
    said = {
      author: "Sam Lee",
      at: new Date(2026, 11, 24, 23, 52).getTime(),
      subject: "fix(nav)!: it holds still (#12)",
    };
  assert.equal(titleOf(said.subject), "It holds still");
  assert.equal(byLine(said, "nav-flicker", now), "Nav flicker, yesterday 11:52pm, in #12", "as its icon's name has it");
  assert.equal(byLine({ ...said, subject: "start" }, null, now), "Sam Lee, yesterday 11:52pm");
  assert.equal(whyOf("fix: x\n\nIt jumped as\nit loaded:\n- one\n- two\n\nChecked: tests"), "It jumped as it loaded:");
  assert.equal(whyOf("fix: x\n\nCo-Authored-By: Sam <s@example.com>"), "");
  assert.equal(shortened(`${"word ".repeat(30)}end. ${"more ".repeat(30)}`), `${"word ".repeat(30)}end.`);
  assert.match(shortened("word ".repeat(80)), /word…$/);
});

test("the activity log says which session made a commit and what it had been asked by then", () => {
  const home = tempFolder("asked-"),
    log = join(home, ".local/state/activity"),
    at = new Date(2026, 11, 20, 12).getTime(),
    sha = "a".repeat(40),
    when = (hours) => new Date(at + hours * 3_600_000).toISOString();
  mkdirSync(log, { recursive: true });
  mkdirSync(join(home, "docs/nav"), { recursive: true });
  writeFileSync(join(home, "docs/nav/plan.md"), "# Nav\n\n**Why you have this:** you wanted it calm.\n");
  const day = (name, ...lines) =>
    writeFileSync(join(log, `${name}.jsonl`), lines.map((line) => JSON.stringify(line)).join("\n"));
  day(
    "2026-12-20",
    { id: "ask-1", ask: "next", asked: when(-5), title: "The nav jumps", at: when(-5) },
    { id: "ask-1", by: "nav", at: when(-4) },
    { id: "ask-2", ask: "next", asked: when(3), by: "nav", title: "Later", at: when(3) },
    { id: "ask-3", ask: "dropped", asked: when(-1), by: "nav", title: "Dropped", at: when(-1) },
  );
  day(
    "2026-12-21",
    {
      ...{ id: "push-a", push: "passed", sha: "b".repeat(40), by: "nav", session: "s1", at: when(20) },
      commits: [
        { sha: "b".repeat(40), title: "x" },
        { sha, title: "fix: y" },
        { sha: "c".repeat(40), session: "s2" },
      ],
    },
    { id: "c1", closed: true, session: "s2", by: "side", at: when(21) },
  );
  const doc = `${home.replaceAll("\\", "/")}/docs/nav/plan.md`;
  assert.deepEqual(whoAsked({ sha, at, title: "fix: y" }, home), { by: "nav", ask: "The nav jumps", doc, why: null });
  assert.equal(whoAsked({ sha: "c".repeat(40), at, title: "" }, home).by, "side", "one it pushed for another");
  assert.deepEqual(whoAsked({ sha: "d".repeat(40), at, title: "" }, home), {});
  assert.deepEqual(whoAsked({ sha, at, title: "" }, join(home, "none")), {});
  day("2026-12-20");
  assert.equal(whoAsked({ sha, at, title: "" }, home).why, "you wanted it calm.");
  day("2026-12-20", {
    id: "m",
    kind: "shipped",
    merged: "https://github.com/x/y/pull/7",
    title: "Calm nav",
    by: "nav",
    at: when(1),
  });
  assert.equal(whoAsked({ sha: "e".repeat(40), at, title: "calm nav (#7)" }, home).by, "nav");
  const merged = {
      kind: "shipped",
      merged: "https://git.example.com/x/y/pull/8",
      title: "Small menu",
      by: "menu",
      at: when(1),
    },
    asked = { ask: "next", asked: when(-1), by: "menu", title: "A menu", links: [`${doc}#menu`], at: when(-1) };
  day("2026-12-20", { id: "ask-4", ...asked }, { id: "m2", ...merged });
  assert.equal(whoAsked({ sha: "f".repeat(40), at, title: "small menu (#8)" }, home).doc, doc, "its part of a doc");
});

test("who a line is by has their icon, by a name in plain words", async () => {
  const { namedLines, whoAre } = await loadMod("../shared/session-line.js"),
    program = { name: "Claude Code", agent: true, icon: "icons/claude.svg" };
  host.reset({ terminals: [{ address: "t1", name: "nav-flicker", state: "live", program, labels: {} }] });
  const said = byLine({ author: "Sam Lee", at: Date.now(), subject: "fix(nav): it holds" }, "nav-flicker"),
    el = namedLines(theme(), said, whoAre(["nav-flicker"]));
  assert.match(JSON.stringify(findAll({ children: [el].flat() }, (n) => n.arg).map((n) => n.arg)), /claude/);
});
