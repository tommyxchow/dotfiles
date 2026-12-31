// The last keys as a box goes for good right after a panel started over, when they still come for the stand-in that had them meanwhile (keep-typing.js).
// Each start has its own copy of the code (last-key.mjs), so these are in a file of their own.
import assert from "node:assert/strict";
import { test } from "node:test";
import { host } from "./fake-host.mjs";
import {
  becomes,
  closes,
  draft,
  inWindow,
  isThere,
  kept,
  notes,
  opens,
  restarts,
  slowBoard,
  stopsAt,
} from "./last-key.mjs";

const TEXT = " the new menu today and tell them about it after all of that".repeat(9);
// A key every few milliseconds till there's no box to type in. Gives all that was typed.
const typesOut = async (it, typed) => {
  for (const letter of TEXT) {
    if (!isThere(it)) return typed;
    becomes(it, it.keyboard.box.value() + letter);
    typed += letter;
    await it.pass(3);
  }
  assert.fail("the box never went");
};
const ownOf = ({ side, docs }, place, panel) => {
  const words = panel === "side" ? { typing: side.view.inbox, notes: side.view.inbox.notes } : docs.view.home;
  return (place === "request 1" ? words.notes : words.typing).own;
};

// As on 12/31: the log said that a session has it just as its box was back, since the disk was slow.
for (const disk of [2, 5, 8])
  test(`every letter for a request is kept as a session takes it while the Inbox starts over, with the log ${disk} ms late`, () =>
    inWindow(async (it, page) => {
      await opens(it, page, "request 1", "side");
      becomes(it, "Ship");
      await it.pass(1500);
      it.slowDisk(disk);
      await it.starts();
      it.after(1, () => page.by.activity(["ask", "1", "working", "Step 1"]));
      while (!isThere(it)) await it.pass(1); // The first letter comes once the window is drawn with the new copy.
      const typed = await typesOut(it, "Ship");
      await it.pass(3000);
      assert.equal(draft(), typed);
    }));

for (const place of ["question 10", "request 1"])
  for (const panel of ["side", "docs"]) {
    for (const stops of [null, "refuseShared", "afterShared"])
      test(`keys for ${place} in ${panel} are kept as its box closes before the keyboard is back in it${stops ? `, though Herdr stops that save (${stops})` : ""}`, () =>
        inWindow(async (it, page) => {
          await opens(it, page, place, panel);
          becomes(it, "Ship");
          await it.pass(1500);
          await it.starts();
          await it.pass(20);
          const stand = it.keyboard.box;
          for (let i = 0; i < 3000 && !ownOf(page.by, place, panel).back; i++) await it.pass(1);
          assert.equal(it.keyboard.box, stand);
          ownOf(page.by, place, panel).close(true);
          becomes(it, "Ship ");
          if (stops) stopsAt((key) => /^tc\.(asks\.words|side\.answers|words\.typed)$/.test(key), stops);
          becomes(it, "Ship t");
          await it.pass(3000);
          assert.equal(it.keyboard, null, "a box that's gone doesn't get the keyboard back");
          await restarts(it);
          assert.equal(kept(place), "Ship t");
        }));
    test(`keys for ${place} in ${panel} are kept as its box is given up on`, () =>
      inWindow(async (it, page) => {
        await opens(it, page, place, panel);
        becomes(it, "Ship");
        await it.pass(1500);
        const read = host.state.readTextFile;
        if (place === "request 1") page.by.activity(["ask", "1", "working", "Step 1"]);
        else if (panel === "side") slowBoard(it, 30_000);
        else host.state.readTextFile = async (path) => (path.endsWith("/board.md") ? "## Needs you\n" : read(path)); // HQ took it off.
        await it.starts();
        await it.pass(9950);
        const typed = await typesOut(it, "Ship");
        await it.pass(25_000);
        assert.equal(kept(place), typed);
      }));
  }

// Its Send was pressed elsewhere, say, so the letter that Herdr didn't let be saved stays out of what's next.
test("a letter for a box that closed isn't saved again once its words were sent or dropped", () =>
  inWindow(async (it, page) => {
    await opens(it, page, "request 1", "side");
    becomes(it, "Ship");
    await it.pass(1500);
    const own = ownOf(page.by, "request 1", "side"),
      names = own.namesOf(own.at.ask);
    own.close(true);
    stopsAt((key) => key === "tc.asks.words");
    becomes(it, "Ship t");
    await closes(names);
    assert.equal(draft(), "Ship t");
    host.state.shared["tc.asks.words"] = { drafts: {}, pressed: [] };
    await it.pass(3000);
    assert.equal(draft(), "");
  }));
