import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, icons, kids, style, text, theme, focus_handle, nested } from "../../test/fake-host.mjs";

// Runs each task a list spawns, so a test can wait for the badge script.
function context() {
  const tasks = [];
  const after = [], cx = { new: (View, props) => nested(View, props, cx), focus_handle, timer: { every() {}, after: (_ms, fn) => after.push(fn) }, notify() {}, stop_propagation() {}, sleep: async () => {}, spawn: (fn) => tasks.push(fn(cx)) };
  // `over` lets a fold that has started finish.
  return { cx, over: () => after.splice(0).forEach((fn) => fn(cx)), settle: async () => { while (tasks.length) await tasks.shift(); } };
}

const claude = { name: "Claude Code", key: "claude", agent: true };
const agent = (address, status, extra = {}) => ({
  address, status, pane: `p-${address}`, tab: `tab-${address}`, space: "s1", space_name: "api",
  tab_name: "1", title: "", program: claude, seq: 1, pinned: false, focused: false, ...extra,
});
const reset = (state) => host.reset(state);
const space = (tabs) => [{ id: "s1", name: "api", tabs: tabs.map((id) => ({ id, name: "1" })) }];

const WORKER = "C:/repos/api-search";
// HQ (t1, with a pane) and its paneless worker t2 in a checkout of its own.
function hqWithWorker({ worker = {} } = {}) {
  return {
    agents: [agent("t1", "working")],
    terminals: [
      { address: "t1", state: "live" },
      { address: "t2", state: "live", parent: "t1", cwd: WORKER, status: "working", name: "search", program: claude, ...worker },
    ],
    spaces: space(["tab-t1"]),
  };
}

test("rows are grouped by status, most urgent first, and that order drives agent navigation", async () => {
  reset({
    agents: [agent("t1", "working"), agent("t2", "blocked")],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live" }],
    spaces: space(["tab-t1", "tab-t2"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());

  assert.deepEqual(rows.map((r) => r.elementId), ["agent-section-status-blocked", "agent-t2", "agent-section-status-working", "agent-t1"]);
  assert.match(text(rows[0]), /^Needs you/);
  assert.deepEqual(host.order, ["t2", "t1"]);
});

test("a paneless worker with nothing to report shows its branch and uncommitted lines", async () => {
  reset(hqWithWorker({ worker: { status: "idle" } }));
  const { AgentList } = await loadMod("tc-side/agents.js");
  const list = new AgentList(context().cx, true);
  list.git = { [WORKER]: { branch: "search-endpoint", added: "+12", removed: "−2" } };

  const worker = list.rows(theme()).find((r) => r.elementId === "helper-t1-t2");

  assert.match(text(find(worker, "status-t2")), /search-endpoint/);
  const branch = findAll(find(worker, "status-t2"), (n) => text(n) === "search-endpoint" && style(n, "truncate"))[0];
  assert.equal(style(branch, "text_ellipsis_start"), true, "branches sharing a long prefix keep the end that differs");
  assert.equal(text(find(worker, "lines-t2")), "+12−2");
});

test("a row is as tall as its words: one line under the name, or its name alone", async () => {
  const says = (address, msg) => ({ address, state: "live", report: msg && { msg }, program: claude, ...(address === "t4" && { parent: "t1" }) });
  reset({
    agents: [agent("t1", "working"), agent("t2", "working"), agent("t3", "working")],
    terminals: [says("t1", "Running the tests, then taking a picture of the sidebar in both themes before the review starts"), says("t2", "Running the tests"), says("t3"), says("t4")],
    spaces: space(["tab-t1", "tab-t2", "tab-t3"]), shared: { "agents.sort": "grouped" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const list = new AgentList(context().cx, false);
  list.width = 268;

  const rows = list.rows(theme());
  const lines = (address) => { const status = find({ children: rows }, `status-${address}`); return status ? style(status, "h") : 0; };
  assert.deepEqual(["t1", "t2", "t3", "t4"].map(lines), [18, 18, 0, 0]);
  assert.deepEqual(rows.filter((r) => style(r, "h") !== undefined && !r.elementId.startsWith("agent-section")), [], "no row has a set height");
});

test("a row's status says what the agent reports, else where it runs, else its model and effort", async () => {
  reset({
    agents: [agent("t1", "working"), agent("t2", "idle"), agent("t3", "idle", { tab: "tab-t3" })],
    terminals: [
      { address: "t1", state: "live", report: { msg: "Running the tests" }, labels: { model: "Fable 5.2", effort: "medium" } },
      { address: "t2", state: "live", labels: { model: "Fable 5.2", effort: "medium" } },
      { address: "t3", state: "live", labels: { model: "Opus 5.5" } },
    ],
    spaces: space(["tab-t1", "tab-t2", "tab-t3"]),
    localStorage: { "idle.open": "true" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());

  assert.equal(text(find(rows[1], "status-t1")), "Running the tests");
  // Priority view: no space header above, so the space goes in the status.
  assert.equal(text(find(rows[3], "status-t2")), "api");
  host.state.shared["agents.sort"] = "grouped";
  const grouped = new AgentList(context().cx, false).rows(theme());
  assert.equal(text(find(grouped[2], "status-t2")), "Fable · medium");
});

test("an idle helper shows its last report, so what it found is there without opening it", async () => {
  reset(hqWithWorker({ worker: { status: "idle", report: { msg: "Mockups ready; two picks to make" } } }));
  const { AgentList } = await loadMod("tc-side/agents.js");

  const worker = new AgentList(context().cx, false).rows(theme()).find((r) => r.elementId === "helper-t1-t2");

  assert.equal(text(find(worker, "status-t2")), "Mockups ready; two picks to make");
});

test("a helper that is a plain shell takes the name line alone", async () => {
  const shell = { key: "shell", name: "pwsh", shell: true, agent: false };
  reset(hqWithWorker({ worker: { program: shell, status: null } }));
  const { AgentList } = await loadMod("tc-side/agents.js");

  const worker = new AgentList(context().cx, false).rows(theme()).find((r) => r.elementId === "helper-t1-t2");

  assert.equal(find(worker, "status-t2"), null);
});

test("a helper's icon sits under its parent's name, and a helper's helper one step further", async () => {
  reset({
    agents: [agent("t1", "working", { program: { ...claude, icon: "icons/claude.svg" } })],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live", parent: "t1", status: "working" }, { address: "t3", state: "live", parent: "t2", status: "working" }],
    spaces: space(["tab-t1"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const [, parent, child, grandchild] = new AgentList(context().cx, false).rows(theme());
  const step = style(kids(parent)[1], "pl");

  assert.equal(style(child, "pl"), style(parent, "px") + step);
  assert.equal(style(grandchild, "pl"), style(child, "pl") + step);
});

test("a row leaves how full its agent is to its card, and keeps the pin's room, so its name holds still on hover", async () => {
  reset({ agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live", labels: { ctxhigh: "95% 950K/1M" } }], spaces: space(["tab-t1"]) });
  const { AgentList } = await loadMod("tc-side/agents.js"), list = new AgentList(context().cx, false), wide = () => style(find(list.rows(theme())[1], "pin-slot-t1"), "w");
  const resting = wide();
  assert.ok(!text(list.rows(theme())[1]).includes("%"));
  assert.equal(find(list.rows(theme())[1], "pin-t1"), null);
  list.hovered = "t1";
  assert.ok(find(list.rows(theme())[1], "pin-t1"));
  assert.deepEqual([wide(), resting > 0], [resting, true]);
});

test("a pinned agent leads the list with no heading over it", async () => {
  reset({
    agents: [agent("t1", "working"), agent("t2", "idle", { pinned: true })],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live" }],
    spaces: space(["tab-t1", "tab-t2"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  assert.deepEqual(new AgentList(context().cx, false).rows(theme()).map((r) => r.elementId), ["agent-t2", "agent-section-status-working", "agent-t1"]);
});

test("an idle agent draws no mark, in a slot as wide as a finished one's check", async () => {
  reset({
    agents: [agent("t1", "idle"), agent("t2", "done")],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live" }],
    spaces: space(["tab-t1", "tab-t2"]),
    shared: { "agents.sort": "grouped" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());
  const slot = (row) => findAll(row, (n) => style(n, "w") === 14)[0];

  assert.deepEqual(kids(slot(rows[1])), []);
  assert.deepEqual(kids(slot(rows[2])).map((n) => [n.arg, style(n, "text_color")]), [["mods/tc-docs/check.svg", theme().finished]]);
});

test("a needs-you row's mark and its forced-open helper fold are as wide as other rows', so contexts and fold chevrons line up", async () => {
  reset({
    agents: [agent("t1", "blocked"), agent("t3", "working")],
    terminals: [
      { address: "t1", state: "live" }, { address: "t2", state: "live", parent: "t1", status: "blocked" },
      { address: "t3", state: "live" }, { address: "t4", state: "live", parent: "t3", status: "working" },
    ],
    spaces: space(["tab-t1", "tab-t3"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());
  const needsYou = rows.find((r) => r.elementId === "agent-t1");
  const working = rows.find((r) => r.elementId === "agent-t3");
  const markOf = (row) => kids(kids(row)[0]).at(-1);

  assert.equal(style(drawnIn(markOf(needsYou)), "bg"), theme().needs_words, "a red dot");
  assert.equal(style(markOf(needsYou), "w"), style(markOf(working), "w"));
  assert.equal(style(find(needsYou, "helper-fold-t1"), "px"), style(find(working, "helper-fold-t3"), "px"));
});

// What Claude Code reported on 2026-12-09: HQ after its turn, holding its background wait.
const HQ_WAITING = {
  report: { app: "claude-code", msg: "ci-handoff build and waiting-state findings still running", state: "done" },
  records: { b4foqi6pe: { app: "claude-code", state: "working", title: "Wait on the two workers still running" } },
};
const spins = (node) => findAll(node, (n) => n.kind === "svg" && String(n.arg).includes("spinner")).length > 0;
const markOf = (row) => kids(kids(row)[0]).at(-1);
// The mark itself, inside the words it leads.
const drawnIn = (el) => findAll(el, (n) => n.kind === "svg" || style(n, "rounded_full"))[0];

test("a session whose turn has ended but holds a background command draws the still dashed ring, not the spinner", async () => {
  reset({
    agents: [agent("t1", "working")],
    terminals: [{ address: "t1", state: "live", status: "working", labels: { "tc.agent": "hq" }, ...HQ_WAITING }],
    spaces: space(["tab-t1"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());
  const row = rows.find((r) => r.elementId === "agent-t1");

  assert.equal(spins(row), false, "nothing on the row moves");
  assert.equal(drawnIn(markOf(row)).arg, "mods/tc-side/circle-dashed.svg");
  assert.match(text(find(row, "status-t1")), /ci-handoff build and waiting-state findings still running/);
});

test("a session waiting on commands it left running names them, whatever it said last", async () => {
  const server = { app: "claude-code", state: "working", title: "Start the dev server" }, tests = { ...server, title: "Watch the tests" };
  const lineOf = async (report, records) => {
    reset({ agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live", status: "working", report: { app: "claude-code", ...report }, records }], spaces: space(["tab-t1"]) });
    const { AgentList } = await loadMod("tc-side/agents.js");
    const row = new AgentList(context().cx, false).rows(theme()).find((r) => r.elementId === "agent-t1");
    assert.equal(spins(row), false);
    return text(find(row, "status-t1"));
  };
  assert.match(await lineOf({ msg: "1 shell still running", state: "working" }, { buk318wsy: server }), /^Still running: Start the dev server$/);
  assert.match(await lineOf({ msg: "Built the page and pushed it", state: "done" }, { buk318wsy: server }), /^Still running: Start the dev server$/);
  assert.match(await lineOf({ msg: "Built the page", state: "done" }, { b1: server, b2: tests }), /^Still running: Start the dev server, and 1 more$/);
  assert.match(await lineOf({ msg: "Built the page", state: "done" }, { b1: { ...server, title: null } }), /^Built the page$/, "with no name for it, its own words");
});

test("a session still in its turn keeps the spinner while a background command runs", async () => {
  reset({
    agents: [agent("t1", "working")],
    terminals: [{
      address: "t1", state: "live", status: "working",
      report: { app: "claude-code", msg: "Reading both workers' recent screens", state: "working" },
      records: HQ_WAITING.records,
    }],
    spaces: space(["tab-t1"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const row = new AgentList(context().cx, false).rows(theme()).find((r) => r.elementId === "agent-t1");

  assert.equal(spins(row), true);
});

test("a background subagent is model work, so a session whose turn ended keeps the spinner while one runs", async () => {
  reset({
    agents: [agent("t1", "working")],
    terminals: [{
      address: "t1", state: "live", status: "working",
      report: { app: "claude-code", msg: "Probe started", state: "done" },
      records: { a42b6cd00bba17704: { app: "claude-code", state: "working", title: "Background record probe" } },
    }],
    spaces: space(["tab-t1"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const row = new AgentList(context().cx, false).rows(theme()).find((r) => r.elementId === "agent-t1");

  assert.equal(spins(row), true);
});

test("a paneless worker that only watches CI after its turn draws the still mark on its helper row", async () => {
  reset({
    agents: [agent("t1", "idle")],
    terminals: [
      { address: "t1", state: "live" },
      {
        address: "t2", state: "live", parent: "t1", status: "working", name: "ci-handoff", program: claude,
        report: { app: "claude-code", msg: "Pushed 1a2b3c4; CI running", state: "done" },
        records: { bk2m9x7qa: { app: "claude-code", state: "working", title: "Watch the CI run for 1a2b3c4" } },
      },
    ],
    spaces: space(["tab-t1"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());
  const helper = rows.find((r) => r.elementId === "helper-t1-t2");

  assert.equal(spins(helper), false);
  assert.match(text(helper), /Still running: Watch the CI run for 1a2b3c4/);
});

test("how long HQ's worker has been at it starts again with each turn, by space too", async () => {
  const at = Date.now(), old = { s: "working", at: at - 26 * 3_600_000 };
  const worker = (status) => ({ agents: [agent("hq", "working")], spaces: space(["tab-hq"]), shared: { "agents.sort": "grouped" },
    terminals: [{ address: "hq", state: "live", program: claude, labels: { "tc.agent": "hq" } }, { address: "nav", name: "nav", parent: "hq", state: "live", status, program: claude }] });
  reset({ ...worker("idle"), localStorage: { "agents.changed": JSON.stringify({ hq: old, nav: old }) } });
  const { AgentList } = await loadMod("tc-side/agents.js"), list = new AgentList(context().cx, false);
  list.rows(theme());
  reset({ ...worker("working") });
  list.rows(theme());
  assert.ok(list.forHome().find(({ address }) => address === "nav").since >= at);
});

test("a worker of HQ's that hasn't said its status yet is kept once, not on every draw", async () => {
  reset({ agents: [agent("hq", "working")], spaces: space(["tab-hq"]), shared: { "agents.sort": "grouped" },
    terminals: [{ address: "hq", state: "live", program: claude, labels: { "tc.agent": "hq" } }, { address: "nav", name: "nav", parent: "hq", state: "live", status: null, program: claude }] });
  const { AgentList } = await loadMod("tc-side/agents.js"), list = new AgentList(context().cx, false);
  list.rows(theme());
  const kept = list.changed.nav;
  list.rows(theme());
  assert.ok(kept);
  assert.equal(list.changed.nav, kept);
});

test("a row with no steps says how long its agent has been working", async () => {
  reset({
    agents: [agent("t1", "working"), agent("t2", "blocked")], sidebarWidth: 362,
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live" }],
    spaces: space(["tab-t1", "tab-t2"]),
    localStorage: { "agents.changed": JSON.stringify(Object.fromEntries([["t1", "working"], ["t2", "blocked"]].map(([id, s]) => [id, { s, at: Date.now() - 12.5 * 60_000 }]))) },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const list = new AgentList(context().cx, false), rows = list.rows(theme()), says = (id) => text(rows.map((row) => find(row, `mark-${id}`)).find(Boolean));

  assert.equal(says("t1"), "Working12m");
  assert.equal(says("t2"), "Needs you", "a time there would read as how long it worked");
});

test("by priority, Waiting sits between Working and Idle and counts its own agents", async () => {
  reset({
    agents: [agent("t1", "working"), agent("t2", "working"), agent("t3", "idle")],
    terminals: [
      { address: "t1", state: "live", status: "working", report: { app: "claude-code", msg: "Running the tests", state: "working" } },
      { address: "t2", state: "live", status: "working", ...HQ_WAITING },
      { address: "t3", state: "live" },
    ],
    spaces: space(["tab-t1", "tab-t2", "tab-t3"]),
    localStorage: { "idle.open": "true" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());

  assert.deepEqual(rows.map((r) => r.elementId), [
    "agent-section-status-working", "agent-t1", "agent-section-status-waiting", "agent-t2", "agent-section-status-idle", "agent-t3",
  ]);
  assert.equal(text(rows[2]), "Waiting1");
});

test("once every session only waits on background commands, nothing in the list spins", async () => {
  reset({
    agents: [agent("t1", "working"), agent("t3", "idle")],
    terminals: [
      { address: "t1", state: "live", status: "working", ...HQ_WAITING },
      {
        address: "t2", state: "live", parent: "t1", status: "working", name: "ci-handoff", program: claude,
        report: { app: "claude-code", msg: "Pushed 1a2b3c4; CI running", state: "done" },
        records: { bk2m9x7qa: { app: "claude-code", state: "working", title: "Watch the CI run for 1a2b3c4" } },
      },
      { address: "t3", state: "live" },
    ],
    spaces: space(["tab-t1", "tab-t3"]),
    localStorage: { "working.open": "false" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());

  assert.equal(rows.some((r) => r.elementId === "agent-section-status-working"), false, "no Working section, folded or open");
  assert.equal(rows.some(spins), false);
});

test("a row leads with the agent's own name, then its own title, before the program", async () => {
  reset({
    agents: [agent("t1", "idle", { title: "✳ Fix the nav flicker" }), agent("t2", "idle"), agent("t3", "idle", { title: "C:\\Users\\me" })],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live", name: "reviewer" }, { address: "t3", state: "live" }],
    spaces: [{ id: "s1", name: "api", tabs: [{ id: "tab-t1", name: "1" }, { id: "tab-t2", name: "2" }, { id: "tab-t3", name: "3" }] }],
    shared: { "agents.sort": "grouped" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());
  const name = (row) => text(row).split(/\d+m|<1m/)[0];

  assert.equal(name(rows[1]), "Fix the nav flicker");
  assert.equal(name(rows[2]), "reviewer");
  assert.equal(name(rows[3]), "Claude Code");
});

test("a sub-agent with a pane keeps its own row instead of repeating under its parent, and helpers sort needs you first", async () => {
  reset({
    agents: [agent("t1", "working"), agent("t4", "working")],
    terminals: [
      { address: "t1", state: "live" },
      { address: "t2", state: "live", parent: "t1", status: "idle", name: "idle-helper" },
      { address: "t3", state: "live", parent: "t1", status: "blocked", name: "stuck-helper" },
      { address: "t4", state: "live", parent: "t1" },
    ],
    spaces: space(["tab-t1", "tab-t4"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const ids = new AgentList(context().cx, false).rows(theme()).map((r) => r.elementId);

  assert.deepEqual(ids, ["agent-section-status-blocked", "agent-t1", "helper-t1-t3", "helper-t1-t2", "agent-section-status-working", "agent-t4"]);
});

test("a folded parent's helpers still count in their state's section, so an idle parent of working helpers doesn't read Working 0", async () => {
  reset({
    agents: [agent("t1", "idle")],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live", parent: "t1", status: "working" }, { address: "t3", state: "live", parent: "t1", status: "working" }],
    spaces: space(["tab-t1"]),
    localStorage: { "helpers.folded": JSON.stringify({ t1: true }) },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());

  assert.equal(text(rows[0]), "Working2");
  assert.equal(rows.length, 2);
});

test("helpers start folded under the layout's Helpers option, except one that needs you", async () => {
  const state = (status) => ({
    agents: [agent("t1", "working")],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live", parent: "t1", status }],
    spaces: space(["tab-t1"]),
    layoutOptions: { helpers: "folded" },
  });
  reset(state("working"));
  const { AgentList } = await loadMod("tc-side/agents.js");
  const quiet = new AgentList(context().cx, false).rows(theme()).map((r) => r.elementId);
  reset(state("blocked"));
  const stuck = new AgentList(context().cx, false).rows(theme()).map((r) => r.elementId);

  assert.deepEqual(quiet, ["agent-section-status-working", "agent-t1"]);
  assert.ok(stuck.includes("helper-t1-t2"));
});

test("the Agents heading counts helpers too, folded or not, so it never reads fewer than a section under it", async () => {
  // hq with one folded helper: the section reads "Working 2", so the heading must too.
  reset({
    props: { part: "agents" },
    agents: [agent("t1", "working")],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live", parent: "t1", status: "working", name: "herdr-redesign" }],
    spaces: space(["tab-t1"]),
    layoutOptions: { helpers: "folded" },
  });
  const { default: SheetSide } = await loadMod("tc-side/main.js");
  const side = new SheetSide();

  const title = side.agentsTitle(theme());

  assert.equal(text(title), "Agents2");
});

test("HQ isn't one of the agents counted, since it hands the work out", async () => {
  reset({ props: { part: "agents" }, agents: [agent("t1", "idle", { pinned: true }), agent("t2", "working")], spaces: space(["tab-t1", "tab-t2"]),
    terminals: [{ address: "t1", state: "live", program: claude, labels: { "tc.agent": "hq" } }, { address: "t2", state: "live", program: claude }] });
  const { default: SheetSide } = await loadMod("tc-side/main.js");
  assert.equal(text(new SheetSide().agentsTitle(theme())), "Agents1");
  for (const sort of ["priority", "grouped"]) {
    reset({ props: { part: "agents" }, agents: [agent("t1", "idle", { pinned: true })], spaces: space(["tab-t1"]), shared: { "agents.sort": sort },
      terminals: [{ address: "t1", state: "live", program: claude, labels: { "tc.agent": "hq" } }, ...["t2", "t3"].map((address) => ({ address, state: "live", parent: "t1", status: "working", program: claude }))] });
    assert.equal(text(new SheetSide().agentsTitle(theme())), "Agents2", `what it started counts, by ${sort}`);
  }
});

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
    spaces: space(["tab-t1", "tab-t5"]),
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

test("grouped by space, a folded space counts its helpers as the heading does", async () => {
  reset({
    agents: [agent("t1", "working")],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live", parent: "t1", status: "idle" },
      { address: "t3", state: "live", parent: "t1", program: { name: "pwsh", shell: true, agent: false } }],
    spaces: space(["tab-t1"]),
    shared: { "agents.sort": "grouped" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const { cx } = context();
  const list = new AgentList(cx, false);

  list.rows(theme())[0].handlers.on_click(null, cx);
  const rows = list.rows(theme());

  assert.equal(rows.length, 1);
  assert.match(text(rows[0]), /^api2/);
});

test("grouped by space, a space with working agents doesn't fold into a names line", async () => {
  host.reset({
    agents: [agent("t1", "working")],
    terminals: [{ address: "t1", state: "live", name: "nav-flicker" }],
    spaces: space(["tab-t1"]),
    shared: { "agents.sort": "grouped" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());

  assert.deepEqual(rows.map((r) => r.elementId), ["agent-section-space-s1", "agent-t1"]);
});

test("an OpenCode row's title drops OpenCode's OC prefix, which its icon already says", async () => {
  const opencode = { name: "OpenCode", key: "opencode", agent: true };
  reset({
    agents: [agent("t1", "working", { program: opencode, title: "OC | Fix the nav flicker" }), agent("t2", "working", { title: "OC | Not OpenCode" })],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live" }],
    spaces: space(["tab-t1", "tab-t2"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());

  assert.match(text(rows.find((r) => r.elementId === "agent-t1")), /^Fix the nav flicker/);
  assert.match(text(rows.find((r) => r.elementId === "agent-t2")), /^OC \| Not OpenCode/);
});

test("an OpenCode title that is only its prefix, or a path after it, doesn't name the row", async () => {
  const opencode = { name: "OpenCode", key: "opencode", agent: true };
  const titleOf = async (title) => {
    reset({ agents: [agent("t1", "working", { program: opencode, title })], terminals: [{ address: "t1", state: "live" }], spaces: space(["tab-t1"]) });
    const { AgentList } = await loadMod("tc-side/agents.js");
    return text(new AgentList(context().cx, false).rows(theme()).find((r) => r.elementId === "agent-t1"));
  };

  const bare = await titleOf("OC | ");
  const path = await titleOf("OC | ~/Developer/dotfiles");

  assert.match(bare, /^OpenCode/);
  assert.match(path, /^OpenCode/);
});

// The Agents part, whole, with these agents.
async function agentsPart(list, more = {}) {
  reset({ props: { part: "agents" }, agents: list, terminals: list.map((a) => ({ address: a.address, state: "live" })), spaces: space(list.map((a) => a.tab)), ...more });
  const { default: SheetSide } = await loadMod("tc-side/main.js"), side = new SheetSide(), cx = { new: (View, props) => nested(View, props, cx), focus_handle, timer: { every() {}, after() {} }, spawn() {}, notify() {}, stop_propagation() {} };
  side.init({ part: "agents" }, cx);
  return { cx, side, draw: () => side.render(cx) };
}

test("the sort menu says how the agents are sorted, and a pick in it sorts them", async () => {
  const { cx, draw } = await agentsPart([agent("t1", "working")]), sort = () => find(draw(), "sheet-agent-sort"), groups = () => findAll(draw(), (n) => /^agent-section-/.test(n.elementId ?? "") && text(n)).map((n) => text(n));
  assert.equal(findAll(sort(), (n) => n.kind === "svg")[0].arg, "mods/tc-side/arrow-down-wide-narrow.svg", "Priority reads as a sort, not a clock");
  assert.deepEqual(groups(), ["Working1"]);
  find(sort(), "sheet-agent-sort-menu").handlers.on_open_change(true, cx);
  assert.match(text(sort()), /Priority.*Grouped by space/);
  find(sort(), "sort-grouped").handlers.on_click({}, cx);
  assert.deepEqual(groups(), ["api"]);
});

test("while the pointer is on the agents no row changes place, and each still says how it is", async () => {
  const [one, two, three] = [agent("t1", "working"), agent("t2", "working"), agent("t3", "idle", { pinned: true })], now = (...list) => Object.assign(host.state, { agents: list, terminals: list.map((a) => ({ address: a.address, state: "live" })), spaces: space(list.map((a) => a.tab)) });
  const { cx, side, draw } = await agentsPart([one, two, three]), rows = () => findAll(draw(), (n) => /^agent-t\d$/.test(n.elementId ?? "")).map((n) => n.elementId.slice(6)), block = () => find(draw(), "agents-block").handlers, before = rows();
  host.state.window = { visible: true, active: true };
  block().on_mouse_move({}, cx);
  now({ ...two, status: "blocked" }, three, agent("t4", "blocked")); // One needs you, one went and one is new.
  assert.deepEqual(rows(), before);
  assert.deepEqual([...host.order].sort(), ["t2", "t3"], "no key goes to the one that went");
  const mark = () => icons(find(draw(), "mark-t2")).join(), held = mark();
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

test("a helper that starts or ends under the pointer moves no agent", async () => {
  const kid = { address: "k1", state: "live", parent: "t1", status: "working", name: "tests", program: claude }, own = [{ address: "t1", state: "live" }, { address: "t2", state: "live" }];
  const { cx, side, draw } = await agentsPart([agent("t1", "working"), agent("t2", "working")], { terminals: own }), on = () => find(draw(), "agents-block").handlers.on_mouse_move({}, cx);
  on(); host.state.terminals = [...own, kid];
  assert.equal(find(draw(), "helper-fold-t1"), null);
  side.split.still.free(); find(draw(), "helper-fold-t1").handlers.on_click({}, cx);
  const says = () => text(find(draw(), "helper-t1-k1"));
  on(); assert.doesNotMatch(says(), /Half way/);
  host.state.terminals = [...own, { ...kid, report: { msg: "Half way" } }];
  assert.match(says(), /Half way/, "but it says what's so");
  host.state.terminals = own;
  assert.ok(find(draw(), "helper-fold-t1"));
  side.split.still.free(); assert.equal(find(draw(), "helper-fold-t1"), null);
});

test("the last agent to close keeps its place under the pointer, folded too", async () => {
  const shut = () => Object.assign(host.state, { agents: [], terminals: [], spaces: [] });
  const { cx, draw, side } = await agentsPart([agent("t1", "working")]);
  host.state.window = { visible: true, active: true };
  find(draw(), "agents-block").handlers.on_mouse_move({}, cx); shut();
  assert.ok(find(draw(), "agent-t1")); assert.doesNotMatch(text(find(draw(), "agents-block")), /No agents to show yet/);
  side.split.still.free();
  assert.match(text(find(draw(), "agents-block")), /No agents to show yet/);

  const card = await folded([agent("t1", "working")]);
  host.state.window = { visible: true, active: true };
  card.over(true); card.list(); card.at("agents-card").handlers.on_mouse_move({}, card.cx); shut();
  assert.ok(find(card.list(), "agent-t1"));
});

test("a move between a pin and the next draw doesn't hold the old order", async () => {
  const { cx, side, draw } = await agentsPart([agent("t1", "working"), agent("t2", "working")]), rows = () => findAll(draw(), (n) => /^agent-t\d$/.test(n.elementId ?? "")).map((n) => n.elementId.slice(6)), last = rows()[1], block = find(draw(), "agents-block").handlers;
  block.on_mouse_move({}, cx);
  side.agents.togglePin(agent(last, "working"), cx);
  block.on_mouse_move({}, cx);
  assert.equal(rows()[0], last);
});

test("the folded sidebar's card holds still under the pointer, and its counts don't", async () => {
  const [one, two] = [agent("t1", "working"), agent("t2", "working")], now = (...list) => Object.assign(host.state, { agents: list, terminals: list.map((a) => ({ address: a.address, state: "live" })), spaces: space(list.map((a) => a.tab)) });
  const { cx, draw, at, over, list } = await folded([one, two]), rows = () => findAll(list(), (n) => /^agent-t\d$/.test(n.elementId ?? "")).map((n) => n.elementId.slice(6));
  host.state.window = { visible: true, active: true };
  over(true); const before = rows();
  at("agents-card").handlers.on_mouse_move({}, cx);
  now(one, { ...two, status: "blocked" }, agent("t4", "working"), agent("t5", "working"));
  assert.deepEqual(rows(), before);
  assert.equal(text(at("count-working")), "3");
});

// Folded, with what a pointer resting on the counts opens.
async function folded(list, more) {
  const page = await agentsPart(list, { sidebarWidth: 48, ...more }), at = (id) => find(page.draw(), id), over = (on) => { at("row-agents-counts").handlers.on_hover(on, page.cx); page.side.rail.cards.warm = on; };
  return { ...page, at, over, list: () => at("agents-card") };
}

test("folded, what's live is counted under its own mark, and a check only counts turns that finished", async () => {
  const { Rail } = await loadMod("tc-side/rail.js"), { stateMark } = await loadMod("../shared/work-states.js"), { dress } = await loadMod("../shared/look.js"), { Motion } = await loadMod("../shared/motion.js");
  const t = dress(new Motion().on(theme(), null)), drawn = new Rail({}).render(t, { done: 2, shipped: 1 }, null, false, 0, () => null, () => {}), mark = (state) => findAll(find(drawn, `count-${state}`), (n) => n.kind === "svg").map((n) => n.arg);
  assert.deepEqual([text(find(drawn, "count-done")), text(find(drawn, "count-shipped"))], ["2", "1"]);
  assert.deepEqual([mark("done"), mark("shipped")], [[stateMark(t, "done").arg], [stateMark(t, "shipped").arg]]);
});

test("pointing at the folded counts opens the whole list, and a click there goes and takes the card with it", async () => {
  const { cx, at, over, list } = await folded([agent("t1", "working"), agent("t2", "idle")]);
  assert.deepEqual([text(at("count-working")), at("count-idle"), list()], ["1", null, null], "nothing is built until it's pointed at");
  over(true);
  assert.ok(find(list(), "agent-t1") && find(list(), "agent-t2"), "Idle too, which is folded in the open sidebar");
  find(list(), "agent-t2").handlers.on_hover(true, cx);
  assert.ok(find(list(), "pin-t2"));
  find(list(), "agent-t2").handlers.on_click({}, cx);
  assert.deepEqual(host.ran.at(-1)[0], "pane.focus");
  assert.equal(list(), null);
  over(true);
  assert.equal(find(list(), "pin-t2"), null, "no pin is left on the row that was pressed");
});

test("the folded counts are lit while the pointer is on them or their list, though Herdr never says it left them", async () => {
  const { at, over, cx } = await folded([agent("t1", "working")]), lit = () => style(at("agents-counts-lit"), "opacity");
  assert.equal(lit(), 0);
  over(true); at("agents-counts-lit").handlers.on_hover(true, cx); assert.equal(lit(), 1);
  over(false); assert.equal(lit(), 0, "the card saw it go");
  over(true); assert.equal(lit(), 1, "and come back");
});

test("the folded counts always leave a way to the list: how many rest, or the picture of the one there is", async () => {
  const drawn = async (...list) => { const { at } = await folded(list, { terminals: list.map((a) => ({ address: a.address, state: "live", program: claude, labels: a.labels })) }); return ["count-idle", "agents-face"].map((id) => at(id) && text(at(id))); };
  assert.deepEqual(await drawn(agent("t1", "blocked"), agent("t2", "idle")), ["1", null], "the one that needs you is in the red number");
  assert.deepEqual(await drawn(agent("t1", "blocked")), [null, ""]);
  assert.deepEqual(await drawn(agent("t1", "working", { labels: { "tc.agent": "hq" } })), [null, ""], "HQ on its own");
  assert.deepEqual(await drawn(), [null, null]);
});

test("unfolded with the card open, the next fold starts with it closed", async () => {
  const { side, at, over, draw, list } = await folded([agent("t1", "working")]);
  over(true);
  assert.ok(list());
  host.state.sidebarWidth = 362; draw();
  host.state.sidebarWidth = 48;
  assert.equal(list(), null);
});

test("folded with an agent's card open, that card is gone, there and once unfolded again", async () => {
  const { side, draw } = await folded([agent("t1", "working")]), { cards } = side.agents;
  host.state.sidebarWidth = 362; draw();
  Object.assign(cards, { on: "agent-t1", warm: true, up: true });
  host.state.sidebarWidth = 48; draw();
  assert.deepEqual([cards.on, cards.up], [null, false]);
});

test("with no agents, the sort button dims, since there is nothing to sort", async () => {
  const dim = async (list) => style(find((await agentsPart(list)).draw(), "sheet-agent-sort"), "opacity");
  assert.deepEqual([await dim([]), await dim([agent("t1", "working")])], [0.4, undefined]);
});

test("a helper running an ordinary program is its name alone and isn't counted, until it reports", async () => {
  const helper = { address: "t2", state: "live", parent: "t1", name: "pwsh", cwd: WORKER, program: { key: "shell", name: "pwsh", shell: true, agent: false } };
  reset({ agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live" }, helper], spaces: space(["tab-t1"]) });
  const { AgentList, agentCount } = await loadMod("tc-side/agents.js");
  const list = new AgentList(context().cx, true), row = () => list.rows(theme()).find((r) => r.elementId === "helper-t1-t2");
  list.git = { [WORKER]: { branch: "main" } };
  assert.equal(text(row()), "pwsh");
  assert.equal(agentCount(host.state.agents, host.state.terminals), 1);

  host.state.terminals = [host.state.terminals[0], { ...helper, status: "working", report: { msg: "Building" } }];
  assert.equal(text(row()), "pwshWorkingBuilding");
  assert.equal(agentCount(host.state.agents, host.state.terminals), 2);
});

test("helpers step in under their parent, three steps at most, so a deep one keeps room for its words", async () => {
  const chain = [2, 3, 4, 5].map((n) => ({ address: `t${n}`, state: "live", parent: `t${n - 1}`, name: `h${n}`, status: "working", program: claude }));
  reset({ agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live" }, ...chain], spaces: space(["tab-t1"]) });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const rows = new AgentList(context().cx, false).rows(theme());
  assert.deepEqual(chain.map((k) => [style(rows.find((r) => r.elementId === `helper-t1-${k.address}`), "pl")].flat(9)[0]), [30, 52, 74, 74]);
});

// A worker its parent left behind, with no pane of its own.
const LEFT = { address: "t9", state: "live", parent: "t8", name: "edits", program: claude, cwd: WORKER, status: "done", report: "Pushed the fix", labels: {} };

test("a session whose parent has closed gets a row of its own, says what it did, and opens on a click", async () => {
  reset({ agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live" }, LEFT], spaces: space(["tab-t1"]), localStorage: { "idle.open": "true" } });
  const { AgentList, agentCount, listedAgents } = await loadMod("tc-side/agents.js");
  const list = new AgentList(context().cx, false);

  const row = list.rows(theme()).find((r) => r.elementId === "agent-t9");
  assert.match(text(row), /^edits.*Pushed the fix/);
  assert.equal(agentCount(listedAgents(), host.state.terminals), 2);
  assert.deepEqual(host.order, ["t1"], "the keys that move between agents' panes skip it");
  row.handlers.on_click();
  assert.deepEqual(host.ran.at(-1), ["terminal.peek", { terminal: "t9" }]);
  assert.deepEqual(list.counts(list.arrange()), { working: 1, idle: 1 }, "it's counted on the folded sidebar too");
});

test("a session stays under its parent while that lives, and one that ended or is a plain program gets no row", async () => {
  const { listedAgents } = await loadMod("tc-side/agents.js");
  const listed = (terminals) => { reset({ agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live" }, ...terminals] }); return listedAgents().map((a) => a.address); };

  assert.deepEqual(listed([{ ...LEFT, parent: "t1" }]), ["t1"]);
  assert.deepEqual(listed([{ address: "t8", state: "exited" }, LEFT]), ["t1", "t9"], "a parent that ended but is still listed is gone");
  assert.deepEqual(listed([{ ...LEFT, state: "exited" }]), ["t1"]);
  assert.deepEqual(listed([{ ...LEFT, program: { ...claude, agent: false } }]), ["t1"]);
  assert.deepEqual(listed([{ ...LEFT, parent: undefined }]), ["t1"], "one parked with no parent stays hidden, as Herdr has it");
  assert.deepEqual(listed([{ ...LEFT, address: "t1" }]), ["t1"], "one with a pane is listed once");
});

test("a session whose parent quit to a shell gets a row, unless an agent further up has one or Herdr is still starting", async () => {
  const { listedAgents } = await loadMod("tc-side/agents.js");
  const shell = { address: "t8", state: "live", program: { key: "shell", shell: true, agent: false } };
  const listed = (terminals, more) => { reset({ agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live" }, ...terminals], ...more }); return listedAgents().map((a) => a.address); };

  assert.deepEqual(listed([shell, LEFT]), ["t1", "t9"]);
  assert.deepEqual(listed([{ ...shell, parent: "t1" }, LEFT]), ["t1"], "it's nested under t1, through the shell");
  assert.deepEqual(listed([{ ...shell, program: claude }, LEFT]), ["t1", "t9"], "a parked parent has no row to sit under");
  assert.deepEqual(listed([LEFT, { ...LEFT, address: "t10", parent: "t9" }]), ["t1", "t9"], "its own worker sits under it");
  const away = { ...LEFT, address: "box/t9", parent: "box/t8" }, on = (here, box) => listed([LEFT, away], { machines: [{ name: null, layout: here }, { name: "box", layout: box }] });
  assert.deepEqual(on("loading", "ready"), ["t1", "box/t9"]);
  assert.deepEqual(on("ready", "loading"), ["t1", "t9"], "one machine still loading holds back only its own");
  assert.deepEqual(on("ready", "unavailable"), ["t1", "t9", "box/t9"]);
});

test("a long machine name leaves room for the agent's own", async () => {
  reset({ agents: [agent("a-very-long-machine-name/t1", "working")], terminals: [], spaces: [] });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const list = new AgentList(context().cx, false);
  list.width = 234;
  assert.equal(style(find({ children: list.rows(theme()) }, "machine-a-very-long-machine-name/t1"), "max_w"), 47);
});

test("a left-behind session's own helpers sit under it, and one that's blocked counts as needing you", async () => {
  reset({
    agents: [], spaces: [], shared: { "agents.sort": "grouped" },
    terminals: [{ ...LEFT, status: "blocked" }, { address: "t10", state: "live", parent: "t9", name: "kid", program: claude, status: "working" }],
  });
  const { AgentList, listedAgents, needsYouCount } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme());
  assert.deepEqual(rows.map((r) => r.elementId), ["agent-section-space-null", "agent-t9", "helper-t9-t10"]);
  assert.equal(text(rows[0]), "No space");
  assert.equal(needsYouCount(listedAgents(), host.state.terminals), 1);
});

test("a click on the Agents heading folds its rows, remembered, and still says who needs you", async () => {
  reset({
    props: { part: "agents" },
    agents: [agent("t1", "blocked"), agent("t5", "idle")],
    terminals: [{ address: "t1", state: "live" }, { address: "t5", state: "live" }],
    spaces: space(["tab-t1", "tab-t5"]),
    shared: { "agents.sort": "priority" },
  });
  const { default: SheetSide } = await loadMod("tc-side/main.js"), { cx, over } = context(), side = new SheetSide();
  side.init({}, cx);
  const heading = () => find(side.render(cx), "section-agents");
  const dots = () => findAll(heading(), (n) => style(n, "bg") === theme().needs_words).length;
  assert.deepEqual([text(heading()), dots()], ["Agents2", 0], "its rows say who needs you");
  assert.ok(find(side.render(cx), "agent-t1"));
  // The heading is over the list, which hears of a press on it a moment after.
  const ran = async () => { for (let i = 0; i < 4; i++) await null; };
  heading().handlers.on_click({}, cx); await ran();
  assert.ok(find(side.render(cx), "agent-t1"), "still there while it closes");
  for (let i = 0; i < 3; i++) { over(); await ran(); }
  assert.deepEqual([text(heading()), dots()], ["Agents21 needs you", 1]);
  assert.equal(find(side.render(cx), "agent-t1"), null);
  assert.equal(find(side.render(cx), "sheet-agent-sort"), null, "there is nothing in sight to sort");
  const again = new SheetSide();
  again.init({}, cx);
  assert.equal(find(again.render(cx), "agent-t1"), null);
  find(again.render(cx), "section-agents").handlers.on_click({}, cx); await ran();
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
  assert.equal(rows.length, 5);
});

test("every group folds to its name and count and says who's in it on hover, helpers included, and Working's choice is kept", async () => {
  host.reset({
    agents: [agent("t1", "working"), agent("t4", "idle")],
    terminals: [
      { address: "t1", state: "live", name: "nav" }, { address: "t4", state: "live", name: "docs" },
      { address: "t2", state: "live", parent: "t1", status: "working", name: "leftover-bugs" },
    ],
    spaces: space(["tab-t1", "tab-t4"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js"), { cx } = context(), list = new AgentList(cx, true), ids = (from) => from.rows(theme()).map((r) => r.elementId.replace(/^row-/, "")), at = (from, id) => find({ children: from.rows(theme()) }, id);
  const card = (from, id) => { at(from, `row-${id}`).handlers.on_hover(true, cx); from.cards.warm = true; return text(at(from, `${id}-inside`)); };
  assert.deepEqual(ids(list), ["agent-section-status-working", "agent-t1", "helper-t1-t2", "agent-section-status-idle"], "Working starts open and Idle folded");
  assert.equal(at(list, "agent-section-status-working-card"), null, "open, its rows say it");

  at(list, "agent-section-status-working").handlers.on_click(null, cx);
  const again = new AgentList(cx, false);
  assert.deepEqual(ids(again), ["agent-section-status-working", "agent-section-status-idle"]);
  assert.deepEqual(["working", "idle"].map((state) => { const el = at(again, `agent-section-status-${state}`); return [text(el), icons(el), card(again, `agent-section-status-${state}`)]; }),
    [["Working2", ["chevron-right.svg"], "Working2navWorkingleftover-bugsWorking"], ["Idle1", ["chevron-right.svg"], "Idle1docs"]], "the arrow, and no mark");

  at(list, "agent-section-status-working").handlers.on_click(null, cx);
  assert.ok(ids(new AgentList(cx, false)).includes("agent-t1"));
});

test("a folded group names only who it counts, and a folded space has the worst mark of anyone in it", async () => {
  const kid = (address, status) => ({ address, state: "live", parent: "t1", status, name: address, program: claude });
  const state = { agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live", name: "api" }, kid("stuck", "blocked"), kid("calm", "idle")], spaces: space(["tab-t1"]) };
  const { AgentList } = await loadMod("tc-side/agents.js"), folded = (more) => { reset({ ...state, ...more }); const { cx } = context(), list = new AgentList(cx, false); list.rows(theme())[0].handlers.on_click(null, cx);
    const [group] = list.rows(theme()), id = group.elementId.slice("row-".length);
    group.handlers.on_hover(true, cx); list.cards.warm = true;
    return { head: find(group, id), card: text(find(list.rows(theme())[0], `${id}-inside`)) };
  };
  const byState = folded();
  { const { cx } = context(), list = new AgentList(cx, false), at = () => list.rows(theme())[0]; at().handlers.on_click(null, cx); const id = at().elementId.slice("row-".length); at().handlers.on_hover(true, cx);
    assert.equal(list.cards.on, id);
    find(at(), id).handlers.on_click(null, cx);
    assert.notEqual(list.cards.on, id, "opened, it has no card, so none is left on"); }
  assert.deepEqual([text(byState.head), byState.card], ["Needs you1", "Needs you1stuckNeeds you"]);
  assert.equal(findAll(byState.head, (n) => style(n, "bg") === theme().needs_words).length, 1, "with the dot its rows have, now they're out of sight");
  const { head: byName, card } = folded({ shared: { "agents.sort": "grouped" } });
  assert.deepEqual([text(byName), card], ["api3", "api3apiWorkingstuckNeeds youcalm"]);
  const aged = Object.fromEntries(["t1", "stuck"].map((id) => [id, { s: "working", at: Date.now() - 12.5 * 60_000 }])), timed = { "agents.changed": JSON.stringify(aged) }, busy = { ...state.terminals[1], status: "working" };
  assert.equal(folded({ shared: { "agents.sort": "grouped" }, localStorage: timed, terminals: [state.terminals[0], busy] }).card, "api2apiWorking12mstuckWorking", "with how long, as its row has it, but not for a helper, even one that was an agent once");
  assert.ok(findAll(byName, (n) => [style(n, "bg"), style(n, "text_color")].includes(theme().needs_words)).length, "red, and not the spinner of the one it's under");
  assert.ok(!spins(byName));
});

test("HQ leads with no pin, and what it started has rows of its own by state, with a session's own helpers still under it", async () => {
  const worker = (address, status, more = {}) => ({ address, name: address, state: "live", status, parent: "hq", program: claude, ...more });
  const terminals = [{ address: "hq", state: "live", program: claude, labels: { "tc.agent": "hq" } }, worker("busy", "working"), worker("stuck", "blocked"), worker("reviewer", "working", { parent: "busy" }), worker("watch", undefined, { program: { name: "bash", key: "bash" } }), { address: "own", state: "live", program: claude }];
  const state = { agents: [agent("own", "working", { pinned: true }), agent("hq", "idle")], terminals, spaces: space(["tab-hq", "tab-own"]), localStorage: { "idle.open": "true" } };
  reset(state);
  const { AgentList, agentCount, listedAgents } = await loadMod("tc-side/agents.js");
  const ids = () => new AgentList(context().cx, false).rows(theme()).map((r) => r.elementId);
  assert.deepEqual(ids(), ["agent-hq", "helper-hq-watch", "agent-own", "agent-section-status-blocked", "agent-stuck", "agent-section-status-working", "agent-busy", "helper-busy-reviewer"]);
  assert.equal(agentCount(listedAgents(terminals), terminals), 5, "the plain command isn't one");

  reset({ ...state, shared: { "agents.sort": "grouped" } });
  assert.deepEqual(ids().filter((id) => /stuck|busy|reviewer/.test(id)), ["helper-hq-stuck", "helper-hq-busy", "helper-hq-reviewer"], "by space they stay under HQ, having none of their own");

  // A shell left in HQ's terminal isn't HQ.
  reset({ ...state, terminals: terminals.map((k) => (k.address === "hq" ? { ...k, program: { name: "bash", key: "bash" } } : k)) });
  assert.notEqual(ids()[0], "agent-hq");
});

test("a plain session on its own is never folded out of sight while it's idle", async () => {
  const at = (...agents) => reset({ agents, terminals: agents.map((a) => ({ address: a.address, state: "live" })), spaces: space(agents.map((a) => a.tab)) });
  const { AgentList } = await loadMod("tc-side/agents.js"), { cx } = context(), ids = (list) => list.rows(theme()).map((r) => r.elementId.replace(/^row-/, ""));
  at(agent("t1", "idle"));
  const list = new AgentList(cx, true);
  assert.deepEqual(ids(list), ["agent-section-status-idle", "agent-t1"], "under its heading, so it holds still as its turns come and go");
  list.rows(theme())[0].handlers.on_click(null, cx);
  assert.deepEqual([ids(list), localStorage.getItem("idle.open")], [["agent-section-status-idle"], undefined], "and it still closes");
  at(agent("t1", "idle"), agent("t2", "working"));
  assert.deepEqual(ids(new AgentList(cx, true)), ["agent-section-status-working", "agent-t2", "agent-section-status-idle"]);
});

test("the state headings are quiet, and only a count that's yours to act on stands out", async () => {
  reset({ agents: [agent("t1", "working"), agent("t2", "blocked")], terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live" }], spaces: space(["tab-t1", "tab-t2"]) });
  const { AgentList } = await loadMod("tc-side/agents.js"), t = theme();
  const rows = new AgentList(context().cx, false).rows(t), colors = (row) => [style(row, "text_color"), style(kids(row)[1], "text_color")];
  assert.deepEqual([colors(rows[0]), colors(rows[2])], [[t.dim, t.foreground], [t.dim, t.dim]]);
});

test("a folded group is still folded after a restart, except the two not to miss", async () => {
  const state = { agents: [agent("t1", "blocked"), agent("t2", "waiting")], terminals: ["t1", "t2"].map((address) => ({ address, state: "live" })), spaces: space(["tab-t1", "tab-t2"]) };
  reset(state);
  const { AgentList } = await loadMod("tc-side/agents.js"), { cx } = context(), list = new AgentList(cx, true), ids = (from) => from.rows(theme()).map((r) => r.elementId.replace(/^row-/, ""));
  assert.deepEqual(ids(list), ["agent-section-status-blocked", "agent-t1", "agent-section-status-waiting", "agent-t2"]);
  for (const id of ["blocked", "waiting"]) find({ children: list.rows(theme()) }, `agent-section-status-${id}`).handlers.on_click(null, cx);
  assert.deepEqual(ids(list), ["agent-section-status-blocked", "agent-section-status-waiting"]);
  assert.deepEqual(ids(new AgentList(cx, true)), ["agent-section-status-blocked", "agent-t1", "agent-section-status-waiting"]);
});

test("a step that changed while the window was hidden is simply there on the first draw back, and one that changes in view slides", async (test) => {
  const nav = { address: "nav", name: "nav", state: "live", status: "working", program: claude, cwd: "/code/nav", created_ms: 1, labels: { "tc.step": "plan,build" } }, every = [], began = Date.now();
  let now = began;
  test.mock.method(Date, "now", () => now);
  reset({ props: { part: "agents" }, terminals: [nav], agents: [agent("nav", "working")], spaces: space(["tab-nav"]), exec: () => new Promise(() => {}), readTextFile: async () => null });
  const cx = { new: (View, props) => nested(View, props, cx), focus_handle, timer: { every: (ms, fn) => ms === 250 && every.push(fn), after() {} }, notify() {}, stop_propagation() {}, sleep: () => new Promise(() => {}), spawn() {} };
  const { default: SheetSide } = await loadMod("tc-side/main.js"), side = new SheetSide();
  side.init(null, cx);
  const show = (visible) => { host.state.window = { visible, active: visible }; }, wait = (ms) => { for (const end = now + ms; now < end;) { now += 250; every.forEach((fn) => fn(cx)); } };
  const slides = () => findAll(side.render(cx), (n) => /^now-\d+-nav/.test(n.elementId ?? "")).map((n) => n.calls.find(([name]) => name === "transition")[1][1].duration > 1);
  show(true); slides(); wait(5000); slides();
  nav.labels = { "tc.step": "plan,build,review" };
  assert.deepEqual(slides(), [true]);
  show(false); wait(60_000);
  nav.labels = { "tc.step": "plan,build,review,uat" };
  show(true);
  assert.deepEqual(slides(), [false]);
});
