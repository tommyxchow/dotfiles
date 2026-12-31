import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { append, dayTimes } from "./activity.mjs";
import { linesIn } from "../herdr-app/shared/activity.js";
import {
  temp,
  at,
  line,
  only,
  cli,
  iso,
  closed,
  push,
  told,
  DONE,
  ended,
  project,
  commit,
} from "./activity.fixture.mjs";

test("what CI said of a push is kept for a repo's main branch only, and joins the session's message", () => {
  const { home, folder, pushed, close, said, commit, first } = project();
  assert.equal(pushed("passed", "--branch", "nav").status, 0);
  assert.equal(cli(["pushed", "passed", "--branch", "main"], { home, cwd: folder }).status, 0, "a trial's folder");
  assert.deepEqual(said(), []);
  commit("feat: made while CI ran");
  const { status, stdout } = pushed(
    "passed",
    "--branch",
    "main",
    "--commit",
    first,
    "--since",
    String(Math.floor(Date.now() / 1000) - 60),
    "--link",
    "https://ci.test/1",
  );
  assert.deepEqual([status, stdout], [0, ""]);
  const [push] = said();
  assert.deepEqual(
    [push.push, push.repo, push.branch, push.session, push.title, push.sha, push.links],
    ["passed", "app", "main", "s1", "feat(nav): wait", first, ["https://ci.test/1"]],
  );
  for (const bad of [[], ["maybe", "--branch", "main"], ["passed"], ["passed", "--branch", "main", "--commit", "nope"]])
    assert.equal(pushed(...bad).status, 64);
  close(DONE);
  assert.equal(said().at(-1).ahead, 1);
});

test("the same session in another repo is other work, and one on a new commit keeps the last one's report", () => {
  const { home, folder, env, close, commit, push, pushed, said, list } = project(),
    other = join(temp(), "docs");
  mkdirSync(other);
  for (const args of [
    ["init", "-q", "-b", "main"],
    ["-c", "user.name=t", "-c", "user.email=t@t.test", "commit", "-q", "--allow-empty", "-m", "docs: one"],
  ])
    assert.equal(spawnSync("git", args, { cwd: other }).status, 0);
  commit("feat: nav");
  push();
  pushed("passed", "--branch", "main");
  close("The nav is live.\n\nChecks: ran.");
  close("Looked at the docs.\n\nChecks: ran.", other);
  commit("feat: search");
  push();
  pushed("failed", "--branch", "main");
  close("Search broke CI.\n\nChecks: ran.");
  const [nav, docs, search] = said().filter((one) => one.closed),
    log = join(home, ".local/state/activity");
  assert.notEqual(docs.id, nav.id);
  assert.deepEqual([nav.branch, search.id], ["main", nav.id], "back in the first repo it's still that work");
  assert.equal(readFileSync(join(log, "reports", nav.report), "utf8"), "The nav is live.\n\nChecks: ran.");
  assert.notEqual(search.report, nav.report);
  assert.deepEqual(list(), ["wrong: CI failed on a push to main in app", "shipped: The nav is live"]);
});

test("a push says which waiting work it took to main, by its own name and rebased, and never what was there before", () => {
  const { git, commit, push, pushed, close, said, first } = project(),
    minutes = (n) => String(Math.floor(Date.now() / 1000) - n * 60);
  const as = ["-c", "user.name=t", "-c", "user.email=t@t.test"],
    waiting = {};
  pushed("passed", "--branch", "main", "--since", minutes(30));
  for (const name of ["nav", "tabs", "later"]) {
    git("checkout", "-q", "-b", name, first);
    waiting[name] = commit(`feat: ${name}`);
    close(`The ${name} work is ready.\n\nChecks: ran.`);
  }
  git("checkout", "-q", "main");
  git(...as, "merge", "-q", "--ff-only", "nav");
  git(...as, "cherry-pick", "tabs");
  push();
  pushed("passed", "--branch", "main", "--since", minutes(20));
  git(...as, "cherry-pick", "later");
  push();
  pushed("failed", "--branch", "main", "--since", minutes(10));
  const [, landed, next] = said().filter((one) => one.push);
  assert.deepEqual(landed.carries.toSorted(), [waiting.nav, waiting.tabs].sort());
  assert.deepEqual(next.carries, [waiting.later]);
});

test("what another session says later on the commit that landed doesn't take the place of the work", () => {
  const carried = push("z", "passed", 9, 10, { sha: "z", carries: ["one"] }),
    waits = (id, hour) => closed(id, hour, 0, { ahead: 1, sha: "one", session: "s2" });
  assert.deepEqual(told(waits("nav", 8), carried, waits("question", 15)), ["shipped: Work nav"]);
});

test("a push says what waited is on main, and leaves out what was reverted on the way", () => {
  const as = ["-c", "user.name=t", "-c", "user.email=t@t.test"],
    ago = (n) => String(Math.floor(Date.now() / 1000) - n * 60);
  const shipped = (backIn, merge) => {
    const p = project(),
      land = (result, minutes) => {
        p.push();
        cli(["pushed", result, "--branch", "main", "--since", ago(minutes)], {
          env: { ...p.env, CLAUDE_CODE_SESSION_ID: "land" },
          home: p.home,
          cwd: p.folder,
        });
      };
    p.pushed("passed", "--branch", "main", "--since", ago(30));
    p.git("checkout", "-q", "-b", "nav", p.first);
    p.commit("feat: nav");
    p.close("The nav is ready.\n\nChecks: ran.");
    p.git("checkout", "-q", "main");
    p.commit("feat: other");
    p.git(...as, ...(merge ? ["merge", "-q", "--no-ff", "-m", "merge nav"] : ["cherry-pick"]), "nav");
    land("failed", 20);
    p.git(...as, "revert", "--no-edit", ...(merge ? ["-m", "1"] : []), "HEAD");
    if (backIn) {
      land("failed", 15);
      p.git(...as, "revert", "--no-edit", "HEAD");
    }
    land("passed", 10);
    return cli(["--json"], { home: p.home })
      .stdout.split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((entry) => entry.kind === "shipped")
      .map((entry) => entry.title);
  };
  assert.deepEqual(
    [shipped(false), shipped(true), shipped(false, true), shipped(true, true)],
    [[], ["The nav is ready"], [], ["The nav is ready"]],
  );
});

test("a day's numbers: the usual time, where it went, and a cost only from sessions that shipped one thing", () => {
  const projects = temp(),
    spent = (session, millions) => {
      mkdirSync(join(projects, "app"), { recursive: true });
      writeFileSync(
        join(projects, "app", `${session}.jsonl`),
        JSON.stringify({
          type: "assistant",
          timestamp: iso(9, 30),
          message: { id: `m-${session}`, model: "claude-opus-5-6", usage: { output_tokens: millions * 1e6 } },
        }),
      );
    };
  const work = (session, ready, pushed) => [
    closed(`c-${session}`, 9 + ready[0], ready[1], { session, ahead: 1, sha: `${session}-a`, began: iso(9, 0) }),
    push(session, "passed", 9 + pushed[0], pushed[1] + 5, { session, sha: `${session}-a` }),
  ];
  const lines = [
    ...work("s1", [0, 30], [1, 0]),
    ...work("s2", [1, 0], [2, 0]),
    ...work("s3", [1, 30], [3, 0]),
    push("more", "passed", 14, 5, { session: "s3" }),
    closed("c-more", 14, 10, { session: "s3" }),
  ];
  for (const [session, millions] of [
    ["s1", 1],
    ["s2", 3],
    ["s3", 100],
  ])
    spent(session, millions);
  const says = dayTimes(linesIn([lines.join("\n")]), "2026-12-19", projects, at(19, 23)).split("\n");
  assert.deepEqual(says, [
    "4 things shipped on 2026-12-19",
    "  Time: usually live in 2h, half of them in 1h 30m to 2h 30m (3 have a time)",
    "  Where the time went: building 50%, waiting to go live 50%",
    "  Cost: usually $40.00 each (2 sessions that shipped one thing)",
    "For the trend line: shipped 4 · usually live in 2h, half of them in 1h 30m to 2h 30m · building 50%, waiting to go live 50% · usually $40.00 each",
  ]);
  const later = {
    type: "assistant",
    timestamp: new Date(at(21, 9)).toISOString(),
    message: { id: "later", model: "claude-opus-5-6", usage: { output_tokens: 5e6 } },
  };
  writeFileSync(
    join(projects, "app", "s1.jsonl"),
    `${readFileSync(join(projects, "app", "s1.jsonl"), "utf8")}\n${JSON.stringify(later)}`,
  );
  assert.equal(
    dayTimes(linesIn([lines.join("\n")]), "2026-12-19", projects, at(21, 12)).split("\n")[3],
    says[3],
    "what a session spent on a later day isn't in it",
  );
  const twice = [
    closed("c-s2", 12, 0, { session: "s2", sha: "m" }),
    line({
      id: "c-s2",
      at: iso(12, 10),
      kind: "shipped",
      merged: "https://github.com/me/app/pull/12",
      title: "Wait",
      last: "Work",
      repo: "app",
      sha: "m",
    }),
    push("after", "passed", 13, 0, { session: "s2", sha: "n".repeat(40), commits: [commit("n", "fix: a name")] }),
    closed("c-s2", 13, 5, { session: "s2", sha: "n".repeat(40) }),
  ];
  assert.match(
    dayTimes(linesIn([twice.join("\n")]), "2026-12-19", projects, at(19, 23)),
    /^2 things[^]*no session shipped one thing alone/,
    "a merge and what was pushed after it are two",
  );
  assert.equal(dayTimes([], "2026-12-19", projects), "Nothing shipped on 2026-12-19.");
  assert.match(cli(["times", "2026-12-19"]).stdout, /^Nothing shipped/);
  for (const day of ["soon", "2026-13-45", "2026-02-30"]) assert.equal(cli(["times", day]).status, 64);
});

test("a closing message says when the one before it got its go, and when its first final review began", () => {
  const { home, folder, env, git, commit, push, said } = project(),
    file = join(home, "s1.jsonl"),
    at = (minutes) => new Date(Date.now() + minutes * 60_000).toISOString();
  const message = (minutes, origin) =>
      JSON.stringify({ type: "user", timestamp: at(minutes), origin, message: { content: "go" } }),
    agent = (minutes, subagent_type) =>
      JSON.stringify({
        type: "assistant",
        timestamp: at(minutes),
        message: { content: [{ type: "tool_use", name: "Agent", input: { subagent_type } }] },
      });
  const lines = [
    message(-60, { kind: "human" }),
    agent(-30, "critic"),
    agent(-20, "reviewer-quick"),
    agent(-10, "reviewer-deep"),
  ];
  const close = () => {
    writeFileSync(file, lines.join("\n"));
    ended(home, DONE, { cwd: folder, transcript_path: file }, env);
    const { resumed, reviewed } = said().at(-1);
    return { resumed, reviewed };
  };
  const reviewed = JSON.parse(lines[2]).timestamp;
  commit("feat: nav");
  assert.deepEqual(close(), { resumed: undefined, reviewed }, "nothing was held yet");
  lines.push(message(1, { kind: "peer", name: "tabs" }), message(2, { kind: "task-notification" }));
  assert.equal(close().resumed, undefined, "what another worker says is no go");
  lines.push(message(3, { kind: "peer", name: "hq" }), message(4, { kind: "human" }));
  push();
  assert.deepEqual(close(), { resumed: JSON.parse(lines[6]).timestamp, reviewed });
});

test("a closing message says when a person's first message for that work was", () => {
  const { home, folder, env, git, commit, push, pushed, said } = project(),
    file = join(home, "s1.jsonl"),
    ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
  const message = (minutes, kind) =>
    JSON.stringify({ type: "user", timestamp: ago(minutes), origin: { kind }, message: { content: "go" } });
  const close = () => {
    ended(home, DONE, { cwd: folder, transcript_path: file }, env);
    return Date.parse(said().at(-1).began ?? "") || null;
  };
  assert.equal(close(), null, "no transcript");
  const lines = [message(60, "peer"), message(50, "human"), message(40, "human")];
  writeFileSync(file, lines.join("\n"));
  const began = Date.parse(JSON.parse(lines[1]).timestamp);
  assert.equal(close(), began);
  commit("feat: nav");
  push();
  pushed("passed", "--branch", "main", "--since", String(Math.floor(Date.now() / 1000) - 30 * 60));
  assert.equal(close(), began, "still about what went out");
  commit("feat: tabs");
  assert.equal(close(), null, "nobody has typed since that push");
  lines.push(message(20, "task-notification"), message(10, "human"), message(5, "human"));
  writeFileSync(file, lines.join("\n"));
  assert.equal(close(), Date.parse(JSON.parse(lines[4]).timestamp));
  // Its deploy failed, the sidebar saw GitHub's own runs of that same commit pass, and it's fixed forward.
  const since = (seconds) => String(Math.floor(Date.now() / 1000) - seconds),
    run = "https://github.com/me/app/actions/runs/1";
  push();
  pushed("failed", "--branch", "main", "--since", since(480), "--link", "https://dash.test/d");
  cli(
    [
      "pushed",
      "passed",
      "--branch",
      "main",
      "--since",
      since(473),
      "--commit",
      git("rev-parse", "HEAD"),
      "--link",
      run,
    ],
    { home, env: { ...env, CLAUDE_CODE_SESSION_ID: "" }, cwd: folder },
  );
  commit("fix: ci");
  push();
  pushed("passed", "--branch", "main", "--since", since(60), "--link", run);
  assert.equal(close(), Date.parse(JSON.parse(lines[4]).timestamp), "the failed commit's own pass isn't the fix");
});

test("a push has its commit's whole subject, since GitHub's title for a run is cut", () => {
  const { pushed, said, commit, push } = project(),
    title = "fix(nav): keep the menu open while a row in it is dragged to another list";
  const sha = commit(title),
    gone = "f".repeat(40);
  push();
  pushed("passed", "--branch", "main", "--commit", sha, "--by", "nav", "--title", `${title.slice(0, 60)}…`);
  pushed("passed", "--branch", "main", "--commit", gone, "--by", "nav", "--title", "feat: made elsewhere");
  assert.deepEqual(
    said().map((line) => line.title),
    [title, "feat: made elsewhere"],
    "one that isn't fetched here has only what GitHub calls it",
  );
});

test("the same commit in a source repo and in its fork is two pushes", () => {
  const source = push("1", "failed", 9, 10, { sha: "one", session: "s1" }),
    fork = push("1", "passed", 9, 12, { sha: "one", session: "s2", repo: "fork" });
  const work = closed("a", 9, 20, { sha: "one", session: "s2", repo: "fork" }),
    both = ["shipped: Work a", "wrong: CI failed on a push to main in app"];
  assert.deepEqual(told(source, fork, work).sort(), both);
  assert.deepEqual(told(fork, source, work).sort(), both, "whichever was told first");
  assert.match(only(source, fork)[0].more, /It hasn't passed since/);
  // The source's push began first, and says nothing of when the fork's did.
  const passed = push("0", "passed", 9, 0, { repo: "fork", since: iso(8, 50) });
  assert.deepEqual(
    told(
      push("1", "failed", 8, 40, { since: iso(8, 30) }),
      passed,
      push("1", "failed", 9, 12, { repo: "fork" }),
    ).sort(),
    ["wrong: CI failed on a push to main in app", "wrong: CI failed on a push to main in fork"],
  );
  const failed = only(source, push("1", "failed", 9, 12, { repo: "fork" }));
  assert.equal(new Set(failed.map((entry) => entry.id)).size, 2, "each opens on its own");
});

test("a doc to read stays in the log when its session says more without one, until that is live", () => {
  const doc = closed("a", 9, 0, { sha: "one", doc: true, title: "The plan is ready" }),
    more = closed("a", 9, 20, { sha: "two", title: "The last edit is shorter" });
  assert.deepEqual(told(doc, more), ["read: The plan is ready"]);
  assert.deepEqual(told(doc, push("2", "passed", 9, 15, { sha: "two" }), more), ["shipped: The last edit is shorter"]);
  assert.deepEqual(told(doc, closed("a", 9, 20, { sha: "one", doc: true, title: "The plan has two more questions" })), [
    "read: The plan has two more questions",
  ]);
  const live = push("1", "passed", 9, 2, { sha: "one" });
  assert.deepEqual(
    told(doc, live, closed("a", 9, 20, { sha: "one", title: "It's live" })),
    ["shipped: It's live"],
    "one that shipped isn't waiting to be read",
  );
});

// The sidebar hears of GitHub's own runs alone, and push-watch of a deploy beside them too.
test("a deploy that failed stands until a look that saw it says it passed", () => {
  const runs = "https://github.com/me/app/actions/runs/7",
    deploy = "https://dash.test/build/1",
    close = closed("a", 9, 5);
  const ci = (hour, minute, more) => push("1", "passed", hour, minute, { since: iso(9, 4), links: [runs], ...more }),
    failed = push("1", "failed", 9, 20, { since: iso(9, 4), links: [runs, deploy] });
  const wrong = ["wrong: CI failed on a push to main in app"],
    last = (...lines) =>
      only(...lines)
        .find((entry) => entry.kind === "wrong")
        .more.split("\n")
        .at(-1);
  for (const lines of [
    [close, ci(9, 10), failed],
    [close, failed, ci(9, 30)],
    [close, push("1", "passed", 9, 10, { since: iso(9, 4), links: [runs, deploy] }), failed],
  ]) {
    assert.deepEqual(told(...lines), wrong);
    assert.equal(last(...lines), "It hasn't passed since.");
  }
  const rebuilt = ci(9, 40, { links: [runs, "https://dash.test/build/2"] });
  assert.deepEqual(told(close, ci(9, 10), failed, rebuilt).sort(), ["shipped: Work a", ...wrong], "built again");
  assert.equal(last(close, ci(9, 10), failed, rebuilt), "Passed again at 9:40am.");
  assert.equal(last(close, ci(9, 10), failed, push("2", "passed", 9, 50)), "Passed again at 9:50am.", "a later push");
  assert.deepEqual(
    told(close, ci(9, 10), push("1", "failed", 9, 20, { since: iso(9, 4), links: [runs] })),
    ["shipped: Work a"],
    "CI alone, run again after it passed",
  );
});

test("watching a failed commit again doesn't undo the pass that followed it", () => {
  const again = push("1", "failed", 9, 30, { since: iso(9, 29) }),
    says = (...lines) => only(...lines).map((entry) => entry.more.split("\n").at(-1));
  assert.deepEqual(says(push("1", "failed", 9, 10), again, push("1", "passed", 9, 40, { since: iso(9, 5) })), [
    "Passed again at 9:40am.",
  ]);
  assert.deepEqual(says(push("1", "failed", 9, 10), push("2", "passed", 9, 20), again), ["Passed again at 9:20am."]);
  assert.deepEqual(told(push("1", "passed", 9, 10), again), [], "a commit that passed once isn't a failed push");
});

// push-watch ends before a Mac that hasn't started, so that run can fail once the push is down as passed.
test("a run that fails after its push passed without it is a failed push", () => {
  const run = (n) => `https://github.com/me/app/actions/runs/${n}`,
    of = (result, minute, ...runs) => push("1", result, 9, minute, { since: iso(9, 4), links: runs.map(run) });
  const says = (...lines) =>
      only(...lines)
        .filter((entry) => entry.kind === "wrong")
        .map((entry) => [entry.title, entry.more.split("\n").at(-1)]),
    title = "CI failed on a push to main in app";
  const passed = of("passed", 10, 1),
    late = of("failed", 30, 2);
  assert.deepEqual(says(passed, late), [[title, "It hasn't passed since."]]);
  assert.deepEqual(
    says(passed, late, of("failed", 31, 1, 2)),
    [[title, "It hasn't passed since."]],
    "told by the sidebar and by a watch, it's one",
  );
  assert.deepEqual(says(passed, late, of("passed", 40, 1, 2)), [[title, "Passed again at 9:40am."]]);
  assert.deepEqual(
    says(passed, late, push("2", "passed", 9, 50)),
    [[title, "Passed again at 9:50am."]],
    "a later push",
  );
  assert.deepEqual(says(of("passed", 10, 1, 2), late), [], "a run that pass had seen");
  assert.deepEqual(says(passed, push("2", "passed", 9, 20), late), [], "a later push passed already");
  const twice = only(of("failed", 6, 1), passed, late).filter((entry) => entry.kind === "wrong");
  assert.deepEqual(
    [twice.length, new Set(twice.map((entry) => entry.id)).size],
    [2, 2],
    "one that had failed before too, each a row of its own",
  );
  assert.ok(told(closed("a", 9, 5), passed, late).includes("shipped: Work a"), "what went live stays so");
});

test("two windows that tell of one merge at once make one entry", () => {
  const { home, folder, env } = project(),
    args = ["merged", "https://github.com/me/app/pull/12", "--branch", "x", "--title", "feat: search"];
  const ids = [0, 1].map(() => {
    const to = temp();
    cli(args, { home: to, env: { ...env, TMPDIR: to, TEMP: to, TMP: to }, cwd: folder });
    return JSON.parse(cli(["--json"], { home: to }).stdout).id;
  });
  assert.equal(ids[0], ids[1], "each wrote it without seeing the other's");
});

test("nothing run in a private test window is written down", () => {
  const { home, folder, env, said } = project(),
    trial = { home, env: { ...env, HC_SESSION: "try-1797794361-3519709" }, cwd: folder };
  ended(home, "It's live.\n\nChecks: ran.", { cwd: folder }, trial.env);
  for (const args of [
    ["pushed", "failed", "--branch", "main"],
    ["merged", "https://github.com/me/app/pull/1", "--branch", "x", "--title", "T"],
    ["add", "decided", "a"],
  ])
    assert.equal(cli(args, trial).status, 0);
  assert.deepEqual(said(), []);
});

test("a doc's entry keeps its own report when the session says more on the same commit", () => {
  const { home, close, said, list } = project(),
    doc = join(home, "docs/nav/plan.md");
  mkdirSync(join(home, "docs/nav"), { recursive: true });
  writeFileSync(doc, "# Nav\n");
  close(`[The plan](${doc.replaceAll("\\", "/")}) is ready.\n\nChecks: ran.`);
  close("The last edit is shorter.\n\nChecks: ran.");
  const [plan, edit] = said();
  assert.deepEqual([plan.doc, edit.doc, edit.id], [true, false, plan.id]);
  assert.notEqual(edit.report, plan.report);
  close(`[The plan](${doc.replaceAll("\\", "/")}) has two more questions.\n\nChecks: ran.`);
  assert.deepEqual(
    list(),
    ["read: The plan has two more questions"],
    "and the next word on the doc is still that entry",
  );
});

test("a new doc after one whose work shipped is there to read, beside what shipped", () => {
  const { home, close, commit, push, pushed, list } = project(),
    link = (name) => {
      mkdirSync(join(home, "docs/nav"), { recursive: true });
      const file = join(home, `docs/nav/${name}.md`);
      writeFileSync(file, "# Nav\n");
      return file.replaceAll("\\", "/");
    };
  pushed("passed", "--branch", "main");
  close(`It's live, and [the plan](${link("plan")}) is ticked off.\n\nChecks: ran.`);
  close("Nothing is outstanding.\n\nChecks: ran.");
  close(`[The research](${link("research")}) is ready to read.\n\nChecks: ran.`);
  assert.deepEqual(list(), ["read: The research is ready to read", "shipped: Nothing is outstanding"]);
});

test("a merged pull request ships the last message of its branch, once, at the time it merged", () => {
  const { home, folder, env, git, close, commit, list, said } = project(),
    now = Date.now(), // The times are only seconds ahead, since just before midnight a later one is tomorrow's and not in the list.
    url = "https://github.com/me/app/pull/12";
  const merged = (more = [], number = 12) =>
    cli(
      [
        "merged",
        url.replace("12", number),
        "--branch",
        "nav",
        "--title",
        "ABC-9 feat(nav): wait for the session",
        "--more",
        "It waits for it.",
        "--at",
        String(now + 5000),
        ...more,
      ],
      { home, env, cwd: folder },
    );
  git("checkout", "-q", "-b", "nav");
  commit("feat: nav");
  close("The nav is a draft.\n\nChecks: ran.");
  append(
    {
      id: "final",
      closed: true,
      session: "s9",
      repo: "app",
      branch: "nav",
      sha: "x",
      ahead: 2,
      title: "The nav no longer flickers",
      more: "It waits.",
      by: "nav-flicker",
      report: "2026-12-19-final.md",
      links: ["https://a.test"],
    },
    now + 1000,
    join(home, ".local/state/activity"),
  );
  append(
    { id: "other", closed: true, session: "s9", repo: "app", branch: "menu", ahead: 2, title: "Another branch" },
    now + 2000,
    join(home, ".local/state/activity"),
  );
  assert.deepEqual(list(), []);
  assert.deepEqual([merged().status, merged().status], [0, 0]);
  assert.deepEqual(list(), ["shipped: The nav no longer flickers"]);
  const [entry] = cli(["--json"], { home })
    .stdout.split("\n")
    .filter(Boolean)
    .map((text) => JSON.parse(text));
  assert.deepEqual(
    [entry.title, entry.id, entry.more, entry.by, entry.report, entry.links, entry.at],
    [
      "Wait for the session",
      "final",
      "It waits for it.",
      "nav-flicker",
      "2026-12-19-final.md",
      [url, "https://a.test"],
      now + 5000,
    ],
  );
  assert.equal(said().filter((one) => one.merged).length, 1);
  // The next one from a branch of the same name is other work, and has no message of its own.
  merged(["--by", "menu", "--at", String(now + 6000)], 13);
  assert.deepEqual(list(), ["shipped: Wait for the session", "shipped: The nav no longer flickers"]);
});
