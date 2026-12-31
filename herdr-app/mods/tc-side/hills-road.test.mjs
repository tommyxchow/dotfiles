// Tests for what drives and sails by itself in the hills (hills-road.js). Run: node --test herdr-app/mods/tc-side/hills-road.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadMod } from "../../test/fake-host.mjs";

const { RIM, TRAFFIC, carWheels, onWheel, trafficAt } = await import("./hills-road.js");
const { WHEELS } = await import("./hills-sky.js");
const { clearOf, placed } = await loadMod("tc-side/hills-alive.js"),
  { sceneOf } = await loadMod("tc-side/hills-scene.js");
const { DEEP_IN, FAR_OUT } = await import("../../draw-sky.mjs");
const at = (hour, month = 11) => new Date(2026, month, 22, hour).getTime(),
  WIDTHS = [160, 200, 240, 320],
  HOURS = [2, 8, 12, 17, 20];
// The middle of the wheel behind a slot, from the left and up, in px.
const middleOf = ({ left, bottom, wide, tall, off }) => ({
  x: left + wide / 2 + off.x,
  y: bottom + tall / 2 - off.up,
});
const drivesIn = (wide, hour) =>
  placed(sceneOf({ wide, now: at(hour), dark: true }), wide * 2).filter(({ off }) => off);

test("every piece of a lane shows the same wheel, so a car goes on from one to the next, and its rim is under all of them", () => {
  for (const wide of WIDTHS)
    for (const hour of HOURS) {
      const all = drivesIn(wide, hour);
      assert.ok(all.length > 5, `${wide} at ${hour}`);
      for (const [key, some] of Map.groupBy(all, ({ wheel, ms }) => `${wheel} ${ms}`)) {
        // The ferry's rows each have one, right over another.
        const isFerry = /-(hull|deck|roof) /.test(key),
          middles = new Set(
            some.map(middleOf).map(({ x, y }) => (isFerry ? x : `${x.toFixed(3)} ${y.toFixed(3)}`).toString()),
          );
        assert.equal(middles.size, 1, `${key}: ${[...middles]}`);
      }
      for (const one of all) {
        const { x, y } = middleOf(one);
        for (const px of [one.left, one.left + one.wide])
          for (const up of [one.bottom, one.bottom + one.tall]) {
            const out = Math.hypot(px - x, up - y) - RIM;
            assert.ok(out > -DEEP_IN && out < FAR_OUT, `${one.wheel}, ${wide} at ${hour}: ${out} from the rim`);
          }
      }
    }
});

test("the lanes go opposite ways, one at the top of its wheel and one at the foot", () => {
  const lanes = Map.groupBy(
    drivesIn(240, 12).filter(({ wheel }) => /-[ab]$/.test(wheel)),
    ({ off }) => Math.sign(off.up),
  );
  assert.deepEqual([...lanes.keys()].sort(), [-1, 1]);
});

test("on the road there's nearly always a car in sight, and more in the evening than by day or late at night", () => {
  assert.deepEqual(
    [2, 12, 19].map((hour) => trafficAt(at(hour))),
    TRAFFIC,
  );
  for (const wide of WIDTHS)
    for (const hour of HOURS) {
      const slots = drivesIn(wide, hour).filter(({ wheel }) => /-(a|b|head|tail)$/.test(wheel)),
        spots = new Map(slots.map(({ wheel }) => [wheel, onWheel(wheel).filter(({ part }) => part === 1)]));
      let seen = 0;
      const SECONDS = 120;
      for (let s = 0; s < SECONDS; s++) {
        // Which of them is under its slot now. At the foot of a wheel what goes with the clock goes to the left.
        const isThere = slots.some((one) => {
          const { x, y } = middleOf(one),
            side = Math.sign(one.off.up),
            degrees = (px) => (Math.atan2((px - x) * side, (one.bottom - y) * side) * 180) / Math.PI,
            ends = [degrees(one.left), degrees(one.left + one.wide)].sort((a, b) => a - b);
          return spots.get(one.wheel).some(({ at }) => {
            const now = ((((at + (360_000 * s) / one.ms + 180) % 360) + 360) % 360) - 180;
            return now >= ends[0] && now <= ends[1];
          });
        });
        seen += Number(isThere);
      }
      assert.ok(seen / SECONDS > (hour === 2 ? 0.45 : 0.75), `${wide} at ${hour}: ${seen} of ${SECONDS} seconds`);
    }
});

test("under whoever stands on the road only that piece of it is left out", () => {
  const all = drivesIn(240, 20),
    long = all.toSorted((a, b) => b.wide - a.wide)[0],
    box = { left: long.left + 6, bottom: long.bottom - 4, wide: 8, tall: 20 },
    left = clearOf(all, [box]).filter(
      ({ wheel, bottom, ms }) => wheel === long.wheel && bottom === long.bottom && ms === long.ms,
    );
  const [one, other] = left.filter((it) => it.left >= long.left && it.left < long.left + long.wide);
  assert.deepEqual([one.left, one.wide], [long.left, 6]);
  assert.deepEqual([other.left, other.wide], [long.left + 14, long.wide - 14]);
  assert.deepEqual([middleOf(one), middleOf(other)], [middleOf(long), middleOf(long)]);
});

test("every wheel they're on is drawn, and none of its cars runs into another", () => {
  for (const name of carWheels) {
    assert.equal(WHEELS[name].far, RIM);
    const bodies = onWheel(name)
      .filter(({ part }) => part === 1)
      .map(({ at, long }) => [at, at + long])
      .sort(([a], [b]) => a - b);
    assert.ok(
      bodies.every(([from], i) => !i || from > bodies[i - 1][1]),
      name,
    );
  }
});
