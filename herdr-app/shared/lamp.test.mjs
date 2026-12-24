import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, nested, style } from "../test/fake-host.mjs";

const { theme } = await import("herdr"),
  { dress } = await import("./look.js"),
  { setStill } = await import("./motion.js"),
  { HEAD, PLAYS, PageEdge, Wave, ringColor, ringsOf, sayWave, wave } = await import("./lamp.js");

const FROM = { x: 22, y: 71, many: 3 };
// Each light of a wave: how it stands and what Herdr is told of its two fades.
const lights = (els) =>
  [els].flat().flatMap((el) =>
    findAll(el, (one) => /-in$/.test(one.elementId)).map((one) => {
      const id = one.elementId.slice(0, -3),
        [out] = findAll(el, (one) => one.elementId === `${id}-out`),
        [mask] = findAll(one, (one) => style(one, "size") !== undefined);
      return {
        id,
        shown: style(one, "opacity") * style(out, "opacity"),
        comes: style(one, "transition")[1],
        goes: style(out, "transition")[1],
        middle: [style(mask, "left") + style(mask, "size") / 2, style(mask, "top") + style(mask, "size") / 2].map(
          Math.round,
        ),
        size: style(mask, "size"),
      };
    }),
  );
// A page and the row over it, each with its own part of the wave, on a clock of the test's own.
function views(t, pane = "p1") {
  const clock = { now: 50_000 },
    waits = [],
    cx = { notify() {}, spawn() {}, timer: { after: (ms, then) => waits.push([clock.now + ms, then]) } };
  t.mock.method(Date, "now", () => clock.now);
  const [page, head] = [0, HEAD].map((down) => nested(Wave, { own: { pane: () => pane, down } }, cx).view);
  const drawn = (view) => lights(view.render(cx));
  const passes = (ms) => {
    clock.now += ms;
    for (const one of waits.splice(0)) one[0] <= clock.now ? one[1](cx) : waits.push(one);
  };
  return { clock, page, head, drawn, passes };
}

test("nothing is lit before a wave or after it, each of its lights comes and only then goes, and it leaves from the check", () => {
  const t = dress(theme()),
    before = lights(wave(t, "w", FROM, "before")),
    after = lights(wave(t, "w", FROM, "after"));
  assert.ok(before.length > 3 && [...before, ...after].every(({ shown }) => shown === 0));
  for (const { id, comes, goes, middle } of after) {
    assert.ok(goes.delay >= comes.delay + comes.duration, id);
    assert.ok(goes.delay + goes.duration <= PLAYS, id);
    assert.ok(Math.abs(middle[0] - FROM.x) <= 1 && Math.abs(middle[1] - FROM.y) <= 1, id);
  }
  const [heart, spark, ...rings] = after;
  assert.ok(
    rings.every(({ comes }) => comes.delay > spark.comes.delay),
    "the check lights up first",
  );
  assert.ok(heart.goes.delay >= rings.at(-1).comes.delay, "and stays lit until the last ring has left");
  assert.ok(
    rings.every((one, i) => !i || (one.size > rings[i - 1].size && one.comes.delay > rings[i - 1].comes.delay)),
  );
});

test("the more you dealt with, the further it goes, up to three", () => {
  const [one, two, three, many] = [1, 2, 3, 40].map(ringsOf);
  assert.ok(one < two && two < three && three === many);
  assert.equal(ringsOf(0), one);
});

test("a computer that asks for less motion has the glow at the check and nothing that spreads", () => {
  setStill(true);
  try {
    assert.equal(lights(wave(dress(theme()), "w", FROM, "before")).length, 2);
  } finally {
    setStill(false);
  }
});

test("a page and the row over it draw one wave, from one place and one moment, however late each is drawn", (t) => {
  const { page, head, drawn, passes, clock } = views(t);
  sayWave("p1", FROM);
  const starts = clock.now + drawn(page)[0].comes.delay;
  passes(45);
  const [over] = drawn(head);
  assert.equal(clock.now + over.comes.delay, starts);
  assert.equal(over.middle[1], drawn(page)[0].middle[1] + HEAD);
  assert.equal(drawn(page)[0].goes.delay + clock.now >= starts, true);
});

test("a wave plays once, only on the page it's for, and never on one that's looked at later", (t) => {
  const { page, drawn, passes } = views(t),
    other = nested(
      Wave,
      { own: { pane: () => "p2", down: 0 } },
      { notify() {}, spawn() {}, timer: { after() {} } },
    ).view;
  sayWave("p1", FROM);
  assert.deepEqual(drawn(other), []);
  assert.ok(drawn(page).length);
  passes(500);
  drawn(page);
  passes(PLAYS + 1);
  assert.deepEqual(drawn(page), []);
  sayWave("p1", FROM);
  passes(5000);
  assert.deepEqual(drawn(page), [], "nobody saw it start");
});

test("a second wave has pieces of its own, since the first one's have gone out and Herdr would keep them so", (t) => {
  const { page, drawn, passes } = views(t),
    ids = () => {
      sayWave("p1", FROM);
      const all = drawn(page).map(({ id }) => id);
      passes(PLAYS + 500);
      return all;
    },
    [first, second] = [ids(), ids()];
  assert.ok(first.length && first.length === second.length);
  assert.deepEqual(
    first.filter((id) => second.includes(id)),
    [],
  );
});

test("a busy computer that draws a page late still shows the whole wave, from then on", (t) => {
  const { page, drawn, passes } = views(t);
  sayWave("p1", FROM);
  passes(1200);
  assert.ok(drawn(page).length, "drawn after its moment");
  passes(900); // What turns it on came late as well.
  const [, spark] = drawn(page);
  assert.deepEqual([spark.shown, spark.comes.delay], [0, 0]);
  assert.ok(spark.goes.delay > 0, "it still comes before it goes");
  passes(PLAYS + 1);
  assert.deepEqual(drawn(page), []);
});

test("with two pages side by side each has a wave of its own", (t) => {
  const { page, head, drawn } = views(t),
    { view: beside } = nested(
      Wave,
      { own: { pane: () => "p2", down: 0 } },
      { notify() {}, spawn() {}, timer: { after() {} } },
    );
  sayWave("p1", FROM);
  sayWave("p2", { ...FROM, x: 40 });
  assert.equal(drawn(page)[0].middle[0], FROM.x);
  assert.ok(drawn(head).length);
  assert.equal(drawn(beside)[0].middle[0], 40);
});

test("a page has its faded edge only while it's scrolled", () => {
  const own = { down: () => false, width: 900 },
    { view } = nested(PageEdge, { own }, {});
  const shown = () => style(findAll(view.render(), (one) => one.elementId === "page-edge")[0], "opacity");
  assert.equal(shown(), 0);
  own.down = () => true;
  assert.equal(shown(), 1);
});

test("the rings' pictures have the themes' own colors, since a full-color picture can't take one as it's drawn", () => {
  for (const name of ["dark", "light"]) {
    const { background, colors } = JSON.parse(
        readFileSync(new URL(`../themes/tidy-${name}.json`, import.meta.url), "utf8"),
      ),
      t = { ...dress(theme()), ...colors, background };
    for (const [part, isFar] of [
      ["near", false],
      ["far", true],
    ]) {
      const picture = readFileSync(new URL(`../mods/tc-docs/wave-${part}-${name}.svg`, import.meta.url), "utf8");
      assert.equal(/ color="(#\w+)"/.exec(picture)?.[1], ringColor(t, isFar), `wave-${part}-${name}.svg`);
    }
  }
});
