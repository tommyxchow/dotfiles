// The folded sidebar's ring, and its list with a button for each section (rail.js, `cells` in sections.js).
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
  const later = [],
    cx = {
      new: (View, props) => nested(View, props, cx),
      focus_handle,
      timer: { every() {}, after: (_ms, then) => later.push(then) },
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
        side.rail.cards.warm = true;
        return at("rail-activity-beside");
      }
      // The others are behind the agents' ring, each with its button at the top of the list that opens there.
      at("row-agents-counts").handlers.on_hover(true, cx);
      side.rail.cards.warm = true;
      if (id) at(`rail-${id}`).handlers.on_click({}, cx);
      return at("agents-counts-beside");
    };
  const wait = () => later.splice(0).forEach((then) => then(cx));
  return { cx, side, at, point, wait };
}
const icon = (node) => findAll(node, (n) => n.kind === "svg")[0],
  prs = { id: "prs", name: "Your PRs", says: "Not merged yet", rows: [work("a", "running"), work("b", "rereview")] },
  pushes = { id: "pushes", name: "Failed", rows: [work("c", "failed"), work("d", "failed")] },
  folder = { id: "folder", name: "Unpushed", rows: [work("e", "push")] };

test("the folded Agents change stands at the ring's corner, clear of both digits of the working count", async () => {
  const { side } = await strip([]);
  host.state.shared["tc.changed"] = { agents: [{ key: "a", title: "Groups" }] };
  const rail = side.rail.render(theme(), { counts: { working: 28 } }),
    dot = find(rail, "changed-agents-rail"),
    corner = findAll(rail, (e) => kids(e).some((kid) => kid?.elementId === "changed-agents-rail-popover"))[0],
    ring = kids(dot)[0];
  assert.equal(text(find(rail, "count-working")), "28");
  assert.ok(style(corner, "top") + style(ring, "top") + style(ring, "size") <= (32 - 12) / 2);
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
  const { side, at, point } = await strip([
    { id: "cloud", name: "Cloud", rows: [] },
    { id: "reviews", name: "To review", rows: [] },
    prs,
    pushes,
    folder,
  ]);
  side.sections.log.entries = [{ id: "a", kind: "shipped", title: "Work", at: Date.now() }];
  point();
  for (const id of cells) {
    if (id !== "activity") assert.equal(icon(at(`rail-${id}`)).arg, SECTION_ICONS[id], id);
    else {
      assert.equal(at("rail-activity"), null, "its page's button is the only clock");
      assert.ok(listOf(id));
      assert.equal(PAGES.find((page) => page.id === id).icon, SECTION_ICONS[id]);
    }
  }
  side.rail.cards.reset();
  for (const id of states) {
    const rail = side.rail.render(theme(), { counts: { [id]: 2 } });
    assert.ok(find(rail, "agents-ring"), `${id}: their list is one hover away`);
    // Only what goes on now has a number, and only what failed a dot.
    assert.equal(text(rail), ["working", "waiting"].includes(id) ? "2" : "", id);
    assert.equal(Boolean(find(rail, "agents-failed")), id === "wrong", id);
  }
  assert.equal(side.rail.render(theme(), { counts: {} }), null);
  assert.match(text(side.rail.render(theme(), { counts: { working: 3, waiting: 2 } })), /^3$/);
});

test("the folded Activity list keeps its loading rows until the log arrives", async () => {
  const { point } = await strip([], { storage: { "activity.rows": "3" } });
  assert.ok(find(point("activity"), "activity-room"));
});

test("the open Activity list reserves a first row without squeezing folded counts for an unknown log", async () => {
  const { side, at } = await strip([]);
  assert.equal(at("rail-activity"), null);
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

test("each section has a button in the list with its heading's own icon, and a number only where it's worth a glance", async () => {
  const { at, point } = await strip([prs, pushes, folder]);
  assert.equal(at("rail-prs"), null, "none of them is on the strip");
  point();
  const buttons = ["prs", "pushes", "folder"].map((id) => at(`rail-${id}`));
  assert.deepEqual(
    buttons.map((one) => [icon(one).arg, text(one)]),
    [
      [SECTION_ICONS.prs, ""],
      [SECTION_ICONS.pushes, "2"],
      [SECTION_ICONS.folder, ""],
    ],
  );
  const [plain, red] = buttons.map((one) => style(icon(one), "text_color"));
  assert.notEqual(plain, red);
  assert.ok(at("agents-failed"), "and what failed shows on the ring");
  assert.equal((await strip([])).at("agents-counts"), null);
  assert.equal((await strip([prs])).at("agents-failed"), null);
});

test("a pull request that failed says so on its button, in place of how many there are", async () => {
  const { at, point } = await strip([{ ...prs, rows: [...prs.rows, work("f", "changes")] }]);
  point();
  assert.equal(text(at("rail-prs")), "1");
});

test("the ring's list has every section under the agents, and a section's button goes to it without moving the list", async () => {
  const { side, cx, at, point, wait } = await strip([prs, folder]),
    { scroll } = side.rail.rows["agents-counts"];
  assert.equal(at("agents-counts-beside"), null, "nothing is built until it's pointed at");
  const card = point();
  assert.match(text(find(card, "section-prs")), /^Your PRs2/);
  assert.match(text(card), /Your PRs.*a work.*b work.*Unpushed1/);
  find(card, "row-work-pr-a").handlers.on_hover(true, cx);
  side.sections.cards.warm = true;
  assert.match(text(at("work-pr-a-inside")), /a work/);
  wait();
  point("prs");
  wait();
  // Herdr scrolls as little as it can, so from above it would stand at the list's foot.
  assert.deepEqual(scroll.scrolledTo, [2, 1], "to the end and back up to it, so its heading is at the top");
  assert.ok(at("row-work-pr-a"), "and the rest is still there, so no button moves");
  side.rail.cards.reset();
  point();
  const next = side.rail.rows["agents-counts"].scroll;
  assert.notEqual(next, scroll, "the next time it opens at the agents, with rows that were never scrolled");
  side.rail.cards.reset();
  point();
  assert.equal(side.rail.rows["agents-counts"].scroll, next, "and without a button pressed it stays where it was");
});

test("a list stays as the pointer crosses the strip's empty middle, and goes once it stops there", async () => {
  const { side, cx, at, point } = await strip([prs, folder]),
    { cards } = side.rail;
  let now = 0;
  const timers = [],
    until = (ms) => {
      for (let one; (one = timers.toSorted((a, b) => a.at - b.at)[0])?.at <= ms;) {
        timers.splice(timers.indexOf(one), 1);
        now = one.at;
        one.fn(cx);
      }
      now = ms;
    };
  cx.timer.after = (ms, fn) => timers.push({ at: now + ms, fn });
  point("prs");
  cards.up = true;
  at("row-agents-counts").handlers.on_hover(false, cx);
  at("rail-middle").handlers.on_hover(true, cx);
  let draws = 0;
  cx.notify = () => draws++;
  until(500);
  assert.ok(cards.warm, "longer than a list outlasts the pointer anywhere else");
  at("rail-middle").handlers.on_hover(false, cx);
  at("row-agents-counts").handlers.on_hover(true, cx);
  until(700);
  assert.ok(cards.warm);
  assert.equal(draws, 0, "and back on its cell nothing is drawn again");
  at("row-agents-counts").handlers.on_hover(false, cx);
  at("rail-middle").handlers.on_hover(true, cx);
  until(3000);
  assert.equal(cards.warm, false);
  at("rail-middle").handlers.on_hover(true, cx);
  assert.equal(cards.warm, false, "with nothing up it opens nothing");
});

test("a press on the ring opens the sidebar, at the section its list went to", async () => {
  const { side, cx, at, point } = await strip([prs, folder], { storage: { "folder.folded": "true" } });
  point("folder");
  at("agents-counts").handlers.on_click({}, cx);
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

test("every cell of the strip is as tall, and the blocks it's in add up to that", async () => {
  const { BETWEEN, CELL, FOOT_UNDER, GROUP, blocksTall, stacked } = await import("../../shared/folded.js"),
    { side, at } = await strip([prs], { part: "lists" });
  assert.equal(style(at("agents-counts"), "h"), CELL);
  assert.equal(side.inside[0].inbox.foldedNeed(), CELL + BETWEEN);
  assert.equal(blocksTall(true).pages, stacked(6) + GROUP);
  assert.equal(blocksTall(true)["sidebar-footer"], stacked(5) + FOOT_UNDER);
});

test("the spaces' letters scroll before they take the room of the number and the ring", async () => {
  const { side } = await strip([]),
    { split } = side;
  Object.assign(split, { narrow: true, total: 500, inbox: 33, counts: 50, spaces: 600 });
  assert.equal(split.spacesMost(), 500 - 33 - 50);
  split.total = 100;
  assert.equal(split.spacesMost(), 68, "and one of them is always there");
});

test("a right click on a row closes the list with its card, since its menu would open under them", async () => {
  const changed = { ...work("e", "lines", "lines-shop"), url: null, folder: "C:/repos/shop" },
    { side, cx, at, point } = await strip([{ ...folder, rows: [changed] }]);
  point("folder");
  at("row-work-lines-shop").handlers.on_hover(true, cx);
  at("work-lines-shop").handlers["on_mouse_down right"]({ position: { x: 90, y: 400 } }, cx);
  assert.equal(host.ran.filter(([name]) => name === "openOverlay").length, 1);
  assert.deepEqual([side.rail.cards.on, side.sections.cards.on, at("agents-counts-beside")], [null, null, null]);
});

test("a list's heading holds still over the rows that scroll", async () => {
  const { at, point } = await strip([pushes]);
  const card = point("pushes");
  assert.ok(find(card, "section-agents") && find(card, "rail-lists"));
  assert.equal(find(at("agents-counts-list"), "section-agents"), null);
  assert.ok(find(at("agents-counts-list"), "section-pushes"));
  assert.ok(find(at("agents-counts-list"), "work-pr-c"));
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
  at("agents-counts");
  assert.equal(side.motion.tipsAfter, PEEK_MS);
  point("prs");
  assert.equal(side.motion.tipsAfter, undefined, "in an open list a tooltip waits as it does anywhere");
  side.rail.cards.warm = false; // It closed by itself, which leaves the last one's name.
  at("agents-counts");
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
