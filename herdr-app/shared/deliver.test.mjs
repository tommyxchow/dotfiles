import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { deliver } = await loadMod("../shared/deliver.js");
const after = async (said, ms) => {
  const calls = [];
  let now = Date.now();
  host.reset({
    exec: async () => {
      throw new Error("not this one");
    },
    hc: async (args, options) => {
      calls.push([args, options?.timeout ?? null]);
      if (options) {
        now += ms;
        if (said instanceof Error) throw said;
      }
      return said instanceof Error ? { code: 0, stdout: "", stderr: "" } : said;
    },
  });
  const { now: real } = Date;
  Date.now = () => now;
  try {
    await deliver("t1", "10b");
    return { calls };
  } catch (e) {
    return { calls, why: e.message };
  } finally {
    Date.now = real;
  }
};
const ok = { code: 0, stdout: "", stderr: "" },
  args = ["send", "t1", "10b"];

test("words held for longer than Herdr's own 30 seconds still go, once", async () => {
  assert.deepEqual(await after(ok, 61_000), { calls: [[args, 600_000]] });
});
test("what didn't go says why, and what was held to the end isn't tried again", async () => {
  assert.match(
    (await after({ code: 1, stdout: "", stderr: '{"error":{"kind":"blocked"}}' }, 10)).why,
    /waiting on a prompt/,
  );
  const { calls, why } = await after(new Error("too long"), 600_000);
  assert.equal(calls.length, 1);
  assert.match(why, /words of yours were waiting there/);
});
test("where hc isn't on the path Herdr's own is used", async () => {
  assert.deepEqual(await after(new Error("not found"), 5), {
    calls: [
      [args, 600_000],
      [args, null],
    ],
  });
});
