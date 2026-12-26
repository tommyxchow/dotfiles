import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

// A mod's own copy of the file, over state that counts how often it's copied out.
async function counting(state) {
  let copies = 0;
  host.reset({
    shared: new Proxy(state, {
      get: (all, key) => {
        copies++;
        return structuredClone(all[key]);
      },
    }),
  });
  return { ...(await loadMod("../shared/one-read.js")), state, copies: () => copies };
}

test("it sees its own writes, and one that fails leaves nothing held", async () => {
  const { read, write, oneRead, state } = await counting({ a: { n: 1 } });
  oneRead(() => {
    read("a");
    write("a", { n: 2 });
    assert.equal(read("a").n, 2);
  });
  assert.throws(
    () =>
      oneRead(() => {
        read("a");
        throw new Error("no");
      }),
    /no/,
  );
  state.a = { n: 3 };
  assert.equal(read("a").n, 3);
});

test("a stretch Herdr cut off leaves nothing read for a click after it", async (t) => {
  const { read, write, oneRead, state } = await counting({ a: 1 });
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  // Herdr runs nothing more of a draw it cuts off, at about 50ms, so its reads are over before that.
  oneRead(() => {
    read("a");
    state.a = 2;
    t.mock.timers.tick(39);
    assert.equal(read("a"), 1);
    t.mock.timers.tick(1);
    assert.equal(read("a"), 2);
    oneRead(() => {
      read("a");
      write("a", 3);
      assert.equal(read("a"), 3, "and the next draw begins its own");
    });
  });
});

test("a draw that goes on too long still copies once what no press changes, and the next one afresh", async (t) => {
  const { read, readSteady, inDraw, state, copies } = await counting({ a: 1, projects: 1 });
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  inDraw(() => {
    for (let i = 0; i < 20; i++) {
      readSteady("projects");
      t.mock.timers.tick(10);
    }
    assert.equal(copies(), 1);
    state.a = 2;
    assert.equal(read("a"), 2, "what a press can change is read afresh by then");
  });
  state.projects = 2;
  assert.equal(readSteady("projects"), 2);
  inDraw(() => assert.equal(readSteady("projects"), 2));
});

test("a slow draw's rows ask for their projects from one copy, also after a list that was gone through in one reading", async (t) => {
  const { projectOf, here, PROJECTS } = await import("./projects.js"),
    { inDraw } = await import("./one-read.js"), // The copy that projects.js has.
    { copies } = await counting({
      [PROJECTS]: { active: ["shop", "blog"], of: { t1: "shop" }, names: {}, spaces: {} },
    });
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  inDraw(() => {
    projectOf({ address: "t1" });
    t.mock.timers.tick(45);
    here(["t1"], (address) => projectOf({ address }));
    const before = copies();
    for (let i = 0; i < 20; i++) assert.equal(projectOf({ address: "t1" }), "shop");
    assert.equal(copies(), before);
  });
});

test("a timer's longer stretch still copies each thing once, and ends before Herdr would cut it off", async (t) => {
  const { read, oneRead, TIMER, copies } = await counting({ a: 1 });
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  oneRead(() => {
    read("a");
    t.mock.timers.tick(TIMER - 1);
    read("a");
    assert.equal(copies(), 1);
    t.mock.timers.tick(1);
    read("a");
    assert.equal(copies(), 2);
  }, TIMER);
  assert.ok(TIMER < 500);
});

test("a draw asks Herdr for a list once, and a press, a timer or the next draw has it as it is then", async (t) => {
  let asked = 0;
  host.reset();
  Object.defineProperty(host.state, "terminals", {
    get() {
      asked++;
      return [{ address: "t1" }];
    },
  });
  const { inDraw, oneRead, terminals } = await loadMod("../shared/one-read.js");
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const times = (work) => {
    asked = 0;
    work(() => (terminals(), terminals()));
    return asked;
  };
  assert.deepEqual([times(inDraw), times((twice) => twice()), times(oneRead), times(inDraw)], [1, 2, 2, 1]);
  // Cut off, a draw never says it's over, which here is one that nothing comes back from.
  let went;
  inDraw(() => {
    terminals();
    t.mock.timers.tick(41);
    went = times(oneRead);
  });
  assert.equal(went, 2);
});

test("what several parts of a draw each work out is worked out once for it, and afresh anywhere else", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 }); // A draw that takes too long counts as cut off.
  host.reset();
  const { inDraw, oneRead, onceADraw } = await loadMod("../shared/one-read.js"),
    key = {};
  let made = 0;
  const ask = () => onceADraw(key, () => ++made);
  assert.deepEqual([inDraw(() => [ask(), ask()]), inDraw(ask), ask(), oneRead(ask)], [[1, 1], 2, 3, 4]);
});

test("a copy of what's shared serves every panel until that is written, or for half a minute", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  delete globalThis.tcWrote; // A fresh engine.
  let copied = 0;
  const all = { "tc.a": { n: 1 }, "tc.b": { n: 1 }, layout: "tc" };
  const start = async () => {
    host.reset({
      copies: true,
      shared: new Proxy(all, { get: (all, key) => (copied++, structuredClone(all[key])) }),
    });
    return loadMod("../shared/one-read.js");
  };
  const one = await start(),
    other = await start(),
    times = (work) => {
      copied = 0;
      work();
      return copied;
    };
  one.write("tc.a", { n: 2 });
  const looks = () => {
    for (const { read, oneRead, inDraw } of [one, other]) {
      assert.equal(read("tc.a").n, all["tc.a"].n);
      oneRead(() => assert.equal(read("tc.a").n, all["tc.a"].n));
      inDraw(() => assert.equal(read("tc.a").n, all["tc.a"].n));
    }
  };
  assert.equal(times(looks), 1);
  // A write of it anywhere, and the next look has it, also in the middle of a stretch. One of something else is nothing to it.
  other.write("tc.a", { n: 3 });
  assert.equal(times(looks), 1);
  one.setShared("tc.b", { n: 2 });
  assert.equal(times(looks), 0);
  assert.equal(other.read("tc.b").n, 2);
  one.oneRead(() => {
    one.read("tc.a");
    one.write("tc.a", { n: 4 });
    assert.equal(one.read("tc.a").n, 4);
  });
  // One by the code from before an update, which only counts them.
  all["tc.a"] = { n: 5 };
  globalThis.tcWrote.times++;
  assert.equal(times(looks), 1);
  // One that nobody counted, as another engine closes in this one's first minute, and one later.
  all["tc.a"] = { n: 7 };
  t.mock.timers.tick(2000);
  assert.equal(times(looks), 1);
  t.mock.timers.tick(60_000);
  assert.equal(times(looks), 1);
  t.mock.timers.tick(29_000);
  assert.equal(times(looks), 0);
  all["tc.a"] = { n: 8 };
  t.mock.timers.tick(1000);
  assert.equal(times(looks), 1);
  // A clock that was set back.
  all["tc.a"] = { n: 6 };
  t.mock.timers.setTime(0);
  assert.equal(times(looks), 1);
  // What Herdr writes by itself is asked for each time.
  one.read("layout");
  all.layout = "wide";
  assert.equal(one.read("layout"), "wide");
});
