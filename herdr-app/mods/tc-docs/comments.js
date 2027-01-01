// Comments on the parts of a doc: a button in the margin beside the part the pointer is on, the box it opens under
// that part, and a card there for each comment. comment-store.js says which part each is on, and the bar under the page
// sends them (answers.js).

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Textarea, TextareaState } from "gpui-base";
import { whenIn } from "./docs.js";
import {
  WHOLE,
  anchorOf,
  commentsOn,
  followParts,
  followed,
  keepComments,
  isDropped,
  keepTyped,
  keepWords,
  placeOf,
  saidOf,
} from "./comment-store.js";
import { accept, putBack, removeEdit, replacesWords, sendEdits, undoEdit, without, writeEdit } from "./comment-edit.js";
import { closeBoxes, isTypedElsewhere, joinBoxes } from "./shared/one-box.js";
import { caretInSight, setWords } from "./shared/caret-in-sight.js";
import {
  refreshComments,
  forgetUndo,
  undoRows,
  saveComments,
  into,
  isBare,
  isMarkAlone,
  isSaved,
  isWhole,
  saysOf,
  spotOf,
} from "./shared/doc-comments.js";
import { keyNow } from "./shared/doc-answers.js";
import { answersOn, markSeen, rootOf } from "./shared/doc-threads.js";
import { groupAt } from "./groups.js";
import { goOn, reply, replyId } from "./replies.js";
import {
  BETWEEN,
  BUBBLE,
  CLOSE,
  LINE,
  PAD,
  PENCIL,
  SIDE,
  MARK_IN,
  TUCK,
  WORDS,
  WORDS_AT,
  commentBox,
  commentId,
  commentRow,
  removedWords,
  markCorner,
  tuckCorner,
} from "./shared/comments.js";
import { hung, lowButton, solidButton, textButton } from "./shared/buttons.js";
import { tipOn } from "./shared/tip.js";
import { distance, ICON, TEXT, lookOf, LINE_TALL } from "./shared/look.js";
import { textPx, wide } from "./shared/lines.js";
import { Motion, foldArrow, lit } from "./shared/motion.js";
import { keeps } from "./keeps.js";
import { heard, lets, letsAbout, letsGo, sets, skips } from "./shared/word-net.js";
import { lengthOf } from "./shared/clip-length.js";
import { isVideo } from "./shared/markdown.js";
import { pretty } from "./shared/pretty.js";
import { SMALL_PIN, pinFace } from "./pins.js";
import { quickMarks } from "./quick-marks.js";
import { spaced } from "./shared/spaced.js";

export const BUTTON = 24,
  BESIDE = 14; // The button in the margin, and how far it is from the text, past the fill behind that.
const THIN = 12; // How wide it is in a narrow pane, whose margin has the scrollbar too.
const RING = 5; // The ring around a box being typed in, past its line.
const ROOM = 12; // How far the fill behind a part goes past its text and past the box under it.
const UNDER = { head: 14, foot: 20 },
  APART = 4; // From a part's words to the comment on them, from that to the next part, and between two on one part.
const LINES = 8,
  IDLE = 500; // How many lines of a comment a card shows first, and how long typing rests before it's kept, in ms.
export const WIDEST = 640; // A page's text at its readable width. Past that a comment's buttons are too far from its words.
const STACKED = 460; // Under this its status and buttons go under the words, which would have less than half the line.
const SAID = 60,
  SAID_LEAST = 20; // How much a comment shows of the words its part had, and the least of them that still says which part.
const FOOT_GAP = 12; // Between the two ends of the line under a comment's words.
const EMPTIED = 200; // How long an empty box on the whole doc stays once the keyboard is out of it, in ms.
const CARET = 18; // Room for one more of the widest letters, since a line that wraps before its buttons have moved is taller for a moment.
const INPUT_END = 10; // What a text box keeps free at the right of its words.
const CHECK = "mods/tc-docs/check.svg";
const FOLDS_OVER = 3; // How many comments on a picture stay as they are once all of them are read.
const IN_THREAD = 6; // From a reply being written to the edges of its thread.
const FIELD = "field", // What trades places in a thread: the box for a reply, and the Reply that opens it.
  LINK = "link",
  FRESH = 1000; // How long after a press its place still moves, in ms: a part out of sight is drawn much later.
const inCard = (place) => `${place}-card`;
const boxOf = ({ id }) => `comment ${id}`; // What its box is known by in every page.
// What was typed in a box that had `was`, wherever the caret was.
function typedIn(was, now) {
  let from = 0,
    to = 0;
  while (from < now.length && was[from] === now[from]) from++;
  while (to < Math.min(was.length, now.length) - from && was.at(-1 - to) === now.at(-1 - to)) to++;
  return now.slice(from, now.length - to).trimStart();
}
const FEW = 8; // The open one, the one still closing, and some to spare.
const isOnAll = ({ kind, re }) => kind === "doc" && !re; // One you add to a thread there is written in the thread.
const ON_ALL = "Comment on the whole doc",
  OR_PICTURE = `${ON_ALL}, or pick a spot on a picture`, // What the box for one says while it's empty.
  ON_IMAGE = "Comment on the whole image, or pick a spot"; // Its button's tooltip stops saying so once you know it.

// Which picture of the doc a comment's spot is on, or null when that picture isn't there any more.
function spotIndex(doc, on) {
  const at = on.spot && placeOf(doc, on);
  return at && (!at.changed || on.spot.src === doc.blocks[at.index]?.src) ? at.index : null;
}

// One for each page. The box identifies the comment and its place. Its text reads
// the native input. Only the shared draft knows what Cancel and Undo restore.
export class Comments {
  // `scrolling` says whether the page is on its way. Every part passes under the pointer then, and each would have the
  // page draw again twice, for a button nobody could press.
  constructor(scrolling = () => false) {
    this.scrolling = scrolling;
    this.pointed = null;
    this.covered = false;
    // One on the whole doc, or on the whole of a picture, says so while it's empty, and Herdr can't change those words once a text box is made.
    this.inputs = {
      part: this.listened("Add a comment"),
      doc: this.listened(ON_ALL),
      marks: this.listened(OR_PICTURE),
      image: this.listened(ON_IMAGE),
      video: this.listened(ON_IMAGE.replace("image", "video")),
      thread: this.listened("Reply"),
    };
    this.canMark = new Set(); // The last few on a whole doc that has a picture to mark, by their ids.
    this.box = null;
    this.room = null; // The page can still make room for this opening, until they scroll or leave the box.
    this.stray = null; // The one that closed with no press here, as another page sent or added it, till the keyboard leaves its text box.
    this.lacks = null; // The box whose Add was pressed with nothing in it, by its comment.
    this.left = null; // An empty one that's closing, as { box, key, place }, drawn until its room has closed.
    this.roots = new Map(); // Whose thread each comment was drawn in, by their ids, as of the last look.
    this.places = new Map(); // What moves as one under a part (`placeFor`), by a comment's id, where it isn't its thread's.
    this.changes = new Map(); // The places a press just changed, by their name, each with how, for the next draw to move them.
    this.focused = false;
    this.writing = false;
    this.over = null;
    this.undoKey = {};
    this.ownMark = null;
    this.strokes = null; // The strokes drawn on the open one since a word was typed there, as { id, count }.
    this.whole = new Set();
    this.seen = null;
    this.now = new Map();
    this.fresh = new Set(); // The replies that came in view since the doc was opened, which keep their dot till it's left,
    this.had = null; // how many each comment had at the last look, as { key, counts },
    this.asParts = false; // Whether a front page shows its text, for an answer on a part of it, till you leave it.
    this.came = new Set(); // and the comments that got one since.
    this.talls = new Map(); // How tall each row came out, by its first comment.
    this.folds = new Map(); // The lists under a picture that are one line (`foldsUp`), by that picture, as { ids, isOpen }, settled once a visit.
    this.isUp = this.isAside = null; // Whether a comment's card is up at its pin, and whether the open box is in one (pin-cards.js).
    // The page's own, and its answers', once they set them. `waits` is whether an empty box stays for now, `reacts` hears a
    // press on Comment or a reaction for the whole doc, and `loves` a “Love it” there.
    this.since =
      this.stands =
      this.grew =
      this.done =
      this.waits =
      this.reacts =
      this.loves =
      this.hasPictures =
        undefined;
    joinBoxes(this);
  }
  get input() {
    return this.inputFor(this.box);
  }
  get removed() {
    return undoRows(this.undoKey);
  }
  recovery(back) {
    if (!back) return {};
    return { owner: this.undoKey, rows: [...this.removed, back] };
  }
  // Another window can type before it sees Remove. Each removal has
  // its own Undo, but only the newest can occupy the comment's place.
  undoRow(id) {
    return this.removed.findLast((r) => r.comment.id === id);
  }
  end() {
    this.room = null;
    this.box = null;
    this.focused = this.writing = false;
  }
  // A comment is open in one page at a time, and the others show its words. So opening it here closes it there, with all that was typed.
  holds(names) {
    return Boolean(this.box) && names.includes(boxOf(this.box)) && typeof this.input.value() === "string"; // Which fails once its copy is gone.
  }
  isTypedIn(names) {
    return this.focused && this.holds(names);
  }
  closeFor(names) {
    if (!this.holds(names)) return false;
    heard(this.input); // Nobody asks it again.
    this.keep();
    const { input, box } = this,
      had = saysOf(box);
    this.end();
    this.stray = { input, box, had };
    return true;
  }
  // Whether what a box was on is there yet: a key that comes late doesn't bring back what you cancelled or removed in another page.
  isStill({ box, had }) {
    const { list, drafts } = commentsOn(box),
      same = (c) => c.id === box.id;
    return drafts.some(same) || Boolean(list.find(same)?.text.includes(had));
  }
  // As Herdr closes.
  keepsNow() {
    this.keep();
  }
  mount(doc, { id, on, quote, added, isReply, by = {} }, draft) {
    closeBoxes([boxOf({ id })], this);
    const input = this.inputFor({ id, on }),
      shows = input.value(); // What it was opened on comes in after this (`fills`), and Herdr can stop it before.
    this.box = {
      key: doc.key,
      id,
      opened: id, // Its words can become a second version of it, with an id of its own, and it's the same box.
      on,
      quote,
      added,
      isReply,
      by, // The same through a reload, which tells your own emptying of it from another page's (`isDropped`).
      typed: 0,
      get text() {
        return input.value();
      },
    };
    this.beforeChange = shows;
    this.source = draft ? "draft" : commentsOn(doc).list.some((c) => c.id === id) ? "saved" : "new";
  }
  // Puts in the box what's kept of its comment. In this order, since what it's known to show says later whose words are whose.
  fills(text) {
    this.box.wrote = []; // None of what was typed before is in it from here on, so that can be what was put back since, and isn't this box's to save over.
    setWords(this.input, text);
    this.beforeChange = text;
  }
  typed(text) {
    const { box } = this;
    box.typed = Date.now();
    const words = keepWords(box, this.beforeChange, text, box.typed, { due: box.typed + IDLE });
    if (words !== text) setWords(this.input, words);
    this.beforeChange = words;
    this.source = commentsOn(box).drafts.some((c) => c.id === box.id) ? "draft" : "new";
  }
  inputFor(box) {
    const { kind, spot, re, text } = box?.on ?? {};
    if (re) return this.inputs.thread;
    if (kind === "image" && !spot) return this.inputs[isVideo(/\]\(([^)\s]+)/.exec(text)?.[1]) ? "video" : "image"];
    // By what it was opened as, since another page's version of it gives it an id of its own in the middle of a word.
    if (kind === "doc" && this.canMark.has(box.opened ?? box.id)) return this.inputs.marks;
    return this.inputs[kind === "doc" ? kind : "part"];
  }
  blur() {
    for (const input of Object.values(this.inputs)) input.blur();
  }
  listened(placeholder) {
    const input = TextareaState.new({ placeholder });
    input.set_auto_grow(1, 8);
    const isOpen = () => Boolean(this.box) && input === this.input;
    const isStray = () => !this.box && this.stray?.input === input; // Closed from elsewhere, and a letter can still come for it.
    const place = () => {
      const { id, key, on, quote, by } = this.box ?? this.stray.box;
      return { page: key, box: "comment", comment: { id, key, on, quote, by } };
    };
    const inNet = {
      place: () => (isOpen() || isStray()) && place(),
      isOpen: () => isOpen() || this.isClosing(input),
      takes: () => isOpen() || this.isClosing(input) || this.isStarting || (isStray() && this.isStill(this.stray)), // A start can be stopped halfway, with the keyboard in it already.
      isDone: () => false,
      had: () => (isOpen() ? this.beforeChange : ""),
      keeps: () => {
        if (!isOpen()) return;
        this.typed(input.value());
        this.keep();
      },
    };
    keeps.watches(input, inNet);
    const typing = () =>
      keeps.on(
        input,
        () => {
          this.keep();
          // Closed since, or you're in another by now that has a text box of its own, and none of what's in this one is about that.
          return isOpen() && { ...place(), held: this.stands?.() };
        },
        inNet,
      );
    input.on("change", (_e, cx) => {
      keeps.hears(input, inNet);
      caretInSight(input, cx);
      // A key that was on its way to it is yours all the same, so it's open again with that.
      const isBack = !this.box && this.stray?.input === input && this.isStill(this.stray);
      if (isBack) {
        this.box = this.stray.box;
        this.focused = true; // The keyboard never left, so nothing else says so.
      }
      this.stray = null;
      if (this.isClosing(input) && input.value()) {
        // Two quick keys can both come here, and they're one word.
        const { left } = this,
          { text } = this.box,
          had = left.passedOn ? "" : left.box.text, // The words it was opened on, which are about its own part.
          typed = typedIn(had, input.value()),
          words = `${text}${text && !left.passedOn && !/\s$/.test(text) ? " " : ""}${typed}`;
        left.passedOn = true;
        const apart = sets(input, "");
        input.set_value("");
        if (typed) {
          this.typed(words);
          setWords(this.input, this.beforeChange);
          heard(this.input);
          letsGo(apart);
        }
        this.goOn();
        cx.notify();
        return;
      }
      const text = input.value(),
        box = this.box;
      if ((!box || input !== this.input) && !this.isStarting) return skips(input); // Late for one that's done with.
      if (!box || input !== this.input || text === this.beforeChange) return isBack && closeBoxes([boxOf(box)], this);
      const prior = this.beforeChange,
        before = { id: box.id, text: prior, quote: box.quote },
        filled = Boolean(saysOf(box)) !== Boolean(saysOf(before)),
        turns = this.oneLine(text) !== this.oneLine(prior),
        wasMark = this.isMark(before),
        editing = this.source === "draft",
        drew = this.strokes;
      this.strokes = null;
      this.typed(text);
      if (isBack) closeBoxes([boxOf(box)], this); // Last, since Herdr can stop it.
      if (this.room?.box !== box) this.room = { box };
      // A replacement can arrive in a single change, with no empty input
      // between. Keep it before another page can send the previous words.
      if (replacesWords(prior, text) || (filled && (!saysOf(box) || editing)) || (wasMark && !this.isMark()))
        this.keep();
      // The box draws its own words, so a key draws the doc again only when it changes something else: whether there's
      // anything to add, or where the buttons go.
      if (this.writing && !filled && !turns && !drew) return;
      this.writing = true;
      cx.notify();
    });
    input.on("focus", (_e, cx) => {
      caretInSight(input, cx);
      if (this.isClosing(input)) return this.goOn();
      this.focused = true;
      typing();
      cx.notify();
    });
    // Going from one to the other, the one that's left can hear of it last.
    input.on("blur", (_e, cx) => {
      keeps.off(input);
      if (this.stray?.input === input) this.stray = null;
      if (this.box && input !== this.input) return;
      this.focused = this.writing = false;
      this.room = null;
      this.keep();
      if (this.onAll() || this.isMark()) cx.timer.after(EMPTIED, (cx) => this.drop(cx));
      cx.notify();
    });
    return input;
  }

  // An empty box is still drawn for a moment as it closes for another (`leaves`). A press in it, or a key, is for the one that's open.
  isClosing(input) {
    return Boolean(this.box && this.left) && input !== this.input && input === this.inputFor(this.left.box);
  }
  // Whether the box is for all of a doc. That one is in the bar over the page (main.js), in reach wherever they are, and never among the parts.
  onAll(doc = null) {
    return Boolean(this.box) && (!doc || this.box.key === doc.key) && isOnAll(this.box.on);
  }
  // Whether it's a new mark that nothing was added to, which is all there is to say as you leave it.
  isMark(box = this.box) {
    return Boolean(box) && isMarkAlone(box) && !commentsOn(this.box).list.some((c) => c.id === box.id);
  }
  // One on the whole doc takes the bar's place, so left with nothing in it it goes, once it's clear that the press wasn't on the box itself. A
  // mark with no reason closes then too, and is added. Another window in front takes the keyboard as well, and the box is still there after that.
  drop(cx) {
    if (this.focused || !(this.isMark() || (this.onAll() && !saysOf(this.box)))) return;
    if (globalThis.window?.is_window_active?.() === false || this.waits?.()) {
      cx.timer.after(EMPTIED, (cx) => this.drop(cx));
      return;
    }
    this.shut();
    cx.notify();
  }

  // ---- keeping them

  // Ordinary typing is already in memory. A stroke can be the only
  // change, and then there was no key to put it there.
  keep(rested = 0) {
    const { box } = this;
    if (box && !rested && this.source === "new" && isBare(box)) this.typed(box.text);
    if (box?.typed && Date.now() - box.typed >= rested) box.typed = 0;
    saveComments(!rested);
  }
  // A doc that moved takes the open box along.
  goesAlong() {
    if (this.box) this.box.key = keyNow(this.box.key);
  }
  ready(doc) {
    this.goesAlong();
    const opens = !this.seen;
    if (this.seen !== doc) {
      this.seen = doc;
      followParts(doc);
      if (this.box?.key === doc.key) this.box.on = followed(doc, this.box).on;
    }
    const { list, drafts } = commentsOn(doc),
      { box } = this;
    if (!box) {
      const waiting =
        opens && drafts.findLast((d) => !isOnAll(d.on) && saysOf(d) && !isTypedElsewhere([boxOf(d)], this));
      if (!waiting) return false;
      this.mount(doc, waiting, true);
      this.box.isTaken = true;
      this.fills(waiting.text);
      return true;
    }
    const draft = drafts.find((c) => c.id === box.id),
      saved = list.find((c) => c.id === box.id);
    if (!draft && (this.source === "draft" || (this.source === "saved" && !saved))) {
      heard(this.input);
      this.stray =
        this.focused && saved?.text.includes(saysOf(box)) ? { input: this.input, box, had: saysOf(box) } : null;
      this.end();
      return true;
    }
    const next = draft ?? saved;
    if (!next) return false;
    this.source = draft ? "draft" : "saved";
    const moved = spotOf(box) !== spotOf(next);
    if (moved) box.on = next.on;
    if (next.text === box.text) return moved;
    this.fills(next.text);
    return true;
  }
  tick(doc) {
    this.keep(IDLE);
    return this.ready(doc);
  }
  letGo() {
    const { box } = this;
    if (!box) return;
    heard(this.input); // Nobody asks it again.
    const state = commentsOn(box),
      own = state.drafts.find((d) => d.id === box.id);
    if (own && this.isMark(own) && !box.isTaken) keepComments(box, accept(state, own), { close: () => this.end() });
    else if (
      own &&
      (isSaved(state.list, own) || (!saysOf(own) && (!isBare(own) || state.list.some((c) => c.id === own.id))))
    )
      keepComments(box, { drafts: without(state.drafts, box.id) }, { close: () => this.end() });
    else {
      if (this.source === "new" && isBare(box)) this.typed(box.text);
      this.end();
      saveComments(true);
    }
  }
  shut(closed = false) {
    if (closed) this.settle(this.box, true);
    else this.letGo();
  }
  // The doc is going off the screen.
  leave() {
    this.shut();
    this.stray = null;
    this.left = null;
    this.places.clear();
    this.changes.clear();
    this.over = null;
    forgetUndo(this.undoKey);
    this.seen = null;
    this.fresh.clear();
    this.folds.clear();
    this.talls.clear();
    this.points = null;
    this.asParts = false;
  }

  start(doc, box) {
    // Settled as it opens, since a save that takes the picture away would put the next letter in another text box.
    if (box.on.kind === "doc" && box.id !== this.box?.id && this.hasPictures?.(doc)) {
      this.canMark.add(box.id);
      for (const id of [...this.canMark].slice(0, -FEW)) this.canMark.delete(id);
    }
    const next = this.inputFor(box);
    if (!this.isStarting) {
      heard(next);
      skips(next);
    }
    this.isStarting = true;
    const { left } = this,
      was = this.box;
    this.letGo(); // What the last box holds isn't added until you say so: it stays a draft, still being written.
    // Opened again where one is still closing, it turns around there. One that's left empty for another closes as that opens.
    const isBack =
      box.added && left?.key === doc.key && left.box.on.index === box.on.index && left.box.on.re === box.on.re;
    if (isBack) this.places.set(box.id, left.place);
    this.left = null;
    if (!isBack && was?.key === doc.key && was.id !== box.id) this.leaves(doc, was, box.added);
    this.writing = false;
    const state = commentsOn(doc),
      draft = state.drafts.some((d) => d.id === box.id),
      loose = state.list.some((c) => c.id === box.id && c.loose);
    if (loose && !draft) keepComments(doc, writeEdit(state, box, box.text, Date.now()));
    this.mount(doc, box, draft || loose);
    if (this.isMark(box) && this.ownMark !== box.id) this.box.isTaken = true;
    this.box.fresh = true;
    this.stray = null;
    this.fills(box.text);
    this.goOn();
    this.isStarting = false;
  }
  // The one typed in as Docs was reloaded goes on, an empty one too.
  typeOn(doc, typed) {
    this.keep();
    this.ready(doc);
    const { comment } = typed.was;
    if (!comment) return keeps.give(typed); // One from before 12/26, closed as Docs was loaded again.
    this.cameWith = comment;
    const stood = typed.input.value();
    if (isDropped(comment)) return keeps.give(typed);
    if (stood !== typed.left.wrote) keepTyped(comment, stood, typed.left.wrote); // Herdr stopped that right after the letter.
    // You can have opened it again since and typed on, here or in another page, and then it's as it is there.
    const { list, drafts } = commentsOn(doc),
      isOpen = this.box?.id === comment.id,
      isAdded = !isOpen && !drafts.some((d) => d.id === comment.id),
      now = [...drafts, ...list].find((c) => c.id === comment.id)?.text ?? stood;
    if (isOpen && !keeps.has(typed)) {
      this.ready(doc);
      return keeps.give(typed);
    }
    if (isAdded && now !== stood) return keeps.give(typed); // You finished it since.
    typed.left.wrote = now;
    if (isOpen) this.box.by = comment.by ??= this.box.by; // The page opened it by itself a moment ago, and it's the same box.
    if (now !== stood) {
      setWords(typed.input, now);
      typed.input.set_selected_range({ start: now.length, end: now.length });
    }
    let fills = null; // What its box is about to have, which is kept already.
    if (this.box?.id !== comment.id) {
      this.letGo(); // You can be writing in another by now, and that waits as a draft.
      this.mount(doc, followed(doc, comment), !isAdded);
      fills = now;
    }
    this.writing = true;
    this.focused = keeps.has(typed); // Out of view, it's drawn only with the keyboard in it.
    keeps.give(
      typed,
      this.input,
      (words) => {
        if (words === fills) this.beforeChange = words;
        fills = null;
        if (words === this.beforeChange) return;
        this.typed(words);
        this.keep(); // They've waited since the reload, and another page could still open what it said before.
      },
      () => {
        this.focused = this.writing = false;
        this.keep();
      },
      () => this.box?.id === comment.id,
    );
  }
  // Asked as Space goes down, this gives what takes that one space out again, with the caret and the marker's undo where they were. It counts
  // as typed: the draft may have been saved with the space by then, and would come back over the words.
  unspace() {
    const { input, box, strokes } = this,
      words = input.value(),
      caret = input.selected_range();
    return () => {
      const spaced = `${words.slice(0, caret.start)} ${words.slice(caret.end)}`;
      if (this.box?.id !== box.id || input.value() !== spaced) return;
      this.typed(words);
      input.set_value(words);
      input.set_selected_range(caret);
      this.strokes = strokes;
    };
  }
  // Gives the box the keyboard, after the last word in it.
  goOn() {
    if (this.room?.box !== this.box) this.room = { box: this.box };
    const end = this.box.text.length;
    this.input.set_selected_range({ start: end, end });
    this.input.focus();
  }
  open(doc, index) {
    if (doc.visits) return; // Only here to be read, and no list would say that words wait on it.
    if (index === WHOLE) this.reacts?.();
    if (
      this.box &&
      this.box.key === doc.key &&
      (index === WHOLE || !saysOf(this.box)) &&
      !this.box.on.spot &&
      !this.box.on.re &&
      placeOf(doc, this.box.on).index === index
    ) {
      this.goOn();
      return;
    }
    const kept = index === WHOLE && this.waiting(doc).findLast(({ on }) => isOnAll(on)); // One at a time: a second press goes on with what was said of it.
    if (kept) {
      this.edit(doc, kept.id);
      return;
    }
    this.start(doc, { id: commentId(), on: anchorOf(doc, index), text: "", added: index !== WHOLE });
  }
  // A new one that starts with some of its part's words, for a comment on only those. A new one being written there takes them at its end.
  quote(doc, index, words) {
    if (doc.visits) return;
    const { box } = this,
      quote = `"${words}": `,
      isNew = !commentsOn(doc).list.some((c) => c.id === box?.id);
    if (box?.key !== doc.key || box.on.re || !isNew || !saysOf(box) || placeOf(doc, box.on).index !== index) {
      this.start(doc, { id: commentId(), on: anchorOf(doc, index), text: quote, quote, added: true });
      return;
    }
    box.fresh = true;
    this.typed(`${box.text.trimEnd()}\n${quote}`);
    setWords(this.input, this.beforeChange);
    this.goOn();
  }
  // Goes on with the thread that `id` begins.
  reply(doc, id) {
    const first = this.all(doc).find((c) => c.id === id);
    if (!first || doc.visits) return;
    if (this.box?.key === doc.key && this.box.on.re === id) return this.goOn();
    const { drafts, list } = commentsOn(doc),
      begun = drafts.findLast((d) => d.on.re === id && saysOf(d) && !list.some((c) => c.id === d.id));
    if (begun) return this.edit(doc, begun.id); // The one you left half written, here or in the card at its pin.
    const { spot: _spot, ...on } = first.on;
    this.start(doc, { id: commentId(), on: { ...on, re: id }, text: "", added: !isWhole(on), isReply: true });
  }
  edit(doc, id) {
    // start needs the previous box to draw it closing beside the new one.
    if (this.box?.id === id) this.letGo();
    const same = (c) => c.id === id,
      { list, drafts } = commentsOn(doc),
      draft = drafts.find(same),
      saved = list.find(same);
    // A reload can leave an empty editor behind. Opening the pencil
    // starts a new edit; the existing editor still needs its empty input.
    const reopenSaved = saved && draft && !saysOf(draft);
    if (reopenSaved) keepComments(doc, { drafts: without(drafts, id) });
    const comment = reopenSaved ? saved : (draft ?? saved);
    if (comment)
      this.start(doc, {
        id,
        on: comment.on,
        text: comment.text,
        ...(comment.quote && { quote: comment.quote }),
      });
  }

  // Closes the box and puts what's in it among the doc's comments, or lets it go when it's empty.
  settle(doc, close = false) {
    const { box } = this;
    if (!box) return;
    heard(this.input); // Nobody asks it again.
    refreshComments();
    const state = commentsOn(doc),
      own = state.drafts.find((c) => c.id === box.id);
    // A stale press cannot accept an edit this window hasn't seen.
    if (own && own.text !== this.beforeChange && !saysOf(own)) return this.end();
    const edit = own ?? (isBare(box) ? { id: box.id, on: box.on, text: box.text } : null);
    if (!edit) return this.end();
    keepComments(doc, accept(state, edit, close), { saveFirst: true, close: () => this.end() });
  }
  add(doc) {
    this.settle(doc);
    this.blur();
  }
  // The box is closing with nothing in it, so it's drawn until its room has.
  leaves(doc, box, along = false) {
    if (!box.added || saysOf(box)) return;
    const place = this.placeFor(doc, box);
    this.left = { box: { ...box }, key: doc.key, place };
    this.turns(place, { opens: false, goes: FIELD, comes: LINK, along });
  }
  // A press on Cancel closes the room of a new one. Escape is a key, so that's at once.
  closes(doc) {
    const { box } = this;
    if (!box || this.onAll() || this.isAside?.(box)) return;
    if (box.added && !saysOf(box)) this.leaves(doc, box);
    else this.turns(this.placeFor(doc, box), { opens: false, comes: LINK });
  }
  // The place a comment is in, which moves as one: its thread's. One that opens where another was still closing goes on in the place of that.
  placeFor(doc, c) {
    const id = this.roots.get(c.id) ?? rootOf([...this.all(doc), c], c);
    return this.places.get(id) ?? `comment-place-${id}`;
  }
  // How long a place still moves, or 0. A thread moves within its card.
  lasts(motion, place) {
    return Math.max(motion.lasts(place), motion.lasts(inCard(place)));
  }
  // A press changes what's in a place, so the next draw moves it.
  turns(place, how = {}) {
    this.changes.set(place, { at: Date.now(), ...how });
  }
  isFresh(place) {
    return Date.now() - this.changes.get(place)?.at < FRESH;
  }
  // The words of a new one can be brought back, and one that was being edited is as it was.
  // A key that still comes for the box of the version before it doesn't bring it back.
  drops(id) {
    if (this.cameWith?.id === id) this.cameWith.isDropped = true;
  }
  cancel(doc) {
    refreshComments();
    this.mustBeHere();
    const { box } = this,
      state = commentsOn(doc),
      { list, drafts } = state;
    if (!box) return;
    lets(this.input);
    const own = drafts.find((c) => c.id === box.id),
      saved = list.find((c) => c.id === box.id);
    let next = state,
      back;
    if (own) {
      // What another page made of it since isn't what you cancel, so that stays. Nor is a draft its box was stopped before it showed.
      if (own.text !== this.beforeChange) next = state;
      else {
        next = { ...state, drafts: without(drafts, box.id) };
        const reason = saved?.sent && isMarkAlone(saved) && !isMarkAlone(own);
        if (saysOf(own) && (reason || (!saved && !this.removed.some((r) => r.comment.id === box.id))))
          back = {
            comment: { id: reason ? commentId() : box.id, on: own.on, text: saysOf(own) },
            before: list.map((c) => c.id),
          };
      }
    }
    const close = () => {
      this.end();
      this.drops(box.id);
      this.blur();
    };
    if (next !== state || back) keepComments(doc, next, { ...this.recovery(back), close });
    else close();
  }
  // Until the next draw a press can still be on what the copy before a reload drew. It could take a comment away, and the Undo would go with that
  // copy. Its text boxes are gone already, so there this fails before anything is done.
  mustBeHere() {
    this.input.value();
  }
  // It stays here until Undo or the doc is left, so a restart or another page never brings it back. What you sent on its thread goes with
  // it and comes back with it. Anything there that hasn't gone stays, as a comment of its own.
  remove(doc, id) {
    this.mustBeHere();
    refreshComments();
    const state = commentsOn(doc),
      all = this.all(doc),
      at = all.findIndex((c) => c.id === id),
      comment = all[at];
    if (!comment) return;
    const ids = new Set([id]);
    for (const c of all) if (c.sent && c.id !== this.box?.id && rootOf(all, c) === id) ids.add(c.id);
    const { next, record } = removeEdit(state, ids);
    const back = { comment, record, before: all.slice(0, at).map((c) => c.id) };
    keepComments(doc, next, {
      ...this.recovery(back),
      close: () => {
        letsAbout(ids);
        this.drops(id);
        if (this.box?.id === id) {
          this.end();
          this.blur();
        }
      },
    });
  }
  undo(doc, id) {
    refreshComments();
    const state = commentsOn(doc),
      back = this.undoRow(id);
    if (!back) return;
    const next = undoEdit(state, back);
    if (next !== state) keepComments(doc, next, { owner: this.undoKey, rows: this.removed.filter((r) => r !== back) });
  }

  // Every comment as it reads now, with what's in this page's box and in the others'.
  all(doc) {
    const state = commentsOn(doc);
    return state.drafts.reduce(into, state.list);
  }
  // The same as they show: one on its way looks sent from the press (answers.js gives `since`).
  asShown(doc, some = this.all(doc)) {
    return some.map((c) => {
      const at = !c.sent && this.since?.(doc, c);
      return at ? { ...c, sent: at } : c;
    });
  }
  // The last one on a picture, or undefined. One whose own picture was taken out is shown under a part near it, and isn't
  // on that. One with a new caption is still the same file.
  lastOn(doc, index) {
    const { src } = doc.blocks[index],
      has = ({ kind, text }) => kind === "image" && text.includes(`(${src}`);
    return this.asShown(doc).findLast(({ on }) => {
      const at = placeOf(doc, on);
      return !on.spot && !on.re && at.index === index && (!at.changed || has(on));
    });
  }
  // Whether one was added, and isn't only words you've started on.
  isAdded(doc, { id }) {
    return commentsOn(doc).list.some((c) => c.id === id && !c.loose);
  }
  // The pins on a picture (pins.js), an empty one that was just put there too.
  pinsOn(doc, index) {
    const { box } = this,
      all = this.all(doc),
      open = box?.key === doc.key && box.on.spot && !all.some((c) => c.id === box.id) ? [box] : [];
    const bare = commentsOn(doc).drafts.filter((d) => isBare(d) && ![...all, ...open].some((c) => c.id === d.id)),
      isHere = ({ on }) => spotIndex(doc, on) === index;
    // Each picture on screen asks at each draw, so whether one is on its way is asked only of those on it.
    return [...this.asShown(doc, all.filter(isHere)), ...[...bare, ...open].filter(isHere)];
  }
  // The picture a comment's pin is on, or null for one without a pin.
  pinnedTo(doc, id) {
    const { box } = this,
      c = this.all(doc).find((one) => one.id === id) ?? (box?.key === doc.key && box.id === id ? box : null);
    return c ? spotIndex(doc, c.on) : null;
  }
  // A new comment on one spot or area of the picture at `index`. What's in the open box is kept, and an empty one just goes.
  // Keeps the open box as it is, for one that Herdr stopped while it was made.
  keepsBox(doc) {
    const { id, on, text } = this.box,
      { drafts } = commentsOn(doc);
    if (!drafts.some((d) => d.id === id)) keepComments(doc, { drafts: [...drafts, { id, on, text }] });
    this.source = "draft";
  }
  pin(doc, index, spot) {
    if (doc.visits) return;
    this.start(doc, { id: commentId(), on: { ...anchorOf(doc, index), spot }, text: "" });
  }
  // Whether the open box has a comment on a whole picture, or on the whole doc, that can still go to a spot. One that was added is about all of it and stays that, and
  // one on its way can't change any more. Asked at each look, since either can happen while the box is open, from another page too.
  isLoose(doc) {
    const { box } = this;
    return (
      ["image", "doc"].includes(box?.on.kind) &&
      !box.on.spot &&
      !box.on.re &&
      !this.isAdded(doc, box) &&
      !this.asShown(doc).some((c) => c.id === box.id && c.sent)
    );
  }
  // Takes it to the spot that's picked, with what you've typed so far and the caret where it was, and says whether it could.
  goesTo(doc, index, spot) {
    if (!this.isLoose(doc)) return false;
    const { box, input } = this,
      caret = input.selected_range();
    // One saved as you typed says where it was, so it's saved again.
    const words = box.text;
    const drafted = this.source === "draft";
    this.mount(doc, { ...box, on: { ...anchorOf(doc, index), spot } }, drafted);
    if (words || drafted) this.typed(words);
    this.fills(words);
    this.input.set_selected_range(caret);
    this.input.focus();
    return true;
  }
  // A saved one on the whole doc goes to a spot, and its box opens there.
  sets(doc, id, index, spot) {
    const on = { ...anchorOf(doc, index), spot },
      moves = (c) => c.id === id && !c.sent && !this.since?.(doc, c); // What's on its way was about the whole doc.
    if (!commentsOn(doc).list.some(moves)) return;
    keepComments(doc, { list: commentsOn(doc).list.map((c) => (moves(c) ? { ...c, on } : c)) });
    this.edit(doc, id);
  }
  // The area a comment is on was moved or resized, or has another stroke. It can be in the box, among the comments, or both.
  reshape(doc, id, spot) {
    const { list, drafts } = commentsOn(doc),
      moved = (c) => (c.id === id && c.on.spot?.area ? { ...c, on: { ...c.on, spot: { ...c.on.spot, ...spot } } } : c),
      went = (c) => c.sent || this.since?.(doc, c); // It stays where the session has it, until its new words are kept.
    if (this.box?.id === id) this.box.on = moved(this.box).on;
    if ([...list, ...drafts].some((c) => c.id === id))
      keepComments(doc, { list: list.map((c) => (went(c) ? c : moved(c))), drafts: drafts.map(moved) });
  }
  // The ones that haven't gone. Send takes the one being written too.
  waiting(doc) {
    return this.asShown(doc).filter((c) => !c.sent);
  }
  take(doc) {
    const { box } = this;
    if (box && this.source === "new" && isBare(box)) this.typed(box.text);
    closeBoxes(commentsOn(doc).drafts.map(boxOf), this);
    refreshComments();
    const state = commentsOn(doc);
    if (state.drafts.length) keepComments(doc, sendEdits(state), { saveFirst: true, close: () => this.end() });
    else this.end();
    this.blur();
    return this.waiting(doc);
  }
  // ---- drawing

  // What goes under each part, by its index, looked up once a draw. One with more on its thread has that in `more`, as it was said: each reply, and
  // each comment you added.
  look(doc, thin = false, motion = null, picture = null) {
    this.thin = thin;
    // One whose part is out of sight is never drawn, so it's let go too.
    if (this.left && !(this.isFresh(this.left.place) || (motion && this.lasts(motion, this.left.place))))
      this.left = null;
    this.pointed = this.scrolling() ? null : this.under;
    const now = new Map(),
      put = (on, entry) => {
        const { index, changed } = placeOf(doc, on);
        now.set(index, [...(now.get(index) ?? []), { ...entry, changed }]);
      };
    // The same editor can't be mounted in the page and over the picture, nor in the page and the card at a pin. A new one that's in the card isn't
    // in the list till it's added or left, or that would grow with each line you type.
    const isAside = this.box?.key === doc.key && Boolean(this.isAside?.(this.box)),
      list = this.asShown(doc).filter((c) => !isAside || c.id !== this.box.id || this.isAdded(doc, c)),
      box = this.box?.key === doc.key && !isAside && this.box.id !== picture?.writes ? this.box : null,
      removed = this.removed.filter(({ comment }) => comment.id !== this.box?.id),
      gone = new Set(removed.map((r) => r.comment.id));
    const all = removed
      .filter((r) => this.undoRow(r.comment.id) === r && !list.some((c) => c.id === r.comment.id))
      .reduce((some, r) => putBack(some, r.comment, r.before), list);
    const above = this.onAll(doc) ? box.id : null, // In the bar.
      isGone = (c) => gone.has(c.id) && !list.includes(c),
      left = !picture && this.left?.key === doc.key ? this.left.box : null,
      written = box && !above && !all.some((c) => c.id === box.id) ? [...all, box] : all,
      drawn = left && !written.some((c) => c.id === left.id) ? [...written, left] : written,
      there = drawn.filter((c) => !isGone(c)),
      threads = Map.groupBy(drawn, (c) => rootOf(there, c));
    this.roots = new Map([...threads].flatMap(([id, ones]) => ones.map((c) => [c.id, id])));
    for (const c of drawn) {
      if (!threads.has(c.id)) continue; // In another's.
      const how = (c) => ({ c, removed: isGone(c), box: c.id === box?.id && c.id !== above, leaves: c === left }),
        ones = isGone(c) ? [c] : threads.get(c.id);
      const more = this.after(c, ones, how, !isGone(c));
      if (c.id !== above || more.length) put(c.on, { ...how(c), more });
    }
    this.now = now;
    this.arrived(doc, all);
    this.foldsUp(doc);
  }
  // What's on a thread after its first, in the order it was said: each reply, and each comment you added, as `how` has it.
  after(first, ones, how, answers = true) {
    const more = ones
      .flatMap((one) => {
        const at = one.sent ?? one.was ?? Infinity,
          got = answers ? this.repliesTo(one.id) : [];
        // What answers one is never over it, also when it came before the Send was noted.
        return [
          ...(one === first ? [] : [{ ...how(one), order: at }]),
          ...got.map((r) => ({ ...r, order: Math.max(r.at, at) })),
        ];
      })
      .sort((a, b) => (a.order === b.order ? 0 : a.order - b.order));
    // One you've answered since has no dot, seen or not.
    const answered = Math.max(0, ...more.map((one) => one.c?.sent ?? 0));
    for (const one of more) one.isAnswered = one.order < answered;
    return more;
  }
  // A conversation by its first comment, for the card at its pin, which can be up where no list is drawn. Null for one that's gone or has no words yet.
  thread(doc, id) {
    const all = this.asShown(doc),
      c = all.find((one) => one.id === id);
    if (!c?.text.trim()) return null;
    const ones = all.filter((one) => one === c || (one.on.re && rootOf(all, one) === id));
    return { c, more: this.after(c, ones, (c) => ({ c })) };
  }
  // The comments with an answer on their thread you haven't read, nor answered since. Sending the first one again is no answer.
  unread(doc) {
    const all = this.asShown(doc);
    return new Set(
      all.flatMap((one) => {
        const { replies, seen } = answersOn(one.id);
        if (replies.length <= seen) return [];
        const root = rootOf(all, one);
        return all.some((c) => c.id !== root && c.sent > replies.at(-1).at && rootOf(all, c) === root) ? [] : [root];
      }),
    );
  }
  // The number each comment on a spot has, on its pin and its row: in the list's order, through all the pictures that share a place, and none
  // where there's only one.
  numbers(doc, index) {
    const ids = (groupAt(doc, index)?.all ?? [index]).flatMap((i) => this.pinsOn(doc, i)).map(({ id }) => id);
    return new Map(ids.length > 1 ? ids.map((id, i) => [id, i + 1]) : []);
  }
  // How tall a comment's row is, and how far its top is over the end of what's under its part, as last drawn. Null where no row of it shows.
  rowOf(doc, id) {
    const c = this.all(doc).find((one) => one.id === id);
    if (!c) return null;
    const { index } = placeOf(doc, c.on),
      group = groupAt(doc, index),
      fold = this.folds.get(this.foldKey(doc, group?.first ?? index)),
      rows = (group?.all ?? [index]).flatMap((i) => this.now.get(i) ?? []),
      after = rows.slice(rows.findIndex((one) => one.c.id === id)).map((one) => this.talls.get(one.c.id));
    if ((fold?.ids && !fold.isOpen) || !after.length || after.some((high) => !high)) return null;
    return { high: after[0], over: after.reduce((sum, high) => sum + high + APART, UNDER.foot - APART) };
  }
  isLit(id) {
    return this.points === id || Boolean(this.isUp?.(id));
  }
  // A long list under a picture is one line from the next time you open the doc, once all of it is sent, something was answered and you've read
  // that. It's settled as the doc opens, so nothing folds away under you, and an answer that comes opens it again, as a reply of yours that
  // hasn't gone does.
  foldsUp(doc) {
    const news = this.unread(doc),
      isNew = ({ c, more }) => news.has(c.id) || more.some((one) => one.isNew && !one.isAnswered);
    const seats = Map.groupBy(
      [...this.now].filter(([index]) => doc.blocks[index]?.kind === "image"),
      ([index]) => groupAt(doc, index)?.first ?? index,
    );
    for (const [seat, places] of seats) {
      const key = this.foldKey(doc, seat),
        entries = places.flatMap(([, entries]) => entries),
        fold = this.folds.get(key);
      const isOn = (one) => isNew(one) || one.more.some((its) => its.c && !its.c.sent);
      if (fold?.ids && entries.some((one) => fold.ids.has(one.c.id) && isOn(one))) this.folds.set(key, { ids: null });
      if (fold) continue;
      const isDone = (one) => one.c.sent && !one.box && !one.leaves && !one.removed && !isNew(one),
        folds =
          entries.length > FOLDS_OVER &&
          entries.every((one) => isDone(one) && one.more.every((its) => its.by || isDone({ more: [], ...its }))) &&
          entries.some((one) => one.more.some((its) => its.by));
      this.folds.set(key, { ids: folds ? new Set(entries.map(({ c }) => c.id)) : null, isOpen: false });
    }
  }
  foldKey(doc, seat) {
    return `${doc.key}|${doc.blocks[seat].src}`;
  }
  repliesTo(id) {
    const { replies, seen } = answersOn(id);
    return replies.map((one, i) => ({ ...one, id, i, isNew: i >= seen || this.fresh.has(replyId(id, i)) }));
  }
  // Notes which comments got a reply since the last look, for the page to hold still.
  arrived(doc, all) {
    const counts = new Map(all.map(({ id }) => [id, answersOn(id).replies.length])),
      had = this.had?.key === doc.key ? this.had.counts : counts;
    this.came = new Set([...counts].filter(([id, n]) => n > (had.get(id) ?? n)).map(([id]) => id));
    this.had = { key: doc.key, counts };
  }
  // Whether what just came in is over the open box, among what's drawn at the same place, in that order.
  isPushed(doc) {
    if (!this.box) return false;
    const { index } = placeOf(doc, this.box.on),
      rows = (groupAt(doc, index)?.all ?? [index])
        .flatMap((i) => this.now.get(i) ?? [])
        .flatMap((one) => [one, ...one.more]),
      isNews = (one) => one.by && this.came.has(one.id) && one.i === answersOn(one.id).replies.length - 1;
    return rows
      .slice(
        0,
        rows.findIndex((one) => one.box),
      )
      .some(isNews);
  }
  // The parts with a reply that wasn't in view yet, in the doc's order, each { index, had } with how many each comment there has.
  newAt() {
    return [...this.now]
      .map(([index, entries]) => {
        const news = entries.flatMap(({ more }) =>
          more.filter(({ isNew, id, i }) => isNew && !this.fresh.has(replyId(id, i))),
        );
        return { index, count: news.length, had: Object.fromEntries(news.map(({ id, i }) => [id, i + 1])) };
      })
      .filter(({ count }) => count)
      .sort((a, b) => (a.index === WHOLE ? 1 : b.index === WHOLE ? -1 : a.index - b.index));
  }
  // They were in view a while. They keep their dot till the doc is left.
  sawReplies(ones) {
    for (const { had } of ones)
      for (const [id, n] of Object.entries(had))
        for (let i = answersOn(id).seen; i < n; i++) this.fresh.add(replyId(id, i));
    markSeen(Object.assign({}, ...ones.map(({ had }) => had)));
  }
  // Changes whenever a card or the box comes, goes or changes height, and not as someone types.
  shape(doc) {
    const { list, drafts } = commentsOn(doc);
    return list.length || drafts.length || this.box || this.removed.length
      ? [...list, ...without(drafts, this.box?.id)]
          .map((c) => c.id + c.text.length + Boolean(c.sent || this.since?.(doc, c)) + answersOn(c.id).replies.length)
          .concat(
            this.box?.id,
            this.removed.map((r) => r.comment.id),
            ...this.whole,
            ...[...this.folds.values()].map(({ ids, isOpen }) => `${ids?.size ?? 0}${isOpen}`),
          )
          .join()
      : "";
  }
  // The part with the box in it while it has the keyboard, which has to stay drawn. Null without one.
  typingAt(doc) {
    return this.focused && this.box?.key === doc.key ? placeOf(doc, this.box.on).index : null;
  }

  // The part with the box to bring into view: as this page opens it, and as it grows with what's typed. Null at any
  // other time, since one drawn again after it was out of sight says its size too.
  opensAt(doc) {
    const { box } = this;
    if (box?.key !== doc.key || !(box.fresh || box.typed)) return null;
    box.fresh = false;
    return this.onAll() ? null : placeOf(doc, box.on).index;
  }

  // Whether a part shows that a comment is on it, or would be. `seat` is the place it shares, which is what the pointer is on.
  marks(t, index, seat = index) {
    return Boolean(
      this.now.get(index)?.some((entry) => entry.box && !entry.more.length) ||
      (this.pointed === seat && t.motion?.has(`comment-${index}`)),
    );
  }

  // `el`, a part of the doc, with its button and what's under it. `left` and `right` are where the part starts and ends,
  // `top` and `bottom` the space around it, and `line` how tall its first line is, which the button centers on. `covers`
  // is a button that sits over the part, not beside it. For one inside the top card, `edge` is how far past it the
  // pointer can be, and `beside` how far off the button is. `inset` and `indent` set in what's under it: on both sides
  // in that card, and on the left to where a list item's words start.
  part(
    t,
    doc,
    index,
    el,
    {
      left = 0,
      right,
      top,
      bottom = top,
      line = BUTTON,
      edge = 0,
      beside = BESIDE,
      inset = 0,
      indent = 0,
      width,
      tint = true,
      covers = false,
      button = true,
      group = null, // The pictures `index` shares its place with (groups.js): what's on any of them is under it, each with its `label`.
    },
  ) {
    if (doc.visits) button = false;
    const all = group && group.all.flatMap((i) => (this.now.get(i) ?? []).map((entry) => ({ ...entry, of: i }))),
      under = group ? (all.length ? all : undefined) : this.now.get(index),
      seat = group?.first ?? index,
      id = `comment-${index}`,
      writes = under?.some((entry) => entry.box && !entry.more.length), // One in a thread is on the thread's own fill.
      on = this.pointed === seat, // The pointer stays on a group's place while the picture there changes.
      over = (on, cx) => this.point(on, seat, cx);
    // Which part a comment would be on shows once the pointer is on the button, and not at every one it passes. While one
    // is written the fill holds the box too, as far past it as past the text, so the two are one thing. The top card is one box
    // already, so there the fill goes while you write, and the box stands under its line on the card.
    const marked = tint && !(edge && writes) && this.marks(t, index, seat),
      foot = under ? UNDER.foot - ROOM : bottom - Math.min(ROOM - 4, bottom + 2);
    const row = div()
      .id(`part-${doc.key}|${seat}`)
      .relative()
      .when(button && !edge, (e) => e.on_hover(over))
      .when(button && edge > 0, (e) =>
        e.child(div().id(`near-${doc.key}|${seat}`).absolute().top(0).bottom(0).left(0).right(-edge).on_hover(over)),
      )
      .child(el)
      .when(on && button, (e) =>
        e.child(
          div()
            .absolute()
            .top(top + (line - BUTTON) / 2)
            .left(right + beside)
            .child(this.square(t, id, BUBBLE, "Comment on this", () => this.open(doc, index), covers, this.thin)),
        ),
      );
    const fill = (e) =>
      e.child(
        div()
          .absolute()
          .top(top - Math.min(ROOM - 4, top + 2))
          .bottom(foot)
          .left(left - ROOM)
          .w(right - left + 2 * ROOM)
          .rounded(lookOf(t).box)
          .bg(lookOf(t).over),
      );
    const bare = () => div().relative().when(Boolean(marked), fill).child(row);
    if (!under) return bare();
    const room = Math.min(WIDEST, width - 2 * inset) - indent; // Every one ends at the same edge, set in or not.
    const wide = room + inset + indent,
      alone = under.length === 1, // Then the space around it comes and goes with it.
      space = v_flex()
        .w(wide)
        .pl(inset + indent)
        .pt(inset ? UNDER.head : Math.max(2, UNDER.head - bottom))
        .pb(inset ? 4 : UNDER.foot);
    const draws = (entry) => {
      const el = (entry.box || entry.leaves) && !entry.more.length;
      const drawn = el ? this.writer(t, doc, entry, room, tint) : this.card(t, doc, entry, room);
      return (group ? v_flex().gap(distance.near).child(group.label(entry)) : div())
        .id(`comment-row-${entry.c.id}`)
        .on_size_change(({ height }) => this.talls.set(entry.c.id, height))
        .child(drawn);
    };
    const fold = this.folds.get(doc.blocks[seat] && this.foldKey(doc, seat)),
      isIn = ({ c, removed, box, leaves }) => fold?.ids?.has(c.id) && c.sent && !removed && !box && !leaves,
      folded = under.filter(isIn);
    const drawn = (entry, i) =>
      alone
        ? this.placed(t, doc, entry, (entry) => space.child(draws(entry)), wide)
        : this.placed(
            t,
            doc,
            entry,
            (entry) =>
              div()
                .pt(i && APART)
                .child(draws(entry)),
            room,
          );
    const rows = (all, from = 0) => all.map((entry, i) => drawn(entry, from + i)).filter(Boolean); // With less motion an empty one that closes is gone at once.
    const shown = folded.length
      ? [
          this.foldedLine(t, doc, seat, folded, fold),
          ...(t.motion instanceof Motion
            ? t.motion.folded(`comments-${seat}`, fold.isOpen, () => rows(folded, 1))
            : fold.isOpen
              ? rows(folded, 1)
              : []),
          ...rows(
            under.filter((entry) => !folded.includes(entry)),
            1,
          ),
        ]
      : rows(under);
    if (!shown.length) return bare();
    return v_flex()
      .relative()
      .when(Boolean(marked), fill)
      .child(row)
      .child(alone ? shown[0] : space.children(shown));
  }
  // The line a long list under a picture is once you've read all of it, which opens and closes it. It looks like the rows it stands for.
  foldedLine(t, doc, seat, entries, fold) {
    const id = `comments-fold-${seat}`,
      answered = entries.filter(({ more }) => more.some((one) => one.by)).length,
      { box, over } = lookOf(t);
    return lit(t, id, commentRow(h_flex(), BUBBLE, t.muted).bg(over), { radius: box })
      .cursor_pointer()
      .on_click((_e, cx) => {
        const isOpen = !fold.isOpen;
        this.folds.set(this.foldKey(doc, seat), { ...fold, isOpen });
        if (t.motion instanceof Motion) t.motion.fold(`comments-${seat}`, isOpen, cx);
        cx.notify();
      })
      .child(
        div()
          .flex_1()
          .min_w(0)
          .text_size(TEXT)
          .text_color(t.muted)
          .child(`${entries.length} comments, ${answered === entries.length ? "all" : answered} answered`),
      )
      .child(
        h_flex()
          .h(LINE)
          .flex_none()
          .child(foldArrow(t, `${id}-arrow`, fold.isOpen)),
      );
  }
  // What's on all of the doc, after its last part. One is written in the bar, and `starts` is for a pane whose bar may have no room for the button.
  atEnd(t, doc, width, starts = false) {
    const under = this.now.get(WHOLE) ?? [],
      room = Math.min(WIDEST, width);
    return v_flex()
      .id(`whole-${doc.key}`)
      .w(room)
      .gap(distance.next)
      .when(starts || under.length > 0, (e) => e.pt(distance.sections))
      .children(
        under
          .map((entry) => this.placed(t, doc, entry, (entry) => this.card(t, doc, entry, room), room))
          .filter(Boolean),
      )
      .when(starts && !doc.visits, (e) =>
        e.child(
          h_flex()
            .gap(distance.set)
            .child(
              textButton("comment-end", "Comment", t, () => this.open(doc, WHOLE), BUBBLE).map(
                tipOn(t, "comment-end", ON_ALL),
              ),
            )
            .children(quickMarks(t, this, doc, "end")),
        ),
      );
  }
  // What `draw` gives for `entry`, in the place that moves as one: its room opens and closes in one go, with whatever a press put in it.
  // A new box fades in there, and an empty one out. The hang leaves the box's ring whole.
  placed(t, doc, entry, draw, width) {
    const { motion } = t;
    if (!(motion instanceof Motion)) return entry.leaves ? null : draw(entry);
    const { box } = this,
      place = this.placeFor(doc, entry.c),
      isNew = (one) => one.box && box.added && !box.came;
    if (isNew(entry) || entry.more.some(isNew)) {
      box.came = true;
      this.turns(place, { comes: FIELD, goes: LINK });
    }
    const isFresh = this.isFresh(place),
      { whole = false, at: _at, ...how } = this.changes.get(place) ?? {},
      isThread = entry.more.length > 0 && !entry.removed;
    this.changes.delete(place);
    // A thread changes within its card, whose edge goes along.
    if (isFresh) motion.eases(isThread && !whole ? inCard(place) : place, motion.cx, how);
    const puts = entry.box || entry.leaves ? !isThread && motion.trades(place, FIELD, !entry.leaves) : null;
    if (entry.leaves && !puts) return null;
    const el = draw(entry);
    return motion.eased(place, puts ? puts(div()).child(el) : el, { left: RING, right: RING, width });
  }
  // How long until the box has opened, or 0.
  opensFor(motion, doc) {
    if (!doc || !this.box) return 0;
    return this.lasts(motion, this.placeFor(doc, this.box));
  }
  point(on, index, cx) {
    if (on ? this.over === index : this.over !== index) return;
    this.over = on ? index : null;
    if (!this.scrolling()) cx.notify();
  }
  // The part under the pointer. An arrow at the page's foot (main.js) is over the text, and Herdr tells the part behind it of the pointer too.
  get under() {
    return this.covered ? null : this.over;
  }
  // Whether the button is on another part than the one the pointer came to rest on.
  pointsElsewhere() {
    return this.under !== this.pointed && !this.scrolling();
  }
  square(t, id, icon, says, onClick, filled = false, thin = false, radius = lookOf(t).corner) {
    const { card } = lookOf(t);
    return (
      lit(
        t,
        id,
        div().when(filled && !thin, (e) => e.bg(card)),
        { radius },
      )
        .size(BUTTON)
        .when(thin, (e) => e.w(THIN))
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .cursor_pointer()
        .text_color(t.muted)
        .hover((s) => s.text_color(t.foreground))
        .accessibility_label(says)
        // Behind it can be a picture that opens.
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => {
          cx.stop_propagation();
          onClick(cx);
          cx.notify();
        })
        .map(tipOn(t, id, says))
        .child(svg(icon).size(thin ? THIN : ICON))
    );
  }

  // Whether `text` fits beside the box's buttons as last drawn. Counted a little wide, so they move under the words before those would wrap.
  oneLine(text) {
    return fitsBeside(text, this.beside ?? Infinity);
  }
  // The words the part had when it was commented on, once it says something else. In `room` they're cut to share a line
  // with what's at its other end, or it's null when too few of them would fit.
  was(t, { id, on }, room = null) {
    const said = saidOf({ text: on.words ?? on.text }), // Of a mark on a few words, those.
      says = (most) =>
        `On text that changed. It said “${said.length > most ? `${said.slice(0, most).replace(/\s+\S*$/, "")}…` : said}”`,
      least = Math.min(SAID_LEAST, said.length);
    let most = Math.min(SAID, said.length);
    while (room !== null && most >= least && textPx(says(most), TEXT) > room) most -= 1;
    if (most < least) return null;
    return div()
      .id(`was-${id}`)
      .min_w(0)
      .text_size(TEXT)
      .line_height(LINE_TALL)
      .text_color(t.muted)
      .when(most < said.length, (e) => e.map(tipOn(t, `was-${id}`, said)))
      .when(room !== null, (e) => e.whitespace_nowrap())
      .child(says(most));
  }
  // A comment, with what's on its thread under it.
  card(t, doc, entry, width) {
    const { c, removed, more } = entry,
      { box, over } = lookOf(t);
    if (removed) return this.gone(t, doc, c);
    const first = c.id === this.box?.id && this.onAll(doc) ? null : entry, // In the bar just now.
      last = more.findLast((one) => one.by),
      writes = more.some((one) => one.box && this.box.on.re),
      place = this.placeFor(doc, c),
      isMoving = t.motion instanceof Motion,
      trades = (name, isHere) => (isMoving ? t.motion.trades(inCard(place), name, isHere) : isHere ? (el) => el : null);
    const draws = (one) => {
      if (one.by) {
        const name = replyId(one.id, one.i),
          all = this.whole.has(name);
        return reply(t, one, width, LINES, {
          all,
          turns: () => {
            this.turns(place, { opens: !all });
            if (all) this.whole.delete(name);
            else this.whole.add(name);
          },
        });
      }
      if (one.removed) return this.gone(t, doc, one.c).mt(distance.next); // Where its words were.
      // One you go on with starts another round, so it's further from what it's under.
      if (!one.box && !one.leaves)
        return this.words(t, doc, one, width).when(one !== entry, (e) => e.mt(distance.next));
      return div()
        .p(IN_THREAD)
        .child(this.writer(t, doc, { ...one, edge: IN_THREAD + 1 }, width - 2 * IN_THREAD, true));
    };
    // The box for a new reply and the Reply that opens it are in one spot, where one fades as the other comes. One written before is edited where it is.
    const field = more.find((one) => one.leaves) ?? more.find((one) => one.box && this.box.isReply),
      puts = field && trades(FIELD, !field.leaves),
      link = last && trades(LINK, !writes && !doc.visits),
      rows = more.filter((one) => one !== field);
    const inside = v_flex()
      .children([...(first ? [first] : []), ...rows].map(draws))
      .when(Boolean(puts || link), (e) =>
        e.child(
          div()
            .relative()
            .when(Boolean(puts), (e) => e.child(puts(div()).child(draws(field))))
            .when(Boolean(link), (e) => e.child(link(div()).child(goOn(t, last, () => this.reply(doc, c.id))))),
        ),
      );
    return v_flex()
      .id(`comment-card-${c.id}`)
      .rounded(box)
      .bg(over)
      .child(isMoving ? t.motion.eased(inCard(place), inside) : inside);
  }
  words(t, doc, { c, changed }, width) {
    const sent = Boolean(c.sent),
      how = c.sent
        ? `${c.copied ? "Copied" : "Sent"} ${whenIn(c.sent)}`
        : c.was
          ? "Edited, not sent again"
          : "Not sent yet";
    const status =
      c.on.kind === "doc"
        ? spaced(how, "whole doc")
        : c.on.spot
          ? spaced(how, c.on.spot.second ? `at ${lengthOf(c.on.spot.second)}` : null)
          : how; // Else it could be on the last part, right over it.
    const inside = width - WORDS_AT - SIDE,
      ends = textPx(status, TEXT) + (sent ? ICON + distance.icon : 0) + 2 * BUTTON + 2;
    // How it stands shares a line with words that fit there. More of them run the full width, with that on a line of its
    // own under them, since a column beside them would be empty but for its first line.
    const stacked = width < STACKED || changed || !fitsBeside(c.text, inside - ends - 16),
      room = stacked ? inside : inside - ends - 16;
    const lines = c.text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(wide(line, WORDS) / room)), 0),
      long = lines > LINES + 2,
      all = this.whole.has(c.id);
    const more =
      long &&
      hung(
        textButton(
          `whole-${c.id}`,
          all ? "Show less" : "Show more",
          t,
          () => {
            this.turns(this.placeFor(doc, c), { opens: !all });
            if (all) this.whole.delete(c.id);
            else this.whole.add(c.id);
          },
          null,
          true,
        ),
      );
    // In a narrow pane Show more has a line of its own too, or it would push the buttons past the card's edge.
    const own = Boolean(more) && textPx("Show more", TEXT) + 20 - 10 + FOOT_GAP + ends > inside,
      beside = !own && more;
    const was = changed && (more ? null : this.was(t, c, inside - ends - FOOT_GAP));
    // What it says comes first, and how it stands is a detail at the end of its line, or under it.
    const stands = h_flex()
      // Below the comment, use the bubble's column too before moving Edit and Remove to the next line.
      .map((e) =>
        ends > inside
          ? e
              .min_h(LINE)
              .ml(SIDE - WORDS_AT)
              .flex_wrap()
          : e.h(LINE),
      )
      .flex_none()
      .gap(distance.next)
      .items_center()
      .text_size(TEXT)
      .text_color(t.muted)
      .child(
        h_flex()
          .gap(distance.icon)
          .items_center()
          .when(sent, (e) => e.child(svg(CHECK).size(ICON).flex_none().text_color(t.finished)))
          .child(status),
      )
      .child(
        h_flex()
          .mr(MARK_IN - SIDE)
          .flex_none()
          .child(
            this.square(
              t,
              `edit-${c.id}`,
              PENCIL,
              "Edit this comment",
              () => {
                this.turns(this.placeFor(doc, c), { goes: LINK });
                this.edit(doc, c.id);
              },
              false,
              false,
              markCorner(t),
            ),
          )
          .child(
            this.square(
              t,
              `remove-${c.id}`,
              CLOSE,
              "Remove this comment",
              () => {
                this.turns(this.placeFor(doc, c), { opens: false, whole: !c.on.re });
                this.remove(doc, c.id);
              },
              false,
              false,
              markCorner(t),
            ),
          ),
      );
    return commentRow(h_flex(), BUBBLE, sent ? t.muted : t.foreground, 0, this.pinOf(t, doc, c))
      .id(`comment-words-${c.id}`)
      .when(Boolean(c.on.spot), (e) => e.on_hover((on, cx) => this.pointsAt(on, c.id, cx))) // Its pin lights up on the picture.
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            h_flex()
              .gap(distance.groups)
              .items_start()
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .text_color(t.foreground)
                  .when(long && !all, (e) => e.max_h(LINES * LINE).overflow_hidden())
                  .child(pretty(c.text)),
              )
              .when(!stacked, (e) => e.child(stands)),
          )
          .when(changed && !was, (e) => e.child(this.was(t, c)))
          .when(own, (e) => e.child(h_flex().child(more)))
          .when(stacked, (e) =>
            e.child(
              beside || was
                ? h_flex()
                    .gap(FOOT_GAP)
                    .items_center()
                    .justify_between()
                    .child(beside || was)
                    .child(stands)
                : stands.justify_end(),
            ),
          ),
      );
  }
  // The pin a comment on a spot has on its picture, for its row: the same number, and lit together. Null for any other.
  pinOf(t, doc, { id, on, sent }) {
    if (!on.spot) return null;
    const number = this.numbers(doc, placeOf(doc, on).index).get(id) ?? null,
      look = { sent: Boolean(sent), open: this.isLit(id), number, flat: true };
    return pinFace(t, `row-pin-${id}`, look, SMALL_PIN).mx((ICON - SMALL_PIN) / 2); // In the bubble's column, over its middle.
  }
  pointsAt(on, id, cx) {
    if (on) this.points = id;
    else if (this.points === id) this.points = null;
    else return;
    cx.notify();
  }
  // Undo comes after the words and never as far as where the x was, so a double click on that can't bring the comment back.
  // Over a picture (`floats`) there was no x, so its end is as far from Undo as its start is from the icon.
  gone(t, doc, c, floats = false) {
    return commentRow(h_flex(), BUBBLE, t.dim)
      .id(`comment-removed-${c.id}`)
      .rounded(lookOf(t).box)
      .bg(lookOf(t).over)
      .child(
        h_flex()
          .h(LINE)
          .flex_1()
          .min_w(0)
          .when(!floats, (e) => e.pr(BUTTON))
          .gap(distance.icon)
          .items_center()
          .child(div().min_w(0).truncate().text_color(t.muted).child(removedWords(c.text)))
          .child(
            lowButton(
              `undo-${c.id}`,
              "Undo",
              t,
              () => {
                this.turns(this.placeFor(doc, c), { whole: !c.on.re });
                this.undo(doc, c.id);
              },
              true,
            ),
          ),
      );
  }
  // As tall as the comment it becomes while it holds one line, with its buttons at the end of that line. Any more has the
  // full width, and the buttons share the width under it, so neither leaves an empty strip beside it.
  // On the fill (`filled`) it's the page's own color, since a text box's in light is nearly the same as that fill. Over a
  // picture (`floats`) it has the color and corners of the bar there. A saved one has no card there to remove it from, so `remove` does.
  // `edge` is how far in from its thread it stands, with its line, so its words start where those do.
  // An empty one that's closing (`leaves`) is drawn as it was, with the comment it had.
  writer(
    t,
    doc,
    { changed = undefined, edge = 0, leaves = false, c = null, side = null },
    width,
    filled,
    floats = false,
    remove = null,
  ) {
    const box = leaves ? c : this.box,
      input = this.inputFor(box),
      { list } = commentsOn(doc),
      edits = list.some((c) => c.id === box.id),
      adds = edits ? "Save" : "Add";
    const inside = width - WORDS_AT - SIDE + edge,
      ends = textPx("Cancel", TEXT) + 20 + 2 + Math.max(72, textPx(adds, TEXT) + 30) - (SIDE - TUCK);
    this.beside = width < STACKED || changed ? -1 : inside - BETWEEN - ends - CARET;
    const stacked = !this.oneLine(box.text),
      half = (el) => (stacked ? el.flex_1().px(0).justify_center() : el);
    const buttons = [
      ...(remove && edits
        ? [
            half(
              textButton(
                "comment-remove",
                "Remove",
                t,
                (cx) => {
                  remove(cx);
                  this.done?.();
                },
                null,
                true,
                false,
                tuckCorner(t),
              ),
            ),
          ]
        : []),
      half(
        textButton(
          "comment-cancel",
          "Cancel",
          t,
          (cx) => {
            this.closes(doc);
            this.cancel(doc);
            this.done?.(box);
          },
          null,
          !stacked,
          false,
          tuckCorner(t),
        ),
      ),
      half(
        solidButton(
          "comment-add",
          adds,
          t,
          (cx) => {
            this.turns(this.placeFor(doc, box), { comes: LINK });
            this.add(doc);
            this.done?.();
            cx.notify();
          },
          !saysOf(box) &&
            ((cx) => {
              this.lacks = box.id;
              input.focus();
              cx.notify();
            }),
          false,
          tuckCorner(t),
        ),
      ),
    ];
    return commentRow(
      commentBox(
        h_flex().id("comment-box").relative().cursor_text(),
        t,
        this.focused || leaves,
        true,
        lookOf(t).box,
        !filled && !floats,
        floats ? t.popover : t.background,
      ),
      BUBBLE,
      t.foreground,
      1,
      floats ? null : this.pinOf(t, doc, box),
    )
      .when(edge > 0, (e) => e.pl(SIDE - edge))
      .when(this.lacks === box.id && !saysOf(box), (e) => e.border_color(t.wrong)) // As an answer's field has it.
      .on_click(() => input.focus())
      .on_size_change((_size, cx) => leaves || box !== this.box || this.grew?.(cx))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .when(Boolean(side), (e) => e.child(div().text_size(TEXT).text_color(t.muted).child(`On “${side}”`)))
          // A text box keeps this much at its right for the caret, so without it the words would wrap sooner here than once saved.
          .child(
            div()
              .relative()
              .mr(stacked ? -INPUT_END : 0)
              .child(Textarea.new(input).w_full().text_size(WORDS).text_color(t.foreground))
              // Over the whole of the box's own hint, which Herdr can't change, and the caret, which is back with the first key.
              .when(this.lacks === box.id && !saysOf(box), (e) =>
                e.child(
                  div()
                    .id("comment-lacks")
                    .absolute()
                    .inset_0()
                    .pl(distance.set)
                    .text_size(WORDS)
                    .truncate()
                    .bg(floats ? t.popover : t.background)
                    .text_color(t.foreground)
                    .child(
                      div()
                        .size_full()
                        .when(!filled && !floats, (e) => e.bg(lookOf(t).field)) // As the box itself has it.
                        .child("Write your comment first"),
                    ),
                ),
              ),
          )
          .when(changed, (e) => e.child(this.was(t, box)))
          .when(stacked, (e) =>
            e.child(
              h_flex()
                .pt(distance.next)
                .ml(TUCK - WORDS_AT + edge)
                .mr(TUCK - SIDE)
                .mb(TUCK - PAD)
                .gap(TUCK)
                .children(buttons),
            ),
          ),
      )
      .when(!stacked, (e) =>
        e.child(
          h_flex()
            .flex_none()
            .gap(distance.set)
            .self_end()
            .my(TUCK - PAD)
            .mr(TUCK - SIDE)
            .children(buttons),
        ),
      );
  }
}

// Whether a comment is one line in `room`. Past what the narrowest letters could fit it isn't worth measuring.
const fitsBeside = (text, room) =>
  !text.includes("\n") && (text.length * WORDS) / 4 <= room && textPx(text, WORDS) <= room;
