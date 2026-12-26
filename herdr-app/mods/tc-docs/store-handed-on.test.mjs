// Run: node --test herdr-app/mods/tc-docs/store-handed-on.test.mjs
// What a copy of the panel hands on to the next one (shared/carry-on.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, nested } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const PLANS = "/fake/home/.claude/plans",
  settle = () => new Promise((done) => setImmediate(done));

// First in this file, since a page's store is made once, with these names set or not.
test("what changed in the open doc is worked out before the draw that shows it", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "TC_STORE_CODE", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  Object.assign(globalThis, { TC_CARRIES_ON: true, TC_STORE_CODE: "a" });
  const file = { text: "# A\n\nFirst line.\n\nSecond line.\n", at: 1.7e12 };
  host.reset({
    appHome: tempFolder("worked-out-"),
    window: { platform: "macos", visible: true },
    readTextFile: async (path) => (path === `${PLANS}/a.md` ? file.text : null),
    exec: async () => ({ code: 0, stdout: `${file.at} ${file.text.length} ${PLANS}/a.md`, stderr: "" }),
  });
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    { markOpened, markRead, marks, marksReady } = await import("./store.js"),
    cx = {
      new: (View, props) => nested(View, props, cx),
      bind_keys() {},
      notify() {},
      theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
      sleep: () => Promise.resolve(),
      spawn: (work) => void work(cx),
      focus_handle: () => ({ focus() {} }),
      timer: { every() {}, after() {} },
    },
    page = new Docs();
  page.init(null, cx);
  await page.load(cx);
  page.show(page.docs[0].key, cx);
  markOpened(page.doc());
  markRead(page.doc());
  Object.assign(file, { text: file.text.replace("Second", "A longer second"), at: file.at + 60_000 });
  await page.load(cx);

  const kept = globalThis.tcCarriesOn.get("docs.marks").ref.deref();
  assert.equal(kept.get(page.doc().blocks)?.marks.parts, 1);

  // The bar with the arrows between changes tells by the list itself that it's still the same, so a slower page doesn't bring another.
  kept.delete(page.doc().blocks);
  // What a draw finds before then is without the words that were there.
  let first = null;
  const seen = [],
    ready = async () => {
      await marksReady(page.doc(), async () => (first ??= marks(page.doc())));
      seen.push(marks(page.doc()));
    };
  await Promise.all([ready(), ready()]);
  assert.equal(first.was, undefined);
  assert.ok(seen[0].was);
  assert.equal(seen[1], seen[0]);
});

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
