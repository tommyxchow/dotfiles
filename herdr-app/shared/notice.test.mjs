import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { quoted } = await loadMod("../shared/notice.js");

test("an empty list says a short search back whole, and only the start of a pasted one", () => {
  assert.equal(quoted("  nav \n bar "), "“nav bar”");
  assert.equal(quoted("a".repeat(60)), `“${"a".repeat(60)}”`);
  assert.equal(quoted("a".repeat(61)), `“${"a".repeat(59)}…”`);
});
