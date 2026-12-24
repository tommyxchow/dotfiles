// Where someone stopped in each doc, kept once its tab is closed, so a long doc opens there again and
// its row can say how much is left. A doc at its top or its end has no place to keep.

import { hash, wordCount } from "./shared/markdown.js";
import { tellKept, toldKept } from "./shared/tell.js";

const KEPT = 100; // The newest ones. Older docs start at the top again.
const WORDS = 80; // Enough of a piece to find it again in a doc that was saved since.
const LONG = 3,
  STARTED = 0.1; // A doc of fewer minutes, or one barely begun, isn't worth a count.

// In Herdr's shared state, since a page's own storage is kept by its props: a doc read in a tab that
// opened for it would have no place in the Docs page. Every panel can read that state, so the words are hashed.
export const PLACES = "tc.docs.places";
const kept = () => toldKept(PLACES) ?? {};
const start = (block) => {
  const words = (block?.text ?? block?.src ?? "").slice(0, WORDS);
  return words ? hash(words) : null;
};

// The pieces that start with those words. The list asks on every draw, so a doc's are hashed once.
const starts = new WeakMap();
function piecesWith(doc, words) {
  if (!starts.has(doc)) starts.set(doc, doc.blocks.map(start));
  return words ? starts.get(doc).flatMap((own, i) => (own === words ? [i + 1] : [])) : [];
}

// `place` is { hash, piece, share }, piece 0 being the title, or null for none.
export function keepPlace(doc, place) {
  const { [doc.key]: was, ...rest } = kept();
  if (!place && !was) return;
  const all = place
    ? {
        ...rest,
        [doc.key]: {
          hash: place.hash,
          piece: place.piece,
          share: place.share,
          words: start(doc.blocks[place.piece - 1]),
        },
      }
    : rest;
  tellKept(PLACES, Object.fromEntries(Object.entries(all).slice(-KEPT)));
}

// The place in this version of the doc: the same piece, or in one saved since, the nearest piece that
// starts with the same words, the later of two as near since docs mostly grow. With neither it opens at the top.
export function placeIn(doc) {
  const place = kept()[doc.key];
  if (!place) return null;
  if (place.hash === doc.hash) return { hash: doc.hash, piece: place.piece, share: place.share };
  const far = (piece) => Math.abs(piece - place.piece);
  const piece = piecesWith(doc, place.words).reduce(
    (best, at) => (best === null || far(at) <= far(best) ? at : best),
    null,
  );
  return piece === null ? null : { hash: doc.hash, piece, share: place.share };
}

// Minutes left from there, or null where that says nothing. The list asks for every row on every draw,
// so a doc's words are counted once.
const counted = new WeakMap();
export function minutesLeft(doc) {
  if (doc.minutes < LONG || !kept()[doc.key]) return null;
  const place = placeIn(doc);
  if (!place) return null;
  if (!counted.has(doc)) {
    let sum = 0;
    const upTo = [0, ...doc.blocks.map((b) => (sum += wordCount(b.text ?? "")))];
    counted.set(doc, upTo);
  }
  const upTo = counted.get(doc),
    all = upTo.at(-1),
    before = upTo[Math.max(0, place.piece - 1)] ?? all,
    share = (before + ((upTo[place.piece] ?? all) - before) * Math.min(1, Math.max(0, place.share))) / (all || 1);
  return share < STARTED ? null : Math.max(1, Math.round(doc.minutes * (1 - share)));
}
