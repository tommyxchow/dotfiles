import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, loadMod, style } from "../test/fake-host.mjs";

const { agentCard, cardHead } = await loadMod("../shared/agent-card.js"), { dress } = await loadMod("../shared/look.js");
const { Motion } = await import("./motion.js"), { literal } = await import("./markdown.js"), { theme } = await import("herdr");
const FACTS = { id: "t1", name: "nav_fix", task: "Stop the *flicker*", state: "blocked", doing: "Push it?", said: "Fixed `a_b` in *one* place" };
const words = (el) => findAll(el, (n) => n.kind === "text_view" && style(n, "selectable")).map((n) => n.arg.text);

test("a card's words can be selected, each mark in them as it is, and those of a card on the page can't, since that's one button", () => {
  const t = dress(theme());
  assert.deepEqual(words(agentCard(t, FACTS)), [FACTS.name, FACTS.task, FACTS.doing, FACTS.said].map(literal));
  assert.deepEqual(words(cardHead(t, FACTS)), []);
});

test("the button over the last thing an agent said copies all of it, and shows a check for a moment", () => {
  const motion = new Motion(), said = [], waits = [], cx = { notify() {}, spawn() {}, stop_propagation() {}, write_to_clipboard: (it) => said.push(it), timer: { after: (_ms, then) => waits.push(then) } };
  const button = () => find(agentCard(dress(motion.on(theme(), cx)), FACTS), "card-said-t1-copy"), label = () => style(button(), "accessibility_label");
  assert.equal(label(), "Copy");
  button().handlers.on_click({}, cx);
  assert.deepEqual([said, label()], [[FACTS.said], "Copied"]);
  waits.splice(0).forEach((then) => then(cx)); assert.equal(label(), "Copy");
});

test("on a question's card each choice's name, reason and cost can be selected, and on a doc's the questions it asks", async () => {
  const { docCard, questionCard } = await loadMod("../shared/inbox-cards.js"), t = dress(theme()), options = [{ letter: "a", label: "Wait", why: "It's safe; drops the preview.", recommended: true }];
  assert.deepEqual(words(questionCard(t, { ask: { id: "7", title: "When?", options } })), ["When?", "Wait", "It's safe.", "Drops the preview"].map(literal));
  assert.deepEqual(words(docCard(t, { title: "Plan", ask: "", questions: [{ id: "7", title: "When?", options }] })), ["Plan", "When?", "Recommended A: Wait"].map(literal));
});
