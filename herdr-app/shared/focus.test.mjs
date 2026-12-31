import { test as always } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, nested } from "../test/fake-host.mjs";

// Switched off in lists.js, each panel asks Herdr itself again, and none of this holds.
const { NO_SELECTION } = await loadMod("../shared/lists.js"),
  test = (name, run) => always(name, { skip: !NO_SELECTION && "NO_SELECTION is off" }, run);
const tick = () => new Promise((done) => setImmediate(done));
const { by: errors } = (globalThis.tcErrors ??= { by: new Map(), saving: null, since: 0 });

// Herdr's side of it, by its source (window.rs, `publish_model`): one state, from which it says the spaces, the panes and the focus together.
// `asked` has who asked for the two that change at each step of a selection, since Herdr draws those from then on.
function herdr() {
  const s = {
    space: 0,
    // Each space's tabs, each its panes. One with no terminal is a page of ours.
    spaces: [
      [[{ id: "p1", t: "t1", status: "working" }, { id: "p2" }], [{ id: "p3", t: "t3", status: null }]],
      [[{ id: "p4", t: "t4", status: "idle" }]],
    ],
    tab: [0, 0],
    pane: { p1: 0, p3: 0, p4: 0 },
    over: null, // The terminal of a window over the page.
    swapped: {},
    alone: null, // An agent with no pane, as a layout can show.
    picked: null,
  };
  const asked = new Set();
  let who = null;
  const tabOf = (i) => s.spaces[i][s.tab[i]],
    inPane = () => {
      const tab = tabOf(s.space);
      return tab?.[Math.min(s.pane[tab[0]?.id] ?? 0, tab.length - 1)] ?? null;
    };
  const terminals = () =>
    ["t1", "t3", "t4", "h1", "h2"].map((address) => ({
      address,
      status: "working",
      selection: address === inPane()?.t ? s.picked : null,
    }));
  const focused = () => {
    const tab = tabOf(s.space),
      at = inPane();
    if (!at) return null;
    const first = s.spaces.flat(2).find((one) => one.status)?.t ?? null,
      on = { space: `s${s.space}`, tab: `s${s.space}-${s.spaces[s.space].indexOf(tab)}`, selection: s.picked };
    const agent = s.alone ?? (at.status ? at.t : first);
    if (s.over) return { ...on, pane: null, terminal: s.over, shown: null, agent, cwd: `/${s.over}` };
    return { ...on, pane: at.id, terminal: at.t ?? null, shown: s.swapped[at.id] ?? null, agent, cwd: at.cwd ?? null };
  };
  host.reset({ isWhole: true });
  Object.defineProperties(host.state, {
    terminals: { get: () => (asked.add(who), terminals()) },
    focused: { get: () => (asked.add(who), focused()) },
    spaces: {
      get: () =>
        s.spaces.map((tabs, i) => ({
          id: `s${i}`,
          active: i === s.space,
          tabs: tabs.map((_panes, j) => ({ id: `s${i}-${j}`, active: j === s.tab[i] })),
        })),
    },
    panes: {
      get: () =>
        s.spaces.flatMap((tabs, i) =>
          tabs.flatMap((panes, j) =>
            panes.map((one) => ({
              pane: one.id,
              tab: `s${i}-${j}`,
              terminal: one.t ?? null,
              status: one.status ?? null,
              cwd: one.cwd ?? null,
              focused: !s.over && i === s.space && j === s.tab[i] && one === inPane(),
            })),
          ),
        ),
    },
  });
  // The fake has `asked` for the panels alone, and what a test itself wants to know is nobody's.
  const as = (name, work) => {
    const was = who;
    who = name;
    try {
      return work();
    } finally {
      who = was;
    }
  };
  // As Herdr says it, but for the selection, and the first agent of the list where you're in none, or it's under a window.
  const truth = () =>
    as("the test", () => {
      const now = focused();
      if (!now) return null;
      const { selection: _picked, ...rest } = now,
        isYours = s.alone || (!s.over && rest.agent === inPane().t);
      return { ...rest, agent: isYours ? rest.agent : null };
    });
  return { s, as, asked, truth, inPane };
}

const plain = (at) => at && { ...at };
// A panel, or the row that reads for all. `sees` is what its last draw was told.
async function panel(h, name, reads = (at) => ({ ...at }), code = null) {
  code ??= await loadMod("../shared/lists.js"); // Each mod has its own copy, and all the views of one share that.
  const { drawOf, focusFor, terminalsFor, follow, lend } = code,
    timers = [],
    later = [],
    motion = { used: new Set(), own: null, panel: name },
    one = { name, code, woken: 0, sees: undefined };
  const cx = {
    notify: () => one.woken++,
    spawn: (task) => task(cx),
    timer: {
      every: (ms, run) => timers.push({ ms, run }),
      after: (ms, run) => (ms ? later.push({ at: Date.now() + ms, run }) : run(cx)),
    },
  };
  return Object.assign(one, {
    now: () => h.as(name, () => plain(focusFor(null))),
    draw() {
      one.woken = 0;
      h.as(name, () => {
        motion.used = drawOf(motion);
        const at = focusFor(motion.used);
        one.sees = at && reads(at);
        terminalsFor(motion.used);
        follow(motion, cx);
      });
    },
    lend: () => h.as(name, () => lend(motion, cx)),
    beat: () => h.as(name, () => timers.forEach(({ ms, run }) => Date.now() % ms || run(cx))),
    // What it asked for once some time has gone by.
    comes: () =>
      h.as(name, () => {
        for (const one of later.splice(0)) one.at <= Date.now() ? one.run(cx) : later.push(one);
      }),
  });
}
async function open(t, names = ["row", "agents", "tabs", "a page"], reads = {}) {
  t.mock.timers.enable({ apis: ["Date"], now: 900_000 });
  globalThis.tcSelecting = undefined;
  errors.clear();
  const h = herdr(),
    all = [];
  // Nobody reads for them yet. Emptied and not replaced, since the panels that other tests load go on with the same one.
  const lists = (globalThis.tcLists ??= {});
  for (const key of Object.keys(lists)) delete lists[key];
  Object.assign(lists, { lender: null, ears: new Set() });
  for (const name of names) all.push(await panel(h, name, reads[name], name === "a page" ? all[0].code : null));
  const [row, ...others] = all;
  // The row's timers, and whoever was woken draws.
  const pass = async (ms = 900) => {
    for (let i = 0; i < ms; i += 30) {
      t.mock.timers.tick(30);
      row.beat();
      await tick();
      for (const one of others) if (one.woken) one.draw();
      await tick();
    }
  };
  return { ...h, all, row, others, pass };
}
const draws = (list) => list.forEach((one) => one.draw());

test("each step of a selection is news to the row alone, and nobody else ever asks Herdr for what changes with it", async (t) => {
  const { s, all, row, others, asked, pass } = await open(t);
  row.lend();
  draws(all);
  await pass();
  for (let i = 0; i < 40; i++) {
    s.picked = { start: { row: 1, col: 1 }, end: { row: i, col: 2 } };
    row.draw(); // Which Herdr draws, as it asked.
    await tick();
    assert.deepEqual(
      others.map(({ woken }) => woken),
      [0, 0, 0],
    );
    t.mock.timers.tick(16);
    row.beat();
  }
  assert.deepEqual([...asked], ["row"]);
  assert.equal("selection" in others[0].now(), false);
});

// What Herdr's lists have is right at once, in whichever order the panels draw, and the rest as soon as the row has looked. `isHidden` is
// with no row on screen, as under a sidebar that's put away: its timers go on.
const place = (at) => at && [at.space, at.tab, at.pane, ...(at.pane ? [at.terminal, at.cwd] : [])];
const DOES = {
  tab: (s, n) => (s.tab[s.space] = n(s.spaces[s.space].length)),
  space: (s, n) => (s.space = n(s.spaces.length)),
  pane: (s, n) => {
    const tab = s.spaces[s.space][s.tab[s.space]];
    if (tab?.length) s.pane[tab[0].id] = n(tab.length);
  },
  over: (s, n) => (s.over = [null, "h1", "h2"][n(3)]),
  swapped: (s, n) => (s.swapped.p1 = [null, "h1", "h2"][n(3)]),
  alone: (s, n) => (s.alone = [null, "h1"][n(2)]),
  folder: (s, n) => (s.spaces[0][0][0].cwd = `/code/${n(3)}`),
  status: (s, n) => (s.spaces[0][n(2)][0].status = [null, "idle", "working"][n(3)]),
  opens: (s, n) => s.spaces[0][0].push({ id: `new-${n(1e6)}`, t: "t3", status: "idle" }),
  closes: (s) => s.spaces[0][0].length > 1 && s.spaces[0][0].pop(),
  empties: (s) => s.spaces[1].splice(0, 1),
  picks: (s, n) => (s.picked = n(2) ? { end: n(50) } : null),
};
for (const isHidden of [false, true])
  test(`where you are is as Herdr says after anything you do, ${isHidden ? "with the row out of sight" : "in every panel"}`, async (t) => {
    for (let seed = 1; seed <= 40; seed++) {
      let at = seed * 7919;
      const n = (most) => (at = (at * 48271) % 2147483647) % most,
        h = await open(t),
        { s, all, row, others, truth, asked, pass } = h,
        did = [];
      row.lend();
      draws(all);
      await pass();
      for (let i = 0; i < 12; i++) {
        const name = Object.keys(DOES)[n(Object.keys(DOES).length)],
          was = place(truth()),
          lists = JSON.stringify([host.state.spaces, host.state.panes]);
        DOES[name](s, n);
        did.push(name);
        const says = `seed ${seed}: ${did}`,
          moves = `${place(truth())}` !== `${was}`;
        for (const one of others) {
          const now = one.now();
          assert.deepEqual(place(now), place(truth()), says);
          if (moves && now)
            assert.ok([null, truth().shown].includes(now.shown), `${says}, with what was shown elsewhere`);
        }
        const moved = lists !== JSON.stringify([host.state.spaces, host.state.panes]),
          drawn = [...(moved ? others : []), ...(isHidden ? [] : [row])];
        draws(drawn.sort(() => n(3) - 1)); // In one frame, in any order.
        for (const one of drawn) if (one !== row) assert.deepEqual(place(one.sees), place(truth()), says);
        await tick();
        await pass(30);
        for (const one of others) assert.deepEqual(one.now(), truth(), `${says}, a moment later`);
        await pass();
        for (const one of others) assert.deepEqual(one.sees, truth(), `${says}, drawn`);
      }
      assert.deepEqual([...asked], ["row"]);
      t.mock.timers.reset();
    }
  });

test("with no space marked as yours, where you are is as the row last heard", async (t) => {
  const { row, others, truth } = await open(t);
  row.lend();
  const { spaces } = host.state;
  Object.defineProperty(host.state, "spaces", { get: () => spaces.map((one) => ({ ...one, active: false })) });
  assert.deepEqual(place(others[0].now()), place(truth()));
});

test("going to another tab wakes nobody a second time", async (t) => {
  const { s, all, others, row, pass } = await open(t);
  row.lend();
  draws(all);
  await pass();
  for (const tab of [1, 0]) {
    s.tab[0] = tab;
    draws([...others, row]);
    await tick();
    assert.deepEqual(
      others.map(({ woken }) => woken),
      [0, 0, 0],
    );
    await pass();
  }
  s.pane.p1 = 1; // A page, beside which Herdr names the first agent of the list.
  draws([...others, row]);
  await tick();
  assert.equal(others[0].woken, 0);
});

test("with no row, or once it's gone, one panel reads for the others and they still know where you are", async (t) => {
  const { s, row, others, truth, asked } = await open(t);
  draws(others);
  assert.deepEqual([...asked], ["agents"]);
  row.lend();
  t.mock.timers.tick(6000); // It stopped, or never came back from an update.
  asked.clear();
  s.tab[0] = 1;
  draws(others);
  for (const one of others) assert.deepEqual(one.sees, truth());
  t.mock.timers.tick(100);
  for (const one of others) one.comes();
  await tick();
  s.over = "h1";
  draws(others);
  for (const one of others) assert.deepEqual(one.now(), truth());
  assert.equal(asked.size, 1);
});

test("one that reads in the row's place, and is seldom drawn, goes on alone", async (t) => {
  const { row, others, asked } = await open(t);
  row.lend();
  t.mock.timers.tick(6000);
  asked.clear();
  draws(others);
  for (let i = 0; i < 4; i++) {
    t.mock.timers.tick(600);
    draws(others.slice(1));
    t.mock.timers.tick(600);
    for (const one of others) one.comes();
  }
  assert.deepEqual([...asked], ["agents"]);
});

test("once the row is gone, a window that opens over the page is known a moment later, and a row that was only held up stays the one that asks", async (t) => {
  // Three of its looks, and as long as a computer sleeps. It's gone, or all of that stood still.
  for (const [isGone, ms] of [true, false].flatMap((isGone) => [1800, 6000, 3_600_000].map((ms) => [isGone, ms]))) {
    const { s, all, row, others, truth, asked } = await open(t);
    row.lend();
    draws(all);
    t.mock.timers.tick(ms); // Its beat isn't due yet, only its quick look.
    if (ms !== 1800 || isGone) s.over = "h1"; // With nothing new at all the row still comes before the second look.
    draws(others);
    await tick();
    for (let i = 0; i < 6; i++) {
      t.mock.timers.tick(30);
      if (!isGone) row.beat();
      for (const one of others) one.comes();
      await tick();
      for (const one of others) if (one.woken) one.draw();
    }
    const says = `${isGone ? "gone" : "held up"} for ${ms}`;
    for (const one of others) assert.deepEqual([one.now(), one.sees], [truth(), truth()], says);
    assert.equal([...asked].filter((one) => one !== "row").length, isGone ? 1 : 0, says);
    t.mock.timers.reset();
  }
});

test("a page of the row's own mod, which shares its code, never asks Herdr itself, and one alone takes the row's place", async (t) => {
  const { s, all, row, others, truth, asked, pass } = await open(t, ["row", "a page", "tabs"]);
  row.lend();
  draws(all);
  await pass();
  s.over = "h1";
  draws(all);
  await pass();
  assert.deepEqual([...asked], ["row"]);
  t.mock.timers.tick(6000);
  asked.clear();
  for (let i = 0; i < 4; i++) {
    draws(others);
    t.mock.timers.tick(600);
    for (const one of others) one.comes();
    await tick();
  }
  assert.equal(asked.size, 1);
  assert.deepEqual(others[1].now(), truth());
});

test("a window that opens over the page draws again only what shows which terminal is in it, and without a wait", async (t) => {
  const { s, all, row, others } = await open(t, undefined, { tabs: ({ tab, pane }) => ({ tab, pane }) });
  row.lend();
  draws(all);
  t.mock.timers.tick(990);
  row.beat();
  s.over = "h1";
  draws(others); // Herdr draws them, before the row.
  row.draw();
  await tick();
  assert.deepEqual(
    others.map(({ woken }) => woken),
    [1, 0, 1],
  );
});

const cx = {
  ...{ new: (View, props) => nested(View, props, cx), notify() {}, spawn() {}, sleep: tick, bind_keys() {} },
  focus_handle: () => ({ focus() {}, is_focused: () => false }),
  timer: { every() {}, after() {} },
  theme: () => ({ typography: { mono: "x", mono_md: { size: 13 } } }),
  stop_propagation() {},
};
const agent = (address) => ({
  ...{ address, state: "live", cwd: "/worktree", report: {}, labels: {} },
  program: { key: "claude", name: "Claude Code", agent: true },
});
for (const mod of ["tc-files", "tc-changes"])
  test(`a helper's window over its chat, in the same folder, has ${mod} load nothing again`, async () => {
    let isOver = false;
    const at = { space: "s", tab: "tab", shown: null, agent: "t1", cwd: "/worktree" };
    host.reset({
      props: { bare: true },
      spaces: [{ id: "s", active: true, folder: "/space", tabs: [{ id: "tab", active: true }] }],
      terminals: [agent("t1"), agent("h1")],
    });
    Object.defineProperties(host.state, {
      panes: {
        get: () => [{ pane: "p", tab: "tab", terminal: "t1", cwd: "/worktree", status: "working", focused: !isOver }],
      },
      focused: { get: () => ({ ...at, ...(isOver ? { pane: null, terminal: "h1" } : { pane: "p", terminal: "t1" }) }) },
    });
    globalThis.tcLists.lender = null;
    const row = await loadMod("../shared/lists.js"),
      timers = [];
    row.lend({ used: new Set() }, { timer: { every: (_ms, run) => timers.push(run), after() {} } });
    const { default: Panel } = await loadMod(`${mod}/main.js`),
      panel = new Panel();
    panel.init({ bare: true }, cx);
    const loads = [],
      { refresh } = panel;
    panel.refresh = function (...given) {
      loads.push(this.location().cwd);
      return refresh.apply(this, given);
    };
    const draw = () => {
      panel.asked = null;
      panel.render(cx);
      return panel.location();
    };
    draw();
    loads.length = 0;
    isOver = true;
    const { cwd, target } = draw();
    assert.deepEqual([cwd, target, loads], ["/worktree", "t1", []], "as it was, until the row has looked");
    for (const run of timers) run();
    assert.deepEqual([draw().target, loads], ["h1", []]);
  });

test("no panel asks Herdr for the terminals or the focus as it starts, when the row may not be there yet", async () => {
  for (const [mod, props] of [
    ["tc-docs", null],
    ["tc-side", { part: "lists" }],
    ["tc-side", { part: "top" }],
    ["tc-tabs", null],
    ["tc-changes", { bare: true }],
    ["tc-changes", {}],
    ["tc-files", { bare: true }],
    ["tc-files", {}],
  ]) {
    host.reset({
      props,
      spaces: [{ id: "s", active: true, folder: "/space", tabs: [{ id: "tab", active: true }] }],
      panes: [{ pane: "p", tab: "tab", mod: "tc-docs", terminal: null, focused: true }],
    });
    const asked = [];
    for (const [key, value] of [
      ["terminals", [agent("t1")]],
      ["focused", { space: "s", tab: "tab", pane: "p", terminal: null, shown: null, agent: "t1" }],
    ])
      Object.defineProperty(host.state, key, { get: () => (asked.push(key), value) });
    globalThis.tcLists.lender = null;
    const { default: Panel } = await loadMod(`${mod}/main.js`);
    asked.length = 0;
    new Panel().init(props, cx);
    assert.deepEqual(asked, [], `${mod} ${JSON.stringify(props)}`);
  }
});

test("a row that comes back doesn't take what another kept meanwhile for its own", async (t) => {
  const { s, row, others, truth, pass } = await open(t);
  row.lend();
  draws([row, ...others]);
  t.mock.timers.tick(6000);
  s.swapped.p1 = "h1";
  draws(others);
  s.swapped.p1 = null;
  await pass(1500);
  assert.deepEqual(others[1].now(), truth());
});

test("one line says so when Herdr draws every panel at each step of a selection again, and only then", async (t) => {
  const { s, all, row, others, pass } = await open(t);
  row.lend();
  draws(all);
  await pass();
  const select = async (steps, alsoDrawn, ms = 16) => {
    for (let i = 0; i < steps; i++) {
      s.picked = { end: i };
      draws([...alsoDrawn(i), row]);
      await tick();
      t.mock.timers.tick(ms);
    }
    s.picked = null;
    row.draw();
    t.mock.timers.tick(5000);
  };
  await select(60, () => []);
  await select(60, () => others.slice(0, 2)); // Two that move by themselves.
  await select(60, (i) => (i % 5 ? [] : others)); // A session's news.
  await select(60, () => others, 1500); // One step at a time, each its own.
  assert.deepEqual([...errors.values()], []);
  await select(18, () => others); // And letting go of it is one more.
  assert.equal(errors.size, 0);
  await select(60, () => others);
  assert.equal(errors.size, 1);
  const [{ says, trace }] = errors.values();
  assert.match(says, /each step of a selection/);
  assert.match(trace[0], /a page \d+ times, agents \d+ times, tabs \d+ times/);
});
