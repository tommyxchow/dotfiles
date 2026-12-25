// Writes one of the day's notes (day-notes.js) from a panel. One after the other, since each reads the file first.

import { checking, home, readTextFile, writeTextFile } from "herdr";
import { noteFile, withNote } from "./day-notes.js";

const TRIES = 3; // Another window can write in between, and then Herdr refuses.
let last = Promise.resolve();
export function addNote(kind, note, at = Date.now()) {
  if (checking()) return last;
  last = last.then(async () => {
    const path = noteFile(home(), kind, at);
    for (let i = 1; ; i++)
      try {
        const was = await readTextFile(path),
          text = withNote(was ?? "", note);
        if (text !== null) await writeTextFile(path, text, was);
        return;
      } catch (e) {
        if (i < TRIES) continue;
        console.log(`A note for Analytics couldn't be saved: ${e?.message ?? e}`);
        return;
      }
  });
  return last;
}
