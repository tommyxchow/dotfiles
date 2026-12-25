// What an agent's little character does on its card, where it stands on its steps (home-cards.js). It's asleep once the agent
// has been idle for a while, and it holds still as it sleeps, since here only work moves. Under your pointer it opens one eye. When a job
// that took hours goes live it hops with its arms up, once, and only if you're there to see it. With less motion asked for
// it puts its arms up and stays on the ground. Who it is, what it wears and holds and when it's asleep are in shared/figure.js, for the hills too.
//
// To change it: LONG is how long a job has to take to be worth a hop, and CHEERS who hops:
// "own" is the one whose work it was, and "all" every one that's awake, one after the other like a wave in a stadium.

import { div } from "gpui-kit";
import { CHARACTERS, asleep, dressed, inHand, zs } from "./shared/figure.js";
import { holiday } from "./shared/holidays.js";
import { HELD, isStill } from "./shared/motion.js";
import { CHECKED_MS } from "./shared/steps-view.js";
import { lookOf } from "./shared/look.js";
import { lengthOf } from "./shared/ship-times.js";

const LONG = 3 * 3_600_000,
  /** @type {string} */
  CHEERS = "own";
// As it comes to a step it uses that twice, down and up again, and then holds it still.
const USES = { low: 4, ms: 130, from: 480, apart: 300 };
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

function holds(t, tool, who, { size, id }) {
  const { left, top, el: own } = inHand(tool, who, size),
    pace = t.motion?.walks?.(`tool-${id}`, tool, { duration: USES.from + 2 * USES.apart }) ?? HELD,
    // What it moves in is only there while it's used, and one draw before, since Herdr moves nothing it hasn't drawn yet. At rest these and
    // the other poses were 600 of the 1,700 parts Herdr laid out for Home at each press (2026-12-25).
    used = pace !== HELD && !isStill(),
    uses = used && (t.motion.here?.(`used-${id}`) ?? true);
  // Each use is two moves on two boxes, one down and one up again, as a hop is.
  const moved = (name, to, delay, easing, el) =>
    div()
      .id(`${id}-tool-${name}`)
      .absolute()
      .left(0)
      .top(uses ? to : 0)
      .transition("top", uses ? { duration: USES.ms, delay, easing } : HELD)
      .child(el);
  return div()
    .absolute()
    .left(left)
    .top(top)
    .child(
      !used
        ? own
        : [0, 1].reduce((el, i) => {
            const from = USES.from + i * USES.apart;
            return moved(
              `up-${i}`,
              -USES.low,
              from + USES.ms,
              "ease-out",
              moved(`down-${i}`, USES.low, from, "ease-in", el),
            );
          }, own),
    );
}

// `body()` draws its icon as it is, `size` its square, `id` its own on this page, `card` its card's, and `turn` its place among them. `tool` is the step it works on, by its id, or null.
export function character(t, agent, body, { size, id, card, turn, entries, arrived = true, tool = null }) {
  const who = CHARACTERS[agent.app?.icon],
    faced = Boolean(who),
    box = div().relative().size(size).flex_none(),
    today = faced ? holiday() : null,
    drawn = (name) => dressed(t, who, name, body, size, today, agent.wears),
    stands = () => {
      const own = drawn("stands");
      return tool && faced
        ? div()
            .relative()
            .size_full()
            .child(own)
            .child(holds(t, tool, who, { size, id }))
        : own;
    };
  const hop = `hop-${id}`,
    live = cheeredAt(entries, agent.name),
    fresh = (t.motion?.walks?.(`live-${id}`, live, { duration: WAITS }) ?? HELD) !== HELD;
  // Asked every time, or one that woke would hop for something it slept through.
  const pace =
      t.motion?.walks?.(hop, fresh && !arrived ? (t.motion.places.get(hop)?.place ?? null) : live, {
        duration: LASTS,
      }) ?? HELD,
    sleeps = asleep(agent),
    cheers = !sleeps && pace !== HELD;
  if (sleeps) {
    const peeks = Boolean(t.motion?.has(card) || t.motion?.has(`${card}-lift`));
    return box
      .child(faced ? drawn(peeks ? "peek" : "nap") : body())
      .children(peeks ? [] : zs(size, today, lookOf(t).faint));
  }
  if (!cheers) return box.child(faced ? stands() : body());
  // Its other poses and what it hops in are there from one draw before the hop, as its tool's are (`holds`).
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
