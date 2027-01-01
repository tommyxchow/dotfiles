import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
test("a link to an unsigned-in host never gets a PR lookup", () => {
  for (const status of [1, null]) {
    const calls = [];
    const lookup = () =>
      checkPull("https://unknown.example/garden/menu/pull/17", (_program, args) => {
        calls.push(args);
        return { status, stderr: "FAKE-PRIVATE" };
      });
    assert.throws(lookup, /Check your GitHub sign-in for unknown\.example\./);
    assert.deepEqual(calls, [["auth", "status", "--hostname", "unknown.example"]]);
  }
});

test("a PR URL selects its own GitHub host, while a number keeps the current repo", () => {
  const read = (input) => {
    let call;
    const auth = [];
    const result = checkPull(input, (program, args) => {
      if (args[0] === "auth") {
        auth.push(args);
        return { status: 0 };
      }
      call = { program, args };
      return {
        status: 0,
        stdout: JSON.stringify([
          { data: { repository: { url: "https://current.example/garden/menu", pullRequest: ready } } },
        ]),
      };
    });
    assert.match(result, /can merge$/);
    assert.equal(call.program, "gh");
    assert.deepEqual(call.args.slice(0, 2), ["api", "graphql"]);
    return { ...call, auth, result };
  };
  for (const host of ["git.example", "github.com"]) {
    const { args, auth, result } = read(`https://${host}/garden/menu/pull/17/`);
    assert.deepEqual(auth, host === "github.com" ? [] : [["auth", "status", "--hostname", host]]);
    assert.equal(result.split("\n")[0], `Host: ${host}`);
    assert.equal(args[args.indexOf("--hostname") + 1], host);
    assert.deepEqual(args.slice(-6), ["-f", "owner=garden", "-f", "repo=menu", "-F", "number=17"]);
  }
  const { args, result } = read("17");
  assert.equal(result.split("\n")[0], "Host: current.example");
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
    GH_TOKEN: "FAKE-GITHUB",
    GITHUB_TOKEN: "FAKE-GITHUB-TWO",
    GH_ENTERPRISE_TOKEN: "FAKE-ONE",
    GITHUB_ENTERPRISE_TOKEN: "FAKE-TWO",
  };
  for (const host of ["git.example", "other.example"]) {
    checkPull(`https://${host}/garden/menu/pull/17`, (_cmd, _args, { env }) => {
      if (host === "other.example") {
        assert.equal(env.GH_TOKEN, undefined);
        assert.equal(env.GITHUB_TOKEN, undefined);
      }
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

test("a merge is bound to the full checked head even when a replacement shares its prefix", () => {
  const oid = "a".repeat(40);
  const result = report([
    {
      ...ready,
      headRefOid: oid,
      commits: { nodes: [{ commit: { oid, statusCheckRollup: { state: "SUCCESS" } } }] },
      latestOpinionatedReviews: { ...ready.latestOpinionatedReviews, nodes: [{ state: "APPROVED", commit: { oid } }] },
    },
  ]);
  const checked = /^Head: ([a-f0-9]{40})$/m.exec(result)?.[1];
  assert.equal(checked, oid);
  assert.match(result, /can merge$/);
  const instructions = readFileSync(new URL("../hq/references/finishing.md", import.meta.url), "utf8");
  const command = /`gh pr merge <pr url>([^`]*)`/.exec(instructions)?.[1];
  const args = command.replace("<approved SHA>", checked).trim().split(/\s+/);
  const accepts = (current) =>
    !args.includes("--match-head-commit") || args[args.indexOf("--match-head-commit") + 1] === current;
  assert.ok(accepts(oid));
  assert.ok(!accepts(`${oid.slice(0, 39)}b`));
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
