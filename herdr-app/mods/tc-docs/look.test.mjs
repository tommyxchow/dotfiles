// look.mjs with CI answers as GitHub words them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runLook } from "./look.mjs";

test("a run's jobs and a pull request's checks read the same, and no answer is told apart", async () => {
  const NONE = "0001-01-01T00:00:00Z",
    at = "2026-12-20T10:00:00Z",
    job = (name, status, conclusion, startedAt = at, completedAt = NONE) => ({
      name,
      status,
      conclusion,
      startedAt,
      completedAt,
    });
  const run = await runLook("https://github.com/o/r/actions/runs/7", async () =>
    JSON.stringify({
      headBranch: "main",
      jobs: [
        job("a", "completed", "success", at, "2026-12-20T10:05:00Z"),
        {
          ...job("b", "completed", "failure"),
          steps: [
            { name: "Set up", status: "completed", conclusion: "success" },
            { name: "Unit tests", status: "completed", conclusion: "failure" },
          ],
        },
        job("c", "in_progress", ""),
        job("d", "queued", "", NONE),
        job("e", "completed", "cancelled"),
      ],
    }),
  );
  assert.equal(run.name, "CI on main");
  assert.deepEqual(
    run.jobs.map(({ state }) => state),
    ["passed", "failed", "running", "waiting", "stopped"],
  );
  assert.equal(run.jobs[0].to - run.jobs[0].from, 5 * 60_000);
  assert.deepEqual(
    run.jobs.map(({ step }) => step),
    [null, "Unit tests", null, null, null],
  );
  assert.equal(run.jobs[2].to, null);

  const pull = await runLook("https://github.com/o/r/pull/12", async () =>
    JSON.stringify([
      { name: "a", bucket: "pass", state: "SUCCESS" },
      { name: "b", bucket: "pending", state: "IN_PROGRESS" },
      { name: "c", bucket: "pending", state: "QUEUED" },
      { name: "d", bucket: "skipping", state: "SKIPPED" },
    ]),
  );
  assert.deepEqual(
    [pull.name, ...pull.jobs.map(({ state }) => state)],
    ["CI on #12", "passed", "running", "waiting", "skipped"],
  );
  assert.equal(await runLook("https://github.com/o/r/pull/12", async () => ""), undefined, "no answer isn't no run");
  assert.equal(await runLook("https://github.com/o/r", async () => ""), null);
});
