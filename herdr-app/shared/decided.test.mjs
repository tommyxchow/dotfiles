import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { decision, logDecision } = await loadMod("../shared/decided.js");
const menu = { id: 41, key: "m", title: "Should the menu stay open after a pick?", options: [{ letter: "a", label: "stay open", why: "Less clicking." }, { letter: "b", label: "close at once" }] };
// As Docs reads one from a doc, its words with Markdown in them.
const tax = { id: "42", key: "t", title: "Which tax line goes **first**", options: [{ letter: "a", label: { text: "" }, body: { text: "The state's, as `now`." } }, { letter: "b", label: { text: "The county's." }, body: { text: "It changes more often." } }] };

test("one answer says what was picked, then the question, with what lost under it", () => {
  assert.deepEqual(decision([menu], { m: { pick: "a" } }), { title: "41a: Stay open. Should the menu stay open after a pick?", more: "41. Should the menu stay open after a pick? Picked a, stay open. Over b, close at once." });
});

test("several are one entry, each on a line of its own", () => {
  const { title, more } = decision([menu, tax], { m: { pick: "b" }, t: { pick: "b", note: "Both on paper" } });
  assert.equal(title, "41b and 42b: Close at once; The county's");
  assert.equal(more, "41. Should the menu stay open after a pick? Picked b, close at once. Over a, stay open.\n42. Which tax line goes first. Picked b, The county's. Over a, The state's, as now. Your note: Both on paper.");
});

test("an answer in your own words has no pick and nothing it beat, and a long one is cut at a word", () => {
  assert.deepEqual(decision([{ ...menu, id: null }], { m: { pick: null, note: "Ask me\nlater" } }), { title: "Ask me later. Should the menu stay open after a pick?", more: "Should the menu stay open after a pick? Your note: Ask me later." });
  const { title } = decision([menu], { m: { note: "word ".repeat(60) } });
  assert.ok(title.length <= 140);
  assert.match(title, /word…$/);
});

test("it runs activity with whose question it was and its doc, whatever the words start with", async () => {
  const ran = [];
  host.reset({ home: "C:\\Users\\me", exec: async (...call) => { ran.push(call); return { code: 0, stdout: "", stderr: "" }; } });
  await logDecision([{ ...menu, id: null }], { m: { note: "--no" } }, { by: "nav", path: "/docs/a.md" });
  const [command, args] = ran[0];
  assert.equal(command, "node");
  assert.deepEqual(args, ["C:/Users/me/.local/bin/activity", "add", "decided", "--more=Should the menu stay open after a pick? Your note: --no.", "--by=nav", "--link=/docs/a.md", "--", "--no. Should the menu stay open after a pick?"]);
});
