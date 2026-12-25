import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";
const { fitBlocks, sidebarWidthKey, toggleSidebar } = await loadMod("../shared/sidebar.js");

// Pressed with the sidebar hidden at `px`, and `remembered` as the width it last had open.
function pressed(px, remembered) {
  host.reset({
    layout: {
      children: [
        { id: "sidebar", hidden: true, size: { px } },
        { id: "sheet-left-margin", hidden: false },
      ],
    },
    shared: { layout: "tc", ...(remembered && { [sidebarWidthKey("tc")]: remembered }) },
  });
  toggleSidebar();
  return host.ran.filter(([, args]) => ["sidebar", "sheet-left-margin"].includes(args?.id));
}
const back = (px) => [
  ["layout.resize", { id: "sidebar", px }],
  ["layout.show", { id: "sidebar" }],
  ["layout.hide", { id: "sheet-left-margin" }],
];

test("a sidebar Herdr's own key hid comes back at its width, and the margin that stood in for it goes", () => {
  assert.deepEqual(pressed(300), back(300));
});

test("one hidden while folded comes back open, as wide as it last was", () => {
  assert.deepEqual(pressed(48, 320), back(320));
});

test("folded, the foot's block is as tall as three rings, or one in a short window", async () => {
  const { blocksTall, pageCell, ringsFit } = await import("./folded.js"),
    was = globalThis.window.viewport_size;
  let least = 0;
  while (!ringsFit(least)) least++;
  assert.ok(pageCell(least) < pageCell(900), "the pages' cells are the first to give way");
  assert.ok(blocksTall(true, least).pages < blocksTall(true, 900).pages);
  assert.ok(least <= 662, "a window as short as one in use has all three");
  const at = (height, px) => {
    host.reset({ layout: { children: [{ id: "sidebar-footer", size: { px } }] } });
    globalThis.window.viewport_size = () => ({ width: 1000, height });
    fitBlocks(48);
    return host.ran.map(([, { px }]) => px);
  };
  const [one, three] = [least - 1, least].map((window) => blocksTall(true, window)["sidebar-footer"]);
  assert.ok(one < three);
  try {
    assert.deepEqual([at(least, one), at(least - 1, three)], [[three], [one]]);
    assert.deepEqual([at(least, three), at(least - 1, one)], [[], []], "nothing is asked for twice");
  } finally {
    globalThis.window.viewport_size = was;
  }
});
