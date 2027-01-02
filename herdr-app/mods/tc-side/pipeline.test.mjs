import { test } from "node:test";
import assert from "node:assert/strict";
import { pushesFrom } from "../../badge.mjs";
import {
  host,
  icons,
  changeShown,
  loadMod,
  find,
  text,
  theme,
  focus_handle,
  nested,
  windowOf,
} from "../../test/fake-host.mjs";
const { dress } = await loadMod("../shared/look.js"),
  { done, next: ahead, skipped } = dress(theme()).look.steps;

const NOW = Date.parse("2026-12-19T12:00:00Z"),
  MIN = 60_000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR;
const REPO = "/code/app/.git";
const session = (name, folder = `/code/${name}`, since = NOW - 5 * HOUR) => ({
  address: `t-${name}`,
  name,
  folder,
  since,
});
const folder = (checkout, more = {}) => ({
  checkout,
  repo: REPO,
  branch: "topic",
  added: null,
  removed: null,
  ahead: 0,
  made: [],
  ...more,
});
const made = (...shas) => shas.map((sha) => [sha, (NOW - HOUR) / 1000]);
const push = (sha, state, minutes, more = {}) => ({
  sha,
  branch: "main",
  title: `feat(app): add ${sha}`,
  state,
  from: "github.com/me/app",
  url: `https://ci/${sha}`,
  pushed: NOW - minutes * MIN,
  at: NOW - minutes * MIN,
  ...more,
});
const pr = (number, review, more = {}) => ({
  number,
  title: `Title ${number}`,
  branch: `pr-${number}`,
  review,
  ci: "passed",
  url: `https://pr/${number}`,
  at: NOW - number * MIN,
  ...more,
});

const { STATES, holdsOf, newsOf, pipelineRows, stepsFor, testedAgain, untold, wordsOf } =
  await loadMod("tc-side/pipeline.js");
// Each row as "whose: words", or by what it is when it's no session's. With no folders given, one session sits in the repo with nothing to show.
const told = ({
  folders = { "/code/idle": folder("/code/idle") },
  sessions = Object.keys(folders).map((f) => session(f.split("/").at(-1), f)),
  pushes = [],
  prs = [],
  repos = { [REPO]: { pushes, prs } },
}) => pipelineRows({ folders, repos }, sessions, NOW);
const whoOf = (row) => row.whose?.map((at) => at.slice(2)).join(", ") || row.name;
const rows = (state) => told(state).map((row) => `${whoOf(row)}: ${wordsOf(row)}`);

test("the worst comes first, whatever order it was found in", () => {
  assert.deepEqual(
    rows({
      folders: {
        "/code/lines": folder("/code/lines", { added: "+88", removed: "−12" }),
        "/code/ahead": folder("/code/ahead", { ahead: 2 }),
      },
      pushes: [
        push("a", "running", 1),
        push("b", "passed", 5, { branch: "other" }),
        push("c", "failed", 9, { branch: "third" }),
      ],
      prs: [pr(1, "draft"), pr(2, "open"), pr(3, "approved"), pr(4, "changes"), pr(5, "rereview")],
    }),
    [
      "Add c: CI failed",
      "Title 4: #4 changes requested",
      "Title 3: #3 approved",
      "Add a: CI running",
      "Title 5: #5 waiting on re-review",
      "Title 2: #2 in review",
      "Title 1: #1 draft",
      "ahead: 2 to push",
      "lines: +88 −12",
      "Add b: CI passed",
    ],
  );
});

test("what a stopped session has in hand is only what Git and GitHub said, and CI only of work nothing newer is over", () => {
  const holds = (at, more) =>
    holdsOf(told({ folders: { "/code/nav": folder("/code/nav", { branch: "pr-1", ...at }) }, ...more })[0]);
  assert.deepEqual(holds({ ahead: 2, sending: [1204, 11] }), ["+1,204 −11 in 2 commits to push"]);
  assert.deepEqual(
    holds({ ahead: 1, sending: null, added: "+3", lines: [3, 0], loose: true }),
    ["1 commit to push", "+3 not committed"],
    "lines it can't tell aren't said",
  );
  assert.deepEqual(
    [
      holds({}, { prs: [pr(1, "open")] }),
      holds({}, { prs: [pr(1, "approved", { ci: null })] }),
      holds({}, { prs: [pr(1, "open", { ci: "failed" })] }),
    ],
    [["#1 in review", "CI passed"], ["#1 approved"], ["#1 CI failed"]],
  );
  assert.deepEqual(
    holds({ ahead: 1, sending: [4, 0] }, { prs: [pr(1, "open")] }),
    ["+4 in 1 commit to push"],
    "CI hasn't run on that one",
  );
  // Pushed too, to a branch CI doesn't run on, or so lately that GitHub has no run of it yet: then nothing says how that one did.
  const ran = (newest) => holds({ made: made("a"), newest }, { pushes: [push("a", "passed", 5)] });
  assert.deepEqual([ran("a"), ran("b"), ran(undefined)], [["CI passed"], [], ["CI passed"]]);
  assert.deepEqual(holdsOf(null), []);
});

test("a pull request's failed CI outranks its review, and a running one only shows with no review in yet", () => {
  const state = (review, ci) => wordsOf(told({ prs: [pr(1, review, { ci })] })[0]);
  assert.deepEqual(
    [
      state("approved", "failed"),
      state("approved", "stopped"),
      state("changes", "running"),
      state("approved", "running"),
      state("open", "running"),
      state("open", null),
      state("rereview", "failed"),
      state("rereview", "running"),
    ],
    [
      "#1 CI failed",
      "#1 CI cancelled",
      "#1 changes requested",
      "#1 approved",
      "#1 CI running",
      "#1 in review",
      "#1 CI failed",
      "#1 CI running",
    ],
  );
});

test("a pull request in a state nobody here knows is a quiet row under the rest, never an error", async () => {
  const { hueName, isYours, linesOf, markOf } = await loadMod("tc-side/work.js"),
    folders = { "/code/idle": folder("/code/idle"), "/code/nav": folder("/code/nav", { branch: "pr-1", ahead: 2 }) };
  for (const review of ["queued", undefined]) {
    const all = told({ folders, prs: [pr(1, review), pr(2, "draft"), pr(3, "changes")] }),
      row = all.find(({ number, also }) => number === 1 || also.some((one) => one.number === 1)),
      own = [row, ...row.also].find(({ number }) => number === 1);
    assert.deepEqual(
      all.map((one) => [one.number, ...one.also.map(({ number }) => number)].filter(Boolean)),
      [[3], [2], [1]],
    );
    assert.deepEqual([wordsOf(own), hueName(own), isYours(own)], ["#1 status unknown", "muted", false]);
    assert.ok(markOf({ ...own, number: null }));
    assert.ok(linesOf(theme(), row, stepsFor(row)).length);
    assert.ok(stepsFor({ ...own, number: null }));
  }
});

test("a push belongs to the session that made its commit", () => {
  const folders = { "/code/nav": folder("/code/nav", { made: made("a") }), "/code/other": folder("/code/other") };
  assert.deepEqual(rows({ folders, pushes: [push("a", "running", 1), push("b", "running", 2)] }), [
    "nav: CI running",
    "Add b: CI running",
  ]);
  // Git can't say which session in a checkout it was, so each that had started by then is named.
  const at = (since) => session(`from-${since}`, "/code/nav", NOW - since * MIN);
  assert.deepEqual(rows({ folders, sessions: [at(300), at(90), at(10)], pushes: [push("a", "running", 1)] }), [
    "from-90, from-300: CI running",
  ]);
  assert.deepEqual(rows({ folders, sessions: [at(10)], pushes: [push("a", "running", 1)] }), ["Add a: CI running"]);
});

test("a passed push shows for an hour and only the newest on its branch; a failed one until a later one passes", () => {
  assert.deepEqual(rows({ pushes: [push("a", "passed", 59)] }), ["Add a: CI passed"]);
  assert.deepEqual(rows({ pushes: [push("a", "passed", 60)] }), []);
  assert.deepEqual(rows({ pushes: [push("b", "passed", 5), push("a", "passed", 9)] }), ["Add b: CI passed"]);
  assert.deepEqual(
    rows({ pushes: [push("b", "passed", 90), push("a", "failed", 95)] }),
    [],
    "fixed, though the fix is no longer shown",
  );
  assert.deepEqual(
    rows({ pushes: [push("b", "passed", 90), push("a", "failed", 95, { nightly: true })] }),
    ["Add a: CI failed"],
    "but a nightly run's failure, since a push may not run what failed there",
  );
  assert.deepEqual(rows({ pushes: [push("b", "running", 1), push("a", "failed", 9)] }), [
    "Add a: CI failed",
    "Add b: CI running",
  ]);
  assert.deepEqual(rows({ pushes: [push("b", "passed", 1, { branch: "other" }), push("a", "failed", 9)] }), [
    "Add a: CI failed",
    "Add b: CI passed",
  ]);
  assert.deepEqual(rows({ pushes: [push("a", "failed", (7 * DAY) / MIN)] }), []);
  assert.deepEqual(rows({ pushes: [push("b", "passed", 1), push("a", "running", 2)] }), [
    "Add a: CI running",
    "Add b: CI passed",
  ]);
});

test("a run cancelled because a newer push took its place isn't shown, and one cancelled on its own is", () => {
  assert.deepEqual(rows({ pushes: [push("b", "running", 1), push("a", "stopped", 2)] }), ["Add b: CI running"]);
  assert.deepEqual(rows({ pushes: [push("a", "stopped", 2)] }), ["Add a: CI cancelled"]);
});

test("a session's own fix takes the place of the push that failed", () => {
  const folders = { "/code/nav": folder("/code/nav", { made: made("b", "a") }) };
  assert.deepEqual(rows({ folders, pushes: [push("b", "running", 1), push("a", "failed", 9)] }), ["nav: CI running"]);
  assert.deepEqual(told({ folders, pushes: [push("b", "running", 1), push("a", "failed", 9)] })[0].also, []);
  // A run stopped for a newer push of someone else's is over, and so is what the session pushed before it.
  assert.deepEqual(
    rows({ folders, pushes: [push("c", "running", 1), push("b", "stopped", 5), push("a", "failed", 9)] }),
    ["Add c: CI running"],
  );
});

test("a pull request stands for its branch's pushes, and belongs to the session on that branch", () => {
  const folders = { "/code/nav": folder("/code/nav", { branch: "pr-7", made: made("a"), ahead: 2 }) };
  assert.deepEqual(rows({ folders, prs: [pr(7, "open")], pushes: [push("a", "failed", 1, { branch: "pr-7" })] }), [
    "nav: #7 in review",
  ]);
});

test("a fork's push of the same commit is its own work, not the session's that made it in the source repo", () => {
  const FORK = "/code/fork/.git",
    folders = {
      "/code/app": folder("/code/app", { made: made("a") }),
      "/code/fork": folder("/code/fork", { repo: FORK }),
    };
  const repos = { [REPO]: { pushes: [push("a", "failed", 9)] }, [FORK]: { pushes: [push("a", "passed", 5)] } };
  assert.deepEqual(rows({ folders, repos }), ["app: CI failed", "Add a: CI passed"]);
  // Each repo's own session has its own, whichever was looked in first.
  folders["/code/fork"].made = made("a");
  assert.deepEqual(rows({ folders, repos }), ["app: CI failed", "fork: CI passed"]);
  assert.deepEqual(rows({ folders, repos, sessions: [session("fork"), session("app")] }), [
    "app: CI failed",
    "fork: CI passed",
  ]);
});

test("a repo cloned through an SSH alias and by its address is one repo, so its push has the session that made it", () => {
  const folders = {
    "/code/app": folder("/code/app", { repo: "github.com/me/app", made: made("a") }),
    "/code/app2": folder("/code/app2", { repo: "work/me/app" }),
  };
  const pushes = [push("a", "failed", 9)],
    [row, ...more] = told({ folders, repos: { "github.com/me/app": { pushes }, "work/me/app": { pushes } } });
  assert.deepEqual([whoOf(row), more], ["app", []]);
  // The log hears of it once, from the one with that session, whichever GitHub answered for first.
  for (const order of [
    ["github.com/me/app", "work/me/app"],
    ["work/me/app", "github.com/me/app"],
  ]) {
    const news = newsOf(
      { folders, repos: Object.fromEntries(order.map((repo) => [repo, { pushes }])) },
      [session("app"), session("app2")],
      NOW,
    );
    assert.deepEqual(
      news.map((one) => [one.folder, one.args.at(-1)]),
      [["/code/app", "--by=app"]],
    );
  }
});

test("a branch of the same name in another repo isn't the pull request's", () => {
  const folders = {
    "/code/nav": folder("/code/nav", { branch: "pr-7" }),
    "/code/docs": folder("/code/docs", { branch: "main", repo: "/code/docs/.git" }),
  };
  const repos = { [REPO]: { prs: [] }, "/code/docs/.git": { prs: [pr(7, "open")] } };
  assert.deepEqual(rows({ folders, repos }), ["Title 7: #7 in review"]);
});

test("two sessions in one checkout share its lines and it's either's, the newest first, and nothing shows for a repo with no session", () => {
  const folders = {
    "/code/nav": folder("/code/nav", { added: "+3" }),
    "/code/nav/src": folder("/code/nav", { added: "+3" }),
  };
  assert.deepEqual(rows({ folders, sessions: [session("old", "/code/nav", 1), session("new", "/code/nav/src", 2)] }), [
    "new, old: +3",
  ]);
  assert.deepEqual(rows({ folders, sessions: [], pushes: [push("a", "failed", 1)], prs: [pr(1, "open")] }), []);
  assert.deepEqual(rows({ folders: { "/home": null, "/broken": { error: "git" } } }), [], "a folder outside git");
});

// ---- in the sidebar

test("the activity log hears of each push CI is done with and each merged pull request, oldest first, with whose it likely is", () => {
  const folders = {
      "/code/nav": folder("/code/nav", { made: made("a") }),
      "/code/menu": folder("/code/menu", { branch: "menu" }),
    },
    sessions = [session("nav"), session("menu")];
  const merged = [
    { title: "feat: the menu", about: "It opens.", branch: "menu", url: "https://pr/9", at: NOW - 90 * MIN },
    { title: "Old", branch: "x", url: "https://pr/1", at: NOW - 8 * DAY },
  ];
  const news = newsOf(
    {
      folders,
      repos: {
        [REPO]: {
          pushes: [
            push("a", "failed", 30),
            push("b", "running", 5),
            push("c", "passed", 60),
            push("d", "stopped", 70),
            push("e", "passed", 9 * 24 * 60),
          ],
          merged,
        },
        "/elsewhere": { pushes: [push("z", "failed", 1)] },
      },
    },
    sessions,
    NOW,
  );
  assert.deepEqual(
    news.map((one) => one.key),
    ["https://pr/9", "github.com/me/app c main passed", "github.com/me/app a main failed"],
  );
  const said = (args, name) =>
    args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1) ?? args[args.indexOf(name) + 1];
  assert.deepEqual(
    news.map(({ args }) => [args[0], said(args, "--by"), said(args, "--branch")]),
    [
      ["merged", "menu", "menu"],
      ["pushed", "", "main"],
      ["pushed", "nav", "main"],
    ],
  );
  assert.deepEqual(news[2].args.slice(0, 2), ["pushed", "failed"]);
  assert.deepEqual(
    [
      news[0].args[1],
      said(news[0].args, "--more"),
      said(news[0].args, "--title"),
      said(news[0].args, "--at"),
      news[0].folder,
    ],
    ["https://pr/9", "It opens.", "feat: the menu", String(NOW - 90 * MIN), "/code/nav"],
  );
});

test("a push is told again when a run fails after it passed, and when that one passes later", () => {
  const folders = { "/code/nav": folder("/code/nav") },
    told = [];
  // Twice each time, since the sidebar looks every minute.
  const look = (state, ago, more) =>
    untold(
      newsOf(
        { folders, repos: { [REPO]: { pushes: [push("a", state, 90, { at: NOW - ago * MIN, ...more })] } } },
        [session("nav")],
        NOW,
      ),
      told,
    ).map((one) => {
      told.push(one.mark);
      return `${one.args[1]} ${(NOW - Number(one.args[one.args.indexOf("--at") + 1])) / MIN}`;
    });
  const tell = (...seen) => [...look(...seen), ...look(...seen)],
    mac = { url: "https://ci/mac" },
    night = { url: "https://ci/night" };
  assert.deepEqual(
    [tell("failed", 80), tell("passed", 70), tell("failed", 60, mac), tell("passed", 50)],
    [["failed 80"], ["passed 70"], ["failed 60"], ["passed 50"]],
    "each at the time CI ended",
  );
  assert.deepEqual(
    [tell("failed", 40, night), tell("passed", 50), tell("failed", 40, night)],
    [["failed 40"], [], []],
    "a failed run GitHub's answer left out hasn't passed",
  );
  told.splice(0, told.length, "github.com/me/app a main passed", "github.com/me/app a main failed");
  assert.deepEqual([tell("failed", 60, mac), tell("passed", 50)], [[], []], "told before the run was kept");
  told.splice(0, told.length, "a passed");
  assert.deepEqual(tell("passed", 50), [], "told before the repo was");
});

const claude = { name: "Claude Code", key: "claude", agent: true };
const nav = {
  address: "t2",
  name: "nav",
  state: "live",
  status: "working",
  program: claude,
  cwd: "/code/nav",
  created_ms: 1,
};
const answer = (pushes, more = {}) => ({
  code: 0,
  stderr: "",
  stdout: JSON.stringify({
    folders: { "/code/nav": folder("/code/nav", { made: [["a", Date.now() / 1000]], ...more }) },
    repos: { [REPO]: pushes ? { pushes, prs: [] } : { error: "gh: offline" } },
  }),
});
const fresh = (sha, state) => push(sha, state, 0, { at: Date.now() });

// What the sidebar asks for besides, the pull requests to review and the cloud's sessions, gets no answer here (reviews.test.mjs and
// cloud.test.mjs have them).
const notReviews = (run) => async (command, args) =>
  /\/(reviews|cloud)\.mjs$/.test(args[0]) ? new Promise(() => {}) : run(command, args);

async function sidebar(exec, { width = 362, ...state } = {}) {
  const asked = [],
    timers = [],
    tasks = [];
  host.reset({
    props: { part: "agents" },
    sidebarWidth: width,
    terminals: [nav],
    exec: notReviews(async (command, args) => {
      asked.push(args.slice(1));
      return exec();
    }),
    ...state,
  });
  const cx = {
    new: (View, props) => nested(View, props, cx),
    focus_handle,
    timer: { every: (ms, fn) => timers.push([ms, fn]), after: (ms, fn) => timers.push([ms, fn]) },
    notify() {},
    stop_propagation() {},
    opened: [],
    open_url: (url) => cx.opened.push(url),
    sleep: () => new Promise(() => {}),
    spawn: (fn) => {
      tasks.push(fn(cx));
    },
  };
  const { default: SheetSide } = await loadMod("tc-side/main.js"),
    side = new SheetSide();
  side.init(null, cx);
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  await settle();
  return {
    side,
    cx,
    asked,
    settle,
    draw: () => side.render(cx),
    row: (id) => find(side.render(cx), id),
    minute: () => timers.findLast(([ms]) => ms === 59_500 || ms === 60_000)[1](cx),
  };
}

test("a finished turn asks for a new answer in its own folder even during another look", async () => {
  const agent = { ...nav, status: "working" };
  const { draw, asked, minute, settle } = await sidebar(() => answer([]), { terminals: [agent] });
  draw();
  await settle();
  minute();
  agent.status = "idle";
  agent.status_ms = Date.now();
  draw();
  await settle();
  assert.ok(asked.at(-1).includes(`--after=${JSON.stringify({ [agent.cwd]: agent.status_ms })}`));
});

test("a finished turn retries after an offline answer until its repo answers", async () => {
  const agent = { ...nav },
    mark = Date.now();
  let next = answer([]);
  const { draw, asked, minute, settle } = await sidebar(() => next, { terminals: [agent] });
  draw();
  await settle();
  next = answer(null);
  agent.status = "idle";
  agent.status_ms = mark;
  draw();
  await settle();
  const marked = () => asked.at(-1).includes(`--after=${JSON.stringify({ [agent.cwd]: mark })}`);
  assert.ok(marked());
  next = answer([]);
  minute();
  await settle();
  assert.ok(marked(), "offline didn't clear the turn");
  minute();
  await settle();
  assert.ok(!marked(), "success cleared it");
});

test("a title or a name that starts with a dash reaches the log as words", () => {
  const news = newsOf(
    {
      folders: { "/code/nav": folder("/code/nav") },
      repos: {
        [REPO]: {
          pushes: [{ ...push("a", "failed", 5), title: "- drop the nav" }],
          merged: [{ url: "https://pr/9", title: "-x", branch: "topic", at: NOW }],
        },
      },
    },
    [{ name: "-n", folder: "/code/nav", since: 0 }],
    NOW,
  );
  for (const { args } of news) {
    assert.ok(
      args.some((arg) => arg.startsWith("--title=-")),
      args.join(" "),
    );
    assert.ok(args.some((arg) => arg.startsWith("--by=")) && !args.includes("--by"));
  }
  assert.equal(news.length, 2);
});

test("work of a session with no row of its own has one after the agents, and a click opens the run, or the code while the work is only here", async () => {
  const { row, cx } = await sidebar(() => answer([fresh("a", "failed")]));
  assert.equal(text(row("work-push-/code/app/.git-main-a")), "Add aNav is on it\u2003CI failed on main");
  row("work-push-/code/app/.git-main-a").handlers.on_click({}, cx);
  assert.deepEqual(cx.opened, []);
  assert.match(JSON.stringify(host.ran.at(-1)), /"terminal":"t2"/, "to the session that has it");
  host.state.terminals = [{ ...nav, status: "done" }];
  row("work-push-/code/app/.git-main-a").handlers.on_click({}, cx);
  assert.deepEqual(cx.opened, ["https://ci/a"], "to the run once nobody has");

  const local = await sidebar(() => answer([], { ahead: 1 }));
  const press = (id) => find(local.row("work-to-push-/code/nav"), id).handlers.on_click({}, local.cx);
  host.state.layout = {
    id: "root",
    children: [{ id: "panel", hidden: true, children: [{ id: "panel-body", active: "files" }] }],
  };
  press("work-to-push-/code/nav");
  assert.deepEqual(host.ran.splice(0), [
    ["layout.select", { stack: "panel-body", child: "changes" }],
    ["layout.show", { id: "panel" }],
  ]);
  const { folder: at, compare, target } = changeShown();
  assert.deepEqual([at, compare, target], ["/code/nav", "unpushed", "t2"], "its commits, beside what you're on");
  press("work-to-push-/code/nav-session");
  assert.equal(windowOf(host.ran.at(-1)), "t2", "and the button at its end goes to the session");
});

test("with no agents, dropping what an earlier run found doesn't ask for a redraw in the middle of a draw", async () => {
  const found = { folders: { "/code/nav": folder("/code/nav", { added: "+3" }) }, repos: {} };
  const { side, cx, settle } = await sidebar(() => answer([]), {
    terminals: [],
    machines: [{ name: null, layout: "loading" }],
    localStorage: { pipeline: JSON.stringify(found) },
  });
  let drawing = false,
    asked = 0;
  cx.notify = () => {
    if (drawing) throw new Error("cx.notify() is not allowed during the render phase");
    asked++;
  };
  host.state.machines = [{ name: null, layout: "ready" }];
  const errors = [],
    { spawn } = cx;
  cx.spawn = (fn) => spawn((cx) => Promise.resolve(fn(cx)).catch((err) => errors.push(err.message)));
  drawing = true;
  side.render(cx);
  drawing = false;
  await settle();
  assert.deepEqual([errors, asked > 0], [[], true]);
});

test("lines that were only added or removed wait for the sidebar's next draw, and not for long, and anything else shows at once", async () => {
  let at = { added: "+3", made: [] };
  const { side, cx, draw, minute, settle } = await sidebar(() => answer([], at)),
    waits = [],
    { after } = cx.timer;
  cx.timer.after = (ms, fn) => (waits.push([ms, fn]), after(ms, fn));
  await settle();
  draw();
  // Of its own, since the activity log is read meanwhile too.
  const asked = () =>
    ["the work on GitHub", "the lines agents changed"]
      .map((why) => globalThis.tcStood.tally.get(`asked for by ${why}`)?.[0] ?? 0)
      .reduce((sum, n) => sum + n, 0);
  let before = 0;
  const since = () => asked() - before;
  const look = async (more) => {
    at = { made: [], ...more };
    [before, waits.length] = [asked(), 0];
    minute();
    await settle();
    return since();
  };
  const added = () => side.sections.pipeline.folders["/code/nav"].added,
    over = () => waits.splice(0).forEach(([, fn]) => fn(cx));
  assert.equal(await look({ added: "+4" }), 0, "a line more");
  assert.equal(added(), "+4", "whatever draws next has it");
  assert.ok(waits.length && waits.every(([ms]) => ms <= 20_000));
  over();
  assert.equal(since(), 1, "nothing else drew it");
  assert.equal(await look({ added: "+5" }), 0);
  draw();
  over();
  assert.equal(since(), 0, "the sidebar drew meanwhile, which showed it");
  assert.equal(await look({ added: "+6", ahead: 1 }), 1, "a commit to push");
  assert.equal(await look({ ahead: 1 }), 1, "and its last line, whose count goes");
});

// The words of the card that resting on a row opens, which are only there while the pointer is.
const rest = ({ side, row, cx }, id) => {
  row(`row-${id}`).handlers.on_hover(true, cx);
  for (const { cards } of [side.sections, side.agents]) cards.warm = Boolean(cards.on);
  return row(`${id}-inside`);
};
test("a row's steps fill up to the one it's at, and none is done that nothing says is", () => {
  const drawn = (row, more) =>
    stepsFor(row, more)
      .map(({ at }) => ({ done: "✓", now: "●", next: "○", skipped: "–" })[at])
      .join("");
  const at = (state, more = {}, known) => drawn({ state, ...more }, known);
  assert.deepEqual(
    ["lines", "push", "running", "failed", "stopped", "passed"].map((state) => at(state)),
    ["–●––○", "–●––○", "–✓––●", "–✓––●", "–✓––●", "–✓––●"],
  );
  for (const state of ["passed", "checking", "failed", "stopped", "unrun"])
    assert.equal(at(state, { main: true }), "–✓––✓", `live, whatever CI says: ${state}`);
  const pr = (state, ci = "passed") => at(state, { number: 7, ci });
  assert.deepEqual(
    ["running", "failed", "draft", "open", "changes", "rereview", "approved"].map((state) =>
      pr(state, state === "running" || state === "failed" ? state : "passed"),
    ),
    ["–✓●–○", "–✓●–○", "–✓●–○", "–✓●–○", "–✓●–○", "–✓●–○", "–✓✓–●"],
  );
  assert.equal(at("running", {}, { plan: true }), "✓✓––●");
});

test("what a session says of itself counts unless GitHub says something worse, or later", () => {
  const drawn = (row, more) =>
    stepsFor(row, more)
      ?.map(({ at }) => ({ done: "✓", now: "●", next: "○", skipped: "–" })[at])
      .join("");
  assert.equal(drawn({ state: "lines" }, { label: "build,review" }), "–✓●–○");
  assert.equal(
    drawn({ state: "failed" }, { label: "build,review" }),
    "–✓●–○",
    "a run on its own branch doesn't take it off its step",
  );
  assert.equal(
    drawn({ state: "changes", number: 7 }, { label: "build,review,uat" }),
    "–✓●–○",
    "but someone who asked for changes does",
  );
  assert.equal(drawn({ state: "open", number: 7 }, { label: "plan" }), "✓✓●–○", "it named that step and is past it");
  assert.equal(
    drawn({ state: "checking", main: true }, { label: "build,review" }),
    "–✓✓–✓",
    "pushed and live is shipped",
  );
  assert.equal(drawn(null, { plan: true }), "●○––○");
  assert.equal(drawn(null, { plan: true, shipped: { live: "passed" } }), "✓✓––✓");
  assert.equal(drawn(null, { shipped: { live: "merged" } }), "–✓––✓");
  assert.equal(drawn(null, { shipped: {} }), "––––✓", "one written by hand says only that it shipped");
  assert.equal(drawn(null, { label: "plan,build,review,uat", shipped: { live: "passed" } }), "✓✓✓✓✓");
  assert.equal(drawn(null, { plan: true, settled: true }), undefined, "a finished write-up is no plan under way");
  assert.equal(drawn(null, { plan: true, settled: true, label: "build" }), "✓●––○");
  assert.equal(drawn({ state: "lines" }, { plan: true, settled: true }), "✓●––○");
  assert.equal(drawn(null), undefined, "nothing is known, so there's no bar");
});

test("while GitHub can't be asked, what it said last stays beside the new counts", async () => {
  let says = answer([fresh("a", "failed")]);
  const page = await sidebar(() => says),
    { row, minute, settle } = page;
  says = answer(null, { added: "+9" });
  minute();
  await settle();
  assert.equal(text(row("work-push-/code/app/.git-main-a")), "Add aNav is on it\u2003CI failed on main");
  assert.match(text(rest(page, "work-push-/code/app/.git-main-a")), /\+9not committed/);
});

test("each piece of news is told once, told again when that failed, and not at all without the log", async () => {
  let code = 1;
  const there = { readTextFile: async (path) => (path.endsWith("/.local/bin/activity") ? "#!" : null) },
    calls = [];
  const exec = async (_command, args) =>
    args[1] === "--pipeline"
      ? answer([fresh("a", "passed"), fresh("b", "running")])
      : (calls.push(args.slice(1, 3)), { code, stdout: "", stderr: "later" });
  const { minute, settle, side } = await sidebar(null, { ...there, exec }),
    look = async () => {
      calls.length = 0;
      minute();
      for (let i = 0; i < 8; i++) await settle();
      return calls;
    };
  assert.deepEqual(await look(), [["pushed", "passed"]]);
  code = 0;
  assert.equal((await look()).length, 1);
  assert.deepEqual(await look(), []);
  assert.ok(side);
  const without = [],
    other = await sidebar(null, {
      exec: notReviews(async (_c, args) => {
        without.push(args[1]);
        return answer([fresh("a", "passed")]);
      }),
    });
  other.minute();
  for (let i = 0; i < 8; i++) await other.settle();
  assert.deepEqual(without, ["--pipeline", "--pipeline"]);
});

test("the log hears of one commit again when it reaches another branch or another repo", async () => {
  const at = Date.now(),
    topic = { ...fresh("a", "passed"), branch: "topic" },
    main = fresh("a", "passed"),
    calls = [];
  const fork = { ...nav, address: "t3", name: "fork", cwd: "/code/fork" };
  let pushes = [topic],
    forked = [];
  const says = () => ({
    code: 0,
    stderr: "",
    stdout: JSON.stringify({
      folders: { "/code/nav": folder("/code/nav"), "/code/fork": folder("/code/fork", { repo: "/code/fork/.git" }) },
      repos: { [REPO]: { pushes }, "/code/fork/.git": { pushes: forked } },
    }),
  });
  const exec = async (_command, args, { cwd } = {}) => {
    if (args[1] === "--pipeline") return says();
    calls.push(`${cwd} ${args[args.indexOf("--branch") + 1]}`);
    return { code: 0, stdout: "", stderr: "" };
  };
  // What a sidebar from before this kept: a commit and its state, with no repo or branch.
  const { minute, settle } = await sidebar(null, {
    terminals: [nav, fork],
    readTextFile: async (path) => (path.endsWith("/.local/bin/activity") ? "#!" : null),
    exec,
    localStorage: { "pipeline.told": JSON.stringify(["old passed"]) },
  });
  const look = async () => {
    calls.length = 0;
    minute();
    for (let i = 0; i < 12; i++) await settle();
    return [...calls];
  };
  await look();
  assert.deepEqual(await look(), [], "told once");
  pushes = [main, topic];
  assert.deepEqual(await look(), ["/code/nav main"], "the branch's result doesn't use up the main one's");
  forked = [{ ...main, from: "github.com/you/app" }];
  assert.deepEqual(await look(), ["/code/fork main"]);
  assert.deepEqual(await look(), []);
  // In a fork's checkout GitHub can list the source's pushes, which were told already, or are by the source's own.
  forked = [main, { ...fresh("b", "failed") }];
  pushes = [main, fresh("b", "failed")];
  assert.deepEqual(await look(), ["/code/nav main"], "one push is told once, however many list it");
  host.state.terminals = [fork];
  assert.deepEqual(await look(), [], "nor again once the source's agent is gone");
  host.state.terminals = [nav, fork];
  pushes = [{ ...fresh("old", "passed"), at }];
  assert.deepEqual(await look(), [], "nor is a week of old news told again");
});

test("only the last failure on a branch that's no open session's shows, and none on a branch only tried out", () => {
  const names = (...pushes) => told({ pushes }).map((row) => row.name);
  assert.deepEqual(names(push("b", "failed", 1), push("a", "failed", 9)), ["Add b"]);
  assert.deepEqual(names(push("b", "failed", 1), push("a", "failed", 9, { branch: "other" })), ["Add b", "Add a"]);
  assert.deepEqual(names(push("a", "failed", 1, { branch: "timing", away: true })), []);
  const own = told({
    folders: { "/code/nav": folder("/code/nav", { made: made("a") }) },
    pushes: [push("a", "failed", 1, { branch: "timing", away: true })],
  });
  assert.equal(own[0].state, "failed", "the session that pushed it is still here, so it's its to know");
});

test("a failure you dismissed is off the list for that run only, and takes the older ones on its branch with it", async () => {
  host.reset({ shared: { "tc.failures": { "https://ci/b": { at: NOW, dismissed: true } } } });
  const names = (...pushes) => told({ pushes }).map((row) => row.name);
  assert.deepEqual(names(push("b", "failed", 1), push("a", "failed", 9)), []);
  assert.deepEqual(names(push("c", "failed", 0), push("b", "failed", 1)), ["Add c"], "a newer run is news");
  const folders = { "/code/nav": folder("/code/nav", { made: made("a", "b") }) };
  assert.deepEqual(
    told({ folders, pushes: [push("b", "failed", 1), push("a", "failed", 9)] }),
    [],
    "an open session's too",
  );
  host.reset({ shared: { "tc.failures": { "https://ci/run-1": { at: NOW, dismissed: true } } } });
  const prs = [pr(1, "open", { ci: "failed", run: "https://ci/run-1" })];
  assert.deepEqual(told({ prs }).map(wordsOf), ["#1 in review"], "a pull request goes back to its review");
  host.reset();
  assert.deepEqual(told({ prs }).map(wordsOf), ["#1 CI failed"]);
});

test("dismissing one pull request's failure hides no later one of a check with one page for all of them", async () => {
  host.reset();
  const { dismiss } = await loadMod("../shared/failures.js"),
    at = (sha, more) => told({ prs: [pr(1, "open", { ci: "failed", sha, ...more })] })[0],
    cx = { timer: { after() {} } };
  for (const page of [{ run: "https://checks.example/pr/1" }, {}]) {
    const first = at("a1", page);
    assert.equal(first.failure.url, page.run ?? first.url, "it opens the page itself");
    dismiss(first.failure, cx);
    host.state.shared["tc.failures"][first.failure.runs[0]].fresh = false; // Undo is over.
    assert.equal(wordsOf(at("a1", page)), "#1 in review");
    assert.equal(wordsOf(at("b2", page)), "#1 CI failed", "after another push it's news");
  }
});

test("the failed runs with a newer push of their branch in CI are told", () => {
  const pushes = [
    push("d", "failed", 0, { branch: "other" }),
    push("c", "running", 1),
    push("b", "failed", 2, { branch: "other" }),
    push("a", "failed", 3),
  ];
  assert.deepEqual(testedAgain({ repos: { app: { pushes } } }), ["https://ci/a"]);
  assert.deepEqual(testedAgain({}), []);
});

const run = (headSha, workflowName, status, conclusion, minutes = 1) => ({
  headSha,
  headBranch: "main",
  workflowName,
  status,
  conclusion,
  displayTitle: `add ${headSha}`,
  url: `https://github.com/me/app/actions/runs/${headSha}-${workflowName}`,
  createdAt: new Date(NOW - minutes * MIN).toISOString(),
  updatedAt: new Date(NOW).toISOString(),
});

for (const own of [false, true]) {
  test(`a Windows pass leaves the Mac failure and its link ${own ? "in the same checkout" : "without a checkout"}`, () => {
    const windows = { ...run("a", "check", "completed", "failure", 5), where: ["Windows"] },
      mac = { ...run("a", "mac", "completed", "failure", 5), where: ["Mac"] },
      fixed = run("b", "check", "completed", "success"),
      folders = own ? { "/code/nav": folder("/code/nav", { made: made("b", "a") }) } : undefined,
      [row] = told({ folders, pushes: pushesFrom([fixed, windows, mac]) });
    assert.equal(wordsOf(row), "CI failed on Mac");
    assert.equal(row.url, mac.url);
    assert.deepEqual(row.failure.runs, [mac.url]);
    assert.equal(row.failure.url, mac.url);
    assert.deepEqual(row.failure.where, ["Mac"]);
  });

  test(`a newer failure replaces only its own workflow ${own ? "in the same checkout" : "without a checkout"}`, () => {
    const newer = run("b", "linux", "completed", "failure"),
      older = run("a", "linux", "completed", "failure", 5),
      other = run("a", "docs", "completed", "failure", 5),
      folders = own ? { "/code/nav": folder("/code/nav", { made: made("b", "a") }) } : undefined,
      pushes = pushesFrom([newer, older, other]),
      failures = () => told({ folders, pushes }).flatMap((row) => [row, ...row.also].map((one) => one.failure.url));
    assert.deepEqual(failures(), [newer.url, other.url]);
    host.reset({ shared: { "tc.failures": { [newer.url]: { at: NOW, dismissed: true } } } });
    assert.deepEqual(failures(), [other.url]);
    host.reset();
  });
}

test("a nightly failure on the same commit doesn't keep a fixed workflow red", () => {
  const windows = { ...run("a", "check", "completed", "failure", 5), where: ["Windows"] },
    mac = { ...run("a", "mac", "completed", "failure", 4), nightly: true },
    pushes = pushesFrom([run("b", "check", "completed", "success"), run("b", "mac", "queued", null), windows, mac]),
    [row] = told({ pushes });
  assert.equal(row.failure.url, mac.url);
  assert.equal(row.failure.where, undefined, "the nightly job didn't name a system");
  assert.equal(row.failure.testing, true);
  assert.deepEqual(testedAgain({ repos: { app: { pushes } } }), [mac.url]);
});

test("a newer check clears its failure even while mac queues, and only a running check keeps it under test", () => {
  const failed = run("e0e4c2219", "check", "completed", "failure", 5),
    mac = run("fa6f6b86e", "mac", "queued", null);
  const seen = (...runs) => {
    const pushes = pushesFrom([...runs, failed]);
    return [
      told({ pushes }).flatMap((row) => (row.failure ? [row.failure.testing] : [])),
      testedAgain({ repos: { app: { pushes } } }),
    ];
  };
  assert.deepEqual(seen(mac, run("fa6f6b86e", "check", "in_progress", null)), [[true], [failed.url]]);
  assert.deepEqual(seen(mac, run("fa6f6b86e", "check", "completed", "success")), [[], []]);
  assert.deepEqual(seen(mac), [[false], []]);
  assert.deepEqual(seen(run("fa6f6b86e", "mac", "completed", "success")), [[false], []]);
});

test("a failure knows its run, its folder here, and whether a newer push is being tested", () => {
  const [row] = told({
    folders: { "/code/idle": folder("/code/idle", { main: "/code/app", branch: "x" }) },
    pushes: [push("b", "running", 1), push("a", "failed", 9, { main: true, where: ["Windows"] })],
  }).filter(({ failure }) => failure);
  const { url, repo, folder: at, branch, main, testing, where } = row.failure;
  assert.deepEqual(
    [url, repo, at, branch, main, testing, where],
    ["https://ci/a", "app", "/code/app", "main", true, true, ["Windows"]],
  );
  const [one] = told({ prs: [pr(1, "open", { ci: "failed", run: "https://ci/run-1" })] });
  assert.deepEqual([one.failure.url, one.failure.number, one.failure.main], ["https://ci/run-1", 1, false]);
});

test("only the Failed heading has the crossed circle, including for cancelled runs", async () => {
  for (const state of ["failed", "stopped"]) {
    const { row } = await sidebar(() => answer([fresh("a", state)]));
    assert.ok(icons(row("section-pushes")).includes("circle-x.svg"));
    assert.ok(!icons(row("work-push-/code/app/.git-main-a")).includes("circle-x.svg"));
  }
});

test("a right click on a failed push offers what its row does, with Dismiss gone once it's dismissed", async () => {
  const { row, cx } = await sidebar(() => answer([fresh("a", "failed")])),
    id = "work-push-/code/app/.git-main-a",
    offers = () => {
      row(id).handlers["on_mouse_down right"]({ position: { x: 90, y: 400 } }, cx);
      const { tab, target } = host.ran.at(-1)[1].props;
      return [tab, target.stays, target.failure.url];
    },
    [, , url] = offers();
  assert.deepEqual(offers(), ["failure", false, url]);
  const { dismiss } = await import("../../shared/failures.js");
  dismiss(host.ran.at(-1)[1].props.target.failure, cx);
  assert.deepEqual(offers(), ["failure", true, url], "its row has Undo then");
});

test("a session that closed is still named as the one that pushed it", async () => {
  const { row, minute, settle } = await sidebar(() => answer([fresh("a", "failed")])),
    id = "work-push-/code/app/.git-main-a";
  text(row(id));
  host.state.terminals = [{ ...nav, address: "t3", name: "docs" }];
  minute();
  await settle();
  const all = JSON.parse(localStorage.getItem("work.pushed"));
  assert.deepEqual(all, [["push-/code/app/.git-main-a", "nav"]]);
});

test("a folder git can't read this time keeps its counts and its repo's rows", async () => {
  let says = answer([fresh("a", "failed")], { added: "+3" });
  const page = await sidebar(() => says),
    { minute, settle } = page;
  says = {
    code: 0,
    stderr: "",
    stdout: JSON.stringify({ folders: { "/code/nav": { error: "index.lock" } }, repos: {} }),
  };
  minute();
  await settle();
  assert.match(text(rest(page, "work-push-/code/app/.git-main-a")), /\+3not committed/);
});

test("a failed push still shows after one GitHub had no machine for, until one passes", () => {
  const folders = { "/code/nav": folder("/code/nav", { made: made("c", "b", "a") }) },
    on = (...pushes) => told({ folders, pushes }).map((row) => [row, ...row.also].map((one) => wordsOf(one)));
  const [c, b, a] = [
    push("c", "unrun", 1, { main: true, where: ["Mac"] }),
    push("b", "unrun", 5, { main: true }),
    push("a", "failed", 9, { main: true, where: ["Windows"] }),
  ];
  assert.deepEqual(on(c, a), [["CI failed on Windows", "GitHub had no Mac for CI"]]);
  assert.deepEqual(
    on(c, b, a),
    [["CI failed on Windows", "GitHub had no Mac for CI"]],
    "and only the newest of those with no machine",
  );
  assert.deepEqual(on({ ...c, state: "passed" }, b, a), [["CI passed"]]);
});

test("a failed push that's no open session's still shows behind one a newer push took the place of", () => {
  const pushes = [
    push("c", "unrun", 1, { main: true }),
    push("b", "stopped", 5, { main: true }),
    push("a", "failed", 9, { main: true }),
  ];
  assert.deepEqual(
    told({ pushes }).map((row) => [row.name, wordsOf(row)]),
    [
      ["Add a", "CI failed"],
      ["Add c", "GitHub had no machine for CI"],
    ],
  );
});

test("a session's push that a newer one took the place of has still shipped, quietly", () => {
  const folders = { "/code/nav": folder("/code/nav", { made: made("b") }) },
    mine = push("b", "stopped", 5, { main: true });
  for (const state of ["running", "failed"]) {
    const row = told({ folders, pushes: [push("c", state, 1, { main: true }), mine] }).find(
      (one) => whoOf(one) === "nav",
    );
    assert.deepEqual(
      [wordsOf(row), Boolean(STATES.find(({ id }) => id === row.state).loud)],
      ["CI went to a newer push", false],
    );
    const last = stepsFor(row).at(-1);
    assert.deepEqual([last.at, last.ci.state, last.ci.says], ["done", "unrun", "CI went to a newer push"]);
  }
  const both = { "/code/nav": folder("/code/nav", { made: made("b", "a") }) },
    failed = push("a", "failed", 9, { main: true });
  assert.ok(
    rows({ folders: both, pushes: [push("c", "unrun", 1, { main: true }), mine, failed] }).includes("nav: CI failed"),
    "and a failure before it still shows",
  );
  assert.deepEqual(
    told({ folders, pushes: [mine] }).map(wordsOf),
    ["CI cancelled"],
    "cancelled on its own is still said out loud",
  );
});

test("an answer counts as new only when GitHub could be asked, or never could", async () => {
  const offline = JSON.parse(answer([]).stdout);
  for (const repo of Object.keys(offline.repos)) offline.repos[repo] = { error: "offline" };
  let said = { code: 0, stdout: JSON.stringify(offline), stderr: "" };
  const { side, minute, settle } = await sidebar(() => said),
    { pipeline } = side.sections;
  await settle();
  assert.ok(pipeline.answered, "one never answered for, like a repo kept elsewhere, holds nothing back");
  said = answer([]);
  minute();
  await settle();
  pipeline.answered = 0;
  said = { code: 0, stdout: JSON.stringify(offline), stderr: "" };
  minute();
  await settle();
  assert.equal(pipeline.answered, 0);
  said = answer([]);
  minute();
  await settle();
  assert.ok(pipeline.answered);
});

test("news of a repo nobody could ask for a while says so, also beside one that can't be asked", async () => {
  const { Pipeline } = await loadMod("tc-side/pipeline.js"),
    look = Pipeline.prototype.lapsedIn.bind({}),
    [ok, off] = [{ prs: [] }, { error: "signed out" }];
  assert.equal(look({ a: ok, b: off }, 0), true, "the first look can't tell since when");
  assert.equal(look({ a: ok, b: off }, 30_000), false);
  assert.equal(look({ a: ok, b: off }, 3 * 3_600_000), true, "nobody looked for hours");
  assert.equal(look({ a: ok, b: off }, 3 * 3_600_000 + 30_000), false);
  assert.equal(look({ a: ok, b: ok }, 3 * 3_600_000 + 60_000), true, "b can be asked again");
  assert.equal(look({ a: ok, b: ok }, 3 * 3_600_000 + 90_000), false);
});

// Every draw of the sidebar asks for the work, and working it out each time was much of what a draw took (December 2026).
test("the work is worked out again only once something it's made from has changed", async () => {
  host.reset();
  const { Pipeline } = await loadMod("tc-side/pipeline.js"),
    { dismiss } = await loadMod("../shared/failures.js"),
    cx = { timer: { after() {} } },
    at = (name) => ({
      address: `t-${name}`,
      name,
      cwd: `/code/${name}`,
      state: "live",
      program: { agent: true },
      created_ms: 0,
    }),
    own = [],
    pipeline = new Pipeline(
      cx,
      false,
      (k) => k.name,
      undefined,
      () => [...own],
    );
  let now = NOW;
  const said = () => pipeline.rows(now).map(wordsOf),
    changes = (what, says) => {
      const was = pipeline.rows(now);
      assert.equal(pipeline.rows(now + 1), was, `kept before ${what}`);
      what();
      assert.notEqual(pipeline.rows(now), was, String(what));
      assert.deepEqual(said(), says, String(what));
    };
  host.state.terminals = [at("a")];
  pipeline.found = {
    folders: { "/code/a": folder("/code/a", { branch: "pr-1" }) },
    repos: { [REPO]: { pushes: [], merged: [], prs: [pr(1, "open", { ci: "failed", run: "https://ci/1" })] } },
  };
  changes(
    () => own.push({ ...pr(7, "open"), repo: "me/shop", url: "https://github.com/me/shop/pull/7" }),
    ["#1 CI failed", "#7 in review"],
  );
  changes(() => dismiss(pipeline.rows(now)[0].failure, cx), ["#1 in review", "#7 in review"]);
  changes(() => (host.state.terminals = [at("a"), { ...at("b"), cwd: "/code/a" }]), ["#1 in review", "#7 in review"]);
  assert.deepEqual(pipeline.rows(now)[0].whose.toSorted(), ["t-a", "t-b"]);
  changes(() => (now += MIN), ["#1 in review", "#7 in review"]);
  changes(() => (pipeline.found = { folders: {}, repos: {} }), ["#7 in review"]);
});

// A sidebar whose pull requests are `prs`, in repos named like GitHub's, over looks a minute apart. `at` is the time it is.
const SHOP = "example.com/me/shop",
  HIDDEN_FILE = "/herdr-hidden-repos.json";
async function working(
  t,
  { cloud = [], hidden = null, parked = null, prs = { [SHOP]: [pr(1, "draft")] }, terminals = [nav], own = [] } = {},
) {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const files = new Map(hidden ? [["hidden", hidden]] : []),
    isList = (path) => path.replace(/\\/g, "/").endsWith(HIDDEN_FILE),
    said = { offline: false, unread: false },
    looks = [];
  if (parked) files.set("parked", JSON.stringify(parked));
  const known = {},
    roots = { "/code/nav": SHOP, "/code/shop": SHOP, "/code/billing": "example.com/me/billing" };
  const rootsOf = (one) => (one in known ? known[one] : roots[one]);
  const page = await sidebar(null, {
    terminals,
    readTextFile: async (path) =>
      path.endsWith("/.config/tc/parked.json")
        ? (files.get("parked") ?? null)
        : isList(path)
          ? (files.get("hidden") ?? null)
          : null,
    writeTextFile: async (path, text, was) => {
      assert.ok(isList(path), path);
      assert.equal(was, files.get("hidden") ?? null);
      files.set("hidden", text);
    },
    exec: async (_command, args) => {
      if (/reviews\.mjs$/.test(args[0]))
        return {
          code: 0,
          stderr: "",
          stdout: JSON.stringify({ hosts: { "example.com": { total: 0, reviews: [], own } } }),
        };
      if (/cloud\.mjs$/.test(args[0])) return { code: 0, stderr: "", stdout: JSON.stringify({ sessions: cloud }) };
      if (args[1] !== "--pipeline") return new Promise(() => {});
      const folders = args.slice(2);
      looks.push(folders);
      return {
        code: 0,
        stderr: "",
        stdout: JSON.stringify({
          folders: Object.fromEntries(
            folders.map((one) => [
              one,
              said.unread
                ? { error: "git: busy" }
                : folder(one, {
                    repo: rootsOf(one),
                    root: one === "/code/nav" ? "/code/shop" : one,
                  }),
            ]),
          ),
          repos: Object.fromEntries(
            folders.map((one) => [
              rootsOf(one),
              said.offline ? { error: "gh: offline" } : { pushes: [], prs: prs[rootsOf(one)] ?? [], merged: [] },
            ]),
          ),
        }),
      };
    },
  });
  const settles = async () => {
    for (let i = 0; i < 8; i++) await page.settle();
  };
  const later = async (ms) => {
    t.mock.timers.setTime(Date.now() + ms);
    page.minute();
    await settles();
  };
  await later(MIN);
  return {
    ...page,
    files,
    said,
    looks,
    known,
    later,
    settles,
    has: (repo = SHOP, number = 1) => Boolean(page.row(`work-pr-${repo}-${number}`)),
  };
}
const leaves = () => void (host.state.terminals = []);

test("parked pulls from both lists stay below the count until the next push, even across a bad file", async (t) => {
  const sha = "a".repeat(40),
    why = "Wait for translations";
  const make = (n) =>
    pr(n, "changes", { repo: SHOP, url: `https://${SHOP}/pull/${n}`, sha, ci: "failed", run: `https://ci/${n}` });
  const here = make(1),
    away = make(2);
  const { side, row, later, files } = await working(t, {
    prs: { [SHOP]: [here, pr(3, "draft")] },
    own: [away],
    parked: [here, away].map(({ url }) => ({ pr: url, sha, why })),
  });
  const home = () => {
    row("section-prs");
    return side.sections.forHome([]);
  };
  assert.equal(text(row("section-prs")), "Your PRs1");
  assert.deepEqual(
    home().map((one) => one.number),
    [3, 1, 2],
  );
  assert.match(text(row(`work-pr-${SHOP}-1`)), /parked: Wait for translations/);
  for (const one of home().slice(1)) {
    assert.match(one.says, /parked.*Wait for translations/);
    assert.equal(one.hue, "muted");
    assert.ok(!one.failure);
  }
  assert.equal(side.sections.work.failures().length, 0);
  files.set("parked", "[{}]");
  await later(MIN);
  assert.equal(text(row("section-prs")), "Your PRs1");
  here.sha = "b".repeat(40);
  await later(MIN);
  assert.equal(text(row("section-prs")), "Your PRs2");
  assert.equal(home()[0].failure.url, here.run);
  files.delete("parked");
  await later(MIN);
  assert.equal(text(row("section-prs")), "Your PRs3");
});

test("your open pull request stays after a week away, when the checkout is no longer polled", async (t) => {
  const one = pr(1, "open", { repo: SHOP, url: `https://${SHOP}/pull/1` });
  const { has, later, looks, side } = await working(t, { own: [one], prs: { [SHOP]: [one] } });
  assert.ok(has());
  leaves();
  await later(6 * DAY);
  assert.ok(has());
  const before = looks.length;
  await later(2 * DAY);
  assert.equal(looks.length, before);
  assert.ok(has(), "still open on GitHub after eight days away");
  assert.deepEqual(
    side.sections.forHome([]).map((row) => row.url),
    [one.url],
  );
});

test("without a checkout, keep old ready PRs and drafts active in the last quarter, except in hidden repos", async (t) => {
  const other = "example.com/me/library";
  const own = [
    pr(1, "draft", { at: NOW - 90 * DAY }),
    pr(2, "draft", { at: NOW - 89 * DAY }),
    pr(3, "open", { at: NOW - 730 * DAY, ci: "failed" }),
  ].map((one) => ({ ...one, repo: SHOP, url: `https://${SHOP}/pull/${one.number}` }));
  own.push({ ...own[1], repo: other, url: `https://${other}/pull/2` });
  const { has, side } = await working(t, { own, terminals: [], hidden: '["library"]' });
  assert.deepEqual([has(), has(SHOP, 2), has(SHOP, 3), has(other, 2)], [false, true, true, false]);
  assert.deepEqual(
    side.sections.forHome([]).map(({ number }) => number),
    [2, 3],
    "the last updated first, though the older one failed",
  );
  assert.deepEqual(side.sections.work.failures(), [], "no folder to send a fix to");
});

test("a PR on a session's row stays there alone, even with an SSH alias and different case", async (t) => {
  const one = pr(1, "open", { branch: "topic", url: "https://git.example.org/Me/Shop/pull/1" });
  const { side } = await working(t, {
    prs: { [SHOP]: [one] },
    own: [{ ...one, repo: "git.example.org/me/shop", url: one.url.toLowerCase() }],
  });
  side.sections.work.look(new Set([nav.address]));
  assert.deepEqual(side.sections.work.loose, []);
  assert.equal(side.sections.work.of(nav).row.number, 1);
  assert.deepEqual(side.sections.forHome([nav]), []);
});

test("the checkout's own list stays for seven days after its last session ends", async (t) => {
  const { has, later, looks } = await working(t);
  assert.ok(has());
  leaves();
  assert.ok(has(), "at once, before anyone asks again");
  await later(MIN);
  assert.ok(has());
  assert.deepEqual(looks.at(-1), ["/code/shop"], "from the folder that stays, since a worktree goes with its work");
  await later(6 * DAY);
  assert.ok(has());
  await later(DAY);
  assert.equal(has(), false);
});

test("a repo nobody is in is asked about every five minutes, and stays as it was between and while GitHub can't be asked", async (t) => {
  const { has, later, looks, said } = await working(t);
  leaves();
  said.unread = true;
  await later(MIN);
  assert.ok(has(), "also when the first look since then finds nothing out");
  said.unread = false;
  await later(5 * MIN);
  const { length } = looks;
  for (let i = 0; i < 4; i++) await later(MIN);
  assert.equal(looks.length, length);
  assert.ok(has());
  said.offline = true;
  await later(MIN);
  assert.equal(looks.length, length + 1);
  assert.ok(has());
  Object.assign(said, { offline: false, unread: true });
  await later(5 * MIN);
  assert.ok(has(), "nor while git can't read its folder");
});

test("being asked about a quiet repo again says nothing of the work of the sessions here", async (t) => {
  const pay = { ...nav, address: "t-pay", cwd: "/code/billing" },
    { later, looks, side } = await working(t, { terminals: [nav, pay] });
  host.state.terminals = [pay];
  for (let i = 0; i < 7; i++) {
    await later(MIN);
    assert.equal(side.sections.pipeline.lapsed, false);
  }
  assert.ok(looks.at(-1).length === 1 && looks.slice(-6).some((folders) => folders.length === 2));
});

test("a failed pull request of a repo nobody is in says so, and can be given to a session in the folder that stays", async (t) => {
  const { later, row, side } = await working(t, {
    prs: { [SHOP]: [pr(3, "draft", { ci: "failed", run: "https://ci/3" })] },
  });
  leaves();
  await later(MIN);
  assert.match(text(row(`work-pr-${SHOP}-3`)), /CI failed/);
  assert.equal(side.sections.work.failures()[0].folder, "/code/shop");
});

test("a session in the cloud alone keeps its repo's pull requests, until seven days after it last pushed", async (t) => {
  const one = {
    id: "c1",
    name: "tidy-cart",
    repo: { host: "example.com", owner: "Me", repo: "shop" },
    started: NOW,
    push: { at: NOW + 3 * DAY, title: "fix: the cart", url: "https://example.com/c" },
  };
  const { has, later } = await working(t, { cloud: [one] });
  leaves();
  await later(4 * DAY);
  await later(5 * DAY);
  assert.ok(has(), "nine days after the last session here");
  await later(2 * DAY);
  assert.equal(has(), false);
});

test("hidden repos leave no line or empty section and Your PRs opens the restore menu", async (t) => {
  const billing = "example.com/me/billing",
    prs = { [SHOP]: [pr(1, "draft")], [billing]: [pr(2, "draft")] },
    { cx, files, has, later, looks, row, settles, side } = await working(t, {
      hidden: '["Billing"]',
      prs,
      terminals: [nav, { ...nav, address: "t-pay", cwd: "/code/billing" }],
    });
  assert.deepEqual([has(), has(billing, 2)], [true, false]);
  assert.equal(row("prs-hidden"), null);
  row("section-prs").handlers["on_mouse_down right"]({ position: { x: 20, y: 100 } }, cx);
  assert.equal(host.ran.at(-1)[1].props.tab, "hidden");
  assert.ok(host.ran.at(-1)[1].at);

  const { hideRepo, showRepo } = await loadMod("../shared/hidden-repos.js");
  hideRepo(SHOP);
  row("prs");
  await settles();
  assert.deepEqual(JSON.parse(files.get("hidden")), ["Billing", "me/shop"]);
  assert.equal(has(), false);
  assert.equal(row("prs-hidden"), null);
  assert.equal(row("section-prs"), null);
  const pressed = host.ran.length;
  row("sheet-agents-part").handlers["on_mouse_down right"]({ position: { x: 20, y: 300 } }, cx);
  assert.equal(host.ran[pressed][1].props.tab, "hidden", "with the section gone, an empty spot is the way back");
  assert.ok(!side.sections.cells().some(({ id }) => id === "prs"), "the folded sidebar has no cell for that alone");
  showRepo("Billing");
  row("prs");
  await settles();
  assert.ok(has(billing, 2));
  assert.equal(has(), false);

  leaves();
  const { length } = looks;
  await later(10 * MIN);
  assert.ok(!looks.slice(length).flat().includes("/code/shop"), "GitHub isn't asked about one nobody is in");
  showRepo("me/shop");
  row("prs");
  await settles();
  assert.ok(has(), "asked about at once, with nobody in it");
});

test("a repo that got another address is asked about as seldom as any other", async (t) => {
  const { has, known, later, looks } = await working(t);
  Object.assign(known, { "/code/nav": "example.com/me/store", "/code/shop": "example.com/me/store" });
  await later(MIN);
  leaves();
  const { length } = looks;
  for (let i = 0; i < 20; i++) await later(MIN);
  assert.ok(looks.length - length <= 5, `${looks.length - length} looks in 20 minutes`);
  assert.equal(has(), false);
});

test("a repo whose folder is gone goes, and isn't looked for again", async (t) => {
  const { has, known, later, looks } = await working(t);
  leaves();
  known["/code/shop"] = null;
  await later(MIN);
  assert.equal(has(), false);
  const { length } = looks;
  for (let i = 0; i < 7; i++) await later(MIN);
  assert.equal(looks.length, length);
});

test("a session in the cloud keeps a repo that's cloned through an SSH alias", async (t) => {
  const one = {
    id: "c1",
    name: "tidy-cart",
    repo: { host: "example.com", owner: "Me", repo: "shop" },
    started: NOW,
    push: { at: NOW + 3 * DAY, title: "fix: the cart", url: "https://example.com/c" },
  };
  const alias = "work-server/me/shop",
    { has, known, later } = await working(t, { cloud: [one], prs: { [alias]: [pr(1, "draft")] } });
  Object.assign(known, { "/code/nav": alias, "/code/shop": alias });
  await later(MIN);
  leaves();
  await later(4 * DAY);
  await later(5 * DAY);
  assert.ok(has(alias));
});

test("a list of hidden repos that can't be read is left as it is", async (t) => {
  const { files, has, row, settles } = await working(t, { hidden: "billing, shop" });
  assert.ok(has());
  const { hideRepo } = await loadMod("../shared/hidden-repos.js");
  hideRepo(SHOP);
  row("prs");
  await settles();
  assert.equal(files.get("hidden"), "billing, shop");
});

test("a right click on a pull request offers to hide its repo's", async (t) => {
  const failed = pr(3, "draft", { ci: "failed", run: "https://ci/3" }),
    { cx, row } = await working(t, { prs: { [SHOP]: [pr(1, "draft"), failed] } });
  for (const [number, tab] of [
    [1, "pull"],
    [3, "failure"],
  ]) {
    row(`work-pr-${SHOP}-${number}`).handlers["on_mouse_down right"]({ position: { x: 100, y: 100 } }, cx);
    const { props } = host.ran.at(-1)[1];
    assert.deepEqual([props.tab, props.target.repo], [tab, SHOP]);
  }
});
