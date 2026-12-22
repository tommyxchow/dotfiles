import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, loadMod, style, text, theme } from "../test/fake-host.mjs";

const { agentCard, cardFacts } = await loadMod("../shared/agent-card.js"), { greenText } = await loadMod("../shared/status.js"), t = theme();

test("an agent's card says how long it has been that way, and its whole name on as many lines as that takes", () => {
  const name = "a-name-as-long-as-one-can-be-here", card = (more) => find(agentCard(t, cardFacts(t, { address: "t1", name, state: "blocked", ...more })), "card-head-t1");
  assert.match(text(card({ since: Date.now() - 3 * 60_000 })), /Needs you, 3 minutes/);
  assert.match(text(card({})), /Needs you$/);
  assert.equal(findAll(card({}), (n) => text(n) === name && style(n, "truncate")).length, 0);
});

test("changed lines are counts in the colors every row gives them, then what they are in gray", () => {
  const work = (counts) => find(agentCard(t, { id: "t1", name: "nav", work: [{ icon: "a.svg", color: t.muted, says: "not committed", counts }] }), "fact-t1-0");
  const color = (row, words) => style(findAll(row, (n) => text(n) === words && style(n, "text_color")).at(-1), "text_color");
  const both = work({ added: "+16", removed: "−4" });
  assert.equal(text(both), "+16−4not committed");
  assert.deepEqual(["+16", "−4", "not committed"].map((words) => color(both, words)), [greenText(t), t.ansi1, t.muted]);
  assert.equal(text(work({ added: "+16", removed: null })), "+16not committed", "none removed is not said");
});
