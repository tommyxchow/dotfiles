// Tests for figure-moves.js. Run: node --test herdr-app/mods/tc-docs/figure-moves.test.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { findAll, loadMod, style, text, theme } from "../../test/fake-host.mjs";

const { movingFigure, cheeredAt } = await loadMod("tc-docs/figure-moves.js"),
  { asleep } = await import("../../shared/figure.js"),
  { appIcon } = await import("../../shared/app-icon.js"),
  { Motion } = await import("../../shared/motion.js");
const NOW = new Date(2026, 11, 22, 12).getTime(),
  MINUTE = 60_000;

test("only an agent at rest falls asleep, after five minutes, and one whose work shipped counts from then", () => {
  assert.equal(asleep({ state: "idle", since: NOW - 6 * MINUTE }, NOW), true);
  assert.equal(asleep({ state: "idle", since: NOW - 4 * MINUTE }, NOW), false);
  for (const state of ["working", "blocked", "wrong", "done"])
    assert.equal(asleep({ state, since: NOW - 60 * MINUTE }, NOW), false, state);
  assert.equal(
    asleep({ state: "waiting", sleeps: false }, NOW),
    false,
    "one that waits sleeps when the sidebar says so",
  );
  assert.equal(asleep({ state: "waiting", sleeps: true }, NOW), true);
  assert.equal(asleep({ state: "idle" }, NOW), false, "since when isn't known");
  assert.equal(asleep({ state: "shipped", since: NOW - 60 * MINUTE, finished: { at: NOW - MINUTE } }, NOW), false);
});

test("a hop is for its own job of three hours or more", () => {
  const shipped = (by, hours, at) => ({
    kind: "shipped",
    by,
    at,
    took: { started: { at: at - hours * 60 * MINUTE }, live: { at } },
  });
  const entries = [
    shipped("nav", 1, NOW),
    shipped("export", 5, NOW - MINUTE),
    { kind: "shipped", by: "nav", at: NOW - 2 * MINUTE },
    shipped("nav", 3, NOW - 9 * MINUTE),
  ];
  assert.equal(cheeredAt(entries, "Nav"), NOW - 9 * MINUTE);
  assert.equal(cheeredAt(entries, "other"), null);
  assert.equal(
    cheeredAt([{ ...entries[3], at: NOW }], "nav"),
    NOW - 9 * MINUTE,
    "said again later, it's still the same job",
  );
});

test("on a holiday each harness's character is dressed for it, awake or asleep, and an icon that isn't one stays as it is", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const drawn = (icon, state, date) => {
    t.mock.timers.setTime(date.getTime());
    const agent = { address: "t1", name: "nav", app: { icon }, state, since: date.getTime() - 60 * MINUTE };
    return {
      children: [
        movingFigure(new Motion().on(theme(), null), agent, () => appIcon({ icon }, 30, theme()), {
          size: 30,
          id: "w",
          card: "c",
          turn: 0,
          entries: [],
        }),
      ],
    };
  };
  const drawings = (...of) => [
      ...new Set(
        findAll(drawn(...of), (n) => n.kind === "image" || n.kind === "svg").map(
          (n) => /([\w-]+)\.svg$/.exec(n.arg)?.[1],
        ),
      ),
    ],
    hatAt = (size) => {
      t.mock.timers.setTime(new Date(2026, 11, 24, 12).getTime());
      const el = movingFigure(
          new Motion().on(theme(), null),
          { address: "t1", name: "nav", app: { icon: "icons/claude.svg" }, state: "working", since: Date.now() },
          () => ({ children: [] }),
          { size, id: "w", card: "c", turn: 0, entries: [] },
        ),
        [hat] = findAll({ children: [el] }, (n) => /santa-hat/.test(n.arg ?? ""));
      return [style(hat, "w"), style(hat, "h")];
    },
    zs = (icon, date) => findAll(drawn(icon, "idle", date), (n) => style(n, "h") === 2 && style(n, "w") === 8).length; // Each large one has two such lines.
  const claude = "icons/claude.svg",
    opencode = "icons/opencode.svg",
    codex = "icons/codex.svg",
    eve = new Date(2026, 11, 31, 23, 59, 59),
    day = new Date(2027, 0, 1),
    after = new Date(2027, 0, 2),
    spooky = new Date(2027, 9, 31, 12);
  assert.deepEqual(
    hatAt(36),
    hatAt(24).map((px) => px * 1.5),
    "it grows with who wears it",
  );
  for (const date of [eve, day]) assert.ok(drawings(claude, "working", date).includes("party-hat"));
  assert.ok(!drawings(claude, "working", after).includes("party-hat"));
  assert.deepEqual(drawings(claude, "idle", eve), ["claude-nap", "party-hat"]);
  assert.deepEqual(drawings(claude, "idle", spooky), ["claude-ghost-nap"]);
  assert.deepEqual(
    [drawings(opencode, "working", eve), drawings(opencode, "idle", eve), drawings(opencode, "idle", spooky)],
    [["opencode-30", "party-hat"], ["opencode-nap", "party-hat"], ["opencode-ghost-nap"]],
  );
  assert.deepEqual(drawings(codex, "working", eve), ["codex"]);
  assert.equal(zs(codex, eve), 2, "its zs keep their places too");
});

test("it hops once it stands on its last step, whether its ship is logged before or after it gets there", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const page = () => {
      const motion = new Motion(),
        log = [];
      return {
        log,
        hops: (arrived) => {
          t.mock.timers.tick(500);
          motion.seen();
          return findAll(
            {
              children: [
                movingFigure(
                  motion.on(theme(), null),
                  { name: "nav", app: { icon: "icons/claude.svg" }, state: "working" },
                  () => ({ children: [] }),
                  { size: 24, id: "w", card: "c", turn: 0, entries: log, arrived },
                ),
              ],
            },
            (n) => n.elementId === "w-up-0",
          ).some((n) => style(n, "top") === -13);
        },
      };
    },
    ships = (log) =>
      log.push({
        kind: "shipped",
        by: "nav",
        took: { started: { at: Date.now() - 200 * MINUTE }, live: { at: Date.now() - MINUTE } },
      });
  const settled = (one, arrived) => {
    for (let i = 0; i < 8; i++) assert.equal(one.hops(arrived), false);
  };

  const first = page();
  settled(first, false);
  ships(first.log);
  assert.deepEqual(
    [first.hops(false), first.hops(false), first.hops(true)],
    [false, false, true],
    "logged first, it waits",
  );
  const after = page();
  settled(after, true);
  ships(after.log);
  assert.equal(after.hops(true), true, "there first");
  const stays = page();
  settled(stays, false);
  ships(stays.log);
  const seen = Array.from({ length: 30 }, () => stays.hops(false));
  assert.deepEqual(
    [seen.indexOf(true) > 15, seen.at(-1)],
    [true, false],
    "on to something else already, it hops where it stands",
  );
});

test("the boxes of a hop, and the two drawings of one at work, are there from one draw before it moves until it's over", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const motion = new Motion(),
    waits = [],
    cx = { notify() {}, spawn() {}, timer: { after: (_ms, run) => waits.push(run) } },
    log = [];
  let step = "build";
  const draw = () => {
    motion.seen();
    let el;
    motion.drawing(cx, () => {
      el = movingFigure(
        motion.on(theme(), cx),
        { name: "nav", app: { icon: "icons/claude.svg" }, state: "working", animal: "dog" },
        () => ({ children: [] }),
        { size: 24, id: "w", card: "c", turn: 0, entries: log, step },
      );
      return el;
    });
    return [
      findAll({ children: [el] }, (n) => n.elementId === "w-up-0").map((n) => style(n, "top")),
      findAll({ children: [el] }, (n) => /animal-/.test(n.arg ?? "")).map((n) => /dog-(\w+)/.exec(n.arg)[1]),
    ];
  };
  const later = (ms) => {
    t.mock.timers.tick(ms);
    for (const run of waits.splice(0)) run(cx);
  };
  for (let i = 0; i < 8; i++) {
    assert.deepEqual(draw(), [[], ["digs"]], "at rest");
    later(500);
  }
  step = "review";
  const digs = ["digs", "scoops", "digs", "scoops", "digs"];
  assert.deepEqual(draw(), [[], digs]);
  later(50);
  assert.deepEqual(draw(), [[], digs]);
  for (let i = 0; i < 8; i++) {
    later(500);
    draw();
  }
  assert.deepEqual(draw(), [[], ["digs"]]);
  log.push({
    kind: "shipped",
    by: "nav",
    took: { started: { at: Date.now() - 200 * MINUTE }, live: { at: Date.now() } },
  });
  assert.deepEqual(draw(), [[0], ["digs", "faces", "digs"]]);
  later(50);
  assert.deepEqual(draw()[0], [-13]);
});

test("every animal that comes to a step goes between two drawings that are there, in a hat too", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 25, 12).getTime() });
  const { MOVES } = await import("../../shared/animal-moves.js"),
    cx = { notify() {}, spawn() {}, timer: { after() {} } };
  for (const animal of Object.keys(MOVES)) {
    const motion = new Motion();
    const draw = (step) => {
      motion.seen();
      let el;
      motion.drawing(cx, () => {
        el = movingFigure(
          motion.on(theme(), cx),
          { name: "nav", app: { icon: "icons/claude.svg" }, state: "working", animal },
          () => ({ children: [] }),
          { size: 30, id: "w", card: "c", turn: 0, entries: [], step },
        );
        return el;
      });
      return findAll({ children: [el] }, (n) => /animal-/.test(n.arg ?? "")).map((n) => n.arg);
    };
    for (let i = 0; i < 8; i++) {
      draw("build");
      t.mock.timers.tick(500); // What it does as the page opens isn't a walk.
    }
    const drawings = new Set(draw("review"));
    assert.equal(drawings.size, 2, `${animal}: ${[...drawings].join(", ")}`);
    for (const file of drawings) assert.ok(existsSync(new URL(`../../${file}`, import.meta.url)), file);
  }
});

test("how far one comes up over its square, with what it wears, is what a card leaves room for", async () => {
  const { reaches } = await import("../../shared/figure.js"),
    { HOLIDAYS } = await import("../../shared/holidays.js"),
    party = HOLIDAYS.find(({ name }) => name === "New Year's"),
    of = (icon, on) => reaches({ app: { icon: `icons/${icon}.svg` } }, 24, on);
  assert.deepEqual([of("claude", null), of("claude", party), of("opencode", party)], [-5, 12, 15]);
  assert.equal(of("gear", party), 0, "one with no character wears nothing");
  // Upright as it calls you, a dolphin's hat is higher than at rest or at work.
  assert.equal(Math.round(reaches({ app: null, animal: "dolphin" }, 24, party)), 16);
});

test("an agent is its animal in every pose, whatever it runs, with the day's hat on and nothing in its hands", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const drawn = (more, date, step = null) => {
    t.mock.timers.setTime(date.getTime());
    const agent = {
        address: "t1",
        name: "nav",
        app: { icon: "icons/claude.svg" },
        state: "working",
        since: date.getTime() - 60 * MINUTE,
        animal: "wolf",
        ...more,
      },
      el = movingFigure(new Motion().on(theme(), null), agent, () => ({ children: [] }), {
        size: 30,
        id: "w",
        card: "c",
        turn: 0,
        entries: [],
        step,
      });
    return findAll({ children: [el] }, (n) => n.kind === "image").map((n) => /([\w-]+)\.svg$/.exec(n.arg)[1]);
  };
  const plain = new Date(2026, 5, 10, 12),
    christmas = new Date(2026, 11, 25, 12);
  for (const app of [{ icon: "icons/claude.svg" }, { icon: "icons/opencode.svg" }, { icon: "icons/agent.svg" }, null]) {
    assert.deepEqual(drawn({ app }, plain), ["animal-wolf-howls"]);
    assert.deepEqual(drawn({ app, state: "waiting", sleeps: false }, plain), ["animal-wolf-sits"]);
    assert.deepEqual(drawn({ app, state: "waiting", sleeps: true }, plain), ["animal-wolf-naps"]);
    assert.deepEqual(drawn({ app, state: "idle" }, plain), ["animal-wolf-naps"]);
    assert.deepEqual(drawn({ app, state: "idle" }, christmas), ["animal-wolf-naps", "santa-hat"]);
    assert.deepEqual(drawn({ app }, plain, "build"), ["animal-wolf-howls"]);
    assert.deepEqual(drawn({ app }, new Date(2026, 9, 31, 12)), ["animal-wolf-ghost"]);
    assert.deepEqual(
      drawn({ app }, new Date(2026, 10, 26, 12)),
      ["feathers", "animal-wolf-howls"],
      "with its own nose",
    );
  }
  for (const animal of [null, undefined])
    assert.ok(!drawn({ animal }, plain).some((name) => /animal|wears/.test(name)));
});
