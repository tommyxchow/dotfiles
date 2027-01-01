// The hours of a day as Today's chart has them. Run: node --test herdr-app/shared/day-hours.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { asksOf, entriesOf, linesIn } from "./activity.js";
import {
  aroundIn,
  columnSays,
  countSays,
  hoursIn,
  hoursTold,
  minutesFrom,
  inColumn,
  labelled,
  lengthOf,
  placed,
} from "./day-hours.js";
import { storiesWith } from "./stories.js";

const began = new Date(2026, 11, 22).getTime(),
  at = (hour, minute = 0) => began + (hour * 60 + minute) * 60_000,
  stamp = (hour, minute) => new Date(at(hour, minute)).toISOString();
function told(some, { acts = [], now = at(13) } = {}) {
  const lines = linesIn([some.map((one) => JSON.stringify(one)).join("\n")]),
    entries = entriesOf(lines).map((entry) => ({ ...entry, ...some.find(({ id }) => id === entry.id), at: entry.at })),
    { stories, main } = storiesWith({ entries, asks: asksOf(lines) });
  return hoursTold({ stories, main, shipped: entries.filter(({ kind }) => kind === "shipped"), acts, began, now });
}
const ship = (id, when, title, area = "cart", more = {}) => ({
  id,
  at: when,
  kind: "shipped",
  title,
  repo: "shop",
  areas: [area],
  by: `by-${id}`,
  ...more,
});

test("a night's work and a day's stand at their own hour, each in the lane of what it was about", () => {
  const { lanes } = told([
    ship("a", stamp(2, 28), "The cart opens twice as fast now"),
    ship("b", stamp(10, 5), "Every order says when it left the shop", "orders"),
    ship("c", stamp(12), "The cart keeps its total after a coupon"),
    ship("old", new Date(at(-1)).toISOString(), "Yesterday's change isn't today's"),
  ]);
  assert.deepEqual(
    lanes.map(({ name, its }) => [name, its.map(([minute]) => minute)]),
    [
      ["Cart", [148, 720]],
      ["Orders", [605]],
    ],
  );
});

test("all that shipped is counted, also what nobody wrote words for, and a request gives its own words and its line", () => {
  const { lanes } = told([
    ship("a", stamp(9), "fix(cart): one", "cart", { change: "fix(cart): one", by: "cart" }),
    ship("b", stamp(10), "Merged", "cart", { by: "invoices" }),
    {
      id: "ask-4",
      asked: stamp(8),
      at: stamp(10, 1),
      ask: "live",
      title: "Export",
      more: "Every invoice exports now, also an old one.",
      by: "invoices",
    },
  ]);
  assert.equal(lanes.flatMap(({ its }) => its).length, 2);
  const [first, second] = lanes.flatMap(({ its }) => its).sort((a, b) => a[0] - b[0]);
  assert.equal(first[1], "");
  assert.deepEqual(second.slice(1), [
    "Every invoice exports now, also an old one",
    "ask-4",
    "2026-12-22/invoices@shop",
  ]);
});

test("more lanes than can be read share the last one, and nothing is lost", () => {
  const areas = ["cart", "orders", "mail", "stock", "search", "help", "invoices", "checkout"],
    { lanes } = told(areas.map((area, i) => ship(`s${i}`, stamp(9, i), `The ${area} page has a new header now`, area)));
  assert.equal(lanes.length, 6);
  assert.equal(lanes.at(-1).name, "Everything else");
  assert.equal(lanes.flatMap(({ its }) => its).length, areas.length);
});

test("what broke is on it, and a push that failed its checks, a limit and the backup's note are not", () => {
  const wrong = (id, title, more = {}) => ({ id, at: stamp(4, 17), kind: "wrong", title, by: "hq", ...more });
  const its = told([
    wrong("w", "Memory ran out and closed the window."),
    wrong("limit-1", "Claude's limit ran out for the week"),
    wrong("ci", "CI failed on main"),
    wrong("b", "Nine files stay on this computer", { by: "docs-backup" }),
  ]);
  assert.deepEqual(its.wrong, [{ at: 257, says: "Memory ran out and closed the window", id: "w" }]);
});

test("what broke says so once something of the same story went live after it, and only then", () => {
  const wrong = (id, hour, title) => ({ id, at: stamp(hour), kind: "wrong", title, by: "printer" }),
    its = told([
      wrong("a", 4, "The label printer lost its connection"),
      { ...ship("s", stamp(5), "Labels print again after a restart", "orders"), by: "printer" },
      wrong("b", 12, "Labels came out blank"),
    ]);
  assert.deepEqual(
    its.wrong.map(({ id, isOver }) => [id, isOver ?? false]),
    [
      ["a", true],
      ["b", false],
    ],
  );
});

test("you were around from one thing you did to the next, until three quarters of an hour with none", () => {
  const spans = (acts, now) =>
    aroundIn(
      acts.map((one) => at(...one)),
      now,
    ).map((span) => span.map((one) => (one - began) / 60_000));
  assert.deepEqual(spans([[9, 30], [9], [10], [12]], at(13)), [
    [540, 600],
    [720, 720],
  ]);
  assert.deepEqual(spans([[12, 40]], at(13)), [[760, 780]], "and you still are");
  assert.deepEqual(spans([], at(13)), []);
});

test("the chart ends at midnight, and goes on to five once the day does", () => {
  const none = { lanes: [], here: [], wrong: [] };
  assert.equal(lengthOf(none, 13 * 60), 24);
  assert.equal(lengthOf(none, 25 * 60), 29);
  assert.equal(lengthOf({ ...none, lanes: [{ name: "Cart", its: [[1500, "", "a"]] }] }, null), 29);
});

test("a page from before the chart still has its hours, by its lines or by its count alone", () => {
  const day = {
    groups: [
      {
        name: "Cart",
        lines: [
          { id: "a", kind: "live", at: at(9), title: "It" },
          { id: "b", kind: "decided", at: at(9), title: "Green" },
        ],
      },
    ],
  };
  assert.deepEqual(hoursIn({ day }, began).lanes, [{ name: "Cart", its: [[540, "It", "a"]] }]);
  assert.deepEqual(hoursIn({ went: [[60, "It"]] }, began).lanes, [{ name: "Went live", its: [[360, "It", null]] }]);
  assert.deepEqual(hoursIn({}, began).lanes, []);
});

test("cards are numbered through the day, and one the chart doesn't have has no number", () => {
  const lanes = [
    {
      name: "Cart",
      its: [
        [720, "Late", "late"],
        [60, "Early", "ask-1"],
      ],
    },
    { name: "Mail", its: [[300, "Middle", "m"]] },
  ];
  assert.deepEqual(
    placed([{ id: "late" }, { id: "none", title: "Waits" }, { title: "Middle" }, { id: "ask-1" }], lanes).map(
      ({ number, lane, at }) => [number, lane, at],
    ),
    [
      [1, 0, 60],
      [2, 1, 300],
      [3, 0, 720],
      [undefined, undefined, undefined],
    ],
  );
});

test("of two requests that came out of one change, both have their card on the chart", () => {
  const lanes = [
      {
        name: "Cart",
        its: [
          [60, "", "x", "cart"],
          [200, "The cart is faster", "ask-1", "cart"],
          [300, "Mail goes out", "m", "mail"],
        ],
      },
    ],
    lines = [
      { id: "ask-2", of: ["cart"], at: 190 },
      { id: "ask-4", of: ["tax"], at: 240 },
    ];
  assert.deepEqual(
    placed([{ id: "ask-1" }, { id: "ask-2" }, { id: "ask-3" }, { id: "ask-4" }], lanes, lines).map(
      ({ id, at, number }) => [id, at, number],
    ),
    [
      ["ask-1", 200, 1],
      ["ask-2", 200, 2],
      ["ask-4", 240, 3],
      ["ask-3", undefined, undefined],
    ],
  );
});

test("a card about a story nobody wrote words for stands at the last thing that story shipped", () => {
  const lanes = [
    {
      name: "Cart",
      its: [
        [60, "", "x", "cart"],
        [200, "", "y", "cart"],
        [300, "", "z", "mail"],
      ],
    },
  ];
  assert.deepEqual(
    placed([{ id: "cart", title: "The cart is faster" }], lanes).map(({ at, number }) => [at, number]),
    [[200, 1]],
  );
});

test("an old page's chart counts all that went live, also what had no line", () => {
  const midnight = new Date(2026, 11, 20).getTime(),
    line = (hour, id) => ({ id, kind: "live", title: `Thing ${id}`, at: midnight + hour * 3_600_000 }),
    day = { groups: [{ name: "Cart", lines: [line(9, "a"), line(12, "b")] }] },
    went = [9, 10, 12, 13].map((hour) => [(hour - 5) * 60, "Bump it"]),
    { lanes } = hoursIn({ day, went }, midnight);
  assert.deepEqual(
    lanes.map(({ its }) => its.map(([at, title]) => [at / 60, title])),
    [
      [
        [9, "Thing a"],
        [12, "Thing b"],
      ],
      [
        [10, ""],
        [13, ""],
      ],
    ],
  );
});

test("a time is what the clock said, also past midnight and on a day that changes the clocks", () => {
  for (const [month, day] of [
    [2, 8],
    [10, 1],
    [5, 5],
  ]) {
    const midnight = new Date(2026, month, day).getTime();
    assert.equal(minutesFrom(midnight, new Date(2026, month, day, 14, 5).getTime()), 14 * 60 + 5);
    assert.equal(minutesFrom(midnight, new Date(2026, month, day + 1, 1).getTime()), 25 * 60);
  }
});

test("a column says its first words and counts the rest, and small changes are only counted", () => {
  const lanes = [
    {
      name: "Cart",
      its: [
        [600, "", "a"],
        [610, "It opens faster", "b"],
        [640, "", "c"],
      ],
    },
  ];
  assert.deepEqual(columnSays(inColumn(lanes, 20)), { time: "10:10am", says: "It opens faster, and 1 more", id: "b" });
  assert.equal(columnSays(inColumn(lanes, 21)).says, "1 small change");
  assert.equal(countSays(1), "1 thing went live.");
});

test("labels under the chart never stand on each other, and one at the edge goes to its mark's other side", () => {
  const marks = [
      { x: 100, wide: 120 },
      { x: 130, wide: 120 },
      { x: 140, wide: 120 },
      { x: 980, wide: 120 },
    ],
    its = labelled(marks, { room: 1000 });
  assert.deepEqual(its, [{ left: 108, row: 0 }, { left: 138, row: 1 }, null, { left: 852, row: 0 }]);
});
