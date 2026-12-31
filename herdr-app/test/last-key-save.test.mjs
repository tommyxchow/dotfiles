import assert from "node:assert/strict";
import { test } from "node:test";
import { wordsIn } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import {
  opens,
  inWindow,
  becomes,
  stillDown,
  notes,
  stopsAt,
  isSomewhere,
  restarts,
  secondInbox,
  docNotes,
  inDoc,
} from "./last-key.mjs";

for (const ms of [0, 20, 400])
  test(`words sent with Enter on Home as the sidebar starts over are still there when Herdr closes ${ms} ms later`, () =>
    inWindow(async (it, page) => {
      await opens(it, page, "question 10", "docs");
      await it.type("w1");
      await it.starts();
      await it.enter();
      await it.pass(ms);
      await restarts(it);
      assert.ok(isSomewhere(page, "w1"));
    }));
test("words typed while the answer before them is on its way are still there when Herdr closes meanwhile", () =>
  inWindow(
    async (it, page) => {
      await opens(it, page, "question 10", "side");
      await it.type("w1");
      await it.enter();
      await it.pass(500);
      await opens(it, page, "question 11", "side");
      await it.type("w2");
      await it.pass(1000);
      await restarts(it);
      assert.ok(isSomewhere(page, "w2"));
    },
    { message: () => "never" },
  ));
test("a key that comes as HQ closes, before its question is off the screen, is kept with what you typed before it", () =>
  inWindow(async (it, { by, kept }) => {
    await opens(it, { by }, "question 10", "side");
    await it.type("w1");
    await it.pass(1000);
    const { terminals } = host.state,
      { box } = it.keyboard,
      { own } = by.side.view.inbox;
    host.state.terminals = terminals.filter(({ address }) => address !== "hq");
    for (let n = 0; n < 500 && own.input === box; n++) await it.pass(10);
    assert.notEqual(own.input, box, "its box is gone");
    it.keyboard = { box, panel: by.side };
    await it.type("w2");
    await it.pass(1000);
    assert.ok(isSomewhere({ by, kept: () => ({ ...kept(), boxes: null }) }, "w2"));
    await it.type("w3");
    host.state.terminals = terminals;
    await it.pass(4000);
    if (!by.boxOf("question 10", by.side)) await opens(it, { by }, "question 10", "side");
    assert.match(wordsIn(by.boxOf("question 10", by.side)), /w1 w2/);
  }));
test("a letter typed and taken back on Home while the sidebar starts over doesn't hold what you change in the Inbox after it", () =>
  inWindow(async (it, page) => {
    const { by } = page,
      read = host.state.readTextFile,
      until = it.now + 5000;
    host.state.readTextFile = async (path) => {
      if (path.endsWith("/board.md") && it.now < until) await new Promise((done) => it.after(until - it.now, done));
      return read(path);
    };
    await it.starts();
    await it.pass(800);
    await opens(it, page, "question 10", "docs");
    becomes(it, "w1");
    await it.pass(1200);
    becomes(it, "w1x");
    await it.pass(50);
    becomes(it, "w1");
    await it.pass(1200);
    assert.equal(stillDown().length, 1, "the sidebar hasn't looked yet");
    await it.pass(4000);
    assert.deepEqual([stillDown(), notes()], [[], ["w1"]]);
    await opens(it, page, "question 10", "side");
    becomes(it, "w2");
    await it.pass(1500);
    assert.deepEqual(notes(), ["w2"]);
    assert.match(wordsIn(by.boxOf("question 10", by.docs)), /^w2\b/);
  }));
test("words written down by another copy of Home a moment before are kept beside yours", () =>
  inWindow(async (it, page) => {
    const { by } = page,
      { inbox } = by.side.view;
    await opens(it, page, "question 10", "docs");
    host.state.copies = true;
    const { typing } = by.docs.view.home,
      ask = typing.asks.find(({ name }) => /10/.test(name));
    inbox.fromHome = () => {};
    typing.kept(ask); // Its copy of the list has nothing in it, and lasts a while.
    host.state.shared["tc.words.typed"] = [
      {
        box: `home ${ask.name}`,
        id: ask.name,
        key: ask.id,
        words: "w1",
        had: "",
        read: null,
        ask: ask.ask,
        at: it.now,
      },
    ];
    await it.type("w2");
    await it.pass(1000);
    delete inbox.fromHome;
    await it.pass(1000);
    assert.deepEqual(notes(), ["w1\nw2"]);
  }));
// What the Inbox has of its answers: what each says, and all you wrote and haven't sent.
const kept = () => host.state.shared["tc.side.answers"];
test("words from Home are still there when Herdr stops the sidebar halfway through keeping them, and their question goes", () =>
  inWindow(async (it, page) => {
    await opens(it, page, "question 10", "docs");
    await it.type("w1");
    stopsAt((key) => key === "tc.words.typed" && notes().includes("w1")); // They're kept, and still on the list.
    await it.pass(2000);
    assert.equal(host.refuseShared, undefined, "it was stopped");
    assert.deepEqual([stillDown(), kept().wrote.map(({ note }) => note)], [[], ["w1"]]);
    const read = host.state.readTextFile;
    host.state.readTextFile = async (path) =>
      path.endsWith("/board.md") ? "## Needs you\n- 11. hq: which font (a, pick: serif / b: sans).\n" : read(path);
    await restarts(it);
    await restarts(it);
    assert.ok(isSomewhere(page, "w1"));
  }));
for (const next of ["the same sidebar", "the other window's", "one that just started over"])
  test(`words the sidebar was stopped with before it took them off the list aren't added a second time by ${next}`, () =>
    inWindow(async (it, page) => {
      const { by } = page,
        { inbox } = by.side.view,
        other = next.includes("other") && (await secondInbox(it));
      await it.pass(2500);
      await opens(it, page, "question 10", "docs");
      const ask = by.docs.view.home.typing.asks.find(({ name }) => /10/.test(name));
      inbox.answering.note(
        inbox
          .answers()
          .groups.flatMap(({ asks }) => asks)
          .find(({ boardKey }) => /10/.test(boardKey)),
        "A x",
      );
      const its = { box: `home ${ask.name}`, id: ask.name, key: ask.id, read: null, ask: ask.ask };
      host.state.shared["tc.words.typed"] = [{ ...its, words: "A y", had: "A", at: it.now }];
      stopsAt((key) => key === "tc.words.typed" && notes().includes("A x\ny"));
      if (other) other.view.inbox.fromHome = () => {};
      for (let n = 0; n < 40 && host.refuseShared; n++) await it.pass(20);
      assert.equal(host.refuseShared, undefined, "it was stopped");
      if (other) {
        delete other.view.inbox.fromHome;
        inbox.fromHome = () => {};
      }
      if (next.includes("started")) await it.starts();
      await it.pass(3000);
      assert.deepEqual([stillDown(), notes()], [[], ["A x\ny"]]);
    }));
for (const stops of ["refuseShared", "afterShared"])
  test(`what you type in a doc's question box is kept once, with its save stopped right ${stops === "refuseShared" ? "before" : "after"} it`, () =>
    inDoc(async (it) => {
      stopsAt((key) => key === "tc.docs.answers", stops);
      becomes(it, "Ship tod");
      for (let i = 0; i < 300 && host[stops]; i++) await it.pass(5);
      assert.ok(!host[stops], "it was stopped");
      becomes(it, "Ship today");
      await it.pass(3000);
      assert.deepEqual(docNotes(), ["Ship today"]);
    }));
