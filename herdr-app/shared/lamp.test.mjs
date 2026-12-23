import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, style } from "../test/fake-host.mjs";

const { theme } = await import("herdr"), { dress } = await import("./look.js"), { lamp, levelOf } = await import("./lamp.js");

test("more waiting is a stronger light, up to five", () => {
  const levels = [1, 2, 3, 4, 5, 6, 40].map(levelOf);
  assert.ok(levels.slice(1, 5).every((level, i) => level > levels[i])); assert.deepEqual(levels.slice(4), [1, 1, 1]);
  assert.equal(levelOf(0), levelOf(1));
});

test("each light is there before it's lit, so one can go as the other comes", () => {
  const drawn = (hue) => Object.fromEntries(findAll(lamp(dress(theme()), "l", { hue, x: 40, reach: 100 }), (one) => /^l-(needs|clear)$/.test(one.elementId)).map((one) => [one.elementId, style(one, "opacity")]));
  assert.deepEqual(drawn(null), { "l-needs": 0, "l-clear": 0 });
  const red = drawn("needs"), green = drawn("clear");
  assert.ok(red["l-needs"] > 0 && red["l-clear"] === 0 && green["l-needs"] === 0 && green["l-clear"] > 0);
});

test("red and green never mix: what comes waits for what goes, either way around", () => {
  const policy = (hue, flares) => Object.fromEntries(findAll(lamp(dress(theme()), "l", { hue, flares, x: 40, reach: 100 }), (one) => /^l-(needs|clear)$/.test(one.elementId)).map((one) => [one.elementId.slice(2), style(one, "transition")[1]]));
  for (const [hue, other] of [["needs", "clear"], ["clear", "needs"]]) for (const flares of [false, true]) { const its = policy(hue, flares); assert.ok(its[hue].delay > 0 && !its[other].delay && its[other].duration <= 400, `${hue} ${flares}`); }
});

test("what needs you with nothing to count is still lit", () => {
  const [red] = findAll(lamp(dress(theme()), "l", { hue: "needs", waiting: undefined, x: 40, reach: 100 }), (one) => one.elementId === "l-needs");
  assert.ok(style(red, "opacity") > 0);
});
