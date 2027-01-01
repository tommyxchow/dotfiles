// Marks made right on a picture in the page: with a tool on in the doc's bar, a press or a drag there is a comment, an area or ink, and its box
// opens in the card its pin has. What's typed and drawn is never lost, and a drag that comes to nothing leaves nothing.

import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, style, text } from "../../test/fake-host.mjs";
import { KEY, OTHER, kept, settle } from "../../test/doc-page.mjs";
import { BODY, SIZE, pinned } from "../../test/pictured-page.mjs";
import { until } from "../../test/patience.mjs";
import { runsOut } from "../../test/runs-out.mjs";

// The page with its picture, and a hand on it: where it presses, moves and lets go is in the picture's own pixels.
async function drawn(notes = [], from = {}) {
  const page = await pinned(notes, from),
    { docs, cx } = page,
    timers = [];
  cx.timer.after = (ms, then) => void timers.push(then);
  const place = () => page.part("The page"),
    glass = (i = place()) => find(page.draw(), `draw-on-${i}`) ?? null,
    event = (x, y, more = {}, i = undefined) => {
      const by = style(glass(i), "w") / SIZE.width,
        local = { x: x * by, y: y * by };
      return {
        local_position: local,
        position: { x: 300 + local.x, y: 100 + local.y },
        bounds: { x: 300, y: 100, width: SIZE.width * by, height: SIZE.height * by },
        pressed_button: "left",
        click_count: 1,
        ...more,
      };
    },
    down = (x, y, more, i) => glass(i).handlers["on_mouse_down left"](event(x, y, more, i), cx),
    move = (x, y, more, i) => glass(i).handlers.on_window_mouse_move(event(x, y, more, i), cx),
    up = (more = {}) => page.at("press").handlers["on_window_mouse_up left"]({ click_count: 1, ...more }, cx),
    click = (x, y) => (down(x, y), up()),
    drag = (...spots) => {
      down(...spots[0]);
      for (const spot of spots.slice(1)) move(...spot);
      up();
    };
  const escape = () => docs.key({ key: "escape", keystroke: "escape" }, cx),
    box = () => docs.comments.box,
    all = () => [...kept().list, ...kept().drafts.filter((d) => !kept().list.some((c) => c.id === d.id))],
    // The card the box is in, by the box's own pin.
    card = () => (box() ? find(page.draw(), `small-pin-${box().id}-inside`) : null),
    runs = () => timers.splice(0).forEach((then) => then(cx));
  return { ...page, place, glass, down, move, up, press: click, drag, escape, box, all, card, runs };
}
const SCRIBBLE = [
  [100, 100],
  [160, 130],
  [240, 180],
  [300, 260],
];

test("with no tool on a picture is as it was, and with one on the page says so over it and nothing enlarges", async () => {
  const page = await drawn();
  assert.equal(page.glass(), null);
  await page.click("comment-whole");
  assert.ok(style(page.glass(), "cursor_crosshair"));
  page.press(500, 250);
  let stopped = 0;
  page.glass().handlers.on_click({}, { ...page.cx, stop_propagation: () => stopped++ });
  assert.equal(stopped, 1, "or the picture under it would open large");
  assert.equal(page.docs.zoomed, null);
});

// Herdr drops the keyboard of a box that isn't drawn yet, and a card comes a moment after its pin.
test("the box gets the keyboard once its card is drawn, and only then, and never again after that", async () => {
  const page = await drawn(),
    { comments } = page.docs;
  await page.click("page-draw");
  page.drag(...SCRIBBLE);
  const { input } = comments,
    { focus } = input;
  let asked = 0;
  input.focus = () => asked++;
  const sized = (el) => findAll(el, (one) => one.handlers?.on_size_change && find(one, "comment-box"));
  const laidOut = () =>
    sized(page.card()).forEach((el) => el.handlers.on_size_change({ width: 360, height: 90 }, page.cx));
  laidOut();
  assert.equal(asked, 1);
  laidOut();
  assert.equal(asked, 1, "as another stroke makes it taller, say, with the keyboard gone elsewhere by then");
  input.focus = focus;
});

test("Comment and then a press puts a pin on that pixel, with its box in the pin's card and what you typed before in it", async () => {
  const page = await drawn();
  await page.click("comment-whole");
  page.type("Too tight here");
  page.press(400, 200);
  const { spot, kind } = page.box().on;
  assert.deepEqual([kind, spot.x, spot.y, spot.of], ["image", 400, 200, [1000, 500]]);
  assert.equal(page.docs.comments.input.value(), "Too tight here");
  assert.ok(find(page.card(), "comment-box"), "the box is in the card");
  await page.click("comment-add");
  assert.deepEqual(
    page.all().map((c) => [c.text, c.on.kind, c.on.spot.x]),
    [["Too tight here", "image", 400]],
    "once, and no other on the whole doc",
  );
});

test("a drag is an area, drawn from any corner, and one that leaves the picture ends at its edge", async () => {
  const page = await drawn();
  await page.click("comment-whole");
  page.drag([600, 300], [700, 200], [1400, -80]);
  assert.deepEqual(page.box().on.spot.area, [600, 0, 1000, 300]);
  assert.equal(page.box().on.spot.shape, "box");
  assert.ok(find(page.card(), "comment-box"));
  page.type("This part");
  await page.click("comment-add");
  page.drag([100, 100], [103, 101]);
  assert.deepEqual([page.box().on.spot.x, page.box().on.spot.y], [100, 100], "a hand that moved a little is a press");
});

test("Draw leaves ink, a second stroke goes with the first, and its words come after", async () => {
  const page = await drawn();
  await page.click("page-draw");
  page.drag(...SCRIBBLE);
  const { id } = page.box();
  assert.equal(page.box().on.spot.shape, "ink");
  assert.ok(find(page.card(), "comment-box"));
  page.drag([300, 260], [280, 200], [260, 240]);
  assert.deepEqual([page.box().id, page.box().on.spot.ink.length], [id, 2]);
  page.type("Move it here");
  await page.click("comment-add");
  assert.deepEqual(
    page.all().map((c) => [c.text, c.on.spot.ink.length]),
    [["Move it here", 2]],
  );
  page.drag([800, 100], [850, 120], [900, 180]);
  assert.notEqual(page.box().id, id, "the next one is a comment of its own, with the marker still on");
});

// The page never hears of a press on a picture, so where it is in the window comes from the pointer's moves.
test("scrolled out of view, the card goes and what you typed in it is kept", async () => {
  const page = await drawn(),
    { docs, cx } = page,
    scroll = docs.scrolls.get(KEY);
  let y = 0;
  scroll.offset = () => ({ x: 0, y });
  scroll.viewport_size = () => ({ width: 1000, height: 850 });
  page.at("docs").handlers.on_mouse_move({ bounds: { x: 0, y: 50, width: 1000, height: 900 } }, cx);
  await page.click("page-draw");
  page.drag(...SCRIBBLE);
  page.type("This gap");
  y = 2400;
  docs.pinCards.tick(docs.doc(), cx);
  assert.deepEqual([docs.pinCards.held, page.box()], [null, null]);
  assert.deepEqual(
    page.all().map((c) => [c.text, c.on.spot.ink.length]),
    [["This gap", 1]],
  );
});

test("ink with no word yet stays on the page once its card is closed, also with the marker put away, and goes on where you left it", async () => {
  const page = await drawn();
  await page.click("page-draw");
  page.drag(...SCRIBBLE);
  const { id } = page.box();
  page.escape();
  assert.equal(page.box(), null);
  assert.ok(page.has(`small-pin-${id}`), "or what you drew would be gone");
  page.escape();
  assert.ok(page.has(`small-pin-${id}`), "also with the marker put away");
  assert.equal(page.glass(), null);
  assert.deepEqual(
    page.all().map((c) => [c.id, c.on.spot.ink.length]),
    [[id, 1]],
  );
  await page.click("page-draw");
  await page.click(`small-pin-${id}`);
  assert.equal(page.box().id, id);
  page.drag([300, 260], [280, 200], [260, 240]);
  page.type("This gap");
  await page.click("comment-add");
  await page.click("answers-send");
  await until(() => page.sent.length); // It reads the picture from the disk first, for a close look at the ink.
  assert.equal(page.sent.length, 1);
  assert.deepEqual(
    page.all().map((c) => [c.id, c.on.spot.ink.length]),
    [[id, 2]],
  );
});

test("undo takes the last stroke back, and with the only one its comment", async () => {
  const page = await drawn(),
    undo = () => page.docs.key({ key: "z", keystroke: "ctrl-z" }, page.cx);
  await page.click("page-draw");
  page.drag(...SCRIBBLE);
  page.drag([300, 260], [280, 200], [260, 240]);
  undo();
  assert.equal(page.box().on.spot.ink.length, 1);
  undo();
  assert.deepEqual([page.box(), page.all()], [null, []]);
});

test("Escape lets go of what's being drawn, then closes the card, then puts the tool away", async () => {
  const page = await drawn();
  await page.click("comment-whole");
  page.type("Kept");
  page.press(400, 200);
  page.down(600, 100);
  page.move(700, 200);
  page.escape();
  page.up();
  assert.deepEqual([page.box().on.spot.x, page.docs.comments.input.value()], [400, "Kept"], "no area was made");
  page.escape();
  assert.deepEqual([page.box(), Boolean(page.glass())], [null, true]);
  page.escape();
  assert.equal(page.glass(), null);
  assert.deepEqual(
    page.all().map((c) => c.text),
    ["Kept"],
  );
});

test("the tool is put away by its own button too, and by going to another doc", async () => {
  const page = await drawn();
  await page.click("page-draw");
  assert.ok(page.glass());
  await page.click("page-draw");
  assert.equal(page.glass(), null);
  await page.click("page-draw");
  page.docs.show(OTHER, page.cx);
  page.docs.show(KEY, page.cx);
  assert.equal(page.glass(), null);
  await page.click("comment-whole");
  page.press(400, 200);
  page.type("One");
  await page.click("comment-add");
  assert.ok(page.glass(), "it stays on for the next spot");
  await page.click("comment-whole");
  assert.deepEqual([page.glass(), page.box()], [null, null]);
});

test("a comment on the whole doc that's added ends the tool, since it was about all of it", async () => {
  const page = await drawn();
  await page.click("comment-whole");
  page.type("All of it");
  await page.click("comment-add");
  assert.equal(page.glass(), null);
  assert.deepEqual(
    page.all().map((c) => c.on.kind),
    ["doc"],
  );
});

test("the box waits while a drag is under way, however slow, and goes along with its words", async () => {
  const page = await drawn();
  await page.click("whole-not");
  page.down(200, 100);
  page.docs.comments.input.listeners.blur({}, page.cx);
  page.runs();
  page.move(400, 300);
  page.runs();
  page.up();
  assert.deepEqual(page.box().on.spot.area, [200, 100, 400, 300]);
  assert.equal(page.docs.comments.input.value(), "Not this");
  assert.equal(page.all().length, 1, "and the doc has no second one");
});

test("Love it goes to the spot you press next, with its heart, and only to one", async () => {
  const page = await drawn();
  await page.click("whole-love");
  assert.equal(page.all()[0].on.kind, "doc");
  page.press(400, 200);
  assert.deepEqual(
    page.all().map((c) => [c.text, c.on.kind, c.on.spot?.x]),
    [["Love it", "image", 400]],
  );
  assert.ok(find(page.card(), "comment-box"));
  page.escape();
  assert.equal(page.glass(), null, "a press after that opens the picture again");
  assert.equal(page.all().length, 1);
});

test("Love it stays on the whole doc when the next press isn't on a picture", async () => {
  const page = await drawn();
  await page.click("whole-love");
  page.at("docs").handlers["on_mouse_down left"]({}, page.cx);
  assert.equal(page.glass(), null);
  assert.equal(page.all()[0].on.kind, "doc");
});

test("a stroke too short to be one is a pin", async () => {
  const page = await drawn();
  await page.click("page-draw");
  page.drag([400, 200], [405, 203], [406, 204]);
  const { spot } = page.box().on;
  assert.deepEqual([spot.x, spot.y, spot.ink], [400, 200, undefined]);
});

test("a doc saved halfway through a drag has the mark on the same picture, and none when that's gone", async () => {
  for (const stays of [true, false]) {
    const page = await drawn();
    await page.click("page-draw");
    page.down(...SCRIBBLE[0]);
    for (const spot of SCRIBBLE.slice(1, 3)) page.move(...spot);
    page.files["plan.md"] = stays
      ? BODY.replace("## One", "## Zero\n\nNew words.\n\n## One")
      : BODY.replace("![The page](page.png)\n\n", "");
    await page.docs.load(page.cx);
    page.draw();
    page.up();
    if (stays) {
      assert.equal(page.box().on.spot.ink.length, 1);
      assert.ok(find(page.card(), "comment-box"));
    } else assert.deepEqual([page.box(), page.all()], [null, []]);
  }
});

test("a button let go outside the window ends the drag with what was drawn by then", async () => {
  const page = await drawn();
  await page.click("page-draw");
  page.down(...SCRIBBLE[0]);
  for (const spot of SCRIBBLE.slice(1)) page.move(...spot);
  page.move(500, 400, { pressed_button: null });
  const { id, on } = page.box();
  assert.equal(on.spot.ink.length, 1);
  page.up();
  assert.deepEqual(
    [page.box().id, page.box().on.spot.ink.length],
    [id, 1],
    "and the release after it is no second mark",
  );
});

test("a press on a pin you haven't sent opens its box where you are while a tool is on", async () => {
  const page = await drawn(["Too tight."]);
  await page.click("page-draw");
  await page.click(`small-pin-${page.idOf("Too tight.")}`);
  assert.equal(page.docs.zoomed, null);
  assert.equal(page.docs.comments.input.value(), "Too tight.");
  assert.ok(find(page.card(), "comment-box"));
});

test("Cancel in the card takes the mark away with its card, and its words have an Undo", async () => {
  const page = await drawn();
  await page.click("comment-whole");
  page.press(400, 200);
  page.type("Never mind");
  await page.click("comment-cancel");
  assert.deepEqual([page.box(), page.all(), page.docs.pinCards.held], [null, [], null]);
  assert.match(text(page.draw()), /Undo/);
});

test("a video and a page that's only here to be read have no tool on their pictures, and no Draw without another", async () => {
  const page = await drawn([], { body: BODY.replace("page.png", "page.mp4") });
  assert.equal(page.has("page-draw"), null);
  await page.click("comment-whole");
  assert.equal(page.glass(), null);
  const read = await drawn();
  read.docs.doc().visits = true;
  read.docs.marking = { on: true, shape: "ink" };
  assert.equal(read.glass(), null);
});

test("of two pictures, each takes its own marks, and the second's go in its place", async () => {
  const page = await drawn([], {
    body: BODY.replace("Words under it.", "Words between.\n\n![The other](other.png)\n"),
  });
  page.docs.images.set(`${KEY}|other.png`, {
    hash: page.docs.doc().hash,
    path: "docs-images/other.png",
    size: { width: 1000, height: 500 },
  });
  const other = page.part("The other");
  await page.click("page-draw");
  page.drag(...SCRIBBLE);
  const first = page.box().id;
  page.down(100, 100, {}, other);
  page.move(300, 200, {}, other);
  page.up();
  assert.notEqual(page.box().id, first, "a stroke never joins one on another picture");
  assert.match(page.box().on.text, /other\.png/);
  assert.equal(page.box().on.spot.src, "other.png");
});

test("each side of a before and after takes the marks made on it, in its own pixels", async () => {
  const page = await drawn([], {
    body: BODY.replace("![The page](page.png)", "![Before: the page](page.png) ![After: the page](after.png)"),
  });
  page.docs.images.set(`${KEY}|after.png`, {
    hash: page.docs.doc().hash,
    path: "docs-images/after.png",
    size: SIZE,
  });
  const [before, after] = ["Before", "After"].map((name) => page.part(name));
  await page.click("page-draw");
  for (const [i, src] of [
    [after, "after.png"],
    [before, "page.png"],
  ]) {
    page.down(600, 100, {}, i);
    await settle(2);
    page.move(700, 200, {}, i);
    page.up();
    assert.equal(page.box().on.spot.src, src);
    assert.ok(find(page.card(), "comment-box"));
  }
});

test("Escape in the middle of a drag ends it, whatever still moves before the page is drawn again", async () => {
  const page = await drawn();
  await page.click("page-draw");
  page.down(100, 100);
  page.move(160, 130);
  const { on_window_mouse_move: moves } = page.glass().handlers,
    event = { local_position: { x: 90, y: 90 }, position: { x: 390, y: 190 }, pressed_button: "left" };
  page.escape();
  moves(event, page.cx);
  page.up();
  assert.deepEqual([page.box(), page.all()], [null, []]);
  assert.ok(page.glass(), "and Draw stays on");
});

test("with a tool on, a picture's corner has no buttons, and a right click still has its menu", async () => {
  const page = await drawn(),
    buttons = () => findAll(page.draw(), (n) => `${n.elementId}`.startsWith("copy-at-")).length,
    menus = () =>
      findAll(page.at(`block-${page.place()}`) ?? page.draw(), (n) => n.handlers?.["on_mouse_down right"]).length,
    had = menus();
  assert.equal(buttons(), 1);
  await page.click("page-draw");
  assert.deepEqual([buttons(), menus()], [0, had]);
});

test("a picture that scrolled away keeps no card open for a press where it was", async () => {
  const page = await drawn(),
    { docs } = page;
  await page.click("page-draw");
  page.glass().handlers.on_mouse_move({ bounds: { x: 300, y: 100, width: 800, height: 400 } }, page.cx);
  assert.ok(docs.glassAt);
  page.at("docs").handlers.on_scroll_wheel({}, page.cx);
  assert.equal(docs.glassAt, null);
});

test("a reaction isn't for a picture of a question, which Comment and Draw are", async () => {
  const page = await drawn([], {
    body: BODY.replace(
      "Words under it.",
      "Words under it.\n\n## 4. Which?\n\n- **a. One.**\n\n![Theirs](theirs.png)\n\n- **b. Two.**\n",
    ),
  });
  page.docs.images.set(`${KEY}|theirs.png`, { hash: page.docs.doc().hash, path: "docs-images/theirs.png", size: SIZE });
  const theirs = page.part("Theirs");
  await page.click("end-not");
  assert.ok(page.glass());
  assert.equal(page.glass(theirs), null);
  page.escape();
  await page.click("page-draw");
  assert.ok(page.glass(theirs));
});

test("the box for the whole doc says a picture takes it too, and only where there's one, for as long as it's open", async () => {
  const page = await drawn(),
    hint = (docs) => docs.comments.input.options?.placeholder ?? docs.comments.input.placeholder;
  await page.click("comment-whole");
  assert.equal(hint(page.docs), "Comment on the whole doc, or pick a spot on a picture");
  const { input } = page.docs.comments;
  page.type("Too tight");
  page.files["plan.md"] = BODY.replace("![The page](page.png)\n\n", "");
  await page.docs.load(page.cx);
  assert.equal(page.docs.comments.input, input, "a save that takes the picture away leaves you in the same box");
  const plain = await drawn([], { body: BODY.replace("page.png", "page.mp4") });
  await plain.click("comment-whole");
  assert.equal(hint(plain.docs), "Comment on the whole doc");
});

test("the box for the whole doc says a picture takes it too, and only where there's one, for as long as it's open", async () => {
  const page = await drawn(),
    { comments } = page.docs;
  await page.click("comment-whole");
  const { input } = comments;
  assert.equal(input, comments.inputs.marks);
  page.type("Too tight");
  page.files["plan.md"] = BODY.replace("![The page](page.png)\n\n", "");
  await page.docs.load(page.cx);
  assert.equal(comments.input, input, "a save that takes the picture away leaves you in the same box");
  const plain = await drawn([], { body: BODY.replace("page.png", "page.mp4") });
  await plain.click("comment-whole");
  assert.equal(plain.docs.comments.input, plain.docs.comments.inputs.doc);
});

// ---- what the review of 1/1 found

const PAIR = BODY.replace("![The page](page.png)", "![Before: the page](page.png) ![After: the page](after.png)"),
  TWO = BODY.replace("Words under it.", "Words between.\n\n![The other](other.png)\n");
async function withOther(body, file) {
  const page = await drawn([], { body });
  page.docs.images.set(`${KEY}|${file}`, { hash: page.docs.doc().hash, path: `docs-images/${file}`, size: SIZE });
  return page;
}
const wrote = (page) => page.all().map((c) => [c.text, c.on.kind]);

test("a reaction let go of just before the 200ms look keeps its box for the reason", async () => {
  const page = await drawn();
  await page.click("whole-not");
  page.down(200, 100);
  page.docs.comments.input.listeners.blur({}, page.cx);
  page.runs();
  page.move(400, 300);
  page.up();
  page.runs(); // Its card isn't laid out yet, so the box has no keyboard.
  assert.ok(page.box());
});
test("a Love it that's on its way to the session stays as it went", async () => {
  const page = await drawn();
  await page.click("whole-love");
  let go;
  const waits = new Promise((resolve) => (go = resolve));
  host.state.hc = async (args) => (await waits, page.sent.push(args), { code: 0, stdout: "", stderr: "" });
  page.at("answers-send").handlers.on_click({}, page.cx);
  await settle(6);
  if (page.glass()) page.press(400, 200);
  go();
  await settle(12);
  assert.match(page.sent[0].join(" "), /on the whole doc/);
  assert.equal(page.all().find((c) => c.text === "Love it").on.kind, "doc");
});
test("the words in the bar's box go to the spot, and not an earlier Love it", async () => {
  const page = await drawn();
  await page.click("whole-love");
  await page.click("whole-not");
  page.type("Not this: the gap");
  page.press(400, 200);
  assert.equal(page.box().text, "Not this: the gap");
});
test("a release Herdr stopped halfway doesn't draw the stroke twice at the next one", async () => {
  for (let nth = 1; ; nth++) {
    const page = await drawn();
    await page.click("page-draw");
    page.drag(...SCRIBBLE);
    page.down(100, 300);
    page.move(200, 320);
    page.move(300, 300);
    if (!runsOut(nth, false, () => page.up())) break;
    page.draw();
    page.up();
    page.escape();
    page.docs.comments.keepsNow();
    assert.ok(page.all().flatMap((c) => c.on.spot.ink).length <= 2, `stopped at ${nth}`);
  }
});
test("an arrow from just right of a pair's line has its box", async () => {
  const page = await withOther(PAIR, "after.png"),
    after = page.part("After");
  await page.click("page-draw");
  page.down(515, 100, {}, after);
  page.move(615, 150, {}, after);
  page.move(715, 200, {}, after);
  page.up();
  assert.ok(find(page.draw(), "comment-box"));
});
test("undo of a stroke leaves the words typed before it", async () => {
  const page = await drawn();
  await page.click("page-draw");
  await page.click("whole-not");
  page.type("Not this: far too tight");
  page.drag(...SCRIBBLE);
  page.docs.key({ key: "z", keystroke: "ctrl-z" }, page.cx);
  assert.deepEqual(
    wrote(page).map(([words]) => words),
    ["Not this: far too tight"],
  );
});
test("a stroke whose release never came is kept by a press on another picture", async () => {
  const page = await withOther(TWO, "other.png"),
    other = page.part("The other");
  await page.click("page-draw");
  page.down(...SCRIBBLE[0]);
  for (const spot of SCRIBBLE.slice(1)) page.move(...spot);
  page.down(100, 100, {}, other);
  page.move(300, 200, {}, other);
  page.up();
  page.docs.comments.keepsNow();
  assert.equal(page.all().length, 2);
});
test("a stroke is kept by another doc coming up halfway", async () => {
  const page = await drawn();
  await page.click("page-draw");
  page.down(...SCRIBBLE[0]);
  for (const spot of SCRIBBLE.slice(1)) page.move(...spot);
  page.docs.show(OTHER, page.cx);
  page.up();
  page.docs.show(KEY, page.cx);
  assert.equal(page.all().length, 1);
});

test("the same pin's box gets the keyboard each time it's opened", async () => {
  const page = await drawn(["Too tight."]),
    names = new Set();
  await page.click("page-draw");
  const pin = `small-pin-${page.idOf("Too tight.")}`;
  for (let i = 0; i < 2; i++) {
    await page.click(pin);
    const [writer] = findAll(page.card(), (one) => one.handlers?.on_size_change && find(one, "comment-box"));
    names.add(writer.elementId);
    page.escape();
  }
  assert.equal(names.size, 2, "since Herdr tells a size once for each name");
});

test("words typed on after another page's version of them stay in the box you're typing in", async () => {
  const page = await drawn(),
    { comments } = page.docs;
  await page.click("comment-whole");
  page.type("Mine");
  comments.keepsNow();
  const all = structuredClone(host.state.shared["tc.docs.comments"]);
  all[KEY].drafts[0].text = "Quite another thing";
  host.state.shared = { ...host.state.shared, "tc.docs.comments": all };
  const { input } = comments; // The one with the keyboard.
  for (const words of ["Mine too", "Mine too, and more"]) {
    input.set_value(words);
    input.listeners.change({}, page.cx);
  }
  comments.keepsNow();
  assert.ok(
    page.all().some((c) => c.text === "Mine too, and more"),
    JSON.stringify(page.all().map((c) => c.text)),
  );
});
test("ink is kept wherever Herdr stops the release, also when it's out of memory from there on", async () => {
  for (const goesOn of [false, true, "after", "since"])
    for (let nth = 1; ; nth++) {
      const page = await drawn();
      await page.click("page-draw");
      page.down(...SCRIBBLE[0]);
      for (const spot of SCRIBBLE.slice(1)) page.move(...spot);
      if (!runsOut(nth, goesOn, () => page.up())) break;
      page.draw();
      page.up();
      page.escape();
      page.docs.comments.keepsNow();
      assert.equal(page.all().length, 1, `stopped at ${nth}, ${goesOn}`);
    }
});
test("an empty box goes again after a card that went before it was laid out", async () => {
  const page = await drawn(),
    { docs, cx } = page;
  await page.click("comment-whole");
  page.press(400, 200);
  docs.pinCards.cards.reset();
  docs.pinCards.tick(docs.doc(), cx);
  page.escape();
  await page.click("comment-whole");
  docs.comments.input.listeners.blur({}, cx);
  for (let i = 0; i < 20; i++) page.runs();
  assert.equal(page.box(), null);
});
test("undo of a stroke leaves the words from the button at the doc's end", async () => {
  const page = await drawn([], {
    body: "# Plan\n\nVerdict: needs you: one question.\n\nWhy.\n\n![The page](page.png)\n\n## Two\n\nWords.\n\n## 20. Which way?\n\n- **a. The list.** Recommended: quicker.\n- **b. The reader.** Nicest.\n",
  });
  await page.click("page-draw");
  await page.click("comment-end");
  page.type("All of this is too tight");
  page.drag(...SCRIBBLE);
  page.docs.key({ key: "z", keystroke: "ctrl-z" }, page.cx);
  assert.equal(page.box().text, "All of this is too tight");
  page.docs.comments.keepsNow();
  assert.deepEqual(
    page.all().map((c) => c.text),
    ["All of this is too tight"],
  );
});
