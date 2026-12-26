import assert from "node:assert/strict";
import { test } from "node:test";
import { loadMod } from "../test/fake-host.mjs";

// Each panel's mod has a copy of the file.
const copy = () => loadMod("../shared/one-box.js"),
  box = (name) => ({ closeFor: (names) => names.includes(name) }),
  QUESTION = "question 7|agent-1";

test("a page hears that its own box was closed from another panel, once, and nothing of a box that isn't its", async () => {
  const [inbox, page, other] = await Promise.all([copy(), copy(), copy()]);
  const boxes = [box(QUESTION), box(QUESTION), box("question 8|agent-2")];
  (await copy()).joinBoxes(box("question 9|nobody's"));
  const beside = page.ownClosed(); // Two pages of one mod can be up side by side.
  [inbox, page, other].forEach((one, i) => one.joinBoxes(boxes[i]));
  const [inInbox, onPage, onOther] = [inbox, page, other].map((one) => one.ownClosed());

  inbox.closeBoxes([QUESTION]);
  assert.deepEqual([inInbox(), onPage(), beside(), onOther()], [true, true, true, false]);
  inbox.closeBoxes(["question 9|nobody's"]);
  assert.deepEqual([inInbox(), onPage(), beside(), onOther()], [false, false, false, false]);

  // Two presses before it gets to ask, the first about its box and the second about another's.
  inbox.closeBoxes([QUESTION]);
  inbox.closeBoxes(["question 8|agent-2"]);
  assert.deepEqual([onPage(), onOther()], [true, true]);

  // One that finds no box to close wakes nobody. As an update goes in, the Inbox can still be the one from before this, which wakes the pages and says nothing of whose box it was.
  page.closeBoxes(["question 10|agent-3"]);
  assert.deepEqual([onPage(), onOther()], [true, true]);
});
