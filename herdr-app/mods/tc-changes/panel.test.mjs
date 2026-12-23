import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod as load, style, kids, find, findAll, text, theme } from "../../test/fake-host.mjs";
import { InputState } from "../../test/fake-modules/gpui-base.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { TEXT, ROW, BAR, BESIDE_AT, dress, lookOf } from "../../shared/look.js";
import { textPx } from "../../shared/lines.js";

const { rowPitch, lineView } = await load("tc-changes/diff.js");

const TABULAR = "Allo TT Tabular";

// These are about List and the header over both views; reader-view.test.mjs has Reader.
const loadMod = async (path) => {
  const mod = await load(path);
  if (mod.default) mod.default.prototype.view = () => "list";
  return mod;
};
// The rows a header menu lists, drawn open.
// Opened the way a press opens it, through the popover, then shut again.
const openMenu = (panel, menu) => { find(panel.render(cx), menu.id).handlers.on_open_change(true, cx); const root = panel.render(cx); menu.open = false; return root; };
const cx = { timer: { every() {}, after() {} }, spawn() {}, notify() {}, stop_propagation() {}, focus_handle: () => ({}) };

async function render(props, state = {}) {
  host.reset({ props, ...state });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init(props, cx);
  return state.menu ? openMenu(panel, state.menu === "session" ? panel.picker.menu : panel.viewMenu) : panel.render(cx);
}

test("inside the layout's sheet the panel is bare, under a header in the shared bar height", async () => {
  const root = await render({ bare: true });

  assert.equal(style(root, "bg"), undefined, "a bare panel draws no fill of its own");
  assert.equal(style(root, "border_1"), undefined, "a bare panel draws no border");
  assert.equal(style(kids(root)[0], "h"), BAR, "one bar, its line included");
});

test("opened as a tab of its own, the panel keeps a filled background", async () => {
  const root = await render({});

  assert.equal(style(root, "bg"), theme().background);
});

test("a new copy of the panel names the focused session on its first frame", async () => {
  const root = await render({ bare: true }, {
    focused: { terminal: "t1", cwd: "C:/repos/api/src" },
    terminals: [{ address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api/src", name: "nav-flicker", status: "working" }],
    localStorage: { roots: JSON.stringify([[JSON.stringify([null, "C:/repos/api/src"]), "C:/repos/api"]]) },
  });

  assert.equal(text(find(root, "session-menu-button")), "nav-flicker", "before git answers");
  assert.equal(find(root, "session-menu-button").tip, "Following the active pane: nav-flicker, in api");
});

test("the header names the folder when the focused pane has no agent", async () => {
  const root = await render({ bare: true }, { spaces: [{ id: "s1", name: "api", active: true, folder: "C:/repos/api", tabs: [] }] });

  assert.equal(text(find(root, "session-menu-button")), "api");
});

test("a session in the picker spins while its session works and holds still once it only waits on a background command", async () => {
  const roots = { roots: JSON.stringify([[JSON.stringify([null, "C:/repos/api"]), "C:/repos/api"]]) };
  const shell = { bq7w2k9xe: { app: "claude-code", state: "working", title: "Watch the CI run" } };
  const root = await render({ bare: true }, {
    menu: "session",
    terminals: [
      { address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api", name: "api", status: "working", report: { app: "claude-code", msg: "Running the tests", state: "working" }, records: shell },
      { address: "t2", state: "live", agent: "claude", cwd: "C:/repos/api", name: "web", status: "working", report: { app: "claude-code", msg: "Pushed; CI running", state: "done" }, records: shell },
    ],
    localStorage: roots,
  });
  const spins = (node) => findAll(node, (n) => n.kind === "svg" && String(n.arg).includes("spinner")).length > 0;

  assert.equal(spins(find(root, "session-t1")), true, "a session in its turn spins");
  assert.equal(spins(find(root, "session-t2")), false, "a session only waiting holds still");
});

test("while a newly picked folder first loads, its counts hold their places but don't read zero", async () => {
  // cx.spawn never runs the load, so the panel stays on its first frame for the api checkout.
  const root = await render({ bare: true }, {
    focused: { terminal: "t1", cwd: "C:/repos/api", space: "s1" },
    terminals: [{ address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api", status: "working" }],
  });

  const [count] = findAll(root, (node) => text(node) === "0 files");
  const [totals] = findAll(root, (node) => text(node) === "+0−0");
  assert.ok(count && totals, "the count chip and the totals are drawn, so the header keeps its layout");
  assert.equal(style(count, "opacity"), 0, "the count chip is hidden until git answers");
  assert.equal(style(totals, "opacity"), 0, "the totals are hidden until git answers");
});

test("a new copy of the panel draws the compare row on its first frame for a checkout it found before", async () => {
  const root = await render({ bare: true }, {
    focused: { terminal: "t1", cwd: "C:/repos/api/src", space: "s1" },
    terminals: [{ address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api/src", status: "working" }],
    localStorage: { roots: JSON.stringify([[JSON.stringify([null, "C:/repos/api/src"]), "C:/repos/api"]]) },
  });

  assert.ok(find(root, "compare-branch"), "the Branch, Uncommitted and Last commit row is there before git answers");
});

test("switching away from a folder still loading to a checkout found before draws the compare row at once", async () => {
  host.reset({
    props: { bare: true },
    focused: { terminal: "t1", cwd: "C:/scratch", space: "s1" },
    terminals: [
      { address: "t1", state: "live", agent: "claude", cwd: "C:/scratch", status: "working" },
      { address: "t2", state: "live", agent: "codex", cwd: "C:/repos/web", status: "blocked" },
    ],
    localStorage: { roots: JSON.stringify([[JSON.stringify([null, "C:/repos/web"]), "C:/repos/web"]]) },
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.render(cx);

  // On Windows a pane reports its folder with backslashes, while terminals and the saved
  // roots use forward slashes.
  host.state.panes = [{ pane: "p2", cwd: "C:\\repos\\web" }];
  host.state.focused = { pane: "p2", terminal: "t2", cwd: "C:/repos/web", space: "s2" };
  const root = panel.render(cx);

  assert.ok(find(root, "compare-branch"), "the web checkout's compare row is there before git answers");
});

// Agents make every commit. Herdr's own changes mod has a commit box whose `git add -A`
// would sweep another session's half-done work in, and a port of upstream could bring it back.
test("the panel offers no way to commit, even on an unpinned checkout of its own", async () => {
  const root = await render({ bare: true }, {
    focused: { terminal: "t1", cwd: "C:/repos/api", space: "s1" },
    terminals: [{ address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api", status: "working" }],
  });

  const commitButtons = findAll(root, (node) => text(node) === "Commit");
  assert.equal(commitButtons.length, 0, "no control is labelled Commit");
});

test("a session in the picker falls back to its tc.agent label, then its title, before its folder's name", async () => {
  const roots = ["api", "web", "docs", "site"].map((repo) => [JSON.stringify([null, `C:/repos/${repo}`]), `C:/repos/${repo}`]);
  const root = await render({ bare: true }, {
    menu: "session",
    terminals: [
      { address: "t1", state: "live", report: {}, program: { key: "claude", name: "Claude Code" }, cwd: "C:/repos/api", labels: { "tc.agent": "hq" }, title: "✳ Watch the workers", status: "working" },
      { address: "t2", state: "live", report: {}, program: { key: "claude", name: "Claude Code" }, cwd: "C:/repos/web", title: "✳ Fix the nav flicker", status: "idle" },
      { address: "t3", state: "live", report: {}, program: { key: "claude", name: "Claude Code" }, cwd: "C:/repos/docs", title: "claude", status: "idle" },
      { address: "t4", state: "live", report: {}, program: { key: "opencode", name: "OpenCode" }, cwd: "C:/repos/api", title: "OC | Fix the export", status: "working" },
      // Claude Code's title before it names the session is only the program's name.
      { address: "t5", state: "live", report: {}, program: { key: "claude", name: "Claude Code" }, cwd: "C:/repos/site", title: "✳ Claude Code", status: "idle" },
    ],
    localStorage: { roots: JSON.stringify(roots) },
  });

  assert.match(text(find(root, "session-t1")), /^hqapi$/);
  assert.match(text(find(root, "session-t2")), /Fix the nav flicker/);
  assert.match(text(find(root, "session-t3")), /docs/);
  assert.match(text(find(root, "session-t4")), /^Fix the exportapi$/);
  assert.match(text(find(root, "session-t5")), /^[^A-Za-z]*site$/);
});

// A diff line's number cells, the right-aligned ones before the code.
const numberCells = (line) => kids(line).filter((node) => style(node, "text_right"));

async function panelWithDiff(lines) {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.setLines(lines);
  return panel;
}

test("a picked line is filled blue in place of its green or red, and one with a comment has just its number in blue", async () => {
  const panel = await panelWithDiff(["@@ -1,1 +1,2 @@", "-one", "+two", "+three"]), t = theme();
  panel.open = "src/a.js"; panel.sel = { path: "src/a.js", a: 1, b: 1 };
  const [picked, commented, plain] = [1, 2, 3].map((at) => panel.lineCell(panel.rows[at], at, t, 14, new Set(["-1", "+1"]), panel.inSelection(at), [at]));
  const colors = (line) => [style(line, "bg"), style(numberCells(line)[0], "text_color")];
  assert.deepEqual(colors(picked), [`${t.picked}40`, t.foreground]);
  assert.deepEqual(colors(commented), [`${t.added}2e`, t.picked]);
  assert.deepEqual(colors(plain), [`${t.added}2e`, t.dim]);
});

// At font size 14 a one-digit number column is 11px wide. Code starts after 10px,
// each column and the 10px after it, and the sign's 9px: 40px with one column, 61px with two.
// A hunk header's label starts there too, inside its inset band.
const labelStart = (header) => style(header, "pl") + style(kids(header)[0], "pl");
test("a new file draws one number column, and its hunk header's label starts where its code does", async () => {
  const panel = await panelWithDiff(["@@ -0,0 +1,3 @@", "+one", "+two", "+three", "@@ -9,0 +12,1 @@", "+twelve"]);

  const header = panel.diffRow(panel.rows[4], 4, theme(), 14, new Set());
  const line = panel.diffRow(panel.rows[1], 1, theme(), 14, new Set());

  assert.deepEqual(numberCells(line).map(text), ["1"], "only the new number, with no empty old column before it");
  assert.equal(labelStart(header), panel.codeInset(1, 14));
});

test("a deleted file draws one number column, with no empty new column between its numbers and code", async () => {
  const panel = await panelWithDiff(["@@ -1,2 +0,0 @@", "-gone 1", "-gone 2"]);

  const line = panel.diffRow(panel.rows[2], 2, theme(), 14, new Set());

  assert.deepEqual(numberCells(line).map(text), ["2"]);
  assert.equal(panel.codeInset(1, 14), 40);
});

test("over a file's first lines no band says which they are, since their numbers do", async () => {
  const panel = await panelWithDiff(["@@ -1,2 +1,2 @@", " same", "-old", "+new"]);

  assert.equal(text(panel.diffRow(panel.rows[0], 0, theme(), 14, new Set())), "");
});

test("each changed line carries a sign of its own, so a list's dash in an unchanged line doesn't read as a removal", async () => {
  const panel = await panelWithDiff(["@@ -1,2 +1,2 @@", " - a list item", "-- an old item", "+- a new item"]);
  const sign = (i) => text(kids(panel.diffRow(panel.rows[i], i, theme(), 14, new Set())).filter((node) => style(node, "ml") === -4)[0]);

  assert.deepEqual([1, 2, 3].map(sign), ["", "\u2212", "+"]);
});

test("a changed file keeps its old and new number columns", async () => {
  const panel = await panelWithDiff(["@@ -1,2 +1,2 @@", " same", "-old", "+new"]);

  const added = panel.diffRow(panel.rows[3], 3, theme(), 14, new Set());

  assert.deepEqual(numberCells(added).map(text), ["", "2"], "an added line leaves its old column blank");
  assert.equal(panel.codeInset(2, 14), 61);
});

async function panelShowing(path, width) {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.files = Array.from({ length: 27 }, (_, i) => ({ path: i === 2 ? path : `src/file-${i}.js`, status: "M", add: 1, del: 0 }));
  panel.open = path;
  panel.width = width;
  return panel;
}

const pathOf = (panel) => kids(find(panel.fileHeader(panel.files, theme()), "file-path")).map(text);

test("the open file's place reads 3 of 27 between the previous and next file buttons", async () => {
  const panel = await panelShowing("src/notes.md", 500);

  const steps = find(panel.fileHeader(panel.files, theme()), "file-steps");

  const [previous, place, next] = kids(steps);
  assert.equal(text(place), "3 of 27");
  assert.equal(previous.elementId, "file-prev");
  assert.equal(next.elementId, "file-next");
});

test("with one file there is no place to show, only the two buttons", async () => {
  const panel = await panelShowing("src/notes.md", 500);
  panel.files = [{ path: "src/notes.md", status: "M", add: 1, del: 0 }];

  const steps = find(panel.fileHeader(panel.files, theme()), "file-steps");
  assert.deepEqual(kids(steps).map(child => child.elementId), ["file-prev", "file-next"]);
});

test("a short folder shows whole after the name once it fits, and one of wide glyphs is measured as wide, so it drops", async () => {
  const shown = async (path) => pathOf(await panelShowing(path, 432));

  assert.deepEqual(await shown("src/app-19.js"), ["app-19.js", "src"]);
  assert.deepEqual(await shown("文档/app-19.js"), ["app-19.js"]);
});

test("the place keeps the width of its longest value, thousands separators and all, so nothing beside it shifts", async () => {
  const panel = await panelShowing("src/notes.md", 600);
  panel.files = Array.from({ length: 1200 }, (_, i) => ({ path: `src/file-${i}.js`, status: "M", add: 1, del: 0 }));
  panel.open = "src/file-2.js";

  const [, place] = kids(find(panel.fileHeader(panel.files, theme()), "file-steps"));

  assert.equal(text(place), "3 of 1,200");
  // "1,200 of 1,200" at 13px: eight tabular digits at 8.19px, and two commas and " of " by their own widths.
  assert.equal(style(place, "min_w"), 95);
});

test("as the panel narrows the header's tools fold into a menu, then the file steps go, then the word Viewed, and the name keeps its room", async () => {
  const at = async (width) => {
    const panel = await panelShowing("src/a-longer-name.test.js", width), header = panel.fileHeader(panel.files, theme());
    return { tools: Boolean(find(header, "open-files")), menu: Boolean(find(header, "file-menu")), steps: Boolean(find(header, "file-steps")), word: text(find(header, "file-viewed")) };
  };

  assert.deepEqual(await at(500), { tools: true, menu: false, steps: true, word: "Viewed" });
  assert.deepEqual(await at(400), { tools: false, menu: true, steps: true, word: "Viewed" });
  assert.deepEqual(await at(280), { tools: false, menu: true, steps: false, word: "Viewed" });
  assert.deepEqual(await at(250), { tools: false, menu: true, steps: false, word: "" });
});

test("a short name needs less room, so its header keeps the tools where a long one's folds them", async () => {
  const folds = async (path) => Boolean(find((await panelShowing(path, 360)).fileHeader([], theme()), "file-menu"));

  assert.deepEqual([await folds("src/a-longer-name.test.js"), await folds("src/a.js")], [true, false]);
});

test("the header's menu opens the file in Files and finds in its diff, as the buttons it stands in for do", async () => {
  const panel = await panelShowing("src/a.js", 280);

  const root = openMenu(panel, panel.fileMenu);
  assert.equal(text(find(root, "menu-open-files")), "Open in Files");
  assert.equal(text(find(root, "menu-find")), "Find in changesCtrl+F");
  const windows = host.state.window;
  host.state.window = { ...windows, platform: "macos" };
  assert.equal(text(find(openMenu(panel, panel.fileMenu), "menu-find")), "Find in changes⌘F", "a Mac's own key on a Mac");
  host.state.window = windows;
  find(root, "menu-find").handlers.on_click(null, cx);

  assert.ok(find(panel.render(cx), "find-text"), "the find bar opens");
});

test("the header's menu says a deleted file is gone rather than offering to open it", async () => {
  const panel = await panelShowing("src/a.js", 280);
  Object.assign(panel.files[2], { status: "D", del: 3 });

  const row = find(openMenu(panel, panel.fileMenu), "menu-open-files");

  assert.equal(text(row), "This file was deleted");
  assert.equal(style(row, "cursor_pointer"), undefined, "it isn't drawn as something to press");
});

test("beside the list the header has no file steps, since the list is right there", async () => {
  const panel = await panelShowing("src/a.js", 830);

  assert.equal(find(panel.fileHeader(panel.files, theme()), "file-steps"), null);
});

test("a ticked box with no word says Viewed when hovered", async () => {
  const panel = await panelShowing("src/huge.txt", 230);
  panel.files[panel.files.findIndex((f) => f.path === "src/huge.txt")].viewed = true;

  assert.equal(find(panel.fileHeader(panel.files, theme()), "file-viewed").tip, "Viewed");
});

const longName = "an-extremely-long-component-file-name-that-keeps-going-and-going.tsx";
const longFolder = "src/components/a-very-long-folder-name-for-truncation/";

test("in a wide tab a long name and its folder both show whole", async () => {
  const panel = await panelShowing(longFolder + longName, 3560);

  assert.deepEqual(pathOf(panel), [longName, longFolder.slice(0, -1)]);
});

test("in the side panel a name that fills the header drops its folder, instead of drawing over the buttons", async () => {
  const panel = await panelShowing(longFolder + longName, 400);

  const cell = find(panel.fileHeader(panel.files, theme()), "file-path"), [name, ...after] = kids(cell);

  assert.equal(after.length, 0, "no folder squeezed down beside the name");
  assert.equal(style(cell, "overflow_hidden"), true);
  assert.equal(style(name, "min_w"), 0, "the name can shrink all the way, with an ellipsis");
});

test("with room to spare, the file header shows the folder after the name", async () => {
  const panel = await panelShowing("src/components/pnpm-lock.yaml", 600);

  assert.deepEqual(pathOf(panel), ["pnpm-lock.yaml", "src/components"]);
});

test("the file header keeps the name its room as long as a tool or the word Viewed still shows", async () => {
  // From under the narrowest a panel gets, where the word gives way too.
  for (let width = 250; width < 500; width++) {
    const header = (await panelShowing("docs/quarterly-planning-notes.md", width)).fileHeader([], theme());
    const tools = Boolean(find(header, "open-files")), word = text(find(header, "file-viewed")) === "Viewed";
    const buttons = (tools ? 4 : 3) * ROW + (word ? 14 + 14 + 5 + textPx("Viewed", TEXT) : ROW), gaps = (tools ? 5 : 4) * 2 + (find(header, "file-steps") ? 2 * ROW + 4 : 0);
    const room = width - 2 * style(header, "px") - 2 * style(find(header, "file-path"), "px") - buttons - gaps;
    assert.ok(room >= 80 || (!tools && !word), `at ${width}px the name has ${room}px`);
  }
});

test("a refresh whose git answer hasn't changed leaves the open diff as it is, and a new answer redraws it", async () => {
  let diff = "diff --git a/src/a.js b/src/a.js\n@@ -2,1 +2,1 @@\n-const a = 1;\n+const a = 2;\n";
  const reads = [];
  host.reset({
    props: { bare: true },
    exec: async (_command, args) => args.includes("diff") ? { code: 0, stdout: diff, stderr: "" } : { code: 1, stdout: "", stderr: "" },
    readTextFile: async (path) => { reads.push(path); return "// a\nconst a = 2;\n"; },
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, open: "src/a.js", context: { key: panel.key() } });
  panel.files = [{ path: "src/a.js", status: "M", add: 1, del: 1, fresh: false }];

  await panel.load("src/a.js", panel.context);
  const drawn = panel.rows;
  await panel.load("src/a.js", panel.context);

  assert.equal(reads.length, 1, "the second, unchanged answer reads no file");
  assert.equal(panel.rows, drawn, "and redraws nothing");

  diff = diff.replace("const a = 2;", "const a = 3;");
  await panel.load("src/a.js", panel.context);

  assert.equal(reads.length, 2);
  assert.equal(panel.rows.find((row) => row.kind === "+").text, "const a = 3;");
});

test("an untracked file read again with the same text keeps its drawn diff, and new text redraws it", async () => {
  let content = "first line\nsecond line\n";
  host.reset({ props: { bare: true }, readTextFile: async () => content });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, open: "notes.md", context: { key: panel.key() } });
  panel.files = [{ path: "notes.md", status: "A", add: 0, del: 0, fresh: true }];

  await panel.load("notes.md", panel.context);
  const drawn = panel.rows;
  panel.files = [{ path: "notes.md", status: "A", add: 0, del: 0, fresh: true }];
  await panel.load("notes.md", panel.context);

  assert.equal(panel.rows, drawn, "the same text redraws nothing");
  assert.equal(panel.files[0].add, 2, "a refreshed list still learns the file's line count");

  content = "first line\nsecond line, edited\n";
  await panel.load("notes.md", panel.context);

  assert.equal(panel.rows.at(-1).text, "second line, edited");
});

test("an untracked file with Windows line endings draws its lines without the carriage return", async () => {
  host.reset({ props: { bare: true }, readTextFile: async () => "first line\r\nsecond line\r\n" });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, open: "notes.md", context: { key: panel.key() } });
  panel.files = [{ path: "notes.md", status: "A", add: 0, del: 0, fresh: true }];

  await panel.load("notes.md", panel.context);

  assert.deepEqual(panel.rows.filter(row => row.kind === "+").map(row => row.text), ["first line", "second line"]);
});

test("opening a new file fills in its line count on its list row, even when no other file has additions", async () => {
  host.reset({ props: { bare: true }, readTextFile: async () => "one\ntwo\nthree\n" });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, loading: false, open: "notes.md", context: { key: panel.key() } });
  panel.files = [{ path: "notes.md", status: "A", add: 0, del: 0, fresh: true }, { path: "todo.md", status: "A", add: 0, del: 0, fresh: true }];
  panel.render(cx);

  await panel.load("notes.md", panel.context);

  panel.render(cx);
  const row = panel.fileRow(panel.files[0], theme(), panel.countSlots(panel.files));
  assert.equal(text(row), "Anotes.md+3");
});

// A panel already showing C:/repos/api, as a finished refresh leaves it.
async function panelOnRepo(files, state = {}) {
  host.reset({ props: { bare: true }, ...state });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, loading: false, files, context: { key: panel.key() } });
  return panel;
}

test("an empty panel hides its zero counts, and its View menu still reaches hidden whitespace", async () => {
  const panel = await panelOnRepo([]);

  const root = openMenu(panel, panel.viewMenu);

  assert.equal(text(find(root, "file-count")), "0 files");
  assert.equal(style(find(root, "file-count"), "opacity"), 0, "\"0 files\" is hidden but keeps its place");
  assert.equal(style(find(root, "changes-totals"), "opacity"), 0, "\"+0 −0\" too");
  assert.ok(find(root, "show-whitespace"), "hidden whitespace can be what emptied the list");
});

// Whether a View row's switch draws on: the knob at the right, on the accent color.
const isOn = (row) => findAll(row, (n) => style(n, "bg") === theme().picked && style(n, "justify_end") === true).length === 1;

test("the View menu's switches show what's on, and flipping one keeps the menu open", async () => {
  const panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: 2, del: 1 }]);
  panel.viewMenu.open = true;
  const row = (id) => find(panel.render(cx), id);

  assert.deepEqual(["split-view", "wrap-lines", "whole-file", "show-whitespace"].map((id) => isOn(row(id))), [false, true, false, false], "as they start out");
  row("show-whitespace").handlers.on_click({}, cx);
  row("whole-file").handlers.on_click({}, cx);
  row("split-view").handlers.on_click({}, cx);

  assert.equal(panel.viewMenu.open, true);
  assert.deepEqual(["split-view", "wrap-lines", "whole-file", "show-whitespace"].map((id) => isOn(row(id))), [true, true, true, true]);
  assert.equal(panel.options.hideWhitespace, false);
});

test("with files, the counts show", async () => {
  const root = (await panelOnRepo([{ path: "src/a.js", status: "M", add: 2, del: 1 }])).render(cx);

  assert.equal(style(find(root, "file-count"), "opacity"), undefined);
  assert.equal(text(find(root, "changes-totals")), "+2−1");
});

// The big change from the narrow-panel report: 28 files, one of them 5,000 new lines.
const bigChange = [{ path: "huge.txt", status: "A", add: 5000, del: 0 },
  ...Array.from({ length: 27 }, (_, i) => ({ path: `src/file-${i}.js`, status: "M", add: 2, del: 4 }))];

// As the panel is once it has read the shown session's plan.
const withPlan = (panel, plan = {}) => Object.assign(panel, { plan: { key: panel.planWant().key, on: null, path: "C:\\Users\\me\\.claude\\plans\\fix-nav.md", guessed: false, error: null, progress: { done: 7, dropped: 0, total: 12 }, ...plan } });

// What the header draws at a width, following the api folder with nothing focused.
const headerAt = async (width, { files = bigChange, plan = {}, pinned = null } = {}) => {
  const panel = withPlan(await panelOnRepo(files, pinned ? { terminals: [{ address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api", name: pinned, status: "idle" }], localStorage: { roots: JSON.stringify([[JSON.stringify([null, "C:/repos/api"]), "C:/repos/api"]]) } } : {}), plan);
  Object.assign(panel, { width, base: { sha: "abc123", ref: "main", ahead: 2 } });
  if (pinned) { panel.pinned = "t1"; panel.context = { key: panel.key() }; panel.plan.key = panel.planWant().key; }
  const root = openMenu(panel, panel.viewMenu), header = find(root, "changes-header");
  return { header, root, panel, has: (id) => Boolean(find(header, id)), view: text(find(header, "view-menu-button")) };
};
const IN_HEADER = ["compare-branch", "branch-base", "file-count", "changes-totals", "view-reader"];

test("as the header narrows the readouts go first, then the compare choices move into the View menu", async () => {
  const at = async (width) => { const h = await headerAt(width, { plan: { path: null } }); const button = find(h.header, "view-menu"); return IN_HEADER.filter((id) => h.has(id) && !find(button, id)); };

  assert.deepEqual(await at(0), IN_HEADER, "before the panel is measured");
  assert.deepEqual(await at(950), IN_HEADER);
  assert.deepEqual(await at(830), ["compare-branch", "file-count", "changes-totals", "view-reader"], "at the width I keep it");
  assert.deepEqual(await at(640), ["compare-branch", "file-count", "view-reader"]);
  assert.deepEqual(await at(530), ["file-count", "changes-totals", "view-reader"], "the choices' room brings the totals back");
  assert.deepEqual(await at(368), ["file-count", "view-reader"]);
  assert.deepEqual(await at(280), ["view-reader"], "as two icons");
});

test("with the compare choices in it, the View button names the picked one and its menu changes it", async () => {
  const wide = await headerAt(830), narrow = await headerAt(368);

  assert.equal(wide.view, "View");
  assert.equal(find(find(wide.header, "view-menu-list"), "compare-branch"), null, "one copy of the choices");
  assert.equal(narrow.view, "Branch");

  find(narrow.root, "compare-last").handlers.on_click({}, cx);

  assert.equal(narrow.panel.options.compare, "last");
  assert.equal(narrow.panel.viewMenu.open, false, "a pick closes the menu");
  assert.equal(text(find(narrow.panel.render(cx), "view-menu-button")), "Last commit");
});

test("a file opened in Files from a Changes tab keeps naming the session it follows", async () => {
  const panel = await panelOnRepo(bigChange, { terminals: [{ address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api", name: "nav-flicker", status: "idle" }], focused: { terminal: "t1", cwd: "C:/repos/api" } });

  panel.showInFiles("C:/repos/api", "src/a.js");

  assert.deepEqual(host.state.shared["tc-files.open"].location, { cwd: "C:/repos/api", on: null, target: "t1" });
});

test("the panel's timer shuts a menu left open by a switch to another tab", async () => {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel(), ticks = [];
  let focused = true;
  const live = { ...cx, focus_handle: () => ({ is_focused: () => focused }), timer: { every: (_ms, fn) => ticks.push(fn), after() {} } };
  panel.init({ bare: true }, live);
  for (const menu of [panel.picker.menu, panel.viewMenu, panel.fileMenu]) {
    focused = true;
    menu.setOpen(true, live);
    ticks.forEach((tick) => tick(live));
    assert.equal(menu.open, true, "in use");
    focused = false;
    ticks.forEach((tick) => tick(live));
    assert.equal(menu.open, false);
  }
});

test("in a narrow panel the menu's Branch row says what it compares against, since the header can't", async () => {
  const { panel, has } = await headerAt(368);
  panel.base = { ...panel.base, ref: "origin/main" };
  const root = openMenu(panel, panel.viewMenu);

  assert.equal(has("branch-base"), false);
  assert.equal(text(find(root, "compare-branch")), "Branchorigin/main · 2 commits");
  assert.equal(find(root, "compare-branch").tip, "Everything since origin/main · 2 commits");
  assert.equal(style(find(root, "view-menu-list"), "w"), 264);
  panel.width = 280;
  assert.equal(style(find(openMenu(panel, panel.viewMenu), "view-menu-list"), "w"), 232, "6px from the panel's left edge");
  assert.equal(text(find(root, "compare-last")), "Last commit");
});

test("the readouts give way before the session's name cuts, and the name gives way before the controls", async () => {
  let cut = 0;
  for (let width = 280; width <= 830; width += 10) {
    const { header, panel, has } = await headerAt(width, { pinned: "a-sixteen-letter" });
    const name = style(kids(find(header, "session-menu-button"))[1], "max_w") + 34, whole = panel.picker.px(panel.sessions?.() ?? [{ address: "t1", label: "a-sixteen-letter", root: "C:/repos/api" }], "t1", {});
    const readouts = ["branch-base", "file-count", "changes-totals"].filter((id) => has(id));
    if (readouts.length) assert.ok(name >= whole, `at ${width}px ${readouts} show beside a name cut to ${name} of ${whole}px`);
    else if (name < whole) cut++;
    assert.ok(name >= 120 || width < 320, `at ${width}px the name has ${name}px`);
  }
  assert.ok(cut, "some widths do cut it");
});

test("the session's button leaves room for the longer compare choice the View button can name", async () => {
  const { panel } = await headerAt(300, { pinned: "a-sixteen-letter" });
  const name = (compare) => { panel.options = { ...panel.options, compare }; return style(kids(find(panel.render(cx), "session-menu-button"))[1], "max_w"); };

  assert.ok(name("uncommitted") < name("branch") - 20);
});

test("the Plan button loses its count and then moves into the menu, where it still opens", async () => {
  const shown = async (width) => { const { header } = await headerAt(width, { pinned: "a-sixteen-letter" }); return find(header, "open-plan"); };

  assert.equal(text(await shown(830)), "Plan7 of 12");
  assert.equal(text(await shown(320)), "Plan");
  const row = await shown(279);
  assert.equal(text(row), "Open plan");
  host.ran = [];
  row.handlers.on_click({}, cx);
  assert.equal(host.state.shared["tc-files.open"]?.path, "fix-nav.md", "this one isn't a doc Docs lists");
});

test("the open-in-a-tab button stays whole, outside the part of the header that can clip", async () => {
  const { header } = await headerAt(279);

  assert.equal(kids(header).at(-1), find(header, "open-tab"));
  assert.equal(style(kids(header)[0], "overflow_hidden"), true);
  assert.equal(style(kids(header)[0], "min_w"), 0, "that part can shrink, so it never pushes the button out");
});

test("the Plan button counts what's done, with a green check once everything is", async () => {
  const button = async (plan) => find(withPlan(await panelOnRepo(bigChange), plan).render(cx), "open-plan");
  const green = (node) => findAll(node, (n) => style(n, "text_color") === theme().finished_words).length > 0;

  const some = await button({}), all = await button({ progress: { done: 11, dropped: 1, total: 12 } });

  assert.equal(text(some), "Plan7 of 12");
  assert.equal(green(some), false);
  assert.equal(text(all), "Plan11 of 11", "a dropped item isn't left to do");
  assert.equal(green(all), true);
  const count = findAll(all, (n) => text(n) === "11 of 11" && style(n, "text_color")).at(-1);
  assert.equal(style(count, "text_color"), theme().muted, "green words are too faint on a pressed button");
  assert.equal(text(await button({ progress: null })), "Plan", "a plan with no checklist");
  assert.equal(await button({ path: null }), null, "a session with no plan");
});

test("in a panel too narrow for it, an unreadable plan says so in the View menu", async () => {
  const { root, header } = await headerAt(279, { pinned: "a-sixteen-letter", plan: { progress: null, error: "Couldn't read C:/plans/gone.md" } });
  const row = find(root, "plan-missing");

  assert.ok(find(find(header, "view-menu-list"), "plan-missing"), "in the menu, not beside it");
  assert.equal(text(row), "Couldn't read the plan");
  assert.match(row.tip, /C:\/plans\/gone\.md/);
  assert.equal(row.handlers.on_click, undefined, "nothing to open");
  assert.equal(style(row, "text_color"), lookOf(dress(theme())).faint);
});

test("a plan its session named but Changes can't read says so, and opens nothing", async () => {
  const panel = withPlan(await panelOnRepo(bigChange), { progress: null, error: "Couldn't read C:/plans/gone.md" });

  const root = panel.render(cx);
  panel.openPlan();

  assert.equal(find(root, "open-plan"), null);
  assert.match(find(root, "plan-missing").tip, /C:\/plans\/gone\.md/);
  assert.equal(host.state.shared["tc-files.open"], undefined);
});

test("the Plan button opens a plan Docs lists in Docs, and any other as a file in Files", async () => {
  const opened = async (plan) => {
    const panel = withPlan(await panelOnRepo(bigChange), plan);
    host.ran = [];
    panel.openPlan();
    return { files: host.state.shared["tc-files.open"], ran: host.ran.map((r) => JSON.stringify(r)).join(" ") };
  };
  const { folders } = await loadMod("../shared/docs-open.js");

  const listed = await opened({ path: `${folders()[0]}/fix-nav.md`.replaceAll("/", "\\") });
  const inRepo = await opened({ path: "C:\\repos\\api\\docs\\plan.md" });
  const notADoc = await opened({ path: `${folders()[0]}/notes.txt` });
  const remote = await opened({ path: `${folders()[0]}/fix-nav.md`, on: "mini" });

  assert.match(listed.ran, /tc-docs/);
  assert.equal(listed.files, undefined);
  assert.deepEqual([inRepo.files.root, inRepo.files.path], ["C:/repos/api/docs", "plan.md"]);
  assert.doesNotMatch(inRepo.ran, /tc-docs/);
  assert.equal(notADoc.files.path, "notes.txt", "Docs lists only Markdown");
  assert.equal(remote.files.path, "fix-nav.md", "Docs reads only this computer");
});

test("a plan that can't be watched is read again once a minute, and any other is left to its folder watch", async () => {
  const read = async (plan, watch = null) => {
    const panel = Object.assign(withPlan(await panelOnRepo(bigChange), { loading: false, ...plan }), { planWatch: watch });
    const before = panel.plan;
    panel.pollPlan(cx);
    return panel.plan !== before;
  };

  assert.equal(await read({ on: "mini", loadedAt: Date.now() - 61000 }), true);
  assert.equal(await read({ on: "mini", loadedAt: Date.now() - 50000 }), false);
  assert.equal(await read({ on: null, loadedAt: 0 }), true, "its folder wasn't there to watch");
  assert.equal(await read({ on: null, loadedAt: 0 }, { id: "x" }), false);
});

test("a guess reads each plan once, then only the ones that changed", async () => {
  const plans = { "a.md": "# A\n\nIn C:/repos/web", "b.md": "# B\n\nWork in C:/repos/api", "c.md": "# C" }, dir = "C:\\Users\\me\\.claude\\plans";
  const reads = [];
  const panel = await panelOnRepo(bigChange, {
    home: "C:/Users/me",
    exec: async (cmd) => ({ code: 0, stdout: cmd === "cmd" ? Object.keys(plans).join("\r\n") : "main\n", stderr: "" }),
    readTextFile: async (path) => { if (path.endsWith("/plan.md")) return null; reads.push(path.split("\\").at(-1)); return plans[path.split("\\").at(-1)]; },
  });
  let changed;
  host.state.watchFolder = () => Object.assign(new Promise((resolve) => { changed = resolve; }), { cancel() {} });
  const tasks = [], live = { ...cx, sleep: async () => {}, spawn: (task) => { tasks.push(task(live)); } };
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve)); };

  panel.loadPlan(live); await settle();
  assert.equal(panel.plan.path, `${dir}\\b.md`);
  assert.deepEqual(reads.splice(0), ["a.md", "b.md"]);

  panel.loadPlan(live, true); await settle();
  assert.deepEqual(reads.splice(0), ["b.md"], "the plan it found, for its count");

  panel.root = "C:/repos/web"; panel.loadPlan(live); await settle();
  assert.equal(panel.plan.path, `${dir}\\a.md`, "another checkout is looked for afresh");
  panel.root = "C:/repos/api"; panel.loadPlan(live); await settle();
  assert.equal(panel.plan.path, `${dir}\\b.md`);
  reads.length = 0;

  plans["a.md"] += "\n\nAlso C:/repos/api";
  changed([`${dir}\\a.md`]); await settle();
  assert.equal(panel.plan.path, `${dir}\\a.md`);
  assert.deepEqual(reads.splice(0), ["a.md"]);

});

test("one command Herdr refuses leaves the panel hearing the ones after it", async () => {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const opened = [], live = { ...cx, sleep: () => new Promise(() => {}), spawn: (task) => { task(live); } }, panel = new Panel(), turn = () => new Promise((resolve) => setImmediate(resolve));
  panel.openInFiles = () => opened.push("files"); panel.view = () => "list"; panel.toggleTab = () => { throw new Error("refused"); };
  panel.init({ bare: true }, live);
  host.command("tc-changes.open-tab"); await turn();
  host.command("tc-changes.open-files"); await turn();
  assert.deepEqual(opened, ["files"]);
});

test("the command that opens the plan opens it once, though the side panel and a tab both hear it", async () => {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const opened = [], live = { ...cx, sleep: () => new Promise(() => {}), spawn: (task) => { task(live); } };
  for (const name of ["side", "tab"]) { const panel = new Panel(); panel.openPlan = () => opened.push(name); panel.init({ bare: true }, live); panel.plan = { path: "C:/p.md" }; }

  host.command("tc-changes.open-plan"); host.command("tc-changes.open-plan"); // The fake gives each to one listener.
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(opened.length, 1);
});

const manyFiles = Array.from({ length: 12 }, (_, i) => ({ path: `src/file-${i}.js`, status: "M", add: 1, del: 0 }));

test("filtering files shows the match count inside the box, as Go to file does", async () => {
  const panel = await panelOnRepo(manyFiles);
  panel.filter = "file-1";

  assert.equal(text(find(panel.render(cx), "file-filter")), "3 matches");
});

test("a filter that matches nothing says what was filtered under the box, once, and clears it", async () => {
  const panel = await panelOnRepo(manyFiles);
  panel.filter = "zzzz";

  assert.equal(find(panel.render(cx), "file-filter-note"), null);
  assert.ok(stateLine(panel.render(cx), 'No files match “zzzz”'));

  find(panel.render(cx), "filter-none").handlers.on_click({}, cx);
  assert.equal(panel.filter, ""); assert.equal(find(panel.render(cx), "filter-none"), null);
});

test("in the side panel a long file name drops its folder from the list row, instead of a stray cut glyph", async () => {
  const panel = await panelOnRepo([]);
  panel.width = 368;

  const file = { path: "src/components/an-extremely-long-component-file-name-that-keeps-going.tsx", status: "M", add: 1, del: 1 };
  const row = panel.fileRow(file, theme(), panel.countSlots([file]));

  assert.equal(text(row), "Man-extremely-long-component-file-name-that-keeps-going.tsx+1−1");
});

// The name and what follows it in a file's row.
const rowPath = (panel, file) => kids(kids(panel.fileRow(file, theme(), panel.countSlots([file])))[1]);

test("two files of one name each show the folder that tells them apart, and a third shows its own", async () => {
  const files = ["herdr-app/mods/tc-changes/panel.test.mjs", "herdr-app/mods/tc-files/panel.test.mjs", "herdr-app/mods/tc-files/shown.js"].map((path) => ({ path, status: "M", add: 179, del: 97 }));
  const panel = await panelOnRepo(files);
  panel.width = 830;

  const parts = files.map((file) => rowPath(panel, file));

  assert.deepEqual(parts.map((row) => text(row[1])), ["tc-changes", "tc-files", "…/tc-files"]); // Cut at a slash.
  assert.deepEqual(parts.map((row) => Boolean(style(row[1], "flex_none"))), [true, true, false], "which keeps its place beside a name that has to cut");
  assert.ok(style(parts[0][1], "max_w") < 100, "and leaves the name over half the row");

  const room = panel.pathRoom(panel.countSlots([files[0]]), files[0]), [name, folder] = parts[0];
  assert.equal(textPx(text(name), TEXT) + 8 + style(folder, "max_w"), room, "the folder takes what the whole name leaves, and no more");

  const long = ["tc-changes", "tc-files"].map((mod) => ({ path: `herdr-app/mods/${mod}/a-much-longer-name.test.mjs`, status: "M", add: 179, del: 97 }));
  const tight = await panelOnRepo(long);
  tight.width = 830;
  assert.deepEqual(long.map((file) => text(rowPath(tight, file)[1])), ["tc-changes", "tc-files"], "beside a name that has to cut, it stays");

  panel.width = 600; // Stacked, so the rows have the whole panel.
  assert.equal(text(rowPath(panel, files[0])[1]), "herdr-app/mods/tc-changes", "with room for the whole folder, that says it too");
  panel.width = 830;
  panel.files = files.slice(1);
  assert.equal(text(rowPath(panel, files[1])[1]), "…/tc-files", "the only one of its name left needs no telling apart");
});

test("a name that fits shows whole beside its folder, and only the folder cuts", async () => {
  const file = { path: "herdr-app/mods/tc-docs/answers.js", status: "M", add: 15, del: 9 };
  const panel = await panelOnRepo([file]);
  panel.width = 830;

  const [name, folder] = rowPath(panel, file);

  assert.deepEqual([text(name), style(name, "flex_none")], ["answers.js", true]);
  assert.equal(style(folder, "text_ellipsis_start"), true);
});

test("a file already viewed shows a check in place of its letter, and its name steps back", async () => {
  const files = [{ path: "a.js", status: "M", add: 1, del: 1, viewed: true }, { path: "b.js", status: "M", add: 1, del: 1 }];
  const panel = await panelOnRepo(files), [seen, fresh] = files.map((file) => panel.fileRow(file, theme(), panel.countSlots(files)));

  assert.deepEqual([seen, fresh].map((row) => text(kids(row)[0])), ["", "M"]);
  assert.deepEqual([seen, fresh].map((row) => style(kids(row)[1], "text_color")), [theme().dim, theme().foreground]);
});

test("a long name alone in its row takes the row up to the counts", async () => {
  const panel = await panelOnRepo([]);
  panel.width = 866;

  const file = { path: longName, status: "A", add: 3, del: 0 };
  assert.equal(style(rowPath(panel, file)[0], "max_w"), undefined);
});

test("a short folder still shows whole beside its name in the list", async () => {
  const panel = await panelOnRepo([]);
  panel.width = 368;

  const file = { path: "src/crlf.txt", status: "M", add: 30, del: 30 };

  assert.equal(text(panel.fileRow(file, theme(), panel.countSlots([file]))), "Mcrlf.txtsrc+30−30");
});

test("a file row's counts sit in two columns as wide as the list's longest, so they line up down the list", async () => {
  const files = [
    { path: "a.js", status: "M", add: 1, del: 1 },
    { path: "b.js", status: "A", add: 1204, del: 0 },
    { path: "c.js", status: "D", add: 0, del: 30 },
  ];
  const panel = await panelOnRepo(files);
  panel.width = 368;
  const slots = panel.countSlots(files);

  const counts = files.map(f => kids(panel.fileRow(f, theme(), slots)).slice(2));

  // At 13px a tabular digit is 8.19px and a sign 0.65em and "." and "K" by their own: "+1.2K" 38px and "−30" 25px.
  assert.deepEqual(counts.map((row) => row.map((cell) => style(cell, "min_w"))), [[38, 25], [38, 25], [25]]);
  assert.deepEqual(counts.map((row) => row.map(text)), [["+1", "−1"], ["+1.2K", ""], ["−30"]], "a file with nothing added leaves that room to its name");
  assert.deepEqual(files.map((f) => panel.pathRoom(slots, f) - panel.pathRoom(slots, files[0])), [0, 0, 38 + 8]);
  assert.equal(style(counts[0][0], "justify_end"), true, "right-aligned, so the last digits line up");
  // Tabular digits: a 1 takes an 8's room, so "+1" and "+8" end in the same place.
  assert.equal(findAll(counts[1][0], (n) => style(n, "font_family") === TABULAR).length, 1, "+1.2K in the font's own tabular digits");
});

test("a huge file's counts are shortened in its row, so they don't take the names' room, and its tooltip has them whole", async () => {
  const files = [[999, 1000], [1250, 9949], [9950, 15000]].map(([add, del], i) => ({ path: `${i}.js`, status: "M", add, del }));
  const panel = await panelOnRepo(files), rows = files.map((file) => panel.fileRow(file, theme(), panel.countSlots(files)));

  assert.deepEqual(rows.map((row) => kids(row).slice(-2).map(text)), [["+999", "−1K"], ["+1.3K", "−9.9K"], ["+10K", "−15K"]]);
  assert.equal(rows[2].tip, "+9,950 −15,000");
});

test("the comment count shows only on the row of the session a send would reach", async () => {
  const roots = [[JSON.stringify([null, "C:/repos/api"]), "C:/repos/api"]];
  const agent = (address, name) => ({ address, state: "live", agent: "claude", cwd: "C:/repos/api", name, status: "idle" });
  const panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: 1, del: 0 }], {
    terminals: [agent("t1", "fix-nav"), agent("t2", "docs-pass")],
    localStorage: { roots: JSON.stringify(roots), "comments::C:/repos/api": JSON.stringify([{ id: "c1", path: "src/a.js", lines: "1", quote: [], marks: [], text: "why?" }]) },
  });
  panel.pinned = "t1";
  panel.context = { key: panel.key() };

  const root = openMenu(panel, panel.picker.menu);

  assert.equal(text(find(root, "session-t1")), "fix-navapi1");
  assert.equal(text(find(root, "session-t2")), "docs-passapi", "the other session in the folder wouldn't get the comments");
  assert.deepEqual([text(find(root, "comments-send")), find(root, "comments-send").tip], ["Send to fix-nav", undefined], "all there, so nothing to add");
  host.state.terminals[0].name = "fix-the-nav-flicker-on-sign-in";
  const long = find(panel.render(cx), "comments-send");
  assert.deepEqual([text(long), long.tip], ["Send", "Send to fix-the-nav-flicker-on-sign-in"], "never cut off in the button");
});

test("Back to changes from Files opens that session and file in the side panel's Changes", async () => {
  const files = [{ path: "src/a.js", status: "M", add: 1, del: 0 }, { path: "src/b.js", status: "M", add: 1, del: 0 }];
  const panel = await panelOnRepo(files);
  panel.open = "src/a.js";
  host.state.shared["tc-changes.back"] = { pinned: null, location: null, path: "src/b.js", revealed: false, at: Date.now() };

  panel.render(cx);

  assert.equal(panel.open, "src/b.js");
  assert.equal(host.state.shared["tc-changes.back"], null, "taken once");
});

test("a Changes tab leaves Back to changes for the side panel's copy", async () => {
  const panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: 1, del: 0 }], { props: {} });
  host.state.shared["tc-changes.back"] = { pinned: null, location: null, path: "src/a.js", at: Date.now() };

  panel.render(cx);

  assert.ok(host.state.shared["tc-changes.back"], "still there for the side panel");
});

test("a filter left over from a longer list doesn't empty a short one that has no box to clear it", async () => {
  const panel = await panelOnRepo(manyFiles.slice(0, 5));
  panel.filter = "zzzz";

  const root = panel.render(cx);

  assert.equal(find(root, "file-filter"), null, "no box past 8 files");
  assert.equal(panel.shownFiles().length, 5, "every file still listed");
});

test("with no agent to receive the send, each session in the folder shows the count, so you can pick one", async () => {
  const roots = [[JSON.stringify([null, "C:/repos/api"]), "C:/repos/api"]];
  const agent = (address, name) => ({ address, state: "live", agent: "claude", cwd: "C:/repos/api", name, status: "idle" });
  const panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: 1, del: 0 }], {
    terminals: [agent("t1", "fix-nav"), agent("t2", "docs-pass")],
    localStorage: { roots: JSON.stringify(roots), "comments::C:/repos/api": JSON.stringify([{ id: "c1", path: "src/a.js", lines: "1", quote: [], marks: [], text: "why?" }]) },
  });

  const root = openMenu(panel, panel.picker.menu);

  assert.equal(panel.target(), null, "following focus with no agent focused");
  assert.equal(text(find(root, "session-t1")), "fix-navapi1");
  assert.equal(text(find(root, "session-t2")), "docs-passapi1");
  const said = () => /(No agent runs in this folder\. )?Pick a session above to send comments to\./.exec(text(panel.render(cx)))?.[0];
  assert.equal(said(), "Pick a session above to send comments to.", "a shell beside them has the focus");
  host.state.terminals = [];
  assert.equal(said(), "No agent runs in this folder. Pick a session above to send comments to.");
});

// The box around the file list: the element whose child holds the "changes-list" virtual list.
const fileListBox = (root) => findAll(root, (node) => kids(node).some((inner) => kids(inner).some((list) => list.kind === "v_virtual_list" && list.arg.id === "changes-list")))[0];
const fileList = (root) => findAll(root, (node) => node.kind === "v_virtual_list" && node.arg.id === "changes-list")[0];

test("while a file is open the file list is five and a half rows tall, so more below shows, and scrolls to keep that file in view", async () => {
  const panel = await panelOnRepo(manyFiles);
  // The list's 6px padding over its rows, then the box's 1px bottom line.
  assert.equal(style(fileListBox(panel.render(cx)), "h"), 6 + 10.5 * ROW + 1, "with no file open the list is taller");

  panel.pick("src/file-9.js", cx);

  assert.equal(style(fileListBox(panel.render(cx)), "h"), 6 + 5.5 * ROW + 1);
  assert.deepEqual(panel.fileScroll.scrolledTo, [9]);
});

test("narrowing the panel until the list goes back over the diff scrolls to the open file again", async () => {
  const panel = await panelOnRepo(manyFiles);
  panel.width = 830; panel.wasColumned = true; panel.widening.at = 0;
  panel.pick("src/file-9.js", cx);

  find(panel.render(cx), "changes").handlers.on_size_change({ width: 400 }, cx);

  assert.deepEqual([panel.width, panel.fileScroll.scrolledTo], [400, [9, 9]]);
});

test("a draw that comes by itself in a drag takes the width, and the list still scrolls to the open file after it", async () => {
  const panel = await panelOnRepo(manyFiles);
  panel.width = 830; panel.wasColumned = true; panel.widening.at = Date.now();
  panel.pick("src/file-9.js", cx);

  const waits = [], edge = { ...cx, timer: { after: (_ms, fn) => waits.push(fn) } };
  find(panel.render(cx), "changes").handlers.on_size_change({ width: 400 }, edge);
  panel.render(cx);
  assert.deepEqual([panel.width, panel.fileScroll.scrolledTo], [400, [9]]);
  panel.widening.at = 0; waits.splice(0).forEach((fn) => fn(edge));
  assert.deepEqual(panel.fileScroll.scrolledTo, [9, 9]);
});

// The left column a wide panel puts the file list in.
const listColumn = (root) => find(root, "list-column") ?? undefined;

test("at the side panel's usual 830px the filter box and file list sit in a column, and the diff takes the full height beside it", async () => {
  const panel = await panelOnRepo(manyFiles);
  panel.width = 830;
  panel.pick("src/file-9.js", cx);

  const root = panel.render(cx);
  const column = listColumn(root);

  assert.ok(column, "a column is drawn");
  assert.ok(find(column, "file-filter"), "the Filter box is in it");
  assert.ok(fileList(column), "and the file list");
  assert.equal(find(column, "file-viewed"), null, "the file header sits beside it, over the diff");
  assert.equal(style(fileListBox(root), "h"), undefined, "the list fills the column instead of stopping at five rows");
  assert.equal(style(fileListBox(root), "flex_1"), true);
  assert.deepEqual(panel.fileScroll.scrolledTo, [9], "it still scrolls to keep the open file in view");
});

test("in a panel too narrow for both, the list stays over the diff", async () => {
  const panel = await panelOnRepo(manyFiles);
  panel.width = BESIDE_AT;
  assert.ok(listColumn(panel.render(cx)), "just enough room");
  panel.width = BESIDE_AT - 1;
  panel.pick("src/file-9.js", cx);

  const root = panel.render(cx);

  assert.equal(listColumn(root), undefined, "no column");
  assert.ok(fileListBox(root), "the list is still there");
});

test("a one-file list's box holds its row and padding inside its bottom line, so it doesn't scroll", async () => {
  const panel = await panelOnRepo([{ path: "app.js", status: "M", add: 1, del: 1 }]);

  const box = fileListBox(panel.render(cx));

  assert.equal(style(box, "h"), 28 + 12 + 1, "one 28px row, 6px above and below it, and the 1px line");
  assert.equal(style(box, "border_b"), 1);
});

// The element that draws a state line's text, like "No uncommitted changes".
const stateLine = (root, words) => findAll(root, (node) => style(node, "min_h") === 28 && text(node) === words)[0];

test("with no files, the empty line sits where a file row would and no line runs under it", async () => {
  const panel = await panelOnRepo([]);

  const root = panel.render(cx);
  const line = stateLine(root, "No changes on this branch");
  const box = findAll(root, (node) => style(node, "min_h") === 28 + 12 + 1)[0];

  assert.ok(line, "the empty line is drawn in a 28px row's slot");
  assert.equal(style(line, "px"), 8, "with a row's 8px inset");
  assert.ok(box && kids(box).length === 1, "in the list's box, which keeps a one-row list's height");
  assert.equal(style(box, "border_b"), undefined, "nothing sits under it, so no line closes it off");
});

test("in a wide tab with no files, the empty line sits over the diff instead of wrapping in the file column", async () => {
  const panel = await panelOnRepo([]);
  panel.width = 1600;

  const root = panel.render(cx);
  const line = stateLine(root, "No changes on this branch");

  assert.ok(line, "the empty line is drawn");
  assert.equal(findAll(listColumn(root), (node) => node === line).length, 0, "not in the file column");
});

test("a file's status letter is amber for modified, apart from deleted's red and added's green", async () => {
  const panel = await panelOnRepo([{ path: "a.js", status: "M", add: 1, del: 1 }, { path: "b.js", status: "D", add: 0, del: 2 }, { path: "c.js", status: "A", add: 2, del: 0 }]);
  const letter = (status) => findAll(panel.render(cx), (node) => style(node, "w") === 14 && text(node) === status)[0];

  assert.equal(style(letter("M"), "text_color"), theme().changed);
  assert.equal(style(letter("D"), "text_color"), theme().removed);
  assert.equal(style(letter("A"), "text_color"), theme().added_words);
});

test("a git error says what failed in the error color, and tries again; a folder with no repo isn't an error", async () => {
  const panel = await panelOnRepo([]), asked = [];
  panel.error = "Error: fatal: unable to read index file"; panel.refresh = (_cx, force) => asked.push(force);

  const line = stateLine(panel.render(cx), "Couldn't load the changes. fatal: unable to read index file");
  assert.equal(style(line, "text_color"), theme().error);
  find(panel.render(cx), "state-way").handlers.on_click({}, cx);
  assert.deepEqual(asked, [true]);

  panel.error = "This folder isn't in a git repository, so it has no changes to show";
  assert.equal(style(stateLine(panel.render(cx), panel.error), "text_color"), theme().muted);
  assert.equal(find(panel.render(cx), "state-way"), null, "trying again finds the same");
});

test("with nothing changed, one button leads to where something is", async () => {
  const panel = await panelOnRepo([]), press = () => find(panel.render(cx), "state-way").handlers.on_click({}, cx);
  panel.refresh = () => {};
  panel.options = { ...panel.options, compare: "uncommitted", hideWhitespace: true };
  panel.onlySpace = true; assert.ok(stateLine(panel.render(cx), "Only whitespace changed, which is hidden"));
  press(); assert.deepEqual([panel.options.hideWhitespace, panel.options.compare], [false, "uncommitted"]);
  panel.onlySpace = false;
  press(); assert.equal(panel.options.compare, "last");
  press(); assert.equal(panel.options.compare, "branch");
  panel.hasHead = false;
  assert.equal(find(panel.render(cx), "state-way"), null, "a repo with no commit has nowhere else to look");
});

test("while a folder loads, the list keeps its bottom line, so the line doesn't blink on a switch", async () => {
  const panel = await panelOnRepo([]);
  panel.loading = true;

  const root = panel.render(cx);
  const box = findAll(root, (node) => style(node, "min_h") === 28 + 12 + 1)[0];

  assert.ok(stateLine(root, "Loading changes…"), "the loading line is drawn in a row's slot");
  assert.equal(style(box, "border_b"), 1);
});

test("beside the column, side by side waits until the diff itself is 900px wide, so the new side stays in view", async () => {
  const panel = await panelOnRepo(manyFiles);
  panel.width = 1000;
  panel.render(cx);
  assert.equal(panel.split, false, "a 710px diff stays one column");

  panel.width = 1280;
  panel.render(cx);
  assert.equal(panel.split, true, "a diff past 900px shows before and after");
});

test("beside the column the side-by-side toggle flips what the diff's own width picked, and flipping back follows the width again", async () => {
  const panel = await panelOnRepo(manyFiles);
  panel.width = 1000;

  panel.toggleSplit();
  panel.render(cx);
  assert.equal(panel.split, true, "turned on, though the 710px diff alone would stay one column");

  panel.toggleSplit();
  assert.equal(panel.splitOverride, null, "back to following the width");
});

test("a Changes tab saves its width only when it crosses into another layout, not on every resize", async () => {
  const panel = await panelOnRepo(manyFiles, { props: {} });
  const resize = (width) => { panel.widening.at = 0; find(panel.render(cx), "changes").handlers.on_size_change({ width }, cx); }; // Each from an edge at rest.

  resize(1000);
  assert.equal(host.state.shared["tc-changes.tabWidth"], 1000, "the first width is saved");
  resize(1050);
  assert.equal(host.state.shared["tc-changes.tabWidth"], 1000, "a resize inside the same layout writes nothing");
  resize(1300);
  assert.equal(host.state.shared["tc-changes.tabWidth"], 1300, "side by side turns on, so it's saved");
});

test("in the column a long file name drops its folder, measured against the column rather than the tab", async () => {
  const panel = await panelOnRepo([]);
  panel.width = 1400;

  const file = { path: "src/components/an-extremely-long-component-file-name-that-keeps-going.tsx", status: "M", add: 1, del: 1 };
  const row = panel.fileRow(file, theme(), panel.countSlots([file]));

  assert.equal(text(row), "Man-extremely-long-component-file-name-that-keeps-going.tsx+1−1");
});

test("a new Changes tab draws its column from the first frame when the last tab was wide", async () => {
  const panel = await panelOnRepo(manyFiles, { props: {}, shared: { "tc-changes.tabWidth": 1100 } });

  assert.ok(listColumn(panel.render(cx)), "no frame of the one-column stack before its width is known");
});

test("the side panel draws its own last layout from the first frame, not a Changes tab's", async () => {
  const shown = async (shared) => Boolean(listColumn((await panelOnRepo(manyFiles, { shared })).render(cx)));

  assert.equal(await shown({ "tc-changes.tabWidth": 1100 }), false);
  assert.equal(await shown({ "tc.sideWidth": 830 }), true);
});

test("clicking the open file's row again leaves its diff open", async () => {
  const panel = await panelOnRepo(manyFiles);
  panel.pick("src/file-3.js", cx);

  fileList(panel.render(cx)).handlers.on_item_click("src/file-3.js", cx);

  assert.equal(panel.open, "src/file-3.js");
});

test("ticking Viewed opens the next file you haven't viewed, skipping ones you have", async () => {
  const panel = await panelOnRepo([
    { path: "src/a.js", status: "M", add: 1, del: 0 },
    { path: "src/b.js", status: "M", add: 2, del: 0, viewed: true },
    { path: "src/c.js", status: "M", add: 3, del: 0 },
  ]);
  panel.pick("src/a.js", cx);

  panel.toggleViewed(cx);

  assert.equal(panel.files[0].viewed, true);
  assert.equal(panel.open, "src/c.js");
});

test("ticking Viewed on the last unviewed file stays on it", async () => {
  const panel = await panelOnRepo([
    { path: "src/a.js", status: "M", add: 1, del: 0, viewed: true },
    { path: "src/b.js", status: "M", add: 2, del: 0 },
  ]);
  panel.pick("src/b.js", cx);

  panel.toggleViewed(cx);

  assert.equal(panel.files[1].viewed, true);
  assert.equal(panel.open, "src/b.js");
});

test("unticking Viewed stays on that file", async () => {
  const panel = await panelOnRepo([
    { path: "src/a.js", status: "M", add: 1, del: 0, viewed: true },
    { path: "src/b.js", status: "M", add: 2, del: 0 },
  ]);
  panel.pick("src/a.js", cx);

  panel.toggleViewed(cx);

  assert.equal(panel.files[0].viewed, false);
  assert.equal(panel.open, "src/a.js");
});

test("pending comments fold to one row with Send, and open on a click", async () => {
  const roots = [[JSON.stringify([null, "C:/repos/api"]), "C:/repos/api"]];
  const panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: 1, del: 0 }], {
    terminals: [{ address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api", name: "fix-nav", status: "idle" }],
    localStorage: { roots: JSON.stringify(roots), "comments::C:/repos/api": JSON.stringify([
      { id: "c1", path: "src/a.js", lines: "1", quote: [], marks: [], text: "why?" },
      { id: "c2", path: "src/a.js", lines: "4", quote: [], marks: [], text: "rename this" },
    ]) },
  });
  panel.pinned = "t1";
  panel.context = { key: panel.key() };

  const folded = panel.render(cx);
  assert.equal(text(find(folded, "comments-toggle")), "2 commentsSend to fix-nav");
  assert.equal(find(folded, "comment-c1"), null, "the comments themselves stay folded away");

  find(folded, "comments-toggle").handlers.on_click(null, cx);

  const open = panel.render(cx);
  assert.equal(text(find(open, "comment-c2")), "a.js \u00b7 line 4rename this", "which lines it's about, then its words under them");
  assert.equal(style(find(open, "comment-remove-c1"), "size"), ROW, "easy to hit beside a row whose own click jumps the diff");

  // At the foot of the file column there's room for the button's word alone.
  panel.width = 830;
  const column = find(panel.render(cx), "list-column");
  assert.equal(text(find(column, "comments-toggle")), "2 commentsSend");
  assert.equal(find(column, "comments-send").tip, "Send to fix-nav");
});

test("find has its count between its arrows and its close, and says when there are more than it counted", async () => {
  const panel = await panelShowing("src/notes.md", 368);
  const row = () => { const all = kids(kids(panel.findBar(theme())).at(-1)); return [all.map((el) => el.elementId ?? null), text(all[2])]; }, order = ["find-prev", "find-next", "find-count", null, "find-close"];
  assert.deepEqual(row(), [order, "0 of 0"]);
  let stopped = false; panel.findBar(theme()).handlers["on_mouse_down left"]({}, { stop_propagation: () => { stopped = true; } }); assert.ok(stopped, "a press on the count leaves the keyboard in the box");
  panel.query = "x"; assert.deepEqual(row(), [order, "No results"]);
  panel.matches = Array(10000); panel.findAt = 41; assert.deepEqual(row(), [order, "42 of 10,000+"]);
});

test("the change arrows draw a different icon from the find arrows one row below", async () => {
  const panel = await panelShowing("src/notes.md", 368);
  panel.changes = [3];
  const icon = (node) => kids(node)[0].arg;

  const header = panel.fileHeader(panel.files, theme()), find_ = panel.findBar(theme());

  assert.notEqual(icon(find(header, "change-prev")), icon(find(find_, "find-prev")));
  assert.notEqual(icon(find(header, "change-next")), icon(find(find_, "find-next")));
});

// A cx whose spawn runs its task, so a test can wait for the async work a click starts.
function runningCx() {
  const tasks = [];
  const live = { ...cx, spawn: (task) => { tasks.push(task(live)); }, settle: () => Promise.all(tasks) };
  return live;
}

test("ticking Viewed on an untracked file moves on once its blob hash comes back", async () => {
  const panel = await panelOnRepo([
    { path: "notes/new.md", status: "U", add: 3, del: 0, fresh: true },
    { path: "src/b.js", status: "M", add: 2, del: 0 },
  ], { exec: async (_command, args) => args.includes("hash-object") ? { code: 0, stdout: "9f2c1e\n", stderr: "" } : { code: 1, stdout: "", stderr: "" } });
  panel.pick("notes/new.md", cx);
  const live = runningCx();

  panel.toggleViewed(live);
  await live.settle();

  assert.equal(panel.files[0].viewed, true);
  assert.equal(panel.files[0].sig, "blob:9f2c1e");
  assert.equal(panel.open, "src/b.js");
});

test("a file picked while an untracked file's hash is out stays open when the hash comes back", async () => {
  let answer;
  const panel = await panelOnRepo([
    { path: "notes/new.md", status: "U", add: 3, del: 0, fresh: true },
    { path: "src/b.js", status: "M", add: 2, del: 0 },
    { path: "src/c.js", status: "M", add: 1, del: 0 },
  ], { exec: (_command, args) => args.includes("hash-object") ? new Promise((resolve) => { answer = resolve; }) : Promise.resolve({ code: 1, stdout: "", stderr: "" }) });
  panel.pick("notes/new.md", cx);
  const live = runningCx();

  panel.toggleViewed(live);
  panel.pick("src/c.js", cx);
  answer({ code: 0, stdout: "9f2c1e\n", stderr: "" });
  await live.settle();

  assert.equal(panel.files[0].viewed, true, "the untracked file is still marked viewed");
  assert.equal(panel.open, "src/c.js");
});

// A Changes tab in the left half of a 4K screen: 1,640px wide, so a 1,360px diff beside the
// file column, side by side, with one line far longer than half of that. Long lines scroll
// sideways only with wrapping off, so these panels turn it off; wrapPanel below leaves it on.
const wideLine = `const message = "${"a much longer replacement line that runs well past the edge ".repeat(3)}";`;
async function splitPanel(lines = ["@@ -1,3 +1,3 @@", " const a = 1;", "-const b = 2;", `+${wideLine}`, " const c = 3;"], wrap = false) {
  const file = { path: "src/a.js", status: "M", add: 1, del: 1 };
  const panel = await panelOnRepo([file], { shared: { "tc.wrapLines": wrap } });
  panel.open = file.path;
  panel.setLines(lines);
  panel.width = 1640;
  panel.frameWidth = 1360;
  panel.render(cx);
  return panel;
}
const frame = (panel) => find(panel.render(cx), "changes-diff-frame");
const wheel = (panel, delta, modifiers = {}) => {
  let stopped = false;
  frame(panel).handlers.on_scroll_wheel({ delta, modifiers, touch_phase: "moved" }, { ...cx, notify() {}, stop_propagation() { stopped = true; } });
  return stopped;
};
// A side-by-side row's code boxes, left then right: the clipping box past each half's numbers.
const codeBoxes = (panel, k) => kids(panel.splitRow(panel.cells[k], k, theme(), 14, new Set()))
  .filter((half) => kids(half).length).map((half) => kids(half).at(-1));
const changedCell = (panel) => panel.cells.findIndex((cell) => cell.left != null && cell.right != null && panel.rows[cell.right].kind === "+");

test("side by side keeps two halves the diff's own width, so a long line can't push the new side off-screen", async () => {
  const panel = await splitPanel();

  assert.equal(panel.split, true);
  assert.equal(style(frame(panel), "min_w"), 0, "the frame is no wider than the view");
  for (const box of codeBoxes(panel, changedCell(panel))) assert.equal(style(box, "overflow_hidden"), true, "each half cuts its own code");
});

test("a sideways scroll moves both halves' code together, and their line numbers stay put", async () => {
  const panel = await splitPanel();

  assert.equal(wheel(panel, { x: -120, y: 0 }), true);

  assert.equal(panel.diffX, 120);
  const [left, right] = codeBoxes(panel, changedCell(panel));
  assert.equal(style(kids(left)[0], "ml"), -120);
  assert.equal(style(kids(right)[0], "ml"), -120);
  const half = kids(panel.splitRow(panel.cells[changedCell(panel)], 0, theme(), 14, new Set()))[2];
  assert.ok(numberCells(half).every((cell) => style(cell, "ml") === undefined));
});

test("a sideways scroll stops at the start and where the longest line ends", async () => {
  const panel = await splitPanel();

  wheel(panel, { x: 400, y: 0 });
  assert.equal(panel.diffX, 0);

  wheel(panel, { x: -100000, y: 0 });
  assert.ok(panel.diffX > 0);
  assert.equal(panel.diffX, panel.maxDiffX());
  const end = panel.diffX;
  wheel(panel, { x: -50, y: 0 });
  assert.equal(panel.diffX, end);
});

test("shift with a plain wheel scrolls the halves sideways, and a plain wheel still scrolls the diff down", async () => {
  const panel = await splitPanel();

  assert.equal(wheel(panel, { x: 0, y: -60 }), false, "the list below gets a plain wheel");
  assert.equal(panel.diffX, 0);

  assert.equal(wheel(panel, { x: 0, y: -60 }, { shift: true }), true);
  assert.equal(panel.diffX, 60);
});

test("a thumb under the diff shows how far it has scrolled sideways, and dragging it scrolls", async () => {
  const panel = await splitPanel();
  const thumb = () => find(panel.render(cx), "changes-diff-thumb");
  assert.ok(thumb(), "shown at rest, since the cut alone can read as the line's end");
  assert.equal(style(thumb(), "left"), 0);

  thumb().handlers.on_mouse_down({ position: { x: 700, y: 900 }, modifiers: {} }, cx);
  frame(panel).handlers.on_window_mouse_move({ position: { x: 760, y: 900 }, pressed_button: "left", modifiers: {} }, cx);
  assert.ok(panel.diffX > 60, "the content moves farther than the thumb");
  assert.ok(style(thumb(), "left") > 0);

  frame(panel).handlers.on_window_mouse_move({ position: { x: 5000, y: 900 }, pressed_button: "left", modifiers: {} }, cx);
  assert.equal(panel.diffX, panel.maxDiffX());
  frame(panel).handlers.on_window_mouse_up({ position: { x: 5000, y: 900 }, modifiers: {} }, cx);
  assert.equal(panel.thumbDrag, null);
});

test("the thumb sits under the last row of a short diff, and at the panel's foot under a tall one", async () => {
  const panel = await splitPanel();
  const track = () => find(panel.render(cx), "changes-diff-track");
  Object.assign(panel.diffScroll, { viewport_size: () => ({ width: 1360, height: 800 }), offset: () => ({ x: 0, y: 0 }) });

  assert.equal(style(track(), "top"), panel.cells.length * 18);
  assert.equal(style(track(), "bottom"), undefined);

  Object.assign(panel.diffScroll, { viewport_size: () => ({ width: 1360, height: 60 }) });
  assert.equal(style(track(), "bottom"), 0);
  assert.equal(style(track(), "top"), undefined);
});

test("with every line fitting its half there's no thumb and nothing to scroll", async () => {
  const panel = await splitPanel(["@@ -1,2 +1,2 @@", " const a = 1;", "-const b = 2;", "+const b = 3;"]);

  assert.equal(find(panel.render(cx), "changes-diff-thumb"), null);
  assert.equal(wheel(panel, { x: -120, y: 0 }), false);
  assert.equal(panel.diffX, 0);
});

test("another file starts scrolled to its left edge", async () => {
  const panel = await splitPanel();
  wheel(panel, { x: -120, y: 0 });

  panel.open = "src/b.js";
  panel.render(cx);

  assert.equal(panel.diffX, 0);
});

test("one column keeps its own sideways scroll as wide as the longest line", async () => {
  const panel = await splitPanel();
  panel.toggleSplit();
  panel.render(cx);

  assert.equal(panel.split, false);
  assert.ok(style(frame(panel), "min_w") > 1360);
  assert.equal(find(panel.render(cx), "changes-diff-thumb"), null);
  assert.equal(wheel(panel, { x: -120, y: 0 }), false, "the native scroll area takes it");
});

test("in a half scrolled sideways, a press still picks its side by where it lands in the frame", async () => {
  const panel = await splitPanel();
  wheel(panel, { x: -300, y: 0 });
  const k = changedCell(panel);
  panel.pointAt = () => ({ index: k, below: null });

  panel.pressRow({ local_position: { x: 1000, y: 0 }, modifiers: {} }, cx);

  assert.equal(panel.sel.side, "after");
});

test("stepping to a find match past a half's edge scrolls the halves to it, and back to one at the start", async () => {
  const panel = await splitPanel();
  const cw = 14 * 0.64;
  panel.setQuery("edge");
  const last = panel.matches.length - 1;

  panel.stepFind(last - panel.findAt);
  panel.render(cx);
  const { from, to } = panel.matches[last];
  assert.ok(from * cw >= panel.diffX && to * cw <= panel.diffX + panel.codeWidth(), "the last \"edge\" is inside the half");

  panel.setQuery("const");
  panel.stepFind(0);
  panel.render(cx);
  assert.equal(panel.diffX, 0);
});

test("stepping to a change scrolls the halves to where the line changed", async () => {
  const tail = "word ".repeat(30);
  const panel = await splitPanel(["@@ -1,2 +1,2 @@", " const a = 1;", `-const s = "${tail}old";`, `+const s = "${tail}new";`]);

  panel.stepChange(1);
  panel.render(cx);

  assert.ok(panel.diffX > 0, "the changed word sits past the half's edge");
  assert.ok(163 * 14 * 0.64 <= panel.diffX + panel.codeWidth());
});

test("a reload while find is open leaves the halves scrolled where they were", async () => {
  const lines = ["@@ -1,3 +1,3 @@", " const a = 1;", "-const b = 2;", `+${wideLine}`, " const c = 3;"];
  const panel = await splitPanel(lines);
  panel.setQuery("const");
  wheel(panel, { x: -300, y: 0 });

  panel.setLines([...lines, "+const d = 4;"]);
  panel.render(cx);

  assert.equal(panel.diffX, 300);
});

test("a long hunk header alone gives the halves nothing to scroll, since headers aren't shifted", async () => {
  const panel = await splitPanel([`@@ -1,2 +1,2 @@ export async function ${"handleTheIncomingRequestForTheUser".repeat(3)}(input) {`, " const a = 1;", "-const b = 2;", "+const b = 3;"]);

  assert.equal(panel.maxDiffX(), 0);
  assert.equal(find(panel.render(cx), "changes-diff-thumb"), null);
});

test("at 200% zoom a sideways scroll and the thumb move by written pixels, not window pixels", async () => {
  const panel = await splitPanel();
  host.state.settings = { ...host.state.settings, zoom: 2 };
  panel.frameWidth = 2720;
  panel.render(cx);
  const end = panel.maxDiffX();

  wheel(panel, { x: -120, y: 0 });
  assert.equal(panel.diffX, 60);

  panel.diffX = 0;
  const { track, thumb } = panel.thumbBox();
  find(panel.render(cx), "changes-diff-thumb").handlers.on_mouse_down({ position: { x: 700, y: 900 }, modifiers: {} }, cx);
  frame(panel).handlers.on_window_mouse_move({ position: { x: 800, y: 900 }, pressed_button: "left", modifiers: {} }, cx);
  assert.equal(panel.diffX, Math.round(50 * end / (track - thumb)));
});

test("a gap row lights while pressed and shows its lines only when released over it", async () => {
  const lines = Array.from({ length: 30 }, (_, k) => k + 1 === 20 ? "changed 20" : `line ${k + 1}`);
  host.reset({
    props: { bare: true },
    exec: async (_command, args) => args.includes("diff") ? { code: 0, stdout: ["diff --git a/src/a.js b/src/a.js", "@@ -17,7 +17,7 @@ function load(path) {", " line 17", " line 18", " line 19", "-line 20", "+changed 20", " line 21", " line 22", " line 23", ""].join("\n"), stderr: "" } : { code: 1, stdout: "", stderr: "" },
    readTextFile: async () => lines.join("\n") + "\n",
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, open: "src/a.js", context: { key: panel.key() } });
  panel.files = [{ path: "src/a.js", status: "M", add: 1, del: 1, fresh: false }];
  await panel.load("src/a.js", panel.context);
  const row = rowPitch(14), header = (index) => panel.diffRow(panel.rows[index], index, theme(), 14, new Set());
  const at = (index) => ({ local_position: { x: 200, y: index * row + 4 }, modifiers: {} });

  assert.equal(text(header(0)), "Show 16 linesfunction load(path) {");
  const resting = style(kids(header(0))[0], "bg");
  panel.pressRow(at(0), cx);
  assert.notEqual(style(kids(header(0))[0], "bg"), resting, "the pressed band differs from the resting one");
  assert.equal(panel.rows.length, 10, "nothing opens on the press alone");

  panel.releaseRow(cx, at(3));
  assert.equal(panel.rows.length, 10, "a release over another row opens nothing");
  assert.equal(style(kids(header(0))[0], "bg"), resting);

  panel.pressRow(at(0), cx);
  panel.releaseRow(cx, { local_position: { x: 200, y: -40 }, modifiers: {} });
  assert.equal(panel.rows.length, 10, "a release above the diff, where the row lookup clamps to row 0, opens nothing");

  panel.pressRow(at(0), cx);
  panel.releaseRow(cx, at(0));
  assert.equal(panel.rows.length, 26);
  assert.equal(text(header(0)), "Hide 16 linesfunction load(path) {");
});

test("lines you opened above a change stay shown when the agent changes a line among them", async () => {
  const file = (changed) => Array.from({ length: 30 }, (_, k) => changed.includes(k + 1) ? `changed ${k + 1}` : `line ${k + 1}`).join("\n") + "\n";
  const hunk = (at) => [`@@ -${at - 3},7 +${at - 3},7 @@`, ...[3, 2, 1].map(k => ` line ${at - k}`), `-line ${at}`, `+changed ${at}`, ...[1, 2, 3].map(k => ` line ${at + k}`)];
  let changed = [20];
  host.reset({
    props: { bare: true },
    exec: async (_command, args) => args.includes("diff") ? { code: 0, stdout: ["diff --git a/src/a.js b/src/a.js", ...changed.flatMap(hunk), ""].join("\n"), stderr: "" } : { code: 1, stdout: "", stderr: "" },
    readTextFile: async () => file(changed),
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, open: "src/a.js", context: { key: panel.key() } });
  panel.files = [{ path: "src/a.js", status: "M", add: 1, del: 1, fresh: false }];
  await panel.load("src/a.js", panel.context);
  panel.toggleGap(panel.rows.find(row => row.gap?.first === 1).gap);

  changed = [5, 20];
  await panel.load("src/a.js", panel.context);

  const shown = panel.rows.filter(row => row.kind === " ").map(row => row.number);
  assert.deepEqual(shown.filter(n => n < 17), [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], "every unchanged line you opened, on both sides of the new change");
});

test("a comment on a file deleted since opens its diff at the line, though the file is already open and folded", async () => {
  const base = Array.from({ length: 30 }, (_, k) => `line ${k + 1}`);
  let diff = ["@@ -19,3 +19,3 @@", " line 19", "-line 20", "+changed 20", " line 21"];
  host.reset({
    props: { bare: true },
    exec: async (_command, args) => args.includes("diff") ? { code: 0, stdout: ["diff --git a/src/a.js b/src/a.js", ...diff, ""].join("\n"), stderr: "" } : { code: 1, stdout: "", stderr: "" },
    readTextFile: async () => base.with(19, "changed 20").join("\n") + "\n",
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel(), jobs = [];
  const spawning = { ...cx, spawn: (job) => { jobs.push(job(spawning)); } };
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, open: "src/a.js", context: { key: panel.key() } });
  panel.files = [{ path: "src/a.js", status: "M", add: 1, del: 1, fresh: false }];
  await panel.load("src/a.js", panel.context);
  const line = panel.rows.findIndex((row) => row.kind === "-");
  panel.sel = { path: "src/a.js", a: line, b: line };
  panel.draft = "why?";
  panel.addComment(cx);

  panel.files = [{ path: "src/a.js", status: "D", add: 0, del: 30, fresh: false }];
  diff = ["@@ -1,30 +0,0 @@", ...base.map((text) => `-${text}`)];
  await panel.load("src/a.js", panel.context);
  assert.equal(panel.hidden, "deleted", "the open file folds");
  panel.diffScroll.scrolledTo = [];
  panel.openComment(panel.pending()[0], spawning);
  await Promise.all(jobs);

  assert.equal(panel.hidden, null);
  assert.equal(panel.diffScroll.scrolledTo.at(-1), panel.rows.findIndex((row) => row.text === "line 20"));
});

test("a comment's bar and click follow its lines when the agent adds lines above them", async () => {
  // Line 19 reads like the commented line 21, so finding it by text alone would pick line 19.
  const base = Array.from({ length: 30 }, (_, k) => k === 18 || k === 20 ? "}" : `line ${k + 1}`);
  const changed = base.with(19, "changed 20");
  const hunk = (at) => [`@@ -17,7 +${at},7 @@`, " line 17", " line 18", " }", "-line 20", "+changed 20", " }", " line 22", " line 23"];
  let file = changed, diff = hunk(17);
  host.reset({
    props: { bare: true },
    exec: async (_command, args) => args.includes("diff") ? { code: 0, stdout: ["diff --git a/src/a.js b/src/a.js", ...diff, ""].join("\n"), stderr: "" } : { code: 1, stdout: "", stderr: "" },
    readTextFile: async () => file.join("\n") + "\n",
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, open: "src/a.js", context: { key: panel.key() } });
  panel.files = [{ path: "src/a.js", status: "M", add: 1, del: 1, fresh: false }];
  await panel.load("src/a.js", panel.context);
  const at = (text) => panel.rows.findIndex(row => row.text === text);
  panel.sel = { path: "src/a.js", a: at("changed 20"), b: at("changed 20") + 1 };
  panel.draft = "why a brace here?";
  panel.addComment(cx);

  file = ["// header", "import x;", ...changed];
  diff = ["@@ -1,3 +1,5 @@", "+// header", "+import x;", " line 1", " line 2", " line 3", ...hunk(19)];
  await panel.load("src/a.js", panel.context);

  const marked = panel.commentedMarks(panel.pending());
  const mine = panel.rows.filter(row => row.number !== undefined && marked.has(row.kind + row.number)).map(row => `${row.number} ${row.text}`);
  assert.deepEqual(mine, ["22 changed 20", "23 }"], "the mark is on the lines commented, two lines further down");
  panel.diffScroll.scrolledTo = [];
  panel.openComment(panel.pending()[0], cx);
  assert.deepEqual(panel.diffScroll.scrolledTo, [at("changed 20")], "a click scrolls to the comment's first line");
});

test("a comment's line label follows its lines, and one whose line the agent rewrote keeps its label", async () => {
  const base = Array.from({ length: 30 }, (_, k) => `line ${k + 1}`);
  const hunk = (at, line, added) => [`@@ -${line - 3},7 +${at},7 @@`, ...[3, 2, 1].map(k => ` line ${line - k}`), `-line ${line}`, `+${added}`, ...[1, 2, 3].map(k => ` line ${line + k}`)];
  const changed = base.with(9, "changed 10").with(19, "changed 20");
  let file = changed, diff = [...hunk(7, 10, "changed 10"), ...hunk(17, 20, "changed 20")];
  host.reset({
    props: { bare: true },
    exec: async (_command, args) => args.includes("diff") ? { code: 0, stdout: ["diff --git a/src/a.js b/src/a.js", ...diff, ""].join("\n"), stderr: "" } : { code: 1, stdout: "", stderr: "" },
    readTextFile: async () => file.join("\n") + "\n",
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, open: "src/a.js", context: { key: panel.key() } });
  panel.files = [{ path: "src/a.js", status: "M", add: 2, del: 2, fresh: false }];
  await panel.load("src/a.js", panel.context);
  const at = (text) => panel.rows.findIndex(row => row.text === text);
  for (const [first, last, note] of [["changed 20", "line 21", "why?"], ["changed 10", "changed 10", "rename"]]) {
    panel.sel = { path: "src/a.js", a: at(first), b: at(last) };
    panel.draft = note;
    panel.addComment(cx);
  }

  file = ["// header", "import x;", ...changed.with(9, "rewritten 10")];
  diff = ["@@ -1,3 +1,5 @@", "+// header", "+import x;", " line 1", " line 2", " line 3", ...hunk(9, 10, "rewritten 10"), ...hunk(19, 20, "changed 20")];
  await panel.load("src/a.js", panel.context);

  assert.deepEqual(panel.pending().map(c => `${c.lines} ${c.text}`), ["22-23 why?", "10 rename"]);
});

test("a renamed open file stays open under its new name, with its open gap, and its comments still mark and jump", async () => {
  const changed = Array.from({ length: 30 }, (_, k) => k === 19 ? "changed 20" : `line ${k + 1}`);
  const hunk = ["@@ -17,7 +17,7 @@", " line 17", " line 18", " line 19", "-line 20", "+changed 20", " line 21", " line 22", " line 23"];
  let header = ["diff --git a/src/a.js b/src/a.js", "--- a/src/a.js", "+++ b/src/a.js"];
  host.reset({
    props: { bare: true },
    exec: async (_command, args) => args.includes("diff") ? { code: 0, stdout: [...header, ...hunk, ""].join("\n"), stderr: "" } : { code: 1, stdout: "", stderr: "" },
    readTextFile: async () => changed.join("\n") + "\n",
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, open: "src/a.js", context: { key: panel.key() } });
  panel.files = [{ path: "src/a.js", status: "M", add: 1, del: 1, fresh: false }];
  await panel.load("src/a.js", panel.context);
  panel.toggleGap(panel.rows.find(row => row.gap?.first === 1).gap);
  const at = (text) => panel.rows.findIndex(row => row.text === text);
  panel.sel = { path: "src/a.js", a: at("changed 20"), b: at("changed 20") };
  panel.draft = "why?";
  panel.addComment(cx);

  header = ["diff --git a/src/a.js b/src/b.js", "similarity index 96%", "rename from src/a.js", "rename to src/b.js", "--- a/src/a.js", "+++ b/src/b.js"];
  panel.files = [{ path: "src/b.js", oldPath: "src/a.js", status: "R", add: 1, del: 1, fresh: false }];
  panel.followOpenFile(panel.files);
  await panel.load(panel.open, panel.context);

  assert.equal(panel.open, "src/b.js");
  assert.deepEqual(panel.rows.filter(row => row.kind === " " && row.number < 17).map(row => row.number), Array.from({ length: 16 }, (_, k) => k + 1), "the lines you opened above the change still show");
  assert.deepEqual([...panel.commentedMarks(panel.pending())], ["+20"], "the comment made on src/a.js marks its line in src/b.js");
  panel.diffScroll.scrolledTo = [];
  panel.openComment(panel.pending()[0], cx);
  assert.equal(panel.open, "src/b.js", "clicking the comment stays on the renamed file");
  assert.deepEqual(panel.diffScroll.scrolledTo, [at("changed 20")]);
  assert.equal(panel.pending()[0].path, "src/a.js", "Send still names the path you commented on");
});

test("with the side panel and a Changes tab on one file, a comment moves once when the agent adds lines above", async () => {
  // Line 13 reads like the commented line 10: a second move would land there.
  const base = Array.from({ length: 20 }, (_, k) => k === 9 || k === 12 ? "}" : `line ${k + 1}`);
  const changed = base.with(11, "changed 12");
  const hunk = (at) => [`@@ -9,7 +${at},7 @@`, " line 9", " }", " line 11", "-line 12", "+changed 12", " }", " line 14", " line 15"];
  let file = changed, diff = hunk(9);
  host.reset({
    props: { bare: true },
    exec: async (_command, args) => args.includes("diff") ? { code: 0, stdout: ["diff --git a/src/a.js b/src/a.js", ...diff, ""].join("\n"), stderr: "" } : { code: 1, stdout: "", stderr: "" },
    readTextFile: async () => file.join("\n") + "\n",
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const open = async () => {
    const panel = new Panel();
    panel.init({ bare: true }, cx);
    Object.assign(panel, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, open: "src/a.js", context: { key: panel.key() } });
    panel.files = [{ path: "src/a.js", status: "M", add: 1, del: 1, fresh: false }];
    await panel.load("src/a.js", panel.context);
    return panel;
  };
  const side = await open();
  const at = side.rows.findIndex(row => row.text === "}");
  side.sel = { path: "src/a.js", a: at, b: at };
  side.draft = "why a brace here?";
  side.addComment(cx);
  const tab = await open();

  file = ["x", "y", "z", ...changed];
  diff = ["@@ -1,3 +1,6 @@", "+x", "+y", "+z", " line 1", " line 2", " line 3", ...hunk(12)];
  await side.load("src/a.js", side.context);
  await tab.load("src/a.js", tab.context);

  assert.deepEqual(side.pending().map(c => `${c.lines} ${c.marks}`), ["13  13"], "line 10 is line 13 now, and the tab doesn't move it again to 16");
});

test("a comment left in the side panel shows in the Changes tab, which has its own storage", async () => {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const { storage } = await import("../../test/fake-modules/herdr.mjs");
  const onRepo = (props) => {
    const panel = new Panel();
    panel.init(props, cx);
    Object.assign(panel, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, open: "src/a.js", context: { key: panel.key() } });
    panel.files = [{ path: "src/a.js", status: "M", add: 1, del: 0, fresh: false }];
    panel.setLines(["diff --git a/src/a.js b/src/a.js", "@@ -1,1 +1,2 @@", " one", "+two"]);
    return panel;
  };
  const sideStore = globalThis.localStorage;
  const side = onRepo({ bare: true });
  side.sel = { path: "src/a.js", a: 3, b: 3 };
  side.draft = "why two?";
  side.addComment(cx);

  globalThis.localStorage = storage();
  host.state.props = {};
  const tab = onRepo({});

  assert.deepEqual(tab.pending().map(c => c.text), ["why two?"]);
  tab.removeComment(tab.pending()[0].id, "list", cx);
  globalThis.localStorage = sideStore;
  host.state.props = { bare: true };
  assert.deepEqual(side.pending(), [], "removed in the tab, it's gone from the side panel too");
});

test("comments left before they were shared show in both copies, wherever they were kept", async () => {
  const old = [{ id: "c1", path: "src/a.js", side: "new", lines: "1", quote: [], marks: [], text: "why?" }];
  host.reset({ props: { bare: true }, localStorage: { "comments::C:/repos/api": JSON.stringify(old) } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const { storage } = await import("../../test/fake-modules/herdr.mjs");
  const side = new Panel();
  side.init({ bare: true }, cx);
  Object.assign(side, { root: "C:/repos/api", on: null, context: { key: side.key() } });
  const inSide = side.pending().map(c => c.text);

  globalThis.localStorage = storage();
  const tab = new Panel();
  tab.init({}, cx);
  Object.assign(tab, { root: "C:/repos/api", on: null, context: { key: tab.key() } });

  assert.deepEqual(inSide, ["why?"]);
  assert.deepEqual(tab.pending().map(c => c.text), ["why?"]);
});

test("an untracked file's lines count in the header's totals before it's opened, as the sidebar counts them", async () => {
  // The report's checkout: +65 tracked, and an untracked file of 121 lines the header left at +0.
  const notes = Array.from({ length: 121 }, (_, i) => `line ${i + 1}`).join("\n") + "\n";
  const reads = [];
  const panel = await panelOnRepo([], {
    readTextFile: async (path) => { reads.push(path); return { "C:/repos/api/notes.md": notes, "C:/repos/api/logo.png": "PNG\0\0", "C:/repos/api/dump.sql": null }[path]; },
  });
  const files = [
    { path: "a.js", status: "M", add: 65, del: 104, fresh: false },
    { path: "dump.sql", status: "A", add: 0, del: 0, fresh: true },
    { path: "logo.png", status: "A", add: 0, del: 0, fresh: true },
    { path: "notes.md", status: "A", add: 0, del: 0, fresh: true },
  ];

  await panel.countUntracked(files, panel.context, "C:/repos/api");
  panel.files = files;
  panel.open = "a.js";

  assert.equal(text(find(panel.render(cx), "changes-totals")), "+186−104");
  assert.deepEqual(files.map(f => f.add), [65, 0, 0, 121], "a binary file and one too big to read count nothing");
  assert.deepEqual(reads.sort(), ["C:/repos/api/dump.sql", "C:/repos/api/logo.png", "C:/repos/api/notes.md"], "the tracked file isn't read");
});

test("a refresh counts an untracked file again only after the folder watch says it changed", async () => {
  let lines = 3;
  const reads = [];
  const panel = await panelOnRepo([], { readTextFile: async (path) => { reads.push(path); return "x\n".repeat(lines); } });
  const listed = () => [{ path: "new.js", status: "A", add: 0, del: 0, fresh: true }];

  await panel.countUntracked(listed(), panel.context, "C:/repos/api");
  lines = 5;
  const quiet = listed();
  await panel.countUntracked(quiet, panel.context, "C:/repos/api");
  panel.noteChanged(panel.context, "C:/repos/api", ["C:\\repos\\api\\new.js"]);
  const touched = listed();
  await panel.countUntracked(touched, panel.context, "C:/repos/api");

  assert.equal(quiet[0].add, 3, "nothing reported it changed, so the count from the last read stands");
  assert.equal(touched[0].add, 5);
  assert.equal(reads.length, 2);
});

test("a watch batch naming only the checkout's root, Herdr's sign that everything may have changed, recounts every untracked file", async () => {
  let lines = 3;
  const panel = await panelOnRepo([], { readTextFile: async () => "x\n".repeat(lines) });
  const listed = () => [{ path: "new.js", status: "A", add: 0, del: 0, fresh: true }];

  await panel.countUntracked(listed(), panel.context, "C:/repos/api");
  lines = 5;
  panel.noteChanged(panel.context, "C:/repos/api", ["C:\\repos\\api"]);
  const after = listed();
  await panel.countUntracked(after, panel.context, "C:/repos/api");

  assert.equal(after[0].add, 5);
});

test("an untracked file past the first 200 keeps the count its opening found on the next refresh", async () => {
  const reads = [];
  const panel = await panelOnRepo([], { readTextFile: async (path) => { reads.push(path); return "x\n"; } });
  const listed = () => Array.from({ length: 201 }, (_, i) => ({ path: `new-${String(i).padStart(3, "0")}.js`, status: "A", add: 0, del: 0, fresh: true }));
  panel.context.untracked = new Map([["new-200.js", 40]]);

  const files = listed();
  await panel.countUntracked(files, panel.context, "C:/repos/api");

  assert.equal(files[200].add, 40);
  assert.equal(reads.length, 200, "the cap still bounds the reads");
});

test("a folder's list shows before its untracked files are read, and their counts arrive after", async () => {
  const notes = "x\n".repeat(121);
  let answer;
  const panel = await panelOnRepo([], { readTextFile: () => new Promise((resolve) => { answer = () => resolve(notes); }) });
  const live = runningCx();
  let notified = 0;
  live.notify = () => { notified++; };
  const files = [
    { path: "a.js", status: "M", add: 65, del: 104, fresh: false },
    { path: "known.md", status: "A", add: 0, del: 0, fresh: true },
    { path: "notes.md", status: "A", add: 0, del: 0, fresh: true },
  ];
  panel.context.untracked = new Map([["known.md", 7]]);

  panel.files = files;
  panel.showUntracked(files, panel.context, "C:/repos/api", live);
  const before = files.map(f => f.add);
  answer();
  await live.settle();

  assert.deepEqual(before, [65, 7, 0], "a count read earlier in the visit shows at once; the unread one waits");
  assert.deepEqual(files.map(f => f.add), [65, 7, 121]);
  assert.equal(notified, 1, "it redraws once the reads are back");
});

test("the current find match draws its text in the theme's darkest color, readable on its yellow in light and dark", async () => {
  // In light, the background color on the current match's tan read about 2.2 to 1; ansi0 reads 8.3.
  const panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: 1, del: 0, fresh: false }]);
  panel.open = "src/a.js";
  panel.setLines(["@@ -1,1 +1,2 @@", " const one = 1;", "+const two = one;"]);
  panel.setQuery("one");

  const { row } = panel.matches[panel.findAt];
  const current = findAll(panel.rowText(panel.rows[row], row, theme()), (n) => text(n) === "one" && style(n, "bg") === theme().match + "e0");

  assert.equal(current.length, 1);
  assert.equal(style(current[0], "text_color"), theme().ansi0);
});

test("a file whose folder is cut says its path on hover, however little room there is", async () => {
  const files = [{ path: "src/components/customers/invoices/table/row.tsx", status: "M", add: 1, del: 1 }, { path: "a.js", status: "M", add: 1, del: 1 }], panel = await panelOnRepo(files);
  const tips = (width) => { panel.width = width; return files.map((file) => panel.fileRow(file, theme(), panel.countSlots(files)).tip); };
  for (const width of [200, 320, 420]) assert.deepEqual(tips(width), [files[0].path, undefined], `${width}px`);
  assert.deepEqual(tips(700), [undefined, undefined]);
});

test("a file git rm --cached left on disk says so on its row, and still opens in Files", async () => {
  const panel = await panelOnRepo([{ path: "notes.txt", status: "D", add: 0, del: 1, fresh: false, onDisk: true }, { path: "gone.txt", status: "D", add: 0, del: 1, fresh: false }]);
  panel.open = "notes.txt";

  const root = panel.render(cx);

  assert.equal(find(root, "file-notes.txt").tip, "Removed from git, still on disk");
  assert.equal(find(root, "file-gone.txt").tip, undefined, "a plain deletion needs no more said");
  assert.equal(find(root, "open-files").tip, "Open in Files");
});

test("a deleted file is one line saying how much went, with its diff a click away", async () => {
  const files = [{ path: "gone.txt", status: "D", add: 0, del: 1239, fresh: false }, { path: "kept.txt", status: "D", add: 0, del: 1, fresh: false, onDisk: true }];
  const panel = await panelOnRepo(files);
  panel.hidden = "deleted";

  panel.open = "gone.txt";
  const gone = panel.hiddenNotice(theme());
  panel.open = "kept.txt";

  assert.equal(text(gone), "Deleted, 1,239 linesShow changes");
  assert.ok(find(gone, "show-diff"));
  assert.equal(text(panel.hiddenNotice(theme())), "Removed from git, 1 lineShow changes");
});

test("Back from a file the Changes tab opened in Files returns to the tab and leaves the side panel as it was", async () => {
  // The side panel was hidden before the click; Files showed in it only for the file.
  const sidePanel = { id: "panel", hidden: true, children: [{ id: "panel-body", active: "changes", children: [] }] };
  host.reset({
    props: {},
    layout: { id: "root", children: [{ id: "sidebar", size: { px: 268 } }, sidePanel] },
    spaces: [{ id: "s1", active: true, tabs: [{ id: "tb1", active: true }] }],
    panes: [{ pane: "p-tab", tab: "tb1", mod: "tc-changes" }],
  });
  const { default: Changes } = await loadMod("tc-changes/main.js");
  const tab = new Changes();
  tab.init({}, cx);
  Object.assign(tab, { root: "C:/repos/api", on: null, hasHead: true, base: { sha: "abc123" }, loading: false, files: [{ path: "src/a.js", status: "M", add: 1, del: 0 }], open: "src/a.js", context: { key: tab.key() } });
  tab.openInFiles();
  host.state.props = { bare: true };
  const { default: Files } = await loadMod("tc-files/main.js");
  const files = new Files();
  files.init({ bare: true }, cx);
  Object.assign(files, { root: "C:/repos/api", on: null, isRepo: true, loading: false });
  files.context = { key: files.key() };

  files.takeHandoff(cx);
  host.ran = [];
  files.goBack(cx);

  // Changes goes back on top before the panel hides, so the next time it opens it shows what it did.
  assert.deepEqual(host.ran, [["layout.select", { stack: "panel-body", child: "changes" }], ["layout.hide", { id: "panel" }], ["pane.focus", { pane: "p-tab" }]]);
  assert.equal(host.state.shared["tc-changes.back"], undefined, "the side panel's Changes keeps what it showed");
});

test("a file row cuts its folder and name in the middle, so siblings that differ at the end read apart", async () => {
  const panel = await panelShowing("src/components/very-long-component-name-for-the-check.test.tsx", 368);
  const row = panel.fileRow(panel.files[2], theme(), { add: 20, del: 0 });
  const path = findAll(row, (n) => text(n) === "very-long-component-name-for-the-check.test.tsx" && !kids(n).some((k) => typeof k === "object"));

  assert.equal(style(path.at(-1), "text_ellipsis_middle"), true);
});

test("a renamed file says where it was after its name, cut at the start so the old name stays in view", async () => {
  const panel = await panelShowing("src/new-place/a.js", 830);
  panel.files[2] = { ...panel.files[2], status: "R", oldPath: "src/old-place/a.js" };
  const [name, was] = rowPath(panel, panel.files[2]);

  assert.deepEqual([text(name), text(was)], ["a.js", "from src/old-place/a.js"]);
  assert.equal(style(was, "text_ellipsis_start"), true);

  panel.files[2] = { ...panel.files[2], oldPath: "src/components/customer-email-verification/invoices/old-name.js" };
  panel.width = 330;
  assert.equal(text(rowPath(panel, panel.files[2])[1]), "from …/invoices/old-name.js", "a longer one at a slash");
  panel.files[2] = { ...panel.files[2], oldPath: "src/old-place/a.js" };

  panel.files.push({ path: "src/other/a.js", status: "M", add: 1, del: 0 });
  panel.files = [...panel.files];
  panel.width = 830;
  assert.equal(text(rowPath(panel, panel.files[2])[1]), "new-place", "unless another file has its name, when its own folder tells them apart");
});

test("at the side panel's narrowest the file header's name cuts at the start, keeping the end that tells siblings apart", async () => {
  const name = "2026-12-06-quarterly-planning-notes-for-the-platform-team-v2.md";
  const narrow = kids(find((await panelShowing(`docs/${name}`, 280)).render(cx), "file-path"));
  assert.deepEqual(narrow.map(text), [name], "no room for the folder");
  assert.equal(style(narrow[0], "text_ellipsis_start"), true);

  const [wide] = kids(find((await panelShowing(`docs/${name}`, 500)).render(cx), "file-path"));
  assert.equal(style(wide, "text_ellipsis_middle"), true);
  assert.equal(style(wide, "text_ellipsis_start"), undefined);
});

test("a Changes tab names its pane for the checkout it shows, follows it, and keeps a name you gave", async () => {
  const open = async (props, panes, storage = {}) => {
    host.reset({ props, panes, localStorage: storage });
    const { default: Changes } = await loadMod("tc-changes/main.js");
    const panel = new Changes();
    panel.init(props, cx);
    panel.root = "C:/repos/api";
    host.ran = [];
    return panel;
  };
  const pane = (name = null, id = "p-tab") => ({ pane: id, tab: "tb1", mod: "tc-changes", name, title: "tc-changes" });
  const renames = () => host.ran.filter(([command]) => command === "pane.rename");

  const tab = await open({}, [pane()]);
  tab.nameTabPane();
  assert.deepEqual(renames(), [["pane.rename", { pane: "p-tab", name: "api" }]]);
  host.state.panes[0].name = "api";
  tab.nameTabPane();
  assert.equal(renames().length, 1, "once per checkout, however often the timer runs");
  tab.root = "C:/repos/web";
  tab.nameTabPane();
  assert.deepEqual(renames().at(-1), ["pane.rename", { pane: "p-tab", name: "web" }], "following focus to another checkout renames it");

  // After a restart, a new copy still knows "web" as the name it gave.
  const restarted = await open({}, [pane("web")], { "pane-names": JSON.stringify({ "p-tab": "web" }) });
  restarted.nameTabPane();
  assert.deepEqual(renames(), [["pane.rename", { pane: "p-tab", name: "api" }]]);

  const yours = await open({}, [pane("review")]);
  yours.nameTabPane();
  assert.deepEqual(renames(), [], "a name you gave stays");
  const two = await open({}, [pane(), pane(null, "p-other")]);
  two.nameTabPane();
  assert.deepEqual(renames(), [], "with two Changes tabs a copy can't tell which pane is its own");
  const side = await open({ bare: true }, [pane()]);
  side.nameTabPane();
  assert.deepEqual(renames(), [], "the side panel's copy has no pane of its own to name");
});



// A panel on src/a.js in the api checkout, with these diff lines drawn and nothing scrolled.
async function commentPanel(lines, width = 600) {
  const panel = await panelWithDiff(lines);
  Object.assign(panel, { root: "C:/repos/api", on: null, open: "src/a.js", width, files: [{ path: "src/a.js", status: "M", add: 2, del: 1 }] });
  return panel;
}

const HUNK = ["@@ -1,4 +1,5 @@", " const a = 1;", "-const b = 2;", "+const b = 3;", "+const c = b * 2;", " const d = 4;", " const e = 5;"];

test("released over lines, the comment box opens right under the last of them and the lines below make room", async () => {
  const panel = await commentPanel(HUNK);
  const row = rowPitch(14);
  panel.sel = { path: "src/a.js", a: 3, b: 4 };

  const root = panel.render(cx);
  const box = find(root, "comment-box");

  assert.ok(box, "the box is drawn in the diff");
  assert.equal(style(box, "top"), 5 * row + 5, "5px under the selection's last line");
  assert.equal(panel.spans().top(5), 5 * row + 10 + 71, "the next line starts under the box");
  assert.equal(panel.spans().top(4), 4 * row, "lines above the box stay where they were");
  assert.equal(text(find(root, "comment-box")).includes("Lines 2–3"), true, "it names the lines it's about");
});

test("while a drag is still selecting, no box opens and no line moves", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 3, b: 4 };
  panel.dragging = true;

  const root = panel.render(cx);

  assert.equal(find(root, "comment-box"), null);
  assert.equal(panel.spans().sizes, rowPitch(14), "every row keeps one height");
});

test("an added comment shows under its last line with its text, and the box closes", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 3, b: 4 };
  panel.draft = "double it in the helper instead";
  panel.addComment(cx);

  const root = panel.render(cx);
  const item = panel.withInline(panel.diffRow(panel.rows[4], 4, theme(), 14, new Set()), 4, theme(), 14);

  assert.equal(find(root, "comment-box"), null);
  assert.ok(text(item).includes("double it in the helper instead"), "the card sits in the last line's row");
  assert.ok(text(item).includes("Lines 2–3"));
  assert.equal(text(item).includes("Pending"), false, "every card is unsent, so none says so");
  assert.equal(panel.spans().top(5), 5 * rowPitch(14) + 10 + 40, "one line of text in a 40px strip, 5px over and 5px under");
});

test("the remove button on an inline comment removes it on release over it, and a press elsewhere on the card selects nothing", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);
  const row = rowPitch(14), { left, width } = panel.inlineBox(null, 14);

  panel.pressRow({ local_position: { x: left + 40, y: 2 * row + 21 }, modifiers: {} }, cx);
  assert.equal(panel.sel, null, "a press on the card's text starts no selection");
  assert.equal(panel.pending().length, 1);

  const remove = { local_position: { x: left + width - 17, y: 2 * row + 21 }, modifiers: {} };
  panel.pressRow(remove, cx);
  assert.equal(panel.pending().length, 1, "a press alone removes nothing");
  panel.releaseRow(cx, { ...remove, local_position: { x: left + 40, y: 2 * row + 21 } });
  assert.equal(panel.pending().length, 1, "nor does a press let go off the button");

  panel.pressRow(remove, cx);
  panel.releaseRow(cx, remove);
  assert.equal(panel.pending().length, 0, "the button at the end of the card's line removes it on release");
});

// Presses and lets go `dx` px from a card's left edge, or from its right with a negative one.
// `dy` is how far under the line the press lands.
const pressCard = (panel, index, dx, dy = 17) => {
  const { left, width } = panel.inlineBox(null, 14);
  const event = { local_position: { x: dx < 0 ? left + width + dx : left + dx, y: panel.spans().top(index) + rowPitch(14) + dy }, modifiers: {} };
  panel.pressRow(event, cx);
  panel.releaseRow(cx, event);
};
// The middle of Undo as it's drawn: after the words, which start where a card's do.
const undoAt = (panel, index) => {
  const item = panel.withInline(panel.diffRow(panel.rows[index], index, theme(), 14, new Set()), index, theme(), 14);
  const undo = findAll(item, (n) => String(n.elementId).startsWith("card-undo-"))[0], words = findAll(item, (n) => text(n).startsWith("Removed") && style(n, "truncate")).at(-1);
  return 40 + style(words, "w") + 8 + style(undo, "w") / 2;
};
const withComments = async (...notes) => {
  const panel = await commentPanel(HUNK);
  for (const [line, note] of notes) {
    panel.sel = { path: "src/a.js", a: line, b: line };
    panel.draft = note;
    panel.addComment(cx);
  }
  panel.render(cx);
  return panel;
};
const texts = (panel) => panel.pending().map(c => c.text);

test("a comment removed on its card leaves Undo there, which brings it back with its words, in its old place", async () => {
  const panel = await withComments([1, "first"], [1, "second"], [4, "third"]);
  const before = panel.pending();

  pressCard(panel, 1, -17);
  assert.deepEqual(texts(panel), ["second", "third"]);
  panel.render(cx);
  assert.equal(panel.inline.cards.get(1)[0].removed, true, "its line stays where the card was, over the next one");

  pressCard(panel, 1, -17);
  assert.deepEqual(texts(panel), ["second", "third"], "a second click where the x was does nothing, so a double click can't undo the first");

  pressCard(panel, 1, 40);
  assert.deepEqual(texts(panel), ["second", "third"], "nor does one on its words");

  pressCard(panel, 1, undoAt(panel, 1));
  assert.deepEqual(panel.pending(), before);
  panel.render(cx);
  assert.equal(panel.inline.cards.get(1).some(entry => entry.removed), false);
});

test("several removed comments each keep their own Undo, in any order", async () => {
  const panel = await withComments([1, "first"], [3, "second"], [4, "third"]);
  const [first, second, third] = panel.pending();

  panel.removeComment(first.id, "card", cx);
  panel.removeComment(second.id, "card", cx);
  panel.undoRemove(first.id, cx);
  assert.deepEqual(texts(panel), ["first", "third"]);
  panel.undoRemove(second.id, cx);
  assert.deepEqual(texts(panel), ["first", "second", "third"]);

  // Removed back to front, then brought back front to back, with one added in between.
  panel.removeComment(third.id, "card", cx);
  panel.removeComment(second.id, "card", cx);
  panel.sel = { path: "src/a.js", a: 5, b: 5 };
  panel.draft = "fourth";
  panel.addComment(cx);
  panel.undoRemove(second.id, cx);
  panel.undoRemove(third.id, cx);
  assert.deepEqual(texts(panel), ["first", "second", "third", "fourth"]);
});

test("a comment removed in the list at the foot leaves Undo in its row, even when it was the last one", async (t) => {
  const after = [], { timer } = cx;
  cx.timer = { ...timer, after: (_ms, fn) => after.push(fn) };
  t.after(() => { cx.timer = timer; });
  const panel = await withComments([1, "first"], [4, "second"]);
  panel.commentsOpen = true;
  const [first, second] = panel.pending();

  click(panel.render(cx), `comment-remove-${first.id}`);
  let root = panel.render(cx);
  assert.equal(text(find(root, "comments-list")), "a.js · line 1Removed “first”Undoa.js · line 3second");
  assert.equal(panel.inline.cards.has(1), false, "and only there, not on the line too");

  click(root, `comment-remove-${second.id}`);
  root = panel.render(cx);
  assert.ok(text(find(root, "comments-toggle")).startsWith("No comments"), "the rows around it stay, so its Undo doesn't move");
  assert.ok(text(root).includes("Pick a session above"));
  click(root, "comments-toggle");
  assert.ok(find(panel.render(cx), "comments-list"), "still there while it closes");
  after.splice(0).forEach((fn) => fn(cx));
  assert.equal(find(panel.render(cx), "comments-list"), null, "folded");
  click(panel.render(cx), "comments-toggle");
  click(panel.render(cx), `comment-undo-${second.id}`);
  assert.deepEqual(texts(panel), ["second"]);

  panel.undoRemove(first.id, cx);
  assert.deepEqual(texts(panel), ["first", "second"]);
});

test("Undo takes a press from its top edge to its bottom one, and none past them", async () => {
  for (const [dy, back] of [[12, 0], [13, 1], [36, 1], [37, 0]]) {
    const panel = await withComments([1, "first"]);
    panel.removeComment(panel.pending()[0].id, "card", cx);
    panel.render(cx);
    pressCard(panel, 1, undoAt(panel, 1), dy);
    assert.equal(panel.pending().length, back, `${dy}px under the line`);
  }
});

test("on the narrowest card a double click on the x still doesn't undo, and Undo stays on the card", async () => {
  const panel = await withComments([1, "why is this a constant?"]), { id } = panel.pending()[0];
  panel.inlineBox = () => ({ left: 10, width: 160 });
  panel.render(cx);

  // Too narrow for its buttons beside its words, so they're on the line under them.
  const under = 17 + 22 * panel.inline.cards.get(1)[0].lines.length;
  pressCard(panel, 1, -17, under);
  panel.render(cx);
  pressCard(panel, 1, -17, under); pressCard(panel, 1, -17);
  assert.equal(panel.pending().length, 0);
  pressCard(panel, 1, undoAt(panel, 1));
  assert.equal(panel.pending()[0]?.id, id);
});

test("when the agent rewrites a removed comment's line, its Undo moves to the list at the foot, opened", async () => {
  const panel = await withComments([3, "first"]), { id } = panel.pending()[0];
  panel.viewLines = null;
  panel.removeComment(id, "card", cx);

  const old = panel.diffLines;
  panel.setLines(HUNK.map((line) => line === "+const b = 3;" ? "+const size = 30;" : line));
  panel.followComments("src/a.js", { base: panel.diffBase, view: () => lineView(old, null) });

  click(panel.render(cx), `comment-undo-${id}`);
  assert.deepEqual(texts(panel), ["first"]);
});

test("a long removed comment is cut before its Undo, which stays inside the place its card had", async () => {
  const panel = await withComments([1, "a very long remark ".repeat(20) + "\nthat goes on"]), { id } = panel.pending()[0];
  panel.width = 300;
  panel.removeComment(id, "card", cx);
  panel.render(cx);

  assert.ok(undoAt(panel, 1) + 20 < panel.inlineBox(null, 14).width);
  pressCard(panel, 1, undoAt(panel, 1));
  assert.equal(panel.pending().length, 1);
});

test("focus moving to another checkout shows none of this one's removed comments, and they are there on the way back", async () => {
  const panel = await withComments([1, "first"]);
  panel.commentsOpen = true;
  const { id } = panel.pending()[0];
  panel.removeComment(id, "list", cx);

  panel.root = "C:/repos/web";
  assert.equal(find(panel.render(cx), `comment-undo-${id}`), null);
  panel.root = "C:/repos/api";
  assert.ok(find(panel.render(cx), `comment-undo-${id}`));
});

test("removing a comment while its edit is open keeps what was typed, so Undo brings that back", async () => {
  const panel = await withComments([1, "first"]);
  pressEdit(panel, 1);
  panel.draft = "first, and why";

  panel.removeComment(panel.pending()[0].id, "list", cx);
  assert.equal(panel.editing, null);
  panel.undoRemove(panel.removed[0].c.id, cx);

  assert.deepEqual(texts(panel), ["first, and why"]);
});

test("a removed comment's Undo follows its line when the agent adds lines above it", async () => {
  const panel = await withComments([1, "first"]);
  panel.viewLines = null;
  const id = panel.pending()[0].id;
  panel.removeComment(id, "card", cx);

  const old = panel.diffLines;
  panel.setLines(["@@ -1,4 +1,6 @@", "+// new", ...HUNK.slice(1)]);
  panel.followComments("src/a.js", { base: panel.diffBase, view: () => lineView(old, null) });
  panel.render(cx);
  assert.equal(panel.inline.cards.get(2)?.[0].removed, true, "still under its line, a row lower now");

  panel.undoRemove(id, cx);
  assert.equal(panel.pending()[0].lines, "2", "and its label names where the line is now");
});

test("a card's Undo goes away with another file, and every Undo with another session or a send", async () => {
  const removed = async () => { const panel = await withComments([1, "first"], [4, "second"]); panel.removeComment(panel.pending()[0].id, "card", cx); return panel; };

  const picks = await removed();
  picks.pick("src/a.js", cx);
  assert.equal(picks.removed.length, 1);
  picks.removeComment(picks.pending()[0].id, "list", cx);
  picks.pick("src/b.js", cx);
  assert.deepEqual(picks.removed.map(r => r.c.text), ["second"], "the list covers every file, so one removed there can still come back");

  const pins = await removed();
  pins.refresh = () => {};
  pins.pin("t2", cx);
  assert.equal(pins.removed.length, 0);

  for (const [code, left] of [[0, 0], [1, 1]]) {
    const sends = await removed();
    let sent;
    host.state.hc = async () => ({ code, stdout: "", stderr: "offline" });
    sends.removed.push({ ...sends.removed[0], key: "elsewhere" });
    sends.target = () => ({ address: "t1", label: "api" });
    sends.context = { key: sends.key() };
    sends.send({ ...cx, spawn: (run) => { sent = run(cx); } });
    await sent;
    assert.equal(sends.removed.filter(r => r.key === "elsewhere").length, 1, "another folder's Undo is left alone");
    assert.equal(sends.removed.length - 1, left, code ? "a send that failed keeps it" : "one that went out clears it");
  }
});

test("a card's buttons are where its line says they are, beside its words or under them", async () => {
  for (const [width, words] of [[600, "why a constant?"], [600, "why is this a constant and not a setting somebody can change from the page itself, like the rest of them are?"], [600, "why?\nit could be a setting"], [300, "why a constant and not a setting?"]]) {
    const panel = await withComments([1, words]), { id } = panel.pending()[0];
    panel.inlineBox = () => ({ left: 10, width }); panel.render(cx);
    const [entry] = panel.inline.cards.get(1), item = panel.withInline(panel.diffRow(panel.rows[1], 1, theme(), 14, new Set()), 1, theme(), 14), strip = find(item, `comment-card-${id}`);
    assert.equal(entry.stacked, words !== "why a constant?", words);
    const first = 17, last = 17 + 22 * entry.lines.length, [at, not] = entry.stacked ? [last, first] : [first, last], press = (dx, dy) => panel.cardButtonAt(1, dy, { local_position: { x: 10 + width + dx } })?.action;
    assert.deepEqual([press(-20, at), press(-44, at), press(-20, not), press(-60, at)], ["remove", "edit", undefined, undefined], `${width}px wide, ${words}`);
    assert.equal(style(strip, "h"), panel.entryHeight(entry) - 10);
  }
});

test("a narrow card gives Show more a line of its own, so Edit and Remove stay where a press looks for them", async () => {
  for (const [width, own] of [[160, true], [600, false]]) {
    const panel = await withComments([1, "why?\n".repeat(30)]), { id } = panel.pending()[0];
    panel.inlineBox = () => ({ left: 10, width }); panel.render(cx);
    const [entry] = panel.inline.cards.get(1), item = panel.withInline(panel.diffRow(panel.rows[1], 1, theme(), 14, new Set()), 1, theme(), 14);
    const under = 17 + 22 * entry.lines.length, last = under + (own ? 22 : 0), press = (dx, dy) => panel.cardButtonAt(1, dy, { local_position: { x: 10 + width + dx } })?.action;
    assert.equal(entry.own, own);
    assert.deepEqual([press(-20, last), press(-44, last), press(40 - width, under)], ["remove", "edit", "whole"], `${width}px wide`);
    const row = findAll(item, (n) => find(n, `card-edit-${id}`) && text(n).includes("Line")).at(-1);
    assert.equal(text(row).includes("Show more"), !own);
    assert.equal(style(find(item, `comment-card-${id}`), "h"), 22 * (entry.lines.length + (own ? 2 : 1)) + 18);
  }
});

test("a card's lines go under its words only once those don't fit beside them, so none is cut for its label", async () => {
  const panel = await withComments([1, "why a constant?"]);
  const at = (lines, width) => { panel.setPending(panel.pending().map((c) => ({ ...c, lines }))); panel.inlineBox = () => ({ left: 10, width }); panel.render(cx); return panel.inline.cards.get(1)[0]; };
  assert.deepEqual([at("7", 370).stacked, at("41-43 (old numbering, removed)", 370).stacked, at("41-43 (old numbering, removed)", 440).stacked], [false, true, false]);
  for (const width of [300, 370, 440, 600]) assert.ok(at("141-143 (old numbering, removed)", width).lines.every((line) => !line.endsWith("…")), `${width}px wide`);
});

test("an empty box starts as tall as it's drawn, with its buttons under what it's on where it's narrow", async () => {
  for (const [width, tall] of [[600, 71], [320, 99]]) {
    const panel = await commentPanel(HUNK); panel.inlineBox = () => ({ left: 10, width }); panel.sel = { path: "src/a.js", a: 3, b: 4 };
    panel.render(cx);
    assert.equal(panel.spans().top(5), 5 * rowPitch(14) + 10 + tall, `${width}px wide`);
  }
});

test("the card's pencil and x say what they do", async () => {
  const panel = await withComments([1, "first"]), { id } = panel.pending()[0];
  const item = panel.withInline(panel.diffRow(panel.rows[1], 1, theme(), 14, new Set()), 1, theme(), 14);

  assert.equal(find(item, `card-edit-${id}`).tip, "Edit this comment");
  assert.equal(find(item, `card-remove-${id}`).tip, "Remove this comment");
});

test("a press on a line under an inline comment picks that line, not the one the card pushed down", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);
  const row = rowPitch(14);

  panel.pressRow({ local_position: { x: 200, y: 2 * row + 50 + 2 }, modifiers: {} }, cx);

  assert.equal(panel.sel.a, 2, "the line right under the card");
});

test("a box opened on a line that already has a comment sits under that comment, not over it", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };

  const box = find(panel.render(cx), "comment-box");

  assert.equal(style(box, "top"), 2 * rowPitch(14) + 50 + 5, "past the card's 50px, 5px under it");
});

test("a press on a line below the open box keeps that line under the pointer as the drag starts", async () => {
  const panel = await commentPanel([...HUNK, ...Array.from({ length: 12 }, (_, k) => ` line ${k}`)]);
  panel.sel = { path: "src/a.js", a: 2, b: 2 };
  panel.render(cx);
  const y = panel.spans().top(12) + 2;

  panel.pressRow({ local_position: { x: 200, y }, modifiers: {} }, cx);
  panel.render(cx);
  panel.dragRow({ local_position: { x: 200, y: y + 1 }, position: { x: 0, y: 0 }, pressed_button: "left" }, cx);

  assert.deepEqual([panel.sel.a, panel.sel.b], [12, 12], "the old box's space stays while dragging, so nothing shifts");
  assert.equal(find(panel.render(cx), "comment-box"), null, "and the box itself waits for the release");
});

// A press on a card's Edit button: right before its remove button, on the card's first line.
const pressEdit = (panel, index) => {
  const { left, width } = panel.inlineBox(null, 14), y = panel.spans().top(index) + rowPitch(14) + 21;
  const event = { local_position: { x: left + width - 43, y }, modifiers: {} };
  panel.pressRow(event, cx);
  panel.releaseRow(cx, event);
};
const click = (root, id) => find(root, id)[RAW].handlers.on_click({}, cx);

test("Edit on an inline comment opens its text in the box in place of the card, and Save keeps the change", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);

  pressEdit(panel, 1);
  const root = panel.render(cx), box = find(root, "comment-box");
  assert.equal(panel.comment.value(), "why a constant?", "the field holds the comment's text");
  assert.equal(style(box, "top"), 2 * rowPitch(14) + 5, "the box sits where the card was");
  assert.equal(panel.inline.cards.get(1).some(entry => entry.c), false, "and the card itself is gone while it's edited");
  assert.ok(text(box).includes("Line 1") && text(box).includes("Save"), text(box));
  assert.equal(find(root, "selection-copy"), null, "there's no selection to copy");

  panel.draft = "why a constant?\nMove it next to the others.";
  click(root, "comment-add");

  assert.equal(panel.pending()[0].text, "why a constant?\nMove it next to the others.");
  assert.equal(panel.pending().length, 1, "the comment changed in place, not added again");
  assert.equal(find(panel.render(cx), "comment-box"), null, "and the box closes");
});

test("cancelling an edit leaves the comment as it was and brings back a comment being written", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.sel = { path: "src/a.js", a: 4, b: 4 };
  panel.draft = "half a thought";
  panel.render(cx);

  pressEdit(panel, 1);
  panel.draft = "something else entirely";
  click(panel.render(cx), "comment-cancel");

  assert.equal(panel.pending()[0].text, "why a constant?");
  assert.deepEqual([panel.sel.a, panel.draft, panel.comment.value()], [4, "half a thought", "half a thought"], "the other box is back with its text");
  assert.ok(text(find(panel.render(cx), "comment-box")).includes("CancelAdd"));
});

test("Escape in an edit leaves the comment as it was", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);
  pressEdit(panel, 1);
  panel.draft = "changed my mind";
  panel.handle = { focus() {} };

  panel.render(cx)[RAW].handlers.on_key_down({ key: "escape", keystroke: "escape" }, cx);

  assert.equal(panel.editing, null);
  assert.equal(panel.pending()[0].text, "why a constant?");
  assert.equal(find(panel.render(cx), "comment-box"), null);
});

test("Escape on a new comment leaves its words with Undo, which puts it among the comments, and on an empty one nothing", async () => {
  const panel = await withComments([1, "first"]); panel.handle = { focus() {} };
  const escape = () => find(panel.render(cx), "changes").handlers.on_key_down({ key: "escape", keystroke: "escape" }, cx);
  panel.sel = { path: "src/a.js", a: 3, b: 4 }; panel.setDraft("half a thought");
  escape();
  assert.deepEqual([panel.sel, panel.draft, texts(panel)], [null, "", ["first"]]);
  panel.render(cx);
  const [entry] = panel.inline.cards.get(4);
  assert.deepEqual([entry.removed, entry.c.text], [true, "half a thought"], "where its box was");
  panel.undoRemove(entry.c.id, cx);
  assert.deepEqual([texts(panel), panel.pending()[1].lines], [["first", "half a thought"], "2-3"]);

  panel.sel = { path: "src/a.js", a: 3, b: 4 };
  escape();
  assert.deepEqual(panel.removed, []);
});

test("an edit emptied of text can't be saved, and selecting lines leaves the comment unchanged", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);
  pressEdit(panel, 1);

  panel.draft = "   ";
  click(panel.render(cx), "comment-add");
  assert.equal(panel.pending()[0].text, "why a constant?", "Save does nothing with only spaces");
  assert.equal(panel.editing, panel.pending()[0].id, "and the edit stays open");

  panel.pressRow({ local_position: { x: 200, y: panel.spans().top(4) + 2 }, modifiers: {} }, cx);
  assert.equal(panel.editing, null, "a press on a line ends the edit");
  assert.equal(panel.pending()[0].text, "why a constant?");
  assert.equal(panel.sel.a, 4, "and starts a selection there");
});

test("a press on a line below an edited comment keeps every line in place as the drag starts, and keeps the edit", async () => {
  const panel = await commentPanel([...HUNK, ...Array.from({ length: 12 }, (_, k) => ` line ${k}`)]);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);
  pressEdit(panel, 1);
  panel.draft = "why a constant here?";
  // The edit's box as drawn, grown past the empty box's height.
  find(panel.render(cx), "comment-box")[RAW].handlers.on_size_change({ width: 400, height: 164 }, cx);
  panel.render(cx);
  const y = panel.spans().top(8) + 2;

  panel.pressRow({ local_position: { x: 200, y }, modifiers: {} }, cx);
  panel.render(cx);
  assert.equal(panel.spans().top(8) + 2, y, "the edit's place stays, empty, until the release");
  panel.dragRow({ local_position: { x: 200, y: y + 1 }, position: { x: 0, y: 0 }, pressed_button: "left" }, cx);
  assert.deepEqual([panel.sel.a, panel.sel.b], [8, 8]);
  assert.equal(panel.pending()[0].text, "why a constant here?", "only Cancel and Escape throw an edit away");

  panel.releaseRow(cx, { local_position: { x: 200, y: y + 1 } });
  panel.render(cx);
  assert.ok(panel.inline.cards.get(1).some(entry => entry.c), "the card is back once the press is over");
});

test("while an edit holds a half-written comment aside, the box says it is kept; with nothing written it says nothing", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "first";
  panel.addComment(cx);
  panel.sel = { path: "src/a.js", a: 4, b: 4 };
  panel.draft = "half a thought";
  panel.render(cx);
  pressEdit(panel, 1);

  const cue = find(panel.render(cx), "draft-kept");
  assert.equal(text(cue), "Your new comment is kept");
  assert.match(cue.tip, /comes back when you save or cancel/);

  panel.cancelBox(cx);
  panel.sel = null; panel.draft = "";
  panel.render(cx);
  pressEdit(panel, 1);
  assert.equal(find(panel.render(cx), "draft-kept"), null, "an empty box set aside needs no cue");
});

test("the comment box stays on its lines, with its words, through a switch to side by side and back", async () => {
  const panel = await commentPanel(HUNK), marks = () => panel.selectedRows().map((row) => row.kind + row.text);
  panel.sel = { path: "src/a.js", a: 2, b: 3 };
  panel.setDraft("why three?");
  panel.render(cx);

  panel.splitOverride = true;
  let root = panel.render(cx);
  assert.equal(text(find(root, "comment-box")).includes("Line 2"), true);
  assert.deepEqual([panel.sel.side, marks()], ["after", ["+const b = 3;"]], "a side at a time, the new one where the last line is new");
  assert.equal(panel.inline.box, panel.cellAt[3], "under the same line");
  assert.equal(panel.comment.value(), "why three?");

  panel.splitOverride = null;
  root = panel.render(cx);
  assert.ok(find(root, "comment-box"));
  assert.deepEqual([panel.sel.side, marks(), panel.inline.box], [undefined, ["-const b = 2;", "+const b = 3;"], 3], "back on every line it was opened on");
  assert.equal(panel.draft, "why three?");
});

test("the comment box keeps its lines when the diff is read again between two switches", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 2, b: 3 };
  panel.splitOverride = true; panel.render(cx);
  panel.diffLines = panel.diffLines.map((row) => ({ ...row })); panel.buildRows(false);
  panel.splitOverride = null; panel.render(cx);
  assert.deepEqual([panel.sel?.a, panel.sel?.b], [2, 3]);
});

test("a box opened on the old side stays on that side after a look at one column", async () => {
  const panel = await commentPanel(HUNK);
  panel.splitOverride = true; panel.render(cx);
  panel.sel = { path: "src/a.js", a: panel.cellAt[1], b: panel.cellAt[1], side: "before" };
  panel.render(cx);
  panel.splitOverride = null;
  assert.ok(find(panel.render(cx), "comment-box"));
  panel.splitOverride = true; panel.render(cx);
  assert.deepEqual([panel.sel.side, panel.selectedRows().map((row) => row.text)], ["before", ["const a = 1;"]]);
});

test("a comment on old lines keeps their old numbers after a switch to one column", async () => {
  const panel = await commentPanel(HUNK);
  panel.splitOverride = true; panel.render(cx);
  const last = panel.rows.findLastIndex((row) => row.kind === " ");
  panel.sel = { path: "src/a.js", a: panel.cellAt[1], b: panel.cellAt[last], side: "before" };
  panel.render(cx);
  const label = "1-4 (old numbering)";
  panel.splitOverride = null;
  assert.ok(text(find(panel.render(cx), "comment-box")).includes("Old lines 1–4"));
  panel.draft = "Why?"; panel.addComment(cx);
  const [comment] = panel.pending();
  assert.deepEqual([comment.lines, comment.side], [label, "before"]);
});

test("a box opened on one side holds only that side's lines in one column too", async () => {
  const panel = await commentPanel(HUNK), lines = () => panel.selectedRows().map((row) => row.kind + row.text);
  panel.splitOverride = true; panel.render(cx);
  panel.sel = { path: "src/a.js", a: panel.cellAt[1], b: panel.cellAt[3], side: "after" };
  panel.render(cx);
  const picked = lines();
  panel.splitOverride = null; panel.render(cx);
  assert.deepEqual(lines(), picked);
  assert.deepEqual([1, 2, 3].map((i) => panel.inSelection(i, undefined)), [true, false, true], "the line taken out between them isn't tinted");
});

test("lines added to a selection with Shift stay in it through a switch to side by side and back", async () => {
  const panel = await commentPanel(HUNK), press = (index, shift) => { panel.pointAt = () => ({ index, below: null }); panel.pressRow({ modifiers: { shift }, local_position: { x: 5, y: 5 } }, cx); panel.releaseRow(cx, { local_position: { x: 5, y: 5 } }); };
  panel.sel = { path: "src/a.js", a: 3, b: 3 };
  for (const split of [true, null]) { panel.splitOverride = split; panel.render(cx); }
  press(5, true);
  for (const split of [true, null]) { panel.splitOverride = split; panel.render(cx); }
  assert.deepEqual([panel.sel.a, panel.sel.b], [3, 5]);
});

test("a comment set aside for an edit comes back on its lines after a switch to side by side", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "first";
  panel.addComment(cx);
  panel.sel = { path: "src/a.js", a: 4, b: 4 };
  panel.draft = "half a thought";
  panel.render(cx);
  pressEdit(panel, 1);

  panel.splitOverride = true;
  panel.render(cx);
  panel.cancelBox(cx);

  assert.deepEqual(panel.selectedRows().map((row) => row.text), ["const c = b * 2;"]);
  assert.equal(panel.draft, "half a thought");
});

test("Send while an edit is open sends the edited text, and an emptied edit holds Send back", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);
  pressEdit(panel, 1);
  panel.target = () => ({ address: "t1", label: "api" });
  panel.context = { key: panel.key() };

  panel.draft = "";
  panel.send(cx);
  assert.equal(panel.sending, false, "nothing goes out with an empty edit");

  panel.draft = "why a constant here?";
  panel.send(cx);
  assert.equal(panel.pending()[0].text, "why a constant here?", "the edit is saved before the send");
  assert.equal(panel.sending, true);
});

// Two agents in two checkouts, with the panel following focus between them. `goTo` waits for the panel to load the one focused.
async function followingPanel(shared = {}) {
  const at = (args, cwd) => (args.includes("--show-toplevel") ? `${cwd.replace(/\/src$/, "")}\n` : args.includes("--abbrev-ref") ? "abc123\nmain\n" : args.includes("--name-status") ? "M\0src/a.js\0" : args.includes("--numstat") ? "2\t1\tsrc/a.js\0" : args.includes("--no-color") ? `diff --git a/src/a.js b/src/a.js\n${HUNK.join("\n")}\n` : "");
  const terminals = ["api", "web"].map((name) => ({ address: name, agent: "claude-code", cwd: `C:/repos/${name}`, name, labels: {} }));
  const panel = await panelOnRepo([], { shared, terminals, exec: async (_cmd, args, { cwd } = {}) => ({ code: 0, stdout: at(args, cwd), stderr: "" }) });
  const live = { ...cx, sleep: async () => {}, spawn: (task) => { const run = { is_done: () => Boolean(run.over) }; Promise.resolve(task(live)).finally(() => { run.over = true; }); return run; } };
  const settle = async () => { for (let i = 0; i < 60; i++) await new Promise((resolve) => setImmediate(resolve)); };
  const goTo = async (name, folder = "") => { host.state.focused = { terminal: name, cwd: `C:/repos/${name}${folder}` }; panel.location = () => ({ cwd: `C:/repos/${name}${folder}`, on: null, target: name }); panel.refresh(live); await settle(); };
  await goTo("api");
  assert.equal(panel.root, "C:/repos/api", panel.error);
  return { panel, goTo, settle, live };
}

test("a comment being written is there again after a look at another checkout, and never shows in that one", async () => {
  const { panel, goTo } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  typed(panel, "half a thought");

  await goTo("web");
  assert.deepEqual([panel.root, panel.draft], ["C:/repos/web", ""]);
  typed(panel, "another for web");
  await goTo("api");
  assert.deepEqual([panel.draft, panel.comment.value()], ["half a thought", "half a thought"]);
  await goTo("web");
  assert.equal(panel.draft, "another for web");
});

test("a comment being written stays through a cd inside the same checkout, and picking a session there", async () => {
  const { panel, goTo, live, settle } = await followingPanel();
  typed(panel, "half a thought");
  await goTo("api", "/src");
  assert.equal(panel.draft, "half a thought");

  panel.pin("api", live);
  await settle();
  assert.equal(panel.draft, "half a thought");
});

test("a comment added after its draft came back leaves nothing to come back again", async () => {
  const { panel, goTo } = await followingPanel();
  typed(panel, "half a thought");
  await goTo("web"); await goTo("api");
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.addComment(cx);
  await goTo("web"); await goTo("api");
  assert.deepEqual([texts(panel), panel.draft], [["half a thought"], ""]);
});

// Clicked away from, which keeps what's typed, and then started again: after an install, or its tab closed and opened.
const reopened = async (panel) => { panel.comment.listeners.blur({}, cx); return followingPanel(host.state.shared); };
const typed = (panel, words) => { panel.comment.set_value(words); panel.comment.listeners.change({}, cx); };

test("a half-written comment you clicked away from is back in its box, on its lines, when Changes starts again", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 3, b: 4 }; typed(panel, "half a thought");
  const { panel: next } = await reopened(panel);
  assert.deepEqual([next.draft, next.comment.value()], ["half a thought", "half a thought"]);
  assert.deepEqual(next.selectedRows().map((row) => row.text), ["const b = 3;", "const c = b * 2;"]);
  assert.ok(find(next.render(cx), "comment-box"));

  next.addComment(cx);
  const { panel: last } = await reopened(next);
  assert.deepEqual([texts(last), last.draft, last.sel], [["half a thought"], "", null], "added, it's a comment and no draft");
});

test("a half-written comment on lines that are gone waits in the next box, and never lands on another line", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 3, b: 3 }; typed(panel, "half a thought"); panel.keepDraft();
  const [key] = Object.keys(host.state.shared).filter((name) => name.endsWith("#drafts")), [draft] = host.state.shared[key];
  host.state.shared[key] = [{ ...draft, on: { ...draft.on, quote: ["+ const gone = true;"] } }];
  const { panel: next } = await reopened(panel);
  assert.deepEqual([next.draft, next.sel], ["half a thought", null]);
});

test("half-written comments set aside in other checkouts outlast a restart too, and one thrown away doesn't", async () => {
  const { panel, goTo } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 }; typed(panel, "for api");
  await goTo("web"); panel.sel = { path: "src/a.js", a: 1, b: 1 }; typed(panel, "for web");
  const { panel: next, goTo: go } = await reopened(panel);
  assert.equal(next.draft, "for api");
  await go("web");
  assert.equal(next.draft, "for web");
  next.cancelBox(cx);
  await go("api"); await go("web");
  assert.equal(next.draft, "");
});

test("an edit you clicked away from goes on when Changes starts again, and Cancel still brings the old words back", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 }; panel.setDraft("first"); panel.addComment(cx);
  panel.sel = { path: "src/a.js", a: 3, b: 3 }; typed(panel, "a new one");
  panel.editComment(panel.pending()[0].id, cx); typed(panel, "first, and why");
  const { panel: next } = await reopened(panel);
  assert.deepEqual([next.draft, texts(next)], ["first, and why", ["first"]]);
  next.cancelBox(cx);
  assert.deepEqual([next.editing, next.draft, texts(next)], [null, "a new one", ["first"]]);
  assert.deepEqual(next.selectedRows().map((row) => row.text), ["const b = 3;"]);
});

test("a draft open in the side panel and in a tab goes from both once it's added in one, and two of them both stay", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 }; typed(panel, "half a thought");
  const { panel: tab } = await reopened(panel);
  typed(tab, "half a thought, more"); tab.keepDraft();
  panel.followDraft();
  assert.equal(panel.draft, "half a thought, more");
  tab.addComment(cx); panel.followDraft();
  assert.deepEqual([panel.draft, panel.sel, texts(panel)], ["", null, ["half a thought, more"]]);

  typed(panel, "one here"); panel.keepDraft(); typed(tab, "one there"); tab.keepDraft();
  panel.followDraft(); tab.followDraft();
  assert.deepEqual([panel.draft, tab.draft, tab.drafts().map((d) => d.words)], ["one here", "one there", ["one here", "one there"]]);
});

test("an edit's words wait with the new comment's when its comment went meanwhile", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 }; panel.setDraft("first"); panel.addComment(cx);
  typed(panel, "a new one"); panel.editComment(panel.pending()[0].id, cx); typed(panel, "first, and why"); panel.keepDraft();
  panel.setPending([]);
  const { panel: next } = await followingPanel(host.state.shared); let draws = 0;
  assert.equal(next.draft, "a new one\n\nfirst, and why");
  for (let i = 0; i < 3; i++) if (next.followDraft()) draws += 1;
  assert.equal(draws, 0, "it's settled");
});

test("a draft on a file other than the one that opens, added or thrown away here, leaves the diff be", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 }; typed(panel, "half a thought"); panel.keepDraft();
  const [key] = Object.keys(host.state.shared).filter((name) => name.endsWith("#drafts")), [draft] = host.state.shared[key];
  host.state.shared[key] = [{ ...draft, on: { ...draft.on, path: "src/other.js" } }];
  const made = await reopened(panel), { panel: next } = made;
  assert.deepEqual([next.draft, next.sel], ["half a thought", null]);
  next.sel = { path: "src/a.js", a: 1, b: 1 }; next.cancelBox(cx);
  await agentSaves(made, MORE);
  assert.equal(next.rows.length, MORE.length, "the new diff is on screen");
});

// An edit both the side panel and a tab have open, with words typed in the first and not saved.
async function editedInTwo() {
  const one = await followingPanel(), { panel } = one;
  panel.sel = { path: "src/a.js", a: 1, b: 1 }; panel.setDraft("first"); panel.addComment(cx);
  panel.editComment(panel.pending()[0].id, cx); typed(panel, "first, and why"); panel.keepDraft();
  const { panel: tab } = await reopened(panel); tab.render(cx);
  assert.deepEqual([tab.draft, tab.editing], ["first, and why", panel.editing]);
  return { ...one, tab };
}

test("Send with an edit open settles its draft, so nothing puts the field's words back again and again", async () => {
  const { panel, tab, live, settle } = await editedInTwo(); let took = 0;
  for (const each of [panel, tab]) { const take = each.takeDraft; each.takeDraft = function (...args) { took += 1; return take.apply(this, args); }; }
  host.state.hc = async () => ({ code: 1, stdout: "", stderr: "no" });
  panel.target = () => ({ address: "api", label: "api" });
  panel.send(live); await settle();
  for (let i = 0; i < 5; i++) { panel.followDraft(); tab.followDraft(); }
  assert.deepEqual([took, tab.editing, tab.draft, panel.drafts(), texts(panel)], [1, null, "", [], ["first, and why"]], "the tab's box closes, once");
});

test("a copy behind on what's typed never writes over it as it leaves, or brings back what was added", async () => {
  const { panel, goTo } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 }; typed(panel, "half");
  const { panel: tab } = await reopened(panel);
  typed(tab, "half a thought, last words"); tab.keepDraft(); panel.keepTyped();
  assert.deepEqual(tab.drafts().map((d) => d.words), ["half a thought, last words"]);
  await goTo("web"); await goTo("api");
  tab.addComment(cx); panel.keepTyped();
  assert.deepEqual([texts(tab), tab.drafts()], [["half a thought, last words"], []]);
});

test("lines just picked keep their box when a draft from elsewhere is waiting", async () => {
  const made = await followingPanel(), { panel } = made;
  panel.sel = { path: "src/a.js", a: 3, b: 3 };
  panel.setDrafts([{ id: "other", words: "from a closed tab", on: null, edit: null }]);
  await agentSaves(made, MORE);
  assert.deepEqual([panel.selectedRows().map((row) => row.text), panel.draft], [["const b = 3;"], ""]);
  panel.sel = null; panel.restoreTyped();
  assert.equal(panel.draft, "from a closed tab");
});

test("a draft is kept on the lines its box was moved to", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 }; typed(panel, "half a thought"); panel.keepDraft();
  panel.sel = { path: "src/a.js", a: 3, b: 3 }; panel.followDraft();
  const writes = panel.drafts(); panel.followDraft();
  assert.equal(panel.drafts(), writes, "written once");
  const { panel: next } = await reopened(panel);
  assert.deepEqual(next.selectedRows().map((row) => row.text), ["const b = 3;"]);
});

test("words typed in an edit wait for the next box when another copy sent or removed its comment, and an unchanged one's don't", async () => {
  const { panel, tab } = await editedInTwo();
  const other = tab.pending(); tab.setPending([]); panel.render(cx);
  assert.deepEqual([panel.editing, panel.draft], [null, "first, and why"]);

  panel.sel = { path: "src/a.js", a: 1, b: 1 }; panel.cancelBox(cx); panel.setPending(other);
  panel.editComment(other[0].id, cx); panel.setPending([]); panel.render(cx);
  assert.deepEqual([panel.editing, panel.draft], [null, ""]);
});

test("going from one edit to another settles the first, so removing its comment leaves the second be", async () => {
  const { panel } = await followingPanel();
  for (const words of ["one", "two"]) { panel.sel = { path: "src/a.js", a: 1, b: 1 }; panel.setDraft(words); panel.addComment(cx); }
  const [one, two] = panel.pending();
  panel.editComment(one.id, cx); typed(panel, "one, reworded"); panel.keepDraft();
  panel.editComment(two.id, cx); panel.followDraft(); panel.removeComment(one.id, "list", cx); panel.followDraft(); panel.render(cx);
  assert.deepEqual([panel.editing, panel.draft, panel.drafts()], [two.id, "two", []]);
});

test("only the copy a draft is typed in writes it: a save, or the other copy leaving, changes nothing it says", async () => {
  const one = await followingPanel(), { panel } = one;
  panel.sel = { path: "src/a.js", a: 1, b: 1 }; typed(panel, "half a thought"); panel.keepDraft();
  const made = await reopened(panel), { panel: tab } = made;
  typed(tab, "half a thought, more"); tab.sel = { path: "src/a.js", a: 4, b: 4 }; tab.keepDraft();
  panel.followDraft();
  assert.deepEqual(panel.selectedRows().map((row) => row.text), ["const c = b * 2;"], "the box follows to the lines too");
  await agentSaves(one, MORE); panel.followDraft();
  assert.deepEqual(tab.drafts()[0].on.quote, ["+ const c = b * 2;"]);
  assert.deepEqual(tab.drafts()[0].on.marks, ["+3"], "as the tab last wrote it");

  const two = await editedInTwo();
  typed(two.panel, "first, hal"); two.panel.keepDraft(); two.tab.followDraft(); two.tab.keepTyped(); two.panel.followDraft();
  assert.deepEqual([texts(two.panel), two.panel.draft, Boolean(two.panel.editing)], [["first"], "first, hal", true], "still being typed, so Cancel can bring the old words back");
});

test("an edit saved in one copy closes in the other, with a new comment set aside or not", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 }; panel.setDraft("first"); panel.addComment(cx);
  panel.sel = { path: "src/a.js", a: 3, b: 3 }; typed(panel, "aside");
  panel.editComment(panel.pending()[0].id, cx); typed(panel, "first, and why"); panel.keepDraft();
  const { panel: tab } = await reopened(panel);
  assert.equal(tab.draft, "first, and why");
  panel.saveEdit(cx); tab.followDraft(); tab.render(cx);
  assert.deepEqual([tab.editing, tab.draft, texts(tab)], [null, "aside", ["first, and why"]]);
});

test("an edit open with nothing changed goes by what another copy makes of its comment", async () => {
  const { panel, goTo } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 }; panel.setDraft("first"); panel.addComment(cx);
  const [c] = panel.pending();
  panel.editComment(c.id, cx); panel.setPending([{ ...c, text: "second" }]);
  await goTo("web"); await goTo("api");
  assert.deepEqual(texts(panel), ["second"]);
  panel.editComment(c.id, cx); panel.setPending([{ ...c, text: "third" }]); panel.render(cx);
  assert.equal(panel.draft, "third");
  panel.setPending([]); panel.render(cx);
  assert.deepEqual([panel.editing, panel.draft], [null, ""]);
});

test("a copy that moved on to another edit keeps it when the first one's comment goes", async () => {
  const { panel, tab } = await editedInTwo(), [first] = tab.pending(), other = { ...first, id: "other", text: "two" };
  tab.setPending([...tab.pending(), other]);
  tab.editComment("other", cx); typed(tab, "two, reworded"); tab.keepDraft();
  tab.setPending([other]); panel.render(cx); panel.keepDraft(); tab.followDraft();
  assert.deepEqual([tab.editing, tab.draft], ["other", "two, reworded"]);
});

test("a draft that came back stays on its line through a save and another start, with nobody typing", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 3, b: 3 }; typed(panel, "half a thought");
  const made = await reopened(panel), other = await followingPanel(host.state.shared), writes = [];
  for (const { panel: each } of [made, other]) { const { setDrafts } = each; each.setDrafts = function (...args) { writes.push(args[0]); return setDrafts.apply(this, args); }; }
  await agentSaves(made, MORE); await agentSaves(other, MORE);
  for (let i = 0; i < 4; i++) { made.panel.followDraft(); other.panel.followDraft(); }
  assert.deepEqual([writes.length, made.panel.drafts()[0].on.marks], [1, ["+4"]], "written once between the two");
  assert.deepEqual([made, other].map(({ panel: each }) => each.selectedRows().map((row) => row.text)), [["const b = 3;"], ["const b = 3;"]]);
});

test("a draft whose line isn't in the diff yet opens its box once it is", async () => {
  const made = await followingPanel(), { panel } = made;
  panel.setDrafts([{ id: "other", words: "why four?", on: { path: "src/a.js", marks: ["+7"], quote: ["+ const c = b * 4;"], side: null, up: false }, edit: null }]);
  panel.restoreTyped();
  assert.equal(panel.sel, null);
  await agentSaves(made, MORE.with(6, "+const c = b * 4;"));
  assert.deepEqual(panel.selectedRows().map((row) => row.text), ["const c = b * 4;"]);
});

test("an edit just opened stays open when another copy's save moves the lines of the draft set aside", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 }; panel.setDraft("first"); panel.addComment(cx);
  panel.sel = { path: "src/a.js", a: 3, b: 3 }; typed(panel, "aside");
  const { panel: tab } = await reopened(panel), [c] = tab.pending(), [draft] = tab.drafts();
  tab.editComment(c.id, cx); tab.setDrafts([{ ...draft, on: { ...draft.on, marks: ["+9"] } }]); tab.followDraft();
  assert.deepEqual([tab.editing, tab.draft], [c.id, "first"]);
});

test("an edit that was sent before the panel drew again doesn't come back as a draft", async () => {
  const { panel, live, settle } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 }; panel.setDraft("first"); panel.addComment(cx);
  panel.editComment(panel.pending()[0].id, cx); typed(panel, "first, and why");
  host.state.hc = async () => ({ code: 0, stdout: "", stderr: "" }); panel.target = () => ({ address: "api", label: "api" });
  panel.send(live); await settle(); panel.render(cx);
  assert.deepEqual([texts(panel), panel.editing, panel.draft], [[], null, ""]);
});

test("a comment removed with its edit open is gone from the other copy too", async () => {
  const { panel, tab } = await editedInTwo();
  panel.removeComment(panel.editing, "card", cx); tab.render(cx);
  assert.deepEqual([tab.editing, tab.draft, tab.drafts()], [null, "", []]);
});

test("Escape in a box whose lines went keeps the words for the next one", async () => {
  const { panel } = await followingPanel();
  typed(panel, "half a thought"); panel.cancelBox(cx);
  assert.equal(panel.draft, "half a thought");
});

test("an open edit is saved when focus moves to another checkout, with the comment it set aside", async () => {
  const { panel, goTo } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  typed(panel, "first");
  panel.addComment(cx);
  typed(panel, "half a thought");
  panel.editComment(panel.pending()[0].id, cx);
  typed(panel, "first, and why");

  await goTo("web"); await goTo("api");
  assert.deepEqual([texts(panel), panel.draft, panel.editing], [["first, and why"], "half a thought", null]);
});

test("a comment changed while Send is out stays, since only its old words went", async () => {
  const { panel, live, settle } = await followingPanel();
  for (const words of ["one", "two", "three"]) {
    panel.sel = { path: "src/a.js", a: 1, b: 1 };
    panel.setDraft(words);
    panel.addComment(cx);
  }
  const [one, two] = panel.pending(); let answer;
  host.state.hc = () => new Promise((resolve) => { answer = resolve; });
  panel.target = () => ({ address: "api", label: "api" });
  panel.send(live);
  panel.editComment(one.id, cx); panel.setDraft("one, reworded"); panel.saveEdit(cx);
  panel.editComment(two.id, cx); panel.setDraft("two, still typing");

  answer({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.deepEqual(texts(panel), ["one, reworded", "two"]);
  panel.render(cx);
  assert.deepEqual([panel.editing, panel.draft], [two.id, "two, still typing"], "the open edit is still open");
});

test("what came of a send is said only in the checkout it was sent from, and one that failed says so wherever you are", async () => {
  const { panel, goTo, live, settle } = await followingPanel(), said = []; let answer;
  const send = () => { panel.sel = { path: "src/a.js", a: 1, b: 1 }; panel.setDraft("one"); panel.addComment(cx); panel.target = () => ({ address: "api", label: "api" }); panel.send(live); };
  host.state.hc = () => new Promise((resolve) => { answer = resolve; }); host.state.notify = (note) => said.push(note);

  send(); answer({ code: 0, stdout: "", stderr: "" }); await settle();
  assert.equal(panel.sent, "Sent 1 comment to api");
  await goTo("web");
  assert.equal(panel.sent, null, "gone with the session it was for");

  await goTo("api"); send(); await goTo("web"); answer({ code: 0, stdout: "", stderr: "" }); await settle();
  assert.deepEqual([panel.sent, said], [null, []]);

  await goTo("api"); send(); await goTo("web"); answer({ code: 1, stdout: "", stderr: "offline" }); await settle();
  assert.deepEqual([panel.sendError, said.map((note) => note.title)], [null, ["Couldn't send to api"]]);
});

test("a panel closed while its comments go out doesn't let the next one send them again, until that send can't be out any more", async (t) => {
  const { panel, live } = await followingPanel(), sent = [], to = () => ({ address: "api", label: "api" });
  panel.sel = { path: "src/a.js", a: 1, b: 1 }; panel.setDraft("one"); panel.addComment(cx); panel.target = to;
  host.state.hc = (args) => { sent.push(args[2]); return new Promise(() => {}); };
  panel.send(live);
  assert.equal(sent.length, 1);

  const { panel: next, live: own } = await reopened(panel); next.target = to;
  host.state.hc = async (args) => { sent.push(args[2]); return { code: 0, stdout: "", stderr: "" }; };
  assert.equal(text(find(next.render(cx), "comments-send")), "Sending…");
  next.loading = false; next.send(own);
  assert.equal(sent.length, 1);

  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 30_000 });
  panel.renewSends(); t.mock.timers.tick(45_000);
  assert.equal(next.sending, true, "one still waited on says so again");
  t.mock.timers.tick(20_000);
  next.send(own);
  assert.equal(sent.length, 2);
  t.mock.timers.reset();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(next.sending, false, "and this one is over");
});

test("the Changes tab says it's still sending rather than close over it", async () => {
  const { panel } = await followingPanel(), said = [], ran = []; host.state.notify = (note) => said.push(note.title);
  globalThis[Symbol.for("tc-changes.tabToggle")].at = 0;
  panel.reviewTab = () => ({ id: "tab" }); panel.noteSend(panel.commentsKey("C:/repos/web"), Date.now()); // Another checkout's, in the tab, while this copy shows this one.
  panel.toggleTab();
  assert.deepEqual([said, host.ran.filter(([name]) => name === "tab.close")], [["Changes is still sending"], ran]);
});

test("a comment that went while you were editing it goes once you cancel, and stays once you reword it", async () => {
  for (const [end, left] of [["cancelBox", []], ["saveEdit", ["one, hmm"]]]) {
    const { panel, live, settle } = await followingPanel(); let answer;
    panel.sel = { path: "src/a.js", a: 1, b: 1 }; panel.setDraft("one"); panel.addComment(cx);
    host.state.hc = () => new Promise((resolve) => { answer = resolve; });
    panel.target = () => ({ address: "api", label: "api" });
    panel.send(live);
    panel.editComment(panel.pending()[0].id, cx); panel.setDraft("one, hmm");
    answer({ code: 0, stdout: "", stderr: "" }); await settle();
    panel[end](cx);
    assert.deepEqual(texts(panel), left, end);
  }
});

test("a comment that went while you were editing it doesn't go twice when its old words are back, and no other edit ends it", async () => {
  const { panel, live, settle } = await followingPanel(), sent = []; let answer;
  for (const words of ["one", "two"]) { panel.sel = { path: "src/a.js", a: 1, b: 1 }; panel.setDraft(words); panel.addComment(cx); }
  const [one, two] = panel.pending();
  host.state.hc = (args) => { sent.push(args[2]); return new Promise((resolve) => { answer = resolve; }); };
  panel.target = () => ({ address: "api", label: "api" });
  panel.send(live);
  panel.editComment(one.id, cx); panel.setDraft("one, hmm");
  answer({ code: 0, stdout: "", stderr: "" }); await settle();
  // Another panel on the same comments ends an edit of its own.
  panel.setPending([...panel.pending(), { ...two, id: "other" }]);
  panel.editing = "other"; panel.setDraft("two"); panel.endEdit();
  assert.deepEqual(texts(panel), ["one", "two"]);
  panel.setPending(panel.pending().filter((c) => c.id !== "other"));

  panel.editing = one.id; panel.setDraft("one");
  panel.send(live);
  assert.equal(sent.length, 1);
  assert.deepEqual(texts(panel), []);
});

test("a comment set aside for an edit lets go of its lines once a changed diff renumbers them", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "first";
  panel.addComment(cx);
  panel.sel = { path: "src/a.js", a: 4, b: 4 };
  panel.draft = "half a thought";
  panel.render(cx);
  pressEdit(panel, 1);

  panel.setLines(["@@ -1,2 +1,3 @@", "+// new", ...HUNK.slice(1)]);
  panel.cancelBox(cx);

  assert.equal(panel.sel, null, "the old row numbers point at other lines");
  assert.equal(panel.draft, "half a thought", "the words are kept");
});

// The open file as the agent leaves it: `change` turns the diff git gave into the one it gives now, and the panel reads it.
async function agentSaves({ panel, live, settle }, change) {
  const { exec } = host.state;
  host.state.exec = async (cmd, args, more) => { const said = await exec(cmd, args, more); return args.includes("--no-color") ? { ...said, stdout: `diff --git a/src/a.js b/src/a.js\n${change.join("\n")}\n` } : said; };
  panel.loading = false; // A draw since can have begun a read, which `cx` never ends.
  panel.refresh(live, true); await settle();
}
const MORE = ["@@ -1,4 +1,7 @@", " const a = 1;", "+// new", "+// and this", ...HUNK.slice(2)];

test("the comment box stays open on its lines, with its words, when the agent saves the file", async () => {
  const made = await followingPanel(), { panel } = made, picked = () => panel.selectedRows().map((row) => row.text);
  panel.sel = { path: "src/a.js", a: 3, b: 4 }; panel.setDraft("half a thought");
  await agentSaves(made, MORE);
  assert.equal(panel.rows.length, MORE.length, "the new diff is on screen");
  assert.deepEqual([picked(), panel.draft], [["const b = 3;", "const c = b * 2;"], "half a thought"]);
  assert.ok(find(panel.render(cx), "comment-box"));
  assert.equal(panel.inline.box, 6, "under the same line, two rows down");

  await agentSaves(made, MORE.with(6, "+const c = b * 3;"));
  assert.deepEqual([picked(), panel.draft], [["const b = 3;", "const c = b * 3;"], "half a thought"], "a line rewritten under it keeps its place");
});

test("a line that's put back as it was while you comment on it is shown again, with the box under it", async () => {
  const made = await followingPanel(), { panel } = made;
  panel.sel = { path: "src/a.js", a: 3, b: 3 }; panel.setDraft("why three?");
  const kept = ["const a = 1;", "const b = 2;", "const d = 4;", ...Array.from({ length: 40 }, (_, i) => `line(${i});`)];
  host.state.readTextFile = async () => `${kept.join("\n")}\n`;
  await agentSaves(made, ["@@ -30,2 +30,3 @@", ` ${kept[29]}`, "+// far down", ` ${kept[30]}`]);
  assert.deepEqual(panel.selectedRows().map((row) => row.text), ["const b = 2;"]);
  assert.ok(find(panel.render(cx), "comment-box"));
});

test("showing hidden lines over a comment being written keeps its box open on its line", async () => {
  const made = await followingPanel(), { panel } = made, lines = Array.from({ length: 40 }, (_, i) => `line(${i + 1});`);
  host.state.readTextFile = async () => `${lines.join("\n")}\n`;
  await agentSaves(made, ["@@ -30,2 +30,3 @@", " line(30);", "+line(31);", " line(32);"]);
  panel.sel = { path: "src/a.js", a: panel.rows.findIndex((row) => row.kind === "+"), b: panel.rows.findIndex((row) => row.kind === "+") }; panel.setDraft("why?");
  const { gap } = panel.rows.find((row) => row.gap);
  panel.toggleGap(gap);
  assert.ok(panel.rows.length > 30, "they show");
  assert.deepEqual(panel.selectedRows().map((row) => row.text), ["line(31);"]);

  panel.sel = { path: "src/a.js", a: 5, b: 5 };
  panel.toggleGap(panel.rows.find((row) => row.gap?.open).gap);
  assert.equal(panel.sel, null, "one on lines hidden again goes with them");
});

test("a comment being edited stays in its box when the agent rewrites the line it's on", async () => {
  const made = await followingPanel(), { panel } = made;
  panel.sel = { path: "src/a.js", a: 3, b: 3 }; panel.setDraft("why three?"); panel.addComment(cx);
  panel.render(cx); panel.editComment(panel.pending()[0].id, cx); panel.setDraft("why three, not four?");
  await agentSaves(made, HUNK.with(3, "+let total = sum(all);"));
  assert.ok(find(panel.render(cx), "comment-box"));
  assert.equal(panel.draft, "why three, not four?");
});

test("a drag goes on when the agent saves the file under it, and ends with its lines gone", async () => {
  const made = await followingPanel(), { panel } = made, move = { pressed_button: "left" };
  panel.sel = { path: "src/a.js", a: 4, b: 3 }; panel.dragging = true;
  await agentSaves(made, MORE);
  panel.rowUnder = () => 1; panel.dragRow(move, cx);
  assert.deepEqual([panel.sel.a, panel.sel.b, panel.selectedRows().length], [6, 1, 6], "from the line it began on");

  panel.sel = null;
  panel.dragRow(move, cx);
  assert.equal(panel.dragging, false);
});

test("the file header says the path only where it's cut, and always where a file moved from", async () => {
  const tip = async (file, width) => { const panel = await panelOnRepo([{ status: "M", add: 1, del: 1, ...file }]); Object.assign(panel, { open: file.path, width }); return find(panel.fileHeader(panel.files, theme()), "file-path").tip; };
  assert.equal(await tip({ path: "src/a.js" }, 700), undefined);
  assert.equal(await tip({ path: `${longFolder}${longName}` }, 440), `${longFolder}${longName}`);
  assert.equal(await tip({ path: "src/b.js", oldPath: "lib/b.js" }, 700), "lib/b.js → src/b.js");
});

test("a file's diff is asked for by its exact name, brackets and all", async () => {
  const { panel, goTo } = await followingPanel(), asked = [], { exec } = host.state;
  host.state.exec = (cmd, args, more) => { if (args.includes("--no-color")) asked.push(args); return exec(cmd, args, more); };
  await goTo("web");
  assert.equal(panel.open, "src/a.js");
  assert.ok(asked.length && asked.every((args) => args.indexOf("--literal-pathspecs") >= 0 && args.indexOf("--literal-pathspecs") < args.indexOf("diff")), JSON.stringify(asked));
});

test("Edit on another card saves the open edit rather than losing it", async () => {
  const panel = await commentPanel(HUNK);
  for (const [line, note] of [[1, "first"], [4, "second"]]) {
    panel.sel = { path: "src/a.js", a: line, b: line };
    panel.draft = note;
    panel.addComment(cx);
  }
  panel.render(cx);
  pressEdit(panel, 1);
  panel.draft = "first, reworded";
  panel.render(cx);

  pressEdit(panel, 4);

  assert.deepEqual(panel.pending().map(c => c.text), ["first, reworded", "second"]);
  assert.equal(panel.comment.value(), "second");
});

test("after a tall box closes, the next one starts at the empty box's height", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 3, b: 4 };
  find(panel.render(cx), "comment-box")[RAW].handlers.on_size_change({ width: 400, height: 236 }, cx);
  panel.draft = "ten lines of it";
  panel.addComment(cx);

  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.render(cx);

  assert.equal(panel.spans().top(2), 2 * rowPitch(14) + 10 + 71);
});

test("a comment set aside for an edit keeps its room when it comes back as tall as the edit was", async () => {
  const panel = await withComments([1, "first"]);
  panel.sel = { path: "src/a.js", a: 3, b: 4 }; panel.draft = "three\nlines\nof it"; panel.render(cx);
  const size = (height) => find(panel.render(cx), "comment-box")[RAW].handlers.on_size_change({ width: 400, height }, cx);
  size(115); panel.render(cx); pressEdit(panel, 1); size(115);
  click(panel.render(cx), "comment-cancel"); panel.render(cx);
  assert.equal(panel.spans().top(5) - panel.spans().top(4), rowPitch(14) + 10 + 115, "Herdr says nothing of a box that's as tall as the last one");
});

test("a comment removed while it's being edited closes the box", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);
  pressEdit(panel, 1);

  panel.setPending([]);

  assert.equal(find(panel.render(cx), "comment-box"), null);
  assert.equal(panel.editing, null);
});

test("the box grows with a comment of several lines and the lines below move down with it", async () => {
  const panel = await commentPanel(HUNK);
  const row = rowPitch(14);
  panel.sel = { path: "src/a.js", a: 3, b: 4 };
  const box = find(panel.render(cx), "comment-box");

  box[RAW].handlers.on_size_change({ width: 400, height: 182 }, cx);
  panel.render(cx);

  assert.equal(panel.spans().top(5), 5 * row + 10 + 182, "the next line starts under the taller box");
  assert.deepEqual(panel.comment.grow, [1, 10], "the field grows from one line to 10, then scrolls");
});

test("Enter in the box starts a new line, and only Ctrl or Cmd+Enter adds the comment", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "first line\n";
  panel.render(cx);

  panel.comment.listeners.submit({ secondary: false, shift: false }, cx);
  assert.equal(panel.pending().length, 0, "the field already put in the new line; nothing is added");

  panel.comment.listeners.submit({ secondary: true, shift: false }, cx);
  assert.deepEqual(panel.pending().map(c => c.text), ["first line"]);
});

test("a comment of several paragraphs shows each line on its card, blank lines kept", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "Two things:\n\none\ntwo";
  panel.addComment(cx);
  panel.render(cx);

  assert.deepEqual(panel.inline.cards.get(1)[0].lines, ["Two things:", "", "one", "two"]);
});

test("side by side, editing a comment on the new side opens the box under the right half", async () => {
  const panel = await splitPanel();
  Object.assign(panel, { root: "C:/repos/api", on: null, files: [{ path: panel.open, status: "M", add: 1, del: 1 }] });
  const k = changedCell(panel);
  panel.sel = { path: panel.open, a: k, b: k, side: "after" };
  panel.draft = "too long for one line";
  panel.addComment(cx);
  panel.render(cx);

  panel.editComment(panel.pending()[0].id, cx);
  const box = find(panel.render(cx), "comment-box");

  assert.equal(style(box, "left"), panel.inlineBox("after", 14).left, "under the new lines, where its card was");
  assert.equal(panel.comment.value(), "too long for one line");
});

test("the panel calls lines the way a person would, and leaves the label sent to the agent alone", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 2, b: 2 };

  const box = find(panel.render(cx), "comment-box");

  assert.ok(text(box).includes("Old line 2, removed"), text(box));
});

test("side by side, a comment on the new side shows under the right half", async () => {
  const panel = await splitPanel();
  Object.assign(panel, { root: "C:/repos/api", on: null, files: [{ path: panel.open, status: "M", add: 1, del: 1 }] });
  const k = changedCell(panel);
  panel.sel = { path: panel.open, a: k, b: k, side: "after" };
  panel.draft = "too long for one line";
  panel.addComment(cx);
  panel.render(cx);

  const [card] = panel.inline.cards.get(k);
  assert.equal(card.side, "after");
  assert.ok(panel.inlineBox("after", 14).left > panel.frameWidth / 2, "it starts past the middle, under the new lines");
});

test("a whitespace value saved by the old panel counts as unset once, and a choice made since is kept", async () => {
  host.reset({ props: { bare: true }, localStorage: { options: JSON.stringify({ compare: "uncommitted", hideWhitespace: false, wholeFile: false }) } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const first = new Panel();
  first.init({ bare: true }, cx);
  assert.deepEqual([first.options.compare, first.options.hideWhitespace], ["uncommitted", true], "the old save keeps its compare choice but hides whitespace");

  first.setOption("hideWhitespace", false, cx);
  const second = new Panel();
  second.init({ bare: true }, cx);
  assert.equal(second.options.hideWhitespace, false, "showing whitespace on purpose sticks");
});

test("side by side in a narrow panel, the box spans both halves so its buttons fit", async () => {
  const panel = await splitPanel();
  Object.assign(panel, { width: 440, frameWidth: 440, splitOverride: true });
  panel.render(cx);
  const k = changedCell(panel);
  panel.sel = { path: panel.open, a: k, b: k, side: "after" };

  const box = find(panel.render(cx), "comment-box");

  assert.ok(style(box, "w") >= 300, `wide enough for its buttons (${style(box, "w")}px)`);
  assert.ok(style(box, "left") + style(box, "w") <= 440, "and inside the panel");
});

test("at the side panel's narrowest the comment box starts over the numbers, so its buttons stay inside it", async () => {
  const panel = await commentPanel(HUNK, 280);
  panel.sel = { path: "src/a.js", a: 3, b: 4 };

  const box = find(panel.render(cx), "comment-box");

  assert.ok(style(box, "w") >= 260, `nearly the whole panel (${style(box, "w")}px)`);
  assert.ok(style(box, "left") >= 0 && style(box, "left") + style(box, "w") <= 280, "and inside it");
});

test("a comment's card stays inside the narrowest side-by-side diff, on either side", async () => {
  const panel = await splitPanel();
  for (const width of [280, 368, 420]) {
    Object.assign(panel, { width, frameWidth: width, splitOverride: true });
    panel.render(cx);
    for (const side of ["before", "after"]) {
      const { left, width: wide } = panel.inlineBox(side, 14);
      assert.ok(left >= 0 && left + wide <= width && wide >= 160, `${side} at ${width}: ${left} to ${left + wide}`);
    }
  }
});

// Wrapping long lines, on unless turned off. At font size 14 a column is 8.96px; in a 600px panel
// with two one-digit number columns the code starts 52px in and keeps 10px clear at the right,
// so 60 columns fit.
const LONG = "  const message = `Hello ${user.firstName}, your order #${order.id} shipped on ${formatDate(order.shippedAt)} and arrives ${eta}.`;";
const WRAP_HUNK = ["@@ -1,4 +1,4 @@", " const a = 1;", "-const b = 2;", `+${LONG}`, " const d = 4;", " const e = 5;"];
// A row's code: the last child of its line, past the bar and the number cells.
const codeOf = (line) => kids(line).at(-1);

test("with wrapping on, a long line wraps at the panel's width with its numbers on its first line, and nothing scrolls sideways", async () => {
  const panel = await commentPanel(WRAP_HUNK);
  const root = panel.render(cx), row = rowPitch(14), at = 3;
  const lines = panel.wrapped(14).lines.get(at);

  assert.equal(panel.wrapColumns(14), 59);
  assert.equal(lines, 3, `${LONG.length} characters wrap to three lines of at most 59`);
  const line = panel.diffRow(panel.rows[at], at, theme(), 14, new Set());
  assert.equal(style(line, "h"), lines * row, "the row is as tall as its lines");
  assert.equal(style(line, "items_start"), true, "its numbers sit on the first line, not centered");
  assert.deepEqual(numberCells(line).map(text), ["", "2"], "one set of numbers for the whole line");
  const drawn = kids(codeOf(line)), words = (s) => s.trim().split(/\s+/);
  assert.equal(drawn.length, lines);
  assert.deepEqual(words(drawn.map(text).join(" ")), words(panel.rows[at].text), "the lines put back together are the line");
  assert.ok(drawn.slice(1).every((piece) => text(piece).startsWith("  ") && !text(piece).startsWith("   ")), "later lines keep the line's 2-space indent");
  assert.ok(drawn.every((piece) => style(piece, "h") === row), "each line keeps the terminal's pitch");
  assert.equal(panel.spans().top(at + 1), panel.spans().top(at) + lines * row, "the next line starts under all of them");
  assert.equal(style(find(root, "changes-diff-frame"), "min_w"), 0, "the frame is no wider than the view");
  const short = panel.diffRow(panel.rows[1], 1, theme(), 14, new Set());
  assert.equal(style(short, "h"), row, "a line that fits keeps one row");
  assert.equal(style(short, "items_start"), undefined);
});

test("a press on a wrapped line's last line picks that line, the next press below picks the next, and the box opens under all of it", async () => {
  const panel = await commentPanel(WRAP_HUNK);
  panel.render(cx);
  const row = rowPitch(14), top = panel.spans().top(3);

  panel.pressRow({ local_position: { x: 200, y: top + 3 * row - 2 }, modifiers: {} }, cx);
  assert.equal(panel.sel.a, 3, "the third line of row 3 is still row 3");
  panel.pressRow({ local_position: { x: 200, y: top + 3 * row + 2 }, modifiers: {} }, cx);
  assert.equal(panel.sel.a, 4, "just under it is the next line");

  panel.pressRow({ local_position: { x: 200, y: top + row + 2 }, modifiers: {} }, cx);
  panel.releaseRow(cx, { local_position: { x: 200, y: top + row + 2 }, modifiers: {} });
  const box = find(panel.render(cx), "comment-box");
  assert.equal(style(box, "top"), top + 3 * row + 5, "5px under the line's last wrapped line");
});

test("a find match on a wrapped line's second line is tinted on that line", async () => {
  const panel = await commentPanel(WRAP_HUNK);
  panel.render(cx);
  panel.query = "formatDate";
  panel.findMatchesNow();

  const drawn = kids(codeOf(panel.diffRow(panel.rows[3], 3, theme(), 14, new Set())));
  const tinted = drawn.map((line) => kids(line).filter((piece) => style(piece, "bg")).map(text).join(""));
  assert.deepEqual(tinted, ["", "formatDate", ""]);
});

test("side by side, each half wraps in its own width and the taller half sets the row's height, with no thumb", async () => {
  const panel = await splitPanel(undefined, true);
  const root = panel.render(cx), k = changedCell(panel), row = rowPitch(14);
  const lines = panel.wrapped(14).lines.get(k);

  assert.ok(lines >= 2, "the long new line wraps in its half");
  const cell = panel.splitRow(panel.cells[k], k, theme(), 14, new Set());
  assert.equal(style(cell, "h"), lines * row);
  const [left, right] = codeBoxes(panel, k);
  assert.equal(kids(left)[0].kind, "h_flex", "the short old line draws as one line, as with wrapping off");
  assert.equal(kids(kids(right)[0]).length, lines, "the new line draws each of its lines");
  assert.equal(find(root, "changes-diff-thumb"), null);
  assert.equal(wheel(panel, { x: -120, y: 0 }), false, "nothing to scroll sideways");
  assert.equal(panel.diffX, 0);
});

test("turning Wrap long lines off in the View menu goes back to one row a line, in every copy", async () => {
  const panel = await commentPanel(WRAP_HUNK);
  panel.hasHead = true;
  const row = () => find(openMenu(panel, panel.viewMenu), "wrap-lines");
  assert.equal(isOn(row()), true, "on until turned off");

  row().handlers.on_click({}, cx);

  assert.equal(host.state.shared["tc.wrapLines"], false, "kept in shared state, which every copy reads and Herdr saves");
  assert.equal(isOn(row()), false);
  assert.equal(panel.wrapped(14).lines.size, 0);
  assert.equal(style(panel.diffRow(panel.rows[3], 3, theme(), 14, new Set()), "h"), rowPitch(14));
  assert.ok(style(find(panel.render(cx), "changes-diff-frame"), "min_w") > 600, "the long line scrolls sideways again");
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const tab = new Panel();
  tab.init({}, cx);
  assert.equal(tab.wrapping(), false, "a Changes tab, with its own storage, follows the same setting");
});

test("turning wrapping on or off keeps the row at the top of the view there", async () => {
  const panel = await commentPanel([...WRAP_HUNK.slice(0, 4), `+${LONG}`, `+${LONG}`, ...Array.from({ length: 40 }, (_, i) => ` const n${i} = ${i};`)]);
  panel.render(cx);
  panel.diffScroll.y = panel.spans().top(8);

  panel.toggleWrap();
  panel.render(cx);

  assert.deepEqual(panel.diffScroll.scrolledTo, [8], "brought back to the top after the lines above got shorter");
});

test("widening the panel into side by side while wrapping keeps the row at the top of the view", async () => {
  const lines = ["@@ -1,60 +1,60 @@", ...Array.from({ length: 60 }, (_, i) => ` const row${i} = compute(alpha, beta, gamma) + format(\`\${user.name} ordered \${order.items.length} items\`);`)];
  const panel = await commentPanel(lines, 700);
  panel.render(cx);
  panel.diffScroll.y = panel.spans().top(30);

  panel.width = 1300;
  panel.render(cx);

  assert.equal(panel.split, true);
  assert.deepEqual(panel.diffScroll.scrolledTo, [panel.cellAt[30]], "the same line, not the one the new width's layout puts at that offset");
});

test("dragging a selection into a wrapped line taller than the view doesn't snap the view to its edge", async () => {
  const minified = Array.from({ length: 60 }, (_, i) => `function f${i}(n){return n*${i}}`).join("");
  const panel = await commentPanel(["@@ -1,3 +1,3 @@", " const a = 1;", `-${minified}`, `+${minified}x`, " const d = 4;"]);
  panel.render(cx);
  panel.diffScroll.viewport = 200;
  const spans = panel.spans();
  assert.ok(spans.line(3) > 200, "the added line wraps taller than the 200px view");
  panel.pressRow({ local_position: { x: 200, y: spans.top(2) + 2 }, modifiers: {} }, cx);
  panel.diffScroll.y = spans.top(3) - 40;

  panel.dragRow({ local_position: { x: 200, y: 60 }, pressed_button: "left", modifiers: {} }, cx);

  assert.equal(panel.sel.b, 3);
  assert.deepEqual(panel.diffScroll.scrolledTo, [], "the row is already on screen");
});

// The plan found for a session with no label, over these files by path. `shell` answers the listing and another machine's shell.
async function planOf(plans, { on = null, shell = () => ({ code: 0, stdout: "/fake/home/.claude/plans\nold.md\n", stderr: "" }) } = {}) {
  const { default: Changes } = await loadMod("tc-changes/main.js");
  host.reset({
    readTextFile: async (path) => plans[path] ?? null,
    exec: async (file, args) => (file === "git" ? { code: 0, stdout: "tommyxchow/doc-folders\n", stderr: "" } : shell(args)),
  });
  const tasks = [], live = { ...cx, spawn: (task) => { tasks.push(task(live)); } }, panel = new Changes();
  Object.assign(panel, { planWant: () => ({ key: "k", on, target: "t1", label: null, root: "/code/app" }), watchPlan(dir, file) { this.planWatch = { dir, file }; } });
  const settle = async () => { while (tasks.length) await tasks.shift(); return [panel.plan.path, panel.plan.guessed]; };
  panel.loadPlan(live);
  return { panel, live, settle };
}
const OWN = "/fake/home/docs/doc-folders/plan.md", OLD = "/fake/home/.claude/plans/old.md", OLD_TEXT = "# Old place\n\nIn /code/app.";

test("the Plan button finds a session's plan in the docs folder named for its branch, else in the old plans folder", async () => {
  assert.deepEqual(await (await planOf({ [OWN]: "# New place", [OLD]: OLD_TEXT })).settle(), [OWN, true]);
  assert.deepEqual(await (await planOf({ [OLD]: OLD_TEXT })).settle(), [OLD, true]);
});

test("a task's plan has its own folder watched, for that file alone, and an old guess has the whole plans folder", async () => {
  const watched = async (plans) => { const { panel, settle } = await planOf(plans); await settle(); return [panel.planWatch.dir, panel.planWatch.file]; };
  assert.deepEqual(await watched({ [OWN]: "# New place" }), ["/fake/home/docs/doc-folders", OWN]);
  assert.deepEqual(await watched({ [OLD]: OLD_TEXT }), ["/fake/home/.claude/plans", null]);
});

test("a task's plan written while the old guess shows takes its place", async () => {
  const plans = { [OLD]: OLD_TEXT }, { panel, live, settle } = await planOf(plans);
  await settle();
  panel.plan.loadedAt -= 11000;
  panel.pollPlan(live);
  assert.deepEqual(await settle(), [OLD, true], "nothing there yet");
  plans[OWN] = "# New place";
  panel.pollPlan(live);
  assert.equal((await settle())[0], OLD, "not looked for again so soon");
  panel.plan.lookedAt -= 11000;
  panel.pollPlan(live);
  assert.deepEqual(await settle(), [OWN, true]);
});

test("on another machine the task's plan is read from that machine's home", async () => {
  const shell = (args) => (args.at(-1) === "docs/doc-folders/plan.md" && args[1].includes('"$HOME/$1"') ? { code: 0, stdout: "/Users/me/docs/doc-folders/plan.md\n# There", stderr: "" } : { code: 1, stdout: "", stderr: "" });
  assert.deepEqual(await (await planOf({}, { on: "mac", shell })).settle(), ["/Users/me/docs/doc-folders/plan.md", true], "the whole path, so Files can open it");
});

test("another machine's plan that names the checkout later is found", async () => {
  const plans = { "a.md": "# A" }, reads = [];
  const panel = await panelOnRepo(bigChange, { home: "/Users/me",
    exec: async (cmd, args) => (cmd === "sh" && args.length > 2 ? { code: 1, stdout: "", stderr: "" } : { code: 0, stdout: cmd === "sh" ? "/home/me/.claude/plans\na.md\n" : "main\n", stderr: "" }),
    readTextFile: async (p) => { reads.push(p); return plans[p.split("/").at(-1)] ?? null; } });
  panel.location = () => ({ cwd: "/srv/api", on: "mini", target: null }); panel.root = "/srv/api"; panel.context = { key: panel.key() };
  const live = { ...cx, sleep: async () => {}, spawn: (task) => { task(live); } };
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  panel.loadPlan(live); await settle();
  assert.equal(panel.plan.path, null);
  plans["a.md"] = "# A\n\nWork in /srv/api";
  panel.plan.loadedAt = Date.now() - 61000; panel.pollPlan(live); await settle();
  assert.equal(panel.plan.path, "/home/me/.claude/plans/a.md");
});

test("a plan edited while another session's own plan was watched is found", async () => {
  const plans = { "a.md": "# A", "x.md": "# X" };
  const panel = await panelOnRepo(bigChange, { home: "C:/Users/me",
    terminals: [{ address: "t2", state: "live", labels: { "tc.plan": "C:/repos/api/docs/x.md" } }],
    exec: async (cmd) => ({ code: 0, stdout: cmd === "cmd" ? "a.md" : "main\n", stderr: "" }),
    readTextFile: async (p) => plans[p.split(/[\\/]/).at(-1)] ?? null });
  host.state.watchFolder = () => { let done; const w = new Promise((r) => { done = r; }); w.cancel = () => done([]); return w; };
  const live = { ...cx, sleep: async () => {}, spawn: (task) => { task(live); } };
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  let target = null; panel.location = () => ({ cwd: "C:/repos/api", on: null, target }); panel.context = { key: panel.key() };
  panel.loadPlan(live); await settle(); assert.equal(panel.plan.path, null);
  target = "t2"; panel.context = { key: panel.key() }; panel.loadPlan(live); await settle();
  assert.equal(panel.plan.path, "C:/repos/api/docs/x.md");
  plans["a.md"] = "# A\n\nIn C:/repos/api";
  target = null; panel.context = { key: panel.key() }; panel.loadPlan(live); await settle();
  assert.match(String(panel.plan.path), /a\.md$/);
});

test("the command that opens the plan reaches the copy that has one", async () => {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const live = { ...cx, sleep: () => new Promise(() => {}), spawn: (task) => { task(live); } }, ps = [];
  for (const path of [null, "C:/repos/api/docs/plan.md"]) { const p = new Panel(); p.init({ bare: true }, live); p.plan = { path }; ps.push(p); }
  globalThis[Symbol.for("tc-changes.planCommand")].at = 0; // The test above took this second's turn.
  host.command("tc-changes.open-plan"); host.command("tc-changes.open-plan");
  await new Promise((r) => setImmediate(r));
  assert.equal(host.state.shared["tc-files.open"]?.path.split("/").at(-1), "plan.md");
});

test("another machine's plans are read again only when their checksum changes", async () => {
  const plans = { "a.md": "# A", "my b.md": "# B" }, reads = [];
  let sum = 1;
  const listing = () => ["/home/me/.claude/plans", "a.md", "my b.md", "/", "11 3 a.md", `${sum} 3 my b.md`, ""].join("\n");
  const panel = await panelOnRepo(bigChange, { home: "/Users/me",
    exec: async (cmd, args) => (cmd === "sh" && args.length > 2 ? { code: 1, stdout: "", stderr: "" } : { code: 0, stdout: cmd === "sh" ? listing() : "main\n", stderr: "" }),
    readTextFile: async (p) => { reads.push(p.split("/").at(-1)); return plans[p.split("/").at(-1)]; } });
  panel.location = () => ({ cwd: "/srv/api", on: "mini", target: null }); panel.root = "/srv/api"; panel.context = { key: panel.key() };
  const live = { ...cx, sleep: async () => {}, spawn: (task) => { task(live); } };
  const look = async () => { reads.length = 0; panel.loadPlan(live, true); for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); return [...reads]; };

  assert.deepEqual(await look(), ["a.md", "my b.md"]);
  assert.deepEqual(await look(), []);
  sum = 2; plans["my b.md"] = "# B\n\nWork in /srv/api";
  assert.deepEqual(await look(), ["my b.md"]);
  assert.equal(panel.plan.path, "/home/me/.claude/plans/my b.md");
});

test("switching to another branch looks for that branch's plan", async () => {
  const { panel, settle } = await planOf({ [OWN]: "# Plan" });
  await settle();
  delete panel.planWant;
  Object.assign(panel, { root: "C:/repos/api", location: () => ({ cwd: "C:/repos/api", on: null, target: null }), loading: false });
  panel.context = { key: panel.key() };
  panel.branch = "me/one"; const one = panel.planWant().key;
  panel.branch = "me/two";
  assert.notEqual(panel.planWant().key, one);
});

test("a refresh learns the branch, which is what the plan is looked for by", async () => {
  const git = (args) => (args.includes("--show-toplevel") ? "C:/repos/api\n" : args.includes("--abbrev-ref") ? "abc123\nme/two\n" : "");
  const panel = await panelOnRepo([], { spaces: [{ id: "s1", folder: "C:/repos/api", active: true, tabs: [] }], exec: async (_cmd, args) => ({ code: 0, stdout: git(args), stderr: "" }) });
  const live = { ...cx, sleep: async () => {}, spawn: (task) => { const run = { is_done: () => Boolean(run.over) }; task(live).finally(() => { run.over = true; }); return run; } };
  panel.context = null;
  panel.refresh(live);
  for (let i = 0; i < 40 && panel.branch === undefined; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(panel.branch, "me/two", panel.error);
});

// ---- readable or full width

const DIFF_LINES = ["@@ -1,3 +1,3 @@", " const a = 1;", "-const b = 2;", `+${wideLine}`, " const c = 3;"];
const widthButton = (panel) => find(find(panel.render(cx), "changes-header"), "changes-width");

test("a wide diff fills its panel side by side, and at the readable width is one column that wraps at about 100 characters", async () => {
  const panel = await splitPanel(DIFF_LINES, true);
  assert.deepEqual([widthButton(panel).tip, panel.split], ["Readable width", true]);

  widthButton(panel).handlers.on_click({}, cx);
  assert.deepEqual([widthButton(panel).tip, panel.split], ["Full width", false]);
  const columns = panel.wrapColumns(14);
  assert.ok(columns >= 95 && columns <= 110, `${columns} characters`);
  const t = dress(theme()), row = panel.withInline(panel.diffRow(panel.rows[1], 1, t, 14, new Set()), 1, t, 14);
  assert.equal(style(row, "w"), undefined, "the row and its color still run to the panel's edge");
  assert.ok(findAll(panel.hunkRow({ ...panel.rows[0], text: "@@ -9,3 +9,3 @@ function a()" }, t, 14, 80, 1), (node) => style(node, "w") === panel.diffWidth() - 10).length, "and so does a band");

  widthButton(panel).handlers.on_click({}, cx); panel.render(cx);
  assert.equal(panel.split, true);
});

test("side by side asked for at the readable width wraps each side as one column does", async () => {
  const panel = await splitPanel(DIFF_LINES, true);
  Object.assign(panel, { width: 3000, frameWidth: 2640 });
  widthButton(panel).handlers.on_click({}, cx); panel.render(cx);
  const one = panel.wrapColumns(14);
  panel.toggleSplit(); panel.render(cx);
  assert.equal(panel.split, true);
  assert.ok(panel.wrapColumns(14) >= one && panel.wrapColumns(14) <= one + 8, "a side has one number column fewer");
});

test("at the readable width a press past the words still selects its line", async () => {
  const panel = await splitPanel(DIFF_LINES, true);
  widthButton(panel).handlers.on_click({}, cx); panel.render(cx);
  panel.pointAt = () => ({ index: 1, below: null }); panel.sel = null;
  panel.pressRow({ local_position: { x: panel.frameWidth - 20, y: 20 }, modifiers: {} }, cx);
  assert.deepEqual([panel.sel?.a, panel.sel?.b], [1, 1]);
});

test("picking a width lets go of a side by side picked by hand, so the diff follows the new width", async () => {
  const panel = await splitPanel(DIFF_LINES, true);
  panel.render(cx); panel.toggleSplit(); panel.render(cx);
  assert.deepEqual([panel.split, panel.splitOverride], [false, false], "one column, by hand");
  widthButton(panel).handlers.on_click({}, cx); widthButton(panel).handlers.on_click({}, cx); panel.render(cx);
  assert.deepEqual([panel.split, panel.splitOverride], [true, null]);
});

test("picking Reader's width leaves List's side by side as it was", async () => {
  const panel = await splitPanel(DIFF_LINES, true);
  panel.render(cx); panel.toggleSplit();
  panel.view = () => "reader"; panel.pickWide(true);
  assert.equal(panel.splitOverride, false);
  assert.deepEqual(host.state.shared["tc.wide"], { "changes.reader": true });
});

test("a diff just wide enough for side by side still follows a readable width, and still has the switch", async () => {
  const panel = await splitPanel(DIFF_LINES, true);
  panel.width = 1310; panel.render(cx);
  assert.ok(panel.diffWidth() >= 900 && panel.diffWidth() < 975, `${panel.diffWidth()}px, less than the readable width`);
  assert.equal(panel.split, true);
  widthButton(panel).handlers.on_click({}, cx);
  assert.equal(widthButton(panel).tip, "Full width");
  assert.equal(panel.split, false);
});

test("with the panel open twice, a command flips the setting they share once, and again when it's sent again", async () => {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const live = { ...cx, sleep: () => new Promise(() => {}), spawn: (task) => { task(live); } }, panels = [];
  for (let i = 0; i < 2; i++) { const p = new Panel(); p.init({ bare: true }, live); p.width = 1600; panels.push(p); }
  const send = async (command) => {
    for (const name of ["widthCommand", "wrapCommand"]) { const last = globalThis[Symbol.for(`tc-changes.${name}`)]; last.at = (last.at ?? 0) - 100; } // A tenth of a second goes by.
    host.command(`tc-changes.${command}`); host.command(`tc-changes.${command}`);
    await new Promise((r) => setImmediate(r));
  };
  await send("toggle-wide"); assert.deepEqual(host.state.shared["tc.wide"], { "changes.list": false });
  await send("toggle-wide"); assert.deepEqual(host.state.shared["tc.wide"], { "changes.list": true });
  const wrapped = panels[0].wrapping();
  await send("toggle-wrap"); assert.equal(panels[0].wrapping(), !wrapped);
});

test("with nothing changed there's no width switch, since there's nothing to widen", async () => {
  const panel = await splitPanel(DIFF_LINES, true);
  assert.ok(widthButton(panel));
  Object.assign(panel, { files: [], open: null, rows: [], cells: [], cellAt: [], split: false });
  assert.equal(widthButton(panel), null);
});

test("the width switch is there only where the widths differ, and not for a diff whose lines don't wrap", async () => {
  const panel = await splitPanel(DIFF_LINES, true);
  assert.ok(widthButton(panel));
  panel.width = 830; assert.equal(widthButton(panel), null, "beside the terminals a diff is narrower than the readable width");
  const loose = await splitPanel(DIFF_LINES, false);
  assert.equal(widthButton(loose), null);
  assert.equal(loose.split, true, "and it's side by side as before");
});

test("the open file's row keeps its name's weight, and its M takes the amber that reads on the stronger fill", async () => {
  const panel = await panelOnRepo([{ path: "a.js", status: "M", add: 1, del: 1 }, { path: "b.js", status: "M", add: 1, del: 1 }]);
  const t = dress(theme()), slots = { add: 10, del: 10 };
  panel.open = "a.js";
  const [open, other] = panel.files.map((f) => panel.fileRow(f, t, slots)), letter = (row) => style(findAll(row, (node) => text(node) === "M")[0], "text_color");
  assert.equal(findAll(open, (node) => style(node, "font_medium")).length, 0);
  assert.deepEqual([letter(open), letter(other)], [theme().changed_words, theme().changed]);
  assert.deepEqual([style(open, "bg"), style(other, "bg")], [t.selected, undefined]);
});

test("the x in Filter files empties it and shows every file again", async () => {
  const panel = await panelOnRepo(manyFiles);
  assert.equal(find(panel.render(cx), "file-filter-clear"), null, "nothing to clear yet");
  panel.filter = "file-1";
  find(panel.render(cx), "file-filter-clear").handlers.on_click({}, cx);
  assert.equal(panel.filter, "");
  assert.equal(panel.shownFiles().length, manyFiles.length);
});

test("a long comment shows its first lines and a button for the rest, which is where the press finds it", async () => {
  const panel = await withComments([1, Array.from({ length: 20 }, (_, i) => `point ${i + 1}`).join("\n")]), { id } = panel.pending()[0];
  panel.inlineBox = () => ({ left: 10, width: 600 }); panel.render(cx);
  const card = () => panel.inline.cards.get(1)[0], button = () => find(panel.withInline(panel.diffRow(panel.rows[1], 1, theme(), 14, new Set()), 1, theme(), 14), `card-whole-${id}`);
  const press = () => { const at = panel.cardButtonAt(1, 14 + 22 * card().lines.length + 5, { local_position: { x: 60 } }); panel.pressedButton = at; panel.releasedInside = () => true; panel.pointAt = () => ({ index: 1, below: 14 + 22 * card().lines.length + 5 }); panel.releaseRow(cx, { local_position: { x: 60 } }); return at?.action; };
  assert.deepEqual([card().lines.length, text(button())], [12, "Show more"]);
  assert.equal(press(), "whole");
  assert.deepEqual([card().lines.length, text(button())], [20, "Show less"]);
  const went = []; panel.diffScroll = { ...panel.diffScroll, offset: () => ({ x: 0, y: 200 }), viewport_size: () => ({ width: 700, height: 400 }), scroll_to_item: (...at) => went.push(at) };
  assert.equal(press(), "whole"); assert.equal(card().lines.length, 12);
  assert.deepEqual(went, [[1, "top"]], "folded from far down, it's back at the line it's on");
  const short = await withComments([1, Array.from({ length: 14 }, () => "point").join("\n")]);
  short.render(cx); assert.deepEqual([short.inline.cards.get(1)[0].lines.length, short.inline.cards.get(1)[0].long], [14, false], "a line or two more just shows");
});

// Draws a panel that was just reloaded until what was being typed is back in its box.
function settled(panel) {
  const waits = [], live = { ...cx, timer: { every() {}, after: (_ms, fn) => waits.push(fn) } };
  for (let i = 0; i < 4; i++) { panel.render(live); for (const fn of waits.splice(0)) fn(live); }
  return panel;
}
// `change` types it as someone would: the box has the keyboard, and says so.
const typeIn = (input, words) => { input.listeners.focus({}, cx); input.set_value(words); input.set_selected_range({ start: 4, end: 4 }); input.listeners.change({}, cx); };

test("a comment being typed goes on after a reload, under the same lines wherever they are by then", async () => {
  const was = await commentPanel(HUNK);
  was.sel = { path: "src/a.js", a: 3, b: 4 }; typeIn(was.comment, "double it here");

  const now = settled(await commentPanel(HUNK.toSpliced(1, 0, " // One more line above.")));
  assert.deepEqual([now.comment.value(), now.draft, now.comment.selected_range()], ["double it here", "double it here", { start: 4, end: 4 }]);
  assert.equal(InputState.focused, now.comment);
  assert.equal(now.wantOpen.path, "src/a.js", "the file it's on is the one to open");
  assert.ok(now.sel && find(now.render(cx), "comment-box"));
});

test("an edit of a comment goes on after a reload, with the one set aside for it", async () => {
  const kept = { id: "c1", path: "src/a.js", side: "new", lines: "2–3", quote: ["const b = 3;"], marks: ["n2"], text: "Old words" };
  const was = await commentPanel(HUNK);
  was.setPending([kept]); was.sel = { path: "src/a.js", a: 5, b: 5 }; was.setDraft("half a"); was.editComment("c1", cx); typeIn(was.comment, "New words");

  const next = await commentPanel(HUNK); next.setPending([kept]); settled(next);
  assert.deepEqual([next.editing, next.draft, next.stash.draft], ["c1", "New words", "half a"]);
  next.cancelBox(cx);
  assert.equal(next.pending()[0].text, "Old words", "nobody saved it");
  assert.deepEqual([next.draft, next.selectedRows().map((row) => row.text)], ["half a", was.rows.slice(5, 6).map((row) => row.text)]);
});

test("with the lines gone after a reload, the words wait in the next box", async () => {
  const was = await commentPanel(HUNK);
  was.sel = { path: "src/a.js", a: 3, b: 4 }; typeIn(was.comment, "double it here");
  InputState.focused = null;

  const now = settled(await commentPanel(["@@ -90,1 +90,2 @@", " const y = 1;", "+const z = 2;"]));
  assert.deepEqual([now.sel, now.draft, now.comment.value(), now.wasTyping], [null, "double it here", "double it here", null]);
  assert.notEqual(InputState.focused, now.comment, "a box that isn't drawn has no use for the keyboard");
});

test("a search of the changes and a filter go on after a reload", async () => {
  const was = await commentPanel(HUNK); was.openFind(undefined, cx); typeIn(was.findInput, "const");
  const now = settled(await commentPanel(HUNK));
  assert.deepEqual([now.findOpen, now.query, now.matches.length, InputState.focused === now.findInput], [true, "const", was.matches.length, true]);

  typeIn(now.filterInput, "a.js");
  const last = settled(await commentPanel(HUNK));
  assert.deepEqual([last.filter, InputState.focused === last.filterInput], ["a.js", true]);
});

test("a search goes on after a reload at the match it was on, with a comment half written beside it", async () => {
  const was = await commentPanel(HUNK);
  was.sel = { path: "src/a.js", a: 3, b: 4 }; was.setDraft("half a comment"); was.openFind(undefined, cx); typeIn(was.findInput, "const"); was.stepFind(1); was.stepFind(1);
  const at = was.findAt; assert.ok(at > 0);

  const now = settled(await commentPanel(HUNK));
  assert.deepEqual([now.query, now.findAt, now.draft, now.comment.value()], ["const", at, "half a comment", "half a comment"]);
  assert.deepEqual(now.selectedRows().map((row) => row.text), was.selectedRows().map((row) => row.text));
  assert.equal(InputState.focused, now.findInput);
});

test("an edit whose file has left the list by a reload goes on its comment, and what it set aside waits in the box", async () => {
  const kept = { id: "c1", path: "src/a.js", side: "new", lines: "2–3", quote: ["const b = 3;"], marks: ["n2"], text: "Old words" };
  const editing = async () => { const was = await commentPanel(HUNK); was.setPending([kept]); was.sel = { path: "src/a.js", a: 5, b: 5 }; was.setDraft("half a"); was.editComment("c1", cx); typeIn(was.comment, "New words"); };
  await editing();
  const now = await commentPanel(HUNK); now.setPending([kept]); now.open = "src/b.js"; settled(now);
  assert.deepEqual([now.editing, now.pending()[0].text, now.draft, now.sel], [null, "New words", "half a", null]);

  await editing(); // And with the comment gone too, neither is lost.
  const later = settled(await commentPanel(HUNK));
  assert.deepEqual([later.editing, later.draft, later.comment.value()], [null, "half a\n\nNew words", "half a\n\nNew words"]);
});

test("the box that stands in after a reload goes when the changes never load, and a comment waits in its box", async () => {
  const was = await commentPanel(HUNK); was.sel = { path: "src/a.js", a: 3, b: 4 }; typeIn(was.comment, "double it here");
  const now = await commentPanel(HUNK); now.loading = true; settled(now);
  assert.ok(now.wasTyping, "it's still waited for");
  now.wasTyping.left.at -= 60_000; settled(now);
  assert.deepEqual([now.wasTyping, now.draft], [null, "double it here"]);
});

test("with another checkout gone to while Changes loads, what was typed waits in the one it's for", async () => {
  const kept = { id: "c1", path: "src/a.js", side: "new", lines: "2–3", quote: ["const b = 3;"], marks: ["n2"], text: "Old words" };
  for (const editing of [false, true]) {
    const was = await commentPanel(HUNK); was.setPending([kept]); was.sel = { path: "src/a.js", a: 3, b: 4 };
    if (editing) { was.setDraft("half a"); was.editComment("c1", cx); }
    typeIn(was.comment, "double it here");

    const now = await commentPanel(HUNK); now.setPending([kept]); now.root = "C:/repos/web"; settled(now);
    assert.deepEqual([now.draft, now.sel, now.editing, now.pending(), now.wasTyping], ["", null, null, [], null]);
    now.root = "C:/repos/api"; now.restoreTyped();
    assert.deepEqual([now.pending()[0].text, now.draft], editing ? ["double it here", "half a"] : ["Old words", "double it here"]);
  }
});
