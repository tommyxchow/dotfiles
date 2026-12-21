import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, style } from "../test/fake-host.mjs";
import { div } from "../test/fake-modules/gpui-kit.mjs";
import { themeSet } from "../test/fake-modules/gpui-base.mjs";

// A window whose code font is `mono`. As in Herdr, a task starts inside the draw that spawned it, where
// a theme can't be set, and goes on after its first wait.
async function open(settings, { mono = "Consolas", takes = true, colors = {} } = {}) {
  host.reset({ settings });
  const theme = { appearance: "dark", colors, spacing: {}, radius: {}, typography: { mono } };
  let drawing = false, task;
  const cx = { theme: () => theme, spawn: (work) => { task = work(cx); }, sleep: () => Promise.resolve(), notify() { assert.equal(drawing, false); } };
  themeSet.length = 0;
  themeSet.hear = ({ tokens }) => { assert.equal(drawing, false); if (takes) theme.typography.mono = tokens.typography.mono; };
  const { followCodeFont, codeFont, windowColors } = await loadMod("../shared/code-font.js");
  const draw = async () => { drawing = true; followCodeFont(cx); drawing = false; await task; return themeSet.map((set) => set.tokens.typography.mono); };
  return { draw, codeFont, windowColors };
}

test("Markdown code takes the terminal's font once, and again when the setting changes", async () => {
  const { draw } = await open({ font_family: "Nerdwand Mono" });
  assert.deepEqual([await draw(), await draw()], [["Nerdwand Mono"], ["Nerdwand Mono"]]);
  host.state.settings = { font_family: "Geist Mono" };
  assert.deepEqual([await draw(), await draw()].at(-1), ["Nerdwand Mono", "Geist Mono"]);
});

test("a font the window won't take is asked for once, and a check of the mod asks for none", async () => {
  const { draw } = await open({ font_family: "Nope" }, { takes: false });
  await draw();
  assert.deepEqual(await draw(), ["Nope"]);
  const checked = await open({ font_family: "Nerdwand Mono" });
  host.state.checking = true;
  assert.deepEqual(await checked.draw(), []);
});

test("the window's colors go back as see-through as Herdr's own, and one it has no match for stays", async () => {
  const { windowColors } = await open({ font_family: "Nerdwand Mono" });
  // The fake theme names each color after itself, so "#hov" is "#hover" with its end cut off.
  assert.deepEqual(windowColors({ accent: "#hov", border: "#bord", ring: "#other" }), { accent: "#hover", border: "#border", ring: "#other" });
});

test("code drawn by hand takes the terminal's family and weight", async () => {
  const { codeFont } = await open({ font_family: "Nerdwand Mono", font_weight: 300 }), el = div().map(codeFont());
  assert.deepEqual([style(el, "font_family"), style(el, "font_weight")], ["Nerdwand Mono", 300]);
  host.state.settings = {};
  assert.equal(style(div().map(codeFont()), "font_family"), "JetBrains Mono");
});

test("a view that draws gives the window the font, and one another mod beat to it draws again too", async () => {
  await open({ font_family: "Nerdwand Mono" });
  const theme = { appearance: "dark", colors: {}, spacing: {}, radius: {}, typography: { mono: "Consolas" } }, drawn = [], tasks = [];
  themeSet.hear = ({ tokens }) => { theme.typography.mono = tokens.typography.mono; };
  const { Motion } = await loadMod("../shared/motion.js");
  for (const mod of ["sidebar", "docs"]) {
    const cx = { theme: () => theme, spawn: (work) => tasks.push(work(cx)), sleep: () => Promise.resolve(), notify: () => drawn.push(mod) };
    new Motion().drawing(cx, () => null);
  }
  await Promise.all(tasks);
  assert.deepEqual([themeSet.map((set) => set.tokens.typography.mono), drawn], [["Nerdwand Mono"], ["sidebar", "docs"]]);
});
