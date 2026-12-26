// What's being typed in Docs as it's reloaded, from any of its boxes. Each says which page it's on as `page`, which box it
// is as `box`, and what else that one needs.

import { keepTyped } from "./comment-store.js";
import { KeepTyping } from "./shared/keep-typing.js";

export const keeps = new KeepTyping("tc-docs", {
  keeps: ({ comment }, words, had) => comment && keepTyped(comment, words, had),
});
