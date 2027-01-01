import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const START = 1_000_000;
// A window with its timer. `stands` holds a beat up, with what our panels drew meanwhile.
async function watched(state = {}) {
  const { BEAT_MS, beat, draws, drew } = await loadMod("../shared/stalls.js");
  globalThis.tcErrors.by.clear();
  host.reset(state);
  // In place, since every copy of the file holds the same one.
  Object.assign(globalThis.tcStood, { at: 0, draws: null, job: null, drew: new Map(), stalls: [], startedAt: START });
  let now = START + 60_000;
  beat(now);
  return {
    stands(ms, drawn = {}) {
      for (const [panel, took] of Object.entries(drawn)) {
        draws(panel);
        if (took !== "cut") drew(panel, took);
      }
      beat((now += BEAT_MS + ms));
    },
    restarts: () => (globalThis.tcStood.startedAt = now),
    said: () =>
      [...globalThis.tcErrors.by.values()].map(({ panel, says, trace }) => [
        panel,
        says.split(", ")[1],
        trace[0].split("; ")[0],
      ]),
    came: () => [...globalThis.tcErrors.by.values()][0].trace[0].split("; ").slice(1).join("; "),
  };
}
const times = (n, does) => Array.from({ length: n }, does);

test("a window that stands still again and again is told of, how fast they came and with the panel that was drawing", async () => {
  const w = await watched();
  times(19, () => w.stands(155, { "tc-docs": 120, "tc-tabs": 10 }));
  times(50, () => w.stands(60, { "tc-tabs": 60 }));
  assert.deepEqual(w.said(), []);
  w.stands(700, { "tc-docs": 600 });
  assert.deepEqual(w.said(), [
    [
      "tc-docs",
      "mostly for this",
      "a rate of 20 in 8 seconds, the longest 700ms and 3645ms in all: tc-docs took 2880ms, tc-tabs took 190ms, 575ms wasn't in what we time",
    ],
  ]);
  times(19, () => w.stands(155, { "tc-docs": 120 }));
  assert.equal([...globalThis.tcErrors.by.values()][0].count, 1, "it counts from the start again");
});

test("it says when each came, and how many of them had next to nothing of ours in them", async () => {
  const w = await watched();
  times(15, () => w.stands(150, { "tc-docs": 120 }));
  times(4, () => w.stands(200, { "tc-side": 10 }));
  w.stands(300);
  assert.match(
    w.came(),
    /^5 of them, 1100ms, with next to none of ours; they came at 00:17:40 150, (\d\d:\d\d:\d\d \d+, ){18}\d\d:\d\d:\d\d 300$/,
  );
});

test("it names one panel only when that had most of the time, and counts a draw that was cut off", async () => {
  const cause = async (ms, drawn) => {
    const w = await watched();
    times(20, () => w.stands(ms, drawn));
    return w.said()[0].slice(0, 2);
  };
  assert.deepEqual(await cause(150, { a: 22, b: 20, c: 20, d: 20 }), ["window", "for several of ours"]);
  assert.deepEqual(await cause(150, { a: 30 }), ["window", "mostly not for ours"]);
  assert.deepEqual(await cause(90, { "tc-docs": "cut", "tc-side": 30 }), ["tc-docs", "mostly for this"]);
  assert.deepEqual(await cause(90, { "tc-side": 30, "tc-docs": "cut" }), ["tc-docs", "mostly for this"]);
});

test("it names the shared facts that were written right before, since each write draws every panel", async () => {
  const w = await watched(),
    { setShared } = await loadMod("../shared/one-read.js");
  times(12, () => {
    setShared("tc.side.answers", 1);
    setShared("tc.docs.answers", 1);
    w.stands(0); // A quick beat can come between the write and the draws.
    w.stands(150);
    times(8, () => w.stands(0));
  });
  setShared("tc.docs.bar", 1);
  times(8, () => (w.stands(0), w.stands(0), w.stands(0), w.stands(150)));
  assert.match(w.said()[0][2], /, written right before: tc\.side\.answers 12 times, tc\.docs\.answers 12 times$/);
});

test("of a fact it says only the kind, since a folder or a name can follow it, and not one that came by chance", async () => {
  const w = await watched(),
    { setShared } = await loadMod("../shared/one-read.js");
  times(20, (_, i) => {
    setShared(`comments:box:C:/work/shop-${i}#drafts`, 1);
    setShared(JSON.stringify(["sidebar.width", "Late nights"]), 1);
    if (i < 4) setShared("tc.docs.bar", 1);
    if (i < 5) setShared("tc-changes.lists", 1);
    w.stands(150);
    times(3, () => w.stands(0));
  });
  assert.match(
    w.said()[0][2],
    /, written right before: comments 20 times, sidebar\.width 20 times, tc-changes\.lists 5 times$/,
  );
});

test("a few in a while, a computer that slept, panels that start and a window out of sight are no news", async () => {
  const rare = await watched();
  times(40, () => {
    rare.stands(150);
    rare.stands(60_000);
  });
  assert.deepEqual(rare.said(), []);
  const again = await watched();
  times(30, () => (again.restarts(), again.stands(900)));
  assert.deepEqual(again.said(), []);
  const hidden = await watched({ window: { platform: "windows", visible: false } });
  times(30, () => hidden.stands(900));
  assert.deepEqual(hidden.said(), []);
});

test("a panel that loads says so, and each draw says how long it took, one that throws too", async () => {
  await watched();
  const before = Date.now();
  await loadMod("../shared/stalls.js");
  assert.ok(globalThis.tcStood.startedAt >= before);
  const { Motion } = await import("./motion.js"),
    { beat } = await import("./stalls.js"),
    cx = { timer: { after() {}, every() {} }, notify() {}, spawn() {} };
  globalThis.tcStood.drew = new Map();
  new Motion().drawing(cx, () => ({}));
  assert.deepEqual([globalThis.tcStood.drew.size, globalThis.tcStood.draws], [1, null]);
  assert.throws(() =>
    new Motion().drawing(cx, () => {
      throw new Error("boom");
    }),
  );
  assert.ok(globalThis.tcStood.draws);
  beat();
  assert.equal(globalThis.tcStood.draws, null);
});

test("a job says how long it took, and one that was cut off had half a second", async (t) => {
  const w = await watched(),
    { job, partOf } = await loadMod("../shared/stalls.js"),
    { tcStood } = globalThis;
  tcStood.startedAt = START;
  t.mock.timers.enable({ apis: ["Date"], now: START });
  const takes = (ms) => () => (t.mock.timers.tick(ms), "done");
  assert.equal(
    job("reading", () => job("within it", takes(30))),
    "done",
  );
  assert.throws(() => job("failing", () => (takes(20)(), JSON.parse("{"))));
  assert.deepEqual(
    [...tcStood.drew],
    [
      ["reading", 30],
      ["failing", 20],
    ],
  );
  assert.deepEqual(tcStood.tally.get("within it, in reading"), [1, 30], "the minute's line has a job's part by itself");
  assert.equal(partOf("tc-side lists", "its rows", takes(12)), "done");
  assert.deepEqual(tcStood.tally.get("its rows, in tc-side lists"), [1, 12]);
  assert.equal(tcStood.drew.size, 2, "its draw counts for a stall already");
  const cut = () => (takes(600)(), job("c", () => "said"));
  assert.equal(
    job("a", () => job("b", cut)),
    "said",
    "one inside it that ends the outer one's record takes nothing away",
  );
  tcStood.drew.clear();
  // Cut off, a job never says it's over, and the next one can come before the beat.
  times(20, () => {
    tcStood.job = { name: "saving", from: Date.now() };
    t.mock.timers.tick(500);
    job("looking", takes(200));
    w.stands(720);
  });
  const [panel, says, trace] = w.said()[0];
  assert.deepEqual([panel, says], ["saving", "mostly for this"]);
  assert.match(trace, /saving took 10000ms, looking took 4000ms/);
  assert.equal(tcStood.job, null);
});

test("each day has a line with how often the window froze, the longest and in which hours, written once a minute", async () => {
  const files = {};
  let writes = 0,
    fails = false;
  const w = await watched({
      readTextFile: async (path) => files[path] ?? null,
      writeTextFile: async (path, text) => {
        if (fails) throw new Error("busy");
        if (path === freezesFile()) writes++;
        files[path] = text;
      },
    }),
    { freezesFile, saveDraws } = await loadMod("../shared/stalls.js"),
    days = () =>
      (files[freezesFile()] ?? "")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line)),
    from = globalThis.tcStood.at,
    { dayOf } = await loadMod("../shared/error-log.js");
  Object.assign(globalThis.tcStood, { tally: new Map(), froze: new Map(), talliedAt: from, startedAt: START });
  w.stands(60); // Too short to feel.
  w.stands(300);
  w.stands(1500);
  await saveDraws(from + 30_000);
  assert.equal(writes, 0, "not yet");
  fails = true;
  await saveDraws(from + 60_000);
  fails = false;
  await saveDraws(from + 120_000);
  await saveDraws(from + 180_000);
  assert.equal(writes, 1, "nothing froze since");
  const [day] = days();
  assert.deepEqual(
    [day.day, day.count, day.seconds, day.longest, day.hours],
    [dayOf(from), 2, 1, 1500, { [new Date(from).getHours()]: 2 }],
  );
  w.stands(200);
  await saveDraws(from + 240_000);
  assert.deepEqual([days().length, days()[0].count, days()[0].longest, days()[0].since], [1, 3, 1500, day.since]);
  files[freezesFile()] = `{"day":"1969-12-01","count":1}\n${files[freezesFile()]}{"day":"1970-0`; // The last was cut off.
  w.stands(200);
  await saveDraws(from + 300_000);
  assert.deepEqual(
    days().map(({ count }) => count),
    [4],
    "an old day is gone, and so is half a line",
  );
});

test("a stall over a second keeps what ran in it, what was written before it and how full the computer was", async () => {
  const files = {},
    w = await watched({
      readTextFile: async (path) => files[path] ?? null,
      writeTextFile: async (path, text) => void (files[path] = text),
    }),
    { freezesFile, machineIs, saveDraws } = await loadMod("../shared/stalls.js"),
    { setShared } = await loadMod("../shared/one-read.js"),
    from = globalThis.tcStood.at,
    day = () => JSON.parse(files[freezesFile()].trim().split("\n").at(-1));
  Object.assign(globalThis.tcStood, { tally: new Map(), froze: new Map(), talliedAt: from, startedAt: START });
  machineIs(null);
  w.stands(1000 - 25, { "tc-docs": 40 });
  w.stands(1000, { "tc-docs": 40 });
  machineIs({ busy: 98, memory: 100, at: globalThis.tcStood.at - 4000 });
  setShared("tc.docs.answers", 1);
  w.stands(3400, { "your picks": 3100, "tc-tabs": 9 });
  await saveDraws(from + 60_000);
  const [late, first] = day().long; // The longest first.
  assert.equal(day().long.length, 2, "one just under a second isn't kept");
  assert.deepEqual([first.ms, first.busy, first.memory], [1000, null, null], "no reading yet");
  assert.deepEqual(late, {
    at: new Date(globalThis.tcStood.at).toISOString(),
    ms: 3400,
    ran: { "your picks": 3100, "tc-tabs": 9 },
    before: ["wrote tc.docs.answers"],
    ...{ busy: 98, memory: 100, read: 7 },
  });
  // A bad day keeps its longest, those of the minutes before too.
  for (let i = 0; i < 60; i++) w.stands(1100 + i);
  await saveDraws(from + 120_000);
  assert.deepEqual([day().long.length, day().seconds], [40, 62]);
  assert.ok(day().long.some(({ ms }) => ms === 3400));
  assert.ok(!day().long.some(({ ms }) => ms < 1120));
});

test("a draw that Herdr cut off says which of its parts it was in, how long the ones before took, and how full the computer was", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: START });
  await watched();
  const { draws: began, gotTo, job, laps, machineIs, partOf, partsNow } = await loadMod("../shared/stalls.js"),
    takes = (ms) => t.mock.timers.tick(ms);
  machineIs({ busy: 97, memory: 64, at: START });
  began("tc-side lists");
  const lists = partsNow(),
    lap = laps("tc-side lists");
  takes(3);
  lap("getting ready");
  partOf("tc-side lists", "what's new", () => takes(9));
  takes(1);
  lap("the agents");
  // Another view draws before anyone looks at the one that was cut off, and nothing of that one runs any more.
  partOf("tc-side lists", "the hills", () => {
    takes(31);
    began("tc-tabs"); // In here, since nothing after it runs for real.
    assert.equal(
      gotTo(lists),
      "in the hills when it was stopped, after the agents 10ms, what's new 9ms, getting ready 3ms; processor 97%, memory 64%",
    );
  });
  assert.equal(gotTo(partsNow()), "processor 97%, memory 64%");
  // A timer's own parts are none of the draw that was cut off before it.
  const tabs = partsNow();
  job("a tick", () => partOf("tc-side lists", "what's new", () => takes(2)));
  assert.equal(gotTo(tabs), "processor 97%, memory 64%");
  takes(120_000);
  assert.equal(gotTo(partsNow()), "", "an old reading says nothing of now");
  assert.equal(gotTo(undefined), "", "one from before an update");
});

test("each minute says which panels and rows drew, how often and how long, by kind, and an hour or two of them is kept", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: START }); // On a busy computer a job that does nothing can take a millisecond.
  let file = null;
  await watched({ readTextFile: async () => file, writeTextFile: async (_path, text) => (file = text) });
  const { setShared } = await loadMod("../shared/one-read.js"),
    { beat, counts, draws: began, drawsFile, drew, job, saveDraws } = await loadMod("../shared/stalls.js"),
    lines = () =>
      (file ?? "")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
  assert.match(drawsFile(), /herdr-draws\.jsonl$/);
  Object.assign(globalThis.tcStood, { tally: new Map(), talliedAt: START });
  drew("tc-side agents", 12, "agent-t2k");
  drew("tc-side agents", 9, "agent-t9z");
  drew("tc-side agents", 30);
  job("a page's tick", () => {});
  // Each write has every panel draw. Two between beats are one such draw.
  setShared("tc.docs.answers", 1);
  setShared("tc.docs.answers", 2);
  beat();
  setShared("tc.docs.answers", 3);
  setShared("tc.docs.list", 1);
  beat();
  counts("the sidebar's lists, for a session");
  // Herdr cut these off, so nothing said they were over.
  began("tc-docs");
  began("tc-docs");
  began("tc-side agents", "agent-t2k");
  began(null);
  globalThis.tcStood.job = { name: "a page's tick", from: Date.now() - 700 };
  job("a page's tick", () => {});
  await saveDraws(START + 59_000);
  assert.deepEqual(lines(), [], "not yet");
  await saveDraws(START + 60_000);
  const [{ at, draws }] = lines();
  assert.equal(at, new Date(START + 60_000).toISOString());
  assert.deepEqual(draws, {
    "wrote tc.docs.answers": [2, 0],
    "wrote tc.docs.list": [1, 0],
    "the sidebar's lists, for a session": [1, 0],
    "tc-docs cut": [2, 100],
    "tc-side agents agent cut": [1, 50],
    "a page's tick cut": [1, 500],
    "tc-side agents": [1, 30],
    "tc-side agents agent": [2, 21],
    "a page's tick": [2, 0],
  });
  await saveDraws(START + 120_000);
  assert.equal(lines().length, 1, "nothing drew");
  for (let n = 3; n < 200; n++) {
    drew("tc-tabs", 1);
    await saveDraws(START + n * 60_000);
  }
  assert.equal(lines().length, 120);
});

test("a quiet minute keeps just memory counts, even after a failed write and a reload", async (t) => {
  const { tcClearing, tcEngine, tcPieces } = globalThis;
  t.after(() => Object.assign(globalThis, { tcClearing, tcEngine, tcPieces }));
  let file = null;
  await watched({
    readTextFile: async () => file,
    writeTextFile: async (_path, text) => {
      if (file === null) {
        file = "";
        throw new Error("disk busy");
      }
      file = text;
    },
  });
  Object.assign(globalThis.tcStood, { tally: new Map(), talliedAt: START, shorts: [] });
  globalThis.tcClearing = { left: 138, clearedAt: START + 105_000, pointer: "private" };
  globalThis.tcEngine = { started: START, loads: 11, urgent: true, held: ["private"] };
  globalThis.tcPieces = { made: new Map([["private", {}]]) };
  const { saveDraws } = await loadMod("../shared/stalls.js");
  await saveDraws(START + 60_000);
  assert.equal(file, "");
  globalThis.tcEngine.loads++;
  await saveDraws(START + 120_000);
  assert.deepEqual(JSON.parse(file).memory, {
    keptMB: 138,
    secondsSinceClear: 15,
    engineSeconds: 120,
    loads: 12,
    pieces: 1,
    urgent: true,
    failedClear: false,
  });
  assert.doesNotMatch(file, /private/);
  for (let n = 3; n <= 125; n++) await saveDraws(START + n * 60_000);
  assert.equal(file.trim().split("\n").length, 120);
});

// Past that Herdr reads the file no more, and from then on not a minute more was kept (2026-12-25).
test("busy minutes never make the file larger than Herdr reads, and the newest stay", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: START });
  let file = null;
  const fits = (text) => assert.ok(Buffer.byteLength(text ?? "") < 1024 * 1024);
  await watched({
    readTextFile: async () => (fits(file), file),
    writeTextFile: async (_path, text) => (fits(text), (file = text)),
  });
  const { drew, saveDraws } = await loadMod("../shared/stalls.js");
  Object.assign(globalThis.tcStood, { tally: new Map(), talliedAt: START });
  for (let n = 1; n < 80; n++) {
    for (let i = 0; i < 600; i++) drew(`a panel with a long name, the ${i}th of all of them`, 1);
    await saveDraws(START + n * 60_000);
  }
  const lines = file.split("\n").filter(Boolean);
  assert.equal(JSON.parse(lines.at(-1)).at, new Date(START + 79 * 60_000).toISOString());
  assert.ok(lines.length > 15, `${lines.length} minutes`);
});

test("each minute also names what ran in every short stop and what set it off, which is no news to HQ", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: START });
  let file = "";
  await watched({ readTextFile: async () => file, writeTextFile: async (_path, text) => (file = text) });
  const { asksFor, beat, counts, drew, saveDraws } = await loadMod("../shared/stalls.js");
  Object.assign(globalThis.tcStood, { at: 0, tally: new Map(), shorts: [], talliedAt: START, why: new Set() });
  const after = (ms) => {
    t.mock.timers.tick(ms);
    beat();
  };
  after(1000);
  after(25);
  counts("something earlier");
  after(25);
  asksFor("a tooltip", { notify() {} });
  after(50); // Half a beat late, and before what it asked for is drawn.
  counts("the lists, for the focus");
  drew("tc-side agents", 14);
  drew("tc-docs", 9);
  after(25 + 48);
  after(30_000); // The computer slept.
  await saveDraws(START + 60_000);
  assert.deepEqual(JSON.parse(file).stood, [
    [
      new Date(START + 1173).toISOString().slice(11, 23),
      48,
      { "tc-side agents": 14, "tc-docs": 9 },
      "asked for by a tooltip",
      "the lists, for the focus",
    ],
  ]);
});
