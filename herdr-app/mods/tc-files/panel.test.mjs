import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, style, kids, find, text, theme } from "../../test/fake-host.mjs";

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

test("a file opened from the tree goes back to the tree, leaving Changes alone", async () => {
  const panel = await panelOnRepo();
  panel.show({ path: "src/a.js" }, cx);

  assert.equal(find(panel.render(cx), "file-back").tip, "Back to files");

  panel.goBack(cx);

  assert.equal(host.state.shared["tc-changes.back"], undefined);
  assert.deepEqual(host.ran, []);
});
