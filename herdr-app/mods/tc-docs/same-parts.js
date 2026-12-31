// Which parts of a doc are as they were before a save, wherever they are now. Only a draw says how tall a part is, so without this one
// line more in a long doc had every part of it drawn again, 23 ms at a time and 15 times over, and each of its pictures read again
// from its file. Herdr stopped one of those draws about four times an hour (2026-12-25).

import { spaceAround } from "./shared/page.js";
import { groupAt } from "./groups.js";
import { breaksIn, questionsIn } from "./questions.js";
import { inTop } from "./tldr.js";

// For each part, all that decides how tall it is but the page's width and what's going on in it: its words, the room its neighbors
// give it, and where it is in a question or a group of pictures.
const drawnAs = new WeakMap();
function looks(doc) {
  if (!drawnAs.has(doc)) {
    const { blocks } = doc,
      breaks = breaksIn(doc),
      asks = new Map();
    for (const { at, options } of questionsIn(doc)) {
      asks.set(at, blocks[at - 1]?.kind === "image" ? "under a picture" : "asks");
      options.forEach((option, i) => asks.set(option.at, `${i + 1} of ${options.length}`));
    }
    drawnAs.set(
      doc,
      blocks.map((block, i) => {
        const group = groupAt(doc, i);
        return JSON.stringify([
          group ? group.all.map((at) => blocks[at]) : block,
          group?.first === i,
          spaceAround(blocks, i),
          breaks.has(i),
          breaks.has(i + 1),
          asks.get(i) ?? "",
        ]);
      }),
    );
  }
  return drawnAs.get(doc);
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
