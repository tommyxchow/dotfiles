import { test } from "node:test";
import assert from "node:assert/strict";
import { TALL, KEY, long, open } from "./scrolling.fixture.mjs";

// Random steps in the middle of a doc that's still being measured, since three reviews in a row found a way to lose the place there
// (2026-12-28). What you read stays where it is through anything but your own moves.
const chance = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const OTHER = "~/.claude/plans/b.md";
// Where a draw is cut off: before the parts, as it picks the place it goes to, and after them.
const CUTS = ["across", "holdForReply", "anchors", "nextRow", "floats", "quoteButton"];
export function randomSteps(part) {
  for (const seed of Array.from(
    { length: Number(process.env.RUNS ?? 24) },
    (_, i) => i + 1 + Number(process.env.FROM ?? 0),
  ).filter((_, i) => i % 2 === part))
    test(`what you read stays put through random steps while the rest is measured, seed ${seed}`, async () => {
      const random = chance(seed),
        upTo = (n) => Math.floor(random() * n),
        page = await open(500, {}, { pieceMs: 3, others: { "b.md": long(300).replace("Long", "Other") } }),
        { docs, cx } = page,
        did = [];
      let added = 0;
      docs.show(KEY, cx);
      await page.run(4);
      const move = [
        async () => {
          docs.jump(docs.doc(), page.piece(`Line ${60 + upTo(400)} `) - 1, cx);
          await page.run(50);
        },
        async () => {
          page.wheel();
          const { y, content } = page.scroll();
          page.scroll().y = Math.max(0, Math.min(y + upTo(3000) - 1000, content - TALL)); // It stops at the end of what there is.
          await page.run(2);
        },
      ];
      // What's a third down the view, and where.
      const reads = () => {
        const { y } = page.scroll(),
          { blocks } = docs.doc();
        for (let i = 1; i <= blocks.length; i++)
          if (/^Line/.test(blocks[i - 1].text) && page.isUp(i) && page.bottom(i) > TALL / 3 && y > 0)
            return { words: blocks[i - 1].text, at: page.bottom(i) };
        return null;
      };
      // In Herdr what a switch says to the other panels draws the page.
      const goes = (key) => {
        docs.show(key, cx);
        cx.notify();
      };
      const keep = {
        waits: () => page.run(1 + upTo(60)),
        saves: () =>
          page.save((text) => {
            const line = upTo(500);
            return text.replace(`Line ${line} `, `New ${added++}, just now.\n\nLine ${line} `);
          }),
        home: async () => {
          goes("home");
          await page.run(1 + upTo(30));
          goes(KEY);
        },
        other: async () => {
          goes(OTHER);
          await page.run(1 + upTo(60));
          goes(KEY);
        },
        widens: () => page.resize(1300 + upTo(300), TALL),
      };
      // Where Herdr cuts a draw off nothing after that runs, and what was on screen stays there.
      let cut = null,
        last = null,
        inDraw = false;
      const { render } = docs;
      docs.render = function (cx) {
        try {
          inDraw = true;
          return (last = render.call(this, cx));
        } catch (e) {
          if (e.message !== "cut off") throw e;
          return last;
        } finally {
          inDraw = false;
        }
      };
      for (const at of CUTS) {
        const own = docs[at];
        docs[at] = function (...asked) {
          if (inDraw && cut === at) {
            cut = null;
            throw new Error("cut off");
          }
          return own.apply(this, asked);
        };
      }
      // On by a little with the wheel, which moves what's read by as much and no more.
      const nudge = (was) => {
        if (!page.at(`scroll-${KEY}`)) return; // The draw that brings it back was cut off, so another page is still up.
        const { y, content } = page.scroll(),
          to = Math.max(1, Math.min(y + upTo(120) - 60, content - TALL));
        page.wheel();
        page.scroll().y = to;
        was.at -= to - y;
      };
      Object.assign(keep, {
        "saves while away": async () => {
          goes(upTo(2) ? "home" : OTHER);
          await page.run(1 + upTo(20));
          await keep.saves();
          await page.run(upTo(20));
          goes(KEY);
        },
        // Something else has the page drawn in the same frame, before it has seen the wheel.
        "scrolls and draws": (was) => {
          nudge(was);
          page.redraw();
        },
        "scrolls over a draw that's cut off": async (was) => {
          nudge(was);
          cut = CUTS[upTo(CUTS.length)];
          cx.notify();
          await page.run(1);
          nudge(was);
          await page.run(30);
          cut = null;
        },
        // Nothing of a draw that was cut off counts, whatever comes next, or it would be taken for what's on screen.
        "leaves after a draw that's cut off": async () => {
          await cuts();
          goes(upTo(2) ? "home" : OTHER);
          await page.run(1 + upTo(60));
          cut = null;
          goes(KEY);
        },
        "saves after a draw that's cut off": async (was) => {
          await cuts();
          if (upTo(2)) nudge(was);
          await (upTo(2) ? keep.saves() : keep["takes text out"](was));
          await page.run(30);
          cut = null;
        },
        "scrolls and saves": async (was) => {
          nudge(was);
          await page.run(upTo(4));
          await keep["takes text out"](was);
        },
        // Not the lines around the one you read, which would have to go somewhere else.
        "takes text out": (was) =>
          page.save((text) => {
            const lines = text.split("\n\n"),
              read = lines.findIndex((line) => line.trim() === was.words.trim()),
              from = 2 + upTo(lines.length - 20);
            assert.ok(read > 0);
            return lines.filter((_line, i) => Math.abs(i - read) < 15 || i < from || i >= from + 12).join("\n\n");
          }),
      });
      const cuts = async () => {
        for (let i = 0; i < 1 + upTo(3); i++) {
          cut = CUTS[upTo(CUTS.length)];
          cx.notify();
          await page.run(1);
        }
      };
      const names = Object.keys(keep);
      await move[0]();
      for (let round = 0; round < 5; round++) {
        if (random() < 0.6) await move[1]();
        else if (random() < 0.3) await move[0]();
        await page.run(12 + upTo(20)); // At rest, and measuring goes on.
        const was = reads();
        if (!was) continue;
        for (let i = 0; i < 1 + upTo(3); i++) {
          const name = names[upTo(names.length)];
          did.push(name);
          await keep[name](was);
          await page.run(upTo(40));
        }
        await page.run(20);
        // A draw with no time left for all of where it goes leaves the rest of it for the next one.
        if (!page.isUp(page.piece(was.words))) await page.run(2);
        const piece = page.piece(was.words),
          now = page.isUp(piece) ? page.bottom(piece) : null; // Null where it isn't even drawn.
        assert.ok(
          now !== null && Math.abs(now - was.at) <= 2,
          `${was.words.slice(0, 9)} was at ${was.at} and is at ${now}, after ${did.join(", ")}`,
        );
        did.push("|");
      }
      await page.measured();
      await page.run(60);
      assert.equal(page.left(), 0);
      const { draws } = page;
      await page.run(60);
      assert.equal(page.draws, draws, "at rest it draws nothing");
    });
}
