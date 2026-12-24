import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { CloseTwice } = await loadMod("../shared/close-twice.js");
const claude = { name: "Claude Code", key: "claude", agent: true };
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
};

// Tab "t" with these sessions, each { address, ...more }, beside another tab. `stands` is what the look finds of each, and
// `hold` keeps its answer back until `answer()`. `press` is one on the ×, `after` ms later.
function setUp(t, sessions, { stands = {}, hold = false, pages = [], shared } = {}) {
  let now = 1e9;
  const timers = [],
    looks = [];
  let answer = () => {};
  t.mock.method(Date, "now", () => now);
  const all = sessions.map((one) => ({
    name: one.address,
    state: "live",
    status: "idle",
    program: claude,
    turn: 1,
    ...one,
  }));
  host.reset({
    ...(shared && { shared }),
    agents: all,
    terminals: all,
    spaces: [{ id: "s", name: "app", active: true, tabs: [{ id: "t", active: true }, { id: "u" }] }],
    panes: [
      ...all.map((k) => ({ pane: `p-${k.address}`, tab: "t", terminal: k.address, program: k.program })),
      ...pages.map((mod) => ({ pane: `p-${mod}`, tab: "t", mod })),
    ],
    exec: async (_node, [, , asked]) => {
      looks.push(JSON.parse(asked).map(({ address }) => address));
      if (hold) await new Promise((resolve) => (answer = resolve));
      const said = JSON.parse(asked).map(({ address }) => [address, { why: null, ...stands[address] }]);
      return { code: 0, stderr: "", stdout: JSON.stringify(Object.fromEntries(said)) };
    },
  });
  const cx = {
    notify() {},
    spawn: (fn) => void fn(cx),
    timer: { after: (ms, fn) => (timers.push({ at: now + ms, fn }), { cancel() {} }) },
  };
  const it = new CloseTwice(),
    pass = (ms) => {
      now += ms;
      for (const timer of timers.splice(0)) timer.at <= now ? timer.fn(cx) : timers.push(timer);
    };
  return {
    looks,
    pass,
    answer: () => answer(),
    words: (what = "tab", id = "t") => it.words(what, id),
    press(after = 1000, what = "tab", id = "t") {
      now += after;
      host.ran = [];
      it.close(what, id, cx);
      return host.ran.map(([command, args]) => (command === "openOverlay" ? args.props : [command, args]));
    },
  };
}
const CLOSED = [["tab.close", { id: "t" }]];

test("the first press says what closing would lose, and only the second closes", async (t) => {
  for (const [stands, words] of [
    [{}, "Press again to close"],
    [{ a: { why: "unpushed" } }, "Not pushed. Close anyway?"],
    [{ a: { why: "hq", note: "unread" } }, "Report not read. Close anyway?"],
    [{ a: { why: "unsure" } }, "Can't tell. Close anyway?"],
  ]) {
    const it = setUp(t, [{ address: "a" }], { stands });
    assert.equal(it.words(), null);
    assert.deepEqual(it.press(), []);
    await settle();
    assert.equal(it.words(), words);
    assert.deepEqual(it.press(100), [], "a double click is one slip");
    assert.equal(it.words(), words);
    assert.deepEqual(it.press(), CLOSED);
    assert.equal(it.words(), null);
    assert.equal(it.looks.length, 1);
    t.mock.restoreAll();
  }
});

test("it goes back by itself, four seconds after its answer", async (t) => {
  const it = setUp(t, [{ address: "a" }], { hold: true });
  it.press();
  assert.equal(it.words(), "Checking… Close now?");
  it.pass(6000);
  assert.equal(it.words(), "Checking… Close now?", "a slow answer is waited for");
  it.answer();
  await settle();
  assert.equal(it.words(), "Press again to close");
  it.pass(3000);
  assert.equal(it.words(), "Press again to close");
  it.pass(1000);
  assert.equal(it.words(), null);
  assert.deepEqual(it.press(), [], "so the next press is a first one");
  assert.deepEqual(it.press(), CLOSED, "nor does a second one wait for the answer");
  it.answer();
  await settle();
  assert.equal(it.words(), null, "and an answer that comes after says nothing");
});

test("a session that took a turn since isn't what was looked at, and one that went to work asks", async (t) => {
  const it = setUp(t, [{ address: "a" }]);
  it.press();
  await settle();
  host.state.terminals[0].turn = 2;
  assert.equal(it.words(), "Not checked. Close anyway?");
  host.state.agents = [{ address: "a", status: "working" }];
  assert.deepEqual(it.press(), [{ close: "tab", id: "t" }]);
});

test("a tab with several names each that isn't done, and a pane in it says only its own", async (t) => {
  const it = setUp(t, [{ address: "a" }, { address: "b" }, { address: "c" }], {
    stands: { b: { why: "unpushed" }, c: { why: "edits" } },
  });
  it.press();
  await settle();
  assert.equal(it.words(), "b: Not pushed.\nc: Not committed.\nClose anyway?");
  it.press(1000, "pane", "p-a");
  await settle();
  assert.equal(it.words("pane", "p-a"), "Press again to close");
  assert.equal(it.words(), null, "another × starts over");
  assert.deepEqual(it.press(1000, "pane", "p-a"), [["pane.close", { pane: "p-a" }]]);
});

test("what a tab's sessions share is said once, and a long name leaves room for the question", async (t) => {
  const long = "a session with a name that goes on and on ".repeat(5);
  for (const [stands, words] of [
    [{ a: { why: "unpushed" }, b: { why: "unpushed" } }, /^2 sessions: Not pushed\. Close anyway\?$/],
    [{ a: { why: "edits" } }, /^a session with .{1,60}: Not committed\. Close anyway\?$/],
  ]) {
    const it = setUp(t, [{ address: "a", name: long }, { address: "b" }], { stands });
    it.press();
    await settle();
    assert.match(it.words(), words);
    t.mock.restoreAll();
  }
});

test("one that ends no session closes in one press, and one at work asks as it did", (t) => {
  assert.deepEqual(setUp(t, [], { pages: ["tc-docs"] }).press(), CLOSED);
  t.mock.restoreAll();
  assert.deepEqual(setUp(t, [{ address: "a", state: "exited" }]).press(), CLOSED);
  t.mock.restoreAll();
  const it = setUp(t, [{ address: "a", status: "blocked" }, { address: "b" }]);
  assert.deepEqual(it.press(), [{ close: "tab", id: "t" }]);
  assert.equal(it.words(), null);
  assert.deepEqual(it.looks, []);
});

test("a shell at an empty prompt can go, and one that can't be told says so", async (t) => {
  for (const [text, words] of [
    ["PS C:\\shop>", "Press again to close"],
    ["PS C:\\shop> git pu", "Can't tell. Close anyway?"],
  ]) {
    const it = setUp(t, [{ address: "a", status: undefined, program: { name: "pwsh", shell: true } }]);
    const front = { pid: 50, name: "pwsh.exe", argv: ["pwsh.exe"] };
    host.state.hc = async ([what]) => ({
      code: 0,
      stdout: JSON.stringify(
        what === "read" ? { text, complete: true } : { state: "live", pid: 50, foreground: front },
      ),
    });
    host.state.exec = async () => ({ code: 0, stdout: "runs 50 1\non 50 50\n50 1 -" });
    it.press();
    assert.equal(it.words(), "Checking… Close now?");
    await settle();
    assert.equal(it.words(), words);
    t.mock.restoreAll();
  }
});

test("one at rest that something open is asked for isn't done with", async (t) => {
  const it = setUp(t, [{ address: "a" }], { shared: { "tc.yours": { a: { says: "Try it on your phone" } } } });
  assert.deepEqual([it.press(), it.words(), it.looks], [[], "Needs you. Close anyway?", []]);
});
