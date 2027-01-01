// Keeps the end of what was just put into a box in sight. Herdr scrolls to the caret as words are pasted, but no further than what the
// box held as it was last drawn: an empty one stays at its top, and a full one stops partway. A dictation is a paste too. So it's scrolled
// there again once the box has been drawn with the words in it.
//
// A box with rows calls this whenever it hears of a change, and as it gets the keyboard, for a long draft it opens with. A box with one
// line follows by itself. It does nothing for a key, which Herdr follows by itself, and nothing as the window comes back, so whoever
// scrolled up to read stays there.

// Code that puts words in such a box does it with `setWords`, since Herdr tells of no change then. It gives what you had there that isn't in those (word-net.js).

import { has, sets } from "./word-net.js";

// A slow page takes a few frames to draw, so it looks twice.
const DRAWN = [16, 100],
  LINE = 80;
const seen = new WeakMap(); // Each box's words when it last asked.

export function setWords(input, words) {
  const apart = sets(input, words);
  input.set_value(words);
  has(input, words);
  seen.delete(input); // What comes next is new to it, a draft it opens with too.
  return apart;
}

// Whether what's new may have been typed at several carets: nothing is gone, and each letter came as many times as there are carets, or
// a multiple of that.
function atSeveral(was, now) {
  const came = new Map();
  for (const letter of now) came.set(letter, (came.get(letter) ?? 0) + 1);
  for (const letter of was) came.set(letter, (came.get(letter) ?? 0) - 1);
  let shared = 0;
  for (let count of came.values()) {
    if (count < 0) return false;
    while (count) [shared, count] = [count, shared % count];
  }
  return shared > 1;
}

export function caretInSight(input, cx) {
  const was = seen.get(input) ?? "",
    now = input.value(),
    grew = now.length - was.length;
  seen.set(input, now);
  // Setting the caret drops any others, and Herdr doesn't say there are some.
  if (grew < 2 || (grew < LINE && atSeveral(was, now))) return;
  for (const ms of DRAWN)
    cx.timer.after(ms, () => {
      try {
        const caret = input.selected_range();
        if (caret.start === caret.end) input.set_selected_range(caret); // It's there already: this only scrolls.
      } catch {} // Its page was closed meanwhile.
    });
}
