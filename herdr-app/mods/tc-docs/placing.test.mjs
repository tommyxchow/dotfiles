// When the older docs' projects are looked up, and what a page keeps of it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

const { findPlaces, isDue } = await loadMod("tc-docs/placing.js");
const NOW = 1_800_000_000_000,
  MINUTE = 60_000,
  DAY = 86_400_000;
const none = () => false;

test("the docs are looked up once a day, and sooner once one without a project was saved", async () => {
  host.reset({ exec: async () => ({ code: 0, stdout: '{"c:/docs/a.md":"shop"}', stderr: "" }) });
  assert.ok(isDue([], none, NOW));
  assert.deepEqual(await findPlaces(NOW), [["c:/docs/a.md", "shop"]]);
  const saved = [{ at: NOW + MINUTE }];
  assert.ok(!isDue(saved, none, NOW + 5 * MINUTE), "not at each save");
  assert.ok(isDue(saved, none, NOW + 11 * MINUTE));
  assert.ok(!isDue(saved, () => true, NOW + 11 * MINUTE));
  assert.ok(!isDue([{ at: NOW - MINUTE }], none, NOW + 11 * MINUTE), "nothing new to go by");
  assert.ok(isDue([], none, NOW + DAY));
  assert.ok(isDue([], none, NOW - DAY), "the clock was set back");
});

test("a look cut off by a restart is tried again in ten minutes", () => {
  host.reset({ exec: () => new Promise(() => {}) });
  void findPlaces(NOW);
  assert.ok(!isDue([], none, NOW + 9 * MINUTE));
  assert.ok(isDue([], none, NOW + 11 * MINUTE));
});

test("a look that fails is tried again in ten minutes", async () => {
  host.reset({ exec: async () => ({ code: 1, stdout: "", stderr: "no node" }) });
  assert.equal(await findPlaces(NOW), null);
  assert.ok(!isDue([], none, NOW + 9 * MINUTE));
  assert.ok(isDue([], none, NOW + 11 * MINUTE));
  const unplaced = [{ at: NOW - 180 * MINUTE }, { at: NOW + MINUTE }];
  assert.ok(!isDue(unplaced, none, NOW + 9 * MINUTE), "not at once for a doc saved since");
  host.reset({ exec: async () => ({ code: 0, stdout: "{}", stderr: "" }) });
  await findPlaces(NOW + 11 * MINUTE);
  assert.ok(!isDue([], none, NOW + 30 * MINUTE), "one that works ends that");
});
