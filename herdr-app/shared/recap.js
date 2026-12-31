// The biggest things of a day and the clean view of each one's picture, for the cards of Today (tc-docs/today-front.js). It draws nothing, reads
// nothing and has no clock, and takes lines as shared/day-told.js has them, so a week or any other dates can be told by it too.

import { isVideo } from "./markdown.js";
import { headlineIn, seenOf } from "./today-front.js";

export const MOST = 7; // As many big things as a page tells by itself.

// ---- a picture's clean view

const NOW = /^(?:after|now|new)\b/i,
  WAS = /^(?:before|today)\b/i, // As picture.mjs has it: how it was, or still is.
  LEAST = 480, // Pixels across, under which it would be drawn blurred or tiny.
  BROAD = 3000, // And over which nothing in it can be read: more than a laptop's whole screen, so it's many things on one sheet.
  LOW = 160,
  WIDEST = 5, // As `seenOf` has it: a strip says nothing.
  EDGE = 4; // A sheet's own frame around each of its photos.
const shapeOf = ([, , wide, high]) => wide / high,
  isGood = (box) => shapeOf(box) >= 1.2 && shapeOf(box) <= 3.4;
// The one part of a comparison sheet to show by itself, as { view, viewLight }, each [x, y, wide, high] in the picture's own pixels, or { isSheet } where
// none is any good and nothing for a picture that's no sheet. picture.mjs keeps in each sheet where its photos are and what they're called, so it's what came out and never the Before. `viewLight`
// is there only where the sheet has another photo for a light page.
export function viewIn(note) {
  /** @returns {{ cap?: string, box: [number, number, number, number] }[]} */
  const listOf = (some) => (Array.isArray(some) ? some.filter((one) => one?.box?.length === 4) : []),
    panels = listOf(note?.panels),
    marks = listOf(note?.marks);
  const all = panels
    .filter(({ cap = "" }) => !WAS.test(cap))
    .map(({ cap = "", box: [x, y, wide, high] }) => {
      /** @type {[number, number, number, number]} */
      const box = [x + EDGE, y + EDGE, wide - 2 * EDGE, high - 2 * EDGE];
      return { cap, box };
    })
    .filter(({ box }) => box[2] >= LEAST && box[3] >= LOW && shapeOf(box) <= WIDEST);
  const isMarked = ({ box: [x, y, wide, high] }) =>
      marks.some(({ box: [left, top] }) => left >= x && left <= x + wide && top >= y && top <= y + high),
    worth = (one) => 4 * Number(NOW.test(one.cap)) + 2 * Number(isGood(one.box)) + Number(!isMarked(one)),
    best = (other) =>
      all.filter(({ cap }) => !other.test(cap)).sort((a, b) => worth(b) - worth(a))[0]?.box ?? all[0]?.box;
  const view = best(/\blight\b/i),
    light = best(/\bdark\b/i);
  return view ? { view, ...(light !== view && { viewLight: light }) } : panels.length ? { isSheet: true } : {};
}
const isBusy = ({ src, was, view, isSheet }) =>
  !was && !view && (isSheet || /before|after|compar|sheet/i.test(src.split("/").at(-1)));
// A picture of a page of this kind, from a doc on it. Inside one it reads as a second page, with a date and a headline of its own.
const MIRROR = /(?:^|\/)today-[\w-]+\//i;
// Whether a picture says something at a glance: a clean view, and not two or four small screens with labels of their own.
export const isClear = (picture) => {
  const its = seenOf(picture, true),
    [wide] = its?.view?.slice(2) ?? its?.size ?? [LEAST];
  return Boolean(its) && !isBusy(its) && !MIRROR.test(its.src) && wide >= LEAST && wide <= BROAD;
};
// What's drawn large of a picture: it, a video too, or null where it would say nothing.
export const clearOf = (picture) => (isClear(picture) || isVideo(seenOf(picture)?.src ?? "") ? picture : null);

// ---- the biggest

// Work on many things at once reads as a report on it: "All 474 docs checked", "Every new doc is written the new way".
const IN_BULK = /^(?:all|every|both|the older)\b|\b(?:are|is|was|were) (?:checked|sorted|done|rewritten)\b/i,
  TOLD = new Set(["live", "built", "read"]);
const LONG = 80; // A longer title is three lines of large type.
const worth = (one) =>
  // One part of a sheet is sure to be clean, and a whole picture only looks so.
  (seenOf(one.picture) ? (isClear(one.picture) ? 4 + Number(Boolean(seenOf(one.picture, true).view)) : 1) : 0) +
  Number(one.kind === "live") +
  Number(Boolean(one.says)) +
  Number(Boolean(headlineIn(one.title)) && !headlineIn(one.title).rest) -
  3 * Number(Boolean(one.rough)) -
  3 * Number(IN_BULK.test(one.title)) -
  2 * Number(one.title.length > LONG);
// The biggest things, of as many parts of the day as there are: the best of each part before the second of any, the parts in the order they're in.
export function biggestOf(groups, most = MOST) {
  const all = groups.flatMap(({ lines }, part) =>
    lines
      .filter(({ main, kind }) => main && TOLD.has(kind))
      .map((line) => ({ line, worth: worth(line) }))
      .sort((a, b) => b.worth - a.worth)
      .map(({ line, worth }, nth) => ({ line, nth, part, size: worth - 2.5 * nth - 0.3 * part })),
  );
  return all
    .sort((a, b) => b.size - a.size)
    .slice(0, most)
    .sort((a, b) => a.nth - b.nth || a.part - b.part)
    .map(({ line }) => line);
}

const LITTLE = new Set(
  "the and for with that this what when your yours you its itself too now not has have from into out".split(" "),
);
// The words that say what something is about, without their plural.
export const wordsOf = (words) =>
  new Set(
    (words.toLowerCase().match(/[a-z]{3,}/g) ?? [])
      .filter((word) => !LITTLE.has(word))
      .map((word) => word.replace(/s$/, "")),
  );
// Whether some words go on about what a headline says, and don't start on something else.
export const goesOn = (headline, words) => {
  const its = wordsOf(headline);
  return [...wordsOf(words)].some((word) => its.has(word));
};
const SHARED = 3;
// The line a headline somebody wrote is about: the one that shares the most words with it, or null where none shares enough to be sure.
export function aboutOf(headline, lines) {
  const its = wordsOf(headline);
  let best = null;
  for (const line of lines) {
    const many = [...wordsOf(line.title)].filter((word) => its.has(word)).length;
    if (many >= SHARED && many > (best?.many ?? 0)) best = { line, many };
  }
  return best?.line ?? null;
}
