// Tests for figure.js. Run: node --test herdr-app/shared/figure.test.mjs
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { findAll, loadMod, theme } from "../test/fake-host.mjs";

const { CHARACTERS, asleep, bodyOf, overhead, poseOf, reaches, reporterOf, signAt } = await import("./figure.js"),
  { HOLIDAYS } = await import("./holidays.js"),
  { HQ_ANIMAL, LOOKS } = await import("./agent-animals.js"),
  { stillOf } = await import("./animal-moves.js"),
  { Motion } = await import("./motion.js"),
  { appIcon } = await import("./app-icon.js"),
  { movingFigure } = await loadMod("tc-docs/figure-moves.js"),
  { drawnAs, figure } = await loadMod("tc-side/hills-crew.js");
const filesOf = (el) =>
  findAll({ children: [el] }, (n) => n.arg)
    .map(({ arg }) => /([\w-]+)\.svg$/.exec(arg)?.[1])
    .filter(Boolean);
const dayOf = (name) =>
  Array.from({ length: 366 }, (_, i) => new Date(2027, 0, 1 + i, 12)).find((d) =>
    HOLIDAYS.find((one) => one.name === name).on(d),
  );
const DAYS = [new Date(2026, 5, 9, 12), ...HOLIDAYS.map(({ name }) => dayOf(name))];
const onHome = (t, agent, size = 30) =>
  movingFigure(t, agent, () => appIcon(agent.app, size, t), {
    size,
    id: "w",
    card: "c",
    turn: 0,
    entries: [],
    onLine: true,
  });

const onHills = (t, agent, now) => figure(t, agent, drawnAs(agent, poseOf(agent, now)), "near");

test("an agent is the same animal on Home and on the hills, whatever it does and runs, on any day", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  let compared = 0;
  for (const day of DAYS) {
    t.mock.timers.setTime(day.getTime());
    for (const icon of [...Object.keys(CHARACTERS), "icons/agent.svg", null])
      for (const animal of LOOKS)
        for (const state of ["working", "waiting", "blocked", "wrong", "done", "idle", "shipped"]) {
          const agent = { address: "a", name: "nav", app: icon && { icon }, state, animal, since: day - 60 * 60_000 },
            th = new Motion().on(theme(), null),
            why = `${icon} ${animal} ${state} on ${day.toDateString()}`;
          const onSheet = state === "wrong" || state === "blocked";
          assert.ok(
            filesOf(onHome(th, agent)).some((name) =>
              onSheet ? name === `hills-${animal}` : name.startsWith(`animal-${animal}-`),
            ),
            why,
          );
          assert.ok(filesOf(onHills(th, agent, day.getTime())).includes(`hills-${animal}`), why);
          compared++;
        }
  }
  assert.ok(compared > 1000);
});

test("HQ is its dragon on both too, with the day's hat on, whatever it runs", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  for (const day of DAYS)
    for (const icon of Object.keys(CHARACTERS)) {
      t.mock.timers.setTime(day.getTime());
      const hq = { address: "a", name: "hq", app: { icon }, state: "working", hq: true, animal: HQ_ANIMAL },
        th = new Motion().on(theme(), null),
        files = filesOf(onHome(th, hq, 36)),
        { is = "stands", wears = [] } = HOLIDAYS.find((one) => one.on(day)) ?? {},
        hats = wears.filter(({ isFace }) => !isFace);
      assert.ok(files.includes(`animal-dragon-${is}`), day.toDateString());
      assert.equal(files.length, 1 + hats.length);
      assert.deepEqual(filesOf(onHills(th, hq)).sort(), [...hats.map(() => "hills-hats"), "hills-dragon"].sort());
    }
});

test("one past the last animal is its program's icon on the hills, as small as they are", () => {
  const th = new Motion().on(theme(), null);
  assert.deepEqual(filesOf(onHills(th, { state: "working", app: { icon: "icons/codex.svg" }, animal: null })), [
    "codex",
  ]);
  assert.deepEqual(filesOf(onHills(th, { state: "working", app: null, animal: null })), ["bot"]);
});

test("a still picture tells who works, who waits, who calls you and who rests, and nobody has a tool", () => {
  const now = Date.now(),
    pose = (state, more) => poseOf({ state, since: now - 60_000, ...more }, now);
  assert.deepEqual(
    ["working", "waiting", "blocked", "wrong", "done", "idle", "shipped"].map((state) => pose(state)),
    ["works", "nap", "waves", "waves", "peek", "peek", "peek"],
  );
  assert.equal(pose("waiting", { sleeps: false }), "looks", "it hasn't waited long");
  assert.equal(pose("idle", { since: now - 6 * 60_000 }), "nap");
  assert.equal(asleep({ state: "idle" }), false, "since when isn't known");
  assert.equal(pose("idle", { since: 1, hq: true }), "stands", "HQ is always awake");
  assert.equal(pose("working", { hq: true, looks: "right" }), "right");
  const tools = readdirSync(new URL("../mods/tc-docs/", import.meta.url)).filter((name) =>
    /^(tool|uses|bench)-|-wears-/.test(name),
  );
  assert.deepEqual(tools, []);
});

test("HQ looks toward whoever reported last, and one that works or rests reports nothing", () => {
  const one = (address, state, since, more) => ({ address, state, since, ...more }),
    last = (...all) => reporterOf(all)?.address ?? null;
  assert.equal(last(one("a", "done", 3), one("b", "blocked", 5), one("c", "shipped", 4)), "b");
  assert.equal(last(one("a", "working", 9), one("b", "idle", 8), one("c", "waiting", 7)), null);
  assert.equal(last(one("hq", "done", 9, { hq: true }), one("b", "wrong", 1), one("c", "done", null)), "b");
});

test("a line of them has room for the tallest at work, with the hat of any day", () => {
  for (const day of [null, ...HOLIDAYS])
    for (const animal of LOOKS) assert.ok(overhead(30, day) >= reaches({ animal }, 30, day), `${animal} ${day?.name}`);
  assert.ok(reaches({ animal: "whale" }, 30, null) > reaches({ animal: "tiger" }, 30, null), "its spout counts");
  assert.ok(stillOf("whale") === "spouts");
});

// An animal's is held clear of it in drawings-there.test.mjs.
test("the sign of one that needs you is clear of a program's arm that waves", () => {
  const plain = bodyOf({ app: { icon: "icons/claude.svg" } });
  assert.ok(signAt(plain, true) < signAt(plain));
});
