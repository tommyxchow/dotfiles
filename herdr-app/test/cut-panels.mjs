// Loads every panel of a folder bundle-mods.mjs wrote, and fails when one doesn't come out whole: node herdr-app/test/cut-panels.mjs <folder>
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadMod } from "./fake-host.mjs";

const from = process.argv[2],
  panels = readdirSync(from).filter((name) => existsSync(join(from, name, "main.js")));
// Reads between pieces count against Herdr's roughly 500 ms limit for loading a panel.
const batches = [];
let reading = false;
let broken;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("./.pieces/")) {
      if (!reading) {
        reading = true;
        batches.push([]);
        queueMicrotask(() => (reading = false));
      }
      batches.at(-1).push(specifier.slice("./.pieces/".length));
      if (specifier === broken) throw new Error("missing piece");
    }
    return next(specifier, context);
  },
});
let cut = 0;
for (const panel of panels) {
  batches.length = 0;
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
  assert.deepEqual(batches, [its.names], `${panel} starts all its reads together`);
  batches.length = 0;
  // The next copy calls the same pieces, and has everything of its own.
  const read = new Map(globalThis.tcPieces.made),
    next = await import(`${main}?again`);
  assert.notEqual(next.default, one.default, panel);
  assert.deepEqual(batches, [], `${panel} reuses every piece on a reload`);
  for (const name of its.names)
    assert.equal(globalThis.tcPieces.made.get(name), read.get(name), `${panel} read ${name} again`);
  // If read-ahead stopped partway through an update, a miss mustn't reload the whole panel.
  const missing = its.names.filter((_, i) => i % 2 === 1);
  for (const name of missing) globalThis.tcPieces.made.delete(name);
  await import(`${main}?partial`);
  assert.deepEqual(batches, missing.length ? [missing] : [], `${panel} reads only the missing pieces`);
  for (const name of missing) assert.equal(globalThis.tcPieces.made.get(name), read.get(name), name);

  // Even one failed import must leave every other piece available for the next attempt.
  for (const name of its.names) globalThis.tcPieces.made.delete(name);
  const last = its.names.at(-1);
  broken = `./.pieces/${last}`;
  await assert.rejects(import(`${main}?broken`), /missing piece/);
  broken = undefined;
  batches.length = 0;
  await import(`${main}?fixed`);
  assert.deepEqual(batches, [[last]], `${panel} retries only the broken piece`);

  if (panel === "tc-docs" && process.argv[3]) {
    // Leave about 200 ms of the load budget for everything else. Reading between pieces used it up.
    const dir = join(process.argv[3], panel);
    cpSync(join(from, panel), dir, { recursive: true });
    copyFileSync(new URL("../mods/tc-docs/mod.json", import.meta.url), join(dir, "mod.json"));
    const file = join(dir, ".pieces", last),
      text = readFileSync(file, "utf8"),
      start = "export default function ($theirs, $ours) {";
    assert.ok(text.startsWith(start));
    writeFileSync(
      file,
      text.replace(start, `${start}\n{ const start = Date.now(); while (Date.now() - start < 300) {} }`),
    );
    execFileSync("herdr-app", ["check", dir], { env: { ...process.env, HERDR_APP_HOME: process.argv[3] } });
  }
}
assert.ok(cut >= 8, `${cut} panels are in pieces`);
process.exit(0);
