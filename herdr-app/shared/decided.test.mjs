import { test } from "node:test";
import assert from "node:assert/strict";
import { answersIn, entriesOf, linesIn } from "./activity.js";
import { answered, decision, recorded, shownTitle, toldIn } from "./decision.js";
import { findAll, host, loadMod, style, text, theme } from "../test/fake-host.mjs";

const { logDecision } = await loadMod("../shared/decided.js");
const { div } = await import("../test/fake-modules/gpui-kit.mjs");
const { answersStory, checkMark, choiceRows, choicesOf, idBesideIcons, idPx } = await loadMod("../shared/decided-view.js");
const menu = { id: 41, key: "m", title: "Should the menu stay open after a pick?", options: [{ letter: "a", label: "stay open", why: "Less clicking." }, { letter: "b", label: "close at once" }] };
// As Docs reads one from a doc, its words with Markdown in them.
const tax = { id: "42", key: "t", title: "Which tax line goes **first**", options: [{ letter: "a", label: { text: "" }, body: { text: "The state's, as `now`." } }, { letter: "b", label: { text: "The county's." }, body: { text: "It changes more often." } }] };

test("one answer says what was picked, then the question, with what lost under it", () => {
  assert.deepEqual(decision([menu], { m: { pick: "a" } }), { title: "41a: Stay open. Should the menu stay open after a pick?", more: "41. Should the menu stay open after a pick? Picked a, stay open. Over b, close at once." });
});

test("a choice with no words of its own leaves the question as the title, in a new entry and an old one", () => {
  const bare = { ...menu, options: [{ letter: "a", label: "" }, { letter: "b", label: "" }] }, titles = (title) => entriesOf(linesIn([JSON.stringify({ id: "e", at: "2026-12-21T09:00:00Z", kind: "decided", title })])).map((one) => one.title);
  assert.equal(decision([bare], { m: { pick: "a" } }).title, "41a: Should the menu stay open after a pick?");
  assert.equal(decision([bare, tax], { m: { pick: "a" }, t: { pick: "b" } }).title, "41a and 42b: Should the menu stay open after a pick?; The county's");
  assert.deepEqual([...titles("41a: . Should the menu stay open?"), ...titles("41a: Stay open. Should it?")], ["41a: Should the menu stay open?", "41a: Stay open. Should it?"]);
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

const line = (id, at, asks, said, more = {}) => JSON.stringify({ id, at: `2026-12-21T${at}:00Z`, kind: "decided", ...decision(asks, said), answers: recorded(asks, said, { path: "/docs/a.md" }), ...more });

test("the log's answers read back with what was picked and all it beat, the newest first, and one batch in the order it was asked", () => {
  const colors = { id: "43", key: "c", title: "Which color?", options: [{ letter: "a", label: "Red; b, or so" }, { letter: "b", label: "Is it blue?" }, { letter: "c", label: "" }] };
  const all = answered(linesIn([[line("e1", "09:00", [tax], { t: { pick: "b" } }, { by: "nav" }), line("e2", "10:00", [menu, colors], { m: { pick: "a", note: "Over b, never.\nReally." }, c: { pick: "b" } })].join("\n")]));
  assert.deepEqual(all.map(({ id, pick, says, over, note, entry, by, doc }) => ({ id, pick, says, over, note, entry, by, doc })), [
    { id: "41", pick: "a", says: "stay open", over: [{ letter: "b", says: "close at once" }], note: "Over b, never.\nReally.", entry: "e2", by: "", doc: "/docs/a.md" },
    { id: "43", pick: "b", says: "Is it blue?", over: [{ letter: "a", says: "Red; b, or so" }, { letter: "c", says: "" }], note: "", entry: "e2", by: "", doc: "/docs/a.md" },
    { id: "42", pick: "b", says: "The county's", over: [{ letter: "a", says: "The state's, as now" }], note: "", entry: "e1", by: "nav", doc: "/docs/a.md" },
  ]);
});

test("a question answered again is there once, as it stands, and one sent back since isn't decided", () => {
  const twice = (last) => answered(linesIn([line("e1", "09:00", [menu], { m: { pick: "a" } }), line("e2", "10:00", [menu], { m: last })])).map(({ pick, entry }) => [pick, entry]);
  assert.deepEqual([twice({ pick: "b" }), twice({ pick: null, note: "Ask me later" })], [[["b", "e2"]], []]);
});

test("an answer in words, or one from a log written another way, still has its question and what was said", () => {
  const name = { id: 7, key: "n", title: "What is it called?", options: [] };
  const [said, other] = answered(linesIn([line("e2", "11:00", [name], { n: { note: "Home" } }), line("e1", "10:00", [menu], { m: { pick: "a" } }, { more: "He took the first one." })]));
  assert.deepEqual([said.title, said.pick, said.note, said.over], ["What is it called?", null, "Home", []]);
  assert.deepEqual([other.pick, other.says, other.over], ["a", "stay open", []]);
});

test("what a pick beat keeps its question mark, and words that look like another choice stay with their own", () => {
  const ask = { id: "8", key: "w", title: "When", options: [{ letter: "a", label: "Red; b, or so" }, { letter: "b", label: "Ask them first?" }, { letter: "c", label: "Now" }] };
  const [one] = answered(linesIn([line("e1", "09:00", [ask], { w: { pick: "c", note: "Go." } })]));
  assert.deepEqual([one.over, one.note], [[{ letter: "a", says: "Red; b, or so" }, { letter: "b", says: "Ask them first?" }], "Go."]);
});

test("a question with no number is told apart by its own key", () => {
  const ask = { key: "k1", title: "When", options: [{ letter: "a", label: "Now" }] };
  assert.deepEqual(answered(linesIn([line("e1", "09:00", [ask], { k1: { pick: "a" } })])).map(({ row, key, id }) => [row, key, id]), [["/docs/a.md#k1", "k1", null]]);
});

test("an entry's answers read back with what each beat, and one whose story says something else is left in its own words", () => {
  const told = (...args) => toldIn(entriesOf(linesIn([line(...args)]))[0]);
  const both = told("e1", "09:00", [menu, tax], { m: { pick: "a", note: "for now" }, t: { pick: "b" } });
  assert.deepEqual(both.map(({ id, pick, says, over, note }) => [id, pick, says, over.map((one) => one.says), note]), [["41", "a", "stay open", ["close at once"], "for now"], ["42", "b", "The county's", ["The state's, as now"], ""]]);
  assert.deepEqual(told("e1", "09:00", [menu], { m: { pick: null, note: "Ask me later" } }).map(({ back, note, over }) => [back, note, over]), [[true, "Ask me later", []]]);
  const asked = "41. Should the menu stay open after a pick?";
  for (const more of ["He took the first one.", `${asked} Over the phone he said Over b.`, `${asked} Picked a, stay open. He wants to look again Friday.`, `${asked} He wants the calmer one.`, `${asked} Picked a, stay open. Over b, close at once. Your note: only for now.`]) assert.equal(told("e1", "09:00", [menu], { m: { pick: "a" } }, { more }), null);
  assert.equal(toldIn({ more: "No answers here." }), null);
});

// The widest a digit of our sans is drawn, at the semibold these numbers have at most, from its font file: 0.651em for a 4.
test("a question's number has the room its digits need, whichever they are", () => {
  for (const size of [13, 14]) for (const id of ["4", "40", "44", "48", "100", "444"]) assert.ok(idPx(id, size) >= id.length * 0.651 * size, `${id} at ${size}`);
  assert.equal(idPx("48"), idPx("11"), "so titles in a list start together");
  assert.ok(idBesideIcons("44") + 6 > 2 * 0.651 * 13, "it never reaches the title");
  assert.equal(idBesideIcons("44"), idBesideIcons(null));
});

test("a question's number stays on one line at a page's bigger size", () => {
  assert.ok(idPx("44", 14) > idPx("44"));
  const said = { m: { pick: "a" }, t: { pick: "a" } }, entry = decision([menu, tax], said);
  const [number] = findAll(answersStory(theme(), { ...entry, answers: recorded([menu, tax], said, {}) }, { size: 14 }), (el) => text(el) === "41" && style(el, "whitespace_nowrap") !== undefined);
  assert.ok(number);
});

test("a choice whose words the log never got is never a letter alone: it says it was picked, and what lost with it goes on one line", () => {
  const bare = { ...menu, options: ["a", "b", "c"].map((letter) => ({ letter, label: "" })) }, entry = (pick, note) => ({ ...decision([bare], { m: { pick, note } }), answers: recorded([bare], { m: { pick, note } }, {}) });
  assert.match(text(answersStory(theme(), entry("b", "for now"))), /Picked BYour note: for nowOver A and C$/);
  assert.deepEqual(choicesOf({ pick: "b", says: "two", over: [{ letter: "a", says: "" }, { letter: "c", says: "three" }] }).map((one) => [one.letter, one.words]), [["b", "Two"], ["c", "Three"], ["", "Over A"]]);
});

test("one answer's question isn't said again under a title that has it, and is where the title was cut or has several", () => {
  const long = { ...menu, title: `Should the menu stay open ${"for a while ".repeat(12)}after a pick?` }, drawn = (asks) => { const said = Object.fromEntries(asks.map((ask) => [ask.key, { pick: "a" }])); return text(answersStory(theme(), { ...decision(asks, said), answers: recorded(asks, said, {}) })); };
  assert.equal(drawn([menu]), "AStay openBClose at once");
  assert.match(drawn([long]), /^41Should the menu stay open/);
  assert.match(drawn([menu, tax]), /^41Should the menu.*42Which tax line/);
});

test("the check is at the end of the number's column, right beside the letter", () => {
  const [mark] = findAll(checkMark(theme(), true, 26, 20), (el) => style(el, "w") === 26);
  assert.notEqual(style(mark, "justify_end"), undefined);
});

test("the letters of what was decided show as capitals, and nothing else in its title changes", () => {
  const shows = (title, kind = "decided") => shownTitle({ kind, title });
  assert.equal(shows("41a and 42b: Stay open; plan b"), "41A and 42B: Stay open; plan b");
  assert.equal(shows("1a, R2b and 3: Yes"), "1A, R2B and 3: Yes");
  assert.equal(shows("20a, sent back 42"), "20A, sent back 42");
  assert.equal(shows("41 and 42b: In words; plan b"), "41 and 42B: In words; plan b", "the first answered in words");
  for (const title of ["Sent back 42: use 4a", "a: Keep it", "2x zoom. How far?", "5s. How long: 3a?"]) assert.equal(shows(title), title);
  assert.equal(shows("3d view of the nav", "shipped"), "3d view of the nav");
});

test("every choice has a line of its own, in the order asked, with the note under the one it came with", () => {
  const one = { pick: "b", says: "two", over: ["e", "a", "d", "c"].map((letter) => ({ letter, says: letter })), note: "for now" };
  const rows = choiceRows(theme(), one, { wide: 16, high: 18, gap: 6 }, (words) => div().truncate().child(words));
  assert.deepEqual(rows.map(text), ["AA", "BTwo", "Your note: for now", "CC", "DD", "EE"]);
  assert.ok(rows.every((row) => findAll(row, (el) => style(el, "truncate") !== undefined).length === 1), "each as the list draws its words");
});
