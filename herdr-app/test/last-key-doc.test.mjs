// What you type in a doc's question box while Docs starts over and the doc changes: its question got other words, or its note a line from elsewhere.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ASKS,
  TEXT,
  becomes,
  docNotes,
  docWith,
  inADoc,
  inDoc,
  inWindow,
  stopsAt,
  typesAt,
  typesOn,
} from "./last-key.mjs";
import { host } from "./fake-host.mjs";

test("what you type for a question without a number is kept once, though its choices got other words and Herdr stops that save", () =>
  inWindow(async (it, page) => {
    const asks = (choice) =>
        `# Pick a font\n\nVerdict: needs you: one question\n\n## Which font?\n\n- **a. The old one:** it reads well.\n- **b. ${choice}:** it's wider.\n`,
      { disk, opensDoc } = await inADoc(it, page);
    disk.text = asks("The new one");
    await opensDoc();
    becomes(it, "Ship ");
    await it.pass(1500);
    Object.assign(disk, { text: asks("The newer one"), ms: 900 });
    const [key] = Object.keys(host.state.shared["tc.docs.answers"]),
      state = Object.keys(host.state.shared).find((name) => host.state.shared[name]?.done),
      now = host.state.shared[state];
    host.state.shared[state] = { ...now, done: { ...now.done, [key]: "One question" } };
    stopsAt(
      (name) => name === "tc.docs.answers" && docNotes().some((note) => note.startsWith("Ship a")),
      "afterShared",
    );
    await it.starts();
    await it.pass(20);
    const typed = await typesOn(it, "Ship ", 3);
    await it.pass(14_000);
    assert.deepEqual(docNotes(), [typed]);
  }));

for (const [what, from, to] of [
  ["title", "Which font?", "**Which** font"],
  ["choices", "it's wider", "it has more room"],
])
  for (const fails of [false, true])
    test(`what you type in a doc's question box goes on with its question where its ${what} got other words meanwhile${fails ? ", which can't be read at first" : ""}`, () =>
      inDoc(async (it, { disk }) => {
        Object.assign(disk, { fails, ms: fails ? 20 : 3000, text: docWith(ASKS.replace(from, to)) });
        it.after(3000, () => (disk.fails = false));
        await it.starts();
        await it.pass(20);
        const typed = await typesOn(it, "Ship ");
        assert.equal(typed.length, "Ship ".length + TEXT.length, "the keyboard went along");
        await it.pass(3000);
        assert.deepEqual([it.keyboard.box.value(), docNotes()], [typed, [typed]]);
      }));

test("what you type in a doc's question box is kept once beside what came from elsewhere meanwhile", () =>
  inDoc(async (it, { disk }) => {
    disk.ms = 3000;
    await it.starts();
    await it.pass(20);
    const now = JSON.stringify(host.state.shared["tc.docs.answers"]);
    host.state.shared["tc.docs.answers"] = JSON.parse(now.replaceAll('"Ship "', '"Ship it"'));
    for (const letter of "today") {
      becomes(it, it.keyboard.box.value() + letter);
      await it.pass(90);
    }
    await it.pass(9000);
    assert.deepEqual([docNotes(), it.keyboard.box.value()], [["Ship it\ntoday"], "Ship it\ntoday"]);
  }));
test("what you type in a doc's question box goes on with its note where a choice you didn't pick got other words", () =>
  inDoc(async (it, { disk }) => {
    const all = structuredClone(host.state.shared["tc.docs.answers"]);
    for (const { said } of Object.values(all)) for (const answer of Object.values(said)) answer.pick = "a";
    host.state.shared["tc.docs.answers"] = all;
    await it.pass(100);
    Object.assign(disk, { ms: 600, text: docWith(ASKS.replace("The new one", "The newer one")) });
    await it.starts();
    await it.pass(20);
    for (const letter of "today") {
      becomes(it, it.keyboard.box.value() + letter);
      await it.pass(90);
    }
    await it.pass(4000);
    assert.deepEqual([docNotes(), it.keyboard.box.value()], [["Ship today"], "Ship today"]);
  }));
// Two that ask the same can't always be told apart, but what's typed for one never goes into the other's note.
test("what you type for the second of two questions that ask the same stays out of the first one's note, though its choices got other words", () =>
  inWindow(async (it, page) => {
    const { disk, docs, opensDoc } = await inADoc(it, page),
      its = (kind, color) =>
        `## Which font?\n\n- **a. The old ${kind}:** it's ${color}.\n- **b. The new ${kind}:** it's not.\n`,
      goesTo = async (at) => {
        const note = [...docs.view.answers.notes.values()][at];
        docs.view.answers.writing = { key: note.key, question: note.q.key };
        note.input.focus();
        docs.cx.notify();
        await it.pass(100);
      };
    disk.text = `# Pick a font\n\nVerdict: needs you: two questions\n\n${its("one", "red")}\n${its("two", "blue")}`;
    await opensDoc();
    await goesTo(0);
    becomes(it, "Keep the old");
    await it.pass(1500);
    await goesTo(1);
    becomes(it, "Ship ");
    await it.pass(1500);
    Object.assign(disk, { ms: 600, text: disk.text.replace("The new two", "The newer two") });
    await it.starts();
    await it.pass(20);
    becomes(it, "Ship today");
    await it.pass(5000);
    assert.deepEqual(docNotes().sort(), ["Keep the old", "Ship today"]);
  }));

// On a slow disk the box is drawn first, and a click in it takes the keyboard there.
test("what you type in a doc's question box before it has its words back is kept, and the caret stays", () =>
  inDoc(async (it, { docs, disk }) => {
    disk.ms = 900;
    await it.starts();
    await it.pass(1700);
    const [note] = docs.view.answers.notes.values();
    note.input.focus();
    docs.cx.notify();
    await it.pass(20);
    assert.ok(!note.back && it.keyboard.box === note.input);
    becomes(it, "Ship today");
    const caret = { start: 7, end: 7 };
    note.input.set_selected_range(caret);
    await it.pass(5000);
    assert.deepEqual([docNotes(), note.input.selected_range()], [["Ship today"], caret]);
  }));

for (const ms of [23, 53, 90])
  test(`words typed on in a doc's question box, a key every ${ms} ms, are kept once with the stand-in's`, () =>
    inDoc(async (it, { docs, disk }) => {
      disk.ms = 900;
      await it.starts();
      await it.pass(20);
      becomes(it, "Ship it");
      await it.pass(1600);
      const [note] = docs.view.answers.notes.values();
      note.input.focus();
      docs.cx.notify();
      await it.pass(20);
      assert.ok(!note.back && it.keyboard.box === note.input);
      const end = note.input.value().length;
      note.input.set_selected_range({ start: end, end });
      await typesAt(it, " today and tell them", ms);
      await it.pass(5000);
      assert.deepEqual(docNotes(), ["Ship it today and tell them"]);
    }));

test("a word you take out of a doc's question box again before it has its words back stays out", () =>
  inDoc(async (it, { docs, disk }) => {
    disk.ms = 1500;
    await it.starts();
    await it.pass(20);
    for (let i = 0; i < 2500 && !docs.view.answers.notes.size; i++) await it.pass(1);
    const [note] = docs.view.answers.notes.values();
    note.input.focus();
    docs.cx.notify();
    await it.pass(20);
    becomes(it, "Ship today");
    await it.pass(2500);
    assert.deepEqual([docNotes(), Boolean(note.back)], [["Ship today"], false]);
    becomes(it, "Ship ");
    for (let i = 0; i < 4000 && !note.back; i++) await it.pass(1);
    assert.equal(note.input.value(), "Ship ");
    await typesAt(it, "now", 90);
    await it.pass(5000);
    assert.deepEqual(docNotes(), ["Ship now"]);
  }));

test("you type on at the end where a doc's note changed elsewhere before its box has the keyboard back", () =>
  inDoc(async (it, { disk }) => {
    disk.ms = 900;
    await it.starts();
    await it.pass(20);
    const now = JSON.stringify(host.state.shared["tc.docs.answers"]);
    host.state.shared["tc.docs.answers"] = JSON.parse(now.replaceAll('"Ship "', '"Ship it"'));
    await it.pass(5000);
    await typesAt(it, " ok now", 53);
    await it.pass(2000);
    assert.deepEqual(docNotes(), ["Ship it ok now"]);
  }));

// It's asked again in the step before the note is saved, or a save that Herdr stopped right after it left the doc marked done.
for (const how of ["refuseShared", "afterShared"])
  test(`a doc marked done asks again for a note typed after its answer went, though Herdr stops that save (${how})`, () =>
    inDoc(async (it, { docs }) => {
      const all = structuredClone(host.state.shared["tc.docs.answers"]),
        [key] = Object.keys(all),
        state = Object.keys(host.state.shared).find((name) => host.state.shared[name]?.done);
      for (const answer of Object.values(all[key].said))
        Object.assign(answer, { pick: "a", note: "Ship ", sent: it.now });
      host.state.shared["tc.docs.answers"] = all;
      const now = host.state.shared[state];
      host.state.shared[state] = { ...now, done: { ...now.done, [key]: it.now } };
      await it.pass(300);
      const [note] = docs.view.answers.notes.values();
      stopsAt((name) => name === "tc.docs.answers", how);
      note.input.set_value("Ship it now");
      it.tells(note.input, "change", docs);
      await it.pass(5000);
      assert.deepEqual([docNotes(), host.state.shared[state].done[key]], [["Ship it now"], undefined]);
    }));
