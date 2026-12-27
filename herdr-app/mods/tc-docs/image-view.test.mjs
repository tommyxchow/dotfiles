// What an enlarged picture is drawn as while it grows out of its place and goes back there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { find, loadMod, style, theme } from "../../test/fake-host.mjs";

const { ImageView } = await loadMod("tc-docs/image-view.js"),
  { dress } = await loadMod("../shared/look.js");

test("one cut to a box starts as that part of it, opens up as it grows, and ends as the box again", () => {
  const from = { x: 100, y: 200, width: 300, height: 150 },
    crop = { left: 0, top: 0, width: 300, height: 600 },
    view = new ImageView(
      { path: "/a.png", size: { width: 600, height: 1200 }, alt: "", from, crop, phase: "placed" },
      () => {},
    );
  const boxes = () => {
    const drawn = view.draw(dress(theme()), { width: 1000, height: 900 }, "mods/tc-docs", () => {}, {});
    return ["zoomed-picture", "zoomed-crop"].map((id) =>
      ["left", "top", "w", "h"].map((side) => style(find(drawn, id), side)),
    );
  };
  const home = [
    [100, 200, 300, 150],
    [0, 0, 300, 600],
  ];
  assert.deepEqual(boxes(), home);
  view.phase = "growing";
  const [place, whole] = boxes();
  assert.deepEqual(whole, [0, 0, place[2], place[3]], "all of it");
  assert.equal(place[3] / place[2], 2, "in its own shape");
  view.phase = "back";
  assert.deepEqual(boxes(), home);
  view.from = null; // Its place has moved, so it only fades.
  assert.equal(
    find(
      view.draw(dress(theme()), { width: 1000, height: 900 }, "x", () => {}, {}),
      "zoomed-crop",
    ),
    null,
  );
});
