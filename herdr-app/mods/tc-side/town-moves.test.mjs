// Tests for what moves in the sidebar's town (town-moves.js, town-spots.mjs) and when. Run: node --test herdr-app/mods/tc-side/town-moves.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { find, findAll, host, loadMod, theme } from "../../test/fake-host.mjs";
import { readFileSync } from "node:fs";
import { DRAWING, GROUND, STRIP_HIGH, WIDE, townOf } from "./town.js";
import { build } from "./town-blocks.mjs";
import { spotsOf } from "./town-spots.mjs";

const { STAGES, wheelsOf, TownMoves } = await loadMod("tc-side/town-moves.js");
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
    { fires } = build(small);
  return { small, picture: { now, stripHigh: small.high, spots: spotsOf(small, fires) } };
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

const settledIn = (moves, picture) => moves.draw(picture, { left: 0, bottom: 0, its: 1 });

test("each opening is over what it's for and inside the picture, and shows the side of its wheel that comes down, or rises for smoke", () => {
  for (const month of [0, 3, 6, 9, 11]) {
    const { picture } = drawn(day(month)),
      all = wheelsOf(1, picture),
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
  }
  const { picture } = drawn(day(11));
  assert.deepEqual(wheelsOf(1, picture), wheelsOf(1, picture), "a second draw of it is the same");
  assert.notDeepEqual(wheelsOf(1, picture), wheelsOf(2, picture), "and the next time is another");
  assert.deepEqual(wheelsOf(1, { ...picture, spots: undefined }), []);
});

test("the files have on them what the openings count on", () => {
  for (const { wheel } of new Set(wheelsOf(1, drawn(day(11)).picture))) {
    const svg = readFileSync(new URL(`${wheel.file}.svg`, import.meta.url), "utf8");
    assert.match(svg, new RegExp(`viewBox="0 0 ${wheel.size} ${wheel.size}"`));
    if (!wheel.near) continue;
    const mid = wheel.size / 2,
      all = [...svg.matchAll(/rotate\(\S+ (\S+) (\S+)\)/g)].map(([, x, y]) => Math.hypot(x - mid, y - mid));
    assert.ok(all.length > 40 && Math.min(...all) >= wheel.near - 1 && Math.max(...all) <= wheel.far + 1);
  }
});

test("it comes in and goes half at a time, draws the sidebar once for each, and ends in the middle as soon as it may not go on", () => {
  const { picture } = drawn(day(11)),
    shown = STAGES.map(([, halves]) => halves);
  for (const [until, expected] of [
    [Infinity, shown],
    [3, [1, 2, 0]],
  ]) {
    let now = 0;
    const timers = [],
      seen = [],
      cx = { timer: { after: (ms, fn) => timers.push({ ms, fn }) } };
    const all = wheelsOf(1, picture).length,
      moves = new TownMoves(() => seen.push(Math.round((settledIn(moves, picture).length / all) * 2)));
    assert.ok(moves.start(cx, () => now <= until));
    assert.equal(
      moves.start(cx, () => true),
      false,
      "one at a time",
    );
    for (const { ms, fn } of timers.sort((a, b) => a.ms - b.ms)) {
      now += until === 3 ? 2 : 1;
      fn(cx);
    }
    assert.deepEqual([seen, moves.on, settledIn(moves, picture)], [expected, false, []]);
  }
  const moves = new TownMoves(() => assert.fail("nothing to draw"));
  assert.equal(
    moves.start({}, () => false),
    false,
  );
});

// The strip with a picture all the way in, whose timers run by hand.
function town({ pets = [], isCalm = async () => true } = {}) {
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
    its = { small: () => its.now, now: small, isCalm, wants: { at: 0 }, asked: {} },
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

test("a slide in the middle of it ends it right after, with no draw of the sidebar while it lasts", () => {
  const timers = [],
    cx = { timer: { after: (ms, fn) => timers.push({ ms, fn }) } };
  let paints = 0;
  const moves = new TownMoves(() => paints++);
  moves.start(cx, () => true);
  assert.equal(paints, 1);
  hush(800);
  timers.shift().fn(cx);
  assert.deepEqual([paints, moves.on], [1, true]);
  const later = timers.pop();
  assert.ok(later.ms > 600 && later.ms <= 900, `${later.ms}`);
  hush(0);
  later.fn(cx);
  assert.deepEqual([paints, moves.on], [2, false]);
  for (const { fn } of timers.splice(0)) fn(cx);
  assert.equal(paints, 2);
});

test("a tick ends what moves once it may not, and the wheels are drawn only in the town's own place", async () => {
  const one = await town().ready();
  one.strip.wakes(one.cx, "news");
  await settle();
  const turning = one.strip.moving(480);
  assert.ok(
    turning.length > 0 &&
      turning.every((el) => findAll(el, (node) => node.calls?.some?.(([name]) => name === "spin")).length === 1),
  );
  one.front(false);
  one.strip.tick(one.cx, { log: [], scrolled: 0 });
  assert.deepEqual([one.strip.moves.on, one.strip.moving(480)], [false, []]);
});

test("nothing moves with less motion asked for, behind another window, in a slide, while you scroll, where only the ground shows, or beside something else that does", async () => {
  const one = await town().ready(),
    { strip } = one;
  assert.ok(strip.mayMove());
  for (const [why, set, back] of [
    ["less motion", () => setStill(true), () => setStill(false)],
    ["behind", () => one.front(false), () => one.front(true)],
    ["a slide", () => hush(300), () => hush(0)],
    ["a scroll", () => (strip.scrolled = Date.now()), () => (strip.scrolled = 0)],
    ["the ground alone", () => one.draw("pets"), () => one.draw()],
    ["one that talks", () => (strip.bubble = { up: true }), () => (strip.bubble = null)],
    ["another", () => (strip.others = () => true), () => (strip.others = () => false)],
  ]) {
    set();
    assert.equal(strip.mayMove(), false, why);
    back();
    assert.ok(strip.mayMove(), why);
  }
  const short = await town({ isCalm: async () => false }).ready();
  short.strip.wakes(short.cx, "news");
  await settle();
  assert.equal(short.strip.moves.on, false, "on battery, or with memory short");
});

test("it counts as calm only when plugged in with memory to spare, and asks for the battery once in a while", async () => {
  let machine = { at: Date.now(), memory: 60 },
    battery = false,
    asked = 0;
  const calm = (picture) => picture.isCalm();
  host.reset({
    readTextFile: async () => (machine ? JSON.stringify(machine) : Promise.reject(new Error("no file"))),
    exec: async (_command, args) => {
      asked++;
      assert.equal(args[1], "battery");
      return { code: 0, stdout: JSON.stringify({ battery }) };
    },
  });
  const picture = new TownPicture();
  assert.deepEqual([await calm(picture), await calm(picture), asked], [true, true, 1]);
  for (const its of [
    { at: Date.now(), memory: 85 },
    { at: Date.now(), memory: null },
    { at: Date.now() - HOUR, memory: 20 },
    null,
  ]) {
    machine = its;
    assert.equal(await calm(picture), false, JSON.stringify(its));
  }
  machine = { at: Date.now(), memory: 60 };
  battery = true;
  assert.equal(await calm(new TownPicture()), false);
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "no node" });
  assert.equal(await calm(new TownPicture()), false, "what can't be told is no");
});
