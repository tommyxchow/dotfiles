// Two versions of the same words: `ours`, just typed, and `theirs`, kept by another page since ours was last the same as what's kept, which was `had`.
// Gives the one that stands, or null where both say something the other doesn't. Then both are kept whole, each as a draft of its own, and nobody
// joins them: letters put together from two edits can say what nobody wrote ("send it later" and "check it today" became "send it later check", 12/31).
export function standing(had, ours, theirs) {
  if (theirs === had || theirs === ours) return ours;
  if (ours === had) return theirs;
  if (theirs && ours.startsWith(theirs)) return ours;
  if (ours && theirs.startsWith(ours)) return theirs;
  return theirs ? (ours ? null : theirs) : ours;
}
// The second version's name, from the first's. The same each time, so one that's typed on in stays one draft and not one for every letter.
// A "~" in it would read as the end of the id in a send (`wayOf` in doc-comments.js).
export const secondOf = (id) => `${id}.2`;
// The first of those names that `isFree`.
export function freeSecondOf(id, isFree) {
  const second = secondOf(id);
  return isFree(second) ? second : freeSecondOf(second, isFree);
}
