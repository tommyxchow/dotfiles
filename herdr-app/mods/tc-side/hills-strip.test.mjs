// Tests for hills-strip.js. Run: node --test herdr-app/mods/tc-side/hills-strip.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { find, findAll, host, kids, loadMod, style, text, theme } from "../../test/fake-host.mjs";

const { HillsStrip, about, brief, cardOf, placeOf, placesOf, sayingOf } = await loadMod("tc-side/hills-strip.js");
const { tell } = await import("../../shared/tell.js"),
  { FULL } = await loadMod("tc-side/usage-foot.js");
const { bodyIn, figure, headOf } = await loadMod("tc-side/hills-crew.js"),
  { clearOf, placed } = await loadMod("tc-side/hills-alive.js"),
  { AT_SEA } = await loadMod("tc-side/hills-roam.js");
const { HOLIDAYS } = await import("../../shared/holidays.js");
const EDGE = 8;
const { HQ_ANIMAL, LOOKS, THINGS } = await import("../../shared/agent-animals.js");
const { Motion, setStill } = await import("../../shared/motion.js");
const { div } = await import("gpui-kit");
const NOON = new Date(2026, 11, 22, 12).getTime(),
  MINUTE = 60_000;
const pet = (address, state = "working", more = {}) => ({
  address,
  name: address,
  app: { icon: "icons/claude.svg", tint: false },
  state,
  yours: null,
  since: NOON,
  ...more,
});
// All an element is, but for what it does.
const whole = (el) =>
  el && typeof el === "object"
    ? [el.kind, el.elementId, el.calls.filter(([name]) => !name.startsWith("on_")), kids(el).map(whole)]
    : el;

test("its place is as high whatever shipped", () => {
  assert.equal(placeOf("hills"), 168);
  assert.equal(placeOf(null), 0);
});

test("with no session and nothing shipped the hills are there all the same, from edge to edge", () => {
  for (const wide of [200, 301, 480]) {
    const one = standing([], { shipped: 0 });
    one.settle("hills", wide);
    const drawn = one.draw("hills", wide);
    assert.ok(find(drawn, "hills-strip"));
    assert.ok(one.strip.shown.its.to - one.strip.shown.its.from >= wide / 2);
    assert.equal(style(drawn, "h"), placeOf("hills"));
  }
});

test("one more that shipped comes in over what was there, and a new width shows more of it", () => {
  const one = standing([]),
    fronts = () => findAll(one.draw(), (n) => n.elementId?.startsWith("hills-front-")).map((n) => style(n, "opacity"));
  assert.deepEqual(fronts(), [1]);
  one.told.shipped = 2;
  assert.deepEqual(fronts(), [1], "until the new ones are made");
  const seen = [];
  for (let i = 0; i < 200; i++) {
    one.fire();
    seen.push(fronts().join());
  }
  const [comes, isIn] = ["1,0", "1,1"].map((one) => seen.indexOf(one));
  assert.ok(comes >= 0 && isIn > comes && !seen.includes("0,1"), "the old one stays whole under it");
  assert.equal(seen.at(-1), "1");
  const { its } = one.strip.shown;
  one.draw("hills", 310);
  one.fire();
  assert.equal(one.strip.shown.its, its, "an edge that's dragged a little shows more of the same");
});

test("with nobody at work the light still goes on: one draw of the sidebar for each step, none in between, and nothing fades but cars", (t) => {
  let now = new Date(2026, 11, 22, 12).getTime();
  t.mock.method(Date, "now", () => now);
  const one = standing([]);
  let [asked, fades] = [0, 0];
  one.cx.notify = () => {
    asked++;
    one.draw();
    if (one.strip.under || !one.strip.isIn) fades++;
  };
  const asks = (hours, scrolls = false) => {
    asked = 0;
    for (const end = now + hours * 60 * MINUTE; now < end; now += 5000) {
      one.strip.tick(one.cx, { log: [], scrolled: scrolls ? now : 0 }, now);
      one.fire();
    }
    return asked;
  };
  assert.equal(asks(3), 0, "all of it is the day's");
  assert.equal(asks(4, true), 0, "none while you scroll");
  now -= 4 * 60 * MINUTE;
  one.strip.lookedAt = 0;
  const turns = asks(4);
  assert.ok(turns >= 60 && turns <= 71, `${turns} for the evening and the night`);
  assert.ok(fades <= 3, `${fades}: only the evening's cars come in`);
  assert.equal(one.strip.shown.its.light, "night");
  assert.equal(asks(3), 0);
  assert.equal(asks(2), 6, "fewer cars from ten on, and again from eleven, each time with a fade");
  one.strip.leave();
  assert.equal(asks(12), 0, "none with the hills folded away");
});

test("no car shows on an animal that walks in front of the road, from its first step to its last", (t) => {
  let now = new Date(2026, 11, 22, 12).getTime(),
    [walks, near] = [0, 0];
  t.mock.method(Date, "now", () => now);
  const WIDE = 440,
    pets = Array.from({ length: 12 }, (_, i) => ({
      address: `a${i}`,
      name: `a${i}`,
      app: { icon: "icons/claude.svg", tint: false },
      state: "working",
      yours: null,
      since: 0,
      animal: LOOKS[i],
    })),
    one = standing(pets);
  one.draw("hills", WIDE);
  for (let i = 0; i < 200 && !one.strip.shown; i++) one.fire();
  const { strip } = one;
  for (let i = 0; i < 400 && walks < 60; i++) {
    now += 110_000;
    one.draw("hills", WIDE);
    if (!strip.roam.lives(now, { asleep: () => false, stays: [], plain: false })) continue;
    walks += strip.roam.walks.size;
    const roads = (boxes) => clearOf(placed(strip.shown.its, WIDE), boxes).filter(({ off }) => off),
      all = roads([]),
      left = roads(strip.liesOver(WIDE)),
      over = (slots) =>
        strip.inView().some((pet) => {
          const { left: x, up, across, size } = strip.spot(pet, WIDE),
            { tall } = bodyIn(pet, size);
          return slots.some(
            (it) => it.left < x + across && x < it.left + it.wide && it.bottom < up + tall && up < it.bottom + it.tall,
          );
        });
    while (strip.roam.goes) {
      near += Number(over(all));
      assert.ok(!over(left), `on walk ${walks}`);
      strip.roam.step(strip.roam.ms);
    }
  }
  assert.ok(walks > 20 && near > 5, `${walks} walks, and ${near} steps before the road`);
});

test("where the cars and the like are is worked out once while nobody moves, and is right as they walk", (t) => {
  let now = new Date(2026, 11, 22, 12).getTime(),
    worked = 0;
  t.mock.method(Date, "now", () => now);
  const WIDE = 440,
    { strip, draw, fire } = standing(Array.from({ length: 8 }, (_, i) => ({ ...pet(`a${i}`), animal: LOOKS[i] })));
  draw("hills", WIDE);
  for (let i = 0; i < 400; i++) fire();
  const { its } = strip.shown,
    same = { ...its };
  Object.defineProperty(its, "slots", { get: () => (worked++, same.slots) });
  const where = () =>
    kids(strip.lives("land", WIDE).at(-1))
      .flatMap((el) => (style(el, "left") === undefined ? kids(el) : [el])) // Those of one color are in a box.
      .map((el) => ["left", "bottom", "w"].map((side) => style(el, side)))
      .sort();
  for (let i = 0; i < 5; i++) where();
  assert.equal(worked, 1, "five draws of the sidebar");
  const moved = new Set();
  for (let i = 0; i < 300 && moved.size < 5; i++) {
    now += 110_000;
    if (strip.roam.lives(now, { asleep: () => false, stays: [], plain: false }))
      while (strip.roam.goes) strip.roam.step(strip.roam.ms);
    const afresh = clearOf(placed(same, WIDE), strip.liesOver(WIDE)),
      shows = where();
    assert.deepEqual(shows, afresh.map(({ left, bottom, wide }) => [left, bottom, wide]).sort());
    moved.add(JSON.stringify(shows));
  }
  assert.ok(moved.size >= 5, "they gave way in different places");
  assert.equal(worked, 1, "only what's under somebody changes as they walk");
});

test("what moves lies over and under the rest of it as the scene has it, like the sleigh over the stars", (t) => {
  let now = 0;
  t.mock.method(Date, "now", () => now);
  const over = (a, b) =>
    a.left < b.left + b.wide &&
    b.left < a.left + a.wide &&
    a.bottom < b.bottom + b.tall &&
    b.bottom < a.bottom + a.tall;
  let crossed = 0;
  for (const hour of [0, 1, 2, 3, 20, 21, 22, 23])
    for (const wide of [300, 362, 440, 480]) {
      now = new Date(2026, 11, 24, hour, 20).getTime();
      const { strip } = standing([]),
        where = (el) => ["left", "bottom", "w"].map((side) => style(el, side)).join();
      strip.lives("land", wide);
      const drawn = kids(strip.lives("land", wide).at(-1))
          .flatMap((el) => (style(el, "left") === undefined ? kids(el) : [el]))
          .map(where),
        all = clearOf(placed(strip.shown.its, wide), strip.liesOver(wide)),
        at = (one) => drawn.indexOf([one.left, one.bottom, one.wide].join());
      all.forEach((one, i) =>
        all.slice(i + 1).forEach((later) => {
          if (later.wheel !== "sleigh" || !over(one, later)) return;
          crossed++;
          assert.ok(at(one) < at(later), `${hour}, ${wide}: ${one.wheel}`);
        }),
      );
    }
  assert.ok(crossed, "some are in its way");
});

test("a walk has the sidebar drawn as it starts and ends only where it crosses what turns there", (t) => {
  let now = new Date(2026, 11, 22, 12).getTime();
  t.mock.method(Date, "now", () => now);
  const WIDE = 440,
    pets = Array.from({ length: 12 }, (_, i) => ({
      address: `a${i}`,
      name: `a${i}`,
      app: { icon: "icons/claude.svg", tint: false },
      state: "working",
      yours: null,
      since: 0,
      animal: LOOKS[i],
    })),
    one = standing(pets),
    { strip } = one,
    seen = { asked: 0, not: 0, askedLast: 0, notLast: 0 };
  one.draw("hills", WIDE);
  for (let i = 0; i < 200 && !strip.shown; i++) one.fire();
  const lies = () => JSON.stringify(clearOf(placed(strip.shown.its, WIDE), strip.liesOver(WIDE)));
  for (let i = 0; i < 300; i++) {
    now += 110_000;
    strip.lives("hills", WIDE);
    const was = lies();
    let asked = 0;
    const steps = [],
      cx = {
        ...one.cx,
        notify: (view) => (asked += Number(!view)),
        timer: { ...one.cx.timer, after: (_ms, fn) => steps.push(fn) },
      };
    strip.strolls(cx, now);
    const walks = strip.roam.walks.size;
    if (walks) assert.equal(asked, Number(lies() !== was));
    if (walks) seen[asked ? "asked" : "not"]++;
    if (asked) strip.lives("hills", WIDE); // As that draw lays it out.
    const along = lies();
    asked = 0;
    while (steps.length) steps.shift()(cx);
    assert.equal(strip.roam.goes, false);
    if (walks)
      assert.equal(asked, Number(lies() !== along), "what gave way is back, and with nothing to move nobody draws");
    if (walks) seen[asked ? "askedLast" : "notLast"]++;
  }
  assert.ok(Object.values(seen).every(Boolean), JSON.stringify(seen));
});

test("as there are more cars or fewer from one hour to the next they fade", (t) => {
  let now = new Date(2026, 11, 22, 21, 59).getTime();
  t.mock.method(Date, "now", () => now);
  const one = standing([]);
  one.draw();
  for (let i = 0; i < 300 && !(one.strip.shown && one.strip.isIn && !one.strip.under); i++) {
    one.fire();
    one.draw();
  }
  const was = one.strip.shown.its;
  now += 2 * MINUTE;
  for (let i = 0; i < 300 && one.strip.shown.its === was; i++) {
    one.strip.tick(one.cx, { log: [], scrolled: 0 }, (now += 5000));
    one.fire();
    one.draw();
  }
  assert.ok(one.strip.shown.its.many < was.many);
  assert.equal(one.strip.under?.its, was);
});

test("while one hour goes over into the next both skies show, and never less than a whole one", (t) => {
  let now = 0;
  t.mock.method(Date, "now", () => now);
  const day = new Date(2026, 11, 22).getTime(),
    skies = (hour) => {
      now = day + hour * 60 * MINUTE;
      const one = standing([]);
      return findAll(one.strip.sky(300, 200), (n) => n.elementId?.startsWith("hills-sky-")).map((n) => [
        n.elementId.slice("hills-sky-".length),
        style(n, "opacity"),
      ]);
    };
  assert.deepEqual(skies(12), [["sky-day.png", 1]]);
  let mixed = 0;
  for (let hour = 15; hour < 19; hour += 0.05) {
    const all = skies(hour);
    assert.ok(all.length <= 2);
    if (all.length < 2) continue;
    mixed++;
    const [under, over] = all.map(([, part]) => part);
    assert.ok(1 - (1 - under) * (1 - over) > 0.94, `${under} ${over}`);
  }
  assert.ok(mixed > 20, `${mixed}`);
});

test("a layer that says it looks the same draws the same, whatever happens meanwhile, and at rest each says so", () => {
  const pets = [pet("a"), pet("b", "idle")],
    one = standing(pets),
    LAYERS = ["back", "fog", "front", "crew"],
    seen = new Map();
  let wide = 300;
  const look = () => {
    one.draw("hills", wide);
    return LAYERS.map((layer) => one.strip.look(layer, wide));
  };
  const check = () => {
    one.draw("hills", wide);
    LAYERS.forEach((layer) => {
      const said = `${layer} ${one.strip.look(layer, wide)}`,
        el = one.layer(layer, wide),
        its = JSON.stringify(whole(el));
      if (seen.has(said)) assert.equal(its, seen.get(said), said);
      seen.set(said, its);
    });
  };
  const rests = look();
  check();
  assert.deepEqual(look(), rests, "nothing happened");
  assert.equal(one.strip.look("people", wide), null);
  const crewOnly = (change) => {
    const was = look();
    change();
    const now = look();
    assert.deepEqual(
      LAYERS.filter((_layer, i) => was[i] !== now[i]),
      ["crew"],
    );
    check();
  };
  crewOnly(() => (pets[1].state = "blocked"));
  crewOnly(() => pets.push(pet("c")));
  one.told.shipped = 0;
  check();
  one.told.shipped = 3;
  for (let i = 0; i < 300; i++) {
    one.fire();
    check();
  }
  assert.notEqual(look()[0], rests[0], "another land");
  wide = 340;
  for (let i = 0; i < 300; i++) {
    one.fire();
    check();
  }
  assert.ok(seen.size > 8, `${seen.size}`);
});

test("each stays where it is as its work starts, stops and moves on, and two side by side work after one another", () => {
  const animal = "wolf",
    pets = [pet("a", "working", { animal, steps: [{ id: "build", at: "now" }] }), pet("b")],
    one = standing(pets),
    spot = (i = 0) => one.strip.spot(pets[i], 320),
    was = spot();
  assert.notEqual(was.late, spot(1).late);
  for (const [state, id] of [
    ["working", "review"],
    ["blocked", "review"],
    ["done", "review"],
    ["idle", "build"],
  ]) {
    pets[0] = pet("a", state, { animal, steps: [{ id, at: "now" }] });
    one.draw();
    assert.deepEqual([spot().left, spot().up, spot().x], [was.left, was.up, was.x], state);
  }
});

test("with only the ground HQ stands in the middle of them, and nobody there is moved by the others", () => {
  const all = [pet("a"), pet("hq", "idle", { hq: true }), pet("b"), pet("c")],
    has = placesOf(new Map(), all, 4);
  assert.equal(has.get("hq"), 1);
  assert.deepEqual([...has.values()].sort(), [0, 1, 2, 3]);
  assert.deepEqual(placesOf(has, all.toReversed(), 4), has);
  assert.deepEqual([...placesOf(new Map(), all, 2).keys()].sort(), ["a", "b"], "a narrow one is for who's at work");
});

test("how one at work stands still doesn't depend on when it stopped", () => {
  const one = standing([pet("a", "working", { animal: "horse" })]),
    crew = () => JSON.stringify(whole(find(one.layer("crew", 300), "hills-crew-a"))),
    rests = crew();
  one.strip.moves.at = 11 * 140;
  assert.equal(crew(), rests);
  Object.assign(one.strip.moves, { goes: true });
  assert.notEqual(crew(), rests, "and on it goes");
});

test("on the hills HQ flies over everybody, and goes over to whoever has just reported", () => {
  const hq = pet("hq", "working", { hq: true, animal: HQ_ANIMAL }),
    pets = [hq, ...["wolf", "lion"].map((animal, i) => pet(`a${i}`, "working", { animal, since: 5 }))],
    one = standing(pets);
  one.draw("hills", 440);
  const { size, isUp, up } = one.strip.spot(hq, 440);
  assert.deepEqual([size, isUp], ["air", true]);
  for (const its of one.strip.inView()) if (!its.hq) assert.ok(one.strip.spot(its, 440).up < up);
  one.draw("hills", 440);
  assert.equal(one.strip.roam.calls, null, "nobody has reported");
  pets[2] = { ...pets[2], state: "done", since: 9 };
  one.draw("hills", 440);
  assert.equal(one.strip.roam.calls, one.strip.spot(pets[2], 440).x);
  one.strip.roam.calls = null;
  one.draw("hills", 440);
  assert.equal(one.strip.roam.calls, null, "once for each");
  pets[1] = { ...pets[1], state: "done", since: 20 };
  one.draw("hills", 440);
  one.strip.roam.calls = null;
  pets[1] = { ...pets[1], state: "working", since: 30 };
  one.draw("hills", 440);
  assert.equal(one.strip.roam.calls, null, "the one before it is no news once the last goes on");
});

test("HQ flies to the place at the front where one that needs you is going, and not to where it was", () => {
  const hq = pet("hq", "working", { hq: true, animal: HQ_ANIMAL }),
    pets = [hq, ...THINGS.slice(0, 12).map((animal, i) => pet(`a${i}`, "working", { animal, since: 5 }))],
    one = standing(pets);
  one.now(MINUTE);
  one.draw("hills", 368);
  let far = 0;
  for (let i = 1; i < pets.length; i++) {
    const { address } = pets[i],
      was = one.strip.spot(pets[i], 368).x;
    pets[i] = { ...pets[i], state: "blocked", since: 100 + i };
    one.draw("hills", 368);
    const { x } = one.strip.roam.placeOf(address);
    assert.equal(one.strip.roam.calls, x, address);
    if (Math.abs(x - was) > 40) far++;
    pets[i] = { ...pets[i], state: "working", since: 100 + i };
    one.draw("hills", 368);
  }
  assert.ok(far > 0, "some had a way to go");
});

test("a bubble clears the red mark of the next animal that needs you", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOON });
  const pets = [pet("nav", "blocked", { animal: "dolphin" }), pet("tax", "blocked", { animal: "giraffe" })];
  for (const form of ["low", "hills"]) {
    const one = standing(pets);
    one.settle(form, 300);
    one.strip.bubble = { who: "nav", key: "asks nav", says: "Nav flicker needs you", up: true };
    const scene = one.draw(form, 300),
      words = find(scene, "hills-says"),
      other = find(scene, "hills-crew-tax"),
      [mark] = findAll(other, (n) => n.calls?.some(([name]) => name === "rounded_full")),
      x = style(other, "left") + style(mark, "left"),
      top = style(other, "bottom") + style(mark, "bottom") + style(mark, "size");
    assert.ok(x >= style(words, "left") && x < style(words, "left") + style(words, "w"));
    assert.ok(style(words, "bottom") > top, `${form}: bubble at ${style(words, "bottom")}, mark up to ${top}`);
  }
});

test("an eagle in the air can be pointed at wherever it is, also while HQ says something under it", () => {
  for (const wide of [234, 300, 368, 440]) {
    const hq = pet("hq", "blocked", { hq: true, animal: HQ_ANIMAL, yours: { id: 1064 } }),
      eagle = pet("e", "working", { animal: "eagle" }),
      one = standing([hq, eagle]);
    one.draw("hills", wide);
    const { roam } = one.strip;
    let pairs = 0;
    for (const over of roam.spots.filter(({ animal }) => animal === HQ_ANIMAL))
      for (const air of roam.spots.filter(({ animal }) => animal === "eagle"))
        for (const says of ["HQ needs you: 1064", "Twenty seven letters it has"]) {
          roam.at = new Map([["hq", over.id]]);
          if (!roam.isClear(air)) continue;
          roam.at.set("e", air.id);
          roam.walks.clear();
          one.strip.bubble = { who: "hq", says, up: true, until: Infinity };
          const press = find(one.draw("hills", wide), "hills-pet-e");
          assert.ok(press && style(press, "h") >= 16, `${air.id} with HQ ${over.id} at ${wide}`);
          const words = one.strip.saysAt(wide),
            left = style(press, "left");
          if (left < words.left + words.px && words.left < left + style(press, "w"))
            assert.ok(style(press, "bottom") >= words.bottom + 20, "and never through the words");
          pairs++;
        }
    assert.ok(pairs, `${wide}`);
  }
});

test("there's enough to hit of everyone, however small, and no two of those are over each other, at any width with any number", () => {
  const lap = (a, b) =>
    a.left < b.left + b.wide &&
    b.left < a.left + a.wide &&
    a.bottom < b.bottom + b.tall &&
    b.bottom < a.bottom + a.tall;
  for (const wide of [240, 300, 368, 410, 440, 576, 760])
    for (const count of [3, 8, 16]) {
      const pets = [
          pet("hq", "working", { hq: true, animal: HQ_ANIMAL }),
          ...THINGS.slice(0, count).map((animal, i) => pet(`a${i}`, i % 5 === 1 ? "blocked" : "working", { animal })),
        ],
        one = standing(pets);
      one.draw("hills", wide);
      const hits = one.strip.inView().map((its) => ({ ...one.strip.hitOf(its, wide), animal: its.animal }));
      if (wide >= 410) assert.equal(hits.length, count + 1, `all of them are there at ${wide}`);
      for (const hit of hits) {
        assert.ok(hit.wide >= 24 && hit.tall >= 24, `${hit.animal}: ${hit.wide} by ${hit.tall}`);
        assert.ok(hit.left >= 0 && hit.left + hit.wide <= wide, `${hit.animal} at ${wide}`);
        for (const other of hits)
          assert.ok(other === hit || !lap(hit, other), `${hit.animal} and ${other.animal} at ${wide} of ${count}`);
      }
    }
});

test("up the hills and far out at sea they're smaller than at the front, and one in the air is as large as it flies", () => {
  const pets = [
      pet("hq", "working", { hq: true, animal: HQ_ANIMAL }),
      ...THINGS.slice(0, 16).map((animal, i) => pet(`a${i}`, "working", { animal })),
    ],
    one = standing(pets);
  one.draw("hills", 410);
  const sizes = new Set();
  for (const its of one.strip.inView()) {
    const { size, up, isUp } = one.strip.spot(its, 410);
    assert.equal(size, isUp ? "air" : up < (AT_SEA.has(its.animal) ? 56 : 32) ? "near" : "far", its.animal);
    assert.equal(isUp, its.hq || its.animal === "eagle", its.animal);
    sizes.add(size);
  }
  assert.equal(sizes.size, 3);
});

test("with more of the sea than the bay has room for, the others are at the front in water of their own and nobody is left out", () => {
  const pets = [
      pet("hq", "working", { hq: true, animal: HQ_ANIMAL }),
      ...["wolf", "lion", "cat", "bear", "zebra", ...AT_SEA].map((animal, i) => pet(`a${i}`, "working", { animal })),
    ],
    one = standing(pets);
  one.draw("hills", 410);
  assert.equal(one.strip.inView().length, pets.length);
  for (const its of pets.filter(({ animal }) => AT_SEA.has(animal))) {
    const { up, pond } = one.strip.spot(its, 410),
      isAtSea = one.strip.roam.spots.some((spot) => spot.isSea && spot.up === up);
    assert.equal(pond === null, isAtSea, `${its.animal} is at sea or in a pond, and on no hill`);
  }
});

test("a pond is there for each that lives in the water and isn't at sea, stays in the ground as one hops, and HQ and the others have none", (t) => {
  // At noon, since a pond is two pictures while one light turns into the next.
  t.mock.method(Date, "now", () => NOON);
  const pets = [
      pet("hq", "working", { hq: true, animal: HQ_ANIMAL }),
      pet("wolf", "working", { animal: "wolf" }),
      ...["whale", "seal"].map((animal) => pet(animal, "blocked", { animal })),
      pet("octopus", "working", { animal: "octopus" }),
    ],
    one = standing(pets),
    ponds = () =>
      findAll(one.strip.crew(theme(), 410), (n) => n.kind === "image" && /pond-front/.test(n.arg)).map((n) => [
        style(n, "left"),
        style(n, "bottom"),
      ]);
  one.draw("hills", 410);
  const { roam } = one.strip,
    before = ponds();
  assert.equal(before.length, 2, "the whale's and the seal's, who ask");
  roam.trick = { address: "whale", animal: "whale", what: "joy", i: 1 };
  assert.notEqual(roam.where("whale").up, roam.placeOf("whale").up, "in the air");
  assert.deepEqual(ponds(), before);
  const { x, up } = roam.placeOf("octopus");
  roam.trick = null;
  roam.walks.set("octopus", {
    from: { x, up: up + 4 },
    to: { x: 200, up: 14 },
    points: Array.from({ length: 7 }, (_, i) => (i < 3 ? { x, up: up + 4 } : { x: 200, up: 14 })),
    n: 6,
    i: 0,
    ms: 280,
    spot: null,
    isDive: true,
  });
  assert.equal(roam.pondOf("octopus"), null, "nor out at sea where it was called in the middle of a hop");
  roam.walks.set("seal", {
    from: { x: -24, up: 14 },
    to: { x: 200, up: 14 },
    points: Array.from({ length: 7 }, (_, i) => ({ x: i < 3 ? -24 : 200, up: 14 })),
    n: 6,
    i: 0,
    ms: 280,
    spot: null,
    isDive: true,
  });
  assert.equal(roam.pondOf("seal"), null, "nor past the edge");
});

test("past the places at the front the rest are out on the land, so all are there at the width it usually has, and one of them comes to the front to ask", () => {
  const animal = ["dog", "cat", "wolf", "giraffe", "elephant", "gorilla", "whale", "bear", "lion", "panda", "zebra"],
    pets = [
      pet("hq", "working", { hq: true, animal: HQ_ANIMAL }),
      ...animal.map((one, i) => pet(`a${i}`, i > 7 ? "idle" : "working", { animal: one })),
    ],
    one = standing(pets);
  one.draw("hills", 410);
  const spots = () => one.strip.inView().map((its) => ({ ...one.strip.spot(its, 410), address: its.address }));
  assert.equal(spots().length, 12);
  for (const { left, address } of spots()) assert.ok(left >= 0 && left + 20 <= 410, `${address} at ${left}`);
  assert.equal(new Set(spots().map(({ left, up }) => `${left} ${up}`)).size, 12, "nobody on somebody else");
  const [last] = [...one.strip.places].find(([one, place]) => one !== "hq" && place >= 8),
    i = pets.findIndex(({ address }) => address === last);
  pets[i] = { ...pets[i], state: "blocked" };
  one.draw("hills", 410);
  assert.ok(one.strip.places.get(last) < 8, "it has a place at the front now");
  assert.ok(spots().find(({ address }) => address === last).up < 40);
});

test("one out on the land whose work goes wrong comes to the front to say so", () => {
  const pets = [
      pet("hq", "working", { hq: true, animal: HQ_ANIMAL }),
      ...["dog", "cat", "wolf", "bear", "lion", "panda", "zebra"].map((animal, i) =>
        pet(`a${i}`, ["blocked", "waiting", "idle"][i] ?? "working", { animal }),
      ),
    ],
    one = standing(pets);
  one.draw("hills", 300);
  const front = 6,
    [last] = [...one.strip.places].find(([one, place]) => one !== "hq" && place >= front),
    i = pets.findIndex(({ address }) => address === last);
  pets[i] = { ...pets[i], state: "wrong" };
  one.draw("hills", 300);
  assert.ok(one.strip.places.get(last) < front, "with one that's blocked there too");
  assert.ok(one.strip.places.get("a0") < front);
});

test("a press on one goes to its session, and only hills with something shipped open its list", () => {
  const one = standing([pet("a", "working"), pet("b", "idle", { app: { icon: "icons/opencode.svg", tint: true } })]);
  find(one.draw(), "hills-pet-a").handlers.on_click(null, one.cx);
  find(one.draw(), "hills-strip").handlers.on_click(null, one.cx);
  assert.deepEqual(one.went, ["a", "shipped"]);
  const none = standing([pet("a")], { shipped: 0 });
  assert.equal(find(none.draw(), "hills-strip").handlers.on_click, undefined);
  assert.equal(find(one.draw(null), "hills-pet-a"), null);
});

test("each keeps its place, and new ones start in the middle", () => {
  const two = placesOf(new Map(), [pet("a"), pet("b", "idle")], 5);
  assert.deepEqual(Object.fromEntries(two), { a: 2, b: 1 });
  const more = placesOf(two, [pet("c", "blocked"), pet("b", "done"), pet("a", "idle")], 5);
  assert.deepEqual(Object.fromEntries(more), { a: 2, b: 1, c: 3 });
  const one = placesOf(more, [pet("a", "idle"), pet("c", "blocked"), pet("b")], 1);
  assert.deepEqual([...one], [["c", 0]], "in a narrower sidebar");
  const three = placesOf(new Map(), [pet("a"), pet("b"), pet("c")], 3),
    still = placesOf(three, [pet("new"), pet("a"), pet("b"), pet("c")], 3);
  assert.deepEqual(Object.fromEntries(still), Object.fromEntries(three), "one just as urgent takes nobody's place");
});

test("one who speaks and loses the place leaves the others as they are", () => {
  const pets = [
      pet("a", "blocked"),
      pet("b", "blocked"),
      pet("c", "working", { steps: [{ id: "build", at: "now" }] }),
      pet("d", "working", { steps: [{ id: "plan", at: "now" }] }),
      pet("e", "idle"),
    ],
    one = standing(pets);
  one.strip.bubble = { who: "e", says: "done" };
  one.draw();
  pets.push(...[..."fghi"].map((id) => pet(id, "blocked")));
  const drawn = one.draw();
  assert.equal(find(drawn, "hills-pet-e"), null);
  assert.ok(style(find(drawn, "hills-pet-a"), "h") > 0);
});

test("with more of them than places each that needs you has one, then there's one of each kind, and then the most urgent", () => {
  const asks = [..."abcdef"].map((id) => pet(id, "blocked")),
    others = [pet("works"), pet("works-too"), pet("rests", "idle"), pet("ended", "done")],
    who = (all, places, was = new Map()) => [...placesOf(was, all, places).keys()].sort();
  assert.deepEqual(who([...others, asks[0], asks[1]], 5), ["a", "b", "ended", "rests", "works"]);
  assert.deepEqual(
    who([...others, ...asks], 7),
    ["a", "b", "c", "d", "e", "ended", "f"],
    "all who need you, and one more",
  );
  assert.deepEqual(who([...others, ...asks, { ...pet("hq"), hq: true }], 7), [..."abcdef", "hq"]);
  assert.deepEqual(who([...others, ...asks], 2), ["a", "b"]);
  const was = placesOf(new Map(), others, 4);
  assert.ok(who([...others, asks[0]], 4, was).includes("a"), "also once all the places are taken");
});

test("what's most urgent is said first, each thing once a day, and what can wait leaves a long time between", () => {
  const told = {
      now: NOON,
      missed: 3,
      day: { count: 12, beats: true, most: false, more: 4 },
      pets: [pet("a", "wrong"), pet("b", "blocked", { yours: { id: 205 } }), pet("c", "blocked"), pet("d")],
    },
    said = new Set(),
    all = [];
  for (let next; (next = sayingOf(told, said, 30 * MINUTE)); said.add(next.key)) all.push([next.who, next.says]);
  assert.deepEqual(all.slice(0, 4), [
    ["b", "B needs you: 205"],
    ["c", "C needs you"],
    ["a", "Something went wrong"],
    [null, "3 shipped while you were away"],
  ]);
  assert.deepEqual(all.slice(4), [[null, "4 more shipped than yesterday"]]);
  assert.equal(
    sayingOf({ ...told, day: { ...told.day, most: true } }, said, 30 * MINUTE).says,
    "The most shipped in a week",
  );
  assert.equal(sayingOf(told, new Set(), 2 * MINUTE).says, "B needs you: 205");
  assert.equal(sayingOf(told, new Set(), 20_000), null, "several who need you don't talk at once");
  assert.equal(sayingOf({ ...told, pets: [] }, new Set(), 2 * MINUTE).says, "3 shipped while you were away");
  assert.equal(sayingOf({ ...told, pets: [], missed: 0 }, new Set(), 2 * MINUTE), null);
  const again = { ...told, pets: [pet("b", "blocked", { yours: { id: 206 } })] };
  assert.equal(sayingOf(again, said, 30 * MINUTE).says, "B needs you: 206", "another question is something new");
});

test("what one at work says is its own line in the list, by turns, and what ends is said while it's news", () => {
  const pets = [
      pet("a", "working", { line: "Tests pass" }),
      pet("b", "working", { line: "Pushing" }),
      pet("c"),
      pet("d", "idle", { line: "Asked about the banner" }),
    ],
    told = { now: NOON, missed: 0, day: null, pets },
    first = (more = {}, said = new Set(), rested = 5 * MINUTE) => sayingOf({ ...told, ...more }, said, rested),
    seen = new Map();
  for (let i = 0; i < 40; i++) {
    const { who, says } = first({ now: NOON + i * 4 * MINUTE });
    seen.set(who, says);
  }
  assert.deepEqual(
    [...seen].sort(),
    [
      ["a", "Tests pass"],
      ["b", "Pushing"],
    ],
    "only who works and has a line",
  );
  assert.equal(first({}, new Set(), 3 * MINUTE), null, "no more than once every few minutes");
  assert.equal(first({ pets: [pets[0]] }, new Set([first({ pets: [pets[0]] }).key])), null, "and nothing twice");
  const ended = (more) =>
    first({ pets: [pet("a", "done", { line: "Pushed the fix", ...more })] }, new Set(), 2 * MINUTE);
  assert.equal(ended().says, "Pushed the fix");
  assert.equal(ended({ line: null }).says, "Finished");
  assert.equal(ended({ since: NOON - 5 * MINUTE }), null);
  assert.equal(ended({ hq: true }), null, "HQ ends a turn at every message");
});

test("a long line is cut to its first sentence, or after a whole word", () => {
  for (const [line, says] of [
    ["Tests pass", "Tests pass"],
    ["Tests pass.", "Tests pass"],
    ["Tests pass. Now the picture for the page", "Tests pass"],
    ["Reworking question 4: Reading the board and more", "Reworking question 4"],
    ["Reading all of the messages the board has had", "Reading all of the messages…"],
    [null, ""],
  ])
    assert.equal(brief(line), says);
});

test("what was said today stays said through the update that named it the hills, and only today", () => {
  host.reset({ window: { visible: true } });
  const strip = new HillsStrip(),
    day = 24 * 60 * MINUTE;
  strip.keep(NOON, new Set(["shipped 3"]));
  localStorage.setItem("town.said", localStorage.getItem("hills.said"));
  localStorage.removeItem("hills.said");
  assert.deepEqual([...strip.said(NOON)], ["shipped 3"]);
  assert.deepEqual([...strip.said(NOON + day)], []);
  strip.keep(NOON + day, new Set(["shipped 9"]));
  assert.deepEqual([...strip.said(NOON + day)], ["shipped 9"]);
  assert.equal(localStorage.getItem("town.said") ?? null, null);
});

// The strip with a picture of the hills and these standing there, and time that goes by in ticks.
function standing(pets, { log = [], shipped = 1, day = null } = {}) {
  const told = { shipped };
  host.reset({ window: { visible: true } });
  localStorage.removeItem("hills.said");
  let active = true,
    now = NOON;
  globalThis.window = { ...globalThis.window, is_window_active: () => active };
  const timers = [],
    cx = { notify() {}, spawn() {}, stop_propagation() {}, timer: { after: (_ms, fn) => timers.push(fn) } },
    strip = new HillsStrip(),
    motion = new Motion(),
    // Drawn as the list draws it, with what it started by then over.
    draw = (form = "hills", wide = 300, colors = {}) => {
      const t = motion.on(new Proxy(theme(), { get: (its, name) => colors[name] ?? its[name] }), cx);
      strip.set(t, { form, wide, pets, shipped: told.shipped, day, cx });
      // As the sidebar has them, one over the other.
      return div()
        .w(wide)
        .h(placeOf(form))
        .children([
          strip.back(t, wide),
          strip.fog(t, wide),
          strip.front(t, wide, () => went.push("shipped")),
          strip.crew(t, wide),
          strip.people(t, { wide, open: (address) => went.push(address), answer: (one) => went.push(one) }),
        ]);
    },
    went = [],
    fire = () => {
      for (const fn of timers.splice(0)) fn(cx);
    };
  // Until the hills are made and all the way in.
  const settle = (...how) => {
    draw(...how);
    for (let i = 0; i < 400 && timers.length; i++) {
      fire();
      draw(...how);
    }
  };
  settle();
  return {
    settle,
    strip,
    motion,
    told,
    draw,
    layer: (name, wide) => strip[name](motion.on(theme(), cx), wide, () => {}),
    went,
    fire,
    lose: () => timers.splice(0), // As they are when the view they came from goes.
    cx,
    // What it says `ms` later, with a tick every second or sooner, as the sidebar has them.
    after(ms, { scrolled = 0 } = {}) {
      for (const end = now + ms; now < end;) {
        now = Math.min(end, now + 1000);
        strip.tick(cx, { log, scrolled }, now);
        fire();
      }
      const says = find(draw(), "hills-says");
      return says && text(says);
    },
    // The first thing it says in the next `ms`, or null.
    says(ms) {
      for (let left = ms; left > 0; left -= 1000) {
        const says = this.after(1000);
        if (says) return says;
      }
      return null;
    },
    now: (ms) => (now += ms),
    // Minimized, or asleep: nothing asks anything of it.
    gone(ms) {
      now += ms;
    },
    front(is) {
      active = is;
    },
  };
}

test("one of them says it for a few seconds and never again that day, not while you point there or scroll, and no longer once you're gone", () => {
  const pets = [pet("a", "blocked", { yours: { id: 205 } })],
    one = standing(pets);
  one.strip.over = true;
  assert.equal(one.says(MINUTE), null);
  one.strip.over = false;
  assert.equal(one.after(1000, { scrolled: NOON + MINUTE }), null);
  assert.equal(one.says(5000), "A needs you: 205");
  assert.equal(one.after(5000), "A needs you: 205");
  find(one.draw(), "hills-says-in").handlers.on_click(null, one.cx);
  assert.equal(one.went[0].yours.id, 205, "a press goes to the question");
  const reads = (is) => find(one.draw(), "hills-says-in").handlers.on_hover(is, one.cx);
  reads(true);
  assert.equal(one.after(10_000), "A needs you: 205", "one you point at stays");
  reads(false);
  assert.equal(one.after(2000), null);
  assert.equal(one.says(60 * MINUTE), null);
  pets.push(pet("b", "blocked"), pet("c", "blocked"));
  one.draw();
  assert.equal(one.says(3000), "B needs you");
  one.front(false);
  assert.equal(one.after(1000), null, "Herdr is behind another window");
  one.front(true);
  assert.equal(one.says(50_000), null, "two of them don't talk at once");
  assert.equal(one.says(15_000), "C needs you");
  find(one.draw(), "hills-pet-b").handlers.on_hover(true, one.cx);
  assert.equal(one.strip.bubble.up, true, "it's another's");
  find(one.draw(), "hills-pet-c").handlers.on_hover(true, one.cx);
  assert.equal(one.strip.bubble.up, false, "its tooltip takes its bubble's place");
});

test("what one says is gone once it isn't so, even with the pointer on it", () => {
  for (const goes of [(pets) => pets.splice(0, 1, pet("a")), (pets) => pets.splice(0, 1)]) {
    const pets = [pet("a", "blocked", { yours: { id: 205 } })],
      one = standing(pets);
    assert.equal(one.says(3000), "A needs you: 205");
    one.strip.over = true;
    goes(pets);
    if (!pets.length) assert.equal(find(one.draw(), "hills-says"), null, "it doesn't move to the hills' middle first");
    one.draw();
    assert.equal(one.after(2000), null);
  }
});

test("what one says is over nobody's place to press, and says who it is on a rest", () => {
  const pets = [pet("a", "blocked"), pet("b"), pet("c", "idle"), pet("d", "done")],
    one = standing(pets),
    box = (drawn, id) => ["bottom", "h", "left", "w"].map((name) => style(find(drawn, id), name));
  assert.ok(box(one.draw(), "hills-pet-b")[1] >= 24, "the whole of it, and nothing over it");
  assert.equal(one.says(3000), "A needs you");
  for (const form of ["hills"])
    for (const wide of [200, 300, 485]) {
      const drawn = one.draw(form, wide),
        [from, , start, across] = box(drawn, "hills-says");
      for (const address of one.strip.places.keys()) {
        const [bottom, high, left, wide] = box(drawn, `hills-pet-${address}`),
          isBeside = left + wide <= start || left >= start + across;
        assert.ok(
          isBeside || bottom + high <= from,
          `${address}: ${high} from ${bottom} up, and what's said starts at ${from}`,
        );
        assert.ok(high >= 22, `${address} is still easy to press`);
      }
      assert.match(find(drawn, "hills-says").tip ?? "none", /^A\nNeeds you/);
    }
});

test("in the narrowest sidebar what's said is cut at its end, and nowhere wider", () => {
  const one = standing([pet("a", "blocked", { name: "Fix the sidebar so long names never get cut" })]);
  assert.equal(one.says(3000), "Fix the sidebar so… needs you", "a long name is cut, and never what it says");
  one.strip.bubble = { key: "missed", who: null, says: "27 shipped while you were away", at: NOON, up: true };
  const wide = (all) => style(find(one.draw("hills", all), "hills-says"), "w");
  assert.equal(wide(400), wide(300));
  assert.ok(wide(160) <= 160 - 2 * EDGE);
});

test("what's said comes and goes with the animals, and the whole list is drawn only where what moves has to give way to the words", (t) => {
  let now = 0;
  t.mock.method(Date, "now", () => now);
  const places = [];
  for (const hour of [1, 7, 12, 18, 22])
    for (const wide of [200, 300, 362, 440, 480]) {
      now = new Date(2027, 0, 2, hour).getTime();
      const one = standing([pet("a", "blocked")]),
        { strip } = one,
        case_ = `${hour}:00, ${wide}`;
      one.motion.own = { entity: "the animals" };
      one.settle("hills", wide);
      strip.lives("land", wide);
      // What moves as it has to be just now, with what drifts under the words faded, and as the list last drew it.
      const due = () => JSON.stringify(clearOf(placed(strip.shown.its, wide), strip.liesOver(wide))),
        asked = () => globalThis.tcStood.tally.get("asked for by what an animal on the hills says")?.[0] ?? 0;
      let shows = due(),
        drawn = [];
      one.cx.notify = (view) => {
        drawn.push(view ?? "the list");
        if (!view) {
          strip.lives("land", wide);
          shows = due();
        }
      };
      const step = (does) => {
        const was = shows,
          before = asked();
        drawn = [];
        does();
        const isList = asked() > before;
        places.push(isList);
        assert.ok(drawn.includes("the animals") || isList, `${case_}: what's said shows`);
        assert.equal(shows, due(), `${case_}: nothing moves over the words, and what gave way is back`);
        if (isList) assert.notEqual(shows, was, `${case_}: with nothing to move the list isn't drawn`);
      };
      // What the hills themselves say has no speaker, and hangs in the middle, where the clouds are.
      const next = { key: "missed", who: null, says: "A needs you", at: now };
      for (const up of [false, true, false]) {
        step(() => {
          strip.bubble = { ...next, up };
          strip.drawSaid(one.cx);
        });
      }
      step(() => {
        strip.bubble = null;
        strip.drawSaid(one.cx);
      });
      // And by one of them, in each of its four steps: there, up, fading and gone.
      step(() => strip.tick(one.cx, { log: [], scrolled: 0 }, (now += MINUTE)));
      assert.equal(strip.bubble.says, "A needs you");
      step(() => one.fire());
      assert.ok(strip.bubble.up);
      step(() => strip.hush(one.cx, (now += MINUTE)));
      step(() => one.fire());
      assert.equal(strip.bubble, null);
    }
  assert.deepEqual([places.includes(true), places.includes(false)], [true, true], "both happen here");
});

test("nobody says anything while your pointer or keys are busy in the sidebar, or with less motion asked for", (t) => {
  const quiet = () => standing([pet("a", "blocked")]);
  const pointer = quiet();
  let x = 50;
  globalThis.window.mouse_position = () => ({ x: ++x, y: 100 });
  assert.equal(pointer.says(MINUTE), null, "the pointer goes over the list");
  globalThis.window.mouse_position = () => ({ x: 50, y: 100 });
  assert.equal(pointer.says(5000), "A needs you", "and once it rests");
  const elsewhere = quiet();
  globalThis.window.mouse_position = () => ({ x: ++x + 900, y: 100 });
  assert.equal(elsewhere.says(5000), "A needs you", "over a page it's none of the sidebar's business");
  const typing = quiet(),
    boxes = globalThis[Symbol.for("tc.typing")];
  boxes.test = { box: { input: { value: () => "half a sentence" }, pane: null } };
  t.after(() => delete boxes.test);
  assert.equal(typing.says(MINUTE), null);
  delete boxes.test;
  const calm = quiet();
  setStill(true);
  t.after(() => setStill(false));
  assert.equal(calm.says(MINUTE), null);
});

test("one you point at looks at you, a longer rest pats it once, and a press still goes to its session", () => {
  const pets = [
      pet("a", "working", { animal: "wolf" }),
      pet("b", "idle", { animal: "cat", since: NOON - 60 * MINUTE }),
    ],
    one = standing(pets),
    as = (i) => one.strip.spot(pets[i], 300).as,
    heart = () => one.strip.pat?.i ?? 0,
    points = (id, over) => find(one.draw(), `hills-pet-${id}`).handlers.on_hover(over, one.cx);
  assert.deepEqual([as(0), as(1)], ["works", "naps"]);
  points("a", true);
  assert.equal(as(0), "faces");
  assert.equal(heart(), 0, "not right away");
  let [most, times] = [0, 0];
  for (let i = 0, was = 0; i < 40; i++) {
    one.fire();
    if (heart() && !was) times++;
    most = Math.max(most, (was = heart()));
  }
  assert.ok(most > 3 && times === 1, `${times} times, up to ${most}`);
  assert.equal(heart(), 0, "and it's gone by itself");
  points("b", true);
  assert.deepEqual([as(0), as(1)], ["works", "lies"], "one that sleeps opens its eyes");
  points("b", false);
  one.fire();
  assert.equal(heart(), 0, "the pointer left before that");
  find(one.draw(), "hills-pet-b").handlers.on_click(null, one.cx);
  assert.deepEqual(one.went, ["b"]);
});

test("one that's done is glad once, and one that slept stretches as it starts again", () => {
  const pets = [
      pet("a", "working", { animal: "wolf" }),
      pet("b", "idle", { animal: "cat", since: NOON - 60 * MINUTE }),
    ],
    one = standing(pets),
    due = () => one.strip.roam.due.splice(0).map(({ address, what }) => [address, what]);
  due();
  pets[0] = { ...pets[0], state: "done" };
  one.draw();
  one.draw();
  assert.deepEqual(due(), [["a", "joy"]]);
  pets[1] = { ...pets[1], state: "working", since: NOON };
  one.draw();
  one.draw();
  assert.deepEqual(due(), [["b", "wakes"]]);
  pets[0] = { ...pets[0], state: "working" };
  one.draw();
  assert.deepEqual(due(), [], "one that only just lay down is simply back at it");
});

test("one you read goes also when the pointer leaves past the window's edge, which Herdr doesn't say", () => {
  const one = standing([pet("a", "blocked")]),
    was = globalThis.window;
  assert.equal(one.says(3000), "A needs you");
  one.strip.box = { x: 0, y: 900, width: 485, height: 100 };
  globalThis.window = { ...was, mouse_position: () => ({ x: 100, y: 950 }) };
  try {
    find(one.draw(), "hills-says-in").handlers.on_hover(true, one.cx);
    assert.equal(one.after(10_000), "A needs you");
    globalThis.window.mouse_position = () => ({ x: -5, y: 950 });
    assert.equal(one.after(2000), null);
  } finally {
    globalThis.window = was;
  }
});

test("a line isn't cut to a word before its first colon or a number of a list", () => {
  assert.equal(brief("CI: three tests fail on Windows since the merge"), "CI: three tests fail on…");
  assert.equal(brief("1. Read the plan, 2. build it, 3. push it"), "1. Read the plan, 2. build…");
  assert.equal(brief("Reading the ledger. Then the taxes of March"), "Reading the ledger");
});

test("what one says goes by itself with the pointer anywhere else on the hills", () => {
  const one = standing([pet("a", "blocked"), pet("b")]);
  assert.equal(one.says(3000), "A needs you");
  one.strip.over = true;
  assert.equal(one.after(8000), null);
});

test("while one speaks only who's under its bubble has less to press, and everyone still has enough", () => {
  const pets = [
      pet("hq", "working", { hq: true, animal: HQ_ANIMAL }),
      ...THINGS.slice(0, 16).map((animal, i) => pet(`a${i}`, i === 1 ? "blocked" : "working", { animal })),
    ],
    one = standing(pets);
  for (const wide of [300, 410, 576]) {
    one.draw("hills", wide);
    one.strip.bubble = { key: "k", who: "a1", says: "Which words go on the banner?", at: NOON, up: true };
    const drawn = one.draw("hills", wide),
      box = (el) => ["left", "bottom", "w", "h"].map((name) => style(el, name)),
      says = box(find(drawn, "hills-says")),
      top = says[1] + 22;
    let clear = 0;
    for (const its of one.strip.inView()) {
      const hit = find(drawn, `hills-pet-${its.address}`),
        own = one.strip.hitOf(its, wide),
        isBeside = own.left >= says[0] + says[2] || own.left + own.wide <= says[0];
      if (isBeside || own.bottom >= top) {
        clear++;
        assert.equal(box(hit)[3], own.tall, `${its.animal} at ${wide} is all there`);
      } else if (hit) assert.ok(box(hit)[1] + box(hit)[3] <= says[1], `${its.animal} at ${wide} isn't over the words`);
    }
    assert.ok(clear > 3);
  }
});

test("a heart goes up beside the head, clear of the red mark and of the tooltip over both", () => {
  const its = pet("a", "blocked", { animal: "wolf" }),
    parts = (el) => findAll(el, (n) => n !== el && style(n, "bottom") !== undefined),
    [mark] = parts(figure(theme(), its, "faces", "near")),
    markTop = style(mark, "bottom") + 10;
  for (const pat of [1, 3]) {
    const heart = parts(figure(theme(), its, "faces", "near", { pat })).at(-1);
    assert.ok(style(heart, "left") >= style(mark, "left") + 10, `beside the mark at ${pat}`);
    assert.ok(style(heart, "bottom") + 10 <= markTop, `no higher than the mark at ${pat}`);
  }
});

test("an animal's tooltip says what it needs from you, an approval too, and what it waits for once", () => {
  const says = (more) => about({ name: "Receipts", address: "a", state: "blocked", ...more }).under.filter(Boolean);
  assert.equal(says({ asks: "Approve Bash: node scripts/send.mjs" }).at(-1), "Approve Bash: node scripts/send.mjs");
  assert.equal(says({ asks: `Approve Bash: ${"node ".repeat(40)}` }).at(-1).length <= 72, true);
  assert.deepEqual(says({ state: "waiting", line: "Waiting for CI" }), ["Waiting for CI"]);
  assert.deepEqual(says({ state: "waiting", line: "Ready to push" }), ["Waiting"]);
});

const { stepsOf } = await loadMod("../shared/steps.js"),
  { faceOf, saysOf } = await loadMod("../shared/tip-face.js"),
  { stateColor } = await loadMod("../shared/work-states.js");
test("an animal's card has it beside its words, its steps before how it stands, and what it asks in the color of needing you", () => {
  const t = theme(),
    boxed = (one) => div().map(faceOf(t, cardOf(t, one)).boxed(true)),
    asks = pet("a", "blocked", {
      name: "Receipts",
      animal: "wolf",
      making: "Receipts go out once",
      asks: "Push it to main?",
      steps: stepsOf({ now: "build", done: ["plan"] }),
    }),
    card = boxed(asks);
  assert.match(saysOf(cardOf(t, asks)), /^Receipts\nReceipts go out once\nNeeds you.*\nPush it to main\?$/);
  assert.ok(findAll(card, (n) => /animal-wolf-/.test(String(n.arg))).length, "the wolf itself");
  assert.ok(findAll(card, (n) => /^hills-a|-hills-a$/.test(n.elementId ?? "")).length, "its steps");
  assert.equal(cardOf(t, asks).under[2].color, stateColor(t, "blocked"));
  // The hills are a view of their own, where a ring holds still. The card over them is none of that view (Tommy, 2027-01-02).
  t.motion = { own: {} };
  const turns = (one) => findAll(boxed(one), (n) => style(n, "spin")).length;
  assert.equal(turns(pet("d", "working", { animal: "bear" })), 1, "the ring of one at work turns");
  const rests = cardOf(t, pet("b", "idle", { animal: "bear" }));
  assert.equal(rests.under[1].mark, null, "one at rest has no mark, so no gap in its place");
  assert.equal(
    cardOf(t, pet("c", "working", { animal: null })).beside,
    null,
    "a program with no animal has only its words",
  );
});

test("a long name is broken into lines on an animal's card, none of it lost, and the card is no wider than any tooltip", () => {
  const t = theme(),
    name = "Fix the sidebar so that long names of agents and of what they make never get cut off in the middle",
    face = faceOf(t, cardOf(t, pet("a", "working", { name, animal: "wolf", making: name })));
  assert.ok(face.wide <= 300 + 2 * 13, String(face.wide));
  assert.equal(
    text(div().map(face.boxed(true)))
      .replace(/\s/g, "")
      .split(name.replace(/\s/g, "")).length,
    3,
  );
});

test("while an animal's card is up no bubble shows, and its own comes back only if you still point at it", () => {
  const one = standing([pet("a", "blocked", { animal: "wolf" }), pet("b", "working", { animal: "lion" })]);
  one.draw();
  const shows = () => style(find(one.draw(), "hills-says-in"), "opacity") !== 0,
    tips = (on) => Object.assign((one.motion.tips ??= {}), { on });
  assert.equal(one.says(5000), "A needs you");
  one.fire();
  assert.ok(shows());
  tips("hills-pet-b");
  assert.ok(!shows(), "another's card never lies over it");
  tips(null);
  assert.ok(shows());
  tips("hills-says");
  assert.ok(!shows(), "its own takes its place");
  one.after(20_000);
  assert.ok(one.strip.bubble, "and it's there for as long as you read that");
  tips(null);
  one.draw();
  one.after(3000);
  assert.equal(one.strip.bubble, null);
});

test("the red mark has a dark edge, as red on dark grass is the same shade", () => {
  const its = pet("a", "blocked", { animal: "wolf" }),
    [mark] = findAll(figure(theme(), its, "faces", "near"), (n) => n.calls?.some(([name]) => name === "rounded_full"));
  assert.equal(style(mark, "border_color"), "#241c1a");
});

test("the red mark and a bubble never both say that one needs you", () => {
  const one = standing([pet("a", "blocked", { animal: "wolf" })]),
    marks = () =>
      findAll(find(one.layer("crew", 300), "hills-crew-a"), (n) => n.calls?.some(([name]) => name === "rounded_full"))
        .length;
  assert.equal(marks(), 1);
  assert.equal(one.says(5000), "A needs you");
  one.fire();
  assert.equal(marks(), 0);
  one.after(9000);
  assert.equal(marks(), 1, "and it's back once that's gone");
  one.strip.bubble = { key: "line a", who: "a", says: "Reading the ledger", at: Date.now(), up: true, isBrief: true };
  assert.equal(marks(), 1, "what it said before it needed you doesn't say so");
});

const shipped = (at, i) => ({ kind: "shipped", repo: "shop", change: `fix: thing ${i}`, at });
test("back after a while, it says how many shipped meanwhile, past midnight too, and nothing after a moment away or with nothing new", () => {
  const log = [1, 20, 30].map((min) => shipped(NOON + min * MINUTE, min)).reverse(),
    one = standing([], { log });
  const behind = (ms) => {
    one.front(false);
    one.after(ms);
    one.front(true);
    return one.says(8000);
  };
  assert.equal(behind(2 * MINUTE), null);
  assert.equal(behind(40 * MINUTE), "2 shipped while you were away");
  one.after(20_000);
  log.unshift(shipped(NOON + 60 * MINUTE, 60));
  one.gone(30 * MINUTE);
  assert.equal(one.says(2000), null, "not before the window has settled");
  assert.equal(one.says(3000), "1 shipped while you were away");
  one.after(20_000);
  assert.equal(behind(9 * 60 * MINUTE), null);
  log.unshift(...[11, 12, 13].map((hour) => shipped(NOON + hour * 60 * MINUTE, hour)));
  assert.equal(behind(9 * 60 * MINUTE), "3 shipped while you were away");
});

test("only what shipped while you were away counts, not what did while there was no room for the hills", () => {
  const log = [120, 30].map((min) => shipped(NOON + min * MINUTE, min)),
    one = standing([], { log }),
    tick = () => one.strip.tick(one.cx, { log, scrolled: 0 }, one.now(0));
  one.draw(null);
  one.gone(10 * MINUTE);
  for (const end = one.now(0) + 180 * MINUTE; one.now(0) < end; one.gone(4000)) tick();
  one.draw();
  assert.equal(one.says(MINUTE), null);
  // Back in the morning, before there's a picture of the new day.
  one.draw(null);
  log.unshift(shipped(one.now(0) + 60 * MINUTE, 300));
  one.gone(8 * 60 * MINUTE);
  tick();
  one.draw();
  // A look at another window before it was said.
  one.front(false);
  one.after(1000);
  one.front(true);
  assert.equal(one.says(8000), "1 shipped while you were away");
  one.after(20_000);
  // Back for a moment between two times away.
  log.unshift(shipped(one.now(0) + MINUTE, 301));
  one.gone(60 * MINUTE);
  one.after(1000);
  one.gone(6 * MINUTE);
  assert.equal(one.says(8000), "1 shipped while you were away");
});

test("what HQ says up there is under it, in from the edges, and what one below says is as before", () => {
  for (const wide of [234, 340, 480]) {
    const hq = pet("hq", "blocked", { hq: true, animal: HQ_ANIMAL }),
      one = standing([hq, pet("nav")]);
    one.draw("hills", wide);
    one.strip.bubble = { key: "asks hq", who: "hq", says: "Merge it?", at: NOON, up: true };
    const says = find(one.draw("hills", wide), "hills-says"),
      { up } = one.strip.spot(hq, wide);
    assert.ok(style(says, "bottom") + 22 < up, "under its feet");
    assert.ok(style(says, "left") >= 0 && style(says, "left") + style(says, "w") <= wide);
  }
});

test("a walk draws whoever stands there and nothing else, holds still in a scroll or out of sight, and pointing finds one on its way", (t) => {
  let now = NOON;
  t.mock.method(Date, "now", () => now);
  const pets = ["wolf", "lion", "seal", "cat"].map((animal, i) => pet(`a${i}`, "working", { animal })),
    one = standing(pets),
    drawn = [];
  one.strip.moves.views.crew = { view: "crew", every: 1, there: () => true };
  one.cx.notify = (view) => drawn.push(view ?? "all");
  const tick = (more = {}) => one.strip.tick(one.cx, { log: [], scrolled: 0, ...more }, now),
    goes = () => one.strip.roam.goes;
  one.strip.said = () => new Set(["asks"]);
  while (!goes() || !one.strip.roam.walks.size) {
    now += 1000;
    tick();
    if (one.strip.roam.trick) one.strip.roam.trick = null;
    assert.ok(now < NOON + 60 * MINUTE);
  }
  const [address] = one.strip.roam.walks.keys(),
    at = () =>
      one.strip.spot(
        pets.find((one) => one.address === address),
        300,
      );
  one.strip.peopleView = "people";
  drawn.length = 0;
  let was = at();
  one.fire();
  one.fire();
  assert.notDeepEqual(at(), was);
  assert.ok(drawn.length >= 2 && drawn.every((view) => view === "crew"), drawn.join());
  one.strip.over = true;
  one.fire();
  assert.ok(drawn.includes("people"), "with the pointer there what it can point at goes along");
  one.strip.over = false;
  const face = find(one.draw(), `hills-pet-${address}`);
  assert.equal(style(face, "left"), at().x - 12);
  // Held up by a scroll, and on from there.
  one.strip.scrolled = now;
  was = at();
  drawn.length = 0;
  for (let i = 0; i < 5; i++) one.fire();
  assert.deepEqual(at(), was);
  assert.deepEqual(drawn, []);
  now += 5000;
  tick();
  one.fire();
  assert.notDeepEqual(at(), was);
  one.strip.leave();
  one.fire();
  assert.equal(goes(), false, "folded away");
});

test("an animal out on the land with nothing to do lies down there, one at work goes on with it, and the front is drawn last", () => {
  const pets = ["wolf", "lion", "seal", "cat"].map((animal, i) => pet(`a${i}`, i % 2 ? "done" : "working", { animal })),
    one = standing(pets),
    out = pets.filter(({ address }) => one.strip.roam.at.has(address)),
    poses = out.map((pet) => one.strip.spot(pet, 300).as);
  assert.ok(out.length >= 2);
  assert.ok(
    poses.every((as, i) => as === (out[i].state === "done" ? "lies" : "works")),
    poses.join(),
  );
  const ups = one.strip.inView().map((pet) => one.strip.spot(pet, 300).up);
  assert.ok(ups.findLastIndex((up) => up > 30) < ups.findIndex((up) => up < 30));
});

// Some at work with one of them on its way, `walk` or `trick`, and what draws since.
function going(t, what, more = {}) {
  const clock = { now: NOON };
  t.mock.method(Date, "now", () => clock.now);
  const pets = ["wolf", "lion", "seal", "tiger"].map((animal, i) => pet(`a${i}`, "working", { animal })),
    one = standing(pets),
    { strip } = one,
    drawn = [];
  strip.said = () => new Set(["asks"]);
  strip.moves.views.crew = { view: "crew", every: 1, there: () => true };
  strip.peopleView = "people";
  one.cx.notify = (view) => drawn.push(view ?? "all");
  const tick = () => strip.tick(one.cx, { log: [], scrolled: 0, ...more }, clock.now);
  while (what === "walk" ? !strip.roam.walks.size : !strip.roam.trick) {
    clock.now += 1000;
    tick();
    if (strip.roam.trick && what === "walk") strip.roam.trick = null;
    if (strip.roam.walks.size && what === "trick") strip.roam.walks.clear();
    assert.ok(clock.now < NOON + 5 * 60 * MINUTE);
  }
  drawn.length = 0;
  return { one, strip, pets, drawn, clock, tick };
}

test("a draw of the sidebar in a scroll leaves one on its way where it is", (t) => {
  const { one, strip, clock } = going(t, "walk");
  one.fire();
  one.fire();
  const [address] = strip.roam.walks.keys(),
    was = strip.roam.where(address);
  strip.scrolled = clock.now;
  one.draw();
  assert.deepEqual(strip.roam.where(address), was);
});

test("once words of yours lie in a box, one on its way is where it goes to with one draw, and nobody starts", (t) => {
  const { one, strip, drawn, tick } = going(t, "walk");
  one.fire();
  drawn.length = 0;
  const boxes = globalThis[Symbol.for("tc.typing")];
  boxes.test = { box: { input: { value: () => "half a sentence" } } };
  t.after(() => delete boxes.test);
  one.fire();
  tick();
  assert.equal(strip.roam.goes, false);
  assert.equal(drawn.filter((view) => view === "all").length, 1);
  drawn.length = 0;
  for (let i = 0; i < 5; i++) one.fire();
  assert.equal(strip.roam.goes, false);
  assert.ok(!drawn.includes("all"));
});

test("in a window too short for the hills nobody is on the way, and nobody walks in or off as they're back", (t) => {
  const { one, strip, pets } = going(t, "walk");
  one.draw(null);
  assert.equal(strip.roam.goes, false);
  pets.splice(0, 1, pet("new", "working", { animal: "cat" }));
  one.draw(null);
  one.draw("hills");
  assert.equal(strip.roam.goes, false);
});

test("what can be pointed at is where each stands as the pointer comes, also after a trick", (t) => {
  const { strip, drawn, one } = going(t, "trick");
  strip.roam.trick = null;
  strip.points(true, one.cx);
  assert.ok(drawn.includes("people"));
});

test("with the processor full one in the middle of its trick is back on the ground with one draw, and doesn't hang there till it's free", (t) => {
  const { one, strip, drawn, tick } = going(t, "trick");
  one.fire();
  one.fire();
  drawn.length = 0;
  tell(FULL, true);
  t.after(() => tell(FULL, false));
  one.fire();
  tick();
  assert.equal(strip.roam.goes, false);
  assert.equal(drawn.filter((view) => view === "all").length, 1);
});

test("the hills come in also when the timer for it went with its view", (t) => {
  let now = NOON;
  t.mock.method(Date, "now", () => now);
  const one = standing([]),
    before = one.strip.shown;
  one.draw("hills", 400);
  for (let i = 0; i < 400 && one.strip.shown === before; i++) {
    one.fire();
    one.draw("hills", 400);
  }
  assert.ok(one.strip.shown !== before && !one.strip.isIn);
  const old = one.strip.under;
  assert.ok(old);
  one.lose();
  now += 1000;
  one.draw("hills", 400);
  assert.ok(!one.strip.isIn, "it may still be on its way");
  now += 2000;
  one.draw("hills", 400);
  assert.ok(one.strip.isIn);
  assert.equal(one.strip.under, old, "what was there stays under it while it comes in");
  now += 3000;
  one.draw("hills", 400);
  assert.equal(one.strip.under, null);
});

test("with no hills to show till they're made they take few turns, and with some there they give way to all else", (t) => {
  let now = NOON;
  t.mock.method(Date, "now", () => now++); // So each look at the clock is a ms of work.
  const one = standing([]),
    turns = (wide) => {
      const before = one.strip.shown;
      let n = 0;
      for (one.draw("hills", wide); one.strip.shown === before && n < 400; n++) {
        one.fire();
        one.draw("hills", wide);
      }
      one.settle("hills", wide);
      return n;
    },
    later = turns(400);
  one.strip.leave();
  const bare = turns(500);
  assert.ok(bare > 0 && bare * 3 <= later, `${bare} and ${later}`);
});

test("the hills are there soon after a start with nothing else going on, whichever of their timers went with its view", (t) => {
  let now = NOON;
  t.mock.method(Date, "now", () => now);
  for (const lost of [0, 1, 2, 3, 4]) {
    const one = standing([]);
    one.strip.leave();
    one.strip.scenes.clear();
    // From here on it's drawn only when something asks for it, as a sidebar in which nothing happens is.
    let wants = false;
    one.cx.notify = () => (wants = true);
    one.draw();
    for (let i = 0; i < 24; i++) {
      if (i === lost) one.lose();
      one.strip.tick(one.cx, { log: [], scrolled: 0 }, (now += 250));
      one.fire();
      if (wants) one.draw();
      wants = false;
    }
    assert.ok(one.strip.shown && one.strip.isIn && !one.strip.under, `lost after ${lost}`);
  }
});

test("at a start the sky and a plain ground are there at once, and nobody stands there or says anything before the land does", (t) => {
  t.mock.method(Date, "now", () => NOON);
  const one = standing([pet("a", "blocked"), pet("hq", "working", { hq: true, animal: HQ_ANIMAL })]);
  one.strip.leave();
  one.strip.scenes.clear();
  one.draw();
  const sky = () => one.strip.sky(300, 200),
    shows = (layer) => style(one.layer(layer, 300), "opacity");
  assert.equal(one.strip.shown, null);
  assert.ok(kids(sky()).some((n) => n.elementId?.startsWith("hills-sky-") && style(n, "opacity") === 1));
  const plain = find(one.layer("back", 300), "hills-plain");
  assert.equal(style(plain, "bg"), one.strip.ground, "and the sidebar's foot goes on with it");
  let bare = 0;
  for (let i = 0; i < 400 && !one.strip.isThere; i++, bare++) {
    assert.deepEqual([shows("crew"), shows("fliers")], [0, 0]);
    assert.equal(one.strip.look("people", 300), null);
    assert.equal(find(one.draw(), "hills-pet-a"), null, "nobody to press that can't be seen");
    assert.equal(one.says(1000), null);
  }
  assert.ok(bare > 0);
  assert.deepEqual([shows("crew"), shows("fliers")], [1, 1]);
  assert.ok(find(one.draw(), "hills-pet-a"));
  assert.equal(one.strip.ground, one.strip.shown.its.foot);
  assert.equal(style(plain, "bg"), one.strip.ground, "the color it had all along");
  assert.equal(one.says(5000), "A needs you");
});
