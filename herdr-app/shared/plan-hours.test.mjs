// Tests for plan-hours.js. Run: node --test herdr-app/shared/plan-hours.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { aboutSays, leftOf, missOf, planned, tookIn, whenOf } from "./plan-hours.js";
import { AT_ONCE, workOf } from "./schedule.js";

const at = (hour, minute = 0, day = 22) => new Date(2026, 11, day, hour, minute).getTime(),
  MINUTE = 60_000;
const line = (name, fields = {}) => ({ name, says: `Do ${name}`, part: "today", start: {}, ...fields });
const onScreen = (fields = {}) => ({ start: { options: ["--repo", "/code/shop", "--screen"] }, ...fields }),
  offScreen = { start: { options: ["--repo", "/code/shop", "--no-screen"] } };
// Every job took an hour, so each time below can be read off the clock.
const HOUR_EACH = { all: Array(20).fill(60), kinds: {}, miss: 30 };
const rowsOf = (lines, running, now, more = {}, there) =>
  planned(workOf({ lines, done: [] }, { took: HOUR_EACH, ...more }), running, now, there);
const from = (rows) => Object.fromEntries(rows.map(({ id, kind, from: t }) => [id, kind === "none" ? null : t]));
const busy = (n, since) => Array.from({ length: n }, (_, i) => ({ id: `w${i}`, says: `W${i}`, since }));

test("what comes next starts as a place gets free, in HQ's order", () => {
  const now = at(13),
    running = busy(AT_ONCE.here, now - 20 * MINUTE),
    rows = rowsOf([line("a"), line("b")], running, now);
  assert.deepEqual(
    rows.slice(AT_ONCE.here).map(({ id }) => id),
    ["a", "b"],
  );
  assert.equal(from(rows).a, now + 40 * MINUTE);
  assert.equal(from(rowsOf([line("a")], running.slice(1), now)).a, now, "a free place is taken at once");
  assert.equal(from(rowsOf([line("a")], running, now, { away: true })).a, now, "more run at once while he's away");
  // More than may run have to end before the next one starts.
  const over = [...running, { id: "late", says: "Late", since: now }];
  assert.equal(from(rowsOf([line("a")], over, now)).a, now + 40 * MINUTE);
});

test("what goes ahead starts now, with every place taken", () => {
  const now = at(13),
    its = from(rowsOf([line("nav"), line("fix", { ahead: true })], busy(AT_ONCE.here, now - 20 * MINUTE), now));
  assert.equal(its.fix, now);
  assert.equal(its.nav, now + 40 * MINUTE, "and the one it went ahead of waits for a free place");
});

test("tonight's work waits for the evening, and a job for the one before it", () => {
  const now = at(13),
    after = (job) => ({ waits: { on: "job", job } }),
    its = from(
      rowsOf(
        [line("night", { part: "tonight" }), line("second", after("first")), line("first"), line("third", after("w0"))],
        busy(1, now - 30 * MINUTE),
        now,
      ),
    );
  assert.equal(its.night, at(18));
  assert.equal(its.first, now);
  assert.equal(its.second, now + 60 * MINUTE);
  assert.equal(its.third, now + 30 * MINUTE, "one that runs now");
  assert.equal(from(rowsOf([line("free", after("gone"))], [], now)).free, now, "a job nobody has any more is over");
  const begun = [line("slow", { started: now - 10 * MINUTE }), line("next", after("slow"))];
  assert.equal(from(rowsOf(begun, [], now)).next, now + 50 * MINUTE, "begun, and only its checks run");
});

test("what waits on you has no time, and neither has what comes after it or after something for later", () => {
  const rows = rowsOf(
    [
      line("after-you", { waits: { on: "job", job: "you" } }),
      line("you", { waits: { on: "you", says: "pick one" } }),
      line("after-later", { waits: { on: "job", job: "someday" } }),
      line("someday", { part: "later" }),
      line("else", { waits: { on: "else", says: "a quiet day" } }),
      line("free"),
    ],
    [],
    at(13),
  );
  assert.deepEqual(
    rows.map(({ id, kind }) => [id, kind]),
    [
      ["free", "next"],
      ["you", "none"],
      ["after-you", "none"],
      ["after-later", "none"],
      ["else", "none"],
    ],
  );
  assert.equal(rows[1].under, "Waits on you: pick one");
  assert.deepEqual(from(rowsOf([line("a")], [], at(13), { held: true })), { a: null }, "nothing new starts");
});

test("a follow-up with the name of a worker that runs is next, after that one", () => {
  const now = at(13),
    running = [{ id: "nav", says: "Fix the nav", since: now - 20 * MINUTE }],
    rows = rowsOf([line("nav"), line("after", { waits: { on: "job", job: "nav" } })], running, now);
  assert.deepEqual(
    rows.map(({ kind, says, from: t }) => [kind, says, t]),
    [
      ["now", "Fix the nav", now],
      ["next", "Do nav", now + 40 * MINUTE],
      ["next", "Do after", now + 100 * MINUTE],
    ],
  );
  assert.equal(new Set(rows.map(({ id }) => id)).size, 3);
  // The page can be from just before its line began.
  const begun = planned(
    { ...workOf({ lines: [line("nav")] }, { took: HOUR_EACH }), at: now - 30 * MINUTE },
    running,
    now,
  );
  assert.deepEqual(
    begun.map(({ kind, says }) => [kind, says]),
    [["now", "Do nav"]],
  );
});

test("the chart's queue is the one that `schedule.mjs run` goes through", () => {
  const now = at(19),
    after = (job) => ({ waits: { on: "job", job } });
  // What waits on a line that isn't told waits all the same.
  const many = [line("first", after("last")), ...Array.from({ length: 44 }, (_, i) => line(`j${i}`)), line("last")];
  assert.equal(from(rowsOf(many, [], now)).first, null);
  // His own sessions take no place from HQ's.
  const own = busy(AT_ONCE.here, now).map((one) => ({ ...one, isApart: true }));
  assert.equal(from(rowsOf([line("a")], own, now)).a, now);
  // A session that's there and isn't at work can still go on, and nobody knows until when.
  const there = new Set(["idle"]);
  assert.equal(from(rowsOf([line("a", after("idle"))], [], now, {}, there)).a, null);
  assert.equal(from(rowsOf([line("idle")], [], now, {}, there)).idle, null, "its name is taken");
  // HQ starts one by hand once a worker ends.
  const hand = { start: undefined },
    running = busy(1, now - 20 * MINUTE),
    its = from(rowsOf([line("hand", hand), line("auto")], running, now));
  assert.deepEqual([its.hand, its.auto], [now + 40 * MINUTE, now]);
  assert.equal(from(rowsOf([line("hand", hand)], [], now)).hand, now);
});

test("one that runs alone has its screen to itself, in its turn", () => {
  const now = at(19),
    its = from(
      rowsOf(
        [
          line("going", { ...onScreen(), started: now - 20 * MINUTE }),
          line("alone", onScreen({ alone: true })),
          line("two", onScreen({ alone: true, waits: { on: "job", job: "alone" } })),
          line("later", onScreen()),
          line("other", { start: { options: ["--repo", "/code/mail", "--screen"] } }),
          line("none", offScreen),
        ],
        [{ id: "going", says: "", since: now - 20 * MINUTE }],
        now,
      ),
    );
  assert.equal(its.alone, now + 40 * MINUTE);
  assert.equal(its.two, now + 100 * MINUTE);
  assert.equal(its.later, now + 160 * MINUTE, "it doesn't pass one that waits for the screen");
  assert.deepEqual([its.other, its.none], [now, now]);
  // A session that has the name of one that's due holds the screen of it until it ends, as in `schedule.mjs run`.
  const up = [{ id: "nav", says: "", since: now - 20 * MINUTE }],
    held = (...some) => from(rowsOf(some, up, now));
  assert.equal(held(line("nav", onScreen({ alone: true })), line("tax", onScreen())).tax, now + 100 * MINUTE);
  assert.ok(held(line("nav", onScreen()), line("solo", onScreen({ alone: true }))).solo > now);
  // HQ starts this one once a worker ends, and until then nothing takes its screen either.
  const hand = from(
    rowsOf(
      [line("hand", { start: undefined, alone: true }), line("later", onScreen())],
      busy(1, now - 20 * MINUTE),
      now,
    ),
  );
  assert.deepEqual([hand.hand, hand.later], [now + 40 * MINUTE, now + 100 * MINUTE]);
  // One that runs is told however far down the list it stands.
  const far = [
    line("next", onScreen()),
    ...Array.from({ length: 44 }, (_, i) => line(`j${i}`, { waits: { on: "you" } })),
    line("far", { ...onScreen({ alone: true }), started: now - 20 * MINUTE }),
  ];
  assert.equal(from(rowsOf(far, [], now)).next, now + 40 * MINUTE);
});

test("any plan ends, never has more at once than may run, and starts nothing before what it waits for", () => {
  // A small generator of its own, so a failure can be run again by its seed.
  for (let seed = 1; seed <= 300; seed++) {
    let n = seed;
    const pick = (most) => (n = (n * 1103515245 + 12345) & 0x7fffffff) % most,
      names = Array.from({ length: 1 + pick(25) }, (_, i) => `j${i}`),
      lines = names.map((name) =>
        line(name, {
          part: ["today", "tonight", "later"][pick(3)],
          ...(pick(3) === 0 && { waits: { on: "job", job: names[pick(names.length)] } }),
          ...(pick(3) === 0 ? { start: undefined } : pick(3) === 0 ? offScreen : onScreen()),
          ...(pick(5) === 0 && { alone: true }),
        }),
      ),
      now = at(pick(24), pick(60)),
      away = pick(2) === 0,
      running = busy(pick(9), now - pick(300) * MINUTE),
      rows = rowsOf(lines, running, now, { away }),
      timed = rows.filter(({ kind }) => kind === "next"),
      most = Math.max(running.length, away ? AT_ONCE.away : AT_ONCE.here);
    for (const one of timed) {
      const same = rows.filter((its) => its.to && its.from <= one.from && its.to > one.from).length;
      assert.ok(same <= most, `seed ${seed}: ${same} at once`);
      const job = lines.find(({ name }) => name === one.id).waits?.job,
        before = rows.find(({ id }) => id === job),
        told = (id) => lines.find(({ name }) => name === id);
      for (const two of timed)
        if (two !== one && told(one.id).alone && two.from < one.to && two.to > one.from)
          assert.ok(
            [one, two].some(({ id }) => told(id).start === offScreen.start),
            `seed ${seed}: beside ${one.id}`,
          );
      if (before) assert.ok(before.to <= one.from, `seed ${seed}: ${one.id} starts before ${job} is over`);
    }
    assert.equal(rows.length, running.length + lines.filter(({ part }) => part !== "later").length, `seed ${seed}`);
  }
});

test("how long work takes comes from the last jobs like it, and none is said while there are too few", () => {
  const job = (min, built = "claude-opus-5-6", effort = "high") => JSON.stringify({ min, built, effort }),
    text = [...Array(30).fill(job(200)), ...Array(20).fill(job(60)), ...Array(6).fill(job(20, "claude-sonnet-5-6"))];
  const took = tookIn([...text, job(2), '{"min":', ""].join("\n"));
  assert.equal(leftOf(took, "opus high").mid, 60, "the old slow ones no longer count");
  assert.equal(leftOf(took, "sonnet high").mid, 20);
  assert.equal(leftOf(took, "opus low").mid, 60, "one of a kind nobody has seen goes by all of them");
  assert.equal(tookIn(text.slice(0, 7).join("\n")), null);
  const some = { all: [30, 60, 90, 120, 150], kinds: {} };
  assert.equal(leftOf(some, "", 50).mid, 55, "one that has run for 50 minutes is likely one of the longer ones");
  assert.ok(leftOf(some, "", 500).mid > 0, "one that runs longer than any before still ends after now");
});

test("a time is as fine as the guesses were good", () => {
  const now = at(13, 10);
  assert.equal(aboutSays(at(15, 20), now, 40), "around 3pm");
  assert.equal(aboutSays(at(15, 20), now, 15), "around 3:30pm");
  assert.equal(aboutSays(at(15, 20), now, 90), "this afternoon");
  assert.equal(aboutSays(at(13, 25), now, 40), "soon", "never an hour that's over");
  assert.equal(aboutSays(at(18, 30), now, 40), "this evening", "too far off for an hour");
  assert.equal(aboutSays(at(23, 30), now, 40), "tonight");
  assert.equal(aboutSays(at(2, 0, 23), now, 40), "after midnight");
  assert.equal(aboutSays(at(0, 10, 23), at(23, 20), 40), "around midnight");
  assert.equal(aboutSays(at(1, 10, 23), at(23, 20), 40), "around 1am");
  const steady = Array(20).fill({ kind: "a", min: 60 });
  assert.equal(missOf(steady), 0);
  // It reads each job a few times however long the log is.
  let reads = 0;
  const year = Array.from({ length: 4000 }, () => ({
    min: 60,
    get kind() {
      return (reads++, "a");
    },
  }));
  missOf(year);
  assert.ok(reads < 100 * year.length, `${reads} reads`);
  assert.ok(missOf(steady.map((one, i) => ({ ...one, min: i % 2 ? 20 : 300 }))) > 75);
  assert.equal(whenOf({ kind: "now" }, now), "now", "with nothing to go by");
});
