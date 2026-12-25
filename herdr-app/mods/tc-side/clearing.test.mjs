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
  own.holds = () => own.used + own.waste + 4 * own.pieces.filter((one) => one.self === one).length;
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
  own.look = ({ waste = 0, moves = false, grows = 0 } = {}) => {
    own.waste += waste;
    own.used += grows;
    const itself = own.makes();
    if (moves) own.pointer = { x: own.pointer.x + 1, y: 1 };
    const was = own.clears;
    clearBetween();
    return { itself, ours: own.clears - was };
  };
  return own;
}

test("the engine never clears in a draw, and not much more often than it would by itself", (t) => {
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
      assert.ok(ours > 0 && ours <= 1.35 * Math.ceil(2000 / (used * 0.5)), `${ours} with ${used}MB in use`);
      assert.ok(
        own.pieces.every((one) => one.self === null),
        "none of ours stays",
      );
    }
});

test("one that's due waits for the pointer to rest, though not past the point where it would come by itself", (t) => {
  const own = engine(t, 100);
  own.look();
  own.look();
  assert.equal(own.look({ waste: 42, moves: true }).ours, 0);
  assert.equal(own.look().ours, 1);
  assert.equal(own.look({ waste: 47, moves: true }).ours, 1, "so close to it that it can't wait");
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
  assert.ok(ours < 12, `${ours} in all`);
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
  const own = engine(t, 92),
    { tally } = globalThis.tcStood;
  tally.clear();
  let ours = 0;
  for (let i = 0; i < 200; i++) ours += own.look({ waste: 1 }).ours;
  assert.ok(ours > 1 && ours < 20, `${ours}`);
  assert.equal(tally.get("clearing memory")[0], ours);
  assert.equal(tally.get("memory in use, about 90MB")[0], ours);
});
