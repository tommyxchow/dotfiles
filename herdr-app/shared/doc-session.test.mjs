import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const agent = (address, more = {}) => ({ address, state: "live", report: { app: "claude-code" }, created_ms: 1, ...more });
const DOC = { key: "~/docs/next-action/plan.md", path: "/fake/home/docs/next-action/plan.md" };
async function find(terminals, from = null, doc = DOC, task = "next-action") {
  host.reset({ terminals, shared: from ? { "tc.docs.answers": { [doc.key]: { from, said: {} } } } : {} });
  return (await loadMod("../shared/doc-session.js")).sessionFinder().of(doc, task);
}

test("the session that asked comes first, by the name it has now", async () => {
  const both = [agent("t1", { name: "look-spice" }), agent("t2", { name: "next-action" })];
  assert.deepEqual(await find(both, { address: "t1", name: "old-name" }), { name: "look-spice", address: "t1" });
  assert.deepEqual(await find(both, { address: "t7", name: "gone" }), { name: "next-action", address: "t2" }, "one that closed gives way to the folder's");
});

test("then the newest that calls the doc its plan, then the one its folder is named for", async () => {
  const plan = { "tc.plan": "~/docs/next-action/plan.md" };
  assert.deepEqual(await find([agent("t1", { name: "a", labels: plan }), agent("t2", { name: "b", labels: plan, created_ms: 5 }), agent("t3", { name: "next-action", created_ms: 9 })]), { name: "b", address: "t2" });
  assert.deepEqual(await find([agent("t3", { name: "Next-Action" })]), { name: "Next-Action", address: "t3" });
  assert.deepEqual(await find([agent("t4", { labels: { "tc.agent": "next-action" } })]), { name: "next-action", address: "t4" });
});

test("with none running the folder's name stands, and a doc with neither has none", async () => {
  assert.deepEqual(await find([]), { name: "next-action", address: null });
  assert.deepEqual(await find([], { address: "t1", name: "docs-looks" }, DOC, null), { name: "docs-looks", address: null });
  assert.equal(await find([agent("t1", { name: "other" }), agent("t2")], null, DOC, null), null);
  assert.deepEqual(await find([{ ...agent("t3", { name: "next-action" }), state: "exited" }]), { name: "next-action", address: null }, "a shell left behind isn't it");
});

test("a session with no name that calls the doc its plan is still found, by its folder's name or its address", async () => {
  const plan = { "tc.plan": "~/docs/next-action/plan.md" };
  const found = await find([agent("t5", { labels: plan })], null, DOC, null);
  assert.equal(found?.address, "t5");
  assert.ok(found.name);
});
