// The worst moments as the sidebar starts over twice in a row (last-key.mjs), in a file of their own for the memory they take.
import assert from "node:assert/strict";
import { test } from "node:test";
import { STOPPED } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import { opens, inWindow, becomes, isWords, kept, notes, slowBoard, stopsAt, typesAt } from "./last-key.mjs";

// Herdr can stop the save in between, right before it or right after.
for (const place of ["question 10", "request 1"])
  for (const [stops, last] of [
    [null, "Ship today"],
    ["refuseShared", "Ship tod"],
    ["refuseShared", "Shop"],
    ["afterShared", "Ship today"],
    ["afterShared", "Shop"],
  ])
    test(`${last}, typed for ${place} as the sidebar starts over again right as Ship tod was kept, is kept once${stops ? `, with that save stopped ${stops === "refuseShared" ? "before" : "after"} it` : ""}`, () =>
      inWindow(async (it, page) => {
        await opens(it, page, place, "side");
        becomes(it, "Ship");
        await it.pass(1500);
        slowBoard(it, 300);
        await it.starts();
        await it.pass(20);
        becomes(it, "Ship tod");
        const { inbox } = page.by.side.view,
          { own } = place === "request 1" ? inbox.notes : inbox,
          stand = it.keyboard.box;
        for (let i = 0; i < 2000 && !own.back; i++) await it.pass(1);
        assert.ok(
          own.back && it.keyboard.box === stand,
          "its box has the words, and the stand-in still has the keyboard",
        );
        if (stops) {
          host[stops] = (key) => {
            if (!/^tc\.(side\.answers|asks\.words)$/.test(key)) return;
            delete host[stops];
            throw new Error(STOPPED);
          };
          assert.throws(() => own.keep(), { message: STOPPED });
        } else own.keep();
        becomes(it, last);
        await it.starts();
        await it.pass(3000);
        assert.deepEqual(place === "request 1" ? [host.state.shared["tc.asks.words"].drafts[1].words] : notes(), [
          last,
        ]);
      }));
// The note can be changed in its doc or on Home while the sidebar is away.
test("words typed on after the note changed elsewhere, and the sidebar started over twice, are kept once", () =>
  inWindow(async (it, page) => {
    await opens(it, page, "question 10", "side");
    becomes(it, "Ship");
    await it.pass(1500);
    slowBoard(it, 300);
    await it.starts();
    await it.pass(20);
    const answers = structuredClone(host.state.shared["tc.side.answers"]),
      said = Object.values(answers.said).find(({ note }) => note === "Ship"),
      { own } = page.by.side.view.inbox,
      stand = it.keyboard.box;
    said.note = "Ship tod";
    host.state.shared["tc.side.answers"] = answers;
    for (let i = 0; i < 2000 && !own.back; i++) await it.pass(1);
    assert.deepEqual([own.input.value(), it.keyboard.box === stand], ["Ship tod", true]);
    await it.starts();
    await it.pass(3000);
    becomes(it, "Ship today");
    await it.pass(2000);
    assert.deepEqual(notes(), ["Ship today"]);
  }));

// Home draws the box with what's kept of it, and only its next look gives it the stand-in's words. A click in it before that takes the keyboard there.
for (const place of ["question 10", "request 1"])
  for (const [stood, last] of [
    ["Ship", "Ship today"],
    ["Ship it", "Ship today\nShip it"],
  ])
    test(`what you type in Home's box for ${place} before it has its words back is kept${stood === "Ship" ? "" : ", with those"}`, () =>
      inWindow(async (it, page) => {
        const { by } = page,
          { docs } = by;
        await opens(it, page, place, "docs");
        becomes(it, "Ship");
        await it.pass(1500);
        await it.starts();
        await it.pass(20);
        const stand = it.keyboard.box,
          { own } = place === "request 1" ? docs.view.home.notes : docs.view.home.typing;
        if (stood !== "Ship") becomes(it, stood);
        for (let i = 0; i < 900 && !by.boxOf(place, docs); i++) await it.pass(1);
        await it.press(by.boxOf(place, docs));
        await it.pass(20);
        assert.ok(it.keyboard.box === own.input && it.keyboard.box !== stand && !own.back);
        becomes(it, `${own.input.value()} today`);
        const caret = { start: 7, end: 7 };
        own.input.set_selected_range(caret);
        await it.pass(5000);
        assert.equal(kept(place), last);
        if (stood === "Ship") assert.deepEqual(own.input.selected_range(), caret);
      }));

// Its last letters can come while the stand-in's are given to it, so both are put together before that.
for (const place of ["question 10", "request 1"])
  for (const [ms, had, stood, typed, last] of [
    [23, "Ship", "Ship it", " today and tell them", "Ship today and tell them\nShip it"],
    [53, "Ship", "Ship it", " today and tell them", "Ship today and tell them\nShip it"],
    [90, "Ship", "Ship it", " today and tell them", "Ship today and tell them\nShip it"],
    [53, "Ship", "Ship it", "\nask Sam now", "Ship\nask Sam now\nShip it"],
    [90, "Ship\nmenu", "Ship it\nmenu", " today ok", "Ship\nmenu today ok\nShip it"],
    [53, "Ship tod", "Ship today", " now please", "Ship tod now please\nShip today"],
    [400, "Ship", "Ship it", " today", "Ship today\nShip it"],
  ])
    test(`${JSON.stringify(typed)}, typed on in Home's box for ${place}, a key every ${ms} ms, is kept once and whole beside ${JSON.stringify(stood)} of the stand-in`, () =>
      inWindow(async (it, page) => {
        const { by } = page,
          { docs } = by;
        await opens(it, page, place, "docs");
        becomes(it, had);
        await it.pass(1500);
        await it.starts();
        await it.pass(20);
        becomes(it, stood);
        for (let i = 0; i < 900 && !by.boxOf(place, docs); i++) await it.pass(1);
        await it.press(by.boxOf(place, docs));
        await it.pass(20);
        const end = it.keyboard.box.value().length;
        it.keyboard.box.set_selected_range({ start: end, end });
        await typesAt(it, typed, ms);
        await it.pass(5000);
        assert.equal(kept(place), last);
      }));

for (const place of ["question 10", "request 1"])
  test(`what you type in Home's box for ${place} is kept once where Herdr stopped the save before, and the page started over again`, () =>
    inWindow(async (it, page) => {
      const { by } = page,
        { docs } = by,
        own = () => (place === "request 1" ? docs.view.home.notes : docs.view.home.typing).own;
      await opens(it, page, place, "docs");
      becomes(it, "Ship");
      await it.pass(1500);
      await it.starts();
      await it.pass(20);
      becomes(it, "Ship tod");
      for (let i = 0; i < 2000 && !own().back; i++) await it.pass(1);
      stopsAt(isWords, "afterShared");
      assert.throws(() => own().keep());
      await it.starts();
      await it.pass(20);
      for (let i = 0; i < 900 && !by.boxOf(place, docs); i++) await it.pass(1);
      own().input.focus();
      docs.cx.notify();
      await it.pass(20);
      assert.ok(!own().back && it.keyboard?.box === own().input);
      becomes(it, `${own().input.value()}ay`);
      await it.pass(5000);
      assert.equal(kept(place), "Ship today");
    }));

// Joining both needs no save of its own: one that Herdr stopped there left what you had so far as somebody else's lines, and more of them at each try.
for (const place of ["question 10", "request 1"])
  for (const [stood, last] of [
    ["Ship", "Ship today and tell them"],
    ["Ship it", "Ship today and tell them\nShip it"],
  ])
    test(`what you type on in Home's box for ${place} is kept once beside ${JSON.stringify(stood)} of the stand-in, with the first save after that stopped`, () =>
      inWindow(async (it, page) => {
        const { by } = page,
          { docs } = by;
        await opens(it, page, place, "docs");
        becomes(it, "Ship");
        await it.pass(1500);
        await it.starts();
        await it.pass(20);
        if (stood !== "Ship") becomes(it, stood);
        for (let i = 0; i < 900 && !by.boxOf(place, docs); i++) await it.pass(1);
        await it.press(by.boxOf(place, docs));
        await it.pass(20);
        let isStopped = false;
        stopsAt((key) => isWords(key) && it.isTimer && (isStopped = true), "afterShared");
        await typesAt(it, " today and tell them", 90);
        await it.pass(6000);
        assert.ok(isStopped);
        assert.equal(kept(place), last);
        it.errors.splice(0);
      }));
