import { test } from "node:test";
import assert from "node:assert/strict";
import { host, kids, loadMod, find, findAll, focus_handle, nested, style, text, theme } from "../../test/fake-host.mjs";
import { dear, turning } from "../../test/turning.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { nameSeen } from "../../test/name-seen.mjs";
const { SHADE } = await loadMod("../shared/open-menu.js");
const { TAB_MOST } = await loadMod("../shared/tab-strip.js");
const { dress, lookOf } = await loadMod("../shared/look.js");
const { offRow } = await loadMod("../shared/beside.js");
const { namePx } = await loadMod("../shared/tab-name.js");
const { asking } = await loadMod("../shared/close-check.js");
const { addNotice, dropNotice, notices } = await loadMod("../shared/notices.js");

const claude = { name: "Claude Code", agent: true, icon: "claude.svg" };
const NAMES = ["one", "two", "three"];
const MANY = ["one", "two", "three", "four", "five"];
const color = (name) => `#${name}`; // As the stand-in theme gives it.
const spacesOf = (names, active) => [
  { id: "s", active: true, tabs: names.map((name) => ({ id: name, name, named: true, active: name === active })) },
];

// The row with three tabs, the first one open, with a clock.
async function open({ names = NAMES, active = "one", ...state } = {}) {
  asking(null); // One a test before it opened.
  host.reset({
    spaces: spacesOf(names, active),
    panes: names.map((tab) => ({ tab, terminal: `k-${tab}`, program: claude })),
    settings: { zoom: 1 },
    ...state,
  });
  const { default: Tabs } = await loadMod("tc-tabs/main.js"),
    row = new Tabs(),
    ticks = [],
    waits = [];
  const cx = {
    new: (ViewClass, props) => nested(ViewClass, props, cx),
    notify() {},
    stop_propagation() {},
    spawn() {},
    timer: {
      every: (_ms, fn) => ticks.push(fn),
      after: (ms, fn) => {
        const wait = { ms, fn, cancel() {} };
        waits.push(wait);
        return wait;
      },
    },
  };
  row.init(null, cx);
  const draw = () => row.render(cx);
  draw();
  // As narrow as shows two of its tabs.
  const narrow = () => {
    row.rowWidth = 660;
    draw();
    assert.equal(row.strip.whole, 2);
  };
  const at = (x, y = 28, more = {}) => ({
    position: { x, y },
    local_position: { x, y },
    pressed_button: "left",
    click_count: 1,
    bounds: { x, y, width: 28, height: 28 },
    ...more,
  });
  const tab = (id) => find(draw(), `tab-${id}`),
    ran = (name) => host.ran.filter(([command]) => command === name).map(([, args]) => args);
  return {
    row,
    cx,
    waits,
    draw,
    narrow,
    tab,
    ran,
    at,
    bar: () => draw().handlers,
    press: (id, x) => tab(id).handlers["on_mouse_down left"](at(x), cx),
    move: (x, y, more) => draw().handlers.on_window_mouse_move(at(x, y, more), cx),
    drop: () => draw().handlers["on_window_mouse_up left"](at(0), cx),
    // Where each tab is drawn, by how far it is from its own place.
    aside: () =>
      Object.fromEntries(
        findAll(draw(), (n) => /^tab-slot-/.test(n.elementId ?? "")).map((n) => [
          n.elementId.split("-").at(-1),
          style(n, "left"),
        ]),
      ),
    lifted: () => find(draw(), "tab-lifted"),
    settle: () => {
      for (const { fn } of waits.splice(0)) fn(cx);
    },
    tick: () => {
      for (const fn of ticks) fn(cx);
    },
  };
}

test("the first row restores a fresh window once and reports a refused move", async (t) => {
  const bounds = "-1800,80,900,700,0",
    calls = [];
  const log = t.mock.method(console, "log", () => {});
  const { row, cx, tick } = await open({
    window: {},
    localStorage: { "tc.restart.place": `${Date.now()}:${bounds}` },
    exec: async (program, args) => {
      if (program === "powershell.exe") calls.push(args.slice(-2));
      return { code: 1, stdout: "", stderr: "private details" };
    },
  });
  new row.constructor().init(null, cx);
  tick();
  host.state.window.platform = "windows";
  tick();
  tick();
  await new Promise(setImmediate);
  assert.deepEqual(calls, [["restore", bounds]]);
  assert.ok(log.mock.calls.some(({ arguments: [message] }) => /couldn't restore.*window/i.test(message)));
  assert.ok(!log.mock.calls.some(({ arguments: [message] }) => /private details/.test(message)));
});

test("after an update the row has its width from its first draw, so a notice isn't laid over a tab", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const { row, cx } = await open();
  row.rowWidth = 640;
  const next = new row.constructor();
  next.init(null, cx);
  assert.equal(next.rowWidth, 640);
});

test("open and closed names have the whole tab until the × comes", async () => {
  const long = "Verify customer emails before the first checkout of the day",
    other = "Tell the customer how long an order has been waiting to ship",
    r = await open({ names: [long, other, "three"], active: long }),
    said = (id) => nameSeen(r.tab(id)).length,
    ending = (id) => style(find(r.draw(), `ending-${id}`), "opacity"),
    [one, two] = [long, other];
  assert.deepEqual([ending(one), ending(two)], [0, 0]);
  assert.match(nameSeen(r.tab(one)), /…$/);
  const before = said(two);
  r.row.motion.hovering(`tab-${two}`)(true, r.cx);
  assert.deepEqual([said(two) < before, ending(two)], [true, 1]);
  r.row.motion.hovering(`tab-${two}`)(false, r.cx);
  assert.deepEqual([said(two), ending(two)], [before, 0]);
});

test("the × is at the right end of every tab, where a name of a few letters has a little room for it at rest", async () => {
  // The first one's picture is on the page's line, so it has less room for that, and all of it after its name.
  const names = ["first of all", "i", "QA", "web", "Docs", "WWWWWWWWWW", "Orders ready for collection"],
    short = ["i", "QA", "web", "Docs"];
  for (const status of ["idle", "working", "blocked", "done", "waiting"]) {
    const r = await open({ names, active: "QA" }),
      ends = new Set();
    for (const pane of host.state.panes) pane.status = status;
    for (const id of names) {
      const tab = r.tab(id),
        // What's left after the name, past the tab's own end. The font here is a little wider than the row's.
        more = style(tab, "w") - (style(tab, "pl") + 16 + 7 + style(tab, "pr")) - namePx(id, 13);
      // A short name splits the extra 8px for its × evenly around the picture and name.
      const before = short.includes(id) ? 4 : 0;
      assert.equal(style(tab, "pl") - style(tab, "pr"), 1 + before, `${id}, ${status}`);
      // More looks like a tab that's missing (empty-room.yml, 2026-12-31).
      assert.ok(
        short.includes(id) ? more + before >= 5 && more + before <= 13 : Math.abs(more) < 7,
        `${id} has ${more}px over`,
      );
      r.row.motion.hovering(`tab-${id}`)(true, r.cx);
      const over = r.tab(id),
        ending = find(over, `ending-${id}`);
      assert.equal(style(over, "w"), style(tab, "w"));
      assert.equal(style(ending, "opacity"), 1);
      ends.add(`${style(ending, "right")},${style(ending, "top")},${style(find(over, `close-${id}`), "size")}`);
      assert.ok(find(over, `close-${id}`), `${id} has its ×`);
      if (id.length > 2) assert.ok(nameSeen(over), `${id} still shows its start`);
      r.row.motion.hovering(`tab-${id}`)(false, r.cx);
    }
    assert.equal(ends.size, 1, [...ends].join(" and "));
  }
});

test("HQ's tab has no × or room for one while it lives, and a middle press on it says why it stays", async () => {
  const r = await open({ names: ["qa", "hq", "three"], shared: { "tc.tabs.pins": { hq: false } } }),
    said = [];
  host.state.notify = ({ title }) => said.push(title);
  const wide = (id) => style(r.tab(id), "w"),
    before = wide("hq");
  host.state.terminals = [
    { address: "k-hq", state: "live", status: "idle", program: claude, labels: { "tc.agent": "hq" } },
  ];
  assert.ok(before - wide("hq") >= 8, `${before} and ${wide("hq")}`);
  r.row.motion.hovering("tab-hq")(true, r.cx);
  assert.equal(find(r.tab("hq"), "close-hq"), null);
  assert.ok(nameSeen(r.tab("hq")), "its name stays whole");
  r.tab("hq").handlers["on_mouse_down middle"]({}, r.cx);
  r.tab("hq").handlers["on_mouse_up middle"]({}, r.cx);
  assert.deepEqual([r.ran("tab.close"), said], [[], ["HQ stays open"]]);
  host.state.terminals[0].labels = { "tc.agent": "hq-retired" };
  assert.ok(find(r.tab("hq"), "close-hq"), "one that was replaced closes like any other");
  assert.equal(wide("hq"), before);
});

// The pinned tabs as they stand, which of them has its name, and the others.
const standing = (r) => {
  const el = r.draw(),
    pinned = find(el, "pinned-tabs"),
    ids = (at) =>
      at
        ? findAll(at, (n) => /^tab-slot-/.test(n.elementId ?? "")).map((n) => n.elementId.split("-").slice(3).join("-"))
        : [];
  const pins = ids(pinned);
  return {
    pins,
    named: pins.filter((id) => nameSeen(find(pinned, `tab-${id}`))),
    others: ids(el).filter((id) => !pins.includes(id)),
  };
};
const hqIn = (tab) => [
  { address: `k-${tab}`, state: "live", status: "idle", program: claude, labels: { "tc.agent": "hq" } },
];
const PINS = "tc.tabs.pins";

test("HQ is pinned and first until it's unpinned, and a new HQ stands where the last one did", async () => {
  const names = ["one", "two", "hq", "new"],
    r = await open({ names, terminals: hqIn("hq") });
  assert.deepEqual(standing(r), { pins: ["hq"], named: [], others: ["one", "two", "new"] });
  assert.equal(find(r.tab("hq"), "close-hq"), null);
  // Herdr has them in that order too, so the keys that go by number do.
  r.tick();
  assert.deepEqual(r.ran("tab.move"), [{ id: "hq", index: 1 }]);
  r.draw();
  r.tick();
  assert.equal(r.ran("tab.move").length, 1, "asked once, whether or not it did");
  host.state.spaces = spacesOf(["hq", "one", "two", "new"], "one");
  r.draw();
  r.tick();
  assert.deepEqual([host.state.shared[PINS].at, host.state.shared[PINS].nth], ["hq", 0]);
  // Dragged after another pinned one, which is where the next HQ goes.
  host.state.shared[PINS] = { ...host.state.shared[PINS], ids: ["one"] };
  host.state.spaces = spacesOf(["one", "hq", "two", "new"], "two");
  r.draw();
  r.tick();
  host.state.terminals = hqIn("new");
  assert.deepEqual(standing(r).pins, ["one", "new"]);
  assert.deepEqual(standing(r).others, ["hq", "two"]);
  // Unpinned, it stays so for the next one.
  host.state.shared[PINS] = { ...host.state.shared[PINS], hq: false };
  assert.deepEqual(standing(r).pins, ["one"]);
  host.state.terminals = hqIn("two");
  assert.deepEqual(standing(r).pins, ["one"]);
});

test("while Herdr starts and says of no session what it is, HQ stands where it was, and Herdr is told of no move", async () => {
  const r = await open({
    names: ["hq", "b", "one"],
    active: "one",
    shared: { [PINS]: { ids: ["b"], at: "hq", nth: 0 } },
  });
  assert.deepEqual(standing(r).pins, ["hq", "b"]);
  r.tick();
  assert.deepEqual(r.ran("tab.move"), []);
});

test("a pinned tab is its tile, and has its name while it's open", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const shared = { [PINS]: { ids: ["two", "gone"] } },
    r = await open({ shared });
  assert.deepEqual(standing(r), { pins: ["two"], named: [], others: ["one", "three"] });
  assert.equal(style(r.tab("two"), "w"), 28);
  host.state.spaces = spacesOf(NAMES, "two");
  r.draw();
  t.mock.timers.tick(350);
  assert.deepEqual(standing(r).named, ["two"]);
  assert.ok(style(r.tab("two"), "w") > 40);
  assert.equal(find(r.tab("two"), "close-two"), null);
  // It goes with its session.
  host.state.terminals = [{ address: "k-two", state: "exited", program: claude, labels: {} }];
  assert.deepEqual(standing(r).pins, []);
  host.state.terminals = [];
  host.state.spaces = spacesOf(["one", "three"], "one");
  assert.deepEqual(standing(r), { pins: [], named: [], others: ["one", "three"] });
});

test("nothing is dragged in front of the pinned tabs, and they're dragged among themselves", async () => {
  const names = ["a", "b", "one", "two"],
    r = await open({ names, active: "one", shared: { [PINS]: { ids: ["a", "b"] } } });
  const drag = (id, from, to) => {
    r.press(id, from);
    r.move(to);
    r.drop();
    return r.ran("tab.move").at(-1);
  };
  assert.deepEqual(drag("two", 300, -900), { id: "two", index: 3 });
  const other = await open({ names, active: "one", shared: { [PINS]: { ids: ["a", "b"] } } });
  other.press("a", 20);
  other.move(900);
  other.drop();
  assert.deepEqual(other.ran("tab.move"), [{ id: "a", index: 2 }]);
});

test("a tab that's pinned or unpinned shows up at its place, and passes over no other on the way", async () => {
  const r = await open({ active: "two", shared: { [PINS]: { ids: ["one"] } } });
  r.draw();
  for (const [ids, id] of [
    [["one", "three"], "three"],
    [["three"], "one"],
  ]) {
    host.state.shared[PINS] = { ids };
    assert.equal(r.aside()[id], 0);
    r.settle();
  }
});

test("a pinned tab you left gets no wider while the pointer is on the row, also when its name changes", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await open({ active: "two", shared: { [PINS]: { ids: ["one", "two"] } } });
  const wide = () => style(r.tab("two"), "w");
  r.draw();
  const before = wide();
  r.row.strip.hover(true, r.cx);
  host.state.spaces = spacesOf(NAMES, "one").map((space) => ({
    ...space,
    tabs: space.tabs.map((tab) => (tab.id === "two" ? { ...tab, name: "Which invoices fail to export" } : tab)),
  }));
  assert.equal(wide(), before);
  r.row.strip.hover(false, r.cx);
  r.draw();
  t.mock.timers.tick(350);
  assert.equal(wide(), 28);
});

test("no key or middle press closes a pinned tab, and it says why", async () => {
  const r = await open({ active: "two", shared: { [PINS]: { ids: ["two"] } } }),
    said = [],
    { closeHere } = await loadMod("../shared/close-tab.js");
  host.state.notify = ({ title }) => said.push(title);
  r.tab("two").handlers["on_mouse_down middle"]({}, r.cx);
  r.tab("two").handlers["on_mouse_up middle"]({}, r.cx);
  closeHere("tab.close");
  assert.deepEqual([r.ran("tab.close"), said.length, /is pinned$/.test(said[0])], [[], 2, true]);
});

test("a tab that comes where HQ's was keeps its own width, since no × was under the pointer there", async () => {
  const r = await open({ names: ["hq", "three", "four"] });
  host.state.terminals = [
    { address: "k-hq", state: "live", status: "idle", program: claude, labels: { "tc.agent": "hq" } },
  ];
  const own = style(r.tab("three"), "w");
  r.bar().on_hover(true, r.cx);
  r.row.motion.hovering("tab-hq")(true, r.cx);
  r.tab("hq");
  host.state.spaces = spacesOf(["three", "four"], "three");
  assert.equal(style(r.tab("three"), "w"), own);
});

test("around a mark on a tab's picture is the color that tab has", async () => {
  const { seenOver } = await loadMod("../shared/look.js"),
    r = await open({ names: ["one", "two", "three"], active: "one" }),
    was = host.state.theme;
  const colors = { background: "#111111", foreground: "#eeeeee", chrome: "#080808" };
  host.state.theme = new Proxy(theme(), {
    get: (its, name) => colors[name] ?? (typeof its[name] === "string" ? "#446688" : its[name]),
  });
  for (const [i, status] of ["working", "working", "blocked"].entries()) host.state.panes[i].status = status;
  for (const id of ["one", "two", "three"]) {
    const tab = r.tab(id),
      [ring] = findAll(tab, (n) => style(n, "p") === 1 && style(n, "bg"));
    assert.equal(Boolean(style(tab, "bg")), id === "one");
    assert.equal(
      style(ring, "bg"),
      id === "one" ? seenOver(colors.background, style(tab, "bg")) : colors.background,
      id,
    );
  }
  host.state.theme = was;
});

test("in a crowded row no tab is wider than what it says, and the row ends with the last whole one", async () => {
  const names = ["shop", "HQ", "Nav flicker", "Git tags", "Sort orders by date", "Late orders", "Refund the charge"],
    r = await open({ names, active: "shop" }),
    own = names.map((id) => style(r.tab(id), "w"));
  for (let wide = 620; wide < 1000; wide += 20) {
    r.row.rowWidth = wide;
    r.draw();
    if (r.row.strip.fits) continue;
    const now = names.map((id) => style(r.tab(id), "w"));
    assert.ok(
      now.every((px, i) => px <= own[i]),
      `${wide}: ${now} of ${own}`,
    );
    assert.equal(
      r.row.strip.shown,
      now.slice(0, r.row.strip.whole).reduce((sum, px) => sum + px + 4, 0),
    );
    assert.equal(r.row.drag.view(9999).end, r.row.strip.shown, "which a dragged tab stays inside");
  }
});

test("a name that's whole at rest only fades under the pointer, also beside one that starts the same", async () => {
  let fades = 0;
  for (let long = 8; long < 60; long++) {
    const [one, two] = ["one", "two"].map(
        (end) => `${"Fix checkout totals for a cart that is empty at the end".slice(0, long)} ${end}`,
      ),
      r = await open({ names: [one, two, "three"], active: "three" });
    if (nameSeen(r.tab(two)) !== two) continue;
    r.row.motion.hovering(`tab-${two}`)(true, r.cx);
    const over = nameSeen(r.tab(two));
    assert.ok(two.startsWith(over), over);
    fades += over !== two;
  }
  assert.ok(fades, "one was cut there");
});

test("a tab's tooltip comes exactly when its name is cut as it's drawn then, and a tab says its whole name", async () => {
  const names = [
      "Changes panel: the diff bugs a",
      "Notes on the row over a doc",
      "a third that is far too long to be whole at any width",
    ],
    r = await open({ names, active: names[1] });
  host.state.panes = [];
  for (const over of [false, true])
    for (const name of names) {
      if (over) r.row.motion.hovering(`tab-${name}`)(true, r.cx);
      const tab = r.tab(name),
        whole = nameSeen(tab).includes(name);
      assert.equal(Boolean(tab.tipLayer), !whole, `${name}, ${over ? "under the pointer" : "at rest"}`);
      assert.equal(style(tab, "accessibility_label"), name);
    }
});

test("a dragged tab shows where it lands before the drop, and lands there", async () => {
  const r = await open({ names: ["one", "a longer one", "three"] }),
    takes = (id) => style(r.tab(id), "w") + 4;
  r.press("one", 50);
  r.move(52);
  assert.equal(r.lifted(), null, "a shaky click isn't a drag");
  r.move(190);
  assert.equal(style(r.lifted(), "left"), 140, "it follows the pointer");
  assert.ok(takes("a longer one") > takes("one"));
  assert.deepEqual(
    r.aside(),
    { one: takes("a longer one"), "a longer one": -takes("one"), three: 0 },
    "and the next one is out of its way, by how wide the dragged one is",
  );
  assert.deepEqual(r.ran("tab.move"), []);
  r.drop();
  assert.deepEqual(r.ran("tab.move"), [{ id: "one", index: 2 }]);
});

test("let go well below the row, or where it was, it moves nothing", async (t) => {
  const was = globalThis.window;
  t.after(() => (globalThis.window = was));
  globalThis.window = { ...was, viewport_size: () => ({ width: 1920, height: 1000 }) };
  const r = await open();
  r.press("one", 50);
  r.move(250);
  r.move(250, 300);
  offRow().shows = true; // As the popup that has it from there on says in its first draw.
  r.row.drag.emptied(r.cx);
  assert.deepEqual(r.aside(), { one: 0, two: 0, three: 0 });
  r.drop();
  r.press("two", 150);
  r.move(170);
  r.drop();
  assert.deepEqual(r.ran("tab.move"), []);
});

test("a drag ends when the button was let go outside the window, and when its tab closes", async () => {
  const r = await open();
  r.press("one", 50);
  r.move(150);
  r.move(160, 28, { pressed_button: null });
  assert.equal(r.lifted(), null);
  r.press("one", 50);
  r.move(150);
  host.state.spaces = spacesOf(["two", "three"], "two");
  assert.equal(r.lifted(), null);
  r.drop();
  assert.deepEqual(r.ran("tab.move"), []);
});

test("two quick presses on one tab rename it, and the second of two on a × doesn't rename the next", async () => {
  const r = await open(),
    down = (id, click_count) => r.tab(id).handlers["on_mouse_down left"](r.at(150, 28, { click_count }), r.cx);
  const asked = () => r.ran("openOverlay").map(({ props }) => props.command);
  down("two", 1);
  down("two", 2);
  assert.deepEqual(asked(), [{ name: "tab.rename", args: { id: "two" } }]);
  r.row.down(r.cx);
  down("two", 2);
  down("three", 2);
  assert.equal(asked().length, 1);
});

test("opening the rename box or the tab menu lets go of the × even with no pointer-leave event", async () => {
  for (const menu of [false, true]) {
    const r = await open();
    r.bar().on_hover(true, r.cx);
    r.row.motion.hovering("tab-one")(true, r.cx);
    const tab = r.tab("one");
    assert.equal(style(find(tab, "ending-one"), "opacity"), 1);
    if (menu) tab.handlers["on_mouse_down right"](r.at(50), r.cx);
    else {
      r.press("one", 50);
      r.drop();
      r.settle();
      tab.handlers["on_mouse_down left"](r.at(50, 28, { click_count: 2 }), r.cx);
    }
    assert.equal(style(find(r.tab("one"), "ending-one"), "opacity"), 0);
    assert.equal(r.row.strip.over, false);
    // A move on the same tab after Escape, without another enter from Herdr.
    r.tab("one").handlers.on_mouse_move?.(r.at(52), r.cx);
    r.move(52);
    assert.equal(style(find(r.tab("one"), "ending-one"), "opacity"), 1);
    assert.equal(r.row.strip.over, true);
  }
});

// Every tab is at its place, as it is a moment after one came or went.
const home = (r) => {
  r.draw();
  const { slides } = r.row.drag;
  if (slides) Object.assign(slides, { home: true, at: 0 });
};

test("a click opens a tab when it's let go on it, and a drag opens none", async () => {
  const r = await open();
  r.press("two", 150);
  r.tab("two").handlers["on_mouse_up left"](r.at(150), r.cx);
  r.drop();
  r.settle();
  assert.deepEqual(r.ran("tab.select"), [{ id: "two" }]);
  // Herdr tells the row before the tab.
  r.press("three", 250);
  r.drop();
  r.tab("three").handlers["on_mouse_up left"](r.at(250), r.cx);
  r.settle();
  assert.deepEqual(r.ran("tab.select"), [{ id: "two" }, { id: "three" }]);
  r.press("three", 250);
  r.drop();
  r.settle();
  r.tab("three").handlers["on_mouse_up left"](r.at(250), r.cx);
  assert.equal(r.ran("tab.select").length, 2, "let go somewhere else");
  for (const first of ["drop", "tab"]) {
    r.press("three", 250);
    r.move(120);
    if (first === "drop") r.drop();
    r.tab("three").handlers["on_mouse_up left"](r.at(120), r.cx);
    r.drop();
    r.settle();
    r.settle();
  }
  assert.equal(r.ran("tab.select").length, 2);
});

test("a session alone in its tab says where it works beside the tabs, which gives way to them, and a split's strips say it instead", async () => {
  const at = { cwd: "/code/api", branch: "nav" },
    pane = { tab: "one", pane: "p1", terminal: "k-one", program: claude, ...at },
    { row, draw } = await open({ names: ["one"], panes: [pane] }),
    says = () => {
      const where = find(draw(), "where");
      return where && text(where);
    };
  row.rowWidth = 1400;
  assert.equal(says(), "api\u00a0\u00a0nav");
  // Its letters stand on the line those of Files and Changes stand on, which takes one pixel of the screen whatever the zoom.
  const lift = (zoom) => {
    host.state.settings = { ...host.state.settings, zoom };
    row.rowWidth = 1400 * zoom;
    return style(find(draw(), "where"), "top");
  };
  assert.deepEqual([lift(2), lift(1)], [0.5, 1]);
  // A right click on it and its button open the same menu.
  find(draw(), "more").handlers["on_mouse_down left"](
    { bounds: { x: 900, y: 10, width: 28, height: 28 } },
    { stop_propagation() {} },
  );
  find(draw(), "more").handlers.on_click({}, {});
  assert.deepEqual(host.ran.at(-1)[1].props.target, { pane: "p1" });
  row.motion.over.add("more");
  find(draw(), "more").handlers.on_click({}, {});
  assert.ok(!row.motion.has("more"), "it isn't left lit under its own menu");
  const order = [];
  for (let wide = 1400; wide > 300; wide -= 5) {
    row.rowWidth = wide;
    const now = [says() ?? "", Boolean(find(draw(), "more")), Boolean(find(draw(), "panel-files"))].join();
    if (order.at(-1) !== now) order.push(now);
  }
  assert.deepEqual(
    order.slice(0, 4),
    ["api\u00a0\u00a0nav,true,true", "nav,true,true", ",true,true", ",false,true"],
    "all of it goes before Files does",
  );
  row.rowWidth = 1400;
  addNotice({ level: "error", title: "Couldn't send", body: "It stopped answering" });
  assert.equal(says(), "api\u00a0\u00a0nav", "there's room for a notice too, which can be there for long");
  row.rowWidth = 722;
  assert.deepEqual([says(), Boolean(find(draw(), "more"))], [null, true], "only its words give way to a notice");
  row.rowWidth = 1400;
  dropNotice(notices()[0].id);
  host.state.panes = [pane, { ...pane, pane: "p2", terminal: "k2" }];
  assert.ok(!find(draw(), "strap"));
});

test("with one space, whose list isn't in the sidebar, the open tab still says where it works beside many tabs, which keep their width", async () => {
  const names = Array.from({ length: 10 }, (_, i) => `tab ${i} of the ten`),
    panes = names.map((tab) => ({
      tab,
      pane: tab,
      terminal: `k-${tab}`,
      program: claude,
      cwd: "/code/api",
      branch: "main",
    })),
    { row, draw } = await open({ names, active: names[0], panes }),
    look = () => {
      const where = find(draw(), "where");
      return [where && text(where), row.strip.whole, row.strip.shown];
    };
  row.rowWidth = 1440;
  const [says, whole, shown] = look();
  assert.equal(says, "api\u00a0\u00a0main");
  assert.ok(whole >= 5, `${whole} tabs`);
  host.state.panes = panes.map((pane) => ({
    ...pane,
    branch: "a-much-longer-name-for-a-branch",
    cwd: "/code/billing",
  }));
  const [cut, ...same] = look();
  assert.equal(cut, "a-much-longer-name-for-a-branch", "cut where it ends, with all of it in its tooltip");
  assert.ok(style(find(draw(), "where-cut"), "max_w") > 60);
  assert.deepEqual(same, [whole, shown], "a longer name moves no tab");
  host.state.panes = panes.map((pane) => ({ ...pane, branch: "tommyxchow/test-branch-two" }));
  assert.equal(look()[0], "test-branch-two", "what tells one from another comes before who it's by");
  host.state.panes = [...panes, { ...panes[0], pane: "p2", terminal: "k2" }];
  assert.deepEqual(look(), [null, whole, shown], "nor does a split");
  host.state.panes = panes;
  for (let wide = 1440; wide > 300; wide -= 20) {
    row.rowWidth = wide;
    const [, now] = look();
    assert.ok(now >= 3 || !find(draw(), "where"), `the tabs come first at ${wide}`);
  }
  row.rowWidth = 1440;
  host.state.spaces = [...host.state.spaces, { id: "s2", tabs: [] }];
  assert.equal(look()[0], null, "with two the sidebar lists them, and the tabs have the room");
});
// Closing one after another with the pointer where the × was needs the next one to come under it.
test("a tab is as wide as its name, its mark and its ×, and none changes while the pointer is on the row", async () => {
  const long = "a name that is far too long for any tab in the row even on the widest window",
    names = [
      "FAQ",
      long,
      "Delivery dates",
      "Refund the double charge",
      "Checkout totals wrong",
      "Late orders",
      "Invoices",
    ],
    r = await open({ names, active: "FAQ" }),
    onTheWay = () => (r.draw(), r.row.drag.ids.map((id) => style(r.tab(id), "w"))),
    widths = () => (home(r), onTheWay()),
    left = (n) => {
      host.state.spaces = spacesOf(names.slice(0, n), "FAQ");
      return widths();
    },
    over = (on) => r.bar().on_hover(on, r.cx);
  const own = widths();
  assert.ok(own[0] < 100, `${own[0]}`);
  assert.equal(own[1], TAB_MOST);
  assert.ok(own[0] < own[2] && own[2] < own[3]);
  r.row.motion.hovering("tab-Delivery dates")(true, r.cx);
  assert.deepEqual(widths(), own, "its × came");
  r.row.motion.over.clear();
  host.state.spaces = spacesOf(names, "Delivery dates");
  assert.deepEqual(widths(), own, "another is open");
  left(7);
  r.row.rowWidth = 1480;
  const tight = widths();
  assert.deepEqual([tight[0], tight[2], tight[1] < TAB_MOST], [own[0], own[2], true], "the widest gives way first");
  assert.equal(r.row.strip.fits, true);
  over(true);
  for (const n of [6, 5, 4]) assert.deepEqual(left(n), tight.slice(0, n));
  assert.deepEqual(left(5).slice(0, 4), tight.slice(0, 4), "one that opens where there's room moves none either");
  over(false);
  assert.deepEqual(widths(), own.slice(0, 5));
  // Not in the middle of a drag either, which goes a little under the row: the dragged one would jump off the pointer.
  left(7);
  over(true);
  left(5);
  r.press("Delivery dates", 350);
  r.move(420);
  const held = widths();
  over(false);
  assert.deepEqual(widths(), held);
  r.drop();
  for (const { ms, fn } of [...r.waits]) if (ms === 100) fn(r.cx);
  assert.deepEqual(widths().toSorted(), own.slice(0, 5).toSorted());
  // As two come, each starts out as wide as it was, and side by side with the next.
  const were = left(5);
  host.state.spaces = spacesOf(names, "FAQ");
  assert.deepEqual(onTheWay().slice(0, 5), were);
  assert.notDeepEqual(widths().slice(0, 5), were);
  // In a row that goes sideways too, until they'd all fit.
  over(false);
  r.row.rowWidth = 800;
  const some = widths();
  assert.equal(r.row.strip.fits, false);
  over(true);
  for (const n of [6, 5, 4, 3]) assert.deepEqual(left(n), some.slice(0, n));
  r.row.rowWidth = 1600;
  assert.deepEqual(widths(), own.slice(0, 3), "a window made wider");
});

test("an agent's tab has its picture and its session's name, not its animal's, with no room left for that", async () => {
  const wide = async (animals, more = {}) => {
    const { tab } = await open({ names: ["one", "two"], shared: { "tc.side.animals": animals }, ...more });
    return [text(tab("one")), style(tab("one"), "w")];
  };
  // One that just opened has no title yet, and its name is long enough to reach under the ×.
  const fresh = {
    panes: [{ tab: "one", terminal: "k-one", program: claude }],
    spaces: spacesOf(["one", "two"], "one"),
  };
  for (const tab of fresh.spaces[0].tabs) tab.named = false;
  const [says, px] = await wide({ "k-one": "wolf" }, fresh);
  assert.equal(says, "New session");
  assert.deepEqual([says, px], await wide({}, fresh));
  assert.deepEqual(await wide({ "k-one": "wolf" }), await wide({}));
});

test("a session that just opened has the room of its first name at once", async (t) => {
  let now = 1e6;
  t.mock.method(Date, "now", () => now);
  const spaces = spacesOf(["one", "two"], "one");
  for (const tab of spaces[0].tabs) tab.named = false;
  const pane = { tab: "one", terminal: "k-one", cwd: "C:/a-long-folder-for-the-shop" },
    r = await open({ spaces, panes: [{ ...pane, program: { name: "pwsh", shell: true } }] }),
    px = () => (r.draw(), style(r.tab("one"), "w"));
  const shell = px();
  now += 900;
  host.state.panes = [{ ...pane, program: claude }];
  const first = px();
  assert.equal(text(r.tab("one")), "New session");
  assert.ok(first < shell - 20, `${first} after ${shell}`);
  now += 5000;
  assert.equal(px(), first);
});

test("the open tab keeps its × and its place in the tab as its name gets longer, and one after another closes under the same spot", async () => {
  const r = await open({ names: ["zsh", "two"], active: "zsh" }),
    look = () => {
      const tab = r.tab("zsh");
      return [style(tab, "w"), style(tab, "pl"), Boolean(find(tab, "close-zsh"))];
    },
    was = look();
  assert.equal(was[2], true);
  r.bar().on_hover(true, r.cx);
  host.state.spaces = spacesOf(["zsh", "two"], "zsh").map((space) => ({
    ...space,
    tabs: space.tabs.map((tab) => (tab.id === "zsh" ? { ...tab, name: "Checkout totals are wrong" } : tab)),
  }));
  assert.deepEqual(look(), was);
  const names = ["Checkout totals wrong", "FAQ", "Late orders"],
    row = await open({ names, active: "FAQ" }),
    ends = (id) => (home(row), style(row.tab(id), "w"));
  const first = ends(names[0]);
  assert.ok(ends("FAQ") < first);
  row.bar().on_hover(true, row.cx);
  host.state.spaces = spacesOf(names.slice(1), "FAQ");
  assert.equal(ends("FAQ"), first);
});

test("the open tab is as tall as its neighbors and stays clear of the pane", async () => {
  const r = await open(),
    tall = (id) => style(r.tab(id), "h");
  assert.equal(tall("one"), tall("two"));
  assert.equal(findAll(r.tab("one"), (n) => style(n, "border_1") && style(n, "inset_0")).length, 0);
  assert.ok((36 - tall("one")) / 2 >= 3);
});

test("what's in the round top of the page's sheet is as round as it: a tab, its ×, Files and Changes, lit, open, pressed or with the keyboard", async () => {
  const layout = (open) => ({
    id: "root",
    children: [{ id: "panel", hidden: !open, children: [{ id: "panel-body", active: open, children: [] }] }],
  });
  const r = await open({ names: ["Delivery dates", "two"], active: "Delivery dates", layout: layout("changes") });
  r.row.rowWidth = 1600;
  const cornersOf = (id) => [find(r.draw(), id), find(r.draw(), `${id}-lit`)].map((el) => el && style(el, "rounded"));
  const round = 8,
    cross = 5;
  for (const id of ["tab-Delivery dates", "panel-files", "panel-changes"])
    assert.deepEqual(cornersOf(id), [round, round], id);
  assert.equal(cornersOf("panel-files-stop")[0], round);
  assert.deepEqual(cornersOf("close-Delivery dates"), [cross, cross]);
});

test("the first tab stands 5px into the page's sheet", async () => {
  const at = (r) => {
    const row = r.draw(),
      over = (id) => findAll(row, (n) => find(n, id) && n.elementId !== id && style(n, "px") !== undefined),
      clip = findAll(row, (n) => find(n, "tab-strip") && style(n, "overflow_hidden")).at(-1);
    return (
      style(find(row, "sheet-tab-row"), "pl") +
      (style(clip, "ml") ?? 0) +
      style(clip, "px") +
      style(over("tab-one").at(-1), "px")
    );
  };
  for (const rowWidth of [1400, 130]) {
    const r = await open();
    r.row.rowWidth = rowWidth;
    assert.equal(at(r), 5, `in a row of ${rowWidth}`);
  }
  const r = await open();
  host.state.layout = { id: "root", children: [{ id: "sidebar", hidden: true, size: { px: 268 } }] };
  assert.ok(at(r) >= 9, "after the button that brings the sidebar back it keeps its room");
});

test("the first tab's picture, the button that brings the sidebar back and the window's × are on the page's lines, by what's drawn", async () => {
  const { LINE, blankLeft, blankRight } = await loadMod("../shared/ink.js"),
    { FRAME } = await loadMod("../shared/folded.js"),
    sidebar = (hidden) => ({ id: "root", children: [{ id: "sidebar", hidden, size: { px: 268 } }] });
  for (const active of ["web", "two"]) {
    const r = await open({ names: ["web", "two", "three"], active }),
      edge = FRAME;
    r.row.rowWidth = 1400;
    Object.assign(host.state, {
      layout: sidebar(false),
      window: { platform: "windows", titlebar: "none", buttons: true, visible: true, maximized: false },
    });
    const row = r.draw(),
      clip = findAll(row, (n) => find(n, "tab-strip") && style(n, "overflow_hidden")).at(-1),
      first = r.tab("web");
    // 2 is what each tab has on both its sides.
    assert.equal(style(clip, "ml") + style(clip, "px") + 2 + style(first, "pl"), LINE, `${active} open`);
    const cross = style(find(row, "close-window"), "size"),
      after = style(find(row, "sheet-tab-row"), "pr") - edge;
    assert.equal(after + (cross - 16) / 2 + blankRight("x.svg", 16), LINE);
    host.state.layout = sidebar(true);
    const before = style(find(r.draw(), "sheet-tab-row"), "pl") - edge;
    assert.equal(before + (28 - 14) / 2 + blankLeft("sidebar.svg"), LINE);
  }
});

test("the open tab has the fill of the page you're on beside it, and one being dragged hides what it passes over", async () => {
  const r = await open(),
    was = host.state.theme ?? theme(),
    [background, foreground] = ["#0a0a0a", "#eeeeee"];
  host.state.theme = new Proxy(was, { get: (_t, name) => ({ background, foreground })[name] ?? was[name] });
  assert.equal(style(r.tab("one"), "bg"), lookOf(dress(host.state.theme)).here);
  r.press("one", 50);
  r.move(250);
  assert.equal(findAll(r.lifted(), (n) => style(n, "bg") !== undefined).map((n) => style(n, "bg"))[0], background);
  host.state.theme = was;
});

test("the middle button closes the tab it was pressed and let go on", async () => {
  const r = await open(),
    middle = (id, way) => r.tab(id).handlers[`on_mouse_${way} middle`](r.at(150), r.cx);
  host.state.terminals = NAMES.map((tab) => ({ address: `k-${tab}`, state: "live", program: { shell: true } }));
  middle("two", "down");
  middle("three", "up");
  assert.deepEqual(r.ran("tab.close"), [], "slid off it");
  middle("two", "down");
  r.draw().handlers["on_window_mouse_up middle"](r.at(900, 500), r.cx);
  r.settle();
  middle("two", "up");
  assert.deepEqual(r.ran("tab.close"), [], "let go in the terminal, and the next press began there");
  middle("two", "down");
  middle("two", "up");
  assert.deepEqual(r.ran("tab.close"), [{ id: "two" }]);
});

test("the ×, the middle button and the list of hidden tabs ask before they end an agent at work", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await open(),
    working = (id) => {
      host.state.panes = [
        { pane: "p", tab: id, terminal: "k", status: "working", program: { name: "Claude Code", agent: true } },
      ];
    },
    asked = () => r.ran("openOverlay").map(({ props }) => [props.close, props.id]);
  working("two");
  r.settle();
  r.tab("two").handlers["on_mouse_down middle"](r.at(150), r.cx);
  r.tab("two").handlers["on_mouse_up middle"](r.at(150), r.cx);
  working("one");
  r.settle();
  r.row.motion.hovering("tab-one")(true, r.cx);
  const close = find(r.draw(), "close-one").handlers;
  t.mock.timers.tick(200);
  close["on_mouse_down left"](r.at(150), r.cx);
  close.on_click({}, r.cx);
  assert.deepEqual(
    [asked(), r.ran("tab.close")],
    [
      [
        ["tab", "two"],
        ["tab", "one"],
      ],
      [],
    ],
  );
});

test("a closed tab goes where it stood, out of reach, as the next one comes over it", async () => {
  const r = await open({ active: "three" }),
    gone = () => find(r.draw(), "gone-two"),
    box = () => findAll(r.draw(), (n) => /^tab-gone-/.test(n.elementId ?? ""))[0],
    close = (id) => {
      const left = host.state.spaces[0].tabs.filter((tab) => tab.id !== id);
      host.state.spaces = [{ ...host.state.spaces[0], tabs: left }];
    };
  const before = Object.fromEntries(NAMES.map((id) => [id, r.row.drag.drawnAt.get(id)])),
    wide = r.row.drag.widths.get("two");
  close("two");
  assert.deepEqual([style(box(), "left"), style(box(), "w"), style(box(), "opacity")], [before.two, wide, 1]);
  assert.ok(text(gone()).includes("two"));
  // Nothing in it hears a press, and it's under the tab that comes.
  const heard = findAll(box(), (n) => Object.keys(n.handlers ?? {}).length > 0);
  assert.deepEqual(heard, []);
  r.settle();
  assert.deepEqual([style(box(), "w"), style(box(), "opacity")], [0, 0]);
  r.row.drag.slides.at -= 1000;
  assert.equal(gone(), null, "nothing of it stays");
  // The last one in the row too, which moves none of the others.
  close("three");
  assert.ok(find(r.draw(), "gone-three"));
});

test("a tab that only went to another space or off the row doesn't go out as a closed one does", async () => {
  const r = await open({ active: "three" }),
    [space] = host.state.spaces,
    two = space.tabs[1];
  host.state.spaces = [
    { ...space, tabs: [space.tabs[0], space.tabs[2]] },
    { id: "other", active: false, tabs: [two] },
  ];
  assert.equal(find(r.draw(), "gone-two"), null);
  // Nor one of the space you left.
  host.state.spaces = [{ id: "new", active: true, tabs: [space.tabs[0]] }];
  assert.equal(find(r.draw(), "gone-three"), null);
});

test("two quick presses on a mark open its tab and don't close it, even when the first took the mark away", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  for (const after of ["blocked", null]) {
    const r = await open(),
      shut = (id, click_count) => {
        const el = find(r.tab(id), `close-${id}`).handlers;
        el["on_mouse_down left"](r.at(150, 28, { click_count }), r.cx);
        el.on_click({}, r.cx);
      };
    host.state.panes[1].status = after ?? "done";
    host.state.terminals = host.state.panes.map(({ terminal }) => ({ address: terminal, state: "live", turn: 1 }));
    r.row.motion.hovering("tab-two")(true, r.cx);
    r.press("two", 150);
    t.mock.timers.tick(200);
    host.state.spaces = spacesOf(NAMES, "two");
    host.state.panes[1].status = after;
    shut("two", 2);
    shut("two", 3);
    const asked = () => r.ran("openOverlay").map((spec) => spec.props);
    assert.deepEqual([r.ran("tab.close"), asked()], [[], []], String(after));
    shut("two", 1);
    assert.deepEqual([r.ran("tab.close"), asked().map(({ close, id }) => [close, id])], [[], [["tab", "two"]]]);
  }
});

test("a press before 200ms goes to the tab, then each replacement shows its own × under a still pointer", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await open({ names: [...NAMES, "last"] });
  for (const pane of host.state.panes) Object.assign(pane, { terminal: undefined, program: undefined, mod: "tc-docs" });
  r.bar().on_hover(true, r.cx);
  r.row.motion.hovering("tab-one")(true, r.cx);
  NAMES.forEach((id, i) => {
    host.state.spaces = spacesOf([...NAMES.slice(i), "last"], id);
    const el = find(r.tab(id), `close-${id}`).handlers;
    assert.equal(style(find(r.tab(id), `ending-${id}`), "opacity"), 1);
    t.mock.timers.tick(199);
    if (!i) {
      let stopped = false;
      el["on_mouse_down left"](r.at(150), { ...r.cx, stop_propagation: () => (stopped = true) });
      t.mock.timers.tick(1);
      el.on_click({}, r.cx);
      assert.deepEqual([stopped, r.ran("tab.close")], [false, []]);
    } else t.mock.timers.tick(1);
    el["on_mouse_down left"](r.at(150, 28, { click_count: i + 1 }), r.cx);
    el.on_click({}, r.cx);
  });
  assert.deepEqual(
    r.ran("tab.close"),
    NAMES.map((id) => ({ id })),
  );
});

test("the tab follows the name's measured width when the app font draws wider", async () => {
  const r = await open();
  const before = style(r.tab("one"), "w");
  const probe = find(r.draw(), "measure-one");
  assert.ok(probe);
  probe.handlers.on_size_change({ width: 92 }, r.cx);
  assert.ok(style(r.tab("one"), "w") >= before + 45);
  assert.equal(nameSeen(r.tab("one")), "one");
  assert.equal(Boolean(find(r.draw(), "measure-one")), false, "don't lay out a second copy on every draw");
  host.state.theme = new Proxy(theme(), {
    get: (base, key) => (key === "typography" ? { sans: "Wide Sans" } : base[key]),
  });
  assert.ok(find(r.draw(), "measure-one"), "a new app font gets a new measurement");
});

test("a wider font gives the name more room", async () => {
  const r = await open({ shared: { "tc.side.animals": { "k-one": "wolf" } } }),
    width = () => style(r.tab("one"), "w");
  const before = width();
  find(r.draw(), "measure-one").handlers.on_size_change({ width: 46 }, r.cx);
  assert.ok(width() > before + 10);
});

test("a closed tab taking a tiny tab's place keeps its picture clear of the ×", async () => {
  const long = "WW shipment history",
    names = ["one", "i", long],
    r = await open({ names });
  host.state.panes[1].program = { icon: "shell.svg", shell: true };
  const before = style(r.tab("i"), "w");
  r.bar().on_hover(true, r.cx);
  r.row.motion.hovering("tab-i")(true, r.cx);
  assert.equal(style(find(r.tab("i"), "ending-i"), "opacity"), 1);
  host.state.spaces = spacesOf(["one", long], "one");
  home(r);
  const next = r.tab(long);
  assert.equal(style(next, "w"), before);
  assert.ok(find(next, `close-${long}`));
  const [start, size, right] = [style(next, "pl"), 16, style(find(next, `ending-${long}`), "right")];
  assert.ok(start + size + 2 <= before - right - style(find(next, `close-${long}`), "size"), `${before}`);
  assert.equal(findAll(next, (n) => n.arg === claude.icon).length, 1);
});

test("a short tab that comes where a shorter one closed under the pointer has its × there too", async () => {
  for (const [gone, next] of [
    ["web", "Docs"],
    ["web", "tests"],
    ["QA", "Home"],
  ]) {
    const r = await open({ names: ["one", gone, next] }),
      before = style(r.tab(gone), "w");
    r.bar().on_hover(true, r.cx);
    r.row.motion.hovering(`tab-${gone}`)(true, r.cx);
    r.tab(gone);
    host.state.spaces = spacesOf(["one", next], "one");
    home(r);
    const tab = r.tab(next);
    assert.deepEqual([style(tab, "w"), style(find(tab, `ending-${next}`), "opacity")], [before, 1], `${gone}, ${next}`);
  }
});

test("even on an open tab the × can't reach over the picture", async () => {
  const r = await open();
  r.row.motion.hovering("tab-one")(true, r.cx);
  const room = r.row.roomFor(
    { id: "one" },
    { icon: "shell.svg", name: "A long tab title" },
    { open: true, squeeze: true, wide: 36 },
  );
  assert.equal(room.cross, false);
});

test("leaving a tab resets the 200ms even when the pointer returns to the very same ×", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await open();
  const hover = (over) => {
    r.row.motion.hovering("tab-two")(over, r.cx);
    return find(r.tab("two"), "close-two").handlers;
  };
  hover(true);
  t.mock.timers.tick(1000);
  hover(false);
  const cross = hover(true);
  cross["on_mouse_down left"](r.at(150), r.cx);
  cross.on_click({}, r.cx);
  assert.deepEqual([r.ran("tab.close"), r.ran("openOverlay")], [[], []]);
});

test("while the × looks whether there's anything to lose it says so, and its tab still gives its name back", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const name = "Check stock before checkout",
    r = await open({ names: [name, "two"], active: name });
  const program = { name: "Claude Code", key: "claude", agent: true };
  for (const pane of host.state.panes) Object.assign(pane, { status: "idle", program });
  // One never asked anything can be empty.
  host.state.terminals = host.state.panes.map((pane) => ({ address: pane.terminal, state: "live", turn: 0, program }));
  const hover = r.row.motion.hovering(`tab-${name}`);
  hover(true, r.cx);
  r.draw();
  t.mock.timers.tick(200);
  const slots = () => findAll(r.draw(), (n) => /^tab-slot-/.test(n.elementId ?? "")).map((n) => style(n, "left")),
    at = slots();
  const press = find(r.tab(name), `close-${name}`).handlers;
  press["on_mouse_down left"](r.at(150), r.cx);
  press.on_click({}, r.cx);
  const tip = () => findAll(find(r.tab(name), `close-${name}`).tipLayer, (n) => n.kind === "popup").map(text);
  assert.deepEqual([tip(), r.ran("openOverlay"), r.ran("tab.close")], [["Checking…"], [], []]);
  assert.deepEqual(slots(), at, "and nothing in the row moves");
  hover(false, r.cx);
  assert.equal(nameSeen(r.tab(name)), name);
});

test("the × of a tab with a session asks right under itself, once, and nothing in the row moves for it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const r = await open(),
    slots = () => findAll(r.draw(), (n) => /^tab-slot-/.test(n.elementId ?? "")).map((n) => style(n, "left")),
    names = () => NAMES.map((id) => text(r.tab(id)));
  for (const pane of host.state.panes) pane.status = "done";
  host.state.terminals = host.state.panes.map(({ terminal }) => ({ address: terminal, state: "live", turn: 1 }));
  r.row.motion.hovering("tab-one")(true, r.cx);
  r.draw();
  t.mock.timers.tick(200);
  const [at, said] = [slots(), names()],
    el = find(r.tab("one"), "close-one").handlers;
  const hidden = t.mock.method(r.row.cards, "hide");
  el["on_mouse_down left"]({ ...r.at(150), bounds: { x: 540, y: 17, width: 22, height: 22 } }, r.cx);
  el.on_click({}, r.cx);
  assert.deepEqual([slots(), names(), r.ran("tab.close")], [at, said, []]);
  const [spec, ...more] = r.ran("openOverlay");
  assert.deepEqual([spec.mod, spec.kind, more], ["tc-ask", "popup", []]);
  assert.deepEqual([spec.props.close, spec.props.id, spec.props.under], ["tab", "one", true]);
  assert.equal(spec.at.y + spec.props.shade.top, 17 + 22 + 8, "clear of the row's own edge");
  assert.equal(rightOf(spec), 540 + 22 + style(find(r.tab("one"), "ending-one"), "right"), "on the tab's right edge");
  assert.equal(hidden.mock.callCount(), 1, "the tab's card would lie over it and take the press on Close");
  // The question says when it's up and when it goes, whichever way that is.
  const crosses = () => ["one", "two"].map((id) => style(find(r.tab(id), `ending-${id}`), "opacity"));
  asking("one");
  assert.deepEqual(
    [crosses(), slots(), names()],
    [[1, 0], at, said],
    "the tab it's about stays lit, and only that one",
  );
  asking(null);
  assert.deepEqual(crosses(), [0, 0]);
});

// Where what a popup draws ends at the right, in the window.
const rightOf = ({ at, width, props }) => at.x + width - props.shade.right;

test("the count and + stand level with the tabs, even on a scrolling row", async () => {
  const r = await open({ names: MANY });
  r.narrow();
  const root = r.draw(),
    room = findAll(root, (n) => style(n, "overflow_hidden") && find(n, "tab-strip"))
      .map((n) => style(n, "pb") ?? 0)
      .at(-1),
    up = (id) => findAll(root, (n) => style(n, "self_end") && find(n, id)).map((n) => style(n, "mb") ?? 0);
  assert.equal(room, 0);
  assert.deepEqual([up("tab-list"), up("tab-new")], [[room], [room]]);
});

test("the count at the end lists every tab under itself, and turns red and says how many need you while one out of view does", async () => {
  const r = await open({ names: MANY });
  r.narrow();
  const list = () => find(r.draw(), "tab-list"),
    look = () => [
      text(list()),
      style(list(), "bg"),
      findAll(list(), (n) => style(n, "bg") === color("needs_words")).length,
      list().tip,
    ],
    wide = r.row.strip.shown;
  host.state.panes[0].status = host.state.panes[1].status = "blocked";
  assert.deepEqual(look(), ["5", undefined, 0, "5 open tabs"], "both of those show");
  host.state.panes[2].status = "blocked";
  assert.deepEqual(
    look(),
    ["2 of 5", undefined, 1, "5 open tabs, 2 need you"],
    "all but the open one, as its list has them",
  );
  assert.equal(r.row.strip.shown, wide, "and no tab gets narrower for it");
  list().handlers["on_mouse_down left"](r.at(400), r.cx);
  list().handlers.on_click(null, r.cx);
  const [spec] = r.ran("openOverlay");
  assert.deepEqual(spec.props.hidden, MANY);
  assert.deepEqual(spec.at, { x: 400 - SHADE.left, y: 60 - SHADE.top }, "less the room its shadow takes");
});

async function tabList(names, active) {
  const { HiddenTabs } = await loadMod("tc-tabs/hidden.js"),
    { cx } = await open({ names, active });
  host.state.props = { overlay: "o1" };
  const list = new HiddenTabs(names, { focus_handle }),
    draw = () => list.render(theme());
  return { cx, draw, key: (key, tree = draw()) => find(tree, "hidden-tabs").handlers.on_key_down({ key }, cx) };
}

test("a name cut beside Current in the tab list has its full text on hover", async () => {
  const name = "faster-home-keyboard-presses";
  const { HiddenTabs } = await loadMod("tc-tabs/hidden.js"),
    { Motion } = await import("../../shared/motion.js"),
    { cx } = await open({ names: [name], active: name }),
    list = new HiddenTabs([name], { focus_handle }),
    row = find(list.render(new Motion().on(theme(), cx)), `hidden-tab-${name}`);
  assert.ok(find(row, `hidden-tab-${name}-name`)?.tipLayer);
});

test("Enter in the tab list follows the highlighted tab when an earlier one closes", async () => {
  const names = Array.from({ length: 18 }, (_, i) => `order-${i}`),
    { cx, draw, key } = await tabList(names, names[14]);
  key("down");
  const old = draw(),
    first = find(old, "hidden-tab-order-0").handlers;
  first["on_mouse_down middle"]({}, cx);
  first["on_mouse_up middle"]({}, cx);
  assert.deepEqual(host.ran, [["tc-tabs.look=tab order-0", undefined]]); // The row does the look, and closes it.
  host.state.spaces[0].tabs.shift();
  const now = draw();
  assert.equal(style(find(now, "hidden-tab-order-15"), "bg"), theme().selected);
  assert.equal(style(find(now, "hidden-rows"), "track_scroll").scrolledTo.at(-1), 14);
  key("enter", old);
  assert.equal(host.ran.length, 1);
  key("enter", now);
  assert.deepEqual(host.ran.slice(1), [["tab.select", { id: "order-15" }]]);
  assert.equal(host.state.closed, "o1");
});

test("when the highlighted tab closes Enter waits for a new choice", async () => {
  const { key } = await tabList(NAMES, "two");
  host.state.spaces[0].tabs.splice(1, 1);
  key("enter");
  assert.deepEqual(host.ran, []);
  assert.notEqual(host.state.closed, "o1");
  key("up");
  key("enter");
  assert.deepEqual(host.ran, [["tab.select", { id: "three" }]]);
});

test("an empty tab list leaves the arrow keys and Enter with nothing to open", async () => {
  const { key } = await tabList(NAMES, "two");
  host.state.spaces = [];
  key("down");
  key("enter");
  assert.deepEqual(host.ran, []);
  key("escape");
  assert.equal(host.state.closed, "o1");
});

test("a dictation while the list of tabs is open goes to the chat, and the list closes", async () => {
  const r = await open();
  host.state.props = { hidden: NAMES, overlay: "o1" };
  const { HiddenTabs } = await loadMod("tc-tabs/hidden.js"),
    list = new HiddenTabs(NAMES, { focus_handle });
  find(list.render(theme()), "hidden-tabs").handlers.on_key_down({ key: "v", keystroke: "ctrl-v" }, r.cx);
  assert.deepEqual([r.ran("tc-tabs.paste").length, host.state.closed], [1, "o1"]);
});

test("in the list of tabs, Current ends at the right edge where its tab has no mark", async () => {
  await open(); // On the first tab.
  host.state.props = { hidden: NAMES, overlay: "o1" };
  const { HiddenTabs } = await loadMod("tc-tabs/hidden.js"),
    row = find(new HiddenTabs(NAMES, { focus_handle }).render(theme()), "hidden-tab-one");
  assert.equal(text(kids(row).at(-1)), "Current");
});

test("the keys that close or rename something ask too, since they come through the row of tabs", async () => {
  const r = await open({ agents: [{ address: "k-one", status: "working" }], terminals: [{ address: "k-one" }] });
  let listen;
  r.row.init(null, {
    ...r.cx,
    spawn: (fn) => {
      listen ??= fn;
    },
  });
  listen(r.cx);
  host.command("close-tab");
  await new Promise((done) => setImmediate(done));
  host.command("tc-tabs.rename-tab");
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(
    r.ran("openOverlay").map(({ props }) => props.close ?? props.command.name),
    ["tab", "tab.rename"],
  );
});

test("a close Herdr refuses leaves the keys working for the next press", async () => {
  const r = await open({ agents: [{ address: "k-one", status: "working" }], terminals: [{ address: "k-one" }] }),
    { focused, spaces } = host.state;
  let listen;
  r.row.init(null, {
    ...r.cx,
    spawn: (fn) => {
      listen ??= fn;
    },
  });
  listen(r.cx);
  Object.defineProperty(host.state, "spaces", {
    configurable: true,
    get() {
      throw new Error("refused");
    },
  });
  host.command("close-tab");
  await new Promise((done) => setImmediate(done));
  assert.equal(r.ran("openOverlay").length, 0);
  Object.defineProperty(host.state, "spaces", { configurable: true, writable: true, value: spaces });
  host.state.focused = focused;
  host.command("close-tab");
  await new Promise((done) => setImmediate(done));
  assert.equal(r.ran("openOverlay").length, 1);
});

test("a paste from a page goes to the chat last used in that tab, and the keyboard with it", async () => {
  const r = await open(),
    chat = (pane, tab) => ({ pane, tab, terminal: `k-${pane}` });
  let listen;
  r.row.init(null, {
    ...r.cx,
    spawn: (fn) => {
      listen ??= fn;
    },
  });
  listen(r.cx);
  const notes = [];
  host.state.notify = (note) => notes.push(note);
  const paste = async () => {
    const from = host.ran.length;
    host.command("tc-tabs.paste");
    await new Promise((done) => setImmediate(done));
    return host.ran.slice(from);
  };
  host.state.panes = [
    chat("other", "tab-2"),
    chat("first", "tab-1"),
    chat("second", "tab-1"),
    { pane: "docs", tab: "tab-1", mod: "tc-docs" },
  ];
  host.state.spaces = [{ ...host.state.spaces[0], tabs: [{ id: "tab-1", name: "1", active: true }] }];
  host.state.focused = { tab: "tab-1", pane: "second", terminal: "k-second" };
  r.row.render(r.cx);
  host.state.focused = { tab: "tab-1", pane: "docs", terminal: null };
  r.row.render(r.cx);
  assert.deepEqual(await paste(), [
    ["pane.focus", { pane: "second" }],
    ["terminal.paste_image", undefined],
  ]);
  const { pasteHere } = await loadMod("../shared/paste.js");
  const before = host.ran.length;
  pasteHere();
  assert.deepEqual(host.ran[before], ["pane.focus", { pane: "second" }], "a reload doesn't forget which one that was");
  // A helper's window just opened over the page, and which terminal is in it isn't known until the next frame.
  host.state.focused = { tab: "tab-1", pane: null, terminal: null };
  assert.deepEqual(await paste(), [["terminal.paste_image", undefined]], "a window over the page has the keyboard");
  host.state.focused = { tab: "tab-1", pane: "docs", terminal: null };
  host.state.panes = host.state.panes.filter((p) => p.pane !== "second");
  assert.deepEqual((await paste())[0], ["pane.focus", { pane: "first" }], "one that closed gives way");
  host.state.panes = host.state.panes.filter((p) => p.tab !== "tab-1" || p.mod);
  assert.deepEqual(await paste(), [], "never into another tab's chat");
  assert.equal(notes.length, 1, "and it says so");
});

test("a page passes on the key that pastes, which is another one on a Mac, and no other", async () => {
  const { PASTE, pastes } = await loadMod("../shared/paste.js"),
    cx = { stop_propagation() {} };
  const passed = (platform) => {
    host.reset({ window: { platform } });
    return ["ctrl-v", "cmd-v", "v", "ctrl-shift-v"].filter((keystroke) => pastes({ keystroke }, cx));
  };
  assert.deepEqual(passed("windows"), ["ctrl-v"]);
  assert.deepEqual(passed("macos"), ["cmd-v"]);
  assert.deepEqual(host.ran, [[PASTE, undefined]]);
});

test("a paste still goes through in a layout with no row of tabs to hear it, and from an open menu", async () => {
  const { PASTE, pastes } = await loadMod("../shared/paste.js"),
    { Menu } = await loadMod("../shared/menu.js"),
    cx = { stop_propagation() {}, notify() {}, focus_handle: () => ({}) };
  host.reset({
    panes: [{ pane: "chat", tab: "tab-9", terminal: "k-chat" }],
    focused: { tab: "tab-9", pane: "docs", terminal: null },
  });
  const menu = new Menu("view", cx);
  menu.open = true;
  menu.key({ key: "v", keystroke: "ctrl-v" }, [], cx);
  assert.deepEqual([menu.open, host.ran], [false, [[PASTE, undefined]]]);
  host.ran = [];
  host.refuse = (command) => command === PASTE;
  try {
    pastes({ keystroke: "ctrl-v" }, cx);
  } finally {
    host.refuse = null;
  }
  assert.deepEqual(host.ran, [
    ["pane.focus", { pane: "chat" }],
    ["terminal.paste_image", undefined],
  ]);
});

test("a press on Files or Changes fills that button at once, where it is, and the other lets go in the same draw", async () => {
  const panel = (open) => ({
    id: "root",
    children: [{ id: "panel", hidden: !open, children: [{ id: "panel-body", active: open, children: [] }] }],
  });
  const { row, draw, cx } = await open({ names: ["one"], layout: panel(null) });
  row.rowWidth = 1600;
  const filled = () => ["files", "changes"].filter((id) => style(find(draw(), `panel-${id}`), "bg")),
    press = (id) => {
      find(draw(), `panel-${id}`).handlers.on_click({}, cx);
      host.state.layout = panel(id);
    };
  assert.deepEqual(filled(), []);
  for (const id of ["changes", "files"]) {
    press(id);
    assert.deepEqual(filled(), [id]);
  }
  host.state.layout = panel(null);
  assert.deepEqual(filled(), []);
});

test("the card over a tab keeps the doc it opened with, so a save meanwhile doesn't move it under the pointer", async () => {
  const { row, cx, draw } = await open();
  const { TAB_AGENTS } = await loadMod("../shared/home-data.js"),
    { tell } = await loadMod("../shared/tell.js");
  const doc = (says) => ({ path: "/docs/nav/plan.md", title: "Nav", at: 1, says }),
    knows = (says) => {
      tell(TAB_AGENTS, [{ address: "t1", name: "nav", state: "working", doc: doc(says) }]);
    },
    card = () =>
      text(row.cardFor(theme(), "a", { about: { agent: { address: "t1", name: "nav" }, others: [] } }).whole());
  draw();
  Object.assign(row.cards, { on: "a", warm: true });
  knows("Short.");
  assert.match(card(), /Short\./);
  knows("Much longer than it was, on three lines.");
  assert.match(card(), /Short\./);
  row.cards.opens("a");
  assert.match(card(), /Much longer/, "the next time it opens");
  row.cards.reset();
  cx.notify();
});

test("a split tab's open card follows the marked agent even when both have the same name", async () => {
  const terminals = ["t1", "t2"].map((address) => ({ address, name: "nav", state: "live", program: claude })),
    panes = terminals.map(({ address }) => ({ tab: "one", terminal: address, program: claude, status: "idle" })),
    { cx, draw, settle } = await open({ names: ["one"], terminals, panes }),
    { TAB_AGENTS } = await loadMod("../shared/home-data.js"),
    { tell } = await loadMod("../shared/tell.js"),
    card = () => text(find(draw(), "card-one-inside"));
  const mark = (which) => {
    for (const pane of panes) pane.status = pane.terminal === which ? "working" : "idle";
    tell(
      TAB_AGENTS,
      terminals.map(({ address, name }, i) => ({
        address,
        name,
        state: panes[i].status,
        doc: { title: `Plan ${address}`, path: `/docs/${address}/plan.md` },
        model: { model: `Model ${address}`, effort: null, program: null },
      })),
    );
  };
  mark("t1");
  find(draw(), "row-card-one").handlers.on_hover(true, cx);
  settle();
  assert.match(card(), /Plan t1.*Model t1/);
  mark("t2");
  assert.match(card(), /Plan t2.*Model t2/);
  mark("t1");
  assert.match(card(), /Plan t1.*Model t1/);
});

test("a split tab's card lists the panes other than the agent it is about", async () => {
  const terminals = ["nav", "menu"].map((name) => ({ address: name, name, state: "live", program: claude })),
    panes = terminals.map(({ address }, i) => ({
      tab: "one",
      terminal: address,
      program: claude,
      status: i ? "blocked" : "working",
    })),
    { cx, draw, settle } = await open({ names: ["one"], terminals, panes });
  find(draw(), "row-card-one").handlers.on_hover(true, cx);
  settle();
  assert.match(text(find(draw(), "card-one-inside")), /Menu.*Also here: Nav/);
});

test("no card opens where it would only say the tab's name and state again, and one with a little to say is as narrow as that", async () => {
  const { row, cx, draw } = await open(),
    { TAB_AGENTS } = await loadMod("../shared/home-data.js"),
    { tell } = await loadMod("../shared/tell.js");
  const face = (others = []) => ({ state: "done", about: { agent: { address: "t1", name: "nav" }, others } });
  tell(TAB_AGENTS, []);
  draw();
  row.cards.opens("a");
  Object.assign(row.cards, { on: "a", warm: true });
  const card = (...of) => row.cardFor(theme(), "a", ...of);
  assert.equal(card(face(), true), null);
  assert.match(text(card(face(), false).whole()), /Nav/, "a name that's cut in the tab is worth a card");
  const wide = card(face(["api"]), true).words;
  assert.ok(wide > 0 && wide < 200, `${wide}px`);
  row.cards.opens("a");
  assert.equal(card(face(), true), null);
  tell(TAB_AGENTS, [
    {
      address: "t1",
      name: "nav",
      state: "done",
      doc: { path: "/docs/nav/plan.md", title: "Nav", at: 1, says: "Live." },
    },
  ]);
  assert.match(text(card(face(), true).whole()), /Live\./, "it comes with the sidebar's answer");
  assert.equal(card(face(), true).words, null, "one with a doc has its whole width");
  row.cards.reset();
  cx.notify();
});

test("the card over a tab has the animal of its session, as its row has it", async () => {
  const { row, draw } = await open();
  const { tell } = await loadMod("../shared/tell.js"),
    { TAB_AGENTS } = await loadMod("../shared/home-data.js"),
    { write } = await loadMod("../shared/one-read.js"),
    { WHICH_ANIMAL } = await loadMod("../shared/agent-animals.js");
  write(WHICH_ANIMAL, { t1: "wolf" });
  draw();
  Object.assign(row.cards, { on: "a", warm: true });
  const app = { ...claude, icon: "icons/claude.svg" };
  tell(TAB_AGENTS, [{ address: "t1", name: "nav", state: "working", app }]);
  const card = row.cardFor(theme(), "a", { about: { agent: { address: "t1", name: "nav", app }, others: [] } });
  assert.ok(findAll(card.whole(), (n) => /animal-wolf-/.test(n.arg)).length);
});

test("a tab's ring turns where a step of it is cheap", async () => {
  const at = NAMES.map((name) => `k-${name}`),
    { draw } = await open({
      agents: at.map((address, i) => ({ address, status: "working", tab: NAMES[i] })),
      terminals: at.map((address) => ({ address, state: "live", status: "working", program: claude })),
    });
  assert.equal(turning(draw()).turns.length, 3);
  assert.deepEqual(dear(draw()), []);
});

test("the row is drawn as the sidebar says what a tab's agent does, and only with a card up to say it", async () => {
  await open();
  const { TAB_AGENTS } = await loadMod("../shared/home-data.js"),
    { wake } = await loadMod("../shared/tell.js"),
    { default: Tabs } = await loadMod("tc-tabs/main.js"),
    settle = () => new Promise((resolve) => setImmediate(resolve)),
    heard = new Tabs();
  let drawn = 0;
  const cx = {
    new: () => null,
    notify: () => drawn++,
    timer: { every() {}, after() {} },
    spawn: (task) => void task(cx),
  };
  heard.init(null, cx);
  await settle();
  drawn = 0;
  wake(TAB_AGENTS);
  await settle();
  assert.equal(drawn, 0, "nothing is up");
  heard.cards.on = "a";
  wake(TAB_AGENTS);
  await settle();
  assert.equal(drawn, 1);
});

test("Files and Changes open and close from the keyboard as a press does, and are as wide as what they say", async () => {
  const { row, draw, cx, ran } = await open({
    layout: {
      id: "root",
      children: [{ id: "panel", hidden: true, children: [{ id: "panel-body", active: "files" }] }],
    },
  });
  row.rowWidth = 1400;
  const key = () => find(draw(), "panel-files-stop").handlers.on_key_down({ key: "enter" }, cx);
  key();
  assert.deepEqual(ran("layout.show"), [{ id: "panel" }]);
  host.state.layout.children[0].hidden = false;
  row.pending = null;
  key();
  assert.deepEqual(ran("layout.hide").at(-1), { id: "panel" });
  assert.ok(style(find(draw(), "panel-changes"), "w") > style(find(draw(), "panel-files"), "w"));
});

test("a fast sidebar drag, release and reopen fits the tabs on the first draw each time", async (t) => {
  const was = globalThis.window;
  let width = 1200;
  globalThis.window = { ...was, viewport_size: () => ({ width, height: 800 }) };
  t.after(() => (globalThis.window = was));
  const names = Array.from({ length: 10 }, (_, i) => `Order summary ${i}`),
    { row, draw, cx } = await open({
      names,
      active: names.at(-1),
      sidebarWidth: 444,
    }),
    measure = (tree, edge) => tree.handlers.on_size_change({ width: width - edge - 8 }, cx),
    fit = () => {
      const tree = draw();
      return { room: row.strip.last.of, widths: names.map((id) => style(find(tree, `tab-${id}`), "w")) };
    };
  measure(draw(), 444);
  const openFit = fit();
  measure(draw(), 100); // The native divider moves before layout() publishes the edge.
  const dragged = fit();
  assert.notDeepEqual(dragged, openFit);
  host.state.sidebarWidth = 100;
  assert.deepEqual(fit(), dragged, "release has no second size callback");
  host.state.sidebarWidth = 444;
  assert.deepEqual(fit(), openFit, "reopening before the next measurement");
  assert.equal(row.rowWidth, 1092, "the measurement command still gives the actual last size");
  host.state.sidebarWidth = 48;
  width += 90;
  const reversed = fit();
  measure(draw(), 48);
  assert.deepEqual(reversed, fit(), "reversing while the window grows");
});

test("a zoomed row uses the live edge even when the old tree gets the new size first", async (t) => {
  const was = globalThis.window;
  globalThis.window = { ...was, viewport_size: undefined };
  t.after(() => (globalThis.window = was));
  const { row, draw, cx } = await open({ sidebarWidth: 444, settings: { zoom: 1.25 } });
  const last = draw();
  host.state.sidebarWidth = 100;
  last.handlers.on_size_change({ width: 1375 }, cx);
  draw();
  assert.equal(row.strip.last.of, "s|1100");
  host.state.sidebarWidth = 444;
  draw();
  assert.equal(row.strip.last.of, "s|756");
  host.state.sidebarWidth = 160;
  draw();
  assert.equal(row.strip.last.of, "s|1040");
});

test("the stretch beside + gives way as the sidebar's edge is dragged, so the window's buttons aren't pushed out of it", async () => {
  const { row, draw } = await open();
  for (const wide of [1400, 700, 520]) {
    row.rowWidth = wide;
    assert.ok(style(find(draw(), "grab"), "min_w") <= 10, `${wide}`);
  }
});

test("Files and Changes fold into their icons as the row gets narrow, and the tabs get that room once the names have faded", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { row, draw, waits, cx } = await open(),
    wide = () => style(find(draw(), "panel-files"), "w"),
    name = () => find(draw(), "panel-files-name"),
    tabs = () => [...row.strip.last.takes.values()].reduce((sum, px) => sum + px, 0);
  row.rowWidth = 1400;
  const named = wide();
  assert.ok(name());
  waits.length = 0;
  while (row.rowWidth > 300 && wide() === named) row.rowWidth -= 5;
  assert.ok(wide() < named, "it's an icon by now");
  const slides = find(draw(), "panel-files").calls.findLast(([what, [of]]) => what === "transition" && of === "width");
  assert.equal(slides[1][1].duration, 200);
  assert.equal(style(name(), "opacity"), 0, "its name fades and isn't cut away");
  const clips = find(draw(), "panel-changes").calls.some(([what]) => what === "overflow_hidden");
  assert.ok(clips, "nor does it lie over the window's buttons as its own gets narrow");
  const before = tabs();
  t.mock.timers.tick(500);
  for (const { fn } of waits.splice(0)) fn(cx);
  assert.equal(name(), null);
  assert.ok(tabs() >= before);
  row.rowWidth = 1400;
  draw();
  for (const { fn } of waits.splice(0)) fn(cx);
  assert.equal(style(name(), "opacity"), 1, "and it comes back the same way");
  t.mock.timers.tick(500);
  draw();
  row.rowWidth = 440;
  const now = find(draw(), "panel-files").calls.some(([what, [of]]) => what === "transition" && of === "width");
  assert.deepEqual(
    [now, name()],
    [false, null],
    "a step that takes all the room at once doesn't push the window's buttons out",
  );
});

test("a press on Files or Changes with any button doesn't get to the stop under it, which would take the keyboard from the terminal", async () => {
  const { draw } = await open();
  for (const id of ["panel-files", "panel-changes"])
    for (const button of ["left", "right", "middle"]) {
      let stopped = 0;
      find(draw(), id).handlers[`on_mouse_down ${button}`]?.({}, { stop_propagation: () => stopped++ });
      assert.ok(stopped, `${id}, ${button}`);
    }
});
