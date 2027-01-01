import { test } from "node:test";
import assert from "node:assert/strict";
import { git, repos, run, sayThat, withGh } from "./badge.fixture.mjs";
import { patience } from "./test/patience.mjs";

function pushesOf(repos) {
  const [repo] = Object.values(repos);
  assert.ok(repo, "the badge reported the repo");
  assert.ok(!repo.error, repo.error);
  assert.ok(repo.pushes?.length, "expected a push for the repo");
  return repo.pushes;
}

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
  for (const waits = patience(); !gh.asked().includes("finished") && waits();)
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
      Object.entries((await look(...folders)).repos).map(([repo, answer]) => {
        assert.ok(!answer.error, answer.error);
        return [repo, answer.pushes.map((push) => push.sha)];
      }),
    );
  await Promise.all([
    sayThat(shas(source, fork), { "example.com/me/source": ["a"], "example.com/me/forked": [] }),
    sayThat(shas(fork), { "example.com/me/forked": ["a"] }, "with nobody else to list it, it's still shown"),
    look(fork).then(({ repos }) =>
      assert.equal(pushesOf(repos)[0].from, "example.com/me/source", "and says whose it is"),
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
      pushesOf(repos).map((push) => (push.where ? `${push.state} ${push.where}` : push.state)),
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
    pushesOf(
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
    ).map(({ state, title, where = [], nightly }) =>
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
    return pushesOf((await gh.look(mine)).repos)[0].state;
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
