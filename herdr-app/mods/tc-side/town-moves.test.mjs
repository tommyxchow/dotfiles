// Tests for what moves in the sidebar's town (town-moves.js, town-spots.mjs) and when. Run: node --test herdr-app/mods/tc-side/town-moves.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { find, findAll, host, loadMod, theme } from "../../test/fake-host.mjs";
import { readFileSync } from "node:fs";
import { DRAWING, GROUND, STRIP_HIGH, WIDE, townOf } from "./town.js";
import { build } from "./town-blocks.mjs";
import { spotsOf } from "./town-spots.mjs";

const { APART, LASTS, smokeOf, wheelsOf, TownMoves } = await loadMod("tc-side/town-moves.js");
const { TownStrip } = await loadMod("tc-side/town-strip.js");
const { TownPicture } = await loadMod("tc-side/town-picture.js");
const { Motion, setStill } = await import("../../shared/motion.js");
const { hush } = await import("../../shared/quiet.js");
const HOUR = 3_600_000;
const day = (month, hour = 20) => new Date(2026, month, 22, hour).getTime();
const rowsAt = (now) =>
  Array.from({ length: 60 }, (_, i) => ({ id: `${i}`, at: now - (i % 10) * HOUR, app: "claude" }));
const drawn = (now) => {
  const small = townOf({ rows: rowsAt(now), now, isStrip: true }),
    built = build(small);
  return { small, built, picture: { now, stripHigh: small.high, spots: spotsOf(small, built) } };
};
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((done) => setImmediate(done));
};

test("what can move is where the picture has it: smoke over the roofs, and windows over who stands before them", () => {
  const { small, picture } = drawn(day(11)),
    { smoke, panes } = picture.spots;
  assert.ok(smoke.length > 2 && panes.length > 20);
  for (const [x, y] of smoke) {
    const under = small.buildings.find((one) => x >= one.x - 2 && x <= one.x + one.wide + 5);
    assert.ok(under && y > small.ground + under.items.length * small.floor && y < small.high, `${x}, ${y}`);
  }
  for (const [x, y, wide, high] of panes) {
    const its = small.buildings.find((one) => x >= one.x && x + wide <= one.x + one.wide + 1);
    assert.ok(its && y >= small.ground + 14 && y + high <= small.ground + its.top + 1, `${x}, ${y}`);
  }
  assert.deepEqual(drawn(day(6)).picture.spots.smoke, [], "no fire in summer");
});

test("a car is only where nothing stands before the bridge's road", () => {
  for (const isStrip of [true, false]) {
    const now = day(11),
      town = townOf({ rows: rowsAt(now), now, isStrip }),
      { road } = spotsOf(town, build(town));
    assert.ok(road.length > 1 && road.every(([left, , wide]) => left >= 0 && wide >= 4 && left + wide <= WIDE));
    const [, y] = road[0],
      isOpen = (x) => road.some(([left, , wide]) => x >= left && x < left + wide);
    for (const one of town.buildings) {
      const middle = Math.floor(one.x + one.wide / 2),
        wall = town.ground + one.base + one.items.length * town.floor;
      if (wall > y + 1) assert.ok(!isOpen(middle), `${middle} is behind a house`);
    }
  }
});

const settledIn = (moves, picture) => moves.draw(picture, false, { left: 0, bottom: 0, its: 1 });

test("each opening is over what it's for and inside the picture, and shows the side of its wheel that comes down, or rises for smoke", () => {
  for (const month of [0, 3, 6, 9, 11]) {
    const { picture } = drawn(day(month)),
      all = [...wheelsOf(1, picture), ...smokeOf(picture)],
      of = (name) => all.filter(({ wheel }) => wheel.file === name);
    assert.deepEqual(
      [of("town-flakes").length, of("town-puffs").length > 0, of("town-dark").length],
      [month === 6 ? 0 : 5, month === 11 || month === 0, 5],
      `${month}`,
    );
    for (const { left, bottom, wide, high } of all)
      assert.ok(
        left >= -4 && left + wide <= WIDE + 12 && bottom >= GROUND && bottom + high <= picture.stripHigh,
        `${left}, ${bottom}`,
      );
    for (const { x, y, left, bottom, wide, high, wheel } of of("town-flakes")) {
      const corner = Math.hypot(left - x, high / 2);
      assert.ok(
        Math.abs(corner - wheel.near) < 1 && y === bottom + high / 2,
        "it starts right at the opening's corners",
      );
      assert.ok(Math.hypot(left + wide - x, high / 2) <= wheel.far + 9, "and reaches nearly to its other side");
    }
    for (const { x, y, left, bottom, wide, wheel } of of("town-puffs"))
      assert.ok(
        y === bottom && x - wheel.at > left && x - wheel.at < left + wide,
        "the left side of the wheel is over the chimney",
      );
    for (const { x, y, left, bottom, wide, high, wheel } of of("town-dark"))
      assert.ok(
        Math.hypot(left + wide / 2 - x, bottom + high / 2 - y) === wheel.at,
        "the pane is where the dark passes",
      );
    for (const { x, y, left, bottom, wide, high, wheel } of of("town-cars")) {
      const isOver = y < bottom,
        rim = (at) => y + (isOver ? 1 : -1) * Math.sqrt(wheel.at ** 2 - (at - x) ** 2);
      for (const at of [left, left + wide / 2, left + wide])
        assert.ok(rim(at) - 1 >= bottom && rim(at) + 1 <= bottom + high, `a car at ${at} stays in its lane`);
    }
  }
  const { picture } = drawn(day(11));
  assert.deepEqual(wheelsOf(1, picture), wheelsOf(1, picture), "a second draw of it is the same");
  assert.notDeepEqual(wheelsOf(1, picture), wheelsOf(2, picture), "and the next time is another");
  assert.deepEqual([wheelsOf(1, { ...picture, spots: undefined }), smokeOf({ ...picture, spots: null })], [[], []]);
});

test("the files have on them what the openings count on", () => {
  for (const { wheel } of new Set([...wheelsOf(1, drawn(day(11)).picture), ...smokeOf(drawn(day(11)).picture)])) {
    const svg = readFileSync(new URL(`${wheel.file}.svg`, import.meta.url), "utf8");
    assert.match(svg, new RegExp(`viewBox="0 0 ${wheel.size} ${wheel.size}"`));
    if (!wheel.near) continue;
    const mid = wheel.size / 2,
      all = [...svg.matchAll(/rotate\(\S+ (\S+) (\S+)\)/g)].map(([, x, y]) => Math.hypot(x - mid, y - mid));
    assert.ok(all.length > 40 && Math.min(...all) >= wheel.near - 1 && Math.max(...all) <= wheel.far + 1);
  }
});

// Timers that run by hand, in the order of their time.
function clocked() {
  let now = 0;
  const timers = [],
    cx = { timer: { after: (ms, fn) => timers.push({ at: now + ms, fn }) } };
  return {
    cx,
    timers,
    until(ms) {
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        if (!timers.length || timers[0].at > ms) break;
        const { at, fn } = timers.shift();
        now = at;
        fn(cx);
      }
      now = ms;
    },
  };
}

test("it comes in and goes half at a time, draws the sidebar once for each, and lasts for as long as the pointer stays", () => {
  const { picture } = drawn(day(11)),
    clock = clocked(),
    all = wheelsOf(1, picture).length,
    seen = [];
  let isOver = true;
  const moves = new TownMoves(() => {
    const still = settledIn(moves, picture).length - smokeOf(picture).length;
    seen.push(moves.on ? Math.round((still / all) * 2) : 0);
  });
  const go = () =>
    moves.start(
      clock.cx,
      () => true,
      () => isOver,
    );
  assert.ok(go());
  assert.equal(go(), false, "one at a time");
  clock.until(LASTS + 20_000);
  assert.deepEqual([seen, moves.on], [[1, 2], true], "still there, with no more draws");
  isOver = false;
  clock.until(LASTS + 20_000 + 2 * APART);
  assert.deepEqual([seen, moves.on, settledIn(moves, picture)], [[1, 2, 1, 0], false, []]);
  go();
  clock.until(2 * LASTS + 20_000 + 4 * APART);
  assert.deepEqual([seen.length, moves.on], [8, false], "with nobody there it's over by itself");
});

test("whatever comes up in the middle ends it", () => {
  const { picture } = drawn(day(11)),
    clock = clocked();
  let may = true,
    paints = 0;
  const moves = new TownMoves(() => paints++);
  moves.start(
    clock.cx,
    () => may,
    () => true,
  );
  clock.until(LASTS + 1000);
  may = false;
  clock.until(LASTS + 2000);
  assert.deepEqual([paints, moves.on, settledIn(moves, picture)], [3, false, []]);
  assert.equal(
    moves.start(clock.cx, () => false),
    false,
  );
  assert.equal(paints, 3, "nothing to draw");
});

// The strip with a picture all the way in, whose timers run by hand.
function town({ pets = [], isPlugged = () => true } = {}) {
  host.reset({ window: { visible: true } });
  let active = true;
  globalThis.window = { ...globalThis.window, is_window_active: () => active };
  setStill(false);
  hush(0);
  const { picture } = drawn(day(11)),
    small = {
      key: "one",
      drawing: DRAWING,
      strip: "s.webp",
      pets: "p.webp",
      stripSpans: WIDE,
      rows: [{ id: "a" }],
      ...picture,
    };
  const timers = [],
    cx = {
      notify() {},
      spawn: (work) => work(cx),
      stop_propagation() {},
      timer: { after: (ms, fn) => timers.push({ ms, fn }) },
    },
    its = { small: () => its.now, now: small, isPlugged, wants: { at: 0 }, asked: {} },
    strip = new TownStrip(its),
    motion = new Motion();
  const draw = (form = "town") => {
    const t = motion.on(theme(), cx);
    strip.set(t, { form, wide: 480, pets, cx });
    return strip.draw(t, { wide: 480, card: (el) => el, open() {}, answer() {}, shipped() {} });
  };
  const fire = async () => {
    for (const { fn } of timers.splice(0)) fn(cx);
    await settle();
  };
  return {
    strip,
    cx,
    its,
    draw,
    fire,
    async ready() {
      draw();
      await fire();
      await fire();
      assert.ok(strip.isUp);
      return this;
    },
    front: (is) => (active = is),
  };
}

test("it moves as something ships, once that picture is in, and as a session finishes, but never twice in two minutes", async () => {
  const pets = [{ address: "a", name: "a", app: "claude", state: "working", yours: null, since: 0 }];
  const ships = await town().ready();
  assert.equal(ships.strip.moves.on, false, "not as Herdr opens");
  ships.its.now = { ...ships.its.now, key: "two", rows: [{ id: "a" }, { id: "b" }] };
  ships.draw();
  await ships.fire();
  assert.equal(ships.strip.moves.on, false);
  await ships.fire();
  assert.ok(ships.strip.moves.on);
  const ends = await town({ pets }).ready();
  pets[0] = { ...pets[0], state: "done" };
  ends.draw();
  await ends.fire();
  assert.ok(ends.strip.moves.on);
  ends.strip.moves.stop(ends.cx);
  for (const state of ["working", "done"]) {
    pets[0] = { ...pets[0], state };
    ends.draw();
    await ends.fire();
  }
  assert.equal(ends.strip.moves.on, false, "the next one is too soon");
  const hour = await town().ready();
  hour.its.now = { ...hour.its.now, key: "later" };
  hour.draw();
  await hour.fire();
  await hour.fire();
  assert.equal(hour.strip.moves.on, false, "another hour's light is no news");
});

test("it moves once the pointer rests there, and not as it only passes", async () => {
  const one = await town().ready(),
    over = (is) => find(one.draw(), "town-strip-all").handlers.on_hover(is, one.cx);
  over(true);
  over(false);
  await one.fire();
  assert.equal(one.strip.moves.on, false);
  over(true);
  await one.fire();
  assert.ok(one.strip.moves.on);
});

test("it goes on for as long as the pointer is there, on battery too", async () => {
  const one = await town({ isPlugged: () => false }).ready(),
    over = (is) => find(one.draw(), "town-strip-all").handlers.on_hover(is, one.cx);
  one.strip.wakes(one.cx, "news");
  assert.equal(one.strip.moves.on, false, "by itself it doesn't move on battery");
  over(true);
  await one.fire();
  for (let i = 0; i < 5; i++) await one.fire();
  assert.ok(one.strip.moves.on);
  over(false);
  for (let i = 0; i < 3; i++) await one.fire();
  assert.equal(one.strip.moves.on, false);
});

test("a slide at any point of it ends it right after, with no draw of the sidebar while it lasts", () => {
  for (const [why, from, stays] of [
    ["as it comes in", 100, false],
    ["as it goes out by itself", LASTS + 100, false],
    ["with the pointer there for long", 3 * LASTS, true],
  ]) {
    const { picture } = drawn(day(11)),
      clock = clocked();
    let paints = 0;
    const moves = new TownMoves(() => paints++);
    moves.start(
      clock.cx,
      () => true,
      () => stays,
    );
    clock.until(from);
    const before = paints;
    hush(800);
    clock.until(from + 600);
    assert.deepEqual([paints, moves.on], [before, true], why);
    hush(0);
    clock.until(from + 2000);
    assert.deepEqual([paints, moves.on, settledIn(moves, picture)], [before + 1, false, []], why);
  }
});

test("with the pointer resting there it starts as soon as it may, and again after something stopped it", async () => {
  const one = await town().ready(),
    tick = () => one.strip.tick(one.cx, { log: [], scrolled: one.scrolled ?? 0 });
  one.scrolled = one.strip.scrolled = Date.now();
  find(one.draw(), "town-strip-all").handlers.on_hover(true, one.cx);
  await one.fire();
  tick();
  assert.equal(one.strip.moves.on, false, "not right after a scroll");
  one.scrolled = 0;
  tick();
  assert.ok(one.strip.moves.on);
  one.front(false);
  tick();
  assert.equal(one.strip.moves.on, false);
  one.front(true);
  one.strip.movedAt = 0;
  tick();
  assert.ok(one.strip.moves.on, "back in the window with the pointer still there");
  // Folded away under the pointer, nothing says that it left.
  one.strip.leave();
  for (let i = 0; i < 5; i++) {
    one.draw();
    await one.fire();
  }
  one.strip.moves.stop(one.cx);
  one.strip.movedAt = 0;
  assert.ok(one.strip.mayStart());
  tick();
  assert.equal(one.strip.moves.on, false, "unfolded, with the pointer elsewhere");
});

const spins = (turning) =>
  turning.every((el) => findAll(el, (node) => node.calls?.some?.(([name]) => name === "spin")).length === 1);

test("a tick ends what moves once it may not, and the wheels are drawn only in the town's own place", async () => {
  const one = await town().ready();
  one.strip.wakes(one.cx, "news");
  const turning = one.strip.moving(480);
  assert.ok(turning.length > 0 && spins(turning));
  one.front(false);
  one.strip.tick(one.cx, { log: [], scrolled: 0 });
  assert.deepEqual([one.strip.moves.on, one.strip.moving(480)], [false, []]);
});

test("the chimneys smoke for as long as a session is at work, and one tick after that, or after the window goes behind another, they're out", async () => {
  const pets = [{ address: "a", name: "a", app: "claude", state: "working", yours: null, since: 0 }],
    one = await town({ pets }).ready();
  let paints = 0;
  one.strip.moves.paint = () => paints++;
  const tick = () => one.strip.tick(one.cx, { log: [], scrolled: 0 }),
    smokes = () => one.strip.moving(480).length > 0;
  assert.equal(smokes(), false);
  tick();
  tick();
  assert.deepEqual([smokes(), spins(one.strip.moving(480)), paints], [true, true, 1]);
  for (const [why, set, back] of [
    ["behind", () => one.front(false), () => one.front(true)],
    ["less motion", () => setStill(true), () => setStill(false)],
    ["on battery", () => (one.its.isPlugged = () => false), () => (one.its.isPlugged = () => true)],
    ["not known yet", () => (one.its.isPlugged = () => null), () => (one.its.isPlugged = () => true)],
    ["nobody at work", () => (one.strip.pets = []), () => (one.strip.pets = pets)],
  ]) {
    set();
    tick();
    assert.equal(smokes(), false, why);
    back();
    tick();
    assert.ok(smokes(), why);
  }
});

test("nothing moves with less motion asked for, behind another window, where only the ground shows, or beside something else that does, and none starts in a slide or a scroll", async () => {
  const one = await town().ready(),
    { strip } = one;
  assert.ok(strip.canMove() && strip.mayStart());
  for (const [why, can, set, back] of [
    ["less motion", false, () => setStill(true), () => setStill(false)],
    ["behind", false, () => one.front(false), () => one.front(true)],
    ["a slide", true, () => hush(300), () => hush(0)],
    ["a scroll", true, () => (strip.scrolled = Date.now()), () => (strip.scrolled = 0)],
    ["the ground alone", false, () => one.draw("pets"), () => one.draw()],
    ["one that talks", false, () => (strip.bubble = { up: true }), () => (strip.bubble = null)],
    ["another", false, () => (strip.others = () => true), () => (strip.others = () => false)],
  ]) {
    set();
    assert.deepEqual([strip.canMove(), strip.mayStart()], [can, false], why);
    back();
    assert.ok(strip.mayStart(), why);
  }
});

test("the battery is asked for once in a while, what's known holds meanwhile, and what can't be told is no", async () => {
  let battery = false,
    asked = 0;
  host.reset({
    exec: async (_command, args) => {
      asked++;
      assert.equal(args[1], "battery");
      return { code: 0, stdout: JSON.stringify({ battery }) };
    },
  });
  const cx = { spawn: (work) => work(cx) },
    picture = new TownPicture();
  assert.equal(picture.isPlugged(cx), null);
  assert.equal(picture.isPlugged(cx), null);
  await settle();
  assert.deepEqual([picture.isPlugged(cx), asked], [true, 1]);
  battery = true;
  picture.power.at -= HOUR;
  assert.equal(picture.isPlugged(cx), true, "until it's known better");
  await settle();
  assert.deepEqual([picture.isPlugged(cx), asked], [false, 2]);
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "no node" });
  const lost = new TownPicture();
  lost.isPlugged(cx);
  await settle();
  assert.equal(lost.isPlugged(cx), false);
});
