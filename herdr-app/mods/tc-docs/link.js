// Ctrl-click (Cmd-click on macOS) on a file in a terminal opens it here to be read (shared/open-file.js). None is left to Herdr's own
// opener, which hands it to the system: that would run a script, and does nothing at all for a kind no program is set for.
// On a pull request it goes where any press on one does (shared/outward.js), and every other web page is left to Herdr.

import { notify, run } from "herdr";
import { partsOf, passOn, pathIn } from "./shared/open-file.js";
import { changesPull, pullOf } from "./shared/pull-address.js";

export async function handleLink({ link, source }) {
  if (link.kind === "url") {
    const url = link.url ?? link.raw;
    if (!pullOf(url) && !changesPull(url)) return "pass"; // One comment of it, say.
    run(`tc-docs.link=${url}`); // As it's written, since the browser can have it yet, at its files.
    return "handled";
  }
  if (source?.machine) notify({ title: "That file is on another computer", level: "info" });
  else if (!link.path) run(`tc-docs.link=${link.raw}`);
  else {
    const { line, section } = partsOf(pathIn(link.raw));
    passOn(link.path, { line: link.line ?? line, section });
  }
  return "handled";
}
