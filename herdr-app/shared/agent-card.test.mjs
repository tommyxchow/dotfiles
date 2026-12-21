import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, loadMod, style, text, theme } from "../test/fake-host.mjs";

const { agentCard, cardFacts } = await loadMod("../shared/agent-card.js"), t = theme();

test("an agent's card says how long it has been that way, and its whole name on as many lines as that takes", () => {
  const name = "a-name-as-long-as-one-can-be-here", card = (more) => find(agentCard(t, cardFacts(t, { address: "t1", name, state: "blocked", ...more })), "card-head-t1");
  assert.match(text(card({ since: Date.now() - 3 * 60_000 })), /Needs you, 3 minutes/);
  assert.match(text(card({})), /Needs you$/);
  assert.equal(findAll(card({}), (n) => text(n) === name && style(n, "truncate")).length, 0);
});
