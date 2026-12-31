// The box for your own words on Home's cards and on a question's own page: the Inbox's own (shared/own-words.js), so it types, sends and
// keeps as that does.
//
// The sidebar owns every draft, as it owns every answer, since only it can keep one with HQ's board, follow a question HQ rewords, and
// send. So this hands it what you typed once the typing rests, and before anything else is done with it (handed-over.js). What the sidebar says is
// kept is what's shown here. That's the note the Inbox's box and the doc's have too, so there's one draft.

import { NEEDS, cardOf, homePick } from "./shared/home-data.js";
import { closeBoxes, namesOfAsked } from "./shared/one-box.js";
import { PageWords } from "./shared/own-words.js";
import { handOver, handsOver, stillOver, waitingFor } from "./handed-over.js";
import { keeps } from "./keeps.js";

const namesOf = (id, ask) => [id, ...(ask ? namesOfAsked(ask) : [])]; // `ask` is what the sidebar says of it, which one from before it did has none of.

export class HomeWords extends PageWords {
  // `send(id, cx)` sends the question's answer, `left` is told once the box gives up the keyboard, `redraw(cx)` draws what it's in, and `page`
  // says which page that is.
  // `pressed` is where the page's presses go (answer-rows.js).
  constructor({ pressed, send, left, redraw, page }) {
    // `asks` are the questions on the page that take words: { id, name, thread, draft, busy, ask, read }, where `id` stays through a rewording.
    super({
      send,
      left,
      redraw,
      keeps,
      where: () => ({ page: page(), box: "own", name: this.own.at?.ask.name }),
      idOf: (_group, ask) => ask.id,
      namesOf: ({ name, ask }) => namesOf(name, ask),
      briefly: (ask) => ask.ask,
    });
    this.pressed = pressed;
    this.shown = new Map(); // What each question said as it was last drawn, by its key (`drew`).
    this.heard = new Map(); // What the sidebar had kept as it last told a question's draft here, by its `name`.
  }

  // ---- what OwnWords asks of who keeps the answers

  groups() {
    return [{ id: NEEDS, asks: this.asks }];
  }
  kept({ id, name, draft }) {
    return { note: this.over(name) ?? waitingFor(id, name) ?? draft, sent: null };
  }
  // What isn't in the draft told here yet.
  over(name) {
    return stillOver(name, this.heard.get(name) ?? 0);
  }
  reading({ read }) {
    return read;
  }
  // What's written down waits there for an answer that's on its way, so nothing has to wait here.
  sending() {
    return false;
  }
  isShut(id) {
    return this.asks.some((ask) => ask.id === id && this.pressed.isSending(ask.name));
  }
  take(ask, words, had, read, how) {
    const { note } = this.kept(this.asks.find(({ id }) => id === ask.id) ?? ask); // Its draft is another by now than as its box closed.
    handsOver({ ...ask, read }, note, words, had, how);
  }
  note(ask, words, had, read) {
    handOver({ ...ask, read }, words, had);
  }

  // ---- what the page does with it

  // `items` are as NEEDS has them, each with the `key` it keeps, `open` is that of the open one, and `heard(id)` says how far NEEDS had heard of
  // each, with those items (`heardOf`).
  look(items, open, cx, heard) {
    if (heard) for (const { id } of items) this.heard.set(id, heard(id) ?? this.heard.get(id));
    for (const key of this.shown.keys()) if (!items.some((item) => item.key === key)) this.shown.delete(key);
    this.asks = items
      .filter(({ answer }) => answer)
      .map(({ id, key, answer: { draft, note, busy, ask = null, read = null } }) => ({
        id: key,
        name: id,
        draft: draft ?? note ?? "",
        busy,
        ask,
        read,
      }));
    this.opened = this.asks.some(({ id }) => id === open) ? open : null;
    this.drawn(cx);
  }
  // An answer with the words on screen, whether they're kept yet or not.
  // One that has just gone isn't among the page's questions any more, and still says what it went with.
  answer({ id, key }, answer) {
    const ask = this.asks.find((one) => one.id === key),
      words = this.own.draft(key) ?? (ask ? this.kept(ask).note : (this.over(id) ?? answer.note));
    return { ...answer, note: words.trim(), words };
  }
  // As one is drawn, with `isBox` where its words are in a box to type in. A Send goes by this, since the question's own page, the Inbox or its doc
  // can have changed its answer in the moment since. The sidebar takes none whose words are others by then, and the card says that.
  drew(item, answer, isBox) {
    const { last } = homePick(item.id),
      card = cardOf(item.answer);
    // A failed delivery can bring back a card the sidebar already retired. Its first
    // Send must have a marker too, so forgetting the card never restores that Send.
    if (!last.has(card)) last.set(card, Symbol());
    const shown = {
      item,
      picked: answer.picked ?? null,
      note: answer.note,
      isBox,
      last: last.get(card),
    };
    this.shown.set(item.key, shown);
    return shown;
  }
  // The words on screen for one: those in its box, which draws itself, or as they were drawn.
  onScreen(item) {
    const { own } = this,
      shown = this.shown.get(item.key);
    if (!shown) return this.answer(item, item.answer).note;
    return shown.isBox && own.at?.id === item.key ? own.input.value().trim() : shown.note;
  }
  // The Send of a page that shows just this one, with what's picked there.
  sendShown(item, answer, cx) {
    const { item: its, picked } = this.shown.get(item.key) ?? { item, picked: answer.picked };
    return this.press(its, picked, true, cx, true);
  }
  // What's pressed on one, after the words typed in it, so both are what was on screen. `late` is as for `pressed`.
  // A Send closes every box it has first, so no key after it is part of what goes.
  press(item, letter, send, cx, late = false) {
    const shown = this.shown.get(item.key),
      known = homePick(item.id),
      card = cardOf(item.answer);
    // A button belongs to the draw that put it there. A pick or a Send retires it even before the next draw.
    if (send && !late && (!shown || shown.picked !== letter || this.opened !== item.key)) return;
    if (send && shown && known.last.get(card) !== shown.last) return;
    const note = this.onScreen(item);
    if (send) {
      this.shown.delete(item.key);
      closeBoxes(namesOf(item.id, item.answer.ask));
    } else {
      const last = Symbol();
      known.last.set(card, last);
      if (shown) this.shown.set(item.key, { ...shown, picked: letter, last });
      this.own.keep();
    }
    this.pressed.press(item.id, item.answer, letter, send, cx, late, note, item.key, shown);
    return true;
  }
  // What was typed as Docs was reloaded goes on, once its question is on the page: under its name, or by its number where HQ reworded it
  // meanwhile. `overdue` is once it won't be, and then the words go to the sidebar as they are, which finds it or keeps them over its list.
  // Says whether that's done.
  typeOn(typed, overdue, cx) {
    const { was } = typed,
      now = this.found(was);
    if (now && this.opened === now.id) {
      this.own.follow(this.groups());
      this.own.comeBack(typed);
      this.restsSoon(cx);
      return true;
    }
    if (!overdue) return false;
    keeps.give(typed);
    return true;
  }
  found({ name, ask }) {
    const same = (one) => ask?.id && one?.id === ask.id && one.who === ask.who && one.path === ask.path;
    return this.asks.find((one) => one.name === name) ?? this.asks.find((one) => same(one.ask)) ?? null;
  }
}
