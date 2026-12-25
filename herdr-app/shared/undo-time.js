// How long an Undo stays after a press: every one for as long, wherever it is, and longer while the pointer is on it. That isn't for good,
// since Herdr can miss that the pointer left.
export const UNDO_MS = 7000,
  RESTS_MS = 60_000,
  AFTER_MS = 2000; // And once the pointer is off it.
