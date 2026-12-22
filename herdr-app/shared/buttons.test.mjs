import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { find, loadMod, style, text } from "../test/fake-host.mjs";
import { FLOAT_RADIUS, dress, LOOKS } from "./look.js";

const { solidButton, textButton, toggleButton } = await loadMod("../shared/buttons.js"), { Motion } = await import("./motion.js");
const { background, ansi, colors } = JSON.parse(readFileSync(new URL("../themes/flexoki-dark.json", import.meta.url), "utf8")), theme = { background, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors };
const cx = { stop_propagation() {}, notify() {} };
// What a press puts on a button, and on the highlight behind its words.
const pressed = (el) => { const on = {}, take = new Proxy({}, { get: (_t, name) => (value) => { on[name] = value; return take; } }); el.calls.filter(([name]) => name === "active").forEach(([, [set]]) => set(take)); return on; };
const highlight = (el, id) => find(el, `${id}-lit`);
const moving = () => new Motion().on(dress(theme, LOOKS.approved(theme)), null);

test("a button is one flat fill, with a step more under the pointer and another while it's pressed", () => {
  const t = moving(), { key, keyOver, keyPress, solidOver, solidPress } = t.look;
  const drawn = [["a", textButton("a", "Undo", t, () => {}), key, keyOver, keyPress], ["b", textButton("b", "Copy", t, () => {}, null, false, true), key, keyOver, keyPress], ["c", solidButton("c", "Send", t, () => {}), t.solid, solidOver, solidPress]];
  for (const [id, el, face, over, press] of drawn) {
    assert.deepEqual([style(el, "bg"), style(highlight(el, id), "bg"), pressed(highlight(el, id)).bg], [face, over, press], id);
    assert.deepEqual([style(el, "border_b"), style(el, "border_1"), pressed(el)], [undefined, undefined, {}], `${id} has no edge, and stays where it is when pressed`);
  }
  assert.deepEqual(drawn.map(([, el]) => style(el, "rounded")), [t.look.corner, FLOAT_RADIUS, t.look.corner], "one in a code box runs level with the box's own corners");
  assert.equal(style(textButton("d", "Cancel", t, () => {}, null, true), "bg"), undefined, "a quiet one is only its words");
});

test("a button that's on still answers the pointer and a press", () => {
  const lit = highlight(toggleButton("a", "x.svg", true, "Wrap lines", moving(), () => {}), "a"), fills = [style(lit, "bg"), pressed(lit).bg];
  assert.ok(!fills.includes("#00000000") && fills[0] !== fills[1], String(fills));
});

test("in a look with no keys, the second button is the outline it was", () => {
  const t = dress(theme, LOOKS.today(theme)), el = textButton("a", "Undo", t, () => {});
  assert.equal(style(el, "border_1"), true);
});

test("a solid button that's off is dim, and a click on it does nothing", () => {
  const t = dress(theme, LOOKS.approved(theme)), sent = [], draw = (off) => solidButton("send", "Send", t, () => sent.push(off), off);
  draw(true).handlers.on_click({}, cx); draw(false).handlers.on_click({}, cx);
  assert.deepEqual(sent, [false]);
  assert.notEqual(style(draw(true), "bg"), t.solid);
  assert.equal(text(draw(true)), "Send");
});
