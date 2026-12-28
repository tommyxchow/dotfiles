import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { launchChrome } from "../../../plugins/tc/skills/uat/walk.mjs";
import { ownTemp, tempFolder } from "../../test/temp-folder.mjs";
import { cutPng, openPng } from "../tc-docs/png.mjs";
import { busiest, bySystem, smaller } from "./small-picture.mjs";

// One gray pixel.
const dot = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108000000003a7e9b550000000a49444154789c636800000082008177cd72b60000000049454e44ae426082",
  "hex",
);
// A picture `width` by `height`, black but where `color(x, y)` says.
const painted = (width, height, color) =>
  cutPng(openPng(dot), {
    crop: [0, 0, 1, 1],
    of: 1,
    size: [width, height],
    paint: (pixels) => {
      for (let i = 0; i < width * height; i++)
        pixels.set([...(color(i % width, Math.floor(i / width)) ?? [0, 0, 0]), 255], i * 4);
    },
  });
const seen = (bytes) => {
  const png = openPng(bytes);
  let all;
  cutPng(png, {
    crop: [0, 0, png.width, png.height],
    of: png.width,
    size: [png.width, png.height],
    paint: (pixels) => (all = Buffer.from(pixels)),
  });
  return { ...png, at: (x, y) => [...all.subarray((y * png.width + x) * 4, (y * png.width + x) * 4 + 3)] };
};

test("a PNG is made small with no browser, and one too big to open is left to the Inbox", async () => {
  const dir = tempFolder("small-png-"),
    at = (name) => join(dir, name),
    noBrowser = () => assert.fail("it opened a browser");
  // One gray pixel saying it's 16,000 across and down.
  const huge = Buffer.from(dot);
  huge.writeUInt32BE(16_000, 16);
  huge.writeUInt32BE(16_000, 20);
  await writeFile(at("dot.png"), dot);
  await writeFile(at("huge.png"), huge);
  await smaller(
    [
      { from: at("huge.png"), to: at("huge-small.png"), width: 4, height: 4 },
      { from: at("dot.png"), to: at("dot-small.png"), width: 4, height: 2 },
    ],
    noBrowser,
  );
  const bytes = await readFile(at("dot-small.png"));
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20), existsSync(at("huge-small.png"))], [4, 2, false]);
});

test("a thumbnail is the busiest part of a tall or a wide picture, in its own proportions, and starts between two lines", async () => {
  const dir = tempFolder("thumb-"),
    at = (name) => join(dir, name),
    noBrowser = () => assert.fail("it opened a browser"),
    red = [255, 0, 0],
    blue = [0, 0, 255];
  // Lines of words 6 tall and 14 apart, only far down it, under a lone blue mark at its top.
  const words = (along, across) => along >= 300 && along < 420 && along % 20 < 6 && across % 4 < 2;
  await writeFile(
    at("tall.png"),
    painted(100, 500, (x, y) => (words(y, x) ? red : x < 3 && y < 3 ? blue : null)),
  );
  await writeFile(
    at("wide.png"),
    painted(500, 100, (x, y) => (words(x, y) ? red : x < 3 && y < 3 ? blue : null)),
  );
  await smaller(
    ["tall", "wide"].map((name) => ({
      from: at(`${name}.png`),
      to: at(`${name}-thumb.png`),
      width: 100,
      height: 100,
      part: true,
    })),
    noBrowser,
  );
  for (const name of ["tall", "wide"]) {
    const it = seen(await readFile(at(`${name}-thumb.png`))),
      lit = (along) => Array.from({ length: 100 }, (_, i) => (name === "tall" ? it.at(i, along) : it.at(along, i)));
    const rows = Array.from({ length: 100 }, (_, i) => lit(i).some(([r]) => r > 200));
    assert.deepEqual([it.width, it.height], [100, 100], name);
    assert.ok(rows.filter(Boolean).length >= 5 * 6, `${name}: it has the words`);
    assert.ok(!rows[0] && !rows[99], `${name}: no line of words is cut at its edge`);
  }
});

test("a thumbnail starts where its picture does, with the heading there, unless that part has far less in it", async () => {
  const at = join(tempFolder("thumb-top-"), "page.png"),
    red = [255, 0, 0];
  // A heading alone at the top, then lines close together down to the end.
  const page = (x, y) => (y >= 4 && y < 12 ? x % 4 < 2 && x < 60 : y >= 30 && y % 10 < 5 && x % 4 < 2) && red;
  await writeFile(
    at,
    painted(100, 400, (x, y) => page(x, y) || null),
  );
  const [, top] = busiest(openPng(await readFile(at)), { width: 100, height: 100 });
  assert.equal(top, 0);
});

// Opens a real headless Chrome, which both CI runners have.
test("a small copy is the size it's asked for, and one that can't be read leaves the others be", async () => {
  const dir = ownTemp("small-picture-"),
    at = (name) => join(dir, name);
  await writeFile(
    at("big.svg"),
    '<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="1000"><rect width="2000" height="1000" fill="red"/></svg>',
  );
  await smaller(
    [
      { from: at("gone.png"), to: at("gone-small.png"), width: 10, height: 10 },
      { from: at("big.svg"), to: at("small.png"), width: 480, height: 240 },
    ],
    launchChrome,
    60_000,
  );
  const bytes = await readFile(at("small.png"));
  assert.deepEqual(
    [bytes.readUInt32BE(16), bytes.readUInt32BE(20), existsSync(at("gone-small.png"))],
    [480, 240, false],
  );
});

// The system's own programs do a photo. The browser gets the broken and unwritable ones.
test("a photo is made small by the system itself, and one that isn't a photo is left for the browser", async () => {
  const dir = ownTemp("small photo's, "),
    at = (name) => join(dir, name),
    side = 60;
  const bmp = Buffer.alloc(54 + side * side * 4, 0x80);
  bmp.fill(0, 0, 54);
  bmp.write("BM");
  bmp.writeUInt32LE(bmp.length, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(side, 18);
  bmp.writeInt32LE(side, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(32, 28);
  await writeFile(at("one.bmp"), bmp);
  await writeFile(at("held.bmp"), bmp);
  await mkdir(at("held-small.png")); // Nothing can be put in its place, like one another program has open.
  await writeFile(at("broken.jpg"), "not a picture");
  const systemLimit = 60_000;
  let left = 0;
  await smaller(
    [
      { from: at("broken.jpg"), to: at("broken-small.png"), width: 12, height: 12 },
      { from: at("held.bmp"), to: at("held-small.png"), width: 12, height: 12 },
      { from: at("one.bmp"), to: at("one-small.png"), width: 12, height: 12 },
    ],
    () => {
      left++;
      throw new Error("no browser here");
    },
    systemLimit + 14_000, // The outer timer starts before Windows even launches PowerShell.
    (pictures) => bySystem(pictures, { limit: systemLimit }),
  );
  // Linux, where Herdr isn't used and only these tests run, has no such program, so there the browser gets all of them.
  const hasOne = ["win32", "darwin"].includes(process.platform);
  assert.equal(existsSync(at("one-small.png")), hasOne);
  if (hasOne) {
    const bytes = await readFile(at("one-small.png"));
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [12, 12]);
  }
  assert.deepEqual([existsSync(at("broken-small.png")), left], [false, 1]);
  assert.deepEqual((await readdir(dir)).sort(), [
    "broken.jpg",
    "held-small.png",
    "held.bmp",
    ...(hasOne ? ["one-small.png"] : []),
    "one.bmp",
  ]); // Nothing half made is left.
});
