import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, loadMod, style, text, theme } from "../test/fake-host.mjs";

const { agentCard, cardFacts } = await loadMod("../shared/agent-card.js"), { stateSaid } = await loadMod("../shared/work-states.js"), t = theme();

test("a state and its time are one phrase, and shipped work goes by when it shipped", () => {
  const now = new Date(2026, 11, 21, 23, 43).getTime(), MINUTE = 60_000, said = (id, minutes) => stateSaid(id, { since: now - minutes * MINUTE, finished: { kind: "shipped", at: now - minutes * MINUTE } }, now);
  assert.deepEqual(["working", "waiting", "idle", "done", "shipped", "wrong", "blocked", "next"].map((id) => said(id, 23)), [
    "Working for 23 minutes", "Waiting for 23 minutes", "Idle for 23 minutes", "Finished 23 minutes ago", "Shipped 23 minutes ago", "Went wrong 23 minutes ago", "Needs you since 11:20pm", "Up next"]);
  assert.deepEqual(["working", "done", "blocked"].map((id) => said(id, 0)), ["Working", "Finished just now", "Needs you since 11:43pm"]);
  assert.deepEqual(["idle", "shipped", "blocked"].map((id) => said(id, 3 * 24 * 60)), ["Idle for 3 days", "Shipped 3 days ago", "Needs you since Fri"]);
  assert.deepEqual([said("blocked", 24 * 60), said("blocked", 20 * 24 * 60)], ["Needs you since yesterday", "Needs you since Dec 1"]);
  assert.equal(stateSaid("shipped", { since: now - MINUTE }, now), "Shipped", "a later turn's time isn't when it shipped");
  assert.equal(stateSaid("shipped", { since: now, finished: { kind: "decided", at: now } }, now), "Shipped");
  const night = new Date(2026, 11, 22, 0, 2).getTime();
  assert.equal(stateSaid("blocked", { since: night - 5 * MINUTE }, night), "Needs you since 11:57pm");
  assert.equal(stateSaid("working"), "Working");
});

test("an agent's card says how long it has been that way, and its whole name on as many lines as that takes", () => {
  const name = "a-name-as-long-as-one-can-be-here", card = (more) => find(agentCard(t, cardFacts(t, { address: "t1", name, state: "blocked", ...more })), "card-head-t1");
  assert.match(text(card({ since: Date.now() - 3 * 60_000 })), /Needs you since /);
  assert.match(text(card({})), /Needs you$/);
  assert.equal(findAll(card({}), (n) => text(n) === name && style(n, "truncate")).length, 0);
});

test("changed lines are counts in the colors every row gives them, then what they are in gray", () => {
  const work = (counts) => find(agentCard(t, { id: "t1", name: "nav", work: [{ icon: "a.svg", color: t.muted, says: "not committed", counts }] }), "fact-t1-0");
  const color = (row, words) => style(findAll(row, (n) => text(n) === words && style(n, "text_color")).at(-1), "text_color");
  const both = work({ added: "+16", removed: "−4" });
  assert.equal(text(both), "+16−4not committed");
  assert.deepEqual(["+16", "−4", "not committed"].map((words) => color(both, words)), [t.added_words, t.removed, t.muted]);
  assert.equal(text(work({ added: "+16", removed: null })), "+16not committed", "none removed is not said");
});
