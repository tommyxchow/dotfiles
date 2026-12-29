import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, loadMod, style, text, theme } from "../../test/fake-host.mjs";

const { topRow } = await loadMod("tc-side/top.js"),
  { insideOf } = await loadMod("../shared/sidebar.js"),
  { sayNews, sayStuck, sayUnread, DRAWN, DIGIT_EM, AFTER } = await loadMod("../shared/page-buttons.js"),
  { ICON, TEXT } = await loadMod("../shared/look.js"),
  { BESIDE } = await loadMod("../shared/nav-button.js"),
  { PAGES } = await loadMod("../shared/pages.js");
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
    boxes = findAll(row, (n) => style(n, "h") === 38 && style(n, "w") !== undefined && style(n, "top") === 8).map(
      (n) => ({
        n,
        left: style(n, "left"),
        right: style(n, "left") + style(n, "w"),
      }),
    );
  return { inside, row, boxes };
};

test("with gaps the pages and the two tools float in boxes of their own, as high as the tabs', and what's in them is as round", () => {
  for (const width of [240, 300, 411, 446, 480]) {
    const { inside, row, boxes } = at(width),
      [pages, tools] = boxes;
    assert.equal(boxes.length, 2, `at ${width}`);
    assert.deepEqual([pages.left, tools.right], [0, inside], "from one edge of the panel to the other");
    assert.equal(tools.left - pages.right, 8, "as far apart as the frame is wide");
    // In the narrowest sidebar the five pages have a little less room each, and the tools go along.
    const high = width === 240 ? 26 : 28;
    for (const id of ["page-home", "sheet-search", "sheet-sidebar-toggle"]) {
      assert.equal(style(find(row, id), "h"), high, `${id} at ${width}`);
      assert.equal(style(find(row, id), "rounded"), 14, `${id}: 5 in from an end of 19`);
    }
    // The last page ends as far from its box's end as the first begins.
    const last = find(row, `page-${PAGES.at(-1).id}`);
    const end = style(last, "left") + style(last, "w");
    assert.ok(Math.abs(end + 10 - (pages.right - pages.left)) <= 1, `${end} in ${pages.right} at ${width}`);
  }
});

test("neither box moves or changes as a number comes", () => {
  const its = (unread, stuck) => {
    const { row, boxes } = at(446, { unread, stuck });
    if (unread) assert.equal(text(find(row, "page-docs-count")), "12");
    return [
      boxes.map(({ left, right }) => [left, right]),
      PAGES.map(({ id }) => [style(find(row, `page-${id}`), "left"), style(find(row, `page-${id}`), "w")]),
    ];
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
            left = offset + (compact && digits ? 0 : (DRAWN[id].blank / 24) * ICON),
            count = !compact && digits ? BESIDE + digits * DIGIT_EM * TEXT : 0,
            right = style(button, "w") - (offset + ICON + BESIDE + DRAWN[id].em * TEXT - AFTER + count);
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
  const { row, boxes } = at(480, { window: mac, unread: 99, stuck: 100 });
  assert.equal(boxes[0].left, 68);
  assert.equal(text(find(row, "page-docs-count")), "99");
  assert.equal(find(row, "page-agents-count"), null);
  assert.equal(style(find(row, "page-agents-dot"), "opacity"), 1);
  assert.match(style(find(row, "page-agents"), "accessibility_label"), /100/);
});

test("beside macOS's own buttons the pages' box starts after them, and where there's no room only the tools stay up there", () => {
  const { boxes } = at(480, { window: mac });
  assert.equal(boxes.length, 2);
  assert.ok(boxes[0].left + 8 >= 15 + 1 + 52 + 8, "clear of the last of them");
  assert.equal(at(200, { window: mac }).boxes.length, 1);
});

test("with no gaps the row lies flat, with no box", () => {
  assert.equal(at(446, { gaps: false }).boxes.length, 0);
});
