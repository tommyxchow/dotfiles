import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { host, loadMod } from "../test/fake-host.mjs";

const tick = () => new Promise((done) => setImmediate(done));
// Each panel has its own copy of the file, and they share what's global. `asked` is who asked Herdr itself.
async function panel() {
  const { drawOf, terminals, terminalsFor, lend, follow, soon, factOf } = await loadMod("../shared/lists.js"),
    timers = [],
    drawn = [];
  const cx = {
    notify: (view = "itself") => drawn.push(view),
    spawn: (task) => task(cx),
    timer: { every: (ms, run) => timers.push({ ms, run }), after: (_ms, run) => run(cx) },
  };
  const view = { used: new Set(), own: null };
  return {
    terminals,
    soon,
    factOf,
    cx,
    view,
    drawn,
    timers,
    lend: () => lend(view, cx),
    // All of its timers, or those due at `now`.
    beat: (now = 0) => timers.forEach(({ ms, run }) => now % ms || run(cx)),
    // What a draw does, as shared/motion.js has it. `row` is one in a view's list.
    draw(uses, row = null) {
      const motion = row ? { used: new Set(), own: { entity: row, list: { motion: view } } } : view;
      motion.used = drawOf(motion);
      uses(terminalsFor(motion.used));
      follow(motion, cx);
      return motion;
    },
  };
}
const one = (address, { msg = "Reading", ctx = "10% 40K/400K", ...more } = {}) => ({
  address,
  name: address,
  status: "working",
  status_ms: 1,
  report: { app: "claude-code", state: "working", msg },
  labels: { ctx, "tc.step": "build" },
  ...more,
});
const reset = (...terminals) => {
  host.reset({ terminals });
  Object.assign((globalThis.tcLists ??= { ears: new Set() }), { lender: null });
  globalThis.tcLists.ears.clear();
};

test("both agents keep descriptions but never show a command, path or credential as activity", async () => {
  const row = await panel(),
    descriptions = [
      "Testing that typed words survive a draw stopped anywhere",
      "Fixing the 2 failing tests",
      "Updating plan.md",
      "Checking PR #12 comments",
      "Running the focused test file",
      "Running a second check",
      "Running an example",
    ],
    messages = [
      ...descriptions,
      'Running S="C:/Users/Someone/AppData/Local/Temp/claude/s/02...',
      "Running echo hello",
      "Running node --test secret.test.js",
      "Editing ~/private/keys",
      "Reading C:\\private\\key.txt",
      "Checking token FAKE-TEST-SECRET",
      "Reading .env",
      "echo private",
      "Checking FAKE-SECRET",
      "  Running echo private",
      "Running the tests with $private",
      "Running a check --private",
      "Checking FAKE0123456789TEST0123456789",
      "Updating the `private` setting",
      "Reading the file > private",
      "Running an example | private",
    ];
  for (const app of ["claude-code", "opencode"]) {
    reset(...messages.map((msg, i) => one(`t${i}`, { state: "live", report: { app, state: "working", msg } })));
    row.lend();
    const words = row.terminals().map((k) => k.report.msg);
    assert.deepEqual(words.slice(0, descriptions.length), descriptions);
    const [first, second, tests, ...privateWords] = words.slice(descriptions.length);
    assert.deepEqual([first, second, tests], ["Running a command", "Running a command", "Running tests"]);
    assert.doesNotMatch(privateWords.join(" "), /private|FAKE|\.env/);
  }
});

test("a crashed OpenCode session leaves no activity on its replacement or on a stalled row", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 100_000 });
  const labels = { "tc.session": "a", "tc.doing": "a:100000:patch" },
    live = { state: "live", labels, report: { app: "opencode", state: "working" } };
  reset(
    ...[
      {},
      { status: "idle" },
      { state: "finished" },
      { status_ms: 100_001 },
      { records: { b: { app: "opencode" } } },
      { labels: { ...labels, "tc.session": "b" } },
      { labels: { ...labels, "tc.doing": "a:100000:FAKE-SECRET" } },
      { report: { app: "claude-code" } },
    ].map((extra, i) => one(`t${i}`, { ...live, ...extra })),
  );
  const row = await panel();
  row.lend();
  const words = () =>
    row
      .terminals()
      .map((k) => k.report.msg)
      .filter(Boolean);
  assert.deepEqual(words(), ["Editing files"]);
  t.mock.timers.tick(60_000);
  row.beat();
  assert.deepEqual(words(), []);
});

test("a view is drawn for what it shows, and not for what changes all the time on another", async () => {
  reset(one("t1"), one("t2"));
  const row = await panel(),
    names = await panel(),
    says = await panel(),
    full = await panel();
  row.lend();
  names.draw((list) => list.map((k) => [k.name, k.status, k.labels["tc.step"]]));
  says.draw((list) => list.find((k) => k.address === "t1").report.msg);
  full.draw((list) => list.map((k) => k.labels.ctx));
  const news = async (...terminals) => {
    host.state.terminals = terminals;
    row.draw(() => {}); // As Herdr does at each change.
    await tick();
    return [names, says, full].map(({ drawn }) => drawn.splice(0).length);
  };
  assert.deepEqual(await news(one("t1"), one("t2")), [0, 0, 0], "nothing new");
  assert.deepEqual(await news(one("t1", { ctx: "11% 44K/400K" }), one("t2")), [0, 0, 1]);
  assert.deepEqual(await news(one("t1", { ctx: "11% 44K/400K" }), one("t2", { msg: "Testing" })), [0, 0, 0]);
  assert.deepEqual(await news(one("t1", { msg: "Testing" }), one("t2")), [0, 1, 1]);
  assert.deepEqual(await news(one("t1", { status: "done" }), one("t2")), [1, 1, 1], "how it stands is everyone's");
  assert.deepEqual(await news(one("t1", { status: "done" })), [1, 1, 1], "and so is one that went");
  assert.equal(names.terminals().length, 1);
});

// Panels that wait for their turn: `pass` lets time go by with the row's timers, and `drew` says how often each was drawn.
async function inTurns(t, count) {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  reset(one("t1"));
  for (const key of ["line", "passedAt", "drewAt", "drewBy", "wokeAt", "slidesFrom", "takes"])
    delete globalThis.tcLists[key];
  const row = await panel(),
    all = [];
  for (let i = 0; i < count; i++) all.push(await panel());
  row.lend();
  const pass = async (ms) => {
      for (let i = 0; i < ms; i += 10) {
        t.mock.timers.tick(10);
        row.beat(Date.now());
        await tick();
      }
    },
    shows = (one) => one.draw((list) => list.map((k) => k.status));
  await pass(30);
  all.forEach(shows);
  await pass(1000);
  return {
    all,
    pass,
    shows,
    drew: () => all.map(({ drawn }) => drawn.splice(0).length),
    news: async (status) => {
      host.state.terminals = [one("t1", { status })];
      row.draw(() => {});
      await tick();
    },
  };
}

test("a session that starts or stops working was just heard of for a moment, and what it says as it goes on isn't that", async (t) => {
  const { pass, news } = await inTurns(t, 1),
    { justSaid } = await loadMod("../shared/lists.js");
  await pass(1000);
  assert.equal(justSaid(), false);
  await news("done");
  assert.equal(justSaid(), true);
  await pass(200);
  assert.equal(justSaid(), false);
  host.state.terminals = [one("t1", { status: "done", report: { msg: "Reading on" } })];
  await pass(600);
  assert.equal(justSaid(), false);
});

test("panels woken by the same news draw one after another, and one that drew by itself meanwhile isn't drawn again", async (t) => {
  const { all, pass, shows, drew, news } = await inTurns(t, 3);
  await news("done");
  assert.deepEqual(drew(), [1, 0, 0], "the first at once");
  shows(all[0]);
  await pass(50);
  assert.deepEqual(drew(), [0, 0, 0]);
  await pass(40);
  assert.deepEqual(drew(), [0, 1, 0], "the next in a frame of its own");
  shows(all[1]);
  await pass(90);
  assert.deepEqual(drew(), [0, 0, 1]);
  shows(all[2]);
  await pass(1000);
  assert.deepEqual(drew(), [0, 0, 0], "each once");

  // The panel you press draws by itself, so the news waits for that, and it has it already.
  await news("working");
  shows(all[0]);
  shows(all[1]);
  await pass(1000);
  assert.deepEqual(drew(), [1, 0, 1]);
  shows(all[2]);
});

test("a panel with nothing left to draw holds up nobody, and one that was cut off has its turn again", async (t) => {
  const { all, pass, shows, drew, news } = await inTurns(t, 6);
  await news("done");
  drew();
  all.slice(0, 5).forEach(shows); // As Herdr has it up to 0.1.21 at a write: every outer view, and not the last one, which is in another.
  await pass(90);
  assert.deepEqual(drew(), [0, 0, 0, 0, 0, 1]);
  shows(all[5]);
  await pass(1000);
  await news("working");
  drew();
  all.forEach(shows);
  all[2].view.whole = false;
  await pass(1000);
  assert.deepEqual(drew(), [0, 0, 1, 0, 0, 0]);
});

test("nobody waits long for a page that draws at every frame, nor for a clock that was set back", async (t) => {
  const { all, pass, shows, drew, news } = await inTurns(t, 3);
  await news("done");
  drew();
  for (let i = 0; i < 55; i++) {
    shows(all[0]);
    await pass(10);
  }
  assert.deepEqual(drew(), [0, 1, 1]);
  all.forEach(shows);
  await pass(1000);
  t.mock.timers.setTime(0);
  await news("blocked");
  await pass(500);
  assert.deepEqual(drew(), [1, 1, 1]);
});

test("a panel in a tab behind another, which Herdr doesn't draw, takes no turn from the ones you see", async (t) => {
  const { all, pass, shows, drew, news } = await inTurns(t, 6),
    seen = all[5];
  await news("done");
  await pass(1000); // Each had its turn, and only one was drawn.
  shows(seen);
  drew();
  await pass(1000);
  await news("working");
  assert.deepEqual(drew(), [1, 1, 1, 1, 1, 1], "asked all the same, for when it's back");
  shows(seen);
  all.forEach(shows); // They're back.
  await pass(1000);
  await news("done");
  assert.deepEqual(drew(), [1, 0, 0, 0, 0, 0], "in turns again");
});

test("a view knows it draws for a session's news, and not for a note, which a press can have written", async (t) => {
  const { all, pass, shows, news } = await inTurns(t, 1),
    { wakeReaders } = await loadMod("../shared/lists.js"),
    [{ view }] = all;
  await news("done");
  shows(all[0]);
  assert.equal(view.forNews, true);
  await pass(1000);
  view.used.add("tc.projects.only");
  wakeReaders("tc.projects.only");
  await tick();
  assert.equal(all[0].drawn.length, 2, "it was woken");
  shows(all[0]);
  assert.equal(view.forNews, false);
});

test("small panels share a frame, as long as that's a short one together", async (t) => {
  const { all, pass, shows, drew, news } = await inTurns(t, 3);
  const takes = async (...times) => {
    times.forEach((ms, i) => (all[i].view.spent = ms));
    all.forEach(shows);
    await pass(1000);
  };
  await takes(20, 5, 4);
  await news("working");
  await news("done");
  assert.deepEqual(drew(), [1, 0, 0]);
  shows(all[0]);
  await pass(90);
  assert.deepEqual(drew(), [0, 1, 1]);
  await takes(20, 5, 8);
  await news("working");
  drew();
  shows(all[0]);
  await pass(90);
  assert.deepEqual(drew(), [0, 1, 0]);
  shows(all[1]);
  await pass(90);
  assert.deepEqual(drew(), [0, 0, 1]);
});

test("while a page slides in news waits, and after it panels still draw one by one", async (t) => {
  const { all, pass, shows, drew, news } = await inTurns(t, 3),
    { hush } = await import("./quiet.js"); // The copy that lists.js has.
  hush(500);
  await news("done");
  await pass(490);
  assert.deepEqual(drew(), [0, 0, 0]);
  for (const _ of all) {
    await pass(80);
    const now = drew();
    assert.equal(now.filter(Boolean).length, 1, now.join());
    shows(all[now.indexOf(1)]);
  }
  // One slide after another doesn't hold it for ever.
  await pass(1000);
  await news("working");
  drew();
  for (let i = 0; i < 160; i++) {
    hush(300);
    await pass(10);
  }
  hush(0);
  assert.ok(drew().filter(Boolean).length > 0);
});

test("while you scroll a page news waits, and not for ever", async (t) => {
  const { all, pass, shows, drew, news } = await inTurns(t, 3),
    { scrolls } = await import("./quiet.js"); // The copy that lists.js has.
  const scroll = async (ms) => {
    for (let i = 0; i < ms; i += 50) {
      scrolls();
      await pass(50);
    }
  };
  await scroll(50);
  await news("done");
  await scroll(800);
  assert.deepEqual(drew(), [0, 0, 0]);
  await pass(400);
  assert.ok(drew().some(Boolean), "it comes once that's over");
  await pass(1000);
  all.forEach(shows);
  await pass(1000);
  drew();
  await scroll(50);
  await news("working");
  await scroll(800);
  assert.deepEqual(drew(), [0, 0, 0]);
  await scroll(1600);
  assert.ok(drew().some(Boolean));
});

test("news comes to each panel within seconds of a scroll that goes on, though the page you scroll draws all the time", async (t) => {
  for (const every of [30, 90]) {
    const { all, pass, drew, news } = await inTurns(t, 5),
      { scrolls } = await import("./quiet.js"),
      came = all.map(() => null);
    const scroll = async (ms) => {
      for (let i = 0; i < ms; i += 10) {
        scrolls();
        if (i % every === 0) Object.assign(globalThis.tcLists, { drewAt: Date.now(), drewBy: "the page you scroll" });
        await pass(10);
        drew().forEach((n, j) => n && (came[j] ??= i));
      }
    };
    await scroll(50);
    came.fill(null);
    await news("done");
    await scroll(5000);
    assert.ok(
      came.every((ms) => ms !== null && ms < 2500),
      `drawn every ${every} ms, it came after ${came}`,
    );
    t.mock.timers.reset();
  }
});

test("news still comes with no row to keep the turns, and when that row goes while some wait", async (t) => {
  const { all, pass, shows, drew, news } = await inTurns(t, 3);
  await news("done");
  assert.deepEqual(drew(), [1, 0, 0]);
  t.mock.timers.tick(3000); // No pass comes any more.
  all[2].beat();
  await tick();
  assert.deepEqual(drew(), [0, 1, 1]);
  all.forEach(shows);
  await news("working");
  assert.deepEqual(drew(), [1, 1, 1], "all at once, as before there were turns");
  await pass(0);
});

test("a view that looks for news on a timer of its own waits for its turn too", async (t) => {
  const { all, pass, shows } = await inTurns(t, 2),
    { hasRoom } = await loadMod("../shared/lists.js");
  shows(all[0]);
  assert.deepEqual([hasRoom(all[1].view), hasRoom(all[0].view)], [false, true]);
  await pass(60);
  assert.equal(hasRoom(all[1].view), true);
  let looks = 0;
  do {
    shows(all[0]);
    await pass(10);
    looks++;
  } while (!hasRoom(all[1].view));
  assert.ok(looks * 10 < 450, `${looks * 10}ms`);
});

test("the minute's line says which facts of the sessions had everyone draw, and never what they are", async () => {
  const { namesOfNews } = await loadMod("../shared/lists.js"),
    was = [one("t1"), one("t2")];
  assert.deepEqual(namesOfNews(was, [one("t1", { status: "done" }), one("t2")]), ["status"]);
  const step = one("t1");
  step.labels = { ...step.labels, "tc.step": "test" };
  assert.deepEqual(namesOfNews(was, [step, one("t2")]), ["labels.tc.step"]);
  assert.deepEqual(namesOfNews(was, [one("t1")]), ["which there are"]);
  assert.deepEqual(namesOfNews(was, [one("t1"), one("t3")]), ["which there are"], "one closed as another opened");
  assert.deepEqual(namesOfNews(was, [one("t2"), one("t1")]), ["their order"]);
  assert.deepEqual(namesOfNews(was, was), []);
  reset(one("t1"));
  const row = await panel();
  row.lend();
  globalThis.tcStood.tally.clear();
  host.state.terminals = [one("t1", { status: "done" })];
  row.draw(() => {});
  assert.deepEqual([...globalThis.tcStood.tally.keys()], ["the sessions' status"]);

  const says = await panel();
  says.draw((list) => list.map((k) => k.report.msg));
  globalThis.tcStood.tally.clear();
  host.state.terminals = [one("t1", { status: "done", msg: "Secret words" })];
  row.draw(() => {});
  await tick();
  assert.deepEqual([...globalThis.tcStood.tally.keys()], ["woken by the sessions' report.msg: a panel"]);
});

test("a look at whether a row has to draw isn't one of the list around it", async () => {
  const { terminalsFor, unheard } = await loadMod("../shared/lists.js"),
    used = new Set();
  reset(one("t1"));
  const [k] = terminalsFor(used);
  assert.equal(
    unheard(() => k.report.msg),
    "Reading",
  );
  assert.deepEqual([...used], ["terminals"]);
  assert.throws(() =>
    unheard(() => {
      throw new Error("cut off");
    }),
  );
  assert.ok(k.labels.ctx);
  assert.deepEqual([...used], ["terminals", "labels.ctx t1"], "and what it reads after that is");
});

test("a session's background jobs draw who shows them, and only as one starts or ends", async () => {
  const job = (more) => ({ app: "claude-code", state: "working", msg: "bun test", ...more }),
    has = (records) => ({ ...one("t1"), records });
  reset(has({ b1: job() }));
  const row = await panel(),
    names = await panel(),
    marks = await panel();
  row.lend();
  names.draw((list) => list.map((k) => k.name));
  marks.draw((list) => list.map((k) => Object.values(k.records ?? {}).length));
  const news = async (records) => {
    host.state.terminals = [has(records)];
    row.draw(() => {});
    await tick();
    return [names, marks].map(({ drawn }) => drawn.splice(0).length);
  };
  assert.deepEqual(await news({ b1: job({ msg: "bun test, 40 done" }) }), [0, 0], "how far it is is on no panel");
  assert.deepEqual(await news({ b1: job({ title: "Watch CI" }) }), [0, 1], "a waiting row says its title");
  assert.deepEqual(await news({ b1: job(), a2: job() }), [0, 1]);
  assert.deepEqual(await news({ b1: job({ state: "done" }), a2: job() }), [0, 1]);
  assert.deepEqual(await news({ a2: job() }), [0, 0], "one that had ended goes");
  assert.equal(names.terminals()[0].records.a2.msg, "bun test", "whoever asks still gets it as it is");
});

test("the plan's limits, which move on every session at once, draw only who shows them", async () => {
  const says = (left, used = 82) =>
    one("t1", { labels: { ctx: "10% 40K/400K", usage: `5h 82% ${left}`, limits: `5h:${used}:1` } });
  reset(says("1h 48m"));
  const row = await panel(),
    names = await panel(),
    foot = await panel(),
    hq = await panel();
  row.lend();
  names.draw((list) => list.map((k) => k.name));
  foot.draw((list) => list.map((k) => k.labels.usage));
  hq.draw((list) => list.map((k) => k.labels.limits));
  const news = async (now) => {
    host.state.terminals = [now];
    row.draw(() => {});
    await tick();
    return [names, foot, hq].map(({ drawn }) => drawn.splice(0).length);
  };
  assert.deepEqual(await news(says("1h 47m")), [0, 1, 0]);
  assert.deepEqual(await news(says("1h 47m", 83)), [0, 0, 1]);
});

test("what only a row in a list shows draws that row", async () => {
  reset(one("t1"), one("t2"));
  const row = await panel(),
    list = await panel();
  row.lend();
  const card = list.draw((all) => all[0].labels.ctx, "the row");
  list.draw((all) => all.length);
  host.state.terminals = [one("t1", { ctx: "50% 200K/400K" }), one("t2")];
  row.draw(() => {});
  await tick();
  assert.deepEqual(list.drawn.splice(0), ["the row"]);
  card.own.gone = true;
  host.state.terminals = [one("t1", { ctx: "51% 204K/400K" }), one("t2")];
  row.draw(() => {});
  await tick();
  assert.deepEqual(list.drawn, [], "one that went is told nothing");
});

test("only a panel with listening rows starts a retry timer, even if the rows come later", async () => {
  reset(one("t1"));
  const source = await panel(),
    list = await panel(),
    retries = () => list.timers.filter(({ ms }) => ms === 30).length;
  source.lend();
  list.draw((all) => all.length);
  assert.equal(retries(), 0, "nothing here to retry");
  const first = list.draw(([k]) => k.report.msg, "first").own,
    notify = list.cx.notify;
  first.look = "same";
  list.cx.notify = (view) => {
    if (view) throw new Error("row rejected");
    notify();
  };
  host.state.terminals = [one("t1", { msg: "Editing" })];
  source.draw(() => {});
  await tick();
  assert.deepEqual(list.drawn, ["itself"], "the first row needs a draw before the timer can start");
  assert.equal(first.look, null);
  list.draw((all) => all.length);
  list.draw(([k]) => k.report.msg, "second");
  list.draw((all) => all.length);
  assert.equal(retries(), 1, "one timer shared by both rows");
});

test("news from another panel wakes just the live rows in their own panel's turn", async () => {
  reset(one("t1"), one("t2"));
  const row = await panel(),
    list = await panel(),
    notify = list.cx.notify;
  let here = false;
  list.cx.notify = (view) => {
    if (view && !here) throw new Error("cx.notify(entity) expects a live Entity from the current application");
    notify(view);
  };
  row.lend();
  const first = list.draw(([k]) => k.report.msg, "first");
  list.draw(([, k]) => k.report.msg, "second");
  list.draw((all) => all.length);
  for (const msg of ["Editing", "Testing", "Already drawn", "Closed"]) {
    host.state.terminals = [one("t1", { msg }), one("t2")];
    row.draw(() => {});
    await tick();
    if (msg === "Already drawn") list.view.within.set(first.own, new Set(first.used));
    if (msg === "Closed") first.own.gone = true;
    here = true;
    list.beat(30);
    list.beat(60);
    here = false;
    assert.deepEqual(list.drawn.splice(0), ["Editing", "Testing"].includes(msg) ? ["first"] : [], msg);
  }
});

test("if the row retry also fails, one list draw covers the rows still waiting within a second", async () => {
  reset(one("t1"));
  const source = await panel(),
    list = await panel(),
    notify = list.cx.notify,
    later = [];
  source.lend();
  const rows = ["first", "second"].map((id) => list.draw(([k]) => k.report.msg, id).own);
  list.draw((all) => all.length);
  list.cx.timer.after = (ms, run) => later.push({ ms, run });
  list.cx.notify = (view) => {
    if (view) throw new Error("row rejected");
    notify();
  };
  for (const msg of ["Editing", "Testing"]) {
    for (const row of rows) row.look = "same";
    host.state.terminals = [one("t1", { msg })];
    source.draw(() => {});
    await tick();
    list.beat(30);
    list.beat(60);
    assert.equal(later.length, 1, "one fallback for both rows");
    const { ms, run } = later.shift();
    assert.ok(ms <= 1000);
    if (msg === "Testing") {
      rows[0].gone = true;
      list.view.within.set(rows[1], new Set());
    }
    run(list.cx);
    assert.deepEqual(list.drawn.splice(0), msg === "Editing" ? ["itself"] : []);
    if (msg === "Editing")
      assert.ok(
        rows.every((row) => row.look === null),
        "the list must refresh retained rows",
      );
  }
});

test("a row whose view went without a word doesn't keep the others from hearing", async () => {
  reset(one("t1"));
  const row = await panel(),
    list = await panel(),
    told = list.cx.notify;
  row.lend();
  list.cx.notify = (view) => {
    if (view === "went") throw new Error("cx.notify(entity) expects a live Entity from the current application");
    told(view);
  };
  for (const name of ["went", "still here"]) list.draw((all) => all[0].labels.ctx, name);
  list.draw((all) => all.length);
  for (const ctx of ["50% 200K/400K", "51% 204K/400K"]) {
    host.state.terminals = [one("t1", { ctx })];
    row.draw(() => {});
    await tick();
    assert.deepEqual(list.drawn.splice(0), ["still here"], ctx);
  }
});

test("what wasn't there yet draws who asked for it once it comes", async () => {
  const bare = { ...one("t1"), report: { app: "claude-code", state: "working" }, labels: {} };
  reset(bare);
  const row = await panel(),
    says = await panel(),
    full = await panel();
  row.lend();
  says.draw(([k]) => k.report.msg);
  full.draw(([k]) => assert.deepEqual([k.labels.ctx, Object.keys(k.labels)], [undefined, []]));
  host.state.terminals = [{ ...bare, report: { ...bare.report, msg: "Reading" } }];
  row.draw(() => {});
  await tick();
  assert.deepEqual(
    [says, full].map(({ drawn }) => drawn.splice(0).length),
    [1, 0],
  );
  host.state.terminals = [{ ...host.state.terminals[0], labels: { ctx: "1% 4K/400K" } }];
  row.draw(() => {});
  await tick();
  assert.deepEqual(
    [says, full].map(({ drawn }) => drawn.length),
    [0, 1],
  );
});

test("a change of the list draws its view, which knows which rows look different", async () => {
  reset(one("t1"));
  const row = await panel(),
    list = await panel();
  row.lend();
  list.draw((all) => all[0].labels.ctx, "the row");
  list.draw((all) => all.length);
  host.state.terminals = [one("t1", { status: "done" })];
  row.draw(() => {});
  await tick();
  assert.deepEqual(list.drawn, ["itself"]);
});

test("with no row there, or once it's gone, one panel reads for all of them", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  let list = [one("t1")],
    asked = 0;
  const now = (next) => ((list = next), (asked = 0));
  reset();
  Object.defineProperty(host.state, "terminals", { configurable: true, get: () => (asked++, list) });
  const row = await panel(),
    first = await panel(),
    second = await panel(),
    names = (one) => one.terminals().map(({ name }) => name);
  first.draw((all) => all.length);
  asked = 0;
  second.draw((all) => assert.equal(all[0].name, "t1"));
  assert.equal(asked, 0, "Herdr draws whoever asks it at every change from then on");
  now([one("t2")]);
  first.draw((all) => assert.equal(all[0].name, "t2", "Herdr drew this one for it"));
  await tick();
  assert.equal(second.drawn.splice(0).length, 1, "and it told the other");
  now([one("t3")]);
  first.beat();
  await tick();
  assert.deepEqual(
    [second.drawn.splice(0).length, names(second)],
    [1, ["t3"]],
    "one out of sight isn't drawn, and looks",
  );
  first.drawn.length = 0;

  row.lend();
  now([one("t4")]);
  first.beat();
  assert.deepEqual([names(first), asked], [["t3"], 0], "what the row saw last");
  t.mock.timers.tick(4000);
  second.beat();
  t.mock.timers.tick(4000);
  second.beat();
  assert.equal(asked, 0, "a computer that slept says nothing of the row");
  second.beat();
  await tick();
  assert.deepEqual([first.drawn.length, second.drawn.length, asked], [1, 1, 1], "whoever finds out reads for everyone");
  assert.deepEqual([names(first), asked], [["t4"], 1]);
  row.beat();
  now([one("t5")]);
  assert.deepEqual([names(second), asked], [["t4"], 0], "and the row is heard of again");
});

test("one in the row's place looks twice a second, as Herdr may draw only the panel around it, and stops once the row is back", async () => {
  reset(one("t1"));
  const [row, inner, outer] = [await panel(), await panel(), await panel()],
    names = (list) => list.map(({ name }) => name);
  inner.draw(names);
  outer.draw(names);
  inner.draw(names);
  host.state.terminals = [one("t2")];
  inner.beat(500);
  await tick();
  assert.equal(outer.drawn.splice(0).length, 1);
  row.lend();
  let asked = 0;
  Object.defineProperty(host.state, "terminals", { configurable: true, get: () => (asked++, [one("t3")]) });
  inner.beat(500);
  assert.equal(asked, 0);
});

test("one in the row's place tells the others of what's new also when its draw is cut off, and draws itself once", async () => {
  reset(one("t1", { status: "working" }));
  const first = await panel(),
    second = await panel(),
    row = {};
  first.draw((all) => all[0].status);
  first.draw((all) => all[0].report.msg, row);
  second.draw((all) => all[0].status);
  await tick();
  first.drawn.length = 0;
  const blocked = one("t1", { status: "blocked", msg: "Which one?" });
  // Herdr cuts it off as it looks at what changed.
  host.state.terminals = [
    {
      ...blocked,
      get status() {
        throw new Error("cut off");
      },
    },
  ];
  assert.throws(() => first.draw(() => {}), /cut off/);
  host.state.terminals = [blocked];
  first.draw((all) => all[0].status);
  await tick();
  assert.equal(second.drawn.length, 1);
  assert.deepEqual(first.drawn, [row], "only the row in it that has a draw of its own");
});

test("what was kept long ago is nobody's news, and two worlds beside each other leave each other alone", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  reset(one("t1"));
  const gone = await panel(),
    later = await panel();
  gone.draw((all) => all.length);
  host.state.terminals = [one("t2")];
  t.mock.timers.tick(3_600_000);
  later.draw((all) => assert.equal(all[0].name, "t2"));
  const here = globalThis.tcLists.lender;
  globalThis.tcLists.lender = null; // As the kitchen sink puts in another world (sink-world.js).
  later.draw((all) => all.length);
  assert.notEqual(globalThis.tcLists.lender, here);
  assert.equal(here.list[0].name, "t2");
  host.state.terminals = [one("t9")];
  later.draw((all) => all.length);
  assert.equal(here.list[0].name, "t2", "what's kept for the other stays as it is");
});

test("nobody can change what another reads", async () => {
  reset(one("t1"));
  const row = await panel(),
    other = await panel();
  row.lend();
  other.terminals()[0].name = "mine";
  assert.equal(other.terminals()[0].name, "t1");
});

test("what a starting panel reads waits for the row, and for nothing once that's there", async () => {
  reset(one("t1"));
  const row = await panel(),
    other = await panel(),
    done = [];
  const later = [];
  const cx = { timer: { after: (_ms, run) => later.push(run) } };
  other.soon(cx, () => done.push("first"));
  assert.deepEqual([done.length, later.length], [0, 1]);
  row.lend();
  other.soon(cx, () => done.push("second"));
  assert.deepEqual([done, later.length], [["second"], 1]);
});

test("only this file takes the terminals and the focus from Herdr, and only one-read.js writes to shared state", () => {
  const root = new URL("../", import.meta.url),
    files = globSync("{mods/*,shared}/*.js", { cwd: root }).map((file) => file.replaceAll("\\", "/"));
  const takes = (what) =>
    files.filter((file) => {
      const [, names = ""] = /import \{([^}]*)\} from "herdr";/.exec(readFileSync(new URL(file, root), "utf8")) ?? [];
      return names.split(",").some((name) => name.trim().split(" as ")[0] === what);
    });
  assert.deepEqual(takes("terminals"), ["shared/lists.js"]);
  assert.deepEqual(takes("focused"), ["shared/lists.js"]);
  assert.deepEqual(takes("setShared"), ["shared/one-read.js"]);
});

test("whether a session only waits draws who asks as that changes, and not at each command it runs or word it says", async () => {
  const job = { app: "claude-code", state: "working" },
    has = (records, { msg = "Reading", state = "working" } = {}) => ({
      ...one("t1"),
      records,
      report: { app: "claude-code", state, msg },
    });
  reset(has({}));
  const row = await panel(),
    lists = await panel(),
    helped = await panel();
  row.lend();
  const looks = [];
  const draws = () => {
    lists.draw((list) => looks.push(lists.factOf(list[0], "waits")));
    helped.draw((list) => helped.factOf(list[0], "helped"));
  };
  draws();
  const news = async (...now) => {
    host.state.terminals = [has(...now)];
    row.draw(() => {});
    await tick();
    const drew = [lists, helped].map(({ drawn }) => drawn.splice(0).length);
    draws();
    return drew;
  };
  assert.deepEqual(await news({ b1: job }), [0, 0], "a command of its own");
  assert.deepEqual(await news({ b1: job }, { msg: "Editing" }), [0, 0], "and what it says meanwhile");
  assert.deepEqual(
    await news({ b1: job }, { state: "done", msg: "Pushed" }),
    [1, 1],
    "its turn is over, which everyone hears",
  );
  assert.equal(looks.at(-1), true);
  assert.deepEqual(await news({ b1: job, b2: job }, { state: "done", msg: "Pushed" }), [0, 0], "another command");
  assert.deepEqual(await news({ b1: job, a1: job }, { state: "done", msg: "Pushed" }), [1, 1], "a helper is at work");
  assert.equal(looks.at(-1), false);
  assert.deepEqual(await news({}, { msg: "Reading" }), [1, 1]);
  assert.deepEqual(await news({ b1: job }, { msg: "Reading" }), [0, 0]);
  assert.deepEqual(await news({ b1: job }, { msg: "1 shell still running" }), [1, 0], "by its words alone");
  assert.equal(looks.at(-1), true);
});

test("a copy of a session has whoever asks whether it waits drawn by what that's worked out from", async () => {
  const says = (msg) => ({
    ...one("t1"),
    records: { b1: { app: "claude-code", state: "working" } },
    report: { app: "claude-code", state: "working", msg },
  });
  reset(says("Reading"));
  const row = await panel(),
    lists = await panel();
  row.lend();
  lists.draw(([k]) => lists.factOf({ ...k, report: k.report }, "waits"));
  host.state.terminals = [says("1 shell still running")];
  row.draw(() => {});
  await tick();
  assert.equal(lists.drawn.length, 1);
});

test("a fact that the row's older copy didn't know is told as the new one takes over, and once", async () => {
  const job = { app: "claude-code", state: "working" },
    has = (records) => ({ ...one("t1"), records, report: { app: "claude-code", state: "done", msg: "Pushed" } });
  reset(has({ b1: job }));
  const lists = await panel();
  // It keeps the list as an update loads the panels, one after another, and the job ends then.
  globalThis.tcLists.lender = { list: [has({ b1: job })], at: Date.now(), by: {} };
  lists.draw(([k]) => lists.factOf(k, "waits"));
  host.state.terminals = [has({})];
  globalThis.tcLists.lender = { list: [has({})], at: Date.now(), by: {} };
  const takesOver = async () => {
    const row = await panel();
    row.lend();
    await tick();
    return lists.drawn.splice(0).length;
  };
  assert.equal(await takesOver(), 1);
  assert.equal(await takesOver(), 0, "the next one knows it was told");
});
