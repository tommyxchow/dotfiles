// What you type in Home's box as Herdr stopped a save right before (last-key.mjs), in a file of its own for the memory each start's copy of the code takes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { becomes, inWindow, isWords, kept, opens, stopsAt, typesAt } from "./last-key.mjs";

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
      stopsAt(isWords, "afterShared");
      becomes(it, "Ship tod");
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
    ["Ship it", "Ship it today and tell them"],
  ])
    test(`what you type on in Home's box for ${place} is kept once after ${JSON.stringify(stood)} of the stand-in, with the first save after that stopped`, () =>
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
