// Tests for the Bay's hills (hills-day.js, hills-scene.js, hills-crew.js). Run: node --test herdr-app/mods/tc-side/hills-day.test.mjs
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { findAll, loadMod, theme } from "../../test/fake-host.mjs";

const { dayIn, happens, isTree, saysOf, seasonOf, turnOf } = await loadMod("tc-side/hills-day.js");
const { lightAt, skyAt } = await import("../../shared/sky.js");
const { FAR_ROAD, LAND, SEA, fogAt, groundAt } = await loadMod("tc-side/hills-bay.js"),
  { BRIDGE, LIGHTS, MAST, TOWERS, cityTop, lightsOn } = await loadMod("tc-side/hills-city.js");
const { HIGH, fogTimes, keptMore, moreOf, mix, treesFor, outline, scene, sceneOf } =
  await loadMod("tc-side/hills-scene.js");
const { livelierAt } = await loadMod("tc-side/hills-alive.js");
const { paceAt } = await loadMod("tc-side/hills-moves.js");
const { ROCKET, beatOf, drawnAs, figure, shapesOf } = await loadMod("tc-side/hills-crew.js");
const { HQ_ANIMAL, LOOKS } = await import("../../shared/agent-animals.js"),
  { HOLIDAYS } = await import("../../shared/holidays.js");
const { lookOf } = await import("../../shared/animal-moves.js"),
  { MOVES } = await loadMod("tc-side/hills-tricks.js"),
  { PETS, petFiles, posesOf } = await import("../../pets.mjs");
const { poseOf } = await import("../../shared/figure.js");
const { STEPS } = await import("../../shared/steps.js");
const { sunTimes } = await import("../../shared/sun.js");
const at = (month, hour, day = 22) => new Date(2026, month, day, hour).getTime();
const cellsOf = (shapes) => shapes.reduce((sum, { runs }) => sum + runs.reduce((all, { wide }) => all + wide, 0), 0);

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

test("the days before are counted as far back as the log has them whole", () => {
  const now = at(11, 15),
    entry = (days, i) => ({
      kind: "shipped",
      id: `${days} ${i}`,
      repo: "shop",
      change: `fix: ${days} ${i}`,
      at: now - days * 86_400_000,
    }),
    entries = [1, 1, 2, 3].map(entry),
    from = now - 3 * 86_400_000;
  assert.deepEqual(dayIn({ entries, from }, 5, now), { beats: true, most: false, more: 3 });
  assert.equal(
    dayIn({ entries, from: now - 3_600_000 }, 5, now).beats,
    false,
    "with none of them known it says nothing",
  );
});

test("each season, each part of the day and each theme has colors of its own, and one lit fir stands there over Christmas", () => {
  const seen = new Set();
  for (const month of [0, 3, 6, 9])
    for (const hour of [3, 12])
      for (const dark of [true, false])
        seen.add(JSON.stringify(sceneOf({ wide: 240, now: at(month, hour), dark }).front.map(({ fill }) => fill)));
  assert.ok(seen.size >= 12, `${seen.size}`);
  assert.deepEqual([at(10, 9, 30), at(11, 9, 1), at(0, 9, 6), at(0, 9, 7)].map(isTree), [false, true, true, false]);
  assert.deepEqual(
    [0, 3, 6, 9].map((month) => seasonOf(at(month, 12))),
    ["winter", "spring", "summer", "fall"],
  );
});

const rgbOf = (color) => [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)),
  far = (a, b) => Math.hypot(...rgbOf(a).map((n, i) => n - rgbOf(b)[i])),
  bright = (color) => rgbOf(color).reduce((sum, n) => sum + n) / 3,
  // Right in the middle of each part of a day.
  middleOf = (month, light) => {
    const day = at(month, 0),
      { rise, set } = sunTimes(day);
    return day + { night: 23.7, dawn: rise + 0.3, day: 13, dusk: set - 0.25 }[light] * 3_600_000;
  };

test("one hour's light goes over into the next a little at a time, and no color of the hills ever jumps", () => {
  for (const month of [11, 6]) {
    let was = null,
      turning = 0;
    for (let minute = 0; minute < 24 * 60; minute += 2) {
      const now = at(month, 0) + minute * 60_000,
        light = lightAt(now),
        is = sceneOf({ wide: 160, now, dark: true });
      assert.equal(light.is, skyAt(now));
      assert.ok(light.part >= 0 && light.part < 1);
      if (light.part) {
        turning++;
        assert.equal(light.is, light.part < 0.5 ? light.was : light.next);
      } else assert.deepEqual([light.was, light.next], [light.is, light.is]);
      if (was)
        for (const what of ["foot", "fog"])
          assert.ok(far(was[what], is[what]) < 24, `${what} at ${minute}: ${was[what]} ${is[what]}`);
      was = is;
    }
    assert.ok(turning >= 4 * 18 && turning <= 4 * 22, `${2 * turning} minutes of a day`);
  }
});

test("what only one hour has fades out before the next one's comes in", () => {
  const { set } = sunTimes(at(11, 0)),
    its = (minutes) => sceneOf({ wide: 240, now: at(11, 0) + (set + 0.7) * 3_600_000 + minutes * 60_000, dark: true }),
    strong = ({ slots }, kinds) =>
      Math.max(
        0,
        ...slots
          .filter(({ wheel }) => kinds.includes(wheel))
          .map(({ color }) => Number.parseInt(color.slice(7) || "ff", 16)),
      );
  const clouds = [-30, -12, -3].map((minutes) => strong(its(minutes), ["cloud"])),
    stars = [3, 12, 30].map((minutes) => strong(its(minutes), ["star", "lamp"]));
  assert.ok(clouds[0] > clouds[1] && clouds[1] > clouds[2] && clouds[2] < 25, `${clouds}`);
  assert.ok(stars[2] > stars[1] && stars[1] > stars[0] && stars[0] < 50, `${stars}`);
  // The fir is lit at every hour.
  assert.equal(strong(its(0), ["lit"]), 255);
});

test("at night it's dark in every season and either theme, the season is only a hint, and what's lit stands out", () => {
  const colorful = (color) => Math.max(...rgbOf(color)) - Math.min(...rgbOf(color));
  for (const month of [0, 3, 6, 9])
    for (const dark of [true, false]) {
      const [night, day] = ["night", "day"].map((light) => sceneOf({ wide: 240, now: middleOf(month, light), dark })),
        why = `${month} ${dark}`;
      assert.ok(
        bright(night.foot) < (dark ? 45 : 70) && bright(night.foot) < bright(day.foot) / 2,
        `${why}: ${night.foot}`,
      );
      assert.ok(colorful(night.foot) < colorful(day.foot) / 2, why);
      const lands = night.front.flatMap(({ fill }) => (Array.isArray(fill) ? fill : []));
      assert.ok(lands.length > 4 && lands.every((color) => bright(color) < 75), `${why}: ${lands}`);
      // The road itself is as dark as the land, and a car's lights are far from it.
      const [lane] = night.road,
        [x, { y }] = [...lane.at][0],
        paved = night.front.find(
          ({ fill, runs = [] }) =>
            fill.length === 7 && runs.some((run) => run.y === y && run.x <= x && x < run.x + run.wide),
        ).fill;
      assert.ok(bright(paved) < 60, `${why}: ${paved}`);
      const lamps = night.slots.filter(({ wheel }) => /^cars-\d-(head|tail)$/.test(wheel)).map(({ color }) => color);
      assert.equal(new Set(lamps.map((color) => color.slice(0, 7))).size, 2);
      assert.ok(lamps.every((color) => far(color, paved) > 150));
    }
});

test("a car stands out from the road at every step of the light, in both lanes", () => {
  const SEEN = 90,
    mixed = (over, under) => {
      const part = over.length > 7 ? Number.parseInt(over.slice(7), 16) / 255 : 1,
        [a, b] = [rgbOf(over), rgbOf(under)];
      return `#${a
        .map((n, i) =>
          Math.round(b[i] + (n - b[i]) * part)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")}`;
    };
  for (const dark of [true, false])
    // Three days, for each has its own colors.
    for (let minutes = 5 * 60; minutes < 72 * 60; minutes += 12) {
      if (minutes % (24 * 60) < 5 * 60) continue;
      const its = sceneOf({ wide: 240, now: at(11, 0) + minutes * 60_000, dark });
      for (const lane of its.road) {
        const [x, { y }] = [...lane.at][0],
          paved = its.front.find(
            ({ fill, runs = [] }) =>
              fill.length === 7 && runs.some((run) => run.y === y && run.x <= x && x < run.x + run.wide),
          ).fill,
          slots = its.slots.filter(
            ({ wheel, goes }) => goes === lane.goes && /^cars-[358]-(a|b|lamp|rear|head|tail)$/.test(wheel),
          ),
          best = Math.max(...slots.map(({ color }) => far(mixed(color, paved), paved)));
        assert.ok(best > SEEN, `${dark ? "dark" : "light"} at ${minutes / 60}, ${lane.goes}: ${best}`);
      }
    }
});

test("whoever stands there stands out from the ground all day long, in every season and either theme", () => {
  const CLAUDE = "#d97757",
    INKS = { dark: "#fafafa", light: "#171717" },
    light = (color) => {
      const [r, g, b] = rgbOf(color).map((n) =>
        n / 255 <= 0.04 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
    },
    apart = (a, b) => Math.max(light(a), light(b)) / Math.min(light(a), light(b));
  for (const month of [0, 3, 6, 9])
    for (let hour = 0; hour < 24; hour += 0.1)
      for (const dark of [true, false]) {
        const { foot, front, isDarkOut } = sceneOf({ wide: 160, now: at(month, 0) + hour * 3_600_000, dark }),
          [ground] = front.findLast(({ fill }) => Array.isArray(fill)).fill,
          ink = dark || isDarkOut ? INKS.dark : INKS.light;
        for (const color of [foot, ground]) {
          const why = `${month} at ${hour.toFixed(1)}, ${dark ? "dark" : "light"}: ${color}`;
          assert.ok(far(color, CLAUDE) > 34, `${why}, ${far(color, CLAUDE)}`);
          // In a dark sidebar the ink is light by day too, over grass that's calmer.
          assert.ok(apart(ink, color) > (dark ? 1.6 : 3), `${why}, ${apart(ink, color)}`);
        }
      }
});

// A zebra is half dark on purpose, so it's half of an outline that has to show.
test("every animal stands out from all the land it's on, by its own colors or by the thin dark edge around it", () => {
  const RIM = "#1d211c",
    PART = 0.45;
  const edges = LOOKS.flatMap((thing) => ["near", "far"].map((size) => [thing, size])).map(([thing, size]) => {
    const cells = new Map(),
      source = readFileSync(new URL(`./hills-${thing}.svg`, import.meta.url), "utf8");
    assert.ok(source.includes(`fill="${RIM}" opacity="${String(PART).slice(1)}"`), thing);
    posesOf(thing, size).stands.forEach((row, y) =>
      [...row].forEach((own, x) => own !== "." && cells.set(`${2 * x} ${2 * y}`, PETS[thing].ink[own] ?? RIM)),
    );
    const edge = [...cells].filter(([at]) => {
      const [x, y] = at.split(" ").map(Number);
      return [
        [x - 2, y],
        [x + 2, y],
        [x, y - 2],
        [x, y + 2],
      ].some((beside) => !cells.has(beside.join(" ")));
    });
    return [thing, edge.map(([, fill]) => fill)];
  });
  const seen = new Set();
  for (const month of [0, 3, 6, 9])
    for (let hour = 0; hour < 24; hour += 0.5)
      for (const dark of [true, false]) {
        const { foot, front } = sceneOf({ wide: 160, now: at(month, 0) + hour * 3_600_000, dark }),
          land = front.flatMap(({ fill }) => (Array.isArray(fill) ? fill : [])).filter((color) => color.length === 7);
        for (const color of new Set([foot, ...land])) {
          if (seen.has(color)) continue;
          seen.add(color);
          if (far(mix(color, RIM, PART), color) > 34) continue;
          for (const [thing, edge] of edges) {
            const shows = edge.filter((fill) => far(fill, color) > 34).length / edge.length;
            assert.ok(shows > 0.5, `${thing} in ${month} at ${hour}, ${dark ? "dark" : "light"}: ${color}, ${shows}`);
          }
        }
      }
});

test("the morning's light comes from the left and the evening's from the right, with long shadows, and at noon they're short", () => {
  const [dawn, day, dusk, night] = ["dawn", "day", "dusk", "night"].map(
    (light) => sceneOf({ wide: 240, now: middleOf(3, light), dark: true }).casts,
  );
  assert.ok(dawn > 2 && dusk < -2 && Math.abs(day) < 0.5 && night === 0);
});

test("a car's lights reach the road and the grass by it, and nothing that stands before it", () => {
  for (const shipped of [0, 60]) {
    const its = sceneOf({ wide: 240, now: at(11, 22), dark: true, shipped }),
      roads = new Set(
        its.road.flatMap(({ at }) =>
          [...at].flatMap(([x, { y, high }]) => Array.from({ length: high }, (_, i) => `${x} ${y + i}`)),
        ),
      ),
      roadAt = its.front.findLastIndex(({ runs = [] }) => runs.some(({ x, y }) => roads.has(`${x} ${y}`)));
    const stands = new Set(
        its.front
          .slice(roadAt + 1)
          .filter(({ fill }) => fill.length === 7)
          .flatMap(({ runs = [] }) =>
            runs.flatMap(({ x, y, wide }) => Array.from({ length: wide }, (_, i) => `${x + i} ${y}`)),
          ),
      ),
      lit = new Set(
        its.slots
          .filter(({ wheel }) => /^cars-\d-(head|tail|ahead)$/.test(wheel))
          .flatMap(({ x, y, wide }) => Array.from({ length: wide }, (_, i) => `${x + i} ${y}`)),
      );
    assert.ok(lit.size > roads.size, "the grass too");
    assert.deepEqual(
      [...lit].filter((cell) => stands.has(cell)),
      [],
    );
  }
});

test("the rocket has no cell twice, which Herdr would leave out", () => {
  for (const { fill, runs } of shapesOf(ROCKET)) {
    const all = runs.flatMap(({ x, y, wide }) => Array.from({ length: wide }, (_, i) => `${x + i} ${y}`));
    assert.equal(new Set(all).size, all.length, fill);
  }
});

test("nothing of it is outside its place, and no shape has a cell twice, which Herdr would leave out", () => {
  for (const wide of [100, 150, 194, 240])
    for (const [month, hour] of [
      [11, 22],
      [3, 12],
      [9, 18],
    ]) {
      const { from, to, back, front } = sceneOf({ wide, now: at(month, hour), dark: true, shipped: 40 });
      assert.ok(to - from >= wide);
      for (const { runs = [], line = [] } of [...back, ...front]) {
        for (const [x, y] of line) assert.ok(x >= from && x <= to && y >= 0 && y <= HIGH, `${x}, ${y}`);
        const taken = new Set();
        for (const { x, y, wide } of runs) {
          assert.ok(x >= from && x + wide <= to && y < HIGH, `${x}, ${y}`);
          for (let i = x; i < x + wide; i++) {
            assert.ok(!taken.has(`${i} ${y}`));
            taken.add(`${i} ${y}`);
          }
        }
      }
    }
});

test("however narrow it is, the sea is in sight", () => {
  for (const wide of [130, 150, 194, 240]) {
    const { back, to } = sceneOf({ wide, now: at(6, 12), dark: false }),
      ridge = back.at(-1).runs,
      seaAt = Array.from({ length: 20 }, (_, i) => to - 1 - i).filter(
        (x) => !ridge.some((run) => run.y === 30 && x >= run.x && x < run.x + run.wide),
      );
    assert.ok(seaAt.length > 8, `${wide}: ${seaAt.length}`);
  }
});

test("the bridge, the pyramid, the rounded tower and the mast are in sight at every width, low over the sea", () => {
  const ends = [BRIDGE.to, ...TOWERS.map(({ x, wide }) => x + wide), MAST.x + MAST.rows[0].length];
  for (const wide of [100, 117, 134, 150, 194, 240]) {
    const { from, to, aside } = sceneOf({ wide, now: at(6, 12), dark: false });
    for (const x of ends) assert.ok(x - aside <= to, `${wide}: ${x}`);
    assert.ok(BRIDGE.towers[0] - aside > from, `${wide}: the bridge's near tower`);
  }
  const tops = Array.from({ length: 200 }, (_, x) => cityTop(x));
  assert.ok(SEA + Math.max(...tops) < HIGH * 0.7, "it stays low");
  assert.ok(Math.max(...tops) >= 12, "and is still a skyline");
  assert.ok(lightsOn(1) === 1 && lightsOn(0.8) < 0.5 && lightsOn(0) === 0, "at dusk only its first lights are on");
});

// Tommy, 12/28: "city lights dont do nothing".
test("only at night the city has windows, and about every other second one goes on or off", () => {
  assert.equal(sceneOf({ wide: 240, now: at(11, 12), dark: true }).windows.length, 0);
  const its = sceneOf({ wide: 240, now: at(11, 22), dark: true }),
    // Each goes on and off once a turn. The fir's lights are among them, further down.
    alive = its.slots.filter(({ wheel, y }) => wheel === "lit" && y >= SEA),
    changes = alive.reduce((sum, { ms }) => sum + 2000 / ms, 0);
  assert.ok(alive.length > 8 && alive.length < its.windows.length, `${alive.length} of ${its.windows.length}`);
  assert.ok(changes > 0.2 && changes < 1.5, `${changes} a second`);
});

const HOURS = { night: 23, dawn: 8, day: 12, dusk: 17 },
  // The last are the fir's lights by day. In a narrow sidebar land hides nearly all of the fog, and only its edge moves.
  ALWAYS = ["glint", "lit"];
const drives = ({ wheel }) => wheel.startsWith("cars-"); // Those have tests of their own (hills-road.test.mjs).
const kindsOf = (its) => [...new Set(its.slots.filter((one) => !drives(one)).map(({ wheel }) => wheel))].sort();

test("something goes on in the hills at every hour and width, all of it in sight and none of it much", () => {
  for (const [light, hour] of Object.entries(HOURS))
    for (const wide of [140, 160, 200, 240, 320]) {
      const its = sceneOf({ wide, now: at(11, hour), dark: true, shipped: 12 }),
        why = `${light}, ${wide}`,
        kinds = kindsOf(its);
      assert.equal(skyAt(at(11, hour)), light);
      const all = [
        ...ALWAYS,
        ...(wide > 180 ? ["wisp"] : []),
        ...(light === "night" ? ["star", "lamp"] : ["cloud", "gust"]),
      ].sort();
      assert.deepEqual(
        kinds.filter((kind) => kind !== "birds"),
        all,
        why,
      );
      assert.equal(kinds.includes("birds"), light !== "night", `${why}: birds`);
      assert.ok(its.slots.length <= 110, `${why}: ${its.slots.length}, and each costs something at every step`);
      const solid = its.front.filter(({ fill }) => fill.length === 7).flatMap(({ runs = [] }) => runs);
      for (const { wheel, x, y, wide, high = 1, ms, color } of its.slots.filter((one) => !drives(one))) {
        assert.ok(x >= its.from && x + wide <= its.to && y >= 0 && y + high <= HIGH, `${why}: ${wheel} at ${x} ${y}`);
        assert.ok(Number.isInteger(x) && Number.isInteger(y) && ms > 5000, `${why}: ${wheel}`);
        // In one that's shorter, what drifts through would be cut at its ends.
        assert.ok(wide >= ({ wisp: 43, cloud: 77 }[wheel] ?? 0), `${why}: ${wheel}, ${wide}`);
        assert.match(color, /^#[\da-f]{6}([\da-f]{2})?$/);
        // Herdr puts them over all else, so one behind the land would shine through it.
        if (["star", "lamp", "glint", "cloud", "wisp", "birds"].includes(wheel))
          assert.ok(
            !solid.some((run) => run.x < x + wide && x < run.x + run.wide && run.y >= y && run.y < y + high),
            `${why}: ${wheel} at ${x} ${y} is behind something`,
          );
      }
    }
  const { slots } = sceneOf({ wide: 240, now: at(11, 23), dark: true });
  assert.equal(new Set(slots.filter(({ wheel }) => wheel === "lamp").map(({ turned }) => turned)).size, 2, "no alarm");
  const summer = sceneOf({ wide: 240, now: at(6, 13), dark: false });
  assert.ok(!kindsOf(summer).includes("lit"), "the fir's lights are up over Christmas alone");
});

test("no two stars, windows, glints, lights or drifts go at one pace", () => {
  for (const hour of Object.values(HOURS)) {
    const { slots } = sceneOf({ wide: 320, now: at(11, hour), dark: true });
    for (const kind of ["star", "lit", "glint"]) {
      const its = slots.filter(({ wheel }) => wheel === kind);
      assert.equal(new Set(its.map(({ ms }) => ms)).size, its.length, `${hour}: ${kind}`);
    }
    // A wisp and a cloud are two slots each, one within the other, which go together.
    const wisps = slots.filter(({ wheel }) => wheel === "wisp");
    assert.equal(new Set(wisps.map(({ ms }) => ms)).size, wisps.length / 2);
    assert.equal(
      new Set(slots.filter(({ wheel }) => wheel === "cloud").map(({ ms }) => ms)).size,
      hour === HOURS.night ? 0 : 2,
    );
  }
});

test("a star or window that's alive isn't in the drawing too, and a card and whoever wants less motion have all of them in it", () => {
  const how = { wide: 240, now: at(11, 23), dark: true },
    [alive, still, card] = [sceneOf(how), sceneOf({ ...how, still: true }), sceneOf({ ...how, round: 6 })];
  assert.deepEqual([still.more, card.slots, card.more], [[], [], []]);
  assert.ok(still.slots.length > 5 && still.slots.every(drives), "the cars stand on the road");
  const drawn = (its) => cellsOf(its.back.filter(({ runs }) => runs)),
    of = (kind) => alive.slots.filter(({ wheel }) => wheel === kind);
  assert.ok(drawn(still) - drawn(alive) >= of("star").length + of("lamp").length);
  const lit = of("lit").filter(({ seed }) => seed !== undefined);
  const warm = new Set(
    alive.back
      .filter(({ fill }) => fill === `${LIGHTS.warm}e6`)
      .flatMap(({ runs }) => runs.flatMap(({ x, y, wide }) => Array.from({ length: wide }, (_, i) => `${x + i} ${y}`))),
  );
  assert.ok(lit.length > 1 && warm.size > 1);
  assert.ok(lit.every(({ x, y }) => !warm.has(`${x} ${y}`)));
});

test("what the pointer adds is nothing at rest, comes in a little at a time, and none of it jumps", () => {
  for (const hour of Object.values(HOURS)) {
    const its = sceneOf({ wide: 240, now: at(11, hour), dark: true }),
      strong = (lived, pace) =>
        new Map(
          livelierAt(its, lived, pace).flatMap(({ fill, runs }) =>
            runs.map(({ x, y }) => [`${x} ${y}`, Number.parseInt(fill.slice(7), 16)]),
          ),
        ),
      most = (was, is) =>
        Math.max(0, ...[...was.keys(), ...is.keys()].map((at) => Math.abs((was.get(at) ?? 0) - (is.get(at) ?? 0))));
    assert.deepEqual(livelierAt(its, 5000, 0), []);
    let [seen, jumps] = [0, 0];
    for (let lived = 0; lived < 20_000; lived += 140) {
      const pace = paceAt(Math.min(1, lived / 900)),
        [is, next] = [strong(lived, pace), strong(lived + 140, paceAt(Math.min(1, (lived + 140) / 900)))];
      seen = Math.max(seen, is.size);
      jumps = Math.max(jumps, most(is, next));
    }
    assert.ok(seen > 3, `${hour}: ${seen}`);
    assert.ok(jumps <= 110, `${hour}: ${jumps} of 255 from one step to the next`);
  }
});

test("the fog's layers move one after another, and none ever goes back", () => {
  assert.equal(fogTimes(0).length, fogAt(0).length);
  for (let step = 0; step < 60; step++) {
    const [was, is] = [fogTimes(140 * step), fogTimes(140 * (step + 1))];
    assert.equal(is.filter((at, i) => at !== was[i]).length, 1);
    assert.ok(is.every((at, i) => at >= was[i] && 140 * (step + 1) - at < 3 * 140));
  }
});

test("a light on the fir that goes on and off isn't drawn under itself", () => {
  const its = sceneOf({ wide: 240, now: at(11, 12), dark: true }),
    lights = its.slots.filter(({ wheel }) => wheel === "lit");
  assert.ok(lights.length > 3);
  for (const { x, y, color } of lights)
    assert.ok(
      !its.front.some(
        ({ fill, runs = [] }) =>
          fill === color && runs.some((run) => run.y === y && run.x <= x && x < run.x + run.wide),
      ),
    );
});

test("each thing that shipped is one more tree, and none of the others moves for it", () => {
  const few = treesFor(4, 240),
    more = treesFor(5, 240);
  assert.deepEqual(more.slice(0, few.length), few);
  assert.ok(treesFor(30, 240).length > treesFor(3, 240).length + 20);
  const trees = (shipped) =>
    cellsOf(sceneOf({ wide: 240, now: at(6, 12), dark: true, shipped }).front.filter(({ runs }) => runs));
  assert.ok(trees(20) > trees(1));
});

test("the fog drifts by about a cell at most from one step to the next, and stands still while the clock does", () => {
  const from = -120,
    lines = (now) => fogAt(now).map(({ top }) => Array.from({ length: 170 }, (_, i) => top(from + i)));
  assert.deepEqual(lines(5000), lines(5000));
  let went = 0;
  for (let now = 0; now < 40_000; now += 80) {
    const [a, b] = [lines(now), lines(now + 80)];
    for (const [i, line] of a.entries())
      for (const [j, y] of line.entries()) {
        assert.ok(Math.abs(b[i][j] - y) < 0.6);
        went = Math.max(went, Math.abs(b[i][j] - a[0][j]));
      }
  }
  assert.ok(went > 1);
});

test("each thing that shipped has a tree of its own, up to the most there's room for", () => {
  for (const wide of [120, 140, 160, 194, 240])
    for (let n = 1; n <= 60; n++) {
      const all = treesFor(n, wide);
      assert.equal(all.length, treesFor(n - 1, wide).length + 1, `${n} in ${wide}`);
      assert.ok(Math.abs(all.at(-1).x) < wide / 2, `${n} in ${wide} is at ${all.at(-1).x}`);
    }
  assert.equal(treesFor(61, 240).length, treesFor(60, 240).length);
});

test("on Home it does too, right up to where the bridge starts", async () => {
  const { farRoad } = await import("../../land-pictures.mjs"),
    its = farRoad();
  assert.deepEqual(
    its.map(({ x }) => x),
    Array.from({ length: BRIDGE.from - FAR_ROAD.from }, (_, i) => FAR_ROAD.from + i),
  );
  for (const [i, { y }] of its.entries()) if (i) assert.ok([0, 1].includes(its[i - 1].y - y), `a jump at ${its[i].x}`);
});

test("only water lies over whoever swims, and none of the bank behind them", async () => {
  const { pondOf } = await import("../../land-pictures.mjs");
  for (const light of ["night", "dawn", "day", "dusk", "light"]) {
    const { width, height, data } = pondOf(light, "over"),
      sum = (x, y) => [0, 1, 2].reduce((all, i) => all + data[4 * (y * width + x) + i], 0),
      shows = (x, y) => data[4 * (y * width + x) + 3] > 0;
    for (let y = 0; y < height; y++) {
      if (!shows(width / 2, y)) continue;
      for (let x = 0; x < width; x++)
        if (shows(x, y)) assert.ok(sum(x, y) >= 0.8 * sum(width / 2, y), `${light}: a dark one at ${x}, ${y}`);
    }
  }
});

test("the land goes from one season to the next over four weeks, and never turns overnight", () => {
  const noon = (day) => new Date(2027, 0, day, 12).getTime(),
    foots = Array.from({ length: 366 }, (_, i) => sceneOf({ wide: 60, now: noon(i + 1), dark: true, still: true })).map(
      ({ foot, summer }) => ({ rgb: [1, 3, 5].map((i) => Number.parseInt(foot.slice(i, i + 2), 16)), summer }),
    );
  let turns = 0;
  for (const [i, { rgb, summer }] of foots.entries()) {
    if (!i) continue;
    const by = Math.max(...rgb.map((part, n) => Math.abs(part - foots[i - 1].rgb[n])));
    assert.ok(by <= 9, `${by} on day ${i + 1}`);
    assert.ok(Math.abs(summer - foots[i - 1].summer) < 0.1, `the fog on day ${i + 1}`);
    if (by) turns++;
  }
  assert.ok(turns > 30 && turns < 60, `${turns} days with another color`);
  assert.deepEqual([foots[14].summer, foots[195].summer], [0, 1], "January and July");
  assert.deepEqual(turnOf(noon(196)), { from: "summer", to: "summer", part: 0 });
});

test("the highway comes out again on the headland and goes down to the bridge, step by step", () => {
  const seen = Array.from({ length: FAR_ROAD.to - FAR_ROAD.from }, (_, i) => FAR_ROAD.from + i)
    .map((x) => ({ x, y: SEA + Math.round(FAR_ROAD.up(x, BRIDGE.deck)) }))
    .filter(({ x, y }) => y < Math.round(LAND.far(x)));
  assert.ok(seen.length > 12, `${seen.length} cells of it`);
  for (const [i, { x, y }] of seen.entries()) {
    if (!i) continue;
    assert.equal(x, seen[i - 1].x + 1, `a gap before ${x}`);
    assert.ok([0, 1].includes(seen[i - 1].y - y), `a jump at ${x}`);
  }
  assert.ok(seen.at(-1).x >= BRIDGE.from - 1, "it gets there");
  assert.equal(seen.at(-1).y, SEA + BRIDGE.deck);
});

test("on the card and in a wide sidebar each of those trees shows, however many there are", () => {
  // Every cell of the hills and what's on them that's over the ground's edge.
  const over = (wide, shipped) => {
    const all = new Set();
    for (const { fill, runs = [] } of sceneOf({ wide, now: at(6, 12), dark: true, shipped }).front)
      for (const { x, y, wide } of runs)
        for (let i = x; i < x + wide; i++) if (y > groundAt(i) + 1) all.add(`${i} ${y} ${fill}`);
    return all;
  };
  // In a narrower place many of them stand behind one another.
  for (const wide of [194, 240])
    for (let n = 1, had = over(wide, 0); n <= 60; n++) {
      const has = over(wide, n);
      assert.ok(has.size > had.size, `${n} in ${wide}`);
      had = has;
    }
});

test("as the light changes the hills keep one finished scene per width, even across a whole sunset", () => {
  const kept = new Map(),
    timers = [],
    cx = { timer: { after: (_ms, fn) => timers.push(fn) } },
    ready = (how) => {
      scene(kept, how, cx, () => {});
      while (timers.length) timers.shift()(cx);
      return scene(kept, how, cx);
    };
  const start = new Date(2027, 0, 1, 17, 4).getTime();
  for (let minute = 0; minute <= 42; minute++) {
    const now = start + minute * 60_000,
      how = { wide: 240, now, dark: true, shipped: 7 },
      made = ready(how);
    assert.equal(made.sky.part, lightAt(now).part);
    assert.equal(scene(kept, how, cx), made);
    assert.equal(kept.size, 1, `past light still held at minute ${minute}`);
  }
  const how = { wide: 240, now: start + 43 * 60_000, dark: true, shipped: 7 },
    original = ready(how);
  ready({ ...how, wide: 180 });
  assert.equal(scene(kept, how, cx), original, "dragging back to the previous width is still instant");
  ready({ ...how, shipped: 8 });
  assert.equal(kept.size, 2, "another tree replaces the old scene at its width too");
});

test("an update can release the old hills and the sidebar waiting for their light", async () => {
  const before = () => {
    const strip = { lit: false, scenes: new Map() },
      timers = [],
      cx = { timer: { after: (_ms, fn) => timers.push(fn) } },
      how = { wide: 200, now: at(9, 15), dark: true, shipped: 7 };
    scene(strip.scenes, how, cx, () => (strip.lit = true));
    while (timers.length) timers.shift()(cx);
    const made = scene(strip.scenes, how, cx);
    assert.ok(strip.lit && made);
    return [new WeakRef(strip), new WeakRef(made)];
  };
  const refs = before();
  setFlagsFromString("--expose-gc");
  const gc = runInNewContext("gc");
  for (let i = 0; i < 5; i++) {
    await new Promise((done) => setImmediate(done));
    gc();
  }
  assert.deepEqual(
    refs.map((ref) => Boolean(ref.deref())),
    [false, false],
  );
});

test("the hills are made a little at a time, once for all who ask, and one that was lost is made again", (t) => {
  let now = at(6, 12);
  t.mock.method(Date, "now", () => (now += 1)); // Each look at the clock takes a ms, so a slice is five steps or so.
  const kept = new Map(),
    timers = [],
    cx = { timer: { after: (_ms, fn) => timers.push(fn) } },
    how = { wide: 240, now, dark: true, shipped: 3 },
    calls = [];
  assert.equal(
    scene(kept, how, cx, () => calls.push("a")),
    null,
  );
  assert.equal(
    scene(kept, how, cx, () => calls.push("b")),
    null,
  );
  assert.equal(timers.length, 1);
  while (timers.length) timers.shift()(cx);
  assert.deepEqual(calls, ["a", "b"], "all who asked hear of it");
  calls.length = 0;
  how.dark = false;
  scene(kept, how, cx, () => calls.push("lost"));
  timers.length = 0;
  now += 5000;
  assert.equal(
    scene(kept, how, cx, () => calls.push("c")),
    null,
  );
  let slices = 0;
  for (; timers.length; slices++) timers.shift()(cx);
  assert.ok(slices > 5, `${slices}`);
  assert.deepEqual(calls, ["c"]);
  const made = scene(kept, how, cx);
  assert.ok(made.front.length > 10 && made.back.length > 4);
  assert.equal(scene(kept, { ...how, now: how.now + 60_000 }, cx), made);
  assert.equal(
    scene(kept, { ...how, shipped: 4 }, cx, () => {}),
    null,
  );
  assert.equal(
    scene(kept, { ...how, round: 5 }, cx, () => {}),
    null,
  );
  assert.deepEqual(
    outline(0, 3, () => 2, 0),
    [
      [0, 0],
      [0, 2],
      [3, 2],
      [3, 0],
    ],
  );
});

const steps = (now) => STEPS.map(({ id }) => ({ id, at: id === now ? "now" : "todo" }));
const pet = (state, now, more) => ({
  app: { icon: "icons/claude.svg", tint: false },
  state,
  steps: now ? steps(now) : null,
  since: at(11, 11, 24),
  ...more,
});
const drawn = (its) => drawnAs(its, poseOf(its, at(11, 12, 24)));

test("the miniatures' sheets are those their rows make, and every drawing is whole blocks of the land's own size", () => {
  for (const { name, its } of petFiles())
    assert.equal(
      readFileSync(new URL(`./${name}`, import.meta.url), "utf8").replaceAll("\r\n", "\n"),
      its,
      `${name}: run node herdr-app/draw-sky.mjs`,
    );
  for (const thing of LOOKS)
    for (const size of ["near", "far"]) {
      const { stands, ...more } = posesOf(thing, size),
        [least, most] = size === "near" ? [7, 11] : [4, 9];
      assert.ok(stands.length >= least && stands.length <= most, `${thing} ${size}: ${stands.length}`);
      for (const [pose, rows] of Object.entries(more)) assert.ok(rows.length && rows.join("").match(/[^.]/), pose);
    }
});

test("each animal and each thing it does is a drawing of its own, at both sizes", () => {
  const all = (size, pose) => LOOKS.map((thing) => JSON.stringify([posesOf(thing, size)[pose], PETS[thing].ink]));
  for (const size of ["near", "far"]) {
    for (const pose of ["stands", "works", "faces"]) assert.equal(new Set(all(size, pose)).size, LOOKS.length);
    for (const thing of LOOKS) {
      const { works, stands, lies, naps, faces, steps } = posesOf(thing, size);
      assert.equal(new Set([works, stands, lies, naps, faces].map(String)).size, 5, `${thing} ${size}`);
      assert.notDeepEqual(steps, stands, thing);
    }
  }
});

test("one at work does what only its animal does, whatever its step, and how each stands is told by the animal alone", () => {
  for (const animal of LOOKS) {
    for (const { id } of STEPS)
      assert.equal(drawn(pet("working", id, { animal })), "works", "the words beside it say which step");
    assert.deepEqual(
      ["working", "waiting", "blocked", "wrong", "done", "idle"].map((state) => drawn(pet(state, "build", { animal }))),
      ["works", "naps", "faces", "stuck", "lies", "naps"],
      animal,
    );
    assert.equal(drawn({ ...pet("waiting", "build", { animal }), sleeps: false }), "sits", "it hasn't waited long");
  }
  const hq = pet("idle", null, { hq: true, animal: HQ_ANIMAL });
  assert.equal(drawn(hq), "stands", "HQ never sleeps, as on Home");
});

test("only one that needs you has the red mark, one asleep its zs, and nobody two marks", () => {
  const marks = (state, says) => {
    const its = pet(state, "build", { animal: "wolf", sleeps: false }),
      el = figure(theme(), its, drawn(its), "near", { says });
    return findAll(el, () => true).filter((n) => (n.calls ?? []).some(([name]) => name === "bg")).length;
  };
  assert.deepEqual(
    ["working", "waiting", "wrong", "done"].map((state) => marks(state, false)),
    [0, 0, 0, 0],
  );
  assert.deepEqual([marks("blocked", false), marks("blocked", true)], [1, 0], "its bubble says so just now");
  assert.ok(marks("idle", false) > 1);
});

test("on any day each of them has the day's hat on, at both sizes, and none has one under water", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  for (const { on, wears = [], is, name } of HOLIDAYS) {
    const day = Array.from({ length: 366 }, (_, i) => new Date(2027, 0, 1 + i, 12)).find(on);
    t.mock.timers.setTime(day.getTime());
    for (const one of [...LOOKS, HQ_ANIMAL])
      for (const size of one === HQ_ANIMAL ? ["near"] : ["near", "far"]) {
        const files = (as) =>
          findAll({ children: [figure(theme(), { state: "working", animal: one }, as, size)] }, (n) => n.arg).map(
            ({ arg }) => arg.replace(/.*hills-|\.svg/g, ""),
          );
        assert.equal(
          files("stands").length,
          is ? 1 : 1 + wears.filter(({ isFace }) => !isFace).length,
          `${one} ${name}`,
        );
        assert.ok(files("stands").includes(one));
      }
    if (wears.some(({ behind, isHeld }) => !behind && !isHeld))
      assert.equal(
        findAll(figure(theme(), { state: "working", animal: "dolphin" }, "works-b", "near"), (n) => n.arg).length,
        1,
      );
  }
});

test("at rest each is as in a still picture, wherever the clock stopped, and it moves by whole cells and never far", () => {
  for (const animal of LOOKS) {
    const its = pet("working", "build", { animal }),
      seen = new Set();
    assert.equal(beatOf(its, "works", null, 3).as, "works");
    for (let now = 0; now < 8000; now += 140) {
      const { as, on, up } = beatOf(its, "works", now, 3);
      assert.ok([on, up].every(Number.isInteger) && on >= 0 && on <= 5 && up >= 0 && up <= 1, `${animal} ${on} ${up}`);
      for (const size of ["near", "far"])
        assert.ok(as.replace("-left", "") in posesOf(animal, size), `${animal} ${as}`);
      seen.add(as);
    }
    assert.ok(seen.size > 1, animal);
    assert.equal(beatOf({ ...its, state: "done" }, "lies", 900), null, "one at rest lies still");
    assert.ok(MOVES[animal].ms % 140 === 0);
  }
  const looks = pet("waiting", "build", { animal: "wolf" });
  assert.deepEqual(
    [0, 980, 1960].map((now) => beatOf(looks, "sits", now).as),
    ["sits", "sits-left", "sits"],
  );
});

test("HQ looks where it's told to and now and then round at the others", () => {
  const hq = pet("working", null, { hq: true, animal: HQ_ANIMAL });
  assert.equal(beatOf(hq, "up", null).as, "up");
  const beats = Array.from({ length: 64 }, (_, i) => beatOf(hq, "up", 140 * i)),
    seen = beats.map(({ as }) => lookOf(as));
  assert.deepEqual(new Set(seen), new Set(["up", "stands", "left"]));
  assert.ok(
    beats.every(({ on, up }) => on === 0 && (up === 0 || up === 1)),
    "it drifts a little and goes nowhere",
  );
  assert.equal(new Set(beats.map(({ as }) => as)).size, 8, "with a wave along its body all the while");
  assert.ok(seen.filter((as) => as === "up").length > seen.length / 2, "but mostly there");
  for (const { as } of beats) assert.ok(as in posesOf(HQ_ANIMAL, "near"), as);
});

// Tommy, 12/28: on a full computer the hills had Herdr's error in place of the cars, from a draw that was cut off while their paths were made.
test("a draw of what the pointer adds that's late already gives what was last drawn, for the same hills alone", (t) => {
  let now = 0,
    each = 0; // How long goes by between two looks at the clock. None at first, or a slow computer is late by itself.
  t.mock.method(Date, "now", () => (now += each));
  const its = sceneOf({ wide: 240, now: at(11, 22), dark: true }),
    kept = keptMore(),
    how = (lived) => ({ lived, pace: 1, kept }),
    first = moreOf(its, how(0));
  assert.ok(first.length > 1);
  assert.notEqual(moreOf(its, how(5000)), first, "in time they go on");
  const last = kept.drawn;
  each = 9;
  assert.equal(moreOf(its, how(9000)), last);
  assert.notEqual(moreOf({ ...its }, how(9000)), last, "other hills are drawn whole");
});
