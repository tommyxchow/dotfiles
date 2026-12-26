import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { find, loadMod, style, text } from "../test/fake-host.mjs";
import { dress, LOOKS } from "./look.js";

const { solidButton, switcher } = await loadMod("../shared/buttons.js"),
  { Motion, setStill } = await import("./motion.js");
const { background, ansi, colors } = JSON.parse(
    readFileSync(new URL("../themes/tidy-dark.json", import.meta.url), "utf8"),
  ),
  theme = { background, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors };
const cx = { stop_propagation() {}, notify() {}, spawn() {} };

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

test("a switch's chip slides to what was pressed with its words standing still under it, and jumps for a key", () => {
  const motion = new Motion(),
    t = dress(motion.on({ foreground: ansi[7], ...theme }, cx), LOOKS.approved(theme)),
    choices = [
      { id: "a", label: "By date" },
      { id: "b", label: "By kind and place" },
    ];
  let on = "a";
  const draw = () => switcher("by", choices, on, t, (id) => (on = id)),
    at = () => {
      const el = draw(),
        [chip, lit, words] = ["by-chip", "by-lit", "by-lit-words"].map((id) => find(el, id)),
        moves = (one, side) => one.calls.find(([name, [which]]) => name === "spring" && which === side)[1][1];
      assert.deepEqual([style(lit, "left"), style(lit, "w")], [style(chip, "left"), style(chip, "w")]);
      assert.equal(style(words, "left") + style(lit, "left"), 0, "the lit words stand where the others do");
      const pace = moves(chip, "left");
      for (const [one, side] of [
        [chip, "width"],
        [lit, "left"],
        [lit, "width"],
        [words, "left"],
      ])
        assert.deepEqual(moves(one, side), pace, "all of it moves as one thing");
      return { left: style(chip, "left"), wide: style(chip, "w"), slides: pace.damping < 1 };
    };
  const first = at();
  assert.deepEqual([first.left, first.slides], [0, false], "it's just there at first");
  find(draw(), "by-b").handlers.on_click({}, cx);
  const second = at();
  assert.ok(second.left === first.wide && second.wide > first.wide && second.slides);
  setStill(true);
  assert.equal(at().slides, false, "with less motion it's there at once");
  const under = find(draw(), "by-b-words").calls.find(([name]) => name === "transition")[1][1];
  assert.equal(under.delay ?? 0, 0, "and so the word under it is gone at once");
  setStill(false);
  motion.pressedAt.clear();
  on = "a";
  assert.equal(at().slides, false, "as for a key or a command");
  on = null;
  assert.ok(!find(draw(), "by-chip"), "nothing picked, no chip");
});

test("a press that came too soon says so on its own button, not on the same one of another page", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_798_000_000_000 });
  const look = dress(theme, LOOKS.approved(theme)),
    draw = (page) =>
      solidButton(
        "answers-send",
        "Send",
        look,
        () => {},
        false,
        false,
        undefined,
        false,
        `doc ${page}`,
        `send ${page}`,
      ),
    left = draw(1);
  draw(2);
  left.handlers.on_click({ click_count: 2 }, { ...cx, timer: { after() {} } });
  assert.deepEqual([text(draw(1)), text(draw(2))], ["Press again", "Send"]);
});
