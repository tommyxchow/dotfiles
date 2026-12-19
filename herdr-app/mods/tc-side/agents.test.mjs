import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, kids, style, text, theme } from "../../test/fake-host.mjs";

// Runs each task a list spawns, so a test can wait for the badge script.
function context() {
  const tasks = [];
  const cx = { timer: { every() {}, after() {} }, notify() {}, stop_propagation() {}, sleep: async () => {}, spawn: (fn) => tasks.push(fn(cx)) };
  return { cx, settle: async () => { while (tasks.length) await tasks.shift(); } };
}

const claude = { name: "Claude Code", key: "claude", agent: true };
const agent = (address, status, extra = {}) => ({
  address, status, pane: `p-${address}`, tab: `tab-${address}`, space: "s1", space_name: "api",
  tab_name: "1", title: "", program: claude, seq: 1, pinned: false, focused: false, ...extra,
});
const reset = (state) => host.reset(state);
const space = (tabs) => [{ id: "s1", name: "api", tabs: tabs.map((id) => ({ id, name: "1" })) }];

const WORKER = "C:/repos/api-search";
// HQ (t1, with a pane) and its paneless worker t2 in a checkout with an approved PR.
function hqWithWorker({ badge = { branch: "search-endpoint", pr: "#12 approved ✓", added: "+12", removed: "−2" }, worker = {} } = {}) {
  return {
    agents: [agent("t1", "working")],
    terminals: [
      { address: "t1", state: "live" },
      { address: "t2", state: "live", parent: "t1", cwd: WORKER, status: "working", name: "search", program: claude, ...worker },
    ],
    spaces: space(["tab-t1"]),
    exec: async (command, args) => (command === "node" && args[1] === WORKER
      ? { code: 0, stdout: JSON.stringify(badge), stderr: "" }
      : { code: 1, stdout: "", stderr: "not in this test" }),
  };
}

test("rows are grouped by status, most urgent first, and that order drives agent navigation", async () => {
  reset({
    agents: [agent("t1", "working"), agent("t2", "blocked")],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live" }],
    spaces: space(["tab-t1", "tab-t2"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme(), false);

  assert.deepEqual(rows.map((r) => r.elementId), ["agent-section-status-blocked", "agent-t2", "agent-section-status-working", "agent-t1"]);
  assert.match(text(rows[0]), /^Needs you/);
  assert.deepEqual(host.order, ["t2", "t1"]);
});

test("a paneless worker's row shows its PR badge, branch and uncommitted lines from the badge script, each explained on hover", async () => {
  reset(hqWithWorker({ worker: { status: "idle" } }));
  const { AgentList } = await loadMod("tc-side/agents.js");
  const { cx, settle } = context();
  const list = new AgentList(cx, true);
  await settle();

  const worker = list.rows(theme(), false).find((r) => r.elementId === "helper-t1-t2");

  assert.equal(text(find(worker, "badge-t2")), "#12 approved ✓");
  assert.equal(find(worker, "badge-t2").tip, "Pull request #12: approved, CI passed");
  assert.match(text(find(worker, "status-t2")), /search-endpoint/);
  const branch = findAll(find(worker, "status-t2"), (n) => text(n) === "search-endpoint" && style(n, "truncate"))[0];
  assert.equal(style(branch, "text_ellipsis_start"), true, "branches sharing a long prefix keep the end that differs");
  assert.equal(text(find(worker, "lines-t2")), "+12−2");
  assert.equal(find(worker, "lines-t2").tip, "Not committed yet: 12 added, 2 removed lines");
});

test("a passing default-branch CI badge is left off a worker's row, but a failed one shows", async () => {
  reset(hqWithWorker({ badge: { branch: "main", pr: "CI ✓", added: "", removed: "" } }));
  const { AgentList } = await loadMod("tc-side/agents.js");
  const passing = context();
  const quiet = new AgentList(passing.cx, true);
  await passing.settle();
  reset(hqWithWorker({ badge: { branch: "main", pr: "CI ✗", added: "", removed: "" } }));
  const failing = context();
  const loud = new AgentList(failing.cx, true);
  await failing.settle();

  assert.equal(find(quiet.rows(theme(), false)[2], "badge-t2"), null);
  assert.equal(find(loud.rows(theme(), false)[2], "badge-t2").tip, "Default branch: CI failed");
});

test("a row is as tall as its words: two status lines, one, or its name alone", async () => {
  const says = (address, msg) => ({ address, state: "live", report: msg && { msg }, program: claude, ...(address === "t4" && { parent: "t1" }) });
  reset({
    agents: [agent("t1", "working"), agent("t2", "working"), agent("t3", "working")],
    terminals: [says("t1", "Running the tests, then taking a picture of the sidebar in both themes before the review starts"), says("t2", "Running the tests"), says("t3"), says("t4")],
    spaces: space(["tab-t1", "tab-t2", "tab-t3"]), shared: { "agents.sort": "grouped" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const list = new AgentList(context().cx, false);
  list.width = 268;

  const rows = list.rows(theme(), false);
  const lines = (address) => { const status = find({ children: rows }, `status-${address}`); return status ? kids(status).length : 0; };
  assert.deepEqual(["t1", "t2", "t3", "t4"].map(lines), [2, 1, 0, 0]);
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

  const rows = new AgentList(context().cx, false).rows(theme(), false);

  assert.equal(text(find(rows[1], "status-t1")), "Running the tests");
  // Priority view: no space header above, so the space goes in the status.
  assert.equal(text(find(rows[3], "status-t2")), "api");
  host.state.shared["agents.sort"] = "grouped";
  const grouped = new AgentList(context().cx, false).rows(theme(), false);
  assert.equal(text(find(grouped[2], "status-t2")), "Fable · medium");
});

test("a status too long for two lines gets the whole sentence as its tooltip, and one that fits doesn't", async () => {
  const long = "Reading every file under src/components to find where the sign-in page loads the session, then the tests that cover it, then the two callers";
  reset({
    agents: [agent("t1", "working"), agent("t2", "working")],
    terminals: [{ address: "t1", state: "live", report: { msg: long } }, { address: "t2", state: "live", report: { msg: long.slice(0, 60) } }],
    spaces: space(["tab-t1", "tab-t2"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const list = new AgentList(context().cx, false);
  list.width = 268;

  const rows = list.rows(theme(), false);

  assert.equal(find(rows[1], "status-t1").tip, long);
  assert.equal(find(rows[2], "status-t2").tip, undefined);
  assert.equal(kids(find(rows[2], "status-t2")).length, 2, "it takes both lines");
});

test("an idle helper shows its last report, so what it found is there without opening it", async () => {
  reset(hqWithWorker({ worker: { status: "idle", report: { msg: "Mockups ready; two picks to make" } } }));
  const { AgentList } = await loadMod("tc-side/agents.js");

  const worker = new AgentList(context().cx, false).rows(theme(), false).find((r) => r.elementId === "helper-t1-t2");

  assert.equal(text(find(worker, "status-t2")), "Mockups ready; two picks to make");
});

test("a helper that is a plain shell takes the name line alone", async () => {
  const shell = { key: "shell", name: "pwsh", shell: true, agent: false };
  reset(hqWithWorker({ worker: { program: shell, status: null } }));
  const { AgentList } = await loadMod("tc-side/agents.js");

  const worker = new AgentList(context().cx, false).rows(theme(), false).find((r) => r.elementId === "helper-t1-t2");

  assert.equal(find(worker, "status-t2"), null);
});

test("a helper's icon sits under its parent's name, and a helper's helper one step further", async () => {
  reset({
    agents: [agent("t1", "working", { program: { ...claude, icon: "icons/claude.svg" } })],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live", parent: "t1", status: "working" }, { address: "t3", state: "live", parent: "t2", status: "working" }],
    spaces: space(["tab-t1"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const [, parent, child, grandchild] = new AgentList(context().cx, false).rows(theme(), false);
  const step = style(kids(parent)[1], "pl");

  assert.equal(style(child, "pl"), style(parent, "px") + step);
  assert.equal(style(grandchild, "pl"), style(child, "pl") + step);
});

test("the context shows as a fill bar and percent in a fixed-width slot, with the token counts on hover", async () => {
  reset({
    agents: [agent("t1", "idle"), agent("t2", "idle")],
    terminals: [{ address: "t1", state: "live", labels: { ctx: "9% 90K/1M" } }, { address: "t2", state: "live", labels: { ctxhigh: "100% 400K/400K" } }],
    spaces: space(["tab-t1", "tab-t2"]),
    localStorage: { "idle.open": "true" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme(), false);
  const low = find(rows[1], "ctx-t1");
  const full = find(rows[2], "ctx-t2");

  assert.equal(low.tip, "Context 9% full, 90K of 1M tokens");
  assert.equal(style(low, "text_color"), theme().dim);
  assert.equal(style(full, "text_color"), theme().ansi11, "past the soft ceiling reads in the amber that light mode can show as text");
  const pctSlot = (meter) => findAll(meter, (n) => /%$/.test(text(n)) && style(n, "w") !== undefined)[0];
  assert.equal(style(pctSlot(low), "w"), style(pctSlot(full), "w"));
});

test("on hover the pin takes the context's place in a slot as wide, and the mark says how long", async () => {
  reset({
    agents: [agent("t1", "working")],
    terminals: [{ address: "t1", state: "live", labels: { ctx: "9% 90K/1M" } }],
    spaces: space(["tab-t1"]),
    localStorage: { "agents.changed": JSON.stringify({ t1: { s: "working", at: Date.now() - 3 * 60000 } }) },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const list = new AgentList(context().cx, false);

  const resting = list.rows(theme(), false)[1];
  list.hovered = "t1";
  const hovered = list.rows(theme(), false)[1];

  assert.ok(find(resting, "ctx-t1"));
  assert.equal(find(hovered, "ctx-t1"), null);
  assert.ok(find(hovered, "pin-t1"));
  const wide = style(find(resting, "context-slot-t1"), "min_w");
  assert.ok(Number([wide].flat(9)[0]) > 0, "the slot holds its width");
  assert.deepEqual(style(find(hovered, "context-slot-t1"), "min_w"), wide);
  assert.equal(find(resting, "mark-t1").tip, "Working for 3 min");
});

test("a pinned agent leads the list with no heading over it", async () => {
  reset({
    agents: [agent("t1", "working"), agent("t2", "idle", { pinned: true })],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live" }],
    spaces: space(["tab-t1", "tab-t2"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  assert.deepEqual(new AgentList(context().cx, false).rows(theme(), false).map((r) => r.elementId), ["agent-t2", "agent-section-status-working", "agent-t1"]);
});

test("an idle agent draws no mark, in a slot as wide as a done agent's dot", async () => {
  reset({
    agents: [agent("t1", "idle"), agent("t2", "done")],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live" }],
    spaces: space(["tab-t1", "tab-t2"]),
    shared: { "agents.sort": "grouped" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme(), false);
  const slot = (row) => findAll(row, (n) => style(n, "w") === 14)[0];

  assert.equal(findAll(slot(rows[1]), (n) => style(n, "size") === 7).length, 0);
  assert.equal(findAll(slot(rows[2]), (n) => style(n, "size") === 7).length, 1);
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

  const rows = new AgentList(context().cx, false).rows(theme(), false);
  const needsYou = rows.find((r) => r.elementId === "agent-t1");
  const working = rows.find((r) => r.elementId === "agent-t3");
  const markOf = (row) => kids(kids(row)[0]).at(-1);

  assert.equal(text(markOf(needsYou)), "!");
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

test("a session whose turn has ended but holds a background command draws a still mark under Waiting, not the spinner", async () => {
  reset({
    agents: [agent("t1", "working")],
    terminals: [{ address: "t1", state: "live", status: "working", ...HQ_WAITING }],
    spaces: space(["tab-t1"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme(), false);
  const row = rows.find((r) => r.elementId === "agent-t1");

  assert.equal(spins(row), false, "nothing on the row moves");
  assert.equal(kids(markOf(row))[0].arg, "mods/workspace-chrome/clock.svg", "its mark is a still clock");
  assert.match(text(rows[0]), /^Waiting/);
  assert.match(text(find(row, "status-t1")), /ci-handoff build and waiting-state findings still running/);
  assert.match(find(row, "mark-t1").tip, /^Waiting in the background for/);
});

test("a session that says only how many shells are still running reads as waiting on its command's description", async () => {
  reset({
    agents: [agent("t1", "working")],
    terminals: [{
      address: "t1", state: "live", status: "working",
      report: { app: "claude-code", msg: "1 shell still running", state: "working" },
      records: { buk318wsy: { app: "claude-code", state: "working", title: "Sleep for 900 seconds in the background" } },
    }],
    spaces: space(["tab-t1"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const row = new AgentList(context().cx, false).rows(theme(), false).find((r) => r.elementId === "agent-t1");

  assert.equal(spins(row), false);
  assert.match(text(find(row, "status-t1")), /Sleep for 900 seconds in the background/);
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

  const row = new AgentList(context().cx, false).rows(theme(), false).find((r) => r.elementId === "agent-t1");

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

  const row = new AgentList(context().cx, false).rows(theme(), false).find((r) => r.elementId === "agent-t1");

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

  const rows = new AgentList(context().cx, false).rows(theme(), false);
  const helper = rows.find((r) => r.elementId === "helper-t1-t2");

  assert.equal(spins(helper), false);
  assert.match(text(helper), /Pushed 1a2b3c4; CI running/);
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

  const rows = new AgentList(context().cx, false).rows(theme(), false);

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

  const rows = new AgentList(context().cx, false).rows(theme(), false);

  assert.equal(rows.some((r) => r.elementId === "agent-section-status-working"), false, "no Working section, folded or open");
  assert.equal(rows.some(spins), false);
});

test("a worker that leaves its CI wait and settles gets its badge looked at again", async () => {
  const asked = [];
  const waiting = {
    address: "t2", state: "live", parent: "t1", cwd: WORKER, status: "working", name: "search", program: claude,
    report: { app: "claude-code", msg: "Pushed 1a2b3c4; CI running", state: "done" },
    records: { bk2m9x7qa: { app: "claude-code", state: "working", title: "Watch the CI run for 1a2b3c4" } },
  };
  reset({
    agents: [agent("t1", "idle")],
    terminals: [{ address: "t1", state: "live" }, waiting],
    spaces: space(["tab-t1"]),
    exec: async (_command, args) => { asked.push(args[1]); return { code: 0, stdout: JSON.stringify({ branch: "search-endpoint", pr: "#12 CI running" }), stderr: "" }; },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const { cx, settle } = context();
  const list = new AgentList(cx, true);
  await settle();
  list.rows(theme(), false, cx);
  await settle();
  const before = asked.length;

  host.state.terminals[1] = { ...waiting, status: "done", report: { app: "claude-code", msg: "CI green on 1a2b3c4", state: "done" }, records: {} };
  list.rows(theme(), false, cx);
  await settle();

  assert.equal(asked.length, before + 1, "the settled worker's folder is looked at once more");
});

test("a row leads with the agent's own name, then its own title, before the program", async () => {
  reset({
    agents: [agent("t1", "idle", { title: "✳ Fix the nav flicker" }), agent("t2", "idle"), agent("t3", "idle", { title: "C:\\Users\\me" })],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live", name: "reviewer" }, { address: "t3", state: "live" }],
    spaces: [{ id: "s1", name: "api", tabs: [{ id: "tab-t1", name: "1" }, { id: "tab-t2", name: "2" }, { id: "tab-t3", name: "3" }] }],
    shared: { "agents.sort": "grouped" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme(), false);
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

  const ids = new AgentList(context().cx, false).rows(theme(), false).map((r) => r.elementId);

  assert.deepEqual(ids, ["agent-section-status-blocked", "agent-t1", "helper-t1-t3", "helper-t1-t2", "agent-section-status-working", "agent-t4"]);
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

  const rows = new AgentList(context().cx, false).rows(theme(), false);

  assert.equal(text(rows[0]), "Needs you2");
  assert.equal(rows.length, 5);
});

test("a folded parent's helpers still count in their state's section, so an idle parent of working helpers doesn't read Working 0", async () => {
  reset({
    agents: [agent("t1", "idle")],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live", parent: "t1", status: "working" }, { address: "t3", state: "live", parent: "t1", status: "working" }],
    spaces: space(["tab-t1"]),
    localStorage: { "helpers.folded": JSON.stringify({ t1: true }) },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme(), false);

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
  const quiet = new AgentList(context().cx, false).rows(theme(), false).map((r) => r.elementId);
  reset(state("blocked"));
  const stuck = new AgentList(context().cx, false).rows(theme(), false).map((r) => r.elementId);

  assert.deepEqual(quiet, ["agent-section-status-working", "agent-t1"]);
  assert.ok(stuck.includes("helper-t1-t2"));
});

test("a new copy of the list draws a worker's badge from what the badge script said last time, then asks again at once", async () => {
  const asked = [];
  reset({
    ...hqWithWorker(),
    exec: async (command, args) => { asked.push(args[1]); return { code: 1, stdout: "", stderr: "offline" }; },
    localStorage: { "agents.git": JSON.stringify({ [WORKER]: { branch: "search-endpoint", pr: "#12 approved ✓", added: "", removed: "" } }) },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const { cx } = context();

  const list = new AgentList(cx, true);
  const worker = list.rows(theme(), false).find((r) => r.elementId === "helper-t1-t2");

  assert.equal(text(find(worker, "badge-t2")), "#12 approved ✓");
  assert.deepEqual(asked, [WORKER]);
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

  list.rows(theme(), false)[0].handlers.on_click(null, cx);
  const rows = list.rows(theme(), false);

  assert.equal(rows.length, 1);
  assert.match(text(rows[0]), /^api2/);
});

test("in the priority view Working starts open, and folds into its header and one line naming its agents", async () => {
  host.reset({
    agents: [agent("t1", "working"), agent("t2", "working"), agent("t3", "blocked")],
    terminals: [{ address: "t1", state: "live", name: "nav-flicker" }, { address: "t2", state: "live", name: "search" }, { address: "t3", state: "live" }],
    spaces: space(["tab-t1", "tab-t2", "tab-t3"]),
  });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const { cx } = context();
  const list = new AgentList(cx, true);
  const open = list.rows(theme(), false);
  assert.equal(open.length, 5);

  open[2].handlers.on_click(null, cx);
  const rows = list.rows(theme(), false);

  assert.deepEqual(rows.map((r) => r.elementId), ["agent-section-status-blocked", "agent-t3", "agent-section-status-working", "agent-section-working-names"]);
  assert.match(text(rows[3]), /^(nav-flicker, search|search, nav-flicker)$/);
  // The names start where a row's name does: its padding, icon, and gap.
  assert.equal(style(rows[3], "pl"), 30);
});

test("the folded Working line's tooltip names every working agent, helpers included", async () => {
  host.reset({
    agents: [agent("t1", "working")],
    terminals: [
      { address: "t1", state: "live", name: "hq" },
      { address: "t2", state: "live", parent: "t1", status: "working", name: "leftover-bugs" },
      { address: "t3", state: "live", parent: "t1", status: "working", name: "review-7188" },
    ],
    spaces: space(["tab-t1"]),
    localStorage: { "working.open": "false" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const line = new AgentList(context().cx, false).rows(theme(), false)[1];

  assert.equal(text(line), "hq");
  assert.equal(line.tip, "Show the working agents: hq, leftover-bugs, review-7188");
});

test("a click on the folded Working line opens it, and the choice is kept for the next copy of the list", async () => {
  host.reset({
    agents: [agent("t1", "working")],
    terminals: [{ address: "t1", state: "live", name: "nav-flicker" }],
    spaces: space(["tab-t1"]),
    localStorage: { "working.open": "false" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const { cx } = context();
  const list = new AgentList(cx, true);

  list.rows(theme(), false)[1].handlers.on_click(null, cx);

  assert.deepEqual(list.rows(theme(), false).map((r) => r.elementId), ["agent-section-status-working", "agent-t1"]);
  assert.equal(localStorage.getItem("working.open"), "true");
  assert.deepEqual(new AgentList(cx, false).rows(theme(), false).map((r) => r.elementId), ["agent-section-status-working", "agent-t1"]);
});

test("grouped by space, a space with working agents doesn't fold into a names line", async () => {
  host.reset({
    agents: [agent("t1", "working")],
    terminals: [{ address: "t1", state: "live", name: "nav-flicker" }],
    spaces: space(["tab-t1"]),
    shared: { "agents.sort": "grouped" },
  });
  const { AgentList } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme(), false);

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

  const rows = new AgentList(context().cx, false).rows(theme(), false);

  assert.match(text(rows.find((r) => r.elementId === "agent-t1")), /^Fix the nav flicker/);
  assert.match(text(rows.find((r) => r.elementId === "agent-t2")), /^OC \| Not OpenCode/);
});

test("an OpenCode title that is only its prefix, or a path after it, doesn't name the row", async () => {
  const opencode = { name: "OpenCode", key: "opencode", agent: true };
  const titleOf = async (title) => {
    reset({ agents: [agent("t1", "working", { program: opencode, title })], terminals: [{ address: "t1", state: "live" }], spaces: space(["tab-t1"]) });
    const { AgentList } = await loadMod("tc-side/agents.js");
    return text(new AgentList(context().cx, false).rows(theme(), false).find((r) => r.elementId === "agent-t1"));
  };

  const bare = await titleOf("OC | ");
  const path = await titleOf("OC | ~/Developer/dotfiles");

  assert.match(bare, /^OpenCode/);
  assert.match(path, /^OpenCode/);
});

test("the Agents heading's sort button draws its glyph at the rows' chevron size, on their column", async () => {
  reset({ props: { part: "agents" }, agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live" }], spaces: space(["tab-t1"]) });
  const { default: SheetSide } = await loadMod("tc-side/main.js");
  const side = new SheetSide();
  const cx = { timer: { every() {} }, spawn() {}, notify() {} };
  side.init({ part: "agents" }, cx);

  const sort = find(side.render(cx), "sheet-agent-sort");
  const glyph = kids(sort)[0];

  assert.equal(glyph.arg, "mods/tc-side/arrow-down-wide-narrow.svg", "Priority reads as a sort, not a clock");
  assert.equal(style(glyph, "size"), 14, "the section headers' chevrons are 14px");
  // The heading's content ends 16px in; 7px more puts the 28px box's middle 23px in, where
  // the rows' marks and the headers' chevrons are centered.
  assert.equal(style(sort, "mr"), -7);
});

test("with no agents, the sort button dims, since there is nothing to sort", async () => {
  const render = async (list) => {
    reset({ props: { part: "agents" }, agents: list, terminals: list.map((a) => ({ address: a.address, state: "live" })), spaces: space(list.map((a) => a.tab)) });
    const { default: SheetSide } = await loadMod("tc-side/main.js");
    const side = new SheetSide();
    const cx = { timer: { every() {} }, spawn() {}, notify() {} };
    side.init({ part: "agents" }, cx);
    return find(side.render(cx), "sheet-agent-sort");
  };

  const none = await render([]);
  const one = await render([agent("t1", "working")]);

  assert.equal(style(none, "opacity"), 0.4);
  assert.equal(style(one, "opacity"), undefined);
  assert.ok(none.handlers.on_click, "a dimmed button still opens the menu");
});

// Presses the sort button with the pointer having crossed the Agents part, as GPUI reports
// both boxes in window px, and returns the popup Herdr was asked to open.
function openSortMenu({ part, button, zoom = 1 }) {
  reset({ props: { part: "agents" }, settings: { zoom }, agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live" }], spaces: space(["tab-t1"]) });
  return loadMod("tc-side/main.js").then(({ default: SheetSide }) => {
    const side = new SheetSide();
    const cx = { timer: { every() {} }, spawn() {}, notify() {}, stop_propagation() {} };
    side.init({ part: "agents" }, cx);
    const tree = side.render(cx);
    if (part) find(tree, "sheet-agents-part").handlers.on_mouse_move({ bounds: part });
    const sort = find(tree, "sheet-agent-sort");
    sort.handlers.on_mouse_down({ bounds: button }, cx);
    sort.handlers.on_click({}, cx);
    return host.ran.findLast(([command]) => command === "openOverlay")[1];
  });
}

test("the sort menu opens 4px under its button with their right edges lined up, inside the sidebar", async () => {
  // The 268px sidebar as the test window measured it: the button's box is x 232 to 258.
  const menu = await openSortMenu({ part: { x: 0, y: 726, width: 268, height: 680 }, button: { x: 232, y: 735, width: 26, height: 26 } });

  assert.equal(menu.mod, "tc-side");
  assert.deepEqual(menu.props, { menu: "sort" });
  assert.deepEqual(menu.at, { x: 58, y: 765 }, "a 200px menu ending at 258, the button's right edge");
});

test("in a sidebar too narrow for it, the sort menu opens beside the sidebar, level with the button", async () => {
  const menu = await openSortMenu({ part: { x: 0, y: 726, width: 160, height: 680 }, button: { x: 124, y: 735, width: 26, height: 26 } });

  assert.deepEqual(menu.at, { x: 164, y: 735 }, "4px past the sidebar's edge, not over its rows");
});

test("zoomed in, the sort menu still ends at the button's right edge, since Herdr scales its width", async () => {
  // At 125% the 268px sidebar is 335 window px and the button 32.5px, ending at 322.5.
  const menu = await openSortMenu({ zoom: 1.25, part: { x: 0, y: 900, width: 335, height: 800 }, button: { x: 290, y: 910, width: 32.5, height: 32.5 } });

  assert.deepEqual(menu.at, { x: 72.5, y: 947.5 }, "250 window px wide, 5px under the button");
});

test("a sort menu opened before Herdr reports the button's box opens where Herdr puts it, at the pointer", async () => {
  const menu = await openSortMenu({ part: undefined, button: undefined });

  assert.equal("at" in menu, false);
});

const onRail = async (status, extra = {}) => {
  const pic = { ...claude, icon: "icons/claude.svg" };
  reset({
    agents: [agent("t1", "idle", { program: pic })],
    terminals: [{ address: "t1", state: "live", name: "hq" }, { address: "t2", state: "live", parent: "t1", status, name: "search", program: pic, report: { msg: "Running the tests" } },
      { address: "t3", state: "live", parent: "t1", program: { key: "shell", name: "pwsh", icon: "icons/shell.svg", shell: true, agent: false } }],
    spaces: space(["tab-t1"]), ...extra,
  });
  const { AgentList } = await loadMod("tc-side/agents.js");
  return (id) => find({ children: new AgentList(context().cx, false).rows(theme(), true) }, id);
};

test("on the folded sidebar a helper has its own mark, says what it's doing on hover, and opens on a click; a plain shell isn't drawn", async () => {
  const cell = await onRail("working");

  assert.ok(spins(cell("helper-t1-t2")));
  assert.equal(cell("helper-t1-t2").tip, "search: Running the tests");
  cell("helper-t1-t2").handlers.on_click();
  assert.deepEqual(host.ran.at(-1), ["terminal.peek", { terminal: "t2" }]);
  assert.equal(cell("helper-t1-t3"), null);
});

test("on the folded sidebar a parent with its helpers folded away shows their most urgent mark", async () => {
  const cell = await onRail("working", { localStorage: { "helpers.folded": JSON.stringify({ t1: true }) } });

  assert.equal(cell("helper-t1-t2"), null);
  assert.ok(spins(cell("agent-t1")));
});

test("a helper running an ordinary program is its name alone and isn't counted, until it reports", async () => {
  const helper = { address: "t2", state: "live", parent: "t1", name: "pwsh", cwd: WORKER, program: { key: "shell", name: "pwsh", shell: true, agent: false } };
  reset({ agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live" }, helper], spaces: space(["tab-t1"]), localStorage: { "agents.git": JSON.stringify({ [WORKER]: { branch: "main" } }) } });
  const { AgentList, agentCount } = await loadMod("tc-side/agents.js");
  const list = new AgentList(context().cx, true), row = () => list.rows(theme(), false).find((r) => r.elementId === "helper-t1-t2");
  assert.equal(text(row()), "pwsh");
  assert.equal(find(row(), "context-slot-t2"), null, "its name has the whole line");
  assert.equal(agentCount(host.state.agents, host.state.terminals), 1);

  host.state.terminals = [host.state.terminals[0], { ...helper, status: "working", report: { msg: "Building" } }];
  assert.equal(text(row()), "pwshBuilding");
  assert.equal(agentCount(host.state.agents, host.state.terminals), 2);
});

test("helpers step in under their parent, three steps at most, so a deep one keeps room for its words", async () => {
  const chain = [2, 3, 4, 5].map((n) => ({ address: `t${n}`, state: "live", parent: `t${n - 1}`, name: `h${n}`, status: "working", program: claude }));
  reset({ agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live" }, ...chain], spaces: space(["tab-t1"]) });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const rows = new AgentList(context().cx, false).rows(theme(), false);
  assert.deepEqual(chain.map((k) => [style(rows.find((r) => r.elementId === `helper-t1-${k.address}`), "pl")].flat(9)[0]), [30, 52, 74, 74]);
});

test("a narrowing sidebar drops the context's bar, then its percent unless it's past the soft ceiling, so the name keeps the room", async () => {
  const { AgentList } = await loadMod("tc-side/agents.js");
  const bits = (width, labels) => {
    reset({ agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live", labels }], spaces: space(["tab-t1"]) });
    const list = new AgentList(context().cx, false);
    list.width = width;
    const meter = find({ children: list.rows(theme(), false) }, "ctx-t1");
    return meter ? kids(meter).length : 0;
  };
  const low = { ctx: "9% 90K/1M" }, high = { ctxhigh: "85% 340K/400K" };
  assert.deepEqual([240, 239, 200, 199].map((width) => bits(width, low)), [2, 1, 1, 0]);
  assert.deepEqual([240, 239, 200, 199].map((width) => bits(width, high)), [2, 1, 1, 1]);
});

// A worker its parent left behind, with no pane of its own.
const LEFT = { address: "t9", state: "live", parent: "t8", name: "edits", program: claude, cwd: WORKER, status: "done", report: "Pushed the fix", labels: {} };

test("a session whose parent has closed gets a row of its own, says what it did, and opens on a click", async () => {
  reset({ agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live" }, LEFT], spaces: space(["tab-t1"]), localStorage: { "idle.open": "true" } });
  const { AgentList, agentCount, listedAgents } = await loadMod("tc-side/agents.js");
  const list = new AgentList(context().cx, false);

  const row = list.rows(theme(), false).find((r) => r.elementId === "agent-t9");
  assert.match(text(row), /^edits.*Pushed the fix/);
  assert.equal(agentCount(listedAgents(), host.state.terminals), 2);
  assert.deepEqual(host.order, ["t1"], "the keys that move between agents' panes skip it");
  row.handlers.on_click();
  assert.deepEqual(host.ran.at(-1), ["terminal.peek", { terminal: "t9" }]);
  assert.ok(list.rows(theme(), true).some((r) => find(r, "agent-t9")), "it's on the folded sidebar too");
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

test("the pin takes the context's place on hover without moving the name, at every width", async () => {
  const { AgentList } = await loadMod("tc-side/agents.js");
  const slot = (width, labels) => {
    reset({ agents: [agent("t1", "working")], terminals: [{ address: "t1", state: "live", labels }], spaces: space(["tab-t1"]) });
    const list = new AgentList(context().cx, false);
    list.width = width;
    return style(find({ children: list.rows(theme(), false) }, "context-slot-t1"), "min_w");
  };
  assert.deepEqual([240, 239, 199].map((width) => slot(width, { ctx: "9% 90K/1M" })), [59, 28, 18], "18 is the pin's own width");
  assert.equal(slot(199, { ctxhigh: "100% 1M/1M" }), 37, "three digits are wider than the pin");
  assert.equal(slot(239, { ctx: "100% 200K/200K" }), 37, "a smaller window fills up without a soft ceiling");
});

test("a long machine name leaves room for the agent's own", async () => {
  reset({ agents: [agent("a-very-long-machine-name/t1", "working")], terminals: [], spaces: [] });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const list = new AgentList(context().cx, false);
  list.width = 234;
  assert.equal(style(find({ children: list.rows(theme(), false) }, "machine-a-very-long-machine-name/t1"), "max_w"), 47);
});

test("a left-behind session's own helpers sit under it, and one that's blocked counts as needing you", async () => {
  reset({
    agents: [], spaces: [], shared: { "agents.sort": "grouped" },
    terminals: [{ ...LEFT, status: "blocked" }, { address: "t10", state: "live", parent: "t9", name: "kid", program: claude, status: "working" }],
  });
  const { AgentList, listedAgents, needsYouCount } = await loadMod("tc-side/agents.js");

  const rows = new AgentList(context().cx, false).rows(theme(), false);
  assert.deepEqual(rows.map((r) => r.elementId), ["agent-section-space-null", "agent-t9", "helper-t9-t10"]);
  assert.equal(text(rows[0]), "No space");
  assert.equal(needsYouCount(listedAgents(), host.state.terminals), 1);
});
