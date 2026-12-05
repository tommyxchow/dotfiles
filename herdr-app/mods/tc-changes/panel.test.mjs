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
