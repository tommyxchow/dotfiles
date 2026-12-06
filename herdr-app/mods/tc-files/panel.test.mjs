import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, style, kids, find, findAll, text, theme } from "../../test/fake-host.mjs";

const cx = { timer: { every() {}, after() {} }, spawn() {}, notify() {}, stop_propagation() {}, focus_handle: () => ({}) };

async function render(props, state = {}) {
  host.reset({ props, ...state });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init(props, cx);
  return panel.render(undefined, cx);
}

test("inside the layout's sheet the panel is bare, under Herdr's 32px header", async () => {
  const root = await render({ bare: true });

  assert.equal(style(root, "bg"), undefined, "a bare panel draws no fill of its own");
  assert.equal(style(root, "border_1"), undefined, "a bare panel draws no border");
  assert.equal(style(kids(root)[0], "h"), 32);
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

test("a long session title is cut at 120px, and hovering its chip shows the whole name", async () => {
  const root = await render({ bare: true }, agentsIn({ address: "t2", title: "✳ Fix the sign-in redirect loop on Safari and Firefox", started: 1 }));
  const chip = find(root, "session-t2");

  assert.equal(style(chip, "max_w"), 120);
  assert.equal(chip.tip, "Fix the sign-in redirect loop on Safari and Firefox");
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
  assert.deepEqual([style(revealed, "px"), style(revealed, "mx")], [16, -16]);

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
    { side: "left", width: 16, top: 0, bottom: 0, angle: 90, color: theme().background },
    { side: "right", width: 16, top: 0, bottom: 0, angle: 270, color: theme().background },
  ]);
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
  assert.equal(style(search.at(-1), "size"), 24, "an empty 24px slot where the eye was");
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
