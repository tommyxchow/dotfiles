import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, kids, loadMod, style, text, theme } from "../test/fake-host.mjs";

const cards = await loadMod("../shared/inbox-cards.js"),
  { dress } = await loadMod("../shared/look.js"),
  { cutReason, docCard, pickWords, questionCard } = cards,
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

// Where you pick one, at the widths a sidebar gives a choice. `at` is the line that has Send.
const SEND = 50,
  drawn = (option, room, more = {}) => {
    const el = pickWords(t, option, { room, high: 20, ends: SEND, ...more }),
      lines = kids(el)
        .map((line) => text(line))
        .filter((line) => !line.startsWith("Your note"));
    return { lines, at: kids(el).findIndex((line) => find(line, "send")) };
  };
const { div } = await import("gpui-kit");
const send = () => div().id("send").child("Send");
const real = {
  letter: "a",
  label: "HQ does it in your Chrome",
  why: "It's three boxes on one settings page.",
  more: "It's three boxes on one settings page. HQ then checks that the build passes and moves the branch to main.",
  recommended: true,
};

test("where you pick a choice its whole reason is under it, up to three lines, and only a longer one is cut", () => {
  const { lines } = drawn(real, 340);
  assert.equal(lines.join(" ").replace("Recommended", ""), `${real.label} ${real.more}`);
  assert.equal(cutReason(real, { room: 340, ends: SEND }), null);
  const long = { ...real, more: `${real.more} ${real.more} ${real.more} Drops: your own look at it.` },
    cut = drawn(long, 340).lines;
  assert.equal(cut.filter((line) => line.endsWith("…")).length, 1);
  assert.equal(cut.at(-1), "You give up your own look at it.", "what it gives up keeps its line");
  assert.equal(cut.length, lines.length - 2 + 3);
  const { title, under } = cutReason(long, { room: 340, ends: SEND });
  assert.equal(title, real.label);
  assert.ok(under[0].startsWith(`${real.more} ${real.more}`));
  assert.equal(under[1], "You give up your own look at it.", "in the words it has under the name");
  assert.equal(cutReason(long, { room: 340, ends: SEND, most: Infinity }), null, "its card has all of it");
});

test("Recommended is the word after a choice's name, on its last line or the next one, and never shares a line with its reason", () => {
  const option = { ...real, label: "HQ does it in your Chrome while you're away, and tells you once it's done" };
  let wrapped = 0,
    after = 0;
  for (let room = 150; room <= 420; room += 6) {
    const { lines } = drawn(option, room),
      at = lines.findIndex((line) => line.endsWith("Recommended")),
      before = lines.slice(0, at + 1).join(" ");
    assert.equal(before.replace(/ ?Recommended$/, ""), option.label, `at ${room}px`);
    if (lines[at] === "Recommended") wrapped++;
    else if (at > 0) after++;
  }
  assert.ok(wrapped > 0 && after > 0, "both on a line of its own and after a wrapped name's last word");
});

test("a choice's name has the whole line, and Send is on one that leaves it room, so a pick moves nothing", () => {
  const first = {
    letter: "a",
    label: "The day it was first sent",
    why: "so it matches the one they have.",
    recommended: false,
  };
  for (const [option, room] of [
    [first, 190],
    [{ ...first, recommended: true }, 190],
    [{ ...first, why: "" }, 190],
    [{ ...first, label: "Yes" }, 190],
    [real, 220],
  ]) {
    const before = drawn(option, room),
      after = drawn(option, room, { on: true, picked: true, end: send() });
    assert.equal(after.lines.length, before.lines.length);
    assert.deepEqual(
      after.lines.map((line) => line.replace(/Send$/, "")),
      before.lines,
    );
    assert.ok(after.at >= 0);
  }
  assert.equal(drawn(first, 190).lines[0], "The day it was first sent");
  assert.equal(drawn(first, 190, { on: true, picked: true, end: send() }).at, 2, "the last line that has room");
  assert.equal(drawn({ ...first, label: "Yes" }, 190, { on: true, picked: true, end: send() }).at, 0);
  // With no line free it's as it was: the name is kept clear of Send.
  assert.deepEqual(drawn({ ...first, why: "" }, 190).lines.length, 2);
  // Sent, the check is where Send was.
  assert.equal(drawn(first, 190, { on: true, picked: true, sent: true }).lines.length, drawn(first, 190).lines.length);
});

test("a choice's name doesn't end in the mark that joined it to its reason", () => {
  for (const mark of [",", ":", ".", ";", ""])
    assert.equal(
      drawn({ letter: "b", label: `You do it${mark}`, why: "with the three lines below." }, 300).lines[0],
      "You do it",
    );
  assert.equal(drawn({ letter: "b", label: "Wait…", why: "" }, 300).lines[0], "Wait…");
  assert.match(
    text(
      questionCard(t, {
        ask: { id: "7", title: "Which?", options: [{ letter: "b", label: "You do it,", why: "with it." }] },
      }).whole(),
    ),
    /You do itwith it\./,
  );
});

test("a letter alone still has a line for Send, with or without a recommendation", () => {
  for (const recommended of [false, true]) {
    const option = { letter: "a", label: "", why: "", recommended };
    assert.equal(drawn(option, 220).lines.length, 1);
    assert.equal(drawn(option, 220, { on: true, picked: true, end: send() }).at, 0);
  }
});

test("one with no name that's cut anywhere has the whole of it in its tooltip", () => {
  const words =
    "The invoice goes to the address they gave at checkout, so nobody has to look it up again, and a copy of it goes to whoever placed the order for them.";
  let cuts = 0;
  for (let room = 120; room < 420; room += 4) {
    const option = { letter: "a", label: "", why: words },
      isCut = drawn(option, room).lines.some((line) => line.endsWith("…"));
    cuts += isCut;
    assert.equal(cutReason(option, { room, ends: SEND }), isCut ? words : null, `at ${room}px`);
  }
  assert.ok(cuts > 5);
});

test("a pick adds no line where its Send is at the card's foot either", () => {
  const option = {
    letter: "b",
    label: "Keep the old invoices page until the end of the month",
    why: "Nothing breaks.",
  };
  assert.deepEqual(drawn(option, 290, { on: true, picked: true }).lines, drawn(option, 290).lines);
});

test("a doc's card says what's recommended without the mark it ends in", () => {
  const { askLine } = cards,
    says = [];
  askLine(
    t,
    { id: "7", title: "Who?", options: [{ letter: "a", label: "HQ does it,", recommended: true }] },
    20,
    (part, said) => {
      says.push(said);
      return div();
    },
  );
  assert.deepEqual(says, ["Who?", "Recommended A: HQ does it"]);
});
test("a reason is taken apart once for each text, since the sidebar asks for each one every second", () => {
  const { reasonOf } = cards,
    says = "It's quick; drops the preview.";
  assert.deepEqual(reasonOf(says), { why: "It's quick.", drops: "the preview" });
  assert.equal(reasonOf(says), reasonOf(says), "the same one, not worked out again");
  assert.deepEqual(reasonOf("More room."), { why: "More room.", drops: "" });
});
