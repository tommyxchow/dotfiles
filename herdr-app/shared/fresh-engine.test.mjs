import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { tendEngine } = await loadMod("../shared/fresh-engine.js");

// Herdr refuses the 1025th thing waited for, and `waits` is what our panels wait for already.
let waits = 160;
const cx = {
  timer: {
    after: () => {
      if (waits >= 1024) throw new Error("exceeded the per-runtime outstanding host task limit of 1024");
      waits++;
      return { cancel: () => waits-- };
    },
  },
};

test("it says how much has piled up once, and fills the engine and reloads the sidebar only when this one is asked", async (t) => {
  const Buffer = globalThis.ArrayBuffer;
  t.after(() => (globalThis.ArrayBuffer = Buffer));
  let room = 40; // Pieces the engine still holds.
  globalThis.ArrayBuffer = class {
    constructor(size) {
      if (size > 4 << 20) return; // A look at what's left.
      if (room-- <= 0) throw new Error("out of memory");
    }
  };
  const all = globalThis.tcEngine,
    disk = {},
    writes = [];
  host.reset({
    readTextFile: async (path) => disk[path.split("/").at(-1)] ?? null,
    writeTextFile: async (path, text, was) => {
      assert.equal(was, disk[path.split("/").at(-1)] ?? null, "Herdr refuses a write over what wasn't read");
      writes.push(path);
      disk[path.split("/").at(-1)] = text;
    },
  });
  const loads = all.loads;
  await tendEngine(cx, 1_001_000);
  await tendEngine(cx, 1_003_000);
  assert.deepEqual(JSON.parse(disk["panel-engine.json"]), { id: all.id, loads, sound: true });
  assert.equal(writes.length, 1);

  disk["panel-engine-ask.json"] = JSON.stringify({ id: "another", at: 1_005_000 });
  await tendEngine(cx, 1_005_000);
  disk["panel-engine-ask.json"] = JSON.stringify({ id: all.id, at: 1_005_000 });
  await tendEngine(cx, 1_500_000);
  assert.equal(all.held.length, 0, "one for another engine, and one long past");

  await tendEngine(cx, 1_006_000);
  assert.equal(all.held.length, 31, "it gives some back, so the panels can draw");
  assert.match(writes.at(-1), /\/mods\/tc-side\/engine\.json$/);
  await tendEngine(cx, 1_008_000);
  assert.equal(all.held.length, 31);
  assert.equal(writes.length, 3, "it's saved again until the new engine is there");

  delete disk["panel-engine-ask.json"];
  await tendEngine(cx, 1_060_000);
  assert.equal(all.held.length, 0, "the installer gave up, so the engine isn't left full");
});

test("with little room left it starts afresh by itself: once the pointer rests, or at once when it's nearly full", async (t) => {
  const Buffer = globalThis.ArrayBuffer;
  t.after(() => (globalThis.ArrayBuffer = Buffer));
  const all = globalThis.tcEngine,
    MB = 1 << 20;
  let began = null,
    free = 100,
    saved = 0;
  // Pieces that are kept take their room, and a look at what fits doesn't.
  globalThis.ArrayBuffer = class {
    constructor(size) {
      if (size / MB > free - all.held.length * 4) throw new Error("out of memory");
    }
  };
  const start = (now) => Object.assign(all, { held: [], busy: 0, ownAt: undefined, pointer: undefined, movedAt: now });
  let at = { x: 1, y: 1 };
  globalThis.window = { mouse_position: () => at };
  t.after(() => delete globalThis.window);
  host.reset({
    window: { active: true },
    readTextFile: async (path) => (path.endsWith("/tc-side/engine.json") ? began : null),
    writeTextFile: async (path, text) => {
      if (path.endsWith("/tc-side/engine.json")) began = ((saved += 1), text);
    },
  });
  const look = async (now) => {
    saved = 0;
    await tendEngine(cx, now);
    return saved;
  };
  let now = 5_000_000;
  start(now);
  assert.equal(await look(now), 0, "room enough");
  free = 30;
  at = { x: 2, y: 1 };
  assert.equal(await look((now += 2000)), 0, "someone is at it, and there's still some room");
  assert.equal(await look((now += 60_000)), 1, "the pointer has rested for a minute");
  assert.equal(await look((now += 2000)), 1, "and it's saved again until the new engine is there");
  assert.equal(await look((now += 60_000)), 0, "it didn't come, so the room is given back");
  assert.equal(all.held.length, 0);
  assert.equal(await look((now += 600_000)), 1, "and it's tried again later");

  start((now += 2000));
  host.state.window = { active: false };
  assert.equal(await look((now += 2000)), 0, "a new engine that's as full doesn't start the next one right away");
  host.state.shared = { "tc.docs.answers": { a: { sending: Date.now() } } };
  assert.equal(await look((now += 600_000)), 0, "an answer on its way would be cut off");
  host.state.shared = { "tc.changes.sending": { "C:/app": Date.now() } };
  assert.equal(await look((now += 600_000)), 0, "and so would a comment from Changes");
  host.state.shared = { "tc.failures": { "https://ci/1": { at: Date.now(), state: "going", to: { address: "t1" } } } };
  assert.equal(await look((now += 600_000)), 0, "and a Fix it");
  host.state.shared = {};
  const typing = (globalThis[Symbol.for("tc.typing")] ??= {});
  typing["tc-docs"] = { box: { input: { value: () => "half a comm" } } };
  assert.equal(await look((now += 600_000)), 0, "words in a box would be lost");
  typing["tc-docs"].box.input.value = () => {
    throw new Error("its panel is gone");
  };
  assert.equal(await look((now += 2000)), 1);

  start((now += 700_000));
  host.state.window = { active: true };
  free = 10;
  at = { x: 3, y: 1 };
  typing["tc-docs"].box.input.value = () => "half a comm";
  assert.equal(await look((now += 2000)), 1, "nearly full, so at once: the box would fail with its panel");
});

test("one that keeps so much that it soon couldn't clear starts afresh at rest, however much room its last clearing left", async (t) => {
  const all = globalThis.tcEngine,
    was = globalThis.tcClearing,
    typing = (globalThis[Symbol.for("tc.typing")] ??= {});
  let saved = 0;
  const at = { x: 1, y: 1 };
  globalThis.window = { mouse_position: () => at };
  delete typing["tc-docs"]; // Words from the test before.
  t.after(() => {
    delete globalThis.window;
    delete typing["tc-docs"];
    globalThis.tcClearing = was;
  });
  host.reset({
    window: { active: true },
    readTextFile: async () => null,
    writeTextFile: async (path) => void (saved += path.endsWith("/tc-side/engine.json") ? 1 : 0),
  });
  let now = 90_000_000;
  // In Node nothing is ever full, so what's kept is all it can go by.
  const rests = async (kept) => {
    Object.assign(all, { held: [], busy: 0, ownAt: now, pointer: undefined, movedAt: now });
    globalThis.tcClearing = kept;
    saved = 0;
    globalThis.ArrayBuffer = room;
    await tendEngine(cx, (now += 600_000)); // The first look has the pointer come to where it rests.
    const early = saved;
    await tendEngine(cx, (now += 60_000));
    globalThis.ArrayBuffer = Buffer;
    all.held.length = 0;
    return [early, saved];
  };
  const Buffer = globalThis.ArrayBuffer;
  t.after(() => (globalThis.ArrayBuffer = Buffer));
  const room = class {
    constructor(size) {
      if (size / (1 << 20) > 80 - all.held.length * 4) throw new Error("out of memory");
    }
  };
  assert.deepEqual(await rests({ left: 140, over: false }), [0, 0]);
  assert.deepEqual(await rests({ left: 152, over: false }), [0, 1], "one more install and it never clears again");
  assert.deepEqual(await rests({ left: 100, over: true }), [0, 1], "it couldn't clear");
  typing["tc-docs"] = { box: { input: { value: () => "half a comm" } } };
  assert.deepEqual(await rests({ left: 156, over: false }), [0, 0], "words in a box would be lost");
});

test("it starts afresh before so much is waited for that every panel would be refused, and not for a moment's work", async (t) => {
  const Buffer = globalThis.ArrayBuffer;
  t.after(() => ((globalThis.ArrayBuffer = Buffer), (waits = 160)));
  globalThis.ArrayBuffer = class {
    constructor() {
      if (all.held.length >= 40) throw new Error("out of memory");
    }
  };
  const all = globalThis.tcEngine;
  delete globalThis[Symbol.for("tc.typing")]["tc-docs"]; // The words in a box above.
  let saved = 0;
  host.reset({
    window: { active: false },
    readTextFile: async () => null,
    writeTextFile: async (path) => void (saved += path.endsWith("/tc-side/engine.json")),
  });
  Object.assign(all, { held: [], busy: 0, ownAt: undefined, countedAt: undefined, short: false, crowded: false });
  const look = async (now, open) => {
    waits = open;
    saved = 0;
    await tendEngine(cx, now);
    assert.equal(waits, open, "what it tried is given back");
    return saved;
  };
  let now = 90_000_000;
  assert.equal(await look(now, 160), 0);
  assert.equal(await look((now += 60_000), 900), 0, "a big read, once");
  assert.equal(await look((now += 2000), 900), 0, "and it's counted once a minute");
  assert.equal(await look((now += 60_000), 160), 0, "which is over");
  assert.equal(await look((now += 60_000), 800), 0);
  assert.equal(await look((now += 60_000), 810), 1, "still there a minute later");

  Object.assign(all, { held: [], ownAt: undefined, countedAt: undefined, short: false, crowded: false });
  host.state.window = { active: true };
  let x = 0;
  globalThis.window = { mouse_position: () => ({ x: x++, y: 1 }) };
  t.after(() => delete globalThis.window);
  assert.equal(await look((now += 700_000), 800), 0);
  assert.equal(await look((now += 60_000), 800), 0, "someone is at it, and there's still some room");
  assert.equal(await look((now += 2000), 980), 1, "nearly full, so at once");
});

test("a window from before the fix is never started afresh, asked or full, since that could end it", async (t) => {
  const Buffer = globalThis.ArrayBuffer,
    all = globalThis.tcEngine;
  t.after(() => ((globalThis.ArrayBuffer = Buffer), (all.sound = true)));
  globalThis.ArrayBuffer = class {
    constructor() {
      if (all.held.length >= 40) throw new Error("out of memory");
    }
  };
  let saved = 0,
    now = 200_000_000;
  host.reset({
    window: { active: false },
    readTextFile: async (path) =>
      path.endsWith("/panel-engine-ask.json") ? JSON.stringify({ id: all.id, at: now }) : null,
    writeTextFile: async (path) => void (saved += path.endsWith("/tc-side/engine.json")),
  });
  const look = async (sound) => {
    Object.assign(all, { held: [], busy: 0, ownAt: undefined, sound });
    saved = 0;
    await tendEngine(cx, (now += 700_000));
    return saved;
  };
  assert.equal(await look(undefined), 0);
  assert.equal(all.held.length, 0);
  assert.equal(await look(true), 1);
});

test("filter and find on what a map gives do what they always did", () => {
  const map = new Map([1, 2, 3, 4].map((n) => [n, { n }])),
    seen = [];
  assert.deepEqual([...map.values().filter(({ n }, at) => (seen.push(at), n % 2 === 0))], [{ n: 2 }, { n: 4 }]);
  assert.deepEqual(seen, [0, 1, 2, 3]);
  assert.deepEqual(
    [
      ...map
        .values()
        .filter(() => true)
        .filter(({ n }) => n > 3),
    ],
    [{ n: 4 }],
  );
  assert.deepEqual([...[[1], [2]].values().filter(() => true)], [[1], [2]], "a list in it stays a list");
  assert.equal(map.values().find((_, at) => at === 2).n, 3);
  assert.equal(
    map.keys().find((n) => n > 9),
    undefined,
  );
  const rest = map.keys();
  assert.equal(
    rest.find((n) => n === 2),
    2,
  );
  assert.deepEqual([...rest], [3, 4], "it stops at the one it found");
});
