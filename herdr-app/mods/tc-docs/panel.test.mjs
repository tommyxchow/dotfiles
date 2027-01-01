// The tests here skip the clock ahead by most of an hour in all, and late at night that made today's docs yesterday's.
import "../../test/midday.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync, rmSync, mkdirSync, realpathSync } from "node:fs";
import { execFile } from "node:child_process";
import { join } from "node:path";
import {
  FONT,
  restOn,
  host,
  loadMod,
  nested,
  find,
  findAll,
  icons,
  text,
  style,
  storage,
  theme,
  kids,
  saidOf,
  windowOf,
  saidNow,
  seen as visibleWords,
} from "../../test/fake-host.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { InputState, ScrollHandle } from "../../test/fake-modules/gpui-base.mjs";
import { keepRows } from "../../test/kept-rows.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { nameSeen } from "../../test/name-seen.mjs";
import { sidebarTells } from "../../test/home-pages.mjs";
import { hush } from "../../shared/quiet.js";
import { blocksTall } from "../../shared/folded.js";
import { patience, until } from "../../test/patience.mjs";

// Runs what the page starts in the background until it waits on something the test doesn't give.
const settle = () => new Promise((resolve) => setImmediate(resolve));
sidebarTells();
function context() {
  const cx = {
    bind_keys() {},
    new: (View, props) => nested(View, props, cx),
    notify() {},
    theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
    stop_propagation() {},
    open_url(url) {
      host.ran.push(["open_url", url]);
    },
    ticks: [],
  };
  const due = []; // What was asked for once a draw or a press is over.
  cx.soon = (cx) => due.splice(0).forEach((fn) => fn(cx));
  cx.sleep = () => Promise.resolve();
  cx.spawn = (fn) => {
    fn(cx);
  };
  cx.focus_handle = () => ({
    focus() {
      host.ran.push(["page.focus"]);
    },
    is_focused: () => false,
  });
  cx.timer = {
    every: (_ms, fn) => cx.ticks.push(fn),
    after(ms, fn) {
      if (!ms) due.push(fn);
    },
  };
  return cx;
}

const PLANS = "/fake/home/.claude/plans";
const NOW = Date.now();
const DOCS = {
  "asks.md":
    "# Pick a font\n\nVerdict: needs you: pick one of the two.\n\nSee [the report](report.md) or [a site](https://example.com).\n\n## One\n\na\n\n## Two\n\nb\n\n## Three\n\nc\n",
  "report.md": "# The report\n\nVerdict: keep the old font.\n\nFirst line.\n\nSecond line.\n",
};

const here = { spaces: [{ id: "s1", active: true, tabs: [{ id: "tab1" }, { id: "tab2" }] }] };

// The part of the sidebar for the page buttons, which hears the commands too.
const SIDEBAR = { part: "sidebar" };
const sidebarAt = (width, px = blocksTall(true).pages) => ({
  id: "root",
  children: [{ id: "sidebar", size: { px: width }, children: [{ id: "pages", size: { px } }] }],
});
// The page over these files. `files` can change between loads, as a save would, and one that did has a later time.
async function open(files = DOCS, { width = 1400, ...state } = {}) {
  const last = new Map(),
    saves = (name, body) => {
      const was = last.get(name),
        n = was && was.body !== body ? was.n + 1 : (was?.n ?? 0);
      last.set(name, { body, n });
      return n;
    };
  const read = () =>
    Object.entries(files)
      .map(([name, body], i) => `${NOW - i * 1000 + saves(name, body)} ${body.length} ${PLANS}/${name}`)
      .join("\n");
  host.reset({
    appHome: tempFolder("docs-test-"),
    window: { platform: "macos", visible: true },
    exec: async () => ({ code: 0, stdout: read(), stderr: "" }),
    readTextFile: async (path) =>
      path.includes("/docs-were/")
        ? existsSync(path)
          ? readFileSync(path, "utf8")
          : null
        : (files[path.slice(PLANS.length + 1)] ?? null),
    writeTextFile: async (path, text) => {
      if (path.includes("/docs-were/")) writeFileSync(path, text);
    },
    ...(state.props === SIDEBAR && { layout: sidebarAt(48) }), // Folded, where the part has the page buttons.
    ...state,
  });
  hush(0); // The last test's page can still be sliding.
  return page(width);
}
// What Herdr was asked to do with its panes and tabs, without the word to the page that it's asked for something.
const moves = () => host.ran.filter(([command]) => !command.endsWith(" asked"));
let opened = null; // The last page made.
let docsMod = null; // The module the last page came from, for a second page that shares it.
async function page(width = 1400) {
  const loaded = await loadMod("tc-docs/main.js"),
    Docs = loaded.default;
  docsMod = async () => loaded;
  const cx = context(),
    docs = new Docs();
  docs.init(null, cx);
  const its = host.state.panes?.find(({ mod }) => mod === "tc-docs");
  if (its) docs.isIn(its.pane); // The one page there is, which it would find out a moment later.
  docs.pieces.ahead = Infinity; // The whole doc, so a test finds any piece of it.
  // A slow draw leaves rows of the list for the next one, which a test on a busy computer would miss.
  Object.defineProperty(docs.motion, "spent", { get: () => 0, configurable: true });
  for (const page of [docs.activity, docs.home]) if (page) page.onPage = (press) => press(cx); // A press on a row runs at once.
  await settle();
  docs.width = width;
  const { PageBar } = await loadMod("../shared/page-bar.js"),
    row = new PageBar(cx);
  opened = docs;
  return { docs, cx, row, files: host.state, draw: () => withRow(docs, row, cx) };
}
// The page under the row that tc-pane draws in its header, whose presses the page hears at once.
function withRow(docs, row, cx) {
  const page = docs.render(cx);
  if (docs.inSidebar || docs.sender) return page; // Neither has one.
  docs.home.views.settle(cx); // Which Herdr does a moment after the draw.
  row.width = docs.width;
  row.press = (command) => docs.obey(`press=${command}`, cx);
  const drawn = row.draw(row.motion.on(theme(), cx), { pane: docs.me ?? "p2", tab: docs.at }, docs.bar(), cx);
  return { [RAW]: { children: [drawn, page] } };
}
const says = (node, words) => findAll(node, (n) => text(n) === words).length > 0;
const oneNew = (tree) => /^1 change since you read it/.test(text(find(tree, "since-read") ?? {}));
const click = (node, cx) => node.handlers.on_click({}, cx);
const key = (name) => `~/.claude/plans/${name}`;
// As if each doc asked when it was last saved, for a test that made it older.
function askedThen({ docs }) {
  const all = host.state.shared["tc.docs.answers"];
  for (const { key, at } of docs) if (all?.[key]?.asks) all[key] = { ...all[key], asks: { ...all[key].asks, at } };
}
// Marks a doc done from its menu in the list, by a right click on it.
function markDone(draw, id, cx) {
  const { pane, height } = opened;
  find(draw(), `doc-${id}`).handlers["on_mouse_down right"]({ position: { x: 500, y: 300 } }, cx);
  draw();
  Object.assign(opened, { pane: { x: 0, y: 0, width: 1400, height: 900 }, height: 900 });
  click(find(draw(), "row-done"), cx);
  Object.assign(opened, { pane, height });
}

// Loads of the docs whose waits a test ends itself: `load()` starts one, with its own waits in `load.waits`. Each look at
// the clock is `ms` after the last, so with the usual 50 every step of the reading has taken long enough for a wait.
async function loads(t, ms = 50) {
  const was = Date.now.under ?? Date.now,
    clock = { at: was(), ms }; // A test can start two of these, over the clock the file keeps.
  Date.now = Object.assign(() => (clock.at += clock.ms), { under: was });
  t.after(() => {
    Date.now = was;
  });
  const { loadDocs } = await loadMod("tc-docs/store.js");
  const load = (meanwhile, opens = true) => {
    const waits = [],
      done = loadDocs(() => new Promise((go) => waits.push(go)), { opens, meanwhile });
    return { waits, done };
  };
  const finish = async (...all) => {
    let pauses = 0;
    for (let quiet = 0; quiet < 5;) {
      await settle();
      const one = all.find(({ waits }) => waits.length);
      if (one) {
        quiet = 0;
        pauses++;
        one.waits.shift()();
      } else quiet++;
    }
    return pauses;
  };
  return { load, finish, clock };
}

test("docs are read one after another, with a pause only once they've taken a while, so the window can draw", async (t) => {
  const files = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`d${i}.md`, `# Doc ${i}\n\na\n`]));
  await open(files);
  const { load, finish } = await loads(t),
    slow = load();
  for (let i = 0; i < 5; i++) {
    await settle();
    assert.ok(slow.waits.length <= 1, `${slow.waits.length} docs wait together`);
    if (i > 1) slow.waits.shift()?.();
  }
  await finish(slow);
  assert.equal((await slow.done).length, 8);
});

test("which docs are worth a read is worked out a doc at a time before the list is told, and once for each", async (t) => {
  const pauses = {};
  for (const many of [4, 12]) {
    await open(Object.fromEntries(Array.from({ length: many }, (_, i) => [`d${i}.md`, `# Doc ${i}\n\na\n`])));
    const { load, finish } = await loads(t);
    pauses[many] = [await finish(load()), await finish(load())];
  }
  assert.ok(pauses[12][0] - pauses[4][0] >= 8 * 7, "reading one has six pauses, and this is the seventh");
  assert.ok(pauses[12][1] <= 1, "nothing new in any of them");
});

test("a file that can't be read while an earlier doc still is costs only itself", async (t) => {
  const files = { "a.md": "# A\n\na\n", "b.md": "# B\n\nb\n", "c.md": "# C\n\nc\n" };
  await open(files);
  const read = host.state.readTextFile,
    bad = (name, fail) => {
      host.state.readTextFile = (path) => (path.endsWith(name) ? fail() : read(path));
    };
  for (const fail of [
    () => Promise.reject(new Error("locked")),
    () => {
      throw new Error("locked");
    },
  ]) {
    bad("b.md", fail);
    const { load, finish } = await loads(t),
      one = load();
    for (let i = 0; i < 5; i++) await settle(); // The first is held at a wait as the second fails.
    assert.equal(one.waits.length, 1);
    await finish(one);
    assert.deepEqual(
      (await one.done).map((doc) => doc.title),
      ["A", "C"],
    );
  }
});

test("pages that load at once read each doc once between them, also when one of them closes midway", async (t) => {
  const files = { "long.md": "# Before\n" };
  await open(files);
  const { load, finish } = await loads(t),
    first = load();
  await finish(first);
  files["long.md"] = "# Long\n\n## One\n\na\n";
  const one = load(),
    two = load(),
    three = load();
  await settle();
  await settle();
  one.waits.length = 0; // It closed, so its wait never ends.
  assert.ok((await finish(two, three)) <= 10); // Two are for its words in the search. Each reading it whole takes 14 without those.
  const [[a], [b]] = await Promise.all([two.done, three.done]);
  assert.equal(a, b);
  assert.equal(a.title, "Long");
});

test("the first read is done once for all who ask for it, and by another when the page doing it closes midway", async (t) => {
  await open({ "long.md": "# Long\n\n## One\n\na\n" });
  let listings = 0;
  const { exec } = host.state;
  host.state.exec = (...args) => (listings++, exec(...args));
  const { load, finish } = await loads(t, 1),
    row = load(),
    page = load();
  await finish(row, page);
  assert.equal(await row.done, await page.done);
  assert.equal(listings, 1);

  const { load: again, finish: ends, clock } = await loads(t, 1),
    closes = again(),
    stays = again();
  closes.waits.push = () => 0; // It closed, so its wait never ends.
  clock.ms = 50;
  await ends(stays);
  assert.equal((await stays.done)[0].title, "Long");
  assert.equal(listings, 3);
});

test("a page that opens in the middle of the first read has that list at once, and then reads what was saved since", async (t) => {
  const files = { "a.md": "# Old\n\nold\n" };
  await open(files);
  const { load, finish, clock } = await loads(t),
    first = load();
  while (!first.waits.length) await settle();
  clock.ms = 1;
  clock.at += 600;
  const seen = [],
    late = load((docs) => {
      seen.push(docs[0].title);
      files["a.md"] = "# New\n\nnew\n"; // Saved right as that list came, which wakes this one at once.
    });
  await finish(first, late);
  assert.deepEqual(seen, ["Old"]);
  assert.equal((await late.done)[0].title, "New");
});

test("a section of the list is gone to by how tall the ones above it are", async () => {
  const { docs, draw, cx } = await open();
  const drawn = draw();
  docs.sections.forEach((_key, i) =>
    find(drawn, `list-${i}`).handlers.on_size_change({ width: 700, height: 300 + i }, cx),
  );
  draw();
  let goes = null;
  docs.glide.to = (_scroll, where) => (goes = where());
  docs.goTo(docs.sections.at(-1), cx);
  await settle();
  assert.equal(goes.at, docs.sections.length - 1);
  assert.deepEqual(goes.tops.slice(0, 3), [0, 300, 601]);
});

test("a save in the first moments of the first read is read again", async (t) => {
  const files = { "a.md": "# Old\n\nold\n" };
  await open(files);
  const { load, finish } = await loads(t),
    first = load();
  while (!first.waits.length) await settle();
  files["a.md"] = "# New\n\nnew\n";
  const saved = load(undefined, false);
  await finish(first, saved);
  assert.equal((await saved.done)[0].title, "New");
});

test("a press after the docs couldn't be read reads them again", async () => {
  const { docs, cx } = await open(),
    { exec } = host.state;
  host.state.exec = async () => {
    throw new Error("busy");
  };
  docs.docs = null;
  await docs.load(cx);
  assert.equal(docs.error, "busy");
  host.state.exec = exec;
  host.command("tc-docs.press=home");
  for (let i = 0; i < 4; i++) await settle();
  assert.equal(docs.docs?.length, 2);
  assert.equal(docs.error, null);
});

test("a doc pressed anywhere after the docs couldn't be read reads them again, once, and opens", async () => {
  const { docs, cx } = await open(),
    { exec } = host.state;
  let asked = 0;
  host.state.exec = async () => {
    asked++;
    throw new Error("busy");
  };
  docs.docs = null;
  docs.at = "tab1";
  docs.me = "pane1";
  await docs.load(cx);
  const press = () => {
    saidNow["tc.docs.open"] = { path: `${PLANS}/report.md`, pane: "pane1", at: Date.now() };
  };
  press();
  asked = 0;
  for (let i = 0; i < 5; i++) {
    docs.takeHandoff(cx);
    await settle();
  }
  assert.equal(asked, 1);
  host.state.exec = exec;
  skipped += 2; // Another press is at another moment.
  press();
  docs.takeHandoff(cx);
  for (let i = 0; i < 4; i++) await settle();
  assert.equal(docs.doc()?.title, "The report");
});

test("a page on screen turns to a doc asked for elsewhere before it's drawn again, and one it isn't for stays", async () => {
  const { openDoc } = await loadMod("../shared/open-page.js"),
    tab = { id: "tab1", active: true },
    { docs } = await open(DOCS, {
      spaces: [{ id: "s1", active: true, tabs: [tab] }],
      panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1" }],
      focused: { space: "s1", tab: "tab1", pane: "p2" },
    });
  openDoc(`${PLANS}/report.md`);
  assert.equal(saidNow["tc.docs.open"].pane, "p2");
  await passOn();
  assert.equal(docs.doc()?.title, "The report", "with no draw and no tick");
  docs.me = "p3";
  openDoc(`${PLANS}/asks.md`);
  await passOn();
  assert.equal(docs.doc()?.title, "The report");
});

test("a page asked for a doc uses its cx before it takes it, which is where a copy that an install replaced ends", async () => {
  const { openDoc } = await loadMod("../shared/open-page.js"),
    { docs, cx } = await open(DOCS, {
      spaces: [{ id: "s1", active: true, tabs: [{ id: "tab1", active: true }] }],
      panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1" }],
      focused: { space: "s1", tab: "tab1", pane: "p2" },
    }),
    order = [];
  cx.notify = () => order.push("cx");
  docs.takeHandoff = () => order.push("takes it");
  openDoc(`${PLANS}/report.md`);
  await passOn();
  // Up to there only: the page's own work in the background uses its cx too, before or after.
  assert.deepEqual(order.slice(0, order.indexOf("takes it") + 1).slice(-2), ["cx", "takes it"]);
});

test("an unread open doc holds the reading column instead of flashing the list", async () => {
  const { docs, cx } = await open();
  const all = docs.docs;
  docs.show(key("report.md"), cx);
  Object.assign(docs, { docs: null, early: null, width: 1400, height: 900 });
  const due = [];
  cx.timer.after = (ms, fn) => due.push([ms, fn]);
  const first = docs.render(cx);
  assert.equal(find(first, "docs-list"), null);
  assert.ok(find(first, "doc-wait"));
  assert.equal(find(first, "doc-wait-bars"), null);
  for (const [ms, fn] of due.splice(0)) if (ms === 400) fn(cx);
  assert.ok(find(docs.render(cx), "doc-wait-bars"));
  docs.early = all;
  assert.match(text(docs.render(cx)), /The report/);
  assert.ok(find(docs.render(cx), "doc-wait-bars"));
  for (let i = 0; i < 3; i++) for (const [, fn] of due.splice(0)) fn(cx);
  assert.equal(find(docs.render(cx), "doc-wait"), null);
  // One that's there before any bars is the page itself, since Herdr tells one from another by its id.
  Object.assign(docs, { docs: null, early: null });
  docs.render(cx);
  docs.early = all;
  assert.equal(find(docs.render(cx), "doc-wait"), null);
  docs.early = null;
  docs.docs = [];
  assert.ok(find(docs.render(cx), "docs-list"), "the file disappeared");
});

test("a doc pressed while the first list loads opens however long that takes, and an old request doesn't", async (t) => {
  const { docs, cx } = await open(),
    all = docs.docs,
    ask = () => (saidNow["tc.docs.open"] = { path: `${PLANS}/report.md`, pane: "pane1", at: Date.now() }),
    start = Date.now();
  let gone = 0;
  t.mock.method(Date, "now", () => start + gone);
  Object.assign(docs, { at: "tab1", me: "pane1", active: null });
  const waits = async (heard) => {
    ask();
    docs.docs = null;
    if (heard) docs.takeHandoff(cx);
    gone += 30000;
    docs.docs = all;
    docs.takeHandoff(cx);
    await settle();
    return docs.doc()?.title ?? null;
  };
  assert.equal(await waits(false), null, "one from before the page was there");
  assert.equal(await waits(true), "The report");
  Object.assign(docs, { width: 900, height: 900 });
  assert.match(text(docs.render(cx)), /The report/, "and its page still draws");
});

test("as Herdr starts, the last list's docs are read while the system still lists them, and one that's gone stays out", async (t) => {
  const files = { "a.md": "# A\n\na\n", "b.md": "# B\n\nb\n" },
    kept = ["a.md", "gone.md"].map((name) => ({ path: `${PLANS}/${name}`, title: name, at: NOW }));
  await open(files);
  host.state.shared["tc.docs.list"] = kept;
  const { load, finish } = await loads(t),
    { exec, readTextFile } = host.state,
    read = [];
  let list;
  host.state.exec = async (...args) => {
    await new Promise((done) => (list = done));
    return exec(...args);
  };
  host.state.readTextFile = (path) => (read.push(path.split("/").at(-1)), readTextFile(path));
  const one = load();
  for (const waits = patience(); !one.waits.length && waits();) await settle();
  assert.ok((await finish(one)) > 0, "it's worked out meanwhile too");
  assert.deepEqual(
    read.filter((name) => name.endsWith(".md")),
    ["a.md", "gone.md"],
  );
  list();
  await finish(one);
  assert.deepEqual(
    (await one.done).map((doc) => [doc.title, doc.size]),
    [
      ["A", 7],
      ["B", 7],
    ],
  );
});

test("a load that ends after a newer one doesn't bring back what the doc said before", async (t) => {
  const files = { "a.md": "# Old\n\nold\n" };
  await open(files);
  const { load, finish } = await loads(t),
    slow = load();
  await settle();
  await settle();
  await settle();
  files["a.md"] = "# New\n\nnew\n";
  const quick = load();
  await finish(quick);
  const [now] = await quick.done;
  await finish(slow);
  await slow.done;
  const next = load();
  await finish(next);
  const [then] = await next.done;
  assert.equal(now.title, "New");
  assert.equal(then.blocks, now.blocks);
});

test("the list names what needs you, and marking it done clears it until the ask changes", async () => {
  const files = { ...DOCS };
  const { docs, draw, cx } = await open(files);

  assert.ok(says(draw(), "1 doc needs you"));
  hurry(cx);
  markDone(draw, key("asks.md"), cx);
  over(draw);

  assert.ok(says(draw(), "Nothing needs you"));

  files["asks.md"] = files["asks.md"].replace("pick one of the two", "approve the new font instead");
  await docs.load(cx);

  assert.ok(says(draw(), "1 doc needs you"));
});

test("a listing that fails says so and can be tried again", async () => {
  const { draw } = await open(DOCS, {
    exec: async () => {
      throw new Error("no shell");
    },
  });

  assert.ok(says(draw(), "Couldn't read your docs"));
  assert.ok(find(draw(), "retry"));
});

// Time passing on the page, in seconds, with the pointer moving over it or not. It's drawn each second and whenever it asks for that.
function pass(seconds, { docs, draw, cx }, moving = true) {
  let drawn = null;
  const its = { ...cx, notify: () => (drawn = null) };
  for (let i = 0; i < seconds * 5; i++) {
    if (moving) {
      if (i % 5 === 0) drawn = null;
      drawn ??= find(draw(), "docs");
      drawn.handlers.on_mouse_move({}, its);
    }
    docs.reading(its);
  }
}
const statusOf = (page, name) => {
  const { seen } = host.state.shared["tc.docs"],
    doc = page.docs.doc(key(name));
  return seen[doc.key] === doc.hash ? "read" : "unread";
};

test("a glance at a doc keeps its dot, and reading it for a while clears it", async () => {
  const page = await open(DOCS, here);
  page.docs.show(key("report.md"), page.cx);
  page.docs.scrolls.get(key("report.md")).content = 4000;
  pass(25, page);
  page.docs.show(null, page.cx);
  assert.equal(statusOf(page, "report.md"), "unread");
  page.docs.show(key("report.md"), page.cx);
  pass(90, page, false);
  assert.equal(statusOf(page, "report.md"), "unread", "left open with nobody there");
  pass(26, page);
  assert.equal(statusOf(page, "report.md"), "read");
});

test("a glance at a worker's report leaves it read, and filed again after that it isn't", async () => {
  for (const before of [undefined, "an older version"]) {
    const name = "report-nav.md",
      files = { ...DOCS, [name]: "# Report: nav\n\nThe menu works.\n" },
      page = await open(files, here);
    if (before) host.state.shared["tc.docs"] = { ...host.state.shared["tc.docs"], seen: { [key(name)]: before } };
    page.docs.show(key(name), page.cx);
    pass(1, page);
    page.docs.show(null, page.cx);
    assert.equal(statusOf(page, name), "read");
    files[name] += "\nThe tests pass too.\n";
    await page.docs.load(page.cx);
    assert.equal(statusOf(page, name), "unread");
  }
});

test("ten seconds is enough with five of them at the end, but a flick to the end isn't", async () => {
  const page = await open(DOCS, here);
  page.docs.show(key("report.md"), page.cx);
  const scroll = page.docs.scrolls.get(key("report.md"));
  scroll.content = 4000;
  pass(9, page);
  scroll.y = 3500;
  pass(4, page);
  scroll.y = 0;
  pass(1, page);
  scroll.y = 3500;
  pass(4, page);
  assert.equal(statusOf(page, "report.md"), "unread");
  pass(2, page);
  assert.equal(statusOf(page, "report.md"), "read");
});

test("a doc back on screen after a reload isn't read until someone is there", async () => {
  const first = await open(DOCS, here);
  first.docs.show(key("asks.md"), first.cx);
  const docs = new (await docsMod()).default(),
    cx = context(),
    page = { docs, cx, draw: () => docs.render(cx) };
  docs.init(null, cx);
  await settle();
  docs.width = 1400;
  assert.equal(page.docs.active, key("asks.md"));
  page.docs.scrolls.get(key("asks.md")).content = 300;
  pass(90, page, false);
  assert.equal(statusOf(page, "asks.md"), "unread");
  pass(8, page);
  assert.equal(statusOf(page, "asks.md"), "unread");
  pass(3, page);
  assert.equal(statusOf(page, "asks.md"), "read");
});

test("a click on a doc's dot marks it read without opening it", async () => {
  const page = await open(DOCS, here);
  let stopped = 0;
  click(find(page.draw(), `mark-${key("report.md")}`), {
    ...page.cx,
    stop_propagation() {
      stopped++;
    },
  });
  assert.deepEqual([statusOf(page, "report.md"), page.docs.active, stopped], ["read", null, 1]);

  click(find(page.draw(), `mark-${key("report.md")}`), page.cx);
  assert.deepEqual([statusOf(page, "report.md"), page.docs.active], ["unread", null], "and again marks it unread");
});

test("a doc marked unread by hand stays unread until it's left and read again", async () => {
  const files = { ...DOCS },
    page = await open(files, here),
    name = "report.md",
    { docs, cx } = page;
  docs.show(key(name), cx);
  pass(31, page);
  assert.equal(statusOf(page, name), "read");

  click(find(inMenu(page), "read-mark"), cx);
  pass(90, page);
  assert.equal(statusOf(page, name), "unread");
  click(find(page.draw(), `tab-${key(name)}`), cx);
  pass(90, page);
  assert.equal(statusOf(page, name), "unread", "its own tab clicked");
  files[name] += "\nA new line.\n";
  await docs.load(cx);
  pass(90, page);
  assert.equal(statusOf(page, name), "unread", "saved meanwhile");
  assert.ok(text(find(page.draw(), "open-docs")).includes("The report"), "and its tab stays");
  localStorage.setItem("looked", JSON.stringify({ [key(name)]: Date.now() - 3 * 86400000 }));
  docs.show(null, cx);
  localStorage.setItem("looked", JSON.stringify({ [key(name)]: Date.now() - 3 * 86400000 }));
  await docs.load(cx);
  assert.deepEqual(docs.open, [key(name)], "nor is it tidied away days later");
  docs.show(key(name), cx);

  docs.show(null, cx);
  assert.ok(text(find(page.draw(), "docs-list")).includes("Unread"));
  docs.show(key(name), cx);
  pass(25, page);
  assert.equal(statusOf(page, name), "unread");
  pass(6, page);
  assert.equal(statusOf(page, name), "read");
  click(find(inMenu(page), "read-mark"), cx);
  pass(90, page);
  assert.equal(statusOf(page, name), "unread", "marked again in the visit that read it");
  click(find(inMenu(page), "read-mark"), cx);
  assert.equal(statusOf(page, name), "read", "the button goes both ways");
});

test("a doc marked unread in one page isn't read by another page that had read it", async () => {
  const first = await open(DOCS, here),
    cx = context(),
    name = "report.md";
  first.docs.show(key(name), first.cx);
  pass(31, first);

  globalThis.localStorage = storage();
  const waiting = new (await docsMod()).default();
  waiting.init(null, cx);
  await settle();
  waiting.width = 1400;
  waiting.show(key(name), cx);
  waiting.runCommand("press=unread", cx);
  pass(90, first);
  assert.equal(statusOf(first, name), "unread");
});

test("a doc opened for the first time marks no changes, and one saved while open shows them", async () => {
  const files = { ...DOCS };
  const { docs, draw, cx } = await open(files);
  click(find(draw(), `doc-${key("report.md")}`), cx);
  pass(31, { docs, draw, cx });

  assert.equal(findAll(draw(), (n) => /new to you/.test(text(n))).length, 0);

  files["report.md"] = files["report.md"].replace("Second line.", "A longer second line.");
  await docs.load(cx);

  assert.ok(oneNew(draw()));
});

// The pieces of the open doc that are all new, with the blue behind them, and the lines of its TL;DR that are.
const { dress, lookOf } = await loadMod("../shared/look.js"),
  { fresh: MARK, small: SMALL, pane: FRESH } = lookOf(dress(theme())).marks;
const isFill = (n) => style(n, "bg") === FRESH;
const filled = (node) =>
  findAll(
    node,
    (n) => /^(?:piece|tldr)-.*\|(?:new-)?[1-9]\d*$/.test(String(n.elementId ?? "")) && findAll(n, isFill).length > 0,
  );

// The words marked as changed, by where they are, from Herdr's own mark: nothing here has a size, so none of ours is up yet.
const marked = (node) =>
  findAll(node, ({ calls }) => calls?.some(([name]) => name === "highlight_range")).flatMap(({ calls }) =>
    calls
      .filter(([name, [, , color]]) => name === "highlight_range" && [MARK.fill, SMALL.fill].includes(color))
      .map(([, [from, to]]) => [from, to]),
  );

test("the highlights on what changed go off and on from the count in the bar, until the doc is closed", async () => {
  const name = "toggled.md",
    files = { [name]: DOCS["report.md"] },
    page = await open(files, here),
    { docs, draw, cx } = page;
  docs.show(key(name), cx);
  pass(31, page);
  assert.equal(find(draw(), "highlights"), null, "nothing changed, so no button");
  files[name] = files[name].replace("Second line.", "Third line.");
  await docs.load(cx);
  assert.equal(marked(draw()).length, 1);

  click(find(draw(), "highlights"), cx);
  assert.equal(marked(draw()).length, 0);
  assert.ok(oneNew(draw()), "the line stays");
  docs.show(null, cx);
  docs.show(key(name), cx);
  assert.equal(marked(draw()).length, 0, "back from the list");
  click(find(draw(), "highlights"), cx);
  assert.equal(marked(draw()).length, 1);

  click(find(draw(), "highlights"), cx);
  docs.close(key(name), cx);
  docs.show(key(name), cx);
  assert.equal(marked(draw()).length, 1, "opened again");
});

// A doc read, then saved with changes, as { page, ... }: every piece 200 tall in a view of 400.
test("words picked across a doc's summary copy in the order they're drawn, and a comment goes on the last", async () => {
  const says = "## Where it stands\n\nResult here.\n\n**Why you have this:** asked.\n\n## X\n\ny\n",
    { docs, cx, draw } = await open({ "a.md": `# T\n\nVerdict: needs you: pick one\n\n${says}` }, here);
  docs.show(key("a.md"), cx);
  draw();
  const doc = docs.doc(),
    // The result, what it asks and why you have it, each by the number its words are picked under.
    pick = (piece, words) => docs.selects(doc, piece)({ text: words }, cx);
  pick(3e-4, "Why: asked.");
  pick(0, "Pick one");
  pick(2e-4, "Result here.");
  assert.equal(docs.copied(), "Result here.\nPick one\nWhy: asked.");
  assert.equal(docs.takesComment(doc, docs.picked.parts), 2, "on why");
  docs.selects(doc, 3e-4)(null, cx);
  assert.equal(docs.takesComment(doc, docs.picked.parts), -1, "on what it asks");
});

test("words taken out over the first section show over the summary", async () => {
  const rest = `## Where it stands\n\nIt's live on Windows.\n\n## More\n\n${"The same words stay here. ".repeat(10)}\n`,
    { docs, draw } = await reread("a.md", `# T\n\nAn old opening that goes away soon.\n\n${rest}`, `# T\n\n${rest}`);
  assert.ok(docs.doc().top, "it has a summary");
  assert.match(text(find(draw(), "top-card")), /An old opening that goes away soon\./);
});

// The summary is drawn in the header, so what starts there and goes on below it has its two ends in two places.
test("a change that starts in a doc's summary and ends under it is drawn, and its step lands on where it starts", async () => {
  const doc = (result, why, under) =>
      `# T\n\nVerdict: good\n\n## Where it stands\n\n${result}\n\n**Why you have this:** ${why}\n\n${under}\n\n## More\n\n${"The same words stay here. ".repeat(10)}\n`,
    { docs, draw, bar, press, lands } = await reread(
      "a.md",
      doc("It waits on one thing.", "you asked on Monday.", "Press the old button in Settings."),
      doc("It runs on every turn now.", "on Tuesday you picked the second.", "Open Hooks and press Trust all."),
    );
  assert.equal(docs.doc().top.to, 3, "the last of them is under the summary");
  assert.match(text(find(draw(), "highlights")), /^1 change/);
  assert.equal(bar(), "1 not seen yet");
  press("changes-next");
  assert.equal(docs.held.card, 1, "on the result, in the summary");
  assert.ok(lands() >= 0);
});

async function reread(name, was, now) {
  const files = { [name]: was },
    page = await open(files, here),
    { docs, draw, cx } = page;
  docs.height = 900;
  docs.show(key(name), cx);
  pass(31, page);
  files[name] = now;
  await docs.load(cx);
  const scroll = docs.scrolls.get(key(name)),
    measure = (tall = () => 200) => {
      const all = [null, ...docs.doc().blocks];
      all.forEach((_b, i) => docs.heights.set(`${key(name)}|${i}`, tall(i)));
      Object.assign(scroll, { viewport: 400, content: docs.tops(docs.doc()).at(-1) + 96 });
    };
  measure();
  draw();
  draw();
  // Where it is without the time, which "the bar counts..." below checks.
  const bar = () => {
    const drawn = find(draw(), "changes-bar");
    return drawn && text(drawn).replace(/^(\d+ of \d+)\D.*/, "$1");
  };
  const lands = () => docs.heldAt(docs.doc(), docs.held).top;
  return {
    ...page,
    files,
    scroll,
    measure,
    bar,
    lands,
    press: (id) => click(find(draw(), id), cx),
    wheel: () => find(draw(), `scroll-${key(name)}`).handlers.on_scroll_wheel({}, cx),
  };
}
for (const level of ["##", "###"]) {
  test(`a replacement ${level} at the start keeps its background below the previous heading`, async () => {
    const was = `# Sailing\n\n${level} Signal flags\n\nThe gate opens at dawn.\n\nBring the map.\n\nAdmission is free.`,
      { draw } = await reread("sailing.md", was, was.replace("Signal flags", "Getting around")),
      [piece] = filled(draw());
    assert.match(text(piece), /Before/);
    const [fill] = findAll(piece, isFill),
      shift = findAll(piece, (el) => style(el, "mt") < 0 && findAll(el, isFill).includes(fill)).reduce(
        (sum, el) => sum + style(el, "mt"),
        0,
      );
    assert.ok(style(fill, "top") + shift >= 0, "blue reaches back into Before");
  });
}

test("the blue behind consecutive additions stops and starts again around a previous heading", async () => {
  const was = "# Harbor\n\nBoats come in at noon.\n\n## High tide\n\nThe ferry leaves at six.\n\nBring a coat.",
    now = was.replace("## High tide", "Check the weather.\n\nTake the east path.\n\n## Evening crossings"),
    { draw } = await reread("harbor.md", was, now),
    page = draw(),
    [first, next, heading] = filled(page).map((piece) => findAll(piece, isFill)[0]);
  assert.match(text(page), /Before/);
  assert.equal(style(first, "rounded_b"), 0);
  assert.equal(style(next, "rounded_t"), 0);
  assert.ok(style(heading, "top") > 0, "the new background covers the old heading");
  assert.ok(style(next, "rounded_b") > 0 && style(heading, "rounded_t") > 0);
});

test("a previous picture separates changes only while it is drawn between the choices", async () => {
  const was =
      "# Pick\n\nVerdict: needs you: 1\n\n## 1. Which shore?\n\n- **1a. East.** By the pier.\n\n![Coast](bay.png)\n\n- **1b. West.** Take the long path along the river.\n\n## Travel\n\nThe ferry leaves on the hour. Keep your ticket with you.",
    now = was
      .replace("![Coast](bay", "- **1b. South.** Under the cliffs.\n\n![Sun](day")
      .replace("1b. West", "1c. West"),
    { docs, draw, cx } = await reread("shore.md", was, now),
    doc = docs.doc(),
    [q] = docs.asks,
    at = doc.blocks.findIndex((block) => block.kind === "image");
  assert.ok(docs.isBlue(at - 1) && docs.isBlue(at));
  assert.match(text(draw()), /Before/);
  assert.ok(docs.lineBetween(doc, at));
  docs.runCommand("answer=1b", cx);
  const said = docs.answers.asDrawn(doc)[q.key];
  docs.answers.asDrawn = () => ({ [q.key]: { ...said, sent: Date.now() } });
  const { choicesOf } = await loadMod("tc-docs/answers.js");
  docs.motion.folds.set(choicesOf(doc, q), { open: false });
  assert.ok(docs.shutIn(doc, at));
  assert.equal(docs.lineBetween(doc, at), false, "nothing between the choices as they fold");
});

test("a removed list item separates the blue behind a replaced picture and a new paragraph", async () => {
  const was =
      "# Shipping\n\nOrders leave today.\n\n![Coast](bay.png)\n\n- The maple grows.\n\nPlease arrive early.\n\nThe desk closes at six.",
    now = was.replace("![Coast](bay.png)\n\n- The maple grows.", "![Sun](day.png)\n\nA quiet night."),
    { draw } = await reread("shipping.md", was, now),
    page = draw(),
    [picture, paragraph] = filled(page).map((piece) => findAll(piece, isFill)[0]);
  assert.match(text(page), /Taken out/);
  assert.ok(style(picture, "rounded_b") > 0 && style(paragraph, "rounded_t") > 0, "blue joins across the removed row");
});

// Measure the lift from where the old words end. A margin around both versions moves them together.
function checkReadingRoom(piece, where) {
  function walk(node, shift, inherited, room) {
    if (style(node, "opacity") === 0) return;
    const top = shift === null ? null : shift + (style(node, "mt") ?? 0);
    // A code block also uses this color for a translucent layer inside its own frame.
    if (top !== null && isFill(node) && style(node, "rounded_t") !== undefined)
      assert.ok(top + style(node, "top") >= 0, `${where}: highlight covers old words`);
    const size = style(node, "text_size") ?? inherited,
      line = style(node, "line_height"),
      height = style(node, "h");
    if (style(node, "overflow_hidden") && height !== undefined) room = Math.min(room, height);
    if (size && line !== undefined)
      assert.ok((`${line}`.endsWith("px") ? parseFloat(line) / size : line) >= 1, `${where}: lines overlap`);
    if (size && (node?.kind === "text_view" || typeof node === "string"))
      assert.ok(room >= size, `${where}: line is cut off`);
    let from = top;
    for (const child of kids(node)) {
      walk(child, from, size, room);
      if (child?.elementId?.endsWith("-gone")) from = 0;
    }
  }
  walk(piece, null, 0, Infinity);
}

test("changed blocks leave each line readable once, including the first and last headings", async () => {
  const { SERIFS } = await loadMod("../shared/serifs.js");
  const blocks = (long) => {
    const extra = long ? " past the lighthouse and along the edge of the bay".repeat(3) : "";
    return [
      `# ${long ? "Crossings" : "Sailings"}${extra}`,
      `## ${long ? "Boarding" : "Departures"}${extra}`,
      "Meet at the ticket office.",
      `The ${long ? "skipper" : "captain"} waits${extra}.`,
      `- Bring a ${long ? "lantern" : "torch"}${extra}.`,
      `> Watch for ${long ? "gulls" : "terns"}${extra}.`,
      `![The ${long ? "quay" : "pier"}](${long ? "east" : "west"}.png)`,
      `| Port | Time |\n| --- | --- |\n| ${long ? "Oakport" : "Bayport"} | Noon |`,
      `\`\`\`txt\n${long ? "Starboard" : "Portside"}${extra}\n\`\`\``,
      "Keep your ticket for the journey home.",
      ...(long ? ["Check the forecast.", "Pack a raincoat."] : []),
      `### ${long ? "Weather" : "Tides"}${extra}`,
    ].join("\n\n");
  };
  for (const long of [true, false]) {
    const { docs, draw } = await reread("passage.md", blocks(!long), blocks(long)),
      doc = docs.doc(),
      src = long ? "east.png" : "west.png";
    docs.images.set(`${doc.key}|${src}`, {
      hash: doc.hash,
      path: src,
      size: { width: long ? 1800 : 400, height: 600 },
    });
    for (const serif of [null, ...SERIFS]) {
      saidNow[FONT] = serif ? { font: "libron", serif: serif.value } : { font: "allo" };
      for (const changes of [true, false]) {
        docs.setHighlighted(doc, changes);
        const page = draw(),
          where = `${serif?.label ?? "Sans"}, ${long ? "longer" : "shorter"}, changes ${changes}`,
          pieces = Array.from({ length: doc.blocks.length + 1 }, (_, i) => find(page, docs.boxOf(doc, i)));
        if (serif) assert.equal(docs.bar().tools.font, serif.family, where);
        // The reader measures some lines with a second, invisible copy.
        const words = pieces.map(visibleWords).join("\n");
        assert.equal(findAll(page, (node) => node.kind === "image" && node.arg === src).length, 1, where);
        for (const word of (long
          ? "Crossings Boarding skipper lantern gulls Oakport Starboard Weather"
          : "Sailings Departures captain torch terns Bayport Portside Tides"
        ).split(" "))
          assert.equal(words.split(word).length - 1, 1, `${where}: ${word}`);
        for (const word of long ? ["Departures", "Tides"] : ["Boarding", "Weather"])
          assert.equal(words.split(word).length - 1, Number(changes), `${where}: ${word}`);
        for (const [i, piece] of pieces.entries()) checkReadingRoom(piece, `${where}, piece ${i}`);
      }
    }
  }
});

const LONG = ["# Long", "Top.", "## One", "a", "b", "## Two", "c", "d", "## Three", "e", "f"].join("\n\n");
const { placeOf } = await loadMod("tc-docs/comment-store.js");
test("the bar is the same row from the top of a doc to its end, with Close at its right all along", async () => {
  const was = LONG,
    page = await reread("one-row.md", was, was.replace("\n\nb\n", "\n\nb now\n").replace("\n\nd\n", "\n\nd now\n")),
    { docs, draw, scroll } = page,
    rows = () => kids(find(draw(), `float-${docs.doc().key}-in`)),
    end = scroll.content - scroll.viewport;
  assert.ok(end > 400);
  for (const width of [1400, 700, 560, 480, 420, 380]) {
    docs.width = width;
    const seen = [0, end / 2, end, 0].map((y) => {
      scroll.y = y;
      const all = rows();
      assert.ok(find(all.at(-1), "close-doc"), `Close ends the last row, ${width} wide at ${y}`);
      return all.length;
    });
    assert.deepEqual(seen, [1, 1, 1, 1], `${width} wide`);
  }
  // Where one row has no room for the arrows, the changes get a row of their own.
  for (const [width, says] of [
    [300, "2 changes"],
    [250, "2"],
    [212, "2 changes"],
  ]) {
    docs.width = width;
    assert.equal(rows().length, 3, "two rows and the line between them");
    assert.ok(find(draw(), "changes-next"));
    assert.equal(text(find(draw(), "highlights")), says, `${width} wide`);
  }
  // In a pane with room for one row and no more, the switch and Close are the last to go.
  docs.height = 300;
  const short = (width) => {
    docs.width = width;
    return [
      text(find(draw(), "highlights")),
      Boolean(find(draw(), "changes-words")),
      Boolean(find(draw(), "close-doc")),
    ];
  };
  assert.deepEqual([700, 380, 250].map(short), [
    ["2 changes", true, true],
    ["2", true, true],
    ["", false, true],
  ]);
  assert.ok(find(draw(), "highlights"));
  docs.height = 900;
  // What it says of the changes gives way before Close does.
  const says = (width) => {
    docs.width = width;
    return text(find(draw(), "changes-words"));
  };
  assert.deepEqual([700, 420].map(says), ["2 not seen yet", ""]);
  assert.equal(text(find(draw(), "highlights")), "2 changes");
  find(draw(), "changes-next").handlers.on_click({}, page.cx);
  assert.deepEqual(
    [700, 420, 380].map((width) => says(width).replace(/ since .*/, " since")),
    ["1 of 2Words added", "1 of 2", "1 of 2"],
  );
});

// Herdr says how tall a title or heading came out up to each place it can break: `lines(words)` is how many lines that is.
function laysOut(page, words, cx, lines = () => 1) {
  for (const n of findAll(page, (n) => n.elementId?.includes?.(`|${words}|`) && n.handlers.on_size_change))
    n.handlers.on_size_change({ width: 600, height: 30 * lines(text(n)) }, cx);
}
const LONGER = LONG.replace("\n\nb\n", "\n\nb!\n").replace("\n\nc\n", "\n\nc!\n").replace("\n\nf", "\n\nf!");

test("a section that's all new has a dot before its heading and no blue, and new words among old ones keep theirs", async () => {
  const was = ["# Long", "Top.", "## One", "a", "b", "## Two", "c", "d", "## Three", "e", "f"].join("\n\n"),
    now = was
      .replace("\n\nb\n", "\n\nb\n\nadded here\n")
      .replace("## Three", "## Fresh\n\nall of it\n\n### Under it\n\nthis too\n\n## Three"),
    { docs, draw, press } = await reread("dots.md", was, now),
    dots = () => findAll(draw(), (n) => String(n.elementId ?? "").startsWith("new-in-")),
    at = (words) => docs.doc().blocks.findIndex(({ text }) => text === words) + 1;
  assert.deepEqual(
    dots().map((n) => n.elementId),
    ["Fresh", "Under it"].map((words) => `new-in-${key("dots.md")}|${at(words)}`),
    "a heading inside a new section has its own, or it would look like an old one",
  );
  assert.match(style(dots()[0], "accessibility_label"), /^New since /);
  assert.deepEqual(
    findAll(draw(), (n) => text(n) === "New" && n.elementId).map((n) => n.elementId),
    [`${key("dots.md")}|${at("added here")}-note-0`],
    "and only what's new among the old says so beside it",
  );
  assert.deepEqual(
    filled(draw()).map((n) => n.elementId),
    [docs.boxOf(docs.doc(), at("added here"))],
  );
  assert.equal(docs.changesIn(docs.doc()) > 1, true, "both are still there to step to");
  press("highlights");
  assert.equal(dots().length, 0, "the switch hides it with the rest");
});

test("advice that moved is crossed out on the choice it left, and marked on the one it went to", async () => {
  const doc = (a, b) =>
      `# Pick\n\nVerdict: needs you: 1\n\n## 1. Which one?\n\n- **1a. Red.** ${a}\n- **1b. Green.** ${b}\n\n## Rest\n\nThe last words of it.\n\n${"And a good many more words that stay just as they were. ".repeat(6)}`,
    { draw, press } = await reread(
      "advice.md",
      doc("Recommended: it's calm.", "It's loud."),
      doc("It's calm.", "Recommended: it's loud."),
    ),
    tags = () =>
      findAll(
        draw(),
        (n) =>
          text(n) === "Recommended" && n.calls?.some(([name]) => name === "font_medium" || name === "line_through"),
      )
        .map((n) => [Boolean(n.calls.some(([name]) => name === "line_through")), style(n, "bg")])
        .filter(([gone, bg]) => gone || bg);
  assert.deepEqual(tags(), [
    [true, undefined],
    [false, lookOf(dress(theme())).marks.fresh.strong],
  ]);
  press("highlights");
  assert.deepEqual(tags(), [], "hidden with the rest");
});

test("a choice whose name and reason both changed says once what it was", async () => {
  const doc = (a) =>
      `# Pick\n\nVerdict: needs you: 1\n\n## 1. Which one?\n\n- **1a. ${a}\n- **1b. Green one.** It's loud.\n\n## Rest\n\nThe last words of it.\n\n${"And a good many more words that stay just as they were. ".repeat(6)}`,
    { draw } = await reread(
      "both.md",
      doc("Red paint.** Calm, and it dries in a day out here."),
      doc("Blue tiles.** Cold, and it dries in a day out here."),
    ),
    said = findAll(draw(), (n) => n.kind === "text_view" && /tiles|Cold/.test(n.arg.text)).map(({ arg }) =>
      arg.text.replace(/\u200a/g, "").replace(/\u00a0/g, " "),
    );
  assert.equal(said.length, 2, said.join("\n"));
  assert.equal(said.join(" ").match(/Red/g)?.length, 1, said.join("\n"));
  assert.equal(said.join(" ").match(/Calm/g)?.length, 1, said.join("\n"));
});

test("a draft with lines removed since reading opens as Code until highlights are hidden", async () => {
  const body = (extra) =>
      `# Terms\n\nIntro.\n\n\`\`\`md\nOne.\n\nTwo.\n\nThree.\n\n${extra}Pay in 30 days.\n\nThanks.\n\`\`\`\n\nEnd.`,
    { draw, press } = await reread("terms.md", body("Old offer.\n"), body("")),
    source = () => findAll(draw(), (n) => n.kind === "text_view" && n.arg.text.includes("Pay in 30 days."));
  assert.equal(source().length, 1);
  press("highlights");
  assert.equal(source().length, 0);
  assert.ok(find(draw(), `draft-more-${key("terms.md")}|2`));
});

test("a copy from code that's drawn without its old lines has every line there is", async () => {
  const long = `const words = "三つのランタン ${"and a good many more words that run on ".repeat(6)}";`,
    doc = (line) => `# Code\n\nTop.\n\n\`\`\`js\nfirst()\n${line}\n${long}\nlast()\n\`\`\`\n\nThe end.`,
    { docs, draw, cx } = await reread("wraps.md", doc("old(1)"), doc("fresh(2)"));
  docs
    .codeAt(
      docs.doc(),
      docs.doc().blocks.findIndex(({ kind }) => kind === "code"),
    )
    ?.wrap?.click?.(cx);
  const [el] = findAll(draw(), (n) => n.kind === "text_view" && /first\(\)/.test(n.arg.text)),
    { text: drawn } = el.arg,
    [from, to] = [drawn.indexOf("first()"), drawn.indexOf("last()") + 6];
  el.handlers.on_selection_change(
    { text: drawn.slice(from, to), range: { start: from, end: to }, position: { x: 200, y: 300 } },
    cx,
  );
  assert.equal(docs.copied(), `first()\nfresh(2)\n${long}\nlast()`);
});

test("what's copied and commented on beside old words in the card is only what's there", async () => {
  const doc = (more) =>
      `# Pick\n\n**TL;DR:**\n\n- Alpha is what we say now in it.\n\n${more}- Gamma stays right where it was all along.\n\n## Rest\n\n${"And a good many more words that stay just as they were. ".repeat(6)}`,
    { docs, draw, cx } = await reread(
      "card.md",
      doc('Some "other" words that go away, all of them, to it.\n\n'),
      doc(""),
    ),
    sweep = (which, words) =>
      findAll(draw(), (n) => n.kind === "text_view" && which.test(n.arg.text))[0].handlers.on_selection_change(
        words && { text: words, range: { start: 2, end: 2 + words.length }, position: { x: 200, y: 300 } },
        cx,
      ),
    on = () => docs.quoteAt(docs.doc())?.on;
  docs.pane ??= { x: 0, y: 0 };
  sweep(/Alpha/, "what we say now in it.");
  const alone = on();
  assert.equal(typeof alone, "number");
  sweep(/go away/, "Some “other” words");
  assert.equal(docs.copied(), "what we say now in it.");
  assert.equal(on(), alone);
  sweep(/Alpha/, null);
  sweep(/go away/, "Some “other” words that go away, all of them, to\u00a0it.");
  assert.equal(docs.copied(), 'Some "other" words that go away, all of them, to it.');
});

test("a comment on removed words keeps just that passage readable until the box closes", async () => {
  const doc = (a, b) =>
      `# Labels\n\n## Which\n\nPick ${a} colors for the labels and ${b} icons for the cards.\n\n${"The board stays the same. ".repeat(15)}`,
    { docs, draw, cx, press } = await reread("labels.md", doc("three", "seven"), doc("four", "six"));
  docs.pane = { x: 0, y: 0 };
  const marks = docs.motion.marks,
    key = [...marks.wants.keys()].find((key) => key.includes("three"));
  marks.keep(
    key,
    [0, 1, 1, 2, 3].map((i, n) => ({
      ref: { i },
      x: 0,
      y: n * 26,
      width: 60,
      height: 26,
      first: n !== 2,
      last: n !== 1,
    })),
  );
  const clear = () =>
    findAll(draw(), (n) => n.elementId?.includes("-read-fill-")).map((n) => style(n, "opacity") === 1);
  assert.deepEqual(clear(), [false, false, false]);
  const [words] = findAll(draw(), (n) => n.kind === "text_view" && n.arg.text.includes("seven")),
    start = words.arg.text.indexOf("seven");
  words.handlers.on_selection_change(
    { text: "seven", range: { start, end: start + 5 }, position: { x: 200, y: 300 } },
    cx,
  );
  press("comment-quote");
  assert.equal(docs.comments.input.value(), '"seven": ');
  assert.deepEqual(clear(), [false, true, true]);
  docs.comments.cancel(docs.doc());
  assert.deepEqual(clear(), [false, false, false]);
});

test("what stood there before is beside what changed, and what was taken out leaves a line where it stood", async () => {
  const was = ["# Long", "Top.", "It costs $40 a month.", "We drop this one.", "The last."].join("\n\n"),
    { docs, draw, press, cx } = await reread(
      "olds.md",
      was,
      was.replace("$40", "$65").replace("We drop this one.\n\n", ""),
    ),
    out = () => find(draw(), `${key("olds.md")}|3-over-gone`);
  const line = findAll(draw(), (n) => n.kind === "text_view" && /It costs/.test(n.arg.text))[0],
    { text: drawn } = line.arg;
  assert.equal(drawn.replace(/\u200a/g, "").replace(/\u00a0/g, " "), "It costs ~~\\$40~~ \\$65 a month.");
  assert.deepEqual(
    marked(draw()).map(([from, to]) => drawn.slice(from, to)),
    ["\\$65"],
  );
  assert.equal(docs.changesIn(docs.doc()), 1, "side by side, so one stop");
  assert.match(text(out()), /Taken out/);
  assert.match(text(out()), /We drop this one\./);
  // Selected across both, a copy has only what the doc says now.
  const sweep = (el, words) =>
    el.handlers.on_selection_change(
      { text: words, range: { start: 0, end: words.length }, position: { x: 200, y: 300 } },
      cx,
    );
  sweep(line, drawn.replace(/\\|~~/g, "")); // As Herdr says it.
  sweep(findAll(out(), (n) => n.kind === "text_view")[0], "We drop this one.");
  assert.equal(docs.copied(), "It costs $65 a month.");
  // From inside the old words, Herdr says only where it starts.
  const from = drawn.indexOf("40");
  line.handlers.on_selection_change(
    { text: "40\u200a$65 a month.", range: { start: from, end: drawn.length }, position: { x: 200, y: 300 } },
    cx,
  );
  assert.equal(docs.copied(), "$65 a month.");
  // And one that ends in them, after a piece that's there, has only that piece.
  line.handlers.on_selection_change(null, cx);
  const [first] = findAll(draw(), (n) => n.kind === "text_view" && n.arg.text === "Top.");
  sweep(first, "Top.");
  line.handlers.on_selection_change(
    { text: "40", range: { start: from, end: from + 2 }, position: { x: 200, y: 300 } },
    cx,
  );
  assert.equal(docs.copied(), "Top.");
  press("highlights");
  assert.equal(out(), null, "hidden with the rest");
});

test("what a mark says never lies on a picture or a table, however far one reaches into the margin", async () => {
  const wide = `| ${"A long name of a column | ".repeat(9)}\n| ${"--- | ".repeat(9)}\n| ${"Some words in it | ".repeat(9)}`,
    before = [
      "# Long",
      wide,
      ...Array.from({ length: 30 }, (_, i) => `Part ${i} says who waters which bed.`),
      "![In June](b.png)",
    ],
    now = [before[0], ...before.slice(2, 12), "![All new](a.png)", ...before.slice(12, -1), wide, "![In July](b.png)"],
    { docs, draw } = await reread("wide.md", before.join("\n\n"), now.join("\n\n")),
    doc = docs.doc(),
    said = new Set();
  for (const [src, width, height] of [
    ["a.png", 1920, 1956],
    ["b.png", 1400, 650],
  ])
    docs.images.set(`${doc.key}|${src}`, { hash: doc.hash, path: src, size: { width, height } });
  docs.height = 2160;
  for (const width of [700, 1000, 1200, 1470, 1920, 2600]) {
    docs.width = width;
    const page = draw(),
      across = docs.across(doc);
    for (const [i, block] of doc.blocks.entries()) {
      if (!["image", "table"].includes(block.kind)) continue;
      const note = find(page, `${doc.key}|${i + 1}-note-0`),
        { inset, room } = docs.marginBy(doc, i, across);
      if (block.kind === "image") assert.equal(inset, docs.pictureBox(doc, i, across).out);
      assert.equal(Boolean(note), room > 0 && Boolean(docs.tinted[i]), `${block.kind} at ${width}`);
      if (!note) continue;
      said.add(text(note));
      const ends = style(note, "left") + style(note, "w");
      assert.ok(ends <= -inset - 14, `${text(note)} ends at ${ends}, over what starts at ${-inset}, ${width} wide`);
      assert.ok(style(note, "left") >= -docs.marginLeft, `${text(note)} starts off the page at ${width}`);
    }
  }
  assert.deepEqual([...said].sort(), ["Moved down", "New caption", "New picture"]);
});

test("only wide tables and unwrapped code get sideways bars in the reader", async () => {
  const table = (n) => `| ${"Long column name | ".repeat(n)}\n| ${"--- | ".repeat(n)}\n| ${"Text | ".repeat(n)}`;
  const { docs, draw, cx } = await open(
    { "one.md": `# One\n\n${table(2)}\n\n${table(14)}\n\n\`\`\`js\nconst long = "${"x".repeat(600)}";\n\`\`\`` },
    { width: 720 },
  );
  docs.show(key("one.md"), cx);
  const bars = () =>
    findAll(draw(), (n) => /^(table|code)-.*-bar$/.test(n.elementId ?? "")).map((n) => n.elementId.split("-")[0]);
  draw();
  cx.soon(cx);
  assert.deepEqual(bars(), ["table", "code"]);
});

test("a doc with a wide table opens as the first one a page shows, and goes by its own changes after another", async () => {
  const wide = `| ${"A long name of a column | ".repeat(9)}\n| ${"--- | ".repeat(9)}\n| ${"Some words in it | ".repeat(9)}`,
    doc = (title) =>
      `# ${title}\n\nVerdict: good.\n\n${["One", "Two", "Three"].map((name) => `## ${name}\n\n${wide}`).join("\n\n")}\n`,
    { docs, draw, cx } = await open({ "first.md": doc("First"), "next.md": doc("Next") });
  docs.height = 900;
  const { reachesList } = docs;
  let known = 0;
  docs.reachesList = function (its, ...rest) {
    known++;
    assert.equal(this.tinted, this.tintedIn(its), `${its.title} at ${this.width}`);
    return reachesList.call(this, its, ...rest);
  };
  for (const name of ["first.md", "next.md"]) {
    docs.show(key(name), cx);
    known = 0;
    for (const width of [1400, 1600, 1920, 1200]) {
      docs.width = width;
      draw();
    }
    assert.ok(known, "whether a table reaches the list of sections was asked");
  }
});

test("a doc opened from the list after a restart shows what stood there right away, and one with only bold in it nothing", async () => {
  const was = ["# Long", "Top.", "It costs $40 a month.", "It stays."].join("\n\n"),
    first = await reread("olds.md", was, was.replace("$40", "$65")),
    said = () => first.docs.was?.marks.flat().find(Boolean)?.was;
  first.draw();
  assert.equal(said(), "$40");
  delete globalThis[Symbol.for("tc-docs.old-texts")]; // As a new start does.
  first.docs.show(null, first.cx);
  first.docs.show(key("olds.md"), first.cx);
  await settle();
  first.draw();
  assert.equal(said(), "$40");

  const bold = await reread("bold.md", was, was.replace("It stays.", "It **stays**."));
  assert.equal(bold.docs.changesIn(bold.docs.doc()), 0);
  assert.equal(find(bold.draw(), "since-read"), null);
});

test("a line under a new section doesn't make it an old one", async () => {
  const was = ["# Long", "Top.", "## One", "a", "---", "## Two", "b"].join("\n\n"),
    now = was.replace("## Two", "## Fresh\n\nall of it\n\n---\n\n## Two"),
    { draw } = await reread("ruled.md", was, now);
  assert.equal(findAll(draw(), (n) => String(n.elementId ?? "").startsWith("new-in-")).length, 1);
  assert.equal(filled(draw()).length, 0);
});

test("with what changed hidden its steps leave the bar and the count stays, in any pane", async () => {
  const { docs, draw, press, bar } = await reread("long.md", LONG, LONGER),
    doc = docs.doc(),
    said = bar(),
    rows = () => kids(find(draw(), `float-${doc.key}-in`)).length;
  for (const width of [1400, 700, 420, 300]) {
    docs.width = width;
    const all = rows();
    press("highlights");
    assert.deepEqual([bar(), rows(), Boolean(find(draw(), "highlights"))], [null, all, true], `${width} wide`);
    press("highlights");
  }
  docs.width = 1400;
  press("highlights");
  assert.equal(docs.tintedIn(doc).length, 0);
  assert.ok(find(draw(), "comment-whole"), "and the comment button stays");
  press("highlights");
  assert.equal(docs.tintedIn(doc).length > 0, true);
  assert.equal(bar(), said);
});

test("when a change count sits above Send, both end at the right edge", async () => {
  const { docs, draw, press } = await reread("long.md", LONG, LONGER);
  docs.width = 420;
  docs.comments.tick(docs.doc());
  press("end-love");
  const lines = kids(find(draw(), `float-${docs.doc().key}-in`));
  assert.ok(find(lines[0], "changes-words") && find(lines.at(-1), "answers-send"), lines.map(text).join(" | "));
  assert.ok(style(find(lines[0], "changes-words"), "justify_end"), "change count ends above Send");
  assert.ok(style(lines.at(-1), "justify_between"), "Send ends the second row");
});

test("showing or hiding what changed keeps the line being read where it is", async () => {
  const was = ["# Long", "Top.", "We drop this one.", ...Array.from({ length: 12 }, (_, i) => `Line ${i}.`)].join(
      "\n\n",
    ),
    { docs, scroll, press, measure, lands } = await reread("held.md", was, was.replace("We drop this one.\n\n", ""));
  scroll.y = 1000;
  press("highlights");
  assert.equal(docs.highlighted(docs.doc()), false);
  measure((i) => (i === 1 ? 120 : 200)); // The line that was taken out had stood there.
  assert.equal(lands(), 920);
});

test("the bar counts what changed since the doc was read, and steps to each", async () => {
  const { docs, scroll, bar, draw, press, lands } = await reread("long.md", LONG, LONGER),
    count = () => find(draw(), "highlights");
  assert.equal(bar(), "3 not seen yet");
  assert.equal(text(count()), "3 changes");
  assert.match(style(count(), "accessibility_label"), /^Hide 3 changes since \d+:\d\d[ap]m$/);
  assert.match(
    text(find(docs.render(context()), "since-read")),
    /^3 changes since you read it/,
    "the same count at the top",
  );
  press("changes-next");
  assert.equal(bar(), "1 of 3");
  assert.equal(text(count()), "3 changes", "which stays as it is, so the arrows do too");
  assert.match(text(find(docs.render(context()), "changes-bar")), /^1 of 3Words added$/);
  // Its piece starts 800 down, and it lands a quarter down what shows over the bar, 338 of a view of 400.
  assert.equal(lands(), 715);
  scroll.y = 715;
  press("changes-next");
  assert.deepEqual(
    [bar(), lands()],
    ["2 of 3", 976],
    "with its heading in view, 1000 down, and higher since the two fill the view",
  );
  press("changes-next");
  press("changes-next");
  assert.equal(bar(), "3 of 3", "past the last it stays there");
  press("changes-back");
  assert.equal(bar(), "2 of 3");
});

test("the time the count says on hover is when the version it compares with was read, through read and unread", async (t) => {
  const read = new Date();
  read.setDate(read.getDate() - 1);
  read.setHours(22, 49, 0, 0);
  const real = Date.now,
    back = real() - read.getTime(),
    clock = t.mock.method(Date, "now", () => real() - back); // It still runs.
  const { docs, cx, files, measure, draw } = await reread("timed.md", LONG, LONGER),
    bar = () => style(find(draw(), "highlights"), "accessibility_label"),
    said = "Hide 3 changes since yesterday 10:49pm";
  clock.mock.restore();
  assert.equal(bar(), said);
  docs.toggleRead(docs.doc());
  assert.equal(bar(), said, "read now, and still against the version before");
  docs.toggleRead(docs.doc());
  assert.equal(bar(), said, "and unread again");
  docs.toggleRead(docs.doc());
  files["timed.md"] = LONGER.replace("\n\nd\n", "\n\nd!\n");
  await docs.load(cx);
  measure();
  assert.match(bar(), /^Hide 1 change since \d/, "against the version read just now");
});

test("a command marks docs read or done by path, without showing them", async () => {
  const { docs } = await open(DOCS, { props: SIDEBAR, ...here });
  host.ran.length = 0;
  const status = (name) => {
    const s = host.state.shared["tc.docs"],
      doc = docs.doc(key(name));
    return [s.seen[doc.key] === doc.hash, s.done[doc.key] === doc.verdict?.text && doc.verdict != null];
  };
  host.command(`tc-docs.mark-read=${PLANS}/asks.md|${PLANS}/report.md|${PLANS}/nope.md`);
  await settle();
  await settle();
  assert.deepEqual(
    [status("asks.md"), status("report.md")],
    [
      [true, false],
      [true, false],
    ],
    "one that asks still asks",
  );
  host.command(`tc-docs.mark-done=${PLANS}/asks.md`);
  await settle();
  await settle();
  assert.deepEqual([status("asks.md"), host.ran], [[true, true], []]);
});

test("the sidebar hears which docs are worth a read, until one is opened or waved off", async () => {
  const worth = (title) =>
    `# ${title}\n\nVerdict: good, nothing for you\n\n**Worth knowing:** Wait for the session.\n\n![a](a.png)\n\n${"Some words on it. ".repeat(60)}\n`;
  const { docs, cx } = await open({ "a.md": worth("A"), "b.md": worth("B") }, { props: SIDEBAR, ...here }),
    listed = () => host.state.shared["tc.docs.reads"].map(({ title }) => title).sort(),
    say = async (command) => {
      host.command(`tc-docs.${command}`);
      await settle();
      await settle();
    };
  assert.deepEqual(listed(), ["A", "B"]);
  await say(`wave-off=${PLANS}/a.md`);
  await docs.load(cx);
  assert.deepEqual(listed(), ["B"]);
  await say(`wave-back=${PLANS}/a.md`);
  assert.deepEqual(listed(), ["A", "B"]);
  await say(`read-worth=${PLANS}/a.md`);
  assert.deepEqual(listed(), ["B"], "a press there is enough");
  const files = { "a.md": worth("A"), "b.md": worth("B") },
    page = await open(files, here),
    save = async (body) => {
      files["b.md"] = body;
      await page.docs.load(page.cx);
    };
  page.docs.runCommand("open=b.md", page.cx);
  pass(2, page);
  assert.deepEqual([listed(), statusOf(page, "b.md")], [["A"], "unread"], "a look is enough, and Docs keeps its dot");
  page.docs.show(null, page.cx);
  await save(`${worth("B")}\nOne more line.\n`);
  assert.deepEqual(listed(), ["A"]);
  await save(worth("B").replaceAll("Some words on it.", "All of it is new."));
  assert.deepEqual(listed(), ["A", "B"], "most of it is new");
});

test("a short name that fits several docs marks none of them, and one that fits a single doc still works", async (t) => {
  const { docs } = await open(
    { "nav/plan.md": DOCS["asks.md"], "menu/plan.md": DOCS["asks.md"], "menu/report.md": DOCS["report.md"] },
    { props: SIDEBAR, ...here },
  );
  const done = (name) => host.state.shared["tc.docs"].done[docs.doc(key(name)).key] !== undefined,
    said = t.mock.method(console, "log", () => {});
  host.command("tc-docs.mark-done=plan.md");
  await settle();
  await settle();
  assert.deepEqual([done("nav/plan.md"), done("menu/plan.md")], [false, false]);
  assert.match(said.mock.calls.at(-1).arguments[0], /plan\.md fits 2 docs, so it needs its full path/);
  host.command("tc-docs.mark-done=menu/plan.md");
  await settle();
  await settle();
  assert.deepEqual([done("nav/plan.md"), done("menu/plan.md")], [false, true]);
});

// What takes a moment, like a card folding away, is over at once: each wait is skipped on the clock too, and `over` draws until it is.
let skipped = 0;
const { now } = Date;
Date.now = () => now() + skipped;
const hurry = (cx) => {
    cx.timer.after = (ms, then) => {
      skipped += ms;
      then(cx);
    };
  },
  over = (draw) => {
    for (let i = 0; i < 4; i++) draw();
  };
// The same a step at a time: `waits` keeps what is due, and `runs` goes through it, drawing as it goes.
const keeps = (cx) => {
  const waits = [];
  cx.timer.after = (ms, then) =>
    waits.push((cx) => {
      skipped += ms;
      then(cx);
    });
  return waits;
};
const runs = (waits, draw, cx) => {
  for (let i = 0; waits.length && i < 50; i++) {
    waits.shift()(cx);
    draw();
  }
};
test("only sections with children have a chevron, and opening one leaves the reader and narrow menu alone", async () => {
  for (const width of [1700, 580]) {
    const { docs, draw, cx } = await open(
      {
        "one.md":
          "# One\n\n## Start\n\nHello\n\n## A heading long enough to wrap onto several lines\n\n### Detail\n\nMore\n\n## Last\n\nEnd",
      },
      { width },
    );
    click(find(draw(), `doc-${key("one.md")}`), cx);
    const waits = keeps(cx);
    docs.contents = width < 600;
    const at = (text) => docs.doc().blocks.findIndex((b) => b.text.startsWith(text)),
      head = at("A heading"),
      child = at("Detail"),
      arrow = () => find(draw(), `expand-${head}`);
    assert.ok(find(draw(), `to-${head}`));
    assert.ok(!find(draw(), `expand-${at("Start")}`));
    assert.ok(arrow(), "the closed section shows a chevron");
    const before = docs.jumpedTo;
    click(arrow(), cx);
    assert.ok(find(draw(), `to-${child}`));
    assert.equal(docs.jumpedTo, before);
    assert.equal(docs.contents, width < 600);
    click(arrow(), cx);
    runs(waits, draw, cx);
    assert.ok(!find(draw(), `to-${child}`));
    click(find(draw(), `to-${head}`), cx);
    await new Promise(setImmediate); // Beside the text it's in a view of its own, and the page does what a press there asks.
    assert.equal(docs.jumpedTo, head);
    assert.ok(!docs.contents);
    if (width > 600) assert.ok(find(draw(), `to-${child}`));
  }
});

// Its view keeps the presses of its last draw, and picking the doc that's up already changed nothing it's drawn by, so each press threw.
test("a section and an arrow beside a doc still work once the doc that's up is picked again", async () => {
  const { docs, draw, cx } = await open(
    { "one.md": "# One\n\n## Start\n\nHello\n\n## Middle\n\n### Detail\n\nMore\n\n## Last\n\nEnd" },
    { width: 1700 },
  );
  click(find(draw(), `doc-${key("one.md")}`), cx);
  const middle = docs.doc().blocks.findIndex((b) => b.text === "Middle"),
    look = () => docs.pairs.views.now.get(`outline-${docs.doc().key}`).look;
  let page = draw();
  const was = look();
  docs.show(docs.active, cx);
  click(find(page, `expand-${middle}`), cx);
  assert.equal(docs.unrolled.open, middle);
  docs.show(docs.active, cx);
  click(find(page, `to-${middle}`), cx);
  await new Promise(setImmediate);
  assert.equal(docs.jumpedTo, middle);
  docs.show(docs.active, cx);
  page = draw();
  assert.notEqual(look(), was, "its headings are as they were at first, so it's drawn again");
});

// The page draws at each step of a scroll, and the list beside it took 7ms of the 19 (2026-12-31).
test("the list beside a doc is drawn again for another section, a change or an answer, and not for a step of a scroll", async () => {
  const { docs, draw, cx } = await open(
    {
      "one.md":
        "# One\n\nVerdict: needs you, 1a.\n\n## Start\n\n**1. Which one?**\n\n- **a) Left** (my pick)\n- **b) Right**\n\n## Middle\n\n### Detail\n\nMore\n\n## Last\n\nEnd",
    },
    { width: 1700 },
  );
  click(find(draw(), `doc-${key("one.md")}`), cx);
  const at = (text) => docs.doc().blocks.findIndex((b) => b.text?.startsWith(text)),
    look = () => {
      draw();
      return docs.pairs.views.now.get(`outline-${docs.doc().key}`).look;
    };
  const is = (jumpedTo) => {
    docs.jumpedTo = jumpedTo;
    return look();
  };
  const first = is(at("Start"));
  assert.equal(is(at("Start") + 1), first, "a step on in the same section");
  assert.notEqual(is(at("Middle")), first);
  assert.notEqual(is(at("Detail")), is(at("Middle")), "a heading under it");
  assert.equal(is(at("Start")), first);
  const { tinted } = docs;
  docs.tintedIn = () => docs.doc().blocks.map((_, i) => (i === at("End") ? [] : undefined));
  const changed = look();
  assert.notEqual(changed, first, "a change");
  docs.isWet = () => false;
  assert.notEqual(look(), changed, "one you have seen by now");
  docs.tintedIn = () => tinted;
  assert.equal(look(), first);
  click(
    find(draw(), `pick-${at("Which one")}-a`) ??
      findAll(draw(), (n) => /a$/.test(n.elementId ?? "") && n.handlers?.on_click)[0],
    cx,
  );
  assert.notEqual(look(), first, "an answer");
});

test("a pull request's link is drawn as it's written and asks where, in a line, a table and a quote, and a row goes to GitHub", async () => {
  const pull = "https://github.com/ada/shop/pull/12",
    { docs, draw, cx } = await open({
      "one.md": `# One\n\nSee [these edits](${pull}) or this.\n\n> Said in [a quote](${pull}).\n\n| Fix |\n| --- |\n| [in a table](${pull}) |\n\nThe end.`,
    });
  const { tellKept } = await loadMod("../shared/tell.js"),
    opened = () => host.ran.filter(([name]) => name === "openOverlay").map(([, spec]) => spec.props.target?.url);
  click(find(draw(), `doc-${key("one.md")}`), cx);
  for (const words of [/these edits/, /table\]/, /quote\]/]) {
    const text = findAll(draw(), (n) => n.kind === "text_view" && words.test(n.arg.text))[0];
    assert.doesNotMatch(text.arg.text, /Changes/);
    tellKept("tc.checkouts", { "github.com/ada/shop": { folder: "/code/shop", on: null } });
    host.ran.length = 0;
    text.handlers.on_link_click(pull, cx);
    assert.deepEqual(opened(), [pull]);
    tellKept("tc.checkouts", {});
    text.handlers.on_link_click(pull, cx);
    assert.deepEqual([opened(), host.ran.at(-1)], [[pull], ["open_url", pull]]);
  }
  tellKept("tc.checkouts", { "github.com/ada/shop": { folder: "/code/shop", on: null } });
  host.ran.length = 0;
  docs.openLink(pull, { path: "" })(cx); // As a request's button on Home does.
  assert.deepEqual(host.ran, [["open_url", pull]]);
});

test("a link to another doc opens it here, and a website goes to the browser", async () => {
  const { docs, draw, cx } = await open();
  click(find(draw(), `doc-${key("asks.md")}`), cx);
  const links = findAll(draw(), (n) => n.kind === "text_view" && /the report/.test(n.arg.text))[0];

  links.handlers.on_link_click("https://example.com", cx);
  assert.deepEqual(host.ran.at(-1), ["open_url", "https://example.com"]);

  links.handlers.on_link_click("report.md", cx);
  assert.equal(docs.active, key("report.md"));
});

test("open docs and the one showing come back after a restart", async () => {
  const { draw, cx } = await open();
  click(find(draw(), `doc-${key("asks.md")}`), cx);
  click(find(draw(), "back"), cx);
  click(find(draw(), `doc-${key("report.md")}`), cx);

  const again = await page();

  assert.deepEqual(again.docs.open, [key("asks.md"), key("report.md")]);
  assert.equal(again.docs.active, key("report.md"));
  assert.ok(find(again.draw(), `scroll-${key("report.md")}`));
});

// The clock has moved on, for what goes by which came first.
const later = () => {
  skipped += 3;
  return settle();
};
// How many docs the sidebar is told are unread, which it is right after a draw.
const unreadIn = ({ draw, cx }) => {
  draw();
  cx.soon(cx);
  assert.equal(host.state.shared["tc.docs.unread"], undefined, "a write draws every panel");
  return saidOf("tc.docs.unread") ?? 0;
};

const button = (tree, page) => find(tree, `page-${page}`);
test("the sidebar's line goes without an error", async () => {
  const { docs, cx } = await open(DOCS, { props: SIDEBAR });
  docs.close(cx);
});

const SESSION = { focused: { tab: "tab1", pane: "p1" }, panes: [{ pane: "p1", tab: "tab1", terminal: "t1" }] };

test("a layout from before the part got its name still has the page buttons in the sidebar, and no page there", async () => {
  const layout = sidebarAt(48);
  for (const props of [{ part: "row" }, SIDEBAR]) {
    const { docs, draw, cx } = await open(DOCS, { ...SESSION, props, layout });
    const drawn = draw();
    assert.ok(find(drawn, "pages-part") && button(drawn, "docs"), props.part);
    assert.equal(find(drawn, "docs-list"), null);
    docs.close(cx);
  }
  const { draw } = await open(DOCS, SESSION);
  assert.equal(find(draw(), "pages-part"), null, "a page isn't the sidebar's");
});

test("a page's button opens it in its own tab, or under the session, which keeps the keyboard, and pressed again closes nothing", async () => {
  const { draw, cx } = await open(DOCS, { props: SIDEBAR, ...SESSION });
  for (const [page, name] of [
    ["docs", "Docs"],
    ["home", "Home"],
  ]) {
    host.ran.length = 0;
    click(button(draw(), page), cx);
    const { page: asked = "docs", path } = saidNow["tc.docs.open"];
    assert.deepEqual(
      [host.ran, asked, path],
      [[["tab.new", { mod: "tc-docs", name }]], page, page === "docs" ? null : undefined],
      "Docs at its list",
    );
  }

  host.ran.length = 0;
  host.state.shared["tc.docs.opens-in"] = "below";
  click(button(draw(), "docs"), cx);
  assert.deepEqual(host.ran, [
    ["pane.split", { direction: "down", mod: "tc-docs", pane: "p1" }],
    ["pane.focus", { pane: "p1" }],
  ]);

  host.state.panes = [...SESSION.panes, { pane: "p2", mod: "tc-docs", tab: "tab1" }];
  host.ran.length = 0;
  click(button(draw(), "home"), cx);
  assert.deepEqual(
    [moves(), saidNow["tc.docs.open"].page, saidNow["tc.docs.shows"].p2],
    [[], "home", "home"],
    "another page's takes its place where it is",
  );
  for (const page of ["home", "docs", "docs"]) click(button(draw(), page), cx);
  assert.deepEqual(moves(), [], "and pressed again it closes nothing");
});

test("a page on half the window has a × of its own that closes only that half, and one in its own tab has none", async () => {
  const { docs, cx, draw } = await open(DOCS, {
    ...SESSION,
    panes: [...SESSION.panes, { pane: "p2", mod: "tc-docs", tab: "tab1" }],
  });
  const cross = () => find(draw(), "close-half");
  for (const [page, says] of [
    ["home", "Close Home"],
    [key("asks.md"), "Close Docs"],
  ]) {
    docs.show(page, cx);
    assert.equal(cross().tip, says);
  }
  docs.width = 400;
  assert.ok(cross(), "a narrow pane too");
  click(cross(), cx);
  assert.deepEqual(host.ran, [["pane.close", { pane: "p2" }]]);
  host.state.panes = [{ pane: "p2", mod: "tc-docs", tab: "tab1" }];
  assert.equal(cross(), null);
});

test("only the page in the tab that was asked turns to what was asked for", async () => {
  const w = await tabbed(DOCS, [
      { id: "tab1", name: "Docs", named: true },
      { id: "tab2", name: "Docs", named: true },
    ]),
    [one, two] = w.pages,
    { openPage } = await loadMod("../shared/open-page.js");
  w.tick(4);
  w.front(1);
  w.tick(4);
  assert.deepEqual([one.page.at, two.page.at], ["tab1", "tab2"]);
  openPage("home");
  for (const { page, cx } of w.pages) page.takeHandoff(cx);
  assert.deepEqual([one.page.pageId(), two.page.pageId()], ["docs", "home"]);
  assert.deepEqual(w.tick(3), ["Docs", "Docs"], "naming a tab draws every panel, so it waits until you stay");
  assert.deepEqual(w.tick(20), ["Docs", "Home"], "and then its tab says so");
});

const two = () =>
  tabbed({ ...DOCS, "pick.md": "# A second pick\n\nText.\n" }, [
    { id: "tab1", name: "Docs", named: true },
    { id: "tab2", name: "Docs", named: true },
  ]);
const everyTick = (w) => {
  for (const { page, cx } of w.pages) page.takeHandoff(cx);
};

test("a button still turns the page while the docs can't be read", async () => {
  const w = await two(),
    [{ page, cx }] = w.pages,
    { openPage } = await loadMod("../shared/open-page.js");
  saidNow["tc.docs.shows"] = { tab1: "agents" };
  const list = page.docs;
  page.docs = null;
  w.tick(4);
  page.sayShown();
  assert.equal(saidNow["tc.docs.shows"].tab1, "agents", "what the tab had is kept until it's back on it");
  openPage("activity");
  everyTick(w);
  assert.equal(page.pageId(), "activity");
  page.docs = list;
  w.tick(2);
  assert.equal(page.pageId(), "activity", "and stays when the list comes");
});

test("a name Herdr refuses holds nothing else up, and a computer still loading keeps what its tabs showed", async () => {
  const w = await two(),
    { namePanes } = await loadMod("../shared/open-page.js"),
    { sayPage } = await loadMod("../shared/pages.js");
  saidNow["tc.docs.shows"] = { tab1: "home", "mini/tab7": "agents", gone: "activity" };
  let asks = 0;
  host.refuse = (command) => command === "pane.rename" && ++asks > 0;
  try {
    namePanes(1000);
    for (const at of [1300, 3900]) namePanes(at);
    assert.equal(asks, 0, "Herdr draws the whole window for a name, so a page turned to has to stay up first");
    assert.doesNotThrow(() => namePanes(4100));
    const once = asks;
    for (const at of [4150, 4220]) namePanes(at);
    assert.ok(once > 0 && asks === once, "every page asks at each tick, and one of them does it for all");
    namePanes(4300);
    assert.equal(asks, 2 * once);
  } finally {
    host.refuse = null;
  }
  host.state.machines = [
    { name: null, layout: "ready" },
    { name: "mini", layout: "loading" },
  ];
  sayPage("p1", "docs");
  assert.deepEqual(saidNow["tc.docs.shows"], { tab1: "home", "mini/tab7": "agents", p1: "docs" });
});

test("after a reload each tab has the page it had, whichever one was looked at last", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }]),
    [{ page }] = w.pages;
  page.active = "home";
  saidNow["tc.docs.shows"] = { tab1: "agents" };
  w.tick(4);
  assert.equal(page.pageId(), "agents");
});

test("a tab the command palette made shows the page it names, or gives way to the one its space has", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Home", named: true }]);
  w.tick(4);
  assert.equal(w.pages[0].page.pageId(), "home");

  const two = await tabbed(DOCS, [
      { id: "tab1", name: "Docs", named: true },
      { id: "tab2", name: "Agents", named: true },
    ]),
    [, late] = two.pages,
    ran = [];
  saidNow["tc.docs.shows"] = { tab1: "docs" };
  two.tick(4);
  two.front(1);
  for (let i = 0; i < 4; i++) {
    late.page.render(late.cx);
    late.page.findOwnPane(late.cx);
    ran.push(...moves());
    host.ran.length = 0;
  }
  assert.deepEqual(ran, [
    ["tab.select", { id: "tab1" }],
    ["tab.close", { id: "tab2" }],
  ]);
  assert.deepEqual([saidNow["tc.docs.open"].page, saidNow["tc.docs.open"].pane], ["agents", "p1"]);
});

test("a second tab of one page closes once it's out of sight", async () => {
  const { tidyTwins } = await loadMod("../shared/open-page.js"),
    page = (tab, more) => ({ pane: `p-${tab}`, tab, mod: "tc-docs", ...more });
  // Fresh ids each time, since each tab is asked to close once.
  let n = 0;
  const closed = async (shows, { front = 0, names = [], extra = [], pinned = [], shared = {} } = {}) => {
    const ids = shows.map((_, i) => `twin${n}-${i}`);
    n++;
    await open(DOCS, {
      focused: { tab: ids[front], pane: `p-${ids[front]}` },
      panes: [...ids.map((id) => page(id)), ...extra.map((i) => ({ pane: "side", tab: ids[i], terminal: "t1" }))],
      spaces: [
        {
          id: "s1",
          active: true,
          tabs: ids.map((id, i) => ({
            id,
            name: names[i] ?? { home: "Home", agents: "Agents", docs: "Docs", activity: "Activity" }[shows[i]],
          })),
        },
      ],
      shared: {
        "tc.docs.shows": Object.fromEntries(ids.map((id, i) => [id, shows[i]])),
        "tc.tabs.pins": { ids: pinned.map((i) => ids[i]) },
        ...shared,
      },
    });
    tidyTwins();
    tidyTwins();
    return host.ran.filter(([ran]) => ran === "tab.close").map(([, { id }]) => ids.indexOf(id));
  };
  assert.deepEqual(await closed(["home", "docs", "home"], { front: 2 }), [0], "the one on screen stays");
  assert.deepEqual(await closed(["docs", "agents", "agents"]), [2], "or the first, with none of them on screen");
  assert.deepEqual(await closed(["home", "agents", "docs"]), []);
  assert.deepEqual(await closed(["home", "docs", "home"], { front: 2, pinned: [0] }), [], "a pinned one stays");
  assert.deepEqual(await closed(["docs", "agents", "agents"], { pinned: [2] }), [1], "and is the one kept");
  assert.deepEqual(await closed(["docs", "docs", "activity", "activity"]), [1, 3]);
  assert.deepEqual(
    await closed(["home", "home"], { names: [undefined, "My morning"] }),
    [],
    "a name someone gave it is theirs",
  );
  assert.deepEqual(await closed(["home", "home"], { extra: [1] }), [], "nor one beside a terminal");
  assert.deepEqual(
    await closed(["home", "home"], { shared: { "tc.docs.answers": { a: { sendId: "page-1", sending: Date.now() } } } }),
    [],
    "nor any while an answer goes",
  );
});

test("where pages open puts the page beside the session, or in one tab of its own per space", async () => {
  const { draw, cx } = await open(DOCS, {
    props: SIDEBAR,
    ...SESSION,
    spaces: [{ active: true, tabs: [{ id: "tab1" }, { id: "tab2" }] }],
  });
  host.state.shared["tc.docs.opens-in"] = "beside";
  click(button(draw(), "docs"), cx);
  assert.deepEqual(host.ran[0], ["pane.split", { direction: "right", mod: "tc-docs", pane: "p1" }]);

  host.state.shared["tc.docs.opens-in"] = "tab";
  click(button(draw(), "docs"), cx);
  assert.deepEqual(host.ran.at(-1), ["tab.new", { mod: "tc-docs", name: "Docs" }]);

  host.state.panes = [
    ...SESSION.panes,
    { pane: "p8", mod: "tc-docs", tab: "elsewhere" },
    { pane: "p9", mod: "tc-docs", tab: "tab2" },
  ];
  click(button(draw(), "docs"), cx);
  assert.deepEqual(host.ran.at(-1), ["tab.select", { id: "tab2" }]);
});

const TWO = [{ active: true, tabs: [{ id: "tab1" }, { id: "tab2" }] }],
  TERM = { pane: "p1", tab: "tab1", terminal: "t1" };

// The ⋯ at the page's top right.
const openedIn = (menu, draw) => {
    draw(); // As the page was when the press came.
    menu.open = true;
    const tree = draw();
    menu.open = false;
    return tree;
  },
  inMenu = ({ row, draw }) => openedIn(row.pageMenu, draw);
const moveTo = async (page, place) => {
  const row = find(inMenu(page), `place-${place}`);
  click(row, page.cx);
  await settle();
  await settle();
};

test("the ⋯ at every page's top right moves it, and where it went is where pages open from then on", async () => {
  const page = await open(DOCS, {
    ...SESSION,
    panes: [TERM, { pane: "p2", mod: "tc-docs", tab: "tab1" }],
    spaces: TWO,
    shared: { layout: "tc", "tc.docs.keys": { p2: { pane: "p2", place: "beside", beside: "p1" } } },
  });
  for (const at of ["home", "agents", null, key("report.md")]) {
    page.docs.show(at, page.cx);
    assert.ok(
      ["tab", "below", "above", "beside", "left"].every((place) => find(inMenu(page), `place-${place}`)),
      `over ${at ?? "the list"}`,
    );
  }
  page.docs.show("home", page.cx);
  host.ran.length = 0;
  await moveTo(page, "tab");
  assert.equal(host.state.shared["tc.docs.opens-in"], "tab");
  assert.deepEqual(host.ran, [
    ["page.focus"],
    ["tab.new", { mod: "tc-docs", name: "Home" }],
    ["pane.close", { pane: "p2" }],
  ]);
  assert.equal(saidNow["tc.docs.open"].page, "home");
});

test("with nothing to go next to, the menu keeps the places beside it, off, and says why", async () => {
  const { whyNot } = await loadMod("../shared/open-page.js"),
    page2 = { pane: "p2", mod: "tc-docs", tab: "tab1" };
  for (const [panes, why] of [
    [[page2], "This space has nothing to put it next to"],
    [[{ pane: "p3", mod: "tc-changes", tab: "tab1" }, page2], null],
    [[page2, { ...TERM, tab: "tab2" }], null],
  ]) {
    const page = await open(DOCS, { ...SESSION, panes, spaces: TWO, shared: { layout: "tc" } });
    page.docs.show("home", page.cx);
    const rows = inMenu(page),
      pressed = (place) => Boolean(find(rows, `place-${place}`).handlers.on_click);
    assert.deepEqual(["tab", "below", "beside"].map(pressed), [true, !why, !why]);
    assert.deepEqual(
      ["tab", "below", "beside"].map((place) => whyNot("p2", place)),
      [null, why, why],
    );
    const lit = ["tab", "below", "beside"].filter(
      (place) => style(find(rows, `place-${place}-words`), "opacity") === 0,
    );
    assert.deepEqual(lit, ["tab"], "the setting, and never a guess at where this one is");
  }
});

test("a long doc opens where it was left, after its tab closed, and its card says how much is left", async () => {
  const body = `# Long\n\n${Array.from({ length: 8 }, (_, i) => `Part ${i} ${"word ".repeat(150)}`).join("\n\n")}\n`,
    { docs, draw, cx } = await open({ "a.md": body, "b.md": "# B\n\nText.\n" }, here),
    id = key("a.md");
  for (const doc of docs.docs) doc.at = Date.now();
  const tick = () => {
      for (const fn of cx.ticks) fn(cx);
    },
    row = () => text(find(draw(), `doc-${id}`)),
    card = () => text(restOn(docs.cards, `doc-${id}`, draw, cx)),
    rest = (y) => {
      docs.arrivesUntil = 0; // The page is in.
      docs.scrolls.get(id).y = y;
      tick();
      tick();
    };
  const fresh = () => {
    const handle = new (docs.scrolls.get("list").constructor)();
    handle.viewport = 0;
    docs.scrolls.set(id, handle);
    docs.show(id, cx);
    return handle;
  };
  docs.show(id, cx);
  for (let i = 0; i <= 8; i++) docs.heights.set(`${id}|${i}`, 300);
  docs.scrolls.get(id).content = 2700;
  docs.held = null;
  rest(1067); // The view is 400 tall, so what's a third of the way down it is the middle of the fourth part.
  docs.close(id, cx);
  assert.match(card(), /3 min left/);
  assert.ok(!/min/.test(row()), "the row leaves it to its card");

  const handle = fresh();
  assert.deepEqual([docs.held.piece, docs.held.share.toFixed(1)], [4, "0.0"]);
  tick();
  tick();
  assert.match((docs.show(null, cx), card()), /3 min left/, "a page that hasn't drawn it yet doesn't lose the place");
  docs.show(id, cx);
  handle.viewport = 400;
  handle.content = 2700;
  tick();
  tick();
  assert.match((docs.show(null, cx), card()), /3 min left/, "nor one drawn at its top, before it scrolls there");
  docs.show(id, cx);
  assert.deepEqual(
    [docs.held.piece, docs.held.moved],
    [4, true],
    "at its top here and read further in another tab, it goes on from there",
  );
  docs.show(null, cx);
  handle.y = 1067;
  docs.show(id, cx);
  assert.equal(docs.held, null, "a place of its own here stays");
  rest(2300);
  docs.close(id, cx);
  assert.match(card(), /5 min read/, "read to its end, it starts over");
  fresh();
  assert.equal(docs.held, null);
});

// Every piece is 200 tall in a view of 400, so a piece's top is 200 for each one before it.
test("a save that adds text above keeps what's being read where it was", async () => {
  const { docs, cx, files, scroll, measure, lands } = await reread("long.md", LONG, LONGER),
    name = "long.md";
  const at = (words) => docs.tops(docs.doc())[docs.doc().blocks.findIndex((b) => b.text === words) + 1],
    save = async (text) => {
      files[name] = text;
      await docs.load(cx);
      measure();
    };
  docs.held = null;
  scroll.y = at("d") - 100;
  await save(LONGER.replace("Top.", "Top.\n\nNew one.\n\nNew two."));
  assert.equal(at("d") - lands(), 100, "what's a third of the way down stays there");

  scroll.y = lands();
  docs.held = null;
  await save(files[name].replace("\n\nd\n", "\n\nd, reworded\n").replace("New one.", "New one.\n\nNew half."));
  assert.equal(at("d, reworded") - lands(), 100, "reworded in the same save, by what's around it");

  scroll.y = at("d, reworded") - 100;
  docs.held = null;
  await save(files[name].replace("d, reworded", "d, done\n\nMore.\n\nAnd more."));
  assert.equal(at("d, done") - lands(), 100, "and with text added right under it");

  docs.jumpedTo = docs.doc().blocks.findIndex((b) => b.text === "Two");
  await save(files[name].replace("Top.", "Top.\n\n## Before\n\nNewest."));
  assert.equal(
    docs.doc().blocks[docs.section(docs.doc()).section].text,
    "Two",
    "and the outline still marks the section he clicked",
  );

  docs.jumpedTo = null;
  scroll.y = 0;
  docs.held = null;
  await save(files[name].replace("Top.", "Top.\n\nNewer."));
  assert.equal(docs.held, null, "at the top it stays at the top");
});

test("a page opened in its own tab moves back to the terminal it was opened from, and shows what it was left on", async () => {
  const two = [TERM, { pane: "p5", tab: "tab3", terminal: "t5" }],
    spaces = [{ active: true, tabs: [{ id: "tab1" }, { id: "tab2" }, { id: "tab3" }] }];
  const { docs, cx } = await open(DOCS, { focused: { tab: "tab3", pane: "p5" }, panes: two, spaces });
  const { openPage, openDoc } = await loadMod("../shared/open-page.js");
  openDoc(`${PLANS}/asks.md`);
  host.state.focused = { tab: "tab2", pane: "p3" };
  host.state.panes = [...two, { pane: "p3", mod: "tc-docs", tab: "tab2" }];
  docs.foundPane("p3", cx); // As the strip over it says.
  assert.equal(docs.active, key("asks.md"));
  host.ran.length = 0;
  docs.move("below");
  assert.deepEqual(host.ran.slice(0, 2), [
    ["tab.select", { id: "tab3" }],
    ["pane.split", { direction: "down", mod: "tc-docs", pane: "p5" }],
  ]);

  // The same tab, used again from the other terminal.
  host.state.focused = { tab: "tab1", pane: "p1" };
  host.ran.length = 0;
  docs.taken = 0;
  openDoc(`${PLANS}/asks.md`);
  assert.deepEqual(moves(), [["tab.select", { id: "tab2" }]]);
  host.state.focused = { tab: "tab2", pane: "p3" };
  for (const tick of [...cx.ticks, ...cx.ticks]) tick(cx);
  host.ran.length = 0;
  docs.move("below");
  assert.deepEqual(host.ran[0], ["tab.select", { id: "tab1" }]);
});

test("what was picked in Settings before the choice left it is taken over once, and never over one made on the page", async () => {
  const after = async (shared, settings) => {
    // Only the settings are given here: a doc read as "{}" stays that way for later tests once it is 5 seconds old.
    const readTextFile = async (path) =>
      path.endsWith("/settings.json") ? settings : DOCS[path.slice(PLANS.length + 1)];
    await open(DOCS, { props: SIDEBAR, ...SESSION, shared: { layout: "tc", ...shared }, readTextFile });
    await settle();
    return host.state.shared["tc.docs.opens-in"];
  };
  const below = JSON.stringify({ layouts: { tc: { docs_open: "below" }, other: { docs_open: "beside" } } });
  assert.equal(await after({}, below), "below");
  assert.equal(await after({ "tc.docs.opens-in": "tab" }, below), "tab");
  assert.equal(await after({}, "{}"), "tab");
  assert.equal(await after({}, "{ not json"), undefined, "tried again next time");
});

test("the page stays put and says so while its answers are being sent", async () => {
  const said = [],
    page = await open(DOCS, {
      ...SESSION,
      spaces: TWO,
      shared: { layout: "tc", "tc.docs.opens-in": "below" },
      panes: [TERM, { pane: "p2", mod: "tc-docs", tab: "tab1" }],
      notify: (note) => said.push(note.title),
    });
  page.docs.show(key("asks.md"), page.cx);
  page.docs.answers.busy++;
  host.ran.length = 0;
  await moveTo(page, "tab");
  assert.deepEqual([host.ran, said], [[["page.focus"]], ["Docs is still sending"]]);
  assert.equal(host.state.shared["tc.docs.opens-in"], "below"); // Where pages open is as it was, too.
});

test("the page stays put until a doc whose answers just went is marked done", async () => {
  const { docs, cx } = await open(
    {
      "q.md":
        "# Q\n\nVerdict: needs you: pick one.\n\n## 1. Which way?\n\n- **1a (recommended): This one.** It's short.\n- **1b: That one.** It's long.\n",
    },
    { ...SESSION, spaces: TWO, panes: [TERM, { pane: "p2", mod: "tc-docs", tab: "tab1" }] },
  );
  docs.show(key("q.md"), cx);
  docs.answers.recommend(docs.doc());
  let listed = null;
  docs.answers.latest = () =>
    new Promise((resolve) => {
      listed = resolve;
    });
  const sent = docs.answers.send(docs.doc(), { ...cx, write_to_clipboard() {} });
  await settle();
  assert.equal(docs.answers.outgoing.size, 0, "they went");
  host.ran.length = 0;
  docs.move("tab");
  assert.deepEqual(host.ran, []);
  listed(docs.doc());
  await sent;
  docs.move("tab");
  assert.equal(host.ran.length, 2);
});

test("the page's name goes to any other page, and over a doc to the list in one press or two", async () => {
  const page = await open(DOCS, { ...here, shared: { layout: "tc" } }),
    { docs, row, draw, cx } = page,
    go = (id) => click(find(openedIn(row.pages, draw), `page-${id}`), cx);
  for (const id of ["home", "agents", "activity"]) {
    go(id);
    assert.equal(docs.pageId(), id);
  }
  go("docs");
  assert.equal(docs.here(), null);
  docs.show(key("asks.md"), cx);
  go("docs");
  assert.equal(docs.here(), null, "from a doc, its own page is the list");
  docs.show(key("asks.md"), cx);
  docs.past = [];
  click(find(draw(), "back"), cx);
  assert.equal(docs.here(), null, "Back does it too, with nowhere to go back to");
  docs.show(key("asks.md"), cx);
  go("home");
  assert.equal(docs.pageId(), "home");
});

test("one press on the page's name goes to that page's front, and there it opens the menu, but not for the second of two quick ones", async () => {
  const page = await open(DOCS, { ...here, shared: { layout: "tc" } }),
    { docs, row, draw, cx } = page,
    name = () => find(draw(), "page-name"),
    press = (click_count = 1) => {
      const el = name();
      el.handlers["on_mouse_down left"]({}, cx);
      el.handlers.on_click({ click_count }, cx);
    },
    scrolls = (scroll, y) => {
      scroll.offset = () => ({ x: 0, y });
    };
  docs.show(key("asks.md"), cx);
  assert.equal(name().tip, "All docs");
  press();
  assert.deepEqual([docs.here(), row.pages.open], [null, false]);
  press(2);
  assert.equal(row.pages.open, false, "he used to press twice here");
  press();
  assert.equal(row.pages.open, true, "nowhere further to go");
  press();
  row.pages.setOpen(false, cx);

  docs.show(key("asks.md"), cx);
  click(find(draw(), "go-home"), cx);
  assert.equal(docs.pageId(), "home");
  assert.equal(find(draw(), "go-home"), null);

  docs.showPage("activity", cx);
  docs.activity.dayAt = new Date(2026, 0, 5).getTime();
  assert.equal(name().tip, "Back to today");
  press();
  assert.equal(docs.activity.dayAt, null);
  docs.activity.calendar.show("week");
  docs.activity.calendar.end = new Date(2026, 0, 5).getTime();
  assert.equal(name().tip, "Back to this week");
  press();
  assert.deepEqual(
    [docs.activity.calendar.view, docs.activity.calendar.end],
    ["week", null],
    "the view you picked stays",
  );

  docs.showPage("agents", cx);
  const scroll = docs.scrollOf("agents");
  let to = null;
  scroll.scroll_to_item = (i) => {
    to = i;
  };
  scrolls(scroll, 900);
  assert.equal(name().tip, "Back to the top");
  press();
  assert.deepEqual([to, row.pages.open], [0, false]);
});

test("a press on the page's name opens the menu after the open doc was deleted", async () => {
  const { docs, row, draw, cx } = await open(DOCS, { ...here, shared: { layout: "tc" } });
  docs.show(key("asks.md"), cx);
  draw();
  docs.docs = docs.docs.filter((doc) => doc.key !== key("asks.md"));
  assert.equal(docs.here(), null);
  const name = find(draw(), "page-name");
  name.handlers["on_mouse_down left"]({}, cx);
  name.handlers.on_click({ click_count: 1 }, cx);
  assert.equal(row.pages.open, true, "the list is already up after the open doc was deleted");
});

// A page in the lower half of a tab, under a terminal.
const UNDER = {
  ...SESSION,
  panes: [TERM, { pane: "p2", mod: "tc-docs", tab: "tab1" }],
  spaces: TWO,
  shared: { layout: "tc", "tc.docs.keys": { p2: { pane: "p2", place: "below", beside: "p1" } } },
};
test("the half the page is already in does nothing, unless it was dragged to look like the other", async () => {
  const { docs } = await open(DOCS, UNDER),
    split = () => host.ran.some(([name]) => name === "pane.split");
  Object.assign(docs, { width: 1400, height: 500 });
  host.ran.length = 0;
  docs.move("below");
  assert.equal(split(), false, "it keeps its size and where Back goes");
  Object.assign(docs, { width: 500, height: 1000 });
  docs.move("below");
  assert.equal(split(), true);
});

test("an update to the same serif's size, spacing, title or section headings invalidates the old page heights", async () => {
  const { SERIFS } = await import("../../shared/serifs.js");
  const [literata] = SERIFS;
  const { docs, cx, draw } = await open(DOCS, { ...here, shared: { [FONT]: { font: "libron", serif: "literata" } } });
  docs.show(key("asks.md"), cx);
  draw();
  const layout = () => docs.lies(docs.doc());
  const current = layout();
  try {
    SERIFS[0] = { ...literata, size: 16 };
    assert.notEqual(layout(), current, "the paragraph was smaller before the update");
    SERIFS[0] = { ...literata, line: 1.7 };
    assert.notEqual(layout(), current, "the lines are further apart");
    SERIFS[0] = { ...literata, title: literata.headings };
    assert.notEqual(layout(), current, "a long title may wrap differently");
    SERIFS[0] = { ...literata, section: { ...literata.section, over: 36 } };
    assert.notEqual(layout(), current, "every section would sit a little higher");
  } finally {
    SERIFS[0] = literata;
  }
});

test("a page in Serif measures its pieces again when labels or code change", async () => {
  const { docs, cx, draw } = await open(DOCS, { ...here, shared: { [FONT]: { font: "libron", serif: "literata" } } });
  docs.show(key("asks.md"), cx);
  draw();
  const layout = () => docs.lies(docs.doc(key("asks.md")));
  const first = layout();
  host.state.fonts = ["Segoe UI", "Wide Mono"];
  host.state.settings.ui_font_family = "Segoe UI";
  const labels = layout();
  assert.notEqual(first, labels);
  host.state.settings.font_family = "Wide Mono";
  assert.notEqual(labels, layout());
});

test("the doc's menu sets the font docs are read in, and it's kept with everything else that is", async () => {
  const files = { ...DOCS, "asks.md": `${DOCS["asks.md"]}\n### Example\n` };
  const { docs, row, draw, cx } = await open(files, { ...here, shared: { layout: "tc" } });
  docs.show(key("asks.md"), cx);
  const face = () => {
      draw();
      return docs.bar().tools.font;
    },
    pick = (font) => {
      const option = find(openedIn(row.pageMenu, draw), `font-${font}`);
      assert.ok(option, `the menu offers ${font}`);
      click(option, cx);
      return [saidOf(FONT), face()];
    };
  const sans = face();
  for (const serif of ["plex", "source", "bitter", "besley"]) {
    host.state.shared[FONT] = { font: "libron", serif };
    assert.equal(face(), "Literata", `an open doc saved with ${serif} falls back to Literata`);
  }
  host.state.shared[FONT] = { font: "allo" };
  const checkSerif = (serif, family, heading, title, section, px) => {
    assert.deepEqual(pick(serif), [{ font: "libron", serif }, family]);
    const fontAt = (page, size) => style(findAll(page, (el) => style(el, "text_size") === size)[0], "font_family");
    const page = draw();
    assert.equal(fontAt(page, 30), title);
    assert.equal(fontAt(page, px), section, "a section's heading has its own, larger and not bold");
    assert.ok(style(findAll(page, (el) => style(el, "text_size") === px)[0], "font_normal"));
    assert.equal(fontAt(page, 18), heading);
    const height = docs.height;
    docs.height = 300;
    assert.equal(fontAt(draw(), 28), title, "and a narrow page's title still leads it");
    docs.height = height;
  };
  checkSerif("literata", "Literata", "Literata 36pt", "TC Title LT", "TC Section LT", 25);
  assert.deepEqual(host.state.shared[FONT], { font: "allo" }, "the press doesn't write and redraw the sidebar");
  let draws = 0;
  docs.obey("font=literata", { ...cx, notify: () => draws++ });
  assert.equal(draws, 0, "picking the same font does nothing");
  assert.deepEqual(pick("allo"), [{ font: "allo", serif: "literata" }, sans], "Sans keeps which serif was picked");
  checkSerif("merriweather", "TC Text MW", "TC Heading MW", "TC Title MW", "TC Text MW", 24);
  checkSerif("roboto", "Roboto Serif 14pt", "Roboto Serif 20pt", "TC Title RS", "TC Section RS", 25);
  docs.close(cx);
  assert.deepEqual(host.state.shared[FONT], { font: "libron", serif: "roboto" }, "closing saves the latest pick");
  host.state.shared[FONT] = { font: "figtree" };
  assert.equal(face(), sans, "a choice saved before there were two");
});

test("text keeps a readable width unless the doc asks to be wide, and the button's choice wins and is kept", async () => {
  const { docs } = await open(
    { "plain.md": "# Plain\n\nText.\n", "wide.md": "---\nwide: true\n---\n# Wide\n\nText.\n" },
    here,
  );
  docs.width = 1600;
  const plain = docs.doc(key("plain.md")),
    wide = docs.doc(key("wide.md"));
  assert.ok(docs.across(plain).column < 900);
  assert.ok(docs.across(wide).column > 1400);

  docs.setWide(plain, true);
  docs.setWide(wide, false);
  assert.ok(docs.across(plain).column > 1400);
  assert.ok(docs.across(wide).column < 900);
});

test("a jump lets go of find's match, and a save on the way never leaves the page asking for a piece it hasn't got", async () => {
  const files = { "a.md": "# A\n\nText.\n\n## One\n\na\n\n## Two\n\nb\n" },
    { docs, draw, cx } = await open(files, here);
  docs.show(key("a.md"), cx);
  docs.width = 1500;
  docs.height = 800;
  draw();
  const scroll = docs.scrolls.get(key("a.md")),
    waits = { ...cx, sleep: () => new Promise(() => {}) };
  waits.spawn = (fn) => {
    fn(waits);
  };
  scroll.content = 5000;
  for (let i = 0; i < 6; i++) docs.heights.set(`${key("a.md")}|${i}`, 900);
  docs.openFind();
  docs.reveal(docs.doc(), { piece: 5, in: "block", from: 0, to: 1 }, waits);
  assert.ok(docs.held.hit);
  docs.jump(docs.doc(), 3, waits);
  assert.equal(docs.held.hit, undefined);
  const first = () => kids(find(draw(), `scroll-${key("a.md")}`))[0].elementId;
  assert.deepEqual(
    [scroll.scrolledTo.at(-1), first()],
    [0, "scroll-anchor"],
    "it scrolls to the first child, which a save can't take away",
  );
  files["a.md"] = "# A\n\nText.\n\n## Two\n\nb\n";
  await docs.load(cx);
  draw();
  assert.equal(docs.doc().blocks.length, 3);
  assert.deepEqual([scroll.scrolledTo.at(-1), first()], [0, "scroll-anchor"]);
});

const LOOKS = (words, more = "") =>
  `# Before and after\n\n${["One", "Two", "Three"].map((name, i) => `## ${name}\n\n${"word ".repeat(words)}\n\n![It](${i}.png)\n`).join("\n")}${more}`;
test("code in the choice you picked keeps its quote marks on the line it folds to", async () => {
  const ask =
      '# Ask\n\nVerdict: needs you: 1\n\n## 1. Which?\n\n- **a. Use `"a"` for "b".** Recommended: it fits.\n- **b. No.** Late.\n',
    { docs, cx, draw } = await open({ "ask.md": ask }, here);
  docs.show(key("ask.md"), cx);
  docs.width = 1200;
  docs.height = 1000;
  docs.runCommand("answer=1a", cx);
  const [[q, said]] = Object.entries(docs.answers.asDrawn(docs.doc()));
  docs.answers.asDrawn = () => ({ [q]: { ...said, sent: Date.now() } });
  const drawn = text(draw());
  assert.ok(drawn.includes('Use "a" for “b”'), drawn);
});
test("Full width is off in a doc of pictures, one press fills the page with its text, and the next brings it back as it opened", async () => {
  const { docs, cx, draw } = await open({ "looks.md": LOOKS(20), "plain.md": "# Plain\n\nText.\n" }, here);
  docs.width = 1490;
  docs.height = 1000;
  const doc = () => docs.doc(key("looks.md")),
    shown = () => docs.bar().tools.wide;
  docs.show(key("looks.md"), cx);
  draw();
  const opened = docs.across(doc());
  assert.equal(shown(), false);
  docs.runCommand("wide", cx);
  assert.equal(shown(), true);
  assert.ok(docs.across(doc()).column > 1000, "the text fills the page too");
  docs.show(key("plain.md"), cx);
  docs.show(key("looks.md"), cx);
  assert.equal(shown(), true, "it's kept");
  docs.runCommand("wide", cx);
  assert.equal(shown(), false);
  assert.deepEqual(docs.across(doc()), opened);
});

const ASKING = {
  "asks.md":
    "# Asks\n\nVerdict: needs you: 1 and 2\n\n## 1. Which one?\n\n- **a. The first.** Recommended: it fits.\n- **b. The second.** No.\n\n## 2. When?\n\n- **a. Now.** Early.\n- **b. Later.** Late.\n",
  "words.md": "# Words\n\nVerdict: needs you: sign in on the phone.\n",
  "plain.md": "# Plain\n\nText.\n",
};
test("an old answer that went doesn't hide what a doc asks now", async () => {
  const files = { ...ASKING },
    page = await open(files, here),
    { docs, cx } = page,
    ask = () => docs.bar().docs[0].ask;
  docs.show(key("asks.md"), cx);
  docs.runCommand("answer=1a", cx);
  docs.runCommand("answer=2a", cx);
  assert.equal(ask(), "Your answers haven't been sent yet");
  const all = host.state.shared["tc.docs.answers"],
    mine = all[key("asks.md")];
  all[key("asks.md")] = {
    ...mine,
    said: Object.fromEntries(Object.entries(mine.said).map(([q, one]) => [q, { ...one, sent: one.pick }])),
  };
  files["asks.md"] = files["asks.md"].replace("needs you: 1 and 2", "needs you: sign in on the phone.");
  await docs.load(cx);
  assert.match(ask() ?? "", /sign in on the phone/i);
});

test("a Markdown file from outside the docs folders opens to be read, and never joins the docs", async () => {
  const { docs, cx, draw } = await open(DOCS, here),
    { openDoc } = await loadMod("../shared/open-page.js"),
    path = "/fake/home/code/CLAUDE.md",
    before = docs.docs.length,
    { readTextFile } = host.state;
  let words =
    "# Rules\n\nVerdict: needs you: 1.\n\n**1. Which one?**\n\n- **a. This** (my pick)\n- **b. That**\n\nThe end.\n";
  host.state.readTextFile = async (asked, ...more) => (asked === path ? words : readTextFile(asked, ...more));
  host.state.panes = [{ pane: "p2", mod: "tc-docs", tab: "tab1" }];
  host.state.focused = { tab: "tab1", pane: "p2" };
  docs.isIn("p2");
  docs.show(key("report.md"), cx);

  openDoc(path);
  await passOn();
  await until(() => {
    for (const tick of cx.ticks) tick(cx);
    return docs.active === "~/code/CLAUDE.md";
  });
  await settle(); // And for what the last ticks began.
  assert.equal(docs.active, "~/code/CLAUDE.md");
  Object.assign(docs, { width: 1000, height: 800 });
  const page = draw();
  assert.match(text(page), /Rules.*~\/code\/CLAUDE\.md.*Which one\?.*The end\./s, "all of its words, and where it is");
  for (const id of ["read-mark", "comment-whole", "comment-end"]) assert.equal(find(page, id), null, id);
  docs.comments.open(docs.doc(), 0);
  assert.equal(docs.comments.box, null, "a comment there would wait where no list says so");
  assert.equal(docs.docs.length, before);
  assert.ok(!JSON.stringify(localStorage.getItem("open")).includes("CLAUDE.md"), "a reload doesn't look for it");

  docs.toggleRead(docs.doc());
  assert.ok(!JSON.stringify(localStorage.getItem("tc.docs") ?? host.state.shared["tc.docs"]).includes("CLAUDE.md"));
  const same = docs.doc();
  await docs.visitAgain(cx);
  assert.equal(docs.doc(), same, "one that hasn't changed isn't read over again");
  words = "# Rules\n\nNew words.\n";
  await docs.visitAgain(cx);
  assert.match(text(draw()), /New words\./, "a save shows");
  docs.go("back", cx);
  assert.equal(docs.active, key("report.md"));
});

test("a link to a line of a doc goes to that line, whatever stands over its words", async () => {
  const body = "# One\n\nFirst.\n\nSecond.\n\nThird.\n";
  for (const [front, line] of [
    ["", 5],
    ["---\nwide: true\ntags: a\n---\n", 9],
  ]) {
    const { docs, cx } = await open({ "one.md": front + body }, here),
      went = [];
    docs.show(key("one.md"), cx);
    Object.assign(docs, { measured: () => true, jump: (doc, at) => went.push(doc.blocks[at].text) });
    docs.scrolls.get(docs.doc().key).viewport_size = () => ({ height: 100 });
    docs.arriving = { line, until: Date.now() + 1000 };
    docs.arrive(cx);
    assert.deepEqual(went, ["Second."], `line ${line}`);
  }
});

test("a link to a line that's drawn in the card at the top goes to the top", async () => {
  const text = "# One\n\nVerdict: good, nothing for you.\n\n## TL;DR\n\n- First.\n- Last.\n\n## More\n\nWords.\n",
    { docs, cx } = await open({ "one.md": text }, here);
  docs.show(key("one.md"), cx);
  let went;
  Object.assign(docs, {
    measured: () => true,
    jump: (doc, at) => (went = doc.blocks[at].text),
    toTop: () => (went = "top"),
  });
  docs.scrolls.get(docs.doc().key).viewport_size = () => ({ height: 100 });
  for (const [line, where] of [
    [1, "top"],
    [3, "top"],
    [7, "top"],
    [8, "top"],
    [12, "Words."],
  ]) {
    went = null;
    docs.arriving = { line, until: Date.now() + 1000 };
    docs.arrive(cx);
    assert.equal(went, where, `line ${line}`);
  }
});

const NAV = {
  "nav/plan.md": "# Nav plan\n\nText.\n",
  "nav/picks.md": "# Nav picks\n\nVerdict: needs you: pick a menu.\n",
  "solo/plan.md": "# Solo plan\n\nText.\n",
};
// Nothing is unread, also a doc dated at noon in a test that runs in the morning.
const readAll = { "tc.docs": { since: NOW + 86400000, seen: {}, done: {} } };

test("a task's folder opens on its docs and stays open after a reload, and what needs you is still on top", async () => {
  const files = { ...NAV, "nav/more.md": "# Nav sizes\n\nText.\n" },
    { draw, cx } = await open(files, { ...here, shared: readAll }),
    list = () => text(find(draw(), "docs-list")),
    folder = `folder-${PLANS}/nav`;
  assert.ok(list().indexOf("Pick a menu.") < list().indexOf("Everything else"), "the ask leads the page");
  assert.equal(list().split("Nav picks").length - 1, 1, "and shows there only");
  assert.match(list(), /Everything elseToday3/, "the one day under it has the count, so it isn't said twice");
  assert.match(
    text(find(draw(), folder)),
    /^Nav plan2\d+:.*Text\.$/,
    "a folder is named by its newest doc, with how many it has and what that one says",
  );
  assert.equal(find(draw(), `many-${PLANS}/nav`).tip, undefined, "a tooltip would only say it again");
  assert.equal(find(draw(), `doc-${key("nav/plan.md")}`), null);

  click(find(draw(), folder), cx);
  const again = await page();
  assert.ok(find(again.draw(), `doc-${key("nav/plan.md")}`), "still open");
  again.cx.timer.after = (_ms, fn) => fn(again.cx); // Its rows stay until it has folded shut.
  click(find(again.draw(), folder), again.cx);
  assert.ok(!find(again.draw(), `doc-${key("nav/plan.md")}`));
});

// Moves a doc's file, or removes it with no `to`.
const move = (files, from, to) => {
  if (to) files[to] = files[from];
  delete files[from];
};
const stateOf = (name) => {
  const s = host.state.shared["tc.docs"];
  return { seen: s.seen[key(name)], opened: s.opened?.[key(name)], done: s.done[key(name)] };
};

test("a doc moved into a folder keeps its read, opened and done marks, its answers and its changed lines", async () => {
  const files = { ...DOCS },
    { docs, draw, cx } = await open(files, {
      ...here,
      shared: { "tc.docs": { since: 0, seen: {}, opened: {}, done: {} } },
    });
  click(find(draw(), `doc-${key("report.md")}`), cx);
  pass(31, { docs, draw, cx });
  docs.show(null, cx);
  markDone(draw, key("asks.md"), { ...cx, stop_propagation() {} });
  host.state.shared["tc.docs.answers"] = { [key("asks.md")]: { from: null, said: { 1: { pick: "a" } } } };
  files["report.md"] += "\nOne more line.\n"; // Saved again after it was read, then moved.
  await docs.load(cx);
  const before = { asks: stateOf("asks.md"), report: stateOf("report.md") };
  assert.ok(before.asks.done && before.report.seen && before.report.opened, JSON.stringify(before));

  move(files, "asks.md", "font/asks.md");
  move(files, "report.md", "font/report.md");
  await docs.load(cx);
  assert.deepEqual({ asks: stateOf("font/asks.md"), report: stateOf("font/report.md") }, before);
  assert.deepEqual(host.state.shared["tc.docs.answers"][key("font/asks.md")].said, { 1: { pick: "a" } });
  click(find(draw(), `doc-${key("font/report.md")}`), cx);
  assert.match(text(find(draw(), "since-read")), /^1 change since you read it/);
});

test("a doc with the same text as one that's gone or missing for a moment takes none of its marks", async () => {
  const ask = "# Same\n\nVerdict: needs you: pick one.\n",
    files = { "a/plan.md": ask, "b/plan.md": ask },
    { docs, draw, cx } = await open(files, {
      ...here,
      shared: { "tc.docs": { since: 0, seen: {}, opened: {}, done: {} } },
    });
  docs.docs
    .filter((d) => d.key === key("a/plan.md"))
    .forEach((d) => markDone(draw, d.key, { ...cx, stop_propagation() {} }));
  const marks = stateOf("a/plan.md");
  assert.ok(marks.done);

  move(files, "a/plan.md");
  await docs.load(cx);
  assert.deepEqual(stateOf("b/plan.md"), { seen: undefined, opened: undefined, done: undefined });
  files["a/plan.md"] = ask;
  await docs.load(cx);
  assert.deepEqual(stateOf("a/plan.md"), marks, "back with its own marks");
});

const { saveKept } = await loadMod("../shared/tell.js");
const { docShown } = await loadMod("../shared/doc-tab.js");
test("a doc that grows and then moves while another is up opens at the words you were on", async () => {
  const files = { "a.md": "# First\n\nOne.\n\nTwo.\n\nThree.\n", "b.md": "# Second\n\nFour.\n" },
    { docs, cx } = await open(files, here);
  docs.show(key("a.md"), cx);
  docs.measured = () => true;
  const scroll = docs.scrolls.get(key("a.md"));
  scroll.viewport_size = () => ({ width: 1000, height: 90 });
  for (const piece of [0, 1, 2, 3]) docs.heights.set(`${key("a.md")}|${piece}`, 100);
  scroll.y = 200;
  const on = () => docs.doc().blocks[docs.held.piece - 1].text;
  docs.show(key("b.md"), cx);
  files["a.md"] = files["a.md"].replace("One.", "New.\n\nAlso new.\n\nOne.");
  await docs.load(cx);
  move(files, "a.md", "saved/a.md");
  await docs.load(cx);
  docs.show(key("saved/a.md"), cx);
  assert.equal(on(), "Two.");
});

test("closed and background docs keep their reading places when moved, leaving the old paths at the top", async () => {
  const { keepPlace, placeIn } = await loadMod("tc-docs/places.js"),
    files = { "a.md": "# First\n\nOne\n\nTwo\n", "b.md": "# Second\n\nThree\n\nFour\n" },
    { docs, cx } = await open(files, here);
  const originals = docs.docs;
  for (const name of ["a.md", "b.md"]) {
    docs.show(key(name), cx);
    const doc = docs.doc();
    keepPlace(doc, { hash: doc.hash, piece: 2, share: 0.5 });
    if (name === "a.md") {
      docs.close(doc.key, cx);
      saveKept(true); // The second place is still waiting for its first save.
    } else docs.show(null, cx);
    move(files, name, `saved/${name}`);
  }
  await docs.load(cx);
  globalThis.tcKept.facts.clear(); // Herdr stops before the next save, after recording the new paths.
  for (const doc of originals) assert.equal(placeIn(doc), null);
  for (const name of ["a.md", "b.md"]) {
    docs.show(key(`saved/${name}`), cx);
    assert.equal(docs.held?.piece, 2, name);
    assert.equal(docs.held.share, 0.5);
    files[name] = `# Replacement\n\n${files[`saved/${name}`]}`; // Even with the same paragraph to resume at.
  }
  await docs.load(cx);
  for (const name of ["a.md", "b.md"]) {
    assert.equal(placeIn(docs.doc(key(name))), null);
    assert.equal(placeIn(docs.doc(key(`saved/${name}`))).piece, 2);
  }
});

test("an answer changed right after its doc moved is still there when Herdr stops before the minute's save", async () => {
  const files = { ...DOCS },
    { docs, cx } = await open(files, here),
    answers = "tc.docs.answers",
    now = key("font/asks.md"),
    said = (pick) => ({ from: null, said: { 1: { pick } } }),
    stops = () => globalThis.tcKept.facts.clear();
  saveKept(true);
  host.state.shared[answers] = { [key("asks.md")]: said("a") };
  move(files, "asks.md", "font/asks.md");
  await docs.load(cx);
  host.state.shared[answers] = { ...host.state.shared[answers], [now]: said("b") };
  stops();
  await docs.load(cx);
  assert.equal(host.state.shared[answers][now].said[1].pick, "b");

  // Back where it was, answered there, and saved again by its agent.
  saveKept(true);
  move(files, "font/asks.md", "asks.md");
  await docs.load(cx);
  host.state.shared[answers] = { ...host.state.shared[answers], [key("asks.md")]: said("c") };
  stops();
  files["asks.md"] += "\nOne more line.\n";
  await docs.load(cx);
  assert.equal(host.state.shared[answers][key("asks.md")].said[1].pick, "c");
});

test("a doc moved before the page kept a record of its docs keeps its marks", async () => {
  const files = { ...DOCS },
    { docs, draw, cx } = await open(files, {
      ...here,
      shared: { "tc.docs": { since: 0, seen: {}, opened: {}, done: {} } },
    });
  markDone(draw, key("asks.md"), { ...cx, stop_propagation() {} });
  const marks = stateOf("asks.md");
  globalThis.tcKept.facts.clear();
  delete host.state.shared["tc.docs.listed"];
  move(files, "asks.md", "font/asks.md");
  await docs.load(cx);
  assert.deepEqual(stateOf("font/asks.md"), marks);
});

test("another doc saved where a done one moved away from asks for itself", async () => {
  const files = { ...DOCS },
    { docs, draw, cx } = await open(files, {
      ...here,
      shared: { "tc.docs": { since: 0, seen: {}, opened: {}, done: {} } },
    });
  markDone(draw, key("asks.md"), { ...cx, stop_propagation() {} });
  move(files, "asks.md", "font/asks.md");
  await docs.load(cx);
  files["asks.md"] = "# Pick a color\n\nVerdict: needs you: pick one of the two.\n";
  await docs.load(cx);
  assert.equal(stateOf("asks.md").done, undefined);
  assert.ok(says(draw(), "1 doc needs you"));
});

test("docs with the same text that move together each keep their own marks", async () => {
  const ask = "# Same\n\nVerdict: needs you: pick one.\n",
    files = { "x/plan.md": ask, "y/plan.md": ask },
    home = "/fake/home",
    { docs, draw, cx } = await open(files, {
      ...here,
      shared: { "tc.docs": { since: 0, seen: {}, opened: {}, done: {} } },
    });
  markDone(draw, key("y/plan.md"), { ...cx, stop_propagation() {} });
  const listed = host.state.exec,
    at = (path) => path.replace(PLANS, `${home}/docs`);
  host.state.exec = async (...args) => {
    const out = await listed(...args);
    return { ...out, stdout: at(out.stdout.replaceAll(PLANS, `${home}/docs`)) };
  };
  host.state.readTextFile = async (path) => files[path.slice(`${home}/docs/`.length)] ?? null;
  await docs.load(cx);
  const { done } = host.state.shared["tc.docs"];
  assert.deepEqual([done["~/docs/x/plan.md"], done["~/docs/y/plan.md"]], [undefined, "Pick one."]);
});

// The real shell on this computer lists real files, so each system's script runs in CI.
test("the listing finds docs right in a docs folder and one folder down, and no deeper", async () => {
  const root = realpathSync.native(tempFolder("docs-list-")).replace(/\\/g, "/");
  for (const name of [
    "docs/loose.md",
    "docs/ABC-123/plan.md",
    "docs/two words/it's.md",
    "docs/ABC-123/shots/scratch.md",
    "docs/ABC-123/shot.png",
    ".claude/plans/old.md",
  ]) {
    mkdirSync(join(root, name, ".."), { recursive: true });
    writeFileSync(join(root, name), "# T\n");
  }
  const { docs, cx } = await open(DOCS, {
    home: root,
    window: { platform: process.platform === "win32" ? "windows" : "macos", visible: true },
    readTextFile: async () => "# T\n",
    exec: (file, args) =>
      new Promise((done) => execFile(file, args, (e, stdout, stderr) => done({ code: e?.code ?? 0, stdout, stderr }))),
  });
  await docs.load(cx);
  assert.equal(docs.error, null);
  assert.deepEqual(docs.docs.map((d) => [d.key, d.task]).sort(), [
    ["~/.claude/plans/old.md", ""],
    ["~/docs/ABC-123/plan.md", "ABC-123"],
    ["~/docs/loose.md", ""],
    ["~/docs/two words/it's.md", "two words"],
  ]);
  rmSync(root, { recursive: true, force: true });
});

test("a listing the system didn't run says so instead of showing no docs", async () => {
  const { docs, draw, cx } = await open();
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "running scripts is disabled\nmore" });
  await docs.load(cx);

  assert.ok(says(draw(), "Couldn't read your docs"));
  assert.ok(says(draw(), "running scripts is disabled"));
});

test("of two listings at once the newer one stays, even when it lands first", async () => {
  const { docs, cx } = await open();
  const one = `${NOW} 1 ${PLANS}/asks.md`,
    both = `${one}\n${NOW} 1 ${PLANS}/report.md`;
  let older;
  host.state.exec = () =>
    new Promise((resolve) => {
      older = () => resolve({ code: 0, stdout: one, stderr: "" });
    });
  const first = docs.load(cx);
  host.state.exec = async () => ({ code: 0, stdout: both, stderr: "" });
  await docs.load(cx);
  older();
  await first;

  assert.equal(docs.docs.length, 2);
});

test("pages in two spaces add to one set of open docs", async () => {
  const { docs: here1, cx } = await open(DOCS, here);
  const { docs: there } = await page();
  here1.show(key("asks.md"), cx);
  there.show(key("report.md"), cx);
  assert.deepEqual(there.open, [key("asks.md"), key("report.md")]);

  here1.close(key("asks.md"), cx);
  assert.deepEqual(JSON.parse(localStorage.getItem("open")), [key("report.md")]);
  assert.equal(here1.active, key("report.md"));
});

test("a link to a section jumps to its heading, and one to nothing goes nowhere", async () => {
  const { docs, cx } = await open(DOCS, here);
  docs.show(key("asks.md"), cx);
  const jumps = [];
  docs.jump = (doc, at) => jumps.push(doc.blocks[at].text);
  docs.openLink("#two", docs.doc())(cx);
  docs.openLink("#nowhere", docs.doc())(cx);

  assert.deepEqual(jumps, ["Two"]);
  assert.deepEqual(host.ran, []);
});

test("a link to a part of another doc goes there as soon as that doc is measured, while its page still comes in", async () => {
  const { docs, cx, draw } = await open(DOCS, here);
  docs.show(key("report.md"), cx);
  docs.arrivesUntil = 0;
  const jumps = [];
  docs.jump = (doc, at) => jumps.push(doc.blocks[at].text);
  docs.openLink("asks.md#two", docs.doc())(cx);
  draw();
  for (let i = 0; i < 12; i++) docs.heights.set(`${key("asks.md")}|${i}`, 100);
  assert.ok(docs.comingIn());
  for (const tick of cx.ticks) tick(cx);
  assert.deepEqual(jumps, ["Two"]);
});

const never = () => new Promise(() => {}); // No copy here is left behind by a page that closed.
test("what was read is still saved after a page closed in the middle of saving", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const { inTurn } = await loadMod("tc-docs/store.js"),
    save = inTurn(),
    did = [];
  save(() => new Promise(() => {})); // Its page closed.
  save(async () => {
    did.push("too soon");
  });
  await settle();
  assert.deepEqual(did, []);
  t.mock.timers.tick(3000);
  save(async () => {
    did.push("next");
  });
  await settle();
  assert.deepEqual(did, ["next"]);
});

test("a save that queued behind one a closed page left is made with no other save to come", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const { inTurn } = await loadMod("tc-docs/store.js"),
    save = inTurn(),
    did = [];
  save(() => new Promise(() => {})); // Its page closed.
  t.mock.timers.tick(100);
  save(async () => {
    did.push("older");
  });
  save(async () => {
    did.push("newest");
  });
  save.next();
  await settle();
  assert.deepEqual(did, [], "not while the first may still be writing");
  t.mock.timers.tick(3000);
  save.next();
  await settle();
  assert.deepEqual(did, ["newest"], "each has everything so far, so only the last is made");
  t.mock.timers.tick(3000);
  save.next();
  await settle();
  assert.deepEqual(did, ["newest"], "and only once");
});

test("an image on another computer isn't fetched by opening a doc", async () => {
  await open();
  const { copyImage } = await loadMod("tc-docs/store.js");
  for (const src of ["//host/share/x.png", "\\\\host\\share\\x.png", "https://host/x.png"])
    assert.equal(await copyImage(src, `${PLANS}/a.md`, never), null, src);
});

test("a doc closed in another space stays in the page that shows it, and a page opened later still draws", async () => {
  const { docs: a, cx } = await open(DOCS, here);
  const { docs: b } = await page();
  for (const name of ["asks.md", "report.md"]) {
    a.show(key(name), cx);
    b.show(key(name), cx);
  }
  a.close(key("report.md"), cx);
  b.close(key("asks.md"), cx);
  assert.deepEqual([b.active, b.open], [key("report.md"), [key("report.md")]]);

  localStorage.setItem("open", "[]");
  localStorage.setItem("active", key("report.md"));
  const { docs, draw } = await page();
  assert.equal(docs.active, null);
  draw();
});

test("a click on a layer over the page goes no further", async () => {
  const { docs, draw, cx } = await open(DOCS, here);
  docs.show(key("asks.md"), cx);
  docs.width = 600;
  let stopped = 0;
  const event = {
    ...cx,
    stop_propagation() {
      stopped++;
    },
  };
  docs.contents = true;
  click(find(draw(), "contents-back"), event);
  docs.openImage({ path: "docs-images/a.png", size: { width: 10, height: 10 } });
  docs.height = 500;
  const press = { click_count: 1, local_position: { x: 5, y: 5 } };
  find(draw(), "zoomed").handlers["on_mouse_down left"](press, event);
  find(draw(), "zoomed").handlers["on_mouse_up left"](press, event);

  assert.deepEqual([docs.contents, docs.zoomed, stopped], [false, null, 3]);
});

test("Back and Forward go through the docs and the list you had open, like a browser", async () => {
  const { docs, draw, cx } = await open(DOCS, here);
  const asks = key("asks.md"),
    report = key("report.md"),
    press = (id) => click(find(draw(), id), cx);
  docs.show(asks, cx);
  docs.show(report, cx);
  press("back");
  assert.equal(docs.active, asks);
  press("back");
  assert.equal(docs.active, null);
  press("back");
  assert.equal(docs.active, null, "nothing before the first page");
  press("forward");
  press("forward");
  assert.equal(docs.active, report);
  const ahead = () => find(draw(), "forward") !== null;
  assert.equal(ahead(), false, "gone with nothing ahead");
  assert.equal(style(find(draw(), "forward-place"), "w"), 0, "and no hole is left beside Back");

  press("back");
  docs.show(null, cx);
  assert.equal(ahead(), false, "going somewhere new drops what was ahead");
  press("back");
  assert.equal(docs.active, asks);
});

test("the list puts what needs you first, then what's unread, then the rest by day", async () => {
  const { docs, draw, cx } = await open(
    {
      "a.md": "# A\n\nVerdict: needs you: one.\n",
      "b.md": "# B\n\nVerdict: needs you: two.\n",
      "c.md": "# C\n",
      "d.md": "# D\n",
      "e.md": "# E\n",
    },
    here,
  );
  const day = 86400000,
    noon = new Date().setHours(0, 0, 1),
    ago = { "a.md": 0, "b.md": 3, "c.md": 0, "d.md": 1, "e.md": 400 };
  for (const doc of docs.docs) doc.at = noon - ago[doc.path.split("/").at(-1)] * day;
  askedThen(docs);
  for (const name of ["d.md", "e.md"]) host.state.shared["tc.docs"].seen[key(name)] = docs.doc(key(name)).hash;
  host.state.shared["tc.docs"].since = noon - 2 * day;
  const all = text(find(draw(), "docs-list")),
    at = (word) => {
      assert.ok(all.includes(word), `${word} is missing in ${all}`);
      return all.indexOf(word);
    };
  const order = ["One.", "Still waiting", "Two.", "Unread", "Everything else", "Yesterday", "Older"].map(at);
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
});

test("the list's shape is kept for the next start as sizes, with no word of a doc in it", async () => {
  const { docs, draw, cx } = await open(
      {
        "a.md": "# Move the invoices\n\nVerdict: needs you: pick a day.\n",
        "b.md": "# Old report\n\nVerdict: good.\n",
      },
      { focused: { pane: "p2", tab: "t1" }, panes: [{ pane: "p2", tab: "t1", mod: "tc-docs" }] },
    ),
    kept = () => localStorage.getItem("docs.shape");
  draw();
  for (const tick of cx.ticks) tick(cx);
  assert.equal(JSON.parse(kept()).cards.length, 1);
  assert.equal(JSON.parse(kept()).parts.flatMap(({ rows }) => rows).length, 1);
  assert.doesNotMatch(kept(), /invoice|report|pick/i);
  docs.docs = null;
  docs.wait.bars = 1;
  assert.ok(find(draw(), "docs-loading"));
  for (const broken of ["", "{", '{"cards":[]}']) {
    localStorage.setItem("docs.shape", broken);
    docs.lastShape = null;
    assert.ok(find(draw(), "docs-loading"), "one that can't be read is a plain list");
  }
  for (const older of ['{"cards":[{"ask":5}]}', '{"parts":[{}]}', '{"parts":[null]}']) {
    localStorage.setItem("docs.shape", older);
    docs.lastShape = null;
    assert.ok(draw(), "one another version kept never stops the page");
  }
});

const unreadHeading = (tree) => text(find(tree, "docs-list")).match(/Unread ?(\d*)/)[1];

test("a first read of the docs that Herdr dropped is asked for again, by a page and by the Docs part in the sidebar", async () => {
  for (const part of [null, "sidebar"]) {
    let asked = 0;
    const list = async () => ({ code: 0, stdout: "", stderr: "" });
    host.reset({
      appHome: tempFolder("docs-test-"),
      window: { platform: "macos", visible: true },
      props: part && { part },
      exec: () => (asked++ ? list() : new Promise(() => {})),
      readTextFile: async () => null,
    });
    const { default: Docs } = await loadMod("tc-docs/main.js"),
      docs = new Docs(),
      cx = context();
    docs.init(null, cx);
    docs.docs = null; // As in a window just opened, where no copy has read them yet.
    await settle();
    const passes = async () => {
      for (const tick of cx.ticks) tick(cx);
      await settle();
    };
    await passes();
    assert.equal(docs.docs, null, "one that's only slow is waited for");

    docs.askedAt -= 60_000;
    await passes();
    assert.deepEqual(docs.docs, []);
  }
});

test("a dropped read of what was read before holds up no later one", async (t) => {
  let asked = 0;
  await open(DOCS, {
    readTextFile: async (path) =>
      path.endsWith("docs-read.json")
        ? asked++
          ? null
          : new Promise(() => {})
        : (DOCS[path.slice(PLANS.length + 1)] ?? null),
  });
  const { load, finish } = await loads(t); // On its own clock, or the second would wait out the first for five real seconds.
  asked = 0;
  load(undefined, false);
  const second = load(undefined, false);
  await finish(second);
  assert.equal((await second.done).length, 2);
});

// A task with three finished docs, one of each kind but the plan, which is two.
const KINDS_OF = {
  "nav/plan.md":
    "# Menus\n\nVerdict: good, nothing for you: it's live.\n\n**TL;DR**\n\n- **One** menu, not two.\n- It opens on hover.\n- It closes on Esc.\n- It has icons.\n",
  "nav/report-nav.md": "# Report: nav\n\nThe menu is live.\n",
  "stars/stars.md": "# What the stars say\n\nVerdict: good.\n\nMostly type.\n",
};

test("a doc's row says one word before its time: where its work stands while that's under way, else its kind, and a plan nothing", async () => {
  const { docs, draw, cx } = await open(KINDS_OF, { ...here, shared: readAll }),
    list = () => text(find(draw(), "docs-list")),
    { path } = docs.docs.find(({ key }) => key.endsWith("nav/plan.md"));
  assert.doesNotMatch(list(), /In review|Merged|Plan/);
  assert.match(list(), /What the stars sayResearch/);
  for (const [stage, says] of [
    ["review", "In review"],
    ["merged", ""],
  ]) {
    host.state.shared["tc.stages"] = { [path]: stage };
    assert.match(list(), new RegExp(`Menus2${says}\\d+:`));
  }
  const word = find(draw(), "docs-list"),
    [kind] = findAll(word, (n) => text(n) === "Research" && style(n, "text_color"));
  assert.equal(style(kind, "bg") ?? style(kind, "rounded"), undefined, "with no box");
  host.state.shared["tc.stages"] = { [path]: "review" };
  docs.runCommand("press=view=kind", cx);
  assert.match(list(), /MenusIn review/, "also where the heading names the kind");
});

test("the ⋯ over the list groups its last part by day or by kind, and keeps the pick", async () => {
  const { docs, draw, cx } = await open(KINDS_OF, { ...here, shared: readAll }),
    list = (tree) => text(find(tree, "docs-list"));
  assert.match(list(draw()), /All docsToday3/, "with nothing above it, it's all of them, and no switch");
  assert.equal(docs.bar().groups, "day");
  docs.runCommand("press=view=kind", cx);
  assert.equal(docs.bar().groups, "kind");
  const kinds = list(draw());
  assert.match(kinds, /All docs3Research1Plans1Reports1Research1What the stars say.*Plans1Menus.*Reports1nav/s);
  assert.ok(!kinds.includes("Report: nav"), "the heading said it");
  assert.match(list((await page()).draw()), /All docs3Research1/, "a new page opens on it");
  docs.runCommand("view=day", cx);
  assert.match(list(draw()), /Today/);
  docs.show(docs.docs[0].key, cx);
  assert.equal(docs.bar().groups, null, "a doc has none");
});

test("a doc that needs you or is unread leads the page however old it is, and never hides in a fold", async () => {
  const { docs, draw } = await open(
    {
      "a/plan.md": "# A\n\nVerdict: needs you: pick.\n",
      "b/plan.md": "# B\n\nText.\n",
      "c/plan.md": "# C\n\nVerdict: good.\n",
      "d/plan.md": "# D\n\nVerdict: good.\n",
    },
    { ...here, shared: { "tc.docs": { since: 0, seen: {}, done: {} } } },
  );
  docs.docs.forEach((doc, i) => {
    doc.at = Date.now() - (i === 3 ? 0 : 200) * 86400000;
  });
  askedThen(docs);
  const list = text(find(draw(), "docs-list"));
  assert.match(list, /Still waiting.*Unread.*Everything else2.*Older1$/s);
  assert.ok(find(draw(), `doc-${key("a/plan.md")}`) && find(draw(), `doc-${key("b/plan.md")}`));
});

const app = (tree, id) => find(tree, `app-${id}`)?.tip ?? null;

test("every section folds under its heading, and a new page keeps it folded", async () => {
  const { docs, draw, cx } = await open(DOCS, here),
    shown = (tree) => Boolean(find(tree, "reading-folded"));
  assert.ok(shown(draw()));
  click(find(draw(), "more-reading"), cx);
  assert.ok(!docs.isOpen("reading") && !shown((await page()).draw()));
  assert.equal(unreadHeading((await page()).draw()), "1", "folded, it still says how many");
  docs.runCommand("unfold=reading", cx);
  assert.ok(shown(draw()));
});

const session = (address, name, more = {}) => ({
  address,
  name,
  state: "live",
  report: { app: "claude-code" },
  cwd: "/w",
  created_ms: 1,
  ...more,
});
const BUILTINS = "builtins-audit/plan.md",
  ASKS = "# What Claude Code ships\n\nVerdict: needs you: say yes to six commits.\n";

test("under a doc's title its session has its animal as an icon, and that one's name only where those come first", async () => {
  for (const [first, says] of [
    [false, "Builtins audit"],
    [true, "WolfBuiltins audit"],
  ]) {
    const { docs, draw, cx } = await open(
      { [BUILTINS]: ASKS },
      {
        ...here,
        terminals: [session("t9", "builtins-audit")],
        panes: [{ pane: "p4", terminal: "t9", tab: "x" }],
        shared: { "tc.side.animals": { t9: "wolf" }, "tc.names.first": first },
      },
    );
    docs.show(key(BUILTINS), cx);
    assert.equal(text(find(draw(), "session")).trim(), says);
  }
});

test("a doc's page names its session first under the title, and a click goes there while it runs", async () => {
  const { docs, draw, cx } = await open(
    { [BUILTINS]: ASKS },
    { ...here, terminals: [session("t9", "builtins-audit")], panes: [{ pane: "p4", terminal: "t9", tab: "x" }] },
  );
  docs.show(key(BUILTINS), cx);
  const link = find(draw(), "session");
  assert.equal(text(link).trim(), "Builtins audit");
  assert.equal(link.tip, undefined, "its name is right there");
  assert.match(
    text(draw()),
    /What Claude Code ships ?Builtins audit ?Updated \d/,
    "after the title, before when it was saved",
  );
  click(link, cx);
  assert.deepEqual(host.ran.at(-1), ["pane.focus", { pane: "p4" }]);
  host.state.panes = [];
  click(find(draw(), "session"), cx);
  assert.equal(windowOf(host.ran.at(-1)), "t9", "one with no pane is peeked at");
  host.state.terminals = [];
  const closed = find(draw(), "session");
  assert.equal(text(closed).trim(), "Builtins audit");
  assert.equal(closed.handlers?.on_click, undefined, "a closed one is only a name");
});

// The pointer comes onto the list, or goes.
const comes = (draw, cx) => {
    host.state.window = { ...host.state.window, active: true };
    find(draw(), "docs-list").handlers.on_mouse_move({}, cx);
  },
  gone = (draw, cx) => find(draw(), "docs-list").handlers.on_hover(false, cx);
// It has been there for a minute, and whatever would have folded has.
const rested = (waits, draw, cx) => {
  draw();
  runs(waits, draw, cx);
  skipped += 60_000;
  draw();
  runs(waits, draw, cx);
  draw();
};

test("one marked done from its right-click menu stays too, since the pointer is back on the list once the menu closes", async () => {
  const { docs, draw, cx, row, list } = await waiting(),
    waits = keeps(cx);
  comes(draw, cx);
  row("old.md").handlers["on_mouse_down right"]({ position: { x: 500, y: 300 } }, cx);
  draw();
  docs.pane = { x: 0, y: 0, width: 1400, height: 900 };
  docs.height = 900;
  gone(draw, cx);
  click(find(draw(), "row-done"), cx);
  rested(waits, draw, cx);
  assert.match(list(), /Still waiting1.*Old.*Older/s);
});

test("under a pointer, a card marked done stays and no other comes in, until the pointer has left the list", async () => {
  const names = ["a", "b", "c", "d", "e", "f"],
    { docs, draw, cx } = await open(
      Object.fromEntries(names.map((name) => [`${name}.md`, `# Doc ${name}\n\nVerdict: needs you: pick ${name}.\n`])),
      here,
    );
  docs.docs.forEach((doc) => {
    doc.at = Date.now() - names.indexOf(doc.key.at(-4));
  });
  const asks = () =>
      findAll(draw(), (n) => /^card-.*-lift$/.test(n.elementId ?? ""))
        .map((n) => n.elementId)
        .join(),
    first = asks(),
    waits = keeps(cx);
  assert.ok(first && first.split(",").length < names.length, "more than it shows");
  comes(draw, cx);
  markDone(draw, key("a.md"), cx);
  rested(waits, draw, cx);
  assert.equal(asks(), first);
  gone(draw, cx);
  draw();
  runs(waits, draw, cx);
  draw();
  assert.ok(
    !asks().includes("a.md") && asks().includes(names[first.split(",").length]),
    "then the next one has its place",
  );
});

test("under a pointer, the last card says nothing needs you while it stays, and nothing comes in over it", async () => {
  const { docs, draw, cx } = await open(
      { "a.md": "# Doc a\n\nVerdict: needs you: pick a.\n", "b.md": "# Doc b\n\nText.\n" },
      here,
    ),
    waits = keeps(cx);
  for (const doc of docs.docs) doc.at = Date.now();
  comes(draw, cx);
  markDone(draw, key("a.md"), cx);
  rested(waits, draw, cx);
  assert.ok(says(draw(), "Nothing needs you") && !says(draw(), "1 doc needs you"));
  assert.ok(find(draw(), `card-${key("a.md")}-lift`), "its card is still there");
  gone(draw, cx);
  draw();
  runs(waits, draw, cx);
  assert.ok(!find(draw(), `card-${key("a.md")}-lift`));
});

test("a card whose doc was deleted stays under the pointer too, with no check, and a press on it opens nothing", async () => {
  const files = Object.fromEntries(
      ["a", "b"].map((name) => [`${name}.md`, `# Doc ${name}\n\nVerdict: needs you: pick ${name}.\n`]),
    ),
    { docs, draw, cx } = await open(files, here),
    id = `doc-${key("a.md")}`;
  for (const doc of docs.docs) doc.at = Date.now();
  const waits = keeps(cx);
  comes(draw, cx);
  delete files["a.md"];
  await docs.load(cx);
  rested(waits, draw, cx);
  assert.ok(find(draw(), id));
  assert.equal(findAll(find(draw(), id), (n) => n.kind === "svg" && /check/.test(n.arg)).length, 0);
  click(find(draw(), id), cx);
  draw();
  assert.ok(!docs.doc());
});

test("Unread counts only what's still unread, though one just read keeps its place under a pointer", async () => {
  const { docs, draw, cx } = await open(
    Object.fromEntries(["a", "b", "c"].map((name) => [`${name}.md`, `# Doc ${name}\n\nText.\n`])),
    here,
  );
  for (const doc of docs.docs) doc.at = Date.now();
  askedThen(docs);
  assert.equal(unreadHeading(draw()), "3");
  comes(draw, cx);
  click(find(draw(), `mark-${key("a.md")}`), cx);
  assert.equal(unreadHeading(draw()), "2");
  const list = text(find(draw(), "docs-list"));
  assert.ok(
    !list.includes("Everything else") || list.indexOf("Doc a") < list.indexOf("Everything else"),
    "its row stays",
  );
});

test("with a project picked, the bar counts its unread docs alone, as the list does", async () => {
  const { docs, draw, cx } = await open(
    {
      "export/plan.md": "# Export\n\nText.\n",
      "nav/plan.md": "# Nav\n\nText.\n",
      "nav/b.md": "# Next\n\nVerdict: needs you: pick\n",
    },
    {
      ...here,
      shared: {
        "tc.projects": { active: ["shop", "billing"], of: {}, names: {}, spaces: {} },
        "tc.projects.only": "shop",
      },
    },
  );
  docs.origins = new Map(
    docs.docs.map(({ path }) => [path.replaceAll("\\", "/").toLowerCase(), path.includes("nav") ? "shop" : "billing"]),
  );
  for (const doc of docs.docs) doc.at = Date.now();
  askedThen(docs);
  docs.showPage("docs", cx);
  assert.match(text(find(draw(), "day")), /1 ?unread/);
});

test("under a pointer, a doc deleted from Unread or from the rest keeps its place until the pointer has gone", async () => {
  const names = ["a", "b", "c", "d"],
    files = Object.fromEntries(names.map((name) => [`${name}.md`, `# Doc ${name}\n\nText.\n`])),
    { docs, draw, cx } = await open(files, here);
  const listed = () => names.filter((name) => find(draw(), `doc-${key(`${name}.md`)}`)).join("");
  docs.docs.forEach((doc) => {
    doc.at = Date.now();
  });
  assert.equal(listed(), "abcd");
  const waits = keeps(cx);
  comes(draw, cx);
  delete files["a.md"];
  await docs.load(cx);
  draw();
  assert.equal(listed(), "abcd");
  gone(draw, cx);
  runs(waits, draw, cx);
  assert.equal(listed(), "bcd");
});

test("a search with the pointer on the list shows only what it found, once", async () => {
  const names = ["a", "b", "c"],
    { docs, draw, cx } = await open(
      Object.fromEntries(names.map((name) => [`${name}.md`, `# Doc ${name}\n\nAbout ${name.repeat(6)}.\n`])),
      here,
    ),
    rows = () =>
      names.map((name) => findAll(draw(), (n) => n.elementId === `doc-${key(`${name}.md`)}`).length).join("");
  assert.equal(rows(), "111");
  comes(draw, cx);
  docs.query = "aaaaaa";
  assert.equal(rows(), "100");
  docs.query = "zebra";
  assert.equal(rows(), "000");
  docs.query = "";
  assert.equal(rows(), "111");
});

test("under a pointer, the last unread doc takes neither its row nor the bar until the pointer has gone, and a failed read still says why", async () => {
  const files = { "a.md": "# Doc a\n\nVerdict: needs you: pick a.\n", "b.md": "# Doc b\n\nText.\n" },
    { docs, draw, cx } = await open(files, here),
    bar = () => Boolean(find(draw(), "day"));
  docs.docs.forEach((doc) => {
    doc.at = Date.now();
  });
  askedThen(docs);
  docs.width = 1400;
  assert.ok(bar());
  const waits = keeps(cx);
  comes(draw, cx);
  delete files["b.md"];
  await docs.load(cx);
  draw();
  assert.ok(bar() && find(draw(), `doc-${key("b.md")}`));
  docs.error = "No such folder";
  assert.ok(says(draw(), "No such folder"));
  docs.error = null;
  draw();
  gone(draw, cx);
  runs(waits, draw, cx);
  assert.ok(!bar());
});

test("one marked read from its right-click menu keeps its place too", async () => {
  const names = ["a", "b", "c"],
    { docs, draw, cx } = await open(
      Object.fromEntries(names.map((name) => [`${name}.md`, `# Doc ${name}\n\nText.\n`])),
      here,
    ),
    reading = () => {
      const at = text(find(draw(), "docs-list"));
      return at
        .slice(at.indexOf("Unread"), at.includes("Everything else") ? at.indexOf("Everything else") : undefined)
        .match(/Doc [abc]/g).length;
    };
  docs.docs.forEach((doc) => {
    doc.at = Date.now();
  });
  const first = reading();
  assert.equal(first, 3);
  comes(draw, cx);
  findAll(find(draw(), `doc-${key("a.md")}`), (n) => n.handlers?.["on_mouse_down right"])[0].handlers[
    "on_mouse_down right"
  ]({ position: { x: 500, y: 300 } }, cx);
  draw();
  docs.pane = { x: 0, y: 0, width: 1400, height: 900 };
  docs.height = 900;
  gone(draw, cx);
  click(find(draw(), "row-read"), cx);
  assert.equal(reading(), 3);
  gone(draw, cx);
  assert.equal(reading(), 2);
});

// A list of older asks, with the pointer over one of them.
async function waiting(
  files = {
    "old.md": "# Old\n\nVerdict: needs you: pick one.\n",
    "older.md": "# Older\n\nVerdict: needs you: pick two.\n",
  },
) {
  const page = await open(files, here),
    { docs, draw } = page;
  docs.docs.forEach((doc, i) => {
    doc.at = Date.now() - (5 + i) * 86400000;
  });
  askedThen(docs);
  const row = (name) => find(draw(), `doc-${key(name)}`),
    point = (name) => find(row(name), `doc-${key(name)}`).handlers.on_hover(true, page.cx),
    leave = (name) => find(row(name), `doc-${key(name)}`).handlers.on_hover(false, page.cx);
  return {
    ...page,
    row,
    point,
    leave,
    list: () => text(find(draw(), "docs-list")),
  };
}

test("the title and the bar count only what was asked today or yesterday, and older asks alone are said in Home's words", async () => {
  const files = {
    "old.md": "# Old\n\nVerdict: needs you: pick one.\n",
    "older.md": "# Older\n\nVerdict: needs you: pick two.\n",
    "new.md": "# New\n\nVerdict: needs you: pick now.\n",
    "read.md": "# Read\n",
  };
  const { docs, draw, cx } = await waiting(files);
  docs.doc(key("new.md")).at = docs.doc(key("read.md")).at = Date.now();
  askedThen(docs);
  assert.ok(says(draw(), "1 doc needs you"));
  assert.ok(find(draw(), "day-needs"));
  hurry(cx);
  markDone(draw, key("new.md"), cx);
  over(draw);
  assert.ok(says(draw(), "2 older docs are waiting"));
  docs.finding = true;
  const box = () => style(find(draw(), "find-fold"), "w"),
    at = (width) => {
      docs.width = width;
      return box();
    };
  const [roomy, less, narrow] = [1400, 640, 500].map(at);
  assert.deepEqual([roomy, less], [210, 168]);
  assert.ok(narrow > 300, "in a narrow pane the search opens over the whole title");
  docs.finding = false;
  assert.deepEqual([1400, 640, 500].map(at), [28, 28, 28], "and until then it's an icon");
  const icon = find(draw(), "find-open");
  assert.ok(style(icon, "right") !== undefined, "held to the side the box folds to, which is still wide as it starts");
  assert.equal(style(icon, "left"), undefined);
  docs.width = 1400;
  for (const name of ["old.md", "older.md"]) docs.docs = docs.docs.filter((doc) => doc.key !== key(name));
  assert.ok(says(draw(), "Nothing needs you"));
});

test("the search on the list is an icon that opens where it is, and folds once it's left empty, cleared or escaped", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# Doc a\n", "b.md": "# Doc b\n" }, here),
    is = () => (find(draw(), "find") ? "box" : find(draw(), "find-open") ? "icon" : null),
    key = (keystroke) => docs.key({ key: keystroke.split("-").at(-1), keystroke }, cx),
    fires = (event) => docs.find.listeners[event]({}, cx),
    waits = [];
  cx.timer = { ...cx.timer, after: (ms, fn) => ms === 500 && waits.push(fn) };
  assert.equal(is(), "icon");
  click(find(draw(), "find-open"), cx);
  assert.equal(is(), "box", "at once, before the keyboard is there");
  fires("focus");
  fires("blur");
  assert.equal(is(), "icon", "a press elsewhere leaves nothing open");
  key("ctrl-f");
  fires("focus");
  docs.find.set_value("doc a");
  fires("change");
  fires("blur");
  assert.equal(is(), "box", "it stays for as long as it has words");
  key("escape");
  assert.deepEqual([is(), docs.query], ["icon", ""]);
  key("ctrl-f");
  fires("focus");
  key("escape");
  fires("blur");
  assert.equal(is(), "icon", "with nothing typed too");
  key("ctrl-f");
  fires("focus");
  const active = globalThis.window.is_window_active;
  globalThis.window.is_window_active = () => false;
  try {
    fires("blur");
    waits.shift()(cx);
    assert.equal(is(), "box", "another program in front folds nothing");
  } finally {
    globalThis.window.is_window_active = active;
  }
  waits.shift()(cx);
  assert.equal(is(), "box", "back in front, the box has a moment to get the keyboard again");
  waits.shift()(cx);
  assert.equal(is(), "icon", "and one that didn't, as after a press beside it, folds");
  assert.equal(waits.length, 0);
  // Far down the list, the key goes to the top, where the box is.
  const scroll = docs.scrollOf(null),
    { glide } = docs,
    to = glide.to;
  let place = null;
  scroll.y = 900;
  glide.to = async (_scroll, where) => {
    place = where();
  };
  key("ctrl-f");
  glide.to = to;
  assert.deepEqual([is(), place?.tops], ["box", [0]]);
  // A picture over the list goes, or it would hide the box.
  docs.zoomed = {};
  key("ctrl-f");
  assert.equal(docs.zoomed, null);
});

test("after an update each page and list you'd scrolled is where it was from its first draw, and a doc only while it says the same", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const lines = Array.from({ length: 40 }, (_, i) => `Line ${i}.`).join("\n\n"),
    scrollsOf = (docs) => ({
      list: docs.scrolls.get("list"),
      activity: docs.scrolls.get("activity"),
      analytics: docs.scrolls.get("analytics"),
      home: docs.home.scrolls.get("home"),
      agents: docs.home.scrolls.get("agents"),
      doc: docs.scrolls.get(key("ask.md")),
    });
  for (const [page, says] of [
    ["list", ""],
    ["home", ""],
    ["agents", ""],
    ["activity", ""],
    ["analytics", ""],
    ["doc", ""],
    ["doc", "\n\nMore."],
  ]) {
    delete globalThis.tcCarriesOn;
    const files = { "ask.md": `# Ask\n\n${lines}\n` },
      { docs, draw, cx } = await open(files, {
        ...here,
        focused: { tab: "tab1", pane: "p2" },
        panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1" }],
      });
    docs.show(key("ask.md"), cx);
    if (page === "list") docs.show(null, cx);
    else if (page !== "doc") docs.showPage(page, cx);
    draw();
    Object.assign(docs, { width: 900, height: 700, copy: null }); // Of the code before the update.
    Object.assign(scrollsOf(docs)[page], { y: 480, viewport: 700, content: 4000 });
    files["ask.md"] += says;
    const { default: Docs } = await docsMod(),
      next = new Docs();
    next.init(null, cx);
    const scroll = scrollsOf(next)[page];
    scroll.viewport = 0;
    await settle();
    const goal = find(next.render(cx), "stays-down");
    assert.equal(goal && style(goal, "top"), says ? null : 480, `${page}${says}`);
  }
});

test("Docs still has the list on the first draw while a changed reader lists it again", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const { docs, cx, draw } = await open(DOCS, {
    ...here,
    focused: { tab: "tab1", pane: "p2" },
    panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1" }],
  });
  docs.show(null, cx);
  draw();
  docs.copy = null;
  const { lastDocs, holdDocs } = await import("./store.js");
  holdDocs();
  for (const copy of globalThis[Symbol.for("tc-docs.copies")]) copy.letGo();
  holdDocs();
  assert.equal(lastDocs(), null);
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    next = new Docs();
  next.init(null, { ...cx, spawn() {} }); // Herdr dropped the first read.
  assert.ok(docs.docs.length);
  assert.deepEqual(
    next.docs?.map(({ key }) => key),
    docs.docs.map(({ key }) => key),
  );
  const tasks = [],
    retry = () => next.loadAgain({ ...cx, spawn: (task) => tasks.push(task) });
  retry();
  assert.equal(tasks.length, 0, "the first read still has time");
  next.askedAt = Date.now() - 8000;
  retry();
  assert.equal(tasks.length, 1, "a borrowed list doesn't count as a completed read");
  assert.equal(await tasks.shift()(cx), true);
  next.askedAt = Date.now() - 8000;
  retry();
  assert.equal(tasks.length, 0, "stop retrying once this copy read the docs");
});

test("what you've opened on Home is open in its first draw after an update", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const card = (id) => ({ id, kind: "agent", title: `${id} asks`, says: "", from: id, address: id, project: null }),
    pick = (row, title) => ({
      row,
      id: row,
      title,
      words: "Yes",
      state: "working",
      turns: true,
      says: "",
      path: null,
      question: row,
    }),
    { docs, cx } = await open(DOCS, {
      ...here,
      focused: { tab: "tab1", pane: "p2" },
      panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1" }],
      shared: {
        "tc.home.needs": {
          at: Date.now(),
          open: 2,
          older: 0,
          quiet: null,
          items: [card("one"), card("two")],
          picks: [pick("41", "Push it?"), pick("42", "Which color?")],
        },
      },
    }),
    says = (page) => text(page.render(cx)).replaceAll("\u00a0", " ");
  docs.showPage("home", cx);
  assert.doesNotMatch(says(docs), /Which color/);
  click(find(docs.render(cx), "picks-on"), cx);
  docs.home.asks.open = "two";
  docs.home.list.open.add(7);
  docs.home.byProject = true;
  Object.assign(docs.home.summaryScroll, { viewport: 700, content: 1200, y: 232 });
  Object.assign(docs, { width: 1500, height: 700 });
  docs.copy = null; // Of the code before the update.
  Object.assign(docs.scrolls.get("list"), { viewport: 700, content: 4000 });
  const before = says(docs),
    { default: Docs } = await docsMod(),
    next = new Docs();
  assert.match(before, /Which color/);
  next.init(null, cx);
  assert.match(says(next), /Which color/);
  assert.equal(next.home.asks.openId, "two");
  assert.equal(next.home.byProject, true);
  assert.equal(style(find(find(next.render(cx), "home-summary"), "stays-down"), "top"), 232);
  assert.deepEqual([...next.home.list.open], [7]);
  // It took itself for the only Home in sight, and is one with nothing open, or one nobody has noted a place of.
  next.takesPlace("p9");
  assert.equal(next.home.byProject, false);
  assert.deepEqual([next.home.asks.open, next.home.list.open.size, next.home.asks.picksOpen.size], [null, 0, 0]);
  next.takesPlace("p2");
  next.home.list.open.add(9);
  next.takesPlace("p2");
  assert.deepEqual([...next.home.list.open], [7], "and not what was open on the other as well");
});

test("a fresh engine recovers Home's two scrolls and grouping for this pane without storing its words", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const { docs, cx, draw } = await open(DOCS, {
    ...here,
    focused: { tab: "tab1", pane: "p2" },
    panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1" }],
  });
  docs.showPage("home", cx);
  Object.assign(docs, { width: 1500, height: 700 });
  draw();
  docs.home.byProject = true;
  docs.home.list.open.add(7);
  docs.home.asks.open = "words from a private question";
  docs.activity.log.ready = true;
  Object.assign(docs.home.scrolls.get("home"), { viewport: 700, content: 1700, y: 480 });
  Object.assign(docs.home.summaryScroll, { viewport: 700, content: 1200, y: 232 });
  docs.keepHome();
  assert.doesNotMatch(localStorage.getItem("home.places"), /private question/);
  delete globalThis.tcCarriesOn;
  const { default: Docs } = await docsMod(),
    next = new Docs();
  next.init(null, cx);
  assert.equal(next.home.byProject, true);
  assert.deepEqual([...next.home.list.open], [7]);
  assert.equal(next.home.scrolls.get("home").offset().y, 480);
  assert.equal(next.home.summaryScroll.offset().y, 232);
  Object.assign(next, { width: 1500, height: 700 });
  next.activity.log.ready = true;
  next.home.skeleton.wait.bars = 1;
  const scroll = next.home.scrolls.get("home");
  next.render(cx);
  assert.deepEqual(scroll.scrolledTo, [], "a shorter skeleton would clamp the saved position");
  next.home.skeleton.wait.bars = null;
  next.render(cx);
  assert.deepEqual(scroll.scrolledTo, [0]);
  next.takesPlace("p9");
  assert.equal(next.home.scrolls.get("home").offset().y, 0);
});

test("after an update the list keeps its place until the docs are read again, and older days of Activity have none", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const { docs, cx } = await open(DOCS, {
    ...here,
    focused: { tab: "tab1", pane: "p2" },
    panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1" }],
  });
  docs.show(null, cx);
  for (const key of ["list", "activity"])
    Object.assign(docs.scrolls.get(key), { y: 480, viewport: 700, content: 4000 });
  Object.assign(docs, { copy: null });
  docs.activity.before = Date.now();
  const { default: Docs } = await docsMod(),
    next = new Docs();
  next.init(null, cx);
  assert.equal(next.scrolls.get("activity").offset().y, 0);
  const read = next.docs;
  next.docs = null;
  assert.equal(find(next.render(cx), "stays-down"), null, "nothing to stand on");
  next.docs = read ?? docs.docs;
  assert.ok(find(next.render(cx), "stays-down"));
});

test("after an update Activity is on the day it was on, as far down", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const { docs, cx } = await open(DOCS, {
      ...here,
      focused: { tab: "tab1", pane: "p2" },
      panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1" }],
    }),
    yesterday = new Date(new Date().setHours(0, 0, 0, 0));
  yesterday.setDate(yesterday.getDate() - 1);
  for (const key of ["list", "activity"])
    Object.assign(docs.scrolls.get(key), { y: 480, viewport: 700, content: 4000 });
  docs.copy = null;
  docs.activity.dayAt = yesterday.getTime();
  const { default: Docs } = await docsMod(),
    next = new Docs();
  next.init(null, cx);
  assert.equal(next.activity.dayAt, yesterday.getTime());
  assert.notEqual(next.scrolls.get("activity").offset().y, 0);
  // It took itself for the only page in sight, and is another.
  next.takesPlace("p9");
  assert.equal(next.activity.dayAt, null);
});

test("a tab takes only its own pane's place, and none where nothing was updated", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const panes = ["p2", "p3"].map((pane, i) => ({ pane, mod: "tc-docs", tab: `tab${i + 1}` })),
    { docs, cx } = await open(DOCS, { ...here, panes: [panes[0]] }),
    { default: Docs } = await docsMod(),
    next = (tab, pane) => {
      Object.assign(host.state, { panes, focused: { tab, pane } });
      const one = new Docs();
      one.init(null, cx);
      return one;
    },
    home = (one) => one.home.scrolls.get("home");
  Object.assign(home(docs), { y: 480, viewport: 700, content: 4000 });
  assert.equal(home(next("tab2", "p3")).offset().y, 0, "a new tab beside one that's scrolled");
  const other = next("tab2", "p3");
  other.isIn("p3");
  Object.assign(home(other), { y: 1500, viewport: 700, content: 4000 });
  for (const one of [docs, other]) one.copy = null;
  const [first, second] = [next("tab1", "p2"), next("tab2", "p3")];
  assert.deepEqual([home(first).offset().y, home(second).offset().y], [480, 1500]);
  const unseen = next("tab1", "p2");
  assert.equal(home(unseen).offset().y, 480, "it can only take itself for the one in sight");
  host.state.focused = { tab: "tab2", pane: "p3" };
  unseen.render(cx);
  assert.equal(home(unseen).offset().y, 1500, "and looks again as its own tab comes up");
  const wrong = next("tab1", "p2");
  wrong.render(cx);
  Object.assign(home(wrong), { y: 480 });
  wrong.isIn("p3");
  assert.equal(home(wrong).offset().y, 1500, "drawn in another's place already, it goes to its own");
  const none = next("tab1", "p2");
  none.render(cx);
  Object.assign(home(none), { y: 480, viewport: 700, content: 4000 });
  none.isIn("p9");
  assert.equal(home(none).offset().y, 0, "or to its top, with none");
  const read = next("tab1", "p2");
  read.render(cx);
  Object.assign(home(read), { y: 900, viewport: 700, content: 4000 });
  read.isIn("p9");
  assert.equal(home(read).offset().y, 900, "but not from where you've scrolled it since");
});

test("after an update two pages side by side stand where they did, and so does one in a tab nobody looked at for two updates", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const panes = [
      { pane: "p2", mod: "tc-docs", tab: "tab1" },
      { pane: "p3", mod: "tc-docs", tab: "tab1" },
      { pane: "p4", mod: "tc-docs", tab: "tab2" },
    ],
    { docs, cx } = await open(DOCS, { ...here, panes: [panes[0]] }),
    { default: Docs } = await docsMod(),
    home = (one) => one.home.scrolls.get("home"),
    update = (old, inTab = "tab1") => {
      for (const one of old) Object.assign(one, { copy: null, notedBy: null });
      Object.assign(host.state, { panes, focused: { tab: inTab, pane: "p2" } });
      return old.map(() => {
        const one = new Docs();
        one.init(null, cx);
        return one;
      });
    },
    stand = (one, y) => Object.assign(home(one), { y, viewport: 700, content: 4000 });
  docs.isIn("p2");
  let pages = [docs, ...update([docs]), ...update([docs])];
  pages.forEach((one, i) => one.isIn(panes[i].pane));
  pages.forEach((one, i) => stand(one, [480, 900, 1500][i]));
  pages = update(pages);
  for (const one of pages.slice(0, 2)) one.render(cx);
  pages[0].isIn("p2");
  pages[1].isIn("p3");
  assert.deepEqual(
    pages.slice(0, 2).map((one) => home(one).offset().y),
    [480, 900],
  );
  [480, 900].forEach((y, i) => stand(pages[i], y));
  // Herdr lets go of the scrolls of a copy that's gone.
  pages = update(pages, "tab2");
  pages[2].render(cx);
  pages[2].isIn("p4");
  assert.equal(home(pages[2]).offset().y, 1500);
});

test("after an update two pages side by side, each on another page, show in their first draw", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  for (const pages of [
    ["home", "agents"],
    [null, key("report.md")],
    [key("report.md"), "activity"],
  ]) {
    globalThis.TC_CARRIES_ON = true;
    delete globalThis.tcCarriesOn;
    const panes = ["p2", "p3"].map((pane) => ({ pane, mod: "tc-docs", tab: "tab1" })),
      { docs, cx } = await open(DOCS, { ...here, focused: { tab: "tab1", pane: "p2" }, panes: [panes[0]] }),
      { default: Docs } = await docsMod(),
      { sayPage, stripDrawn } = await loadMod("../shared/pages.js"),
      make = () => {
        const one = new Docs();
        one.init(null, cx);
        return one;
      };
    docs.show(key("report.md"), cx); // So it's an open one.
    host.state.panes = panes;
    const beside = make();
    [docs, beside].forEach((one, i) => {
      one.isIn(panes[i].pane);
      Object.assign(one, { active: pages[i], width: i ? 500 : 700, height: 800 });
      sayPage(one.me, one.pageId());
      one.sayDoc(false);
      one.copy = null;
    });
    const next = [make(), make()];
    next.forEach((one, i) => {
      stripDrawn(panes[i].pane);
      one.render(cx);
    });
    assert.deepEqual(
      next.map((one) => [one.unsure(), one.active, one.width]),
      [
        [false, pages[0], 700],
        [false, pages[1], 500],
      ],
      "each at its own pane's width, since at none it draws nothing",
    );
  }
});

test("beside another page, a doc opens where it was left, and a page keeps the size Herdr gave it and none of the pages before", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  delete globalThis.tcCarriesOn;
  const panes = ["p2", "p3"].map((pane) => ({ pane, mod: "tc-docs", tab: "tab1" })),
    { docs, cx } = await open(DOCS, { ...here, focused: { tab: "tab1", pane: "p2" }, panes }),
    { default: Docs } = await docsMod(),
    { sayPage, stripDrawn } = await loadMod("../shared/pages.js"),
    make = () => {
      const one = new Docs();
      one.init(null, cx);
      return one;
    },
    first = (one, i = 0) => {
      stripDrawn(panes[i].pane);
      one.render(cx);
      return one;
    };
  docs.show(key("report.md"), cx);
  docs.isIn("p2");
  sayPage("p2", docs.pageId());
  docs.sayDoc(false);
  Object.assign(docs, { width: 1000, height: 700, copy: null });
  // After an update, once Herdr has said its size already.
  const sized = make();
  Object.assign(sized, { width: 1600, height: 900 });
  assert.deepEqual([first(sized).width, sized.height, sized.before], [1600, 900, null]);
  // One that hears its pane another way lets go of them too.
  const other = make();
  other.isIn("p3");
  assert.equal(other.before, null);
  // With none before it, like the first time after Herdr starts, opening the doc brings its place and its comment back, which taking it over doesn't.
  delete globalThis.tcCarriesOn;
  localStorage.setItem("active", "agents");
  assert.equal(first(make()).active, "agents");
});

test("a page that turns out to be on another doc lets go of the comments of the one it took itself for, once it's drawn", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  delete globalThis.tcCarriesOn;
  const files = { "one.md": "# One\n\nFirst.\n", "two.md": "# Two\n\nSecond.\n" },
    keys = ["one.md", "two.md"].map(key),
    panes = ["p1", "p2", "p3"].map((pane, i) => ({ pane, mod: "tc-docs", tab: i ? "tab1" : "tab2" })),
    { docs, cx } = await open(files, { ...here, focused: { tab: "tab2", pane: "p1" }, panes }),
    { default: Docs } = await docsMod(),
    { sayPage, stripDrawn } = await loadMod("../shared/pages.js"),
    waits = [];
  for (const one of keys) docs.show(one, cx);
  docs.isIn("p1");
  docs.show(keys[0], cx);
  sayPage("p1", docs.pageId());
  docs.sayDoc(false);
  docs.copy = null;
  localStorage.setItem("active", keys[1]);
  host.state.focused = { tab: "tab1", pane: "p2" };
  const next = new Docs();
  next.init(null, cx);
  let left = 0;
  const { leave } = next.comments;
  next.comments.leave = function () {
    left++;
    leave.call(this);
  };
  assert.equal(next.active, keys[1]);
  next.before = [docs]; // As for the pane it turns out to be in.
  host.state.focused = { tab: "tab2", pane: "p1" };
  stripDrawn("p1");
  next.render({ ...cx, timer: { ...cx.timer, after: (ms, fn) => waits.push(fn) } });
  assert.equal(next.active, keys[0]);
  assert.equal(left, 0, "not in the draw");
  waits.forEach((fn) => fn(cx));
  assert.equal(left, 1);
});

test("what's open is said by counts and kinds, and never by a doc's name", async () => {
  const { docs, draw, cx } = await open(DOCS, { ...here, panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1" }] });
  docs.show("home", cx);
  assert.equal(docs.showsNow(), "home");
  docs.show(null, cx);
  assert.match(docs.showsNow(), /^the list of docs, \d+ of them$/);
  docs.show(key("report.md"), cx);
  draw();
  docs.sized.drawn = [0, 1]; // As a draw that was cut off leaves it.
  assert.match(docs.showsNow(), /^a doc of \d+ parts, 0 of them pictures, 2 drawn, the last one part 1, \w+/);
  assert.doesNotMatch(docs.showsNow(), /report/);
});

test("the minute's line says which page drew and what was new on it, and never a doc's name", async () => {
  const { docs, draw, cx } = await open(DOCS, { ...here, panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1" }] }),
    { tally } = globalThis.tcStood;
  docs.show("home", cx);
  draw();
  tally.clear();
  const said = () => [...tally.keys()].filter((name) => name.startsWith("Docs, "));
  docs.show(key("report.md"), cx);
  draw();
  assert.match(said()[0], /^Docs, a doc, for another page/);
  docs.render(cx);
  tally.clear();
  docs.render(cx);
  assert.deepEqual(said(), ["Docs, a doc, for its own"]);
  docs.scrolls.get(docs.active).y = -300;
  tally.clear();
  docs.render(cx);
  assert.deepEqual(said(), ["Docs, a doc, for scrolled"]);
  (await loadMod("../shared/tell.js")).tell("test.news", 1);
  docs.activity.onPage.ran++;
  tally.clear();
  docs.render(cx);
  assert.deepEqual(said(), ["Docs, a doc, for the sidebar's news and a part of it"]);
});

test("an update from code that never noted a place keeps it too, and all else it hands on", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const { docs, cx } = await open(DOCS, {
      ...here,
      focused: { tab: "tab1", pane: "p2" },
      panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1" }],
    }),
    { default: Docs } = await docsMod(),
    home = (one) => one.home.scrolls.get("home");
  Object.assign(docs, { copy: undefined, placeLeft: undefined, width: 900, height: 700 });
  Object.assign(home(docs), { y: 480, viewport: 700, content: 4000 });
  const next = new Docs();
  next.init(null, cx);
  assert.deepEqual([home(next).offset().y, next.width, next.wasIn], [480, 900, "p2"]);
});

test("a doc that took another tab's place goes to where you'd stopped reading once its page knows its pane", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const { docs, cx } = await open(DOCS, {
      ...here,
      focused: { tab: "tab1", pane: "p2" },
      panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1" }],
    }),
    { default: Docs } = await docsMod();
  docs.show(key("report.md"), cx);
  const scroll = docs.scrolls.get(key("report.md"));
  Object.assign(scroll, { y: 300, viewport: 700, content: 4000 });
  docs.copy = null;
  const { keepPlace } = await loadMod("tc-docs/places.js");
  keepPlace(docs.doc(), { hash: docs.doc().hash, piece: 1, share: 0 });
  const next = new Docs();
  next.init(null, cx);
  await settle();
  const its = next.scrolls.get(key("report.md"));
  assert.equal(its.offset().y, 300);
  next.isIn("p9");
  assert.deepEqual([its.offset().y, next.held?.piece], [0, 1]);
});

test("with a dozen and more pages open each still stands where it did after an update", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const panes = Array.from({ length: 16 }, (_, i) => ({ pane: `q${i}`, mod: "tc-docs", tab: `tab${i}` })),
    { docs, cx } = await open(DOCS, { ...here, panes: [] }),
    { default: Docs } = await docsMod(),
    home = (one) => one.home.scrolls.get("home"),
    make = () => {
      const one = new Docs();
      one.init(null, cx);
      return one;
    };
  assert.ok(docs);
  const old = panes.map(make);
  old.forEach((one, i) => {
    one.isIn(panes[i].pane);
    Object.assign(home(one), { y: 100 + i, viewport: 700, content: 4000 });
  });
  for (const one of old) one.copy = null;
  const next = panes.map(make);
  next.forEach((one, i) => one.isIn(panes[i].pane));
  assert.deepEqual(
    next.map((one) => home(one).offset().y),
    panes.map((_, i) => 100 + i),
  );
});

test("after an update the bar over a doc's foot is there from the first draw", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const { docs, draw, cx } = await open(DOCS, { ...here, panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1" }] });
  docs.show(key("report.md"), cx);
  draw();
  Object.assign(docs, { width: 900, height: 700 });
  Object.assign(docs.floated, { tall: 38, wide: 410 });
  const { default: Docs } = await docsMod(),
    next = new Docs();
  next.init(null, cx);
  next.scrolls.get(key("report.md")).viewport = 0;
  await settle();
  next.render(cx);
  assert.deepEqual([next.floated.key, next.floated.tall, next.floated.wide], [key("report.md"), 38, 410]);
});

test("a new tab draws the requested page before its strip answers, even with the docs already in memory", async () => {
  const { cx } = await open(DOCS, {
    ...here,
    focused: { tab: "tab1", pane: "p2" },
    panes: [{ pane: "p2", mod: "tc-docs", tab: "tab1" }],
  });
  const { default: Docs } = await docsMod();
  for (const page of ["home", "activity", "analytics", "agents"]) {
    host.state.shared["tc.docs.keys"] = { fresh: { tab: null, page, at: Date.now(), not: [] } };
    const next = new Docs();
    next.init(null, cx);
    next.width = 1400;
    next.height = 900;
    assert.doesNotMatch(text(next.render(cx)), /Pick a font|The report/);
    assert.equal(next.pageId(), page);
  }
});

for (const source of ["opening note", "tab name", "saved page"])
  test(`Home's tab can appear after init and before the first sized frame (${source})`, async () => {
    const { cx } = await open(DOCS, { ...here, focused: { tab: "tab1", pane: "p1" }, panes: [] });
    const { default: Docs } = await docsMod();
    const next = new Docs();
    next.init(null, cx);
    next.render(cx);
    host.state.panes = [{ pane: "p2", mod: "tc-docs", tab: "tab2" }];
    host.state.focused = { tab: "tab2", pane: "p2" };
    if (source === "opening note")
      host.state.shared["tc.docs.keys"] = { fresh: { tab: null, page: "home", at: Date.now(), not: [] } };
    else if (source === "tab name")
      host.state.spaces = [{ id: "s1", active: true, tabs: [{ id: "tab2", name: "Home" }] }];
    else host.state.shared["tc.docs.shows"] = { p2: "home" };
    Object.assign(next, { width: 1400, height: 900 });
    assert.ok(!find(next.render(cx), "docs-list"));
    assert.equal(next.pageId(), "home");
  });

test("after an update a tab on Home starts on Home, though another tab was on a doc last", async () => {
  const { cx } = await open(
    { "ask.md": "# Ask me something\n\nVerdict: needs you: pick.\n" },
    {
      ...here,
      focused: { tab: "tab1", pane: "p2" },
      panes: [
        { pane: "p2", mod: "tc-docs", tab: "tab1" },
        { pane: "p3", mod: "tc-docs", tab: "tab2" },
      ],
    },
  );
  host.state.shared["tc.docs.shows"] = { p2: "home", p3: "docs" };
  localStorage.setItem("open", JSON.stringify([key("ask.md")]));
  localStorage.setItem("active", key("ask.md")); // As the page in the other tab left it.
  const { default: Docs } = await docsMod(),
    next = new Docs();
  next.init(null, cx);
  assert.equal(next.me, null, "it doesn't know its pane yet");
  assert.equal(next.active, "home");
  assert.doesNotMatch(text(next.render(cx)), /Ask me something/);
});

test("Mark all as done clears what still waits into one line, whose Undo brings back just those", async () => {
  const files = {
    "old.md": "# Old\n\nVerdict: needs you: pick one.\n",
    "older.md": "# Older\n\nVerdict: needs you: pick two.\n",
    "oldest.md": "# Oldest\n\nVerdict: needs you: pick three.\n",
    "new.md": "# New\n\nVerdict: needs you: pick now.\n",
  };
  const { docs, draw, cx, point, list } = await waiting(files),
    needs = () => host.state.shared["tc.docs.needs"].map((d) => d.title).sort();
  docs.doc(key("new.md")).at = Date.now();
  askedThen(docs);
  point("old.md");
  markDone(draw, key("old.md"), cx);
  assert.equal(text(find(draw(), "waiting-all")).trim(), "Mark all as done");

  click(find(draw(), "waiting-all"), cx);
  assert.deepEqual(needs(), ["New"], "what was asked today isn't one of them");
  assert.match(list(), /2 docs marked as done ?Undo/);
  assert.ok(!list().includes("Still waiting"));
  click(find(draw(), "waiting-undo"), cx);
  assert.deepEqual(needs(), ["New", "Older", "Oldest"], "the one marked done before that stays done");
  assert.match(list(), /Still waiting2/);

  click(find(draw(), "waiting-all"), cx);
  docs.show(key("new.md"), cx);
  draw();
  docs.show(null, cx);
  assert.ok(!list().includes("marked as done"), "the line goes once the list is left");
});

test("undoing Mark all as done leaves a doc alone that asked something else since and was settled again", async () => {
  const files = {
    "old.md": "# Old\n\nVerdict: needs you: pick one.\n",
    "older.md": "# Older\n\nVerdict: needs you: pick two.\n",
  };
  const { docs, draw, cx, list } = await waiting(files),
    needs = () => host.state.shared["tc.docs.needs"].map((d) => d.title);
  click(find(draw(), "waiting-all"), cx);
  files["old.md"] = files["old.md"].replace("pick one", "say yes");
  await docs.load(cx);
  for (const doc of docs.docs) doc.at = Date.now() - 5 * 86400000;
  askedThen(docs);
  docs.markHere(docs.doc(key("old.md")), true);
  draw();
  docs.marked.clear();
  click(find(draw(), "waiting-undo"), cx);
  assert.deepEqual(needs(), ["Older"]);

  find(draw(), "more-waiting").handlers.on_click({}, cx);
  assert.ok(
    list().includes("Pick two."),
    "the second press of a double click on Undo doesn't fold what it brought back",
  );
});

test("a doc keeps the time it asked through edits, until it asks something else", async () => {
  const files = {
    "one.md":
      "# One\n\nVerdict: needs you: pick one.\n\n## 1. Which?\n\n- **a. This.** Recommended: it fits.\n- **b. That.** It lasts.\n",
  };
  const { docs, cx } = await open(files, here),
    asked = () => host.state.shared["tc.docs.answers"][key("one.md")].asks?.at;
  const first = docs.docs[0].at,
    save = async (change) => {
      files["one.md"] = change(files["one.md"]);
      await docs.load(cx);
      return docs.docs[0].at;
    };
  assert.equal(asked(), first);
  await save((words) => words.replace("**a. This.**", "**a. This one.**").replace("Which?", "Which should it?"));
  await save((words) => `${words}\nA note from its agent.\n`);
  assert.deepEqual(
    [asked(), host.state.shared["tc.docs.needs"][0].asked],
    [first, first],
    "a small edit doesn't move it",
  );
  const more = await save((words) => `${words}\n## 2. When?\n\n- **a. Now.** Recommended: ready.\n- **b. Later.**\n`);
  assert.equal(asked(), more, "another question is a new ask");
  const swapped = await save((words) => words.replace("When?", "Delete the old ones?"));
  assert.equal(asked(), swapped, "and so is another question under the same number");
  const other = await save((words) => words.replace("pick one", "pick both"));
  assert.equal(asked(), other, "and so is another verdict");
  await save((words) => words.replace("needs you: pick both", "good"));
  assert.equal(asked(), undefined);
});

test("the last one marked done takes Still waiting with it, once the pointer has left the list", async () => {
  const { draw, cx, point, leave, list } = await waiting(),
    waits = keeps(cx),
    folding = () => style(find(draw(), "section-waiting-fold"), "h") !== undefined;
  comes(draw, cx);
  for (const name of ["old.md", "older.md"]) {
    point(name);
    markDone(draw, key(name), cx);
  }
  assert.match(list(), /Still waiting(?!\d).*Old.*Older/s, "both there, and neither counted");
  skipped += 2000;
  draw();
  leave("older.md");
  assert.ok(!folding(), "the pointer is on its way somewhere");
  skipped += 60_000;
  assert.ok(!folding(), "it rests on a row under them");
  gone(draw, cx);
  assert.ok(folding());
  runs(waits, draw, cx);
  assert.ok(!list().includes("Still waiting"));
  assert.match(list(), /All docsLast 7 days2/);
});

test("a right click on a doc offers what its hover does, and takes back one marked done anywhere in the list", async () => {
  const { docs, draw, cx, row } = await waiting({
      "old.md": "# Old\n\nVerdict: needs you: pick one.\n",
      "plain.md": "# Plain\n\nText.\n",
    }),
    needs = () => host.state.shared["tc.docs.needs"].map((d) => d.title);
  const press = (name) => {
    row(name).handlers["on_mouse_down right"]({ position: { x: 500, y: 300 } }, cx);
    draw();
    docs.pane = { x: 0, y: 0, width: 1400, height: 900 };
    docs.height = 900;
  };
  const labels = () =>
    ["row-done", "row-read", "row-pin", "row-link"]
      .map((id) => find(draw(), id))
      .filter(Boolean)
      .map((item) => text(item).trim());

  press("old.md");
  assert.deepEqual(labels(), ["Mark as done", "Pin", "Copy link"]);
  click(find(draw(), "row-done"), cx);
  assert.deepEqual([needs(), labels(), docs.here()], [[], [], null], "the menu closes and the doc stays shut");
  docs.show(key("plain.md"), cx);
  draw();
  docs.show(null, cx);
  docs.unfolded.add("day:Last 7 days");
  press("old.md");
  assert.deepEqual(labels(), ["Mark as not done", "Pin", "Copy link"]);
  click(find(draw(), "row-done"), cx);
  assert.deepEqual(needs(), ["Old"]);

  press("plain.md");
  assert.deepEqual(labels(), ["Mark as unread", "Pin", "Copy link"], "just opened, so it's read");
});

// Which docs each part of the list has, by their file's letter, in the order they stand.
const partsOf = (tree) => {
  const all = {};
  let part = null;
  for (const n of findAll(find(tree, "docs-list"), (n) => /^(?:more|card|doc)-/.test(n.elementId ?? ""))) {
    const head = /^more-(?:day:)?([\w ]+)$/.exec(n.elementId)?.[1],
      name = /^(?:card|doc)-.*\/(\w+)\.md$/.exec(n.elementId)?.[1];
    if (head) part = head;
    else if (name && !all[part ?? "cards"]?.includes(name))
      all[part ?? "cards"] = `${all[part ?? "cards"] ?? ""}${name}`;
  }
  return all;
};
async function pinnable(more = {}) {
  const files = {
      a: "# A\n\nVerdict: needs you: pick one.\n",
      b: "# B\n",
      c: "# C\n",
      d: "# D\n",
      e: "# E\n\nVerdict: needs you: pick two.\n",
    },
    at = { a: 0, b: 1, c: 2, d: 3, e: 9 * 86400000 },
    names = Object.fromEntries(Object.entries(files).map(([name, body]) => [`${name}.md`, body])),
    p = await open(names, { ...here, ...more });
  const dated = () => {
    for (const doc of p.docs.docs) doc.at = new Date().setHours(0, 0, 9, 0) - at[doc.key.at(-4)] * 1000;
    p.docs.doc(key("e.md")) && (p.docs.doc(key("e.md")).at = Date.now() - at.e);
  };
  dated();
  askedThen(p.docs);
  for (const name of ["c.md", "d.md"]) host.state.shared["tc.docs"].seen[key(name)] = p.docs.doc(key(name)).hash;
  const waits = keeps(p.cx);
  return {
    ...p,
    files: names,
    parts: () => partsOf(p.draw()),
    rests: () => rested(waits, p.draw, p.cx),
    // By the pin on its row, with the pointer there.
    press: (name) => {
      p.docs.over = `doc-${key(name)}`;
      click(find(p.draw(), `pin-row-doc-${key(name)}`), p.cx);
      p.docs.over = null;
    },
  };
}

test("pinned docs lead the list in the order they were pinned, each there once, and with none there's no such part", async () => {
  const p = await pinnable();
  const before = p.parts();
  assert.deepEqual(before, { cards: "a", waiting: "e", reading: "b", Today: "cd" });
  assert.ok(!text(p.draw()).includes("Pinned"));
  for (const name of ["d.md", "b.md", "e.md"]) p.press(name);
  p.rests();
  assert.deepEqual(p.parts(), { cards: "a", pinned: "dbe", Today: "c" });
  assert.match(text(find(p.draw(), "docs-list")), /Pinned ?3/);
  p.press("c.md");
  assert.ok(!find(p.draw(), `pinned-${key("a.md")}`));
  p.docs.pin(key("a.md"), true);
  p.rests();
  assert.ok(find(p.draw(), `pinned-${key("a.md")}`), "its card says it's pinned");
  assert.deepEqual(p.parts(), { cards: "a", pinned: "dbec" }, "one whose card is up is higher still");
  p.docs.markHere(p.docs.doc(key("a.md")), true);
  p.rests();
  p.rests(); // The row over the page hears of it too, a draw later.
  assert.deepEqual(p.parts(), { pinned: "dbeca" }, "and has its place there once that's answered");
  for (const name of ["d", "b", "e", "c", "a"]) p.press(`${name}.md`);
  p.rests();
  p.rests(); // The heading folds away with the last row.
  assert.ok(!text(p.draw()).includes("Pinned"));
  p.docs.query = "a";
  p.press("a.md");
  assert.equal(findAll(p.draw(), (n) => n.elementId === `doc-${key("a.md")}`).length, 1, "a search has it once too");
});

function pressRowPin(p, name) {
  const id = `doc-${key(name)}`;
  find(p.draw(), id).handlers.on_hover(true, p.cx);
  click(find(p.draw(), `pin-row-${id}`), p.cx);
}

test("a doc in In progress moves to Pinned at the press and back at the next, with the pointer still on the list", async () => {
  const p = await pinnable({ terminals: [{ address: "t7", status: "working" }] });
  host.state.shared["tc.docs.plans"] = [{ address: "t7", path: `${PLANS}/d.md`, at: NOW }];
  comes(p.draw, p.cx);
  assert.equal(p.parts().working, "d");
  pressRowPin(p, "d.md");
  p.draw();
  assert.equal(p.parts().pinned, "d");
  p.rests();
  assert.equal(p.parts().working, undefined);
  assert.deepEqual(p.docs.open, []);
  pressRowPin(p, "d.md");
  p.rests();
  assert.equal(p.parts().working, "d");
  assert.equal(p.parts().pinned, undefined);
});

test("unpinning from a row menu returns the doc once, with less motion too", async (t) => {
  const { setStill } = await import("../../shared/motion.js");
  t.after(() => setStill(false));
  for (const still of [false, true]) {
    const p = await pinnable();
    setStill(still);
    p.press("b.md");
    p.rests();
    comes(p.draw, p.cx);
    const row = find(p.draw(), `doc-${key("b.md")}`);
    row.handlers["on_mouse_down right"]({ position: { x: 500, y: 330 } }, p.cx);
    p.draw();
    Object.assign(p.docs, { pane: { x: 0, y: 0, width: 1400, height: 900 }, height: 900 });
    click(find(p.draw(), "row-pin"), p.cx);
    p.rests();
    assert.equal(p.parts().reading, "b");
    assert.equal(p.parts().pinned, undefined);
    assert.equal(findAll(p.draw(), (n) => n.elementId === `doc-${key("b.md")}`).length, 1);
  }
});

test("two different pins pressed before Docs redraws both move", async () => {
  const p = await pinnable();
  comes(p.draw, p.cx);
  const pin = (name) => p.docs.pinHere(p.docs.doc(key(name)));
  pin("d.md");
  pin("c.md");
  p.rests();
  assert.equal(p.parts().pinned, "dc");
  assert.deepEqual(p.docs.open, []);
});

test("a press moves only its own doc while a pin from another page still waits", async () => {
  const p = await pinnable();
  comes(p.draw, p.cx);
  p.docs.pin(key("b.md"), true);
  assert.equal(p.parts().pinned, undefined);
  pressRowPin(p, "c.md");
  pressRowPin(p, "c.md");
  pressRowPin(p, "d.md");
  p.rests();
  assert.equal(p.parts().pinned, "d");
  assert.equal(p.parts().reading, "b");
  gone(p.draw, p.cx);
  p.rests();
  assert.equal(p.parts().pinned, "bd");
});

test("a pin in a filtered list stays in the results until the filter clears", async () => {
  const p = await pinnable();
  p.docs.query = "d";
  comes(p.draw, p.cx);
  pressRowPin(p, "d.md");
  p.rests();
  assert.equal(findAll(p.draw(), (n) => n.elementId === `doc-${key("d.md")}`).length, 1);
  assert.equal(find(p.draw(), "more-pinned"), null);
  p.docs.query = "";
  p.rests();
  assert.equal(p.parts().pinned, "d");
});

test("a second press on the same pin cancels the move, and the next pin respects a folded group", async () => {
  const p = await pinnable();
  p.press("c.md");
  p.rests();
  click(find(p.draw(), "more-pinned"), p.cx);
  p.rests();
  comes(p.draw, p.cx);
  for (const _ of [1, 2]) p.docs.pinHere(p.docs.doc(key("d.md"))); // Before a redraw.
  p.rests();
  assert.equal(p.parts().Today, "d");
  assert.equal(p.docs.here(), null);
  pressRowPin(p, "d.md");
  p.rests();
  assert.match(text(find(p.draw(), "more-pinned")), /Pinned ?2/);
  assert.equal(find(p.draw(), `doc-${key("d.md")}`), null);
  click(find(p.draw(), "more-pinned"), p.cx);
  p.rests();
  assert.equal(p.parts().pinned, "cd");
  pressRowPin(p, "c.md");
  pressRowPin(p, "c.md");
  p.rests();
  assert.equal(p.parts().pinned, "dc", "repinning puts it last");
});

test("the list holds a pin or unpin made on another page until the pointer leaves Docs", async () => {
  const p = await pinnable(),
    was = p.parts(),
    pinOf = (name) => find(p.draw(), `pin-row-doc-${key(name)}`);
  comes(p.draw, p.cx);
  p.docs.pin(key("d.md"), true);
  p.rests();
  assert.deepEqual(p.parts(), was);
  assert.equal(pinOf("d.md").tip ?? pinOf("d.md").label, "Unpin", "even after a minute at rest");
  assert.ok(!pinOf("c.md"));
  gone(p.draw, p.cx);
  p.rests();
  assert.equal(p.parts().pinned, "d");
  assert.ok(!pinOf("d.md"), "there its heading says it");
  comes(p.draw, p.cx);
  p.docs.pin(key("d.md"), false);
  p.rests();
  assert.equal(p.parts().pinned, "d");
  gone(p.draw, p.cx);
  p.rests();
  assert.deepEqual(p.parts(), was);
});

test("Pinned is there as the list comes back under a resting pointer, after a search and once the docs are read", async () => {
  const p = await pinnable();
  p.draw();
  comes(p.draw, p.cx);
  p.docs.query = "d";
  p.draw();
  comes(p.draw, p.cx);
  p.press("d.md");
  p.docs.query = "";
  assert.equal(p.parts().pinned, "d");
  const { docs } = p.docs;
  p.docs.pin(key("d.md"), false);
  gone(p.draw, p.cx);
  p.rests();
  p.docs.docs = null;
  p.draw();
  p.docs.resting.here.add("lists");
  p.docs.pin(key("c.md"), true);
  p.draw();
  p.docs.docs = docs;
  assert.equal(p.parts().pinned, "c");
});

test("a search's rows know a pin made elsewhere meanwhile, and a press then lets it go", async () => {
  const p = await pinnable();
  p.press("c.md");
  p.docs.query = "d";
  p.draw();
  localStorage.setItem("tabs.kept", JSON.stringify([key("d.md"), key("c.md")]));
  p.press("d.md");
  assert.deepEqual(JSON.parse(localStorage.getItem("tabs.kept")), [key("c.md")]);
});

test("Pinned folded shut has the red dot while an old question is in it", async () => {
  const p = await pinnable(),
    dotted = () =>
      findAll(find(p.draw(), "more-pinned"), (n) => n.calls?.some(([call, [px]]) => call === "size" && px === 8))
        .length;
  p.press("e.md");
  p.rests();
  click(find(p.draw(), "more-pinned"), p.cx);
  p.rests();
  assert.equal(dotted(), 1);
});

test("a pin in the list is the pin of its tab, and closing the tab keeps it", async () => {
  const p = await pinnable(),
    tab = (name) => p.docs.bar().docs.find((doc) => doc.key === key(name));
  p.docs.show(key("d.md"), p.cx);
  p.docs.show(null, p.cx);
  p.press("d.md");
  assert.equal(tab("d.md").kept, true);
  p.docs.runCommand(`pin=${key("d.md")}`, p.cx);
  p.rests();
  assert.equal(p.parts().pinned, undefined);
  p.docs.runCommand(`pin=${key("d.md")}`, p.cx);
  p.docs.close(key("d.md"), p.cx);
  p.rests();
  assert.deepEqual([tab("d.md").kept, p.parts().pinned], [true, "d"], "its square stays, since it's still pinned");
  p.docs.runCommand(`pin=${key("d.md")}`, p.cx);
  p.rests();
  assert.equal(p.parts().pinned, undefined, "the command does it on one that isn't open too");
  p.docs.runCommand(`pin=${key("d.md")}`, p.cx);
  p.docs.show(key("d.md"), p.cx);
  assert.equal(tab("d.md").kept, true, "and it's pinned as it opens again");
});

test("a pinned doc that moved stays pinned however many move after it, and one that's gone leaves by itself", async () => {
  const p = await pinnable();
  for (const name of ["c.md", "d.md"]) p.press(name);
  p.rests();
  p.files["f.md"] = p.files["d.md"];
  delete p.files["d.md"];
  await p.docs.load(p.cx);
  p.rests();
  assert.equal(p.parts().pinned, "cf");
  host.state.shared["tc.docs.moved"] = {}; // Only so many moves are remembered.
  p.rests();
  assert.equal(p.parts().pinned, "cf");
  delete p.files["c.md"];
  await p.docs.load(p.cx);
  p.rests();
  assert.equal(p.parts().pinned, "f");
});

test("a pin made on another page shows in a list that's up, and the list's next skeleton has room for Pinned", async () => {
  const p = await pinnable({ focused: { pane: "p2", tab: "t1" }, panes: [{ pane: "p2", tab: "t1", mod: "tc-docs" }] });
  p.draw();
  let asked = 0;
  const cx = { ...p.cx, notify: () => asked++ };
  p.docs.seePins(cx);
  p.docs.seePins(cx);
  assert.equal(asked, 0);
  localStorage.setItem("tabs.kept", JSON.stringify([key("d.md")]));
  p.docs.seePins(cx);
  p.docs.seePins(cx);
  assert.equal(asked, 1);
  const heads = () => {
    p.draw();
    p.docs.keepShape();
    return JSON.parse(localStorage.getItem("docs.shape")).parts.map(({ rows, top }) => [rows.length, top]);
  };
  p.rests();
  assert.deepEqual(heads()[0], [1, true]);
  assert.equal(heads().length, 4, "over Still waiting, Unread and the day");
});

test("a change's picture opens over the page that's on screen, or over Home with none, and keeps Home visible", async () => {
  const { openPicture } = await loadMod("../shared/open-page.js");
  const row = await open(DOCS, { props: SIDEBAR, ...SESSION });
  host.ran.length = 0;
  openPicture("/d/two.png");
  const sent = saidNow["tc.docs.open"];
  assert.deepEqual([host.ran[0][0], sent.picture, sent.page, sent.stays], ["tab.new", "/d/two.png", "home", undefined]);
  host.state.panes = [...SESSION.panes, { pane: "p2", mod: "tc-docs", tab: "tab1" }];
  host.ran.length = 0;
  click(button(row.draw(), "home"), row.cx);
  openPicture("/d/two.png");
  const want = saidNow["tc.docs.open"];
  assert.deepEqual([moves(), want.page, want.stays], [[], "home", true]);
  const { docs, draw, cx } = await open(DOCS, { ...here, panes: host.state.panes });
  assert.equal(docs.turnsNow({ ...want, picture: undefined }), true);
  assert.equal(docs.turnsNow(want), false, "a file never opens in the middle of a draw");
  const opened = [];
  docs.openFile = (path) => opened.push(path);
  docs.showPage("home", cx);
  Object.assign(docs, { width: 1000, height: 800 });
  docs.takes(want, cx);
  assert.deepEqual([opened, docs.here()], [["/d/two.png"], "home"]);
  let drawn = 0;
  const own = docs.home.draw;
  docs.home.draw = function (...all) {
    drawn += 1;
    return own.apply(this, all);
  };
  draw();
  assert.equal(drawn, 1);
  docs.openImage({ path: "docs-images/a.png", size: { width: 2000, height: 1000 } });
  docs.zoomed.phase = "open";
  const over = draw();
  assert.equal(drawn, 1, "the picture doesn't rebuild Home");
  assert.ok(find(over, "zoomed"));
  assert.equal(drawn, 2, "Home shows through the dimming");
  docs.zoomed = null;
  draw();
  assert.equal(drawn, 3);
});

// An enlarged image in a 1000 by 800 page, and the pointer over it.
async function enlarged(size = { width: 2000, height: 1000 }) {
  const { docs, draw, cx } = await open(DOCS, here);
  docs.show(key("asks.md"), cx);
  Object.assign(docs, { width: 1000, height: 800 });
  docs.openImage({ path: "docs-images/a.png", size });
  draw(); // The page tells the image its size as it draws.
  const send = (name, event) => find(draw(), "zoomed").handlers[name](event, cx),
    at = (x, y) => ({ local_position: { x, y } });
  return {
    docs,
    draw,
    cx,
    send,
    at,
    click: async (x, y, click_count = 1) => {
      send("on_mouse_down left", { click_count, ...at(x, y) });
      send("on_mouse_up left", { click_count, ...at(x, y) });
      for (let i = 0; i < 400; i++) await null;
      await settle();
    },
    percent: () => text(find(draw(), "zoomed-real")),
  };
}

test("an image opens whole, a click goes to its real size, and a double click shows all of it again", async () => {
  const { docs, click: press, percent } = await enlarged();
  assert.equal(percent(), "48%");
  await press(500, 400);
  await press(500, 400, 2);
  assert.equal(percent(), "100%", "a double click on a whole image is one zoom in, not in and out");
  await press(500, 400);
  await press(500, 400, 2);
  assert.equal(percent(), "48%");
  await press(500, 20);
  assert.equal(docs.zoomed, null, "a click beside it closes it");
});

// A doc with four pictures, the third of them gone, and the first one enlarged by a press on it.
async function gallery(name = "a.md") {
  const pics = ["one", "two", "gone", "one"].map((file, i) => `![Caption ${i + 1}](${file}.png)`);
  const files = { "a.md": `# A\n\n${pics.join("\n\nText.\n\n")}\n`, "b.md": "# B\n\n![Only](one.png)\n" };
  const page = await open(files, here),
    { docs, draw, cx } = page,
    k = key(name);
  Object.assign(docs, { width: 1000, height: 800 });
  docs.show(k, cx);
  draw();
  const hash = docs.doc().hash,
    sizes = { one: { width: 800, height: 400 }, two: { width: 2000, height: 300 } };
  for (const [file, size] of Object.entries(sizes))
    docs.images.set(`${k}|${file}.png`, { hash, path: `docs-images/${file}.png`, size });
  docs.images.set(`${k}|gone.png`, { hash });
  const first = docs.doc().blocks.findIndex((b) => b.kind === "image") + 1;
  click(find(draw(), `image-${k}|${first}`), cx);
  const event = { ...cx, stop_propagation() {} };
  return {
    ...page,
    k,
    event,
    save: async (change) => {
      files[name] = change(files[name]);
      await docs.load(cx);
      draw();
    },
    press: (id) => {
      const el = find(draw(), id);
      el.handlers.on_click?.({}, event);
    },
    keys: (...names) => names.forEach((one) => docs.key({ key: one }, event)),
    says: () => {
      const at = find(draw(), "zoomed-at"),
        words = find(draw(), "zoomed-words");
      return [at && text(at), words && text(words)];
    },
  };
}

test("opening a picture dismisses a hover card already up on the page", async () => {
  const { docs, draw, cx } = await open(DOCS, here);
  const id = `doc-${key("report.md")}`;
  assert.ok(restOn(docs.cards, id, draw, cx));
  docs.openImage({ path: "docs-images/a.png", size: { width: 800, height: 400 } });
  assert.equal(find(draw(), `${id}-inside`), null);
});

test("the Docs list ignores pointer moves over the picture, including on kept rows", async () => {
  const { docs, draw, cx } = await open(DOCS, here);
  const id = `doc-${key("report.md")}`;
  const before = find(draw(), id);
  find(draw(), "docs-list").handlers.on_hover(true, cx);
  before.handlers.on_hover(true, cx);
  assert.equal(docs.over, id);
  docs.openImage({ path: "docs-images/a.png", size: { width: 800, height: 400 } });
  let asks = 0;
  const over = { ...cx, notify: () => asks++ };
  for (const row of [before, find(draw(), id)]) row.handlers.on_hover(true, over);
  find(draw(), "docs-list").handlers.on_mouse_move({}, over);
  assert.equal(asks, 0);
  assert.equal(docs.resting.here.size, 0);
  assert.notEqual(docs.over, id);
  docs.closeImage();
  find(draw(), id).handlers.on_hover(true, over);
  assert.equal(docs.over, id);
});

test("the paragraph, title, time and tooltip under a picture never ask for a draw", async () => {
  const { docs, draw, cx, k } = await gallery();
  const index = docs.doc().blocks.findIndex((block) => block.text === "Text.");
  const part = `part-${k}|${index}`;
  docs.zoomed.phase = "open";
  draw();
  const page = docs.behind.view.render(cx);
  let asks = 0;
  const over = { ...cx, notify: () => asks++ };
  for (const id of [part, `title-row-${k}`, "updated"]) {
    const row = find(page, id);
    assert.ok(row, id);
    row.handlers.on_hover?.(true, over);
  }
  const tip = find(page, "updated").tipLayer;
  assert.ok(tip);
  tip.handlers.on_mouse_move?.({ position: { x: 2, y: 4 }, bounds: { x: 0, y: 0, width: 80, height: 24 } }, over);
  assert.equal(asks, 0);
  assert.equal(docs.motion.tips.over.size, 0);
  assert.equal(find(draw(), `comment-${index}`), null);
  assert.ok(find(draw(), "zoomed").handlers.on_window_mouse_move);
  docs.closeImage();
  find(draw(), part).handlers.on_hover(true, over);
  assert.ok(find(draw(), `comment-${index}`));
});

test("Home rows including one kept from before a picture stay quiet until it closes", async () => {
  const { docs, draw, cx } = await open(DOCS, here);
  docs.showPage("home", cx);
  Object.assign(docs, { width: 1000, height: 800 });
  let held = 0;
  docs.home.holdRows = () => held++;
  const before = find(draw(), "page-rows");
  docs.openImage({ path: "docs-images/a.png", size: { width: 800, height: 400 } });
  const behind = find(draw(), "page-rows");
  for (const row of [before, behind]) {
    row.handlers.on_hover?.(true, cx);
    row.handlers.on_mouse_move?.({}, cx);
  }
  assert.equal(held, 0);
  docs.closeImage();
  before.handlers.on_hover(true, cx);
  assert.equal(held, 1);
});

test("news read by a closed picture no longer wakes Docs", async () => {
  const { wakeReaders } = await loadMod("../shared/lists.js");
  const { docs, cx } = await gallery();
  const live = { ...cx, spawn: (fn) => void fn(live) };
  docs.render(live);
  cx.soon(live);
  await settle();
  const used = new Set(docs.pictureMotion.used);
  docs.closeImage();
  docs.render(live);
  cx.soon(live);
  await settle();
  const only = [...used].find((key) => !docs.motion.used.has(key));
  assert.ok(only);
  let asks = 0;
  live.notify = () => asks++;
  wakeReaders(only);
  await settle();
  assert.equal(asks, 0);
});

test("the doc stays behind the picture without being rebuilt for zoom and pan", async () => {
  const { docs, draw, cx, k } = await gallery();
  docs.zoomed.phase = "open";
  const page = draw();
  assert.ok(find(page, `scroll-${k}`), "the reader stays where it was");
  assert.equal(
    style(find(page, `frame-${k}|${docs.zoomed.set.index + 1}`), "opacity"),
    0,
    "no second copy peeking out",
  );
  assert.ok(findAll(page, (n) => n.view && find(n, `scroll-${k}`)).length, "the reader has its own view");
  const layer = find(page, "zoomed");
  docs.page = () => assert.fail("the picture redrew the reader");
  const at = { local_position: { x: 480, y: 350 } };
  const stage = layer.handlers;
  stage.on_scroll_wheel({ ...at, delta: { x: 0, y: 300 } }, cx);
  const zoom = docs.zoomed.shown();
  assert.ok(zoom.scale > docs.zoomed.fit().scale);
  stage["on_mouse_down left"](at, cx);
  stage.on_window_mouse_move({ pressed_button: "left", local_position: { x: 430, y: 350 } }, cx);
  assert.equal(docs.zoomed.shown().x, zoom.x - 50);
  assert.ok(find(layer, "zoomed-real"));
  draw();
});

test("only the pixels of a picture crossing the top get a line, not its caption or the following text", async () => {
  const { docs, k, draw } = await gallery();
  docs.closeImage();
  const doc = docs.doc(),
    scroll = docs.scrolls.get(k);
  const first = doc.blocks.findIndex((b) => b.kind === "image") + 1;
  for (let i = 0; i <= doc.blocks.length; i++) docs.heights.set(`${k}|${i}`, i === first ? 520 : 90);
  const start = docs.tops(doc)[first];
  const edge = (y) => {
    scroll.y = y;
    return find(draw(), "page-cut");
  };
  assert.equal(edge(0), null);
  assert.equal(edge(start + 12), null);
  assert.ok(edge(start + 40));
  assert.equal(edge(start + 490), null);
  assert.equal(edge(start + 550), null);
});

test("a doc saved under an enlarged picture asks for no draws until the picture closes", async () => {
  const p = await gallery(),
    { docs, draw, cx } = p;
  docs.pieces.waits = () => true; // No piece here ever gets a height, which a page that has come in asks for draws to learn.
  let asked = 0;
  const looks = () => {
    asked = 0;
    for (let i = 0; i < 3; i++) {
      docs.followScroll({ ...cx, notify: () => asked++ });
      draw();
    }
    return asked;
  };
  docs.zoomed.phase = "open";
  draw();
  assert.equal(looks(), 0);
  await p.save((body) => `${body}\n## Questions\n\n1. Which one?\n   - **a. This.** Recommended.\n   - **b. That.**\n`);
  assert.equal(looks(), 0, "the page waits until the picture closes to follow the scroll again");
  docs.zoomed = null;
  draw();
  assert.equal(looks(), 0, "and the first one after has it");
});

test("pictures that come in one by one share their draws, and none shows before it's drawn on its way in", async () => {
  const { docs } = await gallery(),
    timers = [];
  let drew = 0;
  const cx = { notify: () => drew++, timer: { after: (ms, then) => timers.push({ ms, then }) } },
    runs = () => timers.splice(0).map(({ ms, then }) => (then(cx), ms));
  Object.assign(docs, { pictureDraw: 0, picturesAt: 0 });
  docs.motion.comes("a");
  docs.pictureNews(cx);
  for (const id of ["b", "c"]) {
    docs.motion.comes(id);
    docs.pictureNews(cx);
  }
  const there = () => ["a", "b", "c"].map((id) => docs.motion.arrived(id)).join();
  assert.deepEqual([runs(), drew, there()], [[0], 1, "false,false,false"], "the first waits for nothing");
  runs();
  assert.deepEqual([drew, there()], [2, "true,true,true"]);
  docs.pictureNews(cx);
  const [wait] = runs();
  assert.ok(wait > 100 && wait <= 270, `the next waits for others: ${wait}`);
  assert.deepEqual([drew, timers.length], [3, 0], "with nothing that comes in, one draw is enough");
  // The timer can go with the page it was asked for, before the draw or right after it.
  for (const lost of [0, 1]) {
    docs.motion.comes("d");
    docs.pictureNews(cx);
    if (lost) runs();
    timers.length = 0;
    docs.loadAgain(cx);
    assert.equal(timers.length, 0, "not while it can still come");
    Object.assign(docs, { pictureDraw: Math.min(docs.pictureDraw, 1), picturesAt: 1 });
    docs.loadAgain(cx);
    runs();
    runs();
    assert.ok(docs.motion.arrived("d"), `lost at ${lost}`);
  }
});

test("a picture with a light copy follows the theme in the page and enlarged, and a comment's spot stays where it is", async () => {
  const { docs, draw, k, cx } = await gallery();
  const worn = (background, foreground) => {
    const was = theme();
    host.state.theme = new Proxy(was, { get: (_t, name) => ({ background, foreground })[name] ?? was[name] });
  };
  Object.assign(docs.images.get(`${k}|one.png`), { light: "docs-images/one-light.png" });
  const shown = () => {
    const tree = draw();
    return [docs.zoomed?.path, docs.zoomed && find(tree, "zoomed-picture").calls.filter(([name]) => name === "left")];
  };
  worn("#100f0f", "#e6e4d9");
  const [dark, place] = shown();
  worn("#faf9f7", "#100f0f");
  const [light, after] = shown();
  assert.deepEqual([dark, light], ["docs-images/one.png", "docs-images/one-light.png"]);
  assert.deepEqual(after, place);
  assert.equal(docs.seenOn(docs.zoomed, { doc: docs.doc(), index: docs.zoomed.set.index }).file, "one-light.png");
  docs.openImage({
    path: "docs-images/linked.png",
    light: "docs-images/linked-light.png",
    size: { width: 9, height: 9 },
  });
  assert.equal(shown()[0], "docs-images/linked-light.png", "one a link opened too");
  docs.closeImage(cx);
  worn("#100f0f", "#e6e4d9");
  docs.openImage({
    path: "docs-images/linked.png",
    light: "docs-images/linked-light.png",
    size: { width: 9, height: 9 },
  });
  assert.equal(shown()[0], "docs-images/linked.png");
});

test("the enlarged picture steps through the doc's pictures by button and by key, and stops at both ends", async () => {
  const { docs, draw, press, keys, says } = await gallery();
  assert.deepEqual(says(), ["1 of 4", "Caption 1"]);
  keys("left");
  assert.deepEqual(says(), ["1 of 4", "Caption 1"], "nothing before the first");
  press("zoomed-next");
  assert.deepEqual([says(), docs.zoomed.path], [["2 of 4", "Caption 2"], "docs-images/two.png"]);
  keys("right");
  assert.deepEqual(says(), ["3 of 4", null], "one that is gone says so in its place");
  assert.match(text(find(draw(), "zoomed")), /Couldn't show the image “Caption 3”\./);
  press("zoomed-in");
  keys("+");
  assert.deepEqual([says()[0], docs.zoomed.view], ["3 of 4", null], "with nothing to zoom");
  keys("right", "right");
  assert.deepEqual(says(), ["4 of 4", "Caption 4"], "the same file twice is two pictures");
  press("zoomed-prev");
  keys("left");
  assert.deepEqual(says(), ["2 of 4", "Caption 2"]);
});

test("a file that goes missing while it's zoomed in ends the zoom", async () => {
  const { docs, draw, keys, says, k } = await gallery();
  keys("+");
  docs.images.set(`${k}|one.png`, { hash: docs.doc().hash });
  draw();
  assert.deepEqual([docs.zoomed.goal, docs.zoomed.view, says()[0]], [null, null, "1 of 4"]);
});

test("a wheel zooms where the pointer is, in lines or in pixels, and a sideways one moves the image", async () => {
  const { docs, cx, send, at, percent } = await enlarged();
  const wheel = (delta, more = {}) =>
    send("on_scroll_wheel", { delta: { x: 0, y: 0, ...delta }, modifiers: {}, ...at(500, 400), ...more });
  wheel({ y: 60 }, { delta_lines: { x: 0, y: 30 } });
  for (let i = 0; i < 400; i++) await null;
  await settle();
  assert.equal(percent(), "389%");
  const { x } = docs.zoomed.view;
  wheel({ x: 25, y: 3 });
  assert.deepEqual([docs.zoomed.view.x, percent()], [x + 25, "389%"]);
  // Shift turns it sideways too, for a mouse whose turn still comes as up and down.
  wheel({ y: 40 }, { modifiers: { shift: true }, delta_lines: { x: 0, y: 2 } });
  assert.deepEqual([docs.zoomed.view.x, percent()], [x + 65, "389%"]);
  wheel({ x: 99999, y: -9999 }, { modifiers: { control: true } }); // Fingers drift as they pinch.
  assert.equal(percent(), "48%");
  // A smooth mouse and a trackpad say no lines.
  const under = () => (300 - docs.zoomed.shown().x) / docs.zoomed.shown().scale,
    was = under();
  wheel({ y: 300 }, at(300, 400));
  assert.notEqual(percent(), "48%");
  assert.ok(Math.abs(under() - was) < 1);

  docs.key({ key: "escape" }, cx);
  assert.equal(docs.zoomed, null);
});

const WORDY = {
  "long.md": `# Long one\n\nVerdict: good, a needle here\n\n## Needles\n\nOne needle and two **needle**s.\n\n${"filler line\n\n".repeat(40)}\nThe last needle.\n`,
  "other.md": "# Other\n\nNo match.\n",
};
// The doc open with the find bar up and `words` typed in it.
async function finding(words, files = WORDY) {
  const opened = await open(files),
    { docs, draw, cx } = opened;
  click(find(draw(), `doc-${key("long.md")}`), cx);
  click(find(inMenu(opened), "find-open"), cx);
  docs.search.input.set_value(words);
  docs.search.input.listeners.change({}, cx);
  return opened;
}
const counted = (draw) => text(find(draw(), "find-count"));
const press = (draw, keystroke, cx) =>
  find(draw(), "docs").handlers.on_key_down({ keystroke, key: keystroke.split("-").at(-1) }, cx);

test("Find in the menu keeps the words of a search that's already open", async () => {
  const opened = await finding("needle");
  click(find(inMenu(opened), "find-open"), opened.cx);
  assert.equal(opened.docs.search.open, true);
  assert.match(counted(opened.draw), /1 of/);
});

test("find counts the matches in the open doc and steps through them, around the ends", async () => {
  const { docs, draw, cx } = await finding("needle");

  assert.equal(counted(draw), "1 of 5");
  docs.search.input.listeners.submit({}, cx);
  assert.equal(counted(draw), "2 of 5");
  docs.search.input.listeners.submit({ shift: true }, cx);
  docs.search.input.listeners.submit({ shift: true }, cx);
  assert.equal(counted(draw), "5 of 5");
  click(find(draw(), "find-next"), cx);
  assert.equal(counted(draw), "1 of 5");
});

test("a match off screen is scrolled to, and one on screen stays put", async () => {
  const { docs, draw, cx } = await finding("needle");
  const doc = docs.doc(),
    scroll = docs.scrolls.get(doc.key);
  draw();
  doc.blocks.forEach((b, i) => docs.heights.set(`${doc.key}|${i + 1}`, b.kind === "h2" ? 60 : 2000));
  docs.heights.set(`${doc.key}|0`, 150);
  scroll.content = 2300;
  scroll.scrolledTo = [];

  docs.search.input.listeners.submit({}, cx);
  draw();
  assert.deepEqual(scroll.scrolledTo, []);

  docs.search.input.listeners.submit({ shift: true }, cx);
  docs.search.input.listeners.submit({ shift: true }, cx);
  const anchor = find(draw(), "scroll-anchor"),
    end = docs.tops(doc).at(-1) + docs.after(doc);
  assert.equal(scroll.scrolledTo.length, 1);
  const at = docs.place(doc, docs.hits(doc).at(-1)),
    top = style(anchor, "top");
  assert.ok(
    at > top && at < top + style(anchor, "h") && top + style(anchor, "h") <= end,
    "the last match's place, not past the end",
  );
});

async function findOverComment({ width, height, title, heading, late, from = 0, source }) {
  const { docs, draw, cx } = await open(
    { "a.md": source ?? `# Plan\n\nFirst.\n\n## ${title}\n\nLater.\n` },
    { ...here, width },
  );
  docs.show(key("a.md"), cx);
  docs.height = height;
  const doc = docs.doc(),
    scroll = docs.scrolls.get(doc.key),
    editor = 186;
  scroll.viewport = height;
  scroll.content = 1800;
  const page = draw(),
    piece = doc.blocks.findIndex((block) => block.text === title) + 1,
    headingBox = find(page, `piece-${doc.key}|${piece}`),
    inset = style(kids(headingBox)[0], "pt") ?? 0;
  for (let i = 0; i <= doc.blocks.length; i++) {
    const measured = i === 0 ? 240 : i === piece ? heading : i < piece ? 582 : 900;
    find(page, `piece-${doc.key}|${i}`).handlers.on_size_change({ width, height: measured }, cx);
  }
  click(find(draw(), "comment-whole"), cx);
  draw();
  typeIn(docs.comments.input, "1\n2\n3\n4\n5\n6\n7\n8", cx);
  const measure = () => find(draw(), `float-${doc.key}-in`).handlers.on_size_change({ width, height: editor }, cx);
  if (!late) measure();
  scroll.y = from;
  press(draw, "ctrl-f", cx);
  docs.comments.input.listeners.blur({}, cx);
  typeIn(docs.search.input, "Target middle", cx);
  if (late) {
    const anchor = find(draw(), "scroll-anchor");
    if (from) assert.equal(anchor, null, "the match starts clear");
    else scroll.y = style(anchor, "top");
    measure();
  }
  const tree = draw(),
    bar = find(tree, "find-bar"),
    above = style(bar, "top") + style(bar, "h"),
    below = height - style(find(tree, `float-${doc.key}`), "bottom") - editor,
    anchor = find(tree, "scroll-anchor"),
    y = anchor ? style(anchor, "top") : scroll.y,
    top = docs.tops(doc)[piece] - y,
    match = docs.place(doc, docs.hits(doc)[0]) - y;
  assert.ok(find(tree, "comment-box"));
  docs.search.input.listeners.blur({}, cx);
  return { above, below, top, match, y, inset };
}

test("Ctrl+F keeps the heading between Find and a whole-doc comment, or just the match if space is tight", async () => {
  const heading = 54;
  for (const [width, height, late, from = 0] of [
    [760, 330],
    [455, 270],
    [760, 300],
    [760, 480],
    [760, 330, true],
    [760, 330, true, 690],
    [760, 480, true, 680],
    [760, 240],
  ]) {
    const { above, below, top, match, y } = await findOverComment({
      width,
      height,
      title: "Target middle",
      heading,
      late,
      from,
    });
    if (below - above >= heading)
      assert.ok(top >= above && top + heading <= below, `heading ${top}–${top + heading} outside ${above}–${below}`);
    else if (below > above) assert.ok(match > above && match < below, `match ${match} outside ${above}–${below}`);
    else assert.ok(match > 0 && match < below, "even with the bars overlapping, the editor leaves the match exposed");
    if (height === 480 && from) assert.equal(y, from, "the editor still leaves the match clear");
    if (height === 480 && !from) assert.ok(Math.abs(match - height / 2) <= 0.5, "the usual jump already fits");
  }
});

test("Find makes room for the matched line of a wrapped heading when only one line fits", async () => {
  const line = 27.5,
    before = 36,
    heading = before + 3 * line + 5;
  const others = "A long section with more than a single line of text in the narrow reader";
  for (const [title, row] of [
    [`Target middle ${others}`, 0],
    [`${others} the Target middle`, 2],
  ]) {
    const { top, above, below } = await findOverComment({ width: 455, height: 270, title, heading });
    const middle = top + before + (row + 0.5) * line;
    assert.ok(middle > above && middle < below, `line ${row + 1} at ${middle} outside ${above}–${below}`);
  }
});

test("Find clears the editor below a wrapped question heading with extra space above it", async () => {
  const title = "2. Target middle A long section with more than a single line of text in the narrow reader",
    ordinary = `# Plan\n\nFirst.\n\n## ${title}\n\nLater.\n`,
    questions = `# Plan\n\nFirst.\n\n## 1. Which way?\n\n- **a. One.** Recommended: quicker.\n- **b. Two.** Nicest.\n\n## ${title}\n\n- **a. One.** Recommended: quicker.\n- **b. Two.** Nicest.\n\nLater.\n`,
    line = 27.5,
    before = 36;
  for (const [source, extra] of [
    [ordinary, 0],
    [questions, 12],
  ]) {
    const { above, below, top, inset } = await findOverComment({
      width: 455,
      height: 270,
      source,
      title,
      heading: before + extra + 3 * line + 5,
    });
    assert.equal(inset, extra, "the fake host draws the expected inset above the heading");
    const center = top + inset + before + line / 2;
    assert.ok(
      Math.abs(center - (above + below) / 2) <= 0.5,
      `line center at ${center} should be centered in ${above}–${below} (inset ${inset})`,
    );
  }
});

test("Ctrl+F opens find, Escape closes it and gives the page the keyboard back", async () => {
  const { draw, cx } = await open(WORDY);
  click(find(draw(), `doc-${key("long.md")}`), cx);

  press(draw, "ctrl-f", cx);
  const drawn = findAll(draw(), (n) => ["find-bar", "page-edge"].includes(n.elementId)).map((n) => n.elementId);
  assert.deepEqual(drawn, ["page-edge", "find-bar"], "over the page's faded edge");
  press(draw, "escape", cx);
  assert.equal(find(draw(), "find-bar"), null);
  assert.deepEqual(host.ran.at(-1), ["page.focus"]);
});

test("find keeps its words for the next doc, and isn't on the list", async () => {
  const { docs, draw, cx } = await finding("match");
  assert.equal(counted(draw), "No results");

  docs.show(key("other.md"), cx);
  assert.equal(counted(draw), "1 of 1");
  docs.show(null, cx);
  assert.equal(find(draw(), "find-bar"), null);
});

// A doc whose first text runs from 500 to 700, read from 450 in a view 300 tall, so a third of
// the way down is 550, a quarter into that text.
async function midway() {
  const files = { "a.md": "# A\n\n![](a.png)\n\nOne.\n\nTwo.\n", "b.md": "# B\n\nText.\n" };
  const { docs, draw, cx } = await open(files, here);
  docs.show(key("a.md"), cx);
  const doc = docs.doc(),
    scroll = docs.scrolls.get(doc.key);
  const measure = (i, height) =>
    find(draw(), `piece-${doc.key}|${i}`).handlers.on_size_change({ width: 900, height }, cx);
  const resize = (width) => find(draw(), "docs").handlers.on_size_change({ width, height: 900 }, cx);
  const anchor = () => {
    const el = find(draw(), "scroll-anchor");
    return el && [style(el, "top"), style(el, "h")];
  };
  [100, 400, 200, 1000].forEach((height, i) => measure(i, height));
  scroll.viewport = 300;
  scroll.y = 450;
  draw();
  docs.pieces.movedAt = 0; // It has held still for a while.
  return { files, docs, draw, cx, doc, scroll, measure, resize, anchor };
}

// The Docs part in the sidebar in a window whose tabs act as Herdr's do, hearing one command at a time.
async function row(files) {
  const opened = await open(files, {
    props: SIDEBAR,
    focused: SESSION.focused,
    panes: [...SESSION.panes],
    spaces: [{ id: "s1", active: true, tabs: [{ id: "tab1", name: "1" }] }],
  });
  const tabs = host.state.spaces[0].tabs;
  let n = 1;
  const settleTabs = async () => {
    await settle();
    await settle();
    for (const [command, args] of host.ran.splice(0)) {
      if (command === "tab.new") {
        tabs.push({ id: `tab${++n}`, name: args.name, args });
        host.state.panes.push({ pane: `p${n}`, mod: args.mod, tab: `tab${n}` });
      }
      if (command === "tab.close")
        tabs.splice(
          tabs.findIndex((tab) => tab.id === args.id),
          1,
        );
    }
  };
  return {
    ...opened,
    tabs,
    wait: async (name) => {
      host.command(`tc-docs.wait=${PLANS}/${name}`);
      await settleTabs();
    },
    tick: async () => {
      for (const tick of opened.cx.ticks) tick(opened.cx);
      await settleTabs();
    },
  };
}

test("one command Herdr refuses leaves the row hearing the ones after it", async () => {
  const w = await row(DOCS),
    { wait } = w;
  host.refuse = () => true;
  try {
    host.command(`tc-docs.read=${PLANS}/report.md`);
    await settle();
  } finally {
    host.refuse = null;
  }
  await wait("report.md");
  assert.equal(unreadIn(w), 1);
});

test("a link Claude Code passes on is followed with no page up, and one to a doc that's gone says so", async () => {
  await row(DOCS);
  const said = [];
  host.state.notify = ({ title }) => said.push(title);
  host.command("tc-docs.link=file:///C:/fake/gone/plan.md#two");
  await until(() => said.length); // It looks on the real disk.
  assert.deepEqual(said, ["Couldn't find gone/plan.md"]);
});

test("a session's finished pull request opens in Changes only while that session is in front, and stays open", async () => {
  await row(DOCS);
  const { tellKept } = await loadMod("../shared/tell.js"),
    pull = "https://github.com/ada/shop/pull/12",
    shown = () => host.state.shared["tc-changes.shown"]?.s1?.pull ?? null,
    say = async (command) => {
      host.command(`tc-docs.${command}`);
      await settle();
    };
  tellKept("tc.checkouts", { "github.com/ada/shop": { folder: "/code/shop", on: null } });
  Object.assign(host.state, {
    layout: { children: [{ id: "panel", hidden: false, children: [{ id: "panel-body", active: "changes" }] }] },
    spaces: [{ id: "s1", active: true, tabs: [] }],
    focused: { tab: "tb1", terminal: "t1" },
    panes: [{ pane: "p1", tab: "tb1", terminal: "t1" }],
  });
  await say(`pull=${pull} from t2`);
  assert.equal(shown(), null);
  // From a chat.
  await say(`link=${pull}`);
  assert.deepEqual(host.ran.at(-1), ["open_url", pull]);
  await say("link=https://github.com/ada/other/pull/3");
  assert.deepEqual(host.ran.at(-1), ["open_url", "https://github.com/ada/other/pull/3"]);
  await say(`pull=${pull}`); // What a doc's menu says.
  assert.equal(shown(), pull);
  await say(`pull=${pull}`);
  assert.equal(shown(), pull, "it stays open");
  await say(`link=${pull}#herdr=changes`);
  assert.equal(shown(), null);
  await say(`link=${pull}#herdr=changes`);
  assert.equal(shown(), pull);
  await say(`link=${pull}#herdr=changes`);
  assert.equal(shown(), null);
  // A box in Changes that has the keyboard gets no more letters once another change is up.
  for (const kept of Object.values(globalThis[Symbol.for("tc.typing")] ?? {})) kept.box = null; // An earlier test's.
  const { KeepTyping } = await loadMod("../shared/keep-typing.js"),
    keeps = new KeepTyping("tc-changes"),
    box = { value: () => "", selected_range: () => ({ start: 0, end: 0 }) };
  keeps.on(box, () => ({}));
  await say(`pull=${pull} from t1`);
  assert.equal(shown(), null, "not while a comment is being typed");
  keeps.off(box);
  await say(`pull=${pull} from t1`);
  assert.equal(shown(), pull);
  await say(`pull=${pull} from t1`);
  assert.equal(shown(), pull, "saying it twice doesn't close it");
});

test("a doc that asks opens no tab, and is one of those that need you", async () => {
  const w = await row({ "asks.md": DOCS["asks.md"] });
  await w.wait("asks.md");
  await w.wait("asks.md");
  await w.tick();
  assert.deepEqual([w.tabs.length, host.ran], [1, []]);
  assert.deepEqual(
    host.state.shared["tc.docs.needs"].map((doc) => doc.path),
    [`${PLANS}/asks.md`],
  );
  assert.equal(unreadIn(w), 0, "nor is it one to read");
});

test("a doc sent with nothing to answer opens no tab and is unread until it's read, whatever its verdict says", async () => {
  const files = {
    "done.md": "# All done\n\nVerdict: good, nothing for you\n\nText.\n",
    "report-nav.md": "# Report: nav\n\nThe menu works.\n",
  };
  const w = await row(files),
    count = () => unreadIn(w),
    status = (name) => statusOf(w, name);
  assert.equal(count(), 0, "saved and not sent, neither is news");
  await w.wait("done.md");
  await w.wait("done.md");
  await w.wait("report-nav.md");
  await w.tick();
  assert.deepEqual([w.tabs.length, host.ran, count()], [1, [], 2]);

  host.state.props = null;
  const main = await page();
  assert.match(text(find(main.draw(), "docs-list")), /Unread2.*All done/s);
  main.docs.show(key("report-nav.md"), main.cx);
  pass(1, main);
  main.docs.show(null, main.cx);
  assert.equal(count(), 2, "a glance at one isn't reading it");
  main.docs.show(key("done.md"), main.cx);
  pass(31, main);
  assert.deepEqual([status("done.md"), count()], ["read", 1]);

  const again = () => w.docs.hear(`wait=${PLANS}/done.md`, w.cx); // The fake gives a command to one listener, now the page.
  await again();
  assert.equal(count(), 1, "sent again as it was read, it's no news");
  files["done.md"] += "\nMore.\n";
  await w.docs.load(w.cx);
  assert.equal(count(), 1, "nor is a save nobody sent");
  await again();
  assert.equal(count(), 2);
});

// Three docs that ask, newest first, with the first one open.
const TRIO = {
  "one.md":
    "# One\n\nVerdict: needs you: pick one.\n\n## 1. Which?\n\n- **a. This.** Recommended: it fits.\n- **b. That.** It lasts.\n",
  "two.md": "# Two\n\nVerdict: needs you: pick two.\n",
  "three.md": "# Three\n\nVerdict: needs you: pick three.\n",
};
async function stepping(files = TRIO, more = {}) {
  const p = await open(files, { ...here, ...more });
  p.docs.show(key("one.md"), p.cx);
  const pile = () => {
    if (!p.row.pile.open) p.row.pile.setOpen(true, p.cx);
    return p.docs.bar().pile.rows.map((one) => find(p.draw(), `pile-${one.key}`));
  };
  return {
    ...p,
    // As far from the last press as one that's meant.
    next: () => {
      p.docs.answers.turnedAt = 0;
      return find(p.draw(), "next-ask");
    },
    count: () => {
      const el = find(p.draw(), "pile-button");
      return el && text(el);
    },
    pile,
    names: () => p.docs.open.map((one) => one.slice(one.lastIndexOf("/") + 1)),
    title: () => p.docs.doc().title,
  };
}
test("the page bar centers its dot and count with the same padding for one or two digits", async () => {
  const { row } = await stepping(),
    { figuresPx } = await loadMod("../shared/figures.js"),
    { TEXT } = await loadMod("../shared/look.js");
  const padding = [1, 3, 9, 10, 28].map((many) => {
    const rows = Array.from({ length: many }, (_, key) => ({ key, title: `Doc ${key}`, why: "Needs you" })),
      el = find(row.needing(dress(theme()), { rows, unread: 0 }, 800, false, false), "pile-button");
    assert.equal(text(el), String(many));
    assert.ok(style(el, "justify_center"));
    return style(el, "w") - figuresPx(many, TEXT);
  });
  assert.equal(new Set(padding).size, 1);
});

// The sessions that asked, as `askers` has them by doc: one that's `gone` has closed since.
async function asked(askers) {
  const agent = (name, status) => ({
    address: name,
    name,
    state: "live",
    report: { app: "claude-code" },
    cwd: "/w",
    status,
  });
  const p = await stepping(TRIO, {
    terminals: [...Object.entries(askers).map(([, [name, status]]) => agent(name, status)), agent("other", "idle")],
  });
  const answers = host.state.shared["tc.docs.answers"];
  for (const [file, [name]] of Object.entries(askers))
    answers[key(file)] = { ...answers[key(file)], from: { address: name, name } };
  host.state.terminals = host.state.terminals.filter((one) => one.status !== "gone");
  return p;
}

test("Next goes through the docs that need you from the oldest ask, each unanswered one in a tab of its own, and Back returns", async () => {
  const p = await stepping();
  assert.equal(p.count(), "3");
  assert.deepEqual(
    [text(p.next()), p.next().tip],
    ["Next", "Next doc that needs you\nThree"],
    "the one open is the last to ask, so it goes round",
  );
  const seen = [];
  for (let i = 0; i < 3; i++) {
    click(p.next(), p.cx);
    seen.push([p.title(), ...p.names()]);
  }
  assert.deepEqual(seen, [
    ["Three", "one.md", "three.md"],
    ["Two", "one.md", "three.md", "two.md"],
    ["One", "one.md", "three.md", "two.md"],
  ]);
  p.docs.go("back", p.cx);
  assert.equal(p.title(), "Two");
  click(p.next(), { ...p.cx, spawn() {} });
  assert.equal(p.docs.motion.box.way, 1, "it comes from the right, as a link's page does");
});

test("a press that goes nowhere leaves the page as it was", async () => {
  const { docs, cx } = await stepping();
  docs.arrivesUntil = 0;
  const { box } = docs.motion;
  docs.turn(1, docs.here(), cx);
  assert.deepEqual([docs.motion.box, docs.comingIn()], [box, false]);
});

test("a page measures what's out of sight once it's in, but at once where it has a place to get to", async () => {
  const { docs, cx } = await stepping(),
    measures = () => docs.pieces.rests();
  docs.held = null;
  docs.turn(1, key("two.md"), cx);
  docs.held = null;
  assert.equal(measures(), false);
  docs.held = { resuming: true };
  assert.equal(measures(), true, "where you left off");
  docs.held = null;
  docs.arriving = { section: "#one", until: Infinity };
  assert.equal(measures(), true, "the part a link asked for");
  docs.arriving = null;
  docs.arrivesUntil = 0;
  assert.equal(measures(), true);
});

test("a doc left with words in it that haven't gone keeps its tab", async () => {
  const p = await stepping();
  p.docs.runCommand("answer=1a", p.cx);
  click(p.next(), p.cx);
  assert.deepEqual([p.title(), p.names()], ["Three", ["one.md", "three.md"]]);
  p.docs.runCommand("comment=open 0", p.cx);
  p.docs.comments.input.set_value("Not this one");
  p.docs.comments.input.listeners.change?.({}, p.cx);
  click(p.next(), p.cx);
  assert.deepEqual(p.names(), ["one.md", "three.md", "two.md"]);
});

test("the switcher, Today and the doc strip keep their x positions as either dot comes and goes", async () => {
  const { PageBar } = await loadMod("../shared/page-bar.js");
  host.reset();
  const cx = context(),
    row = new PageBar(cx);
  // Compare the horizontal advances up to the strip. The fake host doesn't shape text;
  // each run of unchanged text contributes the same width on both draws.
  const flow = (el) => kids(el).filter((kid) => !style(kid, "absolute"));
  function advance(el) {
    if (typeof el === "string") return el.length;
    const children = flow(el);
    const inside =
      style(el, "w") ??
      style(el, "size") ??
      2 * (style(el, "px") ?? 0) +
        children.reduce((sum, kid) => sum + advance(kid), 0) +
        Math.max(0, children.length - 1) * (style(el, "gap") ?? 0);
    return inside + (style(el, "ml") ?? 0) + (style(el, "mr") ?? 0) + 2 * (style(el, "mx") ?? 0);
  }
  function positions(changed, news) {
    host.state.shared["tc.changed"] = changed ? { docs: [{ key: "d", title: "Remember the filter" }] } : {};
    const bar = row.draw(
      row.motion.on(theme(), cx),
      { pane: "p1", tab: "t1" },
      { page: "docs", today: { phase: "day", news }, docs: [{ key: "one", name: "Orders", on: true }] },
      cx,
    );
    assert.equal(Boolean(find(bar, "changed-docs")), changed);
    if (changed) {
      const trigger = find(bar, "changed-docs");
      const corner = findAll(bar, (el) => kids(el).some((kid) => kid?.elementId === "changed-docs-popover"))[0];
      const left = style(corner, "left");
      const wide = style(find(bar, "page-name"), "w");
      assert.ok(left > wide / 2, "most of the name still goes to the page's front");
      assert.ok(left + (style(trigger, "w") ?? style(trigger, "size")) <= wide, "the arrow still opens the menu");
    }
    assert.equal(Boolean(find(bar, "today-news")), news);
    const line = kids(find(bar, "page-bar"))[0],
      xs = [];
    let x = 0;
    for (const child of flow(line)) {
      if (find(child, "page-name") || find(child, "today-tab")) xs.push(x);
      x += advance(child) + style(line, "gap");
      if (find(child, "today-tab")) return [...xs, x];
    }
    assert.fail("Today is missing");
  }
  for (row.width of [460, 1200]) {
    const plain = positions(false, false);
    for (const news of [false, true]) {
      assert.deepEqual(positions(true, news), plain);
      assert.deepEqual(positions(false, news), plain);
    }
  }
});

test("the row over a page draws while the docs it closed together aren't read yet, and brings them back once they are", async () => {
  const { PageBar } = await loadMod("../shared/page-bar.js");
  host.reset({});
  const cx = context(),
    row = new PageBar(cx),
    draw = (closed) =>
      row.draw(
        row.motion.on(theme(), cx),
        { pane: "p2", tab: "t1" },
        { page: "docs", tools: null, closed, together: 3 },
        cx,
      );
  row.width = 1200;
  assert.ok(find(draw([]), "page-name"));
  row.pages.open = true;
  assert.ok(!find(draw([]), "bring-back"));
  assert.ok(find(draw([{ key: "a", title: "Nav", left: null }]), "bring-back"));
});

test("Home's row has the search in its middle, a door to the one over the window, and in a narrow pane its icon", async () => {
  const { PageBar } = await loadMod("../shared/page-bar.js"),
    { SEARCH } = await loadMod("../shared/search.js");
  host.reset({ keys: [{ section: "global", keys: "ctrl-shift-p", action: "mod.open:tc-search" }] });
  const cx = context(),
    row = new PageBar(cx),
    at = (width, page = "home") => {
      row.width = width;
      return find(row.draw(row.motion.on(theme(), cx), { pane: "p1", tab: "t1" }, { page }, cx), "home-search");
    };
  assert.match(text(at(1200)), /^Search requests, docs and agents/);
  assert.equal(text(at(700)), "Search requests, docs and agents", "without its keys");
  assert.equal(text(at(570)), "Search requests, docs and agents");
  assert.match(at(570).tip, /^Search or run/);
  assert.equal(text(at(500)), "");
  for (const width of [1200, 500]) {
    host.ran = [];
    at(width).handlers.on_click({}, cx);
    assert.deepEqual(host.ran, [[SEARCH.name, SEARCH.args]]);
  }
  // Search opens over the box you pressed, and from the keyboard it has no box to stand over.
  const { told } = await loadMod("../shared/tell.js"),
    { PRESSED_AT } = await loadMod("../shared/search.js"),
    bounds = { x: 900, y: 60, width: 356, height: 28 };
  assert.equal(told(PRESSED_AT), undefined);
  at(1200).handlers["on_mouse_down left"]({ bounds }, cx);
  at(1200).handlers.on_click({}, cx);
  assert.deepEqual(told(PRESSED_AT).box, bounds);
  for (const page of ["agents", "docs", "activity"]) assert.equal(at(1200, page), null, page);
});

// What a doc's tab has to press at its end, from the left.
const tabEnds = (el, key) =>
  [
    [`pintab-${key}`, "pin"],
    [`close-${key}`, "×"],
  ]
    .filter(([id]) => find(el, id))
    .map(([, name]) => name);

test("a pin lets go of its tab where it was pressed, on whichever doc is open, and never turns into a ×", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const { PageBar } = await loadMod("../shared/page-bar.js");
  host.reset({});
  const cx = context(),
    row = new PageBar(cx),
    open = ["one", "two", "three", "four"].map((key, i) => ({ key, name: key, path: key, title: key, on: i === 0 })),
    draw = () => row.docs(row.motion.on(theme(), cx), open, cx),
    pressed = [];
  Object.assign(row, { width: 1200, room: 1000 });
  row.press = (does) => {
    pressed.push(does);
    const [, how, key] = /^(\w+)=(.+)$/.exec(does),
      doc = open.find((one) => one.key === key);
    if (how === "pin") doc.kept = !doc.kept;
  };
  // A press as Herdr hands it out: to what's in the tab first, and then to the tab.
  const press = (id, key, click_count = 1) => {
      const el = draw(),
        on = find(el, id);
      row.motion.hovering(id)(true, cx);
      on.handlers["on_mouse_down left"]?.({ click_count }, cx);
      find(el, `tab-${key}`).handlers["on_mouse_down left"]({ click_count }, cx);
      click(on, cx);
    },
    leaves = (id) => {
      row.motion.hovering(id)(false, cx);
      row.strip.movedAt++;
      for (let look = 0; look < 2; look++) row.settlePin(cx);
    };

  open[0].kept = true;
  assert.equal(style(find(draw(), "pintab-one"), "accessibility_label"), "Unpin");
  for (const over of ["tab-one", "tab-two"]) row.motion.hovering(over)(true, cx);
  assert.deepEqual(tabEnds(draw(), "one"), ["pin"], "pinned, with nothing beside it to close it by");
  press("pintab-one", "one");
  assert.deepEqual(
    [tabEnds(draw(), "one"), open[0].kept],
    [["pin"], false],
    "it lets go there, with no × under the pointer",
  );
  assert.equal(style(find(draw(), "pintab-one"), "accessibility_label"), "Pin");
  press("pintab-one", "one", 2);
  assert.deepEqual([tabEnds(draw(), "one"), open[0].kept], [["pin"], true], "a second quick press pins it again");
  press("pintab-one", "one");
  row.motion.hovering("pintab-one")(false, cx);
  row.strip.movedAt++;
  row.settlePin(cx);
  row.motion.hovering("pintab-one")(true, cx);
  row.settlePin(cx);
  row.settlePin(cx);
  assert.deepEqual(tabEnds(draw(), "one"), ["pin"], "a slip off it changes nothing");
  leaves("pintab-one");
  assert.deepEqual(tabEnds(draw(), "one"), ["×"], "then the × is back, and no pin");

  // Only the open one has its name and pin. One that was pinned already gets them a moment after it's opened.
  const opens = (key) => {
    for (const doc of open) doc.on = doc.key === key;
    draw();
    t.mock.timers.tick(40);
    draw();
  };
  open[1].kept = true;
  opens("two");
  press("pintab-two", "two");
  assert.deepEqual(
    [tabEnds(draw(), "two"), open[1].kept],
    [["pin"], false],
    "the next one's lets go too, and is still there",
  );
  press("pintab-two", "two", 2);
  assert.equal(open[1].kept, true, "to be pinned again");
  press("pintab-two", "two");
  leaves("pintab-two");
  assert.deepEqual(tabEnds(draw(), "two"), ["×"]);

  // What's pinned keeps its pin beside the mark of what waits in it.
  Object.assign(open[0], { kept: true });
  Object.assign(open[1], { kept: true, asks: true, unsent: 2 });
  Object.assign(open[2], { kept: true, unsent: 2 });
  row.motion.over.clear();
  assert.deepEqual([tabEnds(draw(), "two"), tabEnds(draw(), "three")], [["pin"], []]);
  assert.ok(find(draw(), "unsent-three"), "a small one still says what you haven't sent");
  opens("three");
  row.motion.over.clear();
  assert.equal(style(find(draw(), "pintab-three"), "text_color"), theme().foreground);
  assert.ok(!pressed.some((does) => !does.startsWith("pin=")), pressed.join());

  // The second press of two on the × of a tab that went lands on the next one, and does nothing there if that's pinned.
  pressed.length = 0;
  row.motion.hovering("tab-four")(true, cx);
  draw();
  t.mock.timers.tick(200);
  press("close-four", "four");
  press("pintab-three", "three", 2);
  press("pintab-three", "three", 3);
  assert.deepEqual(pressed, ["close=four"], "nor does the third");

  // Herdr doesn't say the pointer is on what came under it as it held still, so only one that moved has left.
  open[2].unsent = 0;
  press("pintab-three", "three");
  row.motion.over.clear();
  for (let look = 0; look < 5; look++) row.settlePin(cx);
  assert.deepEqual([tabEnds(draw(), "three"), open[2].kept], [["pin"], false]);
  row.strip.inside = true;
  press("pintab-three", "three");
  row.motion.over.clear();
  row.strip.hover(false, cx);
  for (let look = 0; look < 2; look++) row.settlePin(cx);
  assert.equal(row.pressedPin, null, "and one that left the row has");
});

// The row with these docs, a pointer to press and drag with, and a page that does what it's told.
async function dragged(docs) {
  const { PageBar } = await loadMod("../shared/page-bar.js");
  host.reset({});
  const cx = context(),
    waits = [],
    row = new PageBar(cx),
    pressed = [];
  cx.timer.after = (ms, fn) => {
    const wait = { ms, fn, cancel() {} };
    waits.push(wait);
    return wait;
  };
  let open = docs.map(({ key, ...more }) => ({ key, name: key, path: key, title: key, on: false, ...more }));
  Object.assign(row, { width: 1600, room: 1500, pane: "p" });
  const first = (all) => [...all.filter((doc) => doc.kept), ...all.filter((doc) => !doc.kept)];
  row.press = (does) => {
    pressed.push(does);
    const [, how, rest] = /^(\w+)=(.+)$/.exec(does),
      [key, next] = rest.split("//"),
      doc = open.find((one) => one.key === key);
    if (how === "pin") open = open.map((one) => (one === doc ? { ...one, kept: !one.kept } : one));
    if (how === "place") {
      const others = open.filter((one) => one !== doc),
        at = others.findIndex((one) => one.key === next);
      others.splice(at < 0 ? others.length : at, 0, doc);
      open = others;
    }
    open = first(open);
  };
  const draw = () => row.docs(row.motion.on(theme(), cx), open, cx),
    at = (x, y = 14) => ({ position: { x, y }, local_position: { x, y }, pressed_button: "left", click_count: 1 }),
    room = () => draw().handlers;
  const r = {
    row,
    cx,
    waits,
    pressed,
    draw,
    // How far the tab `key` starts from the first, and how far the one after it is from it.
    from: (key) => (draw(), row.stood.slice(0, row.stood.indexOf(key)).reduce((sum, one) => sum + r.takes(one), 0)),
    takes: (key) => style(find(draw(), `tab-${key}`), "w") + 4,
    page: () => open.map(({ key }) => key),
    names: () => (draw(), row.stood),
    down: (key, x) => find(draw(), `tab-${key}`).handlers["on_mouse_down left"](at(x), cx),
    move: (x, y) => room().on_window_mouse_move(at(x, y), cx),
    drop: () => {
      room()["on_window_mouse_up left"](at(0), cx);
      draw(); // As it asks for.
    },
    open: (key) => {
      open = open.map((doc) => ({ ...doc, on: doc.key === key }));
    },
    close: (key) => {
      open = open.filter((doc) => doc.key !== key);
    },
    lifted: () => find(draw(), "tab-lifted"),
    settle: () => {
      for (const { fn } of waits.splice(0)) fn(cx);
    },
  };
  return r;
}

// The row in `room`, with how wide each of its tabs is.
const bar = async (docs, room = 1500) => {
  const r = await dragged(docs);
  r.row.room = room;
  r.tab = (key) => find(r.draw(), `tab-${key}`);
  r.wide = () => r.row.stood.map((key) => style(r.tab(key), "w"));
  return r;
};

test("Forward never moves anything under the pointer: it opens at once under Back, and else once the pointer is off the row", async () => {
  const r = await bar([{ key: "a", on: true }, { key: "b" }]),
    draw = (forward) =>
      r.row.draw(
        r.row.motion.on(theme(), r.cx),
        { pane: "p", tab: "t" },
        { page: "docs", back: true, forward, docs: [{ key: "a", name: "a", on: true }], tools: null },
        r.cx,
      ),
    wide = (forward) => {
      const el = draw(forward),
        [place, rest] = ["forward-place", "forward-rest"].map((id) => style(find(el, id), "w"));
      assert.equal(place + rest, 30, "the tabs have the same room either way");
      return place;
    },
    over = (inside, forward) => find(draw(forward), "page-bar").handlers.on_hover(inside, r.cx);
  assert.equal(wide(false), 0);
  assert.equal(wide(true), 30);
  over(true, true);
  assert.equal(wide(false), 30, "what was pressed stays under the pointer");
  over(false, false);
  assert.equal(wide(false), 0);
  over(true, false);
  assert.equal(wide(true), 0);
  assert.equal(find(draw(true), "forward"), null, "no button where nothing shows");
  r.row.motion.hovering("back")(true, r.cx);
  assert.equal(wide(true), 30);
  assert.ok(find(draw(true), "forward"));
});

test("a doc's tab is as wide as its name and what's at its end, so a short one's pin is right after its word", async () => {
  const long = "Verify customer emails before the first checkout of the day and after returns",
    r = await bar([{ key: "Today", kept: true, on: true }, { key: "FAQ" }, { key: "Checkout totals" }, { key: long }]),
    [today, faq, totals, most] = (r.draw(), r.wide());
  assert.ok(today < 120, `${today}`);
  assert.ok(faq < totals && totals < most, `${faq}, ${totals}`);
  assert.equal(most, 400);
  assert.equal(style(r.tab("Today"), "justify_between"), undefined, "its pin isn't pushed to the far end");
  assert.equal(nameSeen(find(r.draw(), "tab-name-Today")), "Today");
});

test("one doc has the whole row for its title, even past the limit for tabs", async () => {
  const title = "How the refund flow should treat orders that ship in two boxes and come back in one",
    single = await bar([{ key: title, on: true }], 1500);
  assert.equal(nameSeen(find(single.tab(title), `tab-name-${title}`)), title);
  assert.ok(style(single.tab(title), "w") > 400);
  single.row.room = 320;
  assert.match(nameSeen(find(single.tab(title), `tab-name-${title}`)), /…$/);
});

test("unsent comments stay beside the × and keep their tooltip while pointing at the tab", async () => {
  for (const asks of [false, true]) {
    const r = await bar([{ key: "Today", unsent: 2, on: true, asks }, { key: "FAQ" }]);
    assert.ok(find(r.tab("Today"), "unsent-Today"));
    const before = r.wide();
    r.row.motion.hovering("tab-Today")(true, r.cx);
    const tab = r.tab("Today");
    assert.ok(find(tab, "close-Today"));
    const mark = find(tab, "unsent-Today");
    assert.ok(mark);
    mark.tipLayer.handlers.on_mouse_move(
      { position: { x: 66, y: 15 }, bounds: { x: 60, y: 7, width: 16, height: 16 } },
      r.cx,
    );
    r.settle();
    assert.match(text(find(r.tab("Today"), "unsent-Today").tipLayer), /2 comments not sent/);
    assert.deepEqual(r.wide(), before);
    assert.match(nameSeen(find(tab, "tab-name-Today")), /^To/, "the name gives up its end, not the mark");
  }
});

test("moving on a doc after its menu closes brings back the × without a new enter", async () => {
  const r = await bar([{ key: "Today", on: true }, { key: "FAQ" }]);
  const move = { position: { x: 45, y: 14 } };
  r.row.motion.hovering("tab-Today")(true, r.cx);
  r.tab("Today").handlers["on_mouse_down right"](move, r.cx);
  assert.equal(style(find(r.tab("Today"), "close-Today"), "opacity"), 0);
  r.tab("Today").handlers.on_mouse_move(move, r.cx);
  assert.equal(r.row.strip.over, true);
  assert.notEqual(style(find(r.tab("Today"), "close-Today"), "opacity"), 0);
});

test("only a pinned tab has a pin, or any room for one, and only a short name has a little for its ×", async () => {
  const names = ["Today", "FAQ", "Delivery dates"],
    ends = async (kept) => {
      const r = await bar(names.map((key) => ({ key, kept: key === kept, on: key === "FAQ" })));
      for (const key of names) r.row.motion.hovering(`tab-${key}`)(true, r.cx);
      return names.map((key) => tabEnds(r.draw(), key).join());
    };
  assert.deepEqual(await ends(), ["×", "×", "×"]);
  assert.deepEqual(await ends("Today"), ["", "×", "×"], "a small one has room for neither");
  assert.deepEqual(await ends("FAQ"), ["×", "pin", "×"], "the open one has its own");
  const { namePx } = await loadMod("../shared/tab-name.js"),
    r = await bar(names.map((key) => ({ key, on: key === "FAQ" })));
  r.draw();
  assert.equal(r.wide().length, names.length);
  r.wide().forEach((wide, i) => {
    const spare = wide - namePx(names[i], 13),
      most = names[i] === "FAQ" ? 8 : 0; // Past its two ends. Tabs come in steps of 4px.
    assert.ok(
      spare >= 40 + most && spare < 44 + most + 1,
      `${names[i]} has ${spare}px beside it, its picture's 30 included`,
    );
  });
});

test("letting go of the pin of a doc that asks moves neither the pin nor its name until the pointer has left", async () => {
  for (const docs of [[{ key: "Hours", on: true }], [{ key: "Hours", on: true }, { key: "FAQ" }]]) {
    const r = await bar(docs.map((doc) => ({ ...doc, kept: true, asks: true }))),
      tab = () => {
        const el = find(r.draw(), "tab-Hours");
        return [style(el, "w") ?? style(el, "max_w"), nameSeen(find(el, "tab-name-Hours"))];
      },
      was = tab();
    assert.equal(was[1], "Hours");
    click(find(r.draw(), "pintab-Hours"), r.cx);
    assert.deepEqual(tab(), was, `${docs.length} open`);
    r.row.pressedPin = null;
    assert.ok(tab()[0] < was[0], "then only its dot is left");
  }
});

test("a doc's tab holds its width as you open another, point at one, or pin it under the pointer", async () => {
  const docs = [{ key: "Today" }, { key: "Late orders", on: true }, { key: "Delivery dates" }],
    r = await bar(docs),
    was = (r.draw(), r.wide());
  r.row.motion.hovering("tab-Delivery dates")(true, r.cx);
  assert.deepEqual(r.wide(), was, "its × came");
  assert.deepEqual(tabEnds(r.draw(), "Delivery dates"), ["×"]);
  r.row.motion.over.clear();
  for (const on of docs.map(({ key }) => key)) {
    const other = await bar(docs.map((doc) => ({ ...doc, on: doc.key === on })));
    other.draw();
    assert.deepEqual(other.wide(), was, `${on} open`);
  }
  r.row.strip.hover(true, r.cx);
  r.row.press("pin=Late orders");
  r.draw();
  const [pinned, ...others] = r.wide();
  assert.ok(pinned > was[1], "the open one keeps its name as it's pinned, beside its tile and its pin");
  assert.deepEqual(others, [was[0], was[2]], "under the pointer");
});

test("a doc that asks has the same × as any, and a quick press still opens the doc", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await bar([
    { key: "Today", on: true },
    { key: "Notes", asks: true },
  ]);
  r.draw();
  r.row.motion.hovering("tab-Notes")(true, r.cx);
  const tab = r.tab("Notes"),
    cross = find(tab, "close-Notes");
  assert.ok(cross);
  assert.match(nameSeen(find(tab, "tab-name-Notes")), /^No/);
  t.mock.timers.tick(199);
  cross.handlers["on_mouse_down left"]({ click_count: 1 }, r.cx);
  t.mock.timers.tick(1);
  let stopped = false;
  cross.handlers.on_click({}, { ...r.cx, stop_propagation: () => (stopped = true) });
  if (!stopped) click(tab, r.cx);
  assert.deepEqual(r.pressed, ["open=Notes"]);
  cross.handlers["on_mouse_down left"]({ click_count: 1 }, r.cx);
  click(cross, r.cx);
  assert.deepEqual(r.pressed, ["open=Notes", "close=Notes"]);
});

test("a doc's menu takes the pointer away from the ×", async () => {
  const r = await bar([{ key: "Today", on: true }]);
  r.draw();
  r.row.strip.hover(true, r.cx);
  r.row.motion.hovering("tab-Today")(true, r.cx);
  const tab = r.tab("Today");
  tab.handlers["on_mouse_down right"]({ position: { x: 8, y: 8 } }, r.cx);
  assert.equal(style(find(r.tab("Today"), "close-Today"), "opacity"), 0);
  assert.equal(r.row.strip.over, false);
});

test("a doc's tooltip and the fade of its name go by how wide its own tab is", async () => {
  const long = "Verify customer emails before the first checkout of the day and after returns",
    r = await bar([{ key: "Today", on: true }, { key: "Checkout totals" }, { key: long }]),
    seen = (key) => [
      nameSeen(find(r.draw(), `tab-name-${key}`)) === key,
      Boolean(find(r.draw(), `tab-name-${key}`).tipLayer),
    ];
  assert.deepEqual([seen("Today"), seen("Checkout totals")[0], seen(long)[0]], [[true, false], true, false]);
  r.row.room = 330;
  r.draw();
  assert.deepEqual([seen("Today")[0], seen("Checkout totals")[0]], [true, true], "the longest gives way first");
});

test("a doc's tab dragged along the row lands there and stays, and a press that hardly moves still opens it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await dragged([{ key: "one", on: true }, { key: "two" }, { key: "three" }]),
    tab = (key) => find(r.draw(), `tab-${key}`);
  assert.equal(r.draw().handlers.on_window_mouse_move, undefined, "at rest nothing hears the window's moves");
  r.down("two", 300);
  r.move(302);
  assert.equal(r.lifted(), null);
  click(tab("two"), r.cx);
  r.drop();
  r.settle();
  assert.deepEqual(r.pressed, ["open=two"]);

  r.down("one", 50);
  r.move(50 + r.takes("two"));
  assert.equal(style(r.lifted(), "left"), r.takes("two"), "it follows the pointer");
  assert.equal(style(r.lifted(), "bg"), theme().background, "and no name it passes shows through it");
  assert.deepEqual(r.pressed, ["open=two"], "and nothing's kept before the drop");
  r.drop();
  click(tab("one"), r.cx);
  assert.deepEqual(r.pressed, ["open=two", "place=one//three"], "whose release opens nothing");
  assert.deepEqual(
    [r.page(), r.names()],
    [
      ["two", "one", "three"],
      ["two", "one", "three"],
    ],
  );
  r.settle();
  r.settle();
  r.down("two", 50);
  r.move(900);
  r.drop();
  assert.deepEqual([r.pressed.at(-1), r.names()], ["place=two//", ["one", "three", "two"]], "last has none after it");

  // Far over or under the row is a change of mind.
  for (const y of [-80, 120]) {
    r.settle();
    r.settle();
    const many = r.pressed.length;
    r.down("one", 50);
    r.move(400);
    r.move(400, y);
    r.drop();
    assert.equal(r.pressed.length, many);
  }
  // Its pin and its × don't pick it up.
  r.settle();
  r.settle();
  r.row.motion.hovering("tab-one")(true, r.cx);
  const cross = find(r.draw(), "close-one");
  t.mock.timers.tick(200);
  cross.handlers["on_mouse_down left"]({ click_count: 1 }, r.cx);
  r.down("one", 50);
  assert.equal(r.row.drag.press, null);
});

test("pinned tabs stay together at the start, and none goes there while the pointer is on the row", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await dragged([{ key: "Late orders", kept: true }, { key: "b", on: true }, { key: "c" }, { key: "d" }]);
  // The only pinned one has nowhere to go, so it isn't picked up, and another goes no further than after it.
  r.down("Late orders", 50);
  r.move(300);
  assert.equal(r.lifted(), null);
  r.drop();
  r.down("c", 300);
  r.move(10);
  assert.equal(style(r.lifted(), "left"), 0, "the first of its own");
  r.drop();
  assert.deepEqual([r.pressed, r.page()], [["place=c//b"], ["Late orders", "c", "b", "d"]]);
  r.settle();
  r.settle();

  // From its menu, or by Next, the pointer isn't on its pin.
  r.row.strip.hover(true, r.cx);
  r.row.press("pin=d");
  assert.deepEqual(r.names(), ["Late orders", "d", "c", "b"], "at once");
  r.row.press("pin=d");
  r.row.press("place=d//");
  r.row.strip.hover(false, r.cx);
  assert.deepEqual(r.names(), ["Late orders", "c", "b", "d"]);
  r.settle();
  r.settle();

  r.row.press("pin=b");
  assert.deepEqual(r.names(), ["Late orders", "b", "c", "d"]);
  r.settle();
  r.settle();
  r.open("Late orders");
  r.draw();
  t.mock.timers.tick(40);
  r.row.strip.hover(true, r.cx);
  click(find(r.draw(), "pintab-Late orders"), r.cx);
  assert.deepEqual(
    [r.page(), r.names()],
    [
      ["b", "Late orders", "c", "d"],
      ["Late orders", "b", "c", "d"],
    ],
    "not under the pointer",
  );
  r.row.pressedPin = null;
  assert.deepEqual(pinsOf(r).shows, ["Late orders", "b"], "nor beside its pin, on the row");
  const before = r.takes("Late orders");
  r.row.strip.hover(false, r.cx);
  assert.deepEqual(r.names(), ["b", "Late orders", "c", "d"]);
  const freed = before - r.takes("Late orders");
  assert.deepEqual(
    [...r.row.drag.slides.by].filter(([key]) => r.names().includes(key)),
    [
      ["b", before],
      ["Late orders", -r.takes("b") - 4], // And past what's between the pinned ones and the rest.
      ["c", freed],
      ["d", freed],
    ],
    "it slides there",
  );
});

// The pinned docs of the row as they stand in it: a small one by its letter, the open one by its name, and what's behind the count.
const pinsOf = (r) => {
  const el = find(r.draw(), "pinned-docs");
  return {
    shows: r.row.stood.filter((key) => el && find(el, `tab-${key}`)),
    named: r.row.stood.filter((key) => el && find(el, `tab-name-${key}`)),
    more: el && find(el, "pin-list-button") ? text(find(el, "pin-list-button")) : null,
  };
};
const pinnedDocs = (many, more = {}) =>
  Array.from({ length: many }, (_, i) => ({ key: `p${i + 1}`, kept: true, ...more[`p${i + 1}`] }));

test("only the open pinned doc has its name, and past a few the rest are behind their count, but for the open one", async () => {
  const on = { on: true },
    seen = async (many, more, others = [{ key: "a", on: !more }, { key: "b" }]) =>
      pinsOf(await bar([...pinnedDocs(many, more), ...others]));
  assert.deepEqual(await seen(1), { shows: ["p1"], named: [], more: null });
  assert.deepEqual(await seen(3, { p2: on }), { shows: ["p1", "p2", "p3"], named: ["p2"], more: null });
  // A fourth takes the room its count would.
  assert.deepEqual((await seen(4)).shows, ["p1", "p2", "p3", "p4"]);
  assert.deepEqual(await seen(5), { shows: ["p1", "p2", "p3"], named: [], more: "+2" });
  assert.deepEqual(await seen(8, { p6: on }), { shows: ["p1", "p2", "p3", "p6"], named: ["p6"], more: "+4" });
  assert.deepEqual(await seen(2, { p1: on }, []), { shows: ["p1", "p2"], named: ["p1"], more: null });
});

test("a pinned doc you leave keeps its name until the pointer is off the row, so what you pressed stays under it", async () => {
  const r = await bar([...pinnedDocs(2, { p1: { on: true } }), { key: "a" }]),
    wide = (key) => style(r.tab(key), "w");
  assert.ok(wide("p1") > 28);
  r.row.strip.hover(true, r.cx);
  r.open("a");
  const held = wide("p1");
  assert.ok(held > 28, `${held}`);
  r.row.strip.hover(false, r.cx);
  assert.equal(wide("p1"), 28);
});

test("a pinned doc's name comes a moment after it's opened, once the doc is drawn, and at once with less motion", async (t) => {
  const { setStill } = await import("../../shared/motion.js");
  t.after(() => setStill(false));
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  for (const still of [false, true]) {
    setStill(still);
    const r = await bar([...pinnedDocs(2), { key: "a", on: true }]);
    r.draw();
    r.open("p1");
    assert.deepEqual(pinsOf(r).named, still ? ["p1"] : []);
    t.mock.timers.tick(40);
    assert.deepEqual(pinsOf(r).named, ["p1"]);
  }
});

test("pinned docs keep their place as the other tabs go sideways, and are tabs like the rest where there's no room for both", async () => {
  const others = Array.from({ length: 12 }, (_, i) => ({ key: `t${i}`, on: i === 11 })),
    r = await bar([...pinnedDocs(2), ...others], 600);
  assert.deepEqual(pinsOf(r).shows, ["p1", "p2"]);
  assert.ok(r.row.strip.at > 0);
  r.row.room = 260;
  assert.equal(find(r.draw(), "pinned-docs"), null);
  r.row.room = 600;
  assert.deepEqual(pinsOf(r).shows, ["p1", "p2"]);
});

test("small pinned docs are dragged among themselves, and the ones behind the count stay behind it", async () => {
  const r = await dragged([...pinnedDocs(6), { key: "a", on: true }, { key: "b" }]);
  r.down("p1", 14);
  r.move(14 + 64);
  r.drop();
  assert.deepEqual([r.pressed, r.names().slice(0, 6)], [["place=p1//p4"], ["p2", "p3", "p1", "p4", "p5", "p6"]]);
  r.settle();
  r.settle();
  r.down("p2", 14);
  r.move(900);
  r.drop();
  assert.deepEqual([r.pressed.at(-1), pinsOf(r).shows], ["place=p2//p4", ["p3", "p1", "p2"]]);
});

test("a dropped tab stays where it was dropped, also when the page has kept it before the next draw", async () => {
  const r = await dragged([{ key: "a", on: true }, { key: "b" }, { key: "c" }]);
  r.row.strip.hover(true, r.cx);
  r.down("a", 14);
  r.move(900);
  r.drop();
  assert.deepEqual(
    [r.page(), r.names()],
    [
      ["b", "c", "a"],
      ["b", "c", "a"],
    ],
  );
  assert.deepEqual(r.names(), ["b", "c", "a"], "and in the draw after");
});

test("a dropped tab beside pinned docs is where it was dropped before the page has kept it", async () => {
  const r = await dragged([{ key: "p", kept: true }, { key: "a", on: true }, { key: "b" }]);
  r.row.press = (does) => r.pressed.push(does); // The page takes a moment.
  r.down("a", 14);
  r.move(900);
  r.drop();
  assert.deepEqual([r.pressed, r.page(), r.names()], [["place=a//"], ["p", "a", "b"], ["p", "b", "a"]]);
});

test("a small pinned doc can't be dropped where it would go behind the count, and the open one can go anywhere", async () => {
  const r = await dragged(pinnedDocs(6, { p6: { on: true } }));
  assert.deepEqual(pinsOf(r).shows, ["p1", "p2", "p3", "p6"]);
  r.down("p1", 14);
  r.move(14 + 90);
  r.drop();
  assert.deepEqual([r.pressed, pinsOf(r).shows], [["place=p1//p4"], ["p2", "p3", "p1", "p6"]]);
  r.settle();
  r.settle();
  r.down("p6", 14);
  r.move(-900);
  r.drop();
  assert.equal(r.pressed.at(-1), "place=p6//p2");
});

test("closing the last tab beside pinned docs under the pointer leaves no button for what doesn't fit", async () => {
  const r = await bar([...pinnedDocs(1, { p1: { on: true } }), { key: "a" }]);
  r.draw();
  r.row.strip.hover(true, r.cx);
  r.close("a");
  r.draw();
  assert.ok(r.row.strip.fits);
  assert.equal(r.row.strip.stays, 0);
});

test("a pinned doc dropped in a row with room for only the open doc stays there before the page has kept it", async () => {
  const [a, b] = ["Which date goes on an invoice", "What an order says as its parcel leaves"],
    r = await dragged([...pinnedDocs(2), { key: a, on: true }, { key: b }, { key: "c" }]);
  r.row.room = 366;
  r.draw();
  assert.deepEqual(r.row.drag.ids.includes(b), false, "only the open one is there");
  r.row.press = (does) => r.pressed.push(does); // The page takes a moment.
  r.down("p1", 14);
  r.move(900);
  r.drop();
  assert.deepEqual([r.pressed, r.names()], [["place=p1//"], ["p2", "p1", a, b, "c"]]);
});

test("a name that waits for its doc is forgotten once the row has no tabs", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await bar([...pinnedDocs(2), { key: "a", on: true }]),
    draw = (page, docs) =>
      r.row.draw(
        r.row.motion.on(theme(), r.cx),
        { pane: "p", tab: "t" },
        { page, docs, tools: null, back: false },
        r.cx,
      );
  const docs = (on) =>
    ["p1", "p2", "a"].map((key) => ({ key, name: key, path: key, title: key, on: key === on, kept: key !== "a" }));
  draw("docs", docs("a"));
  draw("docs", docs("p1"));
  assert.ok(r.row.pins.lateAt);
  draw("home", []);
  assert.equal(r.row.pins.lateAt, null);
});

test("a doc's picture and the dot on it stay as they are as it's opened, pinned or named like another", async () => {
  const { stateColor } = await loadMod("../shared/work-states.js"),
    t = theme(),
    red = stateColor(t, "blocked"),
    names = ["Tax rules", "Two weeks away", "Garden"];
  // What's in the tab before its name: its letters, and each dot with where it is.
  const seen = async (docs) => {
    const r = await bar(docs);
    return names.map((key) => {
      const tab = r.tab(key),
        dots = findAll(tab, (n) => findAll(n, (one) => [t.unread, red].includes(style(one, "bg"))).length === 2);
      return {
        says: text(tab).replace(names.find((name) => text(tab).includes(name)) ?? "", ""),
        starts: style(tab, "pl"),
        dots: dots.filter((n) => style(n, "left") !== undefined).map((n) => [style(n, "left"), style(n, "top")]),
        reds: findAll(tab, (n) => style(n, "bg") === red).length,
        blues: findAll(tab, (n) => style(n, "bg") === t.unread).length,
      };
    });
  };
  const docs = (on, kept) =>
      names.map((key, i) => ({ key, on: key === on, kept: key === kept, asks: i === 0, news: i === 2 })),
    was = await seen(docs("Two weeks away", null));
  assert.deepEqual(
    was.map(({ says, reds, blues }) => [says, reds, blues]),
    [
      ["Tr", 1, 0],
      ["Tw", 0, 0],
      ["G", 0, 1],
    ],
  );
  assert.deepEqual(await seen(docs("Tax rules", null)), was, "opened");
  assert.deepEqual(await seen(docs("Two weeks away", "Tax rules")), was, "pinned");
  assert.deepEqual(await seen(docs("Tax rules", "Tax rules")), was, "pinned and open");
  // The tabs are lower in a row that goes sideways, and the dot is as far over the picture there.
  const over = async (room) => {
    const r = await bar(
        [...docs("Two weeks away", null), ...Array.from({ length: 9 }, (_, i) => ({ key: `t${i}` }))],
        room,
      ),
      tab = r.tab("Tax rules"),
      [ring] = findAll(
        tab,
        (n) => style(n, "left") !== undefined && findAll(n, (one) => style(one, "bg") === red).length,
      );
    return [style(tab, "h"), style(tab, "h") / 2 - style(ring, "top")];
  };
  const [[high, whole], [low, sideways]] = [await over(3000), await over(600)];
  assert.ok(low < high);
  assert.equal(sideways, whole);
  // And a pinned one's is as high as those, since the row lifts both by the same.
  const many = (...kept) => [
      ...docs("Two weeks away", ...kept),
      ...Array.from({ length: 9 }, (_, i) => ({ key: `t${i}` })),
    ],
    r = await bar(many("Tax rules"), 600);
  assert.equal(style(r.tab("Tax rules"), "h"), low);
  assert.equal(style(find(r.draw(), "pinned-docs"), "mt"), low - 32);
  // The count of more pins is no higher than they are, nor is Today's tab, or the row cuts their tops.
  const more = await bar([...pinnedDocs(12), ...many()], 900);
  assert.equal(style(find(more.draw(), "pin-list-button"), "h"), low);
  const today = find(
    r.row.draw(
      r.row.motion.on(theme(), r.cx),
      { pane: "p", tab: "t" },
      {
        page: "docs",
        back: true,
        today: { phase: "day" },
        docs: many("Tax rules").map((doc) => ({ name: doc.key, ...doc })),
        tools: null,
      },
      r.cx,
    ),
    "today-tab",
  );
  assert.deepEqual([style(today, "h"), style(today, "mt")], [low, low - 32]);
  assert.ok(!style(find((await bar(many("Tax rules"), 3000)).draw(), "pinned-docs"), "mt"));
});

test("a doc's tab has the small copy of its photo, and its letter until there is one", async () => {
  const { photoOf } = await loadMod("tc-docs/doc-photo.js"),
    { READY } = await loadMod("tc-docs/doc-pictures.js"),
    path = "C:/docs/house/photo-of-tab.jpg",
    doc = { path: "C:/docs/house/plan.md", blocks: [{ kind: "image", src: "photo-of-tab.jpg" }] },
    known = globalThis.tcDocPictures.known,
    size = { width: 4000, height: 3000 };
  known.set(path, { size, name: null });
  assert.equal(photoOf(doc), null);
  known.set(path, { size, name: "whole.jpg", small: null });
  assert.equal(photoOf(doc), null, "the page's own copy is too large for a tab");
  globalThis.tcDocPictureSources.set(`${READY}/whole.jpg`, { from: path, small: `${READY}/small.png` });
  assert.deepEqual(photoOf(doc), { path: `${READY}/small.png`, ...size });
  // One whose name says nothing is a photo once its copy is one.
  const unsaid = { path: doc.path, blocks: [{ kind: "image", src: "walk.webp" }] };
  assert.equal(photoOf(unsaid), null);
  known.set("C:/docs/house/walk.webp", { size, name: "whole.jpg" });
  assert.equal(photoOf(unsaid)?.path, `${READY}/small.png`);
  known.delete("C:/docs/house/walk.webp");
  known.delete(path);
});

test("a small pinned doc has the dot of what needs you or is new, on its corner and by the count it's behind", async () => {
  const { stateColor } = await loadMod("../shared/work-states.js"),
    t = theme(),
    r = await bar([
      ...pinnedDocs(5, { p1: { news: true }, p2: { asks: true, news: true }, p5: { news: true } }),
      { key: "a" },
    ]),
    dots = (id) =>
      findAll(find(r.draw(), id), (n) => [t.unread, stateColor(t, "blocked")].includes(style(n, "bg"))).map((n) =>
        style(n, "bg"),
      );
  assert.deepEqual(dots("tab-p1"), [t.unread]);
  assert.deepEqual(dots("tab-p2"), [stateColor(t, "blocked")]);
  assert.deepEqual(dots("tab-p3"), []);
  assert.deepEqual(dots("pin-list-button"), [t.unread]);
});

test("letters tell pinned docs apart: one is enough until two start alike", async () => {
  const { pinLetters } = await loadMod("../shared/pin-tile.js");
  assert.deepEqual(pinLetters(["Your dream house", "Tax rules"]), ["Y", "T"]);
  assert.deepEqual(pinLetters(["Tabs that fit", "Two weeks away", "garden"]), ["Tt", "Tw", "G"]);
  assert.deepEqual(pinLetters(["Tax rules", "Tea room"]), ["Ta", "Te"]);
  assert.deepEqual(pinLetters(["Plan", "Plan"]), ["P", "P"]);
  assert.deepEqual(pinLetters(["🏠 Élan vital", "2027 budget", "🌊", ""]), ["É", "2", "", ""]);
});

test("a tab held against the end of a row that goes on stays in sight as the row moves under it", async () => {
  const r = await dragged(Array.from({ length: 12 }, (_, i) => ({ key: `t${i}`, on: i === 0 })));
  r.row.room = 340;
  r.draw();
  r.down("t0", 50);
  r.move(900);
  for (let turn = 0; turn < 12; turn++) {
    r.settle();
    assert.equal(style(find(r.lifted(), "tab-t0"), "invisible"), undefined, `at ${r.row.strip.at}`);
  }
  assert.ok(r.row.strip.at > 3, `${r.row.strip.at}`);
});

test("the row of open docs is as wide at every step of a swipe, and holds all that shows", async () => {
  const long = (i) => (i === 3 ? "A much longer name than any of the others has here" : `Doc ${i}`),
    r = await dragged(Array.from({ length: 12 }, (_, i) => ({ key: `t${i}`, title: long(i), on: i === 0 })));
  r.row.room = 420;
  const wide = () => style(find(r.draw(), "open-docs"), "w"),
    at = wide(),
    ends = new Set();
  for (let step = 0; step < 6; step += 0.5) {
    r.row.strip.at = step;
    ends.add(r.row.strip.shown);
    assert.ok(r.row.strip.shown <= r.row.strip.seen, `${step}`);
    assert.equal(wide(), at, `${step}`);
  }
  assert.ok(ends.size > 1, "though what's whole there changes");
});

test("a drop beside a tab just unpinned in place lands where it was let go", async () => {
  // The next one of its own group says where, since the other group's go elsewhere once the pointer has left.
  const u = await dragged([{ key: "u", kept: true, on: true }, { key: "p", kept: true }, { key: "a" }, { key: "b" }]);
  u.row.strip.hover(true, u.cx);
  u.draw();
  click(find(u.draw(), "pintab-u"), u.cx);
  u.down("b", 50 + u.from("b"));
  u.move(50 + u.from("p"));
  u.drop();
  u.settle();
  u.settle();
  u.row.pressedPin = null;
  u.row.strip.hover(false, u.cx);
  assert.deepEqual([u.pressed.at(-1), u.names()], ["place=b//a", ["p", "u", "b", "a"]]);
});

test("a tab pinned or moved in one page stands there in the other's row too, and after a reload from before pins came first", async () => {
  const p = await day(),
    all = [1, 2, 3].map((n) => key(`d${n}.md`));
  const row = () => p.docs.bar().docs.map((doc) => all.indexOf(doc.key) + 1);
  p.docs.show(all[0], p.cx);
  p.docs.open = [...all];
  p.docs.save();
  localStorage.setItem("tabs.kept", JSON.stringify([all[2]]));
  assert.deepEqual(row(), [3, 1, 2]);
  localStorage.setItem("open", JSON.stringify([all[1], all[0], all[2]]));
  assert.deepEqual(row(), [3, 2, 1]);
});

test("every pinned doc is in the row, also one that was never open, and can be moved there", async () => {
  const p = await day(),
    all = [1, 2, 3].map((n) => key(`d${n}.md`)),
    row = () => p.docs.bar().docs.map((doc) => all.indexOf(doc.key) + 1);
  p.docs.show(all[0], p.cx);
  localStorage.setItem("tabs.kept", JSON.stringify([all[2], all[1], key("gone.md")]));
  assert.deepEqual(row(), [3, 2, 1]);
  p.docs.runCommand(`place=${all[1]}//${all[2]}`, p.cx);
  assert.deepEqual(row(), [2, 3, 1]);
  localStorage.setItem("tabs.kept", JSON.stringify([]));
  p.docs.sync();
  assert.ok(row().includes(1));
});

test("a doc with a | in its name moves like any other", async () => {
  const p = await day(),
    [one, two] = ["~/docs/a|b/plan.md", key("d2.md")];
  p.docs.open = [two, one];
  p.docs.sync = () => {};
  p.docs.runCommand(`place=${one}//${two}`, p.cx);
  assert.deepEqual(p.docs.open, [one, two]);
});

test("the order you drag tabs into is kept, with a doc's place found by what it's before", async () => {
  const p = await day();
  for (const n of [1, 2, 3]) p.docs.show(key(`d${n}.md`), p.cx);
  localStorage.setItem("open", JSON.stringify([1, 2, 3].map((n) => key(`d${n}.md`))));
  const place = (n, next) =>
    p.docs.runCommand(`press=place=${key(`d${n}.md`)}//${next ? key(`d${next}.md`) : ""}`, p.cx);
  place(3, 1);
  assert.deepEqual(p.row(), [3, 1, 2]);
  place(3);
  assert.deepEqual(p.row(), [1, 2, 3]);
  p.docs.runCommand(`pin=${key("d3.md")}`, p.cx);
  assert.deepEqual(p.row(), [3, 1, 2]);
  place(1, 3);
  assert.deepEqual(p.row(), [3, 1, 2], "nothing goes before a pinned one");
  place(9, 1);
  assert.deepEqual(p.row(), [3, 1, 2], "and one that has closed meanwhile isn't opened");
  assert.deepEqual(
    JSON.parse(localStorage.getItem("open")),
    [3, 1, 2].map((n) => key(`d${n}.md`)),
  );
});

// Herdr gives each panel a storage of its own, and code that another panel sets off runs with that one's, here `theirs`. What it asks
// of Herdr gets to the page with the page's.
async function fromElsewhere(act, theirs) {
  const mine = globalThis.localStorage;
  host.ran = [];
  globalThis.localStorage = theirs;
  try {
    act();
    await settle();
  } finally {
    globalThis.localStorage = mine;
  }
  await passOn();
}
// Gives the page the commands asked of Herdr for it, as Herdr does.
async function passOn() {
  for (const [command] of host.ran.splice(0))
    if (command.startsWith("tc-docs.")) {
      host.command(command);
      await settle();
    }
}

test("a middle click on a doc's tab closes that doc and no other, once or four times fast, whichever panel the row is drawn by", async () => {
  const files = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`d${n}.md`, `# Doc ${n}\n\nWords.\n`])),
    p = await stepping(files),
    { PageBar } = await loadMod("../shared/page-bar.js"),
    row = new PageBar(p.cx),
    theirs = storage({ open: JSON.stringify([key("d1.md")]) }), // What an older press left in the storage of the row's panel.
    click = (name) => row.press(`close=${key(name)}`);
  p.docs.me = row.pane = "clicked"; // No other test's page has this name: one that's still in memory would take the press.
  localStorage.setItem("tabs.held", JSON.stringify(Object.keys(files).map(key))); // Or they'd close as the next one opens.
  for (const name of Object.keys(files)) p.docs.show(key(name), p.cx);
  const all = p.names();
  await fromElsewhere(() => click("d3.md"), theirs);
  assert.deepEqual(
    p.names(),
    all.filter((name) => name !== "d3.md"),
  );
  await fromElsewhere(() => ["d4.md", "d5.md", "d6.md", "d7.md"].forEach(click), theirs);
  assert.deepEqual([p.names().sort(), p.title()], [["d1.md", "d2.md", "d8.md", "d9.md"], "Doc 9"]);
  assert.deepEqual(
    JSON.parse(theirs.getItem("open")),
    [key("d1.md")],
    "nothing of the page's is put in another panel's storage",
  );
});

test("a tab goes with the click that closes it, so the next click is on another, and is back when its doc never closed", async (t) => {
  const { PageBar } = await loadMod("../shared/page-bar.js"),
    keys = ["one", "two", "three", "four"];
  host.reset({});
  const cx = context(),
    row = new PageBar(cx),
    start = Date.now();
  let gone = 0;
  t.mock.method(Date, "now", () => start + gone);
  const late = [];
  cx.timer.after = (ms, fn) => ms === 3000 && late.push(fn);
  row.width = 1200;
  row.room = 1000;
  // The page hasn't answered yet, so it goes on saying all four.
  const says = {
      page: "docs",
      docs: keys.map((key) => ({ key, name: key, title: key, on: key === "three" })),
      tools: null,
    },
    tabs = () => {
      const el = row.draw(row.motion.on(theme(), cx), { pane: "p1", tab: "t1" }, says, cx);
      return keys.map((key) => find(el, `tab-${key}`)).filter(Boolean);
    },
    names = () => tabs().map((node) => node.elementId.slice(4)),
    lit = () => row.left(says.docs, false, cx).filter((doc) => doc.on),
    third = () => {
      const { handlers } = tabs()[2];
      for (const way of ["down", "up"]) handlers[`on_mouse_${way} middle`]({}, cx);
    };
  assert.deepEqual(names(), keys);
  third();
  assert.deepEqual([names(), lit().map((doc) => doc.key)], [["one", "two", "four"], ["four"]]);
  third();
  assert.deepEqual([names(), lit().map((doc) => doc.key)], [["one", "two"], ["two"]]);
  assert.deepEqual(
    host.ran.map(([command]) => command).filter((command) => command.startsWith("tc-docs.")),
    ["tc-docs.to=p1 press=close=three", "tc-docs.to=p1 press=close=four"],
  );
  assert.equal(late.length, 1, "it draws itself again once that's over");
  gone = 3000;
  assert.deepEqual(names(), keys);
  third();
  says.docs.push({ key: "five", name: "five", title: "five", on: false });
  says.reading = true;
  gone = 9000;
  assert.deepEqual(names(), ["one", "two", "four"], "the page is still reading its docs, and closes it after");
  says.reading = false;
  for (const doc of says.docs) doc.on = doc.key === "one";
  names();
  third();
  for (const doc of says.docs) doc.on = doc.key === "four";
  assert.ok(names().includes("four"), "opened again meanwhile, it's up");
});

test("a file from outside the docs keeps its tab as others open and close, and its tab closes and opens it", async () => {
  const p = await stepping(),
    out = "~/code/README.md";
  p.docs.visitors.set(out, {
    ...p.docs.doc(),
    key: out,
    path: "/fake/home/code/README.md",
    title: "Read me",
    visits: true,
  });
  p.docs.show(out, p.cx);
  p.docs.show(key("two.md"), p.cx);
  p.docs.show(key("three.md"), p.cx);
  assert.deepEqual(p.names(), ["one.md", "README.md", "two.md", "three.md"]);
  p.docs.runCommand(`open=${out}`, p.cx);
  assert.equal(p.title(), "Read me");
  p.docs.runCommand(`close=${out}`, p.cx);
  assert.deepEqual([p.names(), p.title()], [["one.md", "two.md", "three.md"], "Two"]);
  assert.ok(!localStorage.getItem("open").includes("README"));
});

test("a doc opened from the sidebar joins the ones that are open, and brings and drops none", async () => {
  const p = await stepping(TRIO, {
      focused: { tab: "tab1", pane: "p1" },
      panes: [{ pane: "p1", mod: "tc-docs", tab: "tab1" }],
    }),
    { openDoc } = await loadMod("../shared/open-page.js"),
    theirs = storage({ open: JSON.stringify([key("two.md")]) });
  p.docs.me = "p1";
  await fromElsewhere(() => openDoc(`${PLANS}/three.md`), theirs);
  assert.deepEqual([p.names(), p.title()], [["one.md", "three.md"], "Three"]);
  assert.deepEqual(JSON.parse(theirs.getItem("open")), [key("two.md")]);
});

// Two tabs of the page, both open at once in a window whose tabs act as Herdr's do: only the shown one draws.
async function tabbed(files, tabs) {
  const opened = await open(files, {
    spaces: [{ id: "s1", active: true, tabs }],
    panes: tabs.map((tab, i) => ({ pane: `p${i + 1}`, mod: "tc-docs", name: "Docs", tab: tab.id })),
    focused: { tab: tabs[0].id, pane: "p1" },
  });
  const Docs = (await docsMod()).default,
    pages = tabs.map(() => {
      const page = new Docs(),
        cx = context();
      page.asked = true;
      cx.notify = () => {
        page.asked = true;
      };
      page.init(null, cx);
      page.width = 1400;
      return { page, cx };
    });
  await settle();
  const names = () => tabs.map((tab) => tab.name);
  return {
    ...opened,
    tabs,
    names,
    pages,
    tick: (n = 1) => {
      for (; n; n--)
        pages.forEach(({ page, cx }, i) => {
          if (page.asked && host.state.focused.tab === tabs[i]?.id) {
            page.asked = false;
            page.render(cx);
          }
          page.findOwnPane(cx);
          for (const [command, args] of host.ran.splice(0))
            if (command === "tab.rename") {
              const tab = tabs.find((one) => one.id === args.id);
              tab.name = args.name;
              tab.named = true;
            }
        });
      return names();
    },
    front: (i) => {
      host.state.focused = { tab: tabs[i].id, pane: `p${i + 1}` };
      pages[i].page.asked = true;
    },
  };
}

// Herdr takes no shared write, no handle and no request for another draw from inside a draw, which the stand-in for it allows.
function strict(page) {
  const render = page.render.bind(page),
    no = (what) => () => {
      throw new Error(`${what} in a draw`);
    };
  page.render = (cx) => {
    const { shared } = host.state,
      { notify } = cx,
      make = ScrollHandle.new;
    host.state.shared = new Proxy(shared, { set: (_all, key) => no(`${key} was shared`)() });
    cx.notify = no("another draw was asked for");
    ScrollHandle.new = no("a handle was made");
    try {
      return render(cx);
    } finally {
      host.state.shared = shared;
      cx.notify = notify;
      ScrollHandle.new = make;
    }
  };
}
// The old way round: heard in the draw, and done right after it.
function pressed(page, cx) {
  const { after } = cx.timer,
    soon = [];
  cx.timer.after = (ms, fn) => {
    if (!ms) soon.push(fn);
  };
  try {
    page.render(cx);
    soon.splice(0).forEach((fn) => fn(cx));
    return page.render(cx);
  } finally {
    cx.timer.after = after;
  }
}

test("a press on a page's button does nothing in its draw that no draw may, whatever is open, and is never lost", async () => {
  for (const [why, before] of [
    [
      "the page's tab was behind an agent's",
      ({ page }) => {
        page.sayDoc(true);
      },
    ],
    [
      "a doc was opened in another space",
      () => {
        localStorage.setItem("open", JSON.stringify([key("report.md")]));
      },
    ],
    [
      "Find is open",
      ({ page }) => {
        page.search.open = true;
      },
    ],
    [
      "a doc is open",
      ({ page, cx }) => {
        page.show(key("asks.md"), cx);
      },
    ],
  ]) {
    const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }]),
      [{ page, cx }] = w.pages,
      { openPage } = await loadMod("../shared/open-page.js");
    w.tick(4);
    await later();
    before({ page, cx });
    strict(page);
    openPage("home");
    assert.ok(find(pressed(page, cx), "page-home"), why);
    await later();
    openPage("agents");
    assert.ok(find(pressed(page, cx), "page-agents"), `${why}, and a second press`);
    await later();
    openPage("docs");
    pressed(page, cx);
    assert.equal(page.active, null, `${why}, and the list`);
  }
});

test("tabs brought back from a session are there in the page's first draw, on Docs, wherever the page was left", async () => {
  const { openTabsBack } = await loadMod("../shared/open-page.js"),
    gone = ["report.md", "b.md"].map(key),
    files = { ...DOCS, "b.md": "# B\n\nWords.\n" };
  for (const left of ["home", null, key("asks.md")]) {
    const w = await tabbed(files, [
        { id: "tab1", name: "Docs", named: true },
        { id: "tab2", name: "Shell", named: true },
      ]),
      [{ page, cx }] = w.pages;
    w.tick(4);
    await later();
    if (left === "home") page.showPage("home", cx);
    else page.show(left, cx);
    page.open = page.open.filter((one) => !gone.includes(one));
    page.save();
    localStorage.setItem("tabs.closed", JSON.stringify(gone));
    localStorage.setItem("tabs.together", JSON.stringify(gone));
    host.state.panes = host.state.panes.map((p) => (p.pane === "p2" ? { pane: "p2", terminal: "t9", tab: "tab2" } : p));
    host.state.focused = { tab: "tab2", pane: "p2" };
    strict(page);
    openTabsBack();
    pressed(page, cx);
    await later();
    assert.deepEqual([page.pageId(), page.open.filter((one) => gone.includes(one))], ["docs", gone], `left on ${left}`);
  }
});

test("tabs come back past a pane that's zoomed over the page too, and stay on the doc it shows", async () => {
  const p = await day(),
    { openTabsBack } = await loadMod("../shared/open-page.js");
  p.docs.me = "p1";
  host.state.panes = [
    { pane: "p1", mod: "tc-docs", tab: "tab1", name: "Docs" },
    { pane: "p2", terminal: "t9", tab: "tab1", zoomed: true },
  ];
  host.state.focused = { tab: "tab1", pane: "p2" };
  host.ran.length = 0;
  openTabsBack();
  assert.ok(host.ran.some(([command]) => command === "pane.zoom"));
  p.read(1);
  p.docs.close(key("d4.md"), p.cx);
  localStorage.setItem("tabs.closed", JSON.stringify([key("d4.md")]));
  localStorage.setItem("tabs.together", JSON.stringify([key("d4.md")]));
  p.docs.takes({ path: null, back: true }, p.cx);
  assert.deepEqual([p.row(), p.docs.doc().title], [[4, 1], "Doc 1"]);
});

test("a tab someone names after another page, or back to an earlier one, keeps that", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }]),
    [{ page, cx }] = w.pages;
  page.showPage("home", cx);
  assert.deepEqual(w.tick(20), ["Home"]);
  w.tabs[0].name = "Docs";
  assert.deepEqual(w.tick(20), ["Docs"]);
  w.tabs[0].name = "Home";
  page.showPage("agents", cx);
  assert.deepEqual(w.tick(20), ["Agents"]);
  w.tabs[0].name = "Home";
  assert.deepEqual(w.tick(20), ["Home"]);
});

test("a page out of sight doesn't keep asking to be drawn, nor one on screen", async () => {
  const w = await tabbed(DOCS, [
    { id: "tab1", name: "Docs", named: true },
    { id: "tab2", name: "Docs", named: true },
  ]);
  w.tick(4);
  let asked = 0;
  for (const { cx } of w.pages)
    cx.notify = () => {
      asked++;
    };
  w.tick(20);
  assert.equal(asked, 0);
});

// A day of docs, d1 to d12, where d3 and d6 ask something. `said` is what the notices said.
async function day(more = {}) {
  const files = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [
        `d${i + 1}.md`,
        i === 2 || i === 5
          ? `# Doc ${i + 1}\n\nVerdict: needs you: pick.\n\n## 1. Which?\n\n- **a. This.** Recommended: it fits.\n- **b. That.** It lasts.\n`
          : `# Doc ${i + 1}\n\nWords.\n\n[on](d${i + 2}.md)\n`,
      ]),
    ),
    said = [],
    p = await open(files, { ...here, notify: (note) => said.push(note), ...more });
  let at = Date.now();
  const real = Date.now;
  return {
    ...p,
    bar: p.row,
    files,
    said,
    // Each a minute after the last, as nobody reads two docs in one millisecond.
    read: (...all) => {
      for (const n of all) {
        at += 60000;
        Date.now = () => at;
        try {
          p.docs.show(key(`d${n}.md`), p.cx);
        } finally {
          Date.now = real;
        }
      }
    },
    row: () => p.docs.open.map((one) => Number(/d(\d+)\.md$/.exec(one)[1])),
    closed: () => p.docs.bar().closed.map(({ title }) => Number(title.slice(4))),
  };
}

test("over a day the row keeps the doc you read, the one before it, and those that ask, hold words or are kept", async () => {
  const p = await day(),
    rows = [];
  for (let n = 1; n <= 12; n++) {
    p.read(n);
    if (n === 2) p.docs.runCommand(`pin=${key("d2.md")}`, p.cx);
    if (n === 8) {
      p.docs.runCommand("comment=open 1", p.cx);
      p.docs.comments.input.set_value("Half a thought");
      p.docs.comments.input.listeners.change?.({}, p.cx);
    }
    rows.push(p.row());
  }
  assert.deepEqual(rows.slice(0, 5), [[1], [2, 1], [2, 1, 3], [2, 1, 3, 4], [2, 3, 4, 5]]);
  assert.deepEqual(rows.at(-1), [2, 3, 6, 8, 11, 12]);
  assert.deepEqual(p.closed(), [10, 9, 7, 5, 4], "the last five, the last one first");
  assert.deepEqual(p.said, [], "one at a time goes without a word");
});

test("a doc you followed a link from stays, Back opens one that closed, and going between tabs closes none", async () => {
  const p = await day();
  p.read(1, 2);
  assert.deepEqual(p.row(), [1, 2]);
  p.read(1, 4);
  assert.deepEqual(p.row(), [1, 4], "back to the first and on by its next link");
  p.read(1, 4, 1, 4);
  assert.deepEqual(p.row(), [1, 4]);
  p.read(5, 7);
  assert.deepEqual(
    [p.row(), p.closed()],
    [
      [5, 7],
      [4, 1, 2],
    ],
  );
  p.docs.go("back", p.cx);
  p.docs.go("back", p.cx);
  assert.equal(p.docs.doc().title, "Doc 4");
  assert.ok(p.row().includes(4) && !p.closed().includes(4));
});

test("the doc you were in as a question came is still there once Next took you on from it", async () => {
  const p = await day();
  p.read(1, 3);
  p.docs.cameIn = true;
  p.docs.runCommand("done", p.cx);
  localStorage.setItem("looked", JSON.stringify({ [key("d1.md")]: 1, [key("d3.md")]: 2 }));
  p.docs.goNext(p.docs.doc(), p.docs.doc(key("d6.md")), p.cx, true);
  assert.deepEqual([...p.row()].sort(), [1, 6]);
});

test("a file from outside the docs gives up its tab too, and a kept doc that moves keeps its pin", async () => {
  const p = await day();
  const file = { ...p.docs.doc(key("d1.md")), key: "C:/notes/a.md", path: "C:/notes/a.md", title: "Doc 99" };
  p.docs.visitors.set(file.key, file);
  p.docs.show(file.key, p.cx);
  localStorage.setItem("looked", JSON.stringify({ [file.key]: 1 }));
  p.read(1, 2);
  assert.deepEqual([p.docs.open, p.closed()], [[key("d1.md"), key("d2.md")], [99]]);

  localStorage.setItem("tabs.kept", JSON.stringify(["~/docs/old/plan.md"]));
  localStorage.setItem("tabs.closed", JSON.stringify(["~/docs/older/plan.md"]));
  host.state.shared["tc.docs.moved"] = { "~/docs/old/plan.md": key("d1.md"), "~/docs/older/plan.md": key("d4.md") };
  p.read(7, 8);
  assert.deepEqual([p.row(), p.docs.bar().docs[0].kept], [[1, 7, 8], true]);
  assert.ok(p.closed().includes(4));
});

test("a doc that moves while its tab is open keeps the tab and its pin, and stays on screen", async () => {
  const p = await day();
  p.read(1);
  p.docs.runCommand(`pin=${key("d1.md")}`, p.cx);
  p.read(2);
  const place = p.docs.scrolls.get(key("d2.md"));
  for (const n of [1, 2]) {
    p.files[`moved-${n}.md`] = p.files[`d${n}.md`];
    delete p.files[`d${n}.md`];
  }
  await p.docs.load(p.cx);
  assert.deepEqual(
    p.docs.bar().docs.map(({ title, on, kept }) => [title, on, kept]),
    [
      ["Doc 1", false, true],
      ["Doc 2", true, false],
    ],
  );
  assert.equal(p.docs.scrolls.get(key("moved-2.md")), place);
  p.docs.go("back", p.cx);
  assert.equal(p.docs.doc().title, "Doc 1");
});

test("closing another doc at the old path leaves the moved doc's scroll alive", async () => {
  const p = await day(),
    from = key("d1.md"),
    to = key("saved.md");
  p.read(1);
  const place = p.docs.scrolls.get(from);
  move(p.files, "d1.md", "saved.md");
  await p.docs.load(p.cx);
  p.files["d1.md"] = "# Another doc\n\nNew words.\n";
  await p.docs.load(p.cx);
  p.read(1);
  const other = p.docs.scrolls.get(from);
  p.docs.close(from, p.cx);
  assert.equal(p.docs.active, to);
  assert.equal(p.docs.scrolls.get(to), place);
  assert.ok(other.released && !place.released);
  assert.ok(text(p.draw()).includes("Doc 1"));
});

test("a lost scroll starts at the top, both in a draw and coming back from another tab", async () => {
  const p = await day(),
    lose = () => {
      const scroll = p.docs.scrolls.get(key("d1.md"));
      scroll.y = 600;
      scroll.release();
      scroll.offset = scroll.viewport_size = () => {
        throw new TypeError("this scroll handle has been released");
      };
    };
  p.read(1);
  p.draw();
  for (const away of [false, true]) {
    if (away) p.read(2);
    lose();
    if (away) p.read(1);
    const make = ScrollHandle.new;
    ScrollHandle.new = () => assert.fail("Herdr can't make a scroll handle in a draw");
    try {
      assert.ok(text(p.draw()).includes("Doc 1"));
    } finally {
      ScrollHandle.new = make;
    }
    assert.equal(p.docs.scrolls.get(key("d1.md")).offset().y, 0);
    p.cx.soon(p.cx);
  }
  p.docs.scrolls.delete(key("d1.md"));
  assert.ok(text(p.draw()).includes("Doc 1"));
  p.docs.scrolls.get(key("d1.md")).offset = () => {
    throw new Error("unrelated error");
  };
  assert.throws(p.draw, /unrelated error/);
});

test("a doc that's up in another tab of Herdr's keeps its tab here", async () => {
  const p = await day();
  p.read(1, 2);
  host.state.panes = [...(host.state.panes ?? []), { pane: "other", mod: "tc-docs", tab: "tab9" }];
  host.state.shared["tc.docs.shown"] = { other: { path: p.docs.doc(key("d1.md")).path } };
  p.read(4, 5);
  assert.deepEqual(p.row(), [1, 4, 5]);
});

test("the tabs open from before go at once, with a line that brings them all back, and then they stay", async () => {
  const p = await day();
  for (const n of [1, 2, 3, 4, 5, 7, 8]) p.docs.open.push(key(`d${n}.md`));
  p.docs.save();
  localStorage.removeItem("tabs.kept");
  p.docs.tidiedFirst = false;
  p.docs.settled = true;
  p.docs.onScreen = () => false;
  p.docs.newDay(p.cx);
  assert.equal(p.row().length, 7, "never out of your sight");
  p.docs.onScreen = () => true;
  p.docs.newDay(p.cx);
  assert.deepEqual(p.row(), [3, 8]);
  assert.deepEqual(
    p.said.map(({ title, action }) => [title, action.name]),
    [["Closed 5 docs that don’t need you", "tc-docs.bring-back"]],
  );
  assert.equal(p.docs.bar().together, 5);
  p.docs.runCommand("bring-back", p.cx);
  assert.deepEqual([p.row(), p.closed()], [[1, 2, 4, 5, 7, 3, 8], []]);
  p.read(9);
  assert.deepEqual(p.row(), [1, 2, 4, 5, 7, 3, 8, 9]);

  // Pressed from a session, with no page on screen: Docs opens with them.
  for (const n of [1, 2, 4]) p.docs.close(key(`d${n}.md`), p.cx);
  localStorage.setItem("tabs.together", JSON.stringify([1, 2, 4].map((n) => key(`d${n}.md`))));
  p.docs.takes({ path: null, back: true }, p.cx);
  assert.deepEqual(p.row(), [1, 2, 4, 5, 7, 3, 8, 9]);
  p.docs.newDay(p.cx);
  assert.equal(p.said.length, 1, "it's said once");
  for (const n of [1, 2, 4]) p.docs.close(key(`d${n}.md`), p.cx);
  p.read(1);
  p.docs.runCommand("bring-back", p.cx);
  assert.ok(
    [1, 2, 4].every((n) => p.row().includes(n)),
    "with one of them open already, the line brings back the rest",
  );
  p.docs.open = [1, 2, 4, 5, 7, 3, 8, 9].map((n) => key(`d${n}.md`));
  p.docs.save();
  localStorage.setItem("tabs.kept", "[]");
  p.docs.tidiedFirst = false; // As after a reload.
  p.docs.newDay(p.cx);
  assert.equal(p.row().length, 8, "and only the first time");
  localStorage.setItem("tabs.kept", JSON.stringify(p.docs.open));
});

test("closing a doc by hand says what you wrote is kept, and it's still there when it opens again", async () => {
  const p = await day();
  p.read(1);
  p.docs.runCommand("comment=open 1", p.cx);
  p.docs.comments.input.set_value("Half a thought");
  p.docs.comments.input.listeners.change?.({}, p.cx);
  p.docs.runCommand("close", p.cx);
  assert.deepEqual([p.row(), p.said.map(({ title }) => title)], [[], ["Your comment is kept"]]);
  assert.equal(host.state.shared["tc.docs.comments"][key("d1.md")].drafts[0].text, "Half a thought");
  p.read(3);
  p.docs.runCommand("answer=1a", p.cx);
  p.docs.runCommand(`close=${key("d3.md")}`, p.cx);
  assert.equal(p.said.at(-1).title, "Your answer is kept");
  p.read(4);
  p.docs.runCommand("close", p.cx);
  assert.equal(p.said.length, 2, "nothing to say of one with nothing in it");
});

test("a doc you keep outlives a day alone and a reload", async () => {
  const p = await day();
  p.read(1);
  p.docs.runCommand(`pin=${key("d1.md")}`, p.cx);
  p.read(2, 4, 5);
  localStorage.setItem("looked", JSON.stringify({ [key("d1.md")]: 1 }));
  p.docs.closeStale(p.cx);
  assert.ok(p.row().includes(1));
  const again = await page();
  assert.ok(again.docs.open.includes(key("d1.md")));
  assert.equal(again.docs.bar().docs.find((one) => one.key === key("d1.md")).kept, true);
});

test("nothing you press closes a pinned doc until it's unpinned, and Today stays either way", async () => {
  const { isKeptTab } = await loadMod("tc-docs/tidy-tabs.js"),
    today = "~/docs/today/plan.md";
  for (const [way, of] of [
    ["its tab and its menu", (p, one) => p.docs.runCommand(`press=close=${one}`, p.cx)],
    ["the page's own command", (p, one) => (p.docs.show(one, p.cx), p.docs.runCommand("close", p.cx))],
    ["Close at its foot", (p, one) => p.docs.closeToBack(p.docs.doc(one), p.cx)],
  ])
    for (const one of [key("d1.md"), today]) {
      const p = await day();
      p.files["today/plan.md"] ??= "# Today\n\nWords.\n";
      p.docs.show(key("d2.md"), p.cx);
      p.docs.visitors.set(today, { ...p.docs.doc(key("d2.md")), key: today, path: today, title: "Today" });
      p.docs.show(one, p.cx);
      if (!isKeptTab(one)) p.docs.runCommand(`pin=${one}`, p.cx);
      of(p, one);
      assert.ok(p.docs.open.includes(one), `${way}, on ${one}`);
      p.docs.runCommand(`pin=${one}`, p.cx);
      p.docs.show(one, p.cx);
      of(p, one);
      assert.equal(p.docs.open.includes(one), one === today, `${way}, on ${one} unpinned`);
    }
});

test("a pinned doc whose file is gone still closes", async () => {
  const p = await day();
  p.read(1);
  p.docs.runCommand(`pin=${key("d1.md")}`, p.cx);
  p.docs.docs = p.docs.docs.filter((doc) => doc.key !== key("d1.md"));
  p.docs.runCommand("close", p.cx);
  assert.deepEqual(p.docs.open, []);
});

test("a middle press on a pinned tab closes nothing and nudges its pin, once, and not with less motion asked for", async (t) => {
  const { setStill } = await import("../../shared/motion.js");
  t.after(() => setStill(false));
  const r = await dragged([
      { key: "a", kept: true },
      { key: "b", on: true },
    ]),
    middle = (key) => {
      const tab = () => find(r.draw(), `tab-${key}`).handlers;
      tab()["on_mouse_down middle"]({}, r.cx);
      tab()["on_mouse_up middle"]({}, r.cx);
    },
    at = () =>
      findAll(find(r.draw(), "tab-a"), (n) => n.calls?.some(([call]) => call === "left"))
        .map((n) => style(n, "left"))
        .reduce((most, px) => (Math.abs(px) > Math.abs(most) ? px : most), 0);
  assert.equal(at(), 0);
  middle("a");
  const seen = [at()];
  for (let n = 0; n < 4; n++) {
    r.settle();
    seen.push(at());
  }
  assert.deepEqual(r.pressed, []);
  assert.ok(seen[0] !== 0 && seen.some((px) => Math.sign(px) === -Math.sign(seen[0])), `${seen}`);
  assert.equal(seen.at(-1), 0);
  setStill(true);
  middle("a");
  assert.equal(at(), 0);
  middle("b");
  assert.deepEqual(r.pressed, ["close=b"]);
  r.row.press("pin=a");
  middle("a");
  assert.equal(r.pressed.at(-1), "close=a");
});

test("a doc that moved, as another page read first, has one tab in a page that hasn't read it yet", async () => {
  const p = await day(),
    other = new (await docsMod()).default(),
    cx = context();
  p.read(1, 2);
  other.init(null, cx);
  await settle();
  p.files["moved-2.md"] = p.files["d2.md"];
  delete p.files["d2.md"];
  await other.load(cx);
  p.read(4);
  await p.docs.load(p.cx);
  assert.deepEqual(
    p.docs.bar().docs.map(({ title }) => title),
    ["Doc 2", "Doc 4"],
  );
  assert.equal(new Set(p.docs.open).size, p.docs.open.length);
});

test("the menu of pages lists the docs you closed on Docs and over a doc, and is the pages alone on any other", async () => {
  const { PageBar } = await loadMod("../shared/page-bar.js");
  host.reset({});
  const cx = context(),
    row = new PageBar(cx),
    closed = [
      { key: "a", title: "Nav" },
      { key: "b", title: "Totals" },
    ];
  const rows = (page, width = 1200, more = {}) => {
    row.width = width;
    const el = row.draw(
        row.motion.on(theme(), cx),
        { pane: "p2", tab: "t1" },
        { page, tools: null, closed, together: 2, ...more },
        cx,
      ),
      menu = findAll(el, (n) => find(n, "page-home") && style(n, "w") !== undefined).at(-1);
    return {
      pages: findAll(el, (n) => /^page-(?!name)/.test(n.elementId ?? "")).map((n) => n.elementId),
      closed: Boolean(find(el, "closed-a")),
      back: Boolean(find(el, "bring-back")),
      wide: menu && style(menu, "w"),
      tip: findAll(el, (n) => /^(Go to another|Other pages)/.test(n.tip ?? ""))[0]?.tip,
    };
  };
  const shut = (page) => rows(page).tip;
  assert.equal(shut("docs"), "Other pages, and docs you closed");
  row.pages.setOpen(true, cx);
  const doc = { key: "c", path: "~/docs/c.md", title: "C", name: "C", on: true },
    onDocs = rows("docs"),
    reading = rows("docs", 1200, { docs: [doc] });
  for (const is of [onDocs, reading, rows("docs", 300)]) assert.deepEqual([is.closed, is.back], [true, true]);
  // Also with the menu open as the page changes under it.
  for (const page of ["home", "agents", "activity", "analytics"]) {
    for (const is of [rows(page), rows(page, 300)]) {
      assert.deepEqual([is.closed, is.back, is.pages], [false, false, onDocs.pages], page);
      assert.ok(is.wide < onDocs.wide, `${is.wide} of ${onDocs.wide}`);
    }
  }
  row.pages.setOpen(false, cx);
  for (const page of ["home", "agents", "activity", "analytics"]) assert.equal(shut(page), "Go to another page");
});

test("a press on a doc you closed in the menu of pages opens it, and the list says how many closed", async () => {
  const p = await day();
  p.read(1, 2, 4);
  p.docs.show(null, p.cx);
  const bar = new p.bar.constructor(p.cx);
  bar.pages.setOpen(true, p.cx);
  bar.width = 1000;
  const el = bar.draw(bar.motion.on(theme(), p.cx), { pane: "p1", tab: "tab1" }, p.docs.bar(), p.cx);
  assert.match(text(el), /Recently closed.*Doc 1/s);
  assert.ok(find(el, `closed-${key("d1.md")}`));
  localStorage.setItem("tabs.closed", JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => key(`d${n}.md`))));
  const { closed } = p.docs.bar();
  assert.equal(closed.length, 5);
  const nine = bar.draw(
    bar.motion.on(theme(), p.cx),
    { pane: "p1", tab: "tab1" },
    { ...p.docs.bar(), closed, together: 9 },
    p.cx,
  );
  assert.match(text(nine), /Last 5 closed.*Bring back all 9/s, "it says why nine come back from a list of five");
});

test("each doc you closed says how long ago, as it was when the menu opened, and one from before times were kept says none", async () => {
  const p = await day(),
    MINUTE = 60_000,
    now = Date.now();
  localStorage.setItem("tabs.closed", JSON.stringify([key("d2.md")]));
  p.docs.show(key("d1.md"), p.cx);
  p.docs.runCommand(`close=${key("d1.md")}`, p.cx);
  const [one, two] = p.docs.bar().closed;
  assert.ok(one.key === key("d1.md") && Math.abs(one.at - now) < MINUTE, JSON.stringify(one));
  assert.deepEqual([two.key, two.at], [key("d2.md"), null]);
  p.docs.show(key("d1.md"), p.cx);
  assert.deepEqual(
    p.docs.bar().closed.map((doc) => doc.key),
    [key("d2.md")],
    "and one open again is off the list",
  );

  // A page still running the code from before adds one that's here already, as its key alone.
  localStorage.setItem("tabs.closed", JSON.stringify([key("d2.md"), { key: key("d2.md"), at: now }]));
  assert.deepEqual(
    p.docs.bar().closed.map((doc) => doc.key),
    [key("d2.md")],
  );

  const bar = new p.bar.constructor(p.cx);
  bar.width = 1000;
  const ends = (all) => {
      const docs = {
          ...p.docs.bar(),
          closed: all.map((doc, i) => ({ key: `k${i}`, title: `Gone ${i}`, left: null, ...doc })),
        },
        el = bar.draw(bar.motion.on(theme(), p.cx), { pane: "p1", tab: "tab1" }, docs, p.cx);
      return all.map((_, i) => text(find(el, `closed-k${i}`)).replace(`Gone ${i}`, ""));
    },
    real = Date.now,
    noon = new Date(2026, 11, 24, 12).getTime(),
    HOUR = 60 * MINUTE;
  try {
    Date.now = () => noon;
    bar.pages.setOpen(true, p.cx);
    const all = [
      { at: noon - 20_000 },
      { at: noon - 5 * MINUTE, left: "3 min left" },
      { at: noon - 2.9 * HOUR },
      { at: noon - 26 * HOUR },
      { at: noon - 4 * 24 * HOUR },
      { at: null, left: "9 min left" },
      { at: null },
    ];
    const said = ["now", "3 min left5m", "2h", "Yesterday", "Sun", "9 min left", ""];
    assert.deepEqual(ends(all), said);
    Date.now = () => noon + 10 * MINUTE;
    assert.deepEqual(ends(all), said, "nothing changes under you while it's open");
    bar.pages.setOpen(false, p.cx);
    ends(all);
    bar.pages.setOpen(true, p.cx);
    assert.equal(ends(all)[0], "10m");
  } finally {
    Date.now = real;
  }
});

const good = (files, name) => {
  files[name] = files[name].replace(/needs you: .*/, "good, that's settled");
};

test("tidying up never closes the doc being read, one that changed since, or one with no time kept yet", async () => {
  const files = { "a.md": "# A\n\na\n", "b.md": "# B\n\nb\n", "c.md": "# C\n\nc\n" };
  const { docs, cx } = await open(files, here);
  docs.show(key("c.md"), cx);
  docs.open = ["a.md", "b.md", "c.md"].map(key);
  docs.save();
  const old = Date.now() - 9 * 86400000;
  localStorage.setItem("looked", JSON.stringify({ [key("b.md")]: old, [key("c.md")]: old }));

  files["b.md"] += "\nNew.\n";
  await docs.load(cx);
  assert.deepEqual(docs.open, [key("a.md"), key("b.md"), key("c.md")]);
});

test("searching lists what it found, best first, and one found by its text opens at the words", async () => {
  const { docs, draw, cx } = await open(
    {
      "a.md": "# Apples\n\nVerdict: good, all picked.\n\n## The gate\n\nThe orchard gate is locked.\n",
      "b.md": "# Orchard plan\n\nTrees.\n",
    },
    here,
  );
  docs.query = "orchard";
  const list = text(find(draw(), "docs-list"));
  assert.ok(list.indexOf("Orchard plan") < list.indexOf("The orchard gate is locked."), list);
  assert.ok(!list.includes("Unread"));

  docs.query = "orchard gate";
  click(find(draw(), `doc-${key("a.md")}`), cx);
  assert.deepEqual([docs.active, docs.search.open, docs.search.words], [key("a.md"), true, "orchard gate"]);
  const doc = docs.doc(),
    scroll = docs.scrolls.get(doc.key);
  for (let i = 0; i <= doc.blocks.length; i++) docs.heights.set(`${doc.key}|${i}`, 2000);
  scroll.content = 4000;
  for (const tick of cx.ticks) tick(cx);
  assert.ok(docs.heldAt(doc, docs.held).top > 2000, "it goes to the words, wherever they are once the doc is measured");
  docs.show(null, cx);
  docs.query = "nowhere to be found";
  assert.ok(text(find(draw(), "docs-list")).includes("No docs match “nowhere to be found”"));
  click(find(draw(), "none-found"), cx);
  assert.equal(docs.query, "");
});

test("searching finds any form of a word, says why, and opens the doc at that line", async () => {
  const { docs, draw, cx } = await open(
      {
        "a.md": `# Apples\n\nVerdict: good, all picked.\n\n${"A line of its own.\n\n".repeat(40)}The orchards by the river were flooded.\n`,
        "b.md": "# Pears\n\nSweet ones.\n",
        "c.md": "# Plums\n\n<!-- an orchard only we see -->\n\nSour ones.\n",
      },
      here,
    ),
    list = () => text(find(draw(), "docs-list")),
    marked = () =>
      findAll(find(draw(), "docs-list"), (n) => style(n, "rounded") === 4 && style(n, "bg") && text(n)).map(text);
  docs.query = "flooding orchard";
  assert.ok(list().includes("The orchards by the river were flooded."), list());
  assert.ok(!/Pears|Plums|Nothing has all/.test(list()), "a comment isn't on the page, so it isn't found");
  assert.deepEqual(marked(), ["orchards", "flooded"]);
  click(find(draw(), `doc-${key("a.md")}`), cx);
  assert.deepEqual([docs.active, docs.search?.open ?? false], [key("a.md"), false], "Find has no such words together");
  assert.equal(docs.arriving?.line, 85);

  docs.show(null, cx);
  docs.query = "sweet orchard gondola";
  assert.match(list(), /Nothing has all of these words\. These have the most of them\./);
  assert.ok(list().includes("Apples") && list().includes("Pears"), list());
});

test("a doc is found by what it says now, a moment after it was saved, and one that's gone isn't", async () => {
  const files = { "a.md": "# Apples\n\nRed ones.\n", "b.md": "# Pears\n\nA lantern.\n" },
    { docs, cx } = await open(files, here),
    titles = (query) => {
      docs.query = query;
      return docs.foundDocs().all.map(({ doc }) => doc.title);
    };
  assert.deepEqual([titles("lanterns"), titles("violet")], [["Pears"], []]);
  files["a.md"] = "# Apples\n\nViolet ones.\n";
  delete files["b.md"];
  await docs.load(cx);
  await settle();
  assert.deepEqual([titles("lanterns"), titles("violet"), titles("red")], [[], ["Apples"], []]);
});

test("a doc read and left alone for a day closes its tab, with nothing saved meanwhile, and the list says when it was read", async () => {
  const page = await open(DOCS, here),
    { docs, draw, cx } = page;
  for (const name of ["report.md", "asks.md", "report.md"]) {
    docs.show(key(name), cx);
    pass(31, page);
  }
  docs.show(null, cx);
  const hours = (n) =>
    localStorage.setItem(
      "looked",
      JSON.stringify({ [key("report.md")]: Date.now() - n * 3600000, [key("asks.md")]: Date.now() - n * 3600000 }),
    );
  const later = () => {
    docs.tidied = Date.now() - 3700000;
    docs.newDay(cx);
  };

  hours(23);
  later();
  assert.deepEqual(docs.open, [key("report.md"), key("asks.md")]);
  hours(25);
  docs.newDay(cx);
  assert.equal(docs.open.length, 2, "it looks once an hour");
  docs.active = key("report.md");
  later();
  assert.equal(docs.open.length, 2, "never the one on screen");
  docs.active = null;
  later();
  assert.deepEqual(docs.open, [key("asks.md")], "one that needs you stays");
  assert.ok(!/Read \d/.test(text(find(draw(), `doc-${key("report.md")}`))), "the gray dot says it");
  assert.match(
    text(restOn(docs.cards, `doc-${key("report.md")}`, draw, cx)),
    /Read .*\d:\d\d[ap]m/,
    "and the card says when",
  );
});

test("a doc read and left alone with a comment that hasn't gone keeps its tab", async () => {
  const page = await open(DOCS, here),
    { docs, cx } = page,
    one = { id: "c1", on: { text: "First line." }, text: "Which font?" };
  docs.show(key("report.md"), cx);
  pass(31, page);
  docs.show(null, cx);
  localStorage.setItem("looked", JSON.stringify({ [key("report.md")]: 1 }));
  for (const kept of [{ list: [one] }, { list: [], drafts: [one] }]) {
    host.state.shared["tc.docs.comments"] = { [key("report.md")]: kept };
    docs.closeStale(cx);
    assert.equal(docs.open.length, 1);
  }
  host.state.shared["tc.docs.comments"] = { [key("report.md")]: { list: [{ ...one, sent: 1 }] } };
  docs.closeStale(cx);
  assert.deepEqual(docs.open, []);
});

test("the search hears of every doc, newest first, one that's done too", async () => {
  // The listing comes in any order, here oldest first.
  const exec = async () => ({
    code: 0,
    stdout: Object.entries(DOCS)
      .map(([name, body], i) => `${NOW - i * 1000} ${body.length} ${PLANS}/${name}`)
      .reverse()
      .join("\n"),
    stderr: "",
  });
  const { draw, cx } = await open(DOCS, { exec }),
    names = Object.keys(DOCS).map((name) => `${PLANS}/${name}`);
  const listed = () => host.state.shared["tc.docs.list"];
  assert.deepEqual(
    listed().map((d) => d.path),
    names,
  );
  assert.ok(listed().every((d) => d.title && d.at > 0));

  markDone(draw, key("asks.md"), cx);

  assert.deepEqual(
    listed().map((d) => d.path),
    names,
  );
});

test("a doc saved again with nothing new to show has no panel draw, and one with a new title does", async () => {
  const { writes } = await loadMod("../shared/one-read.js"),
    files = { ...DOCS },
    saved = Object.keys(files).map((name, i) => [name, NOW - i * 1000]);
  const exec = async () => ({
      code: 0,
      stdout: saved.map(([name, at]) => `${at} ${files[name].length} ${PLANS}/${name}`).join("\n"),
      stderr: "",
    }),
    { docs, cx } = await open(files, { exec });
  const [name, last] = Object.keys(DOCS),
    titleOf = (all) => all.find(({ path }) => path.endsWith(`/${name}`)).title;
  const before = writes();
  for (const [i, one] of [name, last].entries()) {
    files[one] += "\nOne more line.\n";
    saved.find(([it]) => it === one)[1] = NOW + 5000 * (i + 1);
    await docs.load(cx);
    assert.equal(writes(), before, one);
    assert.ok(saidOf("tc.docs.list")[0].path.endsWith(`/${one}`), "and it leads the list");
  }
  files[name] = files[name].replace(/^# .*/m, "# Another name");
  saved[0][1] += 20_000;
  await docs.load(cx);
  assert.ok(writes() > before);
  assert.equal(titleOf(host.state.shared["tc.docs.list"]), "Another name");

  // So does one with another verdict, or one that's gone, also right after saves that showed nothing new.
  for (const change of [
    () => (files[last] = `${/^# .*/m.exec(files[last])[0]}\n\nVerdict: paused\n`),
    () => saved.splice(1, 1),
  ]) {
    for (let i = 0; i < 2; i++) {
      files[name] += "\nOne more line.\n";
      saved[0][1] += 5000;
      await docs.load(cx);
    }
    const quiet = writes();
    change();
    for (const one of saved.slice(1)) one[1] += 5000;
    await docs.load(cx);
    assert.ok(writes() > quiet, String(change));
    const row = host.state.shared["tc.docs.list"].find(({ path }) => path.endsWith(`/${last}`));
    assert.equal(row?.says, saved.some(([it]) => it === last) ? "Paused" : undefined);
    assert.deepEqual(
      host.state.shared["tc.docs.list"].map(({ path }) => path).sort(),
      saved.map(([it]) => `${PLANS}/${it}`).sort(),
    );
  }
});

test("the next look at the docs puts the list right after an older copy of the page wrote its own, or a write that was cut off", async () => {
  const LIST = "tc.docs.list",
    files = { ...DOCS },
    saved = Object.keys(files).map((name, i) => [name, NOW - i * 1000]);
  const exec = async () => ({
      code: 0,
      stdout: saved.map(([name, at]) => `${at} ${files[name].length} ${PLANS}/${name}`).join("\n"),
      stderr: "",
    }),
    { docs, cx } = await open(files, { exec });
  const [name] = Object.keys(DOCS),
    titles = () =>
      [host.state.shared[LIST], saidOf(LIST)].map((all) => all.find(({ path }) => path.endsWith(`/${name}`)).title),
    rename = (title) => {
      files[name] = files[name].replace(/^# .*/m, `# ${title}`);
      saved[0][1] += 20_000;
    },
    older = structuredClone(host.state.shared[LIST]);
  rename("Another name");
  await docs.load(cx);
  assert.deepEqual(titles(), ["Another name", "Another name"]);
  globalThis.tcKept.facts.delete(LIST); // The way every version writes one.
  host.state.shared[LIST] = older;
  await docs.load(cx);
  assert.deepEqual(titles(), ["Another name", "Another name"]);

  const real = host.state.shared;
  let cut = 0;
  host.state.shared = new Proxy(real, {
    set(all, key, value) {
      if (key === LIST && !cut++) throw new Error("interrupted");
      all[key] = value;
      return true;
    },
  });
  rename("A third name");
  await docs.load(cx).catch(() => {});
  assert.equal(cut, 1);
  await docs.load(cx);
  assert.deepEqual(titles(), ["A third name", "A third name"]);
});

test("the sidebar hears which docs need you, newest first, and one marked done leaves at once", async () => {
  const files = { "later.md": "# A later question\n\nVerdict: needs you: yes or no.\n", ...DOCS };
  // The listing comes in any order, here oldest first.
  const exec = async () => ({
    code: 0,
    stdout: Object.entries(files)
      .map(([name, body], i) => `${NOW - i * 1000} ${body.length} ${PLANS}/${name}`)
      .reverse()
      .join("\n"),
    stderr: "",
  });
  const { draw, cx } = await open(files, { exec });
  const listed = () => host.state.shared["tc.docs.needs"].map((d) => [d.title, d.ask]);
  assert.deepEqual(listed(), [
    ["A later question", "Yes or no."],
    ["Pick a font", "Pick one of the two."],
  ]);

  markDone(draw, key("later.md"), cx);

  assert.deepEqual(
    listed().map(([title]) => title),
    ["Pick a font"],
  );
});

test("a doc opened from the sidebar shows in a tab of its own", async () => {
  await open(DOCS, { props: SIDEBAR, ...SESSION });
  host.command(`tc-docs.read=${PLANS}/asks.md`);
  await settle();

  assert.equal(saidNow["tc.docs.open"].path, `${PLANS}/asks.md`);
  assert.deepEqual(host.ran, [["tab.new", { mod: "tc-docs", name: "Docs" }]]);
});

test("a heading's button copies the doc's title, the section and the path, then says so for a moment", async () => {
  const { docs, draw, cx } = await open();
  docs.show(key("asks.md"), cx);
  const at = docs.doc().blocks.findIndex((b) => b.text === "Two"),
    id = `${key("asks.md")}|${at + 1}`;
  let copied = null,
    wake;
  const copy = {
    ...cx,
    write_to_clipboard: (words) => {
      copied = words;
    },
    sleep: () =>
      new Promise((resolve) => {
        wake = resolve;
      }),
  };
  copy.spawn = (fn) => {
    fn(copy);
  };
  const button = () => find(draw(), `link-${id}`);

  assert.equal(button(), null, "nothing is laid out for a heading the pointer was never on");
  find(draw(), `heading-${id}`).handlers.on_hover(true, cx);
  laysOut(draw(), "Two", cx);
  assert.equal(style(button(), "opacity"), 1);
  find(draw(), `heading-${id}`).handlers.on_hover(false, cx);
  assert.equal(style(button(), "opacity"), 0, "it fades out in its place");
  find(draw(), `heading-${id}`).handlers.on_hover(true, cx);

  click(button(), copy);
  assert.equal(copied, `Pick a font, section "Two": ${PLANS}/asks.md`);
  assert.equal(button().tip, "Copied");
  wake();
  await settle();
  assert.equal(button().tip, "Copy a link to this section");
});

test("code in a title or a heading keeps its quote marks, there and in the list of sections", async () => {
  const { docs, draw, cx } = await open({
    "a.md": '# "Say" `echo "hi"`\n\n## Set `"model"` in "it"\n\na\n\n## Two\n\nb\n\n## Three\n\nc\n',
  });
  docs.show(key("a.md"), cx);
  docs.width = 1490;
  docs.height = 900;
  const drawn = text(draw());
  assert.ok(drawn.includes('“Say” echo "hi"'), "the title");
  assert.equal(drawn.split('Set "model" in “it”').length - 1, 2, "the heading and its line in the list");
});
test("quote marks are drawn curly, and a copy of them, by Ctrl+C or the button, has the doc's own", async () => {
  const body = 'It\'s "quick" and `it\'s "code"`.';
  const files = { "a.md": `# Tom's "plan"\n\nVerdict: good, it's done.\n\n## Why\n\n${body}\n\nPlain.\n` },
    { docs, draw, cx } = await open(files);
  docs.show(key("a.md"), cx);
  docs.pane = { x: 0, y: 0 };
  docs.height = 900;
  const drawn = (words) => findAll(draw(), (e) => e.kind === "text_view" && e.arg.text.includes(words))[0];
  assert.ok(drawn("Tom’s “plan”"));
  const words = drawn("“quick”");
  assert.equal(text(words), 'It’s “quick” and `it\'s "code"`.');
  assert.equal(
    docs.doc().blocks.some((b) => b.text === body),
    true,
    "the doc itself is as it was",
  );
  let copied = null;
  const press = () =>
    find(draw(), "docs").handlers["on_action tc-copy-exact"](null, {
      ...cx,
      write_to_clipboard: (words) => {
        copied = words;
      },
    });
  const select = (el, words) => {
    const start = el.arg.text.indexOf(words);
    el.handlers.on_selection_change(
      words ? { text: words, range: { start, end: start + words.length }, position: { x: 200, y: 300 } } : null,
      cx,
    );
  };
  select(words, "“quick” and");
  press();
  assert.equal(copied, '"quick" and');
  click(quoted(draw()), { ...cx, write_to_clipboard: (words) => (copied = words) });
  assert.equal(copied, `"'quick' and" (${key("a.md")}, "Why")`);
  copied = null;
  docs.show(key("a.md"), cx);
  files["a.md"] += "\n## More\n\nAdded.\n";
  await docs.load(cx);
  press();
  assert.equal(copied, '"quick" and', "it's still selected after an agent saves the doc");
  files["a.md"] = files["a.md"].replace("quick", "slow");
  await docs.load(cx);
  copied = null;
  press();
  assert.equal(copied, null, "what was selected isn't there any more");
  select(words, "");
  select(drawn("Tom’s “plan”"), "Tom");
  select(drawn("Tom’s “plan”"), drawn("Tom’s “plan”").arg.text);
  files["a.md"] += "\nMore.\n";
  await docs.load(cx);
  press();
  assert.equal(copied, `Tom's "plan"`, "the title is as it was");
  select(drawn("Tom’s “plan”"), "");
  select(words, "");
  select(drawn("Plain."), "Plain");
  press();
  assert.equal(copied, "Plain", "with no such mark in it too");
  select(drawn("Plain."), "");
  copied = null;
  press();
  assert.equal(copied, null, "with nothing selected the clipboard stays as it is");
});

test("two prices leave find's marks and a copied quote mark where they are in the doc", async () => {
  const words = 'It\'s $5 and **$6** for a "quick" and "quick" fix.',
    { docs, draw, cx } = await open({ "a.md": `# A\n\n${words}\n` }, here);
  docs.show(key("a.md"), cx);
  docs.width = 1200;
  docs.height = 1000;
  docs.runCommand("find=fix", cx);
  const el = () => findAll(draw(), (n) => /fix\.$/.test(n.arg?.text ?? "") && n.handlers?.on_selection_change)[0],
    { text } = el().arg;
  assert.ok(text.includes("\\$5 and **\\$6**"), text);
  const [, [from, to]] = el().calls.find(([name]) => name === "highlight_range");
  assert.equal(text.slice(from, to), "fix");
  let copied = null;
  const start = text.lastIndexOf("“quick”");
  el().handlers.on_selection_change(
    { text: "“quick” fix", range: { start, end: start + 11 }, position: { x: 200, y: 300 } },
    cx,
  );
  find(draw(), "docs").handlers["on_action tc-copy-exact"](null, {
    ...cx,
    write_to_clipboard: (said) => (copied = said),
    propagate() {},
  });
  assert.equal(copied, '"quick" fix');
});

// The button by a selection, while it can be pressed: one on its way out is still drawn for a moment.
const quoted = (root, id = "copy-quote") => (find(root, "quote")?.handlers.on_hover ? find(root, id) : null);

test("pressing the button by a selection copies it though the press clears it, and then says so", async () => {
  const { docs, draw, cx } = await open({
    "a.md": "# Plan\n\nVerdict: good, done.\n\n## Why\n\nIt is quick.\n\nIt is small.\n",
  });
  let copied = null,
    wake;
  const copy = {
      ...cx,
      write_to_clipboard: (words) => {
        copied = words;
      },
      sleep: () =>
        new Promise((resolve) => {
          wake = resolve;
        }),
    },
    button = () => quoted(draw());
  copy.spawn = (fn) => {
    fn(copy);
  };
  docs.show(key("a.md"), cx);
  docs.pane = { x: 0, y: 0 };
  docs.height = 900;
  draw();
  const at = docs.doc().blocks.findIndex((b) => b.text === "It is quick.") + 1,
    select = (piece, words) =>
      docs.selects(docs.doc(), piece)(words && { text: words, position: { x: 200, y: 300 } }, cx);
  select(at, "quick");
  select(at + 1, "It");
  find(draw(), "quote").handlers.on_hover(true, cx);
  select(at, null);
  select(at + 1, null); // As Herdr does on the press.
  click(button(), copy);
  assert.equal(copied, `"quick It" (${key("a.md")}, "Why")`);
  assert.equal(button().tip, "Copied");
  wake();
  await settle();
  assert.equal(button(), null);
  select(at + 1, "small");
  click(button(), copy);
  assert.match(copied, /^"small" \(/, "the next selection starts afresh");
  select(at + 1, null);
  select(at, "quick");
  find(draw(), "quote").handlers.on_hover(true, cx);
  find(draw(), "quote").handlers.on_hover(false, cx);
  select(at, null);
  assert.equal(button(), null, "a press elsewhere clears it");
});

// ---- code blocks

const NAV_SESSION = {
  address: "t7",
  name: "nav",
  state: "live",
  status: "idle",
  report: { app: "claude-code" },
  cwd: "/work",
  created_ms: 1,
};
const CODE =
  "# Nav\n\nVerdict: good, done.\n\nRun this:\n\n```bash\npnpm dev\n```\n\nPaste this into the `nav` session:\n\n```text\nRead the plan and build slice 2, then tell me before you change anything in the settings page at all.\n```\n";
const blockId = (docs, n) =>
  `${docs.doc().key}|${
    docs
      .doc()
      .blocks.map((b, i) => (b.kind === "code" ? i : -1))
      .filter((i) => i >= 0)[n] + 1
  }`;

test("every block of code copies without its fences, and says so for a moment", async () => {
  const { docs, draw, cx } = await open({ "a.md": CODE });
  let copied = null,
    wake;
  const copy = {
    ...cx,
    write_to_clipboard: (words) => {
      copied = words;
    },
    sleep: () =>
      new Promise((resolve) => {
        wake = resolve;
      }),
  };
  copy.spawn = (fn) => {
    fn(copy);
  };
  docs.show(key("a.md"), cx);
  const button = () => find(draw(), `copy-${blockId(docs, 0)}`);
  click(button(), copy);
  assert.equal(copied, "pnpm dev");
  assert.equal(button().tip, "Copied");
  assert.equal(
    style(findAll(button(), (n) => n.kind === "svg").at(-1), "text_color"),
    theme().finished,
    "on the icon, since the button's own color changes under the pointer",
  );
  wake();
  await settle();
  assert.equal(button().tip, "Copy");
});

test("a block the line above hands to a running session opens it, and others don't offer to", async () => {
  const { docs, draw, cx } = await open({ "a.md": CODE }, { terminals: [NAV_SESSION] });
  docs.show(key("a.md"), cx);
  assert.equal(find(draw(), `type-${blockId(docs, 0)}`), null);
  assert.equal(text(find(draw(), `type-${blockId(docs, 1)}`)), "Type into Nav");
  host.state.terminals = [];
  assert.equal(find(draw(), `type-${blockId(docs, 1)}`), null, "its session has closed");
});

// ---- the one thing a doc asks for

const STEP = "# Two commits\n\nVerdict: needs you: say yes.\n\nType `yes` in the `nav` session.\n";

test("the Send bar is drawn in place of the page, and goes without an error", async () => {
  const { dress, lookOf } = await loadMod("../shared/look.js"),
    { docs, draw, cx } = await open(DOCS, {
      props: { part: "send", to: { name: "nav", address: "t7" }, said: "“yes”", overlay: "o1" },
      terminals: [NAV_SESSION],
    });
  assert.equal(
    style(find(draw(), "send-bar"), "border_color"),
    lookOf(dress(theme())).line,
    "in the look the rest of Docs has",
  );
  assert.match(text(draw()), /Typed “yes” into.*Nav.*Send/);
  docs.close(cx);
});

// A press just after a card opened doesn't count.
const aSecondOn = (t, act) => {
  const now = Date.now() + 1000,
    clock = t.mock.method(Date, "now", () => now);
  act();
  clock.mock.restore();
};
test("a doc's card on Home does what it does in Docs and names the session it goes to, and one question on HQ's board keeps Answer", async (t) => {
  const ONE =
      "# Menu\n\nVerdict: needs you: answer question 20.\n\n## 20. Which menu?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The grid.** Nicer.\n",
    LONG = `# Long\n\nVerdict: needs you: start it.\n\nPaste this into the \`nav\` session:\n\n\`\`\`text\n${"word ".repeat(500)}\n\`\`\`\n`;
  const { docs, draw, cx } = await open(
    { "a.md": STEP, "b.md": "# B\n\nVerdict: needs you: merge?\n", "c.md": ONE, "d.md": LONG },
    {
      terminals: [NAV_SESSION],
      shared: { "tc.docs.answers": { [key("c.md")]: { from: { address: "t7", name: "nav" }, said: {} } } },
    },
  );
  const { askOf, questionsIn } = await loadMod("tc-docs/questions.js"),
    named = (name) => docs.docs.find((doc) => doc.key === key(name));
  const item = (id, name, more) => ({
      id,
      kind: "doc",
      title: askOf(named(name)),
      doc: id,
      at: Date.now(),
      path: named(name).path,
      ...more,
    }),
    question = { kind: "question", number: "20", question: "20", asks: questionsIn(named("c.md"))[0].key };
  const items = [
    item("a", "a.md"),
    item("b", "b.md"),
    item("c", "c.md", question),
    item("board", "c.md", { ...question, onBoard: true }),
    item("d", "d.md"),
  ];
  docs.show("home", cx);
  // One card is open at a time, so each is there by itself.
  const alone = (id) => {
    host.state.shared["tc.home.needs"] = {
      at: Date.now(),
      open: 1,
      older: 0,
      quiet: null,
      items: items.filter((one) => one.id === id),
    };
    return text(find(draw(), `needs-${id}-go`));
  };
  assert.deepEqual(
    items.map(({ id }) => alone(id)),
    ["Go to Nav", "Open", "Send answer", "Answer", "Go to Nav"],
  );
  assert.equal(find(draw(), "needs-d-go").tip.length, 301, "a long prompt's tooltip ends");
  alone("a");
  assert.match(text(find(draw(), "needs-a-card")), /Types “yes” in Nav, unsent/);
  alone("c");
  assert.match(text(find(draw(), "needs-c-card")), /Sends Nav “A\. The list”/);
  alone("b");
  aSecondOn(t, () => click(find(draw(), "needs-b-go"), cx));
  assert.equal(docs.active, key("b.md"));
});

test("a card on Home sends nothing for a doc saved with another question since it was listed", async (t) => {
  const body = (id, title) =>
      `# Menu\n\nVerdict: needs you: answer question ${id}.\n\n## ${id}. ${title}\n\n- **a. Yes.** Recommended: it's quicker.\n- **b. No.** Nicer.\n`,
    sent = [],
    files = { "a.md": body(20, "Which menu?") };
  const { docs, draw, cx } = await open(files, {
    terminals: [NAV_SESSION],
    hc: async (args) => {
      sent.push(args);
      return { code: 0, stdout: "", stderr: "" };
    },
    shared: { "tc.docs.answers": { [key("a.md")]: { from: { address: "t7", name: "nav" }, said: {} } } },
  });
  const { askOf, questionsIn } = await loadMod("tc-docs/questions.js"),
    [doc] = docs.docs,
    more = { at: Date.now(), path: doc.path };
  const items = [
      {
        id: "q",
        kind: "question",
        number: "20",
        title: "Which menu?",
        question: "20",
        asks: questionsIn(doc)[0].key,
        ...more,
      },
      { id: "d", kind: "doc", title: askOf(doc), ...more },
    ],
    label = (id) => {
      const alone = items.filter((one) => one.id === id); // Only one card is open at a time.
      host.state.shared["tc.home.needs"] = { at: Date.now(), open: 1, older: 0, quiet: null, items: alone };
      return text(find(draw(), `needs-${id}-go`));
    };
  docs.show("home", cx);
  assert.deepEqual([label("d"), label("q")], ["Send answer", "Send answer"]);
  for (const [id, title] of [
    [20, "Push it to main?"],
    [21, "Which menu?"],
  ]) {
    files["a.md"] = body(id, title);
    await docs.load(cx);
    assert.deepEqual([label("d"), label("q")], ["Answer", "Answer"], title);
    aSecondOn(t, () => click(find(draw(), "needs-q-go"), cx));
    await settle();
    await settle();
  }
  assert.deepEqual(sent, []);
});

test("a card on Home that recommends one answer never sends another its doc recommends since", async () => {
  const body = (a, b) =>
      `# Menu\n\nVerdict: needs you: answer question 20.\n\n## 20. Which menu?\n\n- **a. The list.** ${a}It's quicker.\n- **b. The grid.** ${b}Nicer.\n`,
    files = { "a.md": body("Recommended: ", "") };
  const { docs, draw, cx } = await open(files, {
    terminals: [NAV_SESSION],
    shared: { "tc.docs.answers": { [key("a.md")]: { from: { address: "t7", name: "nav" }, said: {} } } },
  });
  const { questionsIn } = await loadMod("tc-docs/questions.js"),
    [doc] = docs.docs;
  host.state.shared["tc.home.needs"] = {
    at: Date.now(),
    open: 1,
    older: 0,
    quiet: null,
    items: [
      {
        id: "q",
        kind: "question",
        number: "20",
        title: "Which menu?",
        question: "20",
        asks: questionsIn(doc)[0].key,
        pick: "The list",
        why: "It's quicker.",
        at: Date.now(),
        path: doc.path,
      },
    ],
  };
  docs.show("home", cx);
  const label = () => text(find(draw(), "needs-q-go"));
  assert.match(text(find(draw(), "needs-q-card")), /Recommended: The list\. It's quicker/);
  assert.equal(label(), "Send answer");
  Object.assign(docs, { width: 500, height: 500 });
  assert.match(
    text(find(draw(), "needs-q-card")),
    /Recommended: The list\. It's quicker/,
    "in a short, narrow pane too",
  );
  files["a.md"] = body("", "Recommended: ");
  await docs.load(cx);
  assert.equal(label(), "Answer");
});

test("one question's recommended answer goes out from its card, and a note says where", async () => {
  const sent = [],
    notes = [];
  const { draw, cx } = await open(
    {
      "a.md":
        "# Menu\n\nVerdict: needs you: pick one.\n\n## 20. Which menu?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The grid.** Nicer.\n",
    },
    {
      terminals: [NAV_SESSION],
      shared: { "tc.docs.answers": { [key("a.md")]: { from: { address: "t7", name: "nav" }, said: {} } } },
      hc: async (args) => {
        sent.push(args);
        return { code: 0, stdout: "", stderr: "" };
      },
      notify: (note) => notes.push(note),
    },
  );
  const button = find(draw(), `act-${key("a.md")}`);
  assert.equal(text(button), "Send answer");
  click(button, cx);
  await settle();
  await settle();
  assert.deepEqual(
    sent.map(([verb, to, words]) => [verb, to, words.split("\n")[0]]),
    [["send", "t7", "20a"]],
  );
  assert.equal(notes[0].title, "Sent to Nav");
});

test("a card's one-click answer sends nothing when what it was drawn from has changed, and opens its doc instead", async () => {
  const BODY =
      "# Menu\n\nVerdict: needs you: pick one.\n\n## 20. Which menu?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The grid.** Nicer.\n",
    KEY = key("a.md");
  const kept = (change) => {
    const all = host.state.shared["tc.docs.answers"];
    host.state.shared["tc.docs.answers"] = { ...all, [KEY]: { ...all[KEY], ...change } };
  };
  const q = async (docs) =>
    (await loadMod("tc-docs/questions.js")).questionsIn(docs.docs.find((doc) => doc.key === KEY))[0].key;
  for (const [name, change] of Object.entries({
    "another page picked b": async (docs) => kept({ said: { [await q(docs)]: { pick: "b" } } }),
    "a note was written": async (docs) => kept({ said: { [await q(docs)]: { note: "Neither." } } }),
    "a note is still under the doc's older words": () =>
      kept({ said: { old: { note: "Neither.", asked: { id: "20", title: "Which menu?" } } } }),
    "another session asks now": () => kept({ from: { address: "t8", name: "menu" } }),
    "its session closed": () => {
      host.state.terminals = [];
    },
    "the doc asks something else": async (docs, cx, files) => {
      files["a.md"] = BODY.replace("Which menu?", "Which menu goes?");
      await docs.load(cx);
    },
  })) {
    const sent = [],
      notes = [],
      copied = [],
      files = { "a.md": BODY };
    const { docs, draw, cx } = await open(files, {
      terminals: [NAV_SESSION, { ...NAV_SESSION, address: "t8", name: "menu" }],
      shared: { "tc.docs.answers": { [KEY]: { from: { address: "t7", name: "nav" }, said: {} } } },
      hc: async (args) => {
        sent.push(args);
        return { code: 0, stdout: "", stderr: "" };
      },
      notify: (note) => notes.push(note),
    });
    cx.write_to_clipboard = (words) => copied.push(words);
    const button = find(draw(), `act-${KEY}`);
    await change(docs, cx, files);
    click(button, cx);
    await settle();
    await settle();
    assert.deepEqual([sent, notes, copied], [[], [], []], name);
    assert.equal(docs.active, KEY, name);
  }
});

test("a card's one-click answer leaves a comment still being written", async () => {
  const sent = [],
    comment = { id: "c1", on: { kind: "text", text: "The list.", section: "", index: 0 }, text: "Half a thou" };
  const { draw, cx } = await open(
    {
      "a.md":
        "# Menu\n\nVerdict: needs you: pick one.\n\n## 20. Which menu?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The grid.** Nicer.\n",
    },
    {
      terminals: [NAV_SESSION],
      shared: {
        "tc.docs.comments": { [key("a.md")]: { list: [], drafts: [comment] } },
        "tc.docs.answers": { [key("a.md")]: { from: { address: "t7", name: "nav" }, said: {} } },
      },
      hc: async (args) => {
        sent.push(args);
        return { code: 0, stdout: "", stderr: "" };
      },
    },
  );
  click(find(draw(), `act-${key("a.md")}`), cx);
  await settle();
  await settle();
  assert.equal(sent.length, 1);
  assert.doesNotMatch(sent[0][2], /Half a thou/);
  assert.deepEqual(host.state.shared["tc.docs.comments"][key("a.md")].drafts, [comment]);
});

test("the doc on screen and its section can be looked up, once the scrolling rests", async () => {
  const { docs, draw, cx } = await open();
  const here = () => {
    const { path, section } = host.state.shared["tc.docs.here"] ?? {};
    return [path?.split("/").at(-1), section];
  };
  const tick = () => {
      for (const fn of cx.ticks) fn(cx);
    },
    rest = () => {
      for (let i = 0; i < 6; i++) tick();
    };
  docs.show(key("asks.md"), cx);
  docs.arrivesUntil = 0; // The page is in.
  draw();
  rest();
  assert.deepEqual(here(), [undefined, undefined], "where its sections are isn't known yet");
  // Each piece is 100 tall, so the second heading is 400 down.
  for (const name of ["asks.md", "report.md"]) for (let i = 0; i < 12; i++) docs.heights.set(`${key(name)}|${i}`, 100);
  rest();
  assert.deepEqual(here(), ["asks.md", "One"]);

  docs.scrolls.get(key("asks.md")).y = 420;
  draw();
  tick();
  tick();
  assert.deepEqual(here(), ["asks.md", "One"], "still on the way there");
  rest();
  assert.deepEqual(here(), ["asks.md", "Two"]);

  docs.show(key("report.md"), cx);
  docs.arrivesUntil = 0;
  rest();
  assert.deepEqual(here(), ["asks.md", "Two"], "a page that isn't drawn isn't on screen");
  draw();
  rest();
  assert.deepEqual(here(), ["report.md", null]);
});

test("a long doc drawn when there's no time keeps what's on screen, and the rest holds its place", async () => {
  const body = Array.from({ length: 40 }, (_v, i) => `Line ${i + 1}.`).join("\n\n"),
    { docs, draw, cx } = await open({ "a.md": `# Long\n\nVerdict: good, done.\n\n${body}\n` });
  docs.show(key("a.md"), cx);
  draw();
  const k = docs.doc().key,
    scroll = docs.scrolls.get(k),
    has = (n) => says(draw(), `Line ${n}.`),
    gap = (i) => find(draw(), `gap-${k}|${i}`);
  [null, ...docs.doc().blocks].forEach((_b, i) => docs.heights.set(`${k}|${i}`, 100 + i));
  scroll.viewport_size = () => ({ width: 1000, height: 400 });
  docs.held = null;
  docs.pieces.ahead = 0.5;
  docs.pieces.enough = 0;
  assert.deepEqual([has(1), has(3), has(20), has(40)], [true, true, false, false]);
  const from = findAll(draw(), (n) => /^gap-/.test(n.elementId ?? ""))[0],
    first = Number(from.elementId.split("|").at(-1)),
    tops = docs.tops(docs.doc());
  assert.equal(style(from, "h"), tops.at(-1) - tops[first], "as tall as all it stands for");
  scroll.offset = () => ({ x: 0, y: docs.tops(docs.doc())[20] });
  assert.ok(docs.pieces.near(scroll.offset().y));
  assert.deepEqual([has(1), has(20), gap(20)], [false, true, null]);
  docs.pieces.ahead = Infinity;
  assert.deepEqual([has(1), has(40), gap(1)], [true, true, null], "with time, all of it");
});

test("a draw of the page that was cut off is tried again", async () => {
  const { docs, cx } = await open();
  const waits = [];
  let redrawn = 0;
  const own = {
    ...cx,
    notify() {
      redrawn++;
    },
    timer: { ...cx.timer, after: (_ms, fn) => waits.push(fn) },
  };
  docs.motion.looking = false;
  docs.draw = () => {
    throw new Error("interrupted");
  };
  assert.throws(() => docs.render(own));
  waits.shift()(own);
  assert.equal(redrawn, 1);
});

// ---- the TL;DR in the top card

const pointsOf = (draw) => findAll(find(draw(), "tldr") ?? {}, (n) => n.arg?.text !== undefined).map((n) => n.arg.text);

test("a question right under a TL;DR's heading can still be answered", async () => {
  const { docs, draw, cx } = await open({
    "a.md":
      "# A\n\nVerdict: needs you: pick one\n\n## TL;DR\n\n- It works.\n\n**1. Which color?**\n\n- **1a. Red.** Recommended: it's warm.\n- **1b. Blue.** Cold.\n",
  });
  docs.show(key("a.md"), cx);
  assert.deepEqual(pointsOf(draw), ["It works."], "the first is the result, with no mark of a list");
  const [q] = docs.asks;
  assert.ok(find(draw(), `choice-${q.key}-a`) && find(draw(), `choice-${q.key}-b`));
});

// A doc in a real folder, so what it links to can be there or not. `press` follows a link, and `said` is what it says it did.
async function linked(files = DOCS) {
  const root = tempFolder("docs-links-").replace(/\\/g, "/");
  mkdirSync(`${root}/docs/task`, { recursive: true });
  mkdirSync(`${root}/away`);
  for (const [name, body] of [
    ["docs/task/near.png", "p"],
    ["docs/task/two words.png", "p"],
    ["away/far.JPG", "p"],
    ["docs/task/data.csv", "a"],
    ["docs/task/100%.txt", "a"],
    ["docs/task/cafe\u0301.csv", "a"],
  ])
    writeFileSync(`${root}/${name}`, body);
  mkdirSync(`${root}/app/docs-images`, { recursive: true });
  const opened = await open(files, { ...here, appHome: `${root}/app` }),
    { docs, draw, cx } = opened,
    copied = [];
  docs.show(key(Object.keys(files)[0]), cx);
  Object.assign(docs, { width: 1000, height: 800 });
  // A click's own cx is spent once the click is over, as Herdr has it; what it starts gets another.
  let spent = false,
    goesOn = false;
  Object.assign(cx, { write_to_clipboard: (words) => copied.push(words), timer: { every() {}, after() {} } });
  const clicked = {
    ...cx,
    write_to_clipboard: (words) => {
      if (spent) throw new Error("the cx is spent");
      copied.push(words);
    },
    spawn: (run) => {
      goesOn = true;
      run(cx);
    },
  };
  const doc = { ...docs.doc(), path: `${root}/docs/task/plan.md` };
  const press = async (url) => {
    docs.closeImage();
    docs.said.leave();
    copied.length = 0;
    spent = goesOn = false;
    docs.openLink(url, doc)(clicked);
    spent = true;
    if (goesOn) await until(() => docs.zoomed || docs.said.now); // One with nowhere to go is over at once.
  };
  return {
    ...opened,
    root,
    doc,
    copied,
    press,
    said: () => {
      const el = find(draw(), "said");
      return el && text(el);
    },
  };
}

test("a link to a picture opens it enlarged, wherever its file is", async () => {
  const { docs, root, press, copied, said } = await linked();
  for (const [url, file] of [
    ["near.png", "docs/task/near.png"],
    ["two%20words.png", "docs/task/two words.png"],
    ["two words.png", "docs/task/two words.png"],
    ["../../away/far.JPG", "away/far.JPG"],
    [`file:///${root.replace(/^\//, "")}/away/far.JPG`, "away/far.JPG"],
  ]) {
    await press(url);
    assert.equal(docs.enlargedOf(docs.zoomed)?.file, `${root}/${file}`, url);
    assert.deepEqual([docs.zoomed.alt, copied, said()], [file.split("/").at(-1), [], null]);
  }
});

test("a picture asked for by its path opens with a # or a % in it, and a link to a line of a doc in the list goes there", async () => {
  const { docs, doc } = await linked(),
    asked = [];
  docs.openFile = (url) => asked.push(partsOf(url).path);
  const { partsOf } = await loadMod("../shared/open-file.js"),
    { resolvePath } = await loadMod("../shared/markdown.js");
  docs.takes({ picture: "C:/C#/100%25.png", stays: true }, { notify() {} });
  assert.equal(resolvePath(asked[0], ""), "C:/C#/100%25.png");

  for (const [end, line, section] of [
    ["#L3", 3, null],
    ["#steps", null, "#steps"],
  ]) {
    docs.openLink(`${docs.docs[0].path}${end}`, doc)({ notify() {}, spawn() {} });
    assert.deepEqual([docs.arriving.line, docs.arriving.section], [line, section]);
  }
});

test("a link to any other file opens it in Files, and one to nothing says that", async () => {
  const { docs, doc, root, press, copied, said } = await linked(),
    shown = () => {
      const { root: folder, path, line } = host.state.shared["tc-files.open"] ?? {};
      delete host.state.shared["tc-files.open"];
      return folder ? [`${folder}/${path}`, line] : null;
    },
    opens = async (url) => {
      const pressed = press(url);
      await until(() => host.state.shared["tc-files.open"]);
      docs.said.now = { words: null }; // It says nothing, so the press would wait for words.
      await pressed;
      docs.said.now = null;
      return shown();
    };
  for (const [url, file, line = null] of [
    ["data.csv", "docs/task/data.csv"],
    ["data.csv:3", "docs/task/data.csv", 3],
    ["100%.txt", "docs/task/100%.txt"],
    ["caf\u00e9.csv", "docs/task/caf\u00e9.csv"], // An accent the disk writes the other way.
  ])
    assert.deepEqual([await opens(url), copied], [[`${root}/${file}`, line], []], url);
  for (const url of ["gone.png", "gone.csv", "nowhere/near.png"]) {
    await press(url);
    assert.deepEqual([copied, docs.zoomed, said()], [[], null, `Couldn't find ${url.split("/").at(-1)}`]);
  }
  await press("../gone/plan.md");
  assert.equal(said(), "Couldn't find gone/plan.md", "most docs are called plan.md, so its folder says which");
  docs.openLink(
    `#${doc.title
      .toLowerCase()
      .replace(/[^a-z0-9 -]/g, "")
      .replace(/ /g, "-")}`,
    doc,
  )({ notify() {}, spawn() {} });
  assert.equal(docs.said.now?.words, "Couldn't find gone/plan.md", "its own title is the top, so nothing new is said");
  await press("#nowhere");
  assert.deepEqual([copied, said()], [[], "Couldn't find that section"]);
  await press("");
  assert.deepEqual([copied, docs.zoomed, said()], [[], null, null], "a link with no address");
  for (const url of ["//host/share/near.png", "file://host/share/near.png"]) {
    await press(url);
    assert.deepEqual(
      [copied, docs.zoomed, said()],
      [["//host/share/near.png"], null, "Copied the path to near.png"],
      "a share's host isn't asked",
    );
  }
  await press("mailto:someone@example.com");
  assert.deepEqual([copied, said()], [["someone@example.com"], "Copied the address"]);
});

// Why a doc is there, and what changed in it, as its session writes them between the verdict and the summary.
const WHY = '**Why you have this:** you said "people drop off".',
  topped = (says, rest = "a") =>
    `# One page\n\nVerdict: needs you: pick one.\n\n${says}\n\n## TL;DR\n\n- One page.\n\n## The order\n\n${rest}\n\n### Fields\n\nb\n\n## The total\n\nc\n`;
const topLine = (page, id = "top-line") => {
  const line = find(page.draw(), id);
  return line && text(line);
};
// What's under the result, as its label without the time and the words of each row.
const updates = (page) => {
  const all = find(page.draw(), "updates");
  if (!all) return null;
  const rows = findAll(all, ({ elementId: id }) => /^update-\d+$/.test(id ?? ""));
  return {
    label: text(find(all, "updates-label")).replace(/ at .*$/, ""),
    rows: rows.map((row) => text(row).replace(/^(?:\d+:\d\d[ap]m|Yesterday)/, "")),
  };
};
const sinceRead = (page) => {
  const { label, rows } = updates(page);
  return label === "New since you read it" ? rows.join(" ") : undefined;
};

test("a mostly rewritten doc hides what changed until the count in its bar shows it, in a narrow panel too", async () => {
  const page = await reread(
      "new.md",
      topped(WHY),
      `# One page\n\nVerdict: good.\n\n${WHY}\n\n## Another\n\n${"All of this is other words. ".repeat(20)}\n\n## And one more\n\n${"So is this. ".repeat(20)}\n`,
    ),
    button = () => find(page.draw(), "highlights"),
    counts = () => text(find(page.draw(), "changed-words")),
    shows = () => page.docs.highlighted(page.docs.doc());
  assert.deepEqual(
    updates(page),
    {
      label: "Mostly rewritten since you read it",
      rows: ["New: [Another](#another), [And one more](#and-one-more). Taken out: ~~The order~~, ~~The total~~."],
    },
    "the line says so, and which parts are new and gone",
  );
  for (const width of [1200, 380]) {
    page.docs.width = width;
    assert.match(counts(), /^\d+ changes?$/);
    assert.equal(shows(), false);
    click(button(), page.cx);
    assert.equal(shows(), true);
    click(button(), page.cx);
    assert.equal(shows(), false);
  }
});

test("what changed says since when until you've read it, and why you have the doc stays under it", async () => {
  const page = await reread(
    "one.md",
    topped(WHY),
    topped(`${WHY}\n\n**What changed:** the card comes last in [the order](#the-order).`, "a, then the card"),
  );
  assert.equal(
    sinceRead(page),
    "The card comes last in [the order](#the-order)",
    "the section it links to isn't named again",
  );
  click(find(inMenu(page), "read-mark"), page.cx);
  page.docs.close(key("one.md"), page.cx);
  page.docs.show(key("one.md"), page.cx);
  assert.deepEqual(
    updates(page),
    { label: "Latest updates", rows: ["The card comes last in [the order](#the-order)"] },
    "read again",
  );
  assert.match(topLine(page, "top-why"), /^\*\*Why you have this:\*\* you said “people drop off”\.$/);
});

test("a doc that says why under Where it stands still names the sections that changed since you read it", async () => {
  const doc = (order) =>
      `# Two\n\nVerdict: good.\n\n## Where it stands\n\nIt's live.\n\n${WHY}\n\n## The order\n\n${order}\n\n## The total\n\nc\n`,
    page = await reread("in-page.md", doc("a"), doc("a, then the card"));
  assert.equal(sinceRead(page), "[The order](#the-order) changed.");
});

test("what changed never names the heading over the summary, which isn't on the page", async () => {
  const doc = (live, order = "a", more = "") =>
      `# Two\n\nVerdict: good.\n\n## Where it stands\n\nIt's live${live}.\n\n${WHY}\n\n${more}## The order\n\n${order}\n\n${"The same words stay here. ".repeat(10)}\n`,
    says = async (...now) => sinceRead(await reread("over.md", doc(""), doc(...now)));
  assert.equal(await says(" on a Mac"), "The summary changed.");
  assert.equal(await says(" on a Mac", "a, then the card"), "[The order](#the-order) changed.");
  assert.equal(await says("", "a", "One more thing.\n\n"), "The start of it changed.");
  const long = (words) => `${words} `.repeat(40),
    page = await reread(
      "new.md",
      `# Two\n\n## The old part\n\n${long("Some old words.")}\n`,
      `# Two\n\n## Where it stands\n\nIt's live.\n\n## Another\n\n${long("Nothing like that.")}\n`,
    );
  assert.match(topLine(page), /New: \[Another\]\(#another\)\. Taken out/);
});

test("every doc opens with its result, then what's new, what it asks of you, and why you have it", async () => {
  const { docs, draw, cx } = await open({
      "list.md": topped(WHY),
      "stands.md": `# Two\n\nVerdict: needs you: pick one.\n\n**What changed:** the total.\n\n## Where it stands\n\nIt's live.\n\n${WHY}\n\nMore of it.\n`,
      "only.md": "# Three\n\nVerdict: good, it's live since noon.\n",
      "bare.md": "# Four\n\nVerdict: good, nothing for you: with HQ\n",
      "other.md": "# Five\n\n## The order\n\nIt opens with a section.\n",
    }),
    top = (name) => {
      docs.show(key(name), cx);
      const card = find(draw(), "top-card");
      return card && text(card);
    };
  assert.match(top("list.md"), /^One page\.Needs you.*Pick one\..*Why you have this/s);
  assert.match(top("stands.md"), /^It’s live\.Latest updates.*The totalNeeds you.*Pick one\..*Why you have this/s);
  assert.equal(text(draw()).match(/Why you have this/g).length, 1, "nothing shows twice");
  assert.match(text(draw()), /More of it\./, "the rest is right under it");
  assert.match(top("only.md"), /^It’s live since noon\.$/, "the verdict is the result where nothing else says it");
  assert.equal(top("bare.md"), null, "nothing to say, so nothing shows");
  assert.equal(top("other.md"), null);
});

test("what changed in a doc comes right after its result", async () => {
  const page = await reread("one.md", topped(WHY), topped(`${WHY}\n\n**What changed:** the total.`, "other")),
    drawn = text(find(page.draw(), "top-card"));
  assert.match(drawn, /^One page\.New since you read it.*The total\[The order.* also changed\.Needs you/s);
});

test("a link in a doc's top line that leads nowhere has the wavy line, as one on the page has", async () => {
  const page = await reread("one.md", topped(WHY), topped("**Why you have this:** it's in [the plan](nowhere.md)."));
  click(find(inMenu(page), "read-mark"), page.cx);
  page.docs.close(key("one.md"), page.cx);
  page.docs.show(key("one.md"), page.cx);
  assert.match(topLine(page, "top-why"), /the plan/);
  assert.equal(find(page.draw(), `why-${key("one.md")}-dead`), null);
  page.docs.dead.of = () => new Set(["nowhere.md"]);
  assert.ok(find(page.draw(), `why-${key("one.md")}-dead`));
});

// The page after a reload: another copy starts while the last one's boxes can still be read, and is drawn until what was
// being typed is back in its box.
async function reloaded() {
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null; // A test's copies share the build that says so.
  const next = await page(),
    waits = [];
  next.cx.timer.after = (_ms, fn) => waits.push(fn);
  for (let i = 0; i < 4; i++) {
    next.draw();
    await settle();
    for (const fn of waits.splice(0)) fn(next.cx);
  }
  return next;
}
const ONE_PAGE = { focused: { pane: "p1", tab: "tab1" }, panes: [{ pane: "p1", mod: "tc-docs", tab: "tab1" }] };
const typeIn = (input, words, cx) => {
  input.listeners.focus({}, cx);
  input.set_value(words);
  input.set_selected_range({ start: 2, end: 2 });
  input.listeners.change({}, cx);
};

test("a note, a comment or a search being typed goes on after a reload, in the same doc or list", async () => {
  const files = {
    "asks.md":
      "# Pick a font\n\nVerdict: needs you: question 1\n\n## 1. Which font?\n\n- **a. The old one:** it reads well.\n- **b. The new one:** it's wider.\n\nMore text.\n",
    "report.md": DOCS["report.md"],
  };
  const note = ({ docs }) => [...docs.answers.notes.values()][0]?.input;
  const boxes = {
    note: {
      open: ({ docs, cx }) => docs.show(key("asks.md"), cx),
      box: note,
      says: ({ docs }) =>
        Object.values(host.state.shared["tc.docs.answers"][key("asks.md")].said)[0].note === "half a word",
    },
    comment: {
      open: ({ docs, cx }) => {
        docs.show(key("report.md"), cx);
        docs.comments.open(docs.doc(), 1);
      },
      box: ({ docs }) => docs.comments.input,
      says: ({ docs }) =>
        docs.comments.box.text === "half a word" && placeOf(docs.doc(), docs.comments.box.on).index === 1,
    },
    find: {
      open: ({ docs, cx }) => {
        docs.show(key("report.md"), cx);
        docs.openFind();
      },
      box: ({ docs }) => docs.search.input,
      says: ({ docs }) => docs.search.open && docs.search.words === "half a word",
    },
    list: {
      open: ({ docs, cx }) => docs.show(null, cx),
      box: ({ docs }) => docs.find,
      says: ({ docs }) => docs.query === "half a word",
    },
  };
  for (const [name, { open: opens, box, says }] of Object.entries(boxes)) {
    const was = await open(files, ONE_PAGE);
    opens(was);
    const at = was.docs.here();
    typeIn(box(was), "half a word", was.cx);

    const other = at === key("asks.md") ? null : key("asks.md"),
      beside = await page();
    beside.docs.at = "tab2";
    beside.docs.show(other, beside.cx); // Another tab turned to something else since.
    const now = await reloaded();
    assert.equal(now.docs.here(), at, `${name}: the same page`);
    assert.equal(box(now).value(), "half a word", name);
    assert.deepEqual(box(now).selected_range(), { start: 2, end: 2 }, `${name}: the caret`);
    assert.equal(InputState.focused, box(now), `${name}: the keyboard`);
    assert.ok(says(now), `${name}: and the page knows`);
    assert.equal(now.docs.wasTyping, null, `${name}: once`);

    box(now).listeners.blur({}, now.cx);
    assert.equal(globalThis[Symbol.for("tc.typing")]["tc-docs"].box, null, `${name}: not once it was left`);
  }
});

test("a search opened on the list with nothing typed yet stays open through a reload", async () => {
  const was = await open(DOCS, ONE_PAGE);
  was.docs.show(null, was.cx);
  click(find(was.draw(), "find-open"), was.cx);
  was.docs.find.listeners.focus({}, was.cx);
  const now = await reloaded();
  assert.equal(InputState.focused, now.docs.find);
  assert.ok(find(now.draw(), "find"), "it's drawn, since a box that isn't gets no letters");
  now.docs.find.listeners.focus({}, now.cx);
  now.docs.find.listeners.blur({}, now.cx);
  assert.ok(find(now.draw(), "find-open"), "and folds once it's left");
});

// A note half typed in the doc that asks, with its page.
async function halfTyped(state = {}) {
  const files = {
    "asks.md":
      "# Pick a font\n\nVerdict: needs you: question 1\n\n## 1. Which font?\n\n- **a. The old one:** it reads well.\n- **b. The new one:** it's wider.\n",
  };
  const was = await open(files, { ...ONE_PAGE, ...state });
  was.docs.show(key("asks.md"), was.cx);
  const [note] = was.docs.answers.notes.values();
  typeIn(note.input, "half a word", was.cx);
  return { was, note, said: () => Object.values(host.state.shared["tc.docs.answers"][key("asks.md")].said)[0] };
}

// A page as Herdr starts, left on asks.md with the report open too, whose list doesn't come until `list` is called.
async function starting(shows = {}, want = null) {
  const come = [],
    kept = Object.keys(DOCS).map((name) => ({ path: `${PLANS}/${name}`, title: name, at: NOW })),
    state = { ...ONE_PAGE, shared: { "tc.docs.list": kept, ...shows } },
    was = await open(DOCS, state),
    { exec } = host.state;
  was.docs.show(key("report.md"), was.cx);
  was.docs.show(key("asks.md"), was.cx);
  host.state.exec = async (...args) => {
    await new Promise((done) => come.push(done));
    return exec(...args);
  };
  // The list from the page before is there for the next in these tests, where Herdr has just started.
  const now = await page();
  now.docs.docs = null;
  if (want) saidNow["tc.docs.open"] = want;
  now.cx.spawn((cx) => now.docs.readEarly(cx));
  await settle();
  const list = async () => {
    for (const go of come.splice(0)) go();
    for (let i = 0; i < 4; i++) await settle();
  };
  return { ...now, list };
}

test("a page left on a doc shows it before the rest is listed", async () => {
  const { docs, draw, list } = await starting();
  assert.equal(docs.docs, null);
  assert.equal(docs.doc()?.title, "Pick a font");
  assert.match(text(draw()), /Pick a font/);

  const { blocks } = docs.doc();
  await list();
  assert.equal(docs.docs.length, 2);
  assert.equal(docs.doc().blocks, blocks, "the same doc, so nothing on it is drawn anew");
});

test("a doc isn't shown early in a tab that was left on another page", async () => {
  const { docs, list } = await starting({ "tc.docs.shows": { tab1: "home" } });
  assert.equal(docs.doc(), null);
  await list();
  assert.equal(docs.docs.length, 2);
});

test("a page's row keeps its tabs until the docs are read, with what it knew of each, and still says where you went meanwhile", async () => {
  const { docs, cx, draw, list } = await starting(),
    row = () => saidOf("tc.docs.bar").p1,
    on = () => row().docs.map((tab) => [tab.key, tab.on, tab.asks]),
    [first, second] = docs.open,
    asks = { key: first, name: "First", title: "First", on: docs.active === first, unsent: 2, asks: true },
    [early] = docs.early;
  draw();
  globalThis.tcKept.facts.clear();
  host.state.shared["tc.docs.bar"] = { p1: { page: "docs", docs: [asks], tools: { find: true } } };
  docs.early = null; // The page learns its tab, and its row is due, before that doc is read.
  for (const read of [null, [early]]) {
    docs.early = read;
    docs.sayBar();
    assert.deepEqual(on(), [
      [first, docs.active === first, true],
      [second, docs.active === second, false],
    ]);
    assert.deepEqual([row().tools, row().docs[0].unsent], [{ find: true }, 2]);
  }
  docs.error = "busy";
  docs.sayBar();
  assert.equal(row().reading, false, "a read that failed holds back no tab that was closed meanwhile");
  docs.error = null;
  docs.show("home", cx);
  docs.sayBar();
  assert.deepEqual([row().page, row().reading], ["home", true]);
  assert.deepEqual(on(), [
    [first, false, true],
    [second, false, false],
  ]);
  await list();
  docs.sayBar();
  assert.equal(row().docs[0].unsent, 0, "and then what they are now");
});

test("a page opened for another doc waits for it, and doesn't show the one it was left on", async () => {
  const want = { path: `${PLANS}/report.md`, pane: "p1", at: Date.now() };
  const { docs, cx, list } = await starting({}, want);
  assert.equal(docs.doc(), null);
  await list();
  docs.takeHandoff(cx);
  assert.equal(docs.doc()?.title, "The report");
});

test("marking a doc done before the others are read leaves what needs you as it was", async () => {
  const { docs } = await open(),
    [doc] = docs.docs,
    needs = [{ path: "x" }, { path: "y" }];
  host.state.shared["tc.docs.needs"] = needs;
  const { setDone } = await loadMod("tc-docs/store.js"); // One that has read nothing yet.
  setDone(doc, true);
  assert.deepEqual(host.state.shared["tc.docs.needs"], needs);
});

test("a page left for another while Docs is still loading after a reload stays left, and the words are kept", async () => {
  const { said } = await halfTyped(),
    { readTextFile } = host.state;
  let come;
  host.state.exec = (
    (exec) =>
    async (...args) => {
      await new Promise((done) => {
        come = done;
      });
      return exec(...args);
    }
  )(host.state.exec);
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null;
  const next = await page(),
    waits = [];
  next.cx.timer.after = (_ms, fn) => waits.push(fn);
  next.docs.docs = null;
  next.docs.wasTyping.input.set_value("half a word more");
  next.docs.wasTyping.input.listeners.blur({}, next.cx);
  next.docs.show("home", next.cx);
  come();
  for (let i = 0; i < 4; i++) {
    await settle();
    next.draw();
    for (const fn of waits.splice(0)) fn(next.cx);
  }
  assert.equal(next.docs.here(), "home");
  assert.equal(said().note, "half a word more");
  assert.equal(next.docs.wasTyping, null);
});

test("a note that went while Docs was reloaded doesn't come back", async () => {
  const { said } = await halfTyped();
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null;
  const answers = globalThis[Symbol.for("tc.typing")]["tc-docs"].box,
    { what } = answers;
  answers.what = () => {
    const was = what();
    const all = host.state.shared["tc.docs.answers"];
    const [[id, one]] = Object.entries(all[key("asks.md")].said);
    host.state.shared["tc.docs.answers"] = {
      ...all,
      [key("asks.md")]: { ...all[key("asks.md")], said: { [id]: { ...one, note: "" } } },
    };
    return was;
  };
  const next = await reloaded(),
    [note] = next.docs.answers.notes.values();
  next.docs.answers.keepNotes(next.docs.doc());
  assert.deepEqual([note.input.value(), said().note], ["", ""]);
});

test("the box that stands in after a reload goes when what it waits for never comes", async () => {
  const waited = async (next) => {
    const waits = [];
    next.cx.timer.after = (_ms, fn) => waits.push(fn);
    const run = async () => {
      for (let i = 0; i < 4; i++) {
        for (const tick of next.cx.ticks) tick(next.cx);
        next.draw();
        await settle();
        for (const fn of waits.splice(0)) fn(next.cx);
      }
    };
    await run();
    assert.ok(next.docs.wasTyping, "it's still waited for");
    next.docs.wasTyping.left.at -= 60_000;
    await run();
    assert.equal(next.docs.wasTyping, null);
  };
  await halfTyped();
  host.state.exec = async () => {
    throw new Error("no shell");
  };
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null;
  const next = await page();
  next.docs.docs = null;
  next.docs.error = "no shell";
  await waited(next);

  const { docs, cx } = await open(DOCS, ONE_PAGE);
  docs.show("activity", cx);
  typeIn(docs.activity.box, "nav", cx); // Its log is empty, as when it can't be read.
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null;
  await waited(await page());
});

// The Docs tab beside a terminal's, with the clock and both tabs acting as Herdr's do. `go` brings one to the front.
async function behind(more = {}) {
  const w = await tabbed({ ...DOCS, "notes.md": "# Release notes\n\nText.\n", ...more }, [
      { id: "tab1", name: "Docs", named: true, active: true },
      { id: "tab2", name: "2" },
    ]),
    [{ page, cx }] = w.pages;
  host.state.panes[1] = { pane: "p2", terminal: "t9", tab: "tab2" };
  w.pages.pop();
  const { tabFace } = await loadMod("../shared/tab.js"),
    { openDoc } = await loadMod("../shared/open-page.js");
  const turn = () => {
      page.comeBack();
      page.takeHandoff(cx);
    },
    face = () => {
      const { name, state } = tabFace(w.tabs[0], host.state.panes, new Map());
      return [name, state];
    };
  const go = (i) => {
    w.tabs.forEach((tab, n) => {
      tab.active = n === i;
    });
    host.state.focused = { tab: w.tabs[i].id, pane: `p${i + 1}` };
  };
  w.tick(4);
  page.settled = true;
  // As the store listed them, so each has the time it asked at.
  const listed = host.state.shared["tc.docs.needs"],
    needs = (...names) => {
      host.state.shared["tc.docs.needs"] = names.map((name) => {
        const doc = listed.find((one) => one.path.endsWith(`/${name}`));
        assert.ok(doc, name);
        return doc;
      });
    };
  needs();
  page.show(key("notes.md"), cx);
  page.arrivesUntil = 0; // It's in, and says so.
  page.comeBack();
  page.past = [];
  return { page, cx, turn, face, go, needs, openDoc };
}

test("a doc that begins to ask while Docs is behind another tab is the one you land on, with what you were reading a Back away", async () => {
  const { page, cx, turn, face, go, needs } = await behind();
  assert.deepEqual(face(), ["Release notes", null]);
  go(1);
  turn();
  needs("asks.md");
  assert.deepEqual(face(), ["Pick a font", "blocked"]);
  assert.equal(page.active, key("notes.md"), "nothing turns out of sight");
  go(0);
  turn();
  assert.equal(page.active, key("asks.md"));
  assert.deepEqual(face(), ["Pick a font", "blocked"], "looking at it doesn't take the mark away");
  page.go("back", cx);
  turn();
  assert.deepEqual([page.active, face()], [key("notes.md"), ["Release notes", null]]);
  saidNow["tc.docs.open"].at -= 5000; // Well after that turn, which the page waits out.
  go(1);
  turn();
  needs("asks.md");
  assert.deepEqual(face(), ["Release notes", null], "one you went on from doesn't take you off your doc again");
  go(0);
  turn();
  assert.equal(page.active, key("notes.md"));
});

async function overQuestion(pair) {
  const doc = { key: key("looks.md") };
  const { showPicture, showPair } = await loadMod("../shared/ask-picture.js");
  const { docs, cx } = await open(
    { "looks.md": "# Looks\n\n## One\n\n![First](one.png)\n" },
    { props: { part: "picture", doc, index: 1, card: pair ? 0 : 400, pair }, focused: { tab: "t1", pane: "p1" } },
  );
  if (pair) showPair(pair, docs.doc(), 1);
  else showPicture("hq 7", { left: 60, card: 400 }, { doc, index: 1 });
  const at = host.ran.findLastIndex(([name]) => name === "openOverlay");
  host.state.props = { ...host.ran[at][1].props, overlay: `overlay-${at + 1}` };
  docs.height = 900;
  docs.imageOf = () => ({ path: "docs-images/one.png", size: { width: 2000, height: 1000 } });
  return { docs, cx };
}

test("questions and pairs show the dimmed page even before their first tick", async () => {
  for (const pair of [{ pictures: [] }, null]) {
    const { docs, cx } = await overQuestion(pair);
    assert.equal(style(docs.render(cx), "bg"), `${dress(theme()).background}cc`);
  }
});

test("Escape belongs to a picture even before it loads, and can't close its replacement", async () => {
  const { showFile, bigPicture, shutPicture } = await loadMod("../shared/ask-picture.js");
  const { docs, cx } = await overQuestion();
  assert.ok(host.ran.some(([name]) => name === "page.focus"));
  const { handlers } = find(docs.render(cx), "docs-picture"),
    due = [];
  cx.timer.after = (_ms, fn) => due.push(fn);
  let stopped = 0;
  cx.stop_propagation = () => stopped++;
  handlers.on_key_down({ key: "escape" }, cx);
  handlers.on_key_up({ key: "escape" }, cx);
  assert.equal(stopped, 2);
  showFile({ file: "next.png" });
  due.forEach((fn) => fn(cx));
  assert.equal(bigPicture(), "next.png");
  shutPicture(false);
});

test("a question's picture stays up for a comment that's still going, and Escape closes it once that has gone, or at a second press", async () => {
  const body =
      "# Looks\n\nVerdict: needs you: one.\n\n## 7. Which look?\n\n![Two looks](two.png)\n\n- **a. A drop.** Recommended: exact.\n- **b. A dot.**\n",
    key = "~/.claude/plans/looks.md",
    { showPicture, bigPicture, hasUnsent } = await loadMod("../shared/ask-picture.js");
  for (const presses of [1, 2]) {
    const { docs, cx } = await open(
      { "looks.md": body },
      { props: { part: "picture", doc: { key }, index: 1 }, focused: { tab: "t1", pane: "p1" } },
    );
    showPicture("hq 7", { left: 392 }, { doc: { key }, index: 1 });
    const [, spec] = host.ran.findLast(([name]) => name === "openOverlay");
    host.state.props = {
      ...spec.props,
      overlay: `overlay-${host.ran.findLastIndex(([name]) => name === "openOverlay") + 1}`,
    };
    docs.height = 900;
    docs.imageOf = () => ({ path: "docs-images/two.png", size: { width: 2000, height: 1000 } });
    docs.aloneTick(cx);
    host.state.layoutOptions = { pane_gaps: true };
    assert.equal(style(docs.render(cx), "rounded"), 13, "with gaps it has the corner of the pane it's over");
    host.state.layoutOptions = {};
    docs.answers.busy = 1;
    docs.aloneTick(cx);
    assert.equal(hasUnsent(), true);
    for (let i = 0; i < presses; i++) docs.key({ key: "escape", keystroke: "escape" }, cx);
    docs.aloneTick(cx);
    assert.equal(bigPicture(), presses === 1 ? "hq 7" : null);
    if (presses > 1) continue;
    docs.answers.busy = 0;
    docs.aloneTick(cx);
    assert.equal(bigPicture(), null);
  }
});

for (const when of ["just before its picture opens", "while its picture is up"])
  test(`a doc that moves ${when} still has it on screen, and takes a comment on it`, async () => {
    const { showPicture, bigPicture, shutPicture } = await loadMod("../shared/ask-picture.js"),
      [from, to] = ["looks.md", "moved.md"].map((name) => `~/.claude/plans/${name}`),
      isFirst = when.startsWith("just"),
      body = "# Looks\n\nVerdict: good, nothing for you.\n\nWords.\n\n![Two looks](two.png)\n",
      about = { doc: { key: from }, index: 1 },
      files = { [isFirst ? "moved.md" : "looks.md"]: body };
    const { docs, cx } = await open(files, {
      props: { part: "picture", ...about, width: 1200, height: 900 },
      focused: { tab: "t1", pane: "p1" },
      shared: isFirst ? { "tc.docs.moved": { [from]: to } } : {},
    });
    showPicture("hq 7", { left: 392 }, about);
    host.state.props = {
      ...host.state.props,
      overlay: `overlay-${host.ran.findLastIndex(([name]) => name === "openOverlay") + 1}`,
    };
    docs.height = 900;
    docs.imageOf = () => ({ path: "docs-images/two.png", size: { width: 2000, height: 1000 } });
    const isDrawn = () => Boolean(find(docs.render(cx), "zoomed-picture"));
    if (!isFirst) {
      docs.aloneTick(cx);
      assert.ok(isDrawn());
      move(files, "looks.md", "moved.md");
      await docs.load(cx);
    }
    docs.aloneTick(cx);
    assert.ok(isDrawn());
    assert.equal(docs.doc()?.key, to);
    assert.equal(bigPicture(), "hq 7");
    click(find(docs.render(cx), "zoomed-comment"), cx);
    docs.comments.input.set_value("Too dark");
    docs.comments.input.listeners.change({}, cx);
    click(find(docs.render(cx), "comment-add"), cx);
    assert.deepEqual(
      docs.comments.waiting(docs.doc()).map(({ text }) => text),
      ["Too dark"],
    );
    shutPicture(false);
  });

test("a still opens ready for a comment, with a failure's words in the box, and keeps them through a reload", async () => {
  const { showStill, shutPicture } = await loadMod("../shared/ask-picture.js"),
    key = "~/.claude/plans/looks.md",
    still = { src: "two.png", copy: "docs-ready/two.png", size: { width: 2000, height: 1000 } },
    files = { "looks.md": "# Looks\n\nVerdict: good, nothing for you.\n\n![Taken then](two.png)\n" },
    { cx } = await open(files, { focused: { tab: "t1", pane: "p1" } });
  showStill(key, still, "Couldn't send\nIt stopped answering\n");
  const [, spec] = host.ran.findLast(([name]) => name === "openOverlay"),
    props = {
      ...spec.props,
      width: 1200,
      height: 900,
      overlay: `overlay-${host.ran.findLastIndex(([name]) => name === "openOverlay") + 1}`,
    },
    opened = async () => {
      host.state.props = props;
      const page = new (await loadMod("tc-docs/main.js")).default();
      page.init({}, cx);
      page.height = 900;
      await settle();
      page.aloneTick(cx);
      page.render(cx);
      return page;
    };
  const page = await opened();
  assert.equal(page.zoomed?.path ?? page.images.get(`${key}|two.png`)?.path, still.copy);
  assert.equal(page.comments.input.value(), "Couldn't send\nIt stopped answering\n");
  assert.equal(page.zoomed.alt, "Taken then");
  assert.equal(find(page.render(cx), "zoomed-caption"), null, "what it says of itself is for the session");
  page.comments.input.set_value("Couldn't send\nIt stopped answering\nAgain today");
  page.comments.input.listeners.change({}, cx);
  assert.match((await opened()).comments.input.value(), /Again today$/);
  shutPicture(false);
});

// A still of the window as the button opens it, in a copy of Docs of its own. `reload` is what an update of the panel does.
async function stillUp(panes = [], isQuestion = false, history = null, prepare = null) {
  for (const kept of Object.values(globalThis[Symbol.for("tc.typing")] ?? {})) kept.box = kept.left = null; // An earlier test's.
  const { showPicture, showStill, shutPicture } = await loadMod("../shared/ask-picture.js"),
    { commentsOn } = await loadMod("../shared/doc-comments.js"),
    key = "~/.claude/plans/looks.md",
    size = { width: 2000, height: 1000 },
    { cx, docs } = await open(
      {
        "looks.md":
          "# Looks\n\nVerdict: good, nothing for you.\n\n![New](two.png)\n\nBetween.\n\n![Old](one.png)\n" +
          (history ? "\n## Skipped\n\n![Empty](empty.png)\n\n## Earlier\n\n![Older](older.png)\n" : ""),
      },
      { focused: { tab: "t1", pane: "p1" }, panes },
    );
  cx.focus_handle = () => ({
    focus() {
      host.ran.push(["page.focus"]);
      const was = InputState.focused; // The box that had the keyboard loses it.
      InputState.focused = null;
      was?.listeners.blur?.({}, cx);
    },
    is_focused: () => false,
  });
  prepare?.(docs.docs[0]);
  if (isQuestion)
    showPicture(
      "hq 7",
      { left: 0 },
      { doc: { key }, index: docs.docs[0].blocks.findIndex(({ src }) => src === "two.png") },
    );
  else showStill(key, { src: "two.png", copy: "docs-ready/two.png", size, history });
  const [, spec] = host.ran.findLast(([name]) => name === "openOverlay"),
    overlay = `overlay-${host.ran.findLastIndex(([name]) => name === "openOverlay") + 1}`,
    tick = (page) => {
      page.aloneTick(cx);
      page.render(cx);
    },
    opened = async ({ starts = null } = {}) => {
      const { default: Docs } = await loadMod("tc-docs/main.js");
      host.state.props = {};
      if (starts) new Docs().init({}, cx); // The page behind it is loaded again too, and first.
      host.state.props = { ...spec.props, width: 1200, height: 900, overlay };
      const page = new Docs();
      page.init({}, cx);
      page.height = 900;
      starts?.(); // It waits for its doc now.
      await settle();
      if (page.wasTyping) {
        tick(page);
        assert.equal(page.zoomed, null, "its box waits for a size, or it gets no letters");
      }
      page.width = 1200;
      if (isQuestion && page.wasTyping) {
        for (const name of ["one", "two"]) page.images.delete(`${key}|${name}.png`);
        tick(page);
        assert.ok(!page.wasTyping.to, "the letters wait for its picture, since a box that isn't drawn gets none");
      }
      for (const name of ["one", "two", ...(history ? ["older", "empty"] : [])]) {
        page.wholes.set(`docs-ready/${name}.png`, {});
        page.images.set(`${key}|${name}.png`, {
          hash: page.docs?.[0].hash,
          path: `docs-ready/${name}.png`,
          size,
          reading: false,
        });
      }
      tick(page);
      return page;
    };
  return {
    cx,
    key,
    tick,
    page: await opened(),
    reload(page) {
      tick(page);
      return opened();
    },
    loads: opened,
    types(page, words) {
      page.comments.input.set_value(words);
      page.comments.input.listeners.change({}, cx);
    },
    steps(page) {
      page.stepImage(1, cx);
      tick(page);
    },
    kept: () => commentsOn({ key }),
    // Each comment's words, and where its area begins.
    said() {
      const { list, drafts } = commentsOn({ key });
      return [...list, ...drafts].map(({ text, on }) => [text, on.spot?.area?.[0] ?? null]).sort();
    },
    shut: () => shutPicture(false),
  };
}
test("the still arrows visit each commented picture with its own words and answer, skipping empty looks", async () => {
  const { page, cx, tick, shut } = await stillUp([], false, ["one.png", "older.png"]),
    { anchorOf } = await loadMod("tc-docs/comment-store.js"),
    { keepComments } = await loadMod("../shared/doc-comments.js"),
    { addReply } = await loadMod("../shared/doc-threads.js"),
    doc = page.doc(),
    list = ["one", "older"].map((id, i) => {
      const src = `${id}.png`,
        on = anchorOf(
          doc,
          doc.blocks.findIndex((b) => b.src === src),
        );
      if (i) on.spot = { area: [880, 840, 990, 960], shape: "box", of: [2000, 1000], src };
      return { id, on, text: `Comment ${id}`, sent: Date.now() - 5000, at: Date.now() - 6000 };
    });
  keepComments(doc, { list });
  for (const { id } of list) addReply(id, { by: { address: "t1", name: "HQ", app: null }, text: `Answer ${id}` });
  const draw = () => page.render(cx);
  assert.equal(text(find(draw(), "zoomed-at")), "1 of 3");
  for (const [arrow, position, name] of [
    ["next", 2, "one"],
    ["next", 3, "older"],
    ["prev", 2, "one"],
  ]) {
    click(find(draw(), `zoomed-${arrow}`), cx);
    tick(page);
    const tree = draw();
    assert.equal(text(find(tree, "zoomed-at")), `${position} of 3`);
    assert.equal(page.zoomed.src, `${name}.png`);
    assert.ok(text(tree).includes(`Comment ${name}`), text(tree));
    assert.ok(text(tree).includes(`Answer ${name}`), text(tree));
    assert.ok(!text(tree).includes(`Answer ${name === "one" ? "older" : "one"}`));
    if (name === "older") {
      const card = find(tree, "zoomed-said"),
        area = page.zoomed.onScreen(list[1].on.spot, page.zoomed.shown());
      assert.ok(
        style(card, "left") >= area.x + area.wide ||
          style(card, "left") + style(card, "w") <= area.x ||
          style(card, "top") + page.zoomed.boxTall <= area.y,
        "the thread leaves the marked area visible",
      );
    }
  }
  shut();
});

test("only answers in view for two consecutive looks count as seen on a still", async () => {
  const { page, cx, tick, steps, shut } = await stillUp([], false, ["one.png"]),
    { anchorOf } = await loadMod("tc-docs/comment-store.js"),
    { keepComments } = await loadMod("../shared/doc-comments.js"),
    { addReply, answersOn } = await loadMod("../shared/doc-threads.js"),
    doc = page.doc(),
    on = anchorOf(
      doc,
      doc.blocks.findIndex((b) => b.src === "one.png"),
    ),
    list = ["first", "below"].map((id) => ({ id, on, text: `Comment ${id}`, sent: Date.now() - 5000 }));
  keepComments(doc, { list });
  for (const { id } of list) addReply(id, { by: { address: "t1", name: "HQ" }, text: `Answer ${id}` });
  steps(page);
  const line = find(page.render(cx), "zoomed-said");
  assert.match(text(line), /Answer first.*Answer below/);
  const scroll = style(kids(line)[0], "track_scroll");
  for (const row of kids(kids(line)[0])) row.handlers.on_size_change?.({ width: 400, height: 180 }, cx);
  if (scroll) Object.assign(scroll, { viewport: 200, content: 360 });
  const seen = () => list.map(({ id }) => answersOn(id).seen);
  tick(page);
  assert.deepEqual(seen(), [0, 0]);
  host.state.window.active = false;
  tick(page);
  host.state.window.active = true;
  tick(page);
  assert.deepEqual(seen(), [0, 0]);
  tick(page);
  assert.deepEqual(seen(), [1, 0]);
  scroll.y = 160;
  tick(page);
  assert.deepEqual(seen(), [1, 0]);
  tick(page);
  assert.deepEqual(seen(), [1, 1]);
  shut();
});

test("the still arrows show the heading's comment and the new picture's own comment on return", async () => {
  const { anchorOf } = await loadMod("tc-docs/comment-store.js"),
    { keepComments } = await loadMod("../shared/doc-comments.js"),
    { page, cx, tick, types, shut } = await stillUp([], false, ["Earlier"], (doc) => {
      const on = anchorOf(
        doc,
        doc.blocks.findIndex((b) => b.kind === "h2" && b.text === "Earlier"),
      );
      keepComments(doc, { list: [{ id: "heading", on, text: "On the heading" }] });
    });
  types(page, "On the new picture");
  page.comments.add(page.doc());
  for (const [arrow, words, other] of [
    ["next", "On the heading", "On the new picture"],
    ["prev", "On the new picture", "On the heading"],
  ]) {
    click(find(page.render(cx), `zoomed-${arrow}`), cx);
    tick(page);
    const shown = text(find(page.render(cx), "zoomed-said"));
    assert.ok(shown.includes(words), `expected ${words}, saw ${shown}`);
    assert.ok(!shown.includes(other));
  }
  shut();
});

const AREA = { area: [200, 100, 600, 300], shape: "box" },
  OTHER = { area: [900, 500, 1200, 700], shape: "box" };

const STOOD = {
  "in the box of an area": async ({ page, types, reload, said }) => {
    page.putSpot(AREA);
    types(page, "This gap");
    const next = await reload(page);
    assert.equal(next.comments.input.value(), "This gap");
    assert.deepEqual(next.comments.box.on.spot.area, AREA.area);
    types(next, "This gap is too wide");
    assert.deepEqual(said(), [["This gap is too wide", 200]]);
  },
  "with ink and no word yet, and then some": async ({ page, cx, types, reload, said }) => {
    page.pickTool("ink", cx);
    page.putSpot({ ink: [AREA.area], area: AREA.area });
    const next = await reload(page);
    assert.ok(next.comments.box.on.spot.ink);
    assert.equal(next.marking.shape, "ink");
    types(next, "This gap");
    const last = await reload(next);
    types(last, `${last.comments.input.value()} is too wide`);
    assert.deepEqual(
      said().map(([text]) => text),
      ["This gap is too wide"],
    );
  },
  "on an older still": async ({ page, types, steps, reload, said }) => {
    steps(page);
    types(page, "This gap");
    const next = await reload(page),
      { doc, index } = next.zoomed.set;
    assert.equal(doc.blocks[index].src, "one.png");
    types(next, `${next.comments.input.value()} is too wide`);
    assert.deepEqual(said(), [["This gap is too wide", null]]);
  },
  "back in the first of two areas": async ({ page, types, reload, said }) => {
    page.putSpot(AREA);
    types(page, "First");
    const { id } = page.comments.box;
    page.putSpot(OTHER);
    types(page, "Second");
    page.openPin(id);
    const next = await reload(page);
    types(next, `${next.comments.input.value()} more`);
    assert.deepEqual(said(), [
      ["First more", 200],
      ["Second", 900],
    ]);
  },
  "on an area with no word yet": async ({ page, types, reload, said }) => {
    page.putSpot(AREA);
    types(page, "First");
    page.putSpot(OTHER);
    const next = await reload(page);
    assert.equal(next.comments.input.value(), "");
    types(next, "Second");
    assert.deepEqual(said(), [
      ["First", 200],
      ["Second", 900],
    ]);
  },
  "in one that was added": async ({ page, types, reload, kept }) => {
    page.putSpot(AREA);
    types(page, "Added");
    page.comments.add(page.doc());
    const [{ id }] = kept().list;
    page.openPin(id);
    const next = await reload(page);
    assert.deepEqual([next.comments.box.id, next.comments.input.value()], [id, "Added"]);
  },
  "in an area that was marked a moment before it": async ({ page, types, tick, loads, said }) => {
    page.putSpot(AREA);
    types(page, "First");
    tick(page);
    page.putSpot(OTHER);
    types(page, "Sec");
    const next = await loads();
    types(next, `${next.comments.input.value()}ond`);
    assert.deepEqual(said(), [
      ["First", 200],
      ["Second", 900],
    ]);
  },
  "with Draw on and nothing drawn": async ({ page, cx, reload }) => {
    page.pickTool("ink", cx);
    const { marking, comments } = await reload(page);
    assert.deepEqual([marking.on, marking.shape, comments.box], [true, "ink", null]);
  },
  "with no tool on": async ({ page, reload }) => {
    page.stopMarking();
    const { marking, comments } = await reload(page);
    assert.deepEqual([marking.on, comments.box], [false, null]);
  },
};
for (const [where, check] of Object.entries(STOOD))
  test(`a reload opens a still where you were, ${where}`, async () => {
    const still = await stillUp();
    await check(still);
    still.shut();
  });

// Starts a still again while you type in it. `types` is asked before each step until the box has its words back, for letters of that moment.
async function typedThrough(still, page, types) {
  const { cx, tick, loads } = still,
    { after } = cx.timer,
    waits = [],
    old = page.comments.input,
    keys = () => {
      const more = types(),
        input = InputState.focused;
      if (!more || !input || input === old) return; // With no box, or one that went with its copy, the letter is gone.
      const { start } = input.selected_range(),
        words = input.value();
      input.set_value(words.slice(0, start) + more + words.slice(start));
      input.set_selected_range({ start: start + more.length, end: start + more.length });
      input.listeners.change({}, cx);
    };
  tick(page);
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null; // A test's copies share the build that says so.
  cx.timer.after = (_ms, fn) => waits.push(fn);
  old.listeners.blur = null; // Herdr tells a copy that's ending nothing more.
  const next = await loads({
    starts() {
      old.value = () => {
        throw new Error("gone");
      };
      old.listeners = {};
      keys();
    },
  });
  for (let i = 0; i < 5; i++) {
    keys();
    tick(next);
    await settle();
    for (const fn of waits.splice(0)) {
      keys();
      fn(cx);
    }
  }
  cx.timer.after = after;
  return next;
}
const writesIn = ({ comments }, words, cx) => {
  const end = words.length;
  InputState.focused = comments.input;
  comments.input.listeners.focus({}, cx);
  comments.input.set_value(words);
  comments.input.set_selected_range({ start: end, end });
  comments.input.listeners.change({}, cx);
};
const letters = (from = 0) => {
  let n = from;
  return {
    next: () => String.fromCharCode(97 + (n++ % 26)),
    all: () => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + (i % 26))).join(""),
  };
};

test("what you type on a still or a question's picture as Docs loads is all in its box, in order, through one reload after another", async () => {
  for (const [start, docsPanes, isQuestion] of [
    ["This gap ", 1, false],
    ["", 1, false],
    ["This gap ", 2, false],
    ["This gap ", 1, true],
    ["This gap ", 2, true],
  ]) {
    const still = await stillUp(
        Array.from({ length: docsPanes }, (_, i) => ({ pane: `p${i + 1}`, mod: "tc-docs", tab: "t1" })),
        isQuestion,
      ),
      { cx, said, shut } = still,
      typed = letters();
    let { page } = still;
    page.putSpot(AREA);
    writesIn(page, start, cx);
    for (let i = 0; i < 3; i++) {
      page = await typedThrough(still, page, typed.next);
      assert.equal(
        page.comments.input.value(),
        start + typed.all(),
        `after reload ${i + 1}, with Docs panes: ${docsPanes}`,
      );
      assert.deepEqual(page.comments.box.on.spot.area, AREA.area);
      assert.ok(page.writesOn(page.zoomed), "its box is the one over the picture");
      assert.equal(InputState.focused, page.comments.input, "with the keyboard");
      assert.equal(page.wasTyping, null);
      assert.deepEqual(said(), [[start + typed.all(), 200]]);
    }
    shut();
  }
});

test("a question's other picture is the one that's up again after a reload, with the box you were typing in", async () => {
  const still = await stillUp([{ pane: "p1", mod: "tc-docs", tab: "t1" }], true),
    { cx, said, shut, steps } = still,
    typed = letters();
  let { page } = still;
  steps(page);
  assert.equal(
    page.zoomed.set.index,
    page.doc().blocks.findIndex(({ src }) => src === "one.png"),
  );
  page.putSpot(AREA);
  writesIn(page, "This one ", cx);
  page = await typedThrough(still, page, typed.next);
  assert.equal(
    page.zoomed.set.index,
    page.doc().blocks.findIndex(({ src }) => src === "one.png"),
  );
  assert.ok(page.writesOn(page.zoomed));
  assert.deepEqual(said(), [["This one " + typed.all(), 200]]);
  shut();
});

test("the box over a picture stays there when its words become a second version", async () => {
  for (const isQuestion of [false, true]) {
    const still = await stillUp([], isQuestion),
      { cx, key, page, kept, shut, tick } = still,
      { keepComments } = await loadMod("tc-docs/comment-store.js");
    page.putSpot(AREA);
    writesIn(page, "send it", cx);
    keepComments({ key }, { drafts: kept().drafts.map((d) => ({ ...d, text: "send it today" })) });
    for (const words of ["send it later", "send it later on"]) {
      still.types(page, words);
      tick(page);
      assert.ok(page.writesOn(page.zoomed), words);
      assert.equal(page.comments.input.value(), words);
    }
    assert.deepEqual(new Set(kept().drafts.map(({ text }) => text)), new Set(["send it today", "send it later on"]));
    shut();
  }
});

test("a still's comment that another window added with more words as Docs loads opens with those, and no other does", async () => {
  const still = await stillUp(),
    { cx, page, tick, types, kept, key, shut } = still,
    { keepComments } = await loadMod("../shared/doc-comments.js");
  page.putSpot(OTHER);
  types(page, "Another");
  page.putSpot(AREA);
  const { id } = page.comments.box;
  writesIn(page, "This gap", cx);
  tick(page);
  let added = false;
  const next = await typedThrough(still, page, () => {
    if (!added) {
      added = true;
      const { list, drafts } = kept(),
        its = drafts.find((d) => d.id === id);
      keepComments(
        { key },
        { list: [...list, { ...its, text: "This gap and more" }], drafts: drafts.filter((d) => d !== its) },
      );
    }
    return "";
  });
  assert.deepEqual([next.comments.box?.id, next.comments.input.value()], [id, "This gap and more"]);
  assert.ok(next.writesOn(next.zoomed));
  assert.equal(InputState.focused, next.comments.input, "with the keyboard");
  shut();
});

test("a still that two quick reloads start twice keeps its words with the later one, beside two Docs panes", async () => {
  const still = await stillUp([1, 2].map((n) => ({ pane: `p${n}`, mod: "tc-docs", tab: "t1" }))),
    { cx, page, tick, shut } = still,
    { default: Docs } = await loadMod("tc-docs/main.js");
  page.putSpot(AREA);
  writesIn(page, "This gap", cx);
  // The start before hears of its doc only after the later one has.
  tick(page);
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null;
  const [first, second] = [new Docs(), new Docs()];
  for (const one of [first, second]) one.init({}, cx);
  await settle();
  for (const one of [first, second]) Object.assign(one, { width: 1200, height: 900 });
  tick(second);
  tick(first);
  assert.ok(second.wasTyping.to.input, "the later one has the words");
  assert.equal(first.wasTyping, null);
  shut();
});

test("a box you just closed on a still stays closed as it loads again", async () => {
  const { page, types, tick, loads, shut } = await stillUp();
  page.putSpot(AREA);
  types(page, "This gap");
  tick(page);
  page.shutBox();
  assert.equal((await loads()).comments.box, null);
  shut();
});

test("a still's comment sent from elsewhere as Docs loads stays as it went, and a letter typed since goes on as a change to it", async () => {
  for (const more of ["", "x"]) {
    const still = await stillUp(),
      { cx, page, tick, kept, key, shut } = still,
      { keepComments } = await loadMod("../shared/doc-comments.js");
    page.putSpot(AREA);
    writesIn(page, "This gap", cx);
    tick(page);
    let went = false;
    const next = await typedThrough(still, page, () => {
      if (went) return "";
      went = true; // This copy hasn't read its doc by then.
      host.ran.length = 0;
      const { list, drafts } = kept();
      keepComments({ key }, { list: [...list, ...drafts].map((c) => ({ ...c, sent: 5, to: "t1" })), drafts: [] });
      return more;
    });
    const { list, drafts } = kept();
    assert.deepEqual(
      list.map((c) => [c.text, c.sent]),
      [["This gap", 5]],
    );
    assert.equal(next.wasTyping, null);
    if (more) {
      assert.deepEqual(
        drafts.map((d) => [d.id, d.text]),
        [[list[0].id, "This gapx"]],
      );
      assert.equal(next.comments.input.value(), "This gapx");
      assert.equal(InputState.focused, next.comments.input);
    } else {
      assert.deepEqual([drafts, next.comments.box], [[], null]);
      assert.ok(
        host.ran.some(([name]) => name === "page.focus"),
        "Escape closes the picture again",
      );
    }
    shut();
  }
});

// Whatever you did before it, a reload changes nothing you'd see: the picture, the tool, the box and its words, and what's kept.
test("at random, a reload leaves a still as it was, and never opens what has been sent", async () => {
  for (let seed = 1; seed <= 12; seed++) {
    const still = await stillUp(),
      { page: first, cx, key, tick, reload, loads, types, steps, kept, shut } = still,
      { keepComments } = await loadMod("../shared/doc-comments.js"),
      did = [];
    let page = first,
      turn = seed * 7919,
      word = 0;
    const random = (n) => (turn = (turn * 48271) % 2147483647) % n,
      pick = (some) => some[random(some.length)],
      open = () => (page.writesOn(page.zoomed) ? page.comments.box : null),
      sent = (all) => all.map((c) => (c.sent ? c : { ...c, sent: 5, to: "t1" })),
      goes = () => {
        const { list, drafts } = kept(),
          said = drafts.filter((d) => d.text.trim());
        keepComments(
          { key },
          { list: sent([...list.filter((c) => !said.some((d) => d.id === c.id)), ...said]), drafts: [] },
        );
      },
      stands = () => {
        const { set } = page.zoomed,
          { on, shape } = page.marking,
          box = open(),
          { list, drafts } = kept();
        return {
          src: set.doc.blocks[set.index].src,
          tool: on ? shape : null,
          box: box && { words: box.text, area: box.on.spot?.area ?? null },
          said: [...list, ...drafts.filter((d) => d.text.trim())].map(({ id, text }) => `${id} ${text}`).sort(),
        };
      };
    const step = {
      area: () => page.putSpot(pick([AREA, OTHER])),
      types: () => open() && types(page, `${open().text}w${word++} `),
      pin: () => {
        const { doc, index } = page.zoomed.set,
          pin = pick(page.comments.pinsOn(doc, index));
        if (pin) page.openPin(pin.id);
      },
      adds: () => open()?.text.trim() && page.comments.add(page.doc()),
      shuts: () => open() && page.shutBox(),
      tool: () => page.pickTool(pick(["box", "ink"]), cx),
      steps: () => steps(page),
      back: () => page.stepImage(-1, cx),
      goes,
    };
    for (let i = 0; i < 25; i++) {
      const name = pick(Object.keys(step));
      await step[name]();
      did.push(name);
      tick(page);
      if (random(3)) continue;
      const was = stands();
      if (was.box && random(2)) {
        const { id } = open(),
          before = kept(),
          typed = letters();
        writesIn(page, was.box.words, cx);
        page = await typedThrough(still, page, () => (random(2) ? typed.next() : ""));
        was.box.words += typed.all();
        const { list } = before; // One that was added or sent stays as it was, beside its change.
        was.said = [...list, ...before.drafts.filter((d) => d.id !== id && d.text.trim()), { id, text: was.box.words }]
          .filter((c) => c.text.trim())
          .map((c) => `${c.id} ${c.text}`)
          .sort();
        did.push("typed through a reload");
      } else {
        page = await reload(page);
        did.push("reload");
      }
      assert.deepEqual(stands(), was, `seed ${seed} after ${did.join(", ")}`);
      // It can go to its session as the panel loads.
      const { list, drafts } = kept(),
        waits = [...list.filter((c) => !c.sent), ...drafts].some((c) => c.id === open()?.id && c.text.trim());
      if (random(4) || !waits) continue;
      tick(page);
      goes();
      page = await loads();
      assert.equal(open(), null, `seed ${seed}: a sent one opened after ${did.join(", ")}`);
      did.push("sent as it loaded");
    }
    shut();
  }
});

test("a picture never takes the keyboard from where you went, nor fails where its doc lost all pictures", async () => {
  const { page, key, types, tick, shut } = await stillUp(),
    { keepComments } = await loadMod("../shared/doc-comments.js"),
    focuses = () => host.ran.filter(([name]) => name === "page.focus").length;
  page.putSpot(AREA);
  types(page, "This gap");
  page.comments.focused = true;
  tick(page);
  const had = focuses();
  page.comments.focused = false; // You pressed Send in the Inbox.
  page.answers.busy++; // One of its own is still on its way.
  keepComments({ key }, { list: [], drafts: [] });
  tick(page);
  assert.equal(page.comments.box, null);
  assert.equal(focuses(), had);
  page.zoomed.set.index = -1;
  assert.doesNotThrow(() => page.aloneTick(page.cx));
  shut();
});

test("Send in a picture leaves the picture with the keyboard, though the send blurs its box", async () => {
  const { page, types, tick, kept, shut } = await stillUp(),
    focuses = () => host.ran.filter(([name]) => name === "page.focus").length;
  page.putSpot(AREA);
  types(page, "This gap");
  tick(page);
  const had = focuses();
  page.answers.busy++; // Its own send, pressed here.
  page.comments.take(page.doc());
  tick(page);
  assert.equal(page.comments.box, null);
  assert.equal(kept().drafts.length, 0);
  assert.equal(focuses(), had + 1);
  shut();
});

test("one Escape leaves a still with nothing typed in it, and words or a tool you picked take one more", async () => {
  const cases = {
    "just opened": [() => {}, 1],
    "sent, with no box": [({ page }) => page.comments.shut(), 1],
    "words in the box": [({ page, types }) => types(page, "This gap"), 2],
    "Draw picked": [({ page, cx }) => page.pickTool("ink", cx), 2],
  };
  for (const [name, [first, presses]] of Object.entries(cases)) {
    const still = await stillUp(),
      { page, cx, said } = still;
    first(still);
    let closed = 0;
    for (let i = 1; !closed && i < 5; i++) page.backOut(cx, () => (closed = i));
    assert.equal(closed, presses, name);
    assert.equal(said().length, name === "words in the box" ? 1 : 0, name);
    still.shut();
  }
});

test("once the comment you were typing on a picture has gone to its session, Escape still closes the picture", async () => {
  const { page, key, types, tick, shut } = await stillUp(),
    { keepComments } = await loadMod("../shared/doc-comments.js"),
    focuses = () => host.ran.filter(([name]) => name === "page.focus").length;
  page.putSpot(AREA);
  types(page, "This gap");
  page.comments.focused = true;
  tick(page);
  const had = focuses();
  keepComments({ key }, { list: [], drafts: [] });
  tick(page);
  assert.equal(page.comments.box, null);
  assert.equal(focuses(), had + 1, "the picture has the keyboard");
  tick(page);
  assert.equal(focuses(), had + 1, "and takes it once");
  shut();
});

test("a question's picture, opened from the Inbox, is the picture view alone, and closing it leaves the docs that were open as they were", async () => {
  const body =
      "# Looks\n\nVerdict: needs you: one.\n\n## 7. Which look?\n\n![Two looks](two.png)\n\n- **a. A drop.** Recommended: exact.\n- **b. A dot.**\n",
    key = "~/.claude/plans/looks.md",
    { showPicture, bigPicture, strayed } = await loadMod("../shared/ask-picture.js");
  const { docs, cx } = await open(
    { "looks.md": body },
    {
      props: { part: "picture", doc: { key }, index: 1 },
      localStorage: { open: '["other"]', active: "other" },
      focused: { tab: "t1", pane: "p1" },
    },
  );
  showPicture("hq 7", { left: 392 }, { doc: { key }, index: 1 });
  const [, spec] = host.ran.find(([name]) => name === "openOverlay");
  assert.deepEqual([spec.mod, spec.kind, spec.at.x, spec.props.index], ["tc-docs", "window", 393, 1]);
  host.state.props = {
    ...spec.props,
    overlay: `overlay-${host.ran.findIndex(([name]) => name === "openOverlay") + 1}`,
  };
  docs.height = 900;
  docs.imageOf = () => ({ path: "docs-images/two.png", size: { width: 2000, height: 1000 } });
  docs.aloneTick(cx);
  const drawn = docs.render(cx);
  assert.deepEqual([docs.zoomed.alt, Boolean(find(drawn, "zoomed")), find(drawn, "docs")], ["Two looks", true, null]);
  assert.ok(
    find(drawn, "docs-picture").handlers["on_action docs-take-back-stroke"],
    "a text box there takes the undo key as its own, so the page has to hear it as an action",
  );
  assert.deepEqual([host.state.localStorage.open, host.state.localStorage.active], ['["other"]', "other"]);
  docs.key({ key: "escape", keystroke: "escape" }, cx);
  assert.deepEqual(
    [host.state.closed, bigPicture(), host.ran.at(-1)],
    [`overlay-${host.ran.findIndex(([name]) => name === "openOverlay") + 1}`, null, ["pane.focus", { pane: "p1" }]],
  );
  showPicture("hq 7", { left: 392 }, { doc: { key }, index: 1 });
  assert.equal(strayed(), false);
  saidNow["tc.docs.open"] = { at: 5 };
  assert.equal(strayed(), true, "another page was asked for under it");
  docs.key({ key: "v", keystroke: "cmd-v" }, cx);
  assert.equal(bigPicture(), null, "a paste is for the chat it covers, so it goes");
  assert.ok(host.ran.some(([name]) => name === "tc-tabs.paste"));
});

test("a card keeps both previews until both originals are ready and swaps without moving the zoom or line", async () => {
  const dir = tempFolder("pair-full-").replaceAll("\\", "/");
  const pictures = ["Before", "After"].map((name) => ({
    name,
    file: `${dir}/${name}.png`,
    path: `card/${name}-small.png`,
    size: { width: 400, height: 200 },
  }));
  const { docs, cx } = await open();
  docs.height = 900;
  docs.onlyPicture = host.state.props = { part: "picture", pair: { pictures, share: 0.25 } };
  const header = Buffer.alloc(33);
  header.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  header.writeUInt32BE(2400, 16);
  header.writeUInt32BE(1200, 20);
  writeFileSync(pictures[0].file, header);
  const paths = () => findAll(find(docs.render(cx), "zoomed-picture"), (n) => n.kind === "image").map((n) => n.arg);
  await docs.openAlone(cx);
  assert.deepEqual(paths(), ["card/After-small.png", "card/Before-small.png"]);
  writeFileSync(pictures[1].file, header);
  const ready = docs.openAlone(cx);
  assert.deepEqual(paths(), ["card/After-small.png", "card/Before-small.png"]);
  docs.zoomed.pinch(2, docs.zoomed.middle(), cx);
  docs.zoomed.divide(0.7);
  const box = () =>
    ["left", "top", "w", "h"].map((side) => Math.round(style(find(docs.render(cx), "zoomed-picture"), side)));
  const before = box();
  await ready;
  assert.deepEqual(
    paths().map((path) => path.split("/")[0]),
    ["docs-images", "docs-images"],
  );
  assert.equal(docs.zoomed.size.width, 2400);
  assert.equal(docs.zoomed.pair.share, 0.7);
  assert.deepEqual(box(), before);
});

test("a picture an agent saved opens big by itself, in no doc, as the smaller one its card had once the file is gone, and Escape closes it", async () => {
  const { showFile, bigPicture } = await loadMod("../shared/ask-picture.js"),
    folder = tempFolder("alone-"),
    file = `${folder.replace(/\\/g, "/")}/after.png`,
    drawn = { path: "card-images/spot.png", light: null, size: { width: 796, height: 360 } };
  // Its size is in the header, which is all that's read of it here.
  const header = Buffer.alloc(33);
  header.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  header.writeUInt32BE(1200, 16);
  header.writeUInt32BE(800, 20);
  writeFileSync(file, header);
  for (const [name, shows] of [
    [file, 1200],
    [`${file}.gone.png`, 796],
    [null, 796],
  ]) {
    const { docs, cx } = await open(DOCS, {
      props: { part: "picture", file: name, drawn, alt: "" },
      localStorage: { open: '["other"]', active: "other" },
      focused: { tab: "t1", pane: "p1" },
    });
    showFile({ file: name, drawn, alt: "" });
    const at = host.ran.findLastIndex(([ran]) => ran === "openOverlay");
    host.state.props = { ...host.ran[at][1].props, overlay: `overlay-${at + 1}` };
    docs.height = 900;
    await until(() => docs.zoomed); // The disk's own time.
    docs.aloneTick(cx);
    const page = docs.render(cx);
    assert.deepEqual([docs.zoomed.size.width, Boolean(find(page, "zoomed")), find(page, "docs")], [shows, true, null]);
    assert.deepEqual([host.state.localStorage.open, host.state.localStorage.active], ['["other"]', "other"]);
    assert.equal(bigPicture(), name ?? drawn.path);
    docs.docs = [{ path: "C:/docs/other.md", title: "Other" }]; // The page before it had these.
    for (const key of ["ctrl-f", "cmd-f"]) docs.key({ key: "f", keystroke: key }, cx);
    assert.ok(docs.zoomed, "there's nothing under it to search");
    const { handlers } = find(page, "docs-picture"),
      due = [];
    cx.timer.after = (_ms, fn) => due.push(fn);
    handlers.on_key_down({ key: "escape" }, cx);
    assert.ok(!find(docs.render(cx), "zoomed"), "the saved picture goes at key-down");
    handlers.on_key_down({ key: "escape", is_held: true }, cx);
    assert.equal(bigPicture(), name ?? drawn.path);
    handlers.on_key_up({ key: "escape" }, cx);
    due.forEach((fn) => fn(cx));
    assert.equal(bigPicture(), null);
  }
});

test("the header has a switch over the lanes and their projects from two projects up, on every page but over an open doc", async () => {
  const sharing = (active, more) => ({ "tc.projects": { active, of: {}, names: {}, spaces: {}, ...more } });
  const { PageBar } = await loadMod("../shared/page-bar.js");
  const drawn = (active, tools = null, more = {}) => {
    host.reset({ shared: sharing(active, more) });
    const row = new PageBar(context());
    row.width = 1200;
    return find(
      row.draw(row.motion.on(theme(), context()), { pane: "p2", tab: "t1" }, { page: "home", tools }, context()),
      "projects-button",
    );
  };
  assert.equal(text(drawn(["shop", "billing"])), "All");
  assert.ok(!drawn(["shop"]));
  assert.ok(!drawn(["shop"], null, { bare: ["Projects"] }), "one lane is nothing to pick between");
  assert.ok(drawn(["shop"], null, { bare: ["Everyday"] }));
  assert.ok(!drawn(["shop", "billing"], { find: false }));
  host.reset({ shared: sharing(["shop", "billing", "dotfiles"], { bare: ["Everyday"] }) });
  const cx = context(),
    row = new PageBar(cx),
    draw = () => row.draw(row.motion.on(theme(), cx), { pane: "p2", tab: "t1" }, { page: "home", tools: null }, cx);
  row.width = 1200;
  row.projects.open = true;
  assert.deepEqual(
    findAll(draw(), (el) => /^project-(?:repo-)?[^-]+$/.test(el.elementId ?? "")).map(text),
    ["All", "SetupYour own tools", "Projects", "shop", "billing", "EverydayIn no project"],
    "no lane with nothing in it, and Setup's one project isn't said twice",
  );
  for (const [pick, says] of [
    ["repo-billing", "billing"],
    ["Projects", "Projects"],
    ["Setup", "Setup"],
    ["Everyday", "Everyday"],
    ["all", "All"],
  ]) {
    row.projects.open = true;
    find(draw(), `project-${pick}`).handlers.on_click({}, cx);
    assert.equal(text(find(draw(), "projects-button")), says);
  }
});

test("Docs shows a lane's docs, a search in it too, with those of no project in Everyday", async () => {
  const { docs, draw, cx } = await open(
    {
      "nav/plan.md": "# Nav\n\nText.\n",
      "old/plan.md": "# Old\n\nText about Nav.\n",
      "lost/plan.md": "# Lost\n\nVerdict: needs you: pick one\n",
    },
    {
      shared: {
        "tc.projects": { active: ["shop", "billing"], of: {}, names: {}, spaces: {}, bare: ["Everyday"] },
        "tc.projects.only": "Projects",
      },
    },
  );
  docs.origins = new Map(
    docs.docs
      .filter(({ path }) => path.includes("nav"))
      .map(({ path }) => [path.replaceAll("\\", "/").toLowerCase(), "shop"]),
  );
  docs.showPage("docs", cx);
  const there = () => ["nav", "old", "lost"].filter((name) => find(draw(), `doc-${key(`${name}/plan.md`)}`));
  assert.deepEqual(there(), ["nav"]);
  assert.match(text(draw()), /1 in Everyday/, "what needs you there is a press away");
  docs.query = "nav";
  assert.deepEqual(there(), ["nav"]);
  host.state.shared["tc.projects.only"] = "Everyday";
  assert.deepEqual(there(), ["old"]);
  docs.query = "";
  assert.deepEqual(there(), ["old", "lost"]);
  host.state.shared["tc.projects.only"] = null;
  assert.deepEqual(there(), ["nav", "old", "lost"]);
  assert.match(text(find(draw(), `doc-${key("lost/plan.md")}`)), /in Everyday/);
});

test("a doc's summary starts right under its title whoever wrote it, and its session is the animal before it and a name on its card", async () => {
  const rowOf = async (terminals) => {
    const p = await open({ "invoice-export/plan.md": "# Every one goes out\n\nText.\n" }, { terminals });
    p.docs.showPage("docs", p.cx);
    return { ...p, id: key("invoice-export/plan.md") };
  };
  const own = await rowOf([
      {
        ...NAV_SESSION,
        name: "invoice-export",
        program: { agent: true, icon: "icons/claude.svg", name: "Claude Code" },
      },
    ]),
    none = await rowOf([]);
  for (const { draw, id } of [own, none])
    assert.equal(text(find(draw(), `says-${id}`)), "Text.", "nothing stands before the words");
  assert.doesNotMatch(text(find(own.draw(), `doc-${own.id}`)), /Invoice export/);
  assert.ok(find(own.draw(), `from-${own.id}`), "the animal, which goes to the session");
  assert.ok(!find(none.draw(), `from-${none.id}`));
  assert.match(text(restOn(own.docs.cards, `doc-${own.id}`, own.draw, own.cx)), /Invoice export/);
});

test("a doc whose project was looked up before has it from the first draw", async () => {
  const { docs, draw, cx } = await open(
    { "nav/plan.md": "# Nav\n\nText.\n", "old/plan.md": "# Old\n\nText.\n" },
    {
      shared: {
        "tc.projects": { active: ["shop", "billing"], of: {}, names: {}, spaces: {} },
        "tc.projects.only": "shop",
      },
    },
  );
  const [nav] = docs.docs.filter(({ path }) => path.includes("nav"));
  localStorage.setItem(
    "docs.projects.looked-up",
    JSON.stringify([[nav.path.replaceAll("\\", "/").toLowerCase(), "shop"]]),
  );
  docs.lookedUp = null;
  docs.projects = null;
  docs.showPage("docs", cx);
  assert.ok(find(draw(), `doc-${key("nav/plan.md")}`));
  assert.ok(!find(draw(), `doc-${key("old/plan.md")}`));
  localStorage.setItem("docs.projects.looked-up", "[]");
});

test("Docs has the shown project's docs, and a line for what needs you in the rest", async () => {
  const asks = (title) => `# ${title}\n\nVerdict: needs you: pick one\n`,
    projects = { active: ["shop", "billing"], of: {}, names: {}, spaces: {} };
  const { docs, draw, cx } = await open(
    { "export/plan.md": asks("Export"), "nav/plan.md": asks("Nav") },
    { shared: { "tc.projects": projects, "tc.projects.only": "shop" } },
  );
  docs.origins = new Map(
    docs.docs.map(({ path }) => [path.replaceAll("\\", "/").toLowerCase(), path.includes("nav") ? "shop" : "billing"]),
  );
  docs.showPage("docs", cx);
  assert.match(text(draw()), /1 doc needs you/);
  assert.match(text(draw()), /Nav/);
  assert.doesNotMatch(text(draw()), /Export/);
  assert.equal(text(find(draw(), "needs-elsewhere")), "1 more in billing");
  click(find(draw(), "needs-elsewhere"), cx);
  assert.match(text(draw()), /2 docs need you/);
  assert.match(text(draw()), /in billing/);
});

test("a row of the list that's kept shows what it would if it were drawn again, whatever changed", async () => {
  const files = {
      ...DOCS,
      "one/plan.md": "# One's plan\n\nVerdict: good, nothing for you.\n",
      "one/notes.md": "# One's notes\n\nn\n",
    },
    { docs, cx, draw } = await open(files),
    { state } = host,
    told = [];
  const after = [];
  cx.timer.after = (ms, fn) => void after.push(fn);
  cx.notify = (row) => {
    if (row) told.push([...docs.rowViews.views].find(([, own]) => own.entity === row)?.[0]);
  };
  const settled = () => {
      draw();
      for (const fn of after.splice(0)) fn(cx);
    },
    stale = keepRows(cx, docs.rowViews, settled),
    row = key("report.md");
  assert.deepEqual(stale(), []);
  assert.ok(docs.rowViews.views.size >= 3, `${[...docs.rowViews.views.keys()]}`);
  told.length = 0;
  settled();
  assert.deepEqual(told, [], "nothing changed");
  const load = async () => {
    await docs.load(cx);
    await settle();
  };
  const changes = {
    "it's read": () => host.command(`tc-docs.mark-read=${PLANS}/report.md`),
    "it's unread": () => docs.toggleRead(docs.docs.find((doc) => doc.key === row)),
    "it's saved with another title": () => {
      files["report.md"] = "# The other report\n\nVerdict: a new font.\n\nFirst line.\n";
      return load();
    },
    "a new one comes": () => {
      files["new.md"] = "# A new one\n\nn\n";
      return load();
    },
    "what it asks is done": () => host.command(`tc-docs.mark-done=${PLANS}/asks.md`),
    "the page is narrow": () => (docs.width = 420),
    "and wide": () => (docs.width = 1400),
    "the pointer is on it": () => find(draw(), `doc-${row}`).handlers.on_hover(true, stale.cxOf(`doc-${row}`)),
    "and leaves": () => find(draw(), `doc-${row}`).handlers.on_hover(false, stale.cxOf(`doc-${row}`)),
    "a session is on it": () =>
      (state.terminals = [
        { address: "t1", state: "live", program: { name: "Claude Code", key: "claude", agent: true }, name: "report" },
      ]),
    "one goes": () => {
      delete files["new.md"];
      return load();
    },
    "a search finds a line": () => (docs.query = "first"),
    "the same row matches by title": () => (docs.query = "report"),
    "the search is cleared": () => (docs.query = ""),
  };
  for (const [what, change] of Object.entries(changes)) {
    await change();
    await settle();
    assert.deepEqual(stale(), [], what);
  }
});

test("the list's first draw stops on a busy computer and the rest comes a moment later, but nothing a search found goes away", async () => {
  const files = Object.fromEntries(
      Array.from({ length: 7 }, (_, i) => [`d${i}.md`, `# Doc number ${i}\n\nThe gate.\n`]),
    ),
    { docs, cx, draw } = await open(files),
    after = [];
  cx.timer.after = (ms, fn) => void (ms ? null : after.push(fn));
  docs.height = 1000;
  Object.defineProperty(docs.motion, "spent", { get: () => 40 });
  const shown = () => new Set(text(draw()).match(/Doc number \d/g)).size;
  assert.equal(shown(), 0);
  const later = () => after.splice(0).forEach((fn) => fn(cx));
  later();
  assert.equal(shown(), 7);
  docs.query = "gate";
  assert.equal(shown(), 7, "while it's typed");
  later();
  assert.equal(
    findAll(draw(), (node) => node.elementId?.startsWith("view-doc-")).length,
    7,
    "each hit can redraw on its own before typing pauses",
  );
  docs.query = "Doc number 3";
  assert.equal(shown(), 1, "the next keystrokes narrow the visible results");
  later();
  assert.match(text(draw()), /Doc number 3/);
  docs.query = "gate";
  assert.equal(shown(), 7, "before the other results have views again");
  later();
  docs.query = "The gate";
  docs.rowViews.views.clear();
  docs.scrolls.get("list").y = 500;
  assert.equal(shown(), 7, "scrolled, too");
});

test("the first draw back on the list has each row as it is by then, from another page or another tab", async () => {
  const waits = "# One\n\nVerdict: needs you: pick one.\n",
    its = { pane: "p1", tab: "tab1" },
    old = NOW - 4 * 86_400_000;
  for (const away of ["another page", "another tab"])
    for (const [body, says] of [
      ["# One\n\nVerdict: needs you: pick two.\n", /pick two/i],
      ["# One\n\nVerdict: good, nothing for you.\n", /nothing for you/i],
    ]) {
      const files = { "new.md": "# New\n\nText.\n", "one.md": waits };
      let saves = 0;
      const read = () =>
        Object.entries(files)
          .map(([name, text]) => `${name === "one.md" ? old + saves : NOW} ${text.length} ${PLANS}/${name}`)
          .join("\n");
      const { docs, draw, cx } = await open(files, {
        focused: its,
        panes: [{ ...its, mod: "tc-docs" }],
        shared: { "tc.docs": { since: 0, seen: {}, done: {} } },
        exec: async () => ({ code: 0, stdout: read(), stderr: "" }),
      });
      docs.show(null, cx);
      docs.isIn("p1");
      docs.isOpen = () => true; // What waits from before yesterday is unfolded.
      const after = [],
        run = () => {
          for (const fn of after.splice(0)) fn(cx);
        },
        tick = () => cx.ticks.forEach((fn) => fn(cx));
      cx.timer.after = (ms, fn) => void (ms || after.push(fn));
      cx.notify = () => {};
      const stale = keepRows(cx, docs.rowViews, () => {
          draw();
          run();
        }),
        row = () => text(find(draw(), `doc-${key("one.md")}`));
      assert.deepEqual(stale(), []);
      assert.match(row(), /pick one/i, away);
      run();
      if (away === "another page") docs.show("home", cx);
      else host.state.focused = { pane: "p9", tab: "tab9" };
      if (away === "another page") draw();
      run();
      tick();
      saves++;
      files["one.md"] = body;
      await docs.load(cx);
      await settle();
      tick();
      if (away === "another page") docs.show(null, cx);
      else host.state.focused = its;
      const first = row();
      run();
      assert.doesNotMatch(first, /pick one/i, away);
      assert.match(row(), says.source.includes("nothing") ? /One/ : says, away);
      assert.equal(row(), first, "and it stays so");
      run();
      assert.deepEqual(stale(), [], away);
    }
});

test("a right click on a doc whose card is up takes the card away, though the list never drew it", async () => {
  const { docs, cx, draw } = await open(DOCS),
    after = [];
  cx.timer.after = (_ms, fn) => void after.push(fn);
  cx.notify = () => {};
  const run = (at) => {
      for (const fn of after.splice(0)) fn(at);
    },
    stale = keepRows(cx, docs.rowViews, () => {
      draw();
      run(cx);
    }),
    id = `doc-${key("report.md")}`,
    inRow = (part) => find({ children: [draw()] }, part);
  stale();
  inRow(`row-${id}`).handlers.on_hover(true, stale.cxOf(id));
  for (let i = 0; i < 5; i++) run(stale.cxOf(id));
  assert.ok(inRow(`${id}-inside`), "its card is up");
  docs.askRow(
    docs.docs.find((doc) => `doc-${doc.key}` === id),
    { position: { x: 1, y: 1 } },
    cx,
  );
  assert.deepEqual(stale(), []);
  assert.equal(inRow(`${id}-inside`), null);
});

test("what every panel hears of a press waits until the page is in, or until you go on or close it", async () => {
  const { page, cx, face, needs } = await behind({ "two.md": "# Pick a day\n\nVerdict: needs you: pick one.\n" }),
    name = () => face()[0],
    tick = () => {
      for (const fn of cx.ticks) fn(cx);
    },
    left = () => Object.keys(docShown(page.me).left);
  page.show(key("two.md"), cx, true); // So the one to its right, which closing it goes to, isn't the one that asks.
  page.show(key("notes.md"), cx, true);
  page.arrivesUntil = 0;
  tick();
  assert.equal(name(), "Release notes");
  page.turn(1, key("report.md"), cx);
  tick();
  assert.equal(name(), "Release notes", "the press draws only its own page");
  page.arrivesUntil = 0;
  tick();
  assert.equal(name(), "The report");

  page.turn(1, key("asks.md"), cx);
  page.turn(-1, key("notes.md"), cx);
  assert.equal(name(), "Pick a font", "gone on from before it was in, it's still said");
  page.arrivesUntil = 0;
  tick();
  needs("asks.md", "two.md");
  page.turn(1, key("asks.md"), cx);
  page.arrivesUntil = 0;
  tick();
  page.turn(1, key("two.md"), cx);
  page.close(key("two.md"), cx);
  page.arrivesUntil = 0;
  tick();
  assert.deepEqual(
    left()
      .map((path) => path.split("/").at(-1))
      .sort(),
    ["asks.md", "two.md"],
    "and so is the one before a page you close at once",
  );
});

test("the menu at the end of a doc's row marks it done and not done, and a doc that asks for nothing has no such line", async () => {
  const asks = "# Phone\n\nVerdict: needs you: try it on your phone\n",
    { docs, draw, cx, row } = await open(
      { "ask.md": asks, "good.md": "# Good\n\nVerdict: good, nothing for you\n" },
      here,
    ),
    line = () => {
      row.pageMenu.setOpen(true, cx);
      return find(draw(), "mark-done");
    },
    needs = () => host.state.shared["tc.docs.needs"].map(({ title }) => title);
  docs.show(key("ask.md"), cx);
  for (const [says, left] of [
    ["Mark as done", []],
    ["Mark as not done", ["Phone"]],
  ]) {
    assert.equal(text(line()).trim(), says);
    click(line(), cx);
    assert.deepEqual(needs(), left);
  }
  docs.show(key("good.md"), cx);
  assert.equal(line(), null);
});

test("marking a doc read is in the menu at the end of its row, and not on the page", async () => {
  const page = await open(DOCS, here),
    { docs, draw, cx } = page,
    line = () => text(find(inMenu(page), "read-mark")).trim();
  docs.show(key("report.md"), cx);
  assert.equal(find(draw(), "read-mark"), null);
  assert.equal(line(), "Mark as read");
  click(find(inMenu(page), "read-mark"), cx);
  assert.deepEqual([statusOf(page, "report.md"), line()], ["read", "Mark as unread"]);
});

test("finding words in a doc is in that menu too, with its key", async () => {
  const page = await open(DOCS, here);
  page.docs.show(key("report.md"), page.cx);
  assert.equal(find(page.draw(), "find-open"), null);
  assert.match(text(find(inMenu(page), "find-open")), /^Find in this doc\s*⌘F$/);
});

test("the docs of running agents lead the list, new until you open them, and say what's new and where they stand", async () => {
  const good = (name, rest = "") => `# ${name}\n\nVerdict: good, nothing for you: with HQ\n\n${rest}`,
    files = {
      "other.md": "# Other\n\nWords.\n",
      "over.md": good("Over", "Done.\n"),
      "house.md": good("House", "Why.\n\n![one](a.png)\n\n## Where it stands\n\nDrawing the third one.\n"),
    };
  const label = { "tc.plan": `${PLANS}/house.md` };
  const page = await open(files, {
    terminals: [
      { address: "t7", name: "house", state: "live", status: "working", program: { agent: true }, labels: label },
    ],
  });
  host.state.shared["tc.docs.plans"] = [{ address: "t7", path: `${PLANS}/house.md`, title: "House", at: NOW }];
  const list = () => text(find(page.draw(), "docs-list"));
  assert.match(list(), /In progress.*House.*Drawing the third one\.1Unread.*Other.*Everything else.*Over/s);
  assert.equal(list().match(/House/g).length, 1, "and only there");
  const { state } = await loadMod("tc-docs/store.js"),
    mark = () => find(page.draw(), `mark-${key("house.md")}`),
    isBlue = () => findAll(mark(), (n) => style(n, "bg") === theme().unread).length === 1;
  const plans = host.state.shared["tc.docs.plans"];
  host.state.shared["tc.docs.plans"] = [];
  assert.match(list(), /Everything else.*House/s);
  assert.ok(isBlue(), "its agent closed before you opened it");
  find(page.draw(), `doc-${key("house.md")}`).handlers["on_mouse_down right"](
    { position: { x: 500, y: 300 } },
    page.cx,
  );
  page.draw();
  Object.assign(page.docs, { pane: { x: 0, y: 0, width: 1400, height: 900 }, height: 900 });
  assert.equal(text(find(page.draw(), "row-read")).trim(), "Mark as read", "the menu says what the dot does");
  page.docs.rowMenu.setOpen(false, page.cx);
  host.state.shared["tc.docs.plans"] = plans;
  assert.ok(isBlue());
  click(mark(), { ...page.cx, stop_propagation() {} });
  assert.equal(typeof state().seen[key("house.md")], "string", "its dot marks it read, though its verdict had it so");
  host.state.shared["tc.docs.plans"] = [];
  assert.ok(!list().includes("In progress"), "its agent closed");
});

test("a doc settled while the list is behind another tab isn't there in the first draw back, and one that goes in front of you shows its check", async () => {
  const asks = (title) => `# ${title}\n\nVerdict: needs you: pick one.\n`,
    files = { "one.md": asks("One"), "two.md": asks("Two"), "three.md": asks("Three") },
    its = { pane: "p1", tab: "tab1" };
  const { docs, draw, cx } = await open(files, {
    focused: its,
    panes: [{ ...its, mod: "tc-docs" }],
    shared: { "tc.docs": { since: 0, seen: {}, done: {} } },
  });
  docs.show(null, cx);
  docs.isIn("p1");
  const tick = () => cx.ticks.forEach((fn) => fn(cx)),
    cards = () =>
      ["one", "two", "three"].filter((name) => {
        const row = find(draw(), `doc-${key(`${name}.md`)}`);
        return row && /pick one/i.test(text(row));
      }),
    settle = async (name) => {
      files[`${name}.md`] = `# ${name}\n\nVerdict: good, nothing for you.\n`;
      await docs.load(cx);
    };
  assert.deepEqual(cards(), ["one", "two", "three"]);
  host.state.focused = { pane: "p9", tab: "tab9" };
  tick();
  await settle("one");
  tick();
  host.state.focused = its;
  const first = draw();
  assert.match(text(find(first, "docs-list")), /^(?:(?!need).)*2 docs? need you/s, "nor counted");
  assert.deepEqual(
    docs.motion.lists.get("needs").was.map(({ title }) => title),
    ["Two", "Three"],
  );
  await settle("two");
  draw();
  assert.deepEqual(
    docs.motion.lists.get("needs").was.map(({ title }) => title),
    ["Two", "Three"],
    "its check shows",
  );
});

test("the sidebar's page buttons are drawn again as the window's light changes", async () => {
  const { sayLight } = await loadMod("../shared/window-light.js"),
    { cx } = await open(DOCS, { props: SIDEBAR });
  let drew = 0;
  cx.notify = () => drew++;
  for (const stands of ["needs", "calm"]) {
    sayLight(stands);
    await settle();
  }
  assert.equal(drew, 2);
});

test("each new search result draws once, in its own view from the first frame", async (t) => {
  const counts = { apple: 20, pear: 22, plum: 21 },
    files = Object.fromEntries(
      Object.entries(counts).flatMap(([fruit, length]) =>
        Array.from({ length }, (_, i) => [`${fruit}-${i}.md`, `# ${fruit} ${i}\n`]),
      ),
    ),
    { docs, draw, cx } = await open(files, here),
    lines = t.mock.method(docs, "lineIn");
  docs.query = "none";
  draw();
  cx.soon(cx);
  for (const [query, count] of Object.entries(counts)) {
    docs.find.set_value(query);
    docs.find.listeners.change({}, cx);
    lines.mock.resetCalls();
    const page = draw();
    assert.equal(text(find(page, "docs-list")).match(new RegExp(query, "g"))?.length, count);
    cx.soon(cx);
    // One that's drawn by the list needs a second draw to put it in its own view.
    for (const { entity, drawn } of docs.rowViews.views.values()) if (!drawn) void entity[RAW].children;
    assert.equal(lines.mock.callCount(), count, query);
  }
});

test("a search row that needs another draw asks the page after the list's draw is over", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# Apples\n\nA lantern by the gate.\n" }, here);
  docs.query = "none";
  draw();
  cx.soon(cx);
  docs.query = "lantern";
  const timer = { ...cx.timer },
    page = docs.render({ ...cx, timer });
  let asked = 0;
  docs.activity.onPage = () => asked++;
  docs.linesNow.since = 0; // No room left for the matching line in this draw.
  timer.after = () => assert.fail("the row used the list's expired context");
  text(find(page, "docs-list"));
  assert.equal(asked, 1);
});

test("every found line comes within a few draws, also with a word that could be a day or how a doc stands", async (t) => {
  const files = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [`d${i}.md`, `# Doc ${i}\n\nA zebra to read in march, ${i}.\n`]),
    ),
    { docs, draw } = await open(files, here),
    real = Date.now,
    start = real();
  let now = start;
  t.after(() => (Date.now = real));
  for (const query of ["zebra", "zebra march", "zebra read"]) {
    docs.query = query;
    Date.now = () => (now += 1);
    let shown = "";
    for (let i = 0; i < 12; i++) shown = text(find(draw(), "docs-list"));
    Date.now = real;
    assert.equal(shown.match(/A zebra to read/g)?.length, 12, query);
  }
});

test("an unrelated save leaves the lines already found in the Docs list in place", async (t) => {
  const files = {
      "gate.md": "# Apples\n\nA lantern by the gate.\n",
      "tree.md": "# Pears\n\nA lantern by the tree.\n",
    },
    { docs, draw, cx } = await open(files, here),
    list = () => text(find(draw(), "docs-list"));
  docs.query = "lantern";
  list();
  const before = list();
  assert.equal(before.match(/A lantern by/g)?.length, 2, before);
  files["plums.md"] = "# Plums\n\nAlmost ripe.\n";
  await docs.load(cx);
  await settle();
  let now = Date.now();
  t.mock.method(Date, "now", () => (now += 5));
  assert.equal(list().match(/A lantern by/g)?.length, 2);
});

test("a comment's mark inside code hides nothing after it from a search", async () => {
  const { docs } = await open({ "a.md": "# Apples\n\nWrite `<!--` to start one.\n\nThe quokka lives here.\n" }, here);
  docs.query = "quokka";
  assert.deepEqual(
    docs.foundDocs().all.map(({ doc }) => doc.title),
    ["Apples"],
  );
});

test("a page that closes while it reads the docs' words leaves the rest to another's tick", async () => {
  const files = { "a.md": "# Apples\n\nA lantern.\n", "b.md": "# Pears\n\nA quokka.\n" },
    { docs, cx } = await open(files, here),
    real = Date.now,
    many = (query) => {
      docs.query = query;
      return docs.foundDocs().all.length;
    },
    closed = { ...cx, sleep: () => new Promise(() => {}) }, // Its wait never ends.
    { readWords } = docs;
  let now = real();
  assert.equal(many("quokka"), 1);
  docs.readWords = () => readWords.call(docs, { ...cx, spawn: (task) => void task(closed) });
  for (const name of ["a.md", "b.md"]) files[name] = files[name].replace(/A \w+/, "A wombat");
  Date.now = () => (now += 20); // Each look is past what one step may take, so every step waits.
  try {
    await docs.load(cx);
    await settle();
    docs.readWords = readWords;
    docs.keepWords(cx);
    for (let i = 0; i < 20; i++) await settle();
    assert.notEqual(many("wombat"), 2, "it isn't given up on at once");
    now += 6000;
    docs.keepWords(cx);
    for (let i = 0; i < 20; i++) await settle();
  } finally {
    Date.now = real;
  }
  assert.equal(many("wombat"), 2);
});

test("a doc's first photo goes over its title, or the one it names, and never a picture that's at its top already", async () => {
  const doc = (more) => `# Two\n\n## Where it stands\n\nIt's live.\n\n## The house\n\nWords.\n\n${more}\n`,
    { docs, draw, cx } = await open({
      "photo.md": doc("![a](shot.png)\n\nMore.\n\n![b](house.jpg)\n\n![c](yard.jpg)"),
      "named.md": doc("<!-- cover: shot.png -->\n\n![a](shot.png)\n\n![b](house.jpg)"),
      "shots.md": doc("![a](shot.png)"),
      "first.md": "# Two\n\n## Where it stands\n\nIt's live.\n\n![b](house.jpg)\n",
      "soon.md": doc("![c](yard.jpg)").replace("## The house", "Look at the glass:\n\n![b](house.jpg)\n\n## The house"),
    }),
    over = (name) => {
      docs.show(key(name), cx);
      draw();
      const at = docs.coverOf(docs.doc());
      return at < 0 ? null : docs.doc().blocks[at].src;
    };
  assert.deepEqual(
    ["photo.md", "named.md", "shots.md", "first.md", "soon.md"].map(over),
    ["house.jpg", "shot.png", null, null, "yard.jpg"], // The last would have the same picture twice on one screen.
  );
  docs.show(key("photo.md"), cx);
  click(find(draw(), "cover"), cx);
  assert.equal(docs.zoomed.set.index, docs.coverOf(docs.doc()), "a press opens it large, among the doc's others");
  docs.zoomed = null;
  docs.images.set(`${docs.doc().key}|house.jpg`, { hash: docs.doc().hash });
  assert.equal(find(draw(), "cover"), null, "one whose file is missing leaves no empty box");
});

test("all updates of a doc open under its result, by day, and close again", async () => {
  const files = { "one.md": topped(`${WHY}\n\n**What changed:** the total.`) },
    page = await open(files),
    at = (days) => new Date().setHours(12, 0, 0, 0) - days * 24 * 3_600_000;
  page.docs.versions.recordOf = () => ({
    last: {},
    all: Array.from({ length: 30 }, (_, i) => ({
      at: at(40 - i),
      says: `Part ${String.fromCharCode(97 + (i % 26))}${i} works`,
    })),
  });
  page.docs.show(key("one.md"), page.cx);
  assert.equal(updates(page).rows.length, 3);
  click(find(page.draw(), "all-updates"), page.cx);
  assert.deepEqual([updates(page).label, updates(page).rows.length], ["Latest updates", 23]);
  click(find(page.draw(), "more-updates"), page.cx);
  assert.equal(updates(page).rows.length, 31);
  click(find(page.draw(), "all-updates"), page.cx);
  page.docs.motion.folds.clear(); // Once they have folded away.
  assert.equal(updates(page).rows.length, 3);
});

test("the end of a long line on what changed is a press away, also in a doc with no history", async () => {
  const long = Array.from({ length: 6 }, (_, i) => `Part ${i} of it now says how many there are left.`).join(" "),
    page = await open({ "one.md": topped(`${WHY}\n\n**What changed:** ${long}`) }),
    shows = () => updates(page).rows.join(" ").includes("Part 5");
  page.docs.show(key("one.md"), page.cx);
  assert.equal(shows(), false);
  assert.match(text(find(page.draw(), "all-updates")), /Show more/);
  click(find(page.draw(), "all-updates"), page.cx);
  assert.equal(shows(), true);
});

test("the doc's own news stays in the open list under twenty newer updates", async () => {
  const page = await open({ "one.md": topped(`${WHY}\n\n**What changed:** the total.`) }),
    now = Date.now();
  page.docs.versions.recordOf = () => ({
    last: {},
    all: [{ at: now - 90 * 3_600_000, says: "the total" }].concat(
      Array.from({ length: 25 }, (_, i) => ({ at: now - (30 - i) * 60_000, says: `Step${i} number${i} works${i}` })),
    ),
  });
  page.docs.show(key("one.md"), page.cx);
  click(find(page.draw(), "all-updates"), page.cx);
  assert.equal(updates(page).rows.length, 23);
  assert.match(updates(page).rows[2], /The total$/, "the ones there were stay where they are");
});

const viewsIn = (el) => (el ? findAll(el, (n) => n.kind === "text_view") : []),
  pick = (view, words, cx, from = 0) =>
    view.handlers.on_selection_change(
      { text: words, range: { start: from, end: from + words.length }, position: { x: 200, y: 300 } },
      cx,
    );
const TAIL =
  " A Mac is untried, and so is a very narrow window with no room for the row of tabs at the top, however long that gets.";
const standing = (words) =>
  `# Two\n\n## Where it stands\n\n${words}\n\n## The order\n\n${"The same words stay here. ".repeat(12)}\n`;

test("copying what's new has both its line and the sections that changed", async () => {
  const page = await reread(
      "one.md",
      topped(WHY, "A list of rows."),
      topped(`${WHY}\n\n**What changed:** the total is right.`, "A list of columns."),
    ),
    many = viewsIn(find(page.draw(), "updates")).length;
  assert.equal(many, 2);
  for (let i = 0; i < many; i++) {
    const view = viewsIn(find(page.draw(), "updates"))[i];
    pick(view, view.arg.text.trimEnd(), page.cx);
  }
  assert.match(page.docs.copied(), /The total is right[\s\S]*The order/);
});

test("what's copied from the updates is in the order they're drawn, also when the doc's own news isn't new", async () => {
  const news = `${WHY}\n\n**What changed:** the total is right.`,
    page = await reread("one.md", topped(news, "A list of rows."), topped(news, "A list of columns.")),
    drawn = viewsIn(find(page.draw(), "updates")).map(({ arg }) => arg.text.trimEnd()),
    plain = (words) => words.replace(/\W/g, "");
  assert.equal(drawn.length, 2);
  assert.match(drawn[0], /The order/);
  for (const i of [0, 1]) pick(viewsIn(find(page.draw(), "updates"))[i], drawn[i], page.cx);
  assert.deepEqual(page.docs.copied().split("\n").filter(Boolean).map(plain), drawn.map(plain));
});

test("a match at the end of what's new is marked inside its words", async () => {
  const page = await open({ "one.md": topped(`${WHY}\n\n**What changed:** the total is right.`) });
  page.docs.show(key("one.md"), page.cx);
  const seen = page.docs.found;
  page.docs.found = function (t, doc, piece, of) {
    return of === "news" ? [[13, 19, "#fff"]] : seen.call(this, t, doc, piece, of);
  };
  const [view] = viewsIn(find(page.draw(), "updates"));
  assert.ok(view.arg.text.trimEnd().length >= 19, view.arg.text);
});

test("a comment on words taken out of either part of the first paragraph keeps them readable", async () => {
  for (const lead of ["The nav is live. ", ""]) {
    const page = await reread(
      "w.md",
      standing(`${lead}The nav takes three colors for the labels.${TAIL}`),
      standing(`${lead}The nav takes four colors for the labels.${TAIL}`),
    );
    page.docs.pane ??= { x: 0, y: 0 };
    const view = viewsIn(find(page.draw(), "tldr")).find((view) => view.arg.text.includes("three"));
    pick(view, "three", page.cx, view.arg.text.indexOf("three"));
    click(find(page.draw(), "comment-quote"), page.cx);
    assert.ok(page.docs.quotedOld?.range, lead || "in the result");
  }
});

test("however a first paragraph was rewritten, neither of its two parts is cut inside what's crossed out", async () => {
  const lines = [
      "The nav is live.",
      "A Mac is untried.",
      "It has seven tabs now.",
      "Search finds [short words](#the-order).",
      "**Nothing jumps** when it opens.",
      'You said "people drop off".',
      "Building the pool now.",
      "*It waits. And it works.*",
    ],
    ends = [];
  let seed = 7;
  const roll = (n) => ((seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff) >>> 12) % n,
    some = () => Array.from({ length: 1 + roll(4) }, () => lines[roll(lines.length)]);
  for (let i = 0; i < 60; i++) {
    let was = some(),
      now = [...was];
    now.splice(roll(now.length), roll(3), lines[roll(lines.length)]);
    if (!i) [was, now] = [["Building the pool now.", "It takes a day more."], ["The nav is live."]];
    if (was.join() === now.join()) continue;
    const page = await reread("w.md", standing(was.join(" ") + TAIL), standing(now.join(" ") + TAIL));
    for (const { arg } of viewsIn(find(page.draw(), "tldr")))
      for (const sign of ["~~", "\u200a", "\u2060"])
        ends.push([(arg.text.split(sign).length - 1) % 2, `${was.join(" ")} -> ${now.join(" ")}: ${arg.text}`]);
  }
  assert.deepEqual(
    ends.filter(([odd]) => odd).map(([, how]) => how),
    [],
  );
});

test("of the docs that need you only the first has the solid button", async () => {
  const doc = (n) =>
      `# Doc ${n}\n\nVerdict: needs you: pick one.\n\n## ${n}. Which menu?\n\n- **a. The list.** Short.\n- **b. The grid.** Nicer.\n`,
    { draw } = await open({ "a.md": doc(20), "b.md": doc(21) }),
    ids = findAll(draw(), (n) => /^act-/.test(n.elementId)).map((n) => n.elementId),
    buttons = ids.filter((id) => id.endsWith(".md"));
  assert.equal(buttons.length, 2);
  // Its dark rim is only on a solid one.
  assert.deepEqual(
    ids.filter((id) => id.endsWith("-sunk")),
    [`${buttons[0]}-sunk`],
  );
});

test("a doc that changed since you read it says what's new first in the list, and its card the rest and its summary", async () => {
  const doc = (live) => `# Nav\n\n## Where it stands\n\nThe menu is live${live}.\n`,
    { docs, draw, cx } = await reread("nav.md", doc(""), doc(" on a Mac")),
    id = key("nav.md"),
    row = () => text(find(draw(), `says-${id}`));
  docs.show(null, cx);
  assert.equal(row(), "The menu is live on a Mac.", "with no history of it, its summary");
  const from = Date.now();
  // The last one is what it's busy with, and the first was there when you read it.
  docs.versions.recordOf = () => ({
    all: [
      { at: from - 9 * 3600000, says: "The menu opens on hover" },
      { at: from + 1000, says: "The menu has icons" },
      { at: from + 2000, says: "Every row opens its page" },
      { at: from + 3000, says: "Checking it on a Mac" },
    ],
  });
  docs.versions.lines = new Map(); // As after a read of the history.
  assert.equal(row(), "Every row opens its page");
  const card = text(restOn(docs.cards, `doc-${id}`, draw, cx)).replaceAll("\u00a0", " ");
  assert.match(card, /The menu is live on a Mac\..*New since you read it.*The menu has icons/s);
  assert.doesNotMatch(card, /opens on hover|Checking it|Every row/, "nor what its row says");
});

test("a word stands right before its own time, however long another row's time is", async () => {
  const { docs, draw } = await open(KINDS_OF, { ...here, shared: readAll }),
    DAY = 86400000,
    found = (of, name) =>
      findAll(find(draw(), "docs-list"), (n) => of.test(text(n))).flatMap((n) => style(n, name) ?? []);
  // Today's "3:40pm", and "Mon 3:40pm" in the week's.
  docs.docs.forEach((doc, i) => (doc.at = NOW - [0, 0, 3][i] * DAY));
  docs.unfolded.add("day:Last 7 days");
  assert.deepEqual(found(/^(Research|Report)$/, "w"), [], "each is only as wide as it is");
  const [nav, stars, ...others] = found(/^(\w{3} )?\d+:\d\d[ap]m$/, "min_w");
  assert.deepEqual([stars, others], [nav, []], "a row for the nav folder, and one for the stars");
  assert.ok(nav < 60, "no row keeps room for another's longer time");
});

test("a card shows the top of a tall picture as wide as the card, and a small one whole", async () => {
  const { docs, draw, cx } = await open({ "nav.md": "# Nav\n\n![The menu](menu.png)\n" }, here);
  draw();
  const [doc] = docs.docs,
    shown = (width, height) => {
      docs.heldImage = () => ({ path: "/menu.png", size: { width, height } });
      docs.cards.asOpened = (_id, _key, ready) => ready;
      const { path, ...sizes } = docs.smallPicture(cx.theme(), `doc-${doc.key}`, doc, 300);
      return sizes;
    };
  const { wide } = shown(1000, 2000);
  assert.ok(wide > 250);
  assert.deepEqual(shown(1000, 2000), { wide, high: wide * 2, shows: 150 });
  assert.deepEqual(shown(80, 60), { wide: 80, high: 60, shows: 60 });
});
