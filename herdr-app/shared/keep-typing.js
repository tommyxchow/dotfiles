// Keeps what you're typing in one of our boxes through a reload. Herdr starts a mod over when one of its files is saved, as
// every install does, and its text boxes with it: words that weren't kept yet were gone, and the keyboard went nowhere. The
// old copy's box can still be read while the new one starts, so the new one takes its words, caret and the keyboard over.
//
// A mod makes one `KeepTyping` at its top level, so each build of it has its own, and
// - calls `on(input, what)` as a box gets the keyboard, and `off(input)` as it leaves it. `what()` is asked at the reload, by
//   the new copy: which box it is, and what else has to come back with it, or false where it was closed since;
// - says as it's made how to write words down where a restart finds them, `keeps(what, words, had)`: those in a box when a new copy starts, and each
//   letter the stand-in takes after that, since it can be a while until the real box is there, and that may never come. `had` is what was
//   written down before, so what another box put in there since stays. For words that have their place already, `saver(left)` gives who keeps them there
//   from the first letter on until the real box has them (`Standing` in own-words.js), or null. `net` is where the net under all its boxes finds and puts
//   them (word-net.js), and then `on` gets what its words are for too, and a panel calls `looks()` twice a second;
// - calls `back()` in `init`, which is null, or what was being typed in this copy with a stand-in box that takes the letters
//   until the real one is there;
// - draws `stand(back, cx, done)` until `done`;
// - calls `claim(back)` once that's drawn, unless it's `mine` already. It says whether the typing was in this copy, since two tabs of a
//   mod start alike and only the one on screen is drawn;
// - calls `give(back, input, says, left, isIts)` when the real box is about to be drawn, or without one to let the words go.
//   `says(words)` is for what else follows them, and `left()` for a box that didn't get the keyboard, since it was elsewhere by
//   then. `isIts()` is for a box that several things share: whether it's still for what these words are of. `drops()` is for one whose words went to
//   another window's box after all.
//   What it waits for may never come, so once `overdue(back)` it goes on without;
// - calls `ends(back, hears)` where the box they went to closes. `hears(words, cx)` is for what still comes for the stand-in, which has the keyboard until
//   the window is drawn again: a letter or two, and with no `hears` they're for nobody;
// - gives nothing while `isElsewhere(back)`: two windows' sidebars start alike, and only one box may have the words.

import { Editor, EditorState, Input, InputState, Textarea, TextareaState } from "gpui-base";
import { div } from "gpui-kit";
import { panes, props } from "herdr";
import { focused } from "./one-read.js";
import { WordNet, goesOn, has, heard, isHeld, sets, wordsIn } from "./word-net.js";

// By mod. It outlives a reload, as nothing else of a mod's does.
const kept = (globalThis[Symbol.for("tc.typing")] ??= {});
// A reload is over in a moment. After this the keyboard stays where it is.
const FRESH_MS = 5000;
export const OVERDUE_MS = 10_000;
// How long a box that was given the words has to be drawn, which takes a frame or two. One in a window that was hidden or closed right then never is. A guess.
const DRAWN_MS = 500;
const TRIES = 3; // A guess. Memory can be there again a call later.
const copy = () => JSON.stringify(props() ?? null),
  pane = () => focused()?.pane ?? null;
// Which kind of box it is, for a stand-in that takes the same letters: one line, several, or code, which never wraps in the sliver it's drawn in.
const KINDS = {
  line: { make: (value) => InputState.new({ value }), draw: (state) => Input.new(state) },
  lines: { make: (value) => TextareaState.new({ value }), draw: (state) => Textarea.new(state) },
  code: {
    make: (value) => EditorState.new({ value, language: "txt", folding: false, line_numbers: false }),
    draw: (state) => Editor.new(state),
  },
};
const kindOf = (input) =>
  typeof input.set_auto_grow === "function" ? "lines" : typeof input.set_tab_size === "function" ? "code" : "line";
const windowIsActive = () => globalThis.window?.is_window_active?.() !== false;

const read = (input) => ({ words: input.value(), caret: input.selected_range() });
const put = (input, { words, caret }, isJoined = false) => {
  if (input.value() !== words) {
    sets(input, words, isJoined);
    input.set_value(words);
    has(input, words);
  }
  input.set_selected_range(caret);
};
// A box is gone with the copy that made it.
export const alive = (input) => {
  try {
    wordsIn(input);
    return true;
  } catch {
    return false;
  }
};
// Whether a box anywhere has words that aren't sent, which a new script engine would lose: nothing here outlives this one.
export const isTyping = () =>
  Object.values(kept).some(({ box }) => box && !box.left && alive(box.input) && Boolean(box.input.value().trim()));
// Whether one in the pane you're in has the keyboard, with words in it or none yet.
export const isInBox = () =>
  Object.values(kept).some(({ box }) => box && !box.left && box.pane === pane() && alive(box.input));
// Another program in front takes the keyboard only until this window is back, so its words then are remembered with the box.
const awayNow = (words) => (windowIsActive() ? undefined : words);
// If the window is back and nothing told the box so, it was left, as after a click somewhere else in the window.
const cameBack = (away, words) => away === undefined || !windowIsActive() || words !== away;

// Whoever kept the letters until now, once the real box has them.
const NOBODY = { hears() {}, keep() {}, isOver: true };

export class KeepTyping {
  constructor(mod, { keeps = (_what, _words, _had) => {}, saver = (_left) => null, net = null } = {}) {
    this.mod = mod;
    this.net = net && new WordNet(mod, net);
    this.keeps = keeps;
    this.saver = saver;
    this.born = Date.now();
    this.starts = 0;
    this.now = kept[mod] ??= { box: null, left: null };
    if (this.net) this.net.typing = () => this.now.box;
  }

  tabs() {
    return panes().filter((p) => p.mod === this.mod).length;
  }
  on(input, what, at = null) {
    if (at) this.watches(input, at);
    this.net?.readsAll(); // The box you come from won't be asked again.
    this.now.box = { input, what, copy: copy(), pane: pane(), by: this, away: awayNow(input.value()) };
  }
  // As a box is made: it goes on the net under all of them.
  watches(input, at) {
    this.net?.on(input, at);
  }
  // A letter of yours, before anything else is done with it. Herdr can have stopped what told of its box.
  hears(input, at) {
    if (!isHeld(input)) this.watches(input, at);
    heard(input);
  }
  looks() {
    return this.net?.looks() ?? false;
  }
  off(input) {
    const { box } = this.now;
    if (box?.input === input) this.now.box = windowIsActive() ? null : { ...box, away: input.value() };
  }
  // The box was closed with its words taken out, so a reload finds nothing of it. `off` remembers a box the window is only away from.
  forget(input) {
    if (this.now.box?.input === input) this.now.box = null;
  }
  // Whether the tab with the box has closed. Its words are kept here, since Herdr doesn't always tell a page that it goes. For a part of the mod that's
  // always there to ask now and then.
  closed() {
    const { box } = this.now;
    if (!box?.pane || box.left || panes().some((p) => p.pane === box.pane)) return;
    if (alive(box.input)) box.what();
    this.now.box = null;
  }
  // The box that `back` was coming back into is about to be closed: what the stand-in has by now goes into it at once. After that nothing does, or with
  // `hears` what comes until the window is drawn, and is told of it.
  ends(back, hears = null) {
    if (!back?.to) return;
    const { input } = back.to;
    if (!back.over) {
      this.take(back);
      input?.blur();
    }
    back.isShut = !hears;
    if (!hears) return this.late(back);
    this.passes(back);
    back.to.says = hears;
  }
  // Whether the box still has words to go on with, for a copy that starts now: one with the keyboard, or a stand-in, whose
  // words are nowhere else yet.
  typedIn(box) {
    if (!box) return false;
    if (box.left) return box.by !== this && !this.overdue(box);
    if (!alive(box.input) || !cameBack(box.away, box.input.value())) return false;
    // One of this build is only for a copy that two reloads close together started again, after the first start had the words
    // back in their box. With several tabs it can be one out of sight, which would take the keyboard from the one in front.
    return (
      box.by !== this ||
      (!this.now.left && box.copy === copy() && this.starts > 1 && this.tabs() < 2 && Date.now() - this.born < FRESH_MS)
    );
  }

  // With its memory full Herdr can stop this anywhere, and a page that doesn't start is worse than a box that isn't back: its words are still held
  // (word-net.js). So it's tried a few times, and then goes without.
  back() {
    this.starts += 1;
    this.net?.readsAll();
    for (let tries = 1; ; tries++) {
      try {
        return this.standsAgain();
      } catch (e) {
        if (!this.net) throw e;
        console.log(`what you were typing in couldn't be brought back: ${e?.message ?? e}`);
        if (tries < TRIES) continue;
        this.now.box = this.now.left = null;
        return null;
      }
    }
  }
  standsAgain() {
    const { box } = this.now;
    // Whoever goes on with it, its words are kept first (`what` does), also where no copy can tell that the typing was in it.
    // One that says false was closed, and Herdr hasn't told it yet that the keyboard is gone: what comes for it now is for nobody.
    if (box && !box.left && alive(box.input) && (box.was = box.what()) === false) this.now.box = null;
    this.now.left?.its?.keep(); // Its last save can have been stopped, and you can have gone on in another box since.
    // The first copy to start after a reload finds the box of the build before. No copy knows yet whether it's the one on
    // screen, so they share the stand-in, which has the keyboard from here on.
    if (this.now.box && this.typedIn(box)) {
      const holds = box.left ? this.has(box) : pane() === box.pane;
      this.drops();
      const had = alive(box.input) ? read(box.input) : box.left.had,
        was = box.left ? box.left.was : (box.was ??= box.what());
      if (was === false) return null; // Closed as well, where Herdr stopped the look above.
      const left = {
        was,
        copy: box.copy,
        pane: box.pane,
        kind: kindOf(box.input),
        at: Date.now(),
        turns: 0,
        by: 0,
        wrote: box.left?.wrote ?? had.words, // What's written down of it.
        had,
      };
      this.standIn(left, had, holds, box.input, box.left?.real?.to?.input);
    } else if (box && box.by !== this) this.drops(); // It was left, or its tab has closed.
    const { left } = this.now;
    if (!left || left.copy !== copy() || Date.now() - left.at > FRESH_MS) return null;
    const again = () => this.again(back),
      back = {
        left,
        was: left.was,
        // Right after a second reload it can be the stand-in of the start before, which went with that. Not for a draw, which can't make one.
        get input() {
          if (!alive(left.input)) again();
          return left.input;
        },
        turn: (left.turns += 1),
        to: null,
        over: false,
        next: null,
      };
    // With one copy it can only be this one. Started twice, it takes the first start's stand-in with that one, so it makes its own.
    if (this.tabs() < 2) {
      left.by = back.turn; // Also where the start before had given the words to its box, which goes with that one.
      if (back.turn > 1) this.again(back);
    }
    return back;
  }
  drops() {
    const { left } = this.now;
    if (left?.its) left.its.isOver = true;
    this.now.box = this.now.left = null;
  }
  again(back) {
    const { left } = back;
    this.standIn(left, alive(left.input) ? read(left.input) : left.had, this.has(back), left.input);
  }
  standIn(left, had, holds, before, gaveTo = left.real?.to?.input) {
    const input = KINDS[left.kind].make(had.words),
      away = awayNow(had.words);
    if (left.was && this.net?.has(left.was)) {
      this.net.on(input, {
        place: () => left.was,
        isDone: () => left.input !== input || Boolean(left.real?.isShut),
        had: () => had.words,
        isOpen: () => left.input === input && this.now.left === left && !left.real,
        takes: () => left.input === input && !left.real?.isShut, // Also what still comes as the real one has them.
      });
      goesOn(before, input);
      goesOn(gaveTo, input); // Reloaded again just after its real box had them.
    }
    input.set_selected_range(had.caret);
    input.on("change", (_e, cx) => {
      heard(input);
      if (left.input !== input) return;
      left.had = read(input);
      if (left.real) this.passes(left.real, cx);
      else this.writes(left, cx);
    });
    input.on("focus", () => {
      if (left.input === input) Object.assign(left, { lost: false, away: undefined });
    });
    input.on("blur", () => {
      if (left.input === input && alive(input)) {
        left.away = awayNow(input.value());
        left.lost ||= windowIsActive();
      }
    });
    // From here on it's complete, whatever is stopped after this.
    Object.assign(left, { input, had, lost: !holds, away });
    Object.assign(this.now, { left, box: { input, left, copy: left.copy, pane: left.pane, by: this } });
    if (left.its) left.its.input = input;
    if (holds) input.focus();
    try {
      this.writes(left);
      (left.its ??= this.saver(left))?.keep();
    } catch (e) {
      console.log(`what you were typing in isn't kept yet: ${e?.message ?? e}`); // The next letter does it, or the net under it.
    }
  }
  // Before anything else is done with them. Herdr can stop that on a busy computer, and then the next letter does it, or whoever gives them to their box.
  writes(left, cx = null) {
    const { words } = left.had;
    if (words === left.wrote) return;
    this.keeps(left.was, words, left.wrote);
    left.wrote = words;
    if (cx) (left.its ??= this.saver(left))?.hears(words, cx);
  }
  // Two reloads close together can start one copy twice, so a later start has it over an earlier one until it's back in its box.
  claim(back) {
    const { left, turn } = back;
    if (this.now.left !== left || left.by > turn || this.isElsewhere(back)) return false;
    left.by = turn;
    return true;
  }
  mine({ left, turn }) {
    return left.by === turn;
  }
  // Whether another copy has the words in its own box, or is about to. Kept from both, they were there twice (2026-12-26). Where that box isn't drawn
  // in time this copy has them after all, since the stand-in still has every letter.
  isElsewhere(back) {
    const { real, isOver, gaveAt } = back.left;
    if (!real || real === back) return false;
    return Boolean(isOver) || (alive(real.to.input) && Date.now() - gaveAt < DRAWN_MS);
  }
  // Whether the stand-in still has the keyboard. Its own focus says so later than a click in another pane.
  has({ left }) {
    return this.now.box?.left === left && pane() === left.pane && !left.lost && cameBack(left.away, left.had.words);
  }
  overdue({ left }) {
    return Date.now() - left.at > OVERDUE_MS;
  }

  // Whether the words written down under `box` are those of a stand-in that still waits for its own box, so nobody else is to take them.
  waitsWith(box) {
    const { left } = this.now;
    return Boolean(left && !left.real && left.was?.down?.box === box) && !this.overdue({ left });
  }

  // Whether the keyboard is in this box itself.
  isIn(input) {
    return Boolean(input) && this.now.box?.input === input;
  }
  // Out of sight, and still drawn, since a box that isn't gets no letters. For the same reason the real one is drawn beside it
  // once before it takes over.
  stand(back, cx, done) {
    const { left } = back,
      { input } = left,
      gone = !back.over && !alive(input);
    // It went with the copy that made it, one of several. Herdr makes no box while it draws.
    if (gone)
      cx.timer.after(0, (cx) => {
        if (!alive(left.input)) this.again(back);
        cx.notify();
      });
    // Each step follows the draw it needs, once, however often the mod is drawn meanwhile.
    const { over } = back;
    if (back.to && !gone && back.next !== over) {
      cx.timer.after(0, (cx) => {
        const isMine = this.mine(back);
        cx.notify();
        if (over || !isMine) done(); // First, since Herdr can stop what's done with the words, and then the keyboard stayed in here.
        if (isMine) over ? this.late(back, cx) : this.take(back, cx);
      });
      back.next = over; // Last: with that timer stopped the next draw asks for it again.
    }
    return div()
      .absolute()
      .top(0)
      .left(0)
      .w(1)
      .h(1)
      .overflow_hidden()
      .opacity(0)
      .children(alive(input) ? [KINDS[left.kind].draw(input)] : []);
  }
  give(back, input = null, says = (_words) => {}, left = () => {}, isIts = () => true, drops = () => {}) {
    const { left: stood } = back,
      had = input && read(back.input);
    // First: with the real box empty and known to have the words, emptying it was taken for yours.
    if (input) {
      put(input, had);
      goesOn(back.input, input);
    }
    const { real } = back.left;
    if (real && real !== back && real.to.input) {
      const { to } = real;
      real.to = { ...to, input: null };
      real.over = true;
      if (alive(to.input)) to.drops();
    }
    back.to = { input, says, left, isIts, drops };
    if (!input) stood.its?.keep(); // It goes on with what still comes.
    Object.assign(stood, { real: back, by: back.turn, gaveAt: Date.now(), isOver: !input });
    if (input) {
      back.had = stood.had = had;
      says(input.value());
      if (stood.its) stood.its.isOver = true;
      stood.its = NOBODY;
    }
  }
  // The keyboard goes along only if nothing else has taken it since. The box's own focus says more, once Herdr tells it.
  take(back, cx) {
    if (back.over) return; // Its box closed since this was to be done.
    const { input, left } = back.to,
      typing = this.has(back);
    back.over = back.left.isOver = true;
    if (this.now.left === back.left) this.now.left = null;
    if (this.now.box?.left === back.left) this.now.box = null;
    if (!input) return;
    this.passes(back, cx);
    if (!back.to.isIts()) return;
    back.to.says(input.value());
    if (typing) {
      this.on(input, () => back.was);
      input.focus();
    } else left();
  }
  // Herdr gives a letter to the box that had the keyboard as the window was last drawn, so one typed right after it moved went
  // to the stand-in. It belongs before what the real one got since.
  late(back, cx) {
    this.passes(back, cx);
    back.to.input = null; // Once, however it goes.
  }
  // From `give` on the words are the real box's alone, which keeps them. So what still comes for the stand-in goes into that at once, and nowhere else:
  // kept from both, the same letters were taken for two people's.
  passes(back, cx) {
    const { left, to } = back;
    if (!alive(left.input)) return;
    // You can have opened something else in that box since, so these are written down beside what's kept of their own.
    if (!to.input || !alive(to.input) || !to.isIts()) {
      back.had = left.had = read(left.input);
      this.writes(left, cx);
    } else if (this.adds(back)) {
      back.had = read(left.input);
      goesOn(left.input, to.input);
      to.says(to.input.value(), cx);
      left.wrote = back.had.words;
    }
  }
  // Puts what came for the stand-in since the real box had `back.had` in that one, beside what was typed there meanwhile. Says whether it had any.
  adds({ had, left: { input: stand }, to: { input } }) {
    const { words, caret } = read(stand),
      now = read(input),
      { start, end } = had.caret,
      typed = words.slice(start, caret.end);
    if (words === had.words && caret.start === start && caret.end === end) return false; // You can have moved the caret in the real one since.
    if (now.words === had.words) put(input, { words, caret }, true);
    else if (words !== had.words) {
      const isAtCaret = words === had.words.slice(0, start) + typed + had.words.slice(end),
        { from, to, puts } = isAtCaret ? { from: start, to: end, puts: typed } : changeOf(had.words, words),
        moves = (at) => (at >= to ? at + puts.length - (to - from) : Math.min(at, from));
      // The real one can have gone on since, and that stays. With the very words changed there too it's two versions, both kept whole.
      if (from === to || now.words.startsWith(had.words.slice(0, to)))
        put(
          input,
          {
            words: now.words.slice(0, from) + puts + now.words.slice(to),
            caret: { start: moves(now.caret.start), end: moves(now.caret.end) },
          },
          true,
        );
      else put(input, { words: `${now.words}\n${words}`, caret: now.caret });
    }
    return words !== had.words;
  }
}
// What turned `was` into `now`: the letters from `from` to `to` became `puts`.
function changeOf(was, now) {
  let from = 0,
    back = 0;
  const least = Math.min(was.length, now.length);
  while (from < least && was[from] === now[from]) from++;
  while (back < least - from && was.at(-1 - back) === now.at(-1 - back)) back++;
  return { from, to: was.length - back, puts: now.slice(from, now.length - back) };
}
