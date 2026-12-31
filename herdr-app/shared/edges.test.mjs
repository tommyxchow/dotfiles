// Tests for edges.js: which edge a double click is on, and what puts it back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";
const { DEFAULT_PANEL_WIDTH, PAST, SHAKES, edgePressed, edgeReleased, evenOut, onCard, sidebarStart, stripSays } =
  await loadMod("../shared/edges.js");
const { DEFAULT_SIDEBAR_WIDTH } = await loadMod("../shared/sidebar.js");
const { GAP_PX } = await loadMod("../shared/gaps.js");

const GAP = GAP_PX,
  BOTTOM = 992,
  room = { gap: GAP, bottom: BOTTOM };
// Lays a tree of panes out as Herdr does, and says where each pane's strip is: a 1px line inside it.
function strips(tree, box = { x: 400, y: 46, w: 500, h: BOTTOM - 46 }) {
  if (typeof tree === "string")
    return [{ id: tree, box: { x: box.x + 1, y: box.y + 1, width: box.w - 2, height: 32 } }];
  const row = Boolean(tree.row),
    of = tree.row ?? tree.column,
    free = (row ? box.w : box.h) - GAP * (of.length - 1),
    weights = tree.weights ?? of.map(() => 1),
    all = weights.reduce((a, b) => a + b);
  let at = row ? box.x : box.y;
  return of.flatMap((one, i) => {
    const size = (free * weights[i]) / all,
      part = row ? { ...box, x: at, w: size } : { ...box, y: at, h: size };
    at += size + GAP;
    return strips(one, part);
  });
}
const rounded = (moves) => moves.map(({ direction, pane, px }) => [direction, pane, Math.round(px)]);

test("two panes go to a half each, side by side and one over the other", () => {
  const row = strips({ row: ["a", "b"], weights: [3, 1] }),
    edge = row[1].box.x - 1 - GAP / 2;
  assert.deepEqual(rounded(evenOut({ x: edge, y: 500 }, row, room)), [["right", "a", -123]]);
  const column = strips({ column: ["a", "b"], weights: [1, 3] }),
    line = column[1].box.y - 1 - GAP / 2;
  assert.deepEqual(rounded(evenOut({ x: 600, y: line }, column, room)), [["down", "a", 235]]);
});

test("a border's height in the sidebar or the side panel is no edge", () => {
  const column = strips({ column: ["a", "b"], weights: [1, 3] }),
    y = column[1].box.y - 1 - GAP / 2;
  assert.deepEqual(
    [100, 600, 1200].map((x) => evenOut({ x, y }, column, room).length),
    [0, 1, 0],
  );
});

test("three in a row go to a third each, in an order where no border passes another", () => {
  const row = strips({ row: ["a", "b", "c"], weights: [2, 1, 1] }),
    edge = row[1].box.x - 1 - GAP / 2;
  assert.deepEqual(rounded(evenOut({ x: edge, y: 500 }, row, room)), [
    ["right", "a", -81],
    ["right", "b", -40],
  ]);
  const other = strips({ row: ["a", "b", "c"], weights: [1, 1, 2] }),
    first = other[1].box.x - 1 - GAP / 2;
  assert.deepEqual(rounded(evenOut({ x: first, y: 500 }, other, room)), [
    ["right", "b", 81],
    ["right", "a", 40],
  ]);
});

test("a split in a split: each edge evens out its own, and one with even shares moves nothing", () => {
  const tab = strips({ row: ["a", { column: ["b", "c"], weights: [1, 3] }], weights: [3, 1] }),
    [, b, c] = tab;
  assert.deepEqual(rounded(evenOut({ x: b.box.x + 20, y: c.box.y - 1 - GAP / 2 }, tab, room)), [["down", "b", 235]]);
  assert.deepEqual(rounded(evenOut({ x: b.box.x - 1 - GAP / 2, y: 700 }, tab, room)), [["right", "a", -123]]);
  const even = strips({ row: ["a", "b"] });
  assert.deepEqual(evenOut({ x: even[1].box.x - 1 - GAP / 2, y: 500 }, even, room), []);
});

test("a border is moved through a pane as wide as its part, never one in a split of its own", () => {
  const tab = strips({ row: [{ column: [{ row: ["a", "b"] }, "c"] }, "d"], weights: [3, 1] }),
    d = tab.at(-1);
  assert.deepEqual(rounded(evenOut({ x: d.box.x - 1 - GAP / 2, y: 100 }, tab, room)), [["right", "c", -123]]);
});

test("four in a grid even out, and a bigger grid that can be split two ways is left alone", () => {
  const grid = strips({
      column: [
        { row: ["a", "b"], weights: [3, 1] },
        { row: ["c", "d"], weights: [3, 1] },
      ],
    }),
    d = grid.at(-1);
  assert.deepEqual(rounded(evenOut({ x: d.box.x - 1 - GAP / 2, y: 900 }, grid, room)), [["right", "c", -123]]);
  const unclear = strips({
    row: [{ column: [{ row: ["a", "b"] }, { row: ["c", "d"] }] }, "e"],
    weights: [2, 1],
  });
  assert.deepEqual(evenOut({ x: unclear[1].box.x - 1 - GAP / 2, y: 100 }, unclear, room), []);
});

// The window with Pane gaps on: the sidebar 480 wide, the side panel 830. `overlays` is what Herdr says is open over it.
const row = { x: 480, y: 0, width: 1120, height: 46 };
function open({ gaps = true, sidebar = {}, panel = {}, overlays = [], pages = [] } = {}) {
  host.reset({
    panes: ["a", "b", "c"].map((pane) => ({
      pane,
      focused: pane === "a",
      ...(pages.includes(pane) ? { mod: "tc-files" } : { terminal: `t-${pane}` }),
    })),
    settings: { zoom: 1 },
    layoutOptions: { pane_gaps: gaps },
    exec: async (command, args) => {
      assert.deepEqual([command, args], ["herdr-app", ["status"]]);
      asked++;
      return { code: 0, stdout: JSON.stringify({ overlays }), stderr: "" };
    },
    layout: {
      children: [
        { id: "sidebar", size: { px: 480 }, ...sidebar },
        { id: "panel", size: { px: 830 }, ...panel },
        { id: "sheet-right-margin", size: { px: 8 }, hidden: true },
        { id: "work-bottom", size: { px: 8 }, hidden: true },
      ],
    },
  });
  asked = 0;
}
let asked = 0;
const waits = [],
  cx = { timer: { after: (ms, run) => waits.push({ ms, run }) }, spawn: (work) => work(cx) },
  // The next timer that's due, and what it asked for.
  step = async () => {
    const wait = waits.shift();
    wait?.run(cx);
    await new Promise((done) => setImmediate(done));
    return wait?.ms;
  };
// A press and its release, with `tab`'s strips hearing it around the row of tabs.
function press(
  at,
  { count = 2, first = at, seen = count, to = at, tab = [], card = false, closes = false, width = row.width } = {},
) {
  if (count < 3) globalThis.tcEdges.presses.last = null; // Long after the one before.
  if (count === 2) edgePressed({ button: "left", click_count: 1, position: first });
  if (closes) onCard();
  edgePressed({ button: "left", click_count: seen, position: at });
  if (card) onCard();
  const say = ({ id, box }) => stripSays(id, { click_count: count, bounds: box });
  tab.slice(0, 1).forEach(say);
  edgeReleased({ click_count: count, position: to, bounds: { ...row, width } }, cx);
  tab.slice(1).forEach(say);
}
async function pressed(...args) {
  press(...args);
  while (waits.length) await step();
  return host.ran;
}
const SIDEBAR = ["layout.resize", { id: "sidebar", px: DEFAULT_SIDEBAR_WIDTH }],
  PANEL = ["layout.resize", { id: "panel", px: DEFAULT_PANEL_WIDTH }];

test("the sidebar's edge and the side panel's go back to the width they start with", async () => {
  open();
  assert.deepEqual((await pressed({ x: 480, y: 500 }))[0], SIDEBAR);
  open();
  assert.deepEqual(await pressed({ x: 754, y: 500 }), [PANEL], "the first px of the gap");
  open({ gaps: false });
  assert.deepEqual(await pressed({ x: 769, y: 500 }), [PANEL], "with no gaps it's flush with the window");
});

const GAPS = Array.from({ length: GAP }, (_, i) => i),
  BEFORE = Array.from({ length: PAST }, (_, i) => i - PAST),
  AFTER = Array.from({ length: PAST }, (_, i) => GAP + i);
// Which px a double click counts at, from the first of an edge's gap on.
async function hitsOf(spot, { tab = [], ...how }) {
  const hits = [];
  for (let off = -PAST - 6; off < GAP + PAST + 6; off++) {
    open(how);
    if ((await pressed(spot(off), { tab })).length) hits.push(off);
  }
  return hits;
}

test("a double click takes all of the gap at every edge, and a few px past it into the sidebar or a terminal", async () => {
  const tab = strips(
      { row: ["a", { column: ["b", "c"], weights: [1, 3] }], weights: [3, 1] },
      { x: 480, y: 46, w: 1112, h: 946 },
    ),
    [, b, c] = tab,
    sidebar = (off) => ({ x: row.x - GAP + off, y: 500 }),
    panel = (off) => ({ x: row.x + row.width - 8 - 830 - GAP + off, y: 500 }),
    beside = (off) => ({ x: b.box.x - 1 - GAP + off, y: 700 }),
    over = (off) => ({ x: b.box.x + 100, y: c.box.y - 1 - GAP + off }),
    alone = { tab, panel: { hidden: true } };
  assert.equal(PAST, 6, "what a terminal keeps free around its words, and a strip over its buttons");
  const all = [...BEFORE, ...GAPS, ...AFTER];
  assert.deepEqual(await hitsOf(sidebar, {}), all);
  assert.deepEqual(await hitsOf(beside, alone), all);
  assert.deepEqual(await hitsOf(over, alone), all);
  assert.deepEqual(await hitsOf(panel, {}), [...BEFORE, ...GAPS], "Files and Changes have their own double click");
  // A file or a doc goes on up to its pane's end, where a double click picks a word.
  assert.deepEqual(await hitsOf(sidebar, { pages: ["a"] }), [...BEFORE, ...GAPS]);
  assert.deepEqual(await hitsOf(over, { ...alone, pages: ["b"] }), [...GAPS, ...AFTER]);
  assert.deepEqual(await hitsOf(over, { ...alone, pages: ["c"] }), [...BEFORE, ...GAPS]);
});

test("with no gap it's as far past the edge's own line, which leaves a terminal's words alone", async () => {
  const at = (off) => ({ x: row.x + off, y: 500 }),
    line = Array.from({ length: 2 * PAST + 1 }, (_, i) => i - PAST - 1); // The line is the px before the pane.
  assert.deepEqual(await hitsOf(at, { gaps: false }), line);
  assert.deepEqual(await hitsOf(at, { sidebar: { size: { px: 48 } } }), line, "nor has a folded sidebar one");
});

test("a third press does nothing more, though Herdr calls it a second, and a right click is no first press", async () => {
  const at = { x: 476, y: 500 },
    moved = { x: 476, y: 505 };
  open();
  assert.equal((await pressed(moved, { first: at, seen: 1 })).length, 1);
  edgePressed({ button: "left", click_count: 2, position: moved });
  edgeReleased({ click_count: 2, position: moved, bounds: row }, cx);
  while (waits.length) await step();
  assert.equal(host.ran.length, 1);
  open();
  globalThis.tcEdges.presses.last = null;
  edgePressed({ button: "right", click_count: 1, position: at });
  edgePressed({ button: "left", click_count: 1, position: at });
  edgeReleased({ click_count: 1, position: at, bounds: row }, cx);
  while (waits.length) await step();
  assert.equal(host.ran.length, 0);
});

test("where two edges meet, the one whose gap you're in goes before one you're only near", async () => {
  const tab = strips({ column: ["a", "b"], weights: [1, 3] }, { x: 480, y: 46, w: 1112, h: 946 });
  open({ panel: { hidden: true } });
  const ran = await pressed({ x: 483, y: tab[1].box.y - 1 - GAP / 2 }, { tab });
  assert.deepEqual(
    ran.map(([name]) => name),
    ["pane.resize"],
  );
});

test("a hand that moves a little in a double click still makes one, and further is two clicks or a drag", async () => {
  const at = { x: 476, y: 500 },
    by = (n) => ({ x: at.x, y: at.y + n });
  // Herdr counts the second as a first where the pointer moved that far.
  const resets = async (how, from = at) => {
    open();
    return (await pressed(from, how)).length > 0;
  };
  assert.equal(await resets({ first: by(SHAKES), seen: 1 }), true);
  assert.equal(await resets({ first: by(SHAKES + 1), seen: 1 }), false);
  assert.equal(await resets({ to: by(SHAKES) }), true);
  assert.equal(await resets({ to: by(SHAKES + 1) }), false);
  const beside = { x: row.x + PAST + 3, y: 500 };
  assert.equal(await resets({ first: { x: row.x + PAST - 1, y: 500 }, seen: 1 }, beside), true, "the first was on it");
});

test("a narrow window's sidebar leaves the terminal 80 columns, but keeps the pages' names while it can", () => {
  open();
  const start = (wide, panel = 0) => sidebarStart(wide, panel);
  assert.deepEqual(
    [1920, 1600, 1230].map((wide) => start(wide)),
    [480, 480, 480],
  );
  assert.equal(start(1170), 421, "1170 less 80 columns of 8.96 and 16 at each side of them");
  assert.equal(start(1000), 409, "the names, in the panel");
  assert.equal(start(700), 350, "half the window");
  assert.equal(start(1920, 830), 480, "a side panel dragged wide changes nothing");
  assert.equal(start(1540, 368), 423, "one at its first width takes its room");
});

test("in a window too narrow for both, their one edge puts the sidebar back and then the side panel", async () => {
  const width = 520;
  open({ gaps: false });
  assert.deepEqual(await pressed({ x: 169, y: 500 }, { width }), [], "nothing in the middle of the sidebar");
  assert.deepEqual((await pressed({ x: 480, y: 500 }, { width }))[0], ["layout.resize", { id: "sidebar", px: 393 }]);
  open({ gaps: false, sidebar: { size: { px: 393 } } });
  assert.deepEqual(await pressed({ x: 480, y: 500 }, { width }), [PANEL]);
});

test("the title bar's own stretch, and an edge that isn't there, do nothing and ask nothing", async () => {
  open();
  assert.deepEqual(await pressed({ x: 476, y: 30 }), []);
  assert.deepEqual(await pressed({ x: 1000, y: 500 }), []);
  open({ panel: { hidden: true } });
  assert.deepEqual(await pressed({ x: 760, y: 500 }), []);
  open({ sidebar: { hidden: true } });
  assert.deepEqual(await pressed({ x: 480, y: 500 }), []);
  assert.equal(asked, 0);
});

test("one click, a third, or a second press that drags leaves the edge where it is", async () => {
  const at = { x: 480, y: 500 };
  open();
  assert.deepEqual(await pressed(at, { count: 1 }), []);
  assert.deepEqual(await pressed(at, { to: { x: 420, y: 500 } }), []);
  assert.deepEqual(await pressed(at, { count: 3 }), []);
  press(at);
  press(at, { count: 3 });
  while (waits.length) await step();
  assert.deepEqual(host.ran[0], SIDEBAR, "a third click doesn't call off the second's");
});

test("what's open over an edge keeps its double click: Herdr's dialogs and our cards", async () => {
  open({ overlays: ["frame-settings"] });
  assert.deepEqual(await pressed({ x: 760, y: 500 }), []);
  open();
  assert.deepEqual(await pressed({ x: 760, y: 500 }, { card: true }), []);
  open({ overlays: ["tc-notice"] });
  assert.deepEqual(await pressed({ x: 760, y: 500 }), [PANEL], "a notice's card elsewhere doesn't");
  open();
  assert.deepEqual(await pressed({ x: 760, y: 500 }, { closes: true }), [], "nor behind one the first click closed");
  assert.deepEqual(await pressed({ x: 754, y: 500 }), [PANEL], "the first px of the gap");
  open();
  host.state.exec = async () => {
    throw new Error("no such program");
  };
  assert.deepEqual(await pressed({ x: 760, y: 500 }), [PANEL], "with no answer it still goes back");
});

test("three panes go one border at a time, each once the last is drawn, and a new press calls the rest off", async () => {
  const tab = strips({ row: ["a", "b", "c"], weights: [2, 1, 1] }, { x: 480, y: 46, w: 1112, h: 946 }),
    at = { x: tab[1].box.x - 1 - GAP / 2, y: 500 },
    moved = () => host.ran.map(([name, { pane }]) => `${name} ${pane}`);
  open({ panel: { hidden: true } });
  press(at, { tab });
  await step();
  assert.deepEqual(moved(), ["pane.resize a"]);
  assert.ok((await step()) >= 32, "two frames");
  assert.deepEqual(moved(), ["pane.resize a", "pane.resize b"]);
  waits.length = 0;
  open({ panel: { hidden: true } });
  press(at, { tab });
  await step();
  press({ x: 900, y: 500 }, { count: 1 });
  while (waits.length) await step();
  assert.deepEqual(moved(), ["pane.resize a"]);
});
