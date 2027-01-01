// The Inbox's box for your own words (shared/own-words.js), which goes straight to what the sidebar keeps.

import { startOf } from "./shared/word-net.js";
import { Answering, briefly, idOf } from "./answering.js";
import { KeepTyping } from "./shared/keep-typing.js";
import { nameOfAsked, namesOfAsked } from "./shared/one-box.js";
import { OwnWords as Words, Standing, opens } from "./shared/own-words.js";
import { netOfRequests, standsForRequest } from "./shared/request-words.js";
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
        down.words,
      );
      down.words = words;
    },
  });
}

export const keeps = new KeepTyping("tc-side", {
  saver: (left) => (left.was.box === "request" ? standsForRequest(left) : ofAsked(left)),
  // What's kept nowhere is written down, and any sidebar takes it from there.
  net: {
    has: (was) => "ask" in was || was.box === "request",
    kept: (place) => {
      if (place.box === "request") return netOfRequests.kept(place);
      return place.ask && new Answering(() => []).notesOf(place.ask);
    },
    // What a stand-in wrote down itself always counts: it says what that box had last.
    waits: ({ ask, down }, from = null) => {
      const names = ask ? namesOfAsked(ask) : [];
      return stillDown()
        .filter(({ box, id, had }) => names.includes(id) && (from === null || had !== from || box === down?.box))
        .map(({ words }) => words);
    },
    puts: (place, words) => {
      if (place.box === "request") return netOfRequests.puts(place, words);
      const { ask, read } = place;
      writeDown({
        box: `net ${Math.random()}`,
        id: nameOfAsked(ask),
        key: null,
        words,
        had: startOf(new Answering(() => []).saved(ask).note, words),
        read,
        ask,
        at: nextAt(),
      });
    },
  },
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
