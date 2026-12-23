import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, kids, style, text } from "../../test/fake-host.mjs";
const { SHADE } = await loadMod("../shared/open-menu.js");

const claude = { name: "Claude Code", agent: true, icon: "claude.svg" };
const NAMES = ["one", "two", "three"];
const MANY = ["one", "two", "three", "four", "five"];
const color = (name) => `#${name}`; // As the stand-in theme gives it.
const spacesOf = (names, active) => [{ id: "s", active: true, tabs: names.map((name) => ({ id: name, name, named: true, active: name === active })) }];

// The row with three tabs, each 100 wide, the first one open, with a clock.
async function open({ names = NAMES, active = "one", ...state } = {}) {
  host.reset({ spaces: spacesOf(names, active), panes: names.map((tab) => ({ tab, terminal: `k-${tab}`, program: claude })), settings: { zoom: 1 }, ...state });
  const { default: Tabs } = await loadMod("tc-tabs/main.js"), row = new Tabs(), waits = [];
  const cx = { notify() {}, stop_propagation() {}, spawn() {}, timer: { after: (ms, fn) => { const wait = { ms, fn, cancel() {} }; waits.push(wait); return wait; } } };
  row.init(null, cx);
  const draw = () => row.render(cx);
  const size = () => { for (const el of findAll(draw(), (n) => /^tab-slot-/.test(n.elementId ?? ""))) el.handlers.on_size_change({ width: 114 }, cx); }; // 7px of it on each side lie over its neighbors.
  size();
  // As narrow as shows two of its tabs, each laid out at the one width they all have by then.
  const narrow = () => { row.rowWidth = 720; draw(); const { whole, pitch } = row.strip; assert.equal(whole, 2); for (const el of findAll(draw(), (n) => /^tab-slot-/.test(n.elementId ?? ""))) el.handlers.on_size_change({ width: pitch + 14 }, cx); return pitch; };
  const at = (x, y = 28, more = {}) => ({ position: { x, y }, local_position: { x, y }, pressed_button: "left", click_count: 1, bounds: { x, y, width: 28, height: 28 }, ...more });
  const tab = (id) => find(draw(), `tab-${id}`), ran = (name) => host.ran.filter(([command]) => command === name).map(([, args]) => args);
  return {
    row, cx, draw, size, narrow, tab, ran, at, bar: () => draw().handlers,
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

test("a draw of the row that was cut off is tried again", async () => {
  const { row, cx } = await open(), waits = []; let redrawn = 0;
  const own = { ...cx, notify() { redrawn++; }, timer: { after: (_ms, fn) => waits.push(fn) } };
  row.motion.looking = false; host.state.spaces = [{ get active() { throw new Error("interrupted"); } }];
  assert.throws(() => row.render(own), /interrupted/);
  waits.shift()?.(own);
  assert.equal(redrawn, 1);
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

test("held against the end of a row that goes on there, a dragged tab brings the next ones in, and can land past them", async () => {
  const r = await open({ names: MANY }), wide = r.narrow();
  r.press("one", 50); r.move(50 + 2 * wide);
  assert.equal(style(r.lifted(), "left"), wide, "it stays in view");
  for (let i = 0; i < 6; i++) { r.settle(); r.draw(); }
  assert.equal(r.row.strip.at, 3, "up to the last one");
  assert.equal(style(r.lifted(), "left"), 4 * wide);
  r.drop(); r.settle();
  assert.deepEqual(r.ran("tab.move"), [{ id: "one", index: 5 }]);
});

test("a tab picked up at the end of a row that went sideways stays under the pointer, and goes only the way it's pulled", async () => {
  const r = await open({ names: MANY, active: "five" }), wide = r.narrow();
  r.row.strip.show(4, r.cx); r.settle(); assert.equal(r.row.strip.at, 3);
  r.press("five", 150); r.move(145);
  assert.equal(style(r.lifted(), "left"), 4 * wide - 5);
  r.settle(); r.draw(); assert.equal(r.row.strip.at, 3);
  r.drop(); assert.deepEqual(r.ran("tab.move"), []);
});

test("tabs that don't fit all get one width and go sideways, and a plain wheel still goes from tab to tab", async () => {
  const r = await open({ names: MANY }), wide = r.narrow(), look = () => { const tree = r.draw(); return MANY.map((id) => Boolean(style(find(tree, `tab-slot-${r.row.turn}-${id}`), "invisible"))); };
  const wheel = (x, y) => r.bar().on_scroll_wheel({ delta: { x: 20 * x, y: 20 * y }, delta_lines: { x, y }, touch_phase: "moved", modifiers: {} }, r.cx);
  assert.deepEqual(new Set(MANY.map((id) => style(r.tab(id), "w"))), new Set([wide - 4]), "whatever their names");
  assert.deepEqual(look(), [false, false, true, true, true], "with nothing cut");
  wheel(-3, 0); assert.deepEqual(look(), [false, false, false, false, false], "all there while it moves"); r.settle();
  assert.deepEqual(look(), [true, false, false, true, true]); assert.equal(style(find(r.draw(), "tab-strip"), "left"), -wide);
  assert.deepEqual([r.ran("tab.next"), r.ran("tab.prev")], [[], []], "which opens none");
  wheel(0, -3); assert.equal(r.ran("tab.next").length, 1); assert.equal(r.row.strip.at, 1);
  r.press("two", 50); r.move(80); wheel(-3, 0); assert.equal(r.row.strip.at, 1, "nor does it move under one that's dragged");
});

test("with less room tabs get narrower first, the wide ones before the rest", async () => {
  const names = ["hq", "customer-email-verification", "invoice-export-again"], r = await open({ names, active: "hq" }), most = () => names.map((id) => style(r.tab(id), "max_w"));
  r.row.wants.clear(); r.row.rowWidth = 760; const [cap] = most();
  assert.ok(cap >= 126 && cap < 200, String(cap)); assert.deepEqual(most(), [cap, cap, cap]); assert.equal(style(r.tab("hq"), "w") ?? null, null, "and hq is as wide as it was");
  assert.equal(find(r.draw(), "tab-list"), null, "with nothing to list");
});

test("a dropped tab is drawn in its new place before Herdr says so, and goes back if it never does", async () => {
  const r = await open(), order = () => Object.keys(r.aside());
  r.press("one", 50); r.move(130); r.drop();
  assert.deepEqual(order(), ["two", "one", "three"]);
  r.settle(); r.settle();
  assert.deepEqual(order(), NAMES);
});

test("the open tab comes into view, except while another is dragged and until it has landed", async () => {
  const r = await open({ names: MANY }), wide = r.narrow(), opened = (id, names = MANY) => { host.state.spaces = spacesOf(names, id); r.draw(); return r.row.strip.at; };
  assert.equal(opened("four"), 2); assert.equal(opened("three"), 2, "no further than it has to"); assert.equal(opened("one"), 0); r.settle();
  r.press("two", 50 + wide); r.move(90 + wide); assert.equal(opened("five"), 0);
  r.drop(); r.draw(); assert.equal(r.row.strip.at, 0);
  r.settle(); r.draw(); assert.equal(r.row.strip.at, 3, "and then it does");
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
  const press = (y) => find(r.draw(), "tab-strip").handlers["on_mouse_down left"](r.at(100, y, { bounds: { x: 0, y: 0, width: 300, height: 46 } }), { ...r.cx, stop_propagation: () => kept++ });
  press(28); assert.equal(kept, 1);
  press(5); assert.equal(kept, 1);
});

test("two quick presses on one tab rename it, and the second of two on a × doesn't rename the next", async () => {
  const r = await open(), down = (id, click_count) => r.tab(id).handlers["on_mouse_down left"](r.at(150, 28, { click_count }), r.cx);
  const asked = () => r.ran("openOverlay").map(({ props }) => props.command);
  down("two", 1); down("two", 2);
  assert.deepEqual(asked(), [{ name: "tab.rename", args: { id: "two" } }]);
  r.row.down(r.cx); down("two", 2); down("three", 2);
  assert.equal(asked().length, 1);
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
  const r = await open(), working = (id) => { host.state.panes = [{ pane: "p", tab: id, terminal: "k", status: "working", program: { name: "Claude Code", agent: true } }]; }, asked = () => r.ran("openOverlay").map(({ props }) => [props.close, props.id]);
  working("two"); r.settle();
  r.tab("two").handlers["on_mouse_down middle"](r.at(150), r.cx); r.tab("two").handlers["on_mouse_up middle"](r.at(150), r.cx);
  working("one"); r.settle();
  find(r.draw(), "close-one").handlers.on_click({}, r.cx);
  assert.deepEqual([asked(), r.ran("tab.close")], [[["tab", "two"], ["tab", "one"]], []]);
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
    const asked = () => r.ran("openOverlay").map((spec) => spec.props);
    assert.deepEqual([r.ran("tab.close"), asked()], [[], []], String(after));
    shut("two", 1); assert.deepEqual([r.ran("tab.close"), asked()], after ? [[], [{ close: "tab", id: "two" }]] : [[{ id: "two" }], []], "and a press of its own does, or asks where an agent waits on you");
  }
});

test("quick presses on the × close one tab after another, one with a mark too", async () => {
  const r = await open();
  for (const pane of host.state.panes) pane.status = "done";
  NAMES.forEach((id, i) => { host.state.spaces = spacesOf(NAMES, id); const el = find(r.tab(id), `close-${id}`).handlers; el["on_mouse_down left"](r.at(150, 28, { click_count: i + 1 }), r.cx); el.on_click({}, r.cx); });
  assert.deepEqual(r.ran("tab.close"), NAMES.map((id) => ({ id })));
});

test("with no room to spare a tab keeps its mark and has no ×, the open one too", async () => {
  const r = await open(); host.state.panes[0].status = "working"; host.state.panes[1].status = "blocked"; r.row.rowWidth = 175;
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
  r.row.wants.clear(); r.row.rowWidth = 400;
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
  assert.deepEqual(names.map((name) => /Current$/.test(text(find(list.render(cx), `hidden-tab-${name}`)))), [false, true], "the open one says so");
});

test("the count at the end lists every tab under itself, and turns red and says how many need you while one out of view does", async () => {
  const r = await open({ names: MANY }); r.narrow();
  const list = () => find(r.draw(), "tab-list"), look = () => [text(list()), style(list(), "bg"), findAll(list(), (n) => style(n, "bg") === color("needs_words")).length, list().tip], wide = r.row.strip.pitch;
  host.state.panes[0].status = host.state.panes[1].status = "blocked"; assert.deepEqual(look(), ["5", undefined, 0, "5 open tabs"], "both of those show");
  host.state.panes[2].status = "blocked"; assert.deepEqual(look(), ["2 of 5", `${color("needs_words")}29`, 1, "5 open tabs, 2 need you"], "all but the open one, as its list has them");
  assert.equal(r.row.strip.pitch, wide, "and no tab gets narrower for it");
  list().handlers["on_mouse_down left"](r.at(400), r.cx); list().handlers.on_click(null, r.cx);
  const [spec] = r.ran("openOverlay");
  assert.deepEqual(spec.props.hidden, MANY); assert.deepEqual(spec.at, { x: 400 - SHADE, y: 60 - SHADE }, "less the room its shadow takes");
});

test("a tab is tinted while it needs you, and the open one has only the dot", async () => {
  const r = await open(), tint = (id) => style(r.tab(id), "bg"), dots = (id) => findAll(r.tab(id), (n) => style(n, "bg") === color("needs_words")).length;
  assert.equal(tint("two"), undefined);
  host.state.panes[0].status = host.state.panes[1].status = "blocked"; host.state.panes[2].status = "working";
  assert.deepEqual([tint("two"), style(r.tab("two"), "text_color")], [`${color("needs_words")}29`, "#foreground"], "in the usual words");
  assert.deepEqual(["one", "two", "three"].map(dots), [1, 1, 0]);
  assert.deepEqual([tint("one"), tint("three")], ["#background", undefined], "the open one stays joined to its sheet");
});

test("resting on an agent's tab asks the sidebar for the agents and opens its card", async () => {
  const r = await open({ terminals: [{ address: "k-two", name: "two", report: { msg: "Push it?" } }] });
  host.state.panes[1].status = "blocked";
  const rest = (on) => find(r.draw(), "row-card-two").handlers.on_hover(on, r.cx), inside = () => text(find(r.draw(), "card-two-inside"));
  assert.equal(r.tab("two").tip, undefined, "no tooltip over it");
  assert.equal(host.state.shared["tc.tabs.asks"], undefined);
  rest(true); r.settle(); r.draw(); r.settle();
  assert.equal(host.state.shared["tc.tabs.asks"], true);
  const known = inside();
  assert.match(known, /Needs you.*Push it\?/, "what the tab knows, until the sidebar has said more");
  host.state.shared["tc.side.tab-agents"] = [{ address: "k-two", name: "two", state: "blocked", says: "Push it to main?", task: "Stop the flicker", work: [], did: [] }];
  assert.equal(inside(), known, "one that's up doesn't grow as the answer comes");
  rest(false); r.settle(); r.settle(); r.draw(); rest(true); r.settle(); r.draw(); r.settle();
  assert.match(inside(), /Stop the flicker.*Push it to main\?/);
  rest(false); r.settle(); r.settle(); r.draw();
  assert.equal(host.state.shared["tc.tabs.asks"], null, "and it stops asking");
});

test("the list of tabs starts with the ones that need you, and opens on the first of them or else on the open one", async () => {
  host.reset({ spaces: spacesOf(NAMES, "one"), panes: [{ tab: "two", terminal: "k2", program: claude, status: "working" }, { tab: "three", terminal: "k3", program: claude, status: "blocked" }], props: { hidden: ["two", "three"], overlay: "o" }, settings: { zoom: 1 } });
  const { default: Tabs } = await loadMod("tc-tabs/main.js"), list = new Tabs(), cx = { focus_handle: () => ({ focus() {} }), spawn() {}, timer: { after() {} }, notify() {} };
  list.init(null, cx);
  assert.deepEqual(findAll(list.render(cx), (n) => /^hidden-tab-\w+$/.test(n.elementId ?? "")).map((n) => n.elementId), ["hidden-tab-three", "hidden-tab-two"]);
  assert.equal(list.menu.at, 0);
  host.state.spaces = spacesOf(NAMES, "three"); host.state.props = { hidden: NAMES, overlay: "o" }; list.init(null, cx);
  assert.equal(list.menu.at, 2, "the open one asks in its own sheet");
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
  assert.deepEqual([host.ran.length, host.ran[1][1].mod], [2, "tc-ask"], "asks about one at work");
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

test("the keys that close or rename something ask too, since they come through the row of tabs", async () => {
  const r = await open({ agents: [{ address: "k-one", status: "working" }], terminals: [{ address: "k-one" }] });
  let listen; r.row.init(null, { ...r.cx, spawn: (fn) => { listen ??= fn; } }); listen(r.cx);
  host.command("close-tab"); await new Promise((done) => setImmediate(done));
  host.command("tc-tabs.rename-tab"); await new Promise((done) => setImmediate(done));
  assert.deepEqual(r.ran("openOverlay").map(({ props }) => props.close ?? props.command.name), ["tab", "tab.rename"]);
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
  assert.deepEqual(at(700), [120, "", true], "the panels lose their words first");
  assert.equal(at(530)[0] < 120, true, "then it gets narrower, and the panels stay"); assert.ok(find(r.draw(), "panel-changes"));
  assert.equal(text(find(r.draw(), "tab-list")), "15", "so the count of all the tabs does too");
  assert.ok(find(r.draw(), "close-t0"), "and the one tab there's room for keeps its ×");
  assert.deepEqual([at(395), at(380)], [[10, "", true], [10, "", false]], "to what there always is, and then they go");
  assert.equal(at(200)[0], 0, "a sliver has only its tab");
});

test("the open tab keeps its least width and its × for as long as anything else is in the row", async () => {
  for (const many of [1, 2, 3, 5, 16]) {
    const names = Array.from({ length: many }, (_, i) => `t${i}-with-a-longer-name`), r = await open({ names, active: names[0], window: { buttons: true, platform: "windows" } });
    for (let width = 1300, before = 2; width >= 300; width -= 2) {
      r.row.rowWidth = width; const row = r.draw(), files = find(row, "panel-files"), now = files ? (text(files) ? 2 : 1) : 0, { pitch } = r.row.strip;
      assert.ok(now <= before, `the panels don't come back, ${many} tabs at ${width}`); before = now;
      if (files || find(row, "tab-list")) assert.ok(find(row, `close-${names[0]}`) && (!pitch || pitch >= 130), `${many} tabs at ${width}, each ${pitch}`);
    }
  }
});

test("the open list keeps its order when another tab starts to need you", async () => {
  host.reset({ spaces: spacesOf(NAMES, "one"), panes: NAMES.map((tab) => ({ tab, terminal: `k-${tab}`, program: claude, status: tab === "two" ? "blocked" : "working" })), props: { hidden: NAMES, overlay: "o" }, settings: { zoom: 1 } });
  const { default: Tabs } = await loadMod("tc-tabs/main.js"), list = new Tabs(), cx = { focus_handle: () => ({ focus() {} }), spawn() {}, timer: { after() {} }, notify() {} }; list.init(null, cx);
  const rows = () => findAll(list.render(cx), (n) => /^hidden-tab-\w+$/.test(n.elementId ?? "")).map((n) => n.elementId.slice(11));
  assert.deepEqual(rows(), ["two", "one", "three"]);
  host.state.panes[1].status = "working"; host.state.panes[2].status = "blocked";
  assert.deepEqual(rows(), ["two", "one", "three"]);
  assert.equal(findAll(find(list.render(cx), "hidden-tab-three"), (n) => style(n, "bg") === color("needs_words")).length, 1, "with its dot");
});

test("a card goes when the row moves, on a middle press, and with the agent it was about", async () => {
  const setup = async () => {
    const r = await open({ names: MANY, terminals: MANY.map((id) => ({ address: `k-${id}`, name: id, state: "live" })) }); r.narrow();
    find(r.draw(), "row-card-two").handlers.on_hover(true, r.cx); r.settle(); r.draw(); assert.equal(host.state.shared["tc.tabs.asks"], true); return r;
  };
  const gone = (r) => { r.draw(); r.draw(); assert.deepEqual([r.row.cards.on, host.state.shared["tc.tabs.asks"]], [null, null]); };
  let r = await setup(); r.bar().on_scroll_wheel({ delta: { x: -60, y: 0 }, delta_lines: { x: -3, y: 0 }, touch_phase: "moved", modifiers: {} }, r.cx); r.draw(); r.settle(); gone(r);
  r = await setup(); r.tab("two").handlers["on_mouse_down middle"](r.at(50), r.cx); gone(r);
  r = await setup(); host.state.panes[1].program = { name: "pwsh", shell: true, icon: "shell.svg" }; gone(r);
});

test("a tab that takes another name keeps its width while the pointer is on the row, and has its own once it's gone", async () => {
  const r = await open(), wide = (id) => style(r.tab(id), "w"), name = (now) => { host.state.spaces[0].tabs[1].name = now; };
  r.draw().handlers.on_hover(true, r.cx); r.draw();
  name("a much longer name than it had");
  assert.equal(text(r.tab("two")), "a much longer name than it had", "it says so at once");
  assert.deepEqual(NAMES.map(wide), [96, 96, 96]);
  r.size(); // Nor is that width taken for the one its new name wants.
  assert.equal(r.row.wants.get("a much longer name than it had|false|14"), undefined);
  r.draw().handlers.on_hover(false, r.cx);
  assert.deepEqual(NAMES.map(wide), [undefined, undefined, undefined]);
  r.draw().handlers.on_hover(true, r.cx); r.draw(); host.state.spaces[0].tabs.pop();
  assert.equal(wide("one"), 96, "one that closes leaves the others as wide");
});

test("a pointer that stays still, as one that left the window over the row does, lets the tabs go until it moves there again", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1e12 });
  const r = await open(), kept = () => style(r.tab("one"), "w") !== undefined;
  r.draw().handlers.on_hover(true, r.cx); r.draw(); assert.equal(kept(), true);
  t.mock.timers.tick(6000); r.move(120); t.mock.timers.tick(6000); r.settle(); assert.equal(kept(), true, "it moved meanwhile");
  t.mock.timers.tick(6000); r.settle(); assert.equal(kept(), false);
  r.move(130); assert.equal(kept(), true);
  r.draw().handlers.on_hover(false, r.cx); r.move(600); assert.equal(kept(), false, "and off the row it keeps nothing");
});

test("tabs not measured yet, as after a reload, aren't kept at any width", async () => {
  const r = await open(); r.row.widths.clear(); r.row.rowWidth = undefined;
  r.draw().handlers.on_hover(true, r.cx); r.draw();
  assert.equal(style(r.tab("one"), "w"), undefined);
});

test("tabs that go sideways still do with the pointer on the row", async () => {
  const r = await open({ names: MANY }), wide = r.narrow(), laid = () => [r.row.strip.whole, r.row.strip.pitch];
  const before = laid(); r.draw().handlers.on_hover(true, r.cx); r.draw();
  assert.deepEqual(laid(), before); assert.equal(style(r.tab("one"), "w"), wide - 4);
});

test("a tab's mark that grows is measured again, so the row has room for it", async () => {
  const r = await open(), docs = (...paths) => { host.state.shared["tc.docs.needs"] = paths.map((path) => ({ path, title: path, at: Date.now() })); };
  host.state.panes[1] = { tab: "two", mod: "tc-docs", name: "Docs" }; host.state.shared["tc.docs.shows"] = { two: "docs" }; docs("a"); r.size();
  const had = r.row.wants.size; docs("a", "b"); r.size();
  assert.equal(r.row.wants.size, had + 1, "one with a count isn't as wide as one with a dot");
});

// A row of vim tabs, which have no card, each laid out as wide as `wide` or as it's drawn. `total` is what they take in all.
async function crowded(names, rowWidth, wide = null) {
  const r = await open({ names, active: names[0] }), ids = () => host.state.spaces[0].tabs.map((tab) => tab.id), of = (id) => style(r.tab(id), "w") ?? style(r.tab(id), "max_w");
  for (const pane of host.state.panes) pane.program = { name: "vim", icon: "vim.svg" };
  r.row.wants.clear(); r.row.rowWidth = rowWidth; r.draw();
  const lay = () => { for (const el of findAll(r.draw(), (n) => /^tab-slot-/.test(n.elementId ?? ""))) el.handlers.on_size_change({ width: (wide ?? of(el.elementId.split("-").at(-1)) + 4) + 14 }, r.cx); };
  lay();
  return { ...r, of, lay, total: () => ids().reduce((sum, id) => sum + of(id) + 4, 0), over: (on) => { r.draw().handlers.on_hover(on, r.cx); r.draw(); }, resize: (width) => r.draw().handlers.on_size_change({ width }, r.cx) };
}
const LONG = ["one", "two", "three", "four"].map((n) => `a rather long tab name ${n}`);

test("a window made narrower with the pointer on the row takes its tabs in with it", async () => {
  const r = await crowded(LONG, 1900, 235); r.over(true); r.resize(1080);
  const on = r.total(); r.over(false);
  assert.equal(on, r.total());
});

test("closing one of a row that went sideways leaves no tab out of reach", async () => {
  const names = Array.from({ length: 10 }, (_, i) => `t${i}`), r = await crowded(names, 1400);
  for (let width = 1400; !r.row.strip.pitch; width -= 10) { r.row.rowWidth = width; r.draw(); }
  r.lay(); r.over(true);
  host.state.spaces[0].tabs.pop(); r.draw();
  assert.equal(style(r.tab("t1"), "w"), undefined, "kept at that one width, the last would be past the end");
});

test("a cut name has its tooltip with the pointer on the row, and a whole one has none", async () => {
  const names = ["one", "two", "six", "ten"].map((n) => `settings page ${n}`), r = await crowded(names, 960), tip = () => Boolean(r.tab(names[1]).tip);
  assert.ok(!r.row.strip.pitch && r.of(names[1]) < 160, "cut by the room, not by the most a name takes"); assert.equal(tip(), true); r.over(true); assert.equal(tip(), true);
  const whole = await open(); for (const pane of host.state.panes) pane.program = { name: "vim", icon: "vim.svg" };
  whole.draw().handlers.on_hover(true, whole.cx); whole.draw(); assert.ok(!whole.tab("two").tip);
});

test("a tab too narrow for its usual insides doesn't get them under the pointer", async () => {
  const r = await crowded(["settings page"], 180), inset = () => style(r.tab("settings page"), "pl");
  const had = inset(); assert.equal(had, 4); r.over(true); assert.equal(inset(), had);
});
