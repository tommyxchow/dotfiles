// Tests for what moves in the sidebar's town (town-moves.js, town-spots.mjs) and when. Run: node --test herdr-app/mods/tc-side/town-moves.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { findAll, host, loadMod, theme } from "../../test/fake-host.mjs";
import { readFileSync } from "node:fs";
import { DRAWING, GROUND, STRIP_HIGH, WIDE, skyAt, townOf } from "./town.js";
import { build } from "./town-blocks.mjs";
import { spotsOf } from "./town-spots.mjs";

const { EASES, STEP, TownMoves, fallsAt } = await loadMod("tc-side/town-moves.js");
const { carsOn, darkIn, smokeOver } = await loadMod("tc-side/town-marks.js");
const { columnsOf } = await loadMod("tc-side/town-wheels.js");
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
// The card's wheels (card-moves.js) in the `nth` opening.
const wheelsOf = (nth, { now, stripHigh, spots }) => {
    const how = { nth, sky: skyAt(now), high: stripHigh };
    return [
      ...carsOn(spots.road, how),
      ...darkIn(spots.panes, { ...how, most: 5 }),
      ...columnsOf(now, { nth, ground: GROUND, top: () => stripHigh - 7 }),
    ];
  },
  smokeOf = ({ now, stripHigh, spots }) => smokeOver(spots.smoke, { nth: 0, sky: skyAt(now), high: stripHigh });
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

const SKY = { wide: 388, high: 120 };
test("what falls is there at rest, the same ones as ever, few of them and apart, and none in summer", () => {
  for (const [month, some] of [
    [0, true],
    [3, true],
    [6, false],
    [9, true],
  ]) {
    const falls = fallsAt(0, day(month), SKY);
    assert.deepEqual(falls, fallsAt(0, day(month), SKY));
    assert.equal(falls.length > 0, some, `${month}`);
    if (some) assert.ok(falls.length <= 30 && falls.filter(({ shows }) => shows > 0.5).length >= 15);
    for (const one of falls) assert.ok(one.x > -10 && one.x < SKY.wide + 10 && one.y >= 0 && one.y <= SKY.high);
  }
});

test("from one step to the next each goes on by about a pixel, and one that starts over at the top can't be seen as it does", () => {
  let was = fallsAt(0, day(11), SKY);
  for (let at = STEP; at < 60_000; at += STEP) {
    const now = fallsAt(at, day(11), SKY);
    assert.equal(now.length, was.length);
    for (const [i, one] of now.entries()) {
      const { y, x, shows } = was[i];
      if (one.y < y) assert.ok(shows < 0.1 && one.shows < 0.1, "over the end of its way");
      else assert.ok(one.y - y < 2 && Math.abs(one.x - x) < 1.5 && Math.abs(one.shows - shows) < 0.12);
    }
    was = now;
  }
});

test("a town that's a little larger has each where it was, however long they have fallen", () => {
  const at = 600_000,
    small = fallsAt(at, day(11), SKY),
    more = fallsAt(at, day(11), { wide: 389, high: 120 * (389 / 388) });
  for (const [i, one] of more.entries())
    assert.ok(Math.abs(one.x - small[i].x) < 1.5 && Math.abs(one.y - small[i].y) < 1.5, `${i}`);
  const taller = fallsAt(at, day(11), { wide: 388, high: 136 }).filter((_, i) => small[i].shows > 0.5);
  assert.ok(
    taller.every((one) => small.some(({ x, y }) => Math.abs(x - one.x) < 1 && Math.abs(136 - one.y - (120 - y)) < 1)),
    "one with more sky has them as high over the ground",
  );
});

// Timers and a clock that run by hand, in the order of their time.
function clocked(t) {
  let now = day(11);
  const timers = [],
    cx = {
      notify: (view) => view && cx.draws++,
      draws: 0,
      spawn: (work) => work(cx),
      stop_propagation() {},
      timer: { after: (ms, fn) => timers.push({ at: now + ms, fn }) },
    };
  t.mock.method(Date, "now", () => now);
  return {
    cx,
    timers,
    pass(ms) {
      const till = now + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        if (!timers.length || timers[0].at > till) break;
        const { at, fn } = timers.shift();
        now = Math.max(now, at);
        fn(cx);
      }
      now = till;
    },
  };
}

test("it eases into its pace from where it stood and to a stop where it is, turns around halfway, and at rest has no timer", (t) => {
  const { cx, timers, pass } = clocked(t),
    moves = new TownMoves(),
    goes = [];
  moves.view = {};
  const steps = (n) => {
    for (let i = 0; i < n; i++) {
      const was = moves.at;
      pass(STEP);
      goes.push(moves.at - was);
    }
    return moves.at;
  };
  assert.deepEqual([moves.on, timers.length], [false, 0]);
  moves.go(cx, () => true);
  assert.ok(steps(2) < STEP / 2, "it starts slowly");
  steps(3);
  moves.rest();
  const turned = steps(2);
  moves.go(cx, () => true);
  moves.go(cx, () => true);
  assert.equal(timers.length, 1, "asked twice, it still has one clock");
  assert.ok(steps(20) > turned);
  assert.equal(goes.at(-1), STEP);
  moves.rest();
  steps(Math.ceil(EASES / STEP) + 2);
  const stood = moves.at,
    { draws } = cx;
  assert.ok(
    goes.every((one, i) => one >= 0 && (!i || Math.abs(one - goes[i - 1]) < STEP / 4)),
    `never a jump: ${goes}`,
  );
  pass(60_000);
  assert.deepEqual([moves.on, moves.at, timers.length, cx.draws], [false, stood, 0, draws]);
  moves.go(cx, () => true);
  pass(STEP);
  assert.ok(moves.at - stood < STEP / 4, "and on from there");
});

test("a slide has it wait where it is with no draw, and once it may not move it stands still there", (t) => {
  const { cx, timers, pass } = clocked(t),
    moves = new TownMoves();
  let may = true;
  moves.view = {};
  moves.go(cx, () => may);
  pass(2000);
  const { at } = moves,
    { draws } = cx;
  hush(300);
  pass(280);
  assert.deepEqual([moves.at, cx.draws, moves.on], [at, draws, true]);
  hush(0);
  pass(2 * STEP);
  assert.ok(moves.at > at && moves.at - at < STEP / 2, "then it eases in again");
  may = false;
  const stood = moves.at;
  pass(1000);
  assert.deepEqual([moves.at, moves.on, timers.length], [stood, false, 0]);
});

test("a clock whose timer went with its view starts again", (t) => {
  const { cx, timers, pass } = clocked(t),
    moves = new TownMoves();
  moves.go(cx, () => true);
  timers.length = 0;
  pass(5000);
  moves.go(cx, () => true);
  pass(1000);
  assert.ok(moves.at > 0);
});

test("asked again after a freeze, before its late step has come, it still has one clock", (t) => {
  const { cx, timers, pass } = clocked(t),
    moves = new TownMoves();
  moves.view = {};
  moves.go(cx, () => true);
  pass(1000);
  const late = timers.splice(0);
  pass(5000);
  timers.push(...late);
  moves.go(cx, () => true);
  pass(STEP);
  pass(STEP);
  assert.equal(timers.length, 1);
});

// The strip with a picture all the way in.
function town(t, { pets = [], isPlugged = () => true } = {}) {
  host.reset({ window: { visible: true } });
  let active = true;
  globalThis.window = { ...globalThis.window, is_window_active: () => active };
  setStill(false);
  hush(0);
  const clock = clocked(t),
    { picture } = drawn(day(11)),
    small = {
      key: "one",
      drawing: DRAWING,
      strip: "s.webp",
      pets: "p.webp",
      stripSpans: WIDE,
      rows: [{ id: "a" }],
      ...picture,
    };
  const { cx } = clock,
    its = { small: () => its.now, now: small, isPlugged, wants: { at: 0 }, asked: {} },
    strip = new TownStrip(its),
    motion = new Motion();
  const draw = (form = "town") => {
    const th = motion.on(theme(), cx);
    strip.set(th, { form, wide: 480, pets, cx });
    strip.draw(th, { wide: 480, shipped() {} });
    return strip.air(th, 480);
  };
  draw();
  clock.pass(1000);
  assert.ok(strip.isUp);
  return {
    ...clock,
    strip,
    its,
    draw,
    front: (is) => (active = is),
    tick: () => strip.tick(cx, { log: [], scrolled: strip.scrolled }),
  };
}
const flakes = (el) => findAll(el, (node) => node.calls?.some?.(([name]) => name === "bg")).length;

test("as many are drawn at rest as while it moves", (t) => {
  const one = town(t),
    still = flakes(one.draw());
  assert.ok(still > 20);
  one.strip.points(true, one.cx);
  for (let i = 0; i < 20; i++) {
    one.pass(STEP);
    assert.equal(flakes(one.draw()), still);
  }
  assert.ok(one.strip.moves.at > 0);
  one.strip.points(false, one.cx);
  one.pass(2000);
  assert.deepEqual([flakes(one.draw()), one.strip.moves.on], [still, false]);
});

test("it moves for a few seconds as something ships, once that picture is in, and as a session finishes, but never twice in two minutes", (t) => {
  const pets = [{ address: "a", name: "a", app: "claude", state: "working", yours: null, since: 0 }];
  const ships = town(t);
  assert.equal(ships.strip.moves.on, false, "not as Herdr opens");
  ships.its.now = { ...ships.its.now, key: "two", rows: [{ id: "a" }, { id: "b" }] };
  ships.draw();
  assert.equal(ships.strip.moves.on, false);
  ships.pass(1000);
  assert.ok(ships.strip.moves.on);
  ships.pass(8000);
  assert.equal(ships.strip.moves.on, false);
  t.mock.restoreAll();
  const ends = town(t, { pets }),
    ending = () => {
      for (const state of ["working", "done"]) {
        pets[0] = { ...pets[0], state };
        ends.draw();
        ends.pass(100);
      }
      return ends.strip.moves.on;
    };
  assert.ok(ending());
  ends.pass(8000);
  assert.equal(ending(), false, "the next one is too soon");
  ends.pass(120_000);
  assert.ok(ending());
  t.mock.restoreAll();
  const hour = town(t);
  hour.its.now = { ...hour.its.now, key: "later" };
  hour.draw();
  hour.pass(1000);
  assert.equal(hour.strip.moves.on, false, "another hour's light is no news");
});

test("it moves while the pointer rests there, on battery too, and not as it only passes", (t) => {
  const { strip, cx, pass } = town(t, { isPlugged: () => false });
  strip.wakes(cx, "news");
  assert.equal(strip.moves.on, false, "by itself it doesn't move on battery");
  strip.points(true, cx);
  pass(50);
  strip.points(false, cx);
  pass(1000);
  assert.equal(strip.moves.at, 0);
  strip.points(true, cx);
  pass(30_000);
  assert.ok(strip.moves.at > 25_000);
  strip.points(false, cx);
  pass(1000);
  assert.equal(strip.moves.on, false);
});

test("the pointer leaving doesn't cut short what something that shipped began, nor does that end what the pointer keeps up", (t) => {
  const { strip, cx, pass } = town(t);
  strip.wakes(cx, "news");
  strip.points(true, cx);
  pass(2000);
  strip.points(false, cx);
  pass(2000);
  assert.ok(strip.moves.goes);
  strip.points(true, cx);
  pass(10_000);
  assert.ok(strip.moves.goes);
});

test("with the pointer resting there it starts as soon as it may, and again after something stopped it", (t) => {
  const { strip, cx, pass, tick, front, draw } = town(t);
  strip.scrolled = Date.now();
  strip.points(true, cx);
  pass(1000);
  tick();
  assert.equal(strip.moves.on, false, "not right after a scroll");
  strip.scrolled = 0;
  tick();
  assert.ok(strip.moves.on);
  front(false);
  pass(1000);
  tick();
  assert.equal(strip.moves.on, false);
  front(true);
  tick();
  assert.ok(strip.moves.on, "back in the window with the pointer still there");
  // Folded away under the pointer, nothing says that it left.
  strip.leave();
  draw();
  pass(3000);
  tick();
  assert.deepEqual([strip.mayStart(), strip.moves.on], [true, false], "unfolded, with the pointer elsewhere");
});

test("a new picture under a resting pointer doesn't stop it, and the Inbox's light has it ease to a stop", (t) => {
  const { strip, cx, pass, tick, its, draw } = town(t),
    goes = [];
  strip.points(true, cx);
  pass(3000);
  its.now = { ...its.now, key: "later" };
  draw();
  const step = () => {
    const { at } = strip.moves;
    pass(STEP);
    goes.push(strip.moves.at - at);
  };
  for (let i = 0; i < 10; i++) step();
  assert.ok(
    goes.every((one) => one === STEP),
    `${goes}`,
  );
  strip.others = () => true;
  tick();
  goes.length = 0;
  for (let i = 0; i < 12; i++) step();
  assert.ok(goes[0] > STEP / 2 && goes.at(-1) === 0, `${goes}`);
  strip.others = () => false;
  tick();
  pass(1000);
  assert.ok(strip.moves.on);
});

test("a pointer that left without Herdr saying so, past the window's edge or onto a card, has it stop", (t) => {
  const { strip, cx, pass, tick } = town(t);
  let at = { x: 100, y: 850 };
  globalThis.window.mouse_position = () => at;
  strip.points(true, cx);
  strip.box = { x: 0, y: 800, width: 480, height: 140 };
  pass(2000);
  tick();
  assert.ok(strip.moves.goes);
  at = { x: 700, y: 850 };
  tick();
  pass(1000);
  assert.deepEqual([strip.moves.on, strip.over], [false, false]);
});

test("the battery is asked for while a session is at work, so it's known as one finishes", (t) => {
  let asked = 0;
  const pets = [{ address: "a", name: "a", app: "claude", state: "working", yours: null, since: 0 }],
    { tick, draw } = town(t, { pets, isPlugged: () => ++asked > 0 });
  asked = 0;
  tick();
  assert.equal(asked, 1);
  pets[0] = { ...pets[0], state: "idle" };
  draw();
  asked = 0;
  tick();
  assert.equal(asked, 0);
});

test("nothing moves with less motion asked for, behind another window, where only the ground shows, or beside something else that does, and none starts in a slide or a scroll", (t) => {
  const { strip, front, draw } = town(t);
  assert.ok(strip.canMove() && strip.mayStart());
  for (const [why, can, set, back] of [
    ["less motion", false, () => setStill(true), () => setStill(false)],
    ["behind", false, () => front(false), () => front(true)],
    ["a slide", true, () => hush(300), () => hush(0)],
    ["a scroll", true, () => (strip.scrolled = Date.now()), () => (strip.scrolled = 0)],
    ["the ground alone", false, () => draw("pets"), () => draw()],
    ["another", true, () => (strip.others = () => true), () => (strip.others = () => false)],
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
