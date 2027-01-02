import { distance } from "./look.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, kids, loadMod, style, text, theme } from "../test/fake-host.mjs";
import { slotsIn } from "./chart-math.js";
import { textPx } from "./lines.js";

const t = theme();
const slots = slotsIn(7, 400, 10),
  names = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Today"];
const charts = () => loadMod("../shared/charts.js");

test("the day pointed at is told once, and leaving it for the next doesn't put that out", async () => {
  const { Pointed } = await charts(),
    drawn = [],
    pointed = new Pointed(() => drawn.push(pointed.at));
  pointed.to(2);
  pointed.to(2);
  // Herdr says the next one was entered before it says this one was left.
  pointed.to(3);
  pointed.leave(2);
  assert.equal(pointed.at, 3);
  pointed.leave(3);
  assert.deepEqual(drawn, [2, 3, null]);
});

test("going straight down to the same day of the next chart keeps it lit", async () => {
  const { Pointed } = await charts(),
    drawn = [],
    pointed = new Pointed(() => drawn.push(pointed.at));
  pointed.to(3, null, "usage");
  pointed.to(3, null, "shipped");
  pointed.leave(3, null, "usage");
  assert.equal(pointed.at, 3);
  assert.deepEqual(drawn, [3], "and nothing is drawn again for it");
  pointed.leave(3, null, "shipped");
  assert.equal(pointed.at, null);
});

test("every spot over a chart is on a day, and the lit one is the same in each", async () => {
  const { Pointed, dayCells, dayColumns, dayDots } = await charts(),
    pointed = new Pointed(() => {});
  pointed.at = 5;
  const had = [3, 5, 2, 4, 6, 9, 1],
    all = [
      dayColumns(t, "one", {
        room: 400,
        tall: 100,
        slots,
        parts: [{ name: "A", values: had, color: "#808080" }],
        most: 10,
        pointed,
      }),
      dayDots(t, "two", {
        room: 400,
        tall: 100,
        slots,
        days: had.map((n) => ({ shares: Array(n).fill(0.5), middle: 0.5 })),
        ticks: [],
        color: "#808080",
        pointed,
      }),
      dayCells(t, "three", { room: 400, tall: 100, slots, rows: [had, had], most: 9, color: "#808080", pointed }),
    ];
  for (const [i, id] of ["one", "two", "three"].entries()) {
    const zones = names.map((_, day) => find(all[i], `${id}-day-${day}`));
    let end = 0;
    for (const zone of zones) {
      assert.equal(style(zone, "left"), end, "no gap between two");
      end += style(zone, "w");
    }
    assert.equal(end, 400);
    assert.deepEqual(
      zones.map((zone) => Boolean(style(zone, "bg"))),
      [false, false, false, false, false, true, false],
    );
  }
});

test("words over a column with no room for them are left out, not cut and not over the next one's", async () => {
  const { Pointed, dayColumns } = await charts(),
    draw = (n) => {
      const values = Array(n).fill(5);
      return text(
        dayColumns(t, "tops", {
          room: 400,
          tall: 100,
          slots: slotsIn(n, 400, 4),
          parts: [{ name: "A", values, color: "#808080" }],
          tops: values.map(() => "$1,204"),
          most: 5,
          pointed: new Pointed(() => {}),
        }),
      );
    };
  assert.match(draw(7), /\$1,204/);
  assert.doesNotMatch(draw(31), /\$1,204/);
  assert.doesNotMatch(draw(12), /\$1,204/, "a little wider than the way from one column to the next");
});

test("the names of small parts lie neither over each other nor over what's above the chart", async () => {
  const { partNames } = await charts();
  for (const had of [
    [90, 4, 3, 2],
    [97, 1, 1, 1],
    [1, 1, 1, 97],
    [0, 0, 0, 0],
  ]) {
    const parts = ["Workers", "Helpers", "HQ", "Your chats"].map((name, i) => ({ name, values: [had[i]] })),
      el = partNames(t, { room: 80, tall: 120, parts, most: 100 }),
      tops = findAll(el, (node) => style(node, "h") === 16 && style(node, "top") !== undefined).map((node) =>
        style(node, "top"),
      );
    assert.equal(tops.length, 4);
    for (let i = 1; i < 4; i++) assert.ok(tops[i - 1] - tops[i] >= 16, `${tops}`);
    assert.ok(tops[3] >= 0 && tops[0] <= 120 - 8, `${tops}`);
  }
});

test("a day pointed at has its name, also where only some are said", async () => {
  const { Pointed, dayNames } = await charts(),
    many = slotsIn(30, 400, 3),
    said = Array.from({ length: 30 }, (_, i) => `12/${i + 1}`),
    pointed = new Pointed(() => {});
  assert.doesNotMatch(text(dayNames(t, { slots: many, names: said, pointed })), /12\/17/);
  pointed.at = 16;
  assert.match(text(dayNames(t, { slots: many, names: said, pointed })), /12\/17/);
});

test("a value against what's usual is in ink only when it's off it", async () => {
  const { usualLine } = await charts(),
    dot = (value, stands, usual = { low: 80, mid: 100, high: 120 }) =>
      findAll(usualLine(t, { room: 210, value, usual, stands }), (node) => style(node, "rounded_full")).at(-1);
  assert.equal(style(dot(150, "more"), "bg"), t.foreground);
  assert.equal(style(dot(100, "usual"), "bg"), t.muted);
  assert.equal(style(dot(100, "usual"), "left"), 100, "what's usual is in the middle of every line");
  // Under four weeks nothing is usual yet, and the dot isn't put at a place that says something.
  assert.equal(dot(100, null, null), undefined);
  // A quiet setup's middle week had nothing go wrong.
  const none = { low: 0, mid: 0, high: 1 };
  assert.equal(style(dot(0, "usual", none), "left"), 100);
  assert.equal(style(dot(3, "more", none), "left"), 200);
});

test("one far off what's usual stands clear of the band, however wide that is", async () => {
  const { usualLine } = await charts(),
    // Its band and its dot, each as [from, to].
    ends = (value, stands, usual) => {
      const [band, , dot] = kids(usualLine(t, { room: 210, value, usual, stands })).slice(1);
      return [band, dot].map((el) => [style(el, "left"), style(el, "left") + (style(el, "w") ?? style(el, "size"))]);
    };
  // Both past the end of the scale.
  const [band, dot] = ends(5000, "more", { low: 100, mid: 200, high: 500 });
  assert.ok(dot[0] - band[1] >= 10, `${band} ${dot}`);
  const [lowBand, lowDot] = ends(5, "less", { low: 80, mid: 200, high: 500 });
  assert.ok(lowBand[0] - lowDot[1] >= 10, `${lowBand} ${lowDot}`);
  // Near the middle one the band is short, and stays on that one's line, with its least width away from the dot.
  const near = { low: 99, mid: 100, high: 101 },
    middle = 105;
  for (const [value, stands] of [
    [97, "less"],
    [98.5, "less"],
    [101.5, "more"],
    [103, "more"],
    [150, "more"],
  ]) {
    const [[from, to], [dotFrom, dotTo]] = ends(value, stands, near);
    assert.ok(from <= middle && to > middle, `${value}: ${from} to ${to} is off the middle`);
    assert.ok(to - from >= 6);
    // The least width there is grows away from it.
    assert.ok(
      stands === "less" ? from >= dotTo - 6 : to <= dotFrom + 6,
      `${value}: ${from} to ${to}, ${dotFrom} to ${dotTo}`,
    );
  }
  // The middle one's line is in the band when every week was the same too.
  for (const same of [
    { low: 0, mid: 0, high: 0 },
    { low: 5, mid: 5, high: 5 },
    { low: 3, mid: 5, high: 5 },
  ])
    for (const [value, stands] of [
      [1, "less"],
      [5, "usual"],
      [9, "more"],
    ]) {
      const [[from, to]] = ends(value, stands, same);
      assert.ok(from <= middle && to > middle, `${JSON.stringify(same)} ${value}: ${from} to ${to}`);
    }
  // One inside it, or off it with room between, moves nothing.
  const usual = { low: 80, mid: 100, high: 120 };
  assert.deepEqual(ends(100, "usual", usual)[0], ends(190, "more", usual)[0]);
});

test("bars start on one line, and what's left over has none", async () => {
  const { barRows } = await charts(),
    row = (name, value, more) => ({ name, says: String(value), parts: [{ value, color: "#808080" }], ...more }),
    el = barRows(t, "bars", {
      room: 300,
      label: 100,
      most: 40,
      rows: [
        row("hq", 40),
        row("A session with a name that's too long to show", 10),
        row("38 others", 900, { isQuiet: true }),
      ],
    });
  const plots = [0, 1, 2].map((i) => kids(find(el, `bars-${i}`))[1]);
  assert.equal(new Set(plots.map((plot) => style(plot, "w"))).size, 1);
  assert.deepEqual(
    plots.map((plot) => kids(plot).length),
    [1, 1, 0],
  );
});

test("a name leaves its project only the room that needs, so it isn't cut beside an empty spot", async () => {
  const { barRows } = await charts(),
    most = (where) => {
      const rows = [{ name: "A", where, says: "", parts: [] }],
        name = kids(kids(find(barRows(t, "bars", { room: 400, label: 164, most: 1, rows }), "bars-0"))[0])[0];
      return style(name, "max_w");
    };
  assert.equal(most("a-project-with-a-very-long-name"), 112);
  assert.ok(most("ui") > 130, `${most("ui")}`);
});

test("a bar of nothing has no pixel, and what's usual stays on its scale", async () => {
  const { barRows } = await charts(),
    draw = (most, rows) =>
      barRows(t, "bars", { room: 300, label: 100, most, rows: rows.map((row) => ({ name: "A", says: "", ...row })) }),
    part = (value) => ({ value, color: "#808080" }),
    plotOf = (el, i = 0) => kids(find(el, `bars-${i}`))[1],
    markOf = (plot) => findAll(plot, (node) => style(node, "top") === -4)[0];
  const el = draw(40, [
    { parts: [part(0)] },
    { parts: [part(40), part(0), part(0)] },
    { parts: [part(34)], usual: 600 },
  ]);
  assert.deepEqual(
    [0, 1, 2].map((i) => kids(plotOf(el, i)).length),
    [0, 1, 2],
  );
  const wide = style(plotOf(el, 2), "w");
  assert.ok(style(markOf(plotOf(el, 2)), "left") + 2 <= wide);
  // Nothing at all this week leaves no scale to put it on.
  assert.equal(markOf(plotOf(draw(0, [{ parts: [part(0)], usual: 5 }]))), undefined);
});

test("one with nothing in it is as tall as one with something, and says why", async () => {
  const { emptyChart, waitingColumns } = await charts();
  const none = emptyChart(t, { room: 400, tall: 120, words: "Nothing shipped this week." });
  assert.equal(style(none, "h"), 120);
  assert.match(text(none), /Nothing shipped this week\./);
  const lines = (el) => findAll(el, (n) => style(n, "h") === 1).length;
  assert.equal(lines(none), 1);
  const list = emptyChart(t, { room: 400, tall: 120, words: "Not counted yet", floor: false });
  assert.deepEqual([lines(list), style(list, "h")], [0, 120], "a list of bars has no line at its foot");
  assert.equal(style(waitingColumns(t, { room: 400, tall: 120, slots }), "h"), 120);
});

test("the shipping chart picks up after the last whole day if a draw runs out of time", async () => {
  const { Pointed, dayDots } = await charts();
  let interrupted = true,
    first = 0;
  const days = slots.map((_, i) => ({
    get shares() {
      if (!i) first++;
      if (i === 4 && interrupted) throw Error("interrupted");
      return [0.5];
    },
    middle: null,
  }));
  const draw = (tall) =>
    dayDots(t, "dots", { room: 400, tall, slots, days, ticks: [], color: "#808080", pointed: new Pointed(() => {}) });
  assert.throws(() => draw(100), /interrupted/);
  interrupted = false;
  assert.ok(find(draw(100), "dots-day-6"));
  assert.equal(first, 1);
  draw(120);
  assert.equal(first, 2, "a new size starts over");
});

test("a chart is worked out again when its room or its numbers are others, and not for a move of the pointer", async () => {
  const { Pointed, dayCells, dayColumns, dayDots } = await charts();
  let reads = 0;
  const watched = (list) => new Proxy(list, { get: (it, key) => ((reads += 1), Reflect.get(it, key)) }),
    readsOf = (does) => ((reads = 0), does(), reads);
  const color = "#808080",
    pointed = new Pointed(() => {}),
    kinds = {
      dots: {
        data: () => [{ shares: watched([0.2, 0.5]), middle: 0.5 }],
        draw: (days, at) => dayDots(t, "kept", { ...at, days, ticks: [], color, pointed }),
      },
      cells: {
        data: () => [watched([3]), watched([0])],
        draw: (rows, at) => dayCells(t, "kept", { ...at, rows, most: 3, color, pointed }),
      },
      columns: {
        data: () => [{ name: "A", values: watched([3]), color }],
        draw: (parts, at) => dayColumns(t, "kept", { ...at, parts, most: 3, pointed }),
      },
    };
  const at = (room) => ({ room, tall: 100, slots: slotsIn(1, room, 0) });
  for (const [name, { data, draw }] of Object.entries(kinds)) {
    const its = data();
    pointed.at = null;
    assert.ok(readsOf(() => draw(its, at(400))) > 0, name);
    pointed.at = 0;
    const again = readsOf(() => draw(its, at(400)));
    assert.equal(again, 0, `${name}, for the pointer`);
    assert.ok(readsOf(() => draw(its, at(300))) > 0, `${name}, narrower`);
    assert.ok(readsOf(() => draw(data(), at(300))) > 0, `${name}, read again`);
  }
});

test("in a narrow month a day's name gives way to the last one's, and both to the one pointed at", async () => {
  const { Pointed, dayNames } = await charts(),
    pointed = new Pointed(() => {}),
    slots = slotsIn(28, 196, 5),
    dates = slots.map((_, i) => (i === 27 ? "Today" : `12/${i + 1}`)),
    seen = () =>
      kids(dayNames(t, { slots, names: dates, pointed }))
        .filter((one) => style(one, "opacity") !== 0)
        .map((one) => [text(one), style(one, "left")]);
  for (const at of [null, 25, 20, 0]) {
    pointed.at = at;
    const names = seen();
    assert.ok(names.some(([name]) => name === dates[at ?? 27]));
    for (let i = 1; i < names.length; i++)
      assert.ok(
        names[i][1] - names[i - 1][1] >= textPx(names[i - 1][0], 12),
        `${names[i - 1][0]} meets ${names[i][0]}`,
      );
  }
});

test("a day's name stands in the middle under its column", async () => {
  const { Pointed, dayNames } = await charts(),
    slots = slotsIn(7, 640, 16),
    names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Today"];
  kids(dayNames(t, { slots, names, pointed: new Pointed(() => {}) })).forEach((one, i) => {
    const middle = style(one, "left") + style(one, "w") / 2;
    assert.ok(Math.abs(middle - slots[i].x - slots[i].w / 2) <= 0.5, `${names[i]} at ${middle}`);
    assert.equal(style(one, "text_center"), true);
  });
});

test("the last day's name is under its own column, however narrow that is", async () => {
  const { Pointed, dayNames } = await charts(),
    slots = slotsIn(28, 196, 5),
    names = slots.map((_, i) => (i === 27 ? "Today" : "")),
    [today] = kids(dayNames(t, { slots, names, pointed: new Pointed(() => {}) })).filter(
      (one) => text(one) === "Today",
    ),
    middle = style(today, "left") + textPx("Today", 12) / 2;
  assert.ok(Math.abs(middle - (slots[27].x + slots[27].w / 2)) <= 2, `${middle}`);
});

test("in a room too narrow for its names, a list of bars still ends where the room does", async () => {
  const { barRows } = await charts(),
    rows = [{ name: "Invoice export", says: "$455", parts: [{ value: 40, color: "#808080" }] }];
  for (const room of [218, 300, 500]) {
    const [name, bar, value] = kids(kids(barRows(t, "bars", { room, label: 140, value: 62, most: 40, rows }))[0]),
      px = [name, bar, value].map((one) => style(one, "w"));
    assert.equal(px[0] + px[1] + px[2] + 2 * distance.next, room, `at ${room}`);
    assert.ok(px[1] >= 40, `a bar of ${px[1]} at ${room}`);
  }
});
