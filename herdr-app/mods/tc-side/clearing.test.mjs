import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { clearBetween } = await loadMod("../mods/tc-side/clearing.js");
const MB = 1 << 20;

// Herdr's engine as far as this file can tell: it has 256MB, and before it makes anything it clears if it holds half as much again as was
// left the last time. What's being made just then stays, and so does what no longer points at itself until then, which goes at once.
function engine(t, used) {
  const own = { used, waste: 0, full: used * 1.5, clears: 0, pieces: [] };
  const { ArrayBuffer, WeakRef, window } = globalThis;
  t.after(() => Object.assign(globalThis, { ArrayBuffer, WeakRef, window }));
  own.holds = () =>
    own.pieces.reduce((sum, one) => sum + (one.self === one ? one.held.size / MB : 0), own.used + own.waste);
  own.makes = (kept = []) => {
    if (own.holds() <= own.full) return false;
    own.waste = 0;
    own.clears++;
    own.pieces = kept;
    own.full = own.holds() * 1.5;
    return true;
  };
  globalThis.ArrayBuffer = class {
    constructor(size) {
      this.size = size;
      own.makes();
      if (own.holds() + size / MB > 256) throw new Error("out of memory");
      assert.ok(size >= 0);
    }
  };
  globalThis.WeakRef = class {
    constructor(one) {
      if (one.held) own.pieces.push(one);
      this.one = one;
      own.makes(one.held ? [one] : []);
      this.at = own.clears;
    }
    deref() {
      return own.clears === this.at ? this.one : undefined;
    }
  };
  own.pointer = { x: 1, y: 1 };
  globalThis.window = { mouse_position: () => own.pointer };
  Object.assign(globalThis.tcClearing, { left: 0, mark: null, pointer: null, over: false, waited: 0 });
  // Half a second of drawing, and then a look. Says whether the engine cleared by itself meanwhile, and how often in the look.
  own.look = ({ waste = 0, moves = false, grows = 0, types = false } = {}) => {
    own.waste += waste;
    own.used += grows;
    const itself = own.makes();
    if (moves) own.pointer = { x: own.pointer.x + 1, y: 1 };
    const was = own.clears;
    clearBetween(() => types);
    return { itself, ours: own.clears - was };
  };
  return own;
}

test("the engine never clears in a draw, and each time there's little to free", (t) => {
  for (const used of [48, 92, 116, 150])
    for (const moves of [() => false, () => true, (i) => i % 40 > 10]) {
      const own = engine(t, used);
      own.look();
      assert.equal(own.look().ours, 1, "the first one, once the pointer rests");
      let ours = 0;
      for (let i = 0; i < 2000; i++) {
        const got = own.look({ waste: 1, moves: moves(i) });
        assert.equal(got.itself, false, `${used}MB in use, look ${i}`);
        assert.ok(got.ours <= 1, "never two in a row");
        ours += got.ours;
      }
      assert.ok(ours > 2000 / 25 && ours <= 2000 / 8, `${ours} with ${used}MB in use`);
      assert.ok(
        own.pieces.every((one) => one.self === null),
        "none of ours stays",
      );
    }
});

test("one that's due waits for the pointer to rest, though not for long", (t) => {
  const own = engine(t, 100);
  own.look();
  own.look();
  assert.equal(own.look({ waste: 7 }).ours, 0);
  assert.equal(own.look({ waste: 13, moves: true }).ours, 0);
  assert.equal(own.look().ours, 1);
  assert.equal(own.look({ waste: 25, moves: true }).ours, 1, "with this much to free it would take long");
});

test("one that's due waits while you type, as it does for the pointer", (t) => {
  const own = engine(t, 100);
  own.look();
  own.look();
  assert.equal(own.look({ waste: 20, types: true }).ours, 0);
  assert.equal(own.look({ waste: 5, types: true }).ours, 1, "words can lie in a box all day");
  assert.equal(own.look({ waste: 9 }).ours, 1);
});

test("one that's due waits while you scroll, since the wheel leaves the pointer where it is", (t) => {
  const own = engine(t, 100),
    scrolls = (is) => Object.assign(globalThis.tcSlides, { scrolledAt: is ? Date.now() : 0 });
  t.after(() => scrolls(false));
  own.look();
  own.look();
  scrolls(true);
  assert.equal(own.look({ waste: 20 }).ours, 0);
  assert.equal(own.look({ waste: 5 }).ours, 1, "a long scroll doesn't hold it up for good");
  scrolls(true);
  assert.equal(own.look({ waste: 9 }).ours, 0);
  scrolls(false);
  assert.equal(own.look().ours, 1);
});

test("when what's in use grows a lot, the engine still clears by itself below what it has", (t) => {
  const own = engine(t, 48);
  own.look();
  own.look();
  for (let i = 0; i < 400; i++) {
    own.look({ waste: 1, grows: i < 10 ? 10 : 0, moves: i % 3 > 0 });
    assert.ok(own.full < 256, `${own.full} at look ${i}`);
  }
  assert.equal(globalThis.tcClearing.over, false);
  assert.ok(own.holds() < own.full);
});

test("it still clears close to where the engine can't, however much rubbish there is just then", (t) => {
  for (const used of [150, 155, 160, 163, 165])
    for (const waste of [0.3, 0.7, 1, 1.9, 3]) {
      const own = engine(t, used);
      for (let i = 0; i < 300; i++) own.look({ waste, moves: i % 5 > 0 });
      assert.equal(globalThis.tcClearing.over, false, `${used}MB in use, ${waste} more at each look`);
    }
});

test("after one that came by itself, one at rest finds out what's left", (t) => {
  const own = engine(t, 92);
  own.look();
  own.look();
  assert.ok(own.look({ waste: 100, moves: true }).itself);
  assert.equal(own.look().ours, 1);
  assert.equal(own.look().ours, 0);
});

test("a pointer that never rests after an install puts ours off by a moment, and the engine's own never comes in a draw", (t) => {
  const own = engine(t, 92);
  own.look();
  own.look();
  assert.ok(own.look({ waste: 60, grows: 15, moves: true }).itself, "in the install");
  let ours = 0;
  for (let i = 0; i < 400; i++) {
    const got = own.look({ waste: 1, moves: true });
    assert.equal(got.itself, false, `look ${i}`);
    ours += got.ours;
    if (i === 1) assert.equal(ours, 1);
  }
  assert.ok(ours < 20, `${ours} in all`);
});

test("one that's being filled up on purpose, for a new one to start, is left alone", (t) => {
  const own = engine(t, 92),
    was = globalThis.tcEngine;
  t.after(() => (globalThis.tcEngine = was));
  globalThis.tcEngine = { held: [1] };
  own.look();
  assert.equal(own.look().ours, 0);
});

test("an engine too full to clear is left to the guard, with nothing of ours kept in it", (t) => {
  const own = engine(t, 180);
  own.look();
  assert.equal(own.look().ours, 0);
  assert.ok(globalThis.tcClearing.over);
  assert.ok(
    own.pieces.length && own.pieces.every((one) => one.self === null),
    "what points at itself would stay for good",
  );
  const tried = own.pieces.length;
  own.look();
  assert.equal(own.pieces.length, tried, "it isn't tried again");
});

test("the minute's line says how often it cleared, and not how often it looked", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 123456 });
  const own = engine(t, 92),
    { tally } = globalThis.tcStood;
  tally.clear();
  let ours = 0;
  for (let i = 0; i < 200; i++) ours += own.look({ waste: 1 }).ours;
  assert.ok(ours > 1 && ours < 30, `${ours}`);
  assert.equal(tally.get("clearing memory")[0], ours);
  assert.equal(tally.get("memory in use, about 90MB")[0], ours);
  assert.equal(globalThis.tcClearing.clearedAt, 123456);
  t.mock.timers.tick(500);
  own.look();
  assert.equal(globalThis.tcClearing.clearedAt, 123456);
});
