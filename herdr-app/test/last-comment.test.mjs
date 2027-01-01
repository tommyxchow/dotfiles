// The worst moments for a comment you write on a doc, like the panels loading again right after a key, one case at a time, where
// comments-any-order.test.mjs comes by them once in tens of rounds or not at all.
import assert from "node:assert/strict";
import { test } from "node:test";
import { STOPPED, Window, Words, heldIn, random } from "./any-order.mjs";
import { host, loadMod } from "./fake-host.mjs";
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
for (const when of ["during", "after"])
  test(`a sent comment rewritten ${when} reload keeps just the replacement`, () =>
    inWindow(async (it, { by }) => {
      await it.pass(5000);
      await adds(it, by, 0, "w1");
      const [page] = by.pages,
        doc = page.view.doc(),
        { commentsWent, unsentOn, commentsOn } = await loadMod("../shared/doc-comments.js"),
        [saved] = unsentOn(doc);
      commentsWent(doc, [saved], { at: it.now, to: "t14" });
      await it.pass(1000);
      await it.press(it.at(`edit-${saved.id}`, page));
      await it.pass(50);
      await it.press(it.at("comment-box", page));
      await it.pass(20);
      const { input } = page.view.comments;
      input.set_value("");
      it.tells(input, "change", page);
      await it.pass(700);
      await it.starts();
      await it.pass(when === "during" ? 20 : 5000);
      await it.type("w2");
      await it.pass(5000);
      assert.equal(commentsOn(doc).drafts.find((d) => d.id === saved.id)?.text, "w2");
    }));
test("clearing a saved comment during reload keeps the box empty and the saved words ready for Send", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await adds(it, by, 0, "w1");
    const [page] = by.pages,
      [saved] = Object.values(host.state.shared["tc.docs.comments"])[0].list;
    await it.press(it.at(`edit-${saved.id}`, page));
    await it.pass(50);
    await it.press(it.at("comment-box", page));
    await it.pass(20);
    await it.starts();
    await it.pass(20);
    const back = page.view.wasTyping;
    assert.equal(back.input.value(), "w1");
    back.input.set_value("");
    it.tells(back.input, "change", page);
    assert.deepEqual([listNow(), draftsNow()], [["w1"], [""]]);
    const [edit] = Object.values(host.state.shared["tc.docs.comments"])[0].drafts;
    assert.equal(edit.id, saved.id);
    const { unsentOn } = await loadMod("../shared/doc-comments.js");
    assert.deepEqual(unsentOn(page.view.doc() ?? { key: Object.keys(host.state.shared["tc.docs.comments"])[0] }), [
      saved,
    ]);
    await it.pass(5000);
    assert.equal(page.view.comments.box?.text, "");
    await it.type("w2");
    await it.pass(500);
    await it.press(it.at("comment-cancel", page));
    assert.deepEqual([listNow(), draftsNow()], [["w1"], []]);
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
// The other pane opens the comment you're typing in, and a key is still on its way to where it was. That one has it again then.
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
  assert.equal(one.view.comments.box, null, "one page at a time");
  one.view.comments.input.focus();
  it.keyboard = { box: one.view.comments.input, panel: one };
  await it.type("w2");
  one.view.comments.keep();
  assert.equal(two.view.comments.box, null);
  return { one, two };
};
test("a press on Cancel in the page that no longer has the comment open takes nothing away", () =>
  inWindow(async (it, { by }) => {
    const { two } = await inBoth(it, by);
    two.view.comments.cancel(two.view.doc());
    assert.deepEqual(draftsNow(), ["w1 w2"]);
  }));
test("words typed in the same comment in one pane and then the other are all there, and are added once", () =>
  inWindow(async (it, { by }) => {
    const { two } = await inBoth(it, by),
      [{ id }] = Object.values(host.state.shared["tc.docs.comments"])[0].drafts;
    two.view.comments.edit(two.view.doc(), id);
    two.cx.notify();
    await it.pass(20);
    await it.type("w3");
    two.view.comments.keep();
    assert.deepEqual(draftsNow(), ["w1 w2 w3"]);
    await it.type("w4");
    two.view.comments.add(two.view.doc());
    assert.deepEqual([listNow(), draftsNow()], [["w1 w2 w3 w4"], []]);
  }));
test("the box closed by its own Send stops taking keys even while the old page is still drawn", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await opens(it, inPane(by, 0));
    await it.type("w1");
    await it.pass(1500);
    const [one] = by.pages;
    one.view.comments.take(one.view.doc());
    it.draw();
    assert.equal(Boolean(await it.type("w2")), false);
    assert.deepEqual(listNow(), ["w1"]);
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
test("a new comment's first word reaches the other pane before its idle save", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await opens(it, inPane(by, 0));
    await it.type("w1");
    const { view } = inPane(by, 1);
    assert.deepEqual(
      view.comments.waiting(view.doc()).map((c) => c.text),
      ["w1"],
    );
    assert.deepEqual(draftsNow(), [], "the first key wrote immediately, leaving no save for the timer");
    await it.pass(5000);
    assert.deepEqual(draftsNow(), ["w1"]);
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
      // Stop at the write itself so the next key lands before a retry.
      for (let ms = 0; !isCut && ms < 5000; ms += 10) await it.pass(10);
      assert.ok(isCut, "no comment timer write to interrupt in five simulated seconds");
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
      input.focus();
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
test("what you type as Docs loads again and what another pane puts in the comment are two versions, both whole", () =>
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
    assert.deepEqual(draftsNow().sort(), ["mine OTHER", "mine as it loads"]);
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
for (const asItLoads of [true, false])
  test(`a page that's still loading sees its doc move${asItLoads ? "" : " right before it loads"}, so the next letter isn't on a new doc at the old path`, () =>
    inWindow(async (it, { by }) => {
      const { followMoves } = await loadMod("tc-docs/store.js");
      await it.pass(5000);
      await opens(it, inPane(by, 0));
      await spells(it, "draft");
      const doc = by.pages[0].view.doc(),
        others = by.pages[0].view.docs.filter((one) => one !== doc),
        moved = { ...doc, key: doc.key.replace("plan.md", "sub/plan.md") },
        // As another window sees it, whose list comes sooner.
        moves = () => followMoves([moved, ...others]);
      loadsFor(it, 3000);
      if (!asItLoads) moves();
      await it.starts();
      await it.pass(20);
      if (asItLoads) moves();
      await it.pass(50);
      followMoves([moved, { ...doc, hash: "another" }, ...others]);
      await spells(it, "2");
      const { [doc.key]: old, [moved.key]: now } = host.state.shared["tc.docs.comments"];
      assert.deepEqual([old, now?.drafts.map(({ text }) => text)], [undefined, ["draft2"]]);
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

const timesGone = ({ got }, word) => got.filter(({ text }) => heldIn(text, word).length).length,
  // Until it's on its way there, where it arrives whatever closes here.
  untilItGoes = async (it, press) => {
    const { hc } = host.state;
    let isOff = false;
    host.state.hc = (...given) => {
      isOff ||= given[0][0] === "send";
      return hc(...given);
    };
    await press();
    for (let ms = 0; !isOff && ms < 5000; ms += 10) await it.pass(10);
    host.state.hc = hc;
    assert.ok(isOff);
  };
test("a comment that arrived as its tab closed isn't sent again after the Inbox sent another of that doc", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await adds(it, by, 0, "w1");
    await untilItGoes(it, () => it.press(it.at("answers-send", by.pages[0])));
    it.closes(by.pages[0]);
    await adds(it, by, 1, "w2");
    by.closesSide();
    await it.pass(90_000); // Nobody is there to find out whether it arrived.
    assert.equal(timesGone(by, "w1"), 1);
    await by.opensSide();
    by.sendsFromInbox();
    await it.pass(1300);
    await it.press(it.at("answers-send", by.pages[1]));
    await it.pass(120_000);
    assert.deepEqual([timesGone(by, "w1"), timesGone(by, "w2")], [1, 1]);
  }));
test("a comment that arrived as the sidebar closed isn't sent again by a Send in the doc", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await adds(it, by, 0, "w1");
    await untilItGoes(it, by.sendsFromInbox);
    by.closesSide();
    await it.starts(); // So nothing here hears that it arrived.
    await it.pass(90_000);
    assert.equal(timesGone(by, "w1"), 1);
    await adds(it, by, 0, "w2");
    await it.press(it.at("answers-send", by.pages[0]));
    await it.pass(120_000);
    assert.deepEqual([timesGone(by, "w1"), timesGone(by, "w2")], [1, 1]);
  }));
// A page's Send that arrived as the page closed, with the sidebar closed too, so nobody has looked it up.
const isCutInPage = async (it, by, word) => {
  await adds(it, by, 0, word);
  await untilItGoes(it, () => it.press(it.at("answers-send", by.pages[0])));
  it.closes(by.pages[0]);
  await it.starts({ isNew: false }); // So nothing here hears that it arrived.
  await it.pass(90_000);
  assert.equal(timesGone(by, word), 1);
};
const cutsNow = () =>
  Object.values(host.state.shared["tc.docs.answers"]).flatMap(({ lost }) => Object.entries(lost ?? {}));
test("a comment that arrived as its tab closed isn't sent again after the sidebar came back to one of its own", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await adds(it, by, 0, "w1");
    await untilItGoes(it, by.sendsFromInbox);
    by.closesSide();
    await it.starts();
    await it.pass(90_000);
    await isCutInPage(it, by, "w2");
    await by.opensSide();
    await it.pass(36_000);
    await adds(it, by, 1, "w3");
    await it.press(it.at("answers-send", by.pages[1]));
    await it.pass(60_000);
    assert.deepEqual(
      ["w1", "w2", "w3"].map((word) => timesGone(by, word)),
      [1, 1, 1],
    );
  }));
// HQ's board can ask something of a doc that Docs itself hasn't found in it, and the doc's comments go along with that answer.
const answersFromInbox = (it, doc, isKnown = false) => {
  const side = it.panels.find((panel) => panel.view.answering),
    { answering } = side.view,
    { path } = doc,
    ask = {
      doc: isKnown ? doc : null,
      key: "q1",
      boardKey: "b1",
      id: "7",
      title: "Which one?",
      path,
      who: "hq",
      options: [{ letter: "A", label: "x", text: "x" }],
    },
    group = { id: "hq", title: null, to: { address: "t14", name: "hq" }, asks: [ask] };
  Object.assign(answering, {
    now: () => [group],
    waiting: () => [ask],
    answer: () => ({ pick: "A", note: "" }),
    spelled: (q) => q,
    link() {},
  });
  side.cx.spawn((cx) => answering.send(group, cx, ["hq|b1"]));
};
test("a comment that arrived with an answer from the Inbox as the sidebar closed isn't sent again by a Send in the doc", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await adds(it, by, 0, "w1");
    await untilItGoes(it, () => answersFromInbox(it, by.pages[0].view.doc()));
    by.closesSide();
    await it.starts();
    await it.pass(90_000);
    assert.equal(timesGone(by, "w1"), 1);
    await adds(it, by, 0, "w2");
    await it.press(it.at("answers-send", by.pages[0]));
    await it.pass(60_000);
    assert.deepEqual([timesGone(by, "w1"), timesGone(by, "w2")], [1, 1]);
  }));
test("a comment that arrived as its tab closed isn't taken along by an answer from the Inbox", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    by.closesSide();
    await isCutInPage(it, by, "w1");
    await by.opensSide();
    await it.pass(20);
    answersFromInbox(it, by.pages[0].view.doc());
    await it.pass(60_000);
    assert.equal(timesGone(by, "w1"), 1);
  }));
test("a comment removed while a reload finds out whether it arrived says after Undo that it may have", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    await adds(it, by, 0, "w1");
    await untilItGoes(it, () => it.press(it.at("answers-send", by.pages[0])));
    host.state.arrived = async () => {
      await new Promise((done) => it.after(1000, done));
      return "unknown";
    };
    await it.pass(20);
    await it.starts({ isNew: false });
    const { view } = by.pages[1],
      way = () => cutsNow().map(([key, { maybe }]) => [Words.in(key).join(), maybe]);
    for (let ms = 0; ms < 5000 && !view.doc(); ms += 10) await it.pass(10);
    const { id } = view.comments.all(view.doc())[0];
    view.comments.remove(view.doc(), id);
    assert.deepEqual(way(), [], "nobody has said how it went yet");
    await it.pass(5000);
    view.comments.undo(view.doc(), id);
    await it.pass(20);
    assert.deepEqual([listNow(), way()], [["w1"], [["w1", true]]]);
    assert.match(view.answers.failedOn(view.doc()), /may have this already/);
  }));
test("an answer that may have arrived as its tab closed isn't sent by the Inbox before it has said so", () =>
  inWindow(async (it, { by }) => {
    await it.pass(5000);
    const doc = by.pages[0].view.doc(),
      began = Date.now() - 90_000,
      mark = { sending: began, sendId: `page-${began}-0@p9`, goes: { q1: began }, words: "7A", went: {} };
    host.state.shared["tc.docs.answers"] = { [doc.key]: { ...mark, goesTo: { address: "t14", name: "hq" }, said: {} } };
    answersFromInbox(it, doc, true);
    await it.pass(100);
    assert.deepEqual(
      cutsNow().map(([key, { maybe }]) => [key, maybe]),
      [["q1", true]],
    );
    await it.pass(60_000);
    assert.deepEqual(by.got, []);
  }));
test("a send that nobody could look up says whom it was to, also where the doc goes to another session by now", async () => {
  const { endsCut } = await import("../shared/doc-answers.js"),
    old = { sending: Date.now() - 90_000, goes: { c1: 1 }, words: "x", went: {} };
  for (const mark of [
    { ...old, sendId: "page-1-0@p1", goesTo: { address: "t14", name: "Old one" } },
    { ...old, sendId: "side-1", goes: null, has: { to: { address: "t14", name: "Old one" }, goes: { c1: 1 } } },
  ]) {
    host.reset({ shared: { "tc.docs.answers": { d: mark } } });
    endsCut({ key: "d" }, { address: "t15", name: "New one" });
    assert.deepEqual(
      cutsNow().map(([key, { to, maybe }]) => [key, to, maybe]),
      [["c1", "Old one", true]],
    );
  }
});
test("a send that marks a doc says first that what another one left there may have arrived", async () => {
  const { marks } = await import("../shared/doc-answers.js"),
    goesTo = { address: "t14", name: "Old one" },
    began = Date.now() - 90_000;
  host.reset({
    shared: { "tc.docs.answers": { d: { sending: began, sendId: "page-1-0@p1", goes: { c1: 1 }, goesTo } } },
  });
  marks({ key: "d" }, { sending: Date.now(), sendId: "side-2", goes: { c2: 1 } }, goesTo);
  assert.deepEqual(
    cutsNow().map(([key]) => key),
    ["c1"],
  );
});
test("a comment you send from the Inbox goes, also where its doc is moved while that waits its turn", () =>
  inWindow(async (it, { by, does }) => {
    await it.pass(5000);
    await adds(it, by, 0, "w1");
    await untilItGoes(it, () => it.press(it.at("answers-send", by.pages[0])));
    it.closes(by.pages[0]);
    await adds(it, by, 1, "w2");
    by.sendsFromInbox();
    await it.pass(500);
    await does.moves();
    await it.pass(150_000);
    assert.deepEqual([timesGone(by, "w1"), timesGone(by, "w2")], [1, 1]);
  }));
test("a comment you send from the Inbox right after its doc moved goes, and holds up nothing after it", () =>
  inWindow(async (it, { by, does }) => {
    await it.pass(5000);
    await adds(it, by, 0, "w1");
    const was = by.pages[0].view.doc().key,
      moved = () => host.state.shared["tc.docs.moved"]?.[was],
      told = () => host.state.shared["tc.docs.commented"].some(({ key }) => key === was);
    await does.moves();
    for (let ms = 0; ms < 5000 && !moved(); ms++) await it.pass(1);
    assert.ok(moved() && told(), "the Inbox has its old place yet");
    by.sendsFromInbox();
    await it.pass(60_000);
    assert.equal(timesGone(by, "w1"), 1);
    const { answering } = it.panels.find((panel) => panel.view.answering).view;
    assert.deepEqual([...answering.talking], []);
  }));
test("why a comment you sent from the Inbox was refused still shows once its doc has moved", () =>
  inWindow(async (it, { by, does }) => {
    await it.pass(5000);
    await adds(it, by, 0, "w1");
    const was = by.pages[0].view.doc().key,
      { hc } = host.state,
      { answering } = it.panels.find((panel) => panel.view.answering).view,
      why = () => answering.commented().map((doc) => answering.commentsFailed(doc));
    host.state.hc = async (...given) => {
      if (given[0][0] === "send") throw new Error("no");
      return hc(...given);
    };
    by.sendsFromInbox();
    await it.pass(5000);
    const [said] = why();
    assert.match(said, /no/);
    await does.moves();
    for (let ms = 0; ms < 20_000 && answering.commented()[0]?.key === was; ms += 100) await it.pass(100);
    assert.notEqual(answering.commented()[0].key, was);
    assert.deepEqual(why(), [said]);
  }));
// Herdr can stop a panel's timer at any save. One was going as Docs was loaded again, and one waited behind it.
test("what a reload cut off still goes, once, at whichever save Herdr stops the page that finishes it", async () => {
  for (let nth = 0, isCut = true; isCut; nth++)
    await inWindow(async (it, { by }) => {
      const { boxes } = host.state;
      await it.pass(5000);
      await adds(it, by, 0, "w1");
      host.state.boxes = () => "draft"; // So the first one stays on its way.
      await it.press(it.at("answers-send", by.pages[0]));
      await adds(it, by, 1, "w2");
      await it.press(it.at("answers-send", by.pages[1]));
      await it.pass(1000);
      let saves = 0;
      isCut = false;
      host.refuseShared = host.afterShared = (key) => {
        if (key !== "tc.docs.answers" || !it.isTimer || saves++ !== nth) return;
        isCut = true;
        throw new Error(STOPPED);
      };
      await it.starts();
      await it.pass(3000);
      host.refuseShared = host.afterShared = null;
      host.state.boxes = boxes;
      await it.pass(150_000);
      assert.deepEqual([timesGone(by, "w1"), timesGone(by, "w2")], [1, 1], `stopped at save ${nth}`);
    });
});
