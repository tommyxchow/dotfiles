// An animal's own move, played once as the card of its row comes up (hover-card.js): on the row and in the card. Between hovers
// the sidebar and Home give one animal at a time a short turn, from the ticks they already have.
//
// A row says in its draw which move it has (`frame`), and hears which drawing of it to show, or null for how it is at rest. The pointer that leaves
// doesn't cut one off: it goes on to its end, a second or three later. One that needs you keeps its mark as it does, and one asleep, which lies there, only opens an eye.
//
// Herdr shows nothing for a drawing it still has to read, so the first step has all of them read, out of sight, while the animal stands as it did. And
// it ends the timers of a view that goes, without a word, so a step that's long overdue is one that will never come.
//
// To change it: STIRS is what one asleep does.

import { div } from "gpui-kit";
import { window } from "herdr";
import { MOVES, drawingsOf, frameOf } from "./animal-moves.js";
import { drawAnimal, nearIn, smallAnimal } from "./animals.js";
import { appIcon } from "./app-icon.js";
import { animalPose, asleep, poseOf } from "./figure.js";
import { ICON_GAP, blankLeft, blankRight } from "./ink.js";
import { ICON, textStyle, typeSize } from "./look.js";
import { PICK, isStill } from "./motion.js";
import { markFirst } from "./program-mark.js";
import { hushed, sliding } from "./quiet.js";
import { HQ_ANIMAL, isDrawn } from "./agent-animals.js";

const RESTS = 600; // As long as the pointer rests before a card opens, for one with none.
const READS = 140, // As long as a step of the hills' clock.
  LOST = 1000; // How late a step is on the busiest computer.
const STIRS = { ms: 280, goes: Array(5).fill("peeks") };
// One turn across both panels. Leave a beat of stillness after it, and at least ten seconds before the same animal goes again.
const turns = (globalThis.tcAnimalTurns ??= { next: 0, last: null, waiting: false }),
  AGAIN = 10_000,
  APART = 1500;
const watching = () => {
  const here = window();
  return here?.visible && here.active && !isStill() && !sliding();
};
// What this animal does as it plays, or null for one that's none.
export const moveOf = (animal, sleeps = false) => (!isDrawn(animal) ? null : sleeps ? STIRS : MOVES[animal]);

export class Plays {
  constructor() {
    this.moves = new Map(); // What each row has, as its last draw said.
    this.on = new Map(); // Those that play, and how far along each is.
    this.listed = new Set(); // Rows on screen, including those whose own view didn't need to draw this time.
    this.turns = new Map();
    this.panel = Symbol();
  }
  offer(id, animal, pose) {
    const was = this.turns.get(id);
    if (was?.animal === animal && was?.pose === pose) return;
    if (this.on.get(id)?.automatic) this.ends(id);
    if (!isDrawn(animal) || animal === HQ_ANIMAL || (pose !== "works" && pose !== "looks")) {
      this.turns.delete(id);
      return;
    }
    this.turns.set(id, { animal, pose, due: Date.now() + AGAIN });
  }
  tick(cx, draws, visible = (_id) => true) {
    const now = Date.now();
    if (!this.turns.size || !watching()) return;
    // Home asks once a second, the sidebar four times. Leave Home a tick if it asked during the last turn.
    const last = turns.last === this.panel;
    if (last && now < turns.next + (turns.waiting ? 1000 : 0)) return;
    for (const id of this.on.keys()) if (this.playing(id)) return;
    let next;
    for (const [id, turn] of this.turns) {
      if (!this.listed.has(id)) this.turns.delete(id);
      else if (turn.due <= now && (!next || turn.due < next.turn.due) && visible(id)) next = { id, turn };
    }
    if (!next) return;
    if (now < turns.next) {
      turns.waiting = true;
      return;
    }
    const { id, turn } = next,
      // Just the contrasting drawing, with no travel. Hover still plays the whole move.
      as = turn.pose === "looks" ? "stands" : drawingsOf(MOVES[turn.animal])[1];
    turns.next = now + APART;
    turns.last = this.panel;
    turns.waiting = false;
    turn.due = now + AGAIN;
    const redraw = (cx) => draws(cx, id);
    this.begins(id, cx, redraw, { ms: turn.pose === "looks" ? 700 : 420, goes: [as] });
    redraw(cx);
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
  begins(id, cx, draws, automatic = null) {
    const move = automatic ?? this.moves.get(id);
    if (!move || isStill() || (this.playing(id) && !this.on.get(id).automatic)) return;
    const play = { goes: move.goes, at: -1, due: 0, automatic: Boolean(automatic) };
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
        if (play.automatic && !this.listed.has(id)) return this.ends(id);
        if (hushed() || isStill() || (play.automatic && !watching())) play.at = goes.length;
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
  const face = as?.endsWith("-c") ? smallAnimal(HQ_ANIMAL, ICON, BLINKS) : icon;
  return div()
    .relative()
    .size(ICON)
    .flex_none()
    .child(div().absolute().left(0).top(-up).child(face))
    .children(as ? [] : [smallAnimal(HQ_ANIMAL, ICON, BLINKS).absolute().opacity(0)]);
}
export function rowIcon(icon, animal, sleeps, moving) {
  const frame = moving(moveOf(animal, sleeps));
  if (animal === HQ_ANIMAL) return frame ? nods(icon, frame) : icon;
  const large = frame?.as ?? (sleeps && isDrawn(animal) ? "naps" : null); // Asleep it lies there, as it does on the hills.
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
            .child(drawAnimal(animal, large, HALF.size))
        : icon,
    )
    .children(unseen(animal, frame, HALF.size));
}
// The drawings a move still has to have read, for what draws the animal.
export const unseen = (animal, frame, size, today = null) =>
  (frame?.next ?? []).map((as) => drawAnimal(animal, as, size, today).absolute().opacity(0));
// The icon of one agent as `withAnimal` gives it, in its row and at the top of its card. The third is how it stands, as `asleep` reads it (figure.js).
export const agentIcon = (t, program, { state, since = null, finished = null, sleeps = undefined }, moving) =>
  rowIcon(
    appIcon(program, ICON, t),
    program?.animal,
    program?.animal !== HQ_ANIMAL && asleep({ state, since, sleeps, finished }),
    moving,
  );

// Keep the old drawing while the next one loads, then let Herdr fade between them. Both have the same box and feet.
export function changing(t, id, pose, draw) {
  const motion = t.motion;
  if (!id || !motion?.key || isStill()) return draw(pose);
  const key = `pose-${id}`,
    it = motion.key(key);
  if (pose !== it.pose) Object.assign(it, { before: it.pose, pose, at: Date.now() });
  if (!it.before || Date.now() - it.at > 240) return draw(pose);
  const on = motion.here(`${key}-${pose}`),
    layer = (name, show) =>
      div()
        .id(`${key}-${name}`)
        .absolute()
        .inset_0()
        .opacity(show ? 1 : 0)
        .transition("opacity", PICK)
        .child(draw(name));
  return div().relative().size_full().child(layer(it.before, !on)).child(layer(pose, on));
}

// Puts `rowAnimal` on its row's line by what's drawn as it stands, or as it faces or watches you, and not by each step of a move, or it would walk on
// the spot. A wide one, like a horse, keeps its tail's last pixel past the line, or its nose would be at the name: `CLEAR` px stay free before that.
const CLEAR = 4;
export function rowFirst(program, agent) {
  const { animal = null } = program;
  if (!isDrawn(animal) || animal === HQ_ANIMAL) return markFirst(program);
  const pose = animalPose(agent, poseOf(agent)),
    near = nearIn(animal, pose, HALF.size);
  if (near !== null) {
    // Those that swim face you out of a splash as wide as the icon and the room after it, so that goes past the line too, for 3px at the name.
    const wide = HALF.size - 2 * near,
      past = Math.min(0, ICON + ICON_GAP - 3 - wide);
    return (el) => el.relative().left(past - Math.round(HALF.left + near));
  }
  const drawn = `animal-${animal}-${pose === "looks" ? pose : "stands"}.svg`;
  const by = Math.min(-blankLeft(drawn), Math.max(0, ICON_GAP - CLEAR + blankRight(drawn)));
  // At work a penguin has its wings out, which are 2 wider than it stands.
  return (el) => el.relative().left(pose === "works" ? Math.max(-1, by) : by);
}

// Only a list row opts in. The icon in a card keeps its own hover drawing.
export function rowAnimal(t, program, agent, cards = null, id = null) {
  const animal = program?.animal,
    pose = animalPose(agent, poseOf(agent)),
    moving = cards ? cards.moving(id) : () => null;
  cards?.plays.offer(id, animal, pose);
  if (!isDrawn(animal) || animal === HQ_ANIMAL) return agentIcon(t, program, agent, moving);
  const frame = moving(moveOf(animal, pose === "nap")),
    draw = (name) => drawAnimal(animal, name, HALF.size);
  return div()
    .relative()
    .size(ICON)
    .flex_none()
    .child(
      div()
        .absolute()
        .left(HALF.left)
        .top(HALF.top - (frame?.up ?? 0))
        .size(HALF.size)
        .child(frame?.as ? draw(frame.as) : changing(t, id, pose, draw)),
    )
    .children(unseen(animal, frame, HALF.size))
    .when(pose === "nap" && !frame?.as, (el) =>
      el.child(
        div()
          .absolute()
          .right(-2)
          .top(-4)
          .text_size(typeSize.smallSleep)
          .line_height(1)
          .map(textStyle.emphasis)
          .text_color(t.muted)
          .child("z"),
      ),
    );
}
