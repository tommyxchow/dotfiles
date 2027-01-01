import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { folderState } from "./badge.mjs";
import { git, commit, repos, run, withGh } from "./badge.fixture.mjs";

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
  const files = readdirSync(gh.cache);
  assert.ok(files.some((name) => name.endsWith(".racing")));
  assert.ok(files.some((name) => name.endsWith(".held")));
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
