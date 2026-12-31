// A test's stand-in programs take one copy of Node at most, however many there are.
import assert from "node:assert/strict";
import { linkSync, lstatSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { nodeAs } from "./node-as.mjs";
import { tempFolder } from "./temp-folder.mjs";

test("once Windows allows no more links to Node, one copy serves every stand-in", () => {
  const dir = tempFolder("node-as-"),
    node = join(dir, "node");
  writeFileSync(node, "node");
  // Leftover test folders held all 1,024 of them on 2026-12-30, and every stand-in was then 91 MB of its own: 63 GB in Temp.
  if (process.platform === "win32") for (let i = 1; i < 1024; i++) linkSync(node, join(dir, `left-${i}`));
  const made = ["gh", "hc", "claude"].map((name) => {
    nodeAs(join(dir, name), node);
    return lstatSync(join(dir, process.platform === "win32" ? `${name}.exe` : name), { bigint: true });
  });
  assert.ok(made.every((one) => one.isSymbolicLink() || one.ino === made[0].ino));
});
