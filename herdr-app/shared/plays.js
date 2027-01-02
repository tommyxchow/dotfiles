// An animal's own move, played once as the card of its row comes up (hover-card.js): on the row and in the card. What one does
// by itself, for as long as it's at work, needs you or sleeps, is in animal-loop.js.
//
// A row says in its draw which move it has (`frame`), and hears which drawing of it to show, or null for how it is at rest. The pointer that leaves
// doesn't cut one off: it goes on to its end, a second or three later. One that needs you keeps its mark as it does, and one asleep, which lies there, only opens an eye.
//
// Herdr shows nothing for a drawing it still has to read, so the first step has all of them read, out of sight, while the animal stands as it did. And
// it ends the timers of a view that goes, without a word, so a step that's long overdue is one that will never come.
//
// To change it: STIRS is what one asleep does.

import { div } from "gpui-kit";
import { liveAs, loopBits } from "./animal-loop.js";
import { MOVES, drawingsOf, frameOf } from "./animal-moves.js";
import { drawAnimal, smallAnimal } from "./animals.js";
import { appIcon } from "./app-icon.js";
import { DOTS, Z_LARGE, inBlocks, poseOf } from "./figure.js";
import { ICON_GAP, blankLeft, blankRight } from "./ink.js";
import { ICON } from "./look.js";
import { isStill } from "./motion.js";
import { markFirst } from "./program-mark.js";
import { hushed } from "./quiet.js";
import { HQ_ANIMAL, isDrawn } from "./agent-animals.js";

const RESTS = 600; // As long as the pointer rests before a card opens, for one with none.
const READS = 140, // As long as a step of the hills' clock.
  LOST = 1000; // How late a step is on the busiest computer.
const STIRS = { ms: 280, goes: Array(5).fill("peeks") };
// What this animal does as it plays, or null for one that's none.
export const moveOf = (animal, sleeps = false) => (!isDrawn(animal) ? null : sleeps ? STIRS : MOVES[animal]);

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
        if (hushed() || isStill()) play.at = goes.length;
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
const HALF = { left: 0, top: 1, size: 15 };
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
// `pose` is how an animal stands for how its agent is (figure.js), or null for the small one beside a name alone, and `left` how far over that starts.
export function rowIcon(icon, animal, pose, moving, left = 0) {
  const frame = moving(moveOf(animal, pose === "nap"));
  if (animal === HQ_ANIMAL) return frame ? nods(icon, frame) : icon;
  const large = frame?.as ?? (isDrawn(animal) ? pose : null);
  if (!frame && !large) return icon;
  return div()
    .relative()
    .size(ICON)
    .flex_none()
    .child(
      large
        ? div()
            .absolute()
            .left(HALF.left + left)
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
// The icon of one agent as `withAnimal` gives it, at the top of its card and in a row of the cloud's: as it stands in the agents list, and still. The third is how
// its agent is, as `poseOf` reads it (figure.js).
export function agentIcon(t, program, agent, moving) {
  const animal = program?.animal,
    icon = appIcon(program, ICON, t);
  return animal === HQ_ANIMAL || !isDrawn(animal)
    ? rowIcon(icon, animal, null, moving)
    : rowIcon(icon, animal, poseOf(agent), moving, inFrom(animal, agent));
}

// From one pose to the next it ducks by one of its pixels, and lands in the new one from two up. Never both at once, which a fade would show. Both have the
// same box and feet, and the next is there unseen for a draw first, to be loaded. `cell` is how large one of its pixels is. `live` is the drawing of a pose
// that has bits laid over it. They don't move with it, so it comes without a duck, and as it goes its whole drawing lies over it in their place.
const DUCKS = 70,
  LANDS = 110;
export function changing(t, id, pose, draw, { cell = 1, live = null, other = null } = {}) {
  const motion = t.motion,
    shown = live ?? pose;
  if (!id || !motion?.key || isStill()) return draw(shown);
  const key = `pose-${id}`,
    it = motion.key(key),
    // `other` is the drawing this one turns into without a new pose, as its bits come or go, which is read by then.
    ready = (el) =>
      other
        ? div()
            .relative()
            .size_full()
            .child(el)
            .child(div().absolute().left(0).top(0).size_full().opacity(0).child(draw(other)))
        : el;
  if (pose !== it.pose) Object.assign(it, { before: it.pose, was: it.live, pose, at: Date.now() });
  it.live = live;
  if (!it.before || Date.now() - it.at > DUCKS + LANDS + 60) return ready(draw(shown));
  const on = motion.here(`${key}-${shown}`);
  if (live && on) return ready(draw(live));
  const layer = (names, show, top, how) =>
    div()
      .id(`${key}-${names.at(-1)}`)
      .absolute()
      .left(0)
      .top(top)
      .size_full()
      .opacity(show ? 1 : 0)
      .transition("opacity", { duration: 1, delay: DUCKS })
      .transition("top", how)
      .children(names.map((name) => div().absolute().left(0).top(0).size_full().child(draw(name))));
  return div()
    .relative()
    .size_full()
    .child(
      layer(it.was ? [it.was, it.before] : [it.before], !on, on ? cell : 0, { duration: DUCKS, easing: "ease-out" }),
    )
    .child(layer([shown], on, on || live ? 0 : -2 * cell, { duration: LANDS, delay: DUCKS, easing: "ease-in" }));
}

// Puts `rowAnimal` on its row's line by what's drawn as it stands, or as it faces or watches you, and not by each step of a move, or it would walk on
// the spot. A wide one, like a horse, keeps its tail's last pixel past the line, or its nose would be at the name: `CLEAR` px stay free before that.
const CLEAR = 4,
  // Asleep it lies there, which is wider than it stands.
  OWN_LINE = { sits: "sits", rests: "rests", stuck: "stuck", faces: "faces", nap: "naps" };
export function rowFirst(program, agent) {
  const { animal = null } = program;
  if (!isDrawn(animal) || animal === HQ_ANIMAL) return markFirst(program);
  const by = inFrom(animal, agent);
  return (el) => el.relative().left(by);
}
function inFrom(animal, agent) {
  const pose = poseOf(agent);
  const drawn = `animal-${animal}-${OWN_LINE[pose] ?? "stands"}.svg`,
    by = Math.min(-blankLeft(drawn), Math.max(0, ICON_GAP - CLEAR + blankRight(drawn)));
  // At work a penguin has its wings out, which are 2 wider than it stands.
  return pose === "works" ? Math.max(-1, by) : by;
}
// How `changing` has the pose `doing`: as `live`, which is null while nothing lies over it, where it `can` be that.
export const otherOf = (live, can, doing) => ({ live, other: live ? doing : can });
// What goes on and on of one at work, and what moves of one that needs you or sleeps (animal-loop.js), for a list to lay over its row where
// `rowAnimal` drew it as one that `isLive`, or null. The icon's box starts `top` down the row and `left` in.
// `t` is the list's, and with it what moves changes one draw after the state does, as the drawing under it does (`changing`).
export function workOver(program, agent, id, { left, top, held = false, t = null }) {
  const animal = program?.animal,
    now = liveAs(animal, poseOf(agent)),
    it = t?.motion?.key?.(`does-${id}`) ?? {};
  if (!("as" in it) || isStill() || t.motion.here(`does-${id}-${now}`)) it.as = now;
  const bits = it.as ? loopBits(animal, it.as, HALF.size, id, held) : [];
  if (!bits.length) return null;
  return div()
    .id(`does-${id}`)
    .absolute()
    .left(left + inFrom(animal, agent) + HALF.left)
    .top(top + HALF.top)
    .size(HALF.size)
    .children(bits);
}

// Over the head of one that waits, where one asleep has its z: three dots, as its mark has them.
const dots = (color) => inBlocks(DOTS, color, 2).right(-2).top(-4);

// What moves by itself there and so has no move of its own under the pointer.
const HAS_OWN = new Set(["busy", "waving"]);
// Only a list row opts in. The icon in a card keeps its own hover drawing. One that `isLive` has `workOver` laid over it, and goes on with that as its card comes up.
export function rowAnimal(t, program, agent, cards = null, id = null, isLive = false) {
  const animal = program?.animal,
    doing = poseOf(agent),
    pose = (isLive && liveAs(animal, doing)) || doing,
    moving = cards && !HAS_OWN.has(pose) ? cards.moving(id) : () => null;
  if (!isDrawn(animal) || animal === HQ_ANIMAL) return agentIcon(t, program, agent, moving);
  const frame = moving(moveOf(animal, doing === "nap")),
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
        .child(
          frame?.as
            ? draw(frame.as)
            : changing(t, id, doing, draw, otherOf(pose === doing ? null : pose, liveAs(animal, doing), doing)),
        ),
    )
    .children(unseen(animal, frame, HALF.size))
    .when(doing === "sits" && !frame?.as, (el) => el.child(dots(t.muted)))
    .when(doing === "nap" && !frame?.as, (el) => el.child(inBlocks(Z_LARGE, t.muted, 1).right(-2).top(-4)));
}
