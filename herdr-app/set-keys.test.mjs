import { test } from "node:test";
import assert from "node:assert/strict";
import { withOwn, withSearch, withoutDropped } from "./set-keys.mjs";
import { HERDRS, OURS } from "./shared/search.js";

const herdrs = {
  global: { "ctrl-shift-p": "app.palette", "ctrl-shift-k": "mod.open:picker", "alt-1": "space.select:1" },
  terminal: { "ctrl-c": "terminal.copy" },
};

test("the shortcut for Herdr's list opens our search, on Windows and on macOS, and no other key changes", () => {
  assert.deepEqual(withSearch(herdrs, OURS), {
    ...herdrs,
    global: { ...herdrs.global, "ctrl-shift-p": "mod.open:tc-search" },
  });
  assert.deepEqual(withSearch({ global: { "cmd-shift-p": "app.palette" } }, OURS), {
    global: { "cmd-shift-p": "mod.open:tc-search" },
  });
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

test("the key for the next layout goes, on Windows and macOS and written either way, and one for a named layout stays", () => {
  const global = {
    "ctrl-shift-l": "layout.switch",
    "cmd-shift-l": { command: "layout.switch" },
    f9: "layout.switch:main",
  };
  assert.deepEqual(withoutDropped({ ...herdrs, global }), { ...herdrs, global: { f9: "layout.switch:main" } });
  assert.equal(withoutDropped(herdrs), null);
  assert.equal(withoutDropped({}), null);
});

const closes = {
  global: { "ctrl-shift-w": "tab.close", "ctrl-shift-x": "pane.close", f2: "tab.rename", "alt-1": "space.select:1" },
};
const asks = { "ctrl-shift-w": "tc-tabs.close-tab", "ctrl-shift-x": "tc-tabs.close-pane", f2: "tc-tabs.rename-tab" };

test("the keys that close or rename something ask in our own box in our layout, and stay Herdr's in every other", () => {
  assert.deepEqual(withOwn(closes), { ...closes, "layout:tc": asks });
  assert.equal(withOwn(withOwn(closes)), null, "a second run changes nothing");
  assert.equal(withOwn({ global: { "alt-1": "space.select:1" } }), null);
});

test("a close key that was moved takes its second line along, and one of your own for our layout stays", () => {
  const mine = {
    global: { "alt-w": "tab.close", "ctrl-shift-x": "pane.close" },
    "layout:tc": { "ctrl-shift-w": "tc-tabs.close-tab", "ctrl-shift-x": "app.palette", f9: "tab.new" },
  };
  assert.deepEqual(withOwn(mine)["layout:tc"], {
    "ctrl-shift-x": "app.palette",
    f9: "tab.new",
    "alt-w": "tc-tabs.close-tab",
  });
  assert.deepEqual(withOwn({ global: {}, "layout:tc": asks }), { global: {} });
});

test("one of our lines this script no longer knows goes, so a key never runs a command that's gone", () => {
  assert.deepEqual(withOwn({ global: {}, "layout:tc": { f2: "tc-tabs.rename-window", f9: "tab.new" } }), {
    global: {},
    "layout:tc": { f9: "tab.new" },
  });
});

test("a close key written the long way asks first too", () => {
  assert.deepEqual(withOwn({ global: { "ctrl-q": { command: "pane.close" } } })["layout:tc"], {
    "ctrl-q": "tc-tabs.close-pane",
  });
});
