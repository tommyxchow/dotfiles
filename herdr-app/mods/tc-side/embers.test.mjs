// Tests for embers.js and embers-bed.js. Run: node --test herdr-app/mods/tc-side/embers.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decodePng } from "../../settle.mjs";
import { findAll, host, loadMod, style, theme } from "../../test/fake-host.mjs";

const { Embers } = await loadMod("tc-side/embers.js");
const { setStill } = await import("../../shared/motion.js");
const { BED, HIGH, LONG, STAGES, heatAt, live } = await import("./embers-bed.js");
const { BLOCK } = await import("./town.js");

// Timers as a queue, each run in turn.
function fresh(state = {}) {
  host.reset({ window: { visible: true }, ...state });
  const waits = [],
    drawn = { sidebar: 0, own: 0 },
    cx = { timer: { after: (ms, run) => waits.push({ ms, run }) } },
    embers = new Embers(
      () => drawn.sidebar++,
      () => drawn.own++,
    );
  const next = () => {
    const [one] = waits.splice(0, 1);
    one?.run(cx);
    return one?.ms ?? null;
  };
  return {
    embers,
    drawn,
    cx,
    next,
    all: () => {
      let ms = 0;
      for (let one; (one = next()) !== null;) ms += one;
      return ms;
    },
  };
}
const glows = (embers, wide = 399) => embers.glowing(theme(), wide).length;

test("held still while the small town moves, the same blocks are lit and none turns", () => {
  const { embers, all, cx } = fresh();
  embers.look(true, true, cx);
  all();
  const drawnWith = (isHeld) => embers.glowing(theme(), 399, isHeld),
    turning = (isHeld) =>
      findAll({ children: drawnWith(isHeld) }, (el) => el.calls?.some(([name]) => name === "spin")).length;
  assert.equal(drawnWith(true).length, drawnWith(false).length);
  assert.deepEqual([turning(false), turning(true)], [drawnWith(false).length, 0]);
});

test("they're lit while something needs you, and go out a step at a time once nothing does, in under a second and a half", () => {
  const { embers, drawn, cx, all, next } = fresh();
  assert.equal(glows(embers), 0, "nothing is known yet");
  embers.look(false, true, cx);
  all();
  assert.ok(embers.out);
  embers.look(true, true, cx);
  assert.equal(embers.out, false, "the light of the day goes before they catch, or both would show");
  all();
  assert.ok(embers.lit && glows(embers) > 15);
  embers.look(false, true, cx);
  assert.equal(glows(embers), 0, "none glows up while they go out");
  assert.equal(embers.out, false, "the light of the day waits for them");
  next();
  const [sidebar, seen] = [drawn.sidebar, []];
  let ms = 0;
  for (let one; (one = next()) !== null; ms += one) seen.push(embers.stage);
  assert.deepEqual(seen, [1, 2, 3, STAGES.length]);
  assert.ok(embers.out && ms < 1500, `${ms}ms`);
  assert.equal(drawn.sidebar, sidebar + 1, "the whole sidebar is drawn once, at the end, and never for a step");
  embers.look(false, true, cx);
  assert.equal(next(), null, "and nothing goes on after that");
});

test("something new that needs you while they go out lights them again from where they are", () => {
  const { embers, cx, next, all } = fresh();
  embers.look(true, true, cx);
  all();
  embers.look(false, true, cx);
  for (let i = 0; i < 3; i++) next();
  const from = embers.stage;
  assert.ok(from > 0 && from < STAGES.length);
  embers.look(true, true, cx);
  const seen = [];
  while (next() !== null) seen.push(embers.stage);
  assert.ok(embers.lit);
  assert.ok(Math.max(...seen) <= from, `it went on to ${Math.max(...seen)} first`);
});

test("with less motion asked for, nobody to see it or the sidebar folded, nothing moves and it changes at once", (t) => {
  t.after(() => setStill(false));
  const hidden = fresh({ window: { visible: false } });
  hidden.embers.look(true, true, hidden.cx);
  assert.equal(hidden.embers.stage, 0);
  assert.equal(glows(hidden.embers), 0, "a window nobody sees has them still");
  hidden.embers.look(false, true, hidden.cx);
  assert.ok(hidden.embers.out);
  const folded = fresh();
  folded.embers.look(true, false, folded.cx);
  folded.embers.look(false, false, folded.cx);
  assert.ok(folded.embers.out);
  setStill(true);
  const still = fresh();
  still.embers.look(true, true, still.cx);
  assert.equal(glows(still.embers), 0);
  still.embers.look(false, true, still.cx);
  assert.ok(still.embers.out);
});

test("at every width of the sidebar they end over its first word, and the live ones lie on hot blocks inside it", () => {
  const WORD = 17; // From the line over the Inbox down to the top of its heading's letters.
  const { embers, cx, all } = fresh();
  embers.look(true, true, cx);
  all();
  for (const wide of [260, 330, 399, 480, 500]) {
    const px = BLOCK * Math.max(1, wide / (LONG * BLOCK));
    assert.ok(BED.length * px <= WORD - 4, `the embers at ${wide}px`);
    assert.ok(HIGH * px <= WORD + 0.5, `their glow at ${wide}px`);
    const slots = findAll(
      { children: embers.glowing(theme(), wide) },
      (el) => style(el, "overflow_hidden") !== undefined,
    );
    assert.ok(slots.length >= 14, `${slots.length} at ${wide}px`);
  }
  for (const { x, y, wide } of live())
    for (let i = 0; i < wide; i++)
      assert.ok([2, 3].includes(BED[y][x + i]), `${x + i}, ${y}, where amber would only get darker`);
});

test("each step as they go out is cooler than the one before, and the last has a few left", () => {
  const sums = STAGES.map((_, stage) =>
    BED.flatMap((row, y) => row.map((_, x) => heatAt(x, y, stage))).reduce((a, b) => a + b, 0),
  );
  for (let i = 1; i < sums.length; i++) assert.ok(sums[i] < sums[i - 1] * 0.75, sums.join(" "));
  assert.ok(sums.at(-1) > 0);
  const flares = BED.flatMap((row, y) =>
    row.flatMap((_, x) => STAGES.flatMap((_, i) => (i && heatAt(x, y, i) > heatAt(x, y, i - 1) ? [`${x}, ${y}`] : []))),
  );
  assert.deepEqual(flares, [], "none gets hotter again on the way out");
  const last = BED[0].flatMap((_, x) => (heatAt(x, 0, STAGES.length - 1) ? [x] : []));
  assert.ok(
    last.every((x) => BED[0][x - 1] >= 3 && BED[0][x + 1] >= 3),
    `the last are in the middle of the hot patches: ${last}`,
  );
});

test("the heat lies in patches, so the bed doesn't look like static", () => {
  const hot = BED[0].map((heat) => heat >= 3),
    alone = hot.filter((is, x) => is && !hot[x - 1] && !hot[x + 1]).length;
  assert.ok(
    alone / hot.filter(Boolean).length < 0.25,
    `${alone} of ${hot.filter(Boolean).length} hot blocks lie alone`,
  );
});

test("at the right, where the sidebar ends in the open, they cool and break up, and no dim stretch is a plain line", () => {
  const end = BED.map((row) => row.slice(-6));
  assert.ok(
    end.flat().every((heat) => heat < 2),
    "none of the last is hot",
  );
  assert.ok(end[0].includes(0) && end[0].includes(1), end[0].join(""));
  const { embers, cx, all } = fresh();
  embers.look(true, true, cx);
  all();
  for (const wide of [260, 399, 480]) {
    const film = findAll(
      embers.bank(theme(), wide),
      (el) => style(el, "left") !== undefined && style(el, "left") !== 0,
    )[0];
    const left = film ? style(film, "left") : 0;
    assert.equal((Array.isArray(left) ? left[0] : left) + LONG * BLOCK, wide, `it ends at the edge at ${wide}px`);
  }
  let run = 0;
  const most = Math.max(...BED[0].map((heat) => (run = heat === 1 ? run + 1 : 0)));
  assert.ok(most <= 14, `${most} blocks in a row alike`);
});

test("each block in the pictures is a clean square, with no pale line under it", () => {
  for (const theme of ["dark", "light"]) {
    const { width, data } = decodePng(readFileSync(new URL(`./embers-${theme}.png`, import.meta.url))),
      sharp = width / LONG;
    for (let x = 0; x < LONG; x++) {
      const under = [...BED.map((row) => row[x]), 0].indexOf(0),
        at = (y) => data[(y * width + (x + 0.5) * sharp) * 4 + 3];
      if (!under) continue; // Past where they break up.
      assert.equal(at(under * sharp - 1), 255, `${theme} ${x}`);
      assert.ok(
        at(under * sharp) < 128 && at(under * sharp) - at(under * sharp + 1) < 24,
        `${theme} ${x} has an edge under it`,
      );
    }
  }
});

test("the pictures are of the embers as they lie, so a change to those is drawn again", () => {
  for (const theme of ["dark", "light"]) {
    const { width, height, data } = decodePng(readFileSync(new URL(`./embers-${theme}.png`, import.meta.url))),
      sharp = width / LONG;
    assert.equal(height, HIGH * STAGES.length * sharp);
    const wrong = [];
    for (const stage of STAGES.keys())
      for (let y = 0; y < BED.length; y++)
        for (let x = 0; x < LONG; x++) {
          const at = ((stage * HIGH + y + 0.5) * sharp * width + (x + 0.5) * sharp) * 4;
          if ((data[at + 3] === 255) !== heatAt(x, y, stage) > 0) wrong.push([theme, stage, x, y].join(" "));
        }
    assert.deepEqual(wrong.slice(0, 5), [], "run node herdr-app/draw-embers.mjs");
  }
});
