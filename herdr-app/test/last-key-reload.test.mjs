// The worst moments as the sidebar starts over (last-key.mjs), in a file of their own for the memory they take.
import assert from "node:assert/strict";
import { test } from "node:test";
import { opens, inWindow, becomes, notes, isSomewhere, restarts, secondInbox, slowBoard, hides } from "./last-key.mjs";

// With two windows both sidebars start alike, and only one of them may go on with what you were typing. That one can be hidden or close right then,
// and the other has it after all, so the cases below go together. typed-through.test.mjs does the same at random.
for (const isTwo of [false, true])
  test(`words typed on while the sidebar starts over are kept once, ${isTwo ? "with two windows" : "with one"}`, () =>
    inWindow(async (it, page) => {
      if (isTwo) await secondInbox(it);
      await it.pass(2500);
      for (const late of [300, 800]) {
        await opens(it, page, "question 10", "side");
        becomes(it, "Ship");
        await it.pass(1500);
        slowBoard(it, late);
        await it.starts();
        await it.pass(20); // The first letter comes once the window is drawn with the new copy.
        for (const letter of " today after all") {
          becomes(it, it.keyboard.box.value() + letter);
          await it.pass(90);
        }
        await it.pass(3000);
        assert.deepEqual(notes(), ["Ship today after all"], `${late} ms`);
      }
    }));
for (const place of ["question 10", "request 1"])
  for (const how of ["is hidden", "closes"])
    test(`words typed for ${place} as the sidebars start over are kept, though the other window ${how}`, () =>
      inWindow(async (it, page) => {
        const other = await secondInbox(it);
        await it.pass(2500);
        await opens(it, page, place, "side");
        becomes(it, "w1");
        await it.pass(1500);
        slowBoard(it, 600);
        await it.starts();
        if (how === "is hidden") hides(other);
        await it.pass(20);
        await it.type("w2");
        await it.pass(100);
        if (how === "closes") it.closes(other);
        await it.pass(5000);
        await restarts(it);
        assert.ok(isSomewhere(page, "w2"));
      }));
test("words typed as the sidebars start over don't come back over newer ones once the hidden window shows again", () =>
  inWindow(async (it, page) => {
    const other = await secondInbox(it);
    await it.pass(2500);
    await opens(it, page, "question 10", "side");
    becomes(it, "w1");
    await it.pass(1500);
    slowBoard(it, 600);
    await it.starts();
    const shows = hides(other);
    await it.pass(20);
    await it.type("w2");
    await it.pass(5000);
    if (!it.keyboard) await opens(it, page, "question 10", "side");
    becomes(it, "w3");
    await it.pass(9500);
    shows();
    it.isDirty = true;
    await it.pass(4000);
    assert.deepEqual(notes(), ["w3"]);
  }));
