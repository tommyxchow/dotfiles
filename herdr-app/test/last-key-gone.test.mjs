// The last keys for a box that went, where a press sends the words, another box goes in the same moment, or the sidebar has taken some already
// (`Leftover` in shared/own-words.js). In a file of their own as last-key-late.test.mjs is: each start's copy of the code stays in memory.
import assert from "node:assert/strict";
import { test } from "node:test";
import { host } from "./fake-host.mjs";
import {
  becomes,
  closes,
  draft,
  givenUp,
  inWindow,
  kept,
  notes,
  opens,
  slowBoard,
  stillDown,
  stopsAt,
  stopsNext,
} from "./last-key.mjs";

// A letter after the press is for nobody, and one still being saved goes with it.
for (const panel of ["side", "docs"])
  for (const isStopped of [false, true])
    test(`words sent from ${panel} as their box is given up on don't come back${isStopped ? " with a save that was stopped" : " with the next letter"}`, () =>
      inWindow(async (it, { by }) => {
        await givenUp(it, by, "request 1", panel);
        if (isStopped) {
          stopsNext(1, "refuseShared");
          becomes(it, "Ship to");
        }
        await closes(["request 1"]);
        assert.equal(draft(), isStopped ? "Ship to" : "Ship t");
        host.state.shared["tc.asks.words"] = { drafts: {}, pressed: [] };
        becomes(it, "Ship too");
        await it.pass(3000);
        assert.equal(draft(), "");
      }));

test("a letter for a box that went is kept though another goes in the same moment", () =>
  inWindow(async (it, page) => {
    await opens(it, page, "question 10", "side");
    becomes(it, "Ship");
    await it.pass(1500);
    await it.starts();
    await it.pass(20);
    const { inbox } = page.by.side.view,
      { own } = inbox;
    for (let i = 0; i < 3000 && !own.back; i++) await it.pass(1);
    const { groups } = inbox.answers(),
      [group, ask] = groups
        .flatMap((group) => group.asks.map((ask) => [group, ask]))
        .find(([, { title }]) => /font/.test(title));
    own.close(true);
    inbox.answering.opened = own.idOf(group, ask);
    own.follow(groups);
    assert.equal(own.at.ask.title, ask.title);
    own.close(true);
    becomes(it, "Ship t");
    await it.pass(3000);
    assert.deepEqual(notes(), ["Ship t"]);
  }));

// All of the press ends there, so the letter is still for a draft.
test("a letter is kept though Herdr stops the press it would have gone with", () =>
  inWindow(async (it, { by }) => {
    await givenUp(it, by, "request 1", "side");
    stopsNext(2, "refuseShared");
    becomes(it, "Ship to");
    await assert.rejects(async () => closes(["request 1"]), /Herdr stopped this/); // Nothing is sent without it.
    await it.pass(3000);
    assert.equal(draft(), "Ship to");
  }));

// Its tries end with the copy they were in, or once they all were stopped. By then the draft can have other words.
for (const [how, rest] of [
  ["an update went in", 600],
  ["it was given up on", 25_000],
])
  test(`a press keeps no old letter whose save was stopped before ${how}`, () =>
    inWindow(async (it, { by }) => {
      await givenUp(it, by, "request 1", "side");
      const isUpdate = how === "an update went in";
      stopsNext(isUpdate ? 1 : 99, "refuseShared");
      becomes(it, "Ship to");
      if (isUpdate) await it.starts();
      await it.pass(rest);
      delete host.refuseShared;
      host.state.shared["tc.asks.words"].drafts[1].words = "Ship tonight";
      await it.pass(500);
      await closes(["request 1"]);
      assert.equal(draft(), "Ship tonight");
    }));

// Each try is one more to remember, and the one that got through has to be among them.
test("a letter is kept once though a busy computer stops its save many times in a row", () =>
  inWindow(async (it, { by }) => {
    await givenUp(it, by, "request 1", "side");
    stopsNext(1, "afterShared");
    becomes(it, "Ship to");
    delete host.afterShared;
    assert.equal(draft(), "Ship to");
    stopsNext(99, "refuseShared");
    becomes(it, "Shi");
    await it.pass(700);
    delete host.refuseShared;
    await it.pass(25_000);
    assert.equal(draft(), "Shi");
  }));

for (const [place, panel] of [
  ["question 10", "side"],
  ["request 1", "docs"],
])
  test(`the next letter for ${place} in ${panel} is kept once, though its save was stopped and a line came from elsewhere since`, () =>
    inWindow(async (it, { by }) => {
      await givenUp(it, by, place, panel);
      stopsNext(1, "afterShared");
      becomes(it, "Ship to");
      for (const key of ["tc.asks.words", "tc.side.answers"])
        host.state.shared[key] = JSON.parse(
          JSON.stringify(host.state.shared[key] ?? null).replace(/"(note|words)":"(Ship(?: to)?)"/g, '"$1":"Buy\\n$2"'),
        );
      becomes(it, "Ship tod");
      await it.pass(35_000); // The sidebar takes what's written down only once it could read HQ's board.
      assert.equal(kept(place), "Buy\nShip tod");
    }));

// The sidebar takes them only once it has read HQ's board, and what you deleted is still in the note then.
test("a line you delete on Home is gone, though the sidebar is late to take what you typed since", () =>
  inWindow(async (it, page) => {
    await opens(it, page, "question 10", "docs");
    becomes(it, "Buy\nShip");
    await it.pass(3000);
    slowBoard(it, 3000);
    await it.starts();
    await it.pass(700);
    becomes(it, "Buy");
    await it.pass(800);
    becomes(it, "Buy it");
    await it.pass(9000);
    assert.deepEqual([notes(), stillDown()], [["Buy it"], []]);
  }));

test("a word you take out and type again is kept though a save was stopped, with a line from elsewhere", () =>
  inWindow(async (it, { by }) => {
    await opens(it, { by }, "request 1", "side");
    becomes(it, "b");
    await it.pass(1500);
    by.side.view.inbox.notes.own.close(true);
    stopsNext(1, "afterShared");
    becomes(it, "");
    assert.equal(draft(), "");
    host.state.shared["tc.asks.words"].drafts[1] = { words: "Theirs", at: 1 };
    becomes(it, "b");
    await it.pass(5000);
    assert.equal(draft(), "Theirs\nb");
  }));

// Its next try writes the same down again, and by then the sidebar has taken them.
for (const when of ["before", "after"])
  test(`a line you add on Home is kept once though its save was stopped, with a line from elsewhere right ${when} it`, () =>
    inWindow(async (it, page) => {
      const { side, docs } = page.by,
        adds = () => {
          host.state.shared["tc.side.answers"] = JSON.parse(
            JSON.stringify(host.state.shared["tc.side.answers"]).replace(/"note":"(Ship[^"]*)"/g, '"note":"Buy\\n$1"'),
          );
        };
      await opens(it, page, "question 10", "docs");
      becomes(it, "Ship\n");
      await it.pass(1500);
      docs.view.home.typing.own.close(true);
      if (when === "before") adds();
      stopsAt((key) => key === "tc.words.typed", "afterShared");
      becomes(it, "Ship\nt");
      side.view.inbox.fromHome(side.cx);
      if (when === "after") adds();
      await it.pass(5000);
      assert.deepEqual([kept("question 10"), stillDown()], ["Buy\nShip\nt", []]);
    }));

// Home writes them down for the sidebar, which can have taken a try that was stopped here right after it was saved.
for (const isGivenUp of [true, false])
  for (const next of ["Shi", "Ship to"])
    test(`${JSON.stringify(next)} on Home is kept once though the sidebar took the try before it, ${isGivenUp ? "given up on" : "closed by itself"}`, () =>
      inWindow(async (it, page) => {
        const { side, docs } = page.by,
          stops = () => stopsAt((key) => key === "tc.words.typed", "afterShared");
        if (isGivenUp) {
          await givenUp(it, page.by, "question 10", "docs");
          stops();
          becomes(it, "Ship ty");
        } else {
          await opens(it, page, "question 10", "docs");
          becomes(it, "Ship");
          await it.pass(1500);
          await it.starts();
          await it.pass(20);
          const { own } = docs.view.home.typing;
          for (let i = 0; i < 3000 && !own.back; i++) await it.pass(1);
          own.close(true);
          stops();
          becomes(it, "Ship t");
        }
        side.view.inbox.fromHome(side.cx);
        await it.pass(1);
        becomes(it, next);
        side.view.inbox.fromHome(side.cx);
        await it.pass(5000);
        assert.deepEqual([kept("question 10"), stillDown()], [next, []]);
      }));
