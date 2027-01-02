import { test } from "node:test";
import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { daysTo, listOf, read, sumOf } from "./used.mjs";
import { tempFolder } from "./test/temp-folder.mjs";

const list = (day, given) => listOf(sumOf([day]), { days: 7, counted: 6, first: "2026-12-24", ...given });

test("the list has what's used most, where you were and how you got there", () => {
  const said = list({
    pressed: { "tc-side agent-*": 40, "tc-side page-docs": 5, "tc-side gone-since": 90, "tc-tabs panel-files": 1 },
    opened: { doc: 5 },
    seconds: { doc: 7200, home: 90 },
    way: { "doc < tc-side page-docs": 4 },
  });
  assert.match(said, /USED A LOT[^]*40 {2}\S[^]*5 {2}Docs' button \(Sidebar\)/);
  assert.match(said, /2\.0h {2}A doc, 5 visits, mostly from: Docs' button \(Sidebar\)/);
  assert.ok(!said.includes("gone-since"));
  const few = list({ opened: { doc: 100 }, seconds: { doc: 60 }, way: { "doc < tc-side page-docs": 3 } });
  assert.ok(!few.includes("mostly from"), "three of a hundred isn't most");
});

test("what was counted under a part's old name counts for its new one, also on the day the name changed", () => {
  const said = list({
    pressed: { "tc-side town-strip": 4, "tc-side hills-strip": 3, "tc-docs aa-button": 5 },
    opened: { home: 4 },
    seconds: { home: 90 },
    way: { "home < tc-side town-strip": 4 },
  });
  assert.match(said, /USED A LOT[^]*\b7 {2}The hills at the bottom \(Sidebar\)/);
  assert.match(said, /mostly from: The hills at the bottom \(Sidebar\)/);
  assert.match(said, /\b5 {2}A page's menu/);
  const earlier = sumOf([
    { pressed: { "tc-side town-again": 2, "tc-docs clip": 1, "tc-docs clip-*": 4, "tc-docs view-day": 2 } },
    { pressed: { "tc-side shipped-again": 1, "tc-pane view-day": 3, "tc-docs activity-more-*": 2 } },
  ]);
  assert.deepEqual(earlier.pressed, {
    "tc-side shipped-again": 3,
    "tc-docs clip-*": 5,
    "tc-pane view-day": 5,
    "tc-docs activity-more-*": 2,
  });
});

test("a page or a press is called a mistake once it happens often, and not after one slip", () => {
  const many = list({
    pressed: { "tc-side page-activity": 6 },
    opened: { activity: 6, home: 40 },
    left: { activity: 4, home: 4 },
    back: { "tc-side page-activity": 4 },
  });
  assert.match(many, /LEFT RIGHT AWAY[^]*Activity: left within 7 seconds on 4 of 6 visits/);
  assert.match(many, /Activity's button \(Sidebar\): taken back within 7 seconds on 4 of 6 presses/);
  assert.ok(!many.includes("Home: left"));
  assert.ok(!list({ pressed: { "tc-side pin-*": 1 }, undone: { "tc-side pin-*": 1 } }).includes("LEFT RIGHT AWAY"));
});

test("what nobody touched is named only once there's enough to go on, and resting on a part is touching it", () => {
  const day = { rested: { "tc-side sheet-search": 1 }, pressed: { "tc-pane find-open": 1 } };
  assert.match(list(day, { counted: 1 }), /NEVER TOUCHED: too early to say[^]*there is 1\./);
  const said = list(day);
  assert.match(said, /NEVER TOUCHED: drop it[^]*Search: /);
  assert.ok(!said.includes("Find on the page: open"), "pressed in one panel is enough for one that's in several");
  const tree = list({ pressed: { "tc-files files-tree": 1 } });
  assert.ok(!tree.includes("A file or folder"), "nor is one said again under another line's id");
  const sidebar = list({ pressed: { "tc-side activity-*": 1 } }).split("NEVER TOUCHED:")[1];
  assert.ok(sidebar.includes("Something that happened"), "a sidebar press doesn't count for Activity on a page");
  assert.ok(!sidebar.includes("Activity in the sidebar: a row"));
});

test("the days are the ones the counting names, and a stray file is left out", () => {
  const night = new Date(2027, 0, 1, 2, 0).getTime();
  assert.deepEqual(daysTo(night, 2), ["2026-12-31", "2026-12-30"]);
  const at = tempFolder("used-");
  try {
    writeFileSync(join(at, "2026-12-31.json"), '{"pressed":{"tc-side agent-*":2}}');
    writeFileSync(join(at, "2026-11-01.json"), '{"pressed":{"tc-side agent-*":9}}');
    writeFileSync(join(at, "notes.txt"), "x");
    const { days, first } = read(at, daysTo(night, 7));
    assert.deepEqual([sumOf(days).pressed, first], [{ "tc-side agent-*": 2 }, "2026-11-01"]);
  } finally {
    rmSync(at, { recursive: true });
  }
  assert.deepEqual(read(join(at, "none"), []), { days: [], first: null });
});
