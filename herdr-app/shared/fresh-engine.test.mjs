import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { tendEngine } = await loadMod("../shared/fresh-engine.js");

test("it says how much has piled up once, and fills the engine and reloads the sidebar only when this one is asked", async (t) => {
  const Buffer = globalThis.ArrayBuffer;
  t.after(() => (globalThis.ArrayBuffer = Buffer));
  let room = 40; // Pieces the engine still holds.
  globalThis.ArrayBuffer = class {
    constructor() {
      if (room-- <= 0) throw new Error("out of memory");
    }
  };
  const all = globalThis.tcEngine,
    disk = {},
    writes = [];
  host.reset({
    readTextFile: async (path) => disk[path.split("/").at(-1)] ?? null,
    writeTextFile: async (path, text, was) => {
      assert.equal(was, disk[path.split("/").at(-1)] ?? null, "Herdr refuses a write over what wasn't read");
      writes.push(path);
      disk[path.split("/").at(-1)] = text;
    },
  });
  const loads = all.loads;
  await tendEngine(1_001_000);
  await tendEngine(1_003_000);
  assert.deepEqual(JSON.parse(disk["panel-engine.json"]), { id: all.id, loads });
  assert.equal(writes.length, 1);

  disk["panel-engine-ask.json"] = JSON.stringify({ id: "another", at: 1_005_000 });
  await tendEngine(1_005_000);
  disk["panel-engine-ask.json"] = JSON.stringify({ id: all.id, at: 1_005_000 });
  await tendEngine(1_500_000);
  assert.equal(all.held.length, 0, "one for another engine, and one long past");

  await tendEngine(1_006_000);
  assert.equal(all.held.length, 31, "it gives some back, so the panels can draw");
  assert.match(writes.at(-1), /\/mods\/tc-side\/engine\.json$/);
  await tendEngine(1_008_000);
  assert.equal(all.held.length, 31);
  assert.equal(writes.length, 3, "it's saved again until the new engine is there");

  delete disk["panel-engine-ask.json"];
  await tendEngine(1_060_000);
  assert.equal(all.held.length, 0, "the installer gave up, so the engine isn't left full");
});
