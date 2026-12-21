import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadMod, style, text } from "../test/fake-host.mjs";
import { dress, LOOKS } from "./look.js";

const { solidButton, textButton } = await loadMod("../shared/buttons.js");
const { background, colors } = JSON.parse(readFileSync(new URL("../themes/flexoki-dark.json", import.meta.url), "utf8")), theme = { background, ...colors };
const cx = { stop_propagation() {}, notify() {} };
// What a press puts on a button.
const pressed = (el) => { const on = {}, take = new Proxy({}, { get: (_t, name) => (value) => { on[name] = value; return take; } }); el.calls.filter(([name]) => name === "active").forEach(([, [set]]) => set(take)); return on; };

test("a button stands on a darker edge, which takes the pointed-at face's color while it's pressed", () => {
  const t = dress(theme, LOOKS.approved(theme)), { key, keyOver, keySide, solidSide } = t.look;
  const key2 = textButton("a", "Undo", t, () => {}), solid = solidButton("b", "Send", t, () => {});
  assert.deepEqual([style(key2, "bg"), style(key2, "border_b"), style(key2, "border_color"), pressed(key2).border_color], [key, 2, keySide, keyOver]);
  assert.deepEqual([style(solid, "bg"), style(solid, "border_b"), style(solid, "border_color")], [t.solid, 2, solidSide]);
  for (const el of [key2, solid]) assert.equal(style(el, "pt"), 2, "its words are as low as they'd be without the edge");
  assert.equal(style(textButton("c", "Cancel", t, () => {}, null, true), "border_b"), undefined, "a quiet one is only its words");
});

test("in a look with no keys, the second button is the outline it was, and the solid one is flat", () => {
  const t = dress(theme, LOOKS.today(theme)), el = textButton("a", "Undo", t, () => {});
  assert.equal(style(el, "border_1"), true);
  assert.deepEqual([style(el, "border_b"), style(solidButton("b", "Send", t, () => {}), "border_b")], [undefined, undefined]);
});

test("a solid button that's off lies flat, and a click on it does nothing", () => {
  const t = dress(theme, LOOKS.approved(theme)), sent = [], draw = (off) => solidButton("send", "Send", t, () => sent.push(off), off);
  draw(true).handlers.on_click({}, cx); draw(false).handlers.on_click({}, cx);
  assert.deepEqual(sent, [false]);
  assert.equal(style(draw(true), "border_b"), undefined);
  assert.equal(text(draw(true)), "Send");
});
