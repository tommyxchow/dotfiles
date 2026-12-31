// Every drawing an animal can be asked for is there: on Home, beside a name, in a card and on the hills, in each state, each way it looks, on each day with a
// hat, and as it goes from step to step. A missing one is an error in place of the agents, or a gap. This asks the code that draws them, so a new pose,
// move or animal is covered as it's added. Run: node --test herdr-app/shared/drawings-there.test.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { findAll, loadMod, style, theme } from "../test/fake-host.mjs";

const { MOVES, frameOf } = await import("./animal-moves.js"),
  { ANIMALS, animal, signBeside, smallAnimal } = await import("./animals.js"),
  { poseOf } = await import("./figure.js"),
  { HOLIDAYS } = await import("./holidays.js"),
  { Motion } = await import("./motion.js"),
  { moveOf, rowIcon } = await import("./plays.js"),
  { HQ_WEARS, LOOKS } = await import("./worn.js"),
  { movingFigure } = await loadMod("tc-docs/figure-moves.js"),
  { beatOf, drawnAs, figure } = await loadMod("tc-side/hills-crew.js"),
  { AT_SEA } = await loadMod("tc-side/hills-roam.js"),
  { SIZES } = await loadMod("../shared/hills-sizes.js"),
  { trickAt } = await loadMod("tc-side/hills-tricks.js");

const { posesOf } = await import("../pets.mjs");

const EVERYONE = [...LOOKS, HQ_WEARS],
  STATES = ["working", "waiting", "blocked", "wrong", "done", "idle", "shipped"],
  GAZES = ["stands", "left", "right", "up"],
  // A plain day, and one of each with a hat.
  DAYS = [
    new Date(2027, 5, 9, 12),
    ...HOLIDAYS.map(({ on }) => Array.from({ length: 366 }, (_, i) => new Date(2027, 0, 1 + i, 12)).find(on)),
  ];
const there = new Map();
// Its drawings, each a file that's there with a place and a size of its own.
function drawingsIn(el, why) {
  const all = findAll({ children: [el].flat() }, (n) => /\.svg$/.test(n.arg ?? ""));
  assert.ok(all.length, `${why}: nothing is drawn`);
  for (const one of all) {
    if (!there.has(one.arg)) there.set(one.arg, existsSync(new URL(`../${one.arg}`, import.meta.url)));
    assert.ok(there.get(one.arg), `${why} asks for ${one.arg}, which isn't there`);
    for (const side of ["left", "top", "w", "h"])
      assert.ok(!Number.isNaN(Number(style(one, side) ?? 0)), `${why}: ${one.arg} has no ${side}`);
  }
  return all.map(({ arg }) => arg);
}
// HQ is always at work and awake, on Home by the way it looks and with no log of its own, so it never sleeps, calls or hops.
const statesOf = (wears) => (wears === HQ_WEARS ? ["working"] : STATES),
  sleepsOf = (wears) => (wears === HQ_WEARS ? [false] : [false, true]);
const agentOf = (wears, state, more) => ({
  address: "a",
  name: "nav",
  app: { icon: "icons/claude.svg" },
  state,
  wears,
  hq: wears === HQ_WEARS,
  since: Date.now() - 1000,
  ...more,
});
const sleeps = () => ({ since: Date.now() - 3_600_000, finished: { at: Date.now() - 3_600_000 } });
// Runs `check(why)` on each of the days.
function eachDay(t, check) {
  t.mock.timers.enable({ apis: ["Date"] });
  for (const [i, day] of DAYS.entries()) {
    t.mock.timers.setTime(day.getTime());
    check(i ? HOLIDAYS[i - 1].name : "a plain day");
  }
}

test("on Home every animal has the drawing of each state, awake and asleep, with the pointer on it and through its whole move, on any day", (t) => {
  eachDay(t, (day) => {
    for (const wears of EVERYONE) {
      const draw = (agent, more) =>
        movingFigure(new Motion().on(theme(), null), agent, () => ({ children: [] }), {
          ...{ size: 30, id: "w", card: "c", turn: 0, entries: [] },
          ...more,
        });
      for (const state of statesOf(wears))
        for (const more of [{}, sleeps()])
          drawingsIn(draw(agentOf(wears, state, more)), `${wears}, ${state}, on ${day}`);
      for (const isAsleep of sleepsOf(wears))
        for (const one of moveOf(wears, isAsleep).goes)
          drawingsIn(
            draw(agentOf(wears, isAsleep ? "idle" : "working", isAsleep ? sleeps() : {}), {
              moving: ({ goes }) => ({ ...frameOf(one), next: goes.map((its) => frameOf(its).as) }),
            }),
            `${wears} in its move, on ${day}`,
          );
      if (wears === HQ_WEARS)
        for (const looks of ["stands", "right"])
          drawingsIn(draw({ ...agentOf(wears, "working"), looks }), `HQ looks ${looks}, on ${day}`);
    }
  });
});

test("every animal has the drawings it goes between at each step it comes to, and as it hops for a long job, on any day", (t) => {
  const cx = { notify() {}, spawn() {}, timer: { after() {} } };
  eachDay(t, (day) => {
    for (const wears of LOOKS) {
      const motion = new Motion(),
        entries = [];
      const draw = (step) => {
        motion.seen();
        let el;
        motion.drawing(cx, () => {
          const how = { size: 30, id: "w", card: "c", turn: 0, entries, step };
          el = movingFigure(motion.on(theme(), cx), agentOf(wears, "working"), () => ({ children: [] }), how);
          return el;
        });
        return new Set(drawingsIn(el, `${wears} at ${step}, on ${day}`).filter((file) => /animal-/.test(file)));
      };
      for (let i = 0; i < 8; i++) {
        draw("plan");
        t.mock.timers.tick(500); // What it does as the page opens isn't a walk.
      }
      const isGhost = day === "Halloween";
      for (const step of ["build", "review", "uat", "shipped"]) {
        assert.equal(draw(step).size, isGhost ? 1 : 2, `${wears} at ${step}, on ${day}`);
        for (let i = 0; i < 8; i++) {
          t.mock.timers.tick(500);
          draw(step);
        }
      }
      const at = Date.now(),
        took = { started: { at: at - 5 * 3_600_000 }, live: { at } };
      entries.push({ kind: "shipped", by: "nav", at, took });
      for (let i = 0; i < 4; i++) {
        draw("shipped");
        t.mock.timers.tick(300);
      }
    }
  });
});

test("beside a name and in the card that opens every animal has each drawing of its move and of how it rests, on any day", (t) => {
  eachDay(t, (day) => {
    for (const wears of EVERYONE) {
      const why = `${wears}, on ${day}`,
        icon = () => smallAnimal(wears, 14);
      drawingsIn([icon(), smallAnimal(wears, 28)], why);
      for (const isAsleep of sleepsOf(wears)) {
        const { goes } = moveOf(wears, isAsleep),
          next = goes.map((one) => frameOf(one).as);
        for (const frame of [
          null,
          { as: null, on: 0, up: 0, next },
          ...goes.map((one) => ({ ...frameOf(one), next: [] })),
        ]) {
          drawingsIn(
            rowIcon(icon(), wears, isAsleep, () => frame),
            why,
          );
        }
      }
    }
  });
});

test("on the hills every animal has each drawing asked for on its sheet, at both sizes and both ways round, on any day", (t) => {
  const all = (its) => its.flatMap((as) => (as.endsWith("-left") ? [as] : [as, `${as}-left`]));
  eachDay(t, (day) => {
    for (const wears of EVERYONE) {
      const hq = wears === HQ_WEARS,
        asked = new Set();
      for (const state of STATES)
        for (const looks of hq ? GAZES : [null])
          for (const more of [{}, sleeps()]) {
            const agent = agentOf(wears, state, { ...more, looks }),
              as = drawnAs(agent, poseOf(agent));
            asked.add(as);
            for (let at = 0; at < 30_000; at += 140) asked.add(beatOf(agent, as, at)?.as ?? as);
          }
      if (!hq) {
        for (const what of ["trick", "joy", "wakes"])
          for (let i = 0; trickAt(wears, i, what); i++) asked.add(trickAt(wears, i, what).as);
        for (const as of ["steps", "faces"]) asked.add(as); // As it walks, and as you point at it.
      }
      for (const size of hq ? ["near"] : ["near", "far"])
        for (const as of hq ? asked : all([...asked])) {
          const { heads } = SIZES[wears][size];
          // One that isn't on it would be drawn as it stands, without a word.
          assert.ok(Object.hasOwn(heads, as.replace(/-left$/, "")), `${wears} ${size} has no ${as}`);
          drawingsIn(figure(theme(), agentOf(wears, "working"), as, size), `${wears} ${size} ${as}, on ${day}`);
        }
    }
  });
});

test("every drawing of every animal can be drawn on any day at the sizes it's shown at", (t) => {
  eachDay(t, (day) => {
    const today = HOLIDAYS.find(({ name }) => name === day) ?? null;
    for (const wears of EVERYONE)
      for (const as of new Set([
        ...["stands", "works", ...(wears === HQ_WEARS ? [] : ["looks", "waves", "cheer", "nap", "peek"])],
        ...MOVES[wears].goes.map((one) => frameOf(one).as),
      ]))
        for (const size of [15, 30, 36]) drawingsIn(animal(wears, as, size, today), `${wears} ${as}, on ${day}`);
  });
});

test("one drawn in its patch of water is out in the bay on the hills, or it would walk over the grass in it", () => {
  for (const [wears, { swims }] of Object.entries(ANIMALS)) assert.ok(!swims || AT_SEA.has(wears), wears);
});

test("the sign beside one on Home that needs you, or whose work went wrong, covers none of it", () => {
  const SIZE = 30,
    CELL = SIZE / 10,
    SIGN = 12,
    FAR = 12; // More than that and it's nobody's. One that sits low has it over its back.
  for (const wears of LOOKS)
    for (const as of ["faces", "sits"]) {
      const at = findAll(animal(wears, as, SIZE), (n) => style(n, "top") !== undefined)[0],
        rows = posesOf(wears, "near")[as],
        feet = style(at, "top") + SIZES[wears].near.tall * CELL,
        starts = rows
          .map((row, y) => ({ first: row.search(/[^.]/), top: feet - (rows.length - y) * CELL }))
          .filter(({ first, top }) => first >= 0 && top < 1 + SIGN && top + CELL > 1)
          .map(({ first }) => style(at, "left") + first * CELL),
        gap = Math.min(...starts) - (signBeside(wears) + SIGN);
      if (starts.length) assert.ok(gap >= 0 && (as === "sits" || gap <= FAR), `${wears} ${as}: ${gap}`);
    }
});
