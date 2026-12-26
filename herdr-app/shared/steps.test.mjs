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
  // One that works has the ring that turns in its place.
  for (const n of under("turns-")) {
    const [ring] = findAll(n, (one) => one.kind === "svg"),
      wide = style(findAll(n, (one) => style(one, "size"))[0], "size");
    marks[work.now] = { left: style(n, "left"), wide, color: style(ring, "text_color"), icon: null };
  }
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

// The ring that turns on a drawing, as { left, wide }, and the plain one, or null for one that isn't there.
async function ringsOf(work, now, options, room = 118) {
  const { line } = await drawing(work, now, room, options),
    [turns] = findAll(line, (n) => n.elementId?.startsWith("turns-")),
    [plain] = findAll(line, (n) => n.elementId?.startsWith("now-"));
  if (turns) assert.equal(findAll(turns, (n) => style(n, "spin")).length, 1);
  return {
    turns: turns
      ? { left: style(turns, "left"), wide: style(findAll(turns, (n) => style(n, "size"))[0], "size") }
      : null,
    plain: plain ? { left: style(plain, "left"), wide: style(plain, "size") } : null,
  };
}

test("the ring of a step turns only while a session works on it, right where it stands otherwise", async () => {
  assert.deepEqual(
    ["working", "waiting", "blocked", "wrong", null].map((status) => stepState(status, status === "wrong")),
    ["working", "waiting", "blocked", "wrong", null],
  );
  assert.equal(stateColor({ working: "#fa0" }, "waiting"), "#fa0", "waiting looks as it did, and holds still");
  const work = { now: "review", done: ["plan", "build"] };
  for (const large of [false, true]) {
    const { turns, plain } = await ringsOf(work, "working", { large }),
      waits = await ringsOf(work, "waiting", { large });
    assert.equal(plain, null, "one ring, and never one over the other");
    assert.deepEqual(turns, waits.plain);
    for (const now of ["waiting", "blocked", "wrong", null])
      assert.equal((await ringsOf(work, now, { large })).turns, null, now);
  }
  assert.equal((await ringsOf({ now: null, done: ["build"] }, "working")).turns, null, "shipped");
  assert.deepEqual(
    await ringsOf(work, "working", { ring: false }),
    { turns: null, plain: null },
    "its place is empty where a list draws it over the row",
  );
});

test("with less motion asked for, the ring stands still, also in a row whose list would turn it", async () => {
  const { setStill } = await import("./motion.js"),
    work = { now: "review", done: ["plan", "build"] },
    { plain } = await ringsOf(work, "waiting");
  setStill(true);
  try {
    for (const ring of [true, false])
      assert.deepEqual(await ringsOf(work, "working", { ring }), { turns: null, plain });
  } finally {
    setStill(false);
  }
});

test("a step that's done has its check before the ring moves on, and turns again once it's there", async (t) => {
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
      turns: one("turns-70-nav"),
    };
  };
  const policy = (n, side) => n.calls.find(([name, [on]]) => name === "transition" && on === side)?.[1][1];
  const before = draw("build", ["plan"]);
  assert.equal(style(before.check, "opacity"), 0, "there already, since only what was there can fade in");
  assert.ok(policy(before.check, "opacity"));
  assert.ok(before.turns);
  const after = draw("review", ["plan", "build"]);
  assert.equal(style(after.check, "opacity"), 1);
  assert.ok(!policy(after.check, "opacity").delay, "the check comes at once");
  assert.ok(policy(after.ring, "left").delay > 0, "and the ring waits for it");
  assert.equal(after.turns, undefined);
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
  assert.ok(draw("review", ["plan", "build"]).turns, "back once the ring is there");
  assert.equal(timers.filter(([ms]) => ms >= long).length, 0, "and nothing goes on drawing");
  // Stuck, and then at work on the next step at once: it still slides there first.
  draw("review", ["plan", "build"], "blocked");
  assert.equal(draw("uat", ["plan", "build", "review"]).turns, undefined);
});

test("the ring on the steps stands still in a view within a panel, and turns in a card that opened there", async () => {
  const { stepLine } = await loadMod("../shared/steps-view.js"),
    { dress } = await loadMod("../shared/look.js");
  const { opened } = await loadMod("../shared/work-states.js");
  const turns = (motion, as = (t) => t) =>
    findAll(
      stepLine(
        as(dress({ ...realTheme("tidy-dark"), motion })),
        "nav",
        stepsOf({ now: "build", done: ["plan"] }),
        "working",
      ),
      (one) => style(one, "spin"),
    ).length;
  assert.equal(turns({}), 1);
  assert.equal(turns({ own: { list: {} } }), 0);
  assert.equal(turns({ own: { list: {} } }, opened), 1);
});

test("the card over an agent turns the ring of its step, though the row it opened on is a view in a view", async () => {
  const { agentCard } = await loadMod("../shared/agent-card.js"),
    { dress } = await loadMod("../shared/look.js"),
    t = dress({ ...realTheme("tidy-dark"), motion: { own: true } }),
    steps = stepsOf({ now: "build", done: ["plan"] }),
    card = agentCard(t, { id: "nav", name: "nav", state: "working", now: "working", steps, work: [], did: [] });
  const line = findAll(card.whole(), (n) => n.elementId?.startsWith("turns-"));
  assert.equal(line.length, 1);
  assert.ok(findAll(line[0], (n) => style(n, "spin")).length);
});
