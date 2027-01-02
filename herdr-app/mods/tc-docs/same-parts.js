// Which parts of a doc are as they were before a save, wherever they are now. Only a draw says how tall a part is, so without this one
// line more in a long doc had every part of it drawn again, 23 ms at a time and 15 times over, and each of its pictures read again
// from its file. Herdr stopped one of those draws about four times an hour (2026-12-25).

import { spaceAround } from "./shared/page.js";
import { groupAt } from "./groups.js";
import { keySteps } from "./comment-store.js";
import { breaksIn, questionsIn } from "./questions.js";
import { SMALL, inSteps } from "./store.js";
import { inTop } from "./tldr.js";

// For each part, all that decides how tall it is but the page's width and what's going on in it: its words, the room its neighbors
// give it, and where it is in a question or a group of pictures.
const drawnAs = new WeakMap();
function looks(doc) {
  for (const _step of lookSteps(doc));
  return drawnAs.get(doc);
}
// The same a part at a time, so a save can have them before its doc takes the place of the one that's up: both docs at once stood still for 14 ms.
export function* lookSteps(doc) {
  if (!drawnAs.has(doc)) {
    const { blocks } = doc,
      breaks = breaksIn(doc),
      asks = new Map(),
      all = [];
    for (const { at, options } of questionsIn(doc)) {
      asks.set(at, blocks[at - 1]?.kind === "image" ? "under a picture" : "asks");
      options.forEach((option, i) => asks.set(option.at, `${i + 1} of ${options.length}`));
    }
    for (const [i, block] of blocks.entries()) {
      const group = groupAt(doc, i);
      all.push(
        JSON.stringify([
          group ? group.all.map((at) => blocks[at]) : block,
          group?.first === i,
          spaceAround(blocks, i),
          breaks.has(i),
          breaks.has(i + 1),
          asks.get(i) ?? "",
        ]),
      );
      yield;
    }
    drawnAs.set(doc, all);
  }
}

// For each part of `now`, where it was in `was` and whether it's the `same`. One that isn't is taken for the one that was at its place,
// reworded, if that's nowhere else now, and is at -1 where it's new. One that went into the summary or out of it is still that one, so what's
// typed on it stays, but it isn't drawn the same.
export function sameParts(was, now) {
  const old = looks(was),
    all = looks(now),
    stays = new Set(all),
    at = Map.groupBy(old.keys(), (i) => old[i]);
  let last = -1;
  return all.map((look, i) => {
    const some = at.get(look);
    // Of several alike the next one down, since a comment can be on one of them.
    if (some) {
      last = some.find((place) => place > last) ?? some[0];
      return { at: last, same: inTop(was, last) === inTop(now, i) };
    }
    const next = last + 1;
    if (next >= old.length || stays.has(old[next])) return { at: -1, same: false };
    return { at: (last = next), same: false };
  });
}
// What a save goes by to keep you where you are: which parts of `was`, the doc that's up, are still there in `now`.
export async function partsReady(was, now, rest) {
  if (!was || was === now) return;
  await inSteps(
    (function* () {
      for (const doc of [was, now])
        for (const steps of [keySteps(doc), lookSteps(doc)]) for (const _step of steps) yield SMALL;
    })(),
    rest,
  );
}
