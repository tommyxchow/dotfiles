// The box under an open question's choices, for an answer in your own words or a note on the one you picked, in the Inbox, on
// Home's cards and on a question's own page. Each of those has one, since one question is open at a time there. Its words are the
// note the question's answer is kept with, which is also what the box in its doc has, so a draft started in any goes on in the others.
//
// What's sent has to be what's on screen. So the box has either what is kept, or words typed since, and those count as
// the answer from the first key (`draft` in answering.js), and are kept before anything else is done with it.
//
// A box and its words are one thing. Whatever sends or drops them takes them out and closes the box in that same step (`close`, by one-box.js),
// before anything waits or draws. Herdr gives a key to whatever had the keyboard as the window was last drawn, so one can still come for the old
// box after that: it's another box by then, and what comes for the old one is heard by nobody. Where nobody pressed anything, as when HQ closes and its
// questions go, that key is yours all the same, so there the old one is still heard (`Leftover`).
//
// `answering` keeps the answers: the sidebar's own (tc-side/answering.js), or Docs' go-between, which hands them to that
// (tc-docs/home-words.js). What's typed along with a request's buttons is kept by shared/request-words.js.

import { panelKeys } from "./motion.js";
import { div, svg } from "gpui-kit";
import { Textarea, TextareaState, h_flex } from "gpui-base";
import { caretInSight, setWords } from "./caret-in-sight.js";
import { eachOver, typedOver } from "./doc-answers.js";
import { focusRing } from "./field.js";
import { sendArrow } from "./buttons.js";
import { NOTE, OWN, PICK_FIRST, WRITE_FIRST } from "./choice-row.js";
import { ICON, ROW, TEXT, lookOf, nested } from "./look.js";
import { alive } from "./keep-typing.js";
import { joinBoxes, standAside } from "./one-box.js";
import { isDue, typesOn } from "./typing-rest.js";
import { goesAlong, heard, sets } from "./word-net.js";

const ROWS = 8;
// Every mod draws again when shared state changes, so words are kept once the typing rests, as in a doc.
export const REST_MS = 500;
// Whether a question opens in place. One with a doc and no choices that can be read is answered there, beside what it asks.
export const opens = (ask) => ask.options.length > 0 || !ask.path;

// What was last kept of the words a reload found in a box, by `was` of keep-typing.js, with `note` what's kept now. Herdr can stop a save on a busy
// computer, right before it or right after, so a try only counts once what it would have made is there.
export const lastKept = (was, note) => was.tried?.findLast(({ as }) => as === note)?.words ?? was.words;

// A page can draw your box before it has the words you typed meanwhile in the box that stood in for it (`stand`), and you type on in it. Then those get your
// box's in front of them, as it is and with its caret, and each line that's in none of what's `known` goes under it. Always whole ones: adding only
// the new letters split words that weren't finished. So a word can be there twice, where you see it.
export function goesUnder(stand, input, known) {
  const yours = input.value(),
    caret = input.selected_range(),
    [began] = known,
    added = notIn(
      known.reduce((lines, words) => notIn(lines, linesOf(words)), linesOf(stand.value())),
      notIn(linesOf(yours), linesOf(began)),
    );
  setWords(stand, [yours, ...added].join("\n"));
  stand.set_selected_range(caret);
}
// Before `back` gives its words to their real box: puts both together in the stand-in, and in `back.was` what's kept of that. `box` is the real one if the keyboard
// is in it, with `had`, what was last kept of it, and `tried`. `kept` is what's kept now. Nothing is saved here:
// Herdr can stop a save, and then what you type next is taken for somebody else's.
export function joins({ was, input: stand }, kept, { box, had, tried }) {
  const stood = lastKept(was, kept),
    hasOwn = Boolean(box) && (box.value() !== had || (had === kept && had !== stood));
  let words = stood;
  if (hasOwn) {
    goesUnder(stand, box, [was.began ?? stood, had]);
    if (kept !== stood) words = had; // Else all that's kept is in there.
  } else if (stand.value() === kept) words = kept; // Whoever kept it.
  else if (stand.value() === stood) setsAll(stand, (words = kept)); // It went, or was changed elsewhere, meanwhile.
  Object.assign(was, { words, began: words, tried: hasOwn && words !== stood ? tried : null });
}
// With the caret at the end, to go on there: where it was means nothing in other words.
export function setsAll(input, words) {
  setWords(input, words);
  input.set_selected_range({ start: words.length, end: words.length });
}
const linesOf = (text) =>
  text
    .split("\n")
    .map((line) => line.trimEnd())
    .filter(Boolean);
// One that's there twice and once in `others` stays once.
function notIn(lines, others) {
  const left = [...others];
  return lines.filter((line) => {
    const at = left.indexOf(line);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
}

// Words whose box has gone though nobody pressed anything: its question went, or after a reload it was never back. Herdr gives a key to whatever had the
// keyboard as the window was last drawn, so more can come. All of it is kept as that box would have, until a press sends or drops them.
class Leftover {
  // `input` is the box they were in, `had` is what was kept of them, `names` what every panel knows their question by (one-box.js), and `take(words, had, { over, tries })` keeps them, with
  // what they make with what's kept by now from `over(kept, had, words)`. `tries` has the saves before, for whoever goes on with them.
  constructor({ input, had, words = had, names, take, redraw, tries = [] }) {
    this.input = input;
    this.had = had;
    this.words = words;
    this.names = names;
    this.take = take;
    this.redraw = redraw;
    this.tries = tries;
    this.over = eachOver(tries);
    this.isOver = false;
    this.isSaving = false; // Still so after a save that was stopped, which can have got through: then `had` isn't what's kept.
    this.due = null; // The last letter, while another try is to come if this one is stopped.
  }
  hears(words, cx) {
    if (this.isOver) return;
    this.words = words;
    this.redraw(cx);
    const letter = (this.due = {});
    surely(
      cx,
      () => this.isOver || this.keep(),
      () => {
        if (this.due === letter) this.due = null;
      },
    );
  }
  get isKept() {
    const { words, had } = this,
      bare = (one) => one.replace(/\n+$/, ""); // An Enter that came too late adds no line. A space is one of the text.
    return !this.isSaving && (bare(words) === bare(had) || (!words.trim() && !had.trim()));
  }
  keep() {
    if (this.isKept) return;
    const { words, had } = this;
    this.isSaving = true;
    this.take(words, had, this);
    this.isSaving = false;
    this.had = words;
  }
  // What it has by now, where nobody told of it.
  takesIn(words) {
    if (this.isOver) return;
    this.words = words;
    this.keep();
  }
  // As Herdr closes (`keepBoxes` in one-box.js).
  keepsNow() {
    if (!this.isOver) this.keep();
  }
  // They go along with the press, and nothing after it does. There's no box here to draw again, so it says there was none.
  isFor(names) {
    return this.names.some((name) => names.includes(name));
  }
  closeFor(names) {
    if (this.isOver || !this.isFor(names)) return false;
    // First: with that stopped the press has stopped too, and the next try still keeps them. With no try due any more, because this copy is an old one or
    // they all were stopped, what's kept can have changed since, and these words would come back into it.
    if (this.due && alive(this.input)) this.keep();
    this.isOver = true;
    return false;
  }
}
// Keeps what the stand-in of keep-typing.js takes, each letter at once and where its real box would have it: with a long wait for that one, or none ever, Herdr can
// close first. There's no copy of it that could come back later. `left` is what that file knows of it, `note` what's kept now, and the rest is as for `Leftover`.
// Where the words can only be written down (`left.was.down`), `had` is what's there of them, and `left.was` stays as it was.
export class Standing extends Leftover {
  constructor(left, { names, note = "", take, had = lastKept(left.was, note) }) {
    left.was.tried ??= []; // With the words, so whoever starts this again knows what got through.
    left.was.began ??= had; // What it had before any letter of the stand-in's (`joins`).
    super({
      input: left.input,
      had,
      words: left.had.words,
      names,
      take,
      redraw: (cx) => left.real && cx.notify(), // Until it's given up on, its box is still to come.
      tries: left.was.tried,
    });
    this.left = left;
    joinBoxes(this);
  }
  keep() {
    if (this.isOver) return;
    super.keep();
    const { was } = this.left;
    if (!was.down) was.words = this.had;
  }
  // You went on in another box. What that has by now is the note, or one you cleared there would be back with the next letter here. Words that aren't kept
  // yet are in neither, so those wait for their box.
  standsAside(names) {
    if (!this.left.real && this.isKept) this.closeFor(names);
  }
  // The press took them along or dropped them, so its box comes back with none of them.
  closeFor(names) {
    if (this.isOver || !this.isFor(names)) return false;
    super.closeFor(names);
    const { left } = this;
    if (!left.real && alive(left.input)) {
      sets(left.input, "");
      // First, since Herdr can stop it right after the box is emptied. Taken for yours, that emptied what's kept too.
      Object.assign(left, { had: { words: "", caret: { start: 0, end: 0 } }, wrote: "", its: null });
      Object.assign(left.was, { words: "", began: "", tried: null, down: null });
      left.input.set_value("");
    }
    return false;
  }
}
// Herdr can stop a save on a busy computer, and no letter may come after the last one, so it's done again a moment later until it's through. An error of ours
// would never be, so each wait is twice the one before, up to as long as a box has to come back.
const AGAIN_MS = 20,
  LONGEST_MS = 10_000;
function surely(cx, keep, gaveUp, ms = AGAIN_MS) {
  let isKept = false;
  cx.timer.after(ms, (cx) => {
    if (isKept) return;
    if (ms <= LONGEST_MS) return surely(cx, keep, gaveUp, ms * 2);
    gaveUp();
    console.log("typed words that couldn't be kept");
  });
  keep();
  isKept = true;
}

export class OwnWords {
  // `groups` gives what's asked now, `send` sends the question with this id, `where` is what a reload has to know to bring
  // the box back, and `left` is told once the box gives up the keyboard for something else. `keeps` is the mod's own (keep-typing.js),
  // `idOf(group, ask)` names a question, `namesOf(ask)` is what every panel knows it by (one-box.js), `briefly(ask)` is it as a reload finds it by, `canOpen` whether one has a box at all, and
  // `redraw(cx)` draws what the box is in.
  constructor(
    answering,
    { groups, send, where, left, keeps, idOf, namesOf, briefly, canOpen = opens, redraw = (cx) => cx.notify() },
  ) {
    this.answering = answering;
    this.groups = groups;
    this.send = send;
    this.where = where;
    this.gaveUp = left;
    this.keeps = keeps;
    this.idOf = idOf;
    this.namesOf = namesOf;
    this.briefly = briefly;
    this.canOpen = canOpen;
    this.redraw = redraw;
    this.at = null; // The question it's for: { id, group, ask }.
    this.resumes = null; // The id of the one its box was in as the sidebar was started over, until it closes.
    this.typed = this.since = 0; // When its words last changed from what's kept, or 0, and when they first did (typing-rest.js).
    this.read = null; // What its question said as you last typed in it, which a reload keeps too (`reading`).
    this.focused = false;
    this.words = this.before = ""; // What it had after the last change, and before it.
    this.had = ""; // What was last kept of it, or taken from there.
    this.back = null; // What's still coming back into it after a reload (keep-typing.js).
    this.keeping = null; // While it's kept: { words, as, first }, what the box had, what that is with what came from elsewhere, and what was kept before.
    const { input, its } = this.made();
    this.input = input;
    this.its = its;
    answering.typing = this;
    joinBoxes(this);
  }
  // Only what the box of now says is heard.
  made() {
    const input = TextareaState.new({ value: "" }),
      its = { leftover: null, place: null, closedAt: 0 }, // What comes for it once it closed by itself, and what that's for.
      hears = (does) => (e, cx) => {
        if (this.input === input) does(e, cx);
      };
    input.set_auto_grow(1, ROWS);
    const inNet = this.inNet(input, its);
    this.keeps.watches(input, inNet);
    input.on("change", (_e, cx) => {
      this.keeps.hears(input, inNet);
      if (this.input === input) this.changed(cx);
      else its.leftover?.hears(input.value(), cx);
    });
    input.on(
      "submit",
      hears((e, cx) => {
        if (!e?.shift) this.enter(cx);
      }),
    );
    input.on(
      "focus",
      hears((_e, cx) => this.came(cx)),
    );
    input.on(
      "blur",
      hears((_e, cx) => this.went(cx)),
    );
    return { input, its };
  }
  // The one step by which words leave the box: whoever keeps the answers has them from here on, and here there's none of them left. The box
  // that's here next is a new one, for no question and with nothing in it to undo back to.
  // `byItself` is where no press closed it.
  close(byItself = false) {
    if (!this.at) return;
    const next = this.made(), // First, since Herdr can stop it. With its question let go of and no new box yet, what you typed next was for nothing.
      { input, its, read } = this,
      { ask } = this.at;
    heard(input); // Nobody asks it again.
    // After a reload the keyboard can still be in the stand-in, and what comes for that is as good as in this one.
    this.keeps.ends(this.back, byItself ? (words, cx) => its.leftover?.hears(words, cx) : null);
    this.back = null;
    this.keep();
    if (byItself) {
      its.leftover = new Leftover({
        input,
        had: input.value(),
        names: this.namesOf(ask),
        take: (words, had, how) => this.answering.take(ask, words, had, read ?? this.answering.reading(ask), how),
        redraw: this.redraw,
      });
      joinBoxes(its.leftover);
      Object.assign(its, { place: this.place(), closedAt: Date.now() });
    }
    Object.assign(this, next, { at: null, read: null, typed: 0, words: "", before: "", had: "" });
    this.leave(input);
    this.keeps.forget(input);
  }
  // As Herdr closes (`keepBoxes` in one-box.js). Behind an answer on its way they're only written down, as `rest` has them.
  keepsNow() {
    this.keep(false);
  }
  closeFor(names) {
    const isIts = Boolean(this.at) && this.namesOf(this.at.ask).some((name) => names.includes(name));
    if (isIts) this.close();
    return isIts;
  }

  // What a reload has to know of it, and the net under it (word-net.js).
  place() {
    return {
      id: this.at?.id,
      ask: this.at && this.briefly(this.at.ask),
      read: this.read,
      ...this.where(),
    };
  }
  inNet(input, its) {
    return {
      place: () => (this.input === input ? this.at && this.place() : its.place),
      // A letter you typed just as it closed still comes to it, and Herdr can stop what tells of that.
      takes: () =>
        this.input === input
          ? Boolean(this.at)
          : its.leftover?.isOver === false && Date.now() - its.closedAt < LONGEST_MS,
      isOpen: () => this.input === input && Boolean(this.at),
      isDone: () => this.input !== input,
      had: () => (this.input === input ? this.words : ""),
      keeps: () => {
        if (this.input !== input) return its.leftover?.takesIn(input.value());
        this.words = input.value();
        Object.assign(this, typesOn(this));
        this.keep(false);
      },
    };
  }

  came(cx) {
    caretInSight(this.input, cx);
    this.focused = true;
    const { input } = this;
    this.keeps.on(
      input,
      () => {
        if (this.input !== input) return false; // It gave way to the next one, and Herdr was stopped before anyone heard.
        const now = this.input.value();
        // Herdr can have stopped what notes that you typed them, and not saved they'd be handed on as if they were.
        if (this.at && !this.typed && now !== this.had && now !== this.kept()) Object.assign(this, typesOn(this));
        this.keep();
        return Boolean(this.at) && { ...this.place(), words: this.input.value() }; // With no question it was closed, or never opened.
      },
      this.inNet(input, this.its),
    );
    this.redraw(cx);
  }
  went(cx) {
    this.focused = false;
    this.keeps.off(this.input);
    this.keep();
    this.redraw(cx);
  }
  // Lets the keyboard go. Herdr says a box lost it only in the window that's in front, so this doesn't wait to hear of it.
  leave(input = this.input) {
    if (!this.focused) return;
    input.blur();
    this.focused = false;
    this.keeps.off(input);
    this.gaveUp();
  }
  enter(cx) {
    this.undoLine();
    if (this.at) this.send(this.at.id, cx);
    this.redraw(cx);
  }

  kept() {
    const { ask } = this.at;
    // Moved by another window to words of its line that this one has yet to read: gone from here isn't gone.
    return this.answering.kept(ask).note ?? (this.answering.isBehind?.(ask) ? this.had : "");
  }
  changed(cx) {
    caretInSight(this.input, cx);
    const words = this.input.value();
    if (words === this.words) return;
    this.before = this.words;
    this.words = words;
    this.untouched = !this.typed;
    if (!this.typed) this.renew(this.groups());
    if (!this.at || (!this.typed && words === this.kept())) return;
    const first = !this.typed;
    Object.assign(this, typesOn(this));
    if (first) standAside(this.namesOf(this.at.ask)); // Herdr can stop what that saves, and these are noted by then.
    this.read = this.answering.reading(this.at.ask);
    // The box draws its own words, so the rest is drawn again only when they change what it says.
    if (first || !words.trim() !== !this.before.trim() || this.answering.fails().length) {
      this.answering.unfail([this.at.ask]);
      this.redraw(cx);
    }
  }
  // Enter puts a line in before it says so. Where that took the place of words that were selected, they come back.
  undoLine() {
    const words = this.input.value(),
      { start } = this.input.selected_range(),
      had = words === this.words ? this.before : this.words;
    if (words[start - 1] !== "\n") return;
    const without = words.slice(0, start - 1) + words.slice(start),
      back = had.length > without.length ? had : without;
    setWords(this.input, back);
    this.input.set_selected_range({ start: start - 1, end: start - 1 });
    this.words = back;
    if (this.untouched && back === this.before) this.typed = 0; // Enter alone typed nothing.
  }

  // The words typed that aren't kept yet, for the question `id`, or null.
  draft(id) {
    return this.typed && this.at?.id === id ? this.input.value() : null;
  }
  // While its question's answer is on its way from somewhere else they're about what's asked after that, so until then they're only written down.
  keep(always = true) {
    if (!this.typed) return;
    const taken = this.answering.keptOf();
    this.had = taken ?? this.had;
    // Another window's Inbox has kept just these. Kept again, they'd be added to what you've made of them since, or be back once you dropped them.
    if (taken === this.input.value()) {
      this.answering.waitsNoMore();
      this.typed = 0;
      return;
    }
    // Herdr can stop this anywhere on a busy computer. They count as typed until they're kept, and one that was kept isn't added again.
    const first = this.keeping?.first ?? this.had,
      catchesUp = () => {
        const { note } = this.answering.kept(this.at.ask),
          { down } = this.answering;
        if (this.keeping && note === this.keeping.as) this.had = this.keeping.words;
        else if (down && note === down.words) this.had = note; // Another window's Inbox kept what waited here, and hasn't taken it off yet.
      };
    catchesUp();
    // Or another window has read its line's new words already, and moved its answer there: kept with the old ones, they'd be a note beside it.
    const { group, ask } = this.at;
    if (!always && (this.answering.sending(group, [ask]) || this.answering.isBehind?.(ask)))
      return this.answering.waits(this.at.ask, this.input.value(), this.had, this.read);
    this.renew(this.groups());
    catchesUp(); // Its answer can be in another place now.
    const words = this.input.value(),
      { note, sent } = this.answering.kept(this.at.ask),
      as = typedOver(sent ? null : note, this.had, words);
    this.keeping = { words, as, first };
    const was = this.back?.was; // For whoever goes on with them after another reload, or in another window.
    if (was) was.tried = [...(was.tried ?? []), { as, words }].slice(-8);
    this.answering.note(this.at.ask, as, this.had, this.read, first);
    if (was) Object.assign(was, { words, tried: null, down: null });
    this.answering.waitsNoMore();
    this.typed = 0;
    this.had = words;
    this.keeping = null;
  }
  // Whether what it shows isn't what's kept, as for the moment after its doc or another window changed that.
  get behind() {
    return Boolean(this.at) && !this.typed && this.input.value() !== this.kept();
  }

  // Whether a question opens in place. One that did stays so until it's closed, though its doc turned up meanwhile.
  opens(id, ask) {
    return this.canOpen(ask) || this.resumes === id || (this.at?.id === id && this.answering.opened === id);
  }
  // Its question as it's asked now: the doc that has it, the session it's for, and what else goes with it can all change
  // while it's open. Changes nothing in the box, so a draw can ask for it.
  renew(groups) {
    const { opened, moved } = this.answering;
    if (this.at && moved?.from === this.at.id && moved.to === opened) {
      this.at = { ...this.at, id: opened }; // The same one, in other words.
      goesAlong(this.input);
    }
    if (!this.at) return;
    const now = this.found(groups, this.at.id);
    if (now) {
      this.at = now;
      return;
    }
    // HQ or its doc has written it another way, given it other choices or moved the doc, and it's still the one you're in.
    const ask = this.answering.heir(this.at.ask, groups, false),
      group = ask && groups.find(({ asks }) => asks.includes(ask));
    if (!ask) return;
    if (opened === this.at.id) this.answering.opened = this.idOf(group, ask);
    this.at = { id: this.idOf(group, ask), group, ask };
    goesAlong(this.input);
  }
  found(groups, id) {
    return (
      groups
        .flatMap((group) => group.asks.map((ask) => ({ id: this.idOf(group, ask), group, ask })))
        .find((one) => one.id === id && this.opens(id, one.ask)) ?? null
    );
  }

  // The question that has a box now: the open one, but not from the press that sent it on.
  open(groups) {
    const { opened } = this.answering;
    return opened && !this.answering.isShut(opened) ? this.found(groups, opened) : null;
  }

  // Keeps it on the question that's open, with that one's words, and says whether that changed anything. Not while
  // drawing, when Herdr takes no words for a box.
  follow(groups) {
    const was = this.at?.id,
      words = this.input.value();
    this.renew(groups);
    const now = this.open(groups);
    // With nobody asking it any more its words are kept all the same: `wrote` in answering.js has them.
    if (this.at && this.at.id !== now?.id) this.close(true);
    if (this.resumes !== this.answering.opened) this.resumes = null;
    if (now) {
      this.at = now;
      if (!this.typed) this.put(this.kept());
    }
    return this.at?.id !== was || this.input.value() !== words;
  }
  put(words) {
    if (this.input.value() !== words) setsAll(this.input, words);
    this.words = this.before = this.had = words;
    this.keeping = null;
  }
  // Whether it needs a `follow`.
  strays(groups) {
    this.renew(groups);
    const now = this.open(groups);
    return (this.at?.id ?? null) !== (now?.id ?? null) || this.behind;
  }
  get rested() {
    return isDue(this, REST_MS);
  }
  rest(groups) {
    if (this.rested) this.keep(false);
    return this.strays(groups) && this.follow(groups);
  }

  // The words typed as the sidebar was started over, once their question is there. `back` is keeps' own.
  comeBack(back) {
    joins(back, this.kept(), {
      box: this.keeps.isIn(this.input) ? this.input : null,
      had: this.had,
      tried: this.keeping && [this.keeping],
    });
    this.had = back.was.words;
    this.back = back;
    this.keeps.give(
      back,
      this.input,
      (words) => {
        if (this.back !== back) return;
        this.words = words;
        if (this.at && words !== this.kept()) Object.assign(this, typesOn(this)); // Its question can have gone since.
        this.read = back.was.read; // What it says was typed before the reload.
      },
      () => {
        if (this.back === back) this.keep();
      },
      undefined,
      () => {
        if (this.back !== back) return;
        this.back = null;
        // Another window has them. What was typed right here since is nobody else's.
        if (this.input.value() !== back.had.words) return this.keep();
        this.answering.leavesThose();
        this.typed = 0;
        if (this.at) this.put(this.kept());
      },
    );
  }
}

// ---- on a page whose answers are kept elsewhere

class PageBox extends OwnWords {
  changed(cx) {
    if (!this.focused) this.came(cx); // Its tab was behind another, and Herdr doesn't say that the keyboard is back.
    super.changed(cx);
    if (this.typed) this.answering.restsSoon(cx);
  }
}

// The page's side of its box: what the box asks of whoever keeps the answers, and what the page does with it. Which question is open, what's
// kept of it and where that goes are the ones' that extend it.
export class PageWords {
  constructor({ redraw, send, where, left, keeps, idOf, namesOf, briefly }) {
    this.asks = [];
    this.opened = this.moved = null; // The id of the one that's open.
    this.redraw = redraw;
    this.waits = false; // Whether a timer is on its way to what's typed.
    this.own = new PageBox(this, {
      send,
      where,
      left,
      keeps,
      idOf,
      namesOf,
      briefly,
      redraw,
      groups: () => this.groups(),
      canOpen: () => true,
    });
  }
  groups() {
    return [{ asks: this.asks }];
  }
  fails() {
    return [];
  }
  unfail() {}
  // Nothing in these boxes waits for an answer to go (`sending`).
  keptOf() {
    return null;
  }
  waitsNoMore() {}
  leavesThose() {}
  // Whether what's in the box of this one is on its way since a press, so it has none until that's over.
  isShut(_id) {
    return false;
  }
  heir() {
    return null;
  }

  // As the page is drawn, when Herdr takes no words for a box, so the box follows right after.
  drawn(cx) {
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
      if (this.own.typed) this.restsSoon(cx); // First, since Herdr can stop what follows on a busy computer, and then it has to be tried again.
      if (this.own.rest(this.groups())) this.redraw(cx);
    });
  }
  // This one's box to type in, or null where it only has its words. Also in the moment before it has what was changed elsewhere (`behind`): left out of one
  // draw, it lost the keyboard.
  boxFor(id) {
    const { own } = this;
    return own.at?.id === id && this.opened === id ? own : null;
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
    own.keeps.off(own.input);
  }
}

// ---- how it looks

const PENCIL = "mods/tc-side/pencil.svg";
// In the empty box: with nothing picked, on a pick, and with no choices to read.
const ANSWER = "Write your answer",
  IS_NOTE = "Note"; // At the end of words that go with a pick, which would read as an answer of their own.
const WRAP_PX = 10; // What it keeps free at the end of its lines, so its words wrap the same once they're only drawn.

// Keep the last line clear even before the first key, so the arrow never rewraps the answer.
export function fieldSend(t, id, line, pad, send, tip, off = false, of = "") {
  return h_flex()
    .h(line)
    .w(ROW)
    .mr(4 - pad)
    .flex_none()
    .self_end()
    .items_center()
    .justify_end()
    .when(Boolean(send), (el) =>
      el.child(sendArrow(t, id, send, { off, tip, radius: nested(lookOf(t).corner, 4), of })),
    );
}

export const pencil = (t, mark, line, on) =>
  h_flex()
    .w(mark)
    .h(line)
    .flex_none()
    .items_center()
    .justify_center()
    .child(
      svg(PENCIL)
        .size(ICON)
        .text_color(on ? t.foreground : lookOf(t).faint),
    );

// It starts as one line in the choices' own columns and grows as you write. `own` is its OwnWords where it's a box you can type in, or null
// where it's only its words, as on its way out. `answer` is { pick, note }, `hasChoices` whether there are any to pick, `line` how tall a
// line is, `mark` how wide the pencil's column is, and `end` what goes at its end, like its Send, or null. `hint` is what the empty one says
// where it isn't a question's, and `opens(cx)` has one that's only its words become one you can type in,
// and `escapes(cx)` is what Escape does where it's more than to keep the words and leave the box. `lacks` is once Send was pressed with no answer.
export function wordsBox(
  t,
  name,
  own,
  {
    answer,
    hasChoices = false,
    lacks = false,
    hint: says = null,
    opens = null,
    padX,
    padY,
    gap,
    line,
    mark,
    redraw = undefined,
    escapes = null,
    end = null,
  },
) {
  const { corner, faint, field, fieldLine, fieldLineOver, fieldOver } = lookOf(t),
    on = Boolean(own?.focused),
    words = own ? own.input.value() : (answer.note ?? ""),
    asks = lacks && !answer.pick && !words.trim(),
    hint = asks ? (hasChoices ? PICK_FIRST : WRITE_FIRST) : (says ?? (answer.pick ? NOTE : hasChoices ? OWN : ANSWER));
  return h_flex()
    .id(`own-${name}`)
    .px(padX)
    .py(padY)
    .gap(gap)
    .items_start()
    .rounded(corner)
    .border_1()
    .border_color(asks ? t.wrong : on ? t.focus : fieldLine)
    .bg(field)
    .when(!own && Boolean(opens), (el) =>
      el
        .cursor_text()
        .hover((s) => s.border_color(fieldLineOver))
        .on_click((_e, cx) => {
          cx?.stop_propagation?.();
          opens(cx);
        }),
    )
    .when(Boolean(own), (el) =>
      el
        .cursor_text()
        .when(!on, (el) => el.hover((s) => s.border_color(fieldLineOver).bg(fieldOver)))
        .on_click((_e, cx) => {
          cx?.stop_propagation?.(); // On a card, a press on the rest of it goes somewhere.
          own.input.focus();
        })
        .map(
          panelKeys(t, (e, cx) => {
            if (e.key !== "escape") return;
            cx.stop_propagation();
            if (escapes) return escapes(cx);
            own.leave();
            own.keep();
            redraw(cx);
          }),
        ),
    )
    .when(on, (el) => el.child(focusRing(t, corner, 1)))
    .child(pencil(t, mark, line, on))
    .child(
      div()
        .relative()
        .flex_1()
        .min_w(0)
        .min_h(line)
        .line_height(`${line}px`)
        .text_color(t.foreground)
        .when(!words, (el) =>
          el.child(
            div()
              .id(`own-hint-${name}`)
              .absolute()
              .top(0)
              .left(0)
              .right(0)
              .truncate()
              .line_height(`${line}px`)
              .text_color(asks ? t.foreground : faint)
              .child(hint),
          ),
        )
        .child(
          own
            ? Textarea.new(own.input).w_full().text_size(TEXT).line_height(`${line}px`).text_color(t.foreground)
            : div().id(`own-says-${name}`).pr(WRAP_PX).child(words),
        ),
    )
    .children(
      end
        ? [end]
        : answer.pick && words.trim()
          ? [div().id(`own-is-${name}`).flex_none().line_height(`${line}px`).text_color(faint).child(IS_NOTE)]
          : [],
    );
}
