import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, text, theme, focus_handle } from "../../test/fake-host.mjs";

// Runs each task a view spawns, so a test can wait for finish.mjs.
function context() {
  const tasks = [];
  const cx = {
    focus_handle,
    timer: { every() {}, after() {} },
    notify() {},
    stop_propagation() {},
    sleep: async () => {},
    spawn: (fn) => tasks.push(fn(cx)),
  };
  return {
    cx,
    settle: async () => {
      while (tasks.length) await tasks.shift();
    },
  };
}
const claude = { name: "Claude Code", key: "claude", agent: true };
const press = (tree, id, cx) => {
  const el = find(tree, id),
    e = { position: { x: 10, y: 20 }, bounds: { x: 10, y: 20, width: 80, height: 20 } };
  el.handlers.on_mouse_down?.(e, cx);
  el.handlers.on_click(e, cx);
};

// A sidebar with these sessions, each { address, ... } for its terminal, and `row` for what Herdr lists of it, null for one with no tab. `says` is what finish.mjs
// answers for each, by address, and `asked` what it was asked. The first is on screen.
async function sidebar(sessions, says = {}, { grouped = false } = {}) {
  const asked = [],
    agents = sessions
      .filter(({ row }) => row !== null)
      .map(({ address, row }) => ({
        address,
        status: "idle",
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
        ...row,
      }));
  host.reset({
    agents,
    terminals: sessions.map(({ row, ...one }) => ({
      state: "live",
      status: "idle",
      turn: 1,
      status_ms: 5,
      name: `name-${one.address}`,
      program: claude,
      ...one,
    })),
    spaces: [
      {
        id: "s1",
        name: "api",
        active: true,
        tabs: sessions.map(({ address }, i) => ({ id: `tab-${address}`, name: "1", active: i === 0 })),
      },
      ...(grouped ? [{ id: "s2", name: "web", tabs: [] }] : []),
    ],
    shared: grouped ? { "agents.sort": "grouped" } : {},
    exec: async (_node, [script, what, list]) => {
      assert.match(script, /tc-side\/finish\.mjs$/);
      asked.push([what, JSON.parse(list).map(({ address }) => address)]);
      const said = typeof says === "function" ? says(what) : says;
      return said
        ? { code: 0, stdout: JSON.stringify(said), stderr: "" }
        : { code: 1, stdout: "", stderr: "Error: no" };
    },
  });
  const { AgentList } = await loadMod("tc-side/agents.js"),
    { cx, settle } = context(),
    list = new AgentList(cx, true);
  const draw = () => ({ children: list.rows(theme(), list.arrange(cx)) });
  draw();
  await settle();
  return { asked, draw, settle, cx, list };
}
// The card its button opens, as the window would make it.
async function card(side) {
  press(side.draw(), "close-finished", side.cx);
  const [, spec] = host.ran.findLast(([name]) => name === "openOverlay");
  assert.equal(spec.mod, "tc-side");
  host.state.props = { ...JSON.parse(JSON.stringify(spec.props)), overlay: "o1" };
  const { FinishedCard } = await loadMod("tc-side/finished.js"),
    { cx, settle } = context(),
    view = new FinishedCard(host.state.props.finished, cx);
  return {
    view,
    cx,
    settle,
    draw: () => view.render(theme()),
    says: () => findAll(view.render(theme()), (n) => /^finished-t\d+$/.test(n.elementId)).map((n) => text(n)),
  };
}
const front = { address: "t1" };
const DONE = { why: null, note: "On main" };

test("one that's plainly not finished is never looked into: on screen, pinned, HQ, another program's, another computer's, or with a helper", async () => {
  const { asked } = await sidebar(
    [
      front,
      { address: "t2", row: { pinned: true }, labels: { "herdr.pinned": "1" } },
      { address: "t3", labels: { "tc.agent": "hq" } },
      { address: "t4", program: { name: "OpenCode", key: "opencode", agent: true } },
      { address: "vps/t5" },
      { address: "t6" },
      { address: "t7", parent: "t6", program: { name: "bash", agent: false }, status: null, row: null },
      { address: "t8" },
    ],
    {},
  );
  assert.deepEqual(asked, [["look", ["t8"]]]);
});

test("the resume tip stays on the second account while terminals disappear", async () => {
  const second = (address) => ({ address, labels: { "tc.account": "claude2" } });
  const it = await card(await sidebar([front, second("t2"), second("t3")], { t2: DONE, t3: DONE }));
  press(it.draw(), "finished-close", it.cx);
  for (const address of ["t2", "t3"]) {
    host.state.terminals = host.state.terminals.filter((k) => k.address !== address);
    assert.match(text(it.draw()), /claude2 --resume/);
    assert.doesNotMatch(text(it.draw()), /claude --resume/);
  }
  await it.settle();
});

test("the resume tip follows only the accounts being closed", async () => {
  const second = { address: "t2", labels: { "tc.account": "claude2" } };
  const one = await card(await sidebar([front, second], { t2: DONE }));
  assert.match(text(one.draw()), /claude2 --resume/);
  assert.doesNotMatch(text(one.draw()), /claude --resume/);
  const both = await card(await sidebar([front, second, { address: "t3" }], { t2: DONE, t3: DONE }));
  assert.match(text(both.draw()), /claude --resume/);
  assert.match(text(both.draw()), /claude2 --resume/);
});

test("the card names what it closes, then what stays and why, and only a second press closes them", async () => {
  const side = await sidebar([front, { address: "t2" }, { address: "t3" }, { address: "t4" }], (what) =>
    what === "look"
      ? { t2: DONE, t3: { why: null, note: "#7 merged" }, t4: { why: "open", note: "#9" } }
      : { t2: { why: null }, t3: { why: null } },
  );
  const it = await card(side);
  assert.deepEqual(it.says(), ["Name t2On main", "Name t3#7 merged", "Name t1On screen now", "Name t4#9 in review"]);
  assert.match(text(it.draw()), /^Close 2 finished sessions\?.*2 stay open/);
  assert.equal(side.asked.length, 1);
  press(it.draw(), "finished-close", it.cx);
  assert.match(text(find(it.draw(), "finished-close")), /^Closing/);
  press(it.draw(), "finished-close", it.cx);
  await it.settle();
  assert.deepEqual(side.asked.slice(1), [["close", ["t2", "t3"]]], "a press while it's closing starts nothing");
  assert.equal(host.state.closed, "o1", "with all of them closed the card goes");
});

test("a dictation while the card is open goes to the chat, and closes nothing but the card", async () => {
  const side = await sidebar([front, { address: "t2" }], { t2: DONE }),
    it = await card(side);
  find(it.draw(), "close-finished-card").handlers.on_key_down({ key: "v", keystroke: "ctrl-v" }, it.cx);
  assert.deepEqual([host.ran.at(-1)[0], host.state.closed, side.asked.length], ["tc-tabs.paste", "o1", 1]);
});

test("one that starts working while the card is open moves to what stays, and isn't closed", async () => {
  const side = await sidebar([front, { address: "t2" }, { address: "t3" }], { t2: DONE, t3: DONE }),
    it = await card(side);
  Object.assign(host.state.terminals[1], { status: "working" });
  Object.assign(host.state.terminals[2], { turn: 2 });
  assert.deepEqual(it.says(), ["Name t1On screen now", "Name t2Working again", "Name t3Working again"]);
  it.view.close(it.cx);
  await it.settle();
  assert.equal(side.asked.length, 1, "nothing left to close");
});

test("while it closes them the card counts those that went, and when that fails it goes by what's still open", async () => {
  let fail;
  const side = await sidebar([front, { address: "t2" }, { address: "t3" }], (what) =>
      what === "look" ? { t2: DONE, t3: DONE } : null,
    ),
    it = await card(side),
    exec = host.state.exec;
  host.state.exec = async (...args) => {
    await new Promise((resolve) => {
      fail = resolve;
    });
    return exec(...args);
  };
  it.view.close(it.cx);
  assert.match(text(it.draw()), /^Closing 2 sessions…/);
  host.state.terminals.find(({ address }) => address === "t2").state = "finished";
  assert.match(text(it.draw()), /^Closed 1 of 2…/);
  assert.equal(it.says()[0], "Name t2Closed");
  fail();
  await it.settle();
  assert.match(text(it.draw()), /^1 session couldn't be closed/);
  assert.deepEqual(it.says(), ["Name t3Couldn't tell", "Name t2Closed"]);
});

test("the one in front is the one with the keyboard or in the open tab, not the last agent you were in", async () => {
  const side = await sidebar([front, { address: "t2" }, { address: "t3" }], { t2: DONE, t3: DONE });
  const at = { space: "s1", tab: "tab-t1", shown: null };
  host.state.focused = { ...at, pane: "p-t1", terminal: "t1", agent: "t3" };
  assert.deepEqual((await card(side)).says(), ["Name t2On main", "Name t3On main", "Name t1On screen now"]);
  host.state.focused = { ...at, pane: null, terminal: "t3", agent: null }; // In a window over the page.
  assert.deepEqual((await card(side)).says(), ["Name t2On main", "Name t1On screen now", "Name t3On screen now"]);
});

test("a session whose doc or plan still needs you stays open", async () => {
  const side = await sidebar([front, { address: "t2" }, { address: "t3" }], { t3: DONE });
  host.state.shared["tc.docs.questions"] = [{ key: "plan", needs: true, to: { address: "t3", name: "name-t3" } }];
  assert.equal(find(side.draw(), "close-finished"), null);
  Object.assign(host.state.shared, {
    "tc.docs.questions": [],
    "tc.docs.plans": [{ address: "t3", path: "/docs/nav/plan.md" }],
  });
  assert.ok(find(side.draw(), "close-finished"));
  host.state.shared["tc.docs.needs"] = [{ path: "/docs/nav/plan.md" }];
  assert.equal(find(side.draw(), "close-finished"), null);
});
