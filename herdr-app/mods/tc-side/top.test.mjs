import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, loadMod, style, text, theme } from "../../test/fake-host.mjs";

const { topRow } = await loadMod("tc-side/top.js"),
  { insideOf } = await loadMod("../shared/sidebar.js"),
  { sayNews, sayStuck, sayUnread, DRAWN, DIGIT_EM, AFTER } = await loadMod("../shared/page-buttons.js"),
  { ICON, TEXT } = await loadMod("../shared/look.js"),
  { BESIDE, COUNTED } = await loadMod("../shared/nav-button.js"),
  { ICON_GAP, LINE, blankLeft, blankRight, inkPx } = await loadMod("../shared/ink.js"),
  { PAGES } = await loadMod("../shared/pages.js");
const iconOf = (id) => PAGES.find((page) => page.id === id).icon;
const mac = { platform: "macos", titlebar: "none", fullscreen: false, visible: true };

const at = (width, { gaps = true, window, unread = 0, stuck = 0 } = {}) => {
  host.reset({
    ...(window && { window }),
    layoutOptions: { pane_gaps: gaps },
    layout: { id: "root", traffic_lights: [15, 19], children: [{ id: "sidebar", size: { px: width } }] },
  });
  sayUnread(unread);
  sayStuck(stuck);
  sayNews(Boolean(stuck));
  const inside = insideOf(width),
    row = topRow(theme(), { narrow: false, width: inside }),
    place = (id) => ({ left: style(find(row, id), "left"), w: style(find(row, id), "w") });
  return { inside, row, place };
};

test("Home's icon is right over the icons of the rows under it and its name over their words, and the fold button's icon ends where they do", () => {
  for (const gaps of [true, false])
    for (let width = 260; width <= 480; width++) {
      const { row, inside } = at(width, { gaps }),
        home = find(row, "page-home"),
        face = style(find(home, "page-home-face"), "left") + blankLeft("house.svg");
      const from = style(row, "pl") + style(home, "left");
      assert.equal(from + face, LINE, `gaps ${gaps}, ${width}`);
      const name = findAll(home, (n) => style(n, "left") === ICON + BESIDE).length > 0;
      if (width >= 420) assert.ok(name, `its name at ${width}`);
      // The two tools end the row: what's after them, and what the button and the drawing have at their own ends.
      const fold = style(find(row, "sheet-sidebar-toggle"), "w");
      assert.ok(Math.abs(style(row, "pr") + (fold - ICON) / 2 + blankRight("sidebar.svg") - LINE) <= 1, `${inside}`);
    }
  // A row's words are as far after its icon as a name is after its.
  assert.ok(Math.abs(blankLeft("house.svg") + ICON_GAP - BESIDE) <= 1);
});

test("with gaps what's filled in the row is as round as the sheet's corner it's in, and as high as a tab", () => {
  for (const width of [260, 411, 480]) {
    const { row } = at(width);
    for (const id of ["page-home", "sheet-search", "sheet-sidebar-toggle"])
      assert.deepEqual([style(find(row, id), "h"), style(find(row, id), "rounded")], [28, 8], `${id} at ${width}`);
  }
});

test("no button moves or changes as a number comes", () => {
  const its = (unread, stuck) => {
    const { row, place } = at(446, { unread, stuck });
    if (unread) assert.equal(text(find(row, "page-docs-count")), "12");
    return PAGES.map(({ id }) => place(`page-${id}`));
  };
  const quiet = its();
  assert.deepEqual(its(12, 3), quiet);
});

test("page names have room on both sides at every width, including 68 less beside the Mac buttons", () => {
  for (const window of [undefined, mac])
    for (const gaps of [true, false]) {
      const kinds = new Set();
      for (let width = 160; width <= 480; width++) {
        const { row } = at(width, { window, gaps, unread: 12, stuck: 3 });
        const docs = find(row, "page-docs");
        if (!docs || !find(docs, "page-docs-name")) continue;
        const count = find(docs, "page-docs-count");
        assert.equal(text(count), "12");
        const compact = !findAll(docs, (n) => n.kind === "svg").length;
        kinds.add(compact ? "instead" : "after");
        for (const { id } of PAGES) {
          const button = find(row, `page-${id}`);
          if (!find(button, `page-${id}-name`)) continue;
          const offset = style(find(button, `page-${id}-face`), "left"),
            digits = id === "agents" ? 1 : id === "docs" ? 2 : 0,
            left = offset + (compact && digits ? 0 : ICON - inkPx(iconOf(id))),
            count = !compact && digits ? COUNTED + digits * DIGIT_EM * TEXT : 0,
            beside = style(find(button, `page-${id}-name`), "left") - ICON,
            right = style(button, "w") - (offset + ICON + beside + DRAWN[id] * TEXT - AFTER + count);
          // Home's icon has the place of the ones under it, and its name as much after it as the others have.
          if (id === "home" && !window) {
            assert.ok(right > 5, `${id} at ${width}: ${right} after`);
            continue;
          }
          // Its width and the start within it are both rounded to whole pixels.
          assert.ok(
            Math.min(left, right) > (compact ? 5 : 6) && Math.abs(left - right) <= 1.01,
            `${id} at ${width}: ${left} before, ${right} after`,
          );
        }
      }
      assert.ok(kinds.has("instead"));
      if (!window) assert.ok(kinds.has("after"));
    }
  for (let n = 1; n <= 99; n++) {
    const { row } = at(480, { window: mac, unread: n, stuck: n });
    for (const page of ["docs", "agents"]) assert.equal(text(find(row, `page-${page}-count`)), String(n));
  }
  const { row } = at(480, { window: mac, unread: 99, stuck: 100 });
  assert.equal(text(find(row, "page-docs-count")), "99");
  assert.equal(find(row, "page-agents-count"), null);
  assert.equal(style(find(row, "page-agents-dot"), "opacity"), 1);
  assert.match(style(find(row, "page-agents"), "accessibility_label"), /100/);
});

test("beside macOS's own buttons the pages start after them, and where there's no room only the tools stay up there", () => {
  const { row } = at(480, { window: mac });
  assert.ok(style(row, "pl") + 8 >= 15 + 1 + 52 + 8, "clear of the last of them");
  assert.ok(find(row, "page-home"));
  assert.equal(find(at(200, { window: mac }).row, "page-home"), null);
});
