import test from "node:test";
import assert from "node:assert/strict";
import { find, findAll, focus_handle, host, loadMod, text } from "../../test/fake-host.mjs";

const SPACE = { id: "s1", active: true, folder: "/code/api", tabs: [{ id: "t1" }] };
const PANE = { pane: "p1", tab: "t1", terminal: "k1", cwd: "/code/api", focused: true };
const agent = (key, installed = true) => ({ key, name: key, icon: `${key}.svg`, tint: true, installed, run: [key] });

// A menu as the popup draws it, with what it asks for answered.
async function open(props, state = {}) {
  host.reset({ props: { overlay: "o1", ...props }, spaces: [SPACE], panes: [PANE], terminals: [{ address: "k1" }], ...state });
  const { default: Menu } = await loadMod("tc-menu/main.js"), menu = new Menu(), work = [], after = [];
  const cx = { focus_handle, notify() {}, stop_propagation() {}, spawn: (fn) => work.push(fn(cx)), timer: { after: (_ms, fn) => after.push(fn) } };
  menu.init(null, cx);
  await Promise.all(work);
  const draw = () => menu.render(cx), rows = () => findAll(draw(), (n) => /^menu-/.test(n.elementId ?? "") && !/-(shade|lift|lit|tip)$/.test(n.elementId));
  return {
    menu, draw, over: () => after.splice(0).forEach((fn) => fn(cx)), names: () => rows().map((row) => text(row)), ran: () => host.ran.map(([name, args]) => [name, args]),
    click: (id) => find(draw(), id).handlers.on_click?.({}, cx),
    keys: (...keys) => { for (const key of keys) find(draw(), "tc-menu").handlers.on_key_down({ key, modifiers: {} }, cx); },
  };
}
const git = (top, common) => async (_cmd, args) => ({ code: 0, stdout: `${args.includes("--show-toplevel") ? top : common}\n`, stderr: "" });

test("a terminal's menu acts on the one that was clicked, and leaves out the pane's rows where it has none", async () => {
  const menu = await open({ tab: "pane", target: { pane: "p1", terminal: "k1" } });
  assert.deepEqual(menu.names(), ["Rename", "Split right", "Split down", "Zoom", "Send right-clicks to pane", "Close pane"]);
  menu.click("menu-pane.split-down");
  assert.deepEqual(menu.ran(), [["pane.split", { direction: "down", pane: "p1" }]]);
  const loose = await open({ tab: "pane", target: { pane: "block", terminal: "k1" } });
  assert.deepEqual(loose.names(), ["Send right-clicks to pane"]);
});

test("a terminal that takes its own right-clicks, and one an agent started, say so", async () => {
  const menu = await open({ tab: "pane", target: { pane: "block", terminal: "k1" } }, { terminals: [{ address: "k1", parent: "k0", labels: { "herdr.right-click": "program" } }, { address: "k0", name: "nav" }] });
  assert.deepEqual(menu.names(), ["Use Herdr right-click menu", "Send back to nav"]);
  menu.click("menu-terminal.right_click-menu");
  assert.deepEqual(menu.ran(), [["terminal.right_click", { terminal: "k1", to: "menu" }]]);
  const helper = await open({ tab: "pane", target: { pane: "block", terminal: "k1" } }, { terminals: [{ address: "k1", parent: "k0" }, { address: "k0", name: "hq", state: "live", labels: { "tc.agent": "hq" } }] });
  assert.ok(helper.names().includes("Send back to HQ"));
});

test("a space's menu has the worktree rows its checkout calls for", async () => {
  const names = async (target, state) => (await open({ tab: "space", target: { id: "s1", ...target } }, state)).names();
  assert.deepEqual(await names({ git: null }), ["Rename", "Color", "Close space"]);
  assert.deepEqual(await names({ git: "main" }), ["Rename", "New worktree", "Open worktree", "Color", "Close space"]);
  assert.deepEqual(await names({ git: "linked" }), ["Rename", "New worktree", "Open worktree", "Remove worktree", "Color", "Close space"]);
  // The sidebar didn't know yet, so the menu asks.
  assert.equal((await names({}, { exec: git("/code/api", "/code/api/.git") })).includes("New worktree"), true);
  assert.equal((await names({}, { exec: git("/code/nav", "/code/api/.git") })).includes("Remove worktree"), true);
  assert.equal((await names({})).includes("New worktree"), false, "nor does git");
});

test("Remove worktree asks about an agent at work there before Herdr's own box opens", async () => {
  const pressed = async (status) => { const menu = await open({ tab: "space", target: { id: "s1", git: "linked" } }, { spaces: [{ ...SPACE, name: "shop" }], panes: [{ ...PANE, program: { name: "Claude Code", agent: true }, status }] }); menu.click("menu-worktree-remove"); return menu.ran().map(([, spec]) => [spec.mod, spec.props]); };
  assert.deepEqual(await pressed("working"), [["tc-ask", { close: "worktree", id: "s1" }]]);
  assert.deepEqual(await pressed("done"), [["worktree", { space: "s1", action: "remove" }]]);
});

test("a press in the room its shadow takes closes it, and one on the menu doesn't", async () => {
  const menu = await open({ tab: "tab", target: { id: "t1", space: "s1" } });
  let stopped = 0;
  for (const button of ["left", "right"]) find(menu.draw(), "tc-menu").handlers[`on_mouse_down ${button}`]({}, { stop_propagation: () => stopped++ });
  assert.deepEqual([stopped, host.state.closed], [2, undefined]);
  menu.draw().handlers["on_mouse_down left"]({}, {});
  assert.equal(host.state.closed, "o1");
});

test("a space's color is picked by hand or by the arrow keys, and Escape folds the colors first", async () => {
  const menu = await open({ tab: "space", target: { id: "s1", git: null } }, { shared: { "space.colors": { s2: "ansi1" } } });
  assert.equal(find(menu.draw(), "swatch-ansi4"), null);
  menu.click("menu-color"); menu.click("swatch-ansi4");
  assert.deepEqual(host.state.shared["space.colors"], { s2: "ansi1", s1: "ansi4" });
  menu.over(); menu.keys("escape");
  assert.ok(find(menu.draw(), "swatch-ansi4"), "still there while they close");
  menu.over();
  assert.equal(find(menu.draw(), "swatch-ansi4"), null);
  menu.keys("enter", "right", "right", "enter"); // Still on Color, from the click.
  assert.equal(host.state.shared["space.colors"].s1, "ansi3");
});

const PAGES = ["Home", "Agents", "Docs", "Activity", "Files", "Changes"];
test("the + menu starts an agent by click or by its number, and one that isn't installed can't be picked", async () => {
  const known = [agent("claude"), agent("opencode"), agent("codex", false), agent("pi", false), agent("amp", false)];
  const menu = await open({ tab: "new" }, { shared: { "new-menu.agents": { "": known } }, knownAgents: known });
  assert.deepEqual(menu.names(), ["Terminal", "claude1", "opencode2", "codexnot installed", "pinot installed", ...PAGES, "New space", "New worktree", "Open worktree"]);
  menu.keys("2");
  menu.click("menu-agent-codex"); menu.keys("3");
  assert.deepEqual(menu.ran(), [["tab.new", { space: "s1", argv: ["opencode"] }]]);
});

test("the arrow keys go past what can't be picked and round the ends, and nothing is lit until one is pressed", async () => {
  const known = [agent("claude"), agent("codex", false)], menu = await open({ tab: "new" }, { knownAgents: known });
  menu.keys("enter"); assert.deepEqual(menu.ran(), []);
  menu.keys("down", "down", "down", "enter");
  assert.deepEqual(menu.ran().at(-1), ["tab.new", { mod: "tc-docs", name: "Home" }], "Terminal, claude, then past codex");
  const up = await open({ tab: "tab", target: { id: "t1", space: "s1" } }, { spaces: [{ ...SPACE, tabs: [{ id: "t1" }, { id: "t2" }] }] });
  up.keys("up", "enter");
  assert.deepEqual(up.ran(), [["tab.close", { id: "t1" }]]);
});

test("Rename asks in our own box, for a pane, a tab and a space", async () => {
  for (const [tab, target, args] of [["pane", { pane: "p1", terminal: "k1" }, { pane: "p1" }], ["tab", { id: "t1", space: "s1" }, { id: "t1" }], ["space", { id: "s1", git: null }, { id: "s1" }]]) {
    const menu = await open({ tab, target });
    menu.click(`menu-${tab}.rename-`);
    assert.deepEqual(menu.ran().map(([name, { props }]) => [name, props.command]), [["openOverlay", { name: `${tab}.rename`, args }]]);
  }
});

test("Close pane, tab and space ask before they end an agent at work", async () => {
  const state = { spaces: [{ id: "s1", name: "api", tabs: [{ id: "t1" }, { id: "t2" }] }], panes: [{ pane: "p1", tab: "t1", terminal: "k1", status: "working", program: { name: "Claude Code", agent: true } }] };
  for (const [tab, target] of [["pane", { pane: "p1", terminal: "k1" }], ["tab", { id: "t1", space: "s1" }], ["space", { id: "s1", git: null }]]) {
    const menu = await open({ tab, target }, state);
    menu.keys("up", "enter");
    assert.deepEqual(menu.ran().map(([name, { props }]) => [name, props.close]), [["openOverlay", tab === "pane" ? "tab" : tab]]); // Alone in its tab, it takes the tab with it.
  }
});

test("Enter picks the row that was lit, though agents came in above it meanwhile", async () => {
  const menu = await open({ tab: "new" }, { knownAgents: [] });
  menu.keys("down", "down");
  menu.menu.agents = [agent("claude"), agent("opencode")];
  menu.keys("enter");
  assert.deepEqual(menu.ran().at(-1), ["tab.new", { mod: "tc-docs", name: "Home" }]);
});

test("the + menu opens a page in a tab, and goes to the tab this space has for it already", async () => {
  const tabs = ["t1", "t2", "t3", "t4"].map((id) => ({ id })), page = (tab, mod) => ({ pane: `p-${tab}`, tab, mod });
  const space = { spaces: [{ id: "s1", name: "api", active: true, tabs }], focused: { tab: "t1", pane: "p1" } }, term = { pane: "p1", tab: "t1", terminal: "k1", cwd: "/code/api" };
  const pick = async (row, state = {}) => { const menu = await open({ tab: "new" }, { ...space, panes: [term], ...state }); menu.click(`menu-page-${row}`); return menu.ran(); };
  assert.deepEqual(await pick("docs"), [["tab.new", { mod: "tc-docs", name: "Docs" }]]);
  // Another page keeps its tab, one beside a terminal isn't a tab of its own, and the one on screen already is where you are.
  const shows = { "tc.docs.shows": { t1: "docs", t2: "home", t3: "docs" } };
  const panes = [term, page("t2", "tc-docs"), page("t3", "tc-docs")];
  assert.deepEqual(await pick("activity", { panes, shared: shows }), [["tab.new", { mod: "tc-docs", name: "Activity" }]]);
  assert.deepEqual(await pick("docs", { panes: [term, page("t1", "tc-docs"), page("t3", "tc-docs")], shared: shows }), [["tab.select", { id: "t3" }]]);
  assert.deepEqual(await pick("docs", { panes, shared: shows, focused: { tab: "t3", pane: "p-t3" } }), []);
  // Docs is its list, there too, and not the doc it was left on.
  assert.deepEqual([host.state.shared["tc.docs.open"].tab, host.state.shared["tc.docs.open"].path], ["t3", null]);
});

test("the + menu opens Files and Changes in a tab, on the folder of the terminal it was opened from", async () => {
  const tabs = ["t1", "t2"].map((id) => ({ id })), term = { pane: "p1", tab: "t1", terminal: "k1", cwd: "/code/api" };
  const space = { spaces: [{ id: "s1", name: "api", active: true, tabs }], focused: { tab: "t1", pane: "p1" } };
  const pick = async (row, state = {}) => { const menu = await open({ tab: "new" }, { ...space, panes: [term], ...state }); menu.click(`menu-page-${row}`); return menu.ran(); };
  assert.deepEqual(await pick("files"), [["tab.new", { mod: "tc-files", name: "Files" }]]);
  const { at, ...from } = host.state.shared["tc-files.tabFrom"];
  assert.deepEqual(from, { cwd: "/code/api", on: null, target: "k1" });
  assert.deepEqual(await pick("changes", { panes: [term, { pane: "p2", tab: "t2", mod: "tc-changes" }] }), [["tab.select", { id: "t2" }]]);
  assert.deepEqual(await pick("changes", { panes: [{ pane: "p2", tab: "t2", mod: "tc-changes" }], focused: { tab: "t2", pane: "p2" } }), []);
  // From a page there's no folder to hand on, so it takes the space's.
  await pick("changes", { panes: [{ pane: "p1", tab: "t1", mod: "tc-docs" }], shared: {} });
  assert.equal(host.state.shared["tc-changes.tabFrom"], undefined);
});

test("a tooltip's words and a space's branch are copied as they are, and with no branch there's no row for one", async () => {
  const copied = async (props, state) => { const menu = await open(props, state), said = []; menu.menu.choose(menu.menu.rows({}).find((row) => row.copies), { write_to_clipboard: (words) => said.push(words) }); return [menu.names(), said, host.state.closed]; };
  assert.deepEqual(await copied({ tab: "copy", target: { label: "Copy path", words: "a dir/b_c.js" } }), [["Copy path"], ["a dir/b_c.js"], "o1"]);
  const [names, said] = await copied({ tab: "space", target: { id: "s1", git: "main" } }, { panes: [{ ...PANE, branch: "me/nav_fix" }] });
  assert.deepEqual([names.slice(0, 2), said], [["Rename", "Copy branch name"], ["me/nav_fix"]]);
});
