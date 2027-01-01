import fs from "node:fs";
import path from "node:path";

// Private Herdr windows get a copy of tc-side without bin, so the shared implementation lives there.
export { replaceFile } from "../herdr-app/mods/tc-side/replace-file.mjs";

// Why something failed, without the system's own words, since those name the file.
export function plainWhy({ code, message }) {
  if (["EACCES", "EPERM", "EBUSY"].includes(code)) return `a file is busy or can't be opened (${code})`;
  if (code === "ENOSPC") return "the disk is full";
  return code ? `a file couldn't be read or saved (${code})` : message.split("\n")[0];
}

// Makes `file` this program's alone and gives back what lets go of it, or null when another has it or it can't be written just now. The
// system keeps the lock and drops it however its program ends, so there's never an old one to tell from a live one or to clear away. It's
// SQLite's, since Node has none of its own, and nothing stays written in the file, which is there empty.
// Whoever waits asks again by itself: SQLite's own wait slows down, so those that come later get in first.
export function hold(file, { reportUnavailable = false } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  let db;
  try {
    db = new DatabaseSync(file);
    // The last one writes, and is never kept. Where it can't, the file was opened for reading only, and that lock keeps nobody out.
    db.exec("PRAGMA journal_mode = MEMORY; BEGIN EXCLUSIVE; PRAGMA user_version = 0");
    return () => db.close();
  } catch (error) {
    db?.close();
    const code = error.errcode & 255;
    if (code === BUSY || (!reportUnavailable && [READONLY, CANTOPEN].includes(code))) return null;
    throw error;
  }
}
const BUSY = 5,
  READONLY = 8,
  CANTOPEN = 14;
