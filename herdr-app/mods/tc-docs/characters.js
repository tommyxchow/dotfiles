// What an agent's little character does on its card, where it stands on its steps (home-cards.js). It's asleep once the agent
// has been idle for a while, and it holds still as it sleeps, since here only work moves. Under your pointer it opens one eye. When a job
// that took hours goes live it hops with its arms up, once, and only if you're there to see it. With less motion asked for
// it puts its arms up and stays on the ground.
//
// To change it: DOZES is how long until it falls asleep, LONG how long a job has to take to be worth a hop, and CHEERS who hops:
// "own" is the one whose work it was, and "all" every one that's awake, one after the other like a wave in a stadium.

import { div, image } from "gpui-kit";
import { HELD, isStill } from "./shared/motion.js";
import { lookOf } from "./shared/look.js";
import { lengthOf } from "./shared/ship-times.js";

const DOZES = 5 * 60_000, LONG = 3 * 3_600_000, CHEERS = "own";
// The one with a face. Any other harness's icon has the hop and the zs.
const FACE = "icons/claude.svg", pose = (name) => `mods/tc-docs/claude-${name}.svg`;
const RESTS = new Set(["idle", "shipped"]);
// After the walk to its last step, in ms from there: up and down, then a smaller one. Then its arms come down.
const AFTER_WALK = 620, APART = 90, HOPS = [{ high: 13, from: 0, ms: 170 }, { high: 5, from: 350, ms: 110 }], ARMS_DOWN = 1100;
const LASTS = AFTER_WALK + ARMS_DOWN + 12 * APART;

export const asleep = ({ state, since, finished }, now = Date.now()) => RESTS.has(state) && now - Math.max(since ?? 0, state === "shipped" ? finished?.at ?? 0 : 0) > DOZES && Boolean(since ?? finished);
// When the newest long job of `name` went live, or of anyone's, or null. `entries` are the log's, newest first, and an entry's own time
// moves when its session says more about the same job, which isn't worth a second hop.
export const cheeredAt = (entries, name) => entries.find((entry) => entry.kind === "shipped" && entry.took && lengthOf(entry.took) >= LONG && (CHEERS === "all" || entry.by?.toLowerCase() === name.toLowerCase()))?.took.live.at ?? null;

// `el`, shown from `from` to `to` while `on`, as two switches one inside the other. Without a `from` it's there at rest too, and
// without a `to` it stays to the end.
const between = (id, on, from, to, el) => {
  const shown = (name, is, delay) => div().id(`${id}-${name}`).absolute().inset_0().opacity(is ? 1 : 0).transition("opacity", on && delay !== null ? { duration: 1, delay } : HELD);
  return shown("from", from === null || on, from).child(shown("to", to === null || !on, to).child(el));
};

// `body()` draws its icon as it is, `size` its square, `id` its own on this page, `card` its card's, and `turn` its place among them.
export function character(t, agent, body, { size, id, card, turn, entries }) {
  const faced = agent.app?.icon === FACE, box = div().relative().size(size).flex_none(), drawn = (name) => image(pose(name)).size(size);
  // Asked every time, or one that woke would hop for something it slept through.
  const pace = t.motion?.walks?.(`hop-${id}`, cheeredAt(entries, agent.name), { duration: LASTS }) ?? HELD, sleeps = asleep(agent), hops = !sleeps && pace !== HELD;
  if (sleeps) {
    const peeks = Boolean(t.motion?.has(card) || t.motion?.has(`${card}-lift`)), z = (px, left, top) => div().absolute().left(left).top(top).text_size(px).line_height(1).font_semibold().text_color(lookOf(t).faint).child("z");
    return box.child(faced ? drawn(peeks ? "peek" : "nap") : body()).children(peeks ? [] : [z(9, size - 5, -1), z(11, size + 1, -9)]);
  }
  const late = AFTER_WALK + (CHEERS === "all" ? turn * APART : 0), down = late + ARMS_DOWN;
  const posed = faced ? [between(`${id}-stands`, hops, null, late, body()), between(`${id}-cheers`, hops, late, down, drawn("cheer")), between(`${id}-stood`, hops, down, null, body())] : [body()];
  if (isStill()) return box.children(posed);
  // Each hop is two moves on two boxes, one slowing down on its way up and one speeding up on its way down.
  const moved = (name, to, ms, delay, easing, el) => div().id(`${id}-${name}`).absolute().left(0).size(size).top(hops ? to : 0).transition("top", hops ? { duration: ms, delay, easing } : HELD).children(el);
  return box.children(HOPS.reduce((el, { high, from, ms }, i) => [moved(`up-${i}`, -high, ms, late + from, "ease-out", [moved(`down-${i}`, high, ms, late + from + ms, "ease-in", el)])], posed));
}
