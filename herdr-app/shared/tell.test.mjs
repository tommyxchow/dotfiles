// What one panel tells another without a draw of every panel.
// Run: node --test herdr-app/shared/tell.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { heldView, host, loadMod } from "../test/fake-host.mjs";

const { hear, holdStill, saveKept, tellKept, tellOrWrite, tellSame, toldKept, withoutTime } =
  await loadMod("../shared/tell.js");
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("picking the font already on the page does nothing, even for a fallback", async () => {
  const { setReadingFont } = await loadMod("../shared/reading-font.js");
  host.reset({ shared: {} });
  assert.equal(setReadingFont({ font: "allo" }), false);
  host.state.shared["tc.docs.font"] = { font: "libron", serif: "plex" };
  assert.equal(setReadingFont({ font: "libron", serif: "literata" }), false);
  saveKept(true);
  assert.deepEqual(host.state.shared["tc.docs.font"], { font: "libron", serif: "plex" });
});

test("a first pick made while the old Settings are being read never causes an immediate save", async () => {
  const { takeOverFont, readingFont, setReadingFont } = await loadMod("../shared/reading-font.js");
  const { promise, resolve } = Promise.withResolvers();
  host.reset({ shared: { layout: "tc" }, readTextFile: () => promise });
  const migrate = takeOverFont();
  setReadingFont({ font: "libron", serif: "roboto" });
  resolve(JSON.stringify({ layouts: { tc: { docs_font: "allo" } } }));
  await migrate;
  assert.equal(readingFont().serif, "roboto");
  assert.equal(host.state.shared["tc.docs.font"], undefined);
});

test("a reading font reaches only its readers now, and the last pick is saved within a minute", async (t) => {
  const { pageFont } = await loadMod("../shared/page.js"),
    { setReadingFont } = await loadMod("../shared/reading-font.js"),
    { inDraw } = await import("./one-read.js");
  host.reset({ window: { active: true, visible: true }, shared: {} });
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const used = new Set();
  setReadingFont({ font: "libron", serif: "roboto" });
  assert.equal(inDraw(pageFont, used), "Roboto Serif 14pt");
  assert.ok(used.has("tc.docs.font"));
  assert.equal(host.state.shared["tc.docs.font"], undefined, "even a first pick waits");
  t.mock.timers.tick(50_000);
  setReadingFont({ font: "allo" });
  assert.equal(pageFont(), "Allo TT");
  t.mock.timers.tick(10_000);
  saveKept();
  assert.deepEqual(host.state.shared["tc.docs.font"], { font: "allo", serif: "roboto" });
});

test("a kept fact is there at once, reaches the panels that draw it alone, and shared state only later", async (t) => {
  host.reset({ window: { active: true, visible: true }, shared: { bar: 1 } });
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const heard = [],
    panel = (name, keys) => {
      const cx = { spawn: (task) => void task(cx) };
      hear(heldView(), cx, keys, () => heard.push(name));
    };
  panel("strip", ["bar", "lamp"]);
  panel("page", ["lamp"]);
  assert.equal(toldKept("bar"), 1);
  tellKept("bar", 1);
  await settle();
  assert.deepEqual(heard, [], "the same again is no news");
  for (const bar of [2, 3]) {
    tellKept("bar", bar);
    await settle();
  }
  tellKept("lamp", "on");
  await settle();
  assert.deepEqual(heard.sort(), ["page", "strip", "strip", "strip"]);
  assert.deepEqual([toldKept("bar"), host.state.shared.bar], [3, 1]);
  t.mock.timers.tick(59_000);
  saveKept();
  assert.equal(host.state.shared.bar, 1);
  t.mock.timers.tick(1_000);
  saveKept();
  assert.deepEqual([host.state.shared.bar, host.state.shared.lamp], [3, "on"]);
  host.state.shared.bar = 4; // From another start, say.
  assert.equal(toldKept("bar"), 4);
});

test("a list goes in shared state at once when what's shown of it changed, and waits when only the rest did", (t) => {
  host.reset({ window: { active: true, visible: true } });
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const says = (at, title = "Plan") => tellOrWrite("docs", [{ title, at }], (docs) => docs.map(({ title }) => title)),
    now = () => [toldKept("docs")[0], host.state.shared.docs[0]].map(({ title, at }) => `${title} ${at}`);
  says(1);
  assert.deepEqual(now(), ["Plan 1", "Plan 1"], "the first is written");
  says(2);
  assert.deepEqual(now(), ["Plan 2", "Plan 1"]);
  says(3, "Plan B");
  assert.deepEqual(now(), ["Plan B 3", "Plan B 3"], "and what waited doesn't come over it");
  says(4, "Plan B");
  t.mock.timers.tick(60_000);
  saveKept();
  assert.deepEqual(now(), ["Plan B 4", "Plan B 4"]);
});

test("a list told as the same is there at once, without a write until facts are saved", () => {
  host.reset({ window: { active: true, visible: true }, shared: {} });
  const first = [{ path: "a", at: 1 }],
    next = [{ path: "a", at: 2 }];
  tellOrWrite("rows", first, withoutTime);
  tellSame("rows", next);
  assert.equal(toldKept("rows"), next);
  assert.deepEqual(host.state.shared.rows, first);
  saveKept(true);
  assert.deepEqual(host.state.shared.rows, next);
});

test("when a doc was saved is left out wherever a list has it, like on a question's picture", () => {
  host.reset({ window: { active: true, visible: true } });
  const says = (at, file = "a.png") =>
    tellOrWrite("asks", [{ at, questions: [{ picture: { file, at } }] }], withoutTime);
  says(1);
  const kept = host.state.shared.asks;
  says(2);
  assert.equal(host.state.shared.asks, kept);
  assert.equal(toldKept("asks")[0].questions[0].picture.at, 2);
  says(2, "b.png");
  assert.equal(host.state.shared.asks[0].questions[0].picture.file, "b.png");
});

test("a kept fact is saved as someone turns to another app, and as its panel closes", () => {
  host.reset({ window: { active: true, visible: true } });
  tellKept("place", 1);
  saveKept(true);
  assert.equal(host.state.shared.place, 1);
  tellKept("place", 2);
  saveKept();
  assert.equal(host.state.shared.place, 1);
  host.state.window.active = false;
  saveKept();
  assert.equal(host.state.shared.place, 2);
});

test("a fact that's saved in a step that had read it is what the rest of that step reads", async () => {
  const { oneRead } = await import("./one-read.js"); // The copy that tell.js has.
  host.reset({ window: { active: true, visible: true }, shared: { place: 1 } });
  oneRead(() => {
    assert.equal(toldKept("place"), 1);
    tellKept("place", 2);
    saveKept(true);
    assert.equal(toldKept("place"), 2);
  });
});

test("a panel that's gone isn't kept in memory by what it listened for", async () => {
  setFlagsFromString("--expose-gc");
  const collect = runInNewContext("gc"),
    cx = { spawn: (task) => void task(cx) },
    heard = [];
  const open = (name) => {
    const view = { docs: new Array(1000).fill(name) };
    hear(view, cx, ["never told"], () => heard.push(view.docs[0]));
    return view;
  };
  const stays = open("stays"),
    gone = (() => new WeakRef(open("gone")))();
  await settle(); // A WeakRef holds on to what it's for until then.
  collect();
  assert.equal(gone.deref(), undefined);
  tellKept("never told", 1);
  await settle();
  assert.deepEqual(heard, ["stays"], "one that's still there hears of it");
  assert.ok(stays);
});

test("while you're in another app what's kept is saved as you leave, and then every so often instead of each second", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1.7e12 });
  host.reset({ window: { active: true, visible: true } });
  saveKept(true);
  saveKept();
  let saves = 0,
    last;
  const pass = (seconds) => {
    for (let i = 0; i < seconds; i++) {
      t.mock.timers.tick(1000);
      tellKept("counted", (last = Date.now())); // A session at work changes one of them all the time.
      const was = host.state.shared.counted;
      saveKept();
      if (host.state.shared.counted !== was) saves++;
    }
  };
  pass(10);
  assert.equal(saves, 0, "at the window it waits its minute");
  host.state.window.active = false;
  pass(1);
  assert.deepEqual([saves, host.state.shared.counted], [1, last], "as you leave");
  pass(60);
  assert.equal(saves, 3);
});

test("the minute's save waits while a page slides in, also with the clock put back, and one as a panel closes doesn't", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1.8e12 });
  host.reset({ window: { active: true, visible: true } });
  saveKept(true);
  tellKept("slid", 1);
  t.mock.timers.tick(61_000);
  holdStill(260);
  saveKept();
  assert.equal(host.state.shared.slid, undefined);
  t.mock.timers.tick(260);
  saveKept();
  assert.equal(host.state.shared.slid, 1);
  tellKept("slid", 2);
  t.mock.timers.tick(61_000);
  holdStill(3_600_000);
  saveKept();
  assert.equal(host.state.shared.slid, 2, "no slide takes that long");
  tellKept("slid", 3);
  holdStill(260);
  saveKept(true);
  assert.equal(host.state.shared.slid, 3);
  holdStill(0);
});

test("a note that many panels read draws the ones whose last draw read it, and Herdr hears of it only with the minute's save", async (t) => {
  const { follow } = await import("./lists.js"),
    { inDraw } = await import("./one-read.js"); // The copies that tell.js has.
  const { tellReaders } = await import("./tell.js");
  t.mock.timers.enable({ apis: ["Date"], now: 1.9e12 });
  host.reset({ window: { active: true, visible: true }, shared: {} });
  saveKept(true);
  const drawn = [];
  const panel = (name, draw) => {
    const motion = { used: new Set(), own: null },
      cx = {
        notify: (row) => drawn.push(row ? `${name}'s ${row}` : name),
        spawn: (task) => void task(cx),
        timer: { every() {}, after: (_ms, run) => run(cx) },
      },
      draws = (what = draw, on = motion) => {
        on.used = new Set();
        inDraw(what, on.used);
        follow(on, cx);
      };
    draws();
    return { draws, row: (id, what) => draws(what, { used: new Set(), own: { entity: id, list: { motion } } }) };
  };
  const marks = () => toldKept("marks");
  tellReaders("marks", { a: "wrong" });
  assert.deepEqual(host.state.shared.marks, { a: "wrong" }, "the first there ever is");
  const tabs = panel("tabs", marks);
  panel("page", () => toldKept("projects"));
  panel("list", () => toldKept("projects")).row("row", marks);
  const writes = host.state.shared.marks;
  tellReaders("marks", { a: "done" });
  await settle();
  assert.deepEqual(drawn.splice(0).sort(), ["list's row", "tabs"]);
  assert.deepEqual([toldKept("marks"), host.state.shared.marks], [{ a: "done" }, writes]);
  tabs.draws(() => {}); // It no longer shows them.
  tellReaders("marks", {});
  await settle();
  assert.deepEqual(drawn.splice(0), ["list's row"]);
  t.mock.timers.tick(61_000);
  saveKept();
  assert.deepEqual(
    host.state.shared.marks,
    writes,
    "a save draws every panel, and the next start works them out again",
  );
  tellKept("place", 7);
  t.mock.timers.tick(59_000);
  saveKept();
  assert.deepEqual(host.state.shared.marks, writes);
  t.mock.timers.tick(1000);
  saveKept();
  assert.deepEqual(
    [host.state.shared.marks, host.state.shared.place],
    [{}, 7],
    "they go with one that something else needs",
  );
  tellReaders("marks", { a: "idle" });
  host.state.window.active = false;
  saveKept();
  assert.deepEqual(host.state.shared.marks, { a: "idle" }, "and as you leave");

  const { setReadingFont } = await import("./reading-font.js"),
    { pageFont } = await import("./page.js"),
    { uiFont } = await import("./interface-font.js");
  await settle();
  drawn.length = 0;
  panel("sidebar", () => {
    uiFont();
    toldKept("projects");
  });
  panel("Docs", pageFont);
  panel("Today", pageFont);
  setReadingFont({ font: "libron", serif: "literata" });
  await settle();
  assert.deepEqual(drawn.splice(0).sort(), ["Docs", "Today"]);
  setReadingFont({ font: "libron", serif: "literata" });
  await settle();
  assert.deepEqual(drawn, []);
});

test("while Herdr starts what's kept is saved within seconds, since scripts wait for it", (t) => {
  const { since } = globalThis.tcWrote;
  t.after(() => (globalThis.tcWrote.since = since));
  t.mock.timers.enable({ apis: ["Date"], now: 2e12 });
  globalThis.tcWrote.since = Date.now();
  host.reset({ window: { active: true, visible: true }, shared: {} });
  saveKept(true);
  const waits = () => {
    tellKept("who", Date.now());
    t.mock.timers.tick(3000);
    saveKept();
    return host.state.shared.who === toldKept("who") && !globalThis.tcKept.facts.size;
  };
  assert.equal(waits(), true);
  t.mock.timers.tick(60_000);
  assert.equal(waits(), false);
});

test("what an older version of this kept still goes within its own minute, whatever is kept after the update", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1.95e12 });
  host.reset({ window: { active: true, visible: true }, shared: {} });
  saveKept(true);
  tellKept("place", 1);
  delete globalThis.tcKept.refresh;
  delete globalThis.tcKept.matters;
  t.mock.timers.tick(59_000);
  tellKept("another", 2);
  t.mock.timers.tick(1000);
  saveKept();
  assert.deepEqual([host.state.shared.place, host.state.shared.another], [1, 2]);
  tellKept("place", 3);
  delete globalThis.tcKept.refresh; // The version that knew when a save mattered, before a refresh could wait.
  t.mock.timers.tick(60_000);
  saveKept();
  assert.equal(host.state.shared.place, 3);
});
