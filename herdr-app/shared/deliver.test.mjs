import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { bothFailed, deliver, sendBoth } = await loadMod("../shared/deliver.js");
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

const NAV = { address: "t1", status: "idle" };
const both = async ({ since = 1, reply = ok, status = "idle", during = () => {} } = {}) => {
  const pressed = [];
  host.state.terminals = [{ ...NAV, status }];
  host.state.hc = async (args) => {
    pressed.push(args.slice(2));
    during();
    return reply;
  };
  await sendBoth("t1", since);
  return pressed.flat();
};
test("Send both now ends the draft on an empty line of its own, so what was held goes in right after it", async () => {
  host.reset({});
  // The last key has to be one herdr-core takes for a cleared box, with only a space before it on its line.
  assert.deepEqual(await both(), ["end", "ctrl+end", "ctrl+j", "ctrl+j", "space", "ctrl+u"]);
  assert.equal(bothFailed("t1", 1), null);
  assert.deepEqual(await both(), [], "a second press while the first is on its way types nothing more");
});
test("nothing that could answer a prompt is typed into a session with one, even one that comes up during the wait", async () => {
  host.reset({});
  assert.deepEqual(await both({ status: "blocked" }), []);
  assert.match(bothFailed("t1", 1), /waiting on a prompt/);
  const up = () => {
    host.state.terminals[0].status = "blocked";
  };
  assert.deepEqual(
    await both({ during: up }),
    ["end", "ctrl+end"],
    "and it can be pressed again after one that failed",
  );
  assert.match(bothFailed("t1", 1), /waiting on a prompt/);
});
test("a press that failed is told of the answer it was for, and not of one sent since", async () => {
  host.reset({});
  await both({ reply: { code: 1, stdout: "", stderr: '{"error":{"message":"t1 has finished"}}' } });
  assert.equal(bothFailed("t1", 1), "Couldn't send both: t1 has finished.");
  assert.equal(bothFailed("t1", Date.now() + 1), null);
});
