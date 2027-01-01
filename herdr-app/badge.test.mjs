import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { summaryIn } from "./mods/tc-side/summary.mjs";
import { folderState, formatBadge, pushesFrom, runsBadge, standingChecks } from "./badge.mjs";
import { under } from "./test/under.mjs";
import { root, git, commit, repos, madeIn, run } from "./badge.fixture.mjs";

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
  mkdirSync(join(copied, "shared"), { recursive: true });
  for (const [file, name] of [
    ["./badge.mjs", "badge.mjs"],
    ["./shared/pull-address.js", "shared/pull-address.js"],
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
  git(mine, "branch", "-f", "landing", "HEAD~");
  assert.equal(folderState(mine).joined, null, "the destination branch was reset");
  git(mine, "branch", "-f", "landing", "HEAD");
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
