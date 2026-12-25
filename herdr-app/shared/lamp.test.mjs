import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, host, nested, style } from "../test/fake-host.mjs";
import { along, colorAt, deep, pictures, strength } from "../draw-light.mjs";
import { BRIGHTEST, DAY, RED, STEPS, dayAt } from "./day-light.js";

const { theme } = await import("herdr"),
  { dress, lookOf } = await import("./look.js"),
  { HEAD, Light, PageEdge, headlineColor, lamp, lightIn, reach, sayLight, turnDay, underLamp } =
    await import("./lamp.js"),
  { news: toldAll } = await import("./tell.js");

const at = (month, day, hour, minute = 0) => new Date(2026, month - 1, day, hour, minute).getTime(),
  NOON = at(12, 24, 12);
const PLACE = { on: true, needs: false, wide: 1000 };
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
  const swell = (more) => style(findAll(draw(more), (one) => one.elementId === "w-swell")[0], "opacity");
  assert.deepEqual([swell({ needs: true }), swell({ swell: 1 })], [0, 0], "and only red ever comes up");
  assert.ok(swell({ needs: true, swell: 1 }) > swell({ needs: true, swell: 0.5 }));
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
// The color of what's `x` and `y` px into something `wide`, with a light over it.
function shineAt(light, name, x, y, wide, ground, by = 1) {
  const far = Math.min(1500, wide),
    much = strength(light, name) * by * along(x / far) * deep(y / reach(wide)),
    color = channels(colorAt(light[name], x / far));
  return color.map((one, i) => one * much + ground[i] * (1 - much));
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
    // Every spot along it, on pages from half a window to a whole one, and in the sidebar at each of its widths.
    const least = (light, words, wides, y, ground, by) =>
      Math.min(
        ...wides.flatMap((wide) =>
          Array.from({ length: 40 }, (_, i) =>
            contrast(channels(words), shineAt(light, name, (i / 40) * wide, y, wide, channels(ground), by)),
          ),
        ),
      );
    assert.ok(
      least(RED, underLamp(t), [240, 480], 22, t.chrome, 1.8) >= 4.5,
      `the Inbox's heading at the top of a swell in ${name}`,
    );
    const PAGES = [600, 1000, 1500, 1900],
      SIDES = [240, 320, 480];
    for (const [light, color] of cases)
      for (const [says, words, wides, y, ground, needs] of [
        ["the headline", color, PAGES, 72, t.background, 5],
        ["the line beside or under it", t.muted, PAGES, 90, t.background, 4.5],
        ["the row over a page", underLamp(t), PAGES, 10, t.background, 4.5],
        ["the Inbox's heading", underLamp(t), SIDES, 16, t.chrome, 4.5],
        [
          "Decided and Reads right under it, folded",
          lookOf(dress({ ...theme(), ...t })).faint,
          SIDES,
          56,
          t.chrome,
          4.5,
        ],
        ["the gray words of its first row", t.muted, SIDES, 66, t.chrome, 4.5],
      ]) {
        const ratio = least(light, words, wides, y, ground);
        assert.ok(ratio >= needs, `${says} on ${light.id} in ${name}: ${ratio.toFixed(2)}`);
      }
  }
});

test("a light of the day changes the page clearly less than the red does, and each as much as the others", () => {
  for (const name of ["dark", "light"]) {
    const page = channels(ours(name).background),
      much = (light) =>
        Math.max(...channels(light[name][0]).map((one, i) => Math.abs(one - page[i]))) * strength(light, name),
      red = much(RED);
    for (const light of DAY) assert.ok(much(light) < red * 0.8 && much(light) > red * 0.7, `${light.id} in ${name}`);
  }
});

test("the line it hangs from is lit along a page's edge only where the two touch", () => {
  sayLight("p1", { on: true, needs: true, width: 1000 });
  const lines = (down) =>
    findAll(new Light({}).render.call({ own: { pane: () => "p1", down } }), (one) => style(one, "h") === 1).length;
  host.state.layoutOptions = { pane_gaps: true };
  assert.ok(lines(HEAD) > 0);
  assert.equal(lines(0), 0, "the page's own part has no edge");
  host.state.layoutOptions = { pane_gaps: false };
  assert.equal(lines(HEAD), 0, "a bare pixel lies between them");
});

test("it's brightest over the first words, reaches across most of what it hangs over, and is gone before the far end", () => {
  const all = Array.from({ length: 101 }, (_, i) => along(i / 100));
  const top = all.flatMap((one, i) => (one === 1 ? [i / 100] : []));
  assert.deepEqual([top[0], top.at(-1)], BRIGHTEST, "with no one spot that's the brightest");
  assert.ok(along(0.7) > 0.2, "still there past the middle");
  assert.deepEqual([along(0), along(0.94), along(1), deep(1)], [0, 0, 0, 0]);
  assert.ok(reach(480) < 110 && reach(4000) === reach(1500), "no deeper than the first rows");
});

test("the edge it hangs from is lit with it, and never as far as a pane's round corner", () => {
  const t = dress(theme());
  for (const wide of [240, 480, 1400]) {
    const line = findAll(lamp(t, "w", { ...PLACE, wide }, NOON), (el) => style(el, "h") === 1 && style(el, "w") > 0),
      ends = line.map((el) => [style(el, "left"), style(el, "left") + style(el, "w")]);
    assert.ok(line.length > 0);
    assert.equal(Math.min(...ends.map(([from]) => from)), 16, "starts where the sidebar's own lines do");
    assert.ok(Math.max(...ends.map(([, to]) => to)) <= wide - 32);
    const sorted = ends.slice(0, line.length / 4).sort(([a], [b]) => a - b); // Each of the four pictures has one.
    sorted.slice(1).forEach(([from], i) => assert.equal(from, sorted[i][1], "no gap and no overlap"));
  }
  // The page under its row has only the light, since the edge is over the row.
  assert.equal(findAll(lamp(t, "w", { ...PLACE, up: HEAD }, NOON), (el) => style(el, "h") === 1).length, 0);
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
const LIGHT = { on: true, needs: true, width: 1000 };
let news = 0; // What's told outlives a test, so each says something new.
const says = (more = {}) => ({ ...LIGHT, width: 1000 + ++news, ...more });
const settle = () => new Promise((done) => setImmediate(done));

test("a page and the row over it draw one light, at one place, and hear of a change at once", async (t) => {
  const { page, head } = views(t),
    red = says();
  await settle();
  const before = toldAll();
  sayLight("p1", red);
  await settle();
  for (const { cx } of [page, head]) assert.ok(cx.drawn > 0);
  assert.equal(toldAll(), before, "and no page is drawn for it");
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
  assert.equal(lightIn("p1").width, one.width);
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
