// Tests for town-roam.js. Run: node --test herdr-app/mods/tc-side/town-roam.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadMod } from "../../test/fake-host.mjs";

const { AT_SEA, OFTEN, Roam, SPOTS, landIn, spotsIn } = await loadMod("tc-side/town-roam.js"),
  { goesFar, trickAt, trickOf } = await loadMod("tc-side/town-tricks.js"),
  { asideIn, cellsIn } = await loadMod("tc-side/town-scene.js"),
  { LAND, SEA, groundAt } = await loadMod("tc-side/town-bay.js"),
  { SIZES } = await import("../../shared/town-sizes.js"),
  { HQ_WEARS, THINGS } = await import("../../shared/worn.js");
const WIDTHS = [240, 300, 368, 440, 576, 760],
  ROOM = 24, // What the pointer has to hit, at least.
  EDGE = 8;
const pet = (address, more = {}) => ({ address, state: "working", wears: THINGS[Number(address.slice(1))], ...more });
const crew = (n = 6) => [
  { address: "hq", hq: true, state: "idle", wears: HQ_WEARS },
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
    const spots = spotsIn(wide, asideIn(cellsIn(wide)), EDGE);
    assert.ok(
      spots.filter(({ isSea }) => !isSea).length >= (wide < 300 ? 5 : wide < 410 ? 8 : 9),
      `${spots.length} at ${wide}`,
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
  assert.equal(spotsIn(410, asideIn(cellsIn(410)), EDGE).filter(({ isSea }) => isSea).length, 2);
  for (const [id, { x, up, isSea = false }] of Object.entries(SPOTS))
    for (let at = x - 3; at <= x + 3; at++) {
      const land = Math.max(LAND.front(at), LAND.domes(at));
      if (isSea) assert.ok(up >= land && up < SEA, `${id} is out on the water at ${at}`);
      else assert.ok(up <= land && up > groundAt(at), `${id} has land under its feet at ${at}`);
    }
});

test("some are out on the land from the start, with nobody walking, and HQ never goes", () => {
  const { roam } = roaming();
  assert.equal(roam.goes, false);
  assert.equal(roam.at.size, 3);
  assert.equal(new Set(roam.at.values()).size, 3);
  assert.equal(roam.where("hq").up, 8);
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
  assert.equal(been.has("hq"), false);
  assert.equal(been.size, 6, "all of them were out");
  assert.ok(walks >= 20 && walks <= 45, `${walks} walks`);
  assert.ok(tricks >= 8 && tricks <= 20, `${tricks} tricks`);
  assert.ok(draws / 60 < 20, `${draws / 60} draws a minute`);
});

test("a walk goes on by whole cells, a little at a time, looks where it goes and stands on another spot at its end", () => {
  const { roam, lives, ends } = roaming();
  for (let now = 0, seen = 0; seen < 12; now += 1000) {
    if (!lives(now) || roam.trick) {
      ends();
      continue;
    }
    seen++;
    const [[address, { from, to }]] = roam.walks;
    let was = roam.where(address);
    ends(() => {
      const is = roam.where(address);
      assert.ok(is.x % 2 === 0 && is.up % 2 === 0);
      assert.ok(Math.abs(is.x - was.x) <= 6 && Math.abs(is.up - was.up) <= 8);
      assert.ok(is.up <= landIn(576, asideIn(cellsIn(576)))(is.x), "with land under its feet");
      if (is.as) assert.equal(is.as.endsWith("-left"), to.x < from.x);
      was = is;
    });
    const { x, up, as } = roam.where(address);
    assert.deepEqual({ x, up, as }, { x: to.x, up: to.up, as: undefined });
  }
});

test("a leap comes down on the land, also where that falls away", () => {
  const { roam, settle } = roaming(),
    address = crew().find(({ wears }) => wears === "tiger").address;
  settle(crew());
  const land = landIn(576, asideIn(cellsIn(576)));
  roam.at.clear();
  roam.at.set(address, "summit");
  assert.ok(roam.tricks(address));
  while (roam.trick) {
    const { x, up } = roam.where(address),
      over = 2 * trickAt("tiger", roam.trick.i).up;
    assert.equal(up - over, Math.min(82, land(x)), `at ${x}`);
    roam.step(roam.ms);
  }
});

test("one that needs you hurries back to its place at the front from wherever it is, and stays till that's over", () => {
  const { roam, settle, lives, ends } = roaming(),
    [address] = roam.at.keys(),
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
  const [out] = roam.at.keys(),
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
  roam.stops();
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
    if (lives(now, { asleep: ({ address }) => address === "a3", stays: ["a1"] })) {
      if (!roam.trick) goes.set([...roam.walks.keys()][0], (goes.get([...roam.walks.keys()][0]) ?? 0) + 1);
      ends();
    }
  assert.deepEqual([...goes.keys()].sort(), ["a0", "a2"]);
  assert.ok(goes.get("a0") > goes.get("a2") * 1.5, JSON.stringify([...goes]));
});

test("each has a trick of its own that ends where it began, one glad moment as its work is done, and a stretch as it wakes", () => {
  for (const wears of THINGS) {
    let [i, ms] = [0, 0];
    for (let now; (now = trickAt(wears, i)); i++) {
      ms += trickOf(wears).ms;
      for (const size of ["near", "far"])
        assert.ok(now.as.replace("-left", "") in SIZES[wears][size].heads, `${wears} ${now.as}`);
    }
    assert.ok(ms >= 500 && ms <= 3400, `${wears}: ${ms}`);
    assert.ok(trickAt(wears, i - 1).on <= 1 && trickAt(wears, i - 1).up === 0, wears);
  }
  assert.deepEqual(THINGS.filter(goesFar), ["tiger", "rhino"], "the others need no more room than they have");
  const { roam, lives, ends } = roaming();
  // Two at once are glad one after the other, and each once.
  for (const address of ["a5", "a2"]) roam.due.push({ address, what: "joy", at: 0 });
  for (const wears of ["bear", THINGS[2]]) {
    assert.ok(lives(1000));
    assert.equal(roam.trick.wears, wears);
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

test("one that turns out to be HQ is at the head of the row, wherever it was", () => {
  const { roam, settle } = roaming(),
    [address] = roam.at.keys(),
    hq = crew().map((one) => (one.address === address ? { ...one, hq: true, wears: HQ_WEARS } : one));
  settle(hq);
  assert.deepEqual(roam.where(address), homes.get(address));
});

test("those of the sea are in the bay where it's free and never on the land, and go under to get anywhere", () => {
  const sea = [...AT_SEA],
    pets = [pet("a0", { wears: "wolf" }), ...sea.map((wears, i) => pet(`a${i + 1}`, { wears }))],
    { roam, lives, ends } = roaming(pets),
    isSea = new Map(spotsIn(576, asideIn(cellsIn(576)), EDGE).map((spot) => [spot.id, spot.isSea]));
  const room = [...isSea.values()].filter(Boolean).length;
  assert.ok(room >= 2);
  const right = () => {
    for (const [address, id] of roam.at) assert.equal(isSea.get(id), address !== "a0", `${address} at ${id}`);
  };
  assert.equal([...roam.at.keys()].filter((address) => address !== "a0").length, room, "as many as there's room for");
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
  const land = [pet("a0", { wears: "wolf" }), pet("a1", { wears: "dog" })],
    whale = (state) => pet("a2", { wears: "whale", state }),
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
    for (const { id } of spotsIn(wide, asideIn(cellsIn(wide)), EDGE))
      for (const wears of ["tiger", "rhino"]) {
        const pets = crew().map((one) => (one.address === "a0" ? { ...one, wears } : one)),
          { roam, settle } = roaming(pets, wide);
        settle(pets);
        roam.at.clear();
        roam.at.set("a0", id);
        const rest = roam.spots.filter((spot) => spot.id !== id);
        rest.slice(0, 5).forEach((spot, i) => roam.at.set(`a${i + 1}`, spot.id));
        if (!roam.tricks("a0")) continue;
        while (roam.trick) {
          const { x, up } = roam.where("a0"),
            isUp = trickAt(wears, roam.trick.i).up > 0;
          assert.ok(x + 12 <= wide, `${wears} at ${id} in ${wide}`);
          for (const spot of isUp ? [] : rest.slice(0, 5))
            assert.ok(
              Math.abs(spot.x - x) >= 24 || Math.abs(spot.up - up) >= 24,
              `${wears} from ${id} on ${spot.id} in ${wide}`,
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
