// Node under another program's name, so a test can stand in for one that has to be a real program,
// which on Windows is any program at all. A second name for the same file there, since a copy is 91 MB
// each time and a virus scanner reads it all. Windows refuses one to another drive, or to a Node an
// admin installed, and only then is it copied.
import { copyFileSync, linkSync, symlinkSync } from "node:fs";

export function nodeAs(path) {
  if (process.platform !== "win32") return symlinkSync(process.execPath, path);
  try {
    linkSync(process.execPath, `${path}.exe`);
  } catch {
    copyFileSync(process.execPath, `${path}.exe`);
  }
}
