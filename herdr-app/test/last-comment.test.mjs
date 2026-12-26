// The worst moments for a comment you write on a doc, like the panels loading again right after a key, one case at a time, where
// comments-any-order.test.mjs comes by them once in tens of rounds or not at all.
import assert from "node:assert/strict";
import { test } from "node:test";
import { STOPPED, Window, random } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import { begins } from "./your-comments.mjs";

const inWindow = async (does, more = {}) => {
  const it = new Window(random(1));
  try {
    await does(it, await begins(it, { calm: true, ...more }));
    assert.deepEqual(it.errors, []);
  } finally {
    delete host.refuseShared;
    delete host.afterShared;
    it.close();
  }
};
// Opens the box for a comment on the part that says `words`, with the keyboard in it.
const opens = async (it, { view, ...page }, words = "First") => {
  const doc = view.doc(),
    index = doc.blocks.findIndex(({ text }) => text?.includes(words)),
    part = it.at(`part-${doc.key}|${index}`, page.its);
  host.state.focused = { tab: "t1", pane: page.pane };
  part.on.on_hover(true, part.cx);
  await it.pass(20);
  await it.press(it.at(`comment-${index}`, page.its));
  await it.pass(20);
  await it.press(it.at("comment-box", page.its));
  await it.pass(20);
};
const inPane = (by, n) => ({ view: by.pages[n].view, pane: by.pages[n].pane, its: by.pages[n] });
// Writes a comment there, and adds it to the doc's.
const adds = async (it, by, n, word) => {
  await opens(it, inPane(by, n));
  await it.type(word);
  await it.pass(20);
  await it.press(it.at("comment-add", by.pages[n]));
  await it.pass(5000);
};
const draftsNow = () =>
  Object.values(host.state.shared["tc.docs.comments"] ?? {}).flatMap(({ drafts }) => drafts.map(({ text }) => text));
const listNow = () =>
  Object.values(host.state.shared["tc.docs.comments"] ?? {}).flatMap(({ list }) => list.map(({ text }) => text));
test("Remove on what the pages drew before a reload takes no comment away, since its Undo would be gone with them", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await opens(it, inPane(by, 0));
    await it.type("w1");
    await it.pass(20);
    await it.press(it.at("comment-add", by.pages[0]));
    await it.pass(100);
    const remove = it.all(({ id, on }) => on.on_click && /^remove-/.test(id ?? ""))[0];
    await it.starts();
    await it.press(remove);
    assert.deepEqual(listNow(), ["w1"]);
  }));
// Both panes have the same comment open, and one is typed in and left before the other has looked again.
const inBoth = async (it, by) => {
  await it.pass(5000);
  await opens(it, inPane(by, 0));
  await it.type("w1");
  await it.pass(1500);
  const [one, two] = by.pages,
    { id } = one.view.comments.box;
  two.view.comments.edit(two.view.doc(), id);
  two.cx.notify();
  await it.pass(20);
  // It looks again only after this.
  two.view.comments.ready = () => false;
  one.view.comments.goOn();
  await it.pass(20);
  await it.type("w2");
  one.view.comments.keep();
  return { one, two };
};
test("Cancel on a new comment takes along what the other pane just put in it, and Undo has all of it", () =>
  inWindow(async (it, { by }) => {
    const { two } = await inBoth(it, by);
    two.view.comments.cancel(two.view.doc());
    const [{ comment }] = two.view.comments.removed;
    assert.equal(comment.text, "w1 w2");
  }));
test("words typed in the same comment in both panes are both kept, and both are added", () =>
  inWindow(async (it, { by }) => {
    const { two } = await inBoth(it, by);
    two.view.comments.goOn();
    await it.pass(20);
    await it.type("w3");
    two.view.comments.keep();
    assert.deepEqual(draftsNow(), ["w1 w2 w3"]);
    await it.type("w4");
    two.view.comments.add(two.view.doc());
    assert.deepEqual([listNow(), draftsNow()], [["w1 w2 w3 w4"], []]);
  }));
test("a key that comes as the other pane sends the comment you're in is kept, as an edit of it", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await opens(it, inPane(by, 0));
    await it.type("w1");
    await it.pass(1500);
    const [one, two] = by.pages,
      { input } = one.view.comments;
    two.view.comments.take(two.view.doc());
    for (let n = 0; n < 200 && one.view.comments.box; n++) await it.pass(10);
    assert.equal(one.view.comments.box, null, "its box has closed");
    it.keyboard = { box: input, panel: one };
    await it.type("w2");
    await it.pass(1500);
    assert.deepEqual([listNow(), draftsNow()], [["w1"], ["w1 w2"]]);
  }));
for (const [does, then, left] of [
  ["erase", "", []],
  ["add to", "w1 w2", ["w1 w2"]],
])
  test(`words you ${does} right after Herdr stopped their save are as you left them, though it had kept them`, () =>
    inWindow(async (it, { by }) => {
      await it.pass(5000);
      await opens(it, inPane(by, 0));
      await it.type("w1");
      let isCut = false;
      host.afterShared = (key) => {
        if (isCut || key !== "tc.docs.comments" || !it.isTimer) return;
        isCut = true;
        throw new Error(STOPPED);
      };
      while (!isCut) await it.pass(10);
      const { box, panel } = it.keyboard;
      box.set_value(then);
      it.tells(box, "change", panel);
      await it.pass(3000);
      assert.deepEqual(draftsNow(), left);
    }));
for (const isEdit of [false, true])
  test(`${isEdit ? "an edit" : "a comment"} cancelled in one pane doesn't come back with a key that was on its way to it in the other`, () =>
    inWindow(async (it, { by }) => {
      await it.pass(5000);
      if (isEdit) await adds(it, by, 0, "w1");
      const [one, two] = by.pages,
        [was] = Object.values(host.state.shared["tc.docs.comments"] ?? {}).flatMap(({ list }) => list);
      if (isEdit) {
        one.view.comments.edit(one.view.doc(), was.id);
        one.cx.notify();
        await it.pass(20);
        await it.press(it.at("comment-box", one));
      } else await opens(it, inPane(by, 0));
      await it.type("w2");
      await it.pass(1500);
      const { input, box } = one.view.comments;
      two.view.comments.edit(two.view.doc(), box.id);
      one.view.comments.goOn();
      await it.pass(20);
      two.view.comments.cancel(two.view.doc());
      for (let n = 0; n < 200 && one.view.comments.box; n++) await it.pass(10);
      assert.equal(one.view.comments.box, null, "its box has closed");
      it.keyboard = { box: input, panel: one };
      await it.type("w3");
      await it.pass(1500);
      assert.deepEqual([listNow(), draftsNow()], [isEdit ? ["w1"] : [], []]);
    }));
test("Cancel on an edit leaves what the other pane has put in it since", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await adds(it, by, 0, "w1");
    const [one, two] = by.pages,
      { id } = Object.values(host.state.shared["tc.docs.comments"])[0].list[0];
    for (const page of [two, one]) {
      page.view.comments.edit(page.view.doc(), id);
      page.cx.notify();
      await it.pass(50);
    }
    host.state.focused = { tab: "t1", pane: one.pane };
    one.view.comments.goOn();
    await it.type("w2");
    one.view.comments.keep();
    two.view.comments.cancel(two.view.doc());
    await it.pass(1500);
    assert.deepEqual([listNow(), draftsNow()], [["w1"], ["w1 w2"]]);
  }));
