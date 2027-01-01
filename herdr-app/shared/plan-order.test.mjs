// Tests for plan-order.js. Run: node --test herdr-app/shared/plan-order.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { leftOf, planned, sizeSays, sizesIn, tookIn } from "./plan-order.js";
import { AT_ONCE, workOf } from "./schedule.js";

const at = (hour, minute = 0, day = 22) => new Date(2026, 11, day, hour, minute).getTime(),
  MINUTE = 60_000;
const line = (name, fields = {}) => ({ name, says: `Do ${name}`, part: "today", start: {}, ...fields });
const onScreen = (fields = {}) => ({ start: { options: ["--repo", "/code/shop", "--screen"] }, ...fields }),
  offScreen = { start: { options: ["--repo", "/code/shop", "--no-screen"] } };
// Every job took an hour, so each time below can be read off the clock.
const HOUR_EACH = { all: Array(20).fill(60), kinds: {}, sizes: { any: 60 } };
const rowsOf = (lines, running, now, more = {}, there) =>
  planned(workOf({ lines, done: [] }, { took: HOUR_EACH, ...more }), running, now, there);
const from = (rows) => Object.fromEntries(rows.map(({ id, from: t }) => [id, t ?? null]));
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

test("what waits on you is first, and what comes after it or after something for later is last, in HQ's order", () => {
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
    rows.map(({ id, turn }) => [id, turn]),
    [
      ["you", "you"],
      ["free", "next"],
      ["after-you", "later"],
      ["after-later", "later"],
      ["else", "later"],
    ],
  );
  assert.equal(rows[0].under, "Waits on you: pick one");
  assert.deepEqual(from(rowsOf([line("a")], [], at(13), { held: true })), { a: null }, "nothing new starts");
});

test("a follow-up with the name of a worker that runs is next, after that one", () => {
  const now = at(13),
    running = [{ id: "nav", says: "Fix the nav", since: now - 20 * MINUTE }],
    rows = rowsOf([line("nav"), line("after", { waits: { on: "job", job: "nav" } })], running, now);
  assert.deepEqual(
    rows.map(({ turn, says, from: t }) => [turn, says, t]),
    [
      ["now", "Fix the nav", now],
      ["next", "Do nav", now + 40 * MINUTE],
      ["later", "Do after", now + 100 * MINUTE],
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
    begun.map(({ turn, says }) => [turn, says]),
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
      timed = rows.filter(({ turn, from: t }) => turn !== "now" && t !== undefined),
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
  assert.equal(leftOf(took, "opus high"), 60, "the old slow ones no longer count");
  assert.equal(leftOf(took, "sonnet high"), 20);
  assert.equal(leftOf(took, "opus low"), 60, "one of a kind nobody has seen goes by all of them");
  assert.equal(tookIn(text.slice(0, 7).join("\n")), null);
  const some = { all: [30, 60, 90, 120, 150], kinds: {} };
  assert.equal(leftOf(some, "", 50), 55, "one that has run for 50 minutes is likely one of the longer ones");
  assert.ok(leftOf(some, "", 500) > 0, "one that runs longer than any before still ends after now");
});

test("the night's work is for tonight until it's evening, and then it's next like any other", () => {
  const lines = [line("night", { part: "tonight" }), line("day"), line("then", { waits: { on: "job", job: "day" } })],
    turns = (now, more) => rowsOf(lines, [], now, more).map(({ id, turn }) => `${id} ${turn}`);
  assert.deepEqual(turns(at(13)), ["day next", "then later", "night tonight"]);
  assert.deepEqual(turns(at(19)).toSorted(), ["day next", "night next", "then later"]);
  assert.deepEqual(turns(at(13), { away: true }).toSorted(), ["day next", "night next", "then later"]);
});

test("a size is said only while it holds for 8 such jobs in 10", () => {
  const jobs = (...mins) => mins.map((min) => ({ kind: "a", min })),
    many = (n, ...mins) => Array(n).fill(mins).flat();
  assert.deepEqual(sizesIn(jobs(...many(40, 50))), { a: 60, any: 60 });
  assert.deepEqual(sizesIn(jobs(...many(7, 50, 50, 50, 50, 50, 110))), { a: 60, any: 60 }, "5 in 6");
  assert.deepEqual(sizesIn(jobs(...many(8, 50, 50, 50, 110, 110))), { a: 120, any: 120 });
  assert.deepEqual(sizesIn(jobs(...many(40, 400))), {}, "longer than anybody can plan with");
  assert.deepEqual(sizesIn(jobs(...many(7, 50))), {}, "too few");
  // It says "under an hour" before each of the long ones, so that isn't trusted right after them either.
  assert.equal(sizesIn(jobs(...many(20, 50), ...many(12, 170), ...many(18, 50))).a, undefined);
  assert.deepEqual([60, 120, 180].map(sizeSays), [
    "usually under an hour",
    "usually under 2 hours",
    "usually under 3 hours",
  ]);
  // It reads each job a few times however long the log is.
  let reads = 0;
  const year = Array.from({ length: 4000 }, () => ({
    min: 60,
    get kind() {
      return (reads++, "a");
    },
  }));
  sizesIn(year);
  assert.ok(reads < 100 * year.length, `${reads} reads`);
});

test("one that runs says its size until it has run past it", () => {
  const now = at(13),
    of = (spent) => rowsOf([], [{ id: "nav", says: "Nav", since: now - spent * MINUTE }], now)[0].size;
  assert.deepEqual([of(20), of(70)], [60, undefined]);
  const own = { ...HOUR_EACH, kinds: { "opus high": Array(20).fill(300) } },
    [row] = rowsOf([line("slow", { start: { model: "opus", effort: "high" } })], [], now, { took: own });
  assert.equal(row.size, undefined, "a kind of its own that has no good size doesn't borrow one");
  const few = { ...HOUR_EACH, kinds: { "opus high": Array(6).fill(50) } },
    [next] = rowsOf([line("new", { start: { model: "opus", effort: "high" } })], [], now, { took: few });
  assert.equal(next.size, 60, "one with too few of its own goes by all of them");
});
