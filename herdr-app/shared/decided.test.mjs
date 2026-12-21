import { test } from "node:test";
import assert from "node:assert/strict";
import { answersIn } from "./activity.js";
import { decision, recorded } from "./decision.js";
import { host, loadMod } from "../test/fake-host.mjs";

const { logDecision } = await loadMod("../shared/decided.js");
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

test("a note with no pick sends a question back, and the title says so rather than that it was decided", () => {
  assert.deepEqual(decision([menu], { m: { pick: null, note: "Ask me\nlater" } }), { title: "Sent back 41: Ask me later", more: "41. Should the menu stay open after a pick? Your note: Ask me later." });
  assert.equal(decision([menu, tax], { m: { pick: "a" }, t: { note: "why not both" } }).title, "41a: Stay open, sent back 42");
  assert.equal(decision([menu, tax], { m: { note: "no" }, t: { note: "why" } }).title, "Sent back 41 and 42: Should the menu stay open after a pick?; Which tax line goes first");
  const long = decision([menu, tax], { m: { pick: "a", note: "" }, t: { note: "word ".repeat(60) } }), one = decision([menu], { m: { note: "word ".repeat(60) } });
  for (const { title } of [long, one]) assert.ok(title.length <= 140, title);
  assert.match(one.title, /word…$/);
});

test("a question with no choices is answered by a note", () => {
  assert.equal(decision([{ id: 7, key: "n", title: "What is it called?", options: [] }], { n: { note: "Home" } }).title, "7: Home. What is it called?");
});

test("the answers go in the record word for word, each with its doc and the terminal that asked", () => {
  assert.deepEqual(recorded([menu, { ...tax, path: "/docs/tax.md" }], { m: { pick: "a", note: " " }, t: { pick: null, note: " two\n  lines " } }, { to: "t7", path: "/docs/a.md" }), [
    { id: "41", key: "m", title: "Should the menu stay open after a pick?", pick: "a", says: "stay open", doc: "/docs/a.md", to: "t7" },
    { id: "42", key: "t", title: "Which tax line goes first", note: "two\n  lines", back: true, doc: "/docs/tax.md", to: "t7" },
  ]);
  const [read] = answersIn([JSON.stringify({ id: "e1", at: "2026-12-21T09:00:00Z", answers: recorded([tax], { t: { pick: "b" } }, {}) })]);
  assert.deepEqual([read.pick, read.says], ["b", "The county's"], "and the choice's words are there for whoever reads it");
});

test("it runs activity with whose question it was and its doc, whatever the words start with", async () => {
  const ran = [];
  host.reset({ home: "C:\\Users\\me", exec: async (...call) => { ran.push(call); return { code: 0, stdout: "", stderr: "" }; } });
  await logDecision([{ ...menu, id: null }], { m: { note: "--no" } }, { by: "nav", to: "t7", path: "/docs/a.md" });
  const [command, args] = ran[0];
  assert.equal(command, "node");
  assert.deepEqual(args, ["C:/Users/me/.local/bin/activity", "add", "decided", "--more=Should the menu stay open after a pick? Your note: --no.", "--by=nav", "--link=/docs/a.md", '--answers=[{"key":"m","title":"Should the menu stay open after a pick?","note":"--no","back":true,"doc":"/docs/a.md","to":"t7"}]', "--", "Sent back a question: --no"]);
});
