import { test } from "node:test";
import assert from "node:assert/strict";
import { FRAME, PICTURE, openWide } from "../../test/scrolling.fixture.mjs";

// 2026-12-28: a doc of 559 parts, 224 of them pictures, was cut off about every 200 ms on a full PC. Each step of measuring it drew the whole
// screen again, so on a slow computer that alone took what a draw has. `UNITS` stand for time: what a draw may do in all, whatever the doc.
const UNITS = 36;
for (const [parts, width, from] of [60, 560, 2000].flatMap((parts) =>
  [3200, 1300].flatMap((width) =>
    ["the top", "the middle", "where it's scrolled to"].map((from) => [parts, width, from]),
  ),
))
  test(`a doc of ${parts} parts, half of them pictures, is measured ${width} wide from ${from} without drawing its screen again each time`, async () => {
    const text = Array.from({ length: parts }, (_, i) => (i % 2 ? PICTURE(i) : `Line ${i} of the plan.`)).join("\n\n"),
      isPicture = (i) => i > 0 && i % 2 === 0,
      page = await openWide(`# Plan\n\n${text}\n`, {
        size: { width: 1920, height: 1080 },
        width,
        view: 2066,
        high: (i) => (isPicture(i) ? 900 : 80),
        pieceMs: 3,
      }),
      { docs } = page;
    await page.frame();
    const { blocks } = docs.doc();
    assert.equal(blocks.length, parts);
    if (from !== "the top") {
      docs.jump(docs.doc(), Math.floor(parts * 0.65), page.cx);
      await page.run(45);
    }
    if (from === "where it's scrolled to") {
      page.wheel();
      page.scroll().y += 1200;
      await page.run(12);
    }
    page.took.length = 0;
    let onScreen = 0,
      most = 0,
      frames = 0;
    while ((page.left() || docs.pieces.span?.rest) && frames++ < 6 * parts) {
      const was = page.draws;
      await page.frame();
      if (page.draws > was) onScreen++;
      most = Math.max(most, docs.aside.parts.length);
      assert.ok(!page.pictures(), "no picture is opened only to learn how tall it is");
    }
    assert.equal(page.left(), 0);
    assert.ok(Math.max(...page.took) <= UNITS, `the longest draw did ${Math.max(...page.took)}`);
    // A short doc is all measured by the time a jump is over.
    assert.ok(
      (most > 1 || (parts === 60 && from !== "the top")) && most * 3 <= 12,
      `${most} parts at once out of sight`,
    );
    // The page itself catches up now and then, away from the top with a draw where it was and one where it goes, once as the wheel rests, and never
    // for each step.
    assert.ok(onScreen <= 7 + (2 * frames * FRAME) / 700, `the page was drawn ${onScreen} times in ${frames} frames`);
    await page.run(40); // What came in with the doc settles.
    const { draws } = page;
    await page.run(200);
    assert.equal(page.draws, draws, "nothing is drawn while nothing changes");
  });
