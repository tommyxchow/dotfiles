// The worst moments as the sidebar starts over (last-key.mjs), in a file of their own for the memory they take.
import assert from "node:assert/strict";
import { test } from "node:test";
import { host } from "./fake-host.mjs";
import {
  opens,
  inWindow,
  becomes,
  notes,
  isSomewhere,
  restarts,
  secondInbox,
  slowBoard,
  hides,
  docNotes,
  inDoc,
} from "./last-key.mjs";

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
// Its box can have saved before the keyboard is back in it, and what it saved isn't added again after another start.
for (const [last, elsewhere, kept] of [
  ["Ship mor", "", "Ship mor"],
  ["Shop", "", "Shop"],
  ["Ship mor", "\nBuy", "Buy\nShip mor"],
])
  test(`${last}, typed in a doc's question box as Docs starts over again right after that saved, is kept once${elsewhere && ", with a line from elsewhere"}`, () =>
    inDoc(async (it, { disk, docs }) => {
      disk.ms = 300;
      await it.starts();
      await it.pass(20);
      becomes(it, "Ship m");
      const stand = it.keyboard.box,
        isBack = () => [...docs.view.answers.notes.values()].some(({ back }) => back);
      for (let i = 0; i < 2000 && !isBack(); i++) await it.pass(1);
      becomes(it, "Ship mo");
      docs.view.answers.keepNotes(docs.view.doc());
      assert.deepEqual([docNotes(), it.keyboard.box === stand], [["Ship mo"], true]);
      const now = JSON.stringify(host.state.shared["tc.docs.answers"]);
      host.state.shared["tc.docs.answers"] = JSON.parse(
        now.replaceAll('"Ship mo"', JSON.stringify(`Ship mo${elsewhere}`)),
      );
      await it.starts();
      await it.pass(20);
      becomes(it, last);
      await it.pass(4000);
      assert.deepEqual([docNotes(), it.keyboard.box.value()], [[kept], kept]);
    }));
// A key can still come for the stand-in once its box was closed. The answer that went stays as it went.
test("a letter that comes for a doc's question box after its answer went changes nothing of that", () =>
  inDoc(async (it, { disk, docs }) => {
    disk.ms = 300;
    await it.starts();
    await it.pass(20);
    becomes(it, "Ship t");
    const { box: stand, panel } = it.keyboard,
      back = () => [...docs.view.answers.notes.values()].find(({ back }) => back);
    for (let i = 0; i < 2000 && !back(); i++) await it.pass(1);
    assert.equal(it.keyboard.box, stand);
    const { doc, q } = back(),
      { nameOfAsked } = await import("../shared/one-box.js"); // Only here, since it needs the made-up Herdr.
    assert.ok(docs.view.answers.closeFor([nameOfAsked({ path: doc.path, key: q.key })]));
    const all = structuredClone(host.state.shared["tc.docs.answers"]);
    for (const { said } of Object.values(all))
      for (const answer of Object.values(said)) Object.assign(answer, { pick: "a", sent: it.now });
    host.state.shared["tc.docs.answers"] = all;
    stand.set_value("Ship to");
    it.tells(stand, "change", panel);
    await it.pass(4000);
    const [{ said }] = Object.values(host.state.shared["tc.docs.answers"]);
    assert.deepEqual(
      Object.values(said).map(({ note, sent }) => [note, Boolean(sent)]),
      [["Ship t", true]],
    );
  }));
