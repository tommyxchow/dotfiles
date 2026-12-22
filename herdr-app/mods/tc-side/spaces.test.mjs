import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, kids, style, text, theme, focus_handle } from "../../test/fake-host.mjs";
import { tcLayout } from "../../make-layout.mjs";
import { main } from "../../test/herdr-layout.mjs";

// Runs each task a list spawns, so a test can wait for git and the badge script.
// The fake host answers at once, so a task still pending once the event loop turns
// is a folder watch waiting for a change, which never comes in a test.
function context() {
  const tasks = [];
  const cx = { focus_handle, timer: { every() {}, after() {} }, notify() {}, stop_propagation() {}, spawn: (fn) => tasks.push(fn(cx)) };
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
  assert.equal(find(row, "ahead-s1").tip, "2 commits to push");
  assert.equal(find(row, "behind-s1").tip, "1 commit to pull");
  assert.equal(text(find(row, "badge-s1")), "#12 approved ✓");
  assert.equal(find(row, "badge-s1").tip, "Pull request #12: approved, CI passed");
  assert.equal(text(find(row, "lines-s1")), "+12−2");
  assert.equal(find(row, "lines-s1").tip, "Not committed yet");
  const many = await spaceRow({ width: 400, badge: { added: "+12K", removed: "−2", lines: [12345, 2] } });
  assert.equal(find(many, "lines-s1").tip, "Not committed yet: +12,345 −2", "and in full where the row has them short");
});

test("a cancelled check says so on hover, in the color of one to act on", async () => {
  const { badgeColor, badgeTip } = await loadMod("tc-side/tc.js"), t = theme();
  assert.deepEqual([badgeTip("#12 open ⊘"), badgeTip("CI ⊘").endsWith("CI cancelled")], ["Pull request #12: open, CI cancelled", true]);
  assert.equal(badgeColor(t, "CI ⊘"), badgeColor(t, "CI ✗"));
  assert.notEqual(badgeColor(t, "CI ⊘"), badgeColor(t, "CI ✓"));
  assert.equal(badgeColor(t, "#12 open ◌"), t.ansi11, "checks still running");
});

test("the row keeps its height whether or not the badge has answered", async () => {
  const withBadge = await spaceRow();
  const withoutBadge = await spaceRow({ badge: { pr: null, added: "", removed: "" } });

  assert.equal(style(withBadge, "h"), 28);
  assert.equal(style(withoutBadge, "h"), 28);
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
  // Everything kept would leave the name nothing to show. Narrower still, the line counts go too.
  const worst = { pr: "#12 approved ✓", added: "+1234", removed: "−567" };
  const narrow = await spaceRow({ width: 300, badge: worst });
  const wide = await spaceRow({ width: 400, badge: worst });

  assert.equal(find(narrow, "ahead-s1"), null);
  assert.equal(find(narrow, "behind-s1"), null);
  assert.ok(find(narrow, "badge-s1"), "the badge says more, so it stays");
  assert.equal(text(find(narrow, "lines-s1")), "+1234−567");
  assert.ok(style(find(narrow, "name-s1"), "min_w") > 0, "the name never squeezes to nothing");
  assert.ok(find(wide, "ahead-s1"), "with room for the name, ahead and behind stay");
});

test("a branch squeezed under 40px beside the marks drops, rather than showing a stub like \"…ma\"", async () => {
  const worst = { pr: "#12 approved ✓", added: "+1234", removed: "−567" };
  const narrow = await spaceRow({ width: 300, badge: worst });
  const wide = await spaceRow({ width: 460, badge: worst });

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

test("a commit in a repo with twelve spaces runs three badge scripts at a time, and every space still gets its badge", async () => {
  const folders = Array.from({ length: 12 }, (_, i) => `C:/repos/api-${i}`), answer = checkout();
  const waiting = [];
  let running = 0, most = 0;
  host.reset({
    spaces: folders.map((folder, i) => ({ id: `s${i}`, name: `api-${i}`, folder, tabs: [] })),
    exec: async (command, args) => {
      if (command !== "node") return answer(command, args);
      most = Math.max(most, ++running);
      await new Promise((resolve) => waiting.push(resolve));
      running--;
      // One that can't run gives its place to the next as well.
      if (args[1] === folders[0]) throw new Error("no such folder");
      return answer(command, args);
    },
  });
  const { SpaceList } = await loadMod("tc-side/spaces.js");
  const { cx, settle } = context();
  const list = new SpaceList(cx, false), keys = folders.map((folder) => JSON.stringify([null, folder]));
  list.refreshGit(keys, cx);
  await settle();
  assert.equal(keys.filter((key) => list.git[key]).length, 12, "the branches don't wait for the badges");
  for (let turns = 0; waiting.length && turns < 50; turns++) {
    waiting.shift()();
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(most, 3);
  assert.deepEqual(keys.filter((key) => !list.badge[key]), keys.slice(0, 1));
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
  // Where the menu itself lands, inside the room for its shadow.
  const spec = host.ran.findLast(([command]) => command === "openOverlay")[1], shade = 12 * (host.state.settings.zoom ?? 1);
  return { ...spec, ...(spec.at && { at: { x: spec.at.x + shade, y: spec.at.y + shade } }) };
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
  // The part ends at 680. A checkout's menu has five rows, 161px, which under a row ending at 640
  // would run past that.
  const menu = await rightClickRow({ part: { x: 0, y: 40, width: 268, height: 640 }, row: { x: 8, y: 610, width: 252, height: 30 }, position: { x: 100, y: 620 } });

  assert.deepEqual(menu.at, { x: 44, y: 445 }, "its bottom 4px above the row's top");
});

test("before git has answered for a space, its menu flips by the tallest the menu can be, so it never covers the row", async () => {
  // The menu asks git itself and may show six rows (189px) while this list knows nothing yet.
  const menu = await rightClickRow({ gitAnswered: false, part: { x: 0, y: 40, width: 268, height: 640 }, row: { x: 8, y: 610, width: 252, height: 30 }, position: { x: 100, y: 620 } });

  assert.deepEqual(menu.at, { x: 44, y: 417 });
});

test("on the rail, too narrow for it, a space's menu opens beside the rail, level with the cell", async () => {
  const menu = await rightClickRow({ narrow: true, part: { x: 0, y: 40, width: 44, height: 640 }, row: { x: 6, y: 75, width: 32, height: 26 }, position: { x: 22, y: 88 } });

  assert.deepEqual(menu.at, { x: 48, y: 75 }, "4px past the rail's edge, not over its cells");
});

test("a space's menu opened before Herdr reports the row's box opens where Herdr puts it, at the pointer", async () => {
  const menu = await rightClickRow({ part: { x: 0, y: 40, width: 268, height: 640 }, row: undefined, position: { x: 230, y: 91 } });

  assert.equal("at" in menu, false);
});

test("Spaces fits its rows under the ceiling a drag set, and a height it didn't give is read as a drag", async () => {
  const { fitSpaces } = await loadMod("tc-side/sidebar.js");

  // The layout's 1:1 split at 1080 gives Spaces 501px for four rows that need 168.
  assert.deepEqual(fitSpaces(501, 168, undefined), { px: 168, save: { cap: 501, set: 168 } });
  // A fifth space joins: it grows to fit, under the 501px ceiling.
  assert.deepEqual(fitSpaces(168, 198, { cap: 501, set: 168 }), { px: 198, save: { cap: 501, set: 198 } });
  // Dragged down to 120: that is the ceiling now, so the list scrolls and nothing moves.
  assert.deepEqual(fitSpaces(120, 198, { cap: 501, set: 198 }), { px: null, save: { cap: 120, set: 120 } });
  // Dragged past the rows: it stops at them.
  assert.deepEqual(fitSpaces(400, 198, { cap: 120, set: 120 }), { px: 198, save: { cap: 400, set: 198 } });
  // Already the right height, within a pixel: left alone.
  assert.equal(fitSpaces(198.5, 198, { cap: 400, set: 198 }).px, null);
});

test("a ceiling of 90 saved by the part's old least height doesn't hold more spaces back", async () => {
  const { fitSpaces } = await loadMod("tc-side/sidebar.js");

  const one = fitSpaces(90, 65, { cap: 90, set: 90 });
  assert.equal(one.px, 65);
  assert.equal(fitSpaces(65, 93, one.save).px, 93, "a second space gets its whole row");
});

test("in a short window Spaces stops where Agents still has room for an agent, and takes its rows' height back in a taller one", async () => {
  const { side, root } = await sidebarPart("spaces", { view: 364, content: 364 });
  const parts = [{ id: "sidebar-top", size: { px: 46 } }, { id: "pages", size: { px: 36 } }, { id: "inbox", size: { px: 48 } }, { id: "hidden", hidden: true, size: { px: 500 } }, { id: "spaces", size: { px: 400 } }, { id: "agents", min: 90 }, { id: "sidebar-footer", size: { px: 32 } }];
  host.state.layout = { id: "root", children: [{ id: "sidebar", size: { px: 268 }, children: parts }] };
  host.state.shared[JSON.stringify(["spaces.fit", "tc"])] = { cap: 501, set: 400 };
  const real = globalThis.window, last = () => host.ran.filter(([command]) => command === "layout.resize").at(-1)?.[1].px;
  const at = (height, zoom, part) => { globalThis.window = { viewport_size: () => ({ width: 1920, height }) }; host.state.settings.zoom = zoom; side.scroll.viewport = part - 36; side.fitAsked = null; laidOut(side, root, part * zoom, 364 * zoom); };
  try {
    at(520, 1, 400);
    assert.equal(last(), 210, "520 less the other parts' 162 and the 148 Agents keeps");
    assert.deepEqual(fitState(), { cap: 501, set: 210 }, "which isn't a drag");
    at(1080, 1, 210);
    assert.equal(last(), 400);
    // Inbox wants more than its half: Spaces makes way for that half at once, however far Inbox has got.
    host.state.shared["tc.side.inbox.need"] = 300;
    for (const px of [48, 98, 148]) { parts[2].size.px = px; at(520, 1, 210); assert.equal(last(), 110, "520 less 114, and 148 each for Inbox and Agents"); }
    at(200, 1, 400);
    assert.equal(last(), 63, "never under its heading and a row");
  } finally { globalThis.window = real; }
});

test("folding the sidebar to the rail and back with one space leaves room for its row", async () => {
  const { fitSpaces } = await loadMod("tc-side/sidebar.js");
  const lists = (node) => (node.id === "sidebar-lists" ? node.children : (node.children ?? []).flatMap(lists));
  const { min } = lists(tcLayout(main(), "0.1.20")).find((part) => part.id === "spaces");
  let part = 501, saved;
  // As Herdr lays it out: never under the part's least height.
  const fitTo = (need) => { for (let i = 0; i < 3; i++) { const { px, save } = fitSpaces(part, need, saved); saved = save; if (px !== null) part = Math.max(min, px); } return part; };

  assert.equal(fitTo(65), 65, "the heading and one row");
  assert.equal(fitTo(63), 63, "the rail's heading and one cell");
  assert.equal(fitTo(65), 65);
});

function sidebarPart(part, { view, content, zoom = 1 }) {
  host.reset({ props: { part }, settings: { zoom }, spaces: [{ id: "s1", name: "api", folder: FOLDER, active: true, tabs: [] }], shared: { layout: "tc" } });
  return loadMod("tc-side/main.js").then(({ default: SheetSide }) => {
    const side = new SheetSide();
    const cx = { focus_handle, timer: { every() {} }, spawn() {}, notify() {}, stop_propagation() {} };
    side.init({ part }, cx);
    Object.assign(side.scroll, { viewport: view, content });
    return { side, cx, root: side.render(cx) };
  });
}

// Reports each space row's height through its measuring wrapper, then the part's, as GPUI does
// after layout, in window px; then runs the fit, as the sidebar's timer does.
function laidOut(side, root, partHeight, rowHeight) {
  for (const row of findAll(root, (node) => node.elementId?.startsWith("space-fit-"))) row.handlers.on_size_change({ width: 252, height: rowHeight });
  find(root, "sheet-spaces-part").handlers.on_size_change({ width: 268, height: partHeight });
  side.fitSpaces();
}
const fitState = () => host.state.shared[JSON.stringify(["spaces.fit", "tc"])];
const sideCx = { focus_handle, timer: { every() {} }, spawn() {}, notify() {}, stop_propagation() {} };

test("the Spaces part asks the layout for the height its rows need once it knows its own", async () => {
  // A 501px part with a 465px list viewport around one 30px row: the rows need 501 - 465 + 30.
  // The handle's content is the viewport's height, as GPUI's is for a short list.
  const { side, root } = await sidebarPart("spaces", { view: 465, content: 465 });
  laidOut(side, root, 501, 30);

  assert.deepEqual(host.ran.at(-1), ["layout.resize", { id: "spaces", px: 66 }]);
  assert.deepEqual(fitState(), { cap: 501, set: 66 });
});

test("the Spaces part doesn't read its old height as a drag while its resize is on the way", async () => {
  const { side, root } = await sidebarPart("spaces", { view: 465, content: 465 });
  laidOut(side, root, 501, 30);
  const asked = host.ran.length;

  side.fitSpaces();
  assert.equal(host.ran.length, asked, "no second resize from the stale 501px");
  assert.equal(fitState().cap, 501, "and the ceiling stays");
});

test("a drag while a resize is on the way is a drag: it sets the ceiling, and the rows still win", async () => {
  const { side, root } = await sidebarPart("spaces", { view: 465, content: 465 });
  laidOut(side, root, 501, 30);

  // Dragged to 300 before the 66px landed: past the rows, so it stops at them again.
  find(side.render(sideCx), "sheet-spaces-part").handlers.on_size_change({ width: 268, height: 300 });
  side.scroll.viewport = 264;
  side.fitSpaces();

  assert.equal(fitState().cap, 300);
  assert.deepEqual(host.ran.filter(([command]) => command === "layout.resize").length, 2, "asked for the rows' height again");
});

test("a row added mid-list makes every row report again, so no height lands under the wrong row", async () => {
  const { side, root } = await sidebarPart("spaces", { view: 465, content: 465 });
  laidOut(side, root, 501, 30);
  const first = findAll(root, (node) => node.elementId?.startsWith("space-fit-")).map((node) => node.elementId);

  host.state.spaces.unshift({ id: "s0", name: "web", folder: "C:/repos/web", active: false, tabs: [] });
  side.spaces.shown.add("s0"); // as it is once git answers, or after 1.5s
  const again = side.render(sideCx);
  const second = findAll(again, (node) => node.elementId?.startsWith("space-fit-")).map((node) => node.elementId);
  assert.equal(second.length, 2);
  assert.ok(second.every((id) => !first.includes(id)), "new measuring ids, so GPUI reports each row afresh");
  for (const row of findAll(again, (node) => node.elementId?.startsWith("space-fit-"))) row.handlers.on_size_change({ width: 252, height: 30 });
  find(again, "sheet-spaces-part").handlers.on_size_change({ width: 268, height: 66 });
  side.scroll.viewport = 30;
  side.fitSpaces();

  assert.deepEqual(host.ran.at(-1), ["layout.resize", { id: "spaces", px: 96 }], "66 - 30 + two 30px rows");
});

test("the last space holds the 6px above the divider, and Spaces folded to its heading keeps it on the part", async () => {
  const { side } = await sidebarPart("spaces", { view: 400, content: 400 });
  host.state.spaces.push({ id: "s2", name: "web", folder: "C:/repos/web", active: false, tabs: [] });
  side.spaces.shown.add("s2"); // as it is once git answers
  const held = () => { const root = side.render(sideCx); return [kids(find(root, "sheet-spaces")).map((row) => style(row, "pb")), style(find(root, "sheet-spaces-part"), "pb")]; };
  assert.deepEqual(held(), [[undefined, 6], undefined]);
  localStorage.setItem("spaces.folded", "true");
  assert.deepEqual(held(), [[], 6]);
});

test("a resize Herdr won't make, like one under the part's least height, isn't asked for again or read as a drag", async () => {
  // Herdr keeps the part at 80px; one 30px row wants 80 - 44 + 30 = 66.
  const { side, root } = await sidebarPart("spaces", { view: 44, content: 44 });
  laidOut(side, root, 80, 30);
  assert.deepEqual(host.ran.at(-1), ["layout.resize", { id: "spaces", px: 66 }]);
  const realNow = Date.now;
  try {
    // A second later the part is still 80px, and no size change came.
    Date.now = () => realNow() + 1500;
    const asked = host.ran.length;
    side.fitSpaces();
    side.fitSpaces();

    assert.equal(host.ran.length, asked, "no second ask for the 66px Herdr refused");
    assert.deepEqual(fitState(), { cap: 80, set: 80 }, "80px is the fit's own height, not a drag");
  } finally {
    Date.now = realNow;
  }
});

test("at 150% zoom the Spaces part converts GPUI's window px to the layout's", async () => {
  const { side, root } = await sidebarPart("spaces", { view: 310, content: 310, zoom: 1.5 });
  laidOut(side, root, 501, 45);

  // 334 - 310 + 30, in script px.
  assert.deepEqual(host.ran.at(-1), ["layout.resize", { id: "spaces", px: 54 }]);
});

test("a click on the Spaces heading folds its rows and gives their room back, remembered, and a drag meanwhile keeps the old ceiling", async () => {
  const { side, root, cx } = await sidebarPart("spaces", { view: 30, content: 30 });
  host.state.shared[JSON.stringify(["spaces.fit", "tc"])] = { cap: 300, set: 66 };
  laidOut(side, root, 66, 30);
  const click = () => find(side.render(cx), "section-spaces").handlers.on_click({}, cx), resized = () => host.ran.filter(([command]) => command === "layout.resize").map(([, { px }]) => px);
  assert.deepEqual(resized(), [], "it fits already");

  click();
  const folded = side.render(cx);
  assert.equal(find(folded, "space-s1"), null);
  assert.equal(text(find(folded, "section-spaces")), "Spaces1");
  assert.ok(find(folded, "sheet-new-space"), "a new space is still a click away");
  side.fitSpaces();
  assert.deepEqual(resized(), [36]);
  const size = (height) => { find(side.render(cx), "sheet-spaces-part").handlers.on_size_change({ width: 268, height }); side.scroll.viewport = height - 36; side.fitSpaces(); };
  size(36);
  size(120);
  assert.deepEqual(resized(), [36, 36], "a dragged one goes back to its heading");
  assert.equal(fitState().cap, 300);

  size(36);
  click();
  const open = side.render(cx);
  assert.ok(find(open, "space-s1"));
  laidOut(side, open, 36, 30);
  assert.equal(resized().at(-1), 66, "open again, it takes its rows' height");
  assert.equal(localStorage.getItem("spaces.folded"), "false");
});

test("a Spaces list that starts folded takes its rows' height once it opens", async () => {
  const { side, cx } = await sidebarPart("spaces", { view: 0, content: 0 });
  localStorage.setItem("spaces.folded", "true");
  host.state.shared[JSON.stringify(["spaces.fit", "tc"])] = { cap: 300, set: 36 };
  laidOut(side, side.render(cx), 36, 30);
  assert.deepEqual(host.ran.filter(([command]) => command === "layout.resize"), []);
  find(side.render(cx), "section-spaces").handlers.on_click({}, cx);
  laidOut(side, side.render(cx), 36, 30);
  assert.deepEqual(host.ran.at(-1), ["layout.resize", { id: "spaces", px: 66 }]);
});

test("an open Spaces list dragged up to its heading comes back to a row, and one folded before any height was saved opens whole", async () => {
  const fits = () => host.ran.filter(([command]) => command === "layout.resize").map(([, { px }]) => px);
  const { side, root } = await sidebarPart("spaces", { view: 0, content: 0 });
  host.state.shared[JSON.stringify(["spaces.fit", "tc"])] = { cap: 300, set: 66 };
  laidOut(side, root, 42, 30);
  assert.deepEqual([fits(), fitState().cap], [[63], 63]);

  const again = await sidebarPart("spaces", { view: 0, content: 0 });
  localStorage.setItem("spaces.folded", "true");
  laidOut(again.side, again.side.render(again.cx), 36, 30);
  find(again.side.render(again.cx), "section-spaces").handlers.on_click({}, again.cx);
  laidOut(again.side, again.side.render(again.cx), 36, 30);
  assert.deepEqual(fits(), [66]);
});
