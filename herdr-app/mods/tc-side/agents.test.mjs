import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, style, text, theme } from "../../test/fake-host.mjs";

const cx = { timer: { every() {}, after() {} }, spawn() {}, notify() {}, stop_propagation() {} };

const claude = { name: "Claude Code", key: "claude", agent: true };
const agent = (address, status, extra = {}) => ({
  address, status, pane: `p-${address}`, tab: `tab-${address}`, space: "s1", space_name: "api",
  tab_name: "1", title: "", program: claude, seq: 1, pinned: false, focused: false, ...extra,
});

test("the fake host renders Herdr's agents list: a section per status, then its rows", async () => {
  host.reset({
    agents: [agent("t1", "working"), agent("t2", "blocked")],
    terminals: [{ address: "t1", state: "live" }, { address: "t2", state: "live" }],
    spaces: [{ id: "s1", name: "api", tabs: [{ id: "tab-t1", name: "1" }, { id: "tab-t2", name: "2" }] }],
  });
  const { AgentList } = await loadMod("tc-side/agents.js");
  const list = new AgentList(cx, false);

  const rows = list.rows(theme(), false);

  assert.deepEqual(rows.map(r => r.elementId), ["agent-section-status-blocked", "agent-t2", "agent-section-status-working", "agent-t1"]);
  assert.match(text(rows[0]), /^Needs you/);
  assert.equal(style(rows[1], "h"), 30);
  assert.deepEqual(host.order, ["t2", "t1"]);
});
