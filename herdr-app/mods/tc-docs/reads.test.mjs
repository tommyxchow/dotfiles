import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { parseDoc } = await loadMod("tc-docs/docs.js");
const { readsIn, readFirst } = await loadMod("tc-docs/reads.js");

const NOW = Date.parse("2026-12-23T21:00:00"),
  DAY = 86_400_000,
  GOOD = "Verdict: good, nothing for you",
  WORDS = "Each part says a little more about how it works. ".repeat(20),
  PICTURES = "![One](1.png)\n\n![Two](2.png)\n\n![Three](3.png)\n",
  LESSON = "**Worth knowing:** Compare with your best week.\n",
  TABLE = "| Shop | Pages |\n|---|---|\n| A | 1 |\n";
const doc = (key, { title = "Checkout", verdict = GOOD, parts = [], days = 0, words = WORDS } = {}) => {
  const [task, file] = key.split("/"),
    read = parseDoc(file, `# ${title}\n\n${verdict}\n\n${[...parts, words].join("\n\n")}\n`, 2026);
  return { ...read, key: `~/docs/${key}`, path: `/home/docs/${key}`, task, at: NOW - days * DAY };
};
const NEW = { opened: {}, done: {}, waved: {} };
const names = (docs, state = {}, isRewritten) =>
  readsIn(docs, { ...NEW, ...state }, isRewritten, NOW).map((one) => one.doc.task);

test("pictures, a lesson and a comparison are worth a read, and a doc that's only long isn't", () => {
  const docs = [
    doc("long/plan.md", { words: WORDS.repeat(12) }),
    doc("lesson/plan.md", { parts: [LESSON, TABLE] }),
    doc("pictures/plan.md", { parts: [LESSON, PICTURES, TABLE] }),
    doc("compared/plan.md", { title: "Which shop is best?", parts: [TABLE], days: 1 }),
    doc("shot/plan.md", { parts: ["![One](1.png)"] }),
  ];
  assert.deepEqual(names(docs), ["pictures", "lesson", "compared"]);
});

test("a report, a retro, a log, a record, a picks page and one that asks something never are", () => {
  const parts = [LESSON, PICTURES];
  for (const [key, more] of [
    ["nav/report-nav.md", { title: "Report: nav" }],
    ["retro/Retro 2026-12-20.md", { title: "Retro, December 20" }],
    ["picks/Changes.md", {}],
    ["day/Decisions.md", { title: "Decisions" }],
    ["export/export log.md", { title: "The export" }],
    ["day/plan.md", { verdict: "Verdict: good, nothing for you: this is a record" }],
    ["nav/plan.md", { verdict: "Verdict: good, nothing for you: all four are picked" }],
    ["done/plan.md", { verdict: "Verdict: applied: the nav waits" }],
    ["asks/plan.md", { verdict: "Verdict: needs you: pick one" }],
    ["old/plan.md", { days: 15 }],
  ])
    assert.deepEqual(names([doc(key, { parts, ...more })]), [], key);
  const asked = doc("asks/plan.md", { parts, verdict: "Verdict: needs you: pick one" });
  assert.deepEqual(names([asked], { done: { [asked.key]: asked.verdict.text } }), [], "answered, too");
  assert.deepEqual(names([doc("activity-log/plan.md", { title: "An activity log you can glance at", parts })]), [
    "activity-log",
  ]);
});

test("one that was opened is back only when most of it is new, and one waved off never is", () => {
  const one = doc("nav/plan.md", { parts: [LESSON, PICTURES] }),
    rewritten = () => true;
  assert.deepEqual(names([one], { opened: { [one.key]: one.hash } }, rewritten), []);
  assert.deepEqual(names([one], { opened: { [one.key]: "older" } }), []);
  assert.deepEqual(names([one], { opened: { [one.key]: "older" } }, rewritten), ["nav"]);
  assert.deepEqual(names([one], { waved: { [one.key]: true } }, rewritten), []);
});

test("its session can say it's worth a read, and why, in a line the page leaves out", () => {
  const one = doc("nav/plan.md", { parts: ["**Worth a read:** how five shops do it."], words: "Short." });
  const [read] = readsIn([one, doc("b/plan.md", { parts: [LESSON, PICTURES] })], NEW, undefined, NOW);
  assert.deepEqual([read.doc.task, read.says], ["nav", "How five shops do it."]);
  assert.doesNotMatch(one.body, /Worth a read/);
});

test("the reason is what the doc found, not where its work stands", () => {
  const parts = ["**TL;DR**\n\n- Live on this PC since 12/21, as 8331a6ef.\n- One page wins.", LESSON, PICTURES];
  assert.equal(readsIn([doc("nav/plan.md", { parts })], NEW, undefined, NOW)[0].says, "One page wins.");
});

test("Home has the unread ones worth a read first, then the other unread ones, two never opened, and the rest", () => {
  const [a, b, c, d, e, f] = "abcdef".split("").map((task) => ({ task })),
    reads = [e, b, d, f].map((one) => ({ doc: one }));
  assert.deepEqual(
    readFirst([a, b], [c, d, e, f], reads).map(({ task }) => task),
    ["b", "a", "e", "d", "c", "f"],
  );
});
