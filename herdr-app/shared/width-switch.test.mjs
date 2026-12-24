import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { isWide, setWide } = await loadMod("../shared/width-switch.js"),
  { TEXT_WIDTH } = await loadMod("../shared/page.js");

test("each view keeps its own choice, and one never made is the view's usual", () => {
  host.reset({ shared: {} });
  assert.deepEqual([isWide("a.page"), isWide("a.list", true)], [false, true]);
  setWide("a.page", true);
  setWide("a.list", false);
  assert.deepEqual([isWide("a.page"), isWide("a.list", true), isWide("b.page")], [true, false, false]);
});
