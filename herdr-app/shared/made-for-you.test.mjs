// What was decided for you, as Today and Activity count it. Run: node --test herdr-app/shared/made-for-you.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { keepMade, madeOn } = await loadMod("../shared/made-for-you.js");
const NOON = new Date(2026, 11, 26, 12).getTime(),
  DAY = 86_400_000,
  one = (id, more = {}) => ({
    id: String(id),
    title: `Which ${id}?`,
    says: "A: this",
    path: null,
    board: `b${id}`,
    project: "dotfiles",
    ...more,
  }),
  ids = (now) => madeOn(now)?.made.map(({ id }) => id);

test("each counts on the day it was first seen, also once it's off the list, and one from before anything was kept on none", () => {
  host.reset({});
  assert.equal(madeOn(NOON), null, "the sidebar hasn't said yet");
  keepMade([one(938)], { now: NOON - DAY });
  assert.deepEqual([ids(NOON - DAY), ids(NOON)], [[], []], "nobody knows when that one was");
  keepMade([one(938), one(942)], { now: NOON, yours: 19 });
  keepMade([one(938), one(942, { title: "Said another way?" }), one(945)], { now: NOON + 1000, yours: 20 });
  assert.deepEqual(ids(NOON), ["945", "942"], "the newest first, and one that's worded anew once");
  assert.equal(madeOn(NOON).made[1].title, "Said another way?");
  assert.equal(madeOn(NOON).yours, 20);
  keepMade([one(945)], { now: NOON + 2000, yours: 20 });
  assert.deepEqual(ids(NOON), ["945", "942"], "HQ took it off its list");
  assert.ok(madeOn(NOON).made[1].gone);
  keepMade([one(942), one(945)], { now: NOON + 3000 });
  assert.equal(madeOn(NOON).made[1].gone, undefined, "and put it back");
  assert.deepEqual([ids(NOON + DAY), madeOn(NOON + DAY).yours], [[], 0], "the next day starts with none");
  const since = (from) => madeOn(NOON + DAY, from).made.map(({ id }) => id);
  assert.deepEqual(since(NOON - 1000), ["945", "942"], "but away since the evening before, you hear of those too");
  assert.deepEqual(since(NOON + 500), ["945"]);
});

test("one you answered since is yours, and one that's long gone isn't kept", () => {
  host.reset({});
  keepMade([], { now: NOON });
  keepMade([one(1), one(2)], { now: NOON });
  keepMade([one(2)], { now: NOON + 1000, isYours: ({ id }) => id === "1" });
  assert.deepEqual(ids(NOON), ["2"]);
  keepMade([one(1), one(2)], { now: NOON + DAY });
  assert.deepEqual(
    [ids(NOON), ids(NOON + DAY)],
    [["2", "1"], []],
    "one that's asked again is of the day it was, for you",
  );
  keepMade([], { now: NOON + 2000 });
  keepMade([], { now: NOON + 10 * DAY });
  assert.deepEqual(ids(NOON), []);
});

test("one whose doc or project is known later is the same one, and one with other words isn't", () => {
  host.reset({});
  keepMade([one(1, { project: null })], { now: NOON - DAY });
  keepMade([one(1), one(2)], { now: NOON });
  keepMade([one(1, { path: "/docs/a.md" }), one(2, { path: "/docs/b.md" })], { now: NOON + 1000 });
  assert.deepEqual(ids(NOON), ["2"], "neither twice nor new");
  keepMade([one(1), one(2)], { now: NOON + 2000 });
  assert.deepEqual(ids(NOON), ["2"], "nor with its doc gone for a moment");
  keepMade([one(2, { path: "/docs/c.md", title: "Another?" })], { now: NOON + 3000 });
  assert.equal(ids(NOON).length, 2);
});

test("it starts once all there is was read, so those that come in a moment later aren't all of today", () => {
  host.reset({});
  keepMade([], { now: NOON, isWhole: false });
  assert.equal(madeOn(NOON), null);
  keepMade([one(1)], { now: NOON + 1000 });
  assert.deepEqual(ids(NOON), []);
  keepMade([one(1), one(2)], { now: NOON + 2000, isWhole: false });
  assert.deepEqual(ids(NOON), ["2"], "once it began, a new one counts at once");
});
