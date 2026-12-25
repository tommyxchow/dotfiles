import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { launchChrome } from "../../../plugins/tc/skills/uat/walk.mjs";
import { ownTemp, tempFolder } from "../../test/temp-folder.mjs";
import { smaller } from "./small-picture.mjs";

test("a PNG is made small with no browser, and one too big to open is left to the Inbox", async () => {
  const dir = tempFolder("small-png-"),
    at = (name) => join(dir, name),
    noBrowser = () => assert.fail("it opened a browser");
  // One gray pixel, and the same file saying it's 16,000 across and down.
  const dot = Buffer.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108000000003a7e9b550000000a49444154789c636800000082008177cd72b60000000049454e44ae426082",
    "hex",
  );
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

// The system's own programs do a photo. The browser gets what they couldn't, which here is nothing.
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
  ).catch(() => {});
  // Linux, where Herdr isn't used and only these tests run, has no such program, so there the browser gets all of them.
  const bySystem = ["win32", "darwin"].includes(process.platform);
  assert.equal(existsSync(at("one-small.png")), bySystem);
  if (bySystem) {
    const bytes = await readFile(at("one-small.png"));
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [12, 12]);
  }
  assert.deepEqual([existsSync(at("broken-small.png")), left], [false, 1]);
  assert.deepEqual((await readdir(dir)).sort(), [
    "broken.jpg",
    "held-small.png",
    "held.bmp",
    ...(bySystem ? ["one-small.png"] : []),
    "one.bmp",
  ]); // Nothing half made is left.
});
