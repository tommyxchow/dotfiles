// Comments on the parts of a doc: a button in the margin beside the part the pointer is on, the box it opens under
// that part, and a card there for each comment. comment-store.js says which part each is on, and the bar under the page
// sends them (answers.js).

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Textarea, TextareaState } from "gpui-base";
import { whenIn } from "./docs.js";
import { WHOLE, anchorOf, followParts, followed, placeOf, saidOf } from "./comment-store.js";
import { caretInSight, setWords } from "./shared/caret-in-sight.js";
import {
  commentsNow,
  commentsOn,
  into,
  isBare,
  keepComments,
  received,
  rootOf,
  saysOf,
} from "./shared/doc-comments.js";
import { isSettled, keepThread, lastTo, markSeen, threadOn, threadsOn } from "./shared/doc-threads.js";
import { bodyId, isThread, lastId, under as threadUnder } from "./threads.js";
import { keyNow } from "./store.js";
import {
  BETWEEN,
  BUBBLE,
  CLOSE,
  FILLED,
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
  settledWords,
  markCorner,
  tuckCorner,
} from "./shared/comments.js";
import { hung, solidButton, textButton } from "./shared/buttons.js";
import { tipOn } from "./shared/tip.js";
import { ICON, TEXT, lookOf } from "./shared/look.js";
import { textPx, wide } from "./shared/lines.js";
import { Motion, lights, lit, more } from "./shared/motion.js";
import { keeps } from "./keeps.js";
import { pretty } from "./shared/pretty.js";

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
const CARET = 8; // Room past the last letter, so the words are never as wide as their line.
const INPUT_END = 10; // What a text box keeps free at the right of its words.
const CHECK = "mods/tc-docs/check.svg",
  OPENS = "mods/tc-docs/chevron-down.svg",
  FOLDS = "mods/tc-docs/chevron-up.svg";
const isOnAll = ({ kind, re }) => kind === "doc" && !re; // One you add to a thread there is written in the thread.
const ON_ALL = "Comment on the whole doc"; // What the box for one says while it's empty.

// One for each page. `box` is the comment being written on the doc on screen, { key, id, on, text, quote, kept, typed, fresh }: `kept` once
// it's a draft in the shared state, `typed` when it was last typed in since, and `fresh` until it was brought into view.
export class Comments {
  // `scrolling` says whether the page is on its way. Every part passes under the pointer then, and each would have the
  // page draw again twice, for a button nobody could press.
  constructor(scrolling = () => false) {
    this.scrolling = scrolling;
    this.pointed = null;
    // The one on the whole doc says so while it's empty, and Herdr can't change those words once a text box is made.
    this.inputs = {
      part: this.listened("Add a comment"),
      doc: this.listened(ON_ALL),
      thread: this.listened("Reply"),
    };
    this.box = null;
    this.focused = false;
    this.writing = false;
    this.over = null;
    this.removed = [];
    this.strokes = null; // The strokes drawn on the open one since a word was typed there, as { id, count }.
    this.whole = new Set();
    this.thread = null; // The one that's open, as { id, key, from }, where `from` is how many of its replies you had seen.
    this.settled = new Set(); // Those put away since the doc was opened, which leave a line to undo that by.
    this.seen = null;
    this.now = new Map();
    this.since = this.stands = this.grew = this.done = this.opened = undefined; // The page's own, and its answers', once they set them.
  }
  get input() {
    const { on } = this.box ?? {};
    return on?.re ? this.inputs.thread : on?.kind === "doc" ? this.inputs.doc : this.inputs.part;
  }
  blur() {
    for (const input of Object.values(this.inputs)) input.blur();
  }
  listened(placeholder) {
    const input = TextareaState.new({ placeholder });
    input.set_auto_grow(1, 8);
    const typing = () =>
      keeps.on(input, () => {
        this.keep();
        return { page: this.box?.key ?? null, box: "comment", comment: this.box, held: this.stands?.() };
      });
    input.on("change", (_e, cx) => {
      caretInSight(input, cx);
      const text = input.value(),
        box = this.box;
      if (!box || input !== this.input || text === box.text) return;
      const filled = Boolean(saysOf({ ...box, text })) !== Boolean(saysOf(box)),
        turns = this.oneLine(text) !== this.oneLine(box.text),
        drew = this.strokes;
      this.strokes = null;
      Object.assign(box, { text, typed: Date.now() });
      // The box draws its own words, so a key draws the doc again only when it changes something else: whether there's
      // anything to add, or where the buttons go.
      if (this.writing && !filled && !turns && !drew) return;
      this.writing = true;
      cx.notify();
    });
    input.on("focus", (_e, cx) => {
      caretInSight(input, cx);
      this.focused = true;
      typing();
      cx.notify();
    });
    // Going from one to the other, the one that's left can hear of it last.
    input.on("blur", (_e, cx) => {
      keeps.off(input);
      if (this.box && input !== this.input) return;
      this.focused = this.writing = false;
      this.keep();
      if (this.onAll()) cx.timer.after(EMPTIED, (cx) => this.drop(cx));
      cx.notify();
    });
    return input;
  }

  // Whether the box is for all of a doc. That one is in the bar over the page (main.js), in reach wherever they are, and never among the parts.
  onAll(doc = null) {
    return Boolean(this.box) && (!doc || this.box.key === doc.key) && isOnAll(this.box.on);
  }
  // It takes the bar's place, so one left with nothing in it goes, once it's clear that the press wasn't on the box itself.
  // Another window in front takes the keyboard too, and the box is still there after that.
  drop(cx) {
    if (!this.onAll() || this.focused || saysOf(this.box)) return;
    if (globalThis.window?.is_window_active?.() === false) {
      cx.timer.after(EMPTIED, (cx) => this.drop(cx));
      return;
    }
    this.box = null;
    cx.notify();
  }

  // ---- keeping them

  // Every mod draws again when shared state changes, so what's typed is kept once the typing rests.
  keep(rested = 0) {
    const { box } = this,
      isNew = Boolean(box) && !box.kept && isBare(box); // A stroke isn't typed, and it's kept as its box is left.
    if (!box || (box.typed ? Date.now() - box.typed < rested : rested || !isNew)) return;
    box.key = keyNow(box.key);
    box.typed = 0;
    const { list, drafts } = commentsNow(box),
      others = without(drafts, box.id);
    box.kept = Boolean(saysOf(box)) || (isBare(box) && !list.some((c) => c.id === box.id)); // One emptied has nothing to keep, but what you drew.
    if (box.kept || others.length < drafts.length)
      keepComments(box, {
        drafts: box.kept
          ? [...others, { id: box.id, on: box.on, text: box.text, ...(box.quote && { quote: box.quote }) }]
          : others,
      });
  }
  // The box follows its draft, which another page showing the doc can have written, added or dropped. A page takes one
  // that's waiting only as it opens the doc, since later on it's being written in another. Says whether anything changed.
  ready(doc) {
    if (this.box) this.box.key = keyNow(this.box.key);
    const opens = !this.seen;
    if (this.seen !== doc) {
      // Just opened, or saved again.
      this.seen = doc;
      followParts(doc);
      if (this.box?.key === doc.key) this.box = followed(doc, this.box);
    }
    const { drafts } = commentsOn(doc),
      { box } = this,
      own = box && drafts.find((d) => d.id === box.id);
    if (box && isUntouched(box) && !own) {
      // Another page can have saved the comment since it was opened here, or moved its area.
      const saved = commentsOn(doc).list.find((c) => c.id === box.id),
        where = (c) => String([c?.on.spot?.area, c?.on.spot?.ink]),
        moved = where(saved) !== where(box);
      if (!saved || (saved.text === box.text && !moved)) return false;
      if (moved) box.on = saved.on;
      box.text = saved.text;
      setWords(this.input, saved.text);
      return true;
    }
    if (box && (box.typed || (own ? own.text === box.text : !box.kept))) return false;
    const next = own ?? (opens ? drafts.findLast((d) => !isOnAll(d.on) && !d.shut && !isBare(d)) : null); // One on the whole doc would take the bar's place, so it waits at the end.
    if (!next && !box) return false;
    this.box = next ? { ...next, key: doc.key, kept: true, typed: 0 } : null;
    if (next) setWords(this.input, next.text);
    return true;
  }
  tick(doc) {
    this.keep(IDLE);
    return this.ready(doc);
  }
  // Closes the box and keeps what's in it as a draft, which waits under its part with the comments not sent yet.
  // `closed` is by your own hand, and then it goes with a Send from the Inbox too, where one still being written stays.
  shut(closed = false) {
    this.keep();
    const { box } = this;
    if (closed && box) markShut(box, box.id, true);
    this.box = null;
    this.focused = this.writing = false;
  }
  // The doc is going off the screen.
  leave() {
    this.shut();
    this.foldThread();
    this.settled.clear();
    this.over = null;
    this.removed = [];
    this.seen = null;
  }

  start(doc, box) {
    this.settle(doc);
    this.box = { key: doc.key, kept: false, typed: 0, fresh: true, ...box };
    // What it said as it was closed can be on its way, so that's what an older version of it gives way to.
    const { list, drafts } = commentsNow(doc),
      closed = drafts.find((d) => d.id === box.id && d.shut);
    if (closed && list.some((c) => c.id === box.id)) keepComments(doc, { list: into(list, closed) });
    markShut(doc, box.id, false);
    setWords(this.input, box.text);
    this.goOn();
  }
  // The one typed in as Docs was reloaded goes on, an empty one too.
  typeOn(doc, typed) {
    this.ready(doc);
    const { comment } = typed.was;
    if (!comment) return keeps.give(typed);
    if (this.box?.id !== comment.id) this.box = followed(doc, { ...comment, key: doc.key });
    this.writing = true;
    this.focused = keeps.has(typed); // Out of view, it's drawn only with the keyboard in it.
    keeps.give(
      typed,
      this.input,
      (words) => {
        if (this.box && words !== this.box.text) Object.assign(this.box, { text: words, typed: Date.now() });
      },
      () => {
        this.focused = this.writing = false;
        this.keep();
      },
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
      Object.assign(this.box, { text: words, typed: Date.now() });
      input.set_value(words);
      input.set_selected_range(caret);
      this.strokes = strokes;
    };
  }
  // Gives the box the keyboard, after the last word in it.
  goOn() {
    const end = this.box.text.length;
    this.input.set_selected_range({ start: end, end });
    this.input.focus();
  }
  open(doc, index) {
    if (doc.visits) return; // Only here to be read, and no list would say that words wait on it.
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
    Object.assign(box, { text: `${box.text.trimEnd()}\n${quote}`, typed: Date.now(), fresh: true });
    setWords(this.input, box.text);
    this.goOn();
  }
  edit(doc, id) {
    const comment = this.all(doc).find((c) => c.id === id) ?? commentsOn(doc).drafts.find((d) => d.id === id);
    if (comment)
      this.start(doc, {
        id,
        on: comment.on,
        text: comment.text,
        kept: commentsOn(doc).drafts.some((d) => d.id === id),
      });
  }

  // Closes the box and puts what's in it among the doc's comments, or lets it go when it's empty.
  settle(doc) {
    const { box } = this;
    if (!box) return;
    const { list, drafts } = commentsNow(doc);
    if (isBare(box) && !list.some((c) => c.id === box.id)) {
      this.shut(); // Nothing to add yet, and what you drew stays.
      return;
    }
    this.box = null;
    this.writing = false;
    if (isUntouched(box)) return;
    const own = drafts.find((d) => d.id === box.id);
    if (box.kept && !own && !box.typed) return; // Another page has added or dropped it.
    const next = into(list, own && !box.typed ? own : box);
    if (own || next !== list) keepComments(doc, { list: next, drafts: without(drafts, box.id) });
  }
  add(doc) {
    this.settle(doc);
    this.blur();
  }
  // A press on Cancel closes the room of a new one. Escape is a key, so that's at once.
  closes(t, doc, cx) {
    const { box } = this;
    if (!box?.added || saysOf(box) || !(t.motion instanceof Motion)) return;
    this.left = { id: this.boxId(), key: doc.key, index: placeOf(doc, box.on).index };
    t.motion.fold(this.left.id, false, cx);
  }
  // The words of a new one can be brought back, and one that was being edited is as it was.
  cancel(doc) {
    const { box } = this,
      { list, drafts } = commentsNow(doc);
    this.box = null;
    this.blur();
    if (!box) return;
    if (saysOf(box) && !list.some((c) => c.id === box.id))
      this.removed.push({ comment: { id: box.id, on: box.on, text: box.text.trim() }, before: list.map((c) => c.id) });
    if (drafts.some((d) => d.id === box.id)) keepComments(doc, { drafts: without(drafts, box.id) });
  }
  // It stays here until Undo or the doc is left, so a restart or another page never brings it back. What you added to its thread goes and
  // comes back with it. What a session said there is kept a while (doc-threads.js), with what it says meanwhile.
  remove(doc, id) {
    const { list, drafts } = commentsNow(doc),
      all = this.all(doc),
      comment = all.find((c) => c.id === id);
    if (!comment) return;
    const along = all.filter((c) => c.id !== id && rootOf(all, c) === id),
      stays = (c) => c.id !== id && !along.some((one) => one.id === c.id);
    if (this.box?.id === id || this.boxIn(doc, id)) this.box = null; // An empty one too. What it said goes with the comment.
    this.removed.push({ comment, along, before: all.slice(0, all.indexOf(comment)).map((c) => c.id) });
    keepComments(doc, { list: list.filter(stays), drafts: drafts.filter(stays) });
    // Kept also with nothing said on it yet, since its session can be about to: older words of it can be on their way still.
    keepThread(doc, id, { gone: Date.now(), to: lastTo([comment, ...along]) });
    if (this.thread?.id === id) this.thread = null;
  }
  undo(doc, id) {
    const back = this.removed.find((r) => r.comment.id === id);
    if (!back) return;
    this.removed = this.removed.filter((r) => r !== back);
    const { list, gone } = commentsNow(doc),
      along = back.along ?? [],
      ids = [id, ...along.map((c) => c.id)];
    keepComments(doc, {
      list: along.reduce(
        (all, c) => (all.some(({ id }) => id === c.id) ? all : [...all, received(c, gone)]),
        list.some((c) => c.id === id) ? list : putBack(list, received(back.comment, gone), back.before), // Another page can have saved it again.
      ),
      gone: gone.filter((c) => !ids.includes(c.id)),
    });
  }

  // ---- threads

  // Opens one, which is what marks its replies as seen, and closes the one that was open.
  openThread(doc, id, cx = null, t = null) {
    if (this.thread?.id === id) return;
    this.foldThread(cx, t);
    this.settled.delete(id);
    this.thread = { id, key: doc.key, from: threadOn(doc, id).seen };
    markSeen(doc, id);
    if (t?.motion instanceof Motion) t.motion.swap(lastId(id), bodyId(id), cx);
  }
  // What you were writing on it waits there as a draft. What was said while it was open was in sight. `t` has the page's motion, and with no `cx`,
  // as for a key, it's at once.
  foldThread(cx = null, t = null) {
    if (!this.thread) return;
    const { id, key } = this.thread;
    this.thread = null;
    if (this.boxIn({ key: keyNow(key) }, id)) this.shut(true);
    markSeen({ key: keyNow(key) }, id);
    if (t?.motion instanceof Motion) t.motion.swap(bodyId(id), lastId(id), cx);
  }
  // Whether the box adds to the thread `id`.
  boxIn(doc, id) {
    return Boolean(this.box?.on.re) && rootOf(commentsOn(doc).list, this.box) === id;
  }
  // Whether the box is part of a thread: something to add to one, or the comment of the one that's open.
  inThread(doc) {
    return Boolean(this.box) && (Boolean(this.box.on.re) || this.box.id === this.threadOpen(doc));
  }
  // The one that Escape folds.
  threadOpen(doc) {
    return this.thread && keyNow(this.thread.key) === doc?.key ? this.thread.id : null;
  }
  // The part its thread is on, or null with none open.
  threadAt(doc) {
    const first = this.threadOpen(doc) && this.all(doc).find((c) => c.id === this.thread.id);
    return first ? placeOf(doc, first.on).index : null;
  }
  reply(doc, id) {
    const first = this.all(doc).find((c) => c.id === id);
    if (!first || doc.visits) return;
    this.openThread(doc, id);
    if (this.boxIn(doc, id)) return this.goOn();
    const { spot: _spot, ...on } = first.on;
    this.start(doc, { id: commentId(), on: { ...on, re: id }, text: "" });
  }
  // Puts one away, or takes it out again. It's kept either way, and the list of the doc's threads has it.
  settleThread(doc, id, t = null, settles = !threadOn(doc, id).settled) {
    if (settles) {
      this.foldThread(null, t);
      this.settled.add(id);
    } else this.settled.delete(id);
    keepThread(doc, id, { settled: settles ? Date.now() : null, seen: threadOn(doc, id).replies.length });
  }

  // Every comment as it reads now, with what's in this page's box and in the others'.
  all(doc) {
    const { list, drafts } = commentsOn(doc),
      box = this.box?.key === doc.key ? this.box : null;
    return [...without(drafts, box?.id), ...(box && !isUntouched(box) ? [box] : [])].reduce(into, list);
  }
  // The same as they show: one on its way looks sent from the press (answers.js gives `since`).
  asShown(doc) {
    return this.all(doc).map((c) => {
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
  // The pins on a picture (pins.js), an empty one that was just put there too.
  pinsOn(doc, index) {
    const { src } = doc.blocks[index],
      { box } = this,
      all = this.asShown(doc),
      open = box?.key === doc.key && box.on.spot && !all.some((c) => c.id === box.id) ? [box] : [];
    const bare = commentsOn(doc).drafts.filter((d) => isBare(d) && ![...all, ...open].some((c) => c.id === d.id));
    return [...all, ...bare, ...open].filter(({ on }) => {
      const at = placeOf(doc, on);
      return on.spot && at.index === index && (!at.changed || on.spot.src === src);
    });
  }
  // A new comment on one spot or area of the picture at `index`. What's in the open box is kept, and an empty one just goes.
  pin(doc, index, spot) {
    if (doc.visits) return;
    this.start(doc, { id: commentId(), on: { ...anchorOf(doc, index), spot }, text: "" });
  }
  // The area a comment is on was moved or resized, or has another stroke. It can be in the box, among the comments, or both.
  reshape(doc, id, spot) {
    const { list, drafts } = commentsNow(doc),
      moved = (c) => (c.id === id && c.on.spot?.area ? { ...c, on: { ...c.on, spot: { ...c.on.spot, ...spot } } } : c),
      went = (c) => c.sent || this.since?.(doc, c); // It stays where the session has it, until its new words are kept.
    if (this.box?.id === id) this.box = moved(this.box);
    if ([...list, ...drafts].some((c) => c.id === id))
      keepComments(doc, { list: list.map((c) => (went(c) ? c : moved(c))), drafts: drafts.map(moved) });
  }
  // The ones that haven't gone. Send takes the one being written too.
  waiting(doc) {
    return this.asShown(doc).filter((c) => !c.sent);
  }
  take(doc) {
    this.settle(doc);
    const { list, drafts } = commentsNow(doc);
    if (drafts.length) keepComments(doc, { list: drafts.reduce(into, list), drafts: drafts.filter(isBare) });
    return this.waiting(doc);
  }
  // ---- drawing

  // What goes under each part, by its index, looked up once a draw. What you added to a thread is in the entry of its first comment.
  look(doc, thin = false) {
    this.thin = thin;
    this.pointed = this.scrolling() ? null : this.over;
    const now = new Map(),
      put = (on, entry) => {
        const { index, changed } = placeOf(doc, on);
        now.set(index, [...(now.get(index) ?? []), { ...entry, changed }]);
      };
    const list = this.asShown(doc),
      box = this.box?.key === doc.key ? this.box : null,
      gone = new Set(this.removed.map((r) => r.comment.id));
    const all = this.removed
      .filter((r) => !list.some((c) => c.id === r.comment.id))
      .reduce((some, r) => putBack(some, r.comment, r.before), list);
    // A box that a reload brought back, or another page's, opens the thread it's in.
    const of = box?.on.re && rootOf(all, box);
    if (of && this.thread?.id !== of && all.some((c) => c.id === of))
      this.thread = { id: of, key: doc.key, from: threadOn(doc, of).seen };
    const above = this.onAll(doc) ? box.id : null, // In the bar.
      isGone = (c) => gone.has(c.id) && !list.includes(c),
      extra = new Map();
    // One that's there isn't drawn under one removed here, which is only a line to undo that by.
    const there = gone.size ? all.filter((c) => !isGone(c)) : all,
      rootAt = (c) => rootOf(isGone(c) ? all : there, c);
    const drawn = box && !above && !all.some((c) => c.id === box.id) ? [...all, { id: box.id, on: box.on }] : all;
    for (const c of drawn) {
      const root = rootAt(c);
      if (root !== c.id)
        extra.set(root, [...(extra.get(root) ?? []), c.id === box?.id ? { c, box: true } : { c, removed: isGone(c) }]);
    }
    for (const c of drawn) {
      if (rootAt(c) !== c.id) continue;
      const more = extra.get(c.id) ?? [],
        thread = threadOn(doc, c.id),
        boxed = c.id === box?.id;
      // One being reworded keeps its thread under it, since that's what the new words answer.
      if (boxed && !more.length && !thread.replies.length) {
        if (c.id !== above) put(c.on, { box: true });
        continue;
      }
      const open = this.thread?.id === c.id;
      const settled = isSettled(thread, [c, ...more.filter((one) => !one.removed).map((one) => one.c)]);
      if (settled && !open && !this.settled.has(c.id) && !isGone(c)) continue; // In the list of them all (threads-list.js).
      put(c.on, {
        c,
        removed: isGone(c),
        more,
        thread,
        open,
        settled,
        box: boxed && c.id !== above,
        from: this.thread?.id === c.id ? this.thread.from : thread.seen,
      });
    }
    this.now = now;
  }
  // Changes whenever a card or the box comes, goes or changes height, and not as someone types.
  shape(doc) {
    const { list, drafts } = commentsOn(doc);
    return list.length || drafts.length || this.box || this.removed.length
      ? [...list, ...without(drafts, this.box?.id)]
          .map((c) => c.id + c.text.length + Boolean(c.sent || this.since?.(doc, c)))
          .concat(
            Object.entries(threadsOn(doc)).map(([id, { replies, settled }]) => id + replies.length + Boolean(settled)),
            this.thread?.id,
            ...this.settled,
            this.box?.id,
            this.removed.map((r) => r.comment.id),
            ...this.whole,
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
      this.now.get(index)?.some((entry) => entry.box) || (this.pointed === seat && t.motion?.has(`comment-${index}`)),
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
      writes = under?.some((entry) => entry.box),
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
    // Room a box left behind closes. One that said something leaves a line to undo that in its place.
    const { left: gone } = this,
      closing =
        (group ? group.all.includes(gone?.index) : gone?.index === index) &&
        gone.key === doc.key &&
        t.motion?.folds.has(gone.id)
          ? t.motion.folded(gone.id, false, () => [])
          : [];
    if (!under)
      return closing.length
        ? v_flex().relative().child(row).children(closing)
        : div().relative().when(Boolean(marked), fill).child(row);
    const room = Math.min(WIDEST, width - 2 * inset) - indent; // Every one ends at the same edge, set in or not.
    const wide = room + inset + indent,
      alone = under.length === 1 && writes,
      whole = (el) => (alone ? this.coming(t, el, wide) : el);
    return v_flex()
      .relative()
      .when(Boolean(marked), fill)
      .child(row)
      .child(
        whole(
          v_flex()
            .w(room + inset + indent)
            .pl(inset + indent)
            .pt(inset ? UNDER.head : Math.max(2, UNDER.head - bottom))
            .pb(inset ? 4 : UNDER.foot)
            .gap(APART)
            .children(
              under.map((entry) => {
                const named = (el) => (group ? v_flex().gap(4).child(group.label(entry)).child(el) : el);
                return entry.box && !entry.c
                  ? ((el) => (alone ? el : this.coming(t, el, room, APART)))(
                      named(this.writer(t, doc, entry, room, tint)),
                    )
                  : named(this.card(t, doc, entry, room));
              }),
            ),
        ),
      )
      .children(closing);
  }
  // What's on all of the doc, after its last part. One is written in the bar, and `starts` is for a pane whose bar may have no room for the button.
  atEnd(t, doc, width, starts = false) {
    const under = this.now.get(WHOLE) ?? [],
      room = Math.min(WIDEST, width);
    return v_flex()
      .id(`whole-${doc.key}`)
      .w(room)
      .gap(8)
      .when(starts || under.length > 0, (e) => e.pt(28))
      .children(
        under.map((entry) =>
          entry.box && !entry.c ? this.writer(t, doc, entry, room, false) : this.card(t, doc, entry, room),
        ),
      )
      .when(starts && !doc.visits, (e) =>
        e.child(
          h_flex().child(
            textButton("comment-end", "Comment", t, () => this.open(doc, WHOLE), BUBBLE).map(
              tipOn(t, "comment-end", ON_ALL),
            ),
          ),
        ),
      );
  }
  // A box for a new comment rises in under its part. One that opens over a comment is there at once, in its place.
  // The room for it opens with it, and `hang` leaves the box's ring whole. `space` is what's between it and a comment over it.
  coming(t, el, width, space = 0) {
    const { added } = this.box,
      id = this.boxId();
    if (!added || !(t.motion instanceof Motion)) return el;
    if (!this.box.came) {
      this.box.came = true;
      t.motion.fold(id, true, t.motion.cx);
    }
    return div()
      .w_full()
      .mt(-space)
      .children(t.motion.folded(id, true, () => [el], space, { left: RING, right: RING, width }));
  }
  boxId(box = this.box) {
    return `box-${box?.id}`;
  }
  point(on, index, cx) {
    if (on ? this.over === index : this.over !== index) return;
    this.over = on ? index : null;
    if (!this.scrolling()) cx.notify();
  }
  // Whether the button is on another part than the one the pointer came to rest on.
  pointsElsewhere() {
    return this.over !== this.pointed && !this.scrolling();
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
    const said = saidOf(on),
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
      .line_height("20px")
      .text_color(t.muted)
      .when(most < said.length, (e) => e.map(tipOn(t, `was-${id}`, said)))
      .when(room !== null, (e) => e.whitespace_nowrap())
      .child(says(most));
  }
  // A comment with its thread under it, or the line one leaves where it was.
  card(t, doc, entry, width) {
    const { c, open, removed, settled } = entry,
      { box, over } = lookOf(t);
    if (removed) return this.gone(t, doc, c);
    if (settled && !open) return this.away(t, doc, c);
    const has = isThread(entry),
      turns = (cx) => {
        if (open) this.foldThread(cx, t);
        else {
          this.openThread(doc, c.id, cx, t);
          this.opened?.(cx);
        }
        cx.notify();
      };
    return v_flex()
      .id(`comment-card-${c.id}`)
      .rounded(box)
      .bg(over)
      .when(has && !open, (e) => e.map(lights(t, `comment-card-${c.id}`, { radius: box, ...more(t) })))
      .child(
        entry.box
          ? this.writer(t, doc, entry, width, true)
          : this.words(t, doc, entry, width, has ? { open, turns } : null).when(has, (e) =>
              e.cursor_pointer().on_click((_e, cx) => turns(cx)),
            ),
      )
      .when(has, (e) =>
        e.children(
          threadUnder(t, entry, {
            onOpen: turns,
            onReply: () => this.reply(doc, c.id),
            onSettle: () => this.settleThread(doc, c.id, t, !settled),
            mine: (one) => (one.removed ? this.gone(t, doc, one.c) : this.words(t, doc, one, width)),
            writer: (one, edge) => this.writer(t, doc, { ...one, edge: edge + 1 }, width - 2 * edge, true),
            reads: doc.visits,
            thin: width < STACKED,
          }),
        ),
      );
  }
  // Your words and how they stand. `thread` is for the first of a thread, { open, turns }, with the button that opens it or folds it.
  words(t, doc, { c, changed }, width, thread = null) {
    const sent = Boolean(c.sent),
      how = c.sent
        ? `${c.copied ? "Copied" : "Sent"} ${whenIn(c.sent)}`
        : c.was
          ? "Edited, not sent again"
          : "Not sent yet";
    const status =
      c.on.kind === "doc" ? `${how} · whole doc` : c.on.spot ? `${how} · ${c.on.spot.area ? "area" : "pinned"}` : how; // Else it could be on the last part, right over it.
    const inside = width - WORDS_AT - SIDE,
      ends = textPx(status, TEXT) + (sent ? ICON + 5 : 0) + (thread ? 3 : 2) * BUTTON + 2;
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
      .h(LINE)
      .flex_none()
      .gap(8)
      .items_center()
      .text_size(TEXT)
      .text_color(t.muted)
      .child(
        h_flex()
          .gap(5)
          .items_center()
          .when(sent, (e) => e.child(svg(CHECK).size(ICON).flex_none().text_color(t.finished)))
          .child(status),
      )
      .child(
        h_flex()
          .mr(MARK_IN - SIDE)
          .flex_none()
          .when(Boolean(thread), (e) =>
            e.child(
              this.square(
                t,
                `thread-${c.id}`,
                thread.open ? FOLDS : OPENS,
                thread.open ? "Fold the thread" : "Open the thread",
                thread.turns,
                false,
                false,
                markCorner(t),
              ),
            ),
          )
          .child(
            this.square(
              t,
              `edit-${c.id}`,
              PENCIL,
              "Edit this comment",
              () => this.edit(doc, c.id),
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
              () => this.remove(doc, c.id),
              false,
              false,
              markCorner(t),
            ),
          ),
      );
    return commentRow(h_flex(), sent ? BUBBLE : FILLED, sent ? t.muted : t.foreground)
      .id(`comment-words-${c.id}`)
      .when(Boolean(c.on.spot), (e) =>
        e.on_hover((on, cx) => {
          if (on) this.points = c.id;
          else if (this.points === c.id) this.points = null;
          cx.notify();
        }),
      ) // Its pin lights up on the picture.
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            h_flex()
              .gap(16)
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
  // Undo comes after the words and never as far as where the x was, so a double click on that can't bring the comment back.
  // Over a picture (`floats`) there was no x, so its end is as far from Undo as its start is from the icon.
  gone(t, doc, c, floats = false) {
    return this.trace(
      t,
      `comment-removed-${c.id}`,
      removedWords(c.text),
      ["undo", "Undo", () => this.undo(doc, c.id)],
      {
        id: c.id,
        floats,
      },
    );
  }
  // What a settled one leaves in its place until the doc is left, so the way back is right where the press was.
  away(t, doc, c) {
    return this.trace(
      t,
      `comment-settled-${c.id}`,
      settledWords(c.text),
      ["reopen", "Reopen", () => this.settleThread(doc, c.id, t, false)],
      { id: c.id },
    );
  }
  trace(t, name, says, [act, label, does], { id, floats = false }) {
    return commentRow(h_flex(), BUBBLE, t.dim)
      .id(name)
      .rounded(lookOf(t).box)
      .bg(lookOf(t).over)
      .child(
        h_flex()
          .h(LINE)
          .flex_1()
          .min_w(0)
          .when(!floats, (e) => e.pr(BUTTON))
          .gap(6)
          .items_center()
          .child(div().min_w(0).truncate().text_color(t.muted).child(says))
          .child(textButton(`${act}-${id}`, label, t, does, null, true).h(24)),
      );
  }
  // As tall as the comment it becomes while it holds one line, with its buttons at the end of that line. Any more has the
  // full width, and the buttons share the width under it, so neither leaves an empty strip beside it.
  // On the fill (`filled`) it's the page's own color, since a text box's in light is nearly the same as that fill. Over a
  // picture (`floats`) it has the color and corners of the bar there. A saved one has no card there to remove it from, so `remove` does.
  // `edge` is how far in from its card it stands, with its line, so its words start where the card's do.
  writer(t, doc, { changed = undefined, edge = 0 }, width, filled, floats = false, remove = null) {
    const { box } = this,
      edits = commentsOn(doc).list.some((c) => c.id === box.id),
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
            this.closes(t, doc, cx);
            this.cancel(doc);
            this.done?.();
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
            this.add(doc);
            this.done?.();
            cx.notify();
          },
          !saysOf(box),
          false,
          tuckCorner(t),
        ),
      ),
    ];
    return commentRow(
      commentBox(
        h_flex().id("comment-box").relative().cursor_text(),
        t,
        this.focused,
        true,
        lookOf(t).box,
        !filled && !floats,
        floats ? t.popover : t.background,
      ),
      FILLED,
      t.foreground,
      1,
    )
      .pl(SIDE - edge)
      .on_click(() => this.input.focus())
      .on_size_change((_size, cx) => this.grew?.(cx))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          // A text box keeps this much at its right for the caret, so without it the words would wrap sooner here than once saved.
          .child(
            div()
              .mr(stacked ? -INPUT_END : 0)
              .child(Textarea.new(this.input).w_full().text_size(WORDS).text_color(t.foreground)),
          )
          .when(changed, (e) => e.child(this.was(t, box)))
          .when(stacked, (e) =>
            e.child(
              h_flex()
                .pt(8)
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
            .gap(2)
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
// Opened and not typed in yet, so what it says may be old. One that's been emptied has no draft either.
const isUntouched = (box) => !box.typed && !box.kept && Boolean(box.text.trim());
// Says of a draft whether its box was closed by hand.
function markShut(doc, id, shut) {
  const { drafts } = commentsNow(doc);
  if (drafts.some((d) => d.id === id && Boolean(d.shut) !== shut))
    keepComments(doc, { drafts: drafts.map((d) => (d.id === id ? { ...d, shut } : d)) });
}
const without = (list, id) => list.filter((c) => c.id !== id);
// `list` with a removed comment back in it, right after the last of those that were ahead of it.
function putBack(list, comment, before) {
  const at = list.reduce((at, c, i) => (before.includes(c.id) ? i + 1 : at), 0);
  return [...list.slice(0, at), comment, ...list.slice(at)];
}
