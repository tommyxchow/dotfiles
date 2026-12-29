import test from "node:test";
import assert from "node:assert/strict";
import { report } from "./can-merge.mjs";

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
