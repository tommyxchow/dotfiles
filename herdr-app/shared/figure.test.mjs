// Tests for figure.js. Run: node --test herdr-app/shared/figure.test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { findAll, loadMod, theme } from "../test/fake-host.mjs";

const { CHARACTERS, asleep, bodyOf, overhead, poseOf, reaches, reporterOf, signAt } = await import("./figure.js"),
  { HOLIDAYS } = await import("./holidays.js"),
  { HQ_WEARS, THINGS } = await import("./worn.js"),
  { stillOf } = await import("./animal-moves.js"),
  { Motion } = await import("./motion.js"),
  { appIcon } = await import("./app-icon.js"),
  { character } = await loadMod("tc-docs/characters.js"),
  { figure } = await loadMod("tc-side/town-crew.js");
const read = (name) => readFileSync(new URL(`../mods/tc-docs/${name}.svg`, import.meta.url), "utf8");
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
  character(t, agent, () => appIcon(agent.app, size, t), { size, id: "w", card: "c", turn: 0, entries: [] });

test("on Home and on the hills an agent is the same figure, doing the same, in the same hat, on any day", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  let compared = 0;
  for (const day of DAYS) {
    t.mock.timers.setTime(day.getTime());
    for (const icon of [...Object.keys(CHARACTERS), "icons/agent.svg", null])
      for (const wears of icon in CHARACTERS ? [null, ...THINGS] : THINGS)
        for (const state of ["working", "waiting", "blocked", "wrong", "done", "idle", "shipped"]) {
          const agent = { address: "a", name: "nav", app: icon && { icon }, state, wears, since: day - 60 * 60_000 },
            th = new Motion().on(theme(), null);
          assert.deepEqual(
            // The mark of what went wrong is part of it on the hills, and beside it on Home.
            filesOf(figure(th, agent, poseOf(agent, day.getTime()))).filter((name) => name !== "circle-x"),
            filesOf(onHome(th, agent)),
            `${icon} ${wears} ${state} on ${day.toDateString()}`,
          );
          compared++;
        }
  }
  assert.ok(compared > 1000);
});

test("HQ is the same on both too, with the day's hat on, whatever it runs", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  for (const day of DAYS)
    for (const icon of Object.keys(CHARACTERS)) {
      t.mock.timers.setTime(day.getTime());
      const hq = { address: "a", name: "hq", app: { icon }, state: "working", hq: true, wears: HQ_WEARS },
        th = new Motion().on(theme(), null),
        files = filesOf(onHome(th, hq, 36)),
        { is = "stands", wears = [] } = HOLIDAYS.find((one) => one.on(day)) ?? {};
      assert.deepEqual(filesOf(figure(th, hq, poseOf(hq))), files);
      assert.ok(files.includes(`animal-dragon-${is}`), day.toDateString());
      assert.equal(files.length, 1 + wears.filter(({ isFace }) => !isFace).length);
    }
});

test("a still picture tells who works, who waits, who calls you and who rests, and nobody has a tool", () => {
  const now = Date.now(),
    pose = (state, more) => poseOf({ state, since: now - 60_000, ...more }, now);
  assert.deepEqual(
    ["working", "waiting", "blocked", "wrong", "done", "idle", "shipped"].map((state) => pose(state)),
    ["works", "looks", "waves", "waves", "peek", "peek", "peek"],
  );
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

test("out in the bay one that swims has no water of its own, one on a floe keeps that, and neither changes at the front", () => {
  const th = new Motion().on(theme(), null),
    cut = (wears, isAfloat, does = "works") =>
      findAll({ children: [figure(th, { state: "working", wears }, does, [], isAfloat)] }, (n) =>
        n.calls?.some(([call]) => call === "overflow_hidden"),
      ).length;
  for (const wears of ["dolphin", "whale", "octopus", "narwhal"])
    assert.deepEqual([cut(wears, true), cut(wears, false)], [1, 0]);
  for (const wears of ["seal", "penguin"])
    assert.deepEqual([cut(wears, true), cut(wears, true, "steps"), cut(wears, false, "steps")], [0, 1, 0]);
});

test("a line of them has room for the tallest at work, with the hat of any day", () => {
  for (const day of [null, ...HOLIDAYS])
    for (const wears of THINGS) assert.ok(overhead(30, day) >= reaches({ wears }, 30, day), `${wears} ${day?.name}`);
  assert.ok(reaches({ wears: "whale" }, 30, null) > reaches({ wears: "tiger" }, 30, null), "its spout counts");
  assert.ok(stillOf("whale") === "spouts");
});

test("the sign of one that needs you is clear of an animal's tail, and of an arm that waves", () => {
  const LEFT = -3, // Where an animal's drawing starts in its square,
    MARK = 12, // how wide the sign is,
    ROWS = [10, 22]; // and which of the drawing's px it stands beside.
  for (const wears of THINGS) {
    const boxes = [...read(`animal-${wears}-calls`).matchAll(/<path fill="#\w+" d="([^"]+)"/g)].flatMap(([, d]) =>
        [...d.matchAll(/M(\d+) (\d+)H\d+V(\d+)/g)].map((one) => one.slice(1).map(Number)),
      ),
      starts = Math.min(...boxes.filter(([, top, foot]) => foot > ROWS[0] && top < ROWS[1]).map(([x]) => x)),
      gap = LEFT + starts - (signAt(bodyOf({ wears })) + MARK);
    // One that lies low has it no further in than this, or it would stand over its back.
    assert.ok(gap === 3 || (starts > 6 && gap > 3), `${wears}: ${gap}`);
  }
  const plain = bodyOf({ app: { icon: "icons/claude.svg" } });
  assert.ok(signAt(plain, true) < signAt(plain));
});
