// An animal's own move, played once as the card of its row comes up (hover-card.js): on the row and in the card. Off the hills there's
// no clock to keep, so this is a timer from one drawing to the next that differs. It's there only while a move plays, and with the last one it's gone.
//
// A row says in its draw which move it has (`frame`), and hears which drawing of it to show, or null for how it is at rest. The pointer that leaves
// doesn't cut one off: it goes on to its end, a second or three later. One that needs you keeps its mark as it does, and one asleep, which lies there, only opens an eye.
//
// Herdr shows nothing for a drawing it still has to read, so the first step has all of them read, out of sight, while the animal stands as it did. And
// it ends the timers of a view that goes, without a word, so a step that's long overdue is one that will never come.
//
// To change it: STIRS is what one asleep does.

import { div } from "gpui-kit";
import { MOVES, drawingsOf, frameOf } from "./animal-moves.js";
import { animal, smallAnimal } from "./animals.js";
import { appIcon } from "./app-icon.js";
import { asleep } from "./figure.js";
import { ICON } from "./look.js";
import { isStill } from "./motion.js";
import { hushed } from "./quiet.js";
import { HQ_WEARS, isDrawn } from "./worn.js";

const RESTS = 600; // As long as the pointer rests before a card opens, for one with none.
const READS = 140, // As long as a step of the hills' clock.
  LOST = 1000; // How late a step is on the busiest computer.
const STIRS = { ms: 280, goes: Array(5).fill("peeks") };
// What the one that `wears` this animal does as it plays, or null for one that's none.
export const moveOf = (wears, sleeps = false) => (!isDrawn(wears) ? null : sleeps ? STIRS : MOVES[wears]);

export class Plays {
  constructor() {
    this.moves = new Map(); // What each row has, as its last draw said.
    this.on = new Map(); // Those that play, and how far along each is.
  }
  // Said by each draw of what moves. `move` is as in MOVES, or null for one that has none. `as` is null in the first step, with what's `next` to read.
  frame(id, move) {
    if (move) this.moves.set(id, move);
    else this.moves.delete(id);
    const play = this.playing(id);
    if (!play || !move) return null;
    return play.at < 0
      ? { as: null, on: 0, up: 0, next: drawingsOf(play) }
      : { ...frameOf(play.goes[play.at]), next: [] };
  }
  playing(id) {
    const play = this.on.get(id);
    if (play && Date.now() > play.due + LOST) this.on.delete(id);
    return this.on.get(id) ?? null;
  }
  // `draws(cx)` draws the row again. One that plays already goes on.
  begins(id, cx, draws) {
    const move = this.moves.get(id);
    if (!move || isStill() || this.playing(id)) return;
    const play = { goes: move.goes, at: -1, due: 0 };
    this.on.set(id, play);
    const next = (cx) => {
      const { goes, at } = play,
        same = goes.slice(at).findIndex((one) => String(one) !== String(goes[at])),
        lasts = at < 0 ? 1 : same < 0 ? goes.length - at : same,
        ms = at < 0 ? READS : lasts * move.ms;
      play.due = Date.now() + ms;
      cx.timer.after(ms, (cx) => {
        if (this.on.get(id) !== play) return;
        // A draw in the middle of a slide would make that stutter, and nobody looks at the animal then.
        if (hushed()) play.at = goes.length;
        else play.at += lasts;
        if (play.at >= goes.length) this.on.delete(id);
        else next(cx);
        draws(cx);
      });
    };
    next(cx);
  }
  // For a row whose view goes, and its timers with it.
  ends(id) {
    this.on.delete(id);
  }
  // Hears the pointer on what moves and has no card, like HQ's own place on Home, which `draws(cx)` draws again.
  rests(id, draws) {
    return (on, cx) => {
      const rest = (this.rest = on ? {} : null);
      if (on)
        cx.timer.after(RESTS, (cx) => {
          if (this.rest !== rest) return;
          this.begins(id, cx, draws);
          draws(cx);
        });
    };
  }
}

// `icon`, the small picture beside its name, and while it plays or sleeps the large drawings at half their size in its place, so each cell is one pixel. They
// go a little past its box and take no more room, and they stay where they are, or a horse would run into the name.
const HALF = { left: -0.5, top: 1.5, size: 15 };
// HQ's dragon is only its face there, and its whole body in that room would be somebody else, so it nods and blinks instead.
const BLINKS = "14-blinks";
function nods(icon, { as, up }) {
  const face = as?.endsWith("-c") ? smallAnimal(HQ_WEARS, ICON, BLINKS) : icon;
  return div()
    .relative()
    .size(ICON)
    .flex_none()
    .child(div().absolute().left(0).top(-up).child(face))
    .children(as ? [] : [smallAnimal(HQ_WEARS, ICON, BLINKS).absolute().opacity(0)]);
}
export function rowIcon(icon, wears, sleeps, moving) {
  const frame = moving(moveOf(wears, sleeps));
  if (wears === HQ_WEARS) return frame ? nods(icon, frame) : icon;
  const large = frame?.as ?? (sleeps && isDrawn(wears) ? "naps" : null); // Asleep it lies there, as it does on the hills.
  if (!frame && !large) return icon;
  return div()
    .relative()
    .size(ICON)
    .flex_none()
    .child(
      large
        ? div()
            .absolute()
            .left(HALF.left)
            .top(HALF.top - (frame?.up ?? 0))
            .size(HALF.size)
            .child(animal(wears, large, HALF.size))
        : icon,
    )
    .children(unseen(wears, frame, HALF.size));
}
// The drawings a move still has to have read, for what draws the animal.
export const unseen = (wears, frame, size, today = null) =>
  (frame?.next ?? []).map((as) => animal(wears, as, size, today).absolute().opacity(0));
// The icon of one agent as `dressedAs` gives it, in its row and at the top of its card. The third is how it stands, as `asleep` reads it (figure.js).
export const agentIcon = (t, program, { state, since = null, finished = null, sleeps = undefined }, moving) =>
  rowIcon(
    appIcon(program, ICON, t),
    program?.wears,
    program?.wears !== HQ_WEARS && asleep({ state, since, sleeps, finished }),
    moving,
  );
