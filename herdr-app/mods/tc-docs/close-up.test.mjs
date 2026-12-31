import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { launchChrome } from "../../../plugins/tc/skills/uat/walk.mjs";
import { drawPicture } from "../../../plugins/tc/skills/uat/picture.mjs";
import { decodePng } from "../../settle.mjs";
import { picture } from "../../stress.mjs";
import { ownTemp } from "../../test/temp-folder.mjs";
import { closeUps, cropAt, cropOf, inArea, scaleOf, nearest, noteIn } from "./close-up.mjs";
import { idNow } from "./picture-id.mjs";

test("a spot is named by the panel it's in, and by that panel's nearest mark", () => {
  const note = {
    panels: [
      { cap: "Before", box: [0, 0, 100, 100] },
      { cap: "After", box: [200, 0, 100, 100] },
    ],
    marks: [
      { n: "1", says: "Send", box: [10, 10, 80, 80] },
      { n: "2", says: "", box: [20, 20, 10, 10] },
    ],
  };
  assert.deepEqual(
    nearest(note, { x: 25, y: 25 }),
    { panel: "Before", mark: { n: "2", says: "", inside: true } },
    "the smaller of two around it",
  );
  assert.deepEqual(nearest(note, { x: 95, y: 50 }).mark, { n: "1", says: "Send", inside: false });
  assert.deepEqual(
    [nearest(note, { x: 210, y: 5 }), nearest(note, { x: 150, y: 5 }), nearest(null, { x: 1, y: 1 })],
    [{ panel: "After" }, {}, {}],
  );
});

// Opens a real headless Chrome, which both CI runners have.
test("a picture drawn by picture.mjs says its marks, and its close-up has a ring on the spot and leaves the picture alone", async () => {
  const dir = ownTemp("close-up-"),
    out = join(dir, "a.png").replaceAll("\\", "/"),
    html = '<b style="position:absolute;left:20px;top:20px">Send</b>';
  await writeFile(
    join(dir, "spec.mjs"),
    `export default ${JSON.stringify({ title: "One", rows: [[{ html, w: 300, h: 100, cap: "After: it moved", marks: [[1, 20, 20, 40, 20]] }]], legend: ["Send moved."] })};`,
  );
  for (const check of (await drawPicture(join(dir, "spec.mjs"), out)).checks) await rm(check);
  const bytes = await readFile(out),
    {
      marks: [
        {
          box: [x, y, w, h],
        },
      ],
    } = noteIn(bytes),
    spot = { x: Math.round(x + w / 2), y: Math.round(y + h / 2) },
    of = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  const found = await closeUps(
    {
      folder: join(dir, "cut"),
      pins: [
        { id: "p", files: [join(dir, "gone.png"), out], ...spot, of },
        { id: "q", files: [join(dir, "gone.png")], ...spot, of },
      ],
    },
    launchChrome,
  );
  assert.deepEqual(
    [Object.keys(found), found.p.panel, found.p.mark],
    [["p"], "After: It moved", { n: "", says: "Send moved.", inside: true }],
  );
  const { width, height, data } = decodePng(await readFile(found.p.closeUp)),
    [left, top, wide, high] = cropAt(spot, of),
    step = data.length / (width * height),
    i = ((spot.y - top) * width + spot.x - left) * step;
  assert.deepEqual([width, height, [...data.subarray(i, i + 3)]], [wide, high, [0xff, 0x47, 0x13]]);
  assert.ok(bytes.equals(await readFile(out)));
  // One the cutter leaves to a browser: the same picture with a color in it that's see-through, which none of it is.
  const other = join(dir, "other.png"),
    clear = Buffer.from("0000000674524e5300010002000300000000", "hex");
  await writeFile(other, Buffer.concat([bytes.subarray(0, 33), clear, bytes.subarray(33)]));
  const byChrome = await closeUps(
      { folder: join(dir, "cut"), pins: [{ id: "c", files: [other], ...spot, of }] },
      launchChrome,
    ),
    own = decodePng(await readFile(byChrome.c.closeUp));
  assert.deepEqual([own.width, own.height], [width, height]);
  let off = 0;
  for (let at = 0; at < data.length; at++) off += Math.abs(data[at] - own.data[at]);
  assert.ok(off / data.length < 0.5, `cut by us it looks as Chrome cuts it: ${off / data.length} a color`);
  const none = await closeUps(
    { folder: join(dir, "cut"), pins: [{ id: "r", files: [other], ...spot, of }] },
    async () => {
      throw new Error("no browser");
    },
  );
  assert.deepEqual([none.r.mark.says, none.r.closeUp], ["Send moved.", undefined]);
  const half = { x: spot.x / 2, y: spot.y / 2, of: of.map((side) => side / 2) },
    late = await closeUps(
      { folder: join(dir, "cut"), pins: [{ id: "s", files: [other], ...half }] },
      () => new Promise(() => {}),
      20,
    );
  assert.deepEqual(
    late,
    { s: found.p.closeUp && { panel: "After: It moved", mark: { n: "", says: "Send moved.", inside: true } } },
    "drawn twice as large since, and with a browser that never comes up",
  );
});

test("an area's crop has all of it with a little room, and says the marks in it, or the nearest", () => {
  assert.deepEqual(cropOf([1000, 400, 1700, 700], [2000, 1000]), [930, 317, 840, 467]);
  assert.deepEqual(cropOf([0, 0, 20, 20], [2000, 1000]), [0, 0, 700, 467]);
  assert.deepEqual(cropOf([0, 0, 200, 90], [200, 90]), [0, 0, 200, 90]);
  const note = {
    panels: [
      { cap: "Before", box: [0, 0, 100, 100] },
      { cap: "After", box: [200, 0, 100, 100] },
    ],
    marks: [
      { n: "1", says: "Send", box: [10, 10, 40, 40] },
      { n: "2", says: "Far", box: [70, 70, 20, 20] },
    ],
  };
  assert.deepEqual(inArea(note, [5, 5, 60, 60]), { panels: ["Before"], marks: [{ n: "1", says: "Send" }] });
  assert.deepEqual(inArea(note, [0, 0, 300, 100]).marks.length, 2);
  assert.deepEqual(inArea(note, [0, 0, 300, 100]).panels, ["Before", "After"]);
  assert.deepEqual(inArea(note, [60, 92, 70, 98]), {
    panels: ["Before"],
    marks: [],
    mark: { n: "2", says: "Far", inside: false },
  });
  assert.deepEqual(inArea(null, [0, 0, 1, 1]), {});
  assert.deepEqual([scaleOf(840, 560), scaleOf(3136, 28)], [1, 0.5]);
  const [wide, high] = [3536, 2357].map((long) => Math.ceil(Math.round(long * scaleOf(3536, 2357)) / 28));
  assert.ok(wide * high <= 1568 && wide * high > 1450, "both limits, and no smaller than they ask");
});

test("an area is cut out with its line around it, and one bigger than a session sees is cut that small", async () => {
  const dir = ownTemp("close-up-area-"),
    out = join(dir, "a.png"),
    browser = await launchChrome({ width: 400, height: 400 }),
    { cdp } = await browser.newPage();
  await cdp.evaluate("document.documentElement.innerHTML = '<body style=\"margin:0;background:#00f\">'", 30000);
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 2400,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await writeFile(
    out,
    Buffer.from((await cdp.send("Page.captureScreenshot", { format: "png" }, 30000)).data, "base64"),
  );
  cdp.close();
  await browser.close();
  const pin = (id, area, shape) => ({ id, files: [out], area, shape, of: [2400, 1000] });
  const ink = [[1010, 450, 4, 1190, 450, 4]],
    other = join(dir, "other.png"), // One the cutter leaves to a browser, as in the test above.
    bytes = await readFile(out);
  await writeFile(
    other,
    Buffer.concat([
      bytes.subarray(0, 33),
      Buffer.from("0000000674524e5300010002000300000000", "hex"),
      bytes.subarray(33),
    ]),
  );
  const found = await closeUps(
    {
      folder: join(dir, "cut"),
      pins: [
        pin("p", [1000, 400, 1200, 500], "box"),
        pin("q", [100, 100, 2300, 900], "circle"),
        pin("r", [0, 0, 2400, 1000], "box"),
        { ...pin("i", [1006, 446, 1194, 454], "ink"), ink },
        { ...pin("j", [1006, 446, 1194, 454], "ink"), ink, files: [other] },
      ],
    },
    launchChrome,
  );
  for (const { closeUp, crop, panels } of [found.i, found.j]) {
    const { width, height, data } = decodePng(await readFile(closeUp)),
      near = (x, y) => [
        ...data.subarray(((y - crop[1]) * width + x - crop[0]) * (data.length / (width * height))).subarray(0, 3),
      ],
      apart = (one, two) => Math.max(...one.map((n, i) => Math.abs(n - two[i])));
    assert.ok(apart(near(1100, 450), [0xf0, 0x26, 0x2e]) < 3, "the ink is on it, in red");
    assert.ok(apart(near(1100, 455), [255, 255, 255]) < 80, "with a light edge");
    assert.deepEqual(near(1100, 462), [0, 0, 255], "and what's in it isn't covered");
    assert.equal(panels, undefined);
  }
  const { width, height, data } = decodePng(await readFile(found.p.closeUp)),
    [left, top] = found.p.crop,
    at = (x, y) => [...data.subarray(((y - top) * width + x - left) * (data.length / (width * height))).subarray(0, 3)];
  assert.deepEqual([width, height, found.p.size, found.p.crop], [840, 560, [840, 560], [680, 170, 1520, 730]]);
  assert.deepEqual(
    [at(996, 450), at(1000, 450), at(1199, 450), at(1203, 450)],
    [
      [0xff, 0x47, 0x13],
      [0, 0, 255],
      [0, 0, 255],
      [0xff, 0x47, 0x13],
    ],
    "nothing in it is covered",
  );
  const all = decodePng(await readFile(found.r.closeUp)),
    middle = Math.floor(all.height / 2) * all.width * (all.data.length / (all.width * all.height));
  assert.deepEqual([...all.data.subarray(middle).subarray(0, 3)], [0xff, 0x47, 0x13], "inside where the picture ends");
  assert.deepEqual(
    [found.q.size, found.q.crop],
    [
      [1568, 653],
      [0, 0, 2400, 1000],
    ],
  );
});

test("a pin on the page's own copy is cut from the picture itself while that's the same file, and from the copy once it was saved again", async () => {
  const dir = ownTemp("close-up-").replaceAll("\\", "/"),
    file = `${dir}/a.png`;
  await writeFile(file, picture(1600, 900, 1));
  const copy = `${dir}/${await idNow(file)}-800.png`,
    pin = { id: "p", files: [copy, file], x: 800, y: 450, of: [1600, 900] },
    cut = async () => (await closeUps({ folder: `${dir}/cut`, pins: [pin] })).p;
  // No copy is there, so only the picture can be what's cut.
  const same = await cut();
  assert.equal(same.changed, false);
  assert.ok(same.closeUp);
  // Packed since, which makes it shorter and keeps its time.
  const { atime, mtime } = await stat(file);
  await writeFile(file, Buffer.concat([await readFile(file), Buffer.alloc(9)]));
  await utimes(file, atime, mtime);
  assert.equal((await cut()).changed, false);
  await writeFile(copy, picture(800, 450, 1));
  await writeFile(file, "another picture");
  const other = await cut();
  assert.equal(other.changed, true);
  assert.ok(other.closeUp, "the copy still shows what was marked");
  await Promise.all([rm(copy), rm(file)]);
  assert.equal((await cut()).changed, true, "with neither there it's not the same picture");
});
