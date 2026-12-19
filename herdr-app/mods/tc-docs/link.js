// Ctrl-click (Cmd-click on macOS) on one of the Docs page's own docs in a terminal opens it
// there. Any other Markdown file goes to the usual opener.

import { home } from "herdr";
import { slash } from "./store.js";
import { openDoc } from "./open.js";
import { taskOf } from "./shared/docs-page.js";

export function handleLink({ link }) {
  if (!link.path) return "pass"; // Also what a link from another machine has.
  const path = slash(link.path);
  if (taskOf(path, slash(home())) === null) return "pass";
  openDoc(path);
  return "handled";
}
