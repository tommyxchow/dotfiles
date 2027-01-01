import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  host,
  loadMod,
  find,
  findAll,
  icons,
  kids,
  style,
  text,
  theme,
  focus_handle,
  nested,
  windowOf,
} from "../../test/fake-host.mjs";
import { bars } from "../../test/bars.mjs";
import { dear, turning } from "../../test/turning.mjs";
import { keepRows } from "../../test/kept-rows.mjs";

// A real theme, for a test about which color is which: the stand-in's are only names.
const TIDY = (({ colors, ...rest }) => ({ ...rest, ...colors }))(
  JSON.parse(readFileSync(new URL("../../themes/tidy-dark.json", import.meta.url), "utf8")),
);

// Runs each task a list spawns, so a test can wait for the badge script.
function context() {
  const tasks = [];
  const after = [],
    cx = {
      new: (View, props) => nested(View, props, cx),
      focus_handle,
      timer: { every() {}, after: (_ms, fn) => after.push(fn) },
      notify() {},
      stop_propagation() {},
      sleep: async () => {},
      spawn: (fn) => tasks.push(fn(cx)),
    };
  // `over` lets a fold that has started finish.
  return {
    cx,
    over: () => after.splice(0).forEach((fn) => fn(cx)),
    settle: async () => {
      while (tasks.length) await tasks.shift();
    },
  };
}

const claude = { name: "Claude Code", key: "claude", agent: true };
const { characterOf } = await import("../../shared/agent-animals.js"),
  { asleep } = await import("../../shared/figure.js");
const agent = (address, status, extra = {}) => ({
  address,
  status,
  pane: `p-${address}`,
  tab: `tab-${address}`,
  space: "s1",
  space_name: "api",
  tab_name: "1",
  title: "",
  program: claude,
  seq: 1,
  pinned: false,
  focused: false,
  ...extra,
});
const reset = (state) => host.reset(state);
const space = (tabs) => [{ id: "s1", name: "api", tabs: tabs.map((id) => ({ id, name: "1" })) }];

const WORKER = "C:/repos/api-search";

test("a session you stopped partway is idle in the list, where Herdr says it finished", async () => {
  const list = (state) => {
    reset({
      agents: [agent("t1", "done")],
      terminals: [{ address: "t1", state: "live", status: state, turn: 1, report: { app: "claude-code", state } }],
      spaces: space(["tab-t1"]),
    });
    return listedAgents()[0].status;
  };
  const { listedAgents } = await loadMod("tc-side/agents.js");
  assert.deepEqual([list("done"), list("idle")], ["done", "idle"]);
});

test("every name is medium and has one brightness, and only one that needs you or went wrong is red, in the same place", async () => {
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { dress } = await loadMod("../shared/look.js"),
    t = Object.assign(dress(TIDY), { motion: theme().motion }),
    look = (el, name) =>
      findAll(el, (n) => text(n) === name && style(n, "truncate")).map((it) => [
        style(it, "text_color"),
        Boolean(style(it, "font_medium")),
      ]);
  for (const [status, focused, red] of [
    ["blocked", false, true],
    ["wrong", false, true],
    ["working", true, false],
    ["idle", true, false],
    ["working", false, false],
    ["done", false, false],
    ["idle", false, false],
  ]) {
    reset({
      theme: TIDY,
      agents: [agent("t1", status, { title: "nav", focused })],
      terminals: [
        { address: "t1", state: "live", status },
        { address: "t2", state: "live", status, parent: "t1", name: "helper", program: claude },
      ],
      spaces: space(["tab-t1"]),
    });
    const rows = new AgentList(context().cx, false).rows(t),
      at = (id) => rows.map((row) => find(row, id)).find(Boolean),
      says = `${status}${focused ? ", the one you're in" : ""}`;
    const ink = red ? t.needs_count : t.foreground;
    assert.deepEqual(look(at("agent-t1"), "nav"), [[ink, true]], says);
    // One that's done has nothing to read, so it's idle.
    if (status !== "done") assert.deepEqual(look(at("helper-t1-t2"), "Helper"), [[ink, true]], `a helper, ${says}`);
  }
});

test("an agent that works on while its question is open in the Inbox has a red name, and only until it's answered", async () => {
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { YOURS } = await loadMod("../shared/work-states.js"),
    { dress } = await loadMod("../shared/look.js"),
    { Motion } = await loadMod("../shared/motion.js"),
    t = dress(TIDY),
    motion = new Motion(),
    { cx } = context();
  reset({
    theme: TIDY,
    agents: [agent("t1", "working", { title: "nav" })],
    terminals: [{ address: "t1", state: "live", status: "working" }],
    spaces: space(["tab-t1"]),
  });
  const list = new AgentList(cx, false),
    names = () => {
      const row = list
        .rows(Object.assign(dress(TIDY), { motion }))
        .map((row) => find(row, "agent-t1"))
        .find(Boolean);
      return findAll(row, (n) => text(n) === "nav" && style(n, "truncate"));
    },
    at = () => names().at(-1),
    inks = () => names().map((n) => [style(n, "text_color"), style(n, "opacity") ?? 1]);
  assert.deepEqual(inks(), [[t.foreground, 1]]);
  host.state.shared[YOURS] = { t1: { says: "Answer 409: Does it go live?", id: "409", path: null, question: "409" } };
  // It comes in over the other, which holds its place.
  assert.deepEqual(inks(), [
    [t.foreground, 1],
    [t.needs_count, 0],
  ]);
  Object.assign(motion.asides.get("needs-t1"), { up: true });
  assert.deepEqual(inks(), [
    [t.foreground, 0],
    [t.needs_count, 1],
  ]);
  motion.asides.get("needs-t1").since -= 1000;
  assert.deepEqual(inks(), [[t.needs_count, 1]]);
  assert.equal(at().elementId, "needs-t1", "it keeps its policy, or it would go at once and not fade");
  assert.ok(style(at(), "transition"));
  assert.deepEqual(
    list.forHome().map(({ state, needs }) => [state, needs]),
    [["working", true]],
    "Home has it red too",
  );
  host.state.shared[YOURS] = {};
  assert.deepEqual(inks(), [
    [t.foreground, 1],
    [t.needs_count, 0],
  ]);
  // HQ's list has it as yours, with nothing in the Inbox to press.
  motion.asides.clear();
  host.state.shared[YOURS] = { t1: { says: "Try it on your phone", alone: true } };
  assert.deepEqual(inks(), [[t.foreground, 1]]);
});

// Its headings and rows, without the room under each group's last one.
const rowIds = (rows) => rows.map((r) => r.elementId).filter((id) => !id.startsWith("rows-end"));

test("rows are grouped by status, most urgent first, and that order drives agent navigation", async () => {
  reset({
    agents: [agent("t1", "working"), agent("t2", "blocked")],
    terminals: [
      { address: "t1", state: "live" },
      { address: "t2", state: "live" },
    ],
    spaces: space(["tab-t1", "tab-t2"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());

  assert.deepEqual(rowIds(rows), [
    "agent-section-status-blocked",
    "agent-t2",
    "agent-section-status-working",
    "agent-t1",
  ]);
  assert.match(text(rows[0]), /^Needs you/);
  assert.deepEqual(host.order, ["t2", "t1"]);
});

test("every agent stands under a heading, a pinned one too, whose group is first", async () => {
  reset({
    agents: [agent("t1", "working"), agent("t2", "idle", { pinned: true })],
    terminals: [
      { address: "t1", state: "live" },
      { address: "t2", state: "live" },
    ],
    spaces: space(["tab-t1", "tab-t2"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());
  assert.deepEqual(rowIds(rows), ["agent-section-pinned", "agent-t2", "agent-section-status-working", "agent-t1"]);
  const pinned = find({ children: rows }, "agent-t2");
  assert.equal(kids(kids(pinned)[0]).at(-1).elementId, "pin-slot-t2");
});

test("in the folded sidebar's card, where no group folds, its heading keeps the arrow's column empty, so words start in one line", async () => {
  reset({
    agents: [agent("t1", "working")],
    terminals: [{ address: "t1", state: "live" }],
    spaces: space(["tab-t1"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const list = new AgentList(context().cx, false);
  const first = () => kids(list.rows(theme()).find((r) => r.elementId === "agent-section-status-working"))[0];

  assert.equal(kids(first()).length, 1);
  list.within = { hide() {} };
  assert.equal(kids(first()).length, 0);
  assert.equal(style(first(), "w"), 14);
});

test("folded, the Pinned heading has the sign of one in it that needs you, went wrong or finished, also with no room for its name", async () => {
  const { AgentList } = await loadMod("tc-side/agents.js");
  for (const status of ["blocked", "done"]) {
    reset({
      agents: [agent("t1", "working"), agent("t2", status, { pinned: true, title: "nav work on the thing" })],
      terminals: [
        { address: "t1", state: "live" },
        { address: "t2", state: "live" },
      ],
      spaces: space(["tab-t1", "tab-t2"]),
      localStorage: { "groups.folded": '["pinned"]' },
    });
    const list = new AgentList(context().cx, true);
    list.width = 240;
    const heading = find({ children: list.rows(theme()) }, "agent-section-pinned"),
      { workState } = await loadMod("../shared/work-states.js"),
      isSign = (n) =>
        status === "done"
          ? n.arg === "mods/tc-docs/check.svg"
          : [style(n, "bg"), style(n, "text_color")].includes(workState(status).color(theme()));
    assert.equal(findAll(heading, isSign).length, 1, status);
  }
});

test("an agent whose helper needs you is told to the pages as one of those that do, and so is one of HQ's by space", async () => {
  const one = async (status, sort) => {
    reset({
      agents: [agent("hq", "working"), agent("t1", "working")],
      terminals: [
        { address: "hq", state: "live", status: "working", labels: { "tc.agent": "hq" }, program: claude },
        { address: "t1", state: "live" },
        { address: "k1", state: "live", parent: "t1", status },
        { address: "w1", state: "live", parent: "hq", name: "worker", status: "working", program: claude },
        { address: "k2", state: "live", parent: "w1", name: "helper", status, program: claude },
      ],
      spaces: [...space(["tab-hq", "tab-t1"]), { id: "s2", name: "web", tabs: [] }],
      shared: { "agents.sort": sort },
    });
    const { AgentList } = await loadMod("tc-side/agents.js"),
      list = new AgentList(context().cx, false);
    list.arrange();
    return { told: list.states(), groups: Object.fromEntries(list.forHome().map((a) => [a.address, a.group])) };
  };
  for (const sort of ["priority", "grouped"]) {
    const calm = await one("working", sort),
      asks = await one("blocked", sort);
    assert.deepEqual([calm.groups.t1, calm.groups.w1], ["working", "working"], sort);
    assert.deepEqual([asks.groups.t1, asks.groups.w1], ["blocked", "blocked"], sort);
    assert.notEqual(calm.told, asks.told, sort);
  }
});

test("the pages have an agent that just stopped in the group the sidebar still has it in, and where it stands once no sidebar is drawn", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  reset({
    agents: [agent("t1", "working"), agent("t2", "working")],
    terminals: [
      { address: "t1", state: "live" },
      { address: "t2", state: "live" },
    ],
    spaces: space(["tab-t1", "tab-t2"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    list = new AgentList(context().cx, false),
    group = () => list.forHome().find((a) => a.address === "t1").group;
  list.arrange();
  t.mock.timers.tick(5000);
  host.state.agents[0].status = "done";
  list.arrange();
  assert.equal(group(), "working");
  const heading = () => text(list.rows(theme()).find((row) => row.elementId === "agent-section-status-working"));
  assert.equal(heading(), "Working1", "though its heading counts only the one at work");
  t.mock.timers.tick(61_000);
  assert.equal(group(), "done");
});

// What Claude Code reported on 2026-12-09: HQ after its turn, holding its background wait.
const HQ_WAITING = {
  report: { app: "claude-code", msg: "ci-handoff build and waiting-state findings still running", state: "done" },
  records: { b4foqi6pe: { app: "claude-code", state: "working", title: "Wait on the two workers still running" } },
};

// `rows` as the headings with what's under each: "Working 2: t1 t2".
const under = (list) => {
  const said = [];
  for (const row of list.rows(theme())) {
    const id = row.elementId ?? "";
    if (id.startsWith("agent-section-")) said.push(`${text(row)}:`);
    else if (/^agent-t\d+$/.test(id)) said.push(`${said.pop()} ${id.slice(6)}`);
  }
  return said;
};
const lies = (list, address) => {
  const row = list.rows(theme()).find(({ elementId }) => elementId === `agent-${address}`);
  return findAll(row, (n) => /-naps/.test(n.arg)).length > 0;
};
const WATCHES = {
  report: { app: "claude-code", msg: "Pushed", state: "done" },
  records: { b1: { app: "claude-code", state: "working", title: "Watch CI" } },
};
async function waiters(t, all, { persist = false } = {}) {
  t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  reset({
    agents: Object.keys(all).map((address) => agent(address, all[address].is ?? "working")),
    terminals: Object.entries(all).map(([address, { is: status = "working", ...more }], i) => ({
      address,
      state: "live",
      status,
      program: claude,
      created_ms: i + 1,
      ...more,
    })),
    spaces: space(Object.keys(all).map((address) => `tab-${address}`)),
    localStorage: { "idle.open": "true" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    list = new AgentList(context().cx, persist);
  list.width = 480;
  host.state.shared["tc.side.animals"] = Object.fromEntries(
    Object.keys(all).map((address, i) => [address, ["dog", "cat", "fox", "horse"][i]]),
  );
  return {
    list,
    next: () => new AgentList(context().cx, persist),
    // The next draw, `ms` later, with `is` what each says now.
    after(ms, is = {}) {
      t.mock.timers.tick(ms);
      for (const [address, more] of Object.entries(is)) {
        Object.assign(
          host.state.terminals.find((one) => one.address === address),
          more,
        );
        if (more.status) host.state.agents.find((one) => one.address === address).status = more.status;
      }
      list.arrange();
      return under(list);
    },
    // How it stands in each place that draws it.
    stands: (address) => {
      const home = list.forHome().find((one) => one.address === address),
        hills = list.pets().find((one) => one.address === address);
      return {
        state: [...new Set([home.state, hills.state])].join(),
        group: home.group,
        asleep: [...new Set([asleep(home), asleep(hills), lies(list, address)])].join(),
      };
    },
  };
}
const OVER = { report: { app: "claude-code", msg: "Pushed", state: "done" }, records: {} },
  AT_WORK = { report: { app: "claude-code", msg: "Reading", state: "working" }, records: {} };

test("one that only waits says so at once and stays in its place awake, and after five minutes sleeps under Waiting", async (t) => {
  const { after, stands } = await waiters(t, { t1: {}, t2: {}, t3: {}, t4: { is: "idle" } });
  assert.deepEqual(after(0), ["Working3: t1 t2 t3", "Nothing new1: t4"]);
  assert.deepEqual(after(1000, { t2: WATCHES }), ["Working21waiting: t1 t2 t3", "Nothing new1: t4"]);
  assert.deepEqual(stands("t2"), { state: "waiting", group: "working", asleep: "false" });
  assert.deepEqual(after(5 * 60_000 - 1000), ["Working21waiting: t1 t2 t3", "Nothing new1: t4"]);
  assert.deepEqual(stands("t2"), { state: "waiting", group: "working", asleep: "false" });
  assert.deepEqual(after(1000), ["Working2: t1 t3", "Waiting1: t2", "Nothing new1: t4"]);
  assert.deepEqual(stands("t2"), { state: "waiting", group: "waiting", asleep: "true" });
});

test("an update while one waits doesn't put it to sleep, and one that closes while it waits is drawn for no more", async (t) => {
  const { after, list, next } = await waiters(t, { t1: {}, t2: {} }, { persist: true });
  after(0);
  after(1000, { t2: WATCHES });
  assert.deepEqual(after(31_000), ["Working11waiting: t1 t2"]);
  const updated = next();
  updated.width = 480;
  updated.arrange();
  assert.deepEqual(under(updated), ["Working11waiting: t1 t2"]);
  assert.ok(list.due > Date.now());
  host.state.terminals = host.state.terminals.filter(({ address }) => address !== "t2");
  host.state.agents = host.state.agents.filter(({ address }) => address !== "t2");
  updated.arrange();
  assert.equal(updated.nods.due, null);
});

test("a wait whose session or helper is over is drawn for no more, with its terminal still there", async (t) => {
  const { after, list } = await waiters(t, { t1: {}, t2: {}, t3: {} });
  Object.assign(
    host.state.terminals.find(({ address }) => address === "t3"),
    { parent: "t1" },
  );
  after(0);
  after(1000, { t2: WATCHES, t3: WATCHES });
  assert.ok(list.nods.all.has("t2") && list.nods.all.has("t3"));
  // One goes on as a shell, and the helper ended.
  Object.assign(
    host.state.terminals.find(({ address }) => address === "t2"),
    { status: undefined, program: { name: "bash" }, report: undefined, records: {} },
  );
  Object.assign(
    host.state.terminals.find(({ address }) => address === "t3"),
    { state: "exited", status: undefined },
  );
  host.state.agents = host.state.agents.filter(({ address }) => address !== "t2");
  after(60_000);
  assert.ok(list.due === null || list.due > Date.now(), "nothing is due in the past");
});

test("by space one that waits is drawn again the moment it changes too", async (t) => {
  const { after, list } = await waiters(t, { t1: {}, t2: {} });
  host.state.shared["agents.sort"] = "grouped";
  host.state.spaces = [...space(["tab-t1"]), { ...space(["tab-t2"])[0], id: "s2" }];
  after(0);
  after(1000, { t2: WATCHES });
  const { cx } = context(),
    waits = [];
  cx.timer.after = (ms) => waits.push(ms);
  assert.equal(list.arrange(cx).byPriority, false);
  assert.deepEqual(waits, [5 * 60_000]);
  const look = () => list.lookOfRow({ address: "t2", status: "waiting" }, {}, false);
  const awake = look();
  after(5 * 60_000);
  assert.notEqual(look(), awake);
});

test("work that's live is at rest, also while a server it left on runs", async (t) => {
  const { after, list } = await waiters(t, { t1: {}, t2: {} });
  const { STEPS } = await loadMod("../shared/steps.js"),
    steps = STEPS.map((step) => ({ ...step, at: "done" }));
  list.work = {
    of: (k) => ({ steps: k?.address === "t2" ? steps : null }),
    look() {},
    finishedBy: () => null,
    shippedAt: () => null,
  };
  after(0);
  after(1000, { t2: WATCHES });
  after(6 * 60_000);
  assert.equal(list.order.in("t2"), "idle");
});

test("a short stop between two turns moves nothing, and the next one counts by itself", async (t) => {
  const { after, stands } = await waiters(t, { t1: {}, t2: {} });
  after(0);
  after(1000, { t1: WATCHES });
  assert.deepEqual(after(4 * 60_000), ["Working11waiting: t1 t2"]);
  after(0, { t1: AT_WORK });
  after(25_000, { t1: WATCHES });
  assert.deepEqual(after(4 * 60_000), ["Working11waiting: t1 t2"]);
  assert.equal(stands("t1").asleep, "false");
});

test("with nobody at work the heading has no number of its own, and no heading stands over nobody", async (t) => {
  const { after } = await waiters(t, { t1: {} });
  after(0);
  after(1000, { t1: WATCHES });
  assert.deepEqual(after(31_000), ["Working1waiting: t1"]);
  assert.deepEqual(after(5 * 60_000), ["Waiting1: t1"]);
});

test("one that waits wakes as it works again, needs you at once, and is finished once its command is", async (t) => {
  const { after, stands } = await waiters(t, { t1: {}, t2: {}, t3: {}, t4: {} });
  after(0);
  after(1000, { t2: WATCHES, t3: WATCHES, t4: WATCHES });
  assert.deepEqual(after(6 * 60_000), ["Working1: t1", "Waiting3: t2 t3 t4"]);
  after(1000, { t2: AT_WORK, t3: { status: "blocked", records: {} }, t4: { ...OVER, status: "done" } });
  assert.deepEqual(stands("t2"), { state: "working", group: "waiting", asleep: "false" }, "awake at once");
  assert.equal(stands("t3").group, "blocked");
  assert.equal(stands("t3").asleep, "false");
  assert.deepEqual(after(11_000), ["Needs you1: t3", "Working2: t1 t2", "Waiting: t4"]);
  assert.deepEqual(after(40_000), ["Needs you1: t3", "Working2: t1 t2", "Finished1: t4"]);
});

test("what waited before the panel opened has waited long, like a server somebody left running", async (t) => {
  const { after, stands } = await waiters(t, {
    t1: {},
    t2: { ...WATCHES, records: { b1: { app: "claude-code", state: "working", title: "Start the dev server" } } },
  });
  assert.deepEqual(after(0), ["Working1: t1", "Waiting1: t2"]);
  assert.equal(stands("t2").asleep, "true");
});

test("the helper whose terminal is on screen is drawn and lit under its agent, HQ too", async () => {
  const { AgentList } = await loadMod("tc-side/agents.js");
  for (const labels of [{}, { "tc.agent": "hq" }]) {
    reset({
      agents: [agent("t1", "working")],
      terminals: [
        { address: "t1", state: "live", status: "working", program: claude, labels },
        // A command and no agent, which stays under HQ, where an agent of its own has a row among the others.
        { address: "k1", state: "live", parent: "t1", name: "helper", argv: ["bun", "run", "dev"] },
      ],
      spaces: space(["tab-t1"]),
      focused: { agent: "k1" },
    });
    const list = new AgentList(context().cx, false);
    list.arrange();
    const row = find({ children: list.rows(theme()) }, "helper-t1-k1");
    assert.ok(row, JSON.stringify(labels));
    assert.equal(style(row, "bg"), theme().selected, JSON.stringify(labels));
  }
});

test("the Working heading says how many wait there only where there's room, and counts none that hasn't begun", async (t) => {
  const { list, after } = await waiters(t, { t1: {}, t2: {}, t3: {} });
  after(0);
  after(1000, { t2: WATCHES });
  after(31_000);
  const heading = (width) => {
    list.width = width;
    list.arrange();
    const at = "agent-section-status-working";
    return text(
      list
        .rows(theme())
        .map((row) => find(row, at))
        .find(Boolean),
    );
  };
  assert.equal(heading(480), "Working21waiting");
  assert.equal(heading(150), "Working2");
  host.state.agents.push(agent("t5", "idle"));
  host.state.terminals.push({ address: "t5", state: "live", parent: "gone" });
  assert.equal(heading(480), "Working21waiting", "one just started is neither at work nor over");
  // The two never stand side by side, or they're read as one: the second is at the row's end, and folded only the card says it.
  const parts = kids(list.rows(theme()).find((row) => row.elementId === "agent-section-status-working")).map(text),
    end = parts.indexOf("1waiting");
  assert.equal(parts[end - 1], "", "the room between them");
  assert.equal(parts[end - 2], "2");
  list.workingOpen = false;
  assert.equal(heading(480), "Working2");
  const { top, body } = list
    .groupCard(
      theme(),
      "Working",
      ["working", "working", "waiting"].map((status, i) => ({ address: `t${i}`, status, name: "x" })),
      {
        count: 2,
        waits: 1,
      },
    )
    .content();
  assert.match(text(top), /^Working2.*1waiting$/);
  assert.equal(body.length, 3, "everyone in it");
});

test("folded, every group reads the same: its name, its count and an animal for each one in it, at the same right end", async () => {
  const drawn = { ...claude, icon: "icons/claude.svg" },
    list = [
      agent("t1", "blocked", { program: drawn }),
      agent("t2", "blocked", { program: drawn }),
      agent("t3", "working", { program: drawn }),
      agent("t4", "working", { program: drawn }),
      agent("t5", "done", { program: drawn }),
      agent("t6", "idle", { program: drawn }),
    ];
  reset({
    agents: list,
    terminals: list.map(({ address, program }) => ({ address, state: "live", program })),
    spaces: space(list.map(({ tab }) => tab)),
    localStorage: { "working.open": "false", "groups.folded": JSON.stringify(["status-blocked", "status-done"]) },
  });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    side = new AgentList(context().cx, false);
  side.width = 362;
  const rows = side.rows(theme()),
    ends = Object.fromEntries(
      ["blocked", "working", "done", "idle"].map((state) => [
        state,
        rows.map((row) => find(row, `says-agents-status-${state}`)).find(Boolean) ?? null,
      ]),
    );
  assert.deepEqual(
    Object.values(ends).map((end) => [kids(end).length, text(end), style(end, "right")]),
    [
      [2, "", 8],
      [2, "", 8],
      [1, "", 8],
      [1, "", 8],
    ],
  );
  // Where it has no room for them all, the last says how many more, and the count by the name stays.
  side.width = 168;
  const narrow = side
    .rows(theme())
    .map((row) => find(row, "agent-section-status-blocked"))
    .find(Boolean);
  assert.match(text(narrow), /^Needs you2/);
});

test("how many of a folded Nothing new stopped partway is on its card, beside the ones it's about, and never in its heading", async () => {
  const list = [agent("t1", "idle"), agent("t2", "idle"), agent("t3", "idle")];
  reset({
    agents: list,
    terminals: list.map(({ address }) => ({ address, state: "live", name: `one-${address}` })),
    spaces: space(list.map(({ tab }) => tab)),
  });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    side = new AgentList(context().cx, false);
  side.width = 362;
  side.unfinished = (k) => (k?.address === "t2" ? "Not committed" : null);
  const heading = side
    .rows(theme())
    .map((row) => find(row, "agent-section-status-idle"))
    .find(Boolean);
  assert.equal(text(heading), "Nothing new3");
  const everyone = list.map(({ address, program, status }) => ({
    k: { address },
    address,
    program,
    status,
    name: `one-${address}`,
    left: side.unfinished({ address }),
  }));
  const { content } = side.groupCard(theme(), "Nothing new", everyone),
    card = content();
  assert.match(text(card.top), /Nothing new3.*1.*unfinished/);
  assert.deepEqual(card.body.map(text), ["One t1", "One t2Not committed", "One t3"]);
});

test("a folded group's card says everyone in it, as wide as their names need, and in a short window its rows get closer before it scrolls", async (t) => {
  reset({ agents: [], terminals: [], spaces: [] });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    list = new AgentList(context().cx, false),
    was = globalThis.window;
  t.after(() => (globalThis.window = was));
  const card = (n, high, name = "nav") => {
    globalThis.window = { ...was, viewport_size: () => ({ width: 1920, height: high }) };
    const everyone = Array.from({ length: n }, (_, i) => ({
      address: `a${i}`,
      program: claude,
      status: "working",
      name: `${name}-${i}`,
    }));
    const { content, ...size } = list.groupCard(theme(), "Working", everyone),
      { body, foot, gap } = content();
    assert.equal(body.length, n);
    assert.equal(foot, null, "never how many more");
    return { ...size, gap };
  };
  assert.equal(card(9, 1000).gap, 8);
  // Its rows are a line of 20 each, so it asks for all of them and never scrolls by a pixel or two with room to spare.
  assert.ok(card(12, 1000).tall >= 12 * 20 + 11 * 8 + 50);
  const close = card(30, 850);
  assert.ok(close.gap >= 2 && close.gap < 8, `${close.gap}`);
  assert.ok(close.tall <= 850 - 32, "all of them fit");
  assert.equal(card(60, 850).gap, 2, "and past that it scrolls");
  const [short, long, longest] = ["nav", "checkout-refunds", "customer-email-verification-runs-again-and-again"].map(
    (name) => card(3, 1000, name).width,
  );
  assert.ok(short >= 200 && short <= long && long < longest && longest <= 340, `${[short, long, longest]}`);
});

test("a folded group's card has a name in red where that one needs you, and its project where that fits, as its row does", async () => {
  reset({ agents: [], terminals: [], spaces: [] });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { nameRed } = await import("../../shared/names.js"),
    list = new AgentList(context().cx, false),
    t = theme(),
    one = (address, name, place = "") => ({ k: { address }, address, program: claude, status: "working", name, place });
  list.yours = { a: { alone: false } };
  const card = (everyone) => {
      const { content, width } = list.groupCard(t, "Working", everyone);
      return { rows: content().body, width };
    },
    { rows, width } = card([one("a", "invoice-export"), one("b", "rename-the-total", "in billing")]);
  assert.deepEqual(rows.map(text), ["Invoice export", "Rename the totalin billing"]);
  const color = (row, words) =>
    findAll(row, (el) => text(el) === words)
      .map((el) => style(el, "text_color"))
      .find(Boolean);
  assert.equal(color(rows[0], "Invoice export"), nameRed(t));
  assert.notEqual(color(rows[1], "Rename the total"), nameRed(t));
  assert.ok(width >= card([one("b", "rename-the-total")]).width, "room for the project");
  const long = card([one("c", "customer-email-verification-runs-again", "in billing")]);
  assert.deepEqual(long.rows.map(text), ["Customer email verification runs again"], "the name comes first");
});

test("an agent of any program is an animal, also one Herdr has no icon for, and its card says what it runs", async () => {
  const runs = {
    t1: [
      { name: "Claude Code", icon: "icons/claude.svg", agent: true },
      { model: "Opus 5", effort: "high" },
      { model: "Claude Opus 5", effort: "high", program: "Claude Code" },
    ],
    t2: [
      { name: "Claude Code", icon: "icons/claude.svg", agent: true },
      {},
      { model: null, effort: null, program: "Claude Code" },
    ],
    t3: [
      { name: "OpenCode", icon: "icons/opencode.svg", agent: true },
      { model: "Opus 5" },
      { model: "Claude Opus 5", effort: null, program: "OpenCode" },
    ],
    t4: [
      { name: "Newcomer", icon: "icons/newcomer.svg", agent: true },
      { model: "New 1" },
      { model: "New 1", effort: null, program: "Newcomer" },
    ],
    t5: [{ name: "Unheard of", agent: true }, {}, { model: null, effort: null, program: "Unheard of" }],
  };
  reset({
    agents: Object.keys(runs).map((name) => agent(name, "working")),
    terminals: Object.entries(runs).map(([address, [program, labels]], i) => ({
      address,
      state: "live",
      status: "working",
      created_ms: 1000 + i,
      program,
      labels,
    })),
    spaces: space(Object.keys(runs).map((name) => `tab-${name}`)),
  });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    list = new AgentList(context().cx, true),
    pets = list.pets();
  assert.equal(new Set(pets.map(({ animal }) => animal)).size, 5);
  assert.ok(pets.every(({ animal }) => characterOf(animal)));
  assert.deepEqual(
    Object.fromEntries(list.forHome().map(({ address, model }) => [address, model])),
    Object.fromEntries(Object.entries(runs).map(([address, [, , says]]) => [address, says])),
  );
});

test("a new OpenCode row leaves out the program-only line and picks up its session title", async () => {
  const { AgentList } = await loadMod("tc-side/agents.js"),
    program = { name: "OpenCode", key: "opencode", agent: true },
    report = { app: "opencode", state: "idle" },
    session = { program, title: "OpenCode", report, status: "idle" };
  reset({
    agents: [agent("t1", "idle", session)],
    terminals: [{ address: "t1", state: "live", ...session }],
    spaces: space(["tab-t1"]),
    localStorage: { "idle.open": "true" },
    shared: {
      "tc.side.animals": { t1: "giraffe" },
      "tc.projects": { active: ["billing", "shop"], of: {}, names: {}, spaces: {} },
    },
  });
  const list = new AgentList(context().cx, false);
  list.width = 400;
  const row = () => list.rows(theme()).find((r) => r.elementId === "agent-t1"),
    first = row();
  assert.deepEqual(kids(first).map(text), ["New sessionin Everyday"]);
  assert.equal(list.forHome()[0].name, "New session");
  for (const one of [host.state.agents[0], host.state.terminals[0]]) one.title = "OC | Fix the footer";
  assert.deepEqual(kids(row()).map(text), ["Fix the footerin Everyday"]);
  host.state.terminals[0].labels = { model: "Astra", effort: "high" };
  assert.equal(text(find(row(), "status-t1")), "AstrahighOpenCode");
});

test("two untitled sessions in one space keep their names beside their tab numbers", async () => {
  const { AgentList } = await loadMod("tc-side/agents.js"),
    agents = ["t1", "t2"].map((address) => agent(address, "working")),
    tabs = agents.map(({ tab }, i) => ({ id: tab, name: String(i + 1) }));
  reset({ agents, terminals: agents.map((a) => ({ ...a, state: "live" })), spaces: [{ id: "s1", name: "api", tabs }] });
  const list = new AgentList(context().cx, false);
  list.width = 400;
  const rows = list.rows(theme());
  assert.match(text(rows.find((r) => r.elementId === "agent-t2")), /New session 2/);
  assert.deepEqual(
    list.forHome().map(({ name }) => name),
    ["New session 1", "New session 2"],
  );
});

test("an unnamed helper uses its title when it has one, and keeps a template or a non-agent program", async () => {
  const { AgentList } = await loadMod("tc-side/agents.js");
  const helper = (extra) => {
    reset({
      agents: [agent("t1", "working", { title: "nav" })],
      terminals: [
        { address: "t1", state: "live", status: "working", program: claude },
        { address: "k1", state: "live", parent: "t1", status: "working", program: claude, ...extra },
      ],
      spaces: space(["tab-t1"]),
    });
    const list = new AgentList(context().cx, false);
    list.width = 400;
    return text(list.rows(theme()).find((r) => r.elementId === "helper-t1-k1"));
  };
  assert.equal(helper({ title: "✳ Claude Code" }), "New session");
  assert.equal(helper({ title: "✳ Fix the footer" }), "Fix the footer");
  assert.equal(helper({ template: "reviewer" }), "reviewer");
  assert.equal(helper({ program: { name: "vim" }, status: null, title: "notes.txt" }), "Vim");
});

test("a list of sessions at work holds still through short stops, and moves only for one that needs you or has finished", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-24T21:27:00") });
  const names = ["t1", "t2", "t3", "t4"],
    stands = Object.fromEntries(names.map((name) => [name, "working"]));
  const now = () =>
    Object.assign(host.state, {
      agents: names.toReversed().map((name) => agent(name, stands[name])),
      terminals: names.map((name, i) => ({
        address: name,
        state: "live",
        status: stands[name],
        created_ms: 1000 + i,
        labels: { model: "Opus" },
      })),
    });
  reset({ spaces: space(names.map((name) => `tab-${name}`)), localStorage: { "idle.open": "true" } });
  now();
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { cx, over } = context(),
    list = new AgentList(cx, true);
  let draws = 0;
  list.redraw = () => draws++;
  const rows = () => {
    now();
    const at = list.arrange(cx),
      drawn = list.rows(theme(), at).map((row) => row.elementId);
    assert.deepEqual(
      host.order,
      at.ordered.map(({ agent: a }) => a.address),
      "the keys go by what's on screen",
    );
    return drawn
      .filter((id) => /^agent-t\d$/.test(id))
      .map((id) => id.slice(6))
      .join(" ");
  };
  assert.equal(rows(), "t1 t2 t3 t4");
  for (const name of names) {
    stands[name] = "idle";
    t.mock.timers.tick(3000);
    assert.equal(rows(), "t1 t2 t3 t4", `${name} stopped`);
    stands[name] = "working";
    t.mock.timers.tick(3000);
    assert.equal(rows(), "t1 t2 t3 t4", `${name} went on`);
  }
  over();
  assert.equal(draws, 0, "a stop that came to nothing draws nothing");
  stands.t3 = "blocked";
  assert.equal(rows(), "t3 t1 t2 t4");
  stands.t3 = "working";
  assert.equal(rows(), "t1 t2 t3 t4");
  stands.t2 = "idle";
  rows();
  t.mock.timers.tick(40_000);
  over();
  assert.equal(draws, 1);
  assert.equal(rows(), "t1 t3 t4 t2");
  // The next copy of the sidebar has it the same.
  stands.t1 = "blocked";
  rows();
  assert.deepEqual(new AgentList(cx, true).order.keeps(), list.order.keeps());
});

test("a session back at work isn't offered for closing while its row still stands with the finished ones", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-24T21:27:00") });
  reset({ agents: [agent("t1", "idle")], terminals: [{ address: "t1", state: "live" }], spaces: space(["tab-t1"]) });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { cx } = context(),
    list = new AgentList(cx, true),
    offered = [];
  list.finished.look = (_cx, idle) => offered.push(idle.map(({ address }) => address).join());
  list.arrange(cx);
  host.state.agents = [agent("t1", "working")];
  const at = list.arrange(cx);
  assert.equal(at.rest[0].state, "idle");
  assert.deepEqual(offered, ["t1", ""]);
});

test("a row at work that has nothing to say for a moment stays as tall, and by space it's as it was", async () => {
  const one = (more) => [{ address: "t1", state: "live", status: "working", ...more }],
    said = { report: { app: "claude-code", msg: "Running the tests" } };
  for (const [sort, spaces, stays] of [
    ["priority", space(["tab-t1"]), true],
    ["grouped", [...space(["tab-t1"]), OTHER], false],
  ]) {
    reset({
      agents: [agent("t1", "working", { space_name: "Claude Code" })],
      terminals: one(said),
      spaces,
      shared: { "agents.sort": sort },
    });
    const { AgentList } = await loadMod("tc-side/agents.js"),
      list = new AgentList(context().cx, true),
      lines = () => kids(find({ children: list.rows(theme()) }, "agent-t1")).length;
    const before = lines();
    assert.equal(before, 2);
    host.state.terminals = one();
    assert.equal(lines(), stays ? 2 : 1, sort);
  }
});

test("helpers show until you fold them, except one that needs you, which always does", async () => {
  const state = (status, folded) => ({
    agents: [agent("t1", "working")],
    terminals: [
      { address: "t1", state: "live" },
      { address: "t2", state: "live", parent: "t1", status },
    ],
    spaces: space(["tab-t1"]),
    localStorage: folded ? { "helpers.folded": JSON.stringify({ t1: true }) } : {},
  });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const rows = (...of) => {
    reset(state(...of));
    return rowIds(new AgentList(context().cx, false).rows(theme()));
  };

  assert.ok(rows("working").includes("helper-t1-t2"));
  assert.deepEqual(rows("working", true), ["agent-section-status-working", "agent-t1"]);
  assert.ok(rows("blocked", true).includes("helper-t1-t2"));

  reset({ ...state("idle", false), agents: [agent("t1", "idle", { pinned: true })] });
  const list = new AgentList(context().cx, false),
    draw = () => ({ children: list.rows(theme()) }),
    idle = draw();
  assert.ok(find(idle, "helper-fold-t1") && find(idle, "helper-t1-t2"));
  assert.equal(find(idle, "state-t1"), null);
  assert.equal(find(idle, "state-t2"), null);
  host.state.agents[0].status = host.state.terminals[1].status = "working";
  const working = draw();
  assert.ok(find(working, "state-t1") && find(working, "state-t2"));
  assert.ok(find(working, "helper-fold-t1"));
});

test("steps that turn up move no mark and no line of a row, and until then its name has their room", async () => {
  const names = ["plain", "helped", "folded", "pinned", "far"],
    address = (name) => (name === "far" ? "studio-mac/far" : name);
  reset({
    agents: names.map((name) => agent(address(name), "working", { pinned: name === "pinned" })),
    terminals: [
      ...names.map((name) => ({ address: address(name), state: "live", status: "working" })),
      ...["helped", "folded"].map((parent) => ({ address: `${parent}-kid`, state: "live", parent, status: "working" })),
    ],
    spaces: space(names.map((name) => `tab-${address(name)}`)),
    localStorage: { "helpers.folded": JSON.stringify({ folded: true }) },
  });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { STEPS } = await loadMod("../shared/steps.js"),
    list = new AgentList(context().cx, false),
    steps = STEPS.map((step, i) => ({ ...step, at: i < 1 ? "done" : i === 1 ? "now" : "ahead" }));
  // Half of them have steps, and then all do.
  let known = new Set();
  list.work = {
    of: (k) => ({ steps: known.has(k?.address) ? steps : null }),
    look() {},
    finishedBy: () => null,
    shippedAt: () => null,
  };
  const ids = [...names.map(address), "helped-kid"];
  let drawn = 0;
  // As the sidebar is dragged from its narrowest to its widest.
  for (let width = 180; width <= 480; width += 3) {
    list.width = width;
    const drawnWith = (some) => {
      known = new Set(some);
      const rows = list.rows(theme()),
        by = (id) => rows.map((row) => find(row, id)).find(Boolean);
      return ids.map((id) => {
        const row = by(`agent-${id}`) ?? by(`helper-helped-${id}`),
          [name] = kids(row),
          end = kids(name).at(-1);
        if (/^steps-/.test(end.elementId)) drawn++;
        assert.match(end.elementId, new RegExp(`^(steps|state)-${id}$`), "it ends the line of its name");
        const wide = style(end, "w") ?? style(end, "size");
        assert.equal(wide, /^steps-/.test(end.elementId) ? 72 : 12, `${id} at ${width}`);
        // What's before it, and as many lines.
        return [kids(row).length, kids(name).length, style(row, "pr") ?? style(row, "px")].join();
      });
    };
    const none = drawnWith([]);
    assert.deepEqual(drawnWith(ids.slice(0, 3)), none, `with some of them at ${width}`);
    assert.deepEqual(drawnWith(ids), none, `with all of them at ${width}`);
  }
  assert.ok(drawn > 0, "steps were there to compare");
});

test("pointing at a row's marks says them in words, with the step and since when", async () => {
  const claude = { name: "Claude Code", agent: true },
    says = "Build since 7:40am, at work for 22m",
    { AgentList } = await loadMod("tc-side/agents.js"),
    { STEPS } = await loadMod("../shared/steps.js"),
    at = (now) => STEPS.map((step, i) => ({ ...step, at: i < now ? "done" : i === now ? "now" : "next" })),
    since = new Date();
  since.setHours(0, 1, 0, 0);
  const tip = (status, steps, k = {}) => {
    const one = { address: "t1", state: "live", program: claude, status, ...k };
    reset({ agents: [agent("t1", status)], terminals: [one], spaces: space(["tab-t1"]) });
    const list = new AgentList(context().cx, false);
    list.work = {
      of: () => ({ steps }),
      look() {},
      finishedBy: () => null,
      shippedAt: () => since.getTime(),
      timeOn: () => says,
    };
    list.began = () => since.getTime();
    return list.standing(one, status);
  };
  assert.deepEqual(tip("working", at(1)), { title: "Working since 12:01am", under: [says] });
  assert.deepEqual(tip("blocked", at(1)), { title: "Needs you since 12:01am", under: [says] });
  assert.deepEqual(tip("blocked", null), { title: "Needs you since 12:01am", under: [] });
  // One whose turn is over with a command still running, by what that was called.
  const runs = (title) => ({
    status: "working",
    report: { app: "claude-code", state: "done", msg: "Pushed" },
    records: { b1: { app: "claude-code", state: "working", title } },
  });
  for (const [title, words] of [
    ["Run the test suite", "Waiting for its tests"],
    ["Watch CI", "Waiting for CI"],
    ["Start the test server", "Waiting for a command"],
    ["Watch the test deploy", "Waiting for a command"],
  ])
    assert.deepEqual(tip("waiting", at(3), runs(title)), { title: `${words} since 12:01am`, under: [says] });
  const limited = { status: "error", report: { app: "claude-code", msg: "You've hit your 5-hour limit · resets 7pm" } };
  // The time is since it waits, and what for can be newer, so the two are apart.
  assert.deepEqual(tip("waiting", at(0), limited), {
    title: "Its usage limit resets 7pm",
    under: ["Waiting since 12:01am", says],
  });
  const past = tip("waiting", null, {
    ...limited,
    labels: { limits: "5h:100:1766273400" },
  });
  assert.deepEqual(past, { title: "Limit reset at 7pm", under: ["Waiting since 12:01am"] });
  assert.equal(tip("waiting", null, { report: null }).title, "Waiting since 12:01am", "with nothing known of it");
  assert.equal(tip("idle", null), null, "at rest with no steps it has no mark");
  assert.match(tip("idle", at(5)).title, /^Shipped at 12:01am/);
  assert.deepEqual(tip("idle", at(5)).under, [], "which says it already");
});

test("only the row under the pointer has its marks' tooltip, a helper's too", async () => {
  reset({
    agents: [agent("t1", "working"), agent("t2", "blocked")],
    terminals: [
      { address: "t1", state: "live", program: { name: "Claude Code", agent: true }, status: "working" },
      { address: "t2", state: "live", program: { name: "Claude Code", agent: true }, status: "blocked" },
      { address: "kid", state: "live", parent: "t1", status: "working" },
    ],
    spaces: space(["tab-t1", "tab-t2"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    list = new AgentList(context().cx, false),
    says = (over = null) => {
      const t = theme();
      t.motion.has = (id) => id === over;
      const rows = { children: list.rows(t) };
      return ["t1", "t2", "kid"].filter((id) => find(rows, `state-${id}`).tip);
    };
  assert.deepEqual(says(), []);
  list.hovered = "t2";
  assert.deepEqual(says(), ["t2"]);
  list.hovered = "t1";
  assert.deepEqual(says("helper-t1-kid"), ["t1", "kid"]);
});

test("the card over a folded group names each session and dresses its icon as its row does", async () => {
  const program = { name: "Claude Code", icon: "icons/claude.svg", agent: true },
    k = { address: "t1", state: "live", name: "calm-antivirus", program };
  reset({ agents: [], terminals: [k], spaces: [] });
  host.state.shared["tc.side.animals"] = { t1: "wolf" };
  const { AgentList } = await loadMod("tc-side/agents.js"),
    card = new AgentList(context().cx, false).groupCard(theme(), "Nothing new", [
      { k, address: "t1", program, status: "idle", name: "calm-antivirus" },
    ]),
    [row] = card.content().body;
  assert.match(text(row), /^Calm antivirus/);
  assert.equal(find(row, "state-group-t1"), null);
  assert.equal(findAll(row, (el) => String(el.arg).endsWith("animal-wolf-peeks.svg")).length, 1);
});

test("a crowded row keeps room for its name: the project goes, and the machine moves to the line under it", async () => {
  const far = "studio-mac/far";
  reset({
    agents: [agent(far, "working", { title: "Nav flicker" })],
    terminals: [
      { address: far, state: "live", status: "working" },
      { address: `${far}-kid`, state: "live", parent: far, status: "working" },
    ],
    spaces: space([`tab-${far}`]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { textPx } = await loadMod("../shared/lines.js"),
    { STEPS } = await loadMod("../shared/steps.js"),
    list = new AgentList(context().cx, false),
    seen = new Set();
  const steps = STEPS.map((step, i) => ({ ...step, at: i ? "next" : "now" }));
  list.work = { of: () => ({ steps }), look() {}, finishedBy: () => null, shippedAt: () => null };
  for (let width = 250; width <= 480; width += 2) {
    list.width = width;
    const row = list
        .rows(theme())
        .map((row) => find(row, `agent-${far}`))
        .find(Boolean),
      machine = find(row, `machine-${far}`),
      room = width - 32, // The made-up program has no icon.
      column = style(find(row, `steps-${far}`), "w"),
      // The fold and the free width after it, the pin's slot and the column, each with 8 before it.
      left =
        room -
        48 -
        8 -
        26 -
        8 -
        column -
        (machine ? Math.min(Math.ceil(textPx("studio-mac", 13)), Math.round(width / 5)) + 8 : 0);
    assert.ok(left >= 56, `${left} for the name at ${width}`);
    if (!machine) assert.match(text(find(row, `status-${far}`)), /studio-mac/, `it's under the name at ${width}`);
    seen.add(Boolean(machine));
  }
  assert.equal(seen.size, 2, "both were there to compare");
  // The project's words come last.
  const beside = (width, { title = "Nav flicker", ...more }) => {
    list.width = width;
    return list.besideName(title, {
      room: width - 54,
      project: "in dotfiles",
      machine: null,
      folds: false,
      steps: [],
      ...more,
    });
  };
  assert.deepEqual(beside(340, {}), { far: false, beside: "in dotfiles" });
  assert.deepEqual(beside(330, { folds: true }), { far: false, beside: "" });
  assert.deepEqual(beside(340, { machine: "studio-mac" }), { far: true, beside: "" });
  // The task is what's looked for, so none of its words go for where. The card says that too.
  assert.deepEqual(beside(300, { title: "Checkout totals" }), { far: false, beside: "" });
  assert.deepEqual(beside(390, { title: "Send the receipts again" }), {
    far: false,
    beside: "in dotfiles",
  });
  // With no steps its name has their room, on the narrowest list too.
  assert.deepEqual(beside(300, { steps: null }), { far: false, beside: "in dotfiles" });
  const tight = { steps: null, state: "idle" };
  assert.deepEqual(beside(232, { ...tight, state: "working" }), { far: false, beside: "" });
  assert.deepEqual(beside(232, tight), { far: false, beside: "in dotfiles" });
  const parent = { ...tight, folds: true };
  assert.deepEqual(
    beside(288, parent),
    beside(288, { ...parent, state: "working" }),
    "the fold stays beside the same words",
  );
});

test("the line under a name has the row's whole width, and what went wrong comes first on it", async () => {
  const kid = "kid";
  reset({ agents: [], terminals: [{ address: kid, state: "live", parent: "t1", status: "working" }], spaces: [] });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { STEPS } = await loadMod("../shared/steps.js"),
    list = new AgentList(context().cx, false);
  list.work = {
    of: () => ({ steps: STEPS.map((step, i) => ({ ...step, at: i ? "ahead" : "now" })) }),
    look() {},
    finishedBy: () => null,
  };
  list.says = () => "The migration failed";
  list.width = 340;
  const line = (status, room = 220) => list.status(theme(), { address: kid }, status, { room, machine: "studio-mac" });
  for (const status of ["wrong", "blocked", "working"])
    assert.equal(kids(line(status)).length, 1, `its words alone, ${status}`);
  assert.equal(text(line("wrong")), "The migration failed\u2003studio-mac");
  assert.equal(text(line("blocked")), "studio-mac", "the Inbox has the question");
  assert.equal(text(line("working")), "studio-mac\u2003The migration failed");
  assert.equal(list.status(theme(), { address: kid }, "blocked", { room: 220 }), null, "with nothing to say, no line");
});

test("under a name is what the agent says, or else its goal, with its lines at the end and its branch on the card alone", async () => {
  reset({ agents: [], terminals: [], spaces: [] });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    list = new AgentList(context().cx, false),
    k = {
      address: "kid",
      parent: "hq",
      cwd: "/code/nav",
      labels: { "tc.goal": "The menu opens at once", model: "Opus 5.6" },
    },
    line = (more, status = "working") => list.status(theme(), { ...k, ...more }, status, { room: 300 });
  list.width = 340;
  list.git = { "/code/nav": { branch: "tommy/nav", added: "+390", removed: "\u2212133" } };
  const end = (row) => text(find(row, "lines-kid"));
  assert.equal(text(find(line(), "says-kid")), "The menu opens at once");
  assert.equal(end(line()), "+390\u2212133");
  assert.doesNotMatch(text(line()), /tommy/);
  assert.equal(text(find(line({ report: { msg: "running the tests" } }), "says-kid")), "Running the tests");
  assert.equal(
    text(find(line({}, "blocked"), "says-kid")),
    "The menu opens at once",
    "so a row that needs you is as tall",
  );
  // With no goal it's as it was, and never its branch.
  assert.equal(text(find(line({ labels: { model: "Opus 5.6" } }), "says-kid")), "Claude Opus 5.6");
  list.git = {};
  assert.equal(find(line(), "lines-kid"), null);
});

test("what shipped is beside what HQ says only where the two don't meet", async () => {
  reset({ agents: [], terminals: [], spaces: [] });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { leavePx } = await loadMod("../shared/leave.js"),
    list = new AgentList(context().cx, false);
  list.work = { shipped: [{ key: "a" }] };
  const from = Array.from({ length: 300 }, (_, i) => i).find((room) => list.shippedToday(theme(), room, "hq"));
  assert.ok(from >= leavePx({ lead: "Stay a minute." }, 13) + 10 + list.shippedToday(theme(), from, "hq").px);
});

// A second space, with no agent in it, so there is something to group by.
const OTHER = { id: "s2", name: "web", tabs: [] };

test("grouped by space, the heading counts the same agents as by priority, and every Needs you mark in its needs-you count", async () => {
  const state = (sort) => ({
    props: { part: "agents" },
    agents: [agent("t1", "blocked"), agent("t5", "idle")],
    terminals: [
      { address: "t1", state: "live" },
      { address: "t2", state: "live", parent: "t1", status: "working" },
      { address: "t3", state: "live", parent: "t1", status: "idle" },
      { address: "t4", state: "live", parent: "t1", status: "blocked" },
      { address: "t5", state: "live" },
    ],
    spaces: [...space(["tab-t1", "tab-t5"]), OTHER],
    shared: { "agents.sort": sort },
  });
  reset(state("priority"));
  const { default: SheetSide } = await loadMod("tc-side/main.js");
  const byPriority = text(new SheetSide().agentsTitle(theme()));
  reset(state("grouped"));
  const grouped = text(new SheetSide().agentsTitle(theme()));

  assert.equal(byPriority, "Agents5");
  assert.equal(grouped, "Agents52 need you");
});

// The Agents part, whole, with these agents.
async function agentsPart(list, more = {}) {
  reset({
    props: { part: "agents" },
    agents: list,
    terminals: list.map((a) => ({ address: a.address, state: "live" })),
    spaces: space(list.map((a) => a.tab)),
    ...more,
  });
  const { default: SheetSide } = await loadMod("tc-side/main.js"),
    side = new SheetSide(),
    cx = {
      new: (View, props) => nested(View, props, cx),
      focus_handle,
      timer: { every() {}, after() {} },
      spawn() {},
      notify() {},
      stop_propagation() {},
    };
  side.init(host.state.props, cx);
  return { cx, side, draw: () => side.render(cx) };
}

test("the folded sidebar's list of agents says what the open one does: each heading, count, row and mark", async (test) => {
  test.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const list = [
    agent("t1", "blocked", { title: "Tax rules" }),
    agent("t2", "working", { title: "Nav flicker" }),
    agent("t3", "done", { title: "Git tags" }),
    agent("t4", "idle", { title: "Sort orders" }),
    agent("t5", "wrong", { title: "Missing docs" }),
    agent("t6", "working", { title: "Check build" }),
  ];
  const { cx, side, draw } = await agentsPart(list, {
    sidebarWidth: 400,
    localStorage: { "idle.open": "true", "working.open": "true" },
  });
  Object.assign(
    host.state.terminals.find(({ address }) => address === "t6"),
    WATCHES,
    { program: claude, status: "working" },
  );
  draw();
  test.mock.timers.tick(301_000);
  draw();
  const t = side.motion.on(theme(), cx);
  const { GROUPS } = await loadMod("../shared/work-states.js");
  const ids = [
      ...GROUPS.map((state) => `agent-section-status-${state}`),
      ...list.map(({ address }) => `agent-${address}`),
    ],
    said = (rows) => ids.map((id) => text(rows.map((row) => find(row, id)).find(Boolean)));
  const at = side.agents.arrange(),
    open = said(side.agents.rows(t, at)),
    title = text(side.agentsTitle(t));
  assert.ok(open.every(Boolean), JSON.stringify(open));
  for (const state of GROUPS) find(draw(), `agent-section-status-${state}`).handlers.on_click({}, cx);
  side.motion.folds.clear();
  assert.ok(
    list.every(({ address }) => !find(draw(), `agent-${address}`)),
    "every group folded",
  );
  side.stand(side.rail.cards);
  const { top, rows } = side.agentsCard(t, at);
  assert.deepEqual(said(rows), open);
  assert.ok(text(top).startsWith(title), text(top));
});

async function workingList(helpers = []) {
  const worker = agent("t1", "working"),
    page = await agentsPart([worker], {
      shared: { "tc.side.animals": { t1: "dog" } },
      window: { visible: true, active: true },
      terminals: [{ ...worker, state: "live" }, ...helpers],
    });
  page.draw();
  page.side.listHeight = 600;
  return page;
}

test("a turn on a parent with helpers draws just the parent's line", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() - 30_000 });
  const { side, cx, draw } = await workingList([
    { address: "kid", state: "live", parent: "t1", status: "working", program: claude },
  ]);
  const { cards } = side.agents;
  side.views.settle(cx);
  assert.ok(find(draw(), "helper-t1-kid"));
  const whole = t.mock.method(cards, "redraw");
  t.mock.timers.tick(11_000);
  side.animals(cx);
  assert.ok(cards.plays.playing("agent-t1")?.automatic);
  assert.equal(whole.mock.callCount(), 0, "the animal must not redraw the list");
  side.agents.onList = (press) => press(cx);
  find(draw(), "helper-fold-t1").handlers.on_click({}, cx);
  assert.ok(side.motion.folds.has("helpers-t1"), "a press still folds the helpers in the list");
});

test("folded, Agents has an animal for each one its count has, whatever they're at, and HQ's only when it needs you", async () => {
  const drawn = { ...claude, icon: "icons/claude.svg" },
    crew = async (list, more) => {
      const { draw } = await agentsPart(list, {
        sidebarWidth: 400,
        localStorage: { "agents.folded": "true" },
        ...more,
      });
      const says = find(draw(), "says-agents");
      return says && kids(says).length;
    };
  const all = ["working", "blocked", "idle"].map((status, i) => agent(`t${i}`, status, { program: drawn }));
  assert.equal(await crew(all), 3);
  // The count has helpers and what HQ started in it, so theirs are there too.
  const hq = (status) => ({ address: "hq", state: "live", program: drawn, status, labels: { "tc.agent": "hq" } }),
    kid = { address: "k1", state: "live", parent: "t0", program: drawn, status: "blocked", name: "worker 1" };
  assert.equal(await crew([all[0]], { terminals: [{ address: "t0", state: "live" }, kid] }), 2);
  assert.equal(await crew([agent("hq", "working", { program: drawn })], { terminals: [hq("working")] }), null);
  assert.equal(await crew([agent("hq", "blocked", { program: drawn })], { terminals: [hq("blocked")] }), 1);
});

test("a space needs you when a session of its own does, also one that only asks, or a helper under it", async () => {
  const { YOURS } = await import("../../shared/work-states.js"),
    terminals = [
      { address: "t1", state: "live" },
      { address: "t2", state: "live" },
      { address: "t3", state: "live" },
      { address: "k1", state: "live", parent: "t2", status: "blocked" },
    ];
  reset({
    agents: [
      agent("t1", "idle", { space: "s1" }),
      agent("t2", "working", { space: "s2" }),
      agent("t3", "idle", { space: "s3" }),
    ],
    terminals,
    spaces: space(["tab-t1", "tab-t2", "tab-t3"]),
    shared: { [YOURS]: { t1: { says: "Which?" } } },
  });
  const { listedAgents, spacesNeeding } = await loadMod("tc-side/agents.js");
  assert.deepEqual([...spacesNeeding(listedAgents(terminals), terminals)].sort(), ["s1", "s2"]);
});

test("the sort menu says how the agents are sorted, and a pick in it sorts them", async () => {
  const { cx, draw } = await agentsPart([agent("t1", "working")], { spaces: [...space(["tab-t1"]), OTHER] }),
    sort = () => find(draw(), "sheet-agent-sort"),
    groups = () => findAll(draw(), (n) => /^agent-section-/.test(n.elementId ?? "") && text(n)).map((n) => text(n));
  assert.equal(
    findAll(sort(), (n) => n.kind === "svg")[0].arg,
    "mods/tc-side/arrow-down-wide-narrow.svg",
    "Priority reads as a sort, not a clock",
  );
  assert.deepEqual(groups(), ["Working1"]);
  find(sort(), "sheet-agent-sort-menu").handlers.on_open_change(true, cx);
  assert.match(text(sort()), /Priority.*Grouped by space/);
  find(sort(), "sort-grouped").handlers.on_click({}, cx);
  assert.deepEqual(groups(), ["api"]);
  // Back to one space, there's nothing to group by. The pick is kept for the next time there are two.
  host.state.spaces = space(["tab-t1"]);
  assert.equal(sort(), null);
  assert.deepEqual(groups(), ["Working1"]);
  host.state.spaces = [...space(["tab-t1"]), OTHER];
  assert.deepEqual([Boolean(sort()), groups()], [true, ["api"]]);
});

test("unread agents keep room above the sections until the machine answers", async () => {
  const machine = { name: null, layout: "loading" };
  const { draw, cx } = await agentsPart([], { machines: [machine] });
  const timers = [];
  cx.timer.after = (ms, fn) => timers.push({ ms, fn });
  const first = find(draw(), "agents-loading");
  assert.ok(style(first, "h") > 0);
  for (const { ms, fn } of timers.splice(0)) if (ms === 400) fn(cx);
  assert.ok(find(draw(), "agents-loading-bars"));
  machine.layout = "ready";
  assert.match(text(draw()), /No agents to show/);
  assert.ok(find(draw(), "agents-loading-bars"), "keep the rows through the fade");
  for (let i = 0; i < 3; i++) for (const { fn } of timers.splice(0)) fn(cx);
  assert.equal(find(draw(), "agents-loading"), null);
});

test("an empty list under the pointer shows the first background worker Home counts", async () => {
  const { cx, side, draw } = await agentsPart([]);
  assert.match(text(draw()), /No agents to show/);
  host.state.window = { visible: true, active: true };
  find(draw(), "agents-block").handlers.on_mouse_move({}, cx);
  host.state.terminals = [{ ...LEFT, status: "working" }];
  assert.deepEqual(
    side.agents.forHome().map(({ address }) => address),
    [LEFT.address],
  );
  assert.doesNotMatch(text(draw()), /No agents to show/);
  assert.ok(find(draw(), `agent-${LEFT.address}`));
  // From then on it holds as any list does.
  const second = { ...LEFT, address: "t98", status: "blocked" };
  host.state.terminals = [second, ...host.state.terminals];
  assert.ok(find(draw(), `agent-${LEFT.address}`));
  assert.ok(!find(draw(), "agent-t98"), "a second one waits for the pointer to leave");
  side.split.still.free(cx);
  assert.ok(find(draw(), "agent-t98"));
});

test("while the pointer is on the agents no row changes place, and each still says how it is", async () => {
  const [one, two, three] = [agent("t1", "working"), agent("t2", "working"), agent("t3", "idle", { pinned: true })],
    now = (...list) =>
      Object.assign(host.state, {
        agents: list,
        terminals: list.map((a) => ({ address: a.address, state: "live" })),
        spaces: [...space(list.map((a) => a.tab)), OTHER],
      });
  const { cx, side, draw } = await agentsPart([one, two, three]),
    rows = () => findAll(draw(), (n) => /^agent-t\d$/.test(n.elementId ?? "")).map((n) => n.elementId.slice(6)),
    block = () => find(draw(), "agents-block").handlers,
    before = rows();
  host.state.window = { visible: true, active: true };
  block().on_mouse_move({}, cx);
  now({ ...two, status: "blocked" }, three, agent("t4", "blocked")); // One needs you, one went and one is new.
  assert.deepEqual(rows(), before);
  assert.deepEqual([...host.order].sort(), ["t2", "t3"], "no key goes to the one that went");
  const mark = () => icons(find(draw(), "state-t2")).join(),
    held = mark();
  side.split.still.free();
  assert.deepEqual([...rows()].sort(), ["t2", "t3", "t4"]);
  assert.equal(mark(), held, "its mark never waited");

  // What you press yourself goes at once.
  block().on_mouse_move({}, cx);
  side.agents.togglePin({ ...three }, cx);
  assert.equal(side.split.still.of("agents"), null);
  block().on_mouse_move({}, cx);
  find(find(draw(), "sheet-agent-sort"), "sheet-agent-sort-menu").handlers.on_open_change(true, cx);
  find(draw(), "sort-grouped").handlers.on_click({}, cx);
  assert.equal(findAll(draw(), (n) => /^agent-section-space/.test(n.elementId ?? "")).length > 0, true);
});

// Folded, with what a pointer resting on the counts opens.
async function folded(list, more) {
  const page = await agentsPart(list, { sidebarWidth: 48, ...more }),
    at = (id) => find(page.draw(), id),
    over = (on) => {
      at("row-agents-counts").handlers.on_hover(on, page.cx);
      page.side.rail.cards.warm = on;
    };
  return { ...page, at, over, list: () => at("agents-counts-beside") };
}

for (const kind of ["svg", "image"]) {
  test(`when all agents need you, the folded ${kind} names Agents and only the Inbox counts them`, async () => {
    const { DEFAULT_SIDEBAR_WIDTH } = await import("../../shared/folded.js"),
      program = { ...claude, icon: "icons/claude.svg" },
      agents = ["refund", "tax"].map((title, i) => agent(`t${i + 1}`, "blocked", { title, program })),
      { at, cx, over, list } = await folded(agents, {
        props: { part: "lists" },
        terminals: agents.map((a) => ({ ...a, state: "live", labels: {} })),
        shared: kind === "image" ? { "tc.side.animals": { t1: "wolf", t2: "lion" } } : {},
      }),
      cell = at("agents-counts");
    assert.equal(findAll(find(cell, "agents-face"), (el) => el.kind === kind).length, 1);
    assert.equal(text(cell), "");
    assert.equal(text(at("answer-count")), "2");
    assert.equal(list(), null);
    over(true);
    const card = list();
    assert.equal(text(find(card, "section-agents")), "Agents2");
    assert.ok(find(card, "agent-t1") && find(card, "agent-t2"));
    if (kind === "image") {
      const animal = (el) => findAll(el, (node) => node.kind === "image")[0].arg;
      assert.equal(animal(find(cell, "agents-face")), "mods/tc-side/hills-wolf.svg");
      assert.equal(animal(find(card, "agent-t1")), animal(find(cell, "agents-face")));
    }
    assert.equal(findAll(at("agents-counts"), (el) => el.tip || el.tipLayer).length, 0);
    const before = host.ran.length;
    at("agents-counts").handlers.on_click({}, cx);
    assert.deepEqual(host.ran.slice(before), [["layout.resize", { id: "sidebar", px: DEFAULT_SIDEBAR_WIDTH }]]);
    assert.equal(list(), null);
    assert.equal(style(cell, "accessibility_label"), "Agents, expand sidebar");
    assert.equal(style(cell, "role"), "button");
  });
}

test("the folded list draws a working animal on its own and stops when the list closes", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const worker = agent("t1", "working"),
    { side, cx, over, list } = await folded([worker], {
      shared: { "tc.side.animals": { t1: "dog" } },
      window: { visible: true, active: true },
      terminals: [{ ...worker, state: "live" }],
    });
  over(true);
  const row = find(list(), "agent-t1");
  assert.ok(findAll(row, (node) => node.arg?.endsWith?.("dog-digs.svg")).length);
  assert.ok(side.views.draws.has("agent-t1"), "a turn redraws just the row");
  t.mock.timers.tick(11_000);
  const { plays } = side.agents.cards;
  const { scroll } = side.rail.rows["agents-counts"];
  Object.assign(scroll, { viewport: 300, content: 1000, y: 600 });
  side.animals(cx);
  assert.equal(plays.playing("agent-t1"), null, "the first row is above the folded list's viewport");
  scroll.y = 0;
  side.animals(cx);
  assert.ok(plays.playing("agent-t1"));
  over(false);
  list();
  assert.equal(plays.listed.size, 0);
  t.mock.timers.tick(12_000);
  side.animals(cx);
  assert.equal(plays.playing("agent-t1"), null);
});

test("pointing at the folded counts opens the whole list, and a click there goes and takes the card with it", async () => {
  const { cx, at, over, list } = await folded([agent("t1", "working"), agent("t2", "idle")]);
  assert.deepEqual(
    [text(at("count-working")), at("count-idle"), list()],
    ["1", null, null],
    "nothing is built until it's pointed at",
  );
  over(true);
  assert.ok(find(list(), "agent-t1") && find(list(), "agent-t2"), "Idle too, which is folded in the open sidebar");
  const on = (row, over) => {
      find(row, "agent-t2").handlers.on_hover(over, cx);
      find(row, "agent-t2-lit").handlers.on_hover(over, cx);
    },
    pinShows = () => style(find(list(), "pin-t2-spot"), "opacity") === 1;
  assert.ok(!pinShows());
  const pinSpace = () => {
    const slot = find(list(), "pin-slot-t2");
    return style(slot, "w") + (style(slot, "ml") ?? 0);
  };
  assert.ok(pinSpace() < 0, "an invisible pin gives its width and the extra gap back to the name");
  on(list(), true);
  assert.ok(pinShows());
  assert.ok(pinSpace() > 0, "the name stops before the visible pin");
  assert.equal(find(list(), "state-t2"), null, "the pin ends a line with no mark");
  find(list(), "agent-t2").handlers.on_click({}, cx);
  assert.deepEqual(host.ran.at(-1)[0], "pane.focus");
  assert.equal(list(), null);
  over(true);
  assert.ok(!pinShows(), "no pin is left on the row that was pressed");
});

test("folded, the list stays up while its own sort menu is open, and goes with it once the pointer is elsewhere", async () => {
  const { side, over } = await folded([agent("t1", "working")], { spaces: [...space(["tab-t1"]), OTHER] }),
    { cards } = side.rail;
  over(true);
  assert.equal(cards.keeps(), false);
  side.sortMenu.open = true;
  assert.equal(cards.keeps(), true);
});

test("unfolding with a change open leaves the Agents list reachable next time", async () => {
  const { at, cx, draw, over, list } = await folded([agent("t1", "working")]);
  host.state.shared["tc.changed"] = { agents: [{ key: `1-${Date.now()}`, number: 1, title: "Groups" }] };
  at("changed-agents-rail-popover").handlers.on_open_change(true, cx);
  assert.ok(at("changed-card"));
  host.state.sidebarWidth = 480;
  draw();
  host.state.sidebarWidth = 48;
  draw();
  assert.equal(at("changed-card"), null);
  over(true);
  assert.ok(list());
});

test("folded with no agents, a change to Agents has its dot on the heading's icon", async () => {
  const { at, over, list, cx } = await folded([]);
  assert.equal(at("agents-counts"), null, "with no agents and nothing new there's no cell");
  host.state.shared["tc.changed"] = { agents: [{ key: `1-${Date.now()}`, number: 1, title: "Groups" }] };
  assert.ok(at("changed-agents-rail"));
  assert.ok(at("agents-face"));
  over(true);
  assert.match(text(list()), /No agents/);
  at("changed-agents-rail-popover").handlers.on_open_change(true, cx);
  host.state.shared["tc.changed"] = {};
  assert.ok(at("changed-card"), "the only thing keeping the cell is the open change");
  at("changed-agents-rail-popover").handlers.on_open_change(false, cx);
  assert.ok(at("changed-agents-rail"), "no blink while the list catches up");
});

test("folded, Agents keeps one dot on the rail after its list opens", async () => {
  const { at, over, list, cx } = await folded([agent("t1", "working")]);
  host.state.shared["tc.changed"] = {
    agents: [{ key: `1-${Date.now()}`, number: 1, title: "Groups", more: "Look beside each group." }],
  };
  over(true);
  assert.ok(list());
  assert.equal(find(list(), "changed-agents"), null);
  const { RAIL_W } = await loadMod("../shared/look.js");
  assert.equal(style(at("agents-counts-card"), "left"), RAIL_W, "the list starts beyond the dot's hit area");
  at("changed-agents-rail-popover").handlers.on_open_change(true, cx);
  assert.match(text(at("changed-card")), /Look beside each group/);
  assert.ok(at("changed-card"));
  assert.equal(list(), null);
  at("changed-agents-rail-popover").handlers.on_open_change(false, cx);
  assert.equal(at("changed-card"), null);
});

test("folded, the list opens with each agent in the group the counts have it in", async () => {
  const { at, over, list } = await folded([agent("t1", "working"), agent("t2", "working")]);
  assert.equal(text(at("count-working")), "2");
  host.state.agents.find(({ address }) => address === "t2").status = "done";
  over(true);
  assert.match(text(find(list(), "agent-section-status-working")), /Working1/);
  assert.match(text(find(list(), "agent-section-status-done")), /Finished1/);
});

test("folded, an agent's row in the list has the card it has with the sidebar open, and a press there takes both down", async () => {
  const both = async (sidebarWidth) => {
      const list = [agent("t1", "working"), agent("t2", "idle")],
        terminals = list.map((a) => ({ ...a, state: "live", labels: { model: "Opus 5.6" } })),
        page = await folded(list, { sidebarWidth, terminals }),
        rows = () => (sidebarWidth === 48 ? page.list() : page.draw());
      if (sidebarWidth === 48) page.over(true);
      assert.equal(find(rows(), "agent-t1-inside"), null, "nothing is built until it's pointed at");
      find(rows(), "row-agent-t1").handlers.on_hover(true, page.cx);
      page.side.agents.cards.warm = true;
      return { ...page, rows, card: text(find(rows(), "agent-t1-inside")) };
    },
    { side, cx, rows, card } = await both(48);
  assert.equal(side.agents.cards.holder, side.rail.cards);
  assert.ok(find(rows(), "agent-t1-inside"), "and it stays through the next draw");
  find(rows(), "agent-t1").handlers.on_click({}, cx);
  assert.deepEqual([side.agents.cards.on, side.rail.cards.on], [null, null]);
  const open = await both(400);
  assert.equal(card, open.card);
  assert.equal(open.side.agents.cards.holder, null);
});

test("no card opens over an agent's row that already says all of it, unless its name is cut there", async () => {
  const up = async (name) => {
    const list = [agent("t1", "idle", { title: name, tab_name: name })],
      { draw, cx, side } = await agentsPart(list, {
        sidebarWidth: 268,
        terminals: list.map((a) => ({ ...a, name, state: "live", labels: {}, program: undefined })),
      });
    find(draw(), "row-agent-t1").handlers.on_hover(true, cx);
    side.agents.cards.warm = true;
    return Boolean(find(draw(), "agent-t1-inside"));
  };
  assert.equal(await up("nav"), false);
  assert.equal(await up("the-export-of-every-invoice-since-spring"), true);
});

test("folded, the list has the heading it has open, with how many there are and the way to sort them", async () => {
  const { cx, at, over, list } = await folded([agent("t1", "working"), agent("t2", "idle")], {
    spaces: [...space(["tab-t1", "tab-t2"]), OTHER],
  });
  over(true);
  assert.equal(text(find(list(), "section-agents")), "Agents2");
  find(find(list(), "sheet-agent-sort"), "sheet-agent-sort-menu").handlers.on_open_change(true, cx);
  find(at("agents-counts-beside"), "sort-grouped").handlers.on_click({}, cx);
  assert.match(text(list()), /api/);
});

// The list hangs from the top of its cell and says no more about where, so Herdr moves it up by just what it's past the window's end.
const starts = (row) => {
  const card = findAll(row, (n) => n.elementId === "agents-counts-card")[0];
  assert.deepEqual(
    [style(card, "top"), style(card, "h"), style(find(row, "agents-counts-beside"), "mt")],
    [0, 0, undefined],
  );
};

test("folded, the counts are all as tall, with room for the number under each, and the card starts where they do", async () => {
  const { BETWEEN, COUNT_CELL } = await import("../../shared/folded.js"),
    { at, over, list } = await folded([agent("t1", "working"), agent("t2", "wrong"), agent("t3", "idle")]),
    counts = findAll(at("agents-counts"), (n) => /^count-/.test(n.elementId ?? ""));
  assert.ok(counts.length > 1);
  assert.deepEqual(new Set(counts.map((n) => style(n, "h"))), new Set([COUNT_CELL]));
  assert.equal(style(at("agents-counts"), "gap"), BETWEEN);
  over(true);
  starts(at("row-agents-counts"));
});

test("folded, the counts stand closer where the window is short, and the card still starts where they do", async () => {
  const { BETWEEN, CELL, GROUP, LETTERS_LEAST } = await import("../../shared/folded.js"),
    { side, at, over, list } = await folded([agent("t1", "working"), agent("t2", "wrong"), agent("t3", "done")]),
    tall = () => {
      const all = findAll(at("agents-counts"), (n) => /^count-/.test(n.elementId ?? ""));
      return [all.length, ...new Set(all.map((n) => style(n, "h")))];
    },
    room = (px) =>
      Object.assign(side.split, {
        alone: false,
        inbox: 33,
        spaces: 200,
        total: 33 + LETTERS_LEAST + px + GROUP,
      });
  const [many] = tall();
  room(many * (CELL + BETWEEN) - BETWEEN);
  assert.deepEqual(tall(), [many, CELL], "all they want");
  room(many * (24 + BETWEEN) - BETWEEN);
  assert.deepEqual(tall(), [many, 24]);
  over(true);
  starts(at("row-agents-counts"));
});

test("the first wide sidebar frame leaves composing the agent rows for the next frame", async (t) => {
  const { side, cx, draw } = await agentsPart([agent("t1", "working")], {
    props: { part: "lists" },
    sidebarWidth: 430,
  });
  const rows = t.mock.method(side, "agentList"),
    timers = [];
  cx.timer.after = (ms, fn) => timers.push([ms, fn]);
  const first = draw();
  assert.equal(rows.mock.callCount(), 0);
  assert.ok(find(first, "agents-opening"));
  assert.ok(side.motion.parts.done.some(([name]) => name === "the opening bars"));
  let notified = false;
  cx.notify = (view) => {
    if (!view) notified = true;
  };
  for (const [, fn] of timers.splice(0)) fn(cx);
  assert.ok(notified);
  assert.ok(side.views.views.has("agent-t1"), "the next draw cannot afford every row inline");
  assert.ok(find(draw(), "agent-t1"));
});

test("after an interrupted expansion the wide sidebar replaces the rail and wakes both lists again", async (t) => {
  const { side, cx, draw } = await agentsPart([agent("t1", "working")], {
    props: { part: "lists" },
    sidebarWidth: 48,
    spaces: [...space(["tab-t1"]), { id: "s2", name: "web", tabs: [] }],
  });
  assert.ok(find(draw(), "count-working"));
  side.split.total = 1950;
  host.state.sidebarWidth = 430;
  const folds = t.mock.method(side.split, "folds");
  const column = t.mock.method(side, "column", () => {
    throw new Error("interrupted");
  });
  assert.throws(draw, /interrupted/);
  column.mock.restore();
  const timers = [],
    notified = new Set();
  cx.timer.after = (ms, fn) => timers.push([ms, fn]);
  cx.notify = (view) => notified.add(view);
  const next = draw();
  assert.equal(find(next, "count-working"), null);
  assert.ok(find(next, "inbox-opening"), "don't embed the rail's cached Inbox count in a wide column");
  assert.ok(find(next, "spaces-opening"));
  assert.ok(find(next, "agents-opening"));
  for (const [, fn] of timers.splice(0)) fn(cx);
  for (const view of side.over) assert.ok(notified.has(view));
  assert.ok(find(draw(), "agent-t1"));
  assert.equal(folds.mock.callCount(), 1, "don't swap the two saved heights twice");
});

test("the first expansion fits an Inbox heading and never invents a Spaces list for a single space", async () => {
  const { side, draw, cx } = await agentsPart([agent("t1", "working")], {
    props: { part: "lists" },
    sidebarWidth: 48,
    spaces: space(["tab-t1"]),
  });
  draw();
  side.inside[1].render(cx);
  side.split.total = 1600;
  side.split.inbox = 32;
  host.state.sidebarWidth = 480;
  const expanded = draw();
  const inbox = find(expanded, "inbox-opening");
  assert.ok(inbox);
  const { GAP } = await loadMod("tc-side/parts.js");
  const { SECTION_ICONS } = await loadMod("tc-side/section-icons.js");
  for (const name of ["inbox", "agents"]) {
    const head = kids(find(expanded, `${name}-opening`))[0];
    assert.equal(style(head, "gap"), GAP, "the words stay put when the rows arrive");
    assert.deepEqual(icons(head), [SECTION_ICONS[name].split("/").at(-1)]);
  }
  assert.ok(!style(inbox, "h") || style(inbox, "h") > side.split.other.inbox, "the folded cell clips the heading");
  assert.equal(find(expanded, "spaces-opening"), null);
});

test("an interruption on a loaded wide sidebar doesn't bring the opening bars back", async (t) => {
  const { side, draw } = await agentsPart([agent("t1", "working")], {
    props: { part: "lists" },
    sidebarWidth: 480,
  });
  side.split.total = 1900;
  assert.ok(find(draw(), "agent-t1"));
  const column = t.mock.method(side, "column", () => {
    throw new Error("interrupted");
  });
  assert.throws(draw, /interrupted/);
  column.mock.restore();
  const next = draw();
  assert.equal(find(next, "agents-opening"), null);
  assert.ok(find(next, "agent-t1"));
});

test("a cut in the middle of making rows leaves those rows ready for the retry", async (t) => {
  const { side, cx, draw } = await agentsPart([agent("t1", "working")], {
    props: { part: "lists" },
    sidebarWidth: 430,
  });
  side.split.total = 1950;
  const sections = t.mock.method(side.sections, "rows", () => {
    throw new Error("interrupted");
  });
  assert.throws(draw, /interrupted/);
  sections.mock.restore();
  const timers = [];
  cx.timer.after = (ms, fn) => timers.push([ms, fn]);
  assert.ok(find(draw(), "agents-opening"));
  for (const [ms, fn] of timers.splice(0)) if (!ms) fn(cx);
  assert.ok(side.views.views.has("agent-t1"));
  assert.ok(find(draw(), "agent-t1"));
});

test("the draw that folds has the counts as far apart as they stay, however long the Inbox was open", async (t) => {
  const { COUNT_CELL } = await import("../../shared/folded.js"),
    { side, draw } = await agentsPart([agent("t1", "working"), agent("t2", "wrong")], {
      props: { part: "lists" },
      sidebarWidth: 300,
    });
  draw();
  Object.assign(side.split, { total: 640, inbox: 440, spaces: 120 });
  host.state.sidebarWidth = 48;
  const counts = findAll(draw(), (n) => /^count-/.test(n.elementId ?? ""));
  assert.deepEqual([counts.length > 1, ...new Set(counts.map((n) => style(n, "h")))], [true, COUNT_CELL]);
  host.state.sidebarWidth = 480;
  draw();
  const render = t.mock.method(side.rail, "render");
  host.state.sidebarWidth = 48;
  assert.ok(find(draw(), "count-working"));
  assert.equal(render.mock.callCount(), 1, "the same heights need only one draw of the strip");
});

test("going to another tab draws Spaces, and the Inbox only when a doc it could be about is up there or before", async () => {
  const page = (tab) => ({ pane: `page-${tab}`, tab, mod: "tc-docs", terminal: null, movable: true }),
    { cx, side, draw } = await agentsPart([agent("t1", "working"), agent("t2", "working")], {
      props: { part: "lists" },
      panes: [page("tab-doc"), page("tab-home")],
      shared: { "tc.docs.shown": { "page-tab-doc": { path: "/docs/plan.md" }, "page-tab-home": { path: null } } },
    }),
    waits = [],
    told = [],
    [inbox, spaces] = side.over;
  cx.timer.after = (_ms, work) => waits.push(work);
  cx.notify = (one) => [inbox, spaces].includes(one) && told.push(one === inbox ? "inbox" : "spaces");
  const drawn = (now = {}) => {
    Object.assign(host.state, now);
    draw();
    waits.splice(0).forEach((work) => work(cx));
    return told.splice(0);
  };
  // Herdr also marks the agent you're in.
  const to = (tab, more) =>
    drawn({
      focused: { space: "s1", tab, pane: `p-${tab}` },
      agents: host.state.agents.map((one) => ({ ...one, focused: one.tab === tab })),
      ...more,
    });
  to("tab-t1");
  assert.deepEqual(to("tab-t2"), ["spaces"]);
  assert.deepEqual(to("tab-home"), ["spaces"], "a page with no doc");
  assert.deepEqual(to("tab-doc"), ["inbox", "spaces"], "to a doc");
  assert.deepEqual(to("tab-t1"), ["inbox", "spaces"], "and away from it");
  assert.deepEqual(
    drawn({ spaces: [...host.state.spaces, OTHER] }),
    ["inbox", "spaces"],
    "agents sort another way with two",
  );
  assert.deepEqual(
    to("tab-t2", { window: { ...host.state.window, active: false } }),
    ["inbox", "spaces"],
    "with something else new too",
  );
  // Each hears by itself of a note it shows, so one that neither does has neither drawn, whatever else was written with it.
  const { write } = await import("../../shared/one-read.js");
  write("tc.stress.note", 1);
  assert.deepEqual(drawn(), []);
  write("tc.stress.note", 2);
  assert.deepEqual(to("tab-t1"), ["spaces"], "beside what's new to one of them");
  to("tab-t2");
  // One that waits for Spaces alone, when something the Inbox shows changes before it's told.
  Object.assign(host.state, { focused: { space: "s1", tab: "tab-t1", pane: "p-t1" } });
  draw();
  assert.deepEqual(drawn({ window: { ...host.state.window, active: true } }), ["inbox", "spaces"]);
  // An answer from Home has the Inbox draw itself, in the frame the lists draw for the same news.
  const both = (then) => {
    Object.assign(host.state, { window: { ...host.state.window, active: !host.state.window.active } });
    then.before?.();
    draw();
    then.after?.();
    waits.splice(0).forEach((work) => work(cx));
    return told.splice(0);
  };
  const inboxDraws = () => side.inside[0].render(cx);
  assert.deepEqual(both({ after: inboxDraws }), ["spaces"], "it has the news already");
  assert.deepEqual(both({ before: inboxDraws }), ["inbox", "spaces"], "it drew too early for it");
  const cutOff = () => {
    const [its] = side.inside,
      whole = its.draw.bind(its);
    its.draw = (cx) => {
      whole(cx);
      throw new Error("cut off");
    };
    assert.throws(inboxDraws);
    delete its.draw;
  };
  assert.deepEqual(both({ after: cutOff }), ["inbox", "spaces"], "a draw that never ended shows nothing new");
});

test("on a Mac every count and the button under them fit in the shortest window with all three rings", async () => {
  const { BETWEEN, CELL, LETTERS_LEAST, blocksTall } = await import("../../shared/folded.js"),
    was = globalThis.window.viewport_size,
    all = ["working", "wrong", "waiting", "done", "shipped"].map((status, i) => agent(`t${i}`, status)),
    { side, at } = await folded(all, {
      window: { platform: "macos", titlebar: "none", fullscreen: false, visible: true },
    });
  host.state.layout = { id: "root", traffic_lights: [15, 19], children: [{ id: "sidebar", size: { px: 48 } }] };
  const { foldedTall } = await loadMod("../shared/sidebar.js"),
    three = blocksTall(true)["sidebar-footer"];
  let window = 500;
  globalThis.window.viewport_size = () => ({ width: 1000, height: window });
  try {
    while (blocksTall(true, foldedTall())["sidebar-footer"] < three) window++;
    const total = window - 45 - blocksTall(true, foldedTall()).pages - three;
    Object.assign(side.split, { alone: false, total, inbox: CELL + BETWEEN, spaces: 200 });
    const cells = findAll(at("agents-counts"), (n) => /^count-/.test(n.elementId ?? "")),
      tall = cells.length * (style(cells[0], "h") + BETWEEN) - BETWEEN;
    assert.ok(at("sheet-agents-expand"));
    // A hold on HQ and a section can each add a row. With more than that they scroll (rail.test.mjs).
    const most = 7 * (15 + BETWEEN) - BETWEEN;
    for (const px of [tall, most])
      assert.ok(CELL + BETWEEN + LETTERS_LEAST + px + CELL + BETWEEN <= total, `${px} in ${total}`);
  } finally {
    globalThis.window.viewport_size = was;
  }
});

test("folding in a short window takes the column's height from the blocks that window has", async () => {
  const { blocksTall } = await import("../../shared/folded.js"),
    { side } = await folded([agent("t1", "working")]),
    was = globalThis.window.viewport_size,
    sum = (folded) => Object.values(blocksTall(folded, 600)).reduce((all, px) => all + px, 0);
  globalThis.window.viewport_size = () => ({ width: 1000, height: 600 });
  try {
    side.split.total = 400;
    side.split.folds(true);
    assert.equal(side.split.total, 400 + sum(false) - sum(true));
  } finally {
    globalThis.window.viewport_size = was;
  }
});

// A worker its parent left behind, with no pane of its own.
const LEFT = {
  address: "t9",
  state: "live",
  parent: "t8",
  name: "edits",
  program: claude,
  cwd: WORKER,
  status: "done",
  report: "Pushed the fix",
  labels: {},
};

test("an agent that finishes has its bead on its row in front of you, and only its check if Herdr wasn't, one HQ runs with no tab too", async () => {
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { Motion } = await import("../../shared/motion.js");
  const { STEPS } = await loadMod("../shared/steps.js"),
    toShip = STEPS.map((step, i) => ({ ...step, at: i < 4 ? "done" : "now" }));
  for (const [tab, active, steps] of [
    [true, true, null],
    [true, false, null],
    [false, true, null],
    [false, false, null],
    [true, true, toShip],
    [false, true, toShip],
    [false, false, toShip],
  ]) {
    const { cx, over } = context(),
      motion = new Motion(),
      at = (status) =>
        reset({
          agents: [agent("hq", "working"), ...(tab ? [agent("t1", status)] : [])],
          localStorage: { "idle.open": "true" },
          spaces: space(["tab-hq", "tab-t1"]),
          window: { visible: true, active },
          focused: status === "seen" ? { terminal: "t1", agent: null } : null,
          terminals: [
            { address: "hq", state: "live", program: claude, status: "working", labels: { "tc.agent": "hq" } },
            {
              address: "t1",
              state: "live",
              program: claude,
              parent: tab ? null : "hq",
              status: status === "seen" ? (tab ? "idle" : "done") : status,
            },
          ],
        });
    motion.cx = cx;
    motion.back = 0;
    at("working");
    const list = new AgentList(cx, false),
      has = (id) => Boolean(find({ children: list.rows(Object.create(theme(), { motion: { value: motion } })) }, id));
    list.work = {
      of: (k) => ({ steps: k?.address === "t1" ? steps : null }),
      look() {},
      finishedBy: () => null,
      shippedAt: () => null,
    };
    const case_ = JSON.stringify({ tab, active, steps: Boolean(steps) });
    assert.equal(has("t1-bead"), false, case_);
    at("done");
    assert.equal(has("t1-bead"), active, case_);
    const checked = () => {
      const rows = list.rows(Object.create(theme(), { motion: { value: motion } }));
      return steps // With work left to ship it's a green ring there, since a check on the steps is live work's.
        ? style(find({ children: rows }, "here-t1-shipped"), "border_color") === theme().finished
        : icons(find({ children: rows }, "state-t1")).some((icon) => /check/.test(icon));
    };
    over();
    assert.equal(has("t1-bead"), active, case_);
    over(); // It stays a moment, and then fades.
    over();
    assert.equal(has("finish-t1"), false, `${case_}: once`);
    assert.equal(checked(), true, `${case_}: it has its check`);
    at(tab ? "idle" : "seen");
    assert.equal(checked(), false, "until you've opened it");
  }
});

test("one that finished as Herdr came back doesn't play, and one that's no longer listed is forgotten", async () => {
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { Motion } = await import("../../shared/motion.js"),
    { cx } = context(),
    motion = new Motion();
  const at = (...agents) =>
    reset({
      agents: [agent("hq", "working"), ...agents],
      localStorage: { "idle.open": "true" },
      spaces: space(["tab-hq", "tab-t1"]),
      window: { visible: true, active: true },
      terminals: [{ address: "hq", state: "live", program: claude, status: "working", labels: { "tc.agent": "hq" } }],
    });
  motion.cx = cx;
  at(agent("t1", "working"));
  const list = new AgentList(cx, false),
    draw = () => list.rows(Object.create(theme(), { motion: { value: motion } }));
  draw();
  motion.seen();
  at(agent("t1", "done"));
  draw();
  assert.deepEqual([list.finishes.at("t1"), list.finishes.checks("t1")], [null, true]);
  at();
  draw();
  assert.equal(list.finishes.now.size + Number(list.finishes.was.has("t1")), 0);
});

test("an agent opened with the sidebar folded isn't counted as finished any more", async () => {
  const page = await agentsPart([agent("t1", "working")], { sidebarWidth: 48 }),
    { finishes } = page.side.agents;
  finishes.set("t1", "played");
  host.state.agents = [agent("t1", "idle")];
  page.draw();
  assert.equal(finishes.checks("t1"), false);
});

test("a session whose parent has closed gets a row of its own, says what it did, and opens on a click", async () => {
  reset({
    agents: [agent("t1", "working")],
    terminals: [{ address: "t1", state: "live" }, LEFT],
    spaces: space(["tab-t1"]),
    localStorage: { "idle.open": "true" },
  });
  const { AgentList, agentCount, listedAgents } = await loadMod("tc-side/agents.js");
  const list = new AgentList(context().cx, false);

  const row = list.rows(theme()).find((r) => r.elementId === "agent-t9");
  assert.match(text(row), /^Edits.*Pushed the fix/);
  assert.equal(agentCount(listedAgents(), host.state.terminals), 2);
  assert.deepEqual(host.order, ["t1"], "the keys that move between agents' panes skip it");
  row.handlers.on_click();
  assert.equal(windowOf(host.ran.at(-1)), "t9");
  assert.deepEqual(list.counts(list.arrange()), { working: 1, idle: 1 }, "it's counted on the folded sidebar too");
});

test("a session whose parent quit to a shell gets a row, unless an agent further up has one or Herdr is still starting", async () => {
  const { listedAgents } = await loadMod("tc-side/agents.js");
  const shell = { address: "t8", state: "live", program: { key: "shell", shell: true, agent: false } };
  const listed = (terminals, more) => {
    reset({ agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live" }, ...terminals], ...more });
    return listedAgents().map((a) => a.address);
  };

  assert.deepEqual(listed([shell, LEFT]), ["t1", "t9"]);
  assert.deepEqual(listed([{ ...shell, parent: "t1" }, LEFT]), ["t1"], "it's nested under t1, through the shell");
  assert.deepEqual(
    listed([{ ...shell, program: claude }, LEFT]),
    ["t1", "t9"],
    "a parked parent has no row to sit under",
  );
  assert.deepEqual(
    listed([LEFT, { ...LEFT, address: "t10", parent: "t9" }]),
    ["t1", "t9"],
    "its own worker sits under it",
  );
  const away = { ...LEFT, address: "box/t9", parent: "box/t8" },
    on = (here, box) =>
      listed([LEFT, away], {
        machines: [
          { name: null, layout: here },
          { name: "box", layout: box },
        ],
      });
  assert.deepEqual(on("loading", "ready"), ["t1", "box/t9"]);
  assert.deepEqual(on("ready", "loading"), ["t1", "t9"], "one machine still loading holds back only its own");
  assert.deepEqual(on("ready", "unavailable"), ["t1", "t9", "box/t9"]);
});

test("a left-behind session's own helpers sit under it, and one that's blocked counts as needing you", async () => {
  reset({
    agents: [],
    spaces: [...space([]), OTHER],
    shared: { "agents.sort": "grouped" },
    terminals: [
      { ...LEFT, status: "blocked" },
      { address: "t10", state: "live", parent: "t9", name: "kid", program: claude, status: "working" },
    ],
  });
  const { AgentList, listedAgents, needsYouCount } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());
  assert.deepEqual(rowIds(rows), ["agent-section-space-null", "agent-t9", "helper-t9-t10"]);
  assert.equal(text(rows[0]), "No space");
  assert.equal(needsYouCount(listedAgents(), host.state.terminals), 1);
});

test("a click on the Agents heading folds its rows, remembered, and still says who needs you", async () => {
  reset({
    props: { part: "agents" },
    sidebarWidth: 430,
    agents: [agent("t1", "blocked"), agent("t5", "idle")],
    terminals: [
      { address: "t1", state: "live" },
      { address: "t5", state: "live" },
    ],
    spaces: [...space(["tab-t1", "tab-t5"]), OTHER],
    shared: { "agents.sort": "priority" },
  });
  const { default: SheetSide } = await loadMod("tc-side/main.js"),
    { cx, over } = context(),
    side = new SheetSide();
  side.init({}, cx);
  const heading = () => find(side.render(cx), "section-agents");
  const dots = () => findAll(heading(), (n) => style(n, "bg") === theme().needs_words).length;
  assert.deepEqual([text(heading()), dots()], ["Agents2", 0], "its rows say who needs you");
  assert.ok(find(side.render(cx), "agent-t1"));
  assert.ok(find(side.render(cx), "sheet-agent-sort"));
  // The heading is over the list, which hears of a press on it a moment after.
  const ran = async () => {
    for (let i = 0; i < 4; i++) await null;
  };
  heading().handlers.on_click({}, cx);
  await ran();
  assert.ok(find(side.render(cx), "agent-t1"), "still there while it closes");
  for (let i = 0; i < 3; i++) {
    over();
    await ran();
  }
  assert.deepEqual([text(heading()), dots()], ["Agents21 needs you", 1]);
  assert.equal(find(side.render(cx), "agent-t1"), null);
  assert.equal(find(side.render(cx), "sheet-agent-sort"), null, "there is nothing in sight to sort");
  const again = new SheetSide();
  again.init({}, cx);
  assert.equal(find(again.render(cx), "agent-t1"), null);
  find(again.render(cx), "section-agents").handlers.on_click({}, cx);
  await ran();
  assert.ok(find(again.render(cx), "agent-t1"));
});

test("a status section counts only the agents in its state, so helpers in another state don't add to it", async () => {
  // The report's case: an agent that needs you with three helpers (working, idle, needs you)
  // reads "Needs you 2", one for each Needs you mark.
  reset({
    agents: [agent("t1", "blocked")],
    terminals: [
      { address: "t1", state: "live" },
      { address: "t2", state: "live", parent: "t1", status: "working", name: "busy" },
      { address: "t3", state: "live", parent: "t1", status: "idle", name: "quiet" },
      { address: "t4", state: "live", parent: "t1", status: "blocked", name: "stuck" },
    ],
    spaces: space(["tab-t1"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());

  assert.equal(text(rows[0]), "Needs you2");
  assert.deepEqual(findAll(rows[0], (n) => style(n, "font_semibold")).map(text), ["Needs you"]);
  assert.equal(style(rows[0], "font_normal"), true, "the count stays regular");
  assert.equal(rowIds(rows).length, 5);
});

test("a folded group is still folded after a restart, and opens again only for one that wasn't in it", async () => {
  const state = {
    agents: [agent("t1", "blocked"), agent("t2", "done"), agent("t3", "working")],
    terminals: ["t1", "t2", "t3"].map((address) => ({ address, state: "live" })),
    spaces: space(["tab-t1", "tab-t2", "tab-t3"]),
  };
  reset(state);
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { cx } = context(),
    list = new AgentList(cx, true),
    ids = (from) => from.rows(theme()).map((r) => r.elementId.replace(/^(?:row|agent)-(?=agent|t)/, "")),
    stand = (address, status) =>
      reset({
        ...state,
        agents: (state.agents = state.agents.map((one) => (one.address === address ? agent(address, status) : one))),
      }),
    NEEDS = "agent-section-status-blocked",
    isShut = (from = list) => {
      const all = ids(from);
      assert.ok(all.includes(NEEDS), `the heading is there: ${all}`);
      return !all.some((id) => id.endsWith("t1"));
    },
    press = () => find({ children: list.rows(theme()) }, NEEDS).handlers.on_click(null, cx);
  assert.equal(isShut(), false);
  press();
  assert.equal(isShut(), true);
  assert.equal(isShut(new AgentList(cx, true)), true, "also after a restart");

  stand("t2", "working");
  assert.equal(isShut(), true, "nothing landed in it");
  stand("t3", "blocked");
  list.still = { over: new Set(["agents"]), drew() {}, of: () => null };
  assert.equal(isShut(), true, "not under the pointer");
  list.still = null;
  assert.equal(isShut(), false, "another one needs you");

  press();
  assert.equal(isShut(), true);
  stand("t3", "working");
  assert.equal(isShut(), true, "one that's done with it");
  stand("t3", "blocked");
  assert.equal(isShut(), false, "and needs you again");
});

test("a session with only a command running that waits on you counts as its row says", async () => {
  const count = async (it) => {
    const nav = { address: "t1", state: "live", status: "working", ...HQ_WAITING };
    reset({ agents: [agent("t1", "working")], terminals: [nav], shared: { "tc.yours": { t1: it } } });
    const { needingYou, needsYouCount, listedAgents } = await loadMod("tc-side/agents.js");
    return [needingYou(listedAgents([nav]), [nav]), needsYouCount(listedAgents([nav]), [nav])];
  };
  assert.deepEqual(await count({ says: "Try it on your phone", alone: true }), [["t1"], 1]);
  assert.deepEqual(await count({ says: "Answer 10: Menu look", question: "10" }), [[], 1]);
});

test("a working agent's message wakes its row alone and the hills say its latest words", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-24T21:27:00") });
  const agents = Array.from({ length: 7 }, (_, i) => agent(`t${i}`, "working"));
  reset({
    agents,
    terminals: agents.map(({ address, status, program }) => ({
      address,
      status,
      program,
      name: address,
      state: "live",
      report: { app: "claude-code", state: status, msg: "Reading" },
    })),
    spaces: space(agents.map(({ tab }) => tab)),
    window: { visible: true, active: true },
    sidebarWidth: 420,
  });
  const { default: SheetSide } = await loadMod("tc-side/main.js"),
    { cx, over } = context(),
    side = new SheetSide();
  side.init({}, cx);
  for (let i = 0; i < 4; i++) {
    side.render(cx);
    over();
    t.mock.timers.tick(300);
  }
  const { views, strip } = side.agents;
  assert.deepEqual(
    [...side.motion.used].filter((key) => key.startsWith("report.msg ")),
    [],
  );
  for (const { address } of agents) {
    const row = views.views.get(`agent-${address}`).entity.view;
    assert.match(text(row.render(cx)), /Reading/);
    assert.ok(row.motion.used.has(`report.msg ${address}`));
  }
  host.state.terminals = host.state.terminals.map((k) => ({ ...k, report: { ...k.report, msg: "Writing tests" } }));
  assert.match(text(views.views.get("agent-t1").entity.view.render(cx)), /Writing tests/);
  assert.ok(strip.pets.length);
  strip.tick(cx, { log: [], scrolled: 0 });
  assert.equal(strip.bubble?.says, "Writing tests");
});

test("an agent's row that's kept shows what it would if it were drawn again, whatever changed", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const one = (address, status, extra = {}) => ({
    address,
    state: "live",
    program: claude,
    status,
    name: address,
    ...extra,
  });
  reset({
    agents: [agent("t1", "working"), agent("t2", "idle"), agent("t3", "blocked")],
    terminals: [one("t1", "working", { report: { msg: "Reading" } }), one("t2", "idle"), one("t3", "blocked")],
    spaces: space(["tab-t1", "tab-t2", "tab-t3"]),
    window: { visible: true, active: true },
    sidebarWidth: 420,
    shared: { "agents.sort": "priority" },
  });
  const { default: SheetSide } = await loadMod("tc-side/main.js"),
    { cx, over } = context(),
    side = new SheetSide(),
    { state } = host;
  side.init({}, cx);
  side.agents.idleOpen = true;
  const { views } = side.agents,
    told = [],
    { notify } = cx;
  cx.notify = (row) => {
    if (row) told.push([...views.views].find(([, own]) => own.entity === row)?.[0]);
    return notify(row);
  };
  const draw = () => {
      side.render(cx);
      over();
      t.mock.timers.tick(300);
    },
    stale = keepRows(cx, views, draw);
  assert.deepEqual(stale(), []);
  assert.deepEqual([...views.views.keys()].filter((id) => /^agent-t/.test(id)).sort(), [
    "agent-t1",
    "agent-t2",
    "agent-t3",
  ]);
  told.length = 0;
  draw();
  assert.deepEqual(
    told.filter((id) => /^agent-t/.test(id)),
    [],
    "nothing changed",
  );
  const change = (address, now) => {
    state.agents = state.agents.map((a) => (a.address === address ? { ...a, ...now } : a));
    state.terminals = state.terminals.map((k) => (k.address === address ? { ...k, ...now } : k));
  };
  const changes = {
    "it says something else": () => change("t1", { report: { msg: "Writing the tests" } }),
    "its model": () => change("t1", { labels: { model: "Opus 5.6", effort: "high" } }),
    "it finishes": () => change("t1", { status: "done", turn: 1 }),
    "one starts": () => change("t2", { status: "working" }),
    "one is answered": () => change("t3", { status: "working" }),
    "another is in front": () => change("t2", { focused: true }),
    "it's pinned": () => change("t3", { pinned: true }),
    "its title": () => change("t2", { title: "Fix the total", name: "totals" }),
    "its space": () => change("t2", { space_name: "web" }),
    "an hour goes by": () => t.mock.timers.tick(3_600_000),
    "a day goes by": () => t.mock.timers.tick(86_400_000),
    "the sidebar gets wider": () => (state.sidebarWidth = 520),
    "by space": () => (state.shared["agents.sort"] = "space"),
    "the pointer is on one": () => find(side.render(cx), "agent-t1").handlers.on_hover(true, stale.cxOf("agent-t1")),
    "and leaves": () => find(side.render(cx), "agent-t1").handlers.on_hover(false, stale.cxOf("agent-t1")),
    "it has a project": () =>
      (state.shared["tc.projects"] = {
        active: ["billing"],
        of: { t1: "billing", t2: "billing" },
        names: {},
        spaces: {},
      }),
    "a second one starts": () =>
      (state.shared["tc.projects"] = { ...state.shared["tc.projects"], active: ["billing", "shop"] }),
    "one closes": () => {
      state.agents = state.agents.filter((a) => a.address !== "t3");
      state.terminals = state.terminals.filter((k) => k.address !== "t3");
    },
  };
  for (const [what, make] of Object.entries(changes)) {
    make();
    assert.deepEqual(stale(), [], what);
  }
});

test("an agent slides to its new group, but not under the pointer, in a scroll or once the sidebar opens, and may close on the way", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const one = (address, status) => ({ address, state: "live", program: claude, status, name: address });
  const start = async () => {
    reset({
      agents: [agent("t1", "working"), agent("t2", "working"), agent("t3", "idle")],
      terminals: [one("t1", "working"), one("t2", "working"), one("t3", "idle")],
      spaces: space(["tab-t1", "tab-t2", "tab-t3"]),
      window: { visible: true, active: true },
      sidebarWidth: 420,
      shared: { "agents.sort": "priority" },
    });
    const { default: SheetSide } = await loadMod("tc-side/main.js"),
      { cx, over } = context(),
      side = new SheetSide();
    side.init({}, cx);
    const draw = () => {
      const all = findAll(side.render(cx), (el) => /^(place|goes)-/.test(el.elementId ?? ""));
      for (const el of all) el.handlers?.on_size_change?.({ height: 40 }, cx);
      return all.filter((el) => style(el, "top")).map((el) => el.elementId.replace(/-\d+(?=$|-t\d$)/, ""));
    };
    const turns = (address, status) => {
      host.state.agents = host.state.agents.map((a) => (a.address === address ? { ...a, status } : a));
      host.state.terminals = host.state.terminals.map((k) => (k.address === address ? { ...k, status } : k));
    };
    for (let i = 0; i < 3; i++) {
      draw();
      over(); // What folds as the list first shows is done.
    }
    Object.assign(side.motion, { seenAt: Date.now(), back: 0 }); // It has been on screen for a while.
    return { side, draw, turns };
  };
  const { side, draw, turns } = await start();
  turns("t1", "idle");
  const waits = ({ side, draw }) => {
    draw();
    t.mock.timers.tick(30_000); // It has to have stopped for that long.
    Object.assign(side.motion, { seenAt: Date.now(), back: 0 });
  };
  waits({ side, draw });
  assert.deepEqual(draw(), ["goes-t1", "place-t2", "place-end status-working", "place-status-idle"], "Idle is folded");
  host.state.agents = host.state.agents.filter((a) => a.address !== "t1");
  assert.doesNotThrow(() => side.render(context().cx));
  assert.deepEqual(draw(), ["place-t2", "place-end status-working", "place-status-idle"]);

  for (const quiet of [
    (list) => (list.pointed = true),
    (list, { top }) => (top.turned = Date.now()),
    (list) => list.folds({ ordered: [] }),
  ]) {
    const next = await start();
    next.turns("t1", "idle");
    waits(next);
    quiet(next.side.agents, next.side);
    assert.deepEqual(next.draw(), []);
  }
});

test("a new agent joins at the end of those at work before its terminal is listed, and what's under it makes room", async () => {
  const one = (address) => ({
    address,
    state: "live",
    program: claude,
    status: "working",
    name: address,
    created_ms: 5,
  });
  reset({
    agents: [agent("t1", "working"), agent("t2", "working")],
    terminals: [one("t1"), one("t2")],
    spaces: space(["tab-t1", "tab-t2", "tab-t3"]),
    window: { visible: true, active: true },
    sidebarWidth: 420,
    shared: { "agents.sort": "priority" },
  });
  const { default: SheetSide } = await loadMod("tc-side/main.js"),
    { cx, over } = context(),
    side = new SheetSide();
  side.init({}, cx);
  const draw = () => {
    const drawn = side.render(cx),
      all = findAll(drawn, (el) => /^place-/.test(el.elementId ?? ""));
    for (const el of all) el.handlers?.on_size_change?.({ height: 40 }, cx);
    return { drawn, rows: all.map((el) => /^place-(t\d)/.exec(el.elementId)?.[1]).filter(Boolean) };
  };
  for (let i = 0; i < 3; i++) {
    assert.equal(
      findAll(draw().drawn, (el) => /^comes-/.test(el.elementId ?? "")).length,
      0,
      "those there first just are",
    );
    over();
  }
  Object.assign(side.motion, { seenAt: Date.now(), back: 0 });
  host.state.agents = [...host.state.agents, agent("t3", "working")];
  const { drawn, rows } = draw();
  assert.deepEqual(rows, ["t1", "t2", "t3"]);
  assert.equal(style(find(drawn, "comes-t3-fold"), "h"), 0, "it opens from nothing");
});

test("an agent that comes out of a folded group it was never drawn in opens up too, instead of all of it snapping", async () => {
  const names = ["t1", "t2", "t3"],
    are = (last) => names.map((name) => agent(name, name === "t3" ? last : "working"));
  reset({
    agents: are("idle"),
    spaces: space(names.map((name) => `tab-${name}`)),
    window: { visible: true, active: true },
    sidebarWidth: 420,
    shared: { "agents.sort": "priority" },
  });
  const { default: SheetSide } = await loadMod("tc-side/main.js"),
    { cx, over } = context(),
    side = new SheetSide();
  side.init({}, cx);
  const draw = () => {
    const drawn = side.render(cx);
    for (const el of findAll(drawn, (el) => /^place-/.test(el.elementId ?? "")))
      el.handlers?.on_size_change?.({ height: 40 }, cx);
    return drawn;
  };
  for (let i = 0; i < 3; i++) {
    draw();
    over();
  }
  assert.ok(!side.agents.slides.tall.has("t3"), "it's folded away");
  Object.assign(side.motion, { seenAt: Date.now(), back: 0 });
  host.state.agents = are("blocked");
  assert.equal(style(find(draw(), "comes-t3-fold"), "h"), 0);
});

test("a row drawn alone after the sidebar's timer has looked is still heard asking for its session's figures", async () => {
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { inDraw, terminals } = await import("../../shared/one-read.js"), // The copy the list has.
    { cx } = context();
  reset({
    agents: [agent("k1", "working")],
    spaces: space(["tab-k1"]),
    terminals: [{ address: "k1", state: "live", program: claude, status: "working", labels: { ctx: "45% 180K/400K" } }],
  });
  const list = new AgentList(cx, false),
    asked = () => {
      const used = new Set();
      inDraw(() => list.byAddr.get("k1").labels.ctx, used);
      return used.has("labels.ctx k1");
    };
  assert.equal(asked(), true);
  list.current(terminals()); // As the timer does, outside a draw.
  assert.equal(asked(), true);
});

test("the rings in the list turn where a step of them is cheap, once each row is a view of its own", async () => {
  const { cx, draw } = await agentsPart(["t1", "t2", "t3"].map((address) => agent(address, "working"))),
    waits = [];
  cx.timer.after = (_ms, run) => void waits.push(run);
  for (let i = 0; i < 3; i++) {
    draw();
    for (const run of waits.splice(0)) run(cx);
  }
  // Beside those in the hills, once they're made (hills-alive.js).
  assert.equal(turning(draw()).turns.filter(({ at }) => !/^(hills-lives|alive)-/.test(at)).length, 3);
  assert.deepEqual(dear(draw()), []);
  const { drives, stuck } = bars(draw());
  assert.ok(
    drives.includes("sheet-agents"),
    "a drag on the bar moves the list, which is in another view than what's drawn of the bar",
  );
  assert.deepEqual(stuck, []);
});

test("helpers stand where they belong in the draw that has the news, and a shell among them writes nothing", async () => {
  const kid = (address, status, created_ms, program = claude) => ({
      address,
      parent: "t1",
      state: "live",
      status,
      created_ms,
      program,
      name: address,
    }),
    shell = { name: "bash", agent: false },
    now = (two) => {
      host.state.terminals = [
        { address: "t1", state: "live", status: "working" },
        kid("k0", null, 0, shell),
        kid("k1", "working", 1),
        kid("k2", two, 2),
      ];
    };
  reset({ agents: [agent("t1", "working")], spaces: space(["tab-t1"]) });
  now("working");
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { cx } = context(),
    list = new AgentList(cx, true),
    kids = () =>
      list
        .arrange(cx)
        .helpers.get("t1")
        .map((one) => one.terminal.address)
        .join(" ");
  assert.match(kids(), /k1 k2/);
  now("blocked");
  assert.match(kids(), /^k2 k1/);
  const set = localStorage.setItem,
    wrote = [];
  localStorage.setItem = (key, value) => (wrote.push(key), set.call(localStorage, key, value));
  for (let i = 0; i < 5; i++) kids();
  localStorage.setItem = set;
  assert.deepEqual(
    wrote.filter((key) => key === "agents.places"),
    [],
  );
});

test("the times move on each half minute, a review's or a cloud session's too with no agent there", async () => {
  const { AgentList } = await loadMod("tc-side/agents.js"),
    every = [],
    draws = [],
    cx = {
      ...context().cx,
      notify: () => draws.push(1),
      timer: { every: (ms, fn) => every.push([ms, fn]), after() {} },
    };
  reset({ agents: [], spaces: space([]), terminals: [], window: { visible: true } });
  const list = new AgentList(cx, true),
    half = () => {
      draws.length = 0;
      for (const [ms, fn] of every) if (ms === 30_000) fn(cx);
      return draws.length;
    };
  assert.equal(half(), 0, "nothing there says how long");
  list.hasTimes = () => true;
  assert.equal(half(), 1);
  host.state.window = { visible: false };
  assert.equal(half(), 0, "hidden");
});

test("a stop that came to nothing draws nothing, even with a later one on its way", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-24T21:27:00") });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    timers = [],
    cx = { ...context().cx, timer: { every() {}, after: (ms, fn) => timers.push({ at: Date.now() + ms, fn }) } };
  reset({ agents: [], spaces: space(["tab-t1"]), terminals: [{ address: "t1", state: "live" }] });
  const list = new AgentList(cx, true),
    draws = [],
    start = Date.now();
  list.redraw = () => draws.push((Date.now() - start) / 1000);
  for (let s = 0; s <= 45; s++) {
    host.state.agents = [agent("t1", (s >= 1 && s < 5) || s >= 10 ? "idle" : "working")];
    for (const one of timers.splice(0)) one.at <= Date.now() ? one.fn(cx) : timers.push(one);
    if ([0, 1, 5, 10].includes(s) || draws.at(-1) === s) list.arrange(cx);
    t.mock.timers.tick(1000);
  }
  assert.deepEqual(draws, [40]);
});

test("grouped by space the places go on, so by priority again nothing has to settle first", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-24T21:27:00") });
  reset({
    agents: [agent("t1", "working")],
    terminals: [{ address: "t1", state: "live" }],
    spaces: [...space(["tab-t1"]), OTHER],
    shared: { "agents.sort": "priority" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { cx } = context(),
    list = new AgentList(cx, true);
  list.arrange(cx);
  host.state.shared["agents.sort"] = "grouped";
  host.state.agents = [agent("t1", "idle")];
  list.arrange(cx);
  t.mock.timers.tick(40_000);
  list.arrange(cx);
  assert.equal(list.order.in("t1"), "idle");
  host.state.shared["agents.sort"] = "priority";
  assert.equal(list.arrange(cx).rest[0].state, "idle");
});

test("on the hills HQ is the dragon, and one that's only called hq is like anyone else", async () => {
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { cx } = context(),
    capsOf = (labels) => {
      reset({
        agents: [agent("t1", "working", { name: "hq" }), agent("t2", "working", { name: "nav" })],
        spaces: space(["tab-t1", "tab-t2"]),
        terminals: ["t1", "t2"].map((address) => ({
          address,
          name: address === "t1" ? "hq" : "nav",
          state: "live",
          program: { ...claude, icon: "icons/claude.svg" },
          status: "working",
          labels: address === "t1" ? labels : {},
        })),
      });
      const list = new AgentList(cx, false);
      list.rows(theme());
      return list
        .pets()
        .filter(({ animal }) => animal === "dragon")
        .map(({ address, hq }) => [address, hq]);
    };
  assert.deepEqual(capsOf({ "tc.agent": "hq" }), [["t1", true]]);
  assert.deepEqual(capsOf({}), []);
});

test("Home's cards stand in the order of the sidebar's groups: those at work come before a finished one", async () => {
  const states = { t1: "idle", t2: "done", t3: "working", t4: "blocked" };
  reset({
    agents: Object.entries(states).map(([address, state]) => agent(address, state)),
    terminals: Object.keys(states).map((address) => ({ address, state: "live" })),
    spaces: space(Object.keys(states).map((address) => `tab-${address}`)),
  });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    list = new AgentList(context().cx, false);
  assert.deepEqual(
    list.forHome().map(({ address }) => address),
    ["t4", "t3", "t2", "t1"],
  );
});

test("the pages have those that need you in the sidebar's order, whoever has waited longest first", async () => {
  const all = ["t1", "t2", "t3"],
    { side, draw } = await agentsPart(all.map((address) => agent(address, "blocked")));
  const { agents } = side,
    now = Date.now();
  draw();
  for (const [i, address] of ["t2", "t3", "t1"].entries()) agents.order.places.get(address).at = now - 9000 + i * 1000;
  agents.changed.t1 = { at: now }; // The latest to change, which used to be first on the pages.
  assert.deepEqual(
    agents.forHome().map(({ address }) => address),
    ["t2", "t3", "t1"],
  );
});

test("each helper's state is worked out once, however many there are", async () => {
  const { helperTrees } = await loadMod("tc-side/agents.js"),
    helper = (address, parent, status = "working", more = {}) => ({
      address,
      parent,
      state: "live",
      program: claude,
      status,
      labels: {},
      ...more,
    }),
    all = [
      helper("hq", null),
      ...Array.from({ length: 30 }, (_, i) => helper(`k${i}`, "hq", i % 3 ? "working" : "idle")),
      helper("deep", "k4"),
      helper("gone", "hq", "working", { state: "ended" }),
      helper("orphan", "gone"),
    ],
    asked = [];
  const trees = helperTrees([{ address: "hq" }], all, (k, status) => {
    asked.push(k.address);
    return status;
  });
  const kids = trees.get("hq").map(({ terminal }) => terminal.address);
  assert.equal(kids.length, 31);
  assert.equal(kids[kids.indexOf("k4") + 1], "deep", "right under its own");
  assert.equal(asked.length, new Set(asked).size, "none is asked for twice");
});

test("a group where everyone waits says so on its heading and its card, with the animals of those who do", async () => {
  const drawn = { ...claude, icon: "icons/claude.svg" },
    list = ["t1", "t2", "t3"].map((address) => agent(address, "working", { program: drawn }));
  reset({
    agents: list,
    terminals: list.map(({ address, program }) => ({ address, state: "live", program })),
    spaces: space(list.map(({ tab }) => tab)),
    localStorage: { "working.open": "false" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    side = new AgentList(context().cx, false);
  side.width = 362;
  const at = side.arrange(),
    now = { t1: "waiting", t2: "waiting", t3: "done" }; // The last just finished, and keeps its place for a moment.
  for (const { agent: one } of at.ordered) one.status = now[one.address];
  side.groupFor = () => "working";
  const id = "agent-section-status-working",
    draw = () =>
      side
        .rows(theme(), at)
        .map((row) => find(row, id))
        .find(Boolean),
    head = draw();
  assert.match(text(head), /^Working ?2 ?waiting$/);
  assert.equal(kids(find(head, "says-agents-status-working")).length, 2);
  const everyone = Object.entries(now).map(([address, status]) => ({ address, status, name: address })),
    card = side.groupCard(theme(), "Working", everyone, { count: null, waits: 2 }).content();
  assert.match(text(card.top), /^Working ?2 ?waiting$/);

  // Sizing it measures every name, so a card that's gone isn't sized again.
  let sized = 0;
  const size = side.groupCard.bind(side);
  side.groupCard = (...of) => {
    sized++;
    return size(...of);
  };
  side.cards.enter(id, "row", { timer: { after() {} }, notify() {} });
  side.cards.opens(id);
  draw();
  assert.ok(sized > 0, "sized while it's up");
  side.cards.reset();
  sized = 0;
  draw();
  assert.equal(sized, 0);
});

test("the ground under the hills goes on into the foot only while hills are in sight", async () => {
  reset({ agents: [], terminals: [] });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    list = new AgentList(context().cx, true);
  list.strip.set = () => {}; // The hills as each step has them.
  const foot = (has) => {
    Object.assign(list.strip, { shown: null, under: null, isIn: true, ...has });
    return list.hillsAt({ ...theme(), motion: { cx: null } }, "hills", 300).foot;
  };
  const shown = { its: { foot: "#445566" } };
  assert.equal(foot({}), null, "not made");
  assert.equal(foot({ shown, isIn: false }), null, "made, and not in sight yet");
  assert.equal(foot({ shown }), "#445566");
  assert.equal(
    foot({ shown, under: shown, isIn: false }),
    "#445566",
    "another hour's come in over those that are there",
  );
});

test("the foot hears of the hills' ground only from a draw that finished, and the bars that stand in for the list have none", async (t) => {
  const { side, cx, draw } = await agentsPart([agent("t1", "working")], {
      props: { part: "lists" },
      sidebarWidth: 430,
    }),
    { GROUND } = await loadMod("tc-side/hills-strip.js"),
    { tell, told } = await loadMod("../shared/tell.js"),
    timers = [],
    after = () => {
      for (const [ms, fn] of timers.splice(0)) if (!ms) fn(cx);
      return told(GROUND) ?? null;
    };
  t.after(() => tell(GROUND, null));
  cx.timer.after = (ms, fn) => timers.push([ms, fn]);
  let foot = "#445566";
  const hillsAt = side.agents.hillsAt.bind(side.agents);
  t.mock.method(side.agents, "hillsAt", (...how) => ({ ...hillsAt(...how), foot }));
  side.split.total = 1900;
  draw();
  assert.equal(after(), "#445566");
  assert.ok(side.motion.parts.done.some(([name]) => name === "the moving lights on the hills"));
  foot = "#665544";
  const column = t.mock.method(side, "column", () => {
    throw new Error("interrupted");
  });
  assert.throws(draw, /interrupted/);
  column.mock.restore();
  assert.equal(after(), "#445566", "nobody saw those hills");
  side.motion.missed = 2;
  assert.ok(find(draw(), "agents-opening"));
  assert.ok(side.motion.parts.done.some(([name]) => name === "the gray bars after a cut"));
  assert.equal(after(), null, "a dark bar under no hills");
  assert.ok(find(draw(), "agent-t1"));
});

test("only words of its own keep a row's second line: one that said where it is till its name was known has none after", async () => {
  const one = [{ address: "t1", state: "live", status: "working", program: "opencode" }];
  reset({
    agents: [agent("t1", "working", { program: "opencode", space_name: "billing", tab_name: "Terminal" })],
    terminals: one,
    spaces: [...space(["tab-t1"]), OTHER],
    shared: { "agents.sort": "priority" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    list = new AgentList(context().cx, true),
    lines = () => kids(find({ children: list.rows(theme()) }, "agent-t1")).length;
  assert.equal(lines(), 2);
  list.status = () => null; // As with its name there, which is all it has.
  assert.equal(lines(), 1);
});
