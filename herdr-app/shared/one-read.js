// Reads Herdr's shared state once for a stretch of work. Herdr copies a value whole each time it's
// asked for, so a draw or a timer that asks again for each doc or piece spends most of its time copying.

import {
  agents as agentsNow,
  panes as panesNow,
  setShared as setNow,
  shared as sharedNow,
  spaces as spacesNow,
} from "herdr";
import { focusFor, terminals as terminalsNow, terminalsFor, wakeReaders } from "./lists.js";

let using = null; // What the draw under way asked for, which `inDraw` hands on.
let held = null,
  since = 0, // What's been read in the stretch under way, by key, and when it began.
  most = 0; // And how long it may go on.
// Less than Herdr lets a draw go on, which is about 50ms. One it cuts off never gets to its `finally`, and a click
// after it has to find what's kept now, or it would write over an answer. Work that goes on longer reads afresh.
const LONGEST = 40;
const under = () => held && Date.now() - since < most;

// What's under `key`, to read and never to change. A change goes through `write`.
// A draw notes each it asked for, by which a view inside another hears of a write (`setShared`).
export function read(key) {
  using?.add(key);
  if (!under()) return copyOf(key);
  if (!held.has(key)) held.set(key, copyOf(key));
  return held.get(key);
}
// A copy of its own, straight from Herdr. Take it from here and never from "herdr", or a view inside another never hears that it changed
// (one-read.test.mjs).
/** @type {import("herdr").Shared} */
export const shared = (key) => {
  using?.add(key);
  return sharedNow(key);
};
// Every panel's writes go through here, and `writes` says how many there have been. Each has Herdr draw every panel, which one that was only
// woken for the list of terminals has to tell from that (tc-side/main.js).
const wrote = (globalThis.tcWrote ??= { times: 0 });
export const writes = () => wrote.times;
export const startedAt = () => wrote.since;
// One copy of each of ours does for every panel until one of them writes that key. A copy of all your answers takes 3ms, and going through
// a new one 5 more, so while any write dropped them all, each line in the log had every panel copy everything again (2026-12-25). What's
// read is never to be changed: it's everyone's. The tests and the kitchen sink hand out the value itself.
// Another script engine's writes aren't counted here. Herdr has two only while it swaps in a fresh one, whose panels start as the old ones
// save what they had, so for its first minute a copy lasts two seconds. The rest of the time it's half a minute, in case.
const COPY_MS = 30_000,
  SWAP_MS = 60_000,
  SWAP_COPY_MS = 2000,
  copies = (wrote.copies ??= new Map()),
  by = (wrote.by ??= new Map()); // How often each key was written, and `wrote.named` how often any was.
wrote.named ??= 0;
wrote.since ??= Date.now();
// Code from before an update can go on for a while and only counts its writes, so one of those drops every copy, as it did then.
const stamp = (key) => `${by.get(key) ?? 0} ${wrote.times - wrote.named}`;
function copyOf(key) {
  if (sharedNow.isItself || !key.startsWith("tc.")) return sharedNow(key);
  const now = Date.now(),
    kept = copies.get(key),
    old = now - wrote.since;
  if (
    kept?.stamp === stamp(key) &&
    now >= kept.at &&
    now - kept.at < (old >= 0 && old < SWAP_MS ? SWAP_COPY_MS : COPY_MS)
  )
    return kept.value;
  const value = sharedNow(key);
  copies.set(key, { value, stamp: stamp(key), times: wrote.times, at: now }); // `times` is for that older code.
  return value;
}
// Up to 0.1.21 Herdr draws every panel at a write, but none of the views inside one. The version after that draws only the panels that asked it
// for this key, and one served by another panel's copy never did. So each view that read it is woken from here, and one that Herdr has
// drawn meanwhile isn't drawn again (`pass` in lists.js).
export function setShared(key, value) {
  wrote.times++;
  wrote.named++;
  by.set(key, (by.get(key) ?? 0) + 1);
  // For the lag watch, which empties it (stalls.js). Only the kind, since that goes in a log, and a folder's path or a layout's name can follow.
  (wrote.keys ??= new Set()).add(/^(?:\[")?([a-z]+(?:[.-][a-z]+)*)/i.exec(key)?.[1] ?? "another");
  setNow(key, value);
  wakeReaders(key);
}
export function write(key, value) {
  held?.delete(key);
  setShared(key, value);
}

// Another engine can write during an install without changing our stamp.
export function forgetCopy(key) {
  held?.delete(key);
  copies.delete(key);
}

// How long a timer's step may go on from its start, as Herdr cuts that off at 500ms.
export const TIMER = 400;
// Runs `work` with each key read at most once, and again after a `write`. It can't wait on anything,
// since what another mod writes meanwhile wouldn't be seen. `longest` is what's left of a timer's step.
export function oneRead(work, longest = LONGEST) {
  if (under()) return work();
  // A slow draw this is in goes on with its own copies after it (`readSteady`), by the time that one began.
  const draw = held?.drawn && Date.now() - since < TIMER ? { held, since, most } : null;
  held = new Map();
  since = Date.now();
  most = longest;
  try {
    return work();
  } finally {
    if (draw) ({ held, since, most } = draw);
    else held = null;
  }
}

// `read` for what no press ever changes, like the list of projects. Where a draw goes on past `LONGEST` this keeps its one copy, since
// there's nothing a press could write over with it. Without that a slow draw copied such a list again for each row, up to 200 times, and
// got far slower still (2026-12-24).
export function readSteady(key) {
  using?.add(key);
  if (!held?.drawn || Date.now() - since >= TIMER) return read(key);
  if (!held.has(key)) held.set(key, copyOf(key));
  return held.get(key);
}

// The same for the lists Herdr hands out whole at each asking, over a tenth of a millisecond apiece with a few sessions open: in
// one draw they can't change, so it asks once. In a press or a timer each asking is a new one, since a command may just have run.
// They're to read and never to change. `used` hears what the draw used of the terminals (lists.js).
export function inDraw(draw, used = null) {
  const was = using;
  using = used;
  try {
    return oneRead(() => {
      held.drawn = true;
      return draw();
    });
  } finally {
    using = was;
  }
}
// Has the draw under way woken by the next news of `key` (`tellReaders` in tell.js).
export const usesNote = (key) => void using?.add(key);
// Until just past where Herdr cuts a draw off, and not `LONGEST`: a list changes in no draw, and one that was slow already copied them for each name in
// it from there on, which took ten times as long. Nobody presses within the 10ms after.
const LISTS = 60;
export const isDrawing = () => Boolean(held?.drawn && Date.now() - since < LISTS);
const once = (now) => () => {
  if (!isDrawing()) return now();
  if (!held.has(now)) held.set(now, now());
  return held.get(now);
};
// And for what's worked out from them, under `key`, which several of the things done in one draw each want.
export function onceADraw(key, make) {
  if (!isDrawing()) return make();
  if (!held.has(key)) held.set(key, make());
  return held.get(key);
}
export function terminals() {
  if (!isDrawing()) return using ? terminalsFor(using) : terminalsNow();
  if (!held.has(terminals)) held.set(terminals, terminalsFor(using));
  return held.get(terminals);
}
export const agents = once(agentsNow),
  panes = once(panesNow),
  spaces = once(spacesNow);
// Where you are, without what's selected there. Take it from here and never from "herdr": a panel that asks Herdr itself is drawn at each
// step of a selection from then on (focus.js).
export function focused() {
  if (!isDrawing()) return focusFor(using);
  if (!held.has(focused)) held.set(focused, focusFor(using, { spaces, panes }));
  return held.get(focused);
}
