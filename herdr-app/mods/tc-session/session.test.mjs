import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, changeShown, loadMod, style, text, theme, windowOf } from "../../test/fake-host.mjs";
import { ringsIn } from "../../test/rings.mjs";
import { stepsOf } from "../../shared/steps.js";

const { SESSION_FACTS, openSession } = await loadMod("../shared/session-window.js"),
  { tell } = await loadMod("../shared/tell.js"),
  { default: Head } = await loadMod("tc-session/main.js");
const claude = { name: "Claude Code", agent: true, icon: "claude.svg" },
  space = (id, machine, active) => ({ id, machine, active, tabs: [{ id: `tab-${id}` }] });

function open({ facts, wide = 1400, ...state } = {}) {
  host.reset({
    props: { terminal: "k1", overlay: "o1" },
    terminals: [{ address: "k1", state: "live", name: "nav", program: claude, cwd: "/code/api", parent: "hq" }],
    spaces: [space("s1", null, true)],
    ...state,
  });
  tell(SESSION_FACTS, facts ? [{ address: "k1", name: "nav", holds: [], ...facts }] : []);
  const head = new Head(),
    cx = {
      notify() {},
      stop_propagation() {},
      timer: { every() {}, after() {} },
      spawn() {},
    };
  head.init(null, cx);
  head.width = wide;
  const draw = () => head.render(cx);
  return {
    says: () => text(draw()),
    rings: () => ringsIn(draw()),
    colorOf: (words) => style(findAll(draw(), (n) => text(n) === words && style(n, "text_color"))[0], "text_color"),
    has: () =>
      findAll(draw(), (n) => /^session-(doc|changes|keep|close)$/.test(n.elementId ?? "")).map((n) => n.elementId),
    press: (id) => find(draw(), `session-${id}`).handlers.on_click({}, cx),
  };
}

test("one window at a time, and it closes itself before anything it opens is shown", () => {
  host.reset();
  openSession("k1");
  openSession("k2");
  assert.ok(host.state.closed, "the first one is closed");
  assert.equal(windowOf(host.ran.at(-1)), "k2");
  const at = open({ facts: { state: "working", plan: "/home/docs/nav/plan.md", holds: ["+20 −11 to commit"] } });
  assert.deepEqual(at.has(), ["session-doc", "session-changes", "session-keep", "session-close"]);
  host.state.layout = {
    id: "root",
    children: [{ id: "panel", hidden: true, children: [{ id: "panel-body", active: "files" }] }],
  };
  at.press("changes");
  assert.equal(host.state.closed, "o1");
  assert.deepEqual(host.ran.at(-1), ["layout.show", { id: "panel" }], "at the right, and not in a tab of its own");
  assert.equal(changeShown().target, "k1");
});

test("it has no doc or changes to open where there are none", () => {
  assert.deepEqual(open({ facts: { state: "idle" } }).has(), ["session-keep", "session-close"]);
});

test("Keep as tab keeps it on its own machine: in its ancestor's space there, and the shown one otherwise", () => {
  const keeps = (state) => {
    open(state).press("keep");
    return host.ran.map(([name, args]) => [name, args.id ?? args.terminal]);
  };
  assert.deepEqual(keeps(), [["terminal.keep", "k1"]]);
  const away = {
    props: { terminal: "box/k1", overlay: "o1" },
    terminals: [{ address: "box/k1", state: "live", name: "nav", program: claude, parent: "box/hq" }],
    panes: [{ pane: "p", tab: "tab-s3", terminal: "box/hq" }],
  };
  assert.deepEqual(keeps({ ...away, spaces: [space("s1", null, true), space("s2", "box"), space("s3", "box")] }), [
    ["space.select", "s3"],
    ["terminal.keep", "box/k1"],
  ]);
  assert.deepEqual(open({ ...away, spaces: [space("s1", null, true)] }).has(), ["session-close"], "no space there");
  assert.deepEqual(keeps({ panes: [{ pane: "p", tab: "tab-s1", terminal: "k1" }] }), [["pane.focus", "k1"]]);
});

test("in a narrow window its name and what it needs from you are still there", () => {
  const facts = { state: "blocked", says: "Push it to main?", since: Date.now() - 3_600_000 };
  assert.match(open({ facts }).says(), /Nav.*Needs you.*Push it to main\?.*1h.*Keep as tab/);
  const small = open({ facts, wide: 360 }).says();
  assert.match(small, /Nav.*Push it to main\?/);
  assert.doesNotMatch(small, /Keep as tab/);
});

test("one that needs you says so in place of its step, and any other says its step", () => {
  const steps = ["Plan", "Build", "Test", "Review", "Shipped"].map((name, i) => ({
      name,
      at: ["done", "done", "done", "now", "ahead"][i],
    })),
    at = (state) => open({ facts: { state, says: "Push it to main?", steps } }).says();
  assert.match(at("blocked"), /Nav.*Needs you.*Push it to main\?/);
  assert.doesNotMatch(at("blocked"), /Review/);
  assert.match(at("working"), /Review/);
  assert.doesNotMatch(at("working"), /Needs you/);
});

test("one agent has one ring over its session, on its steps where those fit and beside its state where they don't", () => {
  const steps = stepsOf({ now: "review", done: ["plan", "build"] });
  for (const state of ["working", "waiting", "blocked", "wrong", "done", "idle"])
    for (const wide of [1400, 700, 360])
      for (const known of [steps, null]) {
        const count = open({ facts: { state, steps: known, wrong: state === "wrong" }, wide }).rings();
        assert.ok(count <= 1, `${count} rings for ${state} at ${wide}`);
        // The narrowest has room for its name and what it needs from you alone.
        if (state === "working" && wide > 360) assert.equal(count, 1, `${wide}, ${known ? "with" : "no"} steps`);
      }
});

test("a name that needs you is red and the words beside its dot aren't, as in the agents list", () => {
  const at = (state) => open({ facts: { state, says: "Push it to main?" } });
  assert.equal(at("blocked").colorOf("Nav"), theme().needs_count);
  assert.equal(at("wrong").colorOf("Nav"), theme().needs_count);
  assert.equal(at("working").colorOf("Nav"), "#foreground");
  assert.equal(at("blocked").colorOf("Needs you"), "#foreground");
});

test("before the sidebar has said, and for a helper it never lists, it says what Herdr knows", () => {
  const at = open({ agents: [{ address: "k1", status: "working" }] });
  assert.match(at.says(), /Nav.*Working/);
  const says = (extra) =>
    open({ terminals: [{ address: "k1", state: "live", program: claude, parent: "hq", ...extra }] }).says();
  assert.match(says({ title: "✳ Claude Code" }), /New session/);
  assert.match(says({ title: "✳ Fix the footer" }), /Fix the footer/);
  assert.match(says({ template: "reviewer" }), /reviewer/);
});

test("its row is drawn as soon as the sidebar says how the session does", async () => {
  const { wake } = await loadMod("../shared/tell.js"),
    settle = () => new Promise((resolve) => setImmediate(resolve)),
    head = new Head();
  host.reset({ props: { terminal: "k1" }, terminals: [], exec: () => new Promise(() => {}) });
  let drawn = 0;
  const cx = { notify: () => drawn++, timer: { every() {}, after() {} }, spawn: (task) => void task(cx) };
  head.init(null, cx);
  await settle();
  wake(SESSION_FACTS);
  await settle();
  assert.equal(drawn, 1);
});

test("its animal is its icon, and is named beside it only where those come first", () => {
  const says = (first) => open({ shared: { "tc.side.animals": { k1: "wolf" }, "tc.names.first": first } }).says();
  assert.doesNotMatch(says(false), /Wolf/);
  assert.match(says(true), /Wolf.*Nav/);
});
