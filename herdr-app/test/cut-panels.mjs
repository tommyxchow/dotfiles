// Loads every panel of a folder bundle-mods.mjs wrote, and fails when one doesn't come out whole: run-js herdr-app/test/cut-panels.mjs <folder>
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadMod } from "./fake-host.mjs";

const from = process.argv[2],
  panels = readdirSync(from).filter((name) => existsSync(join(from, name, "main.js")));
let cut = 0;
for (const panel of panels) {
  const main = pathToFileURL(join(from, panel, "main.js")).href,
    whole = await loadMod(`${panel}/main.js`),
    one = await import(main);
  assert.deepEqual(Object.keys(one).sort(), Object.keys(whole).sort(), panel);
  assert.equal(typeof one.default, "function", panel);
  assert.deepEqual(
    Object.getOwnPropertyNames(one.default.prototype),
    Object.getOwnPropertyNames(whole.default.prototype),
    panel,
  );
  const its = globalThis.tcPieces?.of[panel];
  if (!its) continue;
  cut++;
  // The next copy calls the same pieces, and has everything of its own.
  const read = new Map(globalThis.tcPieces.made),
    next = await import(`${main}?again`);
  assert.notEqual(next.default, one.default, panel);
  for (const name of its.names)
    assert.equal(globalThis.tcPieces.made.get(name), read.get(name), `${panel} read ${name} again`);
}
assert.ok(cut >= 8, `${cut} panels are in pieces`);
process.exit(0);
