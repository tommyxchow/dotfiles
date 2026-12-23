import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { launchChrome } from "../../../plugins/tc/skills/uat/walk.mjs";
import { drawPicture } from "../../../plugins/tc/skills/uat/picture.mjs";
import { decodePng } from "../../settle.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { closeUps, cropAt, nearest, noteIn } from "./close-up.mjs";

test("a close-up is around the spot, and stays whole at the picture's edges and in a small one", () => {
  assert.deepEqual(cropAt({ x: 1000, y: 800 }, [2000, 1600]), [650, 567, 700, 467]);
  assert.deepEqual(cropAt({ x: 5, y: 1595 }, [2000, 1600]), [0, 1133, 700, 467]);
  assert.deepEqual(cropAt({ x: 100, y: 10 }, [200, 40]), [0, 0, 200, 40]);
});

test("a spot is named by the panel it's in, and by that panel's nearest mark", () => {
  const note = { panels: [{ cap: "Before", box: [0, 0, 100, 100] }, { cap: "After", box: [200, 0, 100, 100] }], marks: [{ n: "1", says: "Send", box: [10, 10, 80, 80] }, { n: "2", says: "", box: [20, 20, 10, 10] }] };
  assert.deepEqual(nearest(note, { x: 25, y: 25 }), { panel: "Before", mark: { n: "2", says: "", inside: true } }, "the smaller of two around it");
  assert.deepEqual(nearest(note, { x: 95, y: 50 }).mark, { n: "1", says: "Send", inside: false });
  assert.deepEqual([nearest(note, { x: 210, y: 5 }), nearest(note, { x: 150, y: 5 }), nearest(null, { x: 1, y: 1 })], [{ panel: "After" }, {}, {}]);
});

// Opens a real headless Chrome, which both CI runners have.
test("a picture drawn by picture.mjs says its marks, and its close-up has a ring on the spot and leaves the picture alone", async () => {
  const dir = tempFolder("close-up-"), out = join(dir, "a.png").replaceAll("\\", "/"), html = "<b style=\"position:absolute;left:20px;top:20px\">Send</b>";
  await writeFile(join(dir, "spec.mjs"), `export default ${JSON.stringify({ title: "One", rows: [[{ html, w: 300, h: 100, cap: "After: it moved", marks: [[1, 20, 20, 40, 20]] }]], legend: ["Send moved."] })};`);
  await rm((await drawPicture(join(dir, "spec.mjs"), out)).check);
  const bytes = await readFile(out), { marks: [{ box: [x, y, w, h] }] } = noteIn(bytes), spot = { x: Math.round(x + w / 2), y: Math.round(y + h / 2) }, of = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  const found = await closeUps({ folder: join(dir, "cut"), pins: [{ id: "p", files: [join(dir, "gone.png"), out], ...spot, of }, { id: "q", files: [join(dir, "gone.png")], ...spot, of }] }, launchChrome);
  assert.deepEqual([Object.keys(found), found.p.panel, found.p.mark], [["p"], "After: It moved", { n: "", says: "Send moved.", inside: true }]);
  const { width, height, data } = decodePng(await readFile(found.p.closeUp)), [left, top, wide, high] = cropAt(spot, of), step = data.length / (width * height), i = ((spot.y - top) * width + spot.x - left) * step;
  assert.deepEqual([width, height, [...data.subarray(i, i + 3)]], [wide, high, [0xff, 0x47, 0x13]]);
  assert.ok(bytes.equals(await readFile(out)));
  const none = await closeUps({ folder: join(dir, "cut"), pins: [{ id: "r", files: [out], ...spot, of }] }, async () => { throw new Error("no browser"); });
  assert.deepEqual([none.r.mark.says, none.r.closeUp], ["Send moved.", undefined]);
  const half = { x: spot.x / 2, y: spot.y / 2, of: of.map((side) => side / 2) }, late = await closeUps({ folder: join(dir, "cut"), pins: [{ id: "s", files: [out], ...half }] }, () => new Promise(() => {}), 20);
  assert.deepEqual(late, { s: found.p.closeUp && { panel: "After: It moved", mark: { n: "", says: "Send moved.", inside: true } } }, "drawn twice as large since, and with a browser that never comes up");
});
