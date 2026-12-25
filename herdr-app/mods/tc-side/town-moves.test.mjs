// Tests for what moves in the sidebar's town (town-moves.js) and when. Run: node --test herdr-app/mods/tc-side/town-moves.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { findAll, host, loadMod, theme } from "../../test/fake-host.mjs";

const { EASES, SLOW, STEP, TownMoves } = await loadMod("tc-side/town-moves.js");
const { TownStrip } = await loadMod("tc-side/town-strip.js");
const { Motion, setStill } = await import("../../shared/motion.js");
const { hush } = await import("../../shared/quiet.js");
const day = (month, hour = 13) => new Date(2026, month, 22, hour).getTime();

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
  moves.views.fog = { view: {}, every: STEP, by: "at", there: () => true };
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

test("with nobody pointing at it only the cars go on, a step every two seconds, and that goes over into all of it and back with no jump", (t) => {
  const { cx, timers, pass } = clocked(t),
    moves = new TownMoves(),
    drawn = { cars: 0, fog: 0 };
  let may = true;
  for (const [name, by] of Object.entries({ cars: "road", fog: "at" }))
    moves.views[name] = { view: name, every: STEP, by, there: () => true };
  cx.notify = (view) => drawn[view]++;
  moves.idles(cx, () => may);
  moves.idles(cx, () => may);
  assert.equal(timers.length, 1);
  pass(10 * SLOW);
  assert.deepEqual([drawn, moves.at, moves.road], [{ cars: 10, fog: 0 }, 0, 10 * STEP]);
  // The pointer comes in the middle of a slow step.
  pass(SLOW / 2);
  moves.go(cx, () => true);
  const went = [];
  const steps = (n) => {
    for (let i = 0; i < n; i++) {
      const was = moves.road;
      pass(STEP);
      went.push(moves.road - was);
    }
  };
  steps(12);
  assert.ok(Math.abs(went.at(-1) - STEP) < 1 && moves.at > 0);
  moves.rest();
  steps(EASES / STEP + 1);
  assert.ok(
    went.every((one, i) => one >= 0 && (!i || Math.abs(one - went[i - 1]) < STEP / 4)),
    `never a jump: ${went}`,
  );
  const { at, road } = moves,
    { fog } = drawn;
  pass(5 * SLOW);
  assert.equal(moves.at, at);
  assert.equal(drawn.fog, fog);
  assert.ok(moves.road - road >= 4 * STEP && moves.road - road <= 5 * STEP);
  assert.ok(timers.length <= 1 + 1, "the slow step it broke off is all that's left over");
  // Hidden, say, and back.
  may = false;
  pass(2 * SLOW);
  const stood = moves.road;
  pass(60_000);
  assert.deepEqual([timers.length, moves.road], [0, stood]);
  may = true;
  moves.idles(cx, () => may);
  pass(SLOW);
  assert.equal(moves.road, stood + STEP);
});

test("a view that has gone stops nothing else, and one that rests is drawn at rest also when a slide cut it short", (t) => {
  const { cx, timers, pass } = clocked(t),
    moves = new TownMoves(),
    drawn = [];
  const put = (name, more) => (moves.views[name] = { view: name, every: STEP, by: "at", there: () => true, ...more });
  put("cars", { by: "road" });
  put("card", { by: "road" });
  put("crew", { rests: true });
  cx.notify = (view) => {
    if (view === "cars") throw new Error("released");
    drawn.push(view);
  };
  moves.idles(cx, () => true);
  pass(3 * SLOW);
  assert.deepEqual(drawn, ["card", "card", "card"]);
  assert.ok(!moves.views.cars);
  moves.go(cx, () => true);
  pass(EASES);
  moves.rest();
  pass(2 * STEP);
  hush(300);
  drawn.length = 0;
  pass(3 * SLOW);
  assert.equal(drawn.filter((view) => view === "crew").length, 1);
  assert.ok(timers.length >= 1);
  hush(0);
});

test("a slide has it wait where it is with no draw, and once it may not move it stands still there", (t) => {
  const { cx, timers, pass } = clocked(t),
    moves = new TownMoves();
  let may = true;
  moves.views.fog = { view: {}, every: STEP, by: "at", there: () => true };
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
  moves.views.fog = { view: {}, every: STEP, by: "at", there: () => true };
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
function town(t, { pets = [], shipped = 1 } = {}) {
  host.reset({ window: { visible: true } });
  let active = true;
  globalThis.window = { ...globalThis.window, is_window_active: () => active };
  setStill(false);
  hush(0);
  const clock = clocked(t),
    { cx } = clock,
    told = { shipped },
    strip = new TownStrip(),
    motion = new Motion();
  const draw = (form = "town") => {
    const th = motion.on(theme(), cx);
    strip.set(th, { form, wide: 480, pets, ...told, cx });
    return [strip.back(th, 480), strip.fog(th, 480), strip.front(th, 480, () => {}), strip.crew(th, 480)];
  };
  for (let i = 0; i < 4; i++) {
    draw();
    clock.pass(1000);
  }
  return {
    ...clock,
    strip,
    told,
    draw,
    front: (is) => (active = is),
    tick: () => strip.tick(cx, { log: [], scrolled: strip.scrolled }),
  };
}

test("as much is drawn at rest as while it moves", (t) => {
  const pets = [
      {
        address: "a",
        name: "a",
        app: { icon: "icons/claude.svg", tint: false },
        state: "working",
        yours: null,
        since: 0,
      },
    ],
    one = town(t, { pets }),
    parts = () => one.draw().map((el) => findAll(el, () => true).length),
    still = parts();
  one.strip.points(true, one.cx);
  for (let i = 0; i < 20; i++) {
    one.pass(STEP);
    assert.deepEqual(parts(), still);
  }
  assert.ok(one.strip.moves.at > 0);
  one.strip.points(false, one.cx);
  one.pass(2000);
  assert.deepEqual([parts(), one.strip.moves.on], [still, false]);
});

test("it moves for a few seconds as something ships, and as a session finishes, but never twice in two minutes", (t) => {
  const pets = [
    {
      address: "a",
      name: "a",
      app: { icon: "icons/claude.svg", tint: false },
      state: "working",
      yours: null,
      since: 0,
    },
  ];
  const opens = town(t, { shipped: null });
  opens.told.shipped = 48;
  opens.draw();
  opens.pass(1000);
  assert.equal(opens.strip.moves.on, false, "nor as the log is read, which is after the first hills");
  t.mock.restoreAll();
  const ships = town(t);
  assert.equal(ships.strip.moves.on, false, "not as Herdr opens");
  ships.told.shipped = 2;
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
  const hqs = [{ ...pets[0], hq: true }],
    hq = town(t, { pets: hqs });
  for (const state of ["working", "done"]) {
    hqs[0] = { ...hqs[0], state };
    hq.draw();
    hq.pass(100);
  }
  assert.equal(hq.strip.moves.on, false, "HQ ends a turn at every message, which is no news");
  t.mock.restoreAll();
  const hour = town(t);
  hour.pass(7 * 3_600_000);
  for (let i = 0; i < 3; i++) {
    hour.draw();
    hour.pass(1000);
  }
  assert.ok(hour.strip.shown.its.light !== "day");
  assert.equal(hour.strip.moves.on, false, "another hour's light is no news");
});

test("it moves while the pointer rests there, and not as it only passes", (t) => {
  const { strip, cx, pass } = town(t);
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

test("one more that ships under a resting pointer doesn't stop it, and the Inbox's light has it ease to a stop", (t) => {
  const { strip, cx, pass, tick, told, draw } = town(t),
    goes = [];
  strip.points(true, cx);
  pass(3000);
  told.shipped = 2;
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
