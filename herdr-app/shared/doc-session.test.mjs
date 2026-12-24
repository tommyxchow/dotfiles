import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const agent = (address, more = {}) => ({
  address,
  state: "live",
  report: { app: "claude-code" },
  created_ms: 1,
  ...more,
});
const DOC = { key: "~/docs/next-action/plan.md", path: "/fake/home/docs/next-action/plan.md" };
async function find(terminals, from = null, doc = DOC, task = "next-action") {
  host.reset({ terminals, shared: from ? { "tc.docs.answers": { [doc.key]: { from, said: {} } } } : {} });
  return (await loadMod("../shared/doc-session.js")).sessionFinder().of(doc, task);
}

test("the session that asked comes first, by the name it has now", async () => {
  const both = [agent("t1", { name: "look-spice" }), agent("t2", { name: "next-action" })];
  assert.deepEqual(await find(both, { address: "t1", name: "old-name" }), { name: "look-spice", address: "t1" });
  assert.deepEqual(
    await find(both, { address: "t7", name: "gone" }),
    { name: "next-action", address: "t2", guessed: true },
    "one that closed gives way to the folder's",
  );
});

test("then the newest that calls the doc its plan, then the one its folder is named for", async () => {
  const plan = { "tc.plan": "~/docs/next-action/plan.md" };
  assert.deepEqual(
    await find([
      agent("t1", { name: "a", labels: plan }),
      agent("t2", { name: "b", labels: plan, created_ms: 5 }),
      agent("t3", { name: "next-action", created_ms: 9 }),
    ]),
    { name: "b", address: "t2" },
  );
  assert.deepEqual(
    await find([agent("t3", { name: "Next-Action" })]),
    { name: "Next-Action", address: "t3", guessed: true },
    "its name alone is a guess",
  );
  assert.deepEqual(await find([agent("t4", { labels: { "tc.agent": "next-action" } })]), {
    name: "next-action",
    address: "t4",
    guessed: true,
  });
});

test("its folder's name is enough when one session here has it and the doc was saved since that started", async () => {
  const one = agent("t3", { name: "Next-Action", created_ms: 100 }),
    who = { name: "Next-Action", address: "t3" },
    at = (when, list) => find(list, null, { ...DOC, at: when });
  assert.deepEqual(await at(200, [one, agent("t4", { name: "other" })]), who);
  assert.deepEqual(await at(50, [one]), { ...who, guessed: true }, "a doc from before it is another's");
  assert.deepEqual(
    await at(200, [one, agent("t4", { name: "next-action", created_ms: 60 })]),
    { ...who, guessed: true },
    "either of two with the name can have saved it",
  );
});

test("another computer's session is only ever the one that asked, since a plan there has the same path as one here", async () => {
  const far = [agent("vps/t1", { name: "next-action", labels: { "tc.plan": "~/docs/next-action/plan.md" } })];
  assert.deepEqual(await find(far), { name: "next-action", address: null });
  assert.deepEqual(await find(far, { address: "vps/t1", name: "next-action" }), {
    name: "next-action",
    address: "vps/t1",
  });
});

test("with none running the folder's name stands, and a doc with neither has none", async () => {
  assert.deepEqual(await find([]), { name: "next-action", address: null });
  assert.deepEqual(await find([], { address: "t1", name: "docs-looks" }, DOC, null), {
    name: "docs-looks",
    address: null,
  });
  assert.equal(await find([agent("t1", { name: "other" }), agent("t2")], null, DOC, null), null);
  assert.deepEqual(
    await find([{ ...agent("t3", { name: "next-action" }), state: "exited" }]),
    { name: "next-action", address: null },
    "a shell left behind isn't it",
  );
});

test("a session with no name that calls the doc its plan is still found, by its folder's name or its address", async () => {
  const plan = { "tc.plan": "~/docs/next-action/plan.md" };
  const found = await find([agent("t5", { labels: plan })], null, DOC, null);
  assert.equal(found?.address, "t5");
  assert.ok(found.name);
});

test("looking up every doc goes through the sessions once, not once for each doc", async () => {
  let asked = 0;
  const terminals = Array.from({ length: 12 }, (_, i) =>
    Object.defineProperty(agent(`t${i}`), "name", { enumerable: true, get: () => (asked++, `agent-${i}`) }),
  );
  host.reset({ terminals });
  const sessions = (await loadMod("../shared/doc-session.js")).sessionFinder();
  for (let i = 0; i < 270; i++) sessions.of({ key: `d${i}`, path: `/docs/${i}/plan.md` }, `work-${i}`);
  assert.ok(asked < 100, `${asked} names read`);
});
