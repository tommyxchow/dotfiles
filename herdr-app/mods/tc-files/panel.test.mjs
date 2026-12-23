import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { host, loadMod, style, kids, find, findAll, fontOf, icons, text, theme } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { InputState } from "../../test/fake-modules/gpui-base.mjs";
import { ROW, BAR, BESIDE_AT, dress, mix } from "../../shared/look.js";

const cx = { timer: { every() {}, after() {} }, theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }), spawn() {}, notify() {}, stop_propagation() {}, focus_handle: () => ({}) };

async function render(props, state = {}) {
  host.reset({ props, ...state });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init(props, cx);
  return panel.render(undefined, cx);
}

test("inside the layout's sheet the panel is bare, under a header in the shared bar height", async () => {
  const root = await render({ bare: true });

  assert.equal(style(root, "bg"), undefined, "a bare panel draws no fill of its own");
  assert.equal(style(root, "border_1"), undefined, "a bare panel draws no border");
  assert.equal(style(kids(root)[0], "h"), BAR, "one bar, its line included");
});

test("the Go to file box's icon and count sit 14px in, where the rows start and their counts end", async () => {
  const root = await render({ bare: true }, { spaces: [{ id: "s1", name: "api", active: true, folder: "C:/repos/api" }] });
  const box = find(root, "quick-open");

  // 6px outside the box, its 1px border, then 7px: the list's 6px padding plus a row's 8px.
  assert.deepEqual([style(box, "pl"), style(box, "pr")], [7, 7]);
  assert.equal(style(box, "border_1"), true);
});

test("opened as a tab of its own, the panel keeps a filled background", async () => {
  const root = await render({});

  assert.equal(style(root, "bg"), theme().background);
});

test("a tab starts on the folder it was opened from, once, and the panel at the side doesn't take that", async () => {
  const given = () => ({ "tc-files.tabFrom": { cwd: "C:/repos/web", on: null, target: "k1", at: Date.now() } }), space = [{ id: "s1", name: "api", active: true, folder: "C:/repos/api", tabs: [{ id: "tb1" }] }];
  const on = { spaces: space, panes: [{ pane: "p1", tab: "tb1", mod: "tc-files" }], focused: { tab: "tb1", pane: "p1" } };
  const start = async (props, shared) => { host.reset({ props, ...on, shared }); const { default: Panel } = await loadMod("tc-files/main.js"), panel = new Panel(); panel.init(props, cx); return panel.location().cwd; };
  assert.equal(await start({}, given()), "C:/repos/web");
  assert.equal(host.state.shared["tc-files.tabFrom"], null);
  assert.equal(await start({ bare: true }, given()), "C:/repos/api");
  assert.equal(await start({}, { "tc-files.tabFrom": { cwd: "C:/repos/web", at: Date.now() - 60_000 } }), "C:/repos/api", "one left over from a tab that never opened");
});

test("the Go to file box is there before git has answered, so the tree doesn't jump down when it does", async () => {
  const root = await render({ bare: true }, { spaces: [{ id: "s1", name: "api", active: true, folder: "C:/repos/api" }] });

  assert.ok(find(root, "quick-open"), "the box shows while the first folder loads");
});

// Live agents, one per checkout under C:/repos, with each checkout already found.
function agentsIn(...sessions) {
  return {
    terminals: sessions.map(({ address, title, started, status = "idle" }) => ({ address, state: "live", report: {}, program: { key: "claude", name: "Claude Code" }, cwd: `C:/repos/${address}`, title, created_ms: started, status })),
    localStorage: { roots: JSON.stringify(sessions.map(({ address }) => [JSON.stringify([null, `C:/repos/${address}`]), `C:/repos/${address}`])) },
  };
}
async function panelWith(state) {
  host.reset({ props: { bare: true }, ...state });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  return panel;
}
// Opened the way a press opens it, through the popover, then shut again.
const openMenu = (panel, menu) => { find(panel.render(cx), menu.id).handlers.on_open_change(true, cx); const root = panel.render(cx); menu.open = false; return root; };
const rowIds = (root, menu) => kids(find(root, `${menu}-rows`)).map((row) => kids(row).find((n) => n.elementId).elementId);

test("the session menu lists Follow the active pane, then each session in the order it started, not by name or address", async () => {
  const panel = await panelWith(agentsIn(
    { address: "t5", title: "✳ Alpha", started: 1796515058000 },
    { address: "t2", title: "✳ Zeta", started: 1796515050000 },
    { address: "t9", title: "✳ Mid", started: 1796515054000, status: "working" },
  ));

  const root = openMenu(panel, panel.picker.menu);

  assert.deepEqual(rowIds(root, "session-menu"), ["session-follow", "session-t2", "session-t9", "session-t5"]);
  assert.equal(text(find(root, "session-t2")), "Zetat2", "its name, then its folder");
  assert.equal(find(panel.render(cx), "session-menu-list"), null, "closed, only the button draws");
});

test("picking a session shows it with a pin and closes the menu, and Follow the active pane lets go", async () => {
  const panel = await panelWith({ ...agentsIn({ address: "t1", title: "✳ First", started: 1 }, { address: "t2", title: "✳ Second", started: 2 }), focused: { terminal: "t1", cwd: "C:/repos/t1" } });
  const checked = () => { const root = openMenu(panel, panel.picker.menu); return rowIds(root, "session-menu").filter((id) => findAll(find(root, id), (n) => n.kind === "svg" && n.arg.endsWith("/check.svg")).length); };
  const button = () => find(panel.render(cx), "session-menu-button"), pinned = () => findAll(button(), (n) => n.kind === "svg" && n.arg.endsWith("/pin.svg")).length === 1;
  const pick = (id) => { panel.picker.menu.open = true; find(panel.render(cx), id).handlers.on_click({}, cx); };
  assert.equal(text(button()), "First", "following the focused pane");
  assert.equal(pinned(), false);
  assert.deepEqual(checked(), ["session-follow"]);

  pick("session-t2");

  assert.equal(panel.pinned, "t2");
  assert.equal(panel.picker.menu.open, false);
  assert.equal(text(button()), "Second");
  assert.equal(pinned(), true);
  assert.deepEqual(checked(), ["session-t2"]);
  assert.equal(button().tip, "Stays on Second, in t2");

  pick("session-follow");
  assert.equal(panel.pinned, null);
  assert.equal(text(button()), "First");
});

test("the arrow keys walk a menu's rows, wrapping at both ends, and Enter picks one", async () => {
  const panel = await panelWith(agentsIn({ address: "t1", title: "✳ First", started: 1 }, { address: "t2", title: "✳ Second", started: 2 }));
  const menu = panel.picker.menu;
  menu.setOpen(true, cx);
  const list = () => find(panel.render(cx), "session-menu-list");
  const press = (key) => list().handlers.on_key_down({ key }, cx);
  assert.equal(style(list(), "track_focus"), menu.handle, "the open list holds the keyboard");

  press("enter");
  assert.equal(menu.open, true, "with no row chosen, Enter does nothing");
  press("up");
  assert.equal(style(find(panel.render(cx), "session-t2"), "bg"), dress(theme()).selected, "up starts from the last row");
  press("down"); press("down");
  press("enter");

  assert.equal(panel.pinned, "t1");
  assert.equal(menu.open, false);
});

test("a menu is the popover's to open and close, holds its keyboard, and lines up with its button", async () => {
  const panel = await panelWith(agentsIn({ address: "t1", title: "✳ First", started: 1 }));
  for (const [menu, corner] of [[panel.picker.menu, "top_left"], [panel.viewMenu, "top_right"]]) {
    const popover = () => find(panel.render(cx), menu.id);
    assert.deepEqual([style(popover(), "open"), style(popover(), "anchor")], [false, corner]);
    assert.equal(style(popover(), "track_focus"), menu.handle, "opening gives its list the keyboard");

    popover().handlers.on_open_change(true, cx);
    assert.equal(style(popover(), "open"), true);
    find(panel.render(cx), `${menu.id}-list`).handlers.on_key_down({ key: "down" }, cx);
    assert.equal(menu.at, 0);

    popover().handlers.on_open_change(false, cx);
    assert.equal(style(popover(), "open"), false);
    popover().handlers.on_open_change(true, cx);
    assert.equal(menu.at, -1, "it opens with no row chosen");
    menu.setOpen(false, cx);
  }
});

test("an open menu keeps every key from the panel behind it, scrolls to the arrow keys' row, and shuts on Escape", async () => {
  const panel = await panelWith(agentsIn({ address: "t1", title: "✳ First", started: 1 }));
  const menu = panel.picker.menu, scrolled = [];
  menu.scroll.scroll_to_item = (i) => scrolled.push(i);
  menu.setOpen(true, cx);
  const press = (key) => { let stopped = false; find(panel.render(cx), "session-menu-list").handlers.on_key_down({ key }, { ...cx, stop_propagation() { stopped = true; } }); return stopped; };

  assert.deepEqual(["down", "down", "p", "f", "enter"].map((key) => press(key)), [true, true, true, true, true]);
  assert.deepEqual(scrolled, [0, 1]);
  menu.setOpen(true, cx);
  assert.equal(press("escape"), true);
  assert.equal(menu.open, false);
});

test("a menu left open by a switch to another tab is shut on the way back", async () => {
  const menu = (await panelWith({})).viewMenu;
  let focused = false;
  menu.handle = { is_focused: () => focused };
  menu.setOpen(true, cx);

  menu.closeIfLeft(cx);
  assert.equal(menu.open, true, "it may not have the keyboard yet");
  focused = true; menu.closeIfLeft(cx);
  assert.equal(menu.open, true);
  focused = false; menu.closeIfLeft(cx);

  assert.equal(menu.open, false);
});

test("the panel's timer shuts a menu left open by a switch to another tab", async () => {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel(), ticks = [];
  let focused = true;
  const live = { ...cx, focus_handle: () => ({ is_focused: () => focused }), timer: { every: (_ms, fn) => ticks.push(fn), after() {} } };
  panel.init({ bare: true }, live);
  for (const menu of [panel.picker.menu, panel.viewMenu]) {
    focused = true;
    menu.setOpen(true, live);
    ticks.forEach((tick) => tick(live));
    assert.equal(menu.open, true, "in use");
    focused = false;
    ticks.forEach((tick) => tick(live));
    assert.equal(menu.open, false);
  }
});

test("many sessions scroll inside the menu, and it stays inside a narrow panel", async () => {
  const panel = await panelWith(agentsIn(...Array.from({ length: 30 }, (_, i) => ({ address: `t${i}`, title: `✳ Worker number ${i} on a long task`, started: i }))));
  panel.width = 280;

  const root = openMenu(panel, panel.picker.menu);

  assert.equal(rowIds(root, "session-menu").length, 31);
  assert.equal(style(find(root, "session-menu-rows"), "max_h"), 18 * ROW + 4, "18 rows, and the room over the first and under the last");
  assert.equal(style(find(root, "session-menu-rows"), "overflow_y_scroll"), true);
  assert.equal(style(find(root, "session-menu-list"), "w"), 268, "6px in from each side");
});

test("a long session title cuts in the button, which names it whole on hover", async () => {
  const panel = await panelWith(agentsIn({ address: "t2", title: "✳ Fix the sign-in redirect loop on Safari and Firefox", started: 1 }));
  panel.pinned = "t2"; panel.width = 830;

  const button = find(panel.render(cx), "session-menu-button");

  assert.equal(style(kids(button)[1], "max_w") + 34, 200, "its words, beside 34px of padding and chevron");
  assert.match(button.tip, /Fix the sign-in redirect loop on Safari and Firefox/);
});

test("Files and Search sit in the header, and head the View menu once a session's name needs their room", async () => {
  const panel = await panelWith(agentsIn({ address: "t1", title: "✳ nav-flicker", started: 1 }));
  panel.pinned = "t1";
  const at = (width) => { panel.width = width; const root = openMenu(panel, panel.viewMenu); return { name: text(find(root, "view-menu-button")), inMenu: rowIds(root, "view-menu") }; };

  assert.deepEqual(at(368), { name: "View", inMenu: ["wrap-lines", "show-ignored"] });
  assert.deepEqual(at(280), { name: "Files", inMenu: ["view-files", "view-search", "wrap-lines", "show-ignored"] });
  panel.viewMenu.open = true;
  find(panel.render(cx), "view-search").handlers.on_click({}, cx);
  assert.deepEqual([panel.view, at(280).name], ["search", "Search"]);
});

test("Ignored files is on while they show, and turning it off hides them", async () => {
  const panel = await panelWith({});
  panel.viewMenu.open = true;
  const row = () => find(panel.render(cx), "show-ignored");
  assert.equal(isOn(row()), true);

  row().handlers.on_click({}, cx);

  assert.deepEqual([isOn(row()), panel.hideIgnored, localStorage.getItem("hideIgnored")], [false, true, "true"]);
});
// Whether a menu row's switch draws on: the knob at the right, on the accent color.
const isOn = (row) => findAll(row, (n) => style(n, "bg") === theme().picked && style(n, "justify_end") === true).length === 1;

// A panel showing C:/repos/api's tree, as a finished refresh leaves it.
async function panelOnRepo(state = {}) {
  host.reset({ props: { bare: true }, ...state });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, isRepo: true, loading: false, context: { key: panel.key() } });
  return panel;
}

test("Go to file with no match says what was searched under the box, once, and clears it", async () => {
  const panel = await panelOnRepo();
  panel.list = { context: panel.context, paths: ["src/mod1.js", "README.md"] };
  panel.quick = "zzzz";

  assert.equal(find(panel.render(cx), "quick-open-note"), null);
  assert.ok(text(panel.render(cx)).includes('No files match “zzzz”'));
  find(panel.render(cx), "quick-none").handlers.on_click({}, cx);
  assert.equal(panel.quick, "");
});

test("a list or a folder that couldn't be read can be tried again", async () => {
  const panel = await panelOnRepo(), asked = [];
  panel.quick = "mod"; panel.list = { context: panel.context, at: Date.now(), paths: [], failed: true }; panel.loadList = () => {};
  find(panel.render(cx), "quick-again").handlers.on_click({}, cx);
  assert.equal(panel.list, null, "or the wait between two tries would hold it");
  panel.quick = ""; panel.entries = new Map(); panel.error = "Error: access is denied"; panel.refresh = () => asked.push("folder");
  assert.ok(text(panel.render(cx)).includes("Couldn't read this folder. access is denied"));
  find(panel.render(cx), "files-again").handlers.on_click({}, cx);
  assert.deepEqual(asked, ["folder"]);
});

test("the x in a text box empties it and brings back what was there before", async () => {
  const panel = await panelOnRepo();
  panel.list = { context: panel.context, paths: ["src/mod1.js", "README.md"] };
  assert.equal(find(panel.render(cx), "quick-open-clear"), null, "nothing to clear in an empty box");
  panel.quickInput.set_value("mod"); panel.setQuick("mod", cx);

  find(panel.render(cx), "quick-open-clear").handlers.on_click({}, cx);
  assert.deepEqual([panel.quick, panel.quickInput.value()], ["", ""]);
  assert.equal(panel.matches().length, 0, "the tree is back");

  panel.view = "search"; panel.query = "zzzz"; panel.searchInput.set_value("zzzz");
  panel.results = { query: "zzzz", context: panel.context, count: 0, groups: [], rows: [] };
  assert.equal(find(panel.render(cx), "search-text-note"), null);
  panel.query = "function";
  assert.ok(text(panel.render(cx)).includes('matches “zzzz”'), "what was searched, not what has been typed since");
  assert.ok(find(panel.render(cx), "search-none"), "under the box, a button that clears it");
  find(panel.render(cx), "search-text-clear").handlers.on_click({}, cx);
  assert.deepEqual([panel.query, panel.results, panel.searchInput.value()], ["", null, ""]);
});

test("a search still running when its box is cleared leaves the list empty", async () => {
  const panel = await panelOnRepo();
  let calls = 0, counted;
  // Only the first call waits, so a search that wrongly carries on fails here rather than hanging.
  host.state.exec = () => (++calls === 1 ? new Promise((done) => { counted = done; }) : Promise.resolve({ code: 0, stdout: "", stderr: "" }));
  panel.view = "search"; panel.query = "total"; panel.searchInput.set_value("total");
  panel.context.cwd = "C:/repos/api";
  const tasks = [], running = { ...cx, spawn: (fn) => tasks.push(fn(running)) };
  panel.search(running);
  assert.equal(calls, 1, "git is counting");

  find(panel.render(cx), "search-text-clear").handlers.on_click({}, cx);
  counted({ code: 0, stdout: "src/a.js\0" + "2\n", stderr: "" });
  await Promise.all(tasks);
  assert.equal(panel.results, null);
  assert.equal(calls, 1, "and it asks for no lines");
});

test("a narrow panel puts a long count under the box, so there's room to type", async () => {
  const panel = await panelOnRepo();
  panel.view = "search"; panel.query = "total"; panel.height = 800;
  const at = (width, count, files) => { panel.width = width; panel.results = { query: "total", context: panel.context, count, groups: Array(files).fill({ path: "a", hits: [], more: false }), rows: [] }; return Boolean(find(panel.render(cx), "search-summary")); };
  assert.equal(at(280, 2000, 243), true);
  assert.equal(at(500, 2000, 243), false, "with the room, it stays in the box");
  assert.equal(at(368, 23, 2), false);
});

test("from a folder outside git into a checkout, the loading frame already has the Go to file box, so the tree doesn't move down", async () => {
  // The panel follows the active space's folder; this test's spaces have no terminals.
  const at = (folder) => [{ id: "s1", folder, active: true, tabs: [] }];
  host.reset({ props: { bare: true }, spaces: at("C:/notes") });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.render(cx);
  Object.assign(panel, { isRepo: false, loading: false });
  const outside = panel.render(cx);

  host.state.spaces = at("C:/repos/api");
  const loading = panel.render(cx);

  assert.equal(find(outside, "quick-open"), null, "a folder outside git has no box");
  assert.equal(panel.loading, true);
  assert.ok(find(loading, "quick-open"), "a folder not seen yet is taken for a checkout while it loads");
});

test("back in a folder already seen outside git, the loading frame keeps the box away", async () => {
  const at = (folder) => [{ id: "s1", folder, active: true, tabs: [] }];
  host.reset({ props: { bare: true }, spaces: at("C:/notes") });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.render(cx);
  Object.assign(panel, { isRepo: false, loading: false });
  panel.render(cx);
  host.state.spaces = at("C:/repos/api");
  panel.render(cx);
  Object.assign(panel, { isRepo: true, loading: false });
  panel.render(cx);

  host.state.spaces = at("C:/notes");
  const loading = panel.render(cx);

  assert.equal(panel.loading, true);
  assert.equal(find(loading, "quick-open"), null);
});

test("a file opened from Changes' file header goes back to Changes, on the same session and file", async () => {
  const panel = await panelOnRepo({ terminals: [{ address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api", name: "fix-nav", status: "idle" }] });
  panel.pinned = "t1";
  panel.context = { key: panel.key() };
  host.state.shared["tc-files.open"] = { pinned: "t1", location: { cwd: "C:/repos/api", on: null }, root: "C:/repos/api", path: "src/a.js", line: 4, from: "changes", revealed: false, at: Date.now() };
  const back = find(panel.render(cx), "file-back");

  assert.equal(back.tip, "Back to changes");

  panel.goBack(cx);

  assert.equal(panel.file, null);
  assert.equal(host.state.shared["tc-changes.back"].path, "src/a.js");
  assert.equal(host.state.shared["tc-changes.back"].pinned, "t1");
  assert.deepEqual(host.ran.at(-1), ["layout.select", { stack: "panel-body", child: "changes" }]);
});

test("Back from a file the Changes tab opened, after that tab closed, goes to the side panel's Changes instead", async () => {
  const panel = await panelOnRepo({ panes: [] });
  host.state.shared["tc-files.open"] = { pinned: null, location: { cwd: "C:/repos/api", on: null }, root: "C:/repos/api", path: "src/a.js", line: 4, from: "changes", tab: { pane: "p-gone", panel: { hidden: true, active: "changes" } }, revealed: false, at: Date.now() };
  panel.takeHandoff(cx);

  panel.goBack(cx);

  assert.equal(host.state.shared["tc-changes.back"].path, "src/a.js");
  assert.deepEqual(host.ran.at(-1), ["layout.select", { stack: "panel-body", child: "changes" }]);
});

test("Back to the Changes tab puts a side panel that showed something back on that view", async () => {
  const panel = await panelOnRepo({ panes: [{ pane: "p-tab", tab: "tb1", mod: "tc-changes" }] });
  host.state.shared["tc-files.open"] = { pinned: null, location: { cwd: "C:/repos/api", on: null }, root: "C:/repos/api", path: "src/a.js", line: 4, from: "changes", tab: { pane: "p-tab", panel: { hidden: false, active: "files" } }, revealed: false, at: Date.now() };
  panel.takeHandoff(cx);
  host.ran = [];

  panel.goBack(cx);

  assert.deepEqual(host.ran, [["layout.select", { stack: "panel-body", child: "files" }], ["pane.focus", { pane: "p-tab" }]]);
});

test("at the panel's narrowest a long file name cuts inside its own cell, leaving the VS Code button whole", async () => {
  const panel = await panelOnRepo();
  panel.show({ path: "src/components/a-very-long-folder-name-for-truncation/an-extremely-long-component-file-name-that-keeps-going-and-going.tsx" }, cx);

  const path = find(panel.render(cx), "file-path");
  const [name, folder] = kids(path);

  assert.equal(style(path, "overflow_hidden"), true, "nothing in the path draws past its cell");
  assert.equal(style(name, "flex_none"), undefined, "the name can shrink once the folder is gone");
  assert.equal(style(name, "min_w"), 0);
  assert.equal(style(folder, "flex_shrink"), 1000, "the folder gives way before the name");
});

test("the file header says the path only where it's cut", async () => {
  const panel = await panelOnRepo(), tip = (path, width) => { panel.show({ path }, cx); panel.width = width; return find(panel.render(cx), "file-path").tip; };
  assert.equal(tip("src/a.js", 440), undefined);
  assert.equal(tip("src/components/a-folder-with-a-long-name/a-file-with-a-long-name.tsx", 300), "src/components/a-folder-with-a-long-name/a-file-with-a-long-name.tsx");
});

test("a file opened from the tree goes back to the tree, leaving Changes alone", async () => {
  const panel = await panelOnRepo();
  panel.show({ path: "src/a.js" }, cx);

  assert.equal(find(panel.render(cx), "file-back").tip, "Back to files");

  panel.goBack(cx);

  assert.equal(host.state.shared["tc-changes.back"], undefined);
  assert.deepEqual(host.ran, []);
});

test("a long name in the file header cuts in the middle, so a sibling's extension stays in view", async () => {
  const panel = await panelOnRepo();
  panel.show({ path: "src/components/very-long-component-name-for-the-check.test.tsx" }, cx);

  const [name, folder] = kids(find(panel.render(cx), "file-path"));

  assert.equal(style(name, "text_ellipsis_middle"), true);
  assert.equal(style(folder, "text_ellipsis_start"), true, "deep folders that differ only in their last folder keep it");
  assert.equal(text(name), "very-long-component-name-for-the-check.test.tsx", "the whole name is drawn; the cut is layout's");
});

// Go to file's rows, drawn at a panel width: `hits` are the matched letters' positions in the path.
async function goToRow(path, hits, width) {
  const panel = await panelOnRepo();
  panel.width = width;
  return panel.matchRow({ path, hits }, 0, theme());
}
const at = (path, part) => [...part].map((_, i) => path.lastIndexOf(part) + i);

test("in Go to file, a folder too long for its row is cut at a slash", async () => {
  const path = "src/components/invoices/customer-email/a.js", row = await goToRow(path, [], 200);

  assert.equal(findAll(row, (n) => text(n) === "…/customer-email/").length > 0, true);
});

test("in Go to file, siblings with a long shared start cut in the middle and keep their ends", async () => {
  const names = ["very-long-component-name-for-the-check.tsx", "very-long-component-name-for-the-check.test.tsx", "very-long-component-name-for-the-check.stories.tsx"];
  for (const name of names) {
    const path = `src/components/${name}`;
    const row = await goToRow(path, at(path, "check"), 368);
    const cut = findAll(row, (n) => style(n, "text_ellipsis_middle") === true);

    assert.ok(cut.some((n) => text(n) === name), `${name} is drawn whole in the kit's middle cut`);
    assert.equal(findAll(row, (n) => text(n) === "check" && style(n, "font_medium")).length, 0, "a cut name drops its marks, which can't follow the kit's cut");
  }
});

test("in Go to file, a name that fits keeps its marks, and a one-letter mark at its end never takes the ellipsis", async () => {
  const path = "apps/web/src/features/account-settings/components/profile/form.tsx";
  const row = await goToRow(path, [path.length - 8, path.length - 1], 368);
  const name = findAll(row, (n) => text(n) === "form.tsx" && kids(n).length > 1)[0];
  const pieces = kids(name);

  assert.deepEqual(pieces.map(text), ["f", "orm.ts", "x"]);
  assert.equal(style(pieces[1], "truncate"), true, "the longest plain run gives way if the estimate runs short");
  assert.equal(style(pieces[2], "flex_none"), true, "the last letter's mark keeps its width");
});

test("at a 280px panel Go to file drops a folder that only an ellipsis would fit, and keeps a short one", async () => {
  const long = "packages/design-system/src/components/forms/inputs/text-field/very-long-component-name-for-the-check.tsx";
  const longRow = await goToRow(long, at(long, "check"), 280);
  assert.equal(findAll(longRow, (n) => text(n).startsWith("packages/")).length, 0);

  const short = "docs/index.ts";
  const shortRow = await goToRow(short, at(short, "index"), 280);
  assert.ok(findAll(shortRow, (n) => text(n) === "docs/").length > 0);
});

test("before the panel's first layout nothing in Go to file counts as too long, so nothing drops", async () => {
  const path = "src/components/very-long-component-name-for-the-check.test.tsx";
  const row = await goToRow(path, at(path, "check"), 0);

  assert.equal(findAll(row, (n) => style(n, "text_ellipsis_middle") === true).length, 0);
  assert.ok(findAll(row, (n) => text(n) === "src/components/").length > 0);
});

test("at a 280px panel the file header drops a folder that would show only a stub like \"d…/\", and keeps one with room", async () => {
  const panel = await panelOnRepo();
  panel.width = 280;
  panel.show({ path: "docs/2026-12-06-quarterly-planning-notes-for-the-platform-team-v2.md" }, cx);
  assert.deepEqual(kids(find(panel.render(cx), "file-path")).map(text), ["2026-12-06-quarterly-planning-notes-for-the-platform-team-v2.md"]);

  panel.width = 368;
  panel.show({ path: "apps/web/src/form.tsx" }, cx);
  assert.deepEqual(kids(find(panel.render(cx), "file-path")).map(text), ["form.tsx", "apps/web/src"]);
});

test("a file with more matches than the 20 a search lists reads 20+, and so does the total", async () => {
  // git grep --count says big.txt has 4,200 matches; its lines come back capped at 20.
  const lines = (path, n) => Array.from({ length: n }, (_, i) => `${path}\u0000${i + 1}\u0000an e here\n`).join("");
  const panel = await panelOnRepo({
    exec: async (_cmd, args) => ({
      code: 0, stderr: "",
      stdout: args.includes("--count") ? "big.txt\u00004200\nsmall.txt\u00003\n" : lines("big.txt", 20) + lines("small.txt", 3),
    }),
  });
  const tasks = [];
  const running = { ...cx, spawn: (fn) => tasks.push(fn(running)) };
  panel.context.cwd = "C:/repos/api";
  panel.view = "search";
  panel.query = "e";

  panel.search(running);
  await Promise.all(tasks);
  const [big, small] = panel.results.rows.filter((row) => row.group).map((row) => panel.searchRow(row, theme(), 12));

  assert.equal(text(kids(big).at(-1)), "20+");
  assert.equal(text(kids(small).at(-1)), "3");
  assert.ok(text(find(panel.render(cx), "search-text")).includes("23+ results in 2 files"));
});

test("at a 280px panel a search group drops a folder only an ellipsis would fit, keeping its count at the right", async () => {
  const panel = await panelOnRepo();
  panel.width = 280;
  const path = "src/components/very-long-component-name-for-the-check.test.tsx";
  const row = panel.searchRow({ group: { path, hits: [{ line: 2 }] } }, theme(), 12);

  assert.equal(findAll(row, (n) => text(n) === "src/components/").length, 0);
  assert.equal(text(kids(row).at(-1)), "1");
});

test("a changed file's letter goes before its icon, 14px in like Changes' letters, amber for modified and red for deleted", async () => {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.marks = { "app.js": "M", "old.js": "D" };
  const row = (name) => panel.treeRow({ path: name, name, dir: false, depth: 0 }, theme());

  const [letter] = kids(row("app.js"));
  assert.equal(text(letter), "M");
  assert.equal(style(letter, "text_color"), theme().changed);
  assert.equal(style(row("app.js"), "pl"), 8, "with the list's 6px padding, 14px in");
  assert.equal(style(kids(row("old.js"))[0], "text_color"), theme().removed);
  assert.equal(kids(row("app.js")).length, 3, "letter, icon and name, with nothing at the right edge");
  assert.equal(text(kids(row("readme.md"))[0]), "", "an unchanged file keeps the slot empty, so names line up");
});

test("a file wears its kind's icon in the tree, Go to file and Search alike, and a folder is drawn open once it is", async () => {
  const panel = await panelWith({});
  const t = dress(Object.assign(Object.create(theme()), { ansi5: "#ce5d97", dim: "#878580", muted: "#b7b5ac" })), marks = (row) => findAll(row, (n) => n.kind === "svg").map((n) => [n.arg.split("/").pop(), style(n, "text_color")]);
  panel.quickAt = 1;
  const file = (name) => panel.treeRow({ path: name, name, dir: false, depth: 0 }, t), folder = (name) => panel.treeRow({ path: name, name, dir: true, depth: 0, open: name === "open" }, t);

  assert.deepEqual(marks(file("nav.js")), [["code.svg", t.ansi6]]);
  assert.deepEqual(marks(panel.matchRow({ path: "src/nav.js", hits: [] }, 0, t)), [["code.svg", t.ansi6]]);
  assert.deepEqual(marks(panel.searchRow({ group: { path: "src/nav.js", hits: [] } }, t, 12)), [["code.svg", t.ansi6]]);
  const blue = (row) => findAll(row, (n) => style(n, "text_color") === t.folder).flatMap(icons);
  assert.deepEqual([blue(folder("shut")), blue(folder("open"))], [["folder.svg"], ["folder-open.svg"]]);

  assert.deepEqual(marks(file("logo.svg")), [["image.svg", mix(t.ansi5, t.dim, 0.5)]], "a picture's color is half gray");
  assert.deepEqual(marks(file("README.md")), [["file-text.svg", t.dim]]);

  // On the picked or open row the gray is stronger, since its fill hides the plain one.
  const picked = (path) => marks(panel.matchRow({ path, hits: [] }, 1, t));
  assert.deepEqual([picked("README.md"), picked("logo.svg"), picked("nav.js")], [[["file-text.svg", t.look.faint]], [["image.svg", mix(t.ansi5, t.look.faint, 0.5)]], [["code.svg", t.ansi6]]]);
  panel.fileShown = () => ({ path: "README.md" });
  assert.deepEqual(marks(file("README.md")), [["file-text.svg", t.look.faint]]);
});

// Opens src/app.min.js in the preview, running the read that show() starts.
async function previewPanel(state = {}) {
  const panel = await panelOnRepo({ readTextFile: async () => `export const a=1;${"function f(n){return n*2}".repeat(40)}\n`, ...state });
  panel.width = 440;
  let read;
  panel.show({ path: "src/app.min.js" }, { ...cx, spawn: (task) => { read = task({ ...cx, sleep: async () => {} }); } });
  await read;
  return panel;
}

test("the preview wraps long lines by default, and the View menu turns it off for every panel", async () => {
  const panel = await previewPanel();
  panel.viewMenu.open = true;
  const row = () => find(panel.render(cx), "wrap-lines");

  assert.equal(panel.code.options.soft_wrap, true, "a new preview starts wrapped");
  assert.equal(isOn(row()), true);

  row().handlers.on_click({}, cx);

  assert.equal(host.state.shared["tc.wrapLines"], false, "the setting Changes reads too");
  assert.equal(isOn(row()), false);
  assert.equal(panel.code.options.soft_wrap, false, "the open preview stops wrapping on the draw a shared change brings");
});

test("with wrapping turned off in Changes, a preview opens unwrapped and follows when it's turned back on", async () => {
  const panel = await previewPanel({ shared: { "tc.wrapLines": false } });
  assert.equal(panel.code.options.soft_wrap, false);

  host.state.shared["tc.wrapLines"] = true;
  panel.render(cx);

  assert.equal(panel.code.options.soft_wrap, true, "the open preview wraps again on the next draw");
});

// ---- a Markdown file as a page

const README = ["# Api", "", "Start here, or see [the guide](docs/guide.md).", "", "## Install", "", "Run `pnpm i`.", "", "## Deploy", "", "Push to main."].join("\n");

// A panel over C:/repos/api whose files are `files`, and `run` to wait for what a call started.
async function docPanel(files) {
  const panel = await panelOnRepo({ readTextFile: async (path) => files[path.replaceAll("\\", "/")] ?? null });
  panel.width = 440; sizes = new Map();
  const opened = [];
  const run = async (call) => {
    const tasks = [], started = (task) => { const done = task(page); tasks.push(done); return done; };
    const page = { ...cx, open_url: (url) => { if (!/^https?:\/\//.test(url)) throw new Error("expects an absolute HTTP(S) URL"); opened.push(url); }, sleep: async () => {}, spawn: started };
    call(page);
    for (let i = 0; i < tasks.length; i++) await tasks[i];
  };
  return { panel, run, opened, draw: () => panel.render(cx) };
}
// The Markdown a page draws, piece by piece, after its title.
// A page's text, without its headings.
const pieces = (root) => findAll(root, (n) => n.kind === "text_view" && !n.arg.id.endsWith("-words")).map((n) => n.arg.text);
const pieceAt = (root, i) => find(root, findAll(root, (n) => String(n.elementId).startsWith("piece-"))[i].elementId);
test("a folder's files fold in and out where they are, by the rows in view, and a second press halfway turns them around", async (test) => {
  const { panel } = await docPanel({}), after = [], own = { ...cx, timer: { every() {}, after: (_ms, fn) => after.push(fn) }, spawn: (fn) => fn(own) }, over = () => after.splice(0).forEach((fn) => fn(own));
  const files = Array.from({ length: 40 }, (_, i) => ({ name: `f${i}.js`, dir: false })), listing = { src: files };
  panel.loadFolder = async (path) => { panel.entries.set(path, listing[path]); };
  panel.entries.set("", [{ name: "lib", dir: true }, { name: "src", dir: true }, ...Array.from({ length: 30 }, (_, i) => ({ name: `z${i}.js`, dir: false }))]);
  Object.assign(panel.treeScroll, { y: 40, viewport: 280 });
  const t = panel.motion.on(theme(), null), draw = () => panel.filesView(t), settle = () => new Promise((resolve) => setImmediate(resolve)), row = (path) => find(draw(), `moving-${path}`), box = () => find(draw(), "folder-src-fold");
  const press = (path) => row(path).handlers.on_click({}, own);

  panel.toggle("src", own); await settle();
  assert.equal(row("lib"), null, "above the view, so it isn't drawn");
  assert.equal(style(box(), "h"), 0, "from nothing");
  assert.equal(kids(kids(box())[0]).length, 11, "only what the view has room for");
  assert.equal(findAll(draw(), (n) => n.kind === "v_virtual_list" && n.arg.id === "files-tree").length, 0);
  over();
  assert.ok(findAll(draw(), (n) => n.kind === "v_virtual_list" && n.arg.id === "files-tree").length, "then the tree is back");
  assert.equal(panel.treeRows().length, 72);

  // From here listing a folder takes longer than the fold.
  const load = panel.loadFolder, late = Promise.withResolvers();
  panel.loadFolder = async (path) => { await late.promise; return load(path); };
  panel.toggle("src", own);
  assert.equal(style(box(), "h"), 11 * 28);
  press("src"); await settle();
  assert.equal(style(box(), "h"), 11 * 28, "back from where it was");
  over();
  assert.equal(panel.treeRows().length, 72, "with the files it had");

  panel.toggle("src", own); over();
  assert.equal(panel.treeRows().length, 32);
  test.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  panel.toggle("src", own); draw(); over(); draw();
  test.mock.timers.tick(500);
  draw(); late.resolve(); await settle();
  assert.equal(style(box(), "h"), 0);
  assert.deepEqual(icons(row("src")), ["chevron-down.svg", "folder-open.svg"], "they changed at the press, and don't again");
  over();
  assert.equal(panel.treeRows().length, 72);

  panel.entries.set("", [...panel.entries.get("").slice(2), { name: "src", dir: true }]);
  panel.treeScroll.y = 30 * 28;
  panel.toggle("src", own);
  assert.equal(box(), null, "with too little left to stay scrolled there, it goes at once");
});

test("a real folder is listed by the program it's listed with here, on Windows with what's in its folders too", async () => {
  const windows = process.platform === "win32", dir = tempFolder("tc-files-it's-"), names = (entries) => entries.map((entry) => entry.name);
  for (const folder of ["empty", "one", "it's [x]", ".git"]) mkdirSync(join(dir, folder));
  for (const file of ["a.js", "one/only.js", "it's [x]/b.js", "it's [x]/c.js"]) writeFileSync(join(dir, file), "");
  const exec = (cmd, args) => new Promise((resolve) => execFile(cmd, args, (error, stdout, stderr) => resolve({ code: error ? 1 : 0, stdout, stderr })));
  const panel = await panelOnRepo({ exec, window: { platform: windows ? "windows" : "macos", visible: true, active: true } }), context = { ...panel.context, cwd: dir.replaceAll("\\", "/"), on: null };
  panel.context = context;
  await panel.loadFolder("", context);
  const [first, ...rest] = panel.entries.get("");
  assert.deepEqual(names([first, ...rest]), ["empty", "it's [x]", "one", "a.js"]);
  assert.deepEqual([first, ...rest].map((entry) => entry.dir), [true, true, true, false]);
  assert.deepEqual([first, ...rest].map((entry) => entry.inside && names(entry.inside)), windows ? [[], ["b.js", "c.js"], ["only.js"], undefined] : [undefined, undefined, undefined, undefined]);
});

test("a folder whose files came with the listing it's in opens at the press, once, and then has its own", async () => {
  const { panel } = await docPanel({}), after = [], own = { ...cx, timer: { every() {}, after: (_ms, fn) => after.push(fn) }, spawn: (fn) => fn(own) }, late = Promise.withResolvers();
  const file = (name) => ({ name, dir: false }), under = () => panel.treeRows().map((row) => row.path);
  panel.entries.set("", [{ name: "src", dir: true, inside: [file("b.js"), file("a.js")] }, file("z.js")]);
  panel.loadFolder = async (path) => { await late.promise; panel.entries.set(path, [file("a.js"), file("b.js"), file("c.js")]); };
  Object.assign(panel.treeScroll, { y: 0, viewport: 280 });
  const t = panel.motion.on(theme(), null), opening = () => find(panel.filesView(t), "folder-src-fold");

  panel.toggle("src", own);
  assert.ok(opening(), "along with its arrow");
  assert.deepEqual(under(), ["src", "src/a.js", "src/b.js", "z.js"]);
  after.splice(0).forEach((fn) => fn(own));
  late.resolve(); await new Promise((resolve) => setImmediate(resolve));
  assert.equal(opening(), null, "it's open, so it doesn't open again");
  assert.deepEqual(under(), ["src", "src/a.js", "src/b.js", "src/c.js", "z.js"]);
});

test("a folder turned around as it closes has the folders in it open again, and a press on one that's gone does nothing", async () => {
  const { panel } = await docPanel({}), after = [], own = { ...cx, timer: { every() {}, after: (_ms, fn) => after.push(fn) }, spawn: (fn) => fn(own) };
  const listing = { "": [{ name: "src", dir: true }, { name: "z.js", dir: false }], src: [{ name: "in", dir: true }], "src/in": [{ name: "deep.js", dir: false }] };
  for (const [path, entries] of Object.entries(listing)) panel.entries.set(path, entries);
  for (const path of ["src", "src/in"]) panel.folders.add(path);
  Object.assign(panel.treeScroll, { y: 0, viewport: 280 });
  panel.motion.on(theme(), null);
  const paths = () => panel.treeRows().map((row) => row.path), open = ["src", "src/in", "src/in/deep.js", "z.js"];
  assert.deepEqual(paths(), open);

  panel.toggle("src", own);
  assert.deepEqual(paths(), ["src", "z.js"]);
  panel.toggle("src", own);
  assert.deepEqual(paths(), open);

  panel.entries.delete("src/in"); // Still being listed.
  panel.toggle("src", own); panel.toggle("src", own);
  assert.deepEqual([paths(), panel.folders.has("src/in")], [["src", "src/in", "z.js"], false], "shut, not open with nothing in it");
  panel.entries.set("src/in", listing["src/in"]); panel.folders.add("src/in");

  panel.toggle("gone", own);
  assert.deepEqual([paths(), panel.folders.has("gone")], [open, false]);
});

// Tells the page how tall each of its pieces drew, as Herdr does: only when an id's size isn't what it last was.
let sizes = new Map();
const measure = (root, height) => findAll(root, (n) => String(n.elementId).startsWith("piece-")).forEach((n) => {
  if (sizes.get(n.elementId) !== height) n.handlers.on_size_change({ width: 400, height }, cx);
  sizes.set(n.elementId, height);
});

test("at the side panel's usual width the tree stays beside the open file, with its row marked, and a click on it changes nothing", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/src/deep/a.js": "a();" });
  const listing = { "": [{ name: "src", dir: true }], src: [{ name: "deep", dir: true }, { name: "z.js", dir: false }], "src/deep": [{ name: "a.js", dir: false }] };
  panel.loadFolder = async (path) => { panel.entries.set(path, listing[path]); };
  panel.width = 830;

  await run((cx) => panel.show({ path: "src/deep/a.js" }, cx));

  assert.deepEqual(panel.treeRows().map((row) => row.path), ["src", "src/deep", "src/deep/a.js", "src/z.js"], "its folders open to it");
  assert.deepEqual(panel.treeScroll.scrolledTo, [2]);
  const root = draw(), tree = findAll(find(root, "list-column"), (n) => n.kind === "v_virtual_list")[0];
  assert.ok(tree, "the tree is in the column");
  const [name, folder] = kids(find(root, "file-path"));
  assert.deepEqual([text(name), text(folder)], ["a.js", "src/deep"], "and the file beside it");
  assert.equal(style(name, "flex_none"), true, "whose name is never cut to make room for its folder");
  assert.equal(find(root, "file-back"), null, "with the tree in view there's nothing to go back to");
  const row = (i) => style(panel.treeRow(panel.treeRows()[i], dress(theme())), "bg");
  assert.deepEqual([row(2), row(3)], [dress(theme()).selected, undefined]);

  const before = panel.file;
  await run((cx) => tree.handlers.on_item_click("src/deep/a.js", cx));
  assert.equal(panel.file, before);
  panel.setView("search", cx);
  assert.equal(panel.file, before, "nor does a switch to Search close it");
});

// The same folders as above, for a panel `width` wide, and the paths it read on the way to a file.
async function treePanel(width) {
  const made = await docPanel({ "C:/repos/api/src/deep/a.js": "a();", "C:/repos/api/src/z.js": "z();" }), { panel } = made, read = [];
  const listing = { "": [{ name: "src", dir: true }], src: [{ name: "deep", dir: true }, { name: "z.js", dir: false }], "src/deep": [{ name: "a.js", dir: false }] };
  panel.loadFolder = async (path) => { read.push(path); panel.entries.set(path, listing[path] ?? []); };
  panel.width = width;
  return { ...made, read };
}

test("the tree stays as it was for a file with no tree beside it, one from outside the folder, and a README nobody picked", async () => {
  const narrow = await treePanel(BESIDE_AT - 1);
  await narrow.run((cx) => narrow.panel.show({ path: "src/deep/a.js" }, cx));
  assert.deepEqual(narrow.read, []);

  const { panel, run, read, draw } = await treePanel(BESIDE_AT);
  assert.ok(find(draw(), "list-column"), "just enough room for the tree");
  await run((cx) => panel.show({ abs: "D:/notes/a.md", path: "D:/notes/a.md" }, cx));
  await run((cx) => panel.show({ path: "README.md", byItself: true }, cx));
  assert.deepEqual(read, []);
  assert.deepEqual([...panel.folders], []);
});

test("widening the panel brings the tree in, open to the file you were reading", async () => {
  const { panel, run, draw } = await treePanel(440);
  await run((cx) => panel.show({ path: "src/deep/a.js" }, cx));

  await run((cx) => find(draw(), "files").handlers.on_size_change({ width: 830, height: 900 }, cx));

  assert.deepEqual(panel.treeScroll.scrolledTo, [2]);
});

test("a file opened while the tree is still reaching the last one leaves the tree to the new one", async () => {
  const { panel, run, read } = await treePanel(830), load = panel.loadFolder;
  panel.loadFolder = async (path) => { await load(path); if (path === "src" && panel.file.path === "src/deep/a.js") panel.file = { path: "src/z.js" }; };

  await run((cx) => panel.show({ path: "src/deep/a.js" }, cx));

  assert.deepEqual(read, ["", "src"]);
  assert.deepEqual(panel.treeScroll.scrolledTo, []);
});

test("a folder that's gone closes with those in it, and git's letters still update", async () => {
  const { panel, run, read } = await treePanel(830), load = panel.loadFolder, gone = new Set();
  panel.loadFolder = async (path) => {
    if (gone.has(path)) throw new Error("Listing it ended with code 1.");
    await load(path);
    if (gone.has("src/deep") && path === "src") panel.entries.set("src", [{ name: "z.js", dir: false }]);
  };
  host.state.exec = async (_cmd, args) => ({ code: 0, stdout: args.includes("rev-parse") ? "C:/repos/api\n\n" : "", stderr: "" });
  host.state.spaces = [{ id: "s1", folder: "C:/repos/api", active: true, tabs: [] }];
  panel.context.key = panel.key();
  await run((cx) => panel.show({ path: "src/deep/a.js" }, cx));
  panel.folders.add("src/deep/er");
  // Git's answer, already in from another panel.
  const scans = globalThis[Symbol.for("herdr.repoStatus.v2")], later = Date.now() + 60000;
  scans.set(JSON.stringify([null, "C:/repos/api"]), { status: { code: 0, stdout: " M src/z.js\0" }, started: later, pollAt: later, watchAt: later });
  const refresh = () => run((cx) => { panel.loading = false; Object.assign(panel.context, { dirtyAt: Date.now(), touched: undefined, watch: { root: panel.root } }); panel.refresh(cx); });
  ["src/deep", "src/deep/er"].forEach((path) => gone.add(path));

  await refresh();

  assert.deepEqual([...panel.folders], ["src"]);
  assert.deepEqual(panel.marks, { "src/z.js": "M" });

  gone.clear(); gone.add("src"); read.length = 0;
  await refresh();
  assert.deepEqual([...panel.folders], ["src"], "one still listed stays open, since it may only have failed this once");

  gone.clear(); read.length = 0;
  await run((cx) => { panel.loading = false; Object.assign(panel.context, { dirtyAt: 0, watch: { root: panel.root } }); panel.refresh(cx); });
  assert.deepEqual(read, ["", "src"], "and the next poll lists it again, with nothing else changed");
  scans.clear();
});

test("a save lists only the open folders whose files changed, and all of them when it can't tell which", async () => {
  const { panel, run, read } = await treePanel(830);
  host.state.exec = async (_cmd, args) => ({ code: 0, stdout: args.includes("rev-parse") ? "C:/repos/api\n\n" : "", stderr: "" });
  host.state.spaces = [{ id: "s1", folder: "C:/repos/api", active: true, tabs: [] }];
  panel.context.key = panel.key();
  await run((cx) => panel.show({ path: "src/deep/a.js" }, cx));
  const scans = globalThis[Symbol.for("herdr.repoStatus.v2")], later = Date.now() + 60000;
  scans.set(JSON.stringify([null, "C:/repos/api"]), { status: { code: 0, stdout: "" }, started: later, pollAt: later, watchAt: later });
  const saved = async (...paths) => {
    read.length = 0; panel.loading = false; panel.context.watch = { root: panel.root }; panel.noteTouched(panel.context, "C:\\repos\\api", paths); panel.context.dirtyAt = Date.now();
    await run((cx) => panel.refresh(cx));
    return [...read];
  };
  assert.deepEqual(await saved("\\\\?\\C:\\repos\\api\\src\\z.js"), ["", "src", "src/deep"], "the first time, all of them");
  assert.deepEqual(await saved("\\\\?\\C:\\repos\\api\\src\\z.js"), ["src"]);
  assert.deepEqual(await saved("C:\\repos\\api\\src\\Deep\\new.js", "C:\\repos\\api\\README.md"), ["", "src/deep"]);
  assert.deepEqual(await saved("C:\\repos\\api\\lib\\shut.js"), [], "nothing in a shut folder shows");
  assert.deepEqual(await saved("C:\\repos\\api"), ["", "src", "src/deep"]);
  assert.deepEqual(await saved("C:\\elsewhere\\z.js"), ["", "src", "src/deep"]);

  const { context } = panel;
  context.touched = new Set(); context.listedAt = 1; panel.noteTouched(context, "\\\\server\\share", ["\\\\?\\UNC\\server\\share\\src\\z.js"]);
  assert.deepEqual([[...context.touched], context.listedAt], [["src/z.js", "src"], 1]);
  context.listedAt = Date.now();

  panel.ignored = new Set(["src/deep/"]);
  assert.deepEqual(await saved("\\\\?\\C:\\repos\\api\\src\\z.js"), ["src", "src/deep"], "an ignored one always, as its changes aren't told everywhere");
  scans.clear();
});

test("a link into a folder that isn't there opens nothing in the tree past the last one that is", async () => {
  const { panel, run } = await treePanel(830), load = panel.loadFolder;
  panel.loadFolder = async (path) => { if (path.startsWith("src/gone")) throw new Error("Listing it ended with code 1."); await load(path); };

  await run((cx) => panel.show({ path: "src/gone/for/good.md" }, cx));

  assert.deepEqual([...panel.folders], ["src"]);
});

test("the side panel saves its width when its layout changes, and the next one draws that layout from its first frame", async () => {
  const made = async (props, shared) => {
    host.reset({ props, shared });
    const { default: Panel } = await loadMod("tc-files/main.js"), panel = new Panel();
    panel.init(props, cx);
    return { resize: (width) => find(panel.render(cx), "files").handlers.on_size_change({ width, height: 900 }, cx), columned: () => Boolean(find(panel.render(cx), "list-column")) };
  };
  const side = await made({ bare: true }, {});
  side.resize(830);
  side.resize(840);
  assert.equal(host.state.shared["tc.sideWidth"], 830, "not on every step of a drag");
  const wide = await made({ bare: true }, { "tc.sideWidth": 1300 });
  wide.resize(830);
  assert.equal(host.state.shared["tc.sideWidth"], 830, "nor is Changes left to start side by side in a panel too narrow for it");

  assert.equal((await made({ bare: true }, { "tc.sideWidth": 830 })).columned(), true);
  const tab = await made({}, { "tc.sideWidth": 830 });
  assert.equal(tab.columned(), false, "a tab has a width of its own");
  tab.resize(400);
  assert.equal(host.state.shared["tc.sideWidth"], 830);
});

test("with no file open the folder's README fills the space beside the tree, and a narrow panel shows only the tree", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/README.md": README });
  panel.entries.set("", [{ name: "readme.md", dir: true }, { name: "README.md", dir: false }]);

  await run((cx) => panel.fillBeside(cx));
  assert.equal(panel.file, null);

  await run((cx) => find(draw(), "files").handlers.on_size_change({ width: 830, height: 900 }, cx));
  assert.equal(panel.page.title, "Api");
  panel.width = 440;
  assert.equal(find(draw(), "file-path"), null, "narrow again, the tree is back rather than a file nobody opened");
  assert.ok(find(draw(), "quick-open"));

  panel.width = 830;
  const read = panel.file = { path: "a.js" };
  await run((cx) => panel.fillBeside(cx));
  assert.equal(panel.file, read, "never over a file you opened");
});

test("beside the tree with nothing to open by itself, the space says what it's for", async () => {
  const { panel, draw } = await docPanel({});
  panel.width = 830;

  assert.ok(text(draw()).includes("Select a file to read it"));
});

test("in the column a search's count sits over its results, since the box has no room for it", async () => {
  const { panel, draw } = await docPanel({});
  panel.view = "search"; panel.results = { context: panel.context, query: "x", searching: false, groups: [{}], count: 1 };
  panel.width = 830;
  assert.equal(text(find(draw(), "search-summary")), "1 result in 1 file");
  panel.width = 440;
  assert.equal(find(draw(), "search-summary"), null);
  assert.ok(text(find(draw(), "search-text")).includes("1 result in 1 file"));
});

test("a Markdown file opens as a page, and Code shows its source until you pick Page again", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/README.md": README, "C:/repos/api/NOTES.md": "# Notes" });
  await run((cx) => panel.show({ path: "README.md" }, cx));

  assert.equal(text(pieceAt(draw(), 0)), "Api");
  assert.equal(text(pieceAt(draw(), 2)), "Install");
  assert.deepEqual(pieces(draw()), ["Start here, or see [the guide](docs/guide.md).", "Run `pnpm i`.", "Push to main."]);

  await run((cx) => find(draw(), "as-code").handlers.on_click({}, cx));
  assert.equal(panel.codeText, README);

  await run((cx) => panel.show({ path: "NOTES.md" }, cx));
  assert.ok(panel.page, "the pick is for that file alone");
  await run((cx) => panel.show({ path: "README.md" }, cx));
  assert.equal(panel.page, null, "README is still shown as code");

  await run((cx) => find(draw(), "as-page").handlers.on_click({}, cx));
  assert.ok(panel.page);
});

test("a page's block of code copies without its fences", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/README.md": "# Api\n\nRun:\n\n```bash\npnpm dev\n```\n" }); let copied = null;
  await run((cx) => panel.show({ path: "README.md" }, cx));
  const button = () => findAll(draw(), (n) => /^copy-.*\|\d+$/.test(String(n.elementId)))[0];
  await run((cx) => button().handlers.on_click({}, { ...cx, write_to_clipboard: (words) => { copied = words; }, spawn() {} }));
  assert.equal(copied, "pnpm dev");
  assert.equal(button().tip, "Copied");
});

test("a page's table too narrow for its columns scrolls sideways", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/T.md": `# T\n\n|${" ten letters |".repeat(5)}\n|${" - |".repeat(5)}\n|${" b |".repeat(5)}\n` });
  await run((cx) => panel.show({ path: "T.md" }, cx));
  const scrolls = (width) => { panel.width = width; return findAll(draw(), (n) => n.kind === "scrollbar" && String(n.arg).startsWith("table-")).length; };
  assert.deepEqual([scrolls(440), scrolls(700)], [1, 0]);
});

test("a file that isn't Markdown has no Page or Code switch, and one too long for a page opens as code", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/a.js": "let a;", "C:/repos/api/LOG.md": `# Log\n\n${"word ".repeat(40001)}` });
  await run((cx) => panel.show({ path: "a.js" }, cx));
  assert.equal(find(draw(), "as-page"), null);

  await run((cx) => panel.show({ path: "LOG.md" }, cx));
  const code = panel.code;
  await run((cx) => find(draw(), "as-page").handlers.on_click({}, cx));

  assert.equal(panel.page, null);
  assert.ok(code);
  assert.equal(panel.code, code, "the click doesn't load it again");
  assert.equal(find(draw(), "as-page").tip, "Too long to show as a page");
});

test("a page's link to a file opens it here with a way back to the same place, and only web and mail links leave", async () => {
  const { panel, run, opened, draw } = await docPanel({ "C:/repos/api/README.md": README, "C:/repos/api/docs/guide.md": "# Guide\n\nHello.\n\n## Steps\n\nOne.", "C:/repos/api/setup.bat": "echo hi" });
  await run((cx) => panel.show({ path: "README.md" }, cx));
  const scroll = panel.file.scroll;
  scroll.y = 120; measure(draw(), 100);

  let waits = 0;
  await run((cx) => { cx.sleep = async () => { waits++; measure(draw(), 100); }; panel.followLink("docs/guide.md#steps", cx); });
  assert.ok(waits < 100, "it heard every piece's height rather than giving up on one as tall as the last page's");
  assert.equal(panel.file.scroll.scrolledTo.at(-1), 2, "at the section it names, after the title and a paragraph");
  assert.equal(panel.page.title, "Guide");
  assert.equal(panel.file.path, "docs/guide.md");
  assert.equal(find(draw(), "file-back").tip, "Back to README.md");

  await run((cx) => panel.goBack(cx));
  assert.equal(panel.page.title, "Api");
  assert.equal(panel.file.scroll, scroll, "where it was scrolled to");
  assert.equal(find(draw(), "file-back").tip, "Back to files");

  await run((cx) => panel.followLink("https://example.com", cx));
  await run((cx) => panel.followLink("//evil/share/a.md", cx));
  assert.equal(panel.page.title, "Api", "a path on another computer's share isn't read, since reading it signs in there");
  await run((cx) => panel.followLink("setup.bat", cx));
  assert.deepEqual(opened, ["https://example.com"]);
  await run((cx) => panel.followLink("mailto:me@example.com", cx));
  assert.equal(panel.launchError, "Herdr only opens web links, not mailto:me@example.com");
  assert.equal(panel.codeText, "echo hi", "a script is shown, never run");
});

test("a page follows its file as it changes, and keeps its place", async () => {
  const files = { "C:/repos/api/README.md": README };
  const { panel, run, draw } = await docPanel(files);
  await run((cx) => panel.show({ path: "README.md" }, cx));
  const scroll = panel.file.scroll, page = panel.page;
  await panel.followPage(cx);
  assert.equal(panel.page, page, "an unchanged file isn't laid out again");

  files["C:/repos/api/README.md"] = README.replace("Push to main.", "Open a PR.");
  await panel.followPage(cx);

  assert.equal(pieces(draw()).at(-1), "Open a PR.");
  assert.equal(panel.file.scroll, scroll);
});

test("a page whose file goes away, or turns into something else, says so, and is back once the file is", async () => {
  const path = "C:/repos/api/README.md", files = { [path]: README }, { panel, run, draw } = await docPanel(files);
  await run((cx) => panel.show({ path: "README.md" }, cx));
  const { scroll } = panel.file, follow = () => run((cx) => cx.spawn((cx) => panel.followPage(cx)));
  for (const [body, says] of [[undefined, "This file is no longer available"], ["a\0b", "Binary file, no text to show"]]) {
    files[path] = body; await follow();
    assert.ok(text(draw()).includes(says), says);
    assert.deepEqual(pieces(draw()), [], "without the old words");
    files[path] = README; await follow();
    assert.equal(pieces(draw()).at(-1), "Push to main.");
    assert.equal(panel.file.scroll, scroll, "where it was scrolled to");
  }

  files[path] = `# Log\n\n${"word ".repeat(40001)}`; await follow();
  assert.equal(panel.page, null);
  assert.equal(panel.codeText, files[path], "too long for a page now, so it's code");
});

test("a doc with more pieces than a draw has time for opens as code, and follows its file over that and back", async () => {
  const path = "C:/repos/api/LIST.md", list = (n) => Array.from({ length: n }, (_, i) => `- item ${i}`).join("\n"), files = { [path]: list(800) };
  const { panel, run, draw } = await docPanel(files);
  await run((cx) => panel.show({ path: "LIST.md" }, cx));
  assert.equal(panel.page?.blocks.length, 800);

  files[path] = list(801);
  await run((cx) => cx.spawn((cx) => panel.followPage(cx)));
  assert.deepEqual([panel.page, panel.codeText], [null, files[path]]);
  assert.equal(find(draw(), "as-page").tip, "Too long to show as a page");
  const { code } = panel;
  files[path] = list(900);
  await run((cx) => cx.spawn((cx) => panel.followPage(cx)));
  assert.equal(panel.code, code, "still too long, so the code keeps its place");
  await run((cx) => find(draw(), "reload-file").handlers.on_click({}, cx));
  assert.deepEqual([panel.code, panel.codeText], [code, files[path]]);

  const long = files[path], follow = () => run((cx) => cx.spawn((cx) => panel.followPage(cx))), { readTextFile } = host.state;
  host.state.readTextFile = async () => { throw new Error("timed out"); }; await follow();
  assert.deepEqual([panel.code, panel.codeText], [code, long], "a read that failed keeps the words");
  host.state.readTextFile = readTextFile;
  for (const [gone, says] of [["a\0b", "Binary file, no text to show"], [null, "This file is no longer available"]]) {
    panel.code.set_selected_range({ start: long.indexOf("- item 700"), end: long.indexOf("- item 700") });
    files[path] = gone; await follow();
    assert.deepEqual([panel.code, panel.fileError], [null, says]);
    files[path] = long; await follow();
    assert.equal(panel.selectedLine(), 701, "on the line that was selected");
    assert.deepEqual([Boolean(panel.code), panel.codeText, panel.fileError], [true, long, null], "and back once it can be read");
  }

  files[path] = list(10);
  await run((cx) => cx.spawn((cx) => panel.followPage(cx)));
  assert.equal(panel.page?.blocks.length, 10);
  assert.equal(find(draw(), "as-page").tip, undefined);
});

test("code whose file changed keeps its words until the button brings the new ones in, at the same line", async () => {
  const path = "C:/repos/api/a.js", lines = Array.from({ length: 200 }, (_, i) => `let a${i + 1};`), old = lines.join("\n"), files = { [path]: old };
  const { panel, run, draw } = await docPanel(files), follow = () => run((cx) => cx.spawn((cx) => panel.followPage(cx)));
  await run((cx) => panel.show({ path: "a.js" }, cx));
  await follow();
  assert.ok(!find(draw(), "reload-file"));

  files[path] = ["// new", ...lines, "// end"].join("\n"); await follow();
  assert.equal(panel.codeText, old);
  assert.ok(text(find(draw(), "reload-file")).includes("Reload changed file"));
  files[path] = old; await follow();
  assert.ok(!find(draw(), "reload-file"), "put back as it was");

  files[path] = ["// new", ...lines, "// end"].join("\n"); await follow();
  const { code } = panel;
  code.set_selected_range({ start: old.indexOf("let a150;"), end: old.indexOf("let a150;") });
  const { readTextFile } = host.state;
  host.state.readTextFile = async () => { throw new Error("timed out"); };
  await run((cx) => find(draw(), "reload-file").handlers.on_click({}, cx));
  assert.deepEqual([panel.code, panel.codeText, Boolean(find(draw(), "reload-file"))], [code, old, true], "a press whose read failed keeps the words and the button");
  host.state.readTextFile = readTextFile;
  await run((cx) => { const { on_click } = find(draw(), "reload-file").handlers; on_click({}, cx); on_click({}, cx); });
  assert.deepEqual([panel.code, code.options.value, panel.selectedLine()], [code, files[path], 151], "pressed twice, it still moves the place once");
  assert.ok(!find(draw(), "reload-file"));

  host.state.readTextFile = async () => { throw new Error("timed out"); }; await follow();
  assert.ok(!find(draw(), "reload-file"), "a read that failed says nothing about the file");
  host.state.readTextFile = readTextFile;

  files[path] = null; await follow();
  await run((cx) => find(draw(), "reload-file").handlers.on_click({}, cx));
  assert.equal(panel.fileError, "This file is no longer available");
});

test("a doc kept as code has Page greyed out once it's too long for one", async () => {
  const path = "C:/repos/api/LIST.md", list = (n) => Array.from({ length: n }, (_, i) => `- item ${i}`).join("\n"), files = { [path]: list(800) };
  const { panel, run, draw } = await docPanel(files);
  await run((cx) => panel.show({ path: "LIST.md" }, cx));
  await run((cx) => panel.showAs("code", cx));
  assert.equal(find(draw(), "as-page").tip, undefined);
  files[path] = list(801);
  await run((cx) => panel.show({ path: "LIST.md" }, cx));
  assert.equal(find(draw(), "as-page").tip, "Too long to show as a page");
});

test("a file that isn't text any more says so in a read that throws, and one that wasn't there opens once it is", async () => {
  const files = { "C:/repos/api/README.md": README }, { panel, run, draw } = await docPanel(files);
  await run((cx) => panel.show({ path: "README.md" }, cx));
  const { readTextFile } = host.state;
  host.state.readTextFile = async () => { throw new Error("too large"); };
  await panel.followPage(cx);
  assert.ok(text(draw()).includes("Couldn't show this file. It may be binary or too large."));
  host.state.readTextFile = readTextFile;

  await run((cx) => panel.show({ path: "new.js" }, cx));
  assert.equal(panel.fileError, "This file is no longer available");
  files["C:/repos/api/new.js"] = "let a;";
  await run((cx) => cx.spawn((cx) => panel.followPage(cx)));
  assert.equal(panel.codeText, "let a;");
});

test("a click on the open file's row tries again when it couldn't be shown", async () => {
  const files = {}, { panel, run, draw } = await docPanel(files);
  panel.width = 830; panel.entries.set("", [{ name: "a.js", dir: false }]);
  const click = () => run((cx) => findAll(find(draw(), "list-column"), (n) => n.kind === "v_virtual_list")[0].handlers.on_item_click("a.js", cx));
  await click();
  assert.equal(panel.fileError, "This file is no longer available");
  files["C:/repos/api/a.js"] = "a();";
  await click();
  assert.equal(panel.codeText, "a();");
});

test("a search hit a page leaves out opens as code at its line, and one it shows opens the page", async () => {
  const text = ["---", "owner: ana", "# hidden: needle", "---", "# The Title", "", "Shown words.", "", "<!-- needle -->", "", "More words <!-- needle -->", "", "See [it][ref].", "", "[ref]: needle.md"].join("\n");
  const { panel, run, draw } = await docPanel({ "C:/repos/api/a.md": text });
  panel.view = "search";
  const open = async (line, query) => {
    panel.results = { context: panel.context, query, groups: [], count: 1, numberChars: 1, rows: [{ path: "a.md", hit: { line, text: text.split("\n")[line - 1] } }] };
    panel.file = null; panel.page = null;
    const list = findAll(draw(), (n) => n.kind === "v_virtual_list")[0];
    await run((cx) => { cx.sleep = async () => { if (panel.page) measure(draw(), 100); }; list.handlers.on_item_click(`h:a.md:${line}`, cx); });
    return panel.page ? "page" : "code";
  };
  const shown = [];
  for (const [line, query] of [[2, "Ana"], [3, "needle"], [5, "title"], [7, "shown"], [9, "needle"], [11, "needle"], [11, "more"], [15, "needle"]]) shown.push([line, await open(line, query)]);
  assert.deepEqual(shown, [[2, "page"], [3, "code"], [5, "page"], [7, "page"], [9, "code"], [11, "code"], [11, "page"], [15, "code"]]);
  assert.equal(panel.file.line, 15);
});

test("a search hit only in where a link goes opens as code, and one in a code block or the link's words opens the page", async () => {
  const text = ["## [Guide](needle.md)", "", "See [it](needle.md) and **this**, a_needle_b.", "", "```md", "[x](needle.md)", "```", "", "![A needle](p.png)", "", "| a | [b](needle.md) |", "| --- | --- |", "| needle | c |", "", "Write `[x](needle.md)` or [`y`](needle.md)."].join("\n"), front = "---\nsee: \"[x](needle.md)\"\n---\n\nWords.";
  const { panel, run, draw } = await docPanel({ "C:/repos/api/a.md": text, "C:/repos/api/b.md": front }), shown = [];
  for (const [line, mark, path = "a.md"] of [[1, "needle"], [1, "guide"], [3, "needle.md"], [3, "a_needle_b"], [3, "**this**"], [6, "needle.md"], [9, "needle"], [11, "needle"], [13, "needle"], [15, "x](needle"], [2, "needle", "b.md"]]) {
    panel.file = null; panel.page = null;
    await run((cx) => { cx.sleep = async () => { if (panel.page) measure(draw(), 100); }; panel.show({ path, line, mark }, cx); });
    shown.push([line, mark, panel.page ? "page" : "code"]);
  }
  assert.deepEqual(shown, [[1, "needle", "code"], [1, "guide", "page"], [3, "needle.md", "code"], [3, "a_needle_b", "page"], [3, "**this**", "page"], [6, "needle.md", "page"], [9, "needle", "page"], [11, "needle", "code"], [13, "needle", "page"], [15, "x](needle", "page"], [2, "needle", "page"]]);
});

test("a search hit opens the page at its piece with its line tinted, and Code opens at that line", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/README.md": README });
  await run((cx) => { cx.sleep = async () => measure(draw(), 100); panel.show({ path: "README.md", line: 11, mark: "push" }, cx); });

  const marked = findAll(draw(), (n) => n.calls?.some(([name]) => name === "highlight_range"));
  assert.deepEqual(pieces({ kind: "div", children: marked, calls: [] }), ["Push to main."]);
  assert.equal(panel.file.scroll.scrolledTo.at(-1), 5, "the title, then four pieces before it");

  panel.file.scroll.y = 350;
  await run((cx) => find(draw(), "as-code").handlers.on_click({}, cx));
  assert.equal(panel.file.line, 7, "the piece at the top of the page");
});

test("at the panel's narrowest VS Code is its icon alone beside the Page switch, leaving room for the file's name", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/README.md": README, "C:/repos/api/a.js": "let a;" });
  const words = async (path, width) => { await run((cx) => panel.show({ path }, cx)); panel.width = width; const button = find(draw(), "open-editor"); assert.match(button.tip, /Open in VS Code/); return text(button); };

  assert.equal(await words("README.md", 280), "");
  assert.equal(await words("README.md", 368), "VS Code");
  assert.equal(await words("a.js", 280), "VS Code", "no switch to make room for");
});

test("Back to a page a search opened returns to where it was scrolled, not to the hit", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/README.md": README, "C:/repos/api/docs/guide.md": "# Guide" });
  await run((cx) => { cx.sleep = async () => measure(draw(), 100); panel.show({ path: "README.md", line: 11, mark: "push" }, cx); });
  const scroll = panel.file.scroll, asked = scroll.scrolledTo.length;

  await run((cx) => panel.followLink("docs/guide.md", cx));
  await run((cx) => { cx.sleep = async () => measure(draw(), 100); panel.goBack(cx); });

  assert.equal(panel.file.scroll, scroll);
  assert.equal(scroll.scrolledTo.length, asked);
});

test("coming back to a session finds its page where it was scrolled", async () => {
  const agent = (address, cwd) => ({ address, state: "live", agent: "claude", cwd, name: address, status: "idle" });
  const { panel, run } = await docPanel({ "C:/repos/api/README.md": README });
  host.state.terminals = [agent("t1", "C:/repos/api"), agent("t2", "C:/repos/web")];
  const quiet = { ...cx, spawn() {} };
  panel.pin("t1", quiet);
  await run((cx) => panel.show({ path: "README.md" }, cx));
  const scroll = panel.file.scroll;

  panel.pin("t2", quiet); panel.loading = false;
  panel.pin("t1", quiet);

  assert.equal(panel.file.path, "README.md");
  assert.equal(panel.file.scroll, scroll);
  assert.equal(scroll.released, undefined);
});

test("a page asks for a picture once, and again only after its file changed", async () => {
  const files = { "C:/repos/api/README.md": "# A\n\n![](pic.png)\n" };
  const { panel, run } = await docPanel(files);
  await run((cx) => panel.show({ path: "README.md" }, cx));
  let asked = 0;
  const counting = { ...cx, spawn(work) { if (work.name !== "askOnce") asked++; } }, draw = () => panel.render(counting);

  draw(); draw();
  assert.equal(asked, 1);

  files["C:/repos/api/README.md"] += "\nMore.\n"; // Its picture may be new too.
  await panel.followPage(cx); draw(); draw();
  assert.equal(asked, 2);
});

test("a jump waits for the pictures above it, which grow once they load", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/README.md": "# A\n\n![](one.png)\n\n## Two\n\nHello.\n" });
  let scrolledAt = null, waits = 0;
  await run((cx) => {
    cx.sleep = async () => {
      waits++; measure(draw(), 30);
      if (waits === 5) panel.page.images.set("one.png", { path: "files-images/one.png", size: { width: 400, height: 300 }, loading: false });
      if (panel.file.scroll.scrolledTo.length) scrolledAt ??= waits;
    };
    panel.show({ path: "README.md", line: 5 }, cx);
  });

  assert.ok(scrolledAt > 5, `scrolled after ${scrolledAt} waits`);
});

test("coming back to a page brings its pictures, so it isn't short while they load again", async () => {
  const { panel, run } = await docPanel({ "C:/repos/api/README.md": "# A\n\n![](one.png)\n", "C:/repos/api/b.md": "# B" });
  await run((cx) => panel.show({ path: "README.md" }, cx));
  const picture = { path: "files-images/one.png", size: { width: 400, height: 300 }, loading: false };
  panel.page.images.set("one.png", picture);

  await run((cx) => panel.followLink("b.md", cx));
  await run((cx) => panel.goBack(cx));

  assert.equal(panel.picture({ src: "one.png" }, cx).path, picture.path);
});

test("a hit on a page's title tints the title, and the tint goes once the file changes", async () => {
  const files = { "C:/repos/api/README.md": "---\nname: x\n---\n# Api\n\nOne.\n" };
  const { panel, run, draw } = await docPanel(files);
  const tinted = () => findAll(draw(), (n) => n.calls?.some(([name]) => name === "highlight_range")).map((n) => n.arg.text);
  await run((cx) => { cx.sleep = async () => measure(draw(), 100); panel.show({ path: "README.md", line: 4, mark: "api" }, cx); });
  assert.deepEqual(tinted(), ["Api"]);
  assert.deepEqual(panel.file.scroll.scrolledTo, [], "the top is where it opens");

  files["C:/repos/api/README.md"] += "\nTwo.\n";
  await panel.followPage(cx);
  assert.deepEqual(tinted(), []);
});

test("a long page draws the pieces near the view, with the rest as tall as they were, and what a press swept stays", async () => {
  const { panel, run, draw } = await docPanel({ "C:/plans/other.md": "Other.", "C:/plans/long.md": `# Plan\n\n${Array.from({ length: 60 }, (_, i) => `Part ${i}.`).join("\n\n")}` });
  await run((cx) => panel.show({ abs: "C:/plans/long.md", path: "long.md" }, cx));
  const { scroll } = panel.file, drawn = () => pieces(find(draw(), "page-C:/plans/long.md")), boxes = () => kids(find(draw(), "page-C:/plans/long.md"));
  Object.assign(scroll, { y: 0, viewport: 500 });
  for (let i = 0; i < 20 && panel.page.heights.size < 61; i++) measure(draw(), 100);
  assert.equal(panel.page.heights.size, 61, "all of it is measured, a few at a time");
  draw();
  assert.ok(drawn().length < 12, `${drawn().length} of 60 are drawn`);
  scroll.y = 3000;
  assert.ok(drawn().includes("Part 30.")); assert.ok(!drawn().includes("Part 0."));
  const at = boxes().findIndex((el) => el.elementId?.endsWith("|31"));
  assert.equal(at, 31, "a jump finds a piece by its number");
  assert.equal(boxes().slice(0, 5).reduce((sum, el) => sum + style(el, "h"), 0), 500, "and those above are as tall as they were");

  find(draw(), "page-C:/plans/long.md").handlers.on_mouse_down({}, cx); draw();
  scroll.y = 0;
  assert.ok(drawn().includes("Part 30."), "a selection goes with its text");
  find(draw(), "page-C:/plans/long.md").handlers.on_mouse_down({}, cx);
  panel.swept.on = false;
  assert.ok(!drawn().includes("Part 30."), "until the next press");

  panel.height += 100; draw();
  assert.ok(panel.drawnAt.pieces.size < 61, "a picture fits the panel's height, so another one has them measured again");
  for (let i = 0; i < 2; i++) { // The second time before it was measured again.
    await run((cx) => panel.show({ abs: "C:/plans/other.md", path: "other.md", prev: panel.file }, cx));
    await run((cx) => panel.goBack(cx));
    draw();
  }
  assert.equal(boxes().slice(-20, -1).reduce((sum, el) => sum + (style(el, "h") ?? 100), 0), 1900, "back on it, it's as long as it was");
});

test("a picture that arrives makes its piece be measured again, since it's taller than its loading line", async () => {
  const dir = mkdtempSync(join(tmpdir(), "files-page-")).replaceAll("\\", "/");
  try {
    writeFileSync(`${dir}/one.png`, new Uint8Array([1, 2, 3]));
    const { panel, run, draw } = await docPanel({ [`${dir}/README.md`]: "# A\n\n![](one.png)\n\nOne.\n" });
    host.state.appHome = dir;
    await run((cx) => panel.show({ abs: `${dir}/README.md`, path: "README.md" }, cx));
    measure(draw(), 30);
    panel.page.images.clear(); // That draw's own ask went nowhere.
    await run((cx) => panel.picture(panel.page.blocks[0], cx));

    assert.match(panel.page.images.get("one.png").path, /\.png$/);
    assert.deepEqual([0, 1, 2].map((i) => panel.page.heights.has(i)), [true, false, true]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a Markdown page is set in the font picked for docs", async () => {
  const { panel, run, draw } = await docPanel({ "C:/plans/p.md": "# Plan\n\nOne." });
  await run((cx) => panel.show({ abs: "C:/plans/p.md", path: "p.md" }, cx));
  const font = () => fontOf(draw(), "One.");
  assert.equal(font(), "Allo TT", "a layout without the setting");
  host.state.layoutOptions = { docs_font: "libron" };
  assert.equal(font(), "Literata");
  assert.equal(fontOf(draw(), "Plan"), "Literata");
  host.state.layoutOptions = {};
});

test("a page is read again on each refresh, though its folder's watch saw nothing", async () => {
  const files = { "C:/repos/api/README.md": README, "C:/plans/p.md": "# Plan\n\nOne." };
  const { panel, run, draw } = await docPanel(files);
  host.state.spaces = [{ id: "s1", folder: "C:/repos/api", active: true, tabs: [] }];
  panel.context.key = panel.key();
  await run((cx) => panel.show({ abs: "C:/plans/p.md", path: "p.md" }, cx));
  Object.assign(panel.context, { dirtyAt: 0, watch: { root: panel.root }, top: { code: 1, stdout: "" }, listedAt: Date.now() });
  files["C:/plans/p.md"] = "# Plan\n\nTwo.";

  await run((cx) => panel.refresh(cx));

  assert.deepEqual(pieces(draw()), ["Two."]);
});

test("a file handed over from Changes lets go of the page its session had open", async () => {
  const agent = (address, cwd) => ({ address, state: "live", agent: "claude", cwd, name: address, status: "idle" });
  const { panel, run } = await docPanel({ "C:/repos/api/README.md": README, "C:/repos/api/b.md": "# B" });
  host.state.terminals = [agent("t1", "C:/repos/api"), agent("t2", "C:/repos/web")];
  const quiet = { ...cx, spawn() {} };
  panel.pin("t1", quiet);
  await run((cx) => panel.show({ path: "README.md" }, cx));
  const scroll = panel.file.scroll;
  panel.pin("t2", quiet); panel.loading = false;

  host.state.shared["tc-files.open"] = { pinned: "t1", location: null, root: "C:/repos/api", path: "b.md", from: "changes", at: Date.now() };
  panel.takeHandoff(quiet); panel.refresh(quiet);

  assert.equal(panel.file.path, "b.md");
  assert.equal(scroll.released, true);
});

test("a link by name gets its address in the piece that uses it", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/README.md": "# A\n\nSee [the guide][g].\n\n## B\n\nText.\n\n[g]: docs/guide.md\n" });
  await run((cx) => panel.show({ path: "README.md" }, cx));
  assert.deepEqual(pieces(draw()), ["See [the guide](docs/guide.md).", "Text."]);
  const { file } = panel;
  await run((cx) => panel.followLink("", cx));
  assert.equal(panel.file, file, "a link with no address goes nowhere");
});

test("a file in a merge conflict is in Go to file once, though git lists it for each side", async () => {
  const { panel, run } = await docPanel({}), { exec } = host.state;
  host.state.exec = async (cmd, args, options) => (args.includes("-co") ? { code: 0, stdout: "a.js\0a.js\0a.js\0b.js\0", stderr: "" } : exec(cmd, args, options));
  await run((cx) => panel.setQuick("js", cx));
  assert.deepEqual(panel.matches().map((match) => match.path), ["a.js", "b.js"]);
});

test("what's typed in Go to file or Search goes on after a reload, in the same view and session", async () => {
  const api = agentsIn({ address: "t2", title: "Api", started: 1 }), live = (waits) => ({ ...cx, timer: { every() {}, after: (_ms, fn) => waits.push(fn) } });
  for (const [view, box] of [["files", "quickInput"], ["search", "searchInput"]]) {
    const was = await panelWith(api);
    was.pinned = "t2"; was.setView(view); was[box].listeners.focus({}, cx); was[box].set_value("nav"); was[box].set_selected_range({ start: 1, end: 1 }); was[box].listeners.change({}, cx);

    const now = await panelWith(api), waits = [];
    for (let i = 0; i < 3; i++) { now.render(live(waits)); for (const fn of waits.splice(0)) fn(cx); }
    assert.deepEqual([now.view, now.pinned, now[box].value(), now[box].selected_range()], [view, "t2", "nav", { start: 1, end: 1 }]);
    assert.equal(view === "files" ? now.quick : now.query, "nav");
    assert.equal(InputState.focused, now[box]);
  }
});

test("a file that opens again in new colors asks for no other draw while the panel draws", async () => {
  const panel = await panelOnRepo(), file = { path: "src/a.js" }, asked = [];
  Object.assign(panel, { width: 1000, file }); panel.context = { key: panel.key(), cwd: "C:/repos/api" };
  for (const folder of ["", "src"]) panel.entries.set(folder, []);
  let drawing = true; const tasks = [], own = { ...cx, notify() { asked.push(drawing); }, spawn: (fn) => tasks.push(fn(own)) };
  panel.reveal(file, own); drawing = false;
  await Promise.all(tasks);
  assert.deepEqual(asked, [false], "Herdr turns down one asked for in the middle of a draw");
});
