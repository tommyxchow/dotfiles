import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { find, findAll, host, loadMod, style, text, theme } from "../test/fake-host.mjs";
import { hush, hushed } from "./quiet.js";

const { pageColumn, pageRow, sayNews, sayStuck, sayUnread } = await loadMod("../shared/page-buttons.js"),
  { Motion } = await loadMod("../shared/motion.js"),
  { dress, lookOf } = await loadMod("../shared/look.js"),
  { sidebarStart } = await loadMod("../shared/edges.js"),
  { namesRoom, rowStart: startsAt, insideOf: inPanel } = await loadMod("../shared/sidebar.js"),
  { PageBar, fitsIn } = await loadMod("../shared/page-bar.js"),
  { DEFAULT_SIDEBAR_WIDTH } = await loadMod("../shared/folded.js"),
  { PAGES, sayPage } = await loadMod("../shared/pages.js");

test("the width a double click keeps for the pages' names is the least that shows them", () => {
  const window = { platform: "macos", titlebar: "none", fullscreen: false, visible: true };
  const mac = { window, layout: { id: "root", traffic_lights: [15, 19], children: [] } },
    gaps = { layoutOptions: { pane_gaps: true } };
  for (const more of [{}, mac, gaps, { ...mac, ...gaps }]) {
    host.reset(more);
    const least = namesRoom() + startsAt(),
      named = (width) => text(pageRow(theme(), width)).includes("Activity");
    assert.deepEqual([named(least - 1), named(least)], [false, true]);
    // Zoomed out beside macOS's buttons the boxes need more than the widest the sidebar gets.
    for (const zoom of more.window && more.layoutOptions ? [1, 1.1, 1.25, 1.5] : [0.8, 0.9, 1, 1.1, 1.25, 1.5]) {
      host.state.settings = { zoom };
      assert.ok(named(inPanel(sidebarStart(1000, 0))), `at zoom ${zoom}`);
    }
  }
});

test("Analytics gives up its name before the other four do, and those only together", () => {
  for (const pane_gaps of [false, true]) {
    host.reset({ layoutOptions: { pane_gaps } });
    const says = (width) => PAGES.map(({ id }) => text(find(pageRow(theme(), width), `page-${id}`))),
      seen = new Set();
    for (let width = 268; width < 600; width++) seen.add(says(width).join(" ").trim());
    assert.deepEqual([...seen], ["", "Home Agents Docs Activity", "Home Agents Docs Activity Analytics"]);
    const widest = inPanel(DEFAULT_SIDEBAR_WIDTH);
    assert.equal(says(widest)[3], "Activity", "at the width it starts with");
    const row = pageRow(theme(), widest),
      icon = find(row, "page-analytics");
    assert.ok(style(icon, "w") >= 24, "wide enough to press");
    assert.equal(style(icon, "accessibility_label"), "Analytics");
  }
});

test("a number on a page's button says what waits there, in its color, and no button moves as one comes or goes", () => {
  host.reset({});
  const nothing = () => [sayUnread(0), sayStuck(0), sayNews(false)];
  nothing();
  const t = theme(),
    button = (row, id) => find(row, `page-${id}`),
    widths = (row) => PAGES.map(({ id }) => style(button(row, id), "w")),
    dots = (row) => PAGES.map(({ id }) => id).filter((id) => style(find(row, `page-${id}-dot`), "opacity")),
    says = (row) => PAGES.map(({ id }) => text(button(row, id)));
  const names = PAGES.map(({ name }) => name),
    quiet = pageRow(t, 520),
    compact = pageRow(t, 480);
  assert.deepEqual(says(quiet), names);
  assert.deepEqual(dots(quiet), []);
  sayUnread(12);
  sayStuck(1);
  sayNews(true);
  const busy = pageRow(t, 520),
    tight = pageRow(t, 480);
  assert.deepEqual(says(tight), ["Home", "1Agents", "12Docs", "Activity", "Analytics"]);
  assert.deepEqual(widths(tight), widths(compact));
  assert.deepEqual(dots(tight), ["activity"]);
  assert.deepEqual(
    says(busy),
    ["Home", "Agents1", "Docs12", "Activity", "Analytics"],
    "the Inbox under them has Home's",
  );
  assert.deepEqual(widths(busy), widths(quiet));
  assert.deepEqual(dots(busy), ["activity"], "beside a number there's no dot");
  const inked = (id) =>
    findAll(button(busy, id), (n) => style(n, "text_color") === (id === "agents" ? t.needs_count : t.unread_words));
  assert.ok(inked("agents").length && inked("docs").length);
  assert.deepEqual(
    PAGES.map(({ id }) => style(button(busy, id), "accessibility_label")),
    ["Home", "Agents, 1 needs you", "Docs, 12 unread docs", "Activity, new since you last looked", "Analytics"],
  );
  assert.deepEqual(
    dots({ children: pageColumn(t) }),
    ["docs", "activity"],
    "folded, the agents stand under the Inbox's number",
  );
  nothing();
  assert.deepEqual(dots({ children: pageColumn(t) }), []);
});

test("with gaps a page's button is as round as a tab in the row, and in the folded strip it has the corner of every other cell", () => {
  host.reset({ layoutOptions: { pane_gaps: true } });
  const t = theme(),
    { corner } = lookOf(t),
    rounds = (drawn) => ["page-home", "page-home-stop"].map((id) => style(find(drawn, id), "rounded"));
  assert.deepEqual(rounds(pageRow(t, 464)), [8, 8], "5 in from the round corner of the sheet, 13");
  assert.deepEqual(rounds({ children: pageColumn(t) }), [corner, corner]);
});

test("the open page is told from what's behind it in the folded strip, which with gaps is the frame itself", () => {
  host.reset({
    layoutOptions: { pane_gaps: true },
    spaces: [{ id: "s", active: true, tabs: [{ id: "t", name: "Docs", active: true }] }],
    panes: [{ pane: "p", tab: "t", mod: "tc-docs" }],
    focused: { tab: "t", pane: "p" },
  });
  sayPage("p", "docs");
  for (const name of ["dark", "light"]) {
    const file = new URL(`../themes/tidy-${name}.json`, import.meta.url),
      { background, colors } = JSON.parse(readFileSync(file, "utf8")),
      t = { ...dress(theme()), ...colors, background },
      fill = style(find({ children: pageColumn(t) }, "page-docs"), "bg");
    assert.ok(fill && fill !== t.canvas, `${name}: ${fill}`);
  }
});

test("the button of the page you go to is filled in the first draw, where it is, and no other is", () => {
  host.reset({
    spaces: [{ id: "s", active: true, tabs: [{ id: "t", name: "Home", active: true }] }],
    panes: [{ pane: "p", tab: "t", mod: "tc-docs" }],
    focused: { tab: "t", pane: "p" },
  });
  const motion = new Motion(),
    cx = { notify() {}, spawn() {}, timer: { after() {}, every() {} } },
    filled = () => {
      const row = pageRow(motion.on(theme(), cx), 430);
      return PAGES.map(({ id }) => id).filter((id) => style(find(row, `page-${id}`), "bg"));
    };
  for (const page of ["home", "docs", "agents"]) {
    sayPage("p", page);
    hush(0);
    assert.deepEqual(filled(), [page]);
    assert.equal(hushed() > 0, page !== "home", "what can wait does while a page comes in where another was");
  }
  host.state.spaces = [{ id: "s", active: true, tabs: [{ id: "t" }, { id: "other", active: true }] }];
  host.state.panes.push({ pane: "q", tab: "other", terminal: "k" });
  host.state.focused = { tab: "other", pane: "q" };
  assert.deepEqual(filled(), []);
});

test("the row and the part under it agree on which of them has the pages, at every width, with gaps too", async () => {
  const buttons = await loadMod("../shared/page-buttons.js"),
    { pagesPlace } = buttons,
    { insideOf, rowStart } = await loadMod("../shared/sidebar.js"),
    mac = { platform: "macos", titlebar: "none", fullscreen: false, visible: true };
  for (const pane_gaps of [false, true])
    for (const window of [undefined, mac])
      for (let px = 160; px <= 480; px += 4) {
        host.reset({
          ...(window && { window }),
          layoutOptions: { pane_gaps },
          layout: { id: "root", traffic_lights: [15, 19], children: [{ id: "sidebar", size: { px } }] },
        });
        const drawn = pageRow(theme(), insideOf(px)),
          last = Math.max(
            ...PAGES.map(({ id }) => style(find(drawn, `page-${id}`), "left") + style(find(drawn, `page-${id}`), "w")),
          );
        if (pagesPlace() === "top") {
          const { buttonPx } = buttons,
            tools = 6 + 2 * buttonPx(insideOf(px)) + 2 + 8; // What's before them, between them and after them.
          assert.ok(rowStart() + last + tools <= insideOf(px) + 0.01, `gaps ${pane_gaps}, ${px} wide`);
        } else assert.ok(window || px < 208, "on Windows only the narrowest ones have no room");
      }
});

test("the open docs start at the same place on the Docs page and over a doc, and the menu of projects is after them", () => {
  host.reset({ shared: { "tc.projects": { active: ["shop", "billing"], of: {}, names: {}, spaces: {} } } });
  const cx = { notify() {}, focus_handle: () => ({}), spawn() {}, timer: { every: () => ({}), after: () => ({}) } },
    docs = ["Today", "Invoices"].map((title) => ({
      key: title,
      title,
      name: title,
      on: false,
      kept: false,
      unsent: 0,
      asks: false,
    })),
    drawn = (width, more) => {
      const bar = new PageBar(cx);
      bar.width = width;
      const row = bar.motion.drawing(cx, () =>
        bar.draw(dress(bar.motion.on(theme(), cx)), { pane: "p1", tab: "t1" }, { page: "docs", docs, ...more }, cx),
      );
      return { all: text(row), before: text(row).split("Today")[0], room: style(find(row, "doc-tools"), "min_w") };
    },
    tools = { contents: null, beside: null, wide: null, font: "allo", read: false, done: null };
  for (const width of [1490, 800]) {
    const list = drawn(width, { tools: null }),
      doc = drawn(width, { tools });
    assert.equal(list.before, doc.before, `at ${width}`);
    assert.equal(list.room, doc.room, `the tools' room at ${width}`);
    assert.match(list.all, /Invoices.*All$/);
    assert.doesNotMatch(doc.all, /All$/);
  }
  assert.match(
    drawn(1490, { tools: null, docs: [] }).before,
    /^Docs.*All$/,
    "beside the page's name while no doc is open",
  );
  const home = (width) => drawn(width, { page: "home", tools: null, docs: [] }).all;
  assert.match(home(300), /^Home/);
  assert.doesNotMatch(home(200), /Home/, "its icon alone in a narrow pane, or the last button runs over the edge");
});

test("in a narrow row over a doc Today's tile goes first and then how many need you, so Next and the menu are never cut off", () => {
  host.reset();
  const cx = { notify() {}, focus_handle: () => ({}), spawn() {}, timer: { every: () => ({}), after: () => ({}) } },
    docs = [{ key: "a", title: "Invoices", name: "Invoices", on: true, kept: false, unsent: 0, asks: true }],
    rows = ["a", "b"].map((key) => ({ key, title: key, why: "Needs you" })),
    tools = { contents: null, beside: null, wide: null, font: "allo", read: false, done: null },
    today = { on: false, phase: "day", news: false },
    has = (width) => {
      const bar = new PageBar(cx);
      bar.width = width;
      const row = bar.motion.drawing(cx, () =>
        bar.draw(
          dress(bar.motion.on(theme(), cx)),
          { pane: "p1", tab: "t1" },
          { page: "docs", docs, tools, today, pile: { rows, unread: 0, next: rows[1] } },
          cx,
        ),
      );
      return ["today-tab", "pile-button", "next-ask"].filter((id) => find(row, id)).join(" ");
    },
    steps = [...new Set(Array.from({ length: 260 }, (_, i) => has(440 - i)))];
  assert.deepEqual(steps, ["today-tab pile-button next-ask", "pile-button next-ask", "next-ask"]);
});

test("in a narrow row Forward gives way first, then the page's word, then the way Home, and Home has no way to itself", () => {
  const left = (width, page = "docs") => {
      const fits = fitsIn(width, { page, word: 32, tools: 110 });
      return ["forward", "word", "home"].filter((one) => fits[one]).join(" ");
    },
    steps = (page) => [...new Set(Array.from({ length: 400 }, (_, i) => left(600 - i, page)))];
  assert.deepEqual(steps("docs"), ["forward word home", "word home", "home", ""]);
  assert.deepEqual(steps("home"), ["forward word", "word", ""]);
});
