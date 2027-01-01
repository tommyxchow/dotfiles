// The rings that turn on Home. Each part of the page is a view of its own, where one that turns has Herdr lay out the whole page at each step
// (docs/mods.md, "What a drawing costs"). So a part leaves the place of its ring empty, says here where that is, and the page draws it over the
// part. In what scrolls it goes along by itself. Herdr says only how tall a thing comes out, so a place is counted up from the part's end.
// This can go with the release after Herdr 0.1.21, once a ring in a view within another is seen to cost no draw there: their main branch turns a
// drawing without drawing any view again (8d9b03b).

import { div } from "gpui-kit";
import { settings } from "herdr";
import { isDark } from "./shared/look.js";
import { loopBits } from "./shared/animal-loop.js";
import { NEXT, isStill } from "./shared/motion.js";
import { turning } from "./shared/turning.js";
import { stateColor, stateMark, turningRing } from "./shared/work-states.js";

// In each box's id: Herdr doesn't say the size of one it knew before a reload.
export const LOADED = Date.now();
const RING = 12,
  // The middle of a mark is this far in from the edge of its column, on either side.
  IN = 7;
const FOLDS_MS = 80, // How often it looks again while rows fold.
  HELD_MS = 2000; // A press let go of elsewhere is over by then.
const highOf = ({ height }) => height / (settings().zoom ?? 1);

// The light on a pond (home-agents.js): a wheel seen through a slot, as the glints of the hills' water are (tc-side/hills-alive.js), and so it's drawn like the rings.
const GLINT = { wide: 6, tall: 2, wheel: 48, far: 16, ms: 17_000, more: 2300 };
const glint = (t, i) =>
  turning({
    file: "turns-glint.svg",
    size: GLINT.wheel,
    far: GLINT.far,
    wide: GLINT.wide,
    tall: GLINT.tall,
    color: isDark(t) ? "#cfdcf4b0" : "#ffffffe0",
    ms: GLINT.ms + i * GLINT.more, // Or they'd blink as one.
  });

export class HomeRings {
  // `redraw(then)` runs `then` and draws the page.
  constructor(redraw) {
    this.redraw = redraw;
    this.parts = new Map(); // What each part laid at its last draw, and how tall each came out, by its name.
    this.tall = new Map(); // How tall each part is, by its name.
    this.spots = new Map(); // What says where the rings of a part are that isn't laid line by line, the board: each { key, x, y } from its corner.
    this.given = new Set(); // The parts `spot` was told of.
    this.glints = new Map(); // Where the light on a part's ponds is, each { key, up, left } from its end.
    this.living = new Map(); // The animals of a part that go on with what they do (shared/animal-loop.js), each { key, up, left, size, animal, as }.
    this.fired = new Map(); // The fireworks over a part (home-fires.js).
    this.waits = Infinity; // When it looks next.
    this.told = []; // What `changed` compares with.
    this.on = []; // What the page draws now, as { part, key, up, left }, `up` from the part's end.
    this.held = 0; // Since when the pointer is down on a part.
    this.at = null; // Where the page is, as { top, gap, height, from() }.
    this.aimAt = null; // How far down the page the request it goes to is, at the last look, or null while that can't be told.
    this.follow = null;
    this.hills = null; // How far over the agents' end the foot of their hills is.
  }
  // The rings of a part that isn't laid line by line: `make` gives them, each { key, x, y, px } from its corner, with `px` across where one isn't a
  // mark's own size. With `high` on them, how tall the rows they were worked out by come to.
  spot(part, make, cx) {
    this.given.add(part);
    this.spots.set(part, make);
    this.soon(cx);
  }
  // Starts a part's draw. What it gives puts one thing under the last, with those of its marks that turn, each { key, mid, left, under }: `mid` is
  // how far its middle is under the thing's top, `left` is how far in its column starts, for one before the words, and `under` the ids of what
  // the thing has over it, each drawn with `sized`. One with `isAim` has no ring: it's the top of what the page goes to. `low` is what's under the last.
  // `roof` says down to where from the window's top the part keeps something of its own there, which a ring would be drawn over.
  lay(part, motion, low = 0, roof = null) {
    const its = this.parts.get(part) ?? { heights: new Map() },
      laid = [];
    this.parts.set(part, Object.assign(its, { laid, motion, low, roof }));
    this.soon(motion.cx);
    const sized = (id, el) =>
      div()
        .id(`line-${LOADED}-${id}`)
        .w_full()
        .flex_none()
        .on_size_change((size, cx) => {
          const high = highOf(size);
          if (its.heights.get(id) === high) return;
          its.heights.set(id, high);
          this.soon(cx);
        })
        .child(el);
    const lay = (id, el, rings = []) => {
      laid.push({ id, rings });
      return sized(id, el);
    };
    return Object.assign(lay, { sized });
  }
  glint(part, all, cx) {
    if (JSON.stringify(all) === JSON.stringify(this.glints.get(part) ?? [])) return;
    this.glints.set(part, all);
    this.soon(cx);
  }
  // An animal is drawn without what moves of it for as long as `has(key)` says that's laid over it here, and as a still picture otherwise.
  lives(part, all, cx) {
    if (JSON.stringify(all) === JSON.stringify(this.living.get(part) ?? [])) return;
    this.living.set(part, all);
    this.soon(cx);
  }
  fires(part, one, cx) {
    if (one?.looks === this.fired.get(part)?.looks && one?.up === this.fired.get(part)?.up) return;
    if (one) this.fired.set(part, one);
    else this.fired.delete(part);
    this.soon(cx);
  }
  // Whether rows of a part fold, also those that are views of their own.
  folds = ({ motion }) =>
    motion.isFolding || [...(motion.rows?.views.values() ?? [])].some((row) => row.motion?.isFolding);
  // A press can open or fold rows, and the first of them would take a ring along until the page is drawn. So while the pointer is down each stands
  // still in its line, and turns again once what the press did is there.
  press(cx) {
    this.held = Date.now();
    if (this.on.some(({ isGlint }) => !isGlint))
      this.redraw(() => (this.on = this.on.filter(({ isGlint }) => isGlint)));
    this.soon(cx, HELD_MS);
  }
  // What a part's rings stand on goes sideways, which they'd stay behind for.
  moved(cx) {
    if (this.on.some(({ x }) => x !== undefined))
      this.redraw(() => (this.on = this.on.filter(({ x }) => x === undefined)));
    this.soon(cx, FOLDS_MS);
  }
  letGo(cx) {
    this.held = 0;
    this.soon(cx, FOLDS_MS);
  }
  // In which parts a ring came or went since this was last asked. The page tells them in one frame, or a line would have no mark for a moment, or two.
  changed() {
    const keys = (rings, part) =>
        rings
          .filter((ring) => ring.part === part && !ring.isGlint)
          .map(({ key }) => key)
          .join("\n"),
      { told, on } = this;
    this.told = on;
    return [...new Set([...this.parts.keys(), ...this.given])].filter((part) => keys(told, part) !== keys(on, part));
  }
  has = (key) => this.on.some((ring) => ring.key === key && !ring.isGlint);
  // One look for all that asks at once, and only one that finds a change draws the page.
  soon(cx, after = NEXT) {
    const due = Date.now() + after;
    if (this.waits <= due || !cx?.timer) return;
    this.waits = due;
    cx.timer.after(after, (cx) => {
      if (this.waits === due) this.waits = Infinity;
      this.look(cx);
    });
  }
  look(cx = null) {
    if (this.held && Date.now() - this.held < HELD_MS) return;
    this.held = 0;
    if (this.at?.parts.some((part) => this.parts.has(part) && this.folds(this.parts.get(part))))
      this.soon(cx, FOLDS_MS);
    const now = this.places();
    this.follow?.();
    if (this.waitsFor) this.soon(cx, FOLDS_MS);
    if (JSON.stringify(now) !== JSON.stringify(this.on)) this.redraw(() => (this.on = now));
  }
  // None in a part whose rows still fold, or with a height that isn't known yet, and none that's out of sight or under the bar at the top.
  places() {
    if (!this.at) return [];
    const { top, gap, height, from } = this.at,
      found = [];
    let under = top - from();
    this.aimAt = null;
    this.aimFor = null;
    this.aimHeight = 0;
    this.waitsFor = false;
    for (const part of this.at.parts) {
      const tall = this.tall.get(part),
        its = this.parts.get(part),
        { laid = [], heights, low = 0 } = its ?? {};
      if (tall === undefined) return found;
      const spots = this.spots.has(part) ? this.spots.get(part)(-under) : [];
      this.waitsFor ||= spots === null;
      // Rows worked out come to `high`. Herdr rounds each to the screen's pixels, so a ring goes by how tall the part came out.
      const grown = spots?.high ? tall / spots.high : 1;
      for (const { key, x, y: worked, px = RING } of spots ?? []) {
        const y = worked * grown;
        if (under + y - px / 2 >= top / 2 && under + y + px / 2 <= height) found.push({ part, key, x, y, px });
      }
      for (const one of this.glints.get(part) ?? []) {
        const y = under + tall - one.up;
        if (y >= top / 2 && y <= height) found.push({ part, ...one, isGlint: true });
      }
      for (const one of this.living.get(part) ?? []) {
        const foot = under + tall - one.up;
        if (foot - one.size >= top / 2 && foot <= height) found.push({ part, ...one });
      }
      const fires = this.fired.get(part);
      // None of it goes over the bar at the top, or over what's above the land.
      if (
        fires &&
        under + tall - fires.up - fires.high >= top / 2 &&
        under + tall - fires.up <= height + fires.high / 2
      )
        found.push({ part, key: fires.key, up: fires.up, left: fires.left, looks: fires.looks, isGlint: true });
      if (its && !this.folds(its) && laid.every(({ id }) => heights.has(id))) {
        let up = low;
        const above = Math.max(top / 2, its.roof?.() ?? 0);
        for (const { id, rings } of [...laid].reverse()) {
          up += heights.get(id);
          for (const { key, mid, left = null, under: over = [], isAim = false, number } of rings) {
            const down = over.reduce((sum, id) => sum + heights.get(id), mid), // NaN with one that isn't measured yet, which nothing fits.
              y = under + tall - up + down;
            if (isAim) {
              this.aimFor = number;
              this.aimHeight = heights.get(`asked-${number}`) ?? 0;
              if (y >= -Infinity) this.aimAt = Math.round(y + from());
              continue;
            }
            if (y - RING / 2 >= above && y + RING / 2 <= height) found.push({ part, key, up: up - down, left });
          }
        }
      }
      under += tall + gap;
    }
    // With less motion none turns, and each mark stays in its line.
    return isStill() ? found.filter(({ isGlint }) => isGlint) : found;
  }
  // How far the part's bottom is from the window's top. Null until it's there and measured.
  endOf(name) {
    const { parts = [], top, gap, from } = this.at ?? {},
      over = parts.slice(0, parts.indexOf(name) + 1).map((part) => this.tall.get(part));
    if (!over.length || over.includes(undefined)) return null;
    return top - from() + over.reduce((sum, tall) => sum + tall + gap, -gap);
  }
  // How far the foot of the hills behind the agents is from the window's top, or null while there are none.
  foot() {
    const end = this.hills === null || !this.at?.parts.includes("agents") ? null : this.endOf("agents");
    return end === null ? null : end - this.hills;
  }
  // Where each thing a part laid starts, by its id, and its end: how far that is from the window's top edge, under nought once it's gone past it.
  // Null while that can't be told.
  past(name) {
    const { laid = [], heights, low = 0 } = this.parts.get(name) ?? {},
      bottom = this.endOf(name);
    if (!laid.length || bottom === null || !laid.every(({ id }) => heights.has(id))) return null;
    let y = bottom - low;
    const end = y;
    return {
      end,
      starts: new Map(laid.toReversed().map(({ id }) => [id, (y -= heights.get(id))])),
    };
  }
  // A part with its rings over it. One with a loader that goes `lift` up, over the space before it, takes that along.
  over(t, part, el, lift = 0) {
    return div()
      .id(`over-${LOADED}-${part}`)
      .relative()
      .w_full()
      .flex_none()
      .on_mouse_down("left", (_e, cx) => this.press(cx))
      .on_mouse_up("left", (_e, cx) => this.letGo(cx))
      .on_size_change((size, cx) => {
        const high = highOf(size) - lift;
        if (this.tall.get(part) === high) return;
        this.tall.set(part, high);
        this.soon(cx);
      })
      .when(lift > 0, (e) => e.mt(-lift))
      .child(lift > 0 ? el.mt(0) : el)
      .children(
        this.on
          .filter((ring) => ring.part === part && ring.isGlint && !isStill())
          .map(({ key, up, left, looks }, i) =>
            (looks === undefined ? glint(t, i) : (this.fired.get(part)?.draw() ?? div()))
              .id(`glint-${key}`)
              .absolute()
              .left(left)
              .bottom(up),
          ),
      )
      .children(
        this.on
          .filter((ring) => ring.part === part && !ring.isGlint)
          .map(({ key, up, left, x, y, px = RING, animal, as, size }) =>
            animal
              ? div()
                  .id(key)
                  .absolute()
                  .left(left)
                  .bottom(up)
                  .size(size)
                  .children(loopBits(animal, as, size, key))
              : div()
                  .id(`turns-${key}`)
                  .absolute()
                  .map((e) =>
                    x !== undefined
                      ? e.left(x - px / 2).top(y - px / 2)
                      : (left === null ? e.right(IN - RING / 2) : e.left(left + IN - RING / 2)).bottom(up - RING / 2),
                  )
                  .size(px)
                  .child(px === RING ? stateMark(t, "working") : turningRing(stateColor(t, "working"), px)),
          ),
      );
  }
}
