// The message your comments on a repo's changes go to its session in.

import { basename } from "./shared/sessions.js";
import { commentItem } from "./shared/comments.js";

export function reviewMessage(comments, root) {
  return [
    `My review comments on your changes in ${basename(root)}, sent from Herdr's Changes panel. Check each one against the code, fix what holds up, and tell me which you skipped and why.`,
    ...comments.map((c, i) => commentItem(`${i + 1}. ${c.path}:${c.lines}`, c.quote, c.text)),
  ].join("\n\n");
}
