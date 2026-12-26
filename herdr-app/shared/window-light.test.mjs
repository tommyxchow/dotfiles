// Tests for the light behind the window. Run: node --test herdr-app/shared/window-light.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findAll, host, style } from "../test/fake-host.mjs";
import { ENDS, pictures } from "../draw-light.mjs";
import { openPng } from "../mods/tc-docs/png.mjs";
import { COVERS, LIGHTS, TALL, WIDE, strengthAt } from "./light-colors.js";

const { theme } = await import("herdr"),
  { LOOKS, contrast, dress, mix } = await import("./look.js"),
  { LIGHT, brightLine, lineColor, litCorner, onLight, sayLight, windowLight } = await import("./window-light.js"),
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
  inBox = (t) => LOOKS.approved(t).cap;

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

test("the bright line is about as easy to see in red and in green, and at rest there is none", () => {
  const LIT = STANDS.filter((stands) => stands !== "calm");
  assert.equal(brightLine(ours("dark"), { from: 0, to: 480, y: 8, ground: ours("dark").canvas }, "calm"), null);
  for (const [name, least] of [
    ["dark", 4],
    ["light", 3],
  ]) {
    const t = ours(name);
    for (const stands of LIT) {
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
      for (const slice of findAll(panel, (n) => style(n, "overflow_hidden") !== undefined && style(n, "top") > 0))
        whole(style(slice, "top") + 54, scale * zoom);
    }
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
  assert.deepEqual([overlay.at.y, overlay.at.y + overlay.height], [starts, ends]);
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

test("a small box's line starts past its bend and is as bright as can be over its middle", () => {
  const t = ours("dark");
  for (const zoom of [0.5, 0.8, 1, 1.2, 1.5])
    for (const wide of [56, 60, 64, 68, 110]) {
      host.reset({ settings: { zoom } });
      const line = brightLine(t, { from: 408, to: 408 + wide, y: 8, ground: t.canvas, round: 19 }, "needs");
      if (!line) {
        assert.ok(zoom < 1, `none ${wide} wide at ${zoom}`);
        continue;
      }
      // Each piece as where it is and how strong, by its gradient.
      const pieces = findAll(line, (n) => style(n, "h") === 1 && style(n, "left") !== undefined)
          .slice(1)
          .map((n) => {
            const [a, b] = findAll(n, (one) => one.kind === "paint_path")[0].arg.stops,
              strong = ({ color }) => parseInt(color.slice(7), 16),
              place = ({ position }) => style(n, "left") + style(n, "w") * position;
            return [place(a), strong(a), place(b), strong(b)];
          }),
        most = Math.max(...pieces.flatMap(([, one, , other]) => [one, other]));
      assert.ok(pieces[0][0] > 12 && pieces[0][1] === 0 && pieces.at(-1)[2] < wide - 12 && pieces.at(-1)[3] === 0);
      const full = pieces.filter(([, one]) => one === most).map(([at]) => at),
        middle = (Math.min(...full) + Math.max(...full)) / 2;
      assert.ok(Math.abs(middle - wide / 2) <= 12, `${middle} of ${wide} at ${zoom}`);
    }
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
