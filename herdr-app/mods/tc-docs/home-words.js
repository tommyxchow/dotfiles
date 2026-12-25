// The box for your own words on Home's cards and on a question's own page: the Inbox's own (shared/own-words.js), so it types, sends and
// keeps as that does.
//
// The sidebar owns every draft, as it owns every answer, since only it can keep one with HQ's board, follow a question HQ rewords, and
// send. So this hands it what you typed once the typing rests, and before anything else is done with it, through HOME_ANSWERS
// (shared/home-data.js), and shows what it says is kept. That's the note the Inbox's box and the doc's have too, so there's one draft.
// Until the sidebar has said it took them, a moment later, the words here are the ones handed over (`handed`).

import { HOME_ANSWERS, NEEDS, heardOf, homeData } from "./shared/home-data.js";
import { OwnWords, REST_MS } from "./shared/own-words.js";
import { tell, told } from "./shared/tell.js";
import { keeps } from "./keeps.js";

let last = 0; // No two are handed over at one moment, or the second would count as taken with the first.
// What was handed over, by a question's id for the sidebar: { words, at }. It outlives a reload, whose new boxes would start with the draft from
// before that, and Home and the page of one question side by side show the same.
const handed = (globalThis[Symbol.for("tc.handed")] ??= new Map());
const HANDED_MS = 60_000; // How long one that's kept stays there, for a page that hasn't looked since.

class Box extends OwnWords {
  changed(cx) {
    if (!this.focused) this.came(cx); // Its tab was behind another, and Herdr doesn't say that the keyboard is back.
    super.changed(cx);
    if (this.typed) this.answering.restsSoon(cx);
  }
}

export class HomeWords {
  // `send(id, cx)` sends the question's answer, `left` is told once the box gives up the keyboard, `redraw(cx)` draws what it's in, and `page`
  // says which page that is.
  // `pressed` is where the page's presses go (answer-rows.js).
  constructor({ pressed, send, left, redraw, page }) {
    this.pressed = pressed;
    this.asks = []; // The questions on the page that take words: { id, name, thread, draft, busy, ask, read }, where `id` stays through a rewording.
    this.opened = this.moved = null; // The id of the one that's open.
    this.heard = new Map(); // What the sidebar had kept as it last told a question's draft here, by its `name`.
    this.redraw = redraw;
    this.own = new Box(this, {
      groups: () => this.groups(),
      send,
      left,
      redraw,
      keeps,
      where: () => ({ page: page(), box: "own", name: this.own.at?.ask.name }),
      idOf: (_group, ask) => ask.id,
      briefly: (ask) => ask.ask,
      canOpen: () => true,
    });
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
  // The sidebar says why one didn't go, and takes that back.
  fails() {
    return [];
  }
  unfail() {}
  // One that HQ rewords keeps its `id` here.
  heir() {
    return null;
  }
  sending(_group, [ask]) {
    return ask.busy;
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
  // each, with those items (`heardOf`). Called as the page is drawn, when Herdr
  // takes no words for a box, so the box follows right after.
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
    if (this.own.strays(this.groups())) cx?.timer.after(0, (cx) => this.follow(cx));
  }
  follow(cx) {
    if (this.own.follow(this.groups())) this.redraw(cx);
  }
  // Each key puts it off, and one timer is enough for them all.
  restsSoon(cx) {
    if (this.waits) return;
    this.waits = true;
    cx.timer.after(REST_MS + 20, (cx) => {
      this.waits = false;
      if (this.own.rest(this.groups())) this.redraw(cx);
      if (this.own.typed) this.restsSoon(cx);
    });
  }
  // Whether this one's box is there to type in, or null where it only has its words.
  boxFor(key) {
    const { own } = this;
    return own.at?.id === key && this.opened === key && !own.behind ? own : null;
  }
  // An answer with the words on screen, whether they're kept yet or not.
  // One that has just gone isn't among the page's questions any more, and still says what it went with.
  answer({ id, key }, answer) {
    const ask = this.asks.find((one) => one.id === key),
      words = this.own.draft(key) ?? (ask ? this.kept(ask).note : (this.over(id) ?? answer.note));
    return { ...answer, note: words.trim(), words };
  }
  // What's pressed on one, after the words typed in it, so both are what was on screen. `late` is as for `pressed`.
  press(item, letter, send, cx, late = false) {
    this.own.keep();
    this.pressed.press(item.id, item.answer, letter, send, cx, late, this.answer(item, item.answer).note);
  }
  // Before its page turns to another question, with the keyboard back to the page: the box is drawn again there, and would take the next key.
  leave() {
    this.own.keep();
    this.own.leave();
  }
  // Before the page is another, whose drawing leaves the box out: Herdr doesn't always say then that it lost the keyboard.
  away() {
    const { own } = this;
    own.keep();
    if (!own.focused) return;
    own.focused = false;
    keeps.off(own.input);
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
