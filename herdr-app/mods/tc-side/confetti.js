// Confetti as the Inbox clears, once a day: it bursts out of the check beside "Nothing needs you", behind the words, and
// lands on the Inbox's bottom line. There it stays, still, until something needs you again, which sweeps it up for the day.
// One question that came alone is no pile to be proud of: clearing it leaves the check, and the day's confetti for later.
// It isn't thrown while an agent's work has gone wrong. With the sidebar folded, another app in front or less motion asked for,
// it's just lying there.
//
// To change it: AT_LEAST is how many things you have to deal with, from one empty Inbox to the next, STAYS whether it stays, PIECES how
// many there are, and COLORS theirs. Red isn't one: here it means something needs you.

import { div, svg } from "gpui-kit";
import { shared, window } from "herdr";
import { dayOf } from "./shared/activity.js";
import { DRIFT, HELD, NEXT, isStill } from "./shared/motion.js";
import { MARKS } from "./shared/work-states.js";

const AT_LEAST = 2,
  STAYS = true,
  PIECES = 34,
  COLORS = ["finished", "working", "link", "decided"];
// A scrap of paper seen flat, then the ones that landed at an angle, as drawings, since Herdr can't turn a box.
const SHAPES = ["flat", "flat", "flat", "dot", "tilt-1", "tilt-2", "curl"];
const UP = 230,
  OUT = { duration: 60 },
  GONE = { duration: 500, delay: 1500, easing: "ease-out" };
// Until every piece is down. From then on none of them glides, or a wider sidebar would set them off again.
const LANDS = 1300;
const KEY = "confetti",
  DEALT = "confetti-dealt",
  kept = (key) => {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  },
  saved = () => kept(KEY);

// Numbers from 0 to 1 that come out the same all day, so what lies there never moves between two draws.
function dice(day) {
  let n = [...day].reduce((sum, letter) => Math.imul(sum, 31) + letter.charCodeAt(0), 7);
  return () => {
    n = (Math.imul(n ^ (n >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0;
    return ((n ^ (n >>> 13)) >>> 0) / 2 ** 32;
  };
}
// Where each piece goes in a box `width` wide, from `x`: most to the right, where the room is.
export function pieces(day, width, x) {
  const roll = dice(day);
  return Array.from({ length: PIECES }, (_, i) => {
    const shape = SHAPES[Math.floor(roll() * SHAPES.length)],
      back = roll() < 0.18,
      far = back ? -roll() * (x - 10) : 14 + roll() ** 1.25 * (width - x - 34);
    const wide = { flat: 5 + Math.round(roll() * 2), dot: 4 }[shape] ?? 8,
      high = { flat: 3, dot: 4 }[shape] ?? 8;
    return {
      shape,
      wide,
      high,
      color: COLORS[i % COLORS.length],
      to: Math.round(x + far),
      rise: Math.round(3 + roll() * 17),
      lies: roll() < 0.2 ? 2 : 0,
      across: Math.round(620 + roll() * 480),
      falls: Math.round(340 + roll() * 440),
      late: Math.round(roll() * 70),
    };
  });
}

export class Confetti {
  constructor() {
    this.kept = saved();
    this.asked = false;
    this.air = null;
    this.thrownAt = this.sweptAt = -Infinity;
    this.here = new Map();
    this.gone = new Map(); // What asks for you, and what stopped without it being known yet whether you dealt with it, by key.
    this.went = new Set(); // Whose answer is known to have gone, since its question can be off the board by then with nothing left to ask.
    this.dealt = new Map(kept(DEALT) ?? []); // What you have since the Inbox was last empty, as key -> its doc's path. It outlives a reload.
  }
  keep(kept) {
    this.kept = kept;
    localStorage.setItem(KEY, JSON.stringify(kept));
  }

  sent(key) {
    this.went.add(key);
  }
  // What of `items`, all that asks for you now, is no longer there and was dealt with. While an answer is `going` it may still come back.
  // One that's now asked in another row, as `isSame` says, is counted as that one goes.
  count(items, isDealtWith, going, isSame = () => false) {
    const before = [...this.dealt.keys()].join("\n"),
      now = new Map(items.map((item) => [item.key, item]));
    for (const [key, item] of this.here) if (!now.has(key)) this.gone.set(key, item);
    for (const [key, item] of this.gone) if (items.some((one) => isSame(item, one))) this.gone.delete(key);
    for (const key of now.keys()) {
      this.gone.delete(key);
      this.dealt.delete(key);
      this.went.delete(key);
    }
    if (!going) {
      for (const [key, item] of this.gone)
        if (this.went.has(key) || isDealtWith(item)) this.dealt.set(key, item.path ?? null);
      this.gone.clear();
      this.went.clear();
    }
    this.here = now;
    if (before !== [...this.dealt.keys()].join("\n")) localStorage.setItem(DEALT, JSON.stringify([...this.dealt]));
  }
  // A doc that asked for a moment more after its questions were answered isn't a thing of its own.
  get many() {
    const own = [...this.dealt],
      isDoc = (key) => key.startsWith("doc ");
    return own.filter(([key, path]) => !isDoc(key) || !own.some(([other, its]) => !isDoc(other) && its === path))
      .length;
  }

  // Called with every draw. `items` are what asks for you, each with a `key`, and a `path` where it's in a doc, `isDealtWith(item)` says it of
  // one that's gone, `isSame(item, one)` that a gone one is asked on as `one`, and `going` whether an answer is still on its way. `needs` is whether anything asks for you, `clear` whether nothing does
  // and the last of it has left the list, and `shows` whether there's a place to throw it.
  look({ items, isDealtWith, isSame, going, needs, clear, shows }, cx, now = Date.now()) {
    const day = dayOf(now);
    this.count(items, isDealtWith, going, isSame);
    if (needs) {
      this.asked = true;
      if (this.kept?.day === day && !this.kept.swept) {
        this.keep({ day, swept: true });
        this.sweptAt = now;
      }
      return;
    }
    if (!clear || going) return;
    const { many, asked } = this;
    this.asked = false;
    if (this.dealt.size) {
      this.dealt.clear();
      localStorage.removeItem(DEALT);
    }
    if (!asked || many < AT_LEAST) return;
    this.kept = saved(); // Another window may have thrown it.
    if (this.kept?.day === day || Object.values(shared(MARKS) ?? {}).includes("wrong")) return;
    const { visible, active } = window() ?? {},
      seen = shows && visible && active !== false;
    if (!STAYS && !seen) return;
    this.keep({ day, swept: false });
    this.thrownAt = now;
    this.air = seen ? "held" : null;
    // Drawn in the check first, since Herdr moves what changes and not what's new.
    if (this.air)
      cx?.timer.after(NEXT, (cx) => {
        this.air = "thrown";
        cx.notify();
      });
  }

  // Lies behind the words of a box `high` tall, from its bottom. `x` and `y` are the check's middle.
  draw(t, { width, high, x, y }, now = Date.now()) {
    const day = dayOf(now),
      flown = now - this.thrownAt,
      landed = flown > LANDS;
    // Nothing is drawn once it has faded.
    if (
      this.kept?.day !== day ||
      (this.kept.swept && now - this.sweptAt > DRIFT.duration) ||
      (!STAYS && (!this.air || flown > GONE.delay + GONE.duration + NEXT))
    )
      return [];
    const held = this.air === "held",
      { swept } = this.kept,
      still = isStill(),
      gone = swept || (!STAYS && !held),
      left = x - 4,
      top = y - 3;
    const moved = (el, side, from, to, policy) =>
      el[side](held && !still ? from : to).transition(side, still || landed ? HELD : policy);
    return [
      div()
        .id("confetti")
        .absolute()
        .left(0)
        .right(0)
        .bottom(0)
        .h(high)
        .overflow_hidden()
        .opacity(gone ? 0 : 1)
        .transition("opacity", swept ? DRIFT : GONE)
        .child(
          div()
            .id("confetti-out")
            .absolute()
            .inset_0()
            .opacity(held ? 0 : 1)
            .transition("opacity", still ? DRIFT : OUT)
            .children(
              pieces(day, width, x).map((one, i) => {
                const floor = high - 1 - one.high - one.lies,
                  color = t[one.color],
                  paper = one.shape === "flat" || one.shape === "dot";
                const body = paper
                  ? div()
                      .id(`confetti-turn-${i}`)
                      .h(one.high)
                      .bg(color)
                      .when(one.shape === "dot", (e) => e.w(one.wide).rounded_full())
                      // Its width swings past its own and back as it flies, which looks like a scrap turning over.
                      .when(one.shape === "flat", (e) =>
                        e
                          .rounded(1)
                          .w(held && !still ? 0 : one.wide)
                          .when(!still, (e) => e.spring("width", { response: 210, damping: 0.09, epsilon: 0.4 })),
                      )
                  : svg(`mods/tc-side/confetti-${one.shape}.svg`).size(one.wide).text_color(color);
                // Up and down are two moves on two boxes, one easing out and one in, which together are the arc of something thrown.
                const fall = moved(
                  div().id(`confetti-fall-${i}`).absolute().left(0),
                  "top",
                  0,
                  floor - top + one.rise,
                  { duration: one.falls, delay: UP * 0.4 + one.late, easing: "ease-in" },
                ).child(body);
                const rise = moved(div().id(`confetti-${i}`).absolute(), "top", top, top - one.rise, {
                  duration: UP,
                  delay: one.late,
                  easing: "ease-out",
                });
                return moved(rise, "left", left, one.to, {
                  duration: one.across,
                  delay: one.late,
                  easing: "ease-out",
                }).child(fall);
              }),
            ),
        ),
    ];
  }
}
