// What a page does while nothing has been read yet. It has a file of its own since the tests in one share what store.js has read.
// Run: node --test herdr-app/mods/tc-docs/first-read.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, nested, storage, saidNow } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const PLANS = "/fake/home/.claude/plans";
const settle = () => new Promise((resolve) => setImmediate(resolve));
const cx = {
  new: (View, props) => nested(View, props, cx),
  bind_keys() {},
  notify() {},
  spawn: (fn) => void fn(cx),
  sleep: settle, // It lets the other page go on.
  focus_handle: () => ({ focus() {}, is_focused: () => false }),
  timer: { every() {}, after() {} },
};

test("a page that opens while the docs are first read looks for them once a frame, and goes to your place as they land", async (t) => {
  const docs = { "report.md": "# The report\n\nWords.\n", "asks.md": "# Pick a font\n\nWords.\n" },
    come = [],
    went = [],
    slept = [],
    its = { ...cx, sleep: (ms) => (slept.push(ms), settle()), spawn: (fn) => void fn(its) };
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
  // The second would wait for that too, 20 ms at a time, where a slow computer still works out what Activity's log says (`said` in activity-view.js).
  const { log } = first.activity;
  for (const until = performance.now() + 10_000; !log.ready && performance.now() < until;) await settle();
  assert.equal(log.ready, true);
  const { now } = Date;
  t.after(() => (Date.now = now));
  Date.now = () => now() + 600; // Past the moment in which pages share one read.
  second.resume = (doc) => went.push([doc.title, come.length]);
  second.init(null, its);
  second.active = "~/.claude/plans/report.md";
  for (let i = 0; i < 40; i++) await settle();
  assert.deepEqual([slept.length > 20, ...new Set(slept.slice(5))], [true, 16], "and not at each millisecond");
  come[0]();
  for (const until = performance.now() + 4000; !went.length && performance.now() < until;) await settle();
  assert.deepEqual(went[0], ["The report", 1]); // Before its own read of them starts.
});

test("after a reload every tab that was open is there from the first draw, in its place and by its name, before any other doc is read", async () => {
  const names = { "one.md": "Report: The first one", "two.md": "The second", "three.md": "The third" },
    path = (name) => `${PLANS}/${name}`,
    key = (name) => `~/.claude/plans/${name}`;
  let list;
  host.reset({
    appHome: tempFolder("first-read-"),
    window: { platform: "macos", visible: true },
    focused: { pane: "p1", tab: "tab1" },
    panes: [{ pane: "p1", mod: "tc-docs", tab: "tab1" }],
    shared: { "tc.docs.list": Object.entries(names).map(([name, title]) => ({ path: path(name), title, at: 1 })) },
    localStorage: { open: JSON.stringify(Object.keys(names).map(key)), active: key("two.md") },
    readTextFile: async (of) => (of === path("two.md") ? "# The second\n\nWords.\n" : null),
    exec: async () => {
      await new Promise((done) => (list = done));
      return {
        code: 0,
        stdout: Object.keys(names)
          .map((name) => `${Date.now()} 9 ${path(name)}`)
          .join("\n"),
        stderr: "",
      };
    },
  });
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    page = new Docs(),
    tabs = () => page.bar().docs.map(({ name, title, on }) => [name, title, on]);
  page.init(null, cx);
  Object.assign(page, { at: "tab1", me: "p1", docs: null, early: null }); // The other tests here have read some.
  const all = (on) => [
    ["The first one", "Report: The first one", false],
    ["The second", "The second", on],
    ["The third", "The third", false],
  ];
  assert.deepEqual(tabs(), all(false), "at the first draw");
  page.early = [{ key: key("two.md"), path: path("two.md"), title: "The second", hash: "a", blocks: [] }];
  assert.deepEqual(
    page.tabbed().map((doc) => doc.title),
    Object.values(names),
    "and once the one that's up is read",
  );
  while (!list) await settle();
  list();
  page.docs = [];
  assert.deepEqual(tabs(), [], "a doc that's gone since loses its tab once the list says so");
});

test("the row over a page has every open tab while nothing is read, whatever it had before", async () => {
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    { barIn } = await loadMod("../shared/page-bar.js"),
    key = (name) => `~/.claude/plans/${name}`,
    names = ["one.md", "two.md"];
  for (const had of [null, [], [{ key: key("one.md"), name: "one.md", title: "one.md", on: true }]]) {
    host.reset({
      appHome: tempFolder("first-read-"),
      window: { platform: "macos", visible: true },
      focused: { pane: "p1", tab: "tab1" },
      panes: [{ pane: "p1", mod: "tc-docs", tab: "tab1" }],
      shared: {
        "tc.docs.list": names.map((name) => ({ path: `${PLANS}/${name}`, title: name, at: 1 })),
        ...(had && { "tc.docs.bar": { p1: { page: "docs", docs: had, tools: { find: false } } } }),
      },
      localStorage: { open: JSON.stringify(names.map(key)), active: key("two.md") },
      readTextFile: async () => null,
      exec: () => new Promise(() => {}),
    });
    const page = new Docs();
    page.init(null, cx);
    Object.assign(page, { me: "p1", at: "tab1", width: 1000, docs: null, early: null, active: key("two.md") });
    page.sayBar();
    const bar = barIn("p1");
    assert.deepEqual(
      [bar.docs.map((doc) => [doc.name, doc.on]), bar.reading],
      [
        [
          ["one.md", false],
          ["two.md", true],
        ],
        true,
      ],
    );
    if (had) assert.deepEqual(bar.tools, { find: false }, "with the tools it had");
  }
});

test("a page that waits for another panel to read the docs does what was pressed meanwhile with its own list of open docs", async () => {
  const names = ["one.md", "two.md", "three.md"],
    key = (name) => `~/.claude/plans/${name}`,
    mine = storage({ open: JSON.stringify(names.map(key)), active: key("two.md") }),
    theirs = storage({});
  let list;
  const state = {
    appHome: tempFolder("first-read-"),
    window: { platform: "macos", visible: true },
    readTextFile: async (path) => (path.startsWith(PLANS) ? `# ${path.slice(PLANS.length + 1)}\n\nWords.\n` : null),
    exec: async () => {
      await new Promise((done) => (list = done));
      return { code: 0, stdout: names.map((name) => `${Date.now()} 9 ${PLANS}/${name}`).join("\n"), stderr: "" };
    },
  };
  host.reset(state);
  const { loadDocs } = await loadMod("tc-docs/store.js");
  globalThis.localStorage = theirs;
  let there = false;
  const waits = loadDocs(settle, { opens: true }).then(() => (there = true));
  while (!list) await settle();
  // A page that asks a while later waits with its own pauses alone, so what it does next is in its own turn.
  const pauses = [],
    said = [],
    asked = loadDocs(() => new Promise((done) => pauses.push(done)), { meanwhile: (docs) => said.push(docs.length) });
  await settle();
  list();
  await waits;
  for (let i = 0; i < 5; i++) await settle();
  assert.deepEqual([there, said, pauses.length], [true, [], 1], "it isn't woken in the turn of the one that read");
  assert.ok(
    host.ran.some(([command]) => command === "tc-docs.listed"),
    "but by a command of Herdr's",
  );
  globalThis.localStorage = mine;
  pauses.shift()();
  await settle();
  assert.deepEqual(said, [3]);
  void asked;
});

test("a doc asked for while the docs are first read is up at the first draw they bring, not the list under it", async () => {
  const path = `${PLANS}/report.md`;
  for (const [how, ask] of [
    ["a press elsewhere", () => (saidNow["tc.docs.open"] = { path, pane: "p1", at: Date.now() + 1 })],
    ["a command", () => host.command(`tc-docs.press=open=${path}`)],
  ]) {
    let list;
    host.reset({
      appHome: tempFolder("first-read-"),
      window: { platform: "macos", visible: true },
      readTextFile: async (path) => (path.startsWith(PLANS) ? "# The report\n\nWords.\n" : null),
      exec: async () => {
        await new Promise((done) => (list = done));
        return { code: 0, stdout: `${Date.now()} 9 ${path}`, stderr: "" };
      },
    });
    const { default: Docs } = await loadMod("tc-docs/main.js"),
      page = new Docs(),
      drawn = [],
      did = [];
    let wake;
    const late = new Promise((done) => (wake = done));
    const its = {
      ...cx,
      spawn: (fn) => void fn(its),
      sleep: (ms) => (ms === 20 ? late : settle()), // The command's own look for the docs can come after the draw.
      notify: () => page.docs && setImmediate(() => drawn.push(page.doc()?.title ?? "the list")),
    };
    page.init(null, its);
    const { obey } = page;
    page.obey = (command, cx) => (did.push(command), obey.call(page, command, cx));
    Object.assign(page, { at: "tab1", me: "p1", docs: null }); // The other tests here have read some.
    ask();
    while (!list) await settle();
    list();
    for (const until = performance.now() + 4000; !drawn.length && performance.now() < until;) await settle();
    assert.equal(drawn[0], "The report", how);
    wake();
    for (let i = 0; i < 20; i++) await settle();
    assert.equal(did.length, how === "a command" ? 1 : 0, "a command is done once");
  }
});

test("a doc asked for in a reload wins over the box that was typed in before it", async () => {
  const docs = { "report.md": "# The report\n\nWords.\n", "typed.md": "# Typed in\n\nWords.\n" },
    path = `${PLANS}/report.md`;
  for (const ask of [
    () => (saidNow["tc.docs.open"] = { path, pane: "p1", at: Date.now() + 1 }),
    () => host.command(`tc-docs.press=open=${path}`),
  ]) {
    let list;
    host.reset({
      appHome: tempFolder("first-read-"),
      window: { platform: "macos", visible: true },
      focused: { pane: "p1", tab: "tab1" },
      panes: [{ pane: "p1", mod: "tc-docs", tab: "tab1" }],
      readTextFile: async (path) => docs[path.slice(PLANS.length + 1)] ?? null,
      exec: async () => {
        await new Promise((done) => (list = done));
        const stdout = Object.keys(docs).map((name) => `${Date.now()} 9 ${PLANS}/${name}`);
        return { code: 0, stdout: stdout.join("\n"), stderr: "" };
      },
    });
    const { default: Docs } = await loadMod("tc-docs/main.js"),
      page = new Docs();
    page.init(null, cx);
    Object.assign(page, { at: "tab1", me: "p1", docs: null, wasTyping: {} });
    page.typeOn = () =>
      page.docs && page.wasTyping && ((page.wasTyping = null), page.show("~/.claude/plans/typed.md", cx, true)); // As it does.
    ask();
    while (!list) await settle();
    list();
    for (const until = performance.now() + 4000; (!page.docs || page.wasTyping) && performance.now() < until;)
      await settle();
    for (let i = 0; i < 20; i++) await settle();
    assert.equal(page.doc()?.title, "The report");
  }
});

test("with more docs than Herdr lets a panel ask for at once, all are read, a hundred at a time", async () => {
  const names = Array.from({ length: 1100 }, (_, i) => `d${i}.md`);
  let asked = 0,
    most = 0;
  host.reset({
    appHome: tempFolder("first-read-"),
    window: { platform: "macos", visible: true },
    shared: { "tc.docs.list": names.map((name) => ({ path: `${PLANS}/${name}`, title: name, at: Date.now() })) }, // Asked for early too.
    readTextFile: async (path) => {
      most = Math.max(most, ++asked);
      await settle();
      asked--;
      return path.startsWith(PLANS) ? `# ${path}\n` : null;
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
  for (const until = performance.now() + 9000; page.docs?.length !== 1100 && performance.now() < until;) await settle();
  assert.equal(page.docs?.length, 1100);
  assert.ok(most > 10 && most <= 110, `${most} at once`);
});

const heard = (copy, times) => {
  for (let i = 0; i < times; i++) copy.holdDocs((clock += 1000));
};
let clock = 0;

test("the code before a save lets go of its docs once no panel runs it, and two copies that both run keep theirs", async () => {
  host.reset({
    appHome: tempFolder("first-read-"),
    window: { platform: "macos", visible: true },
    readTextFile: async (path) => (path.startsWith(PLANS) ? "# One\n" : null),
    exec: async () => ({ code: 0, stdout: `${Date.now()} 9 ${PLANS}/one.md`, stderr: "" }),
  });
  await loadMod("tc-docs/main.js"); // So the loader knows what `herdr` is.
  const [row, page] = [await import("./store.js?row"), await import("./store.js?page")];
  heard(row, 1);
  await row.loadDocs(settle);
  for (let i = 0; i < 40; i++) {
    clock += 1000;
    row.holdDocs(clock);
    for (let tab = 0; tab < 12; tab++) page.holdDocs(clock + tab); // Many pages don't outrun the one row.
  }
  await page.loadDocs(settle);
  assert.deepEqual([row.lastDocs()?.length, page.lastDocs()?.length], [1, 1]);
  assert.equal((await row.loadDocs(settle)).length, 1);
  heard(page, 12);
  assert.deepEqual([row.lastDocs(), page.lastDocs()?.length], [null, 1]);
  // One that was only quiet is told to read its docs again.
  await assert.rejects(row.loadDocs(settle), row.LET_GO);
  assert.equal(row.holdDocs((clock += 1000)), 1);
  assert.equal((await row.loadDocs(settle)).length, 1);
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
  for (const [waits, runs] of [
    ["file", false],
    ["list", false],
    ["file", true],
  ]) {
    const [old, now] = [
      await import(`./store.js?old-${waits}-${runs}`),
      await import(`./store.js?now-${waits}-${runs}`),
    ];
    heard(old, 1);
    await old.loadDocs(settle);
    texts[3] += "\nMore.\n";
    saved[3] += 60_000;
    let go;
    const held = new Promise((done) => (go = done));
    if (waits === "file") file = held;
    else list = held;
    const under = assert.rejects(old.loadDocs(settle), old.LET_GO);
    for (let i = 0; i < 5; i++) await settle();
    heard(now, 12);
    if (runs) heard(old, 1); // It was only quiet, and the load goes on where it was.
    file = list = null;
    await now.loadDocs(settle);
    assert.deepEqual(told(), [20, 20]);
    go();
    await under;
    for (let i = 0; i < 60; i++) await settle();
    assert.deepEqual(told(), [20, 20], `the old one waited for a ${waits}`);
    assert.equal(old.lastDocs(), null);
  }
});

test("each page on a copy that let go by mistake reads its docs again", async () => {
  let text = "# One\n";
  host.reset({
    appHome: tempFolder("first-read-"),
    window: { platform: "macos", visible: true },
    readTextFile: async (path) => (path.startsWith(PLANS) ? text : null),
    exec: async () => ({ code: 0, stdout: `${Date.now()} ${text.length} ${PLANS}/one.md`, stderr: "" }),
  });
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    beats = [],
    pages = [new Docs(), new Docs()];
  const timed = {
    ...cx,
    timer: { every: (ms, beat) => ms === 1000 && beats.push(beat), after: (_ms, then) => then(timed) },
  };
  timed.spawn = (fn) => void fn(timed);
  for (const page of pages) page.init(null, timed);
  const until = async (done) => {
    for (const end = performance.now() + 4000; !done() && performance.now() < end;) await settle();
  };
  await until(() => pages.every((page) => page.docs?.length));
  text = "# One, said anew\n";
  for (const copy of globalThis[Symbol.for("tc-docs.copies")]) copy.letGo();
  for (const beat of beats) beat(timed);
  await until(() => pages.every((page) => page.docs[0].title === "One, said anew"));
  assert.deepEqual(
    pages.map((page) => page.docs[0].title),
    ["One, said anew", "One, said anew"],
  );
});

test("a page that waits for the sidebar part's list has it as soon as it's in, with no timer in between", async () => {
  host.reset({
    appHome: tempFolder("first-read-"),
    window: { platform: "macos", visible: true },
    exec: () => new Promise(() => {}),
  });
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    { lastDocs } = await import("./store.js"),
    page = new Docs(),
    its = { ...cx, spawn: (fn) => void fn(its), sleep: () => new Promise(() => {}) }; // As Herdr starts no timer runs.
  page.init(null, its);
  page.docs = null;
  page.error = "busy"; // Its own read failed before.
  assert.ok(lastDocs(), "the tests before this one read some");
  host.command("tc-docs.listed"); // What the panel that read them runs.
  await settle();
  assert.deepEqual([page.docs === lastDocs(), page.error], [true, null]);
});
