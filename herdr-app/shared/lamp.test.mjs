import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, style } from "../test/fake-host.mjs";

const { theme } = await import("herdr"),
  { dress } = await import("./look.js"),
  { headLamp, lamp, levelOf, pageEdge, pageLamp, turned } = await import("./lamp.js");

test("more waiting is a stronger light, up to five", () => {
  const levels = [1, 2, 3, 4, 5, 6, 40].map(levelOf);
  assert.ok(levels.slice(1, 5).every((level, i) => level > levels[i]));
  assert.deepEqual(levels.slice(4), [1, 1, 1]);
  assert.equal(levelOf(0), levelOf(1));
});

test("each light is there before it's lit, so one can go as the other comes", () => {
  const drawn = (hue) =>
    Object.fromEntries(
      findAll(lamp(dress(theme()), "l", { hue, x: 40, reach: 100 }), (one) =>
        /^l-(needs|clear)$/.test(one.elementId),
      ).map((one) => [one.elementId, style(one, "opacity")]),
    );
  assert.deepEqual(drawn(null), { "l-needs": 0, "l-clear": 0 });
  const red = drawn("needs"),
    green = drawn("clear");
  assert.ok(red["l-needs"] > 0 && red["l-clear"] === 0 && green["l-needs"] === 0 && green["l-clear"] > 0);
});

test("red and green never mix: what comes waits for what goes, either way around", () => {
  const policy = (hue, flares) =>
    Object.fromEntries(
      findAll(lamp(dress(theme()), "l", { hue, flares, x: 40, reach: 100 }), (one) =>
        /^l-(needs|clear)$/.test(one.elementId),
      ).map((one) => [one.elementId.slice(2), style(one, "transition")[1]]),
    );
  for (const [hue, other] of [
    ["needs", "clear"],
    ["clear", "needs"],
  ])
    for (const flares of [false, true]) {
      const its = policy(hue, flares);
      assert.ok(its[hue].delay > 0 && !its[other].delay && its[other].duration <= 400, `${hue} ${flares}`);
    }
});

test("a page and the row over it draw one lamp between them, from the row's top, and neither has a lit line where they meet", () => {
  const light = { id: "l", hue: "needs", waiting: 2 },
    t = dress(theme()),
    page = pageLamp(t, light, 900),
    head = headLamp(t, light, 900);
  const box = (el) => findAll(el, (one) => one.elementId === "l-lamp")[0],
    places = (el) =>
      findAll(box(el), (one) => style(one, "w") !== undefined).map((one) =>
        ["left", "top", "w", "h", "opacity"].map((name) => style(one, name)),
      );
  assert.deepEqual(places(page), places(head));
  assert.ok(places(page).length > 3 && places(page).every(([left, , w]) => Number.isFinite(left ?? 0) && w > 0));
  assert.equal(style(box(head), "top"), -0);
  assert.ok(style(box(page), "top") < 0, "it starts over the page");
  assert.ok(!places(page).some(([, , , h]) => h === 1), "a line there would cut the light in two");
});

test("a scrolled page melts into the row over it, and both parts of the light are as strong where they meet all the way there and back", (it) => {
  const t = dress(theme()),
    paints = it.mock.method(globalThis.window, "paint_path");
  const coverOf = (draw, name, off) => {
    const [cover] = findAll(draw(t, { id: "l", hue: "needs", off }, 900), (one) => one.elementId === name);
    const paint = paints.mock.calls.at(-1).arguments[1];
    return {
      opacity: style(cover, "opacity"),
      moves: style(cover, "transition"),
      foot: paint.stops?.at(-1).color ?? paint,
    };
  };
  for (const off of [true, false]) {
    const page = coverOf(pageLamp, "page-cover", off),
      head = coverOf(headLamp, "head-cover", off);
    assert.deepEqual(page, head, "the same color, strength and time");
    assert.deepEqual([page.opacity, page.foot], [off ? 1 : 0, t.background]);
  }
  const lit = (draw, off) =>
    findAll(draw(t, { id: "l", hue: "needs", off }, 900), (one) => one.elementId === "l-lamp").map((one) =>
      style(one, "opacity"),
    );
  for (const draw of [pageLamp, headLamp]) assert.deepEqual(lit(draw, true), lit(draw, false), "only the covers move");
});

test("both halves start at the moment the page said, however late or often each is drawn, and one going out goes out first", () => {
  const t = dress(theme()),
    real = Date.now;
  let now = 5_000;
  Date.now = () => now;
  try {
    const down = turned(null, true),
      startOf = (draw, name) => {
        const [cover] = findAll(draw(t, { id: "l", hue: "needs", ...down }, 900), (one) => one.elementId === name);
        return now + style(cover, "transition")[1].delay;
      };
    for (const late of [0, 28, 40]) {
      now = 5_000 + late;
      assert.deepEqual([startOf(headLamp, "head-cover"), startOf(pageLamp, "page-cover")], [down.at, down.at]);
    }
    assert.deepEqual(turned(down, true), down, "scrolled on, it's the same turn");
    now = down.at + 50;
    assert.deepEqual(turned(down, false), down, "still going out");
    now = down.at - 3_600_000;
    assert.ok(!turned(down, false).off, "nor is it kept out by a clock that was set back");
    now = down.at + 400;
    const back = turned(down, false);
    assert.ok(!back.off && back.at > now);
    now += 10;
    assert.ok(turned(back, true).off, "it goes out at once");
  } finally {
    Date.now = real;
  }
});

test("the page's faded edge comes once the light is out, and is gone before it's back", () => {
  const t = dress(theme()),
    policy = (el) => style(el, "transition")[1],
    [cover] = findAll(pageLamp(t, { id: "l", hue: "needs", off: true }, 900), (one) => one.elementId === "page-cover");
  assert.ok(policy(pageEdge(t, true, 900)).delay >= policy(cover).duration);
  assert.ok(policy(pageEdge(t, false, 900)).duration <= 16);
  assert.deepEqual(
    [true, false].map((on) => style(pageEdge(t, on, 900), "opacity")),
    [1, 0],
  );
});

test("what needs you with nothing to count is still lit", () => {
  const [red] = findAll(
    lamp(dress(theme()), "l", { hue: "needs", waiting: undefined, x: 40, reach: 100 }),
    (one) => one.elementId === "l-needs",
  );
  assert.ok(style(red, "opacity") > 0);
});
