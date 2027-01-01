// A conversation at its pin: what you wrote on that spot of a picture and what was answered, in a card beside it, so you read it where it's
// about. Resting on a pin shows it, and a press keeps it until Escape, a second press or one elsewhere. The list under the picture (comments.js)
// has the same conversations, and its rows the same pins.

import { svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { BETWEEN, BUBBLE, LINE, PENCIL, WORDS, markCorner } from "./shared/comments.js";
import { answersOn, markSeen, signedBy } from "./shared/doc-threads.js";
import { CARD_SIDE, CardParts, HoverCards } from "./shared/hover-card.js";
import { textPx } from "./shared/lines.js";
import { ICON, TEXT, cardWidth, distance } from "./shared/look.js";
import { windowRoom } from "./shared/place.js";
import { uiFont } from "./shared/interface-font.js";
import { moreAt } from "./shared/scroll-bar.js";
import { selectable } from "./shared/select.js";
import { whenIn } from "./docs.js";
import { reply } from "./replies.js";

const WIDE = cardWidth.wide,
  NARROW = 220, // So a one-word comment isn't narrower than how it stands, under it.
  ASIDE = 14; // What a card keeps to what it's beside (hover-card.js).
const WORDS_IN = ICON + BETWEEN; // From a card's own edge to its words: what it says is in two columns, as in the list.

export class PinCards {
  // `focus` gives the page the keyboard, and `view` says how far it's scrolled and what of the window it has, as { y, top, bottom }, or null
  // where it doesn't scroll.
  constructor(comments, { focus, view }) {
    this.comments = comments;
    this.focus = focus;
    this.view = view;
    this.cards = new HoverCards();
    this.cards.still = true; // You scroll past pictures all day, and nothing opens for a pointer that only crosses one.
    this.cards.keeps = () => this.held !== null && this.held === this.cards.on;
    this.held = null; // The pin whose card a press keeps up,
    this.from = null; // and where that stood then, as { y, high, at }, with how far the page was scrolled.
    this.of = null; // The comment whose card is up or on its way.
    this.looks = null; // What of it has been in view, and for how many looks.
  }
  // Whether a comment's card is there, which lights its row and its pin.
  shows(id) {
    return this.of === id && this.cards.on !== null && this.cards.shows(this.cards.on);
  }
  // `face`, a pin, with the card for comment `id` on it. `clear` is how far under the pin what it's about reaches, and `left` is for one that
  // stands left of its spot, so a card at its right would cover that. `edits` opens the comment's box at its pin.
  on(t, name, doc, id, face, { edits, left = false, clear = 0 }) {
    const thread = this.comments.thread(doc, id),
      { cards } = this;
    if (!thread) return face;
    const mine = cards.on === name;
    if (mine) this.of = id;
    const beside = cards.asOpened(name, "beside", mine && !left && this.fitsBeside(name)),
      seen = cards.asOpened(name, "seen", seenIn(thread));
    return cards.card(name, t, face, () => this.says(t, doc, thread, seen, edits), {
      width: WIDE,
      fits: true,
      beside,
      clear,
      // A press on the pin itself is its own to answer.
      outside: (cx) => {
        if (!cards.onRow(name)) this.hide(cx);
      },
    });
  }
  // A card that has to go to the pin's left would lie on the spot, so without room at the right it goes over or under it.
  fitsBeside(name) {
    const box = this.cards.rowBox(name);
    return !box || !Number.isFinite(box.x) || windowRoom().right - box.x - box.width >= WIDE + ASIDE;
  }
  says(t, doc, { c, more }, seen, edits) {
    const rows = [{ c }, ...more].map((one) =>
        one.by ? this.answer(t, one, seen) : this.yours(t, one.c, one.c === c && !doc.visits && edits),
      ),
      lines = [c.text, ...more.map((one) => one.text ?? one.c.text)].flatMap((words) => words.split("\n")),
      heads = more.filter((one) => one.by).map((one) => textPx(`${signedBy(one.by)} ${whenIn(one.at)}`, TEXT) + 24);
    return new CardParts({
      words: Math.max(
        NARROW,
        ...heads.map((px) => px + WORDS_IN),
        ...lines.map((line) => textPx(line, WORDS) + WORDS_IN + 4),
      ),
      gap: distance.groups,
      body: rows,
    });
  }
  answer(t, one, seen) {
    return reply(t, { ...one, isNew: one.i >= (seen[one.id] ?? 0) }, WIDE - 2 * CARD_SIDE, Infinity, { inCard: true });
  }
  yours(t, c, edits) {
    const stands = c.sent
      ? `${c.copied ? "Copied" : "Sent"} ${whenIn(c.sent)}`
      : c.was
        ? "Edited, not sent again"
        : "Not sent yet";
    return h_flex()
      .gap(BETWEEN)
      .items_start()
      .font_family(uiFont())
      .child(h_flex().h(LINE).flex_none().items_center().child(svg(BUBBLE).size(ICON).text_color(t.muted)))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .text_size(WORDS)
          .line_height(`${LINE}px`)
          .child(selectable(`card-words-${c.id}`, c.text, t.foreground))
          .child(
            h_flex()
              .h(LINE)
              .justify_between()
              .items_center()
              .text_size(TEXT)
              .text_color(t.muted)
              .child(stands)
              .when(Boolean(edits), (e) =>
                e.child(
                  this.comments
                    .square(
                      t,
                      `card-edit-${c.id}`,
                      PENCIL,
                      "Edit this comment",
                      (cx) => {
                        this.hide(cx);
                        edits(cx);
                      },
                      false,
                      false,
                      markCorner(t),
                    )
                    .mr(-4),
                ),
              ),
          ),
      );
  }

  // A press on a pin.
  press(name, id, cx) {
    if (this.held === name && this.cards.on === name) return this.hide(cx);
    this.of = id;
    this.held = name;
    const box = this.cards.rowBox(name),
      view = this.view();
    this.from = view && Number.isFinite(box?.x) ? { y: box.y, high: box.height, at: view.y } : null;
    this.cards.now(name, cx);
    this.focus(); // Or Escape wouldn't reach the page.
  }
  hide(cx) {
    this.held = null;
    this.cards.hide(cx);
  }
  // The page moved under it. One that only the pointer had up goes, and one you keep stays with its pin.
  scrolled(cx) {
    if (this.held === null) this.cards.hide(cx);
  }
  // Whether the pin of the one you keep is out of view by now, where its card would be stuck to the window's edge.
  isAway() {
    const view = this.from && this.view();
    if (!view) return false;
    const y = this.from.y + this.from.at - view.y;
    return y + this.from.high < view.top || y > view.bottom;
  }
  // Escape, which says whether there was a card for it.
  escape(cx) {
    if (!this.cards.on || !this.cards.shows(this.cards.on)) return false;
    this.hide(cx);
    return true;
  }
  // The page or the picture went from under it.
  leave() {
    this.held = this.from = this.of = this.looks = null;
    this.cards.reset();
  }
  // Each look at the page. What the card says counts as read once two of them found its end in view, as an answer in the list does.
  tick(doc, cx) {
    if (this.held !== null && this.isAway()) this.hide(cx);
    const { on, scroll } = this.cards,
      thread = on !== null && this.cards.shows(on) && doc ? this.comments.thread(doc, this.of) : null;
    if (this.held !== null && this.held !== on) this.held = null;
    if (!thread || moreAt(scroll)?.under) {
      this.looks = null;
      return false;
    }
    const had = countsIn(thread),
      isUnread = Object.entries(had).some(([id, n]) => n > answersOn(id).seen),
      key = JSON.stringify([on, had]);
    const isSecond = this.looks === key;
    this.looks = key;
    if (!isUnread || !isSecond) return false;
    markSeen(had);
    return true;
  }
}
// How many answers each comment of a thread has, and how many of those you had read.
const countsIn = ({ c, more }) =>
  Object.fromEntries([c, ...more.flatMap((one) => one.c ?? [])].map(({ id }) => [id, answersOn(id).replies.length]));
const seenIn = (thread) => Object.fromEntries(Object.keys(countsIn(thread)).map((id) => [id, answersOn(id).seen]));
