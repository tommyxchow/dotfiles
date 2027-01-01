// Tests for the light behind the window. Run: node --test herdr-app/shared/window-light.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findAll, host, style } from "../test/fake-host.mjs";
import { pictures } from "../draw-light.mjs";
import { openPng } from "../mods/tc-docs/png.mjs";
import { COVERS, LIGHTS, TALL, WIDE, strengthAt } from "./light-colors.js";

const { theme } = await import("herdr"),
  { LOOKS, contrast, dress, lookOf, mix, seenOver } = await import("./look.js"),
  { LIGHT, onLight, onPixel, sayLight, windowLight } = await import("./window-light.js"),
  { ROUND, sidePanel } = await import("./frame.js"),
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
// What's behind something in the window's frame, and in the sidebar's panel, which covers the light from 8px down the window on, wherever it begins.
const behind = (t, name, stands, x, y) => {
  const [color, strong] = LIGHTS[stands][name];
  return mix(t.canvas, color, strengthAt(x, y, strong));
};
const inPanel = (t, name, stands, x, y) => mix(behind(t, name, stands, x, y), t.chrome, cover(y - 8)),
  // And on the button of the page you're on, which is filled.
  onPage = (...at) => seenOver(inPanel(...at), LOOKS.approved(at[0]).here);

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
  const all = pictures(),
    file = (name) => readFileSync(new URL(`../mods/tc-docs/${name}`, import.meta.url)),
    how = "run node herdr-app/draw-light.mjs";
  assert.equal(all.length, STANDS.length * THEMES.length);
  // By what's in them, since each version of zlib packs them its own way.
  for (const { name, color, pixels } of all) {
    const { width, height, palette, clear, raw } = openPng(file(name));
    assert.deepEqual([width, height, palette.toString("hex", 0, 3)], [WIDE, TALL, color.slice(1)], `${name}: ${how}`);
    assert.ok([...clear].every((strong, i) => strong === i));
    const drawn = Buffer.concat(
      Array.from({ length: height }, (_, y) => raw.subarray(y * (width + 1) + 1, (y + 1) * (width + 1))),
    );
    assert.ok(drawn.equals(pixels), `${name}: ${how}`);
  }
});

// Tommy, 12/25: "I'm noticing some color banding". A shade 40 to 80px wide beside the next one is a stripe on an OLED.
test("the light falls in no steps, and is as strong as it should be", () => {
  for (const { name, pixels } of pictures()) {
    const [, id, theme] = name.match(/light-(\w+)-(\w+)/),
      [, strong] = LIGHTS[id][theme];
    for (const y of [2, 50, 120]) {
      let widest = 0,
        run = 0;
      for (let x = 1; x < WIDE; x++) {
        const at = y * WIDE + x;
        if (255 * strengthAt(x, y, strong) < 1.5) break; // Where it's all but gone there's one shade left.
        run = pixels[at] === pixels[at - 1] ? run + 1 : 0;
        widest = Math.max(widest, run + 1);
      }
      assert.ok(widest <= 16, `${name} at ${y}: ${widest}px of one shade`);
    }
    for (const [x, y] of [
      [240, 20],
      [700, 40],
    ]) {
      let sum = 0;
      for (let dy = 0; dy < 16; dy++) for (let dx = 0; dx < 16; dx++) sum += pixels[(y + dy) * WIDE + x + dx];
      assert.ok(Math.abs(sum / 256 - 255 * strengthAt(x + 8, y + 8, strong)) < 0.6, `${name} at ${x}, ${y}`);
    }
  }
});

test("every word that can stand in the light reads well, in each of the three", () => {
  for (const name of THEMES) {
    const t = ours(name);
    for (const stands of STANDS)
      for (const [says, color, ys, on = inPanel] of [
        ["the page buttons", t.muted, [27]],
        ["the page you're on", t.foreground, [27], onPage],
        ["the red number on Agents", t.needs_count, [27]],
        ["the Inbox's heading", onLight(t), [62]],
        ["a row's gray words", t.muted, [130, 182, 234, 340]],
      ])
        for (const y of ys)
          for (let x = 24; x < 472; x += 32) {
            const ratio = contrast(color, on(t, name, stands, x, y));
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
    const panel = sidePanel(t, { y: 54, width: 480 }, div());
    for (const scale of [1, 1.2, 1.25, 1.5, 1.75, 2, 2.25])
      for (const slice of findAll(panel, (n) => style(n, "overflow_hidden") !== undefined && style(n, "top") > 0))
        whole(style(slice, "top") + onPixel(54), scale * zoom); // Herdr puts the block itself on a whole pixel (seen in the window, 1/1).
    // And each starts and ends on one by itself, as it rounds the two apart: they had a row between them at 1.1.
    for (const slice of findAll(
      panel,
      (n) => style(n, "overflow_hidden") !== undefined && style(n, "h") > 0 && style(n, "h") !== TALL - 2,
    ))
      for (const side of ["top", "h"]) whole(style(slice, side), zoom);
  }
  host.reset();
});

test("in light as in dark, what's picked is lighter than what it's in", () => {
  const light = (color) => contrast(color, "#000000");
  for (const name of THEMES) {
    const t = ours(name),
      look = LOOKS.approved(t),
      track = seenOver(t.background, look.track);
    assert.ok(light(seenOver(track, look.picked)) > light(track) * 1.03, `${name}: a switch's chosen side`);
  }
});

// Tommy, 12/26: "when the lighting shows up and does it on the edges, it feels too fake". So nothing is drawn for it: the light shows through the line.
test("the sidebar's panel ends inside its line, so the light behind is the line's color", () => {
  host.reset({ layoutOptions: { pane_gaps: true } });
  // In dark, where each slice draws the part it shows. In light its line needs the panel under it.
  const { paint_path } = globalThis.window;
  for (const [name, from] of [
    ["dark", 1],
    ["light", 0],
  ]) {
    const starts = { line: new Set(), fill: new Set() };
    globalThis.window.paint_path = (path, fill) => {
      starts[typeof fill === "string" ? "line" : "fill"].add(path.calls[0][1][1]);
      return paint_path(path, fill);
    };
    sidePanel(ours(name), { y: 0, width: 481 + from }, div());
    globalThis.window.paint_path = paint_path;
    assert.deepEqual(starts, { line: new Set([0]), fill: new Set([from]) }, name);
  }
  host.reset();
});

test("with gaps the sidebar's panel begins level with the page's sheet, and the light behind it is as covered as it was there", () => {
  const t = ours("dark");
  host.reset({
    layoutOptions: { pane_gaps: true },
    layout: { id: "root", children: [{ id: "tabs", size: { px: 46 } }] },
  });
  sayLight("needs");
  const tops = findAll(
    sidePanel(t, { y: 0, width: 480 }, div()),
    (n) => style(n, "overflow_hidden") !== undefined && style(n, "top") > 0,
  ).map((n) => [style(n, "top"), style(n, "left")]);
  assert.deepEqual(tops[0], [8, 8]);
  assert.ok(tops.some(([top]) => Math.abs(top - 138) <= 10) && tops.some(([top]) => Math.abs(top - 338) <= 10));
  host.reset();
});

test("the sidebar's panel ends where the panes beside it do, a picture over one is as tall as it, and their corners and their first words are alike", async () => {
  const { tcLayout } = await import("../make-layout.mjs"),
    { main } = await import("../test/herdr-layout.mjs"),
    { showFile, shutPicture } = await import("./ask-picture.js"),
    { FIRST_TOP } = await import("../mods/tc-side/parts.js"),
    from = main();
  from.children[0].children[0].size = { px: 46 };
  from.children[1].children[0].size = { px: 46 };
  from.children[1].children.push({ id: "sheet-right-margin", size: { px: 8 } }, { id: "work-bottom", size: { px: 8 } });
  from.options.pane_gaps.set[8].main.content.pane.corners = { radii: [11, 11, 11, 11], outside: "chrome" };
  const layout = tcLayout(from, "0.1.21"),
    { set } = layout.options.pane_gaps,
    pane = set.on.main.content.pane;
  host.reset({ layoutOptions: { pane_gaps: true }, layout });
  const high = 900,
    starts = 46,
    ends = high - 8;
  // Each corner of a drawn box begins that far from its side.
  const { paint_path } = globalThis.window,
    corners = [];
  globalThis.window.paint_path = (path, fill) => (corners.push(path.calls[0][1]), paint_path(path, fill));
  // The panel: each of its slices is a part of one box as tall as `h`.
  const box = findAll(
    sidePanel(ours("dark"), { y: 0, width: 480 }, div()),
    (n) => style(n, "top") === -0 && style(n, "left") === 0 && style(n, "h") > 300 && style(n, "w") === 464,
  )[0];
  assert.deepEqual([starts, 8 + style(box, "h")], [46, ends]);
  globalThis.window.paint_path = paint_path;
  showFile({ file: "/a.png" });
  const [, overlay] = host.ran.findLast(([name]) => name === "openOverlay");
  assert.deepEqual([overlay.at.y, overlay.at.y + overlay.props.height], [starts, ends]);
  shutPicture(false);
  // The part's own first pixel is over its first heading.
  assert.equal(1 + FIRST_TOP + 28 / 2, pane.header.height / 2);
  assert.ok(ROUND <= 13, "the most Herdr rounds a pane");
  assert.deepEqual(pane.corners.radii, [0, 0, ROUND, ROUND], "it hangs from the row of tabs");
  assert.ok(
    corners.some(([x, y]) => x === ROUND && y === 0),
    corners.join(" "),
  );
  host.reset();
});

// Tommy, 12/28: "the corner is not consistent now anymore ... you really have to be aware of the surrounding area too". Its bottom corners were rounder than
// its top ones and the page's beside them, to fit a bar in them.
test("the sidebar's panel has one corner all round, the one a page beside it has, and so has the ground at its foot", async () => {
  const { FOOT_OPEN } = await import("./folded.js"),
    { groundUnder } = await import("../mods/tc-side/hills-strip.js"),
    { paint_path } = globalThis.window,
    corners = new Set();
  host.reset({ layoutOptions: { pane_gaps: true } });
  globalThis.window.paint_path = (path, fill) => {
    const straight = path.calls.filter(([name]) => /^(line|move)_to$/.test(name)).map(([, [x, y]]) => [x, y]),
      ys = path.calls.flatMap(([, at]) => (at?.length === 2 ? [at[1]] : []));
    for (const edge of [Math.min(...ys), Math.max(...ys)])
      corners.add(Math.min(...straight.filter(([, y]) => y === edge).map(([x]) => x)));
    return paint_path(path, fill);
  };
  sidePanel(ours("light"), { y: 0, width: 480 }, div());
  globalThis.window.paint_path = paint_path;
  assert.deepEqual(corners, new Set([ROUND]));
  const [ground] = groundUnder("#445544", "#445544", { wide: 464, high: FOOT_OPEN, free: true });
  assert.equal(findAll(ground, (n) => n.kind === "paint_path").length, 0);
  // Herdr rounds a box by half its shorter side at most.
  const [grass] = findAll(ground, (n) => style(n, "rounded_b") === ROUND);
  assert.ok(style(grass, "h") >= 2 * ROUND);
  host.reset();
});
