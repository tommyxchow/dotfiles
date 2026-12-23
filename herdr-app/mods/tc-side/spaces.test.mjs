import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, icons, kids, style, text, theme, focus_handle } from "../../test/fake-host.mjs";
import { div } from "../../test/fake-modules/gpui-kit.mjs";
const { SHADE } = await loadMod("../shared/open-menu.js"), { setStill } = await import("../../shared/motion.js");
const { textPx } = await loadMod("../shared/lines.js"), { TEXT } = await loadMod("../shared/look.js");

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

async function spaceRow({ width = 268, badge, name = "api" } = {}) {
  host.reset({
    spaces: [{ id: "s1", name, folder: FOLDER, active: true, tabs: [] }],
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
  assert.ok(!find(await spaceRow({ width: 420 }), "where-s1").tip, "it's all there already");
  assert.equal(find(await spaceRow({ width: 380 }), "where-s1").tip, "search-endpoint", "and cut, resting on it says it whole");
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
  assert.equal(badgeTip("#12 rereview ✓"), "Pull request #12: waiting on re-review, CI passed");
  assert.equal(badgeColor(t, "#12 rereview ✓"), badgeColor(t, "#12 open ✓"));
  assert.equal(badgeColor(t, "CI ⊘"), badgeColor(t, "CI ✗"));
  assert.notEqual(badgeColor(t, "CI ⊘"), badgeColor(t, "CI ✓"));
  assert.deepEqual([badgeTip("CI –"), badgeColor(t, "CI –")], ["Default branch: GitHub had no machine for CI", badgeColor(t, "CI ✓")], "and one with no machine isn't trouble");
  assert.equal(badgeColor(t, "#12 open ◌"), t.working_words, "checks still running");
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

  assert.equal(style(find(row, "badge-s1"), "text_color"), theme().error);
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

test("a space's name has all the room its letters need before its branch gets any", async () => {
  const name = "Checkout and invoices, spring", long = async (width) => { const row = await spaceRow({ width, name, badge: { pr: "#12" } }); return [style(find(row, "name-s1"), "max_w"), Boolean(find(row, "where-s1")), Boolean(find(row, "badge-s1"))]; };
  assert.ok(textPx(name, TEXT) > 150);
  assert.deepEqual(await long(480), [undefined, true, true]);
  assert.deepEqual(await long(320), [undefined, false, true], "a stub of a branch would take letters from the name");
});

// Right-clicks the first space row at `position`, with the pointer having crossed the
// Spaces part, as GPUI reports both boxes in window px; returns the popup Herdr was asked for.
async function rightClickRow({ part, row, position, narrow = false, gitAnswered = true }) {
  // Folded, the only one there is isn't drawn.
  host.reset({ spaces: [{ id: "s1", name: "web-dashboard", folder: FOLDER, active: true, tabs: [] }, ...(narrow ? [{ id: "s2", name: "docs", folder: `${FOLDER}-2`, active: false, tabs: [] }] : [])], exec: checkout() });
  const { SpaceList } = await loadMod("tc-side/spaces.js");
  const { cx, settle } = context();
  const list = new SpaceList(cx, false);
  if (narrow) list.shown.add("s2");
  if (gitAnswered) list.refreshGit([JSON.stringify([null, FOLDER])], cx);
  await settle();
  list.width = part.width;
  list.area = part;
  const cell = list.rows(theme(), narrow, host.state.spaces).map((r) => find(r, "space-s1")).find(Boolean);
  cell.handlers.on_mouse_down({ position, bounds: row });
  // Where the menu itself lands, inside the room for its shadow.
  const spec = host.ran.findLast(([command]) => command === "openOverlay")[1], shade = SHADE * (host.state.settings.zoom ?? 1);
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

  assert.deepEqual(menu.at, { x: 44, y: 417 }, "its bottom 4px above the row's top");
});

test("before git has answered for a space, its menu flips by the tallest the menu can be, so it never covers the row", async () => {
  // The menu asks git itself and may show seven rows (217px) while this list knows nothing yet.
  const menu = await rightClickRow({ gitAnswered: false, part: { x: 0, y: 40, width: 268, height: 640 }, row: { x: 8, y: 610, width: 252, height: 30 }, position: { x: 100, y: 620 } });

  assert.deepEqual(menu.at, { x: 44, y: 389 });
});

test("on the rail, too narrow for it, a space's menu opens beside the rail, level with the cell", async () => {
  const menu = await rightClickRow({ narrow: true, part: { x: 0, y: 40, width: 44, height: 640 }, row: { x: 6, y: 75, width: 32, height: 26 }, position: { x: 22, y: 88 } });

  assert.deepEqual(menu.at, { x: 48, y: 75 }, "4px past the rail's edge, not over its cells");
});

test("a space's menu opened before Herdr reports the row's box opens where Herdr puts it, at the pointer", async () => {
  const menu = await rightClickRow({ part: { x: 0, y: 40, width: 268, height: 640 }, row: undefined, position: { x: 230, y: 91 } });

  assert.equal("at" in menu, false);
});

// The Spaces part of a column `total` px high, with every row `row` px high once `lay` has measured them.
async function spacesPart({ spaces = 1, total = 900, row = 30, zoom = 1, fit, inbox = 48, folded = false } = {}) {
  const list = Array.from({ length: spaces }, (_, i) => ({ id: `s${i + 1}`, name: `space-${i + 1}`, folder: `${FOLDER}-${i}`, active: !i, tabs: [] }));
  host.reset({ props: { part: "spaces" }, settings: { zoom }, spaces: list, localStorage: { "spaces.folded": String(folded) }, shared: { layout: "tc", ...(fit && { [FIT]: fit }) } });
  const { default: SheetSide } = await loadMod("tc-side/main.js"), side = new SheetSide(), after = [];
  const cx = { focus_handle, told: 0, timer: { every() {}, after: (_ms, fn) => after.push(fn) }, spawn() {}, notify() {}, stop_propagation() {} };
  side.init({ part: "spaces" }, cx);
  side.told = () => { cx.told++; };
  Object.assign(side.split, { total, inbox, alone: false });
  for (const { id } of list) side.spaces.shown.add(id); // as it is once git answers
  const draw = () => side.render(cx), rows = () => findAll(draw(), (node) => node.elementId?.startsWith("space-fit-"));
  const lay = () => { for (const one of rows()) one.handlers.on_size_change({ width: 252, height: (row + (style(one, "pb") ?? 0)) * zoom }, cx); };
  const part = () => find(draw(), "sheet-spaces-part"), press = () => find(draw(), "section-spaces").handlers.on_click({}, cx);
  return { side, cx, draw, rows, lay, part, press, over: () => after.splice(0).forEach((fn) => fn(cx)), most: () => style(part(), "max_h") };
}
const FIT = JSON.stringify(["spaces.fit", "tc"]), saved = () => host.state.shared[FIT];

test("Spaces is as tall as its rows, up to where a drag left it, and the others hear of it", async () => {
  for (const zoom of [1, 1.5]) {
    const { side, lay, cx } = await spacesPart({ spaces: 3, zoom });
    lay();
    assert.equal(side.split.spaces, 38 + 3 * 30 + 6 + 1, "its heading, its rows, the space under them and the line");
    assert.equal(cx.told, 1);
    lay();
    assert.equal(cx.told, 1, "once for each height");
  }
  const { most, lay, rows } = await spacesPart({ spaces: 6, fit: { cap: 120, set: 120 } });
  lay();
  assert.equal(most(), 120);
  assert.equal(style(rows().at(-1), "pb"), 6, "cut, its last row has the space under it, so the list runs to the line");
  lay();
  assert.equal(style(rows().at(-1), "pb"), 6, "which isn't counted as the row's own");
});

test("folded, each space is its letter with one gap under them all, and the only one there is takes no room", async () => {
  for (const [spaces, tall] of [[1, 0], [2, 2 * 32 + 1 + 12], [11, 11 * 32 + 10 + 12]]) {
    const { side, draw, rows } = await spacesPart({ spaces });
    host.state.layout = { id: "root", children: [{ id: "sidebar", size: { px: 48 } }] };
    draw();
    for (const one of rows()) one.handlers.on_size_change({ width: 48, height: 32 + 1 }, { timer: { after() {} } }); // With the 1 under each, the last one too.
    if (spaces > 1) assert.equal(style(find(draw(), "sheet-spaces-part"), "pb"), 11, "which makes 12");
    assert.equal(find(draw(), "spaces-grip"), null, "no line to drag");
    assert.deepEqual([side.spacesTall(), rows().map(text).join("")], [tall, "S".repeat(spaces > 1 ? spaces : 0)], `${spaces}`);
  }
});

test("a ceiling of 90 saved by the part's old least height doesn't hold more spaces back", async () => {
  const { most } = await spacesPart({ fit: { cap: 90, set: 90 } });
  assert.equal(most(), 900 - 48 - 148);
});

test("in a short window Spaces stops where Inbox and Agents still have room, and never under its heading and a row", async () => {
  assert.equal(await spacesPart({ total: 406, fit: { cap: 501 } }).then((p) => p.most()), 210, "406 less Inbox's 48 and the 148 Agents keeps");
  assert.equal(await spacesPart({ total: 406, inbox: 300 }).then((p) => p.most()), 110, "148 for each, however much Inbox wants");
  assert.equal(await spacesPart({ total: 200 }).then((p) => p.most()), 63);
});

test("the line under Spaces drags it taller or shorter, saved once it's let go", async () => {
  const { draw, lay, most, cx, press, over } = await spacesPart({ spaces: 6, zoom: 2 }), grip = () => find(draw(), "spaces-grip");
  lay();
  const move = (y, pressed_button = "left") => find(draw(), "sheet-spaces-part").handlers.on_window_mouse_move({ position: { x: 0, y }, pressed_button }, cx);
  grip().handlers.on_mouse_down({ position: { x: 0, y: 500 } }, cx);
  move(400);
  assert.equal(most(), 225 - 50, "where the pointer is, in the layout's px");
  assert.equal(saved(), undefined, "saving draws every panel, so not on each step");
  move(-900);
  assert.equal(most(), 63, "never up to its heading, which would look folded");
  move(440);
  find(draw(), "sheet-spaces-part").handlers.on_window_mouse_up({}, cx);
  assert.deepEqual(saved(), { cap: 195 });
  move(100);
  assert.equal(most(), 195, "let go");
  press(); over();
  assert.equal(grip(), null, "folded there is nothing to give room to");
});

test("a click on the Spaces heading folds its rows, remembered, and a second one halfway turns it around", async () => {
  const { side, cx, draw, lay, press, over, rows } = await spacesPart({ spaces: 3 }), fold = () => find(draw(), "spaces-fold");
  lay();
  const below = side.split.below();
  assert.equal(fold(), null, "at rest its rows are the list's own, so it can scroll to one");
  press();
  assert.equal(style(fold(), "h"), 90, "from the height they have");
  assert.equal(find(draw(), "space-s1") !== null, true);
  press();
  assert.equal(style(fold(), "h"), 90);
  assert.equal(localStorage.getItem("spaces.folded"), "false");
  over();
  assert.deepEqual([fold(), rows().length], [null, 3]);
  press(); over();
  assert.equal(find(draw(), "space-s1"), null);
  assert.equal(text(find(draw(), "section-spaces")), "Spaces3");
  assert.ok(find(draw(), "sheet-new-space"), "a new space is still a click away");
  assert.equal(side.split.below(), below, "Agents takes its room, and Inbox holds still");
  press();
  assert.deepEqual([style(fold(), "h"), rows().length], [0, 3], "and opens from nothing");
});

test("an open Spaces list keeps its measured rows apart when one is added mid-list", async () => {
  const { side, lay, rows, draw, over } = await spacesPart({ spaces: 1 });
  lay();
  const first = rows().map((node) => node.elementId);
  host.state.spaces.unshift({ id: "s0", name: "web", folder: "C:/repos/web", active: false, tabs: [] });
  side.spaces.shown.add("s0");
  assert.deepEqual(rows().map(({ elementId }) => first.includes(elementId)), [false, true], "the one it had keeps its height, which Herdr wouldn't report again");
  lay();
  assert.equal(side.split.spaces, 38 + 60 + 6 + 1);
  host.state.spaces.shift(); draw(); over();
  assert.equal(side.split.spaces, 38 + 30 + 6 + 1, "and one that goes takes its height along, though no row says so");
});

test("Spaces that starts folded counts as tall as its rows will be, so opening it doesn't move its heading", async () => {
  const { side, draw, over } = await spacesPart({ spaces: 10, folded: true });
  draw(); over();
  assert.equal(side.split.spaces, 38 + 10 * 28 + 6 + 1);
});

test("a list in a block of its own, as an older layout has them, is as tall as that block", async () => {
  const { side, draw, most } = await spacesPart({ spaces: 10, total: 0 });
  side.split.alone = true;
  assert.deepEqual([most(), side.split.below()], [900, 900], "up to the window's height");
  assert.equal(find(draw(), "spaces-grip"), null, "with nothing beside it to give room to");
  assert.equal(kids(draw()).length, 1);
  assert.equal(draw().elementId, "sheet-alone", "in a box that fills it, past which it scrolls");
});

test("the lists in the sidebar's column draw again whenever Herdr draws the column", async () => {
  host.reset({ props: { part: "lists" }, shared: { layout: "tc" } });
  const { default: SheetSide } = await loadMod("tc-side/main.js"), told = [], after = [];
  const cx = { focus_handle, timer: { every() {}, after: (ms, fn) => { if (!ms) after.push(fn); } }, spawn() {}, notify: (view) => { if (view) told.push(view.elementId); }, new: (_View, { part }) => div().id(part) };
  const column = new SheetSide(); column.init(null, cx); column.render(cx);
  assert.deepEqual(told, [], "Herdr turns down a redraw asked for in the middle of one");
  for (const fn of after.splice(0)) fn(cx);
  assert.deepEqual(told, ["inbox", "spaces"], "it draws only the views it placed itself when something they show changes");
});

test("the three lists are one column, Inbox and Spaces each drawn alone, and all draw when its height changes", async () => {
  host.reset({ props: { part: "lists" }, settings: { zoom: 2 }, shared: { layout: "tc" } });
  const { default: SheetSide } = await loadMod("tc-side/main.js"), side = new SheetSide(), made = [], told = [];
  const cx = { focus_handle, timer: { every() {}, after() {} }, spawn() {}, notify: (view) => told.push(view ?? "all"), new: (_View, props) => { made.push(props); return div().id(props.part); } };
  side.init(null, cx);
  made.splice(0, made.length, ...made.filter(({ part }) => part)); // Not the unseen place the list scrolls to.
  assert.deepEqual(made.map(({ part }) => part), ["inbox", "spaces"]);
  const column = find(side.render(cx), "sheet-lists");
  for (const { part, split } of made) { assert.ok(find(column, part)); assert.equal(split, side.split); }
  assert.ok(find(column, "sheet-agents"), "and Agents is the column's own");
  column.handlers.on_size_change({ width: 700, height: 1800 }, cx);
  assert.deepEqual([side.split.total, told], [900, ["all"]]);
  // The pointer counts as on the lists anywhere in it, Spaces and the reviews too, since a row that leaves the Inbox moves them.
  column.handlers.on_hover(true, cx); assert.equal(side.split.still.here.size, 1);
  column.handlers.on_hover(false, cx); assert.equal(side.split.still.here.size, 0);
  column.handlers.on_mouse_move({}, cx); assert.equal(side.split.still.here.size, 1);
  side.split.narrow = true; column.handlers.on_mouse_move({}, cx); assert.equal(side.split.still.here.size, 0, "folded, only its card counts");
});

test("a machine whose agents stop with you says so with a drawn icon, as its other buttons are", async () => {
  const { side, draw, cx } = await spacesPart({ spaces: 1 });
  host.state.spaces.push({ id: "r1", name: "far", folder: "/srv/far", machine: "box", active: false, tabs: [] });
  host.state.machines = [{ name: "box", state: "connected", layout: "ready" }];
  side.spaces.machines = [{ name: "box", state: "connected", keeps_running_after_logout: false }]; side.spaces.shown.add("r1");
  const sign = find(draw(), "machine-logout-box");
  assert.deepEqual([icons(sign), text(sign)], [["triangle-alert.svg"], ""]);
  assert.deepEqual(icons(find(draw(), "machine-box")).slice(0, 3), ["server.svg", "triangle-alert.svg", "plus.svg"], "after the name, so its icon stays on the others' column");
  sign.handlers.on_click({}, cx);
  assert.equal(host.ran.at(-1)[1].mod, "machine-add");
});

test("a machine's heading folds its spaces, from the height they have, and turns its arrow", async () => {
  const { side, draw, lay, over, cx, rows } = await spacesPart({ spaces: 2 });
  host.state.spaces.push({ id: "r1", name: "far", folder: "/srv/far", machine: "box", active: false, tabs: [] });
  host.state.machines = [{ name: "box", state: "connected", layout: "ready" }];
  side.spaces.machines = host.state.machines; side.spaces.shown.add("r1");
  draw(); lay();
  const press = () => find(draw(), "machine-local").handlers.on_click({}, cx), fit = () => rows().map((row) => row.elementId)[0], heading = fit(), scrolled = [];
  assert.ok(find(draw(), "space-s1"));
  side.scroll.scroll_to_item = (at) => scrolled.push(at);
  press();
  assert.equal(style(find(draw(), "machine-under-local-fold"), "h"), 60);
  assert.equal(fit(), heading, "the heading stays the one it was, so its arrow turns");
  lay(); press();
  assert.equal(style(find(draw(), "machine-under-local-fold"), "h"), 60, "turned around halfway, still as tall as they are");
  // Its end moves by the space under a list that isn't cut, which it is again once the fold is over.
  let tall = 0; const resized = () => find(draw(), "sheet-spaces").handlers.on_size_change({ width: 252, height: ++tall }, cx);
  for (let i = 0; i < 2; i++) { press(); over(); resized(); over(); }
  assert.deepEqual(scrolled, [], "nobody asked to go to the active space");
  resized();
  assert.equal(scrolled.length, 1, "a window that got shorter does");
  find(draw(), "sheet-spaces").handlers.on_size_change({ width: 300, height: tall }, cx);
  assert.equal(scrolled.length, 1, "and one that only got wider, as at each step of a drag of its edge, doesn't");
  scrolled.length = 0;
  setStill(true);
  try { press(); assert.equal(find(draw(), "machine-under-local-fold"), null); resized(); press(); resized(); } finally { setStill(false); }
  assert.deepEqual(scrolled, [], "nor with motion off");
  press(); over();
  assert.deepEqual([find(draw(), "space-s1"), find(draw(), "machine-under-local-fold")], [null, null]);
  assert.ok(find(draw(), "space-r1"), "the other machine's stay");
  assert.ok(icons(find(draw(), "machine-local")).includes("chevron-right.svg"));
});
