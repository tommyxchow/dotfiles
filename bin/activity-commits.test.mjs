import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { append, entriesOn } from "./activity.mjs";
import { dayOf, nowLive } from "../herdr-app/shared/activity.js";
import { temp, line, only, cli, iso, closed, push, told, project, commit } from "./activity.fixture.mjs";

test("a push is told by its newest feature, with the rest by name and the closing message as the last step", () => {
  const commits = [
    commit("c", "docs: how it waits"),
    commit("b", "feat(nav): wait for the session", "It no longer flickers on sign-in."),
    commit("a", "fix: a test"),
  ];
  const [entry] = only(
    push("1", "passed", 9, 5, { commits }),
    closed("a", 9, 6, { title: "Pushed and live", more: "The rest is in the report", report: "2026-12-19-a.md" }),
  );
  assert.deepEqual(
    [entry.title, entry.more, entry.last, entry.report],
    [
      "Wait for the session, and 2 more changes",
      "It no longer flickers on sign-in.\nAlso: How it waits; A test.",
      "Pushed and live",
      "2026-12-19-a.md",
    ],
  );
  assert.equal(
    only(push("1", "passed", 9, 5, { title: "docs: how it waits", commits }), closed("a", 9, 6))[0].change,
    "feat(nav): wait for the session",
    "its change is the one its title is from, for a list that says only that",
  );
  const alone = only(push("1", "passed", 9, 5, { commits: commits.slice(0, 1) }), closed("a", 9, 6))[0];
  assert.deepEqual(
    [alone.title, alone.more],
    ["How it waits", ""],
    "with no feature it's the newest, and one alone has no others to name",
  );
  const many = only(
    push("1", "passed", 9, 5, { commits: "abcdefgh".split("").map((sha) => commit(sha, `fix: ${sha}`)) }),
    closed("a", 9, 6),
  )[0];
  assert.deepEqual([many.title, many.more], ["A, and 7 more changes", "Also: B; C; D; E; F; G; 1 more."]);
});

test("each push since the session's last live message counts, one that failed CI too, and none twice", () => {
  const [a, b, c] = ["a", "b", "c"].map((sha) => commit(sha, `fix: ${sha}`)),
    titles = (...lines) =>
      only(...lines)
        .filter((one) => one.kind === "shipped")
        .map((one) => `${one.title} | ${one.more}`);
  const first = push("1", "passed", 9, 5, { sha: "A", commits: [a] }),
    second = push("2", "passed", 9, 15, { sha: "B", commits: [b] });
  assert.deepEqual(
    titles(first, second, closed("a", 9, 20)),
    ["B, and 1 more change | Also: A."],
    "two before it said anything",
  );
  assert.deepEqual(
    titles(
      push("1", "failed", 9, 5, { sha: "A", commits: [a] }),
      closed("a", 9, 6, { sha: "A" }),
      second,
      closed("a", 9, 20, { sha: "B" }),
    ),
    ["B, and 1 more change | Also: A."],
    "a fix for one that failed",
  );
  assert.deepEqual(
    titles(
      push("1", "failed", 9, 5, { commits: [commit("nav", "feat: add a menu"), a] }),
      push("2", "passed", 9, 15, { commits: [b, commit("undo", 'Revert "feat: add a menu"')] }),
      closed("a", 9, 20),
    ),
    ['B, and 2 more changes | Also: Revert "feat: add a menu"; A.'],
    "the failed feature was reverted by the same session",
  );
  assert.deepEqual(
    titles(first, closed("a", 9, 6, { sha: "A" }), second, closed("a", 9, 20, { sha: "B" })),
    ["B, and 1 more change | Also: A."],
    "the same work, pushed again",
  );
  assert.deepEqual(
    titles(first, closed("a", 9, 6, { sha: "A" }), second, closed("x", 11, 0, { sha: "B" })),
    ["B | ", "A | "],
    "other work has only its own",
  );
  assert.deepEqual(
    titles(first, push("2", "passed", 9, 15, { sha: "B", session: "s2", commits: [c] }), closed("a", 9, 20)),
    ["A | "],
    "another session's push isn't in it",
  );
  // CI ended on the second push first.
  assert.deepEqual(
    titles(
      closed("a", 9, 6, { sha: "A" }),
      closed("x", 9, 20, { sha: "B" }),
      push("2", "passed", 9, 25, { sha: "B", since: iso(9, 15), commits: [b] }),
      push("1", "passed", 9, 30, { sha: "A", since: iso(9, 5), commits: [a] }),
    ).sort(),
    ["A | ", "B | "],
    "each once, whichever passed first",
  );
});

test("a merged pull request keeps its title and text whatever its session says after, until someone names it", () => {
  const merge = line({
    id: "a",
    at: iso(9, 10),
    kind: "shipped",
    merged: "https://github.com/me/app/pull/12",
    title: "Wait for the session",
    more: "It no longer flickers.",
    last: "Work a",
    repo: "app",
    sha: "one",
    report: "2026-12-19-a.md",
  });
  const says = (...lines) => {
    const [one] = only(closed("a", 9, 0, { sha: "one", ahead: 1, more: "Its story" }), merge, ...lines);
    return [one.title, one.more, one.last, one.report];
  };
  assert.deepEqual(says(), ["Wait for the session", "It no longer flickers.", "Work a", "2026-12-19-a.md"]);
  assert.deepEqual(
    says(closed("a", 9, 15, { sha: "one", title: "It's merged", more: "All done", report: "2026-12-19-b.md" })),
    ["Wait for the session", "It no longer flickers.", "It's merged", "2026-12-19-b.md"],
  );
  assert.deepEqual(says(closed("a", 9, 15, { sha: "two", title: "Another commit" })), [
    "Wait for the session",
    "It no longer flickers.",
    "Work a",
    "2026-12-19-a.md",
  ]);
  assert.equal(says(line({ id: "a", at: iso(9, 20), title: "A better title" }))[0], "A better title");
  const old = JSON.stringify({ ...JSON.parse(merge), last: undefined });
  assert.deepEqual(
    only(
      closed("a", 9, 0, { sha: "one", ahead: 1 }),
      old,
      closed("a", 9, 15, { sha: "one", title: "It's merged" }),
    ).map((one) => [one.title, one.last]),
    [["It's merged", undefined]],
    "a line from before merges kept their own title reads as it did",
  );
  const [bare] = only(
    closed("a", 9, 0, { sha: "one", ahead: 1, more: "Its story" }),
    line({
      id: "a",
      at: iso(9, 10),
      kind: "shipped",
      merged: "https://github.com/me/app/pull/12",
      title: "Wait",
      repo: "app",
      sha: "one",
    }),
  );
  // Pushed straight to main after it merged, while the merge's own push has no commits here.
  const later = closed("a", 9, 25, { sha: "two", title: "The export is live" }),
    after = (commits) =>
      only(
        closed("a", 9, 0, { sha: "one", ahead: 1 }),
        merge,
        push("2", "passed", 9, 20, { sha: "two", commits }),
        later,
        closed("a", 9, 28, { sha: "two", title: "Checked it" }),
      ).map((one) => [one.title, one.last, one.links.length]);
  assert.deepEqual(
    after([commit("two", "feat: add an export")]),
    [
      ["Add an export", "Checked it", 0],
      ["Wait for the session", "Work a", 1],
    ],
    "later work is its own",
  );
  assert.deepEqual(after([]), [["Wait for the session", "Checked it", 1]]);
  // The merge told of after that, as when the window was hidden, and then a second push.
  const all = [
      closed("a", 9, 0, { sha: "one", ahead: 1 }),
      merge,
      push("2", "passed", 9, 20, { sha: "two", commits: [commit("two", "feat: add an export")] }),
      later,
    ],
    more = [
      push("3", "passed", 9, 28, { sha: "three", since: iso(9, 27), commits: [commit("three", "fix: its name")] }),
      closed("a", 9, 29, { sha: "three", title: "Named" }),
    ];
  const [first, told, ...rest] = all;
  for (const order of [all, [first, ...rest, told]]) {
    assert.deepEqual(
      only(...order).map((one) => [one.title, one.last]),
      [
        ["Add an export", "The export is live"],
        ["Wait for the session", "Work a"],
      ],
    );
    assert.deepEqual(
      only(...order, ...more).map((one) => [one.title, one.more, one.last]),
      [
        ["Add an export, and 1 more change", "Also: Its name.", "Named"],
        ["Wait for the session", "It no longer flickers.", "Work a"],
      ],
    );
    assert.deepEqual(
      only(...order, closed("a", 9, 30, { sha: "one", title: "Tidied" }))
        .map((one) => [one.title, one.last])
        .sort(),
      [
        ["Add an export", "The export is live"],
        ["Wait for the session", "Tidied"],
      ],
      "said of the merge itself",
    );
  }
  assert.equal(bare.more, "", "one with no description doesn't borrow the message's words");
});

test("a push keeps the commits it took to main, by what each says first, and one fetched from elsewhere has none", () => {
  const { folder, git, commit, pushed, close, said, home } = project(),
    server = join(temp(), "app.git"),
    as = ["-c", "user.name=t", "-c", "user.email=t@t.test"];
  assert.equal(spawnSync("git", ["init", "-q", "--bare", "-b", "main", server]).status, 0);
  git("remote", "add", "origin", server);
  git("push", "-q", "origin", "main");
  git(
    ...as,
    "commit",
    "-q",
    "--allow-empty",
    "-m",
    "feat(nav): wait for `session`",
    "-m",
    "It no longer flickers\non sign-in.",
    "-m",
    "Checked: tests\nUpstream: yes",
    "-m",
    "Co-Authored-By: A <a@a.test>",
  );
  git(...as, "commit", "-q", "--allow-empty", "-m", "test: the wait", "-m", "Co-Authored-By: A <a@a.test>");
  git("push", "-q", "origin", "main");
  pushed("passed", "--branch", "main");
  close("Pushed and live.\n\nChecks: ran.");
  assert.deepEqual(
    said()[0].commits.map(({ title, more }) => [title, more]),
    [
      ["test: the wait", ""],
      ["feat(nav): wait for session", "It no longer flickers on sign-in."],
    ],
  );
  const [entry] = cli(["--json"], { home })
    .stdout.split("\n")
    .filter(Boolean)
    .map((text) => JSON.parse(text));
  assert.deepEqual(
    [entry.title, entry.more, entry.last],
    ["Wait for session, and 1 more change", "It no longer flickers on sign-in.\nAlso: The wait.", "Pushed and live"],
  );
  const other = join(temp(), "other");
  assert.equal(spawnSync("git", ["clone", "-q", server, other]).status, 0);
  for (const args of [
    [...as, "commit", "-q", "--allow-empty", "-m", "feat: theirs"],
    ["push", "-q", "origin", "main"],
  ])
    assert.equal(spawnSync("git", args, { cwd: other }).status, 0);
  git("fetch", "-q");
  pushed("passed", "--branch", "main", "--commit", git("rev-parse", "origin/main"), "--by", "");
  assert.deepEqual(said().at(-1).commits, []);
  assert.ok(existsSync(folder));
});

test("sharing a checkout with the author gives neither a review nor a follow-up a rocket", () => {
  const message = (id, minute, title) =>
      closed(id, 8, minute, {
        session: id,
        by: id,
        sha: "tip",
        branch: "pick-scope",
        ahead: 1,
        title,
        report: `2026-12-19-${id}.md`,
      }),
    reports = [
      message("author", 0, "Fixed locally"),
      message("review", 20, "❌ Four issues reproduced in the fake host"),
      message("again", 40, "Both introduced #954 issues are fixed"),
      message("again", 45, "Both remaining #954 cases are fixed"),
    ];
  assert.deepEqual(only(...reports), [], "a local commit alone isn't live");
  const own = push("tip", "passed", 9, 10, {
    sha: "tip",
    session: "author",
    commits: [commit("tip", "fix: filter picks by project")],
  });
  assert.deepEqual(
    told(...reports, own),
    [
      "shipped: Fixed locally",
      "read: Both remaining #954 cases are fixed",
      "read: Four issues reproduced in the fake host",
    ],
    "untagged commits belong to the session that pushed them",
  );
  const unknown = push("unknown", "passed", 9, 10, { sha: "other", carries: ["tip"] });
  const kinds = (...lines) => only(...lines).map(({ id, kind }) => [id, kind]);
  assert.deepEqual(
    kinds(...reports, unknown),
    [
      ["author", "shipped"],
      ["again", "read"],
      ["review", "read"],
    ],
    "where nobody is credited, it's who closed there first",
  );
  // A later message on a commit that hasn't landed doesn't take away what was there to read.
  const landed = push("tip", "passed", 9, 10, {
      sha: "tip",
      session: "author",
      commits: [commit("tip", "fix: filter picks by project")],
    }),
    later = closed("again", 9, 20, {
      session: "again",
      by: "again",
      sha: "newer",
      ahead: 1,
      report: "2026-12-19-again.md",
    });
  assert.deepEqual(new Map(kinds(...reports, landed, later)).get("again"), "read");
  for (const sha of ["rebased", "tip"]) {
    const landed = push(sha, "passed", 9, 10, {
      sha,
      carries: ["tip"],
      commits: [{ ...commit(sha, "fix: filter picks by project"), session: "author" }],
    });
    const rows = only(...reports, landed);
    assert.deepEqual(
      rows.map(({ id, kind, live, title }) => [id, kind, live, title]),
      [
        ["author", "shipped", "passed", "Filter picks by project"],
        ["again", "read", undefined, "Both remaining #954 cases are fixed"],
        ["review", "read", undefined, "Four issues reproduced in the fake host"],
      ],
    );
    for (const row of rows.slice(1)) {
      assert.equal(row.report, `2026-12-19-${row.id}.md`);
      assert.equal(row.took, undefined);
    }
  }
});

test("work another session landed is told by its own commits, and the one that landed it only by its own", () => {
  const waits = closed("b", 8, 40, { ahead: 2, sha: "two", session: "s2" }),
    theirs = [
      { ...commit("y", "feat: tabs", "They keep their place."), session: "s2" },
      { ...commit("x", "test: tabs"), session: "s2" },
    ];
  const lands = (...commits) => push("z", "passed", 9, 10, { sha: "z", carries: ["two"], title: "fix: mine", commits }),
    says = (...lines) =>
      only(...lines)
        .map((one) => [one.title, one.more, one.last])
        .sort();
  assert.deepEqual(says(waits, lands(commit("z", "fix: mine"), ...theirs), closed("a", 9, 12)), [
    ["Mine", "", "Work a"],
    ["Tabs, and 1 more change", "They keep their place.\nAlso: Tabs.", "Work b"],
  ]);
  assert.deepEqual(
    says(waits, lands(...theirs), closed("a", 9, 12, { title: "Landed the tabs" })),
    [
      ["Landed the tabs", "", undefined],
      ["Tabs, and 1 more change", "They keep their place.\nAlso: Tabs.", "Work b"],
    ],
    "with none of its own its message says it",
  );
  assert.deepEqual(
    says(waits, lands()),
    [["Work b", "", undefined]],
    "and one whose commits aren't known keeps its message",
  );
});

test("work another session's push took live links its own commit, or is told by the report after it where none is known", () => {
  const on = (sha) => `https://github.com/t/app/commit/${sha}`,
    waits = closed("b", 8, 40, { ahead: 1, sha: "two", session: "s2", title: "All findings are addressed" }),
    lands = (commits) =>
      push("z", "passed", 9, 10, {
        sha: "z",
        carries: ["two"],
        title: "fix: mine",
        commits,
        links: ["https://github.com/t/app/actions/runs/1"],
      }),
    after = (minute, more) =>
      closed("b", 9, minute, { ahead: 0, sha: "landed", session: "s2", title: "The tabs stay put", ...more }),
    says = (...lines) => {
      const one = only(...lines).find((one) => one.id === "b");
      return [one.title, one.last, one.links];
    };
  const theirs = [{ ...commit("y", "feat: tabs"), session: "s2" }, commit("z", "fix: mine")];
  assert.deepEqual(says(waits, lands(theirs)), ["Tabs", "All findings are addressed", [on("y")]]);
  assert.deepEqual(
    says(waits, lands(theirs), after(20)),
    ["Tabs", "All findings are addressed", [on("y")]],
    "what it says later can be of anything",
  );
  // It can close before CI has passed, and a push kept before commits had a session names none of its own.
  for (const minute of [5, 20])
    assert.deepEqual(says(waits, lands(), after(minute)), ["The tabs stay put", undefined, [on("z")]]);
  const other = after(40, { sha: "more", title: "Something else" });
  assert.equal(says(waits, lands(), after(20), other)[0], "The tabs stay put", "only the first tells of it");
  assert.equal(
    says(waits, lands(), after(20, { ahead: 2 }))[0],
    "All findings are addressed",
    "never one that waits itself",
  );
});

test("a push that passed names what an earlier one without a verdict took for another session, unless it was undone", () => {
  const { git, commit, close, said, folder, env, home } = project(),
    server = join(temp(), "app.git"),
    as = ["-c", "user.name=t", "-c", "user.email=t@t.test"],
    ago = (n) => String(Math.floor(Date.now() / 1000) - n * 60);
  assert.equal(spawnSync("git", ["init", "-q", "--bare", "-b", "main", server]).status, 0);
  git("remote", "add", "origin", server);
  git("push", "-q", "origin", "main");
  const land = (minutes) =>
    cli(["pushed", "passed", "--branch", "main", "--since", ago(minutes)], {
      env: { ...env, CLAUDE_CODE_SESSION_ID: "land" },
      home,
      cwd: folder,
    });
  land(30);
  commit("feat: another's, on main before"); // GitHub replaced its run too, and the tabs are built on it.
  git("push", "-q", "origin", "main");
  git("checkout", "-q", "-b", "tabs");
  commit("feat: tabs");
  commit("fix: a wrong turn");
  commit("test: the tabs");
  close("All findings are addressed.\n\nChecks: ran.");
  git("checkout", "-q", "main");
  commit("fix: someone's own");
  git(...as, "cherry-pick", "--allow-empty", "tabs~2", "tabs~1", "tabs");
  git(...as, "revert", "--no-edit", "HEAD~1");
  git("push", "-q", "origin", "main"); // GitHub replaced its run, so nothing was written of it.
  commit("fix: the landing's own");
  git("push", "-q", "origin", "main");
  land(10);
  const session = said().find((one) => one.closed).session;
  assert.deepEqual(
    said()
      .at(-1)
      .commits.map((one) => [one.title, one.session]),
    [
      ["fix: the landing's own", undefined],
      ["test: the tabs", session],
      ["feat: tabs", session],
    ],
  );
});

test("a one-commit repair of a failed batch names each session's own work, even for plain pushes", () => {
  // December 26: four waiting tips from three workers, 25 commits, then only the upgrade test.
  const carries = ["fa46186", "f402a91", "bfe87bc", "5d73491"],
    waits = carries.map((sha, i) =>
      closed(`job${i}`, 13 - i, 0, { sha, ahead: [2, 1, 1, 2][i], session: ["ci", "ci", "setup", "sidebar"][i] }),
    ),
    owners = { 1: "ci", 19: "sidebar", 20: "sidebar", 22: "ci", 23: "setup" },
    commits = Array.from({ length: 25 }, (_, i) => ({
      ...commit(`change${i}`, `fix: ${owners[i] ?? "docs"} ${i}`),
      session: owners[i],
    })),
    batch = (sha, result, minute, changes, more) =>
      push(sha, result, 17, minute, { session: undefined, sha, carries, commits: changes, ...more }),
    failed = batch("9d6d7b59f", "failed", -3, commits),
    repair = (changes) => batch("eb74dfd23", "passed", 34, changes, { since: iso(17, 0) }),
    close = closed("all", 17, 8, { sha: "eb74dfd23" }),
    shipped = (...lines) =>
      only(...waits, ...lines, close)
        .filter((one) => one.kind === "shipped")
        .map((one) => one.title)
        .sort(),
    titles = (...lines) =>
      shipped(...lines, repair([commit("eb74dfd23", "test: the upgrade test finds Git wherever it is")]));
  assert.deepEqual(titles(failed), [
    "Ci 1, and 1 more change",
    "Docs 0, and 20 more changes",
    "Setup 23",
    "Sidebar 19, and 1 more change",
  ]);
  const separate = ["The upgrade test finds Git wherever it is", "Work job0", "Work job2", "Work job3"];
  for (const other of [{ repo: "other" }, { branch: "other" }, { carries: ["unrelated"] }])
    assert.deepEqual(titles(batch("other", "failed", -3, commits, other)), separate);
  assert.deepEqual(titles(failed, push("between", "passed", 16, 59, { since: iso(16, 55) })), separate);
  const undo = [
    commit("undo", 'Revert "fix: sidebar 19"'),
    commit("undo2", 'Revert "fix: docs 0"'),
    commit("undo3", 'Revert "fix: setup 23"'),
  ];
  assert.deepEqual(shipped(failed, repair(undo)), [
    "Ci 1, and 1 more change",
    "Docs 2, and 21 more changes",
    "Sidebar 20",
  ]);
  const reverted = batch("undo", "failed", -2, [commit("undo", 'Revert "fix: sidebar 19"')]);
  const redo = repair([commit("redo", 'Revert "Revert "fix: sidebar 19""')]);
  assert.ok(shipped(failed, reverted, redo).includes("Sidebar 19, and 1 more change"));
});

test("a push that landed a rebased branch says which commits were its session's", () => {
  const { git, commit, close, said, first, folder, env, home } = project(),
    server = join(temp(), "app.git"),
    as = ["-c", "user.name=t", "-c", "user.email=t@t.test"],
    ago = (n) => String(Math.floor(Date.now() / 1000) - n * 60);
  assert.equal(spawnSync("git", ["init", "-q", "--bare", "-b", "main", server]).status, 0);
  git("remote", "add", "origin", server);
  git("push", "-q", "origin", "main");
  const land = (minutes) =>
    cli(["pushed", "passed", "--branch", "main", "--since", ago(minutes)], {
      env: { ...env, CLAUDE_CODE_SESSION_ID: "land" },
      home,
      cwd: folder,
    });
  land(30);
  git("checkout", "-q", "-b", "tabs", first);
  commit("feat: tabs");
  commit("test: the tabs");
  close("The tabs are ready.\n\nChecks: ran.");
  git("checkout", "-q", "main");
  commit("fix: the landing's own");
  git(...as, "cherry-pick", "--allow-empty", "tabs~1", "tabs");
  git("push", "-q", "origin", "main");
  land(10);
  const session = said().find((one) => one.closed).session;
  assert.deepEqual(
    said()
      .at(-1)
      .commits.map((one) => [one.title, one.session]),
    [
      ["test: the tabs", session],
      ["feat: tabs", session],
      ["fix: the landing's own", undefined],
    ],
  );
});

test("a push of more than thirty commits still tells the oldest session's work by its own commit", () => {
  const { git, commit, close, said, first, folder, env, home } = project(),
    server = join(temp(), "app.git"),
    as = ["-c", "user.name=t", "-c", "user.email=t@t.test"];
  assert.equal(spawnSync("git", ["init", "-q", "--bare", "-b", "main", server]).status, 0);
  git("remote", "add", "origin", server);
  git("push", "-q", "origin", "main");
  const land = (minutes) =>
    cli(["pushed", "passed", "--branch", "main", "--since", String(Math.floor(Date.now() / 1000) - minutes * 60)], {
      env: { ...env, CLAUDE_CODE_SESSION_ID: "land" },
      home,
      cwd: folder,
    });
  land(30);
  git("checkout", "-q", "-b", "tabs", first);
  commit("feat: tabs");
  close("The tabs are fixed in separate local commit abc1234.\n\nChecks: ran.");
  git("checkout", "-q", "main");
  git(...as, "merge", "-q", "--ff-only", "tabs");
  for (let i = 0; i < 31; i++) git(...as, "commit", "-q", "--allow-empty", "-m", `fix: the landing's ${i}`);
  git("push", "-q", "origin", "main");
  land(10);
  const shown = JSON.parse(cli(["--json"], { home }).stdout.split("\n")[0]);
  assert.deepEqual([shown.kind, shown.title], ["shipped", "Tabs"]);
  assert.equal(said().at(-1).commits.length, 32);
});

test("work that's live no longer says it's in a local commit", () => {
  for (const [title, says] of [
    [
      "Both type errors are fixed in separate local commit a42c740b1, directly on top of 8e6295238",
      "Both type errors are fixed",
    ],
    ["Completed the private trial for #994–996 in local commit 5b50e00ed", "Completed the private trial for #994–996"],
    [
      "Fixed the Day fixture in separate local commit bf7494ec1, directly on top of the unchanged sky commit ef2b3d77e",
      "Fixed the Day fixture",
    ],
    ["All six Opus findings are fixed in separate local commits", "All six Opus findings are fixed"],
    ["Implemented #967 locally and committed it as ef3f20b48", "Implemented #967"],
    [
      "Fixed all three display issues in local commit 763bb4d9e and sent the results to HQ",
      "Fixed all three display issues and sent the results to HQ",
    ],
    ["The list says which are in local commits", "The list says which are in local commits"],
    ["The fix is in local commit abc1234", "The fix is live"],
    ["Both fixes are in separate local commits", "Both fixes are live"],
    [
      "Home now counts work in local commits, grouped by repo",
      "Home now counts work in local commits, grouped by repo",
    ],
    [
      "Fixed the picker in local commit abc1234, preserving the drafts, and the log keeps every word",
      "Fixed the picker, preserving the drafts, and the log keeps every word",
    ],
  ])
    assert.equal(nowLive(title), says);
});

test("text written over a session's entry shows in place of its report, and a new title alone keeps it", () => {
  const home = temp(),
    dir = join(home, ".local/state/activity"),
    day = dayOf(Date.now()),
    entry = () => entriesOn(day, dir).find(({ id }) => id === "retro");
  append(
    { id: "retro", closed: true, kind: "read", title: "The retro is written", report: `${day}-retro.md`, doc: true },
    Date.now() - 1000,
    dir,
  );
  cli(["add", "read", "Retro for 12/21: found 7 things", "--id", "retro"], { home });
  assert.equal(entry().report, `${day}-retro.md`);
  cli(
    [
      "add",
      "read",
      "Retro for 12/21: agents learned 4 things",
      "--id",
      "retro",
      "--more",
      "One script starts every worker.",
    ],
    { home },
  );
  assert.deepEqual(
    [entry().title, entry().more, entry().report],
    ["Retro for 12/21: agents learned 4 things", "One script starts every worker.", ""],
  );
});
