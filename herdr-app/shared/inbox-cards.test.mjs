import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, loadMod, style, text, theme } from "../test/fake-host.mjs";

const { docCard, questionCard } = await loadMod("../shared/inbox-cards.js"),
  { dress } = await loadMod("../shared/look.js"),
  t = dress(theme());
const options = [
  { letter: "a", label: "One list", why: "It's quick; drops the preview.", recommended: true },
  { letter: "b", label: "two lists", why: "More room." },
];
const draw = (answer) => questionCard(t, { ask: { id: "7", title: "Which one?", options }, answer }).whole(),
  filled = (card) => ["a", "b"].filter((letter) => style(find(card, `card-choice-${letter}`), "bg"));
const checks = (el) => findAll(el, (n) => n.kind === "svg" && n.arg === "mods/tc-docs/check.svg").length;

test("a question sent back has no choice filled or checked, and an answer kept only as words is shown", () => {
  const back = draw({ pick: null, note: "Explain b", sent: 1 });
  assert.deepEqual([filled(back), checks(back)], [[], 0]);
  assert.match(text(back), /Your note: Explain b$/);
  const words = draw({ pick: null, words: "a third thing", sent: 1 });
  assert.deepEqual([filled(words), checks(words)], [[], 1]);
  assert.match(text(words), /\u201ca third thing\u201d$/);
});

test("what a choice gives up is a line said to you, with no mark before it", () => {
  const card = draw({});
  assert.match(text(card), /One list.*It's quick\.You give up the preview\./);
  assert.equal(findAll(card, (n) => n.kind === "svg" && /minus/.test(n.arg)).length, 0);
  const says = (why) =>
    text(questionCard(t, { ask: { id: "7", title: "Which?", options: [{ ...options[0], why }] } }).whole());
  assert.doesNotMatch(says("It's quick; drops nothing."), /give up/);
  assert.match(says("Drops: a little height."), /You give up a little height\./);
});

test("a doc's card has its questions, or its first points when it has none", () => {
  const leads = findAll(
    docCard(t, {
      title: "Export",
      when: "",
      ask: "",
      questions: [99, 100, 101].map((id) => ({ id: String(id), title: `Q${id}`, options: [] })),
    }).whole(),
    (el) => /^\d+$/.test(text(el)) && style(el, "w"),
  ).map((el) => style(el, "w"));
  assert.deepEqual(
    [leads.length, new Set(leads).size],
    [3, 1],
    "their titles start in one line, however wide each number is",
  );
  const card = (more) =>
    text(docCard(t, { title: "Export", when: "", ask: "Read it.", points: ["Six failed."], ...more }).whole());
  assert.match(card({}), /In shortSix failed\.$/);
  assert.match(
    card({ why: "You asked which exports fail." }),
    /Why you have thisYou asked which exports fail\.Needs youRead it\./,
  );
  assert.doesNotMatch(card({ why: "" }), /Why you/);
  const asked = { questions: [{ id: "7", title: "Which one?", options }] };
  assert.match(card(asked), /Needs youRead it\..*7Which one\?Recommended A: One list$/);
  assert.doesNotMatch(card({ ...asked, ask: "7. Which one?" }), /Needs you/, "said once, with what it recommends");
  assert.match(
    card({ ...asked, ask: "7. Which one? It blocks the 3pm release." }),
    /Needs you7\. Which one\? It blocks the 3pm release\./,
    "all of it when there's more to it",
  );
});
