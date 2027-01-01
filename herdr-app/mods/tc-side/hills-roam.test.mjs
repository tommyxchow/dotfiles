// Tests for hills-roam.js. Run: node --test herdr-app/mods/tc-side/hills-roam.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadMod } from "../../test/fake-host.mjs";

const { AT_SEA, OFTEN, Roam, SMALL, SPOTS, landIn, spotsIn } = await loadMod("tc-side/hills-roam.js"),
  { goesFar, trickAt, trickOf } = await loadMod("tc-side/hills-tricks.js"),
  { asideIn, cellsIn, sceneOf } = await loadMod("tc-side/hills-scene.js"),
  { LAND, ROAD, SEA, groundAt } = await loadMod("tc-side/hills-bay.js"),
  { SIZES } = await import("../../shared/hills-sizes.js"),
  { HQ_ANIMAL, LOOKS, isFlying } = await import("../../shared/agent-animals.js");
const WIDTHS = [240, 300, 368, 440, 576, 760],
  ROOM = 24, // What the pointer has to hit, at least.
  EDGE = 8;
const pet = (address, more = {}) => ({ address, state: "working", animal: LOOKS[Number(address.slice(1))], ...more });
const crew = (n = 6) => [
  { address: "hq", hq: true, state: "idle", animal: HQ_ANIMAL },
  ...Array.from({ length: n }, (_, i) => pet(`a${i}`)),
];
const homes = new Map([
  ["hq", { x: 28, up: 8 }],
  ...Array.from({ length: 16 }, (_, i) => [`a${i}`, { x: 76 + 50 * i, up: 8 }]),
]);
function roaming(pets = crew(), wide = 576) {
  const roam = new Roam(),
    settle = (pets, more = {}) =>
      roam.settle({
        pets,
        home: (address) => homes.get(address),
        spots: spotsIn(wide, asideIn(cellsIn(wide)), EDGE),
        land: landIn(wide, asideIn(cellsIn(wide))),
        wide,
        aside: asideIn(cellsIn(wide)),
        may: true,
        ...more,
      });
  settle(pets);
  const lives = (now, more = {}) => roam.lives(now, { asleep: () => false, ...more });
  // Till nobody is on the way, with what `each` step saw.
  const ends = (each = () => {}) => {
    let steps = 0;
    while (roam.goes) {
      each(roam);
      roam.step(roam.ms);
      assert.ok(++steps < 400, "it gets there");
    }
    return steps;
  };
  return { roam, settle, lives, ends };
}

test("the spots are on the land, in sight at any width, clear of each other and over the heads of the row at the front", () => {
  for (const wide of WIDTHS) {
    const all = spotsIn(wide, asideIn(cellsIn(wide)), EDGE),
      spots = all.filter(({ animal }) => !animal),
      onLand = spots.filter(({ isSea }) => !isSea).length;
    assert.ok(onLand >= (wide < 300 ? 4 : wide < 410 ? 6 : 8), `${onLand} at ${wide}`);
    assert.ok(spots.length - onLand >= 5, "the sea has room for whoever lives there, however narrow it is");
    for (const animal of [HQ_ANIMAL, "eagle"])
      assert.ok(
        all.some((one) => one.animal === animal) && all.every(({ x }) => x > 0 && x < wide),
        `${animal} at ${wide}`,
      );
    for (const { id, x, up } of spots) {
      assert.ok(x - ROOM / 2 >= EDGE && x + ROOM / 2 <= wide - EDGE, `${id} at ${wide}`);
      assert.ok(x % 2 === 0 && up % 2 === 0, "whole cells");
      assert.ok(up >= 44, id);
      for (const other of spots)
        if (other.id !== id)
          assert.ok(
            Math.abs(other.x - x) >= ROOM || Math.abs(other.up - up) >= ROOM,
            `${id} and ${other.id} at ${wide}`,
          );
    }
  }
  for (const [id, { x, up, isSea = false, isHill = false }] of Object.entries(SPOTS))
    for (let at = x - 3; at <= x + 3; at++) {
      const land = Math.max(LAND.front(at), LAND.domes(at));
      if (isSea) assert.ok(up >= land && up < SEA, `${id} is out on the water at ${at}`);
      else assert.ok(up <= land && up > groundAt(at), `${id} has land under its feet at ${at}`);
      if (isHill) assert.ok(up >= ROAD.at(at) + 2, `${id} is past the highway`);
    }
});

test("some are out on the land from the start, with nobody walking, and HQ is in the air", () => {
  const { roam } = roaming();
  assert.equal(roam.goes, false);
  assert.equal(roam.at.size, 4);
  assert.equal(new Set(roam.at.values()).size, 4);
  assert.ok(roam.where("hq").up > 2 * SEA);
  assert.equal(roam.pondOf("hq"), null);
  assert.deepEqual([...roaming().roam.at], [...roam.at], "the same each time");
});

test("over an hour each gets about, one at a time, and no two ever stand on each other", () => {
  const { roam, lives, ends } = roaming(),
    been = new Map(),
    HOUR = 60 * 60_000;
  let [walks, tricks, draws] = [0, 0, 0];
  for (let now = 0; now < HOUR; now += 1000) {
    if (!lives(now)) continue;
    assert.equal(roam.walks.size + Number(roam.trick !== null), 1);
    if (roam.trick) tricks++;
    else walks++;
    draws += ends();
    const stand = crew().map(({ address }) => ({
      address,
      isOut: roam.at.has(address),
      ...roam.where(address),
    }));
    for (const one of stand)
      for (const other of stand)
        if (one !== other)
          assert.ok(
            Math.abs(one.x - other.x) >= ROOM || Math.abs(one.up - other.up) >= ROOM,
            `${one.address} ${other.address}`,
          );
    for (const { address, isOut } of stand)
      if (isOut) been.set(address, (been.get(address) ?? new Set()).add(roam.at.get(address)));
  }
  assert.ok(been.get("hq").size > 1, "HQ goes about up there too");
  assert.equal(been.size, 7, "all of them were out");
  assert.ok(walks >= 20 && walks <= 45, `${walks} walks`);
  assert.ok(tricks >= 8 && tricks <= 20, `${tricks} tricks`);
  assert.ok(draws / 60 < 20, `${draws / 60} draws a minute`);
});

test("a walk goes on by whole cells, a little at a time, looks where it goes and stands on another spot at its end", () => {
  const { roam, lives, ends } = roaming();
  for (let now = 0, seen = 0; seen < 12; now += 1000) {
    if (!lives(now) || roam.trick || roam.walks.has("hq")) {
      ends();
      continue;
    }
    seen++;
    const [[address, { points, to }]] = roam.walks;
    let was = roam.where(address);
    ends(() => {
      const is = roam.where(address);
      assert.ok(is.x % 2 === 0 && is.up % 2 === 0);
      assert.ok(Math.abs(is.x - was.x) <= 6 && Math.abs(is.up - was.up) <= 8);
      assert.ok(is.up <= landIn(576, asideIn(cellsIn(576)))(is.x), "with land under its feet");
      const next = points[points.findIndex((one) => one === points[roam.walks.get(address)?.i]) + 1];
      if (is.as && next && next.x !== is.x) assert.equal(is.as.endsWith("-left"), next.x < is.x);
      was = is;
    });
    const { x, up, as } = roam.where(address);
    assert.deepEqual({ x, up, as }, { x: to.x, up: to.up, as: undefined });
  }
});

test("a leap comes down on the land, also where that falls away", () => {
  const { roam, settle } = roaming(),
    address = crew().find(({ animal }) => animal === "tiger").address;
  settle(crew());
  const land = landIn(576, asideIn(cellsIn(576)));
  roam.at.clear();
  roam.at.set(address, "bend");
  assert.ok(roam.tricks(address));
  while (roam.trick) {
    const { x, up } = roam.where(address),
      over = 2 * trickAt("tiger", roam.trick.i).up;
    assert.equal(up - over, Math.min(44, land(x)), `at ${x}`);
    roam.step(roam.ms);
  }
});

test("one that needs you hurries back to its place at the front from wherever it is, and stays till that's over", () => {
  const { roam, settle, lives, ends } = roaming(),
    address = [...roam.at.keys()].find((one) => one !== "hq"),
    asks = crew().map((one) => (one.address === address ? { ...one, state: "blocked" } : one));
  settle(asks);
  assert.ok(roam.walks.has(address));
  assert.ok(ends() * 140 < 6000);
  assert.deepEqual(roam.where(address), homes.get(address));
  for (let now = 0; now < 60 * 60_000; now += 1000) {
    if (lives(now)) ends();
    assert.equal(roam.at.has(address), false);
  }
  // Also in the middle of a walk.
  const other = roaming();
  let now = 0;
  while (
    !other.lives(now) ||
    other.roam.trick ||
    other.roam.walks.has("hq") ||
    ![...other.roam.at.keys()].includes([...other.roam.walks.keys()][0])
  ) {
    other.ends();
    now += 1000;
  }
  const [walks] = other.roam.walks.keys();
  other.roam.step(other.roam.ms);
  const from = other.roam.where(walks);
  other.settle(crew().map((one) => (one.address === walks ? { ...one, state: "wrong" } : one)));
  assert.equal(other.roam.where(walks).x, from.x, "from where it was");
  other.ends();
  assert.equal(other.roam.where(walks).x, homes.get(walks).x);
});

test("one walks in from the edge as its session starts and off as it ends, but not as the hills come into sight", () => {
  const { roam, settle, ends } = roaming(crew(3));
  assert.equal(roam.goes, false);
  settle(crew(4));
  assert.ok(roam.where("a3").x < -20);
  ends();
  assert.equal(roam.where("a3").x, homes.get("a3").x);
  const out = [...roam.at.keys()].find((one) => one !== "hq"),
    from = roam.where(out);
  settle(crew(4).filter(({ address }) => address !== out));
  assert.deepEqual([...roam.leaving.keys()], [out]);
  assert.equal(roam.where(out).x, from.x);
  let last = null;
  ends(() => (last = roam.where(out)));
  assert.ok(last.x < -16 || last.x > 576 + 16, `${last.x}`);
  assert.equal(roam.leaving.size, 0);
  assert.equal(roam.at.has(out), false, "and its spot is free");
  // Gone again before its first step in.
  settle(crew(6));
  settle(crew(5));
  assert.equal(roam.leaving.has("a5"), false);
  roam.calls = 300;
  roam.stops();
  assert.equal(roam.calls, null, "and HQ goes to nobody from before");
  settle(crew(5));
  assert.equal(roam.goes, false);
});

test("where nothing may move, or the sidebar has another width, everybody is where they go to at once", () => {
  const { roam, settle } = roaming(crew(4));
  settle(crew(5));
  assert.ok(roam.goes);
  settle(crew(5), { still: true });
  assert.equal(roam.goes, false);
  assert.equal(roam.where("a4").x, homes.get("a4").x);
  settle(crew(4), { still: true });
  assert.equal(roam.leaving.size, 0);
});

test("one that sleeps, speaks or is pointed at stays, and one at work goes more often than one at rest", () => {
  const goes = new Map(),
    pets = crew(4).map((one, i) => ({ ...one, state: i === 1 || i === 2 ? "working" : "idle" })),
    { roam, lives, ends } = roaming(pets);
  for (let now = 0; now < 30 * 60 * 60_000; now += 5000)
    if (lives(now, { asleep: ({ address }) => address === "a3", stays: ["a1", "hq"] })) {
      if (!roam.trick) goes.set([...roam.walks.keys()][0], (goes.get([...roam.walks.keys()][0]) ?? 0) + 1);
      ends();
    }
  assert.deepEqual([...goes.keys()].sort(), ["a0", "a2"]);
  assert.ok(goes.get("a0") > goes.get("a2") * 1.5, JSON.stringify([...goes]));
});

test("each has a trick of its own that ends where it began, one glad moment as its work is done, and a stretch as it wakes", () => {
  for (const animal of LOOKS) {
    let [i, ms] = [0, 0];
    for (let now; (now = trickAt(animal, i)); i++) {
      ms += trickOf(animal).ms;
      for (const size of ["near", "far"])
        assert.ok(now.as.replace("-left", "") in SIZES[animal][size].heads, `${animal} ${now.as}`);
    }
    assert.ok(ms >= 500 && ms <= 3400, `${animal}: ${ms}`);
    assert.ok(trickAt(animal, i - 1).on <= 1 && trickAt(animal, i - 1).up === 0, animal);
  }
  assert.deepEqual(LOOKS.filter(goesFar), ["tiger", "rhino"], "the others need no more room than they have");
  const { roam, lives, ends } = roaming();
  // Two at once are glad one after the other, and each once.
  for (const address of ["a5", "a2"]) roam.due.push({ address, what: "joy", at: 0 });
  for (const animal of ["bear", LOOKS[2]]) {
    assert.ok(lives(1000));
    assert.equal(roam.trick.animal, animal);
    const { up } = roam.where(roam.trick.address),
      ups = [];
    let ms = 0;
    ends(() => {
      ups.push(roam.where(roam.trick?.address ?? "a5").up - up);
      ms += roam.ms;
    });
    assert.ok(Math.max(...ups) > 0 && ms < 2000, `${ms}`);
  }
  assert.equal(lives(2000), false);
  roam.due.push({ address: "a5", what: "wakes", at: 0 });
  assert.ok(lives(3000));
  assert.equal(roam.where("a5").as, "bows");
  ends();
  roam.due.push({ address: "a5", what: "joy", at: 0 });
  lives(60_000 * 5);
  assert.notEqual(roam.trick?.what, "joy", "it's no longer news");
  ends();
  roam.due.push({ address: "a5", what: "joy", at: 5000 });
  assert.equal(lives(5000, { plain: true }), false, "none under a ghost's sheet");
  assert.ok(OFTEN.trick > 1);
});

test("one that turns out to be HQ goes up into the air, wherever it was", () => {
  const { roam, settle, ends } = roaming(),
    address = [...roam.at.keys()].find((one) => one !== "hq"),
    hq = crew()
      .slice(1)
      .map((one) => (one.address === address ? { ...one, hq: true, animal: HQ_ANIMAL } : one)),
    from = roam.where(address).x;
  settle(hq);
  assert.equal(roam.where(address).x, from, "from where it was");
  assert.match(roam.where(address).as, /^flies/);
  ends();
  assert.ok(roam.where(address).up > 2 * SEA);
});

test("those of the sea are in the bay where it's free and never on the land, and go under to get anywhere", () => {
  const sea = [...AT_SEA],
    pets = [pet("a0", { animal: "wolf" }), ...sea.map((animal, i) => pet(`a${i + 1}`, { animal }))],
    { roam, lives, ends } = roaming(pets),
    isSea = new Map(spotsIn(576, asideIn(cellsIn(576)), EDGE).map((spot) => [spot.id, spot.isSea]));
  const room = [...isSea.values()].filter(Boolean).length;
  assert.ok(room >= sea.length);
  const right = () => {
    for (const [address, id] of roam.at) assert.equal(Boolean(isSea.get(id)), address !== "a0", `${address} at ${id}`);
  };
  assert.equal(
    [...roam.at.keys()].filter((address) => address !== "a0").length,
    sea.length,
    "there's room for all of them",
  );
  right();
  for (const [address, id] of roam.at) if (isSea.get(id)) assert.equal(roam.pondOf(address), null);
  // With more room than there are of them they also get about in it.
  const wide = roaming(pets.slice(0, 2), 760);
  let dives = 0;
  for (let now = 0; now < 60 * 60_000; now += 1000) {
    if (!wide.lives(now)) continue;
    const walk = wide.roam.walks.get("a1");
    if (walk) dives++;
    wide.ends(() => {
      if (!walk || !wide.roam.walks.has("a1")) return;
      const { x, up, as } = wide.roam.where("a1");
      assert.ok(
        [walk.from, walk.to].some((end) => end.x === x && end.up === up),
        "nowhere in between",
      );
      assert.match(as, /^steps/);
    });
  }
  assert.ok(dives > 3, `${dives}`);
  for (let now = 0; now < 3 * 60 * 60_000; now += 1000) {
    if (!lives(now)) continue;
    ends();
    right();
  }
});

test("one of the sea goes to the bay as soon as there's room, also one that comes later or needed you, and stays out there", () => {
  const land = [pet("a0", { animal: "wolf" }), pet("a1", { animal: "dog" })],
    whale = (state) => pet("a2", { animal: "whale", state }),
    isOut = (roam) => roam.pondOf("a2") === null,
    { roam, settle, lives, ends } = roaming(land);
  settle([...land, whale("working")], { may: false });
  assert.ok(isOut(roam), "at once where nobody may walk");
  settle([...land, whale("blocked")]);
  ends();
  assert.deepEqual(roam.where("a2"), homes.get("a2"), "to the front while it needs you");
  settle([...land, whale("working")]);
  assert.ok(roam.walks.get("a2").isDive);
  ends();
  for (let now = 0; now < 2 * 60 * 60_000; now += 1000) {
    if (lives(now)) ends();
    assert.ok(isOut(roam), "it never comes back on the grass by itself");
  }
  const other = roaming(land);
  other.settle([...land, whale("working")]);
  other.ends(() => assert.ok(other.roam.where("a2").x < 0 || isOut(other.roam), "nor on its way in"));
  assert.ok(isOut(other.roam));
});

test("everyone who can gets a turn at a trick", () => {
  const { roam, lives, ends } = roaming(),
    did = new Map();
  for (let now = 0; now < 8 * 60 * 60_000; now += 1000) {
    if (!lives(now)) continue;
    if (roam.trick) did.set(roam.trick.address, (did.get(roam.trick.address) ?? 0) + 1);
    ends();
  }
  assert.equal(did.size, 6);
  assert.ok(Math.min(...did.values()) >= 3, [...did].join());
});

test("a trick that takes a run never ends up on somebody else, over the edge or in the row at the front", () => {
  for (const wide of [368, 440, 576, 760])
    for (const { id } of spotsIn(wide, asideIn(cellsIn(wide)), EDGE).filter(
      ({ isSea, isHill, animal }) => !isSea && !isHill && !animal,
    ))
      for (const animal of ["tiger", "rhino"]) {
        const pets = crew().map((one) => (one.address === "a0" ? { ...one, animal } : one)),
          { roam, settle } = roaming(pets, wide);
        settle(pets);
        roam.at.clear();
        roam.at.set("a0", id);
        const rest = roam.spots.filter(
          ({ id: one, isSea, isHill, animal }) => one !== id && !isSea && !isHill && !animal,
        );
        rest.slice(0, 5).forEach((spot, i) => roam.at.set(`a${i + 1}`, spot.id));
        if (!roam.tricks("a0")) continue;
        while (roam.trick) {
          const { x, up } = roam.where("a0"),
            isUp = trickAt(animal, roam.trick.i).up > 0;
          assert.ok(x + 12 <= wide, `${animal} at ${id} in ${wide}`);
          for (const spot of isUp ? [] : rest.slice(0, 5))
            assert.ok(
              Math.abs(spot.x - x) >= 24 || Math.abs(spot.up - up) >= 24,
              `${animal} from ${id} on ${spot.id} in ${wide}`,
            );
          roam.step(roam.ms);
        }
      }
});

test("while a scroll or words of yours hold it up, a draw leaves those on their way where they are", () => {
  const { roam, settle, lives } = roaming();
  for (let now = 0; !roam.walks.size; now += 1000) {
    roam.trick = null;
    lives(now);
  }
  const [address] = roam.walks.keys();
  roam.step(roam.ms);
  const was = roam.where(address);
  settle(crew(), { may: false });
  assert.deepEqual(roam.where(address), was);
  // One that comes, goes or needs you meanwhile is there or gone at once.
  settle(
    crew(7).filter(({ address: one }) => one !== address),
    { may: false },
  );
  assert.equal(roam.goes, false);
  assert.deepEqual(roam.where("a6"), homes.get("a6"));
});

test("one that gives its place to another doesn't walk off, since it still runs, nor does that other walk in", () => {
  const { roam, settle } = roaming(crew(4)),
    all = crew(6).map(({ address }) => address);
  settle(crew(4), { all });
  settle(
    crew(5).filter(({ address }) => address !== "a1"),
    { all },
  );
  assert.equal(roam.leaving.size, 0);
  assert.equal(roam.goes, false);
});

test("one that's back while it walks off turns around where it is, and one that comes to ask you something hurries", () => {
  const { roam, settle } = roaming(crew(4));
  settle(crew(3));
  roam.step(roam.ms);
  roam.step(roam.ms);
  const { x } = roam.where("a3");
  settle(crew(4));
  assert.equal(roam.leaving.size, 0);
  assert.equal(roam.where("a3").x, x);
  const other = roaming(crew(3));
  other.settle(crew(4).map((one) => (one.address === "a3" ? { ...one, state: "blocked" } : one)));
  assert.ok(other.ends() * 140 < 6000);
});

test("nobody rests in front of the highway, or it would look like lying on it", () => {
  for (const [id, { x, up, isSea }] of Object.entries(SPOTS)) {
    if (isSea) continue;
    for (let at = x - 5; at <= x + 5; at++) {
      const [near, far] = [ROAD.at(at), ROAD.at(at) + 2 * ROAD.lane(at) + ROAD.grass(at)];
      if (at < -27 || at > ROAD.to || LAND.front(at) > far - 1) continue; // The near hill hides it there.
      assert.ok(up + 5 <= near || up >= far - 0.5, `${id} at ${at}`);
    }
  }
});

test("nobody walks on the highway, up the far hill or down from it, on a walk, as it needs you or as it goes", () => {
  const isRoad = (x, up) =>
    x > -27 && x < ROAD.to - 1 && up > ROAD.at(x) && up < ROAD.at(x) + 2 * ROAD.lane(x) + ROAD.grass(x) - 1;
  let hills = 0;
  for (const wide of WIDTHS) {
    const aside = asideIn(cellsIn(wide)),
      small = [...SMALL].filter((animal) => animal !== "eagle"),
      pets = [...small, "elephant", "bear"].map((animal, i) => pet(`a${i}`, { animal })),
      { roam, settle, lives, ends } = roaming(pets, wide),
      looks = () => {
        for (const { address } of pets) {
          if (!roam.pets.has(address) && !roam.leaving.has(address)) continue;
          const { x, up } = roam.where(address);
          assert.ok(!isRoad((x - wide / 2) / 2 + aside, up / 2), `${address} at ${x}, ${up} in ${wide}`);
        }
      };
    for (let now = 0; now < 4 * 60 * 60_000; now += 1000) {
      if (!lives(now)) continue;
      ends(looks);
      for (const [address, id] of roam.at)
        if (SPOTS[id].isHill) {
          hills++;
          assert.ok(SMALL.has(roam.pets.get(address).animal), "only the small ones are up there");
        }
      // From wherever they are now and then one needs you, and one is over.
      const nth = Math.floor(now / 1000) % pets.length;
      settle(pets.map((one, i) => (i === nth ? { ...one, state: "blocked" } : one)));
      ends(looks);
      settle(pets.filter((_, i) => i !== (nth + 1) % pets.length));
      ends(looks);
      settle(pets);
      ends(looks);
    }
  }
  assert.ok(hills > 50, `${hills}`);
});

test("in a sidebar made narrower HQ and the eagle are still clear of each other and of the button at the right", () => {
  const pets = [crew()[0], pet("a0", { animal: "eagle", state: "working" })],
    inIt = (wide) => ({
      wide,
      aside: asideIn(cellsIn(wide)),
      spots: spotsIn(wide, asideIn(cellsIn(wide)), EDGE),
      land: landIn(wide, asideIn(cellsIn(wide))),
    });
  let tries = 0;
  for (const wide of WIDTHS)
    for (const over of inIt(wide).spots.filter(({ animal }) => animal === HQ_ANIMAL))
      for (const air of inIt(wide).spots.filter(({ animal }) => animal === "eagle")) {
        assert.ok(Math.max(air.x + 15, over.x + 36) <= wide - EDGE - 43, `${air.id} at ${wide}`);
        for (const narrow of [200, ...WIDTHS].filter((one) => one < wide)) {
          const { roam, settle } = roaming(pets, wide);
          roam.at = new Map([["hq", over.id]]);
          if (!roam.isClear(air)) continue;
          roam.at.set("a0", air.id);
          settle(pets, inIt(narrow));
          assert.ok(roam.at.has("hq"), `HQ is up there at ${narrow}`);
          if (!roam.at.has("a0")) continue; // No room for two.
          assert.ok(Math.abs(roam.where("hq").x - roam.where("a0").x) >= 50, `${air.id} from ${wide} to ${narrow}`);
          tries++;
        }
      }
  assert.ok(tries > 50, `${tries}`);
});

test("the eagle is in the air while it works, comes down once it's done, and is never in HQ's way", () => {
  const eagle = (state) => [crew()[0], pet("a0", { animal: "eagle", state })];
  for (const wide of WIDTHS) {
    const { roam, settle, lives, ends } = roaming(eagle("working"), wide);
    for (let now = 0; now < 2 * 60 * 60_000; now += 1000) {
      if (lives(now)) ends();
      const [hq, it] = ["hq", "a0"].map((one) => roam.where(one));
      assert.ok(it.up > 2 * SEA && Math.abs(hq.x - it.x) >= 50, `${hq.x} and ${it.x} at ${wide}`);
    }
    settle(eagle("idle"));
    assert.match(roam.where("a0").as, /^flies/, "it flies down");
    ends();
    assert.equal(roam.where("a0").up, 8);
    assert.equal(roam.where("a0").as, undefined);
    settle(eagle("blocked"));
    assert.equal(roam.where("a0").up, 8, "and is at the front while it needs you");
    settle([{ ...crew()[0], state: "blocked" }, pet("a0", { animal: "eagle", state: "idle" })]);
    assert.ok(roam.where("hq").up > 2 * SEA, "HQ stays up there with its red mark");
  }
  assert.equal(isFlying({ animal: "eagle", state: "waiting" }), false);
});

test("nobody has a place on top of a tree, however much shipped", () => {
  const on = [];
  for (let wide = 180; wide <= 900; wide += 20)
    for (const shipped of [0, 2, 9, 30]) {
      const cells = cellsIn(wide),
        { crowns } = sceneOf({ wide: cells, now: new Date(2026, 11, 22, 12).getTime(), dark: true, shipped });
      assert.ok(crowns.length > 0 || shipped < 9);
      for (const { id, x, up, isSea, animal } of spotsIn(wide, asideIn(cells), EDGE)) {
        if (isSea || animal) continue;
        const [middle, foot] = [(x - wide / 2) / 2, up / 2],
          // Those of the far hill that the near one hides don't count.
          isOn = crowns.some(
            (run) =>
              (run.land === "front" || run.y >= LAND.front(middle + asideIn(cells))) &&
              run.y <= foot &&
              run.y >= foot - 1 &&
              run.x < middle + 5 &&
              run.x + run.wide > middle - 5,
          );
        if (isOn) on.push(`${id} at ${wide} with ${shipped}`);
      }
    }
  assert.deepEqual(on, []); // At 60, the most there are, it's a wood, and two or three are.
});

test("no treetop ends at the feet of who rests there, or it looks like lying on top of it", () => {
  const on = [];
  // In a narrower one, or with more shipped, a few have no room left to give way in.
  for (let wide = 300; wide <= 900; wide += 20)
    for (const shipped of [0, 1, 5, 9, 16]) {
      const cells = cellsIn(wide),
        { crowns } = sceneOf({ wide: cells, now: new Date(2026, 11, 22, 12).getTime(), dark: true, shipped }),
        aside = asideIn(cells);
      for (const { id, x, up, isSea, animal } of spotsIn(wide, aside, EDGE)) {
        if (isSea || animal) continue;
        const middle = Math.round((x - wide / 2) / 2),
          foot = up / 2;
        for (const at of [middle - 2, middle, middle + 2]) {
          const leaves = new Set();
          for (const { land, x, y, wide } of crowns)
            if (x <= at && x + wide > at && (land === "front" || y >= LAND.front(at + aside))) leaves.add(y);
          const ends = [...leaves].filter((y) => !leaves.has(y + 1) && y >= foot - 4 && y <= foot + 3);
          if (ends.length) {
            on.push(`${id} at ${wide} with ${shipped}`);
            break;
          }
        }
      }
    }
  assert.deepEqual(on, []);
});

test("a tree that gave way to who rests there still shows, and no other stands right in its place", () => {
  const off = [];
  for (let wide = 130; wide <= 400; wide += 10) {
    // Under that the most there are have no room left to give way in.
    const { trees, crowns } = sceneOf({ wide, now: new Date(2026, 11, 22, 12).getTime(), dark: true, shipped: 60 }),
      near = (x) => LAND.front(x + asideIn(wide));
    for (const [i, { land, x, y, size, isMoved }] of trees.entries()) {
      if (trees.slice(0, i).some((one) => one.isMoved && one.land === land && one.x === x && one.y === y))
        off.push(`${wide}: one right behind the one at ${x}`);
      const shows = crowns.some(
        (run) =>
          run.land === "domes" && Math.abs(run.x + run.wide / 2 - x) < 3 * size && run.y >= y && run.y >= near(run.x),
      );
      if (isMoved && land === "domes" && !shows) off.push(`${wide}: the one at ${x} is hidden`);
    }
  }
  assert.deepEqual(off, []);
});
