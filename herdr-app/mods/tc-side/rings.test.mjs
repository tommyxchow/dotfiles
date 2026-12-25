import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

const { Rings } = await loadMod("tc-side/rings.js"),
  { sayAway } = await loadMod("../shared/tell-outside.js");
const START = 1e6,
  LATER = START + 120_000;
const isSame = (a, b) => Boolean(a.ask && a.ask === b.ask);
const one = (key, over) => ({ key, title: `${key}?`, who: "nav", address: "hq", ...over });

// How often it rang, and each time the system was asked to say it.
function start(state = {}) {
  let told = 0;
  host.reset({
    window: { platform: "macos", active: false },
    exec: async (_program, args) => {
      told++;
      host.said = args.slice(-2);
      return { code: 0, stdout: "", stderr: "" };
    },
    ...state,
  });
  host.sounds = 0;
  globalThis.tcTold?.by.clear(); // Whether the test before had HQ on autopilot.
  const rings = new Rings(START);
  return (items, now = LATER) => {
    const before = [host.sounds, told];
    rings.look(items, isSame, now);
    return [host.sounds - before[0], told - before[1]];
  };
}

test("a question that comes in rings once, and none that was there as Herdr started does", () => {
  const look = start();
  assert.deepEqual(look([one("a")], START + 5000), [0, 0]);
  assert.deepEqual(look([one("a")]), [0, 0]);
  assert.deepEqual(look([one("a"), one("b")]), [1, 1]);
  assert.deepEqual(host.said, ["nav has a question", "b?"]);
  assert.deepEqual(look([one("a")]), [0, 0]);
  assert.deepEqual(look([one("a"), one("b")]), [0, 0], "one taken back and put again");
  assert.deepEqual(look([one("c"), one("d")]), [1, 1], "two at once are one ring");
  assert.deepEqual(host.said, ["2 questions for you", "c? · d?"]);
});

test("something to do rings as a question does, in words of its own, and one another row stands for doesn't", () => {
  const look = start(),
    task = (key) => ({ ...one(key), request: {}, isAbout: () => false });
  look([]);
  assert.deepEqual(look([task("a")]), [1, 1]);
  assert.deepEqual(host.said, ["Something for you to do", "a?"]);
  assert.deepEqual(look([task("a"), { ...task("b"), isQuiet: true }]), [0, 0]);
  assert.deepEqual(look([task("a"), task("b")]), [0, 0], "nor once that row is answered");
  assert.deepEqual(look([one("c"), task("d")]), [1, 1]);
  assert.deepEqual(host.said, ["2 things need you", "c? · d?"]);
});

test("a question that comes in within a minute of a reload rings once that's over, if it still waits", () => {
  const look = start();
  look([one("a"), one("b")]);
  const again = (from) => {
      const rings = new Rings(from);
      return (items, now) => {
        const before = host.sounds;
        rings.look(items, isSame, now);
        return host.sounds - before;
      };
    },
    RELOAD = LATER + 5000,
    after = again(RELOAD);
  assert.equal(after([one("a")], RELOAD + 1000), 0, "each is read a moment after another");
  assert.equal(after([one("a"), one("b"), one("c"), one("d")], RELOAD + 30_000), 0, "the minute stays quiet");
  assert.equal(after([one("a"), one("b"), one("c")], RELOAD + 59_000), 0);
  assert.equal(after([one("a"), one("b"), one("c")], RELOAD + 61_000), 1);
  assert.deepEqual(host.said, ["nav has a question", "c?"], "the other was answered meanwhile");
  assert.equal(after([one("a"), one("b"), one("c")], RELOAD + 62_000), 0, "once");
  // Herdr was closed for an hour, so what came in then is only in the Inbox, as it was.
  const START2 = RELOAD + 3_600_000,
    next = again(START2);
  assert.equal(next([one("a"), one("e")], START2 + 1000), 0);
  assert.equal(next([one("a"), one("e")], START2 + 61_000), 0);
  assert.equal(next([one("a"), one("e"), one("f")], START2 + 62_000), 1);
});

test("while HQ is on autopilot nothing rings, and what came in then doesn't ring once it's off", () => {
  const look = start(),
    doc = one("doc plan Approve", { path: "plan" });
  sayAway(true);
  assert.deepEqual(look([one("a")]), [0, 0]);
  sayAway(false, LATER);
  // The docs are listed a moment after they're saved, so this one is seen only now.
  assert.deepEqual(look([one("a"), doc], LATER + 5000), [0, 0]);
  assert.deepEqual(look([one("a"), doc], LATER + 60_000), [0, 0]);
  assert.deepEqual(look([one("a"), doc, one("b")], LATER + 60_000), [1, 1]);
});

test("what comes in right after an autopilot that came on by itself ends rings if you're at the computer", async () => {
  for (const [idle, byItself, rings] of [
    ["4", true, 1],
    ["3000", true, 0],
    ["4", false, 0],
  ]) {
    const look = start();
    host.state.exec = async (_program, args) => ({
      code: 0,
      stdout: /LastInput|HIDIdle/.test(args.at(-1)) ? idle : "",
      stderr: "",
    });
    sayAway(true, LATER, byItself);
    look([one("a")]);
    await new Promise((done) => setImmediate(done)); // That one asks the computer too.
    sayAway(false, LATER);
    const before = host.sounds;
    look([one("a"), one("b")], LATER + 5000);
    await new Promise((done) => setImmediate(done));
    assert.equal(host.sounds - before, rings, `${idle} ${byItself}`);
  }
});

test("one that had rung under another key doesn't ring again after a reload", () => {
  const again = (from) => {
    const rings = new Rings(from);
    return (items, now) => {
      const before = host.sounds;
      rings.look(items, isSame, now);
      return host.sounds - before;
    };
  };
  const cases = [
    [[one("doc plan Approve", { path: "plan" })], [one("q7", { path: "plan", ask: 7 })]],
    [[one("board", { ask: 211 })], [one("board", { ask: 211 }), one("doc", { ask: 211 })], [one("doc", { ask: 211 })]],
  ];
  for (const looks of cases) {
    const look = start();
    look([]);
    assert.deepEqual(
      looks.map((items) => look(items)[0]),
      looks.map((_, i) => (i ? 0 : 1)),
    );
    const RELOAD = LATER + 5000,
      after = again(RELOAD);
    assert.equal(after(looks.at(-1), RELOAD + 1000), 0);
    assert.equal(after(looks.at(-1), RELOAD + 61_000), 0);
  }
});

test("the same question in a doc and then on the board rings once", () => {
  const look = start();
  assert.deepEqual(look([one("doc", { ask: 211 })]), [1, 1]);
  assert.deepEqual(look([one("doc", { ask: 211 }), one("board", { ask: 211 })]), [0, 0]);
});

test("a doc whose question comes in a moment later rings once, and one that asks something else later rings again", () => {
  const look = start(),
    doc = one("doc plan Approve", { path: "plan" });
  assert.deepEqual(look([doc]), [1, 1]);
  assert.deepEqual(look([one("q7", { path: "plan", ask: 7 })]), [0, 0], "the same one, now known to be a question");
  assert.deepEqual(look([]), [0, 0]);
  assert.deepEqual(look([one("doc plan Try it", { path: "plan" })]), [1, 1]);
  assert.deepEqual(look([one("doc plan Try it", { path: "plan" }), one("q8", { path: "plan", ask: 8 })]), [1, 1]);
});

test("it's quiet in the chat that asks, makes no sound with sounds off, and the system says nothing with Herdr in front", () => {
  const here = { platform: "macos", active: true };
  assert.deepEqual(start({ window: here, focused: { terminal: "hq" } })([one("a")]), [0, 0]);
  assert.deepEqual(
    start({ focused: { terminal: "hq" } })([one("a")]),
    [1, 1],
    "behind another app you don't see that chat",
  );
  assert.deepEqual(start({ focused: { terminal: "k2" } })([one("a")]), [1, 1]);
  assert.deepEqual(start({ settings: { sounds: { enabled: false } } })([one("a")]), [0, 1]);
  assert.deepEqual(start({ window: { platform: "macos", active: true } })([one("a")]), [1, 0]);
});
