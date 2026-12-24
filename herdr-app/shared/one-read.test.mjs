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
