// Confetti as the Inbox clears, once a day after two or more things and every time after three or more: it bursts out of the icon in its heading, behind the words, and
// lands at the Inbox's bottom. There it stays, still, until something needs you again, which sweeps it up.
// One question that came alone is no pile to be proud of: clearing it leaves the day's confetti for later. Every time, that one too,
// the window's light turns from red to green (window-light.js).
// It isn't thrown while an agent's work has gone wrong. With the sidebar folded, another app in front or less motion asked for,
// it's just lying there.
//
// The pointer pushes it around, in the air and once it lies: a slow one nudges it aside, a fast one throws it further and higher.
//
// To change it: REACH is how close the pointer has to come, THROW how far a fast one throws, HOP how high. AT_LEAST is how many things you have to deal with, from one empty Inbox to the next, for the day's throw, PILE how many for another one, STAYS whether it stays, PIECES how
// many there are, and COLORS theirs. Red isn't one: here it means something needs you.

import { div, svg } from "gpui-kit";
import { window } from "herdr";
import { dayOf } from "./shared/activity.js";
import { DRIFT, HELD, NEXT, isStill } from "./shared/motion.js";
import { toldKept } from "./shared/tell.js";
import { MARKS } from "./shared/work-states.js";

const AT_LEAST = 2,
  PILE = 3,
  STAYS = true,
  PIECES = 34,
  COLORS = ["finished", "working", "link", "decided"];
// A scrap of paper seen flat, then the ones that landed at an angle, as drawings, since Herdr can't turn a box.
const SHAPES = ["flat", "flat", "flat", "dot", "tilt-1", "tilt-2", "curl"];
const UP = 230,
  OUT = { duration: 60 },
  GONE = { duration: 500, delay: 1500, easing: "ease-out" };
const REACH = 20,
  THROW = 26,
  HOP = 22,
  FLIES = 250, // How long a pushed piece can't be pushed again, so a pointer passes under it and doesn't plow them all into a corner.
  FASTEST = 2.5; // Pointer speed in px a millisecond, past which it throws no harder.
// Herdr's springs keep their speed when pushed again midway. A hop is two of them on two boxes, a quick one up and a slow one down
// by as much, so a piece comes to lie by itself, with no timer to bring it down.
const ASIDE = { response: 420, damping: 0.8, epsilon: 0.4 },
  RISES = { response: 220, damping: 1, epsilon: 0.4 },
  SINKS = { response: 620, damping: 1, epsilon: 0.4 };
// Until every piece is down. From then on none of them glides, or a wider sidebar would set them off again.
const LANDS = 1300,
  // And until one that was pushed lies still again.
  SETTLES = 1500;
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

// Where a piece is `flown` ms after the throw, by the same two moves `draw` gives Herdr.
const share = (flown, delay, duration) => Math.min(1, Math.max(0, (flown - delay) / duration)),
  easedOut = (time) => 1 - (1 - time) ** 3;
function placeOf(one, { left, top, high }, flown) {
  const up = one.rise * easedOut(share(flown, one.late, UP)),
    down = (floorOf(one, high) - top + one.rise) * share(flown, UP * 0.4 + one.late, one.falls) ** 3;
  return { x: left + (one.to - left) * easedOut(share(flown, one.late, one.across)), y: top - up + down };
}
const floorOf = (one, high) => high - 1 - one.high - one.lies;

export class Confetti {
  constructor() {
    this.kept = saved();
    this.asked = false;
    this.air = null;
    this.thrownAt = this.sweptAt = -Infinity;
    this.pushed = new Map(); // How far each piece was pushed, as its number -> { x, hop, at }. `hop` is all its hops added up.
    this.under = new Set(); // The ones pushed since the pointer last came to them, which it now passes, or a slow one would herd them into a corner.
    this.pointer = this.laid = null;
    this.settlesFrom = -Infinity;
    this.lying = null; // The `laid` of which every piece has come to rest since it was thrown.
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
  count(items, isDealtWith, going, isSame = (_item, _one) => false) {
    const before = [...this.dealt.keys()].join("\n"),
      asks = new Map(items.map((item) => [item.key, item]));
    for (const [key, item] of this.here) if (!asks.has(key)) this.gone.set(key, item);
    for (const [key, item] of this.gone) if (items.some((one) => isSame(item, one))) this.gone.delete(key);
    for (const key of asks.keys()) {
      this.gone.delete(key);
      this.dealt.delete(key);
      this.went.delete(key);
    }
    if (!going) {
      const dealt = [...this.gone].filter(([key, item]) => this.went.has(key) || isDealtWith(item));
      for (const [key, item] of dealt) this.dealt.set(key, item.path ?? null);
      this.gone.clear();
      this.went.clear();
    }
    this.here = asks;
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
  // one that's gone, `isSame(item, one)` that a gone one is asked on as `one`, and `going` whether an answer is still on its way. `needs` is whether anything asks for you, `clear` whether
  // the last of it has left the list as well, and `shows` whether there's a place to throw it.
  look({ items, isDealtWith, isSame, going, needs, clear, shows }, now = Date.now()) {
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
    if (going || !clear) return;
    const { many, asked } = this,
      { visible, active } = window() ?? {},
      there = visible && active !== false,
      wrong = () => Object.values(toldKept(MARKS) ?? {}).includes("wrong");
    this.asked = false;
    if (this.dealt.size) {
      this.dealt.clear();
      localStorage.removeItem(DEALT);
    }
    if (!asked || !many) return;
    this.kept = saved(); // Another window may have thrown it.
    if (wrong()) return;
    const seen = shows && there;
    if (many < (this.kept?.day === day ? PILE : AT_LEAST)) return;
    if (!STAYS && !seen) return;
    this.keep({ day, swept: false });
    this.thrownAt = now;
    this.pushed.clear();
    this.lying = null;
    this.air = seen ? "held" : null;
    this.throwing = false;
  }

  // The pointer got to `x`, `y` of the box, where `all` lies. True when that pushed a piece. The way there counts too, since a fast
  // pointer is told of only every few dozen px. The push is tsParticles' repulse (MIT), which fades with distance, with the pointer's speed added.
  push({ x, y }, all, box, now = Date.now()) {
    const since = now - (this.pointer?.at ?? -Infinity);
    if (since < NEXT) return false; // Herdr lays out the sidebar for each step of a piece in the air, so at most every other frame.
    const was = since < 150 ? this.pointer : { x, y, at: now - 1 };
    this.pointer = { x, y, at: now };
    if (this.air === "held" || this.kept?.swept || y < -REACH || Math.min(y, was.y) > box.high + REACH) {
      this.under.clear();
      return false;
    }
    const across = x - was.x,
      along = y - was.y,
      far = across ** 2 + along ** 2,
      ms = Math.max(1, now - was.at),
      speed = Math.min(FASTEST, Math.sqrt(far) / ms);
    let any = false;
    all.forEach((one, i) => {
      const old = this.pushed.get(i) ?? { x: 0, hop: 0, at: -Infinity };
      if (now - old.at < FLIES) return;
      const place = placeOf(one, box, now - this.thrownAt),
        at = { x: place.x + old.x + one.wide / 2, y: place.y + one.high / 2 },
        way = far ? Math.min(1, Math.max(0, ((at.x - was.x) * across + (at.y - was.y) * along) / far)) : 0,
        dx = at.x - was.x - across * way,
        dy = at.y - was.y - along * way,
        varied = 0.6 + ((i * 7) % 10) / 12, // Not all the same, or they'd fly and land in step.
        reach = REACH * Math.min(1, varied),
        away = Math.hypot(dx, dy);
      if (away > REACH * 2) this.under.delete(i);
      if (away >= reach || this.under.has(i)) return;
      const near = 1 - (away / reach) ** 2,
        passed = way === 0 && dx * across < 0,
        side = Math.abs(across) > Math.abs(along) && !passed ? Math.sign(across) : Math.sign(dx) || 1,
        aside = side * Math.sqrt(reach ** 2 - dy ** 2) - dx,
        thrown = far && !passed ? ((side * Math.abs(across)) / Math.sqrt(far)) * speed * THROW * near * varied : 0,
        x = Math.min(box.width - one.wide - 2, Math.max(2, place.x + old.x + aside + thrown)) - place.x;
      if (Math.abs(x - old.x) < 1) return;
      const hop = Math.min(HOP * near * (0.2 + speed) * varied, place.y);
      this.pushed.set(i, { x, hop: old.hop + hop, at: now });
      this.under.add(i);
      any = true;
    });
    return any;
  }

  // Nothing is drawn once it has faded.
  isUp(now) {
    return (
      this.kept?.day === dayOf(now) &&
      !(this.kept.swept && now - this.sweptAt > DRIFT.duration) &&
      (STAYS || Boolean(this.air && now - this.thrownAt <= GONE.delay + GONE.duration + NEXT))
    );
  }
  // What it looks like in `box`, but for what was pushed, as one string: while it's the same, the Inbox leaves it as it is.
  looks(box, now = Date.now()) {
    return this.isUp(now) ? JSON.stringify([this.kept, this.air, isStill(), box]) : "none";
  }
  // Lies behind the words of a box `high` tall, from its bottom. `x` and `y` are the check's middle. `cx` is its own view's.
  draw(t, { width, high, x, y }, now = Date.now(), cx = null) {
    if (!this.isUp(now)) return [];
    const day = dayOf(now),
      landed = now - this.thrownAt > LANDS,
      held = this.air === "held",
      { swept } = this.kept,
      still = isStill(),
      gone = swept || (!STAYS && !held),
      left = x - 4,
      top = y - 3;
    // Drawn in the check first, since Herdr moves what changes and not what's new.
    if (held && cx && !this.throwing) {
      this.throwing = true;
      cx.timer.after(NEXT, (cx) => {
        this.air = "thrown";
        cx.notify();
      });
    }
    const all = pieces(day, width, x),
      box = { left, top, width, high },
      laid = `${day}-${width}`;
    // Another width or day lays them all out anew. It's in their ids too, so none glides back from where it was pushed.
    if (this.laid !== laid) {
      this.pushed.clear();
      this.under.clear();
      this.laid = laid;
    }
    // From then on a piece has only what a push needs, a third of the boxes. Not while one still moves, or it would jump to where it goes.
    if (landed && !still && ![...this.pushed.values()].some(({ at }) => now - at < SETTLES)) this.lying = laid;
    const lying = this.lying === laid;
    // Nothing draws it again by itself once it's down, so this does, once, a moment after the last of it moved.
    // The sidebar can fold meanwhile, and the timer goes with its view, so one that's long past counts as gone.
    if (cx && !lying && !held && !gone && !still && now - this.settlesFrom > 2 * SETTLES) {
      this.settlesFrom = now;
      cx.timer.after(SETTLES, (cx) => {
        this.settlesFrom = -Infinity;
        cx.notify();
      });
    }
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
        // It only hears of the pointer, so what lies over or under it still gets every click.
        .when(!still && !gone, (e) =>
          e.on_window_mouse_move(({ local_position: at, bounds }, cx) => {
            const zoom = bounds.width / width || 1;
            if (this.push({ x: at.x / zoom, y: at.y / zoom }, all, box)) cx.notify();
          }),
        )
        .child(
          div()
            .id("confetti-out")
            .absolute()
            .inset_0()
            .opacity(held ? 0 : 1)
            .transition("opacity", still ? DRIFT : OUT)
            .children(
              all.map((one, i) => {
                const floor = floorOf(one, high),
                  pushed = this.pushed.get(i) ?? { x: 0, hop: 0 },
                  color = t[one.color],
                  paper = one.shape === "flat" || one.shape === "dot";
                if (lying) {
                  const own = `${laid}-${high}-${i}`; // Another height is another floor, and they'd all glide to it.
                  const sinks = (
                    paper
                      ? div()
                          .w(one.wide)
                          .h(one.high)
                          .bg(color)
                          .map((e) => (one.shape === "dot" ? e.rounded_full() : e.rounded(1)))
                      : div().child(svg(`mods/tc-side/confetti-${one.shape}.svg`).size(one.wide).text_color(color))
                  ).id(`confetti-sinks-${own}`);
                  return div()
                    .id(`confetti-lies-${own}`)
                    .absolute()
                    .left(one.to + pushed.x)
                    .top(floor - pushed.hop)
                    .spring("left", ASIDE)
                    .spring("top", RISES)
                    .child(sinks.relative().top(pushed.hop).spring("top", SINKS));
                }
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
                const flung = (el) =>
                  div()
                    .id(`confetti-aside-${laid}-${i}`)
                    .relative()
                    .left(pushed.x)
                    .top(-pushed.hop)
                    .spring("left", ASIDE)
                    .spring("top", RISES)
                    .child(
                      div().id(`confetti-sinks-${laid}-${i}`).relative().top(pushed.hop).spring("top", SINKS).child(el),
                    );
                // Up and down are two moves on two boxes, one easing out and one in, which together are the arc of something thrown.
                const fall = moved(
                  div().id(`confetti-fall-${i}`).absolute().left(0),
                  "top",
                  0,
                  floor - top + one.rise,
                  { duration: one.falls, delay: UP * 0.4 + one.late, easing: "ease-in" },
                ).child(still ? body : flung(body));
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
