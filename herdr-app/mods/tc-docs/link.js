// Ctrl-click (Cmd-click on macOS) on one of the Docs page's own docs in a terminal opens it
// there. Any other Markdown file goes to the usual opener.

import { slash, inDocs, openDoc } from "./shared/docs-open.js";

export function handleLink({ link }) {
  if (!link.path || !inDocs(link.path)) return "pass"; // A link from another machine has no path.
  openDoc(slash(link.path));
  return "handled";
}
