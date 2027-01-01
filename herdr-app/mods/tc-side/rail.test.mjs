// The folded sidebar's cells for the sections under its agents (rail.js, `cells` in sections.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, focus_handle, host, kids, loadMod, nested, style, text, theme } from "../../test/fake-host.mjs";
import { div } from "../../test/fake-modules/gpui-kit.mjs";
import "../../test/named-parts.mjs";

const { SECTION_ICONS } = await loadMod("tc-side/section-icons.js"),
  { PAGES } = await loadMod("../shared/pages.js"),
  { listOf } = await loadMod("../shared/strip-list.js"),
  { cardWide } = await loadMod("tc-side/parts.js");

const work = (key, state, id = `pr-${key}`) => ({
  id,
  name: `${key} work`,
  state,
  by: [],
  also: [],
  url: `https://x/${id}`,
});

// The part with these sections in it, each { id, name, rows }, as `groups` has them.
async function strip(groups, { storage = {}, part = "agents" } = {}) {
  host.reset({
    props: { part },
    sidebarWidth: 48,
    agents: [],
    terminals: [],
    spaces: [{ id: "s1", name: "app", tabs: [{ id: "t1", name: "1" }] }],
    localStorage: storage,
  });
  const cx = {
      new: (View, props) => nested(View, props, cx),
      focus_handle,
      timer: { every() {}, after() {} },
      spawn() {},
      notify() {},
      stop_propagation() {},
    },
    { default: SheetSide } = await loadMod("tc-side/main.js"),
    side = new SheetSide();
  side.init(host.state.props, cx);
  side.sections.groups = () => groups;
  const at = (id) => find(side.render(cx), id),
    point = (id) => {
      // Activity's list opens from its page's button, which is another panel's and has that list's own cards.
      if (id === "activity") {
        side.render(cx);
        const { cards, id: list } = listOf(id);
        cards.row(list, (el) => el).handlers.on_hover(true, cx);
      } else at(`row-rail-${id}`).handlers.on_hover(true, cx);
      side.rail.cards.warm = true;
      return at(`rail-${id}-beside`);
    };
  return { cx, side, at, point };
}
const icon = (node) => findAll(node, (n) => n.kind === "svg")[0],
  prs = { id: "prs", name: "Your PRs", says: "Not merged yet", rows: [work("a", "running"), work("b", "rereview")] },
  pushes = { id: "pushes", name: "Failed", rows: [work("c", "failed"), work("d", "failed")] },
  folder = { id: "folder", name: "Unpushed", rows: [work("e", "push")] };

test("the folded Agents change clears both digits of the working count", async () => {
  const { side } = await strip([]);
  host.state.shared["tc.changed"] = { agents: [{ key: "a", title: "Groups" }] };
  const rail = side.rail.render(theme(), { counts: { working: 28 } });
  const dot = find(rail, "changed-agents-rail");
  const corner = findAll(rail, (e) => kids(e).some((kid) => kid?.elementId === "changed-agents-rail-popover"))[0];
  const ring = kids(dot)[0];
  assert.ok(
    style(corner, "top") + style(ring, "top") + style(ring, "size") <=
      (style(find(rail, "count-working"), "h") - 14) / 2,
    "the ring ends above the digits",
  );
});

test("every sidebar section and work state has a folded form or a reason to leave it out", async () => {
  const { GROUPS, WORK_STATES } = await loadMod("../shared/work-states.js");
  const cells = ["cloud", "reviews", "prs", "pushes", "folder", "activity"],
    counts = ["wrong", "working", "waiting", "done", "idle", "shipped"];
  // Decided and Reads open in the Inbox. Spaces use letters, Agents use counts. Hills need the full width.
  // Change dots stay on the marks for Inbox, Spaces and Agents.
  const sections = [...cells, "inbox", "decided", "reads", "spaces", "agents", "hills"];
  assert.deepEqual(sections.sort(), Object.keys(SECTION_ICONS).sort());
  // The Inbox counts blocked agents once. Up next has no session to count.
  const states = new Set([...GROUPS, ...WORK_STATES.map(({ id }) => id)]);
  assert.deepEqual(new Set([...counts, "blocked", "next"]), states);
  const { side, at } = await strip([
    { id: "cloud", name: "Cloud", rows: [] },
    { id: "reviews", name: "To review", rows: [] },
    prs,
    pushes,
    folder,
  ]);
  side.sections.log.entries = [{ id: "a", kind: "shipped", title: "Work", at: Date.now() }];
  for (const id of cells) {
    if (id !== "activity") assert.equal(icon(at(`rail-${id}`)).arg, SECTION_ICONS[id], id);
    else {
      assert.equal(at("rail-activity"), null, "its page's button is the only clock");
      assert.ok(listOf(id));
      assert.equal(PAGES.find((page) => page.id === id).icon, SECTION_ICONS[id]);
    }
  }
  for (const id of states) {
    const rail = side.rail.render(theme(), { counts: { [id]: 2 } });
    if (counts.includes(id)) assert.equal(text(find(rail, `count-${id}`)), "2", id);
    else assert.equal(rail, null, id);
  }
});

test("the folded Activity list keeps its loading rows until the log arrives", async () => {
  const { point } = await strip([], { storage: { "activity.rows": "3" } });
  assert.ok(find(point("activity"), "activity-room"));
});

test("the open Activity list reserves a first row without squeezing folded counts for an unknown log", async () => {
  const { side, at } = await strip([]);
  assert.equal(at("row-rail-activity"), null);
  host.state.sidebarWidth = 430;
  assert.ok(style(at("activity-room"), "h") > 0);
  side.sections.log.ready = true;
  assert.equal(at("activity-room"), null);
});

test("sections below Agents have their rows on the first wide draw even when it runs short of time", async (t) => {
  const { side, cx } = await strip([prs], { part: "lists" });
  side.split.total = 1800;
  side.render(cx);
  host.state.sidebarWidth = 480;
  const due = [];
  cx.timer.after = (ms, fn) => due.push([ms, fn]);
  assert.ok(find(side.render(cx), "agents-opening"));
  for (const [ms, fn] of due.splice(0)) if (!ms) fn(cx);
  t.mock.getter(side.motion, "spent", () => 40);
  const wide = side.render(cx);
  for (const row of prs.rows) assert.ok(text(wide).includes(row.name), row.name);
});

test("even with every PR hidden the empty space still opens the restore menu", async () => {
  const { at, cx } = await strip([]);
  host.state.shared["tc.repos.hidden"] = ["shop"];
  const area = at("sheet-agents-part");
  area.handlers["on_mouse_down right"]({ position: { x: 20, y: 300 } }, cx);
  assert.equal(host.ran.at(-1)?.[1]?.props?.tab, "hidden");
});

test("each section has a cell with its heading's own icon, and a number only where it's worth a glance", async () => {
  const { at } = await strip([prs, pushes, folder]),
    cells = ["prs", "pushes", "folder"].map((id) => at(`count-${id}`));
  assert.deepEqual(
    cells.map((cell) => [icon(cell).arg, text(cell)]),
    [
      [SECTION_ICONS.prs, ""],
      [SECTION_ICONS.pushes, "2"],
      [SECTION_ICONS.folder, ""],
    ],
  );
  const [plain, red] = cells.map((cell) => style(icon(cell), "text_color"));
  assert.notEqual(plain, red);
  assert.equal((await strip([])).at("rail-prs"), null);
});

test("a pull request that failed says so on the strip, in place of how many there are", async () => {
  const { at } = await strip([{ ...prs, rows: [...prs.rows, work("f", "changes")] }]);
  assert.equal(text(at("count-prs")), "1");
});

test("pointing at one opens its rows under its heading, each with its own card, and another takes its place", async () => {
  const { side, cx, at, point } = await strip([prs, folder]);
  assert.equal(at("rail-prs-beside"), null, "nothing is built until it's pointed at");
  const card = point("prs");
  assert.match(text(card), /^Your PRs2.*a work.*b work/);
  assert.doesNotMatch(text(card), /Unpushed/);
  find(card, "row-work-pr-a").handlers.on_hover(true, cx);
  side.sections.cards.warm = true;
  assert.match(text(at("work-pr-a-inside")), /a work/);
  point("folder");
  assert.equal(side.sections.cards.on, null, "the row's card goes with its list");
  assert.match(text(at("rail-folder-beside")), /^Unpushed1/);
});

test("a press on one opens the sidebar at that section, open", async () => {
  const { side, cx, at } = await strip([prs, folder], { storage: { "folder.folded": "true" } });
  at("rail-folder").handlers.on_click({}, cx);
  assert.equal(side.sections.reveal, "folder");
  assert.equal(globalThis.localStorage.getItem("folder.folded"), "false");
  assert.equal(side.rail.cards.on, null);
});

test("the list gives way in a window with no room for it and the widest card beside it, and stays wide enough to read", () => {
  const was = globalThis.window,
    wide = (width) => {
      globalThis.window = { ...was, viewport_size: () => ({ width, height: 1000 }) };
      return cardWide();
    };
  try {
    const whole = wide(1920);
    assert.equal(wide(960), whole);
    const less = wide(800);
    assert.ok(less < whole && 48 + 8 + less + 8 + 400 <= 800 - 8, `${less}`);
    assert.ok(wide(500) >= 260);
  } finally {
    globalThis.window = was;
  }
});

test("in a window too short for every cell they stand right under each other, and scroll past that", async () => {
  const { side, at } = await strip([prs, pushes, folder]),
    room = (px) => {
      side.split.countsRoom = () => px;
      return style(at("rail-cells"), "max_h");
    };
  assert.equal(room(500), undefined);
  assert.equal(room(3 * 16 - 1), undefined, "they close up first");
  assert.equal(room(30), 30);
  assert.ok(at("rail-cells-bar"));
});

test("the agents' counts and the sections have room between them, the first thing to go in a short window", async () => {
  const { side } = await strip([]),
    { CELL, COUNT_CELL, GROUP, stacked } = await import("../../shared/folded.js"),
    draw = (counts, room = null) => {
      const el = side.rail.render(theme(), {
        counts,
        cells: [{ id: "prs", name: "Your PRs", icon: "prs.svg", count: 0 }],
        list: () => [],
        unfold() {},
        roomFor: () => room,
      });
      return [
        side.rail.tall,
        findAll(el, (n) => n.calls?.some(([call, px]) => call === "h" && px[0] === GROUP - 1)).length,
      ];
    };
  assert.deepEqual(draw({ working: 1 }), [stacked(2) + COUNT_CELL - CELL + GROUP, 1]);
  assert.deepEqual(draw({}), [stacked(1), 0]);
  assert.equal(draw({ working: 1 }, 31)[1], 0);
});

test("the cells stand closer where that keeps every space's letter in sight", async () => {
  const { side } = await strip([]),
    { split } = side;
  Object.assign(split, { narrow: true, total: 500, inbox: 33, spaces: 102 });
  assert.equal(split.countsRoom(400, 1, 300), 364);
  assert.equal(split.spacesMost(), 102, "all of them");
  assert.equal(split.countsRoom(460, 1, 420), 398);
  assert.equal(split.spacesMost(), 68, "and one of them where that isn't enough");
});

test("a right click on a row closes the list with its card, since its menu would open under them", async () => {
  const changed = { ...work("e", "lines", "lines-shop"), url: null, folder: "C:/repos/shop" },
    { side, cx, at, point } = await strip([{ ...folder, rows: [changed] }]);
  point("folder");
  at("row-work-lines-shop").handlers.on_hover(true, cx);
  at("work-lines-shop").handlers["on_mouse_down right"]({ position: { x: 90, y: 400 } }, cx);
  assert.equal(host.ran.filter(([name]) => name === "openOverlay").length, 1);
  assert.deepEqual([side.rail.cards.on, side.sections.cards.on, at("rail-folder-beside")], [null, null, null]);
});

test("a list's heading holds still over the rows that scroll", async () => {
  const { at, point } = await strip([pushes]);
  point("pushes");
  assert.ok(find(at("rail-pushes-beside"), "section-pushes"));
  assert.equal(find(at("rail-pushes-list"), "section-pushes"), null);
  assert.ok(find(at("rail-pushes-list"), "work-pr-c"));
});

test("a number is under its icon where the window has the room, and at its corner in the same cell where it hasn't", async () => {
  const { side } = await strip([]),
    draw = (room) =>
      side.rail.render(theme(), {
        counts: { working: 12 },
        cells: [{ id: "prs", name: "One", icon: "one.svg", count: 0 }],
        list: () => ({ top: div(), rows: [] }),
        unfold() {},
        roomFor: () => room,
      }),
    tall = (el, id) => style(find(el, `count-${id}`), "h");
  draw(null);
  const whole = side.rail.tall;
  for (const room of [null, whole]) assert.ok(tall(draw(room), "working") > tall(draw(room), "prs"));
  const close = draw(whole - 1);
  assert.equal(tall(close, "working"), tall(close, "prs"));
  assert.match(text(find(close, "count-working")), /12/);
});

test("an entry from the folded sidebar opens its row and dismisses the list", async () => {
  const { side, cx, point, at } = await strip([]);
  side.sections.log.entries = [
    { id: "a", kind: "shipped", title: "Work", more: "", links: [], report: "2026-12-19-a.md", at: Date.now() },
  ];
  const { tellDay } = await loadMod("../shared/day-rows.js");
  side.sections.log.made = await tellDay({ entries: side.sections.log.entries, asks: [] }, {}, cx, true);
  find(point("activity"), "row-activity-a").handlers.on_hover(true, cx);
  side.sections.cards.warm = true;
  at("card-a-report").handlers.on_click({}, cx);
  assert.deepEqual(host.ran.at(-1), ["tc-docs.activity=a", undefined]);
  assert.equal(at("rail-activity-beside"), null);
});

test("a page opened from Activity's heading takes the list with it", async () => {
  const { side, cx, point, at } = await strip([]);
  side.sections.log.entries = [{ id: "a", kind: "shipped", title: "Work", at: Date.now() }];
  point("activity");
  const all = find(at("rail-activity-beside"), "activity-all");
  assert.ok(all);
  all.handlers.on_click({ stop_propagation() {} }, cx);
  assert.deepEqual(host.ran.at(-1), ["tc-docs.activity=all", undefined]);
  assert.equal(at("rail-activity-beside"), null);
});

test("a press on Activity's page button takes its list down at once, whichever mouse button it was", async () => {
  const { pageColumn } = await loadMod("../shared/page-buttons.js");
  for (const button of ["left", "right"]) {
    const { side, cx, point } = await strip([]);
    side.sections.log.entries = [{ id: "a", kind: "shipped", title: "Work", at: Date.now() }];
    assert.ok(point("activity"));
    let drawn = 0;
    side.rail.cards.redraw = () => drawn++;
    const press = find(div().children(pageColumn(theme(), 40)), "page-activity").handlers[`on_mouse_down ${button}`];
    press({ position: { x: 20, y: 200 } }, cx);
    assert.equal(side.rail.cards.warm, false, button);
    assert.ok(drawn > 0, `${button}: the list is another panel's, so it has to be told`);
  }
});

test("everything in the strip answers as soon, the rings too, and still does once a list was open", async () => {
  const { PEEK_MS } = await loadMod("../shared/folded.js"),
    { side, cx, at, point } = await strip([prs]);
  at("rail-prs");
  assert.equal(side.motion.tipsAfter, PEEK_MS);
  point("prs");
  assert.equal(side.motion.tipsAfter, undefined, "in an open list a tooltip waits as it does anywhere");
  side.rail.cards.warm = false; // It closed by itself, which leaves the last one's name.
  at("rail-prs");
  assert.equal(side.motion.tipsAfter, PEEK_MS);
  const { Usage } = await loadMod("tc-side/usage-foot.js"),
    usage = new Usage(cx, () => {}),
    open = usage.cards.open;
  usage.draw(theme(), { narrow: true });
  assert.equal(usage.cards.open, PEEK_MS);
  host.state.sidebarWidth = 480;
  usage.draw(theme(), { narrow: false });
  assert.equal(usage.cards.open, open);
});
