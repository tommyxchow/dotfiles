import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, loadMod, style, theme } from "../../test/fake-host.mjs";

const { topRow } = await loadMod("tc-side/top.js"),
  { insideOf } = await loadMod("../shared/sidebar.js"),
  { sayNews, sayStuck, sayUnread } = await loadMod("../shared/page-buttons.js"),
  { PAGES } = await loadMod("../shared/pages.js");
const mac = { platform: "macos", titlebar: "none", fullscreen: false, visible: true };

const at = (width, { gaps = true, window } = {}) => {
  host.reset({
    ...(window && { window }),
    layoutOptions: { pane_gaps: gaps },
    layout: { id: "root", traffic_lights: [15, 19], children: [{ id: "sidebar", size: { px: width } }] },
  });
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
  const its = () => {
    const { row, boxes } = at(446);
    return [
      boxes.map(({ left, right }) => [left, right]),
      PAGES.map(({ id }) => [style(find(row, `page-${id}`), "left"), style(find(row, `page-${id}`), "w")]),
    ];
  };
  const quiet = its();
  sayUnread(12);
  sayStuck(3);
  sayNews(true);
  assert.deepEqual(its(), quiet);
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
