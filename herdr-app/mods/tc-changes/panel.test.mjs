import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, style, kids, find, findAll, text, theme } from "../../test/fake-host.mjs";

const cx = { timer: { every() {}, after() {} }, spawn() {}, notify() {}, stop_propagation() {}, focus_handle: () => ({}) };

async function render(props, state = {}) {
  host.reset({ props, ...state });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init(props, cx);
  return panel.render(cx);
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

test("a new copy of the panel shows the session chips it saw last time on its first frame", async () => {
  const root = await render({ bare: true }, {
    terminals: [{ address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api/src", name: "api", status: "working" }],
    localStorage: { roots: JSON.stringify([[JSON.stringify([null, "C:/repos/api/src"]), "C:/repos/api"]]) },
  });

  assert.ok(find(root, "session-t1"), "the api session's chip is drawn before git answers");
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

test("a session chip falls back to its tc.agent label, then its title, before its folder's name", async () => {
  const roots = ["api", "web", "docs", "site"].map((repo) => [JSON.stringify([null, `C:/repos/${repo}`]), `C:/repos/${repo}`]);
  const root = await render({ bare: true }, {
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

  assert.match(text(find(root, "session-t1")), /^[^A-Za-z]*hq$/);
  assert.match(text(find(root, "session-t2")), /Fix the nav flicker/);
  assert.match(text(find(root, "session-t3")), /docs/);
  assert.match(text(find(root, "session-t4")), /^[^O]*Fix the export$/);
  assert.match(text(find(root, "session-t5")), /^[^A-Za-z]*site$/);
});

// The fades a render drew, as { angle, color }: angle 180 fades the top edge, 0 the bottom.
const fadesIn = (root) => findAll(root, (node) => node.kind === "paint_path").map((node) => ({ angle: node.arg.angle, color: node.arg.stops[0].color }));

test("a file list with more above and below fades both edges into the panel's background", async () => {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.files = Array.from({ length: 40 }, (_, i) => ({ path: `file-${i}.txt`, status: "M", add: 1, del: 0 }));
  Object.assign(panel.fileScroll, { y: 120, viewport: 300, content: 1400 });

  assert.equal(panel.fadesMoved(), true, "the timer sees fades the last frame didn't draw");
  const root = panel.render(cx);

  assert.deepEqual(fadesIn(root), [{ angle: 180, color: theme().background }, { angle: 0, color: theme().background }]);
  assert.equal(panel.fadesMoved(), false, "and stops redrawing once they're drawn");
  Object.assign(panel.fileScroll, { y: 1100 });
  assert.equal(panel.fadesMoved(), true, "scrolled to the end, the bottom fade has to go");
});

test("the Plan view fades its bottom edge while more of the plan sits below", async () => {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.view = "plan";
  panel.plan = { on: true, path: "C:/Users/me/.claude/plans/fix-nav.md", text: "# Fix the nav\n\n- [ ] Step 1", loading: false, error: null };
  Object.assign(panel.planScroll, { y: 0, viewport: 300, content: 2000 });
  Object.assign(panel.fileScroll, { y: 0, viewport: 300, content: 300 });

  assert.equal(panel.fadesMoved(), true, "the timer reads the Plan view's handle while the plan shows");
  assert.deepEqual(fadesIn(panel.planView(theme())), [{ angle: 0, color: theme().background }]);
  assert.equal(panel.fadesMoved(), false);
});

// A diff line's number cells, the right-aligned ones between the comment bar and the code.
const numberCells = (line) => kids(line).filter((node) => style(node, "text_right"));

async function panelWithDiff(lines) {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.setLines(lines);
  return panel;
}

// At font size 14 a one-digit number column is 11px wide. Code starts after the 3px bar and
// a 7px gap, then each column and the 10px after it: 31px with one column, 52px with two.
test("a new file draws one number column, and its @@ text starts where its code does", async () => {
  const panel = await panelWithDiff(["@@ -0,0 +1,3 @@", "+one", "+two", "+three"]);

  const header = panel.diffRow(panel.rows[0], 0, theme(), 14, new Set());
  const line = panel.diffRow(panel.rows[1], 1, theme(), 14, new Set());

  assert.deepEqual(numberCells(line).map(text), ["1"], "only the new number, with no empty old column before it");
  assert.equal(style(header, "pl"), 31);
});

test("a deleted file draws one number column, with no empty new column between its numbers and code", async () => {
  const panel = await panelWithDiff(["@@ -1,2 +0,0 @@", "-gone 1", "-gone 2"]);

  const line = panel.diffRow(panel.rows[2], 2, theme(), 14, new Set());

  assert.deepEqual(numberCells(line).map(text), ["2"]);
  assert.equal(style(panel.diffRow(panel.rows[0], 0, theme(), 14, new Set()), "pl"), 31);
});

test("a changed file keeps its old and new number columns", async () => {
  const panel = await panelWithDiff(["@@ -1,2 +1,2 @@", " same", "-old", "+new"]);

  const added = panel.diffRow(panel.rows[3], 3, theme(), 14, new Set());

  assert.deepEqual(numberCells(added).map(text), ["", "2"], "an added line leaves its old column blank");
  assert.equal(style(panel.diffRow(panel.rows[0], 0, theme(), 14, new Set()), "pl"), 52);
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

test("the open file's place reads n/N between the previous and next file buttons", async () => {
  const panel = await panelShowing("src/notes.md", 368);

  const steps = find(panel.fileHeader(panel.files, theme()), "file-steps");

  assert.equal(text(steps), "‹3/27›");
});

test("with one file there is no place to show, only the two buttons", async () => {
  const panel = await panelShowing("src/notes.md", 368);
  panel.files = [{ path: "src/notes.md", status: "M", add: 1, del: 0 }];

  assert.equal(text(find(panel.fileHeader(panel.files, theme()), "file-steps")), "‹›");
});

test("a short folder shows whole beside the name once it fits, even in less room than a long one needs", async () => {
  const panel = await panelShowing("src/file-19.js", 410);

  assert.equal(text(find(panel.fileHeader(panel.files, theme()), "file-path")), "src/file-19.js");
});

test("a short folder of wide glyphs is measured as wide, so it drops rather than showing a cut glyph", async () => {
  const panel = await panelShowing("文档/file-19.js", 400);

  assert.equal(text(find(panel.fileHeader(panel.files, theme()), "file-path")), "file-19.js");
});

test("the place keeps the width of its longest value, thousands separators and all, so nothing beside it shifts", async () => {
  const panel = await panelShowing("src/notes.md", 368);
  panel.files = Array.from({ length: 1200 }, (_, i) => ({ path: `src/file-${i}.js`, status: "M", add: 1, del: 0 }));
  panel.open = "src/file-2.js";

  const [, place] = kids(find(panel.fileHeader(panel.files, theme()), "file-steps"));

  assert.equal(text(place), "3/1,200");
  // "1,200/1,200" is 11 characters at 11.5px, about 0.55em each: 70px.
  assert.equal(style(place, "min_w"), 70);
});

test("in the side panel a name too long for the header drops its folder, instead of drawing over the buttons", async () => {
  const panel = await panelShowing("src/components/pnpm-lock.yaml", 368);

  const pathCell = find(panel.fileHeader(panel.files, theme()), "file-path");
  const [name] = kids(pathCell);

  assert.equal(text(pathCell), "pnpm-lock.yaml", "no folder squeezed down beside the name");
  assert.equal(style(name, "flex_none"), undefined, "the name can shrink");
  assert.equal(style(name, "min_w"), 0, "all the way, with an ellipsis");
});

test("with room to spare, the file header shows the folder before the name", async () => {
  const panel = await panelShowing("src/components/pnpm-lock.yaml", 1000);

  const pathCell = find(panel.fileHeader(panel.files, theme()), "file-path");

  assert.equal(text(pathCell), "src/components/pnpm-lock.yaml");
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

test("a name longer than the header ever draws it still leaves its folder room in a wider tab", async () => {
  const panel = await panelShowing("docs/2026-12-04-herdr-final-check-and-followups.md", 600);

  const pathCell = find(panel.fileHeader(panel.files, theme()), "file-path");

  assert.equal(text(pathCell), "docs/2026-12-04-herdr-final-check-and-followups.md");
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
