// Home taking over the keyboard after a restart. A separate process from last-key-twice because each restart keeps a copy of the panels.
import assert from "node:assert/strict";
import { test } from "node:test";
import { host } from "./fake-host.mjs";
import { opens, inWindow, becomes, kept, stopsNext, typesAt } from "./last-key.mjs";

// Home draws the box with what's kept of it, and only its next look gives it the stand-in's words. A click in it before that takes the keyboard there.
for (const place of ["question 10", "request 1"])
  for (const [stood, last] of [
    ["Ship", "Ship today"],
    ["Ship it", "Ship it today"],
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

// Its last letters can come while the stand-in's are given to it, so both are put together before that. The box has the stand-in's already as it's drawn,
// unless Herdr stopped every save of those (`isStopped`), and then each goes on a line of its own.
for (const place of ["question 10", "request 1"])
  for (const [ms, had, stood, typed, last, isStopped = true] of [
    [23, "Ship", "Ship it", " today and tell them", "Ship it today and tell them", false],
    [90, "Ship\nmenu", "Ship it\nmenu", " today ok", "Ship it\nmenu today ok", false],
    [400, "Ship", "Ship it", " today", "Ship it today", false],
    [23, "Ship", "Ship it", " today and tell them", "Ship today and tell them\nShip it"],
    [53, "Ship", "Ship it", " today and tell them", "Ship today and tell them\nShip it"],
    [90, "Ship", "Ship it", " today and tell them", "Ship today and tell them\nShip it"],
    [53, "Ship", "Ship it", "\nask Sam now", "Ship\nask Sam now\nShip it"],
    [90, "Ship\nmenu", "Ship it\nmenu", " today ok", "Ship\nmenu today ok\nShip it"],
    [53, "Ship tod", "Ship today", " now please", "Ship tod now please\nShip today"],
    [400, "Ship", "Ship it", " today", "Ship today\nShip it"],
  ])
    test(`${JSON.stringify(typed)}, typed on in Home's box for ${place}, a key every ${ms} ms, is kept once and whole ${isStopped ? "beside" : "after"} ${JSON.stringify(stood)} of the stand-in`, () =>
      inWindow(async (it, page) => {
        const { by } = page,
          { docs } = by;
        await opens(it, page, place, "docs");
        becomes(it, had);
        await it.pass(1500);
        await it.starts();
        await it.pass(20);
        if (isStopped) stopsNext(99, "refuseShared");
        becomes(it, stood);
        for (let i = 0; i < 900 && !by.boxOf(place, docs); i++) await it.pass(1);
        await it.press(by.boxOf(place, docs));
        await it.pass(20);
        delete host.refuseShared;
        const end = it.keyboard.box.value().length;
        it.keyboard.box.set_selected_range({ start: end, end });
        await typesAt(it, typed, ms);
        await it.pass(5000);
        assert.equal(kept(place), last);
      }));
