import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, style, theme } from "../test/fake-host.mjs";

const { columnOf, isWide, setWide, widens, widthButton, widthRow } = await loadMod("../shared/width-switch.js"), { TEXT_WIDTH } = await loadMod("../shared/page.js");

test("a page keeps the readable width until it's wide, and never runs past a panel narrower than that", () => {
  assert.deepEqual([columnOf(1200, false), columnOf(1200, true), columnOf(400, false), columnOf(400, true)], [TEXT_WIDTH, 1200, 400, 400]);
  assert.equal(columnOf(1200, false, 900), 900, "a diff's readable width is its own");
});

test("the switch is there only where the two widths differ", () => {
  assert.deepEqual([widens(TEXT_WIDTH), widens(TEXT_WIDTH + 1), widens(850, 900)], [false, true, false]);
});

test("each view keeps its own choice, and one never made is the view's usual", () => {
  host.reset({ shared: {} });
  assert.deepEqual([isWide("a.page"), isWide("a.list", true)], [false, true]);
  setWide("a.page", true); setWide("a.list", false);
  assert.deepEqual([isWide("a.page"), isWide("a.list", true), isWide("b.page")], [true, false, false]);
});

test("the button and the menu's row both ask for the other width, and the button says which that is", () => {
  const asked = [], button = (wide) => find(widthButton(theme(), wide, (next) => asked.push(next)), "width");
  assert.deepEqual([button(false).tip, button(true).tip], ["Full width", "Readable width"]);
  assert.equal(style(button(true), "bg"), theme().selected, "lit while the page is wide");
  button(false).handlers.on_click({}, {}); button(true).handlers.on_click({}, {}); widthRow(false, (next) => asked.push(next)).action();
  assert.deepEqual(asked, [true, false, true]);
});
