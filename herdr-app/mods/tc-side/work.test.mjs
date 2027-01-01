import "../../test/midday.mjs"; // First: no test here is under way as its day ends.
import { lookOfWords } from "../../test/words-look.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  host,
  loadMod,
  find,
  findAll,
  kids,
  saidNow,
  icons,
  style,
  text,
  theme,
  focus_handle,
  nested,
} from "../../test/fake-host.mjs";

const { stateColor } = await loadMod("../shared/work-states.js"),
  { Work, ofToday } = await loadMod("../mods/tc-side/work.js"),
  { storiesOf, storiesSoon } = await loadMod("../shared/stories.js"),
  { dress } = await loadMod("../shared/look.js"),
  { entriesIn, linesIn } = await import("../../shared/activity.js"),
  { clock } = await import("../../shared/format.js"),
  { setStill } = await import("../../shared/motion.js");
// A step still ahead and one that's done, as the sidebar's look has them.
const { next: ahead, done, skipped } = dress(theme()).look.steps;
// The step a row's own mark is on, by its id. Its name is on the card, so the row has no word for it.
const standsAt = (el) => {
  const step = (n) =>
    n.elementId?.match(/^here-.*-(\w+)$/)?.[1] ??
    // In a list the ring that turns is over the row, and its place has the check that waits unseen.
    (style(n, "opacity") === 0 ? n.elementId?.match(/^step-.*-(\w+)$/)?.[1] : null);
  return el ? (findAll(el, step).map(step)[0] ?? null) : null;
};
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
  wanted = [],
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
  side.sections.log.made = storiesOf({ entries: log, asks: wanted });
  side.sections.log.asks = wanted;
  side.sections.log.ready = true;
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
  // The right end of a row's first line, and the mark there of how it stands: its icon and that mark's color.
  const end = (id) => row(`steps-${id}`) ?? row(`state-${id}`),
    markOf = (id) => {
      const its = (n) => /^(here|state)-/.test(n.elementId ?? ""),
        [mark] = findAll(end(id), its).concat(row(`step-${id}-shipped`) ?? []),
        [sign] = findAll(mark, (n) => n.kind === "svg"),
        disc = findAll(mark, (n) => style(n, "bg"))[0];
      return [sign ? sign.arg.split("/").at(-1) : "dot", disc ? style(disc, "bg") : sign && style(sign, "text_color")];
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
    end,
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
    { row, end, slots, markOf } = await sidebar({ workers: [worker("nav")], pushes: [push("nav", "failed")] });
  assert.deepEqual(
    slots("nav"),
    [skipped, t.finished, skipped, skipped, stateColor(t, "wrong")],
    "it went in all the same, and what failed is on Shipped",
  );
  assert.match(text(row("status-nav")), /^CI failed/);
  assert.equal(text(end("nav")), "", "its marks say it, and the line under its name says what failed");
  assert.deepEqual(markOf("nav"), ["x-bold.svg", stateColor(t, "wrong")]);
  assert.equal(row(`work-push-${REPO}-main-nav`), null);
  assert.equal(row("steps-hq"), null, "HQ has no task of its own");
});

test("the number of an agent's pull request or ticket ends the line under its name, however long that is, and a press opens it", async () => {
  const pr = (branch, number) => ({
      number,
      title: `Work on ${branch}`,
      branch,
      review: "open",
      ci: "passed",
      url: `https://github.com/me/app/pull/${number}`,
      at: Date.now(),
    }),
    goal = "The list of everything keeps its place when you go back to it after a while",
    names = ["nav", "abc-12", "menu", "round-4", "both"],
    { row, side, cx } = await sidebar({
      width: 240,
      workers: names.map((name) => worker(name, { labels: { "tc.goal": goal }, status: "working" })),
      folders: { menu: { branch: "me/ABC-7-menu" }, both: { branch: "ABC-8", added: "+9" } },
      prs: [pr("nav", 412), pr("ABC-8", 7)],
      shared: { "tc.tickets": { "ABC-12": "https://tracker.example/ABC-12" } },
    }),
    opened = [];
  side.render(cx);
  cx.open_url = (url) => opened.push(url);
  assert.deepEqual(
    names.map((name) => text(row(`number-${name}`) ?? "")),
    ["#412", "ABC-12", "ABC-7", "", "#7"],
  );
  assert.equal(text(row("says-nav")), goal, "the number is no part of the words");
  assert.equal(text(kids(row("status-both")).at(-1)), "#7", "after its lines");
  const { folders } = side.sections.work.pipeline;
  const numberOf = (k) => side.sections.work.numberOf(worker("nav", k))?.says;
  assert.ok(folders["/code/menu"]);
  assert.equal(numberOf({ address: "box/y", name: "y", cwd: "/code/menu" }), undefined, "a folder of another computer");
  for (const [name, says] of [
    ["Fix the UTF-8 export", undefined],
    ["Fix abc-12 now", "ABC-12"],
  ])
    assert.equal(numberOf({ address: "z", name, title: name, labels: { "tc.agent": name }, cwd: "/code/z" }), says);
  let stopped = 0;
  cx.stop_propagation = () => stopped++;
  for (const name of ["nav", "abc-12"]) row(`number-${name}`).handlers.on_click({}, cx);
  assert.deepEqual(opened, ["https://github.com/me/app/pull/412", "https://tracker.example/ABC-12"]);
  assert.equal(stopped, 2, "and not the session as well");
  assert.equal(row("number-menu").handlers?.on_click, undefined, "a ticket whose page nobody knows is only words");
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
  assert.equal(text(row(id)), "Add sharedFix itNobody's on it\u2003CI failed on main");
  assert.ok(icons(row(id)).includes("arrow-up-right.svg"), "a press opens GitHub, so it has the arrow");
  assert.match(text(restOn(id)), /^Add sharedPushed to main in app by (Nav or Menu|Menu or Nav)/);
  assert.equal(
    text(find(side.render(cx), "agents-block")).includes("Add shared"),
    false,
    "it isn't in the agents' list",
  );
});

test("a folder of its own that went from one session to the next is the next one's, once the one before is at rest", async () => {
  const nav = { ahead: 5, branch: "sam/nav", main: "/code/app" },
    whose = async (status, { turn = 1, folder = nav, pushes } = {}) => {
      const page = await sidebar({
        terminals: [
          hq,
          worker("nav", { status, turn: 3 }),
          worker("menu", { cwd: "/code/nav", created_ms: 2, status: "working", turn }),
        ],
        workers: [worker("nav")],
        folders: { nav: folder },
        pushes,
      });
      page.side.render(page.cx);
      return [...page.side.sections.work.owned.keys()];
    };
  assert.deepEqual(await whose("idle"), ["menu"]);
  assert.deepEqual(await whose("done"), ["menu"], "or has finished and nobody looked");
  assert.deepEqual(await whose("idle", { turn: 0 }), ["nav"], "one just opened there made none of it");
  const made = { ...nav, ahead: 0, made: [["nav", Date.now() / 1000]] };
  assert.deepEqual(
    await whose("idle", { folder: made, pushes: [push("nav", "failed")] }),
    ["menu"],
    "or once it's pushed",
  );
  assert.deepEqual(await whose("working"), [], "with both at work it could be either's");
  assert.deepEqual(
    await whose("idle", { folder: { ...nav, main: "/code/nav" } }),
    [],
    "and in the repo's own folder too",
  );
});

test("every row of work has a mark in the column kept for it, and its folder goes without whose branches they are", async () => {
  const { row } = await sidebar({
      terminals: [
        hq,
        ...["sam-nav", "notes"].flatMap((name) =>
          ["one", "two"].map((n) => worker(`${name}-${n}`, { cwd: `/code/${name}`, status: "working" })),
        ),
      ],
      workers: [worker("sam-nav"), worker("notes")],
      folders: {
        "sam-nav": { ahead: 5, branch: "sam/nav", main: "/code/app" },
        notes: { added: "+9", files: ["a.md"], changed: 1, branch: "main" },
      },
      pushes: [push("gone", "failed")],
    }),
    first = (id) => icons(row(id))[0];
  assert.equal(first("work-to-push-/code/sam-nav"), "git-commit.svg");
  assert.equal(first("work-lines-/code/notes"), "square-pen.svg");
  assert.equal(first(`work-push-${REPO}-main-gone`), "git-commit.svg");
  assert.match(text(row("work-to-push-/code/sam-nav")), /^5 commits in nav/);
  const { folderName } = await loadMod("tc-side/pipeline.js"),
    site = { checkout: "/code/docs-site", branch: "docs/typo", main: "/code/docs-site" };
  assert.equal(folderName(site), "docs-site", "a repo's own folder has its whole name");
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
  assert.match(await card("done"), /Nav\spushed\sit\sand\shas\sstoppedFix itDismiss/);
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

// Use Activity's real grouping: one failure can span several pushes.
function failedPushes(...pushes) {
  return entriesIn([
    pushes
      .map(({ by, url, session }, i) =>
        JSON.stringify({
          id: `push-${i}`,
          push: "failed",
          repo: "app",
          branch: "main",
          by,
          session,
          title: `change ${i}`,
          at: new Date(Date.now() - (pushes.length - i) * 1000).toISOString(),
          links: [url],
        }),
      )
      .join("\n"),
  ]);
}

test("two consecutive failures in separate worktrees keep each pusher on their own run", async () => {
  const a = push("nav", "failed"),
    b = push("other", "failed"),
    log = failedPushes({ by: "nav", url: a.url }, { by: "other", url: b.url }),
    { side } = await sidebar({ workers: [worker("nav", { status: "working" }), worker("other")], log }),
    running = new Map(host.state.terminals.map((k) => [k.address, k]));
  assert.equal(log.length, 1);
  assert.deepEqual(log[0].links, [a.url, b.url]);
  for (const { sha, url } of [a, b]) {
    const row = { id: sha, url, whose: [sha], failure: { url } };
    side.agents.work.signed(row, running);
    assert.deepEqual(row.failure.from, [sha]);
  }
});

test("a later close linking a run cannot replace its cached pusher", async () => {
  const { url } = push("nav", "failed"),
    { side } = await sidebar({ workers: [worker("nav"), worker("other", { status: "working" })] }),
    { work } = side.agents,
    running = new Map(host.state.terminals.map((k) => [k.address, k])),
    row = { id: "nav", url, whose: ["nav"], failure: { url } };
  work.signed(row, running);
  row.whose.push("other");
  Object.defineProperty(work, "log", {
    value: { entries: [{ id: "close-other", kind: "shipped", by: "other", links: [url] }] },
  });
  work.signed(row, running);
  assert.deepEqual([row.failure.from, work.pushed.get(row.id)], [["nav"], "nav"]);
});

test("a push with no name stays with the session after it gets a title", async () => {
  const { url } = push("nav", "failed"),
    log = failedPushes({ by: "", session: "original", url }),
    { side } = await sidebar({
      workers: [worker("nav", { labels: { "tc.session": "original" } }), worker("other", { status: "working" })],
      log,
    }),
    running = new Map(host.state.terminals.map((k) => [k.address, k])),
    row = { id: "nav", url, whose: ["nav", "other"], failure: { url } };
  side.agents.work.signed(row, running);
  assert.deepEqual(row.failure.from, ["nav"]);
});

test("a retitled pusher is found by session, even with a busy namesake in the folder", async () => {
  const { url } = push("nav", "failed"),
    log = failedPushes({ by: "untitled", session: "original", url }),
    { side } = await sidebar({
      workers: [
        worker("nav", { labels: { "tc.session": "original" } }),
        worker("untitled", { status: "working", labels: { "tc.session": "different" } }),
      ],
      log,
    }),
    running = new Map(host.state.terminals.map((k) => [k.address, k])),
    row = { id: "nav", url, whose: ["nav", "untitled"], failure: { url } };
  side.agents.work.signed(row, running);
  assert.deepEqual([row.failure.from, row.failure.by], [["nav"], ["nav"]]);
  running.delete("nav");
  side.agents.work.signed(row, running);
  assert.deepEqual(row.failure.from, []);
});

test("a failed push in HQ's folder is said to be who pushed it's, also once that has closed", async () => {
  const at = Date.now(),
    failed = push("shared", "failed", { at }),
    { side } = await sidebar({
      terminals: [{ ...hq, ...LEFT }],
      folders: { hq: { made: [["shared", at / 1000]] } },
      pushes: [failed],
      log: failedPushes({ by: "nav", url: failed.url }),
    });
  const { failure } = side.agents.work.look(new Set(["hq"])) ?? side.agents.work.all.find(({ row }) => row.failure).row;
  assert.deepEqual([failure.by, failure.from], [["nav"], []]);
  const { whoHas } = await loadMod("../shared/failures.js");
  assert.deepEqual([whoHas(failure).says, whoHas(failure).can], ["Nobody's on it", true]);
});

test("a busy bystander cannot claim another session's failed push", async () => {
  const { side } = await sidebar({ workers: [worker("nav"), worker("other", { status: "working" })] }),
    { work } = side.agents,
    running = new Map(host.state.terminals.map((k) => [k.address, k])),
    url = push("shared", "failed").url,
    sign = (whose) => {
      const row = { id: "shared-run", url, whose, failure: { url } };
      work.signed(row, running);
      return [row.failure.by, row.failure.from];
    };
  const { whoHas, takerOf } = await loadMod("../shared/failures.js");
  const [, from] = sign(["nav", "other"]);
  const failure = { from, runs: [url] };
  assert.equal(whoHas(failure).says, "Nobody's on it");
  assert.notEqual(takerOf(failure).address, "other");
  sign(["other"]);
  Object.defineProperty(work, "log", { value: { entries: failedPushes({ by: "nav", url }) } });
  assert.deepEqual(sign(["nav", "other"]), [["nav"], ["nav"]]);
  assert.deepEqual(sign(["other"]), [["nav"], []], "the pusher has closed");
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
  Object.defineProperty(work, "log", { value: { entries: failedPushes({ by: "nav", url: failed.url }) } });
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

// Each failed run nobody was known for had the whole week's log gone through again at every draw, a millisecond or two apiece (12/28).
test("whose failed runs are is looked up in the log once, until it grows", async () => {
  let reads = 0;
  const entry = (by, links) => ({
      by,
      id: `failed-${by}`,
      kind: "wrong",
      at: 1,
      newest: {
        get links() {
          reads++;
          return links;
        },
      },
    }),
    log = { entries: [entry("newest", ["https://ci/a"]), entry("older", ["https://ci/a", "https://ci/b"])] },
    work = new Work({ rows: () => [], folders: {} }, log, false),
    by = (run) => {
      const row = { id: run, url: run, whose: [], failure: { url: run } };
      work.signed(row, new Map());
      return row.failure.by;
    };
  assert.deepEqual(by("https://ci/a"), ["newest"]);
  assert.deepEqual(by("https://ci/b"), ["older"]);
  const was = reads;
  for (let i = 0; i < 9; i++) assert.deepEqual(by("https://ci/none"), []);
  assert.equal(reads, was);
  log.entries = [entry("late", ["https://ci/none"]), ...log.entries];
  assert.deepEqual(by("https://ci/none"), ["late"]);
});

test("a handed-off run explains the wait on the agent and Home without a red mark or another Fix it", async () => {
  const failed = push("nav", "failed");
  const { side, row, rest, markOf } = await sidebar({
    workers: [worker("nav")],
    pushes: [failed],
    shared: { "tc.failures": { [failed.url]: { state: "gone", at: Date.now(), to: { address: "hq", name: "HQ" } } } },
  });
  assert.equal(text(row("status-nav")), "Given to HQ, still failing");
  const agent = side.agents.forHome().find(({ address }) => address === "nav");
  assert.equal(agent.says, "Given to HQ, still failing");
  assert.equal(agent.wrong, false);
  assert.notEqual(markOf("nav")[1], stateColor(theme(), "wrong"));
  assert.doesNotMatch(text(rest("nav")), /Fix it/);
});

test("a handed-off PR keeps the failed check on the last step in grey", async () => {
  const run = "https://github.com/example/shop/actions/runs/321";
  const { slots, row, side } = await sidebar({
    workers: [worker("nav")],
    prs: [{ ...PR("nav", "open"), ci: "failed", run }],
    shared: { "tc.failures": { [run]: { state: "gone", at: Date.now(), to: { address: "closed", name: "HQ" } } } },
  });
  assert.equal(text(row("says-nav")), "Given to HQ, which has closed");
  assert.equal(slots("nav")[4], theme().muted);
  const agent = side.agents.forHome().find(({ address }) => address === "nav");
  assert.equal(agent.work.find(({ says }) => says === "CI failed").hue, "muted");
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
  assert.equal(standsAt(page.end("nav")), "shipped");
  assert.match(text(page.rest("nav")), /3 commits in\slanding/);
  // It went through its steps while the sidebar ran, as nearly every one does.
  const labels = JSON.stringify([["nav", { value: "build,review", at: 9, back: 5 }]]),
    been = await sidebar({
      ...some,
      workers: [worker("nav", { turn: 1, labels: { "tc.step": "build,review" } })],
      localStorageMore: { "work.labels": labels },
    });
  assert.equal(standsAt(been.end("nav")), "shipped");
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
    return [standsAt(page.end("nav")), findAll(page.row("step-nav-shipped"), (n) => n.kind === "svg").length];
  };
  assert.deepEqual(
    [await look("running"), await look("passed"), await look("failed")],
    [
      ["review", 0],
      ["review", 0],
      ["review", 1],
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
      text(row("status-nav")),
      ["working", "waiting", "wrong"]
        .map((state) => row(`agent-section-status-${state}`))
        .filter(Boolean)
        .map(text)
        .join(),
    ];
  };
  assert.deepEqual(await look("rereview"), ["circle-dots.svg", "Waiting on re-review#41", "Waiting1"]);
  assert.deepEqual(await look("changes"), ["x-bold.svg", "Changes requested#41", "Went wrong1"]);
  const own = await sidebar({
    workers: [worker("nav", { status: "working", report: { msg: "#41 is ready to read" } })],
    prs: [PR("nav", "open")],
  });
  assert.equal(text(own.row("says-nav")), "#41 is ready to read", "its own words stay whole");
  const { side, row } = await sidebar({ workers: [worker("nav")], prs: [PR("gone", "rereview")] });
  row("agent-nav");
  assert.deepEqual(
    side.sections.forHome([]).map((one) => [one.says, one.state]),
    [["#41 waiting on re-review", "waiting"]],
    "and on Home with no agent of its own",
  );
});

test("a push drops HQ's note even with Home closed and no tab for the worker", async () => {
  const { LEAVE, leaveOf } = await loadMod("../shared/leave.js");
  const at = Date.now() / 1000;
  const fact = {
    at,
    hq: "hq",
    busy: { nav: 0 },
    after: null,
    next: { at: at - 30, address: "nav", what: "the menu", when: "soon", why: "Review is next." },
  };
  const said = { fact, clear: true, stops: [] };
  for (const shipped of [false, true]) {
    const { side, row } = await sidebar({
      workers: [worker("nav", { status: "working" })],
      shared: { [LEAVE]: said },
      pushes: shipped ? [push("nav", "running")] : [],
    });
    row("nav");
    const leave = leaveOf(said, host.state.terminals, side.agents.tabMarks());
    assert.ok(leave?.go);
    assert.equal(leave.next?.what, shipped ? undefined : "the menu");
  }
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

test("an agent's card says what it asks once, however its program spells it", async () => {
  const said = (words) => ({ code: 0, stdout: `● ${words}\n\n> \n` }),
    card = async (words) => {
      const page = await sidebar({
        workers: [worker("nav", { status: "blocked", report: { msg: "approve Bash: git push" } })],
        reads: { nav: said(words) },
      });
      page.rest("nav");
      await page.settle();
      page.away("nav");
      return text(page.rest("nav"));
    };
  const same = await card("Approve Bash: git push.");
  assert.match(same, /Approve Bash: git push/);
  assert.doesNotMatch(same, /Last said/);
  assert.match(await card("The nav is ready."), /Last saidThe nav is ready\./);
  const both = await card("The nav is ready. Approve Bash: git push.");
  assert.match(both, /Last saidThe nav is ready\./, "and what it said before that is still there");
  assert.equal(both.split("git push").length, 2, both);
});

test("a name alone puts an Activity entry on neither of two agents' cards", async () => {
  const log = [{ id: "e1", at: Date.now(), kind: "read", title: "The menu plan", by: "nav", links: [] }],
    workers = ["t1", "t2"].map((address) => worker("nav", { address })),
    page = await sidebar({ workers, log });
  for (const { address } of workers) {
    const words = text(page.rest(address));
    assert.match(words, /Nav/);
    assert.doesNotMatch(words, /The menu plan/);
    page.away(address);
  }
  assert.match(text(page.row("activity-e1")), /The menu plan/);
  assert.deepEqual(
    page.side.agents.forHome().map(({ finished }) => finished),
    [null, null],
  );
});

const shippingStates = (page) =>
  Object.fromEntries(page.side.agents.forHome().map(({ address, state, shippedAt }) => [address, [state, shippedAt]]));

test("a change with only a shared name counts once and puts neither agent on Shipped", async () => {
  const log = [{ id: "e2", at: Date.now(), kind: "shipped", title: "The menu works", by: "nav", links: [] }],
    workers = ["t1", "t2"].map((address) => worker("nav", { address })),
    page = await sidebar({ workers, log });
  for (const { address } of workers) {
    assert.doesNotMatch(text(page.rest(address)), /The menu works|Shipped/);
    assert.equal(page.row(`steps-${address}`), null);
    page.away(address);
  }
  assert.match(text(page.row("activity-e2")), /The menu works/);
  assert.equal(text(page.row("hq-shipped")), "1");
  assert.deepEqual(
    page.side.agents.forHome().map(({ state, finished, shippedAt }) => [state, finished, shippedAt]),
    [
      ["idle", null, null],
      ["idle", null, null],
    ],
  );
});

test("a failure only supersedes success in its own project and leaves both shipping times intact", async (t) => {
  atOne(t);
  const { entriesIn } = await import("../../shared/activity.js"),
    at = Date.now() - 5000,
    line = (id, repo, kind, by, when) =>
      JSON.stringify({ id, repo, kind, by, at: new Date(when).toISOString(), title: `Change ${id}` }),
    log = entriesIn([
      line("a", "APP", "shipped", "NAV", at),
      line("b", "web", "shipped", "nav", at + 1),
      line("c", "web", "wrong", "nav", at + 2),
      line("d", "other", "shipped", "nav", at + 3),
    ]),
    workers = ["app", "web"].map((address) => worker("nav", { address, cwd: `/code/${address}` })),
    folders = { app: { main: "/code/app" }, web: { main: "/code/web" } },
    page = await sidebar({ workers, folders, log });
  assert.match(text(page.rest("app")), /Shipped at/);
  page.away("app");
  assert.doesNotMatch(text(page.rest("web")), /Shipped|Went wrong/);
  assert.equal(text(page.row("hq-shipped")), "3");
  assert.deepEqual(shippingStates(page), { app: ["shipped", at], web: ["idle", at + 1] });
  delete page.side.sections.pipeline.folders["/code/web"].main;
  assert.deepEqual(
    shippingStates(page),
    { app: ["idle", null], web: ["idle", null] },
    "an unknown checkout can't break a tie",
  );
});

test("a shipping time tied to a terminal stays off a namesake, a renamed agent and a reused address", async () => {
  const at = Date.now(),
    log = [{ id: "s", at, kind: "shipped", title: "Menu", by: "nav", answers: [{ to: "t1" }] }],
    first = worker("nav", { address: "t1", created_ms: at }),
    second = worker("nav", { address: "t2" }),
    page = await sidebar({ workers: [first, second], log }),
    neither = { t1: ["idle", null], t2: ["idle", null] };
  assert.deepEqual(shippingStates(page), { t1: ["shipped", at], t2: ["idle", null] });
  host.state.terminals = [hq, { ...first, name: "menu" }, second];
  assert.deepEqual(shippingStates(page), neither);
  assert.equal(page.side.sections.work.shippedAt(first), null);
  host.state.terminals = [hq, { ...first, created_ms: at + 1 }, second];
  assert.deepEqual(shippingStates(page), neither);
  assert.equal(page.side.sections.work.shippedAt(first), null);
});

test("an ambiguous older entry can't hide a real main push or change which branch failed", async () => {
  const at = Date.now() - 35 * 60_000,
    log = [{ id: "s", at, kind: "shipped", title: "Menu", by: "nav" }],
    folders = { one: { made: [["mine", at / 1000]] }, two: { made: [] } };
  for (const main of [true, false]) {
    const workers = [
        worker("nav", { address: "one", cwd: "/code/one", status: main ? "working" : "idle" }),
        worker("nav", { address: "two", cwd: "/code/two" }),
      ],
      pushes = [push("mine", main ? "passed" : "failed", { main, branch: main ? "main" : "topic", at, pushed: at })],
      page = await sidebar({ workers, log, folders, pushes });
    assert.ok(page.row("step-one-shipped") ?? page.row("here-one-shipped"));
    assert.match(text(page.rest("one")), main ? /CI passed/ : /CI failed/);
    page.away("one");
    assert.doesNotMatch(text(page.rest("two")), /Shipped|CI failed|Went wrong/);
    assert.deepEqual(shippingStates(page), { one: [main ? "working" : "wrong", null], two: ["idle", null] });
  }
});

test("only the card in the entry's repo has it, even with the same name in another case", async () => {
  const at = Date.now(),
    log = [
      { id: "a", at, kind: "shipped", title: "No repo", by: "nav" },
      { id: "b", at, kind: "read", title: "Other plan", by: "nav", repo: "other" },
      { id: "c", at, kind: "read", title: "App plan", by: "NAV", repo: "APP" },
      { id: "d", at, kind: "read", title: "Web plan", by: "nav", repo: "web" },
    ],
    workers = [worker("nav"), worker("Nav", { address: "t2", cwd: "/code/two" })],
    { side } = await sidebar({ workers, log, folders: { nav: { main: "/code/app" }, two: { main: "/code/web" } } });
  const cards = () =>
    Object.fromEntries(
      side.agents.forHome().map(({ address, did, finished }) => [address, [did.map(({ id }) => id), finished?.title]]),
    );
  assert.deepEqual(cards(), { nav: [["c"], "App plan"], t2: [["d"], "Web plan"] });
  assert.equal(side.sections.work.shipped.length, 1);
  assert.equal(side.sections.work.shippedAt(workers[0]), null);
  side.sections.pipeline.folders["/code/two"].main = "/code/APP";
  assert.deepEqual(cards(), { nav: [[], undefined], t2: [[], undefined] });
  delete side.sections.pipeline.folders["/code/two"].main;
  assert.deepEqual(cards(), { nav: [[], undefined], t2: [[], undefined] }, "a missing repo can't decide a tie");
});

test("a decision follows the asking terminal, never the one where it was typed or a replacement", async () => {
  const { entriesIn } = await import("../../shared/activity.js"),
    now = Date.now(),
    decision = (id, ...to) =>
      JSON.stringify({
        id,
        at: new Date(now).toISOString(),
        kind: "decided",
        title: `Picked ${id}`,
        by: "print",
        answers: to.map((address, i) => ({ id: String(i + 1), pick: "a", to: address, typed: "t2" })),
      }),
    one = decision("one", "t1", "t1"),
    log = entriesIn([decision("both", "t1", "t2"), decision("gone", "t3"), one, one]),
    workers = ["t1", "t2"].map((address) => worker("print", { address })),
    { side } = await sidebar({ workers, log }),
    on = (at) => side.agents.forHome(({ address }) => address === at)[0].did.map(({ id }) => id);
  assert.deepEqual(on("t1"), ["one"]);
  assert.deepEqual(on("t2"), []);
  host.state.terminals = [hq, workers[1]];
  assert.deepEqual(on("t2"), [], "a closed agent's answers stay off its namesake");
  assert.deepEqual(side.sections.work.more(workers[0]).did, [], "the old card has no agent");
  host.state.terminals = [hq, worker("print", { address: "t1", created_ms: now })];
  assert.deepEqual(on("t1"), ["one"]);
  assert.deepEqual(side.sections.work.more(workers[0]).did, [], "the old card can't take its replacement's work");
  host.state.terminals = [hq, worker("print", { address: "t1", created_ms: now + 1 })];
  assert.deepEqual(on("t1"), []);
  assert.equal(side.sections.log.entries.length, 3);
});

test("a decision HQ asked for an agent is on that agent's card, and on neither of two with its name", async () => {
  const { entriesIn } = await import("../../shared/activity.js"),
    decision = (id, to) =>
      JSON.stringify({
        id,
        at: new Date().toISOString(),
        kind: "decided",
        title: `Picked ${id}`,
        by: "print",
        answers: [{ id: "1", pick: "a", who: "print", to }],
      }),
    log = entriesIn([decision("through HQ", "hq"), decision("own", "t1")]),
    workers = ["t1", "t2"].map((address) => worker("print", { address })),
    { side } = await sidebar({ workers, log }),
    on = (at) => side.agents.forHome(({ address }) => address === at)[0].did.map(({ id }) => id);
  assert.deepEqual([on("t1"), on("t2")], [["own"], []]);
  host.state.terminals = [hq, workers[0]];
  assert.deepEqual(on("t1").sort(), ["own", "through HQ"]);
});

test("an answer follows its session across a restart, never a namesake or a cleared chat", async () => {
  const { entriesIn } = await import("../../shared/activity.js"),
    now = Date.now(),
    decision = (id, ...askers) =>
      JSON.stringify({
        id,
        at: new Date(now).toISOString(),
        kind: "decided",
        title: `Picked ${id}`,
        by: "print",
        answers: askers.map((asker, i) => ({ id: String(i + 1), pick: "a", who: "print", to: "hq", asker })),
      }),
    log = entriesIn([decision("one", "first"), decision("mixed", "first", "second"), decision("unknown", null)]),
    agent = (address, session, more) => worker("print", { address, labels: { "tc.session": session }, ...more }),
    workers = [agent("t1", "first"), agent("t2", "second")],
    { side } = await sidebar({ workers, log }),
    cards = () => side.agents.forHome().flatMap(({ address, did }) => did.map(({ id }) => [address, id]));
  assert.deepEqual(cards(), [["t1", "one"]]);
  host.state.terminals = [hq, agent("t1", "cleared")];
  assert.deepEqual(cards(), [["t1", "unknown"]], "only the answer with no known asker uses the old name check");
  host.state.terminals = [hq, agent("t3", "first", { name: "renamed", created_ms: now + 1 })];
  assert.deepEqual(cards(), [["t3", "one"]]);
  assert.equal(side.sections.log.entries.length, 3);
});

test("a reused name only shows work since this agent started, even as the live list changes", async () => {
  const at = Date.now(),
    log = [1, 0, -1].map((n) => ({ id: String(n), at: at + n, kind: "read", title: `Plan ${n}`, by: "nav" })),
    nav = worker("nav", { created_ms: at }),
    other = worker("NAV", { address: "t2", created_ms: at + 1 }),
    { side } = await sidebar({ workers: [nav], log }),
    cards = () => side.agents.forHome().map(({ did }) => did.map(({ id }) => id));
  assert.deepEqual(cards(), [["1", "0"]]);
  host.state.terminals = [hq, nav, other];
  assert.deepEqual(cards().flat(), ["0"], "only the first was here at the time");
  host.state.terminals = [hq, nav, { ...other, state: "exited" }];
  assert.deepEqual(cards(), [["1", "0"]]);
  host.state.terminals = [hq, nav, { ...other, program: { agent: false }, status: null }];
  assert.deepEqual(cards(), [["1", "0"]], "a terminal back at the shell still has its old name");
});

test("OpenCode uses Claude's row for the current activity, changes, review and push", async () => {
  const { liveTurn, treeLabel } = await import("../../../opencode/tc-context/tui.js"),
    { lend } = await loadMod("../shared/lists.js"),
    labels = { "tc.session": "ses_nav", "tc.goal": "Fix the menu", "tc.step": "plan" },
    turn = liveTurn("ses_nav", { model: { id: "example" } }, null, (updates) => {
      for (const label of updates) {
        const [key, value] = label.split("=");
        labels[key] = value;
      }
    });
  turn.update({ type: "session.tool.called", data: { input: { command: "node --test /private/example" } } });
  await new Promise(setImmediate);
  turn.stop();
  const nav = worker("nav", {
    status: "working",
    program: { key: "opencode", name: "OpenCode", agent: true },
    report: { app: "opencode", state: "working" },
    labels,
  });
  const page = async (more = {}) => {
    const view = await sidebar({ workers: [nav], ...more });
    lend({}, view.cx);
    return view;
  };
  const plan = await page();
  assert.equal(standsAt(plan.end("nav")), "plan");
  assert.match(text(plan.row("says-nav")), /Running tests/);
  const edited = { folders: { nav: { added: "+8", removed: "−2" } } };
  const build = await page(edited);
  assert.equal(standsAt(build.end("nav")), "build");
  assert.match(text(build.row("lines-nav")), /\+8.*−2/);
  // A Mini started above the repo, then moved into the worktree. Herdr
  // still has its launch folder, and the worker got no initial step.
  const { homedir } = await import("node:os");
  const home = homedir().replaceAll("\\", "/");
  const cwd = `${home}/.herdr/worktrees/shop/nav`;
  const moved = { ...nav, cwd: "/code", labels: { ...labels } };
  delete moved.labels["tc.step"];
  moved.labels["tc.tree"] = treeLabel("ses_nav", { directory: cwd }).slice("tc.tree=".length);
  const there = await page({ ...edited, home, workers: [{ ...nav, cwd }], terminals: [hq, moved] });
  assert.equal(standsAt(there.end("nav")), "build");
  assert.match(text(there.row("lines-nav")), /\+8.*−2/);
  labels["tc.step"] = "plan,build,review";
  assert.equal(standsAt((await page(edited)).end("nav")), "review");
  const shipped = await page({ pushes: [push("nav", "passed")] });
  shipped.row("agent-nav");
  const entry = shipped.side.agents.forHome().find(({ address }) => address === "nav");
  assert.equal(entry.steps.at(-1).at, "done");
});

test("an OpenCode card shows the approximate room before a summary beside the full-window percentage", async () => {
  const workers = [
    worker("nav", { labels: { ctxhigh: "57% 230K/400K", ctxleft: "1K" } }),
    worker("shop", { labels: { ctx: "50% 314K/628K", ctxleft: "111K" } }),
    worker("sync", { labels: { ctxhigh: "58% 233K/400K", ctxleft: "0K" } }),
    worker("close", { labels: { ctxhigh: "57% 231K/400K", ctxleft: "<1K" } }),
    worker("old", { labels: { ctx: "39% 156K", ctxleft: "1K" } }),
    worker("other", { labels: { ctx: "5% 20K/400K" } }),
  ].map((agent) => ({ ...agent, program: { key: "opencode", name: "OpenCode", agent: true } }));
  const page = await sidebar({ workers });
  const card = (name) => text(page.rest(name));
  assert.match(card("nav"), /Context 57% full.*~1K to summary/);
  assert.match(card("shop"), /Context 50% full.*~111K to summary/);
  assert.match(card("sync"), /Context 58% full, summary due/);
  assert.match(card("close"), /Context 57% full.*, <1K to summary/);
  assert.doesNotMatch(card("old"), /summary/i);
  assert.doesNotMatch(card("other"), /summary/i);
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
        labels: { ctx: "39% 156K", model: "Opus 5.5", effort: "high" },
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
    "Context 39% fullClaude Opus 5.5highClaude Code",
  ])
    assert.ok(words.includes(says), `${says} in ${words}`);
  assert.ok(!words.includes("Someone else's"));
  page.row("agent-nav");
  await page.settle();
  assert.equal(page.asked.filter(([verb]) => verb === "read").length, 2, "one at work is read once an opening");
});

test("an HQ board answer with no destination stays in Activity when only a namesake is left", async () => {
  const original = worker("nav", { address: "t7", cwd: "/code/first" }),
    survivor = worker("nav", { address: "t8", cwd: "/code/second" }),
    at = new Date().toISOString(),
    decided = (id, title, answers) => ({ id, at, kind: "decided", by: "nav", title, answers }),
    board = { id: "30", key: "board-30", pick: "b", title: "Menu look", says: "One list", who: "nav", typed: "hq" },
    log = linesIn([
      [
        decided("board", "30b: One list. Menu look", [board]),
        decided("empty", "31b: Short names. Board wording", [
          { ...board, id: "31", key: "board-31", title: "Board wording", says: "Short names", to: "" },
        ]),
        decided("old-board", "36b: Plain icons. Board style", [
          { id: "36", key: "board-36", pick: "b", title: "Board style", says: "Plain icons", typed: "hq" },
        ]),
        decided("mixed", "34b and 35b: Extra room; Keep blue", [
          { ...board, id: "34", key: "board-34", title: "Board spacing", says: "Extra room" },
          { id: "35", key: "doc-35", pick: "b", title: "Doc colors", says: "Keep blue", to: "t8" },
        ]),
        decided("inbox", "32b: Show dates. Board layout", [
          {
            ...board,
            id: "32",
            key: "board-32",
            title: "Board layout",
            says: "Show dates",
            typed: undefined,
            to: "hq",
          },
        ]),
        decided("direct", "33a: Use badges. Doc layout", [
          { id: "33", key: "doc-33", pick: "a", title: "Doc layout", says: "Use badges", typed: "t8", to: "t8" },
        ]),
        decided("legacy", "Keep the nav as is"),
      ]
        .map((entry) => JSON.stringify(entry))
        .join("\n"),
    ]),
    first = await sidebar({ workers: [original, survivor], log }),
    { decided: activity } = await storiesSoon({ entries: log, asks: [] }, first.cx);
  assert.equal(activity.filter(({ id }) => id === "decided/board/30").length, 1);
  assert.equal(activity.filter(({ id }) => id === "decided/old-board/36").length, 1);
  const localStorageMore = Object.fromEntries(localStorage.store),
    reloaded = await sidebar({ workers: [survivor], log, localStorageMore }),
    card = text(reloaded.rest(survivor.address));
  assert.doesNotMatch(
    card,
    /One list|Short names|Plain icons|Extra room/,
    "reloading with only a namesake cannot attribute a board reply",
  );
  assert.match(card, /Show dates.*Use badges.*Keep the nav as is/);

  const late = await sidebar({ workers: [original, survivor] });
  assert.ok(late.row(`agent-${original.address}`));
  host.state.terminals = [hq, survivor];
  late.row(`agent-${survivor.address}`);
  late.side.sections.work.log = { entries: log };
  const lateCard = text(late.rest(survivor.address));
  assert.match(lateCard, /Use badges/);
  assert.doesNotMatch(
    lateCard,
    /One list|Short names|Plain icons|Extra room/,
    "the log can arrive after the worker leaves",
  );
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

test("Idle folds every row it has, and its card says which of them are unfinished, not its heading", async () => {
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
  assert.equal(text(some.row(IDLE)), "Nothing new6");
  const unfinished = ({ side }) => names.filter((address) => side.agents.unfinished(side.agents.byAddr.get(address)));
  assert.deepEqual(unfinished(some), ["lines", "both", "side", "draft"]);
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
  assert.deepEqual([listed(every.row, names), text(every.row(IDLE))], [[], "Nothing new2"]);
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
  // Those its folded heading's card says have work left.
  const left = async (more) => {
    const names = ["side", "live"],
      { side: view, row } = await sidebar({
        workers: names.map((name) => worker(name)),
        localStorageMore: { "idle.open": "false" },
        ...more,
      });
    assert.equal(text(row(IDLE)), "Nothing new2");
    return names.filter((address) => view.agents.unfinished(view.agents.byAddr.get(address)));
  };
  assert.deepEqual(
    await left({
      pushes: [tag, side, push("live", "passed")],
      merged: [{ branch: "side", at: at - 3e5, title: "side", url: "https://pr/1" }],
    }),
    [],
  );
  assert.deepEqual(
    await left({
      pushes: [side, push("live", "passed")],
      merged: [{ branch: "side", at: at - 2e6, title: "side", url: "https://pr/1" }],
    }),
    ["side"],
    "pushed again after that merge",
  );
});

const READY = "Ready to push",
  WAITING = "agent-section-status-waiting";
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
test("the ring of a row's step is drawn over the row by the list, right on the line of its name, and only while it works", async () => {
  for (const [width, line] of [
    [455, 72],
    [300, 72], // The same with no picture of its program, as here, as with one.
    [246, 72],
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
      rings = by(`turns-${line}-nav`),
      [over] = findAll(
        view,
        (n) => n.elementId === undefined && style(n, "w") === line && style(n, "top") !== undefined,
      );
    assert.equal(rings.length, 1, "the list's, and none of the row's own");
    assert.deepEqual(by(`turns-${line}-nav`, over), rings);
    const [row] = by("agent-nav"),
      [steps] = by("steps-nav", row),
      [name] = findAll(row, (n) => n.kind === "h_flex");
    assert.deepEqual([style(over, "w"), style(over, "h")], [style(steps, "w"), style(steps, "h")]);
    assert.equal(style(over, "right"), style(row, "px"));
    const down = style(row, "pt") + (style(name, "h") - style(steps, "h")) / 2;
    assert.equal(style(over, "top"), down);
    assert.equal(by(`turns-${line}-nav`, await open("idle")).length, 0);
  }
});

test("a session whose turn is over and whose commits only wait to be pushed says so, as one that waits and past Build", async () => {
  const t = theme(),
    { row, end, markOf, slots } = await sidebar({
      workers: [rested("nav", { report: { msg: "The nav holds still now" } }), worker("plain")],
      folders: { nav: { ahead: 3 } },
    });
  assert.deepEqual([text(row(WAITING)), text(row("agent-section-status-idle"))], ["Waiting1", "Nothing new1"]);
  assert.equal(text(row("status-nav")), READY);
  assert.deepEqual(markOf("nav"), ["circle-dots.svg", stateColor(t, "waiting")]);
  assert.equal(standsAt(end("nav")), "shipped");
  assert.equal(slots("nav")[1], done, "Build is behind it");
  assert.equal(slots("nav")[4], stateColor(t, "waiting"));
  const working = await sidebar({ workers: [rested("nav", { status: "working" })], folders: { nav: { ahead: 3 } } });
  assert.equal(standsAt(working.end("nav")), "build", "one at work again is back to building");
});

test("the card says which step it's at and since when, not its last turn, and the row has no word of either", async () => {
  const at = Date.now() - 45 * 60_000,
    since = clock(at),
    kept = (more) => ({
      localStorageMore: {
        "step.times": JSON.stringify({
          on: [
            [
              "nav",
              { step: "build", ms: 0, from: null, began: at, known: true, blind: false, at: Date.now(), ...more },
            ],
          ],
          past: {},
        }),
      },
    }),
    says = async (more, k = { status: "working" }) => {
      const page = await sidebar({ workers: [rested("nav", k)], folders: { nav: { added: "+3" } }, ...more });
      assert.equal(text(page.end("nav")), "");
      return text(page.rest("nav")).match(/Build (since|for) [\d:apm]+/)?.[0] ?? null;
    };
  assert.equal(await says(kept()), `Build since ${since}`);
  assert.equal(await says(kept(), {}), `Build since ${since}`, "at rest too, when its row has only a plain ring there");
  assert.equal(await says(kept({ known: false })), null);
  assert.equal(await says(kept({ step: "plan" })), null, "the time of another step");
  assert.equal(await says(), null);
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
    assert.deepEqual([text(row(NEEDS)), row(REST), row("says-nav")], ["Needs you1", null, null]);
  }
  const at = async (state) => {
    const { row, side } = await sidebar({ workers: [state], shared: { "tc.yours": yours } });
    return [
      Boolean(row(NEEDS)),
      row("says-nav") && text(row("says-nav")),
      side.agents.tabMarks(),
      side.agents.stopped().length,
    ];
  };
  assert.deepEqual(await at(worker("nav", { status: "working", report: { msg: "Fixing it" } })), [
    false,
    "Fixing it",
    {},
    0,
  ]);
  const asked = await at(worker("nav", { status: "blocked", report: { msg: "Run this?" } }));
  assert.deepEqual([asked[1], asked[3]], [null, 1], "the Inbox has a prompt of its own");
  const { row, side, restOn } = await sidebar({ workers: [rested("nav")], shared: { "tc.yours": yours } });
  assert.equal(side.agents.stopped().length, 0, "the Inbox has the question, so the session isn't there too");
  assert.equal(side.agentsSays(true).needs, 1);
  assert.equal(side.agents.forHome().find(({ address }) => address === "nav").says, "Type yes here");
  assert.match(text(restOn("agent-nav")), /Type yes here/, "and so does its card");
  host.state.shared["tc.yours"] = {};
  assert.deepEqual([row(NEEDS), text(row(REST))], [null, "Nothing new1"]);
});

test("one that needs you keeps no empty line where its words were, as one at work with none does for a moment", async () => {
  const { side, row } = await sidebar({
      workers: [worker("nav", { status: "working", report: { msg: "Fixing it" } })],
    }),
    empty = (status) => {
      host.state.terminals.find(({ address }) => address === "nav").status = status;
      return findAll(row("agent-nav"), (n) => style(n, "h") === 18 && !text(n)).length;
    };
  assert.ok(text(row("agent-nav")).includes("Fixing it"));
  side.agents.status = () => null;
  assert.deepEqual([empty("working"), empty("blocked")], [1, 0]);
});

test("a session at rest says why it's still here before its last words", async () => {
  const { row } = await sidebar({
    workers: [rested("nav", { report: { state: "done", msg: "All set" } })],
    folders: { nav: { added: "+3" } },
  });
  assert.equal(text(row("says-nav")), "Not committed\u2003All set");
});

test("what was in the folder before a session's first turn doesn't put it at Build", async () => {
  const step = async (at, k) => {
    return standsAt((await sidebar({ workers: [rested("nav", k)], folders: { nav: at } })).end("nav"));
  };
  for (const at of [{ added: "+3" }, { ahead: 2 }]) {
    for (const status of ["idle", null]) assert.notEqual(await step(at, { turn: 0, status }), "build", `${status}`);
    assert.equal(await step(at, { turn: 0, status: "working" }), "build", "its first turn can have made them");
  }
  assert.equal(await step({ added: "+3" }, {}), "build");
});

test("a changed picture, which has no lines, is work left like any other change", async () => {
  for (const at of [{ loose: true }, { loose: true, ahead: 3 }]) {
    const { row, end, rest } = await sidebar({ workers: [rested("nav")], folders: { nav: at } });
    assert.deepEqual([text(row("agent-section-status-idle")), standsAt(end("nav"))], ["Nothing new1", "build"]);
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

test("a row draws again once the time its step began isn't known any more", async () => {
  const { side, cx } = await sidebar({
      workers: [worker("nav", { status: "working" })],
      window: { visible: true },
      folders: { nav: { added: "+3" } },
    }),
    { work } = side.sections,
    now = Date.now();
  side.render(cx);
  work.time(now);
  const its = work.times.on.get("nav");
  its.known = true;
  // At work this long with nobody able to tell its step, so the next look takes its time away.
  work.times.on.set("nav", { ...its, step: "build", began: now - 3_600_000, unseen: 5 * 60_000, blind: true });
  assert.ok(work.times.began("nav", "build"));
  assert.equal(work.time(now + 5000), true);
  assert.equal(work.times.began("nav", "build"), null);
  assert.equal(work.time(now + 10_000), false, "and only then");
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

test("a session nobody planned has all five steps in its row, as one HQ started or with a plan has", async () => {
  const marks = async (more, state = {}) => {
    const { end, slots, rest } = await sidebar({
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
    return [standsAt(end("nav")), slots("nav").map(Boolean), findAll(rest("nav"), (n) => text(n) === "UAT").length > 0];
  };
  const own = { parent: null },
    all = [true, true, true, true, true];
  // The step it's at is a ring of its own, which every one has.
  assert.deepEqual(await marks(own), ["build", all, true]);
  assert.deepEqual(await marks({}), ["build", all, true], "HQ's");
  assert.deepEqual(await marks({ ...own, labels: { "tc.goal": "Fix the nav" } }), ["build", all, true]);
  assert.deepEqual(await marks({ ...own, labels: { "tc.step": "plan,build" } }), ["build", all, true]);
  const plans = { shared: { "tc.docs.plans": [{ address: "nav", title: "Nav" }] } };
  assert.deepEqual(await marks(own, plans), ["build", all, true]);
  assert.deepEqual(await marks({ ...own, labels: { "tc.step": "build,review" } }), ["review", all, true]);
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

// What you asked for that `by` did, live or done at `went`.
const wantedAt = (number, went, title, more = {}) => ({
  id: `ask-${number}`,
  number,
  stands: "live",
  title,
  more: "",
  by: `s${number}`,
  links: [],
  asked: went - 3_600_000,
  at: went,
  went,
  ...more,
});
const lines = (card) =>
  findAll(card, (n) => /^shipped-card-(?!.*-lit$)/.test(n.elementId ?? "")).map((n) => [
    n.elementId.slice(13),
    text(n),
  ]);
const ran = () => host.ran.map(([command]) => command);

test("the shipped card uses a whole outcome, then a report, then the request's words, never a commit or review", async (t) => {
  atOne(t);
  const now = Date.now(),
    log = [1, 2, 3, 4].map((i) =>
      shippedAt(`s${i}`, now - i, `fix(home): tweak ${i}`, {
        report: `r${i}.md`,
        last: "The checks passed.",
        title: `Tweak ${i}`,
      }),
    ),
    wanted = [
      wantedAt(1, now - 1, "quiet-lists", { more: "The sidebar keeps your place. Checks: ran." }),
      wantedAt(2, now - 2, "one-decided"),
      wantedAt(3, now - 3, "hide-tabs", { more: "The list stops…", said: "Keep empty tabs hidden" }),
      wantedAt(4, now - 4, "Show my folders", { more: "Done.", said: "Show my folders when" }),
    ],
    { side, restOn, beat } = await sidebar({ log, wanted }),
    { gists } = side.sections;
  gists.read = async ({ id }) =>
    id === "s2" ? "The review caught a bug.\n\n**Decided** opens without a jump. Tests pass." : "All checks passed.";
  gists.find = async () => null;
  beat();
  for (const job of gists.asked.values()) await gists.look(job, { sleep: async () => {}, notify() {} });
  const shown = text(restOn("hq-shipped"));
  assert.match(shown, /The sidebar keeps your place\./);
  assert.match(shown, /Decided opens without a jump\./);
  assert.match(shown, /Keep empty tabs hidden/);
  assert.match(shown, /Show my folders/);
  assert.doesNotMatch(shown, /folders when/);
  assert.doesNotMatch(shown, /review|test|checks|tweak|…|quiet-lists|one-decided/i);
});

test("the card on what shipped opens with what came of your requests, newest first, and the rest of the day is one line by place", async (t) => {
  atOne(t);
  const noon = new Date().setHours(12, 0, 0, 0),
    other = (i, scope) =>
      shippedAt(`o${i}`, noon - 60_000 * (20 + i), `feat(${scope}): other ${i}`, { areas: [scope] }),
    log = [
      shippedAt("s1", noon, "feat(nav): keep the menu"),
      shippedAt("s2", noon - 60_000, "fix(inbox): send at once"),
      ...Array.from({ length: 9 }, (_, i) => other(i, i < 5 ? "sidebar" : i < 8 ? "docs" : "look")),
    ],
    wanted = [
      wantedAt(2, noon - 30_000, "Your answers go at once"),
      wantedAt(1, noon + 30_000, "The menu stays open"),
      wantedAt(3, noon, "Look into the slow start", { stands: "done" }),
      wantedAt(4, noon, "What does CI cost?", { stands: "answered" }),
      wantedAt(5, noon - 86_400_000, "Yesterday's"),
    ];
  const { row, restOn, cx } = await sidebar({ log, wanted });
  assert.equal(text(row("hq-shipped")), "11");
  assert.deepEqual(
    row("hq-shipped").calls.find(([name]) => name === "accessibility_label")?.[1],
    ["11 shipped today"],
    "a screen reader still says of what",
  );
  const card = restOn("hq-shipped");
  assert.match(text(card), /^11 shipped today2 requests went live/);
  const read = row("shipped-card-ask-1");
  assert.equal(style(read, "pr") ?? style(read, "px"), style(read, "px"), "read rows keep the full width");
  assert.deepEqual(lines(card), [
    ["ask-1", "The menu stays open"],
    ["ask-2", "Your answers go at once"],
    ["more", "5 more in Sidebar, 3 in Docs, 1 elsewhereAll shipped"],
  ]);
  row("shipped-card-ask-1").handlers.on_click({}, cx);
  restOn("hq-shipped");
  row("shipped-card-more").handlers.on_click({}, cx);
  row("hq-shipped").handlers.on_click({}, cx);
  assert.deepEqual(
    ran(),
    ["tc-docs.activity=shipped/s1", "tc-docs.activity=shipped", "tc-docs.activity=shipped"],
    "and never HQ's own pane",
  );
});

test("a shipped change opens its doc, and requests without a shipment stay in the separate Home count", async (t) => {
  atOne(t);
  const noon = new Date().setHours(12, 0, 0, 0),
    { row, restOn, cx } = await sidebar({
      home: "/home/me",
      log: [
        shippedAt("s1", noon, "feat: a menu"),
        shippedAt("x", noon - 1, "docs: how it works", { links: ["~/docs/how/plan.md"] }),
      ],
      wanted: [
        wantedAt(1, noon, "The menu stays", {
          links: ["https://github.com/me/app/commit/1", "~/docs/nav/plan.md#look"],
        }),
        wantedAt(2, noon, "A setting of the PC's", { by: "" }),
      ],
    });
  for (const id of ["shipped-card-ask-1", "shipped-requests", "shipped-card-more"]) {
    restOn("hq-shipped");
    assert.equal(row("shipped-card-ask-2"), null);
    row(id).handlers.on_click({}, cx);
  }
  assert.deepEqual(ran(), [
    "tc-docs.read=/home/me/docs/nav/plan.md#look",
    "tc-docs.page=home",
    "tc-docs.activity=shipped",
  ]);
});

test("only the oldest pending hands-on step goes to its request, without starting it", async (t) => {
  atOne(t);
  const now = Date.now(),
    pending = (n, ago, step, other = {}) =>
      wantedAt(n, now - ago, "Try the menu", {
        stands: "needs-you",
        steps: [step],
        ...other,
      }),
    log = [shippedAt("s1", now, "fix: menu")],
    wanted = [
      pending(2, 20, "Drag the menu."),
      pending(3, 30, "Open the menu with the keyboard."),
      pending(4, 40, "Check the copy.", { stands: "working", did: now }),
      pending(5, 50, "Pick one.", { questions: ["87"], steps: [] }),
      pending(6, 60, "Check the layout."),
      pending(7, 70, "A finished task.", { stands: "done" }),
    ],
    { row, restOn, cx } = await sidebar({
      log,
      wanted,
      shared: { "tc.side.aside": { [`ask-6 ${now - 60}`]: { until: now + 1000 } } },
    });
  const shown = text(restOn("hq-shipped"));
  assert.match(shown, /For you to tryOpen the menu with the keyboard\./);
  assert.doesNotMatch(shown, /Drag|Check|Pick|finished/);
  row("shipped-try").handlers.on_click({}, cx);
  assert.deepEqual(ran(), ["tab.new"]);
  assert.equal(saidNow["tc.docs.open"].page, "home");
  assert.deepEqual(saidNow["tc.docs.open"].request, { number: 3, asked: wanted[1].asked });
  const noSteps = await sidebar({ log, wanted: wanted.slice(2, 4) });
  assert.doesNotMatch(text(noSteps.restOn("hq-shipped")), /For you to try/);
});

test("a step just completed or put aside waits out Undo, and comes back when undone", async (t) => {
  atOne(t);
  const { press, takeBack } = await loadMod("../shared/request-notes.js"),
    now = Date.now(),
    first = wantedAt(8, now - 10, "Try tabs", { stands: "needs-you", steps: ["Close the tab."] }),
    second = wantedAt(9, now, "Try lists", { stands: "needs-you", steps: ["Open the list."] }),
    { side, restOn, cx } = await sidebar({ log: [shippedAt("s1", now, "fix: menu")], wanted: [first, second] }),
    step = () => {
      side.agents.cards.hide(cx);
      return text(find(restOn("hq-shipped"), "shipped-try"));
    };
  for (const as of ["did", "later"]) {
    const { id } = press(first, as);
    assert.equal(step(), "For you to tryOpen the list.");
    assert.ok(takeBack(id));
    assert.equal(step(), "For you to tryClose the tab.");
  }
  assert.deepEqual(ran(), []);
});

test("keyboard and mouse reach the same named pages or the entry, never a guessed page or external link", async (t) => {
  atOne(t);
  const now = Date.now(),
    { row, cx, fire } = await sidebar({
      log: [1, 2, 3, 4, 5].map((i) => shippedAt(`s${i}`, now - i, `feat: page ${i}`)),
      wanted: ["home", "agents-page", "docs", "agents"].map((on, i) =>
        wantedAt(i + 1, now - i - 1, `Show my work ${i}`, { on, links: ["https://example.invalid/help.md"] }),
      ),
    });
  const key = (id, key, is_held = false) => row(id).handlers.on_key_down({ key, is_held }, cx);
  row("hq-shipped");
  fire(); // Let the row take its own view before giving it the keyboard, as in restOn.
  const open = () => {
    key("hq-shipped", "down");
    fire();
    assert.ok(row("hq-shipped-inside"));
  };
  open();
  key("shipped-card-ask-1", "enter", true);
  key("shipped-card-ask-1", "escape");
  assert.equal(row("hq-shipped-inside"), null);
  assert.deepEqual(ran(), []);
  for (const id of ["ask-1", "ask-2", "ask-3", "ask-4", "more"]) {
    open();
    const target = `shipped-card-${id}`;
    assert.equal(style(row(target), "tab_index"), 0);
    if (id === "ask-2") row(target).handlers.on_click({}, cx);
    else key(target, id === "ask-1" ? "space" : "enter");
    assert.equal(row("hq-shipped-inside"), null);
  }
  key("hq-shipped", "enter");
  assert.deepEqual(ran(), [
    "tc-docs.page=home",
    "tc-docs.page=agents",
    "tc-docs.page=docs",
    "tc-docs.activity=shipped/s4",
    "tc-docs.activity=shipped",
    "tc-docs.activity=shipped",
  ]);
});

test("a day with nothing of yours leads with a report once and groups changes that only have commits", async (t) => {
  atOne(t);
  const noon = new Date().setHours(12, 0, 0, 0),
    log = [
      shippedAt("a", noon + 2, "feat(nav): add a menu", { title: "The menu opens from the keyboard." }),
      shippedAt("b", noon + 1, "feat(nav): add a menu"),
      { ...shippedAt("w", noon, "x"), kind: "wrong" },
      shippedAt("c", noon, "fix: keep the row", { areas: ["home"] }),
      shippedAt("old", noon - 86_400_000, "feat: yesterday's"),
    ];
  const { restOn } = await sidebar({ log });
  assert.equal(text(restOn("hq-shipped")), "2 shipped todayThe menu opens from the keyboard.1 more on HomeAll shipped");
  const one = await sidebar({ log: [log[3]] });
  assert.equal(text(one.restOn("hq-shipped")), "1 shipped todayKeep the row");
});

test("a day of commit titles names each change and opens its own Activity entry", async (t) => {
  atOne(t);
  const now = Date.now(),
    log = [
      shippedAt("nav", now, "fix(nav): keep the menu open", { title: "Keep the menu open", live: "merged" }),
      shippedAt("tax", now - 1, "fix: round the totals", { title: "Round the totals" }),
      shippedAt("copy", now - 2, "fix: round the totals"),
    ],
    { row, restOn, cx } = await sidebar({ log });
  assert.deepEqual(lines(restOn("hq-shipped")), [
    ["nav", "Keep the menu open"],
    ["tax", "Round the totals"],
  ]);
  row("shipped-card-tax").handlers.on_click({}, cx);
  assert.deepEqual(ran(), ["tc-docs.activity=shipped/tax"]);
});

test("bare labels and commit subjects stay in the totals when the request has no usable words", async (t) => {
  atOne(t);
  const now = Date.now(),
    { restOn } = await sidebar({
      log: [
        shippedAt("s1", now, "fix: sidebar spacing", { title: "Sidebar spacing" }),
        shippedAt("s2", now - 1, "feat: add the new toggle (#42)", { title: "Add the new toggle" }),
        shippedAt("s3", now - 2, "feat: tabs", { title: "Tabs", more: "", links: [] }),
      ],
      wanted: [
        wantedAt(1, now, "Sidebar spacing"),
        wantedAt(2, now - 1, "toggle-mode"),
        wantedAt(3, now - 2, "tabs", { said: "Restore closed tabs" }),
      ],
    });
  const card = restOn("hq-shipped");
  assert.equal(
    text(card),
    "3 shipped today3 requests went liveRestore closed tabs1 more in Sidebar, 1 elsewhereAll shipped",
  );
  assert.doesNotMatch(text(card), /spacing|toggle|undefined/i);
});

test("a repeated shipment keeps today's row, even when yesterday's close has the same title", async (t) => {
  atOne(t);
  const now = Date.now(),
    title = "The list stays open",
    { row, restOn, cx } = await sidebar({
      log: [
        shippedAt("today", now, "fix: keep the list", { title }),
        shippedAt("s1", now - 18 * 3600_000, "fix: something else", { title: "Yesterday the tabs disappeared." }),
      ],
      wanted: [wantedAt(1, now, title)],
    });
  assert.doesNotMatch(text(restOn("hq-shipped")), /Yesterday/);
  row("shipped-card-ask-1").handlers.on_click({}, cx);
  assert.deepEqual(ran(), ["tc-docs.activity=shipped/today"]);
});

test("when a request has only a label, a different shipment can lead without taking its credit", async (t) => {
  atOne(t);
  const now = Date.now(),
    { restOn, row, cx } = await sidebar({
      log: [
        shippedAt("s1", now, "feat: folders", { areas: ["docs"] }),
        shippedAt("s2", now - 1, "fix: tabs", { last: "Tabs reopen in the same order." }),
      ],
      wanted: [wantedAt(1, now, "folder-order", { on: "docs" })],
    });
  assert.deepEqual(lines(restOn("hq-shipped")), [
    ["s2", "Tabs reopen in the same order."],
    ["more", "1 more in DocsAll shipped"],
  ]);
  row("shipped-card-s2").handlers.on_click({}, cx);
  assert.deepEqual(ran(), ["tc-docs.activity=shipped/s2"]);
});

test("an older report with a saved picture can lead, with a short way to the oldest long step", async (t) => {
  atOne(t);
  const now = Date.now(),
    { row, restOn, side, beat, cx } = await sidebar({
      log: [1, 2].map((i) => shippedAt(`s${i}`, now - i, `feat: change ${i}`, { report: `r${i}.md` })),
      wanted: [
        wantedAt(1, now - 1, "Show open tabs"),
        wantedAt(2, now - 2, "Keep my lists open"),
        wantedAt(3, now - 3, "Try the menu", {
          stands: "needs-you",
          steps: ["Press the key and ".repeat(80) + "open it."],
        }),
      ],
    }),
    { gists } = side.sections,
    big = { width: 600, height: 240, image: "saved/list.png" };
  gists.read = async () => null;
  gists.found = null; // No thumbnail files: the fake already has both sizes.
  gists.find = async ({ id }) => (id === "s2" ? { dark: { big, small: big } } : null);
  beat();
  for (const job of gists.asked.values()) await gists.look(job, { sleep: async () => {}, notify() {} });
  assert.equal(lines(restOn("hq-shipped"))[0][0], "ask-2");
  assert.equal(findAll(row("shipped-picture"), (n) => n.kind === "image")[0].arg, big.image);
  assert.equal(text(row("shipped-try")), "For you to tryTry the menu");
  row("shipped-try").handlers.on_key_down({ key: "enter" }, cx);
  assert.deepEqual(saidNow["tc.docs.open"].request, { number: 3, asked: now - 3 - 3_600_000 });
});

test("one lead and up to three more of yours leave an exact remainder, even with 38 shipments", async (t) => {
  atOne(t);
  const noon = new Date().setHours(12, 0, 0, 0),
    many = (n) =>
      Array.from({ length: n }, (_, i) => shippedAt(`s${i}`, noon - i, `feat(docs): change ${i}`, { areas: ["docs"] })),
    asks = (n) => Array.from({ length: n }, (_, i) => wantedAt(i, noon - i, `Keep folder ${i} open`)),
    shown = async (changes, asked) => {
      const card = (await sidebar({ log: many(changes), wanted: asks(asked) })).restOn("hq-shipped");
      return lines(card).map(([id, words]) => (id === "more" ? words : id));
    };
  const first = ["ask-0", "ask-1", "ask-2", "ask-3"];
  assert.deepEqual(await shown(1, 1), ["ask-0"]);
  assert.deepEqual(await shown(3, 1), ["ask-0", "2 more in DocsAll shipped"]);
  assert.deepEqual(await shown(4, 4), first);
  assert.deepEqual(await shown(5, 5), [...first, "1 more in DocsAll shipped"]);
  assert.deepEqual(await shown(38, 8), [...first, "34 more in DocsAll shipped"]);
});

// A comparison for the brief, kept out of the panel. Only the order of the changes differs;
// both have the same counts, place summary and step to try.
function byTime(changes) {
  return changes.toSorted((a, b) => a.entry.at - b.entry.at).map(({ entry, words }) => `${clock(entry.at)} ${words}`);
}

test("the busiest pictured card fits the 1080p hover budget with the same facts as a short day line", async (t) => {
  atOne(t);
  const was = globalThis.window;
  t.after(() => {
    globalThis.window = was;
  });
  globalThis.window = { ...was, viewport_size: () => ({ width: 1920, height: 1080 }) };
  const now = Date.now(),
    log = Array.from({ length: 38 }, (_, i) =>
      shippedAt(`s${i}`, now - i * 300_000, `feat(docs): change ${i}`, { areas: ["docs"] }),
    ),
    outcomes = [
      "You can reopen a closed folder and keep the last file you were reading in view.",
      "Home shows which requests need your answer before work can continue.",
      "You can move a tab to another window without losing your place in the file.",
      "Decided opens at the last answer you read, even when you switch projects and come back after closing the window.",
    ],
    wanted = outcomes.map((more, i) =>
      wantedAt(i, log[i].at, `Request ${i}`, {
        more,
        links: i === 3 ? ["/p/answer-before.png", "/p/answer-after.png"] : [`/p/${i}.png`],
      }),
    ),
    next = wantedAt(42, now, "Check the menu", { stands: "needs-you", steps: ["Open the menu with the keyboard."] }),
    { side, restOn, beat } = await sidebar({
      log: [
        ...log,
        shippedAt("y", now - 86_400_000, "feat: yesterday"),
        shippedAt("old", now - 9 * 86_400_000, "feat: old"),
      ],
      wanted: [...wanted, next],
    });
  for (const ask of wanted)
    for (const file of ask.links)
      side.agents.shipped.pictures.known.set(file, {
        path: file.slice(1),
        at: ask.went,
        size: { width: 1280, height: 720 },
      });
  beat();
  const card = restOn("hq-shipped"),
    changes = lines(card);
  assert.match(text(card), /^38 shipped today4 requests went livethe most in a week/);
  assert.deepEqual(
    changes.map(([id]) => id),
    ["ask-3", "ask-0", "ask-1", "ask-2", "more"],
  );
  assert.equal(findAll(card, (n) => n.kind === "image").length, 5);
  assert.equal(changes.at(-1)[1], "34 more in DocsAll shipped");
  assert.equal(text(find(card, "shipped-try")), `For you to try${next.steps[0]}`);

  const { yours } = side.agents.cards.asOpened("hq-shipped", "shipped").card;
  for (const [i, { words }] of yours.entries())
    assert.equal(changes[i][1].replaceAll(" ", ""), words.replaceAll(" ", ""));
  const timeline = byTime(yours);
  assert.deepEqual(timeline, outcomes.map((words, i) => `${clock(log[i].at)} ${words}`).reverse());
  t.diagnostic(`By time: ${timeline.join(" • ")} • 34 more in Docs • For you to try: ${next.steps[0]}`);

  // The fake host records sizes, not font metrics. Count the explicit lines, the taller of words
  // and image on each row, and the padding and gaps of the card, including the two footer rows.
  const px = (node, key) => style(node, key) ?? 0,
    rowHeight = (row) => {
      const words = kids(row).find((n) => n.kind === "v_flex"),
        lines = kids(words);
      assert.ok(lines.length >= 2);
      const height = lines.reduce((h, line) => h + parseInt(style(line, "line_height")), 0);
      return (
        2 * px(row, "py") + Math.max(height, ...findAll(row, (n) => n.kind === "image").map((image) => px(image, "h")))
      );
    },
    rows = changes.slice(0, 4).map(([id]) => find(card, `shipped-card-${id}`)),
    pair = find(card, "pair-shipped-pair|0"),
    { CARD_ENDS, STEP, ROWS_OVER, ROWS_UNDER } = await loadMod("../shared/hover-card.js"),
    pad = px(rows[0], "py"),
    line = parseInt(style(findAll(find(card, "shipped-try"), (n) => text(n) === "For you to try")[0], "line_height")),
    head = 2 * line + 2 * pad,
    foot = 2 * line + 3 * pad,
    gaps = 2 * (CARD_ENDS + STEP) + 1 - ROWS_OVER - ROWS_UNDER + 4 + pad,
    high = head + foot + gaps + px(pair, "h") + rows.reduce((sum, row) => sum + rowHeight(row), 0);
  assert.equal(px(pair, "h"), 180);
  assert.equal(style(kids(card).at(-1), "max_h"), 538);
  assert.ok(high <= 538, `${high}px before borders`);
  t.diagnostic(`${high}px of 538px before borders`);

  const single = await sidebar({ log: [log[0]], wanted: [wanted[0]] });
  single.restOn("hq-shipped");
  assert.deepEqual(byTime(single.side.agents.cards.asOpened("hq-shipped", "shipped").card.yours), [
    `1:00pm ${outcomes[0]}`,
  ]);
});

test("requests and changes each add up on the card, whether one change answers many requests or a request has none", async (t) => {
  atOne(t);
  const noon = new Date().setHours(12, 0, 0, 0),
    log = Array.from({ length: 11 }, (_, i) =>
      shippedAt(`s${i}`, noon - i, `feat(docs): change ${i}`, { areas: ["docs"] }),
    ),
    ends = async (wanted) => {
      const { row, restOn, cx } = await sidebar({ log, wanted }),
        card = restOn("hq-shipped"),
        says = [text(row("shipped-requests")), ...lines(card).map(([id, says]) => (/^ask/.test(id) ? id : says))];
      row("shipped-requests").handlers.on_click({}, cx);
      return says;
    },
    none = (n) => Array.from({ length: n }, (_, i) => wantedAt(i, noon - i, `Setting ${i}`, { by: "" }));
  assert.deepEqual(await ends([0, 1, 2].map((i) => wantedAt(i, noon - i, `Show folder ${i}`, { by: "s0" }))), [
    "3 requests went live",
    "ask-0",
    "10 more in DocsAll shipped",
  ]);
  const changes = ["Change 0", "Change 1", "Change 2", "Change 3", "7 more in DocsAll shipped"];
  assert.deepEqual(await ends(none(3)), ["3 requests went live", ...changes]);
  assert.deepEqual(await ends(none(7)), ["7 requests went live", ...changes]);
  assert.deepEqual(ran(), ["tc-docs.page=home"], "where all of them are");
});

test("the request that came with a picture goes first, over it, and a press opens that big", async (t) => {
  atOne(t);
  const noon = new Date().setHours(12, 0, 0, 0),
    { side, row, restOn, cx } = await sidebar({
      home: "/home/me",
      log: [shippedAt("s1", noon, "feat: one"), shippedAt("s2", noon - 1, "feat: two")],
      wanted: [
        wantedAt(1, noon, "Keep tabs open"),
        wantedAt(2, noon - 1, "Show the menu", { links: ["~/docs/two/before-after.png"] }),
      ],
    }),
    order = () => lines(restOn("hq-shipped")).map(([id]) => id);
  assert.deepEqual(order(), ["ask-1", "ask-2"]);
  assert.equal(row("shipped-picture"), null, "with none to draw yet there's no room for one");
  const file = "/home/me/docs/two/before-after.png";
  side.agents.cards.hide(cx);
  side.agents.shipped.pictures.known.set(file, { path: "shipped-images/a.svg", size: null, gone: true });
  assert.deepEqual(order(), ["ask-1", "ask-2"], "and one Herdr can't size is as if there were none");
  side.agents.shipped.pictures.known.set(file, {
    path: "shipped-images/a.png",
    light: "shipped-images/a-light.png",
    size: { width: 2000, height: 1000 },
  });
  assert.equal(row("shipped-picture"), null, "and one that comes while you look is in the next card");
  side.agents.cards.hide(cx);
  assert.deepEqual(order(), ["ask-2", "ask-1"]);
  const was = theme(),
    drawnIn = (background, foreground) => {
      host.state.theme = new Proxy(was, { get: (_t, name) => ({ background, foreground })[name] ?? was[name] });
      return findAll(row("shipped-picture"), (n) => n.kind === "image").map((n) => n.arg);
    };
  assert.deepEqual(drawnIn("#100f0f", "#e6e4d9"), ["shipped-images/a.png"]);
  assert.deepEqual(drawnIn("#faf9f7", "#100f0f"), ["shipped-images/a-light.png"], "it follows the theme while it's up");
  host.state.theme = was;
  row("shipped-picture").handlers.on_click({ stop_propagation() {} }, cx);
  const [, opened] = host.ran.findLast(([name]) => name === "openOverlay");
  assert.equal(opened.props.file, file);
  assert.equal(row("shipped-picture"), null, "and the card is gone");
});

test("a request that came with a before and an after has both on the card, one over the other", async (t) => {
  atOne(t);
  const noon = new Date().setHours(12, 0, 0, 0),
    files = ["before", "after"].map((side) => `/home/me/docs/two/menu-${side}.png`),
    { side, row, restOn, cx } = await sidebar({
      home: "/home/me",
      log: [shippedAt("s1", noon, "feat: one")],
      wanted: [wantedAt(1, noon, "Show the menu", { links: files })],
    }),
    known = (sizes) =>
      sizes.forEach((size, i) =>
        side.agents.shipped.pictures.known.set(files[i], { path: `shipped-images/${i}.png`, size }),
      ),
    shows = () => {
      side.agents.cards.hide(cx);
      restOn("hq-shipped");
      return [Boolean(row("pair-shipped-pair|0")), Boolean(row("shipped-picture"))];
    },
    wide = { width: 1280, height: 720 };
  known([wide, { width: 640, height: 640 }]);
  const alone = () => findAll(row("shipped-picture"), (n) => n.kind === "image").map((n) => n.arg);
  assert.deepEqual(shows(), [false, true], "two of another shape can't lie over each other");
  known([wide, wide]);
  assert.deepEqual(shows(), [true, false]);
  const drawn = findAll(row("pair-shipped-pair|0"), (n) => n.kind === "image").map((n) => n.arg);
  assert.deepEqual(drawn.toSorted(), ["shipped-images/0.png", "shipped-images/1.png"]);
  row("enlarge-pair-shipped-pair|0-frame").handlers.on_click({}, cx);
  assert.deepEqual(
    host.ran.findLast(([name]) => name === "openOverlay")[1].props.pair.pictures.map((one) => one.file),
    files,
  );
  assert.equal(row("pair-shipped-pair|0"), null);
});

test("a ready pair leads, a smaller change keeps its own result, and late pictures wait for the next opening", async (t) => {
  atOne(t);
  const now = Date.now(),
    files = ["/docs/list-after.png", "/docs/tabs-before.png", "/docs/tabs-after.png", "/docs/keys.png"],
    { side, row, restOn, cx } = await sidebar({
      log: [1, 2, 3].map((i) => shippedAt(`s${i}`, now - i, `feat: change ${i}`)),
      wanted: [
        wantedAt(1, now - 1, "Keep lists open", { links: [files[0]] }),
        wantedAt(2, now - 2, "Restore closed tabs", { links: files.slice(1, 3) }),
        wantedAt(3, now - 3, "Remember my shortcuts", { links: [files[3]] }),
      ],
    }),
    known = (i) =>
      side.agents.shipped.pictures.known.set(files[i], {
        path: `copies/${i}.png`,
        light: `copies/${i}-light.png`,
        size: { width: 1200, height: 800 },
      }),
    pictures = (id) => findAll(row(id), (n) => n.kind === "image").map((n) => n.arg);
  const was = theme(),
    colors = (background, foreground) =>
      new Proxy(was, { get: (_t, name) => ({ background, foreground })[name] ?? was[name] });
  host.state.theme = colors("#100f0f", "#e6e4d9");
  [0, 1, 2].forEach(known);
  assert.deepEqual(
    lines(restOn("hq-shipped")).map(([id]) => id),
    ["ask-2", "ask-1", "ask-3"],
  );
  assert.deepEqual(pictures("shipped-card-ask-1"), ["copies/0.png"]);
  assert.deepEqual(pictures("shipped-card-ask-2"), []);
  known(3);
  assert.deepEqual(pictures("shipped-card-ask-3"), []);
  side.agents.cards.hide(cx);
  restOn("hq-shipped");
  assert.deepEqual(pictures("shipped-card-ask-3"), ["copies/3.png"]);
  host.state.theme = colors("#faf9f7", "#100f0f");
  assert.deepEqual(pictures("shipped-card-ask-1"), ["copies/0-light.png"]);
  host.state.theme = was;
});

test("on a narrow window long outcomes give way to whole requests and absent details never become news", async (t) => {
  atOne(t);
  const now = Date.now(),
    { restOn } = await sidebar({
      log: [
        shippedAt("s1", now, "fix: a list"),
        shippedAt("s2", now - 1, "feat: one-decided", { title: "One-decided", more: "", links: [] }),
      ],
      wanted: [
        wantedAt(1, now, "Open the list here", {
          more: `When you have ${"many folders and ".repeat(30)}files, the list stays open.`,
        }),
        wantedAt(2, now - 1, "one-decided"),
      ],
    });
  const was = globalThis.window;
  globalThis.window = { ...was, viewport_size: () => ({ width: 320, height: 1080 }) };
  try {
    const card = restOn("hq-shipped");
    assert.ok(style(card, "w") < 320);
    assert.match(text(card), /Open the list here/);
    assert.doesNotMatch(text(card), /one-decided|undefined|…|many folders/i);
    assert.match(text(card), /1 more/);
  } finally {
    globalThis.window = was;
  }
});

test("a before and an after that can't lie over each other never stand in for the result on the card", async (t) => {
  atOne(t);
  const noon = new Date().setHours(12, 0, 0, 0),
    [after, before] = ["after", "before"].map((side) => `/home/me/docs/two/menu-${side}.png`),
    wide = { width: 1280, height: 720 };
  for (const links of [
    [after, before],
    [before, after],
  ]) {
    const { side, row, restOn, cx } = await sidebar({
        home: "/home/me",
        log: [shippedAt("s1", noon, "feat: one")],
        wanted: [wantedAt(1, noon, "Show the menu", { links })],
      }),
      shows = (sizes) => {
        const { known } = side.agents.shipped.pictures;
        known.clear();
        for (const [file, size] of sizes) known.set(file, { path: `images/${file.slice(18)}`, size, gone: !size });
        side.agents.cards.hide(cx);
        restOn("hq-shipped");
        const one = row("shipped-picture");
        return one ? findAll(one, (n) => n.kind === "image").map((n) => n.arg) : [];
      },
      says = `with the ${links[0] === before ? "before" : "after"} linked first`;
    assert.deepEqual(
      shows([
        [after, wide],
        [before, { width: 640, height: 640 }],
      ]),
      ["images/menu-after.png"],
      `of another shape, ${says}`,
    );
    assert.deepEqual(
      shows([
        [after, wide],
        [before, null],
      ]),
      ["images/menu-after.png"],
      `the before gone, ${says}`,
    );
    assert.deepEqual(
      shows([
        [after, null],
        [before, wide],
      ]),
      [],
      `the after gone, ${says}`,
    );
  }
});

test("what went live since you last opened the card has a dot, and the first card ever has none", async (t) => {
  atOne(t);
  const noon = new Date().setHours(12, 0, 0, 0),
    log = [shippedAt("s1", noon, "feat: one"), shippedAt("s2", noon - 1000, "feat: two")],
    wanted = [wantedAt(1, noon, "Keep tabs open"), wantedAt(2, noon - 1000, "Show the menu")],
    dots = (card) => findAll(card, (n) => /^new-/.test(n.elementId ?? "")).map((n) => n.elementId.slice(17));
  const first = await sidebar({ log, wanted });
  assert.deepEqual(dots(first.restOn("hq-shipped")), []);
  first.beat();
  assert.equal(Number(localStorage.getItem("shipped.looked")), Date.now());
  const { restOn, row, beat } = await sidebar({
    log,
    wanted,
    localStorageMore: { "shipped.looked": String(noon - 500) },
  });
  assert.deepEqual(dots(restOn("hq-shipped")), ["ask-1"]);
  beat();
  assert.deepEqual(dots(row("hq-shipped-inside")), ["ask-1"], "it stays for as long as the card does");
});

// Early in the afternoon, so neither the sky nor the date turns while a test steps ahead.
const atOne = (t) => t.mock.timers.enable({ apis: ["Date"], now: new Date().setHours(13, 0, 0, 0) });
// Three things that shipped today.
const hills = () => {
  const noon = new Date().setHours(12, 0, 0, 0);
  return {
    log: [
      shippedAt("a", noon, "feat(nav): add a menu"),
      shippedAt("b", noon - 3_600_000, "fix: keep the row"),
      shippedAt("c", noon - 3_500_000, "docs: say how"),
    ],
  };
};

// Till the hills are made and come in nobody stands there.
const landIn = ({ side, cx, fire }) => {
  for (let i = 0; i < 8 && !side.agents.strip.isThere; i++) {
    fire();
    side.render(cx);
  }
  assert.ok(side.agents.strip.isThere);
};

test("an entry's card has its picture as a thumbnail beside its title, in one size whatever its shape, and a press opens it big", async (t) => {
  atOne(t);
  const noon = new Date().setHours(12, 0, 0, 0),
    entry = shippedAt("p", noon, "fix(nav): keep the menu still"),
    { side, row, restOn, cx } = await sidebar({ log: [entry] });
  const theme = (wide, high) => ({
    big: { image: "side-images/big.png", width: wide, height: high, ground: null },
    small: { image: "side-images/small.png", width: wide / 4, height: high / 4, ground: null },
  });
  const known = { gist: side.sections.gists.of(entry), again: Infinity, tries: 1 },
    has = (picture) => side.sections.gists.known.set("p", { ...known, picture });
  has(null);
  restOn("activity-p");
  assert.equal(row("opened-activity-p"), null, "with no picture there's no room for one");
  const sizes = [
    [398, 90],
    [170, 224],
    [40, 20],
  ].map(([width, height]) => {
    side.sections.cards.hide(cx);
    has({ dark: theme(width, height), light: null, full: "/home/me/docs/nav/after.png" });
    const card = restOn("activity-p"),
      [frame] = findAll(row("opened-activity-p"), (n) => style(n, "overflow_hidden") !== undefined);
    return [style(card, "w"), ...["w", "h"].map((side) => style(frame, side))];
  });
  assert.deepEqual(new Set(sizes.map(String)).size, 1);
  const shown = () => findAll(row("opened-activity-p"), (n) => n.kind === "image")[0].arg,
    was = shown();
  side.sections.gists.picture(entry).dark.thumb = { image: "side-images/cut.png", part: true, width: 94, height: 50 };
  assert.equal(shown(), was, "one cut while you look is in the next card");
  row("opened-activity-p").handlers.on_click({}, cx);
  const [, opened] = host.ran.findLast(([name]) => name === "openOverlay");
  assert.equal(opened.props.file, "/home/me/docs/nav/after.png");
  assert.equal(row("opened-activity-p"), null, "and its card is gone");
});
test("a picture the sidebar finds for an entry has its thumbnail cut before its card opens", async () => {
  const entry = shippedAt("p", new Date().setHours(12, 0, 0, 0), "fix(nav): keep the menu still"),
    { side, cx } = await sidebar({ log: [entry] }),
    { gists, thumbs } = side.sections,
    cut = [];
  const saved = { dark: { big: { image: "side-images/big.png", width: 398, height: 90 } }, light: null };
  gists.find = async () => saved;
  thumbs.make = async (all) => (cut.push(...all), true);
  gists.want([entry]);
  await gists.look(gists.asked.get(entry.id), { ...cx, sleep: async () => {} });
  assert.deepEqual(cut, [saved.dark]);
});
test("on a day with more than yesterday the card says so beside a rocket, which goes up as it opens and again on a press", async (t) => {
  atOne(t);
  const { log } = hills(),
    noon = new Date().setHours(12, 0, 0, 0),
    before = [24, 25, 48].map((hours) => shippedAt(`y${hours}`, noon - hours * 3_600_000, `fix: a ${hours}`)),
    { side, row, restOn, cx, pass, beat } = await sidebar({
      log: [...log, ...before],
      wanted: [wantedAt(1, noon, "A setting of the PC's", { by: "" })],
    }),
    top = () => style(row("shipped-rocket"), "top");
  restOn("hq-shipped");
  assert.equal(row("shipped-again"), null, "a week is never counted in a draw");
  assert.equal(side.agents.day, null);
  side.agents.cards.hide(cx);
  beat();
  assert.match(text(restOn("hq-shipped")), /^3 shipped today1 request went live1 more than yesterday/);
  const high = style(row("shipped-again"), "h");
  assert.equal(top(), high, "it comes from out of sight");
  pass(500);
  assert.equal(top(), 0);
  const takes = () => row("shipped-rocket").calls.findLast(([name]) => name === "transition")[1][1].duration;
  assert.ok(takes() > 1000);
  row("shipped-again").handlers.on_click({}, cx);
  assert.equal(top(), high);
  assert.ok(takes() < 20, "it's out of sight at once, and doesn't sink there");
  setStill(true);
  try {
    assert.equal(top(), 0);
  } finally {
    setStill(false);
  }
});

test("a row is drawn again once less motion is known to be asked for, or its step would have no ring", async () => {
  const { side } = await sidebar({ workers: [worker("nav")] }),
    a = side.agents.everyone().find(({ address }) => address === "nav"),
    looks = () => side.agents.lookOfRow(a, { detail: null, tab: null }, false),
    before = looks();
  assert.ok(before);
  setStill(true);
  try {
    assert.notEqual(looks(), before);
  } finally {
    setStill(false);
  }
});

// The list once it's been measured, with `tall` px for all of it, of which the agents take 200.
const measured = ({ side, cx }, tall) => {
  for (const [id, height] of [
    ["sheet-agents-part", tall],
    ["sheet-agents-room", tall],
    ["agents-rows", 200],
  ])
    find(side.render(cx), `${id}-size`).handlers.on_size_change({ height }, cx);
};
test("the hills stand at the sidebar's bottom however long the list is, with HQ and who runs now, and a press on them opens no card of the same hills", async (t) => {
  atOne(t);
  const list = hills(),
    one = await sidebar({
      ...list,
      terminals: [hq, worker("nav"), rested("menu")],
      shared: { "tc.yours": { menu: { says: "Answer 197", id: 197, path: null, question: "197|menu" } } },
    }),
    { row, side, cx, settle, restOn } = one;
  measured(one, 900);
  row("hq-shipped");
  landIn(one);
  assert.ok(row("hills-pet-nav") && row("hills-pet-menu"));
  assert.ok(row("hills-pet-hq"), "as at the head of Home's line");
  localStorage.removeItem("hills.said");
  side.agents.strip.tick(cx, { log: [], scrolled: 0 });
  assert.equal(text(row("hills-says")), "Menu needs you: 197");
  // Minimized for a while, in which one shipped.
  one.fire();
  one.beat();
  t.mock.timers.tick(20 * 60_000);
  list.log.unshift(shippedAt("d", Date.now() - 60_000, "fix(nav): close it"));
  one.beat();
  one.fire();
  t.mock.timers.tick(3000);
  one.beat();
  assert.equal(text(row("hills-says")), "1 shipped while you were away");
  const { on_hover, on_click } = row("hills-strip").handlers;
  assert.deepEqual([on_hover, row("row-hills-shipped"), typeof on_click], [undefined, null, "function"]);
  assert.equal(style(find(side.render(cx), "hills-strip-all"), "h"), 168);
});

test("the sky and the ground are there with the first draw of a start, before the hills are made", async (t) => {
  atOne(t);
  const one = await sidebar({ ...hills(), terminals: [hq, worker("nav")] });
  measured(one, 900);
  const first = one.side.render(one.cx);
  assert.equal(one.side.agents.strip.shown, null);
  assert.ok(style(find(first, "hills-sky-room"), "h") > 100);
  assert.ok(find(first, "hills-plain"));
});

// Herdr rounds a filled box out to whole pixels and cuts a drawn picture at the fraction, so where the panel ended on one the land was a pixel
// narrower than the ground under the rings (Tommy, 12/28).
test("the hills, the ground under the rings and their panel end on one whole pixel, at any zoom and width", async (t) => {
  atOne(t);
  const { groundUnder } = await loadMod("tc-side/hills-strip.js"),
    { FRAME, insideOf, sidePanel } = await loadMod("../shared/frame.js"),
    { div } = await import("gpui-kit");
  for (const pane_gaps of [true, false])
    for (const zoom of [1, 1.1, 1.25, 1.5, 2])
      for (const width of [355, 445.2, 462, 463]) {
        const one = await sidebar({ ...hills(), width, settings: { zoom }, layoutOptions: { pane_gaps } }),
          land = find(one.side.render(one.cx), "hills-strip-all"),
          wide = insideOf(width),
          says = `${width} wide, zoom ${zoom}, gaps ${pane_gaps}`;
        assert.equal(style(land, "w"), wide, says);
        assert.equal(style(groundUnder("#000", "#000", { wide, high: 42, free: pane_gaps })[0], "w"), wide);
        if (!pane_gaps) continue;
        const end = (FRAME + wide) * zoom;
        assert.ok(Math.abs(end - Math.round(end)) < 1e-6, `${says}: ends at ${end}`);
        assert.ok(wide <= width - 2 * FRAME && wide > width - 2 * FRAME - 1 / zoom, says);
        const panel = sidePanel(theme(), { y: 0, width, narrow: false }, div());
        assert.equal(style(findAll(panel, (el) => style(el, "left") === FRAME)[0], "w"), wide, `${says}: the panel`);
      }
});

test("a session Herdr says has an error, or is in no state we know, stands in the small hills like any other", async (t) => {
  atOne(t);
  for (const status of ["error", "unknown"]) {
    const one = await sidebar({
      ...hills(),
      terminals: [hq, worker("nav", { status }), rested("menu")],
      agents: [
        { ...rested("menu"), status, pane: "p2", tab: "t2", space: "s1", space_name: "app", tab_name: "2", seq: 2 },
      ],
    });
    measured(one, 900);
    one.row("hq-shipped");
    landIn(one);
    assert.ok(one.row("hills-pet-nav") && one.row("hills-pet-menu"), status);
  }
});

test("a session in the hills says in a tooltip what it makes and how it stands, has the row's menu on a right click, and a click goes to it", async (t) => {
  atOne(t);
  // One of the land, since those of the sea are out in the bay, at the edge.
  const one = await sidebar({
      ...hills(),
      terminals: [hq, worker("nav", { labels: { "tc.character": "wolf" } }), rested("menu")],
    }),
    { row, side, cx, settle, restOn } = one;
  measured(one, 900);
  row("hq-shipped");
  landIn(one);
  side.agents.work.of = ((of) => (k) => ({
    ...of.call(side.agents.work, k),
    plan: { path: "C:/docs/nav/plan.md", title: "Fix the nav" },
  }))(side.agents.work.of);
  restOn("agent-nav");
  assert.match(text(row("agent-nav-inside")), /Fix the nav/, "the full card stays on its row");
  // Over whoever it's about there's a tooltip, with no more than who it is, what it's making and how it stands.
  assert.match(row("hills-pet-nav-face").tip, /^Nav\nFix the nav\nNothing new$/);
  host.ran.length = 0;
  row("hills-pet-nav").handlers.on_click({}, { ...cx, stop_propagation() {} });
  const went = JSON.stringify(host.ran);
  host.ran.length = 0;
  row("agent-nav").handlers.on_click({}, { ...cx, stop_propagation() {} });
  assert.ok(went.includes("nav"));
  assert.equal(went, JSON.stringify(host.ran), "where a click on its row goes");
  row("hills-pet-nav").handlers.on_mouse_down({ position: { x: 5, y: 5 } }, { ...cx, stop_propagation() {} });
  const [, menu] = host.ran.findLast(([name]) => name === "openOverlay");
  assert.deepEqual(menu.props.target, { address: "nav", doc: "C:/docs/nav/plan.md", pinned: false });
});

// Lays the sidebar out in `total` px, under `agents` px of agents, until nothing moves any more: the hills take their place first, and the list
// has the rest. Says how high the hills are, and how many rows of Activity there are over it.
const placeIn = (one, total, agents) => {
  const { side, cx, fire } = one,
    hillsTall = (root) => style(find(root, "hills-strip-all"), "h") ?? 0;
  let root;
  for (let i = 0; i < 6; i++) {
    root = side.render(cx);
    const size = (id, height) => find(root, `${id}-size`)?.handlers.on_size_change({ height }, cx);
    size("sheet-agents-part", total + TOP);
    size("sheet-agents-room", total - hillsTall(root));
    size("agents-rows", agents);
    for (const { id, heading } of side.sections.laid) if (heading) size(id.replace(" ", "-"), 28);
    size("rows-activity", 28 * ((side.sections.fits?.activity ?? 7) + 1) + ROWS_END);
    side.sections.moved(cx);
    fire();
  }
  root = side.render(cx);
  return { hills: hillsTall(root), rows: side.sections.fits?.activity };
};
const { TOP } = await loadMod("tc-side/top-heading.js"),
  ROWS_END = (await loadMod("tc-side/parts.js")).underRows("line"),
  { HORIZON } = await loadMod("tc-side/hills-strip.js"),
  { airIn, leastAir, skyTall } = await loadMod("tc-side/hills-sky.js");
const busyDay = () => {
  const now = Date.now(),
    log = Array.from({ length: 90 }, (_, i) => shippedAt(`s${i}`, now - (i + 1) * 60_000, `feat: thing ${i}`));
  return { ...hills(), log };
};

test("the hills keep their place under a long Activity, which has fewer rows for them, and pressing for all of those doesn't push them out", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] }),
    tall = placeIn(one, 1700, 520);
  assert.equal(tall.hills, 168);
  const list = 520 + 28 * (tall.rows + 1) + ROWS_END;
  const over = 1700 - 168 - airIn(1700);
  assert.ok(list < over && list > over - 3 * 28, `${tall.rows} rows end where its sky does`);
  const sky = (one) => style(find(one.side.render(one.cx), "hills-sky-room"), "h");
  const { whole } = one.side.sections,
    free = whole - 168 - one.side.sections.placed(one.side.sections.look.above).at(-1).end;
  assert.ok(free >= airIn(whole));
  assert.equal(sky(one), skyTall({ hills: 168, horizon: HORIZON, free, whole }));
  assert.equal(text(one.row("activity-more")), `Show ${90 - tall.rows} more`);
  one.row("activity-more").handlers.on_click(null, one.cx);
  assert.equal(text(one.row("activity-more")), "Show fewer");
  assert.equal(style(one.row("hills-strip-all"), "h"), 168);
});

test("however long the lists are the hills keep all of their place with their sky, and the lists scroll over it", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] }),
    sky = () => style(find(one.side.render(one.cx), "hills-sky-room"), "h"),
    was = globalThis.window.viewport_size;
  t.after(() => (globalThis.window.viewport_size = was));
  for (const [window, least] of [
    [1080, 0],
    [2160, 72],
  ]) {
    globalThis.window.viewport_size = () => ({ width: 1920, height: window });
    assert.equal(leastAir(window), least);
    for (const agents of [520, 1400, 6000]) {
      const { rows } = placeIn(one, 900, agents);
      assert.equal(style(one.row("hills-strip-all"), "h"), 168, `${agents} of agents at ${window}`);
      assert.equal(style(one.row("hills-room"), "h"), 168 + least);
      assert.equal(sky(), 168 + least - HORIZON, "all of it over the land, down to nothing where the list ends");
      assert.equal(rows, 7, "Activity's rows don't go below what it always had");
    }
  }
});

test("the hills are lower before there are none, which is only where the lists would have fewer than six rows, and they come back with room to spare", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] }),
    { LIST_END } = await loadMod("tc-side/parts.js"),
    withRows = (count, high = 168) => high + count * 28 + LIST_END;
  assert.equal(placeIn(one, withRows(6), 440).hills, 168);
  assert.equal(placeIn(one, withRows(6) - 1, 440).hills, 120);
  assert.equal(placeIn(one, withRows(7), 440).hills, 120, "a row more doesn't bring all of them back at once");
  assert.equal(placeIn(one, withRows(6, 120), 440).hills, 120);
  assert.equal(placeIn(one, withRows(6, 120) - 1, 440).hills, 0);
  assert.equal(placeIn(one, withRows(7, 120), 440).hills, 0);
  assert.equal(placeIn(one, withRows(10), 440).hills, 168);
});

test("the hills in a low window give way, so up to three of those that need you are in sight, and first by their sky alone", async (t) => {
  atOne(t);
  const ask = (name) => worker(name, { status: "blocked" }),
    hillsWith = async (names, total, more) =>
      placeIn(await sidebar({ ...busyDay(), terminals: [hq, ...names.map(ask), worker("nav")], ...more }), total, 900)
        .hills;
  assert.equal(await hillsWith(["a", "b", "c", "d", "e"], 400), 0);
  assert.equal(await hillsWith(["a", "b", "c"], 400), 0, "three on an ordinary day come before them too");
  assert.equal(await hillsWith([], 400), 168);
  assert.equal(await hillsWith(["a", "b", "c", "d", "e"], 560), 168, "and with room for three they stay");
  for (const names of [["a"], ["a", "b", "c"]]) {
    const had = [];
    for (let total = 300; total <= 600; total += 10) had.push(await hillsWith(names, total));
    assert.deepEqual([...new Set(had)], [0, 120, 168], `with ${names.length} they get lower before they go`);
  }
  assert.equal(
    await hillsWith(["a", "b", "c", "d", "e"], 400, { localStorageMore: { "agents.folded": "true" } }),
    168,
    "with the agents folded there's nobody to give way to",
  );
  // Two headings are kept under the list there, and what they take is counted too.
  const prs = Array.from({ length: 4 }, (_, i) => PR(`pr-${i}`, "draft")),
    one = await sidebar({ ...busyDay(), prs, terminals: [hq, ...["a", "b", "c", "d", "e"].map(ask)] });
  let most = 0;
  for (let total = 700; total > 400; total -= 6) {
    const { hills } = placeIn(one, total, 900);
    if (!hills) break;
    const { sections } = one.side,
      room = total - hills;
    const kept = style(find(one.side.render(one.cx), "sections-below"), "h");
    most = Math.max(most, kept);
    assert.ok(room - kept >= sections.waitingTall, `in ${total} they have ${room - kept} of ${sections.waitingTall}`);
  }
  assert.ok(most > 60, `${most} is two of them`);
});

test("the sky goes straight to where it ends as the list grows or shrinks, and is gone from behind rows you point at", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] }),
    skies = [];
  Object.defineProperty(one.side.sections, "sky", {
    get: () => skies.at(-1) ?? null,
    set: (high) => skies.push(high),
  });
  placeIn(one, 1700, 520);
  assert.equal(skies.length, 1, `from the start it's right: ${skies}`);
  for (const [total, agents] of [
    [1000, 520],
    [1700, 520],
    [1700, 720],
    [1700, 520],
  ]) {
    const [was] = skies
      .splice(0, skies.length - 1)
      .slice(-1)
      .concat(skies.at(-1))
      .slice(-1);
    placeIn(one, total, agents);
    const ends = skies.at(-1);
    for (const high of skies)
      assert.ok(
        high >= Math.min(was, ends) && high <= Math.max(was, ends),
        `${total}, ${agents}: ${was}, then ${skies}`,
      );
  }
  const { sections } = one.side;
  sections.cards.over.add("activity");
  sections.heights.set("rows activity", 91 * 28);
  sections.moved(one.cx);
  for (let i = 0; i < 4; i++) one.fire();
  assert.equal(skies.at(-1), skyTall({ hills: 168, horizon: HORIZON, free: 0, whole: 1700 }));
});

test("a sidebar that opens again has the whole hills at once where it fits, and not after two minutes", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] });
  assert.ok(placeIn(one, 290, 440).hills === 0);
  let fits = 290;
  while (placeIn(await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] }), fits, 440).hills < 168) fits += 10;
  assert.ok(placeIn(one, fits, 440).hills < 168, "a little more room alone doesn't have it swing back and forth");
  // Folded for a while with nothing new, and open again.
  host.state.sidebarWidth = 48;
  one.side.render(one.cx);
  t.mock.timers.tick(60_000);
  host.state.sidebarWidth = 362;
  assert.equal(placeIn(one, fits, 440).hills, 168);
});

test("the hills fold away to a heading, Activity gets their room, folded they cost nothing, and one press brings them back", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] }),
    { side, cx } = one,
    { strip } = side.agents,
    has = (id) => Boolean(find(side.render(cx), id)),
    ends = () => {
      for (let i = 0; i < 8; i++) {
        t.mock.timers.tick(300);
        one.fire();
        side.render(cx);
      }
    };
  const open = placeIn(one, 1700, 520);
  assert.ok(has("hills-strip-all") && !has("hills-shut"));
  side.sections.foldHills(cx);
  assert.equal(localStorage.getItem("hills.folded"), "true");
  assert.ok(has("hills-strip-all") && has("hills-shut"), "one goes over into the other");
  ends();
  assert.ok(!has("hills-strip-all") && has("hills-shut"));
  assert.ok(!has("hills-sky-room"));
  assert.equal(strip.shown, null);
  assert.ok(!strip.mayIdle(), "nothing there moves");
  const shut = placeIn(one, 1700, 520);
  assert.ok(shut.rows > open.rows + 3, `${shut.rows} rows after ${open.rows}`);
  // One press, turned around halfway and pressed again.
  const press = () => find(side.render(cx), "section-hills").handlers.on_click({}, cx);
  press();
  assert.ok(has("hills-strip-all"));
  side.sections.foldHills(cx);
  side.sections.foldHills(cx);
  ends();
  assert.ok(has("hills-strip-all") && !has("hills-shut"));
  assert.equal(localStorage.getItem("hills.folded"), "false");
  // Started again while they're folded, the first draw has only the heading.
  const again = await sidebar({
      ...busyDay(),
      terminals: [hq, worker("nav")],
      localStorageMore: { "hills.folded": "true" },
    }),
    first = again.side.render(again.cx);
  assert.ok(!find(first, "hills-strip-all") && find(first, "hills-shut"));
  localStorage.setItem("hills.folded", "false");
  // However many agents there are over them, the heading that brings them back is there.
  localStorage.setItem("hills.folded", "true");
  placeIn(one, 555, 6000);
  assert.ok(has("hills-shut"));
  localStorage.setItem("hills.folded", "false");
  // In a sidebar too short for them there's no heading either.
  assert.equal(placeIn(one, 290, 520).hills, 0);
  assert.ok(!has("hills-shut"));
});

test("hills that give way to the agents close from under the list instead of vanishing, and open as there's room again", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] }),
    { side, cx } = one,
    { sections, motion } = side;
  placeIn(one, 555, 440);
  const { form } = sections;
  assert.equal(form, "hills");
  Object.assign(motion, { seenAt: Date.now(), back: 0 });
  const takes = (form) => {
    sections.take({ form, fits: {} }, cx);
    side.render(cx);
  };
  const room = () => find(side.render(cx), "hills-room"),
    tall = () => style(room(), "h");
  takes(null);
  assert.ok(find(room(), "hills-strip-all"), "they're still there to go");
  assert.ok(!find(room(), "hills-shut"), "with no heading, since nobody folded them");
  for (let i = 0; i < 4 && motion.folds.has("hills"); i++) {
    t.mock.timers.tick(300);
    one.fire();
  }
  assert.equal(room(), null, "and then nothing of them is drawn");
  Object.assign(motion, { seenAt: Date.now(), back: 0 });
  takes(form);
  assert.equal(tall(), 0, "they open from nothing");
  // Folded away by a press as they give way, they go on closing.
  for (const gives of [{ form }, null]) {
    motion.folds.clear();
    localStorage.removeItem("hills.folded");
    Object.assign(motion, { seenAt: Date.now(), back: 0 });
    Object.assign(sections, { form, gives: () => gives && { form: "shut" } });
    takes(null);
    sections.foldHills(cx);
    side.render(cx);
    assert.ok(find(room(), "hills-strip-all"), gives ? "into their heading" : "with no room for a heading either");
  }
  delete sections.gives;
  localStorage.removeItem("hills.folded");
  // Not in front of you, or with motion off, they're just there or gone.
  motion.folds.clear();
  motion.back = Date.now();
  takes(null);
  assert.equal(room(), null);
});

test("a short sidebar with no hills has none in the first draw after an update either", async (t) => {
  atOne(t);
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const how = () => ({ ...busyDay(), terminals: [hq, worker("nav")] }),
    was = await sidebar(how());
  const { hills: high, rows } = placeIn(was, 290, 440);
  assert.equal(high, 0);
  const { side, cx } = await sidebar(how());
  assert.equal(find(side.render(cx), "hills-strip-all"), null);
  assert.deepEqual([side.sections.fits.activity, side.agentsHeight, side.listHeight], [rows, 440, was.side.listHeight]);
});

test("the hills stay as high in the first draw after the update that gave them their name in the code", async (t) => {
  atOne(t);
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const how = () => ({ ...busyDay(), terminals: [hq, worker("nav")] }),
    was = await sidebar(how());
  const { hills: high } = placeIn(was, 1200, 440);
  assert.equal(high, 168);
  was.side.sections.form = "town"; // As the copy before it has it.
  const { side, cx } = await sidebar(how());
  assert.equal(style(find(side.render(cx), "hills-strip-all"), "h"), high);
});

test("after an update the sidebar's lists are where you'd scrolled them from the first draw", async (t) => {
  atOne(t);
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const how = () => ({ ...busyDay(), terminals: [hq, worker("nav")] }),
    was = await sidebar(how());
  Object.assign(was.side.scroll, { y: 130, content: 2000 });
  const { side, cx } = await sidebar(how());
  assert.equal(style(find(side.render(cx), "stays-down"), "top"), 130);
});

test("a session that ends and one that starts change neither the hills nor Activity's rows", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] });
  // A row, and one alone in its group, whose heading goes with it. At every height round where the hills get small, and further up.
  for (const session of [55, 89])
    for (const total of [770, 800, 830, 860, 890, 920, 1300, 1700]) {
      placeIn(one, total, 440);
      const more = placeIn(one, total, 440 + session),
        after = [440, 440 + session, 440, 440 + session].map((agents) => placeIn(one, total, agents));
      for (const { hills, rows } of after)
        assert.deepEqual([hills, rows], [more.hills, more.rows], `${session}px in ${total}px`);
    }
});

test("room a session left is taken once it has been free for two minutes, so no gap stays over the hills", async (t) => {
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

test("a draw that comes late doesn't take the hills out", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] }),
    { side, cx, fire } = one;
  placeIn(one, 1000, 440);
  const root = side.render(cx);
  find(root, "sheet-agents-part-size").handlers.on_size_change({ height: 420 + TOP }, cx);
  find(root, "sheet-agents-room-size").handlers.on_size_change({ height: 420 - 168 }, cx);
  for (let i = 0; i < 6; i++) {
    side.sections.moved(cx);
    fire();
  }
  assert.equal(placeIn(one, 420, 440).hills, 168);
});

test("with several projects on the go each thing says its own, and a press on the count shows them all", async () => {
  const noon = new Date().setHours(12, 0, 0, 0),
    log = [
      shippedAt("a", noon + 1, "feat: add a menu", { title: "A menu opens here." }),
      shippedAt("b", noon, "fix: keep the row", { repo: "billing", title: "The row stays here." }),
    ];
  const { row, restOn, cx } = await sidebar({
    log,
    wanted: [wantedAt(1, noon + 1, "Show the menu", { by: "a" }), wantedAt(2, noon, "Keep the row", { by: "b" })],
  });
  const only = () => host.state.shared["tc.projects.only"];
  Object.assign(host.state.shared, {
    "tc.projects": { active: ["app", "billing"], of: {}, names: {}, spaces: {} },
    "tc.projects.only": "app",
  });
  assert.equal(
    text(restOn("hq-shipped")),
    "2 shipped today2 requests went liveA menu opens here.in appThe row stays here.in billing",
    "the switch over the pages leaves the sidebar whole",
  );
  row("shipped-card-ask-1").handlers.on_click({}, cx);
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
    WAITS = "agent-section-status-waiting",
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
    ["You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)", "Limit resets 7pm"],
    [
      "You've hit your 5-hour limit · resets 1:20am (America/Los_Angeles) · out of usage credits",
      "Limit resets 1:20am",
    ],
    ["You've hit your weekly limit · resets Dec 27, 9am (America/Los_Angeles)", "Limit resets Dec 27, 9am"],
    ["You've hit your Opus limit · resets Dec 27, 9am (America/Los_Angeles)", "Limit resets Dec 27, 9am"],
  ])
    assert.deepEqual(await at(failed(msg)), waits(says), msg);
  const msg = "You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)",
    second = Math.round(Date.now() / 1000);
  assert.deepEqual(await at(failed(msg), { nav: { ahead: 3 } }), waits("Limit resets 7pm"), "whatever its work is at");
  for (const [resets, says] of [
    [second + 60, "Limit resets 7pm"],
    [second - 60, "Limit reset at 7pm"],
  ])
    assert.equal((await at(failed(msg, { labels: { limits: `5h:100:${resets} 7d:40:` } }))).says, says);
  const opus = failed("You've hit your Opus limit · resets 9am", { labels: { limits: `5h:12:${second - 60} 7d:40:` } });
  assert.equal((await at(opus)).says, "Limit resets 9am", "the 5-hour one's reset isn't its own");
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
  assert.deepEqual([working.heads, working.says], [[false, false], "Fixing it"], "back at work");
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

test("live work goes by when it shipped, and neither a later turn nor a doc moves that", async () => {
  const MIN = 60_000,
    now = Date.now(),
    log = [
      { id: "e2", at: now - 80 * MIN, kind: "read", title: "How the nav waits", by: "nav", links: [] },
      { id: "e1", at: now - 90 * MIN, kind: "shipped", title: "The nav waits", by: "nav", links: [] },
    ],
    shippedAt = async (log) => {
      const { side, row } = await sidebar({ workers: [worker("nav")], log, pushes: [push("nav", "passed")] });
      row("agent-nav");
      return side.sections.work.shippedAt(host.state.terminals.find(({ address }) => address === "nav"));
    };
  assert.equal(await shippedAt(log), now - 90 * MIN);
  assert.equal(await shippedAt([]), null, "and one that isn't in the log has no time");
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

test("how long a session stood waiting for you is noted for Analytics, and not where an end of it is unknown", async () => {
  const { list, look, none } = await watched(),
    written = [];
  host.state.writeTextFile = async (path, text) => written.push([path.split("/").at(-2), JSON.parse(text)]);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
  list.persist = true;
  look(100, 109, "working");
  look(110, 129, "blocked");
  look(130, 135, "working");
  await settle();
  assert.deepEqual(written, [
    ["stood", { id: `nav-${110 * 60_000}`, address: "nav", name: "nav", from: 110 * 60_000, to: 130 * 60_000 }],
  ]);
  look(136, 140, "blocked", { is: "done" });
  look(141, 145, "working");
  await settle();
  assert.equal(written.length, 2, "one that asks in a doc waits as well");
  look(146, 150, "blocked", { is: "done" });
  look(300, 310, "blocked", { is: "done" });
  look(500, 505, "done");
  await settle();
  assert.equal(written.length, 2, "nobody saw when it ended");
  look(506, 510, "blocked");
  none(511, 521);
  look(522, 530, "working");
  await settle();
  assert.equal(written.length, 2, "another session in its terminal, whose wait it never was");
});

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

test("a fresh Activity log takes today's rows without formatting a date for every entry", (t) => {
  const start = new Date(2026, 11, 24).getTime(),
    end = new Date(2026, 11, 25).getTime(),
    entries = [
      { at: end },
      { at: end - 1 },
      { at: start },
      ...Array.from({ length: 10_190 }, (_, i) => ({ at: start - 1 - i * 60_000 })),
    ],
    years = t.mock.method(Date.prototype, "getFullYear");
  assert.deepEqual(ofToday(entries, start), entries.slice(1, 3));
  assert.deepEqual(ofToday(entries, end), [entries[0]]);
  assert.ok(years.mock.callCount() <= 2, `${years.mock.callCount()} dates for two days`);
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
    k = worker("nav", { address: "t1" });
  host.reset({ terminals: [k] });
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

// Pull requests of no agent here, as [title, how it stands, how CI went], the newest first.
const pulls = (...all) =>
  all.map(([title, review = "draft", ci = "passed"], i) => ({
    ...PR(`old-${i}`, review),
    number: 100 + i,
    title,
    url: `https://pr/${100 + i}`,
    ci,
    ...(ci === "failed" && { run: `https://ci/${i}` }),
    at: Date.now() - i * 1000,
  }));
const pullRows = (one) =>
  findAll(one.side.render(one.cx), (n) => /^work-row-/.test(n.elementId ?? "")).map((row) => [
    icons(row)[0].replace(".svg", ""),
    text(row),
  ]);

test("a row's icon and the gap after it are one box, so its name starts where the heading's words do at 125% too", async () => {
  const { side, cx } = await sidebar({
      localStorageMore: { "prs.all": "true" },
      prs: pulls(["fix(chat): keep trying"], ["build: check first", "draft", "failed"]),
    }),
    rows = [
      ...findAll(side.render(cx), (n) => /^work-row-/.test(n.elementId ?? "")),
      ...findAll(side.render(cx), (n) => /^agent-(?!icon)/.test(n.elementId ?? "")),
    ];
  assert.ok(rows.length > 2);
  for (const one of rows) {
    if (!icons(one).length) continue; // A program we have no mark for.
    const [box] = findAll(one, (n) => style(n, "mr") !== undefined && icons(n).length === 1);
    assert.deepEqual([style(box, "w"), style(box, "mr")], [20, -8], one.elementId);
  }
});

test("Your PRs counts every listed row including drafts, and still gives the draft count on hover", async () => {
  const prs = pulls(
    ["fix: totals", "open"],
    ["feat: orders", "approved"],
    ["docs: orders", "changes"],
    ["test: totals", "open", "running"],
    ["test: checkout", "draft", "failed"],
    ["docs: returns", "draft", "running"],
    ...Array.from({ length: 18 }, (_, i) => [`fix: order ${i}`]),
  );
  const { row, side } = await sidebar({ prs });
  const head = row("section-prs");
  assert.equal(text(head), "Your PRs24");
  assert.match(head.tip, /20 drafts/);
  const t = Object.assign(theme(), { motion: side.motion });
  for (const copy of ["-top", "-kept"]) {
    const pinned = side.sections.heading(t, "prs", prs.length, true, null, copy);
    assert.match(text(pinned), /^Your PRs24/);
    assert.match(pinned.tip, /20 drafts/);
  }
  const card = side.sections.inCard(t, "prs", 360);
  assert.equal(text(card.top), "Your PRs24");
  assert.match(card.top.tip, /20 drafts/);
  const only = (await sidebar({ prs: pulls(["fix: order"]) })).row("section-prs");
  assert.equal(text(only), "Your PRs1");
  assert.match(only.tip, /1 draft\b/);
});

test("the mark in front of a pull request says what kind of change it is, and the last updated comes first whatever that is", async () => {
  const { side, cx, row, restOn } = await sidebar({
    localStorageMore: { "prs.all": "true" },
    prs: pulls(
      ["test: an empty order"],
      ["fix(chat): keep trying", "draft"],
      ["Bring back the old page"],
      ["build: check first", "draft", "failed"],
      ["feat(api): add a page", "open"],
      ["docs: say how"],
      ["fix: round it", "approved"],
      ["feat: a part whose name is far too long for this row(x): or not"],
    ),
  });
  const rows = pullRows({ side, cx });
  assert.deepEqual(
    rows.map(([mark]) => mark),
    ["flask", "wrench", "git-pull-request-draft", "box", "star", "broom", "wrench", "star"],
  );
  assert.match(rows[3][1], /^Check firstFix itNobody's on it/);
  assert.deepEqual(
    rows.toSpliced(3, 1).map(([, says]) => says),
    [
      "An empty ordernow",
      "Keep tryingchatnow",
      "Bring back the old pagenow",
      "Add a pagein reviewnow",
      "Say hownow",
      "Round itapprovednow",
      "A part whose name is far too long for this row(x): or notnow",
    ],
  );
  assert.equal(text(row("section-prs")), "Your PRs8");
  assert.match(row("section-prs").tip, /6 drafts/);
  const heads = findAll(side.render(cx), ({ elementId = "" }) => /^section-[a-z]+$/.test(elementId));
  assert.ok(heads.length > 1);
  for (const head of heads) {
    const labels = findAll(head, (n) => style(n, "font_semibold")).map(text);
    assert.equal(labels.length, 1, `${head.elementId} has one semibold heading`);
    assert.ok(text(head).startsWith(labels[0]), `${head.elementId} starts with its heading`);
    assert.equal(style(head, "font_normal"), true, `${head.elementId} leaves counts regular`);
  }
  assert.match(
    text(restOn(`work-pr-${REPO}-101`)),
    /^Keep trying.*#101 .*, fix in chat/,
    "what the mark means is in its card",
  );
  const ci = await sidebar({ prs: pulls(["fix: a"], ["ci(hooks): try again"]) });
  assert.match(text(ci.restOn(`work-pr-${REPO}-101`)), /, CI in hooks/, "a name in capitals keeps them");
  const all = await sidebar({ prs: pulls(["fix: a"], ["fix: b"]) });
  assert.equal(text(all.row("section-prs")), "Your PRs2");
  assert.match(all.row("section-prs").tip, /2 drafts/);
  assert.equal(text((await sidebar({ prs: pulls(["fix: a", "open"]) })).row("section-prs")), "Your PRs1");
});

test("an update moves a pull request to the top once the pointer is off the rows, and an old one that needs you stays in sight", async (t) => {
  atOne(t);
  const DAY = 86400_000,
    ages = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((days) => [`fix: thing ${days}`, days]),
    prs = pulls(...ages.map(([title]) => [title]), ["fix: old and failed", "open", "failed"]).map((one, i) => ({
      ...one,
      at: Date.now() - (i + 1) * DAY,
    })),
    page = await sidebar({ prs }),
    names = () => pullRows(page).map(([, says]) => /^(Thing \d|Old and failed)/.exec(says)[0].replace("Thing ", ""));
  assert.deepEqual(names(), ["1", "2", "3", "4", "Old and failed"], "five rows, the failed one where its age puts it");
  const { cards, pipeline } = page.side.sections,
    updated = (i) => {
      pipeline.found = structuredClone(pipeline.found);
      pipeline.found.repos[REPO].prs[i].at = Date.now();
    };
  cards.over.add("work-pr");
  names();
  t.mock.timers.tick(31_000); // Going down the list takes a while, and the wait is from the update.
  updated(2);
  assert.deepEqual(names(), ["1", "2", "3", "4", "Old and failed"], "none moves under the pointer");
  const draws = () => {
    const was = page.cx.redraws;
    page.beat();
    return page.cx.redraws > was;
  };
  t.mock.timers.tick(29_000);
  assert.equal(draws(), false);
  t.mock.timers.tick(2_000);
  assert.equal(draws(), true);
  assert.equal(names()[0], "3", "but not for one left lying there");
  draws();
  assert.equal(draws(), false, "and then it's quiet");
  updated(1);
  names();
  assert.equal(draws(), false);
  cards.over.clear();
  assert.equal(draws(), true, "it asks for the new order once the pointer has left");
  assert.deepEqual(names(), ["2", "3", "1", "4", "Old and failed"]);
});

test("Your PRs keeps rows together across kinds and states, open and folded", async () => {
  const { side, cx } = await sidebar({
    localStorageMore: { "prs.all": "true" },
    prs: pulls(["fix: a", "changes"], ["feat: b", "approved"], ["feat: c"], ["fix: d"], ["fix: e"], ["test: f"]),
  });
  const starts = findAll(side.render(cx), (n) => /^(work-row-pr|kind-gap)/.test(n.elementId ?? "")).map((n) =>
    n.elementId.startsWith("kind") ? "|" : text(n)[0],
  );
  assert.equal(starts.join(""), "ABCDEF");
  const card = side.sections.inCard(Object.assign(theme(), { motion: side.motion }), "prs", 360);
  assert.equal(card.rows.length, 6);
});

test("the sidebar clock updates the review wait without redrawing the neighboring draft", async (t) => {
  atOne(t);
  const now = Date.now(),
    review = { ...PR("team", "open"), mine: false, asked: now - 59 * 60_000, repo: "shop" },
    page = await sidebar({
      prs: [{ ...PR("other", "draft"), number: 42, url: "https://pr/42", at: now - 2 * 86400_000 }],
      localStorageMore: {
        reviews: JSON.stringify({ asked: now, hosts: { "github.com": { at: now, total: 1, reviews: [review] } } }),
      },
    });
  pullRows(page);
  page.fire();
  const rows = pullRows(page);
  assert.match(rows[1][1], /2d$/);
  const sections = page.side.sections,
    row = sections.views.views.get(`work-review-${review.url}`).entity,
    told = [];
  assert.match(text(row), /your team, 59m$/);
  page.cx.notify = (entity) => told.push(entity);
  t.mock.timers.tick(60_000);
  sections.refreshTimes(page.cx, Date.now());
  assert.equal(told.length, 1);
  assert.equal(told[0], row);
  assert.match(text(row), /your team, 1h$/);
});

test("a dozen drafts of one scope show ages alone and only a changed age wakes its row", async (t) => {
  atOne(t);
  const prs = pulls(...Array.from({ length: 12 }, (_, i) => [`fix(cart): total ${i}`])).map((one, i) => ({
    ...one,
    at: Date.now() - (i ? i * 86400_000 : 59 * 60_000),
    opened: Date.now() - 16 * 86400_000,
  }));
  const page = await sidebar({ prs, localStorageMore: { "prs.all": "true" } });
  assert.deepEqual(
    pullRows(page).map(([, s]) => s),
    prs.map((_, i) => `Total ${i}${i ? `${i}d` : "59m"}`),
  );
  page.fire();
  page.side.render(page.cx);
  const sections = page.side.sections,
    first = sections.views.views.get(`work-pr-${REPO}-100`);
  assert.match(text(first.entity), /59m$/);
  const told = [];
  page.cx.notify = (entity) => told.push(entity);
  t.mock.timers.tick(60_000);
  sections.refreshTimes(page.cx, Date.now());
  assert.equal(told.length, 1);
  assert.equal(told[0], first.entity);
  assert.match(text(first.entity), /1h$/);
  assert.match(text(page.restOn(`work-pr-${REPO}-104`)), /Updated 4 days ago, opened 16 days ago/);
  assert.equal(sections.forHome([])[0].at, prs[0].at);
});

test("the part a draft is of gives way before its name does, and a longer sidebar has room for it", async () => {
  const prs = pulls(["fix(checkout): keep the menu open while the pointer is on its way there"], ["fix(cart): totals"]),
    says = async (width) => pullRows(await sidebar({ prs, width }))[0][1].endsWith("checkoutnow");
  assert.deepEqual([await says(240), await says(362)], [false, true]);
});

test("Home has the same marks in the same order, with what each means", async () => {
  const { side, row } = await sidebar({ prs: pulls(["test: an empty order"], ["fix(chat): keep trying"]) });
  row("agent-hq");
  assert.deepEqual(
    side.sections.forHome([]).map(({ icon, kind }) => [icon, kind]),
    [
      ["mods/tc-side/flask.svg", "Test"],
      ["mods/tc-side/wrench.svg", "Fix in chat"],
    ],
  );
});

const drafts = (many) => pulls(...Array.from({ length: many }, (_, i) => [`fix: thing ${i}`]));

test("pull requests and Activity share a tall window evenly, a short one leaves each a few, and one with fewer leaves its room to the other", async (t) => {
  atOne(t);
  const day = { ...busyDay(), terminals: [hq, worker("nav")] },
    one = await sidebar({ ...day, prs: drafts(24) }),
    shown = () => findAll(one.side.render(one.cx), (n) => /^work-row-pr/.test(n.elementId ?? "")).length;
  const tall = placeIn(one, 1700, 520);
  assert.equal(tall.hills, 168);
  assert.ok(Math.abs(shown() - tall.rows) <= 1 && tall.rows > 7, `${shown()} and ${tall.rows}`);
  assert.equal(text(one.row("prs-more")), `Show ${24 - shown()} more`);
  const short = placeIn(one, 800, 440);
  assert.deepEqual([shown(), short.rows], [5, 7]);
  const few = placeIn(await sidebar({ ...day, prs: drafts(3) }), 1700, 520);
  assert.ok(few.rows > tall.rows + 4, `${few.rows} after ${tall.rows}`);
});

test("showing all of the pull requests moves nothing over them, and changes neither the hills nor what the others show", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")], prs: drafts(24) }),
    before = placeIn(one, 1700, 520);
  one.row("prs-more").handlers.on_click(null, one.cx);
  assert.equal(text(one.row("prs-more")), "Show fewer");
  assert.equal(pullRows(one).length, 24);
  assert.deepEqual(placeIn(one, 1700, 520), before);
  one.row("prs-more").handlers.on_click(null, one.cx);
  assert.deepEqual(placeIn(one, 1700, 520), before);
});

test("a section that's folded gives its room to the others, and has the rows it had as it opens again", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")], prs: drafts(24) }),
    before = placeIn(one, 1700, 520),
    shown = pullRows(one).length;
  const press = () => {
    one.row("section-prs").handlers.on_click({}, one.cx);
    t.mock.timers.tick(1000);
  };
  press();
  assert.ok(placeIn(one, 1700, 520).rows > before.rows + shown / 2);
  press();
  assert.equal(pullRows(one).length, shown, "from the first draw");
  assert.deepEqual(placeIn(one, 1700, 520), before);
});

// With `names` in the list of hidden repos.
const hiding = (...names) => ({
  shared: { "tc.repos.hidden": names },
  readTextFile: async () => JSON.stringify(names),
});
test("a hidden repo takes no room from the visible lists", async () => {
  const rowsWith = async (more) => {
    const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")], prs: drafts(24), ...more }),
      { rows } = placeIn(one, 1300, 440);
    await one.settle(); // Or its read of the list ends in the next one.
    return rows + pullRows(one).length;
  };
  assert.equal(await rowsWith(hiding("billing")), await rowsWith(hiding()));
});

test("an agent's own pull request in a hidden repo is still on its row, and the others there are out of sight", async () => {
  const { side, row } = await sidebar({
    workers: [worker("nav")],
    prs: [PR("nav", "changes"), ...pulls(["fix: the cart"])],
    ...hiding("app"),
  });
  assert.equal(row(`work-pr-${REPO}-101`), null);
  assert.equal(row("section-prs"), null);
  assert.equal(side.sections.work.of(host.state.terminals[1]).row.state, "changes");
});

test("a section that comes after the others were laid out has the rows there's room for at once", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")] }),
    { sections } = one.side;
  placeIn(one, 1700, 440);
  const { activity } = sections.fits;
  sections.pipeline.found = {
    ...sections.pipeline.found,
    repos: { [REPO]: { pushes: [], prs: drafts(24), merged: [] } },
  };
  one.side.render(one.cx);
  sections.moved(one.cx);
  assert.ok(pullRows(one).length > 7, `${pullRows(one).length} pull requests, and no wait`);
  assert.ok(sections.fits.activity < activity);
});

test("hiding a repo leaves what's only here in sight", async () => {
  const two = ["nav", "menu"].map((name) => worker(name, { cwd: "/code/nav" })),
    { side, cx } = await sidebar({
      terminals: [hq, ...two],
      workers: [worker("nav")],
      folders: { nav: { ahead: 2, added: 3, removed: 1 } },
      prs: [PR("nav", "draft")],
      ...hiding("app"),
    });
  side.render(cx);
  assert.deepEqual(
    side.sections.work.loose.map(({ number, state }) => [number ?? null, state]),
    [[null, "push"]],
  );
});

test("the folded sidebar's card has a dozen rows of a section, since it has the window's whole height", async () => {
  const { side, row } = await sidebar({ prs: drafts(24) });
  row("agent-hq");
  side.sections.within = {};
  const { rows } = side.sections.inCard(theme(), "prs", 400);
  assert.deepEqual([rows.length, text(rows.at(-1))], [13, "Show 12 more"]);
});

test("no list changes its rows while the pointer is on one of them or on the button for the rest", async (t) => {
  atOne(t);
  const one = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")], prs: drafts(24) }),
    before = placeIn(one, 1700, 440),
    { sections } = one.side;
  sections.cards.over.add("work");
  assert.equal(placeIn(one, 1300, 440).rows, before.rows);
  sections.cards.over.clear();
  for (const id of ["prs-more", "activity-more"]) {
    one.side.motion.over.add(id);
    assert.equal(placeIn(one, 1300, 440).rows, before.rows, id);
    one.side.motion.over.delete(id);
  }
  assert.ok(placeIn(one, 1300, 440).rows < before.rows);
});

test("what failed or waits for you is in sight however many there are, and the rest are a press away", async (t) => {
  atOne(t);
  const many = [
      ...drafts(9),
      ...pulls(...Array.from({ length: 6 }, (_, i) => [`fix: broken ${i}`, i % 2 ? "approved" : "changes"])).map(
        (pr) => ({
          ...pr,
          number: pr.number + 50,
          url: `${pr.url}-wants`,
        }),
      ),
    ],
    one = await sidebar({ prs: many });
  assert.deepEqual(
    pullRows(one).map(([, says]) => /(?:approved|changes requested)now$/.test(says)),
    Array(6).fill(true),
  );
  assert.equal(text(one.row("prs-more")), "Show 9 more");
  // They take their room from the others, down to the few those keep.
  const wants = pulls(...Array.from({ length: 30 }, (_, i) => [`fix: broken ${i}`, "changes"])),
    long = await sidebar({ ...busyDay(), terminals: [hq, worker("nav")], prs: wants });
  assert.equal(placeIn(long, 1700, 520).rows, 7);
  assert.equal(pullRows(long).length, 30);
});

test("telling Home an unclaimed PR is red doesn't read the failure logs on each sidebar tick", async () => {
  const { side, cx } = await sidebar({ prs: pulls(["fix: totals", "open", "failed"]) });
  side.render(cx);
  let reads = 0;
  Object.defineProperty(host.state.shared, "tc.failures.why", {
    configurable: true,
    get() {
      reads++;
      return {};
    },
  });
  assert.equal(side.sections.forHome([])[0].state, "wrong");
  assert.equal(reads, 0);
});

test("an unattended old run or disconnected runner stays red in the row and heading without Fix it", async () => {
  for (const old of [true, false]) {
    const [pr] = pulls(["fix: totals", "open", "failed"]);
    pr.failedAt = Date.now() - (old ? 49 : 1) * 3600_000;
    const { side, cx } = await sidebar({
      prs: [pr],
      shared: old ? {} : { "tc.failures.why": { [pr.run]: { lines: ["The runner disconnected unexpectedly"] } } },
    });
    const [row] = findAll(side.render(cx), (n) => /^work-row-/.test(n.elementId ?? ""));
    assert.match(text(row), old ? /Failed 2 days ago/ : /runner disconnected/);
    assert.doesNotMatch(text(row), /Fix it/);
    const t = Object.assign(theme(), { motion: side.motion });
    for (const el of [row, side.sections.heading(t, "prs", 1, true, null, "-kept")])
      assert.ok(findAll(el, (n) => n.kind === "svg" && style(n, "text_color") === t.wrong).length, text(el));
    assert.equal(side.sections.cells().find((cell) => cell.id === "prs").isWrong, true);
  }
});

test("one that failed keeps its place once somebody is on it, so a press on Fix it doesn't send the row away", async () => {
  const both = (status) => ["nav", "menu"].map((name) => worker(name, { cwd: "/code/nav", status })),
    marks = async (status) =>
      pullRows(
        await sidebar({
          terminals: [hq, ...both(status)],
          workers: [worker("nav")],
          prs: [
            ...pulls(["feat: add a page"]),
            { ...PR("nav", "draft"), title: "test: an empty order", ci: "failed", run: "https://ci/9" },
          ],
        }),
      ).map(([mark]) => mark);
  assert.deepEqual(await marks("done"), ["flask", "star"]);
  assert.deepEqual(await marks("working"), ["flask", "star"]);
});

test("pull requests that come where there's room are all in sight from the first draw", async (t) => {
  atOne(t);
  const one = await sidebar({ terminals: [hq, worker("nav")], prs: drafts(3) }),
    { pipeline } = one.side.sections;
  placeIn(one, 860, 440);
  placeIn(one, 1700, 440);
  pipeline.found = { ...pipeline.found, repos: { [REPO]: { pushes: [], prs: drafts(12), merged: [] } } };
  assert.equal(pullRows(one).length, 12);
});

test("the card on what shipped shows the picture it read, also where another one stands before a before and an after", async () => {
  const { WhatShipped } = await loadMod("tc-side/shipped-card.js"),
    what = new WhatShipped(),
    read = new Set(),
    cx = { timer: { after() {} }, notify() {}, spawn() {} };
  const log = {
    entries: [shippedAt("s1", Date.now(), "feat: menu")],
    asks: [
      wantedAt(1, Date.now(), "Keep the menu open", {
        links: ["/p/over.png", "/p/menu-before.png", "/p/menu-after.png"],
      }),
    ],
  };
  what.pictures = {
    ready: (wants) => wants.forEach(({ picture }) => read.add(picture.file)),
    of: ({ file }) => (read.has(file) ? { path: file, size: { width: 800, height: 450 } } : null),
  };
  what.tick(log, null, cx);
  const card = what.opened(theme(), log, 1);
  assert.equal(card.picture?.file, "/p/menu-before.png");
  assert.equal(what.pairOf(card.sides, theme())?.length, 2);
});

// Tommy, 12/28: "it looks like it has bolder font weights than the activity section".
test("the titles of every list of one-line rows look the same", async () => {
  const { row, side, cx } = await sidebar({
      localStorageMore: { "prs.all": "true" },
      prs: pulls(["fix: a button", "open"]),
      folders: {
        [hq.cwd.split("/").at(-1)]: { files: ["settings.json"], changed: 1, added: 3, removed: 1, loose: true },
      },
      log: [{ id: "a", kind: "shipped", at: Date.now() - 60_000, by: "nav", title: "The menu stays" }],
    }),
    drawn = side.render(cx),
    looks = ["A button", "settings.json changed in hq", "The menu stays"].map((words) => [
      words,
      lookOfWords(drawn, words),
    ]);
  assert.ok(row("section-activity"));
  for (const [words, look] of looks) {
    assert.ok(look, `${words} is drawn`);
    assert.equal(look.weight, "font_normal", words);
    assert.equal(look.size, looks[0][1].size, words);
    assert.equal(look.color ?? theme().foreground, theme().foreground, words);
  }
});

test("the sidebar tells Docs where the work of each session's doc stands, and still knows once the session has closed", async () => {
  const { toldKept } = await loadMod("../shared/tell.js"),
    PLAN = "/docs/abc-12/plan.md",
    pr = {
      number: 41,
      title: "Work on nav",
      branch: "nav",
      review: "draft",
      ci: "passed",
      url: "https://github.com/me/app/pull/41",
      at: Date.now(),
    },
    shared = { "tc.docs.plans": [{ address: "nav", path: PLAN, title: "Nav" }] },
    stage = async (more) => {
      const page = await sidebar({ workers: [worker("nav")], shared, ...more });
      page.side.render(page.cx);
      page.side.sections.work.tellStages(page.cx);
      return toldKept("tc.stages")?.[PLAN];
    },
    looks = (globalThis.tcLinkLooks ??= new Map());
  assert.equal(await stage({ folders: { nav: { added: "+9" } } }), "building");
  assert.equal(await stage({ prs: [pr] }), "testing");
  assert.equal(await stage({ prs: [{ ...pr, review: "open" }] }), "review");
  const kept = { "work.pulls": localStorage.getItem("work.pulls") },
    gone = { workers: [], shared: {}, localStorageMore: kept };
  assert.equal(await stage({ ...gone, merged: [pr] }), "merged");

  // It merged where nobody looks any more, so GitHub is asked about that one.
  looks.delete(pr.url);
  assert.equal(await stage(gone), "review", "what it was, till there's an answer");
  assert.ok(looks.has(pr.url), "asked");
  for (const [stands, is] of [
    ["open", "review"],
    ["merged", "merged"],
    ["closed", undefined],
  ]) {
    looks.set(pr.url, { at: Date.now(), waits: false, says: { kind: "pull", title: pr.title, stands } });
    assert.equal(await stage(gone), is, stands);
  }
  looks.delete(pr.url);

  // Another window's sidebar has kept one since this one began, and neither puts the other's out.
  const one = await sidebar({ workers: [], shared: {} });
  one.side.render(one.cx);
  localStorage.setItem(
    "work.pulls",
    JSON.stringify([["/docs/other/plan.md", { url: `${pr.url}9`, stands: "review" }]]),
  );
  one.side.sections.work.tellStages(one.cx);
  assert.deepEqual(toldKept("tc.stages"), { "/docs/other/plan.md": "review" });
  looks.clear();
});
