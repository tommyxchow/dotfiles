import { test } from "node:test";
import assert from "node:assert/strict";
import {
  host,
  loadMod,
  find,
  findAll,
  icons,
  style,
  text,
  theme,
  focus_handle,
  nested,
} from "../../test/fake-host.mjs";
import { DRAWING, FITS, saysOf } from "./town.js";

const { stateColor, workState } = await loadMod("../shared/work-states.js"),
  { Work } = await loadMod("../mods/tc-side/work.js"),
  { storiesOf } = await loadMod("../shared/stories.js"),
  { dress } = await loadMod("../shared/look.js"),
  { setStill } = await import("../../shared/motion.js");
// A step still ahead and one that's done, as the sidebar's look has them.
const { next: ahead, done, skipped } = dress(theme()).look.steps;
// What a status says without its time, which is when the test ran.
const stands = (el) => text(el).replace(/\d+:\d\d[ap]m$/, "");
const REPO = "/code/app/.git",
  claude = { name: "Claude Code", key: "claude", agent: true };
const push = (sha, state, more = {}) => ({
  sha,
  branch: "main",
  main: true,
  title: `feat(app): add ${sha}`,
  state,
  url: `https://ci/${sha}`,
  pushed: Date.now(),
  at: Date.now(),
  ...more,
});
// HQ with a pane, and workers under it, each in a checkout of its own where it made the commit named after it.
const hq = {
  address: "hq",
  name: "hq",
  state: "live",
  status: "idle",
  program: claude,
  cwd: "/code/hq",
  labels: { "tc.agent": "hq" },
  created_ms: 1,
};
const worker = (name, more = {}) => ({
  address: name,
  name,
  parent: "hq",
  state: "live",
  status: "idle",
  program: claude,
  cwd: `/code/${name}`,
  created_ms: 1,
  ...more,
});

// The Agents part with that work found. `log` goes in as the activity log's entries, newest first.
async function sidebar({
  workers = [],
  pushes = [],
  prs = [],
  merged = [],
  folders = {},
  log = [],
  width = 362,
  reads = {},
  localStorageMore = {},
  ...state
} = {}) {
  const asked = [],
    tasks = [],
    timers = [],
    clock = { at: 0 },
    ticks = [], // What it does again and again, each with how often.
    all = [hq, ...workers],
    found = {
      folders: Object.fromEntries(
        all.map((k) => [
          k.cwd,
          {
            checkout: k.cwd,
            repo: REPO,
            branch: k.name,
            added: null,
            removed: null,
            ahead: 0,
            made: [[k.name, Date.now() / 1000]],
            ...folders[k.cwd.split("/").at(-1)],
          },
        ]),
      ),
      repos: { [REPO]: { pushes, prs, merged } },
    };
  host.reset({
    props: { part: "agents" },
    sidebarWidth: width,
    terminals: all,
    localStorage: { pipeline: JSON.stringify(found), "idle.open": "true", ...localStorageMore },
    agents: [
      {
        address: "hq",
        status: "idle",
        pane: "p1",
        tab: "t1",
        space: "s1",
        space_name: "app",
        tab_name: "1",
        title: "",
        program: claude,
        seq: 1,
        pinned: false,
        focused: false,
      },
    ],
    spaces: [{ id: "s1", name: "app", tabs: [{ id: "t1", name: "1" }] }],
    exec: () => new Promise(() => {}),
    hc: async (args) => {
      asked.push(args);
      return reads[args[1]] ?? { code: 1, stdout: "" };
    },
    ...state,
  });
  const cx = {
    new: (View, props) => nested(View, props, cx),
    focus_handle,
    redraws: 0,
    timer: {
      every: (ms, fn) => {
        ticks.push([ms, fn]);
      },
      after: (ms, fn) => {
        timers.push(Object.assign((cx) => fn(cx), { at: clock.at + ms }));
      },
    },
    notify() {
      cx.redraws++;
    },
    stop_propagation() {},
    open_url() {},
    sleep: () => new Promise(() => {}),
    spawn: (fn) => {
      tasks.push(fn(cx));
    },
  };
  const { default: SheetSide } = await loadMod("tc-side/main.js"),
    side = new SheetSide();
  side.init(null, cx);
  Object.defineProperty(side.sections.log, "entries", { get: () => log, set() {} });
  side.sections.log.made = storiesOf({ entries: log });
  const row = (id) => find(side.render(cx), id),
    settle = () => new Promise((resolve) => setImmediate(resolve));
  // Resting there long enough for every timer it starts to go off, as one does before a card opens. By then each row is a view of its own.
  const restOn = (id) => {
      timers.length = 0;
      side.render(cx);
      for (const fn of timers.splice(0)) fn(cx);
      row(`row-${id}`).handlers.on_hover(true, cx);
      for (const fn of timers.splice(0)) fn(cx);
      return row(`${id}-inside`);
    },
    rest = (id) => restOn(`agent-${id}`);
  // Each mark's color, a skipped one's being its edge. The ring hides the mark of the step it's on.
  const slots = (id) =>
    ["plan", "build", "review", "uat", "shipped"].map((step) => {
      const slot = row(`here-${id}-${step}`) ?? row(`step-${id}-${step}`);
      return (
        slot &&
        (style(slot, "bg") ??
          style(slot, "border_color") ??
          style(findAll(slot, (n) => n.kind === "svg")[0], "text_color"))
      );
    });
  const markOf = (id) => {
    const [mark] = findAll(row(`mark-${id}`), (n) => n.kind === "svg" || style(n, "rounded_full"));
    return mark && [mark.arg ?? "dot", style(mark, "text_color")];
  };
  const away = (id) => {
    row(`row-agent-${id}`).handlers.on_hover(false, cx);
    for (const fn of timers.splice(0)) fn(cx);
  };
  return {
    side,
    cx,
    asked,
    row,
    rest,
    restOn,
    away,
    settle,
    slots,
    markOf,
    fire: () => {
      for (const fn of timers.splice(0)) fn(cx);
    },
    // Only the ones whose time comes in the next `ms`, one after the other, with what they start.
    pass: (ms) => {
      const until = clock.at + ms;
      for (;;) {
        const next = timers.reduce((a, b) => (b.at <= until && !(a?.at <= b.at) ? b : a), null);
        if (!next) break;
        timers.splice(timers.indexOf(next), 1);
        clock.at = next.at;
        next(cx);
      }
      clock.at = until;
    },
    // What it does four times a second.
    beat: () => {
      for (const [ms, fn] of ticks) if (ms === 250) fn(cx);
    },
  };
}

test("work shows on its own agent's row, as the five steps and what went wrong, and isn't listed again", async () => {
  const t = theme(),
    { row, slots, markOf } = await sidebar({ workers: [worker("nav")], pushes: [push("nav", "failed")] });
  assert.deepEqual(
    slots("nav"),
    [skipped, t.finished, skipped, skipped, stateColor(t, "wrong")],
    "it went in all the same, and what failed is on Shipped",
  );
  assert.match(text(row("status-nav")), /^CI failed/);
  assert.equal(stands(row("mark-nav")), "Shipped", "it went in, and the line under its name says what failed");
  assert.deepEqual(markOf("nav"), [workState("wrong").icon, stateColor(t, "wrong")]);
  assert.equal(row(`work-push-${REPO}-main-nav`), null);
  assert.equal(row("steps-hq"), null, "HQ has no task of its own");
});

test("work in a checkout two agents share is neither's, and has a row that goes by what it is, whose card names both but not HQ", async () => {
  const { row, restOn, side, cx } = await sidebar({
    terminals: [{ ...hq, cwd: "/code/nav" }, worker("nav"), worker("menu", { cwd: "/code/nav" })],
    workers: [worker("nav")],
    folders: { nav: { made: [["shared", Date.now() / 1000]] } },
    pushes: [push("shared", "failed")],
  });
  assert.deepEqual([row("steps-nav"), row("steps-menu")], [null, null]);
  const id = `work-push-${REPO}-main-shared`;
  assert.equal(text(row(id)), "Add sharedFix itNobody's on it · CI failed on main");
  assert.ok(icons(row(id)).includes("arrow-up-right.svg"), "a press opens GitHub, so it has the arrow");
  assert.match(text(restOn(id)), /^Add sharedPushed to main in app by (nav or menu|menu or nav)/);
  assert.equal(
    text(find(side.render(cx), "agents-block")).includes("Add shared"),
    false,
    "it isn't in the agents' list",
  );
});

test("the card of an agent that stopped while its push fails can give it that again, and one at work can't", async () => {
  const card = async (status) => {
    const { rest } = await sidebar({
      workers: [worker("nav", { status })],
      folders: { nav: { made: [["nav", Date.now() / 1000]] } },
      pushes: [push("nav", "failed")],
    });
    return text(rest("nav"));
  };
  assert.match(await card("done"), /nav\spushed\sit\sand\shas\sstoppedFix itDismiss/);
  assert.doesNotMatch(await card("working"), /Fix it/);
});

// Its turn is over, and a command it started goes on.
const LEFT = {
  status: "working",
  report: { app: "claude-code", state: "done", msg: "Pushed it" },
  records: { b1: { app: "claude-code", state: "working", title: "Run the dev server" } },
};
test("a command left running has nobody on a failed push", async () => {
  for (const main of [true, false]) {
    const { side, rest } = await sidebar({
        workers: [worker("nav", LEFT)],
        folders: { nav: { branch: "topic", made: [["nav", Date.now() / 1000]] } },
        pushes: [push("nav", "failed", { main, branch: main ? "main" : "topic" })],
      }),
      k = host.state.terminals.find(({ address }) => address === "nav"),
      card = text(rest("nav"));
    assert.deepEqual([side.agents.shownAs(k, "waiting"), /has\sstoppedFix it/.test(card)], ["wrong", true], card);
  }
});

test("a worker of HQ's you stopped partway hasn't finished, on its row or its card", async () => {
  const says = async (state) => {
    const nav = worker("nav", { status: "done", turn: 1, report: { app: "claude-code", state } }),
      { side, row } = await sidebar({ workers: [nav] });
    row("agent-nav");
    return side.agents.ended({ address: "nav", tab: null, status: "idle" });
  };
  assert.deepEqual([await says("done"), await says("idle")], ["done", "idle"]);
});

test("a row that isn't drawn with the list each time still says when it goes quiet, and when it moves on", async () => {
  const { side } = await sidebar({ workers: [worker("nav", { status: "working" })] }),
    { agents } = side,
    a = agents.everyone().find(({ address }) => address === "nav"),
    looks = (quiet) => {
      agents.progress.says = () => quiet;
      return agents.lookOfRow(a, { detail: "nav", tab: null }, true);
    };
  const before = looks("");
  assert.ok(before);
  assert.notEqual(looks("Quiet 20m"), before);
  assert.notEqual(looks("Quiet 21m"), looks("Quiet 20m"));
  assert.equal(looks(""), before);
});

test("a failed push in HQ's folder is said to be who pushed it's, also once that has closed", async () => {
  const at = Date.now(),
    failed = push("shared", "failed", { at }),
    { side } = await sidebar({
      terminals: [{ ...hq, ...LEFT }],
      folders: { hq: { made: [["shared", at / 1000]] } },
      pushes: [failed],
      log: [{ id: "failed-1", at, kind: "wrong", title: "x", by: "nav", links: [failed.url] }],
    });
  const { failure } = side.agents.work.look(new Set(["hq"])) ?? side.agents.work.all.find(({ row }) => row.failure).row;
  assert.deepEqual([failure.by, failure.from], [["nav"], []]);
  const { whoHas } = await loadMod("../shared/failures.js");
  assert.deepEqual([whoHas(failure).says, whoHas(failure).can], ["Nobody's on it", true]);
});

test("a failed push nobody is known for yet isn't put down to HQ for good", async () => {
  const at = Date.now(),
    failed = push("shared", "failed", { at }),
    { side } = await sidebar({
      terminals: [{ ...hq, ...LEFT }],
      folders: { hq: { made: [["shared", at / 1000]] } },
      pushes: [failed],
    }),
    { work } = side.agents,
    by = () => {
      const row = { id: "r", url: failed.url, whose: ["hq"], failure: { url: failed.url } };
      work.signed(row, new Map([["hq", host.state.terminals.find(({ address }) => address === "hq")]]));
      return row.failure.by;
    };
  assert.deepEqual(by(), ["hq"]);
  Object.defineProperty(work, "log", { value: { entries: [{ by: "nav", links: [failed.url] }] } });
  assert.deepEqual(by(), ["nav"], "once the log is read");
});

test("an agent whose failed push someone else has, or a newer push may have mended, waits and isn't wrong", async () => {
  const state = async (pushes, more) => {
    const { side, rest } = await sidebar({
      workers: [worker("nav")],
      folders: { nav: { made: [["nav", Date.now() / 1000]] } },
      pushes: [...pushes, push("nav", "failed")],
      ...more,
    });
    const k = host.state.terminals.find(({ address }) => address === "nav");
    const card = text(rest("nav"));
    return [side.agents.shownAs(k, "done"), card];
  };
  assert.equal((await state([]))[0], "wrong");
  const [stands, card] = await state([push("menu", "running")]);
  assert.equal(stands, "waiting");
  assert.match(card, /A newer push is being tested/);
});

test("the sidebar knows of today's failures in the log too, and not of older ones", async () => {
  const { side } = await sidebar({ workers: [worker("nav")] }),
    entry = (at, id) => ({
      id: `failed-${id}`,
      kind: "wrong",
      at,
      repo: "app",
      newest: { title: "Drop it", links: [`https://github.com/me/app/actions/runs/${id}`] },
    });
  const entries = [entry(Date.now(), 1), entry(Date.now() - 3 * 86400_000, 2)];
  Object.defineProperty(side.sections.log, "entries", { get: () => entries });
  assert.deepEqual(
    side.sections.failures().map(({ url }) => url.at(-1)),
    ["1"],
  );
});

test("a click on work no one agent has always says something, and only one that leads to a session goes there", async () => {
  const at = (address) => ({
    address,
    status: "idle",
    pane: `p-${address}`,
    tab: "t2",
    space: "s1",
    space_name: "app",
    tab_name: "2",
    title: "",
    program: claude,
    seq: 2,
    pinned: false,
    focused: false,
  });
  const open = async (terminal, more = {}) => {
    const page = await sidebar({
      workers: [worker("nav", { created_ms: 2 }), worker("menu", { cwd: "/code/nav" })],
      agents: [at("nav"), at("menu")],
      focused: { tab: "t2", ...terminal },
      ...more,
    });
    return { ...page, press: (id) => page.row(id).handlers.on_click({}, page.cx) };
  };
  const shared = `work-lines-/code/nav`,
    lines = { folders: { nav: { added: "+3" } } },
    front = await open({ terminal: "nav" }, lines);
  const toSession = (page) => find(page.row(shared), `${shared}-session`).handlers.on_click({}, page.cx);
  toSession(front);
  assert.match(text(front.row(shared)), /Already open/);
  assert.deepEqual(host.ran, [], "it's in front already");
  front.fire();
  assert.doesNotMatch(text(front.row(shared)), /Already open/);

  // One with no pane of its own shows over the tab that has the focus.
  const over = await open({ terminal: "menu", shown: "nav" }, lines);
  toSession(over);
  assert.match(text(over.row(shared)), /Already open/);

  const behind = await open({ terminal: "menu" }, lines);
  toSession(behind);
  assert.deepEqual(host.ran, [["pane.focus", { pane: "p-nav" }]]);
  assert.doesNotMatch(text(behind.row(shared)), /Already open/);

  const gone = `work-push-${REPO}-main-gone`,
    online = await open({}, { pushes: [push("gone", "failed")] }),
    opened = [];
  online.cx.open_url = (url) => opened.push(url);
  online.press(gone);
  assert.deepEqual(opened, ["https://ci/gone"]);
  assert.match(text(online.row(gone)), /Opening…/);
  online.cx.open_url = () => {
    throw new Error("expects an absolute HTTP(S) URL");
  };
  online.press(gone);
  assert.match(text(online.row(gone)), /Couldn't open it/);
});

test("work another session took to land has nothing left, so it rests under Idle, where it can be closed", async () => {
  const some = { workers: [worker("nav", { turn: 1 })], folders: { nav: { ahead: 3, joined: "landing" } } },
    page = await sidebar(some),
    idle = "agent-section-status-idle";
  assert.deepEqual([page.row("agent-section-status-working"), text(page.row(idle))], [null, "Nothing new1"]);
  assert.equal(stands(page.row("mark-nav")), "To ship");
  assert.match(text(page.rest("nav")), /3 commits in\slanding/);
  // It went through its steps while the sidebar ran, as nearly every one does.
  const labels = JSON.stringify([["nav", { value: "build,review", at: 9, back: 5 }]]),
    been = await sidebar({
      ...some,
      workers: [worker("nav", { turn: 1, labels: { "tc.step": "build,review" } })],
      localStorageMore: { "work.labels": labels },
    });
  assert.equal(stands(been.row("mark-nav")), "To ship");
  assert.equal(
    text((await sidebar({ ...some, localStorageMore: { "idle.open": "false" } })).row(idle)),
    "Nothing new1",
    "and isn't called unfinished",
  );
});

test("on Home, a helper's failed run in a checkout of its own is listed, and nobody's work is there twice", async () => {
  const lead = {
    address: "lead",
    status: "idle",
    pane: "p2",
    tab: "t2",
    space: "s1",
    space_name: "app",
    tab_name: "2",
    title: "",
    program: claude,
    seq: 2,
    pinned: false,
    focused: false,
  };
  const nav = worker("nav"),
    fix = worker("fix", { parent: "lead" }),
    deep = worker("deep", { parent: "nav" });
  const { side, row } = await sidebar({
    workers: [worker("lead", { parent: undefined }), fix, nav, deep],
    agents: [lead],
    pushes: [
      push("fix", "failed"),
      push("deep", "failed"),
      push("nav", "running"),
      push("gone", "failed", { branch: "old" }),
    ],
  });
  row("nav");
  const agents = side.agents.forHome(),
    loose = side.sections.forHome(agents);
  assert.deepEqual(agents.map((one) => one.address).sort(), ["lead", "nav"]);
  // The window opened on one that another agent started says as much of it as its row does.
  const [opened] = side.agents.forHome((a) => a.address === "deep", { helpers: true });
  assert.deepEqual([opened.name, opened.state], ["deep", "wrong"]);
  assert.deepEqual(loose.map((one) => [one.name, one.state]).sort(), [
    ["Add deep", "wrong"],
    ["Add fix", "wrong"],
    ["Add gone", "wrong"],
  ]);
  assert.deepEqual(loose.map((one) => [one.name, ...one.by]).sort(), [
    ["Add deep", "deep"],
    ["Add fix", "fix"],
    ["Add gone"],
  ]);
  assert.equal(row(`work-push-${REPO}-main-fix`), null, "the sidebar has it on the helper's own row");
});

test("a session that went back to the start after a push is on the next thing, and hears of that push again only if it failed", async () => {
  const look = async (state) => {
    const nav = worker("nav", { status: "working", labels: { "tc.step": "build,review" } }),
      page = await sidebar({ workers: [nav], pushes: [push("nav", state, { pushed: Date.now() - 5000 })] });
    page.row("agent-nav");
    nav.labels["tc.step"] = "build";
    page.side.render(page.cx);
    nav.labels["tc.step"] = "build,review";
    page.side.render(page.cx); // Further with it, and still not at the one before.
    return [text(page.row("mark-nav")), findAll(page.row("step-nav-shipped"), (n) => n.kind === "svg").length];
  };
  assert.deepEqual(
    [await look("running"), await look("passed"), await look("failed")],
    [
      ["Review3 of 5", 0],
      ["Review3 of 5", 0],
      ["Review3 of 5", 1],
    ],
  );
});

test("one at work long after it shipped stands on no steps until it says what it's on, and one that only just shipped or went wrong keeps them", async () => {
  const MINUTE = 60_000,
    steps = async (ago, { state = "passed", then = null, pushed = ago, ...more } = {}) => {
      const at = Date.now() - ago * MINUTE,
        nav = worker("nav", { status: "working", labels: { "tc.step": "build,review,shipped" }, ...more }),
        { side, row } = await sidebar({
          workers: [nav],
          pushes: [push("nav", state, { pushed: Date.now() - pushed * MINUTE, at: Date.now() - pushed * MINUTE })],
          log: [{ id: "a", kind: "shipped", at, by: "nav", title: "The menu keeps its place" }],
        });
      row("agent-nav");
      if (then) {
        nav.labels["tc.step"] = then;
        row("agent-nav");
      }
      return (
        side.agents
          .forHome()
          .find(({ address }) => address === "nav")
          .steps?.at(-1).at ?? null
      );
    };
  assert.equal(await steps(5), "done", "still finishing up");
  assert.equal(await steps(45), null);
  assert.equal(await steps(45, { pushed: 2 }), "done", "its next job has just gone out");
  assert.equal(await steps(45, { pushed: 2, state: "checking" }), "done", "nor while its CI runs");
  assert.equal(await steps(45, { pushed: 30, state: "checking" }), "done", "however long that takes");
  assert.equal(await steps(45, { pushed: 30 }), null);
  assert.equal(await steps(45, { status: "idle" }), "done", "at rest, that's what it did");
  assert.equal(await steps(45, { state: "failed" }), "done", "a failed CI is still its own");
  assert.equal(await steps(45, { then: "build" }), "next", "it says what it's on");
});

test("an agent at rest whose fixes are in waits on the re-review, and one with changes still to make went wrong", async () => {
  const look = async (review) => {
    const { row, markOf } = await sidebar({ workers: [worker("nav")], prs: [PR("nav", review)] });
    return [
      markOf("nav")[0],
      text(row("status-nav")).replace(/^#\d+ /, ""),
      ["working", "wrong"]
        .map((state) => row(`agent-section-status-${state}`))
        .filter(Boolean)
        .map(text)
        .join(),
    ];
  };
  assert.deepEqual(await look("rereview"), ["mods/tc-side/circle-dashed.svg", "waiting on re-review", "Waiting1"]);
  assert.deepEqual(await look("changes"), [workState("wrong").icon, "changes requested", "Went wrong1"]);
  const { side, row } = await sidebar({ workers: [worker("nav")], prs: [PR("gone", "rereview")] });
  row("agent-nav");
  assert.deepEqual(
    side.sections.forHome([]).map((one) => [one.says, one.state]),
    [["#41 waiting on re-review", "waiting"]],
    "and on Home with no agent of its own",
  );
});

test("the tab bar is given the marks only the sidebar knows, and none for an agent whose turn says enough", async () => {
  const marks = async (state) => {
    const { side, row } = await sidebar(state);
    row("nav");
    return side.agents.tabMarks();
  };
  // One with a tab, as a session I start myself has.
  const agents = (status) => [
    {
      address: "nav",
      status,
      pane: "p2",
      tab: "t2",
      space: "s1",
      space_name: "app",
      tab_name: "2",
      title: "",
      program: claude,
      seq: 2,
      pinned: false,
      focused: false,
    },
  ];
  assert.deepEqual(await marks({ workers: [worker("nav")], agents: agents("idle"), pushes: [push("nav", "failed")] }), {
    nav: "wrong",
  });
  assert.deepEqual(
    await marks({ workers: [worker("nav")], agents: agents("idle"), pushes: [push("nav", "running")] }),
    { nav: "shipped" },
  );
  assert.deepEqual(
    await marks({
      workers: [worker("nav")],
      agents: agents("idle"),
      pushes: [push("nav", "running", { main: false, branch: "nav" })],
    }),
    { nav: "waiting" },
  );
  assert.deepEqual(await marks({ workers: [worker("nav")], agents: agents("idle"), pushes: [push("nav", "passed")] }), {
    nav: "shipped",
  });
  assert.deepEqual(
    await marks({
      workers: [worker("nav", { status: "working" })],
      agents: agents("working"),
      pushes: [push("nav", "failed")],
    }),
    {},
  );
});

test("resting on an agent shows its task, steps, last words, what it did today and how full it is", async () => {
  const screen = { code: 0, stdout: "● Bash(ls)\n  ⎿  a\n\n● The nav waits now.\n  Next is its test.\n\n> \n" },
    at = Date.now();
  const log = [
    { id: "e1", at, kind: "shipped", title: "The nav has a test", by: "nav", links: [] },
    { id: "e2", at, kind: "decided", title: "Someone else's", by: "menu", links: [] },
  ];
  const page = await sidebar({
    workers: [
      worker("nav", {
        status: "working",
        report: { msg: "Writing the nav's test" },
        labels: { ctx: "39% 156K/400K", model: "Opus 5.5", effort: "high" },
      }),
    ],
    log,
    reads: { nav: screen },
    shared: { "tc.docs.plans": [{ address: "nav", path: "/p.md", title: "A calmer nav" }] },
    folders: { nav: { added: "+3" } },
  });
  page.rest("nav");
  await page.settle();
  page.away("nav");
  const words = text(page.rest("nav"));
  for (const says of [
    "A calmer nav",
    "+3not committed",
    "NowWriting the nav's test",
    "Last saidThe nav waits now. Next is its test.",
    "LatelyThe nav has a test",
    "Context 39% full",
    "Opus · high",
  ])
    assert.ok(words.includes(says), `${says} in ${words}`);
  assert.ok(!words.includes("Someone else's"));
  page.row("agent-nav");
  await page.settle();
  assert.equal(page.asked.filter(([verb]) => verb === "read").length, 2, "one at work is read once an opening");
});

const PR = (branch, review) => ({
  number: 41,
  title: "feat: x",
  url: "https://pr/41",
  branch,
  review,
  ci: "passed",
  at: Date.now(),
});
// Which of `names` have a row, or the heading over the idle ones.
const listed = (row, names) => names.filter((name) => row(`agent-${name}`) ?? row(`helper-hq-${name}`)),
  IDLE = "agent-section-status-idle";

test("Idle folds every row it has, and its heading says how many of them are unfinished", async () => {
  const names = ["lines", "both", "side", "draft", "plain", "live"],
    folded = { "idle.open": "false" };
  const some = await sidebar({
    workers: names.map((name) => worker(name)),
    prs: [PR("draft", "draft")],
    pushes: [push("live", "passed"), push("side", "passed", { main: false, branch: "side" })],
    folders: { lines: { added: "+9" }, both: { added: "+9", ahead: 3 } },
    localStorageMore: folded,
  });
  assert.deepEqual(listed(some.row, names), []);
  assert.equal(text(some.row(IDLE)), "Nothing new64unfinished");
  assert.doesNotMatch(text(some.row(IDLE)), /Close/);

  const press = () => {
    some.row(IDLE).handlers.on_click(null, some.cx);
    for (let i = 0; i < 3; i++) some.fire();
  };
  press();
  assert.deepEqual(
    [listed(some.row, names), text(some.row(IDLE))],
    [names, "Nothing new6"],
    "open, each row says it itself",
  );
  press();
  assert.deepEqual(listed(some.row, names), []);

  const every = await sidebar({
    workers: ["lines", "both"].map((name) => worker(name)),
    folders: { lines: { added: "+9" }, both: { added: "+9", ahead: 3 } },
    localStorageMore: folded,
  });
  assert.deepEqual([listed(every.row, names), text(every.row(IDLE))], [[], "Nothing new2unfinished"]);
  const none = await sidebar({
    workers: ["plain", "live"].map((name) => worker(name)),
    pushes: [push("live", "passed")],
    localStorageMore: folded,
  });
  assert.deepEqual([listed(none.row, names), text(none.row(IDLE))], [[], "Nothing new2"]);
});

test("a branch merged since its push, and a tag on a commit main has, are finished", async () => {
  const at = Date.now(),
    side = push("side", "passed", { main: false, branch: "side", pushed: at - 9e5, at: at - 6e5 }),
    tag = push("live", "passed", { main: false, branch: "v2" });
  const heading = async (more) =>
    text(
      (
        await sidebar({
          workers: ["side", "live"].map((name) => worker(name)),
          localStorageMore: { "idle.open": "false" },
          ...more,
        })
      ).row(IDLE),
    );
  assert.equal(
    await heading({
      pushes: [tag, side, push("live", "passed")],
      merged: [{ branch: "side", at: at - 3e5, title: "side", url: "https://pr/1" }],
    }),
    "Nothing new2",
  );
  assert.equal(
    await heading({
      pushes: [side, push("live", "passed")],
      merged: [{ branch: "side", at: at - 2e6, title: "side", url: "https://pr/1" }],
    }),
    "Nothing new21unfinished",
    "pushed again after that merge",
  );
});

const READY = "Ready to push",
  WAITING = "agent-section-status-working";
// One that ended a turn, and its pull request.
const rested = (name, more = {}) => worker(name, { turn: 1, ...more }),
  pull = (review) => ({
    number: 41,
    title: "feat: x",
    url: "https://pr/41",
    branch: "nav",
    review,
    ci: "passed",
    at: Date.now(),
  });
// A row in a view of its own can't draw what turns, or its whole mod is drawn again ten times a second (docs/mods.md, "What a drawing costs").
test("the light on a row's steps is drawn over the row by the list, right on the row's own line, and only while it works", async () => {
  for (const [width, line] of [
    [455, 162],
    [430, 146], // The same with no picture of its program, as here, as with one.
    [415, 130],
    [362, 130],
    [260, 70],
  ]) {
    const open = async (status) => {
        const { row, rest } = await sidebar({
          width,
          workers: [worker("nav", { status })],
          folders: { nav: { ahead: 3 } },
        });
        rest("nav");
        return row("view-agent-nav");
      },
      view = await open("working"),
      by = (id, inside = view) => findAll(inside, (n) => n.elementId === id),
      lights = by(`light-${line}-nav`),
      [over] = findAll(
        view,
        (n) => n.elementId === undefined && style(n, "w") === line && style(n, "top") !== undefined,
      );
    assert.equal(lights.length, 1, "the list's, and none of the row's own");
    assert.deepEqual(by(`light-${line}-nav`, over), lights);
    const [row] = by("agent-nav"),
      [steps] = by("steps-nav", row),
      [status] = by("status-nav", row),
      [name] = findAll(row, (n) => n.kind === "h_flex");
    assert.deepEqual([style(over, "w"), style(over, "h")], [style(steps, "w"), style(steps, "h")]);
    assert.equal(style(over, "right"), style(row, "px"));
    const down = style(row, "pt") + style(name, "h") + style(row, "gap") + (style(status, "h") - style(steps, "h")) / 2;
    assert.equal(style(over, "top"), down);
    assert.equal(by(`light-${line}-nav`, await open("idle")).length, 0);
  }
});

test("a session whose turn is over and whose commits only wait to be pushed says so, as one that waits and past Build", async () => {
  const t = theme(),
    { row, markOf, slots } = await sidebar({
      workers: [rested("nav", { report: { msg: "The nav holds still now" } }), worker("plain")],
      folders: { nav: { ahead: 3 } },
    });
  assert.deepEqual([text(row(WAITING)), text(row("agent-section-status-idle"))], ["Waiting1", "Nothing new1"]);
  assert.equal(text(row("status-nav")), READY);
  assert.equal(markOf("nav")[0], "mods/tc-side/circle-dashed.svg");
  assert.equal(stands(row("mark-nav")), "To ship");
  assert.equal(slots("nav")[1], done, "Build is behind it");
  assert.equal(slots("nav")[4], stateColor(t, "waiting"));
  const working = await sidebar({ workers: [rested("nav", { status: "working" })], folders: { nav: { ahead: 3 } } });
  assert.equal(text(working.row("mark-nav")), "Build2 of 5", "one at work again is back to building");
});

test("only a session at rest, with nothing loose and nothing sooner in the way, is ready to push", async () => {
  const says = async (more = {}, k = {}) => {
    const { row } = await sidebar({ workers: [rested("nav", k)], width: 280, folders: { nav: { ahead: 3 } }, ...more }),
      line = row("status-nav");
    return [/^Waiting/.test(text(row(WAITING) ?? "")), Boolean(line) && text(line).startsWith(READY)];
  };
  const yes = [true, true],
    no = [false, false];
  assert.deepEqual(await says(), yes);
  assert.deepEqual(await says({}, { status: "done" }), yes);
  assert.deepEqual(await says({}, { status: "working" }), no);
  assert.deepEqual(await says({}, { status: "blocked" }), no, "it asks you something first");
  assert.deepEqual(await says({}, { turn: 0 }), no, "one just opened on commits that were there made none of them");
  assert.deepEqual(await says({ folders: { nav: { ahead: 3, added: "+4" } } }), no, "stopped partway");
  assert.deepEqual(await says({ folders: { nav: { ahead: 3, loose: true } } }), no, "a changed picture has no lines");
  assert.deepEqual(await says({ folders: {} }), no, "no commits");
  assert.deepEqual(await says({ folders: {}, prs: [pull("draft")] }), no, "a draft has them on GitHub");
  assert.deepEqual(await says({ prs: [pull("draft")] }), yes, "and one with newer commits waits for those");
  assert.deepEqual(await says({ prs: [pull("open")] }), [true, false], "a review is what it waits on");
  assert.deepEqual(await says({ prs: [pull("changes")] }), no);
});

test("a session with something to push says what HQ holds it for, and one back at work isn't held", async () => {
  const says = async (held, folders = { nav: { ahead: 3 } }, k = {}) => {
    const page = await sidebar({ workers: [rested("nav", k)], folders, shared: { "tc.side.held": held } }),
      line = page.row("status-nav");
    return line && text(line);
  };
  assert.equal(await says({ nav: "Waits for the invoice export" }), "Waits for the invoice export");
  assert.equal(await says({ other: "Waits for the invoice export" }), READY, "another session's hold isn't its own");
  assert.equal(
    await says(
      { nav: "Waits for the invoice export" },
      { nav: { ahead: 3 } },
      { status: "working", report: { msg: "Fixing the last nit" } },
    ),
    "Fixing the last nit",
    "one back at work isn't held",
  );
});

// Tommy, 12/24: the session everything waited on said Idle for half an hour, as it works on main and has no commits of its own.
test("a session at rest that a question is open for needs you, whatever its commits are, until it's answered", async () => {
  const NEEDS = "agent-section-status-blocked",
    REST = "agent-section-status-idle",
    yours = { nav: { says: "Type yes here", path: null, question: "197|nav" } };
  for (const [folder, more] of [
    [{}, {}],
    [{ ahead: 3 }, {}],
    [{ added: "+3" }, {}],
    [{}, { status: "done" }],
  ]) {
    const { row } = await sidebar({
      workers: [rested("nav", more)],
      folders: { nav: folder },
      shared: { "tc.yours": yours },
    });
    assert.deepEqual([text(row(NEEDS)), row(REST), text(row("says-nav"))], ["Needs you1", null, "Type yes here"]);
  }
  const at = async (state) => {
    const { row, side } = await sidebar({ workers: [state], shared: { "tc.yours": yours } });
    return [Boolean(row(NEEDS)), text(row("says-nav")), side.agents.tabMarks(), side.agents.stopped().length];
  };
  assert.deepEqual(await at(worker("nav", { status: "working", report: { msg: "Fixing it" } })), [
    false,
    "Fixing it",
    {},
    0,
  ]);
  const asked = await at(worker("nav", { status: "blocked", report: { msg: "Run this?" } }));
  assert.deepEqual([asked[1], asked[3]], ["Run this?", 1], "a prompt of its own says itself");
  const { row, side } = await sidebar({ workers: [rested("nav")], shared: { "tc.yours": yours } });
  assert.equal(side.agents.stopped().length, 0, "the Inbox has the question, so the session isn't there too");
  assert.equal(side.agentsSays(true).needs, 1);
  assert.equal(side.agents.forHome().find(({ address }) => address === "nav").says, "Type yes here");
  host.state.shared["tc.yours"] = {};
  assert.deepEqual([row(NEEDS), text(row(REST))], [null, "Nothing new1"]);
});

test("a session at rest says why it's still here before its last words", async () => {
  const { row } = await sidebar({
    workers: [rested("nav", { report: { state: "done", msg: "All set" } })],
    folders: { nav: { added: "+3" } },
  });
  assert.equal(text(row("says-nav")), "Not committed · All set");
});

test("what was in the folder before a session's first turn doesn't put it at Build", async () => {
  const step = async (at, k) => {
    const mark = (await sidebar({ workers: [rested("nav", k)], folders: { nav: at } })).row("mark-nav");
    return mark && text(mark);
  };
  for (const at of [{ added: "+3" }, { ahead: 2 }]) {
    for (const status of ["idle", null])
      assert.doesNotMatch((await step(at, { turn: 0, status })) ?? "", /Build/, `${status}`);
    assert.equal(await step(at, { turn: 0, status: "working" }), "Build2 of 5", "its first turn can have made them");
  }
  assert.equal(await step({ added: "+3" }, {}), "Build2 of 5");
});

test("a changed picture, which has no lines, is work left like any other change", async () => {
  for (const at of [{ loose: true }, { loose: true, ahead: 3 }]) {
    const { row, rest } = await sidebar({ workers: [rested("nav")], folders: { nav: at } });
    assert.deepEqual([text(row("agent-section-status-idle")), text(row("mark-nav"))], ["Nothing new1", "Build2 of 5"]);
    assert.match(text(rest("nav")), /not committed/);
  }
});

test("a step is only trusted once Git and GitHub have answered since the window came back", async () => {
  const { side, cx } = await sidebar({
    workers: [
      worker("a", { status: "working" }),
      worker("b", { status: "working", cwd: "/code/both" }),
      worker("c", { status: "working", cwd: "/code/both", labels: { "tc.step": "plan" } }),
    ],
    folders: { a: { added: "+3" }, both: { added: "+3" } },
    window: { visible: true },
  });
  const { work, pipeline } = side.sections,
    now = Date.now(),
    blind = (id) => work.times.on.get(id).blind;
  side.render(cx);
  work.time(now);
  assert.equal(blind("a"), true, "nothing has answered yet");
  pipeline.answered = now + 1000;
  work.time(now + 5000);
  assert.deepEqual(
    [blind("a"), work.times.on.get("a").step, blind("b"), blind("c")],
    [false, "build", true, true],
    "and edits two agents share are neither's",
  );
  host.state.window = { visible: false };
  work.time(now + 10_000);
  assert.equal(blind("a"), true);
  host.state.window = { visible: true };
  work.time(now + 15_000);
  assert.equal(blind("a"), true, "what it said before is old");
});

test("work with no lines to count, like a renamed file, has no counts on its card, so nothing holds an empty place", async () => {
  const { linesOf } = await loadMod("tc-side/work.js"),
    { dress } = await loadMod("../shared/look.js");
  const of = (row) => linesOf(dress(theme()), { also: [], ...row })[0].counts;
  assert.deepEqual(
    [
      of({ state: "push", count: 1, lines: [0, 0] }),
      of({ state: "push", count: 1, lines: null }),
      of({ state: "lines", added: null, removed: null, lines: [0, 0] }),
    ].map(Boolean),
    [false, false, false],
  );
  assert.equal(of({ state: "push", count: 1, lines: [4, 0] }).added, "+4");
});

test("a session nobody planned shows only the steps it does, and one HQ started or with a plan has all five", async () => {
  const marks = async (more, state = {}) => {
    const { row, slots, rest } = await sidebar({
      workers: [worker("nav", { status: "working", ...more })],
      folders: { nav: { added: "+3" } },
      agents: [
        {
          address: "nav",
          status: "working",
          pane: "p2",
          tab: "t1",
          space: "s1",
          space_name: "app",
          tab_name: "1",
          title: "",
          program: claude,
          seq: 1,
          pinned: false,
          focused: false,
        },
      ],
      ...state,
    });
    return [
      stands(row("mark-nav")),
      slots("nav").map(Boolean),
      findAll(rest("nav"), (n) => text(n) === "UAT").length > 0,
    ];
  };
  const own = { parent: null },
    all = [true, true, true, true, true];
  // The step it's at is a ring of its own, which every one has.
  assert.deepEqual(await marks(own), ["Build", [false, true, false, false, true], true]);
  assert.deepEqual(await marks({}), ["Build2 of 5", all, true], "HQ's");
  assert.deepEqual(await marks({ ...own, labels: { "tc.goal": "Fix the nav" } }), ["Build2 of 5", all, true]);
  assert.deepEqual(await marks({ ...own, labels: { "tc.step": "plan,build" } }), ["Build2 of 5", all, true]);
  const plans = { shared: { "tc.docs.plans": [{ address: "nav", title: "Nav" }] } };
  assert.deepEqual(await marks(own, plans), ["Build2 of 5", all, true]);
  assert.deepEqual(await marks({ ...own, labels: { "tc.step": "build,review" } }), [
    "Review",
    [false, true, true, false, true],
    true,
  ]);
});

const shippedAt = (id, at, change, more = {}) => ({
  id,
  at,
  kind: "shipped",
  title: `CI passed for ${id}`,
  more: "",
  by: id,
  repo: "app",
  links: [],
  change,
  ...more,
});

test("resting on the count in HQ's row lists what shipped today, once each and newest first, and each opens in Activity", async () => {
  const noon = new Date().setHours(12, 0, 0, 0),
    log = [
      shippedAt("a", noon + 2, "feat(nav): add a menu"),
      shippedAt("b", noon + 1, "feat(nav): add a menu"),
      { ...shippedAt("w", noon, "x"), kind: "wrong" },
      shippedAt("c", noon, "fix: keep the row"),
      shippedAt("old", noon - 86_400_000, "feat: yesterday's"),
    ];
  const { row, restOn, cx } = await sidebar({ log });
  assert.equal(text(row("hq-shipped")), "2 shipped today");
  assert.equal(text(restOn("hq-shipped")), "Shipped2 todayAdd a menu12:00pmKeep the row12:00pm");
  row("shipped-card-c").handlers.on_click({}, cx);
  row("hq-shipped").handlers.on_click({}, cx);
  assert.deepEqual(
    host.ran.map(([command]) => command),
    ["tc-docs.activity=shipped/c", "tc-docs.activity=shipped"],
    "and never HQ's own pane",
  );
});

test("a busy day's card stops at seven and counts the rest, and never leaves out just one", async () => {
  const noon = new Date().setHours(12, 0, 0, 0),
    many = (n) => Array.from({ length: n }, (_, i) => shippedAt(`s${i}`, noon - i, `feat: change ${i}`));
  const rows = (card) => findAll(card, (n) => /^shipped-card-s\d+$/.test(n.elementId ?? "")).length;
  const eight = (await sidebar({ log: many(8) })).restOn("hq-shipped");
  assert.equal(rows(eight), 8);
  assert.equal(find(eight, "shipped-card-more"), null);
  const { restOn, row, cx } = await sidebar({ log: many(22) }),
    card = restOn("hq-shipped");
  assert.equal(rows(card), 7);
  assert.equal(text(find(card, "shipped-card-more")), "15 more in Activity");
  row("shipped-card-more").handlers.on_click({}, cx);
  assert.deepEqual(host.ran, [["tc-docs.activity=shipped", undefined]]);
});

// Early in the afternoon, so neither the sky nor the date turns while a test steps ahead.
const atOne = (t) => t.mock.timers.enable({ apis: ["Date"], now: new Date().setHours(13, 0, 0, 0) });
// Three things that shipped today, and the picture draw-town.mjs left of them, as its list has it.
const town = (more = {}) => {
  const noon = new Date().setHours(12, 0, 0, 0),
    log = [
      shippedAt("a", noon, "feat(nav): add a menu"),
      shippedAt("b", noon - 3_600_000, "fix: keep the row"),
      shippedAt("c", noon - 3_500_000, "docs: say how"),
    ],
    picture = {
      key: "drawn",
      drawing: DRAWING,
      file: "drawn.webp",
      before: "drawn-before.webp",
      high: 90,
      theme: "dark",
      now: noon,
      beats: false,
      most: false,
      rows: log.map(({ id, at }) => ({ id, at, app: "claude" })),
      fresh: ["a"],
      ...more,
    };
  return {
    log,
    readTextFile: async (path) =>
      path.endsWith("shipped-town/town.json") ? JSON.stringify({ pictures: [picture] }) : null,
  };
};
const shownIn = (card) => findAll(card, (n) => n.kind === "image").map(({ arg }) => arg);

test("what shipped today is a town once it's drawn, each floor of it opens its own, and what's new lights up only the first time", async () => {
  const { row, restOn, side, cx, settle, pass } = await sidebar(town());
  row("hq-shipped");
  side.agents.town.tick(cx);
  await settle();
  const card = restOn("hq-shipped");
  assert.deepEqual(shownIn(card), ["shipped-town/drawn.webp", ...Array(2).fill("shipped-town/drawn-before.webp")]);
  assert.match(text(card), /^3shipped today11am12pmAdd a menu12:00pmKeep the row11:00am/);
  assert.equal(style(find(card, "town-unlit-0"), "opacity"), 1, "dark as the card opens");
  pass(500);
  assert.equal(style(row("town-unlit-0"), "opacity"), 0);
  pass(3000);
  assert.deepEqual(shownIn(row("hq-shipped-inside")), ["shipped-town/drawn.webp"], "and all lit it's only the town");
  row("floor-b").handlers.on_click({}, cx);
  assert.deepEqual(
    host.ran.map(([command]) => command),
    ["tc-docs.activity=shipped/b"],
  );
  assert.ok(
    !shownIn(restOn("hq-shipped")).includes("shipped-town/drawn-before.webp"),
    "they've been seen, so the dark town isn't drawn",
  );
});

// The picture of a day whose rocket flies, with all its parts, once you've seen it go up.
const flying = {
  beats: true,
  ready: "drawn-ready.webp",
  rocket: "drawn-rocket.webp",
  front: "drawn-front.webp",
  moves: { smoke: [[40, 50]], panes: [[30, 20, 2, 3]], road: [[100, 38, 40]], orb: [130, 74, 8] },
};
const spinning = (el) => findAll(el, (n) => n.calls?.some?.(([name]) => name === "spin")).length;

test("the rocket goes up the first time the card opens past yesterday's count, and flies from then on", async () => {
  const told = [],
    launch = { beats: true, ready: "drawn-ready.webp", rocket: "drawn-rocket.webp", front: "drawn-front.webp" };
  const { log, readTextFile } = town(launch),
    noon = new Date().setHours(12, 0, 0, 0),
    before = [24, 25, 48].map((hours) => shippedAt(`y${hours}`, noon - hours * 3_600_000, `fix: a ${hours}`)),
    { row, restOn, side, cx, settle, fire, pass } = await sidebar({
      log: [...log, ...before],
      readTextFile,
      exec: async (_command, [script, asked]) => {
        if (!script.endsWith("draw-town.mjs")) return new Promise(() => {});
        told.push(JSON.parse(asked).launches);
        return { code: 0, stdout: "{}" };
      },
    }),
    its = side.agents.town,
    topOf = () => style(row("town-rocket-up"), "top"),
    skyOf = () => style(row("town-sky-3"), "h");
  row("hq-shipped");
  its.tick(cx);
  await settle();
  setStill(true);
  await its.ask(its.asked);
  setStill(false);
  // A pointer that only passes over the row leaves it for the next time.
  restOn("hq-shipped");
  side.agents.cards.reset();
  for (let i = 0; i < 2; i++) fire();
  await its.ask(its.asked);
  assert.deepEqual(told.splice(0), [false, true], "with less motion asked for, there's no launch to draw");
  restOn("hq-shipped");
  const [low, tall] = [topOf(), skyOf()];
  assert.ok(low > 80, "it waits on its pad, under where the picture has it");
  pass(500);
  assert.equal(topOf(), 0);
  assert.equal(tall - skyOf(), low, "the sky without its smoke ends where it is, all the way up");
  const [goes, clears] = ["town-rocket-up", "town-sky-3"].map((id) => style(row(id), "transition")[1]);
  assert.ok(goes.duration > 1000 && goes.delay > 0, "slowly, once its windows are lit");
  assert.deepEqual(clears, goes, "and the two together");
  await its.ask(its.asked);
  for (let i = 0; i < 300 && !row("town-stood"); i++) pass(10);
  assert.equal(row("town-rocket-up"), null);
  assert.equal(style(row("town-stood"), "opacity"), 1, "at the top it stands there for a moment");
  pass(200);
  assert.equal(style(row("town-stood"), "opacity"), 0);
  assert.ok(style(row("town-leaves"), "top") < -40, "then its smoke goes and it leaves out of the top");
  pass(1200);
  assert.equal(row("town-leaves"), null);
  assert.ok(spinning(row("town-flies")) >= 6, "and comes by again, flying round");
  await its.ask(its.asked);
  assert.deepEqual(told, [true, false], "it counts as seen once it has left, and once is enough");
  // Another one was being drawn while you watched, so it has its own.
  its.pictures = its.pictures.map((one) => ({
    ...one,
    key: "next",
    fresh: ["d"],
    rows: [...one.rows, { id: "d", at: noon, app: "claude" }],
  }));
  assert.equal(its.unlit(its.pictures[0], 99, () => true, cx).launch, null, "which doesn't go up again");
  its.asked.most = true;
  await its.ask(its.asked);
  assert.equal(told.at(-1), true, "the most in a week is another one");
});

test("the rocket flies round behind the town for as long as the card is open in the window in front, and a press on the sky has it go up again", async () => {
  const one = await sidebar(town(flying)),
    { row, restOn, side, cx, settle, pass } = one,
    its = side.agents.town;
  row("hq-shipped");
  its.tick(cx);
  await settle();
  // The windows of what's new come on first, and nothing moves over them but the snow.
  its.saw(Date.now(), { ...its.pictures[0], fresh: [], rows: its.pictures[0].rows.slice(1) }, 3);
  const card = restOn("hq-shipped");
  assert.equal(find(card, "town-again"), null);
  assert.equal(spinning(find(card, "town-lives")), 0);
  pass(4000);
  const images = shownIn(row("hq-shipped-inside"));
  assert.deepEqual(
    images,
    ["shipped-town/drawn-ready.webp", "shipped-town/drawn-front.webp"],
    "it isn't in the picture",
  );
  const all = () => [spinning(row("town-flies")), spinning(row("town-lives"))];
  assert.deepEqual(all(), [6 + 1, 1], "with the smoke of its chimney, and a window, and by day no cars");
  pass(10 * 60_000);
  assert.ok(all()[0] >= 6 + 1, "for as long as you look");
  setStill(true);
  assert.deepEqual([...all(), spinning(row("town-falls"))], [0, 0, 0]);
  assert.deepEqual(shownIn(row("hq-shipped-inside")), ["shipped-town/drawn.webp"], "the rocket stands in the sky then");
  setStill(false);
  row("town-again").handlers.on_click({}, cx);
  assert.ok(row("town-rocket-up"));
  assert.equal(row("town-unlit-0"), null, "its windows stay lit");
  assert.deepEqual([...all(), row("town-again")], [0, 1, null], "the town goes on, with one rocket");
  pass(7000);
  assert.equal(row("town-rocket-up"), null);
  assert.ok(all()[0] >= 6 + 1, "and flies on");
});

test("the best day's picture keeps its line of light, with no rocket to fly", async () => {
  const { row, restOn, side, cx, settle } = await sidebar(
    town({ ...flying, most: true, rocket: null, fresh: [], ready: null }),
  );
  row("hq-shipped");
  side.agents.town.tick(cx);
  await settle();
  const card = restOn("hq-shipped");
  assert.equal(shownIn(card)[0], "shipped-town/drawn.webp");
  assert.equal(find(card, "town-again"), null);
  assert.ok(spinning(find(card, "town-flies")) > 0, "its smoke rises");
});

test("with less motion asked for, what's new in the town is lit from the start", async () => {
  const { row, restOn, side, cx, settle } = await sidebar(town());
  row("hq-shipped");
  side.agents.town.tick(cx);
  await settle();
  setStill(true);
  try {
    assert.deepEqual(shownIn(restOn("hq-shipped")), ["shipped-town/drawn.webp"]);
  } finally {
    setStill(false);
  }
});

test("a picture from before what's on it could move is still there until the new one is drawn, with its snow", async () => {
  const { row, restOn, side, cx, settle } = await sidebar(town({ drawing: FITS, fresh: [] }));
  row("hq-shipped");
  side.agents.town.tick(cx);
  await settle();
  assert.deepEqual(shownIn(restOn("hq-shipped")), ["shipped-town/drawn.webp"]);
});

test("yesterday's town never stands for today's, and until today's is drawn the card is the list", async () => {
  const { row, restOn, side, cx, settle } = await sidebar(town({ now: Date.now() - 86_400_000 }));
  row("hq-shipped");
  side.agents.town.tick(cx);
  await settle();
  const card = restOn("hq-shipped");
  assert.deepEqual(shownIn(card), []);
  assert.match(text(card), /^Shipped3 todayAdd a menu/);
});

// The list once it's been measured, with `tall` px for all of it, of which the agents take 200.
const measured = ({ side, cx }, tall) => {
  for (const [id, height] of [
    ["sheet-agents-part", tall],
    ["sheet-agents-room", tall],
    ["agents-block", 200],
  ])
    find(side.render(cx), `${id}-size`).handlers.on_size_change({ height }, cx);
};
test("the small town stands at the sidebar's bottom however long the list is, with who runs now but HQ, and its houses open no card of the same town", async (t) => {
  atOne(t);
  const list = town({ strip: "drawn-strip.webp", pets: "pets.webp", stripHigh: 50, stripSpans: 134 }),
    one = await sidebar({
      ...list,
      terminals: [hq, worker("nav"), rested("menu")],
      shared: { "tc.yours": { menu: { says: "Answer 197", id: 197, path: null, question: "197|menu" } } },
    }),
    { row, side, cx, settle, restOn } = one;
  measured(one, 900);
  row("hq-shipped");
  side.agents.town.tick(cx);
  await settle();
  assert.ok(row("town-pet-nav") && row("town-pet-menu"));
  assert.equal(row("town-pet-hq"), null);
  localStorage.removeItem("town.said");
  side.agents.strip.tick(cx, { log: [], scrolled: 0 });
  assert.equal(text(row("town-says")), "I need you: 197");
  // Minimized for a while, in which one shipped.
  one.fire();
  one.beat();
  t.mock.timers.tick(20 * 60_000);
  list.log.unshift(shippedAt("d", Date.now() - 60_000, "fix(nav): close it"));
  one.beat();
  one.fire();
  t.mock.timers.tick(3000);
  one.beat();
  assert.equal(text(row("town-says")), "1 shipped while you were away");
  const { on_hover, on_click } = row("town-strip").handlers;
  assert.deepEqual([on_hover, row("row-town-shipped"), typeof on_click], [undefined, null, "function"]);
  assert.equal(row("shipped-today"), null, "HQ's row says it, so Activity's heading has no card");
  assert.equal(style(find(side.render(cx), "town-strip-all"), "h"), 142);
});

test("with no HQ running, the card on what shipped is on Activity's words", async (t) => {
  atOne(t);
  const one = await sidebar({
      ...town({ strip: "drawn-strip.webp", pets: "pets.webp", stripHigh: 50, stripSpans: 134 }),
      terminals: [rested("menu")],
      agents: [{ ...rested("menu"), pane: "p2", tab: "t2", space: "s1", space_name: "app", tab_name: "2", seq: 2 }],
    }),
    { row, restOn } = one;
  measured(one, 900);
  one.side.agents.town.tick(one.cx);
  await one.settle();
  assert.equal(row("hq-shipped"), null);
  assert.match(text(row("activity-today")), /today/);
  restOn("shipped-today");
  assert.match(text(row("shipped-today-inside")), /shipped today/);
});

test("with HQ running but Agents folded, so its count is out of sight, the card is on Activity's words too", async (t) => {
  atOne(t);
  const one = await sidebar({
    ...town({ strip: "drawn-strip.webp", pets: "pets.webp", stripHigh: 50, stripSpans: 134 }),
  });
  measured(one, 900);
  one.side.agents.town.tick(one.cx);
  await one.settle();
  one.row("hq-shipped");
  assert.equal(one.row("shipped-today"), null, "HQ's row has it");
  one.side.fold(one.cx);
  one.restOn("shipped-today");
  assert.match(text(one.row("shipped-today-inside")), /shipped today/);
});

test("a session Herdr says has an error, or is in no state we know, stands in the small town like any other", async (t) => {
  atOne(t);
  for (const status of ["error", "unknown"]) {
    const one = await sidebar({
      ...town({ strip: "drawn-strip.webp", pets: "pets.webp", stripHigh: 50, stripSpans: 134 }),
      terminals: [hq, worker("nav", { status }), rested("menu")],
      agents: [
        { ...rested("menu"), status, pane: "p2", tab: "t2", space: "s1", space_name: "app", tab_name: "2", seq: 2 },
      ],
    });
    measured(one, 900);
    one.row("hq-shipped");
    one.side.agents.town.tick(one.cx);
    await one.settle();
    assert.ok(one.row("town-pet-nav") && one.row("town-pet-menu"), status);
  }
});

test("a session in the small town has the card of its row on a rest, its doc in it, the row's menu on a right click, and a click goes to it", async (t) => {
  atOne(t);
  const one = await sidebar({
      ...town({ strip: "drawn-strip.webp", pets: "pets.webp", stripHigh: 50, stripSpans: 134 }),
      terminals: [hq, worker("nav"), rested("menu")],
    }),
    { row, side, cx, settle, restOn } = one;
  measured(one, 900);
  row("hq-shipped");
  side.agents.town.tick(cx);
  await settle();
  side.agents.work.of = ((of) => (k) => ({
    ...of.call(side.agents.work, k),
    plan: { path: "C:/docs/nav/plan.md", title: "Fix the nav" },
  }))(side.agents.work.of);
  restOn("agent-nav");
  const usual = text(row("agent-nav-inside"));
  assert.match(usual, /Fix the nav/);
  restOn("town-nav");
  assert.equal(text(row("town-nav-inside")), usual);
  assert.equal(row("agent-nav-inside"), null, "one card at a time");
  // Beside the sidebar and not beside whoever it's about, which would cover the others.
  const at = row("town-pet-nav"),
    past = style(find(side.render(cx), "town-strip-all"), "w") - style(at, "left") - style(at, "w");
  assert.ok(past > 20);
  assert.ok(style(row("town-nav-inside"), "ml") >= past, `${style(row("town-nav-inside"), "ml")} past ${past}`);
  assert.equal(side.agents.cards.rows.get("town-nav").lights, "town-pet-nav", "counted as the character's");
  host.ran.length = 0;
  row("town-pet-nav").handlers.on_click({}, { ...cx, stop_propagation() {} });
  const went = JSON.stringify(host.ran);
  host.ran.length = 0;
  row("agent-nav").handlers.on_click({}, { ...cx, stop_propagation() {} });
  assert.ok(went.includes("nav"));
  assert.equal(went, JSON.stringify(host.ran), "where a click on its row goes");
  row("town-pet-nav").handlers.on_mouse_down({ position: { x: 5, y: 5 } }, { ...cx, stop_propagation() {} });
  const [, menu] = host.ran.findLast(([name]) => name === "openOverlay");
  assert.deepEqual(menu.props.target, { address: "nav", doc: "C:/docs/nav/plan.md", pinned: false });
  assert.equal(row("town-nav-inside"), null, "the menu takes the card's place");
  // One nothing is known of yet still says who it is.
  assert.equal(row("town-pet-nav-face").tip, undefined);
  side.agents.carded = () => null;
  assert.match(row("town-pet-nav-face").tip ?? "", /^nav/);
});

// Lays the sidebar out in `total` px, under `agents` px of agents, until nothing moves any more: the town takes its place first, and the list
// has the rest. Says how high the town is, and how many rows of Activity there are over it.
const placeIn = (one, total, agents) => {
  const { side, cx, fire } = one,
    townTall = (root) => style(find(root, "town-strip-all"), "h") ?? 0;
  let root;
  for (let i = 0; i < 6; i++) {
    root = side.render(cx);
    const size = (id, height) => find(root, `${id}-size`)?.handlers.on_size_change({ height }, cx);
    size("sheet-agents-part", total + TOP);
    size("sheet-agents-room", total - townTall(root));
    size("agents-block", agents);
    for (const { id, heading } of side.sections.laid) if (heading) size(id.replace(" ", "-"), 28);
    size("rows-activity", 28 * (side.sections.fit === undefined ? 8 : side.sections.fit + 1));
    side.sections.moved(cx);
    fire();
  }
  root = side.render(cx);
  return { town: townTall(root), rows: side.sections.fit };
};
const { TOP } = await loadMod("tc-side/top-heading.js");
const busyDay = () => {
  const now = Date.now(),
    log = Array.from({ length: 90 }, (_, i) => shippedAt(`s${i}`, now - (i + 1) * 60_000, `feat: thing ${i}`));
  return { ...town({ strip: "drawn-strip.webp", pets: "pets.webp", stripHigh: 68, stripSpans: 134 }), log };
};

test("the town keeps its place under a long Activity, which has fewer rows for it, and pressing for all of them doesn't push it out", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] }),
    tall = placeIn(one, 1700, 520);
  assert.equal(tall.town, 142);
  const list = 520 + 28 * (tall.rows + 1);
  assert.ok(list < 1700 - 142 && list > 1700 - 142 - 3 * 28, `${tall.rows} rows end right over it`);
  assert.equal(text(one.row("activity-more")), `Show ${90 - tall.rows} more`);
  one.row("activity-more").handlers.on_click(null, one.cx);
  assert.equal(text(one.row("activity-more")), "Show fewer");
  assert.equal(style(one.row("town-strip-all"), "h"), 142);
});

test("a short sidebar has the small town while Activity can't keep its rows, and none only once the agents don't fit over that", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] });
  assert.equal(placeIn(one, 900, 440).town, 142);
  const short = placeIn(one, 760, 440);
  assert.ok(short.town > 50 && short.town < 80, `${short.town}`);
  assert.equal(short.rows, 7, "Activity's rows don't go below what it always had");
  assert.equal(placeIn(one, 550, 440).town, short.town, "with every agent in sight over what's kept of the rest");
  assert.equal(placeIn(one, 500, 440).town, 0);
});

test("a session that ends and one that starts change neither the town nor Activity's rows", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] });
  // A row, and one alone in its group, whose heading goes with it. At every height round where the town gets small, and further up.
  for (const session of [55, 89])
    for (const total of [770, 800, 830, 860, 890, 920, 1300, 1700]) {
      placeIn(one, total, 440);
      const more = placeIn(one, total, 440 + session),
        after = [440, 440 + session, 440, 440 + session].map((agents) => placeIn(one, total, agents));
      for (const { town, rows } of after)
        assert.deepEqual([town, rows], [more.town, more.rows], `${session}px in ${total}px`);
    }
});

test("room a session left is taken once it has been free for two minutes, so no gap stays over the town", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] }),
    before = placeIn(one, 1700, 440),
    during = placeIn(one, 1700, 440 + 89);
  assert.ok(during.rows < before.rows);
  assert.equal(placeIn(one, 1700, 440).rows, during.rows);
  t.mock.timers.tick(60_000);
  assert.equal(placeIn(one, 1700, 440).rows, during.rows);
  t.mock.timers.tick(61_000);
  assert.equal(placeIn(one, 1700, 440).rows, before.rows);
});

test("a draw that comes late doesn't take the town out", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] }),
    { side, cx, fire } = one;
  placeIn(one, 1000, 440);
  const root = side.render(cx);
  find(root, "sheet-agents-part-size").handlers.on_size_change({ height: 600 + TOP }, cx);
  find(root, "sheet-agents-room-size").handlers.on_size_change({ height: 600 - 142 }, cx);
  for (let i = 0; i < 6; i++) {
    side.sections.moved(cx);
    fire();
  }
  const { town } = placeIn(one, 600, 440);
  assert.ok(town > 50 && town < 80, `${town}`);
});

test("on a day with nothing yet an empty town is drawn for the sidebar, with only the ground until then, and yesterday's never stands there", async (t) => {
  atOne(t);
  const asked = [],
    yesterday = new Date().setHours(-3, 0, 0, 0),
    one = await sidebar({
      ...town({ strip: "drawn-strip.webp", pets: "pets.webp", stripHigh: 50, stripSpans: 134, now: yesterday }),
      log: [],
      exec: async (_command, [script, told]) => {
        if (!script.endsWith("draw-town.mjs")) return new Promise(() => {});
        asked.push(JSON.parse(told));
        return { code: 0, stdout: JSON.stringify({ waits: "on battery" }) };
      },
    }),
    { row, side, cx, settle } = one,
    tick = async (after) => {
      row("agents-block");
      side.agents.town.tick(cx, Date.now() + after);
      await settle();
      await settle();
    };
  measured(one, 900);
  await tick(31_000);
  await tick(60_000);
  assert.deepEqual(
    asked.map(({ rows }) => rows),
    [[]],
  );
  assert.ok(row("town-ground"));
  assert.equal(row("town-strip-drawn"), null);
});

test("snow comes down for as long as the card is open, never over its words, and with less motion asked for not at all", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2027, 0, 15, 13).getTime() });
  const { restOn, row, pass, side, cx, settle } = await sidebar(town({ fresh: [] })),
    has = (name) => (node) => node.calls?.some(([its]) => its === name),
    falls = () => findAll(row("town-falls"), has("spin")),
    openings = () => findAll(row("town-falls"), has("overflow_hidden"));
  row("hq-shipped");
  side.agents.town.tick(cx);
  await settle();
  restOn("hq-shipped");
  assert.ok(falls().length >= 4);
  assert.equal(openings().length, falls().length);
  for (const one of openings()) {
    const [left, high] = ["left", "h"].map((name) => style(one, name));
    assert.ok(left >= 234 || high + 47 <= style(row("town-falls"), "h"), `from ${left}, ${high} high`);
  }
  assert.equal(
    findAll(row("town-falls"), has("transition")).length,
    0,
    "a slide draws the whole sidebar at every frame",
  );
  const many = falls().length;
  pass(60_000);
  assert.equal(falls().length, many);
  side.agents.cards.reset();
  setStill(true);
  restOn("hq-shipped");
  assert.equal(falls().length, 0);
  setStill(false);
  assert.ok(falls().length > 0);
  // Behind another window it's still, and what beats four times a second is what sees it go and come.
  const real = globalThis.window;
  let isFront = false;
  globalThis.window = { ...real, is_window_active: () => isFront };
  t.after(() => (globalThis.window = real));
  let draws = 0;
  side.agents.town.redraw = () => draws++;
  side.agents.town.tick(cx);
  side.agents.town.tick(cx);
  assert.deepEqual([falls().length, draws], [0, 1]);
  isFront = true;
  side.agents.town.tick(cx);
  assert.equal(draws, 2);
  assert.ok(falls().length > 0);
});

test("a shooting star comes by now and then on a clear night, one at a time, and none once the card is gone", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2027, 0, 15, 23).getTime() });
  const noon = new Date(2027, 0, 15, 22).getTime(),
    one = await sidebar(town({ ...flying, now: noon, fresh: [] })),
    { row, restOn, side, cx, settle, pass } = one,
    stars = () => findAll(row("town-flies"), (n) => n.kind === "svg" && /town-star/.test(n.arg)).length;
  row("hq-shipped");
  side.agents.town.tick(cx);
  await settle();
  side.agents.town.saw(Date.now(), side.agents.town.pictures[0], 99);
  restOn("hq-shipped");
  const seen = [];
  for (let s = 0; s < 240; s++) {
    pass(1000);
    seen.push(stars());
  }
  const starts = seen.flatMap((many, s) => (many && !seen[s - 1] ? [s] : []));
  assert.ok(Math.max(...seen) === 1 && starts.length >= 3 && starts.length <= 7, `${starts}`);
  assert.ok(starts[0] < 20 && starts.slice(1).every((s, i) => s - starts[i] > 30), `${starts}`);
  // With nobody looking none comes, and nothing draws for one.
  const real = globalThis.window;
  let isFront = false;
  globalThis.window = { ...real, is_window_active: () => isFront };
  t.after(() => (globalThis.window = real));
  side.agents.town.tick(cx);
  const asked = side.agents.town.redraw;
  let behind = 0;
  side.agents.town.redraw = () => behind++;
  pass(300_000);
  assert.equal(behind, 0);
  side.agents.town.redraw = asked;
  isFront = true;
  side.agents.town.tick(cx);
  let back = 0;
  for (let s = 0; s < 80; s++) {
    back += stars();
    pass(1000);
  }
  assert.ok(back > 0, "and they come by again once you're back");
  side.agents.cards.reset();
  let draws = 0;
  side.agents.town.redraw = () => draws++;
  pass(300_000);
  assert.equal(draws, 0);
});

test("the town is drawn a while after the last thing shipped, once, with nothing said of what it was, and later when the computer can't now", async (t) => {
  atOne(t);
  const asked = [],
    says = [{ waits: "memory is short" }, { drawn: "new" }];
  const { row, side, cx, settle } = await sidebar({
      ...town({ key: "old" }),
      exec: async (_command, [script, told]) => {
        if (!script.endsWith("draw-town.mjs")) return new Promise(() => {});
        asked.push(told);
        return { code: 0, stdout: JSON.stringify(says[asked.length - 1]) };
      },
    }),
    tick = async (after) => {
      row("hq-shipped");
      side.agents.town.wants.at = now + after;
      side.agents.town.tick(cx, now + after);
      await settle();
      await settle();
      return asked.length;
    },
    now = Date.now();
  assert.equal(await tick(0), 0, "it first looks at what's drawn");
  assert.equal(await tick(2000), 0, "more may ship right after");
  assert.equal(await tick(20_000), 1);
  assert.deepEqual(JSON.parse(asked[0]).fresh, ["a", "b", "c"]);
  assert.doesNotMatch(asked[0], /menu|nav/, "other programs can read a command's words");
  assert.equal(await tick(30_000), 1, "it leaves a computer short on memory alone for a while");
  assert.equal(await tick(210_000), 2);
  row("hq-shipped");
  side.agents.town.tick(cx, Date.now() + 600_000);
  await settle();
  await settle();
  assert.equal(asked.length, 2, "nobody has drawn the row in a while, so there's no card to draw for");
});

test("a town is on the card from the moment it's drawn, and the words over it keep up while another waits its turn", async (t) => {
  atOne(t);
  let list = null;
  const { log } = town(),
    noon = new Date().setHours(12, 0, 0, 0),
    // Two yesterday and one the day before, or it can't know it has all of yesterday.
    before = [24, 25, 48].map((hours) => shippedAt(`y${hours}`, noon - hours * 3_600_000, `fix: a ${hours}`)),
    { row, side, cx, settle } = await sidebar({
      log: [...log, ...before],
      readTextFile: async (path) => (path.endsWith("town.json") ? list : null),
      exec: async (_command, [script]) =>
        script.endsWith("draw-town.mjs")
          ? { code: 0, stdout: JSON.stringify({ waits: "on battery" }) }
          : new Promise(() => {}),
    }),
    its = side.agents.town,
    says = () => saysOf(its.asked.day);
  let draws = 0,
    now = Date.now();
  its.redraw = () => draws++;
  const tick = async (after) => {
    now += after;
    its.wants.at = now;
    its.tick(cx, now);
    await settle();
    await settle();
  };
  row("hq-shipped");
  await tick(0);
  assert.equal(says(), "1 more than yesterday");
  await tick(1000);
  await tick(20_000); // Now it's on battery, and waits.
  const { rows } = its.wants;
  its.today(theme(), [{ ...rows[0], entry: { ...rows[0].entry, id: "d" } }, ...rows], its.wants.log);
  draws = 0;
  await tick(1000);
  assert.deepEqual([says(), draws], ["2 more than yesterday", 1]);
  // Another window drew it.
  list = JSON.stringify({
    pictures: [{ key: its.asked.key, drawing: DRAWING, theme: "dark", now, rows: [], fresh: [] }],
  });
  its.today(theme(), [...its.wants.rows], its.wants.log);
  its.read = false; // As when something ships.
  draws = 0;
  await tick(1000);
  assert.deepEqual([its.pictures.length, draws], [1, 1]);
  list = list.replace(`"drawing":${DRAWING}`, '"drawing":0');
  await its.load(cx);
  assert.equal(
    its.pictures.length,
    0,
    "one from before the drawing changed doesn't have its floors where they're pointed at",
  );
});

test("a town this code can't use is asked for once, not four times a second", async (t) => {
  atOne(t);
  let asks = 0;
  const { row, side, cx, settle } = await sidebar({
      ...town({ drawing: 0 }),
      exec: async (_command, [script]) => {
        if (!script.endsWith("draw-town.mjs")) return new Promise(() => {});
        asks++;
        return { code: 0, stdout: JSON.stringify({ drawn: "drawn" }) };
      },
    }),
    its = side.agents.town;
  row("hq-shipped");
  for (let i = 0; i < 240; i++) {
    t.mock.timers.tick(250);
    its.wants.at = Date.now();
    its.tick(cx);
    await settle();
  }
  assert.equal(asks, 1);
});

test("past midnight, yesterday's town isn't drawn again as the new day's", async (t) => {
  atOne(t);
  const asked = [],
    { row, side, cx, settle } = await sidebar({
      ...town({ key: "old" }),
      exec: async (_command, args) => {
        if (!args[0].endsWith("draw-town.mjs")) return new Promise(() => {});
        asked.push(args);
        return { code: 0, stdout: "{}" };
      },
    }),
    its = side.agents.town,
    midnight = new Date().setHours(24, 0, 0, 0);
  row("hq-shipped");
  for (let at = 1000; at < 100_000; at += 13_000) {
    its.wants.at = midnight + at;
    its.tick(cx, midnight + at);
    await settle();
    await settle();
  }
  assert.equal(asked.length, 0);
});

test("with several projects on the go each thing says its own, and a press on the count shows them all", async () => {
  const noon = new Date().setHours(12, 0, 0, 0),
    log = [
      shippedAt("a", noon + 1, "feat: add a menu"),
      shippedAt("b", noon, "fix: keep the row", { repo: "billing" }),
    ];
  const { row, restOn, cx } = await sidebar({ log });
  const only = () => host.state.shared["tc.projects.only"];
  Object.assign(host.state.shared, {
    "tc.projects": { active: ["app", "billing"], of: {}, names: {}, spaces: {} },
    "tc.projects.only": "app",
  });
  assert.equal(
    text(restOn("hq-shipped")),
    "Shipped2 todayAdd a menuin app12:00pmKeep the rowin billing12:00pm",
    "the switch over the pages leaves the sidebar whole",
  );
  row("shipped-card-a").handlers.on_click({}, cx);
  assert.equal(only(), "app");
  row("hq-shipped").handlers.on_click({}, cx);
  assert.equal(only(), null);
});

test("with nothing shipped today HQ's row has no count", async () => {
  assert.equal((await sidebar({ log: [] })).row("hq-shipped"), null);
});

// Tommy, 12/24: nothing he answers gets it going before the limit resets.
test("a session at its usage limit waits, saying when that resets, and any other error still needs you", async () => {
  const NEEDS = "agent-section-status-blocked",
    WAITS = "agent-section-status-working",
    failed = (msg, more = {}) =>
      worker("nav", { status: "error", report: { app: "claude-code", state: "error", msg }, ...more });
  const at = async (state, folders = {}) => {
    const { row, side } = await sidebar({ workers: [state], folders });
    return {
      heads: [row(NEEDS), row(WAITS)].map(Boolean),
      says: text(row("says-nav")),
      needs: side.agentsSays(true).needs,
      stopped: side.agents.stopped().length,
      marks: side.agents.tabMarks(),
      home: side.agents.forHome().find(({ address }) => address === "nav").says,
    };
  };
  const waits = (says) => ({ heads: [false, true], says, needs: 0, stopped: 0, marks: {}, home: says });
  for (const [msg, says] of [
    ["You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)", "Resets 7pm"],
    ["You've hit your 5-hour limit · resets 1:20am (America/Los_Angeles) · out of usage credits", "Resets 1:20am"],
    ["You've hit your weekly limit · resets Dec 27, 9am (America/Los_Angeles)", "Resets Dec 27, 9am"],
    ["You've hit your Opus limit · resets Dec 27, 9am (America/Los_Angeles)", "Resets Dec 27, 9am"],
  ])
    assert.deepEqual(await at(failed(msg)), waits(says), msg);
  const msg = "You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)",
    second = Math.round(Date.now() / 1000);
  assert.deepEqual(await at(failed(msg), { nav: { ahead: 3 } }), waits("Resets 7pm"), "whatever its work is at");
  for (const [resets, says] of [
    [second + 60, "Resets 7pm"],
    [second - 60, "Limit reset at 7pm"],
  ])
    assert.equal((await at(failed(msg, { labels: { limits: `5h:100:${resets} 7d:40:` } }))).says, says);
  const opus = failed("You've hit your Opus limit · resets 9am", { labels: { limits: `5h:12:${second - 60} 7d:40:` } });
  assert.equal((await at(opus)).says, "Resets 9am", "the 5-hour one's reset isn't its own");
  for (const other of [
    "You've hit your monthly spend limit · /usage-credits to raise it",
    "You've hit your org's monthly spend limit · contact your admin to increase it",
    "API Error: Connection lost mid-response.",
    "API Error: Request rejected (429) · This request would exceed your account's rate limit. Please try again later.",
  ]) {
    const { heads, needs, stopped } = await at(failed(other));
    assert.deepEqual([heads, needs, stopped], [[true, false], 1, 1], other);
  }
  const working = await at(worker("nav", { status: "working", report: { msg: "Fixing it" } }));
  assert.deepEqual([working.heads, working.says], [[false, true], "Fixing it"], "back at work");
});

test("what a session's last words ask is read off its terminal once a turn", async () => {
  const screen = (words) => ({ code: 0, stdout: `● ${words}\n\n✻ Baked for 2s\n` }),
    reads = { nav: screen("It's ready. Want me to push it?") };
  const { side, cx, row, settle } = await sidebar({ workers: [worker("nav", { status: "done", turn: 3 })], reads });
  cx.sleep = async () => {};
  const k = host.state.terminals.find(({ address }) => address === "nav"),
    read = async () => {
      row("says-nav");
      side.sections.work.ahead(cx);
      for (let i = 0; i < 6; i++) await settle();
      return side.sections.work.asks(k);
    };
  assert.equal(side.sections.work.asks(k), undefined, "not read yet");
  const screenNow = reads.nav;
  reads.nav = { code: 1, stdout: "" };
  assert.equal(await read(), undefined, "a read that failed is tried again");
  reads.nav = screenNow;
  assert.equal(await read(), "Want me to push it?");
  k.turn = 4;
  assert.equal(side.sections.work.asks(k), undefined, "another turn");
  reads.nav = screen("Pushed.");
  assert.equal(await read(), null);
});

test("a status with no count says since when, for live work when it shipped, and leaves out a time that doesn't fit", async () => {
  const { clock, day } = await loadMod("../shared/format.js"),
    MIN = 60_000,
    now = Date.now(),
    at = async (ago, more = {}, width = 455) => {
      const { row } = await sidebar({ workers: [worker("nav", { status_ms: now - ago, ...more })], width });
      return text(row("mark-nav"));
    };
  const stopped = { status: "blocked", report: { msg: "Run this?" } };
  assert.equal(await at(65 * MIN, stopped), `Needs you${clock(now - 65 * MIN)}`);
  assert.equal(await at(65 * MIN, { status: "working" }), `Working${clock(now - 65 * MIN)}`);
  assert.equal(await at(11 * 60 * MIN, stopped), `Needs you${clock(now - 11 * 60 * MIN)}`, "past midnight too");
  assert.equal(await at(72 * 60 * MIN, stopped), `Needs you${day(now - 72 * 60 * MIN)}`);
  assert.equal(await at(24 * 60 * MIN, stopped, 362), "Needs you", "Yesterday has no room there");
  const live = {
    log: [
      { id: "e2", at: now - 80 * MIN, kind: "read", title: "How the nav waits", by: "nav", links: [] },
      { id: "e1", at: now - 90 * MIN, kind: "shipped", title: "The nav waits", by: "nav", links: [] },
    ],
    pushes: [push("nav", "passed")],
    localStorageMore: { "agents.changed": JSON.stringify({ nav: { s: "idle", at: now - 5 * MIN } }) },
    width: 455,
  };
  const { row } = await sidebar({ workers: [worker("nav")], ...live });
  assert.equal(text(row("mark-nav")), `Shipped${clock(now - 90 * MIN)}`, "neither a later turn nor a doc moves it");
  const unknown = await sidebar({ workers: [worker("nav")], ...live, log: [] });
  assert.equal(text(unknown.row("mark-nav")), "Shipped", "and one that isn't in the log says no time");
});

test("the card of any agent draws, in each state Herdr can say it's in", async (t) => {
  atOne(t); // Just past midnight one that finished ten minutes ago did so yesterday.
  for (const [status, says] of [
    ["idle", /Nothing new since/],
    ["done", /Finished at|Nothing new since/],
    ["working", /Working since/],
    ["blocked", /Needs you since/],
    ["error", /Needs you/],
    ["unknown", /Nothing new/],
  ]) {
    // Herdr lists one that has a tab, and another is under HQ.
    const nav = worker("nav", { status, status_ms: Date.now() - 600_000 }),
      menu = { ...nav, address: "menu", name: "menu", parent: null, cwd: "/code/menu" },
      agents = [{ ...menu, pane: "p2", tab: "t2", space: "s1", space_name: "app", tab_name: "2", title: "", seq: 2 }],
      { rest } = await sidebar({ workers: [nav, menu], agents });
    for (const name of ["nav", "menu"]) assert.match(text(rest(name)), says, `${name}: ${status}`);
  }
});

test("a card says when it finished and how long it worked, each only where that's known", async () => {
  const { timeSaid } = await loadMod("../shared/work-states.js"),
    MIN = 60_000,
    now = new Date(2026, 11, 24, 10, 30).getTime(),
    ago = (minutes) => now - minutes * MIN,
    says = (state, times) => timeSaid(state, times, now);
  assert.equal(
    says("done", { since: ago(12), worked: 65 * MIN }),
    "Finished at 10:18am, 12 minutes ago, after 1h 5m of work",
  );
  assert.equal(says("done", { since: ago(12) }), "Finished at 10:18am, 12 minutes ago");
  assert.equal(says("working", { since: ago(40), worked: 5 * MIN }), "Working since 9:50am");
  assert.equal(says("blocked", { since: ago(28) }), "Needs you since 10:02am");
  assert.equal(says("blocked", { since: ago(660) }), "Needs you since yesterday at 11:30pm");
  assert.equal(says("shipped", { since: ago(2), shippedAt: ago(10) }), "Shipped at 10:20am, 10 minutes ago");
  assert.equal(says("shipped", { since: ago(2) }), null, "a later turn isn't when it shipped");
  for (const state of ["done", "working", "blocked", "wrong", "next"]) assert.equal(says(state), null);
});

// Minutes since midnight. `h` is what Herdr says: when the session's status began, by its own word for it.
const watched = async () => {
  const { AgentList } = await loadMod("tc-side/agents.js"),
    MIN = 60_000;
  for (const key of ["agents.looked", "agents.changed"]) localStorage.setItem(key, "");
  const list = new AgentList({ timer: { every() {} } }, false),
    turns = { nav: 0 };
  let since = 0,
    raw = "idle";
  // Looked at each minute from `from` to `to`, shown as `status`, while Herdr has it as `is` since `began`.
  const look = (
    from,
    to,
    status,
    { is = status, began = is === raw ? since : from, address = "nav", ...more } = {},
  ) => {
    if (raw === "working" && is !== "working") turns.nav++;
    [raw, since] = [is, began];
    const isOwn = is === status;
    for (let m = from; m <= to; m++)
      list.track(
        [
          {
            address,
            status,
            own: isOwn ? began * MIN : null,
            stopped: is === "working" ? null : began * MIN,
            turn: turns.nav,
            ...more,
          },
        ],
        m * MIN,
      );
  };
  return {
    list,
    look,
    none: (from, to) => {
      for (let m = from; m <= to; m++) list.track([], m * MIN);
    },
    turned: (n = 1) => (turns.nav += n),
    says: (address = "nav") => {
      const at = list.began(address),
        { worked } = list.changed[address];
      return [at === null ? null : at / MIN, worked == null ? null : worked / MIN];
    },
  };
};

test("since when a session stands as it does is Herdr's word for it, and how long it worked is what the sidebar saw", async () => {
  const { look, says } = await watched();
  look(100, 109, "idle", { began: 40 });
  assert.equal(says()[0], 40, "it had rested since before anyone looked");
  look(110, 129, "working");
  look(130, 139, "blocked");
  look(140, 149, "working");
  look(150, 160, "done");
  assert.deepEqual(says(), [150, 30], "the time it waited for you isn't work");
  look(161, 165, "working");
  look(166, 170, "blocked", { is: "done" });
  assert.deepEqual(says(), [166, 5], "a question in its doc");
  look(400, 400, "done", { began: 166 });
  assert.equal(says()[0], 166, "and with that answered it finished when it stopped, not when you answered");
});

test("time nobody watched is never counted as work, nor guessed at", async () => {
  let it = await watched();
  it.look(100, 105, "idle");
  it.look(106, 130, "working");
  it.look(700, 705, "working");
  it.look(706, 707, "done");
  assert.deepEqual(it.says(), [706, null], "the computer slept while it worked");

  it = await watched();
  it.look(100, 105, "idle");
  it.look(106, 130, "working");
  it.look(131, 140, "done");
  it.look(700, 701, "done");
  assert.deepEqual(it.says(), [131, 25], "Herdr was closed, and it did nothing meanwhile");
  it.turned(3);
  it.look(1400, 1401, "done", { began: 1200 });
  assert.deepEqual(it.says(), [1200, null], "and here it had other turns");

  it = await watched();
  it.look(100, 105, "idle");
  it.look(700, 705, "working", { began: 540 });
  it.look(706, 707, "done");
  assert.deepEqual(it.says(), [706, null], "it began, and then the computer slept");

  it = await watched();
  it.look(100, 105, "idle");
  it.look(106, 165, "working");
  it.look(166, 170, "working", { began: 166 });
  it.look(171, 172, "done");
  assert.deepEqual(
    it.says(),
    [171, 65],
    "let through at a prompt before anyone looked, it goes on with what it was at",
  );

  it = await watched();
  it.look(100, 105, "idle");
  it.look(700, 705, "blocked");
  it.look(706, 710, "working");
  it.look(711, 712, "done");
  assert.deepEqual(it.says(), [711, null], "it had worked before it asked");

  it = await watched();
  it.look(100, 105, "idle", { address: "mac/t1" });
  it.look(106, 130, "working", { address: "mac/t1" });
  it.none(131, 400);
  it.look(401, 401, "done", { address: "mac/t1", began: 140 });
  assert.deepEqual(it.says("mac/t1"), [140, null], "its computer was away");

  it = await watched();
  it.look(100, 130, "working");
  it.none(131, 900);
  it.look(901, 903, "blocked", { is: "done", born: 890 * 60_000, began: 900 });
  assert.deepEqual(it.says(), [null, null], "another session with that address");
});

test("what only the sidebar can tell of a session has a time only where it was seen to begin", async () => {
  let it = await watched();
  it.look(98, 99, "idle");
  it.look(100, 110, "working");
  it.look(111, 120, "waiting", { is: "working" });
  assert.deepEqual(it.says(), [111, 11]);
  it.look(121, 125, "working");
  assert.equal(it.says()[0], 121, "it works again, though Herdr says it did all along");
  it.look(126, 130, "waiting", { is: "done", unsure: true });
  assert.equal(it.says()[0], null, "GitHub wasn't asked for a while, so its CI can have failed long before");
  it.look(700, 700, "wrong", { is: "done", began: 126 });
  assert.equal(it.says()[0], null);
  it.look(701, 702, "idle", { is: "done", began: 126 });
  it.look(703, 710, "blocked", { is: "done", began: 126 });
  it.look(900, 900, "blocked", { is: "done", began: 126 });
  assert.equal(it.says()[0], 703, "a question it still waits on after a night");
});

test("what the log says is kept until it grows or the day turns, and a draw cut off on the way leaves nothing half done", () => {
  let cut = false;
  const entry = (id, kind, at) => ({
    ...{ id, at, by: "nav", title: id, change: "", repo: "shop" },
    get kind() {
      if (cut) throw new Error("cut off at 50ms");
      return kind;
    },
  });
  const log = { entries: [] },
    work = new Work({ rows: () => [] }, log, false),
    noon = new Date(2026, 11, 24, 12).getTime(),
    k = { name: "nav", address: "t1", created_ms: 1 };
  const look = (now) => work.look(new Set(["t1"]), now);
  look(noon);
  assert.deepEqual([work.shipped.length, work.shippedAt(k)], [0, null]);

  log.entries = [entry("a", "shipped", noon)];
  cut = true;
  assert.throws(() => look(noon));
  cut = false;
  look(noon);
  assert.deepEqual([work.shipped.length, work.shippedAt(k)], [1, noon], "the next draw has it all");

  log.entries = [entry("b", "shipped", noon + 1), ...log.entries];
  look(noon + 2);
  assert.deepEqual([work.shipped.length, work.shippedAt(k)], [2, noon + 1]);

  look(noon + 24 * 60 * 60_000);
  assert.deepEqual([work.shipped.length, work.shippedAt(k)], [0, noon + 1], "a new day has none yet");
});

test("a link to a run or a pull request in the sidebar says it's on GitHub, as one from the log does", async () => {
  const { Sections } = await loadMod("../mods/tc-side/sections.js"),
    { LINKS } = await loadMod("../shared/links.js"),
    { told } = await loadMod("../shared/tell.js"),
    at = "https://github.com/me/app";
  Sections.prototype.tellLinks.call({
    log: { links: new Map() },
    pipeline: {
      found: [],
      rows: () => [
        { url: `${at}/pull/12`, number: 12, title: "One", state: "failed" },
        { url: `${at}/actions/runs/34`, name: "nightly", state: "failed" },
      ],
    },
    reviews: { found: [], rows: [] },
  });
  assert.deepEqual(
    [...told(LINKS).values()].map(({ what }) => what),
    ["Pull request #12 on GitHub", "CI run on GitHub"],
  );
});
