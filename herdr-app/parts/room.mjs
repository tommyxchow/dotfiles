// Finds uneven empty room in the kitchen sink without eyes, from the same photos as ink.mjs (where each word and icon is) and corners.mjs (where
// each box and line is): the room over and under a line, over the first and under the last thing in a box, between things of one kind, and left
// and right of a label in its button, and a column kept for something with nothing in it, or with the icon its heading has already. "Space goes between things, and a box's edges match" is the
// rule (.claude/references/ui.md). It's measured from the letters: from the foot of a line to the top of a capital.

import { CAPITAL } from "./ink.mjs";

const OFF = 2, // A pixel each way is how letters and boxes fall on whole ones,
  ACROSS_OFF = 3, // Sideways a letter or an icon has a pixel or so of its own besides.
  SHARE = 0.08, // and of a large room this much can't be seen either.
  LEFT_OVER = 48, // More than this past a label is no gap but the room that was left.
  LEADING = 0.55, // And the most a line of it has over a capital.
  LINE = 2, // How thick a line is at most,
  LONG = 40, // and how long at least, or it's a mark.
  ACROSS = 0.6, // How much of what it's in one goes across,
  BAR = 56, // How tall a bar is at most.
  THUMB = 8, // How wide a scroll bar is, which stands over what it scrolls.
  GLYPH = 14, // An icon.
  BESIDE = 14, // Between an icon and its words.
  HOLE = 32, // Between two things in a bar: two buttons' own room and a line's.
  FLAT = 48; // A box this tall at most holds one line, like a button or a field.

// What's uneven on purpose, by what it's called, and why. A new one is a line here only when the room says something, never since it's a bother to fix.
export const MEANT = [
  // Each is { kind, id, why }: what it is of, by the name of the thing, and the reason. `part` says where, and `by` how much, where only that is meant.
  { kind: "hole", id: /^comment-box$/, why: "the field you write in, which has no box of its own" },
  {
    kind: "hole",
    id: /^(here-|fact-lines-)/,
    why: "a row as wide as its card, with what it opens or counts at its right end",
  },
  {
    kind: "line",
    id: /^(usage-days|usage-graph-cpu)$/,
    why: "the foot of a chart, whose days and names stand close under it",
  },
  {
    kind: "box",
    id: /^columns-lit-day-/,
    why: "a bar of a chart is as tall as what it counts, with its number at its top",
  },
  {
    kind: "upright",
    id: /^(longest|bars-usual)-/,
    why: "the mark of a usual time, which stands where that time is on the chart",
  },
  {
    kind: "column",
    id: /^page-name$/,
    by: 28,
    why: "Forward keeps its place while there's nothing ahead, so the name stays put",
  },
  {
    kind: "between",
    id: /^list$/,
    part: /^docs-page/,
    by: 9,
    why: "a heading's first group stands closer to it than one group does to the next",
  },
  { kind: "column", id: /^normal-/, why: "the room between a small chart and its words, which every row shares" },
  {
    kind: "column",
    id: /^analytics$/,
    by: 8,
    why: "the hours along a chart, which stand at the right end of their column",
  },
  {
    kind: "between",
    id: /^view-work-pr/,
    by: 8,
    why: "pull requests of one kind stand together, with more room before those of the next",
  },
  {
    kind: "between",
    id: /^row-rail/,
    why: "the folded sidebar's cells stand in groups, with more room between two groups than between two cells",
  },
  {
    kind: "box",
    id: /^activity-in-\d{4}-\d\d-\d\d$/,
    why: "a day of the month has its number at the top, and every day is as tall as the others",
  },
  {
    kind: "box",
    id: /^pointed-bar$/,
    why: "a bar of a chart is as tall as what it counts, with its number at its top",
  },
  { kind: "line", id: /^(ahead|fill)-/, why: "the track an agent's steps stand on parts nothing" },
  { kind: "line", id: /^(view-week|card-spent)-/, why: "the foot of a chart, whose hours stand close under it" },
  {
    kind: "line",
    id: /^section-table$/,
    by: 5,
    why: "the z over an animal that sleeps in the Agents table, where the animal and the words of each row have as much room over them as under",
  },
  {
    kind: "line",
    id: /^changes$/,
    part: /^changes-page: Commenting on lines/,
    why: "code starts right under a file's bar, and code can't be read in the photos",
  },
  {
    kind: "column",
    id: /^analytics$/,
    part: /^analytics-page: Models/,
    by: 14,
    why: "a model whose maker has no icon, whose name stays in line with those of the others",
  },
  {
    kind: "column",
    id: /^row-commit/,
    why: "a commit with nothing to open has no arrow, and its words stay in line with the others'",
  },
  {
    kind: "column",
    id: /^activity-pick-/,
    why: "the days before the first of a month are left blank, as in any calendar",
  },
  {
    kind: "between",
    id: /^row-small-pin/,
    why: "a pin stands where its spot is on the picture",
  },
  { kind: "column", id: /^card-spent-/, why: "a chart of one hour has its one bar where that hour is" },
  {
    kind: "column",
    id: /^send-.*-words$/,
    why: "a ring turns there while it's on its way, and the button stays as wide",
  },
  { kind: "column", id: /^m\d$/, why: "in a menu that has a tick, every other line starts where its words do" },
  {
    kind: "column",
    id: /^$/,
    part: /^questions: Answered/,
    why: "the check stands by the choice you took, and the others start where its letter does",
  },
  {
    kind: "button",
    id: /^tab-/,
    why: "a tab's cross comes in the room at its end, so its name doesn't move under the pointer",
  },
  { kind: "button", id: /^changed-/, why: "a changed passage is marked as wide as the paragraph it's in" },
  {
    kind: "box",
    id: /^part-~\/docs\/ferry\/plan\.md\|[04]$/,
    by: 10,
    why: "a heading has more space above it to separate the old words and less below to keep its paragraph close",
  },
  {
    kind: "box",
    id: /^part-~\/docs\/ferry\/plan\.md\|3$/,
    by: 4,
    why: "the last new paragraph joins the blue above it but leaves a gap before the old heading below it",
  },
  {
    kind: "button",
    id: /^quote-in$/,
    by: 3.5,
    why: "the selection toolbar holds separate buttons, from Copy on the left to a smaller reaction icon on the right",
  },
  {
    kind: "box",
    id: /^float-.*-in$/,
    by: 11,
    why: "a bar of two rows, with plain words in the first and the filled Send in the second, each as far from the edge as its own row is",
  },
];
// Uneven, and not put right yet. They're still told of, and only don't fail a check, so this list gets shorter and never longer.
export const LEFT = [
  {
    kind: "button",
    id: /^bar-changes-in$/,
    by: 6,
    why: "a floating bar that ends in words, 12 left of its arrows and up to 19 right of them, since its words' width is guessed a little wide",
  },
  { kind: "upright", id: /^find-steps$/, by: 4, why: "the count in Find, 17 left of its line and 13 right of it" },
  { kind: "box", id: /^part-.*trip/, by: 4, why: "the light on two bullets that lost some, 15 over and 11 under" },
  { kind: "box", id: /^asked-\d+$/, by: 3, why: "an opened request on Home, 10 over and 13 under" },
  { kind: "between", id: /^line$/, by: 7, why: "the lines of an opened request on Home, 19 and 26 apart" },
  {
    kind: "upright",
    id: /^pile-shape$/,
    by: 4,
    why: "the count of docs that need you, 11 left of its line and 7 right of it",
  },
  {
    kind: "upright",
    id: /^answer-bar$/,
    by: 14.5,
    why: "the bar over questions, 20 left of its line and 6 right of it, where a filled button is",
  },
  {
    kind: "box",
    id: /^$/,
    part: /^questions: (Shipped|The thumbnail)/,
    by: 4.5,
    why: "the cards over a shipped count and a thumbnail",
  },
];
const isMeant = (one, { kind, id, part, by }) =>
  kind === one.kind &&
  id.test(one.id ?? "") &&
  (!part || part.test(one.part)) &&
  (by === undefined || Math.abs(one.by - by) <= 1);
export const isLeft = (one) => LEFT.some((its) => isMeant(one, its));
export const unmeant = (found, meant = MEANT) => found.filter((one) => !meant.some((its) => isMeant(one, its)));

const isOdd = (a, b, off = OFF) => Math.abs(a - b) > Math.max(off, Math.max(a, b) * SHARE);
const isOddAcross = (a, b) => isOdd(a, b, ACROSS_OFF);
const px = (n) => String(Math.round(n * 10) / 10);
const short = (says) => {
  const words = says.trim().replace(/\s+/g, " ");
  return words.length > 32 ? `${words.slice(0, 31)}…` : words;
};
const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left);
const beside = (a, b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
const holds = (outer, inner) =>
  outer.left <= inner.left && outer.right >= inner.right && outer.top <= inner.top && outer.bottom >= inner.bottom;

const isDot = ({ left, right, top, bottom }) => right - left <= 10 && Math.abs(bottom - top - (right - left)) <= 1;
// A line of code has its own place, and its colors are layers that can't be read (ink.mjs).
const isCode = ({ leaf }) => Boolean(leaf?.code);
const isThumb = ({ left, right, top, bottom }) => right - left <= THUMB && bottom - top > 2 * (right - left);

// An icon stands in a box of its own, which its shape needn't fill.
const boxOf = ({ left, right, top, bottom }) => {
  const [x, y] = [Math.max(0, GLYPH - (right - left)) / 2, Math.max(0, GLYPH - (bottom - top)) / 2];
  return { left: left - x, right: right + x, top: top - y, bottom: bottom + y };
};

// All that's to be seen, each as { kind, left, right, top, bottom, says, scrolls }: a line of words by its letters, an icon, a box, or a line that
// parts two things. `ends` tells whether what scrolls it has more past its edge.
// A letter by itself, or two as on a doc's small picture, stands on its lowest pixel, unless one has a tail. Its foot was read as the bar of an A or a T
// or the bowl of a P, where most of its columns end.
const standing = ({ says }) =>
  /^[A-PR-Z0-9][A-PR-Za-fhik-or-xz0-9]?$/.test(says) ? (line) => ({ ...line, foot: line.bottom }) : (line) => line;
function thingsIn(leaves, shapes) {
  const lines = leaves
      .filter(({ kind, lines }) => kind === "words" && lines?.length)
      .flatMap((leaf) =>
        leaf.lines.map(standing(leaf)).map((line) => ({
          kind: "words",
          leaf,
          part: leaf.part,
          left: line.left,
          right: line.right + 1,
          top: Math.max(line.top, line.foot + 1 - Math.round(leaf.size * CAPITAL)),
          bottom: line.foot + 1,
          says: leaf.says,
          scrolls: leaf.scrolls,
          isOver: leaf.isOver,
        })),
      ),
    icons = leaves
      .filter(({ kind, ink }) => kind !== "words" && ink)
      .map((leaf) => ({
        ...boxOf(leaf.ink),
        kind: "icon",
        leaf,
        part: leaf.part,
        says: leaf.says.split("/").pop(),
        scrolls: leaf.scrolls,
        isOver: leaf.isOver,
      })),
    boxes = shapes.map(({ box, line, ...shape }) => ({
      ...box,
      kind:
        line || (box.bottom - box.top <= LINE && box.right - box.left >= LONG)
          ? box.bottom - box.top <= LINE && box.right - box.left >= LONG
            ? "rule"
            : "edge"
          : "box",
      line,
      part: shape.part,
      id: shape.id,
      says: shape.says,
      scrolls: shape.scrolls,
      isField: shape.isField,
      isOver: shape.floats,
      marks: shape.marks,
      endCut: (shape.cut?.[0] && shape.cut[3]) || (shape.cut?.[1] && shape.cut[2]),
      isCut: shape.cut?.some(Boolean) || shape.stretches || shape.scrolls[0]?.id === shape.says,
    }));
  return [...lines, ...icons, ...boxes.filter((box) => box.kind !== "edge" && !isThumb(box))];
}

// A line that stands between two things in one row.
const isUpright = ({ box: { left, right, top, bottom }, line }) =>
  !line && right - left <= LINE && bottom - top >= GLYPH && bottom - top <= FLAT;

// What's in a box, or nothing for one whose edge can't be seen: it's cut by its page's, or something floats over it or lies on its edge.
function heldBy(box, things, isButton = false) {
  const page = things.filter((one) => one.part === box.part),
    [top, bottom] = [Math.min(...page.map(({ top }) => top)), Math.max(...page.map(({ bottom }) => bottom))],
    isLid = (one) =>
      one.kind === "box" &&
      one !== box &&
      overlap(one, box) > 0 &&
      beside(one, box) > 0 &&
      (box.isOver
        ? one.isOver && !holds(one, box) && !holds(box, one)
        : one.isOver || (!holds(one, box) && !holds(box, one)));
  // At the top or the foot of the page it's the page, or cut by it, unless it's a button there.
  const isEnd = (!isButton || box.isCut) && (box.top <= top || box.bottom >= bottom);
  if (isEnd || page.some(isLid)) return [];
  return page.filter((one) => one !== box && one.isOver === box.isOver && holds(box, one));
}

// Of what's on one line, the words say where it is: an icon or a button beside them is as tall as it is.
const isLed = (one, all) =>
  one.kind !== "words" &&
  all.some(
    (word) =>
      word.kind === "words" &&
      beside(word, one) >= (word.bottom - word.top) / 2 &&
      one.bottom - one.top <= FLAT &&
      !(one.kind === "box" && holds(one, word)),
  );

// The edge or the shine of a box, and not something between two things.
const isEdgeOf = (rule, box) =>
  box.kind === "box" &&
  overlap(box, rule) >= (rule.right - rule.left) * 0.9 &&
  rule.right - rule.left >= (box.right - box.left) * 0.6 &&
  (Math.abs(rule.top - box.top) <= LINE || Math.abs(rule.bottom - box.bottom) <= LINE);
// A track between two steps, or the like, is a part of what it's in: a line that parts two things goes most of the way across.
const isAcross = (rule, things) => {
  const around = things.filter((one) => one.part === rule.part && one !== rule),
    box = around
      .filter((one) => one.kind === "box" && holds(one, rule))
      .sort((a, b) => a.right - a.left - (b.right - b.left))[0],
    [left, right] = box
      ? [box.left, box.right]
      : [Math.min(...around.map(({ left }) => left)), Math.max(...around.map(({ right }) => right))];
  return rule.right - rule.left >= (right - left) * ACROSS;
};

// The edge of the bar at a page's top or foot, whose words stand in the middle of the bar.
const isBar = (rule, things) => {
  const page = things.filter(({ part }) => part === rule.part);
  return (
    rule.top - Math.min(...page.map(({ top }) => top)) <= BAR ||
    Math.max(...page.map(({ bottom }) => bottom)) - rule.bottom <= BAR
  );
};

// Whether the room at that end of what scrolls is only what's left over, or what's cut: it's as tall as the room it has, or there's more in it than
// can be seen.
function isLoose(one, other, side, leaves) {
  return one.scrolls.some(({ id, stretches }) => {
    if (other.scrolls.some((its) => its.id === id)) return false;
    if (stretches) return true;
    const inIt = leaves.filter(
      (leaf) => leaf.part === one.part && leaf.kind === "words" && leaf.scrolls.some((its) => its.id === id),
    );
    return !(side === "over" ? inIt.at(-1) : inIt[0])?.ink;
  });
}

// The hills and what lives on them, which stand on the edge of what they're in.
const isScene = (leaf) =>
  leaf?.kind !== "words" && /\/(animal|steps|land|light)-[\w-]+\.(svg|png)$/.test(leaf?.says ?? "");

// The letters at one end of something. A row that's lit has an edge of its own and the next one has none, so where either is a box its letters count
// as well as its edge, and room is uneven only when it is by both.
const lettersOf = (one, side, all) => {
  if (one.kind !== "box") return one[side];
  const words = all.filter((word) => word.kind === "words" && holds(one, word)).map((word) => word[side]);
  return words.length ? (side === "top" ? Math.min(...words) : Math.max(...words)) : one[side];
};

// ---- over and under a line

function besideRules(leaves, shapes) {
  const things = thingsIn(leaves, shapes);
  return things
    .filter(
      (rule) =>
        rule.kind === "rule" &&
        isAcross(rule, things) &&
        !isBar(rule, things) &&
        !things.some((box) => box.part === rule.part && isEdgeOf(rule, box)),
    )
    .flatMap((rule) => {
      const near = things.filter(
          (one) =>
            one !== rule &&
            one.part === rule.part &&
            one.isOver === rule.isOver &&
            overlap(one, rule) > 0 &&
            !holds(one, rule),
        ),
        solid = near.filter((one) => one.kind === "rule" || !isLed(one, near)),
        over = solid.filter(({ bottom }) => bottom <= rule.top).sort((a, b) => b.bottom - a.bottom)[0],
        under = solid.filter(({ top }) => top >= rule.bottom).sort((a, b) => a.top - b.top)[0];
      if (!over || !under || isCode(over) || isCode(under) || over.kind === "rule" || under.kind === "rule") return [];
      if (isLoose(over, rule, "over", leaves) || isLoose(under, rule, "under", leaves)) return [];
      const [up, down] = [rule.top - over.bottom, under.top - rule.bottom],
        letters = [rule.top - lettersOf(over, "bottom", near), lettersOf(under, "top", near) - rule.bottom];
      return isOdd(up, down) && isOdd(...letters)
        ? [
            {
              kind: "line",
              id: rule.id,
              part: rule.part,
              by: Math.abs(up - down),
              at: [rule.left, rule.top],
              says: `the line between “${short(over.says)}” and “${short(under.says)}” has ${px(up)}px over it and ${px(down)}px under it`,
            },
          ]
        : [];
    });
}

// ---- beside a line that stands between two things in a bar

function besideUprights(leaves, shapes) {
  const things = thingsIn(leaves, shapes).filter(({ kind }) => kind !== "rule");
  return shapes.filter(isUpright).flatMap(({ part, id, box, floats }) => {
    const near = things.filter(
        (one) =>
          one.part === part &&
          one.isOver === floats &&
          beside(one, box) >= Math.min(one.bottom - one.top, box.bottom - box.top) / 2 &&
          !holds(one, box),
      ),
      left = near.filter(({ right }) => right <= box.left).sort((a, b) => b.right - a.right)[0],
      right = near.filter((one) => one.left >= box.right).sort((a, b) => a.left - b.left)[0];
    if (!left || !right) return [];
    const [before, after] = [box.left - left.right, right.left - box.right];
    return isOddAcross(before, after) && Math.abs(before - after) <= LEFT_OVER
      ? [
          {
            kind: "upright",
            id,
            part,
            by: Math.abs(before - after),
            at: [box.left, box.top],
            says: `the line between “${short(left.says)}” and “${short(right.says)}” has ${px(before)}px left of it and ${px(after)}px right of it`,
          },
        ]
      : [];
  });
}

// ---- in a bar that floats, which is as wide as what's in it

export function holesInBars(leaves, shapes) {
  const things = thingsIn(leaves, shapes).filter(({ kind }) => kind !== "rule"),
    uprights = shapes
      .filter(isUpright)
      .map(({ box, part, floats }) => ({ ...box, part, isOver: floats, says: "its line" }));
  return things
    .filter((one) => one.kind === "box" && one.isOver && !one.isCut && one.bottom - one.top <= FLAT)
    .flatMap((bar) => {
      const inside = [...things, ...uprights].filter(
        (one) => one !== bar && one.part === bar.part && one.isOver && holds(bar, one),
      );
      if (inside.length < 2) return [];
      // Only split gaps between measured items. Rounded ends outside them aren't buttons.
      const start = Math.min(...inside.map((one) => one.left)),
        end = Math.max(...inside.map((one) => one.right));
      for (const mark of bar.marks ?? [])
        if (mark.left >= start && mark.right <= end) inside.push({ ...mark, says: "a mark" });
      inside.sort((a, b) => a.left - b.left);
      let before = inside[0],
        most;
      for (const one of inside.slice(1)) {
        const by = one.left - before.right;
        if (by > (most?.by ?? HOLE)) most = { one, before, by };
        if (one.right > before.right) before = one;
      }
      return most
        ? [
            {
              kind: "hole",
              id: bar.id,
              part: bar.part,
              by: most.by,
              at: [most.before.right, bar.top],
              says: `a bar has ${px(most.by)}px with nothing in it between “${short(most.before.says)}” and “${short(most.one.says)}”`,
            },
          ]
        : [];
    });
}

// ---- in a box

function insideBoxes(leaves, shapes) {
  const things = thingsIn(leaves, shapes);
  return things
    .filter(({ kind, isCut, isField }) => kind === "box" && !isCut && !isField)
    .flatMap((box) => {
      const inIt = heldBy(box, things),
        seen = inIt.filter((one) => !isLed(one, inIt));
      if (!seen.some(({ kind }) => kind === "words") || seen.some(isCode)) return [];
      const first = seen.reduce((a, b) => (b.top < a.top ? b : a)),
        last = seen.reduce((a, b) => (b.bottom > a.bottom ? b : a));
      if ([first, last].some(({ leaf }) => isScene(leaf))) return [];
      if (isLoose(first, box, "under", leaves) || isLoose(last, box, "over", leaves)) return [];
      const [up, down] = [first.top - box.top, box.bottom - last.bottom],
        letters = [lettersOf(first, "top", inIt) - box.top, box.bottom - lettersOf(last, "bottom", inIt)],
        // With buttons beside the words, which can be what fills it.
        all = [
          Math.min(...inIt.map(({ top }) => top)) - box.top,
          box.bottom - Math.max(...inIt.map(({ bottom }) => bottom)),
        ];
      // A line of words has some room of its own over and under its letters, which a button or a bar at the other end hasn't.
      const own = (first.kind === "words") === (last.kind === "words") ? 0 : LEADING * (first.leaf ?? last.leaf).size,
        isTheirs = first.kind === "words" ? up > down && up - down <= own : down > up && down - up <= own;
      return !isTheirs && [[up, down], letters, all].every((room) => isOdd(...room))
        ? [
            {
              kind: "box",
              id: box.id,
              part: box.part,
              by: Math.abs(up - down),
              at: [box.left, box.top],
              says: `the box “${short(box.says)}” has ${px(up)}px over “${short(first.says)}” and ${px(down)}px under “${short(last.says)}”`,
            },
          ]
        : [];
    });
}

// ---- a label in its button

// The row over a page fills its pane. In a narrow one its parts can stand so close that it looked like a button with "All" at its end, in one
// run of two (2027-01-02).
const ROWS = new Set(["page-bar"]);

function insideButtons(leaves, shapes) {
  const seen = new Set(), // A wrapper as large as the button is no thing it holds, or is in.
    things = thingsIn(leaves, shapes).filter(({ kind, part, left, right, top, bottom }) => {
      const at = `${part} ${left} ${right} ${top} ${bottom}`;
      return kind !== "box" || (!seen.has(at) && seen.add(at));
    });
  // A card can hide one end of a bar, leaving what looks like a button with its label off center.
  return things
    .filter(
      ({ kind, id, top, bottom, isField, endCut }) =>
        kind === "box" && !isField && !endCut && !ROWS.has(id) && bottom - top <= FLAT,
    )
    .flatMap((box) => {
      const inIt = heldBy(box, things, true),
        lines = inIt.filter(({ kind }) => kind === "words");
      if (
        !lines.length ||
        lines.some(isCode) ||
        inIt.some((one) => one.kind === "rule" || (one.kind === "box" && !isDot(one)))
      )
        return [];
      const inRow = inIt.toSorted((a, b) => a.left - b.left);
      // Something pushed to its other end leaves what room there is in between.
      if (inRow.some((one, i) => i && one.left - inRow[i - 1].right > 24)) return [];
      const [left, right] = [inRow[0].left - box.left, box.right - Math.max(...inRow.map(({ right }) => right))],
        outer = things
          .filter(
            (one) => one.kind === "box" && one !== box && one.part === box.part && holds(one, box) && !holds(box, one),
          )
          .sort((a, b) => a.right - a.left - (b.right - b.left))[0];
      // A row as wide as what it's in.
      if (
        outer &&
        left < right &&
        Math.abs(box.left - outer.left - (outer.right - box.right)) <= OFF &&
        box.left - outer.left <= FLAT
      )
        return [];
      return isOddAcross(left, right) && right - left <= LEFT_OVER
        ? [
            {
              kind: "button",
              id: box.id,
              part: box.part,
              by: Math.abs(left - right),
              at: [box.left, box.top],
              says: `the button “${short(lines[0].says)}” has ${px(left)}px left of its label and ${px(right)}px right of it`,
            },
          ]
        : [];
    });
}

// ---- between things of one kind

// What an id says of the kind of thing it is: its words up to the first that tells one from the next, like "row-question" of "row-question-41".
const kindOf = (id) => /^[a-z]+(-[a-z]+)*(?![^-:~|])/.exec(id)?.[0] ?? id;
const firstOf = (kind) => kind.split("-")[0]; // One may be called by a name, like "space-shop".

function betweenAlike(leaves, shapes) {
  const between = thingsIn(leaves, shapes),
    boxes = between.filter(({ kind }) => kind === "box"),
    byThing = new Map();
  for (const leaf of leaves) {
    // On a sheet of one part, what stands under what is the sheet's own doing.
    if (!leaf.page || leaf.kind !== "words" || leaf.prose || leaf.code || !leaf.lines?.length) continue;
    for (const [i, [key, id]] of leaf.chain.entries()) {
      if (!id || !i) continue;
      const over = leaf.chain.slice(i + 1).find(([, id]) => id)?.[0] ?? null;
      if (!byThing.has(key)) byThing.set(key, { key, id, over, part: leaf.part, leaves: [], scrolls: leaf.scrolls });
      byThing.get(key).leaves.push(leaf);
    }
  }
  const things = [...byThing.values()].map((one) => {
      const seen = thingsIn(one.leaves, []),
        all = {
          left: Math.min(...seen.map(({ left }) => left)),
          right: Math.max(...seen.map(({ right }) => right)),
          top: Math.min(...seen.map(({ top }) => top)),
          bottom: Math.max(...seen.map(({ bottom }) => bottom)),
        },
        own = boxes.find((box) => box.part === one.part && box.id === one.id && holds(box, all));
      return { ...one, ...(own ?? all), says: one.leaves[0].says, kind: kindOf(one.id) };
    }),
    inLists = (by) =>
      Object.values(
        Object.groupBy(things, (one) => `${one.part} ${one.over} ${by(one.kind)} ${one.leaves[0].size}`),
      ).filter(({ length }) => length > 2),
    lists = [
      ...inLists((kind) => kind),
      ...inLists(firstOf).filter((list) => list[0].over && new Set(list.map(({ kind }) => kind)).size === list.length),
    ];
  return lists.flatMap((list) => {
    const down = list.toSorted((a, b) => a.top - b.top),
      gaps = down
        .slice(1)
        .map((one, i) => ({ one, over: down[i], by: one.top - down[i].bottom }))
        // Nothing of another kind stands between them.
        .filter(
          ({ one, over, by }) =>
            by >= 0 &&
            !between.some(
              (other) =>
                other.part === one.part &&
                overlap(other, one) > 0 &&
                other.top < one.top &&
                other.bottom > over.bottom &&
                !holds(other, one) &&
                !holds(other, over) &&
                !holds(over, other) &&
                !holds(one, other),
            ),
        )
        .sort((a, b) => a.by - b.by),
      [least, most] = [gaps[0], gaps.at(-1)];
    if (!most || !isOdd(most.by, least.by)) return [];
    const usual = gaps[Math.floor((gaps.length - 1) / 2)],
      odd = most.by - usual.by >= usual.by - least.by ? most : least,
      other = odd === most ? least : most;
    return [
      {
        kind: "between",
        id: odd.one.kind,
        part: odd.one.part,
        by: most.by - least.by,
        at: [odd.one.left, odd.one.top],
        says: `“${short(odd.one.says)}” is ${px(odd.by)}px under “${short(odd.over.says)}”, and “${short(other.one.says)}” ${px(other.by)}px under “${short(other.over.says)}”`,
      },
    ];
  });
}

// ---- a column with nothing in it

function emptyColumns(leaves) {
  const inked = new Set(leaves.filter(({ ink }) => ink).map(({ chain }) => chain[0][0]));
  return leaves
    .filter(
      ({ kind, part, code, lines, column }) =>
        kind === "words" &&
        !code &&
        lines?.length &&
        column &&
        !column.leaves.some((key) => inked.has(key)) &&
        // One laid over the row, as the icon of a heading that folds is.
        !leaves.some(
          (one) =>
            one.ink &&
            one.part === part &&
            one.ink.right <= lines[0].left + 1 &&
            one.ink.right > lines[0].left - column.wide - BESIDE &&
            beside(one.ink, lines[0]) > 0,
        ),
    )
    .map(({ part, says, column, chain, lines: [{ left, top }] }) => ({
      kind: "column",
      id: chain.find(([, id]) => id)?.[1] ?? "",
      part,
      by: column.wide,
      at: [left, top],
      says: `“${short(says)}” has a column of ${px(column.wide)}px before it with nothing in it`,
    }));
}

// ---- a heading's icon, said again

// A row's icon says what sets it apart from the next, so one that has its heading's says nothing (Tommy, 12/28: "it seems redundant there").
const headingOf = ({ chain }) => chain.find(([, id]) => /^section-/.test(id ?? ""))?.[1] ?? null;
function headingsAgain(leaves) {
  const icons = leaves
    .filter(({ kind, ink, says }) => kind !== "words" && ink && !/chevron/.test(says)) // An arrow says it folds, on each thing that does.
    .map((leaf) => ({ leaf, ...boxOf(leaf.ink), heading: headingOf(leaf) }));
  return icons.flatMap(({ leaf, left, top, heading }) => {
    if (heading) return [];
    const over = icons
      .filter((one) => one.heading && one.leaf.part === leaf.part && Math.abs(one.left - left) <= OFF && one.top < top)
      .sort((a, b) => b.top - a.top)[0];
    return over?.leaf.says === leaf.says
      ? [
          {
            kind: "again",
            id: over.heading,
            part: leaf.part,
            by: 0,
            at: [left, top],
            says: `a row under ${over.heading.replace("section-", "")} has its heading's own icon, ${leaf.says.split("/").pop()}`,
          },
        ]
      : [];
  });
}

export function emptyRoom(leaves, shapes) {
  // A page that was cut off has boxes with nothing in them.
  const known = new Set(leaves.map(({ part }) => part)),
    its = shapes.filter(({ part }) => known.has(part));
  return unmeant(
    [
      besideRules,
      besideUprights,
      holesInBars,
      insideBoxes,
      insideButtons,
      betweenAlike,
      emptyColumns,
      headingsAgain,
    ].flatMap((finds) => finds(leaves, its)),
  );
}

// Those the window says were `cut` off in that photo, or all there are when it has no box at all. One page can have none, like the sidebar's foot.
export const unmeasured = (leaves, shapes, cut = []) =>
  shapes.length ? cut : [...new Set([...cut, ...leaves.map(({ part }) => part)])];
