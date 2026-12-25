import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

const { Spent } = await loadMod("tc-side/spent.js"),
  { tell, told } = await loadMod("../shared/tell.js");
const claude = { name: "Claude Code", key: "claude", agent: true };
const k = (address, more) => ({
  address,
  name: address,
  state: "live",
  status: "idle",
  turn: 1,
  program: claude,
  labels: {},
  ...more,
});
const cx = { spawn: (run) => (cx.last = run(cx)), notify() {} };
const NOON = new Date().setHours(12, 0, 0, 0);
const USED = { pid: 7, all: 5, today: 2, helpers: 0, worked: 0, when: null };
const spent = (terminals, answer, more) => {
  const asked = [];
  host.reset({
    ...more,
    terminals,
    window: { visible: true },
    exec: async (_node, args) => {
      asked.push(args.slice(2).join(" "));
      return answer(args.slice(2).map((one) => one.split(":")[0]));
    },
  });
  return { it: new Spent(cx, false, NOON), asked };
};
const counted = (addresses) => ({
  code: 0,
  stdout: JSON.stringify({
    at: NOON,
    total: 4,
    by: Object.fromEntries(addresses.map((one) => [one, USED])),
    others: [2],
  }),
});
const tick = async (it, now) => {
  it.tick(cx, now);
  await cx.last;
};

test("it counts Claude Code on this computer, once a minute while something happens", async () => {
  const { it, asked } = spent([k("t1"), k("far/t2"), k("t3", { program: { key: "opencode", agent: true } })], counted);
  await tick(it, NOON);
  assert.deepEqual(asked, ["t1"]);
  assert.equal(told("tc.side.spent").by.t1.name, "t1");
  await tick(it, NOON + 120_000);
  assert.equal(asked.length, 1, "nothing happened since");
  host.state.terminals = [k("t1", { turn: 2 })];
  await tick(it, NOON + 121_000);
  assert.deepEqual(asked, ["t1", "t1:7"]);
  host.state.terminals = [k("t1", { turn: 2, status: "working" })];
  await tick(it, NOON + 140_000);
  assert.equal(asked.length, 2, "not a minute yet");
  host.state.window = { visible: false };
  await tick(it, NOON + 400_000);
  assert.equal(asked.length, 2, "nobody sees it");
});

test("a new session is counted at once, and waits until then", async () => {
  const { it, asked } = spent([k("t1")], counted);
  await tick(it, NOON);
  host.state.terminals = [k("t1"), k("t4")];
  it.tick(cx, NOON + 15_000);
  assert.deepEqual(told("tc.side.spent").due, ["t4"]);
  await cx.last;
  assert.deepEqual(told("tc.side.spent").due, []);
  assert.equal(asked.length, 2);
});

test("one that fails keeps what was known, and a missing price says nothing", async () => {
  const { it } = spent([k("t1")], counted);
  await tick(it, NOON);
  host.state.terminals = [k("t1", { turn: 2 })];
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "no" });
  await tick(it, NOON + 61_000);
  assert.equal(told("tc.side.spent").by.t1.today, 2);
  host.state.exec = async () => ({ code: 0, stdout: "{}" });
  await tick(it, NOON + 91_000);
  assert.equal(told("tc.side.spent").by.t1.today, 2);
  host.state.exec = async () => ({ code: 0, stdout: JSON.stringify({ at: NOON, unpriced: "claude-opus-9" }) });
  await tick(it, NOON + 122_000);
  assert.equal(told("tc.side.spent").by.t1, null);
});

test("after a restart the cards have what was kept before the first count ends", async () => {
  const first = spent([k("t1")], counted).it;
  await tick(first, NOON);
  const localStorage = { spent: globalThis.localStorage.getItem("spent") };
  const { it } = spent([k("t1")], () => new Promise(() => {}), { localStorage });
  tell("tc.side.spent", undefined);
  it.tick(cx, NOON + 5000);
  assert.equal(told("tc.side.spent")?.by.t1.today, 2);
});

test("what was kept before there was a chart is counted anew", async () => {
  const { when, ...before } = USED,
    localStorage = { spent: JSON.stringify({ at: NOON, total: 4, by: { t1: before }, others: [] }) },
    { it } = spent([k("t1")], () => new Promise(() => {}), { localStorage });
  it.tick(cx, NOON + 5000);
  assert.deepEqual([told("tc.side.spent").by, told("tc.side.spent").due, when], [{}, ["t1"], null]);
});

test("a card waits while another window has the first count, and stops waiting once counting fails", async () => {
  const { it } = spent([k("t1")], () => ({ code: 0, stdout: "null" }));
  await tick(it, NOON);
  assert.deepEqual(told("tc.side.spent").due, ["t1"]);
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "no node" });
  await tick(it, NOON + 11_000);
  assert.deepEqual(told("tc.side.spent").due, []);
  host.state.exec = async () => counted(["t1"]);
  await tick(it, NOON + 22_000);
  assert.equal(told("tc.side.spent").by.t1.today, 2);
});

test("a window left open overnight waits for today's, and shows none of yesterday's", async () => {
  const { it } = spent([k("t1")], counted);
  await tick(it, NOON);
  host.state.exec = () => new Promise(() => {});
  it.tick(cx, NOON + 86_400_000);
  assert.deepEqual([told("tc.side.spent").due, told("tc.side.spent").by], [["t1"], {}]);
});
