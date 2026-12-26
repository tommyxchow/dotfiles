// The box for your own words on Home's cards and on a question's own page: the Inbox's own (shared/own-words.js), so it types, sends and
// keeps as that does.
//
// The sidebar owns every draft, as it owns every answer, since only it can keep one with HQ's board, follow a question HQ rewords, and
// send. So this hands it what you typed once the typing rests, and before anything else is done with it, through HOME_ANSWERS
// (shared/home-data.js), and shows what it says is kept. That's the note the Inbox's box and the doc's have too, so there's one draft.
// Until the sidebar has said it took them, a moment later, the words here are the ones handed over (`handed`).

import { HOME_ANSWERS, NEEDS, heardOf, homeData } from "./shared/home-data.js";
import { closeBoxes, namesOfAsked } from "./shared/one-box.js";
import { PageWords } from "./shared/own-words.js";
import { tell, told } from "./shared/tell.js";
import { keeps } from "./keeps.js";

let last = 0; // No two are handed over at one moment, or the second would count as taken with the first.
// What was handed over, by a question's id for the sidebar: { words, at }. It outlives a reload, whose new boxes would start with the draft from
// before that, and Home and the page of one question side by side show the same.
const handed = (globalThis[Symbol.for("tc.handed")] ??= new Map());
const HANDED_MS = 60_000; // How long one that's kept stays there, for a page that hasn't looked since.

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
    this.heard = new Map(); // What the sidebar had kept as it last told a question's draft here, by its `name`.
  }

  // ---- what OwnWords asks of who keeps the answers

  groups() {
    return [{ id: NEEDS, asks: this.asks }];
  }
  kept({ id, name, draft }) {
    return { note: this.over(name) ?? this.waiting(id, name) ?? draft, sent: null };
  }
  // What was typed while the answer before it was on its way, which the sidebar takes only after that, where HQ has reworded the question
  // meanwhile: it's still under the old name. By the page's own key, since HQ can give another question its number.
  waiting(key, name) {
    const its = (one) => one.words !== undefined && one.id !== name && one.key === key;
    return (told(HOME_ANSWERS) ?? []).findLast(its)?.words ?? null;
  }
  // What was handed over for one and isn't in the draft told here yet, or null.
  over(name) {
    const over = handed.get(name);
    return over && over.at > (this.heard.get(name) ?? 0) ? over.words : null;
  }
  reading({ read }) {
    return read;
  }
  sending(_group, [ask]) {
    return ask.busy;
  }
  isShut(id) {
    return this.asks.some((ask) => ask.id === id && this.pressed.isSending(ask.name));
  }
  note(ask, words, had, read) {
    const at = (last = Math.max(Date.now(), last + 1));
    const needs = homeData(NEEDS);
    for (const [name, one] of handed)
      if (one.at <= heardOf(needs, name) && at - one.at > HANDED_MS) handed.delete(name);
    handed.set(ask.name, { words, at });
    const typed = { id: ask.name, key: ask.id, words, had, read, ask: ask.ask, at };
    tell(HOME_ANSWERS, [...(told(HOME_ANSWERS) ?? []), typed], { quiet: true }); // As a press is (answer-rows.js).
  }

  // ---- what the page does with it

  // `items` are as NEEDS has them, each with the `key` it keeps, `open` is that of the open one, and `heard(id)` says how far NEEDS had heard of
  // each, with those items (`heardOf`).
  look(items, open, cx, heard) {
    if (heard) for (const { id } of items) this.heard.set(id, heard(id) ?? this.heard.get(id));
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
  // What's pressed on one, after the words typed in it, so both are what was on screen. `late` is as for `pressed`.
  // A Send closes every box it has first, so no key after it is part of what goes.
  press(item, letter, send, cx, late = false) {
    const { note } = this.answer(item, item.answer);
    if (send) closeBoxes(namesOf(item.id, item.answer.ask));
    else this.own.keep();
    this.pressed.press(item.id, item.answer, letter, send, cx, late, note, item.key);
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
    if (was.ask && typed.input.value() !== was.words)
      this.note({ name: was.name, ask: was.ask }, typed.input.value(), was.words, was.read);
    keeps.give(typed);
    return true;
  }
  found({ name, ask }) {
    const same = (one) => ask?.id && one?.id === ask.id && one.who === ask.who && one.path === ask.path;
    return this.asks.find((one) => one.name === name) ?? this.asks.find((one) => same(one.ask)) ?? null;
  }
}
