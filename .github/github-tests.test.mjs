// Tests for github-tests.mjs, with real Git and a stand-in for GitHub. Run: node --test .github/github-tests.test.mjs
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { syncBuiltinESMExports } from "node:module";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, readFileSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { githubTests, secondsOf } from "./github-tests.mjs";

const root = tempFolder("github-tests-").replaceAll("\\", "/"); // As an address has them.
writeFileSync(
  join(root, "gitconfig"),
  "[user]\n\tname = test\n\temail = test@example.com\n[core]\n\tautocrlf = input\n",
);
writeFileSync(join(root, "denylist"), "Quuxcorp\n");
Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: join(root, "gitconfig"),
  LEAK_CHECK_DENYLIST: join(root, "denylist"),
});
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
const commit = (cwd, name, text = name) => {
  writeFileSync(join(cwd, name), text);
  git(cwd, "add", name);
  git(cwd, "commit", "-qm", `add ${name}`);
  return git(cwd, "rev-parse", "HEAD");
};

const log = (said) =>
  [
    "##[group]Run actions/checkout@1",
    "##[endgroup]",
    '##[group]Run .github/run-tests.sh "$WHAT" "$PART" && echo passed=1',
    "env:",
    "##[endgroup]",
    ...said,
    "Post job cleanup.",
    "##[endgroup]",
  ]
    .map((line) => `2026-12-25T05:29:36.2409741Z ${line}\n`)
    .join("");
const passed = { said: ["1 shell suites and 20 Node test files cover what changed, and all passed."] },
  red = {
    red: true,
    said: [
      "##[group]a.test.sh failed in 1s",
      "FAIL  it broke",
      "##[endgroup]",
      "##[error]a.test.sh failed: FAIL  it broke",
      "Quuxcorp adjacent",
      "2 shell suites and 0 Node test files cover what changed, and some failed, see above.",
    ],
  };

// A public repo with one commit and a clone of it with one more, made once and copied for each test, since it takes ten gits.
const first = join(root, "first").replaceAll("\\", "/");
{
  const mine = join(first, "mine");
  mkdirSync(join(first, "bare"), { recursive: true });
  git(join(first, "bare"), "init", "-q", "--bare", "-b", "main");
  git(first, "clone", "-q", `${first}/bare`, mine);
  git(mine, "checkout", "-qb", "main");
  mkdirSync(join(mine, "bin"));
  copyFileSync(fileURLToPath(new URL("../bin/leak-check.mjs", import.meta.url)), join(mine, "bin/leak-check.mjs"));
  git(mine, "add", ".");
  git(mine, "commit", "-qm", "base");
  git(mine, "push", "-q", "origin", "main");
}
const sha = commit(join(first, "mine"), "change");

let made = 0;
// A clone of the public repo with one commit to test, and the GitHub it's from. `parts` is how each part of a run ends.
async function setUp(
  t,
  {
    parts = [passed, passed],
    during = () => {},
    at = "github.com/tommyxchow/dotfiles.git",
    answer = 40_000,
    computer = 400,
  } = {},
) {
  const home = `${root}/${++made}`,
    bare = `${home}/${at}`,
    mine = join(home, "mine"),
    seen = { runs: [], cancelled: 0, down: false, queued: [], paid: 0, free: 0, spent: null, past: [] };
  cpSync(join(first, "bare"), bare, { recursive: true });
  cpSync(join(first, "mine"), mine, { recursive: true });
  git(mine, "remote", "set-url", "origin", bare);
  const server = createServer(async (request, response) => {
    const at = decodeURIComponent(request.url).replace("/repos/tommyxchow/dotfiles/", ""),
      reply = (status, body = "") =>
        response.writeHead(status).end(typeof body === "string" ? body : JSON.stringify(body));
    let text = "";
    for await (const some of request) text += some;
    if (seen.down) return request.socket.destroy();
    if (seen.spent) {
      response.setHeader("x-ratelimit-remaining", "0").setHeader("x-ratelimit-reset", String(seen.spent / 1000));
      return reply(403, { message: "API rate limit exceeded" });
    }
    if (at.endsWith("/dispatches")) {
      const { ref, inputs } = JSON.parse(text);
      seen.runs.push({ ref, ...inputs, sha: git(bare, "rev-parse", ref) });
      await during({ mine, bare, seen });
      return reply(200, { workflow_run_id: seen.runs.length, html_url: "https://github.com/run" });
    }
    if (at.startsWith("actions/runs?status=queued")) return reply(200, { workflow_runs: seen.queued });
    if (/^actions\/workflows\/(before-push|mac-window)\.yml\/runs\?/.test(at)) {
      const runs = seen.past.filter(
        (run) =>
          at.includes(`/${run.workflow ?? "before-push"}.yml/`) &&
          run.head_branch === new URL(request.url, "http://localhost").searchParams.get("branch"),
      );
      return reply(200, { workflow_runs: runs, total_count: runs.length });
    }
    if (at.endsWith("/cancel")) return reply(202, { cancelled: ++seen.cancelled });
    if (at.includes("/jobs?")) {
      const other = seen.queued.find((run) => at.startsWith(`actions/runs/${run.id}/`));
      if (other) return reply(200, { jobs: other.jobs });
      const tag = `W/"${parts.map((part) => part.status)}"`;
      response.setHeader("etag", tag);
      if (request.headers["if-none-match"] === tag) return reply(304, void seen.free++);
      seen.paid++;
      return reply(200, {
        jobs: parts.map((part, i) => ({
          id: i,
          name: part.name ?? `part ${i + 1}/${part.of ?? parts.length}`,
          status: part.status ?? "completed",
          conclusion: part.conclusion ?? "success",
          steps: [{ name: "every test passed", conclusion: part.red || part.conclusion ? "skipped" : "success" }],
        })),
      });
    }
    if (at.endsWith("/logs") && seen.spentAtLogs) {
      response.setHeader("x-ratelimit-remaining", "0").setHeader("x-ratelimit-reset", "1798180920");
      return reply(403);
    }
    if (at.endsWith("/logs")) return reply(200, log(parts[Number(at.split("/")[2])].said));
    if (at.startsWith("git/matching-refs/"))
      return reply(
        200,
        // In one look, since another run can delete its branch between two.
        git(bare, "for-each-ref", "--format=%(refname) %(objectname)", "refs/heads/before-push")
          .split("\n")
          .filter(Boolean)
          .map((line) => line.split(" "))
          .map(([ref, sha]) => ({ ref, object: { sha } })),
      );
    if (request.method === "DELETE") {
      git(bare, "update-ref", "-d", at.replace(/^git\//, ""));
      return reply(204);
    }
    return reply(404);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  const go = async (what = "changed") => {
    const lines = [];
    const code = await githubTests(what, {
      cwd: mine,
      api: `http://127.0.0.1:${server.address().port}`,
      token: async () => "fake",
      say: (line) => lines.push(line),
      limits: { poll: 20, computer, answer, all: 60_000 },
    });
    return { code, out: lines.join("\n") };
  };
  return { mine, bare, sha, seen, go, left: () => git(bare, "for-each-ref", "--format=%(refname:short)") };
}

test("the commit is tested on a branch of its own, which is gone after and never looked pushed", async (t) => {
  let known;
  const { mine, sha, seen, go, left } = await setUp(t, {
    during: ({ mine }) => {
      git(mine, "fetch", "-q", "origin"); // As another session of the same clone does.
      known = git(mine, "for-each-ref", "--format=%(refname)", "refs/remotes/origin/before-push");
    },
  });
  utimesSync(join(mine, "change"), 1, 1); // Git then notes the new time in its index, unless it's told not to.
  const index = readFileSync(join(mine, ".git/index"));
  const { code, out } = await go();
  assert.equal(code, 0, out);
  assert.match(out, new RegExp(`2 shell suites and 40 Node test files cover .* all passed on ${sha.slice(0, 7)}`));
  assert.doesNotMatch(out, /changed since/);
  assert.deepEqual(
    seen.runs.map((one) => [one.sha, one.what]),
    [[sha, "changed"]],
  );
  assert.equal(left(), "main");
  assert.equal(known, "");
  assert.equal((await go("node")).code, 0);
  assert.equal(seen.runs[1].what, "node");
  assert.equal(git(mine, "config", "--get-all", "remote.origin.fetch").split("\n").length, 2, "set once");
  assert.deepEqual(readFileSync(join(mine, ".git/index")), index, "another session's commit never meets its lock");
});

test("started through a linked folder it still says it has no answer", async (t) => {
  const { mine } = await setUp(t, { at: "git.example.com/tommyxchow/dotfiles.git" }),
    linked = join(mine, "..", "linked");
  symlinkSync(fileURLToPath(new URL(".", import.meta.url)), linked, "junction");
  assert.equal(spawnSync(process.execPath, [join(linked, "github-tests.mjs"), "changed"], { cwd: mine }).status, 75);
});

test("every part counts from one commit, and no tag goes along", async (t) => {
  const { mine, bare, sha, go, seen } = await setUp(t, {
    // The first of two commits lands on main while the parts start.
    during: ({ mine }) => git(mine, "push", "-q", "--no-follow-tags", "origin", "HEAD~1:main"),
  });
  const base = git(mine, "rev-parse", "HEAD~1");
  commit(mine, "second");
  git(mine, "config", "push.followTags", "true");
  git(mine, "tag", "-a", "mine", "-m", "a note of my own");
  assert.equal((await go()).code, 0);
  assert.notEqual(seen.runs[0].sha, sha);
  assert.equal(seen.runs[0].base, base);
  assert.equal(seen.runs[0].hooks, undefined);
  assert.equal(seen.runs[0].touched, undefined, "no Windows computer for a push that changes no test");
  assert.equal(git(bare, "tag"), "");
});

test("a hook anywhere in the push needs the Windows result even after Linux passes", async (t) => {
  const parts = [passed, passed];
  const { mine, go, seen } = await setUp(t, { parts });
  mkdirSync(join(mine, ".claude/hooks"), { recursive: true });
  commit(mine, ".claude/hooks/guard.sh");
  commit(mine, "notes");
  const { code, out } = await go();
  assert.equal(seen.runs[0].hooks, true);
  assert.equal(code, 75, out);
  assert.match(out, /node --test.*\.github\/run-tests\.sh hooks on Windows/);
  parts.unshift({ ...red, name: "part hooks" });
  parts[1] = parts[2] = { ...passed, of: 2 };
  const failed = await go();
  assert.equal(failed.code, 1, failed.out);
  assert.match(failed.out, /FAIL  it broke/);
  parts[0] = { ...passed, name: "part hooks" };
  assert.equal((await go()).code, 0);
});

test("a test file the push changes also runs on Windows, and its failure fails it", async (t) => {
  const touched = {
    name: "part touched",
    said: ["0 shell suites and 1 Node test files this push changes ran, and all passed."],
  };
  const parts = [
    { ...passed, of: 2 },
    { ...passed, of: 2 },
    { ...touched, red: true, said: red.said },
  ];
  const { mine, go, seen } = await setUp(t, { parts });
  commit(mine, "a.test.mjs");
  const failed = await go();
  assert.equal(seen.runs[0].touched, true);
  assert.equal(seen.runs[0].hooks, undefined);
  assert.equal(failed.code, 1, failed.out);
  assert.match(failed.out, /FAIL  it broke/);
  parts[2] = touched;
  const fine = await go();
  assert.equal(fine.code, 0, fine.out);
  assert.match(fine.out, /2 shell suites and 40 Node test files cover/, "what Windows ran again isn't counted twice");
  git(mine, "push", "-q", "origin", "HEAD:main");
  mkdirSync(join(mine, "app/test"), { recursive: true });
  commit(mine, "app/test/hands.mjs");
  assert.equal((await go()).code, 0);
  assert.equal(seen.runs.at(-1).touched, true, "and so does a helper of tests");
});

test("a changed command alone starts Windows when a suite calls its PowerShell link", async (t) => {
  const { mine, go, seen } = await setUp(t, {
    parts: [
      { ...passed, of: 2 },
      { ...passed, of: 2 },
      {
        name: "part touched",
        said: ["1 shell suites and 0 Node test files this push changes ran, and all passed."],
      },
    ],
  });
  commit(mine, "install.test.sh", String.raw`: "$dir\\example.ps1" "$dir\\wait-for.ps1"`);
  for (const command of ["example.mjs", "wait-for", "wait-for.ps1", "node-command.ps1"]) {
    git(mine, "push", "-q", "origin", "HEAD:main");
    commit(mine, `bin/${command}`);
    const result = await go();
    assert.equal(seen.runs.at(-1).touched, true, command);
    assert.equal(result.code, 0, result.out);
  }
});

test("a failing test fails it, with what its part said and no other", async (t) => {
  const { go, left, seen } = await setUp(t, { parts: [passed, red] });
  const { code, out } = await go();
  assert.equal(code, 1);
  assert.match(out, /^::group::a\.test\.sh failed in 1s\nFAIL {2}it broke\n::endgroup::\n::error::a\.test\.sh failed/m);
  assert.doesNotMatch(out, /and all passed/);
  assert.doesNotMatch(out, /Quuxcorp|adjacent/);
  assert.match(out, /3 shell suites and 20 Node test files cover what changed, and some failed/);
  assert.deepEqual([left(), seen.cancelled], ["main", 0]);
});

test("when more files changed than fit in the time, every Node test and then every shell suite runs instead", async (t) => {
  const late = {
      red: true,
      said: [
        "##[error]a.test.mjs didn't finish: the run was out of time, 1s after it started",
        "##[error]b.test.mjs didn't start: the run was out of time",
        "a.test.mjs died with exit code ~, signal 'SIGKILL'. The last it wrote:",
        "2 shell suites and 9 Node test files cover what changed, and some failed, see above.",
      ],
    },
    parts = [passed, late];
  const { go, seen } = await setUp(t, {
    parts,
    during: ({ seen }) => {
      if (seen.runs.at(-1).what === "node") parts[1] = passed;
    },
  });
  const fine = await go();
  assert.equal(fine.code, 0, fine.out);
  assert.deepEqual(
    seen.runs.map(({ what }) => what),
    ["changed", "node", "shell"],
  );
  assert.match(
    fine.out,
    /more than fits in a run of what changed, so every Node test runs now, and then every shell suite/,
  );
  assert.doesNotMatch(fine.out, /out of time|SIGKILL|some failed/);

  // A failure of its own beside it is one, and so is one in the runs after it.
  parts[1] = { red: true, said: [...late.said, ...red.said] };
  const broken = await go();
  assert.deepEqual([broken.code, seen.runs.length], [1, 4], broken.out);
  parts[1] = late;
  const { go: again, seen: then } = await setUp(t, {
    parts: [passed, late],
    during: ({ seen }) => {
      if (seen.runs.at(-1).what === "node") late.said = red.said;
    },
  });
  assert.equal((await again()).code, 1);
  assert.deepEqual(
    then.runs.map(({ what }) => what),
    ["changed", "node"],
  );
});

test("nothing is sent with edits that aren't committed, or from another repo", async (t) => {
  const { mine, go, seen } = await setUp(t);
  writeFileSync(join(mine, "new"), "");
  const { code, out } = await go();
  assert.equal(code, 75);
  assert.match(out, /^.*aren't committed.*Commit them, then run this again\..*$/);
  const other = await setUp(t, { at: "git.example.com/tommyxchow/dotfiles.git" });
  const fork = await other.go("node");
  assert.equal(fork.code, 75);
  assert.match(fork.out, /^.*origin.*\.github\/linux-tests\.sh here node.*$/);
  assert.deepEqual([seen.runs, other.seen.runs], [[], []]);
});

test("a private word in any commit stops it, also one a later commit takes out", async (t) => {
  const { mine, bare, go, left } = await setUp(t);
  const leaked = commit(mine, "notes", "for Quuxcorp");
  git(mine, "update-ref", "refs/remotes/origin/old-work", leaked);
  commit(mine, "notes", "for nobody");
  const { code, out } = await go();
  assert.equal(code, 1);
  assert.match(out, /notes:1  denylisted name[^]*nothing was sent and no test ran/);
  assert.doesNotMatch(out, /Quuxcorp/);
  assert.equal(left(), "main");
  assert.throws(() => execFileSync("git", ["cat-file", "-e", leaked], { cwd: bare, stdio: "ignore" }));
});

test("the hosted check lists media before sending the commit", async (t) => {
  const { mine, go } = await setUp(t);
  commit(mine, "screen shot.webp");
  const { code, out } = await go();
  assert.equal(code, 0);
  assert.match(out, /screen shot\.webp[^]*is being tested/);
});

test("the hosted check shows the line of an advisory without its value", async (t) => {
  const { mine, go } = await setUp(t);
  commit(mine, "notes", "row-120");
  const { code, out } = await go();
  assert.equal(code, 0);
  assert.match(out, /notes:1  lowercase ticket/);
  assert.doesNotMatch(out, /row-120/);
});

for (const [what, options, says] of [
  [
    "no computer is free",
    { parts: [{ status: "queued", conclusion: null }], computer: 40 },
    /no computer free in 0\.04s/,
  ],
  [
    "one part gets no computer",
    { parts: [passed, { status: "queued", conclusion: null }], computer: 40 },
    /no computer free in 0\.08s/,
  ],
  ["a part isn't listed", { parts: [{ ...passed, of: 2 }], computer: 40 }, /no computer free/],
  ["GitHub doesn't finish a part", { parts: [passed, { conclusion: "cancelled" }] }, /didn't finish part 2\/2/],
  [
    "the connection goes",
    { during: ({ seen }) => setTimeout(() => (seen.down = true), 5), answer: 1000 },
    /stopped answering|didn't start/,
  ],
])
  test(`when ${what}, the runner stops and says what to do meanwhile`, async (t) => {
    if (what === "the connection goes") options.parts = [passed, { status: "in_progress", conclusion: null }];
    const { go, left, seen } = await setUp(t, options);
    const { code, out } = await go();
    assert.equal(code, 75);
    assert.match(out, says);
    assert.match(out, /run the test files you touched with node --test, and try this again in a few minutes/i);
    assert.doesNotMatch(
      out,
      /linux-tests\.sh here/,
      "it fills the computer, so a busy GitHub never sends anyone there",
    );
    if (!seen.down) assert.equal(left(), "main");
    if (/no computer/.test(out)) assert.equal(seen.cancelled, 1);
  });

test("with other runs in line for a computer nothing is sent, but one just made or a Mac's is no line", async (t) => {
  const { go, seen } = await setUp(t),
    run = (name, seconds, jobs = []) => ({
      id: 100 + seconds,
      name,
      jobs,
      created_at: new Date(Date.now() - seconds * 1000).toISOString(),
    });
  seen.queued = [run("check", -30), run("mac", 500), run("mac window", 500)]; // Still to come, so it's new however slow this is.
  assert.equal((await go()).code, 0);
  const waiting = { status: "queued", labels: ["ubuntu-latest"], created_at: run("job", 60).created_at };
  seen.queued.push(
    run("empty room", 194),
    run("check", 90, [
      { ...waiting, labels: ["windows-latest"] },
      { ...waiting, status: "completed" },
      { ...waiting, created_at: run("job", -30).created_at },
    ]),
  );
  assert.equal((await go()).code, 0);
  seen.queued.push(run("check", 60, [waiting]));
  const { code, out } = await go();
  assert.equal(code, 75);
  assert.match(out, /other runs are waiting for GitHub's computers already/);
  assert.equal(seen.runs.length, 2);
});

test("GitHub is asked again and again, but only a new answer counts toward the hour's limit", async (t) => {
  const slow = {
      ...passed,
      get status() {
        return seen.free > 2 ? "completed" : "in_progress"; // It ends once it was asked about often enough.
      },
    },
    { go, seen } = await setUp(t, { parts: [passed, slow] });
  assert.equal((await go()).code, 0);
  assert.equal(seen.paid, 2);
  assert.equal(seen.free, 3);
});

test("with the hour's limit used up nothing is sent, and it says until when", async (t) => {
  const { go, seen, left } = await setUp(t);
  seen.spent = new Date(2026, 11, 24, 22, 42).getTime();
  const { code, out } = await go();
  assert.equal(code, 75);
  assert.match(out, /GitHub takes no more requests from this account until 10:42pm.*node --test/);
  assert.equal(left(), "main", "no branch was made, which couldn't have been deleted");
});

test("with the limit used up a private word is still told of", async (t) => {
  const { mine, go, seen } = await setUp(t);
  commit(mine, "notes", "for Quuxcorp");
  seen.spent = Date.now();
  const { code, out } = await go();
  assert.equal(code, 1);
  assert.match(out, /notes:1  denylisted name/);
  assert.doesNotMatch(out, /Quuxcorp/);
});

test("when the limit runs out before the logs, a failure offers a local run and a pass stands", async (t) => {
  const { go, seen } = await setUp(t, { parts: [passed, red] });
  seen.spentAtLogs = true;
  const { code, out } = await go();
  assert.equal(code, 75, out);
  assert.match(out, /takes no more requests/);
  const fine = await setUp(t);
  fine.seen.spentAtLogs = true;
  assert.equal((await fine.go()).code, 0);
});

test("a leak check that couldn't run is tried again, and never while the clone's settings are written", async (t) => {
  const { mine, go, seen } = await setUp(t);
  commit(
    mine,
    "bin/leak-check.mjs",
    `import { appendFileSync, readFileSync } from "node:fs";
await new Promise((done) => setTimeout(done, 500));
appendFileSync(".git/tries", readFileSync(".git/config", "utf8").includes("before-push") ? "written" : "x");
process.exitCode = readFileSync(".git/tries", "utf8") === "x" ? 2 : 0;
`,
  );
  const { code, out } = await go();
  assert.equal(readFileSync(join(mine, ".git/tries"), "utf8"), "xx");
  assert.equal(code, 0, out);
  assert.equal(seen.runs.length, 1);
});

test("offline, the runner stops", async (t) => {
  const { mine, go, seen } = await setUp(t);
  git(mine, "remote", "set-url", "origin", `${root}/gone/github.com/tommyxchow/dotfiles.git`);
  const { code, out } = await go();
  assert.equal(code, 75);
  assert.match(out, /leak check couldn't run/);
  assert.deepEqual(seen.runs, []);
});

test("the last line is the verdict, also when the folder changed while a test failed", async (t) => {
  for (const [parts, code, verdict] of [
    [[red, passed], 1, "some failed on"],
    [[passed, passed], 0, "all passed on"],
  ]) {
    const { sha, go } = await setUp(t, { parts, during: ({ mine }) => commit(mine, "newer") }),
      ran = await go(),
      last = ran.out.trimEnd().split("\n");
    assert.equal(ran.code, code);
    assert.match(last.at(-1), new RegExp(`${verdict} ${sha.slice(0, 7)}`));
    assert.match(last.at(-2), /has changed since/);
  }
});

test("two at once each test their own, and a newer commit is told of", async (t) => {
  let sent = 0;
  const { mine, sha, seen, go, left } = await setUp(t, {
    during: ({ mine }) => ++sent === 2 && commit(mine, "newer"),
  });
  const both = await Promise.all([go(), go()]);
  assert.deepEqual(
    both.map((one) => one.code),
    [0, 0],
    both[0].out + both[1].out,
  );
  assert.match(both[0].out + both[1].out, new RegExp(`has changed since, and only ${sha.slice(0, 7)} was tested`));
  assert.deepEqual(
    seen.runs.map((one) => one.sha),
    [sha, sha],
  );
  assert.equal(new Set(seen.runs.map((one) => one.ref)).size, 2);
  assert.equal(left(), "main");
  assert.notEqual(git(mine, "rev-parse", "HEAD"), sha);
});

test("an explicit restack lease survives a background fetch and leaves unrelated refs alone", async (t) => {
  const { mine, sha, bare } = await setUp(t);
  git(mine, "push", "-q", "origin", `${sha}:refs/heads/topic`);
  git(mine, "branch", "unrelated", sha);
  const base = git(mine, "rev-parse", "HEAD~");
  const next = git(mine, "commit-tree", "-m", "base moved", "-p", base, `${base}^{tree}`);
  git(mine, "-c", "rebase.updateRefs=true", "rebase", "--no-update-refs", "--onto", next, base);
  assert.equal(git(mine, "rev-parse", "unrelated"), sha);
  git(bare, "update-ref", "refs/heads/topic", base, sha);
  git(mine, "fetch", "-q", "origin");
  assert.throws(() =>
    git(mine, "push", `--force-with-lease=refs/heads/topic:${sha}`, "origin", "HEAD:refs/heads/topic"),
  );
  assert.equal(git(bare, "rev-parse", "topic"), base);
});

test("abandoned checks need completed runs at the same commit or a full day with no run", async (t) => {
  const { mine, sha, seen, go, left } = await setUp(t);
  for (const [n, status] of ["completed", "in_progress", null].entries()) {
    const branch = `before-push/1700000000-0000000${n}-${sha.slice(0, 7)}`;
    git(mine, "push", "-q", "origin", `HEAD:refs/heads/${branch}`);
    if (status) seen.past.push({ head_branch: branch, head_sha: sha, status });
  }
  const recent = `before-push/${Math.floor(Date.now() / 1000) - 7200}-00000003-${sha.slice(0, 7)}`;
  git(mine, "push", "-q", "origin", `HEAD:refs/heads/${recent}`);
  await go();
  assert.ok(!left().includes("-00000000-"));
  assert.ok(left().includes("-00000001-") && left().includes(recent));
  assert.ok(!left().includes("-00000002-"));
});

test("Mac photo branches are checked against mac-window, including longer short SHAs", async (t) => {
  const { mine, sha, seen, go, left } = await setUp(t);
  for (const [n, status] of ["completed", "in_progress", "completed"].entries()) {
    const branch = `before-push/1700000000-mac12${n}-${sha.slice(0, 7 + n)}`;
    git(mine, "push", "-q", "origin", `HEAD:refs/heads/${branch}`);
    seen.past.push({ head_branch: branch, head_sha: n === 2 ? "a".repeat(40) : sha, status, workflow: "mac-window" });
  }
  await go();
  assert.ok(!left().includes("-mac120-"));
  assert.ok(left().includes("-mac121-") && left().includes("-mac122-"));
});

test("a refused creation never arms deletion", async (t) => {
  const { sha, bare, go, seen } = await setUp(t);
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const random = t.mock.method(crypto, "randomBytes", () => Buffer.alloc(4));
  syncBuiltinESMExports();
  t.after(() => {
    random.mock.restore();
    syncBuiltinESMExports();
  });
  const ref = `refs/heads/before-push/${Math.floor(now / 1000)}-00000000-${sha.slice(0, 7)}`;
  git(bare, "update-ref", ref, "main");
  const result = await go();
  assert.equal(result.code, 75);
  assert.deepEqual(seen.runs, []);
  assert.equal(git(bare, "rev-parse", ref), git(bare, "rev-parse", "main"));
});

test("a human branch and a replacement at the run's name both survive", async (t) => {
  const { mine, go, left } = await setUp(t, {
    during: ({ bare, seen }) => git(bare, "update-ref", `refs/heads/${seen.runs[0].ref}`, "main"),
  });
  const human = "before-push/2026-notes";
  git(mine, "push", "-q", "origin", `HEAD:refs/heads/${human}`);
  await go();
  assert.ok(left().includes(human));
  assert.equal(left().split("\n").length, 3);
  assert.ok(git(mine, "rev-parse", `refs/remotes/origin/${human}`));
});

test("the list of seconds has the middle time of each file on Windows and on Linux, and keeps what no log has", () => {
  const suite = (seconds) => `2026-12-31T18:01:05.1Z ##[group]a.test.sh passed in ${seconds}s\n`,
    file = (name, seconds) => `2026-12-31T18:01:05.1Z took ${seconds}s ${name}.test.mjs\n`;
  assert.equal(
    secondsOf(
      "90 40 0 gone.test.sh\n25 20 3 b/one.test.mjs\n5 7 9 a.test.sh\n",
      [suite(300), suite(100) + file("b/one", "61.4"), suite(120) + file("new", "8.0")],
      [file("b/one", "30.2")],
      [suite(44)],
    ),
    "120 7 44 a.test.sh\n90 40 0 gone.test.sh\n61 30 3 b/one.test.mjs\n8 0 0 new.test.mjs\n",
  );
});
