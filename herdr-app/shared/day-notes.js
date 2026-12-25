// The small notes that Analytics is worked out from and that nothing else keeps: a file a day in a folder for each kind, one line for each
// thing. Programs that run anyway write them: machine.mjs how full the computer was, once a minute at most, and the sidebar how far each limit
// was used, as it changes, and each time a session stood waiting for you. No Herdr imports, so Node reads them with this too.
//
//   machine/<day>.jsonl   { at, busy, memory }                    in percent
//   limits/<day>.jsonl    { id, at, window, used, resets }        a window of the plan, "5h" or "7d"
//   stood/<day>.jsonl     { id, address, name, from, to }         named for the day it ended
//
// Times are in ms. They're kept as long as the activity log is (KEEP_DAYS), and machine.mjs takes out the older ones.

import { dayOf } from "./activity.js";

export const NOTES = ".local/state/analytics",
  KINDS = ["machine", "limits", "stood"];
export const noteFile = (home, kind, at) => `${home.replace(/\\/g, "/")}/${NOTES}/${kind}/${dayOf(at)}.jsonl`;
// From where each runs high. HQ starts nothing over the first. The system still has room to work in under the second.
export const FULL = { cpu: 80, memory: 85 };

// Each line that can be read. The last one can be cut off, by a full disk or while it's being written.
export const notesIn = (text) =>
  text.split("\n").flatMap((line) => {
    try {
      const it = JSON.parse(line);
      return it && typeof it === "object" ? [it] : [];
    } catch {
      return [];
    }
  });
// `text` with one more line, or null where a line with its id is there already: each window of Herdr writes down what it sees, and all of them see the same.
export const withNote = (text, note) =>
  text.includes(`{"id":${JSON.stringify(note.id)},`) ? null : `${text}${JSON.stringify(note)}\n`;
