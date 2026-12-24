// Run: node --test herdr-app/shared/tip-face.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, text } from "../test/fake-host.mjs";

const { faceOf, pathTip, saysOf } = await loadMod("../shared/tip-face.js");
const { keysFor, searchTip } = await import("./shortcut.js");
const { markTip } = await import("./usage.js");
const { badgeTip } = await loadMod("tc-side/tc.js");
const { dress } = await import("./look.js");
const { div } = await import("gpui-kit");
const { theme } = await import("herdr");

const t = dress(theme()),
  shown = (tip) => text(div().map(faceOf(t, tip).boxed(true)));

test("a long text of more than one sentence has its first one as the title", () => {
  const words = "The PC is ready. You describe a scene, and a session builds it from code and shows it to you.",
    named = "A name that goes on for a good while without ever coming to the end of its only sentence";
  assert.equal(shown(words).replace(/\s/g, ""), words.replace(/\s/g, ""), "and nothing is lost");
  assert.ok(faceOf(t, words).tall > faceOf(t, named).tall);
  assert.equal(saysOf(words), words);
  const short = "Ask the U.S. Treasury about which date goes on an invoice that was sent and came back again";
  assert.equal(faceOf(t, short).tall, faceOf(t, named).tall, "a short form doesn't end one");
});

test("two long parts share one allowance, so it isn't twice as tall", () => {
  const long = "words that go on ".repeat(30).trim(),
    one = faceOf(t, long).tall;
  assert.ok(faceOf(t, { title: long, under: [long, long] }).tall <= one + 18);
  assert.ok(
    shown({ title: "Sent", under: long, rows: [{ label: "To", value: "HQ" }] }).includes("HQ"),
    "and a fact is kept",
  );
});

test("facts with no title over them don't count a gap that isn't drawn", () => {
  const rows = [
    { label: "Building", value: "2 hours" },
    { label: "Checks", value: "12 minutes" },
  ];
  assert.equal(faceOf(t, { title: "Took 3 hours", rows }).tall - faceOf(t, { rows }).tall, 18 + 3);
});

test("a file has its name first, its folder under it, and where it was", () => {
  assert.equal(pathTip("README.md"), "README.md");
  assert.equal(saysOf(pathTip("a/b/c.js")), "c.js\na/b");
  assert.equal(saysOf(pathTip("a/new.js", "a/old.js")), "new.js\na\nwas a/old.js");
  assert.match(
    shown(pathTip("a/new.js", "a/old.js", "a long note ".repeat(40))),
    /was a\/old\.js/,
    "however long the note is",
  );
});

test("what stands on a badge is said in words, one fact a row", () => {
  for (const [badge, words] of [
    ["#12 approved ✓", "Pull request #12\nReview approved\nCI passed"],
    ["#12 changes ✗", "Pull request #12\nReview changes requested\nCI failed"],
    ["#12 rereview ◌", "Pull request #12\nReview waiting for another look\nCI running"],
    ["#12 draft –", "Pull request #12 draft\nCI GitHub had no machine for it"],
    ["#12 merged", "Pull request #12 merged"],
    ["#12", "Pull request #12"],
    ["CI ⊘", "Default branch\nCI cancelled"],
    ["CI", "Default branch\nCI none"],
  ])
    assert.equal(saysOf(badgeTip(t, badge)), words);
});

test("a limit's mark says how it stands, then the numbers", () => {
  const says = (ends, more) => saysOf(markTip({ gone: 60.4, ends }, { passed: "Time gone", ...more }));
  assert.match(says(60), /^Room to spare\n.*\nTime gone 60%$/);
  assert.match(says(95), /^A little room to spare/);
  assert.match(says(180, { uses: { label: "Used", value: "90%" } }), /^Going too fast to last\n[^]*Used 90%$/);
  assert.match(says(180, { over: true }), /^Past what you aimed for/);
});

test("keys are the ones that are set, and asking for them on every draw reads Herdr's once", (it) => {
  let reads = 0;
  const now = Date.now() + 60_000;
  it.mock.method(Date, "now", () => now);
  const bound = [
    { section: "global", keys: "ctrl-shift-t", action: "tab.new" },
    { section: "terminal", keys: "ctrl-w", action: "tab.close" },
    { section: "global", keys: "ctrl-k ctrl-p", action: "sheet.toggle" },
    { section: "global", keys: "ctrl-b", action: "layout.toggle:sidebar" },
  ];
  Object.defineProperty(host.state, "keys", { configurable: true, get: () => ((reads += 1), bound) });
  assert.deepEqual(keysFor("tab.new"), ["Ctrl", "⇧", "T"]);
  assert.deepEqual(keysFor("layout.toggle", "sidebar"), ["Ctrl", "B"]);
  assert.deepEqual(keysFor("tab.close"), [], "not one that's only a terminal's");
  assert.deepEqual(keysFor("sheet.toggle"), [], "nor one of two strokes");
  assert.equal(searchTip().title, "Search or run");
  assert.equal(reads, 1);
});
