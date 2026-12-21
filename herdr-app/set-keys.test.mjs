import { test } from "node:test";
import assert from "node:assert/strict";
import { withSearch } from "./set-keys.mjs";
import { HERDRS, OURS } from "./shared/search.js";

const herdrs = { global: { "ctrl-shift-p": "app.palette", "ctrl-shift-k": "mod.open:picker", "alt-1": "space.select:1" }, terminal: { "ctrl-c": "terminal.copy" } };

test("the shortcut for Herdr's list opens our search, on Windows and on macOS, and no other key changes", () => {
  assert.deepEqual(withSearch(herdrs, OURS), { ...herdrs, global: { ...herdrs.global, "ctrl-shift-p": "mod.open:tc-search" } });
  assert.deepEqual(withSearch({ global: { "cmd-shift-p": "app.palette" } }, OURS), { global: { "cmd-shift-p": "mod.open:tc-search" } });
});

test("a second run changes nothing, nor does a key set for Herdr's list beside ours", () => {
  const ours = withSearch(herdrs, OURS);
  assert.equal(withSearch(ours, OURS), null);
  assert.equal(withSearch({ global: { ...ours.global, "ctrl-alt-p": "app.palette" } }, OURS), null);
  assert.equal(withSearch({ global: {} }, OURS), null);
  assert.equal(withSearch({}, OURS), null);
});

test("going back gives Herdr's own keys again", () => {
  assert.deepEqual(withSearch(withSearch(herdrs, OURS), HERDRS), herdrs);
  assert.equal(withSearch(herdrs, HERDRS), null);
});
