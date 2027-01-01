// A conversation at its pin: what you wrote on that spot of a picture and what was answered, in a card beside it, so you read it where it's
// about. Resting on a pin shows it, and a press keeps it until Escape, a second press or one elsewhere. The list under the picture (comments.js)
// has the same conversations, and its rows the same pins. Reply opens the page's one comment box in the card, so what's typed is kept just as in
// the list, and there's never a second copy of it.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { BETWEEN, BUBBLE, LINE, PENCIL, WORDS, markCorner } from "./shared/comments.js";
import { hung, textButton } from "./shared/buttons.js";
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
  NARROW = 320, // So Cancel and Add fit beside a first line, and nothing moves sideways as you press Reply.
  ASIDE = 14; // What a card keeps to what it's beside (hover-card.js).
const WORDS_IN = ICON + BETWEEN; // From a card's own edge to its words: what it says is in two columns, as in the list.
const TOP_LINES = 6; // Your words stay over the answers up to this many lines, as the name or question of any card does.

// Whether a press on a comment's pin opens its conversation. One that hasn't gone is still yours to write on, and that's in its box. It can
// have an answer all the same, when Herdr couldn't tell whether it went.
export const isTalk = (c) => Boolean(c.sent) || answersOn(c.id).replies.length > 0;

const LATEST = 1000; // How long the keyboard can take to get to a box that asked for it, in ms. It was 150 in a quiet window.

export class PinCards {
  // `focus` gives the page the keyboard, and `view` says how far it's scrolled, how far down a comment's picture is, or null while that isn't
  // known, and what of the window it has, as { y, above, top, bottom }, or null where it doesn't scroll. `stands` is whether comment `id` still has a pin there to hold a card, and `looking` whether you can see the page.
  // `spares` is whether a press where the pointer is now leaves the card up, and `keys` the name the box's own keys go by, or null.
  constructor(comments, { focus, view, stands, looking, spares = () => false, keys = () => null }) {
    this.comments = comments;
    this.focus = focus;
    this.view = view;
    this.stands = stands;
    this.looking = looking;
    this.spares = spares;
    this.keys = keys;
    this.cards = new HoverCards();
    this.cards.still = true; // You scroll past pictures all day, and nothing opens for a pointer that only crosses one.
    // With the box in it you're typing there, so no other pin's card takes its place.
    this.cards.keeps = () => (this.has(this.comments.box) ? "keys" : this.held !== null && this.held === this.cards.on);
    this.held = null; // The pin whose card a press keeps up,
    this.from = null; // and where the pin of the card that's up stood, as { name, y, high, at }, with how far the page was scrolled.
    this.of = null; // The comment whose card is up or on its way.
    this.looks = null; // What of it has been in view, and for how many looks.
    this.writes = null; // The box that's in the card and not in the list, by what it was opened as,
    this.early = null; // that one while it has no keyboard yet, as { of, until }, since its card isn't drawn,
    this.turn = 0; // and how many there were.
  }
  // Whether the open box is in the card. One the card lost for any reason is in the list again at the next look.
  has(box) {
    return this.writes !== null && box?.opened === this.writes && this.held !== null && this.held === this.cards.on;
  }
  // Whether a comment's card is there, which lights its row and its pin.
  shows(id) {
    return this.of === id && this.cards.on !== null && this.cards.shows(this.cards.on);
  }
  // `face`, a pin, with the card for comment `id` on it. `clear` is how far under the pin what it's about reaches, and `left` is for one that
  // stands left of its spot, so a card at its right would cover that. `edits` opens the comment's box at its pin, or `here` says that it's to
  // open in the card, and
  // `onPage` is for a pin that the page itself doesn't draw.
  on(t, name, doc, id, face, { edits, here = null, left = false, clear = 0, rise = 0, onPage = null }) {
    const { cards } = this,
      { box } = this.comments,
      // A mark with no words yet is only its box.
      thread = this.comments.thread(doc, id) ?? (this.has(box) && box.id === id ? { c: box, more: [] } : null);
    if (!thread) return face;
    const mine = cards.on === name;
    if (mine) {
      this.of = id;
      // While the pointer is on it, since it's off it again by the time you press Reply.
      if (this.held === null) this.from = this.standsAt(name) ?? (this.from?.name === name ? this.from : null);
    }
    const beside = cards.asOpened(name, "beside", mine && !left && this.fitsBeside(name)),
      seen = cards.asOpened(name, "seen", seenIn(thread));
    if (mine && cards.warm && !cards.had.has("starts")) {
      cards.asOpened(name, "starts", true);
      // A long talk you've read part of opens where the new part begins, or you'd scroll past the old one each time.
      const first = thread.more.findIndex((one) => one.by && one.i >= (seen[one.id] ?? 0));
      if (first > 0) cards.starts = first;
    }
    return cards.card(name, t, face, () => this.says(t, doc, thread, seen, { edits, here, onPage }), {
      width: WIDE,
      fits: true,
      beside,
      clear,
      rise,
      // A press on the pin itself is its own to answer.
      outside: (cx) => {
        if (!cards.onRow(name) && !this.spares()) this.hide(cx);
      },
    });
  }
  // A card that has to go to the pin's left would lie on the spot, so without room at the right it goes over or under it.
  fitsBeside(name) {
    const box = this.cards.rowBox(name);
    return !box || !Number.isFinite(box.x) || windowRoom().right - box.x - box.width >= WIDE + ASIDE;
  }
  says(t, doc, { c, more }, seen, { edits, here, onPage }) {
    const { box } = this.comments,
      writes = this.has(box),
      last = more.findLast((one) => one.by),
      // The list, where the box can be as you press, is the page's.
      opens = (write, cx) => {
        this.opens(write, cx);
        onPage?.((cx) => cx.notify());
      },
      // The first one's box is at its pin on the large picture, unless you're marking the one in the page, and a reply's is in here.
      changes = (one) => (cx) => {
        if (one.c !== c || here) {
          opens(() => this.comments.edit(doc, one.c.id), cx);
          here?.();
          return;
        }
        this.hide(cx);
        edits(cx);
      },
      rows = [{ c }, ...more]
        .filter((one) => !writes || one.c?.id !== box.id) // Its words are in the box.
        .map((one) =>
          one.by
            ? this.answer(t, one, seen)
            : this.yours(t, one.c, !doc.visits && (one.c === c || !one.c.sent) && changes(one)),
        ),
      lines = [c.text, ...more.map((one) => one.text ?? one.c.text)].flatMap((words) => words.split("\n")),
      high = c.text
        .split("\n")
        .reduce((n, line) => n + Math.max(1, Math.ceil(textPx(line, WORDS) / (WIDE - 2 * CARD_SIDE - WORDS_IN))), 0),
      // While your comment is in the box the first row is an answer. That scrolls, or a long one pushes the box out of the card.
      tops = writes && box.id === c.id ? 0 : 1,
      heads = more.filter((one) => one.by).map((one) => textPx(`${signedBy(one.by)} ${whenIn(one.at)}`, TEXT) + 24);
    return new CardParts({
      words: Math.max(
        NARROW,
        ...heads.map((px) => px + WORDS_IN),
        ...lines.map((line) => textPx(line, WORDS) + WORDS_IN + 4),
      ),
      gap: distance.groups,
      top: rows.slice(0, tops)[0], // So a long conversation still says what it's about.
      body: rows.slice(tops),
      long: high > TOP_LINES,
      // It stays in sight while a long conversation scrolls over it.
      foot: writes
        ? div()
            .when(Boolean(this.keys()), (e) => e.key_context(this.keys()))
            .id(`card-writer-${this.turn}`) // Herdr tells a size once for each name, and the next box is as tall as the last.
            .on_size_change(() => this.takesKeys())
            .child(this.comments.writer(t, doc, {}, WIDE - 2 * CARD_SIDE, true))
        : last && !doc.visits
          ? h_flex()
              .pl(WORDS_IN)
              .my(-4) // 28 tall in a line of 20.
              .child(
                hung(
                  textButton(
                    `card-reply-${c.id}`,
                    "Reply",
                    t,
                    (cx) => opens(() => this.comments.reply(doc, c.id), cx),
                    null,
                    true,
                  ),
                ),
              )
          : null,
    });
  }
  // Opens a box in the card, or takes the one that's open in the list. You're writing in the card then, so it stays.
  opens(write, cx) {
    this.held = this.cards.on;
    if (this.from?.name !== this.held) this.from = this.standsAt(this.held);
    write();
    const { box } = this.comments; // One of another thread is where it was, when this comment had just gone.
    this.writes = box && (box.id === this.of || box.on.re === this.of) ? box.opened : null;
    this.comesEarly();
    cx.notify();
  }
  // The box goes with its card. What's in it waits as a draft, which shows in the list, goes with a Send and is what Reply goes on with.
  shuts() {
    const mine = this.has(this.comments.box);
    this.writes = this.early = null;
    if (mine) this.comments.shut();
    return mine;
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
                    .square(t, `card-edit-${c.id}`, PENCIL, "Edit this comment", edits, false, false, markCorner(t))
                    .mr(-4),
                ),
              ),
          ),
      );
  }

  // A press on a pin.
  press(name, id, cx) {
    if (this.held === name && this.cards.on === name) return this.hide(cx);
    this.shuts();
    this.of = id;
    this.held = name;
    this.from = this.standsAt(name);
    this.cards.now(name, cx);
    this.focus(); // Or Escape wouldn't reach the page.
  }
  // Comment `id` was just marked on the page, and its box, which is open, goes in its card. Its pin isn't drawn yet, and `where` is the box it
  // will have in the window.
  writesAt(name, id, where, cx) {
    const { box } = this.comments;
    if (this.has(box) && this.held === name) return; // Another stroke of the same.
    this.of = id;
    this.held = name;
    this.writes = box.opened;
    this.comesEarly();
    if (where) this.cards.near = { id: name, box: where, told: true };
    this.from = this.standsAt(name);
    this.cards.now(name, cx);
  }
  // Herdr forgets that a box was given the keyboard while it isn't drawn yet, and a new card is drawn a moment after its box opens.
  takesKeys() {
    if (this.early?.of !== this.writes || this.early?.until !== Infinity) return;
    this.early.until = Date.now() + LATEST;
    this.comments.input.focus();
  }
  comesEarly() {
    this.early = this.writes === null ? null : { of: this.writes, until: Infinity };
    this.turn++;
  }
  // Whether the box is still on its way to the keyboard. Until then an empty one isn't one you left.
  isEarly() {
    if (!this.has(this.comments.box)) this.early = null;
    if (this.early && (Date.now() > this.early.until || (this.early.until !== Infinity && this.comments.focused)))
      this.early = null;
    return this.early !== null;
  }
  standsAt(name) {
    const box = this.cards.rowBox(name),
      view = this.view(this.of);
    return view && Number.isFinite(box?.x)
      ? { name, y: box.y, high: box.height, at: view.y, above: view.above ?? null }
      : null;
  }
  hide(cx) {
    const hadKeys = this.comments.focused;
    if (this.shuts() && hadKeys) this.focus(); // A press elsewhere takes the keyboard after this.
    this.held = this.from = null;
    this.cards.hide(cx);
  }
  // The page moved under it. One that only the pointer had up goes, and one you keep stays with its pin.
  scrolled(cx) {
    if (this.held === null) this.cards.hide(cx);
  }
  // Whether the pin of the one you keep is out of view by now, where its card would be stuck to the window's edge.
  isAway() {
    const { from } = this,
      view = from && this.view(this.of);
    if (!view || (from.above !== null && view.above === null)) return false; // Something new above it has no height yet.
    // What came in above the picture isn't scrolling: the page goes along with it, and the pin stays where it is.
    const added = from.above === null ? 0 : view.above - from.above,
      y = from.y + from.at + added - view.y;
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
    this.shuts();
    this.held = this.from = this.of = this.looks = null;
    this.cards.reset();
  }
  // Each look at the page. What the card says counts as read once two of them found its end in view, as an answer in the list does.
  tick(doc, cx) {
    if (this.writes !== null && !this.has(this.comments.box)) {
      const isLost = this.comments.box?.opened === this.writes, // Its card went with no press here.
        hadKeys = this.comments.focused;
      this.writes = null;
      if (isLost) this.comments.shut();
      if (isLost && hadKeys) this.focus();
    }
    if (this.held !== null && this.held !== this.cards.on) this.held = this.from = null;
    // A box in a card that isn't drawn would be nowhere, and still have the keyboard.
    if (this.held !== null && (this.isAway() || !this.stands(this.of))) this.hide(cx);
    const { on, scroll } = this.cards,
      thread = on !== null && this.cards.shows(on) && doc ? this.comments.thread(doc, this.of) : null;
    // Before it's laid out, which takes a while on a busy computer, it has no height and nothing under it.
    const isUp = thread && this.looking() && scroll.viewport_size().height > 0 && !moreAt(scroll)?.under;
    if (!isUp) {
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
