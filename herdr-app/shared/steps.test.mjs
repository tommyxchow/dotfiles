import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findAll, loadMod, style, text, theme } from "../test/fake-host.mjs";
import { STEPS, labelled, gapsOf, laterOf, stepsOf, whereOf } from "./steps.js";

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

test("where the work is says the step and which of the six it is, and live work has no count", () => {
  assert.deepEqual(whereOf(stepsOf({ now: "review", done: ["build"] })), { name: "Review", count: "4 of 6" }, "a skipped step still counts, as its piece does");
  assert.deepEqual(whereOf(stepsOf({ now: "plan" })), { name: "Plan", count: "1 of 6" });
  assert.deepEqual(whereOf(stepsOf({ now: "shipped", done: ["build"] })), { name: "To ship", count: "" }, "not live yet, so nothing says all six are done");
  assert.deepEqual(whereOf(stepsOf({ now: null })), { name: "Shipped", count: "" });
});

test("a status reads without color: the step and its count, or the state's name where no step is known", async () => {
  const { statusWords } = await loadMod("../shared/steps-view.js"), { dress } = await loadMod("../shared/look.js"), t = dress(theme());
  const says = (state, steps = null) => text(statusWords(t, "nav", { state, steps })), marks = (state) => findAll(statusWords(t, "nav", { state, steps: null }), (n) => n.kind === "svg").length;
  assert.equal(says("blocked", stepsOf({ now: "review" })), "Review4 of 6");
  assert.deepEqual(["blocked", "wrong", "working", "waiting", "done", "shipped", "idle"].map((state) => says(state)), ["Needs you", "Went wrong", "Working", "Waiting", "Finished", "Shipped", "Idle"]);
  assert.deepEqual([marks("wrong"), marks("idle")], [1, 0]);
  const live = stepsOf({ done: ["build", "shipped"] });
  assert.deepEqual(["working", "blocked", "waiting", "shipped"].map((state) => says(state, live)), ["Working", "Needs you", "Waiting", "Shipped"], "one at it again after it shipped");
});

test("a status fits the room it asks for, whichever words it has", async () => {
  const { STATUS_PX } = await loadMod("../shared/steps-view.js"), { textPx } = await loadMod("../shared/lines.js"), { figuresPx } = await loadMod("../shared/figures.js"), { stateName } = await loadMod("../shared/work-states.js");
  for (const { id } of STEPS) { const { name, count } = whereOf(stepsOf({ now: id })); assert.ok(14 + 4 + textPx(name, 13) + 4 + figuresPx(count, 13) <= STATUS_PX, `${name} ${count}`); }
  for (const id of ["blocked", "wrong", "working", "waiting", "done", "idle"]) assert.ok(14 + 4 + textPx(stateName(id), 13) <= STATUS_PX, id);
});
