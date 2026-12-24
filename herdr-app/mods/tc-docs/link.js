// Ctrl-click (Cmd-click on macOS) on a file in a terminal opens it here to be read (shared/open-file.js). None is left to Herdr's own
// opener, which hands it to the system: that would run a script, and does nothing at all for a kind no program is set for.

import { notify } from "herdr";
import { openOrSay, partsOf } from "./shared/open-file.js";

export async function handleLink({ link, source }) {
  if (source?.machine) notify({ title: "That file is on another computer", level: "info" });
  else if (!link.path) notify({ title: `Couldn't find ${link.raw}`, level: "info" });
  else await openOrSay(link.path, { line: link.line ?? null, section: partsOf(link.raw).section });
  return "handled";
}
