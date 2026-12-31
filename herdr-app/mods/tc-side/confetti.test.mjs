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

test("two things bring it once a day, only when something that needed you is dealt with, and a new question sweeps it up for the day", () => {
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

test("a pile of three brings it again the same day, and two don't", () => {
  const one = fresh(),
    three = waits("question a", "question b", "question c");
  for (const [pile, at, thrown] of [
    [asks, 0, true],
    [asks, 1000, false],
    [three, 2000, true],
    [three, 3000, true],
  ]) {
    one.look(pile, NOON + at);
    assert.equal(lies(one), false, "something that needs you sweeps it up");
    one.look(clear, NOON + at);
    assert.equal(lies(one), thrown);
  }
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
  // Those that would move to where they're drawn now: a box Herdr has already seen elsewhere, with a move that takes any time.
  let seen = new Map();
  const glides = (at, more = {}) => {
    const was = seen;
    seen = new Map();
    const drawn = findAll(one.draw(t, { ...box, ...more }, at)[0], ({ elementId: id }) =>
      /^confetti-(fall-|lies-|sinks-|aside-)?.*\d$/.test(id ?? ""),
    );
    for (const el of drawn) seen.set(el.elementId, `${style(el, "left")} ${style(el, "top")}`);
    return drawn.filter(
      (el) =>
        was.has(el.elementId) &&
        was.get(el.elementId) !== seen.get(el.elementId) &&
        (style(el, "spring") || style(el, "transition")?.[1].duration > 1),
    ).length;
  };
  one.look(asks, NOON);
  one.look(clear, NOON);
  glides(NOON); // Held in the check.
  one.air = "thrown";
  assert.ok(glides(NOON + 100) > 0);
  assert.equal(glides(NOON + 2000), 0);
  assert.ok(one.lying);
  assert.equal(glides(NOON + 2100, { high: 128 }), 0, "a doc worth a read came");
  assert.equal(glides(NOON + 2200), 0, "and went");
  assert.equal(glides(NOON + 2300, { width: 340 }), 0);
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
    assert.equal(
      top("confetti-lies") + top("confetti-sinks"),
      box.high - 1 - all[i].high - all[i].lies,
      "what goes up comes down",
    );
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

test("once all of it lies still each piece is far less to draw, in the same place, and never while one still moves", () => {
  const one = fresh(),
    t = theme(),
    box = { width: 460, high: 83, x: 60, y: 20 },
    inner = { left: 56, top: 17, width: 460, high: 83 },
    all = pieces("2026-12-22", 460, 60),
    later = [],
    cx = { timer: { after: (ms, then) => later.push({ ms, then }) }, notify() {} };
  one.look(asks, NOON);
  one.look(clear, NOON);
  one.air = "thrown";
  // Where each piece is, by all of its boxes' own places, and how many boxes it all takes.
  const sum = (els, side) =>
      els.reduce((all, el) => all + (typeof style(el, side) === "number" ? style(el, side) : 0), 0),
    places = (el) =>
      all.map((_, i) => {
        const its = findAll(el, ({ elementId: id }) => id?.startsWith("confetti-") && id.endsWith(`-${i}`));
        assert.ok(its.length);
        return `${sum(its, "left")} ${sum(its, "top")}`;
      }),
    drawn = (at) => {
      const [el] = one.draw(t, box, at, cx);
      return { at: places(el), boxes: findAll(el, () => true).length };
    };
  const down = drawn(NOON + 1400);
  assert.equal(one.lying, "2026-12-22-460");
  one.lying = null;
  one.pushed.set(0, { x: 0, hop: 0, at: NOON + 1300 });
  const moves = drawn(NOON + 1400);
  assert.equal(one.lying, null, "one was pushed just now");
  assert.deepEqual(down.at, moves.at);
  assert.ok(down.boxes < moves.boxes / 2, `${down.boxes} of ${moves.boxes}`);
  assert.equal(later.length, 1, "it's drawn once more by itself");
  later[0].then({ notify() {} });
  drawn(NOON + 3000);
  assert.equal(one.lying, "2026-12-22-460");
  assert.equal(later.length, 1, "and then never again");
  one.push({ x: 200, y: 76 }, all, inner, NOON + 4000);
  assert.ok(one.push({ x: 260, y: 76 }, all, inner, NOON + 4040));
  assert.ok(drawn(NOON + 4040).boxes < moves.boxes / 2, "a push leaves it so");
  // The sidebar folded in the meantime, and what its view had started went with it.
  one.lying = null;
  one.pushed.set(0, { x: 0, hop: 0, at: NOON + 9900 });
  drawn(NOON + 10_000);
  assert.equal(later.length, 2);
  one.pushed.set(0, { x: 0, hop: 0, at: NOON + 10_900 });
  drawn(NOON + 11_000);
  assert.equal(later.length, 2, "one at a time");
  one.pushed.set(0, { x: 0, hop: 0, at: NOON + 19_900 });
  drawn(NOON + 20_000);
  assert.equal(later.length, 3, "another takes the place of one that never came");
});
