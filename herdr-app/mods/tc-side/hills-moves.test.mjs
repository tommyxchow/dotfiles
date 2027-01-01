// Tests for what moves in the sidebar's hills (hills-moves.js) and when. Run: node --test herdr-app/mods/tc-side/hills-moves.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { findAll, host, loadMod, style, theme } from "../../test/fake-host.mjs";

const { EASES, SLOW, STEP, HillsMoves } = await loadMod("tc-side/hills-moves.js");
const { HillsStrip } = await loadMod("tc-side/hills-strip.js");
const { Motion, setStill } = await import("../../shared/motion.js");
const { tell } = await import("../../shared/tell.js");
const { hush } = await import("../../shared/quiet.js");
const day = (month, hour = 13) => new Date(2026, month, 22, hour).getTime();

// Timers and a clock that run by hand, in the order of their time.
function clocked(t, from = day(11)) {
  let now = from;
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
    moves = new HillsMoves(),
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

test("with nobody pointing at it only the fog goes on, a step every two seconds, and that goes over into all of it and back with no jump", (t) => {
  const { cx, timers, pass } = clocked(t),
    moves = new HillsMoves(),
    drawn = { fliers: 0, more: 0 };
  let may = true;
  for (const [name, by] of Object.entries({ fliers: "road", more: "at" }))
    moves.views[name] = { view: name, every: STEP, by, there: () => true };
  cx.notify = (view) => drawn[view]++;
  moves.idles(cx, () => may);
  moves.idles(cx, () => may);
  assert.equal(timers.length, 1);
  pass(10 * SLOW);
  assert.deepEqual([drawn, moves.at, moves.road], [{ fliers: 10, more: 0 }, 0, 10 * STEP]);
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
    moves = new HillsMoves(),
    drawn = [];
  const put = (name, more) => (moves.views[name] = { view: name, every: STEP, by: "at", there: () => true, ...more });
  put("fliers", { by: "road" });
  put("card", { by: "road" });
  put("crew", { rests: true });
  cx.notify = (view) => {
    if (view === "fliers") throw new Error("released");
    drawn.push(view);
  };
  moves.idles(cx, () => true);
  pass(3 * SLOW);
  assert.deepEqual(drawn, ["card", "card", "card"]);
  assert.ok(!moves.views.fliers);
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
    moves = new HillsMoves();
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
  pass(STEP);
  assert.deepEqual([moves.at, moves.on], [stood, false]);
  pass(EASES + STEP + SLOW); // What the pointer added fades meanwhile.
  assert.deepEqual([moves.at, moves.on, timers.length], [stood, false, 0]);
});

test("a clock whose timer went with its view starts again", (t) => {
  const { cx, timers, pass } = clocked(t),
    moves = new HillsMoves();
  moves.go(cx, () => true);
  timers.length = 0;
  pass(5000);
  moves.go(cx, () => true);
  pass(1000);
  assert.ok(moves.at > 0);
});

test("asked again after a freeze, before its late step has come, it still has one clock", (t) => {
  const { cx, timers, pass } = clocked(t),
    moves = new HillsMoves();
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
function hills(t, { pets = [], shipped = 1, hour = 13, wide = 480, now = day(11, hour) } = {}) {
  host.reset({ window: { visible: true } });
  let active = true;
  globalThis.window = { ...globalThis.window, is_window_active: () => active };
  setStill(false);
  hush(0);
  const clock = clocked(t, now),
    { cx } = clock,
    told = { shipped },
    strip = new HillsStrip(),
    motion = new Motion();
  const draw = (form = "hills") => {
    const th = motion.on(theme(), cx);
    strip.set(th, { form, wide, pets, ...told, cx });
    return [strip.back(th, wide), strip.fog(th, wide), strip.front(th, wide, () => {}), strip.crew(th, wide)];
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
    one = hills(t, { pets }),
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
  const opens = hills(t, { shipped: null });
  opens.told.shipped = 48;
  opens.draw();
  opens.pass(1000);
  assert.equal(opens.strip.moves.on, false, "nor as the log is read, which is after the first hills");
  t.mock.restoreAll();
  const ships = hills(t);
  assert.equal(ships.strip.moves.on, false, "not as Herdr opens");
  ships.told.shipped = 2;
  ships.draw();
  assert.equal(ships.strip.moves.on, false);
  ships.pass(1000);
  assert.ok(ships.strip.moves.on);
  ships.pass(8000);
  assert.equal(ships.strip.moves.on, false);
  t.mock.restoreAll();
  const ends = hills(t, { pets }),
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
    hq = hills(t, { pets: hqs });
  for (const state of ["working", "done"]) {
    hqs[0] = { ...hqs[0], state };
    hq.draw();
    hq.pass(100);
  }
  assert.equal(hq.strip.moves.on, false, "HQ ends a turn at every message, which is no news");
  t.mock.restoreAll();
  const hour = hills(t);
  hour.pass(7 * 3_600_000);
  for (let i = 0; i < 3; i++) {
    hour.tick();
    hour.draw();
    hour.pass(1000);
  }
  assert.ok(hour.strip.shown.its.light !== "day");
  assert.equal(hour.strip.moves.on, false, "another hour's light is no news");
});

test("it moves while the pointer rests there, and not as it only passes", (t) => {
  const { strip, cx, pass } = hills(t);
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
  const { strip, cx, pass } = hills(t);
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
  const { strip, cx, pass, tick, front, draw } = hills(t);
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
  const { strip, cx, pass, tick, told, draw } = hills(t),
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
  const { strip, cx, pass, tick } = hills(t);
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

test("nothing moves with less motion asked for, behind another window, where there is no room for them, or beside something else that does, and none starts in a slide or a scroll", (t) => {
  const { strip, front, draw } = hills(t);
  assert.ok(strip.canMove() && strip.mayStart());
  for (const [why, can, set, back] of [
    ["less motion", false, () => setStill(true), () => setStill(false)],
    ["behind", false, () => front(false), () => front(true)],
    ["a slide", true, () => hush(300), () => hush(0)],
    ["a scroll", true, () => (strip.scrolled = Date.now()), () => (strip.scrolled = 0)],
    ["no room for them", false, () => draw(null), () => draw()],
    ["another", true, () => (strip.others = () => true), () => (strip.others = () => false)],
  ]) {
    set();
    assert.deepEqual([strip.canMove(), strip.mayStart()], [can, false], why);
    back();
    assert.ok(strip.mayStart(), why);
  }
});

test("what's alive in the hills goes on with no agent at work too, and with less motion the cars stand there", (t) => {
  const pet = (state) => ({
      address: "a",
      name: "a",
      app: { icon: "icons/claude.svg", tint: false },
      state,
      yours: null,
      since: 0,
    }),
    spun = (state, still = false) => {
      const { strip, draw } = hills(t, { pets: [pet(state)], hour: 23 });
      setStill(still);
      draw();
      const all = [...strip.lives("land", 480), ...strip.lives("sky", 480, 700)],
        withSpin = all.flatMap((el) => findAll(el, (n) => n.calls?.some(([name]) => name === "spin")));
      return { slots: turns(all).length, spins: withSpin.length };
    };
  const works = spun("working"),
    rests = spun("done");
  assert.ok(works.spins > 15 && works.spins === works.slots, JSON.stringify(works));
  assert.deepEqual(rests, works);
  t.after(() => setStill(false));
  const still = spun("done", true);
  assert.ok(still.slots > 5 && !still.spins, JSON.stringify(still));
});

// Every slot Herdr turns, with where it is.
const turns = (all) =>
  all
    .flatMap((el) => findAll(el, (n) => n.calls?.some(([name]) => name === "overflow_hidden")))
    .map((el) => ({
      left: style(el, "left"),
      bottom: style(el, "bottom"),
      wide: style(el, "w"),
      tall: style(el, "h"),
      isSeen: style(el, "opacity") !== 0,
      ms: findAll(el, (n) => n.calls?.some(([name]) => name === "spin")).map((it) => style(it, "spin"))[0],
    }));

test("what Herdr moves by itself is there at rest by day and at night, clear of all that lies over it, and never with less motion", (t) => {
  const pets = ["a", "b", "c"].map((address) => ({
    address,
    name: address,
    app: { icon: "icons/claude.svg", tint: false },
    state: "working",
    yours: null,
    since: 0,
  }));
  for (const [hour, sky] of [
    [13, false],
    [23, true],
  ]) {
    const { strip, draw, cx } = hills(t, { pets, hour }),
      land = () => turns(strip.lives("land", 480));
    const all = land();
    assert.ok(all.length > 15 && all.every(({ ms }) => ms > 5000), `${all.length}`);
    assert.equal(turns(strip.lives("sky", 480, 700)).length > 3, sky, "stars, up over the hills");
    assert.ok(turns(strip.lives("sky", 480, 700)).every(({ bottom }) => bottom < 700 - 100));
    strip.bubble = { who: "b", name: "Nav flicker ", says: "is done" };
    const th = new Motion().on(theme(), cx),
      says = findAll(strip.people(th, { wide: 480, open() {}, answer() {} }), (n) => n.elementId === "hills-says")[0],
      fold = strip.foldButton(th, () => {}),
      boxes = [
        { left: style(says, "left"), bottom: style(says, "bottom"), wide: style(says, "w"), tall: 26 },
        { left: 480 - style(fold, "right") - 24, bottom: 168 - style(fold, "top") - 24, wide: 24, tall: 24 },
      ];
    assert.ok(
      boxes.every((box) => Object.values(box).every(Number.isFinite)),
      JSON.stringify(boxes),
    );
    for (const it of land().filter(({ isSeen }) => isSeen))
      for (const box of boxes)
        assert.ok(
          it.left >= box.left + box.wide ||
            box.left >= it.left + it.wide ||
            it.bottom >= box.bottom + box.tall ||
            box.bottom >= it.bottom + it.tall,
          `${JSON.stringify(it)} would show over ${JSON.stringify(box)}`,
        );
    strip.bubble = null;
    draw(null);
    assert.deepEqual(
      [strip.lives("land", 480), strip.lives("sky", 480, 700)],
      [[], []],
      "where there's no room for them",
    );
    draw();
    setStill(true);
    assert.ok(turns(strip.lives("land", 480)).every(({ ms }) => ms === undefined));
    assert.deepEqual(strip.lives("sky", 480, 700), []);
    setStill(false);
  }
});

// Tommy, 12/28: "cars are just like frozen in time". A full processor had stopped them, which it is most evenings.
test("at rest the fog's edge goes on every two seconds, also with the processor full, and nothing else has a draw", (t) => {
  const { strip, cx, pass, draw } = hills(t),
    drawn = [];
  for (const layer of ["fog", "more"]) {
    const th = new Motion().on(theme(), cx);
    th.motion.own = { entity: layer };
    strip[layer](th, 480);
  }
  cx.notify = (view) => drawn.push(view);
  tell("tc.cpu.full", true, { quiet: true });
  t.after(() => tell("tc.cpu.full", false, { quiet: true }));
  strip.tick(cx, { log: [], scrolled: 0 });
  pass(6 * 60_000);
  assert.ok(drawn.length > 150, `${drawn.length}`);
  assert.deepEqual([...new Set(drawn)], ["fog"]);
  draw();
});

test("what the pointer adds is drawn a little stronger or fainter each time, whenever it comes, goes, is held up or loses the window", (t) => {
  for (let late = 0; late < SLOW; late += 330) {
    const { cx, pass } = clocked(t),
      moves = new HillsMoves(),
      drawn = [];
    let may = true;
    moves.views.more = { view: "more", every: STEP, by: "road", rests: true, eases: true, there: () => true };
    cx.notify = () => drawn.push(moves.glow);
    moves.idles(cx, () => true);
    const smooth = (why, end) => {
      const all = [...drawn];
      assert.ok(
        all.every((one, i) => !i || Math.abs(one - all[i - 1]) < 0.25),
        `${why}, ${late} ms on: ${all.map((one) => one.toFixed(2))}`,
      );
      assert.equal(all.at(-1), end, why);
    };
    pass(3 * SLOW + late);
    moves.go(cx, () => may);
    pass(2000);
    smooth("it comes", 1);
    hush(400);
    pass(3000);
    smooth("a slide", 1);
    moves.rest();
    pass(3000);
    smooth("it goes", 0);
    moves.go(cx, () => may);
    pass(2000);
    may = false;
    pass(3000);
    smooth("another window is in front", 0);
    assert.equal(moves.on, false);
  }
});

test("clouds and birds are clear of the fold button at every width, and one that words lie over fades instead of vanishing", (t) => {
  for (const wide of [260, 300, 360, 400, 480, 560, 640]) {
    const { strip } = hills(t, { hour: 12, wide }),
      drifts = () =>
        strip
          .lives("land", wide)
          .flatMap((el) => findAll(el, (n) => /^alive-(cloud|birds|wisp)-/.test(n.elementId ?? "")));
    const all = drifts(),
      count = (kind) =>
        all.filter((el) => el.elementId.startsWith(`alive-${kind}-`) && style(el, "opacity") === 1).length;
    assert.deepEqual([count("cloud"), count("birds")], [4, 1], `${wide}`);
    strip.bubble = { who: null, says: "3 more shipped than yesterday" };
    const under = drifts();
    assert.deepEqual(
      under.map((el) => el.elementId),
      all.map((el) => el.elementId),
      `${wide}: each is still there`,
    );
    assert.ok(under.some((el) => style(el, "opacity") === 0) && under.every((el) => style(el, "transition")));
  }
});

// Ticks on for `ms`, a second at a time, as the sidebar does, and says how many stars fell.
function fell({ strip, cx, pass }, ms, meanwhile = () => {}) {
  const was = strip.fallen;
  for (let i = 0; i < ms / 1000; i++) {
    meanwhile(i);
    strip.tick(cx, { log: [], scrolled: strip.scrolled });
    pass(1000);
  }
  return strip.fallen - was;
}
const HOUR = 60 * 60_000;

test("at night a star falls once in a long while, draws nothing but its own bit of sky, and is gone in a second", (t) => {
  const one = hills(t, { hour: 21 }),
    { strip, cx, draw } = one,
    sky = () => {
      const th = new Motion().on(theme(), cx);
      th.motion.own = { entity: "sky" };
      return findAll(strip.falls(th, 480, 700), (n) => n.elementId?.startsWith("hills-star-"));
    };
  assert.equal(sky().length, 0);
  const drawn = [];
  cx.notify = (view) => drawn.push(view);
  let seen = 0;
  const all = fell(one, 2 * HOUR, () => {
    if (strip.star) seen++;
    draw();
    for (const el of sky()) {
      const [left, top] = [style(el, "left"), style(el, "top")];
      assert.ok(left >= 0 && left <= 480 && top >= 0 && top < 700 - 72, `${left}, ${top}`);
    }
  });
  assert.ok(all >= 8 && all <= 20, `${all} in two hours`);
  assert.equal(drawn.filter((view) => view === "sky").length, 3 * all);
  assert.ok(seen <= all, "none is still there a second later");
});

test("on the nights of a real shower one falls every minute or two", (t) => {
  const one = hills(t, { now: new Date(2027, 7, 12, 22).getTime() }),
    all = fell(one, HOUR);
  assert.ok(all >= 28 && all <= 90, `${all} in an hour`);
});

test("no star falls by day, with less motion, in the middle of a scroll, on a full processor, or for the time nobody could see it", (t) => {
  assert.equal(fell(hills(t, { hour: 12 }), HOUR), 0);
  const one = hills(t, { hour: 21 }),
    { strip, cx, pass } = one;
  assert.equal(
    fell(one, HOUR / 2, () => setStill(true)),
    0,
  );
  setStill(false);
  assert.equal(
    fell(one, HOUR / 2, () => (strip.scrolled = Date.now())),
    0,
  );
  strip.scrolled = 0;
  // Herdr lays out the sidebar on each frame of it, and a full processor has none to spare. What it turns by itself goes on.
  tell("tc.cpu.full", true, { quiet: true });
  assert.equal(fell(one, HOUR / 2), 0);
  assert.ok(turns(strip.lives("land", 480)).length > 15);
  tell("tc.cpu.full", false, { quiet: true });
  strip.tick(cx, { log: [], scrolled: 0 });
  host.state.window.visible = false;
  assert.equal(fell(one, HOUR / 2), 0);
  host.state.window.visible = true;
  assert.equal(fell(one, 5 * 60_000), 0, "the next is as far off as ever");
  strip.tick(cx, { log: [], scrolled: 0 });
  pass(HOUR); // Asleep, so nothing asked.
  assert.equal(fell(one, 5000), 0);
});
