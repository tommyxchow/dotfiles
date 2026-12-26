import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findAll, loadMod, style, text, theme } from "../test/fake-host.mjs";
import { ringsIn } from "../test/rings.mjs";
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

test("a step it skipped is the same hollow dot in every row, also in a job with no plan", async () => {
  const { whereOf } = await loadMod("../shared/steps.js"),
    marks = async (work, options) => (await drawing(work, "working", 72, options)).marks,
    five = ["build", "plan", "review", "shipped", "uat"];
  for (const work of [{ now: "build" }, { now: "review", done: ["build"] }, { now: "shipped", done: ["build"] }])
    for (const large of [false, true])
      assert.deepEqual(Object.keys(await marks(work, { large })).sort(), five, JSON.stringify({ work, large }));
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
    running: "circle-dots.svg",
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
    ["working", "waiting", "blocked", "wrong", "done", null].map((status) => stepState(status, status === "wrong")),
    ["working", "waiting", "blocked", "wrong", "done", null],
  );
  assert.equal(
    stateColor({ working: "#fa0", waiting: "#a0f" }, "waiting"),
    "#a0f",
    "one that waits has a color of its own",
  );
  const work = { now: "review", done: ["plan", "build"] };
  for (const large of [false, true]) {
    const { turns, plain } = await ringsOf(work, "working", { large }),
      waits = await ringsOf(work, "waiting", { large });
    assert.equal(plain, null, "one ring, and never one over the other");
    assert.deepEqual(turns, waits.plain);
    for (const now of ["waiting", "blocked", "wrong", null])
      assert.equal((await ringsOf(work, now, { large })).turns, null, now);
  }
  assert.equal((await ringsOf({ now: null, done: ["build"] }, null)).turns, null, "shipped");
  assert.ok(
    (await ringsOf({ now: null, done: ["build"] }, "working")).turns,
    "at work again after it shipped, which nothing else in its row says",
  );
  assert.deepEqual(
    await ringsOf(work, "working", { ring: false }),
    { turns: null, plain: null },
    "its place is empty where a list draws it over the row",
  );
});

// Everything an agent can be at: with no steps, at each of them, or live, with what CI came to.
const PLACES = [
  null,
  ...["plan", "build", "review", "uat", "shipped"].map((now, i, all) => ({ now, done: all.slice(0, i) })),
  ...[undefined, ...Object.values(CI)].map((ci) => ({ now: null, done: ["build", "review"], ci })),
  { now: "review", done: ["build"], ci: CI.failed },
];
// What says how it stands and is no ring, like a red dot or a disc with a sign in it. The small dots of the steps don't, nor does what waits unseen.
const signsIn = (t, el) => {
  const loud = ["blocked", "wrong"].map((state) => stateColor(t, state)),
    unseen = new Set(findAll(el, (n) => style(n, "opacity") === 0).flatMap((n) => findAll(n, () => true)));
  return findAll(
    el,
    (n) =>
      !unseen.has(n) &&
      (n.kind === "svg"
        ? /((x|check|minus)-bold|circle-x)\.svg$/.test(n.arg)
        : loud.includes(style(n, "bg")) && !findAll(n, (one) => one.kind === "svg").length),
  ).length;
};

test("no agent's row ever has two rings, in any state at any step, and one that's not at rest always says so", async () => {
  const { rowEnd, rowRing } = await loadMod("../shared/steps-view.js"),
    { dress } = await loadMod("../shared/look.js"),
    { setStill } = await import("./motion.js"),
    t = dress(realTheme("tidy-dark")),
    states = ["blocked", "wrong", "working", "waiting", "done", "shipped", "idle"];
  for (const still of [false, true]) {
    setStill(still);
    try {
      for (const state of states)
        for (const work of PLACES)
          for (const room of [72, 12]) {
            const has = { state, steps: work && stepsOf(work), now: stepState(state, state === "wrong") },
              // As a list has it: the row, and what turns drawn over it.
              row = [rowEnd(t, "nav", has, { room, ring: false }), rowRing(t, "nav", has, { room })].filter(Boolean),
              alone = [rowEnd(t, "nav", has, { room })],
              says = JSON.stringify({ state, work, room, still });
            for (const drawn of [row, alone]) {
              const rings = ringsIn({ children: drawn }),
                signs = signsIn(t, { children: drawn });
              assert.ok(rings <= 1, `${rings} rings for ${says}`);
              if (still)
                assert.equal(findAll({ children: drawn }, (n) => style(n, "spin")).length, 0, `it turns: ${says}`);
              if (["working", "waiting"].includes(state)) assert.equal(rings, 1, `none for ${says}`);
              if (["blocked", "wrong"].includes(state)) assert.ok(signs > 0, `no sign for ${says}`);
              assert.equal(text({ children: drawn }), "", `no word beside it: ${says}`);
            }
          }
    } finally {
      setStill(false);
    }
  }
});

test("the end of a row's first line has the five steps' room only with steps, and one mark's without, at the same height", async () => {
  const { rowEnd } = await loadMod("../shared/steps-view.js"),
    { dress } = await loadMod("../shared/look.js"),
    t = dress(realTheme("tidy-dark"));
  for (const room of [72, 12])
    for (const state of ["blocked", "wrong", "working", "waiting", "done", "shipped", "idle"])
      for (const work of PLACES) {
        const end = rowEnd(
          t,
          "nav",
          { state, steps: work && stepsOf(work), now: stepState(state, state === "wrong") },
          { room },
        );
        assert.deepEqual(
          [style(end, "w") ?? style(end, "size"), style(end, "h") ?? style(end, "size")],
          [work ? room : 12, 12],
        );
      }
});

test("the ring of one that waits is separate dots, which the ring that turns never is", async () => {
  const { readFile } = await import("node:fs/promises"),
    drawn = (name) => readFile(new URL(`../mods/tc-side/${name}.svg`, import.meta.url), "utf8");
  const dots = await drawn("circle-dots");
  assert.equal(dots.match(/h\.1/g).length, 6);
  const { line } = await drawing({ now: "build" }, "waiting", 72);
  assert.equal(findAll(line, (n) => /circle-dots/.test(n.arg ?? "")).length, 1);
  assert.equal(findAll(line, (n) => style(n, "spin") || /\/ring\.svg/.test(n.arg ?? "")).length, 0);
});

test("a finished turn has a check only once its work is live, and a green ring where it still has to ship", async () => {
  const last = async (work, now) => {
    const { t, line } = await drawing(work, now, 72),
      [here] = findAll(line, (n) => n.elementId === "here-nav-shipped");
    return (
      here && { check: findAll(here, (n) => /check/.test(n.arg ?? "")).length, ring: style(here, "border_color"), t }
    );
  };
  const toShip = await last({ now: "shipped", done: ["plan", "build", "review", "uat"] }, "done");
  assert.deepEqual([toShip.check, toShip.ring], [0, toShip.t.finished]);
  for (const at of ["done", null]) {
    const live = await last({ now: null, done: ["build"] }, at);
    assert.equal(live?.check, 1, `live and ${at ?? "at rest"}, with no CI known`);
  }
  // With no steps nothing's known to be live, so it's the plain check its tab has, and no disc.
  const { rowEnd } = await loadMod("../shared/steps-view.js"),
    end = rowEnd(toShip.t, "nav", { state: "done", now: "done" });
  assert.equal(findAll(end, (n) => style(n, "bg") !== undefined).length, 0);
  assert.equal(findAll(end, (n) => /check/.test(n.arg ?? "")).length, 1);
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
      ring: one("now-72-nav"),
      turns: one("turns-72-nav"),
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

test("as work at its last step goes live, the ring that turns waits for the one that walks there", async () => {
  const { stepLine, stepRing } = await loadMod("../shared/steps-view.js"),
    { Motion } = await import("./motion.js"),
    { dress } = await loadMod("../shared/look.js"),
    motion = new Motion(),
    cx = { timer: { after() {} }, spawn() {}, notify() {} };
  motion.back = motion.seenAt = Date.now() - 60_000;
  const rings = (work) => {
    const t = motion.on(dress(realTheme("tidy-dark")), cx),
      steps = stepsOf(work);
    return ringsIn({
      children: [
        stepLine(t, "nav", steps, "working", 72, { ring: false }),
        stepRing(t, "nav", steps, "working", 72),
      ].filter(Boolean),
    });
  };
  const before = ["plan", "build", "review", "uat"];
  assert.equal(rings({ now: "shipped", done: before }), 1);
  assert.equal(rings({ now: null, done: [...before, "shipped"] }), 1);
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
  const whole = card.whole(),
    line = findAll(whole, (n) => n.elementId?.startsWith("turns-"));
  assert.equal(line.length, 1);
  assert.ok(findAll(line[0], (n) => style(n, "spin")).length);
  assert.equal(findAll(whole, (n) => style(n, "spin")).length, 1, "and it's the only one on the card");
});
