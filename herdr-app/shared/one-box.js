// Your own words for a question or a request can be up in several boxes: the Inbox's, Home's, a question's own page's and its doc's. A press
// that sends or drops them is about all of those, wherever the keyboard is. So it closes each first, in the same step (`closeBoxes`): the box
// hands its words over and is gone, and a key that was still on its way to it goes nowhere. What's kept is then the only copy there is, and that's
// what goes or is dropped. A box that's still wanted is there again at the next draw, with what's kept by then.
//
// Whoever sends or drops goes through here: `hold` and `keepAsItIs` in tc-side/answering.js, `goWith` in request-words.js, and `press` in
// tc-docs/home-words.js.

import { wake } from "./tell.js";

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
      const box = weak.deref();
      if (!box) own.delete(weak);
      else if (box.closedIn > since) any = true;
    }
    return any;
  };
}

export function closeBoxes(names) {
  let any = false;
  for (const weak of [...boxes]) {
    const box = weak.deref();
    if (!box) {
      boxes.delete(weak);
      continue;
    }
    try {
      if (!box.closeFor(names)) continue;
      box.closedIn = closings.times + 1;
      any = true;
    } catch (e) {
      boxes.delete(weak); // A box is gone with the copy that made it, and can't be read any more.
      console.log(`a box that's gone: ${e?.message ?? e}`);
    }
  }
  if (!any) return;
  closings.times++;
  wake(CLOSED);
}

// What a box is known by in every panel. A question on HQ's board that's in a doc too goes by both.
const inDoc = ({ path, key }) => `question ${path}#${key}`;
export const nameOfAsked = (ask) => (ask.boardKey ? `question ${ask.boardKey}` : inDoc(ask));
export const namesOfAsked = (ask) => [nameOfAsked(ask), ...(ask.boardKey && ask.doc ? [inDoc(ask)] : [])];
export const nameOfRequest = ({ number }) => `request ${number}`;
