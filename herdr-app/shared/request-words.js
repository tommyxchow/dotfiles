// The box for your own words under the buttons of a request, in the Inbox and on Home: the one a question's choices have (own-words.js), with the
// drafts of request-notes.js. Enter in it is "I've done it".
//
// Home can have several requests open and there's one box to type in, so it's in the one you opened or pressed last, and the others show their
// words in the same place until you press them.

import { startOf, under } from "./word-net.js";
import { typedOver } from "./doc-answers.js";
import { NEXT } from "./motion.js";
import { closeBoxes, nameOfRequest } from "./one-box.js";
import { PageWords, Standing, wordsBox } from "./own-words.js";
import { draftOf, keepDraft, openOn } from "./request-notes.js";

const REST = "Add a note",
  HINT = "Add a note, Enter sends it as done";

// A key can reach the previous box just after its row went out of sight, and the one that stands in while a panel starts over keeps its own (`Standing`).
const takes = (number, words, had, { over = typedOver } = {}) => keepDraft(number, over(draftOf(number), had, words));
export const standsForRequest = (left) => {
  const { request: number } = left.was;
  return new Standing(left, {
    names: [nameOfRequest({ number })],
    note: draftOf(number),
    take: (words, had, how) => takes(number, words, had, how),
  });
};
// For the net under these boxes (word-net.js).
export const netOfRequests = {
  kept: ({ request }) => [draftOf(request)],
  puts: ({ request }, words) => {
    const now = draftOf(request);
    keepDraft(request, under(now, words) ?? typedOver(now, startOf(now, words), words));
  },
};

export class RequestWords extends PageWords {
  // `send(ask, cx)` is Enter, and `where()` what else a reload has to know to bring the box back.
  constructor({ send, left, redraw, keeps, where = () => ({}) }) {
    super({
      send: (_id, cx) => send(this.own.at.ask, cx),
      left,
      redraw,
      keeps,
      where: () => ({ ...where(), box: "request", request: this.own.at?.id }),
      idOf: (_group, ask) => ask.number,
      namesOf: (ask) => [nameOfRequest(ask)],
      briefly: () => null,
    });
    this.last = null; // The number of the one you opened or pressed last.
    this.shown = new Map(); // What the box of each open one says, as drawn, by its number.
  }
  kept({ number }) {
    return { note: draftOf(number), sent: null };
  }
  reading() {
    return null;
  }
  sending() {
    return false;
  }
  isShut(number) {
    return Boolean(openOn(number));
  }
  note({ number }, words) {
    keepDraft(number, words);
  }
  take({ number }, words, had, _read, how) {
    takes(number, words, had, how);
  }

  // `asks` are those whose buttons are in sight, as the page is drawn.
  look(asks, cx) {
    this.asks = asks;
    const has = (number) => asks.some((ask) => ask.number === number);
    // Those still in sight stay till they're drawn, which on the board is a moment later.
    for (const number of this.shown.keys()) if (!has(number)) this.shown.delete(number);
    this.opened = has(this.last) ? this.last : (asks[0]?.number ?? null);
    this.drawn(cx);
  }
  // As a row is opened: the box is there from the next draw on.
  opens({ number }) {
    this.own.keep();
    this.last = number;
  }
  // What it says now, whether it's kept yet or not.
  wordsOf({ number }) {
    return (this.own.draft(number) ?? draftOf(number)).trim();
  }
  // What goes along with a press on a button beside the box: the words in it, where it's open and they're all that's kept. Everything you send
  // with a request goes by this, and with any doubt it's none, which leaves them a draft. The request's boxes are closed from here on.
  goWith(ask) {
    const { number } = ask,
      shows = this.boxFor(number)?.input.value() ?? this.shown.get(number);
    this.shown.delete(number);
    closeBoxes([nameOfRequest(ask)]);
    const kept = draftOf(number).trim();
    return shows?.trim() === kept ? kept : "";
  }
  // What was typed as the mod was reloaded goes on, once its request is on the page. `overdue` is once it won't be, and then it's a draft.
  // Says whether that's done.
  typeOn(typed, overdue, cx) {
    const number = typed.was.request;
    if (this.opened === number && this.asks.some((ask) => ask.number === number)) {
      this.own.follow(this.groups());
      this.own.comeBack(typed);
      this.restsSoon(cx);
      return true;
    }
    this.last = number;
    if (!overdue) return false;
    this.own.keeps.give(typed);
    return true;
  }

  // `on` runs a press as if on the page, and the rest is as for `wordsBox`.
  box(t, name, ask, on, sizes) {
    const own = this.boxFor(ask.number),
      words = this.wordsOf(ask);
    if (this.asks.some(({ number }) => number === ask.number)) this.shown.set(ask.number, words); // Not as it folds away.
    return wordsBox(t, name, own, {
      answer: { pick: null, note: words },
      hint: own?.focused ? HINT : REST,
      opens: on((cx) => {
        this.opens(ask);
        this.redraw(cx);
        cx.timer.after(NEXT, () => {
          if (this.own.at?.id === ask.number) this.own.input.focus();
        });
      }),
      redraw: this.redraw,
      ...sizes,
    });
  }
}
