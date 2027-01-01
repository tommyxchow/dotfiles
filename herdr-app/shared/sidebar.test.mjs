import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";
const { fitBlocks, panelInSight, rememberWidth, sidebarWidthKey, toggleSidebar } =
  await loadMod("../shared/sidebar.js");
const { sidebarWidth } = await loadMod("../shared/page-buttons.js");
const { fitRail } = await loadMod("../mods/tc-side/sidebar.js");
const { hear } = await loadMod("../shared/tell.js");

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
  assert.deepEqual(pressed(48, 950), back(480));
  assert.equal(host.state.shared[sidebarWidthKey("tc")], 480);
});

test("folding an oversized sidebar remembers only what fit, including on a Mac", () => {
  const sidebar = { id: "sidebar", size: { px: 950 }, max: 480 };
  host.reset({ layout: { children: [sidebar] }, window: { platform: "macos" } });
  toggleSidebar();
  assert.deepEqual(host.ran, [["layout.resize", { id: "sidebar", px: 84 }]]);
  sidebar.size.px = 84;
  toggleSidebar();
  assert.equal(host.ran.at(-1)[1].px, 480);
});

test("a restart repairs an oversized column to its own limit even in a narrow window", (t) => {
  const sidebar = { id: "sidebar", size: { px: 830 }, max: 460 };
  const layout = { children: [sidebar] };
  const was = globalThis.window.viewport_size;
  t.after(() => (globalThis.window.viewport_size = was));
  globalThis.window.viewport_size = () => ({ width: 500, height: 900 });
  host.reset({ layout, settings: { zoom: 1.25 } });
  assert.equal(sidebarWidth(), 400);
  rememberWidth(layout, sidebar);
  assert.deepEqual(host.ran, [["layout.resize", { id: "sidebar", px: 460 }]]);
  sidebar.size.px = 460;
  rememberWidth(layout, sidebar);
  assert.equal(host.ran.length, 1);
});

test("in a window too narrow for it the side panel counts only what's in sight", (t) => {
  const was = globalThis.window.viewport_size;
  t.after(() => (globalThis.window.viewport_size = was));
  globalThis.window.viewport_size = () => ({ width: 960, height: 1080 });
  const room = (pane_gaps, hidden = false) => {
    const children = [
      { id: "sidebar", hidden, size: { px: 480 } },
      { id: "sheet-right-margin", hidden: !pane_gaps, size: { px: 8 } },
    ];
    host.reset({ layout: { children }, settings: { zoom: 1.2 }, layoutOptions: { pane_gaps } });
    return panelInSight();
  };
  assert.deepEqual([room(false), room(true), room(true, true)], [319, 304, 784]);
});

for (const zoom of [1, 1.5])
  for (const state of ["open", "folded", "hidden"])
    test(`shrinking the window keeps the ${state} sidebar's chosen width at ${zoom}x`, (t) => {
      const folded = state === "folded";
      const sidebar = { id: "sidebar", hidden: state === "hidden", size: { px: folded ? 48 : 480 }, max: 480 };
      const layout = { children: [sidebar] };
      const key = sidebarWidthKey("tc");
      host.reset({ layout, settings: { zoom }, shared: { layout: "tc", [key]: 480 } });
      const was = globalThis.window.viewport_size;
      t.after(() => (globalThis.window.viewport_size = was));
      for (const width of [1280, 420, 1280, 120, 1280, 420]) {
        globalThis.window.viewport_size = () => ({ width, height: 900 });
        rememberWidth(layout, sidebar);
        assert.equal(sidebarWidth(), folded ? 48 : Math.min(480, width / zoom));
        assert.deepEqual(host.ran, [], "a draw must not resize the saved column");
        assert.equal(host.state.shared[key], 480);
      }
      if (state === "open") {
        toggleSidebar();
        assert.equal(host.state.shared[key], 480);
        sidebar.size.px = host.ran.at(-1)[1].px;
        assert.equal(sidebar.size.px, 48);
      }
      toggleSidebar();
      const resize = host.ran.findLast(([name, args]) => name === "layout.resize" && args.id === "sidebar");
      assert.equal(resize[1].px, 480);
    });

test("the sidebar redraws when the window clips or reveals its edge, without resizing the column", async (t) => {
  const was = globalThis.window.viewport_size;
  t.after(() => (globalThis.window.viewport_size = was));
  host.reset({ sidebarWidth: 480 });
  const view = {},
    draws = [];
  hear(view, { spawn: (run) => run() }, ["tc.sidebar.room"], () => draws.push(sidebarWidth()));
  for (const width of [1280, 900, 420, 420, 410, 1280]) {
    globalThis.window.viewport_size = () => ({ width, height: 900 });
    fitRail();
    await Promise.resolve();
  }
  assert.deepEqual(draws, [420, 410, 480]);
  assert.deepEqual(host.ran, []);
});

test("folded in a shorter window the usage dials give way first, and only then the pages' cells get closer", async () => {
  const { blocksTall, pageCell } = await import("./folded.js"),
    was = globalThis.window.viewport_size;
  let least = 0;
  while (pageCell(least) < pageCell(900)) least++;
  assert.ok(least <= 662, "a window as short as one in use has them whole");
  const foot = (window) => blocksTall(true, window)["sidebar-footer"];
  assert.ok(foot(1080) > foot(620) && foot(620) === foot(least) && pageCell(620) === pageCell(1080));
  const [short, whole] = [least - 1, least].map((window) => blocksTall(true, window));
  assert.ok(short.pages < whole.pages);
  assert.equal(short["sidebar-footer"], whole["sidebar-footer"]);
  const at = (height, px) => {
    host.reset({ layout: { children: [{ id: "pages", size: { px } }] } });
    globalThis.window.viewport_size = () => ({ width: 1000, height });
    fitBlocks(48);
    return host.ran.map(([, { px }]) => px);
  };
  try {
    assert.deepEqual([at(least, short.pages), at(least - 1, whole.pages)], [[whole.pages], [short.pages]]);
    assert.deepEqual([at(least, whole.pages), at(least - 1, short.pages)], [[], []], "nothing is asked for twice");
  } finally {
    globalThis.window.viewport_size = was;
  }
});
