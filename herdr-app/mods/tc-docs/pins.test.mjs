import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { chunk, photo, shades } from "../../../bin/docs-pictures.fixture.mjs";
import { packPng } from "../../../bin/docs-pictures.mjs";
import { host, loadMod } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const { areaFrom, areaMoved, areaOn, areaSized, besidePin, lookClose, riseOf, spotOn } =
    await loadMod("tc-docs/pins.js"),
  { imageCopier } = await loadMod("../shared/doc-images.js");
const SIZE = { width: 1000, height: 600 };

test("an area drawn past an edge ends there, and is never empty", () => {
  assert.deepEqual(areaFrom({ x: 900.4, y: 500.6 }, { x: 2000, y: 900 }, SIZE), [900, 500, 1000, 600]);
  assert.deepEqual(areaFrom({ x: 1000, y: 600 }, { x: 1000, y: 600 }, SIZE), [999, 599, 1000, 600]);
});

test("a moved area keeps its size, a box resizes from the corner across, and a circle from its middle", () => {
  assert.deepEqual(areaMoved([100, 100, 300, 200], 5000, -5000, SIZE), [800, 0, 1000, 100]);
  assert.deepEqual(
    areaSized([100, 100, 300, 200], "box", [0, 0], { x: 400, y: 300 }, SIZE),
    [300, 200, 400, 300],
    "past the corner it's held by",
  );
  const [x1, y1, x2, y2] = areaSized([400, 200, 600, 400], "circle", [1, 0], { x: 500, y: 150 }, SIZE);
  assert.deepEqual([x1, y1, x2, y2], [350, 150, 650, 450]);
  assert.deepEqual(
    areaSized([400, 200, 600, 400], "circle", [1, 0], { x: 9000, y: 300 }, SIZE),
    [200, 0, 800, 600],
    "as big as fits around its middle",
  );
});

test("a comment's box is beside its area on the first side with room, and over it only when it fills the pane", () => {
  const box = { wide: 320, tall: 84 },
    pane = { left: 16, top: 16, right: 984, bottom: 700 },
    at = (area) => {
      return besidePin({ x: area.x + area.wide, y: area.y }, box, pane, area);
    };
  const clear = (area) => {
    const { x, y, side } = at(area);
    assert.ok(x >= pane.left && x + 320 <= pane.right && y >= pane.top && y + 84 <= pane.bottom);
    // Where it says it is, which is what it slides out of.
    const is = {
      right: x >= area.x + area.wide,
      left: x + 320 <= area.x,
      above: y + 84 <= area.y,
      below: y >= area.y + area.high,
    };
    if (side) assert.ok(is[side], side);
    return Object.values(is).some(Boolean) && side;
  };
  assert.deepEqual(
    [
      clear({ x: 100, y: 200, wide: 200, high: 100 }),
      clear({ x: 700, y: 200, wide: 200, high: 100 }),
      clear({ x: 100, y: 300, wide: 800, high: 100 }),
      clear({ x: 100, y: 20, wide: 800, high: 400 }),
      clear({ x: 20, y: 20, wide: 960, high: 670 }),
    ],
    ["right", "left", "above", "below", false],
  );
});

test("an area's pin stands on its edge, also once the picture was drawn at another size", () => {
  assert.deepEqual(
    spotOn({ area: [100, 100, 300, 200], shape: "box", of: [1000, 600] }, { width: 2000, height: 1200 }),
    { x: 600, y: 200 },
  );
  const { x, y } = spotOn({ area: [100, 100, 300, 300], shape: "circle", of: [1000, 600] }, SIZE);
  assert.ok(Math.abs(Math.hypot(x - 200, y - 200) - 100) < 1e-6 && x > 200 && y < 200);
});

test("a spot put on a picture's light copy isn't on a changed picture", async () => {
  const doc = { path: "/d/plan.md", blocks: [{ kind: "image", src: "a.png", text: "![A](a.png)" }] },
    on = { index: 0, text: "![A](a.png)", spot: { x: 1, y: 1, of: [9, 9], src: "a.png" } };
  const changed = async (file) => {
    host.reset({ exec: async () => ({ code: 1, stdout: "", stderr: "" }) });
    const comments = [{ id: "c", on: { ...on, spot: { ...on.spot, file } } }];
    const copy = async () => ({ path: "docs-images/now.png", light: "docs-images/now-light.png" });
    return (await lookClose(doc, comments, copy)).c.changed;
  };
  assert.deepEqual(
    [await changed("now.png"), await changed("now-light.png"), await changed("then.png")],
    [false, false, true],
  );
});

// The real script reads the real files here, as it does in Herdr.
test("a picture that was only packed since its pin isn't a changed one, and one with a single pixel changed is", async () => {
  const root = tempFolder("pins-"),
    script = new URL("close-up.mjs", import.meta.url),
    doc = { path: `${root}/plan.md`, blocks: [{ kind: "image", src: "a.png", text: "![A](a.png)" }] },
    was = photo(300, 200, shades),
    packed = await packPng(was),
    light = photo(300, 200, shades, { extra: [chunk("iTXt", Buffer.from('herdr\0\0\0\0\0{"theme":"light"}'))] });
  mkdirSync(`${root}/docs-images`);
  const run = (_program, [, asks]) =>
    new Promise((done) =>
      execFile(process.execPath, [script.pathname.replace(/^\/(?=\w:)/, ""), asks], (error, stdout, stderr) =>
        done({ code: error ? 1 : 0, stdout, stderr }),
      ),
    );
  // The pin was put on `seen`, and the files are these by now.
  const changed = async (seen, files) => {
    host.reset({ appHome: root, exec: run });
    for (const name of ["a.png", "a-light.png", "docs-images/seen.png"]) rmSync(`${root}/${name}`, { force: true });
    for (const [name, bytes] of Object.entries(files)) writeFileSync(`${root}/${name}`, bytes);
    if (seen) writeFileSync(`${root}/docs-images/seen.png`, seen);
    const spot = { x: 1, y: 1, of: [300, 200], src: "a.png", file: "seen.png" };
    const copy = imageCopier("docs-images", () => ["seen.png"]),
      { c } = await lookClose(doc, [{ id: "c", on: { index: 0, text: "![A](a.png)", spot } }], (file) =>
        copy(file, doc.path, async () => {}),
      );
    return c.changed;
  };
  const other = photo(300, 200, (x, y) => (x === 299 && y === 199 ? [0, 0, 0, 255] : shades(x, y)));
  assert.equal(await changed(was, { "a.png": packed }), false);
  assert.equal(await changed(was, { "a.png": await packPng(other) }), true, "one pixel of it is another");
  const lights = { "a-light.png": await packPng(light) };
  assert.equal(await changed(light, { "a.png": other, ...lights }), false, "its light copy was on screen");
  assert.equal(
    await changed(light, { "a.png": photo(400, 500, shades), ...lights }),
    true,
    "that's of an older drawing",
  );
  assert.equal(await changed(was, { "a.png": photo(300, 201, shades) }), true, "it's another size");
  assert.equal(await changed(was, {}), true, "it's gone");
  assert.equal(await changed(null, { "a.png": packed }), true, "what the pin was on is gone, so nobody can tell");
});

test("what a comment is pinned on stays through a restart until the comment is sent", async () => {
  const root = tempFolder("pins-kept-"),
    there = `${root}/docs-images`,
    pin = (id, file, more) => ({
      id,
      text: id,
      on: { index: 0, spot: { x: 1, y: 1, of: [9, 9], src: "a.png", file } },
      ...more,
    });
  mkdirSync(there);
  for (const name of ["waits", "written", "went", "old"]) writeFileSync(`${there}/${name}.png`, name);
  writeFileSync(`${root}/new.png`, photo(9, 9, shades));
  host.reset({ appHome: root });
  host.state.shared["tc.docs.comments"] = {
    "/d/plan.md": {
      list: [pin("a", "waits.png"), pin("b", "went.png", { sent: 1 })],
      drafts: [pin("c", "written.png")],
    },
    "/d/other.md": { list: [{ id: "d", text: "d", on: { index: 0 } }] },
  };
  const { copyImage } = await loadMod("tc-docs/store.js"),
    { path } = await copyImage("new.png", `${root}/plan.md`, async () => {});
  assert.deepEqual(readdirSync(there).sort(), [path.split("/").at(-1), "waits.png", "written.png"].sort());
});

test("a lot of ink goes to the close-ups by a file, since a command holds only so much", async () => {
  const line = Array.from({ length: 9000 }, (_, i) => i % 900),
    doc = { path: "/d/plan.md", blocks: [{ kind: "image", src: "a.png", text: "![A](a.png)" }] },
    spot = { shape: "ink", area: [0, 0, 900, 900], ink: [line], of: [1000, 1000], src: "a.png" },
    asked = [],
    written = [];
  host.reset({
    exec: async (_program, args) => (asked.push(args[1]), { code: 0, stdout: "{}", stderr: "" }),
    writeTextFile: async (...given) => void written.push(given),
  });
  const look = (ink) =>
    lookClose(doc, [{ id: "c", on: { index: 0, text: "![A](a.png)", spot: { ...spot, ink } } }], async () => null);
  await look([line]);
  await look([line.slice(0, 30)]);
  assert.deepEqual([written.length, written[0][0], JSON.parse(written[0][1]).pins[0].ink], [1, asked[0], [line]]);
  assert.deepEqual(JSON.parse(asked[1]).pins[0].ink, [line.slice(0, 30)]);
});

test("on a picture drawn again taller a mark's pin and area stay with its ink, which keeps its shape", () => {
  const spot = { ink: [[100, 300, 4, 300, 320, 4, 500, 300, 4]], area: [96, 296, 504, 324], of: [1000, 600] },
    taller = { width: 2000, height: 3000 };
  assert.deepEqual(spotOn(spot, taller), { x: 192, y: 592, left: true });
  assert.deepEqual(areaOn(spot, taller), { x: 192, y: 592, wide: 816, high: 56 });
  assert.equal(spotOn(spot, { width: 1000, height: 200 }).y, 200, "one drawn again shorter still shows it");
});

test("a mark's pin and box stand at the start of an arrow, off what it points at, and at the upper right of a loop", () => {
  const on = (ink) => spotOn({ ink, area: [0, 0, 1, 1], of: [1000, 600] }, SIZE),
    arrow = on([[100, 300, 4, 300, 320, 4, 500, 300, 4]]);
  assert.deepEqual(arrow, { x: 96, y: 296, left: true });
  assert.equal(on([[500, 300, 4, 300, 320, 4, 100, 300, 4]]).left, false, "drawn the other way");
  const loop = Array.from({ length: 13 }, (_, i) => [
      300 + 100 * Math.cos((i / 6) * Math.PI),
      300 + 100 * Math.sin((i / 6) * Math.PI),
      4,
    ]).flat(),
    at = on([loop]);
  assert.ok(at.x > 330 && at.y < 270 && !at.left);
  assert.deepEqual(on([loop, [700, 500, 4, 800, 50, 4]]), at, "it stays there as more is drawn");
  const pane = { left: 12, top: 12, right: 988, bottom: 700 },
    area = { x: 400, y: 280, wide: 200, high: 60 },
    { x } = besidePin({ x: 400, y: 300, left: true }, { wide: 320, tall: 84 }, pane, area);
  assert.ok(x + 320 < 400);
});

test("a card over a ring's pin clears the whole ring, and one over a box or a spot needs nothing", () => {
  const size = { width: 1000, height: 500 },
    of = [1000, 500],
    ring = Array.from({ length: 37 }, (_, i) => {
      const turn = ((i * 10 - 90) * Math.PI) / 180;
      return [500 + 200 * Math.cos(turn), 250 + 100 * Math.sin(turn), 4];
    });
  const ink = { shape: "ink", of, ink: [ring.flat()], area: [296, 146, 704, 354] },
    at = spotOn(ink, size);
  assert.ok(at.y > 170, "its pin stands at its side");
  assert.equal(riseOf(ink, size, 500, 18), at.y - 146 - 18 + 6);
  assert.equal(riseOf({ shape: "box", of, area: [296, 146, 704, 354] }, size, 500, 18), 0);
  assert.equal(riseOf({ x: 5, y: 5, of }, size, 500, 18), 0);
});
