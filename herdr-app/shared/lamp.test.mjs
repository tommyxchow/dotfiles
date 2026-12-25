import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, host, nested, style } from "../test/fake-host.mjs";
import { LAMP, pictures } from "../draw-light.mjs";
import { DAY, RED, STEPS, dayAt } from "./day-light.js";

const { theme } = await import("herdr"),
  { dress } = await import("./look.js"),
  { HEAD, Light, PageEdge, headlineColor, lamp, lightIn, sayLight, turnDay, underLamp } = await import("./lamp.js");

const at = (month, day, hour, minute = 0) => new Date(2026, month - 1, day, hour, minute).getTime(),
  NOON = at(12, 24, 12);
const PLACE = { on: true, needs: false, x: 200, wide: 900, room: 1000, ground: "#100f0f" };
// Which pictures show, and how much of each.
const pics = (el) => findAll(el, (one) => /-(needs|dawn|morning|midday|golden|dusk|night)$/.test(one.elementId ?? "")),
  lit = (el) =>
    Object.fromEntries(
      pics(el)
        .map((one) => [one.elementId.split("-").at(-1), style(one, "opacity")])
        .filter(([, much]) => much > 0),
    ),
  isOn = (el) => findAll(el, (one) => one.elementId?.endsWith("-lamp")).some((one) => style(one, "opacity") === 1);

test("each time of day has its light, by when the sun is up on that date", () => {
  const all = (month, day) => Array.from({ length: 48 }, (_, i) => dayAt(at(month, day, 0, i * 30))),
    held = (month, day) => [...new Set(all(month, day).flatMap(({ a, part }) => (part ? [] : [a])))];
  for (const [month, day] of [
    [12, 24],
    [6, 21],
    [3, 20],
  ])
    assert.deepEqual(held(month, day).sort(), DAY.map(({ id }) => id).sort(), `${month}/${day} has all six`);
  const names = [7.3, 9.5, 12.5, 16, 17.3, 23, 3].map((hour) => dayAt(at(12, 24, 0, hour * 60)).a);
  assert.deepEqual(names, ["dawn", "morning", "midday", "golden", "dusk", "night", "night"]);
  assert.equal(dayAt(at(6, 21, 17, 18)).a, "midday", "in June it's still far from sunset then");
});

test("the day's light goes from one to the next in small steps, a few an hour, and never jumps", () => {
  let last = dayAt(at(12, 24, 0)),
    most = 0;
  const turns = [];
  for (let minute = 1; minute <= 24 * 60; minute++) {
    const one = dayAt(at(12, 24, 0, minute));
    if (JSON.stringify(one) !== JSON.stringify(last)) {
      const step = one.a === last.a ? one.part - last.part : one.a === last.b && !one.part ? 1 - last.part : 1;
      most = Math.max(most, step);
      turns.push(minute);
    }
    last = one;
  }
  assert.ok(most <= 1 / STEPS + 1e-9, `${most} in one go`);
  const busiest = Math.max(...turns.map((from) => turns.filter((one) => one >= from && one < from + 60).length));
  assert.ok(busiest <= 20, `${busiest} changes in one hour`);
  assert.equal(last.a, dayAt(at(12, 24, 0)).a);
});

test("no time of day is near the red, in either theme", () => {
  const hue = (color) => {
    const [r, g, b] = channels(color),
      most = Math.max(r, g, b),
      span = most - Math.min(r, g, b);
    const turn = most === r ? (g - b) / span : most === g ? 2 + (b - r) / span : 4 + (r - g) / span;
    return (turn * 60 + 360) % 360;
  };
  for (const name of ["dark", "light"])
    for (const { id, ...its } of DAY) {
      const apart = Math.abs(hue(its[name][0]) - hue(RED[name][0]));
      assert.ok(Math.min(apart, 360 - apart) >= 20, `${id} in ${name}: ${apart}`);
    }
});

test("the lamp is red while something needs you, else the light of the day, and it changes at once", () => {
  const t = dress(theme()),
    draw = (more, now = NOON) => lamp(t, "w", { ...PLACE, ...more }, now);
  assert.deepEqual(lit(draw({})), { midday: 1 });
  assert.deepEqual(lit(draw({ needs: true })), { needs: 1 });
  const between = lit(draw({}, at(12, 24, 14, 30)));
  assert.deepEqual(Object.keys(between), ["midday", "golden"]);
  assert.ok(Math.abs(between.midday + between.golden - 1) < 1e-9);
  assert.deepEqual([isOn(draw({})), isOn(draw({ on: false }))], [true, false]);
  for (const one of pics(draw({})))
    assert.equal(style(one, "transition"), undefined, "a second of fading dropped frames");
});

// Dark and light as they are, since the fakes' colors are only names.
const ours = (name) => {
  const { background, colors } = JSON.parse(
    readFileSync(new URL(`../themes/tidy-${name}.json`, import.meta.url), "utf8"),
  );
  return { ...dress(theme()), ...colors, background };
};
const channels = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
// The color of the page `x` and `y` px from the lamp, with a light over it that's `wide`.
function shineAt(id, name, x, y, wide, ground) {
  const { svg } = pictures().find((one) => one.name === `light-${id}-${name}.svg`),
    px = 600 / wide;
  return svg
    .split("<radialGradient")
    .slice(1)
    .reduce((ground, pool) => {
      const [cx, rx, ry] = /translate\((\d+) 0\) scale\((\d+) (\d+)\)/.exec(pool).slice(1).map(Number),
        stops = [...pool.matchAll(/stop-color="(#\w+)" stop-opacity="([\d.]+)"/g)],
        off = Math.min(1, Math.hypot((LAMP + x * px - cx) / rx, (y * px) / ry)) * (stops.length - 1),
        [from, to] = [Math.floor(off), Math.ceil(off)].map((i) => Number(stops[i][2])),
        much = from + (to - from) * (off % 1);
      return channels(stops[0][1]).map((one, i) => one * much + ground[i] * (1 - much));
    }, ground);
}
test("the headline catches some of the light over it, and every word that can stand in it reads well", () => {
  const luminance = (rgb) =>
      rgb
        .map((one) => (one / 255 <= 0.04045 ? one / 255 / 12.92 : ((one / 255 + 0.055) / 1.055) ** 2.4))
        .reduce((sum, one, i) => sum + one * [0.2126, 0.7152, 0.0722][i], 0),
    contrast = (a, b) => {
      const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
      return (high + 0.05) / (low + 0.05);
    };
  for (const name of ["dark", "light"]) {
    const t = ours(name),
      hours = [7.3, 9.5, 12.5, 16, 17.3, 23],
      cases = [
        [RED, headlineColor(t, true, NOON)],
        ...hours.map((hour, i) => [DAY[i], headlineColor(t, false, at(12, 24, 0, hour * 60))]),
      ];
    assert.equal(new Set([t.foreground, ...cases.map(([, color]) => color)]).size, cases.length + 1);
    for (const [light, color] of cases) {
      // What the picture comes to over the page behind the headline, on a page 1000px wide, where it's stretched to 1100.
      const least = (words, xs, y) =>
        Math.min(
          ...xs.map((x) => contrast(channels(words), shineAt(light.id, name, x, y, 1100, channels(t.background)))),
        );
      const ratio = least(color, [-130, -65, 0, 65, 130, 230], 72),
        small = Math.min(least(t.muted, [160, 230, 300, 400, 500], 76), least(t.muted, [-130, 0, 130, 230], 104));
      assert.ok(ratio >= 5, `the headline on ${light.id} in ${name}: ${ratio.toFixed(1)}`);
      assert.ok(small >= 4.5, `the line beside or under it: ${small.toFixed(1)}`);
      // The project's name and the open docs in the row over a page, and the Inbox's own heading at every width of the sidebar.
      const steps = (from, to) => Array.from({ length: Math.ceil((to - from) / 20) }, (_, i) => from + i * 20),
        side = channels(t.chrome),
        row = least(underLamp(t), steps(-240, 700), 16),
        inbox = Math.min(
          ...[240, 268, 320, 480].flatMap((wide) =>
            steps(-60, wide - 160).map((x) =>
              contrast(channels(underLamp(t)), shineAt(light.id, name, x, 22, wide * 1.4, side)),
            ),
          ),
        );
      assert.ok(row >= 4.5, `the row on ${light.id} in ${name}: ${row.toFixed(1)}`);
      assert.ok(inbox >= 4.5, `the Inbox's heading on ${light.id} in ${name}: ${inbox.toFixed(1)}`);
    }
  }
});

// A page and the row over it, each with its own part of the light, on a clock of the test's own.
function views(t, pane = "p1") {
  host.reset({ window: { visible: true }, panes: ["p1", "p2"].map((pane) => ({ pane })) });
  const clock = { now: NOON },
    ticks = [];
  t.mock.method(Date, "now", () => clock.now);
  const [page, head] = [0, HEAD].map((down) => {
    const heard = [],
      cx = {
        drawn: 0,
        notify: () => cx.drawn++,
        spawn: (run) => heard.push(run),
        timer: { after() {}, every: (_ms, then) => ticks.push(then) },
      };
    const { view } = nested(Light, { own: { pane: () => pane, down } }, cx);
    for (const run of heard) run(cx);
    return { draw: () => view.render(cx), cx };
  });
  return { clock, page, head, minute: () => ticks.forEach((tick) => tick()) };
}
const LIGHT = { on: true, needs: true, x: 200, width: 1000, inside: false };
let news = 0; // What's told outlives a test, so each says something new.
const says = (more = {}) => ({ ...LIGHT, x: 200 + ++news, ...more });
const settle = () => new Promise((done) => setImmediate(done));

test("a page and the row over it draw one light, at one place, and hear of a change at once", async (t) => {
  const { page, head } = views(t),
    red = says();
  await settle();
  sayLight("p1", red);
  await settle();
  for (const { cx } of [page, head]) assert.ok(cx.drawn > 0);
  const [low, high] = [page, head].map(({ draw }) => style(pics(draw())[0], "top"));
  assert.equal(high - low, HEAD);
  sayLight("p1", { ...red, needs: false });
  for (const { draw } of [page, head]) assert.deepEqual(lit(draw()), { midday: 1 });
});

test("a page with no light puts out the one that was there, where it was, and each pane has its own", (t) => {
  const { page } = views(t),
    one = says();
  sayLight("p1", null);
  sayLight("p1", one);
  sayLight("p2", says({ needs: false }));
  sayLight("p1", null);
  assert.equal(isOn(page.draw()), false);
  assert.equal(lightIn("p1").x, one.x);
  assert.equal(lightIn("p2").on, true);
});

test("the day's light turns on a page and the row over it at one moment, a few times an hour, and never out of sight", async (t) => {
  const { page, head, clock, minute } = views(t);
  sayLight("p1", says({ needs: false }));
  turnDay();
  await settle();
  const sees = async (look = minute) => {
    page.cx.drawn = head.cx.drawn = 0;
    look();
    await settle();
    return [page.cx.drawn, head.cx.drawn].map((many) => many > 0);
  };
  clock.now += 60_000;
  assert.deepEqual(await sees(), [false, false], "midday holds");
  clock.now = at(12, 24, 14, 30);
  host.state.window = { visible: false };
  assert.deepEqual(await sees(), [false, false]);
  host.state.window = { visible: true };
  assert.deepEqual(await sees(turnDay), [true, true], "whoever looks first tells both");
  assert.deepEqual(await sees(), [false, false]);
  sayLight("p1", null);
  await settle();
  clock.now = at(12, 24, 16);
  assert.deepEqual(await sees(), [false, false], "a page with none has nothing to turn");
});

test("a page has its faded edge only while it's scrolled", () => {
  const own = { down: () => false, width: 900 },
    { view } = nested(PageEdge, { own }, {});
  const shown = () => style(findAll(view.render(), (one) => one.elementId === "page-edge")[0], "opacity");
  assert.equal(shown(), 0);
  own.down = () => true;
  assert.equal(shown(), 1);
});

test("the pictures are the ones the colors draw, since a full-color picture can't take a color as it's drawn", () => {
  const folder = new URL("../mods/tc-docs/", import.meta.url);
  for (const { name, svg } of pictures())
    assert.equal(readFileSync(new URL(name, folder), "utf8"), svg, `${name}: run node herdr-app/draw-light.mjs`);
  assert.deepEqual(
    readdirSync(folder)
      .filter((name) => name.startsWith("light-"))
      .sort(),
    pictures()
      .map(({ name }) => name)
      .sort(),
  );
});
