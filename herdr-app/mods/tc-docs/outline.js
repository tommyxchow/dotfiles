// What a doc's outline lists: every main heading, with the sub-headings of the section being read
// under it, since all of them at once would run longer than the page. A heading says when something
// under it changed since the doc was read, and where its questions stand.

import { listOf, shownLetter } from "./shared/decision.js";

const levelOf = ({ kind }) => (kind === "h2" ? 2 : kind === "h3" ? 3 : null);

// The main heading and the sub-heading the reader is in, given the last piece they've reached.
export function readingAt(blocks, last) {
  let sub = -1;
  for (let i = Math.min(last, blocks.length - 1); i >= 0; i--) {
    if (blocks[i].kind === "h2") return { section: i, sub };
    if (sub < 0 && blocks[i].kind === "h3") sub = i;
  }
  return { section: blocks.findIndex((b) => b.kind === "h2"), sub: -1 };
}

// Every heading as { at, level, end }, `end` being the piece after all that's under it. Found once for each doc.
const heads = new WeakMap();
function headsOf(blocks) {
  if (heads.has(blocks)) return heads.get(blocks);
  const all = [],
    open = [];
  blocks.forEach((block, at) => {
    const level = levelOf(block);
    if (!level) return;
    while (open.at(-1)?.level >= level) open.pop().end = at;
    const head = { at, level, end: blocks.length };
    all.push(head);
    open.push(head);
  });
  heads.set(blocks, all);
  return all;
}

// A line between two parts, or a piece with nothing in it. One like it can be anywhere in the doc, so it's neither new nor old.
const saysNothing = ({ kind, text }) => !text || (kind === "text" && !/[\p{L}\p{N}]/u.test(text));
// The sections that are new down to their last piece, small ones inside another too, as { heads, inside }: where the heading of each is,
// and every piece in one.
export function newSections(blocks, isNew) {
  const heads = new Set(),
    inside = new Set();
  for (const { at, end } of headsOf(blocks)) {
    let i = at;
    while (i < end && (isNew(i) || saysNothing(blocks[i]))) i++;
    if (i < end) continue;
    heads.add(at);
    for (i = at; i < end; i++) inside.add(i);
  }
  return { heads, inside };
}

const STATES = ["open", "picked", null, "sent"];
// While one is still open it takes priority. A heading can cover several picks.
export function standsFor(asked) {
  const state = STATES.find((state) => asked.some((q) => q.state === state)) ?? null;
  const letters = state === "picked" ? asked.flatMap((q) => (q.letter ? [shownLetter(q.letter)] : [])) : [];
  return { state, letter: listOf(letters) ?? null };
}
// Each row has its heading's piece `at`, the main heading `under` it belongs to and `branches` if it has sub-headings.
// `opens` says which main headings list theirs, `changed` whether a piece did, and `questions` are { at, state, letter },
// as `Answers.standings` has them.
// One the page doesn't draw, `over` the summary, is left out, unless there's something under it to go to.
export function outlineOf(
  blocks,
  opens,
  { changed = /** @returns {boolean} */ (_i) => false, questions = [], over = -1 } = {},
) {
  let under = -1,
    open = false;
  const anyChanged = (at, end) => {
    for (let i = at; i < end; i++) if (changed(i)) return true;
    return false;
  };
  return headsOf(blocks).flatMap(({ at, level, end }, i, heads) => {
    if (level === 2) {
      under = at;
      open = opens(at);
    } else if (!open) return [];
    const asked = questions.filter((q) => q.at >= at && q.at < end),
      branches = level === 2 && heads[i + 1]?.level === 3;
    if (at === over && !branches && !asked.length) return [];
    return [
      {
        at,
        sub: level === 3,
        branches,
        under,
        fresh: anyChanged(at, end),
        asks: asked.length > 0,
        ...standsFor(asked),
      },
    ];
  });
}
