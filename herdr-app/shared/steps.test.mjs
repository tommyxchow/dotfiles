import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findAll, loadMod, style, theme } from "../test/fake-host.mjs";
import { STEPS, labelled, laterOf, stepsOf } from "./steps.js";

const { stateColor } = await loadMod("../shared/work-states.js");
const MARK = { done: "✓", now: "●", next: "○", skipped: "–" };
const drawn = (work) =>
  stepsOf(work)
    .map(({ at }) => MARK[at])
    .join("");

test("there are always five, and one nothing speaks for is skipped, never done", () => {
  assert.equal(drawn({ now: "plan" }), "●○––○");
  assert.equal(drawn({ now: "review", done: ["build"] }), "–✓●–○", "no plan file");
  assert.equal(drawn({ now: "review", done: ["plan", "build"], expected: ["uat"] }), "✓✓●○○");
  assert.equal(drawn({ now: "build", expected: ["review"] }), "–●○–○");
  assert.equal(drawn({ now: null, done: ["build"] }), "–✓––✓", "live, and nobody reviewed it");
  assert.equal(drawn({ now: null }), "––––✓", "all that's known is that it's live");
});

test("a one-off's small marks leave out what it skipped, with the rest in their places and no count", async () => {
  const { whereOf } = await loadMod("../shared/steps.js"),
    marks = async (work, options) => (await drawing(work, "working", 118, options)).marks,
    build = { now: "build", oneOff: true },
    own = await marks(build),
    whole = await marks({ now: "build" });
  assert.deepEqual(Object.keys(own).sort(), ["build", "shipped"]);
  for (const step of Object.keys(own)) assert.deepEqual(own[step], whole[step], step);
  assert.deepEqual(Object.keys(await marks({ now: "review", done: ["build"], oneOff: true })).sort(), [
    "build",
    "review",
    "shipped",
  ]);
  assert.equal(
    Object.keys(await marks(build, { large: true })).length,
    5,
    "the hover card and the table have them all",
  );
  const { pieces } = await drawing({ now: null, done: ["build"], oneOff: true }, null);
  assert.equal(pieces.length, 1, "one line, from Build to Shipped");
  assert.ok(pieces[0][0] > 0, "which starts at Build");
  assert.deepEqual(whereOf(stepsOf(build)), { name: "Build", count: "" });
  assert.equal(whereOf(stepsOf({ now: "build" })).count, "2 of 5");
});

test("a session's label says where it is, with the steps behind it, and ignores what isn't a step", () => {
  assert.deepEqual(labelled("review"), { now: "review", done: [] });
  assert.deepEqual(labelled("Plan, build,review"), { now: "review", done: ["plan", "build"] });
  for (const value of ["", undefined, "merge", "ship it"]) assert.equal(labelled(value), null);
  assert.deepEqual(
    ["ci", "plan,build,ci", "build,ci,review"].map(labelled),
    [
      { now: "shipped", done: [] },
      { now: "shipped", done: ["plan", "build"] },
      { now: "review", done: ["build"] },
    ],
    "from before CI was part of Shipped",
  );
  assert.deepEqual([laterOf("build", "review"), laterOf("review", "build")], ["review", "review"]);
});

test("HQ's status names the same five", () => {
  const status = readFileSync(new URL("../../plugins/tc/skills/hq/references/status.md", import.meta.url), "utf8");
  assert.match(status, new RegExp(`${STEPS.map(({ name }) => name).join("\\s+")}\\s+who has it`));
  assert.ok(status.includes("✓ done  ● now  ✗ failed  ○ not yet  – skipped"));
});

// The marks of a drawing by step, each as { left, wide, color }, and the pieces of its line as [from, to, color].
// Real colors, since the grays of a made-up theme all mix to the same one.
function realTheme(name) {
  const { ansi, colors } = JSON.parse(readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8"));
  return new Proxy(
    { ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors },
    { get: (all, key) => (key === "look" ? undefined : (all[key] ?? "#808080")) },
  );
}

async function drawing(work, now, room = 118, options) {
  const { stepLine } = await loadMod("../shared/steps-view.js"),
    { dress } = await loadMod("../shared/look.js"),
    t = dress(realTheme("flexoki-dark"));
  const line = stepLine(t, "nav", stepsOf(work), now, room, options),
    under = (id) => findAll(line, (n) => n.elementId?.startsWith(id));
  const marks = Object.fromEntries(
    under("step-nav-").map((n) => {
      const held = under("now-").find((one) => findAll(one, (inner) => inner.elementId === n.elementId).length) ?? n;
      return [
        n.elementId.slice(9),
        {
          left: style(held, "left"),
          wide: style(held, "size"),
          color: style(n, "bg") ?? style(n, "border_color"),
          icon: findAll(n, (one) => one.kind === "svg")[0]?.arg ?? null,
        },
      ];
    }),
  );
  const pieces = [...under("fill-"), ...under("ahead-")].map((n) => {
    const from = style(n, "left"),
      right = style(n, "right");
    return [from, right === undefined ? from + style(n, "w") : room - right, style(n, "bg")];
  });
  return { t, line, marks, pieces };
}

const CI = Object.fromEntries(
  ["passed", "running", "failed", "stopped", "unrun"].map((state) => [state, { state, says: state, url: "u" }]),
);
test("what CI came to is the mark on Shipped, with a shape for each, and only a failure is loud", async () => {
  const last = async (state, large) => {
    const { line, t } = await drawing(
        { now: null, done: ["build", "review"], ci: CI[state] },
        null,
        large ? 316 : 118,
        { large },
      ),
      mark = findAll(line, (n) => n.elementId === "step-nav-shipped")[0],
      [icon] = findAll(mark, (n) => n.kind === "svg");
    return {
      t,
      icon: icon.arg.split("/").at(-1),
      color: large && state !== "running" ? style(mark, "bg") : style(icon, "text_color"),
    };
  };
  const shapes = {
    passed: "check-bold.svg",
    running: "circle-dashed.svg",
    failed: "x-bold.svg",
    stopped: "x-bold.svg",
    unrun: "minus.svg",
  };
  for (const large of [false, true])
    for (const [state, shape] of Object.entries(shapes)) {
      const { t, icon, color } = await last(state, large);
      assert.equal(icon, shape, state);
      assert.equal(color === stateColor(t, "wrong"), ["failed", "stopped"].includes(state), `${state} is ${color}`);
    }
  const { t, pieces } = await drawing({ now: null, done: ["build", "review"], ci: CI.failed }, null);
  assert.deepEqual(
    [...new Set(pieces.map(([, , color]) => color))],
    [t.finished],
    "it shipped all the same, so its line is one full green",
  );
});

test("before the work is live only a CI that failed is on Shipped, whatever step the work is at", async () => {
  const at = async (state) => {
    const { t, marks, line } = await drawing({ now: "review", done: ["build"], ci: CI[state] }, "wrong");
    return {
      t,
      last: findAll(line, (n) => n.elementId === "step-nav-shipped" && findAll(n, (one) => one.kind === "svg").length)
        .length,
      ring: marks.review,
    };
  };
  assert.deepEqual(
    [(await at("passed")).last, (await at("running")).last, (await at("failed")).last],
    [0, 0, 1],
    "a check there would read as shipped",
  );
  const { t, ring } = await at("failed");
  assert.deepEqual(
    [ring.icon, ring.color === stateColor(t, "wrong")],
    [null, false],
    "one × is enough, on what went wrong",
  );
});

test("work that shipped and then went back a step shows where it is now, not a finished green line", async () => {
  const { t, marks, pieces } = await drawing({ now: "review", done: ["build", "shipped"] }, "working");
  assert.equal(marks.review.color, stateColor(t, "working"));
  assert.notEqual(marks.build.color, t.finished);
  assert.equal(pieces.at(-1)[2], t.look.steps.ahead);
});
