import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { closeTab } = await loadMod("../shared/close-tab.js");
const claude = { name: "Claude Code", agent: true };
const close = (statuses, tabs = ["t1", "t2"], named = "nav-flicker") => {
  const all = statuses.map((status, i) => ({ status, address: `k${i}`, name: i ? `other-${i}` : named }));
  host.reset({ spaces: [{ id: "s0", tabs: [] }, { id: "s1", active: true, tabs: tabs.map((id) => ({ id })) }], agents: all, terminals: all,
    panes: all.map(({ address }) => ({ pane: `p-${address}`, tab: "t1", terminal: address, program: claude })) });
  closeTab("t1");
  return host.ran;
};

test("a tab with an agent at work asks before it closes, and says what's lost", () => {
  const [[what, { mod, props }], ...more] = close(["working"]);
  assert.deepEqual([what, mod, props.title, more], ["openOverlay", "confirm", "Close nav-flicker?", []]);
  assert.equal(props.detail, "Its agent is still working, and closing the tab ends it.");
  assert.deepEqual(props.command, { name: "tab.close", args: { id: "t1", confirmed: true } });
  assert.equal(close(["idle", "working", "working"])[0][1].props.detail, "Closing it ends 2 agents still working in it.");
  assert.equal(close(["working"], ["t1", "t2"], "Review the tab closing change on same-look")[0][1].props.title, "Close Review the tab closing chan…?", "one line, or the words under it are cut");
});

test("any other tab closes at once, and Herdr asks about a space's last one itself", () => {
  const atOnce = [["tab.close", { id: "t1" }]];
  for (const status of ["idle", "done", "blocked"]) assert.deepEqual(close([status]), atOnce, status);
  assert.deepEqual(close([]), atOnce);
  assert.deepEqual(close(["working"], ["t1"]), atOnce);
});

// Two tabs: `t1` with a terminal, `t2` with two side by side. `at` says which of k0, k1 and k2 is working.
const { closePane, closeSpace, closeHere } = await loadMod("../shared/close-tab.js");
const setUp = (at) => {
  const all = ["k0", "k1", "k2"].map((address) => ({ address, name: address, status: at.includes(address) ? "working" : "done" }));
  host.reset({ spaces: [{ id: "s1", name: "shop", active: true, tabs: [{ id: "t1", active: true }, { id: "t2" }] }], agents: all, terminals: all,
    panes: all.map(({ address }, i) => ({ pane: `p-${address}`, tab: i ? "t2" : "t1", terminal: address, program: claude, focused: i === 0 })) });
};
const ran = (close) => { host.ran = []; close(); return host.ran.map(([what, args]) => (what === "openOverlay" ? [args.props.title, args.props.detail, args.props.command] : [what, args])); };

test("a pane with an agent at work asks, one alone in its tab as the tab, and any other closes at once", () => {
  setUp(["k0", "k1"]);
  assert.deepEqual(ran(() => closePane("p-k1")), [["Close k1?", "Its agent is still working, and closing the pane ends it.", { name: "pane.close", args: { pane: "p-k1" } }]]);
  assert.deepEqual(ran(() => closePane("p-k0")), [["Close k0?", "Its agent is still working, and closing the tab ends it.", { name: "tab.close", args: { id: "t1", confirmed: true } }]]);
  assert.deepEqual(ran(() => closePane("p-k2")), [["pane.close", { pane: "p-k2" }]]);
});

test("a space with agents at work says how many it ends, and Herdr asks about the rest", () => {
  setUp(["k0", "k2"]);
  assert.deepEqual(ran(() => closeSpace("s1")), [["Close shop?", "Closing it ends 2 agents still working in it.", { name: "space.close", args: { id: "s1", confirmed: true } }]]);
  setUp([]);
  assert.deepEqual(ran(() => closeSpace("s1")), [["space.close", { id: "s1" }]]);
});

test("with nothing named, it closes what's in front of you", () => {
  setUp([]);
  for (const [command, args] of [["tab.close", { id: "t1" }], ["pane.close", { pane: "p-k0" }], ["space.close", { id: "s1" }]]) assert.deepEqual(ran(() => closeHere(command)), [[command, args]]);
});

test("asked again before it's answered, it's one question and not two", () => {
  setUp(["k0"]); host.ran = [];
  closeHere("tab.close");
  const first = `overlay-${host.ran.length}`;
  closeHere("tab.close");
  assert.equal(host.state.closed, first);
});
