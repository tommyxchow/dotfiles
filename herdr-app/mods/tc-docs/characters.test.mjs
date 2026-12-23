// Tests for characters.js. Run: node --test herdr-app/mods/tc-docs/characters.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadMod } from "../../test/fake-host.mjs";

const { asleep, cheeredAt } = await loadMod("tc-docs/characters.js");
const NOW = new Date(2026, 11, 22, 12).getTime(), MINUTE = 60_000;

test("only an agent at rest falls asleep, after five minutes, and one whose work shipped counts from then", () => {
  assert.equal(asleep({ state: "idle", since: NOW - 6 * MINUTE }, NOW), true);
  assert.equal(asleep({ state: "idle", since: NOW - 4 * MINUTE }, NOW), false);
  for (const state of ["working", "blocked", "wrong", "waiting", "done"]) assert.equal(asleep({ state, since: NOW - 60 * MINUTE }, NOW), false, state);
  assert.equal(asleep({ state: "idle" }, NOW), false, "since when isn't known");
  assert.equal(asleep({ state: "shipped", since: NOW - 60 * MINUTE, finished: { at: NOW - MINUTE } }, NOW), false);
});

test("a hop is for its own job of three hours or more", () => {
  const shipped = (by, hours, at) => ({ kind: "shipped", by, at, took: { started: { at: at - hours * 60 * MINUTE }, live: { at } } });
  const entries = [shipped("nav", 1, NOW), shipped("export", 5, NOW - MINUTE), { kind: "shipped", by: "nav", at: NOW - 2 * MINUTE }, shipped("nav", 3, NOW - 9 * MINUTE)];
  assert.equal(cheeredAt(entries, "Nav"), NOW - 9 * MINUTE);
  assert.equal(cheeredAt(entries, "other"), null);
  assert.equal(cheeredAt([{ ...entries[3], at: NOW }], "nav"), NOW - 9 * MINUTE, "said again later, it's still the same job");
});
