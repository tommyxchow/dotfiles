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
