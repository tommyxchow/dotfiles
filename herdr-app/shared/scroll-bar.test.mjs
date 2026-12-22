import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, loadMod, style } from "../test/fake-host.mjs";

const { scrollBar, thumbAt } = await loadMod("../shared/scroll-bar.js");
const { div } = await import("gpui-kit");
const { ScrollHandle } = await import("gpui-base");
const { theme } = await import("herdr");

const at = (y, content = 800) => Object.assign(ScrollHandle.new(), { y, viewport: 300, content });

test("the bar is as long as the part that shows, and goes from one end of the list to the other", () => {
  assert.deepEqual(thumbAt(at(0)), { top: 4, height: 104.5 });
  const { top, height } = thumbAt(at(500));
  assert.equal(top + height, 296, "4px short of the end, as at the top");
  assert.ok(thumbAt(at(250)).top > 90 && thumbAt(at(250)).top < 110);
});

test("a very long list keeps a bar long enough to press, and one that fits has none", () => {
  assert.equal(thumbAt(at(0, 90000)).height, 40);
  assert.equal(thumbAt(at(89700, 90000)).top, 256);
  assert.deepEqual([thumbAt(at(0, 300)), thumbAt(at(0, 0))], [null, null]);
  assert.ok(thumbAt(at(900)).top + thumbAt(at(900)).height <= 296, "a list that just got shorter doesn't push it out");
});

test("in a list that runs to a box's round corners, the bar keeps in from both ends", () => {
  const ends = 4, from = thumbAt(at(0), ends), to = thumbAt(at(500), ends);
  assert.deepEqual([ends + from.top, 300 - ends - (to.top + to.height)], [8, 8]);
  assert.deepEqual(["top", "bottom"].map((edge) => style(find(div().children(scrollBar(theme(), "rows", at(0), { ends })), "rows-bar"), edge)), [ends, ends]);
});

test("Herdr's own bar stays under ours to take the drags, and carries the list's name", () => {
  const root = div().children(scrollBar(theme(), "rows", at(0)));
  assert.equal(findAll(root, (n) => n.kind === "scrollbar" && n.arg === "rows").length, 1);
  assert.ok(find(root, "rows-bar") && find(root, "rows-bar-held"));
});
