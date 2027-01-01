// The tests here skip the clock ahead by most of an hour in all, and late at night that made today's docs yesterday's.
import "../../test/midday.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, rmSync, mkdirSync, realpathSync } from "node:fs";
import { execFile } from "node:child_process";
import { join } from "node:path";
import {
  FONT,
  restOn,
  host,
  loadMod,
  find,
  findAll,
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
import { tempFolder } from "../../test/temp-folder.mjs";
import { patience, until } from "../../test/patience.mjs";
import {
  DOCS,
  FRESH,
  KINDS_OF,
  LONG,
  NOW,
  PLANS,
  SESSION,
  SIDEBAR,
  app,
  asked,
  askedThen,
  bar,
  button,
  click,
  comes,
  context,
  day,
  docsMod,
  dress,
  finding,
  gone,
  here,
  hurry,
  inMenu,
  keeps,
  key,
  loads,
  lookOf,
  markDone,
  marked,
  move,
  moves,
  now,
  open,
  opened,
  openedIn,
  over,
  page,
  pass,
  passOn,
  pick,
  pinnable,
  press,
  pressed,
  readAll,
  reread,
  rested,
  row,
  runs,
  says,
  settle,
  sidebarAt,
  skipped,
  statusOf,
  tabbed,
  two,
  waiting,
  skip,
} from "../../test/panel.fixture.mjs";

const oneNew = (tree) => /^1 change since you read it/.test(text(find(tree, "since-read") ?? {}));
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
test("a page goes along with a fold of the sidebar, and never counts a drag of its edge twice", async (t) => {
  const { docs, draw } = await open(),
    { tell } = await loadMod("../shared/tell.js"),
    { window } = globalThis,
    edge = (px) => (host.state.layout = { id: "root", children: [{ id: "sidebar", size: { px } }] });
  t.after(() => (globalThis.window = window));
  globalThis.window = { ...window, viewport_size: () => ({ width: 1600, height: 900 }) };
  let presses = Date.now();
  for (const [gap, from, to] of [
    [8, 400, 396],
    [8, 400, 399],
    [0, 400, 406],
  ]) {
    edge(from);
    docs.width = 1600 - from - gap;
    draw();
    // Herdr says the page's size in the drag, and the sidebar's only as it ends.
    docs.width = 1600 - to - gap;
    draw();
    edge(to);
    draw();
    assert.equal(docs.width, 1600 - to - gap, `${from} to ${to}`);
    tell("tc.sidebar.goes", (presses += 1));
    draw(); // A busy computer can draw it before the layout has the new edge.
    edge(300);
    draw();
    assert.equal(docs.width, 1300 - gap, "a press is there at once");
    edge(304);
    docs.width = 1296 - gap;
    draw();
    assert.equal(docs.width, 1296 - gap, "and counts for one move of the edge");
  }
  // Two presses right after each other can leave the edge where it was.
  tell("tc.sidebar.goes", Date.now() - 5000);
  draw();
  docs.width = 1292;
  draw();
  edge(300);
  docs.width = 1292;
  draw();
  assert.equal(docs.width, 1292, "a press from before has no say in a later drag");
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
  skip(2); // Another press is at another moment.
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
const isFill = (n) => style(n, "bg") === FRESH;
const filled = (node) =>
  findAll(
    node,
    (n) => /^(?:piece|tldr)-.*\|(?:new-)?[1-9]\d*$/.test(String(n.elementId ?? "")) && findAll(n, isFill).length > 0,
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
  assert.deepEqual([700, 410, 270].map(short), [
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
  assert.deepEqual([700, 445].map(says), ["2 not seen yet", ""]);
  assert.equal(text(find(draw(), "highlights")), "2 changes");
  find(draw(), "changes-next").handlers.on_click({}, page.cx);
  assert.deepEqual(
    [700, 445, 405].map((width) => says(width).replace(/ since .*/, " since")),
    ["1 of 2Words added", "1 of 2", "1 of 2"],
  );
});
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
test("the sidebar's line goes without an error", async () => {
  const { docs, cx } = await open(DOCS, { props: SIDEBAR });
  docs.close(cx);
});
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
test("by kind, More holds recent overflow, Older holds older docs and a kind never opens empty", async () => {
  const plans = Array.from({ length: 12 }, (_, i) => [`p${i}/plan.md`, `# Plan ${i}\n\nVerdict: good.\n`]),
    { docs, draw, cx } = await open(
      { ...Object.fromEntries(plans), "nav/report-nav.md": "# Report: nav\n\nDone.\n" },
      { ...here, shared: readAll },
    );
  for (const d of docs.docs) d.at = NOW - (d.title === "Plan 11" || d.title === "Report: nav" ? 5 : 0) * 86400000;
  docs.runCommand("press=view=kind", cx);
  const list = () => find(draw(), "docs-list"),
    rows = () => findAll(list(), (n) => /^doc-~.*\.md$/.test(n.elementId ?? "")).length;
  assert.match(text(list()), /More3Older1/);
  assert.ok(find(list(), `doc-${key("nav/report-nav.md")}`));
  assert.equal(rows(), 9);
  click(find(list(), "more-rest:kind:plan"), cx);
  assert.equal(rows(), 12);
  assert.equal(find(list(), `doc-${key("p11/plan.md")}`), null);
  click(find(list(), "more-older:plan"), cx);
  assert.equal(rows(), 13);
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
  skip(2000);
  draw();
  leave("older.md");
  assert.ok(!folding(), "the pointer is on its way somewhere");
  skip(60_000);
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
