import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, host, nested, style } from "../test/fake-host.mjs";
import { pictures, starAt, toneAt } from "../draw-light.mjs";
import { decodePng } from "../settle.mjs";
import { BLOCK as TOWNS } from "../mods/tc-side/town.js";
import { BLOCK, DAY, HIGH, LONG, RED, STEPS, dayAt } from "./day-light.js";

const { theme } = await import("herdr"),
  { dress } = await import("./look.js"),
  { HEAD, Light, PageEdge, REACH, headlineColor, lamp, lightIn, sayLight, turnDay, underLamp } =
    await import("./lamp.js");

const at = (month, day, hour, minute = 0) => new Date(2026, month - 1, day, hour, minute).getTime(),
  NOON = at(12, 24, 12);
const PLACE = { on: true, needs: false, wide: 900 };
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
      const apart = Math.abs(hue(its.hue[name]) - hue(RED.hue[name]));
      assert.ok(Math.min(apart, 360 - apart) >= 20, `${id} in ${name}: ${apart}`);
    }
});

test("it's embers while something needs you, else the light of the day, and it changes at once", () => {
  const t = dress(theme()),
    draw = (more, now = NOON) => lamp(t, "w", { ...PLACE, ...more }, now);
  assert.deepEqual(lit(draw({})), { midday: 1 });
  assert.deepEqual(lit(draw({ needs: true })), { needs: 1 });
  const between = lit(draw({}, at(12, 24, 14, 30)));
  assert.deepEqual(Object.keys(between), ["midday", "golden"]);
  assert.equal(between.midday, 1, "or the page would show through both as one turns into the other");
  assert.ok(between.golden > 0 && between.golden < 1);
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
// Every color of a sky in the rows from `top` to `bottom`, in px from its edge, anywhere along it, over the `ground` that shows through.
function behind(light, name, top, bottom, ground) {
  const all = new Set();
  for (let y = Math.floor(top / BLOCK); y < Math.min(HIGH, Math.ceil(bottom / BLOCK)); y++)
    for (let x = 0; x < LONG; x++) all.add(toneAt(x, y));
  return [...all].map((tone) => channels(tone < 0 ? ground : light[name][tone]));
}
test("the headline catches some of the light over it, and every word and mark that stands in a sky reads well", () => {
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
      colors = hours.map((hour) => headlineColor(t, false, at(12, 24, 0, hour * 60)));
    assert.equal(new Set([t.foreground, headlineColor(t, true, NOON), ...colors]).size, DAY.length + 2);
    const green = { dark: "#879a39", light: "#66800b" }[name]; // As the theme's own terminal colors have it.
    for (const [i, light] of DAY.entries()) {
      const least = (words, top, bottom, ground = t.background) =>
        Math.min(...behind(light, name, top, bottom, ground).map((one) => contrast(channels(words), one)));
      assert.ok(contrast(channels(colors[i]), channels(t.background)) >= 4.5, `the headline at ${light.id} in ${name}`);
      // Where each stands, in px under the edge the light hangs from. An icon needs less than words do.
      for (const [what, needs, ratio] of [
        ["a word in the row over a page", 4.5, least(underLamp(t), 8, 24)],
        ["an arrow there, or the × of a doc's tab", 3, least(t.muted, 8, 24)],
        ["a word in the Inbox's heading", 4.5, least(underLamp(t), 12, 30, t.chrome)],
        ["the check there", 3, least(green, 13, 29, t.chrome)],
      ])
        assert.ok(ratio >= needs, `${what} on ${light.id} in ${name}: ${ratio.toFixed(1)}`);
    }
  }
});

test("behind the words the sky is one calm color, with no star and no edge through the letters", () => {
  let many = 0;
  for (let x = 0; x < LONG; x++)
    for (let y = 0; y < HIGH; y++) {
      const [top, bottom] = [y * BLOCK, (y + 1) * BLOCK];
      if (bottom > 12 && top < 30) assert.equal(toneAt(x, y), 1, `block ${x} of row ${y}`);
      if (starAt(x, y) < 0) continue;
      many++;
      assert.ok(toneAt(x, y) >= 0 && (bottom <= 8 || top >= 30), `a star is in row ${y}`);
    }
  assert.ok(many >= 10 && many <= 80, `${many} stars`);
});

test("the sky ends at the line under the Inbox's heading, in pieces and none of them a single block", () => {
  assert.ok(REACH <= 48, "or the next heading's small gray count stands in it");
  const row = (y) => Array.from({ length: LONG }, (_, x) => toneAt(x, y)),
    share = (y) => row(y).filter((tone) => tone >= 0).length / LONG;
  assert.equal(share(14), 1);
  assert.ok(share(19) < 0.95 && share(21) < share(19) && share(HIGH - 1) < 0.3, `${share(19)}, ${share(HIGH - 1)}`);
  for (let y = 0; y < HIGH; y++) {
    const tones = row(y);
    for (let x = 1; x < LONG - 1; x++)
      assert.ok(tones[x] === tones[x - 1] || tones[x] === tones[x + 1], `a single block at ${x}, row ${y}`);
  }
});

test("its blocks are the town's, whole pixels at any width, and laid side by side they go on without a seam", () => {
  assert.equal(BLOCK, TOWNS);
  const t = dress(theme());
  for (const wide of [268, 399, 960, 1413, 3400]) {
    const tiles = findAll(lamp(t, "w", { ...PLACE, wide }, NOON), (one) => /-midday-\d+$/.test(one.elementId ?? ""));
    tiles.forEach((one, i) => {
      assert.equal(style(one, "left"), i * LONG * BLOCK);
      assert.deepEqual([style(one, "w"), style(one, "h")], [LONG * BLOCK, REACH]);
    });
  }
  const same = Array.from({ length: HIGH }, (_, y) => toneAt(LONG - 1, y) === toneAt(LONG, y)).filter(Boolean).length,
    inside = Array.from({ length: HIGH }, (_, y) => toneAt(99, y) === toneAt(100, y)).filter(Boolean).length;
  assert.ok(same >= inside - 8, `${same} rows go on over the seam, where ${inside} do inside`);
});

test("a light that starts further into its picture still covers all of what it hangs over", () => {
  const { x, w } = { x: 700, w: 480 },
    tiles = findAll(lamp(dress(theme()), "w", { ...PLACE, wide: w, from: x }, NOON), (one) =>
      /-midday-\d+$/.test(one.elementId ?? ""),
    );
  assert.equal(style(tiles[0], "left"), -x);
  assert.ok(style(tiles.at(-1), "left") + LONG * BLOCK >= w);
});

test("the embers over a page lie along the whole of it, with no gap where the sidebar's bed ends", () => {
  for (const { name, picture } of pictures().filter((one) => one.name.includes("needs")))
    for (let x = 0; x < picture.width; x++)
      assert.equal(picture.data[x * 4 + 3], 255, `${name} has none ${x / 4} blocks in`);
});

test("a sky or embers reach the page's right side, also while it's dragged wider than it last said", () => {
  const t = dress(theme()),
    held = findAll(lamp(t, "w", { ...PLACE, wide: 1900 }, NOON), (one) => one.elementId === "w-midday")[0];
  assert.deepEqual([style(held, "w"), style(held, "left"), style(held, "right")], [undefined, 0, 0]);
  const tiles = findAll(held, (one) => /-midday-\d+$/.test(one.elementId ?? ""));
  assert.ok(tiles.length * LONG * BLOCK >= 1900 + 480, "it's still short of the pane it was dragged into");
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
  const run = "run node herdr-app/draw-light.mjs";
  for (const { name, picture } of pictures())
    assert.ok(decodePng(readFileSync(new URL(name, folder))).data.equals(picture.data), `${name}: ${run}`);
  assert.deepEqual(
    readdirSync(folder)
      .filter((name) => name.startsWith("light-"))
      .sort(),
    pictures()
      .map(({ name }) => name)
      .sort(),
  );
});
