// Run: node --test herdr-app/shared/slow-files.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { SLOW, SlowFiles } = await loadMod("../shared/slow-files.js"),
  { atMost } = await loadMod("../shared/at-most.js");
const MIN = 60_000,
  settle = () => new Promise((resolve) => setImmediate(resolve));

// Files whose reads end only when told to (`ends`), and a pause that takes its time off the clock at once.
function files(t) {
  t.mock.timers.enable({ apis: ["Date"], now: 1e12 });
  const under = [];
  host.reset({
    readTextFile: (path) => new Promise((is, no) => under.push({ path, is, no })),
  });
  const slow = new SlowFiles(),
    pause = async (ms) => {
      await settle();
      t.mock.timers.tick(ms);
    };
  const ends = (path, text) =>
    under
      .splice(
        under.findIndex((one) => one.path === path),
        1,
      )[0]
      .is(text);
  return {
    slow,
    under,
    ends,
    pause,
    read: (path) => {
      const load = slow.load(pause);
      return load.wait(load.ask(path));
    },
  };
}

test("a file that never opens is given up after a second and a half, and let be for ten minutes, then twenty", async (t) => {
  const { slow, under, read } = files(t),
    from = Date.now();
  assert.equal(await read("a.md"), SLOW);
  assert.equal(Date.now() - from, 1500);
  for (const minutes of [10, 20]) {
    t.mock.timers.tick(minutes * MIN - 1);
    assert.equal(await read("a.md"), SLOW);
    assert.equal(slow.holds("a.md"), true);
    t.mock.timers.tick(1);
    assert.equal(slow.holds("a.md"), false, "it may be asked for again");
    const many = under.length;
    assert.deepEqual(await Promise.all([read("a.md"), read("a.md")]), [SLOW, SLOW]);
    assert.equal(under.length, many + 1, "by one of the two");
  }
});

test("one that comes after all is read again at once, and no read of it counts as lost any more", async (t) => {
  const { slow, ends, read } = files(t);
  await Promise.all([read("a.md"), read("b.md")]);
  assert.deepEqual([...slow.lost.keys()], ["a.md", "b.md"]);
  ends("a.md", "late");
  await settle();
  assert.deepEqual([slow.holds("a.md"), slow.holds("b.md"), ...slow.lost.keys()], [false, true, "b.md"]);
  const again = read("a.md");
  ends("a.md", "now");
  assert.equal(await again, "now");
});

test("a computer that is only slow loses none: a file has as long as others still come", async (t) => {
  const { slow, ends } = files(t),
    names = ["a", "b", "c", "d"],
    load = slow.load((ms) => pause(ms)),
    asked = names.map((name) => load.ask(name));
  let paused = 0;
  // One comes each second, so the last has to wait for four.
  async function pause(ms) {
    t.mock.timers.tick(ms);
    if (++paused % 4 === 0) ends(names[paused / 4 - 1], "in");
    await settle();
  }
  for (const one of asked) assert.equal(await load.wait(one), "in");
});

test("a window that stood still for five seconds gives up no file that's in by its next step", async (t) => {
  const { slow, ends } = files(t);
  let paused = 0;
  const load = slow.load(async () => {
    if (paused++) ends("a", "in");
    else t.mock.timers.tick(5000);
    await settle();
  });
  assert.equal(await load.wait(load.ask("a")), "in");
});

test("a whole folder that doesn't open costs a few waits, keeps no place in the line, and stops at 300", async (t) => {
  const { slow, under, pause } = files(t),
    each = atMost(),
    load = slow.load(pause),
    asked = Array.from({ length: 500 }, (_, i) => load.ask(`${i}.md`, each)),
    from = Date.now();
  for (const one of asked) assert.equal(await load.wait(one), SLOW);
  assert.ok(under.length <= 400, `${under.length} under way`);
  assert.ok(Date.now() - from <= 5 * 1500, `${Date.now() - from}ms`);
  assert.equal(await load.wait(load.ask("other.md")), SLOW);
});

test("reads of one file that were under way together are one try", async (t) => {
  const { slow, read } = files(t);
  assert.deepEqual(await Promise.all([read("a.md"), read("a.md"), read("a.md")]), [SLOW, SLOW, SLOW]);
  t.mock.timers.tick(10 * MIN);
  assert.equal(slow.holds("a.md"), false);
});
