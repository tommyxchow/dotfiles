import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, loadMod, style, text, theme } from "../test/fake-host.mjs";

const { columnTip, columnsIn, placeOf, rankTip, shareOf, spanOf, spentLine, spentOf } =
    await loadMod("../shared/spent.js"),
  { agentCard } = await loadMod("../shared/agent-card.js"),
  { textPx } = await loadMod("../shared/lines.js"),
  { figuresPx } = await loadMod("../shared/figures.js"),
  { tell } = await loadMod("../shared/tell.js"),
  { Motion } = await import("../shared/motion.js");
const MIN = 60_000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR,
  NOW = new Date(2026, 11, 25, 10, 20).getTime(); // A Friday.
const chart = (from, until = NOW, more) => ({
  from,
  until,
  start: from,
  step: 15 * MIN,
  cost: [1, 0, 0.4],
  helpers: [0, 0, 0.1],
  ...more,
});
const one = (today, more) => ({
  name: "",
  all: today,
  today,
  helpers: 0,
  worked: 0,
  when: chart(NOW - 2 * HOUR),
  ...more,
});
const TOLD = {
  total: 100,
  by: { t1: one(50, { name: "nav" }), t2: one(9.9, { name: "docs", all: 1284 }), t3: null, t5: one(0, { all: 58 }) },
  others: [40, 0.1],
  due: ["t4"],
};
const said = (address, it = TOLD) =>
  text(spentLine(theme(), address, 288, spentOf(address, it), NOW)).replace(/\s+/g, " ");

test("a card says when it was used, what it came to, and how much of today's that is", () => {
  assert.match(said("t1"), /8:20am to now, 2h/);
  assert.match(said("t1"), /\$50 ?at API prices ?50% ?of today’s use ?The most of 4/);
  assert.match(said("t2"), /\$1,284 ?at API prices ?9% ?of today’s use ?3rd of 4/); // A used share rounds down.
  assert.match(said("t5"), /\$58 ?at API prices ?0% ?of today’s use$/);
  assert.equal(shareOf(0.1, 100), "<1%");
  assert.equal(placeOf([{ address: "t1", today: 3 }], "t1"), "The only one");
  assert.match(said("t6", { ...TOLD, by: { t6: one(0, { when: null }) } }), /^Nothing used yet$/);
});

test("the columns fill the room from edge to edge, all as wide, and one that has just begun starts at its left", () => {
  for (let n = 24; n <= 48; n++) {
    const all = columnsIn(
      Array.from({ length: n }, (_, i) => i % 7),
      288,
    );
    assert.equal(all[0].x, 0);
    assert.equal(all.at(-1).x + all.at(-1).w, 288, `${n} columns`);
    assert.ok(all.every(({ x, w }, i) => w >= 4 && (!i || x - all[i - 1].x - w >= 2)));
    assert.deepEqual([all[0].h, all[6].h], [0, 36]);
  }
  const begun = columnsIn([5, 0.0001], 288);
  assert.ok(begun[1].x + begun[1].w < 30);
  assert.equal(
    style(
      find(
        spentLine(theme(), "t", 288, { ...spentOf("t1", TOLD), when: chart(NOW - 20_000) }, NOW),
        "card-spent-t-chart",
      ),
      "w",
    ),
    34,
  );
  assert.equal(begun[1].h, 1, "the least there is still shows");
  assert.deepEqual(columnsIn([0], 288)[0].h, 0);
});

test("the span says its day only where that isn't today, and gives up words before it's cut", () => {
  const says = (from, until, room = 288) => spanOf(chart(from, until), room, NOW);
  assert.equal(says(NOW - 20 * MIN), "10:00am to now, 20m");
  assert.equal(says(NOW - 20 * MIN, NOW - MIN), "10:00am to now, 19m");
  assert.equal(says(NOW - 3 * HOUR, NOW - HOUR), "7:20am to 9:20am, 2h");
  assert.equal(says(NOW - 30_000), "10:19am to now");
  assert.equal(says(NOW - 11 * HOUR), "Thu 11:20pm to now, 11h");
  assert.equal(says(NOW - 3 * DAY, NOW - DAY), "Tue 10:20am to Thu 10:20am, 2d");
  assert.equal(says(NOW - 3 * DAY, NOW - 3 * DAY + HOUR), "Tue 10:20am to 11:20am, 1h");
  assert.equal(says(NOW - 9 * DAY), "Dec 16 to now, 9d");
  assert.equal(says(NOW - 8 * DAY, NOW - 8 * DAY + 2 * HOUR), "Dec 17 10:20am to 12:20pm, 2h");
  assert.equal(says(NOW - 9 * DAY, NOW - 8 * DAY), "Dec 16 to Dec 17, 1d");
  // As much room as $50 leaves, and $12,848.
  assert.equal(says(NOW - 2 * DAY, NOW - 23 * HOUR, 169), "Wed to Thu, 1d 1h");
  assert.equal(says(NOW - 2 * DAY, NOW - 23 * HOUR, 138), "Wed to Thu, 1d 1h");
  assert.equal(says(NOW - 25 * HOUR, NOW - 2 * HOUR, 138), "Thu to today, 23h");
  assert.equal(says(NOW - 3 * DAY - 2 * HOUR, NOW, 138), "Tue to now, 3d 2h");
  assert.equal(says(NOW - 26 * HOUR, NOW - HOUR), "Thu 8:20am to today 9:20am, 1d 1h");
  assert.equal(says(NOW - 3 * DAY, NOW - DAY, 60), "Over 2d");
});

test("whatever it says, no line is wider than the card", () => {
  const long = {
      total: 100_000,
      others: Array.from({ length: 148 }, () => 600),
      due: [],
      by: { t1: one(500, { all: 12_848, when: chart(NOW - 2 * DAY + 2 * HOUR, NOW - DAY + 3 * HOUR) }) },
    },
    own = spentOf("t1", long),
    right = figuresPx("$12,848", 13) + 4 + textPx("at API prices", 13);
  assert.ok(textPx(spanOf(own.when, 288 - right - 8, NOW), 13) + right + 8 <= 288);
  const share = 48 + 8 + figuresPx("<1%", 13) + 4 + textPx("of today’s use", 13);
  assert.ok(share + 8 + textPx(placeOf(own.sessions, "t1"), 13) <= 288);
  assert.match(said("t1", long), /149th of 149$/);
});

test("a column says from when to when, what was used, and how long each is", () => {
  const says = (step, from, i, more) => {
    const { title, rows } = columnTip(chart(from, NOW, { step, ...more }), i, NOW);
    return [title, ...rows.map(({ label, value }) => `${label} ${value}`)];
  };
  assert.deepEqual(says(15 * MIN, NOW - 2 * HOUR, 2), [
    "8:50am to 9:05am",
    "Used $0.40",
    "Of that, by its helpers $0.10",
    "Most in 15 minutes $1.00",
  ]);
  assert.deepEqual(says(20_000, NOW - 10 * MIN, 1), [
    "10:10:20 to 10:10:40am",
    "Used Nothing",
    "Most in 20 seconds $1.00",
  ]);
  assert.equal(says(10_000, NOW - 8 * DAY, 0)[0], "Dec 17 10:20:00 to 10:20:10am");
  assert.equal(says(HOUR, NOW - 11 * HOUR, 0)[0], "Thu 11:20pm to today 12:20am");
  // From a week back it says the date, and still the time.
  const six = new Date(2026, 11, 16, 6).getTime();
  assert.equal(says(6 * HOUR, six, 0)[0], "Dec 16 6:00am to 12:00pm");
  assert.equal(says(6 * HOUR, six, 2)[0], "Dec 16 6:00pm to 12:00am");
  assert.equal(says(6 * HOUR, six + 15 * HOUR, 0)[0], "Dec 16 9:00pm to Dec 17 3:00am");
  // A column of whole days says the days, also where the clocks changed and it starts an hour off midnight.
  const nov = new Date(2026, 10, 2).getTime();
  for (const off of [-HOUR, 0, HOUR]) {
    assert.equal(says(DAY, nov + off, 0)[0], "Nov 2");
    assert.equal(says(2 * DAY, nov + off, 0)[0], "Nov 2 to Nov 3");
  }
  assert.deepEqual(says(MIN, NOW - 5 * MIN, 0, { cost: [0.001], helpers: [0] })[1], "Used <$0.01");
  assert.deepEqual(says(MIN, NOW - 5 * MIN, 0, { cost: [1284.4], helpers: [0] })[1], "Used $1,284");
});

test("the card draws all of it over its life and its share, and a column's part is there only for the pointer", () => {
  const motion = new Motion(),
    cx = { notify() {}, spawn() {}, timer: { after() {} } },
    t = motion.on(theme(), cx),
    drawn = [],
    { paint_path } = globalThis.window;
  globalThis.window.paint_path = (path, fill) => {
    drawn.push([path, fill]);
    return paint_path.call(globalThis.window, path, fill);
  };
  const own = { ...spentOf("t1", TOLD), helpers: 0.1 },
    draw = () => spentLine(t, "t1", 288, own, NOW),
    parts = (el) => findAll(el, ({ elementId }) => /^card-spent-t1-chart-\d+$/.test(elementId ?? ""));
  try {
    const rest = draw();
    assert.deepEqual(parts(rest), []);
    const { cost } = own.when,
      tops = drawn[0][0].calls.filter(([name]) => name === "move_to").map(([, [, y]]) => 36 - y);
    assert.equal(drawn[0][1], t.dim);
    assert.deepEqual(tops, [36, 14], "what was used, and not only its helpers' part");
    const bar = findAll(rest, (el) => style(el, "w") === 24 && style(el, "bg") === t.muted);
    assert.equal(bar.length, 1, "half of the bar's 48 px");
    find(rest, "card-spent-t1-chart").handlers.on_hover(true, cx);
    assert.equal(parts(draw()).length, cost.length);
    motion.tips.on = "card-spent-t1-chart-2";
    drawn.length = 0;
    draw();
    assert.deepEqual([drawn.length, drawn[1][1]], [2, t.foreground], "the column its tooltip is about lights up");
  } finally {
    globalThis.window.paint_path = paint_path;
  }
  const [first] = parts(spentLine(theme(), "t1", 288, own, NOW)); // With no Motion a tooltip is only its words.
  assert.match(first.tip, /8:20am to 8:35am[^]*\$1\.00/);
});

test("one being counted waits, and one with no session here says nothing", () => {
  assert.equal(spentOf("t4", TOLD), "waits");
  assert.doesNotMatch(said("t4"), /\d/);
  for (const address of ["t3", "far/t1", "review-12"]) assert.equal(spentOf(address, TOLD), null);
  assert.equal(spentOf("t1", undefined), null);
  assert.equal(spentLine(theme(), "t3", 288, null), null);
});

test("the tooltip ranks the sessions, says which is this one, and never leaves it out", () => {
  const said = (address, it = TOLD) => {
    const { sessions, total } = spentOf(address, it),
      { title, rows } = rankTip(sessions, address, total);
    return [title, ...rows.map(({ label, value }) => `${label} ${value}`)];
  };
  assert.deepEqual(said("t2"), [
    "3rd of 4 sessions today",
    "nav 50%",
    "One not open here 40%",
    "This one 9%",
    "One not open here <1%",
  ]);
  assert.equal(said("t5")[0], "Nothing used today");
  const many = { ...TOLD, others: [40, 30, 20, 15, 12], total: 176.9 };
  assert.deepEqual(said("t2", many), [
    "7th of 7 sessions today",
    "nav 28%",
    "One not open here 22%",
    "One not open here 16%",
    "This one, 7th 5%",
    "The other 3 26%",
  ]);
});

test("the card has it at its foot, over how full it is", () => {
  tell("tc.side.spent", TOLD);
  const foot = (id) =>
    text(agentCard(theme(), { id, name: "nav", context: { percent: 12, says: "Context 12% full" } }).foot);
  assert.match(foot("t1"), /50%[^]*Context 12% full/);
  assert.doesNotMatch(foot("t3"), /today/);
  tell("tc.side.spent", undefined);
});
