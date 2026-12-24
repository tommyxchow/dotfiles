// What a page does while nothing has been read yet. It has a file of its own since the tests in one share what store.js has read.
// Run: node --test herdr-app/mods/tc-docs/first-read.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const PLANS = "/fake/home/.claude/plans";
const settle = () => new Promise((resolve) => setImmediate(resolve));
const cx = {
  notify() {},
  spawn: (fn) => void fn(cx),
  sleep: settle, // It lets the other page go on.
  focus_handle: () => ({ focus() {}, is_focused: () => false }),
  timer: { every() {}, after() {} },
};

test("a page that opens while the docs are first read goes to your place as they land", async () => {
  const docs = { "report.md": "# The report\n\nWords.\n", "asks.md": "# Pick a font\n\nWords.\n" },
    come = [],
    went = [];
  host.reset({
    appHome: tempFolder("first-read-"),
    window: { platform: "macos", visible: true },
    focused: { pane: "p1", tab: "tab1" },
    panes: [{ pane: "p1", mod: "tc-docs", tab: "tab1" }],
    readTextFile: async (path) => docs[path.slice(PLANS.length + 1)] ?? null,
    exec: async () => {
      await new Promise((done) => come.push(done));
      const stdout = Object.keys(docs)
        .map((name) => `${Date.now()} 9 ${PLANS}/${name}`)
        .join("\n");
      return { code: 0, stdout, stderr: "" };
    },
  });
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    [first, second] = [new Docs(), new Docs()];
  first.init(null, cx);
  await new Promise((done) => setTimeout(done, 600)); // Past the moment in which pages share one read.
  second.resume = (doc) => went.push([doc.title, come.length]);
  second.init(null, cx);
  second.active = "~/.claude/plans/report.md";
  await settle();
  come[0]();
  for (const until = performance.now() + 4000; !went.length && performance.now() < until;) await settle();
  assert.deepEqual(went[0], ["The report", 1]); // Before its own read of them starts.
});

test("with more docs than Herdr lets a panel ask for at once, all are read", async () => {
  const names = Array.from({ length: 300 }, (_, i) => `d${i}.md`);
  let asked = 0,
    most = 0;
  host.reset({
    appHome: tempFolder("first-read-"),
    window: { platform: "macos", visible: true },
    readTextFile: async (path) => {
      if (!path.startsWith(PLANS)) return null;
      most = Math.max(most, ++asked);
      await settle();
      asked--;
      return `# ${path}\n`;
    },
    exec: async () => ({
      code: 0,
      stdout: names.map((name) => `${Date.now()} 9 ${PLANS}/${name}`).join("\n"),
      stderr: "",
    }),
  });
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    page = new Docs();
  page.init(null, cx);
  for (const until = performance.now() + 9000; page.docs?.length !== 300 && performance.now() < until;) await settle();
  assert.equal(page.docs?.length, 300);
  assert.ok(most > 10 && most <= 101, `${most} at once`);
});

test("a page on newly saved code lets go of the docs the code before it held, and no other page of its own does", async () => {
  host.reset({
    appHome: tempFolder("first-read-"),
    window: { platform: "macos", visible: true },
    readTextFile: async (path) => (path.startsWith(PLANS) ? "# One\n" : null),
    exec: async () => ({ code: 0, stdout: `${Date.now()} 9 ${PLANS}/one.md`, stderr: "" }),
  });
  await loadMod("tc-docs/main.js"); // So the loader knows what `herdr` is.
  const [old, now] = [await import("./store.js?before"), await import("./store.js?after")];
  old.takeOverDocs();
  await old.loadDocs(cx);
  old.takeOverDocs();
  assert.equal(old.lastDocs().length, 1);
  now.takeOverDocs();
  assert.equal(old.lastDocs(), null);
  await now.loadDocs(cx);
  assert.equal(now.lastDocs().length, 1);
});

test("a load of the old code still under way neither fills it again nor tells the others of a shorter list", async () => {
  const texts = Array.from({ length: 20 }, (_, i) => `# Doc ${i}\n\nVerdict: needs you: pick ${i}\n`),
    saved = texts.map(() => 1_700_000_000_000);
  let file = null,
    list = null;
  host.reset({
    appHome: tempFolder("first-read-"),
    window: { platform: "macos", visible: true },
    readTextFile: async (path) => {
      if (!path.startsWith(PLANS)) return null;
      const i = Number(/d(\d+)\.md/.exec(path)[1]);
      if (i === 3) await file;
      return texts[i];
    },
    exec: async () => {
      await list;
      const stdout = texts.map((text, i) => `${saved[i]} ${text.length} ${PLANS}/d${i}.md`).join("\n");
      return { code: 0, stdout, stderr: "" };
    },
  });
  await loadMod("tc-docs/main.js");
  const told = () => ["tc.docs.needs", "tc.docs.list"].map((key) => host.state.shared[key]?.length);
  for (const waits of ["file", "list"]) {
    const [old, now] = [await import(`./store.js?old-${waits}`), await import(`./store.js?now-${waits}`)];
    old.takeOverDocs();
    await old.loadDocs(settle);
    texts[3] += "\nMore.\n";
    saved[3] += 60_000;
    let go;
    const held = new Promise((done) => (go = done));
    if (waits === "file") file = held;
    else list = held;
    old.loadDocs(settle);
    for (let i = 0; i < 5; i++) await settle();
    now.takeOverDocs();
    file = list = null;
    await now.loadDocs(settle);
    assert.deepEqual(told(), [20, 20]);
    go();
    for (let i = 0; i < 60; i++) await settle();
    assert.deepEqual(told(), [20, 20], `the old one waited for a ${waits}`);
    assert.equal(old.lastDocs(), null);
  }
});
