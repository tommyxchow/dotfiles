// What an agent's little figure does on Home, where it stands on its step (home-agents.js). It's asleep once the agent
// has been idle for a while, and it holds still as it sleeps, since here only work moves. As it comes to a step it does what its animal does at work, twice,
// and then holds that still (animal-moves.js). Under your pointer one asleep opens an eye. When a job
// that took hours goes live it hops with its arms up, once, and only if you're there to see it. With less motion asked for
// it puts its arms up and stays on the ground. Who it is, what it does and wears and when it's asleep are in shared/figure.js, for the hills too.
//
// To change it: LONG is how long a job has to take to be worth a hop, and CHEERS who hops:
// "own" is the one whose work it was, and "all" every one that's awake, one after the other like a wave in a stadium.

import { div } from "gpui-kit";
import { MOVES, drawingsOf, stillOf } from "./shared/animal-moves.js";
import { CELL, drawAnimal } from "./shared/animals.js";
import { bodyOf, dressed, poseOf, waits, zs } from "./shared/figure.js";
import { holiday } from "./shared/holidays.js";
import { HELD, isStill } from "./shared/motion.js";
import { CHECKED_MS } from "./shared/steps-view.js";
import { lookOf } from "./shared/look.js";
import { changing, moveOf, otherOf, unseen } from "./shared/plays.js";
import { liveAs } from "./shared/animal-loop.js";
import { lengthOf } from "./shared/ship-times.js";

const LONG = 3 * 3_600_000,
  /** @type {string} */
  CHEERS = "own";
// Its second drawing is there for `ms`, twice, the first time so long after it set out.
const WORKS = { from: 480, ms: 260, apart: 520 };
// A walk to the next step. Slower than a control's motion, since nobody is waiting on it and it should be seen. The step it
// leaves gets its check first.
export const WALK = { duration: 600, delay: CHECKED_MS, easing: "ease-in-out" };
// After the walk to its last step, in ms from there: up and down, then a smaller one. Then its arms come down.
const AFTER_WALK = CHECKED_MS + 620,
  APART = 90,
  HOPS = [
    { high: 13, from: 0, ms: 170 },
    { high: 5, from: 350, ms: 110 },
  ],
  ARMS_DOWN = 1100;
// Its job is logged as live a moment before or after its step moves on. From when that's seen it waits at least this long to be on its last one, and then, as Home next draws, it hops where it stands.
const WAITS = 10_000;
const LASTS = AFTER_WALK + ARMS_DOWN + 12 * APART;

// When the newest long job of `name` went live, or of anyone's, or null. `entries` are the log's, newest first, and an entry's own time
// moves when its session says more about the same job, which isn't worth a second hop.
export const cheeredAt = (entries, name) =>
  entries.find(
    (entry) =>
      entry.kind === "shipped" &&
      entry.took &&
      lengthOf(entry.took) >= LONG &&
      (CHEERS === "all" || entry.by?.toLowerCase() === name.toLowerCase()),
  )?.took.live.at ?? null;

// `el`, shown from `from` to `to` while `on`, as two switches one inside the other. Without a `from` it's there at rest too, and
// without a `to` it stays to the end.
const between = (id, on, from, to, el) => {
  const shown = (name, is, delay) =>
    div()
      .id(`${id}-${name}`)
      .absolute()
      .inset_0()
      .opacity(is ? 1 : 0)
      .transition("opacity", on && delay !== null ? { duration: 1, delay } : HELD);
  return shown("from", from === null || on, from).child(shown("to", to === null || !on, to).child(el));
};

// One at work, `drawn` by the name of its drawing. What it moves between is only there while it does, and one draw before, since Herdr moves nothing it hasn't
// drawn yet. At rest these and the other poses were 600 of the 1,700 parts Herdr laid out for Home at each press (2026-12-25).
function works(t, { animal }, step, id, drawn) {
  const own = drawn("works"),
    pace = t.motion?.walks?.(`works-${id}`, step, { duration: WORKS.from + 2 * WORKS.apart }) ?? HELD;
  if (!animal || pace === HELD || isStill()) return own;
  const on = t.motion.here?.(`worked-${id}`) ?? true,
    still = stillOf(animal),
    others = drawingsOf(MOVES[animal]).filter((as) => as !== still),
    other = others.find((as) => !as.endsWith("-left")) ?? others[0], // It doesn't turn round, but a gorilla beats with one arm and then the other.
    [once, twice] = [0, 1].map((i) => WORKS.from + i * WORKS.apart),
    part = (name, from, to, as) => between(`${id}-works-${name}`, on, from, to, drawn(as));
  return div()
    .relative()
    .size_full()
    .children([
      part("first", null, once, still),
      part("once", once, once + WORKS.ms, other),
      part("again", once + WORKS.ms, twice, still),
      part("twice", twice, twice + WORKS.ms, other),
      part("last", twice + WORKS.ms, null, still),
    ]);
}

// Whether one hops now, for its work that went live, so nothing of it is laid over the page where it stands.
export const hopsNow = (t, id) => Date.now() - (t.motion?.places?.get(`hop-${id}`)?.since ?? 0) < LASTS;
// `body()` draws its icon as it is, `size` its square, `id` its own on this page, `card` its card's, `turn` its place among them, and `moving` says where in its move it is. `step` is the one its work is at, by its id, or null. What moves of
// one that `lives` is laid over it by the page (home-rings.js).
export function movingFigure(
  t,
  agent,
  body,
  {
    size,
    id,
    card,
    turn,
    entries,
    arrived = true,
    step = null,
    moving = (_move) => null,
    onLine = false,
    lives = false,
  },
) {
  const who = bodyOf(agent),
    faced = Boolean(who),
    box = div().relative().size(size).flex_none(),
    today = faced ? holiday() : null,
    drawn = (name) => dressed(t, who, name, body, size, today),
    pose = poseOf(agent),
    live = lives ? liveAs(who?.animal, pose) : null,
    stands = () =>
      onLine && who?.animal
        ? changing(t, id, pose, drawn, {
            cell: CELL,
            ...otherOf(live, liveAs(who.animal, pose), pose),
          })
        : pose === "works"
          ? works(t, who, step, id, drawn)
          : drawn(pose);
  const hop = `hop-${id}`,
    shipped = cheeredAt(entries, agent.name),
    fresh = (t.motion?.walks?.(`live-${id}`, shipped, { duration: WAITS }) ?? HELD) !== HELD;
  // Asked every time, or one that woke would hop for something it slept through.
  const pace =
      t.motion?.walks?.(hop, fresh && !arrived ? (t.motion.places.get(hop)?.place ?? null) : shipped, {
        duration: LASTS,
      }) ?? HELD,
    sleeps = pose === "nap",
    cheers = !sleeps && pace !== HELD;
  // Its own move, once, as the card you rest on it for comes up (shared/plays.js). Asleep it only opens an eye, as it does the moment you point at it.
  const frame = live && !sleeps ? null : moving(moveOf(who?.animal, sleeps));
  if (sleeps) {
    const peeks = Boolean(t.motion?.has(card) || t.motion?.has(`${card}-lift`));
    return box
      .child(faced ? (peeks ? drawn("peek") : stands()) : body())
      .children(peeks ? [] : zs(size, today, lookOf(t).faint));
  }
  if (!cheers && frame?.as)
    return box.child(
      div()
        .absolute()
        .left(CELL * frame.on)
        .top(-CELL * frame.up)
        .size(size)
        .child(drawAnimal(who.animal, frame.as, size, today)),
    );
  if (!cheers)
    return box
      .child(faced ? stands() : body())
      .children(unseen(who?.animal, frame, size, today))
      .children(faced && pose === "sits" ? [waits(size, today, lookOf(t).faint)] : []);
  // Its other poses and what it hops in are there from one draw before the hop, as those of its work are.
  const hops = t.motion.here?.(`hops-${id}`) ?? true;
  const late = AFTER_WALK + (CHEERS === "all" ? turn * APART : 0),
    down = late + ARMS_DOWN;
  const posed = faced
    ? [
        between(`${id}-stands`, hops, null, late, stands()),
        between(`${id}-cheers`, hops, late, down, drawn("cheer")),
        between(`${id}-stood`, hops, down, null, stands()),
      ]
    : [body()];
  if (isStill()) return box.children(posed);
  // Each hop is two moves on two boxes, one slowing down on its way up and one speeding up on its way down.
  const moved = (name, to, ms, delay, easing, el) =>
    div()
      .id(`${id}-${name}`)
      .absolute()
      .left(0)
      .size(size)
      .top(hops ? to : 0)
      .transition("top", hops ? { duration: ms, delay, easing } : HELD)
      .children(el);
  return box.children(
    HOPS.reduce(
      (el, { high, from, ms }, i) => [
        moved(`up-${i}`, -high, ms, late + from, "ease-out", [
          moved(`down-${i}`, high, ms, late + from + ms, "ease-in", el),
        ]),
      ],
      posed,
    ),
  );
}
