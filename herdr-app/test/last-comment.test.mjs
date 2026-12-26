// The worst moments for a comment you write on a doc, like the panels loading again right after a key, one case at a time, where
// comments-any-order.test.mjs comes by them once in tens of rounds or not at all.
import assert from "node:assert/strict";
import { test } from "node:test";
import { STOPPED, Window, heldIn, random } from "./any-order.mjs";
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
// What Herdr keeps, whatever becomes of its panels.
const isKept = (word) => heldIn(host.state.shared["tc.docs.comments"], word).length > 0;

for (const isNew of [false, true])
  test(`with two Docs panes, words typed right before a reload ${isNew ? "to other code" : "of the same code"} are kept`, () =>
    inWindow(async (it, { by }) => {
      await it.pass(5000);
      for (const page of by.pages) page.closes = null; // Herdr doesn't always tell a page that it goes.
      await opens(it, inPane(by, 1));
      await it.type("w1");
      await it.starts({ isNew });
      assert.ok(isKept("w1"));
      await it.pass(5000);
      assert.ok(isKept("w1"));
    }));
test("each word typed while Docs loads again is kept as it's typed, and is there when Herdr closes right then", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await opens(it, inPane(by, 1));
    await it.type("w1");
    await it.starts();
    await it.pass(20);
    await it.type("w2");
    assert.ok(isKept("w2"));
    await it.starts({ restart: true });
    assert.ok(isKept("w1") && isKept("w2"));
  }));
test("words typed while Docs loads again are still there when their doc moves to another folder meanwhile", () =>
  inWindow(async (it, { by, does }) => {
    await it.pass(5000);
    await opens(it, inPane(by, 0));
    await it.type("w1");
    await it.starts();
    await it.pass(20);
    await it.type("w2");
    await does.moves();
    await it.type("w3");
    await it.pass(8000);
    for (const word of ["w1", "w2", "w3"]) assert.ok(isKept(word), `${word} is kept`);
    assert.equal(by.pages[0].view.comments.box?.text, "w1 w2 w3");
  }));
test("a key that comes after Add closed the box is in no other box once Docs loads again", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await opens(it, inPane(by, 0));
    await it.type("w1");
    await it.pass(20);
    await it.press(it.at("comment-add", by.pages[0]));
    await it.type("w2");
    await it.starts();
    await it.type("w3");
    await it.pass(5000);
    assert.deepEqual([listNow(), draftsNow(), by.pages[0].view.comments.box], [["w1"], [], null]);
  }));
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
for (const [when, isThen] of [
  ["before the keyboard moves on", (back) => back?.to && !back.over],
  ["after it", (back) => back?.over],
])
  test(`letters that still come for the stand-in ${when} are in the comment once, also where the page looks again right then`, () =>
    inWindow(async (it, { by }) => {
      await it.pass(5000);
      await opens(it, inPane(by, 0));
      await it.type("w1");
      await it.pass(1500);
      await it.starts();
      const [page] = by.pages;
      for (let ms = 0; ms < 4000 && !isThen(page.view.wasTyping); ms++) await it.pass(1);
      const types = (box, more) => {
        const words = box.value() + more;
        box.set_value(words);
        box.set_selected_range({ start: words.length, end: words.length });
        it.tells(box, "change", page);
        page.view.comments.tick(page.view.doc());
      };
      const stand = page.view.wasTyping.left.input;
      types(stand, " w2");
      types(stand, " w3");
      types(page.view.comments.input, " w4");
      await it.pass(3000);
      assert.deepEqual([draftsNow(), page.view.comments.box.text], [["w1 w2 w3 w4"], "w1 w2 w3 w4"]);
    }));
// Another pane's words, in the draft of the comment you're in.
const otherPuts = (words) => {
  const { "tc.docs.comments": all } = host.state.shared,
    [[key, one]] = Object.entries(all);
  host.state.shared["tc.docs.comments"] = {
    ...all,
    [key]: { ...one, drafts: one.drafts.map((d) => ({ ...d, text: `${d.text} ${words}` })) },
  };
};
const spells = async (it, words) => {
  for (const letter of words) {
    const isThere = () => it.boxes.some(({ box }) => box === it.keyboard?.box);
    for (let ms = 0; ms < 2000 && !isThere(); ms += 10) await it.pass(10); // Between two reloads there's none to type in for a moment.
    const { box, panel } = it.keyboard,
      now = box.value() + letter;
    box.set_value(now);
    box.set_selected_range({ start: now.length, end: now.length });
    it.tells(box, "change", panel);
    await it.pass(20);
  }
};
const loadsFor = (it, ms) => {
  const { exec } = host.state;
  host.state.exec = async (command, ...more) => {
    if (command === "sh") await new Promise((done) => it.after(ms, done));
    return exec(command, ...more);
  };
};
for (const [how, does, left] of [
  ["another comment opened", (page) => page.view.comments.open(page.view.doc(), 2), ["w1 w2"]],
  ["that one cancelled", (page) => page.view.comments.cancel(page.view.doc()), []],
])
  test(`a letter that still comes for the stand-in with ${how} is in no other comment`, () =>
    inWindow(async (it, { by }) => {
      await it.pass(5000);
      await opens(it, inPane(by, 0));
      await it.type("w1");
      await it.pass(1500);
      await it.starts();
      const [page] = by.pages;
      for (let ms = 0; ms < 4000 && !page.view.wasTyping?.over; ms++) await it.pass(1);
      const stand = page.view.wasTyping.left.input;
      does(page);
      stand.set_value("w1 w2");
      stand.set_selected_range({ start: 5, end: 5 });
      it.tells(stand, "change", page);
      await it.pass(3000);
      assert.deepEqual([draftsNow(), page.view.comments.box?.text], [left, left.length ? "" : undefined]);
    }));
test("what you type as Docs loads again stays in one piece beside what another pane puts in the comment", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await opens(it, inPane(by, 0));
    await spells(it, "mine");
    loadsFor(it, 1500);
    await it.starts();
    await it.pass(5);
    otherPuts("OTHER");
    await spells(it, " as it loads");
    await it.pass(5000);
    assert.deepEqual(draftsNow(), ["mine OTHER as it loads"]);
  }));
test("another pane's words stay in the comment through a second reload, as the page's box has them and not the keyboard yet", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await opens(it, inPane(by, 0));
    await spells(it, "mine");
    loadsFor(it, 300);
    await it.starts();
    await spells(it, " as");
    otherPuts("OTHER");
    const back = () => by.pages[0].view.wasTyping;
    for (let ms = 0; ms < 4000 && !back()?.to; ms++) await it.pass(1);
    assert.ok(back()?.to && !back().over);
    await it.starts({ isNew: false });
    await it.pass(20);
    await spells(it, " it loads");
    await it.pass(5000);
    const [text] = draftsNow();
    for (const word of ["mine", "OTHER", "loads"]) assert.equal(text.split(word).length, 2, text);
  }));
test("a second reload right behind the first keeps the words, with no error from the box of the first", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await opens(it, inPane(by, 1));
    await it.type("w1");
    await it.starts();
    await it.starts({ isNew: false });
    await it.pass(20);
    await it.type("w2");
    await it.pass(8000);
    assert.deepEqual(draftsNow(), ["w1 w2"]);
  }));
test("words typed right before their tab closes are kept, also where Herdr doesn't tell the page that it goes", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await opens(it, inPane(by, 1));
    await it.type("w1");
    host.state.panes = host.state.panes.filter(({ pane }) => pane !== by.pages[1].pane);
    it.closes(by.pages[1]);
    await it.pass(2500);
    assert.ok(isKept("w1"));
  }));
