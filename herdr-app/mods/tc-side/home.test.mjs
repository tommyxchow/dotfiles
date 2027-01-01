// What the sidebar shares with the Home page (shared/home-data.js), out of the real parts.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import {
  style,
  heldView,
  host,
  loadMod,
  find,
  findAll,
  focus_handle,
  nested,
  saidOf,
  text,
  theme,
  saidNow,
  windowOf,
} from "../../test/fake-host.mjs";
import { main as activityMain } from "../../../bin/activity.mjs";
import { looseIn } from "../../test/loose-ends.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { dear, turning } from "../../test/turning.mjs";
import { until } from "../../test/patience.mjs";

// As Herdr reads one: null when it isn't there.
const readOrNull = (path) => (existsSync(path) ? readFileSync(path, "utf8") : null);

const { HOME_ANSWERS, NEEDS, TO_SEND, WORK, homeData } = await loadMod("../shared/home-data.js");
const { saveKept, tell, tellKept, told } = await loadMod("../shared/tell.js");
const { ACTIVITY_DIR, dayOf } = await loadMod("../shared/activity.js");
const { comesBack, keepDraft, press, pressed, takeBack: undoPress } = await loadMod("../shared/request-notes.js");
const { isAside, isResting, newsIn, sayAtRest, setAside, takeBack, tomorrow } = await loadMod("../shared/at-rest.js");
const { checkSays, isPutAway, putAway, start } = await loadMod("../shared/request-do.js");
const { cheer } = await loadMod("../shared/cheer.js"),
  { labelOf } = await loadMod("../shared/agent-animals.js");
const REPO = "/code/app/.git",
  claude = { name: "Claude Code", key: "claude", agent: true, icon: "claude.svg", tint: "#d97757" };
const hq = {
  address: "hq",
  name: "hq",
  state: "live",
  status: "working",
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
const push = (sha, state, more) => ({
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

// Puts the clock on, till the next test sets up its part.
const clock = Date.now;
let ahead = 0;
const goOn = (ms) => {
  ahead += ms;
  Date.now = () => clock() + ahead;
};
// One part of the sidebar with its timers in hand: `tick` is a second going by.
async function part(name, { files = {}, pushes = [], prs = [], workers = [], ...state } = {}) {
  goOn(-ahead);
  const every = [],
    quarters = [],
    all = [hq, ...workers];
  const found = {
    folders: Object.fromEntries(
      all.map((k) => [
        k.cwd,
        { checkout: k.cwd, repo: REPO, branch: k.name, ahead: 0, made: [[k.name, Date.now() / 1000]] },
      ]),
    ),
    repos: { [REPO]: { pushes, prs } },
  };
  for (const one of Object.values(globalThis[Symbol.for("tc.typing")] ?? {})) one.box = one.left = null; // What the test before was typing.
  globalThis.tcTold.by.clear();
  for (const [key, value] of Object.entries(state.told ?? {})) globalThis.tcTold.by.set(key, value);
  globalThis.tcPressesSaved?.clear();
  globalThis.tcUndoRests?.clear();
  host.reset({
    focused: { tab: "t9" },
    panes: [{ pane: "p9", tab: "t9", mod: "tc-docs" }],
    shared: { "tc.docs.shows": { t9: "home" } },
    props: { part: name },
    sidebarWidth: 362,
    terminals: all,
    localStorage: { pipeline: JSON.stringify(found) },
    agents: [
      {
        address: "hq",
        status: "working",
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
    readTextFile: async (path) => Object.entries(files).find(([end]) => path.endsWith(end))?.[1] ?? null,
    ...state,
  });
  const cx = {
    new: (View, props) => nested(View, props, cx),
    focus_handle,
    timer: {
      every: (ms, fn) => {
        if (ms === 250) quarters.push(fn);
        return every.push(fn);
      },
      after() {},
    },
    notify() {},
    stop_propagation() {},
    // The short ones only let the window draw between two steps. The rest it wakes from by itself, long after.
    sleep: (ms) =>
      new Promise((done) => (state.quick ? setTimeout(done, ms / state.quick) : ms > 100 || setImmediate(done))),
    spawn: (fn) => fn(cx),
  };
  const { default: SheetSide } = await loadMod("tc-side/main.js"),
    side = new SheetSide();
  side.init(null, cx);
  let now = Date.now();
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const tick = (ms = 1500) => {
    const realNow = Date.now;
    now = Math.max(now, realNow()) + ms;
    Date.now = () => now;
    try {
      return Promise.all(every.map((fn) => fn(cx)));
    } finally {
      Date.now = realNow;
    }
  };
  await settle();
  await settle();
  return { side, cx, tick, quarter: () => quarters.forEach((fn) => fn(cx)) };
}

test("Home gets every agent but HQ with the state its own row shows, worst first, and the work no agent has", async () => {
  const { side, cx, tick } = await part("agents", {
    workers: [worker("nav"), worker("menu", { status: "working" }), worker("docs", { status: "blocked" })],
    pushes: [
      push("nav", "failed"),
      push("gone", "failed", { branch: "gone" }),
      push("going", "running", { branch: "going" }),
    ],
  });
  tick();
  const { agents, loose } = homeData(WORK);
  assert.deepEqual(
    agents.map(({ address, state }) => [address, state]),
    [
      ["docs", "blocked"],
      ["nav", "wrong"],
      ["menu", "working"],
    ],
  );
  assert.equal(agents[1].wrong, true);
  assert.deepEqual([agents[1].steps.at(-1).at, agents[1].steps.at(-1).ci.says], ["done", "CI failed"]);
  assert.deepEqual(agents[1].app, { icon: "claude.svg", tint: true });
  assert.deepEqual(
    loose.map(({ state, says, url }) => [state, says, url]),
    [["wrong", "CI failed", "https://ci/gone"]],
    "and not one that only runs",
  );
  for (const { address } of agents)
    assert.ok(find(side.render(cx), `agent-${address}`), `${address} has a row in the sidebar too`);
});

test("a pull request that waits says so on Home with a session on it and without", async () => {
  const pr = (branch, review, ci, number) => ({
    number,
    title: "feat: the menu",
    url: `https://x/pull/${number}`,
    branch,
    review,
    ci,
    at: Date.now(),
  });
  for (const [review, ci, state] of [
    ["open", "passed", "waiting"],
    ["approved", "passed", "waiting"],
    ["rereview", "passed", "waiting"],
    ["open", "running", "waiting"],
    ["changes", "passed", "wrong"],
    ["open", "failed", "wrong"],
  ]) {
    const { tick } = await part("agents", {
      workers: [worker("nav")],
      prs: [pr("nav", review, ci, 7), pr("gone", review, ci, 8)],
    });
    tick();
    const { agents, loose } = homeData(WORK);
    assert.deepEqual(
      [agents.map((a) => a.state), loose.map((one) => one.state)],
      [[state], [state]],
      `${review} ${ci}`,
    );
  }
});

test("Home gets both pushes at every sidebar size and scroll position", async () => {
  const { side, cx, tick } = await part("agents", {
    workers: [worker("nav")],
    pushes: ["gone", "lost"].map((branch) => push(branch, "failed", { branch })),
  });
  const check = () => {
    side.render(cx);
    tick();
    assert.equal(homeData(WORK).loose.length, 2);
  };
  side.render(cx);
  side.agentsHeight = 100;
  side.listHeight = 600;
  check();
  side.scroll.offset = () => ({ x: 0, y: 90 });
  check();
  side.listHeight = 150;
  check();
  side.sections.heights.set("rows pushes", 900);
  side.listHeight = 300;
  check();
  side.sections.heights.delete("rows pushes");
  side.listHeight = 600;
  localStorage.setItem("pushes.folded", "true");
  check();
  localStorage.setItem("pushes.folded", "false");
  check();
  host.state.sidebarWidth = 48;
  side.width = 48;
  check();
  host.state.sidebarWidth = 362;
  side.width = 362;
  side.agentsHeight = 100;
  side.listHeight = 600;
  check();
});

test("a finished turn is only shipped once its work is pushed", async () => {
  const { side, cx, tick } = await part("agents", {
    workers: ["nav", "menu"].map((name) => worker(name, { parent: null, status: "done" })),
    pushes: [push("menu", "passed")],
    agents: ["nav", "menu"].map((name, i) => ({
      address: name,
      status: "done",
      pane: name,
      tab: "t1",
      space: "s1",
      space_name: "app",
      tab_name: "1",
      title: "",
      program: claude,
      seq: i,
      pinned: false,
      focused: false,
    })),
  });
  side.render(cx);
  tick();
  assert.deepEqual(
    homeData(WORK)
      .agents.map(({ address, state }) => [address, state])
      .sort(),
    [
      ["menu", "shipped"],
      ["nav", "done"],
    ],
  );
});

test("what the questions come to is worked out twice a second for all that's told of them, and by what's there then", async () => {
  const board = (more = "") => `## Needs you\n- 10. nav: menu look (a, pick: sections / b: list).\n${more}`,
    files = { "board.md": board() };
  const { side, tick } = await part("inbox", { workers: [worker("nav")], files }),
    { inbox } = side,
    { answering } = inbox,
    groups = answering.groups.bind(answering);
  let from = [];
  answering.groups = (...given) => {
    from.push(new Error().stack);
    return groups(...given);
  };
  // Those for what's told, and not for the Inbox's own steps.
  const times = () => from.filter((stack) => /for(You|Leave|Home|Docs) /.test(stack)).length;
  tick();
  assert.equal(times(), 2);
  assert.equal(homeData(NEEDS).open, 1);
  inbox.questions = [...inbox.questions, { ...inbox.questions[0], id: "11", title: "tab look" }];
  tick();
  assert.equal(homeData(NEEDS).open, 2);
});

test("Home gets what Inbox lists: the stopped agent, HQ's question with its doc, and a doc that asks", async () => {
  const at = Date.now(),
    board = "## Needs you\n- 10. nav: menu look (a, pick: sections / b: list). In ~/docs/nav/plan.md.\n";
  const { tick } = await part("inbox", {
    workers: [worker("docs", { status: "blocked" })],
    files: { "board.md": board, "nav/plan.md": "# Nav plan" },
    shared: {
      "tc.docs.shows": { t9: "home" },
      "tc.docs.needs": [
        { path: "/fake/home/docs/nav/plan.md", title: "Nav plan", ask: "pick a menu", at },
        { path: "/fake/home/docs/cards/plan.md", title: "Cards", ask: "pick `a` width", at },
      ],
    },
  });
  tick();
  const { open, items, quiet } = homeData(NEEDS);
  assert.deepEqual(
    items.map(({ kind, title, path = null, question = null }) => [kind, title, path, question]),
    [
      ["agent", "Docs needs you", null, null],
      ["question", "Menu look", "/fake/home/docs/nav/plan.md", "10"],
      ["doc", "pick a width", "/fake/home/docs/cards/plan.md", null],
    ],
  );
  assert.deepEqual([open, quiet, items[1].doc, items[1].letter, items[1].pick], [3, null, "Nav plan", "a", "sections"]);
  assert.deepEqual(
    [items[0].app?.icon, items[0].runs],
    [claude.icon, true],
    "with its harness, for the icon beside its name",
  );
});

test("what's live already or set aside needs nobody: not in the count or on Home, and both can still be answered", async () => {
  const at = Date.now(),
    line = (n, name, mark = "") => `- **${n}.** ${name}${mark}: ${name} look? a (pick) one, as built / b two, wider.\n`,
    board = `## Needs you\n${line(1, "nav")}${line(2, "cards", " (live now)")}${line(3, "tabs")}`;
  const { side, tick, cx } = await part("inbox", { files: { "board.md": board }, workers: [worker("tabs")] });
  tick();
  const needs = () => homeData(NEEDS),
    drawn = () => side.inbox.part(theme(), false, 362, cx),
    rows = () =>
      findAll(drawn(), ({ elementId = "" }) => /^(?:question-\d+|section-decided|set-aside)$/.test(elementId)).map(
        ({ elementId }) => elementId,
      );
  assert.deepEqual([needs().open, needs().items.map(({ number }) => number)], [2, ["1", "3"]]);
  const went = () => needs().went.filter((id) => id.startsWith("question"));
  assert.deepEqual(went(), [], "one that's live wasn't dealt with");
  assert.deepEqual(rows(), ["question-1", "question-3", "section-decided"]);
  find(drawn(), "section-decided").handlers.on_click({}, cx);
  assert.deepEqual(rows(), ["question-1", "question-3", "section-decided", "question-2"]);

  const { id } = needs().items[1];
  setAside(id, "tabs", at);
  tick();
  assert.deepEqual([needs().open, went()], [1, []]);
  assert.deepEqual(rows(), ["question-1", "set-aside", "section-decided", "question-2"]);
  find(drawn(), "set-aside").handlers.on_click({}, cx);
  assert.deepEqual(rows(), ["question-1", "set-aside", "question-3", "section-decided", "question-2"]);
  const { group, ask } = side.inbox
    .answers()
    .groups.flatMap((group) => group.asks.map((ask) => ({ group, ask })))
    .find(({ ask }) => ask.id === "2");
  side.inbox.answering.pick(group, ask, "b");
  assert.deepEqual(
    side.inbox.answering.waiting(group).map(({ id }) => id),
    ["2"],
  );
});

test("a sidebar that starts keeps the last run's marks and projects until the log is read, and not for good", async () => {
  const { MARKS } = await loadMod("../shared/work-states.js"),
    { PROJECTS } = await loadMod("../shared/projects.js"),
    was = { [MARKS]: { nav: "shipped" }, [PROJECTS]: { of: "the last run" } },
    { side, tick } = await part("agents", { workers: [worker("nav", { status: "idle" })], shared: { ...was } });
  side.sections.log.ready = false;
  tick();
  assert.deepEqual([host.state.shared[MARKS], host.state.shared[PROJECTS]], [was[MARKS], was[PROJECTS]]);
  tick(6000);
  assert.notDeepEqual(saidOf(PROJECTS), was[PROJECTS], "a log nobody can read doesn't hold them");
});

test("one set aside is back tomorrow, once its session has something new, or when it's asked in other words", () => {
  const noon = new Date(2026, 11, 24, 12).getTime(),
    late = new Date(2026, 11, 25, 1).getTime(),
    hour = 3_600_000;
  host.reset({});
  setAside("hq-own", "hq", noon);
  assert.equal(
    isAside("hq-own", newsIn([{ kind: "shipped", by: "hq", at: noon + 1 }]), noon + 2),
    true,
    "HQ says something new all day",
  );
  setAside("q", "Nav", noon);
  const is = (now, news) => isAside("q", news, now);
  assert.deepEqual([is(noon + 12 * hour), is(noon + 18 * hour)], [true, false]);
  const by = (kind, at) => newsIn([{ kind, by: "nav", at }]);
  assert.equal(is(noon + hour, by("shipped", noon + 1)), false);
  assert.equal(is(noon + hour, by("shipped", noon - 1)), true);
  assert.equal(is(noon + hour, by("decided", noon + 1)), true, "your own answer isn't its news");
  assert.equal(isAside("q in other words", undefined, noon), false);
  assert.equal(tomorrow(late), new Date(2026, 11, 25, 5).getTime(), "after midnight it's the morning you wake up to");
  takeBack("q");
  assert.equal(is(noon), false);
});

test("with nothing open Home gets Inbox's own words, which don't call an HQ it can't read clear", async () => {
  const clear = await part("inbox", { files: { "board.md": "## Needs you\n\n## Workers\n" } });
  clear.tick();
  const { at: _at, went: _went, heard: _heard, held: _held, ...says } = homeData(NEEDS);
  assert.deepEqual(says, {
    open: 0,
    requests: [],
    atWork: ["hq"],
    alone: [],
    carded: [],
    older: 0,
    quiet: { kind: "clear", says: "Nothing needs you" },
    items: [],
  });
  const none = await part("inbox");
  none.tick();
  assert.equal(homeData(NEEDS).quiet.kind, "unknown");
  assert.ok(!homeData(NEEDS).quiet.isClosed, "its board can't be read, which isn't that it closed");
  const board = "## Needs you\n\n- 9. ui: Save the rule? (a, pick: yes / b: no)\n",
    closed = await part("inbox", { files: { "board.md": board }, terminals: [] });
  closed.tick();
  assert.deepEqual(homeData(NEEDS).quiet, { kind: "unknown", says: "HQ closed with 1 question open", isClosed: true });
});

test("a request that needs you counts on Home and in the Inbox alike, once, till you've answered what it's about", async () => {
  const at = Date.now() - 60_000,
    ask = (number, title, more) => ({
      id: `ask-${number}`,
      at: new Date(at).toISOString(),
      asked: new Date(at).toISOString(),
      ask: "needs-you",
      title,
      ...more,
    }),
    log = (...lines) => lines.map((line) => `${JSON.stringify(line)}\n`).join(""),
    looked = async (board, lines) => {
      const home = tempFolder("side-asks-"),
        dir = `${home}/${ACTIVITY_DIR}`;
      mkdirSync(dir, { recursive: true });
      writeFileSync(`${dir}/${dayOf(at)}.jsonl`, lines);
      mkdirSync(`${home}/docs/nav`, { recursive: true });
      writeFileSync(`${home}/docs/nav/plan.md`, "# The nav\n");
      const { side, tick, cx } = await part("inbox", {
        home,
        readTextFile: async (path) => (path.endsWith("board.md") ? board : readOrNull(path)),
      });
      await until(() => side.inbox.heard && side.inbox.asks.length);
      tick();
      const { requests, carded, quiet } = homeData(NEEDS);
      return { requests: requests.length, carded, quiet: quiet?.says ?? null, side, cx };
    },
    clear = "## Needs you\n\n## Workers\n",
    paste = ask(1, "Save my taste", { more: "Paste it", copy: "Words" });
  const { side, cx, ...alone } = await looked(clear, log(paste, ask(2, "Pick one", { more: "Question 41 is open" })));
  assert.deepEqual(alone, { requests: 2, carded: [], quiet: null });
  const rows = (side) => [1, 2].filter((n) => find(side.render(cx), `request-${n}-row`));
  assert.deepEqual(rows(side), [1, 2], "each has a row of its own");
  assert.match(text(find(side.render(cx), "section-answer")), /^Inbox2/, "its heading says the number Home does");
  const {
    side: both,
    cx: _cx,
    ...carded
  } = await looked(
    "## Needs you\n\n- 41. nav: push it? (a, pick: yes / b: no)\n",
    log(paste, ask(2, "Pick one", { more: "Question 41 is open" })),
  );
  assert.equal(carded.requests, 1, "its card already counts");
  assert.deepEqual(carded.carded, [2], "and says which one that is, so Home's list leaves it out");
  assert.match(text(find(both.render(cx), "section-answer")), /^Inbox2/, "and one beside an open question counts too");
  assert.deepEqual(rows(both), [1], "with the other only on its question's row");
  for (const by of ["nav", "hq"]) {
    const { requests } = await looked(
      "## Needs you\n\n- 41. nav: push it? (a, pick: yes / b: no). In ~/docs/nav/plan.md.\n",
      log(ask(2, "Push the nav", { by, questions: ["41"] })),
    );
    assert.equal(requests, 0, `one that names a doc too, for ${by}`);
  }
  const {
    side: _other,
    cx: _its,
    ...heard
  } = await looked(
    clear,
    log(ask(2, "Pick one", { more: "Question 41 is open", questions: ["41"] }), {
      id: "a",
      at: new Date().toISOString(),
      kind: "decided",
      title: "41a: yes",
      answers: [{ id: "41", title: "push it?", pick: "a" }],
    }),
  );
  assert.deepEqual(heard, { requests: 0, carded: [], quiet: "Nothing needs you" });
});

// The Inbox with these requests, each on top of one that waits since a minute ago, and what its rows did.
async function requested(
  asks,
  { workers = [], board = "## Needs you\n\n## Workers\n", saves = () => 0, name = "inbox", ...state } = {},
) {
  const at = Date.now() - 60_000,
    asked = new Date(at).toISOString(),
    home = tempFolder("side-asks-"),
    dir = `${home}/${ACTIVITY_DIR}`,
    calls = [],
    copied = [],
    opened = [],
    lines = asks.map((more, i) => ({
      id: `ask-${i + 1}`,
      at: asked,
      asked,
      ...(more.kind ? null : { ask: "needs-you", title: `Ask ${i + 1}` }),
      ...more,
    }));
  // What another test remembered.
  for (const fact of ["tc.side.picks", "tc.asks.started", "tc.asks.did"]) globalThis.tcKept?.facts.delete(fact);
  globalThis.tcAgain?.clear();
  state.shared = { ...state.shared };
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${dayOf(at)}.jsonl`, lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
  // What `activity ask` writes for a press.
  const writes = ([, , number, ...args]) => {
    const [as] = args,
      did = args.includes("--did"),
      [note, press] = ["--note=", "--press="].map((name) =>
        args.find((one) => one.startsWith(name))?.slice(name.length),
      ),
      file = `${dir}/${dayOf(at)}.jsonl`,
      line = {
        id: `ask-${number}`,
        at: new Date(Date.now()).toISOString(),
        asked,
        own: true,
        ask: as,
        press,
        ...(did && { did }),
        ...(note !== undefined && { note: { as: did ? "did" : as, words: note } }),
      };
    if (!readFileSync(file, "utf8").includes(press)) appendFileSync(file, `${JSON.stringify(line)}\n`);
  };
  const its = await part(name, {
    home,
    workers,
    exec: async (command, args) => {
      if (command === "hc" && state.hc) return state.hc(args);
      if (args[1] === "box") return { code: 0, stdout: "empty" };
      if (args[1] === "arrived") return { code: 0, stdout: state.arrived() };
      if (command !== "node" || args[1] !== "ask") return new Promise(() => {});
      calls.push(
        args
          .slice(2)
          .filter((one) => !/^--(?:press|seen)=/.test(one))
          .join(" "),
      );
      return { code: await saves(args), stdout: "", stderr: "disk is full" };
    },
    readTextFile: async (path) => (path.endsWith("board.md") ? board : readOrNull(path)),
    ...state,
  });
  const { side, cx, tick } = its,
    inbox = side.inbox ?? side.inside[0].inbox,
    after = [];
  cx.timer.after = (ms, fn) => after.push([ms, fn]);
  cx.write_to_clipboard = (words) => copied.push(words);
  cx.open_url = (url) => opened.push(url);
  await until(() => inbox.heard && (inbox.every.length || inbox.today?.length || !asks.length));
  // Finish the opening folder checks before a press changes the log they read.
  await tick();
  const at_ = (id) => find(side.render(cx), id);
  const says = (n) => text(at_(`request-${n}`))?.replaceAll("\u00a0", " "),
    later = () => after.splice(0).forEach(([, fn]) => fn(cx)); // What was to happen after a while does.
  return {
    ...its,
    inbox,
    home,
    calls,
    writes,
    copied,
    opened,
    at: at_,
    says,
    // The same once its row has a view of its own, which draws a moment after the list.
    fresh: (n) => (says(n), later(), says(n)),
    click: (id) => at_(id).handlers.on_click({}, cx),
    later,
    settle: () => new Promise((done) => setTimeout(done, 5)),
    // The time of its Undo goes by, and what was pressed is saved.
    over: async () => {
      goOn(9000);
      later();
      later();
      inbox.settled.save(cx); // As the Inbox does every few seconds.
      await new Promise((done) => setTimeout(done, 5));
      // "Not now" reads the log first, which a slow computer takes longer for.
      const reads = () => host.state.shared["tc.asks.words"]?.pressed.some((one) => one.as === "later" && one.saving);
      for (let i = 0; i < 200 && reads(); i++) await new Promise((done) => setTimeout(done, 5));
    },
  };
}

test("a request's row does what Home's does: copies its words, opens its page, goes to its session, or to HQ", async () => {
  const { at, says, click, copied, opened, later } = await requested(
    [
      { by: "hq", more: "Paste it in Settings. Then save.", copy: "Plain words." },
      { by: "hq", more: "Read it", links: ["https://a.test/b"] },
      { by: "nav", more: "Sign in there" },
      { by: "gone", more: "Its session has closed, and nobody else knows what this was about" },
      { by: "hq", more: "Both", copy: "More words.", links: ["https://a.test/c"] },
    ],
    { workers: [worker("nav")] },
  );
  click("request-1-end");
  assert.deepEqual(copied, ["Plain words."]);
  assert.match(text(at("request-1-start")), /^Copied$/, "and its row is open for what comes next");
  click("request-2-end");
  assert.deepEqual(opened, ["https://a.test/b"]);
  click("request-3-end");
  assert.equal(windowOf(host.ran.at(-1)), "nav");
  click("request-4-end");
  assert.deepEqual(
    host.ran.at(-1),
    ["pane.focus", { pane: "p1" }],
    "with its session gone, only HQ knows what it's about",
  );
  click("request-4-row");
  assert.ok(at("request-4-did"));
  assert.deepEqual(looseIn(at("request-4-inside")), []);
  click("request-5-row");
  at("request-4-did");
  later();
  assert.equal(at("request-4-did"), null, "one is open at a time");
  assert.match(text(at("request-5-start")), /Copy and open a\.test/);
  assert.match(says(1), /^Ask 1/);
});

test("every row of the Inbox has the same room at its ends, with a button in it or without, and nothing more over the first doc", async () => {
  const { side, cx, inbox } = await requested(
    [{ by: "nav", title: "Let the shop send mail", more: "Paste the record", copy: "a", links: ["https://a.test"] }],
    {
      workers: [worker("nav")],
      board:
        "## Needs you\n- 54. note (to do): paste tonight's note.\n- 56. banner: which words go on it?\n\n## Workers\n",
      files: {},
      shared: {
        "tc.docs.needs": [{ path: "/docs/nav/plan.md", title: "Nav plan", ask: "pick a menu", at: Date.now() }],
      },
    },
  );
  const root = side.render(cx),
    said = text(root),
    rows = findAll(
      root,
      (n) => /^(request-1-row|question-row-|needs-\/docs)/.test(n.elementId ?? "") && style(n, "px"),
    );
  assert.match(said, /Copy and open/);
  assert.match(said, /Done/);
  assert.equal(rows.length, 4);
  for (const row of rows)
    assert.deepEqual(
      [style(row, "pt") ?? style(row, "py"), style(row, "pb") ?? style(row, "py")],
      [6, 6],
      row.elementId,
    );
  assert.deepEqual(
    new Set(inbox.laid.slice(0, -1).map(({ margin = 0 }) => margin)),
    new Set([0]),
    "nor anything between two of them",
  );
});

test("a title in the Inbox breaks between words at every width, with dots only at its last line's end", async () => {
  const { inbox } = await requested([]),
    { textPx } = await loadMod("../shared/lines.js"),
    { NAME_WIDER } = await loadMod("../shared/names.js"),
    title = "Renew the card the shop's hosting is paid with, before it runs out on Friday and the page goes dark",
    words = new Set(title.split(/,? /));
  for (let room = 170; room < 420; room += 3) {
    const { first, last } = inbox.linesOf(title, room, 21);
    for (const line of [first, last]) {
      assert.ok(textPx(line, 13) * NAME_WIDER <= room / 0.97, `${room}: ${line}`);
      for (const word of line
        .replace(/[,…]+$/, "")
        .trim()
        .split(/,? /))
        assert.ok(words.has(word), `${room}: ${word}`);
    }
    assert.doesNotMatch(first, /…/);
  }
});

test("a request settled in the Inbox stops counting at once, says it can still be taken back, and is saved once it can't", async () => {
  const { side, at, says, fresh, click, calls, over, settle } = await requested([
    { more: "Do it" },
    { more: "Do that" },
  ]);
  const counts = () => homeData(NEEDS).requests.length;
  assert.equal(counts(), 2);
  click("request-1-row");
  click("request-1-did");
  assert.match(says(1), /You did it, sending in a moment.*Undo/);
  side.inbox.turned();
  assert.equal(side.inbox.forHome().requests.length, 1);
  click("request-1-undo");
  assert.equal(side.inbox.forHome().requests.length, 2);
  assert.doesNotMatch(says(1), /Undo/);
  await over();
  assert.deepEqual(calls, [], "nothing was saved, so there's nothing to take back");
  click("request-2-row");
  await settle(); // Its row has a view of its own by now.
  click("request-2-dropped");
  await settle();
  assert.match(fresh(2), /Not needed, saving in a moment.*Undo/);
  await over();
  assert.deepEqual(calls, ["2 dropped --own"]);
  assert.doesNotMatch(fresh(2), /Undo/, "it goes by itself");
  assert.equal(side.inbox.forHome().requests.length, 1);
});

const inOrder = (side, cx, of = [1, 2, 3]) => {
  const words = text(side.render(cx));
  return of
    .filter((n) => words.includes(`Ask ${n}`))
    .sort((a, b) => words.indexOf(`Ask ${a}`) - words.indexOf(`Ask ${b}`));
};

test("its circle says you did it, the words Copy takes are in sight once it's open, and what to do comes before who asked", async () => {
  const { at, click, calls, over, says } = await requested([
    { more: "Paste the record", copy: "TXT mail\nv=spf1", by: "gone-one", links: ["https://a.test/dns"] },
    { more: "", by: "gone-one" },
  ]);
  assert.match(says(1), /Paste the record/);
  assert.doesNotMatch(says(1), /gone-one|v=spf1/);
  assert.match(says(2), /Gone one/);
  click("request-1-row");
  assert.match(text(at("request-1-pasted")), /TXT mail.*v=spf1/s);
  assert.ok(at("request-1-pasted-1").tipLayer, "a line cut at the row's end shows all of it under the pointer");
  assert.match(says(1), /Gone one/);
  click("request-1-tick");
  assert.match(says(1), /You did it/);
  assert.equal(at("request-1-tick"), null);
  await over();
  assert.deepEqual(calls, ["1 working --did --own"]);
});

test("one that's settled keeps its place, and the second click of a double one on its Undo does nothing", async () => {
  const { side, cx, at, click, opened, says, settle } = await requested(
    [1, 2, 3].map((n) => ({ more: "Read it", links: [`https://a.test/${n}`] })),
  );
  click("request-1-row");
  click("request-1-did");
  assert.deepEqual(inOrder(side, cx), [1, 2, 3]);
  click("request-1-undo");
  assert.doesNotMatch(says(1), /Undo/);
  at("request-1-end").handlers.on_click({ click_count: 2 }, cx);
  assert.deepEqual(opened, []);
  click("request-1-end");
  assert.deepEqual(opened, ["https://a.test/1"]);
  await settle();
});

test("a quick press on what came in the place of the one just pressed counts, unless it's the rest of a double click", async () => {
  for (const [ms, opens] of [
    [350, []],
    [850, ["https://a.test/1"]],
  ]) {
    const { cx, at, click, opened, settle } = await requested([{ more: "Read it", links: ["https://a.test/1"] }]),
      real = Date.now,
      from = real();
    Date.now = () => from;
    click("request-1-row");
    click("request-1-did");
    at("request-1-undo").handlers.on_click({ click_count: 1 }, cx);
    at("request-1-end");
    Date.now = () => from + ms + 50;
    at("request-1-end").handlers.on_click({ click_count: 2 }, cx);
    Date.now = real;
    assert.deepEqual(opened, opens);
    await settle();
  }
});

test("the first expansion leaves room above Agents for the requests already counted on the rail", async (t) => {
  const asks = Array.from({ length: 7 }, (_, i) => ({ by: "hq", more: `Check order ${i}` }));
  const { side, cx, inbox, later } = await requested(asks, { name: "lists", sidebarWidth: 48 });
  side.split.total = 1800;
  side.render(cx);
  side.inside[0].render(cx);
  assert.equal(inbox.answers().requests.length, asks.length);
  side.split.inbox = inbox.need();
  host.state.sidebarWidth = 480;
  const first = find(side.render(cx), "inbox-opening");
  assert.ok(style(first, "h") >= asks.length * 52, "each request takes two lines");
  later();
  t.mock.getter(side.inside[0].motion, "spent", () => 40);
  assert.equal(find(side.render(cx), "inbox-opening"), null);
  const shown = side.inside[0].render(cx);
  for (const [i, ask] of asks.entries()) assert.ok(text(find(shown, `request-${i + 1}`)).includes(ask.more));
});

test("the folded sidebar's card stays for the Undo of the last thing you settled in it", async () => {
  const { side, cx, at, click, settle } = await requested([{ more: "Do it" }], { sidebarWidth: 48 });
  side.render(cx);
  side.inbox.card.open = true;
  click("request-1-row");
  click("request-1-did");
  side.inbox.split.still.here.clear();
  side.render(cx);
  assert.equal(side.inbox.card.open, true);
  assert.ok(at("request-1-undo"));
  await settle();
});

test("typing a note in the folded sidebar's card that's only pointed at keeps it open", async () => {
  const { side, cx, at, click } = await requested([{ more: "Do it" }], { sidebarWidth: 48 }),
    { inbox } = side;
  side.render(cx);
  at("row-answer-peek").handlers.on_hover(true, cx);
  inbox.peeks.warm = inbox.peeks.up = true;
  side.render(cx);
  click("request-1-row");
  side.render(cx);
  assert.deepEqual([inbox.card.peek, inbox.peeks.keeps()], [true, false]);
  inbox.notes.own.input.listeners.focus({}, cx);
  assert.equal(inbox.peeks.keeps(), "keys");
});

test("a save a reload cut off holds up the next only for a while, and then each goes, the one nobody tried first", async () => {
  const { side, cx, click, calls, over, settle } = await requested(
    [1, 2].map((n) => ({ more: `Do ${n}` })),
    { saves: () => (calls.length === 1 ? new Promise(() => {}) : 0) },
  );
  click("request-1-row");
  click("request-1-did");
  await over();
  click("request-2-row");
  await settle();
  click("request-2-did");
  await settle();
  await over();
  assert.deepEqual(calls, ["1 working --did --own"], "the one before can still be on its way");
  goOn(60_000);
  side.inbox.settled.save(cx); // As the Inbox does every few seconds.
  await settle();
  assert.deepEqual(calls.slice(1), ["2 working --did --own", "1 working --did --own"]);
  assert.deepEqual(pressed(), []);
});

test("one that had no row here, like one about a question you set aside, gets none as it's settled on Home", async () => {
  const { side, at, tick } = await requested([{ more: "Question 41 is open", questions: ["41"] }], {
    board: "## Needs you\n\n- 41. nav: push it? (a, pick: yes / b: no)\n",
  });
  const [ask] = side.inbox.asks;
  setAside([side.inbox.forHome().items[0].id], null);
  tick();
  assert.equal(side.inbox.answers().aside.size, 1);
  assert.equal(at("request-1"), null);
  press(ask, "done");
  assert.equal(at("request-1"), null);
});

test("a question that comes after the request about it doesn't ring again, and a request after its question does", async () => {
  const board = "## Needs you\n\n- 41. nav: push it? (a, pick: yes / b: no)\n",
    { side } = await requested([{ title: "Push the nav", more: "Question 41 is open", questions: ["41"], by: "nav" }], {
      board,
    });
  const answers = side.inbox.answers(),
    [question] = side.inbox.comes(answers),
    request = side.inbox.comes(answers).find((one) => one.request);
  assert.ok(question.ask && request.isQuiet);
  const { News } = await loadMod("tc-side/rings.js"),
    fresh = (...looks) => {
      const news = new News();
      return looks.map((items) => news.look(items, side.inbox.isSameAsk).map(({ key }) => key)).at(-1);
    };
  assert.deepEqual(fresh([question], [question, request]), [request.key]);
  const alone = { ...request, isQuiet: false },
    another = { ...question, key: "another" };
  assert.deepEqual(fresh([alone], [question, request]), []);
  assert.deepEqual(fresh([alone], [], [another]), ["another"], "the request is long settled");
});

test("one settled on Home while its row is open here says so, and one that couldn't be saved is back", async () => {
  const { side, at, fresh, click, later } = await requested([{ more: "Do it" }]);
  click("request-1-row");
  assert.ok(at("request-1-did"));
  later();
  const { id } = press(side.inbox.asks[0], "dropped");
  assert.match(fresh(1), /Not needed.*Undo/);
  assert.equal(at("request-1-did"), null);
  assert.equal(side.inbox.forHome().requests.length, 0);
  comesBack(id);
  assert.doesNotMatch(fresh(1), /Not needed.*Undo/);
  assert.equal(side.inbox.forHome().requests.length, 1);
});

test("a double click on a request's button answers once, since what closes takes no press", async () => {
  const { side, at, click } = await requested([{ more: "Do it" }]);
  click("request-1-row");
  const { settled } = side.inbox,
    settle = settled.settle.bind(settled),
    went = [];
  settled.settle = (ask, as, ...rest) => (went.push(as), settle(ask, as, ...rest));
  click("request-1-did");
  assert.ok(at("request-1-did"), "it's still there as it fades");
  click("request-1-did");
  click("request-1-dropped");
  assert.deepEqual(went, ["did"]);
});

// The press that started one was long enough ago for its button to have turned.
const wentOut = () => {
  const kept = globalThis.tcKept.facts.get("tc.asks.started");
  for (const one of Object.values(kept)) one.at -= 5000;
};

test("one press copies the words and opens the page, the steps stay, and then its button says I've done it", async () => {
  const { side, at, says, fresh, click, copied, opened, calls, settle, later, over } = await requested(
    [
      {
        by: "nav",
        more: "Add the five sites",
        copy: "a.test, b.test",
        links: ["https://claude.ai/settings"],
        steps: ["Open Environments, then Default", "Paste them under Allowed domains", "Press Save"],
      },
    ],
    { workers: [worker("nav")] },
  );
  assert.match(says(1), /Copy and open$/);
  click("request-1-end");
  assert.deepEqual([copied, opened], [["a.test, b.test"], ["https://claude.ai/settings"]]);
  assert.match(text(at("request-1-steps")), /1\..*Default.*2\..*domains.*3\..*Save/);
  assert.equal(at("request-1-did-now"), null);
  wentOut();
  later();
  assert.equal(at("request-1-start"), null, "each of the two is there by itself now");
  click("request-1-copy");
  click("request-1-link-0");
  assert.deepEqual([copied.length, opened.length], [2, 2]);
  click("request-1-row");
  await settle();
  fresh(1);
  assert.match(text(at("request-1-end")), /^I've done it$/, "closed too");
  click("request-1-end");
  await settle();
  assert.equal(side.inbox.settled.it.get(1).press.as, "did");
  await over();
  assert.equal(side.inbox.forHome().requests.length, 0);
  assert.deepEqual(calls, ["1 working --did --own"]);
});

test("only a page on https opens, and another address is copied", async () => {
  const { at, click, copied, opened } = await requested([{ by: "nav", more: "Look", links: ["http://a.test"] }]);
  click("request-1-row");
  assert.equal(at("request-1-start"), null);
  assert.match(text(at("request-1-link-0")), /Copy its address/);
  click("request-1-row");
  assert.match(text(at("request-1-end")), /^Copy$/);
  click("request-1-end");
  assert.deepEqual([copied, opened], [["http://a.test"], []]);
});

test("Not now puts it under what you set aside, where it doesn't count, and it can be brought back", async () => {
  const { side, at, says, fresh, click, calls, settle, over } = await requested([{ more: "Do it", copy: "x" }]);
  click("request-1-row");
  click("request-1-later");
  assert.equal(side.inbox.forHome().requests.length, 0);
  assert.match(says(1), /Back tomorrow.*Undo/);
  click("request-1-undo");
  assert.equal(side.inbox.forHome().requests.length, 1);
  click("request-1-row");
  click("request-1-later");
  await over();
  says(1);
  assert.equal(side.inbox.forHome().requests.length, 0);
  assert.match(text(at("set-aside")), /Set aside1/);
  host.state.sidebarWidth = 48;
  click("answer-clear");
  assert.ok(at("set-aside"), "the folded Inbox still opens what you set aside");
  host.state.sidebarWidth = 480;
  click("set-aside");
  assert.match(fresh(1), /Bring back/);
  click("request-1-back");
  await settle();
  assert.equal(side.inbox.forHome().requests.length, 1);
  assert.deepEqual(calls, [], "it's only remembered here");
});

test("who asked is told once that you did your part, HQ when that one has ended, and with nobody there it waits", async () => {
  const sent = [],
    did = { ask: "working", by: "nav", more: "You did your part", did: true, copy: "x", steps: ["Paste it"] },
    open = (workers) =>
      requested([{ ...did, title: "Allow the sites" }], {
        workers,
        hc: async (args) => {
          sent.push(args);
          return { code: 0, stdout: "", stderr: "" };
        },
      });
  const look = ({ side, cx }) => side.inbox.lookAtPicks(cx),
    there = await open([worker("nav")]);
  look(there);
  await until(() => sent.length);
  assert.equal(sent[0][1], "nav");
  assert.match(sent[0][2], /my part of request 1, "Allow the sites".*activity ask 1 live.*no yes to anything else/s);
  await there.settle();
  look(there);
  assert.match(there.says(1), /Nav is checking it/);
  assert.equal(there.side.inbox.forHome().requests.length, 0, "it needs you no more");
  assert.equal(sent.length, 1);
  host.state.terminals = host.state.terminals.filter(({ address }) => address !== "nav");
  look(there);
  await there.settle();
  assert.equal(sent.length, 1, "it can be starting again");
  const { checks } = there.side.inbox;
  checks.gone.set("1", checks.gone.get("1") - 120_000);
  look(there);
  await until(() => sent.length === 2);
  assert.equal(sent[1][1], "hq");

  sent.length = 0;
  const { state } = host;
  const alone = await open([]);
  state.terminals = [];
  host.state.terminals = [];
  alone.side.inbox.checks = new checks.constructor();
  host.state.shared["tc.asks.did"] = {};
  globalThis.tcWrote.copies.clear();
  look(alone);
  assert.match(alone.says(1), /Checked once HQ is open.*Mark as done/);
  alone.click("request-1-done");
  await alone.over();
  assert.deepEqual(alone.calls, ["1 done --own"]);
});

// One you did your part of, while `ends` holds what is being sent.
const checking = async (by, workers, { note = null, ...more } = {}, many = 1) => {
  const sent = [],
    ends = [],
    its = await requested(
      Array(many).fill({
        ask: "working",
        by,
        more: "You did your part",
        did: true,
        copy: "x",
        title: "Allow the sites",
        ...(note && { note }),
      }),
      {
        workers,
        hc: (args) => {
          sent.push(args[1]);
          return new Promise((done) => ends.push(() => done({ code: 0, stdout: "", stderr: "" })));
        },
        ...more,
      },
    );
  return {
    ...its,
    sent,
    ended: async () => (ends.splice(0).forEach((end) => end()), its.settle()),
    look: async () => (its.side.inbox.lookAtPicks(its.cx), its.settle()),
    add: (more) => {
      const hq = host.state.terminals.find((k) => k.labels?.["tc.agent"] === "hq");
      host.state.terminals = [...host.state.terminals, { ...hq, labels: {}, ...more }];
    },
  };
};

test("it's said once with a second session of the same name, and with two that are HQ", async () => {
  for (const [by, other] of [
    ["hq", { address: "box/hq", labels: { "tc.agent": "hq" } }],
    ["hq", { address: "t9", name: "hq" }],
    ["nav", { address: "nav2", name: "nav" }],
  ]) {
    const { sent, look, ended, add, says } = await checking(by, by === "nav" ? [worker("nav")] : []);
    if (by === "hq") add(other);
    await look();
    await ended();
    if (by === "nav") add(other);
    for (let i = 0; i < 4; i++) await look();
    assert.deepEqual(sent, [by]);
    assert.match(says(1), by === "hq" ? /HQ is checking it/ : /Nav is checking it/);
  }
});

// ---- your own words along with a request's buttons

const STEPS = { by: "nav", more: "Sign in there", steps: ["Open Settings"], title: "Allow the sites" };
// One that's open with what's typed in its box, and `press` for a button or Enter.
async function noting(more = {}, asks = [STEPS]) {
  const its = await requested(asks, { workers: [worker("nav")], ...more }),
    { side, cx } = its,
    box = () => side.inbox.notes.own.input,
    draw = () => (its.says(1), its.later(), its.says(1));
  side.inbox.onList = (press) => press(cx); // A press on a row with a view of its own runs at once.
  // Shared state outlives a test, as it does a reload.
  for (const key of ["tc.asks.words", "tc.asks.did"]) delete host.state.shared[key];
  tell("tc.asks.settled", []);
  globalThis.tcWrote.copies.clear();
  const type = (words) => {
    box().listeners.focus({}, cx);
    box().set_value(words);
    box().set_selected_range({ start: words.length, end: words.length });
    box().listeners.change({}, cx);
  };
  return {
    ...its,
    box,
    draw,
    type,
    open: (n = 1) => (its.click(`request-${n}-row`), draw()),
    enter: () => {
      type(`${box().value()}\n`);
      box().listeners.submit({ shift: false }, cx);
    },
    out: () => pressed(),
    drafts: () =>
      Object.fromEntries(
        Object.entries(host.state.shared["tc.asks.words"]?.drafts ?? {}).map(([number, { words }]) => [number, words]),
      ),
    look: async () => {
      side.inbox.lookAtPicks(cx);
      await its.settle();
    },
  };
}

test("an open request has a quiet line for your own words under its buttons, and a closed one has none", async () => {
  const { at, open, box, type, enter, calls, over, fresh } = await noting();
  assert.equal(at("own-request-1"), null);
  open();
  assert.equal(text(at("own-hint-request-1")), "Add a note");
  at("own-request-1").handlers.on_click({}, {});
  type("");
  assert.equal(text(at("own-hint-request-1")), "Add a note, Enter sends it as done");
  enter();
  assert.match(fresh(1), /You did it, sending in a moment\s*Undo/, "with nothing typed Enter is the button");
  await over();
  assert.deepEqual(calls, ["1 working --did --own"]);
  assert.equal(box().value(), "");
});

test("what's typed waits with whichever button is pressed, an Undo gives it back, and then it goes once", async () => {
  const words = 'It said "later",\nso I left `one` out\n\n- the third';
  for (const [button, args] of Object.entries({
    did: ["1 working --did --own --note="],
    later: [],
    dropped: ["1 dropped --own --note="],
  })) {
    const { side, open, type, at, cx, calls, over, drafts, out, fresh, draw } = await noting(),
      waits = () => [drafts(), out().map((one) => [one.as, one.words])];
    open();
    type(words);
    const { on_click } = at(`request-1-${button}`).handlers;
    on_click({}, cx);
    on_click({}, cx);
    assert.deepEqual(waits(), [{}, [[button, words]]], "one record has all of it");
    assert.match(fresh(1), /, sending your note in a moment.*Undo/);
    side.inbox.undoRequest({ number: 1 }, cx);
    assert.deepEqual(waits(), [{ 1: words }, []]);
    await over();
    assert.deepEqual(calls, []);

    draw();
    open();
    side.inbox.settleRequest(side.inbox.asks[0], button, cx);
    await over();
    assert.deepEqual(
      calls,
      args.map((one) => one + words),
    );
    assert.deepEqual(waits(), [{}, button === "did" ? [] : [[button, words]]], "the log has it with what you did");
  }
});

test("a note that couldn't be saved is back with its request, which says so", async () => {
  for (const button of ["did", "dropped"]) {
    const notes = [],
      { open, type, click, fresh, out, box, draw, over } = await noting({
        saves: () => 1,
        notify: (note) => notes.push(note),
      });
    open();
    type("Half of them");
    click(`request-1-${button}`);
    await over();
    await until(() => notes.length);
    assert.match(notes[0].body, /^Allow the sites is still there, with your note\. Try again\.$/);
    assert.match(fresh(1), /Unsent note: Half of them/, "in sight on the closed row, since its button would send it");
    open();
    await until(() => (draw(), box().value() === "Half of them"));
    assert.deepEqual(out(), []);
  }
});

test("another button pressed on a request, as from an old copy of its row, goes in the place of the first, whose words are a draft again", async () => {
  const { side, cx, open, type, click, calls, over, drafts, out, fresh } = await noting();
  open();
  type("The first");
  click("request-1-did");
  keepDraft(1, "and more");
  side.inbox.settleRequest(side.inbox.asks[0], "dropped", cx);
  assert.match(fresh(1), /Not needed, your note stays unsent/);
  await over();
  assert.deepEqual(calls, ["1 dropped --own"], "no box showed them at that press");
  assert.deepEqual([drafts(), out()], [{ 1: "The first\nand more" }, []]);
});

// Every button in the Inbox, pressed with words of yours kept for the request. They go only with one beside its open box, whatever else is pressed,
// and a button that's new here is walked as well.
const KEPT = "Only mine";
// A press somewhere new has to go through `Settled` and the box too, or this names its file.
test("only one place presses a request, saves it, or says which words go along", () => {
  const root = new URL("../../", import.meta.url),
    sources = ["shared", "mods"].flatMap((dir) =>
      readdirSync(new URL(`${dir}/`, root), { recursive: true })
        .map((name) => `${dir}/${name.replaceAll("\\", "/")}`)
        .filter((name) => name.endsWith(".js") && !/^mods\/[^/]+\/shared\//.test(name)),
    ),
    having = (what) => sources.filter((name) => what.test(readFileSync(new URL(name, root), "utf8"))).sort();
  assert.ok(sources.length > 100);
  assert.deepEqual(having(/["'`]tc\.asks\.words/), ["shared/request-notes.js"]);
  assert.deepEqual(having(/import\s*(\*|\{[^}]*\bpress\b[^}]*\})[^;]*request-notes\.js/), ["shared/asked-settled.js"]);
  assert.deepEqual(having(/["'`]--own\b/), ["shared/asked-settled.js"]);
  assert.deepEqual(having(/\.goWith\(/), ["shared/asked-settled.js"]);
  assert.deepEqual(having(/new Settled\(/), ["mods/tc-docs/home-page.js", "mods/tc-side/inbox.js"]);
});

test("words kept for a request go with no button in the Inbox but those beside its open box", async () => {
  const at = new Date(Date.now() - 30_000).toISOString(),
    open = (its) => its.open(),
    ways = {
      closed: {},
      "closed, started": { more: { copy: "x" }, isStarted: true },
      open: { set: open },
      "open, started": { more: { copy: "x" }, isStarted: true, set: open },
      "put away": {
        set: ({ side, click }) => {
          putAway(side.inbox.every[0]);
          side.inbox.turned();
          click("set-aside");
        },
      },
      "nobody there to check it": { more: { ask: "working", did: true, at }, workers: [], terminals: [] },
    },
    went = [];
  for (const [way, { more, isStarted, set = () => {}, ...state }] of Object.entries(ways)) {
    const fresh = async () => {
      const its = await noting(state, [{ ...STEPS, ...more }]);
      keepDraft(1, KEPT);
      if (isStarted) start(its.side.inbox.every[0], Date.now() - 5000);
      set(its);
      its.side.inbox.turned();
      its.draw();
      return its;
    };
    const { side, cx } = await fresh(),
      pressable = findAll(side.render(cx), (n) => n.handlers?.on_click && n.elementId);
    for (const id of new Set(pressable.map(({ elementId }) => elementId))) {
      const { cx, at, out, drafts, box } = await fresh(),
        why = `${way}: ${id}`,
        isBeside = Boolean(at("own-request-1")) && box().value() === KEPT;
      at(id).handlers.on_click({}, cx);
      const [pressed] = out();
      assert.equal(pressed?.words ?? "", pressed && isBeside ? KEPT : "", why);
      assert.deepEqual(drafts(), pressed && isBeside ? {} : { 1: KEPT }, why);
      if (pressed) went.push(`${way}: ${id.replace("request-1-", "")}`);
    }
  }
  assert.deepEqual(went, [
    "closed: tick",
    "closed, started: tick",
    "closed, started: end",
    ...["open", "open, started"].flatMap((way) => ["tick", "did", "later", "dropped"].map((id) => `${way}: ${id}`)),
    "nobody there to check it: done",
  ]);
});

// The same for your answers to questions: what goes with any button, Send for all too, had its words on screen.
test("words kept for a question go with no button in the Inbox that doesn't show them", async () => {
  const board = `## Needs you\n\n- 41. nav: push it? (a, pick: yes / b: no)\n- 42. nav: tag it? (a, pick: yes / b: no)\n`,
    askOf = (side, id) => side.inbox.answers().groups.flatMap(({ asks }) => asks.filter((ask) => ask.id === id))[0],
    noteOn = (its, id = "41") => its.side.inbox.answering.note(askOf(its.side, id), KEPT),
    ways = {
      closed: noteOn,
      open: (its) => (noteOn(its), its.click("question-row-41")),
      "with another one picked": (its) => {
        noteOn(its);
        its.click("question-row-42");
        its.click("choice-42-b");
      },
      "set aside": (its) => {
        noteOn(its);
        setAside([its.side.inbox.forHome().items[0].id], null);
        its.side.inbox.turned();
        its.click("question-row-42");
        its.click("choice-42-b");
      },
      "dropped from a change": (its) => {
        its.click("pick-#40");
        noteOn(its, "40");
        its.click("keep-again #40-again #40");
        its.click("pick-#40");
        its.click("choice-again #40-again #40-b");
      },
    },
    sent = new Set();
  for (const [way, set] of Object.entries(ways)) {
    const fresh = async () => {
      const its = await requested([decided({ id: "40", key: "board-40" }, " Over b, wait.")], {
        board,
        shared: SINCE,
        workers: [NAV()],
      });
      delete host.state.shared["tc.side.answers"]; // Shared state outlives a test, as it does a reload.
      globalThis.tcWrote.copies.clear();
      its.side.inbox.onList = (press) => press(its.cx);
      its.tick();
      set(its);
      its.at("x");
      its.side.inbox.write(its.cx); // As the box does right after a draw.
      return its;
    };
    const { side, cx } = await fresh(),
      ids = findAll(side.render(cx), (n) => n.handlers?.on_click && n.elementId).map(({ elementId }) => elementId);
    assert.ok(ids.length > 5, way);
    for (const id of new Set(ids)) {
      const { side, cx, at } = await fresh(),
        { answering } = side.inbox,
        hold = answering.hold.bind(answering),
        drawn = side.render(cx),
        box = findAll(drawn, (n) => /^own-/.test(n.elementId ?? "")).length > 0 && side.inbox.own.input.value(),
        shows = `${text(drawn)} ${box}`.includes(KEPT),
        button = at(id);
      assert.ok(button, `${way}: ${id}`);
      answering.hold = (parts, ...more) => {
        for (const ask of parts.flatMap(([, asks]) => asks)) {
          const has = Boolean(answering.answer(ask).note?.includes(KEPT));
          assert.ok(shows || !has, `${way}: ${id}`);
          sent.add(`${way}: ${ask.id} ${has ? "with" : "without"}`);
        }
        return hold(parts, ...more);
      };
      button.handlers.on_click({}, cx);
    }
  }
  assert.deepEqual(
    [...sent],
    [
      "closed: 41 with",
      "open: 41 with",
      "with another one picked: 41 with",
      "with another one picked: 42 without",
      "set aside: 42 without",
      "dropped from a change: 40 without",
    ],
  );
});

test("a key right after Enter, or after a press, goes nowhere, and least of all brings back what went", async () => {
  for (const by of ["enter", "did"]) {
    const its = await saved();
    its.open();
    its.type(WORDS);
    const box = its.box();
    if (by === "enter") its.enter();
    else its.click("request-1-did");
    box.set_value(`${box.value()}x`);
    box.listeners.change({}, its.cx);
    its.draw();
    await its.goesOn(60_000);
    assert.deepEqual([its.said(), its.drafts()], [1, {}], by);
  }
});

test("a draft that another window changed after this one drew it stays behind, and none is let go for newer ones", async () => {
  const { cx, open, type, drafts, out, draw, at } = await noting();
  open();
  type("The first");
  draw();
  keepDraft(1, "Put another way");
  keepDraft(2, KEPT);
  at("own-request-1");
  const { on_click } = at("request-1-did").handlers;
  keepDraft(1, "Put yet another way"); // Since this was drawn.
  on_click({}, cx);
  assert.equal(out()[0].words, "");
  assert.match(drafts()[1], /Put yet another way/);
  for (let n = 10; n < 100; n++) keepDraft(n, `For ${n}`);
  assert.equal(drafts()[2], KEPT);
});

test("a press on a request that has changed since is saved by the real command only while it stands as you saw it", async () => {
  for (const button of ["did", "dropped", "later"])
    for (const changed of [true, false]) {
      const its = await saved(null),
        why = `${button}, ${changed}`;
      its.open();
      its.type(WORDS);
      its.click(`request-1-${button}`);
      goOn(3000);
      if (changed) its.command("ask", "1", "needs-you", "Now paste the second key", "--step", "Paste it");
      goOn(8 * 3600_000);
      its.startsAgain(true);
      await its.goesOn(60_000);
      const [ask] = await readsAsks(its.cx);
      if (changed) {
        assert.deepEqual([ask.stands, ask.more, isPutAway(ask)], ["needs-you", "Now paste the second key", false], why);
        assert.deepEqual([its.sent, its.drafts(), its.out()], [[], { 1: WORDS }, []], why);
        assert.match(its.bodies.join(), /^Allow the sites has changed since you pressed\. Your note is kept\.$/, why);
      } else {
        assert.deepEqual([its.said(), its.bodies, its.drafts(), its.out()], [1, [], {}, []], why);
      }
    }
});

test("Send for all takes what you just pressed on a request along, once", async () => {
  const { side, cx, open, click, calls, later, settle, over, at } = await noting();
  open();
  click("request-1-did");
  side.inbox.settled.sendAll(cx, () => () => {});
  goOn(500);
  later();
  later();
  await settle();
  assert.deepEqual(calls, ["1 working --did --own"]);
  assert.equal(at("request-1-undo"), null);
  await over();
  assert.equal(calls.length, 1);
});

// `activity` itself, in the home folder a test has.
function activity(home, args) {
  const was = { ...process.env },
    said = mock.method(console, "log", () => {}),
    stderr = [],
    erred = mock.method(console, "error", (words) => stderr.push(words));
  Object.assign(process.env, { HOME: home, USERPROFILE: home, HC_TERMINAL_ID: "", HC_SESSION: "" });
  try {
    return { code: activityMain(args), stdout: "", stderr: stderr.join("\n") };
  } finally {
    Object.assign(process.env, was);
    said.mock.restore();
    erred.mock.restore();
  }
}
// An Inbox whose log and messages are real enough: `ends(n)` says of the nth save { written, code, hangs }, or null for one that goes well.
// With no `ends` the real command saves them.
async function saved(ends = () => null) {
  const sent = [],
    notes = [],
    bodies = [];
  let its = null,
    n = 0;
  its = await noting({
    hc: async (args) => (sent.push(args[2]), { code: 0, stdout: "", stderr: "" }),
    notify: ({ title, body }) => (notes.push(title), bodies.push(body)),
    saves: async (args) => {
      const {
          written = true,
          code = 0,
          hangs = false,
          isReal = false,
          rejects = false,
        } = ends ? (ends(n++) ?? {}) : { isReal: true },
        ended = written && isReal ? activity(its.home, args.slice(1)).code : 0;
      if (written && !isReal) its.writes(args);
      if (hangs) await new Promise(() => {});
      if (rejects) throw new Error("it took too long");
      return ended || code;
    },
  });
  const { side, cx, settle } = its;
  return {
    ...its,
    sent,
    notes,
    bodies,
    command: (...args) => assert.equal(activity(its.home, args).code, 0),
    said: () => sent.filter((one) => /> Half/.test(one)).length,
    undo: () => side.inbox.undoRequest({ number: 1 }, cx),
    // Another copy of the sidebar, and with `restart` one that finds nothing in memory either.
    startsAgain(restart) {
      if (restart) {
        globalThis.tcPressesSaved.clear();
        globalThis.tcUndoRests.clear();
      }
      its.later = () => {};
      side.inbox.settled = new side.inbox.settled.constructor();
      side.inbox.checks = new side.inbox.checks.constructor();
    },
    // What its timers do in this long.
    async goesOn(ms) {
      for (let gone = 0, step; gone < ms; gone += step) {
        step = gone < 9000 ? 3000 : 27_000;
        goOn(step);
        side.inbox.settled.save(cx);
        await settle();
        side.inbox.every = await readsAsks(cx);
        side.inbox.asks = side.inbox.every.filter(({ stands }) => stands === "needs-you");
        side.inbox.lookAtPicks(cx);
        await settle();
      }
    },
  };
}
async function readsAsks(cx) {
  const { LogReader } = await loadMod("../shared/activity-view.js"),
    { asksOf } = await loadMod("../shared/activity.js");
  return asksOf(await new LogReader(1).lines(cx), true);
}
const WORDS = "Half\tof them";

test("a press goes once, whenever Herdr closes or the panels are updated, and wherever its save was cut off", async () => {
  for (const button of ["did", "dropped", "later"])
    for (const restart of [true, false])
      for (const [when, how] of [
        ["as its Undo is there", null],
        ["for the night", null],
        ["as it's saved", { hangs: true }],
        ["before it's saved", { hangs: true, written: false }],
        ["once it's saved", null],
      ]) {
        const its = await saved((n) => (n ? null : how)),
          why = `${button}, ${when}, ${restart}`;
        its.open();
        its.type(WORDS);
        its.click(`request-1-${button}`);
        goOn(3000);
        if (when === "for the night") goOn(8 * 3600_000);
        else if (!when.startsWith("as its")) await its.over();
        assert.equal(its.said(), 0, why);
        its.startsAgain(restart);
        if (when.startsWith("as its"))
          assert.match(its.fresh(1), /in a moment.*Undo/, "its row is there with its Undo");
        await its.goesOn(60_000);
        assert.deepEqual([its.said(), its.sent.length, its.drafts(), its.out()], [1, 1, {}, []], why);
        const [ask] = await readsAsks(its.cx);
        assert.deepEqual(ask.stands, { did: "working", dropped: "dropped", later: "needs-you" }[button], why);
      }
});

// Presses in the Inbox and on Home, their Undo, and a session that changes the request, in any order, with restarts and saves that fail. Each word
// you type is there once: it goes only if the last press that showed it wasn't taken back, and is a draft or on its way till then.
// `RUNS=500` for more, and `SEED=<n>` for the one that failed.
test("in any order of presses, Undos and changes, words go only with a press that showed them, once, and none is lost", async () => {
  const from = Number(process.env.SEED ?? 1),
    kinds = { went: 0, back: 0, refused: 0, alone: 0 };
  for (let seed = from; seed < from + Number(process.env.RUNS ?? (process.env.SEED ? 1 : 6)); seed++) {
    let r = seed * 7919;
    const random = () => ((r = (r * 48271) % 2147483647) - 1) / 2147483646,
      one = (all) => all[Math.floor(random() * all.length)];
    const its = await saved(() => ({
        isReal: true,
        ...(random() < 0.2 &&
          one([{ code: 1 }, { code: 1, written: false }, { hangs: true }, { hangs: true, written: false }])),
      })),
      { side, cx } = its,
      { inbox } = side,
      { notes } = inbox,
      home = new notes.constructor({
        send() {},
        left() {},
        redraw() {},
        keeps: { on() {}, off() {}, ends() {}, forget() {}, watches() {}, hears() {} },
      }),
      steps = [],
      typed = [],
      shown = new Map(); // The press each word went with last, or null once that was taken back.
    let onHome = new inbox.settled.constructor(),
      isOpenOnHome = false,
      seen = new Set(),
      homeBox = null;
    // What a box has on screen, one you can type in or only its words.
    const says = (box, el) => (el ? (box.boxFor(1)?.input.value() ?? text(el)) : ""),
      wordsOf = (all) => all.match(/\bw\d+\b/g) ?? [],
      refresh = async () => {
        inbox.every = await readsAsks(cx);
        inbox.asks = inbox.every.filter(({ stands }) => stands === "needs-you");
        inbox.turned();
        its.draw();
        // As Home draws its own.
        const [ask] = onHome.over(inbox.every, inbox.every, () => false).filter(({ settled }) => !settled),
          isYours = ask?.stands === "needs-you" && !isPutAway(ask);
        home.look(isOpenOnHome && isYours ? [ask] : [], cx);
        const sizes = { padX: 1, padY: 1, gap: 1, line: 1, mark: 1 };
        homeBox = home.asks.length ? home.box(theme(), "asked-1", ask, (go) => go, sizes) : null;
        home.follow(cx);
        return ask;
      },
      // What a press sent has to be what its box showed.
      after = (box) => {
        const last = pressed().at(-1);
        if (!last || seen.has(last.id)) return;
        seen.add(last.id);
        for (const word of wordsOf(last.words)) {
          assert.ok(
            box.includes(word),
            `seed ${seed}: ${word} went with a press that didn't show it: ${steps.map(({ name }) => name).join(" ")}`,
          );
          shown.set(word, last.id);
        }
        if (!last.words && Object.keys(its.drafts()).length) kinds.alone++;
        // Those of a press this one took the place of are taken back.
        for (const [word, id] of shown)
          if (id && !pressed().some((all) => all.id === id) && !gone(word)) shown.set(word, null);
      },
      gone = (word) => its.sent.some((said) => wordsOf(said).includes(word)),
      types = (box) => {
        const word = `w${typed.length + 1}`,
          { input } = box.own;
        typed.push(word);
        input.listeners.focus?.({}, cx);
        input.set_value(`${input.value()} ${word}`.trim());
        input.listeners.change({}, cx);
        if (random() < 0.7) box.own.keep();
      };
    const does = {
      open: () => its.at("request-1-row")?.handlers.on_click?.({}, cx),
      openOnHome: () => {
        isOpenOnHome = !isOpenOnHome;
      },
      type: async () => {
        if (!its.at("own-request-1")) does.open();
        await refresh();
        if (its.at("own-request-1") && notes.own.at) types(notes);
      },
      typeOnHome: async () => {
        isOpenOnHome = true;
        await refresh();
        if (home.own.at) types(home);
      },
      press: () => {
        const box = says(notes, its.at("own-request-1")),
          button = one(
            findAll(side.render(cx), (n) =>
              /^request-1-(tick|end|did|later|dropped|done|back)$/.test(n.elementId ?? ""),
            ),
          );
        button?.handlers.on_click({}, cx);
        after(box);
      },
      pressOnHome: async () => {
        const ask = await refresh(),
          as =
            ask && one({ "needs-you": ["did", "later", "dropped"], next: ["dropped", "done"] }[ask.stands] ?? [null]);
        if (!as || ask.settled) return;
        const isBeside = home.asks.length > 0 && random() < 0.7, // Or in the menu of a right-click.
          box = isBeside ? says(home, homeBox) : "";
        onHome.settle(ask, as, cx, () => () => {}, isBeside ? home : null);
        after(box);
      },
      undo: () => {
        const last = pressed().find(({ out }) => !out);
        if (!last) return;
        (random() < 0.5 ? inbox.settled : onHome).undo({ number: 1, title: "Allow the sites" }, cx);
        if (pressed().some(({ id }) => id === last.id)) return;
        kinds.back++;
        for (const word of wordsOf(last.words)) shown.set(word, null);
      },
      changes: () => {
        const [as, ...more] = one([
          ...Array(5).fill(["needs-you", `Step ${steps.length}`, "--step", "Paste it"]),
          ["next"],
          ["working"],
          ["live", "It works"],
        ]);
        activity(its.home, ["ask", "1", as, ...more]);
      },
      restarts: () => {
        for (const box of [notes, home]) box.own.keep(); // As the old copy is asked to.
        its.startsAgain(random() < 0.5);
        onHome = new inbox.settled.constructor();
      },
      sendsAll: () => inbox.settled.sendAll(cx, () => () => {}),
      waits: () => its.goesOn(one([1000, 3000, 12_000, 40_000])),
    };
    its.later = () => {};
    const names = [
      ...Object.keys(does),
      ..."type type typeOnHome press press pressOnHome undo undo changes waits".split(" "),
    ];
    const check = () => {
      const why = `seed ${seed}: ${steps.map(({ name }) => name).join(" ")}`;
      for (const box of [notes, home]) box.own.keep();
      const drafts = wordsOf(Object.values(its.drafts()).join(" ")),
        waiting = wordsOf(
          pressed()
            .map(({ words }) => words)
            .join(" "),
        );
      for (const word of typed) {
        const went = its.sent.filter((said) => wordsOf(said).includes(word)).length,
          times = drafts.filter((all) => all === word).length;
        assert.ok(went <= 1, `${why}: ${word} went ${went} times`);
        if (went) assert.ok(shown.get(word), `${why}: ${word} went, and was taken back`);
        assert.ok(went || times || waiting.includes(word) || logged(word), `${why}: ${word} is lost`);
        assert.ok(times <= 1, `${why}: ${word} is there twice`);
        assert.ok(!(went && times), `${why}: ${word} went and is still a draft`);
      }
    };
    let log = [];
    const logged = (word) => log.some(({ note }) => wordsOf(note?.words ?? "").includes(word));
    for (let i = 0; i < 28; i++) {
      const name = one(names);
      steps.push({ name });
      await does[name]();
      log = await readsAsks(cx);
      await refresh();
      check();
    }
    steps.push({ name: "the end" });
    await its.goesOn(200_000);
    log = await readsAsks(cx);
    check();
    assert.deepEqual(its.out(), [], `seed ${seed}: nothing is stuck`);
    kinds.went += typed.filter(gone).length;
    kinds.refused += its.bodies.filter((body) => /has changed/.test(body)).length;
  }
  if (process.env.RUNS >= 20) for (const [kind, many] of Object.entries(kinds)) assert.ok(many > 2, `${kind}: ${many}`);
  if (process.env.RUNS) console.log(kinds);
});

test("a press the log has holds though its save failed, and nothing says otherwise", async () => {
  for (const button of ["dropped", "did"]) {
    const its = await saved(() => ({ code: 1 }));
    its.open();
    its.type(WORDS);
    its.click(`request-1-${button}`);
    await its.goesOn(60_000);
    assert.deepEqual([its.said(), its.notes, its.drafts(), its.out()], [1, [], {}, []], button);
  }
});

test("words you took back are told to nobody and saved nowhere, though a session changed the request or all of it starts over", async () => {
  for (const button of ["dropped", "did", "later"])
    for (const restart of [null, "before", "after"])
      for (const changed of [false, true]) {
        const its = await saved(),
          why = `${button}, ${restart}, ${changed}`;
        its.open();
        its.type(WORDS);
        its.click(`request-1-${button}`);
        if (changed) its.writes(["", "ask", "1", "needs-you", "--press=a-session"]);
        await its.goesOn(3000);
        if (restart === "before") its.startsAgain(true);
        its.undo();
        assert.deepEqual([its.drafts(), its.out()], [{ 1: WORDS }, []], why);
        if (restart === "after") its.startsAgain(true);
        await its.goesOn(120_000);
        assert.deepEqual([its.sent, its.calls, its.notes], [[], [], []], `${why}: nor is anything tried again`);
        assert.deepEqual([its.drafts(), its.out()], [{ 1: WORDS }, []], why);
        assert.equal((await readsAsks(its.cx))[0].note, undefined, why);
      }
});

test("an Undo that comes as it's being saved says it's too late, and changes nothing", async () => {
  const its = await saved(() => ({ hangs: true }));
  its.open();
  its.type(WORDS);
  its.click("request-1-did");
  await its.over();
  its.undo();
  assert.deepEqual([its.notes, its.drafts(), its.out().length], [["Too late to undo"], {}, 1]);
  // Nor does another button, as from an old copy of its row, and what's typed by then stays a draft.
  keepDraft(1, "and more");
  its.side.inbox.settleRequest(its.side.inbox.asks[0], "dropped", its.cx);
  assert.deepEqual([its.drafts(), its.out().map(({ as }) => as)], [{ 1: "and more" }, ["did"]]);
});

test("an Undo pressed as its row was already saved and gone says it's too late, and says so to whoever drew it", async () => {
  const its = await saved();
  its.click("request-1-row");
  its.click("request-1-dropped");
  const { settled } = its.side.inbox,
    ask = its.side.inbox.every[0];
  assert.equal(settled.undo(ask, its.cx), true, "one that could be");
  its.click("request-1-row");
  its.click("request-1-dropped");
  await its.over();
  settled.it.clear(); // Its row is gone from the list, and still on screen.
  assert.equal(settled.undo(ask, its.cx), false);
  assert.deepEqual(its.notes, ["Too late to undo"]);
});

test("a save that never answers is tried until it's certain, however often, holds up no other, and says so once", async () => {
  const its = await saved((n) => (its.isOn ? null : { written: false, rejects: true }));
  its.open();
  its.type(WORDS);
  its.click("request-1-did");
  await its.goesOn(150_000);
  assert.deepEqual([its.notes, its.drafts()], [["Still saving that you did it"], {}], "one of those can get there yet");
  assert.equal(its.out().length, 1);
  assert.ok(its.calls.length >= 3);
  its.writes(["", "ask", "1", "working", "--did", `--press=${its.out()[0].id}`, `--note=${WORDS}`]); // As one does, late.
  its.isOn = true;
  await its.goesOn(400_000);
  assert.deepEqual([its.said(), its.drafts(), its.out(), its.notes.length], [1, {}, [], 1]);
});

test("a request put off right before Herdr closed is back the morning after you pressed, not the one after it opened", async () => {
  const its = await saved(),
    at = new Date(Date.now());
  at.setHours(28, 59, 57, 0); // The day begins at 5.
  goOn(at.getTime() - Date.now());
  its.click("request-1-row");
  its.click("request-1-later");
  its.startsAgain(true);
  goOn(3600_000);
  await its.goesOn(30_000);
  assert.deepEqual([its.out(), isPutAway(its.side.inbox.every[0])], [[], false]);
});

test("a save the log took, whose answer was a no, isn't given back while another program has the log open", async () => {
  const its = await saved(() => ({ code: 1 }));
  its.open();
  its.type(WORDS);
  its.click("request-1-did");
  const { readTextFile } = host.state;
  host.state.readTextFile = async () => {
    throw new Error("another program has it open");
  };
  await its.over();
  await its.settle();
  assert.deepEqual([its.notes, its.drafts(), its.out().length], [[], {}, 1]);
  host.state.readTextFile = readTextFile;
  await its.goesOn(150_000);
  assert.deepEqual([its.said(), its.notes, its.drafts(), its.out()], [1, [], {}, []]);
});

test("one pressed again after its Undo stays for its own seven seconds, whatever the first press had set going", async () => {
  const its = await saved(),
    { settled } = its.side.inbox,
    [ask] = its.side.inbox.every,
    timers = [],
    folded = [],
    cx = { ...its.cx, timer: { after: (ms, go) => timers.push([Date.now() + ms, go]) } },
    goesTo = (ms) => {
      goOn(ms);
      for (const one of timers.splice(0)) one[0] <= Date.now() ? one[1](cx) : timers.push(one);
    },
    presses = (as) => settled.settle(ask, as, cx, () => folded.push(as));
  presses("did");
  goesTo(4000);
  settled.undo(ask, cx);
  presses("dropped");
  goesTo(4000);
  assert.deepEqual(folded, []);
  goesTo(3000);
  assert.deepEqual(folded, ["dropped"]);
});

test("a clock that was set back leaves no Undo there for hours, and no save under way for good", async () => {
  const its = await saved((n) => (n ? null : { hangs: true, written: false })),
    row = () => (its.draw(), its.fresh(1));
  its.click("request-1-row");
  its.click("request-1-did");
  assert.match(row(), /Undo/);
  goOn(-3600_000);
  assert.doesNotMatch(row() ?? "", /Undo/);
  await its.over();
  assert.ok(its.out()[0].saving, "its save hangs");
  goOn(-3600_000);
  its.side.inbox.settled.save(its.cx);
  await its.settle();
  assert.deepEqual([its.calls.length, its.out()], [2, []], "so it's done again");
});

test("nobody is asked to check a request while you can still take back that it's done", async () => {
  const its = await saved();
  its.writes(["", "ask", "1", "working", "--did", "--press=17-did"]);
  const [ask] = await readsAsks(its.cx),
    { id } = press(ask, "done");
  await its.goesOn(3000);
  assert.deepEqual(its.sent, []);
  undoPress(id);
  await its.goesOn(3000);
  assert.equal(its.sent.length, 1);
});

test("one a session settled while Herdr was closed isn't pressed over it, and says so with your note kept", async () => {
  const its = await saved(() => ({ written: false, code: 1 }));
  its.open();
  its.type(WORDS);
  its.click("request-1-did");
  goOn(3000);
  its.writes(["", "ask", "1", "live", "--press=a-session"]);
  await its.goesOn(30_000);
  assert.deepEqual([its.notes, its.drafts(), its.out()], [["Couldn't save that you did it"], { 1: WORDS }, []]);
});

test("a draft for a request goes on after a reload, and what was typed since is in it", async () => {
  const { side, cx, open, type, draw } = await noting();
  open();
  type("The first");
  side.inbox.notes.own.keep();
  assert.equal(host.state.shared["tc.asks.words"].drafts[1].words, "The first");
  type("The first two");
  side.inbox.notes.own.keep(); // As the new copy asks it to.
  const { InputState } = await import("../../test/fake-modules/gpui-base.mjs"),
    again = new side.inbox.notes.constructor({ send() {}, left() {}, redraw() {}, keeps: side.inbox.notes.own.keeps });
  const back = {
    was: { box: "request", request: 1, words: "The first two" },
    input: InputState.new({ value: "The first two" }),
    left: {},
  };
  assert.equal(again.typeOn(back, false, cx), false, "not before its request is there");
  again.look([{ number: 1 }], cx);
  assert.equal(again.typeOn(back, false, cx), true);
  assert.equal(again.own.input.value(), "The first two");
  draw();
  keepDraft(1, "The first");
  const { keeps } = side.inbox.notes.own,
    late = new side.inbox.notes.constructor({ send() {}, left() {}, redraw() {}, keeps });
  const lets = () => {
    const was = { ...back.was, words: "The first" },
      left = { was, input: back.input, had: { words: back.input.value() } };
    left.its = keeps.saver(left); // Which keeps its last letters.
    return late.typeOn({ ...back, was, left }, true, cx);
  };
  assert.equal(lets(), true);
  assert.equal(
    host.state.shared["tc.asks.words"].drafts[1].words,
    "The first two",
    "with no request to go back to it's kept",
  );
  keepDraft(1, "The first, and what I added on Home");
  lets();
  const all = host.state.shared["tc.asks.words"].drafts[1].words;
  assert.match(all, /added on Home/);
  assert.match(all, /two/);
});

test("the request you're typing under is open again after a reload", async () => {
  const { side, cx, open, box } = await noting();
  open();
  box().listeners.focus({}, cx);
  const { Inbox } = await loadMod("tc-side/inbox.js?typing"),
    { keeps } = await import("./own-words.js");
  keeps.born = Date.now();
  const again = new Inbox(cx, true);
  assert.equal(again.todo, 1);
  again.asOf = { at: Date.now(), answers: side.inbox.answers() };
  again.notes.last = 1;
  again.notes.look(side.inbox.asks, cx);
  again.write(cx);
  assert.equal(again.reveal, "request ask-1", "and in sight");
});

test("a session gets your words marked as yours, after what the button says, and with Not now only where you typed some", async () => {
  const sent = [],
    { open, type, click, over, look, out } = await noting({
      hc: async (args) => (sent.push(args), { code: 0, stdout: "", stderr: "" }),
    });
  open();
  type('Only the first "two".\n\n`rest` tomorrow');
  click("request-1-later");
  await look();
  assert.deepEqual(sent, [], "not while the Undo is there");
  await over();
  await look();
  assert.deepEqual(sent[0].slice(1, 3), [
    "nav",
    [
      'I put request 1, "Allow the sites", away for now. It still needs me.',
      "That was a button, which only says that it isn't now. It's no yes to anything else. What I typed with it is in the lines that start with >, and those are my own words:",
      '> Only the first "two".',
      ">",
      "> `rest` tomorrow",
    ].join("\n"),
  ]);
  await look();
  assert.deepEqual([sent.length, out()], [1, []]);
});

test("a note waits for HQ and says so when nobody is there, and one brought back before that is a draft again", async () => {
  const notes = [],
    { open, type, click, over, look, out, drafts, side, cx, calls } = await noting({
      workers: [],
      notify: (note) => notes.push(note),
    });
  host.state.terminals = [];
  open();
  type("Not before Monday");
  click("request-1-later");
  await over();
  await look();
  await look();
  assert.deepEqual(
    notes.map(({ title, body }) => [title, body]),
    [["Your note waits for HQ", "What you wrote on “Allow the sites” goes once HQ is open."]],
  );
  assert.equal(out().length, 1);
  side.inbox.bringBack(side.inbox.asks[0], cx);
  assert.deepEqual([out(), drafts(), calls], [[], { 1: "Not before Monday" }, []], "and nothing of it was in the log");
});

test("a note that doesn't get to its session says so once, is kept, and goes again", async () => {
  let code = 1;
  const notes = [],
    sent = [],
    { side, look, ended } = await checking("nav", [worker("nav")], {
      hc: async (args) => (sent.push(args), { code, stdout: "", stderr: "no such terminal" }),
      notify: (note) => notes.push(note),
      note: { as: "did", words: "All but one" },
    });
  await look();
  await until(() => side.inbox.checks.again.size);
  assert.deepEqual(
    notes.map(({ title }) => title),
    ["Couldn't reach Nav yet"],
  );
  side.inbox.checks.again.clear();
  code = 0;
  await look();
  await until(() => host.state.shared["tc.asks.did"]?.[1]?.sent);
  assert.match(sent.at(-1)[2], /no yes to anything else.*\n> All but one$/s);
  assert.equal(notes.length, 1);
  await ended();
});

test("a reload or a second window while it's being sent sends nothing again, and one that was cut off is looked up first", async () => {
  let arrived = "yes";
  const { side, sent, look, ended } = await checking("nav", [worker("nav")], { arrived: () => arrived }),
    kept = () => host.state.shared["tc.asks.did"]?.[1],
    again = () => (side.inbox.checks = new side.inbox.checks.constructor());
  await look();
  assert.equal(kept().sent, false, "it's written down before it leaves");
  again();
  await look();
  assert.deepEqual(sent, ["nav"]);
  await ended();
  const cutOff = () => {
    host.state.shared["tc.asks.did"] = {
      1: { ...kept(), sent: false, last: Date.now() - 200_000, until: 0, began: 1 },
    };
    globalThis.tcWrote.copies.clear();
  };
  cutOff();
  await look();
  await until(() => kept().sent);
  assert.deepEqual(sent, ["nav"], "it had arrived");
  arrived = "no";
  again();
  cutOff();
  await look();
  await until(() => !kept());
  assert.deepEqual(sent, ["nav"]);
  side.inbox.checks.again.clear();
  await look();
  assert.deepEqual(sent, ["nav", "nav"], "it never had");
  await ended();
});

test("where nothing can tell whether it arrived, it goes again only by a press", async () => {
  const { side, sent, look, ended } = await checking("nav", [worker("nav")], { arrived: () => "unknown" }),
    cutOff = async (until_) => {
      const { 1: was } = host.state.shared["tc.asks.did"];
      host.state.shared["tc.asks.did"] = { 1: { ...was, sent: false, last: Date.now() - 200_000, until: until_ } };
      globalThis.tcWrote.copies.clear();
      side.inbox.checks.again.clear();
      await look();
      await until(() => side.inbox.checks.again.size && !side.inbox.checks.going.size);
      side.inbox.checks.again.clear();
      await look();
    };
  await look();
  await ended();
  await cutOff(Date.now() + 60_000);
  assert.deepEqual(sent, ["nav"], "it can still be waiting there");
  await cutOff(0);
  assert.deepEqual(sent, ["nav"]);
  const [check] = side.inbox.checks.list;
  assert.equal(checkSays(check), "Nav may have it already");
  side.inbox.sendsAgain(check.unsure, { notify() {} });
  await look();
  assert.deepEqual(sent, ["nav", "nav"]);
  await ended();
});

test("two for one session go one after the other, also from two windows", async () => {
  const { side, sent, look, ended } = await checking("nav", [worker("nav")], {}, 2);
  await look();
  assert.equal(sent.length, 1);
  side.inbox.checks = new side.inbox.checks.constructor(); // Another window's.
  await look();
  assert.equal(sent.length, 1);
  await ended();
  await look();
  assert.equal(sent.length, 2);
  await ended();
});

test("one that waits on HQ's draft isn't sent to its session as well once that is back", async () => {
  const { sent, look, ended, add } = await checking("nav", []);
  await look();
  add({ address: "nav", name: "nav" });
  await look();
  await ended();
  await look();
  assert.deepEqual(sent, ["hq"]);
});

test("Mark as done says so with an Undo, with nobody there to check it", async () => {
  const { side, cx, says, click, settle } = await checking("nav", []);
  host.state.terminals = [];
  side.inbox.checks = new side.inbox.checks.constructor();
  host.state.shared["tc.asks.did"] = {};
  globalThis.tcWrote.copies.clear();
  side.inbox.lookAtPicks(cx);
  click("request-1-done");
  await settle();
  assert.match(says(1), /Marked as done.*Undo/);
});

test("one with steps shows them though its session is stopped too, and an answer in its doc doesn't do them", async () => {
  const { side, says } = await requested([{ by: "nav", more: "Sign in", steps: ["Open it"] }], {
    workers: [worker("nav", { status: "blocked" })],
  });
  assert.equal(side.inbox.answers().requests.length, 1);
  assert.match(says(1), /Sign in/);
  const { heardIn } = await loadMod("../shared/activity.js"),
    ask = { stands: "needs-you", by: "nav", links: ["/a.md"], steps: ["Press Save"], went: 1, at: 1 };
  assert.equal(heardIn([ask], [{ id: "1", at: 2, doc: "/a.md", by: "nav" }], [])[0].stands, "needs-you");
});

test("one that isn't right yet comes back with what's missing", async () => {
  const { says, click } = await requested([{ more: "Two sites are missing.", copy: "x", missed: true }]);
  assert.match(says(1), /Not yet: Two sites are missing/);
  click("request-1-row");
  assert.match(says(1), /Checked, and something is still missing:Two sites/);
});

test("a request is left out of Home only while a card asks all it needs, and comes back once that card is answered", async () => {
  const at = Date.now() - 60_000,
    asked = new Date(at).toISOString(),
    board = "## Needs you\n\n- 41. nav: push it? (a, pick: yes / b: no)\n",
    look = async (more, { words = board, workers = [] } = {}) => {
      const home = tempFolder("side-asks-"),
        dir = `${home}/${ACTIVITY_DIR}`;
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        `${dir}/${dayOf(at)}.jsonl`,
        `${JSON.stringify({ id: "ask-2", at: asked, asked, ask: "needs-you", title: "Push the nav", ...more })}\n`,
      );
      const { side, tick, cx } = await part("inbox", {
        home,
        workers,
        exec: () => new Promise(() => {}),
        readTextFile: async (path) => (path.endsWith("board.md") ? words : readOrNull(path)),
      });
      await until(() => side.inbox.heard && side.inbox.asks.length);
      tick();
      const says = () => {
        const { open, requests, carded } = side.inbox.forHome();
        return [open, requests.length, carded];
      };
      return {
        says,
        send() {
          find(side.render(cx), "question-row-41").handlers.on_click({}, cx);
          for (const id of ["choice-41-a", "send-41"]) find(side.render(cx), id).handlers.on_click({}, cx);
          return says();
        },
      };
    };
  const about = { more: "Question 41 is open" };
  const plain = await look(about);
  assert.deepEqual(plain.says(), [1, 0, [2]]);
  assert.deepEqual(plain.send(), [0, 1, []], "nothing says that answer was all it needed");
  for (const more of [
    { ...about, copy: "Words" },
    { ...about, links: ["https://a.test"] },
    { questions: ["41"], copy: "Words" },
  ]) {
    const one = await look(more);
    assert.deepEqual(one.says(), [1, 1, []], "its card asks only a part of it");
    assert.deepEqual(one.send(), [0, 1, []]);
  }
  const both = await look({ questions: ["41", "42"] });
  assert.deepEqual(both.says(), [1, 0, [2]]);
  assert.deepEqual(both.send(), [0, 1, []], "42 is still to answer");
  const stopped = { words: "## Needs you\n", workers: [worker("nav", { status: "blocked" })] };
  assert.deepEqual((await look({ by: "nav" }, stopped)).says(), [1, 0, [2]]);
  for (const more of [{ copy: "Words" }, { links: ["https://a.test"] }, { questions: ["41"] }])
    assert.deepEqual(
      (await look({ by: "nav", ...more }, stopped)).says(),
      [1, 1, []],
      "it's stopped on something else",
    );
});

test("answering a question settles its request at the press, while the answer is still on its way", async () => {
  const at = Date.now() - 60_000,
    home = tempFolder("side-asks-"),
    dir = `${home}/${ACTIVITY_DIR}`,
    asked = new Date(at).toISOString();
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    `${dir}/${dayOf(at)}.jsonl`,
    `${JSON.stringify({ id: "ask-2", at: asked, asked, ask: "needs-you", title: "Push the nav", questions: ["41"] })}\n`,
  );
  const { side, tick, cx } = await part("inbox", {
    home,
    exec: () => new Promise(() => {}),
    readTextFile: async (path) =>
      path.endsWith("board.md")
        ? "## Needs you\n\n- 41. nav: push it? (a, pick: yes / b: no)\n"
        : readFileSync(path, "utf8"),
  });
  await until(() => side.inbox.heard && side.inbox.asks.length);
  tick();
  const says = () => {
    const { open, requests } = side.inbox.forHome();
    return [open, requests.length];
  };
  assert.deepEqual(says(), [1, 0]);
  find(side.render(cx), "question-row-41").handlers.on_click({}, cx);
  for (const id of ["choice-41-a", "send-41"]) find(side.render(cx), id).handlers.on_click({}, cx);
  assert.deepEqual(says(), [0, 0]);
});

test("a request whose question you answered doesn't need you again while you change that answer", async () => {
  const at = Date.now() - 60_000,
    home = tempFolder("side-asks-"),
    asked = new Date(at).toISOString();
  mkdirSync(`${home}/${ACTIVITY_DIR}`, { recursive: true });
  writeFileSync(
    `${home}/${ACTIVITY_DIR}/${dayOf(at)}.jsonl`,
    `${JSON.stringify({ id: "ask-2", at: asked, asked, ask: "needs-you", title: "Push the nav", questions: ["41"] })}\n`,
  );
  const { side, tick, cx } = await part("inbox", {
    home,
    exec: () => new Promise(() => {}),
    readTextFile: async (path) =>
      path.endsWith("board.md")
        ? "## Needs you\n\n- 41. nav: push it? (a, pick: yes / b: no)\n"
        : readFileSync(path, "utf8"),
  });
  await until(() => side.inbox.heard && side.inbox.asks.length);
  tick();
  const { answering } = side.inbox,
    [group] = side.inbox.answers().groups,
    says = () => {
      const { open, requests } = side.inbox.forHome();
      return [open, requests.length];
    };
  answering.keep(group.asks[0], { pick: "a", sent: Date.now() });
  assert.deepEqual(says(), [0, 0]);
  side.inbox.openAsk({ group, ask: group.asks[0] }, cx);
  assert.deepEqual(says(), [0, 0], "open to be changed");
  find(side.render(cx), "choice-41-b").handlers.on_click({}, cx);
  assert.equal(answering.stands(group, group.asks[0]), true);
  assert.deepEqual(says(), [0, 0], "with another pick that hasn't gone");
});

test("Home hears that the last thing was dealt with at once, not at its next second", async () => {
  const { side, tick } = await part("inbox", {
    files: { "board.md": "## Needs you\n\n- 41. nav: push it? (a, pick: yes / b: no)\n" },
  });
  tick();
  const before = homeData(NEEDS);
  assert.equal(before.open, 1);
  side.inbox.forHome = () => ({ open: 0, quiet: { kind: "clear" }, items: [] });
  side.inbox.turned();
  assert.equal(homeData(NEEDS).open, 0);
});

test("who's stuck until you answer changes with the count, not a second after it", async () => {
  const { LEAVE } = await loadMod("../shared/leave.js"),
    { side, cx, tick } = await part("inbox", {
      files: {
        "board.md":
          "## Needs you\n\n- 41. nav: push it? (a, pick: yes / b: no)\n- 42. tabs: which one? (a, pick: big / b: small)\n",
      },
      terminals: [{ ...hq, status: "done" }, worker("nav", { status: "idle" }), worker("tabs", { status: "idle" })],
    }),
    due = [];
  cx.timer.after = (ms, then) => ms || due.push(then); // Nothing that takes any time.
  const draw = () => {
      const drawn = side.render(cx);
      for (const then of due.splice(0)) then(cx);
      return drawn;
    },
    press = (id) => find(side.render(cx), id).handlers.on_click({}, cx),
    says = () => [side.inbox.answers().waiting.length, saidOf(LEAVE).stops.map(({ name }) => name)];
  tick();
  draw();
  assert.deepEqual(says(), [2, ["nav", "tabs"]]);
  for (const id of ["question-row-41", "choice-41-a", "send-41"]) {
    press(id);
    await new Promise(setImmediate);
  }
  draw();
  assert.deepEqual(says(), [1, ["tabs"]]);
});

test("an agent at work is told to Home alone, since a write to the shared state draws every panel", async () => {
  const { side, tick } = await part("inbox", { files: { "board.md": "## Needs you\n" } });
  let open = 1;
  side.inbox.forHome = () => ({ open, quiet: null, items: [] });
  tick();
  assert.equal(host.state.shared[NEEDS], undefined, "not even the first is written by itself");
  saveKept(true);
  const kept = host.state.shared[NEEDS];
  assert.equal(kept.open, 1, "it goes in the shared state with what else is kept, for a Home that opens with Herdr");
  open = 2;
  tick();
  assert.equal(homeData(NEEDS).open, 2);
  assert.equal(host.state.shared[NEEDS], kept);
  tick(61_000);
  saveKept(true);
  assert.equal(host.state.shared[NEEDS].open, 2, "and once a minute after that");
});

test("an unchanged Inbox stays fresh without a save of its own while the window is away", async () => {
  const { HomeShare } = await loadMod("tc-side/home.js"),
    { side } = await crowdedInbox(),
    share = new HomeShare(NEEDS, () => side.inbox.forHome(), { shown: () => true }),
    tick = (ms = 61_000) => {
      goOn(ms);
      share.tick();
    };
  saveKept(true);
  share.tick();
  saveKept(true);
  const first = host.state.shared[NEEDS];
  host.state.window.active = false;
  let writes = 0;
  for (let minute = 1; minute <= 4; minute++) {
    const at = homeData(NEEDS).at;
    tick();
    assert.ok(homeData(NEEDS).at > at, "the open page hears from the sidebar");
    goOn(21_000);
    const before = host.state.shared[NEEDS];
    saveKept();
    if (host.state.shared[NEEDS] !== before) writes++;
  }
  assert.equal(writes, 0);
  const updated = await loadMod("../shared/tell.js");
  updated.saveKept();
  assert.equal(host.state.shared[NEEDS], first, "a panel update keeps the refresh waiting");
  updated.saveKept(true);
  assert.equal(host.state.shared[NEEDS].at, homeData(NEEDS).at, "the next start gets the latest time");
  tick();
  tellKept("test.place", 7);
  goOn(21_000);
  saveKept();
  assert.equal(host.state.shared["test.place"], 7);
  assert.equal(host.state.shared[NEEDS].at, homeData(NEEDS).at, "it goes with another save too");
  tick();
  const heard = Date.now();
  side.inbox.answering.heard(heard);
  tick(1500);
  assert.equal(homeData(NEEDS).heard, heard);
  assert.equal(host.state.shared[NEEDS].heard, first.heard);
  tick();
  tick();
  saveKept();
  assert.equal(host.state.shared[NEEDS].heard, heard, "a real change still goes out after another refresh");
});

test("the page buttons are drawn as what waits on a page changes, without a write that draws every panel", async () => {
  const { sayNews, sayStuck, sayUnread } = await loadMod("../shared/page-buttons.js"),
    { cx } = await part("top");
  let drawn = 0;
  cx.notify = () => drawn++;
  sayUnread(3);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([drawn, saidOf("tc.docs.unread"), host.state.shared["tc.docs.unread"]], [1, 3, undefined]);
  for (const say of [() => sayStuck(1), () => sayNews(true), () => sayStuck(1)]) {
    say();
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(drawn, 3, "and only as it changes");
});

test("a look at the Inbox works out what sessions wait on you for once, and what was told last is still read as that", async () => {
  const { YOURS } = await loadMod("../shared/work-states.js"),
    { inDraw, read } = await import("../../shared/one-read.js"), // The copy the Inbox has.
    { side } = await part("inbox", {
      workers: [worker("nav", { status: "blocked" })],
      shared: { [YOURS]: { nav: "told" } },
    }),
    { inbox } = side;
  let times = 0;
  const now = inbox.yoursNow;
  inbox.yoursNow = function () {
    times++;
    return now.call(this);
  };
  inDraw(() => {
    const one = inbox.forYou();
    assert.equal(inbox.forYou(), one);
    assert.deepEqual(read(YOURS), { nav: "told" });
  });
  assert.equal(times, 1);
});

test("Home hears in the same look when a session asks you something in its chat, and when you've answered it", async () => {
  const { side, tick } = await part("inbox", {
    workers: [worker("nav", { status: "done", turn: 3, parent: null })], // HQ reads the ends of its own.
    agents: [
      { address: "nav", status: "done", pane: "p1", tab: "t1", space: "s1", title: "", program: claude, seq: 1 },
    ],
    files: { "board.md": "## Needs you\n\n## Workers\n" },
  });
  let says = null;
  side.inbox.split.asks = () => says;
  const open = () => homeData(NEEDS).open;
  tick();
  assert.equal(open(), 0);
  says = "Ship it?";
  tick();
  assert.equal(open(), 1);
  says = null;
  tick();
  assert.equal(open(), 0);
});

test("whether you can go is told without a write, which draws every panel, and wakes only a list that shows it", async () => {
  const { LEAVE } = await loadMod("../shared/leave.js"),
    { side, tick } = await part("inbox", {
      files: { "board.md": "## Needs you\n" },
      shared: { [LEAVE]: { fact: null, clear: false, stops: [] } }, // From the last run.
    });
  side.inbox.forLeave = () => ({ fact: null, clear: true, stops: [{ name: "nav" }] });
  tick();
  assert.deepEqual(saidOf(LEAVE).stops, [{ name: "nav" }]);
  assert.deepEqual(host.state.shared[LEAVE].stops, []);

  const { side: agents, cx } = await part("agents");
  let drawn = 0;
  await until(() => agents.sections.log.ready);
  cx.notify = () => drawn++;
  agents.render(cx);
  drawn = 0;
  side.inbox.forLeave = () => ({ fact: null, clear: false, stops: [{ name: "menu" }] });
  tick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([saidOf(LEAVE).stops, drawn], [[{ name: "menu" }], 0], "no row of HQ's, so it isn't on it");

  const withHq = await part("agents", {
    terminals: [{ ...hq, status: "done", turn: 4 }],
    agents: [{ address: "hq", status: "done", pane: "p1", tab: "t1", space: "s1", title: "", program: claude, seq: 1 }],
  });
  await until(() => withHq.side.sections.log.ready);
  withHq.side.render(withHq.cx);
  const uses = [withHq.side.motion.used, ...(withHq.side.motion.within?.values() ?? [])];
  assert.ok(
    uses.some((used) => used.has(LEAVE)),
    "a list with HQ in it is woken for it",
  );
});

for (const state of ["folded", "open", "stale"]) {
  test(`at rest the ${state} Agents list doesn't keep asking to draw HQ's advice`, async (t) => {
    const { LEAVE } = await loadMod("../shared/leave.js");
    const { cx, side, quarter } = await part("agents", {
      terminals: [{ ...hq, status: "done", turn: 4 }],
    });
    await until(() => side.sections.log.ready);
    let now = Date.now(),
      draws = 0;
    t.mock.method(Date, "now", () => now);
    const at = now / 1000 - (state === "stale" ? 400 : 0);
    tellKept(LEAVE, { clear: true, fact: { hq: "hq", busy: {}, after: null, at } }, true);
    side.render(cx);
    assert.ok(side.agents.leaveDrawn);
    quarter();
    side.render(cx);
    quarter();
    if (state === "folded") {
      side.fold(cx);
      side.render(cx);
      assert.ok(side.folded());
      tellKept(LEAVE, { clear: false, stops: [{ name: "nav" }] }, true);
    }
    cx.notify = () => draws++;
    for (let i = 0; i < 240; i++) {
      now += 250;
      const before = draws;
      quarter();
      if (draws !== before) side.render(cx);
    }
    assert.equal(draws, 0);
  });
}

test("only HQ's autopilot file turns the advice on and off, and a new block replaces it", async () => {
  const { LEAVE, leaveOf, leaveWords } = await loadMod("../shared/leave.js");
  const now = Date.now(),
    files = {
      "board.md": "## Needs you\n\n## Workers\n",
      "can-go.json": JSON.stringify({
        hq: "hq",
        at: now / 1000,
        busy: { nav: 0 },
        sleeps: true,
        next: {
          at: now / 1000 - 60,
          until: now / 1000 + 1740,
          address: "nav",
          what: "quick reactions in Docs",
          when: "in half an hour or so",
          why: "Review is next.",
        },
      }),
    };
  const nav = worker("nav", { turn: 0, status: "working" });
  const { side, cx, tick } = await part("inbox", { files, terminals: [{ ...hq, status: "done", turn: 1 }, nav] });
  const read = async () => {
    await side.inbox.load(cx);
    tick();
    const words = leaveWords(leaveOf(saidOf(LEAVE)));
    return `${words.lead} ${words.rest}`;
  };
  assert.equal(await read(), "You can go. Next to see: quick reactions in Docs, in half an hour or so.");
  files.autopilot = "started";
  await side.inbox.load(cx);
  assert.equal(saidOf(LEAVE).away, true, "a change to the mode alone wakes both views");
  const plain = JSON.parse(files["can-go.json"]);
  delete plain.next;
  files["can-go.json"] = JSON.stringify(plain);
  await side.inbox.load(cx);
  assert.equal(saidOf(LEAVE).fact.next, undefined, "clearing a note does not wait for a board change");
  assert.match(await read(), /^Working without you\./);
  delete files.autopilot;
  assert.match(await read(), /^You can go\./);
  const clear = files["board.md"];
  files["board.md"] = "## Needs you\n- 10. nav: which menu? (a, pick: sections / b: list).\n";
  await side.inbox.load(cx);
  assert.equal(leaveOf(saidOf(LEAVE)), null, "a new question withdraws the advice on this read");
  files["board.md"] = clear;
  Object.assign(nav, { status: "blocked", status_ms: now - 7 * 60000 });
  assert.match(await read(), /^Stay a minute\..*7 minutes/);
});

test("HQ's row and Home say you can go from HQ's file, and stay while a session waits on an answer", async () => {
  const { LEAVE, leaveOf } = await loadMod("../shared/leave.js"),
    at = Date.now(),
    clear = "## Needs you\n\n## Workers\n",
    fact = JSON.stringify({ at: at / 1000, hq: "hq", after: null, busy: { nav: 0 }, sleeps: true });
  const lead = { ...hq, status: "done", turn: 4 },
    row = [
      {
        address: "hq",
        status: "done",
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
    ];
  const said = async (files, status, more = {}) => {
    const report = more.says && { app: "claude-code", state: status, msg: more.says },
      terminals = [lead, worker("nav", { status, turn: status === "working" ? 0 : 1, ...(report && { report }) })],
      inbox = await part("inbox", { files, terminals, ...more });
    await inbox.tick();
    const leave = saidOf(LEAVE),
      { side, cx } = await part("agents", {
        terminals,
        agents: row,
        shared: { [LEAVE]: leave },
        window: { platform: "windows" },
      });
    return [leaveOf(leave), text(find(side.render(cx), "hq-leave") ?? "")];
  };
  assert.deepEqual(await said({ "board.md": clear, "can-go.json": fact }, "working"), [
    { go: true, names: ["Nav"], sleeps: true },
    "You can go.Nav finishes alone.",
  ]);
  assert.deepEqual(await said({ "board.md": clear }, "working"), [null, ""], "HQ wrote nothing");
  const asks = {
    "board.md": "## Needs you\n- 10. nav: which menu? (a, pick: sections / b: list). In ~/docs/nav/plan.md.\n",
    "nav/plan.md": "# Nav",
    "can-go.json": fact,
  };
  assert.deepEqual(await said(asks, "idle"), [
    { go: false, names: ["Nav"], number: "10" },
    "Stay a minute.Nav is stuck until you answer 10.",
  ]);
  const two = {
    ...asks,
    "board.md": asks["board.md"].replace(
      "plan.md.\n",
      "plan.md.\n- 11. nav: which size? (a, pick: small / b: big). In ~/docs/nav/plan.md.\n",
    ),
  };
  assert.deepEqual(
    await said(two, "idle"),
    [{ go: false, names: ["Nav"], number: null }, "Stay a minute.Nav is stuck until you answer."],
    "either answer alone leaves it stuck",
  );
  assert.deepEqual(await said(asks, "working"), [null, ""], "it has other work meanwhile");
  const stopped = (says) => said({ "board.md": clear, "can-go.json": fact }, "error", { says });
  assert.equal(
    (await stopped("API Error: Connection lost mid-response."))[1],
    "Stay a minute.Nav is stuck until you answer.",
  );
  assert.deepEqual(
    await stopped("You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)"),
    [null, ""],
    "nothing you say gets it past its limit",
  );
});

test("a question's picture is under it in the Inbox, opens big beside the sidebar with the question open, and goes once that's answered", async () => {
  const path = "/fake/home/docs/nav/plan.md",
    key = "~/docs/nav/plan.md",
    options = [
      { letter: "a", label: "Sections", recommended: true, why: "" },
      { letter: "b", label: "List", why: "" },
    ];
  const asks = [
    {
      key,
      path,
      title: "Nav",
      at: 1,
      asked: Date.now(),
      needs: true,
      whole: true,
      to: { address: "hq", name: "hq" },
      questions: [
        {
          key: "q10",
          id: "10",
          title: "Which menu?",
          options,
          picture: { file: "/fake/home/docs/nav/two.png", index: 3, at: 1 },
        },
      ],
    },
  ];
  const { side, cx, tick } = await part("inbox", {
    files: {
      "board.md": "## Needs you\n- 10. nav: which menu? (a, pick: sections / b: list). In ~/docs/nav/plan.md.\n",
      "nav/plan.md": "# Nav",
    },
    focused: { tab: "t9", pane: "p9" },
    shared: { "tc.docs.shows": { t9: "home" }, "tc.docs.questions": asks },
  });
  const { inbox } = side,
    starts = (id) => findAll(side.render(cx), (n) => n.elementId?.startsWith(id))[0] ?? null;
  inbox.pictures.known.set("/fake/home/docs/nav/two.png", {
    at: 1,
    path: "ask-images/two.png",
    size: { width: 2000, height: 900 },
  });
  const row = () => starts("ask-picture-"),
    press = (el) => el.handlers.on_click({}, cx);
  const { sayUnsent, takesKeys, bigPicture, goesOnAs } = await loadMod("../shared/ask-picture.js");
  assert.equal(row(), null, "not while it's closed");
  press(starts("question-row-"));
  assert.ok(row());
  const room = () =>
      findAll(side.render(cx), (n) => /ask-picture-/.test(n.elementId ?? "")).map((n) => style(n, "h"))[0],
    known = inbox.pictures.known.get("/fake/home/docs/nav/two.png"),
    itsRoom = room();
  delete known.path;
  assert.equal(room(), itsRoom, "its room is there while its small copy is made");
  known.gone = true;
  assert.equal(room(), undefined, "and none for one that's gone");
  delete known.gone;
  known.path = "ask-images/two.png";
  inbox.pictures.known.get("/fake/home/docs/nav/two.png").light = "ask-images/two-light.png";
  const was = theme(),
    drawnIn = (background, foreground) => {
      host.state.theme = new Proxy(was, { get: (_t, name) => ({ background, foreground })[name] ?? was[name] });
      return findAll(row(), (n) => n.kind === "image").map((n) => n.arg);
    };
  assert.deepEqual(drawnIn("#100f0f", "#e6e4d9"), ["ask-images/two.png"]);
  assert.deepEqual(drawnIn("#faf9f7", "#100f0f"), ["ask-images/two-light.png"], "it follows the theme");
  host.state.theme = was;
  const { HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    { tell } = await loadMod("../shared/tell.js"),
    [onHome] = inbox.forHome().items.filter(({ kind }) => kind === "question");
  assert.equal(onHome.picture.index, 3);
  inbox.answering.opened = null;
  tell(HOME_ANSWERS, [{ id: onHome.id, show: true, picture: 3, at: Date.now() }]);
  inbox.fromHome(cx);
  const opened = inbox.answering.opened;
  assert.ok(opened && bigPicture() === opened, "a press on it on Home opens it big with its question here");
  press(row());
  assert.equal(bigPicture(), null, "and a press here closes it");
  host.ran.length = 0;
  host.state.closed = undefined;
  press(row());
  const [, spec] = host.ran.find(([name]) => name === "openOverlay");
  assert.deepEqual([spec.props.doc, spec.props.index, host.state.closed], [{ key }, 3, undefined]);
  tick();
  assert.equal(host.state.closed, undefined, "it stays while the question is open");
  host.state.shared["tc.docs.questions"] = [];
  inbox.answering.opened = "gone";
  inbox.beside.id = "gone";
  goesOnAs("gone");
  tick();
  assert.ok(host.state.closed, "and goes with one that's no longer asked");
  host.state.shared["tc.docs.questions"] = asks;
  host.state.closed = undefined;
  inbox.answering.opened = null;
  press(starts("question-row-"));
  press(row());
  sayUnsent(true);
  inbox.answering.opened = null;
  tick();
  assert.equal(host.state.closed, undefined, "nor while a comment on it waits to be sent");
  assert.equal(takesKeys(), true, "which it has the keyboard for");
  sayUnsent(false);
  tick();
  assert.deepEqual([bigPicture(), host.ran.at(-1)], [null, ["pane.focus", { pane: "p9" }]]);
  // In the folded sidebar's card, which has the keyboard again only where you still are.
  let focuses = 0;
  inbox.card.handle = {
    focus: () => {
      focuses++;
    },
    is_focused: () => false,
  };
  const again = () => {
    inbox.answering.opened = opened;
    inbox.card.open = true;
    inbox.beside = { id: null, tab: "t9", file: "" };
  };
  again();
  tick();
  assert.deepEqual([focuses, inbox.card.open], [1, true]);
  const { shutForPaste, showPicture, shutPicture } = await loadMod("../shared/ask-picture.js");
  again();
  showPicture("hq 7", { left: 392 }, { doc: { key: "k" }, index: 1 });
  shutForPaste();
  tick();
  assert.deepEqual([focuses, inbox.card.open], [1, false], "nor after a paste, which took it to the chat");
  showPicture("hq 7", { left: 392 }, { doc: { key: "k" }, index: 1 });
  shutPicture(false);
  again();
  host.state.focused = { tab: "t2", pane: "p2" };
  tick();
  assert.deepEqual([focuses, inbox.card.open], [1, false]);
});

test("with two projects on the go the Inbox says whose each row is, and with one shown it keeps the rest a press away and still counts them", async () => {
  const workers = [
    worker("docs", { status: "blocked" }),
    worker("export", { status: "blocked", cwd: "/code/billing" }),
  ];
  const folder = (main, branch) => ({ checkout: main, main, repo: `${main}/.git`, branch, ahead: 0, made: [] }),
    found = {
      folders: { "/code/docs": folder("/code/app", "docs"), "/code/billing": folder("/code/billing", "export") },
      repos: {},
    };
  const board =
    "## Needs you\n- 10. export: which date? (a, pick: today / b: none)\n- 11. docs: which menu? (a, pick: sections / b: list)\n";
  const state = { workers, files: { "board.md": board }, localStorage: { pipeline: JSON.stringify(found) } };
  const agents = await part("agents", state);
  agents.side.sections.log.ready = true;
  agents.tick();
  const known = host.state.shared["tc.projects"];
  assert.deepEqual(
    [known.active, known.of],
    [["app", "billing"], { docs: "app", export: "billing" }],
    "worked out from each session's folder",
  );
  const inbox = async (only) => {
    const its = await part("inbox", {
      ...state,
      shared: { "tc.docs.shows": { t9: "home" }, "tc.projects": known, "tc.projects.only": only },
    });
    its.tick();
    return { ...its, words: () => text(its.side.render(its.cx)).replaceAll("\u00a0", " ") };
  };
  const all = await inbox(null);
  assert.match(all.words(), /Export in billing/);
  assert.match(all.words(), /Docs in app/);
  assert.deepEqual(
    homeData(NEEDS)
      .items.map(({ project }) => project)
      .sort(),
    ["app", "app", "billing", "billing"],
  );
  const { side, cx, words } = await inbox("app");
  assert.match(words(), /Which menu/);
  assert.doesNotMatch(words(), /Which date/);
  assert.equal(text(find(side.render(cx), "inbox-elsewhere")), "2 more in billing");
  assert.equal(homeData(NEEDS).open, 4, "all that waits still counts");
  host.state.shared["tc.projects"] = { ...known, names: { ...known.names, menu: "app", dates: "billing" } };
  side.inbox.asks = ["menu", "dates", "hq"].map((by, i) => ({
    id: `ask-${i}`,
    number: i,
    stands: "needs-you",
    title: "Read it",
    more: "",
    by,
    links: [],
    at: 1,
  }));
  assert.deepEqual(
    [0, 1, 2].filter((n) => find(side.render(cx), `request-${n}-row`)),
    [0],
    "those Home lists",
  );
  assert.equal(text(find(side.render(cx), "inbox-elsewhere")), "4 more in billing and Everyday");
  side.inbox.asks = [];
  find(side.render(cx), "inbox-elsewhere").handlers.on_click({}, cx);
  assert.equal(host.state.shared["tc.projects.only"], null);
  assert.match(words(), /Which date/);
});

// What a draw copies once a row, where two places may each ask: Herdr copies a shared value whole each time it's asked for, and cuts a draw off at about 50ms.
// The clock stands still for it, since one-read.js lets go after 40ms, which a busy PC can take.
function copiedAgain(t, { side, cx }, work = () => side.render(cx)) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const asked = new Map();
  host.state.shared = new Proxy(host.state.shared, {
    get: (all, key) => {
      asked.set(key, (asked.get(key) ?? 0) + 1);
      return all[key];
    },
  });
  const drawn = work();
  return { drawn, again: [...asked].filter(([, times]) => times > 2) };
}
async function crowdedInbox() {
  const at = Date.now(),
    ids = Array.from({ length: 17 }, (_, i) => 50 + i),
    board = ids.map(
      (id) => `- ${id}. docs: which words? (a, pick: short / b: long). In ~/docs/banner-${id}/plan.md.\n`,
    );
  const inbox = await part("inbox", {
    workers: [worker("docs", { status: "blocked" })],
    files: { "board.md": `## Needs you\n${board.join("")}`, "plan.md": "# Banner" },
    shared: {
      "tc.docs.shows": { t9: "home" },
      "tc.docs.needs": ids.map((id) => ({
        path: `/fake/home/docs/banner-${id}/plan.md`,
        title: `Banner ${id}`,
        ask: "pick the words",
        at,
      })),
      "tc.docs.questions": [],
    },
  });
  inbox.tick();
  return inbox;
}
test("a crowded Inbox doesn't copy a shared list again for each row", async (t) => {
  const { drawn, again } = copiedAgain(t, await crowdedInbox());
  assert.equal(text(drawn).match(/Which words/g).length, 17);
  assert.deepEqual(again, []);
});
test("what the Inbox shares each second doesn't copy a shared list again for each question", async (t) => {
  const { HomeShare, MarkShare } = await loadMod("tc-side/home.js"),
    inbox = await crowdedInbox(),
    { again } = copiedAgain(t, inbox, () => {
      for (const what of ["forLeave", "forYou"]) {
        t.mock.timers.tick(1000);
        new MarkShare(() => inbox.side.inbox[what](), `test.${what}`).tick();
        assert.ok(host.state.shared[`test.${what}`], `${what} was shared`);
      }
      t.mock.timers.tick(1000);
      new HomeShare("test.home", () => inbox.side.inbox.forHome()).tick();
      assert.ok(saidOf("test.home"), "Home's was told");
    });
  assert.deepEqual(
    again.filter(([, times]) => times >= 17),
    [],
  );
});
test("a page that comes back after a while hears what's shared again, though nothing in it changed", async () => {
  const { HomeShare } = await loadMod("tc-side/home.js"),
    { hear } = await loadMod("../shared/tell.js"),
    settle = () => new Promise((resolve) => setImmediate(resolve));
  let shown = true,
    heard = 0;
  const share = new HomeShare("test.back", () => ({ asks: [] }), { shown: () => shown, keeps: false }),
    ticks = async (at) => {
      share.tick(at);
      await settle();
    };
  hear(heldView(), { spawn: (run) => run({}) }, ["test.back"], () => heard++);
  await ticks(10_000);
  await ticks(12_000);
  assert.equal(heard, 1);
  shown = false;
  await ticks(100_000);
  shown = true;
  await ticks(300_000);
  assert.equal(heard, 2);
});
test("what Home shows is shared for a question on its own page in Docs too, and ahead of a page that's about to open", async () => {
  const { HomeShare } = await loadMod("tc-side/home.js"),
    { tell, told } = await loadMod("../shared/tell.js"),
    { ASKING } = await loadMod("../shared/home-data.js"),
    share = new HomeShare("test.asking", () => ({ items: [] }));
  const shows = saidNow["tc.docs.shows"];
  saidNow["tc.docs.shows"] = { t9: "docs" };
  tell(ASKING, { p9: Date.now() - 10 * 60_000 });
  share.tick(10_000);
  assert.equal(told("test.asking"), undefined, "a doc has no use for it, and that page closed long ago");
  tell(ASKING, { p9: Date.now() });
  share.tick(20_000);
  assert.equal(told("test.asking").at, 20_000);
  tell(ASKING, {});
  share.tick(90_000);
  assert.equal(told("test.asking").at, 20_000);
  share.tick(90_000, true, true);
  assert.equal(told("test.asking").at, 90_000);
  saidNow["tc.docs.shows"] = shows;
});
test("the Inbox and Spaces aren't drawn again as the list of agents draws itself, only as it leaves them another height", async () => {
  const { side, cx } = await part("lists"),
    told = [];
  cx.timer.after = (_ms, run) => void run(cx);
  cx.notify = (one) => told.push(one);
  const draw = () => {
    told.length = 0;
    side.render(cx);
    return told.filter((one) => side.over.includes(one)).length;
  };
  draw();
  assert.equal(draw(), 0, "as when the pointer goes over a heading");
  side.split.total = 555;
  assert.equal(draw(), 2);
  assert.equal(draw(), 0);
});

test("what no page shows is told without drawing Home, and what one shows draws it", async () => {
  const { HomeShare } = await loadMod("tc-side/home.js"),
    { news, told } = await loadMod("../shared/tell.js");
  let agent = { name: "nav", context: 41 };
  const share = new HomeShare("test.quiet", () => ({ agents: [agent] }), {
      shown: () => true,
      keeps: false,
      shows: ({ agents }) => agents.map(({ name }) => name).join(),
    }),
    from = news();
  share.tick(10_000);
  assert.equal(news(), from + 1);
  agent = { name: "nav", context: 42 };
  share.tick(12_000);
  assert.deepEqual([news(), told("test.quiet").agents[0].context], [from + 1, 42]);
  agent = { name: "menu", context: 42 };
  share.tick(14_000);
  assert.equal(news(), from + 2);
});
test("what only an agent's opened card has doesn't draw Home, unless it asks you with it", async () => {
  const { onHome } = await loadMod("../shared/home-data.js"),
    nav = { address: "nav", state: "working", says: "On it", time: "3m", holds: [], work: [], context: null, did: [] },
    drawsFor = (more, was = nav) =>
      JSON.stringify(onHome({ agents: [was] })) !== JSON.stringify(onHome({ agents: [{ ...was, ...more }] }));
  for (const more of [
    { time: "4m" },
    { group: "blocked" },
    { context: { percent: 40 } },
    { did: ["a"] },
    { holds: ["+2"], work: [{}] },
    { says: "Next" },
  ])
    assert.equal(drawsFor(more), false, Object.keys(more).join());
  for (const more of [{ state: "done" }, { needs: true }, { steps: [] }, { doc: { path: "a" } }])
    assert.equal(drawsFor(more), true, Object.keys(more).join());
  assert.equal(
    drawsFor({ holds: ["+2"] }, { ...nav, state: "blocked" }),
    true,
    "its card at the top says what it holds",
  );
  assert.equal(drawsFor({ says: "Which one?" }, { ...nav, state: "blocked" }), true, "and what it asks");
  assert.equal(onHome(null), null);
});
test("a long list of agents doesn't copy a shared list again for each session", async (t) => {
  const workers = Array.from({ length: 24 }, (_, i) =>
    worker(`docs-${i}`, { status: ["blocked", "working", "done", "idle"][i % 4] }),
  );
  const agents = await part("agents", { workers });
  agents.tick();
  const { drawn, again } = copiedAgain(t, agents);
  assert.match(text(drawn), /docs-20/);
  assert.deepEqual(again, []);
});
test("what a tab's card or a session's window shows is told to that alone, not written where it draws every panel", async () => {
  const { MarkShare } = await loadMod("tc-side/home.js"),
    { hear, news, told } = await loadMod("../shared/tell.js"),
    settle = () => new Promise((resolve) => setImmediate(resolve));
  let says = "Reading",
    heard = 0;
  const share = new MarkShare(
    () => [{ address: "k1", says }],
    "test.card",
    () => true,
    { tells: true },
  );
  hear(heldView(), { spawn: (run) => run({}) }, ["test.card"], () => heard++);
  const was = news();
  for (const [at, now] of [
    [1000, "Reading"],
    [2000, "Reading"],
    [3000, "Testing"],
  ]) {
    says = now;
    share.tick(at);
    await settle();
  }
  assert.equal(heard, 2, "once for each change");
  assert.equal(told("test.card")[0].says, "Testing");
  assert.equal(host.state.shared["test.card"], undefined);
  assert.equal(news(), was, "Home isn't drawn for it");
});
test("the sidebar tells what a tab's card and a session's window ask for, and only while they ask", async () => {
  const { TAB_AGENTS, TAB_ASKS } = await loadMod("../shared/home-data.js"),
    { SESSION_FACTS, SESSION_SHOWN } = await loadMod("../shared/session-window.js"),
    { tell, told } = await loadMod("../shared/tell.js"),
    { tick } = await part("agents", { workers: [worker("nav", { status: "working" })] }),
    names = (key) => told(key)?.map(({ address }) => address);
  tick();
  assert.deepEqual([names(TAB_AGENTS), names(SESSION_FACTS)], [undefined, undefined]);
  tell(TAB_ASKS, true);
  tell(SESSION_SHOWN, { terminal: "nav", at: Date.now() + 60_000 }); // Shown until long after these ticks.
  tick();
  assert.deepEqual([names(TAB_AGENTS), names(SESSION_FACTS)], [["nav"], ["nav"]]);
  assert.deepEqual([host.state.shared[TAB_AGENTS], host.state.shared[SESSION_FACTS]], [undefined, undefined]);
});

test("the pages' buttons say how many sessions need you, as their page does, and keep the last run's marks until that's known", async () => {
  const { NEWS, STUCK } = await loadMod("../shared/page-buttons.js"),
    { side, tick } = await part("agents", {
      workers: [worker("nav", { status: "blocked" }), worker("csv", { status: "working" })],
    }),
    { log } = side.sections;
  tellKept(NEWS, 1);
  tellKept(STUCK, 4);
  log.ready = false;
  side.countedAt = 0;
  side.sayCounts();
  assert.equal(saidOf(NEWS), 1, "the log isn't read yet");
  log.ready = true;
  log.entries = [];
  side.countedAt = 0;
  tick();
  side.countedAt = 0;
  side.sayCounts();
  assert.deepEqual([saidOf(NEWS), saidOf(STUCK)], [0, side.agentsSays(true).needs]);
  assert.equal(saidOf(STUCK), 1);
  host.state.terminals = host.state.terminals.filter(({ name }) => name !== "nav");
  side.countedAt = 0;
  side.sayCounts();
  assert.equal(saidOf(STUCK), 0, "and none once nobody does");
});

test("the facts of an agent stopped on a prompt, which change each second, draw no other panel", async () => {
  const { STOPPED } = await loadMod("../shared/home-data.js"),
    { told } = await loadMod("../shared/tell.js"),
    { tick } = await part("agents", {
      workers: [worker("nav", { status: "blocked" }), worker("csv", { status: "working" })],
    });
  tick();
  assert.deepEqual(
    told(STOPPED)?.map(({ address }) => address),
    ["nav"],
  );
  assert.equal(host.state.shared[STOPPED], undefined);
});

test("the Inbox's card on a stopped agent says what the sidebar tells of it, and only with that card up is it drawn for it", async () => {
  const { STOPPED } = await loadMod("../shared/home-data.js"),
    { tell, wake } = await loadMod("../shared/tell.js"),
    { side, cx } = await part("inbox", {
      workers: [worker("nav", { status: "blocked" }), worker("csv", { status: "blocked" })],
      files: { "board.md": "## Needs you\n" },
    });
  const { cards } = side.inbox;
  await until(() => side.inbox.heard && side.inbox.knows); // Two that read by themselves, and each asks for a draw once it has.
  let drawn = 0;
  cx.notify = () => drawn++;
  const says = async (on, task) => {
    cards.on = on;
    drawn = 0;
    tell(STOPPED, [{ address: "nav", name: "nav", state: "blocked", task }], { quiet: true });
    wake(STOPPED);
    await new Promise((resolve) => setImmediate(resolve));
    return drawn;
  };
  assert.deepEqual([await says(null, "Trim it"), await says("question-9", "Trim the menu")], [0, 0]);
  assert.equal(await says("stopped-nav", "Trim the footer"), 1);
  side.render(cx); // Which reads the sessions its rows go by.
  Object.assign(cards, { on: "stopped-nav", warm: true });
  const agent = { address: "nav", name: "nav", says: "Push it?", app: claude };
  assert.match(text(side.inbox.stoppedRow(theme(), agent)), /Trim the footer/);
});

// A question that a doc asks, and HQ's line for it.
const MENU = "/fake/home/docs/nav/plan.md",
  menuAsked = {
    "tc.docs.shows": { t9: "home" },
    "tc.docs.needs": [{ path: MENU, title: "Nav plan", ask: "20", at: Date.now(), asked: Date.now() }],
    "tc.docs.questions": [
      {
        key: "~/docs/nav/plan.md",
        path: MENU,
        title: "Nav plan",
        at: Date.now(),
        asked: Date.now(),
        needs: true,
        whole: true,
        to: { address: "nav", name: "nav" },
        questions: [
          {
            key: "k20",
            id: "20",
            title: "Which menu?",
            options: [
              { letter: "a", label: "Sections", recommended: true },
              { letter: "b", label: "List" },
            ],
          },
        ],
      },
    ],
  },
  MENU_LINE = "## Needs you\n- **20.** nav: which menu? a (pick) sections, tidy / b list. See ~/docs/nav/plan.md\n";
const asksOf = () =>
  homeData(NEEDS)
    .items.filter(({ kind }) => kind === "question")
    .map(({ number }) => number);

test("facts that only come in another order aren't written again, which would draw every panel", async () => {
  const { MarkShare } = await loadMod("tc-side/home.js");
  let facts = { app: "a", api: "b" };
  host.state.shared = {};
  const share = new MarkShare(() => facts, "test.order");
  share.tick(1000);
  const written = host.state.shared["test.order"];
  facts = { api: "b", app: "a", gone: undefined };
  share.tick(9000);
  assert.equal(host.state.shared["test.order"], written);
  facts = { api: "c", app: "a" };
  share.tick(18000);
  assert.equal(host.state.shared["test.order"].api, "c");
});

test("what many panels read, like an agent's mark, isn't written each time it changes, and is told as it would be kept", async () => {
  const { MarkShare } = await loadMod("tc-side/home.js");
  host.state.shared = { "test.marks": { a: "done" } };
  let marks = { a: "done", b: undefined };
  const share = new MarkShare(() => marks, "test.marks", undefined, { readers: true }),
    was = host.state.shared["test.marks"];
  share.tick(1000);
  assert.equal(saidOf("test.marks"), was, "the same again is no news");
  marks = { a: "wrong", b: undefined };
  share.tick(9000);
  assert.deepEqual(saidOf("test.marks"), { a: "wrong" });
  assert.equal("b" in saidOf("test.marks"), false);
  assert.equal(host.state.shared["test.marks"], was);
  marks = null;
  share.tick(18000);
  assert.deepEqual(saidOf("test.marks"), { a: "wrong" }, "while the log is read the last ones stay");
});

test("one set aside stays so as HQ takes up its doc's question, and as HQ closes, and Bring back takes it back", async () => {
  const files = { "board.md": "## Needs you\n\n", "nav/plan.md": "# Nav plan" },
    { side, tick, cx } = await part("inbox", { workers: [worker("nav")], files, shared: menuAsked });
  const setsAside = () => {
    const { id } = homeData(NEEDS).items.find(({ kind }) => kind === "question");
    tell(HOME_ANSWERS, [{ id, aside: true, at: Date.now() }]);
    tick();
    tick();
    assert.deepEqual(asksOf(), []);
  };
  tick();
  assert.deepEqual(asksOf(), ["20"]);
  setsAside();
  files["board.md"] = MENU_LINE;
  await side.inbox.load(cx);
  tick();
  tick();
  assert.deepEqual(asksOf(), [], "HQ lists it too now");

  const drawn = () => ({ children: side.inbox.rows(theme(), 362) });
  find(drawn(), "set-aside").handlers.on_click({}, cx);
  const back = findAll(drawn(), (el) => String(el.elementId).startsWith("aside-back-"))[0];
  assert.equal(text(back), "Bring back");
  back.handlers.on_click({}, cx);
  tick();
  assert.deepEqual(asksOf(), ["20"]);

  setsAside();
  host.state.terminals = host.state.terminals.filter(({ address }) => address !== "hq");
  tick();
  tick();
  assert.deepEqual(asksOf(), [], "HQ closed");

  // Its page can still be up in Docs then.
  const id = "question its own words";
  assert.equal(isAside(id), false);
  tell(HOME_ANSWERS, [{ id, aside: true, at: Date.now() }]);
  tick();
  assert.equal(isAside(id), true);
  sayAtRest([{ path: MENU, key: null, id: "8" }]);
  assert.equal(
    isResting(MENU, { id: "7" }),
    false,
    "one that only HQ's board has isn't at rest because another in its doc is",
  );
});

test("Home keeps HQ's own answers and follows worker terminals even after a name is reused", async () => {
  const answers = [],
    nav = worker("nav", { address: "t2cv", labels: { "tc.session": "first" } }),
    next = worker("nav", { address: "t3", labels: { "tc.session": "second" } });
  for (const [who, workers] of [
    ["hq", []],
    ["nav", [next]],
    ["nav (t2cv)", [next]],
    ["nav (t2cv)", [nav, next]],
  ]) {
    const before = answers.length;
    const { tick, later } = await requested([], {
      terminals: [{ ...hq, labels: { ...hq.labels, "tc.session": "boss" } }, ...workers],
      board: `## Needs you\n- **5.** ${who}: push it? a (pick) yes, it's green / b no.\n`,
      hc: async () => ({ code: 0, stdout: "", stderr: "" }),
    });
    const exec = host.state.exec;
    host.state.exec = async (command, args) => {
      if (args[2] !== "decided") return exec(command, args);
      answers.push(...JSON.parse(args.find((arg) => arg.startsWith("--answers=")).slice(10)));
      return { code: 0 };
    };
    tick();
    const { id, answer } = homeData(NEEDS).items[0],
      press = { id, letter: "a", name: answer.options[0].name, note: "", at: Date.now() };
    tell(HOME_ANSWERS, [{ ...press, late: true }]); // A Send only sends the pick that's there.
    tick();
    tell(HOME_ANSWERS, [{ ...press, send: true }]);
    tick();
    later();
    await until(() => answers.length > before);
  }
  assert.deepEqual(
    answers.map((a) => [a.who, a.asker, a.to]),
    [
      ["hq", "boss", "hq"],
      ["nav", undefined, undefined],
      ["nav", undefined, undefined],
      ["nav", "first", "hq"],
    ],
  );
});

test("a Send from a page that has gone on since is taken however late, and one from a card isn't", async () => {
  const { docsShown } = await loadMod("tc-side/home.js"),
    files = { "board.md": "## Needs you\n- **5.** hq: push it? a (pick) yes, it's green / b no.\n" };
  for (const late of [false, true]) {
    const { side, tick } = await part("inbox", { files });
    tick();
    const { id, answer } = homeData(NEEDS).items[0];
    const press = { id, letter: "a", name: answer.options[0].name, note: "" };
    tell(HOME_ANSWERS, [{ ...press, send: false, at: Date.now(), late: true }]);
    tick(300);
    tell(HOME_ANSWERS, [{ ...press, send: true, at: Date.now(), ...(late && { late }) }]);
    tick(6500);
    const [group] = side.inbox.answers().groups;
    assert.equal(side.inbox.answering.holds(group, group.asks[0]), late, "it's on its way");
    assert.ok(!docsShown(), "Docs isn't up");
  }
});

test("three questions or more with no pick have a button that goes through them, and through one with a pick you didn't send", async () => {
  const line = (n) => `- **${n}.** nav: look ${n}? a (pick) one, as built / b two, wider.\n`,
    says = async (many) => {
      const { side } = await part("inbox", {
        files: { "board.md": `## Needs you\n${Array.from({ length: many }, (_, i) => line(i + 1)).join("")}` },
      });
      // As one draw has them.
      const answers = side.inbox.answers(),
        { groups } = answers;
      const button = () => {
        side.inbox.asOf = { at: Date.now(), answers };
        return side.inbox.tour(theme(), groups, many, 400);
      };
      return { side, groups, button, says: () => (button() ? text(button().el) : null) };
    };
  const { textPx } = await loadMod("../shared/lines.js");
  for (const n of [1, 3, 9, 10, 28]) {
    const { side, button } = await says(n);
    // Below three the tour stays hidden. Exercise the same heading button with a single answer.
    const el = n === 1 ? side.inbox.headButton(theme(), "send-all", "Send 1", () => {}) : button().el;
    assert.equal(text(el), n === 1 ? "Send 1" : `Go through ${n}`);
    if (n > 1) {
      assert.ok(style(el, "justify_center"));
      assert.equal(style(el, "w"), Math.ceil(textPx(text(el).replace(/\d/g, "0"), 13)) + 2 * style(el, "px"));
    }
    assert.ok(style(el, "px") > 0);
    assert.equal(style(el, "pl") ?? style(el, "px"), style(el, "pr") ?? style(el, "px"));
  }
  assert.equal((await says(2)).says(), null);
  const four = await says(4),
    pick = (n) =>
      four.groups.forEach((group) =>
        group.asks.filter(({ id }) => id === n).forEach((ask) => four.side.inbox.answering.pick(group, ask, "a")),
      );
  assert.equal(four.says(), "Go through 4");
  assert.equal(four.button().px, Math.ceil(textPx("Go through 0", 13)) + 18, "no room is kept for a second digit");
  pick("1");
  assert.equal(four.says(), "Go through 4");
  pick("2");
  assert.equal(four.says(), null);
});

test("what needs you is told as it changes also while no Home is on screen, so the first look at one is right", async () => {
  const files = {
      "board.md":
        "## Needs you\n\n- 41. nav: push it? (a, pick: yes / b: no)\n- 42. tabs: which one? (a, pick: big / b: small)\n",
    },
    { side, cx, tick } = await part("inbox", { files }),
    now = () => homeData(NEEDS).items.map(({ number }) => number);
  tick();
  side.render(cx);
  assert.deepEqual(now(), ["41", "42"]);
  saidNow["tc.docs.shows"] = {};
  saveKept(true);
  const kept = host.state.shared[NEEDS];
  assert.equal(kept.open, 2);
  side.inbox.board = { ...side.inbox.board, questions: side.inbox.board.questions?.slice(1) };
  side.inbox.questions = side.inbox.questions.slice(1);
  tick();
  assert.deepEqual(now(), ["42"]);
  assert.equal(host.state.shared[NEEDS], kept, "without a write that draws every panel");
  const { at } = homeData(NEEDS);
  tick();
  assert.equal(homeData(NEEDS).at, at, "and nothing while it's the same");
  host.state.window = { ...host.state.window, visible: false };
  side.inbox.questions = [];
  saidNow["tc.docs.shows"] = { t9: "home" };
  tick(70_000);
  assert.deepEqual(now(), [], "nor does it wait for the window to be back");
  assert.equal(host.state.shared[NEEDS], kept, "and nobody sees a Home behind another app");
  assert.deepEqual(told(TO_SEND).asks, [], "nor does Next on a doc offer one");
});

test("each has one animal, nobody else has the same, and it keeps it as others come", async () => {
  const runs = (icon) => ({ program: { agent: true, icon: `icons/${icon}.svg` } }),
    own = runs("claude"),
    { side, tick } = await part("agents", {
      workers: [worker("nav", own), worker("docs", own), worker("open", runs("opencode"))],
    }),
    animal = () => Object.fromEntries(homeData(WORK).agents.map((one) => [one.name, one.animal]));
  tick();
  const first = animal();
  assert.ok(first.nav && first.docs && first.nav !== first.docs, JSON.stringify(first));
  assert.ok(first.open && ![first.nav, first.docs].includes(first.open), "OpenCode's too");
  host.state.terminals = [...host.state.terminals, worker("late", own)];
  side.agents.current(host.state.terminals);
  tick(60_000);
  const { late, ...rest } = animal();
  assert.deepEqual(rest, first);
  assert.ok(late && !Object.values(first).includes(late));
});

test("how an agent stands is told as it changes also while no Home is on screen", async () => {
  const { side, tick } = await part("agents", { workers: [worker("nav")] }),
    stands = () => homeData(WORK).agents.find(({ name }) => name === "nav").state;
  tick();
  assert.equal(stands(), "idle");
  saidNow["tc.docs.shows"] = {};
  saveKept(true);
  const kept = host.state.shared[WORK];
  assert.ok(kept);
  host.state.terminals = host.state.terminals.map((k) => (k.name === "nav" ? { ...k, status: "blocked" } : k));
  tick();
  assert.equal(stands(), "blocked");
  assert.equal(host.state.shared[WORK], kept, "without a write that draws every panel");
  // What it came to while a Home was up counts too, though it's back where it was by the time that's gone.
  const nav = (status) => {
    host.state.terminals = host.state.terminals.map((k) => (k.name === "nav" ? { ...k, status } : k));
  };
  nav("working");
  tick();
  saidNow["tc.docs.shows"] = { t9: "home" };
  nav("blocked");
  tick();
  assert.equal(stands(), "blocked");
  saidNow["tc.docs.shows"] = {};
  nav("working");
  tick();
  assert.equal(stands(), "working");
  const review = { id: "review-1", name: "Tax", state: "open", url: "https://x/pull/8" };
  for (const rows of [[review], []]) {
    Object.defineProperty(side.sections.reviews, "rows", { value: rows, configurable: true });
    tick();
    assert.deepEqual(homeData(WORK).reviews, rows, "nor is a review you gave still asked for");
  }
});

test("the minute's line says which facts had Home draw, by name and never what they say", async () => {
  const { namesOfNews } = await loadMod("tc-side/home.js"),
    a = { address: "t1", says: "one", model: "x" },
    b = { address: "t2", says: "two", model: "x" };
  const of = (agents, more = {}) => ({ at: 1, agents, reviews: [], ...more });
  assert.deepEqual(namesOfNews(of([a, b]), { ...of([a, { ...b, says: "three" }]), at: 2 }), ["agents.says"]);
  assert.deepEqual(namesOfNews(of([a, b]), of([b, a])), ["agents, which and in what order"]);
  assert.deepEqual(namesOfNews(of([a]), of([a], { reviews: [{ id: 1 }], quiet: "yes" })), [
    "quiet",
    "reviews, which and in what order",
  ]);
  assert.deepEqual(namesOfNews(undefined, of([a])), ["agents", "reviews"]);
  const [one, two] = ["q1", "q2"].map((id) => ({ id, address: "t1", title: id }));
  assert.deepEqual(
    namesOfNews({ items: [one, two] }, { items: [one, { ...two, title: "new" }] }),
    ["items.title"],
    "two questions of one session",
  );
});

// One answer in the log, a minute old, of what `nav` asked.
const decided = (more = {}, over = "") => ({
    kind: "decided",
    id: `d-${more.id ?? "41"}`,
    title: "41a: Yes",
    by: "nav",
    more: `${more.id ?? 41}. ${more.title ?? "Push it to main?"} Picked a, yes, push it.${over}`,
    answers: [{ id: "41", key: "board-41", title: "Push it to main?", pick: "a", says: "yes, push it", ...more }],
  }),
  SINCE = { "tc.side.picks": { from: Date.now() - 3600_000, its: {} } },
  NAV = () => worker("nav", { status: "working" });

test("the Inbox keeps a pick in the project that asked, even when HQ took the answer", async () => {
  const { at, inbox } = await requested([{ ...decided({ who: "nav" }), by: "hq" }], {
    workers: [NAV()],
    shared: {
      ...SINCE,
      "tc.projects": { active: ["app", "billing"], of: { nav: "app" }, names: { nav: "app" } },
      "tc.projects.only": "app",
    },
  });
  assert.ok(at("pick-#41"));
  assert.equal(inbox.answers().open, 0);
  host.state.shared["tc.projects.only"] = "billing";
  at("inbox-list");
  inbox.moves.folds.clear(); // Let the old row finish closing.
  assert.equal(at("pick-#41"), null);
});

test("Home groups the Inbox's picks by the project that asked, even when HQ took the answer", async (t) => {
  const names = { nav: "app", dates: "billing" },
    projects = {
      "tc.projects": { active: ["app", "billing"], of: names, names, bare: ["Everyday"], spaces: {} },
      "tc.projects.only": "app",
    },
    { inbox } = await requested(
      ["nav", "dates", "nav", "other"].map((who, i) => ({
        ...decided({ who, id: String(41 + i), key: `board-${41 + i}`, title: `Question ${41 + i}` }),
        by: i ? who : "hq",
      })),
      {
        workers: ["nav", "dates", "other"].map((name) => worker(name, { status: "working" })),
        shared: { ...SINCE, ...projects },
      },
    );
  // The fake Home supplies its own clock and sidebar for the duration of this test.
  const { homePage } = await import("../../test/home-pages.mjs");
  t.after(() => {
    Date.now = clock;
    delete globalThis.tcTold.by.get;
  });
  const page = await homePage({ shared: { ...projects, [NEEDS]: { at: Date.now(), ...inbox.forHome() } } }),
    rows = (project) => {
      host.state.shared["tc.projects.only"] = project;
      const drawn = page.draw();
      return [41, 42, 43, 44].filter((id) => find(drawn, `pick-#${id}`));
    };
  const heading = text(page.at("picks-on"));
  page.click("picks-on");
  assert.deepEqual([heading, rows("app")], ["2 picks being worked on", [41, 43]]);
  page.it.rest.here.add("lists");
  assert.deepEqual(rows("billing"), [42]);
  assert.deepEqual(rows("Projects"), [41, 42, 43]);
  assert.deepEqual(rows("Everyday"), [44]);
  assert.deepEqual(rows(null), [41, 42, 43, 44]);
});

test("the Inbox groups only this project's picks and keeps every waiting answer and draft across switches", async () => {
  const names = { nav: "app", dates: "billing" },
    { at, click, inbox } = await requested(
      ["nav", "dates", "nav", "other"].map((by, i) => ({
        ...decided({ id: String(41 + i), key: `board-${41 + i}`, title: `Question ${41 + i}` }),
        by,
      })),
      {
        workers: ["nav", "dates", "other"].map((name) => worker(name, { status: "working" })),
        board:
          "## Needs you\n- 10. dates: which date? (a, pick: today / b: none)\n- 11. nav: which menu? (a, pick: sections / b: list)\n",
        shared: {
          ...SINCE,
          "tc.projects": { active: ["app", "billing"], of: names, names, bare: ["Everyday"] },
          "tc.projects.only": "app",
        },
      },
    ),
    { answering } = inbox,
    menu = () => inbox.answers().waiting.find(({ id }) => id === "11"),
    card = (project) => {
      host.state.shared["tc.projects.only"] = project;
      const drawn = { children: inbox.rows(theme(), 362, true) };
      return [41, 42, 43, 44].filter((id) => find(drawn, `pick-#${id}`));
    };
  answering.note(menu(), KEPT);
  assert.equal(text(at("picks-on")), "Picks being worked on2");
  assert.equal(text(at("inbox-elsewhere")), "1 more in billing");
  assert.deepEqual(card("billing"), [42], "a single pick needs no heading to open");
  assert.deepEqual(card("app"), []);
  click("picks-on");
  assert.deepEqual(card("app"), [41, 43]);
  assert.deepEqual(card("billing"), [42]);
  assert.deepEqual(card("Projects"), [41, 42, 43]);
  assert.deepEqual(card("Everyday"), [44]);
  assert.deepEqual(card(null), [41, 42, 43, 44]);
  assert.equal(inbox.answers().open, 2);
  assert.equal(answering.answer(menu()).note, KEPT);
  assert.deepEqual(
    inbox.answers().groups.flatMap((group) => answering.waiting(group).map((ask) => ask.id)),
    ["11"],
  );
});

// How the work of a pick stands, which the row says on resting there, since its line has the pick alone.
const pickSays = (side, row) => side.inbox.forHome().picks.find((pick) => pick.row === row).says;

test("what you picked keeps a quiet row while its session works, with where its request stands, and needs nobody", async (t) => {
  const pass = minutes(t);
  const { side, cx, at } = await requested([decided()], { shared: SINCE, workers: [NAV()] }),
    row = () => text(at("pick-#41"))?.replaceAll("\u00a0", " ");
  assert.match(row(), /Push it to main\?.*Yes, push it$/);
  const answers = side.inbox.answers();
  assert.equal(answers.open + answers.requests.length, 0);
  assert.equal(side.inbox.decided(answers).length, 0, "not in Decided as well");
  assert.deepEqual(
    side.inbox.forHome().picks.map(({ title, words, state }) => [title, words, state]),
    [["Push it to main?", "Yes, push it", "working"]],
  );
  // Its turn ends, and its line says so once no other follows for a few minutes.
  host.state.terminals.find(({ address }) => address === "nav").status = "done";
  side.inbox.lookAtPicks(cx);
  assert.equal(pickSays(side, "#41"), "Working on it");
  pass();
  side.inbox.lookAtPicks(cx);
  assert.equal(pickSays(side, "#41"), "Nav has finished");
  assert.match(row(), /Yes, push it$/, "with no news of its own your pick stays, beside the check");
});

test("several being worked on are one line, which opens, and one that's done has its own", async () => {
  const { at, click } = await requested(
    [
      decided({ id: "41" }),
      decided({ id: "42", key: "board-42", title: "Which color?" }),
      decided({ id: "43", key: "board-43", title: "Close the threads?" }),
      { id: "ask-9", ask: "live", title: "Close them", more: "All 114 are closed.", by: "nav", questions: ["43"] },
    ],
    { shared: SINCE, workers: [NAV()] },
  );
  assert.match(text(at("picks-on")), /Picks being worked on2/);
  assert.ok(at("pick-#43"));
  assert.equal(at("pick-#41"), null);
  click("picks-on");
  assert.ok(at("pick-#41"));
  assert.doesNotMatch(text(at("pick-#41")), /Working on it/, "the line over it says so");
});

// The sidebar with picks and requests of every kind, some of them open, and then its next copy with nothing read yet, as every file it asks for
// never comes. `how` is "update", or "engine" for one that starts with the memory of the one before gone. `says` gives its words.
const PICKED = [
  decided({ id: "41" }),
  decided({ id: "42", key: "board-42", title: "Which color?" }),
  decided({ id: "43", key: "board-43", title: "Close the threads?" }),
  { id: "ask-9", ask: "live", title: "Close them", more: "All 114 are closed.", by: "nav", questions: ["43"] },
  { by: "hq", more: "Do it" },
];
async function startedOver(t, how, asks = PICKED, { pressed, ...more } = {}) {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const its = await requested(asks, { shared: SINCE, name: "lists", workers: [NAV()] }),
    says = ({ side, cx }) => ((side.split.total = 1200), text(side.render(cx)).replaceAll("\u00a0", " "));
  if (asks === PICKED) {
    its.click("picks-on");
    its.later();
  }
  const before = says(its),
    wasClear = Boolean(find(its.side.render(its.cx), "inbox-clear")),
    remembers = () => globalThis.tcKept.facts.get("tc.side.picks") ?? host.state.shared["tc.side.picks"],
    kept = structuredClone(remembers()),
    animals = structuredClone(host.state.shared["tc.side.animals"]),
    stored = ["inbox.picks", "inbox.last", "pipeline", "activity.rows"].map((key) => [key, localStorage.getItem(key)]);
  if (how === "engine") {
    delete globalThis.tcCarriesOn;
    globalThis.tcKept.facts.clear();
    const { read, worked } = its.side.inside[0].inbox.reader.held;
    [read, worked].forEach((one) => one.clear());
  }
  const next = await part("lists", {
    home: its.home,
    workers: [NAV()],
    shared: { "tc.side.picks": kept, "tc.side.animals": animals },
    told: pressed && { "tc.asks.settled": pressed(its.side.inside[0].inbox.every[0]) },
    readTextFile: () => new Promise(() => {}),
    localStorage: Object.fromEntries(stored),
    ...more,
  });
  return {
    ...next,
    before,
    kept,
    remembers,
    says: () => says(next),
    wasClear,
    isClear: () => Boolean(find(next.side.render(next.cx), "inbox-clear")),
  };
}

test("after an update the sidebar says all it did from its first draw, with what was open still open", async (t) => {
  const { before, says, tick, kept, remembers } = await startedOver(t, "update");
  assert.match(before, /Picks being worked on2.*Push it to main\?.*Which color\?/);
  assert.equal(says(), before);
  tick();
  assert.equal(says(), before, "and while the log is still being read");
  assert.deepEqual(
    Object.keys(remembers().its),
    Object.keys(kept.its),
    "and what each pick has been through isn't forgotten",
  );
});

test("in an engine that starts afresh your picks are there from the first draw too, open as they were", async (t) => {
  const { before, says, tick, kept, remembers } = await startedOver(t, "engine");
  assert.match(before, /Close the threads\?.*Picks being worked on2.*Push it to main\?.*Which color\?/);
  assert.equal(says(), before);
  tick();
  assert.equal(says(), before);
  assert.deepEqual(remembers(), kept);
});

test("a request you've answered doesn't need you again in an engine that starts afresh", async (t) => {
  const { wasClear, isClear, says } = await startedOver(t, "engine", [
    { title: "Push the branch", more: "Say yes", questions: ["41"] },
    { ...decided({ id: "41" }), at: new Date().toISOString() },
  ]);
  assert.ok(wasClear);
  assert.doesNotMatch(says(), /Push the branch/);
  assert.ok(!isClear(), "which it says only once it knows");
});

test("nobody is told that you did your part before the sidebar has read the log itself, since you can have pressed Undo", async (t) => {
  const sent = [],
    hc = async (args) => (sent.push(...args.filter((one) => one === "send")), { code: 0, stdout: "", stderr: "" }),
    { side, cx, before, says } = await startedOver(
      t,
      "update",
      [{ ask: "working", by: "nav", more: "You did your part", did: true, copy: "x", title: "Allow the sites" }],
      { hc },
    );
  assert.match(before, /Allow the sites/);
  assert.equal(says(), before);
  side.inside[0].inbox.lookAtPicks(cx);
  await new Promise((done) => setTimeout(done, 20));
  assert.deepEqual(sent, []);
});

test("a session hears that you did your part only once nothing you pressed since can change that, also through an update", async (t) => {
  const asks = [
    { ask: "working", by: "nav", more: "You did your part", did: true, copy: "x", title: "Allow the sites" },
  ];
  for (const isPressed of [true, false]) {
    const sent = [];
    if (isPressed) press({ number: 1, title: "Allow the sites", by: "nav", at: 1, stands: "working" }, "done");
    const words = isPressed ? { "tc.asks.words": host.state.shared["tc.asks.words"] } : {},
      { side, cx } = await startedOver(t, "update", asks, {
        shared: words,
        hc: async (args) => (sent.push(...args.filter((one) => one === "send")), { code: 0, stdout: "", stderr: "" }),
        readTextFile: async (path) => readOrNull(path),
      }),
      { inbox } = side.inside[0];
    await until(() => inbox.knows);
    inbox.lookAtPicks(cx);
    await new Promise((done) => setTimeout(done, 20));
    assert.deepEqual(sent, isPressed ? [] : ["send"]);
  }
});

test("a log that's shut for a moment as the sidebar starts loses none of your picks", async (t) => {
  const { before, says, remembers, kept, side, cx } = await startedOver(t, "engine", PICKED, {
      quick: 100,
      readTextFile: async () => {
        throw new Error("another program has it open");
      },
    }),
    { inbox } = side.inside[0];
  await until(() => inbox.reader.isShort);
  await new Promise((done) => setTimeout(done, 50));
  assert.equal(says(), before);
  assert.deepEqual(remembers(), kept);
  assert.equal(inbox.knows, false);
  // Past the last try too, when what can be read is taken.
  await until(() => inbox.knows);
  inbox.lookAtPicks(cx);
  assert.deepEqual(remembers(), kept);
});

test("Decided stays open through an update", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const { side, cx, home, click } = await requested([decided()], { shared: {}, name: "lists" }),
    says = (side, cx) => ((side.split.total = 1200), text(side.render(cx)));
  assert.doesNotMatch(says(side, cx), /Push it to main/);
  click("section-decided");
  assert.match(says(side, cx), /Push it to main/);
  const next = await part("lists", { home, readTextFile: () => new Promise(() => {}) });
  assert.match(says(next.side, next.cx), /Push it to main/);
});

// The whole sidebar with these in its log, once each row of the Inbox has said how tall it is: `look()` gives the picks whose ring turns.
async function sidebarOf(asks, more = {}) {
  const it = await requested(asks, { shared: SINCE, name: "lists", ...more }),
    { cx, side, later, inbox } = it;
  side.split.total = 1200; // As Herdr says it after the first draw.
  const look = () => {
    for (let i = 0; i < 4; i++) {
      text(side.render(cx)); // Its words, since a view within it only draws once it is looked at.
      // With the room under the last, as Herdr measures them.
      for (const { id, end } of inbox.laid) inbox.heights.set(id, id.startsWith("picks-") ? 36 : 52 + end);
      inbox.spinsSoon(cx);
      later();
    }
    return inbox.spins.map(({ key }) => key);
  };
  return { ...it, look };
}

// Some minutes later, by the clock alone.
const REST = 4 * 60_000;
function minutes(t) {
  t.after(() => goOn(-ahead));
  return (ms = REST) => goOn(ms);
}

test("a pick's ring turns only while a session works on it, here or in the cloud, and where a turn is cheap", async (t) => {
  const asked = (ask) => [decided(), { id: "ask-2", ask, title: "Close them", by: "nav", questions: ["41"] }],
    looks = async (...of) => (await sidebarOf(...of)).look().length;
  const pass = minutes(t),
    { side, cx, inbox, look } = await sidebarOf(asked("working"), { workers: [NAV()] });
  assert.equal(look().length, 1);
  const { turns } = turning(side.render(cx));
  assert.equal(
    turns.filter(({ at }) => !/^(hills-lives|alive|does)-/.test(at)).length,
    1 + 2,
    "beside the agents' own",
  );
  assert.deepEqual(dear(side.render(cx)), []);
  const nav = host.state.terminals.find(({ address }) => address === "nav");
  for (const status of ["blocked", "done", "idle"]) {
    nav.status = "working";
    inbox.lookAtPicks(cx);
    nav.status = status;
    inbox.lookAtPicks(cx);
    assert.equal(look().length, 1, `${status}, between two turns`);
    pass();
    inbox.lookAtPicks(cx);
    assert.deepEqual([look(), inbox.picks.shown[0].state], [[], "working"], status);
  }
  assert.equal(await looks(asked("working")), 0, "its session has ended");
  const cloud = (more) => ({
    localStorage: { cloud: JSON.stringify([{ name: "Nav", state: "running", seen: Date.now(), ...more }]) },
  });
  assert.equal(await looks(asked("working"), cloud()), 1, "one in the cloud");
  assert.equal(await looks(asked("working"), cloud({ state: "needs" })), 0);
  const old = Date.now() - 3600_000;
  assert.equal(await looks(asked("working"), cloud({ seen: old })), 0, "nobody has looked since");
  // It pushed after the last look, which takes its state away (Tommy's window, 12/25).
  assert.equal(
    await looks(
      asked("working"),
      cloud({ state: null, seen: old, push: { at: Date.now() - 60_000, title: "Close them" } }),
    ),
    1,
  );
  assert.equal(await looks(asked("working"), cloud({ state: null, seen: null, started: Date.now() - 60_000 })), 1);
  assert.equal(await looks(asked("live"), { workers: [NAV()] }), 0, "done, though its session works on something else");
});

// Tommy, 12/25: "how come the decided section has a bigger gap?" It had a heading's room, under two lines that fold just as it does.
test("Decided has no room of its own over it, under any line or question, open or not", async () => {
  // One from before the Inbox kept your picks, so it's in Decided and has no line of its own.
  const before = {
      ...decided({ id: "9", key: "board-9", title: "Which font?" }),
      at: new Date(Date.now() - 2 * 3600_000).toISOString(),
    },
    picks = ["41", "42"].flatMap((id, i) => [
      decided({ id, key: `board-${id}`, title: `Pick ${id}?` }),
      { id: `ask-${i + 1}`, ask: "working", title: "Do it", by: "nav", questions: [id] },
    ]),
    board = "## Needs you\n- **1.** nav: this look? a (pick) one / b two.\n";
  // How much room it has over it in the sidebar and in the folded sidebar's card, and what it takes of the Inbox's height closed.
  const stands = async (asks, more = {}) => {
    const it = await sidebarOf(asks, { workers: [NAV()], ...more }),
      over = (el) => style(find(el, "section-decided"), "mt") ?? 0,
      look = () => {
        it.look();
        const inSidebar = over(it.side.render(it.cx)),
          tall = it.inbox.pastLeast();
        return { over: [inSidebar, over({ children: it.inbox.rows(theme(), 362, true) })], tall };
      };
    return { ...it, look };
  };
  const alone = (await stands([before])).look();
  assert.deepEqual(alone.over, [0, 0], "right under the Inbox's heading");

  const under = await stands([before, ...picks]),
    closed = under.look();
  assert.ok(under.at("picks-on"));
  assert.deepEqual(closed, alone, "under another line that folds");
  under.click("section-decided");
  assert.match(text(under.side.render(under.cx)), /Which font/);
  assert.deepEqual(under.look().over[0], 0, "pressed, it stays where it was");

  assert.deepEqual((await stands([before], { board })).look(), alone, "under a question, which has the room under it");
});

// Tommy, 12/26: "how come below picks waiting you there's like extra spacing?" Each kind of line had a room of its own over it.
test("the lines of what waits on nobody are one even list, whichever of them there are and open or not", async () => {
  const line = (n, name, mark = "") => `- **${n}.** ${name}${mark}: ${name} look? a (pick) one / b two.\n`,
    lives = line(2, "cards", " (live now)") + line(4, "rows", " (live now)"),
    pick = { title: "Which color?", words: "Red", state: "working", turns: true, says: "" };
  const TOPS = ["picks-on", "set-aside", "section-decided"];
  for (const asks of [false, true])
    for (let mix = 1; mix < 16; mix++) {
      const [picked, aside, live, past] = [1, 2, 4, 8].map((bit) => Boolean(mix & bit)),
        board = `## Needs you\n${asks ? line(1, "nav") : ""}${live ? lives : ""}${aside ? line(3, "tabs") : ""}`,
        before = {
          ...decided({ id: "9", key: "board-9", title: "Which font?" }),
          at: new Date(Date.now() - 2 * 3600_000).toISOString(),
        };
      localStorage.removeItem("inbox.decided");
      const { side, inbox, cx, tick } = await requested(past ? [before] : [], { board, workers: [worker("tabs")] });
      if (aside) setAside(homeData(NEEDS).items.find(({ number }) => number === "3").id, "tabs", Date.now());
      tick();
      if (picked) inbox.picks.shown = ["#41", "#42"].map((row) => ({ ...pick, row }));
      const overs = () => {
        const drawn = { children: inbox.rows(theme(), 362, true) };
        return TOPS.map((id) => find(drawn, id))
          .filter(Boolean)
          .map((el) => style(el, "mt") ?? 0);
      };
      const says = `${asks ? "a question, " : ""}${[picked && "picks", aside && "set aside", live && "for you", past && "yours"].filter(Boolean)}`,
        even = [picked, aside, live || past].filter(Boolean).map(() => 0);
      side.render(cx);
      assert.deepEqual(overs(), even, says);
      if (picked) inbox.picks.open.add("picks-on");
      if (live) inbox.opensDecided(true);
      inbox.asides = aside;
      assert.deepEqual(overs(), even, `${says}, open`);
    }
});

test("what you set aside is one more of the lines that fold under your picks", async () => {
  const board = "## Needs you\n- **3.** tabs: tabs look? a (pick) one / b two.\n",
    { side, inbox, cx, at, tick } = await requested([], { board, workers: [worker("tabs")] }),
    over = () => style(at("set-aside"), "mt") ?? 0;
  setAside(homeData(NEEDS).items[0].id, "tabs", Date.now());
  tick();
  assert.equal(over(), 0, "right under the Inbox's heading");
  const pick = { title: "Which color?", words: "Red", state: "working", turns: true, says: "" };
  inbox.picks.shown = ["#41", "#42"].map((row) => ({ ...pick, row }));
  side.render(cx);
  assert.equal(over(), 0, "under a line of picks");
  assert.equal(style(at("set-aside"), "h"), style(at("picks-on"), "h"), "and as tall, or the lines stand unevenly");
});

// Tommy, 12/25: "the top left spinner doesn't spin, four picks being worked on". Their sessions were out of a turn, with their tests running.
test("picks say they're being worked on exactly while one of them turns, also while a session only waits on what it runs", async (t) => {
  const two = [decided({ id: "41" }), decided({ id: "42", key: "board-42", title: "Which color?" })].flatMap(
      (one, i) => [
        one,
        { id: `ask-${i + 1}`, ask: "working", title: "Do it", by: "nav", questions: [one.answers[0].id] },
      ],
    ),
    pass = minutes(t),
    { cx, inbox, look, at } = await sidebarOf(two, { workers: [NAV()] }),
    nav = host.state.terminals.find(({ address }) => address === "nav"),
    says = () => text(at("picks-on") ?? at("picks-waiting")),
    stands = (more) => {
      Object.assign(nav, { report: undefined, records: undefined }, more);
      inbox.lookAtPicks(cx);
      look();
      return [inbox.picks.shown.filter(({ turns }) => turns).length, says()];
    };
  const waits = {
    status: "working",
    report: { app: "claude-code", msg: "Tests are running", state: "done" },
    records: { b4foqi6pe: { app: "claude-code", state: "working", title: "Run the tests" } },
  };
  assert.deepEqual(stands({ status: "working" }), [2, "Picks being worked on2"]);
  assert.deepEqual(stands(waits), [2, "Picks being worked on2"]);
  for (const status of ["blocked", "done", "idle", "error"]) {
    assert.deepEqual(stands({ status }), [2, "Picks being worked on2"], `${status}, between two turns`);
    pass();
    assert.deepEqual(stands({ status }), [0, "Picks waiting their turn2"], status);
    assert.deepEqual(stands({ status: "working" }), [2, "Picks being worked on2"], "back at once");
  }
  // Another with its name is at work, so which of them has it can't be told, but somebody does.
  host.state.terminals.push({ ...NAV(), address: "nav-2" });
  pass();
  assert.deepEqual(stands({ status: "idle" }), [2, "Picks being worked on2"], "one of two with that name");
  host.state.terminals.pop();
  // A dev server it left running never ends.
  assert.deepEqual(stands(waits), [2, "Picks being worked on2"]);
  pass(3_600_000);
  stands(waits);
  pass();
  assert.deepEqual(stands(waits), [0, "Picks waiting their turn2"]);
});

test("HQ's own picks aren't being worked on while all it does is wait for the others", async (t) => {
  const pass = minutes(t),
    { cx, inbox, look, at } = await sidebarOf(
      [decided({}, ""), { id: "ask-1", ask: "working", title: "Do it", by: "hq", questions: ["41"] }],
      { workers: [NAV()] },
    ),
    hq = host.state.terminals.find((k) => k.labels?.["tc.agent"] === "hq"),
    stands = (more) => {
      Object.assign(hq, { status: "working", report: undefined, records: undefined }, more);
      inbox.lookAtPicks(cx);
      return [look().length, inbox.picks.shown[0].says];
    };
  assert.deepEqual(stands({}), [1, "Working on it"]);
  const waits = {
    report: { app: "claude-code", msg: "Two are building", state: "done" },
    records: { b4foqi6pe: { app: "claude-code", state: "working", title: "Wait for news" } },
  };
  stands(waits);
  pass();
  assert.deepEqual(stands(waits), [0, "Not finished yet"]);
  assert.deepEqual(stands({}), [1, "Working on it"]);
  pass(3_600_000);
  assert.deepEqual(stands({}), [0, "Not finished yet"], "that it's busy says nothing of one it has had for long");
  inbox.every = inbox.every.map((ask) => ({ ...ask, stands: "next", at: Date.now() }));
  pass(5 * 3_600_000);
  assert.deepEqual(stands({}), [0, "Not finished yet"], "putting work back in the queue doesn't undo its start");
  assert.equal(inbox.picks.shown[0].state, "sent");
  assert.ok(at("pick-#41"));
});

test("a pick with no request of its own isn't finished while its session's own tests still run, for an hour at most", async () => {
  const { side, cx } = await requested([decided()], { shared: SINCE, workers: [NAV()] }),
    nav = host.state.terminals.find(({ address }) => address === "nav");
  Object.assign(nav, {
    report: { app: "claude-code", msg: "Tests are running", state: "done" },
    records: { b4foqi6pe: { app: "claude-code", state: "working", title: "Run the tests" } },
  });
  side.inbox.lookAtPicks(cx);
  const [{ state, turns, says }] = side.inbox.picks.shown;
  assert.deepEqual([state, turns, says], ["working", true, "Working on it"]);
  // A dev server it left running never ends, and the pick would have stayed all day.
  const { inbox } = side;
  for (const later of [3_700_000, 3_700_000 + REST])
    inbox.picks.look(
      inbox.today,
      inbox.every,
      { place: "", isSeen: false, pointed: false, read: [] },
      Date.now() + later,
    );
  assert.equal(inbox.picks.shown[0].state, "done");
});

test("a pick being worked on has one ring, and it holds still in its row while the list moves or has it out of sight", async () => {
  const { cx, side, inbox, later, look } = await sidebarOf([decided({ id: "41" })], { workers: [NAV()] });
  assert.deepEqual(look(), ["pick #41"]);
  assert.equal(inbox.spins[0].y, 32 + 6, "under the heading, with the row's own 6");
  const [{ y }] = inbox.spins,
    at = (from) => {
      inbox.scroll.y = from;
      return [inbox.turning(), inbox.turning()].map((all) => all.map((one) => one.y - y));
    };
  assert.deepEqual(at(0), [[0], [0]]);
  assert.deepEqual(at(400), [[], []]);
  assert.deepEqual(at(0), [[], [0]], "once it has stopped");
  // It moves with no draw, by the wheel and by its bar.
  const { on_scroll_wheel } = find(side.render(cx), "inbox-list").handlers;
  for (const moved of [() => on_scroll_wheel({}, cx), () => inbox.tick(cx)]) {
    assert.deepEqual(look(), ["pick #41"]);
    later();
    inbox.scroll.y = 400;
    moved();
    later();
    assert.deepEqual(inbox.spins, []);
    inbox.scroll.y = 0;
  }
});

test("folding with just one pick left keeps it reachable with exactly one ring", async () => {
  const { at, click, look } = await sidebarOf([decided()], { workers: [NAV()] });
  assert.deepEqual(look(), ["pick #41"]);
  host.state.sidebarWidth = 48;
  click("answer-clear");
  const pick = at("pick-#41");
  assert.ok(pick, "the check opens the pick even with no questions, Decided or Reads");
  assert.equal(findAll(pick, (el) => el.arg === "mods/tc-side/ring.svg").length, 1);
});

test("picks held under their line as they finish have the check there, and an empty circle only before one has begun", async () => {
  const { asGrouped, pickItems } = await loadMod("../shared/pick-rows.js"),
    of = (...states) => {
      const before = states.map((_, row) => ({ row, state: "working", turns: true }));
      const picks = states.map((state, row) => ({ row, state, turns: false, says: "" }));
      return pickItems(asGrouped(picks, asGrouped(before, [], false), true), new Set())[0].many.state;
    };
  assert.deepEqual([of("done", "done"), of("done", "working"), of("sent", "sent")], ["done", "working", "sent"]);
  const { manyRow } = await loadMod("../shared/pick-rows.js"),
    line = (state) =>
      text(
        manyRow(theme(), { key: "picks-on", count: 2, state, turns: false }, false, { lead: 16, high: 20 }, () => {}),
      );
  assert.deepEqual([line("done"), line("working")], ["2 picks settled", "2 picks being worked on"]);
});

test("a line that stands for several picks has its arrow and says how they stand, with no mark of its own", async () => {
  const { manyRow } = await loadMod("../shared/pick-rows.js"),
    look = { key: "picks-settled", count: 2, state: "done", turns: false };
  for (const open of [false, true]) {
    const all = findAll(
      manyRow(theme(), look, open, { lead: 14, high: 20 }, () => {}),
      (n) => n.kind === "svg" || Boolean(style(n, "truncate")),
    ).map((n) => (n.kind === "svg" ? n.arg.split("/").at(-1) : text(n)));
    assert.deepEqual(all, [`chevron-${open ? "down" : "right"}.svg`, "2 picks settled"]);
  }
});

test("three picks being worked on and seven settled start as two closed lines in the Inbox", async () => {
  const asks = [..."dwddwdwddd"].flatMap((one, i) => [
      decided({ id: String(50 + i), key: `board-${50 + i}`, title: `Question ${i}` }),
      {
        id: `ask-${i + 1}`,
        ask: one === "w" ? "working" : "live",
        title: `Job ${i}`,
        by: "nav",
        questions: [String(50 + i)],
      },
    ]),
    { cx, side } = await sidebarOf(asks, { workers: [NAV()] }),
    list = text(find(side.render(cx), "inbox-list"));
  assert.match(list, /Picks being worked on3\s*Picks settled7/);
  assert.doesNotMatch(list, /Question \d/);
});

test("a closed line of picks never has a loose row under it, and each says how many are in it", async () => {
  const { pickItems } = await loadMod("../shared/pick-rows.js"),
    of = (states, ...open) =>
      pickItems(
        [...states].map((one, row) => ({
          row,
          state: { w: "working", r: "working", s: "sent", d: "done", n: "none" }[one],
          turns: one === "w",
          says: "",
        })),
        new Set(open),
      ).map(({ key, many }) => (many ? `${key} ${many.count} ${many.state}` : key));
  assert.deepEqual(of("dwddwdwddd"), ["picks-on 3 working", "picks-settled 7 done"], "as in Tommy's window on 12/25");
  assert.deepEqual(of("wdwn"), ["picks-on 2 working", "picks-settled 2 none"]);
  assert.deepEqual(of("wdwd", "picks-on"), ["picks-on 2 working", "pick 0", "pick 2", "picks-settled 2 done"]);
  assert.deepEqual(of("wwd"), ["pick 2", "picks-on 2 working"]);
  // "it says 8 pics being worked on, but it says only 3 are in progress" (Tommy, 12/25).
  assert.deepEqual(of("wrwrswrr"), ["picks-on 3 working", "picks-waiting 5 working"]);
  assert.deepEqual(of("rsd", "picks-waiting"), ["pick 2", "picks-waiting 2 working", "pick 0", "pick 1"]);
  assert.deepEqual(of("wr"), ["pick 0", "pick 1"], "one alone has its own row");
  assert.deepEqual(of("wdd"), ["pick 0", "picks-settled 2 done"]);
});

test("a pick's line hears that its request is done, though the request no longer names the question and no row changed", async () => {
  const saves = [],
    ask = { id: "ask-2", ask: "working", title: "Close them", by: "nav", questions: ["41"] },
    { home, at } = await requested([decided(), ask], {
      shared: SINCE,
      workers: [NAV()],
      watchFolder: () => new Promise((resolve) => saves.push(resolve)),
    }),
    dir = `${home}/${ACTIVITY_DIR}`,
    file = `${dir}/${readdirSync(dir)[0]}`,
    { asked } = JSON.parse(readFileSync(file, "utf8").trim().split("\n").at(-1));
  assert.match(text(at("pick-#41")), /Yes, push it$/);
  const now = new Date().toISOString();
  appendFileSync(
    file,
    `${JSON.stringify({ id: "ask-2", at: now, asked, ask: "live", more: "All 114 are closed." })}\n`,
  );
  await until(() => {
    saves.splice(0).forEach((save) => save());
    return /All 114 are closed/.test(text(at("pick-#41")));
  });
});

test("a pick whose question has left the board is changed as any answer is, and goes to HQ, also once its session has ended", async () => {
  for (const workers of [[NAV()], []]) {
    const sent = [],
      { side, at, click, later } = await requested([decided({}, " Over b, wait for Monday.")], {
        shared: SINCE,
        workers,
        hc: async (args) => {
          sent.push(args);
          return { code: 0, stdout: "", stderr: "" };
        },
      }),
      row = "pick-#41",
      name = "again #41-again #41";
    if (!workers.length) side.inbox.picks.shown.length || assert.fail("it still shows for ten seconds");
    click(row);
    assert.deepEqual(side.inbox.pickRows(side.inbox.answers().shown), [], "the question stands in its place");
    if (workers.length) assert.match(text(at(`question-${name}`)), /Nav has started\. HQ passes your change on\./);
    click(`choice-${name}-b`);
    assert.equal(side.inbox.answers().waiting.length, 0, "what went stands till its Send, so it doesn't need you");
    assert.match(text(at(`question-${name}`)), /A stands until you send this/);
    click(`send-${name}`);
    later(); // It goes a moment after its press.
    await until(() => sent.length);
    assert.deepEqual(sent, [
      [
        "send",
        "hq",
        '41b (wait for Monday, instead of a: yes, push it)\n\nAnswered in the sidebar, to pass on to nav, on "Push it to main?".',
      ],
    ]);
  }
});

test("only a pick somebody can hear a change of is pressed, its paper goes to the doc alone, and its tip says what a press does", async () => {
  const { pickRow } = await loadMod("../shared/pick-rows.js"),
    said = [],
    cx = { stop_propagation: () => said.push("stopped") },
    row = (more) =>
      pickRow(
        theme(),
        {
          row: "1",
          title: "Q",
          words: "Yes",
          state: "none",
          says: "",
          path: "/d.md",
          change: "Change your pick",
          ...more,
        },
        { lead: 14, room: 300, high: 18 },
        { doc: () => said.push("doc"), change: () => said.push("change") },
      );
  row().handlers.on_click({}, cx);
  row().handlers.on_click({ click_count: 2 }, cx);
  assert.deepEqual(said.splice(0), ["change"]);
  for (const change of ["Change your pick", null]) {
    find(row({ change }), "pick-1-doc").handlers.on_click({}, cx);
    assert.deepEqual(said.splice(0), ["stopped", "doc"]);
  }
  assert.equal(row({ change: null }).handlers.on_click, undefined);
  const { shownPick } = await loadMod("../shared/pick-rows.js"),
    of = (says, can) =>
      shownPick(
        { one: { row: "1", id: "1", key: "1", title: "Q", pick: "a", says }, state: "working", says: "" },
        "Nav",
        can,
      );
  assert.equal(of("yes", true).change, "Change your pick");
  assert.equal(of("it can't be undone", true).change, "Add a comment");
  assert.equal(of("yes", false).change, null);
});

test("a pick opened to change and closed again is as it was", async () => {
  const { side, cx, at, click } = await requested([decided({}, " Over b, wait for Monday.")], {
      shared: SINCE,
      workers: [NAV()],
    }),
    row = "pick-#41";
  click(row);
  assert.equal(side.inbox.answers().waiting.length, 0);
  const heading = "question-row-again #41-again #41";
  at(heading).handlers.on_click({ click_count: 2 }, cx);
  assert.ok(at(heading), "the second click of a double one leaves it open");
  click(heading);
  side.inbox.lookAtPicks(cx);
  assert.ok(at(row));
  assert.deepEqual(host.state.shared["tc.side.answers"]?.again ?? [], []);
});

test("words typed to change a pick outlive a press on its heading right after, and a double click on a row picks nothing", async () => {
  const { side, cx, at, click } = await requested([decided({}, " Over b, wait for Monday.")], {
      shared: SINCE,
      workers: [NAV()],
    }),
    { inbox } = side,
    name = "again #41-again #41";
  click("pick-#41");
  at(`choice-${name}-b`).handlers.on_click({ click_count: 2 }, cx);
  assert.equal(inbox.answers().waiting.length, 0);
  inbox.write(cx);
  at(`question-row-${name}`);
  const { input } = inbox.own;
  input.listeners.focus({}, cx);
  input.set_value("hold on this");
  input.listeners.change({}, cx);
  click(`question-row-${name}`);
  inbox.write(cx);
  inbox.lookAtPicks(cx);
  assert.ok(at("pick-#41"), "its quiet row is back at once");
  assert.equal(inbox.answers().waiting.length, 0, "and nothing goes by itself");
  click("pick-#41");
  click(`words-back-${name}`);
  assert.equal(inbox.answering.answer(inbox.answers().groups.at(-1).asks[0]).note, "hold on this");
  assert.equal(inbox.answering.waiting(inbox.answers().groups.at(-1)).length, 1);
});

test("Change shows what stands, needs nobody, and has one press back to how it was", async () => {
  const sent = [],
    { side, cx, at, click, later } = await requested([decided({}, " Over b, wait for Monday.")], {
      shared: SINCE,
      workers: [NAV()],
      hc: async (args) => {
        sent.push(args);
        return { code: 0, stdout: "", stderr: "" };
      },
    }),
    { answering } = side.inbox,
    row = "pick-#41",
    name = "again #41-again #41",
    needs = () => [side.inbox.answers().open, side.inbox.answers().waiting.length, side.inbox.forHome().open],
    // Whether it's as it was before Change, with nothing left of it and nothing sent.
    isBack = (why) => {
      assert.ok(at(row), why);
      assert.equal(at(`keep-${name}`), null, why);
      const going = text(at(`question-${name}`)); // Folding away.
      if (going) assert.match(going, /Sent 41A: yes, push it(?!.*Send)/, why);
      assert.deepEqual([needs(), sent], [[0, 0, 0], []], why);
      const { again, wrote } = host.state.shared["tc.side.answers"];
      assert.deepEqual([again, wrote], [[], []], why);
    },
    change = () => click(row);
  change();
  assert.deepEqual(needs(), [0, 0, 0], "it's answered");
  assert.match(text(at(`keep-${name}`)), /^Keep it as it is$/);
  click(`keep-${name}`);
  isBack("nothing changed");

  change();
  click(`choice-${name}-b`);
  assert.deepEqual(needs(), [0, 0, 0], "what went still stands");
  click(`keep-${name}`);
  isBack("another was picked");

  change();
  click(`choice-${name}-b`);
  click(`question-row-${name}`);
  isBack("by its heading");

  change();
  later(); // The keyboard goes to its box.
  at(`own-${name}`).handlers.on_key_down({ key: "escape" }, cx);
  at(row);
  later();
  isBack("by Escape");

  // A press on a choice takes the keyboard, and Escape and your words are for the box.
  const { InputState } = await import("../../test/fake-modules/gpui-base.mjs"),
    typesOn = (id) => {
      for (let i = 0; i < 3; i++) later(); // What opening it still had to do.
      InputState.focused = null;
      click(id);
      for (let i = 0; i < 3; i++) later();
      assert.equal(InputState.focused, side.inbox.own.input, id);
    };
  change();
  typesOn(`choice-${name}-b`);
  at(`own-${name}`).handlers.on_key_down({ key: "escape" }, cx);
  at(row);
  later();
  isBack("by Escape after a pick");

  // The second click of a double one lands on what the first one opened, or closed.
  change();
  at(`question-row-${name}`).handlers.on_click({ click_count: 2 }, cx);
  assert.ok(at(`keep-${name}`), "still open");

  // What you typed is no answer any more, and a press puts it back the next time.
  const ask = side.inbox.answers().groups.at(-1).asks[0];
  answering.note(ask, "wait for Monday");
  click(`keep-${name}`);
  isBack("with words");
  change();
  assert.equal(answering.waiting(side.inbox.answers().groups.at(-1)).length, 0, "or a Send for all would take it");
  typesOn(`words-back-${name}`);
  assert.equal(at(`words-back-${name}`), null);
  assert.equal(answering.answer(side.inbox.answers().groups.at(-1).asks[0]).note, "wait for Monday");
});

test("keeping an answer as it is lets go of the words in its box only, not of others you wrote for it", async () => {
  const { side, click } = await requested([decided({}, " Over b, wait for Monday.")], {
      shared: SINCE,
      workers: [NAV()],
    }),
    { answering } = side.inbox,
    wrote = () => host.state.shared["tc.side.answers"].wrote;
  click("pick-#41");
  answering.note(side.inbox.answers().groups.at(-1).asks[0], "wait for Monday");
  answering.setWrote([...wrote(), { ...wrote()[0], note: "and ask nav first" }]);
  click("keep-again #41-again #41");
  assert.deepEqual(
    wrote().map(({ note }) => note),
    ["and ask nav first"],
  );
});

test("what you dropped can be put back over a note that went with the answer, and nothing dropped earlier is lost", async () => {
  const { side, at, click } = await requested([decided({ note: "but on Friday" }, " Over b, wait for Monday.")], {
      shared: SINCE,
      workers: [NAV()],
    }),
    { answering } = side.inbox,
    name = "again #41-again #41",
    ask = () => side.inbox.answers().groups.at(-1).asks[0],
    note = () => answering.answer(ask()).note,
    change = () => click("pick-#41"),
    drops = (words) => {
      answering.note(ask(), words);
      assert.equal(at(`words-back-${name}`), null, "not over what you're typing");
      click(`keep-${name}`);
      change();
    };
  change();
  const went = note() ?? "";
  assert.equal(went, "but on Friday");
  drops("but on Friday, after the backup");
  assert.equal(note() ?? "", went);
  assert.ok(at(`words-back-${name}`), "though its box has the note that went");
  drops("x");
  click(`words-back-${name}`);
  assert.equal(note(), "but on Friday, after the backup\nx");
  drops(`${note()} y`);
  click(`words-back-${name}`);
  assert.equal(note(), "but on Friday, after the backup\nx y", "one that has the other in it is there once");
});

test("a change that may have arrived has no way back that hides it", async () => {
  const { side, cx, at, click, later } = await requested([decided({}, " Over b, wait for Monday.")], {
      shared: SINCE,
      workers: [NAV()],
    }),
    { answering } = side.inbox,
    name = "again #41-again #41";
  click("pick-#41");
  click(`choice-${name}-b`);
  later(); // Kept, as it is by the time it can be sent.
  const group = side.inbox.answers().groups.at(-1),
    [ask] = group.asks;
  host.state.shared["tc.side.answers"] = {
    ...host.state.shared["tc.side.answers"],
    lost: [{ to: "Nav", at: null, asks: [{ ...ask, picked: "b" }], why: "", maybe: true }],
  };
  const says = () => text(at(`question-${name}`)).replaceAll("\u00a0", " "),
    isOpen = (why) => {
      assert.doesNotMatch(says(), /stands until/, why);
      assert.equal(at(`keep-${name}`), null, why);
      assert.equal(answering.stands(group, ask), false, why);
      assert.deepEqual(
        answering.waiting(group).map(({ id }) => id),
        ["41"],
        why,
      );
    };
  assert.match(says(), /Nav may have this already/);
  isOpen("at first");
  side.inbox.types(answering.opened, cx);
  later();
  at(`question-${name}`);
  const box = answering.typing.input;
  box.listeners.focus({}, cx);
  box.set_value("softer");
  box.listeners.change({}, cx);
  isOpen("before what you type is kept");
  answering.typing.keep();
  assert.match(says(), /An earlier change may have arrived already/);
  isOpen("while you type");
  answering.note(ask, "");
  isOpen("with that taken out again");
  click(`choice-${name}-a`);
  assert.equal(answering.answer(ask).pick, "a");
  isOpen("back at the first pick, which now has to go");
  answering.keep(ask, { ...answering.answer(ask), sent: Date.now(), was: null });
  answering.pick(group, ask, "b");
  assert.equal(answering.stands(group, ask), true, "once one went");
});

test("Undo is there for as long as the pointer is on it, and nothing is saved before", async (t) => {
  const { Settled } = await loadMod("../shared/asked-settled.js"),
    began = [];
  await part("inbox", { shared: {} });
  host.state.exec = async (_command, args) => (began.push(args), { code: 0, stdout: "", stderr: "" });
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const timers = [],
    cx = {
      timer: { after: (ms, go) => timers.push({ at: Date.now() + ms, go }) },
      notify() {},
      spawn: (go) => void go(cx),
    },
    pass = (ms) => {
      t.mock.timers.tick(ms);
      for (const one of timers.splice(0)) one.at <= Date.now() ? one.go(cx) : timers.push(one);
    },
    ask = { number: 7, title: "Ask", stands: "needs-you", at: 1 },
    settled = new Settled(),
    leaves = () => Boolean(settled.it.get(7)?.leaves);
  settled.settle(ask, "did", cx, () => () => {});
  pass(5000);
  settled.rests(ask, true);
  for (let i = 0; i < 4; i++) {
    pass(5000);
    settled.save(cx);
  }
  assert.deepEqual([leaves(), began.length], [false, 0]);
  settled.rests(ask, false);
  for (let i = 0; i < 5; i++) pass(1000);
  assert.deepEqual([leaves(), began.length], [true, 1], "soon after the pointer is off it");

  settled.settle({ ...ask, number: 8 }, "did", cx, () => () => {});
  settled.rests({ number: 8 }, true);
  for (let i = 0; i < 70; i++) pass(1000);
  assert.equal(began.length, 2, "and not for good, since Herdr can miss that the pointer left");
});

test("one whose Undo you point at goes right after, where each cx is good for one call only, as Herdr's are", async (t) => {
  const { Settled } = await loadMod("../shared/asked-settled.js"),
    began = [];
  await part("inbox", { shared: {} });
  host.state.exec = async (_command, args) => (began.push(args), { code: 0, stdout: "", stderr: "" });
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const timers = [],
    calls = (go) => {
      let isOver = false;
      const use = (does) => (isOver ? assert.fail("cx is no longer valid") : does()),
        cx = {
          timer: { after: (ms, go) => use(() => timers.push({ at: Date.now() + ms, go })) },
          notify: () => use(() => {}),
          spawn: (go) => use(() => void go({ ...cx, notify() {} })), // Good until it's through.
        };
      go(cx);
      isOver = true;
    },
    pass = (ms) => {
      t.mock.timers.tick(ms);
      for (const one of timers.splice(0)) one.at <= Date.now() ? calls(one.go) : timers.push(one);
    },
    ask = { number: 7, title: "Ask", stands: "needs-you", at: 1 },
    settled = new Settled();
  calls((cx) => settled.settle(ask, "did", cx, () => () => {}));
  pass(5000);
  settled.rests(ask, true);
  pass(5000);
  settled.rests(ask, false);
  for (let i = 0; i < 5; i++) pass(1000);
  assert.deepEqual([Boolean(settled.it.get(7)?.leaves), began.length], [true, 1]);
});

// Two sessions' answers in the log, each to a question 1 with the same words, so the log has one key for both.
const TWINS = ["nav", "web"].map((by) =>
  decided({ id: "1", key: "k1", title: "Ship it?", doc: `/gone/${by}.md` }, " Over b, wait."),
);
TWINS.forEach((one, i) =>
  Object.assign(one, { id: `twin-${i}`, by: ["nav", "web"][i], more: one.more.replace("41.", "1.") }),
);
test("words dropped on one of two docs' questions with the same words are for that one alone", async () => {
  const { side } = await requested([], { shared: SINCE }),
    { answering } = side.inbox,
    [one, other] = ["/docs/a.md", "/docs/b.md"].map((path) => ({ id: "1", key: "k1", title: "Ship it?", path }));
  answering.shelve(one, "for the first");
  assert.equal(answering.shelvedOf(other), null);
  answering.shelve(other, "for the second");
  assert.deepEqual([answering.shelvedOf(one), answering.shelvedOf(other)], ["for the first", "for the second"]);

  answering.shelve(one, "no");
  answering.shelve(one, "I do not know");
  assert.equal(answering.shelvedOf(one), "for the first\nno\nI do not know");

  // On HQ's board it's the doc's question all the same, also with its line worded another way.
  const asked = { ...one, id: "3", doc: { key: "a" } },
    line = (title) => ({ ...asked, boardKey: `3|nav|/docs/a.md|${title}` });
  answering.shelve(line("Ship it?"), "from the board");
  for (const ask of [asked, line("Ship it now?")]) assert.equal(answering.shelvedOf(ask), "from the board");
});

test("two picks with the same words and number are each changed by themselves, and HQ hears whose it is", async () => {
  const sent = [],
    { side, cx, at, click, later } = await requested(TWINS, {
      shared: SINCE,
      workers: ["nav", "web"].map((name) => worker(name, { status: "working" })),
      hc: async (args) => {
        sent.push(args);
        return { code: 0, stdout: "", stderr: "" };
      },
    }),
    [nav, web] = ["nav", "web"].map((by) => side.inbox.picks.list.find(({ one }) => one.by === by).one.row),
    id = (row) => `again ${row}-again ${row}`;
  side.inbox.changePick(nav, cx);
  click(`choice-${id(nav)}-b`);
  side.inbox.changePick(web, cx);
  const waiting = () =>
    side.inbox
      .answers()
      .groups.flatMap((group) => side.inbox.answering.waiting(group))
      .map((ask) => [ask.who, side.inbox.answering.answer(ask).pick]);
  assert.deepEqual(waiting(), [["nav", "b"]], "opening one leaves the other's change");
  assert.ok(at(`choice-${id(web)}-b`));
  click(`choice-${id(web)}-b`);
  assert.equal(waiting().length, 2);
  assert.ok(
    side.inbox
      .answers()
      .groups.flatMap((group) => side.inbox.answering.waiting(group))
      .every((ask) => !side.inbox.answering.isUnseen(ask)),
    "Send for all has both",
  );
  click(`send-${id(web)}`);
  later();
  await until(() => sent.length);
  assert.equal(sent[0][1], "hq");
  assert.match(sent[0][2], /to pass on to web, on "Ship it\?"/);
  assert.deepEqual(waiting(), [["nav", "b"]]);
});

// Which session asked can't be proven here: another can have its name, its terminal or its label by now, and the log's id comes from that label.
for (const [what, more] of [
  ["whose session is there", {}],
  ["whose name another session has", { labels: { "tc.session": "another-chat" } }],
  ["that HQ wrote down", { by: "hq" }],
])
  test(`a change to a pick ${what} goes to HQ alone, which hears whose it is`, async () => {
    const { by = "nav", labels = { "tc.session": "nav-chat" } } = more,
      sent = [],
      { inbox, cx, click, later } = await requested(
        [{ ...TWINS[0], by, answers: [{ ...TWINS[0].answers[0], who: "nav", asker: "nav-chat" }] }],
        {
          shared: SINCE,
          workers: [{ ...NAV(), labels }],
          hc: async (args) => {
            sent.push(args);
            return { code: 0, stdout: "", stderr: "" };
          },
        },
      ),
      [{ row }] = inbox.forHome().picks,
      id = `again ${row}-again ${row}`;
    inbox.changePick(row, cx);
    click(`choice-${id}-b`);
    click(`send-${id}`);
    later();
    await until(() => sent.length);
    assert.deepEqual(
      sent.map(([, to]) => to),
      ["hq"],
    );
    assert.match(sent[0][2], /^1b \(.*\)\n\nAnswered in the sidebar, to pass on to nav, on "Ship it\?"\.$/);
  });

test("a change opened before HQ got them all still says whose it is, and so do words left behind", async () => {
  const sent = [],
    { side, cx, click, later } = await requested([TWINS[0]], {
      shared: SINCE,
      workers: [NAV()],
      hc: async (args) => (sent.push(args), { code: 0, stdout: "", stderr: "" }),
    }),
    { answering, picks } = side.inbox,
    [{ one }] = picks.list,
    turns = async (n = 60) => {
      for (let i = 0; i < n; i++) await new Promise((done) => setImmediate(done));
    },
    own = () => host.state.shared["tc.side.answers"],
    keeps = (change) =>
      (host.state.shared = { ...host.state.shared, "tc.side.answers": { ...own(), ...structuredClone(change) } });
  side.inbox.changePick(one.row, cx);
  const [{ ask, ...rest }] = own().again,
    { whose: _, ...again } = ask.again,
    left = { ask: { ...ask, again }, note: "Words of mine", pick: null };
  keeps({ again: [{ ...rest, ask: { ...ask, again } }] });
  later();
  click(`choice-again ${one.row}-again ${one.row}-b`);
  click(`send-again ${one.row}-again ${one.row}`);
  later();
  await until(() => sent.length);
  assert.match(sent[0][2], /to pass on to nav/);
  await turns();

  // The version before had those words on their way to the session with that name. They come back, and the next press has HQ get them.
  sent.length = 0;
  keeps({ again: [], wrote: [left] });
  Object.assign(host.state, { boxes: () => "draft", arrived: () => "no" });
  void answering.sendLeft(left, { address: "nav", name: "nav" }, cx);
  await turns(6);
  answering.outgoing.clear(); // As a new sidebar has it.
  keeps({ sending: Object.fromEntries(Object.keys(own().sending).map((id) => [id, Date.now() - 66_000])) });
  globalThis.tcBeats?.clear();
  host.state.boxes = () => "empty";
  cx.sleep = () => turns(1);
  for (let i = 0; i < 2; i++) answering.resume(cx);
  await turns();
  assert.deepEqual(sent, []);
  assert.match(answering.leavingOf(left).why, /HQ passes these on now/);
  assert.equal(own().wrote.length, 1, "they're still there");
  await answering.sendLeft(left, answering.takes(left), cx);
  assert.equal(sent[0][1], "hq");
  assert.match(sent[0][2], /Words of mine\n\nAnswered in the sidebar, to pass on to nav\.$/);
});

test("a change is logged in the place of what was picked, though its doc is gone", async () => {
  const { side, cx } = await requested([TWINS[0]], { shared: SINCE, workers: [NAV()] }),
    { one } = side.inbox.picks.list[0];
  assert.equal(one.doc, null, "gone");
  side.inbox.changePick(one.row, cx);
  const [{ ask }] = host.state.shared["tc.side.answers"].again,
    { recorded } = await loadMod("../shared/decision.js"),
    { answered } = await loadMod("../shared/decision.js"),
    logged = { ...ask, key: ask.again.key, path: ask.again.path },
    [row] = answered([
      {
        at: 1,
        answers: recorded([logged], { [logged.key]: { pick: "b", note: "" } }, { to: "nav", path: logged.path }),
      },
    ]);
  assert.equal(row.row, one.row);
});

test("opening and closing a change keeps what the board's own question was answered with, and another window's stays open", async () => {
  const { side, cx } = await requested([decided({}, " Over b, wait for Monday.")], { shared: SINCE, workers: [NAV()] }),
    kept = () => host.state.shared["tc.side.answers"],
    { answering } = side.inbox;
  host.state.shared["tc.side.answers"] = { ...kept(), said: { "board-41": { pick: "a", sent: 5, to: "nav" } } };
  side.inbox.changePick("#41", cx);
  const other = new answering.constructor();
  other.closeAgain();
  assert.equal(kept().again.length, 1, "it's open in the first");
  answering.opened = null;
  answering.closeAgain();
  assert.equal(kept().again.length, 0);
  assert.deepEqual(kept().said, { "board-41": { pick: "a", sent: 5, to: "nav" } });
});

test("words sent to change one with no number aren't left over after", async () => {
  const sent = [],
    { side, cx, click, later } = await requested(
      [
        {
          ...decided({ id: "", key: "k9", title: "Which color?" }, " Over b, red."),
          more: "Which color? Picked a, yes, push it. Over b, red.",
        },
      ],
      {
        shared: SINCE,
        workers: [NAV()],
        hc: async (args) => {
          sent.push(args);
          return { code: 0, stdout: "", stderr: "" };
        },
      },
    ),
    { row } = side.inbox.picks.list[0].one,
    { answering } = side.inbox;
  side.inbox.changePick(row, cx);
  const ask = () => side.inbox.answers().groups.at(-1).asks[0];
  answering.note(ask(), "wait");
  answering.note(ask(), "wait for Monday");
  assert.deepEqual(answering.left(side.inbox.answers().groups, { hq: true, board: true, docs: true }), []);
  click(`send-again ${row}-again ${row}`);
  later();
  await until(() => sent.length && !answering.outgoing.size);
  assert.match(sent[0][2], /wait for Monday/);
  assert.deepEqual(host.state.shared["tc.side.answers"].wrote, []);
});

test("one that finishes under the pointer stays in the folded line till the pointer is off", async (t) => {
  const pass = minutes(t);
  const { side, cx, at } = await requested(
    [decided({ id: "41" }), decided({ id: "42", key: "board-42", title: "Which color?", who: "web" })],
    {
      shared: SINCE,
      workers: [NAV(), worker("web", { status: "working" })],
    },
  );
  assert.match(text(at("picks-on")), /Picks being worked on2/);
  side.inbox.on.add("list");
  host.state.terminals.find(({ address }) => address === "web").status = "done";
  side.inbox.lookAtPicks(cx);
  pass();
  side.inbox.lookAtPicks(cx);
  assert.match(text(at("picks-on")), /Picks being worked on2/);
  side.inbox.on.clear();
  side.inbox.lookAtPicks(cx);
  assert.equal(side.inbox.picks.shown.filter(({ on }) => on === "picks-on").length, 1);
  assert.equal(pickSays(side, "#42"), "Web has finished", "by who asked, though another's name is on the message");
});

test("a press on a pick opens the doc while the doc still has the question, though HQ worded it shorter", async () => {
  const doc = "/docs/menu.md",
    one = decided({ id: "41", title: "Which menu?", doc, says: "list" }, " Over b, sections."),
    kept = (questions) => [{ path: doc, title: "Menu", at: 1, needs: true, questions }],
    asks = { id: "41", key: "q41", title: "Which menu should the settings page have?" };
  for (const [options, opens] of [
    [["List", "Sections"], true],
    [["something else", "and another"], false],
  ]) {
    const { side, cx } = await requested([one], {
      shared: {
        ...SINCE,
        "tc.docs.questions": kept([
          { ...asks, options: options.map((label, i) => ({ letter: "ab"[i], label, why: "" })) },
        ]),
      },
      workers: [NAV()],
    });
    side.inbox.picks.list[0].one.doc = doc; // This one is on the disk.
    host.ran.length = 0;
    side.inbox.changePick(side.inbox.picks.list[0].one.row, cx);
    assert.equal(JSON.stringify(host.ran).includes("tc-docs.read"), opens);
    assert.equal(host.state.shared["tc.side.answers"]?.again?.length ?? 0, opens ? 0 : 1);
  }
});

const own = { program: { agent: true, icon: "icons/claude.svg" } };
test("each is labeled with who it is once, so a terminal finds it, and with nothing new there's no write", async () => {
  const { side, tick } = await part("agents", { workers: [worker("nav", own), worker("docs", own)] }),
    labels = [];
  host.state.hc = async (args) => {
    labels.push(args);
    const [, address, label] = args,
      [key, value] = label.split("=");
    host.state.terminals = host.state.terminals.map((k) =>
      k.address === address ? { ...k, labels: { ...k.labels, [key]: value } } : k,
    );
    return { code: 0, stdout: "", stderr: "" };
  };
  side.agents.labelled.clear();
  tick(60_000);
  const animals = host.state.shared["tc.side.animals"];
  assert.deepEqual(
    labels.map(([what, address, label]) => [what, address, label]).sort(),
    ["docs", "nav"].map((name) => ["label", name, `tc.character=${labelOf(animals[name])}`]),
    "and HQ, which stays HQ, has none",
  );
  tick(60_000);
  tick(600_000);
  assert.equal(labels.length, 2, "it reads its own label back");
  assert.equal(host.state.shared["tc.side.animals"], animals, "the same object, so no panel is drawn for it");
});

test("a session keeps who it is through a sidebar that starts with nothing kept", async () => {
  const labels = { "tc.character": "lion" },
    { tick } = await part("agents", { workers: [worker("nav", { ...own, labels }), worker("docs", own)] });
  tick();
  assert.equal(host.state.shared["tc.side.animals"].nav, "lion");
  assert.notEqual(host.state.shared["tc.side.animals"].docs, "lion");
});

test("everyone keeps the animal they had from before that was saved under its new name", async () => {
  const { tick } = await part("agents", { workers: [worker("nav", own), worker("docs", own)] });
  host.state.shared = {
    ...host.state.shared,
    "tc.side.animals": undefined,
    "tc.side.worn": { nav: "octopus", docs: "narwhal" },
  };
  const { animalAt } = await loadMod("../shared/who.js");
  assert.deepEqual(["nav", "docs"].map(animalAt), ["octopus", "narwhal"], "also before the sidebar has moved it");
  tick(60_000);
  const { "tc.side.animals": now, "tc.side.worn": was } = host.state.shared;
  assert.deepEqual([now.nav, now.docs, was ?? null], ["octopus", "narwhal", null]);
});

test("one that turns out to be HQ gives its character back, on its terminal too", async () => {
  const { side, tick } = await part("agents", { workers: [worker("nav", own)] }),
    labels = [],
    animals = () => host.state.shared["tc.side.animals"];
  host.state.hc = async (args) => (labels.push(args), { code: 0, stdout: "", stderr: "" });
  side.agents.labelled.clear();
  const hqAt = host.state.terminals.find((k) => k.labels?.["tc.agent"] === "hq").address;
  host.state.shared["tc.side.animals"] = { [hqAt]: "lion" };
  host.state.terminals = host.state.terminals.map((k) =>
    k.address === hqAt ? { ...k, labels: { ...k.labels, "tc.character": "lion" } } : k,
  );
  tick(60_000);
  assert.deepEqual(Object.keys(animals()), ["nav"]);
  assert.ok(labels.some(([, address, label]) => address === hqAt && label === "tc.character="));
  const kept = animals();
  tick(60_000);
  assert.equal(animals(), kept, "and then it's left as it is");
});

test("what's alive in the hills turns in the sidebar's own view with nothing beside it that makes a turn dear", async () => {
  const { side, cx, look, later } = await sidebarOf([], { workers: [NAV()] });
  const wheels = () => turning(side.render(cx)).turns.filter(({ at }) => /^(hills-lives|alive)-/.test(at));
  for (let i = 0; i < 200 && !wheels().length; i++) {
    look();
    later();
  }
  look(); // Until what's drawn in place at first has a view of its own.
  assert.ok(wheels().length > 12, `${wheels().length}`); // Without those that whoever stands there is in front of, by where that is.
  assert.ok(wheels().every(({ within }) => within === null));
  assert.deepEqual(dear(side.render(cx)), []);
});

test("what a doc's first line asks is in the list once, when a question or a request there asks it already", async () => {
  const at = Date.now(),
    path = "/fake/home/docs/ring/plan.md",
    needs = (ask) => ({
      "tc.docs.shows": { t9: "home" },
      "tc.docs.needs": [{ path, title: "Every icon", ask, at, asked: at }],
      "tc.docs.questions": [],
    }),
    kinds = (inbox) => inbox.side.inbox.forHome().items.map(({ kind }) => kind),
    board = "## Needs you\n- **461.** docs: is it the ring, or rounded spokes? (a, pick: the ring / b: spokes).\n";
  const look = async (ask, files = {}) => {
    const inbox = await part("inbox", { files, shared: needs(ask) });
    inbox.tick();
    return inbox;
  };
  assert.deepEqual(kinds(await look("Is it the ring, or rounded spokes?", { "board.md": board })), ["question"]);
  assert.deepEqual(kinds(await look("Is the menu too wide?", { "board.md": board })), ["question", "doc"]);

  const inbox = await look("Close the window and open it again"),
    ask = {
      number: 957,
      stands: "needs-you",
      title: "Find why the window closed",
      more: "Close it once",
      links: [path],
      by: "ring",
    };
  assert.deepEqual(kinds(inbox), ["doc"]);
  inbox.side.inbox.asks = [{ ...ask, steps: ["Close the window and open it again", "Look at the sidebar"] }];
  assert.deepEqual(kinds(inbox), [], "the request says what to do");
  inbox.side.inbox.asks = [ask];
  assert.deepEqual(kinds(inbox), ["doc"], "with no steps the doc is what says it");
  inbox.side.inbox.asks = [{ ...ask, steps: ["Delete the old icons", "Look at the sidebar"] }];
  assert.deepEqual(kinds(inbox), ["doc"], "the request asks something else of the same doc");

  inbox.side.inbox.asks = [{ ...ask, steps: ["Close the window and open it"] }];
  assert.deepEqual(kinds(inbox), ["doc"], "a step that's only the first part of it leaves the rest unasked");
  const both = [{ ...ask, steps: ["Close the window and open it again"] }];
  inbox.side.inbox.asks = both;
  assert.deepEqual(kinds(inbox), []);
  inbox.side.inbox.asks = [{ ...both[0], project: "another-one" }];
  assert.deepEqual(kinds(inbox), ["doc"], "in another project the switch can hide the request alone");
  inbox.side.inbox.asks = both;
  inbox.side.inbox.settled.it.set(957, { press: { number: 957, at: Date.now(), as: "dropped", ask: both[0] } });
  assert.deepEqual(kinds(inbox), ["doc"], "you settled the request, and the log hasn't read it yet");

  // Few words can be anyone's, and what hid it can be settled first: neither leaves a doc that waits nowhere.
  const common = "## Needs you\n- **461.** shop: does this look right? (a, pick: yes / b: no).\n";
  assert.deepEqual(kinds(await look("Does this look right?", { "board.md": common })), ["question", "doc"]);
  const answered = await look("Is it the ring, or rounded spokes?", {
    "board.md": board.replace("docs:", "docs (live now):"),
  });
  assert.ok(kinds(answered).includes("doc"), "the question is live already, and the doc still asks");
});
