import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

// A mod's own copy of the file, over state that counts how often it's copied out.
async function counting(state) {
  let copies = 0;
  host.reset({ shared: new Proxy(state, { get: (all, key) => { copies++; return structuredClone(all[key]); } }) });
  return { ...(await loadMod("../shared/one-read.js")), state, copies: () => copies };
}

test("a stretch of work copies each value out once, and the next one sees what changed between them", async () => {
  const { read, oneRead, state, copies } = await counting({ a: { n: 1 } });
  oneRead(() => { read("a"); oneRead(() => read("a")); assert.equal(read("a").n, 1); });
  assert.equal(copies(), 1);
  state.a = { n: 2 };
  assert.equal(oneRead(() => read("a").n), 2);
  assert.equal(read("a").n, 2);
});

test("it sees its own writes, and one that fails leaves nothing held", async () => {
  const { read, write, oneRead, state } = await counting({ a: { n: 1 } });
  oneRead(() => { read("a"); write("a", { n: 2 }); assert.equal(read("a").n, 2); });
  assert.throws(() => oneRead(() => { read("a"); throw new Error("no"); }), /no/);
  state.a = { n: 3 };
  assert.equal(read("a").n, 3);
});
