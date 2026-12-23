import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, kids, loadMod, style, text, theme } from "../test/fake-host.mjs";

const { answeredCard, docCard, questionCard, reasonOf } = await loadMod("../shared/inbox-cards.js"), { dress } = await loadMod("../shared/look.js"), t = dress(theme());
const options = [{ letter: "a", label: "One list", why: "It's quick; drops the preview.", recommended: true }, { letter: "b", label: "two lists", why: "More room." }];
const draw = (answer) => questionCard(t, { ask: { id: "7", title: "Which one?", options }, answer }), filled = (card) => ["a", "b"].filter((letter) => style(find(card, `card-choice-${letter}`), "bg"));
const checks = (el) => findAll(el, (n) => n.kind === "svg" && n.arg === "mods/tc-docs/check.svg").length;

test("what a choice gives up is split from its reason, and a reason that says none stays whole", () => {
  for (const [said, why, drops] of [
    ["It's quick; drops the preview.", "It's quick.", "the preview"], ["It's quick. Drops: the preview.", "It's quick.", "the preview"], ["Drops the preview.", "", "the preview"],
    ["It's quick. Drops: nothing.", "It's quick.", ""], ["It drops the preview, so it's quick.", "It drops the preview, so it's quick.", ""], ["", "", ""],
    ["Shortest; drops nothing but the old export.", "Shortest.", "nothing but the old export"], ["Drops: nothing; costs a day.", "", "nothing; costs a day"], ["Fast; drops to 40ms later.", "Fast; drops to 40ms later.", ""], ["Drops e.g. the preview.", "", "e.g. the preview"],
    ["Nobody reads it; drops v1.2 support. It ships today.", "Nobody reads it. It ships today.", "v1.2 support"],
  ]) assert.deepEqual(reasonOf(said), { why, drops }, said);
});

test("the one filled choice is the recommended one until you pick, then yours, with a check once it's sent", () => {
  assert.deepEqual(filled(draw({})), ["a"]);
  assert.match(text(draw({})), /AOne listRecommendedIt's quick\.Drops the previewBTwo listsMore room\.$/);
  const picked = draw({ pick: "b" });
  assert.deepEqual(filled(picked), ["b"]);
  assert.match(text(picked), /One listRecommended.*Two listsYour pick/);
  const sent = draw({ pick: "b", sent: 1, note: "for now" });
  assert.deepEqual([filled(sent), checks(sent), checks(find(sent, "card-choice-b"))], [["b"], 1, 1]);
  assert.match(text(sent), /More room\.Your note: for now$/);
});

test("an answer in your own words is the filled one, and no choice is", () => {
  const card = draw({ sent: 1, note: "Both", own: { words: "\u201cBoth\u201d" } });
  assert.deepEqual([filled(card), checks(card)], [[], 1]);
  assert.ok(style(find(card, "card-own"), "bg"));
  assert.match(text(card), /\u201cBoth\u201d$/);
});

test("a question sent back has no choice filled or checked, and an answer kept only as words is shown", () => {
  const back = draw({ pick: null, note: "Explain b", sent: 1 });
  assert.deepEqual([filled(back), checks(back)], [[], 0]);
  assert.match(text(back), /Your note: Explain b$/);
  const words = draw({ pick: null, words: "a third thing", sent: 1 });
  assert.deepEqual([filled(words), checks(words)], [[], 1]);
  assert.match(text(words), /\u201ca third thing\u201d$/);
});

test("an answered card whose choice has no words says which was picked, its note and what it beat", () => {
  const card = answeredCard(t, { id: "7", title: "Which one?", pick: "b", says: "", over: [{ letter: "a", says: "" }, { letter: "c", says: "" }], note: "for now" });
  assert.equal(checks(card), 1);
  assert.match(text(card), /Which one\?Picked BYour note: for nowOver A and C$/);
});

test("a choice with only a reason is named by all of it", () => {
  assert.match(text(questionCard(t, { ask: { id: "7", title: "Which?", options: [{ letter: "a", label: "", why: "Drops the old one." }] } })), /ADrops the old one\.$/);
});

test("a doc's name goes beside whose it is when both fit, and on a line of its own when they don't", () => {
  const lines = (doc) => kids(find(questionCard(t, { ask: { id: "7", title: "Which?", options: [] }, owner: { name: "nav" }, doc }), "card-from")).length;
  assert.deepEqual([lines("Plan"), lines("Stop the nav flicker on sign-in for good, on every page")], [1, 2]);
});

test("a doc's card has its questions, or its first points when it has none", () => {
  const leads = findAll(docCard(t, { title: "Export", when: "", ask: "", questions: [99, 100, 101].map((id) => ({ id: String(id), title: `Q${id}`, options: [] })) }), (el) => /^\d+$/.test(text(el)) && style(el, "w")).map((el) => style(el, "w"));
  assert.deepEqual([leads.length, new Set(leads).size], [3, 1], "their titles start in one line, however wide each number is");
  const card = (more) => text(docCard(t, { title: "Export", when: "", ask: "Read it.", points: ["Six failed."], ...more }));
  assert.match(card({}), /In shortSix failed\.$/);
  assert.match(card({ why: "You asked which exports fail." }), /Why you have thisYou asked which exports fail\.Needs youRead it\./);
  assert.doesNotMatch(card({ why: "" }), /Why you/);
  const asked = { questions: [{ id: "7", title: "Which one?", options }] };
  assert.match(card(asked), /Needs youRead it\..*7Which one\?Recommended A: One list$/);
  assert.doesNotMatch(card({ ...asked, ask: "7. Which one?" }), /Needs you/, "said once, with what it recommends");
  assert.match(card({ ...asked, ask: "7. Which one? It blocks the 3pm release." }), /Needs you7\. Which one\? It blocks the 3pm release\./, "all of it when there's more to it");
});
