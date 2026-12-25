import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, focus_handle, host, icons, loadMod, style, text, theme } from "../test/fake-host.mjs";
import { hush, hushed } from "./quiet.js";

const { pageColumn, pageRow, sayNews, sayStuck, sayUnread } = await loadMod("../shared/page-buttons.js"),
  { Motion } = await loadMod("../shared/motion.js"),
  { DEFAULT_SIDEBAR_WIDTH } = await loadMod("../shared/folded.js"),
  { PageBar } = await loadMod("../shared/page-bar.js"),
  { PAGES, sayPage } = await loadMod("../shared/pages.js");

test("the five names give way to icons together, and never one alone or cut short", () => {
  const window = { platform: "macos", titlebar: "none", fullscreen: false, visible: true };
  for (const [more, least] of [
    [{}, 476],
    // Beside macOS's own buttons they take more than the sidebar starts with, so there they're icons till it's dragged wider.
    [{ window, layout: { id: "root", traffic_lights: [15, 20.5], children: [] } }, 547],
  ]) {
    host.reset(more);
    for (let width = 268; width < 600; width++)
      assert.deepEqual(
        PAGES.map(({ id }) => text(find(pageRow(theme(), width), `page-${id}`))),
        PAGES.map(({ name }) => (width < least ? "" : name)),
        `${width} wide`,
      );
  }
  assert.ok(DEFAULT_SIDEBAR_WIDTH >= 476, "at the width it starts with they're there on Windows");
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
  assert.deepEqual(
    says(busy),
    ["Home", "Agents1", "Docs12", "Activity", "Analytics"],
    "the Inbox under them has Home's",
  );
  assert.deepEqual(widths(busy), widths(quiet));
  assert.deepEqual(dots(busy), ["activity"], "beside a number there's no dot");
  const inked = (id) =>
    findAll(button(busy, id), (n) => style(n, "text_color") === (id === "agents" ? t.needs_words : t.unread_words));
  assert.ok(inked("agents").length && inked("docs").length);
  assert.deepEqual(
    PAGES.map(({ id }) => style(button(busy, id), "accessibility_label")),
    ["Home", "Agents, 1 needs you", "Docs, 12 unread docs", "Activity, new since you last looked", "Analytics"],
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
