// Run: node --test herdr-app/mods/tc-docs/store-handed-on.test.mjs
// What a copy of the panel hands on to the next one (shared/carry-on.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const PLANS = "/fake/home/.claude/plans",
  settle = () => new Promise((done) => setImmediate(done));

test("after an update the docs are there at once, one that's saved since is kept as read, and newer code reads them itself", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "TC_STORE_CODE", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  Object.assign(globalThis, { TC_CARRIES_ON: true, TC_STORE_CODE: "a" });
  const files = { "a.md": { text: "# A\n\nWords.\n", at: 1.7e12 }, "b.md": { text: "# B\n\nWords.\n", at: 1.7e12 } };
  let reads = 0;
  host.reset({
    appHome: tempFolder("handed-on-"),
    window: { platform: "macos", visible: true },
    readTextFile: async (path) => {
      const file = path.startsWith(PLANS) && files[path.slice(PLANS.length + 1)];
      if (file) reads++;
      return file ? file.text : null;
    },
    exec: async () => ({
      code: 0,
      stdout: Object.entries(files)
        .map(([name, { text, at }]) => `${at} ${text.length} ${PLANS}/${name}`)
        .join("\n"),
      stderr: "",
    }),
  });
  await loadMod("tc-docs/main.js"); // Which puts the shared files where the store finds them.
  const was = await import("./store.js?copy=1");
  for (let i = 0; i < 5; i++) await was.loadDocs(settle);

  const is = await import("./store.js?copy=2");
  assert.equal(is.lastDocs().length, 2);
  files["a.md"] = { text: "---\nx: 1\n---\n# A\n\nOther words.\n", at: 1.7e12 + 60_000 };
  const once = (await is.loadDocs(settle)).find(({ key }) => key.endsWith("a.md"));
  reads = 0;
  const again = (await is.loadDocs(settle)).find(({ key }) => key.endsWith("a.md"));
  assert.equal(again, once);
  assert.equal(reads, 0);
  assert.equal(is.linesAbove(again), 3);

  globalThis.TC_STORE_CODE = "b";
  assert.equal((await import("./store.js?copy=3")).lastDocs(), null);
});

test("a copy whose read was overtaken by another copy's has the newer list, not its own from before", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "TC_STORE_CODE", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  Object.assign(globalThis, { TC_CARRIES_ON: true, TC_STORE_CODE: "a" });
  let held = null,
    goOn = null;
  const files = { "a.md": "# A\n\nWords.\n" };
  host.reset({
    appHome: tempFolder("overtaken-"),
    window: { platform: "macos", visible: true },
    readTextFile: async (path) => (path.startsWith(PLANS) ? (files[path.slice(PLANS.length + 1)] ?? null) : null),
    exec: async () => {
      const stdout = Object.entries(files)
        .map(([name, text]) => `${1.7e12} ${text.length} ${PLANS}/${name}`)
        .join("\n");
      await held; // A slow disk, for the read that began before the save.
      return { code: 0, stdout, stderr: "" };
    },
  });
  await loadMod("tc-docs/main.js");
  const row = await import("./store.js?copy=4");
  await row.loadDocs(settle);
  const page = await import("./store.js?copy=5");
  held = new Promise((done) => (goOn = done));
  const slow = row.loadDocs(settle);
  held = null;
  files["b.md"] = "# B\n\nWords.\n";
  assert.equal((await page.loadDocs(settle)).length, 2);
  goOn();
  assert.equal((await slow).length, 2);
  assert.equal(row.lastDocs().length, 2);
});
