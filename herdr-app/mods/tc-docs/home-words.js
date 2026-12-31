// The box for your own words on Home's cards and on a question's own page: the Inbox's own (shared/own-words.js), so it types, sends and
// keeps as that does.
//
// The sidebar owns every draft, as it owns every answer, since only it can keep one with HQ's board, follow a question HQ rewords, and
// send. So this hands it what you typed once the typing rests, and before anything else is done with it: it's written down for it
// (shared/written-down.js), where it lasts however long the sidebar takes, as while it's starting over. What the sidebar says is kept is what's
// shown here. That's the note the Inbox's box and the doc's have too, so there's one draft.
// Until the sidebar has said it took them, a moment later, the words here are the ones handed over (`handed`).

import { HOME_ANSWERS, NEEDS, cardOf, heardOf, homeData, homePick } from "./shared/home-data.js";
import { typedOver } from "./shared/doc-answers.js";
import { closeBoxes, namesOfAsked } from "./shared/one-box.js";
import { PageWords, letGo } from "./shared/own-words.js";
import { told } from "./shared/tell.js";
import { nextAt, writeDown, writtenDown } from "./shared/written-down.js";
import { keeps } from "./keeps.js";

// What was handed over, by a question's id for the sidebar: { words, at }. It outlives a reload, whose new boxes would start with the draft from
// before that, and Home and the page of one question side by side show the same.
const handed = (globalThis[Symbol.for("tc.handed")] ??= new Map());
const HANDED_MS = 60_000; // How long one that's kept stays there, for a page that hasn't looked since.

const boxOf = (name) => `home ${name}`;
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
    return { note: this.over(name) ?? this.waiting(id, name) ?? draft, sent: null };
  }
  // What was typed while the answer before it was on its way, which the sidebar takes only after that, where Herdr was closed meanwhile, or HQ
  // has reworded the question: it's still under the old name. By the page's own key, since HQ can give another question its number.
  waiting(key, name) {
    return writtenDown().findLast((one) => one.box === boxOf(name) || one.key === key)?.words ?? null;
  }
  // What was handed over for one and isn't in the draft told here yet, or null.
  over(name) {
    const over = handed.get(name);
    return over && over.at > (this.heard.get(name) ?? 0) ? over.words : null;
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
  // Over what the box `had`, and with what was kept from elsewhere since.
  // The sidebar can have taken a try that was stopped here right after it was written down, and says so only later, so it's told of those (`tries`).
  take(ask, words, had, read, { over = typedOver, tries = [] } = {}) {
    const { note } = this.kept(this.asks.find(({ id }) => id === ask.id) ?? ask), // Its draft is another by now than as its box closed.
      tried = tries.map(({ as }) => ({ as, had: as }));
    this.note(ask, over(note, had, words), note ?? had, read, undefined, tried); // With all of that in it, so that's what it goes over in the sidebar too.
  }
  note(ask, words, had, read, _first, tried = undefined) {
    const at = nextAt();
    const needs = homeData(NEEDS);
    for (const [name, one] of handed)
      if (one.at <= heardOf(needs, name) && at - one.at > HANDED_MS) handed.delete(name);
    const box = boxOf(ask.name),
      before = writtenDown().findLast((one) => one.box === box)?.at,
      isApart = (told(HOME_ANSWERS) ?? []).some((press) => press.id === ask.name && press.at > before);
    // Words pressed on in between went with that press, so more of them is an entry of its own.
    const stands = writeDown(
      { box, id: ask.name, key: ask.id, words, had, tried, read, ask: ask.ask, at },
      isApart ? null : before,
    );
    handed.set(ask.name, { words, at: stands });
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
    const { id, name, ask } = was,
      its = { id: now?.id ?? id, name, ask, draft: null };
    if (ask)
      letGo(keeps, typed, this.kept(now ?? its).note, {
        names: namesOf(name, ask),
        take: (words, had, how) => this.take(its, words, had, was.read, how),
        redraw: this.redraw,
      });
    else keeps.give(typed);
    return true;
  }
  found({ name, ask }) {
    const same = (one) => ask?.id && one?.id === ask.id && one.who === ask.who && one.path === ask.path;
    return this.asks.find((one) => one.name === name) ?? this.asks.find((one) => same(one.ask)) ?? null;
  }
}
