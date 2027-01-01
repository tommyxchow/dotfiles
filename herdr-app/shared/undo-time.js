// How long an Undo stays after a press: every one for as long, wherever it is, and longer while the pointer is on it. That isn't for good,
// since Herdr can miss that the pointer left.
export const UNDO_MS = 7000,
  RESTS_MS = 60_000,
  AFTER_MS = 2000; // And once the pointer is off it.
export const CLOCK_MS = 1000;
// Docs, Changes and Files keep removed words in the current engine alone.
// Give even a closed panel the full hover allowance, without holding its view or words here.
export function offeredUndo() {
  if (globalThis.tcEngine) globalThis.tcEngine.undoAt = Date.now();
}
// When the Undo of something pressed `at` goes. `rest` is where the pointer is, { isOn, left }, or nothing where it never was on it. A clock
// that was set back would leave it there for hours, so then it's over.
export function undoEnds({ at, until = at + UNDO_MS }, rest, now = Date.now()) {
  if (now < at - CLOCK_MS) return 0;
  return !rest ? until : rest.isOn ? at + RESTS_MS : Math.min(at + RESTS_MS, Math.max(until, rest.left + AFTER_MS));
}
