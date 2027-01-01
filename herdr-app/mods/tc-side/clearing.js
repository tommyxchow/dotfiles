// Herdr stops a draw at 50ms and shows "This view could not be re-rendered" in its place. All panels run in one script engine, which now
// and then clears its memory, and with your own docs and log in it that stops everything for 25ms at rest and over 80 on a busy
// computer. It comes once the engine holds half as much again as was left the last time, at whatever is being made just then, and that's
// mostly a draw: the draw is then cut off however short it is. So the sidebar's foot has it clear between two draws, and long before it would
// by itself. In a test with 96MB in use on a busy PC it stood still for 43 to 51ms with 6MB of rubbish, 73 to 78 with 22 and 104 to 159
// with 38, and it came at about 40 (2026-12-26, `herdr-app check` in Herdr's own engine). In the real window half the rubbish took no less
// time, probably since far more small things stay there, and going over those is most of it.
// Herdr has no call for it, so this makes rubbish until the engine clears. It leaves the point where the engine does that by itself alone:
// one that ends up past the 256MB there are would never come, and then every panel fails (fresh-engine.js).

import { isTyping } from "./shared/keep-typing.js";
import { scrolling } from "./shared/quiet.js";
import { counts, job } from "./shared/stalls.js";

const MB = 1 << 20,
  ALL = 256, // MB, what Herdr gives the engine.
  // How many MB of rubbish there may be once the pointer rests and nobody types or scrolls, and at the latest. Draws leave 8 to 18 a minute.
  RESTS = 8,
  LATEST = 24, // At 12 each took as long (118ms against 88, 12/26) and there were twice as many.
  OWN = 1.45, // Never past this much of what was left the last time, since at 1.5 the engine does it by itself.
  PIECE = 4,
  WAITS = 1; // How many looks a pointer that keeps moving puts off the first one after the engine cleared by itself.
export const CLEAR_MS = 500; // How often to look. Panels at work make about 1MB in that time.

// It outlives a reload of the sidebar, as the engine does. `left` is what the last one left, and `mark` is gone once the engine has
// cleared since. One too full to clear is `over`: fresh-engine.js starts the next.
const all = (globalThis.tcClearing ??= { left: 0, mark: null, pointer: null, over: false, waited: 0 });

const holds = (mb) => {
  try {
    new ArrayBuffer(Math.floor(ALL - mb) * MB);
    return false;
  } catch {
    return true;
  }
};
const held = () => {
  let low = 0,
    high = ALL;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (holds(mid)) low = mid;
    else high = mid;
  }
  return low;
};

// It points at itself, so only a clearing throws it away.
const rubbish = (mb = 0) => {
  const one = { held: mb && new ArrayBuffer(mb * MB) };
  one.self = one;
  return new WeakRef(one);
};
// Has the engine clear, and says whether it did.
function clear() {
  const made = [];
  let mark;
  try {
    mark = rubbish();
    // The last ones are small. With 165MB in use it comes just before there's no more room, and the one it comes at counts as what's left.
    for (let mb = PIECE, sum = 0; mark.deref() && sum < ALL; sum += mb) {
      if (holds(all.left * 1.5 - 2 * PIECE)) mb = 1;
      made.push(rubbish(mb));
    }
  } catch {
    // No room to get there.
  }
  // What's still there would stay until the next one, or for good: all of it when it never cleared, and else the last piece.
  for (const one of made) {
    const it = one.deref();
    if (it) it.self = null;
  }
  return Boolean(mark) && !mark.deref();
}

// Called from a timer, so never in a draw.
export function clearBetween(types = isTyping) {
  const at = JSON.stringify(globalThis.window?.mouse_position?.() ?? null),
    rests = at === all.pointer && !types() && !scrolling(); // The wheel leaves the pointer where it is.
  all.pointer = at;
  if (all.over || globalThis.tcEngine?.held.length) return; // Or it's being filled up on purpose, for a new one to start.
  // In a new engine, or after one that came by itself, as an install brings, what was left isn't known, so one of ours finds out. At
  // rest if that's soon: under a pointer that kept moving, the engine's own would come next, half a minute later and in any draw.
  const due = all.mark?.deref()
    ? holds(Math.min(all.left + (rests ? RESTS : LATEST), all.left * OWN))
    : rests || (all.waited ?? 0) >= WAITS;
  if (!due) {
    if (!all.mark?.deref()) all.waited = (all.waited ?? 0) + 1;
    return;
  }
  all.waited = 0;
  // Named only when it does clear, so the minute's line says how often that was and how long it stood still for it (stalls.js).
  job("clearing memory", () => {
    if (!clear()) {
      all.over = true;
      return;
    }
    all.left = held();
    all.clearedAt = Date.now();
    all.mark = rubbish();
  });
  if (!all.over) counts(`memory in use, about ${Math.round(all.left / 10) * 10}MB`);
}
