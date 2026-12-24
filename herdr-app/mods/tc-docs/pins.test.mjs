import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

const { areaFrom, areaMoved, areaOn, areaSized, besidePin, lookClose, spotOn } = await loadMod("tc-docs/pins.js");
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
      const { x, y } = besidePin({ x: area.x + area.wide, y: area.y }, box, pane, area);
      return { x, y };
    };
  const clear = (area) => {
    const { x, y } = at(area);
    assert.ok(x >= pane.left && x + 320 <= pane.right && y >= pane.top && y + 84 <= pane.bottom);
    return x >= area.x + area.wide || x + 320 <= area.x || y + 84 <= area.y || y >= area.y + area.high;
  };
  assert.deepEqual(
    [
      clear({ x: 100, y: 200, wide: 200, high: 100 }),
      clear({ x: 700, y: 200, wide: 200, high: 100 }),
      clear({ x: 100, y: 300, wide: 800, high: 100 }),
      clear({ x: 100, y: 20, wide: 800, high: 400 }),
      clear({ x: 20, y: 20, wide: 960, high: 670 }),
    ],
    [true, true, true, true, false],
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
