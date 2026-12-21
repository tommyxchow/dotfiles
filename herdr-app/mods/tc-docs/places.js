// Where someone stopped in each doc, kept once its tab is closed, so a long doc opens there again and
// its row can say how much is left. A doc at its top or its end has no place to keep.

const KEPT = 100; // The newest ones. Older docs start at the top again.
const WORDS = 80; // Enough of a piece to find it again in a doc that was saved since.
const LONG = 3, STARTED = 0.1; // A doc of fewer minutes, or one barely begun, isn't worth a count.

let raw = null, places = {};
function kept() {
  const now = localStorage.getItem("places") ?? "{}";
  if (now !== raw) { raw = now; places = JSON.parse(now); }
  return places;
}
const start = (block) => (block?.text ?? block?.src ?? "").slice(0, WORDS);

// `place` is { hash, piece, share }, piece 0 being the title, or null for none.
export function keepPlace(doc, place) {
  const { [doc.key]: was, ...rest } = kept();
  if (!place && !was) return;
  const all = place ? { ...rest, [doc.key]: { hash: place.hash, piece: place.piece, share: place.share, words: start(doc.blocks[place.piece - 1]) } } : rest;
  localStorage.setItem("places", JSON.stringify(Object.fromEntries(Object.entries(all).slice(-KEPT))));
}

// The place in this version of the doc: the same piece, or in one saved since, the piece that starts
// with the same words. With neither it opens at the top.
export function placeIn(doc) {
  const place = kept()[doc.key];
  if (!place) return null;
  if (place.hash === doc.hash) return { hash: doc.hash, piece: place.piece, share: place.share };
  const at = place.words ? doc.blocks.findIndex((block) => start(block) === place.words) : -1;
  return at < 0 ? null : { hash: doc.hash, piece: at + 1, share: place.share };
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
    const upTo = [0, ...doc.blocks.map((b) => (sum += (b.text ?? "").split(/\s+/).filter(Boolean).length))];
    counted.set(doc, upTo);
  }
  const upTo = counted.get(doc), all = upTo.at(-1), before = upTo[Math.max(0, place.piece - 1)] ?? all, read = (before + ((upTo[place.piece] ?? all) - before) * Math.min(1, Math.max(0, place.share))) / (all || 1);
  return read < STARTED ? null : Math.max(1, Math.round(doc.minutes * (1 - read)));
}
