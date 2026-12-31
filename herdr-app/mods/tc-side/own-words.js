// The Inbox's box for your own words (shared/own-words.js), which goes straight to what the sidebar keeps.

import { briefly, idOf } from "./answering.js";
import { KeepTyping } from "./shared/keep-typing.js";
import { namesOfAsked } from "./shared/one-box.js";
import { OwnWords as Words, letGo, opens } from "./shared/own-words.js";

export const keeps = new KeepTyping("tc-side");
export { letGo, opens };
export class OwnWords extends Words {
  constructor(answering, on) {
    super(answering, { ...on, keeps, idOf, namesOf: namesOfAsked, briefly });
  }
}
