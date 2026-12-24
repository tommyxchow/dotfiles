import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

const { areaFrom, areaMoved, areaSized, besidePin, lookClose, spotOn } = await loadMod("tc-docs/pins.js");
const SIZE = { width: 1000, height: 600 };

test("an area drawn past an edge ends there, and a circle stays round", () => {
  assert.deepEqual(areaFrom({ x: 900.4, y: 500.6 }, { x: 2000, y: 900 }, "box", SIZE), [900, 500, 1000, 600]);
  assert.deepEqual(
    areaFrom({ x: 1000, y: 600 }, { x: 1000, y: 600 }, "box", SIZE),
    [999, 599, 1000, 600],
    "never empty",
  );
  for (const to of [
    { x: 5000, y: 700 },
    { x: -50, y: 0 },
    { x: 300, y: 9000 },
  ]) {
    const [x1, y1, x2, y2] = areaFrom({ x: 700, y: 400 }, to, "circle", SIZE);
    assert.equal(x2 - x1, y2 - y1);
    assert.ok(x1 >= 0 && y1 >= 0 && x2 <= 1000 && y2 <= 600);
  }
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
