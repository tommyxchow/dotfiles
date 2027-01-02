// The weather over the hills and on Home: made up, the same all day, and no more for Herdr to draw than a dry day.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { weatherAt } = await import("./weather.js"),
  { sceneOf } = await loadMod("tc-side/hills-scene.js");
const on = (month, day, hour = 12, year = 2027) => new Date(year, month, day, hour).getTime(),
  days = (month) =>
    Array.from({ length: 10 }, (_, y) =>
      Array.from({ length: 28 }, (_, d) => weatherAt(on(month, d + 1, 12, 2027 + y))),
    ).flat();
const share = (month, is) => days(month).filter((one) => one === is).length / 280;

test("it rains now and then in winter and never in summer", () => {
  assert.ok(share(0, "rain") > 0.12 && share(0, "rain") < 0.4, `${share(0, "rain")}`);
  assert.equal(share(6, "rain"), 0);
  for (const month of [0, 3, 6, 9]) assert.ok(share(month, "clear") > 0.35, `month ${month}: ${share(month, "clear")}`);
});

test("it's the same from first light to the end of the night, and clear on a night of fireworks", () => {
  for (let d = 1; d < 28; d++)
    assert.equal(new Set([6, 12, 20, 27].map((hour) => weatherAt(on(1, d, hour)))).size, 1, `February ${d}`);
  for (let year = 2027; year < 2040; year++) assert.equal(weatherAt(on(6, 4, 22, year)), "clear");
});

test("a wet day has no more that turns, and hardly more to paint, than a dry one", () => {
  const first = (is, from) => {
    for (let d = from; ; d++) if (weatherAt(on(0, d)) === is) return d;
  };
  for (const hour of [7, 12, 17, 23])
    for (const wide of [120, 160, 240]) {
      const [dry, wet] = ["clear", "rain"].map((is) => sceneOf({ wide, now: on(0, first(is, 10), hour), dark: true }));
      assert.ok(wet.slots.some(({ wheel }) => wheel === "rain"));
      assert.ok(
        wet.slots.length <= dry.slots.length + 5,
        `${hour}h, ${wide}: ${wet.slots.length} for ${dry.slots.length}`,
      );
      assert.ok(wet.back.length <= dry.back.length + 4, `${hour}h, ${wide}: ${wet.back.length} for ${dry.back.length}`);
    }
});
