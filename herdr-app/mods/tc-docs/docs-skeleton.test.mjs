import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod, style } from "../../test/fake-host.mjs";

const { h_flex } = await import("gpui-base"),
  { cardsFrame, headFrame, rowFrame, saysFrame } = await loadMod("tc-docs/docs-skeleton.js");

// Every length one of the two adds, from an element that only keeps them.
const added = (draw) => {
  const px = { ml: 0, mr: 0, pl: 0, pr: 0, px: 0 },
    el = new Proxy({}, { get: (_t, name) => (by) => ((px[name] += by), el) });
  draw(el);
  return { left: px.ml + px.pl + px.px, right: px.mr + px.pr + px.px, ...px };
};

test("a card that needs you reaches as far past the words on both sides, 6px from the page's edge at the least", () => {
  for (const [left, pad] of [
    [40, 14],
    [36, 14],
    [120, 14],
  ]) {
    const { cards, card } = cardsFrame({ left, pad, tight: false }),
      list = added(cards),
      own = added(card),
      from = left - pad + list.ml;
    assert.ok(from >= Math.min(6, left), `${from} from the page's edge`);
    // The dot is where a row's is, a pixel in from the border.
    assert.equal(list.ml + 1 + own.pl, pad);
    // The words start `left` in, and the card's border is as far outside them as at the right.
    assert.equal(pad - list.ml, -list.mr + pad);
  }
});

test("the title, the line under it and a row's mark all start on one edge", () => {
  const starts = [
    headFrame({ pad: 14 }, h_flex(), null),
    saysFrame(h_flex(), { pad: 14 }),
    rowFrame(h_flex(), { pad: 14, gap: 14 }),
  ];
  assert.deepEqual(
    starts.map((el) => style(el, "px") ?? style(el, "mx")),
    [14, 14, 14],
  );
});
