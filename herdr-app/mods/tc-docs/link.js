// Ctrl-click (Cmd-click on macOS) on one of the Docs page's own docs in a terminal opens it
// there. Any other Markdown file goes to the usual opener.

import { folders, slash } from "./store.js";
import { openDoc } from "./open.js";

const fold = (p) => (/^[a-z]:/i.test(p) ? p.toLowerCase() : p);

export function handleLink({ link }) {
  if (!link.path) return "pass"; // Also what a link from another machine has.
  const path = slash(link.path), folder = fold(path.slice(0, path.lastIndexOf("/")));
  if (!folders().some((f) => fold(f) === folder)) return "pass";
  openDoc(path);
  return "handled";
}
