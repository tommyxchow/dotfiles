// Tests for fireworks.js, over the hills and on Home's land. Run: node --test herdr-app/shared/fireworks.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { findAll, loadMod, style, theme } from "../test/fake-host.mjs";

const { FIRE, fireWheels, fireworks, fireworksAt, onShow } = await import("./fireworks.js"),
  { landOn } = await import("./holidays.js"),
  { sceneOf } = await loadMod("tc-side/hills-scene.js"),
  { firesOn } = await loadMod("tc-docs/home-fires.js"),
  { allTurning, gathered, turning } = await loadMod("../shared/turning.js");
const at = (...date) => new Date(...date).getTime(),
  DARK = { ...theme, background: "#100f0f", foreground: "#e6e4d9" },
  LIGHT = { ...theme, background: "#ffffff", foreground: "#111111" };
const isFire = ({ wheel }) => wheel.startsWith("fire-"),
  hills = (now, more = {}) => sceneOf({ wide: 240, now, dark: true, ...more }).slots.filter(isFire);

test("a holiday's fireworks are there from its dark until the next dawn, and on no other night", () => {
  for (const [why, now, has] of /** @type {[string, number, boolean][]} */ ([
    ["the evening before", at(2026, 11, 30, 22), false],
    ["New Year's Eve at noon", at(2026, 11, 31, 12), false],
    ["New Year's Eve", at(2026, 11, 31, 20), true],
    ["the new year's first hour", at(2027, 0, 1, 0, 30), true],
    ["its first evening", at(2027, 0, 1, 21), true],
    ["that night, past midnight", at(2027, 0, 2, 1), true],
    ["the evening after", at(2027, 0, 2, 21), false],
    ["Lunar New Year", at(2027, 1, 6, 21), true],
    ["the night before it, past midnight", at(2027, 1, 6, 1), true],
    ["the day before that", at(2027, 1, 4, 21), false],
    ["the Fourth of July", at(2027, 6, 4, 22), true],
    ["the third", at(2027, 6, 3, 22), false],
    ["Halloween", at(2027, 9, 31, 21), false],
  ])) {
    assert.equal(hills(now).length > 0, has, why);
    assert.equal(Boolean(firesOn(DARK, { room: 860, up: 300, over: [], now })), has, `${why}, on Home`);
  }
});

test("nobody who asked for less motion has any, and a light Home, which is always by day, has none either", () => {
  const now = at(2027, 0, 1, 21);
  assert.equal(hills(now, { still: true }).length, 0);
  assert.equal(hills(now, { dark: false }).length > 0, true);
  assert.equal(firesOn(LIGHT, { room: 860, up: 300, over: [], now }), null);
});

test("it's dark for most of the time, and as a year begins every show is the big one", () => {
  const lit = (many) => many.reduce((sum, { long }) => sum + long, 0) / 360;
  for (const name of fireWheels) assert.ok(lit(onShow(name)) < 0.05, name);
  const usual = fireworks(fireworksAt(at(2027, 0, 1, 21))),
    midnight = fireworks(fireworksAt(at(2027, 0, 1, 0, 5))),
    later = fireworks(fireworksAt(at(2027, 0, 1, 0, 20)));
  const big = (all) => all.filter(({ wheel }) => wheel.startsWith("fire-last-")).length;
  assert.ok(big(usual) && big(later));
  assert.equal(big(midnight), 0);
});

test("on Home nothing of it is over the bridge, a name or whoever stands there, or off the land or up at the heading", () => {
  const now = at(2027, 0, 1, 21),
    TOWERS = 2 * (20 + 11); // How far up the bridge's are from the land's foot, in px.
  for (const room of [420, 860, 1400])
    for (const short of [false, true]) {
      const over = [{ x: room - 230, y: 76, w: 60, h: 40 }],
        its = firesOn(DARK, { room, up: 300, over, short, now }),
        boxes = findAll(its.draw(), (n) => style(n, "overflow_hidden")).map((n) =>
          ["left", "bottom", "w", "h"].map((name) => style(n, name)),
        ),
        why = `${room}, ${short ? "short" : "tall"}`;
      assert.ok(boxes.length > 100, `${why}: ${boxes.length}`);
      for (const [x, y, w, h] of boxes) {
        assert.ok(x >= 0 && x + w <= room && y + h <= its.high, `${why}: ${[x, y, w, h]}`);
        assert.ok(y < 40 || y >= TOWERS, `${why}: ${y} is on the bridge`); // Under 40 is its light on the water.
        for (const box of over)
          assert.ok(x >= box.x + box.w || x + w <= box.x || y >= box.y + box.h || y + h <= box.y, `${why}: ${[x, y]}`);
      }
    }
});

test("each block is on a wheel there is", () => {
  assert.ok(FIRE.far < FIRE.size / 2);
  for (const noon of [at(2027, 0, 1, 12), at(2027, 1, 6, 12), at(2027, 6, 4, 12)]) {
    const all = fireworks({ colors: landOn(noon).fireworks, nth: 3 });
    assert.ok(all.every(({ turned }) => turned >= 0 && turned < 1));
    assert.ok(all.every(({ wheel }) => fireWheels.includes(wheel)));
  }
});

// A step of dragging the window lays out every one: on 2027-01-02, with 326 of them, that took 6 of its 21ms on Home and 3 of 16 beside a terminal.
test("no night of it has more blocks than the 360 it was measured with", () => {
  for (const noon of [at(2027, 0, 1, 12), at(2027, 1, 6, 12), at(2027, 6, 4, 12)])
    for (let nth = 0; nth < 97; nth++)
      for (const isNewYear of [false, true]) {
        const many = fireworks({ colors: landOn(noon).fireworks, nth, isNewYear }).length;
        assert.ok(many <= 360, `${many} at ${nth}`);
      }
});

test("drawn all at once, each block is where it would be by itself, as large, as fast and in its color", () => {
  const blocks = hills(at(2026, 11, 31, 22)).map((one) => ({ ...one, ...FIRE, file: `turns-${one.wheel}.svg` })),
    isBlock = (n) => style(n, "overflow_hidden") !== undefined,
    said = (block, color) => {
      const [wheel] = findAll(block, (n) => n !== block && style(n, "left") !== undefined);
      const of = (n, names) => names.map((name) => style(n, name));
      return JSON.stringify([
        color,
        of(block, ["left", "bottom", "w", "h"]),
        wheel.arg,
        of(wheel, ["left", "top", "size", "spin"]),
      ]);
    },
    alone = blocks.map((one) => said(turning(one).left(one.left).bottom(one.bottom), one.color)),
    together = allTurning(gathered(blocks)).flatMap((box) =>
      findAll(box, isBlock).map((n) => said(n, style(box, "text_color"))),
    );
  assert.ok(alone.length > 100);
  assert.deepEqual(together.sort(), alone.sort());
});
