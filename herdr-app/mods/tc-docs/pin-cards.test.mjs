// A conversation at its pin: the number it shares with its row, the card that opens on it, the dot for an answer you haven't read, and the list
// under a picture that folds once all of it is read.

import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, kids, style, text } from "../../test/fake-host.mjs";
import { KEY, OTHER, kept, open, settle } from "../../test/doc-page.mjs";

const { setStill } = await import("../../shared/motion.js"); // The one the page has.
const SIZE = { width: 1000, height: 500 },
  BODY = "# Plan\n\nVerdict: good, nothing for you.\n\n## One\n\n![The page](page.png)\n\nWords under it.\n";
// The page on a doc with one picture, whose size is known, and a comment on a spot of it for each of `notes`.
async function pinned(notes = [], from = {}) {
  const page = await open({ body: BODY, ...from }),
    { docs, cx } = page;
  docs.height = 900;
  const ready = () =>
    docs.images.set(`${KEY}|page.png`, { hash: docs.doc().hash, path: "docs-images/page.png", size: SIZE });
  docs.imageOf = ({ src }) => ({ path: `docs-images/${src}`, size: SIZE });
  ready();
  const at = page.part("The page"),
    pin = (note, x, y, more = {}) =>
      page.pin("The page", { x, y, of: [SIZE.width, SIZE.height], src: "page.png", ...more }, note);
  notes.forEach((note, i) => pin(note, 100 + 100 * i, 200));
  const idOf = (words) => kept().list.find((c) => c.text === words).id,
    draw = () => docs.render(cx),
    rest = (id, name = "small-pin") => {
      draw();
      const { cards } = docs.pinCards,
        pin = `${name}-${id}`;
      if (!page.has(`row-${pin}`)) return null;
      page.at(`row-${pin}`).handlers.on_hover(true, cx);
      if (!cards.on) return null;
      cards.warm = true;
      return find(draw(), `${pin}-inside`);
    },
    leave = () => {
      docs.pinCards.cards.reset();
      draw();
    },
    send = async () => {
      await page.click("answers-send");
      await settle(6);
    },
    answer = (words, reply) => page.says(`reply=${idOf(words)}@t22 ${reply}`),
    numberOn = (start, words) => {
      const el = find(draw(), `number-${start}-${idOf(words)}`);
      return el && text(el);
    };
  return { ...page, ready, seat: at, pin, idOf, draw, rest, leave, send, answer, numberOn };
}
const threads = () => host.state.shared["tc.docs.threads"] ?? {};

test("two comments on a picture carry the same numbers on it and under it, and one alone has none", async () => {
  const page = await pinned(["First."]);
  assert.deepEqual([page.numberOn("small-pin", "First."), page.numberOn("row-pin", "First.")], [null, null]);
  page.pin("Second.", 500, 300);
  assert.deepEqual(
    ["First.", "Second."].map((words) => [page.numberOn("small-pin", words), page.numberOn("row-pin", words)]),
    [
      ["1", "1"],
      ["2", "2"],
    ],
  );
});

test("one on the whole picture has no number, and none is skipped for it", async () => {
  const page = await pinned(["First."]);
  page.docs.comments.open(page.docs.doc(), page.seat);
  page.type("All of it.");
  page.docs.comments.add(page.docs.doc());
  page.pin("Second.", 500, 300);
  assert.equal(page.numberOn("row-pin", "All of it."), null);
  assert.deepEqual([page.numberOn("row-pin", "First."), page.numberOn("row-pin", "Second.")], ["1", "2"]);
});

test("a row says when it went and nothing about a pin or an area, which the mark beside it shows", async () => {
  const page = await pinned(["A spot."]);
  page.pin("An area.", 0, 0, { area: [300, 100, 500, 200], shape: "box" });
  await page.send();
  for (const words of ["A spot.", "An area."]) {
    const row = text(page.at(`comment-words-${page.idOf(words)}`));
    assert.match(row, /Sent /);
    assert.doesNotMatch(row, /pinned|area$/i);
  }
});

test("resting on a pin shows your words and what was answered, and the page under it stays as it is", async () => {
  const page = await pinned(["Too tight."]);
  await page.send();
  await page.answer("Too tight.", "Made it 12.");
  const id = page.idOf("Too tight.");
  const card = page.rest(id);
  assert.match(text(card), /Too tight\.[^]*Sent [^]*Nav flicker[^]*Made it 12\./);
  assert.equal(page.docs.zoomed, null);
  page.leave();
  assert.equal(page.has(`small-pin-${id}-inside`), null);
});

test("a press keeps the card up after the pointer has left, and a second press, Escape or one elsewhere closes it", async () => {
  const page = await pinned(["Too tight."]);
  await page.send();
  const id = page.idOf("Too tight."),
    { pinCards } = page.docs,
    press = () => page.click(`small-pin-${id}`),
    isUp = () => Boolean(page.has(`small-pin-${id}-inside`));
  await press();
  assert.ok(isUp());
  assert.equal(pinCards.cards.keeps(), true);
  assert.equal(page.docs.zoomed, null, "one you sent isn't written on, so the picture stays small");
  await press();
  assert.equal(pinCards.held, null);
  page.leave();
  await press();
  page.docs.key({ key: "escape", keystroke: "escape" }, page.cx);
  assert.deepEqual([isUp(), pinCards.held], [false, null]);
  await press();
  pinCards.cards.leave(`small-pin-${id}`, "row", page.cx);
  assert.ok(isUp());
  find(page.draw(), `small-pin-${id}-inside`).handlers.on_mouse_down_out({}, page.cx);
  assert.equal(pinCards.held, null);
});

test("a press on one you haven't sent goes on with it over the large picture, as before", async () => {
  const page = await pinned(["Too tight."]);
  await page.click(`small-pin-${page.idOf("Too tight.")}`);
  assert.equal(page.docs.zoomed?.path, "docs-images/page.png");
  assert.equal(page.docs.comments.input.value(), "Too tight.");
});

test("the card's pencil opens the comment's box over the large picture", async () => {
  const page = await pinned(["Too tight."]);
  await page.send();
  const id = page.idOf("Too tight.");
  page.rest(id);
  await page.click(`card-edit-${id}`);
  assert.equal(page.docs.zoomed?.path, "docs-images/page.png");
  assert.equal(page.docs.comments.box.id, id);
  assert.equal(page.docs.pinCards.cards.on, null);
});

test("a pin has a dot for an answer you haven't read, and it goes once that was read in the card or in the list", async () => {
  const page = await pinned(["Too tight.", "Wrong color."]);
  await page.send();
  await page.answer("Too tight.", "Made it 12.");
  await page.answer("Wrong color.", "Blue now.");
  const ids = ["Too tight.", "Wrong color."].map(page.idOf),
    dots = () => ids.map((id) => Boolean(find(page.draw(), `news-small-pin-${id}`)));
  assert.deepEqual(dots(), [true, true]);
  page.rest(ids[0]);
  page.docs.pinCards.tick(page.docs.doc());
  assert.deepEqual(dots(), [true, true], "not at once");
  page.docs.pinCards.tick(page.docs.doc());
  assert.deepEqual([dots(), threads()[ids[0]].seen], [[false, true], 1]);
  page.docs.comments.sawReplies([{ had: { [ids[1]]: 1 } }]);
  assert.deepEqual(dots(), [false, false]);
});

test("an answer under the card's foot isn't read until you scroll to it", async () => {
  const page = await pinned(["Too tight."]);
  await page.send();
  await page.answer("Too tight.", "Long.");
  const id = page.idOf("Too tight.");
  page.rest(id);
  const { cards } = page.docs.pinCards;
  let y = 0;
  Object.assign(cards.scroll, {
    content_size: () => ({ height: 500 }),
    viewport_size: () => ({ height: 300 }),
    offset: () => ({ y }),
  });
  for (let i = 0; i < 4; i++) page.docs.pinCards.tick(page.docs.doc());
  assert.equal(threads()[id].seen, 0);
  y = 200;
  for (let i = 0; i < 2; i++) page.docs.pinCards.tick(page.docs.doc());
  assert.equal(threads()[id].seen, 1);
});

test("a row and its pin light up together, from either of them", async () => {
  const page = await pinned(["One.", "Two."]);
  await page.send();
  const id = page.idOf("Two."),
    look = (start) => JSON.stringify(kids(find(page.draw(), `${start}-${id}`)).map((el) => style(el, "bg"))),
    plain = [look("small-pin"), look("row-pin")],
    hover = (where, on) => page.at(where).handlers.on_hover(on, page.cx);
  hover(`comment-words-${id}`, true);
  const lit = [look("small-pin"), look("row-pin")];
  assert.ok(lit.every((one, i) => one !== plain[i]));
  hover(`comment-words-${id}`, false);
  assert.deepEqual([look("small-pin"), look("row-pin")], plain);
  hover(`small-pin-${id}`, true);
  assert.deepEqual([look("small-pin"), look("row-pin")], lit);
});

// ---- a long list

const MANY = ["One.", "Two.", "Three.", "Four."];
// All of `MANY` sent, `answers` of them answered, and the doc opened anew with all of it read.
async function read(answers = MANY.length, notes = MANY) {
  const page = await pinned(notes);
  await page.send();
  for (const words of notes.slice(0, answers)) await page.answer(words, `Done: ${words}`);
  const back = () => {
    page.docs.show(OTHER, page.cx);
    page.draw();
    page.docs.show(KEY, page.cx);
    page.draw();
  };
  const see = () =>
    page.docs.comments.sawReplies([
      { had: Object.fromEntries(notes.slice(0, answers).map((words) => [page.idOf(words), 1])) },
    ]);
  const rows = () =>
    findAll(page.draw(), (n) => n.elementId?.startsWith("comment-words-")).map((n) => n.elementId.slice(14));
  const fold = () => findAll(page.draw(), (n) => n.elementId?.startsWith("comments-fold-"))[0];
  return { ...page, back, see, rows, fold };
}

test("once every answer is read, a list of more than three is one line the next time, and a press opens it", async () => {
  const page = await read();
  assert.equal(page.rows().length, 4);
  page.see();
  assert.equal(page.rows().length, 4, "nothing goes while you're reading it");
  page.back();
  assert.deepEqual([page.rows(), text(page.fold())], [[], "4 comments, all answered"]);
  setStill(true);
  await page.click(page.fold().elementId);
  assert.equal(page.rows().length, 4);
  await page.click(page.fold().elementId);
  assert.equal(page.rows().length, 0);
  setStill(false);
});

test("it says how many were answered when some weren't", async () => {
  const page = await read(3);
  page.see();
  page.back();
  assert.equal(text(page.fold()), "4 comments, 3 answered");
});

test("three stay as they are, and so does a list with an answer you haven't read, or with one you haven't sent", async () => {
  const three = await read(3, MANY.slice(0, 3));
  three.see();
  three.back();
  assert.equal(three.rows().length, 3);

  const unread = await read();
  unread.back();
  assert.equal(unread.rows().length, 4);

  const waiting = await read();
  waiting.see();
  waiting.pin("Five.", 700, 300);
  waiting.back();
  assert.equal(waiting.rows().length, 5);
});

test("an answer that comes opens the list again, and a new comment stands under the line", async () => {
  const page = await read();
  page.see();
  page.back();
  page.pin("Five.", 700, 300);
  assert.deepEqual([page.rows(), Boolean(page.fold())], [[page.idOf("Five.")], true]);
  await page.answer("Two.", "One more thing.");
  assert.equal(page.rows().length, 5);
  assert.equal(page.fold(), undefined);
});

// ---- on the large picture

test("on the large picture a pin you sent opens its conversation and Escape closes that first, then the picture", async () => {
  const page = await pinned(["Too tight.", "Wrong color."]),
    { docs, cx } = page;
  await page.send();
  await page.answer("Too tight.", "Made it 12.");
  docs.enlarge(docs.doc());
  page.draw();
  const id = page.idOf("Too tight."),
    card = () => page.has(`pin-${id}-inside`),
    escape = () => docs.key({ key: "escape", keystroke: "escape" }, cx);
  assert.equal(page.numberOn("pin", "Wrong color."), "2");
  assert.ok(find(page.draw(), `news-pin-${id}`));
  await page.click(`pin-${id}`);
  assert.match(text(card()), /Too tight\.[^]*Made it 12\./);
  escape();
  assert.deepEqual([card(), Boolean(docs.zoomed)], [null, true]);
  escape();
  assert.equal(docs.zoomed, null);
});

test("a card you keep goes with its pin: scrolled out of view, or with the doc, it's gone", async () => {
  const page = await pinned(["Too tight."]),
    { docs, cx } = page,
    { pinCards } = docs;
  await page.send();
  const name = `small-pin-${page.idOf("Too tight.")}`;
  let y = 0;
  pinCards.view = () => ({ y, top: 50, bottom: 900 });
  pinCards.cards.near = { id: name, box: { x: 200, y: 400, width: 18, height: 18 } };
  await page.click(name);
  y = 300;
  pinCards.scrolled(cx);
  pinCards.tick(docs.doc(), cx);
  assert.equal(pinCards.held, name);
  y = 380;
  pinCards.tick(docs.doc(), cx);
  assert.equal(pinCards.held, null);
  await page.click(name);
  docs.show(OTHER, cx);
  assert.deepEqual([pinCards.held, pinCards.cards.on], [null, null]);
});
