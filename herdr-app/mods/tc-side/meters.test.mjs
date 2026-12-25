import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

host.reset({});
const { Easing } = await loadMod("tc-side/meters.js");

// A ring that says `from` and then `to`: every place it's drawn at, by a clock that runs its timers.
function glide(test, from, to) {
  let now = 1_000_000;
  test.mock.method(Date, "now", () => now);
  const waits = [],
    places = [],
    rings = new Easing(),
    cx = { timer: { after: (ms, then) => waits.push({ at: now + ms, then }) }, notify: () => draw(to) },
    draw = (used) => places.push(rings.at("cpu", used, cx));
  draw(from);
  now += 10_000;
  draw(to);
  while (waits.length) {
    const next = waits.shift();
    now = next.at;
    next.then(cx);
  }
  test.mock.restoreAll();
  return { places, took: now - 1_010_000 };
}

test("a ring takes a step only where it has gone a pixel, since each has Herdr lay out the whole window", (test) => {
  assert.deepEqual(glide(test, 40, 41).places, [40, 41], "less than a pixel is one draw");
  const { places, took } = glide(test, 40, 50);
  assert.equal(places.at(-1), 50);
  assert.ok(places.length <= 7, `${places.length} draws for six pixels`);
  assert.ok(took <= 500, `${took} ms`);
  places.slice(1).reduce((was, at) => (assert.ok(at > was, `${was} to ${at}`), at), 40);
  const far = glide(test, 10, 90).places;
  assert.ok(far.length >= 7, `${far.length} draws, so a long way still glides`);
  assert.equal(far.at(-1), 90);
});

test("the steps end where another draw took the ring there first", (test) => {
  let now = 1_000_000,
    draws = 0;
  test.mock.method(Date, "now", () => now);
  const waits = [],
    rings = new Easing(),
    cx = { timer: { after: (_ms, then) => waits.push(then) }, notify: () => draws++ };
  rings.at("cpu", 10, cx);
  now += 10_000;
  rings.at("cpu", 90, cx);
  now += 1000;
  assert.equal(rings.at("cpu", 90, cx), 90, "the row drew for something else");
  for (let n = 0; n < 5 && waits.length; n++) waits.shift()(cx);
  assert.deepEqual([waits.length, draws], [0, 0]);
});

test("a ring that went away halfway has the others draw no more for it", (test) => {
  const draws = (gone) => {
    let now = 1_000_000,
      drew = 0;
    test.mock.method(Date, "now", () => now);
    const waits = [],
      rings = new Easing(),
      both = (cpu, limit) => (rings.at("cpu", cpu, cx), limit !== null && rings.at("limit", limit, cx)),
      cx = { timer: { after: (ms, then) => waits.push([ms, then]) }, notify: () => (drew++, both(46, null)) };
    both(40, 10);
    now += 10_000;
    if (gone) both(40, 90);
    waits.length = 0;
    rings.waits = false;
    now += 10_000;
    both(46, null);
    while (waits.length) {
      const [ms, then] = waits.shift();
      now += ms;
      then(cx);
    }
    test.mock.restoreAll();
    return drew;
  };
  assert.ok(draws(true) <= draws(false) + 1, `${draws(true)} draws, and ${draws(false)} without it`);
});

test("a ring told something new halfway goes on from where it is", (test) => {
  let now = 1_000_000;
  test.mock.method(Date, "now", () => now);
  const rings = new Easing(),
    cx = { timer: { after() {} }, notify() {} };
  rings.at("cpu", 10, cx);
  now += 10_000;
  rings.at("cpu", 90, cx);
  now += 100;
  const half = rings.at("cpu", 90, cx),
    back = rings.at("cpu", 10, cx);
  assert.ok(half > 10 && half < 90);
  assert.ok(back < half && back > 10, `${half}, then ${back}`);
});
