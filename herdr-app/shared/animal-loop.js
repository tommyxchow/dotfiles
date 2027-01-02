// An animal at work goes on with it for as long as its agent does, in the agents list: the dog digs, the horse gallops, the octopus juggles. Its drawing there
// is `busy`, which has all that holds still, and the rest are bits of it that come and go, each a slot over a wheel that Herdr turns by itself
// (turning.js). So none of it draws the sidebar again, as long as the bits are in the panel's own view: a list puts them over its row.
//
// herdr-app/animal-loops.mjs is where each of them is drawn, and made from it are `loop-bits.js` and the drawings.

import { div } from "gpui-kit";
import { WHEEL, wheelFile } from "./animal-moves.js";
import { cornerOf } from "./animals.js";
import { LOOPS } from "./loop-bits.js";
import { hash } from "./markdown.js";
import { isStill } from "./motion.js";
import { allTurning, gathered } from "./turning.js";

// Which drawing one in a list has under its bits for a pose of figure.js, or null for a pose, or somebody, that holds still.
const LIVE = { works: "busy", faces: "waving", nap: "naps" };
export const liveAs = (animal, pose) => (Object.hasOwn(LOOPS.busy, animal ?? "") ? (LIVE[pose] ?? null) : null);

// How many times as large a wheel is where a cell is `px` wide and a turn takes `ms`, so a bit of any loop is all there in about two frames.
const wheelTimes = (px, ms) => px * Math.max(1, Math.round(ms / FAST));
const FAST = 1440;
const isOnFirst = (when, from) => when[(when.length - from) % when.length] === "1";
// The bits over its drawing `as` in a square of `size`, each where it belongs from that square's corner. `id` is whose it is, so no two go in step. One that's `held`, or with
// less motion asked for, has its first picture. An animal with no such loop has none, and stands still: an agent can turn into one while it works, as HQ does.
export function loopBits(animal, as, size, id, held = false) {
  const loop = LOOPS[as]?.[animal];
  if (!loop) return [];
  const { ms, bits } = loop,
    { left, top, px } = cornerOf(animal, size),
    late = (Number.parseInt(hash(`loop ${id}`), 36) % 12) / 12,
    large = wheelTimes(px, ms),
    placed = ([x, y, wide, tall], el) =>
      el
        .absolute()
        .left(left + x * px)
        .top(top + y * px)
        .w(wide * px)
        .h(tall * px);
  if (held || isStill())
    return bits.filter(([, , , , , when, from]) => isOnFirst(when, from)).map((bit) => placed(bit, div()).bg(bit[4]));
  const key = [animal, as, size, late].join();
  let all = worked.get(key);
  if (!all) {
    if (worked.size >= KEEPS) worked.clear();
    all = gathered(
      bits.map(([x, y, wide, tall, color, when, from]) => ({
        file: wheelFile(when),
        size: WHEEL.size * large,
        far: WHEEL.far * large,
        left: left + x * px,
        top: top + y * px,
        wide: wide * px,
        tall: tall * px,
        color,
        ms,
        turned: (from / when.length + late) % 1,
      })),
    );
    worked.set(key, all);
  }
  return allTurning(all);
}
// Where the bits go, worked out once for each that moves: at every draw it was a quarter of what the agents list takes (2027-01-02).
const worked = new Map(),
  KEEPS = 64;
// The rings one at work in the water makes on it, in step with what it does, for where it has a pond around it (tc-docs/home-rings.js).
export const ringsBy = (animal, size, id) => (LOOPS.rings[animal] ? loopBits(animal, "rings", size, id) : []);
