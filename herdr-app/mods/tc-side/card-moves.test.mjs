import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "./town-blocks.mjs";
import { spotsOf } from "./town-spots.mjs";
import { BLOCK, SAYS, WIDE, townOf } from "./town.js";
import { loadMod } from "../../test/fake-host.mjs";

const { fallsOn, flightOf, wheelsOn } = await loadMod("tc-side/card-moves.js");
const HOUR = 3_600_000;
// A card's town at `now`, with what can move in it and its moon at `orb`.
function cardAt(now, orb = [130, 74, 8]) {
  const rows = Array.from({ length: 40 }, (_, i) => ({ id: `${i}`, at: now - (i % 8) * HOUR, app: "claude" })),
    town = townOf({ rows, now, beats: true });
  return { town, picture: { now, front: "front.webp", moves: { ...spotsOf(town, build(town)), orb } } };
}
const named = (list, name) => list.filter(({ wheel }) => wheel.file.startsWith(name));

test("the rocket's round is inside the picture and clear of the words, wherever the moon or the sun stands", () => {
  const wordsEnd = (SAYS.left + SAYS.wide - 28) / BLOCK;
  for (const high of [90, 101, 120])
    for (const orb of [
      [130, high - 14, 8],
      [96, high - 10, 8],
      [186, high - 25, 8],
      [20, high - 12, 8],
      [130, -30, 8],
      [0, 0, 0],
    ])
      for (const { x, y, wheel } of flightOf(orb, high, "night")) {
        const round = 50;
        assert.ok(x - round - 5 >= wordsEnd && x + round > WIDE + 6, `${orb}: across, ${x}`);
        assert.ok(y + round + 5 <= high && y > 0, `${orb}: up, ${y}`);
        assert.ok(y + Math.sqrt(round ** 2 - (WIDE - x) ** 2) > high / 2, "still high as it leaves");
        assert.equal(wheel.size, 116);
        if (orb[0] === 130 && orb[1] > 0)
          assert.ok(Math.abs(Math.hypot(orb[0] - x, orb[1] - y) - round) < 7, "behind the moon on its way");
      }
});

test("what flies is behind what stands before the sky, and only over the moon does the sleigh come before it", () => {
  const { picture, town } = cardAt(new Date(2026, 11, 24, 21).getTime()),
    { behind, before, over } = wheelsOn(picture, town, 1, { flies: true });
  assert.equal(named(behind, "town-rocket").length, 6);
  assert.deepEqual([named(behind, "town-sleigh").length, before.length], [5, 5]);
  const [mx, my, r] = picture.moves.orb;
  for (const { left, bottom, wide, high } of before)
    assert.ok(left <= mx - r && bottom <= my - r && left + wide >= mx + r && bottom + high >= my + r);
  const [{ x, y }] = named(behind, "town-sleigh"),
    at = (across) => y + Math.sqrt(132 ** 2 - (across - x) ** 2);
  assert.ok(Math.abs(at(mx) - my) < 2, "over the moon");
  const wordsEnd = (SAYS.left + SAYS.wide - 28) / BLOCK;
  assert.ok(at(wordsEnd - 10) + 5 <= town.high - (SAYS.top + SAYS.high) / BLOCK, "and under the words before that");
  assert.ok(named(over, "town-dark").length && named(over, "town-cars").length);
  assert.ok(named(behind, "town-puffs").length, "smoke goes behind whoever sits on the roof");
  const still = wheelsOn({ ...picture, front: null }, town, 1, { flies: false, star: 1 });
  assert.deepEqual([still.behind, still.before], [[], []], "with no such picture nothing flies");
});

test("a star falls on a night with no sleigh, by day the cars have no lights to see, and the best day's photo has no snow", () => {
  const night = cardAt(new Date(2027, 0, 15, 22).getTime()),
    noon = cardAt(new Date(2027, 0, 15, 12).getTime());
  assert.equal(named(wheelsOn(night.picture, night.town, 1, { flies: true, star: 2 }).behind, "town-star").length, 1);
  assert.deepEqual(named(wheelsOn(night.picture, night.town, 1, { flies: true }).behind, "town-star"), []);
  assert.deepEqual(named(wheelsOn(noon.picture, noon.town, 1, { flies: true }).over, "town-cars"), []);
  assert.ok(fallsOn(night.picture, night.town, 1).length > 0);
  assert.deepEqual(fallsOn(night.picture, { ...night.town, most: true }, 1), []);
});

test("each part of the rocket and the sleigh is a file as large as its wheel", () => {
  const { picture, town } = cardAt(new Date(2026, 11, 24, 21).getTime()),
    { behind } = wheelsOn(picture, town, 1, { flies: true, star: 1 });
  assert.ok(behind.length > 12);
  for (const { wheel } of behind)
    assert.match(
      readFileSync(new URL(`${wheel.file}.svg`, import.meta.url), "utf8"),
      new RegExp(`viewBox="0 0 ${wheel.size} ${wheel.size}"`),
    );
});
