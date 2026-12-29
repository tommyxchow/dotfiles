// Tests for the light behind the window. Run: node --test herdr-app/shared/window-light.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findAll, host, style } from "../test/fake-host.mjs";
import { ENDS, pictures } from "../draw-light.mjs";
import { openPng } from "../mods/tc-docs/png.mjs";
import { COVERS, LIGHTS, TALL, WIDE, strengthAt } from "./light-colors.js";

const { theme } = await import("herdr"),
  { LOOKS, contrast, dress, lookOf, mix, seenOver } = await import("./look.js"),
  { LIGHT, litCorner, onLight, sayLight, shadeOver, windowLight } = await import("./window-light.js"),
  { ROUND, sidePanel } = await import("./frame.js"),
  { capsule } = await import("./nav-button.js"),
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
  inBox = (t) => LOOKS.approved(t).cap;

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
  assert.equal(String(file(ENDS.name)).replaceAll("\r\n", "\n"), ENDS.svg, `${ENDS.name}: ${how}`);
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
        ["the page buttons", t.muted, [27], inBox],
        ["the red number on Agents", t.needs_count, [27], inBox],
        ["the Inbox's heading", onLight(t), [76]],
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
        whole(style(slice, "top") + 54, scale * zoom);
  }
  host.reset();
});

// A see-through line darker than both sides reads as an outline drawn on, in the light and out of it.
test("in light the line around a raised box isn't darker than the frame it's over", () => {
  const t = ours("light"),
    line = seenOver(t.canvas, LOOKS.approved(t).capLine);
  assert.ok(contrast(line, "#000000") >= contrast(t.canvas, "#000000"), line);
});

// Tommy, 12/28: light "doesn't feel liquid glassy ... it just feels less polished than the dark version". Its boxes were white, so the tab that's open
// was a gray hole in one, and nothing of the light behind them showed.
test("in light as in dark, what's picked is lighter than the box it's in, and that box lets the light through or stands off the frame", () => {
  const light = (color) => contrast(color, "#000000");
  for (const name of THEMES) {
    const t = ours(name),
      look = LOOKS.approved(t),
      box = seenOver(t.canvas, look.cap),
      track = seenOver(t.background, look.track);
    assert.ok(light(seenOver(box, look.capOn)) > light(box) * 1.03, `${name}: the open tab`);
    assert.ok(light(seenOver(track, look.picked)) > light(track) * 1.03, `${name}: a switch's chosen side`);
    assert.ok(light(box) > light(t.canvas), `${name}: the box on the frame`);
  }
});

// Tommy's pick, 494a: dark's bar is halfway to the bolder take, so some of the light shows through as it does in light.
test("the light shows through the box in both themes, and its names are easy to read over any light", () => {
  for (const name of THEMES) {
    const t = ours(name),
      { cap, capOn } = LOOKS.approved(t);
    assert.equal(cap.length, 9, `${name}: it's see-through`);
    for (const stands of STANDS)
      for (const x of [0, 200, 500, 900, 1900]) {
        const box = seenOver(behind(t, name, stands, x, 24), cap),
          at = `${name}, ${stands} at ${x}`;
        assert.ok(contrast(t.muted, box) >= 4.5, `${at}: ${contrast(t.muted, box).toFixed(2)}`);
        assert.ok(contrast(t.foreground, seenOver(box, capOn)) >= 4.5, `${at}, on the open one`);
      }
  }
});

// Tommy, 12/26: "when the lighting shows up and does it on the edges, it feels too fake". So nothing is drawn for it: the light shows through the line.
test("a raised box's fill ends inside its line, so the light behind is the line's color", () => {
  host.reset({ layoutOptions: { pane_gaps: true } });
  for (const name of THEMES) {
    const t = ours(name),
      box = capsule(t, 0, 200),
      fills = findAll(box, (n) => style(n, "bg") === lookOf(t).cap);
    assert.equal(LOOKS.approved(t).capLine.length, 9, "it's see-through");
    assert.equal(style(box, "bg"), undefined);
    assert.deepEqual([fills.length, style(fills[0], "rounded")], [1, style(box, "rounded") - 1]);
  }
  // In dark the same for the sidebar's panel, of which each slice draws the part it shows. In light its line needs the panel under it.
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

test("with gaps the sidebar's panel begins level with the panes, and the light behind it is as covered as it was there", () => {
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
  assert.deepEqual(tops[0], [54, 8]);
  assert.ok(tops.some(([top]) => Math.abs(top - 138) <= 10) && tops.some(([top]) => Math.abs(top - 338) <= 10));
  host.reset();
});

test("the sidebar's panel, the panes beside it and a picture over one start and end at one height, with one corner and their first words on one line", async () => {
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
    starts = set.on.tabs.size.px,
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
  assert.deepEqual([starts, starts + style(box, "h")], [54, ends]);
  globalThis.window.paint_path = paint_path;
  showFile({ file: "/a.png" });
  const [, overlay] = host.ran.findLast(([name]) => name === "openOverlay");
  assert.deepEqual([overlay.at.y, overlay.at.y + overlay.props.height], [starts, ends]);
  shutPicture(false);
  // The sidebar's letters stand a pixel over the middle of their row, whose first pixel is the part's own.
  assert.equal(1 + FIRST_TOP + 28 / 2 - 1, pane.header.height / 2);
  assert.ok(ROUND <= 13, "the most Herdr rounds a pane");
  assert.deepEqual(new Set(pane.corners.radii), new Set([ROUND]));
  assert.ok(
    corners.some(([x, y]) => x === ROUND && y === 0),
    corners.join(" "),
  );
  host.reset();
});

// Tommy, 12/28: "the bottom left and right corner of the left side panel is a bit like weird". The bar's round ends stood in a corner far less round, so
// the rim between them was 8px along the sides and 14 at the corner, and specks of the ground's texture were drawn past the curve.
test("the bar with the rings stands in the panel's bottom corners with one even rim, with nothing drawn on it", async () => {
  const { BAR_EDGE, FOOT_ROUND, FOOT_OPEN } = await import("./folded.js"),
    { CAP } = await import("./nav-button.js"),
    { groundUnder } = await import("../mods/tc-side/town-strip.js"),
    { paint_path } = globalThis.window,
    bottoms = new Set();
  assert.equal(FOOT_ROUND, CAP / 2 + BAR_EDGE);
  assert.equal(FOOT_OPEN - CAP - 1, BAR_EDGE);
  host.reset({ layoutOptions: { pane_gaps: true } });
  globalThis.window.paint_path = (path, fill) => {
    const straight = path.calls.filter(([name]) => name === "line_to").map(([, [x, y]]) => [x, y]),
      low = Math.max(...path.calls.flatMap(([, at]) => (at?.length === 2 ? [at[1]] : [])));
    bottoms.add(Math.min(...straight.filter(([, y]) => y === low).map(([x]) => x)));
    return paint_path(path, fill);
  };
  sidePanel(ours("light"), { y: 0, width: 480 }, div());
  globalThis.window.paint_path = paint_path;
  assert.deepEqual(bottoms, new Set([FOOT_ROUND]));
  const [ground] = groundUnder("#445544", "#445544", { wide: 464, high: FOOT_OPEN, round: FOOT_ROUND });
  assert.equal(findAll(ground, (n) => n.kind === "paint_path").length, 0);
  // Herdr rounds a box by half its shorter side at most.
  const [grass] = findAll(ground, (n) => style(n, "rounded_b") === FOOT_ROUND);
  assert.ok(style(grass, "h") >= 2 * FOOT_ROUND);
  host.reset();
});

// Tommy, 12/25: "I just see a black border now surrounding it". Herdr fills what a pane's round corner leaves with the frame's plain color.
test("the light runs up to the first pane, and what its corner leaves is as light as the gap beside it", () => {
  for (const name of THEMES) {
    const t = ours(name);
    for (const stands of STANDS)
      for (const x of [44, 446]) {
        const drawn = litCorner(t, { x, y: 54 }, stands),
          [{ arg }] = findAll(drawn, (n) => n.kind === "paint_path");
        assert.equal(arg.stops[0].color, behind(t, name, stands, x, 54), `${stands} in ${name} at ${x}`);
      }
  }
  assert.equal(findAll(litCorner(ours("dark"), { x: 446, y: 54 }, null), (n) => n.kind === "paint_path").length, 0);
});

test("with the sidebar hidden the light goes out above the first pane too, since the margin beside that is plain", () => {
  const t = ours("dark"),
    fade = (margin) => findAll(shadeOver(t, { wide: 900, from: 0, margin }), (n) => n.kind === "paint_path");
  assert.deepEqual(
    fade(true)[0].arg.stops.map(({ color }) => color),
    [`${t.canvas}00`, t.canvas],
  );
  assert.equal(fade(false).length, 0, "beside the sidebar it runs up to that pane");
});
