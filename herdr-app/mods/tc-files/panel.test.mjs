import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, style, kids, find, findAll, text, theme } from "../../test/fake-host.mjs";
import { ROW, BAR } from "../../shared/look.js";

const cx = { timer: { every() {}, after() {} }, spawn() {}, notify() {}, stop_propagation() {}, focus_handle: () => ({}) };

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
  assert.equal(style(kids(root)[0], "h"), BAR - 1, "a bar without its line");
});

test("the Go to file box's text and count sit 14px in, where the rows start and their counts end", async () => {
  const root = await render({ bare: true }, { spaces: [{ id: "s1", name: "api", active: true, folder: "C:/repos/api" }] });
  const box = find(root, "quick-open");

  // 6px outside the box, its 1px border, then 7px: the list's 6px padding plus a row's 8px.
  assert.equal(style(box, "px"), 7);
  assert.equal(style(box, "border_1"), true);
});

test("opened as a tab of its own, the panel keeps a filled background", async () => {
  const root = await render({});

  assert.equal(style(root, "bg"), theme().background);
});

test("the Go to file box is there before git has answered, so the tree doesn't jump down when it does", async () => {
  const root = await render({ bare: true }, { spaces: [{ id: "s1", name: "api", active: true, folder: "C:/repos/api" }] });

  assert.ok(find(root, "quick-open"), "the box shows while the first folder loads");
});

test("a new copy of the panel shows the session chips it saw last time on its first frame", async () => {
  const root = await render({ bare: true }, {
    terminals: [{ address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api/src", name: "api", status: "working" }],
    localStorage: { roots: JSON.stringify([[JSON.stringify([null, "C:/repos/api/src"]), "C:/repos/api"]]) },
  });

  assert.ok(find(root, "session-t1"), "the api session's chip is drawn before git answers");
});

// Live agents, one per checkout under C:/repos, with each checkout already found.
function agentsIn(...sessions) {
  return {
    terminals: sessions.map(({ address, title, started, status = "idle" }) => ({ address, state: "live", report: {}, program: { key: "claude", name: "Claude Code" }, cwd: `C:/repos/${address}`, title, created_ms: started, status })),
    localStorage: { roots: JSON.stringify(sessions.map(({ address }) => [JSON.stringify([null, `C:/repos/${address}`]), `C:/repos/${address}`])) },
  };
}
const chipIds = (strip) => kids(strip).map((chip) => chip.elementId).filter(Boolean);

test("the session chips stay on one row that scrolls sideways, however many sessions run", async () => {
  const nine = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9"].map((address, i) => ({ address, title: `✳ Worker number ${i + 1} on a long task`, started: i }));
  const root = await render({ bare: true }, agentsIn(...nine));
  const strip = find(root, "session-strip");

  assert.equal(style(strip, "overflow_x_scroll"), true);
  assert.equal(style(strip, "flex_wrap"), undefined, "the row never wraps onto a second line");
  assert.equal(chipIds(strip).length, 10, "Follow focus and all nine chips sit in the one row");
  assert.ok(findAll(root, (node) => node.kind === "scrollbar" && node.arg === "session-strip").length, "a scrollbar lets a pointer reach chips past the edge");
});

test("a long session title is cut at 172px, and hovering its chip shows the whole name", async () => {
  const root = await render({ bare: true }, agentsIn({ address: "t2", title: "✳ Fix the sign-in redirect loop on Safari and Firefox", started: 1 }));
  const chip = find(root, "session-t2");

  assert.equal(style(chip, "max_w"), 172);
  assert.equal(chip.tip, "Fix the sign-in redirect loop on Safari and Firefox");
});

test("session chips shrink to a 72px floor before the strip scrolls, so three sessions fit a 368px panel uncut", async () => {
  host.reset({ props: { bare: true }, ...agentsIn(
    { address: "t1", title: "✳ Review the gamma check", started: 1 },
    { address: "t2", title: "✳ Port the sidebar", started: 2 },
    { address: "t3", title: "✳ Tidy the readme", started: 3 },
  ) });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.strip.scroll.width = 356;
  const root = panel.render(cx);
  for (const id of ["session-t1", "session-t2", "session-t3"]) {
    const chip = find(root, id);
    assert.deepEqual([style(chip, "flex_shrink"), style(chip, "min_w")], [1, 72], id);
  }
  assert.equal(style(find(root, "session-follow"), "flex_shrink"), undefined, "Follow focus keeps its whole label");
  assert.equal(style(find(root, "view-files"), "flex_shrink"), undefined, "the header's switches don't shrink");
});

test("when the chips wouldn't all fit at their floor, they keep their width and the strip scrolls", async () => {
  const eight = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8"].map((address, i) => ({ address, title: `✳ Worker ${i + 1}`, started: i }));
  host.reset({ props: { bare: true }, ...agentsIn(...eight) });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.strip.scroll.width = 356;
  const root = panel.render(cx);

  assert.equal(style(find(root, "session-t1"), "flex_shrink"), undefined, "a stub of every name reads worse than a few whole ones");
  assert.equal(style(find(root, "session-t1"), "max_w"), 172);
});

test("chips past an end show as a count in its solid band, naming them on hover and scrolling the nearest in on a click", async () => {
  const eight = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8"].map((address, i) => ({ address, title: `✳ Worker ${i + 1}`, started: i }));
  host.reset({ props: { bare: true }, ...agentsIn(...eight) });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  // Follow focus 96px, then 100px session chips 3px apart from x 105, in a 356px row scrolled
  // 320px: t1 to t3 reach into the left end's 53px fade (t3 draws from 321, before 373), t6
  // to t8 into the right's (t6 draws to 710, past 623), and t4 and t5 show whole.
  const strip = () => find(panel.render(cx), "session-strip");
  const scroll = style(strip(), "track_scroll");
  for (const chip of kids(strip()).filter((node) => node.elementId?.startsWith("session-t"))) chip.handlers.on_size_change({ width: 100, height: 24 }, cx);
  Object.assign(scroll, { x: 320, width: 356, contentWidth: 920 });
  assert.equal(panel.strip.fadesMoved(), true, "the timer sees the counts the last frame didn't draw");
  const root = panel.render(cx);
  const left = find(root, "session-more-left"), right = find(root, "session-more-right");

  assert.deepEqual([text(left), text(right)], ["+3", "+3"]);
  // An end with a count stays solid for 41px, so the last chip showing ends clear of "+3".
  const bands = findAll(root, (node) => node.kind === "paint_path").map((node) => node.arg.stops[0].position);
  assert.deepEqual(bands, [41 / 53, 41 / 53]);
  // A chip past an end keeps its width but draws nothing, its mark included, since a working
  // spinner paints over the fade.
  const slot = (id) => kids(find(root, id))[0];
  assert.equal(style(find(root, "session-t3"), "opacity"), 0);
  assert.equal(kids(slot("session-t8")).length, 0);
  assert.equal(style(slot("session-t8"), "w"), 14, "the slot keeps its width, so nothing moves");
  assert.equal(style(find(root, "session-t4"), "opacity"), undefined, "a chip in view draws");
  assert.equal(kids(slot("session-t4")).length, 1, "with its mark");
  assert.deepEqual([style(right, "top"), style(right, "h")], [4, ROW], "the count sits on the chips' line");
  assert.equal(right.tip, "Worker 6, Worker 7, Worker 8");
  right.handlers.on_click(null, cx);
  assert.equal(scroll.scrolledTo.at(-1), 7, "the click reveals Worker 6, the nearest past the right end");
  left.handlers.on_click(null, cx);
  assert.equal(scroll.scrolledTo.at(-1), 4, "and on the left, Worker 3");
});

test("a short session name keeps its own width as its floor, not 72px", async () => {
  host.reset({ props: { bare: true }, ...agentsIn({ address: "t1", title: "✳ hq", started: 1 }, { address: "t2", title: "✳ Port the sidebar", started: 2 }) });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.strip.scroll.width = 356;
  const root = panel.render(cx);

  // 20px padding, the 14px slot, a 6px gap and "hq" at about 7px a letter.
  assert.equal(style(find(root, "session-t1"), "min_w"), 55);
  assert.equal(style(find(root, "session-t2"), "min_w"), 72);
});

test("closing a session in the middle leaves each chip's width with its own session", async () => {
  const four = ["t1", "t2", "t3", "t4"].map((address, i) => ({ address, title: `✳ Worker ${i + 1}`, started: i }));
  host.reset({ props: { bare: true }, ...agentsIn(...four) });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  const root = panel.render(cx);
  [80, 90, 100, 110].forEach((width, i) => find(root, `session-t${i + 1}`).handlers.on_size_change({ width, height: 24 }, cx));

  host.state.terminals = host.state.terminals.filter((t) => t.address !== "t2");
  panel.render(cx);
  assert.deepEqual([...panel.strip.widths], [["t1", 80], ["t3", 100], ["t4", 110]]);
});

test("with every chip in view, no end shows a count", async () => {
  const root = await render({ bare: true }, agentsIn({ address: "t1", title: "✳ One", started: 1 }));
  assert.equal(find(root, "session-more-right"), null);
  assert.equal(find(root, "session-more-left"), null);
});

test("chips keep the order their sessions started in, not their names or addresses", async () => {
  const root = await render({ bare: true }, agentsIn(
    { address: "t5", title: "✳ Alpha", started: 1796515058000 },
    { address: "t2", title: "✳ Zeta", started: 1796515050000 },
    { address: "t9", title: "✳ Mid", started: 1796515054000, status: "working" },
  ));

  assert.deepEqual(chipIds(find(root, "session-strip")), ["session-follow", "session-t2", "session-t9", "session-t5"]);
});

test("picking a session scrolls its chip into view", async () => {
  host.reset({ props: { bare: true }, ...agentsIn(
    { address: "t1", title: "✳ First", started: 1 },
    { address: "t2", title: "✳ Second", started: 2 },
    { address: "t3", title: "✳ Third", started: 3 },
  ) });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);

  const strip = () => find(panel.render(cx), "session-strip");

  panel.pin("t2", cx);
  const scroll = style(strip(), "track_scroll");
  const revealed = kids(strip())[scroll.scrolledTo.at(-1)];
  assert.ok(find(revealed, "session-t2"));
  // A fade's width of room each side, so neither end's fade covers it, that takes no space.
  assert.deepEqual([style(revealed, "px"), style(revealed, "mx")], [53, -53]);

  // The first and last chips bring the row's end margin with them.
  panel.pin("t3", cx);
  strip();
  assert.equal(scroll.scrolledTo.at(-1), kids(strip()).length - 1, "the last session reveals the row's end");
  panel.pin(null, cx);
  strip();
  assert.equal(scroll.scrolledTo.at(-1), 0, "Follow focus reveals the row's start");
});

test("a picked chip is revealed again when the row narrows or a chip before it grows", async () => {
  host.reset({ props: { bare: true }, ...agentsIn(
    { address: "t1", title: "✳ First", started: 1 },
    { address: "t2", title: "✳ Second", started: 2 },
    { address: "t3", title: "✳ Third", started: 3 },
  ) });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.pin("t2", cx);
  const strip = find(panel.render(cx), "session-strip");
  const scroll = style(strip, "track_scroll");

  strip.handlers.on_size_change({ width: 200, height: 36 }, cx);
  assert.ok(find(kids(strip)[scroll.scrolledTo.at(-1)], "session-t2"), "the row narrowed");

  find(strip, "session-t1").handlers.on_size_change({ width: 120, height: 24 }, cx);
  assert.ok(find(kids(strip)[scroll.scrolledTo.at(-1)], "session-t2"), "t1 grew with a new title");
});

test("a session row scrolled partway fades both ends into the panel's background", async () => {
  const sessions = ["t1", "t2", "t3", "t4", "t5"].map((address, i) => ({ address, title: `✳ Worker number ${i + 1} on a long task`, started: i }));
  host.reset({ props: { bare: true }, ...agentsIn(...sessions) });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel.strip.scroll, { x: 90, width: 368, contentWidth: 700 });

  assert.equal(panel.strip.fadesMoved(), true, "the timer sees fades the last frame didn't draw");
  // Each fade is the box holding the gradient: where it sits, and how it shades.
  const fades = findAll(panel.render(cx), (node) => kids(node)[0]?.kind === "paint_path")
    .map((box) => ({ side: style(box, "left") === 0 ? "left" : style(box, "right") === 0 ? "right" : "?", width: style(box, "w"), top: style(box, "top"), bottom: style(box, "bottom"), angle: kids(box)[0].arg.angle, color: kids(box)[0].arg.stops[0].color }));

  assert.deepEqual(fades, [
    { side: "left", width: 40, top: 0, bottom: 0, angle: 90, color: theme().background },
    { side: "right", width: 40, top: 0, bottom: 0, angle: 270, color: theme().background },
  ]);
  // A chip cut before its name leaves its status mark in the outer 14px, inside the solid 24.
  assert.equal(findAll(panel.render(cx), (node) => node.kind === "paint_path")[0].arg.stops[0].position, 24 / 40);
  assert.equal(panel.strip.fadesMoved(), false, "and stops redrawing once they're drawn");
  Object.assign(panel.strip.scroll, { x: 332 });
  assert.equal(panel.strip.fadesMoved(), true, "scrolled to the end, the right fade has to go");
});

// A panel showing C:/repos/api's tree, as a finished refresh leaves it.
async function panelOnRepo(state = {}) {
  host.reset({ props: { bare: true }, ...state });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, isRepo: true, loading: false, context: { key: panel.key() } });
  return panel;
}

test("Go to file with no match says so in red inside the box, where search says \"No results\"", async () => {
  const panel = await panelOnRepo();
  panel.list = { context: panel.context, paths: ["src/mod1.js", "README.md"] };
  panel.quick = "zzzz";

  const box = find(panel.render(cx), "quick-open");
  const [, note] = kids(box);

  assert.equal(text(note), "No files match");
  assert.equal(style(note, "text_color"), theme().ansi1);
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

test("Search view keeps the eye's slot, so the folder name doesn't shift when the view changes", async () => {
  const panel = await panelOnRepo();
  const header = (root) => kids(root)[0];

  const files = kids(header(panel.render(cx)));
  panel.view = "search";
  const search = kids(header(panel.render(cx)));

  assert.equal(files.length, search.length);
  assert.equal(style(search.at(-1), "size"), ROW, "an empty slot where the eye was");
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
  const [folder, name] = kids(path);

  assert.equal(style(path, "overflow_hidden"), true, "nothing in the path draws past its cell");
  assert.equal(style(name, "flex_none"), undefined, "the name can shrink once the folder is gone");
  assert.equal(style(name, "min_w"), 0);
  assert.equal(style(folder, "flex_shrink"), 1000, "the folder gives way before the name");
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

  const [folder, name] = kids(find(panel.render(cx), "file-path"));

  assert.equal(style(name, "text_ellipsis_middle"), true);
  assert.equal(style(folder, "text_ellipsis_middle"), true, "deep folders that differ only in their last folder keep it");
  assert.equal(text(name), "very-long-component-name-for-the-check.test.tsx", "the whole name is drawn; the cut is layout's");
});

// Go to file's rows, drawn at a panel width: `hits` are the matched letters' positions in the path.
async function goToRow(path, hits, width) {
  const panel = await panelOnRepo();
  panel.width = width;
  return panel.matchRow({ path, hits }, 0, theme());
}
const at = (path, part) => [...part].map((_, i) => path.lastIndexOf(part) + i);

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
  assert.deepEqual(kids(find(panel.render(cx), "file-path")).map(text), ["apps/web/src/", "form.tsx"]);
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
  assert.equal(text(kids(find(panel.render(cx), "search-text"))[1]), "23+ results in 2 files");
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
  assert.equal(style(letter, "text_color"), theme().ansi3);
  assert.equal(style(row("app.js"), "pl"), 8, "with the list's 6px padding, 14px in");
  assert.equal(style(kids(row("old.js"))[0], "text_color"), theme().ansi1);
  assert.equal(kids(row("app.js")).length, 3, "letter, icon and name, with nothing at the right edge");
  assert.equal(text(kids(row("readme.md"))[0]), "", "an unchanged file keeps the slot empty, so names line up");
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

test("the preview wraps long lines by default, and the file header's wrap button turns it off for every panel", async () => {
  const panel = await previewPanel();
  const button = () => find(panel.render(cx), "wrap-lines");

  assert.equal(panel.code.options.soft_wrap, true, "a new preview starts wrapped");
  assert.equal(style(button(), "bg"), theme().selected);
  assert.equal(button().tip, "Wrapping long lines");

  button().handlers.on_click({}, cx);

  assert.equal(host.state.shared["tc.wrapLines"], false, "the setting Changes reads too");
  assert.equal(button().tip, "Wrap long lines");
  assert.equal(panel.code.options.soft_wrap, false, "the open preview stops wrapping on the draw a shared change brings");
});

test("with wrapping turned off in Changes, a preview opens unwrapped and follows when it's turned back on", async () => {
  const panel = await previewPanel({ shared: { "tc.wrapLines": false } });
  assert.equal(panel.code.options.soft_wrap, false);
  assert.equal(style(find(panel.render(cx), "wrap-lines"), "bg"), undefined);

  host.state.shared["tc.wrapLines"] = true;
  panel.render(cx);

  assert.equal(panel.code.options.soft_wrap, true, "the open preview wraps again on the next draw");
});
