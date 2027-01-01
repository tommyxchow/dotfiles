import { test } from "node:test";
import assert from "node:assert/strict";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { InputState } from "../../test/fake-modules/gpui-base.mjs";
import { TALL, FRAME, PIECE_MS, clock, KEY, open, settled, forget, openWide } from "../../test/scrolling.fixture.mjs";

// Open beside the last paragraph above the bar. The editor and the paragraph containing it report their sizes separately.
async function commentAtFoot(t, { slow = false, late = false } = {}) {
  const lines = (n) => Array.from({ length: n }, (_, i) => `Line ${i}.`).join("\n\n"),
    body = `# Plan\n\nVerdict: needs you: one question.\n\n## First\n\n${lines(12)}\n\n## Middle\n\n${lines(slow ? 320 : 38)}\n\n## 20. Which way?\n\n- **a. List.** Recommended.\n- **b. Reader.**\n\n## Last\n`;
  let piece,
    extra = 0;
  const page = await open(
    body,
    {},
    {
      width: 1920,
      view: 1080,
      pieceMs: slow ? 2 : PIECE_MS,
      high: (i, words) => (i === 0 ? 434 : words === "First" ? 54 : 44) + (i === piece ? extra : 0),
    },
  );
  const { docs, cx } = page,
    size = (id, height) => page.at(id)[RAW].handlers.on_size_change({ width: 400, height }, cx),
    bar = (height) => size(`float-${KEY}-in`, height),
    grow = () => {
      extra = 62;
      cx.notify();
    };
  if (!slow) await page.measured();
  await page.run(14);
  piece = page.piece("Line 11.");
  bar(38);
  assert.equal(page.bottom(piece), 1016);
  docs.comments.point(true, piece - 1, cx);
  await page.frame();
  page.at(`comment-${piece - 1}`)[RAW].handlers.on_click({}, cx);
  cx.notify();
  await page.frame();
  const input = docs.comments.input;
  input.listeners.focus({}, cx);
  t.after(() => input.listeners.blur({}, cx));
  size("comment-box", 40);
  if (!late) grow();
  const check = async () => {
    await page.measured();
    await page.run(80);
    assert.equal(InputState.focused, input);
    assert.ok(page.holds(input) && docs.comments.focused);
    assert.equal(page.bottom(piece), docs.overBar(docs.doc()), "the comment stops just clear of the bar");
  };
  return { page, input, grow, bar, check };
}

test("a focused inline comment clears the bar once the rest of a long doc is measured", async (t) => {
  const { page, check } = await commentAtFoot(t, { slow: true });
  await page.run(30);
  assert.ok(page.left() > 0);
  await check();
});

test("a focused inline comment clears the bar when its paragraph reports its height late", async (t) => {
  const { page, grow, check } = await commentAtFoot(t, { late: true });
  await page.run(40);
  grow();
  await check();
});

test("a focused inline comment stays clear as the view shortens or the bar grows", async (t) => {
  const { page, bar, check } = await commentAtFoot(t);
  await check();
  page.resize(1920, 1020);
  await check();
  bar(70);
  await check();
});

for (const when of ["pending", "moving"]) {
  for (const interrupt of ["wheel", "drag", "blur", "top", "another comment"]) {
    test(`a ${when} inline comment scroll gives way to ${interrupt}`, async (t) => {
      const { page, input, bar } = await commentAtFoot(t);
      const { docs, cx } = page,
        scroll = page.scroll();
      if (when === "moving") {
        await page.until(() => scroll.y > 0);
        assert.ok(scroll.y < 60);
      } else await page.frame();
      if (interrupt === "wheel") page.wheel();
      if (interrupt === "drag") scroll.y = when === "moving" ? 120 : 12;
      if (interrupt === "blur") input.listeners.blur({}, cx);
      if (interrupt === "top") docs.toTop(docs.doc(), cx);
      if (interrupt === "another comment") docs.comments.open(docs.doc(), page.piece("Middle") - 1);
      const at = interrupt === "top" ? 0 : scroll.y;
      await page.run(45);
      bar(70);
      await page.run(60);
      assert.equal(scroll.y, at);
    });
  }
}

test("a jump while a focused inline comment waits for measurements keeps its destination", async (t) => {
  const { page } = await commentAtFoot(t, { slow: true });
  await page.run(30);
  assert.ok(page.left() > 0);
  const { docs, cx } = page;
  docs.jump(docs.doc(), page.piece("First") - 1, cx);
  await page.measured();
  await page.run(90);
  assert.equal(page.scroll().y, page.top(page.piece("First")));
  page.resize(1920, 550);
  await page.run(90);
  assert.equal(page.scroll().y, page.top(page.piece("First")));
});

test("a focused inline comment keeps the text and caret through a late resize", async (t) => {
  const { page, input, check } = await commentAtFoot(t);
  await check();
  input.set_value("A question");
  input.listeners.change({}, page.cx);
  input.set_selected_range({ start: 2, end: 4 });
  page.resize(420, 950);
  await check();
  assert.equal(input.value(), "A question");
  assert.deepEqual(input.selected_range(), { start: 2, end: 4 });
});

test("a focused inline comment finishes clear when the view shrinks during the opening scroll", async (t) => {
  const { page, check } = await commentAtFoot(t);
  await page.until(() => page.scroll().y > 0);
  page.resize(1920, 920);
  await check();
});

test("a redraw after a scrollbar drag leaves the inline comment where it was dragged", async (t) => {
  const { page } = await commentAtFoot(t);
  await page.until(() => page.scroll().y > 0);
  page.scroll().y = 120;
  page.redraw();
  await page.run(60);
  assert.equal(page.scroll().y, 120);
});

test("pressing Comment again on the same paragraph keeps its opening scroll", async (t) => {
  const { page, check } = await commentAtFoot(t);
  page.at(`comment-${page.piece("Line 11.") - 1}`)[RAW].handlers.on_click({}, page.cx);
  await check();
});

test("scrolling away from a focused inline comment wins over late measurements and resizing", async (t) => {
  const { page, check, bar } = await commentAtFoot(t);
  await check();
  page.scroll().y = 0;
  page.wheel();
  page.resize(1920, 950);
  bar(70);
  await page.run(80);
  assert.equal(page.scroll().y, 0);
});

test("On this page follows a short final section at the bottom and returns when scrolling back", async () => {
  const page = await settled(41),
    scroll = page.scroll(),
    bottom = scroll.content - TALL,
    current = () => page.docs.doc().blocks[page.docs.drawnSection.section].text;
  for (const [y, heading] of [
    [bottom, "Part 40"],
    [bottom - 20, "Part 20"],
  ]) {
    scroll.y = y;
    page.wheel();
    await page.run(20);
    assert.equal(current(), heading);
  }
});

test("On this page doesn't jump to the last section at the end of what's measured so far", async () => {
  const page = await open(1200),
    scroll = page.scroll();
  await page.frame();
  assert.ok(page.left() > 0, "most of it isn't measured yet");
  scroll.y = scroll.content - TALL;
  assert.ok(scroll.y > 0);
  const { section } = page.docs.section(page.docs.doc());
  assert.notEqual(page.docs.doc().blocks[section]?.text, "Part 1180");
});

test("On this page starts at the first section when the whole doc fits", async () => {
  const page = await settled(1);
  await page.save(() => "# Short\n\n## First\n\n## Last\n");
  await page.run(40);
  assert.ok(page.scroll().content <= TALL);
  assert.equal(page.docs.doc().blocks[page.docs.drawnSection.section].text, "First");
});

test("Find opens on a doc longer than it reads at once, and is right as soon as it's read", async () => {
  const page = await settled(1200);
  page.docs.openFind();
  page.cx.notify();
  await page.run(20); // A draw that throws fails here, as it did before Find had read anything.
  page.docs.look("Line 900 ", page.cx);
  await page.run(60);
  assert.ok(page.shows("Line 900 "));
});

// A link gives up after a while, for a doc that never comes. This one is only long, on a slow computer.
const linked = async (page) => {
  await page.run(3);
  page.docs.arriving = { question: "part-380", until: clock + 300 };
  page.cx.notify();
};
test("a link into a doc that takes long to measure waits for that, and gets to its section", async () => {
  const page = await open(400);
  await linked(page);
  await page.measured();
  await page.run(200);
  assert.equal(page.scroll().y, page.top(page.piece("Part 380")));
});

test("a link to a section near the top of a very long doc gets there before the rest is measured", async () => {
  const page = await open(400),
    first = "part-0";
  await page.run(3);
  page.docs.arriving = { section: `#${first}`, until: clock + 300 };
  page.cx.notify();
  for (let i = 0; i < 40 && page.docs.arriving; i++) await page.run(1);
  assert.equal(page.docs.arriving, null);
  assert.equal(page.docs.measured(page.docs.doc()), false, "most of it isn't measured yet");
  await page.measured();
  await page.run(200);
  assert.equal(page.scroll().y, page.top(page.piece("Part 0")));
});

test("someone who scrolls while a link still waits stays where they are", async () => {
  const page = await open(400);
  await linked(page);
  await page.run(5);
  page.scroll().y = 500;
  page.wheel();
  await page.measured();
  await page.run(200);
  assert.ok(page.scroll().y < 2000, `${page.scroll().y}`);
});

test("neither does it pull away someone who dragged the scroll bar or went to another section meanwhile", async () => {
  for (const goes of [
    (page) => (page.scroll().y = 500),
    (page) => page.docs.jump(page.docs.doc(), page.piece("Part 20") - 1, page.cx),
    (page) => page.docs.toTop(page.docs.doc(), page.cx),
  ]) {
    const page = await open(400);
    await linked(page);
    await page.run(5);
    goes(page);
    await page.measured();
    await page.run(200);
    assert.ok(page.scroll().y < 4000, `${page.scroll().y} after ${goes}`);
  }
});

test("a jump made just after a doc opens gets to its section", async () => {
  const page = await open(400);
  await page.run(3);
  const at = page.piece("Part 380");
  page.docs.jump(page.docs.doc(), at - 1, page.cx);
  await page.run(200);
  assert.equal(page.scroll().y, page.top(at));
});

test("the wheel just as a doc opens leaves the place you left it at where it opens, also after a draw that's cut off", async () => {
  const text = Array.from({ length: 400 }, (_, i) => `Line ${i} says what changed.`).join("\n\n"),
    at = [];
  for (const how of ["nothing", "the wheel", "a cut and the wheel"]) {
    const page = await openWide(`# Plan\n\n${text}\n`, { piece: 102, pieceMs: 1 }),
      { docs, cx } = page;
    await page.run(1);
    assert.equal(docs.held?.down, null, "it's on its way there");
    if (how === "a cut and the wheel") {
      const { anchors } = docs;
      docs.anchors = () => {
        throw new Error("cut off");
      };
      assert.throws(() => docs.render(cx), /cut off/);
      docs.anchors = anchors;
    }
    if (how !== "nothing") page.wheel(); // What a trackpad still had in it, too little to move the page.
    await page.run(150);
    const line = page.piece("Line 100 says");
    assert.ok(page.isUp(line), how);
    at.push(page.bottom(line));
  }
  assert.deepEqual(at, [at[0], at[0], at[0]]);
});

test("the box you type in is where it stands on screen, not where a draw that was cut off had it", async () => {
  const page = await open(500, {}, { pieceMs: 3 }),
    { docs, cx } = page;
  docs.show(KEY, cx);
  await page.run(4);
  docs.jump(docs.doc(), page.piece("Line 300 ") - 1, cx);
  await page.run(50);
  const box = () => page.piece("Line 303 ");
  docs.comments.typingAt = () => box() - 1;
  while (!([...(docs.learnt.get(KEY)?.keys() ?? [])].filter((i) => i < box()).length > 1)) await page.frame();
  const { across } = docs,
    stands = docs.typedAt(docs.doc()).down;
  docs.across = () => {
    throw new Error("cut off");
  };
  assert.throws(() => docs.render(cx), /cut off/);
  docs.across = across;
  assert.equal(docs.typedAt(docs.doc()).down, stands);
});

test("a doc is measured to its end though Herdr dropped the timers that make the next view for it", async () => {
  const page = await open(300, {}, { pieceMs: 3 }),
    { docs, cx } = page;
  docs.show(KEY, cx);
  await page.run(8);
  assert.ok(page.left() > 0);
  const old = [docs.measurer, docs.spare],
    dropped = { ...cx, timer: { ...cx.timer, after() {} } };
  docs.swapMeasurer(dropped);
  docs.swapMeasurer(dropped);
  cx.notify();
  await page.measured();
  await page.run(60);
  assert.equal(page.left(), 0);
  assert.deepEqual(
    old.map(({ gone }) => gone),
    [true, true],
    "what it had before is let go of",
  );
});

// A before and an after, one over the other, is a view of its own. Drawn again after each step of a scroll, they had Herdr lay the page out twice.
for (const view of [800, 2160])
  test(`a doc of before and after pictures draws none of them again while it's scrolled, ${view} high`, async () => {
    await forget();
    const pairs = Array.from(
        { length: 30 },
        (_, i) => `![Before: a ${i}](a${i}.png) ![After: b ${i}](b${i}.png)\n\nWhat changed in ${i}.`,
      ),
      size = { width: 1600, height: 900 },
      page = await open(
        `# Pictures\n\n${pairs.join("\n\n")}\n`,
        {},
        { view, high: (i, words) => (i ? (words ? 44 : 420) : 300) },
      ),
      { docs, cx } = page,
      doc = docs.doc();
    for (const { src } of doc.blocks)
      if (src) docs.images.set(`${doc.key}|${src}`, { hash: doc.hash, path: `docs-images/${src}`, size });
    cx.notify();
    await page.measured();
    await page.run(40);
    const steps = 50;
    Object.assign(page, { draws: 0, parts: 0 });
    for (let i = 0; i < steps; i++) {
      page.wheel();
      page.scroll().y += 60;
      await page.frame();
    }
    assert.ok(page.draws > 5, "it drew what came in");
    assert.ok(docs.pairs.views.views.size, "each in a view of its own");
    // Once in two seconds they're drawn all the same, so nothing in them stays old for long.
    const most = 4 + Math.ceil((steps * FRAME) / 2000) * (2 * Math.ceil(view / 420) + 2);
    assert.ok(page.parts <= most, `${page.parts} draws of its pairs in ${page.draws} of the page`);
    page.parts = 0;
    await page.run(40);
    assert.ok(page.parts > 0, "and as it's over");
    Object.assign(page, { draws: 0, parts: 0 });
    await page.run(60);
    assert.deepEqual([page.draws, page.parts], [0, 0], "then nothing draws");
  });
