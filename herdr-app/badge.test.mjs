import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { summaryIn } from "./mods/tc-side/summary.mjs";
import { folderState, formatBadge, pushesFrom, runsBadge, standingChecks } from "./badge.mjs";
import { nodeAs } from "./test/node-as.mjs";
import { under } from "./test/under.mjs";
import { tempFolder } from "./test/temp-folder.mjs";

const root = tempFolder("badge-test-");
process.on("exit", () => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
const who = ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false"];
const git = (cwd, ...args) =>
  execFileSync("git", ["-C", cwd, ...who, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const commit = (cwd, file) => {
  writeFileSync(join(cwd, file), "one\n");
  git(cwd, "add", file);
  git(cwd, "commit", "-m", `feat: ${file}`);
  return git(cwd, "rev-parse", "HEAD");
};

// A bare remote and two clones of it, `mine` and `theirs`. They're made once and
// copied for each test, since Git takes a dozen programs for it.
function repos(name) {
  const at = (part, whose = name) => join(root, `${whose}-${part}`);
  if (!existsSync(at("theirs", "made-once"))) {
    const [remote, mine, theirs] = ["remote", "mine", "theirs"].map((part) => at(part, "made-once"));
    git(root, "init", "--bare", "-b", "main", remote);
    git(root, "clone", remote, mine);
    git(mine, "checkout", "-B", "main");
    commit(mine, "first");
    git(mine, "push", "-u", "origin", "main");
    git(root, "clone", remote, theirs);
  }
  for (const part of ["remote", "mine", "theirs"]) cpSync(at(part, "made-once"), at(part), { recursive: true });
  for (const part of ["mine", "theirs"]) git(at(part), "remote", "set-url", "origin", at("remote"));
  return { mine: at("mine"), theirs: at("theirs") };
}
const madeIn = (folder) => folderState(folder).made.map(([sha]) => sha);

test("a commit counts as made in the checkout that made it, not in one that moved onto it", () => {
  const { mine, theirs } = repos("made"),
    sha = commit(theirs, "second");
  git(theirs, "push", "origin", "main");
  git(mine, "fetch");
  git(mine, "rebase", "origin/main");
  assert.ok(madeIn(theirs).includes(sha));
  assert.ok(!madeIn(mine).includes(sha));

  commit(mine, "third");
  commit(theirs, "fourth");
  git(theirs, "push", "origin", "main");
  git(mine, "pull", "--rebase");
  assert.ok(madeIn(mine).includes(git(mine, "rev-parse", "HEAD")), "a rebase makes the commit again under a new name");
  assert.equal(folderState(mine).newest, git(mine, "rev-parse", "HEAD"));
  git(theirs, "checkout", "-b", "side");
  commit(theirs, "fifth");
  git(theirs, "checkout", "main");
  git(theirs, "merge", "--no-ff", "side", "-m", "merge side");
  assert.equal(madeIn(theirs)[0], git(theirs, "rev-parse", "HEAD"), "a merge made here");
});

test("what ran before a push doesn't count toward the pushed commit's CI", () => {
  const run = (workflowName, headBranch, conclusion) => ({ workflowName, headBranch, conclusion, status: "completed" });
  const push = run("check", "main", "success");
  assert.equal(runsBadge([push, run("before push", "before-push/1-a-b", "cancelled")]), runsBadge([push]));
});

test("commits no remote has are the ones to push, and uncommitted lines count apart", () => {
  const { mine } = repos("push");
  assert.equal(folderState(mine).ahead, 0);
  commit(mine, "second");
  git(mine, "checkout", "-b", "topic");
  commit(mine, "third");
  writeFileSync(join(mine, "first"), "one\ntwo\nthree\n");
  const { ahead, sending, added, removed, lines, branch } = folderState(mine);
  assert.deepEqual(
    { ahead, sending, added, removed, lines, branch },
    { ahead: 2, sending: [2, 0], added: "+2", removed: null, lines: [2, 0], branch: "topic" },
  );
  writeFileSync(join(mine, "long"), "line\n".repeat(12345));
  assert.deepEqual(
    [folderState(mine).added, folderState(mine).lines],
    ["+12K", [12347, 0]],
    "a big one is short for its row and exact for the tooltip",
  );

  git(mine, "checkout", "-f");
  rmSync(join(mine, "long"));
  assert.equal(folderState(mine).loose, false);
  writeFileSync(join(mine, "empty"), "");
  assert.deepEqual(
    [folderState(mine).loose, folderState(mine).added],
    [true, null],
    "a new file with no lines is a change too",
  );
  mkdirSync(join(mine, "in"));
  for (const name of ["b", "c d", "e"]) writeFileSync(join(mine, "in", name), "");
  const { files, changed } = folderState(mine);
  assert.deepEqual([files, changed], [["empty", "in/b", "in/c d"], 4], "the first few");
  rmSync(join(mine, "in"), { recursive: true });
  rmSync(join(mine, "empty"));
  writeFileSync(join(mine, ".DS_Store"), "");
  assert.equal(folderState(mine).loose, false, "but not the one macOS leaves");
  writeFileSync(join(mine, "first"), "staged\n");
  git(mine, "add", "first");
  writeFileSync(join(mine, "first"), git(mine, "show", "HEAD:first") + "\n");
  assert.deepEqual(
    [folderState(mine).loose, folderState(mine).added],
    [true, null],
    "an edit only staged, undone in the folder since",
  );
  git(mine, "reset", "-q", "--hard");

  // push-watch sends a branch's work straight to main, with no branch of its own there.
  git(mine, "push", "origin", "HEAD:main");
  assert.equal(folderState(mine).ahead, 0);
});

test("commits the session landing them has taken name its branch, until another is made", (t) => {
  const { mine } = repos("joined"),
    home = join(root, "joined-home"),
    had = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  t.after(() => {
    for (const [name, value] of Object.entries(had))
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
  });
  Object.assign(process.env, { HOME: home, USERPROFILE: home });
  mkdirSync(join(home, ".local/state/hq"), { recursive: true });
  git(mine, "checkout", "-b", "topic");
  commit(mine, "second");
  git(mine, "branch", "landing");
  assert.equal(folderState(mine).joined, null);
  writeFileSync(join(home, ".local/state/hq/joined"), `${git(mine, "rev-parse", "HEAD")} landing\r\n`);
  assert.deepEqual([folderState(mine).joined, folderState(mine).ahead], ["landing", 1]);
  const copied = join(root, "copied"),
    here = (file) => fileURLToPath(new URL(file, import.meta.url));
  mkdirSync(copied);
  for (const [file, name] of [
    ["./badge.mjs", "badge.mjs"],
    ["./mods/tc-side/joined.mjs", "joined.mjs"],
    ["./mods/tc-side/let-finish.mjs", "let-finish.mjs"],
    ["./mods/tc-side/replace-file.mjs", "replace-file.mjs"],
    ["./mods/tc-side/summary.mjs", "summary.mjs"],
  ])
    copyFileSync(here(file), join(copied, name));
  assert.equal(
    JSON.parse(execFileSync("node", [join(copied, "badge.mjs"), "--pipeline", mine], { encoding: "utf8" })).folders[
      mine
    ].joined,
    "landing",
    "as a private window has it",
  );
  writeFileSync(join(mine, "loose"), "");
  assert.equal(folderState(mine).joined, null, "a file changed since is the session's own again");
  rmSync(join(mine, "loose"));
  commit(mine, "third");
  assert.equal(folderState(mine).joined, null);
});

test("a branch merged as one commit and deleted there has nothing to push, and neither has a repo with no remote", () => {
  const { mine } = repos("gone"),
    alone = join(root, "alone");
  git(mine, "checkout", "-b", "topic");
  commit(mine, "second");
  git(mine, "push", "-u", "origin", "topic");
  git(mine, "push", "origin", "--delete", "topic");
  git(mine, "fetch", "--prune");
  assert.equal(folderState(mine).ahead, 0);

  git(root, "init", "-b", "main", alone);
  assert.equal(folderState(alone), null, "no commits yet");
  commit(alone, "first");
  assert.equal(folderState(alone).ahead, 0);
  assert.equal(folderState(root), null, "not a repo");
  // A remote nothing was ever sent to has none of it.
  git(alone, "remote", "add", "origin", join(root, "nowhere"));
  assert.deepEqual([folderState(alone).ahead, folderState(alone).sending], [1, null]);
});

test("commits to push say their lines from where they start, and nothing where a merge gives them two starts", () => {
  const { mine, theirs } = repos("sending");
  writeFileSync(join(mine, "first"), "two\nthree\n");
  git(mine, "commit", "-am", "fix: first");
  assert.deepEqual(folderState(mine).sending, [2, 1]);
  commit(theirs, "theirs");
  git(theirs, "push", "origin", "main");
  git(mine, "fetch");
  assert.deepEqual(folderState(mine).sending, [2, 1], "what others pushed since isn't taken for lines removed");
  git(mine, "merge", "origin/main", "-m", "merge");
  assert.deepEqual([folderState(mine).ahead, folderState(mine).sending], [2, null]);
});

test("two clones of one repo are one repo, however each was cloned", () => {
  const { mine, theirs } = repos("clones"),
    at = (url, folder = mine) => {
      git(folder, "remote", "set-url", "origin", url);
      return folderState(folder).repo;
    };
  assert.equal(folderState(mine).repo, folderState(theirs).repo);
  const name = "example.com/someone/app";
  for (const url of [
    "https://example.com/Someone/app.git",
    "git@example.com:someone/app.git",
    "ssh://git@example.com/someone/app",
    "ssh://git@example.com:22/someone/app.git",
    "https://token@example.com/someone/app/",
  ])
    assert.equal(at(url), name, url);
  assert.equal(at("git@example.com:1234/app.git"), "example.com/1234/app");
});

test("a check cancelled for a newer run of itself doesn't count, and a failed one always does", () => {
  const check = (name, conclusion, minute) => ({
    workflowName: "ci",
    name,
    conclusion,
    startedAt: `2026-12-19T10:0${minute}:00Z`,
  });
  const left = (...checks) => standingChecks(checks).map((one) => one.conclusion ?? one.state);
  assert.deepEqual(
    left(check("test", "SUCCESS", 5), check("test", "CANCELLED", 0), check("lint", "SUCCESS", 0), {
      context: "deploy",
      state: "PENDING",
    }),
    ["SUCCESS", "SUCCESS", "PENDING"],
  );
  assert.deepEqual(left(check("test", "SUCCESS", 0), check("test", "CANCELLED", 5)), ["SUCCESS", "CANCELLED"]);
  assert.deepEqual(left(check("test", "CANCELLED", 0), check("lint", "SUCCESS", 5)), ["CANCELLED", "SUCCESS"]);
  // The same workflow run for the push and for the pull request.
  assert.deepEqual(left(check("test", "FAILURE", 0), check("test", "SUCCESS", 2)), ["FAILURE", "SUCCESS"]);
});

const run = (headSha, status, conclusion, minute = 0, more = {}) => ({
  headSha,
  headBranch: "main",
  status,
  conclusion,
  displayTitle: `feat: ${headSha}`,
  createdAt: `2026-12-19T10:0${minute}:00Z`,
  updatedAt: `2026-12-19T10:1${minute}:00Z`,
  url: `https://example.com/${headSha}/${conclusion || status}`,
  ...more,
});

test("a pull request waits on a re-review once each reviewer who wants changes is asked again, and not before", () => {
  const review = (login, state, minute) => ({ author: { login }, state, submittedAt: `2026-12-19T10:0${minute}:00Z` }),
    asked = (...logins) => logins.map((login) => ({ login }));
  const says = (reviews, reviewRequests, more) =>
    formatBadge({
      number: 12,
      state: "OPEN",
      reviewDecision: "CHANGES_REQUESTED",
      reviews,
      reviewRequests,
      ...more,
    }).split(" ")[1];
  const wants = review("ann", "CHANGES_REQUESTED", 1);
  assert.equal(says([wants], asked("ann")), "rereview");
  assert.equal(says([wants], []), "changes", "nobody asked yet");
  const pushed = { headRefOid: "new", commits: [{ oid: "new", committedDate: "2026-12-19T10:02:00Z" }] };
  assert.equal(says([wants], [], pushed), "rereview");
  assert.equal(says([review("ann", "CHANGES_REQUESTED", 3)], [], pushed), "changes");
  assert.equal(says([wants], [], { ...pushed, headRefOid: "another" }), "changes");
  assert.equal(
    says([wants], [], { ...pushed, statusCheckRollup: [{ conclusion: "FAILURE", status: "COMPLETED" }] }),
    "changes",
  );
  assert.equal(says([wants], asked("bob")), "changes", "only someone else is asked");
  assert.equal(
    says([wants, review("ann", "COMMENTED", 2)], asked("bob")),
    "changes",
    "a comment since doesn't take it back",
  );
  assert.equal(says([wants, review("ann", "COMMENTED", 2)], asked("ann")), "rereview");
  assert.equal(says([wants, review("bob", "CHANGES_REQUESTED", 2)], asked("ann")), "changes", "one of two");
  assert.equal(says([wants, review("bob", "CHANGES_REQUESTED", 2)], asked("ann", "bob")), "rereview");
  assert.equal(
    says([review("bob", "APPROVED", 3), wants, review("bob", "CHANGES_REQUESTED", 2)], asked("ann")),
    "rereview",
    "one who approved since, in any order",
  );
  assert.equal(says([], asked("ann")), "changes", "with no review to go by");
  assert.equal(says([wants], [{ slug: "team" }]), "changes", "a team that was asked is nobody by name");
  assert.equal(says([wants], asked("ann"), { isDraft: true }), "draft");
  assert.equal(says([wants], asked("ann"), { reviewDecision: "APPROVED" }), "approved");
});

test("a push is as bad as its worst run, and opens that one", () => {
  const states = (...runs) => pushesFrom(runs).map(({ sha, state, url }) => [sha, state, url.split("/").at(-1)]);
  assert.deepEqual(
    states(
      run("b", "in_progress", "", 2),
      run("b", "completed", "success", 2),
      run("a", "completed", "success", 1),
      run("a", "completed", "failure", 1),
      run("a", "queued", "", 1),
    ),
    [
      ["b", "running", "in_progress"],
      ["a", "failed", "failure"],
    ],
  );
  assert.deepEqual(states(run("a", "completed", "cancelled"), run("a", "completed", "success")), [
    ["a", "stopped", "cancelled"],
  ]);
  assert.deepEqual(states(run("a", "completed", "skipped"), run("a", "completed", "success")), [
    ["a", "passed", "skipped"],
  ]);
  assert.equal(
    pushesFrom([run("a", "completed", "success"), run("a", "completed", "success", 0, { headBranch: "topic" })]).length,
    2,
    "the same commit on two branches is two pushes",
  );
});

test("a description is told by its first real paragraph, wherever its headings, lists and tickets are", () => {
  const says = (...parts) => summaryIn(parts.join("\n\n"));
  assert.equal(
    says(
      "## Jira ticket(s)",
      "- [ABC-1](https://a.test)",
      "Closes ABC-1.",
      "## Description",
      "The **nav** waits\nfor `session`.",
      "More.",
    ),
    "The nav waits for session.",
  );
  assert.equal(
    says(
      "Not this one.",
      "### Summary of it",
      "<!-- say what -->",
      "| a | b |\n| --- | --- |",
      "- a list",
      "This one:\n- with **a** list.\n- and more",
    ),
    "This one: with a list; and more.",
  );
  assert.equal(
    says("## Description", "It adds:", "1. a list\n2. after a gap", "More."),
    "It adds: a list; after a gap.",
  );
  assert.equal(
    says("It adds:", "- one", "  more of one", "- two\nwrapped", "* three."),
    "It adds: one more of one; two wrapped; three.",
    "with a gap between its items",
  );
  assert.equal(says("Run this:", "```\ncode\n```", "The nav waits."), "The nav waits.", "a lead-in with no list");
  assert.deepEqual(
    [
      says("The nav waits. To try it:", "```\ncode\n```", "Then sign in."),
      says("The nav waits. Before and after:", "| a |\n| --- |"),
    ],
    ["The nav waits.", "The nav waits."],
    "nor one that ends a paragraph",
  );
  assert.equal(
    says("It covers a few, e.g. this one:", "```\ncode\n```", "The nav waits."),
    "The nav waits.",
    "e.g. ends no sentence",
  );
  assert.equal(says("It does:", "## Test plan", "- ran it"), "", "another heading's list isn't its own");
  assert.equal(says("The first.", "## Test plan", "Ran it."), "The first.", "with no such heading");
  assert.equal(
    says("Before it.", "## Description", "- only a list", "## Test plan", "Ran it."),
    "Before it.",
    "nor a paragraph under it",
  );
  assert.equal(
    says("Closes #12, ABC-1 and https://a.test/1", "Ticket: ABC-2", "```\ncode here\n```", "Fixes the nav for good."),
    "Fixes the nav for good.",
  );
  assert.deepEqual(
    [
      says("Closes ABC-1\nThe nav waits."),
      says("The nav waits.\nFixes [ABC-1](https://a.test), #2"),
      says("The nav waits\nCloses #12"),
    ],
    ["The nav waits.", "The nav waits.", "The nav waits"],
    "a ticket's line in the paragraph",
  );
  assert.equal(
    says("The nav waits now, which\nfixes #12.\nIt's faster."),
    "The nav waits now, which fixes #12. It's faster.",
    "but not the end of a sentence",
  );
  // Many tickets on a line don't hold it up.
  under(1000, () => says(`Fixes ${Array.from({ length: 40 }, (_, i) => `#${1234 + i}`).join("/")} for ABC-12345 good`));
  for (const one of ["app-2#12", "a-1/b#2", "https://a.test/r-1#2"])
    under(1000, () => says(`Closes ${`${one} `.repeat(60)}and more words`), one);
  assert.equal(says("The nav waits.\r\n\r\nMore."), "The nav waits.");
  assert.deepEqual([says(""), says("- a", "## Description"), summaryIn(null), summaryIn(undefined)], ["", "", "", ""]);
  const long = says("word ".repeat(300));
  assert.ok(long.length <= 601 && long.endsWith("word…"));
});

// What badge.mjs prints. Four of them run at once, and a fifth waits for one to end, since with too many at a time a gh could be too
// late with its answer.
const running = [];
async function printed(args, env) {
  while (running.length === 4) await Promise.race(running);
  const one = promisify(execFile)(process.execPath, [fileURLToPath(new URL("./badge.mjs", import.meta.url)), ...args], {
    encoding: "utf8",
    env,
    timeout: 120_000,
  }).finally(() => running.splice(running.indexOf(ended), 1));
  const ended = one.catch(() => {});
  running.push(ended);
  return JSON.parse((await one).stdout);
}
// The same check for an answer that's on its way.
const sayThat = async (told, is, why) => assert.deepEqual(await told, is, why);

// A `gh` that is node under another name, so it starts on Windows too, where only a real program
// does. It notes what it was asked and gives the answer kept for it, and one that `waits` only once `letGo` was called.
function withGh(name, answers, waits = false) {
  const bin = join(root, `${name}-bin`),
    log = join(bin, "log"),
    go = join(bin, "go"),
    told = join(bin, "told"),
    fake = join(bin, "fake.cjs");
  mkdirSync(bin);
  nodeAs(join(bin, "gh"));
  writeFileSync(log, "");
  writeFileSync(told, "");
  writeFileSync(
    fake,
    `if (process.env.TEST_NOW) Date.now = () => Number(process.env.TEST_NOW);
    // Windows can refuse to replace the last answer while another window is reading it.
    if (${Boolean(answers.heldOnce)} && process.argv[1]?.endsWith("badge.mjs")) {
      const fs = require("node:fs"), rename = fs.renameSync;
      fs.renameSync = (from, to) => {
        if (to.endsWith(".json") && fs.existsSync(to) && !fs.existsSync(to + ".held")) {
          fs.writeFileSync(to + ".held", "");
          throw Object.assign(Error("reader still open"), { code: "EPERM" });
        }
        return rename(from, to);
      };
      require("node:module").syncBuiltinESMExports();
    }
    if (/(^|[\\\\/])gh(\\.exe)?$/.test(process.argv0)) {
    const args = process.execArgv.concat(process.argv.slice(1)).map((a, i) => (i ? a : require("path").basename(a)));
    require("fs").appendFileSync(${JSON.stringify(log)}, args.join(" ") + "\\n");
    require("fs").appendFileSync(${JSON.stringify(told)}, (process.env.GH_REPO ?? "") + "\\n");
    if (${waits}) {
      // Its log goes with the whole folder, and then nobody is left to let it go. A test that was stopped leaves both.
      while (!require("fs").existsSync(${JSON.stringify(go)}) && require("fs").existsSync(${JSON.stringify(log)}) && performance.now() < 300_000)
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      require("fs").appendFileSync(${JSON.stringify(log)}, "finished\\n");
    }
    const answers = ${JSON.stringify(answers)};
    if (process.env.TEST_NOW >= answers.starts) answers["run list"] = JSON.stringify(answers.later);
    if (answers.takeOver && args.includes("--event") && args.includes("push")) {
      const fs = require("fs"), path = require("path");
      const dir = path.join(require("os").homedir(), ".cache", "tc", "pipeline");
      const lock = path.join(dir, fs.readdirSync(dir).find(file => file.endsWith(".lock")));
      fs.renameSync(lock, lock + ".old");
      fs.mkdirSync(lock);
      fs.mkdirSync(path.join(lock, "new-owner"));
    }
    if (args.includes("schedule")) process.stdout.write(JSON.stringify(JSON.parse(answers.nights ?? "[]").slice(0, Number(args[args.indexOf("--limit") + 1]))));
    else if(args.includes("workflow_dispatch")) process.stdout.write(answers.manual ?? "[]");
    else process.stdout.write(answers[args.slice(0, 2).join(" ")] ?? "");
    process.exit(0);
  }`,
  );
  const env = {
    ...process.env,
    HOME: bin,
    USERPROFILE: bin,
    PATH: `${bin}${delimiter}${process.env.PATH}`,
    NODE_OPTIONS: `--require=${JSON.stringify(fake.replaceAll("\\", "/"))}`,
  };
  delete env.Path;
  delete env.GH_REPO;
  delete env.GH_HOST;
  return {
    look: (...folders) => printed(["--pipeline", ...folders], env),
    cache: join(bin, ".cache", "tc", "pipeline"),
    at: (now, ...args) => printed(["--pipeline", ...args], { ...env, TEST_NOW: String(now) }),
    says: (folder) => printed([folder], env),
    badge: async (folder) => (await printed([folder], env)).pr,
    letGo: () => writeFileSync(go, ""),
    asked: () => readFileSync(log, "utf8").trim().split("\n"),
    // The repo each was told to go by, or "" where it finds that out by itself.
    toldRepos: () => [...new Set(readFileSync(told, "utf8").split("\n").slice(0, -1))],
  };
}

test("two windows share ten minutes of GitHub answers, but a turn or push brings a fresh one", async () => {
  const { mine } = repos("windows"),
    gh = withGh("windows", { "config get": "sam", "run list": "[]", "pr list": "[]", heldOnce: true }),
    calls = () => gh.asked().filter((line) => !line.startsWith("config ")).length,
    start = Date.now();
  for (let minute = 0; minute < 10; minute++) {
    const look = () => gh.at(start + minute * 60_000, mine);
    const [a, b] = await Promise.all([look(), look()]);
    assert.deepEqual(Object.values(a.repos), [{ pushes: [], prs: [], merged: [] }]);
    assert.deepEqual(a, b);
  }
  assert.ok(readdirSync(gh.cache).some((name) => name.endsWith(".held")));
  assert.equal(calls(), 8);
  const end = start + 590_000,
    after = `--after=${JSON.stringify({ [mine]: end })}`;
  await Promise.all([gh.at(end, after, mine), gh.at(end, after, mine)]);
  assert.equal(calls(), 12);
  const sha = commit(mine, "next");
  git(mine, "update-ref", "refs/remotes/origin/main", sha);
  assert.equal((await gh.at(end + 1, mine)).folders[mine].ahead, 0);
  assert.equal(calls(), 16);
});

test("a push not listed yet is checked a minute later, and again while CI is running", async () => {
  const { mine } = repos("late-ci"),
    now = Date.now(),
    sha = commit(mine, "later"),
    gh = withGh("late-ci", {
      "config get": "sam",
      "pr list": "[]",
      "run list": "[]",
      starts: now + 61_000,
      later: [run(sha, "in_progress", null)],
    }),
    pushes = async (ms) => Object.values((await gh.at(now + ms, mine)).repos)[0].pushes,
    reads = () => gh.asked().filter((line) => line.includes("--event push")).length;
  await pushes(0);
  git(mine, "update-ref", "refs/remotes/origin/main", sha);
  assert.deepEqual(await pushes(1000), []);
  await pushes(60_999);
  assert.equal(reads(), 2);
  assert.equal((await pushes(61_000))[0]?.sha, sha);
  await pushes(121_000);
  assert.equal(reads(), 4);
});

test("a running PR check is shared for only a minute even without a push run", async () => {
  const { mine } = repos("pr-ci"),
    now = Date.now(),
    gh = withGh("pr-ci", {
      "config get": "sam",
      "run list": "[]",
      "pr list": JSON.stringify([{ number: 1, statusCheckRollup: [{ status: "IN_PROGRESS" }] }]),
    });
  for (const ms of [0, 59_999, 60_000]) await gh.at(now + ms, mine);
  assert.equal(gh.asked().filter((line) => line.includes("--state open")).length, 2);
});

test("a helper waking after lock takeover returns its answer without touching the new owner's cache or lock", async () => {
  const { mine } = repos("takeover"),
    gh = withGh("takeover", { "config get": "sam", "run list": "[]", "pr list": "[]", takeOver: true }),
    [repo] = Object.values((await gh.look(mine)).repos);
  assert.deepEqual(repo, { pushes: [], prs: [], merged: [] });
  const files = readdirSync(gh.cache);
  const lock = files.find((name) => name.endsWith(".lock"));
  assert.deepEqual(readdirSync(join(gh.cache, lock)), ["new-owner"]);
  assert.equal(
    files.some((name) => name.endsWith(".json")),
    false,
  );
});

test("only heads awaiting changes cost a lookup, batched without commit histories or authors", async () => {
  const { mine } = repos("heads"),
    prs = ["APPROVED", "CHANGES_REQUESTED", "CHANGES_REQUESTED"].map((reviewDecision, i) => ({
      number: i + 1,
      url: `https://github.com/example/cart/pull/${i + 1}`,
      headRefOid: "new",
      reviewDecision,
      reviews: [{ state: reviewDecision, author: { login: "sam" }, submittedAt: "2026-12-19T10:00:00Z" }],
    })),
    head = (oid) => ({ commits: { nodes: [{ commit: { oid, committedDate: "2026-12-19T11:00:00Z" } }] } }),
    gh = withGh("heads", {
      "config get": "alex",
      "run list": "[]",
      "pr list": JSON.stringify(prs),
      "api graphql": JSON.stringify({ data: { p0: head("new"), p1: head("other") } }),
    }),
    [repo] = Object.values((await gh.look(mine)).repos);
  assert.deepEqual(
    repo.prs.map((pr) => pr.review),
    ["approved", "rereview", "changes"],
  );
  const calls = gh.asked().filter((line) => line.startsWith("api graphql"));
  assert.equal(calls.length, 1);
  assert.doesNotMatch(
    gh.asked().find((line) => line.startsWith("pr list") && line.includes("--state open")),
    /\bcommits\b/,
  );
  assert.doesNotMatch(calls[0], /authors|pull\/1/);
  assert.match(calls[0], /commits\(last: 1\).*pull\/2.*pull\/3/);
});

test("GitHub is asked for my pushes and my open and merged pull requests only, once for a repo in two folders", async () => {
  const { mine, theirs } = repos("asks"),
    sha = git(mine, "rev-parse", "HEAD");
  const { look, asked } = withGh("asks", {
    "config get": "someone",
    "run list": JSON.stringify([
      run(sha, "completed", "failure"),
      run("gone", "completed", "failure", 1, { headBranch: "deleted" }),
    ]),
    "pr list": JSON.stringify([
      {
        number: 7,
        title: "Seven",
        body: "## Summary\n\nIt adds up.\n\n- a list",
        state: "OPEN",
        isDraft: false,
        reviewDecision: "APPROVED",
        headRefName: "topic",
        url: "https://example.com/7",
        updatedAt: "2026-12-19T10:00:00Z",
        mergedAt: "2026-12-19T11:00:00Z",
        statusCheckRollup: [
          {
            name: "test",
            status: "COMPLETED",
            conclusion: "CANCELLED",
            detailsUrl: "https://github.com/me/app/actions/runs/5/job/9",
          },
        ],
      },
    ]),
  });
  const out = await look(mine, theirs),
    [repo, ...others] = Object.values(out.repos);

  assert.equal(others.length, 0);
  assert.deepEqual(
    repo.pushes.map((push) => [push.branch, push.state]),
    [["main", "failed"]],
    "a failed push on a branch deleted since is over",
  );
  assert.deepEqual(
    repo.prs.map((pr) => [pr.number, pr.review, pr.ci, pr.run]),
    [[7, "approved", "stopped", "https://github.com/me/app/actions/runs/5"]],
  );
  assert.deepEqual(repo.merged, [
    {
      title: "Seven",
      about: "It adds up.",
      branch: "topic",
      url: "https://example.com/7",
      at: Date.parse("2026-12-19T11:00:00Z"),
    },
  ]);
  assert.deepEqual(
    out.folders[mine].made.map(([one]) => one),
    [sha],
  );
  const runs = asked().filter((line) => /^run list.*--event push/.test(line)),
    prs = asked().filter((line) => line.startsWith("pr list"));
  assert.equal(runs.length, 1);
  assert.deepEqual(prs.map((line) => /--author @me --state \w+/.exec(line)?.[0]).sort(), [
    "--author @me --state merged",
    "--author @me --state open",
  ]);
  assert.match(runs[0], /--user someone --event push/);
});

test("gh is told its repo where only one is possible, and finds it by itself where there's a choice", async () => {
  const { mine } = repos("told"),
    answers = { "config get": "someone", "pr list": "[]", "run list": "[]" };
  const told = async (name, url) => {
    git(mine, "remote", "set-url", "origin", url);
    const gh = withGh(name, answers);
    const { repos: found } = await gh.look(mine);
    assert.deepEqual(Object.values(found), [{ pushes: [], prs: [], merged: [] }], name);
    return gh.toldRepos();
  };
  assert.deepEqual(await told("told-https", "https://github.com/me/app.git"), ["github.com/me/app"]);
  assert.deepEqual(await told("told-ssh", "git@github.com:me/app.git"), ["github.com/me/app"]);
  assert.deepEqual(await told("told-alias", "git@work:me/app.git"), [""], "an SSH alias hides the server");
  git(mine, "config", "remote.origin.gh-resolved", "base");
  assert.deepEqual(await told("told-picked", "https://github.com/me/app"), [""], "gh was told which one before");
  git(mine, "config", "--unset", "remote.origin.gh-resolved");
  git(mine, "remote", "add", "upstream", "https://github.com/them/app");
  assert.deepEqual(await told("told-fork", "https://github.com/me/app"), [""], "a fork's checkout has two");
});

test("an address that git rewrites is the one it goes to", () => {
  const { mine } = repos("rewritten");
  git(mine, "remote", "set-url", "origin", "gh:me/app");
  git(mine, "config", "url.https://github.com/.insteadOf", "gh:");
  assert.equal(folderState(mine).repo, "github.com/me/app");
});

test("an empty address clears the ones before it, and a remote with none doesn't count", () => {
  const { mine } = repos("cleared");
  git(mine, "remote", "set-url", "origin", "https://github.com/me/one");
  git(mine, "config", "--add", "remote.origin.url", "");
  git(mine, "config", "--add", "remote.origin.url", "https://github.com/me/two");
  assert.equal(folderState(mine).repo, "github.com/me/two");
  git(mine, "remote", "remove", "origin");
  git(mine, "config", "remote.origin.url", "");
  assert.equal(folderState(mine).ahead, 0);
  git(mine, "config", "--unset", "remote.origin.url");
  git(mine, "config", "remote.origin.fetch", "+refs/pull/*:refs/pull/*");
  assert.equal(folderState(mine).ahead, 0, "a remote that's only a fetch rule is nowhere to push to");
});

// Started before the other tests, since it takes the ten seconds badge.mjs gives a gh, and awaited in its own.
const slow = (() => {
  const { mine } = repos("slow"),
    gh = withGh("slow", { "pr list": "[]" }, true);
  git(mine, "checkout", "-b", "topic");
  return { gh, said: gh.says(mine) };
})();
slow.said.catch(() => {}); // Its test says so.
test("a gh that takes too long is left to finish, since it may be renewing the sign-in, and nothing waits on it", async () => {
  const { gh } = slow;
  try {
    const said = await slow.said;
    assert.match(said.error, /^gh pr list failed: no answer in 10 seconds/);
    assert.equal(said.branch, "topic", "what git knows is still told");
    assert.ok(!gh.asked().includes("finished"), "the answer came before gh was done");
  } finally {
    gh.letGo();
  }
  for (const end = Date.now() + 60_000; !gh.asked().includes("finished") && Date.now() < end;)
    await new Promise((done) => setTimeout(done, 20));
  assert.ok(gh.asked().includes("finished"));
});

test("a push GitHub lists for a fork's checkout as well is only its own repo's, while that one is asked about too", async () => {
  const source = repos("source").mine,
    fork = repos("forked").mine,
    [ours, theirs] = ["source", "forked"].map((name) => `https://example.com/me/${name}`);
  git(source, "remote", "set-url", "origin", ours);
  git(fork, "remote", "set-url", "origin", theirs);
  const { look } = withGh("both", {
    "config get": "someone",
    "pr list": "[]",
    "run list": JSON.stringify([run("a", "completed", "success", 0, { url: `${ours}/actions/runs/1` })]),
  });
  const shas = async (...folders) =>
    Object.fromEntries(
      Object.entries((await look(...folders)).repos).map(([repo, { pushes }]) => [
        repo,
        pushes.map((push) => push.sha),
      ]),
    );
  await Promise.all([
    sayThat(shas(source, fork), { "example.com/me/source": ["a"], "example.com/me/forked": [] }),
    sayThat(shas(fork), { "example.com/me/forked": ["a"] }, "with nobody else to list it, it's still shown"),
    look(fork).then(({ repos }) =>
      assert.equal(Object.values(repos)[0].pushes[0].from, "example.com/me/source", "and says whose it is"),
    ),
  ]);
  // An SSH alias hides the server's name, and its own pushes are still its own.
  git(source, "remote", "set-url", "origin", "git@work:me/source.git");
  git(fork, "remote", "set-url", "origin", "git@work:me/forked.git");
  assert.deepEqual(await shas(source, fork), { "work/me/source": ["a"], "work/me/forked": [] });
});

test("a push whose only trouble is a job GitHub found no machine for isn't failed, and one that failed says on what", async () => {
  const { mine } = repos("machine"),
    sha = git(mine, "rev-parse", "HEAD");
  const lost = { name: "test (macos-latest)", conclusion: "CANCELLED", steps: { totalCount: 0 } };
  const plain = (conclusion, name = "lint") => ({ name, conclusion, steps: { totalCount: 1 } });
  const failed = (url) => run(sha, "completed", "failure", 0, { url, workflowName: "check" }),
    one = failed("https://example.com/me/app/actions/runs/1"),
    other = { ...failed("https://example.com/me/app/actions/runs/2"), headSha: "b" };
  const answer = (...jobs) =>
    JSON.stringify({
      data: Object.fromEntries(
        jobs.map((nodes, i) => [
          `r${i}`,
          nodes && {
            checkSuite: { checkRuns: { totalCount: nodes.length, nodes }, all: { totalCount: nodes.length } },
          },
        ]),
      ),
    });
  const said = async (name, runs, graphql) => {
    const gh = withGh(`machine-${name}`, {
      "config get": "someone",
      "run list": JSON.stringify(runs),
      "pr list": "[]",
      "api graphql": graphql,
    });
    const { repos } = await gh.look(mine),
      badge = await gh.badge(mine);
    return [
      Object.values(repos)[0].pushes.map((push) => (push.where ? `${push.state} ${push.where}` : push.state)),
      badge,
      gh.asked().filter((line) => line.startsWith("api graphql")),
    ];
  };
  // Of each answer: what its pushes came to, that and the badge, or what GitHub was asked about them.
  const states = async (...given) => (await said(...given))[0],
    both = async (...given) => (await said(...given)).slice(0, 2),
    asked = async (...given) => (await said(...given))[2];
  await Promise.all([
    said("lost", [one], answer([lost])).then(([states, badge, asked]) => {
      assert.deepEqual([states, badge], [["unrun Mac"], "CI –"]);
      assert.match(asked[0], /--hostname example\.com .*actions\/runs\/1/);
    }),
    sayThat(
      states("each", [other, one], answer([plain("FAILURE")], [lost])),
      ["failed", "unrun Mac"],
      "each run has its own answer",
    ),
    sayThat(both("both", [one], answer([lost, plain("FAILURE")])), [["failed"], "CI ✗"]),
    sayThat(
      states("named", [one], answer([lost, plain("FAILURE", "test (windows-latest)")])),
      ["failed Windows"],
      "and not the one with no machine",
    ),
    sayThat(
      states(
        "fail-fast",
        [one],
        answer([plain("CANCELLED", "test (macos-latest)"), plain("FAILURE", "test (windows-latest)")]),
      ),
      ["failed Windows"],
      "one cancelled because another failed didn't",
    ),
    sayThat(
      both("called-off", [{ ...one, conclusion: "cancelled" }], answer([lost, plain("CANCELLED", "no-mac")])),
      [["unrun Mac"], "CI –"],
      "one that called itself off before GitHub gave up",
    ),
    sayThat(
      states("time-limit", [one], answer([lost, plain("CANCELLED", "test (windows-latest)")])),
      ["failed"],
      "a job stopped at its time limit isn't excused by one with no machine",
    ),
    sayThat(states("by-hand", [one], answer([plain("CANCELLED")])), ["failed"]),
    sayThat(states("quoted", [one], answer([{ ...lost, conclusion: "FAILURE" }])), ["failed Mac"]),
    sayThat(states("no-jobs", [one], answer([])), ["failed"], "a workflow that couldn't start has no job to excuse it"),
    sayThat(
      states(
        "layout-replaced",
        [
          run("b", "completed", "success", 1, { workflowDatabaseId: 9 }),
          { ...one, workflowDatabaseId: 9, conclusion: "cancelled" },
        ],
        answer([]),
      ),
      ["passed", "unrun"],
    ),
    sayThat(
      states(
        "layout-failed",
        [
          run("b", "completed", "success", 1, { workflowDatabaseId: 9 }),
          { ...one, workflowDatabaseId: 9, conclusion: "cancelled" },
        ],
        answer([plain("FAILURE")]),
      ),
      ["passed", "failed"],
    ),
    sayThat(
      both("replaced", [{ ...one, workflowName: "mac", conclusion: "cancelled" }], answer([])),
      [["unrun"], "CI –"],
      "a newer push replaced the waiting Mac run before it had jobs",
    ),
    sayThat(
      states("many", [one], answer([lost]).replace('"totalCount":1', '"totalCount":21')),
      ["failed"],
      "one with more bad jobs than it read may hide a real failure",
    ),
    sayThat(states("unknown", [one], answer(null)), ["failed"]),
    sayThat(states("silent", [one], ""), ["failed"], "with no answer the run's own word stands"),
    sayThat(
      states("folder", [failed("/kept/in/a/folder/actions/runs/1")], ""),
      ["failed"],
      "nor does an address with no server stop the look",
    ),
    sayThat(asked("fine", [{ ...one, conclusion: "success" }], ""), [], "asked only about a failed run"),
  ]);
});

test("a nightly run that failed counts against the push it tested, and one that passed or found no machine says nothing", async () => {
  const { mine } = repos("nights"),
    sha = git(mine, "rev-parse", "HEAD"),
    passed = run(sha, "completed", "success"),
    jobs = (conclusion, steps) =>
      JSON.stringify({
        data: {
          r0: {
            checkSuite: {
              checkRuns: { totalCount: 1, nodes: [{ name: "test (macos)", conclusion, steps: { totalCount: steps } }] },
            },
          },
        },
      });
  const said = async (name, conclusion, graphql, ...since) =>
    Object.values(
      (
        await withGh(`nights-${name}`, {
          "config get": "someone",
          "run list": JSON.stringify([passed, ...since]),
          "pr list": "[]",
          "api graphql": graphql,
          nights: JSON.stringify([
            run(sha, "completed", conclusion, 5, {
              displayTitle: "mac",
              workflowName: "mac",
              url: "https://example.com/me/app/actions/runs/9",
            }),
          ]),
        }).look(mine)
      ).repos,
    )[0].pushes.map(({ state, title, where = [], nightly }) =>
      [state, title, ...where, ...(nightly ? ["nightly"] : [])].join(" "),
    );
  const last = async (...given) => (await said(...given)).at(-1);
  await Promise.all([
    sayThat(said("failed", "failure", jobs("FAILURE", 4)), [`failed feat: ${sha} Mac nightly`]),
    sayThat(
      last("other", "failure", jobs("FAILURE", 4), run("b", "completed", "success", 7, { workflowName: "check" })),
      `failed feat: ${sha} Mac nightly`,
      "another workflow that passed since says nothing of it",
    ),
    sayThat(
      last("fixed", "failure", jobs("FAILURE", 4), run("b", "completed", "success", 7, { workflowName: "mac" })),
      `passed feat: ${sha}`,
    ),
    ...[
      ["none", "failure"],
      ["called-off", "cancelled"],
      ["passed", "success"],
    ].map(([name, conclusion]) => sayThat(said(name, conclusion, jobs("CANCELLED", 0)), [`passed feat: ${sha}`], name)),
  ]);
});

test("a manual pass clears a scheduled failure, a capacity cancellation doesn't, and a stopped test fails", async () => {
  const { mine } = repos("dispatch"),
    sha = git(mine, "rev-parse", "HEAD");
  const night = (conclusion, minute) =>
    run(sha, "completed", conclusion, minute, {
      workflowName: "mac",
      url: `https://example.com/me/app/actions/runs/${minute}`,
    });
  const job = (conclusion, count) => ({ name: "test (macos)", conclusion, steps: { totalCount: count } });
  const state = async (name, nights, manual, jobs = []) => {
    const gh = withGh(name, {
      "config get": "someone",
      "run list": JSON.stringify([run(sha, "completed", "success", 0, { workflowName: "check" })]),
      "pr list": "[]",
      nights: JSON.stringify(nights),
      manual: JSON.stringify(manual),
      "api graphql": JSON.stringify({
        data: { r0: { checkSuite: { conclusion: "CANCELLED", checkRuns: { totalCount: jobs.length, nodes: jobs } } } },
      }),
    });
    return Object.values((await gh.look(mine)).repos)[0].pushes[0].state;
  };
  const failed = night("failure", 1),
    cancelled = night("cancelled", 2),
    lost = job("CANCELLED", 0);
  await Promise.all([
    sayThat(state("dispatch-green", [failed], [night("success", 3)]), "passed"),
    sayThat(state("dispatch-lost", [cancelled, failed], [], [lost]), "failed"),
    sayThat(state("dispatch-mixed", [cancelled], [], [lost, job("FAILURE", 2)]), "failed"),
    sayThat(state("dispatch-timeout", [cancelled], [], [job("CANCELLED", 4)]), "failed"),
    sayThat(state("dispatch-start", [night("startup_failure", 2)], []), "failed"),
  ]);
});
test("each nightly workflow counts by its own last run, and a push of another one doesn't clear it", async () => {
  const { mine } = repos("two-nights"),
    sha = git(mine, "rev-parse", "HEAD"),
    night = (workflowName, conclusion, at) => run(sha, "completed", conclusion, at, { workflowName });
  const said = async (name, ...nights) =>
    Object.values(
      (
        await withGh(`two-nights-${name}`, {
          "config get": "someone",
          "run list": JSON.stringify([run(sha, "completed", "success", 9, { workflowName: "mac" })]),
          "pr list": "[]",
          nights: JSON.stringify(nights),
        }).look(mine)
      ).repos,
    )[0].pushes.map((push) => push.state);
  await Promise.all([
    sayThat(said("window", night("mac", "success", 7), night("mac window", "failure", 6)), ["failed"]),
    sayThat(said("fixed", night("mac window", "success", 7), night("mac window", "failure", 6)), ["passed"]),
  ]);
});

test("a failed push stays while its branch or tag is there, asked of the repo its run was in", async () => {
  const { mine } = repos("tags"),
    up = join(root, "tags-upstream");
  git(mine, "tag", "v1");
  git(mine, "push", "origin", "v1");
  git(root, "init", "--bare", "-b", "main", up);
  const failed = (sha, headBranch, at) =>
    run(sha, "completed", "failure", 0, { headBranch, url: `${at}/actions/runs/1` });
  const left = async (name, ...runs) =>
    Object.values(
      (await withGh(name, { "config get": "someone", "run list": JSON.stringify(runs), "pr list": "[]" }).look(mine))
        .repos,
    )[0].pushes.map((push) => push.branch);
  assert.deepEqual(
    await left("tag", failed("a", "v1", "https://example.com/app"), failed("b", "v2", "https://example.com/app")),
    ["v1"],
    "the one remote is the one to ask",
  );

  git(mine, "push", up, "main:theirs-only");
  git(mine, "remote", "add", "upstream", up);
  await Promise.all([
    sayThat(left("fork", failed("a", "theirs-only", up), failed("b", "v1", up)), ["theirs-only"]),
    sayThat(
      left("elsewhere", failed("a", "gone", "https://example.com/app")),
      ["gone"],
      "a repo that is neither can't say",
    ),
  ]);

  // A repo can be called actions, like the part of a run's address after it.
  const named = `${root}/tags/actions`.replaceAll("\\", "/");
  git(root, "clone", "--bare", up, named);
  git(mine, "remote", "add", "named", named);
  assert.deepEqual(await left("named", failed("a", "theirs-only", named), failed("b", "v1", named)), ["theirs-only"]);
  for (const name of ["upstream", "named"]) git(mine, "remote", "remove", name);

  // Git also lists a remote that is only a setting, with no address: here, or in the global config.
  const one = [failed("a", "v1", "https://example.com/app"), failed("b", "v2", "https://example.com/app")],
    rule = ["remote.nowhere.fetch", "+refs/pull/*/head:refs/pull/*"];
  git(mine, "config", ...rule);
  assert.match(git(mine, "remote"), /nowhere/);
  assert.deepEqual(await left("nowhere", ...one), ["v1"]);
  git(mine, "config", "--unset", rule[0]);
  const before = process.env.GIT_CONFIG_GLOBAL,
    config = join(root, "tags-gitconfig");
  git(mine, "config", "--file", config, ...rule);
  process.env.GIT_CONFIG_GLOBAL = config;
  try {
    assert.match(git(mine, "remote"), /nowhere/);
    assert.deepEqual(await left("global", ...one), ["v1"]);
  } finally {
    if (before === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = before;
  }
});

test("a pull request whose only trouble is a check GitHub found no machine for isn't cancelled, on its row or its badge", async () => {
  const { mine } = repos("pr-machine");
  git(mine, "checkout", "-b", "topic");
  const check = (name, conclusion, id) => ({
    name,
    workflowName: name,
    status: "COMPLETED",
    conclusion,
    startedAt: "2026-12-19T10:00:00Z",
    detailsUrl: `https://example.com/me/app/actions/runs/${id}/job/5`,
  });
  const said = async (id, steps, ...more) => {
    const mac = more[0]?.of
      ? { ...check("test (macos-latest)", "CANCELLED", 1), detailsUrl: more.shift().of }
      : check("test (macos-latest)", "CANCELLED", 1);
    const list = JSON.stringify([
      {
        number: 7,
        title: "Seven",
        state: "OPEN",
        isDraft: false,
        reviewDecision: "APPROVED",
        headRefName: "topic",
        headRefOid: "a1b2",
        url: "https://example.com/7",
        updatedAt: "2026-12-19T10:00:00Z",
        statusCheckRollup: [mac, ...more],
      },
    ]);
    const nodes = [{ name: "test (macos-latest)", conclusion: "CANCELLED", steps: { totalCount: steps } }];
    const gh = withGh(`pr-machine-${id}`, {
      "config get": "someone",
      "run list": "[]",
      "pr list": list,
      "api graphql": JSON.stringify({ data: { r0: { checkSuite: { checkRuns: { totalCount: 1, nodes } } } } }),
    });
    const [pr] = Object.values((await gh.look(mine)).repos)[0].prs;
    assert.equal(pr.sha, "a1b2", "which a failure is told apart by");
    return [
      pr.ci,
      pr.where ?? null,
      await gh.badge(mine),
      gh.asked().filter((line) => line.startsWith("api graphql")).length,
    ];
  };
  await Promise.all([
    sayThat(said("lost", 0), ["unrun", ["Mac"], "#7 approved –", 2]),
    sayThat(
      said("elsewhere", 0, { of: "https://evil.example/me/app/actions/runs/1/job/5" }),
      ["stopped", null, "#7 approved ⊘", 0],
      "a check that links to another server has nothing asked there",
    ),
    sayThat(said("by-hand", 4), ["stopped", null, "#7 approved ⊘", 2]),
    sayThat(
      said("failed", 0, check("lint", "FAILURE", 2)),
      ["failed", null, "#7 approved ✗", 0],
      "a real failure is said, and nothing is asked",
    ),
  ]);
});

test("a repo is asked about later from the folder that stays, not from a worktree that goes with its work", () => {
  const { mine } = repos("root"),
    at = (folder) => realpathSync.native(folderState(folder).root),
    tree = join(root, "root-tree"),
    bare = join(root, "root-bare");
  git(mine, "worktree", "add", "-b", "topic", tree);
  assert.equal(at(tree), realpathSync.native(mine));
  git(root, "clone", "--bare", mine, bare);
  git(bare, "worktree", "add", join(root, "bare-main"), "main");
  git(bare, "worktree", "add", "-b", "other", join(root, "bare-other"));
  assert.equal(at(join(root, "bare-other")), realpathSync.native(join(root, "bare-main")));
  // A bare one kept as .git beside its worktrees, and a checkout whose git folder is elsewhere.
  const beside = join(root, "beside");
  mkdirSync(beside);
  git(root, "clone", "--bare", mine, join(beside, ".git"));
  git(beside, "worktree", "add", join(beside, "main"), "main");
  git(beside, "worktree", "add", "-b", "third", join(beside, "third"));
  assert.equal(at(join(beside, "third")), realpathSync.native(join(beside, "main")));
  const apart = join(root, "apart");
  mkdirSync(join(root, "kept"));
  git(root, "clone", "--separate-git-dir", join(root, "kept", ".git"), mine, apart);
  assert.equal(at(apart), realpathSync.native(apart));
});
