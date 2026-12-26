import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, loadMod, style, text, theme } from "../test/fake-host.mjs";
import { hush, hushed } from "./quiet.js";

const { pageColumn, pageRow, sayNews, sayStuck, sayUnread } = await loadMod("../shared/page-buttons.js"),
  { Motion } = await loadMod("../shared/motion.js"),
  { lookOf } = await loadMod("../shared/look.js"),
  { sidebarStart } = await loadMod("../shared/edges.js"),
  { NAMES_ROOM, lightsRoom } = await loadMod("../shared/sidebar.js"),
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
    findAll(button(busy, id), (n) => style(n, "text_color") === (id === "agents" ? t.needs_count : t.unread_words));
  assert.ok(inked("agents").length && inked("docs").length);
  assert.deepEqual(
    PAGES.map(({ id }) => style(button(busy, id), "accessibility_label")),
    ["Home", "Agents, 1 needs you", "Docs, 12 unread docs", "Activity, new since you last looked"],
  );
  assert.deepEqual(dots({ children: pageColumn(t) }), ["agents", "docs", "activity"], "folded, a dot for each");
  nothing();
  assert.deepEqual(dots({ children: pageColumn(t) }), []);
});

test("with gaps a page's button is as round as a tab in the row, and in the folded strip it has the corner of every other cell", () => {
  host.reset({ layoutOptions: { pane_gaps: true } });
  const t = theme(),
    { corner } = lookOf(t),
    rounds = (drawn) => ["page-home", "page-home-stop"].map((id) => style(find(drawn, id), "rounded"));
  assert.deepEqual(rounds(pageRow(t, 464)), [14, 14]);
  assert.deepEqual(rounds({ children: pageColumn(t) }), [corner, corner]);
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

test("the row and the part under it agree on which of them has the pages, at every width, with gaps too", async () => {
  const { pagesPlace } = await loadMod("../shared/page-buttons.js"),
    { insideOf, rowStart } = await loadMod("../shared/sidebar.js"),
    mac = { platform: "macos", titlebar: "none", fullscreen: false, visible: true };
  for (const pane_gaps of [false, true])
    for (const window of [undefined, mac])
      for (let px = 160; px <= 480; px += 4) {
        host.reset({
          ...(window && { window }),
          layoutOptions: { pane_gaps },
          layout: { id: "root", traffic_lights: [15, 20.5], children: [{ id: "sidebar", size: { px } }] },
        });
        const drawn = pageRow(theme(), insideOf(px)),
          last = Math.max(
            ...PAGES.map(({ id }) => style(find(drawn, `page-${id}`), "left") + style(find(drawn, `page-${id}`), "w")),
          );
        if (pagesPlace() === "top") assert.ok(rowStart() + last < insideOf(px), `gaps ${pane_gaps}, ${px} wide`);
        else assert.ok(window || (pane_gaps && px < 200), "on Windows only the narrowest panel has no room");
      }
});
