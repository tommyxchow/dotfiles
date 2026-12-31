// Tests for drag-cursor.js: the pointer's look holds until what's dragged is let go, wherever the hand goes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { find, host, loadMod, style } from "../test/fake-host.mjs";
const { sidebarGrip } = await loadMod("../shared/sidebar-grip.js");

const app = join(dirname(fileURLToPath(import.meta.url)), ".."),
  read = (file) => readFileSync(join(app, file), "utf8"),
  drawn = [
    "shared",
    ...readdirSync(join(app, "mods"), { withFileTypes: true }).flatMap((one) =>
      one.isDirectory() ? [`mods/${one.name}`] : [],
    ),
  ].flatMap((folder) =>
    readdirSync(join(app, folder))
      .filter((name) => name.endsWith(".js"))
      .map((name) => `${folder}/${name}`),
  );

// What follows the pointer all over the window and holds nothing, or holds it another way.
const NOT_HELD = {
  "shared/beside.js": "its own popup lies over the whole window, with the closed hand",
  "shared/tab-strip.js": "sideThumb in scroll-bar.js has it",
  "shared/counted.js": "only counts who listens",
  "shared/hover-card.js": "a card that stays while the pointer goes to it",
  "shared/tip.js": "a tooltip does too",
  "mods/tc-changes/main.js": "selects lines, and the wheel goes on scrolling under it",
  "mods/tc-files/code-view.js": "selects text, and the wheel goes on scrolling under it",
  "mods/tc-changes/reader-view.js": "hears Herdr's own scroll bar",
  "mods/tc-pane/main.js": "one move after each change tells a pane's strip where it is",
  "mods/tc-search/main.js": "hears Herdr's own scroll bar",
  "mods/tc-side/confetti.js": "the pointer only blows it about",
};

test("whatever is dragged keeps its cursor over the whole window", () => {
  const follows = drawn.filter((file) => read(file).includes("on_window_mouse_move")),
    without = follows.filter((file) => !/\bdragCursor\(/.test(read(file)));
  assert.deepEqual(
    without.sort(),
    Object.keys(NOT_HELD).sort(),
    "a drag draws dragCursor(…) from shared/drag-cursor.js while it moves, or has its reason in NOT_HELD",
  );
});

test("the sidebar's edge holds its cursor past every side of the window, only until it's let go", (t) => {
  const was = globalThis.window.viewport_size;
  t.after(() => (globalThis.window.viewport_size = was));
  globalThis.window.viewport_size = () => ({ width: 1920, height: 1080 });
  host.reset({ layout: { children: [{ id: "sidebar", size: { px: 400 } }] } });
  const cx = { notify() {} },
    grip = () => sidebarGrip(400, 0, true),
    over = () => find(grip(), "drag-cursor-over");
  assert.ok(!over(), "at rest nothing lies over the window");
  grip().handlers["on_mouse_down left"]({ position: { x: 394 } }, cx);
  assert.ok(style(over(), "w") > 1920 && style(over(), "h") > 1080);
  assert.equal(style(over(), "cursor_col_resize"), true);
  grip().handlers.on_window_mouse_move({ position: { x: 380 }, pressed_button: undefined }, cx);
  assert.ok(!over(), "let go outside the window");
});
