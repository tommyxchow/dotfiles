import { test } from "node:test";
import assert from "node:assert/strict";
import { host } from "../test/fake-host.mjs";
import { twoLines } from "./lines.js";

test("longer text breaks between words, and keeps every word", () => {
  const { first, rest, cut } = twoLines(
    "reading the sidebar code, then taking a picture of it before drawing",
    12,
    250,
  );
  assert.equal(`${first} ${rest}`, "reading the sidebar code, then taking a picture of it before drawing");
  assert.ok(first && rest);
  assert.equal(cut, false);
});

test("a line too narrow for one emoji doesn't cut it in half", () => {
  assert.equal(twoLines("🚀🚀 go", 12, 5).first, "🚀");
});
