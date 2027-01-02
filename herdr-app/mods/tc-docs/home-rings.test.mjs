// Where Home draws the rings that turn. A place off by a row would have one turn beside the wrong words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { div } from "../../test/fake-modules/gpui-kit.mjs";
import { findAll, loadMod, style } from "../../test/fake-host.mjs";

const { HomeRings } = await loadMod("tc-docs/home-rings.js"),
  { Motion } = await loadMod("../shared/motion.js"),
  { setStill } = await import("../../shared/motion.js");
const LOST = { timer: { after() {} } }; // Whose timers never run.
const sized = (el, height, cx) => el.handlers.on_size_change({ width: 800, height }, cx);

// The page as far as the rings know it: what needs you, 300 high with three lines at its end, 32 over your requests, 200 high.
function page({ from = 0, height = 1000, folds = 0, inRow = 0, unknown = false } = {}) {
  const due = [],
    cx = { timer: { after: (_ms, then) => due.push(then) } },
    folding = (many) => {
      const motion = new Motion();
      for (let i = 0; i < many; i++) motion.fold(`rows-${i}`, true, LOST);
      return motion;
    },
    motion = Object.assign(folding(folds), { cx, rows: { views: new Map([[1, { motion: folding(inRow) }]]) } }),
    it = { draws: 0, from },
    rings = new HomeRings((then) => (then(), it.draws++));
  rings.at = { top: 90, gap: 32, height, from: () => it.from, parts: ["needs", "asked"] };
  const lay = (part, low, lines) => {
    const put = rings.lay(part, motion, low);
    for (const [id, high, rings] of lines) {
      const el = put(id, div(), rings);
      if (!(unknown && id === "two")) sized(el, high, cx);
    }
  };
  lay("needs", 0, [
    ["many", 32, [{ key: "many", mid: 16 }]],
    ["one", 54, [{ key: "one", mid: 16, left: 0 }]],
    ["two", 54],
  ]);
  lay("asked", -8, [
    ["group", 80, [{ key: "group", mid: 14 }]],
    ["rest", 36],
  ]);
  sized(rings.over({}, "needs", div()), 300, cx);
  sized(rings.over({}, "asked", div()), 200, cx);
  const settle = () => due.splice(0).forEach((then) => then(cx));
  settle();
  return { ...it, rings, settle, it, keys: () => rings.on.map(({ key }) => key) };
}

test("each ring is counted up from the end of its part, so a card that opens over it never moves it off its line", () => {
  const { rings } = page();
  assert.deepEqual(rings.on, [
    { part: "needs", key: "one", up: 54 + 54 - 16, left: 0 },
    { part: "needs", key: "many", up: 54 + 54 + 32 - 16, left: null },
    { part: "asked", key: "group", up: -8 + 36 + 80 - 14, left: null },
  ]);
});

test("each row of a group has a ring of its own, under the rows over it and in its column", () => {
  const { rings, settle } = page(),
    cx = { timer: { after: () => {} } },
    put = rings.lay("asked", Object.assign(new Motion(), { cx }), -8),
    row = (key, under) => ({ key, mid: 28 + 14, left: 18, under }),
    ringsOf = () => rings.places().flatMap(({ part, ...ring }) => (part === "asked" ? [ring] : []));
  sized(put("group", div(), [{ key: "group", mid: 14, left: 18 }, row("a", []), row("b", ["a"])]), 128, cx);
  sized(put("rest", div()), 36, cx);
  settle();
  assert.deepEqual(
    ringsOf().map(({ key }) => key),
    ["group", "a"],
    "one under a row nobody has measured yet waits",
  );
  sized(put.sized("a", div()), 48, cx); // Two lines.
  const end = -8 + 36 + 128;
  assert.deepEqual(ringsOf(), [
    { key: "group", up: end - 14, left: 18 },
    { key: "a", up: end - 28 - 14, left: 18 },
    { key: "b", up: end - 28 - 48 - 14, left: 18 },
  ]);
});

test("a part whose loader goes up over the space before it does so as a whole, and no ring counts that space twice", () => {
  const { rings } = page(),
    late = div().mt(-32),
    el = rings.over({ working: "#fc0" }, "needs", late, 32);
  assert.deepEqual([style(el, "mt"), style(late, "mt")], [-32, 0]);
  const cx = { timer: { after() {} } };
  sized(el, 332, cx);
  assert.equal(rings.tall.get("needs"), 300);
});

test("a ring's middle is where its line says, at its start or its end", () => {
  const { rings } = page(),
    drawn = findAll(rings.over({ working: "#fc0" }, "needs", div()), (el) => /^turns-/.test(el.elementId ?? ""));
  assert.deepEqual(
    drawn.map((el) => [
      el.elementId,
      style(el, "bottom") + style(el, "size") / 2,
      style(el, "left"),
      style(el, "right"),
    ]),
    [
      ["turns-one", 92, 1, undefined],
      ["turns-many", 124, undefined, 1],
    ],
  );
});

test("with your requests as a timeline none of the list's rings is left beside a row it isn't about, also as you go back", () => {
  const { rings } = page(),
    cx = { timer: { after() {} } },
    motion = Object.assign(new Motion(), { cx }),
    turns = (el) => findAll(el, (n) => /^turns-/.test(n.elementId ?? "")).map((n) => n.elementId),
    as = (way) => turns(rings.over({ working: "#fc0" }, "asked", div(), 0, way)),
    draws = (high) => {
      const put = rings.lay("asked", motion, -8);
      return put("group", div(), [{ key: "group", mid: 14 }]).handlers.on_size_change({ width: 800, height: high }, cx);
    };
  as("list");
  draws(80);
  rings.look();
  assert.deepEqual(as("list"), ["turns-group"]);
  assert.deepEqual(as("timeline"), [], "gone with the first draw of the other");
  assert.ok(!rings.has("group"), "so its line has its own mark");
  rings.look();
  assert.deepEqual(as("timeline"), [], "nor back before that's measured");
  draws(200);
  rings.look();
  assert.equal(rings.on.at(-1).up, 200 - 8 - 14);
  as("list");
  const put = rings.lay("asked", motion, -8);
  put("group", div(), [{ key: "group", mid: 14 }]);
  rings.look();
  assert.equal(rings.on.at(-1).up, 80 - 8 - 14, "the list's own height, which Herdr doesn't say again");
  for (let i = 0; i < 20; i++) as(`list ${i}`);
  assert.ok(rings.ways.get("asked").all.size < 5, "and those of each project you came by don't pile up");
});

test("none turns out of sight or under the bar at the top, and each is back as you scroll to it", () => {
  const { it, rings, keys } = page({ from: 0, height: 300 });
  // They're at 90 + 300 - 124 and - 92 down the page, and 90 + 300 + 32 + 200 - 94.
  assert.deepEqual(keys(), ["many"]);
  it.from = 240;
  rings.look();
  assert.deepEqual(keys(), ["one", "group"], "the first is 26 from the top, under the bar");
  it.from = 600;
  rings.look();
  assert.deepEqual(keys(), []);
  const { draws } = it;
  rings.look();
  assert.equal(it.draws, draws, "and with nothing new the page isn't drawn");
});

test("while a part's rows fold, or one's height isn't known yet, its rings hold still in their lines", () => {
  assert.deepEqual(page({ folds: 1 }).keys(), []);
  assert.deepEqual(page({ inRow: 1 }).keys(), [], "also in a row that's a view of its own");
  assert.deepEqual(page({ unknown: true }).keys(), ["group"], "only in that part");
});

test("a fold whose last timer Herdr dropped, as it does on a busy computer, doesn't leave the rings standing", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  for (const isInRow of [false, true])
    for (const opens of [true, false]) {
      const { rings, keys } = page(),
        { motion } = rings.parts.get("asked"),
        its = isInRow ? motion.rows.views.get(1).motion : motion;
      its.fold("rows", opens, LOST);
      rings.look();
      assert.deepEqual(keys(), [], "they hold still as it folds");
      t.mock.timers.tick(5000);
      rings.look();
      assert.deepEqual(keys(), ["one", "many", "group"]);
    }
});

test("it says once in which parts a ring came or went, since each shows its still mark in the ring's place", () => {
  const { it, rings } = page();
  assert.deepEqual(rings.changed(), ["needs", "asked"]);
  assert.deepEqual(rings.changed(), []);
  rings.press({ timer: { after() {} } });
  assert.deepEqual(rings.changed(), ["needs", "asked"]);
  rings.letGo();
  it.from = 240; // The upper one in what needs you is under the bar by now.
  rings.look();
  assert.deepEqual(rings.changed(), ["needs", "asked"]);
  it.from = 0;
  rings.look();
  assert.deepEqual(rings.changed(), ["needs"]);
  rings.on = rings.on.map((ring) => ({ ...ring, up: ring.up + 20 }));
  assert.deepEqual(rings.changed(), [], "one that only moved is the page's alone");
});

const COLORS = { working: "#fc0", background: "#100f0f", foreground: "#e6e4d9" };
const FIRES = { key: "one", up: 40, left: 8, high: 20, looks: "a", draw: () => div() };
test("the fireworks are there while they're in sight, stay through a press, and are no ring", () => {
  const { rings, keys, settle, it } = page(),
    cx = { timer: { after: () => {} } },
    fires = () => rings.on.filter(({ isFire }) => isFire).map(({ key }) => key);
  rings.changed();
  rings.fires("needs", FIRES, cx);
  rings.look();
  settle();
  assert.deepEqual(fires(), ["one"]);
  const moves = () => findAll(rings.over(COLORS, "needs", div()), (n) => n.elementId === "fires-one").length;
  assert.equal(moves(), 1);
  setStill(true);
  try {
    assert.equal(moves(), 0, "with less motion asked for");
  } finally {
    setStill(false);
  }
  assert.deepEqual(rings.changed(), [], "no ring came or went");
  const { draws } = it;
  rings.fires("needs", FIRES, cx);
  rings.look();
  assert.equal(it.draws, draws, "and what's the same draws nothing");
  rings.over(COLORS, "needs", div()).handlers.on_mouse_down({}, cx);
  assert.deepEqual(keys(), ["one"], "the fireworks alone");
  assert.equal(rings.has("one"), false);
  rings.held = 0;
  it.from = 400;
  rings.look();
  assert.deepEqual(fires(), []);
});

test("a press holds the rings in their lines until what it opened is there", () => {
  const { rings, keys, settle } = page(),
    box = rings.over({ working: "#fc0" }, "needs", div()),
    cx = { timer: { after: (_ms, then) => later.push(then) } },
    later = [];
  const [down, up] = ["on_mouse_down", "on_mouse_up"].map((name) => box.handlers[name]);
  assert.equal(keys().length, 3);
  down({}, cx);
  assert.deepEqual(keys(), []);
  rings.look(cx);
  settle();
  assert.deepEqual(keys(), [], "however often it looks meanwhile");
  up({}, cx);
  later.forEach((then) => then(cx));
  assert.equal(keys().length, 3);
});

test("how far down the page a request it goes to is, by what's over it, or nothing while that isn't measured", () => {
  const { rings, settle, it } = page(),
    cx = { timer: { after: () => {} } },
    put = rings.lay("asked", Object.assign(new Motion(), { cx }), -8),
    aim = { key: "aim", isAim: true, mid: 28, under: ["over"] };
  sized(put("group", div(), [aim]), 160, cx);
  sized(put("rest", div()), 48, cx);
  settle();
  rings.places();
  assert.equal(rings.aimAt, null);
  sized(put.sized("over", div()), 68, cx);
  assert.ok(!rings.places().some(({ key }) => key === "aim"), "it's no ring");
  // From the page's top, the part before it, the space between them, the heading and what's over it.
  assert.equal(rings.aimAt, 90 + 300 + 32 + 28 + 68);
  it.from = 700;
  rings.places();
  assert.equal(rings.aimAt, 90 + 300 + 32 + 28 + 68, "wherever the page is");
});

test("where each thing a part laid is, by which a heading stays in sight, goes along with the page", () => {
  const { rings, it } = page(),
    end = 90 + 300 + 32 + 200 + 8;
  assert.deepEqual(rings.past("asked"), {
    end,
    starts: new Map([
      ["rest", end - 36],
      ["group", end - 36 - 80],
    ]),
  });
  it.from = 500;
  assert.equal(rings.past("asked").end, end - 500);
  assert.equal(page({ unknown: true }).rings.past("needs"), null, "nothing while one isn't measured");
});

test("on a board the working column's name has its ring where the columns stand, and none while they move or its name goes down with the page", async () => {
  const { ringSpots } = await loadMod("tc-docs/board-view.js"),
    board = {
      head: 32,
      strip: { isStill: true, pitch: 260, starts: [0, 209, 520], px: 0 },
      lies: {
        all: [
          { id: "next", mark: "next", x: 0, each: 252, cards: [] },
          { id: "working", mark: "working", x: 260, each: 252, cards: [{ waits: true }, { waits: false }] },
        ],
        left: 40,
        room: 700,
        beyond: 40,
        each: 252,
      },
    },
    { rings, settle, it } = page(),
    cx = { timer: { after: () => {} } };
  assert.deepEqual(ringSpots(board, 0), [{ key: "board-name-working", x: 260 + 8 + 3 + 6, y: 32 + 8 + 18 }]);
  assert.deepEqual(ringSpots(board, 90), [], "the page is past the board's top");
  board.lies.all[1].cards.pop();
  assert.deepEqual(ringSpots(board, 0), [], "nothing in it is being worked on");
  board.lies.all[1].cards.push({});
  board.strip.px = 400;
  assert.deepEqual(ringSpots(board, 0), [], "cut at the board's edge");
  board.strip.px = 0;
  Object.assign(board.lies, { room: 300, beyond: 0 });
  assert.deepEqual(ringSpots(board, 0), [], "under the fade, which it would be drawn over");
  Object.assign(board.lies, { room: 700, beyond: 40 });
  rings.parts.delete("asked");
  rings.spots.set("asked", (down) => ringSpots(board, down));
  const keys = () => rings.places().map(({ key }) => key);
  assert.ok(keys().includes("board-name-working"));
  board.strip.isStill = false;
  assert.ok(!keys().includes("board-name-working") && rings.waitsFor, "and it looks again till they rest");
  board.strip.isStill = true;
  settle();
  rings.look(cx);
  assert.ok(rings.has("board-name-working"));
  rings.moved(cx);
  assert.ok(!rings.has("board-name-working") && rings.has("one"), "only what went sideways");
  it.from = 0;
});

test("a card being worked on turns in its column, never one that waits, is cut off or slides away under its ring", async () => {
  const { Board, ringSpots } = await loadMod("tc-docs/board-view.js"),
    board = new Board(),
    card = (id, more = {}) => ({ id, title: id, mark: "working", ...more }),
    one = {
      id: "working",
      mark: "working",
      x: 260,
      each: 252,
      isLong: true,
      tall: 200,
      held: new Set(),
      cards: [card("1"), card("2", { waits: true }), card("3"), card("4")],
      guess: () => 90,
      says: ({ waits }) => ({ state: waits ? "waiting" : null, gone: null }),
    },
    scroll = { y: 0, offset: () => ({ y: scroll.y }), viewport_size: () => ({ height: 200 }) };
  Object.assign(board, { head: 32, lies: { all: [one], left: 40, room: 700, beyond: 40 } });
  board.scrolls.set("working", scroll);
  const on = (down = 0) =>
      ringSpots(board, down)
        .filter(({ isArc }) => isArc)
        .map(({ key, y }) => [key.slice("board-on-working-".length), y]),
    first = 32 + 8 + 36 + 10 + 10; // Under the board's heading and the column's name, in the middle of the title's first line.
  assert.deepEqual(on(), [["1", first]], "the second waits, and the third is under the fade at the column's foot");
  scroll.y = 85;
  assert.deepEqual(on(), [["3", first + 180 - 85]], "the first has gone under the name");
  scroll.y = 0;
  assert.deepEqual(on(40 + 30), [], "the page took the first one under the name");
  Object.assign(board.column("working"), { slidAt: Date.now() });
  assert.deepEqual([on(), ringSpots(board, 0).waits], [[], true], "none while the column slides, and it looks again");
  assert.equal(ringSpots(board, 0)[0].key, "board-name-working", "the one in the name turns on");
});

// Herdr rounds each row to whole pixels of the screen, so a part that only works its rows out comes out a little off, more the further down.
test("a ring placed by working out the rows goes by how tall the part really came out", () => {
  const rings = new HomeRings((then) => then()),
    cx = { notify() {}, timer: { after() {} } };
  rings.at = { top: 0, gap: 0, height: 2000, from: () => 0, parts: ["table"] };
  rings.spot("table", () => Object.assign([{ key: "row", x: 8, y: 800 }], { high: 1000 }), cx);
  rings.tall.set("table", 990);
  rings.look(cx);
  assert.deepEqual(
    rings.on.map(({ y }) => y),
    [792],
  );
});
