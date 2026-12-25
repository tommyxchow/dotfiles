import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BLOCK,
  GROUND,
  LANE,
  PETS,
  SAYS,
  SLOPE,
  WIDE,
  floorsOf,
  happens,
  hoursOf,
  keyOf,
  launchOf,
  saysOf,
  seasonOf,
  skyAt,
  streakTo,
  standsOn,
  stripsOf,
  townOf,
  fallColors,
} from "./town.js";
import { build, petsOf, rocketOf } from "./town-blocks.mjs";
import { BOX, KIND } from "./town-box.mjs";
import { setting } from "./town-light.mjs";
import { sunTimes } from "../../shared/sun.js";
import { HOLIDAYS } from "../tc-docs/holidays.js";

const at = (hour, minute = 0, day = 22) => new Date(2026, 11, day, hour, minute).getTime();
// A made-up day: how many shipped in each hour from midnight on.
const dayOf = (...counts) =>
  counts.flatMap((many, hour) =>
    Array.from({ length: many }, (_, i) => ({
      id: `${hour}-${i}`,
      at: at(hour, Math.floor((i * 59) / many)),
      app: "claude",
    })),
  );
const DAYS = {
  one: dayOf(0, 0, 0, 0, 0, 0, 0, 0, 0, 1),
  "a slow one": dayOf(0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0, 0, 1),
  "a busy one": dayOf(4, 0, 2, 1, 0, 0, 0, 0, 2, 1, 4, 3, 7, 5, 0, 0, 0, 0, 0, 0, 0, 3, 9, 6),
  "every hour": dayOf(...Array.from({ length: 24 }, (_, i) => 1 + (i % 9))),
  "all at once": dayOf(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 27),
};

test("whatever the day, its town fits on the card, with a floor to point at for each thing that shipped", () => {
  for (const [name, rows] of Object.entries(DAYS))
    for (const [beats, most] of [[], [true], [true, true]]) {
      const town = townOf({ rows, now: at(23, 50), beats, most }),
        floors = floorsOf(town);
      assert.deepEqual(floors.map(({ id }) => id).sort(), rows.map(({ id }) => id).sort(), name);
      for (const [i, one] of floors.entries()) {
        assert.ok(one.x >= 0 && one.x + one.wide <= WIDE * BLOCK && one.y > 0, `${name}: ${one.id} is in the picture`);
        const over = floors
          .slice(i + 1)
          .find(
            (two) =>
              one.x < two.x + two.wide &&
              two.x < one.x + one.wide &&
              one.y < two.y + two.high &&
              two.y < one.y + one.high,
          );
        assert.equal(over, undefined, `${name}: nothing else is under ${one.id}`);
      }
      if (beats)
        assert.ok(town.pad > 110 && town.pad < WIDE - 5, `${name}: the rocket goes up beside the words over the town`);
      const hours = hoursOf(town),
        newest = new Date(Math.max(...rows.map((row) => row.at))).getHours();
      assert.equal(hours.at(-1).words, `${newest % 12 || 12}${newest < 12 ? "am" : "pm"}`, `${name}: the newest hour`);
      assert.ok(
        hours.every(({ at, wide }, i) => !i || at - hours[i - 1].at > (wide + hours[i - 1].wide) / 2 + 4),
        `${name}: no name is on another`,
      );
    }
});

test("no roof, mast or character is behind the words, or over the top of the picture", () => {
  for (const [name, rows] of Object.entries(DAYS))
    for (const [beats, most, wears = "Christmas"] of [
      [],
      [true],
      [true, true],
      ...(name === "a slow one" ? HOLIDAYS.map((one) => [false, false, one.name]) : []),
    ]) {
      const town = townOf({ rows, now: at(23, 50), beats, most }),
        { blocks, deep } = build(town, { crew: Array(12).fill("claude"), wears, season: "winter" }),
        words = { right: (SAYS.left + SAYS.wide) / BLOCK - 8, under: town.high - (SAYS.top + SAYS.high) / BLOCK };
      for (let z = town.front - 2; z < Math.min(deep, town.front + 17); z++)
        for (let x = 0; x < WIDE; x++) {
          if (town.pad !== null && Math.abs(x - town.pad) < 22) continue; // The rocket.
          for (let y = 45; y < BOX.tall; y++) {
            if (blocks[((z * BOX.tall + y) * BOX.wide + x + BOX.left) * 4 + 3] === KIND.air) continue;
            const [left, up] = [x + SLOPE[0] * (z - town.front), GROUND + y - BOX.under + SLOPE[1] * z];
            if (up < town.high && (left > words.right || up < words.under)) continue;
            assert.fail(
              `${name}, ${wears}${beats ? ", beaten" : ""}${most ? ", the most" : ""}: ${x} ${y} ${z} is ${up < town.high ? "behind the words" : "cut off"}, ${up} up`,
            );
          }
        }
    }
});

test("whatever the day, a road goes along the water before the pavement, and a side street back between two houses", () => {
  for (const [name, rows] of Object.entries({ none: [], ...DAYS }))
    for (const more of [{ isStrip: true }, { beats: true }, {}]) {
      if (!rows.length && !more.isStrip) continue;
      const { road, water, front, buildings, stands, pad } = townOf({ rows, now: at(23, 50), ...more });
      assert.ok(water < road.from && road.from < road.to && road.to < front - 5, name);
      if (name === "every hour") continue; // Its houses have all of the room.
      const [left, right] = [road.lane, road.lane + LANE];
      assert.ok(road.lane !== null && left > 0 && right < WIDE, `${name}: it's in the picture`);
      for (const { x, wide } of [...buildings, ...stands])
        assert.ok(x + wide <= left || x >= right, `${name}: nothing stands on it`);
      assert.ok(pad === null || pad < left - 8 || pad > right + 8, `${name}: and no rocket`);
      if (buildings.length > 1)
        assert.ok(buildings[0].x < left && buildings.at(-1).x >= right, `${name}: there are houses to both sides`);
      // A session has its place to either side of the middle, in a sidebar as wide as the picture.
      if (more.isStrip && buildings.length > 9)
        assert.ok(Math.abs((left + right - WIDE) / 2) < 6, `${name}: it's in the middle, at ${left}`);
    }
});

test("the road is a step lower than its curb, with no tree or lamp on it, and in winter it's cleared but for a little at its sides", () => {
  for (const season of ["winter", "spring", "summer", "fall"])
    for (const isStrip of [true, false]) {
      const scene = townOf({ rows: DAYS["a slow one"], now: at(21), isStrip }),
        { road, front } = scene,
        { blocks } = build(scene, { season }),
        cell = (x, y, z) => ((z * BOX.tall + y + BOX.under) * BOX.wide + x + BOX.left) * 4,
        kindAt = (x, y, z) => blocks[cell(x, y, z) + 3],
        isWhite = (x, y, z) => Math.min(...blocks.subarray(cell(x, y, z), cell(x, y, z) + 3)) > 215;
      let snowy = 0;
      for (let x = 0; x < WIDE; x++) {
        assert.equal(kindAt(x, -1, road.to), KIND.solid, "the curb");
        for (let z = road.from; z < road.to; z++) {
          assert.equal(kindAt(x, -2, z), KIND.solid);
          assert.equal(kindAt(x, 0, z), KIND.air, `${season}: nothing stands on it at ${x}, ${z}`);
          if (kindAt(x, -1, z) && isWhite(x, -1, z)) snowy++;
        }
      }
      const part = snowy / (WIDE * (road.to - road.from));
      assert.ok(season === "winter" ? part > 0.01 && part < 0.12 : part < 0.01, `${season}: ${part} of it is white`);
      for (let x = road.lane + 3; x < road.lane + LANE - 3; x++)
        for (let z = road.to; z < front + 14; z++) assert.equal(kindAt(x, 2, z), KIND.air, "the side street is open");
    }
});

test("the sun and the moon are never behind the rocket or the words", () => {
  for (const [name, rows] of Object.entries(DAYS))
    for (const sky of ["night", "dawn", "day", "dusk"]) {
      const town = townOf({ rows, now: at(23, 50), beats: true }),
        [x, y, big] = setting(town, { deep: 1, flame: null }, sky, "dark", 1).orb,
        isUp = y + big > town.high - SAYS.top / BLOCK - SAYS.high / BLOCK;
      assert.ok(Math.abs(x - town.pad) > big, `${name}, ${sky}: ${x} is off the rocket at ${town.pad}`);
      assert.ok(!isUp || x - big > (SAYS.left + SAYS.wide) / BLOCK, `${name}, ${sky}: ${x} is off the words`);
    }
});

test("the launch goes up through its own part of the picture, from the pad to where the picture has it", () => {
  assert.equal(launchOf(townOf({ rows: DAYS.one, now: at(23, 50) })), null);
  for (const [name, rows] of Object.entries(DAYS))
    for (const most of [false, true]) {
      const town = townOf({ rows, now: at(23, 50), beats: true, most }),
        { x, wide, from, to, ground } = launchOf(town);
      assert.ok(x >= 0 && x + wide <= WIDE * BLOCK, `${name}: it's in the picture`);
      assert.ok(x < town.pad * BLOCK && town.pad * BLOCK < x + wide, `${name}: over the pad`);
      assert.ok(to < from && from < ground && ground < town.high * BLOCK, `${name}: up from the ground`);
      const end = streakTo(town)[0] * BLOCK;
      if (most) assert.ok(x < end && end < x + wide && !to, `${name}: the whole line of light is in it`);
    }
});

test("right before the launch the town has all but the rocket and its smoke, and the rocket by itself is what's missing", () => {
  const town = townOf({ rows: DAYS["a slow one"], now: at(23, 50), beats: true }),
    [built, ready] = [false, true].map((isReady) => build(town, { isReady })),
    rocket = rocketOf(town, built);
  assert.deepEqual([ready.flame, rocket.flame], [null, built.flame]);
  let parts = 0;
  for (let i = 3; i < built.blocks.length; i += 4) {
    const is = built.blocks[i];
    if (rocket.blocks[i]) parts++;
    // A chimney's stays.
    if (is === KIND.smoke) assert.ok([KIND.air, KIND.smoke].includes(ready.blocks[i]));
    else assert.equal(is, rocket.blocks[i] || ready.blocks[i]);
  }
  assert.ok(parts > 500);
});

test("each program has its own character on the roof", () => {
  const drawn = (app) => {
    const town = townOf({ rows: [{ id: "a", at: at(9), app }], now: at(9, 30) });
    return Buffer.from(build(town).blocks);
  };
  assert.ok(!drawn("claude").equals(drawn("opencode")));
});

test("the lights come on building by building, only where something is new, and the cuts between them miss every floor", () => {
  for (const [name, rows] of Object.entries(DAYS)) {
    const town = townOf({ rows, now: at(23, 50) }),
      strips = stripsOf(town, new Set([rows.at(-1).id]));
    assert.deepEqual(
      strips.filter(({ isNew }) => isNew),
      [strips.at(-1)],
      name,
    );
    for (const { x } of strips)
      assert.ok(!floorsOf(town).some((one) => one.x < x && x < one.x + one.wide), `${name}: ${x} cuts no floor`);
  }
});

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

test("a picture is drawn again for what it would show, and not for anything else", () => {
  const rows = DAYS["a slow one"],
    facts = { rows, now: at(13), theme: "dark", beats: false, most: false },
    key = keyOf(facts);
  assert.equal(keyOf({ ...facts, now: at(13, 20) }), key, "twenty minutes later it's the same town");
  for (const [why, more] of Object.entries({
    "one more shipped": { rows: [...rows, { id: "new", at: at(15), app: "claude" }] },
    "the other theme": { theme: "light" },
    "the sun is down": { now: at(21) },
    "it beats yesterday": { beats: true },
    "another day": { now: at(13, 0, 23) },
  }))
    assert.notEqual(keyOf({ ...facts, ...more }), key, why);
  const night = { ...facts, now: at(23, 10) };
  assert.equal(keyOf(night), keyOf({ ...night, now: at(23, 50) }));
  assert.notEqual(keyOf(night), keyOf({ ...night, now: at(23, 50) + 1_200_000 }), "past midnight it's another day's");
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

test("the town's day has the same sunrise and sunset as the lamp over Home", () => {
  for (const month of [0, 3, 5, 8, 11]) {
    const sky = (hour) => skyAt(new Date(2026, month, 21, 0, Math.round(hour * 60)).getTime()),
      { rise, set } = sunTimes(new Date(2026, month, 21, 12).getTime());
    assert.deepEqual(
      [rise - 0.65, rise - 0.55, rise + 1.25, set - 1.15, set + 0.65, set + 0.75].map(sky),
      ["night", "dawn", "day", "dusk", "dusk", "night"],
      `${month}`,
    );
  }
});

test("a lit tree stands beside the houses from the first of December until the sixth of January, and never on one or on the pad", () => {
  const on = (month, day) => standsOn(new Date(2026, month, day, 12)).map(({ name }) => name);
  assert.deepEqual(
    [on(10, 30), on(11, 1), on(11, 31), on(0, 6), on(0, 7)].map((all) => all.includes("christmas")),
    [false, true, true, true, false],
  );
});

test("each season has one thing of its own beside the houses, at Christmas the small town has the tree too, and none is on a house or on the pad", () => {
  const months = [0, 3, 6, 9, 11];
  assert.equal(new Set(months.slice(0, 4).map((month) => standsOn(new Date(2026, month, 20))[0].name)).size, 4);
  for (const [name, rows, month] of Object.entries({ none: [], ...DAYS }).flatMap((day) =>
    months.map((m) => [...day, m]),
  ))
    for (const isStrip of rows.length ? [false, true] : [true])
      for (const beats of isStrip ? [false] : [false, true]) {
        const now = new Date(2026, month, 22, 23, 50).getTime(),
          { stands, buildings, pad } = townOf({ rows, now, beats, isStrip }),
          why = `${name} in ${month}${isStrip ? ", small" : ""}${beats ? ", beaten" : ""}`;
        // Only a day with something in every hour has no room for one.
        if (name !== "every hour") assert.equal(stands.length, isStrip && month === 11 ? 2 : 1, why);
        for (const { x, wide } of stands) {
          assert.ok(x >= 0 && x + wide <= WIDE, `${why}: ${x}`);
          for (const one of buildings) assert.ok(one.x + one.wide <= x || x + wide <= one.x, `${why}: on a house`);
          if (pad !== null) assert.ok(pad + 8 <= x || x + wide <= pad - 8, `${why}: on the pad`);
        }
      }
});

test("however many hours had something in them, all of the small town is in its picture", () => {
  for (const month of [0, 3, 6, 9, 11])
    for (let count = 1; count <= 24; count++) {
      const now = new Date(2026, month, 22, 23, 50).getTime(),
        rows = dayOf(...Array(count).fill(1)).map((row, i) => ({
          ...row,
          at: new Date(2026, month, 22, i, 5).getTime(),
        })),
        { buildings, stands, spans } = townOf({ rows, now, isStrip: true });
      for (const { x, wide } of [...buildings, ...stands]) {
        assert.ok(x >= 0 && x + wide <= WIDE, `${count} hours in ${month}: ${x} to ${x + wide}`);
        assert.ok(Math.max(WIDE / 2 - x, x + wide - WIDE / 2) <= spans / 2, `${count} in ${month}: past ${spans}`);
      }
    }
});

test("what stands beside the houses is whole in the picture, and in its own room", () => {
  const cells = (month, stands) => {
    const now = new Date(2026, month, 20, 12).getTime(),
      scene = { ...townOf({ rows: [], now, isStrip: true }), isCold: false };
    return { scene, ...build({ ...scene, stands: stands ?? scene.stands }, { season: "summer" }) };
  };
  for (const month of [0, 3, 6, 9, 11])
    for (const one of cells(month).scene.stands) {
      const { scene, blocks, deep } = cells(month, [one]),
        bare = cells(month, []).blocks;
      let parts = 0;
      for (let z = 0; z < deep; z++)
        for (let y = 0; y < BOX.tall; y++)
          for (let i = 0; i < BOX.wide; i++) {
            const cell = ((z * BOX.tall + y) * BOX.wide + i) * 4;
            if ([0, 1, 2, 3].every((c) => blocks[cell + c] === bare[cell + c])) continue;
            const x = i - BOX.left,
              left = x + SLOPE[0] * (z - scene.front),
              up = GROUND + y - BOX.under + SLOPE[1] * z;
            parts++;
            assert.ok(
              left >= one.x - 1 && left <= one.x + one.wide,
              `${one.name}: ${left} of ${one.x} and ${one.wide}`,
            );
            assert.ok(up + 1 <= scene.high, `${one.name}: ${up} of ${scene.high} up`);
          }
      assert.ok(parts > 500, one.name);
    }
});

test("at Christmas there are lights on the tree and along the roofs, and they shine by day too", () => {
  const lit = (month, day, isDay) => {
    const now = new Date(2026, month, day, 23).getTime(),
      { blocks } = build(townOf({ rows: DAYS["a slow one"], now }), { season: "winter", isDay }),
      colors = new Set();
    for (let i = 0; i < blocks.length; i += 4)
      if (blocks[i + 3] === KIND.lamp) colors.add([...blocks.subarray(i, i + 3)].join());
    return colors.size;
  };
  assert.ok(lit(11, 24, true) >= lit(1, 24, true) + 5);
  assert.ok(lit(11, 24, false) >= 5);
});

test("smoke goes up from the chimneys from November to February, over the roofs and no higher than the picture", () => {
  for (const isStrip of [false, true])
    for (const [month, isCold] of [
      [9, false],
      [10, true],
      [1, true],
      [2, false],
    ]) {
      const now = new Date(2026, month, 22, 23, 50).getTime(),
        scene = townOf({ rows: DAYS["a busy one"], now, isStrip }),
        { blocks } = build(scene, { season: seasonOf(now) });
      let parts = 0;
      for (let z = 0; z < scene.front + 18; z++)
        for (let y = 0; y < BOX.tall; y++)
          for (let x = 0; x < BOX.wide; x++) {
            if (blocks[((z * BOX.tall + y) * BOX.wide + x) * 4 + 3] !== KIND.smoke) continue;
            parts++;
            assert.ok(GROUND + y - BOX.under + SLOPE[1] * z < scene.high, `${x} ${y} ${z} is cut off`);
          }
      assert.equal(parts > 200, isCold, `${month}, ${isStrip}: ${parts}`);
    }
});

const SEASONS = ["winter", "spring", "summer", "fall"];
test("the sidebar's town has the card's light and sky at each part of the day, and by day it's calmer", () => {
  const of = (sky, theme, isStrip) =>
      setting(townOf({ rows: DAYS["a slow one"], now: at(12), isStrip }), { deep: 1, flame: null }, sky, theme, 1),
    light = ({ sun, beam, over, under, sky, haze }) => ({ sun, beam, over, under, sky, haze });
  for (const theme of ["dark", "light"])
    for (const sky of ["night", "dawn", "day", "dusk"]) {
      const [small, card] = [of(sky, theme, true), of(sky, theme, false)];
      assert.deepEqual(light(small), light(card));
      assert.ok(small.bright <= card.bright && small.bright > card.bright / 2);
      assert.deepEqual([small.melts > 0, card.melts], [true, 0], "and only its sky turns into what's over it");
    }
  assert.ok(of("day", "dark", true).bright < of("day", "dark", false).bright);
});

test("the moon in the sidebar's town is clear of every tall house, and in sight in a narrow sidebar", () => {
  for (const [name, rows] of Object.entries(DAYS)) {
    const now = at(23, 30),
      scene = townOf({ rows, now, isStrip: true }),
      { orb } = setting(scene, build(scene), "night", "dark", 1),
      [x, y, r] = orb,
      over = scene.buildings.filter(
        (one) => scene.ground + one.top > y - r && one.x < x + r && one.x + one.wide > x - r,
      ),
      free = scene.buildings.every((one) => scene.ground + one.top > y - r); // Then there's nowhere else for it.
    assert.ok(!over.length || free || over.length < scene.buildings.length / 4, `${name}: ${over.length} before it`);
    assert.ok(x - r > (WIDE - 134) / 2 && x + r < (WIDE + 134) / 2, name);
    assert.ok(y + r <= scene.high - 6, "and under where the sky ends");
  }
});

test("the season goes by the month, and something falls in all but summer", () => {
  assert.deepEqual(
    Array.from({ length: 12 }, (_, month) => SEASONS.indexOf(seasonOf(new Date(2027, month, 1)))),
    [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 0],
  );
  assert.deepEqual(
    [0, 3, 6, 9].map((month) => Boolean(fallColors(new Date(2027, month, 5)))),
    [true, true, false, true],
  );
});

test("each season and holiday has a town of its own, and nothing that grows stands before a window", () => {
  const scene = townOf({ rows: DAYS["a slow one"], now: at(16, 30) }),
    drawn = new Set();
  const looks = [
    ...SEASONS.map((season) => ({ season })),
    ...HOLIDAYS.map(({ name }) => ({ season: "winter", wears: name })),
  ];
  for (const look of looks) {
    const { blocks } = build(scene, look),
      kindAt = (x, y, z) => blocks[((z * BOX.tall + y) * BOX.wide + x) * 4 + 3];
    drawn.add(Buffer.from(blocks).toString("latin1"));
    let windows = 0;
    for (let x = 0; x < BOX.wide; x++)
      for (let y = 0; y < BOX.tall; y++) {
        if (kindAt(x, y, scene.front + 1) !== KIND.window) continue;
        windows++;
        for (let z = scene.water; z <= scene.front - 2; z++)
          assert.equal(kindAt(x, y, z), KIND.air, `${look.season} at ${x}, ${y}, ${z}`);
      }
    assert.ok(windows > 20);
  }
  assert.equal(drawn.size, looks.length);
});

test("snow covers the roofs and the ground, petals and leaves lie about on both, and summer has the ground bare", () => {
  const scene = townOf({ rows: DAYS["a busy one"], now: at(23, 30) });
  // The color on top of each column over a stretch of the town, seen from above.
  const tops = (season, from, to) => {
    const { blocks } = build(scene, { season }),
      colors = [];
    for (let z = from; z < to; z++)
      for (let x = 20; x < 170; x++) {
        let y = BOX.tall - 1;
        while (y > 0 && !blocks[((z * BOX.tall + y) * BOX.wide + x) * 4 + 3]) y--;
        const cell = ((z * BOX.tall + y) * BOX.wide + x) * 4;
        colors.push([...blocks.subarray(cell, cell + 3)]);
      }
    return colors;
  };
  const share = (colors, is) => colors.filter(is).length / colors.length,
    isWhite = (c) => Math.min(...c) > 215,
    isPink = ([r, g, b]) => r > 225 && g < 215 && b > g,
    isOrange = ([r, g, b]) => r > 170 && b < 70 && g < r * 0.8;
  const ground = [scene.front - 5, scene.front - 2],
    roofs = [scene.front + 7, scene.front + 12]; // Behind the characters on them.
  assert.ok(share(tops("winter", ...ground), isWhite) > 0.8);
  assert.ok(share(tops("winter", ...roofs), isWhite) > 0.6);
  for (const [season, is] of [
    ["spring", isPink],
    ["fall", isOrange],
  ])
    for (const where of [ground, roofs]) {
      const lies = share(tops(season, ...where), is);
      assert.ok(lies > 0.01 && lies < 0.3, `${season}: ${lies}`);
    }
  assert.equal(
    share(tops("summer", ...ground), (c) => isWhite(c) || isPink(c) || isOrange(c)),
    0,
  );
});

test("a tree, a parasol or a lamp beside a house leaves its windows clear, as the town is looked at", () => {
  // Between two of these hours there's just enough room for a lamp and trees.
  const tight = dayOf(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 1, 0, 0, 0, 1, 0, 0, 3, 0, 3);
  for (const season of SEASONS)
    for (const [name, isStrip] of [
      ["a slow one", false],
      ["tight", false],
      ["a busy one", false],
      ["a busy one", true],
    ]) {
      const scene = townOf({ rows: name === "tight" ? tight : DAYS[name], now: at(23, 59), isStrip }),
        { blocks } = build(scene, { season }),
        kindAt = (x, y, z) => blocks[((z * BOX.tall + y) * BOX.wide + x) * 4 + 3],
        glass = scene.front + 1;
      for (let x = BOX.left; x < BOX.wide; x++)
        for (let y = 0; y < BOX.tall; y++) {
          if (kindAt(x, y, glass) !== KIND.window) continue;
          // In the small town the snow on a roof's edge hangs a little over the highest windows.
          for (let z = scene.water; z < scene.front - (isStrip ? 2 : 0); z++) {
            const back = glass - z,
              before = kindAt(Math.floor(x + 0.5 + SLOPE[0] * back), Math.floor(y + 0.5 + SLOPE[1] * back), z);
            assert.equal(before, KIND.air, `${season}, ${name}: ${x}, ${y} behind ${z}`);
          }
        }
    }
});

test("snow lies on the sills, and a petal or a leaf on some of them", () => {
  for (const name of ["a slow one", "a busy one"]) {
    const scene = townOf({ rows: DAYS[name], now: at(23, 30) });
    // The colors of what's one block before a window and one under it.
    const sills = (season) => {
      const { blocks } = build(scene, { season }),
        cell = (x, y, z) => ((z * BOX.tall + y) * BOX.wide + x) * 4,
        isGlass = (x, y) => blocks[cell(x, y, scene.front + 1) + 3] === KIND.window,
        colors = [];
      for (let x = 0; x < BOX.wide; x++)
        for (let y = 1; y < BOX.tall; y++) {
          const under = cell(x, y - 1, scene.front - 1);
          if (isGlass(x, y) && !isGlass(x, y - 1) && blocks[under + 3])
            colors.push([...blocks.subarray(under, under + 3)].join());
        }
      return colors;
    };
    const bare = sills("summer");
    assert.ok(bare.length > 20);
    assert.deepEqual([...new Set(sills("winter"))], ["238,243,247"], name);
    for (const season of ["spring", "fall"]) {
      const changed = sills(season).filter((color, i) => color !== bare[i]).length / bare.length;
      assert.ok(changed > 0.03 && changed < 0.45, `${season}, ${name}: ${changed}`);
    }
  }
});

test("trees stand on the hills and not on each other", () => {
  const scene = townOf({ rows: DAYS["a slow one"], now: at(23, 30) });
  for (const season of SEASONS) {
    const { blocks } = build(scene, { season });
    let tallest = 0;
    // Behind the houses and before the bridge.
    for (let z = scene.front + 18; z < scene.front + 45; z++)
      for (let x = 0; x < BOX.wide; x++)
        for (let y = BOX.tall - 1; y > tallest; y--)
          if (blocks[((z * BOX.tall + y) * BOX.wide + x) * 4 + 3] !== KIND.air) tallest = y;
    assert.ok(tallest - BOX.under < 30, `${season}: ${tallest - BOX.under}`);
  }
});

test("the small town has every building in its picture, whole, with nothing behind it, and trees of its own each day", () => {
  for (const [name, rows] of Object.entries({ none: [], ...DAYS })) {
    const scene = townOf({ rows, now: at(23, 50), isStrip: true }),
      { blocks, deep } = build(scene, { season: "winter" });
    assert.equal(scene.buildings.flatMap(({ items }) => items).length, scene.count, name);
    for (const { x, wide } of scene.buildings) assert.ok(x >= 0 && x + wide <= WIDE, `${name}: ${x}`);
    for (let z = 0; z < deep; z++)
      for (let y = 30; y < BOX.tall; y++)
        for (let x = 0; x < BOX.wide; x++) {
          if (blocks[((z * BOX.tall + y) * BOX.wide + x) * 4 + 3] === KIND.air) continue;
          const up = GROUND + y - BOX.under + SLOPE[1] * z;
          assert.ok(up < scene.high, `${name}: ${x} ${y} ${z} is cut off, ${up} of ${scene.high} up`);
        }
  }
  const [one, same, next] = [0, 5, 24].map((hours) =>
    Buffer.from(build(townOf({ rows: [], now: at(9) + hours * 3_600_000, isStrip: true })).blocks),
  );
  assert.ok(one.equals(same));
  assert.ok(!one.equals(next));
});

test("who stands in the small town each has a cell of their own, and whoever waves has an arm clear of any hat", () => {
  for (const { name: wears } of [{ name: null }, ...HOLIDAYS]) {
    const { blocks } = petsOf({ wears }),
      column = (x) => {
        for (let y = BOX.tall - 1; y >= BOX.under; y--)
          for (let z = 0; z < 24; z++)
            if (blocks[((z * BOX.tall + y) * BOX.wide + x + BOX.left) * 4 + 3] !== KIND.air) return y - BOX.under + 1;
        return 0;
      };
    for (const [a] of PETS.apps.entries())
      for (const [p, pose] of PETS.poses.entries()) {
        const from = (a * PETS.poses.length + p) * PETS.cell,
          tall = Array.from({ length: PETS.cell }, (_, i) => column(from + i));
        assert.deepEqual([tall[0], tall.at(-1)], [0, 0], `${pose} reaches into the next one's`);
        assert.ok(Math.max(...tall) + GROUND + SLOPE[1] * (PETS.z + 10) <= PETS.high, `${pose}, ${wears} is cut off`);
        if (pose !== "waves" || wears === "Thanksgiving") continue; // That one's tail is behind all of it.
        const hand = tall.findLastIndex(Boolean);
        assert.ok(tall[hand - 3] < tall[hand] - 4, `${wears}: the arm isn't clear of the rest`);
      }
  }
});
