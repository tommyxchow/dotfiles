import { test } from "node:test";
import assert from "node:assert/strict";
import { boxesIn, cornerSays, misfits, notches, roundInPhoto, tight, tightSays, unlike, zigzags } from "./corners.mjs";
import { holesInBars } from "./room.mjs";
import { liveBoxes } from "../win.mjs";
import { FRAME, ROUND } from "../shared/folded.js";

const colorOf = (n) => ((n + 1) * 0x9e3779b1) >>> 8;
// Draws each as { left, top, wide, tall, round } over the ones before it, and says what they were given.
function photo(all, width = 200, height = 100) {
  const data = Buffer.alloc(width * height * 4);
  all.forEach(({ left, top, wide, tall, round, square }, n) => {
    const r = Math.min(round, wide / 2, tall / 2);
    for (let y = 0; y < tall; y++)
      for (let x = 0; x < wide; x++) {
        const dx = Math.max(r - x - 0.5, x + 0.5 - (wide - r), 0),
          dy = Math.max(r - y - 0.5, y + 0.5 - (tall - r), 0);
        if (!square && Math.hypot(dx, dy) > r) continue;
        data.writeUIntBE(colorOf(n), ((top + y) * width + left + x) * 4, 3);
      }
  });
  return [{ width, height, data }, all.map(({ round }, n) => ({ n, corners: Array(4).fill(round), says: `box ${n}` }))];
}
const found = (...all) => misfits(boxesIn(...photo(all))).map(cornerSays);
const capsule = { left: 10, top: 10, wide: 150, tall: 38, round: 19 };

test("one pixel where two others mix into a box's color stretches no box, and a line a pixel thick is whole", () => {
  const [frame, shapes] = photo([
      { left: 10, top: 10, wide: 20, tall: 20, round: 4 },
      { left: 50, top: 10, wide: 40, tall: 1, round: 0 },
      { left: 50, top: 20, wide: 1, tall: 30, round: 0 },
    ]),
    boxes = () => boxesIn(frame, structuredClone(shapes)).map(({ box }) => Object.values(box)),
    was = boxes();
  assert.deepEqual(was, [
    [10, 10, 30, 30],
    [50, 10, 90, 11],
    [50, 20, 51, 50],
  ]);
  for (const [n, x, y] of [
    [0, 150, 90],
    [0, 199, 99],
    [1, 0, 0],
    [2, 199, 40],
  ])
    frame.data.writeUIntBE(colorOf(n), (y * frame.width + x) * 4, 3);
  assert.deepEqual(boxes(), was);
});

test("a live corner seven pixels in gives the same advice at double zoom and on a denser screen", () => {
  for (const [zoom, density] of [
    [1, 1],
    [2, 1],
    [1, 2],
    [2, 2],
  ]) {
    const scale = zoom * density,
      [frame, shapes] = photo(
        [
          { left: 0, top: 0, wide: 100 * scale, tall: 80 * scale, round: 14 * scale },
          { left: 7 * scale, top: 7 * scale, wide: 40 * scale, tall: 20 * scale, round: 4 * scale },
        ],
        100 * scale,
        80 * scale,
      );
    for (const shape of shapes) shape.corners = shape.corners.map((r) => r / scale);
    const boxes = liveBoxes(frame, shapes, { width: 100 * zoom, height: 80 * zoom, side: 0 }, { zoom });
    assert.deepEqual(misfits(boxes).map(cornerSays), [
      "“box 1” has a corner of 4px, 7px inside one of 14px (“box 0”), so 7px would fit",
    ]);
  }
});

test("the sidebar and a clipped pill use the same units as a pane at double zoom", () => {
  const [frame, shapes] = photo(
    [
      { left: 0, top: 0, wide: 440, tall: 200, round: ROUND * 2 },
      { left: 12, top: 12, wide: 60, tall: 24, round: 12 },
    ],
    440,
    200,
  );
  shapes[0].corners.fill(0);
  shapes[1].corners.fill(999);
  shapes[1].tall = 16;
  const panel = { width: 440, height: 200, side: 160 },
    settings = { zoom: 2, layouts: { tc: { pane_gaps: true } } },
    [pane, pill, sidebar] = liveBoxes(frame, shapes, panel, settings);
  assert.equal(pane.corners[0], ROUND);
  assert.equal(pill.corners[0], 8);
  assert.deepEqual(sidebar.box, { left: FRAME, top: FRAME, right: 80, bottom: 100 - FRAME });
  assert.throws(() => liveBoxes(frame, [], { ...panel, height: 100 }, settings), /don't match/);
});

test("a floating bar's own photo still shows the arrows and count when the text photos miss them", () => {
  const [seen, shapes] = photo(
    [
      { ...capsule, wide: 240 },
      { left: 30, top: 21, wide: 1, tall: 16, round: 0 },
      { left: 225, top: 21, wide: 1, tall: 16, round: 0 },
    ],
    260,
  );
  const gaps = () =>
    holesInBars(
      [],
      boxesIn(
        seen,
        shapes.map((shape) => ({ ...shape, floats: true, scrolls: [] })),
      ),
    ).map(({ by }) => by);
  assert.deepEqual(gaps(), [194]);
  // These are visible pixels, with no filled button box or measured leaf of their own.
  const mark = (x, width) => seen.data.fill(0, (29 * seen.width + x) * 4, (29 * seen.width + x + width) * 4);
  mark(48, 8);
  mark(78, 8);
  assert.deepEqual(gaps(), [139], "the rest really is empty");
  mark(107, 98);
  assert.deepEqual(gaps(), []);
});

test("a button with a corner of 9 in a box with round ends is found, and a pill is right", () => {
  const button = { left: 15, top: 15, wide: 60, tall: 28 };
  assert.deepEqual(found(capsule, { ...button, round: 9 }), [
    "“box 1” has a corner of 9px, 5px inside one of 19px (“box 0”), so 14px would fit",
  ]);
  assert.deepEqual(found(capsule, { ...button, round: 14 }), []);
  assert.deepEqual(found(capsule, { ...button, round: 999 }), []); // It's as round as it can be.
});
test("Enlarge on Today's picture as it was on December 31 is found, and as it is now it's right", () => {
  const picture = { left: 10, top: 10, wide: 150, tall: 80, round: 14 };
  assert.deepEqual(found(picture, { left: 134, top: 14, wide: 22, tall: 22, round: 5 }), [
    "“box 1” has a corner of 5px, 4px inside one of 14px (“box 0”), so 10px would fit",
  ]);
  assert.deepEqual(found(picture, { left: 131, top: 17, wide: 22, tall: 22, round: 7 }), []);
});
test("a pane says nothing of the corners Herdr gives it, and the Back button of December 28 is found in one", () => {
  const seen = (button, pane = { round: 13 }) => {
    const [picture, shapes] = photo([{ left: 10, top: 10, wide: 300, tall: 32, ...pane }, button], 320);
    shapes[0].corners = [0, 0, 0, 0];
    return roundInPhoto(picture, boxesIn(picture, shapes), 13);
  };
  const back = { left: 13, top: 12, wide: 28, tall: 28, round: 9 };
  assert.deepEqual(seen(back)[0].corners, [13, 13, 13, 13]);
  assert.deepEqual(misfits(seen(back)).map(cornerSays), [
    "“box 1” has a corner of 9px, 2.5px inside one of 13px (“box 0”), so 10.5px would fit",
  ]);
  // It's 7px in since, clear of the curve.
  const now = seen({ ...back, left: 17 });
  assert.deepEqual([misfits(now), tight(now)], [[], []]);
  // A square pane with something square in its corner isn't a round one.
  assert.deepEqual(seen({ left: 10, top: 10, wide: 8, tall: 8, round: 0 }, { round: 0 })[0].corners, [0, 0, 0, 0]);
});
test("a thing further in from one side than the other is found when it nearly touches the curve", () => {
  const at = (one) =>
    tight(boxesIn(...photo([{ left: 10, top: 10, wide: 150, tall: 80, round: 19 }, one]))).map(tightSays);
  assert.deepEqual(at({ left: 14, top: 16, wide: 40, tall: 28, round: 3 }), [
    "“box 1” is 4px from the side of “box 0” and 0.4px from its curve",
  ]);
  assert.deepEqual(at({ left: 14, top: 16, wide: 40, tall: 28, round: 14 }), []);
});
test("what isn't in the corner, or lies further in than it bends, has any corner", () => {
  assert.deepEqual(found(capsule, { left: 60, top: 15, wide: 40, tall: 28, round: 6 }), []);
  assert.deepEqual(found({ ...capsule, tall: 80, round: 9 }, { left: 18, top: 18, wide: 30, tall: 28, round: 5 }), []);
  assert.deepEqual(found({ ...capsule, tall: 80, round: 12 }, { left: 24, top: 24, wide: 60, tall: 28, round: 9 }), []);
});
test("one that's cut off where it's seen isn't judged by a corner that isn't there", () => {
  assert.deepEqual(found({ ...capsule, square: true }, { left: 15, top: 15, wide: 60, tall: 28, round: 9 }), []);
});

test("one that's cut and was made higher than what's seen of it can be rounder than half of that", () => {
  const [seen, given] = photo([
      { left: 10, top: 10, wide: 150, tall: 47, round: 23.5 },
      { left: 18, top: 11, wide: 134, tall: 38, round: 19 },
    ]),
    says = (tall) => misfits(boxesIn(seen, [{ ...given[0], corners: [0, 0, 27, 27], tall }, given[1]])).map(cornerSays);
  assert.deepEqual(says(94), []);
  assert.equal(says(47).length, 1);
});

test("a panel with another corner than the one beside it, or with two of its own, is found", () => {
  const sidebar = { left: 0, top: 0, wide: 120, tall: 180, round: 13 },
    page = { left: 128, top: 0, wide: 200, tall: 180, round: 13 },
    says = (all, corners = []) => {
      const [seen, given] = photo(all, 340, 200);
      return unlike(
        boxesIn(
          seen,
          given.map((one, i) => ({ ...one, corners: corners[i] ?? one.corners })),
        ),
      ).map(({ says }) => says);
    };
  assert.deepEqual(says([sidebar, page]), []);
  // What Tommy saw on December 28.
  assert.deepEqual(says([{ ...sidebar, round: 27 }, page], [[13, 13, 27, 27]]), [
    "“box 0” has corners of 13 and 27px, and a panel has one all round",
    "“box 0” has a corner of 27px, and “box 1” beside it one of 13px",
  ]);
  assert.deepEqual(says([{ ...sidebar, round: 14 }, page]), [], "nobody sees one pixel");
  // The ground under the hills alone, which only ends where the page does.
  assert.equal(says([{ ...sidebar, top: 130, tall: 50, round: 25 }, page], [[0, 0, 25, 25]]).length, 1);
  assert.deepEqual(says([{ ...sidebar, top: 60, tall: 90, round: 27 }, page]), [], "no edge of theirs is level");
  assert.deepEqual(
    says([
      { ...sidebar, tall: 28, round: 14 },
      { ...page, tall: 28, round: 9 },
    ]),
    [],
    "a button goes by its height",
  );
  // A picture in a doc with a comment right under it.
  const [seen, given] = photo(
      [
        { left: 10, top: 10, wide: 150, tall: 80, round: 9 },
        { left: 10, top: 105, wide: 150, tall: 50, round: 14 },
      ],
      340,
      200,
    ),
    named = (...names) =>
      unlike(
        boxesIn(
          seen,
          given.map((one, i) => ({ ...one, says: names[i] })),
        ),
      ).length;
  assert.equal(named("frame-~/docs/a/plan.md|1", "comments-fold-0"), 0);
  assert.equal(named("frame-~/docs/a/plan.md|1", "question-1"), 1);
});

test("a corner painted over in another color than the ground is found, and one in the ground's color isn't", () => {
  const box = { left: 20, top: 20, wide: 80, tall: 40, round: 12 },
    [shapesPhoto, given] = photo([box]),
    boxes = boxesIn(shapesPhoto, given);
  // The same view in real colors: the ground, square corners in `cover`, then the round box.
  const real = (ground, cover) => {
    const data = Buffer.alloc(shapesPhoto.data.length);
    for (let i = 0; i < data.length; i += 4) {
      const x = (i / 4) % 200,
        y = Math.floor(i / 800),
        inside = x >= 20 && x < 100 && y >= 20 && y < 60;
      data.writeUIntBE(shapesPhoto.data.readUIntBE(i, 3) ? 0xe0e0dc : inside ? cover : ground, i, 3);
    }
    return { ...shapesPhoto, data };
  };
  // An open entry in Activity, in light and in dark, whose code had the page's color in its corners.
  assert.deepEqual(
    notches(boxes, real(0xecebe9, 0xfafaf8)).map(({ says }) => says),
    ["“box 0” has a corner in another color than what it's on"],
  );
  assert.equal(notches(boxes, real(0x1d1c18, 0x100f0f)).length, 1);
  assert.deepEqual(notches(boxes, real(0xecebe9, 0xecebe9)), []);
  assert.deepEqual(notches(boxes, real(0x1d1c18, 0x1d1c18)), []);
});

test("a wrong corner is found close inside another round box too", () => {
  const outer = { left: 10, top: 10, wide: 120, tall: 60, round: 12 },
    inner = { left: 15, top: 15, wide: 110, tall: 50, round: 12 },
    [shapesPhoto, given] = photo([outer, inner]),
    boxes = boxesIn(shapesPhoto, given),
    real = (cover) => {
      const data = Buffer.alloc(shapesPhoto.data.length);
      for (let i = 0; i < data.length; i += 4) {
        const n = shapesPhoto.data.readUIntBE(i, 3),
          x = (i / 4) % 200,
          y = Math.floor(i / 800),
          inside = x >= 15 && x < 125 && y >= 15 && y < 65;
        data.writeUIntBE(n === colorOf(1) ? 0xe0e0dc : inside ? cover : n ? 0xecebe9 : 0xfafaf8, i, 3);
      }
      return { ...shapesPhoto, data };
    };
  assert.equal(notches(boxes, real(0xfafaf8)).length, 1);
  assert.deepEqual(notches(boxes, real(0xecebe9)), []);
});

test("dots before words that end in one line are found when they aren't in a column", () => {
  const dot = (x, y) => ({ box: { left: x, top: y, right: x + 6, bottom: y + 6 }, half: 3, corners: [3, 3, 3, 3] }),
    words = (left, right, y, says) => ({
      part: "p",
      kind: "words",
      says,
      ink: { left, right, top: y - 2, bottom: y + 8 },
    }),
    says = (dots, leaves) => zigzags(dots, leaves).map(({ says }) => says),
    times = [words(140, 180, 20, "12:13am"), words(129, 180, 50, "Yesterday"), words(158, 179, 80, "Wed")];
  // New requests before b6e845f6, where each dot stood right before its own time.
  assert.deepEqual(says([dot(128, 20), dot(117, 50), dot(146, 80)], times), [
    "the dot before “Yesterday” is 29px left of the one before “Wed”, and their words end in one line",
  ]);
  assert.deepEqual(says([dot(117, 20), dot(117, 50), dot(118, 80)], times), []);
  assert.deepEqual(
    says([dot(128, 20), dot(117, 50)], [times[0], words(129, 220, 50, "in shop")]),
    [],
    "no line they end in",
  );
  assert.deepEqual(says([dot(128, 20), dot(117, 50)], [times[0], { ...times[1], part: "q" }]), [], "on another page");
  // What a meter that's nearly empty has in it, or a full one has left.
  const fill = { box: { left: 85, top: 50, right: 89, bottom: 54 }, half: 2, corners: [2, 2, 2, 2] };
  assert.deepEqual(says([dot(128, 20), fill], times), [], "part of a meter");
  assert.deepEqual(says([{ ...dot(128, 20), corners: [0, 0, 0, 0] }, dot(117, 50)], times), [], "a square one");
});
