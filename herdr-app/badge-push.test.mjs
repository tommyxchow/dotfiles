import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { folderState } from "./badge.mjs";
import { root, git, repos, run, sayThat, withGh } from "./badge.fixture.mjs";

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
