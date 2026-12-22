import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, kids, style, text } from "../../test/fake-host.mjs";

const claude = { name: "Claude Code", agent: true, icon: "claude.svg" };
const NAMES = ["one", "two", "three"];
const spacesOf = (names, active) => [{ id: "s", active: true, tabs: names.map((name) => ({ id: name, name, named: true, active: name === active })) }];

// The row with three tabs, each 100 wide, the first one open, with a clock.
async function open({ names = NAMES, active = "one", ...state } = {}) {
  host.reset({ spaces: spacesOf(names, active), panes: names.map((tab) => ({ tab, terminal: `k-${tab}`, program: claude })), settings: { zoom: 1 }, ...state });
  const { default: Tabs } = await loadMod("tc-tabs/main.js"), row = new Tabs(), waits = [];
  const cx = { notify() {}, stop_propagation() {}, spawn() {}, timer: { after: (ms, fn) => { const wait = { ms, fn, cancel() {} }; waits.push(wait); return wait; } } };
  row.init(null, cx);
  row.scroll.width = 1000; // Room for every tab.
  const draw = () => row.render(cx);
  const size = () => { for (const el of findAll(draw(), (n) => /^tab-slot-/.test(n.elementId ?? ""))) el.handlers.on_size_change({ width: 114 }, cx); }; // 7px of it on each side lie over its neighbors.
  size();
  const at = (x, y = 28, more = {}) => ({ position: { x, y }, local_position: { x, y }, pressed_button: "left", click_count: 1, bounds: { x, y, width: 28, height: 28 }, ...more });
  const tab = (id) => find(draw(), `tab-${id}`), ran = (name) => host.ran.filter(([command]) => command === name).map(([, args]) => args);
  return {
    row, cx, draw, size, tab, ran, at, bar: () => draw().handlers,
    press: (id, x) => tab(id).handlers["on_mouse_down left"](at(x), cx),
    move: (x, y, more) => draw().handlers.on_window_mouse_move(at(x, y, more), cx),
    drop: () => draw().handlers["on_window_mouse_up left"](at(0), cx),
    // Where each tab is drawn, by how far it is from its own place.
    aside: () => Object.fromEntries(findAll(draw(), (n) => /^tab-slot-/.test(n.elementId ?? "")).map((n) => [n.elementId.split("-").at(-1), style(n, "left")])),
    lifted: () => find(draw(), "tab-lifted"),
    settle: () => { for (const { fn } of waits.splice(0)) fn(cx); },
  };
}

test("a dragged tab shows where it lands before the drop, and lands there", async () => {
  const r = await open();
  r.press("one", 50); r.move(52);
  assert.equal(r.lifted(), null, "a shaky click isn't a drag");
  r.move(120);
  assert.equal(style(r.lifted(), "left"), 70, "it follows the pointer");
  assert.deepEqual(r.aside(), { one: 100, two: -100, three: 0 }, "and the next one is out of its way");
  assert.deepEqual(r.ran("tab.move"), []);
  r.drop();
  assert.deepEqual(r.ran("tab.move"), [{ id: "one", index: 2 }]);
});

test("while a tab is dragged only its own ring turns, since Herdr draws one that turns over it", async () => {
  const r = await open(), turns = (el) => findAll(el, (n) => style(n, "spin")).length;
  for (const pane of host.state.panes) pane.status = "working";
  assert.equal(turns(r.draw()), 3);
  r.press("one", 50); r.move(120);
  assert.deepEqual([turns(r.draw()), turns(r.lifted())], [1, 1]);
  r.drop(); assert.equal(turns(r.draw()), 1, "and until it's in its place");
  r.settle(); r.settle(); assert.equal(turns(r.draw()), 3);
});

test("let go well below the row, or where it was, it moves nothing", async () => {
  const r = await open();
  r.press("one", 50); r.move(250); r.move(250, 300);
  assert.deepEqual(r.aside(), { one: 0, two: 0, three: 0 });
  r.drop();
  r.press("two", 150); r.move(170); r.drop();
  assert.deepEqual(r.ran("tab.move"), []);
});

test("a drag stops at the row's ends", async () => {
  const r = await open();
  r.press("two", 150); r.move(-900);
  assert.equal(style(r.lifted(), "left"), 0);
  r.move(5000);
  assert.equal(style(r.lifted(), "left"), 200);
});

test("held against the end of a strip that goes on there, a dragged tab brings the hidden ones in, and can land past them", async () => {
  const r = await open(), { scroll } = r.row;
  scroll.width = 194;
  r.press("one", 50); r.move(140);
  assert.equal(style(r.lifted(), "left"), 44, "it stays in view, short of the fade");
  // Herdr scrolls to the tab asked for.
  scroll.scroll_to_item = (i) => { scroll.scrolledTo.push(i); scroll.x = Math.min(120, scroll.x + 100); };
  for (let i = 0; i < 6; i++) { r.settle(); r.draw(); }
  assert.deepEqual(scroll.scrolledTo.slice(-2), [1, 2]);
  assert.equal(style(r.lifted(), "left"), 200);
  r.drop(); r.settle();
  assert.deepEqual(r.ran("tab.move"), [{ id: "one", index: 3 }]);
  const count = scroll.scrolledTo.length;
  r.settle();
  assert.equal(scroll.scrolledTo.length, count, "and it stops once it's let go");
});

test("a tab picked up at the end of a scrolled strip stays under the pointer, and goes only the way it's pulled", async () => {
  // Flush with its right end, in one with room for both fades and in two without.
  for (const width of [180, 150, 120]) {
    const r = await open({ active: "two" }), { scroll } = r.row;
    scroll.width = width + 14; scroll.x = 200 - width; scroll.scrolledTo = [];
    r.press("two", 150); r.move(145);
    assert.equal(style(r.lifted(), "left"), 95, `${width}`);
    r.settle(); r.draw();
    assert.deepEqual(scroll.scrolledTo, []);
    r.drop();
    assert.deepEqual(r.ran("tab.move"), []);
  }
});

test("a dropped tab is drawn in its new place before Herdr says so, and goes back if it never does", async () => {
  const r = await open(), order = () => Object.keys(r.aside());
  r.press("one", 50); r.move(130); r.drop();
  assert.deepEqual(order(), ["two", "one", "three"]);
  r.settle(); r.settle();
  assert.deepEqual(order(), NAMES);
});

test("the open tab is kept in view, except while another is dragged and until it has landed", async () => {
  const r = await open(), { scroll } = r.row, resize = () => find(r.draw(), "tab-scroll").handlers.on_size_change({ width: 300 }, r.cx);
  const asked = () => scroll.scrolledTo.splice(0);
  r.draw(); asked();
  resize(); assert.deepEqual(asked(), [0]);
  r.size(); assert.deepEqual(asked(), [], "drawn again at the same width");
  r.press("three", 250); r.move(140); resize(); assert.deepEqual(asked(), []);
  r.drop(); resize(); assert.deepEqual(asked(), []);
  host.state.spaces = spacesOf(["one", "three", "two"], "one");
  r.settle(); assert.deepEqual(asked(), [1], "the dropped one, in its new place");
  resize(); assert.deepEqual(asked(), [0]);
});

test("a tab that moves out from under the pointer isn't left lit, or with its tooltip up", async () => {
  const r = await open({ names: ["one", "two", "three", "four"], active: "three" });
  r.draw();
  r.row.motion.over.add("tab-two"); r.row.motion.over.add("close-three"); r.row.motion.tips.over.set("tab-two", {}); r.row.motion.tips.on = "tab-two";
  host.state.spaces = spacesOf(["two", "three", "four"], "three");
  r.draw(); r.draw();
  assert.equal(r.row.motion.has("tab-two"), false); assert.equal(r.row.motion.has("close-three"), false);
  assert.equal(r.row.motion.tips.on, null);
});

test("a drag follows the pointer when the window is zoomed", async () => {
  const r = await open({ settings: { zoom: 2 } });
  for (const id of NAMES) r.row.widths.set(id, 100);
  r.press("one", 100); r.move(240);
  assert.equal(style(r.lifted(), "left"), 70);
});

test("a drag ends when the button was let go outside the window, and when its tab closes", async () => {
  const r = await open();
  r.press("one", 50); r.move(150); r.move(160, 28, { pressed_button: null });
  assert.equal(r.lifted(), null);
  r.press("one", 50); r.move(150);
  host.state.spaces = spacesOf(["two", "three"], "two");
  assert.equal(r.lifted(), null);
  r.drop();
  assert.deepEqual(r.ran("tab.move"), []);
});

test("a tab that closes during a drag doesn't make the drop move the one held", async () => {
  const r = await open();
  r.press("two", 150); r.move(170); r.move(151);
  host.state.spaces = spacesOf(["two", "three"], "two");
  r.draw(); r.drop();
  assert.deepEqual(r.ran("tab.move"), []);
});

test("a press between two tabs is the strip's, and one in the band above them the title bar's", async () => {
  const r = await open(); let kept = 0;
  const press = (y) => find(r.draw(), "tab-scroll").handlers["on_mouse_down left"](r.at(100, y, { bounds: { x: 0, y: 0, width: 300, height: 46 } }), { ...r.cx, stop_propagation: () => kept++ });
  press(28); assert.equal(kept, 1);
  press(5); assert.equal(kept, 1);
});

test("two quick presses on one tab rename it, and the second of two on a × doesn't rename the next", async () => {
  const r = await open(), down = (id, click_count) => r.tab(id).handlers["on_mouse_down left"](r.at(150, 28, { click_count }), r.cx);
  down("two", 1); down("two", 2);
  assert.deepEqual(r.ran("tab.rename"), [{ id: "two" }]);
  r.row.down(r.cx); down("two", 2); down("three", 2);
  assert.equal(r.ran("tab.rename").length, 1);
});

test("a single tab can't be dragged", async () => {
  const r = await open({ names: ["one"] });
  r.press("one", 50); r.move(200);
  assert.equal(r.lifted(), null);
});

test("a click opens a tab when it's let go on it, and a drag opens none", async () => {
  const r = await open();
  r.press("two", 150); r.tab("two").handlers["on_mouse_up left"](r.at(150), r.cx); r.drop();
  assert.deepEqual(r.ran("tab.select"), [{ id: "two" }]);
  // Herdr tells the row before the tab.
  r.press("three", 250); r.drop(); r.tab("three").handlers["on_mouse_up left"](r.at(250), r.cx); r.settle();
  assert.deepEqual(r.ran("tab.select"), [{ id: "two" }, { id: "three" }]);
  r.press("three", 250); r.drop(); r.settle(); r.tab("three").handlers["on_mouse_up left"](r.at(250), r.cx);
  assert.equal(r.ran("tab.select").length, 2, "let go somewhere else");
  for (const first of ["drop", "tab"]) {
    r.press("three", 250); r.move(120);
    if (first === "drop") r.drop();
    r.tab("three").handlers["on_mouse_up left"](r.at(120), r.cx);
    r.drop(); r.settle(); r.settle();
  }
  assert.equal(r.ran("tab.select").length, 2);
});

test("the middle button closes the tab it was pressed and let go on", async () => {
  const r = await open(), middle = (id, way) => r.tab(id).handlers[`on_mouse_${way} middle`](r.at(150), r.cx);
  middle("two", "down"); middle("three", "up");
  assert.deepEqual(r.ran("tab.close"), [], "slid off it");
  middle("two", "down"); r.draw().handlers["on_window_mouse_up middle"](r.at(900, 500), r.cx); r.settle(); middle("two", "up");
  assert.deepEqual(r.ran("tab.close"), [], "let go in the terminal, and the next press began there");
  middle("two", "down"); middle("two", "up");
  assert.deepEqual(r.ran("tab.close"), [{ id: "two" }]);
});

test("the ×, the middle button and the list of hidden tabs ask before they end an agent at work", async () => {
  const r = await open(), working = (id) => { host.state.panes = [{ pane: "p", tab: id, terminal: "k", status: "working", program: { name: "Claude Code", agent: true } }]; }, asked = () => r.ran("openOverlay").map(({ mod, props }) => [mod, props.command.args.id]);
  working("two"); r.settle();
  r.tab("two").handlers["on_mouse_down middle"](r.at(150), r.cx); r.tab("two").handlers["on_mouse_up middle"](r.at(150), r.cx);
  working("one"); r.settle();
  find(r.draw(), "close-one").handlers.on_click({}, r.cx);
  assert.deepEqual([asked(), r.ran("tab.close")], [[["confirm", "two"], ["confirm", "one"]], []]);
});

test("a tab takes the same room whether it's open, closed or pointed at, at work or not", async () => {
  const r = await open(), sizes = (el) => ["w", "size", "px", "pl", "pr", "ml", "mr", "mx", "max_w", "font_medium"].map((name) => style(el, name) ?? null);
  // What's laid over it takes no room.
  const room = (id) => JSON.stringify([find(r.draw(), `tab-slot-${r.row.turn}-${id}`), r.tab(id), ...kids(r.tab(id)).filter((el) => !style(el, "absolute"))].map(sizes)), seen = new Set();
  for (const status of [null, "working", "blocked"]) for (const active of ["one", "two"]) for (const over of [false, true]) {
    host.state.panes[1].status = status; host.state.spaces = spacesOf(NAMES, active); r.draw();
    if (over) r.row.motion.over.add("tab-two");
    seen.add(room("two")); r.row.motion.over.clear();
  }
  assert.equal(seen.size, 1, [...seen].join("\n"));
});

test("a tab ends in its mark or else a ×, and only the open one trades its mark for the × under the pointer", async () => {
  const r = await open(), shows = (id, what) => { const el = find(r.tab(id), `${what}-${id}`); return Boolean(el) && style(el, "opacity") === 1; }, ends = (id) => [shows(id, "mark"), shows(id, "ending")];
  host.state.panes[0].status = "working"; host.state.panes[1].status = "blocked";
  assert.deepEqual(NAMES.map(ends), [[true, false], [true, false], [false, true]]);
  for (const id of NAMES) r.row.motion.over.add(`tab-${id}`);
  assert.deepEqual(NAMES.map(ends), [[false, true], [true, false], [false, true]], "a press meant to open what needs you can't close it");
  assert.equal(find(r.tab("two"), "close-two"), null);
});

test("two quick presses on a mark open its tab and don't close it, even when the first took the mark away", async () => {
  for (const after of ["blocked", null]) {
    const r = await open(), shut = (id, click_count) => { const el = find(r.tab(id), `close-${id}`).handlers; el["on_mouse_down left"](r.at(150, 28, { click_count }), r.cx); el.on_click({}, r.cx); };
    host.state.panes[1].status = after ?? "done";
    r.press("two", 150); host.state.spaces = spacesOf(NAMES, "two"); host.state.panes[1].status = after;
    shut("two", 2); shut("two", 3);
    assert.deepEqual(r.ran("tab.close"), [], String(after));
    shut("two", 1); assert.deepEqual(r.ran("tab.close"), [{ id: "two" }], "and a press of its own does");
  }
});

test("quick presses on the × close one tab after another, one with a mark too", async () => {
  const r = await open();
  for (const pane of host.state.panes) pane.status = "blocked";
  NAMES.forEach((id, i) => { host.state.spaces = spacesOf(NAMES, id); const el = find(r.tab(id), `close-${id}`).handlers; el["on_mouse_down left"](r.at(150, 28, { click_count: i + 1 }), r.cx); el.on_click({}, r.cx); });
  assert.deepEqual(r.ran("tab.close"), NAMES.map((id) => ({ id })));
});

test("with no room to spare a tab keeps its mark and has no ×, the open one too", async () => {
  const r = await open(); host.state.panes[0].status = "working"; host.state.panes[1].status = "blocked"; r.row.rowWidth = 330;
  assert.deepEqual(NAMES.map((id) => ["mark", "close"].map((part) => Boolean(find(r.tab(id), `${part}-${id}`)))), [[true, false], [true, false], [false, false]]);
});

test("tabs lap each other and not the ends of their row, which would leave it room to scroll with every tab in view", async () => {
  const r = await open(), tree = r.draw(), [strip] = findAll(tree, (n) => /^tab-(scroll|strip)$/.test(n.elementId ?? ""));
  assert.equal(style(strip, "px") ?? 0, 0);
  assert.deepEqual(NAMES.map((id) => ["ml", "mr", "mx"].map((side) => style(find(tree, `tab-slot-${r.row.turn}-${id}`), side) ?? 0)), [[0, -7, 0], [-7, -7, 0], [-7, 0, 0]]);
});

test("tabs slide into the room of one that closed, from where they were", async () => {
  const r = await open();
  r.draw();
  host.state.spaces = spacesOf(["one", "three"], "one");
  assert.deepEqual(r.aside(), { one: 0, three: 100 });
  r.settle();
  assert.deepEqual(r.aside(), { one: 0, three: 0 });
});

test("an open tab cut short by a narrow row says its name in full", async () => {
  const name = "invoice-export-fix-2", r = await open({ names: [name], active: name }), says = () => find(r.draw(), `tab-${name}`).tip ?? "";
  assert.equal(says(), "");
  r.row.rowWidth = 400;
  assert.equal(says(), name);
});

test("only a tab with more to say than its name has a tooltip", async () => {
  const r = await open(), says = (id) => find(r.draw(), `tab-${id}`).tip ?? "";
  assert.equal(says("two"), "");
  host.state.panes[1].status = "blocked";
  assert.equal(says("two"), "two · Needs you");
  r.row.motion.over.add("close-three");
  assert.equal(says("three"), "Close tab"); assert.equal(says("two"), "two · Needs you", "only the one whose × it's on");
});

test("a title loses its end when it's too long, and a session's name its middle, in the row and in the list of hidden ones", async () => {
  const names = ["Stop the nav flicker on sign-in", "customer-email-verification-run"], r = await open({ names, active: names[1] });
  const middle = (tree, id) => findAll(find(tree, id), (n) => style(n, "text_ellipsis_middle") === true).length > 0;
  assert.deepEqual(names.map((name) => middle(r.draw(), `tab-${name}`)), [false, true]);
  host.state.props = { hidden: names, overlay: "o" };
  const { default: Tabs } = await loadMod("tc-tabs/main.js"), list = new Tabs(), cx = { ...r.cx, focus_handle: () => ({ focus() {} }) };
  list.init(null, cx);
  assert.deepEqual(names.map((name) => middle(list.render(cx), `hidden-tab-${name}`)), [false, true]);
});

test("the count of hidden tabs has the mark of one that needs you, and lists them under itself", async () => {
  const r = await open();
  host.state.panes[2].status = "blocked";
  r.row.scroll.width = 150;
  r.draw(); r.row.measuring = null; r.row.measure(r.cx); r.settle();
  const more = find(r.draw(), "more-right");
  assert.equal(text(more), "2 ›"); assert.equal(findAll(more, (n) => style(n, "bg") === "#ansi9").length, 1);
  more.handlers["on_mouse_down left"](r.at(400), r.cx); more.handlers.on_click(null, r.cx);
  const [spec] = r.ran("openOverlay");
  assert.deepEqual(spec.props.hidden, ["two", "three"]); assert.deepEqual(spec.at, { x: 388, y: 48 }, "less the 12px its shadow takes");
});

test("the list of hidden tabs closes one with the middle button and stays for the next", async () => {
  host.reset({ spaces: spacesOf(NAMES, "one"), panes: [], props: { hidden: ["two", "three"], overlay: "o" }, settings: { zoom: 1 } });
  const { default: Tabs } = await loadMod("tc-tabs/main.js"), list = new Tabs(), cx = { focus_handle: () => ({ focus() {} }), stop_propagation() {}, spawn() {}, timer: { after() {} }, notify() {} };
  list.init(null, cx);
  const el = list.render(cx);
  assert.equal(find(el, "hidden-tab-one"), null);
  const middle = (id, way) => find(list.render(cx), `hidden-tab-${id}`).handlers[`on_mouse_${way} middle`](null, cx);
  middle("two", "down"); middle("three", "up");
  assert.deepEqual(host.ran, [], "slid off it");
  list.menu.at = 1; middle("three", "down"); middle("three", "up");
  assert.deepEqual(host.ran, [["tab.close", { id: "three" }]]);
  host.state.panes = [{ pane: "p", tab: "two", terminal: "k", status: "working", program: { name: "Claude Code", agent: true } }];
  middle("two", "down"); middle("two", "up");
  assert.deepEqual([host.ran.length, host.ran[1][1].mod], [2, "confirm"], "asks about one at work");
  host.state.spaces = spacesOf(["one", "two"], "one");
  find(list.render(cx), "hidden-tabs").handlers.on_key_down({ key: "enter" }, cx);
  assert.deepEqual(host.ran.at(-1), ["tab.select", { id: "two" }], "the last row was closed, so it's on the one before");
});

test("with the sidebar hidden or folded, the tabs start clear of macOS's own buttons", async () => {
  const start = async (sidebar, zoom = 1) => style(await open({
    window: { platform: "macos", titlebar: "none", fullscreen: false, visible: true }, settings: { zoom },
    layout: { id: "root", traffic_lights: [15, 20.5], children: [{ id: "sidebar", ...sidebar }] },
  }).then((r) => r.draw()), "pl");
  assert.equal(await start({ hidden: true, size: { px: 268 } }), 80, "they end at 68, and 12 after that");
  const usual = await start({ size: { px: 268 } });
  assert.equal(await start({ size: { px: 84 } }), usual, "folded, they're all over the sidebar");
  assert.ok(await start({ size: { px: 84 } }, 0.5) > usual, "zoomed out, they reach past it");
});

test("the keys that close something ask too, since they come through the row of tabs", async () => {
  const r = await open({ agents: [{ address: "k-one", status: "working" }], terminals: [{ address: "k-one" }] });
  let listen; r.row.init(null, { ...r.cx, spawn: (fn) => { listen ??= fn; } }); listen(r.cx);
  host.command("close-tab"); await new Promise((done) => setImmediate(done));
  assert.deepEqual(r.ran("openOverlay").map(({ mod, props }) => [mod, props.command.args.id]), [["confirm", "one"]]);
});

test("a close Herdr refuses leaves the keys working for the next press", async () => {
  const r = await open({ agents: [{ address: "k-one", status: "working" }], terminals: [{ address: "k-one" }] }), { focused, spaces } = host.state;
  let listen; r.row.init(null, { ...r.cx, spawn: (fn) => { listen ??= fn; } }); listen(r.cx);
  Object.defineProperty(host.state, "spaces", { configurable: true, get() { throw new Error("refused"); } });
  host.command("close-tab"); await new Promise((done) => setImmediate(done));
  assert.equal(r.ran("openOverlay").length, 0);
  Object.defineProperty(host.state, "spaces", { configurable: true, writable: true, value: spaces }); host.state.focused = focused;
  host.command("close-tab"); await new Promise((done) => setImmediate(done));
  assert.equal(r.ran("openOverlay").length, 1);
});

test("with any number of tabs there's room to grab the window, which a narrow row gives up last", async () => {
  const names = Array.from({ length: 15 }, (_, i) => `t${i}`), r = await open({ names, active: "t0", window: { buttons: true, platform: "windows" } });
  const at = (width) => { r.bar().on_size_change({ width }, r.cx); const row = r.draw(); return [style(find(row, "grab"), "min_w"), text(find(row, "panel-files")), Boolean(find(row, "panel-changes"))]; };
  assert.deepEqual([1490, 1870, 1626].map(at), [[120, "Files", true], [120, "Files", true], [120, "Files", true]], "his sizes, with the sidebar open and folded");
  assert.deepEqual(at(520), [120, "", true], "the panels lose their words first");
  assert.deepEqual(at(400), [55, "", true], "then it gets narrower, and the panels stay");
  assert.deepEqual([at(355), at(330)], [[10, "", true], [10, "", false]], "to what there always is, and then they go");
  assert.equal(at(200)[0], 0, "a sliver has only its tab");
});
