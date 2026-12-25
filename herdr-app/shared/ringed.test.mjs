// A round thing with a line around it, and the pins and handles drawn with it.
// Run: node --test herdr-app/shared/ringed.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, loadMod, style } from "../test/fake-host.mjs";

const { ringedDot } = await loadMod("../shared/ringed.js");
const { PIN, SMALL_PIN, pinAt } = await loadMod("tc-docs/pins.js");
const { div } = await import("gpui-kit");
const { theme } = await import("herdr");

test("nothing round has its fill and its line on one element, where the fill would show outside the line", () => {
  const t = theme(),
    dot = ringedDot(div(), 8, { width: 2, line: "#ffffff", fill: "#000000" }),
    pins = [{}, { open: true }, { sent: true }, { sent: true, left: true }].flatMap((state) =>
      [PIN, SMALL_PIN].map((size) => pinAt(t, "pin", { x: 50, y: 50, ...state }, size)),
    );
  for (const one of [dot, ...pins]) {
    const lines = findAll(one, (el) => style(el, "border") !== undefined),
      fills = findAll(one, (el) => style(el, "bg") !== undefined);
    assert.deepEqual([lines.length, fills.length], [1, 1]);
    assert.ok(lines[0] !== fills[0]);
    const inset = style(fills[0], "left");
    assert.ok(inset > 0 && inset < style(lines[0], "border"), "and the fill ends under the line");
    assert.equal(style(lines[0], "rounded") - style(fills[0], "rounded"), inset, "even with it all around");
  }
});

test("a pin's tip is on its spot at either side, a little round inside its line too", () => {
  for (const left of [false, true]) {
    const pin = pinAt(theme(), "pin", { x: 50, y: 50, left }),
      [line] = findAll(pin, (el) => style(el, "border") !== undefined),
      side = left ? "rounded_br" : "rounded_bl";
    assert.ok(find(pin, "pin"));
    assert.ok(style(line, side) > style(line, "border"));
    assert.equal(style(line, left ? "rounded_bl" : "rounded_br"), undefined);
  }
});
