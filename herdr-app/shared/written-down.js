// Words you typed for a question whose answers can't take them yet, written down where a restart finds them before anything else is done
// with them. There are two kinds: those from a box on Home or on a question's own page, which only the sidebar can keep, and it can be starting
// over just then; and those in the Inbox's box while the answer before them is on its way, which they're no part of. Until 12/26 the first were only told to
// the sidebar and the second were only in their box, so closing Herdr lost both.
//
// The sidebar takes each as soon as it can (`fromHome` in tc-side/inbox.js) and takes it off here only once all of it is kept. Herdr can stop that
// anywhere on a busy computer, so whoever looks next, in any window and also after a restart, does all of it again. Nobody has to know how far it
// came: what the words make with what was there is put here first (`becomes`), and keeping that twice is keeping it once.
// What's dropped is taken off here too, or it would come back.

import { read, shared, write } from "./one-read.js";

// [{ box, id, key, words, had, tried, read, ask, at }], the oldest first: `box` is whose words they are, `id` the question by its name for every panel (`nameOfAsked`),
// `key` what Home knows it by, `had` what the box last had of what's kept, `read` what you read as you typed, `ask` the question as it was, and `at` when.
const TYPED = "tc.words.typed";
// How many it was before go along in `tried`: a box that stands in writes each letter, and the sidebar's next try is a second away at most. A guess.
const TRIES = 40;

export const writtenDown = () => read(TYPED) ?? [];
// Straight from Herdr, for whoever is about to keep them: a copy can still have some that were taken or dropped.
export const stillDown = () => shared(TYPED) ?? [];

// No two are at one moment, words and presses alike, so they're taken in the order they came in.
export function nextAt() {
  const last = (globalThis.tcWrittenAt = Math.max(Date.now(), (globalThis.tcWrittenAt ?? 0) + 1));
  return last;
}
// More typed in the same box takes the place of what it had here, the entry from `over`. One it doesn't know of stays beside it: another copy of its page
// wrote that. Says when what stands was written, which is what the sidebar says it has heard up to.
// What it had here can be kept already, where Herdr stopped the sidebar before it took it off. So `tried` goes along, for the sidebar to know those by:
// [{ as, had }], each as it would be kept and what the box had then. `before` is that for the Inbox's own box, which knows itself what of it is kept, so
// `had` is right as it says it. One on Home goes by what it handed over last.
export function writeDown(one, over = null, before = null) {
  const all = stillDown(),
    was = all.find(({ box, at }) => box === one.box && at === over);
  if (was && was.words === one.words && was.id === one.id) return was.at;
  const last = was ? [{ as: was.words, had: before ?? one.had }] : [],
    tries = [...(one.tried ?? []), ...(was?.tried ?? []), ...last],
    tried = tries.filter(({ as }, i) => tries.findLastIndex((other) => other.as === as) === i).slice(-TRIES); // Each once, as it was last.
  write(TYPED, [
    ...all.filter((other) => other !== was),
    { ...one, had: was && before === null ? was.had : one.had, ...(tried.length ? { tried } : {}) },
  ]);
  return one.at;
}
// What the one `box` wrote at that moment makes with what its question has already.
export function becomes({ box, at }, words) {
  const all = stillDown(),
    its = all.find((one) => one.box === box && one.at === at);
  if (its && its.words !== words)
    write(
      TYPED,
      all.map((one) => (one === its ? { ...its, words } : one)),
    );
}
export function takeOff(isIts) {
  const all = stillDown(),
    left = all.filter((one) => !isIts(one));
  if (left.length < all.length) write(TYPED, left);
}
