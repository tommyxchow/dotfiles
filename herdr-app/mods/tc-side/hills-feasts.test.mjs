// Tests for what a holiday puts in the hills (hills-feasts.js). Run: node --test herdr-app/mods/tc-side/hills-feasts.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadMod } from "../../test/fake-host.mjs";

const { HIGH, scene, sceneOf } = await loadMod("tc-side/hills-scene.js"),
  { COLORS, SLEIGH, THINGS, piecesOf } = await loadMod("tc-side/hills-feasts.js"),
  { ORBS } = await import("./hills-bay.js"),
  { HOLIDAYS, LAND_DAYS, landOn } = await import("../../shared/holidays.js");
const at = (...date) => new Date(...date).getTime(),
  PLACE = {
    house: -58,
    at: 31,
    hills: () => 34,
    ground: () => 12,
    aside: 0,
    sea: 43,
    moon: { x: 35, y: 72, size: 5 },
    nth: 3,
  };

test("each day of a year has in the land what's listed for it, and every other day has nothing", () => {
  const found = {};
  for (let d = new Date(2027, 0, 1, 12); d.getFullYear() === 2027; d.setDate(d.getDate() + 1)) {
    const { things = [], hasShower } = landOn(d.getTime());
    for (const name of [...things, ...(hasShower ? ["shower"] : [])])
      (found[name] ??= []).push(`${d.getMonth() + 1}-${d.getDate()}`);
  }
  assert.deepEqual(found, {
    "red lanterns": ["2-5", "2-6", "9-15"],
    rabbit: ["9-15"],
    hearts: ["2-14"],
    "sky lanterns": ["2-20"],
    "gold lanterns": ["3-9"],
    rainbow: ["3-17"],
    "pot of gold": ["3-17"],
    eggs: ["3-28"],
    duck: ["4-1"],
    "paper flags": ["5-5"],
    "pink triangle": ["6-25", "6-26", "6-27"],
    "rainbow flag": ["6-25", "6-26", "6-27"],
    "stars and stripes": ["7-4"],
    shower: ["8-12", "12-13"],
    lamps: ["10-29"],
    "marigold string": ["10-29"],
    "lit pumpkins": ["10-31"],
    bats: ["10-31"],
    marigolds: ["11-1", "11-2"],
    candles: ["11-1", "11-2"],
    "sugar skull": ["11-1", "11-2"],
    smoke: ["11-25"],
    harvest: ["11-25"],
    "house lights": ["12-24", "12-25", "12-26"],
    menorah: ["12-24", "12-25", "12-26", "12-27", "12-28", "12-29", "12-30", "12-31"],
  });
});

test("Easter is the day the church has it, and one more candle is lit each night of Hanukkah", () => {
  for (const day of ["2028-4-16", "2029-4-1", "2030-4-21", "2035-3-25", "2038-4-25"]) {
    const [y, m, d] = day.split("-").map(Number);
    assert.ok(landOn(at(y, m - 1, d, 12)).things?.includes("eggs"), day);
  }
  const lit = (now) => {
    const { things = [], nth } = landOn(now);
    if (!things.includes("menorah")) return 0;
    const flames = [...piecesOf(["menorah"], { ...PLACE, nth })][0].letters.find(({ isFlame }) => isFlame);
    return flames.cells.length - 1; // Less the one that lights the others.
  };
  assert.deepEqual(
    [11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((d) => lit(at(2028, 11, d, 20))),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 0],
  );
  assert.equal(lit(at(2028, 11, 14, 2)), 2, "past midnight it's still that night's");
});

test("every piece is rows of one width, in letters that have a color, and every name there is is on some day", () => {
  const names = new Set();
  for (let d = new Date(2027, 0, 1, 12); d.getFullYear() === 2027; d.setDate(d.getDate() + 1))
    for (const name of landOn(d.getTime()).things ?? []) names.add(name);
  assert.deepEqual([...names].sort(), Object.keys(THINGS).sort());
  for (const [name, pieces] of Object.entries(THINGS))
    for (const { rows, colors = {}, x, y } of pieces(PLACE)) {
      assert.ok(Number.isInteger(x) && Number.isInteger(y), `${name} at ${x} ${y}`);
      assert.equal(new Set(rows.map((row) => row.length)).size, 1, `${name}: ${rows.join("/")}`);
      for (const letter of rows.join("").replaceAll(".", ""))
        assert.match([{ ...COLORS, ...colors }[letter]].flat()[0], /^#[\da-f]{6}/, `${name}: ${letter}`);
    }
  assert.equal(new Set(SLEIGH.map((row) => row.length)).size, 1);
});

test("nothing of a holiday is outside the hills, and no shape has a cell twice, which Herdr would leave out", () => {
  const days = new Map();
  for (let d = new Date(2027, 0, 1, 12); d.getFullYear() === 2027; d.setDate(d.getDate() + 1)) {
    const lands = JSON.stringify(landOn(d.getTime()));
    if (lands !== "{}") days.set(lands, [d.getMonth(), d.getDate()]);
  }
  assert.ok(days.size >= 20 && HOLIDAYS.length + LAND_DAYS.length > 18);
  for (const [month, day] of days.values())
    for (const hour of [13, 23])
      for (const wide of [80, 130, 232]) {
        const its = sceneOf({ wide, now: at(2027, month, day, hour), dark: true }),
          why = `${month + 1}-${day} at ${hour}, ${wide}`;
        for (const { runs = [], fill } of [...its.back, ...its.front]) {
          const seen = new Set();
          assert.match([fill].flat()[0], /^#[\da-f]{6}([\da-f]{2})?$/, why);
          for (const { x, y, wide } of runs) {
            assert.ok(x >= its.from && x + wide <= its.to && y < HIGH, `${why}: ${x} ${y}`);
            for (let i = 0; i < wide; i++) {
              assert.ok(!seen.has(`${x + i} ${y}`), `${why}: ${x + i} ${y} twice`);
              seen.add(`${x + i} ${y}`);
            }
          }
        }
      }
});

test("the hills of one day are never shown on another that has something else in them", () => {
  const kept = new Map(),
    timers = [],
    cx = { timer: { after: (_ms, fn) => timers.push(fn) } },
    made = (now) => {
      scene(kept, { wide: 130, now, dark: true }, cx, () => {});
      while (timers.length) timers.shift()(cx);
      return scene(kept, { wide: 130, now, dark: true }, cx);
    };
  // Halloween's night ends at six in the morning, in the same light. Diwali's noon has the colors and the traffic of the Day of the Dead's.
  assert.notEqual(made(at(2027, 10, 1, 5, 58)), made(at(2027, 10, 1, 6, 2)));
  assert.notEqual(made(at(2027, 9, 29, 12)), made(at(2027, 10, 1, 12)));
});

test("the moon is only away when there are fireworks or it's a new one, so with less motion it's there on New Year's", () => {
  const moons = (now, still) =>
    sceneOf({ wide: 232, now, dark: true, still }).back.filter(({ fill }) => fill === ORBS.night[3]).length;
  const party = at(2027, 0, 1, 22),
    plain = at(2027, 2, 10, 22);
  assert.ok(moons(plain, true) > 0);
  assert.equal(moons(party, true), moons(plain, true));
  assert.equal(moons(party, false), 0);
  assert.equal(moons(at(2027, 9, 29, 22), true), 0, "and at Diwali, which is at the new moon");
});
