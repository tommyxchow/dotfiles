// The worst moments as the sidebar starts over twice in a row (last-key.mjs), in a file of their own for the memory they take.
import assert from "node:assert/strict";
import { test } from "node:test";
import { STOPPED } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import { opens, inWindow, becomes, notes, slowBoard } from "./last-key.mjs";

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
