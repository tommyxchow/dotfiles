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
  // Wide enough for all of them; narrower, the branch and then the marks give way (tests below).
  const row = await spaceRow({ width: 400 });

  assert.equal(text(find(row, "where-s1")), "search-endpoint");
  assert.equal(style(find(row, "where-s1"), "text_ellipsis_start"), true, "branches sharing a long prefix keep the end that differs");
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
  // A short badge, so the name keeps its floor and only the widths decide.
  const badge = { pr: "#12 ✓", added: "+12", removed: "−2" };
  const at200 = await spaceRow({ width: 200, badge });
  const at190 = await spaceRow({ width: 190, badge });

  assert.equal(find(at200, "lines-s1"), null);
  assert.ok(find(at200, "ahead-s1"));
  assert.ok(find(at200, "badge-s1"));
  assert.equal(find(at190, "ahead-s1"), null);
  assert.ok(find(at190, "badge-s1"));
});

test("with ahead, behind, an approved PR and 4-digit line counts, the row drops ahead and behind so its name keeps a floor", async () => {
  // The report's row at 268px: everything kept left the name about 8px, so it showed nothing.
  const worst = { pr: "#12 approved ✓", added: "+1234", removed: "−567" };
  const narrow = await spaceRow({ width: 268, badge: worst });
  const wide = await spaceRow({ width: 340, badge: worst });

  assert.equal(find(narrow, "ahead-s1"), null);
  assert.equal(find(narrow, "behind-s1"), null);
  assert.ok(find(narrow, "badge-s1"), "the badge says more, so it stays");
  assert.equal(text(find(narrow, "lines-s1")), "+1234−567");
  assert.ok(style(find(narrow, "name-s1"), "min_w") > 0, "the name never squeezes to nothing");
  assert.ok(find(wide, "ahead-s1"), "with room for the name, ahead and behind stay");
});

test("a branch squeezed under 40px beside the marks drops, rather than showing a stub like \"…ma\"", async () => {
  const worst = { pr: "#12 approved ✓", added: "+1234", removed: "−567" };
  const narrow = await spaceRow({ width: 268, badge: worst });
  const wide = await spaceRow({ width: 400, badge: worst });

  assert.equal(find(narrow, "where-s1"), null);
  assert.ok(find(narrow, "badge-s1"));
  assert.equal(text(find(wide, "where-s1")), "search-endpoint");
});

test("a long name's floor is 40px, and when even the counts leave less, they go too, but never the badge", async () => {
  const worst = { pr: "#1234 changes requested ✗", added: "+12345", removed: "−6789" };
  host.reset({
    spaces: [{ id: "s1", name: "a-forty-character-space-name-for-testing", folder: FOLDER, active: true, tabs: [] }],
    exec: checkout({ badge: worst }),
  });
  const { SpaceList } = await loadMod("tc-side/spaces.js");
  const { cx, settle } = context();
  const list = new SpaceList(cx, false);
  list.refreshGit([JSON.stringify([null, FOLDER])], cx);
  await settle();
  list.width = 268;

  const row = list.rows(theme(), false, host.state.spaces).find((r) => r.elementId === "space-s1");

  assert.equal(style(find(row, "name-s1"), "min_w"), 40);
  assert.equal(find(row, "lines-s1"), null);
  assert.ok(find(row, "badge-s1"));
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

// Right-clicks the first space row at `position`, with the pointer having crossed the
// Spaces part, as GPUI reports both boxes in window px; returns the popup Herdr was asked for.
async function rightClickRow({ part, row, position, narrow = false, gitAnswered = true }) {
  host.reset({ spaces: [{ id: "s1", name: "web-dashboard", folder: FOLDER, active: true, tabs: [] }], exec: checkout() });
  const { SpaceList } = await loadMod("tc-side/spaces.js");
  const { cx, settle } = context();
  const list = new SpaceList(cx, false);
  if (gitAnswered) list.refreshGit([JSON.stringify([null, FOLDER])], cx);
  await settle();
  list.width = part.width;
  list.area = part;
  const cell = list.rows(theme(), narrow, host.state.spaces).map((r) => find(r, "space-s1")).find(Boolean);
  cell.handlers.on_mouse_down({ position, bounds: row });
  return host.ran.findLast(([command]) => command === "openOverlay")[1];
}

test("a space's menu opens 4px under its row, shifted left as far as it takes to stay inside the sidebar", async () => {
  // The 268px sidebar as the test window measured it: the row is x 8 to 260, y 77 to 107.
  const menu = await rightClickRow({ part: { x: 0, y: 40, width: 268, height: 640 }, row: { x: 8, y: 77, width: 252, height: 30 }, position: { x: 230, y: 91 } });

  assert.deepEqual(menu.at, { x: 44, y: 111 }, "a 216px menu ending at 260, the rows' right edge, with the row's name still showing");
});

test("in a wide sidebar, a space's menu starts under the pointer", async () => {
  const menu = await rightClickRow({ part: { x: 0, y: 40, width: 480, height: 640 }, row: { x: 8, y: 77, width: 464, height: 30 }, position: { x: 60, y: 91 } });

  assert.deepEqual(menu.at, { x: 60, y: 111 });
});

test("a space's menu from a row near the bottom of the Spaces part opens above the row, not over the Agents part", async () => {
  // The part ends at 680. A checkout's menu has five rows, 176px as the test window measured
  // it, which under a row ending at 640 would run past that.
  const menu = await rightClickRow({ part: { x: 0, y: 40, width: 268, height: 640 }, row: { x: 8, y: 610, width: 252, height: 30 }, position: { x: 100, y: 620 } });

  assert.deepEqual(menu.at, { x: 44, y: 430 }, "its bottom 4px above the row's top");
});

test("before git has answered for a space, its menu flips by the tallest the menu can be, so it never covers the row", async () => {
  // Herdr's menu asks git itself and may show six rows (207px) while this list knows nothing yet.
  const menu = await rightClickRow({ gitAnswered: false, part: { x: 0, y: 40, width: 268, height: 640 }, row: { x: 8, y: 610, width: 252, height: 30 }, position: { x: 100, y: 620 } });

  assert.deepEqual(menu.at, { x: 44, y: 399 });
});

test("on the rail, too narrow for it, a space's menu opens beside the rail, level with the cell", async () => {
  const menu = await rightClickRow({ narrow: true, part: { x: 0, y: 40, width: 44, height: 640 }, row: { x: 6, y: 75, width: 32, height: 26 }, position: { x: 22, y: 88 } });

  assert.deepEqual(menu.at, { x: 48, y: 75 }, "4px past the rail's edge, not over its cells");
});

test("a space's menu opened before Herdr reports the row's box opens where Herdr puts it, at the pointer", async () => {
  const menu = await rightClickRow({ part: { x: 0, y: 40, width: 268, height: 640 }, row: undefined, position: { x: 230, y: 91 } });

  assert.equal("at" in menu, false);
});
