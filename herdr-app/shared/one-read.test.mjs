import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, loadMod } from "../test/fake-host.mjs";

// A mod's own copy of the file, over state that counts how often it's copied out.
async function counting(state) {
  let copies = 0;
  host.reset({
    shared: new Proxy(state, {
      get: (all, key) => {
        copies++;
        return structuredClone(all[key]);
      },
    }),
  });
  return { ...(await loadMod("../shared/one-read.js")), state, copies: () => copies };
}

test("it sees its own writes, and one that fails leaves nothing held", async () => {
  const { read, write, oneRead, state } = await counting({ a: { n: 1 } });
  oneRead(() => {
    read("a");
    write("a", { n: 2 });
    assert.equal(read("a").n, 2);
  });
  assert.throws(
    () =>
      oneRead(() => {
        read("a");
        throw new Error("no");
      }),
    /no/,
  );
  state.a = { n: 3 };
  assert.equal(read("a").n, 3);
});

test("a stretch Herdr cut off leaves nothing read for a click after it", async (t) => {
  const { read, write, oneRead, state } = await counting({ a: 1 });
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  // Herdr runs nothing more of a draw it cuts off, at about 50ms, so its reads are over before that.
  oneRead(() => {
    read("a");
    state.a = 2;
    t.mock.timers.tick(39);
    assert.equal(read("a"), 1);
    t.mock.timers.tick(1);
    assert.equal(read("a"), 2);
    oneRead(() => {
      read("a");
      write("a", 3);
      assert.equal(read("a"), 3, "and the next draw begins its own");
    });
  });
});

test("a draw that goes on too long still copies once what no press changes, and the next one afresh", async (t) => {
  const { read, readSteady, inDraw, state, copies } = await counting({ a: 1, projects: 1 });
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  inDraw(() => {
    for (let i = 0; i < 20; i++) {
      readSteady("projects");
      t.mock.timers.tick(10);
    }
    assert.equal(copies(), 1);
    state.a = 2;
    assert.equal(read("a"), 2, "what a press can change is read afresh by then");
  });
  state.projects = 2;
  assert.equal(readSteady("projects"), 2);
  inDraw(() => assert.equal(readSteady("projects"), 2));
});

test("a slow draw's rows ask for their projects from one copy, also after a list that was gone through in one reading", async (t) => {
  const { projectOf, here, PROJECTS } = await import("./projects.js"),
    { inDraw } = await import("./one-read.js"), // The copy that projects.js has.
    { copies } = await counting({
      [PROJECTS]: { active: ["shop", "blog"], of: { t1: "shop" }, names: {}, spaces: {} },
    });
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  inDraw(() => {
    projectOf({ address: "t1" });
    t.mock.timers.tick(45);
    here(["t1"], (address) => projectOf({ address }));
    const before = copies();
    for (let i = 0; i < 20; i++) assert.equal(projectOf({ address: "t1" }), "shop");
    assert.equal(copies(), before);
  });
});

test("a timer's longer stretch still copies each thing once, and ends before Herdr would cut it off", async (t) => {
  const { read, oneRead, TIMER, copies } = await counting({ a: 1 });
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  oneRead(() => {
    read("a");
    t.mock.timers.tick(TIMER - 1);
    read("a");
    assert.equal(copies(), 1);
    t.mock.timers.tick(1);
    read("a");
    assert.equal(copies(), 2);
  }, TIMER);
  assert.ok(TIMER < 500);
});

test("a draw asks Herdr for a list once, and a press, a timer or the next draw has it as it is then", async (t) => {
  let asked = 0;
  host.reset();
  Object.defineProperty(host.state, "terminals", {
    get() {
      asked++;
      return [{ address: "t1" }];
    },
  });
  const { inDraw, oneRead, terminals } = await loadMod("../shared/one-read.js");
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const times = (work) => {
    asked = 0;
    work(() => (terminals(), terminals()));
    return asked;
  };
  assert.deepEqual([times(inDraw), times((twice) => twice()), times(oneRead), times(inDraw)], [1, 2, 2, 1]);
  // Cut off, a draw never says it's over, which here is one that nothing comes back from.
  let went;
  inDraw(() => {
    terminals();
    t.mock.timers.tick(41);
    went = times(oneRead);
  });
  assert.equal(went, 2);
});

// At 40ms each name in the sidebar began to copy the whole list for itself, so a draw that got there took ten times as long and was cut off (83 times in
// five days of December 2026).
test("a slow draw has its lists, and what's worked out from them, once until Herdr would cut it off", async (t) => {
  let asked = 0,
    made = 0;
  host.reset();
  Object.defineProperty(host.state, "terminals", { get: () => (asked++, [{ address: "t1" }]) });
  const { inDraw, onceADraw, terminals } = await loadMod("../shared/one-read.js"),
    key = {},
    ask = () => (terminals(), onceADraw(key, () => ++made));
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  inDraw(() => {
    for (let ms = 0; ms < 50; ms++) {
      ask();
      t.mock.timers.tick(1);
    }
    assert.deepEqual([asked, made], [1, 1]);
    t.mock.timers.tick(10); // By now it was cut off, and this is a click.
    ask();
    assert.deepEqual([asked, made], [2, 2]);
  });
});

test("what several parts of a draw each work out is worked out once for it, and afresh anywhere else", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 }); // A draw that takes too long counts as cut off.
  host.reset();
  const { inDraw, oneRead, onceADraw } = await loadMod("../shared/one-read.js"),
    key = {};
  let made = 0;
  const ask = () => onceADraw(key, () => ++made);
  assert.deepEqual([inDraw(() => [ask(), ask()]), inDraw(ask), ask(), oneRead(ask)], [[1, 1], 2, 3, 4]);
});

test("a copy of what's shared serves every panel until that is written, or for half a minute", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  delete globalThis.tcWrote; // A fresh engine.
  let copied = 0;
  const all = { "tc.a": { n: 1 }, "tc.b": { n: 1 }, layout: "tc" };
  const start = async () => {
    host.reset({
      copies: true,
      shared: new Proxy(all, { get: (all, key) => (copied++, structuredClone(all[key])) }),
    });
    return loadMod("../shared/one-read.js");
  };
  const one = await start(),
    other = await start(),
    times = (work) => {
      copied = 0;
      work();
      return copied;
    };
  one.write("tc.a", { n: 2 });
  const looks = () => {
    for (const { read, oneRead, inDraw } of [one, other]) {
      assert.equal(read("tc.a").n, all["tc.a"].n);
      oneRead(() => assert.equal(read("tc.a").n, all["tc.a"].n));
      inDraw(() => assert.equal(read("tc.a").n, all["tc.a"].n));
    }
  };
  looks(); // Each panel's first asks Herdr itself.
  one.write("tc.a", { n: 2 });
  assert.equal(times(looks), 1);
  // A write of it anywhere, and the next look has it, also in the middle of a stretch. One of something else is nothing to it.
  other.write("tc.a", { n: 3 });
  assert.equal(times(looks), 1);
  one.setShared("tc.b", { n: 2 });
  assert.equal(times(looks), 0);
  assert.equal(other.read("tc.b").n, 2);
  one.oneRead(() => {
    one.read("tc.a");
    one.write("tc.a", { n: 4 });
    assert.equal(one.read("tc.a").n, 4);
  });
  // One by the code from before an update, which only counts them.
  all["tc.a"] = { n: 5 };
  globalThis.tcWrote.times++;
  assert.equal(times(looks), 1);
  // One that nobody counted, as another engine closes in this one's first minute, and one later.
  all["tc.a"] = { n: 7 };
  t.mock.timers.tick(2000);
  assert.equal(times(looks), 1);
  t.mock.timers.tick(60_000);
  assert.equal(times(looks), 1);
  t.mock.timers.tick(29_000);
  assert.equal(times(looks), 0);
  all["tc.a"] = { n: 8 };
  t.mock.timers.tick(1000);
  assert.equal(times(looks), 1);
  // A clock that was set back.
  all["tc.a"] = { n: 6 };
  t.mock.timers.setTime(0);
  assert.equal(times(looks), 1);
  // What Herdr writes by itself is asked for each time.
  one.read("layout");
  all.layout = "wide";
  assert.equal(one.read("layout"), "wide");
});

test("a write draws each view whose last draw, or a row's in it, read that note, unless Herdr drew it meanwhile", async () => {
  host.reset({ shared: { "tc.a": 1, "tc.b": 1, "tc.c": 1 } });
  const { inDraw, read, readSteady, setShared, shared } = await loadMod("../shared/one-read.js"),
    { follow } = await loadMod("../shared/lists.js"),
    drawn = [];
  const view = (name) => {
    const motion = { used: new Set(), own: null },
      cx = {
        notify: (row = name) => drawn.push(row),
        spawn: (task) => task(cx),
        timer: { every() {}, after: (_ms, run) => run(cx) },
      };
    const draw = (of, reads) => {
      of.used = new Set();
      inDraw(reads, of.used);
      follow(of, cx);
    };
    return { motion, draw: (reads) => draw(motion, reads), row: (id, reads) => draw(held(motion, id), reads) };
  };
  const rows = []; // They're held only by their list, as a view is by Herdr.
  const held = (motion, id) => rows[rows.push({ used: new Set(), own: { entity: id, list: { motion } } }) - 1];
  const inbox = view("inbox"),
    root = view("root");
  inbox.draw(() => [read("tc.a"), readSteady("tc.b"), shared("layout")]);
  inbox.row("a row", () => shared("tc.c"));
  root.draw(() => [read("tc.a"), read("tc.c")]);
  const news = async (key, value = Math.random()) => {
    setShared(key, value);
    await new Promise((resolve) => setImmediate(resolve));
    return drawn.splice(0);
  };
  assert.deepEqual(await news("tc.none"), [], "nobody shows it");
  assert.deepEqual(
    await news("tc.a"),
    ["inbox", "root"],
    "a panel whose copy came from another's too, which Herdr's next version knows nothing of",
  );
  assert.deepEqual(await news("tc.b"), ["inbox"]);
  assert.deepEqual(await news("layout"), ["inbox"]);
  assert.deepEqual(await news("tc.c"), ["a row", "root"], "a row that read it is drawn alone");
  inbox.draw(() => read("tc.b"));
  assert.deepEqual(await news("tc.a"), ["root"], "by its last draw");
});

// The list asks at every draw, and a copy of all your answers of its own took 8ms of each (2026-12-25).
test("who's on another round of a question is told from the one copy of your answers, until one is written", async () => {
  const key = "tc.docs.answers",
    all = { [key]: { doc: { said: { 20: { sent: Date.now(), back: true, asked: { to: "t1", id: "20" } } } } } },
    looks = [];
  host.reset({
    copies: true,
    terminals: [{ address: "t1", state: "live", status: "working", program: { agent: true } }],
    shared: new Proxy(all, { get: (of, name) => (looks.push(name), structuredClone(of[name])) }),
  });
  const { reworking } = await loadMod("../shared/sent-back.js"),
    { write } = await import("./one-read.js"); // The copy that sent-back.js has.
  assert.deepEqual([...reworking()], [["t1", ["20"]]]);
  reworking();
  reworking();
  assert.equal(looks.filter((name) => name === key).length, 1);
  write(key, {});
  assert.deepEqual([...reworking()], [], "an answer that's written shows at once");
});

// Which a view inside another would never hear of (`shared` in one-read.js).
test("nothing the Inbox and Spaces draw from takes a note straight from Herdr", () => {
  const root = new URL("../", import.meta.url),
    seen = new Set(),
    straight = [];
  const look = (path) => {
    if (seen.has(path)) return;
    seen.add(path);
    const code = readFileSync(new URL(path, root), "utf8"),
      [, names = ""] = /import \{([^}]*)\} from "herdr";/.exec(code) ?? [];
    if (names.split(",").some((name) => /^\s*shared\b/.test(name)) && path !== "shared/one-read.js")
      straight.push(path);
    for (const [, from] of code.matchAll(/from "(\.[^"]+\.js)"/g))
      look(
        from.startsWith("./shared/") ? from.slice(2) : new URL(from, new URL(path, root)).href.slice(root.href.length),
      );
  };
  for (const list of ["mods/tc-side/inbox.js", "mods/tc-side/spaces.js"]) look(list);
  assert.ok(seen.size > 100, `${seen.size} files`);
  assert.deepEqual(straight, []);
});
