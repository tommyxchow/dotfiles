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
// questions go, that key is yours all the same, so there the old one is heard until the next box closes (`stray`).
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
import { NOTE, OWN } from "./choice-row.js";
import { ICON, ROW, TEXT, lookOf, nested } from "./look.js";
import { joinBoxes } from "./one-box.js";

const ROWS = 8;
// Every mod draws again when shared state changes, so words are kept once the typing rests, as in a doc.
export const REST_MS = 500;
// Whether a question opens in place. One with a doc and no choices that can be read is answered there, beside what it asks.
export const opens = (ask) => ask.options.length > 0 || !ask.path;

// What was last kept of the words a reload found in a box, by `was` of keep-typing.js, with `note` what's kept now. Herdr can stop a save on a busy
// computer, right before it or right after, so a try only counts once what it would have made is there.
export const lastKept = (was, note) => was.tried?.findLast(({ as }) => as === note)?.words ?? was.words;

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
    this.typed = 0; // When its words last changed from what's kept, or 0.
    this.read = null; // What its question said as you last typed in it, which a reload keeps too (`reading`).
    this.focused = false;
    this.words = this.before = ""; // What it had after the last change, and before it.
    this.had = ""; // What was last kept of it, or taken from there.
    this.back = null; // What's still coming back into it after a reload (keep-typing.js).
    this.keeping = null; // While it's kept: { words, as, first }, what the box had, what that is with what came from elsewhere, and what was kept before.
    this.stray = null; // The box that closed by itself, with the question it was for: { input, ask, had, read, over }.
    this.input = this.made();
    answering.typing = this;
    joinBoxes(this);
  }
  // Only what the box of now says is heard.
  made() {
    const input = TextareaState.new({ value: "" }),
      hears = (does) => (e, cx) => {
        if (this.input === input) does(e, cx);
      };
    input.set_auto_grow(1, ROWS);
    input.on("change", (_e, cx) => {
      if (this.input === input) this.changed(cx);
      else if (this.stray?.input === input) this.strayed(cx);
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
    return input;
  }
  // The one step by which words leave the box: whoever keeps the answers has them from here on, and here there's none of them left. The box
  // that's here next is a new one, for no question and with nothing in it to undo back to.
  // `byItself` is where no press closed it.
  close(byItself = false) {
    if (!this.at) return;
    this.keeps.ends(this.back);
    this.back = null;
    this.keep();
    const { input } = this;
    this.stray = byItself ? { input, ask: this.at.ask, had: input.value(), read: this.read, over: eachOver() } : null;
    this.at = this.read = null;
    this.typed = 0;
    this.words = this.before = this.had = "";
    this.leave();
    this.keeps.forget(input);
    this.input = this.made();
  }
  closeFor(names) {
    const isFor = (ask) => this.namesOf(ask).some((name) => names.includes(name)),
      isIts = Boolean(this.at) && isFor(this.at.ask);
    if (this.stray && isFor(this.stray.ask)) this.stray = null;
    if (isIts) this.close();
    return isIts;
  }

  came(cx) {
    caretInSight(this.input, cx);
    this.focused = true;
    this.keeps.on(this.input, () => {
      this.keep();
      return {
        id: this.at?.id,
        ask: this.at && this.briefly(this.at.ask),
        words: this.input.value(),
        read: this.read,
        ...this.where(),
      };
    });
    this.redraw(cx);
  }
  went(cx) {
    this.focused = false;
    this.keeps.off(this.input);
    this.keep();
    this.redraw(cx);
  }
  // Lets the keyboard go. Herdr says a box lost it only in the window that's in front, so this doesn't wait to hear of it.
  leave() {
    if (!this.focused) return;
    this.input.blur();
    this.focused = false;
    this.keeps.off(this.input);
    this.gaveUp();
  }
  enter(cx) {
    this.undoLine();
    if (this.at) this.send(this.at.id, cx);
    this.redraw(cx);
  }

  kept() {
    return this.answering.kept(this.at.ask).note ?? "";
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
    this.typed = Date.now();
    this.read = this.answering.reading(this.at.ask);
    // The box draws its own words, so the rest is drawn again only when they change what it says.
    if (first || !words.trim() !== !this.before.trim() || this.answering.fails().length) {
      this.answering.unfail([this.at.ask]);
      this.redraw(cx);
    }
  }
  // A key that came for the box after it had closed by itself, before the window was drawn without it.
  strayed(cx) {
    const { input, ask, had, read, over } = this.stray,
      words = input.value(),
      isSame = (one, other) => one.replace(/\n+$/, "") === other.replace(/\n+$/, ""); // An Enter that came too late adds no line. A space is one of the text.
    if (isSame(words, had) || (!words.trim() && !had.trim())) return;
    this.stray.had = words;
    this.answering.take(ask, words, had, read ?? this.answering.reading(ask), { over });
    this.redraw(cx);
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
    if (!always && this.answering.sending(this.at.group, [this.at.ask]))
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
    if (was) Object.assign(was, { words, tried: null });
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
    if (this.at && moved?.from === this.at.id && moved.to === opened) this.at = { ...this.at, id: opened }; // The same one, in other words.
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
    if (this.input.value() !== words) {
      setWords(this.input, words);
      this.input.set_selected_range({ start: words.length, end: words.length });
    } // To go on at their end.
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
    return this.typed > 0 && Date.now() - this.typed >= REST_MS;
  }
  rest(groups) {
    if (this.rested) this.keep(false);
    return this.strays(groups) && this.follow(groups);
  }

  // The words typed as the sidebar was started over, once their question is there. `back` is keeps' own.
  comeBack(back) {
    const kept = this.kept(),
      had = lastKept(back.was, kept);
    Object.assign(back.was, { words: had, tried: null });
    const isBehind = back.input.value() === had && kept !== had; // It went, or was changed in its doc, meanwhile.
    if (isBehind) {
      setWords(back.input, kept);
      back.was.words = kept; // For another start before the keyboard is back.
    }
    this.had = back.was.words;
    this.back = back;
    this.keeps.give(
      back,
      this.input,
      (words) => {
        if (this.back !== back) return;
        this.words = words;
        if (this.at && words !== this.kept()) this.typed = Date.now(); // Its question can have gone since.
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
  // Whether this one's box is there to type in, or null where it only has its words.
  boxFor(id) {
    const { own } = this;
    return own.at?.id === id && this.opened === id && !own.behind ? own : null;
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
// and `escapes(cx)` is what Escape does where it's more than to keep the words and leave the box.
export function wordsBox(
  t,
  name,
  own,
  {
    answer,
    hasChoices = false,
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
    hint = says ?? (answer.pick ? NOTE : hasChoices ? OWN : ANSWER);
  return h_flex()
    .id(`own-${name}`)
    .px(padX)
    .py(padY)
    .gap(gap)
    .items_start()
    .rounded(corner)
    .border_1()
    .border_color(on ? t.focus : fieldLine)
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
              .text_color(faint)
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
