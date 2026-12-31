// The Inbox's box for your own words (shared/own-words.js), which goes straight to what the sidebar keeps.

import { briefly, idOf } from "./answering.js";
import { KeepTyping } from "./shared/keep-typing.js";
import { nameOfAsked, namesOfAsked } from "./shared/one-box.js";
import { OwnWords as Words, Standing, opens } from "./shared/own-words.js";
import { standsForRequest } from "./shared/request-words.js";
import { nextAt, stillDown, writeDown } from "./shared/written-down.js";

// While the sidebar starts over it knows of no answers yet, so what's typed for a question is written down, like what Home hands over. The Inbox's box goes
// on with that once it's back (`comeBack`), and after ten seconds or a restart any sidebar takes it (`fromHome` in inbox.js).
function ofAsked(left) {
  const { was } = left,
    { ask } = was;
  if (!ask) return null;
  const down = (was.down ??= { box: `stand ${Math.random()}`, words: was.words });
  return new Standing(left, {
    names: namesOfAsked(ask),
    had: down.words,
    take: (words) => {
      const { box } = down,
        last = stillDown().findLast((one) => one.box === box),
        had = last?.had ?? down.words;
      writeDown(
        { box, id: nameOfAsked(ask), key: null, words, had, read: was.read, ask, at: nextAt() },
        last?.at,
        last?.words,
      );
      down.words = words;
    },
  });
}

export const keeps = new KeepTyping("tc-side", {
  saver: (left) => (left.was.box === "request" ? standsForRequest(left) : ofAsked(left)),
});
export { opens };
export class OwnWords extends Words {
  constructor(answering, on) {
    super(answering, { ...on, keeps, idOf, namesOf: namesOfAsked, briefly });
  }
  comeBack(back) {
    const { down } = back.was;
    if (down) {
      this.keep(); // What you typed in this one meanwhile was written down apart from it.
      this.answering.goesOnWith(down);
    }
    super.comeBack(back);
    if (down && !this.typed) this.answering.waitsNoMore();
  }
}
