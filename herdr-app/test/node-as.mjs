// Node under another program's name, so a test can stand in for one that has to be a real program,
// which on Windows is any program at all. A second name for the same file there, since a copy is 91 MB
// each time and a virus scanner reads it all. Windows refuses one to another drive, to a Node an
// admin installed, or past 1,024 of them, and only then is it copied, once: the next ones are names for that copy.
import { copyFileSync, linkSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tempFolder } from "./temp-folder.mjs";

const copies = new Map();
export function nodeAs(path, node = process.execPath) {
  if (process.platform !== "win32") return symlinkSync(node, path);
  for (const from of [node, copies.get(node)])
    try {
      if (from) return linkSync(from, `${path}.exe`);
    } catch {
      /* The next one, or a copy. */
    }
  copyFileSync(node, `${path}.exe`);
  // Keep a name outside the fixture. Saving it by moving its folder mustn't strand the next test.
  const anchor = join(tempFolder("stand-in-"), "node.exe");
  try {
    linkSync(`${path}.exe`, anchor);
    copies.set(node, anchor);
  } catch {
    copies.set(node, `${path}.exe`); // The fixture itself can be on a different drive from Temp.
  }
}
