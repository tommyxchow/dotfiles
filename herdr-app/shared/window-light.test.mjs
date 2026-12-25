// Tests for the light behind the window. Run: node --test herdr-app/shared/window-light.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findAll, host, style } from "../test/fake-host.mjs";
import { CORNER, pictures } from "../draw-light.mjs";
import { COVERS, LIGHTS, strengthAt } from "./light-colors.js";

const { theme } = await import("herdr"),
  { contrast, dress, mix } = await import("./look.js"),
  { LIGHT, brightLine, lineColor, onLight, sayLight, windowLight } = await import("./window-light.js"),
  { sidePanel } = await import("./frame.js"),
  { div } = await import("gpui-kit"),
  { hear } = await import("./tell.js");

// Dark and light as they are, since the fakes' colors are only names.
const ours = (name) => {
  const { background, colors } = JSON.parse(
    readFileSync(new URL(`../themes/tidy-${name}.json`, import.meta.url), "utf8"),
  );
  return { ...dress(theme()), ...colors, background };
};
const STANDS = Object.keys(LIGHTS),
  THEMES = ["dark", "light"];
const cover = (y) => {
  const i = COVERS.findIndex(([to]) => to > y);
  if (i < 0) return 1;
  const [from, some] = COVERS[i - 1],
    [to, more] = COVERS[i];
  return some + ((more - some) * (y - from)) / (to - from);
};
// What's behind something in the window's frame, and in the sidebar's panel, whose top is 8px down.
const behind = (t, name, stands, x, y) => {
  const [color, strong] = LIGHTS[stands][name];
  return mix(t.canvas, color, strengthAt(x, y, strong));
};
const inPanel = (t, name, stands, x, y) => mix(behind(t, name, stands, x, y), t.chrome, cover(y - 8));

const inPanelAtTop = (t, name, stands) => {
  const [color, strong] = LIGHTS[stands][name];
  return mix(mix(t.chrome, color, strengthAt(240, 0, strong)), t.chrome, COVERS[0][1]);
};

test("whoever draws some of the light hears of it at once as it changes, and only then", async () => {
  const heard = [],
    cx = { spawn: (run) => run(cx) },
    view = {};
  hear(view, cx, [LIGHT], () => heard.push("draw"));
  for (const stands of ["needs", "needs", "settled"]) {
    sayLight(stands);
    await new Promise(setImmediate);
  }
  assert.equal(heard.length, 2);
});

test("the pictures the window shows are the ones the numbers make", () => {
  const all = pictures();
  assert.equal(all.length, STANDS.length * THEMES.length);
  for (const { name, svg } of [...all, CORNER]) {
    const now = readFileSync(new URL(`../mods/tc-docs/${name}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
    assert.equal(now, svg, `${name}: run node herdr-app/draw-light.mjs`);
  }
});

test("every word that can stand in the light reads well, in each of the three", () => {
  for (const name of THEMES) {
    const t = ours(name);
    for (const stands of STANDS)
      for (const [says, color, ys] of [
        ["the page buttons", t.foreground, [27]],
        ["the red number on Agents", t.needs_count, [27]],
        ["the Inbox's heading", onLight(t), [76]],
        ["a row's gray words", t.muted, [130, 182, 234, 340]],
      ])
        for (const y of ys)
          for (let x = 24; x < 472; x += 32) {
            const ratio = contrast(color, inPanel(t, name, stands, x, y));
            assert.ok(ratio >= 4.5, `${says} at ${x}, ${y} in ${stands}, ${name}: ${ratio.toFixed(2)}`);
          }
  }
});

test("with gaps the folded sidebar's icons and counts read well with the light bare behind them", () => {
  for (const name of THEMES) {
    const t = ours(name);
    for (const stands of STANDS)
      for (const [says, color, least, from, to] of [
        ["an icon", t.muted, 3, 10, 260],
        ["a count", t.foreground, 4.5, 230, 420],
      ])
        for (let y = from; y < to; y += 30) {
          const ratio = contrast(color, behind(t, name, stands, 38, y));
          assert.ok(ratio >= least, `${says} at ${y} in ${stands}, ${name}: ${ratio.toFixed(2)}`);
        }
  }
});

test("the bright line is about as easy to see in red, green and calm", () => {
  for (const [name, least] of [
    ["dark", 4],
    ["light", 3],
  ]) {
    const t = ours(name);
    for (const stands of STANDS) {
      for (const [gaps, back, spot] of [
        ["gaps", behind(t, name, stands, 240, 8), { y: 8, ground: t.canvas }],
        ["no gaps", inPanelAtTop(t, name, stands), { y: 0, ground: t.chrome, covers: COVERS[0][1] }],
      ]) {
        const drawn = findAll(brightLine(t, { from: 0, to: 480, ...spot }, stands), (n) => n.kind === "paint_path"),
          line = lineColor(t, stands, back),
          ratio = contrast(line, back);
        assert.ok(ratio >= least && ratio < least * 1.2, `${stands} in ${name}, ${gaps}: ${ratio.toFixed(2)}`);
        assert.ok(
          drawn.some(({ arg }) => arg.stops[0].color.startsWith(line)),
          `${stands} in ${name}, ${gaps}: that's the one that is drawn`,
        );
      }
    }
  }
});

test("one of the three shows, whole and at once, and all are there before they're needed", () => {
  const t = dress(theme());
  for (const stands of [...STANDS, null]) {
    const drawn = windowLight(t, { x: 480, y: 0 }, stands),
      pics = findAll(drawn, (n) => style(n, "opacity") !== undefined);
    assert.equal(findAll(drawn, (n) => style(n, "left") === -480).length, 1, "at its place in the window");
    assert.equal(pics.length, STANDS.length);
    assert.equal(pics.filter((n) => style(n, "opacity") === 1).length, stands ? 1 : 0);
    for (const one of pics) assert.equal(style(one, "transition"), undefined);
  }
});

// A piece ends on a whole pixel of the screen, or the next one starts a pixel later and the line has a hole there (Linux at 120%, 12/25).
test("the pieces of the light meet on whole pixels however large the screen or the window draws them", () => {
  const t = ours("dark"),
    whole = (px, scale) => assert.ok(Math.abs(px * scale - Math.round(px * scale)) < 1e-6, `${px} at ${scale}`);
  for (const zoom of [1, 1.1, 1.2, 1.5]) {
    host.reset({ settings: { zoom } });
    sayLight("needs");
    const line = brightLine(t, { from: 8, to: 472, y: 8, ground: t.canvas, round: 16 }, "needs"),
      panel = sidePanel(t, { y: 54, width: 480 }, div());
    for (const scale of [1, 1.2, 1.25, 1.5, 1.75, 2, 2.25]) {
      for (const piece of findAll(line, (n) => style(n, "h") === 1 && style(n, "left") !== undefined).slice(1))
        whole(style(piece, "left"), scale * zoom);
      for (const slice of findAll(panel, (n) => style(n, "overflow") === "hidden" && style(n, "top") > 0))
        whole(style(slice, "top") + 54, scale * zoom);
    }
  }
  host.reset();
});

test("the bright line runs along a box in pieces that meet, and isn't there before the light is", () => {
  const t = ours("dark"),
    draw = (stands) => brightLine(t, { from: 8, to: 472, y: 8, ground: t.canvas, round: 16 }, stands);
  assert.equal(draw(null), null);
  const ends = findAll(draw("needs"), (n) => style(n, "h") === 1 && style(n, "left") !== undefined)
    .slice(1) // The first is the whole of it.
    .map((n) => [style(n, "left"), style(n, "left") + style(n, "w")]);
  assert.ok(ends.length > 4);
  assert.deepEqual([ends[0][0], ends.at(-1)[1]], [0, 464]);
  ends.slice(1).forEach(([from], i) => assert.equal(from, ends[i][1]));
});
