import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tempFolder } from "./temp-folder.mjs";
import { known } from "../mods/tc-docs/commits.mjs";

test("project discovery combines both accounts even if one has unreadable settings", () => {
  const home = tempFolder("projects-"),
    main = join(home, ".claude.json"),
    second = join(home, ".claude2/.claude.json");
  mkdirSync(join(home, ".claude2"));
  writeFileSync(main, '{"projects":{"/a":{},"/both":{}}}');
  writeFileSync(second, '{"projects":{"/b":{},"/both":{}}}');
  const before = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  try {
    Object.assign(process.env, { HOME: home, USERPROFILE: home });
    assert.deepEqual(known().sort(), ["/a", "/b", "/both"]);
    writeFileSync(main, "{");
    assert.deepEqual(known().sort(), ["/b", "/both"]);
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
