import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod, findAll, style } from "../../test/fake-host.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import {
  FRAME,
  KEY,
  heightOf,
  long,
  open,
  settled,
  compared,
  PICTURE,
  TABLE,
  openWide,
} from "../../test/scrolling.fixture.mjs";

for (const [name, piece, size] of [
  ["wide pictures", PICTURE, { width: 1920, height: 1080 }],
  ["small pictures", PICTURE, { width: 300, height: 200 }],
  ["tables", TABLE],
])
  test(`no draw of a long wide doc of ${name} measures more than a few of them before its first part`, async () => {
    const page = await openWide(compared(piece), { size }),
      { docs } = page;
    let measured = 0,
      most = 0;
    for (const name of ["pictureBox", "drawnBlock"]) {
      const its = docs[name];
      docs[name] = function (...asked) {
        measured++;
        return its.apply(this, asked);
      };
    }
    const { inTime } = docs;
    docs.inTime = function (...asked) {
      most = Math.max(most, measured);
      return inTime.apply(this, asked);
    };
    while (!docs.doc() || page.left()) {
      measured = 0;
      await page.frame();
      // A picture that came in had all of them measured again.
      const [id, image] = [...docs.images][0] ?? [];
      if (id) docs.images.set(id, { ...image });
    }
    assert.ok(docs.doc().blocks.length >= 500);
    assert.ok(most > 0 && most <= 20, `one draw measured ${most} of 165`);
  });

test("a long wide doc whose tables or pictures all fit has its list of sections almost at once, also where it was left", async () => {
  for (const piece of [null, 300])
    for (const [made, size] of [[TABLE], [PICTURE, { width: 300, height: 200 }]]) {
      const page = await openWide(compared(made), { size, piece }),
        { docs } = page;
      let without = 0;
      while (!docs.doc() || page.left()) {
        await page.frame();
        if (docs.drawn && docs.listAway === KEY) without++;
      }
      assert.ok(without <= 3, `${without} frames had none, opened at ${piece}`);
      if (piece) assert.ok(page.scroll().y > 0);
    }
});

test("how tall the list of sections is comes from as many headings as fill the page, not from all of them", async () => {
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    read = (most) => {
      let seen = 0;
      const blocks = Array.from({ length: 460 }, (_, i) => ({
        kind: i % 23 ? "h3" : "h2",
        get text() {
          seen++;
          return `Heading ${i}`;
        },
      }));
      const tall = Docs.prototype.listTall.call({ listTalls: new WeakMap() }, { blocks }, most);
      return { tall, seen };
    };
  const { tall, seen } = read(700),
    more = seen - read(1).seen; // Listing them reads each of them either way.
  assert.equal(tall, 700);
  assert.ok(more > 0 && more <= 60, `it measured ${more} of 460`);
});

test("switching a draft keeps its top in place even when its height doubles", async () => {
  let height = 300;
  const page = await openWide(`${long(65)}\n\`\`\`md\n## Draft\n\`\`\`\n\n${long(40)}`, {
    high: (_i, words) => (words.includes("## Draft") ? height : 80),
  });
  await page.measured();
  await page.run(20);
  const piece = page.piece("## Draft");
  page.scroll().y = page.top(piece) - 100;
  page.wheel();
  await page.run(25);
  const before = page.bottom(piece) - height;
  page.at(`draft-${KEY}|${piece}-code`)[RAW].handlers.on_click({}, page.cx);
  height *= 2;
  await page.run(8);
  assert.equal(page.bottom(piece) - height, before);
});

test("a draft is measured out of sight as one piece without opening the picture inside", async () => {
  const page = await openWide(`${long(200)}\n\`\`\`md\n## Draft\n\n${PICTURE(8)}\n\`\`\`\n`, {
    size: { width: 1920, height: 1080 },
  });
  let saw = false;
  await page.until(
    () => page.docs.doc() && !page.left(),
    () => {
      const unseen = page.at("unseen");
      if (unseen && findAll(unseen, (n) => n.arg?.text === "Draft").length) {
        saw = true;
        assert.equal(page.pictures(), 0);
      }
    },
  );
  assert.ok(saw);
  const piece = page.piece("## Draft");
  page.scroll().y = page.top(piece) - 100;
  page.wheel();
  await page.run(5);
  assert.ok(page.at(`frame-${KEY}|${piece}-draft-1`));
});

// Its small ones were most of what a group took, so on a busy computer the draw that measured one of 18 was cut off, and the next tried it
// again (2026-12-27).
test("a group of pictures is measured without its small ones, which are there as soon as it's near the screen", async () => {
  const many = Array.from({ length: 18 }, (_, i) => PICTURE(i)).join("\n"),
    page = await openWide(`${long(200)}\n${many}\n\nThe end.\n`, { size: { width: 1920, height: 1080 } }),
    { docs } = page,
    small = (el) => findAll(el, ({ elementId }) => elementId?.startsWith("group-to-")).length,
    foot = (el) => findAll(el, ({ elementId }) => elementId?.startsWith("foot-"))[0];
  let measured = null;
  while (!docs.doc() || page.left()) {
    await page.frame();
    const unseen = page.at("unseen");
    if (unseen && foot(unseen)) measured = { small: small(unseen), high: style(foot(unseen), "h") };
  }
  assert.ok(measured, "it was measured out of sight");
  assert.equal(measured.small, 0);
  assert.equal(docs.groups.small.size, 18, "their copies are made by the time they show");
  await page.run(2); // The page is drawn once more with the last of the heights.
  page.scroll().y = page.top(docs.doc().blocks.findIndex(({ kind }) => kind === "image") + 1) - 100;
  page.wheel();
  await page.run(5);
  const shown = page.at(`scroll-${KEY}`);
  assert.equal(small(shown), 18);
  assert.equal(style(foot(shown), "h"), measured.high, "nothing moves as it comes in");
});

test("in a pane too narrow for the small ones no copies are made of them", async () => {
  const many = Array.from({ length: 18 }, (_, i) => PICTURE(i)).join("\n"),
    page = await openWide(`${long(60)}\n${many}\n\nThe end.\n`, { size: { width: 1920, height: 1080 } });
  page.docs.width = 480;
  await page.run(2);
  await page.measured();
  assert.equal(page.docs.groups.small.size, 0);
});

test("a draw cut off while it measures leaves the small pictures of whatever is drawn next alone", async () => {
  const page = await openWide(long(5));
  page.docs.groups.measures = page.docs.pairs.measures = true; // Where Herdr stops it, nothing after it runs.
  page.docs.show("home", page.cx);
  await page.run(2);
  assert.equal(page.docs.here(), "home");
  assert.equal(page.docs.groups.measures || page.docs.pairs.measures, false);
});

test("a part scrolled to is never on the page and out of sight at once, which would give its field the keyboard twice", async () => {
  const page = await open(400, {}, { pieceMs: 3 }),
    { docs } = page,
    // What was drawn out of sight last, once the page has room for it: while it scrolls nothing else is drawn there.
    there = () => docs.aside.parts.find((i) => i > 40 && docs.heights.has(`${KEY}|${i}`));
  docs.show(KEY, page.cx);
  for (let i = 0; !there(); i++) {
    assert.ok(i < 600 && page.left(), "the page catches up while there's more to measure");
    await page.frame();
  }
  const part = there(),
    words = docs.doc().blocks[part - 1].text,
    { measurer } = docs;
  page.wheel();
  page.scroll().y = docs.tops(docs.doc())[part] - 300;
  page.cx.notify();
  await page.run(20); // The page model sees that no part is in both.
  assert.ok(page.shows(words));
  assert.notEqual(docs.measurer, measurer, "what was in there is gone");
  await page.measured();
  assert.equal(page.left(), 0);
});

test("the list of sections is there soon after a jump made while a long wide doc opens", async () => {
  const page = await openWide(compared(TABLE)),
    { docs } = page;
  await page.run(3);
  docs.jump(
    docs.doc(),
    docs.doc().blocks.findIndex(({ text }) => text === "Part 104"),
    page.cx,
  );
  let without = 0;
  while (page.left()) {
    await page.frame();
    if (docs.listAway === KEY) without++;
  }
  assert.ok(without <= 8, `${without} frames had none`);
});

test("whether a doc is mostly to look at is settled by a few dozen of its tables", async () => {
  const { forLooking } = await loadMod("tc-docs/looking.js");
  for (const [columns, cell, looks] of [
    [9, "A long name of a column", true],
    [2, "No", false], // Ones that fit are text like the rest.
  ]) {
    const read = new Set(),
      row = (words) => `| ${`${words} | `.repeat(columns)}`,
      tables = Array.from({ length: 165 }, () => ({
        kind: "table",
        get text() {
          read.add(this);
          return [cell, "---", cell].map(row).join("\n");
        },
      }));
    assert.equal(forLooking(tables), looks);
    assert.ok(read.size <= 40, `it read ${read.size} of 165`);
  }
});

test("a long doc of pictures set wide opens where it was read, and stays there while its pictures come in", async () => {
  const line = "Line 100 says what changed.",
    page = await openWide(compared(PICTURE), { piece: 300 }),
    { docs } = page;
  await page.run(8);
  assert.ok(page.left() > 0, "most of it isn't measured yet");
  while (page.left()) {
    assert.ok(page.shows(line));
    assert.ok(!page.blank());
    await page.frame();
  }
  const doc = docs.doc();
  for (const { src } of doc.blocks.filter(({ kind }) => kind === "image")) {
    docs.images.set(`${KEY}|${src}`, { hash: doc.hash, path: src, size: { width: 3840, height: 1000 } });
    page.cx.notify();
    await page.frame();
    assert.ok(page.shows(line));
  }
  await page.run(40);
  assert.equal(docs.listAway, KEY, "the list of sections is out of a wide picture's way");
});

test("pictures that are read out of sight wait for the page's next draw, and none of them asks for one", async () => {
  const page = await openWide(compared(PICTURE), { width: 1300, pieceMs: 3 }),
    { docs } = page;
  let asked = 0;
  const { pictureNews } = docs;
  docs.pictureNews = function (cx) {
    asked++;
    return pictureNews.call(this, cx);
  };
  let frames = 0;
  while ((page.left() || docs.pieces.span?.rest) && frames++ < 3000) await page.frame();
  assert.equal(page.left(), 0);
  assert.ok(asked < 12, `${asked} of 165 asked for a draw`); // Those on screen.
  assert.ok(
    page.draws <= 12 + (2 * frames * FRAME) / 700,
    `the page was drawn ${page.draws} times in ${frames} frames`,
  );
  // What came is what's drawn there later.
  docs.jump(docs.doc(), page.piece("Line 120 ") - 1, page.cx);
  await page.run(60);
  assert.ok(page.shows("Line 120 ") && !page.blank());
});

test("a part Herdr never has the time to draw is given a guess after three tries, and the rest is measured all the same", async () => {
  const page = await open(120),
    { docs } = page,
    { view: measurer } = docs.measurer,
    { parts } = measurer;
  let tries = 0;
  // Where Herdr stops a draw nothing after it runs, so what it was at stays noted.
  measurer.parts = (t, cx, motion) => {
    const { onlyTall } = docs;
    docs.onlyTall = (draw) => {
      if (docs.aside.parts.at(-1) === 70) {
        tries++;
        throw new Error("cut off");
      }
      return onlyTall.call(docs, draw);
    };
    try {
      return parts(t, cx, motion);
    } catch {
      return [];
    } finally {
      docs.onlyTall = onlyTall;
    }
  };
  docs.show(KEY, page.cx);
  await page.measured();
  assert.equal(page.left(), 0);
  assert.ok(tries >= 3 && tries < 12, `${tries} tries`);
  await page.run(4);
  page.docs.jump(docs.doc(), 69, page.cx);
  await page.run(30);
  assert.equal(
    docs.heights.get(`${KEY}|70`),
    heightOf(70, docs.doc().blocks[69].text),
    "on screen it says how tall it is",
  );
});

test("on a slow computer no draw measures a long doc for so long that Herdr cuts it off, and all of it is still measured", async () => {
  const page = await open(300, {}, { pieceMs: 3 });
  page.docs.show(KEY, page.cx);
  await page.measured();
  assert.equal(page.left(), 0);
  assert.ok(Math.max(...page.took) < 45, `the longest took ${Math.max(...page.took)} ms, with 50 the limit`);
});

test("on a slow computer a jump across a long doc isn't cut off for drawing both ends of it, and gets there", async () => {
  const page = await open(300, {}, { pieceMs: 2.4 });
  page.docs.show(KEY, page.cx);
  await page.measured();
  page.took.length = 0;
  page.docs.jump(page.docs.doc(), page.piece("Line 200 ") - 1, page.cx);
  await page.run(60);
  assert.ok(page.shows("Line 200 "), "it's there");
  assert.equal(page.blank(), false, "with nothing missing on screen");
  assert.ok(Math.max(...page.took) < 45, `the longest took ${Math.max(...page.took)} ms, with 50 the limit`);
});

test("a page at rest draws nothing, with a picture open too", async () => {
  const page = await settled(100);
  let drawn = page.draws;
  await page.run(120);
  assert.ok(page.draws - drawn <= 1, `${page.draws - drawn} draws`);
  page.docs.pieces.movedAt = Date.now();
  page.docs.comments.over = 3;
  page.cx.notify();
  await page.frame();
  page.docs.openImage({ path: "/x.png", size: { width: 900, height: 500 }, alt: "x" });
  page.cx.notify();
  await page.run(30);
  drawn = page.draws;
  await page.run(120);
  assert.ok(page.draws - drawn <= 1, `${page.draws - drawn} draws under a picture`);
});

// The pieces drawn while `work` goes on, by how often each was.
async function drawnIn(page, work) {
  const drawn = new Map(),
    { seated } = page.docs;
  page.docs.seated = (t, doc, i, ...rest) => {
    const { text } = doc.blocks[i];
    drawn.set(text, (drawn.get(text) ?? 0) + 1);
    return seated.call(page.docs, t, doc, i, ...rest);
  };
  await work();
  delete page.docs.seated;
  return drawn;
}

test("a save draws what it changed and what's on screen, and not all of a long doc again", async () => {
  const page = await settled(600);
  let was = page.draws;
  const drawn = await drawnIn(page, async () => {
    await page.save((text) => text.replace("Line 300 ", "One line more.\n\nLine 300 again "));
    await page.run(80);
  });
  assert.ok(page.draws - was < 20, `${page.draws - was} draws`);
  assert.ok(drawn.size < 100, `${drawn.size} pieces of 630`);
  assert.ok(drawn.has("One line more."));
  assert.equal(page.left(), 0, "all of it is measured");
  assert.deepEqual(
    page.docs.tops(page.docs.doc()),
    Array.from({ length: page.docs.doc().blocks.length + 2 }, (_, i) => page.top(i)),
    "each is where it really is",
  );
});

test("saves on screen, of every size, leave a page that's all measured, right and at rest", async () => {
  const page = await settled(120);
  let seed = 7;
  const roll = (n) => (seed = (seed * 48271) % 2147483647) % n,
    // Words that make a part as tall as one of five, so a new one is often as tall as what was there.
    words = () => `New ${"x".repeat(roll(5))}${roll(3) ? "" : " and more"}`;
  for (let i = 0; i < 40; i++) {
    await page.save((text) => {
      const parts = text.split("\n\n"),
        at = 2 + roll(14);
      if (roll(4)) parts.splice(at, roll(2), words());
      else parts.splice(at, 1);
      return parts.join("\n\n");
    });
    await page.run(100); // Past the second it holds what's being read for.
    const said = `after save ${i}`;
    assert.ok(page.docs.measured(page.docs.doc()), said);
    assert.deepEqual(
      page.docs.tops(page.docs.doc()),
      Array.from({ length: page.docs.doc().blocks.length + 2 }, (_, i) => page.top(i)),
      said,
    );
    const was = page.draws;
    await page.run(60);
    assert.ok(page.draws - was < 10, `${page.draws - was} draws at rest ${said}`); // It counts as read after a while, once.
  }
});

test("a doc that's missing from one read and comes back longer has a box of its own for each part", async () => {
  const page = await settled(30),
    { docs } = page,
    boxes = () => docs.doc().blocks.map((_block, i) => docs.boxOf(docs.doc(), i + 1));
  await page.save((text) => text.replace(/Line 3 [^]*?(?=Line 9 )/, ""));
  await page.run(20);
  docs.keepHeights([]);
  docs.docs = [];
  await page.save((text) => `${text}\n${long(30)}`);
  await page.run(20);
  assert.equal(new Set(boxes()).size, docs.doc().blocks.length);
});

test("a picture still being read when its doc is saved is asked for again, though it's out of sight", async () => {
  const page = await open(300);
  await page.save((text) => `${text}\n![A house](house.png)\n`);
  await page.measured();
  await page.run(40);
  const { docs } = page,
    id = `${KEY}|house.png`;
  // As it is while the file is read, and as the next load leaves it.
  docs.images.set(id, { loading: true, reading: false, hash: null, path: null });
  await page.save((text) => text.replace("Line 3 ", "Line 3 again "));
  await page.run(80);
  assert.equal(docs.loading(docs.doc()), false);
});

test("a save over what's being read leaves it where it is, from its first frame", async () => {
  const page = await settled(400),
    at = page.piece("Line 200 ");
  page.docs.jump(page.docs.doc(), at - 1, page.cx);
  await page.run(120);
  page.wheel();
  await page.run(40);
  const down = () => page.top(page.piece("Line 200 ")) - page.scroll().y,
    was = down();
  await page.save((text) =>
    text.replace("Line 20 ", "One.\n\nTwo.\n\nLine 20 ").replace("Line 40 ", "Line 40 with more words in it "),
  );
  const seen = [];
  for (let i = 0; i < 60; i++) {
    await page.frame();
    seen.push(Math.round(down() - was));
  }
  assert.ok(
    seen.slice(2).every((moved) => !moved),
    `${seen}`,
  ); // The first draws with the new text have still to land.
  assert.equal(page.left(), 0);
});

// The sub-headings folding in "On this page" just now, by their section's words.
const folding = (page) => {
  const { blocks } = page.docs.doc();
  return [...(page.docs.motion.folds?.keys?.() ?? [])]
    .filter((id) => id.startsWith("under-"))
    .map((id) => blocks[Number(id.split("|").at(-1))]?.text);
};

test("after an update, pictures measured at another height of the pane are measured again", async () => {
  const page = await openWide(compared(PICTURE), { width: 1300 });
  await page.measured();
  await page.run(60); // The page has all of it.
  const { docs } = page,
    { default: Docs } = await loadMod("tc-docs/main.js"),
    next = new Docs();
  next.init(null, page.cx);
  next.goOnFrom(docs);
  const [was, now] = [docs, next].map((one) => one.sizes.get(KEY));
  assert.ok(was.height > 0);
  assert.deepEqual([now.height, now.pieces.size], [was.height, was.pieces.size], "it knows which height that was for");
});

test("a part that was cut off once isn't given up on for that later on", async () => {
  const { Pieces } = await loadMod("../shared/page.js"),
    pieces = new Pieces(),
    motion = { spent: 0 };
  let cut = true;
  const go = () => {
    pieces.span = { rest: true, full: true, up: -1, down: 12, all: 13, known: () => false, made: new Map(), news: 0 };
    pieces.where = () => 0;
    const skipped = [];
    try {
      pieces.measure(
        motion,
        () => assert.ok(!cut, "cut off"),
        (i) => skipped.push(i),
      );
    } catch {}
    return skipped;
  };
  // Twice where it can't be drawn, once where it can, and so on: never three in a row.
  for (let i = 0; i < 9; i++) {
    cut = i % 3 < 2;
    assert.deepEqual(go(), []);
  }
  cut = true;
  assert.deepEqual([go(), go(), go(), go()], [[], [], [], [12]]);
});

// Every comment asks whether it's on its way, and each picture on screen asks for every comment. While that went through the answers of every doc,
// 23 comments had each draw of a doc of pictures cut off, for as long as they hadn't been sent (2026-12-31).
test("a draw of pictures with many unsent comments goes through everyone's answers no more often than with none", async () => {
  const groups = Array.from({ length: 24 }, (_, i) => `Room ${i}.\n\n${PICTURE(2 * i)}\n${PICTURE(2 * i + 1)}`),
    page = await openWide(`# House\n\n${groups.join("\n\n")}\n`, { size: { width: 1920, height: 1080 } }),
    { docs, cx } = page;
  await page.measured();
  let asked = 0;
  const { host } = await import("../../test/fake-host.mjs"),
    many = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`~/docs/old-${i}/plan.md`, { said: {} }]));
  host.state.shared["tc.docs.answers"] = new Proxy(many, {
    ownKeys: (all) => {
      asked++;
      return Reflect.ownKeys(all);
    },
  });
  const drawn = () => {
    asked = 0;
    page.redraw();
    return asked;
  };
  const without = drawn(),
    pictures = docs.doc().blocks.flatMap(({ kind }, i) => (kind === "image" ? [i] : []));
  for (const at of pictures.slice(0, 23)) {
    docs.comments.open(docs.doc(), at);
    docs.comments.input.set_value("Warmer");
    docs.comments.typed("Warmer");
    docs.comments.add(docs.doc());
  }
  assert.equal(docs.comments.waiting(docs.doc()).length, 23);
  drawn();
  assert.ok(drawn() <= without, `${asked} times in one draw, and ${without} with no comments`);
  // Whether one is on its way is asked only of the pins on the picture.
  docs.comments.pin(docs.doc(), pictures[3], {
    shape: "point",
    x: 0.5,
    y: 0.5,
    src: docs.doc().blocks[pictures[3]].src,
  });
  docs.comments.typed("Lower");
  docs.comments.add(docs.doc());
  const { since } = docs.comments,
    of = [];
  docs.comments.since = (doc, one) => (of.push(one.text), Date.now());
  const pins = pictures.slice(0, 6).map((at) => docs.comments.pinsOn(docs.doc(), at));
  docs.comments.since = since;
  assert.deepEqual(
    pins.map((all) => all.length),
    [0, 0, 0, 1, 0, 0],
  );
  assert.ok(pins[3][0].sent, "one on its way looks sent");
  assert.equal(of.length, 1, "asked of that one alone");
});
