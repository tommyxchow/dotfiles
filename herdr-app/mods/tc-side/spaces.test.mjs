import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, style, text, theme } from "../../test/fake-host.mjs";

// Runs each task a list spawns, so a test can wait for git and the badge script.
// The fake host answers at once, so a task still pending once the event loop turns
// is a folder watch waiting for a change, which never comes in a test.
function context() {
  const tasks = [];
  const cx = { timer: { every() {}, after() {} }, notify() {}, stop_propagation() {}, spawn: (fn) => tasks.push(fn(cx)) };
  const turn = () => new Promise((resolve) => setImmediate(resolve));
  return { cx, settle: async () => { while (tasks.length) await Promise.race([tasks.shift(), turn()]); } };
}

const FOLDER = "C:/repos/api";
// git's and the badge script's answers for a checkout on a feature branch, two
// commits ahead and one behind, with an approved PR and uncommitted lines.
function checkout({ badge = { pr: "#12 approved ✓", added: "+12", removed: "−2" } } = {}) {
  return async (command, args) => {
    if (command === "node") return { code: 0, stdout: JSON.stringify(badge), stderr: "" };
    const ask = args.join(" ");
    if (ask.includes("--show-toplevel")) return { code: 0, stdout: `${FOLDER}\n`, stderr: "" };
    if (ask.includes("--git-common-dir")) return { code: 0, stdout: `${FOLDER}/.git\n`, stderr: "" };
    if (ask.includes("symbolic-ref")) return { code: 0, stdout: "refs/heads/search-endpoint\n", stderr: "" };
    if (ask.includes("rev-list")) return { code: 0, stdout: "2\t1\n", stderr: "" };
    return { code: 1, stdout: "", stderr: "not in this test" };
  };
}

async function spaceRow({ width = 268, badge } = {}) {
  host.reset({
    spaces: [{ id: "s1", name: "api", folder: FOLDER, active: true, tabs: [] }],
    exec: checkout({ badge }),
  });
  const { SpaceList } = await loadMod("tc-side/spaces.js");
  const { cx, settle } = context();
  const list = new SpaceList(cx, false);
  list.refreshGit([JSON.stringify([null, FOLDER])], cx);
  await settle();
  list.width = width;
  return list.rows(theme(), false, host.state.spaces).find((row) => row.elementId === "space-s1");
}

test("a space row shows its branch, ahead and behind, PR badge and uncommitted lines, each explained on hover", async () => {
  const row = await spaceRow();

  assert.equal(text(find(row, "where-s1")), "search-endpoint");
  assert.equal(style(find(row, "where-s1"), "text_ellipsis_middle"), true, "branches sharing a long prefix keep their ends");
  assert.equal(find(row, "ahead-s1").tip, "2 commits ahead of upstream: push to share");
  assert.equal(find(row, "behind-s1").tip, "1 commit behind upstream: pull to catch up");
  assert.equal(text(find(row, "badge-s1")), "#12 approved ✓");
  assert.equal(find(row, "badge-s1").tip, "Pull request #12: approved, CI passed");
  assert.equal(text(find(row, "lines-s1")), "+12−2");
  assert.equal(find(row, "lines-s1").tip, "Not committed yet: 12 added, 2 removed lines");
});

test("the row keeps Herdr's 30px height whether or not the badge has answered", async () => {
  const withBadge = await spaceRow();
  const withoutBadge = await spaceRow({ badge: { pr: null, added: "", removed: "" } });

  assert.equal(style(withBadge, "h"), 30);
  assert.equal(style(withoutBadge, "h"), 30);
  assert.equal(find(withoutBadge, "badge-s1"), null);
});

test("a narrow sidebar drops the line counts, then ahead and behind, but never the badge", async () => {
  const at200 = await spaceRow({ width: 200 });
  const at190 = await spaceRow({ width: 190 });

  assert.equal(find(at200, "lines-s1"), null);
  assert.ok(find(at200, "ahead-s1"));
  assert.ok(find(at200, "badge-s1"));
  assert.equal(find(at190, "ahead-s1"), null);
  assert.ok(find(at190, "badge-s1"));
});

test("a failed default-branch CI badge reads red and says so in words", async () => {
  const row = await spaceRow({ badge: { pr: "CI ✗", added: "", removed: "" } });

  assert.equal(style(find(row, "badge-s1"), "text_color"), theme().ansi1);
  assert.equal(find(row, "badge-s1").tip, "Default branch: CI failed");
});

test("a new copy of the list draws a row's tail from what git and the badge said last time, before they answer again", async () => {
  const key = JSON.stringify([null, FOLDER]);
  host.reset({
    spaces: [{ id: "s1", name: "api", folder: FOLDER, active: true, tabs: [] }],
    localStorage: {
      git: JSON.stringify({ [key]: { name: "api", branch: "search-endpoint", ahead: 0, behind: 0, repo: JSON.stringify([null, `${FOLDER}/.git`]), linked: false } }),
      badge: JSON.stringify({ [key]: { pr: "#12 approved ✓", added: "+12", removed: "−2" } }),
    },
  });
  const { SpaceList } = await loadMod("tc-side/spaces.js");
  const list = new SpaceList(context().cx, true);

  const row = list.rows(theme(), false, host.state.spaces).find((r) => r.elementId === "space-s1");

  assert.equal(text(find(row, "where-s1")), "search-endpoint");
  assert.equal(text(find(row, "badge-s1")), "#12 approved ✓");
});

test("a remembered place is still looked at again on the list's first check, even with the window in the background", async () => {
  const key = JSON.stringify([null, FOLDER]);
  host.reset({
    spaces: [{ id: "s1", name: "api", folder: FOLDER, active: true, tabs: [] }],
    window: { platform: "windows", visible: true, active: false },
    localStorage: { git: JSON.stringify({ [key]: { name: "api", branch: "main", ahead: 0, behind: 0, repo: JSON.stringify([null, `${FOLDER}/.git`]), linked: false } }) },
  });
  const { SpaceList } = await loadMod("tc-side/spaces.js");
  const list = new SpaceList(context().cx, true);

  const due = list.due(Date.now(), host.state.spaces, [], []);

  assert.ok(due.has(key), "the remembered answer is checked against git");
});

test("a long name is capped only when something follows it", async () => {
  const withTail = await spaceRow();
  host.reset({ spaces: [{ id: "s2", name: "A space with a really long name for tests", folder: "C:/notes", active: false, tabs: [] }] });
  const { SpaceList } = await loadMod("tc-side/spaces.js");
  const alone = new SpaceList(context().cx, false).rows(theme(), false, host.state.spaces).find((r) => r.elementId === "space-s2");

  assert.equal(style(find(withTail, "name-s1"), "max_w"), 150);
  assert.equal(style(find(alone, "name-s2"), "max_w"), undefined);
});
