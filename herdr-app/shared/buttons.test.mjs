import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadMod, style, text } from "../test/fake-host.mjs";
import { dress, LOOKS } from "./look.js";

const { solidButton } = await loadMod("../shared/buttons.js"),
  { Motion } = await import("./motion.js");
const { background, ansi, colors } = JSON.parse(
    readFileSync(new URL("../themes/tidy-dark.json", import.meta.url), "utf8"),
  ),
  theme = { background, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors };
const cx = { stop_propagation() {}, notify() {} };

test("a solid button that's off is dim, and a click on it does nothing", () => {
  const t = dress(theme, LOOKS.approved(theme)),
    sent = [],
    draw = (off) => solidButton("send", "Send", t, () => sent.push(off), off);
  draw(true).handlers.on_click({}, cx);
  draw(false).handlers.on_click({}, cx);
  assert.deepEqual(sent, [false]);
  assert.notEqual(style(draw(true), "bg"), t.solid);
  assert.equal(text(draw(true)), "Send");
});

test("the second press of a double click does nothing on a solid button, since the first was on what was there before", () => {
  const t = dress(theme, LOOKS.approved(theme));
  let sent = 0;
  const { on_click } = solidButton("send", "Send", t, () => sent++).handlers;
  on_click({ click_count: 2 }, cx);
  assert.equal(sent, 0);
  on_click({ click_count: 1 }, cx);
  assert.equal(sent, 1);
});
