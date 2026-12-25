// Ctrl-click (Cmd-click on macOS) on a file in a terminal opens it here to be read (shared/open-file.js). None is left to Herdr's own
// opener, which hands it to the system: that would run a script, and does nothing at all for a kind no program is set for.

import { notify } from "herdr";
import { openLink, openOrSay, partsOf, pathIn } from "./shared/open-file.js";

export async function handleLink({ link, source }) {
  if (source?.machine) notify({ title: "That file is on another computer", level: "info" });
  else if (!link.path) await openLink(link.raw);
  else {
    const { line, section } = partsOf(pathIn(link.raw));
    await openOrSay(link.path, { line: link.line ?? line, section });
  }
  return "handled";
}
