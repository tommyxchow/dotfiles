import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, focus_handle, host, icons, loadMod, style, text, theme } from "../test/fake-host.mjs";
import { hush, hushed } from "./quiet.js";

const { pageColumn, pageRow, sayNews, sayStuck, sayUnread } = await loadMod("../shared/page-buttons.js"),
  { Motion } = await loadMod("../shared/motion.js"),
  { sidebarStart } = await loadMod("../shared/edges.js"),
  { NAMES_ROOM, lightsRoom } = await loadMod("../shared/sidebar.js"),
  { PageBar } = await loadMod("../shared/page-bar.js"),
  { PAGES, sayPage } = await loadMod("../shared/pages.js");

test("the width a double click keeps for the pages' names is the least that shows them", () => {
  const window = { platform: "macos", titlebar: "none", fullscreen: false, visible: true };
  for (const more of [{}, { window, layout: { id: "root", traffic_lights: [15, 20.5], children: [] } }]) {
    host.reset(more);
    const least = NAMES_ROOM + (lightsRoom() || 9),
      named = (width) => text(pageRow(theme(), width)).includes("Activity");
    assert.deepEqual([named(least - 1), named(least)], [false, true]);
    for (const zoom of [0.8, 0.9, 1, 1.1, 1.25, 1.5]) {
      host.state.settings = { zoom };
      assert.ok(named(sidebarStart(1000, 0)), `at zoom ${zoom}`);
    }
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
    quiet = pageRow(t, 480);
  assert.deepEqual(says(quiet), names);
  assert.deepEqual(dots(quiet), []);
  sayUnread(12);
  sayStuck(1);
  sayNews(true);
  const busy = pageRow(t, 480);
  assert.deepEqual(says(busy), ["Home", "Agents1", "Docs12", "Activity"], "the Inbox under them has Home's");
  assert.deepEqual(widths(busy), widths(quiet));
  assert.deepEqual(dots(busy), ["activity"], "beside a number there's no dot");
  const inked = (id) =>
    findAll(button(busy, id), (n) => style(n, "text_color") === (id === "agents" ? t.needs_words : t.unread_words));
  assert.ok(inked("agents").length && inked("docs").length);
  assert.deepEqual(
    PAGES.map(({ id }) => style(button(busy, id), "accessibility_label")),
    ["Home", "Agents, 1 needs you", "Docs, 12 unread docs", "Activity, new since you last looked"],
  );
  assert.deepEqual(dots({ children: pageColumn(t) }), ["agents", "docs", "activity"], "folded, a dot for each");
  nothing();
  assert.deepEqual(dots({ children: pageColumn(t) }), []);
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
  host.state.focused = { tab: "other", pane: "q" };
  assert.deepEqual(filled(), []);
});

test("the row over a page has the two-tone icon from its first draw there, and with two pages up only the one you're in", () => {
  const panes = (...ids) => ids.map((pane) => ({ pane, tab: "t", mod: "tc-docs" })),
    spaces = [{ id: "s", active: true, tabs: [{ id: "t", name: "Home", active: true }] }],
    cx = { focus_handle, notify() {}, spawn() {}, new: () => ({}), timer: { after() {}, every() {} } };
  const drawn = (pane, page) => {
    const row = new PageBar(cx);
    row.width = 1200;
    return icons(row.draw(theme(), { pane, tab: "t" }, { page, docs: [], tools: null }, cx));
  };
  host.reset({ spaces, panes: panes("p"), focused: { tab: "t", pane: "p" } });
  // The page tells its row where it went before the others hear of it.
  sayPage("p", "docs");
  assert.ok(drawn("p", "activity").includes("history-here.svg"));
  host.reset({ spaces, panes: panes("p", "q"), focused: { tab: "t", pane: "p" } });
  assert.ok(drawn("p", "docs").includes("file-text-here.svg"));
  assert.ok(drawn("q", "home").includes("house.svg"));
});
