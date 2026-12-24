// Tests for confetti.js. Run: node --test herdr-app/mods/tc-side/confetti.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { findAll, host, loadMod, style, theme } from "../../test/fake-host.mjs";

const { Confetti, pieces } = await loadMod("tc-side/confetti.js");
const { setStill } = await import("../../shared/motion.js");
const NOON = new Date(2026, 11, 22, 12).getTime(),
  DAY = 86_400_000;
const fresh = (state = {}) => {
  host.reset({ window: { visible: true }, ...state });
  for (const key of ["confetti", "confetti-dealt"]) localStorage.removeItem(key);
  return new Confetti();
};
const waits = (...keys) => ({
  items: keys.map((key) => ({ key, path: key.split(" ")[1] })),
  isDealtWith: () => true,
  going: false,
  needs: keys.length > 0,
  clear: !keys.length,
  shows: true,
});
const asks = waits("question a", "question b"),
  clear = waits();
const lies = (one) => Boolean(one.kept && !one.kept.swept);

test("it's thrown once a day, only when something that needed you is dealt with, and a new question sweeps it up for the day", () => {
  const one = fresh();
  one.look(clear, NOON);
  assert.equal(lies(one), false, "a sidebar that starts with nothing to do has cleared nothing");
  one.look(asks, NOON);
  one.look({ ...clear, clear: false }, NOON);
  assert.equal(lies(one), false, "the last of it is still on its way out");
  one.look(clear, NOON);
  assert.equal(lies(one), true);
  assert.equal(one.air, "held");
  assert.equal(lies(new Confetti()), true, "a sidebar started over still has it");
  one.look(asks, NOON + 1000);
  one.look(clear, NOON + 2000);
  assert.equal(lies(one), false, "not twice in a day");
  one.look(asks, NOON + DAY);
  one.look(clear, NOON + DAY);
  assert.equal(lies(one), true, "the next day has its own");
});

test("it isn't thrown while an agent's work has gone wrong, and only lies there when nobody could see it fly", () => {
  const wrong = fresh({ shared: { "tc.marks": { k1: "wrong" } } });
  wrong.look(asks, NOON);
  wrong.look(clear, NOON);
  assert.equal(lies(wrong), false);
  for (const [state, shows] of [
    [{ window: { visible: false } }, true],
    [{ window: { visible: true, active: false } }, true],
    [{}, false],
  ]) {
    const away = fresh(state);
    away.look(asks, NOON);
    away.look({ ...clear, shows }, NOON);
    assert.equal(lies(away), true);
    assert.equal(away.air, null);
  }
});

test("once it's down nothing glides, whatever size the Inbox gets, and once it's swept nothing is drawn", () => {
  const one = fresh(),
    t = theme(),
    box = { width: 300, high: 90, x: 60, y: 20 };
  const glides = (at) =>
    findAll(one.draw(t, box, at)[0], (el) => /^confetti-(fall-)?\d+$/.test(el.elementId)).filter(
      (el) => style(el, "transition")[1].duration > 1,
    ).length;
  one.look(asks, NOON);
  one.look(clear, NOON);
  one.air = "thrown";
  assert.ok(glides(NOON + 100) > 0);
  assert.equal(glides(NOON + 2000), 0);
  one.look(asks, NOON + 5000);
  assert.equal(one.draw(t, box, NOON + 5001).length, 1, "it fades first");
  assert.equal(one.draw(t, box, NOON + 9000).length, 0);
  assert.equal(new Confetti().draw(t, box, NOON + 9000).length, 0);
});

test("one thing that came alone clears without it and leaves the day's for a pile, however long that took and through a reload", () => {
  const one = fresh();
  one.look(waits("question a"), NOON);
  one.look(clear, NOON);
  assert.equal(lies(one), false, "one alone");
  one.look(waits("question b"), NOON);
  one.look(clear, NOON);
  assert.equal(lies(one), false, "nor does it count towards the next");
  one.look(waits("question c", "question d"), NOON);
  one.look(waits("question d"), NOON);
  const again = new Confetti();
  again.look(waits("question d"), NOON);
  again.look(clear, NOON);
  assert.equal(lies(again), true, "the sidebar started over in between");
});

test("only what you dealt with counts, once, and not before its answer has really gone", () => {
  const taken = fresh();
  taken.look(asks, NOON);
  taken.look({ ...clear, isDealtWith: ({ key }) => key === "question a" }, NOON);
  assert.equal(lies(taken), false, "the other was taken back");
  const back = fresh();
  back.look(asks, NOON);
  back.look(waits("question b"), NOON);
  back.look(asks, NOON);
  back.look({ ...clear, isDealtWith: ({ key }) => key === "question b" }, NOON);
  assert.equal(lies(back), false, "one asked again after its answer, and then taken back");
  const doc = fresh();
  doc.look(waits("question shop.md"), NOON);
  doc.look(waits("doc shop.md"), NOON);
  doc.look(clear, NOON);
  assert.equal(lies(doc), false, "a doc is no second thing after its own question");
  const slow = fresh();
  slow.look(asks, NOON);
  slow.look({ ...clear, going: true, isDealtWith: () => false }, NOON);
  assert.equal(lies(slow), false, "it's still on its way");
  slow.look(waits("question b"), NOON);
  assert.equal(lies(slow), false, "it came back");
  slow.look({ ...clear, going: true, isDealtWith: () => false }, NOON);
  slow.look(clear, NOON);
  assert.equal(lies(slow), true, "both have gone");
});

test("the pointer pushes only the pieces near it, a fast one further, each comes back down, and with less motion or once swept none moves", () => {
  const WIDTH = 460,
    box = { left: 56, top: 17, width: WIDTH, high: 83 },
    all = pieces("2026-12-22", WIDTH, 60),
    at = NOON + 60_000;
  const lying = () => {
    const one = fresh();
    one.look(asks, NOON);
    one.look(clear, NOON);
    one.air = "thrown";
    one.draw(theme(), { width: WIDTH, high: 83, x: 60, y: 20 }, at);
    return one;
  };
  const swept = (ms) => {
    const one = lying();
    one.push({ x: 200, y: 76 }, all, box, at);
    assert.equal(one.push({ x: 260, y: 76 }, all, box, at + ms), true);
    return one;
  };
  const furthest = (one) => Math.max(...[...one.pushed.values()].map(({ x }) => Math.abs(x)));
  const slow = swept(140),
    fast = swept(40);
  assert.ok(furthest(fast) > furthest(slow));
  for (const [i, { x }] of fast.pushed) {
    assert.ok(all[i].to > 170 && all[i].to < 290, "far from where it went");
    assert.ok(all[i].to + x >= 0 && all[i].to + x < WIDTH);
  }
  const [drawn] = fast.draw(theme(), { width: WIDTH, high: 83, x: 60, y: 20 }, at + 500);
  for (const i of fast.pushed.keys()) {
    const top = (id) =>
      style(findAll(drawn, (el) => el.elementId?.startsWith(id) && el.elementId.endsWith(`-${i}`))[0], "top");
    assert.equal(top("confetti-aside") + top("confetti-sinks"), 0, "what goes up comes down");
  }
  fast.draw(theme(), { width: 220, high: 83, x: 60, y: 20 }, at + 500);
  assert.equal(fast.pushed.size, 0, "a narrower sidebar lays them out anew, with none pushed past its edge");
  const herded = lying();
  for (let i = 0; i < 460; i++) herded.push({ x: i, y: 76 }, all, box, at + i * 40);
  const ends = all.map((piece, i) => piece.to + (herded.pushed.get(i)?.x ?? 0));
  assert.ok(ends.filter((x) => x > WIDTH - 40).length < 8, "a slow pass leaves them spread out");
  all.forEach((piece, i) => {
    const down = lying(),
      x = piece.to + piece.wide / 2 - 8;
    for (let k = 0; k <= 6; k++) down.push({ x: x + (6 - k) * 5, y: 4 + k * 12 }, all, box, at + k * 40);
    assert.ok(
      (down.pushed.get(i)?.x ?? 0) >= 0 || piece.to > WIDTH - 40,
      "coming down beside a piece, drifting, pushes it away",
    );
  });
  assert.equal(lying().push({ x: 200, y: -60 }, all, box, at), false, "over the box");

  const listens = (one) =>
    findAll(one.draw(theme(), box, NOON + 5000)[0], (el) => Boolean(el.handlers?.on_window_mouse_move)).length > 0;
  assert.equal(listens(lying()), true);
  setStill(true);
  assert.equal(listens(lying()), false);
  setStill(false);
  const gone = lying();
  gone.look(asks, NOON + 5000);
  assert.equal(listens(gone), false);
  assert.equal(gone.push({ x: 200, y: 76 }, all, box, at), false);
});

test("it's drawn in the check before it flies, and what's drawn with the Inbox stays as it is until something about it changes", () => {
  const one = fresh(),
    t = theme(),
    box = { width: 300, high: 90, x: 60, y: 20 },
    waits = [],
    drawn = [],
    cx = { timer: { after: (ms, then) => waits.push(then) }, notify: () => drawn.push(one.air) };
  const none = one.looks(box, NOON);
  one.look(asks, NOON);
  one.look(clear, NOON);
  const held = one.looks(box, NOON);
  assert.notEqual(held, none);
  one.draw(t, box, NOON, cx);
  one.draw(t, box, NOON, cx);
  assert.deepEqual([one.air, waits.length], ["held", 1], "however often it's drawn meanwhile");
  waits[0](cx);
  assert.deepEqual(drawn, ["thrown"]);
  const thrown = one.looks(box, NOON + 50);
  assert.notEqual(thrown, held);
  assert.equal(one.looks(box, NOON + 60_000), thrown);
  assert.notEqual(one.looks({ ...box, width: 280 }, NOON + 60_000), thrown);
  one.look(asks, NOON + 70_000);
  assert.notEqual(one.looks(box, NOON + 70_001), thrown, "swept up");
  assert.equal(one.looks(box, NOON + 80_000), none);
});

test("a clearing with no confetti has a glow behind the check: one question alone, or the day's second time", () => {
  const clears = (one, items, now, more = {}) => {
    one.look(items, now);
    one.look({ ...clear, ...more }, now);
    return one.shine.at(now);
  };
  const one = fresh();
  assert.equal(clears(one, waits("question a"), NOON), "before");
  assert.equal(lies(one), false, "and the day's confetti is still to come");
  const timers = [],
    cx = { timer: { after: (_ms, run) => timers.push(run) }, notify() {} },
    drawn = (now) => one.shine.draw(theme(), "inbox", 60, 20, cx, now)[0];
  assert.equal(style(drawn(NOON), "opacity"), 1);
  drawn(NOON);
  assert.equal(timers.length, 1, "drawn twice, it still starts once");
  timers[0](cx);
  assert.equal(style(drawn(NOON), "opacity"), 0);
  assert.equal(one.shine.at(NOON + 5000), null);
  assert.equal(drawn(NOON + 5000), undefined);

  assert.equal(clears(one, asks, NOON + 6000), null, "the confetti is the bigger one, so it's alone");
  assert.equal(lies(one), true);
  assert.equal(clears(one, asks, NOON + 9000), "before");
});

test("there's no glow for what went by itself, out of sight, beside work gone wrong or with less motion asked for", () => {
  const plays = (one, more, before = waits("question a")) => {
    one.look({ ...before, ...more }, NOON);
    one.look({ ...clear, ...more }, NOON);
    return one.shine.at(NOON);
  };
  assert.equal(plays(fresh(), {}), "before");
  assert.equal(plays(fresh(), { isDealtWith: () => false }), null);
  const one = fresh(),
    both = waits("question a", "question b"),
    isDealtWith = ({ key }) => key === "question a";
  one.look({ ...both, isDealtWith }, NOON);
  one.look({ ...waits("question b"), isDealtWith }, NOON);
  one.look({ ...clear, isDealtWith }, NOON);
  assert.equal(one.shine.at(NOON), null, "the last one was taken back");
  assert.equal(plays(fresh(), { shows: false }), null);
  assert.equal(plays(fresh({ window: { visible: true, active: false } }), {}), null);
  assert.equal(plays(fresh({ shared: { "tc.marks": { k1: "wrong" } } }), {}), null);
  setStill(true);
  try {
    assert.equal(plays(fresh(), {}), null);
  } finally {
    setStill(false);
  }
});
