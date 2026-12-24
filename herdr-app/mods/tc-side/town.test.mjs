import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BLOCK,
  GROUND,
  SAYS,
  SLOPE,
  WIDE,
  floorsOf,
  happens,
  hoursOf,
  keyOf,
  launchOf,
  saysOf,
  skyAt,
  streakTo,
  stripsOf,
  townOf,
} from "./town.js";
import { BOX, KIND, build, rocketOf } from "./town-blocks.mjs";
import { setting } from "./town-light.mjs";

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
    for (const [beats, most] of [[], [true], [true, true]]) {
      const town = townOf({ rows, now: at(23, 50), beats, most }),
        { blocks, deep } = build(town, { crew: Array(12).fill("claude"), wears: "Christmas" }),
        words = { right: (SAYS.left + SAYS.wide) / BLOCK - 8, under: town.high - (SAYS.top + SAYS.high) / BLOCK };
      for (let z = town.front - 2; z < Math.min(deep, town.front + 17); z++)
        for (let x = 0; x < WIDE; x++) {
          if (town.pad !== null && Math.abs(x - town.pad) < 22) continue; // The rocket.
          for (let y = 45; y < BOX.tall; y++) {
            if (blocks[((z * BOX.tall + y) * BOX.wide + x + BOX.left) * 4 + 3] === KIND.air) continue;
            const [left, up] = [x + SLOPE[0] * (z - town.front), GROUND + y - BOX.under + SLOPE[1] * z];
            if (up < town.high && (left > words.right || up < words.under)) continue;
            assert.fail(
              `${name}${beats ? ", beaten" : ""}${most ? ", the most" : ""}: ${x} ${y} ${z} is ${up < town.high ? "behind the words" : "cut off"}, ${up} up`,
            );
          }
        }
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
