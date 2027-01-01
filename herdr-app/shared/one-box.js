// Your own words for a question or a request can be up in several boxes: the Inbox's, Home's, a question's own page's and its doc's. A press
// that sends or drops them is about all of those, wherever the keyboard is. So it closes each first, in the same step (`closeBoxes`): the box
// hands its words over and is gone, and a key that was still on its way to it goes nowhere. What's kept is then the only copy there is, and that's
// what goes or is dropped. A box that's still wanted is there again at the next draw, with what's kept by then.
//
// Whoever sends or drops goes through here: `hold` and `keepAsItIs` in tc-side/answering.js, `goWith` in request-words.js, and `press` in
// tc-docs/home-words.js.

import { wake } from "./tell.js";
import { isReleased, keepsAll, looksAtAll } from "./word-net.js";

// Heard by the panels as boxes were closed. One whose own was among them (`ownClosed`) draws at once, since the box that's still on screen takes
// no more keys.
export const CLOSED = "tc.boxes.closed";

// All our panels run in one script engine. Weakly, since Herdr never says that a panel is gone.
const boxes = (globalThis[Symbol.for("tc.boxes")] ??= new Set()),
  closings = (globalThis[Symbol.for("tc.boxes.closings")] ??= { times: 0 });
const own = new Set(); // Those of this mod, whose copy of this file it is.

// `box.closeFor(names)` closes it where it's for one of these, and says whether it was.
export function joinBoxes(box) {
  const weak = new WeakRef(box);
  boxes.add(weak);
  own.add(weak);
}

// Gives a panel that hears `CLOSED` its own way to ask whether a box of its mod was closed since it last asked. A page that drew for any other
// drew in the frame of the press on Send, which showed that much later (2026-12-26).
export function ownClosed() {
  let asked = closings.times;
  return () => {
    const since = asked;
    asked = closings.times;
    if (asked === since) return true; // Woken by a panel from before this, as an update goes in, which doesn't say whose it was.
    let any = false;
    for (const weak of own) {
      const box = boxes.has(weak) && weak.deref(); // Out of everyone's list, it's gone.
      if (!box) own.delete(weak);
      else if (box.closedIn > since) any = true;
    }
    return any;
  };
}

// A box goes with the copy that made it, and can't be read any more then.
function isGone(box) {
  try {
    box.input?.value();
    return false;
  } catch (e) {
    return Boolean(e?.message) && !/memory/i.test(e.message); // With its memory full Herdr can't say, often not even why, and the box is still there.
  }
}
// What's typed and isn't kept yet, from every box of every panel, as Herdr closes: whichever panel hears of that first does it for all, since
// another may not get its turn. Each by itself, so one that can't be kept holds up no other. Says whether all of it is kept now. An edit in Files is
// written a moment after, so that's false the first time. What's in a search or a name box is never kept, and doesn't count.
export function keepBoxes() {
  return keepsAll(() => {
    let isAll = true;
    for (const weak of [...boxes]) {
      const box = weak.deref();
      if (!box) {
        boxes.delete(weak);
        continue;
      }
      if (isGone(box)) {
        boxes.delete(weak); // Its words are with the copy that took its place, and have been typed on since.
        continue;
      }
      try {
        if (box.keepsNow?.() === false) isAll = false;
      } catch (e) {
        if (isReleased(e)) {
          boxes.delete(weak); // As above, for one that has several.
          continue;
        }
        isAll = false;
        console.log(`a box that couldn't keep its words: ${String(e?.message ?? e)}`);
      }
    }
    return isAll;
  });
}

// Whether another page has the keyboard in a box for one of these. One whose page is gone can't be read any more.
export function isTypedElsewhere(names, but) {
  for (const weak of [...boxes]) {
    const box = weak.deref();
    try {
      if (box && box !== but && box.isTypedIn?.(names)) return true;
    } catch {
      boxes.delete(weak);
    }
  }
  return false;
}

// As you type in another box for these: what takes the letters while a page of Docs loads (`Standing` in own-words.js) hands over what it has, and begins empty.
export function standAside(names) {
  for (const weak of [...boxes]) weak.deref()?.standsAside?.(names);
}

// `but` is the box that stays: it's being typed in from here on, and there's one for the same words at a time.
export function closeBoxes(names, but = null) {
  let any = false;
  for (const weak of [...boxes]) {
    const box = weak.deref();
    if (!box) {
      boxes.delete(weak);
      continue;
    }
    if (box === but) continue;
    try {
      if (!box.closeFor?.(names)) continue;
      box.closedIn = closings.times + 1;
      any = true;
    } catch (e) {
      // One whose save was stopped still has its words, and with them only there the press isn't to go on without.
      if (box.input && !isGone(box)) throw e;
      boxes.delete(weak);
      console.log(`a box that's gone: ${String(e?.message ?? e)}`);
    }
  }
  looksAtAll(); // What a press takes along from here was kept.
  if (!any) return;
  closings.times++;
  wake(CLOSED);
}

// What a box is known by in every panel. A question on HQ's board that's in a doc too goes by both.
const inDoc = ({ path, key }) => `question ${path}#${key}`;
export const nameOfAsked = (ask) => (ask.boardKey ? `question ${ask.boardKey}` : inDoc(ask));
export const namesOfAsked = (ask) => [nameOfAsked(ask), ...(ask.boardKey && ask.doc ? [inDoc(ask)] : [])];
export const nameOfRequest = ({ number }) => `request ${number}`;
