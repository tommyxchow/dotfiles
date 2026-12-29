import test from "node:test";
import assert from "node:assert/strict";
import { checkPull, report } from "./can-merge.mjs";

const ready = {
  headRefOid: "new",
  state: "OPEN",
  mergeable: "MERGEABLE",
  mergeStateStatus: "CLEAN",
  isDraft: false,
  body: "",
  commits: { nodes: [{ commit: { oid: "new", statusCheckRollup: { state: "SUCCESS" } } }] },
  latestOpinionatedReviews: {
    nodes: [{ state: "APPROVED", commit: { oid: "new" } }],
    pageInfo: { hasNextPage: false },
  },
  reviewDecision: "APPROVED",
  reviewThreads: { nodes: [], pageInfo: { hasNextPage: false } },
};
test("a PR URL selects its own GitHub host, while a number keeps the current repo", () => {
  const read = (input) => {
    let call;
    const result = checkPull(input, (program, args) => {
      call = { program, args };
      return { status: 0, stdout: JSON.stringify([{ data: { repository: { pullRequest: ready } } }]) };
    });
    assert.match(result, /can merge$/);
    assert.equal(call.program, "gh");
    assert.deepEqual(call.args.slice(0, 2), ["api", "graphql"]);
    return call;
  };
  for (const host of ["git.example", "github.com"]) {
    const { args } = read(`https://${host}/garden/menu/pull/17/`);
    assert.equal(args[args.indexOf("--hostname") + 1], host);
    assert.deepEqual(args.slice(-6), ["-f", "owner=garden", "-f", "repo=menu", "-F", "number=17"]);
  }
  const { args } = read("17");
  assert.ok(!args.includes("--hostname"));
  assert.deepEqual(args.slice(-6), ["-F", "owner={owner}", "-F", "repo={repo}", "-F", "number=17"]);
  for (const bad of ["https://user@git.example/garden/menu/pull/17", "https://git.example/garden/menu/issues/17", "0"])
    assert.throws(() => read(bad), /Give a PR number/);
});

test("a pasted URL cannot redirect an Enterprise environment token", (t) => {
  const previous = process.env;
  t.after(() => {
    process.env = previous;
  });
  process.env = {
    ...previous,
    GH_HOST: "git.example",
    GH_ENTERPRISE_TOKEN: "FAKE-ONE",
    GITHUB_ENTERPRISE_TOKEN: "FAKE-TWO",
  };
  for (const host of ["git.example", "other.example"]) {
    checkPull(`https://${host}/garden/menu/pull/17`, (_cmd, _args, { env }) => {
      assert.equal(env.GH_ENTERPRISE_TOKEN, host === "git.example" ? "FAKE-ONE" : undefined);
      assert.equal(env.GITHUB_ENTERPRISE_TOKEN, host === "git.example" ? "FAKE-TWO" : undefined);
      return { status: 0, stdout: JSON.stringify([{ data: { repository: { pullRequest: ready } } }]) };
    });
  }
});

test("no checks on the head needs a decision, and unknown or pending CI stays missing", () => {
  const withCI = (statusCheckRollup, oid = "new") =>
    report([{ ...ready, commits: { nodes: [{ commit: { oid, statusCheckRollup } }] } }]);
  for (const empty of [null, { state: "SUCCESS", contexts: { totalCount: 0 } }]) {
    const text = withCI(empty);
    assert.match(text, /CI: this repo reports no checks for this commit/);
    assert.match(text, /Missing: .*decide whether to merge without CI/);
    assert.doesNotMatch(text, /can merge/);
  }
  for (const text of [
    withCI(null, "old"),
    withCI(undefined),
    withCI({ state: "PENDING" }),
    withCI({ state: "FAILURE" }),
  ]) {
    assert.match(text, /Missing: green CI/);
    assert.doesNotMatch(text, /no checks/);
  }
});

test("a current approval and clean checks leave the merge to the user", () => {
  assert.match(report([ready]), /Approval:.*new[\s\S]*CI: SUCCESS[\s\S]*can merge$/);
  assert.match(
    report([
      { ...ready, body: "## Release steps\n\n- Rebuild the index\n- Refresh the cache\n\n## Tests\nOther notes" },
    ]),
    /Release steps: .*Rebuild the index.*Refresh the cache\n/,
  );
});
test("an optional review with no reviewers leaves approval to the user", () => {
  const alone = { ...ready, reviewDecision: null, latestOpinionatedReviews: { totalCount: 0, nodes: [] } };
  assert.match(report([alone]), /Approval: none required\n[\s\S]*can merge$/);
  assert.match(report([{ ...alone, reviewDecision: "REVIEW_REQUIRED" }]), /Missing: .*approval/);
  assert.match(
    report([
      { ...alone, latestOpinionatedReviews: { totalCount: 1, nodes: [{ state: "APPROVED", commit: { oid: "old" } }] } },
    ]),
    /Missing: .*approval/,
  );
});
test("old approvals, open threads and uncertain checks each stop a merge", () => {
  const stale = { ...ready.latestOpinionatedReviews, nodes: [{ state: "APPROVED", commit: { oid: "old" } }] };
  const open = { ...ready.reviewThreads, nodes: [{ isResolved: false }] };
  for (const [change, why] of [
    [{ latestOpinionatedReviews: stale }, /approval/i],
    [{ reviewThreads: open }, /thread/i],
    [{ commits: { nodes: [] } }, /CI/],
    [{ mergeable: "UNKNOWN" }, /conflicts/i],
    [{ isDraft: true }, /draft/i],
    [{ state: "CLOSED" }, /closed/i],
    [{ mergeStateStatus: "BLOCKED" }, /blocked/i],
    [{ body: "## Release steps\nRebuild the index" }, /release/i],
  ])
    assert.match(
      report([{ ...ready, ...change }])
        .split("\n")
        .at(-1),
      why,
    );
  assert.match(report([ready, { ...ready, reviewThreads: open }]), /threads: 1/);
  assert.match(report([{ ...ready, body: "```\n## Migration\n```" }]), /can merge$/);
});
