import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, existsSync, rmSync, mkdirSync, realpathSync } from "node:fs";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { FONT, restOn, host, loadMod, nested, find, findAll, fontOf, text, style, storage, theme, kids } from "../../test/fake-host.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { InputState, ScrollHandle } from "../../test/fake-modules/gpui-base.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { hush } from "../../shared/quiet.js";

// Runs what the page starts in the background until it waits on something the test doesn't give.
const settle = () => new Promise((resolve) => setImmediate(resolve));
function context() {
  const cx = { new: (View, props) => nested(View, props, cx), notify() {}, theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }), stop_propagation() {}, open_url(url) { host.ran.push(["open_url", url]); }, ticks: [] };
  cx.sleep = () => Promise.resolve();
  cx.spawn = (fn) => { fn(cx); };
  cx.focus_handle = () => ({ focus() { host.ran.push(["page.focus"]); }, is_focused: () => false });
  cx.timer = { every: (_ms, fn) => cx.ticks.push(fn), after(ms, fn) { if (!ms) cx.soon = fn; } };
  return cx;
}

const PLANS = "/fake/home/.claude/plans";
// The clock starts at noon, since the tests skip it ahead by most of an hour in all, and late at night that made today's docs yesterday's.
const fromNoon = new Date().setHours(12, 0, 0, 0) - Date.now(), clockNow = Date.now;
Date.now = () => clockNow() + fromNoon;
const NOW = Date.now();
const DOCS = {
  "asks.md": "# Pick a font\n\nVerdict: needs you: pick one of the two.\n\nSee [the report](report.md) or [a site](https://example.com).\n\n## One\n\na\n\n## Two\n\nb\n\n## Three\n\nc\n",
  "report.md": "# The report\n\nVerdict: keep the old font.\n\nFirst line.\n\nSecond line.\n",
};

const here = { spaces: [{ id: "s1", active: true, tabs: [{ id: "tab1" }, { id: "tab2" }] }] };

// The part of the sidebar for the page buttons, which hears the commands too.
const ROW = { part: "row" };
const sidebarAt = (width, px = 178) => ({ id: "root", children: [{ id: "sidebar", size: { px: width }, children: [{ id: "pages", size: { px } }] }] });
// The page over these files. `files` can change between loads, as a save would, and one that did has a later time.
async function open(files = DOCS, { width = 1400, ...state } = {}) {
  const last = new Map(), saves = (name, body) => { const was = last.get(name), n = was && was.body !== body ? was.n + 1 : was?.n ?? 0; last.set(name, { body, n }); return n; };
  const read = () => Object.entries(files).map(([name, body], i) => `${NOW - i * 1000 + saves(name, body)} ${body.length} ${PLANS}/${name}`).join("\n");
  host.reset({
    appHome: tempFolder("docs-test-"),
    window: { platform: "macos", visible: true },
    exec: async () => ({ code: 0, stdout: read(), stderr: "" }),
    readTextFile: async (path) => files[path.slice(PLANS.length + 1)] ?? null,
    ...(state.props === ROW && { layout: sidebarAt(48) }), // Folded, where the part has the page buttons.
    ...state,
  });
  hush(0); // The last test's page can still be sliding.
  return page(width);
}
let docsMod = null; // The module the last page came from, for a second page that shares it.
async function page(width = 1400) {
  const loaded = await loadMod("tc-docs/main.js"), Docs = loaded.default;
  docsMod = async () => loaded;
  const cx = context(), docs = new Docs();
  docs.init(null, cx); docs.born = Infinity; // As if made for whatever a test asks it.
  docs.pieces.ahead = Infinity; // The whole doc, so a test finds any piece of it.
  await settle();
  docs.width = width;
  const { PageBar } = await loadMod("../shared/page-bar.js"), row = new PageBar(cx);
  return { docs, cx, row, files: host.state, draw: () => withRow(docs, row, cx) };
}
// The page under the row that tc-pane draws in its header, whose presses the page hears at once.
function withRow(docs, row, cx) {
  const page = docs.render(cx);
  if (docs.row || docs.sender) return page; // Neither has one.
  row.width = docs.width; row.press = (command) => docs.runCommand(`press=${command}`, cx);
  const drawn = row.draw(row.motion.on(theme(), cx), { pane: "p2", tab: docs.at }, docs.bar(), cx);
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
// Presses Mark as done on a red card, which is there for a press only once the pointer is on the card.
function markDone(draw, id, cx) {
  find(draw(), `card-${id}-lift`).handlers.on_hover(true, cx);
  click(find(draw(), `done-${id}`), cx);
}

test("each doc's questions and summary are read with its file, so no later step reads them for every doc at once", async () => {
  // The page's own copies of these, which keep what they read.
  const { docs } = await open(), { questionsIn } = await import("./questions.js"), { aboutOf } = await import("./about.js");
  for (const doc of docs.docs) {
    const { blocks } = doc;
    Object.defineProperty(doc, "blocks", { configurable: true, get() { throw new Error("read again"); } });
    try { assert.deepEqual([questionsIn(doc), Boolean(aboutOf(doc).kind)], [[], true]); } finally { Object.defineProperty(doc, "blocks", { value: blocks, writable: true, enumerable: true, configurable: true }); }
  }
});

// Loads of the docs whose waits a test ends itself: `load()` starts one, with its own waits in `load.waits`. Each look at
// the clock is `ms` after the last, so with the usual 50 every step of the reading has taken long enough for a wait.
async function loads(t, ms = 50) {
  const was = Date.now.under ?? Date.now, clock = { at: was(), ms }; // A test can start two of these, over the clock the file keeps.
  Date.now = Object.assign(() => (clock.at += clock.ms), { under: was }); t.after(() => { Date.now = was; });
  const { loadDocs } = await loadMod("tc-docs/store.js");
  const load = () => { const waits = [], done = loadDocs(() => new Promise((go) => waits.push(go))); return { waits, done }; };
  const finish = async (...all) => {
    let pauses = 0;
    for (let quiet = 0; quiet < 5; ) { await settle(); const one = all.find(({ waits }) => waits.length); if (one) { quiet = 0; pauses++; one.waits.shift()(); } else quiet++; }
    return pauses;
  };
  return { load, finish, clock };
}

test("a doc is read over a few steps with a pause between", async (t) => {
  await open({ "long.md": "# Long\n\n## One\n\na\n" });
  const { load, finish } = await loads(t);
  assert.equal(await finish(load()), 7);
});

test("docs are read one after another, with a pause only once they've taken a while, so the window can draw", async (t) => {
  const files = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`d${i}.md`, `# Doc ${i}\n\na\n`]));
  await open(files);
  const { load, finish } = await loads(t), slow = load();
  for (let i = 0; i < 5; i++) { await settle(); assert.ok(slow.waits.length <= 1, `${slow.waits.length} docs wait together`); if (i > 1) slow.waits.shift()?.(); }
  await finish(slow); assert.equal((await slow.done).length, 8);
});

test("a pause starts the count again, so the next few steps go on without one", async (t) => {
  await open(Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`d${i}.md`, `# Doc ${i}\n\na\n`])));
  const every = await loads(t), often = await every.finish(every.load());
  const some = await loads(t, 3), pauses = await some.finish(some.load());
  assert.ok(pauses > 2 && pauses < often / 2, `${pauses} pauses, and ${often} with one after every step`);
});

test("two pages loading at once leave a gap after each other's work, so the window can draw", async (t) => {
  await open(Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`d${i}.md`, `# Doc ${i}\n\na\n`])));
  const { load, finish, clock } = await loads(t), one = load(), two = load();
  for (let i = 0; i < 5 && !(one.waits.length && two.waits.length); i++) await settle();
  assert.deepEqual([one.waits.length, two.waits.length], [1, 1]);
  one.waits.shift()(); await settle(); assert.equal(one.waits.length, 1, "the first went on and stopped again");
  clock.ms = 1; two.waits.shift()(); await settle();
  const was = clock.at; assert.equal(two.waits.length, 1, "it waits again");
  clock.at += 20; two.waits.shift()(); await settle();
  assert.ok(clock.at - was > 25, "and then goes on"); // It looks at the clock as it reads.
  await finish(one, two); assert.equal((await two.done).length, 6);
});

test("a file that can't be read while an earlier doc still is costs only itself", async (t) => {
  const files = { "a.md": "# A\n\na\n", "b.md": "# B\n\nb\n", "c.md": "# C\n\nc\n" };
  await open(files);
  const read = host.state.readTextFile, bad = (name, fail) => { host.state.readTextFile = (path) => (path.endsWith(name) ? fail() : read(path)); };
  for (const fail of [() => Promise.reject(new Error("locked")), () => { throw new Error("locked"); }]) {
    bad("b.md", fail);
    const { load, finish } = await loads(t), one = load();
    for (let i = 0; i < 5; i++) await settle(); // The first is held at a wait as the second fails.
    assert.equal(one.waits.length, 1);
    await finish(one); assert.deepEqual((await one.done).map((doc) => doc.title), ["A", "C"]);
  }
});

test("docs that take no time to read are read without a pause", async (t) => {
  await open({ "a.md": "# A\n\na\n", "b.md": "# B\n\nb\n" });
  const { load, finish } = await loads(t, 0), quick = load();
  assert.equal(await finish(quick), 0); assert.equal((await quick.done).length, 2);
});

test("pages that load at once read each doc once between them, also when one of them closes midway", async (t) => {
  await open({ "long.md": "# Long\n\n## One\n\na\n" });
  const { load, finish } = await loads(t), one = load(), two = load(), three = load();
  await settle(); await settle();
  one.waits.length = 0; // It closed, so its wait never ends.
  assert.ok(await finish(two, three) <= 8); // Each reading it whole takes 14.
  const [[a], [b]] = await Promise.all([two.done, three.done]);
  assert.equal(a, b); assert.equal(a.title, "Long");
});

test("a load that ends after a newer one doesn't bring back what the doc said before", async (t) => {
  const files = { "a.md": "# Old\n\nold\n" };
  await open(files);
  const { load, finish } = await loads(t), slow = load();
  await settle(); await settle(); await settle();
  files["a.md"] = "# New\n\nnew\n";
  const quick = load(); await finish(quick); const [now] = await quick.done;
  await finish(slow); await slow.done;
  const next = load(); await finish(next); const [then] = await next.done;
  assert.equal(now.title, "New"); assert.equal(then.blocks, now.blocks);
});

test("the list names what needs you, and marking it done clears it until the ask changes", async () => {
  const files = { ...DOCS };
  const { docs, draw, cx } = await open(files);

  assert.ok(says(draw(), "1 doc needs you"));
  hurry(cx); markDone(draw, key("asks.md"), cx); over(draw);

  assert.ok(says(draw(), "Nothing needs you"));

  files["asks.md"] = files["asks.md"].replace("pick one of the two", "approve the new font instead");
  await docs.load(cx);

  assert.ok(says(draw(), "1 doc needs you"));
});

test("a doc's title takes a little of its verdict's color, which goes once the ask is done", async () => {
  const { docs, draw, cx } = await open({ ...DOCS, "notes.md": "# Notes\n\nNo verdict here.\n",
    "later.md": "# Later\n\nVerdict: paused for the night.\n\nText.\n", "good.md": "# Good\n\nVerdict: good, nothing for you\n\nText.\n", "free.md": "# Free\n\nVerdict: it depends on the font.\n\nText.\n" });
  const t = theme();
  const behind = (name) => {
    docs.show(key(name), cx);
    const header = find(draw(), `piece-${key(name)}|0`);
    // Later children draw over earlier ones, so the words come last.
    assert.ok(says(header[RAW].children.at(-1), docs.doc().title));
    return findAll(header, (n) => style(n, "opacity") === 1).flatMap((tint) => findAll(tint, (n) => n.kind === "paint_path" && n.arg?.stops)).map((n) => n.arg.stops[0].color.replace(/14$/, ""));
  };

  assert.deepEqual(behind("asks.md"), [t.needs]);
  assert.deepEqual(behind("good.md"), [t.finished]);
  const dots = (name) => { docs.show(key(name), cx); return findAll(find(draw(), `piece-${key(name)}|0`), (n) => style(n, "bg") === t.needs && style(n, "size") === 8).length; };
  assert.deepEqual([dots("asks.md"), dots("good.md")], [1, 0]);
  for (const plain of ["notes.md", "later.md", "free.md"]) assert.deepEqual(behind(plain), [], plain);

  docs.show(key("asks.md"), cx);
  docs.runCommand("done", cx);
  assert.deepEqual(behind("asks.md"), []);
});

test("with no docs the list says what will show up there", async () => {
  const { draw } = await open({});

  assert.ok(says(draw(), "No docs yet"));
});

test("a listing that fails says so and can be tried again", async () => {
  const { draw } = await open(DOCS, { exec: async () => { throw new Error("no shell"); } });

  assert.ok(says(draw(), "Couldn't read your docs"));
  assert.ok(find(draw(), "retry"));
});

// Time passing on the page, in seconds, with the pointer moving over it or not.
function pass(seconds, { docs, draw, cx }, moving = true) {
  for (let i = 0; i < seconds * 5; i++) { if (moving) find(draw(), "docs").handlers.on_mouse_move({}, cx); docs.reading(cx); }
}
const statusOf = (page, name) => { const { seen } = host.state.shared["tc.docs"], doc = page.docs.doc(key(name)); return seen[doc.key] === doc.hash ? "read" : "unread"; };

test("a glance at a doc keeps its dot, and reading it for a while clears it", async () => {
  const page = await open(DOCS, here);
  page.docs.show(key("report.md"), page.cx);
  page.docs.scrolls.get(key("report.md")).content = 4000;
  pass(25, page); page.docs.show(null, page.cx);
  assert.equal(statusOf(page, "report.md"), "unread");
  page.docs.show(key("report.md"), page.cx);
  pass(90, page, false);
  assert.equal(statusOf(page, "report.md"), "unread", "left open with nobody there");
  pass(26, page);
  assert.equal(statusOf(page, "report.md"), "read");
});

test("a glance at a worker's report leaves it read, and filed again after that it isn't", async () => {
  for (const before of [undefined, "an older version"]) {
    const name = "report-nav.md", files = { ...DOCS, [name]: "# Report: nav\n\nThe menu works.\n" }, page = await open(files, here);
    if (before) host.state.shared["tc.docs"] = { ...host.state.shared["tc.docs"], seen: { [key(name)]: before } };
    page.docs.show(key(name), page.cx);
    pass(1, page); page.docs.show(null, page.cx);
    assert.equal(statusOf(page, name), "read");
    files[name] += "\nThe tests pass too.\n"; await page.docs.load(page.cx);
    assert.equal(statusOf(page, name), "unread");
  }
});

test("ten seconds is enough with five of them at the end, but a flick to the end isn't", async () => {
  const page = await open(DOCS, here);
  page.docs.show(key("report.md"), page.cx);
  const scroll = page.docs.scrolls.get(key("report.md"));
  scroll.content = 4000;
  pass(9, page); scroll.y = 3500; pass(4, page); scroll.y = 0; pass(1, page); scroll.y = 3500; pass(4, page);
  assert.equal(statusOf(page, "report.md"), "unread");
  pass(2, page);
  assert.equal(statusOf(page, "report.md"), "read");
});

test("a doc back on screen after a reload isn't read until someone is there", async () => {
  const first = await open(DOCS, here); first.docs.show(key("asks.md"), first.cx);
  const docs = new (await docsMod()).default(), cx = context(), page = { docs, cx, draw: () => docs.render(cx) };
  docs.init(null, cx); await settle(); docs.width = 1400;
  assert.equal(page.docs.active, key("asks.md"));
  page.docs.scrolls.get(key("asks.md")).content = 300;
  pass(90, page, false);
  assert.equal(statusOf(page, "asks.md"), "unread");
  pass(8, page);
  assert.equal(statusOf(page, "asks.md"), "unread");
  pass(3, page);
  assert.equal(statusOf(page, "asks.md"), "read");
});

test("an ask marked done isn't new any more", async () => {
  const page = await open(DOCS, here);
  markDone(page.draw, key("asks.md"), { ...page.cx, stop_propagation() {} });
  assert.equal(statusOf(page, "asks.md"), "read");
});

test("a click on a doc's dot marks it read without opening it", async () => {
  const page = await open(DOCS, here);
  let stopped = 0;
  click(find(page.draw(), `mark-${key("report.md")}`), { ...page.cx, stop_propagation() { stopped++; } });
  assert.deepEqual([statusOf(page, "report.md"), page.docs.active, stopped], ["read", null, 1]);

  click(find(page.draw(), `mark-${key("report.md")}`), page.cx);
  assert.deepEqual([statusOf(page, "report.md"), page.docs.active], ["unread", null], "and again marks it unread");
});

test("a doc marked unread by hand stays unread until it's left and read again", async () => {
  const files = { ...DOCS }, page = await open(files, here), name = "report.md", { docs, cx } = page;
  docs.show(key(name), cx);
  pass(31, page);
  assert.equal(statusOf(page, name), "read");

  click(find(page.draw(), "read-mark"), cx);
  pass(90, page);
  assert.equal(statusOf(page, name), "unread");
  click(find(page.draw(), `tab-${key(name)}`), cx);
  pass(90, page);
  assert.equal(statusOf(page, name), "unread", "its own tab clicked");
  files[name] += "\nA new line.\n"; await docs.load(cx);
  pass(90, page);
  assert.equal(statusOf(page, name), "unread", "saved meanwhile");
  assert.ok(text(find(page.draw(), "open-docs")).includes("The report"), "and its tab stays");
  localStorage.setItem("looked", JSON.stringify({ [key(name)]: Date.now() - 3 * 86400000 }));
  docs.show(null, cx); localStorage.setItem("looked", JSON.stringify({ [key(name)]: Date.now() - 3 * 86400000 })); await docs.load(cx);
  assert.deepEqual(docs.open, [key(name)], "nor is it tidied away days later");
  docs.show(key(name), cx);

  docs.show(null, cx);
  assert.ok(text(find(page.draw(), "docs-list")).includes("Worth reading"));
  docs.show(key(name), cx);
  pass(25, page);
  assert.equal(statusOf(page, name), "unread");
  pass(6, page);
  assert.equal(statusOf(page, name), "read");
  click(find(page.draw(), "read-mark"), cx);
  pass(90, page);
  assert.equal(statusOf(page, name), "unread", "marked again in the visit that read it");
  click(find(page.draw(), "read-mark"), cx);
  assert.equal(statusOf(page, name), "read", "the button goes both ways");
});

test("whether a doc is read is said and changed under its title, not among the toolbar's view tools", async () => {
  const { docs, draw, cx } = await open(DOCS, here), t = theme(), mark = () => find(draw(), "read-mark"), look = () => [text(mark()).trim(), style(mark(), "w"), style(findAll(mark(), (n) => style(n, "size") === 8)[0], "bg")];
  docs.show(key("report.md"), cx);
  for (const width of [1400, 420]) {
    docs.width = width;
    const [, wide] = look();
    for (const [says, color] of [["Mark as read", t.unread], ["Mark as unread", `${t.dim}80`]]) {
      assert.deepEqual(look(), [says, wide, color], `${width}`);
      click(mark(), cx);
    }
  }
});

test("switching a doc to unread shows what changed after the switch, so the switch stays put", async () => {
  // Its own name, since what was read is remembered across the tests here.
  const name = "put.md", files = { [name]: DOCS["report.md"] }, page = await open(files, here), { docs, draw, cx } = page;
  docs.show(key(name), cx); pass(31, page);
  files[name] = files[name].replace("Second line.", "A longer second line.");
  await docs.load(cx); pass(31, page);
  docs.close(key(name), cx); docs.show(key(name), cx);
  assert.equal(find(draw(), "highlights"), null);
  click(find(draw(), "read-mark"), cx);
  // Nothing before it is about what changed, so nothing pushes it.
  const [line] = findAll(draw(), (n) => n[RAW].children.some((c) => c?.elementId === "read-mark")).slice(-1), said = kids(line).map((n) => text(n));
  assert.match(said.join("|"), /^Updated [^|,]+min read\|Mark as read\|1 change since you read it(\||$)/);
});

test("a doc marked unread in one page isn't read by another page that had read it", async () => {
  const first = await open(DOCS, here), cx = context(), name = "report.md";
  first.docs.show(key(name), first.cx);
  pass(31, first);

  globalThis.localStorage = storage();
  const waiting = new (await docsMod()).default();
  waiting.init(null, cx); await settle(); waiting.width = 1400;
  waiting.show(key(name), cx);
  click(find(waiting.render(cx), "read-mark"), cx);
  pass(90, first);
  assert.equal(statusOf(first, name), "unread");
});

test("marking a doc unread brings back what had changed in it", async () => {
  // Its own name, since what was read is remembered across the tests here.
  const name = "again.md", files = { [name]: DOCS["report.md"] }, page = await open(files, here), { docs, draw, cx } = page;
  docs.show(key(name), cx); pass(31, page);
  files[name] = files[name].replace("Second line.", "A longer second line.");
  await docs.load(cx); pass(31, page);
  click(find(draw(), "read-mark"), cx);
  assert.ok(oneNew(draw()));
  docs.close(key(name), cx); docs.show(key(name), cx); pass(31, page);
  assert.ok(oneNew(draw()), "still marked as it's read again");
  docs.close(key(name), cx); docs.show(key(name), cx);
  assert.ok(!oneNew(draw()));
  click(find(draw(), "read-mark"), cx);
  assert.ok(oneNew(draw()), "opened again since, and they still come back");
});

test("each row has one mark, red when it needs you, blue when it's unread and gray once it's read", async () => {
  const { docs, row, draw, cx } = await open(DOCS, here), t = theme(), dot = (name) => style(findAll(find(draw(), `doc-${key(name)}`), (n) => style(n, "size") === 8)[0], "bg");
  assert.deepEqual([dot("asks.md"), dot("report.md")], [t.needs, t.unread]);
  click(find(draw(), `mark-${key("report.md")}`), cx);
  assert.equal(dot("report.md"), `${t.dim}80`);
  assert.equal(find(draw(), `mark-${key("asks.md")}`).handlers.on_click, undefined, "red stays until it's answered or marked done, so it isn't a button");
  assert.equal(findAll(find(draw(), "docs-list"), (n) => n.kind === "svg" && /check/.test(n.arg)).length, 0, "no second mark in a row");
});

// Whether an open doc's tab is in the row and none of it out of view.
function tabShows({ docs, row }, tree, key) { return Boolean(find(tree, `tab-${key}`)) && row.strip.shows(docs.tabbed().findIndex((doc) => doc.key === key)); }

// Holds the list of an open doc's tab open, as a press on the tab you're on does, and has its rows' ids in order.
function listUnder({ row, draw, cx }, name) {
  draw(); row.asks.held = null; row.asks.press(`tab-${key(name)}`, cx);
  const tree = draw();
  return { tree, ids: findAll(tree, (n) => /^(ask|also)-/.test(n.elementId ?? "")).map((n) => n.elementId).filter((id) => !id.endsWith("-lit")) };
}
test("in a narrow pane the doc being read is a title, whose list has the others, and full width says what it needs", async () => {
  const page = await open(DOCS, here), { docs, row, draw, cx } = page;
  docs.show(key("asks.md"), cx); docs.show(key("report.md"), cx);
  const tabs = () => { const tree = draw(); return docs.tabbed().filter(({ key }) => find(tree, `tab-${key}`)).map(({ key }) => key); };
  const wide = () => { row.look.open = true; const said = text(find(draw(), "full-width")); row.look.open = false; return said; };
  assert.deepEqual([tabs(), wide()], [[key("asks.md"), key("report.md")], "Full width"]);
  docs.width = 430; row.room = 180;
  assert.deepEqual([tabs(), wide()], [[key("report.md")], "Full widthNeeds a wider pane"]);
  const { tree, ids } = listUnder(page, "report.md");
  assert.deepEqual(ids, [`also-${key("asks.md")}`]);
  assert.ok(says(tree, "Also open"));
  click(find(tree, ids[0]), cx);
  assert.deepEqual([docs.active, tabs(), row.asks.held], [key("asks.md"), [key("asks.md")], null]);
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

test("a change stays marked while it is being read, and is gone when the doc is opened again", async () => {
  const files = { ...DOCS };
  const { docs, draw, cx } = await open(files);
  click(find(draw(), `doc-${key("report.md")}`), cx);
  pass(31, { docs, draw, cx });
  files["report.md"] = files["report.md"].replace("Second line.", "A longer second line.");
  await docs.load(cx);
  pass(31, { docs, draw, cx });

  assert.ok(oneNew(draw()), "still marked once read");

  docs.close(key("report.md"), cx);
  click(find(draw(), `doc-${key("report.md")}`), cx);

  assert.ok(!oneNew(draw()));
});

// The pieces of the open doc that are all new, with the blue behind them, and the lines of its TL;DR that are.
const { dress, lookOf } = await loadMod("../shared/look.js"), FRESH = lookOf(dress(theme())).fresh;
const isFill = (n) => style(n, "bg") === FRESH;
const filled = (node) => findAll(node, (n) => /^(?:piece|tldr)-.*\|[1-9]\d*$/.test(String(n.elementId ?? "")) && findAll(n, isFill).length > 0);
// The new words among old ones, with it behind them.
const tinted = (node) => findAll(node, (n) => n.arg?.text)
  .flatMap((n) => n.calls.filter(([name, args]) => name === "highlight_range" && args[2] === FRESH).map(([, [from, to]]) => n.arg.text.slice(from, to)));

test("the highlights on what changed go off and on from the button beside the count, until the doc is closed", async () => {
  const name = "toggled.md", files = { [name]: DOCS["report.md"] }, page = await open(files, here), { docs, draw, cx } = page;
  docs.show(key(name), cx); pass(31, page);
  assert.equal(find(draw(), "highlights"), null, "nothing changed, so no button");
  files[name] = files[name].replace("Second line.", "Third line.");
  await docs.load(cx);
  assert.equal(filled(draw()).length, 1);

  click(find(draw(), "highlights"), cx);
  assert.equal(filled(draw()).length, 0);
  assert.ok(oneNew(draw()), "the line stays");
  docs.show(null, cx); docs.show(key(name), cx);
  assert.equal(filled(draw()).length, 0, "back from the list");
  click(find(draw(), "highlights"), cx);
  assert.equal(filled(draw()).length, 1);

  click(find(draw(), "highlights"), cx);
  docs.close(key(name), cx); docs.show(key(name), cx);
  assert.equal(filled(draw()).length, 1, "opened again");
});

test("the card on what changed names each section once, and goes to its first change", async () => {
  const was = ["# Long", "Top.", "## Setup", "a", "b", "c", "d", "e", "## End", "f", "## Setup", "g", "h"].join("\n\n");
  const page = await reread("long.md", was, was.replace(/^([acefg])$/gm, "$1!")), { docs, cx } = page;
  const rows = () => { const card = docs.sinceRead(theme(), docs.doc(), true); return findAll(card, (n) => /^since-\d+$/.test(n[RAW].elementId ?? "")); };
  assert.deepEqual(rows().map((n) => text(n)), ["Setup", "End", "Setup"], "two sections may share a name");
  click(rows()[1], cx); docs.motion.asides.clear(); assert.equal(page.bar(), "4 of 5");
});

// The card on what changed, with the pointer on the words that open it.
const sinceCard = (docs, draw, name, cx) => restOn(docs.cards, `since-${key(name)}`, draw, cx);

test("the words that say what's new are the switch for showing it, and say what a click does", async () => {
  const name = "quiet.md", files = { [name]: DOCS["report.md"] }, page = await open(files, here), { docs, draw, cx } = page;
  docs.show(key(name), cx); pass(31, page);
  files[name] = files[name].replace("Second line.", "Third line."); await docs.load(cx);
  const look = () => { const control = find(draw(), "highlights"); return [text(control), text(sinceCard(docs, draw, name, cx)).match(/Click to (.+)$/)[1], findAll(control, (n) => style(n, "bg") === theme().unread).length]; };
  assert.deepEqual(look(), ["1 change since you read it", "hide what changed", 1]);
  click(find(draw(), "highlights"), cx);
  assert.deepEqual(look(), ["1 change since you read it", "show what changed", 0], "the square empties, and the words stay to bring it back");
});

// A doc read, then saved with changes, as { page, ... }: every piece 200 tall in a view of 400.
async function reread(name, was, now) {
  const files = { [name]: was }, page = await open(files, here), { docs, draw, cx } = page;
  docs.height = 900; docs.show(key(name), cx); pass(31, page);
  files[name] = now; await docs.load(cx);
  const scroll = docs.scrolls.get(key(name)), measure = (tall = () => 200) => {
    const all = [null, ...docs.doc().blocks]; all.forEach((_b, i) => docs.heights.set(`${key(name)}|${i}`, tall(i)));
    Object.assign(scroll, { viewport: 400, content: docs.tops(docs.doc()).at(-1) + 96 });
  };
  measure(); draw(); draw();
  // Where it is without the time, which "the bar counts..." below checks.
  const bar = () => { const drawn = find(draw(), "changes-bar"); return drawn && text(drawn).replace(/^(\d+ of \d+) since .*/, "$1"); };
  const lands = () => docs.heldAt(docs.doc(), docs.held).top;
  return { ...page, files, scroll, measure, bar, lands, press: (id) => click(find(draw(), id), cx), wheel: () => find(draw(), `scroll-${key(name)}`).handlers.on_scroll_wheel({}, cx) };
}
const LONG = ["# Long", "Top.", "## One", "a", "b", "## Two", "c", "d", "## Three", "e", "f"].join("\n\n");
const { WHOLE, anchorOf, placeOf } = await loadMod("tc-docs/comment-store.js");
// Herdr says how tall a title or heading came out up to each place it can break: `lines(words)` is how many lines that is.
function laysOut(page, words, cx, lines = () => 1) {
  for (const n of findAll(page, (n) => n.elementId?.includes?.(`|${words}|`) && n.handlers.on_size_change)) n.handlers.on_size_change({ width: 600, height: 30 * lines(text(n)) }, cx);
}
const LONGER = LONG.replace("\n\nb\n", "\n\nb!\n").replace("\n\nc\n", "\n\nc!\n").replace("\n\nf", "\n\nf!");

test("the bar counts what changed since the doc was read, and steps to each", async () => {
  const { docs, scroll, bar, press, lands } = await reread("long.md", LONG, LONGER);
  assert.match(bar(), /^3 changes since \d+:\d\d[ap]m$/);
  assert.match(text(find(docs.render(context()), "since-read")), /^3 changes since you read it/, "the same count at the top");
  press("changes-next");
  assert.equal(bar(), "1 of 3"); assert.match(text(find(docs.render(context()), "changes-bar")), /^1 of 3 since \d+:\d\d[ap]m$/);
  // Its piece starts 800 down, and it lands a quarter down what shows over the bar, 338 of a view of 400.
  assert.equal(lands(), 715); scroll.y = 715;
  press("changes-next");
  assert.deepEqual([bar(), lands()], ["2 of 3", 976], "with its heading in view, 1000 down, and higher since the two fill the view");
  press("changes-next"); press("changes-next");
  assert.equal(bar(), "3 of 3", "past the last it stays there");
  press("changes-back");
  assert.equal(bar(), "2 of 3");
});

test("the bar's arrows sit together with the words between them and its close, and nothing moves as the words change", async () => {
  const { docs, press } = await reread("long.md", LONG, LONGER);
  const row = () => { const all = kids(find(docs.render(context()), "changes-bar")); return [all.map((el) => el.elementId ?? null), style(all[2], "min_w")]; };
  const [order, wide] = row();
  assert.deepEqual(order, ["changes-back", "changes-next", "changes-words", null, "changes-close"]);
  press("changes-next"); assert.deepEqual(row(), [order, wide]);
});

test("a pane too narrow for when the doc was read leaves it out in both states", async () => {
  const { docs, press } = await reread("long.md", LONG, LONGER); docs.width = 330;
  const says = () => { const words = find(docs.render(context()), "changes-words"); return [text(words), style(words, "min_w")]; }, [count, wide] = says();
  assert.equal(count, "3 changes"); press("changes-next"); assert.deepEqual(says(), ["1 of 3 changes", wide]);
});

test("scrolled away from by hand, the bar goes back to its count, and steps on from there", async () => {
  const { docs, cx, scroll, bar, press, wheel } = await reread("long.md", LONG, LONGER);
  press("changes-next"); scroll.y = 900; wheel();
  assert.equal(bar(), "1 of 3", "still in view");
  scroll.y = 1400; wheel();
  assert.match(bar(), /^3 changes since/);
  press("changes-back");
  assert.equal(bar(), "2 of 3");
  docs.jump(docs.doc(), 1, cx);
  assert.match(bar(), /^3 changes since/, "a press in the contents list goes elsewhere too");
});

test("the bar is there from the start and stays as the doc is scrolled, even with every change in view", async () => {
  const { docs, cx, files, scroll, measure, bar, press, lands } = await reread("long.md", LONG, LONG.replace("\n\nb\n", "\n\nb!\n")), said = bar();
  assert.match(said, /^1 change since/);
  scroll.y = 900; assert.equal(bar(), said, "in view");
  scroll.y = 2000; assert.equal(bar(), said, "past it");
  scroll.y = 900; press("changes-next"); assert.deepEqual([bar(), lands()], ["1 of 1", 715], "and it can still be gone to");
  docs.heights.delete(`${key("long.md")}|3`); assert.ok(bar(), "before the page is measured");
  docs.height = 140; docs.motion.asides.clear(); assert.equal(bar(), null, "a sliver of a pane has no room");
  docs.height = 900; files["long.md"] = LONG; await docs.load(cx); measure();
  docs.motion.asides.clear(); assert.equal(bar(), null, "changed back");
});

test("the bar floats over the page, which ends at the same place with it and without", async () => {
  const { docs, draw, scroll, bar, press } = await reread("long.md", LONG, LONG.replace("\n\nb\n", "\n\nb!\n")), end = () => style(kids(find(draw(), `scroll-${key("long.md")}`)).findLast((el) => style(el, "h")), "h");
  assert.ok(bar());
  const float = find(draw(), `float-${key("long.md")}`), before = [end(), docs.overBar(docs.doc())];
  assert.notEqual(style(float, "absolute"), undefined);
  assert.equal(find(find(draw(), `scroll-${key("long.md")}`), "changes-bar"), null, "not in what scrolls");
  press("changes-close"); docs.motion.asides.clear();
  assert.equal(bar(), null);
  assert.deepEqual([end(), docs.overBar(docs.doc())], before);
});

test("the page's last line scrolls clear of the bar, however many rows it has", async () => {
  const { docs, draw } = await reread("long.md", LONG, LONGER), id = key("long.md"), doc = docs.doc();
  const grow = (tall) => find(draw(), `float-${id}-in`).handlers.on_size_change({ width: 300, height: tall }, context());
  for (const tall of [38, 70, 140]) {
    grow(tall); assert.ok(docs.after(doc) > tall + 14, `${tall} tall`);
  }
  const most = docs.after(doc); grow(38);
  assert.equal(docs.after(doc), most, "back to one row, the page doesn't move");
});

test("a note being typed in, and a choice as it's picked, scroll clear of the bar", async () => {
  const was = "# Pick\n\nVerdict: needs you: pick.\n\nTop.\n\n## 1. One?\n\n- **a. Yes.**\n- **b. No.**\n\n## Later\n\nWords.\n\nMore.\n\nEnd.", { docs, draw, scroll } = await reread("pick.md", was, was), doc = docs.doc();
  const gone = [], cx = { ...context(), notify() {}, timer: { every() {}, after: (_ms, fn) => fn(cx) }, spawn: (fn) => fn(cx) }; docs.glide.to = (_scroll, place) => gone.push(place());
  const b = doc.blocks.findIndex((one) => one.text.includes("b. No.")), end = docs.tops(doc)[b + 2], clear = () => { const { tops, at, down } = gone.at(-1); return tops[at] - down + docs.overBar(doc); };
  const from = (y) => { gone.length = 0; docs.held = null; scroll.y = y; };

  from(end - 400); docs.answers.took(b, cx); assert.equal(clear(), end, "the choice ends right over the bar");
  from(end - docs.overBar(doc)); docs.answers.took(b, cx); assert.deepEqual(gone, [], "one already clear of it stays put");
  const [note] = docs.answers.notes.values(); note.focused = true;
  from(end - 400); docs.answers.grew(cx); assert.equal(clear(), docs.tops(doc)[docs.answers.typingAt(doc) + 2]);
  assert.ok(find(draw(), "answers-send"));
});

test("the bar and the marks follow the page's width, and the change being read stays where it is", async () => {
  const { docs, draw, bar, press, scroll, cx } = await reread("long.md", LONG, LONGER), at = () => { const el = find(draw(), `float-${key("long.md")}`); return [style(el, "left"), style(el, "w")]; };
  const { left, column } = docs.across(docs.doc());
  assert.deepEqual(at(), [left, column]);
  press("changes-next"); scroll.y = 700; docs.glide.stop(); docs.held = null; draw(); docs.runCommand("press=wide", cx);
  const wide = docs.across(docs.doc());
  assert.ok(wide.column > column);
  assert.deepEqual([at(), bar(), docs.held.piece], [[wide.left, wide.column], "1 of 3", 4]);
});

test("a changed point of the TL;DR counts, and the arrow goes back up to it in the card", async () => {
  const was = LONG.replace("Top.", "## TL;DR\n\n- First.\n- Second."), page = await reread("card.md", was, was.replace("Second.", "Second, and more.").replace("\n\nf", "\n\nf!"));
  const { docs, draw, bar, press, scroll, lands } = page, { at, to } = docs.doc().tldr;
  docs.heights.set(`${key("card.md")}|0`, 1000); for (let i = at; i < to; i++) { docs.heights.set(`${key("card.md")}|${i + 1}`, 0); docs.heights.set(`${key("card.md")}|tldr|${i}`, i === at ? 0 : 60); }
  draw(); assert.match(bar(), /^2 changes since/);
  press("changes-next"); assert.equal(bar(), "1 of 2");
  assert.equal(lands(), docs.inCard(docs.doc(), to - 1).top - 85, "a quarter down what shows over the bar");
  press("changes-next"); press("changes-back"); assert.equal(bar(), "1 of 2");
});

test("a change in the card stays in view as the page takes another width on the way to it", async () => {
  const was = LONG.replace("Top.", "## TL;DR\n\n- First.\n- Second."), { docs, draw, press } = await reread("wraps.md", was, was.replace("Second.", "Second, and more.").replace("\n\nf", "\n\nf!"));
  const doc = docs.doc(), { at, to } = doc.tldr, head = (tall) => docs.heights.set(`${key("wraps.md")}|0`, tall);
  head(1000); for (let i = at; i < to; i++) { docs.heights.set(`${key("wraps.md")}|${i + 1}`, 0); docs.heights.set(`${key("wraps.md")}|tldr|${i}`, i === at ? 0 : 60); }
  draw(); press("changes-next");
  head(500); assert.equal(docs.heldAt(doc, docs.held).top, docs.inCard(doc, to - 1).top - 85);
  const { held } = docs; docs.jump(doc, 999, context()); assert.equal(docs.held, held, "a place past the end is none");
});

test("the bar keeps its place, and stays closed, as another tab opens the doc and loads find it as it was", async (t) => {
  const { docs, cx, press, bar, scroll } = await reread("long.md", LONG, LONGER), other = new ((await docsMod()).default)(), there = context();
  const again = async () => { await other.load(there); other.render(there); await docs.load(cx); docs.motion.asides.clear(); return bar(); };
  other.init(null, there); await settle(); Object.assign(other, { width: 1400, height: 900 }); other.show(key("long.md"), there);
  t.mock.timers.enable({ apis: ["Date"], now: NOW }); // Saved so lately that each load reads it again.
  press("changes-next"); scroll.y = 700; docs.glide.stop(); docs.held = null; assert.equal(await again(), "1 of 3");
  t.mock.timers.tick(60000); assert.equal(await again(), "1 of 3", "and long after");
  press("changes-close"); assert.equal(await again(), null);
});

test("closing the bar hides what changed, and the toolbar and the words at the top each bring it back", async () => {
  const { docs, draw, cx, files, measure, bar, press } = await reread("long.md", LONG, LONGER), marked = () => filled(draw()).length, now = () => { docs.motion.asides.clear(); return bar(); };
  assert.equal(marked(), 3);
  for (const back of ["changes", "highlights"]) {
    press("changes-close");
    assert.deepEqual([now(), marked(), find(draw(), "changes").tip], [null, 0, "Show what changed"]);
    press(back); assert.deepEqual([Boolean(now()), marked()], [true, 3], back);
  }
  press("changes-close"); files["long.md"] = LONGER.replace("\n\nTop.\n", "\n\nTop!\n"); await docs.load(cx); measure();
  assert.equal(now(), null, "a save doesn't bring back what was closed");
  assert.match(text(find(draw(), "since-read")), /^4 changes/, "but the count follows");
  docs.show(null, cx); docs.show(key("long.md"), cx); assert.equal(now(), null, "nor does going to the list and back");
  docs.close(key("long.md"), cx); docs.show(key("long.md"), cx); docs.render(cx);
  assert.ok(now(), "the doc opened again starts over");
});

test("a bar that's up stays up when the doc is rewritten after it was read", async () => {
  const { docs, cx, files, measure, bar, draw } = await reread("long.md", LONG, LONGER), now = () => { docs.motion.asides.clear(); return bar(); };
  assert.ok(now()); click(find(draw(), "read-mark"), cx); assert.ok(now(), "still up once it's read");
  files["long.md"] = LONG.replace(/^[a-z]$/gm, "$& all of it new"); await docs.load(cx); measure();
  assert.match(text(find(draw(), "top-line")), /^\*\*Mostly rewritten/); assert.ok(now(), "nothing was pressed");
});

test("a save that rewrites the doc leaves the bar there, and one read before that opens without it", async () => {
  const { docs, cx, files, measure, bar } = await reread("long.md", LONG, LONGER), now = () => { docs.motion.asides.clear(); return bar(); };
  assert.ok(now());
  files["long.md"] = LONG.replace(/^[a-z]$/gm, "$& all of it new"); await docs.load(cx); measure();
  assert.match(text(find(docs.render(context()), "top-line")), /^\*\*Mostly rewritten/); assert.ok(now(), "nothing was pressed");
  const other = await reread("other.md", LONG, LONG.replace(/^[a-z]$/gm, "$& all of it new")); other.docs.motion.asides.clear();
  assert.equal(other.bar(), null);
});

test("resting on the count says when the doc was read and lists the sections that changed, each a way there", async () => {
  const { docs, draw, cx, bar, press, lands } = await reread("long.md", LONG, LONGER), card = () => sinceCard(docs, draw, "long.md", cx);
  assert.match(text(card()), /^Changed since \d+:\d\d[ap]m, when you read itOneTwoThreeClick to hide what changed$/);
  press("changes-close"); assert.match(text(card()), /Click to show what changed$/);
  click(find(card(), "since-1"), cx);
  docs.motion.asides.clear(); assert.deepEqual([bar(), lands()], ["2 of 3", 976], "from hidden, it shows them and goes there");
  assert.equal(docs.cards.on, null, "and the card is down");
});

test("with nothing changed there's no button in the toolbar for it", async () => {
  const { docs, draw, cx } = await open({ "same.md": LONG }, here);
  docs.show(key("same.md"), cx); assert.equal(find(draw(), "changes"), null);
});

test("a save while stepping counts the changes again", async (t) => {
  const { docs, cx, files, measure, bar, press } = await reread("long.md", LONG, LONGER);
  t.after(() => docs.glide.stop());
  press("changes-next"); press("changes-next");
  files["long.md"] = LONGER.replace("\n\nTop.\n", "\n\nTop!\n"); await docs.load(cx); measure();
  assert.match(bar(), /^4 changes since/);
});

test("the time in the bar is when the version it compares with was read, through read and unread", async (t) => {
  const read = new Date(); read.setDate(read.getDate() - 1); read.setHours(22, 49, 0, 0);
  const real = Date.now, back = real() - read.getTime(), clock = t.mock.method(Date, "now", () => real() - back); // It still runs.
  const { docs, cx, files, measure, bar } = await reread("timed.md", LONG, LONGER), said = "3 changes since yesterday 10:49pm";
  clock.mock.restore();
  assert.equal(bar(), said);
  docs.toggleRead(docs.doc()); assert.equal(bar(), said, "read now, and still against the version before");
  docs.toggleRead(docs.doc()); assert.equal(bar(), said, "and unread again");
  docs.toggleRead(docs.doc()); files["timed.md"] = LONGER.replace("\n\nd\n", "\n\nd!\n"); await docs.load(cx); measure();
  assert.match(bar(), /^1 change since \d/, "against the version read just now");
});

test("a command marks docs read or done by path, without showing them", async () => {
  const { docs } = await open(DOCS, { props: ROW, ...here }); host.ran.length = 0;
  const status = (name) => { const s = host.state.shared["tc.docs"], doc = docs.doc(key(name)); return [s.seen[doc.key] === doc.hash, s.done[doc.key] === doc.verdict?.text && doc.verdict != null]; };
  host.command(`tc-docs.mark-read=${PLANS}/asks.md|${PLANS}/report.md|${PLANS}/nope.md`); await settle(); await settle();
  assert.deepEqual([status("asks.md"), status("report.md")], [[true, false], [true, false]], "one that asks still asks");
  host.command(`tc-docs.mark-done=${PLANS}/asks.md`); await settle(); await settle();
  assert.deepEqual([status("asks.md"), host.ran], [[true, true], []]);
});

test("a short name that fits several docs marks none of them, and one that fits a single doc still works", async (t) => {
  const { docs } = await open({ "nav/plan.md": DOCS["asks.md"], "menu/plan.md": DOCS["asks.md"], "menu/report.md": DOCS["report.md"] }, { props: ROW, ...here });
  const done = (name) => host.state.shared["tc.docs"].done[docs.doc(key(name)).key] !== undefined, said = t.mock.method(console, "log", () => {});
  host.command("tc-docs.mark-done=plan.md"); await settle(); await settle();
  assert.deepEqual([done("nav/plan.md"), done("menu/plan.md")], [false, false]);
  assert.match(said.mock.calls.at(-1).arguments[0], /plan\.md fits 2 docs, so it needs its full path/);
  host.command("tc-docs.mark-done=menu/plan.md"); await settle(); await settle();
  assert.deepEqual([done("nav/plan.md"), done("menu/plan.md")], [false, true]);
});

test("a doc that was mostly rewritten opens with no highlights, and the button brings them", async () => {
  const name = "rewritten.md", files = { [name]: DOCS["report.md"] }, page = await open(files, here), { docs, draw, cx } = page;
  docs.show(key(name), cx); pass(31, page); docs.close(key(name), cx);
  files[name] = "# Another report\n\n## All new\n\nNone of this was here.\n";
  await docs.load(cx); docs.show(key(name), cx);

  assert.match(text(find(draw(), "top-line")), /^\*\*Mostly rewritten since you read it.*\.\*\* Show what changed$/);
  assert.equal(find(draw(), "since-read"), null, "said once");
  assert.equal(filled(draw()).length, 0);
  click(find(draw(), "show-new"), cx);
  assert.match(text(find(draw(), "top-line")), /Hide what changed$/);
  assert.equal(filled(draw()).length, 2, "the heading and the line");
});

// What takes a moment, like a card folding away, is over at once: each wait is skipped on the clock too, and `over` draws until it is.
let skipped = 0;
const { now } = Date;
Date.now = () => now() + skipped;
const hurry = (cx) => { cx.timer.after = (ms, then) => { skipped += ms; then(cx); }; }, over = (draw) => { for (let i = 0; i < 4; i++) draw(); };
// The same a step at a time: `waits` keeps what is due, and `runs` goes through it, drawing as it goes.
const keeps = (cx) => { const waits = []; cx.timer.after = (ms, then) => waits.push((cx) => { skipped += ms; then(cx); }); return waits; };
const runs = (waits, draw, cx) => { for (let i = 0; waits.length && i < 50; i++) { waits.shift()(cx); draw(); } };
test("a doc marked read from the list and never opened doesn't show as changed", async () => {
  for (const [name, button] of [["unopened-done.md", "done"], ["unopened-dot.md", "mark"]]) {
    const files = { [name]: DOCS[button === "done" ? "asks.md" : "report.md"] }, page = await open(files, here), { docs, draw, cx } = page;
    hurry(cx); if (button === "done") { markDone(draw, key(name), cx); over(draw); } else click(find(draw(), `${button}-${key(name)}`), cx);
    files[name] += "\nA new line.\n"; await docs.load(cx);
    assert.match(find(draw(), `mark-${key(name)}`).tip, /New\./);
    docs.show(key(name), cx); pass(1, page);
    assert.equal(text(find(draw(), "read-mark")).trim(), "Mark as read", "a glance doesn't make it read");
    pass(31, page);
    assert.equal(find(draw(), "highlights"), null, button);

    files[name] += "\nAnother line.\n"; await docs.load(cx);
    assert.ok(oneNew(draw()), "read by now, so this one counts");
  }
});

test("a doc marked read from the list counts as opened once someone is there, however it was opened", async () => {
  const name = "waited-on.md", files = { [name]: DOCS["report.md"] };
  const page = await open(files, here), { docs, draw, cx } = page, seen = () => Boolean(host.state.shared["tc.docs"].opened[key(name)]);
  click(find(draw(), `mark-${key(name)}`), cx);
  // As the sidebar opens one: every page takes it, on screen or not.
  host.state.shared["tc.docs.open"] = { path: `${PLANS}/${name}`, at: Date.now() };
  docs.takeHandoff(cx);
  assert.equal(docs.active, key(name));
  pass(20, page, false);
  assert.equal(seen(), false, "a tab nobody has looked at");
  pass(1, page);
  assert.equal(seen(), true);
  files[name] += "\nA new line.\n"; await docs.load(cx);
  assert.ok(oneNew(draw()));
});

test("a doc read before opened docs were kept still shows as changed", async () => {
  const name = "from-before.md", shared = { "tc.docs": { since: 0, seen: { [key(name)]: "an older version" }, done: {} } };
  const { draw } = await open({ [name]: DOCS["report.md"] }, { ...here, shared });
  assert.match(find(draw(), `mark-${key(name)}`).tip, /^Changed/);
});

test("hiding the highlights covers pictures and question cards, and holds when the doc is saved again", async () => {
  const name = "every-kind.md", long = "Words that stay the same from one version to the next. ".repeat(12);
  const files = { [name]: `# Kinds\n\nVerdict: needs you: pick one.\n\n${long}\n` }, page = await open(files, here), { docs, draw, cx } = page;
  docs.show(key(name), cx); pass(31, page);
  const chart = join(tempFolder("docs-chart-"), "chart.png").replace(/\\/g, "/");
  writeFileSync(chart, "a picture");
  files[name] += `\n![A chart](${chart})\n`;
  files[name] += "\n## 1. Which one?\n\n- **a. First.** Recommended: it's nicest.\n- **b. Second.** It's cheaper.\n";
  await docs.load(cx); draw();
  for (let i = 0; i < 100 && ![...docs.images.values()].some((image) => image.path); i++) await new Promise((resolve) => setTimeout(resolve, 10)); // The copy is real file work.
  const marked = () => filled(draw()).length;
  assert.equal(marked(), 4, "the picture, the heading and both options");
  docs.runCommand("highlights", cx);
  assert.equal(marked(), 0);
  files[name] += "\nOne more line.\n"; await docs.load(cx);
  assert.equal(marked(), 0, "saved again while hidden");
  docs.runCommand("highlights", cx);
  assert.equal(marked(), 5);
});

test("a changed paragraph keeps its text plain but for the sentences that are new", async () => {
  const name = "edited.md", keep = "It stays as it was.", files = { [name]: `# Edited\n\n${keep} This one goes. ${keep}\n\n${"Long enough that this is an edit and not a rewrite. ".repeat(6)}\n\n| A | B |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n` };
  const page = await open(files, here), { docs, draw, cx } = page;
  docs.show(key(name), cx); pass(31, page);
  files[name] = files[name].replace("This one goes.", 'Now "v2.1 is out." Really.').replace("| 3 | 4 |", "| 3 | 5 |") + "\nA whole new paragraph. With two sentences.\n";
  await docs.load(cx);
  assert.deepEqual(tinted(draw()), ['Now "v2.1 is out."', "Really.", "| 3 | 5 |"], "nothing in the paragraph that's all new");
  const fills = () => findAll(draw(), isFill).map((n) => [style(n, "rounded_t") > 0, style(n, "rounded_b") > 0]);
  assert.deepEqual(fills(), [[true, true]], "only behind the paragraph that's all new");
  files[name] += "\nAnd one after it.\n"; await docs.load(cx);
  assert.deepEqual(fills(), [[true, false], [false, true]], "two in a row are one block");
});

test("the blue of what's new ends round on each side of an answered question, shut or opened again", async () => {
  const name = "asked.md", old = Array.from({ length: 12 }, (_, i) => `Paragraph ${i} stays as it was in every save.`).join("\n\n"), files = { [name]: `# Asked\n\nVerdict: needs you: pick.\n\n## 1. Which?\n\n${old}\n` };
  const page = await open(files, here), { docs, draw, cx } = page;
  docs.show(key(name), cx); pass(31, page);
  files[name] = files[name].replace("## 1. Which?\n", "## 1. Which?\n\nNew over it.\n\n- **a. Blue.** Recommended: it matches.\n- **b. Gray.** Quieter.\n\nNew under it.\n"); await docs.load(cx);
  // What each new part says, with whether its blue is round at the top and at the bottom.
  const fills = () => docs.doc().blocks.flatMap((block, i) => findAll(find(draw(), `piece-${key(name)}|${i + 1}`), isFill).filter((n) => style(n, "rounded_t") !== undefined).map((n) => [block.text.slice(0, 9), style(n, "rounded_t") > 0, style(n, "rounded_b") > 0]));
  const choices = [["- **a. Bl", false, false], ["- **b. Gr", false, false]];
  assert.deepEqual(fills(), [["New over ", true, false], ...choices, ["New under", false, true]], "one block while it asks");
  const [q] = (await loadMod("tc-docs/questions.js")).questionsIn(docs.doc()); hurry(cx);
  host.state.shared["tc.docs.answers"] = { [key(name)]: { from: null, said: { [q.key]: { pick: "a", sent: Date.now() } } } }; over(draw);
  assert.deepEqual(fills(), [["New over ", true, true], ["New under", true, true]], "the line it shut to isn't blue");
  click(find(draw(), `answered-${q.key}`), cx); over(draw);
  assert.deepEqual(fills(), [["New over ", true, true], ["- **a. Bl", true, false], ["- **b. Gr", false, false], ["New under", false, true]], "nor is the line over the choices");
});

test("a paragraph that only lost a sentence has nothing new in it, and one read before sentences were kept is marked whole", async () => {
  const name = "shorter.md", files = { [name]: "# Shorter\n\nStays. Goes.\n\nThe same.\n" }, page = await open(files, here), { docs, draw, cx } = page;
  docs.show(key(name), cx); pass(31, page);
  files[name] = files[name].replace(" Goes.", ""); await docs.load(cx);
  assert.deepEqual([filled(draw()).length, tinted(draw())], [0, []]);

  const { changedPieces, changedLines, lineKeys } = await import("./docs.js");
  const inPiece = (kind, text, before) => changedPieces([{ kind, text }], changedLines(text, before).lines, before)[0];
  const old = (text) => lineKeys(text).split(" ").filter((k) => !k.startsWith("~")).join(" ");
  assert.deepEqual(inPiece("text", "- Top.\n  - Sub three. Stays too.", old("- Top.\n  - Sub two. Stays too.")), []);
  assert.deepEqual(inPiece("text", "- **a. Inter only.** It reads best, e.g. at 16px.", lineKeys("- **a. Libron only.** It's calm.")), [], "the letter isn't a sentence that stayed");
  assert.deepEqual(inPiece("code", "```js\nnew();\n```", lineKeys("```js\nold();\n```")), [], "a new code block's fences aren't lines that stayed");
  assert.deepEqual(inPiece("table", "| C |\n|---|\n| 3 |", lineKeys("| A |\n|---|\n| 1 |")), [], "or a new table's rule");
  assert.deepEqual(inPiece("code", "```js\nb {\n  2;\n}\n```", lineKeys("```js\na {\n  1;\n}\n```")), [], "or its closing brace");
  assert.deepEqual(inPiece("table", "| A |\n|---|\n| 3 |", lineKeys("| A |\n|---|\n| 1 |")), [], "or a header row like another's");
  assert.deepEqual(inPiece("code", "```js\nsame();\nnew();\n```", lineKeys("```js\nsame();\nold();\n```")), [[14, 20]]);
});

test("a new picture has the blue before it loads, and a wide table's scrolls with its rows", async () => {
  const name = "bars.md", files = { [name]: `# Bars\n\n${"Long enough to keep this an edit. ".repeat(20)}\n` }, page = await open(files, here), { docs, draw, cx } = page;
  docs.show(key(name), cx); pass(31, page);
  files[name] += "\n![](gone.png)\n\nBetween.\n\n| Aaaaaaaaaa | Bbbbbbbbbb | Cccccccccc | Dddddddddd |\n|---|---|---|---|\n| 1 | 2 | 3 | 4 |\n"; await docs.load(cx);
  docs.width = 320;
  const fills = (i) => findAll(find(draw(), `piece-${key(name)}|${i}`), isFill).length;
  assert.deepEqual([1, 2, 3, 4].map((i) => fills(i) > 0 ? 1 : 0), [0, 1, 1, 1]);
  assert.ok(findAll(find(draw(), `table-${key(name)}|4`), isFill).length > 0, "inside what scrolls");
});

test("the blue stays with its paragraph when a header block is added above it", async () => {
  const name = "header.md", files = { [name]: `# Header\n\nFirst, and it's long enough to keep this an edit.\n\nSecond one here too.\n\nThird.\n` }, page = await open(files, here), { docs, draw, cx } = page;
  docs.show(key(name), cx); pass(31, page);
  files[name] = files[name].replace("Third.", "Third, edited."); await docs.load(cx);
  const on = () => filled(draw()).map((n) => findAll(n, (m) => m.arg?.text).map((m) => m.arg.text).join());
  assert.deepEqual(on(), ["Third, edited."]);
  files[name] = `---\nstatus: draft\n---\n${files[name]}`; await docs.load(cx);
  assert.deepEqual(on(), ["Third, edited."]);
});

test("a doc marked read from the list, then opened, shows what changes after that", async () => {
  const name = "opened-later.md", files = { [name]: DOCS["report.md"] }, page = await open(files, here), { docs, draw, cx } = page;
  click(find(draw(), `mark-${key(name)}`), cx);
  docs.show(key(name), cx); pass(1, page); docs.close(key(name), cx);
  files[name] += "\nA new line.\n"; await docs.load(cx);
  docs.show(key(name), cx);
  assert.ok(oneNew(draw()));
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

test("a link to a section of another doc opens it there once it's drawn, and one it doesn't have opens it at the top", async () => {
  const files = { "from.md": "# From\n\n[the end](to.md#two) and [gone](to.md#nope)\n", "to.md": "# To\n\n## One\n\na\n\n## Two\n\nb\n" };
  const { openDoc } = await loadMod("../shared/docs-open.js");
  const follow = async (url, how = "link") => {
    const { docs, draw, cx } = await open(files);
    docs.show(key("from.md"), cx);
    if (how === "outside") { openDoc(`${PLANS}/to.md`, url); docs.takeHandoff(cx); }
    else     findAll(draw(), (n) => n.kind === "text_view" && /the end/.test(n.arg.text))[0].handlers.on_link_click(url, cx);
    assert.equal(docs.active, key("to.md"));
    for (const tick of cx.ticks) tick(cx);
    assert.equal(docs.jumpedTo, null, "not before it's known where that is");
    [null, ...docs.doc().blocks].forEach((_b, i) => docs.heights.set(`${key("to.md")}|${i}`, 200));
    Object.assign(docs.scrolls.get(key("to.md")), { viewport: 400, content: 2000 });
    for (const tick of cx.ticks) tick(cx);
    return docs.jumpedTo === null ? null : docs.doc().blocks[docs.jumpedTo].text;
  };
  assert.deepEqual([await follow("to.md#two"), await follow("to.md#nope"), await follow("to.md"), await follow("two", "outside")], ["Two", null, null, "Two"]);
});

test("open docs and the one showing come back after a restart", async () => {
  const { draw, cx } = await open();
  click(find(draw(), `doc-${key("asks.md")}`), cx);
  click(find(draw(), "to-docs"), cx);
  click(find(draw(), `doc-${key("report.md")}`), cx);

  const again = await page();

  assert.deepEqual(again.docs.open, [key("asks.md"), key("report.md")]);
  assert.equal(again.docs.active, key("report.md"));
  assert.ok(find(again.draw(), `scroll-${key("report.md")}`));
});

test("closing the doc on screen shows its neighbor, then the list", async () => {
  const { docs, row, draw, cx } = await open();
  docs.show(key("asks.md"), cx); docs.show(key("report.md"), cx);

  click(find(draw(), `close-${key("report.md")}`), cx);
  assert.equal(docs.active, key("asks.md"));
  assert.equal(find(draw(), `close-${key("asks.md")}`), null, "its dot is there while it needs you");
  find(draw(), `tab-${key("asks.md")}-lit`).handlers.on_hover(true, cx);
  const close = () => find(draw(), `close-${key("asks.md")}`), twice = (click_count) => { close().handlers["on_mouse_down left"]({ click_count }, cx); click(close(), cx); };
  row.lastTab = key("asks.md"); twice(2);
  assert.equal(docs.active, key("asks.md"), "the second press of two that opened it closes nothing");
  twice(1);
  assert.equal(docs.active, null);
});

test("the outline shows for a doc with three sections in a wide pane, and not in a narrow one", async () => {
  const wide = await open();
  wide.docs.show(key("asks.md"), wide.cx);
  assert.ok(find(wide.draw(), "outline"));

  wide.docs.width = 1000;
  assert.equal(style(find(wide.draw(), "outline"), "opacity"), 0, "it fades");
  wide.docs.motion.asides.get("outline").until = 0;
  assert.equal(find(wide.draw(), "outline"), null);
});

const later = () => new Promise((done) => setTimeout(done, 3)); // The clock has moved on, for what goes by which came first.
const EDGE = 52; // The least room beside a doc: 14 to a comment's button, its 24, and the scrollbar's 12, with 2 to spare.
// How many docs the sidebar is told are unread, which it is right after a draw.
const unreadIn = ({ draw, cx }) => { draw(); cx.soon(cx); return host.state.shared["tc.docs.unread"] ?? 0; };

const UNREAD = { "tc.docs": { since: 0, seen: {}, done: {} } };
const button = (tree, page) => find(tree, `page-${page}`);
test("folded, the sidebar has a button for each page in a column, and Docs a dot while any is unread", async () => {
  const w = await open(DOCS, { props: ROW, width: 48, shared: UNREAD }), draw = () => w.draw();
  assert.equal(unreadIn(w), 1);
  assert.deepEqual(["home", "agents", "docs", "activity"].map((page) => button(draw(), page).tip), ["Home", "Agents", "Docs, 1 unread doc", "Activity"]);
  assert.ok(find(draw(), "page-docs-dot"));
  host.state.panes = [{ pane: "p2", mod: "tc-docs", tab: "tab1" }]; host.state.focused = { tab: "tab1", pane: "p2" }; host.state.shared["tc.docs.shows"] = { tab1: "activity" };
  assert.deepEqual(["home", "activity"].map((page) => style(button(draw(), page), "bg") !== undefined), [false, true]);

  const only = await open({ "asks.md": DOCS["asks.md"] }, { props: ROW, width: 48, shared: UNREAD });
  assert.deepEqual([unreadIn(only), button(only.draw(), "docs").tip, find(only.draw(), "page-docs-dot")], [0, "Docs", null], "one that needs you is the Inbox's to count");
});

test("the line and the column fill only the page you're on, and Tab stops at each of the four", async () => {
  const { draw, cx } = await open(DOCS, { props: ROW, width: 220 }), pages = ["home", "agents", "docs", "activity"];
  host.state.window = { platform: "macos", titlebar: "none", fullscreen: false, visible: true }; host.state.layout = { ...sidebarAt(220, 40), traffic_lights: [15, 20.5] };
  const on = (page) => { host.state.panes = page ? [{ pane: "p2", mod: "tc-docs", tab: "tab1" }] : []; host.state.focused = { tab: "tab1", pane: "p2" }; host.state.shared["tc.docs.shows"] = { tab1: page }; return draw(); };
  const at = (el) => [style(el, "left"), style(el, "w")], slides = (el) => el.calls.find(([name, [side] = []]) => name === "transition" && side === "left")[1][1].duration;
  const stops = (tree) => pages.map((page) => style(find(tree, `page-${page}-stop`), "tab_index"));
  const later = []; cx.timer.after = (ms, fn) => later.push(fn); // The fill goes once the page has been drawn, which is a frame it would lose.
  const home = on("home"), pressed = on("docs");
  assert.deepEqual(at(find(pressed, "page-here")), at(button(home, "home")));
  later.splice(0).forEach((fn) => fn(cx)); const docs = draw();
  assert.deepEqual([at(find(home, "page-here")), slides(find(home, "page-here"))], [at(button(home, "home")), 1]);
  assert.deepEqual([at(find(docs, "page-here")), slides(find(docs, "page-here"))], [at(button(docs, "docs")), 200]);
  assert.deepEqual([stops(docs), style(find(on(null), "page-here"), "opacity")], [[0, 0, 0, 0], 0]);
  host.state.layout = sidebarAt(48);
  const column = on("docs");
  host.ran = []; find(column, "rail-search").handlers.on_click({});
  assert.match(JSON.stringify(host.ran[0]), /tc-search/, "search is over them");
  assert.deepEqual(pages.map((page) => style(button(column, page), "bg") !== undefined), [false, false, true, false]);
  assert.deepEqual([stops(column), find(column, "page-here")], [[0, 0, 0, 0], null]);
});

test("the sidebar's line goes without an error", async () => {
  const { docs, cx } = await open(DOCS, { props: ROW });
  docs.close(cx);
});

test("the part under the top row holds the buttons only where that row can't, and is as tall as what it holds", async () => {
  const { draw, cx } = await open(DOCS, { props: ROW, width: 268 });
  const sized = (width, px) => {
    host.ran = []; host.state.layout = sidebarAt(width, px); find(draw(), "pages-part").handlers.on_size_change({ width }, cx);
    return [Boolean(button(draw(), "home")), host.ran.map(([, { px }]) => px)];
  };
  assert.deepEqual([sized(430, 36), sized(430, 4)], [[false, [4]], [false, []]]);
  assert.deepEqual([sized(48, 4), sized(48, 178)], [[true, [178]], [true, []]], "search and the four of them, with the gap to what's next");
  // Full screen takes macOS's own buttons away, which changes no size here.
  host.state.window = { platform: "macos", titlebar: "none", fullscreen: true, visible: true }; host.state.layout = { ...sidebarAt(220, 4), traffic_lights: [15, 20.5] };
  const fits = () => { host.ran = []; draw(); cx.soon(cx); return host.ran.map(([, { px }]) => px); };
  assert.deepEqual(fits(), []);
  host.state.window.fullscreen = false;
  assert.deepEqual(fits(), [40], "asked for as they come back, not a second later");
  host.state.window = { platform: "macos", visible: true };
  assert.deepEqual([sized(160, 36), sized(159, 4)], [[false, [4]], [true, [178]]], "without them all six fit at every width it has, and under that it's folded");
});

const SESSION = { focused: { tab: "tab1", pane: "p1" }, panes: [{ pane: "p1", tab: "tab1" }] };

test("a page's button opens it in its own tab, or under the session, which keeps the keyboard, and pressed again closes nothing", async () => {
  const { draw, cx } = await open(DOCS, { props: ROW, ...SESSION });
  for (const [page, name] of [["docs", "Docs"], ["home", "Home"]]) {
    host.ran.length = 0;
    click(button(draw(), page), cx);
    const { page: asked = "docs", path } = host.state.shared["tc.docs.open"];
    assert.deepEqual([host.ran, asked, path], [[["tab.new", { mod: "tc-docs", name }]], page, page === "docs" ? null : undefined], "Docs at its list");
  }

  host.ran.length = 0; host.state.layoutOptions = { docs_open: "below" };
  click(button(draw(), "docs"), cx);
  assert.deepEqual(host.ran, [["pane.split", { direction: "down", mod: "tc-docs" }], ["pane.focus", { pane: "p1" }]]);

  host.state.panes = [...SESSION.panes, { pane: "p2", mod: "tc-docs", tab: "tab1" }]; host.ran.length = 0;
  click(button(draw(), "home"), cx);
  assert.deepEqual([host.ran, host.state.shared["tc.docs.open"].page, host.state.shared["tc.docs.shows"].tab1], [[], "home", "home"], "another page's takes its place where it is");
  for (const page of ["home", "docs", "docs"]) click(button(draw(), page), cx);
  assert.deepEqual(host.ran, [], "and pressed again it closes nothing");
});

test("a page on half the window has a × of its own that closes only that half, and one in its own tab has none", async () => {
  const { docs, cx, draw } = await open(DOCS, { ...SESSION, panes: [...SESSION.panes, { pane: "p2", mod: "tc-docs", tab: "tab1" }] });
  const cross = () => find(draw(), "close-half");
  for (const [page, says] of [["home", "Close Home"], [key("asks.md"), "Close Docs"]]) { docs.show(page, cx); assert.equal(cross().tip, says); }
  docs.width = 400;
  assert.ok(cross(), "a narrow pane too");
  click(cross(), cx);
  assert.deepEqual(host.ran, [["pane.close", { pane: "p2" }]]);
  host.state.panes = [{ pane: "p2", mod: "tc-docs", tab: "tab1" }];
  assert.equal(cross(), null);
});

test("a press shows the page at once, Docs is always its list, and Back goes through all of them to the doc", async () => {
  const { docs, cx, draw } = await open(DOCS, { ...SESSION, panes: [...SESSION.panes, { pane: "p2", mod: "tc-docs", tab: "tab1" }] }), { openPage } = await loadMod("../shared/docs-open.js");
  docs.show(key("asks.md"), cx); docs.at = "tab1"; docs.settled = true; host.state.focused = { tab: "tab1" }; host.state.spaces = [{ id: "s1", tabs: [{ id: "tab1" }] }]; // It has been looked at for a moment, so it knows its tab.
  const press = (page) => { openPage(page); for (const tick of cx.ticks) tick(cx); return docs.active; };
  assert.deepEqual(["home", "agents", "activity", "docs", "docs"].map(press), ["home", "agents", "activity", null, null]);
  assert.ok(find(draw(), "back"));
  const back = () => { docs.go("back", cx); return docs.active; };
  assert.deepEqual([back(), back(), back(), back()], ["activity", "agents", "home", key("asks.md")]);
});

test("the row over a page names it and has no way to the other three, and Docs there goes back to the list", async () => {
  const { docs, cx, draw } = await open(DOCS, here);
  for (const [page, name] of [["home", "Home"], ["agents", "Agents"], ["activity", "Activity"], [null, "Docs"]]) {
    docs.show(page, cx);
    assert.deepEqual([text(find(draw(), "page-name")), find(draw(), "to-docs")], [name, null]);
    assert.equal(findAll(find(draw(), "page-bar"), (n) => /^(Home|Agents|Docs|Activity)$/.test(text(n)) && n.handlers?.on_click).length, 0);
  }
  docs.show(key("asks.md"), cx); assert.equal(text(find(draw(), "to-docs")), "Docs");
  docs.width = 400; assert.equal(text(find(draw(), "to-docs")), "", "a narrow half keeps only its icon");
  click(find(draw(), "to-docs"), cx); assert.equal(docs.active, null);
});

test("only the page in the tab that was asked turns to what was asked for", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }, { id: "tab2", name: "Docs", named: true }]), [one, two] = w.pages, { openPage } = await loadMod("../shared/docs-open.js");
  w.tick(4); w.front(1); w.tick(4);
  assert.deepEqual([one.page.at, two.page.at], ["tab1", "tab2"]);
  openPage("home");
  for (const { page, cx } of w.pages) page.takeHandoff(cx);
  assert.deepEqual([one.page.pageId(), two.page.pageId()], ["docs", "home"]);
  assert.deepEqual(w.tick(3), ["Docs", "Home"], "and its tab says so");
});

const two = () => tabbed({ ...DOCS, "pick.md": "# A second pick\n\nText.\n" }, [{ id: "tab1", name: "Docs", named: true }, { id: "tab2", name: "Docs", named: true }]);
const everyTick = (w) => { for (const { page, cx } of w.pages) page.takeHandoff(cx); };

test("a page not looked at since a reload doesn't turn to what another tab was asked for", async () => {
  const w = await two(), [one, late] = w.pages, { openPage } = await loadMod("../shared/docs-open.js");
  host.state.shared["tc.docs.shows"] = { tab1: "docs", tab2: "activity" };
  w.tick(4); await later();
  openPage("home"); everyTick(w);
  assert.deepEqual([one.page.pageId(), late.page.pageId()], ["home", "docs"]);
  w.front(1); w.tick(4); everyTick(w);
  assert.equal(late.page.pageId(), "activity", "and has its own once it's looked at");

  const again = await two(); await later();
  host.state.shared["tc.docs.open"] = { page: "home", tab: null, at: Date.now() }; everyTick(again);
  assert.deepEqual(again.pages.map(({ page }) => page.pageId()), ["docs", "docs"], "nor to what a tab about to be made is for");
});

test("a page made while another tab was just asked for something isn't the one that was asked", async () => {
  const w = await two(), [one] = w.pages, { openPage } = await loadMod("../shared/docs-open.js"), Docs = (await docsMod()).default;
  w.tick(4); await later(); openPage("home"); everyTick(w);
  await later();
  const made = new Docs(), cx = context(); made.init(null, cx); await settle(); made.takeHandoff(cx);
  assert.deepEqual([one.page.pageId(), made.told ?? false], ["home", false]);
});

test("a page made after another tab was asked leaves it to that tab, which takes it once it knows it's that one", async () => {
  const w = await two(), [one] = w.pages, { openDoc } = await loadMod("../shared/docs-open.js"), Docs = (await docsMod()).default;
  assert.equal(one.page.at, null);
  openDoc(`${PLANS}/report.md`, "2");
  await later();
  const made = new Docs(), cx = context(); made.init(null, cx); await settle(); made.takeHandoff(cx);
  assert.deepEqual([made.active, made.told ?? false], [null, false]);
  w.tick(4); one.page.takeHandoff(one.cx); made.takeHandoff(cx);
  assert.deepEqual([one.page.active, made.active], [key("report.md"), null]);
});

test("a page moved within its tab shows what it was left on at once, whatever another tab showed since", async () => {
  const w = await two(), [one, late] = w.pages, Docs = (await docsMod()).default;
  w.tick(4); one.page.show(key("report.md"), one.cx); late.page.show(key("pick.md"), late.cx);
  host.state.panes = [{ pane: "t", terminal: "t1", tab: "tab1" }, ...host.state.panes];
  await later(); one.page.move("beside");
  await later();
  const made = new Docs(), cx = context(); made.init(null, cx); await settle(); made.takeHandoff(cx);
  assert.equal(made.active, key("report.md"));
});

test("a page only flipped past leaves the next tab's request alone, and the next tab takes it once it knows it's that one", async () => {
  const w = await two(), [passed, next] = w.pages, { openPage } = await loadMod("../shared/docs-open.js");
  passed.page.render(passed.cx); w.front(1); next.page.render(next.cx);
  openPage("home"); everyTick(w);
  assert.equal(passed.page.pageId(), "docs");
  w.tick(4); everyTick(w);
  assert.deepEqual(w.pages.map(({ page }) => page.pageId()), ["docs", "home"]);
});

test("a button still turns the page while the docs can't be read", async () => {
  const w = await two(), [{ page, cx }] = w.pages, { openPage } = await loadMod("../shared/docs-open.js");
  host.state.shared["tc.docs.shows"] = { tab1: "agents" };
  const list = page.docs; page.docs = null; w.tick(4); page.sayShown();
  assert.equal(host.state.shared["tc.docs.shows"].tab1, "agents", "what the tab had is kept until it's back on it");
  openPage("activity"); everyTick(w);
  assert.equal(page.pageId(), "activity");
  page.docs = list; w.tick(2);
  assert.equal(page.pageId(), "activity", "and stays when the list comes");
});

test("a new tab shows what it was opened for with a clock that stepped back", async () => {
  await two(); const Docs = (await docsMod()).default, cx = context();
  host.state.shared["tc.docs.open"] = { path: `${PLANS}/report.md`, tab: null, at: Date.now() + 3_600_000 };
  const made = new Docs(); made.init(null, cx); await settle(); made.takeHandoff(cx);
  assert.equal(made.active, key("report.md"));
});

test("a new half shows what it was opened for at once, and one never looked at leaves it alone", async () => {
  const w = await two(), Docs = (await docsMod()).default;
  await later();
  host.state.shared["tc.docs.open"] = { page: "agents", tab: "tab3", at: Date.now() }; host.state.focused = { tab: "tab3", pane: "p9" };
  everyTick(w); await later();
  const made = new Docs(), cx = context(); made.init(null, cx); await settle(); made.takeHandoff(cx);
  assert.deepEqual([made.pageId(), ...w.pages.map(({ page }) => page.pageId())], ["agents", "docs", "docs"]);
});

test("Docs comes back on its own tab's doc, whatever another tab was left on since", async () => {
  const w = await two(), [one, late] = w.pages;
  one.page.show(key("report.md"), one.cx); late.page.show(key("pick.md"), late.cx);
  one.page.showPage("home", one.cx); late.page.showPage("home", late.cx);
  one.page.showPage("docs", one.cx);
  assert.equal(one.page.active, key("report.md"));

  // After a reload every page starts on the last one shown anywhere.
  localStorage.setItem("docs.last", key("pick.md"));
  const again = new (await docsMod()).default(), cx = context(); again.init(null, cx); await settle();
  again.active = key("report.md"); again.at = "tab2"; host.state.shared["tc.docs.shows"] = { tab2: "home" };
  again.settleIn(true, cx); again.showPage("docs", cx);
  assert.equal(again.active, key("pick.md"));
});

test("a doc a new tab was opened for shows, though the list with it in comes after the page knows its tab", async () => {
  const files = { ...DOCS }, w = await tabbed(files, [{ id: "tab1", name: "Docs", named: true }]), [{ page, cx }] = w.pages, read = host.state.exec;
  let list; host.state.exec = async (...args) => { await new Promise((done) => { list = done; }); return read(...args); };
  page.born = Date.now() + 5; files["late.md"] = "# Late\n\nText.\n";
  host.state.shared["tc.docs.open"] = { path: `${PLANS}/late.md`, tab: null, at: page.born };
  page.takeHandoff(cx); w.tick(4); page.takeHandoff(cx);
  assert.deepEqual([page.at, page.active], ["tab1", null]);
  await settle(); list(); await settle(); await settle();
  assert.equal(page.active, key("late.md"));
});

test("a page beside a terminal asks once to lose Herdr's drag handle, and no terminal, page alone or page on another computer does", async () => {
  const { cx } = await open(), was = host.state.exec, asked = [];
  host.state.exec = async (command, args) => { if (!/no-handle/.test(args?.[0])) return was(command, args); asked.push([command, ...args]); return { code: 1, stdout: "", stderr: "hc ended" }; };
  host.state.spaces = [{ id: "s1", active: true, tabs: [{ id: "tab1" }, { id: "tab2" }] }, { id: "mini/s2", machine: "mini", tabs: [{ id: "mini/tab3" }] }];
  host.state.panes = [{ pane: "h1", tab: "tab1", terminal: "t1", movable: true }, { pane: "h2", tab: "tab1", mod: "tc-docs", movable: true }, { pane: "h3", tab: "tab2", mod: "tc-docs", movable: false }, { pane: "mini/h4", tab: "mini/tab3", mod: "tc-docs", movable: true }];
  try { for (let i = 0; i < 2; i += 1) { for (const tick of cx.ticks) tick(cx); await settle(); } } finally { host.state.exec = was; }
  assert.deepEqual(asked.map(([command, script, ...panes]) => [command, script.split("/").at(-1), ...panes]), [["node", "no-handle.mjs", "h2"]], "a failure isn't tried again and again");
});

test("a name Herdr refuses holds nothing else up, and a computer still loading keeps what its tabs showed", async () => {
  const w = await two(), { namePanes } = await loadMod("../shared/docs-open.js"), { sayPage } = await loadMod("../shared/pages.js");
  host.state.shared["tc.docs.shows"] = { tab1: "home", "mini/tab7": "agents", gone: "activity" };
  host.refuse = (command) => command === "pane.rename";
  try { assert.doesNotThrow(namePanes); } finally { host.refuse = null; }
  host.state.machines = [{ name: null, layout: "ready" }, { name: "mini", layout: "loading" }];
  sayPage("tab1", "docs");
  assert.deepEqual(host.state.shared["tc.docs.shows"], { "mini/tab7": "agents", tab1: "docs" });
});

test("after a reload each tab has the page it had, whichever one was looked at last", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }]), [{ page }] = w.pages;
  page.active = "home"; host.state.shared["tc.docs.shows"] = { tab1: "agents" };
  w.tick(4);
  assert.equal(page.pageId(), "agents");
});

test("a tab the command palette made shows the page it names, or gives way to the one its space has", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Home", named: true }]);
  w.tick(4);
  assert.equal(w.pages[0].page.pageId(), "home");

  const two = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }, { id: "tab2", name: "Agents", named: true }]), [, late] = two.pages, ran = [];
  host.state.shared["tc.docs.shows"] = { tab1: "docs" };
  two.tick(4); two.front(1);
  for (let i = 0; i < 4; i++) { late.page.render(late.cx); late.page.nameOwnTab(late.cx); ran.push(...host.ran.splice(0)); }
  assert.deepEqual(ran, [["tab.select", { id: "tab1" }], ["tab.close", { id: "tab2" }]]);
  assert.deepEqual([host.state.shared["tc.docs.open"].page, host.state.shared["tc.docs.open"].tab], ["agents", "tab1"]);
});

test("Docs is its list from the command palette too, whatever was read last", async () => {
  const lists = async (tabs) => { const w = await tabbed(DOCS, tabs); for (const { page, cx } of w.pages) { page.show(key("asks.md"), cx); page.past = []; } return w; };
  const w = await lists([{ id: "tab1", name: "Docs", named: true }]);
  w.tick(4);
  assert.equal(w.pages[0].page.active, null);

  const two = await lists([{ id: "tab1", name: "Docs", named: true }, { id: "tab2", name: "Docs", named: true }]), [, late] = two.pages;
  host.state.shared["tc.docs.shows"] = { tab1: "docs" };
  two.tick(4); two.front(1);
  for (let i = 0; i < 4; i++) { late.page.render(late.cx); late.page.nameOwnTab(late.cx); }
  assert.deepEqual([host.state.shared["tc.docs.open"].path, host.state.shared["tc.docs.open"].tab], [null, "tab1"]);
});

test("a tab left on the list of docs comes back on it after a reload, not on the doc before it", async () => {
  const { docs, cx } = await open(DOCS, here);
  docs.show(key("asks.md"), cx); docs.showPage("home", cx); docs.turn(-1, null, cx);
  assert.equal(docs.active, null);
  docs.active = "agents"; docs.last = undefined; // As a page starts after a reload, with only what was kept.
  docs.showPage("docs", cx);
  assert.equal(docs.active, null);
  docs.show(key("report.md"), cx); // Read from the list, then another space's tab showed its page last.
  docs.active = "home"; docs.last = undefined;
  docs.showPage("docs", cx);
  assert.equal(docs.active, key("report.md"));
});

test("a new tab leaves someone where they went before it settled", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }, { id: "tab2", name: "Docs", named: true }]), { page, cx } = w.pages[1], ran = [];
  host.state.shared["tc.docs.shows"] = { tab1: "docs" }; w.tick(4); w.front(1);
  page.show(key("report.md"), cx);
  for (let i = 0; i < 4; i++) { page.render(cx); page.nameOwnTab(cx); ran.push(...host.ran.splice(0)); }
  assert.deepEqual([ran.filter(([name]) => name !== "tab.rename"), page.active], [[], key("report.md")]);

  const back = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }]), [one] = back.pages;
  host.state.shared["tc.docs.shows"] = { tab1: "docs" };
  one.page.show("home", one.cx); back.tick(4);
  assert.equal(one.page.pageId(), "home", "nor does one that came back after a reload turn them away");
});

test("an open doc's tab has the red dot while it needs you, and only the one you're on has the arrow of its list", async () => {
  const { docs, draw, cx } = await open(DOCS, here);
  docs.show(key("asks.md"), cx); docs.show(key("report.md"), cx);
  const look = (name) => { const tab = find(draw(), `tab-${key(name)}`), draws = (icon) => findAll(tab, (n) => String(n[RAW]?.arg).includes(icon)).length; return [findAll(tab, (n) => style(n, "bg") === theme().needs_words).length, draws("chevron-down")]; };
  assert.deepEqual([look("asks.md"), look("report.md")], [[1, 0], [0, 0]]);
  docs.show(key("asks.md"), cx);
  assert.deepEqual([look("asks.md"), look("report.md")], [[1, 1], [0, 0]]);
});

test("a page our own button made stays, though the space has another", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }, { id: "tab2", name: "Home", named: true }]), { page, cx } = w.pages[1], ran = [];
  host.state.shared["tc.docs.shows"] = { tab1: "docs" }; w.tick(4); w.front(1);
  host.state.shared["tc.docs.open"] = { page: "home", tab: null, at: Date.now() }; page.born = host.state.shared["tc.docs.open"].at;
  for (let i = 0; i < 4; i++) { page.render(cx); page.takeHandoff(cx); page.nameOwnTab(cx); ran.push(...host.ran.splice(0)); }
  assert.deepEqual([ran, page.pageId()], [[], "home"]);
});

test("a button stays lit from the press on, before the page has turned", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }]), [{ page }] = w.pages, { openPage } = await loadMod("../shared/docs-open.js"), shows = () => host.state.shared["tc.docs.shows"].tab1;
  w.tick(4); page.sayShown();
  assert.equal(shows(), "docs");
  openPage("home"); page.sayShown();
  assert.equal(shows(), "home");
});

test("a Home from when it was a mod of its own gives its place to the page, once", async () => {
  const { retireHome } = await loadMod("../shared/docs-open.js"), panes = [{ pane: "p1", tab: "tab1", terminal: "t1" }, { pane: "p2", mod: "tc-home", tab: "tab1" }];
  await open(DOCS, { ...SESSION, spaces: [{ ...TWO[0], id: "s1" }, { id: "s2", tabs: [{ id: "far" }] }], panes, shared: { "tc.home.placed": { tab1: "below" } } });
  retireHome();
  assert.deepEqual(host.ran, [["pane.split", { direction: "right", mod: "tc-docs", pane: "p2" }], ["pane.close", { pane: "p2" }], ["pane.focus", { pane: "p1" }]], "across the old one's place below the terminal, which it has to itself once that closes");
  assert.deepEqual([host.state.shared["tc.docs.shows"].tab1, host.state.shared["tc.docs.open"]], ["home", undefined], "no other page hears of it");
  host.ran = []; host.state.panes = [panes[0], { pane: "p9", mod: "tc-home", tab: "tab2" }];
  retireHome();
  assert.deepEqual(host.ran, [["tab.new", { mod: "tc-docs", name: "Home", space: "s1", focus: false }], ["tab.close", { id: "tab2" }]]);
  retireHome();
  assert.equal(host.ran.length, 2, "asked once, though Herdr may still have it");
  host.ran = []; host.state.panes = [{ pane: "p8", mod: "tc-home", tab: "far" }];
  retireHome();
  assert.equal(host.ran[0][1].space, "s2", "in the space it was in, not the one on screen");
  host.ran = []; host.state.panes = [panes[0], { ...panes[1], pane: "p4" }, { pane: "p3", mod: "tc-docs", tab: "tab1" }];
  retireHome();
  assert.deepEqual(host.ran, [["pane.close", { pane: "p4" }]], "the page is there already");
});

test("an old Home beside another panel, with no terminal in the tab, has its place taken too", async () => {
  const { retireHome } = await loadMod("../shared/docs-open.js");
  await open(DOCS, { ...SESSION, spaces: [{ ...TWO[0], id: "s1" }], panes: [{ pane: "p1", tab: "tab1", mod: "tc-changes" }, { pane: "p2", mod: "tc-home", tab: "tab1" }], shared: {} });
  retireHome();
  assert.deepEqual(host.ran, [["pane.split", { direction: "down", mod: "tc-docs", pane: "p2" }], ["pane.close", { pane: "p2" }]]);
});

test("an old Home stays while Herdr won't make the page that takes its place", async () => {
  const { retireHome } = await loadMod("../shared/docs-open.js"), panes = [{ pane: "p1", tab: "tab1", terminal: "t1" }, { pane: "p2", mod: "tc-home", tab: "tab1" }];
  await open(DOCS, { ...SESSION, spaces: [{ ...TWO[0], id: "s1" }], panes, shared: {} });
  const only = (name) => host.ran.filter(([ran]) => ran === name).length;
  host.refuse = (name) => name === "pane.split";
  try { retireHome(); } finally { host.refuse = null; }
  assert.deepEqual([only("pane.close"), host.state.shared["tc.docs.shows"]?.tab1], [0, undefined], "nor does the tab say it shows Home");
  retireHome();
  assert.deepEqual([only("pane.close"), host.state.shared["tc.docs.shows"].tab1], [1, "home"], "and it's tried again");
});

test("an old Home whose space has the page in a tab already gives way to that one, with no second Home", async () => {
  const { retireHome } = await loadMod("../shared/docs-open.js"), spaces = [{ id: "s1", active: true, tabs: [{ id: "tab1" }, { id: "tab2" }, { id: "tab3" }] }];
  const panes = [{ pane: "p1", tab: "tab1", terminal: "t1" }, { pane: "p2", tab: "tab2", mod: "tc-docs" }, { pane: "p3", tab: "tab3", mod: "tc-home" }];
  await open(DOCS, { ...SESSION, spaces, panes, shared: {} });
  retireHome();
  assert.deepEqual(host.ran, [["tab.close", { id: "tab3" }]]);
  await open(DOCS, { focused: { tab: "tab3", pane: "p5" }, spaces, panes: [...panes.slice(0, 2), { ...panes[2], pane: "p5" }], shared: {} });
  retireHome();
  assert.deepEqual([host.ran, host.state.shared["tc.docs.open"].page], [[["tab.select", { id: "tab2" }], ["tab.close", { id: "tab3" }]], "home"], "and one on screen leaves you at Home");
});

test("a page's button goes to the tab that's on that page already", async () => {
  const { draw, cx } = await open(DOCS, { props: ROW, focused: SESSION.focused, panes: [SESSION.panes[0], { pane: "p2", tab: "tab2", mod: "tc-docs" }, { pane: "p3", tab: "tab3", mod: "tc-docs" }],
    spaces: [{ id: "s1", active: true, tabs: [{ id: "tab1" }, { id: "tab2" }, { id: "tab3" }] }], shared: { "tc.docs.shows": { tab2: "docs", tab3: "home" } } });
  const goes = (page) => { host.ran = []; click(button(draw(), page), cx); return host.ran; };
  assert.deepEqual(goes("home"), [["tab.select", { id: "tab3" }]]);
  assert.deepEqual(goes("docs"), [["tab.select", { id: "tab2" }]]);
  assert.deepEqual(goes("agents"), [["tab.select", { id: "tab2" }]], "one no tab is on turns the first");
});

test("a second tab of one page closes once it's out of sight", async () => {
  const { tidyTwins } = await loadMod("../shared/docs-open.js"), page = (tab, more) => ({ pane: `p-${tab}`, tab, mod: "tc-docs", ...more });
  // Fresh ids each time, since each tab is asked to close once.
  let n = 0;
  const closed = async (shows, { front = 0, names = [], extra = [], shared = {} } = {}) => {
    const ids = shows.map((_, i) => `twin${n}-${i}`); n++;
    await open(DOCS, { focused: { tab: ids[front], pane: `p-${ids[front]}` }, panes: [...ids.map((id) => page(id)), ...extra.map((i) => ({ pane: "side", tab: ids[i], terminal: "t1" }))], spaces: [{ id: "s1", active: true, tabs: ids.map((id, i) => ({ id, name: names[i] ?? { home: "Home", agents: "Agents", docs: "Docs", activity: "Activity" }[shows[i]] })) }],
      shared: { "tc.docs.shows": Object.fromEntries(ids.map((id, i) => [id, shows[i]])), ...shared } });
    tidyTwins(); tidyTwins();
    return host.ran.filter(([ran]) => ran === "tab.close").map(([, { id }]) => ids.indexOf(id));
  };
  assert.deepEqual(await closed(["home", "docs", "home"], { front: 2 }), [0], "the one on screen stays");
  assert.deepEqual(await closed(["docs", "agents", "agents"]), [2], "or the first, with none of them on screen");
  assert.deepEqual(await closed(["home", "agents", "docs"]), []);
  assert.deepEqual(await closed(["docs", "docs", "activity", "activity"]), [1, 3]);
  assert.deepEqual(await closed(["home", "home"], { names: [undefined, "My morning"] }), [], "a name someone gave it is theirs");
  assert.deepEqual(await closed(["home", "home"], { extra: [1] }), [], "nor one beside a terminal");
  assert.deepEqual(await closed(["home", "home"], { shared: { "tc.docs.answers": { a: { sendId: "page-1", sending: Date.now() } } } }), [], "nor any while an answer goes");
});

test("the Pages open setting puts the page beside the session, or in one tab of its own per space", async () => {
  const { draw, cx } = await open(DOCS, { props: ROW, ...SESSION, spaces: [{ active: true, tabs: [{ id: "tab1" }, { id: "tab2" }] }] });
  host.state.layoutOptions = { docs_open: "beside" };
  click(button(draw(), "docs"), cx);
  assert.deepEqual(host.ran[0], ["pane.split", { direction: "right", mod: "tc-docs" }]);

  host.state.layoutOptions = { docs_open: "tab" };
  click(button(draw(), "docs"), cx);
  assert.deepEqual(host.ran.at(-1), ["tab.new", { mod: "tc-docs", name: "Docs" }]);

  host.state.panes = [...SESSION.panes, { pane: "p8", mod: "tc-docs", tab: "elsewhere" }, { pane: "p9", mod: "tc-docs", tab: "tab2" }];
  click(button(draw(), "docs"), cx);
  assert.deepEqual(host.ran.at(-1), ["tab.select", { id: "tab2" }]);
});

const TWO = [{ active: true, tabs: [{ id: "tab1" }, { id: "tab2" }] }], TERM = { pane: "p1", tab: "tab1", terminal: "t1" };

// The menu at the page's top right.
const places = ({ docs, row, draw }) => { const menu = docs.doc() ? row.look : row.places; menu.open = true; const tree = draw(); menu.open = false; return tree; }; // Over a doc it's in Aa.
const moveTo = async (page, place) => { const row = find(places(page), `place-${place}`); click(row, page.cx); await settle(); await settle(); };

test("the menu at the page's top right moves it, and where it went is where pages open from then on", async () => {
  // Only the settings are empty: a doc read as "{}" stays that way for later tests once it is 5 seconds old.
  const saved = [], page = await open(DOCS, { ...SESSION, panes: [TERM, { pane: "p2", mod: "tc-docs", tab: "tab1" }], spaces: TWO, shared: { layout: "tc", "tc.docs.placed": { tab1: { place: "beside", session: "p1" } } }, readTextFile: async (path) => DOCS[path.slice(PLANS.length + 1)] ?? "{}", writeTextFile: async (_path, body) => { saved.push(JSON.parse(body).layouts.tc); host.ran.push(["saved"]); } });
  for (const at of ["home", "agents", null]) {
    page.docs.show(at, page.cx);
    assert.deepEqual(["tab", "below", "beside"].map((place) => text(find(places(page), `place-${place}`))), ["In its own tab", "Below the terminal", "Beside the terminal"]);
  }
  page.docs.show("home", page.cx); host.ran.length = 0;
  await moveTo(page, "tab");
  assert.deepEqual(saved, [{ docs_open: "tab" }]);
  assert.deepEqual(host.ran, [["page.focus"], ["saved"], ["tab.new", { mod: "tc-docs", name: "Home" }], ["pane.close", { pane: "p2" }]], "saved before the page that saves it closes");
  assert.equal(host.state.shared["tc.docs.open"].page, "home");
});

test("the page moves to its own tab and back beside its terminal, and goes on from the line it was at", async () => {
  const { docs, cx } = await open(DOCS, { ...SESSION, panes: [TERM, { pane: "p2", mod: "tc-docs", tab: "tab1" }], spaces: TWO, layoutOptions: { docs_open: "beside" } });
  docs.show(key("asks.md"), cx);
  const place = { hash: docs.doc().hash, piece: 2, down: 100, share: 0.5 };
  docs.readAt = () => place;
  host.ran.length = 0;
  docs.move("tab");
  assert.deepEqual(host.ran, [["tab.new", { mod: "tc-docs", name: "Docs" }], ["pane.close", { pane: "p2" }]]);

  docs.show("home", cx); for (const tick of cx.ticks) tick(cx);
  assert.equal(docs.active, "home", "the page that moved leaves that to the new one");

  // What the new page reads when it comes up.
  docs.taken = 0;
  host.state.panes = [TERM, { pane: "p3", mod: "tc-docs", tab: "tab2" }]; host.state.focused = { tab: "tab2", pane: "p3" };
  docs.show(null, cx); docs.held = null;
  for (const tick of cx.ticks) tick(cx);
  assert.equal(docs.active, key("asks.md"));
  assert.deepEqual([docs.held.piece, docs.held.share], [2, 0.5]);

  host.ran.length = 0;
  docs.move("beside");
  assert.deepEqual(host.ran, [["tab.select", { id: "tab1" }], ["pane.split", { direction: "right", mod: "tc-docs", pane: "p1" }], ["pane.focus", { pane: "p1" }], ["tab.close", { id: "tab2" }]]);
});

test("in a space with no terminal there's nowhere else to put the page, so it has no menu for that", async () => {
  const { draw } = await open(DOCS, { spaces: TWO, focused: { tab: "tab2", pane: "p3" }, panes: [{ pane: "p3", mod: "tc-docs", tab: "tab2" }] }), menu = () => find(draw(), "place-button");
  assert.equal(menu(), null);
  host.state.panes = [TERM, ...host.state.panes];
  assert.ok(menu());
});

test("a long doc opens where it was left, after its tab closed, and its card says how much is left", async () => {
  const body = `# Long\n\n${Array.from({ length: 8 }, (_, i) => `Part ${i} ${"word ".repeat(150)}`).join("\n\n")}\n`, { docs, draw, cx } = await open({ "a.md": body, "b.md": "# B\n\nText.\n" }, here), id = key("a.md");
  for (const doc of docs.docs) doc.at = Date.now();
  const tick = () => { for (const fn of cx.ticks) fn(cx); }, row = () => text(find(draw(), `doc-${id}`)), card = () => text(restOn(docs.cards, `doc-${id}`, draw, cx)), rest = (y) => { docs.scrolls.get(id).y = y; tick(); tick(); };
  const fresh = () => { const handle = new (docs.scrolls.get("list").constructor)(); handle.viewport = 0; docs.scrolls.set(id, handle); docs.show(id, cx); return handle; };
  docs.show(id, cx); for (let i = 0; i <= 8; i++) docs.heights.set(`${id}|${i}`, 300);
  docs.scrolls.get(id).content = 2700; docs.held = null;
  rest(1067); // The view is 400 tall, so what's a third of the way down it is the middle of the fourth part.
  docs.close(id, cx);
  assert.match(card(), /3 min left/); assert.ok(!/min/.test(row()), "the row leaves it to its card");

  const handle = fresh();
  assert.deepEqual([docs.held.piece, docs.held.share.toFixed(1)], [4, "0.0"]);
  tick(); tick();
  assert.match((docs.show(null, cx), card()), /3 min left/, "a page that hasn't drawn it yet doesn't lose the place");
  docs.show(id, cx); handle.viewport = 400; handle.content = 2700;
  tick(); tick();
  assert.match((docs.show(null, cx), card()), /3 min left/, "nor one drawn at its top, before it scrolls there");
  docs.show(id, cx);
  assert.deepEqual([docs.held.piece, docs.held.moved], [4, true], "at its top here and read further in another tab, it goes on from there");
  docs.show(null, cx); handle.y = 1067; docs.show(id, cx);
  assert.equal(docs.held, null, "a place of its own here stays");
  rest(2300);
  docs.close(id, cx);
  assert.match(card(), /5 min read/, "read to its end, it starts over");
  fresh();
  assert.equal(docs.held, null);
});

// Every piece is 200 tall in a view of 400, so a piece's top is 200 for each one before it.
test("a save that adds text above keeps what's being read where it was", async () => {
  const { docs, cx, files, scroll, measure, lands } = await reread("long.md", LONG, LONGER), name = "long.md";
  const at = (words) => docs.tops(docs.doc())[docs.doc().blocks.findIndex((b) => b.text === words) + 1], save = async (text) => { files[name] = text; await docs.load(cx); measure(); };
  docs.held = null; scroll.y = at("d") - 100;
  await save(LONGER.replace("Top.", "Top.\n\nNew one.\n\nNew two."));
  assert.equal(at("d") - lands(), 100, "what's a third of the way down stays there");

  scroll.y = lands(); docs.held = null;
  await save(files[name].replace("\n\nd\n", "\n\nd, reworded\n").replace("New one.", "New one.\n\nNew half."));
  assert.equal(at("d, reworded") - lands(), 100, "reworded in the same save, by what's around it");

  scroll.y = at("d, reworded") - 100; docs.held = null;
  await save(files[name].replace("d, reworded", "d, done\n\nMore.\n\nAnd more."));
  assert.equal(at("d, done") - lands(), 100, "and with text added right under it");

  docs.jumpedTo = docs.doc().blocks.findIndex((b) => b.text === "Two");
  await save(files[name].replace("Top.", "Top.\n\n## Before\n\nNewest."));
  assert.equal(docs.doc().blocks[docs.section(docs.doc()).section].text, "Two", "and the outline still marks the section he clicked");

  docs.jumpedTo = null; scroll.y = 0; docs.held = null;
  await save(files[name].replace("Top.", "Top.\n\nNewer."));
  assert.equal(docs.held, null, "at the top it stays at the top");
});

test("a save that rewords what's being read, or all around it, doesn't move the page", async () => {
  const log = (say) => `# Long\n\nTop.\n\n## Log\n\n${Array.from({ length: 20 }, (_, i) => `- ${say(i)}`).join("\n")}\n`, was = log((i) => `Item ${i}.`);
  const { docs, cx, files, scroll, measure, lands } = await reread("log.md", was, was), save = async (text) => { files["log.md"] = text; await docs.load(cx); measure(); };
  docs.held = null; scroll.y = 3500;
  await save(log((i) => (i > 13 && i < 17 ? `Entry ${i}, reworded.` : `Item ${i}.`)));
  assert.equal(lands(), 3500);
  docs.held = null; await save(log((i) => `All new ${i}.`));
  assert.equal(lands(), 3500, "with only its heading left");
});

test("a doc written again from start to end holds nothing, though both have a divider, and forgets the section clicked", async () => {
  const was = LONG.replace("\n\nd\n", "\n\nd\n\n---\n"), { docs, cx, files, scroll, measure } = await reread("long.md", was, was);
  docs.held = null; scroll.y = 1300; docs.jumpedTo = docs.doc().blocks.findIndex((b) => b.text === "Two");
  files["long.md"] = `# Other\n\nNew.\n\n---\n\n${Array.from({ length: 9 }, (_, i) => `## Part ${i}\n\nWords ${i}.`).join("\n\n")}`; await docs.load(cx); measure();
  assert.deepEqual([docs.held, docs.jumpedTo], [null, null]);
});

test("text added at the end of a doc doesn't carry off the box for all of it while someone types there", async () => {
  const { docs, cx, files, scroll, measure } = await reread("w.md", LONG, LONG), id = docs.doc().key, tall = () => docs.heights.set(`${id}|whole`, 100), box = () => docs.tops(docs.doc()).at(-1);
  tall(); scroll.viewport = 400; scroll.content = box() + 196; scroll.y = scroll.content - 400; docs.held = null;
  docs.comments.box = { key: id, on: anchorOf(docs.doc(), WHOLE), text: "Half a", kept: false, typed: 1 }; docs.comments.focused = true;
  const before = box() - scroll.y;
  files["w.md"] = `${LONG}\n\nAdded one.\n\nAdded two.\n\nAdded three.`; await docs.load(cx); measure(); tall();
  assert.equal(box() - docs.heldAt(docs.doc(), docs.held).top, before);
});

test("a doc saved while another is up is where it was on the way back", async () => {
  const { docs, cx, files, scroll, measure, lands } = await reread("long.md", LONG, LONG), at = (words) => docs.tops(docs.doc())[docs.doc().blocks.findIndex((b) => b.text === words) + 1];
  files["b.md"] = "# B\n\nText.\n"; await docs.load(cx);
  docs.held = null; scroll.y = at("d") - 100;
  docs.show(key("b.md"), cx);
  files["long.md"] = LONG.replace("Top.", "Top.\n\nNew one."); await docs.load(cx);
  files["long.md"] = LONG.replace("Top.", "Top.\n\nNew one.\n\nNew two."); await docs.load(cx);
  docs.show(key("long.md"), cx); measure();
  assert.equal(at("d") - lands(), 100, "after two saves");
});

test("a comment being typed on a line in the top card stays there as the card grows", async () => {
  const was = "# Card\n\nVerdict: needs you: look.\n\n## TL;DR\n\n- One.\n- Two.\n\n## More\n\na\n\nb\n\nc", { docs, cx, files, scroll, measure } = await reread("card.md", was, was), id = key("card.md");
  const card = () => docs.doc().blocks.forEach((_b, i) => docs.heights.set(`${id}|tldr|${i}`, 30)), one = () => docs.doc().blocks.findIndex((b) => b.text === "- One.");
  card(); docs.held = null; scroll.y = 0;
  docs.comments.box = { key: id, on: anchorOf(docs.doc(), one()), kept: false, typed: 1 }; docs.comments.focused = true;
  const from = docs.inCard(docs.doc(), one()).top;
  files["card.md"] = was.replace("- Two.", "- Two.\n- Three.\n- Four."); await docs.load(cx); measure(() => 260); card();
  assert.equal(docs.inCard(docs.doc(), one()).top - docs.heldAt(docs.doc(), docs.held).top, from);
});

test("a save while a note is being typed keeps its box where it was, even at the top of the page", async () => {
  const was = "# Pick\n\nVerdict: needs you: pick.\n\nTop.\n\n## 1. One?\n\n- **a. Yes.**\n- **b. No.**\n\n## Later\n\nWords.\n\nMore.\n\nEnd.", { docs, cx, files, scroll, measure, lands } = await reread("pick.md", was, was);
  const box = () => docs.tops(docs.doc())[docs.doc().blocks.findIndex((b) => b.text.includes("b. No.")) + 1];
  [...docs.answers.notes.values()][0].focused = true;
  docs.held = null; Object.assign(scroll, { y: 0, viewport: 1200 });
  files["pick.md"] = was.replace("Top.", "Top.\n\nNew one.\n\nNew two."); await docs.load(cx); measure(); scroll.viewport = 1200;
  assert.equal(box(), 1200); assert.equal(box() - lands(), 800, "as far down the view as it was");

  Object.assign(scroll, { y: 1800, viewport: 400 }); docs.held = null;
  files["pick.md"] = files["pick.md"].replace("New two.", "New two.\n\nNew three."); await docs.load(cx); measure();
  assert.equal(lands(), 2000, "scrolled away from the box, it's what is being read that stays");
});

test("with the doc open in two pages, only the one that scrolled says where it was left", async (t) => {
  const files = { "a.md": `# Long\n\n${Array.from({ length: 8 }, (_, i) => `Part ${i} ${"word ".repeat(150)}`).join("\n\n")}\n`, "b.md": "# B\n\nText.\n" };
  const a = await open(files, here), b = await page(), id = key("a.md"), other = key("b.md"), now = Date.now(); let passed = 0;
  t.mock.method(Date, "now", () => now + passed);
  const tick = (p) => { for (let i = 0; i < 2; i++) for (const fn of p.cx.ticks) fn(p.cx); }, place = () => host.state.shared["tc.docs.places"]?.[id]?.piece ?? null;
  const show = (p, k, y = 0) => { p.docs.show(k, p.cx); p.draw(); for (let i = 0; i <= 8; i++) p.docs.heights.set(`${k}|${i}`, 300); Object.assign(p.docs.scrolls.get(k), { viewport: 400, content: 2700, y }); tick(p); };
  show(a, id); show(a, other); show(b, id, 1067);
  assert.equal(place(), 4);

  host.state.shared["tc.docs.open"] = { path: `${PLANS}/a.md`, at: Date.now() + 1 }; // Every page takes a doc opened from outside.
  tick(a); passed = 1500; tick(a);
  assert.equal(place(), 4, "one that's out of sight, at its top");

  files["a.md"] = files["a.md"].replace("Part 7 word", "Part 7 words"); a.docs.held = null;
  await a.docs.load(a.cx); passed = 3000; tick(a);
  assert.deepEqual([a.docs.held, place()], [null, 4], "a save doesn't lose it, or move a page someone is reading at the top of");

  a.docs.held = { piece: 8, share: 1, hash: a.docs.doc().hash, until: Date.now() + 1000 }; a.docs.resume(a.docs.doc(), true);
  assert.equal(a.docs.held.piece, 8, "a page that moved keeps the place it was handed");

  a.docs.held = null; a.docs.scrolls.get(id).y = 300; tick(a); a.docs.scrolls.get(id).y = 0; tick(a);
  assert.equal(place(), null, "scrolled back to its top, it has been left");
});

test("the page goes back to the terminal it left, even after another page opened in a different tab", async () => {
  const two = [TERM, { pane: "p5", tab: "tab3", terminal: "t5" }], spaces = [{ active: true, tabs: [{ id: "tab1" }, { id: "tab2" }, { id: "tab3" }] }];
  const { docs, cx } = await open(DOCS, { focused: { tab: "tab3", pane: "p5" }, panes: two, spaces, layoutOptions: { docs_open: "beside" } });
  const { openPage } = await loadMod("../shared/docs-open.js");
  openPage("docs");
  host.state.focused = { tab: "tab2", pane: "p3" }; host.state.panes = [...two, { pane: "p3", mod: "tc-docs", tab: "tab2" }];
  // Herdr draws the new page while the tab it left still counts as the shown one.
  const left = host.state.focused; host.state.focused = { tab: "tab3", pane: "p5" };
  host.state.shared["tc.docs.open"] = { path: null, from: { place: "beside", session: "p5" }, at: Date.now() };
  docs.takeHandoff(cx); docs.takeHandoff(cx); host.state.focused = left; docs.takeHandoff(cx);
  host.state.focused = { tab: "tab1", pane: "p1" }; host.state.layoutOptions = { docs_open: "below" }; openPage("docs");
  host.state.focused = { tab: "tab2", pane: "p3" }; docs.show(key("asks.md"), cx);

  // Docs is already beside that terminal, so its page takes over instead of a second one opening.
  host.state.panes.push({ pane: "p6", mod: "tc-docs", tab: "tab3" }); host.ran.length = 0;
  docs.move("beside");
  assert.deepEqual(host.ran, [["tab.select", { id: "tab3" }], ["tab.close", { id: "tab2" }]]);
});

test("a page opened in its own tab moves back to the terminal it was opened from, and shows what it was left on", async () => {
  const two = [TERM, { pane: "p5", tab: "tab3", terminal: "t5" }], spaces = [{ active: true, tabs: [{ id: "tab1" }, { id: "tab2" }, { id: "tab3" }] }];
  const { docs, cx } = await open(DOCS, { focused: { tab: "tab3", pane: "p5" }, panes: two, spaces });
  const { openPage, openDoc } = await loadMod("../shared/docs-open.js");
  openDoc(`${PLANS}/asks.md`);
  host.state.focused = { tab: "tab2", pane: "p3" }; host.state.panes = [...two, { pane: "p3", mod: "tc-docs", tab: "tab2" }];
  for (const tick of [...cx.ticks, ...cx.ticks]) tick(cx); // It takes the note, then its tab counts as shown.
  assert.equal(docs.active, key("asks.md"));
  host.ran.length = 0;
  docs.move("below");
  assert.deepEqual(host.ran.slice(0, 2), [["tab.select", { id: "tab3" }], ["pane.split", { direction: "down", mod: "tc-docs", pane: "p5" }]]);

  // The same tab, used again from the other terminal.
  host.state.focused = { tab: "tab1", pane: "p1" }; host.ran.length = 0; docs.at = "tab2";
  docs.taken = 0; openDoc(`${PLANS}/asks.md`);
  assert.deepEqual(host.ran, [["tab.select", { id: "tab2" }]]);
  host.state.focused = { tab: "tab2", pane: "p3" };
  for (const tick of [...cx.ticks, ...cx.ticks]) tick(cx);
  host.ran.length = 0; docs.move("below");
  assert.deepEqual(host.ran[0], ["tab.select", { id: "tab1" }]);
});

test("a page moves to a tab of its own even when another tab has one beside a terminal", async () => {
  const { docs, cx } = await open(DOCS, { ...SESSION, spaces: TWO, panes: [TERM, { pane: "p2", mod: "tc-docs", tab: "tab1" }, { pane: "p7", tab: "tab2", terminal: "t7" }, { pane: "p8", mod: "tc-docs", tab: "tab2" }] });
  docs.show(key("asks.md"), cx); host.ran.length = 0;
  docs.move("tab");
  assert.deepEqual(host.ran, [["tab.new", { mod: "tc-docs", name: "Docs" }], ["pane.close", { pane: "p2" }]]);
});

test("where pages open is saved beside every other choice, and one that can't be saved says so", async () => {
  const said = [], was = JSON.stringify({ theme: "x", layouts: { tc: { font: "a" }, other: { docs_open: "below" } } }), wrote = [];
  let settings = was, fail = false;
  const page = await open(DOCS, { ...SESSION, spaces: TWO, shared: { layout: "tc" }, panes: [TERM, { pane: "p2", mod: "tc-docs", tab: "tab1" }], notify: (note) => said.push(note.title),
    readTextFile: async (path) => DOCS[path.slice(PLANS.length + 1)] ?? settings, writeTextFile: async (path, body, expected) => { wrote.push([path.endsWith("/settings.json"), JSON.parse(body), expected]); if (fail) throw new Error("changed meanwhile"); } });
  await moveTo(page, "tab");
  assert.deepEqual(wrote, [[true, { theme: "x", layouts: { tc: { font: "a", docs_open: "tab" }, other: { docs_open: "below" } } }, was]], "a change made meanwhile isn't overwritten");
  assert.deepEqual(said, []);
  settings = "{ not json"; await moveTo(page, "tab"); assert.deepEqual([said, wrote.length], [["Couldn't change the place pages open"], 1]);
  settings = "{}"; fail = true; await moveTo(page, "tab"); assert.equal(said.length, 2, "and one that fails to save");
});

test("the page stays put and says so while its answers are being sent", async () => {
  const said = [], page = await open(DOCS, { ...SESSION, spaces: TWO, shared: { layout: "tc" }, writeTextFile: async () => said.push("saved"), panes: [TERM, { pane: "p2", mod: "tc-docs", tab: "tab1" }], notify: (note) => said.push(note.title) });
  page.docs.show(key("asks.md"), page.cx); page.docs.answers.busy++; host.ran.length = 0;
  await moveTo(page, "tab");
  assert.deepEqual([host.ran, said], [[["page.focus"]], ["Docs is still sending"]]);
});

test("the page stays put until a doc whose answers just went is marked done", async () => {
  const { docs, cx } = await open({ "q.md": "# Q\n\nVerdict: needs you: pick one.\n\n## 1. Which way?\n\n- **1a (recommended): This one.** It's short.\n- **1b: That one.** It's long.\n" },
    { ...SESSION, spaces: TWO, panes: [TERM, { pane: "p2", mod: "tc-docs", tab: "tab1" }] });
  docs.show(key("q.md"), cx); docs.answers.recommend(docs.doc());
  let listed = null; docs.answers.latest = () => new Promise((resolve) => { listed = resolve; });
  const sent = docs.answers.send(docs.doc(), { ...cx, write_to_clipboard() {} }); await settle();
  assert.equal(docs.answers.outgoing.size, 0, "they went"); host.ran.length = 0;
  docs.move("tab"); assert.deepEqual(host.ran, []);
  listed(docs.doc()); await sent;
  docs.move("tab"); assert.equal(host.ran.length, 2);
});

test("Aa on the page sets the font docs are read in, and it's kept with everything else that is", async () => {
  const { docs, row, draw, cx } = await open(DOCS, { ...here, shared: { layout: "tc" } });
  docs.show(key("asks.md"), cx);
  const face = () => style(findAll(find(draw(), "aa-button"), (n) => text(n) === "Aa").at(-1), "font_family"), pick = (font) => { row.look.open = true; const tree = draw(); row.look.open = false; click(find(tree, `font-${font}`), cx); return [host.state.shared[FONT], face()]; };
  assert.equal(face(), "Allo TT");
  assert.deepEqual(pick("plex"), [{ font: "libron", serif: "plex" }, "IBM Plex Serif"]);
  assert.deepEqual(pick("allo"), [{ font: "allo", serif: "plex" }, "Allo TT"], "Sans keeps which serif was picked");
  host.state.shared[FONT] = { font: "figtree" };
  assert.equal(face(), "Allo TT", "a choice saved before there were two");
});

test("what was picked in Settings, when it had the reading font, is taken over once and then left alone", async () => {
  const saved = (tc) => JSON.stringify({ theme: "x", layouts: { tc, other: { docs_font: "allo", docs_serif: "source" } } });
  let settings = saved({ docs_open: "tab", docs_font: "libron", docs_serif: "plex" });
  const started = async (font) => {
    const { docs } = await open(DOCS, { ...here, shared: { layout: "tc", ...(font && { [FONT]: font }) }, readTextFile: async (path) => (path.endsWith("/settings.json") ? settings : DOCS[path.slice(PLANS.length + 1)] ?? null), writeTextFile: async () => assert.fail("Settings' own file is only read") });
    await settle();
    return [host.state.shared[FONT], docs];
  };
  assert.deepEqual((await started())[0], { font: "libron", serif: "plex" });
  assert.deepEqual((await started({ font: "allo", serif: "plex" }))[0], { font: "allo", serif: "plex" }, "one picked on the page since stands");
  settings = saved({ docs_serif: "source" });
  assert.deepEqual((await started())[0], { serif: "source" }, "Sans, and which serif Serif would be");
  settings = saved({ docs_open: "tab" });
  assert.deepEqual((await started())[0], {}, "nothing picked, which isn't looked for again");
  settings = "{ not json";
  assert.equal((await started())[0], undefined, "a file it can't read is tried again next time");
  settings = null;
  assert.deepEqual((await started())[0], {}, "a new home has no settings");
});

test("the list of fonts marks the one the doc is in, whatever was saved", async () => {
  for (const [saved, wanted] of [[{ font: "allo", serif: "plex" }, "allo"], [{ font: "libron", serif: "plex" }, "plex"], [{ font: "libron", serif: "source" }, "source"], [{ font: "figtree" }, "allo"], ...["libron", "platypi"].map((gone) => [{ font: "libron", serif: gone }, "literata"])]) {
    const { docs, row, draw, cx } = await open(DOCS, { ...here, shared: { [FONT]: saved } });
    docs.show(key("asks.md"), cx); draw(); row.look.setOpen(true, cx);
    const tree = draw(), marked = ["allo", "libron", "literata", "plex", "platypi", "source"].filter((value) => find(tree, `font-${value}`)).filter((value) => findAll(find(tree, `font-${value}`), (el) => /check\.svg/.test(String(el[RAW]?.arg))).length > 0);
    assert.deepEqual(marked, [wanted], JSON.stringify(saved));
  }
});

test("the row counts every tool it draws, so the sections open under their button and no tab moves", async () => {
  const sections = "\n\n## B\n\nb\n\n## C\n\nc\n\n## D\n\nd\n";
  const { docs, draw, cx } = await open({ "a.md": `# A\n\nText.${sections}`, "b.md": `# B\n\nText.${sections}` }, { ...here, ...SESSION, shared: { [FONT]: { font: "allo" } } });
  docs.show(key("a.md"), cx); docs.show(key("b.md"), cx);
  // Beside a terminal its own × takes 36 more.
  for (const [width, half] of [[559], [560], [1000], [603, true]]) {
    host.state.panes = [...(half ? SESSION.panes : []), { pane: "p2", mod: "tc-docs", tab: "tab1" }];
    docs.width = width; docs.contents = true;
    const tree = draw(), tools = kids(find(tree, "doc-tools")).filter((el) => el && !(style(el, "w") < 28)), at = tools.findIndex((el) => find(el, "contents"));
    assert.deepEqual([tools.length, at], [3, 0], `the sections, Find and Aa at ${width}`);
    assert.equal(style(find(tree, "contents-at"), "right"), 3 + 30 * 2 + (half ? 36 : 0), `the sections at ${width}`);
    assert.equal(Boolean(find(tree, "close-half")), Boolean(half));
    assert.equal(style(find(tree, "doc-tools"), "min_w"), width < 560 ? 0 : 30 * tools.length - 2, `the least room at ${width}`);
  }
});

test("a font from the list is picked at once, and leaves the keyboard with the list", async () => {
  const { docs, cx } = await open(DOCS, { ...here, shared: { layout: "tc", [FONT]: { font: "allo", serif: "literata" } } });
  docs.show(key("asks.md"), cx);
  let focused = 0;
  docs.handle.focus = () => { focused++; };
  const press = (command) => { focused = 0; docs.runCommand(`press=${command}`, cx); return [host.state.shared[FONT], focused]; };
  assert.deepEqual(press("font=source"), [{ font: "libron", serif: "source" }, 0]);
  assert.deepEqual(press("font=allo"), [{ font: "allo", serif: "source" }, 0], "Sans keeps which serif was picked");
  for (const gone of ["comic", "libron", "platypi"]) assert.deepEqual(press(`font=${gone}`), [{ font: "allo", serif: "source" }, 0], "one that isn't listed");
});

test("in a tab of its own a press on Docs goes back to the list", async () => {
  const { docs, cx } = await open(DOCS, here);
  docs.show(key("report.md"), cx);
  host.state.panes = [{ pane: "p2", mod: "tc-docs", tab: "tab2", name: "Docs" }];
  host.state.focused = { tab: "tab2", pane: "p2" }; docs.at = "tab2";
  const { pressPage } = await loadMod("../shared/docs-open.js");

  pressPage("docs");
  for (const tick of cx.ticks) tick(cx);
  assert.equal(docs.active, null);
  assert.deepEqual(host.ran, []);
});

test("text keeps a readable width unless the doc asks to be wide, and the button's choice wins and is kept", async () => {
  const { docs } = await open({ "plain.md": "# Plain\n\nText.\n", "wide.md": "---\nwide: true\n---\n# Wide\n\nText.\n" }, here);
  docs.width = 1600;
  const plain = docs.doc(key("plain.md")), wide = docs.doc(key("wide.md"));
  assert.ok(docs.across(plain).column < 900);
  assert.ok(docs.across(wide).column > 1400);

  docs.setWide(plain, true); docs.setWide(wide, false);
  assert.ok(docs.across(plain).column > 1400);
  assert.ok(docs.across(wide).column < 900);
});

// What a piece of the page draws: its part's, inside what holds its comments, or the header.
const partIn = (tree, name, i) => (find(tree, `part-${key(name)}|${i - 1}`) ?? find(tree, `piece-${key(name)}|${i}`))[RAW].children.at(-1);
const tableOf = (...cells) => [cells, cells.map(() => "---"), cells].map((row) => `| ${row.join(" | ")} |`).join("\n");
test("a table its words fit in stays in the text's column, a wider one reaches out on both sides, and code never does", async () => {
  const long = "words ".repeat(20).trim(), code = (n) => `\`\`\`js\n${"x".repeat(n)}\n\`\`\``;
  const pieces = [tableOf("a", "b", "c", "d", "e", "f", "g"), tableOf(long, long), code(20), code(100), code(900)];
  const files = { "a.md": `# A\n\nVerdict: good, done.\n\nText.\n\n${pieces.join("\n\nBetween.\n\n")}\n\n## One\n\na\n\n## Two\n\nb\n\n## Three\n\nc\n` };
  const { docs, draw, cx } = await open(files, here);
  docs.show(key("a.md"), cx);
  for (const width of [936, 1100, 1500, 2400]) {
    docs.width = width;
    const { left, column, outlined, past } = docs.across(docs.doc()), page = draw(), right = left + column;
    const box = (i) => { const el = i ? partIn(page, "a.md", i) : find(page, `piece-${key("a.md")}|0`)[RAW].children.at(-1), from = left + (style(el, "ml") ?? 0); return { from, to: from + style(el, "w") }; };
    const [header, text, small, prose, short, line, endless] = [0, 1, 2, 4, 6, 8, 10].map(box);
    for (const at of [header, text, small, short, line, endless]) assert.deepEqual(at, { from: left, to: right }, `at ${width}`);
    assert.equal(outlined, width > 1000);
    assert.equal(prose.from < left, width !== 1100, `at ${width} the list ${outlined ? "leaves" : "isn't there, so there's"} room`);
    assert.ok(prose.from >= EDGE && prose.to <= (outlined ? right + past : width - EDGE), `at ${width}: ${JSON.stringify(prose)}`);
    assert.ok(Math.abs(left - prose.from - (prose.to - right)) <= 1, "as far on both sides");
    assert.ok(prose.to - prose.from <= 900, "no wider than its columns read well");
  }
  docs.setWide(docs.doc(), true);
  assert.ok(findAll(draw(), (n) => style(n, "ml") < -30).length === 0, "a page already wide has no more to give");
});

test("a picture the column would draw under half its size goes wider by itself, and any other stays in it", async () => {
  const sections = "\n\n## One\n\na\n\n## Two\n\nb\n\n## Three\n\nc\n";
  const { docs, draw, cx } = await open({ "a.md": `# A\n\n![](a.png)${sections}`, "b.md": "# B\n\n![](a.png)\n" }, here);
  // Where the picture starts and ends across the page, and how tall it is.
  const placed = (name, size, width, height = 2000) => {
    docs.show(key(name), cx); docs.width = width; docs.height = height;
    const doc = docs.doc(), { left, column, outlined } = docs.across(doc);
    docs.images.set(`${doc.key}|a.png`, { hash: doc.hash, path: "docs-images/a.png", size });
    const el = find(draw(), `image-${doc.key}|1`), drawn = el[RAW].children[0][RAW].children[0][RAW].children[0];
    const from = left + (style(el, "ml") ?? 0);
    return { from, to: from + style(drawn, "w") + 2, tall: style(drawn, "h"), left, right: left + column, outlined, width };
  };
  const sheet = { width: 3706, height: 1672 }, shot = { width: 1920, height: 1325 };

  for (const [name, width] of [["a.md", 936], ["b.md", 936], ["b.md", 1500]]) {
    const at = placed(name, sheet, width);
    assert.deepEqual([at.outlined, at.from, at.to], [false, EDGE, width - EDGE], `${name} at ${width}`);
  }
  const beside = placed("a.md", sheet, 1500), between = placed("b.md", { width: 1250, height: 700 }, 1500);
  assert.equal(beside.outlined, true);
  for (const at of [beside, between]) assert.ok(at.from < at.left && Math.abs(at.left - at.from - (at.to - at.right)) <= 1, "centered on the text, with the list beside it or without");

  const half = placed("b.md", sheet, 762);
  assert.deepEqual([half.from, half.to], [half.left, half.right], "a few pixels past the text would look like a slip");

  const roomy = placed("b.md", shot, 3000, 4000);
  assert.deepEqual([roomy.from, roomy.to], [540 - 1, 2460 + 1], "never past its real size, and over the text");
  const short = placed("b.md", shot, 3000, 1000);
  assert.ok(short.tall <= 850 && short.from < short.left && Math.abs(short.from + short.to - 3000) <= 1, JSON.stringify(short));
  const tall = placed("b.md", { width: 1400, height: 6000 }, 1500, 1000);
  assert.deepEqual([tall.from, tall.to], [tall.left, tall.right], "never narrower than the text");

  for (const size of [{ width: 1200, height: 675 }, { width: 960, height: 800 }]) {
    const at = placed("b.md", size, 1500);
    assert.deepEqual([at.from, at.to], [at.left, at.right], `${size.width} wide`);
  }
  docs.setWide(docs.doc(), true);
  const page = placed("b.md", sheet, 1500);
  assert.deepEqual([page.from, page.to], [EDGE, 1500 - EDGE], "a page already wide has no more to give");
});

test("at every width a wide picture leaves room for the comment button and the scrollbar, and for the list beside it", async () => {
  const { docs, draw, cx } = await open({ "a.md": `# A\n\n![](a.png)\n\n## One\n\na\n\n## Two\n\nb\n\n## Three\n\nc\n` }, here);
  docs.show(key("a.md"), cx); docs.height = 2000;
  const doc = docs.doc();
  for (const wide of [false, true]) for (const width of [560, 640, 700, 830, 1000, 1064, 1200, 1490, 2400]) {
    docs.setWide(doc, wide); docs.width = width; draw();
    docs.images.set(`${doc.key}|a.png`, { hash: doc.hash, path: "a.png", size: { width: 4000, height: 1600 } });
    docs.comments.pointed = docs.comments.over = 0;
    const page = draw(), { left, column, outlined, past } = docs.across(doc), button = findAll(page, (n) => kids(n).some((k) => k?.elementId === "comment-0")).at(-1);
    const picture = find(page, `image-${doc.key}|1`), from = left + style(picture, "ml"), to = from + style(picture[RAW].children[0][RAW].children[0][RAW].children[0], "w") + 2;
    const at = from + style(button, "left") - (style(picture, "ml") ?? 0), end = left + style(button, "left") + 24, list = left + column + past + 44;
    const own = find(page, `copy-at-${doc.key}|1`), level = style(button, "top") + 12 - (12 + 1 + style(own, "top") + 1 + 14);
    assert.ok(Math.abs(level) <= 2, `at ${width}: ${level}px off the picture's own buttons`);
    assert.ok(from >= 24 && left + style(button, "left") >= to, `at ${width}: the picture runs from ${from} to ${to}, its button from ${at}`);
    assert.ok(end <= (outlined ? list : width - 12), `at ${width}${wide ? ", wide" : ""}: the button ends at ${end}`);
  }
});

test("in wide view a big picture or table takes the list's place too, up to its real size and what fits the pane", async () => {
  const long = "words ".repeat(40).trim(), files = { "a.md": `# A\n\n![](a.png)\n\n${tableOf(long, long, long)}\n\n${tableOf("a", "b")}\n\n## One\n\na\n\n## Two\n\nb\n\n## Three\n\nc\n` }, { docs, draw, cx } = await open(files, here);
  docs.show(key("a.md"), cx); docs.width = 1490;
  const doc = docs.doc(); docs.setWide(doc, true);
  const picture = (size, height = 2160) => { docs.height = height; docs.images.set(`${doc.key}|a.png`, { hash: doc.hash, path: "a.png", size }); return style(find(draw(), `image-${doc.key}|1`)[RAW].children[0][RAW].children[0][RAW].children[0], "w") + 2; };
  const whole = 1490 - 2 * EDGE, { left, column, list } = docs.across(doc);
  assert.deepEqual([left, left + column + 44], [EDGE, list], "the words still end before the list");
  assert.equal(picture({ width: 3706, height: 1672 }), whole);
  assert.equal(picture({ width: 1300, height: 700 }), 1302, "never past its real size");
  assert.ok(picture({ width: 3706, height: 1672 }, 700) < whole, "nor past what fits");
  docs.height = 2160;
  const [needs, fits] = [2, 3].map((i) => style(partIn(draw(), "a.md", i), "w"));
  assert.ok(needs > column && needs <= whole && fits === column, `a table only as far as its words need: ${needs}`);
  docs.setWide(doc, false);
  assert.ok(picture({ width: 3706, height: 1672 }) < whole);
});

test("in wide view the list goes once for a picture and comes back once, with the rows it had, however the page is scrolled", async () => {
  const subs = Array.from({ length: 6 }, (_, i) => `### Sub ${i}\n\nWords.`).join("\n\n"), { docs, cx } = await open({ "a.md": `# A\n\nTop.\n\n## One\n\n${"Line.\n\n".repeat(6)}## Two\n\n${subs}\n\n![](a.png)\n\n## Three\n\n${"More.\n\n".repeat(30)}` }, here);
  docs.show(key("a.md"), cx); docs.width = 1500; docs.height = 900;
  const doc = docs.doc(), scroll = docs.scrolls.get(doc.key), waits = [], timed = { ...cx, timer: { every() {}, after: (ms, fn) => waits.push({ at: Date.now() + ms, fn }) } };
  scroll.viewport = 850; docs.setWide(doc, true);
  const now = Date.now; let clock = now();
  const frame = (y) => {
    clock += 16; for (const one of waits.splice(0)) if (one.at <= clock) one.fn(timed); else waits.push(one);
    docs.images.set(`${doc.key}|a.png`, { hash: doc.hash, path: "a.png", size: { width: 3000, height: 1400 } });
    [null, ...doc.blocks].forEach((b, i) => docs.heights.set(`${doc.key}|${i}`, !b ? 200 : b.kind === "image" ? 640 : 40));
    if (y !== undefined) { scroll.y = y; docs.pieces.movedAt = clock; docs.followScroll(timed); }
    const list = find(docs.render(timed), "outline");
    return list ? [style(list, "opacity") ?? 1, findAll(list, (n) => /^to-\d+$/.test(n.elementId ?? "")).length].join(" ") : "gone";
  };
  const go = (from, to, by) => Array.from({ length: Math.ceil(Math.abs(to - from) / by) + 1 }, (_, i) => from + Math.sign(to - from) * Math.min(i * by, Math.abs(to - from)));
  Date.now = () => clock;
  try {
    for (const [name, ys] of [["slowly down", go(0, 1700, 6)], ["slowly up", go(1700, 0, 6)], ["quickly down", go(0, 1700, 80)], ["quickly up", go(1700, 0, 80)], ["back and forth", [1, 2, 3].flatMap(() => [...go(0, 1700, 120), ...go(1700, 0, 120)])]]) {
      const seen = [...ys, ...Array(40)].map(frame).filter((one, i, all) => one !== all[i - 1]), first = seen.findIndex((one) => one.startsWith("0 "));
      assert.equal(seen[first].slice(2), seen[first - 1].slice(2), `${name}: it goes with the rows it had`);
      assert.deepEqual(seen.slice(first + 1).map((one) => one.split(" ")[0]), ["gone", "0", "1"], `${name}: gone once, back once`);
    }
  } finally { Date.now = now; }
});

// A doc in wide view with each piece as tall as `tall` says, and how much the list beside it shows.
async function inWide(body, { width = 1500, tall = () => 40 } = {}) {
  const files = { "a.md": body }, { docs, draw, cx } = await open(files, here);
  docs.show(key("a.md"), cx); docs.width = width; docs.height = 900;
  docs.setWide(docs.doc(), true); docs.scrolls.get(key("a.md")).viewport = 850;
  const lay = () => { const doc = docs.doc(); [null, ...doc.blocks].forEach((b, i) => docs.heights.set(`${doc.key}|${i}`, tall(b, i))); };
  const picture = (image) => docs.images.set(`${key("a.md")}|a.png`, { hash: docs.doc().hash, ...image });
  return { files, docs, draw, cx, lay, picture, shows: () => { const list = find(draw(), "outline"); return list ? style(list, "opacity") ?? 1 : null; } };
}
const BIG = { path: "a.png", size: { width: 3000, height: 1400 } };

test("in wide view the list is as tall as its headings wrap, so none of it is left under a picture", async () => {
  const doc = (name) => `# A\n\nTop.\n\n![](a.png)\n\n${Array.from({ length: 9 }, (_, i) => `## ${name} ${i}\n\nWords.`).join("\n\n")}`, tall = (b, i) => (i === 0 ? 410 : b.kind === "image" ? 640 : 40);
  const short = await inWide(doc("Part"), { tall }), long = await inWide(doc("A heading long enough to wrap onto a second line"), { tall });
  for (const one of [short, long]) { one.picture(BIG); one.lay(); }
  assert.equal(short.shows(), 1, "it ends above the picture");
  assert.notEqual(long.shows(), 1);
});

test("in wide view the list beside a doc waits for its pictures, so it never comes and goes as a wide one loads", async () => {
  const { picture, lay, shows, docs } = await inWide("# A\n\n![shot](a.png)\n\n## One\n\na\n\n## Two\n\nb\n\n## Three\n\nc\n", { tall: () => 100 });
  picture({ loading: true }); lay();
  assert.notEqual(shows(), 1);
  picture(BIG);
  assert.notEqual(shows(), 1);
  picture({ path: "a.png", size: { width: 300, height: 100 } }); docs.pieces.movedAt = 0;
  assert.ok(find(docs.render(context()), "outline"), "a small one leaves it");
});

test("in wide view a save that adds to the doc doesn't blink the list", async () => {
  const { files, docs, cx, picture, lay, shows } = await inWide(`# A\n\nTop.\n\n${Array.from({ length: 26 }, (_, i) => `## Part ${i}\n\nWords.`).join("\n\n")}\n\n![](a.png)\n\n${"More.\n\n".repeat(26)}`, { tall: (b) => (b?.kind === "image" ? 640 : 40) });
  picture(BIG); lay(); docs.scrolls.get(key("a.md")).y = 3000;
  assert.equal(shows(), 1);
  files["a.md"] += "\nOne more.\n"; await docs.load(cx); picture(BIG);
  assert.equal(shows(), 1);
});

test("the list fades where it was when the pane gets too narrow for it", async () => {
  const { docs, draw, lay } = await inWide("# A\n\n## One\n\na\n\n## Two\n\nb\n\n## Three\n\nc\n", { width: 1100 });
  lay(); const at = style(find(draw(), "outline"), "left");
  docs.width = 990; const going = find(draw(), "outline");
  assert.deepEqual([style(going, "opacity"), style(going, "left")], [0, at]);
});

test("the width button is there only where it widens the text", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# A\n\nWords.\n" }, here);
  docs.show(key("a.md"), cx); const doc = docs.doc();
  for (const width of [700, 721, 744, 745, 800, 1200]) {
    docs.width = width; docs.setWide(doc, false); const narrow = docs.across(doc); docs.setWide(doc, true);
    assert.equal(narrow.widens, docs.across(doc).column > narrow.column, `at ${width}`);
  }
});

test("a jump lets go of find's match, and a save on the way never leaves the page asking for a piece it hasn't got", async () => {
  const files = { "a.md": "# A\n\nText.\n\n## One\n\na\n\n## Two\n\nb\n" }, { docs, draw, cx } = await open(files, here);
  docs.show(key("a.md"), cx); docs.width = 1500; docs.height = 800; draw();
  const scroll = docs.scrolls.get(key("a.md")), waits = { ...cx, sleep: () => new Promise(() => {}) };
  waits.spawn = (fn) => { fn(waits); };
  scroll.content = 5000;
  for (let i = 0; i < 6; i++) docs.heights.set(`${key("a.md")}|${i}`, 900);
  docs.openFind(); docs.reveal(docs.doc(), { piece: 5, in: "block", from: 0, to: 1 }, waits);
  assert.ok(docs.held.hit);
  docs.jump(docs.doc(), 3, waits);
  assert.equal(docs.held.hit, undefined);
  const first = () => kids(find(draw(), `scroll-${key("a.md")}`))[0].elementId;
  assert.deepEqual([scroll.scrolledTo.at(-1), first()], [0, "scroll-anchor"], "it scrolls to the first child, which a save can't take away");
  files["a.md"] = "# A\n\nText.\n\n## Two\n\nb\n";
  await docs.load(cx); draw();
  assert.equal(docs.doc().blocks.length, 3);
  assert.deepEqual([scroll.scrolledTo.at(-1), first()], [0, "scroll-anchor"]);
});

test("the list beside a doc is there from its first draw, and stays there past a wide picture", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# A\n\nText.\n\n![](a.png)\n\n## One\n\na\n\n## Two\n\nb\n\n## Three\n\nc\n" }, here);
  docs.show(key("a.md"), cx); docs.width = 1500; docs.height = 2000;
  const list = () => { const el = find(draw(), "outline"); return el && [style(el, "opacity"), Boolean(find(el, "to-2")?.handlers.on_click)]; };
  assert.deepEqual(list(), [1, true]);
  [200, 200, 500].forEach((tall, i) => docs.heights.set(`${key("a.md")}|${i}`, tall));
  docs.images.set(`${key("a.md")}|a.png`, { hash: docs.doc().hash, path: "a.png", size: { width: 3000, height: 1000 } });
  docs.scrolls.get(key("a.md")).y = 500;
  assert.deepEqual(list(), [1, true]);
});

test("in the list beside a doc the next section's sub-headings open as the last one's fold away", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# A\n\n## One\n\n### In one\n\na\n\n## Two\n\n### In two\n\nb\n\n## Three\n\nc\n" }, here);
  docs.show(key("a.md"), cx); docs.width = 1500; docs.height = 2000; draw();
  const fold = (at) => find(draw(), `under-${key("a.md")}|${at}-fold`), says = () => text(find(draw(), "outline"));
  assert.deepEqual([says(), style(fold(0), "h")], ["On this pageOneIn oneTwoThree", undefined], "nothing moves as it opens");
  docs.jumpedTo = 3; draw();
  assert.equal(says(), "On this pageOneIn oneTwoIn twoThree", "both while they change places");
  assert.ok(style(fold(0), "h") !== undefined && style(fold(3), "h") !== undefined);
  docs.motion.folds.clear();
  assert.equal(says(), "On this pageOneTwoIn twoThree");
});

const ASKING = { "asks.md": "# Asks\n\nVerdict: needs you: 1 and 2\n\n## 1. Which one?\n\n- **a. The first.** Recommended: it fits.\n- **b. The second.** No.\n\n## 2. When?\n\n- **a. Now.** Early.\n- **b. Later.** Late.\n", "words.md": "# Words\n\nVerdict: needs you: sign in on the phone.\n", "plain.md": "# Plain\n\nText.\n" };
test("the list under a tab has each question left with what's recommended, and a press on one goes to it in its doc", async () => {
  const page = await open(ASKING, here), { docs, draw, cx } = page, said = (name) => docs.bar().docs.find((doc) => doc.key === key(name));
  for (const name of ["asks.md", "words.md", "plain.md"]) docs.show(key(name), cx);
  const { tree, ids } = listUnder(page, "asks.md"), row = (n) => text(find(tree, ids[n])), [, second] = said("asks.md").questions.map((one) => one.key);
  assert.equal(ids.length, 2);
  assert.match(row(0), /Which one\?.*Recommended A: The first$/); assert.match(row(1), /When\?$/, "with nothing recommended, only the question");
  assert.ok(says(tree, "2 questions open"));
  click(find(tree, ids[1]), cx);
  assert.deepEqual([docs.active, docs.arriving?.question, page.row.asks.held], [key("asks.md"), second, null]);
  docs.runCommand("answer=1b", cx);
  assert.deepEqual(listUnder(page, "asks.md").ids, [`ask-${second}`], "an answered one leaves it");
  docs.runCommand("answer=2a", cx);
  assert.equal(text(find(listUnder(page, "asks.md").tree, "ask-doc")), "Your answers haven't been sent yet");
  assert.match(text(find(listUnder(page, "words.md").tree, "ask-doc")), /sign in on the phone/i, "one that asks no question says what it wants");
  assert.deepEqual([said("plain.md").questions, find(draw(), `row-tab-${key("plain.md")}`)[RAW].children.length], [undefined, 1], "and one that needs nothing has no list");
});

test("a press on the tab you're on holds its list open for the arrow keys, and one on another goes there", async () => {
  const page = await open(ASKING, here), { docs, row, draw, cx } = page, asks = `tab-${key("asks.md")}`;
  docs.show(key("words.md"), cx); docs.show(key("asks.md"), cx); draw();
  const list = () => find(draw(), `${asks}-inside`), type = (k) => list().handlers.on_key_down({ key: k }, { ...cx, stop_propagation() {} }), lit = () => findAll(draw(), (n) => /^ask-/.test(n.elementId ?? "") && style(n, "bg") === theme().selected).map((n) => text(n).slice(0, 6));
  let back = 0; docs.handle.focus = () => { back++; };
  click(find(draw(), asks), cx); assert.ok(list());
  type("down"); type("down"); const second = lit(); type("down"); const first = lit(); type("up");
  back = 0; assert.deepEqual([second.length, first.length, lit()], [1, 1, second]); assert.notDeepEqual(first, second, "round from the last to the first");
  type("escape"); assert.deepEqual([list(), back, docs.active], [null, 1, key("asks.md")], "and the page has the keyboard again");
  click(find(draw(), asks), cx); type("up"); type("enter");
  assert.deepEqual([list(), docs.arriving?.question], [null, docs.bar().docs[1].questions[1].key]);
  click(find(draw(), asks), cx); back = 0; click(find(draw(), asks), cx); assert.deepEqual([list(), back], [null, 1], "a second press closes it, and the page has the keyboard");
  click(find(draw(), asks), cx); type("down"); row.asks.only([]); assert.equal(row.asks.at, -1, "one whose doc stopped asking leaves no row picked in the next");
  click(find(draw(), `tab-${key("words.md")}`), cx); assert.deepEqual([docs.active, row.asks.held], [key("words.md"), null]);
});

test("Next goes through the open docs that need you from left to right and round, and then the ones that aren't open", async () => {
  const p = await stepping({ ...TRIO, "four.md": "# Four\n\nVerdict: needs you: pick four.\n", "plain.md": "# Plain\n\nText.\n" });
  for (const name of ["plain.md", "four.md", "two.md"]) p.docs.show(key(name), p.cx);
  p.docs.show(key("four.md"), p.cx);
  assert.equal(p.next().tip, "Next: Two", "the next tab, past nothing"); p.docs.show(key("two.md"), p.cx);
  assert.equal(p.next().tip, "Next: One", "round to the first");
  p.docs.show(key("plain.md"), p.cx); assert.equal(p.next().tip, "Next: Four", "from one that asks nothing, the one after it");
  for (const name of ["one.md", "two.md"]) p.docs.close(key(name), p.cx);
  p.docs.show(key("four.md"), p.cx); assert.match(p.next().tip, /^Next: (One|Two|Three)$/, "with no other open, one that isn't");
});

test("an old answer that went doesn't hide what a doc asks now", async () => {
  const files = { ...ASKING }, page = await open(files, here), { docs, cx } = page, ask = () => docs.bar().docs[0].ask;
  docs.show(key("asks.md"), cx); docs.runCommand("answer=1a", cx); docs.runCommand("answer=2a", cx);
  assert.equal(ask(), "Your answers haven't been sent yet");
  const all = host.state.shared["tc.docs.answers"], mine = all[key("asks.md")];
  all[key("asks.md")] = { ...mine, said: Object.fromEntries(Object.entries(mine.said).map(([q, one]) => [q, { ...one, sent: one.pick }])) };
  files["asks.md"] = files["asks.md"].replace("needs you: 1 and 2", "needs you: sign in on the phone."); await docs.load(cx);
  assert.match(ask() ?? "", /sign in on the phone/i);
});

test("over the only doc that needs you Next is dim and keeps its place, so going to another open doc moves nothing", async () => {
  const p = await stepping({ "one.md": TRIO["one.md"], "plain.md": "# Plain\n\nText.\n" });
  assert.equal(p.next(), null, "alone there's nothing to hold still");
  p.docs.show(key("plain.md"), p.cx);
  const look = (name) => { p.docs.show(key(name), p.cx); const tree = p.draw(); return [style(find(tree, "doc-tools"), "min_w"), style(find(tree, "next-ask"), "w")]; };
  for (const width of [1400, 740]) { p.docs.width = width; assert.deepEqual(look("one.md"), look("plain.md")); }
  p.docs.show(key("one.md"), p.cx); assert.deepEqual([p.next().tip, p.next().handlers.on_click], ["No other doc needs you", undefined]);
  p.docs.show(key("plain.md"), p.cx); assert.equal(p.next().tip, "Next: One");
});

test("the button for the docs that don't fit has a dot while one of them needs you, and lists that one first", async () => {
  const { docs, row, draw, cx } = await open({ ...ASKING, "more.md": "# More\n\nText.\n" }, here), names = ["plain.md", "asks.md", "more.md", "words.md"];
  for (const name of names) docs.show(key(name), cx);
  const dots = () => findAll(find(draw(), "tab-list-button"), (n) => style(n, "bg") === theme().needs_words).length;
  docs.width = 700; row.room = 2 * 164 + 60; draw();
  assert.deepEqual([text(find(draw(), "tab-list-button")), dots()], ["+2", 1]);
  row.list.setOpen(true, cx);
  assert.deepEqual([...new Set(findAll(draw(), (n) => /^tab-list-~.*\.md$/.test(n.elementId ?? "")).map((n) => n.elementId.split("/").at(-1)))], ["asks.md", "plain.md"]);
});

test("the button for the list of sections is there, and opens it, only while the list isn't beside the text", async () => {
  const { docs, draw, cx } = await open(DOCS, here);
  docs.show(key("asks.md"), cx); docs.height = 2000;
  const menu = (width) => { docs.width = width; click(find(draw(), "contents"), cx); return Boolean(find(draw(), "contents-menu")); };
  docs.width = 1500; assert.equal(find(draw(), "contents"), null, "it's beside the text"); assert.equal(menu(800), true);
  docs.contents = true; assert.ok(find(draw(), "contents-menu")); docs.key({ key: "escape" }, cx);
  assert.equal(find(draw(), "contents-menu"), null, "Escape closes it at once"); docs.contents = true; draw();
  const menuNow = () => { draw(); docs.motion.asides.clear(); return find(draw(), "contents-menu"); }; // Once it has faded out.
  docs.width = 1500; draw(); docs.width = 800;
  assert.equal(menuNow(), null, "it doesn't open again by itself after the list was there");
  menu(600); docs.key({ key: "escape" }, context());
  assert.equal(menuNow(), null, "Escape closes it, like any menu");
});

test("a question's cards end at the text's edge too", async () => {
  const files = { "q.md": "# Q\n\nVerdict: needs you: pick one.\n\nText.\n\n## 1. Which way?\n\n- **a. This one** (recommended). It's short.\n- **b. That one.** It's long.\n" };
  const { docs, draw, cx } = await open(files, here);
  docs.show(key("q.md"), cx); docs.width = 936;
  const cards = docs.doc().blocks.map((_, i) => i).filter((i) => docs.answers.at(docs.doc(), i));
  assert.ok(cards.length > 0);
  for (const i of cards) assert.equal(style(partIn(draw(), "q.md", i + 1), "w"), docs.across(docs.doc()).column);
});

test("the font picked for docs sets its running text, and what's small or pressed keeps the panels' own", async () => {
  const words = ["The title", "Pick one of them.", "In short.", "A paragraph.", "An item.", "A heading", "A cell", "What it shows", "Which one?", "The first choice"];
  const files = { "a.md": "# The title\n\nVerdict: needs you: Pick one of them.\n\n**TL;DR**\n\n- In short.\n\nA paragraph.\n\n- An item.\n\n## A heading\n\n| a | b |\n|---|---|\n| A cell | d |\n\n![What it shows](x.png)\n\n## 1. Which one?\n\n- **a. The first choice.** Recommended: yes.\n- **b. The second.** No.\n" };
  const { docs, draw, cx } = await open(files, here);
  docs.show(key("a.md"), cx); docs.images.set(`${key("a.md")}|x.png`, { path: "x.png", size: { width: 900, height: 400 } });
  const fonts = () => { const page = draw(); return words.map((said) => fontOf(page, said)); };
  const ui = "Allo TT", split = (serif) => [serif, ui, serif, serif, serif, serif, ui, ui, serif, ui];
  assert.deepEqual(fonts(), split("Allo TT"), "nothing picked");
  host.state.shared[FONT] = { font: "figtree" };
  assert.deepEqual(fonts(), split("Allo TT"), "a choice saved before there were two");
  host.state.shared[FONT] = { font: "libron" };
  assert.deepEqual(fonts(), split("Literata"), "no serif picked");
  const laid = docs.lies(docs.doc());
  host.state.shared[FONT] = { font: "libron", serif: "plex" };
  assert.deepEqual(fonts(), split("IBM Plex Serif"));
  assert.notEqual(docs.lies(docs.doc()), laid, "its pieces are measured again");
  for (const gone of ["libron", "platypi"]) {
    host.state.shared[FONT] = { font: "libron", serif: gone };
    assert.deepEqual(fonts(), split("Literata"), `${gone}, which was taken out and can still be saved`);
  }
  host.state.shared[FONT] = { font: "allo", serif: "literata" };
  assert.deepEqual(fonts(), split("Allo TT"), "Sans, whatever Serif means");
  delete host.state.shared[FONT];
});

test("a font changed in another pane keeps what's being read in place, as the Aa button does", async () => {
  const { docs, draw, cx } = await open({ "a.md": `# Long\n\n${Array.from({ length: 8 }, (_, i) => `Part ${i}.`).join("\n\n")}\n` }, { ...here, shared: { [FONT]: { font: "libron" } } }), id = key("a.md");
  docs.show(id, cx); draw();
  for (let i = 0; i <= 8; i++) docs.heights.set(`${id}|${i}`, 300);
  Object.assign(docs.scrolls.get(id), { viewport: 400, content: 2700, y: 1067 }); docs.held = null; draw();
  assert.equal(docs.held, null);
  host.state.shared[FONT] = { font: "libron", serif: "plex" }; draw();
  assert.equal(docs.held?.piece, 4);
  delete host.state.shared[FONT];
});

test("a doc starts where the list does beside its outline, and sits in the middle without one", async () => {
  const files = { "long.md": "# L\n\n## One\n\na\n\n## Two\n\nb\n\n## Three\n\nc\n", "short.md": "# S\n\nText.\n" };
  const { docs } = await open(files, here);
  const at = (name, width) => { docs.width = width; return docs.across(docs.doc(key(name))); };
  assert.deepEqual([at("long.md", 1660).outlined, at("long.md", 1660).left], [true, docs.across().left]);
  for (const [name, width] of [["long.md", 640], ["long.md", 936], ["short.md", 1660]]) {
    const { left, column, outlined } = at(name, width);
    assert.deepEqual([outlined, left], [false, width - left - column], `${name} at ${width}`);
  }
});

test("a doc's path clicked in a terminal opens in the page, and any other Markdown file is left alone", async () => {
  const { docs, cx } = await open(DOCS, here);
  const { handleLink } = await loadMod("tc-docs/link.js");

  assert.equal(handleLink({ link: { path: "/fake/home/code/README.md" } }), "pass");
  assert.equal(handleLink({ link: { path: `${PLANS}/notes/shots/deep.md` } }), "pass");
  assert.equal(handleLink({ link: { path: "/fake/home/docs/nav/shot.png" } }), "pass");
  assert.equal(handleLink({ link: { path: "/fake/home/docs/nav/plan.md" } }), "handled");
  assert.equal(handleLink({ link: {} }), "pass");
  assert.equal(handleLink({ link: { path: `${PLANS}/report.md` } }), "handled");

  host.state.panes = [{ mod: "tc-docs", tab: "tab1" }];
  host.state.focused = { tab: "tab1" };
  for (const tick of cx.ticks) tick(cx);
  assert.equal(docs.active, key("report.md"));
});

const NAV = { "nav/plan.md": "# Nav plan\n\nText.\n", "nav/picks.md": "# Nav picks\n\nVerdict: needs you: pick a menu.\n", "solo/plan.md": "# Solo plan\n\nText.\n" };
// Nothing is unread, also a doc dated at noon in a test that runs in the morning.
const readAll = { "tc.docs": { since: NOW + 86400000, seen: {}, done: {} } };

test("a task's row has the icon its main doc's own row has, and one with no outcome has none", async () => {
  const files = { "nav/plan.md": "# Nav\n\n❌ Two issues.\n", "nav/more.md": "# Nav sizes\n\n❌ Two issues.\n", "font/plan.md": "# Font\n\nText.\n", "font/more.md": "# Font sizes\n\nText.\n" };
  const { draw } = await open(files, { ...here, shared: readAll }), marks = (name) => findAll(find(draw(), `folder-${PLANS}/${name}`), (n) => /circle-x/.test(String(n.arg))).length;
  assert.deepEqual([marks("nav"), marks("font")], [1, 0]);
});

test("a task's folder opens on its docs and stays open after a reload, and what needs you is still on top", async () => {
  const files = { ...NAV, "nav/more.md": "# Nav sizes\n\nText.\n" }, { draw, cx } = await open(files, { ...here, shared: readAll }), list = () => text(find(draw(), "docs-list")), folder = `folder-${PLANS}/nav`;
  assert.ok(list().indexOf("Pick a menu.") < list().indexOf("Everything else"), "the ask leads the page");
  assert.equal(list().split("Nav picks").length - 1, 1, "and shows there only");
  assert.match(list(), /Everything elseBy dayBy kindToday3/, "the one day under it has the count, so it isn't said twice");
  assert.match(text(find(draw(), folder)), /^Nav plan2Plan.*Text\.$/, "a folder is named by its newest doc, with how many it has and what that one says");
  assert.equal(find(draw(), `many-${PLANS}/nav`).tip, undefined, "a tooltip would only say it again");
  assert.equal(find(draw(), `doc-${key("nav/plan.md")}`), null);

  click(find(draw(), folder), cx);
  const again = await page();
  assert.ok(find(again.draw(), `doc-${key("nav/plan.md")}`), "still open");
  again.cx.timer.after = (_ms, fn) => fn(again.cx); // Its rows stay until it has folded shut.
  click(find(again.draw(), folder), again.cx);
  assert.ok(!find(again.draw(), `doc-${key("nav/plan.md")}`));
});

test("a doc shows once, so one that leads the page isn't in its folder too", async () => {
  const { docs, draw, cx } = await open({ ...NAV, "nav/old.md": "# Nav first try\n\nVerdict: good, nothing for you.\n" }, { ...here, shared: { "tc.docs": { since: 0, seen: {}, done: {} } } });
  for (const view of ["day", "kind"]) {
    docs.runCommand(`view=${view}`, cx);
    for (const name of [...Object.keys(NAV), "nav/old.md"]) assert.equal(findAll(draw(), (n) => n.elementId === `doc-${key(name)}`).length, 1, `${view}: ${name}`);
  }
  click(find(draw(), `doc-${key("nav/old.md")}`), cx);
  assert.equal(docs.active, key("nav/old.md"));
});

test("a folder opened in one page stays open when another page opens a second one", async () => {
  const files = { ...NAV, "nav/more.md": "# Nav sizes\n\nText.\n", "font/a.md": "# A\n\nText.\n", "font/b.md": "# B\n\nText.\n" }, one = await open(files, { ...here, shared: readAll }), two = await page();
  click(find(one.draw(), `folder-${PLANS}/nav`), one.cx);
  click(find(two.draw(), `folder-${PLANS}/font`), two.cx);
  const { draw } = await page();
  for (const name of ["nav/plan.md", "font/a.md"]) assert.ok(find(draw(), `doc-${key(name)}`), name);
});

// Moves a doc's file, or removes it with no `to`.
const move = (files, from, to) => { if (to) files[to] = files[from]; delete files[from]; };
const stateOf = (name) => { const s = host.state.shared["tc.docs"]; return { seen: s.seen[key(name)], opened: s.opened?.[key(name)], done: s.done[key(name)] }; };

test("a doc moved into a folder keeps its read, opened and done marks, its answers and its changed lines", async () => {
  const files = { ...DOCS }, { docs, draw, cx } = await open(files, { ...here, shared: { "tc.docs": { since: 0, seen: {}, opened: {}, done: {} } } });
  click(find(draw(), `doc-${key("report.md")}`), cx); pass(31, { docs, draw, cx }); docs.show(null, cx);
  markDone(draw, key("asks.md"), { ...cx, stop_propagation() {} });
  host.state.shared["tc.docs.answers"] = { [key("asks.md")]: { from: null, said: { 1: { pick: "a" } } } };
  files["report.md"] += "\nOne more line.\n"; // Saved again after it was read, then moved.
  await docs.load(cx);
  const before = { asks: stateOf("asks.md"), report: stateOf("report.md") };
  assert.ok(before.asks.done && before.report.seen && before.report.opened, JSON.stringify(before));

  move(files, "asks.md", "font/asks.md"); move(files, "report.md", "font/report.md");
  await docs.load(cx);
  assert.deepEqual({ asks: stateOf("font/asks.md"), report: stateOf("font/report.md") }, before);
  assert.deepEqual(host.state.shared["tc.docs.answers"][key("font/asks.md")].said, { 1: { pick: "a" } });
  click(find(draw(), `doc-${key("font/report.md")}`), cx);
  assert.match(text(find(draw(), "since-read")), /^1 change since you read it/);
});

test("a doc with the same text as one that's gone or missing for a moment takes none of its marks", async () => {
  const ask = "# Same\n\nVerdict: needs you: pick one.\n", files = { "a/plan.md": ask, "b/plan.md": ask }, { docs, draw, cx } = await open(files, { ...here, shared: { "tc.docs": { since: 0, seen: {}, opened: {}, done: {} } } });
  docs.docs.filter((d) => d.key === key("a/plan.md")).forEach((d) => markDone(draw, d.key, { ...cx, stop_propagation() {} }));
  const marks = stateOf("a/plan.md");
  assert.ok(marks.done);

  move(files, "a/plan.md");
  await docs.load(cx);
  assert.deepEqual(stateOf("b/plan.md"), { seen: undefined, opened: undefined, done: undefined });
  files["a/plan.md"] = ask;
  await docs.load(cx);
  assert.deepEqual(stateOf("a/plan.md"), marks, "back with its own marks");
});

test("a doc moved before the page kept a record of its docs keeps its marks", async () => {
  const files = { ...DOCS }, { docs, draw, cx } = await open(files, { ...here, shared: { "tc.docs": { since: 0, seen: {}, opened: {}, done: {} } } });
  markDone(draw, key("asks.md"), { ...cx, stop_propagation() {} });
  const marks = stateOf("asks.md");
  delete host.state.shared["tc.docs.listed"];
  move(files, "asks.md", "font/asks.md");
  await docs.load(cx);
  assert.deepEqual(stateOf("font/asks.md"), marks);
});

test("another doc saved where a done one moved away from asks for itself", async () => {
  const files = { ...DOCS }, { docs, draw, cx } = await open(files, { ...here, shared: { "tc.docs": { since: 0, seen: {}, opened: {}, done: {} } } });
  markDone(draw, key("asks.md"), { ...cx, stop_propagation() {} });
  move(files, "asks.md", "font/asks.md");
  await docs.load(cx);
  files["asks.md"] = "# Pick a color\n\nVerdict: needs you: pick one of the two.\n";
  await docs.load(cx);
  assert.equal(stateOf("asks.md").done, undefined);
  assert.ok(says(draw(), "1 doc needs you"));
});

test("a moved doc put back where it was has its marks", async () => {
  const files = { ...DOCS }, { docs, draw, cx } = await open(files, { ...here, shared: { "tc.docs": { since: 0, seen: {}, opened: {}, done: {} } } });
  markDone(draw, key("asks.md"), { ...cx, stop_propagation() {} });
  const marks = stateOf("asks.md");
  for (const [from, to] of [["asks.md", "font/asks.md"], ["font/asks.md", "asks.md"], ["asks.md", "font/asks.md"]]) {
    move(files, from, to);
    await docs.load(cx);
    assert.deepEqual(stateOf(to), marks, to);
  }
});

test("docs with the same text that move together each keep their own marks", async () => {
  const ask = "# Same\n\nVerdict: needs you: pick one.\n", files = { "x/plan.md": ask, "y/plan.md": ask }, home = "/fake/home", { docs, draw, cx } = await open(files, { ...here, shared: { "tc.docs": { since: 0, seen: {}, opened: {}, done: {} } } });
  markDone(draw, key("y/plan.md"), { ...cx, stop_propagation() {} });
  const listed = host.state.exec, at = (path) => path.replace(PLANS, `${home}/docs`);
  host.state.exec = async (...args) => { const out = await listed(...args); return { ...out, stdout: at(out.stdout.replaceAll(PLANS, `${home}/docs`)) }; };
  host.state.readTextFile = async (path) => files[path.slice(`${home}/docs/`.length)] ?? null;
  await docs.load(cx);
  const { done } = host.state.shared["tc.docs"];
  assert.deepEqual([done["~/docs/x/plan.md"], done["~/docs/y/plan.md"]], [undefined, "Pick one."]);
});

// The real shell on this computer lists real files, so each system's script runs in CI.
test("the listing finds docs right in a docs folder and one folder down, and no deeper", async () => {
  const root = realpathSync.native(tempFolder("docs-list-")).replace(/\\/g, "/");
  for (const name of ["docs/loose.md", "docs/ABC-123/plan.md", "docs/two words/it's.md", "docs/ABC-123/shots/scratch.md", "docs/ABC-123/shot.png", ".claude/plans/old.md"]) {
    mkdirSync(join(root, name, ".."), { recursive: true });
    writeFileSync(join(root, name), "# T\n");
  }
  const { docs, cx } = await open(DOCS, {
    home: root, window: { platform: process.platform === "win32" ? "windows" : "macos", visible: true }, readTextFile: async () => "# T\n",
    exec: (file, args) => new Promise((done) => execFile(file, args, (e, stdout, stderr) => done({ code: e?.code ?? 0, stdout, stderr }))),
  });
  await docs.load(cx);
  assert.equal(docs.error, null);
  assert.deepEqual(docs.docs.map((d) => [d.key, d.task]).sort(), [["~/.claude/plans/old.md", ""], ["~/docs/ABC-123/plan.md", "ABC-123"], ["~/docs/loose.md", ""], ["~/docs/two words/it's.md", "two words"]]);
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
  const one = `${NOW} 1 ${PLANS}/asks.md`, both = `${one}\n${NOW} 1 ${PLANS}/report.md`;
  let older;
  host.state.exec = () => new Promise((resolve) => { older = () => resolve({ code: 0, stdout: one, stderr: "" }); });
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

test("the search box sits beside the list's title, and under it once that leaves it too short", async () => {
  const { docs, draw } = await open(DOCS, here);
  const box = (width) => { docs.width = width; return style(find(draw(), "find-box"), "w"); };
  assert.deepEqual([box(1400), box(640), box(455)], [210, 210, 173]);
  assert.deepEqual([box(411), box(240)], [undefined, undefined]);
});

test("a narrow pane's row drops what leaves no room for the open doc's name, and keeps every tool", async () => {
  const { docs, draw, cx } = await open(DOCS, { ...here, ...SESSION, panes: [{ pane: "p1", tab: "tab1", terminal: "t1" }, { pane: "p2", tab: "tab1", mod: "tc-docs" }], shared: { [FONT]: { font: "figtree" } } });
  docs.show(key("report.md"), cx); docs.show(key("asks.md"), cx); docs.at = "tab1";
  const bar = (width) => { docs.width = width; const page = draw(); return { list: find(page, "to-docs"), forward: Boolean(find(page, "forward")), tab: Boolean(find(page, `tab-${key("asks.md")}`)), tools: ["back", "find-open", "aa-button"].every((id) => find(page, id)) }; };
  assert.equal(bar(1400).forward, false, "with nothing ahead");
  docs.go("back", cx); docs.show(key("asks.md"), cx); docs.go("back", cx); docs.go("back", cx); docs.go("forward", cx); docs.ahead = ((was) => (way) => (way === "forward" ? 1 : was.call(docs, way)))(docs.ahead);
  assert.deepEqual([1400, 456, 455, 396, 395].map(bar).map(({ forward }) => forward), [true, true, false, false, false]);
  assert.deepEqual([1400, 396, 395].map(bar).map(({ tab }) => tab), [true, true, false]);
  const [rest] = findAll(find(draw(), "page-bar"), (n) => n[RAW]?.children?.some((one) => findAll(one, (el) => el.elementId === "close-half").length && one.elementId !== "page-bar")).map((row) => row[RAW].children[0]);
  assert.ok(style(rest, "overflow_hidden") && find(rest, "aa-button"), "what runs over in a sliver is the rest of the row, never the ×");
  assert.equal(bar(240).list.tip, "All docs");
  assert.ok(bar(240).tools);
  docs.show(null, cx);
  assert.ok(bar(300).tab, "on the list, the tabs are how to get back to a doc");
});

test("a short pane closes up the top of the page, and a flat one leaves the answers bar out", async () => {
  const files = { "q.md": "# Q\n\nVerdict: needs you: pick one.\n\nText.\n\n## 1. Which way?\n\n- **1a (recommended): This one.** It's short.\n- **1b: That one.** It's long.\n" };
  const { docs, draw, cx } = await open(files, here);
  docs.show(key("q.md"), cx);
  const at = (height) => { docs.height = height; docs.draws?.clear?.(); const page = draw(); return { title: style(findAll(page, (n) => style(n, "text_size") && text(n).startsWith("Q") && style(n, "font_semibold") !== undefined)[0], "text_size"), bar: says(page, "0 of 1 answered"), hint: /Can't tell which session asked/.test(text(find(page, `float-${key("q.md")}-in`) ?? "")) }; };
  assert.deepEqual([at(600), at(304), at(120)], [{ title: 30, bar: true, hint: true }, { title: 24, bar: true, hint: false }, { title: 24, bar: false, hint: false }]);
  docs.height = 304; assert.ok(says(draw(), "Use recommended"), "the shorter label keeps the bar to one line");
});

test("a table too narrow for its columns keeps them readable and scrolls sideways", async () => {
  const row = (n, words = "ten letters") => tableOf(...Array(n).fill(words));
  const { docs, draw, cx } = await open({ "a.md": `# A\n\n${row(3)}\n\n${row(6)}\n\n${row(6, "1")}\n` }, here);
  docs.show(key("a.md"), cx);
  const wide = (width) => { docs.width = width; const page = draw(); return [1, 2, 3].map((i) => Boolean(find(page, `table-${key("a.md")}|${i}`))); };
  assert.deepEqual([wide(775), wide(455), wide(300)], [[false, false, false], [false, true, false], [true, true, false]], "six numbers fit as they are");
});

test("a table that scrolls sideways runs from edge to edge of the pane, or to the text's end beside the list", async () => {
  const { docs, draw, cx } = await open({ "a.md": `# A\n\n${tableOf(...Array(14).fill("ten letters"))}\n\n## B\n\nb\n\n## C\n\nc\n\n## D\n\nd\n` }, here);
  docs.show(key("a.md"), cx);
  docs.scrolls.get(key("a.md")).viewport = 900;
  docs.doc().blocks.forEach((_b, i) => docs.heights.set(`${key("a.md")}|${i}`, 100));
  for (const width of [700, 1100]) {
    docs.width = width;
    const page = draw(), { left } = docs.across(docs.doc()), box = findAll(page, (n) => kids(n).some((k) => k?.elementId === `table-${key("a.md")}|1`)).at(-1), from = left + style(box, "ml");
    assert.deepEqual([from, from + style(box, "w")], [0, width === 700 ? width : left + docs.across(docs.doc()).column]);
  }
});

test("a table goes wider only for columns too narrow to read, as far on both sides, and leaves the list its place", async () => {
  const code = (n) => `\`\`\`js\n${"x".repeat(n)}\n\`\`\``, sections = "\n\n## B\n\nb\n\n## C\n\nc\n\n## D\n\nd\n";
  const show = async (piece, width = 1100) => {
    const { docs, draw, cx } = await open({ "a.md": `# A\n\n${piece}${sections}` }, { ...here, width });
    docs.show(key("a.md"), cx);
    [null, ...docs.doc().blocks].forEach((_b, i) => docs.heights.set(`${key("a.md")}|${i}`, 100));
    const page = draw(), { left, column } = docs.across(docs.doc()), el = partIn(page, "a.md", 1), from = left + style(el, "ml");
    return { docs, before: left - from, after: from + style(el, "w") - left - column, end: from + style(el, "w"), slides: Boolean(find(page, `table-${key("a.md")}|1`)) };
  };
  const words = tableOf("words ".repeat(20), "words ".repeat(20)), table = await show(words, 1500), close = await show(words), long = await show(code(110), 1500);
  assert.deepEqual([table.after, table.before > 0, long.before || 0, long.after || 0], [table.before, true, 0, 0]);
  assert.deepEqual([close.before || 0, close.after || 0], [0, 0], "with no room before the list, it stays in the column");
  const chinese = "\u4e2d".repeat(30), thin = "l".repeat(31), rule = "|---|---|", row = (cell) => `| ${cell} | ${cell} |`;
  const [alone, beside] = [await show([row(chinese), rule].join("\n"), 1500), await show([row(chinese), rule, row(thin)].join("\n"), 1500)];
  assert.deepEqual([beside.before, beside.after], [alone.before, alone.after], "a wide letter counts as two");
  assert.ok(alone.before > 100);
});

test("open docs that don't all fit show as whole tabs, with a button that lists the rest", async () => {
  const files = Object.fromEntries(["One", "Two", "Three", "Four", "Five", "Six"].map((name) => [`${name}.md`, `# ${name} has a title that runs on well past any tab\n\nText.\n`])), names = Object.keys(files);
  const { docs, row, draw, cx } = await open(files, here);
  for (const name of names) docs.show(key(name), cx);
  docs.width = 1100;
  const button = () => find(draw(), "tab-list-button"), listed = () => [...new Set(findAll(draw(), (n) => /^tab-list-~.*\.md$/.test(n.elementId ?? "")).map((n) => n.elementId.split("/").at(-1)))], at = (room) => { find(draw(), "tab-room").handlers.on_size_change({ width: room, height: 28 }, cx); return shown(); };
  const shown = () => { const tree = draw(); return names.filter((name) => tabShows({ docs, row }, tree, key(name))).map((name) => name.replace(".md", "")).join(" "); };
  assert.deepEqual([at(6 * 164 - 4), button()], ["One Two Three Four Five Six", null]);
  assert.deepEqual([at(6 * 164 - 5), text(button())], ["Two Three Four Five Six", "+1"], "one that would be cut goes, and the button says how many did");
  assert.equal(at(2 * 164 + 100), "Five Six");
  for (const name of names) assert.ok(find(draw(), `tab-${key(name)}`) === null || find(draw(), `close-${key(name)}`), "a tab that shows has its ×");

  assert.equal(at(3 * 164 + 100), "Four Five Six");
  docs.show(key("Four.md"), cx); assert.equal(shown(), "Four Five Six", "going to a tab in the row moves none");
  docs.show(key("Two.md"), cx); assert.equal(shown(), "Two Three Four", "and one from the list comes in with the least move");
  docs.show(key("Five.md"), cx); assert.equal(shown(), "Three Four Five");
  docs.close(key("Six.md"), cx); docs.close(key("One.md"), cx); assert.equal(shown(), "Three Four Five");

  row.list.setOpen(true, cx);
  assert.deepEqual(listed(), ["Two.md"], "only what the row has no room for");
  row.list.choose({ action: (cx) => docs.show(key("Two.md"), cx) }, cx);
  assert.deepEqual([docs.active, row.list.open, shown()], [key("Two.md"), false, "Two Three Four"]);
});

test("with too many open docs a sideways swipe moves their row and opens none, and it rests on whole tabs", async () => {
  const files = Object.fromEntries(["a", "b", "c", "d", "e"].map((name) => [`${name}.md`, `# ${name}\n\nText.\n`])), names = Object.keys(files);
  const { docs, row, draw, cx } = await open(files, here), shown = () => { const tree = draw(); return names.filter((name) => tabShows({ docs, row }, tree, key(name))).map((name) => name[0]).join(""); };
  for (const name of names) docs.show(key(name), cx);
  docs.width = 1100; row.room = 2 * 164 + 100;
  const turn = (x, y = 0) => find(draw(), "tab-room").handlers.on_scroll_wheel({ delta: { x: 20 * x, y: 20 * y }, delta_lines: { x, y }, touch_phase: "moved", modifiers: {} }, cx);
  assert.equal(shown(), "de"); turn(3); assert.equal(shown(), "cd"); assert.equal(docs.active, key("e.md"), "the one being read can go out of view");
  assert.equal(style(find(draw(), "open-strip"), "left"), -2 * row.strip.pitch); turn(0, 3); assert.equal(shown(), "cd");
  docs.show(key("a.md"), cx); assert.equal(shown(), "ab");
});

test("the row of open docs never asks for more than its room, and the one being read is always in it", async () => {
  const files = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`${i}.md`, `# ${"Word ".repeat(1 + (i % 5) * 2)}${i}\n\nText.\n`])), names = Object.keys(files);
  const { docs, row, draw, cx } = await open(files, here);
  for (const name of names) docs.show(key(name), cx);
  for (const width of [420, 700, 1100]) for (const name of ["0.md", "4.md", "11.md"]) for (let room = 100; room <= 1500; room += 7) {
    docs.width = width; row.room = room; docs.show(key(name), cx);
    const tree = draw(), alone = names.filter((one) => find(tree, `tab-${key(one)}`)).length === 1, tabs = alone ? [name] : names.filter((one) => tabShows({ docs, row }, tree, key(one))), button = find(tree, "tab-list-button");
    const least = tabs.length * 164 - 4;
    assert.ok(alone ? find(tree, `tab-${key(name)}`) : tabShows({ docs, row }, tree, key(name)), `${name} at ${room}`);
    assert.ok(alone ? style(find(tree, `tab-${key(name)}`), "max_w") <= room : least + (button ? 34 : 0) <= room, `${tabs.length} tabs take ${least} of ${room}`);
    assert.ok(alone ? !button : button || tabs.length === names.length, `the rest are listed at ${room}`);
  }
});

test("a short title's tab has its × at its end, also while every tab has room", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# Day\n", "b.md": "# Week\n" }, here);
  Object.assign(docs, { width: 1400, height: 800 });
  for (const name of ["a.md", "b.md"]) { docs.show(key(name), cx); draw(); }
  const tabs = ["a.md", "b.md"].map((name) => find(draw(), `tab-${key(name)}`));
  assert.deepEqual(tabs.map((tab) => [style(tab, "min_w"), Boolean(style(tab, "justify_between"))]), [[160, true], [160, true]]);
});

test("every open doc's tab has one rule for its width, and the tools the same least room, whichever is read", async () => {
  const sections = "\n\n## B\n\nb\n\n## C\n\nc\n\n## D\n\nd\n", files = { "a.md": "# A\n\nText.\n", "b.md": `# B\n\nText.${sections}`, "asks.md": DOCS["asks.md"], "asks2.md": DOCS["asks.md"] };
  const { docs, row, draw, cx } = await open(files, here), names = Object.keys(files);
  for (const name of names) docs.show(key(name), cx);
  docs.width = 1100; row.room = 5000;
  const seen = names.map((name) => { docs.show(key(name), cx); const tree = draw(); return JSON.stringify([style(find(tree, "doc-tools"), "min_w"), names.map((one) => ["min_w", "max_w", "flex_none"].map((rule) => style(find(tree, `tab-${key(one)}`), rule) ?? null))]); });
  assert.deepEqual(new Set(seen).size, 1, seen.join("\n"));
  assert.ok(style(find(draw(), "doc-tools"), "min_w") > 200, "with room for Next");
  for (const name of names.slice(1)) docs.close(key(name), cx);
  docs.width = 1100; assert.equal(style(find(draw(), "doc-tools"), "min_w"), 0, "and one alone has none to keep still for");
});

test("a report's tab leaves out the word Report, unless another open doc then has the same name", async () => {
  const files = { "a.md": "# Report: nav\n\nText.\n", "b.md": "# Report: menus\n\nText.\n", "c.md": "# Menus\n\nText.\n", "d.md": "# menus\n\nText.\n" };
  const { docs, draw, cx } = await open(files, here), names = () => docs.tabbed().map((doc) => text(find(draw(), `tab-${doc.key}`)).trim());
  docs.show(key("a.md"), cx); docs.show(key("b.md"), cx); docs.show(key("c.md"), cx);
  assert.deepEqual(names(), ["nav", "menus", "Menus"]);
  docs.show(key("d.md"), cx);
  assert.deepEqual(names(), ["nav", "Report: menus", "Menus", "menus"]);
});

test("a narrow list says the day without the clock", async () => {
  const { docs, draw } = await open({ "old.md": "# Old\n\nText.\n" }, { ...here, exec: async () => ({ code: 0, stdout: `${NOW - 3 * 864e5} 10 ${PLANS}/old.md`, stderr: "" }) });
  docs.fold("day:Last 7 days");
  const date = (width) => { docs.width = width; return /(Sun|Mon|Tue|Wed|Thu|Fri|Sat)( \d+:\d\d[ap]m)?/.exec(text(draw()))?.[2] !== undefined; };
  assert.deepEqual([date(1400), date(455)], [true, false]);
});

test("a picture whose copy stopped with the page that began it is copied by the next page", async () => {
  const { once } = await loadMod("../shared/doc-images.js"), jobs = new Map();
  once(jobs, "a.png", () => new Promise(() => {})); // Its page closed.
  let did = 0, woke = null;
  const next = once(jobs, "a.png", async () => { did++; }, () => new Promise((resolve) => { woke = resolve; }));
  await settle(); assert.equal(did, 0, "it waits first");
  woke(); await next;
  assert.equal(did, 1);
  await once(jobs, "a.png", async () => { did++; }, () => new Promise(() => {}));
  assert.equal(did, 1, "and a finished one isn't done again");
});

const never = () => new Promise(() => {}); // No copy here is left behind by a page that closed.
test("what was read is still saved after a page closed in the middle of saving", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const { inTurn } = await loadMod("tc-docs/store.js"), save = inTurn(), did = [];
  save(() => new Promise(() => {})); // Its page closed.
  save(async () => { did.push("too soon"); }); await settle();
  assert.deepEqual(did, []);
  t.mock.timers.tick(3000);
  save(async () => { did.push("next"); }); await settle();
  assert.deepEqual(did, ["next"]);
});

test("a save that queued behind one a closed page left is made with no other save to come", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const { inTurn } = await loadMod("tc-docs/store.js"), save = inTurn(), did = [];
  save(() => new Promise(() => {})); // Its page closed.
  t.mock.timers.tick(100);
  save(async () => { did.push("older"); }); save(async () => { did.push("newest"); });
  save.next(); await settle();
  assert.deepEqual(did, [], "not while the first may still be writing");
  t.mock.timers.tick(3000);
  save.next(); await settle();
  assert.deepEqual(did, ["newest"], "each has everything so far, so only the last is made");
  t.mock.timers.tick(3000); save.next(); await settle();
  assert.deepEqual(did, ["newest"], "and only once");
});

test("a redrawn image gets a new copy while the old one stays for a page still drawing it", async (t) => {
  const dir = tempFolder("tc-docs-").replace(/\\/g, "/");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  await open(DOCS, { appHome: `${dir}/app` });
  const { copyImage } = await loadMod("tc-docs/store.js");
  const at = (copy) => `${dir}/app/${copy.path}`;

  await assert.rejects(copyImage("shot.png", `${dir}/doc.md`, never));
  writeFileSync(`${dir}/shot.png`, "one");
  const [a, b] = await Promise.all([copyImage("shot.png", `${dir}/doc.md`, never), copyImage("./shot.png", `${dir}/doc.md`, never)]);
  assert.equal(a.path, b.path);

  writeFileSync(`${dir}/shot.png`, "two");
  const redrawn = await copyImage("shot.png", `${dir}/doc.md`, never);
  assert.notEqual(redrawn.path, a.path);
  assert.ok(existsSync(at(a)) && existsSync(at(redrawn)));
});

test("an image on another computer isn't fetched by opening a doc", async () => {
  await open();
  const { copyImage } = await loadMod("tc-docs/store.js");
  for (const src of ["//host/share/x.png", "\\\\host\\share\\x.png", "https://host/x.png"]) assert.equal(await copyImage(src, `${PLANS}/a.md`, never), null, src);
});

test("an image that wasn't there yet is looked for again on the next load, and when its doc is shown", async () => {
  const { docs, cx } = await open({ "a.md": "# A\n\n![shot](shot.png)\n" }, here);
  const doc = docs.doc(key("a.md")), id = `${doc.key}|shot.png`;
  docs.images.set(id, { hash: doc.hash });
  await docs.load(cx);
  assert.equal(docs.images.get(id).hash, null);

  docs.images.set(id, { hash: doc.hash, path: "docs-images/old.png" });
  docs.show(doc.key, cx);
  assert.deepEqual(docs.images.get(id), { hash: null, path: "docs-images/old.png" });
});

test("a doc closed in another space stays in the page that shows it, and a page opened later still draws", async () => {
  const { docs: a, cx } = await open(DOCS, here);
  const { docs: b } = await page();
  for (const name of ["asks.md", "report.md"]) { a.show(key(name), cx); b.show(key(name), cx); }
  a.close(key("report.md"), cx);
  b.close(key("asks.md"), cx);
  assert.deepEqual([b.active, b.open], [key("report.md"), [key("report.md")]]);

  localStorage.setItem("open", "[]");
  localStorage.setItem("active", key("report.md"));
  const { docs, draw } = await page();
  assert.equal(docs.active, null);
  draw();
});

test("another doc opened over an enlarged image shows that doc, and close on the list opens nothing", async () => {
  const { docs, cx } = await open(DOCS, here);
  docs.show(key("asks.md"), cx);
  docs.openImage({ path: "docs-images/a.png" });
  docs.show(key("report.md"), cx);
  assert.equal(docs.zoomed, null);

  docs.show(null, cx);
  docs.runCommand("close", cx);
  assert.equal(docs.active, null);
});

test("a click on a layer over the page goes no further", async () => {
  const { docs, draw, cx } = await open(DOCS, here);
  docs.show(key("asks.md"), cx);
  docs.width = 600;
  let stopped = 0;
  const event = { ...cx, stop_propagation() { stopped++; } };
  docs.contents = true;
  click(find(draw(), "contents-back"), event);
  docs.openImage({ path: "docs-images/a.png", size: { width: 10, height: 10 } }); docs.height = 500;
  const press = { click_count: 1, local_position: { x: 5, y: 5 } };
  find(draw(), "zoomed").handlers.on_mouse_down(press, event);
  find(draw(), "zoomed").handlers.on_mouse_up(press, event);

  assert.deepEqual([docs.contents, docs.zoomed, stopped], [false, null, 3]);
});

test("Back and Forward go through the docs and the list you had open, like a browser", async () => {
  const { docs, draw, cx } = await open(DOCS, here);
  const asks = key("asks.md"), report = key("report.md"), press = (id) => click(find(draw(), id), cx);
  docs.show(asks, cx); docs.show(report, cx);
  press("back"); assert.equal(docs.active, asks);
  press("back"); assert.equal(docs.active, null);
  press("back"); assert.equal(docs.active, null, "nothing before the first page");
  press("forward"); press("forward"); assert.equal(docs.active, report);
  assert.equal(find(draw(), "forward"), null, "there only with something ahead");

  press("back"); docs.show(null, cx);
  assert.equal(find(draw(), "forward"), null, "going somewhere new drops what was ahead");
  press("back"); assert.equal(docs.active, asks);
});

test("Back opens a doc closed by mistake, passes over one that's gone, and closes an image first", async () => {
  const files = { ...DOCS }, { docs, cx } = await open(files, here);
  const asks = key("asks.md"), report = key("report.md");
  docs.show(report, cx); docs.show(asks, cx);
  docs.close(asks, cx);
  assert.equal(docs.active, report);
  docs.runCommand("back", cx);
  assert.deepEqual([docs.active, docs.open.includes(asks)], [asks, true]);

  docs.openImage({ path: "docs-images/a.png" });
  docs.runCommand("back", cx);
  assert.deepEqual([docs.active, docs.zoomed], [asks, null]);

  docs.past = [null, report]; docs.docs = docs.docs.filter((doc) => doc.key !== report);
  docs.runCommand("back", cx);
  assert.equal(docs.active, null);
});

test("closing the only open doc keeps the Back button that opens it again", async () => {
  const { docs, draw, cx } = await open(DOCS, here);
  docs.show(key("asks.md"), cx); docs.close(key("asks.md"), cx);
  assert.equal(docs.active, null);
  click(find(draw(), "back"), cx);
  assert.equal(docs.active, key("asks.md"));
});

test("a doc deleted while it was open counts as the list it left on screen", async () => {
  const files = { "a.md": "# A\n", "b.md": "# B\n", "c.md": "# C\n" }, { docs, cx } = await open(files, here);
  const gone = () => { docs.docs = docs.docs.filter((doc) => doc.key !== key("b.md")); };
  docs.show(key("a.md"), cx); docs.show(null, cx); docs.show(key("b.md"), cx); gone();
  docs.go("back", cx);
  assert.equal(docs.active, key("a.md"), "one press is enough");

  const again = await open(files, here), page = again.docs;
  page.show(key("a.md"), cx); page.show(key("b.md"), cx);
  page.docs = page.docs.filter((doc) => doc.key !== key("b.md"));
  page.show(key("c.md"), cx); page.go("back", cx);
  assert.equal(page.active, null, "back to the list it was picked from");
});

test("the list puts what needs you first, then what's worth reading, then the rest by day", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# A\n\nVerdict: needs you: one.\n", "b.md": "# B\n\nVerdict: needs you: two.\n", "c.md": "# C\n", "d.md": "# D\n", "e.md": "# E\n" }, here);
  const day = 86400000, noon = new Date().setHours(0, 0, 1), ago = { "a.md": 0, "b.md": 3, "c.md": 0, "d.md": 1, "e.md": 400 };
  for (const doc of docs.docs) doc.at = noon - ago[doc.path.split("/").at(-1)] * day; askedThen(docs);
  for (const name of ["d.md", "e.md"]) host.state.shared["tc.docs"].seen[key(name)] = docs.doc(key(name)).hash;
  host.state.shared["tc.docs"].since = noon - 2 * day;
  const all = text(find(draw(), "docs-list")), at = (word) => { assert.ok(all.includes(word), `${word} is missing in ${all}`); return all.indexOf(word); };
  const order = ["One.", "Still waiting", "Two.", "Worth reading", "Everything else", "Yesterday", "Older"].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

// A list with one ask, two unread docs and one of today's that is read.
async function standing() {
  const page = await open({ "ask.md": "# Ask\n\nVerdict: needs you: pick.\n", "b.md": "# B\n", "c.md": "# C\n", "d.md": "# D\n" }, here), noon = new Date().setHours(12, 0, 0, 0);
  for (const doc of page.docs.docs) doc.at = noon;
  host.state.shared["tc.docs"].since = noon - 1;
  host.state.shared["tc.docs"].seen[key("d.md")] = page.docs.doc(key("d.md")).hash;
  return page;
}
const unreadHeading = (tree) => text(find(tree, "docs-list")).match(/Worth reading ?(\d*)/)[1];

test("the bar under the search box shows what needs you and what's unread, not the rest, and takes no click", async () => {
  const { draw } = await standing(), t = theme(), tree = draw(), bar = find(tree, "day"), parts = ["needs", "unread"].map((is) => find(bar, `day-${is}`));
  assert.deepEqual(parts.map((part) => [part.tip, style(kids(part)[0], "bg")]), [[undefined, t.needs], [undefined, t.unread]]);
  const [needs, unread] = parts.map((part) => ({ from: style(part, "left"), to: style(part, "left") + style(part, "w"), wide: style(part, "w") }));
  assert.ok(needs.wide >= 6 && unread.wide > needs.wide, "each as long as its share");
  assert.deepEqual([needs.from, unread.from - needs.to, Math.round(unread.to)], [0, 2, 210], "and together as wide as the search box");
  assert.ok(parts.every((part) => !part.handlers?.on_click));
  assert.match(text(bar), /^2 ?unread$/, "the title already says how many need you");
  assert.equal(unreadHeading(tree), "2");
});

test("without room for the bar, or with one kind of doc only, it's gone and the heading has the count", async () => {
  const { docs, draw, cx } = await standing(), gone = (why) => { const tree = draw(); assert.equal(find(tree, "day"), null, why); return tree; };
  docs.width = 420; assert.equal(unreadHeading(gone("narrow")), "2"); docs.width = 1400;
  docs.height = 300; assert.equal(unreadHeading(gone("short")), "2"); docs.height = 0;
  docs.query = "pick"; gone("searching"); docs.query = "";
  assert.ok(find(draw(), "day"));
  hurry(cx); host.state.shared["tc.docs"].seen[key("d.md")] = null;
  host.state.shared["tc.docs"].done[key("ask.md")] = docs.doc(key("ask.md")).verdict.text;
  host.state.shared["tc.docs"].seen[key("ask.md")] = null; over(draw);
  assert.equal(unreadHeading(gone("all unread")), "4");
});

test("a first read of the docs that Herdr dropped is asked for again, by a page and by the sidebar's row", async () => {
  for (const part of [null, "row"]) {
    let asked = 0;
    const list = async () => ({ code: 0, stdout: "", stderr: "" });
    host.reset({ appHome: tempFolder("docs-test-"), window: { platform: "macos", visible: true }, props: part && { part }, exec: () => (asked++ ? list() : new Promise(() => {})), readTextFile: async () => null });
    const { default: Docs } = await loadMod("tc-docs/main.js"), docs = new Docs(), cx = context();
    docs.init(null, cx); docs.docs = null; // As in a window just opened, where no copy has read them yet.
    await settle();
    const passes = async () => { for (const tick of cx.ticks) tick(cx); await settle(); };
    await passes();
    assert.equal(docs.docs, null, "one that's only slow is waited for");

    docs.askedAt -= 60_000; await passes();
    assert.deepEqual(docs.docs, []);
  }
});

test("a dropped read of what was read before holds up no later one", async () => {
  let asked = 0;
  await open(DOCS, { readTextFile: async (path) => (path.endsWith("docs-read.json") ? (asked++ ? null : new Promise(() => {})) : DOCS[path.slice(PLANS.length + 1)] ?? null) });
  const { loadDocs } = await loadMod("tc-docs/store.js");
  asked = 0; loadDocs();
  assert.equal((await loadDocs()).length, 2);
});

test("a failed reload takes the bar away, since the docs it counts are old", async () => {
  const { docs, draw, cx } = await standing();
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "no disk" });
  await docs.load(cx);
  const tree = draw();
  assert.match(text(tree), /Couldn't read your docs/);
  assert.equal(find(tree, "day"), null); assert.equal(unreadHeading(tree), "2");
});

test("Still waiting says how many it holds, as every section that folds does", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# A\n\nVerdict: needs you: one.\n", "b.md": "# B\n\nVerdict: needs you: two.\n" }, here), count = () => text(find(draw(), "docs-list")).match(/Still waiting ?(\d*)/)[1];
  docs.docs[0].at = docs.docs[1].at = Date.now() - 5 * 86400000; askedThen(docs);
  assert.equal(count(), "2");
  const heading = () => find(draw(), "more-waiting"), dots = () => findAll(heading(), (n) => style(n, "bg") === theme().needs).length, press = () => click(heading(), cx);
  assert.equal(dots(), 0, "each row has its own");
  press(); assert.equal(dots(), 1, "folded, the page still has red on it"); press();
  docs.docs[0].at = Date.now(); askedThen(docs);
  assert.equal(count(), "1", "beside a newer ask, which has a card");
});

test("under Yesterday a row says only the time, and elsewhere the day too", async () => {
  const { docs, draw } = await open({ "a/one.md": "# One\n", "a/two.md": "# Two\n", "b.md": "# Bee\n", "c.md": "# Sea\n" }, { ...here, shared: readAll }), today = new Date().setHours(0, 0, 0, 0), day = 86400000;
  for (const doc of docs.docs) doc.at = today - (doc.key === key("c.md") ? 3 * day : 12 * 3600000);
  const words = () => text(find(draw(), "docs-list")), all = words();
  assert.equal(all.split("Yesterday").length - 1, 1, all);
  docs.runCommand("unfold=day:Last 7 days");
  assert.match(words(), /(Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d+:00[ap]m/);
});

test("an older doc in a folder under Yesterday keeps its own date", async () => {
  const { docs, draw, cx } = await open({ "a/one.md": "# One\n", "a/two.md": "# Two\n" }, { ...here, shared: readAll }), midnight = new Date().setHours(0, 0, 0, 0);
  for (const doc of docs.docs) doc.at = midnight - (doc.key === key("a/one.md") ? 0.5 : 20.5) * 86400000;
  click(find(draw(), `folder-${PLANS}/a`), cx);

  const date = (name) => text(find(draw(), `doc-${key(name)}`));
  assert.match(date("a/one.md"), /1[123]:00[ap]m/);
  assert.match(date("a/two.md"), /[A-Z][a-z]{2} \d/);
  assert.doesNotMatch(date("a/two.md"), /\d:00[ap]m/, "a time alone would read as yesterday's");
});

test("a row says what the doc says under its title, and nothing when that's nothing for you", async () => {
  const { docs, draw } = await open({ "a.md": "# A\n\nVerdict: nothing for you; the cuts are in.\n", "b.md": "# B\n\nVerdict: nothing for you\n" }, here), row = (name) => find(draw(), `doc-${key(name)}`);
  assert.ok(text(row("a.md")).endsWith("The cuts are in."), text(row("a.md")));
  assert.equal(find(draw(), `says-${key("b.md")}`), null);
  assert.ok(!says(draw(), "Nothing for you"));
  docs.height = 300;
  assert.ok(!text(row("a.md")).includes("The cuts"), "a short pane keeps one line a doc");
});

test("a row says its session once and keeps to one line, and words that don't fit are on its card", async () => {
  const long = "the cuts are in and ".repeat(20).trim(), name = key("doc-writing/a.md"), { docs, draw, cx } = await open({ "doc-writing/a.md": `# Cuts\n\nVerdict: keep them, ${long}.\n` }, { ...here, shared: readAll });
  assert.equal(text(find(draw(), `doc-${name}`)).match(/doc.writing/gi).length, 1);
  assert.equal(findAll(find(draw(), `doc-${name}`), (n) => style(n, "line_height") === "20px").length, 1);
  assert.equal(find(draw(), `says-${name}`).tip, undefined, "a tooltip would open over the card");
  assert.match(text(restOn(docs.cards, `doc-${name}`, draw, cx)), /1 min read.*in and the cuts/);
});

test("a narrow pane gives a title two lines, what kind it is and whose a line, and its words the next", async () => {
  const { docs, draw } = await open({ "bar/plan.md": `# ${"Picking up after a reset ".repeat(3).trim()}\n\nVerdict: good, ${"the cuts are in and ".repeat(6)}the end.\n` }, here), row = () => find(draw(), `doc-${key("bar/plan.md")}`);
  assert.match(text(row()), /reset ?Plan.*The cuts.*bar$/, "wide: at the end of its words' line");
  docs.width = 420;
  assert.match(text(row()), /reset.*reset.*PlanbarThe cuts/);
  assert.equal(findAll(row(), (n) => style(n, "text_size") === 16).length, 2);
});

test("what a doc asks or says takes two lines on a row, and resting on it has the rest", async () => {
  const long = `${"pick one of the two menus and say why ".repeat(6).trim()}.`, { docs, draw, cx } = await open({ "ask.md": `# Ask\n\nVerdict: needs you: ${long}\n`, "says.md": `# Says\n\nVerdict: ${long}\n` }, { ...here, shared: { "tc.docs": { since: 0, seen: {}, done: {} } } });
  for (const doc of docs.docs) doc.at = Date.now() - 5 * 86400000; askedThen(docs);
  assert.match(find(draw(), `says-${key("ask.md")}`).tip, /^Pick one .* say why\.$/);
  assert.match(text(restOn(docs.cards, `doc-${key("says.md")}`, draw, cx)), /say why\.Updated [A-Z][a-z]+day, [A-Z][a-z]+ \d+(, \d+)? at \d+:\d\d[ap]m$/);
});

// A task with three finished docs, one of each kind but the plan, which is two.
const KINDS_OF = { "nav/plan.md": "# Menus\n\nVerdict: good, nothing for you: it's live.\n\n**TL;DR**\n\n- **One** menu, not two.\n- It opens on hover.\n- It closes on Esc.\n- It has icons.\n", "nav/report-nav.md": "# Report: nav\n\nThe menu is live.\n", "stars/stars.md": "# What the stars say\n\nVerdict: good.\n\nMostly type.\n" };

test("a jump to a group of the list, open or shut, goes there in one step, and one in a doc still slides", async () => {
  const { docs, draw, cx } = await open(KINDS_OF, { ...here, shared: readAll }); docs.runCommand("view=kind", cx); draw();
  const asked = []; docs.glide.to = async (_scroll, _place, _cx, how) => { asked.push(Boolean(how?.atOnce)); };
  const go = async (key) => { docs.runCommand(`go=${key}`, cx); await settle(); }, group = docs.sections.find((key) => key.startsWith("kind:"));
  await go(group); docs.fold(group); draw(); assert.equal(docs.isOpen(group), false);
  await go(group); assert.deepEqual([asked, docs.isOpen(group)], [[true, true], true]);
  docs.show(docs.docs[0].key, cx); draw(); docs.jump(docs.doc(), 0, cx); await settle();
  assert.equal(asked.at(-1), false);
});

test("the last part switches between days and kinds, and keeps the pick", async () => {
  const { docs, draw, cx } = await open(KINDS_OF, { ...here, shared: readAll }), list = (tree) => text(find(tree, "docs-list"));
  assert.match(list(draw()), /All docsBy dayBy kindToday3/, "with nothing above it, it's all of them");
  click(find(draw(), "view-kind"), cx);
  const kinds = list(draw());
  assert.match(kinds, /All docs3By dayBy kindResearch1Plans1Reports1Research1What the stars say.*Plans1Menus.*Reports1nav/s);
  assert.ok(!kinds.includes("Report: nav"), "the heading said it");
  assert.match(list((await page()).draw()), /By kindResearch1/, "a new page opens on it");
  docs.runCommand("view=day", cx);
  assert.match(list(draw()), /Today/);
});

test("both views show recent docs and fold older ones with their count, until they're opened", async () => {
  const files = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`t${i}/plan.md`, `# Task ${i}\n\nText.\n`])), { docs, draw, cx } = await open({ ...files, "t5/more.md": "# More\n\nText.\n" }, { ...here, shared: readAll }), rows = () => findAll(draw(), (n) => /^(doc-~|folder-)(?!.*-(card|lit|lift|folded|fold)$)(?!.*-card)/.test(n.elementId ?? "")).length;
  const noon = new Date().setHours(12, 0, 0, 0), days = [0, 1, 4, 100, 100, 100, 100];
  docs.docs.forEach((doc, i) => { doc.at = noon - days[i] * 86400000; });
  assert.equal(rows(), 2);
  assert.deepEqual(["Last 7 days", "Older"].map((name) => text(find(draw(), `more-day:${name}`))), ["Last 7 days1", "Older4"], "docs, as the headings count them, though two are one task");
  click(find(draw(), "more-day:Older"), cx);
  assert.equal(rows(), 5);

  docs.runCommand("view=kind", cx);
  assert.equal(rows(), 2); assert.equal(text(find(draw(), "more-older:plan")), "Older5");
  click(find(draw(), "more-older:plan"), cx);
  assert.equal(rows(), 7); assert.deepEqual(JSON.parse(localStorage.getItem("unfolded")), ["day:Older", "older:plan"], "for the next page too");
  assert.match(text(find(draw(), "docs-list")), /Older5Last 7 days.*Older/s);
});

test("a doc that needs you or is unread leads the page however old it is, and never hides in a fold", async () => {
  const { docs, draw } = await open({ "a/plan.md": "# A\n\nVerdict: needs you: pick.\n", "b/plan.md": "# B\n\nText.\n", "c/plan.md": "# C\n\nVerdict: good.\n", "d/plan.md": "# D\n\nVerdict: good.\n" }, { ...here, shared: { "tc.docs": { since: 0, seen: {}, done: {} } } });
  docs.docs.forEach((doc, i) => { doc.at = Date.now() - (i === 3 ? 0 : 200) * 86400000; }); askedThen(docs);
  const list = text(find(draw(), "docs-list"));
  assert.match(list, /Still waiting.*Worth reading.*Everything else2.*Older1$/s);
  assert.ok(find(draw(), `doc-${key("a/plan.md")}`) && find(draw(), `doc-${key("b/plan.md")}`));
});

test("a row's chip says its doc's kind, dimmer on one that's read", async () => {
  const { docs, draw } = await open({ "nav/plan.md": "# Menus\n\nText.\n", "bar/plan.md": "# Bars\n\nVerdict: good.\n" }, here), t = theme(), chip = (name) => findAll(find(draw(), `doc-${key(name)}`), (n) => text(n) === "Plan" && style(n, "bg"))[0];
  assert.equal(style(chip("nav/plan.md"), "bg"), `${t.ansi6}24`);
  assert.equal(style(chip("bar/plan.md"), "bg"), `${t.ansi6}14`);
  docs.width = 420;
  assert.ok(chip("nav/plan.md"));
});

test("every row says one line under its title, and one that waits on you says what it asks", async () => {
  const body = "# Menus\n\nVerdict: keep the old menu.\n\n**TL;DR**\n\n- Ten menus were tried.\n- Two were close.\n", files = { "nav/plan.md": body, "bar/ask.md": body.replace("keep the old menu", "needs you: pick a menu") }, { docs, draw, cx } = await open(files, here), row = (name) => text(find(draw(), `doc-${key(name)}`));
  for (const doc of docs.docs) doc.at = Date.now();
  assert.match(row("nav/plan.md"), /^MenusPlan\d+:\d\d[ap]mKeep the old menu\.nav$/, "its card says how long it is");
  assert.match(row("bar/ask.md"), /^Pick a menu\.Menus1 min read, [^ ]+mMark as doneOpen$/, "and a card that before its title");
  docs.docs.forEach((doc) => { doc.at = new Date(new Date().setDate(new Date().getDate() - 1)).setHours(12, 0); }); askedThen(docs);
  assert.match(row("bar/ask.md"), /1 min read, yesterday 12:00pm/, "small in the middle of a line");
});

const CLAUDE = { key: "claude", name: "Claude Code", icon: "icons/claude.svg", tint: false, agent: true }, OPEN = { key: "opencode", name: "OpenCode", icon: "icons/opencode.svg", tint: true, agent: true };
const app = (tree, id) => find(tree, `app-${id}`)?.tip ?? null;

test("a session's name has its harness's icon on a row and the doc's header, and keeps it once the session closes", async () => {
  const files = { "nav/plan.md": "# Menus\n\nText.\n", "bar/ask.md": "# Bars\n\nText.\n", "solo/plan.md": "# Solo\n\nText.\n" };
  const { docs, draw, cx } = await open(files, { ...here, terminals: [session("t1", "nav", { program: CLAUDE }), session("t2", "bar", { program: OPEN })] });
  for (const doc of docs.docs) doc.at = Date.now();
  const shown = (tree) => ["nav/plan.md", "bar/ask.md", "solo/plan.md"].map((name) => app(tree, key(name)));
  assert.deepEqual(shown(draw()), ["Claude Code", "OpenCode", null], "none for a doc nobody can say it of");
  const from = () => find(draw(), `from-${key("nav/plan.md")}`);
  from().handlers.on_click({}, cx);
  assert.deepEqual(host.ran.at(-1), ["terminal.peek", { terminal: "t1" }], "a running one is a way to it");
  host.state.terminals = [];
  assert.deepEqual(shown(draw()), ["Claude Code, closed", "OpenCode, closed", null]);
  assert.equal(from().handlers.on_click, undefined);
  const again = await page();
  assert.deepEqual(shown(again.draw()), ["Claude Code, closed", "OpenCode, closed", null], "and after a reload");
  docs.show(key("nav/plan.md"), cx);
  assert.equal(app(draw(), "header"), "Claude Code, closed");
});

test("a title the row cuts is whole on its card, however much sits beside it", async () => {
  const { wide } = await loadMod("../shared/lines.js"), { textPx } = await loadMod("../shared/lines.js");
  const { docs, draw, cx } = await open({ "nav/plan.md": "# Menus\n\nText.\n" }, here), id = `doc-${key("nav/plan.md")}`, doc = docs.docs[0], from = new Date(); from.setDate(from.getDate() - 1); from.setHours(22, 40, 0, 0); doc.at = +from;
  find(draw(), `row-${id}`).handlers.on_hover(true, cx);
  const card = () => text(restOn(docs.cards, id, draw, cx)), room = docs.across().column - 14 - textPx("Yesterday 10:40pm", 13) - 10 - textPx("Plan", 12) - 14;
  doc.title = "M"; while (wide(`${doc.title}m`, 16) <= room) doc.title += "m";
  assert.ok(!card().startsWith("Mm"), "one that fits isn't said twice");
  doc.title += "m"; assert.ok(card().startsWith(doc.title));
});

test("only the row last pointed at has a filled card, which has the next three points of its doc", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW }); // Saved just now, however long the tests before it took.
  const { docs, draw, cx } = await open(KINDS_OF, { ...here, shared: readAll }), folder = `folder-${PLANS}/nav`, card = () => text(find(draw(), `${folder}-inside`));
  assert.equal(card(), "");
  restOn(docs.cards, folder, draw, cx);
  assert.match(card(), /^Plan1 min readIt's live\.It opens on hover\.It closes on Esc\.It has icons\.Updated today at \d+:\d\d[ap]m$/, "where it stands, then the points past the one the row says");
  find(draw(), `row-${folder}`).handlers.on_hover(false, cx);
  assert.notEqual(card(), "", "the pointer may be on the card by now");
  for (const doc of docs.docs) if (doc.title === "Menus") doc.title = "Menus and more menus ".repeat(8).trim();
  assert.match(card(), /^Menus and .*menusPlan/, "a title the row cuts is whole on the card");
});

test("a row's card has a very long verdict whole, and says it once", async () => {
  const long = `${"keep them all ".repeat(20).trim()} the end.`, points = "\n\n**TL;DR**\n\n- One menu, not two.\n- It closes on Esc.\n";
  const { docs, draw, cx } = await open({ "long.md": `# Long\n\nVerdict: ${long}\n`, "both.md": `# Both\n\nVerdict: ${long}${points}`, "short.md": `# Short\n\nVerdict: keep the old menu.${points}` }, { ...here, shared: readAll });
  const card = (name) => text(restOn(docs.cards, `doc-${key(name)}`, draw, cx));
  assert.match(card("long.md"), /the end\.[A-Z]/); assert.match(card("both.md"), /the end\.One menu.*Esc\.[A-Z]/);
  assert.doesNotMatch(card("short.md"), /old menu/, "its row has it all");
  docs.show(key("short.md"), cx); docs.show(null, cx);
  assert.equal(text(find(draw(), `doc-${key("short.md")}-inside`)), "", "back from a doc, no row is pointed at");
});

test("whatever a row's line leaves out is on its card: the opening, where the doc stands, and words cut for room", async () => {
  const fits = "word ".repeat(17).trim(), files = {
    "kept.md": "# Kept\n\nVerdict: keep the old menu.\n\nTen menus were tried over a week.\n", "live.md": "# Live\n\nVerdict: good, all live but the Mac build.\n\nIt opens on hover.\n",
    "asked.md": "# Asked\n\nVerdict: needs you: pick a menu.\n\nThere are two.\n", "nav/plan.md": `# Nav plan\n\n${fits}.\n`, "nav/old.md": "# Nav old\n\nText.\n" };
  const { docs, draw, cx } = await open(files, { ...here, shared: { "tc.docs": { ...readAll["tc.docs"], done: {} } } });
  const card = (id) => text(restOn(docs.cards, id, draw, cx)), of = (name) => card(`doc-${key(name)}`);
  assert.match(of("kept.md"), /Ten menus were tried/); assert.doesNotMatch(of("kept.md"), /old menu/, "its row has that");
  assert.match(of("live.md"), /All live but the Mac build/); assert.doesNotMatch(of("live.md"), /opens on hover/);
  hurry(cx); markDone(draw, key("asked.md"), cx); over(draw); find(draw(), "docs-list").handlers.on_mouse_move({}, cx); // Cards wait for that after a fold.
  assert.doesNotMatch(of("asked.md"), /pick a menu/i, "an ask that's done is over"); assert.match(of("asked.md"), /There are two/);
  const { wide } = await loadMod("../shared/lines.js"), line = docs.across.bind(docs);
  click(find(draw(), `folder-${PLANS}/nav`), cx);
  docs.across = (...args) => ({ ...line(...args), column: wide(`${fits}.`, 14) + 10 });
  assert.match(of("nav/plan.md"), /word word/, "a row inside a folder has less room");
  docs.across = line; docs.height = 300;
  assert.match(of("kept.md"), /old menu/i, "a short pane's rows have no line");
});

test("a row that opens in place under the pointer leaves the next card to wait again", async () => {
  const { docs, draw, cx } = await open(KINDS_OF, { ...here, shared: readAll }), folder = `folder-${PLANS}/nav`, waits = [], timed = { ...cx, timer: { ...cx.timer, after: (_ms, fn) => waits.push(fn) } };
  find(draw(), `row-${folder}`).handlers.on_hover(true, timed); click(find(draw(), folder), cx);
  waits.forEach((fn) => fn(cx));
  assert.deepEqual([docs.cards.on, docs.cards.warm], [null, false]);
});

test("resting on a time says it in full, and how long ago is right as the pointer comes", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { docs, draw, cx } = await open({ "a.md": "# A\n\nText.\n" }, here); let drawn = 0;
  docs.show(key("a.md"), cx); docs.doc().at = Date.now();
  assert.match(find(draw(), "updated").tip, /day, .* at .*, just now$/);
  t.mock.timers.tick(5 * 60000);
  find(draw(), "updated").handlers.on_hover(true, { ...cx, notify: () => { drawn++; } });
  assert.equal(drawn, 1); assert.match(find(draw(), "updated").tip, /, 5 minutes ago$/);
});

test("each doc that needs you is its own card with one button, in a soft red with a fine edge", async () => {
  const t = theme(), asks = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`q${i}.md`, i ? `# Q${i}\n\nVerdict: needs you: look at ${i}.\n` : "# Q0\n\nVerdict: needs you: pick one.\n\n## Questions\n\n**1. Which one?**\n\n- **a.** This (recommended)\n- **b.** That\n"]));
  for (const n of [1, 3, 5]) {
    const { docs, draw, cx } = await open(asks(n), here), button = (i) => find(draw(), `act-${key(`q${i}.md`)}`);
    for (const doc of docs.docs) doc.at = Date.now();
    for (let i = 0; i < n; i++) {
      const card = find(draw(), `doc-${key(`q${i}.md`)}`);
      assert.equal(style(card, "border_color"), (await loadMod("../shared/wash.js")).mix(t.background, t.needs, 0.27));
      const { angle, stops: [near, far] } = findAll(card, (node) => node.kind === "paint_path")[0].arg, share = (stop) => parseInt(stop.color.slice(t.needs.length), 16) / 255;
      assert.ok(angle === 180 && [near, far].every((stop) => stop.color.startsWith(t.needs)) && share(near) > share(far) && share(far) > 0, "lighter toward the bottom, and never gone");
      assert.deepEqual(findAll(card, (node) => [near.color, far.color].includes(style(node, "bg"))).map((node) => style(node, "bg")), [near.color, far.color], "its round ends carry the gradient on");
      assert.notEqual(style(find(card, `card-${key(`q${i}.md`)}-lit`), "bg"), style(card, "bg"), "it changes under the pointer");
      assert.match(text(card), new RegExp(`^${i ? `Look at ${i}` : "Pick one"}.*Q${i}`), "what it asks, then the doc's title");
      assert.deepEqual([text(button(i)).trim(), style(button(i), "bg")], [i ? "Open" : "Answer", t.solid], `${n} docs, ${i}`);
    }
    let stopped = 0;
    click(button(0), { ...cx, stop_propagation() { stopped++; } });
    assert.deepEqual([docs.active, stopped], [key("q0.md"), 1]);
    docs.show(null, cx); click(find(draw(), `doc-${key("q0.md")}`), cx);
    assert.equal(docs.active, key("q0.md"), "the card itself opens it too");
  }
});

test("a card that needs you gives a long ask two lines, and has one button as wide as any other, whatever its step says", async () => {
  const ask = `Pick one of the two menus. ${"Then say why it wins over the other one. ".repeat(6).trim()}`, step = "# A\n\nVerdict: needs you: start it.\n\nPaste this into the `nav` session:\n\n```text\nRead the whole plan and then run the check again.\n```\n";
  const { docs, draw } = await open({ "a.md": `# A\n\nVerdict: needs you: ${ask}\n`, "b.md": step }, { ...here, terminals: [NAV_SESSION] }), card = (name) => find(draw(), `doc-${key(name)}`), beside = (name) => card(name)[RAW].children.some((part) => find({ children: [part] }, `done-${key(name)}`) && !find({ children: [part] }, `title-${key(name)}`));
  for (const doc of docs.docs) doc.at = Date.now();
  const lines = () => findAll(card("a.md"), (n) => style(n, "line_height") === "22px");
  for (const width of [1200, 700, 420]) {
    docs.width = width;
    assert.equal(lines().length, 2, `${width} wide`);
    const tip = find(draw(), `doc-${key("a.md")}`).tip;
    assert.ok(tip.startsWith("Pick one of the two menus. Then say why") && tip.length <= 301, "more of it is on hover, and that ends too");
  }
  assert.ok(find(draw(), `act-${key("b.md")}`), "it has a next step");
  docs.width = 1200; assert.deepEqual(["a.md", "b.md"].map(beside), [true, true]);
  docs.width = 420; assert.deepEqual(["a.md", "b.md"].map(beside), [false, false]);
  const button = (name) => find(draw(), `act-${key(name)}`);
  assert.deepEqual([text(button("a.md")), text(button("b.md")), style(button("a.md"), "w") === style(button("b.md"), "w")], ["Open", "Go to session", true]);
  assert.match(text(card("b.md")), /Types “Read the whole plan and then run the check again\.” in nav, unsent/, "what it types is beside it");
});

test("a slow first read of the docs shows the list's shape, and a later one keeps what's there", async () => {
  const { docs, draw } = await open({ "a.md": "# A\n\nVerdict: good.\n" }, here), shape = () => Boolean(find(draw(), "docs-loading")), read = docs.docs;
  docs.docs = null; docs.slow = false; assert.equal(shape(), false, "nothing flashes by on a quick one");
  docs.slow = true; assert.equal(shape(), true);
  docs.error = "No such folder"; assert.equal(shape(), false, "it says what went wrong instead");
  docs.error = null; docs.docs = read; assert.equal(shape(), false);
});

test("past four cards the rest wait behind a button, and opened they stay so when you come back", async () => {
  const { docs, draw, cx } = await open(Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`q${i}.md`, `# Q${i}\n\nVerdict: needs you: look at ${i}.\n`])), here), cards = () => findAll(draw(), (n) => /^card-.*-lift$/.test(n.elementId ?? "")).length, more = () => find(draw(), "needs-more");
  const at = Date.now(); for (const doc of docs.docs) doc.at = at; // One time for all, or a clock tick here reorders them.
  assert.deepEqual([cards(), text(more())], [4, "Show 36 more"]);
  click(more(), cx);
  assert.deepEqual([cards(), text(more())], [40, "Show fewer"]);
  docs.show(key("q3.md"), cx); draw(); docs.show(null, cx);
  assert.equal(cards(), 40);
  click(more(), cx);
  assert.equal(cards(), 4, "at once, not folding away one by one as if they were done");

  for (const doc of docs.docs.slice(5)) doc.verdict = null;
  assert.deepEqual([cards(), more()], [5, null], "it never hides just one");
});

test("every section folds under its heading, and a new page keeps it folded", async () => {
  const { docs, draw, cx } = await open(DOCS, here), shown = (tree) => Boolean(find(tree, "reading-folded"));
  assert.ok(shown(draw()));
  click(find(draw(), "more-reading"), cx);
  assert.ok(!docs.isOpen("reading") && !shown((await page()).draw()));
  assert.equal(unreadHeading((await page()).draw()), "1", "folded, it still says how many");
  docs.runCommand("unfold=reading", cx);
  assert.ok(shown(draw()));
});

test("a long section shows its newest rows and folds the rest, in both views", async () => {
  const files = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`t${i}/plan.md`, `# Task ${i}\n\nText.\n`])), { docs, draw, cx } = await open(files, { ...here, shared: readAll }), rows = () => findAll(draw(), (n) => /^(doc-~|folder-)(?!.*-(card|lit|lift|folded|fold)$)(?!.*-card)/.test(n.elementId ?? "")).length;
  const noon = new Date().setHours(12, 0, 0, 0); docs.docs.forEach((doc, i) => { doc.at = noon - i * 60000; });
  assert.deepEqual([rows(), text(find(draw(), "more-rest:Today"))], [20, "Earlier10"]);
  assert.equal(text(find(draw(), "more-day:Today")), "Today30", "the heading still counts them all");
  click(find(draw(), "more-rest:Today"), cx); assert.equal(rows(), 30);
  docs.runCommand("view=kind", cx);
  assert.deepEqual([rows(), text(find(draw(), "more-older:plan"))], [8, "Older22"]);
  docs.runCommand("search=task", cx);
  assert.deepEqual([rows(), text(find(draw(), "all-found")), text(find(draw(), "find-note"))], [20, "Show 10 more", "30"]);
  click(find(draw(), "all-found"), cx); assert.equal(rows(), 30);
  docs.runCommand("search=", cx);
  host.state.shared["tc.docs"].since = 0; host.state.shared["tc.docs"].seen = {};
  assert.deepEqual([rows(), text(find(draw(), "more-rest:reading"))], [20, "More10"]);
  host.state.shared["tc.docs"].since = NOW * 2;
  docs.docs.splice(10); assert.equal(rows(), 10, "never a fold over one or two");
});

test("a chip goes to its section and opens it, and leaves an open one open", async () => {
  const files = Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`t${i}/plan.md`, `# Task ${i}\n\nText.\n`])), { docs, draw, cx } = await open(files, { ...here, shared: readAll });
  const noon = new Date().setHours(12, 0, 0, 0), days = [0, 1, 4, 100];
  docs.docs.forEach((doc, i) => { doc.at = noon - days[i] * 86400000; });
  assert.deepEqual(kids(find(draw(), "to")).map((n) => text(n)), ["Today1", "Yesterday1", "Last 7 days1", "Older1"]);
  assert.ok(!docs.isOpen("day:Older"));
  click(find(draw(), "to-day:Older"), cx); click(find(draw(), "to-day:Today"), cx);
  assert.ok(docs.isOpen("day:Older") && docs.isOpen("day:Today"));
  assert.deepEqual(docs.sections, ["top", "everything", "day:Today", "day:Yesterday", "day:Last 7 days", "day:Older"], "each is a child of the scroll area, in order");
});

test("a search says how many it found, a chip keeps one kind of them, and clearing it brings the list back", async () => {
  const { docs, draw, cx } = await open(KINDS_OF, { ...here, shared: readAll }), chips = () => kids(find(draw(), "only") ?? {}).map((n) => text(n));
  assert.equal(find(draw(), "find-note"), null);
  docs.runCommand("search=menu", cx);
  assert.equal(text(find(draw(), "find-note")), "2"); assert.deepEqual(chips(), ["All2", "Plans1", "Reports1"]);
  click(find(draw(), "only-plan"), cx);
  assert.equal(text(find(draw(), "find-note")), "1"); assert.ok(!find(draw(), `doc-${key("nav/report-nav.md")}`));
  click(find(draw(), "only-plan"), cx);
  assert.equal(text(find(draw(), "find-note")), "2", "pressed again, it lets go");
  click(find(draw(), "only-report"), cx); click(find(draw(), "find-clear"), cx);
  assert.deepEqual([docs.query, docs.only, docs.find.value()], ["", null, ""]);
  assert.match(text(find(draw(), "docs-list")), /All docsBy day.*Today3/);
});

test("the heading over unread docs always has their count, so it still says it folded", async () => {
  const { docs, draw } = await open(DOCS, here), said = () => { const tree = draw(); return [text(find(tree, "day") ?? {}), unreadHeading(tree)]; };
  assert.deepEqual(said(), ["1unread", "1"]);
  docs.width = 420; assert.deepEqual(said(), ["", "1"]);
});

test("the large doc that needs you shows Mark as done in words only under the pointer, at every width, and its session on the title's tooltip", async () => {
  const name = "a-very-long-task-name-that-goes-on-and-on", file = `${name}/plan.md`, { docs, draw, cx } = await open({ [file]: "# Menus\n\nVerdict: needs you: pick one.\n" }, here), card = () => find(draw(), `doc-${key(file)}`);
  const mark = () => find(draw(), `done-${key(file)}`), point = (over) => find(draw(), `card-${key(file)}-lift`).handlers.on_hover(over, cx);
  for (const doc of docs.docs) doc.at = Date.now();
  for (const width of [1400, 700, 420]) {
    docs.width = width;
    assert.equal(style(mark(), "opacity"), 0, `${width}`);
    point(true); assert.deepEqual([text(mark()).trim(), style(mark(), "opacity")], ["Mark as done", 1]); point(false);
  }
  click(mark(), cx);
  assert.deepEqual([docs.here(), host.state.shared["tc.docs.needs"].length], [key(file), 1], "a tap where it will be opens the doc, as one anywhere on the card does");
  docs.show(null, cx);
  for (const width of [1400, 700, 420]) {
    docs.width = width;
    assert.equal(find(card(), `title-${key(file)}`).tip, `From ${name}`);
  }
});

const session = (address, name, more = {}) => ({ address, name, state: "live", report: { app: "claude-code" }, cwd: "/w", created_ms: 1, ...more });
const BUILTINS = "builtins-audit/plan.md", ASKS = "# What Claude Code ships\n\nVerdict: needs you: say yes to six commits.\n";

test("a doc's page names its session first under the title, and a click goes there while it runs", async () => {
  const { docs, draw, cx } = await open({ [BUILTINS]: ASKS }, { ...here, terminals: [session("t9", "builtins-audit")], panes: [{ pane: "p4", terminal: "t9", tab: "x" }] });
  docs.show(key(BUILTINS), cx);
  const link = find(draw(), "session");
  assert.equal(text(link).trim(), "builtins-audit"); assert.equal(link.tip, undefined, "its name is right there");
  assert.match(text(draw()), /What Claude Code ships ?builtins-audit ?Updated \d/, "after the title, before when it was saved");
  click(link, cx);
  assert.deepEqual(host.ran.at(-1), ["pane.focus", { pane: "p4" }]);
  host.state.panes = []; click(find(draw(), "session"), cx);
  assert.deepEqual(host.ran.at(-1), ["terminal.peek", { terminal: "t9" }], "one with no pane is peeked at");
  host.state.terminals = [];
  const closed = find(draw(), "session");
  assert.equal(text(closed).trim(), "builtins-audit"); assert.equal(closed.handlers?.on_click, undefined, "a closed one is only a name");
});

test("as the line under a title narrows, its length goes and then the end of the session's name, and Read stays put", async () => {
  const name = "tidy-up-the-sign-in-page-and-nav/plan.md", files = { [name]: LONG }, page = await open(files, here), { docs, draw, cx } = page, t = theme();
  docs.show(key(name), cx); pass(31, page); files[name] = LONGER; await docs.load(cx); pass(31, page); docs.close(key(name), cx); docs.show(key(name), cx);
  const line = (width) => { const [facts, ...rest] = kids(docs.about(t, docs.doc(), width, marksIn(), 3)); return { facts: text(facts), most: style(kids(find(facts, "session")).at(-1), "max_w"), rest: rest.map((n) => text(n)) }; };
  let news = null; const marksIn = () => news;
  for (const width of [640, 560, 480, 420, 380, 340]) {
    news = null; const without = line(width); news = "3 changes since you read it"; const { rest, ...with_ } = line(width);
    assert.deepEqual(with_, { facts: without.facts, most: without.most }, `the same before the button at ${width}`);
    assert.equal(/min read/.test(with_.facts), width > 600, `${width}`);
    assert.equal(rest[1], "3 changes");
  }
  assert.ok(line(340).most < line(480).most);
});

test("the line under a title fits on one row down to a narrow pane", async () => {
  const name = "tidy-up-the-sign-in-page-and-nav/plan.md", { textEm } = await loadMod("../shared/lines.js"), page = await open({ [name]: LONG, "loose.md": LONG }, here), { docs, cx } = page, t = theme();
  const late = new Date(); late.setDate(late.getDate() - 1); late.setHours(22, 52, 0, 0);
  for (const [file, at] of [[name], ["loose.md"], [name, +late]]) {
    docs.show(key(file), cx); page.draw(); docs.harnesses.of = () => "claude"; const doc = { ...docs.doc(), at: at ?? docs.doc().at };
    const px = (n) => textEm(text(n)) * 13;
    for (const news of ["3 changes", "3 changes since you read it"]) for (let width = 400; width <= 640; width += 7) {
      const [facts, , since] = kids(docs.about(t, doc, width, news, 3)), own = find(facts, "session");
      const cut = own ? Math.min(px(own), style(kids(own).at(-1), "max_w")) + (kids(own).length > 1 ? 20 : 0) : 0, said = kids(facts).slice(own ? 1 : 0);
      const all = cut + said.reduce((sum, n) => sum + px(n), 0) + 16 * (kids(facts).length - 1) + 16 + textEm("Mark as unread") * 13 + 31 + 8 + px(since) + 33;
      assert.ok(all <= width + 1, `${file} ${news}: ${Math.round(all)} in ${width}`);
    }
  }
});

test("a doc with no folder of its own and no session has no name under its title", async () => {
  const { docs, draw, cx } = await open({ "a.md": ASKS }, here);
  docs.show(key("a.md"), cx);
  assert.equal(find(draw(), "session"), null);
});

test("a card starts with what it asks, and a row ends with its session unless the title says it", async () => {
  const files = { [BUILTINS]: ASKS, "nav/plan.md": "# A shorter menu\n\nVerdict: good: it's in.\n", "doc-chart/plan.md": "# The doc chart\n", "solo/plan.md": "# Solo plan\n", "bare/plan.md": "# Menus\n" };
  const { docs, draw, cx } = await open(files, { ...here, terminals: [session("t9", "builtins-audit")] });
  for (const doc of docs.docs) { doc.at = Date.now(); if (doc.key !== key(BUILTINS)) docs.toggleRead(doc); }
  const tree = draw(), at = (name) => find(tree, `from-${key(name)}`);
  assert.match(text(find(tree, `doc-${key(BUILTINS)}`)), /^Say yes to six commits.*What Claude Code ships/);
  assert.equal(text(at("nav/plan.md")), "nav"); assert.equal(text(at("bare/plan.md")), "bare", "also on a doc with nothing else to say");
  assert.equal(text(at("doc-chart/plan.md")), "doc-chart", "spelled out, the title isn't the name to look for"); assert.equal(at("solo/plan.md"), null);
  const says = text(find(tree, `says-${key("nav/plan.md")}`));
  assert.ok(says.endsWith("nav") && /it's in/i.test(says), says);
});

test("a card marked done shows a check, folds away in its place, and only then joins the list below", async () => {
  const files = Object.fromEntries(["a", "b", "c"].map((name) => [`${name}.md`, `# Doc ${name}\n\nVerdict: needs you: pick ${name}.\n`]));
  const { docs, draw, cx } = await open(files, here), id = `doc-${key("b.md")}`;
  docs.docs.forEach((doc, i) => { doc.at = Date.now() - i; });
  const waits = keeps(cx);
  const asks = () => (text(find(draw(), "docs-list")).match(/Pick [abc]/g) ?? []).join(), checked = () => findAll(find(draw(), id), (n) => n.kind === "svg" && /check/.test(n.arg)).length;
  const before = asks();
  markDone(draw, key("b.md"), cx);
  assert.deepEqual([asks(), checked(), says(draw(), "2 docs need you")], [before, 1, true], "in its place, with its check, and out of the count");
  assert.equal(findAll(draw(), (n) => n.elementId === id).length, 1, "once on the page");
  runs(waits, draw, cx);
  assert.ok(!asks().includes("Pick b") && find(draw(), id), "then it's a row below");
});

// The pointer comes onto the list, or goes.
const comes = (draw, cx) => { host.state.window = { ...host.state.window, active: true }; find(draw(), "docs-list").handlers.on_mouse_move({}, cx); }, gone = (draw, cx) => find(draw(), "docs-list").handlers.on_hover(false, cx);
// It has been there for a minute, and whatever would have folded has.
const rested = (waits, draw, cx) => { draw(); runs(waits, draw, cx); skipped += 60_000; draw(); runs(waits, draw, cx); draw(); };

test("one marked done from its right-click menu stays too, since the pointer is back on the list once the menu closes", async () => {
  const { docs, draw, cx, row, list } = await waiting(), waits = keeps(cx);
  comes(draw, cx); row("old.md").handlers["on_mouse_down right"]({ position: { x: 500, y: 300 } }, cx); draw(); docs.pane = { x: 0, y: 0, width: 1400, height: 900 }; docs.height = 900; gone(draw, cx);
  click(find(draw(), "row-done"), cx); rested(waits, draw, cx);
  assert.match(list(), /Still waiting1.*Old.*Older/s);
});

test("under a pointer, a card marked done stays and no other comes in, until the pointer has left the list", async () => {
  const names = ["a", "b", "c", "d", "e", "f"], { docs, draw, cx } = await open(Object.fromEntries(names.map((name) => [`${name}.md`, `# Doc ${name}\n\nVerdict: needs you: pick ${name}.\n`])), here);
  docs.docs.forEach((doc) => { doc.at = Date.now() - names.indexOf(doc.key.at(-4)); });
  const asks = () => findAll(draw(), (n) => /^card-.*-lift$/.test(n.elementId ?? "")).map((n) => n.elementId).join(), first = asks(), waits = keeps(cx);
  assert.ok(first && first.split(",").length < names.length, "more than it shows");
  comes(draw, cx); markDone(draw, key("a.md"), cx); rested(waits, draw, cx);
  assert.equal(asks(), first);
  gone(draw, cx); draw(); runs(waits, draw, cx); draw();
  assert.ok(!asks().includes("a.md") && asks().includes(names[first.split(",").length]), "then the next one has its place");
});

test("under a pointer, the last card says nothing needs you while it stays, and nothing comes in over it", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# Doc a\n\nVerdict: needs you: pick a.\n", "b.md": "# Doc b\n\nText.\n" }, here), waits = keeps(cx);
  for (const doc of docs.docs) doc.at = Date.now();
  comes(draw, cx); markDone(draw, key("a.md"), cx); rested(waits, draw, cx);
  assert.ok(says(draw(), "Nothing needs you") && !says(draw(), "1 doc needs you"));
  assert.ok(find(draw(), `card-${key("a.md")}-lift`), "its card is still there");
  gone(draw, cx); draw(); runs(waits, draw, cx);
  assert.ok(!find(draw(), `card-${key("a.md")}-lift`));
});

test("a card whose doc was deleted stays under the pointer too, with no check, and a press on it opens nothing", async () => {
  const files = Object.fromEntries(["a", "b"].map((name) => [`${name}.md`, `# Doc ${name}\n\nVerdict: needs you: pick ${name}.\n`])), { docs, draw, cx } = await open(files, here), id = `doc-${key("a.md")}`;
  for (const doc of docs.docs) doc.at = Date.now();
  const waits = keeps(cx); comes(draw, cx); delete files["a.md"]; await docs.load(cx); rested(waits, draw, cx);
  assert.ok(find(draw(), id));
  assert.equal(findAll(find(draw(), id), (n) => n.kind === "svg" && /check/.test(n.arg)).length, 0);
  click(find(draw(), id), cx); draw();
  assert.ok(!docs.doc());
});

test("under a pointer, a doc deleted from Worth reading or from the rest keeps its place until the pointer has gone", async () => {
  const names = ["a", "b", "c", "d"], files = Object.fromEntries(names.map((name) => [`${name}.md`, `# Doc ${name}\n\nText.\n`])), { docs, draw, cx } = await open(files, here);
  const listed = () => names.filter((name) => find(draw(), `doc-${key(`${name}.md`)}`)).join("");
  docs.docs.forEach((doc) => { doc.at = Date.now(); });
  assert.equal(listed(), "abcd"); const waits = keeps(cx); comes(draw, cx);
  delete files["a.md"]; await docs.load(cx); draw();
  assert.equal(listed(), "abcd");
  gone(draw, cx); runs(waits, draw, cx);
  assert.equal(listed(), "bcd");
});

test("a search with the pointer on the list shows only what it found, once", async () => {
  const names = ["a", "b", "c"], { docs, draw, cx } = await open(Object.fromEntries(names.map((name) => [`${name}.md`, `# Doc ${name}\n\nAbout ${name.repeat(6)}.\n`])), here), rows = () => names.map((name) => findAll(draw(), (n) => n.elementId === `doc-${key(`${name}.md`)}`).length).join("");
  assert.equal(rows(), "111"); comes(draw, cx);
  docs.query = "aaaaaa"; assert.equal(rows(), "100");
  docs.query = "zebra"; assert.equal(rows(), "000");
  docs.query = ""; assert.equal(rows(), "111");
});

test("under a pointer, the last unread doc takes neither its row nor the bar until the pointer has gone, and a failed read still says why", async () => {
  const files = { "a.md": "# Doc a\n\nVerdict: needs you: pick a.\n", "b.md": "# Doc b\n\nText.\n" }, { docs, draw, cx } = await open(files, here), bar = () => Boolean(find(draw(), "day"));
  docs.docs.forEach((doc) => { doc.at = Date.now(); }); askedThen(docs); docs.width = 1400;
  assert.ok(bar()); const waits = keeps(cx); comes(draw, cx);
  delete files["b.md"]; await docs.load(cx); draw(); assert.ok(bar() && find(draw(), `doc-${key("b.md")}`));
  docs.error = "No such folder"; assert.ok(says(draw(), "No such folder")); docs.error = null; draw();
  gone(draw, cx); runs(waits, draw, cx); assert.ok(!bar());
});

test("one marked read from its right-click menu keeps its place too", async () => {
  const names = ["a", "b", "c"], { docs, draw, cx } = await open(Object.fromEntries(names.map((name) => [`${name}.md`, `# Doc ${name}\n\nText.\n`])), here), reading = () => { const at = text(find(draw(), "docs-list")); return at.slice(at.indexOf("Worth reading"), at.includes("Everything else") ? at.indexOf("Everything else") : undefined).match(/Doc [abc]/g).length; };
  docs.docs.forEach((doc) => { doc.at = Date.now(); }); const first = reading(); assert.equal(first, 3);
  comes(draw, cx); findAll(find(draw(), `doc-${key("a.md")}`), (n) => n.handlers?.["on_mouse_down right"])[0].handlers["on_mouse_down right"]({ position: { x: 500, y: 300 } }, cx); draw(); docs.pane = { x: 0, y: 0, width: 1400, height: 900 }; docs.height = 900; gone(draw, cx);
  click(find(draw(), "row-read"), cx); assert.equal(reading(), 3);
  gone(draw, cx); assert.equal(reading(), 2);
});

test("under a pointer, a longer title doesn't send the search box under it", async () => {
  const under = (draw) => findAll(find(draw(), "list-0"), (n) => n.elementId === "find-box").map((n) => style(n, "w") !== undefined).join(); let moved = 0;
  for (let width = 440; width <= 600; width += 20) {
    const { docs, draw, cx } = await open({ "a.md": "# Doc a\n\nVerdict: needs you: pick a.\n", "b.md": "# Old b\n\nVerdict: needs you: pick b.\n", "c.md": "# Old c\n\nVerdict: needs you: pick c.\n" }, here);
    docs.docs.forEach((doc) => { doc.at = Date.now() - (doc.key.endsWith("a.md") ? 0 : 6 * 86_400_000); }); askedThen(docs); docs.width = width;
    const first = under(draw), waits = keeps(cx); comes(draw, cx); markDone(draw, key("a.md"), cx); rested(waits, draw, cx);
    assert.ok(says(draw(), "2 older docs are waiting")); assert.equal(under(draw), first, `${width}`);
    gone(draw, cx); draw(); runs(waits, draw, cx); draw(); if (under(draw) !== first) moved++;
  }
  assert.ok(moved > 0, "some width would have moved it");
});

test("the all clear waits for the last card to go, whose buttons do nothing meanwhile, and no hover card opens until the pointer moves", async () => {
  const name = key("a.md"), { docs, draw, cx } = await open({ "a.md": "# Doc a\n\nVerdict: needs you: pick a.\n", "b.md": "# Doc b\n\nText.\n" }, here);
  for (const doc of docs.docs) doc.at = Date.now();
  const cards = () => findAll(draw(), (n) => /^row-/.test(n.elementId ?? "") && n.handlers.on_hover).length;
  assert.ok(cards() > 0);
  const waits = keeps(cx);
  markDone(draw, name, cx);
  assert.ok(says(draw(), "1 doc needs you"), "still going");
  assert.equal(style(find(draw(), `acts-${name}`), "opacity"), 0);
  click(find(draw(), `act-${name}`), cx);
  assert.ok(!docs.doc(), "its button is over");
  waits.shift()(cx); draw(); // Its check has shown, and it closes up.
  find(draw(), "docs-list").handlers.on_mouse_move({}, cx);
  assert.equal(cards(), 0, "a move while it folds");
  runs(waits, draw, cx);
  assert.deepEqual([says(draw(), "Nothing needs you"), cards()], [true, 0], "the pointer is still");
  find(draw(), "docs-list").handlers.on_mouse_move({}, cx);
  assert.ok(cards() > 0);
});

test("a doc whose ask ends on its own, or grows old, is on the page once while its card folds away", async () => {
  const files = { "a.md": "# Doc a\n\nVerdict: needs you: pick a.\n", "b.md": "# Doc b\n\nVerdict: needs you: pick b.\n" }, { docs, draw, cx } = await open(files, here);
  const times = (name) => findAll(draw(), (n) => n.elementId === `doc-${key(name)}`).length;
  for (const doc of docs.docs) doc.at = Date.now();
  draw(); const waits = keeps(cx);
  files["b.md"] = "# Doc b\n\nVerdict: live, all of it built.\n"; await docs.load(cx);
  for (const doc of docs.docs) doc.at = doc.key === key("a.md") ? Date.now() - 5 * 86400000 : Date.now();
  assert.deepEqual([times("a.md"), times("b.md")], [1, 1], "folding");
  runs(waits, draw, cx);
  assert.deepEqual([times("a.md"), times("b.md")], [1, 1], "in the sections they moved to");
});

test("the strip a lifted red card rises off opens its doc too", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# Doc a\n\nVerdict: needs you: pick a.\n" }, here), name = key("a.md");
  for (const doc of docs.docs) doc.at = Date.now();
  click(find(draw(), `card-${name}-edge`), cx);
  assert.equal(docs.doc()?.key, name);
});

test("an ask marked done no longer says itself in the list", async () => {
  const { draw, cx } = await open({ "asks.md": "# Pick a font\n\nVerdict: needs you: pick one of the two.\n" }, here), list = () => text(find(draw(), "docs-list"));
  assert.ok(list().includes("Pick one of the two."));
  hurry(cx); markDone(draw, key("asks.md"), cx); over(draw);
  assert.ok(!list().includes("Pick one of the two.") && find(draw(), `doc-${key("asks.md")}`), "its row is still there");
});

test("a worker's report has its session's name on a card and in a row", async () => {
  const name = key("docs-sizes/report-docs-sizes.md"), { docs, draw, cx } = await open({ "docs-sizes/report-docs-sizes.md": "# Report: docs-sizes\n\nVerdict: needs you: pick a size.\n" }, here), says = () => text(find(draw(), `doc-${name}`));
  for (const doc of docs.docs) doc.at = Date.now();
  assert.equal(says().match(/docs-sizes/g).length, 1, "its title already says it");
  hurry(cx); markDone(draw, name, cx); over(draw);
  assert.match(says(), /^docs-sizesReport/, "its chip has the word");
  docs.width = 420;
  assert.match(says(), /^docs-sizes.*Report/, "there too");
});

// A list of older asks, with the pointer over one of them.
async function waiting(files = { "old.md": "# Old\n\nVerdict: needs you: pick one.\n", "older.md": "# Older\n\nVerdict: needs you: pick two.\n" }) {
  const page = await open(files, here), { docs, draw } = page;
  docs.docs.forEach((doc, i) => { doc.at = Date.now() - (5 + i) * 86400000; }); askedThen(docs);
  const row = (name) => find(draw(), `doc-${key(name)}`), point = (name) => find(row(name), `doc-${key(name)}`).handlers.on_hover(true, page.cx), leave = (name) => find(row(name), `doc-${key(name)}`).handlers.on_hover(false, page.cx);
  return { ...page, row, point, leave, button: (name) => find(draw(), `done-${key(name)}`), list: () => text(find(draw(), "docs-list")) };
}

test("the title and the bar count only what was asked today or yesterday, and older asks alone are said in Home's words", async () => {
  const files = { "old.md": "# Old\n\nVerdict: needs you: pick one.\n", "older.md": "# Older\n\nVerdict: needs you: pick two.\n", "new.md": "# New\n\nVerdict: needs you: pick now.\n", "read.md": "# Read\n" };
  const { docs, draw, cx } = await waiting(files), green = () => style(find(draw(), "tint-green"), "opacity");
  docs.doc(key("new.md")).at = docs.doc(key("read.md")).at = Date.now(); askedThen(docs);
  assert.ok(says(draw(), "1 doc needs you"));
  assert.ok(find(draw(), "day-needs"));
  hurry(cx); markDone(draw, key("new.md"), cx); over(draw);
  assert.ok(says(draw(), "2 older docs are waiting")); assert.equal(green(), 0);
  const box = () => style(find(draw(), "find-box"), "w"), at = (width) => { docs.width = width; return box(); };
  assert.deepEqual([1400, 640, 500].map(at), [210, 168, undefined], "the search goes under a title that long sooner");
  docs.width = 1400;
  for (const name of ["old.md", "older.md"]) docs.docs = docs.docs.filter((doc) => doc.key !== key(name));
  assert.ok(says(draw(), "Nothing needs you")); assert.equal(green(), 1);
});

test("Mark all as done clears what still waits into one line, whose Undo brings back just those", async () => {
  const files = { "old.md": "# Old\n\nVerdict: needs you: pick one.\n", "older.md": "# Older\n\nVerdict: needs you: pick two.\n", "oldest.md": "# Oldest\n\nVerdict: needs you: pick three.\n", "new.md": "# New\n\nVerdict: needs you: pick now.\n" };
  const { docs, draw, cx, point, button, list } = await waiting(files), needs = () => host.state.shared["tc.docs.needs"].map((d) => d.title).sort();
  docs.doc(key("new.md")).at = Date.now(); askedThen(docs);
  point("old.md"); click(button("old.md"), cx);
  assert.equal(text(find(draw(), "waiting-all")).trim(), "Mark all as done");

  click(find(draw(), "waiting-all"), cx);
  assert.deepEqual(needs(), ["New"], "what was asked today isn't one of them");
  assert.match(list(), /2 docs marked as done ?Undo/);
  assert.ok(!list().includes("Still waiting"));
  click(find(draw(), "waiting-undo"), cx);
  assert.deepEqual(needs(), ["New", "Older", "Oldest"], "the one marked done before that stays done");
  assert.match(list(), /Still waiting2/);

  click(find(draw(), "waiting-all"), cx); docs.show(key("new.md"), cx); draw(); docs.show(null, cx);
  assert.ok(!list().includes("marked as done"), "the line goes once the list is left");
});

test("undoing Mark all as done leaves a doc alone that asked something else since and was settled again", async () => {
  const files = { "old.md": "# Old\n\nVerdict: needs you: pick one.\n", "older.md": "# Older\n\nVerdict: needs you: pick two.\n" };
  const { docs, draw, cx, list } = await waiting(files), needs = () => host.state.shared["tc.docs.needs"].map((d) => d.title);
  click(find(draw(), "waiting-all"), cx);
  files["old.md"] = files["old.md"].replace("pick one", "say yes");
  await docs.load(cx); for (const doc of docs.docs) doc.at = Date.now() - 5 * 86400000; askedThen(docs);
  docs.markHere(docs.doc(key("old.md")), true); draw();
  docs.marked.clear();
  click(find(draw(), "waiting-undo"), cx);
  assert.deepEqual(needs(), ["Older"]);

  find(draw(), "more-waiting").handlers.on_click({}, cx);
  assert.ok(list().includes("Pick two."), "the second press of a double click on Undo doesn't fold what it brought back");
});

test("Still waiting offers no Mark all as done over a single doc, or while it's folded", async () => {
  const { docs, draw, cx, point, button } = await waiting(), all = () => find(draw(), "waiting-all");
  assert.ok(all());
  docs.fold("waiting"); assert.ok(!all());
  docs.fold("waiting"); point("old.md"); click(button("old.md"), cx); assert.ok(!all());
});

test("a doc keeps the time it asked through edits, until it asks something else", async () => {
  const files = { "one.md": "# One\n\nVerdict: needs you: pick one.\n\n## 1. Which?\n\n- **a. This.** Recommended: it fits.\n- **b. That.** It lasts.\n" };
  const { docs, cx } = await open(files, here), asked = () => host.state.shared["tc.docs.answers"][key("one.md")].asks?.at;
  const first = docs.docs[0].at, save = async (change) => { files["one.md"] = change(files["one.md"]); await docs.load(cx); return docs.docs[0].at; };
  assert.equal(asked(), first);
  await save((words) => words.replace("**a. This.**", "**a. This one.**").replace("Which?", "Which should it?")); await save((words) => `${words}\nA note from its agent.\n`);
  assert.deepEqual([asked(), host.state.shared["tc.docs.needs"][0].asked], [first, first], "a small edit doesn't move it");
  const more = await save((words) => `${words}\n## 2. When?\n\n- **a. Now.** Recommended: ready.\n- **b. Later.**\n`);
  assert.equal(asked(), more, "another question is a new ask");
  const swapped = await save((words) => words.replace("When?", "Delete the old ones?"));
  assert.equal(asked(), swapped, "and so is another question under the same number");
  const other = await save((words) => words.replace("pick one", "pick both"));
  assert.equal(asked(), other, "and so is another verdict");
  await save((words) => words.replace("needs you: pick both", "good"));
  assert.equal(asked(), undefined);
});

test("an older ask that's saved again stays where it was among those that need you", async () => {
  const files = { "new.md": "# New\n\nVerdict: needs you: one.\n", "old.md": "# Old\n\nVerdict: needs you: two.\n" }, p = await open(files, here);
  delete files["new.md"]; Object.assign(files, { "old.md": "# Old\n\nVerdict: needs you: two.\n\nMore.\n", "new.md": "# New\n\nVerdict: needs you: one.\n" }); // The first is the last saved.
  await p.docs.load(p.cx);
  const [old, fresh] = ["old.md", "new.md"].map((name) => p.docs.doc(key(name)));
  assert.ok(old.at > fresh.at);
  assert.deepEqual(host.state.shared["tc.docs.needs"].map((d) => d.title), ["New", "Old"]);
  const list = text(find(p.draw(), "docs-list")); assert.ok(list.indexOf("One.") < list.indexOf("Two."), list);
});

test("an older ask reads like any other row until the pointer is on it, at every width", async () => {
  const { docs, row, point, button } = await waiting();
  for (const width of [1400, 420]) {
    docs.width = width; docs.over = null;
    assert.ok(!button("old.md") && !text(row("old.md")).includes("Mark as done"), `${width}`);
    point("old.md");
    assert.deepEqual([text(button("old.md")).trim(), button("old.md").tip], ["", "Mark as done"]);
    assert.ok(!button("older.md"), "only the row it's on");
  }
});

test("an older ask marked done shows a check with Undo while the pointer is on it, then joins the rest of the list", async () => {
  const { docs, draw, cx, point, leave, button, list } = await waiting(), needs = () => host.state.shared["tc.docs.needs"].map((d) => d.title);
  comes(draw, cx); point("old.md"); click(button("old.md"), cx);
  assert.match(list(), /^1 older doc is waiting.*Still waiting1.*Old.*Older/s, "in its place, and no longer counted");
  assert.equal(button("old.md").tip, "Undo");

  click(button("old.md"), cx);
  assert.deepEqual(needs(), ["Older"], "the second press of a double click doesn't take it back");
  skipped += 2000; click(button("old.md"), cx);
  assert.deepEqual(needs(), ["Old", "Older"]);

  click(button("old.md"), cx);
  assert.deepEqual(needs(), ["Old", "Older"], "nor does a double click on Undo mark it again");
  skipped += 2000; click(button("old.md"), cx); draw();
  skipped += 5000; draw();
  assert.match(list(), /Still waiting1.*Old.*Older/s, "still there, with the pointer on its Undo");
  const waits = keeps(cx); leave("old.md"); gone(draw, cx); runs(waits, draw, cx); draw(); runs(waits, draw, cx); // Its hover card goes first.
  assert.match(list(), /Still waiting1Older.*Everything elseBy dayBy kindLast 7 days1/s, "and then it's among the rest");
});

test("a doc asked today and marked done from a search can be taken back there", async () => {
  const { docs, cx, point, button } = await waiting();
  docs.docs.forEach((doc) => { doc.at = Date.now(); }); askedThen(docs);
  docs.query = "older"; point("older.md"); click(button("older.md"), cx);
  assert.equal(button("older.md")?.tip, "Undo");
});

test("a row can still be marked done after a picture was enlarged", async () => {
  const { docs, cx, point, button } = await waiting();
  docs.openImage({ path: "docs-images/a.png", size: { width: 10, height: 10 } }); docs.closeImage();
  point("old.md"); click(button("old.md"), cx);
  assert.equal(button("old.md")?.tip, "Undo");
});

test("the last one marked done takes Still waiting with it, once the pointer has left the list", async () => {
  const { draw, cx, point, leave, button, list } = await waiting(), waits = keeps(cx), folding = () => style(find(draw(), "section-waiting-fold"), "h") !== undefined;
  comes(draw, cx); for (const name of ["old.md", "older.md"]) { point(name); click(button(name), cx); }
  assert.match(list(), /Still waiting(?!\d).*Old.*Older/s, "both there, and neither counted");
  skipped += 2000;
  draw(); leave("older.md");
  assert.ok(!folding(), "the pointer is on its way somewhere");
  skipped += 60_000;
  assert.ok(!folding(), "it rests on a row under them");
  gone(draw, cx);
  assert.ok(folding());
  runs(waits, draw, cx);
  assert.ok(!list().includes("Still waiting"));
  assert.match(list(), /All docsBy dayBy kindLast 7 days2/);
});

test("a right click on a doc offers what its hover does, and takes back one marked done anywhere in the list", async () => {
  const { docs, draw, cx, row } = await waiting({ "old.md": "# Old\n\nVerdict: needs you: pick one.\n", "plain.md": "# Plain\n\nText.\n" }), needs = () => host.state.shared["tc.docs.needs"].map((d) => d.title);
  const press = (name) => { row(name).handlers["on_mouse_down right"]({ position: { x: 500, y: 300 } }, cx); draw(); docs.pane = { x: 0, y: 0, width: 1400, height: 900 }; docs.height = 900; };
  const labels = () => ["row-done", "row-read", "row-link"].map((id) => find(draw(), id)).filter(Boolean).map((item) => text(item).trim());

  press("old.md"); assert.deepEqual(labels(), ["Mark as done", "Copy link"]);
  click(find(draw(), "row-done"), cx);
  assert.deepEqual([needs(), labels(), docs.here()], [[], [], null], "the menu closes and the doc stays shut");
  docs.show(key("plain.md"), cx); draw(); docs.show(null, cx);
  docs.unfolded.add("day:Last 7 days");
  press("old.md"); assert.deepEqual(labels(), ["Mark as not done", "Copy link"]);
  click(find(draw(), "row-done"), cx);
  assert.deepEqual(needs(), ["Old"]);

  press("plain.md"); assert.deepEqual(labels(), ["Mark as unread", "Copy link"], "just opened, so it's read");
});

test("once nothing needs you the list has its line about the day, but not while an agent's work has gone wrong", async () => {
  const { docs, draw } = await waiting({ "old.md": "# Old\n\nVerdict: needs you: pick one.\n" });
  docs.markHere(docs.docs[0], true);
  docs.at = "t1";
  localStorage.setItem("cheer", JSON.stringify({ id: "typed", says: "41 commits today. You typed none of them.", seen: Date.now() }));
  assert.ok(says(draw(), "41 commits today. You typed none of them."));
  host.state.shared["tc.marks"] = { t1: "wrong" };
  assert.ok(says(draw(), "You're all caught up."));
});

test("a list left with the pointer on a row doesn't come back hovered", async () => {
  const { docs, cx } = await open(DOCS, here);
  docs.hovering(`doc-${key("report.md")}`)(true, cx);
  docs.show(key("asks.md"), cx);
  assert.equal(docs.over, null);
});

test("a list left open overnight draws again once, with yesterday's docs under Yesterday", async () => {
  const { docs, draw, cx } = await open(DOCS, { ...here, shared: { "tc.docs": { since: NOW + 86400000, seen: {}, done: {} } } }), real = Date; let drew = 0;
  const tick = () => { drew = 0; for (const fn of cx.ticks) fn({ ...cx, notify: () => drew++ }); return drew; };
  for (const doc of docs.docs) doc.at = real.now();
  tick();
  assert.equal(tick(), 0);
  assert.ok(says(draw(), "Today"));
  const next = new real(); next.setDate(next.getDate() + 1);
  globalThis.Date = class extends real { constructor(...of) { super(...(of.length ? of : [next.getTime()])); } static now() { return next.getTime(); } };
  try {
    assert.deepEqual([tick(), tick()], [1, 0]);
    assert.ok(says(draw(), "Yesterday") && !says(draw(), "Today"));
  } finally { globalThis.Date = real; }
});

test("a short pane still shows the line a search found", async () => {
  const { docs, draw } = await open({ "a.md": "# A\n\nThe zebra crossed here.\n" }, here);
  docs.height = 300; docs.query = "zebra";
  assert.ok(says(draw(), "The zebra crossed here."));
});

test("the list's check is green once no doc needs you, and the title is never in red", async () => {
  const { docs, draw, cx } = await open(DOCS, here), colors = () => findAll(find(draw(), "docs-list"), (n) => ["needs_words", "finished"].some((c) => style(n, "text_color") === theme()[c])).map((n) => style(n, "text_color"));
  assert.deepEqual(colors(), []);
  hurry(cx); docs.docs = docs.docs.filter((doc) => doc.key !== key("asks.md")); over(draw);
  assert.ok(colors().includes(theme().finished) && !colors().includes(theme().needs_words));
});

// An enlarged image in a 1000 by 800 page, and the pointer over it.
async function enlarged(size = { width: 2000, height: 1000 }) {
  const { docs, draw, cx } = await open(DOCS, here);
  docs.show(key("asks.md"), cx);
  Object.assign(docs, { width: 1000, height: 800 });
  docs.openImage({ path: "docs-images/a.png", size });
  draw(); // The page tells the image its size as it draws.
  const send = (name, event) => find(draw(), "zoomed").handlers[name](event, cx), at = (x, y) => ({ local_position: { x, y } });
  return {
    docs, draw, cx, send, at,
    click: async (x, y, click_count = 1) => { send("on_mouse_down", { click_count, ...at(x, y) }); send("on_mouse_up", { click_count, ...at(x, y) }); for (let i = 0; i < 400; i++) await null; await settle(); },
    percent: () => text(find(draw(), "zoomed-real")),
  };
}

test("an image opens whole, a click goes to its real size, and a double click shows all of it again", async () => {
  const { docs, click: press, percent } = await enlarged();
  assert.equal(percent(), "48%");
  await press(500, 400); await press(500, 400, 2);
  assert.equal(percent(), "100%", "a double click on a whole image is one zoom in, not in and out");
  await press(500, 400); await press(500, 400, 2);
  assert.equal(percent(), "48%");
  await press(500, 20);
  assert.equal(docs.zoomed, null, "a click beside it closes it");
});

// A doc with one 800 by 400 picture in it, pressed where it sits in a window whose pane starts at 100, 50.
async function pictured() {
  const page = await open({ "a.md": "# A\n\nText.\n\n![A chart](chart.png)\n" }, here), { docs, draw, cx } = page, id = `${key("a.md")}|2`, waits = [];
  docs.height = 900; docs.show(key("a.md"), cx); draw();
  docs.images.set(`${key("a.md")}|chart.png`, { hash: docs.doc().hash, path: "docs-images/chart.png", size: { width: 800, height: 400 } });
  const fly = { ...cx, stop_propagation() {}, timer: { ...cx.timer, after: (ms, fn) => waits.push([ms, fn]) } }, next = () => { const [ms, fn] = waits.shift(); fn(fly); return ms; };
  const press = () => { const frame = find(draw(), `frame-${id}`); frame.handlers["on_mouse_down left"]({ bounds: { x: 401, y: 251, width: 402, height: 202 } }, fly); docs.pane = { x: 100, y: 50 }; click(find(draw(), `image-${id}`), fly); };
  const at = () => { const el = find(docs.render(fly), "zoomed-picture"); return el && ["left", "top", "w", "h"].map((side) => style(el, side)); };
  return { ...page, fly, next, waits, press, at, hidden: () => style(find(docs.render(fly), `frame-${id}`), "opacity") === 0 };
}

test("a picture says it can be enlarged, and a press on that is one on the picture", async () => {
  const { docs, draw, cx } = await pictured(), id = `${key("a.md")}|2`, mark = () => find(draw(), `enlarge-${id}`);
  assert.equal(mark().tip, "Enlarge");
  let stopped = 0; const press = { ...cx, stop_propagation() { stopped++; } };
  mark().handlers.on_click({}, press); assert.equal(stopped, 0, "so the picture hears it too");
  docs.images.set(`${key("a.md")}|chart.png`, { hash: docs.doc().hash, path: "docs-images/chart.png", size: { width: 100, height: 40 } });
  assert.equal(mark(), null, "one that small would be under it");
});

test("a picture's copy button is gone after it was enlarged, and the enlarged one's stays as the bar fades", async () => {
  const { docs, draw, press, next, waits, fly } = await pictured(), id = `${key("a.md")}|2`, shows = () => style(find(draw(), `copy-at-${id}`), "opacity"), items = () => kids(find(docs.render(fly), "zoomed-bar")).length;
  find(draw(), `frame-${id}`).handlers.on_hover(true, fly); assert.equal(shows(), 1);
  press(); docs.render(fly); waits.length = 1; next(); next();
  const all = items(); docs.closeImage(fly);
  assert.equal(items(), all);
  docs.leaving = null; assert.equal(shows(), 0);
});

test("the enlarged picture that was copied has the check, not the next one, which can be copied after it", async () => {
  const page = await gallery(), { docs, draw, keys, cx } = page, path = () => docs.zoomed.path, checked = () => style(find(draw(), `copy-zoomed-${path()}-check`), "w") > 0;
  const kept = new Map(docs.images); const late = Date.now() + 5000, reading = () => [...docs.images.values()].some((image) => image.path);
  while (reading() && Date.now() < late) await settle(); // The page's own reads end first, and find no files.
  assert.ok(!reading()); docs.images = kept;
  const ran = []; let end; host.state.window = { platform: "macos", visible: true }; host.state.exec = async (_program, args) => { ran.push(args.at(-1)); await new Promise((done) => { end = done; }); return { code: 0, stdout: "", stderr: "" }; };
  const slow = { ...cx, sleep: () => new Promise(() => {}), spawn: (run) => { run(slow); } }, copy = () => docs.pictures.copy(docs.enlargedOf(docs.zoomed), slow), first = path();
  copy(); keys("right"); while (path() === first) keys("right");
  const second = path(); copy(); end(); await settle(); assert.ok(!checked(), "nothing of its own is copied yet");
  end(); await settle();
  assert.deepEqual([ran.map((one) => one.split("/").at(-1)), checked()], [[first, second].map((one) => one.split("/").at(-1)), true]);
  while (path() !== first) keys("left"); assert.ok(!checked());
});

const HOME = [302, 202, 400, 200], FULL = [300, 204, 800, 400]; // In the middle of what its caption and the bar leave.

test("a pressed picture grows out of its place in the doc, which is empty meanwhile, and flies back there", async () => {
  const { docs, fly, next, waits, press, at, hidden } = await pictured();
  press();
  assert.deepEqual([at(), hidden()], [HOME, true]);
  waits.length = 1; next();
  assert.deepEqual([at(), hidden()], [FULL, true], "on its way");
  const took = next();
  assert.ok(took > 100 && took < 400);
  assert.equal(find(docs.render(fly), `frame-${key("a.md")}|2`), null, "a page under an open one isn't drawn");
  docs.key({ key: "escape" }, fly);
  assert.deepEqual([docs.zoomed, at(), hidden()], [null, HOME, true]);
  next();
  assert.deepEqual([at(), hidden()], [null, false], "landed");
});

test("a picture closed on its way out turns back, and one closed as another opens is gone", async () => {
  const { docs, fly, next, waits, press, at } = await pictured();
  press(); at(); waits.length = 1; next();
  docs.closeImage(fly);
  assert.deepEqual(at(), HOME);
  press();
  assert.deepEqual([docs.leaving, docs.zoomed.phase], [null, "placed"]);
  while (waits.length) next();
  assert.ok(docs.zoomed, "the first one's landing doesn't close the second");
});

test("a picture whose place has moved, or that a command opened, doesn't fly", async () => {
  const { docs, fly, next, waits, press, at, hidden } = await pictured();
  press(); at(); waits.length = 1; next(); next();
  docs.width = 1200;
  docs.closeImage(fly);
  assert.deepEqual([at()[2], hidden()], [800, false], "it fades where it is");
  next();
  docs.enlarge(docs.doc());
  assert.equal(docs.zoomed.phase, "open");
  docs.show(null, fly);
  assert.equal(docs.leaving, null, "nor when the page goes elsewhere");
});

// A doc with four pictures, the third of them gone, and the first one enlarged by a press on it.
async function gallery(name = "a.md") {
  const pics = ["one", "two", "gone", "one"].map((file, i) => `![Caption ${i + 1}](${file}.png)`);
  const files = { "a.md": `# A\n\n${pics.join("\n\nText.\n\n")}\n`, "b.md": "# B\n\n![Only](one.png)\n" };
  const page = await open(files, here), { docs, draw, cx } = page, k = key(name);
  Object.assign(docs, { width: 1000, height: 800 }); docs.show(k, cx); draw();
  const hash = docs.doc().hash, sizes = { one: { width: 800, height: 400 }, two: { width: 2000, height: 300 } };
  for (const [file, size] of Object.entries(sizes)) docs.images.set(`${k}|${file}.png`, { hash, path: `docs-images/${file}.png`, size });
  docs.images.set(`${k}|gone.png`, { hash });
  const first = docs.doc().blocks.findIndex((b) => b.kind === "image") + 1;
  click(find(draw(), `image-${k}|${first}`), cx);
  const event = { ...cx, stop_propagation() {} };
  return {
    ...page, k, event, save: async (change) => { files[name] = change(files[name]); await docs.load(cx); draw(); }, press: (id) => { const el = find(draw(), id); el.handlers.on_click?.({}, event); }, keys: (...names) => names.forEach((one) => docs.key({ key: one }, event)),
    says: () => { const at = find(draw(), "zoomed-at"), words = find(draw(), "zoomed-words"); return [at && text(at), words && text(words)]; },
  };
}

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
  press("zoomed-in"); keys("+"); assert.deepEqual([says()[0], docs.zoomed.view], ["3 of 4", null], "with nothing to zoom");
  keys("right", "right");
  assert.deepEqual(says(), ["4 of 4", "Caption 4"], "the same file twice is two pictures");
  press("zoomed-prev"); keys("left");
  assert.deepEqual(says(), ["2 of 4", "Caption 2"]);
});

test("each picture opens whole, and zoomed in the arrow keys move it instead of stepping", async () => {
  const { docs, draw, press, keys, says } = await gallery();
  const percent = () => text(find(draw(), "zoomed-real")), whole = percent();
  keys("+", "right");
  assert.equal(says()[0], "1 of 4", "on its way in already");
  docs.zoomed.jump({ ...docs.zoomed.aim() }); assert.notEqual(percent(), whole);
  const { x } = docs.zoomed.aim(); keys("right");
  assert.deepEqual([says()[0], docs.zoomed.aim().x < x], ["1 of 4", true]);
  press("zoomed-next"); press("zoomed-prev");
  assert.deepEqual([says()[0], percent()], ["1 of 4", whole]);
});

test("closing leaves the page at the picture last looked at, and where it was when that is in view", async () => {
  const { docs, draw, keys, k } = await gallery(), scroll = docs.scrolls.get(k);
  scroll.viewport_size = () => ({ width: 1000, height: 800 });
  [null, ...docs.doc().blocks].forEach((_b, i) => docs.heights.set(`${k}|${i}`, 500));
  keys("escape");
  assert.equal(docs.held?.moved ?? false, false, "closed on the first, it stays put");
  click(find(draw(), `image-${k}|1`), { stop_propagation() {}, notify() {}, spawn() {}, timer: { after() {} } }); draw();
  keys("right", "right", "right");
  const last = docs.zoomed.set.index + 1; keys("escape");
  assert.equal(docs.zoomed, null);
  assert.deepEqual([docs.held.piece, docs.held.share], [last, 0]);
  assert.ok(docs.held.down >= 0 && docs.held.down + 500 <= 800, "all of it in view");
});

test("closing with the page scrolled moves it only when the picture isn't all in view", async () => {
  const { docs, draw, keys, event, k } = await gallery(), scroll = docs.scrolls.get(k), start = docs.zoomed.set.index + 1;
  scroll.viewport_size = () => ({ width: 1000, height: 800 });
  [null, ...docs.doc().blocks].forEach((_b, i) => docs.heights.set(`${k}|${i}`, 200));
  const second = docs.tops(docs.doc())[start + 2]; // A line of text sits between the two.
  const closed = (y) => { keys("escape"); docs.held = null; scroll.offset = () => ({ x: 0, y }); click(find(draw(), `image-${k}|${start}`), event); keys("right"); keys("escape"); return docs.held?.piece ?? null; };
  assert.deepEqual([second - 300, second - 600, second - 601, second + 1].map(closed), [null, null, start + 2, start + 2]);
});

test("a doc saved while its picture is enlarged keeps to that picture, and closing still goes to the last one", async () => {
  const { docs, keys, says, save, k } = await gallery();
  keys("right", "right", "right");
  await save((words) => words.replace("# A\n", "# A\n\nMore on top.\n").replace("Caption 4", "New words"));
  assert.deepEqual(says(), ["4 of 4", "New words"], "the second of the same file, not the first");
  keys("left", "left");
  assert.deepEqual(says(), ["2 of 4", "Caption 2"]);
  await save((words) => words.replace("two.png", "three.png"));
  assert.equal(says()[0], "2 of 4", "under a new name it's still the second");
  docs.scrolls.get(k).viewport_size = () => ({ width: 1000, height: 800 });
  [null, ...docs.doc().blocks].forEach((_b, i) => docs.heights.set(`${k}|${i}`, 500));
  keys("right", "right"); const last = docs.zoomed.set.index + 1; keys("escape");
  assert.deepEqual([docs.held?.piece, docs.held?.jumped], [last, true]);
  assert.equal(docs.doc().blocks[last - 1].alt, "New words");
});

test("the bar keeps its arrows and count as it fades out, and a press on them then does nothing", async () => {
  const { docs, draw, press, keys, says, save } = await gallery();
  draw(); docs.zoomed.phase = "open"; keys("escape");
  assert.ok(docs.leaving); assert.equal(says()[0], "1 of 4");
  press("zoomed-next");
  assert.equal(docs.zoomed, null);
  await save((words) => words.replace(/!\[.*\n/g, "")); // With no pictures left, there is nothing to draw it from.
});

test("a file that goes missing while it's zoomed in ends the zoom", async () => {
  const { docs, draw, keys, says, k } = await gallery();
  keys("+"); docs.images.set(`${k}|one.png`, { hash: docs.doc().hash }); draw();
  assert.deepEqual([docs.zoomed.goal, docs.zoomed.view, says()[0]], [null, null, "1 of 4"]);
});

test("the bar has the same parts for a picture that can't be copied, so its arrows stay put", async () => {
  const { draw, press, says } = await gallery();
  const parts = () => kids(find(draw(), "zoomed-bar")).length, whole = parts();
  press("zoomed-next"); press("zoomed-next");
  assert.deepEqual([says()[0], Boolean(find(draw(), "zoomed-copy")), parts()], ["3 of 4", true, whole]);
});

test("a pane too narrow for the whole bar under a picture has no Fit in it, then no zoom, and keeps the rest", async () => {
  const { docs, draw } = await gallery();
  const has = () => ["zoomed-fit", "zoomed-prev", "zoomed-in"].map((id) => Boolean(find(draw(), id)));
  assert.deepEqual(has(), [true, true, true]);
  docs.width = 520; assert.deepEqual(has(), [false, true, true]);
  docs.width = 330; assert.deepEqual(has(), [false, true, false]); assert.ok(find(draw(), "zoomed-send"));
  const alone = await gallery("b.md"); alone.docs.width = 430; assert.ok(find(alone.draw(), "zoomed-fit"), "one picture has no arrows, so there is room");
});

test("one picture has no arrows or count, and the keys do nothing", async () => {
  const { docs, draw, keys, says } = await gallery("b.md");
  keys("right", "left");
  assert.deepEqual([says(), find(draw(), "zoomed-next"), docs.zoomed.path], [[null, "Only"], null, "docs-images/one.png"]);
});

test("dragging a zoomed image moves it and is never a click, and letting go outside the page ends it", async () => {
  const { docs, send, at, click: press } = await enlarged();
  await press(500, 400);
  const x = docs.zoomed.view.x;
  send("on_mouse_down", { click_count: 1, ...at(500, 400) });
  send("on_window_mouse_move", { pressed_button: "left", ...at(440, 400) });
  assert.equal(docs.zoomed.view.x, x - 60);
  send("on_mouse_up", { click_count: 1, ...at(440, 400) });
  assert.equal(docs.zoomed.view.x, x - 60);

  send("on_mouse_down", { click_count: 1, ...at(500, 400) });
  send("on_window_mouse_move", { ...at(100, 400) });
  send("on_window_mouse_move", { pressed_button: "left", ...at(50, 400) });
  assert.equal(docs.zoomed.view.x, x - 60);
});

test("find closes an enlarged image, which would hide its box and take its keys", async () => {
  const { docs, cx } = await enlarged();
  docs.key({ key: "f", keystroke: "ctrl-f" }, cx);
  assert.deepEqual([docs.zoomed, docs.search.open], [null, true]);
});

test("a wider pane never shows an image smaller than fitted", async () => {
  const { docs, draw, send, at, percent } = await enlarged();
  docs.width = 400; draw();
  send("on_pinch", { delta: 1.5, ...at(200, 400) });
  assert.equal(percent(), "44%");
  docs.width = 1600;
  assert.equal(percent(), "69%", "all of it, above the bar");
});

test("the second half of a double click on a doc's image doesn't close it", async () => {
  const { docs, send, at } = await enlarged({ width: 2000, height: 200 });
  send("on_mouse_down", { click_count: 2, ...at(500, 20) }); send("on_mouse_up", { click_count: 2, ...at(500, 20) });
  assert.ok(docs.zoomed);
});

test("zooming with the button down goes on from the new zoom, and isn't a click", async () => {
  const { docs, send, at, click: press, percent } = await enlarged();
  await press(500, 400);
  send("on_mouse_down", { click_count: 1, ...at(500, 400) });
  send("on_pinch", { delta: 0.5, ...at(500, 400) });
  const x = docs.zoomed.view.x;
  send("on_window_mouse_move", { pressed_button: "left", ...at(494, 400) });
  send("on_mouse_up", { click_count: 1, ...at(494, 400) });
  assert.deepEqual([percent(), docs.zoomed.view.x], ["150%", x - 6]);
});

test("Herdr's own zoom shifts neither the point zoomed at nor how far a scroll moves", async () => {
  const { docs, send, at } = await enlarged();
  host.state.settings = { ...host.state.settings, zoom: 1.5 };
  const under = (x, y) => { const v = docs.zoomed.shown(); return [(x - v.x) / v.scale, (y - v.y) / v.scale].map(Math.round); };
  const before = under(300, 300);
  send("on_pinch", { delta: 5, ...at(450, 450) });
  assert.deepEqual(under(300, 300), before);
  const { x, y } = docs.zoomed.view;
  send("on_scroll_wheel", { delta: { x: 30, y: -90 }, modifiers: {}, ...at(450, 450) });
  assert.deepEqual([docs.zoomed.view.x, docs.zoomed.view.y], [x + 20, y - 60]);
});

test("the wheel zooms at the pointer, and a press on the bar never reaches the image", async () => {
  const { docs, draw, send, at } = await enlarged();
  const under = () => { const v = docs.zoomed.shown(); return Math.round((300 - v.x) / v.scale); }, before = under();
  send("on_scroll_wheel", { delta: { x: 0, y: 60 }, delta_lines: { x: 0, y: 30 }, modifiers: {}, ...at(300, 400) });
  for (let i = 0; i < 400; i++) await null;
  await settle();
  assert.equal(under(), before);
  for (const id of ["zoomed-bar", "zoomed-close"]) {
    let stopped = 0;
    const { on_mouse_down: down, on_mouse_up: up } = find(draw(), id).handlers;
    down({}, { stop_propagation() { stopped++; } }); up({}, { stop_propagation() { stopped++; } });
    assert.equal(stopped, 2);
  }
});

test("a mouse wheel zooms, a trackpad moves the image, and with Ctrl it zooms", async () => {
  const { docs, cx, send, at, percent } = await enlarged();
  send("on_scroll_wheel", { delta: { x: 0, y: 60 }, delta_lines: { x: 0, y: 30 }, modifiers: {}, ...at(500, 400) });
  for (let i = 0; i < 400; i++) await null;
  await settle();
  assert.equal(percent(), "389%");
  const y = docs.zoomed.view.y;
  send("on_scroll_wheel", { delta: { x: 0, y: 25 }, modifiers: {}, ...at(500, 400) });
  assert.equal(docs.zoomed.view.y, y + 25);
  send("on_scroll_wheel", { delta: { x: 0, y: -9999 }, modifiers: { control: true }, ...at(500, 400) });
  assert.equal(percent(), "48%");

  docs.key({ key: "escape" }, cx);
  assert.equal(docs.zoomed, null);
});

const WORDY = { "long.md": `# Long one\n\nVerdict: good, a needle here\n\n## Needles\n\nOne needle and two **needle**s.\n\n${"filler line\n\n".repeat(40)}\nThe last needle.\n`, "other.md": "# Other\n\nNo match.\n" };
// The doc open with the find bar up and `words` typed in it.
async function finding(words, files = WORDY) {
  const opened = await open(files), { docs, draw, cx } = opened;
  click(find(draw(), `doc-${key("long.md")}`), cx);
  click(find(draw(), "find-open"), cx);
  docs.search.input.set_value(words);
  docs.search.input.listeners.change({}, cx);
  return opened;
}
const counted = (draw) => text(find(draw(), "find-count"));
const press = (draw, keystroke, cx) => find(draw(), "docs").handlers.on_key_down({ keystroke, key: keystroke.split("-").at(-1) }, cx);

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

test("find's place keeps the width of its widest, so the box beside it holds still past 99 matches", async () => {
  const { docs, draw } = await finding("needle"), few = style(find(draw(), "find-count"), "min_w"), [hit] = docs.search.hits;
  docs.hits = () => Array.from({ length: 1204 }, () => hit);

  const place = find(draw(), "find-count");
  assert.equal(text(place), "1 of 1,204");
  assert.ok(style(place, "min_w") > few + 20, "room for 1,204 of 1,204");
});

test("find has its count between its arrows and its close, with room kept for it before a word is typed", async () => {
  const { docs, draw } = await finding("needle");
  const row = () => { const all = kids(kids(find(draw(), "find-bar")).at(-1)); return [all.map((el) => el.elementId ?? null), style(all[2], "min_w")]; }, was = row();
  assert.deepEqual(was[0], ["find-prev", "find-next", "find-count", null, "find-close"]);
  docs.search.words = ""; docs.search.hits = []; draw();
  assert.deepEqual([counted(draw), row()], ["0 of 0", was]);
});

test("find tints every match and the current one more strongly", async () => {
  const { draw } = await finding("needle");
  const tints = findAll(draw(), (n) => n.calls?.some(([name]) => name === "highlight_range")).flatMap((n) => n.calls.filter(([name]) => name === "highlight_range").map(([, args]) => args[2]));

  assert.equal(tints.length, 5);
  assert.equal(new Set(tints).size, 2);
  assert.equal(tints.filter((c) => c === tints[0]).length, 1);
});

test("find says when there is nothing, and its arrows then do nothing", async () => {
  const { draw, cx } = await finding("haystack");

  assert.equal(counted(draw), "No results");
  click(find(draw(), "find-next"), cx);
  assert.equal(counted(draw), "No results");
});

test("a match off screen is scrolled to, and one on screen stays put", async () => {
  const { docs, draw, cx } = await finding("needle");
  const doc = docs.doc(), scroll = docs.scrolls.get(doc.key);
  draw();
  doc.blocks.forEach((b, i) => docs.heights.set(`${doc.key}|${i + 1}`, b.kind === "h2" ? 60 : 2000));
  docs.heights.set(`${doc.key}|0`, 150);
  scroll.content = 2300;
  scroll.scrolledTo = [];

  docs.search.input.listeners.submit({}, cx); draw();
  assert.deepEqual(scroll.scrolledTo, []);

  docs.search.input.listeners.submit({ shift: true }, cx);
  docs.search.input.listeners.submit({ shift: true }, cx);
  const anchor = find(draw(), "scroll-anchor"), end = docs.tops(doc).at(-1) + docs.after(doc);
  assert.equal(scroll.scrolledTo.length, 1);
  const at = docs.place(doc, docs.hits(doc).at(-1)), top = style(anchor, "top");
  assert.ok(at > top && at < top + style(anchor, "h") && top + style(anchor, "h") <= end, "the last match's place, not past the end");
});

test("Ctrl+F opens find, Escape closes it and gives the page the keyboard back", async () => {
  const { draw, cx } = await open(WORDY);
  click(find(draw(), `doc-${key("long.md")}`), cx);

  press(draw, "ctrl-f", cx);
  assert.ok(find(draw(), "find-bar"));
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

test("a save while finding keeps the match being read", async () => {
  const files = { ...WORDY };
  const { docs, draw, cx } = await finding("needle", files);
  docs.search.input.listeners.submit({ shift: true }, cx);
  assert.equal(counted(draw), "5 of 5");

  files["long.md"] = files["long.md"].replace("## Needles", "A new needle.\n\n## Needles");
  await docs.load(cx);

  assert.equal(counted(draw), "6 of 6");
});

// Finds `needle` in a doc, steps on to the second match, saves the doc as `after`, and says
// which match is current then.
async function savedWhileFinding(before, after) {
  const files = { "long.md": before };
  const { docs, draw, cx } = await finding("needle", files);
  docs.search.input.listeners.submit({}, cx);
  assert.match(counted(draw), /^2 of/);
  files["long.md"] = after;
  await docs.load(cx);
  return counted(draw);
}

test("a save that changes another line near the match keeps it", async () => {
  const list = "# L\n\n- one needle\n- two needle\n- three needle\n";
  assert.equal(await savedWhileFinding(list, list.replace("three needle", "three needle, done")), "2 of 3");
});

test("a save keeps the match when two headings read the same", async () => {
  const doc = "# L\n\n## Needle\n\nx\n\n## Needle\n\ny\n";
  assert.equal(await savedWhileFinding(doc, `${doc}more\n`), "2 of 2");
});

test("a save that adds a match above keeps the second of two lines that read the same", async () => {
  const doc = "# L\n\n## Needle\n\nx\n\n## Needle\n\ny\n";
  assert.equal(await savedWhileFinding(doc, doc.replace("# L\n", "# L\n\nA new needle.\n")), "3 of 3");
});

test("a match found stays in the middle when the pane is resized", async () => {
  const { docs, draw, cx } = await finding("needle"), doc = docs.doc();
  for (let i = 0; i <= doc.blocks.length; i++) docs.heights.set(`${doc.key}|${i}`, 900);
  docs.reveal(doc, docs.hits(doc)[1], cx); draw();
  find(draw(), "docs").handlers.on_size_change({ width: 1900, height: 900 }, cx);
  assert.equal(docs.held.hit, docs.hits(doc)[1]);
  assert.ok(find(draw(), "scroll-anchor"));
});

// A doc whose first text runs from 500 to 700, read from 450 in a view 300 tall, so a third of
// the way down is 550, a quarter into that text.
async function midway() {
  const files = { "a.md": "# A\n\n![](a.png)\n\nOne.\n\nTwo.\n", "b.md": "# B\n\nText.\n" };
  const { docs, draw, cx } = await open(files, here);
  docs.show(key("a.md"), cx);
  const doc = docs.doc(), scroll = docs.scrolls.get(doc.key);
  const measure = (i, height) => find(draw(), `piece-${doc.key}|${i}`).handlers.on_size_change({ width: 900, height }, cx);
  const resize = (width) => find(draw(), "docs").handlers.on_size_change({ width, height: 900 }, cx);
  const anchor = () => { const el = find(draw(), "scroll-anchor"); return el && [style(el, "top"), style(el, "h")]; };
  [100, 400, 200, 1000].forEach((height, i) => measure(i, height));
  scroll.viewport = 300; scroll.y = 450; draw(); docs.pieces.movedAt = 0; // It has held still for a while.
  return { files, docs, draw, cx, doc, scroll, measure, resize, anchor };
}

test("a resized pane keeps the text being read where it was, through a whole drag", async () => {
  const { doc, scroll, measure, resize, anchor } = await midway();
  resize(1200); measure(1, 600);
  assert.deepEqual([anchor(), scroll.scrolledTo], [[650, 300], [0]]);
  anchor();
  assert.equal(scroll.scrolledTo.length, 1, "it scrolls once for each change, not with every draw");
  resize(1000); measure(1, 100); anchor();
  scroll.y = 0; // So little is left above that the page is at its top.
  resize(1300); measure(1, 800);
  assert.deepEqual(anchor(), [850, 300]);
});

test("a doc at its top stays there when the pane is resized", async () => {
  const { scroll, measure, resize, anchor } = await midway();
  scroll.y = 0;
  resize(1200); measure(1, 600);
  assert.deepEqual([anchor(), scroll.scrolledTo], [null, []]);
});

test("scrolling, another doc, a save or a second with its pictures in ends a resize's hold on the text", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const ends = {
    scrolling: ({ draw, doc, cx, scroll }) => { scroll.y = 650; find(draw(), `scroll-${doc.key}`).handlers.on_scroll_wheel({}, cx); }, // Once it has got there.
    "another doc": ({ docs, cx }) => { docs.show(key("b.md"), cx); docs.show(key("a.md"), cx); },
    // What was saved holds the place too, for a second, while it's measured.
    "a save": async ({ files, docs, cx, draw }) => { files["a.md"] = "# A\n\nShort.\n"; await docs.load(cx); draw(); draw(); for (const image of docs.images.values()) image.loading = false; t.mock.timers.tick(1001); },
    "a second": ({ docs }) => { for (const image of docs.images.values()) image.loading = false; t.mock.timers.tick(1001); },
  };
  for (const [how, end] of Object.entries(ends)) {
    const page = await midway();
    page.resize(1200); page.measure(1, 600);
    assert.ok(page.anchor(), how);
    await end(page); page.measure(1, 700);
    assert.equal(page.anchor(), null, how);
  }
});

test("a jump lands where it was going when a picture above loads late, and lets go once it's in", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const { docs, draw, doc, cx, measure, resize, anchor } = await midway();
  resize(1200);
  let load;
  docs.images.clear();
  docs.imageOf(doc.blocks[0], doc, { ...cx, spawn: (run) => { load = () => run(cx); } });
  docs.jump(doc, 1, { ...cx, spawn() {} });
  measure(1, 600);
  assert.deepEqual(anchor(), [700, 300], "at the piece it went to, not the text a resize was holding");
  t.mock.timers.tick(5000);
  await load(); measure(1, 800);
  assert.deepEqual(anchor(), [900, 300], "however long the picture took");
  t.mock.timers.tick(1001); measure(1, 900);
  assert.equal(anchor(), null);

  docs.images.set(`${doc.key}|a.png`, { hash: doc.hash, loading: true });
  docs.jump(doc, 1, { ...cx, spawn() {} });
  find(draw(), `scroll-${doc.key}`).handlers.on_scroll_wheel({}, cx); measure(1, 700);
  assert.equal(anchor(), null, "scrolling lets go at once");
});

test("a page's scroll bar has the id of what it scrolls, or a drag of it does nothing", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# A\n\nText.\n" }, here), bars = () => findAll(draw(), (n) => n.kind === "scrollbar").map((n) => n.arg);
  assert.deepEqual(bars(), ["docs-list"]); assert.ok(find(draw(), "docs-list"));
  docs.show(key("a.md"), cx);
  assert.deepEqual(bars(), [`scroll-${key("a.md")}`]); assert.ok(find(draw(), `scroll-${key("a.md")}`));
});

test("a jump keeps the place it went to, and a drag of the scrollbar ends its wait for a slow picture", async (t) => {
  const { placeIn } = await loadMod("tc-docs/places.js");
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const page = async () => {
    const it = await midway(), tick = () => { t.mock.timers.tick(200); for (const fn of it.cx.ticks) fn(it.cx); };
    it.docs.heights.set(`${it.doc.key}|2`, 1000); it.scroll.content = 2700; it.docs.held = null;
    it.docs.images.set(`${it.doc.key}|a.png`, { hash: it.doc.hash, loading: true });
    it.docs.jump(it.doc, 2, { ...it.cx, spawn() {} }); it.scroll.y = 1500;
    for (let i = 0; i < 8; i++) tick();
    return { ...it, tick };
  };
  const waits = await page();
  assert.equal(waits.docs.held?.piece, 3, "still waiting on the picture");
  waits.scroll.y = 700; waits.tick();
  assert.equal(waits.docs.held, null);

  const stays = await page();
  for (const image of stays.docs.images.values()) image.loading = false;
  for (let i = 0; i < 3; i++) stays.tick();
  assert.equal(placeIn(stays.doc)?.piece, 3);
});

test("the width button, and a resize under an enlarged picture, keep the text in place too", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const button = await midway();
  button.docs.setWide(button.doc, true); button.measure(1, 600);
  assert.deepEqual(button.anchor(), [650, 300]);

  const { docs, measure, resize, anchor } = await midway();
  docs.openImage({ path: "docs-images/a.png", size: { width: 10, height: 10 } });
  resize(1200);
  t.mock.timers.tick(60000);
  docs.closeImage(); measure(1, 600);
  assert.deepEqual(anchor(), [650, 300]);
});

test("a save that edits the match's own line and adds one above keeps it", async () => {
  const doc = "# L\n\n## A\n\nneedle a\n\n## B\n\nneedle b\n";
  assert.equal(await savedWhileFinding(doc, doc.replace("## A", "intro\n\n## A").replace("needle b", "needle b!")), "2 of 2");
});

test("another doc doesn't keep the last one's scroll anchor, and its first match off screen comes first", async () => {
  const { docs, draw, cx } = await finding("needle", { "long.md": `# L\n\n${"filler\n\n".repeat(50)}needle\n`, "b.md": "# B\n\nfill\n\n## x\n\nneedle one\n\n## y\n\nneedle two\n" });
  for (let i = 0; i <= docs.doc().blocks.length; i++) docs.heights.set(`${docs.doc().key}|${i}`, 200);
  docs.reveal(docs.doc(), docs.hits(docs.doc())[0], cx);
  assert.ok(find(draw(), "scroll-anchor"));

  docs.show(key("b.md"), cx);
  assert.equal(find(draw(), "scroll-anchor"), null);

  docs.doc().blocks.forEach((_b, i) => docs.heights.set(`${key("b.md")}|${i + 1}`, 900));
  docs.search.input.listeners.submit({}, cx);
  assert.equal(counted(draw), "1 of 2");
  docs.search.input.listeners.submit({}, cx);
  assert.equal(counted(draw), "2 of 2");
});

// The sidebar row in a window whose tabs act as Herdr's do, hearing one command at a time.
async function row(files) {
  const opened = await open(files, { props: ROW, focused: SESSION.focused, panes: [...SESSION.panes], spaces: [{ id: "s1", active: true, tabs: [{ id: "tab1", name: "1" }] }] });
  const tabs = host.state.spaces[0].tabs;
  let n = 1;
  const settleTabs = async () => {
    await settle(); await settle();
    for (const [command, args] of host.ran.splice(0)) {
      if (command === "tab.new") { tabs.push({ id: `tab${++n}`, name: args.name, args }); host.state.panes.push({ pane: `p${n}`, mod: args.mod, tab: `tab${n}` }); }
      if (command === "tab.close") tabs.splice(tabs.findIndex((tab) => tab.id === args.id), 1);
    }
  };
  return {
    ...opened, tabs,
    wait: async (name) => { host.command(`tc-docs.wait=${PLANS}/${name}`); await settleTabs(); },
    tick: async () => { for (const tick of opened.cx.ticks) tick(opened.cx); await settleTabs(); },
  };
}

test("one command Herdr refuses leaves the row hearing the ones after it", async () => {
  const w = await row(DOCS), { wait } = w;
  host.refuse = () => true;
  try { host.command(`tc-docs.read=${PLANS}/report.md`); await settle(); } finally { host.refuse = null; }
  await wait("report.md");
  assert.equal(unreadIn(w), 1);
});

test("a doc that asks opens no tab, and is one of those that need you", async () => {
  const w = await row({ "asks.md": DOCS["asks.md"] });
  await w.wait("asks.md"); await w.wait("asks.md"); await w.tick();
  assert.deepEqual([w.tabs.length, host.ran], [1, []]);
  assert.deepEqual(host.state.shared["tc.docs.needs"].map((doc) => doc.path), [`${PLANS}/asks.md`]);
  assert.equal(unreadIn(w), 0, "nor is it one to read");
});

test("a doc sent with nothing to answer opens no tab and is unread until it's read, whatever its verdict says", async () => {
  const files = { "done.md": "# All done\n\nVerdict: good, nothing for you\n\nText.\n", "report-nav.md": "# Report: nav\n\nThe menu works.\n" };
  const w = await row(files), count = () => unreadIn(w), status = (name) => statusOf(w, name);
  assert.equal(count(), 0, "saved and not sent, neither is news");
  await w.wait("done.md"); await w.wait("done.md"); await w.wait("report-nav.md"); await w.tick();
  assert.deepEqual([w.tabs.length, host.ran, count()], [1, [], 2]);

  host.state.props = null;
  const main = await page();
  assert.match(text(find(main.draw(), "docs-list")), /Worth reading2.*All done/s);
  main.docs.show(key("report-nav.md"), main.cx); pass(1, main); main.docs.show(null, main.cx);
  assert.equal(count(), 2, "a glance at one isn't reading it");
  main.docs.show(key("done.md"), main.cx); pass(31, main);
  assert.deepEqual([status("done.md"), count()], ["read", 1]);

  const again = () => w.docs.hear(`wait=${PLANS}/done.md`, w.cx); // The fake gives a command to one listener, now the page.
  await again();
  assert.equal(count(), 1, "sent again as it was read, it's no news");
  files["done.md"] += "\nMore.\n"; await w.docs.load(w.cx);
  assert.equal(count(), 1, "nor is a save nobody sent");
  await again();
  assert.equal(count(), 2);
});

test("docs sent together share a read of the list, and one sent during it gets another", async () => {
  const files = { ...DOCS }, w = await row(files), { exec } = host.state;
  let lists = 0, finish;
  host.state.exec = async (...args) => { lists++; await new Promise((resolve) => { finish = resolve; }); return exec(...args); };
  for (const name of ["asks.md", "report.md", "asks.md"]) host.command(`tc-docs.wait=${PLANS}/${name}`);
  await settle();
  assert.equal(lists, 1);
  files["new.md"] = "# New one\n\nVerdict: needs you: look.\n"; host.command(`tc-docs.wait=${PLANS}/new.md`);
  await settle(); finish(); await settle(); await settle(); finish(); await settle(); await settle();
  assert.deepEqual([lists, w.docs.named("new.md")?.title], [2, "New one"]);
});

// Three docs that ask, newest first, with the first one open.
const TRIO = { "one.md": "# One\n\nVerdict: needs you: pick one.\n\n## 1. Which?\n\n- **a. This.** Recommended: it fits.\n- **b. That.** It lasts.\n", "two.md": "# Two\n\nVerdict: needs you: pick two.\n", "three.md": "# Three\n\nVerdict: needs you: pick three.\n" };
async function stepping(files = TRIO, more = {}) {
  const p = await open(files, { ...here, ...more });
  p.docs.show(key("one.md"), p.cx);
  const pile = () => { if (!p.row.pile.open) p.row.pile.setOpen(true, p.cx); return p.docs.bar().pile.rows.map((one) => find(p.draw(), `pile-${one.key}`)); };
  return { ...p, next: () => find(p.draw(), "next-ask"), count: () => { const el = find(p.draw(), "pile-button"); return el && text(el); }, pile, names: () => p.docs.open.map((one) => one.slice(one.lastIndexOf("/") + 1)), title: () => p.docs.doc().title };
}
// The sessions that asked, as `askers` has them by doc: one that's `gone` has closed since.
async function asked(askers) {
  const agent = (name, status) => ({ address: name, name, state: "live", report: { app: "claude-code" }, cwd: "/w", status });
  const p = await stepping(TRIO, { terminals: [...Object.entries(askers).map(([, [name, status]]) => agent(name, status)), agent("other", "idle")] });
  const answers = host.state.shared["tc.docs.answers"];
  for (const [file, [name]] of Object.entries(askers)) answers[key(file)] = { ...answers[key(file)], from: { address: name, name } };
  host.state.terminals = host.state.terminals.filter((one) => one.status !== "gone");
  return p;
}

test("Next goes through the docs that need you from the oldest ask, in one tab, and Back returns", async () => {
  const p = await stepping();
  assert.equal(p.count(), "3");
  assert.deepEqual([text(p.next()), p.next().tip], ["Next", "Next: Three"], "the one open is the last to ask, so it goes round");
  const seen = [];
  for (let i = 0; i < 3; i++) { click(p.next(), p.cx); seen.push([p.title(), ...p.names()]); }
  assert.deepEqual(seen, [["Three", "three.md"], ["Two", "two.md"], ["One", "one.md"]]);
  p.docs.go("back", p.cx);
  assert.equal(p.title(), "Two");
  click(p.next(), { ...p.cx, spawn() {} });
  assert.equal(p.docs.entering.way, 1, "it comes from the right, as a link's page does");
});

test("one passed with Next comes round again after the rest, and its tooltip says so until it asks something new", async () => {
  const p = await stepping();
  click(p.next(), p.cx); click(p.next(), p.cx);
  assert.deepEqual([p.title(), p.next().tip], ["Two", "Next: One"], "it's simply the row under this one");
  click(p.next(), p.cx); assert.equal(p.next().tip, "Back to one you skipped: Three");
  p.docs.passed.set(key("three.md"), 1); // As if it asked again since.
  assert.equal(p.next().tip, "Next: Three");
});

test("agents that stopped come first, then those still working, then a doc whose agent has closed", async () => {
  const p = await asked({ "one.md": ["closed-one", "gone"], "two.md": ["busy-one", "working"], "three.md": ["stopped-one", "idle"] });
  const said = p.pile().map((row) => text(row).replace(/\d+:\d+[ap]m/, "T"));
  assert.deepEqual(said, ["Threestopped-oneis stopped, asked at T", "Twobusy-oneis still working, asked at T", "OneOpen nowclosed-onehas closed, asked at T"]);
  assert.match(text(find(p.draw(), "pile-list")), /3 docs need youStopped work first/);
  click(p.pile()[1], p.cx);
  assert.deepEqual([p.title(), p.names(), p.row.pile.open], ["Two", ["two.md"], false]);
});

test("while Herdr is starting no doc's agent has closed", async () => {
  const p = await asked({ "one.md": ["closed-one", "gone"] });
  assert.equal(p.docs.pile().find(({ doc }) => doc.title === "One").is, "closed");
  host.state.machines = [{ name: null, layout: "loading" }];
  assert.deepEqual(p.docs.bar().pile.rows.map(({ name, why }) => [name, why.replace(/\d+:\d+[ap]m/, "T")]), [[null, "Asked at T"], [null, "Asked at T"], [null, "Asked at T"]]);
});

test("rows in the open pile stay where they are as another doc asks, and only the count changes", async () => {
  const files = { ...TRIO }, p = await stepping(files);
  p.draw(); p.pile(); files["four.md"] = "# Four\n\nVerdict: needs you: pick four.\n"; await p.docs.load(p.cx);
  assert.equal(p.count(), "4"); assert.ok(!find(p.draw(), `pile-${key("four.md")}`));
  p.row.pile.setOpen(false, p.cx); p.draw(); p.pile(); assert.ok(find(p.draw(), `pile-${key("four.md")}`));
});

test("the count is there over a doc that asks nothing too, whose tab stays, and what's only to read is one press away", async () => {
  const p = await stepping({ ...TRIO, "good.md": "# Good\n\nVerdict: good, all of it.\n", "plain.md": "# Plain\n\nText.\n" });
  p.docs.show(key("plain.md"), p.cx);
  assert.equal(p.next().tip, "Next: One", "the open one that asks comes first");
  p.pile(); const read = find(p.draw(), "pile-reading");
  assert.equal(text(read), "2 more to read, nothing to answer".replace("2", String(p.docs.bar().pile.unread)));
  click(p.next(), p.cx); assert.deepEqual([p.title(), p.names()], ["One", ["one.md", "plain.md"]]);
  p.docs.query = "three"; p.pile(); click(find(p.draw(), "pile-reading"), p.cx); assert.deepEqual([p.docs.here(), p.docs.query], [null, ""], "the whole list");
});

test("with one doc left there's a count and nowhere to go, and with none there's neither", async () => {
  const p = await stepping({ "one.md": TRIO["one.md"] });
  assert.deepEqual([p.count(), p.next()], ["1", null]);
  p.docs.runCommand("done", p.cx);
  assert.deepEqual([p.count(), p.next()], [null, null]);
});

test("a narrow row leaves the count its number and says the rest in its tooltip, and a very narrow one leaves Next its arrow", async () => {
  const p = await stepping(); p.docs.width = 600;
  assert.deepEqual([p.count(), find(p.draw(), "pile-button").tip, text(p.next())], ["3", "3 docs need you", "Next"]);
  p.docs.width = 455; assert.deepEqual([p.count(), text(p.next()), p.next().tip], ["3", "", "Next: Three"]);
});

test("what was just sent has the way on beside it with where it goes, and says when no other doc needs you", async () => {
  const p = await stepping(), after = () => find(p.draw(), "next-after"), told = () => text(find(p.draw(), "answer-told"));
  p.docs.runCommand("answer=1a", p.cx);
  assert.equal(after(), null);
  const at = new Date(2026, 0, 1, 15, 40).getTime(), sent = (more) => { p.docs.answers.told = { key: p.docs.active, text: "Sent to nav", at, to: { name: "nav", address: "t2" }, turn: null, ...more }; };
  sent({ went: true }); p.docs.runCommand("done", p.cx);
  assert.deepEqual([told(), text(after())], ["Sent to nav at 3:40pm", "Next: Three"]);
  click(after(), p.cx); assert.equal(p.title(), "Three");
  for (const name of ["two.md", "three.md"]) { p.docs.show(key(name), p.cx); p.docs.runCommand("done", p.cx); }
  sent({ went: true });
  assert.deepEqual([told(), after()], ["Sent to nav at 3:40pm. No other doc needs you.", null]);
  sent(); assert.equal(told(), "Sent to nav at 3:40pm", "comments alone answer nothing");
});

test("one that asked days ago, or was marked done before you opened it, keeps its tab, and one you just answered doesn't", async () => {
  const p = await stepping(); p.docs.close(key("one.md"), p.cx);
  p.docs.doc(key("two.md")).at = Date.now() - 5 * 86400000; askedThen(p.docs);
  p.docs.show(key("two.md"), p.cx); click(p.next(), p.cx);
  assert.ok(p.names().includes("two.md"), "it isn't in the pile");
  p.docs.close(key("two.md"), p.cx); p.docs.show(key("one.md"), p.cx); p.docs.runCommand("done", p.cx); click(p.next(), p.cx);
  assert.ok(!p.names().includes("one.md"), "answered while it was open");
  p.docs.show(key("one.md"), p.cx); click(p.next(), p.cx);
  assert.ok(p.names().includes("one.md"), "opened again only to read");
  p.docs.show(key("three.md"), p.cx); p.docs.cameIn = undefined; p.docs.bar(); p.docs.runCommand("done", p.cx); p.docs.goNext(p.docs.doc(), p.docs.doc(key("one.md")), p.cx);
  assert.ok(!p.names().includes("three.md"), "back from a reload, then answered");
});

test("the pile reads Herdr's lists once however many docs are in it", async () => {
  const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`d${i}.md`, `# D${i}\n\nVerdict: needs you: pick ${i}.\n`])), p = await stepping({ ...TRIO, ...many });
  let reads = 0; const list = host.state.terminals;
  Object.defineProperty(host.state, "terminals", { configurable: true, get: () => { reads++; return list; } });
  try { assert.equal(p.docs.pile().length, 33); } finally { Object.defineProperty(host.state, "terminals", { configurable: true, writable: true, enumerable: true, value: list }); }
  assert.ok(reads < 5, `read ${reads} times`);
});

test("a doc left with words in it that haven't gone keeps its tab", async () => {
  const p = await stepping();
  p.docs.runCommand("answer=1a", p.cx);
  click(p.next(), p.cx);
  assert.deepEqual([p.title(), p.names()], ["Three", ["one.md", "three.md"]]);
  p.docs.runCommand("comment=open 0", p.cx); p.docs.comments.input.set_value("Not this one"); p.docs.comments.input.listeners.change?.({}, p.cx);
  click(p.next(), p.cx);
  assert.deepEqual(p.names(), ["one.md", "three.md", "two.md"]);
});

// Two tabs of the page, both open at once in a window whose tabs act as Herdr's do: only the shown one draws.
async function tabbed(files, tabs) {
  const opened = await open(files, { spaces: [{ id: "s1", active: true, tabs }], panes: tabs.map((tab, i) => ({ pane: `p${i + 1}`, mod: "tc-docs", name: "Docs", tab: tab.id })), focused: { tab: tabs[0].id, pane: "p1" } });
  const Docs = (await docsMod()).default, pages = tabs.map(() => { const page = new Docs(), cx = context(); page.asked = true; cx.notify = () => { page.asked = true; }; page.init(null, cx); page.width = 1400; return { page, cx }; });
  await settle();
  const names = () => tabs.map((tab) => tab.name);
  return {
    ...opened, tabs, names, pages,
    tick: (n = 1) => {
      for (; n; n--) pages.forEach(({ page, cx }, i) => {
        if (page.asked && host.state.focused.tab === tabs[i]?.id) { page.asked = false; page.render(cx); }
        page.nameOwnTab(cx);
        for (const [command, args] of host.ran.splice(0)) if (command === "tab.rename") { const tab = tabs.find((one) => one.id === args.id); tab.name = args.name; tab.named = true; }
      });
      return names();
    },
    front: (i) => { host.state.focused = { tab: tabs[i].id, pane: `p${i + 1}` }; pages[i].page.asked = true; },
  };
}

// Herdr takes no shared write, no handle and no request for another draw from inside a draw, which the stand-in for it allows.
function strict(page) {
  const render = page.render.bind(page), no = (what) => () => { throw new Error(`${what} in a draw`); };
  page.render = (cx) => {
    const { shared } = host.state, { notify } = cx, make = ScrollHandle.new;
    host.state.shared = new Proxy(shared, { set: (_all, key) => no(`${key} was shared`)() }); cx.notify = no("another draw was asked for"); ScrollHandle.new = no("a handle was made");
    try { return render(cx); } finally { host.state.shared = shared; cx.notify = notify; ScrollHandle.new = make; }
  };
}
// The old way round: heard in the draw, and done right after it.
function pressed(page, cx) {
  const { after } = cx.timer, soon = []; cx.timer.after = (ms, fn) => { if (!ms) soon.push(fn); };
  try { page.render(cx); soon.splice(0).forEach((fn) => fn(cx)); return page.render(cx); } finally { cx.timer.after = after; }
}

test("a press on a page's button does nothing in its draw that no draw may, whatever is open, and is never lost", async () => {
  for (const [why, before] of [
    ["the page's tab was behind an agent's", ({ page }) => { page.sayDoc(true); }],
    ["the page before it came from somewhere", ({ page }) => { page.from = { place: "beside", session: "p9" }; }],
    ["a doc was opened in another space", () => { localStorage.setItem("open", JSON.stringify([key("report.md")])); }],
    ["Find is open", ({ page }) => { page.search.open = true; }],
    ["a doc is open", ({ page, cx }) => { page.show(key("asks.md"), cx); }],
  ]) {
    const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }]), [{ page, cx }] = w.pages, { openPage } = await loadMod("../shared/docs-open.js");
    w.tick(4); await later(); before({ page, cx }); strict(page);
    openPage("home");
    assert.ok(find(pressed(page, cx), "page-home"), why);
    await later(); openPage("agents");
    assert.ok(find(pressed(page, cx), "page-agents"), `${why}, and a second press`);
    await later(); openPage("docs");
    pressed(page, cx); assert.equal(page.active, null, `${why}, and the list`);
  }
});

test("what was lit in the parts of Home that are kept isn't once you've been to another page", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }]), [{ page, cx }] = w.pages, { openPage } = await loadMod("../shared/docs-open.js");
  localStorage.setItem("commits", JSON.stringify({ days: { [new Date().toLocaleDateString("en-CA")]: { site: 3 } } }));
  page.home.data.reload(); w.tick(4); await later(); openPage("home"); pressed(page, cx);
  const { over } = page.home.views.views.get("commits").motion; over.add("commits-lit");
  await later(); openPage("activity"); pressed(page, cx);
  await later(); openPage("home"); pressed(page, cx);
  assert.equal(over.size, 0);
});

test("going on from a page in the middle of the slide, the row over it follows at once", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }]), [{ page, cx }] = w.pages, { openPage } = await loadMod("../shared/docs-open.js");
  w.tick(4); await later(); openPage("home"); pressed(page, cx);
  page.go("back", cx);
  assert.equal(host.state.shared["tc.docs.bar"].tab1.page, "docs");
});

test("a press on a page's button is one draw: the page is there in it, and the tab's name waits until the fill has slid over", async (t) => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }]), [{ page, cx }] = w.pages, { openPage } = await loadMod("../shared/docs-open.js"), now = Date.now;
  w.tick(4); await later();
  const told = []; cx.notify = () => told.push("draw"); host.ran = [];
  strict(page);
  openPage("home");
  assert.equal(host.state.shared["tc.docs.bar"].tab1.page, "home", "the row over the page says so with the press");
  assert.ok(find(page.render(cx), "page-home"));
  for (const tick of cx.ticks) tick(cx);
  assert.deepEqual([told, host.ran], [[], []], "nothing asks for another draw while it slides");
  // A second press meanwhile is heard as fast as the first.
  await later(); openPage("agents");
  assert.ok(find(page.render(cx), "page-agents"));
  try { Date.now = () => now() + 1000; for (const tick of cx.ticks) tick(cx); } finally { Date.now = now; }
  assert.deepEqual(host.ran.filter(([command]) => command === "tab.rename").map(([, { name }]) => name), ["Agents"]);
});

test("a page on half the window says what its row holds once it knows its tab, though nothing draws it again", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "1" }]), [{ page, cx }] = w.pages;
  host.state.panes.unshift({ pane: "p0", tab: "tab1" }); host.state.shared["tc.docs.bar"] = { tab1: { page: "docs", docs: [{ key: "gone.md" }] } };
  w.tick(6); cx.soon?.(cx);
  assert.equal(page.at, "tab1");
  assert.deepEqual(host.state.shared["tc.docs.bar"].tab1.docs, [], "not what the last page there said");
});

test("a tab says the page in it and never the doc, each page naming only its own", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }, { id: "tab2", name: "Docs", named: true }]);
  const [one, two] = w.pages;
  one.page.showPage("home", one.cx); two.page.showPage("activity", two.cx);
  assert.deepEqual(w.tick(4), ["Home", "Docs"], "one not seen yet says what it was opened as");
  two.page.render(two.cx); // Drawn a moment before its tab counts as shown, or on the way past it.
  assert.deepEqual(w.tick(4), ["Home", "Docs"]);
  w.front(1);
  assert.deepEqual(w.tick(4), ["Home", "Activity"]);
  two.page.show(key("report.md"), two.cx);
  assert.deepEqual(w.tick(), ["Home", "Docs"]);
  one.page.showPage("agents", one.cx);
  assert.deepEqual(w.tick(), ["Agents", "Docs"], "and one out of sight keeps to its own tab");
  w.tabs[0].name = "My reading";
  one.page.show(key("report.md"), one.cx);
  assert.deepEqual(w.tick(3), ["My reading", "Docs"], "a name someone gave it is theirs");
});

test("a page that took another's tab gives it back once its own is on screen", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }, { id: "tab2", name: "Docs", named: true }]);
  const [one, two] = w.pages;
  one.page.showPage("home", one.cx); two.page.showPage("activity", two.cx);
  w.tick(4); two.page.tab = "tab1";
  w.front(1);
  assert.deepEqual(w.tick(5), ["Home", "Activity"]);
  w.front(0);
  assert.deepEqual(w.tick(5), ["Home", "Activity"]);
});

test("a tab someone names after another page, or back to an earlier one, keeps that", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }]), [{ page, cx }] = w.pages;
  page.showPage("home", cx); assert.deepEqual(w.tick(5), ["Home"]);
  w.tabs[0].name = "Docs";
  assert.deepEqual(w.tick(3), ["Docs"]);
  w.tabs[0].name = "Home"; page.showPage("agents", cx); assert.deepEqual(w.tick(3), ["Agents"]);
  w.tabs[0].name = "Home";
  assert.deepEqual(w.tick(3), ["Home"]);
});

test("a page out of sight doesn't keep asking to be drawn, nor one on screen", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }, { id: "tab2", name: "Docs", named: true }]);
  w.tick(4);
  let asked = 0;
  for (const { cx } of w.pages) cx.notify = () => { asked++; };
  w.tick(20);
  assert.equal(asked, 0);
});

test("a tab of terminals keeps its name with the page beside them", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "1", named: false }]);
  host.state.panes.push({ pane: "p9", tab: "tab1", terminal: "t1" });
  w.pages[0].page.show(key("report.md"), w.pages[0].cx);
  assert.deepEqual(w.tick(4), ["1"]);
});

test("a name Herdr refuses is tried again, and another computer's tabs keep theirs while it's away", async () => {
  const w = await tabbed(DOCS, [{ id: "tab1", name: "Docs", named: true }]), [tab] = w.tabs, { nameTab } = await loadMod("../shared/docs-open.js"), named = () => host.state.shared["tc.docs.named"];
  host.state.shared["tc.docs.named"] = { "laptop/tab4": ["Far"], "gone": ["Closed"] };
  host.refuse = (command) => command === "tab.rename";
  assert.equal(nameTab(tab.id, "home"), true);
  assert.equal(named()[tab.id], undefined);
  host.refuse = null;
  for (const [layout, page, kept] of [["unavailable", "home", true], ["loading", "agents", true], ["ready", "activity", false]]) {
    host.state.machines = [{ name: null, layout: "ready" }, { name: "laptop", layout }];
    tab.name = named()[tab.id]?.[0] ?? "Docs";
    nameTab(tab.id, page);
    assert.equal("laptop/tab4" in named(), kept, layout);
  }
  assert.equal("gone" in named(), false);
  assert.equal(named()[tab.id][0], "Activity");
  host.state.machines = [];
});

const good = (files, name) => { files[name] = files[name].replace(/needs you: .*/, "good, that's settled"); };

test("what changed since a doc was read in one page is marked in another too", async () => {
  const files = { ...DOCS }, cx = context();
  const first = await open(files, here);
  first.docs.show(key("asks.md"), first.cx);
  pass(31, first);
  files["asks.md"] += "\nA new line.\n";

  globalThis.localStorage = storage(); host.state.props = null;
  const main = new (await docsMod()).default();
  main.init(null, cx); await settle(); await main.load(cx);
  main.width = 1400; main.show(key("asks.md"), cx);
  assert.ok(oneNew(main.render(cx)));
});

test("the page's pane is named Docs, unless the person named it", async () => {
  const { cx } = await open(DOCS, { ...here, panes: [{ pane: "p1", tab: "tab1", name: null }, { pane: "p2", mod: "tc-docs", tab: "tab1", name: null }, { pane: "p3", mod: "tc-docs", tab: "tab2", name: "Reading" }] });
  for (const tick of cx.ticks) tick(cx);
  assert.deepEqual(host.ran, [["pane.rename", { pane: "p2", name: "Docs" }]]);
});

test("tidying up never closes the doc being read, one that changed since, or one with no time kept yet", async () => {
  const files = { "a.md": "# A\n\na\n", "b.md": "# B\n\nb\n", "c.md": "# C\n\nc\n" };
  const { docs, cx } = await open(files, here);
  for (const name of ["a.md", "b.md", "c.md"]) docs.show(key(name), cx);
  const old = Date.now() - 9 * 86400000;
  localStorage.setItem("looked", JSON.stringify({ [key("b.md")]: old, [key("c.md")]: old }));

  files["b.md"] += "\nNew.\n";
  await docs.load(cx);
  assert.deepEqual(docs.open, [key("a.md"), key("b.md"), key("c.md")]);
});

test("an old doc that was only glanced at closes its tab after a day too", async () => {
  const { docs, cx } = await open(DOCS, here);
  host.state.shared["tc.docs"].since = Date.now() + 1000;
  docs.show(key("report.md"), cx); docs.show(null, cx);
  localStorage.setItem("looked", JSON.stringify({ [key("report.md")]: Date.now() - 3 * 86400000 }));
  await docs.load(cx);
  assert.deepEqual(docs.open, []);
});

test("searching lists what it found, best first, and one found by its text opens at the words", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# Apples\n\nVerdict: good, all picked.\n\nThe orchard gate is locked.\n", "b.md": "# Orchard plan\n\nTrees.\n" }, here);
  docs.query = "orchard";
  const list = text(find(draw(), "docs-list"));
  assert.ok(list.indexOf("Orchard plan") < list.indexOf("The orchard gate is locked."), list);
  assert.ok(!list.includes("Unread"));

  docs.query = "orchard gate";
  click(find(draw(), `doc-${key("a.md")}`), cx);
  assert.deepEqual([docs.active, docs.search.open, docs.search.words], [key("a.md"), true, "orchard gate"]);
  const doc = docs.doc(), scroll = docs.scrolls.get(doc.key);
  for (let i = 0; i <= doc.blocks.length; i++) docs.heights.set(`${doc.key}|${i}`, 2000);
  scroll.content = 4000;
  for (const tick of cx.ticks) tick(cx);
  assert.ok(docs.heldAt(doc, docs.held).top > 2000, "it goes to the words, wherever they are once the doc is measured");
  docs.show(null, cx); docs.query = "nowhere to be found";
  assert.ok(text(find(draw(), "docs-list")).includes('No docs match “nowhere to be found”'));
  click(find(draw(), "none-found"), cx);
  assert.equal(docs.query, "");
});

test("a doc read and left alone for a day closes its tab, with nothing saved meanwhile, and the list says when it was read", async () => {
  const page = await open(DOCS, here), { docs, draw, cx } = page;
  for (const name of ["report.md", "asks.md", "report.md"]) { docs.show(key(name), cx); pass(31, page); }
  docs.show(null, cx);
  const hours = (n) => localStorage.setItem("looked", JSON.stringify({ [key("report.md")]: Date.now() - n * 3600000, [key("asks.md")]: Date.now() - n * 3600000 }));
  const later = () => { docs.tidied = Date.now() - 3700000; docs.newDay(cx); };

  hours(23); later();
  assert.deepEqual(docs.open, [key("report.md"), key("asks.md")]);
  hours(25); docs.newDay(cx);
  assert.equal(docs.open.length, 2, "it looks once an hour");
  docs.active = key("report.md"); later();
  assert.equal(docs.open.length, 2, "never the one on screen");
  docs.active = null; later();
  assert.deepEqual(docs.open, [key("asks.md")], "one that needs you stays");
  assert.ok(!/Read \d/.test(text(find(draw(), `doc-${key("report.md")}`))), "the gray dot says it");
  assert.match(text(restOn(docs.cards, `doc-${key("report.md")}`, draw, cx)), /Read .*\d:\d\d[ap]m/, "and the card says when");
});

test("a row's card says when a doc was read only for the version that was on screen", async () => {
  const files = { ...DOCS }, page = await open(files, here), { docs, draw, cx } = page, said = () => { docs.cards.reset(); return /Read .*\d:\d\d[ap]m/.test(text(restOn(docs.cards, `doc-${key("report.md")}`, draw, cx))); };
  docs.show(key("report.md"), cx); pass(31, page); docs.show(null, cx);
  assert.ok(said());
  files["report.md"] += "\nMore.\n"; await docs.load(cx);
  assert.ok(!said(), "it has changed since");
  docs.markAll([`${PLANS}/report.md`], false);
  assert.equal(statusOf(page, "report.md"), "read");
  assert.ok(!said(), "a session marked it");
  docs.show(key("report.md"), cx); pass(31, page);
  files["report.md"] += "\nAnd more.\n"; await docs.load(cx);
  docs.markAll([`${PLANS}/report.md`], false); docs.reading(cx); docs.show(null, cx);
  assert.ok(!said(), "a session marked it while it was left open");
});

test("a doc read and left alone with a comment that hasn't gone keeps its tab", async () => {
  const page = await open(DOCS, here), { docs, cx } = page, one = { id: "c1", on: { text: "First line." }, text: "Which font?" };
  docs.show(key("report.md"), cx); pass(31, page); docs.show(null, cx);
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
  const exec = async () => ({ code: 0, stdout: Object.entries(DOCS).map(([name, body], i) => `${NOW - i * 1000} ${body.length} ${PLANS}/${name}`).reverse().join("\n"), stderr: "" });
  const { draw, cx } = await open(DOCS, { exec }), names = Object.keys(DOCS).map((name) => `${PLANS}/${name}`);
  const listed = () => host.state.shared["tc.docs.list"];
  assert.deepEqual(listed().map((d) => d.path), names);
  assert.ok(listed().every((d) => d.title && d.at > 0));

  markDone(draw, key("asks.md"), cx);

  assert.deepEqual(listed().map((d) => d.path), names);
});

test("the sidebar hears which docs need you, newest first, and one marked done leaves at once", async () => {
  const files = { "later.md": "# A later question\n\nVerdict: needs you: yes or no.\n", ...DOCS };
  // The listing comes in any order, here oldest first.
  const exec = async () => ({ code: 0, stdout: Object.entries(files).map(([name, body], i) => `${NOW - i * 1000} ${body.length} ${PLANS}/${name}`).reverse().join("\n"), stderr: "" });
  const { draw, cx } = await open(files, { exec });
  const listed = () => host.state.shared["tc.docs.needs"].map((d) => [d.title, d.ask]);
  assert.deepEqual(listed(), [["A later question", "Yes or no."], ["Pick a font", "Pick one of the two."]]);

  markDone(draw, key("later.md"), cx);

  assert.deepEqual(listed().map(([title]) => title), ["Pick a font"]);
});

test("a doc opened from the sidebar shows in a tab of its own", async () => {
  await open(DOCS, { props: ROW, ...SESSION });
  host.command(`tc-docs.read=${PLANS}/asks.md`);
  await settle();

  assert.equal(host.state.shared["tc.docs.open"].path, `${PLANS}/asks.md`);
  assert.deepEqual(host.ran, [["tab.new", { mod: "tc-docs", name: "Docs" }]]);
});

test("a heading's button copies the doc's title, the section and the path, then says so for a moment", async () => {
  const { docs, draw, cx } = await open();
  docs.show(key("asks.md"), cx);
  const at = docs.doc().blocks.findIndex((b) => b.text === "Two"), id = `${key("asks.md")}|${at + 1}`;
  let copied = null, wake;
  const copy = { ...cx, write_to_clipboard: (words) => { copied = words; }, sleep: () => new Promise((resolve) => { wake = resolve; }) };
  copy.spawn = (fn) => { fn(copy); };
  const button = () => find(draw(), `link-${id}`);

  assert.equal(button(), null, "nothing is laid out for a heading the pointer was never on");
  find(draw(), `heading-${id}`).handlers.on_hover(true, cx); laysOut(draw(), "Two", cx);
  assert.equal(style(button(), "opacity"), 1);
  find(draw(), `heading-${id}`).handlers.on_hover(false, cx);
  assert.equal(style(button(), "opacity"), 0, "it fades out in its place");
  find(draw(), `heading-${id}`).handlers.on_hover(true, cx);

  click(button(), copy);
  assert.equal(copied, `Pick a font, section "Two": ${PLANS}/asks.md`);
  assert.equal(button().tip, "Copied");
  wake(); await settle();
  assert.equal(button().tip, "Copy a link to this section");
});

test("a title's copy button follows its last letter, on whichever line Herdr puts it", async () => {
  const long = "What tc-docs/main.js does on 2026-12-21, now that the nav waits first", { docs, draw, cx } = await open({ "a.md": `# ${long}\n\nVerdict: good, done.\n\ntext\n` });
  docs.show(key("a.md"), cx);
  const button = () => find(draw(), `copy-title-${key("a.md")}`), line = () => { const carries = findAll(draw(), (n) => style(n, "whitespace_nowrap") !== undefined && find(n, `copy-title-${key("a.md")}`)); return text(kids(carries[0])[0]); };
  const drawn = findAll(draw(), (n) => text(n) === long && style(n, "selectable"));
  assert.equal(drawn.length, 1, "the words themselves can be selected"); assert.equal(button(), null, "until Herdr has said where they end");

  laysOut(draw(), long, cx); assert.equal(line(), long, "all on one line");
  laysOut(draw(), long, cx, (words) => (words.length > 41 ? 2 : 1)); assert.equal(line(), "now that the nav waits first");
  laysOut(draw(), long, cx, (words) => (words.length > 13 ? 2 : 1)); assert.equal(line(), long.slice(13), "broken inside a word, after its slash");
  laysOut(draw(), long, cx, (words) => (words.length > long.length - 5 ? 3 : words.length > 13 ? 2 : 1)); assert.equal(line(), "first", "one word alone on the third");
  docs.width -= 7; docs.draws?.clear?.();
  assert.equal(line(), "first", "a pane being dragged keeps the last place until the new one is known");
});

test("a title's copy button shows only under the pointer and while it says it copied, and a right click has the link too", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# Plan\n\nVerdict: good, done.\n\ntext\n", "b.md": "# Other\n\ntext\n" });
  let copied = null, wake;
  const copy = { ...cx, write_to_clipboard: (words) => { copied = words; }, sleep: () => new Promise((resolve) => { wake = resolve; }) }; copy.spawn = (fn) => { fn(copy); };
  docs.show(key("a.md"), cx); docs.pane = { x: 0, y: 0 }; docs.height = 900; laysOut(draw(), "Plan", cx);
  const row = () => find(draw(), `title-row-${key("a.md")}`), shows = () => style(find(draw(), `copy-title-${key("a.md")}`), "opacity");
  assert.equal(shows(), 0, "there from the start, unseen, so nothing moves as it comes");
  row().handlers.on_hover(true, cx); assert.equal(shows(), 1);
  click(find(draw(), `copy-title-${key("a.md")}`), copy); row().handlers.on_hover(false, cx);
  assert.deepEqual([shows(), /Plan/.test(copied)], [1, true], "up while it says so");
  wake(); await new Promise((resolve) => setImmediate(resolve)); assert.equal(shows(), 0);

  copied = null;
  row().handlers["on_mouse_down right"]({ position: { x: 90, y: 90 } }, cx); draw(); docs.pane = { x: 0, y: 0, width: 1400, height: 900 }; click(find(draw(), "row-link"), copy);
  assert.match(copied, /Plan/);

  row().handlers.on_hover(true, cx); docs.show(key("b.md"), cx); docs.show(key("a.md"), cx);
  assert.equal(shows(), 0, "not still up from the last look");
});

// The button by a selection, while it can be pressed: one on its way out is still drawn for a moment.
const quoted = (root, id = "copy-quote") => (find(root, "quote")?.handlers.on_hover ? find(root, id) : null);

test("the button by a selection goes with its words when an earlier one went from under the pointer", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# Plan\n\nVerdict: good, done.\n\nIt is quick.\n\nIt is small.\n" });
  let wake;
  const copy = { ...cx, write_to_clipboard() {}, sleep: () => new Promise((resolve) => { wake = resolve; }) };
  copy.spawn = (fn) => { fn(copy); };
  docs.show(key("a.md"), cx); docs.pane = { x: 0, y: 0 }; docs.height = 900; draw();
  const select = (piece, words) => docs.selects(docs.doc(), piece)(words && { text: words, position: { x: 200, y: 300 } }, cx), hover = () => find(draw(), "quote").handlers.on_hover(true, cx);
  const pressPage = () => find(draw(), "docs").handlers["on_mouse_down left"]({ position: { x: 5, y: 5 }, bounds: { x: 0, y: 0 } }, cx);
  select(2, "quick"); hover(); select(2, null); click(quoted(draw()), copy);
  // The next sweep starts while it says Copied and passes over it, and it goes with the pointer there, which Herdr doesn't say.
  pressPage(); hover(); wake(); await settle(); draw();
  select(3, "small"); assert.ok(quoted(draw()), "the new words have theirs");
  select(3, null); // A click in the sidebar, which this page doesn't hear.
  assert.equal(quoted(draw()), null);
});

test("the button by a selection fades out where it was, saying what it said, and can't be pressed on its way", async (t) => {
  const { docs, draw, cx } = await open({ "a.md": "# Plan\n\nVerdict: good, done.\n\nIt is quick.\n" });
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  let copied = 0, wake;
  const copy = { ...cx, write_to_clipboard() { copied++; }, sleep: () => new Promise((resolve) => { wake = resolve; }) };
  copy.spawn = (fn) => { fn(copy); };
  docs.show(key("a.md"), cx); docs.pane = { x: 0, y: 0 }; docs.height = 900; draw();
  const waits = keeps(cx), select = (words) => docs.selects(docs.doc(), 2)(words && { text: words, position: { x: 200, y: 300 } }, cx), seen = () => style(find(draw(), "quote-in"), "opacity");
  select("quick"); assert.equal(seen(), 0, "a step away first, so it comes in"); runs(waits, draw, cx); assert.equal(seen(), 1);
  const at = style(find(draw(), "quote"), "top");
  find(draw(), "quote").handlers.on_hover(true, cx); select(null); click(quoted(draw()), copy); assert.equal(seen(), 1);
  wake(); await settle();
  assert.deepEqual([seen(), text(find(draw(), "copy-quote")), style(find(draw(), "quote"), "top")], [0, "Copied", at]);
  click(find(draw(), "copy-quote"), copy); assert.equal(copied, 1);
  t.mock.timers.tick(500); assert.equal(find(draw(), "quote"), null);
});

test("pressing the button by a selection copies it though the press clears it, and then says so", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# Plan\n\nVerdict: good, done.\n\n## Why\n\nIt is quick.\n\nIt is small.\n" });
  let copied = null, wake;
  const copy = { ...cx, write_to_clipboard: (words) => { copied = words; }, sleep: () => new Promise((resolve) => { wake = resolve; }) }, button = () => quoted(draw());
  copy.spawn = (fn) => { fn(copy); };
  docs.show(key("a.md"), cx); docs.pane = { x: 0, y: 0 }; docs.height = 900; draw();
  const at = docs.doc().blocks.findIndex((b) => b.text === "It is quick.") + 1, select = (piece, words) => docs.selects(docs.doc(), piece)(words && { text: words, position: { x: 200, y: 300 } }, cx);
  select(at, "quick"); select(at + 1, "It");
  find(draw(), "quote").handlers.on_hover(true, cx);
  select(at, null); select(at + 1, null); // As Herdr does on the press.
  click(button(), copy);
  assert.equal(copied, `"quick It" (${key("a.md")}, "Why")`);
  assert.equal(text(button()), "Copied");
  wake(); await settle();
  assert.equal(button(), null);
  select(at + 1, "small");
  click(button(), copy);
  assert.match(copied, /^"small" \(/, "the next selection starts afresh");
  select(at + 1, null);
  select(at, "quick"); find(draw(), "quote").handlers.on_hover(true, cx); find(draw(), "quote").handlers.on_hover(false, cx); select(at, null);
  assert.equal(button(), null, "a press elsewhere clears it");
});

test("the button by a selection knows where the pointer is and which selection was copied", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# Plan\n\nVerdict: good, done.\n\nIt is quick.\n" });
  const wakes = []; let copied = [];
  const copy = { ...cx, write_to_clipboard: (words) => { copied.push(words.split('"')[1]); }, sleep: () => new Promise((resolve) => { wakes.push(resolve); }) }, button = () => quoted(draw());
  copy.spawn = (fn) => { fn(copy); };
  docs.show(key("a.md"), cx); docs.pane = { x: 0, y: 0 }; docs.height = 900; draw();
  const select = (words, position = { x: 200, y: 300 }) => docs.selects(docs.doc(), 2)(words && { text: words, ...(position && { position }) }, cx);
  const hover = () => find(draw(), "quote").handlers.on_hover(true, cx), pressPage = () => find(draw(), "docs").handlers["on_mouse_down left"]({ position: { x: 5, y: 5 }, bounds: { x: 0, y: 0 } }, cx);

  // Scrolled away from under the pointer, which nothing reports, and then a click elsewhere.
  for (const steps of [[() => select(null), pressPage], [pressPage, () => select(null)]]) {
    select("quick"); hover(); steps.forEach((step) => step());
    assert.equal(button(), null, "no button without a selection");
  }
  const scroll = docs.scrolls.get(key("a.md")), offset = scroll.offset;
  select("quick"); hover(); scroll.offset = () => ({ x: 0, y: 2000 }); draw(); select(null); scroll.offset = offset;
  assert.equal(button(), null, "nor when the page never heard the press, like one on the find box");
  select("quick"); hover(); select("It is quick.", null); select(null);
  click(button(), copy);
  assert.deepEqual(copied, ["It is quick."], "select all with the pointer on the button");

  pressPage(); select("is");
  assert.equal(text(button()), "Copy with path", "these words aren't copied yet");
  click(button(), copy);
  assert.equal(text(button()), "Copied");
  wakes[0](); await settle();
  assert.equal(text(button()), "Copied", "for as long as the first one was");
  wakes[1](); await settle();
  assert.equal(text(button()), "Copy with path");
});

test("a doc's title, its row on the list and words selected in it each copy where they are", async () => {
  const { docs, draw, cx } = await open();
  let copied = null;
  const copy = { ...cx, write_to_clipboard: (words) => { copied = words; }, spawn() {} }, link = `Pick a font: ${PLANS}/asks.md`, row = key("report.md");
  assert.equal(find(draw(), `copy-row-doc-${row}`), null, "a row keeps its date until the pointer is on it");
  find(draw(), `doc-${row}`).handlers.on_hover(true, cx);
  click(find(draw(), `copy-row-doc-${row}`), copy);
  assert.equal(copied, `${docs.doc(row).title}: ${PLANS}/report.md`);

  docs.show(key("asks.md"), cx); laysOut(draw(), "Pick a font", cx);
  click(find(draw(), `copy-title-${key("asks.md")}`), copy);
  assert.equal(copied, link);
  assert.equal(find(draw(), `copy-title-${key("asks.md")}`).tip, "Copied");

  // Every part of the header and each heading hears a selection, or a sweep over it would leave it out.
  const heard = findAll(draw(), (n) => n.handlers?.on_selection_change).map((n) => text(n));
  for (const words of [docs.doc().title, docs.doc().verdict.label, docs.doc().verdict.text, ...docs.doc().blocks.filter((b) => b.kind === "h2").map((b) => b.text)]) assert.ok(heard.includes(words), words);
  assert.ok(heard.some((words) => words.startsWith("Updated ")));
  // A sweep over two pieces, the lower one heard first.
  docs.pane = { x: 0, y: 0 }; docs.height = 900;
  docs.selects(docs.doc(), 3)({ text: "second\nlines", position: { x: 200, y: 300 } }, cx);
  docs.selects(docs.doc(), 1)({ text: "first" }, cx);
  click(find(draw(), "copy-quote"), copy);
  assert.equal(copied, `"first second lines" (${key("asks.md")})`, "one line, with no section over them");
  docs.selects(docs.doc(), 3)(null, cx); docs.selects(docs.doc(), 1)(null, cx);
  assert.equal(quoted(draw()), null);
});

test("a red dot isn't a button and says nothing of its own, and goes blue or gray with one that is", async () => {
  const { draw, cx } = await open();
  const mark = () => find(draw(), `mark-${key("asks.md")}`);
  assert.equal(mark().tip, undefined);
  assert.equal(mark().handlers.on_click, undefined);
  hurry(cx); markDone(draw, key("asks.md"), cx); over(draw);
  assert.ok(mark().handlers.on_click);
});

// ---- code blocks

const NAV_SESSION = { address: "t7", name: "nav", state: "live", status: "idle", report: { app: "claude-code" }, cwd: "/work", created_ms: 1 };
const CODE = "# Nav\n\nVerdict: good, done.\n\nRun this:\n\n```bash\npnpm dev\n```\n\nPaste this into the `nav` session:\n\n```text\nRead the plan and build slice 2, then tell me before you change anything in the settings page at all.\n```\n";
const blockId = (docs, n) => `${docs.doc().key}|${docs.doc().blocks.map((b, i) => (b.kind === "code" ? i : -1)).filter((i) => i >= 0)[n] + 1}`;

test("every block of code copies without its fences, and says so for a moment", async () => {
  const { docs, draw, cx } = await open({ "a.md": CODE });
  let copied = null, wake;
  const copy = { ...cx, write_to_clipboard: (words) => { copied = words; }, sleep: () => new Promise((resolve) => { wake = resolve; }) };
  copy.spawn = (fn) => { fn(copy); };
  docs.show(key("a.md"), cx);
  const button = () => find(draw(), `copy-${blockId(docs, 0)}`);
  click(button(), copy);
  assert.equal(copied, "pnpm dev");
  assert.equal(button().tip, "Copied");
  assert.equal(style(findAll(button(), (n) => n.kind === "svg").at(-1), "text_color"), theme().finished, "on the icon, since the button's own color changes under the pointer");
  wake(); await settle();
  assert.equal(button().tip, "Copy");
});

test("a block the line above hands to a running session opens it, and others don't offer to", async () => {
  const { docs, draw, cx } = await open({ "a.md": CODE }, { terminals: [NAV_SESSION] });
  docs.show(key("a.md"), cx);
  assert.equal(find(draw(), `type-${blockId(docs, 0)}`), null);
  assert.equal(text(find(draw(), `type-${blockId(docs, 1)}`)), "Type into nav");
  host.state.terminals = [];
  assert.equal(find(draw(), `type-${blockId(docs, 1)}`), null, "its session has closed");
});

const saysIn = (node, words) => findAll(node, (n) => (n[RAW] ?? n).kind === "text_view" && !/^\s*`{3}/.test((n[RAW] ?? n).arg.text) && text(n) === words)[0];

test("a one-line step is a row with its words and one button, and longer code keeps its block", async () => {
  const say = "Go on the redesign, as the before and after shows it.", step = (code, fence = "```") => `# Nav\n\nVerdict: needs you: go.\n\nPaste this into the \`nav\` session:\n\n${fence}\n${code}\n\`\`\`\n`;
  const { docs, draw, cx } = await open({ "a.md": step(say), "b.md": step(`${say}\nThen stop.`), "c.md": step("and then more words ".repeat(20)), "d.md": "# Nav\n\nVerdict: good, done.\n\nThe setting:\n\n```\nfont = 14\n```\n" }, { terminals: [NAV_SESSION] });
  const at = (name) => find(draw(), `${name}-${blockId(docs, 0)}`);
  let copied = null;
  docs.show(key("a.md"), cx);
  assert.equal(text(at("type")), "Type into nav"); assert.ok(saysIn(draw(), say));
  assert.equal(at("copy").tip, "Copy"); assert.equal(text(at("copy")), "");
  click(at("copy"), { ...cx, write_to_clipboard: (what) => { copied = what; }, spawn: () => {} });
  assert.equal(copied, say);
  host.state.terminals = [];
  assert.equal(at("type"), null); assert.equal(text(at("copy")), "Copy", "with its session closed, Copy is the button");
  host.state.terminals = [NAV_SESSION];
  for (const file of ["b.md", "c.md", "d.md"]) { docs.show(key(file), cx); assert.ok(findAll(draw(), (n) => (n[RAW] ?? n).kind === "text_view" && (n[RAW] ?? n).arg.text.startsWith("```")).length, file); }
});

test("a step that's a command or a line for a file keeps the font of code, and words for a session don't", async () => {
  const mono = async (line, code) => {
    const { docs, draw, cx } = await open({ "a.md": `# Nav\n\nVerdict: needs you: go.\n\n${line}\n\n\`\`\`\n${code}\n\`\`\`\n` }, { terminals: [NAV_SESSION] });
    docs.show(key("a.md"), cx); const page = draw();
    assert.ok(saysIn(page, code) && !findAll(page, (n) => (n[RAW] ?? n).kind === "text_view" && (n[RAW] ?? n).arg.text.startsWith("```")).length, `${line} is a row`);
    return findAll(page, (n) => style(n, "font_family") === "Nordwand Mono" && saysIn(n, code)).length > 0;
  };
  assert.deepEqual([await mono("Run this:", "pnpm dev --port 3000"), await mono("Copy this into `~/.zshrc`:", "export A=1"), await mono("Paste this into the `nav` session:", "Go on."), await mono("Paste this into the `feat/nav` session:", "Go on.")], [true, true, false, false]);
});

test("a step's buttons sit beside its words, and beneath them only where they don't fit", async () => {
  const step = (words) => `# Nav\n\nVerdict: needs you: go.\n\nPaste this into the \`nav\` session:\n\n\`\`\`\n${words}\n\`\`\`\n`;
  for (const [width, words, beside] of [[330, "yes", true], [330, "Go on the redesign, as shown.", false], [900, "Go on the redesign, as shown.", true], [520, "words ".repeat(21).trim(), false], [900, "words ".repeat(21).trim(), true]]) {
    const { docs, draw, cx } = await open({ "a.md": step(words) }, { width, terminals: [NAV_SESSION] });
    docs.show(key("a.md"), cx);
    const button = `type-${blockId(docs, 0)}`, holds = findAll(draw(), (n) => find(n, button) && saysIn(n, words)).at(-1);
    assert.equal((holds[RAW] ?? holds).kind, beside ? "h_flex" : "v_flex", `${words} at ${width}`);
  }
});

test("a step for a session with a long name cuts the name short, not the row", async () => {
  const name = "a very long name that a session gave itself from its first words", terminals = [{ ...NAV_SESSION, name }];
  const { docs, draw, cx } = await open({ "a.md": `# Nav\n\nVerdict: needs you: go.\n\nPaste this into the \`${name}\` session:\n\n\`\`\`\nGo on.\n\`\`\`\n` }, { width: 330, terminals });
  docs.show(key("a.md"), cx);
  const button = find(draw(), `type-${blockId(docs, 0)}`), row = findAll(draw(), (n) => find(n, `type-${blockId(docs, 0)}`)).at(-2);
  assert.equal(text(button), `Type into ${name}`);
  assert.deepEqual([style(button, "flex_shrink"), style(button, "min_w"), style(row, "min_w")], [1, 0, 0]);
  assert.ok(findAll(button, (n) => (n[RAW] ?? n).calls.some(([call]) => call === "truncate")).length);
});

const codeDoc = (...blocks) => `# A\n\nVerdict: good, done.\n\n${blocks.map((block) => `The next:\n\n${block}\n`).join("\n")}`;
const kindOf = (el) => (el[RAW] ?? el).kind, isCode = (n) => kindOf(n) === "text_view" && /^\s*[`~]{3}/.test((n[RAW] ?? n).arg.text);

test("every block of code has one row over it, with its name at the left and its buttons at the right, and none beside the code", async () => {
  const lines = (n) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join("\n");
  const blocks = [["```\nfont = 14\n```", "Text"], ["```\none\ntwo\n```", "Text"], [`\`\`\`\n${lines(40)}\n\`\`\``, "Text"], ["```text\none\n```", "Text"], ["```toml\nfont = 14\n```", "toml"], ["```diff\n-a\n+b\n```", "diff"], ['```js title="src/nav.js"\nrun()\n```', "src/nav.js"], ["- A point:\n\n  ```\n  set in\n  ```", "Text"], ["```\nstill being", "Text"]];
  for (const width of [330, 900]) {
    const { docs, draw, cx } = await open({ "a.md": codeDoc(...blocks.map(([block]) => block)) }, { width });
    docs.show(key("a.md"), cx);
    const page = draw();
    for (const [n, [, name]] of blocks.entries()) {
      const id = blockId(docs, n), row = findAll(page, (el) => find(el, `name-${id}`) && find(el, `copy-${id}`)).at(-1);
      assert.equal(text(find(page, `name-${id}`)), name);
      assert.equal(style(row, "bg"), theme().hover, "the fill Herdr puts under the code");
      assert.equal(kindOf(row), "h_flex"); assert.equal(findAll(row, isCode).length, 0, `${name}'s code is under the row, not in it`);
      assert.equal(kindOf(findAll(page, (el) => find(el, `copy-${id}`) && findAll(el, isCode).length).at(-1)), "v_flex");
    }
  }
});

test("a block for a session has its button in the same row, first of the three, and a long name leaves the block's own", async () => {
  const code = `Read it.\n${"and then more words ".repeat(20)}`;
  for (const [name, file] of [["nav", ""], ["a very long name that a session gave itself", ""], ["a very long name that a session gave itself", "md src/customers/invoices/verification/notes-to-read.md"]]) {
    const { docs, draw, cx } = await open({ "a.md": `# A\n\nVerdict: good, done.\n\nPaste this into the \`${name}\` session:\n\n\`\`\`${file}\n${code}\n\`\`\`\n` }, { width: 330, terminals: [{ ...NAV_SESSION, name }] });
    docs.show(key("a.md"), cx);
    const page = draw(), id = blockId(docs, 0), row = findAll(page, (el) => find(el, `name-${id}`) && find(el, `type-${id}`)).at(-1);
    assert.deepEqual(kids(row).map((el) => (el[RAW] ?? el).elementId), ["name", "type", "wrap", "copy"].map((part) => `${part}-${id}`));
    assert.ok(style(find(page, `name-${id}`), "min_w") > 20);
    if (file) assert.deepEqual([find(page, `name-${id}`).tip, text(find(page, `name-${id}`))], [file.slice(3), "…/notes-to-read.md"], "without its folders, and whole in a tooltip");
    assert.equal(style(find(page, `type-${id}`), "flex_shrink"), 1);
  }
});

test("a file's name too long for its row is whole in a tooltip, and one that fits has none", async () => {
  const long = "src/customers/invoices/verification/email-banner-with-a-retry.test.tsx";
  const { docs, draw, cx } = await open({ "a.md": codeDoc(`\`\`\`tsx ${long}\nrun()\n\`\`\``, "```js nav.js\nrun()\n```") }, { width: 330 });
  docs.show(key("a.md"), cx);
  assert.deepEqual([0, 1].map((n) => find(draw(), `name-${blockId(docs, n)}`).tip ?? null), [long, null]);
});

test("words wrap and code scrolls until its button is pressed, and each stays as it was set after a reload", async () => {
  const long = "a word and another ".repeat(12).trim(), blocks = [`\`\`\`\n${long}\n\`\`\``, `\`\`\`md\n${long}\n\`\`\``, `\`\`\`js\n${long}\n\`\`\``, "```js\nshort()\n```"];
  const { docs, draw, cx } = await open({ "a.md": codeDoc(...blocks) }, { width: 640 });
  docs.show(key("a.md"), cx);
  const now = { docs, draw, cx }, wrap = (n, page = now) => find(page.draw(), `wrap-${blockId(page.docs, n)}`), scrolls = (page = now) => [0, 1, 2, 3].map((n) => Boolean(find(page.draw(), `code-${blockId(page.docs, n)}`)));
  assert.deepEqual(scrolls(), [false, false, true, false]);
  assert.equal(wrap(3), null, "nothing in it is too long");
  assert.deepEqual([wrap(0).tip, wrap(2).tip], ["Don't wrap long lines", "Wrap long lines"]);
  click(wrap(0), cx); click(wrap(2), cx);
  assert.deepEqual(scrolls(), [true, false, false, false]);
  const again = await page(640);
  again.docs.show(key("a.md"), again.cx);
  assert.deepEqual(scrolls(again), [true, false, false, false]);
  click(wrap(0, again), again.cx); click(wrap(2, again), again.cx);
  assert.deepEqual(scrolls(again), [false, false, true, false]);
});

test("find shows a match far along a line of code that scrolls, and leaves other blocks where they are", async () => {
  const { docs, draw, cx } = await open({ "a.md": codeDoc(`\`\`\`js nav.js\nshort()\n${"call(); ".repeat(40)}needle()\n\`\`\``, `\`\`\`js\n${"call(); ".repeat(40)}\n\`\`\``) }, { width: 640 });
  docs.show(key("a.md"), cx);
  const area = (n) => find(draw(), `code-${blockId(docs, n)}`), tracks = (n) => style(area(n), "track_scroll") ?? null, asked = [];
  assert.deepEqual([tracks(0), tracks(1)], [null, null]);
  docs.sideways.scroll_to_item = (at) => asked.push(at);
  docs.openFind(); docs.look("needle", cx);
  assert.deepEqual([tracks(0), tracks(1), asked], [docs.sideways, null, [1]]);
  const spot = kids(area(0))[1], from = style(spot, "left"), to = from + style(spot, "w"), at = 13 + 320 * docs.code.char;
  assert.ok(from < at && from > at - 100 && to > at + 6 * docs.code.char, `${from} to ${to} holds ${at}`);
  assert.ok(to <= style(kids(area(0))[0], "w") - 1, "and it ends with the code, which it would stretch");
});

test("a block set not to wrap before code stopped wrapping by itself still doesn't, and code set so can wrap", async () => {
  const long = "a word and another ".repeat(12).trim();
  const { docs, draw, cx } = await open({ "a.md": codeDoc(`\`\`\`\n${long}\n\`\`\``, `\`\`\`js\n${long}\n\`\`\``) }, { width: 640 });
  docs.show(key("a.md"), cx);
  const { codeOf } = await import("../../shared/markdown.js"), blocks = docs.doc().blocks.filter((b) => b.kind === "code");
  globalThis.localStorage.setItem("unwrapped", JSON.stringify(blocks.map((b) => `${docs.doc().key}|${codeOf(b).id}`)));
  const again = await page(640), scrolls = () => [0, 1].map((n) => Boolean(find(again.draw(), `code-${blockId(again.docs, n)}`)));
  again.docs.show(key("a.md"), again.cx);
  assert.deepEqual(scrolls(), [true, true]);
  click(find(again.draw(), `wrap-${blockId(again.docs, 1)}`), again.cx);
  assert.deepEqual(scrolls(), [true, false]);
});

// ---- the one thing a doc asks for

const STEP = "# Two commits\n\nVerdict: needs you: say yes.\n\nType `yes` in the `nav` session.\n";

test("the Send bar is drawn in place of the page, and goes without an error", async () => {
  const { dress, lookOf } = await loadMod("../shared/look.js"), { docs, draw, cx } = await open(DOCS, { props: { part: "send", to: { name: "nav", address: "t7" }, said: "“yes”", overlay: "o1" }, terminals: [NAV_SESSION] });
  assert.equal(style(find(draw(), "send-bar"), "border_color"), lookOf(dress(theme())).line, "in the look the rest of Docs has");
  assert.match(text(draw()), /Typed “yes” into.*nav.*Send/);
  docs.close(cx);
});

test("a step in a block of code has its Copy there, and a question is answered on its choices once its doc is open", async () => {
  const body = "# Nav\n\nVerdict: needs you: start it.\n\nPaste this into the `nav` session:\n\n```text\nRead it.\n```\n";
  const { docs, draw, cx } = await open({ "a.md": body, "b.md": "# Menu\n\nVerdict: needs you: pick.\n\n## 20. Which?\n\n- **a. The list.** Recommended: quick.\n- **b. The grid.** Nice.\n" }, { terminals: [NAV_SESSION] });
  docs.show(key("a.md"), cx);
  assert.equal(text(find(draw(), `act-${key("a.md")}`)), "Go to session");
  assert.equal(find(draw(), "copy-words"), null);
  assert.ok(find(draw(), `type-${blockId(docs, 0)}`));
  docs.show(key("b.md"), cx);
  assert.equal(find(draw(), `act-${key("b.md")}`), null);
});

test("a step for a running session is the solid button on its card and under its verdict", async () => {
  const { docs, draw, cx } = await open({ "a.md": STEP }, { terminals: [NAV_SESSION] }), id = `act-${key("a.md")}`;
  assert.equal(text(find(draw(), id)), "Go to session");
  docs.show(key("a.md"), cx);
  assert.equal(text(find(draw(), id)), "Go to session");
  assert.ok(find(draw(), "copy-words") && !find(draw(), "clear-it"), "its session clears it");
  host.state.terminals = [];
  assert.equal(text(find(draw(), id)), "Copy");
  assert.match(text(draw()), /nav has closed\./); assert.ok(find(draw(), "clear-it"));
  host.state.machines = [{ name: null, layout: "loading" }];
  assert.doesNotMatch(text(find(draw(), "top-card")), /has closed|Clear it/, "Herdr is only starting"); host.state.machines = [];
  host.state.terminals = [{ ...NAV_SESSION, address: "t1", name: "hq" }]; host.state.shared["tc.docs.answers"][key("a.md")].from = { address: "t1", name: "hq" };
  assert.match(text(find(draw(), "top-card")), /nav has closed\.$/, "the one that asked can still clear it"); assert.ok(!find(draw(), "clear-it"));
});

test("a command to run says why it has a button to clear it", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# A\n\nVerdict: needs you: start it.\n\nRun `pnpm dev`.\n" });
  docs.show(key("a.md"), cx);
  assert.match(text(find(draw(), "top-card")), /Clear itCan't tell which session asked\.$/);
});

test("a doc's card on Home has the button it has in Docs, and one question on HQ's board keeps Answer", async () => {
  const ONE = "# Menu\n\nVerdict: needs you: answer question 20.\n\n## 20. Which menu?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The grid.** Nicer.\n", LONG = `# Long\n\nVerdict: needs you: start it.\n\nPaste this into the \`nav\` session:\n\n\`\`\`text\n${"word ".repeat(500)}\n\`\`\`\n`;
  const { docs, draw, cx } = await open({ "a.md": STEP, "b.md": "# B\n\nVerdict: needs you: merge?\n", "c.md": ONE, "d.md": LONG }, { terminals: [NAV_SESSION], shared: { "tc.docs.answers": { [key("c.md")]: { from: { address: "t7", name: "nav" }, said: {} } } } });
  const { askOf, questionsIn } = await loadMod("tc-docs/questions.js"), named = (name) => docs.docs.find((doc) => doc.key === key(name));
  const item = (id, name, more) => ({ id, kind: "doc", title: askOf(named(name)), doc: id, at: Date.now(), path: named(name).path, ...more }), question = { kind: "question", number: "20", question: "20", asks: questionsIn(named("c.md"))[0].key };
  const items = [item("a", "a.md"), item("b", "b.md"), item("c", "c.md", question), item("board", "c.md", { ...question, onBoard: true }), item("d", "d.md")];
  host.state.shared["tc.home.needs"] = { at: Date.now(), open: items.length, older: 0, quiet: null, items };
  docs.show("home", cx);
  const label = (id) => text(find(draw(), `needs-${id}-go`));
  assert.deepEqual(items.map(({ id }) => label(id)), ["Go to session", "Open", "Send answer", "Answer", "Go to session"]);
  assert.match(text(find(draw(), "needs-a-card")), /Types “yes” in nav, unsent/);
  assert.match(text(find(draw(), "needs-c-card")), /Sends nav “A\. The list”/);
  assert.equal(find(draw(), "needs-d-go").tip.length, 301, "a long prompt's tooltip ends");
  click(find(draw(), "needs-b-go"), cx);
  assert.equal(docs.active, key("b.md"));
});

test("a card on Home sends nothing for a doc saved with another question since it was listed", async () => {
  const body = (id, title) => `# Menu\n\nVerdict: needs you: answer question ${id}.\n\n## ${id}. ${title}\n\n- **a. Yes.** Recommended: it's quicker.\n- **b. No.** Nicer.\n`, sent = [], files = { "a.md": body(20, "Which menu?") };
  const { docs, draw, cx } = await open(files, { terminals: [NAV_SESSION], hc: async (args) => { sent.push(args); return { code: 0, stdout: "", stderr: "" }; }, shared: { "tc.docs.answers": { [key("a.md")]: { from: { address: "t7", name: "nav" }, said: {} } } } });
  const { askOf, questionsIn } = await loadMod("tc-docs/questions.js"), [doc] = docs.docs, more = { at: Date.now(), path: doc.path };
  const items = [{ id: "q", kind: "question", number: "20", title: "Which menu?", question: "20", asks: questionsIn(doc)[0].key, ...more }, { id: "d", kind: "doc", title: askOf(doc), ...more }], label = (id) => text(find(draw(), `needs-${id}-go`));
  host.state.shared["tc.home.needs"] = { at: Date.now(), open: 2, older: 0, quiet: null, items };
  docs.show("home", cx);
  assert.deepEqual([label("q"), label("d")], ["Send answer", "Send answer"]);
  for (const [id, title] of [[20, "Push it to main?"], [21, "Which menu?"]]) {
    files["a.md"] = body(id, title); await docs.load(cx);
    assert.deepEqual([label("q"), label("d")], ["Answer", "Answer"], title);
    click(find(draw(), "needs-q-go"), cx); await settle(); await settle();
  }
  assert.deepEqual(sent, []);
});

test("a card on Home that recommends one answer never sends another its doc recommends since", async () => {
  const body = (a, b) => `# Menu\n\nVerdict: needs you: answer question 20.\n\n## 20. Which menu?\n\n- **a. The list.** ${a}It's quicker.\n- **b. The grid.** ${b}Nicer.\n`, files = { "a.md": body("Recommended: ", "") };
  const { docs, draw, cx } = await open(files, { terminals: [NAV_SESSION], shared: { "tc.docs.answers": { [key("a.md")]: { from: { address: "t7", name: "nav" }, said: {} } } } });
  const { questionsIn } = await loadMod("tc-docs/questions.js"), [doc] = docs.docs;
  host.state.shared["tc.home.needs"] = { at: Date.now(), open: 1, older: 0, quiet: null, items: [{ id: "q", kind: "question", number: "20", title: "Which menu?", question: "20", asks: questionsIn(doc)[0].key, pick: "The list", why: "It's quicker.", at: Date.now(), path: doc.path }] };
  docs.show("home", cx);
  const label = () => text(find(draw(), "needs-q-go"));
  assert.match(text(find(draw(), "needs-q-card")), /Recommended: The list\. It's quicker/);
  assert.equal(label(), "Send answer");
  // Where a short, narrow pane leaves the recommendation out, the button's own words say what goes.
  Object.assign(docs, { width: 500, height: 500 });
  assert.match(text(find(draw(), "needs-q-card")), /Sends nav “A\. The list”/);
  files["a.md"] = body("", "Recommended: "); await docs.load(cx);
  assert.equal(label(), "Answer");
});

test("Mark done on a card on Home leaves a doc that asks something else by then", async () => {
  const body = (ask) => `# Menu\n\nVerdict: needs you: ${ask}\n`, files = { "a.md": body("pick a `color`.") }, { docs, draw, cx } = await open(files, here);
  const { askOf } = await loadMod("tc-docs/questions.js"), [doc] = docs.docs, done = () => Boolean(host.state.shared["tc.docs"].done?.[doc.key]);
  host.state.shared["tc.home.needs"] = { at: Date.now(), open: 1, older: 0, quiet: null, items: [{ id: "d", kind: "doc", title: askOf(doc).replaceAll("`", ""), at: Date.now(), path: doc.path }] };
  docs.show("home", cx);
  find(draw(), "needs-d-lift").handlers.on_hover(true, cx);
  const press = async () => { host.ran.length = 0; click(find(draw(), "needs-d-done"), cx); await docs.hear(host.ran.at(-1)[0].replace("tc-docs.", ""), cx); };
  files["a.md"] = body("approve deleting the backups."); await press();
  assert.equal(done(), false);
  files["a.md"] = body("pick a `color`."); await press();
  assert.equal(done(), true);
});

test("a card says Sending… until its answer is out", async () => {
  let out;
  const { docs, draw, cx } = await open({ "a.md": "# Menu\n\nVerdict: needs you: pick.\n\n## 20. Which menu?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The grid.** Nicer.\n" }, { terminals: [NAV_SESSION], hc: () => new Promise((done) => { out = done; }), shared: { "tc.docs.answers": { [key("a.md")]: { from: { address: "t7", name: "nav" }, said: {} } } } });
  const button = () => text(find(draw(), `act-${key("a.md")}`));
  click(find(draw(), `act-${key("a.md")}`), cx); await settle();
  assert.equal(button(), "Sending…");
  out({ code: 0, stdout: "", stderr: "" }); await settle(); await settle();
  assert.notEqual(docs.answers.sending(docs.docs[0]), true);
});

test("a pane too narrow for both of a card's buttons has only the main one", async () => {
  const { docs, draw } = await open({ "a.md": STEP }, { terminals: [NAV_SESSION] });
  for (const doc of docs.docs) doc.at = Date.now();
  for (const [width, both] of [[234, false], [420, true]]) { docs.width = width; assert.deepEqual([Boolean(find(draw(), `act-${key("a.md")}`)), Boolean(find(draw(), `done-${key("a.md")}`))], [true, both], String(width)); }
});

test("one question's recommended answer goes out from its card, and a note says where", async () => {
  const sent = [], notes = [];
  const { draw, cx } = await open({ "a.md": "# Menu\n\nVerdict: needs you: pick one.\n\n## 20. Which menu?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The grid.** Nicer.\n" },
    { terminals: [NAV_SESSION], shared: { "tc.docs.answers": { [key("a.md")]: { from: { address: "t7", name: "nav" }, said: {} } } }, hc: async (args) => { sent.push(args); return { code: 0, stdout: "", stderr: "" }; }, notify: (note) => notes.push(note) });
  const button = find(draw(), `act-${key("a.md")}`);
  assert.equal(text(button), "Send answer");
  click(button, cx); await settle(); await settle();
  assert.deepEqual(sent.map(([verb, to, words]) => [verb, to, words.split("\n")[0]]), [["send", "t7", "20a"]]);
  assert.equal(notes[0].title, "Sent to nav");
});

test("a card's one-click answer sends nothing when what it was drawn from has changed, and opens its doc instead", async () => {
  const BODY = "# Menu\n\nVerdict: needs you: pick one.\n\n## 20. Which menu?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The grid.** Nicer.\n", KEY = key("a.md");
  const kept = (change) => { const all = host.state.shared["tc.docs.answers"]; host.state.shared["tc.docs.answers"] = { ...all, [KEY]: { ...all[KEY], ...change } }; };
  const q = async (docs) => (await loadMod("tc-docs/questions.js")).questionsIn(docs.docs.find((doc) => doc.key === KEY))[0].key;
  for (const [name, change] of Object.entries({
    "another page picked b": async (docs) => kept({ said: { [await q(docs)]: { pick: "b" } } }),
    "a note was written": async (docs) => kept({ said: { [await q(docs)]: { note: "Neither." } } }),
    "a note is still under the doc's older words": () => kept({ said: { old: { note: "Neither.", asked: { id: "20", title: "Which menu?" } } } }),
    "another session asks now": () => kept({ from: { address: "t8", name: "menu" } }),
    "its session closed": () => { host.state.terminals = []; },
    "the doc asks something else": async (docs, cx, files) => { files["a.md"] = BODY.replace("Which menu?", "Which menu goes?"); await docs.load(cx); },
  })) {
    const sent = [], notes = [], copied = [], files = { "a.md": BODY };
    const { docs, draw, cx } = await open(files, { terminals: [NAV_SESSION, { ...NAV_SESSION, address: "t8", name: "menu" }], shared: { "tc.docs.answers": { [KEY]: { from: { address: "t7", name: "nav" }, said: {} } } }, hc: async (args) => { sent.push(args); return { code: 0, stdout: "", stderr: "" }; }, notify: (note) => notes.push(note) });
    cx.write_to_clipboard = (words) => copied.push(words);
    const button = find(draw(), `act-${KEY}`);
    await change(docs, cx, files);
    click(button, cx); await settle(); await settle();
    assert.deepEqual([sent, notes, copied], [[], [], []], name);
    assert.equal(docs.active, KEY, name);
  }
});

test("a card's one-click answer leaves a comment still being written", async () => {
  const sent = [], comment = { id: "c1", on: { kind: "text", text: "The list.", section: "", index: 0 }, text: "Half a thou" };
  const { draw, cx } = await open({ "a.md": "# Menu\n\nVerdict: needs you: pick one.\n\n## 20. Which menu?\n\n- **a. The list.** Recommended: it's quicker.\n- **b. The grid.** Nicer.\n" },
    { terminals: [NAV_SESSION], shared: { "tc.docs.comments": { [key("a.md")]: { list: [], drafts: [comment] } }, "tc.docs.answers": { [key("a.md")]: { from: { address: "t7", name: "nav" }, said: {} } } }, hc: async (args) => { sent.push(args); return { code: 0, stdout: "", stderr: "" }; } });
  click(find(draw(), `act-${key("a.md")}`), cx); await settle(); await settle();
  assert.equal(sent.length, 1);
  assert.doesNotMatch(sent[0][2], /Half a thou/);
  assert.deepEqual(host.state.shared["tc.docs.comments"][key("a.md")].drafts, [comment]);
});

test("a doc come back to is known as it lies, so none of it is measured again", async () => {
  const long = (name) => `# ${name}\n\n${Array.from({ length: 60 }, (_, i) => `${name} ${i}.`).join("\n\n")}\n`, { docs, draw } = await open({ "a.md": long("A"), "b.md": long("B") });
  const size = () => { for (const el of findAll(draw(), (n) => /^piece-/.test(n.elementId ?? ""))) el.handlers.on_size_change({ width: 900, height: 100 }, context()); };
  docs.pieces.enough = 0; // As on a busy computer, where a draw measures only a few.
  for (const name of ["a.md", "b.md"]) { docs.show(key(name), context()); for (let i = 0; i < 40; i++) size(); assert.equal(docs.sized.pieces.size, 61); }
  docs.show(key("a.md"), context());
  const root = draw();
  assert.equal(find(root, "unseen"), null);
  assert.equal(docs.sized.pieces.size, 61);
});

test("the row over the page is told of a switch with the press, so the page isn't drawn again for it", async () => {
  const { docs, draw, cx } = await open(); docs.at = "tab1"; host.state.panes = [{ pane: "p0", tab: "tab1" }];
  draw();
  docs.show(key("report.md"), cx);
  assert.deepEqual(host.state.shared["tc.docs.bar"].tab1.docs.map(({ key, on }) => [key, on]), [[key("report.md"), true]]);
});

test("a picture that's looked at again and is as it was draws nothing again", async () => {
  const dir = tempFolder("docs-pictures-"); writeFileSync(`${dir}/a.png`, new Uint8Array([1, 2, 3]));
  const { docs, cx } = await open(), block = { src: `${dir}/a.png` }, doc = { key: "k", hash: "h", path: `${dir}/d.md`, blocks: [] }; let drawn = 0;
  cx.notify = () => { drawn++; };
  const ask = async () => { const waits = []; docs.imageOf(block, doc, { ...cx, spawn: (fn) => waits.push(fn(cx)) }); await Promise.all(waits); };
  await ask(); assert.ok(drawn > 0); drawn = 0;
  docs.lookAgain(`k|${block.src}`); await ask();
  assert.deepEqual([drawn, docs.images.get(`k|${block.src}`).hash], [0, "h"]);
  writeFileSync(`${dir}/a.png`, new Uint8Array([4, 5, 6])); docs.lookAgain(`k|${block.src}`); await ask();
  assert.equal(drawn, 1);
});

test("the doc on screen and its section can be looked up, once the scrolling rests", async () => {
  const { docs, draw, cx } = await open();
  const here = () => { const { path, section } = host.state.shared["tc.docs.here"] ?? {}; return [path?.split("/").at(-1), section]; };
  const tick = () => { for (const fn of cx.ticks) fn(cx); }, rest = () => { for (let i = 0; i < 6; i++) tick(); };
  docs.show(key("asks.md"), cx); draw(); rest();
  assert.deepEqual(here(), [undefined, undefined], "where its sections are isn't known yet");
  // Each piece is 100 tall, so the second heading is 400 down.
  for (const name of ["asks.md", "report.md"]) for (let i = 0; i < 12; i++) docs.heights.set(`${key(name)}|${i}`, 100);
  rest();
  assert.deepEqual(here(), ["asks.md", "One"]);

  docs.scrolls.get(key("asks.md")).y = 420; draw(); tick(); tick();
  assert.deepEqual(here(), ["asks.md", "One"], "still on the way there");
  rest();
  assert.deepEqual(here(), ["asks.md", "Two"]);

  docs.show(key("report.md"), cx); rest();
  assert.deepEqual(here(), ["asks.md", "Two"], "a page that isn't drawn isn't on screen");
  draw(); rest();
  assert.deepEqual(here(), ["report.md", null]);
});

test("a long doc drawn when there's no time keeps what's on screen, and the rest holds its place", async () => {
  const body = Array.from({ length: 40 }, (_v, i) => `Line ${i + 1}.`).join("\n\n"), { docs, draw, cx } = await open({ "a.md": `# Long\n\nVerdict: good, done.\n\n${body}\n` });
  docs.show(key("a.md"), cx); draw();
  const k = docs.doc().key, scroll = docs.scrolls.get(k), has = (n) => says(draw(), `Line ${n}.`), gap = (i) => find(draw(), `gap-${k}|${i}`);
  [null, ...docs.doc().blocks].forEach((_b, i) => docs.heights.set(`${k}|${i}`, 100 + i));
  scroll.viewport_size = () => ({ width: 1000, height: 400 }); docs.held = null;
  docs.pieces.ahead = 0.5; docs.pieces.enough = 0;
  assert.deepEqual([has(1), has(3), has(20), has(40)], [true, true, false, false]);
  const from = findAll(draw(), (n) => /^gap-/.test(n.elementId ?? ""))[0], first = Number(from.elementId.split("|").at(-1)), tops = docs.tops(docs.doc());
  assert.equal(style(from, "h"), tops.at(-1) - tops[first], "as tall as all it stands for");
  scroll.offset = () => ({ x: 0, y: docs.tops(docs.doc())[20] });
  assert.ok(docs.pieces.near(scroll.offset().y)); assert.deepEqual([has(1), has(20), gap(20)], [false, true, null]);
  docs.pieces.ahead = Infinity;
  assert.deepEqual([has(1), has(40), gap(1)], [true, true, null], "with time, all of it");
});

test("a page wider than before measures all of it again, though there's no time", async () => {
  const body = Array.from({ length: 40 }, (_v, i) => `Line ${i + 1}.`).join("\n\n"), { docs, draw, cx } = await open({ "a.md": `# Long\n\nVerdict: good, done.\n\n${body}\n` });
  docs.show(key("a.md"), cx); docs.width = 900; draw(); docs.held = null;
  const k = docs.doc().key;
  [null, ...docs.doc().blocks].forEach((_b, i) => docs.heights.set(`${k}|${i}`, 100));
  docs.scrolls.get(k).viewport_size = () => ({ width: 1000, height: 400 }); docs.pieces.ahead = 0.5; docs.pieces.enough = 0;
  draw(); assert.ok(!docs.pieces.near(0), "all known at this width");
  docs.width = 500; let draws = 0;
  do { draw(); draws++; } while (docs.pieces.near(0) && draws < 50);
  assert.ok(draws > 1 && draws < 8, `${draws} draws`); assert.equal(docs.sized.pieces.size, docs.doc().blocks.length + 1);
  // One that Herdr cuts off had drawn it all at the new width, and none of it was measured.
  docs.width = 700; docs.pieces.ahead = Infinity;
  docs.draw(cx); docs.pieces.ahead = 0.5; draw();
  docs.pieces.movedAt = 0; assert.ok(docs.pieces.near(0) && docs.sized.pieces.size < 30, "so the next still has them to do");
  // An enlarged picture covers the page, which has nothing to catch up on under it.
  docs.width = 600; draw(); docs.pieces.movedAt = 0;
  let asked = 0; const tick = () => { asked = 0; docs.followScroll({ ...cx, notify: () => { asked++; } }); return asked; };
  assert.equal(tick(), 1); docs.zoomed = { phase: "open" }; assert.equal(tick(), 0); docs.zoomed = null;
});

test("a draw of the page that was cut off is tried again", async () => {
  const { docs, cx } = await open();
  const waits = []; let redrawn = 0;
  const own = { ...cx, notify() { redrawn++; }, timer: { ...cx.timer, after: (_ms, fn) => waits.push(fn) } };
  docs.motion.looking = false; docs.draw = () => { throw new Error("interrupted"); };
  assert.throws(() => docs.render(own)); waits.shift()(own);
  assert.equal(redrawn, 1);
});

test("the top of a doc has a button to clear it only once its agent has closed, and one marked done has Undo", async () => {
  const p = await asked({ "one.md": ["closed-one", "gone"], "two.md": ["stopped-one", "idle"], "three.md": ["also-gone", "gone"] }), card = () => text(find(p.draw(), "top-card")), button = (id) => find(p.draw(), id);
  p.docs.show(key("two.md"), p.cx); assert.equal(card(), "Needs youPick two.");
  p.docs.show(key("three.md"), p.cx); assert.equal(card(), "Needs youPick three.Clear italso-gone has closed.");
  p.docs.show(key("one.md"), p.cx); assert.equal(card(), "Needs youPick one.Clear itclosed-one has closed.");
  host.state.machines = [{ name: null, layout: "loading" }]; assert.equal(button("clear-it"), null, "not while Herdr is starting"); host.state.machines = [];
  click(button("clear-it"), p.cx); assert.equal(card(), "DonePick one.Undo");
  click(button("undo-done"), p.cx); assert.ok(button("clear-it"));
});

// ---- the TL;DR in the top card

const SUMMED = "\n\n**TL;DR**\n\n- One menu, not two. See [the report](report.md).\n- It closes on Esc.\n\n## How\n\nEsc is the only key.\n";
const cardOf = (draw) => find(draw(), "top-card"), pointsOf = (draw) => findAll(find(draw(), "tldr") ?? {}, (n) => n.arg?.text !== undefined).map((n) => n.arg.text);
// The words marked in the card.
const markedIn = (draw) => findAll(find(draw(), "tldr"), (n) => n.calls?.some(([name]) => name === "highlight_range")).map((n) => n.arg.text.slice(...n.calls.find(([name]) => name === "highlight_range")[1].slice(0, 2)));
const pieceText = (draw, name, i) => text(find(draw(), `piece-${key(name)}|${i}`));

test("what a doc needs from you runs under its button once it doesn't fit beside it", async () => {
  const says = async (ask) => { const { docs, draw, cx } = await open({ "a.md": `# A\n\nVerdict: needs you: ${ask}.\n` }, here); docs.width = 1400; docs.show(key("a.md"), cx); return text(cardOf(draw)).replace(/\s+/g, " "); };
  assert.match(await says("pick one"), /Needs youPick one\.Clear it/);
  assert.match(await says("pick what a customer sees while a refund is on its way, and say whether partial refunds wait"), /Needs youClear itPick what/);
});

test("a doc's TL;DR shares the top card with its verdict, and isn't drawn again on the page", async () => {
  const { docs, draw, cx } = await open({ "a.md": `# Menus\n\nVerdict: good, nothing for you${SUMMED}`, "none.md": "# None\n\nVerdict: good, nothing for you\n\nText.\n", "bare.md": `# Bare${SUMMED}`, "plain.md": "# Plain\n\nText.\n" });
  docs.show(key("a.md"), cx);
  assert.match(text(cardOf(draw)), /^Nothing needs you- One menu, not two\..*It closes on Esc\.$/s);
  assert.doesNotMatch(text(cardOf(draw)), /TL;DR/, "under a verdict it needs no name");
  assert.deepEqual([1, 2, 3].map((i) => pieceText(draw, "a.md", i)), ["", "", ""]);
  assert.match(pieceText(draw, "a.md", 4), /How/);
  docs.show(key("bare.md"), cx);
  assert.match(text(cardOf(draw)), /^TL;DR.*One menu/s, "with no verdict it says what it is");
  docs.show(key("none.md"), cx);
  assert.equal(text(cardOf(draw)), "Nothing needs you"); assert.equal(find(draw(), "tldr"), null);
  docs.show(key("plain.md"), cx);
  assert.equal(cardOf(draw), null, "with neither there's no card");
});

test("the top card is as tight under a verdict that asks nothing as its points are, with its words in the middle of their color", async () => {
  const points = "\n\n**TL;DR**\n\n- One.\n- Two.\n\nText.\n", { docs, draw, cx } = await open({ "tight-good.md": `# A\n\nVerdict: good, nothing for you${points}`, "tight-asks.md": `# B\n\nVerdict: needs you: pick one${points}`, "none.md": `# C${points}`, "bare.md": "# D\n\nVerdict: good, nothing for you\n\nText.\n" });
  // Above and below the verdict's words, and then above the first line under it.
  const room = (name) => { docs.show(key(name), cx); const card = cardOf(draw), own = findAll(card, (n) => style(n, "px") === 18 && style(n, "py"))[0]; return [own && style(own, "py"), style(find(card, "tldr"), "pt")]; };
  for (const width of [1100, 420]) {
    docs.width = width;
    assert.deepEqual(["tight-good.md", "tight-asks.md", "none.md", "bare.md"].map(room), [[9, 4], [14, 10], [undefined, 10], [14, undefined]], `at ${width}`);
  }
});

test("a TL;DR on its label's line reads as a sentence, and one all in bold stays bold", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# A\n\n**TL;DR:** it closes on Esc.\n\nText.\n", "b.md": "# B\n\n**TL;DR: it closes on Esc.**\n\nText.\n", "c.md": "# C\n\n**TL;DR:** iOS closes it.\n\nText.\n" });
  const shown = (name) => { docs.show(key(name), cx); return pointsOf(draw); };
  assert.deepEqual([shown("a.md"), shown("b.md"), shown("c.md")], [["It closes on Esc."], ["**It closes on Esc.**"], ["iOS closes it."]]);
});

test("find lands on a match in the card, and marks the words there and not the label", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# A\n\nVerdict: good\n\n**TL;DR: it closes on Esc.**\n\n- A second point.\n\n## How\n\nEsc is the only key.\n" });
  docs.show(key("a.md"), cx); docs.openFind(); draw();
  const doc = docs.doc(), marked = () => markedIn(draw);
  docs.search.words = "esc";
  assert.deepEqual([docs.hits(doc).map((h) => h.piece), marked()], [[1, 4], ["Esc"]]);
  assert.equal(docs.search.at, 0, "the first match is first, even before the page is measured");
  // The header is 300 tall, and its card ends with two points of 27.
  [[0, 300], [1, 0], [2, 0], [3, 60], [4, 40], ["tldr|0", 27], ["tldr|1", 27]].forEach(([i, height]) => docs.heights.set(`${doc.key}|${i}`, height));
  const at = docs.place(doc, docs.hits(doc)[0]);
  assert.ok(at >= 300 - 26 - 54 && at <= 300 - 26 - 27, `${at} is in the first point`);
});

test("a link to a doc's own TL;DR goes to the top, where its card is", async () => {
  const { docs, cx } = await open({ "a.md": "# A\n\n## TL;DR\n\n- One.\n\n## How\n\n[Back](#tldr)\n", "b.md": "# B\n\n## How\n\n[Back](#tldr)\n" });
  const went = [];
  docs.glide.to = (scroll, place) => { went.push(place().at); };
  docs.jump = () => went.push("a section");
  docs.show(key("a.md"), cx); docs.openLink("#tldr", docs.doc())(cx);
  docs.openLink("#how", docs.doc())(cx);
  docs.show(key("b.md"), cx); docs.openLink("#tldr", docs.doc())(cx);
  assert.deepEqual(went, [0, "a section"], "and a doc without one goes nowhere");
});

test("what's new in the TL;DR is blue in the card", async () => {
  const files = { "a.md": `# Menus\n\nVerdict: good, nothing for you${SUMMED}` }, page = await open(files, here), { docs, draw, cx } = page;
  docs.show(key("a.md"), cx); pass(31, page);
  files["a.md"] = files["a.md"].replace("on Esc.", "on Esc. A click outside closes it too.");
  await docs.load(cx);
  const card = find(draw(), "tldr");
  assert.deepEqual([filled(card).length, tinted(card)], [0, ["A click outside closes it too."]]);
});

test("a question right under a TL;DR's heading can still be answered", async () => {
  const { docs, draw, cx } = await open({ "a.md": "# A\n\nVerdict: needs you: pick one\n\n## TL;DR\n\n- It works.\n\n**1. Which color?**\n\n- **1a. Red.** Recommended: it's warm.\n- **1b. Blue.** Cold.\n" });
  docs.show(key("a.md"), cx);
  assert.deepEqual(pointsOf(draw), ["- It works."]);
  const [q] = docs.asks;
  assert.ok(find(draw(), `choice-${q.key}-a`) && find(draw(), `choice-${q.key}-b`));
});

test("the blue behind the first new words under the card starts there, not at the TL;DR's old place", async () => {
  const files = { "a.md": `# Menus\n\nVerdict: good, nothing for you${SUMMED}` }, page = await open(files, here), { docs, draw, cx } = page;
  docs.show(key("a.md"), cx); pass(31, page);
  files["a.md"] = files["a.md"].replace("on Esc.", "on Esc and on a click outside.").replace("## How", "## How it closes");
  await docs.load(cx);
  const fill = findAll(find(draw(), `piece-${key("a.md")}|4`), isFill)[0];
  assert.deepEqual([filled(find(draw(), "tldr")).length, style(fill, "rounded_t") > 0], [1, true]);
});

// A doc in a real folder, so what it links to can be there or not. `press` follows a link, and `said` is what it says it did.
async function linked(files = DOCS) {
  const root = tempFolder("docs-links-").replace(/\\/g, "/");
  mkdirSync(`${root}/docs/task`, { recursive: true }); mkdirSync(`${root}/away`);
  for (const [name, body] of [["docs/task/near.png", "p"], ["docs/task/two words.png", "p"], ["away/far.JPG", "p"], ["docs/task/data.csv", "a"], ["docs/task/100%.txt", "a"], ["docs/task/cafe\u0301.csv", "a"]]) writeFileSync(`${root}/${name}`, body);
  mkdirSync(`${root}/app/docs-images`, { recursive: true });
  const opened = await open(files, { ...here, appHome: `${root}/app` }), { docs, draw, cx } = opened, copied = [];
  docs.show(key(Object.keys(files)[0]), cx); Object.assign(docs, { width: 1000, height: 800 });
  // A click's own cx is spent once the click is over, as Herdr has it; what it starts gets another.
  let spent = false;
  Object.assign(cx, { write_to_clipboard: (words) => copied.push(words), timer: { every() {}, after() {} } });
  const clicked = { ...cx, write_to_clipboard: (words) => { if (spent) throw new Error("the cx is spent"); copied.push(words); }, spawn: (run) => { run(cx); } };
  const doc = { ...docs.doc(), path: `${root}/docs/task/plan.md` };
  const press = async (url) => { docs.closeImage(); docs.said.leave(); copied.length = 0; spent = false; docs.openLink(url, doc)(clicked); spent = true; for (let i = 0; i < 200 && !docs.zoomed && !docs.said.now; i++) await new Promise((done) => setTimeout(done, 5)); };
  return { ...opened, root, doc, copied, press, said: () => { const el = find(draw(), "said"); return el && text(el); } };
}

test("a link to a picture opens it enlarged, wherever its file is", async () => {
  const { docs, root, press, copied, said } = await linked();
  for (const [url, file] of [["near.png", "docs/task/near.png"], ["two%20words.png", "docs/task/two words.png"], ["two words.png", "docs/task/two words.png"], ["../../away/far.JPG", "away/far.JPG"], [`file:///${root.replace(/^\//, "")}/away/far.JPG`, "away/far.JPG"]]) {
    await press(url);
    assert.equal(docs.enlargedOf(docs.zoomed)?.file, `${root}/${file}`, url);
    assert.deepEqual([docs.zoomed.alt, copied, said()], [file.split("/").at(-1), [], null]);
  }
});

test("a link to any other file copies its path and says so, and one to nothing says that", async () => {
  const { docs, root, press, copied, said } = await linked();
  for (const [url, file] of [["data.csv", "docs/task/data.csv"], ["100%.txt", "docs/task/100%.txt"], ["../../away", "away"], ["../../away/", "away/"]]) {
    await press(url);
    assert.deepEqual([copied, docs.zoomed], [[`${root}/${file}`], null], url);
    assert.equal(said(), `Copied the path to ${file.replace(/\/$/, "").split("/").at(-1)}`);
  }
  for (const url of ["gone.png", "gone.csv", "nowhere/near.png"]) {
    await press(url);
    assert.deepEqual([copied, docs.zoomed, said()], [[], null, `Couldn't find ${url.split("/").at(-1)}`]);
  }
  await press("caf\u00e9.csv");
  assert.equal(said(), "Copied the path to caf\u00e9.csv", "an accent the disk writes the other way");
  await press("");
  assert.deepEqual([copied, docs.zoomed, said()], [[], null, null], "a link with no address");
  for (const url of ["//host/share/near.png", "file://host/share/near.png"]) {
    await press(url);
    assert.deepEqual([copied, docs.zoomed, said()], [["//host/share/near.png"], null, "Copied the path to near.png"], "a share's host isn't asked");
  }
  await press("mailto:someone@example.com");
  assert.deepEqual([copied, said()], [["someone@example.com"], "Copied the address"]);
});

test("a link to a doc or a web page still opens it, and a picture that comes after the page moved on stays shut", async () => {
  const { docs, doc, cx, press } = await linked();
  docs.openLink("https://example.com", doc)(cx);
  assert.deepEqual(host.ran.filter(([what]) => what === "open_url"), [["open_url", "https://example.com"]]);
  docs.openLink("https://", doc)({ ...cx, open_url() { throw new Error("expects an absolute HTTP(S) URL with a host"); } });
  assert.equal(docs.said.now.words, "Couldn't open that address");
  docs.openLink("near.png", doc)(cx);
  docs.openLink("report.md", { ...doc, path: `${PLANS}/asks.md` })(cx);
  assert.equal(docs.active, key("report.md"));
  docs.show(key("asks.md"), cx); // Back before it was read.
  for (let i = 0; i < 10; i++) await new Promise((done) => setTimeout(done, 5));
  assert.deepEqual([docs.zoomed, docs.said.now], [null, null]);
});

// A cx whose clock runs what is due when told to.
function clocked(cx) {
  const waits = [], over = { ...cx, sleep: () => new Promise((done) => waits.push(done)) };
  over.spawn = (fn) => { fn(over); };
  over.timer = { every() {}, after: (_ms, fn) => waits.push(() => fn(over)) };
  return { cx: over, due: async () => { for (const next of waits.splice(0)) next(); await settle(); } };
}

test("a page come to by a link, a row or Back slides in from its side, and one by a tab or a key is just there", async () => {
  const { docs, cx: plain, draw } = await open(DOCS, here);
  const { cx, due } = clocked(plain), page = (id) => { const at = findAll(draw(), (n) => `${n.elementId}|`.startsWith(`page-${id}|`))[0]; return [style(at, "opacity") === 1, style(find(at, `piece-${id}|0`) ?? at, "left")]; };
  docs.show(key("asks.md"), cx);
  assert.deepEqual(page(key("asks.md")), [false, 0], "opened, it only fades");
  await due();
  docs.openLink("report.md", docs.doc())(cx);
  assert.deepEqual(page(key("report.md")), [false, 8]);
  await due();
  assert.deepEqual(page(key("report.md")), [true, 0]);
  click(find(draw(), "back"), cx);
  assert.deepEqual(page(key("asks.md")), [false, -8]);
  await due();
  click(find(draw(), `tab-${key("report.md")}`), cx);
  assert.deepEqual(page(key("report.md")), [true, 0], "a tab");
  docs.runCommand("back", cx);
  assert.deepEqual(page(key("asks.md")), [true, 0], "a key");
  // Left before it had come in, the next page is there whole.
  docs.openLink("report.md", docs.doc())(cx); docs.runCommand("back", cx);
  assert.deepEqual(page(key("asks.md")), [true, 0]);
  // A result of a search, one press for a doc that's open already and one for Enter.
  const found = { doc: docs.doc(key("report.md")), inText: false };
  docs.openFound(found, cx, true);
  assert.deepEqual(page(key("report.md")), [false, 8]);
  await due(); docs.show(key("asks.md"), cx); docs.openFound(found, cx);
  assert.deepEqual(page(key("report.md")), [true, 0], "Enter");
});

test("a picture fades in once its file is there, and one saved again since stays as it is", async () => {
  const { docs, cx: plain, draw, root } = await linked({ "a.md": "# A\n\n![shot](near.png)\n" });
  const { cx, due } = clocked(plain), doc = docs.doc(), id = `${doc.key}|near.png`, came = () => style(find(draw(), `came-${doc.key}|1`), "opacity");
  const read = async (hash) => { let load; doc.hash = hash; docs.imageOf(doc.blocks[0], doc, { ...cx, spawn: (run) => { load = run(cx); } }); await load; assert.ok(docs.images.get(id).path); };
  doc.path = `${root}/docs/task/a.md`; docs.images.clear();
  await read("one");
  assert.equal(came(), 0);
  await due();
  assert.equal(came(), 1);
  await read("two");
  assert.equal(came(), 1, "saved again");
});

test("a sent answer's choices grow out of its line and back into it, all at once, and those out of view only change", async () => {
  const ask = (n) => `## ${n}. Which way?\n\n- **a. This one (recommended).** It's short.\n- **b. That one.** It's long.\n\n`;
  const { docs, cx: plain } = await open({ "q.md": `# Q\n\nVerdict: needs you: pick two.\n\n${ask(1)}${ask(2)}` }, here);
  const { cx } = clocked(plain), draw = () => docs.render(cx);
  docs.show(key("q.md"), cx); docs.height = 900;
  const doc = docs.doc(), [one, two] = docs.answers.shown(doc), all = (q) => `choices-${doc.key}|${q.key}`, card = (letter) => find(draw(), `choice-${one.key}-${letter}`), tall = (letter) => style(card(letter), "h"), fade = (letter) => style(find(draw(), `choice-${one.key}-${letter}-comes`), "opacity");
  const says = (words) => { host.state.shared["tc.docs.answers"] = { [doc.key]: { said: words } }; }, picked = (more) => Object.fromEntries([one, two].map((q) => [q.key, { pick: "b", ...more }]));
  doc.blocks.forEach((_b, i) => docs.heights.set(`${doc.key}|${i + 1}`, 100)); docs.heights.set(`${doc.key}|0`, 50); // The view is 400 tall, so only the first question is in it.
  const folds = () => [...docs.motion.folds.keys()], line = () => find(draw(), `answered-${one.key}`), shut = 69.5;
  one.options.forEach((o, i) => docs.motion.sizes.set(`choice-${doc.key}|${o.at}`, 90 + i)); docs.motion.sizes.set(`note-${all(one)}`, 46); docs.motion.cx = cx;
  says(picked()); draw();
  // On its way it's still a card to pick, so its fill doesn't blink.
  const fill = style(card("b"), "bg"); docs.answers.outgoing.set(doc.key, {}); assert.equal(style(card("b"), "bg"), fill);
  const note = () => style(find(draw(), `note-in-${all(one)}`), "h");
  // As tall as they are till it went, the note under them too. Then all of it goes from the first draw, with no line over them yet.
  assert.deepEqual([tall("a"), tall("b"), note()], [90, 91, 46]); docs.answers.outgoing.delete(doc.key);
  says(picked({ sent: NOW })); draw();
  assert.deepEqual([folds(), tall("a"), tall("b"), note(), line()], [[all(one)], 0, shut, 0, null], "the picked one ends as tall as the line");
  // Every one is drawn until it's over, or one out of view could stay a gap as tall as it was.
  const { draw: pieces } = docs.pieces; let keep;
  docs.pieces.draw = function (cx, motion, how, make) { ({ keep } = how); return pieces.call(this, cx, motion, how, make); };
  draw(); assert.deepEqual(doc.blocks.map((_b, i) => i).filter((i) => keep.includes(i + 1)), one.options.map((o) => o.at));
  delete docs.pieces.draw;
  assert.deepEqual([fade("a"), fade("b")], [0, undefined], "and stays as it is while the others fade");
  docs.motion.folds.clear();
  assert.deepEqual([card("a"), card("b")], [null, null]); assert.match(text(line()), /That one/);
  // Opened: the picked one starts as the line, under one that hides the rest.
  click(line(), cx); draw();
  assert.deepEqual([tall("a"), tall("b"), fade("a")], [0, shut, 0]); assert.match(text(line()), /Hide the other choices/);
  assert.equal(style(line(), "h"), 0);
  docs.motion.folds.set(all(one), { ...docs.motion.folds.get(all(one)), up: true });
  assert.deepEqual([tall("a"), tall("b"), fade("a")], [90, 91, 1]);
  // And shut again halfway.
  click(line(), cx); draw();
  assert.deepEqual([docs.motion.folds.get(all(one)).open, tall("a")], [false, 90]);
  assert.match(text(line()), /Hide the other choices/, "it leaves as it came");
  docs.motion.folds.clear();
  click(find(draw(), `answered-${two.key}`), cx); draw();
  assert.deepEqual(folds(), [], "below the view");
  docs.openFind(); docs.search.open = true;
  click(line(), cx);
  assert.ok(card("a")); assert.deepEqual(folds(), [], "Find keeps every choice open, so nothing moves");
});

test("the room for a new comment opens once, stays while it's emptied, and closes on Cancel but not on a key", async () => {
  const { docs, cx: plain, draw } = await open(DOCS, here);
  const { cx } = clocked(plain), comments = docs.comments;
  docs.show(key("asks.md"), cx);
  const page = () => docs.render(cx), room = (id) => { const at = find(page(), `${id}-fold`); return at && [style(at, "h"), Boolean(find(at, "comment-box"))]; };
  comments.open(docs.doc(), 0);
  const id = comments.boxId();
  assert.deepEqual(room(id), [0, true]);
  assert.ok(docs.motion.lasts(id) > 200, "it's brought into view once it's open");
  docs.motion.folds.clear();
  for (const words of ["H", ""]) { comments.box.text = words; assert.deepEqual(room(id), [undefined, true], words || "emptied"); }
  docs.motion.sizes.set(id, 70);
  click(find(page(), "comment-cancel"), cx);
  assert.deepEqual(room(id), [70, false], "closing");
  docs.motion.folds.clear();
  assert.equal(room(id), null);
  comments.open(docs.doc(), 0); const next = comments.boxId(); page(); comments.cancel(docs.doc());
  docs.motion.folds.delete(next);
  assert.equal(room(next), null, "a key");
  comments.open(docs.doc(), 0); Object.assign(comments.box, { text: "Hi", typed: 1 }); comments.add(docs.doc());
  comments.edit(docs.doc(), comments.all(docs.doc())[0].id);
  assert.equal(room(comments.boxId()), null, "one that opens over a comment is just there");
  // Under a comment that's there already, it comes and goes the same.
  click(find(page(), "comment-cancel"), cx); comments.open(docs.doc(), 0);
  const second = comments.boxId();
  assert.deepEqual(room(second), [0, true]);
  docs.motion.folds.clear(); docs.motion.sizes.set(second, 78);
  click(find(page(), "comment-cancel"), cx);
  assert.deepEqual(room(second), [78, false]);
});

test("a draw that was cut off doesn't bring in again what was already up", async () => {
  const { docs, cx: plain } = await open(DOCS, here), { cx, due } = clocked(plain), { motion } = docs;
  const drawn = () => motion.drawing(cx, () => { motion.on(theme(), cx); return motion.here("quote"); });
  assert.equal(drawn(), false); await due(); assert.equal(drawn(), true);
  assert.throws(() => motion.drawing(cx, () => { motion.on(theme(), cx); throw new Error("interrupted"); }));
  assert.equal(drawn(), true);
});

// Why a doc is there, and what changed in it, as its session writes them between the verdict and the summary.
const WHY = '**Why you have this:** you said "people drop off".', topped = (says, rest = "a") => `# One page\n\nVerdict: needs you: pick one.\n\n${says}\n\n## TL;DR\n\n- One page.\n\n## The order\n\n${rest}\n\n### Fields\n\nb\n\n## The total\n\nc\n`;
const topLine = (page) => { const line = find(page.draw(), "top-line"); return line && text(line); };
const sinceRead = (page) => topLine(page)?.match(/^\*\*Since you read it[^*]*:\*\* (.*)$/)?.[1];

test("a doc's top line is why you have it, until it changes after you read it, and then what changed", async () => {
  const page = await reread("one.md", topped(WHY), topped(`${WHY}\n\n**What changed:** the card comes last in [the order](#the-order).`, "a, then the card"));
  assert.equal(sinceRead(page), "the card comes last in [the order](#the-order).", "never both, and the section it links to isn't named again");
  click(find(page.draw(), "read-mark"), page.cx); page.docs.close(key("one.md"), page.cx); page.docs.show(key("one.md"), page.cx);
  assert.match(topLine(page), /^\*\*Why you have this:\*\* you said "people drop off"\.$/, "read again, so it's back to why");
});

test("a section that changed with no word on it is named, and an old word on what changed isn't said again", async () => {
  const said = `${WHY}\n\n**What changed:** the card comes last in [the order](#the-order).`;
  const page = await reread("one.md", topped(said), topped(said).replace("\n\nc\n", "\n\nc, or d\n"));
  assert.equal(sinceRead(page), "[The total](#the-total) changed.");
});

test("a link to a section covers the smaller ones in it", async () => {
  const page = await reread("one.md", topped(WHY), topped(`${WHY}\n\n**What changed:** a field went from [the order](#the-order).`).replace("\n\nb\n", "\n\nb, or c\n"));
  assert.doesNotMatch(topLine(page), /also changed/);
});

test("a doc that says neither has no line at its top, however it changed", async () => {
  const page = await reread("one.md", topped(""), topped("", "a!"));
  assert.equal(topLine(page), null);
  assert.match(text(find(page.draw(), "since-read")), /^1 change since you read it/);
});

test("a doc with only what changed says it to someone who never read it, and one with no verdict or summary still has its line", async () => {
  const page = await open({ "news.md": topped("**What changed:** the card comes last."), "bare.md": `# Bare\n\n${WHY}\n\nThe rest.\n` }, here);
  page.docs.show(key("news.md"), page.cx); assert.equal(topLine(page), "**What changed:** the card comes last.");
  page.docs.show(key("bare.md"), page.cx); assert.match(topLine(page), /^\*\*Why you have this:/);
  assert.equal(findAll(page.draw(), (n) => n.kind === "text_view" && /Why you have this/.test(text(n))).length, 1, "and not in the text again");
});

test("find looks in the top line that shows, and not in the one that doesn't", async () => {
  const page = await reread("one.md", topped(WHY), topped(`${WHY}\n\n**What changed:** the card comes last.`)), finds = (words) => { page.docs.openFind(); page.docs.search.words = words; return page.docs.hits(page.docs.doc()).length; };
  assert.deepEqual([finds("comes last"), finds("drop off")], [1, 0]);
});

test("a new section says New beside its heading, and a section that only gained a line doesn't", async () => {
  const long = `${LONG}\n\n${[..."ghijklmn"].join("\n\n")}\n`, page = await reread("fresh.md", long, long.replace("\n\na\n", "\n\na\n\nmore\n") + "\n## Other shops\n\nFive of them.\n\n### Two of them\n\nIn the button.\n");
  for (const heading of ["One", "Other shops", "Two of them"]) laysOut(page.draw(), heading, page.cx);
  const news = findAll(page.draw(), (n) => kids(n).includes("New"));
  assert.equal(news.length, 1, "once, not on the smaller one in it");
});

test("a new choice among old ones says New, and one in a new question leaves that to its heading", async () => {
  const more = [..."abcdefgh"].map((c) => `Words that were here before, ${c}.`).join("\n\n"), ask = "## 1. Which?\n\n- **a. This.** Recommended: it fits.\n- **b. That.** It lasts.\n", news = (page) => findAll(page.draw(), (n) => /^choice-/.test(n.elementId ?? "") && !/-(picked|more|comes|tag)$/.test(n.elementId) && findAll(n, (one) => kids(one).includes("New")).length > 0).length;
  const doc = (rest) => `# Ask\n\nVerdict: needs you: pick one.\n\n${more}\n\n${rest}`;
  assert.equal(news(await reread("ask-old.md", doc(ask), doc(`${ask}- **c. More.** It is new here.\n`))), 1);
  assert.equal(news(await reread("ask-new.md", doc(""), doc(ask))), 0);
  assert.equal(news(await reread("ask-named.md", doc(ask), doc(`${ask.replace("Which?", "Which one do you want?")}- **c. More.** It is new here.\n`))), 1, "also under a heading with new words");
  const bold = "## Questions\n\nSome words over them.\n\n", second = "**2. How?**\n\n- **a. Fast.** It is quick.\n- **b. Slow.** It is calm.\n";
  assert.equal(news(await reread("ask-bold.md", doc(bold), doc(bold + second))), 0, "nor in a new question under an old heading");
});

test("a rewrite with nothing new to show offers no way to show it", async () => {
  const page = await reread("cut.md", `# Cut\n\n${WHY}\n\nOne thing. Another thing.\n`, `# Cut\n\n${WHY}\n\nOne thing.\n`);
  assert.match(topLine(page), /^\*\*Since you read it[^*]*:\*\* some of it was taken out\.$/); assert.equal(find(page.draw(), "show-new"), null);
});

test("two sections of one name are told apart, and words with no full stop get one before what else changed", async () => {
  const twice = (says, last) => `# Two\n\n${says}\n\n${[..."abcdefgh"].join("\n\n")}\n\n## A\n\n### Notes\n\nx\n\n## B\n\n### Notes\n\n${last}\n`;
  const page = await reread("two.md", twice(WHY, "y"), twice(`${WHY}\n**What changed:** the notes`, "z"));
  assert.ok(topLine(page).endsWith("the notes. [Notes](#notes-1) also changed."), topLine(page));
});

test("the blue behind a new TL;DR is closed on both sides", async () => {
  const more = [..."abcdefgh"].map((c) => `Words that were here before, ${c}.`).join("\n\n"), page = await reread("card.md", `# Card\n\nVerdict: good, done.\n\n${more}\n`, `# Card\n\nVerdict: good, done.\n\nNew here.\n\n**TL;DR**\n\n- One.\n- Two.\n\n${more}\n`);
  assert.deepEqual(findAll(page.draw(), isFill).map((n) => [style(n, "rounded_t"), style(n, "rounded_b")]), [[9, 0], [0, 9], [9, 9]], "the two points as one, and the line over them alone");
});

// The page after a reload: another copy starts while the last one's boxes can still be read, and is drawn until what was
// being typed is back in its box.
async function reloaded() {
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null; // A test's copies share the build that says so.
  const next = await page(), waits = [];
  next.cx.timer.after = (_ms, fn) => waits.push(fn);
  for (let i = 0; i < 4; i++) { next.draw(); await settle(); for (const fn of waits.splice(0)) fn(next.cx); }
  return next;
}
const ONE_PAGE = { focused: { pane: "p1", tab: "tab1" }, panes: [{ pane: "p1", mod: "tc-docs", tab: "tab1" }] };
const typeIn = (input, words, cx) => { input.listeners.focus({}, cx); input.set_value(words); input.set_selected_range({ start: 2, end: 2 }); input.listeners.change({}, cx); };

test("a note, a comment or a search being typed goes on after a reload, in the same doc or list", async () => {
  const files = { "asks.md": "# Pick a font\n\nVerdict: needs you: question 1\n\n## 1. Which font?\n\n- **a. The old one:** it reads well.\n- **b. The new one:** it's wider.\n\nMore text.\n", "report.md": DOCS["report.md"] };
  const note = ({ docs }) => [...docs.answers.notes.values()][0]?.input;
  const boxes = {
    note: { open: ({ docs, cx }) => docs.show(key("asks.md"), cx), box: note, says: ({ docs }) => Object.values(host.state.shared["tc.docs.answers"][key("asks.md")].said)[0].note === "half a word" },
    comment: { open: ({ docs, cx }) => { docs.show(key("report.md"), cx); docs.comments.open(docs.doc(), 1); }, box: ({ docs }) => docs.comments.input, says: ({ docs }) => docs.comments.box.text === "half a word" && placeOf(docs.doc(), docs.comments.box.on).index === 1 },
    find: { open: ({ docs, cx }) => { docs.show(key("report.md"), cx); docs.openFind(); }, box: ({ docs }) => docs.search.input, says: ({ docs }) => docs.search.open && docs.search.words === "half a word" },
    list: { open: ({ docs, cx }) => docs.show(null, cx), box: ({ docs }) => docs.find, says: ({ docs }) => docs.query === "half a word" },
  };
  for (const [name, { open: opens, box, says }] of Object.entries(boxes)) {
    const was = await open(files, ONE_PAGE);
    opens(was); const at = was.docs.here();
    typeIn(box(was), "half a word", was.cx);

    const other = at === key("asks.md") ? null : key("asks.md"), beside = await page(); beside.docs.at = "tab2"; beside.docs.show(other, beside.cx); // Another tab turned to something else since.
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

// A note half typed in the doc that asks, with its page.
async function halfTyped(state = {}) {
  const files = { "asks.md": "# Pick a font\n\nVerdict: needs you: question 1\n\n## 1. Which font?\n\n- **a. The old one:** it reads well.\n- **b. The new one:** it's wider.\n" };
  const was = await open(files, { ...ONE_PAGE, ...state }); was.docs.show(key("asks.md"), was.cx);
  const [note] = was.docs.answers.notes.values(); typeIn(note.input, "half a word", was.cx);
  return { was, note, said: () => Object.values(host.state.shared["tc.docs.answers"][key("asks.md")].said)[0] };
}

test("a page left for another while Docs is still loading after a reload stays left, and the words are kept", async () => {
  const { said } = await halfTyped(), { readTextFile } = host.state; let come;
  host.state.exec = ((exec) => async (...args) => { await new Promise((done) => { come = done; }); return exec(...args); })(host.state.exec);
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null;
  const next = await page(), waits = []; next.cx.timer.after = (_ms, fn) => waits.push(fn); next.docs.docs = null;
  next.docs.wasTyping.input.set_value("half a word more");
  next.docs.wasTyping.input.listeners.blur({}, next.cx); next.docs.show("home", next.cx); come();
  for (let i = 0; i < 4; i++) { await settle(); next.draw(); for (const fn of waits.splice(0)) fn(next.cx); }
  assert.equal(next.docs.here(), "home"); assert.equal(said().note, "half a word more"); assert.equal(next.docs.wasTyping, null);
});

test("a note that went while Docs was reloaded doesn't come back", async () => {
  const { said } = await halfTyped();
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null;
  const answers = globalThis[Symbol.for("tc.typing")]["tc-docs"].box, { what } = answers;
  answers.what = () => { const was = what(); const all = host.state.shared["tc.docs.answers"]; const [[id, one]] = Object.entries(all[key("asks.md")].said); host.state.shared["tc.docs.answers"] = { ...all, [key("asks.md")]: { ...all[key("asks.md")], said: { [id]: { ...one, note: "" } } } }; return was; };
  const next = await reloaded(), [note] = next.docs.answers.notes.values();
  next.docs.answers.keepNotes(next.docs.doc());
  assert.deepEqual([note.input.value(), said().note], ["", ""]);
});

test("the box that stands in after a reload goes when what it waits for never comes", async () => {
  const waited = async (next) => { const waits = []; next.cx.timer.after = (_ms, fn) => waits.push(fn); const run = async () => { for (let i = 0; i < 4; i++) { for (const tick of next.cx.ticks) tick(next.cx); next.draw(); await settle(); for (const fn of waits.splice(0)) fn(next.cx); } };
    await run(); assert.ok(next.docs.wasTyping, "it's still waited for");
    next.docs.wasTyping.left.at -= 60_000; await run(); assert.equal(next.docs.wasTyping, null); };
  await halfTyped(); host.state.exec = async () => { throw new Error("no shell"); };
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null;
  const next = await page(); next.docs.docs = null; next.docs.error = "no shell";
  await waited(next);

  const { docs, cx } = await open(DOCS, ONE_PAGE); docs.show("activity", cx); typeIn(docs.activity.box, "nav", cx); // Its log is empty, as when it can't be read.
  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null;
  await waited(await page());
});

test("Activity lets its rows go when another page comes up, or one would come back lit", async () => {
  const { docs, cx } = await open(DOCS, ONE_PAGE); let left = 0;
  docs.show("activity", cx); docs.activity.views.leave = () => { left++; };
  docs.show("home", cx); docs.show("agents", cx);
  assert.equal(left, 1);
});

// The Docs tab beside a terminal's, with the clock and both tabs acting as Herdr's do. `go` brings one to the front.
async function behind() {
  const w = await tabbed({ ...DOCS, "notes.md": "# Release notes\n\nText.\n" }, [{ id: "tab1", name: "Docs", named: true, active: true }, { id: "tab2", name: "2" }]), [{ page, cx }] = w.pages;
  host.state.panes[1] = { pane: "p2", terminal: "t9", tab: "tab2" }; w.pages.pop();
  const { tabFace } = await loadMod("../shared/tab.js"), { openDoc } = await loadMod("../shared/docs-open.js");
  const turn = () => { page.comeBack(); page.takeHandoff(cx); }, face = () => { const { name, state } = tabFace(w.tabs[0], host.state.panes, new Map()); return [name, state]; };
  const go = (i) => { w.tabs.forEach((tab, n) => { tab.active = n === i; }); host.state.focused = { tab: w.tabs[i].id, pane: `p${i + 1}` }; };
  w.tick(4); page.settled = true;
  // As the store listed them, so each has the time it asked at.
  const listed = host.state.shared["tc.docs.needs"], needs = (...names) => { host.state.shared["tc.docs.needs"] = names.map((name) => { const doc = listed.find((one) => one.path.endsWith(`/${name}`)); assert.ok(doc, name); return doc; }); };
  needs();
  page.show(key("notes.md"), cx); page.past = [];
  return { page, cx, turn, face, go, needs, openDoc };
}

test("a doc that begins to ask while Docs is behind another tab is the one you land on, with what you were reading a Back away", async () => {
  const { page, cx, turn, face, go, needs } = await behind();
  assert.deepEqual(face(), ["Release notes", null]);
  go(1); turn(); needs("asks.md");
  assert.deepEqual(face(), ["Pick a font", "blocked"]);
  assert.equal(page.active, key("notes.md"), "nothing turns out of sight");
  go(0); turn();
  assert.equal(page.active, key("asks.md")); assert.deepEqual(face(), ["Pick a font", "blocked"], "looking at it doesn't take the mark away");
  page.go("back", cx); turn();
  assert.deepEqual([page.active, face()], [key("notes.md"), ["Release notes", null]]);
  host.state.shared["tc.docs.open"].at -= 5000; // Well after that turn, which the page waits out.
  go(1); turn(); needs("asks.md"); assert.deepEqual(face(), ["Release notes", null], "one you went on from doesn't take you off your doc again");
  go(0); turn(); assert.equal(page.active, key("notes.md"));
});

test("with a terminal beside it, the page stays on its doc when its tab is opened again", async () => {
  const { page, turn, face, go, needs } = await behind();
  host.state.panes.push({ pane: "p3", terminal: "t8", tab: "tab1" });
  go(1); turn(); needs("asks.md"); assert.deepEqual(face(), ["Release notes", null]);
  go(0); turn(); assert.equal(page.active, key("notes.md"));
});

test("one answered while the tab is behind leaves you on your doc", async () => {
  const { page, turn, face, go, needs } = await behind();
  go(1); turn(); needs("asks.md"); needs(); go(0); turn();
  assert.deepEqual([page.active, face()], [key("notes.md"), ["Release notes", null]]);
});

test("a doc you go to from Home, or go Back to, isn't swapped for the one that asks", async () => {
  const { openPage } = await loadMod("../shared/docs-open.js");
  for (const to of [(page, cx) => page.show(key("report.md"), cx), (page, cx) => page.go("back", cx)]) {
    const { page, cx, turn, go, needs } = await behind();
    go(1); turn(); needs("asks.md"); openPage("home"); go(0); turn(); assert.equal(page.active, "home");
    host.state.shared["tc.docs.open"].at -= 5000;
    to(page, cx); const went = page.active; turn();
    assert.notEqual(went, key("asks.md")); assert.equal(page.active, went);
  }
});

test("one you closed while it asked doesn't take the tab again", async () => {
  const { page, cx, turn, face, go, needs } = await behind();
  needs("asks.md"); page.show(key("asks.md"), cx); turn(); page.close(key("asks.md"), cx); turn();
  assert.equal(page.active, key("notes.md"));
  go(1); turn(); assert.deepEqual(face(), ["Release notes", null]);
  go(0); turn(); assert.equal(page.active, key("notes.md"));
});

test("a doc asked for by name wins over the one the tab names", async () => {
  const { page, turn, face, go, needs, openDoc } = await behind();
  go(1); turn(); needs("asks.md");
  openDoc(`${PLANS}/report.md`); const named = face()[0]; page.comeBack(); assert.equal(face()[0], named, "the tab doesn't go back to the old name before the page has turned"); turn(); // Its page can hear of it while its tab is still behind.
  assert.equal(page.active, key("report.md")); assert.notEqual(face()[0], "Pick a font");
  go(0); turn(); assert.equal(page.active, key("report.md"));
  openDoc(`${PLANS}/notes.md`); page.comeBack(); assert.equal(face()[0], "Release notes", "nor in front");
});

test("a question's picture, opened from the Inbox, is the picture view alone, and closing it leaves the docs that were open as they were", async () => {
  const body = "# Looks\n\nVerdict: needs you: one.\n\n## 7. Which look?\n\n![Two looks](two.png)\n\n- **a. A drop.** Recommended: exact.\n- **b. A dot.**\n", key = "~/.claude/plans/looks.md", { showPicture, bigPicture, strayed } = await loadMod("../shared/ask-picture.js");
  const { docs, cx } = await open({ "looks.md": body }, { props: { part: "picture", doc: { key }, index: 1 }, localStorage: { open: '["other"]', active: "other" }, focused: { tab: "t1", pane: "p1" } });
  showPicture("hq 7", { left: 392 }, { doc: { key }, index: 1 });
  const [, spec] = host.ran.find(([name]) => name === "openOverlay");
  assert.deepEqual([spec.mod, spec.kind, spec.at.x, spec.props.index], ["tc-docs", "window", 392, 1]);
  host.state.props = { ...spec.props, overlay: `overlay-${host.ran.findIndex(([name]) => name === "openOverlay") + 1}` };
  docs.height = 900; docs.imageOf = () => ({ path: "docs-images/two.png", size: { width: 2000, height: 1000 } });
  docs.aloneTick(cx); const drawn = docs.render(cx);
  assert.deepEqual([docs.zoomed.alt, Boolean(find(drawn, "zoomed")), find(drawn, "docs")], ["Two looks", true, null]);
  assert.deepEqual([host.state.localStorage.open, host.state.localStorage.active], ['["other"]', "other"]);
  docs.key({ key: "escape", keystroke: "escape" }, cx);
  assert.deepEqual([host.state.closed, bigPicture(), host.ran.at(-1)], [`overlay-${host.ran.findIndex(([name]) => name === "openOverlay") + 1}`, null, ["pane.focus", { pane: "p1" }]]);
  showPicture("hq 7", { left: 392 }, { doc: { key }, index: 1 }); assert.equal(strayed(), false);
  host.state.shared["tc.docs.open"] = { at: 5 }; assert.equal(strayed(), true, "another page was asked for under it");
});
