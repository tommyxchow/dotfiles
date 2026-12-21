import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findAll, loadMod, style, theme } from "../test/fake-host.mjs";
import { STEPS, labelled, gapsOf, laterOf, stepsOf } from "./steps.js";

const MARK = { done: "✓", now: "●", next: "○", skipped: "–" };
const drawn = (work) => stepsOf(work).map(({ at }) => MARK[at]).join("");

test("there are always six, and one nothing speaks for is skipped, never done", () => {
  assert.equal(drawn({ now: "plan" }), "●○○––○");
  assert.equal(drawn({ now: "ci", done: ["build"] }), "–✓●––○", "no plan file");
  assert.equal(drawn({ now: "review", done: ["plan", "build", "ci"], expected: ["review"] }), "✓✓✓●–○");
  assert.equal(drawn({ now: "ci", done: ["build"], expected: ["review"] }), "–✓●○–○");
  assert.equal(drawn({ now: null, done: ["build", "ci"] }), "–✓✓––✓", "live, and nobody reviewed it");
  assert.equal(drawn({ now: null }), "–––––✓", "all that's known is that it's live");
});

test("each hollow one says why, and one still ahead only that it isn't planned", () => {
  const passed = gapsOf(stepsOf({ now: null }));
  assert.equal(new Set(passed).size, 5);
  for (const words of passed) assert.match(words, /^\w+ skipped: \w/);
  assert.deepEqual(gapsOf(stepsOf({ now: "ci", done: ["build"] })), ["Plan skipped: no plan file", "No review or UAT planned"]);
  assert.deepEqual(gapsOf(stepsOf({ now: "ci", done: ["plan", "build"], expected: ["review"] })), ["No UAT planned"]);
  assert.deepEqual(gapsOf(stepsOf({ now: "ci", done: ["plan", "build"], expected: ["review", "uat"] })), []);
});

test("a session's label says where it is, with the steps behind it, and ignores what isn't a step", () => {
  assert.deepEqual(labelled("review"), { now: "review", done: [] });
  assert.deepEqual(labelled("Plan, build,review"), { now: "review", done: ["plan", "build"] });
  for (const value of ["", undefined, "merge", "ship it"]) assert.equal(labelled(value), null);
  assert.deepEqual([laterOf("build", "review"), laterOf("review", "build")], ["review", "review"]);
});

test("HQ's status names the same six", () => {
  const status = readFileSync(new URL("../../plugins/tc/skills/hq/references/status.md", import.meta.url), "utf8");
  assert.match(status, new RegExp(`${STEPS.map(({ name }) => name).join("\\s+")}\\s+who has it`));
  assert.ok(status.includes("✓ done  ● now  ✗ failed  ○ not yet  – skipped"));
});

test("the bar's six pieces are one size, and only the color says which one it's at", async () => {
  const { stepBar } = await loadMod("../shared/steps-view.js"), { dress } = await loadMod("../shared/look.js"), t = dress(theme());
  const bar = stepBar(t, "nav", stepsOf({ now: "ci", done: ["plan", "build"] }), "#f00"), pieces = findAll(bar, (n) => /^step-nav-/.test(n.elementId ?? "")), sizes = new Set([...pieces, ...findAll(bar, (n) => /^cell-nav-/.test(n.elementId ?? ""))].map((n) => style(n, "h")));
  assert.deepEqual([pieces.length, sizes.size], [6, 1]);
  assert.deepEqual(pieces.filter((n) => style(n, "bg") === "#f00").map((n) => n.elementId), ["step-nav-ci"]);
});
