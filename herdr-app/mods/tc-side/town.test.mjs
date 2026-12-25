// Tests for the Bay's hills (town.js, town-scene.js, town-crew.js). Run: node --test herdr-app/mods/tc-side/town.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, loadMod, theme } from "../../test/fake-host.mjs";

const { dayIn, happens, isTree, saysOf, seasonOf, skyAt } = await loadMod("tc-side/town.js");
const { CITY, SEA, fogAt, groundAt } = await loadMod("tc-side/town-bay.js");
const { HIGH, carsAt, carsOut, oaksFor, outline, scene, sceneOf, trafficAt, windowsAt } =
  await loadMod("tc-side/town-scene.js");
const { ROCKET, WORKS, beatOf, figure, poseOf, shapesOf } = await loadMod("tc-side/town-crew.js");
const { TOOLS } = await import("../../shared/figure.js");
const { STEPS } = await import("../../shared/steps.js");
const at = (month, hour, day = 22) => new Date(2026, month, day, hour).getTime();
const cellsOf = (shapes) => shapes.reduce((sum, { runs }) => sum + runs.reduce((all, { wide }) => all + wide, 0), 0);

test("a day is only ever measured against yesterday and the week when that's good news", () => {
  const says = (count, before) => saysOf(happens(count, before));
  assert.equal(says(48, [38, 60]), "10 more than yesterday");
  assert.equal(says(48, [38, 40, 12, 0, 47, 3]), "the most in a week");
  assert.equal(says(48, [38, 40, 12, 0, 48, 3]), "10 more than yesterday", "as many as another day isn't the most");
  assert.equal(says(48, [38, 40, 12]), "10 more than yesterday", "with half a week known it can't say");
  assert.equal(says(3, [38]), "", "a slow day isn't scolded");
  assert.equal(says(38, [38]), "");
  assert.equal(says(5, [0]), "", "nor is a day off counted against");
  assert.equal(says(5, []), "");
});

test("the sky goes from night to dawn, day, dusk and back, later in winter than in summer", () => {
  const sky = (month, hour, minute = 0) => skyAt(new Date(2026, month, 21, hour, minute).getTime());
  assert.deepEqual(
    [3, 7.5, 12, 16.5, 21].map((hour) => sky(11, Math.floor(hour), (hour % 1) * 60)),
    ["night", "dawn", "day", "dusk", "night"],
  );
  const lit = (month) =>
    Array.from({ length: 24 }, (_, hour) => sky(month, hour)).filter((one) => one === "day").length;
  assert.ok(lit(5) > lit(11) + 3);
});

test("the days before are counted as far back as the log has them whole", () => {
  const now = at(11, 15),
    entry = (days, i) => ({
      kind: "shipped",
      id: `${days} ${i}`,
      repo: "shop",
      change: `fix: ${days} ${i}`,
      at: now - days * 86_400_000,
    }),
    entries = [1, 1, 2, 3].map(entry),
    from = now - 3 * 86_400_000;
  assert.deepEqual(dayIn({ entries, from }, 5, now), { beats: true, most: false, more: 3 });
  assert.equal(
    dayIn({ entries, from: now - 3_600_000 }, 5, now).beats,
    false,
    "with none of them known it says nothing",
  );
});

test("each season, each part of the day and each theme has colors of its own, and one lit fir stands there over Christmas", () => {
  const seen = new Set();
  for (const month of [0, 3, 6, 9])
    for (const hour of [3, 12])
      for (const dark of [true, false])
        seen.add(JSON.stringify(sceneOf({ wide: 240, now: at(month, hour), dark }).front.map(({ fill }) => fill)));
  assert.ok(seen.size >= 12, `${seen.size}`);
  assert.deepEqual([at(10, 9, 30), at(11, 9, 1), at(0, 9, 6), at(0, 9, 7)].map(isTree), [false, true, true, false]);
  assert.deepEqual(
    [0, 3, 6, 9].map((month) => seasonOf(at(month, 12))),
    ["winter", "spring", "summer", "fall"],
  );
});

test("the rocket has no cell twice, which Herdr would leave out", () => {
  for (const { fill, runs } of shapesOf(ROCKET)) {
    const all = runs.flatMap(({ x, y, wide }) => Array.from({ length: wide }, (_, i) => `${x + i} ${y}`));
    assert.equal(new Set(all).size, all.length, fill);
  }
});

test("nothing of it is outside its place, and no shape has a cell twice, which Herdr would leave out", () => {
  for (const wide of [100, 150, 194, 240])
    for (const [month, hour] of [
      [11, 22],
      [3, 12],
      [9, 18],
    ]) {
      const { from, to, back, front } = sceneOf({ wide, now: at(month, hour), dark: true, shipped: 40 });
      assert.ok(to - from >= wide);
      for (const { runs = [], line = [] } of [...back, ...front]) {
        for (const [x, y] of line) assert.ok(x >= from && x <= to && y >= 0 && y <= HIGH, `${x}, ${y}`);
        const taken = new Set();
        for (const { x, y, wide } of runs) {
          assert.ok(x >= from && x + wide <= to && y < HIGH, `${x}, ${y}`);
          for (let i = x; i < x + wide; i++) {
            assert.ok(!taken.has(`${i} ${y}`));
            taken.add(`${i} ${y}`);
          }
        }
      }
    }
});

test("however narrow it is, the sea is in sight", () => {
  for (const wide of [130, 150, 194, 240]) {
    const { back, to } = sceneOf({ wide, now: at(6, 12), dark: false }),
      ridge = back.at(-1).runs,
      seaAt = Array.from({ length: 20 }, (_, i) => to - 1 - i).filter(
        (x) => !ridge.some((run) => run.y === 30 && x >= run.x && x < run.x + run.wide),
      );
    assert.ok(seaAt.length > 8, `${wide}: ${seaAt.length}`);
  }
});

test("the whole city is in sight at every width, over the sea and beside the hills", () => {
  const { mast, hill, towers } = CITY,
    all = [...hill, ...towers, [mast.x, mast.rows[0].length, mast.over + mast.rows.length]];
  for (const wide of [100, 134, 150, 194, 240]) {
    const { to, aside } = sceneOf({ wide, now: at(6, 12), dark: false });
    for (const [x, across] of all) assert.ok(x + across - aside <= to, `${wide}: ${x}`);
  }
  assert.ok(
    all.every(([, , high]) => SEA + high < HIGH * 0.66),
    "it stays low",
  );
});

test("the cars are on the highway at rest, and each goes on from there by a cell at most", () => {
  const STEP = 140;
  for (const wide of [134, 194, 240])
    for (const hour of [12, 22])
      for (const shipped of [0, 60]) {
        const its = sceneOf({ wide, now: at(11, hour), dark: true, shipped }),
          cells = (now) =>
            // The lamps, and not what they shed.
            carsAt(its, now).flatMap(({ fill, runs }) =>
              (fill.length === 7 ? runs : []).flatMap(({ x, y, wide }) =>
                Array.from({ length: wide }, (_, i) => ({ fill, x: x + i, y })),
              ),
            ),
          edges = its.road.flatMap(({ at }) =>
            [...at.keys()].filter((x) => !at.has(x - 1) || !at.has(x + 1) || !at.has(x + 2) || !at.has(x - 2)),
          ),
          lanes = new Set(
            its.road.flatMap(({ at }) =>
              [...at].flatMap(([x, { y, high }]) => Array.from({ length: high }, (_, i) => `${x} ${y + i}`)),
            ),
          );
        // All that's painted over the road, of which each lane is the first shape that has every cell of it that's in sight.
        const covers = its.front.map(
            ({ runs = [] }) =>
              new Set(runs.flatMap(({ x, y, wide }) => Array.from({ length: wide }, (_, i) => `${x + i} ${y}`))),
          ),
          over = covers.slice(
            1 +
              Math.max(
                ...its.road.map(({ at }) =>
                  covers.findIndex((all) => [...at].every(([x, { y, high }]) => all.has(`${x} ${y + high - 1}`))),
                ),
              ),
          );
        assert.ok(over.length > 3 && over.length < covers.length);
        assert.ok(
          [...lanes].every(
            (cell) => !over.some((all, i) => all.has(cell) && its.front.at(i - over.length).fill.length === 7),
          ),
        );
        assert.ok(cells(0).length >= 4, `${wide} at ${hour} with ${shipped}: ${cells(0).length}`);
        for (let now = 0; now < 160 * STEP; now += STEP) {
          const was = cells(now);
          assert.ok(was.every(({ x, y }) => lanes.has(`${x} ${y}`)));
          for (const { fill, x } of cells(now + STEP))
            assert.ok(
              edges.includes(x) || was.some((one) => one.fill === fill && Math.abs(one.x - x) <= 1),
              `one came from nowhere at ${x}, ${now} in ${wide}`,
            );
        }
      }
});

test("the evening has more cars than the day and late at night has hardly any, and one only comes or goes where nobody sees it", () => {
  const count = (hour) => trafficAt(at(11, hour));
  assert.ok(count(19) > count(12) && count(12) > count(2) && count(2) > 0);
  const its = sceneOf({ wide: 240, now: at(11, 21), dark: true }),
    seen = (clock, out) =>
      carsAt(its, clock, out)
        .filter(({ fill }) => fill.length === 7)
        .flatMap(({ runs }) => runs).length;
  let out = carsOut(its, 0, null, at(11, 21));
  assert.equal(out.size, 2 * count(21));
  const before = seen(0, out);
  assert.equal(seen(0, carsOut(its, 0, out, at(11, 23))), before, "late now, and all of them still on their way");
  for (let clock = 0; clock < 160 * 140; clock += 140) out = carsOut(its, clock, out, at(11, 23));
  assert.equal(out.size, 2 * count(23));
});

test("only at night the city has windows, and now and then one goes on or off", () => {
  assert.equal(sceneOf({ wide: 240, now: at(11, 12), dark: true }).windows.length, 0);
  const its = sceneOf({ wide: 240, now: at(11, 22), dark: true }),
    lit = (lived) =>
      new Set(
        windowsAt(its, lived).flatMap(({ runs }) =>
          runs.flatMap(({ x, y, wide }) => Array.from({ length: wide }, (_, i) => `${x + i} ${y}`)),
        ),
      ),
    changes = Array.from({ length: 600 }, (_, i) => {
      const [was, is] = [lit(i * 1000), lit((i + 1) * 1000)];
      return [...was.symmetricDifference(is)].length;
    });
  const all = changes.reduce((a, b) => a + b);
  assert.ok(all > 30 && all < 150, `${all} in ten minutes`);
  assert.ok(Math.max(...changes) <= 3, "never many at once");
  assert.ok(lit(0).size > 8);
});

test("each thing that shipped is one more oak, and none of the others moves for it", () => {
  const few = oaksFor(4, 240),
    more = oaksFor(5, 240);
  assert.deepEqual(more.slice(0, few.length), few);
  assert.ok(oaksFor(30, 240).length > oaksFor(3, 240).length + 20);
  const trees = (shipped) =>
    cellsOf(sceneOf({ wide: 240, now: at(6, 12), dark: true, shipped }).front.filter(({ runs }) => runs));
  assert.ok(trees(20) > trees(1));
});

test("the fog drifts by about a cell at most from one step to the next, and stands still while the clock does", () => {
  const from = -120,
    lines = (now) => fogAt(now).map(({ top }) => Array.from({ length: 170 }, (_, i) => top(from + i)));
  assert.deepEqual(lines(5000), lines(5000));
  let went = 0;
  for (let now = 0; now < 40_000; now += 80) {
    const [a, b] = [lines(now), lines(now + 80)];
    for (const [i, line] of a.entries())
      for (const [j, y] of line.entries()) {
        assert.ok(Math.abs(b[i][j] - y) < 0.6);
        went = Math.max(went, Math.abs(b[i][j] - a[0][j]));
      }
  }
  assert.ok(went > 1);
});

test("each thing that shipped has an oak of its own, up to the most there's room for", () => {
  for (const wide of [120, 140, 160, 194, 240])
    for (let n = 1; n <= 60; n++) {
      const all = oaksFor(n, wide);
      assert.equal(all.length, oaksFor(n - 1, wide).length + 1, `${n} in ${wide}`);
      assert.ok(Math.abs(all.at(-1).x) < wide / 2, `${n} in ${wide} is at ${all.at(-1).x}`);
    }
  assert.equal(oaksFor(61, 240).length, oaksFor(60, 240).length);
});

test("on the card and in a wide sidebar each of those oaks shows, however many there are", () => {
  // Every cell of the hills and what's on them that's over the ground's edge.
  const over = (wide, shipped) => {
    const all = new Set();
    for (const { fill, runs = [] } of sceneOf({ wide, now: at(6, 12), dark: true, shipped }).front)
      for (const { x, y, wide } of runs)
        for (let i = x; i < x + wide; i++) if (y > groundAt(i) + 1) all.add(`${i} ${y} ${fill}`);
    return all;
  };
  // In a narrower place many of them stand behind one another.
  for (const wide of [194, 240])
    for (let n = 1, had = over(wide, 0); n <= 60; n++) {
      const has = over(wide, n);
      assert.ok(has.size > had.size, `${n} in ${wide}`);
      had = has;
    }
});

test("the hills are made a little at a time, once for all who ask, and one that was lost is made again", (t) => {
  let now = at(6, 12);
  t.mock.method(Date, "now", () => (now += 1)); // Each look at the clock takes a ms, so a slice is five steps or so.
  const timers = [],
    cx = { timer: { after: (_ms, fn) => timers.push(fn) } },
    how = { wide: 240, now, dark: true, shipped: 3 },
    calls = [];
  assert.equal(
    scene(how, cx, () => calls.push("a")),
    null,
  );
  assert.equal(
    scene(how, cx, () => calls.push("b")),
    null,
  );
  assert.equal(timers.length, 1);
  while (timers.length) timers.shift()(cx);
  assert.deepEqual(calls, ["a", "b"], "all who asked hear of it");
  calls.length = 0;
  how.dark = false;
  scene(how, cx, () => calls.push("lost"));
  timers.length = 0;
  now += 5000;
  assert.equal(
    scene(how, cx, () => calls.push("c")),
    null,
  );
  let slices = 0;
  for (; timers.length; slices++) timers.shift()(cx);
  assert.ok(slices > 5, `${slices}`);
  assert.deepEqual(calls, ["c"]);
  const made = scene(how, cx);
  assert.ok(made.front.length > 10 && made.back.length > 4);
  assert.equal(scene({ ...how, now: how.now + 60_000 }, cx), made);
  assert.equal(
    scene({ ...how, shipped: 4 }, cx, () => {}),
    null,
  );
  assert.equal(
    scene({ ...how, round: 5 }, cx, () => {}),
    null,
  );
  assert.deepEqual(
    outline(0, 3, () => 2, 0),
    [
      [0, 0],
      [0, 2],
      [3, 2],
      [3, 0],
    ],
  );
});

const steps = (now) => STEPS.map(({ id }) => ({ id, at: id === now ? "now" : "todo" }));
const pet = (state, now, more) => ({
  app: { icon: "icons/claude.svg", tint: false },
  state,
  steps: now ? steps(now) : null,
  since: at(11, 11, 24),
  ...more,
});
const drawn = (its, beat = null) =>
  findAll({ children: [figure(theme(), its, poseOf(its, at(11, 12, 24)), beat)] }, (n) => n.arg).map(
    ({ arg }) => /([\w-]+)\.svg$/.exec(arg)?.[1],
  );

test("one at work uses the tool of its step on something, one whose step isn't known sits at a desk, and no two states look the same", () => {
  for (const { id } of STEPS.slice(0, -1)) {
    const its = pet("working", id),
      files = drawn(its, beatOf(TOOLS[id], null));
    assert.ok(files.includes(`bench-${TOOLS[id]}`) && files.includes(`uses-${TOOLS[id]}`), `${id}: ${files}`);
    assert.ok(!files.includes(`tool-${TOOLS[id]}`), "it has one, not two");
    assert.ok(drawn({ ...its, state: "waiting" }).includes(`tool-${TOOLS[id]}`), "and has it in hand while it waits");
  }
  assert.ok(drawn(pet("working", "shipped"), null).includes("tool-box"), "one on its way out carries it");
  assert.ok(drawn(pet("working"), [0, 0]).includes("bench-laptop"));
  const looks = ["working", "blocked", "wrong", "done", "idle"].map((state) =>
    JSON.stringify([poseOf(pet(state, "build"), at(11, 12, 24)), drawn(pet(state, "build"), [0, 0])]),
  );
  assert.equal(new Set(looks).size, looks.length);
  assert.deepEqual(drawn(pet("working", null, { hq: true })).slice(-1), ["tool-clipboard"]);
  assert.equal(poseOf(pet("idle", null, { hq: true }), at(11, 23, 25)).does, "stands", "HQ never sleeps, as on Home");
});

test("at rest a tool touches what it works on, wherever the clock stopped, and it moves by whole pixels", () => {
  for (const [tool, { goes }] of Object.entries(WORKS)) {
    assert.deepEqual(beatOf(tool, null, 3), goes[0], tool);
    if (tool !== "box") assert.deepEqual(goes[0], [0, 0], tool);
    assert.ok(
      goes.flat().every((px) => px === null || Number.isInteger(px)),
      tool,
    );
  }
  const seen = new Set();
  for (let now = 0; now < 6000; now += 80) seen.add(beatOf("hammer", now, 3));
  assert.ok(seen.size > 1 && seen.has(null), "a hammer goes up in its hand and down on the roof");
});
