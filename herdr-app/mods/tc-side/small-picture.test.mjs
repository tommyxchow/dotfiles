import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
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
