import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { find, findAll, host, loadMod, text, theme } from "../test/fake-host.mjs";
import { tempFolder } from "../test/temp-folder.mjs";
import { ACTIVITY_DIR, dayFile, dayOf } from "./activity.js";

const line = (id, at = new Date()) =>
  `${JSON.stringify({ id, at: at.toISOString(), kind: "shipped", title: `Work ${id}` })}\n`;
async function logs(lines) {
  const home = tempFolder("activity-view-"),
    folder = join(home, ACTIVITY_DIR),
    file = join(folder, dayFile(dayOf(Date.now()))),
    changes = [];
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, lines.map((id) => line(id)).join(""));
  host.reset({
    home,
    readTextFile: async (path) => readFileSync(path, "utf8"),
    watchFolder: () => new Promise((resolve) => changes.push(resolve)),
  });
  return {
    ...(await loadMod("../shared/activity-view.js")),
    folder,
    add: (id) => appendFileSync(file, line(id)),
    changed: () => changes.splice(0).forEach((tell) => tell()),
  };
}
// Once all that waits for no disk has run.
const soon = () => new Promise(setImmediate);
// A `cx` that stays at its first pause, or the one that's `at`, until `go`, for a look that another overtakes. `paused` says it's there,
// however long the disk took.
function held(cx, at = 1) {
  const paused = Promise.withResolvers(),
    { promise, resolve: go } = Promise.withResolvers();
  let pauses = 0;
  const sleep = (ms) => (++pauses === at ? (paused.resolve(), promise) : cx.sleep(ms));
  return { cx: { ...cx, sleep }, paused: paused.promise, go };
}

test("the board, recent answers, requests and both Activity lists check at different times and a restart replaces its timer", async () => {
  const { LogReader, ActivityLog } = await logs(["a"]),
    { checkFolder } = await loadMod("../shared/where.js"),
    timers = new Set(),
    add = (ms, fn) => {
      const timer = { ms, fn, cancel: () => timers.delete(timer) };
      timers.add(timer);
      return timer;
    },
    cx = {
      timer: { every: add, after: add },
      spawn: (fn) => fn(cx),
      sleep: () => new Promise(() => {}), // intentional wait: none of them reads here
    };
  host.state.window.visible = false;
  checkFolder(cx, () => assert.fail("hidden"));
  const readers = [
    new LogReader(1),
    new LogReader(7),
    new ActivityLog(7, undefined, null, "the sidebar"),
    new ActivityLog(7, undefined, null, "the page"),
  ];
  for (const log of [...readers, readers[0]]) LogReader.prototype.watch.call(log, cx, () => new Promise(() => {}));
  const checks = [...timers].filter(({ ms }) => ms <= 30_000);
  assert.equal(checks.length, 5);
  assert.equal(new Set(checks.map(({ ms }) => ms)).size, 5, "no two checks start together");
  for (const timer of checks) {
    if (timer.ms === 30_000) continue;
    timers.delete(timer);
    timer.fn(cx);
  }
  assert.equal([...timers].filter(({ ms }) => ms === 30_000).length, 5);
  readers[0].check.cancel();
  assert.equal([...timers].filter(({ ms }) => ms === 30_000).length, 4);
});

test("Activity catches a missed entry without waking the reader for the same days", async () => {
  const { LogReader, add } = await logs(["a"]),
    log = new LogReader(1),
    loads = [],
    timers = [],
    cx = {
      timer: { every: (ms, fn) => timers.push([ms, fn]), after: (ms, fn) => timers.push([ms, fn]) },
      spawn: (fn) => fn(cx),
      sleep: async () => {},
    };
  const loaded = Promise.withResolvers();
  log.watch(cx, async () => {
    loads.push((await log.lines(cx)).length);
    loaded.resolve();
  });
  await loaded.promise;
  await soon();
  const tick = async () => {
    await timers.findLast(([ms]) => ms <= 30_000)[1](cx);
  };
  await tick();
  add("b");
  host.state.window.visible = false;
  await tick();
  assert.deepEqual(loads, [1]);
  host.state.window.visible = true;
  await tick();
  await tick();
  assert.deepEqual(loads, [1, 2]);
});

test("a quiet Activity page keeps its rows across ticks and draws only the new entry", async () => {
  const { ActivityLog, add } = await logs(["a"]),
    log = new ActivityLog(7),
    timers = [],
    ready = Promise.withResolvers();
  let draws = 0;
  const cx = {
    timer: { every: (ms, fn) => timers.push([ms, fn]), after: (ms, fn) => timers.push([ms, fn]) },
    spawn: (fn) => fn(cx),
    sleep: async () => {},
    notify() {
      draws++;
      ready.resolve();
    },
  };
  log.watch(cx);
  await ready.promise;
  await soon();
  const tick = () => timers.findLast(([ms]) => ms >= 25_000 && ms <= 30_000)[1](cx),
    first = log.entries;
  draws = 0;
  await tick(cx);
  assert.equal(draws, 0);
  assert.equal(log.entries, first);
  add("b");
  await tick(cx);
  assert.equal(log.entries.length, 2);
  assert.ok(draws > 0);
  draws = 0;
  await tick(cx);
  assert.equal(draws, 0);
});

test("lines that come close together are read once, and those that keep coming after three seconds", async (t) => {
  const { LogReader, changed } = await logs(["a"]);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const naps = [];
  let loads = 0;
  new LogReader(1).watch({ sleep: () => new Promise((resolve) => naps.push(resolve)) }, async () => void loads++);
  await soon();
  assert.equal(loads, 1);
  for (let i = 0; i < 5; i++) {
    changed();
    await soon();
  }
  assert.equal(loads, 1, "not while they still come");
  naps.at(-1)();
  await soon();
  assert.equal(loads, 2);
  for (let i = 0; i < 4; i++) {
    t.mock.timers.tick(1000);
    changed();
    await soon();
  }
  assert.equal(loads, 3, "one that never rests is read anyway");
});

test("a read of the log that Herdr cut off leaves the next one heard", async () => {
  const { LogReader, changed } = await logs(["a"]),
    late = [];
  let loads = 0;
  new LogReader(1).watch({ sleep: async () => {}, timer: { after: (_, fn) => void late.push(fn) } }, () =>
    ++loads === 1 ? new Promise(() => {}) : Promise.resolve(),
  );
  await soon();
  assert.equal(loads, 1);
  late.at(-1)();
  await soon();
  assert.equal(loads, 2);
  changed();
  await soon();
  assert.equal(loads, 3);
});

test("two pages have what the log says from one working out, until it says more", async () => {
  const { ActivityLog, add } = await logs(["a"]),
    cx = { notify() {}, spawn() {}, sleep: async () => {} },
    [one, other, short] = [new ActivityLog(7), new ActivityLog(7), new ActivityLog(1)];
  await Promise.all([one, other, short].map((log) => log.load(cx)));
  assert.deepEqual(
    one.entries.map(({ id }) => id),
    ["a"],
  );
  assert.equal(other.entries, one.entries);
  const was = one.entries;
  add("b");
  await other.load(cx);
  assert.equal(one.entries, was);
  assert.deepEqual(other.entries.map(({ id }) => id).sort(), ["a", "b"]);
  assert.ok(other.entries.includes(was[0]), "what the new line says nothing of isn't worked out again");
});

test("a new reader shows the last complete list while it works out its own", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "TC_LOG_CODE", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  Object.assign(globalThis, { TC_CARRIES_ON: true, TC_LOG_CODE: "a" });
  let made = 0;
  const makes = async ({ entries }) => ({ many: entries.length, nth: ++made }),
    cx = { notify() {}, spawn() {}, sleep: async () => {} },
    was = await logs(["a"]),
    [side, page, row] = [
      new was.ActivityLog(7),
      new was.ActivityLog(7, undefined, makes, "the page"),
      new was.ActivityLog(7, undefined, async () => "a row", "the sidebar"),
    ];
  await Promise.all([side, page, row].map((log) => log.load(cx)));
  assert.deepEqual([page.made.many, row.made], [1, "a row"], "each has what it made itself");

  const same = await loadMod("../shared/activity-view.js"),
    [sideNow, pageNow, rowNow] = [
      new same.ActivityLog(7),
      new same.ActivityLog(7, undefined, makes, "the page"),
      new same.ActivityLog(7, undefined, async () => "a row", "the sidebar"),
    ];
  for (const log of [sideNow, pageNow]) assert.deepEqual([log.ready, log.entries], [true, side.entries]);
  assert.deepEqual([pageNow.made, rowNow.made], [{ many: 1, nth: 1 }, "a row"]);
  assert.equal(new same.ActivityLog(7, undefined, makes, "another").ready, false, "nor is one's ever another's");
  await pageNow.load(cx);
  assert.equal(pageNow.entries, side.entries, "the log isn't worked out twice");
  was.add("b");
  await pageNow.load(cx);
  assert.deepEqual([pageNow.entries.length, pageNow.made.many], [2, 2]);

  globalThis.TC_LOG_CODE = "b";
  const newer = await loadMod("../shared/activity-view.js"),
    log = new newer.ActivityLog(7),
    next = new newer.ActivityLog(7, undefined, makes, "the page"),
    sidebar = new newer.ActivityLog(7, undefined, async () => "new row", "the sidebar");
  assert.deepEqual([next.ready, next.entries, next.made], [true, pageNow.entries, pageNow.made]);
  assert.deepEqual([sidebar.ready, sidebar.made], [true, "a row"]);
  assert.equal(new newer.ActivityLog(1, undefined, makes, "the page").ready, false);
  assert.equal(new newer.ActivityLog(7, undefined, makes, "other").ready, false);
  await log.load(cx);
  assert.notEqual(log.entries, pageNow.entries);
  assert.deepEqual(log.entries, pageNow.entries);
  assert.deepEqual(new newer.ActivityLog(7, undefined, makes, "the page").made, pageNow.made);
  was.add("c");
  await next.load(cx);
  assert.equal(next.made.many, 3);
  assert.equal(pageNow.made.many, 2);
});

test("once a panel has read the log itself nothing takes it back, also where that says the same as what it was handed", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "TC_LOG_CODE", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  Object.assign(globalThis, { TC_CARRIES_ON: true, TC_LOG_CODE: "a" });
  const { giveBack } = await import("./carry-on.js"),
    { ActivityLog } = await logs(["a"]),
    cx = { notify() {}, spawn() {}, sleep: async () => {} };
  await new ActivityLog(7).load(cx);
  const next = new ActivityLog(7);
  assert.equal(next.ready, true);
  await next.load(cx);
  giveBack();
  assert.deepEqual([next.ready, next.entries.length], [true, 1]);
});

test("days only a closed page asked for are let go, so a search doesn't leave its 90 in memory", async () => {
  const { ActivityLog, folder } = await logs(["today"]),
    cx = { notify() {}, spawn() {}, sleep: async () => {} };
  for (let i = 1; i < 10; i++) {
    const at = new Date(Date.now() - i * 24 * 60 * 60_000);
    writeFileSync(join(folder, dayFile(dayOf(at))), line(`day-${i}`, at));
  }
  const side = new ActivityLog(2),
    page = new ActivityLog(90);
  await page.load(cx);
  await side.load(cx);
  assert.equal(side.held.read.size, 10);
  for (const ref of page.held.readers) if (ref.deref() === page) page.held.readers.delete(ref); // As once it's gone from memory.
  await side.load(cx);
  assert.equal(side.held.read.size, 3);
});

test("a page that asks for more days has each read once, and one that asks while it reads has them all", async () => {
  const { ActivityLog, folder } = await logs(["today"]),
    cx = { notify() {}, spawn() {}, sleep: async () => {} };
  for (let i = 1; i < 10; i++) {
    const at = new Date();
    at.setDate(at.getDate() - i); // Not by 24 hours, since a day the clocks change in is longer or shorter.
    writeFileSync(join(folder, dayFile(dayOf(at))), line(`day-${i}`, at));
  }
  const page = new ActivityLog(7),
    first = page.load(cx);
  page.days = 90;
  await first;
  await page.load(cx);
  assert.equal(page.entries.length, 10);
  assert.equal(page.more, false);
  const [was, now] = [await page.byDay(), await page.byDay()];
  assert.ok(was.days.every((lines, i) => lines === now.days[i]));
});

test("the empty page's retry stays quiet when the log arrives one turn after the first draw", async () => {
  const { ActivityLog, ENDED_MS } = await logs(["a"]),
    log = new ActivityLog(7),
    later = [],
    shown = Promise.withResolvers(),
    { byDay } = log;
  let draws = 0;
  const cx = {
    notify() {
      draws++;
      if (log.ready) shown.resolve();
    },
    spawn() {},
    sleep: async () => {},
    timer: { after: (ms, then) => later.push([ms, then]) },
  };
  log.byDay = async (...args) => {
    const days = await byDay.apply(log, args);
    log.awake(cx); // The page draws just before the read comes back.
    await soon();
    return days;
  };
  log.watch(cx);
  await shown.promise;
  const before = draws;
  later.find(([ms]) => ms === ENDED_MS)[1](cx);
  assert.equal(draws, before);
});

test("a look the app ended partway is started again by a later draw, in place of the one before", async (t) => {
  let draws = 0;
  const { ActivityLog, add, changed } = await logs(["a"]),
    log = new ActivityLog(7),
    started = [],
    later = [],
    cx = {
      notify: () => draws++,
      spawn: (work) => started.push(work),
      sleep: async () => {},
      timer: { after: (ms, then) => later.push([ms, then]) },
    };
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const said = log.said;
  log.said = () => new Promise(() => {}); // Ended by the app: it never settles.
  log.watch(cx);
  log.awake(cx);
  log.awake(cx);
  assert.equal(started.length, 0, "it can still come");
  assert.equal(later.length, 1, "an empty page looks again by itself");
  for (let i = 0; i < 3; i++) {
    t.mock.timers.tick(8000);
    log.awake(cx);
    assert.equal(
      started.length,
      i ? 0 : 1,
      "each waits longer than the one before, or a disk that gives nothing has them pile up",
    );
    if (i) t.mock.timers.tick(8000 * (2 ** i - 1));
    later.shift()[1](cx);
    assert.equal(draws, i + 1, "the still-empty page asks for a draw");
    log.awake(cx);
    started.shift()(cx); // Ended as well.
    log.awake(cx);
    assert.equal(later.length, 1, "and again, for as long as it's empty");
  }
  log.said = said;
  await log.load(cx); // A search's own, which says nothing of the watch.
  started.length = 0;
  t.mock.timers.tick(8000 * 2 ** 3);
  log.awake(cx);
  log.awake(cx);
  assert.equal(started.length, 1, "once");
  const looked = Promise.withResolvers(),
    { load } = log;
  log.load = (cx) => load.call(log, cx).finally(looked.resolve);
  started[0](cx);
  await looked.promise;
  await soon();
  let loads = 0;
  log.load = async () => void loads++;
  add("b");
  changed();
  await soon();
  assert.equal(loads, 1, "one watch, however often it was started");
  log.load = () => new Promise(() => {});
  t.mock.timers.tick(8000);
  log.awake(cx);
  assert.equal(started.length, 1, "not after one that ended well");
  log.began = Date.now();
  t.mock.timers.tick(8000);
  log.awake(cx);
  assert.equal(started.length, 2, "which is what the next wait starts over from");
});

test("the days of the log are read side by side, and a file that can't be read for a moment takes nothing off the list", async () => {
  const { ActivityLog, folder, add } = await logs(["a"]),
    cx = { notify() {}, spawn() {}, sleep: async () => {} },
    log = new ActivityLog(7),
    { readTextFile } = host.state;
  for (const day of ["2020-01-01", "2020-01-02"]) writeFileSync(join(folder, dayFile(day)), line(day, new Date(day)));
  let now = 0,
    most = 0;
  host.state.readTextFile = async (path) => {
    most = Math.max(most, ++now);
    await soon();
    now--;
    return readTextFile(path);
  };
  await log.load(cx);
  assert.equal(most, 3);
  const ids = () => log.entries.map(({ id }) => id).sort();
  assert.equal(ids().length, 3);
  add("b");
  host.state.readTextFile = async () => {
    throw new Error("in use");
  };
  await log.load(cx);
  assert.equal(ids().length, 3, "what was there stays up");
  host.state.readTextFile = readTextFile;
  await log.load(cx);
  assert.equal(ids().length, 4);

  // At the first look there's nothing to fall back on, so a file that's shut for a moment has a few more goes.
  const { ActivityLog: Fresh, folder: at } = await logs(["a"]),
    read = host.state.readTextFile;
  let goes = 0;
  host.state.readTextFile = async (path) => {
    if (++goes < 3) throw new Error("in use");
    return read(path);
  };
  const first = new Fresh(7);
  await first.load(cx);
  assert.equal(first.entries.length, 1);

  // One that stays shut never hides the other days, nor holds up each look after the first.
  writeFileSync(join(at, dayFile("2020-01-01")), line("old", new Date("2020-01-01")));
  goes = 0;
  host.state.readTextFile = async (path) => {
    if (!path.includes("2020-01-01")) return read(path);
    goes++;
    throw new Error("in use");
  };
  await first.load(cx);
  assert.deepEqual([first.ready, first.entries.length, goes], [true, 1, 4]);
  await first.load(cx);
  assert.equal(goes, 5);
});

test("a day whose file stays shut is looked at again by itself, three times and no more, until something is added", async () => {
  const { ActivityLog, changed } = await logs(["a"]),
    { readTextFile, watchFolder } = host.state;
  let waits = 0,
    looks = 0;
  host.state.watchFolder = (dir) => (waits++, watchFolder(dir));
  host.state.readTextFile = async () => {
    throw new Error("in use");
  };
  const log = new ActivityLog(1),
    cx = { notify() {}, spawn() {}, sleep: async () => {} },
    { load } = log;
  log.load = (cx) => (looks++, load.call(log, cx));
  log.watch(cx, (cx) => log.load(cx));
  const looked = async (many) => {
    for (let i = 0; i < 200 && looks < many; i++) await new Promise((go) => setTimeout(go, 5));
    await soon();
  };
  await looked(4);
  assert.deepEqual([looks, waits, log.entries.length], [4, 1, 0], "with the one wait for the folder it already had");
  host.state.readTextFile = readTextFile;
  changed();
  await looked(5);
  for (let i = 0; i < 200 && !log.entries.length; i++) await new Promise((go) => setTimeout(go, 5)); // A slow disk is still at the read.
  assert.deepEqual([looks, log.entries.length], [5, 1]);
});

test("five pages that look again for ten minutes leave few reads waiting on a disk that gives nothing, and all go on once it does", async (t) => {
  const { ActivityLog, folder } = await logs(["a"]),
    { readTextFile } = host.state;
  for (let day = 1; day < 8; day++) writeFileSync(join(folder, dayFile(`2020-01-0${day}`)), "{}\n");
  let open = 0;
  const never = () => new Promise(() => open++);
  Object.assign(host.state, { readTextFile: never, watchFolder: never });
  const cx = {
      notify() {},
      spawn: (work) => void work(cx),
      sleep: async () => {},
      timer: { after() {} },
    },
    pages = Array.from({ length: 5 }, () => new ActivityLog(7));
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const go = async (seconds) => {
    for (let i = 0; i < seconds; i++) {
      t.mock.timers.tick(1000);
      for (const page of pages) page.awake(cx);
      await new Promise(setImmediate);
    }
  };
  for (const page of pages) page.watch(cx);
  const first = pages.length * 9; // Each watches the folder and reads its eight days, once the disk has listed them.
  while (open < first) await soon();
  await go(600);
  assert.ok(open - first <= 14, `${open - first} more than the first looks`);
  host.state.readTextFile = readTextFile;
  // The clock isn't real and the files are, so each step waits for them.
  for (let i = 0; i < 300 && !pages.every((page) => page.ready); i++) {
    await go(10);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.ok(pages.every((page) => page.ready));
});

test("what was next and what needed you leave a day's few words with the day, though the log wasn't read again", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() }); // Or the day could be over by the time it's asked for.
  const { ActivityLog, folder } = await logs(["a"]),
    day = dayOf(Date.now()),
    recap = { theme: "What it was about", highlights: [{ says: "One", link: "ask-1" }] },
    summary = { now: "New", next: "Next", you: "You", ...recap },
    log = new ActivityLog(7);
  appendFileSync(
    join(folder, dayFile(day)),
    `${JSON.stringify({ id: "summary-1", at: new Date().toISOString(), day, summary })}\n`,
  );
  await log.load({ notify() {}, spawn() {}, sleep: async () => {} });
  const { at, ...today } = log.summaryOf(day);
  assert.deepEqual(today, { now: "New", next: "Next", you: "You", recap: { ...recap, at } });
  assert.deepEqual(log.summaryOf(day, "2999-01-01"), { now: "New", at, recap: { ...recap, at } });
  assert.equal(log.summaryOf("2000-01-01"), undefined);
});

test("a request goes by what's in the Inbox now, not by the copy kept once a minute", async () => {
  const { ActivityLog } = await logs([]),
    { NEEDS } = await loadMod("../shared/home-data.js"),
    { tell, keepLater } = await loadMod("../shared/tell.js"),
    log = new ActivityLog(1),
    items = [{ kind: "question", number: "227", onBoard: true }],
    stands = () => (log.hear(), log.asks[0].stands);
  const ask = { id: "ask-1", at: 10, went: 10, stands: "needs-you", title: "Pick a mood", more: "", by: "hq" };
  Object.assign(log, { wanted: [{ ...ask, links: [], questions: ["227"] }] });
  log.answers = [{ id: "227", doc: null, at: 20, back: true }];
  keepLater(NEEDS, { items });
  tell(NEEDS, { items: [] });
  assert.equal(stands(), "working", "you just sent it back");
  keepLater(NEEDS, { items: [] });
  tell(NEEDS, { items });
  assert.equal(stands(), "needs-you", "it's asked again");
  tell(NEEDS, undefined);
});

test("the log is read once for all who show it, and leaves memory with the last of them", async () => {
  setFlagsFromString("--expose-gc");
  const { LogReader } = await logs(["a"]),
    collect = runInNewContext("gc"),
    show = async () => {
      const readers = [new LogReader(1), new LogReader(1)],
        [mine, others] = [await readers[0].lines(), await readers[1].lines()];
      assert.equal(mine[0], others[0], "the very same line");
      return new WeakRef(mine[0]);
    };
  const line = await show();
  await soon();
  collect();
  assert.equal(line.deref(), undefined);
});

test("resting on an entry's link says what it is, and only a web page's title is asked for", async () => {
  const { linkRow, linksOf } = await logs([]),
    { Motion } = await import("./motion.js"),
    { div } = await import("gpui-kit"),
    entry = {
      kind: "shipped",
      links: ["https://example.org/a", "mailto:someone@example.com", "https://github.com/me/app/pull/12"],
    },
    motion = new Motion();
  const says = (i) => {
    const id = `e-link-${i}`,
      draw = () => div().children(linkRow(null, linksOf(motion.on(theme(), null), "e", entry)));
    draw();
    const { tips } = motion;
    tips.on = tips.want = id;
    tips.up = tips.warm = true;
    tips.over.set(id, { x: 200, y: 200, width: 100, height: 20 });
    motion.tipsWithin = 1000;
    return findAll(find(draw(), id).tipLayer, (n) => n.kind === "popup")
      .map(text)
      .join();
  };
  assert.match(says(0), /example\.org\/a.*Opens in your browser/);
  assert.match(says(1), /someone@example\.com.*Copies the address/);
  assert.match(says(2), /Pull request #12.*In me\/app on GitHub/);
  assert.deepEqual([...motion.tips.looks.keys()], ["e-link-0", "e-link-2"]);
});

const FROM_NAV = { id: "e", at: Date.now(), kind: "shipped", title: "The menu opens", more: "", links: [], by: "nav" };
test("Reply on an entry types it to the session it's from, unsent, or to HQ once that has closed", async () => {
  const session = (address, name, labels = {}) => ({
      address,
      name,
      labels,
      state: "live",
      report: {},
      status: "idle",
      program: { agent: "claude" },
    }),
    hq = session("t2", "hq", { "tc.agent": "hq" });
  const { linkRow, linksOf } = await logs([]),
    { Motion } = await import("./motion.js"),
    motion = new Motion(),
    { div } = await import("gpui-kit"),
    row = () => {
      const t = motion.on(theme(), null),
        entry = { ...FROM_NAV, links: ["https://github.com/me/app/commit/abcdef1234"] };
      return div().children(linkRow(null, linksOf(t, "e", entry, "t7")));
    },
    link = () => find(row(), "e-reply");
  for (const [terminals, to] of [
    [[hq, session("t7", "nav")], "t7"],
    [[hq], "t2"],
  ]) {
    host.state.terminals = terminals;
    host.state.focused = { tab: "tab", terminal: to };
    host.state.ran = [];
    assert.match(text(row()), /^ReplySession.*abcdef1$/);
    assert.ok(findAll(link(), (n) => n.kind === "svg").length);
    const { tips } = motion;
    tips.on = tips.want = "e-reply";
    tips.up = tips.warm = true;
    tips.over.set("e-reply", { x: 200, y: 200, width: 100, height: 20 });
    motion.tipsWithin = 1000;
    const tip = findAll(link().tipLayer, (n) => n.kind === "popup")
      .map(text)
      .join();
    assert.match(tip, to === "t7" ? /Nav’s input/ : /HQ’s input/);
    assert.match(tip, /for you to finish and send/);
    const copied = [];
    let job;
    const cx = {
      notify() {},
      stop_propagation() {},
      spawn: (fn) => (job = fn(cx)),
      sleep: async () => {},
      read_from_clipboard: () => copied.at(-1) ?? "mine",
      write_to_clipboard: (words) => copied.push(words),
    };
    link().handlers.on_click({}, cx);
    await job;
    assert.match(copied[0], /The menu opens[^]*\n\n$/);
    assert.equal(copied.at(-1), "mine");
    assert.ok(host.ran.some(([name]) => name === "terminal.paste"));
  }
  host.state.terminals = [];
  assert.equal(link(), null, "with nobody to type it to it isn't there");
});

test("a right click on an entry copies the words it has then, after its card has closed", async () => {
  const { entryMenu, entryForChat } = await logs([]),
    { div } = await import("gpui-kit"),
    did = [];
  div()
    .map(entryMenu(FROM_NAV, () => did.push(host.ran.length)))
    .handlers.on_mouse_down({ position: { x: 10, y: 10 } }, { stop_propagation() {} });
  const [[what, { props }]] = host.ran;
  assert.deepEqual(did, [0]);
  assert.equal(what, "openOverlay");
  assert.deepEqual(props.target, { label: "Copy for chat", words: entryForChat(FROM_NAV) });
});

// Herdr's engine is one for all our panels, so the window stands still for as long as one step of this takes.
test("a long log is worked out in short steps, once for all who ask meanwhile, and an older look never comes last", async (t) => {
  const many = Array.from({ length: 1200 }, (_, i) => `w${i}`),
    { ActivityLog, add, folder } = await logs(many);
  let clock = Date.now();
  t.mock.method(Date, "now", () => (clock += 3)); // Every look at the time is 3ms on, so each step is a few of them.
  let sleeps = 0;
  const cx = { notify() {}, spawn() {}, sleep: async () => (sleeps++, new Promise((go) => setImmediate(go))) };
  const { tcStood } = globalThis,
    drew = tcStood.drew;
  const [one, two] = [new ActivityLog(3), new ActivityLog(3)];
  await Promise.all([one.load(cx), two.load(cx)]);
  assert.ok(sleeps > 5, `${sleeps} waits`);
  assert.equal(one.entries.length, many.length);
  assert.equal(one.entries, two.entries, "worked out once");
  assert.ok(drew.has("what the log says"));
  // One that starts before a line is added and one after it, however long the first takes.
  add("newest");
  const slow = held(cx),
    older = one.load(slow.cx);
  await slow.paused;
  add("last");
  await one.load(cx);
  slow.go();
  await older;
  assert.equal(one.entries.length, many.length + 2);
  assert.ok(folder);
});

test("a finished day keeps its entries without a second copy of the file, even across a replacement", async () => {
  const { LogReader } = await logs([]),
    log = new LogReader(1),
    at = new Date(),
    first = line("a", at),
    last = line("🪴", at),
    old = first + line("b", at) + last,
    changed = first + line("c", at) + last;
  const day = await log.linesOf("today", null, old);
  assert.equal(await log.linesOf("today", null, old + '{"id":"partial'), day);
  const again = await log.linesOf("today", null, changed);
  assert.deepEqual(
    again.map(({ id }) => id),
    ["a", "c", "🪴"],
  );
  const more = await log.linesOf("today", null, changed + line("d", at));
  assert.equal(more[1], again[1]);
  assert.equal(more[3].id, "d");
  assert.ok(![...log.held.read.values()].some((entry) => entry.text), "no complete file beside the parsed lines");
});

test("repeated reports share the day's words only while reading, keeping each occurrence distinct", async () => {
  const { LogReader } = await logs([]),
    log = new LogReader(1),
    at = new Date().toISOString(),
    commits = [{ sha: "abc", title: "Fix the gate", more: "A longer line that comes up in several pushes." }],
    report = (id) => `${JSON.stringify({ id, at, commits, title: "A new garden", more: "Still growing." })}\n`,
    first = report("a") + report("b");
  const seen = [],
    cx = {
      sleep: async () => {
        const one = [...log.held.read.values()][0];
        if (!one.whole) seen.push(one.words?.size);
      },
    };
  const clock = Date.now;
  let now = clock();
  let lines;
  try {
    Date.now = () => (now += 20);
    lines = await log.linesOf("today", cx, first.repeat(20));
  } finally {
    Date.now = clock;
  }
  assert.ok(seen.length && seen.every((n) => n > 0 && n <= 7), "only distinct strings in the temporary map");
  assert.equal([...log.held.read.values()][0].words, undefined);
  assert.equal(lines.length, 40);
  assert.notEqual(lines[0].commits[0], lines[1].commits[0]);
  assert.deepEqual(lines.at(-1).commits, commits);
});

test("a late read of a shorter day cannot roll back the latest complete list", async () => {
  const { LogReader, folder } = await logs([]),
    log = new LogReader(1),
    name = dayFile(dayOf(Date.now())),
    old = line("before"),
    fresh = old + line("new");
  writeFileSync(join(folder, name), fresh);
  const slow = Promise.withResolvers();
  const earlier = log.linesOf(name, null, slow.promise);
  const latest = await log.linesOf(name, null);
  slow.resolve(old);
  assert.equal(await earlier, latest);
  writeFileSync(join(folder, name), line("other"));
  assert.deepEqual(
    (await log.linesOf(name, null)).map(({ id }) => id),
    ["other"],
  );
});

test("a late read cannot replace a day another reader finished at the same length", async () => {
  const { LogReader, folder } = await logs([]),
    log = new LogReader(1),
    name = dayFile(dayOf(Date.now())),
    old = line("before"),
    fresh = line("newest"),
    slow = Promise.withResolvers();
  writeFileSync(join(folder, name), fresh);
  const earlier = log.linesOf(name, null, slow.promise);
  const latest = await log.linesOf(name, null);
  slow.resolve(old);
  assert.equal(await earlier, latest);
});

test("a day of the log is read in short pieces, which two who read it at a time share", async (t) => {
  const { LogReader, add } = await logs(Array.from({ length: 1200 }, (_, i) => "w" + i));
  let clock = Date.now();
  const jobs = [];
  let job = null;
  t.mock.method(Date, "now", () => (clock += 3));
  Object.defineProperty(globalThis.tcStood, "job", {
    configurable: true,
    get: () => job,
    set: (next) => void ((job = next), next?.name === "reading the log" && jobs.push(1)),
  });
  t.after(() => Object.defineProperty(globalThis.tcStood, "job", { configurable: true, writable: true, value: null }));
  let rests = 0;
  const cx = { sleep: () => (rests++, new Promise(setImmediate)) },
    [one, two] = [new LogReader(3), new LogReader(3)];
  const [a, b] = await Promise.all([one.lines(cx), two.lines(cx)]);
  assert.deepEqual(
    a.map(({ id }) => id),
    Array.from({ length: 1200 }, (_, i) => "w" + i),
    "each line once, in order",
  );
  assert.deepEqual(b, a);
  assert.ok(rests > 8, rests + " rests");
  const once = jobs.length;
  assert.ok(once < 80, once + " pieces");
  add("newest");
  const [day] = (await one.byDay(cx)).days.slice(-1);
  assert.equal(day.length, 1201);
  assert.equal(jobs.length, once + 1, "only what was added");
  assert.equal((await two.byDay(cx)).days.at(-1), day, "the very same list");
});

test("a day that's replaced or can't be read while another reads it in pieces is never half a day, and both end", async (t) => {
  const old = Array.from({ length: 600 }, (_, i) => "old" + i),
    { LogReader, folder } = await logs(old),
    file = join(folder, dayFile(dayOf(Date.now())));
  let clock = Date.now();
  t.mock.method(Date, "now", () => (clock += 3));
  let rests = 0;
  const cx = {
    sleep: () => {
      if (++rests > 2000) throw new Error("no end to it");
      return new Promise(setImmediate);
    },
  };
  const ids = (lines) => lines.map(({ id }) => id);
  const halfway = held(cx, 3),
    first = new LogReader(3).lines(halfway.cx);
  await halfway.paused;
  const { readTextFile } = host.state;
  host.state.readTextFile = async () => {
    throw new Error("busy");
  };
  assert.deepEqual(await new LogReader(3).lines(cx), [], "nothing, and not the part there is");
  host.state.readTextFile = readTextFile;
  const now = Array.from({ length: 600 }, (_, i) => "new" + i);
  writeFileSync(file, now.map((id) => line(id)).join(""));
  const other = held(cx),
    second = new LogReader(3).lines(other.cx);
  await other.paused; // Both are in the middle of it from here.
  [halfway, other].forEach(({ go }) => go());
  const [a, b] = await Promise.all([first, second]);
  assert.deepEqual([ids(a), ids(b)], [now, now]);
});

test("the first look at the log hurries, and a later one, with one on screen already, leaves most of the time to the window", async (t) => {
  const { ActivityLog, add } = await logs(Array.from({ length: 1200 }, (_, i) => `w${i}`)),
    log = new ActivityLog(3);
  let clock = Date.now();
  t.mock.method(Date, "now", () => (clock += 3));
  const look = async (one = log, { rested = () => {}, waits = () => {} } = {}) => {
    const rests = [];
    await one.load({
      notify() {},
      spawn() {},
      sleep: async (ms) => {
        await new Promise(setImmediate);
        if (ms > 12) return waits(); // For another's look.
        rests.push(ms);
        rested();
      },
    });
    return rests;
  };
  assert.ok((await look()).every((ms) => ms <= 1));
  add("newest");
  const later = await look();
  assert.ok(later.length > 5 && later.every((ms) => ms >= 12), later.join());
  assert.equal(log.entries.length, 1201);
  // A page that opens has nothing yet, whatever was worked out before for another.
  add("since");
  assert.ok(
    (await look(new ActivityLog(3))).every((ms) => ms <= 1),
    "a new page",
  );
  add("more");
  const rests = [],
    slow = held({ notify() {}, spawn() {}, sleep: async (ms) => void (await soon(), rests.push(ms)) }, 3),
    slowly = log.load(slow.cx);
  await slow.paused;
  await Promise.all([slowly, look(new ActivityLog(3), { waits: slow.go })]);
  assert.deepEqual([rests[0], rests.at(-1)], [12, 1], "one that joins a slow look has it hurry");
  // On a PC so busy that each rest takes long, it doesn't go on like that.
  add("last");
  const busy = await look(log, { rested: () => (clock += 500) });
  assert.deepEqual([busy[0], busy.at(-1)], [12, 1], busy.join());
});

test("a long log with pushes has a pause between its steps, each of a few pushes at most", async (t) => {
  const { ActivityLog, folder } = await logs([]),
    now = Date.now(),
    at = (i) => new Date(now - 4e6 + i * 1000).toISOString();
  writeFileSync(
    join(folder, dayFile(dayOf(now))),
    Array.from({ length: 300 }, (_, i) =>
      [
        { id: `c${i}`, at: at(i * 3), kind: "closed", by: `s${i % 9}`, title: `Close ${i}` },
        {
          id: `p${i}`,
          at: at(i * 3 + 1),
          kind: "push",
          push: "passed",
          repo: "shop",
          since: at(i * 3),
          title: `Push ${i}`,
        },
      ]
        .map((one) => `${JSON.stringify(one)}\n`)
        .join(""),
    ).join(""),
  );
  const order = [],
    cx = { notify() {}, spawn() {}, sleep: async () => void order.push("pause") };
  let clock = now,
    job = null;
  t.mock.method(Date, "now", () => (clock += 10)); // So each step is a job of its own.
  Object.defineProperty(globalThis.tcStood, "job", {
    configurable: true,
    get: () => job,
    set: (next) => void ((job = next), next?.name === "what the log says" && order.push("work")),
  });
  try {
    await new ActivityLog(3).load(cx);
  } finally {
    Object.defineProperty(globalThis.tcStood, "job", { configurable: true, writable: true, value: null });
  }
  const works = order.filter((one) => one === "work").length;
  assert.ok(works > 30, `${works} steps`);
  assert.equal(order.join().includes("work,work"), false, "a pause after each");
});

test("a long log that changed nothing you see is compared in short steps, and one that did stops at the first that differs", async (t) => {
  const many = Array.from({ length: 1200 }, (_, i) => `w${i}`),
    { ActivityLog } = await logs(many);
  const cx = { notify() {}, spawn() {}, sleep: async () => {} },
    log = new ActivityLog(3);
  await log.load(cx);
  let steps = 0,
    clock = Date.now(),
    job = null;
  t.mock.method(Date, "now", () => (clock += 1));
  Object.defineProperty(globalThis.tcStood, "job", {
    configurable: true,
    get: () => job,
    set: (next) => void ((job = next), next?.name === "comparing the log" && steps++),
  });
  t.after(() => Object.defineProperty(globalThis.tcStood, "job", { configurable: true, writable: true, value: null }));
  const copy = structuredClone(log.entries);
  assert.equal(await log.alike(copy, cx), true);
  assert.ok(steps > 20, `${steps} steps`);
  steps = 0;
  copy[0].title = "another";
  assert.equal(await log.alike(copy, cx), false);
  assert.equal(steps, 1);
  assert.equal(await log.alike(copy.slice(1), cx), false);
});

test("the last answers and the requests come from one read, so neither shows without the other", async () => {
  const { LogReader, folder } = await logs(["a"]),
    file = join(folder, dayFile(dayOf(Date.now()))),
    answer = (pick) =>
      appendFileSync(
        file,
        `${JSON.stringify({ id: `d-${pick}`, at: new Date().toISOString(), kind: "decided", by: "bot", title: `7: ${pick}`, more: `7. Color. Picked ${pick}.`, answers: [{ id: "7", key: "7", title: "Color", pick, doc: "~/docs/a/plan.md" }] })}\n`,
      );
  answer("a");
  const log = new LogReader(3),
    cx = { notify() {}, spawn() {}, sleep: async () => {} };
  const was = await log.said(cx);
  assert.deepEqual([was.latest.map(({ pick }) => pick), was.answers.length], [["a"], 1]);
  answer("b");
  const now = await log.said(cx);
  assert.deepEqual([now.latest.map(({ pick }) => pick), now.answers.length], [["b"], 2]);
});

test("a clock that was set back doesn't leave a panel waiting for one that closed", async (t) => {
  const { ActivityLog } = await logs(["a", "b"]);
  const closed = held({ notify() {}, spawn() {} });
  let clock = Date.now(),
    waits = 0;
  t.mock.method(Date, "now", () => (clock += 9));
  new ActivityLog(3).load(closed.cx);
  await closed.paused;
  clock -= 3_600_000;
  const two = new ActivityLog(3),
    stuck = Promise.withResolvers();
  const cx = {
    ...closed.cx,
    sleep: () => (++waits > 100 ? (stuck.resolve(), new Promise(() => {})) : soon()),
  };
  await Promise.race([two.load(cx), stuck.promise]);
  assert.equal(two.entries.length, 2);
});

test("an older look that ends last isn't kept over the newer one", async (t) => {
  let clock = Date.now();
  t.mock.method(Date, "now", () => (clock += 3));
  const { ActivityLog, add } = await logs(Array.from({ length: 1200 }, (_, i) => `w${i}`)),
    quick = { notify() {}, spawn() {}, sleep: soon };
  const slow = held(quick),
    old = new ActivityLog(3);
  await old.lines(quick); // Or it would pause while it still reads, and have the new line as well.
  const older = old.said(slow.cx);
  await slow.paused;
  add("newest");
  const fresh = new ActivityLog(3);
  await fresh.load(quick);
  slow.go();
  await older;
  const third = new ActivityLog(3);
  await third.load(quick);
  assert.equal(third.entries, fresh.entries, "worked out once");
});

test("what a panel had begun to work out as it closed is done by another", async (t) => {
  const { ActivityLog } = await logs(["a", "b"]);
  const closed = held({ notify() {}, spawn() {} }),
    [one, two] = [new ActivityLog(3), new ActivityLog(3)];
  let clock = Date.now();
  t.mock.method(Date, "now", () => (clock += 100));
  one.load(closed.cx);
  await closed.paused;
  await two.load({ ...closed.cx, sleep: soon });
  assert.equal(two.entries.length, 2);
});

test("a log that can't be read says so until it can, and one that was never written is only empty", async (t) => {
  const { ActivityLog, folder } = await logs([]);
  // Even an empty log can yield to the window on a busy runner.
  let clock = Date.now();
  t.mock.method(Date, "now", () => (clock += 9));
  let drawn = 0;
  const watch = (log) => {
    const ready = Promise.withResolvers(),
      failed = Promise.withResolvers();
    log.watch({
      notify() {
        drawn++;
        if (log.failed) failed.resolve();
        else if (log.ready) ready.resolve();
      },
      spawn() {},
      sleep: soon,
    });
    return { ready: ready.promise, failed: failed.promise };
  };
  const log = new ActivityLog(3);
  rmSync(folder, { recursive: true });
  await watch(log).ready;
  assert.deepEqual([log.ready, log.failed], [true, false], "none was ever written");
  writeFileSync(folder, "not a folder");
  const other = new ActivityLog(3),
    seen = watch(other);
  await seen.failed;
  assert.deepEqual([other.ready, other.failed], [false, true]);
  rmSync(folder);
  mkdirSync(folder);
  drawn = 0;
  await seen.ready;
  assert.deepEqual([other.ready, other.failed], [true, false]);
  assert.ok(drawn > 0);
});

test("what HQ did has its dragon, and nobody else's does, nor one's that's only called hq", async () => {
  const { appOf } = await loadMod("../shared/activity-view.js"),
    app = { name: "Claude Code", icon: "icons/claude.svg", agent: true },
    log = {
      entries: new Map([["a", app]]),
      names: new Map([
        ["hq", app],
        ["nav", app],
      ]),
    },
    hq = { address: "t1", state: "live", program: app, labels: { "tc.agent": "hq" } },
    animal = (id, by, live = []) => appOf(log, { id, by }, new Map(live)).animal ?? null;
  for (const id of ["a", "b"]) {
    assert.equal(animal(id, "hq"), "dragon", "once it has closed");
    assert.equal(animal(id, "hq", [["hq", hq]]), "dragon");
    assert.equal(animal(id, "hq", [["hq", { ...hq, labels: {} }]]), null);
    assert.equal(animal(id, "nav", [["nav", { ...hq, labels: {} }]]), null);
  }
  assert.equal(appOf({ entries: new Map(), names: new Map() }, { id: "b", by: "hq" }, new Map()), null);
});

test("a link to a part of a doc has the doc's own name", async () => {
  const { linkName } = await logs([]);
  assert.equal(linkName("/home/me/docs/shop/plan.md#invoices"), "shop/plan");
  assert.equal(linkName("/home/me/docs/shop/plan.md"), "shop/plan");
});
