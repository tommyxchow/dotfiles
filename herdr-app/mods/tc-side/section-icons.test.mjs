import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { find, icons, loadMod, style, theme } from "../../test/fake-host.mjs";

const { heading, headArrow } = await loadMod("tc-side/parts.js"),
  { SECTION_ICONS } = await loadMod("tc-side/section-icons.js"),
  { Motion, NO_FILL } = await import("../../shared/motion.js"),
  { dress } = await import("../../shared/look.js");

const PRS = SECTION_ICONS.prs;
// The Your PRs heading as it's drawn, and what its presses did.
function drawn(look = {}) {
  const did = [],
    cx = { notify() {}, spawn() {}, stop_propagation: () => did.push("stopped"), timer: { after() {} } },
    t = dress(new Motion().on(theme(), cx)),
    el = heading(t, "prs", "Your PRs", {
      count: 1,
      closed: false,
      onClick: () => did.push("folded"),
      icon: PRS,
      ...look,
    });
  return { el, t, cx, did, part: (name) => find(el, `arrow-prs-${name}`) };
}

test("a section's icon stands where its fold arrow is, and the arrow is there under the pointer and while it's folded", () => {
  const { el, t, part } = drawn();
  assert.deepEqual(icons(el), ["paper-plane.svg"]);
  // Herdr swaps them itself, so a pointer passing by draws nothing of ours.
  assert.deepEqual(
    ["icon", "arrow"].map((name) => style(part(name).hoverStyle, "text_color")),
    [NO_FILL, t.dim],
  );
  const folded = drawn({ closed: true });
  assert.deepEqual(icons(folded.el), ["chevron-right.svg"]);
  assert.deepEqual([folded.part("icon").hoverStyle, folded.part("arrow").hoverStyle], [null, null]);
});

test("the keyboard gets to a section's heading, sees the arrow there, and folds it once", () => {
  const { part, cx, did } = drawn(),
    stop = part("stop"),
    key = (key, is_held = false) => stop.handlers.on_key_down({ key, is_held }, cx);
  assert.equal(style(stop, "tab_index"), 0);
  assert.equal(style(stop, "accessibility_label"), "Hide Your PRs");
  assert.equal(style(drawn({ closed: true }).part("stop"), "accessibility_label"), "Show Your PRs");
  // One there with nothing to see would take the keyboard from your terminal on a press.
  assert.equal(style(stop, "size"), 0);
  key("tab");
  key("enter", true);
  assert.deepEqual(did, []);
  key("enter");
  key("space");
  assert.deepEqual(did, ["stopped", "folded", "stopped", "folded"]);
});

test("one that's only drawn has its icon and nothing to press or point at", () => {
  const { el, part } = drawn({ onClick: null });
  assert.deepEqual(icons(el), ["paper-plane.svg"]);
  assert.equal(part("stop"), null);
  assert.deepEqual([part("icon").hoverStyle, part("arrow").hoverStyle], [null, null]);
  // On the folded sidebar's card nothing folds, so the icon is alone in the same column.
  assert.deepEqual(icons(drawn({ closed: null, onClick: null }).el), ["paper-plane.svg"]);
});

test("a heading inside a section has only its arrow", () => {
  assert.deepEqual(icons(headArrow(drawn().t, "agent-section-arrow-working", true)), ["chevron-down.svg"]);
});

test("the icon and its arrow are the gray of the words beside them", () => {
  const { t, part } = drawn({ label: "words" });
  assert.deepEqual(
    [style(part("icon"), "text_color"), style(part("arrow").hoverStyle, "text_color")],
    ["words", "words"],
  );
  assert.equal(style(drawn({ iconColor: t.wrong }).part("icon"), "text_color"), t.wrong);
});

test("every section has an icon of its own", () => {
  const all = Object.values(SECTION_ICONS);
  assert.equal(new Set(all).size, all.length);
  for (const icon of all) assert.ok(existsSync(new URL(`../../${icon}`, import.meta.url)), icon);
});
