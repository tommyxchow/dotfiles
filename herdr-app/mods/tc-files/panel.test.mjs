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
