import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { launchChrome } from "../../../plugins/tc/skills/uat/walk.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { smaller } from "./small-picture.mjs";

// Opens a real headless Chrome, which both CI runners have.
test("a small copy is the size it's asked for, and one that can't be read leaves the others be", async () => {
  const dir = tempFolder("small-picture-"),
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
