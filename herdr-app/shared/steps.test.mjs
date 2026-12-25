import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findAll, loadMod, style, theme } from "../test/fake-host.mjs";
import { STEPS, labelled, laterOf, stepsOf } from "./steps.js";

const { stateColor, stepState } = await loadMod("../shared/work-states.js");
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
  assert.deepEqual(whereOf(stepsOf(build)), { name: "Build", isOn: true });
  assert.equal(whereOf(stepsOf({ now: "build" })).isOn, true);
  assert.equal(
    whereOf(stepsOf({ now: "shipped", done: ["build"] })).isOn,
    false,
    "going out, it says since when that is",
  );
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
  const { ansi, colors, background } = JSON.parse(
    readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8"),
  );
  return new Proxy(
    { background, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors },
    { get: (all, key) => (key === "look" ? undefined : (all[key] ?? "#808080")) },
  );
}

async function drawing(work, now, room = 118, options) {
  const { stepLine } = await loadMod("../shared/steps-view.js"),
    { dress } = await loadMod("../shared/look.js"),
    t = dress(realTheme("tidy-dark"));
  const line = stepLine(t, "nav", stepsOf(work), now, room, options),
    under = (id) => findAll(line, (n) => n.elementId?.startsWith(id));
  // The check waiting under the ring isn't seen yet.
  const marks = Object.fromEntries(
    [...under("step-nav-").filter((n) => style(n, "opacity") !== 0), ...under("here-nav-")].map((n) => {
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
      color: state !== "running" ? style(mark, "bg") : style(icon, "text_color"),
    };
  };
  const shapes = {
    passed: "check-bold.svg",
    running: "circle-dashed.svg",
    failed: "x-bold.svg",
    stopped: "x-bold.svg",
    unrun: "minus-bold.svg",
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

// The light on a drawing, as { from, to, wheel }, in px along the line, or null.
async function lightOf(work, now, options, room = 118) {
  const { line } = await drawing(work, now, room, options),
    [slot] = findAll(line, (n) => n.elementId?.startsWith("light-"));
  if (!slot) return null;
  const [wheel] = findAll(slot, (n) => n.kind === "svg");
  return { from: style(slot, "left"), to: style(slot, "left") + style(slot, "w"), wheel, slot };
}

test("only a session that works has the light on its steps, and a step it's stuck on, waits at or shipped has none", async () => {
  assert.deepEqual(
    ["working", "waiting", "blocked", "wrong", null].map((status) => stepState(status, status === "wrong")),
    ["working", "waiting", "blocked", "wrong", null],
  );
  assert.equal(stateColor({ working: "#fa0" }, "waiting"), "#fa0", "waiting looks as it did, and holds still");
  const work = { now: "review", done: ["plan", "build"] };
  for (const large of [false, true]) {
    assert.ok(await lightOf(work, "working", { large }));
    for (const now of ["waiting", "blocked", "wrong", null])
      assert.equal(await lightOf(work, now, { large }), null, now);
  }
  assert.equal(await lightOf({ now: null, done: ["build"] }, "working"), null, "shipped");
  assert.equal(await lightOf(work, "working", { light: false }), null, "a list draws it over the row instead");
});

test("the light goes from the ring to the next mark that shows, and on the last step it comes in to the ring", async () => {
  const at = async (work, options) => {
    const { from, to } = await lightOf(work, "working", options);
    return [from, to];
  };
  // The marks stand 27px apart in 118, the ring is 10px wide, a dot ahead 4 and one behind 6.
  assert.deepEqual(await at({ now: "build", done: ["plan"], expected: ["review"] }), [37, 57]);
  assert.deepEqual(await at({ now: "build", oneOff: true }), [37, 111], "past the steps a one-off leaves out");
  assert.deepEqual(await at({ now: "shipped", done: ["plan", "build", "review", "uat"] }), [89, 108]);
  assert.deepEqual(await at({ now: "shipped", done: ["build"], oneOff: true }), [35, 108]);
  assert.equal(
    await lightOf({ now: "shipped", oneOff: true }, "working"),
    null,
    "no mark behind it, so no line to run on",
  );
  // It stops at the edge of a bigger mark ahead, since it's drawn over all else: a CI that failed is 12px, one that's done 6.
  assert.deepEqual(await at({ now: "review", done: ["build"], oneOff: true, ci: CI.failed }), [64, 107]);
  assert.deepEqual(await at({ now: "build", done: ["plan", "review"] }), [37, 56]);
});

test("every light turns by one clock and is in its slot for the same share of a turn, on a short stretch and a long one", async () => {
  const all = await Promise.all([
    lightOf({ now: "build" }, "working", {}, 70),
    lightOf({ now: "build" }, "working", {}, 118),
    lightOf({ now: "build", oneOff: true }, "working", {}, 118),
    lightOf({ now: "build" }, "working", { large: true }, 310),
  ]);
  assert.equal(new Set(all.map(({ wheel }) => style(wheel, "spin"))).size, 1);
  for (const { from, to, wheel, slot } of all) {
    const size = style(wheel, "size"),
      middle = style(wheel, "left") + size / 2;
    assert.ok(style(slot, "overflow_hidden"), "or the rest of the wheel shows");
    assert.ok(Math.abs(middle - (to - from) / 2) < 0.01, "the wheel is under the middle of its slot");
    assert.ok(Math.abs(size / (to - from) - 2.94) < 0.13, `${size} for ${to - from}`);
  }
});

test("the light stands out from the line it runs on, in every theme, on the last step too", async () => {
  const { dress } = await loadMod("../shared/look.js"),
    { stepLine } = await loadMod("../shared/steps-view.js"),
    bright = (color) =>
      [0.2126, 0.7152, 0.0722].reduce((sum, part, i) => {
        const c = parseInt(color.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
        return sum + part * (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      }, 0.05);
  for (const name of ["tidy-dark", "tidy-light"])
    for (const [now, under] of [
      ["build", "ahead"],
      ["shipped", "done"],
    ]) {
      const t = dress(realTheme(name)),
        line = stepLine(t, "nav", stepsOf({ now, done: ["plan"] }), "working"),
        [slot] = findAll(line, (n) => n.elementId?.startsWith("light-")),
        [low, high] = [style(findAll(slot, (n) => n.kind === "svg")[0], "text_color"), t.look.steps[under]]
          .map(bright)
          .sort((a, b) => a - b);
      assert.ok(high / low > 1.8, `${name}, ${under}: ${(high / low).toFixed(2)}`);
    }
});

test("with less motion asked for, the light is gone and the rest of the drawing is the same", async () => {
  const { setStill } = await import("./motion.js"),
    work = { now: "review", done: ["plan", "build"] },
    { marks } = await drawing(work, "working");
  setStill(true);
  try {
    assert.equal(await lightOf(work, "working"), null);
    assert.deepEqual((await drawing(work, "working")).marks, marks);
  } finally {
    setStill(false);
  }
});

test("a step that's done has its check before the ring moves on, and the light comes back once the ring is there", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1e12 });
  const { stepLine } = await loadMod("../shared/steps-view.js"),
    { Motion } = await import("./motion.js"), // The same one the drawing has.
    { dress } = await loadMod("../shared/look.js"),
    motion = new Motion(),
    timers = [],
    cx = { timer: { after: (ms, fn) => timers.push([ms, fn]) }, spawn() {}, notify: () => draws++ };
  let draws = 0;
  motion.back = motion.seenAt = Date.now() - 60_000; // On screen for a while.
  const draw = (now, done, state = "working") => {
    const line = stepLine(motion.on(dress(realTheme("tidy-dark")), cx), "nav", stepsOf({ now, done }), state),
      one = (id) => findAll(line, (n) => n.elementId === id)[0];
    return {
      check: one("step-nav-build"),
      next: one("step-nav-review"),
      ring: one("now-70-nav"),
      light: one("light-70-nav"),
    };
  };
  const policy = (n, side) => n.calls.find(([name, [on]]) => name === "transition" && on === side)?.[1][1];
  const before = draw("build", ["plan"]);
  assert.equal(style(before.check, "opacity"), 0, "there already, since only what was there can fade in");
  assert.ok(policy(before.check, "opacity"));
  assert.ok(before.light);
  const after = draw("review", ["plan", "build"]);
  assert.equal(style(after.check, "opacity"), 1);
  assert.ok(!policy(after.check, "opacity").delay, "the check comes at once");
  assert.ok(policy(after.ring, "left").delay > 0, "and the ring waits for it");
  assert.equal(after.light, undefined);
  assert.ok(policy(before.next, "opacity"));
  assert.equal(style(after.next, "size"), style(before.next, "size"), "the dot it comes to stays as it was");
  assert.ok(policy(after.next, "opacity").delay > policy(after.ring, "left").delay, "until the ring gets there");
  draw("review", ["plan", "build"]);
  const long = policy(after.ring, "left").delay + policy(after.ring, "left").duration,
    again = timers.splice(0).filter(([ms]) => ms >= long);
  assert.equal(again.length, 1, "asked for once, however often it's drawn meanwhile");
  t.mock.timers.tick(again[0][0]);
  again[0][1](cx);
  assert.equal(draws, 1);
  assert.ok(draw("review", ["plan", "build"]).light, "back once the ring is there");
  assert.equal(timers.filter(([ms]) => ms >= long).length, 0, "and nothing goes on drawing");
  // Stuck, and then at work on the next step at once: the light still lets the ring get there.
  draw("review", ["plan", "build"], "blocked");
  assert.equal(draw("uat", ["plan", "build", "review"]).light, undefined);
});

test("the light on the steps stands still in a view within a panel, as the ring does", async () => {
  const { stepLine } = await loadMod("../shared/steps-view.js"),
    { dress } = await loadMod("../shared/look.js");
  const turns = (motion) =>
    findAll(
      stepLine(
        dress({ ...realTheme("tidy-dark"), motion }),
        "nav",
        stepsOf({ now: "build", done: ["plan"] }),
        "working",
      ),
      (one) => style(one, "spin"),
    ).length;
  assert.equal(turns({}), 1);
  assert.equal(turns({ own: { list: {} } }), 0);
});
