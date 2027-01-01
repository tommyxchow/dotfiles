// A conversation at its pin: the number it shares with its row, the card that opens on it, the dot for an answer you haven't read, and the list
// under a picture that folds once all of it is read.

import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, kids, loadMod, style, text } from "../../test/fake-host.mjs";
import { KEY, OTHER, kept, open, settle } from "../../test/doc-page.mjs";

const { setStill } = await import("../../shared/motion.js"); // The one the page has.
const SIZE = { width: 1000, height: 500 },
  BODY = "# Plan\n\nVerdict: good, nothing for you.\n\n## One\n\n![The page](page.png)\n\nWords under it.\n";
// The page on a doc with one picture, whose size is known, and a comment on a spot of it for each of `notes`.
async function pinned(notes = [], from = {}) {
  const page = await open({ body: BODY, ...from }),
    { docs, cx } = page;
  docs.height = 900;
  docs.onScreen = () => host.state.window.visible !== false; // In the tab you look at.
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

test("one that came back unsent after it was answered keeps its dot, and a press on its pin opens the answer", async () => {
  const page = await pinned(["Too tight.", "Too dark."]);
  await page.send();
  await page.answer("Too tight.", "Made it 8px.");
  const id = page.idOf("Too tight."),
    sent = (at) => {
      const all = host.state.shared["tc.docs.comments"],
        { list } = all[KEY];
      host.state.shared["tc.docs.comments"] = {
        ...all,
        [KEY]: { ...all[KEY], list: list.map((c) => ({ ...c, sent: at })) },
      };
      page.draw();
    };
  sent(undefined);
  await page.click(`small-pin-${id}`);
  assert.equal(page.docs.zoomed, null);
  assert.match(text(page.at(`small-pin-${id}-inside`)), /Made it 8px\./);
  page.leave();
  host.state.shared["tc.docs.threads"][id].seen = 0;
  sent(Date.now() + 60_000);
  assert.ok(page.has(`news-small-pin-${id}`));
});

test("the card opens at the first answer you haven't read, once, and at your words when that's the first", async () => {
  const page = await pinned(["Too tight."]);
  await page.send();
  await page.answer("Too tight.", "Made it 8px.");
  const id = page.idOf("Too tight."),
    { cards } = page.docs.pinCards,
    went = [],
    laidOut = () => cards.sized(`small-pin-${id}`, page.cx);
  cards.reveal = (i) => went.push(i);
  page.rest(id);
  laidOut();
  page.leave();
  cards.had = new Map(); // As the next opening has it.
  assert.deepEqual(went, []);
  host.state.shared["tc.docs.threads"][id].seen = 1;
  await page.answer("Too tight.", "And the row under it.");
  page.rest(id);
  assert.deepEqual(went, [], "there's nothing to scroll before it's laid out");
  laidOut();
  page.draw();
  laidOut();
  assert.deepEqual(went, [1]);
});

test("your words stay over the answers as they scroll, and many lines of them scroll too", async () => {
  const many = Array.from({ length: 7 }, (_, i) => `${i + 1}.`).join("\n"),
    page = await pinned(["Too tight.", many]);
  await page.send();
  for (const words of ["Too tight.", many]) {
    await page.answer(words, "Made it 8px.");
    const id = page.idOf(words);
    page.rest(id);
    const card = page.at(`small-pin-${id}-inside`),
      scrolls = text(find(card, `small-pin-${id}-says`));
    assert.match(text(card), /Made it 8px\./);
    assert.match(scrolls, /Made it 8px\./);
    assert.equal(scrolls.includes(words), words === many);
    page.leave();
  }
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

// ---- a reply in the card

// One answered comment with its card kept up, on the page or (`large`) on the enlarged picture, and Reply pressed in it.
async function replying({ large = false, notes = ["Too tight."], besides = null } = {}) {
  const page = await pinned(notes),
    { docs, cx } = page;
  await page.send();
  await page.answer(notes[0], "Made it 12.");
  const id = page.idOf(notes[0]),
    name = `${large ? "pin" : "small-pin"}-${id}`;
  if (large) docs.enlarge(docs.doc());
  page.draw();
  await page.click(name);
  const card = () => page.has(`${name}-inside`),
    boxes = () => findAll(page.draw(), (n) => n.elementId === "comment-box").length,
    escape = () => docs.key({ key: "escape", keystroke: "escape" }, cx),
    away = () => {
      docs.pinCards.cards.leave(name, "row", cx);
      card().handlers.on_mouse_down_out({}, cx);
    },
    said = () => [...kept().list, ...kept().drafts].filter((c) => c.on.re === id).map((c) => c.text),
    opens = () => page.click(`card-reply-${id}`);
  await besides?.(page);
  await opens();
  return { ...page, id, name, card, boxes, escape, away, said, opens };
}

for (const large of [false, true]) {
  const where = large ? "on the large picture" : "on the page";

  test(`${where}, Reply in the card opens the one box there is, in the card, and what you add is sent as a reply`, async () => {
    const page = await replying({ large });
    assert.ok(find(page.card(), "comment-box"));
    assert.equal(page.boxes(), 1, "the list doesn't have it too");
    assert.equal(page.docs.comments.box.on.re, page.id);
    page.type("Still tight at 390.");
    await page.click("comment-add");
    assert.equal(page.boxes(), 0);
    assert.match(text(page.card()), /Made it 12\.[^]*Still tight at 390\.[^]*Not sent yet/);
    const before = page.sent.length;
    await page.click(large ? "zoomed-send" : "answers-send");
    await settle(6);
    assert.match(JSON.stringify(page.sent.slice(before)), /Still tight at 390\./);
  });

  test(`${where}, what you typed waits when the card closes, and Reply goes on with it in either place`, async () => {
    for (const closes of ["escape", "away"]) {
      const page = await replying({ large });
      page.type("Still tight");
      page[closes]();
      assert.equal(page.card(), null);
      assert.equal(page.docs.comments.box, null);
      assert.deepEqual(page.said(), ["Still tight"]);
      assert.equal(Boolean(page.docs.zoomed), large, "the picture stays as it was");
      await page.click(page.name);
      assert.match(text(page.card()), /Still tight/);
      await page.opens();
      assert.equal(page.docs.comments.input.value(), "Still tight");
      page.type("Still tight at 390.");
      page.escape();
      if (large) page.escape();
      await page.click(`answer-back-${page.id}-0`);
      assert.equal(page.docs.comments.input.value(), "Still tight at 390.");
      assert.equal(page.boxes(), 1);
      assert.deepEqual(page.said(), ["Still tight at 390."]);
    }
  });

  test(`${where}, Send takes a reply that's still being typed in the card`, async () => {
    const page = await replying({ large }),
      before = page.sent.length;
    page.type("Still tight at 390.");
    await page.click(large ? "zoomed-send" : "answers-send");
    await settle(6);
    assert.match(JSON.stringify(page.sent.slice(before)), /Still tight at 390\./);
    assert.deepEqual([page.said(), page.docs.comments.box], [["Still tight at 390."], null]);
  });
}

test("a reply begun in the list goes on in the card, and the other way round", async () => {
  const page = await pinned(["Too tight."]);
  await page.send();
  await page.answer("Too tight.", "Made it 12.");
  const id = page.idOf("Too tight."),
    inCard = () => Boolean(find(page.has(`small-pin-${id}-inside`) ?? {}, "comment-box"));
  await page.click(`answer-back-${id}-0`);
  page.type("From the list");
  await page.click(`small-pin-${id}`);
  assert.equal(inCard(), false, "it's still where you opened it");
  await page.click(`card-reply-${id}`);
  assert.deepEqual([inCard(), page.docs.comments.input.value()], [true, "From the list"]);
  page.type("From the list, and the card");
  page.docs.pinCards.cards.leave(`small-pin-${id}`, "row", page.cx);
  page.has(`small-pin-${id}-inside`).handlers.on_mouse_down_out({}, page.cx);
  await page.click(`answer-back-${id}-0`);
  assert.deepEqual([inCard(), page.docs.comments.input.value()], [false, "From the list, and the card"]);
  assert.equal(kept().drafts.length + kept().list.filter((c) => c.on.re).length, 1);
});

test("Reply with nothing typed leaves nothing behind", async () => {
  for (const closes of ["escape", "away"]) {
    const page = await replying();
    page[closes]();
    assert.deepEqual([page.said(), page.boxes(), page.docs.comments.box], [[], 0, null]);
  }
});

test("Cancel takes the reply back out and keeps the card, with Undo where you are", async () => {
  const page = await replying({ large: true });
  page.type("Never mind");
  await page.click("comment-cancel");
  assert.ok(page.card());
  assert.deepEqual([page.said(), page.boxes()], [[], 0]);
  await page.click(`undo-${page.docs.zoomed.undoes}`);
  assert.deepEqual(page.said(), ["Never mind"]);
});

test("a reply you added can be changed in the card until it's sent", async () => {
  const page = await replying({ large: true });
  page.type("Stil tight");
  await page.click("comment-add");
  const reply = kept().list.find((c) => c.on.re);
  await page.click(`card-edit-${reply.id}`);
  assert.deepEqual([page.docs.comments.input.value(), Boolean(find(page.card(), "comment-box"))], ["Stil tight", true]);
  page.type("Still tight");
  await page.click("comment-add");
  assert.deepEqual(page.said(), ["Still tight"]);
  assert.ok(page.docs.zoomed && page.card());
});

test("the reply is kept however the card goes: its pin out of view, another doc, the picture closed or the next one", async () => {
  const goes = {
    "out of view": ({ docs, cx }) => {
      docs.pinCards.isAway = () => true;
      docs.pinCards.tick(docs.doc(), cx);
    },
    "another doc": ({ docs, cx }) => docs.show(OTHER, cx),
    "taken down": ({ docs, cx }) => {
      docs.pinCards.cards.reset();
      docs.pinCards.tick(docs.doc(), cx);
    },
  };
  for (const [how, go] of Object.entries(goes)) {
    const page = await replying();
    page.type("Still tight");
    go(page);
    page.draw();
    assert.deepEqual(page.said(), ["Still tight"], how);
    assert.equal(page.docs.comments.box, null, how);
  }
  const page = await replying({ large: true });
  page.type("Still tight");
  page.docs.closeImage(page.cx);
  assert.deepEqual([page.said(), page.docs.comments.box], [["Still tight"], null]);
});

test("a key typed in the card's box does nothing to the picture under it", async () => {
  const page = await replying({ large: true }),
    { docs, cx } = page;
  let steps = 0;
  docs.stepImage = () => steps++;
  docs.handle.is_focused = () => false;
  docs.key({ key: "right", keystroke: "right" }, cx);
  assert.equal(steps, 0);
});

test("a reply that waits in a folded list opens it, so it's in sight", async () => {
  const page = await read();
  page.see();
  page.back();
  assert.ok(page.fold());
  const id = page.idOf("Two.");
  await page.click(`small-pin-${id}`);
  await page.click(`card-reply-${id}`);
  page.type("One more.");
  assert.ok(page.fold(), "nothing moves as you type");
  await page.click("comment-add");
  assert.equal(page.fold(), undefined);
  assert.equal(page.rows().length, 5);
});

// ---- a card with the box in it, when something else happens

// The same with two answered comments, where `run` lets time go by, `look` is the page's next look, and `keys` says who got the keyboard last.
async function typing({ large = false, besides } = {}) {
  const page = await replying({ large, besides, notes: ["Too tight.", "Too dark."] }),
    { docs, cx } = page,
    timers = [],
    keys = { who: null };
  let now = 0;
  cx.timer.after = (ms, does) => timers.push({ at: now + ms, does });
  const run = (ms) => {
    const end = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      if (!timers.length || timers[0].at > end) break;
      const next = timers.shift();
      now = next.at;
      next.does(cx);
    }
    now = end;
  };
  docs.handle.focus = () => (keys.who = "page");
  docs.comments.input.listeners.focus({}, cx);
  page.type("Half a sentence");
  const look = () => {
      docs.pinCards.tick(docs.doc(), cx);
      docs.tickComments(docs.doc());
      docs.freeKeys();
      page.draw();
    },
    drafts = () => kept().drafts.map((d) => d.text);
  return { ...page, run, look, keys, drafts, other: page.name.replace(page.id, page.idOf("Too dark.")) };
}
for (const large of [false, true]) {
  const where = large ? "on the large picture" : "on the page";
  test(`${where}, a pointer that rests on another pin doesn't take the card you type in`, async () => {
    const page = await typing({ large });
    const row = (n) => n.elementId === `row-${page.other}` && n.handlers?.on_hover;
    findAll(page.draw(), row)[0].handlers.on_hover(true, page.cx);
    page.run(2000);
    page.look();
    assert.ok(find(page.card(), "comment-box"));
    assert.deepEqual([page.boxes(), page.keys.who], [1, null]);
  });

  test(`${where}, a card whose picture went from the doc closes, with your words as a draft and the keyboard on the page`, async () => {
    const page = await typing({ large });
    page.files["plan.md"] = BODY.replace("page.png", "another.png");
    await page.docs.load(page.cx);
    page.draw();
    page.look();
    assert.deepEqual([page.docs.comments.box, page.docs.pinCards.held, page.keys.who], [null, null, "page"]);
    assert.deepEqual(page.drafts(), ["Half a sentence"]);
  });
}

test("a card whose comment was removed in another window closes, and your reply waits", async () => {
  let two;
  const page = await typing({ besides: async (page) => (two = await page.page()) });
  two.docs.comments.remove(two.docs.doc(), page.id);
  page.draw();
  page.look();
  assert.deepEqual([page.docs.comments.box, page.docs.pinCards.held, page.keys.who], [null, null, "page"]);
  assert.deepEqual(page.drafts(), ["Half a sentence"]);
});

test("a card that something else took down gives the keyboard back to the page", async () => {
  const page = await typing();
  page.docs.pinCards.cards.reset();
  page.look();
  assert.deepEqual([page.docs.comments.box, page.keys.who], [null, "page"]);
});

test("a reply keeps the keyboard when a box was open over the large picture before it, and its Cancel has Undo at once", async () => {
  const page = await pinned(["Too tight."]),
    { docs, cx } = page;
  await page.send();
  await page.answer("Too tight.", "Made it 12.");
  const id = page.idOf("Too tight.");
  docs.enlarge(docs.doc());
  page.draw();
  docs.pickTool("box", cx);
  page.draw();
  await page.click(`pin-${id}`);
  await page.click(`card-reply-${id}`);
  let took = 0;
  docs.handle.focus = () => took++;
  docs.comments.input.listeners.focus({}, cx);
  page.type("Half a sentence");
  docs.freeKeys();
  assert.equal(took, 0);
  docs.zoomed.writes = "one from before";
  await page.click("comment-cancel");
  assert.ok(docs.zoomed.undoes && docs.zoomed.undoes !== "one from before");
});

// A page whose pointer, scroll and pins' places are made up, with two answered comments.
async function scrolling() {
  const page = await pinned(["Too tight.", "Too dark."]),
    { pinCards } = page.docs,
    view = { y: 0, top: 50, bottom: 900 };
  await page.send();
  await page.answer("Too tight.", "Made it 12.");
  await page.answer("Too dark.", "Made it lighter.");
  pinCards.view = () => ({ ...view });
  const names = ["Too tight.", "Too dark."].map((words) => `small-pin-${page.idOf(words)}`),
    on = (name) => {
      pinCards.cards.near = { id: name, box: { x: 200, y: 400, width: 18, height: 18 } };
    },
    look = () => pinCards.tick(page.docs.doc(), page.cx);
  return { ...page, pinCards, view, names, on, look };
}
test("a card doesn't go by where the pin before it stood", async () => {
  const { pinCards, view, names, on, look, ...page } = await scrolling();
  on(names[0]);
  await page.click(names[0]);
  pinCards.escape(page.cx);
  view.y = 1000;
  on(names[1]);
  page.rest(page.idOf("Too dark."));
  await page.click(`card-reply-${page.idOf("Too dark.")}`);
  look();
  assert.equal(pinCards.held, names[1]);
});

test("Reply from a card you only rested on closes with its pin too, though the pointer had left that", async (t) => {
  const { pinCards, view, names, on, look, ...page } = await scrolling(),
    was = globalThis.window.mouse_position;
  t.after(() => (globalThis.window.mouse_position = was));
  on(names[0]);
  globalThis.window.mouse_position = () => ({ x: 205, y: 405 });
  page.rest(page.idOf("Too tight."));
  globalThis.window.mouse_position = () => ({ x: 400, y: 500 });
  await page.click(`card-reply-${page.idOf("Too tight.")}`);
  look();
  assert.equal(pinCards.held, names[0]);
  view.y = 5000;
  pinCards.scrolled(page.cx);
  look();
  assert.deepEqual([pinCards.held, page.docs.comments.box], [null, null]);
});

test("a card on the large picture goes once its pin is moved or zoomed out of the window", async () => {
  const page = await typing({ large: true }),
    { zoomed } = page.docs;
  page.look();
  assert.ok(page.card());
  const { scale } = zoomed.fit();
  zoomed.room = { width: 1000, height: 800 };
  zoomed.jump({ scale: scale * 4, x: -3000, y: 0 });
  page.look();
  assert.deepEqual([page.docs.pinCards.held, page.docs.comments.box], [null, null]);
  assert.deepEqual(page.drafts(), ["Half a sentence"]);
});

test("on a zoomed picture a card stays at a pin beside the bar, where the picture goes on", async () => {
  const page = await typing({ large: true }),
    { zoomed } = page.docs,
    { scale } = zoomed.fit();
  zoomed.room = { width: 1000, height: 800, full: 900 };
  const at = (y) => zoomed.jump({ scale: scale * 8, x: 500 - 100 * scale * 8, y: y - 200 * scale * 8 });
  at(850);
  page.look();
  assert.equal(page.docs.pinCards.held, page.name);
  at(950);
  page.look();
  assert.equal(page.docs.pinCards.held, null);
});

test("text an agent adds above the picture doesn't close the card, since the page follows it", async () => {
  const page = await typing(),
    { docs } = page,
    { pinCards } = docs,
    scroll = docs.scrolls.get(KEY),
    laidOut = () => [{}, ...docs.doc().blocks].forEach((_, i) => docs.heights.set(`${KEY}|${i}`, 60));
  let y = 0;
  docs.pane = { x: 0, y: 50 };
  scroll.offset = () => ({ x: 0, y });
  scroll.viewport_size = () => ({ width: 1000, height: 850 });
  pinCards.cards.near = { id: page.name, box: { x: 200, y: 400, width: 18, height: 18 } };
  laidOut();
  pinCards.from = pinCards.standsAt(page.name);
  page.files["plan.md"] = BODY.replace("## One\n", `## One\n\n${"More words.\n\n".repeat(40)}`);
  const top = () => docs.tops(docs.doc())[docs.doc().blocks.findIndex(({ src }) => src) + 1],
    was = top();
  await docs.load(page.cx);
  y = 2400;
  pinCards.tick(docs.doc(), page.cx);
  assert.equal(pinCards.held, page.name, "what's new has no height yet");
  laidOut();
  assert.equal(top() - was, y);
  pinCards.tick(docs.doc(), page.cx);
  assert.equal(pinCards.held, page.name, "the pin is where it was");
  y += 1000;
  pinCards.tick(docs.doc(), page.cx);
  assert.equal(pinCards.held, null, "and now it's scrolled away");
});

test("an answer that comes while you're in another app isn't read, and is once you're back", async (t) => {
  const page = await pinned(["Too tight."]),
    id = page.idOf("Too tight."),
    { window } = host.state,
    look = () => page.docs.pinCards.tick(page.docs.doc(), page.cx);
  await page.send();
  await page.click(`small-pin-${id}`);
  t.after(() => Object.assign(window, { active: true, visible: true }));
  Object.assign(window, { active: false, visible: false });
  await page.answer("Too tight.", "Made it 12.");
  page.draw();
  [look(), look(), look()];
  assert.equal(threads()[id].seen, 0);
  Object.assign(window, { active: true, visible: true });
  [look(), look()];
  assert.equal(threads()[id].seen, 1);
});

test("the page behind the large picture is drawn again once the card takes the box from it", async () => {
  const page = await pinned(["Too tight."]);
  await page.send();
  await page.answer("Too tight.", "Made it 12.");
  const id = page.idOf("Too tight.");
  await page.click(`answer-back-${id}-0`);
  page.type("From the list");
  page.docs.enlarge(page.docs.doc());
  page.draw();
  const before = page.docs.behindKey;
  await page.click(`pin-${id}`);
  await page.click(`card-reply-${id}`);
  page.draw();
  assert.notEqual(page.docs.behindKey, before);
});

test("a picture in a window of its own looks after the card as the page does", async (t) => {
  const page = await pinned(["Too tight.", "Too dark."]),
    { docs, cx } = page;
  await page.send();
  await page.answer("Too tight.", "Made it 12.");
  const id = page.idOf("Too tight."),
    { showPicture } = await loadMod("../shared/ask-picture.js"),
    was = host.state.props;
  t.after(() => (host.state.props = was));
  showPicture("hq 7", { left: 392 }, { doc: { key: KEY }, index: docs.doc().blocks.findIndex(({ src }) => src) });
  const at = host.ran.findLastIndex(([name]) => name === "openOverlay");
  host.state.props = {
    part: "picture",
    ...host.ran[at][1].props,
    width: 1200,
    height: 900,
    overlay: `overlay-${at + 1}`,
  };
  const own = new docs.constructor();
  own.init(null, cx);
  await settle(8);
  Object.assign(own, { width: 1200, height: 900, imageOf: () => ({ path: "docs-images/page.png", size: SIZE }) });
  own.aloneTick(cx);
  own.render(cx);
  own.aloneTick(cx);
  find(own.render(cx), `pin-${id}`).handlers.on_click({}, cx);
  for (let i = 0; i < 3; i++) {
    own.render(cx);
    own.aloneTick(cx);
  }
  assert.equal(threads()[id].seen, 1);
});
