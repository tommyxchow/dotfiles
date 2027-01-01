import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";
import { distance } from "../../shared/look.js";

const { columnsIn, longestIn, pressed, sortOf, sorted, spentOf } = await loadMod("tc-docs/home-table.js");
const NOW = new Date(2026, 11, 24, 15).getTime(),
  MIN = 60_000;
const row = (name, more = {}) => ({
  address: name,
  name,
  state: "working",
  since: NOW - 5 * MIN,
  steps: null,
  ...more,
});
const names = (rows) => rows.map(({ name }) => name).join(" ");

test("what needs you is on top whatever the sort, and a row with nothing in the column is last either way", () => {
  const rows = [
    row("a", { context: { percent: 20 } }),
    row("b"),
    row("c", { context: { percent: 90 } }),
    row("d", { state: "blocked", context: { percent: 50 } }),
  ];
  assert.equal(names(sorted(rows, { id: "context", down: true }, NOW)), "d c a b");
  assert.equal(names(sorted(rows, { id: "context", down: false }, NOW)), "d a c b");
  assert.equal(names(sorted(rows, { id: "name", down: true }, NOW)), "d c b a");
});

test("a heading sorts by its column the way it's most use, and pressed again the other way round", () => {
  assert.deepEqual(sortOf(null), { id: "time", down: true });
  assert.deepEqual(sortOf("gone down"), { id: "time", down: true }, "a column there was once");
  const by = pressed(sortOf(null), "name");
  assert.deepEqual(
    [by, pressed(by, "name")],
    [
      { id: "name", down: false },
      { id: "name", down: true },
    ],
  );
  assert.deepEqual(pressed(by, "shipped"), { id: "shipped", down: true });
  assert.deepEqual(pressed(pressed(by, "name"), "name"), sortOf(null), "a third goes back to how it was");
  assert.deepEqual(pressed({ id: "time", down: false }, "time"), sortOf(null));
});

test("how long is the step's own time where that's known, else since it came to a rest", () => {
  assert.equal(spentOf(row("a", { time: "Build for 2h 18m, longer than usual" }), NOW), 138 * MIN);
  assert.equal(spentOf(row("a", { time: "Review for 12m, usually 15 to 55m" }), NOW), 12 * MIN);
  assert.equal(spentOf(row("a", { time: "Build for 1d 2h" }), NOW), 26 * 60 * MIN);
  assert.equal(spentOf(row("a"), NOW), 5 * MIN);
  assert.equal(spentOf(row("a", { since: null }), NOW), null);
});

test("the columns fill the page's width and never pass it, with fewer of them the narrower it is", () => {
  let last = 0;
  for (let room = 300; room <= 1400; room += 7) {
    const columns = columnsIn(room),
      all = columns.reduce((sum, { wide }) => sum + wide, 0) + distance.groups * (columns.length - 1);
    assert.ok(all <= room || room < 400, `${all} in ${room}`);
    assert.ok(all > room - 8 || columns.length < 5, `${all} in ${room}`);
    assert.ok(columns.length >= last);
    last = columns.length;
  }
  assert.equal(last, 8);
});

test("Project and Status are as wide as what's in them, and the names, details and docs share what that leaves", () => {
  const wide = (columns) => Object.fromEntries(columns.map(({ id, wide }) => [id, wide])),
    crew = (project, name = "Customer email verification run") => [
      row(name, { heldProject: project, doc: { title: "How each country rounds its tax, and where that is set" } }),
    ],
    short = wide(columnsIn(1090, true, longestIn(crew("shop")))),
    long = wide(columnsIn(1090, true, longestIn(crew("a-much-longer-project")))),
    fixed = wide(columnsIn(1090));
  assert.ok(short.project < long.project && short.project < fixed.project);
  assert.ok(short.step < fixed.step);
  for (const id of ["name", "doing", "doc"]) assert.ok(short[id] > long[id] || short[id] >= fixed[id], id);
  assert.ok(short.doing > fixed.doing && short.doc > fixed.doc, "the room goes to words");
  assert.ok(wide(columnsIn(1090, true, longestIn(crew("shop", "Nav")))).name < short.name, "short names need less");
  for (let room = 300; room <= 1400; room += 7) {
    const columns = columnsIn(room, true, longestIn(crew("shop"))),
      all = columns.reduce((sum, { wide }) => sum + wide, 0) + distance.groups * (columns.length - 1);
    assert.ok(all <= room || room < 400, `${all} in ${room}`);
    assert.ok(all > room - 8 || columns.length < 5, `${all} in ${room}`);
  }
});

test("with no room for a Project column, a name's column fits the project under it too", () => {
  const of = (project) => columnsIn(660, false, longestIn([row("Nav", { heldProject: project })]))[0].wide;
  assert.ok(of("the-customer-email-service") > of("shop"));
});

test("Last shipped has a column once a quarter of the sessions did, and under that the details and docs get its room", () => {
  const crew = (shipped) =>
      Array.from({ length: 8 }, (_, i) =>
        row(`Session ${i}`, { shippedAt: i < shipped ? NOW : null, doc: { title: "Every invoice exports" } }),
      ),
    of = (shipped, sort) => columnsIn(1090, true, longestIn(crew(shipped)), sort).map(({ id }) => id);
  assert.ok(!of(1).includes("shipped") && of(2).includes("shipped"));
  assert.ok(of(1, "shipped").includes("shipped"), "one you sorted by stays");
});

test("rows held under the pointer are sorted by the time they were held at", () => {
  const said = { ...row("said", { time: "Build for 12m" }), state: "working" },
    counted = { ...row("counted", { since: NOW - 11.5 * MIN }), state: "working" },
    by = { id: "time", down: true },
    order = (now) => sorted([said, counted], by, now).map(({ name }) => name);
  assert.deepEqual(order(NOW), ["said", "counted"]);
  assert.deepEqual(order(NOW + MIN), ["counted", "said"], "so the page hands over when it held them");
});

test("in a very narrow pane the name keeps its room, and how long goes", () => {
  const narrow = columnsIn(252);
  assert.deepEqual(
    narrow.map(({ id }) => id),
    ["name", "step"],
  );
  assert.ok(narrow[0].wide >= 110);
  assert.deepEqual(
    columnsIn(342).map(({ id }) => id),
    ["name", "step", "time"],
  );
});

test("with no doc to show, the names and what they're doing have its room", () => {
  const doing = (columns) => columns.find(({ id }) => id === "doing").wide,
    without = columnsIn(1280, false);
  assert.ok(!without.some(({ id }) => id === "doc"));
  assert.ok(doing(without) > doing(columnsIn(1280)) + 100);
});

test("Status sorts by how each stands as the cards order it, and within that by its step", () => {
  const steps = (now) => ["Plan", "Build", "Review"].map((name, i) => ({ name, at: i === now ? "now" : null })),
    rows = [
      row("idle", { state: "idle" }),
      row("early", { steps: steps(0) }),
      row("waits", { state: "waiting", steps: steps(2) }),
      row("bare"),
      row("late", { steps: steps(2) }),
    ];
  assert.equal(names(sorted(rows, { id: "step", down: true }, NOW)), "late early bare waits idle");
  assert.equal(names(sorted(rows, { id: "step", down: false }, NOW)), "idle waits bare early late");
});
