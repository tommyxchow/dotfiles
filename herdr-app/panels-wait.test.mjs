import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { idleIn } from "./fresh-engine.mjs";
import { AWAY_MS, LATE_MS, RUNS_MS, TOGETHER_MS, TRIES, panelsWait, untilLive, why } from "./panels-wait.mjs";
import { tempFolder } from "./test/temp-folder.mjs";

// A computer with Herdr open and somebody at it, whose panels are from commit `at.in` while the checkout is at `at.head`.
function computer({ knows = true, open = true } = {}) {
  const app = tempFolder("panels-wait-"),
    at = { now: 1_000_000, still: 0, open, in: "a", head: "a", started: 0, told: [] };
  writeFileSync(join(app, "panel-engine.json"), JSON.stringify({ id: "x", loads: 4, ...(knows && { waits: true }) }));
  const isIn = (commit) => writeFileSync(join(app, "panels.commit"), `${(at.in = commit)}\n`);
  isIn("a");
  const wait = panelsWait(app, {
    clock: () => at.now,
    idle: async () => at.still,
    open: async () => at.open,
    differs: async (was) => was !== at.head,
    start: () => at.started++,
    tell: ({ says }) => at.told.push(says),
  });
  const pull = (commit) => {
    at.head = commit;
    return wait.ask(["mods"]);
  };
  // An install puts in what's there as it starts, and looks at the file at its end.
  const install = async (commit = at.head) => {
    isIn(commit);
    await wait.done(["mods"]);
  };
  // Its program's own end, as the one that was started last.
  const ended = (code, said = "", commit = "") => wait.ended(wait.waiting()?.started, code, said, commit);
  return { at, app, wait, pull, install, isIn, ended };
}

test("the first update waits 27 minutes with someone there, and the next ones go in with it", async () => {
  const { at, wait, pull, install, ended } = computer(),
    due = at.now + TOGETHER_MS;
  assert.equal(await pull("b"), due);
  at.now += 10 * 60_000;
  assert.equal(await pull("c"), due, "a later one doesn't put it off");
  at.now = due - 1;
  assert.equal(await wait.go(), false);
  at.now = due;
  assert.equal(await wait.go(), true);
  assert.equal(await wait.go(), false, "it's started once");
  assert.equal(at.started, 1);
  await install();
  assert.equal(at.in, "c");
  assert.equal(existsSync(wait.file), false);
  assert.equal(ended(0), null);
  assert.equal(await wait.go(), false);
});

test("it goes in sooner once nobody has been there for three minutes", async () => {
  const { at, wait, pull } = computer();
  await pull("b");
  at.still = AWAY_MS - 1;
  assert.equal(await wait.go(), false);
  at.still = null;
  assert.equal(await wait.go(), false, "not knowing isn't nobody");
  at.still = AWAY_MS;
  assert.equal(await wait.go(), true);
});

test("an update goes right in with nobody there, no window, no way to tell, or a sidebar that wouldn't start it", async () => {
  for (const [how, set] of [
    [{}, { still: AWAY_MS }],
    [{}, { still: null }],
    [{ open: false }, {}],
    [{ knows: false }, {}],
  ]) {
    const { at, wait, pull } = computer(how);
    Object.assign(at, set);
    assert.equal(await pull("b"), null);
    assert.equal(existsSync(wait.file), false);
  }
  const { pull } = computer();
  assert.equal(await pull("a"), null, "nor does one with nothing for the panels wait");
});

test("what's pulled while an install runs waits for the next one", async () => {
  const { at, wait, pull, install, ended } = computer();
  await pull("b");
  at.now += TOGETHER_MS;
  await wait.go();
  assert.equal(await pull("c"), at.now);
  await install("b");
  assert.equal(wait.waiting().due, at.now + TOGETHER_MS);
  assert.equal(ended(0), null, "and the one that ended doesn't touch it");
  assert.equal(wait.waiting().started, undefined);
  at.now += TOGETHER_MS;
  assert.equal(await wait.go(), true);
});

test("one that fails is tried once more, and only then does it say why, to HQ and to whoever installs or waits next", async () => {
  const { at, wait, pull, ended } = computer();
  await pull("b");
  at.now += TOGETHER_MS;
  for (let i = 0; i < TRIES; i++) {
    assert.equal(await wait.go(), true);
    assert.equal(ended(1, "  OK    a\n  WARN  no room on the disk\n  OK    b\n", "b"), "no room on the disk");
    assert.deepEqual(at.told, i ? ["no room on the disk"] : []);
  }
  assert.equal(await wait.go(), false);
  const { ok, says } = await untilLive(wait, { has: () => false, name: "b" });
  assert.equal(ok, false);
  assert.match(says, /^FAILED .*no room on the disk/);
  assert.equal(await pull("c"), null, "the next install goes right in");
  assert.equal(why("one\ntwo\n\n"), "two");
});

test("one that found another install still running isn't a failure", async () => {
  const { at, wait, pull, ended } = computer();
  await pull("b");
  at.now += TOGETHER_MS;
  for (let i = 0; i <= TRIES; i++) {
    assert.equal(await wait.go(), true);
    assert.equal(ended(75, "  WARN  the other install is still running\n"), null);
  }
});

test("one that was cut off, by a restart or so, starts again, and one nobody started goes in with the next install", async () => {
  const { at, wait, pull } = computer();
  await pull("b");
  at.now += TOGETHER_MS + LATE_MS;
  assert.equal(await pull("c"), at.now - LATE_MS);
  assert.equal(await wait.go(), true);
  at.now += RUNS_MS;
  assert.equal(await wait.go(), true);
  assert.deepEqual(at.told, []);
  at.now += RUNS_MS;
  assert.equal(await wait.go(), false, "cut off each time it's a failure too");
  assert.match(at.told.join(), /cut off/);
  assert.equal(await wait.go(), false);
  assert.equal(at.told.length, 1);
  assert.match((await untilLive(wait, { has: () => false, name: "c" })).says, /^FAILED .*cut off/);
  const other = computer();
  await other.pull("b");
  other.at.now += TOGETHER_MS + LATE_MS + 1;
  assert.equal(await other.pull("c"), null);
});

test("an update that was taken back, or that another install took along, is no longer waited for", async () => {
  const { at, wait, pull } = computer();
  await pull("b");
  at.head = "a";
  at.still = AWAY_MS;
  assert.equal(await wait.go(), false);
  assert.equal(existsSync(wait.file), false);
  assert.equal(at.started, 0);
});

test("waiting for a commit ends once it's in, and at once where none is on its way", async () => {
  const { at, wait, pull, install } = computer(),
    waits = (name, more) =>
      untilLive(wait, {
        name,
        has: (was) => was >= name,
        clock: () => at.now,
        rest: async (ms) => {
          at.now += ms;
          if (at.now >= 1_000_000 + TOGETHER_MS && at.in !== at.head) await install();
        },
        ...more,
      });
  await pull("b");
  assert.deepEqual(await waits("b"), { ok: true, says: "LIVE  b is in Herdr's panels" });
  assert.ok(at.now >= 1_000_000 + TOGETHER_MS);
  assert.match((await waits("c")).says, /^NOTHING WAITS/);
  await pull("c");
  assert.match((await waits("c", { rest: async (ms) => (at.now += ms) })).says, /^STILL WAITING/);
});

test("a clock that was put back holds nothing up", async () => {
  const { at, wait, pull } = computer(),
    day = 24 * 60 * 60_000;
  at.now += 2 * day;
  await pull("b");
  at.now -= day;
  assert.equal(await pull("c"), at.now + TOGETHER_MS);
  at.now -= 1;
  assert.equal(await wait.go(), true);
  at.now -= day / 2;
  assert.equal(await wait.go(), true, "a start that's ahead of the clock is no install that runs");
});

test("an install that goes on after its panels are in leaves the next one alone", async () => {
  const { at, wait, pull, install } = computer();
  await pull("b");
  at.now += TOGETHER_MS;
  await wait.go();
  const { started } = wait.waiting();
  await install();
  at.now += 1000;
  await pull("c");
  at.still = AWAY_MS;
  await wait.go();
  assert.equal(wait.ended(started, 0, "  OK    all\n"), null);
  assert.equal(await wait.go(), false, "it still runs");
  assert.equal(at.started, 2);
});

test("a commit some panels of which wait for a newer Herdr isn't called live", async () => {
  const { app, wait } = computer();
  writeFileSync(join(app, "panels.commit"), "a 0.1.21\n");
  const { ok, says } = await untilLive(wait, { has: (was) => was === "a", name: "a" });
  assert.equal(ok, false);
  assert.match(says, /^NOT ALL LIVE .*newer Herdr than 0\.1\.21/);
});

test("a Mac says how long nobody was there", () => {
  assert.equal(idleIn('    | |   "HIDIdleTime" = 4200000000\n    | |   "HIDPointerAcceleration" = 45056\n'), 4200);
  assert.equal(idleIn(""), null);
});
