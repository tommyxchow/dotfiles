import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, focus_handle, host, loadMod, nested, style, text, theme } from "../../test/fake-host.mjs";

const claude = { key: "claude", name: "Claude Code", agent: true };
async function open(state) {
  host.reset({ readTextFile: async () => null, ...state });
  const { Inbox } = await loadMod("tc-side/inbox.js"),
    ticks = [],
    cx = {
      new: (View, props) => nested(View, props, cx),
      focus_handle,
      timer: { every: (ms, fn) => ticks.push(Object.assign(fn, { ms })), after() {} },
      redraws: 0,
      notify: () => cx.redraws++,
      stop_propagation() {},
      sleep: () => new Promise(() => {}),
      spawn: (fn) => fn(cx),
    },
    inbox = new Inbox(cx, true);
  await inbox.load(cx);
  return { inbox, cx, ticks };
}

test("one tool notice above the questions clears without a board edit", async () => {
  const message = "Atlas needs you to sign in. Search is offline. Type /mcp and pick Atlas.";
  let alerts = [message];
  const { inbox, cx } = await open({
    readTextFile: async (path) =>
      path.endsWith("/tool-health.json") ? JSON.stringify({ alerts, checkedAt: Date.now() }) : null,
  });
  const lines = () => text(find(inbox.render(theme(), false, 400, cx), "inbox-list"));
  assert.deepEqual(inbox.answers().missed, [message]);
  assert.match(lines(), /Atlas needs/);
  alerts = [];
  await inbox.load(cx);
  assert.deepEqual(inbox.answers().missed, []);
  assert.doesNotMatch(lines(), /Atlas needs/);
});

test("the window's title says how many things need you, by the Inbox's own number, and is set only as that changes", async () => {
  const nav = "- 10. nav-menu: menu look (a, pick: three sections / b: one list).",
    rule = "- 9. hq: save the rule (pick a: yes).",
    boards = ["", nav, `${nav}\n${rule}`, ""];
  let at = 0;
  host.titles = [];
  const { inbox, cx, ticks } = await open({
      terminals: [{ address: "t1", state: "live", program: claude, labels: { "tc.agent": "hq" } }],
      readTextFile: async (path) => (path.endsWith("/board.md") ? `## Needs you\n${boards[at]}\n` : null),
    }),
    tick = () => ticks.filter(({ ms }) => ms === 5000).forEach((one) => one(cx));
  tick();
  assert.deepEqual(host.titles, [null], "whatever the copy before a reload had it say");
  for (at = 1; at < boards.length; at++) {
    await inbox.load({ ...cx, sleep: async () => {} }); // A board that lacks a question is read twice.
    tick();
    tick();
  }
  assert.deepEqual(host.titles, [null, "1 needs you", "2 need you", null]);
});

test("without a new HQ file confirmed tool warnings last a day", async () => {
  let checkedAt = Date.now();
  const { inbox, cx, ticks } = await open({
    readTextFile: async (path) =>
      path.endsWith("/tool-health.json") ? JSON.stringify({ checkedAt, alerts: ["Atlas is disconnected."] }) : null,
  });
  await new Promise(setImmediate);
  assert.equal(inbox.answers().missed.length, 1);
  checkedAt -= 23 * 3600000;
  await inbox.load(cx);
  assert.equal(inbox.answers().missed.length, 1);
  checkedAt -= 3600000;
  for (const tick of ticks) if (tick.ms === 30000) await tick(cx);
  await new Promise(setImmediate);
  assert.deepEqual(inbox.answers().missed, []);
});

test("an empty Inbox holds a question row until the board answers", async () => {
  const { inbox, cx } = await open();
  inbox.board = undefined;
  const timers = [];
  cx.timer.after = (ms, fn) => timers.push({ ms, fn });
  const draw = () => inbox.render(theme(), false, 400, cx);
  const placeholder = find(draw(), "inbox-loading"),
    held = style(placeholder, "h");
  const { SECTION_END } = await loadMod("tc-side/parts.js");
  assert.equal(style(placeholder, "mb"), SECTION_END, "the divider keeps the same gap as under a real row");
  assert.ok(held > 0);
  const aboveSpaces = inbox.need();
  assert.equal(inbox.tall(), held);
  assert.equal(find(draw(), "inbox-loading-bars"), null);
  timers.find(({ ms }) => ms === 400).fn(cx);
  assert.ok(find(draw(), "inbox-loading-bars"));
  inbox.board = null;
  assert.ok(find(draw(), "inbox-loading-bars"), "keep the row through the fade");
  assert.equal(inbox.need(), aboveSpaces);
  for (let i = 0; i < 3; i++) for (const { fn } of timers.splice(0)) fn(cx);
  assert.equal(find(draw(), "inbox-loading"), null);
  assert.equal(inbox.need(), aboveSpaces - held);
});

test("the Inbox keeps one retry across failed reads and cancels it on recovery", async () => {
  const { inbox, cx } = await open(),
    pending = new Set();
  cx.timer.after = (ms, retry) => {
    if (ms === 5000) pending.add(retry);
    return { cancel: () => pending.delete(retry) };
  };
  for (const file of ["board.md", "autopilot"]) {
    host.state.readTextFile = async (path) => {
      if (path.endsWith(`/${file}`)) throw new Error("busy");
      return null;
    };
    await inbox.load(cx);
    await inbox.load(cx);
    assert.equal(pending.size, 1, file);
    host.state.readTextFile = async () => null;
    await inbox.load(cx);
    assert.equal(pending.size, 0, file);
  }
});

test("the visible Inbox catches a missing board event and an unchanged board stays quiet", async () => {
  let board = null;
  const { inbox, cx, ticks } = await open({
    readTextFile: async (path) => (path.endsWith("/board.md") ? board : null),
  });
  await new Promise(setImmediate);
  const check = async () => {
    for (const tick of ticks) if (tick.ms === 30000) await tick(cx);
    await new Promise(setImmediate);
  };
  const draws = cx.redraws;
  await check();
  assert.equal(cx.redraws, draws);
  board = "# Board\n";
  host.state.window.visible = false;
  await check();
  assert.equal(inbox.board.found, false);
  host.state.window.visible = true;
  await check();
  assert.equal(inbox.board.found, true);
});

test("a report waiting before its first turn wakes the folded Inbox without exposing the launch prompt", async (t) => {
  const at = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: at });
  const writer = {
      address: "t9",
      state: "live",
      name: "report-7",
      program: { ...claude, agent: false },
      status: null,
      turn: 0,
      created_ms: at,
    },
    reports = { pull: { at, to: "t9" } },
    { inbox, cx, ticks } = await open({ terminals: [writer], agents: [], shared: { "tc.changes.reports": reports } }),
    count = () => find(inbox.render(theme(), true, 48, cx), "answer-count");
  t.mock.timers.tick(20_000);
  assert.equal(count(), null);
  t.mock.timers.tick(1);
  const before = cx.redraws;
  for (const tick of ticks) tick(cx);
  assert.ok(cx.redraws > before);
  assert.equal(style(count(), "accessibility_label"), "Inbox: Report 7 needs you");
  for (const over of [{ at: at - 60_000 }, { at: at + 1 }, { why: "failed" }, { to: "t8" }]) {
    reports.pull = { at, to: "t9", ...over };
    assert.equal(inbox.answers().open, 0);
  }
  reports.pull = { at, to: "t9" };
  Object.assign(writer, { status: "working", turn: 1 });
  assert.equal(count(), null);
});

test("expanding with one blocked agent keeps its name in the heading without reserving a second row", async () => {
  const one = { address: "t1", state: "live", program: claude, status: "blocked" };
  const { inbox, cx } = await open({
    terminals: [{ ...one, name: "report", turn: 1, created_ms: 1 }],
    agents: [{ ...one, tab: "tab", space: "s1", focused: false, title: "Report" }],
  });
  inbox.render(theme(), true, 48, cx);
  assert.equal(inbox.answers().only.address, one.address);
  const held = inbox.openingHeight();
  inbox.render(theme(), false, 480, cx);
  assert.equal(inbox.laid.length, 0);
  assert.equal(held, inbox.need());
});

test("the Inbox says how many of those it counts are under its end, and none once they're in sight", async () => {
  const all = [1, 2, 3, 4, 5].map((n) => `t${n}`),
    one = { state: "live", program: claude, status: "blocked" },
    { inbox, cx } = await open({
      terminals: all.map((address, i) => ({ ...one, address, name: `report-${address}`, turn: 1, created_ms: i })),
      agents: all.map((address) => ({ ...one, address, tab: address, space: "s1", focused: false, title: "x" })),
    }),
    t = theme();
  inbox.render(t, false, 400, cx);
  const { laid } = inbox;
  assert.equal(laid.length, 5);
  Object.assign(inbox.scroll, { viewport: 180, content: 300 });
  for (const { id } of laid) inbox.sizes.set(id, 60);
  const list = inbox.render(t, false, 400, cx);
  assert.equal(text(find(list, "inbox-list-goes-on")), "2 more", "the list's own row can draw it");
  const later = [];
  find(list, "inbox-list-goes-on-press").handlers.on_mouse_down(
    {},
    { stop_propagation() {}, notify() {}, timer: { after: (_ms, run) => later.push(run) } },
  );
  assert.deepEqual(inbox.scroll.scrolledTo, [4]);
  for (const run of later) run(cx);
  assert.deepEqual(inbox.scroll.scrolledTo, [4, 4], "one taller than the list ends at its start");
  for (const { id } of laid) inbox.sizes.set(id, 60);
  const seen = (y, height) => {
    inbox.scroll = { offset: () => ({ y }), viewport_size: () => ({ height }), content_size: () => ({ height: 300 }) };
    const line = inbox.moreLine(t);
    return line && text(line);
  };
  assert.equal(seen(0, 150), "3 more", "the third's name is in the fade");
  assert.equal(seen(0, 180), "2 more");
  assert.equal(seen(120, 180), null, "the last one's name is clear of the end");
  seen(0, 180);
  assert.equal(inbox.hidden().to, 4, "a press goes on to the last one, with the first hidden one still in sight");
  seen(0, 150);
  assert.equal(inbox.hidden().to, 3, "and no further than that");
  for (const [room, ...tall] of [
    [150, 52, 52, 100, 52, 100, 52],
    [100, 52, 52, 52, 52, 52, 52],
    [320, ...Array(9).fill(52), 300, 52],
    [180, 60, 60, 60, 60, 60],
  ]) {
    inbox.laid = tall.map((_, i) => ({ id: `row ${i}`, margin: 0 }));
    inbox.counted = new Set(inbox.laid.map(({ id }) => id));
    tall.forEach((high, i) => inbox.sizes.set(`row ${i}`, high));
    let y = 0,
      presses = 0;
    for (; seen(y, room); presses++) {
      const end = tall.slice(0, inbox.hidden().to + 1).reduce((sum, high) => sum + high, 0);
      assert.ok(end > y + room, `press ${presses} in ${room}px moves the list`);
      y = end - room; // As little as brings that row in, as Herdr does.
    }
    assert.ok(presses > 0 && y <= tall.reduce((sum, high) => sum + high, 0) - room);
  }
  inbox.laid = laid;
  inbox.counted = new Set(laid.map(({ id }) => id));
  inbox.openRow = laid[2].id;
  assert.equal(seen(0, 180), null, "the end of the one you answer is never covered");
  assert.equal(seen(0, 230), "2 more", "with that in sight it's said again");
  inbox.openRow = undefined;
  inbox.laid = [...laid.slice(0, 3), { id: "picks", margin: 0 }];
  assert.equal(seen(0, 180), null, "a quiet row under the end needs nobody");
});

test("the folded sidebar's Inbox has the open one's heading: its icon, its name and its number", async () => {
  const at = Date.now(),
    both = ["t8", "t9"],
    one = { state: "live", program: claude, status: "blocked" },
    { inbox } = await open({
      terminals: both.map((address) => ({ ...one, address, name: `report-${address}`, turn: 1, created_ms: at })),
      agents: both.map((address) => ({
        ...one,
        address,
        tab: `tab-${address}`,
        space: "s1",
        focused: false,
        title: "x",
      })),
    }),
    says = (inCard) => {
      const heading = inbox.heading(theme(), 400, inCard);
      return [text(heading), findAll(heading, (el) => String(el.arg).includes("tray")).length];
    };
  assert.deepEqual(says(true), says(false));
  assert.match(says(true)[0], /^Inbox2/);
  assert.equal(says(true)[1], 1);
});

// Two agents that stopped and a question of HQ's, with the sidebar folded.
async function waited(more = {}) {
  const at = Date.now(),
    one = { state: "live", program: { ...claude, icon: "icons/claude.svg" }, status: "blocked" },
    hq = { address: "t1", state: "live", program: claude, labels: { "tc.agent": "hq" } },
    page = await open({
      terminals: [hq, ...["t8", "t9"].map((address) => ({ ...one, address, name: address, turn: 1, created_ms: at }))],
      agents: ["t8", "t9"].map((address) => ({ ...one, address, tab: `tab-${address}`, space: "s1", title: "x" })),
      readTextFile: async (path) =>
        path.endsWith("/board.md") ? "## Needs you\n- 9. hq: save the rule (pick a: yes / b: no).\n" : null,
      ...more,
    }),
    timers = [];
  page.inbox.split.total = 1800;
  page.cx.timer.after = (_ms, fn) => timers.push(fn);
  const at48 = (id) => find(page.inbox.render(theme(), true, 48, page.cx), id);
  return {
    ...page,
    at: at48,
    rest: () => timers.splice(0).forEach((fn) => fn(page.cx)),
    faces: () =>
      findAll(at48("answer-count"), (el) => /^inbox-face-/.test(el.elementId ?? "")).map((el) => el.elementId),
  };
}

test("folded, each one who waits on you stands under the number, and keeps its place", async () => {
  const { inbox, at, faces } = await waited();
  assert.deepEqual(faces(), ["inbox-face-t8", "inbox-face-t9", "inbox-face-t1"]);
  assert.match(text(at("answer-count")), /^3/);
  const tall = style(at("answer-count"), "h");
  assert.equal(inbox.need() > tall, true, "Spaces and the counts make way for them");
  host.state.terminals.find(({ address }) => address === "t8").status = "working";
  host.state.agents.find(({ address }) => address === "t8").status = "working";
  assert.deepEqual(faces(), ["inbox-face-t9", "inbox-face-t1"]);
  assert.ok(style(at("answer-count"), "h") < tall);
});

test("folded in a window with no room for them, the number stands alone", async () => {
  const { inbox, faces } = await waited();
  inbox.split.total = 200;
  assert.deepEqual(faces(), []);
  assert.ok(inbox.answers().open);
});

test("resting on one lights its row in the list, and only once the pointer has rested", async () => {
  const { inbox, cx, at, rest } = await waited();
  inbox.peeks.on = "answer-peek";
  inbox.peeks.warm = inbox.peeks.up = true;
  at("row-answer-peek").handlers.on_hover(true, cx);
  assert.ok(at("answer-card-inside"));
  at("inbox-face-t8").handlers.on_hover(true, cx);
  at("inbox-face-t8").handlers.on_hover(false, cx);
  at("inbox-face-t9").handlers.on_hover(true, cx);
  assert.deepEqual(inbox.facedRows(), []);
  rest();
  assert.deepEqual(inbox.facedRows(), ["stopped t9"]);
  at("inbox-face-t9").handlers.on_hover(false, cx);
  rest();
  assert.deepEqual(inbox.facedRows(), []);
});

test("the list comes with the row of the one you point at lit, in one draw", async () => {
  const { inbox, cx, at, rest } = await waited();
  at("row-answer-peek").handlers.on_hover(true, cx);
  at("inbox-face-t9").handlers.on_hover(true, cx);
  inbox.peeks.warm = inbox.peeks.up = true;
  assert.ok(at("answer-card-inside"));
  assert.deepEqual(inbox.facedRows(), ["stopped t9"]);
  const draws = cx.redraws;
  rest();
  assert.equal(inbox.faced, "t9");
  assert.ok(cx.redraws - draws <= 1, "only the list's own");
});

test("a press on one goes to where it stopped, or opens what it asks", async () => {
  const went = [],
    { inbox, cx, at } = await waited();
  inbox.leave = (_cx, go) => went.push(go);
  at("inbox-face-t9").handlers.on_click({}, cx);
  assert.deepEqual([went.length, inbox.card.open], [1, false], "it goes there, and no list stays over it");
  at("inbox-face-t1").handlers.on_click({}, cx);
  assert.equal(went.length, 1);
  assert.deepEqual([inbox.card.open, inbox.card.peek], [true, false]);
  assert.ok(at("choice-9-a"), "its question is open to answer");
});

for (const key of ["opencode", "claude"]) {
  test(`${key}: only unlisted first-turn blocks hide the launch prompt`, async () => {
    const program = { key, agent: false, shell: false },
      main = { address: "t1", state: "live", status: "working", program: claude },
      at = Date.now() - 60_000,
      one = { address: "t2", state: "live", program, turn: 0, status: null, created_ms: at, title: "private title" },
      child = { ...one, address: "t3", parent: "t1", name: "worker", labels: { "tc.goal": "Check the export" } },
      { inbox } = await open({ terminals: [main, one, child], agents: [main] }),
      stopped = () => inbox.forHome().items.map(({ address }) => address);
    assert.deepEqual(stopped(), ["t3"], "a session opened without a task can stay quiet");
    Object.assign(one, { status: "blocked", report: { state: "blocked", msg: "private prompt" }, turn: 1 });
    assert.deepEqual(stopped(), ["t3"]);
    one.turn = 0;
    assert.deepEqual(stopped(), ["t2", "t3"]);
    assert.doesNotMatch(JSON.stringify(inbox.forHome().items), /private/i);
    Object.assign(one, { title: "Fix the export", program: { ...program, agent: true } });
    one.report.msg = "Allow deleting 14 rows?";
    host.state.agents.push({ ...one, pane: "p2" });
    Object.assign(child, { status: "blocked", program: one.program });
    assert.deepEqual(stopped(), ["t2", "t3"]);
    const [first] = inbox.answers().stopped;
    assert.deepEqual([first.name, first.says], ["Fix the export", "Allow deleting 14 rows?"]);
    assert.match(text(inbox.stoppedRow(theme(), first)), /Allow deleting 14 rows/);
    host.state.agents[1].status = "working";
    Object.assign(child, { status: "error", report: { msg: "Hit your weekly limit · resets 7pm" } });
    assert.deepEqual(stopped(), []);
    for (const over of [
      { status: "idle" },
      { status: "working" },
      { status: "done" },
      { turn: 1 },
      { state: "finished" },
      { program: { ...program, shell: true } },
      { created_ms: null },
      { status_ms: at + 1000 },
      { labels: { "tc.goal": "  " } },
      { program: { key: "program" } },
      { report: { state: "blocked" } },
    ]) {
      host.state.terminals[2] = { ...child, status: null, report: null, ...over };
      assert.deepEqual(stopped(), [], JSON.stringify(over));
    }
  });
}

test("a saved question from another turn doesn't stop a new helper", async () => {
  const { AgentList, listedAgents, needsYouCount } = await loadMod("tc-side/agents.js"),
    main = { address: "t1", state: "live", status: "working", program: claude },
    child = { address: "t2", parent: "t1", state: "live", program: claude, turn: 0, status: null },
    { inbox, cx } = await open({
      terminals: [main, child],
      agents: [main],
      shared: { "tc.yours": { t2: { turn: 3, alone: true, says: "Old question" } } },
    });
  for (const status of [null, "idle", "error"]) {
    Object.assign(child, { status, report: status === "error" ? { msg: "Hit your weekly limit · resets 7pm" } : null });
    assert.equal(needsYouCount(listedAgents(), host.state.terminals), 0);
    assert.equal(inbox.answers().open, 0);
  }
  Object.assign(child, { status: null, report: null });
  host.state.agents.push({ ...child, status: "blocked", pane: "p2" });
  assert.equal(inbox.answers().open, 1);
  assert.deepEqual(
    new AgentList(cx, false).stopped().map(({ address, says }) => [address, says]),
    [["t2", null]],
  );
});
