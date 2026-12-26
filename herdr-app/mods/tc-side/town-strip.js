// The Bay's hills at the sidebar's bottom (town-scene.js), in a place of their own that's always as high, and on them the sessions that run now
// (town-crew.js), HQ first, as they are on Home: one at work does what only its animal does, one that needs you calls, the rest lie down. Each thing
// that shipped today is an oak. The list over it gives way (`gives` in sections.js), and where that's too short only the ground with whoever is on it
// is there. Something small always goes on in it: while an agent works Herdr itself moves the stars, the water, the clouds and the like (town-alive.js), the cars
// and the fog's edge creep, and now and then at night a star falls. All of it is livelier while the pointer rests there, and for a few seconds on
// news (town-moves.js). The animals live on all of the land, and now and then one walks or does its trick (town-roam.js).
//
// Now and then one of them says a few words, one at a time and each thing once a day (SAYINGS). To stop that, empty the list.

import { div, image } from "gpui-kit";
import { window } from "herdr";
import { dayOf } from "./shared/activity.js";
import { isTyping } from "./shared/keep-typing.js";
import { hushed } from "./shared/quiet.js";
import { box, down, solid } from "./shared/shapes.js";
import { within } from "./shared/hover-card.js";
import { textPx } from "./shared/lines.js";
import { ICON, ROW, isDark, lookOf, raised } from "./shared/look.js";
import { trade } from "./shared/row-end.js";
import { LIST_END } from "./parts.js";
import { asleep, poseOf, reaches, reporterOf } from "./shared/figure.js";
import { holiday } from "./shared/holidays.js";
import { NEXT, isStill, pop } from "./shared/motion.js";
import { shippedIn } from "./shared/shipped.js";
import { told } from "./shared/tell.js";
import { tipOn } from "./shared/tip.js";
import { FULL } from "./usage-foot.js";
import { stateSaid, urgency } from "./shared/work-states.js";
import { called } from "./shared/hq.js";
import { airOf, beatOf, figure, nextOf, sizeOf } from "./town-crew.js";
import { STEP, TownMoves, paceAt } from "./town-moves.js";
import { HQ_WEARS, isAnimal } from "./shared/worn.js";
import { asksFor } from "./shared/stalls.js";
import { SEA, groundAt } from "./town-bay.js";
import { clearOf, placed, slot, starSlots } from "./town-alive.js";
import { Roam, asks, landIn, spotsIn } from "./town-roam.js";
import { CELL, HIGH, asideIn, carsOf, carsOut, cellsIn, fogOf, layer, mix, scene } from "./town-scene.js";
import { skyFile } from "./town-sky.js";
import { chance, isNear } from "./town.js";

const MOST = 12, // HQ and eleven more.
  ROOM = 50, // For each, with room for what it does and for the dot of the next one that needs you.
  EDGE = 8,
  DOT = 5; // Cells before all but HQ, which that dot is in.
const FOLD = { top: 8, right: 17, size: 24 }; // Where its button is.
const placesIn = (wide) => Math.min(MOST, Math.floor((wide - 2 * EDGE) / ROOM));
/** @type {Transition} */
const COMES = { duration: 480, easing: "ease-out" };
const SAYS_TEXT = 12,
  SAYS_PAD = 8,
  SAYS_HIGH = 24,
  POINTS = 14, // How far in from its end it can point down, clear of its round corner.
  HEAD = 24, // How far over the ground it says so where there's little room, clear of every head there but not of a hat.
  SHADOW = 9, // How long one's shadow is with the sun as high as it is, in px.
  FEET = 5 * CELL, // How far under the ground's edge they stand,
  LOWEST = (Math.round(groundAt(0)) - 3) * CELL - FEET, // so about here at the least.
  ROW_UP = 20, // Nobody in the row at the front stands higher than that.
  ALONE = LOWEST + 8 + HEAD + SAYS_HIGH + 2; // All of them, and one that says something, over where they stand.
// How far one comes up over its feet, as it works and with what it wears.
const headOf = (pet) => {
  const size = sizeOf(pet);
  return size - airOf(pet) + Math.max(size / 6, Math.ceil(reaches(pet, size))) + 1;
};
const inFront = () => globalThis.window?.is_window_active?.() !== false;

// How high its place is as the "town", as only the "pets" on their ground, or as nothing. At New Year's HQ's hat can take a few px more than a bubble does.
// HQ stands 4 over LOWEST at the most.
export const placeOf = (form) =>
  form === "town" ? HIGH * CELL : form === "pets" ? Math.max(ALONE, hqTop()) : form === "shut" ? ROW + LIST_END : 0;
const hqTop = () => LOWEST + 4 + headOf({ hq: true, wears: HQ_WEARS });

// Where the sky over it starts: a little under the water's far edge, which covers its last row (draw-sky.mjs).
export const HORIZON = SEA * CELL - 24;
const SKY_ROOM = 9000, // Wider than the sky ever is, so its height alone says how large it's drawn, also on its way to another.
  SKY_CUT = 4, // Cut off its top, where nothing is yet: between two pixels, Herdr lets a hair of a picture's bottom show there.
  STARS = 28,
  STAR_UP = 10; // From one to the next.
// The color the ground goes on with under it, told to the sidebar's foot, or null with no ground there.
export const GROUND = "tc.town.ground";
const GROUND_TALL = 24; // Down to the middle of the words there.
const faded = (from, to, wide, tall) =>
  div()
    .absolute()
    .top(0)
    .left(0)
    .w(wide)
    .h(tall)
    .child(solid(box(0, 0, wide, tall, 0), down(from, to)));
// That ground in the foot: it goes into the sidebar's own color as the words there start. It fades in once the hills are there and out as they
// fold, for which it's `last` what it was.
export const groundUnder = (color, last, wide) =>
  last
    ? [
        faded(last, `${last}00`, wide, GROUND_TALL)
          .id("town-grass")
          .opacity(color ? 1 : 0)
          .transition("opacity", { duration: 160, easing: "ease-out" }),
      ]
    : [];
// Where there's room for the ground alone, the hills behind it are cut off, so that color goes over the cut.
export const cutLand = (color, wide) => faded(color, `${color}00`, wide, 30);

// Which place each has, as a Map from address to place. Whoever had one keeps it, or a session that ends would move all the others. New ones
// start in the middle, and HQ is at their head, as on Home, but for a place too narrow for more than two. With more of them than places, each
// that needs you has one before anybody else. Then there's one in each pose, or several at work would leave nobody asleep, and then the most urgent.
export function placesOf(was, all, places) {
  const lead = places > 2 ? all.find(({ hq }) => hq) : null,
    pets = all.filter(({ hq }) => !hq),
    ranked = pets
      .map((pet, i) => ({ ...pet, i, isNew: was.has(pet.address) ? 0 : 1 }))
      .sort((a, b) => urgency(b.state) - urgency(a.state) || a.isNew - b.isNew || a.i - b.i),
    kindOf = (pet) => poseOf(pet),
    ofEach = new Set(new Map(ranked.toReversed().map((pet) => [kindOf(pet), pet])).values()),
    order = (pet) => (pet.state === "blocked" ? 0 : asks(pet) ? 1 : ofEach.has(pet) ? 2 : 3),
    picked = ranked
      .toSorted((a, b) => order(a) - order(b))
      .slice(0, places - (lead ? 1 : 0))
      .map(({ address }) => address),
    has = new Map(
      picked.filter((one) => was.get(one) < places && !(lead && was.get(one) === 0)).map((one) => [one, was.get(one)]),
    );
  if (lead) has.set(lead.address, 0);
  const taken = new Set(has.values()),
    middle = (places - 1) / 2,
    open = Array.from({ length: places }, (_, i) => i)
      .filter((i) => !taken.has(i))
      .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle) || a - b);
  for (const one of picked) if (!has.has(one)) has.set(one, open.shift());
  return has;
}

// A light sidebar's colors on ground that's dark, for whoever stands there.
const onDark = (t) => ({
  ...t,
  foreground: t.background,
  background: t.foreground,
  needs_words: mix(t.needs_words, "#ffffff", 0.25),
  wrong: mix(t.wrong, "#ffffff", 0.25),
});
// The sky's pictures for a scene, each with how much of it shows. While one hour goes over into the next, that one's comes in over the first, which
// stays whole until it's nearly there, or the sidebar would show through both.
const skiesOf = ({ sky: { was, next, part }, dark }) =>
  /** @type {[string, number][]} */ ([
    [skyFile(was, dark), Math.min(1, 5 * (1 - part))],
    ...(part ? [[skyFile(next, dark), part]] : []),
  ]);

const redraw = (cx) => asksFor("the hills' pictures", cx); // One for all, so whoever waits for the hills is told once.
const AWAY_MS = 5 * 60_000, // Gone for less than this, you missed nothing, and this long after you're back it's no longer said.
  RESTS_MS = 27 * 60_000, // Between two that can wait,
  SOON_MS = 60_000, // and before one that can't, or several who need you would talk your ear off.
  SHOWS_MS = 7000,
  GAP_MS = 5000, // With no tick for this long, Herdr was minimized or the computer asleep.
  LOOKS_MS = 20_000,
  LATE_MS = 10 * 60_000,
  SETTLES_MS = 2500; // After the window is back, or after the last one.
// What there is to say, the most urgent first, each as a list of { key, who, name, says }. `who` is an address, or null for the town's, and
// `name` goes before what it says. One that's `isSoon` waits less for its turn. A key is said once a day. `day` is what `happens` in town.js
// made of today, `missed` how many shipped while you were away.
export const SAYINGS = [
  {
    isSoon: true,
    of: ({ pets }) =>
      pets
        .filter(({ state }) => state === "blocked")
        .map(({ address, name, yours, since }) => ({
          key: `asks ${address} ${yours?.id ?? since}`,
          who: address,
          ...(yours?.id
            ? { says: `I need you: ${yours.id}` }
            : { name: called(name, address), says: "\u00a0here, I need you" }),
        })),
  },
  {
    isSoon: true,
    of: ({ pets }) =>
      pets
        .filter(({ state }) => state === "wrong")
        .map(({ address, name, since }) => ({
          key: `wrong ${address} ${since}`,
          who: address,
          name: called(name, address),
          says: "\u00a0here, something went wrong",
        })),
  },
  {
    isSoon: true, // Later on it's no longer news.
    of: ({ missed, now }) =>
      missed ? [{ key: `missed ${now}`, who: null, says: `${missed} shipped while you were away` }] : [],
  },
  {
    of: ({ day }) =>
      day?.most
        ? [{ key: "most", who: null, says: "The most shipped in a week" }]
        : day?.beats
          ? [{ key: "beats", who: null, says: `${day.more} more shipped than yesterday` }]
          : [],
  },
];
// The one to say now, or null. `said` has the keys of today's, and `rested` how long ago the last one was said, in ms.
export function sayingOf(told, said, rested) {
  for (const { isSoon = false, of } of SAYINGS) {
    if (rested < (isSoon ? SOON_MS : RESTS_MS)) continue;
    const next = of(told).find(({ key }) => !said.has(key));
    if (next) return next;
  }
  return null;
}

// When it moves (town-moves.js): as something ships, as a session finishes, and for as long as the pointer rests there. The first two come
// many times an hour with several sessions at work, so there's a while between any two.
const RESTS_FOR_MS = 150,
  LASTS_MS = 6000,
  APART_MS = 2 * 60_000;
const ENDED = ["done", "shipped"],
  RAN = ["working", "waiting"];

// A falling star, once in a long while at night. Herdr's own motion takes it down, so it's three small draws, and for the second it falls Herdr lays out
// the sidebar again on each frame, so none falls on a full processor, during a scroll or a slide, or while a box of ours has
// words you haven't sent. Keys that go to a terminal are nothing a panel hears of.
const FALLS = { least: 6 * 60_000, more: 9 * 60_000, late: 60_000 },
  FALLS_BY = { x: 92, y: 46 }, // In px, over that second.
  TAIL = 7; // Its blocks, each fainter than the one before.
/** @type {Transition} */
const DOWN = { duration: 750, easing: "linear" },
  /** @type {Transition} */
  BURNS = { duration: 330, delay: 400, easing: "ease-out" };

const STANDS_FOR = 10_000, // How long after they're first there one that comes in walks. Till then they're only being read.
  STUCK_MS = 1500; // With no step for this long somebody on the way has lost the timer.
const SAID = "town.said";
export class TownStrip {
  constructor() {
    this.moves = new TownMoves();
    this.roam = new Roam();
    this.strides = 0; // Which timer is theirs, when they last had a step, and since when they're there.
    this.strodeAt = -Infinity;
    this.cameAt = null;
    this.pointed = null; // Whom the pointer is on, who stays.
    this.peopleView = undefined;
    this.others = () => false; // Whether something else in the sidebar moves, set by the view.
    this.turned = (_cx) => {}; // As the pointer comes or goes, set by the view, for the fold button.
    this.out = null; // The cars on the road.
    this.movedAt = -Infinity;
    this.scrolled = 0;
    this.states = new Map(); // How each session stood at the last draw.
    this.places = new Map();
    this.pets = [];
    this.form = null;
    this.day = null; // What `dayIn` in town.js made of today.
    this.shown = null; // The hills as they are, null until the first are made, and `under` them the ones they come in over.
    this.under = null;
    this.nth = 0; // Which ones they are.
    this.isIn = true;
    this.over = false;
    this.box = null; // Where it is in the window, once the pointer has moved over it.
    this.bubble = null; // { key, who, name, says, at, up }
    this.leftAt = null; // When the window went behind another, or was gone.
    this.tickedAt = null;
    this.away = null; // The last time you were gone for a while, as { from, to }, until what you missed is said.
    this.quietTill = 0;
    this.lastAt = 0;
    this.star = null; // The one that falls, as { nth, isDown }, and when the next one does.
    this.fallsAt = null;
    this.fallen = 0;
    this.how = null; // What the hills are made for, all but the time.
    this.litAt = null; // The time their light is of, and when that was last looked at.
    this.lookedAt = 0;
    this.skyView = undefined; // Where they fall.
  }
  // The sidebar is folded, or too short for it.
  leave() {
    this.form = this.shown = this.under = this.bubble = this.star = this.fallsAt = this.how = this.litAt = null;
    this.over = false;
    this.cameAt = this.pointed = null;
    this.roam.stops();
    this.rest = null; // Nothing says that the pointer left what's no longer there.
    this.moves.rest();
    this.moves.forgets("fog", "cars", "crew");
    this.states = new Map();
  }

  // Four times a second while the sidebar can be seen. `log` is the sidebar's, and `scrolled` when the list last was.
  tick(cx, { log, scrolled }, now = Date.now()) {
    this.scrolled = scrolled;
    this.checks(cx);
    this.moves.idles(cx, () => this.mayIdle());
    this.lights(cx, now);
    this.strolls(cx, now);
    this.stars(cx, now);
    // It may not have been able to start as the pointer came, right after a scroll, say, or was stopped since.
    if (this.rest?.isLong) this.wakes(cx, "pointer");
    if (this.tickedAt !== null && now - this.tickedAt > GAP_MS) this.leftAt ??= this.tickedAt;
    this.tickedAt = now;
    const isBehind = !inFront();
    // Kept whether it stands there or not, or it would count all the hours it didn't as ones you were away.
    if (isBehind) this.leftAt ??= now;
    else if (this.leftAt !== null) {
      // Back for a moment in between is still away.
      if (now - this.leftAt >= AWAY_MS) this.away = { from: this.away?.from ?? this.leftAt, to: now };
      this.leftAt = null;
      this.quietTill = now + SETTLES_MS;
    }
    if (this.away && !isBehind && now - this.away.to > AWAY_MS) this.away = null;
    if (!this.form) return;
    if (isBehind) {
      if (this.bubble) this.hush(cx, now);
      return;
    }
    const told = {
      pets: this.pets.filter(({ address }) => this.places.has(address)),
      missed: 0,
      day: this.day,
      now,
    };
    if (this.bubble) {
      const { key, who, at, up } = this.bubble,
        isTrue = !who || SAYINGS.some(({ of }) => of(told).some((one) => one.key === key));
      if (up && (!isTrue || (!this.over && now - at > SHOWS_MS))) this.hush(cx, now);
      return;
    }
    if (this.over || now < this.quietTill || now - scrolled < SETTLES_MS || isTyping()) return;
    if (this.away) told.missed = shippedIn(log.filter(({ at }) => at > this.away.from && at <= this.away.to)).length;
    const said = this.said(now),
      next = sayingOf(told, said, now - this.lastAt);
    if (!next) return;
    if (next.who && this.roam.walks.has(next.who)) return; // Once it stands.
    if (next.key.startsWith("missed")) this.away = null;
    this.lastAt = now;
    this.keep(now, said.add(next.key));
    this.bubble = { ...next, at: now, up: false };
    asksFor("what an animal on the hills says", cx);
    cx.timer.after(NEXT, (cx) => {
      if (this.bubble?.key !== next.key) return;
      this.bubble.up = true;
      asksFor("what an animal on the hills says", cx);
    });
  }
  hush(cx, now) {
    const { key } = this.bubble;
    this.bubble.up = false;
    this.quietTill = now + SETTLES_MS;
    asksFor("what an animal on the hills says", cx);
    cx.timer.after(200, (cx) => {
      if (this.bubble?.key !== key || this.bubble.up) return;
      this.bubble = null;
      asksFor("what an animal on the hills says", cx);
    });
  }
  said(now) {
    try {
      const { day, keys } = JSON.parse(localStorage.getItem(SAID));
      if (day === dayOf(now)) return new Set(keys);
    } catch {}
    return new Set();
  }
  keep(now, keys) {
    localStorage.setItem(SAID, JSON.stringify({ day: dayOf(now), keys: [...keys] }));
  }

  // With nobody at work nothing draws the sidebar for hours, so while an hour turns the hills for the next step of its light are made here, and the
  // sidebar is drawn once they are: every minute or so, never in between, and not while you type or scroll.
  lights(cx, now) {
    if (!this.how || now - this.lookedAt < LOOKS_MS || now - this.scrolled < SETTLES_MS) return;
    if (isTyping() && now - this.litAt < LATE_MS) return; // Words can lie in a box all day.
    this.lookedAt = now;
    const goesOn = (cx) => {
      if (!this.how) return;
      this.litAt = now;
      if (this.shown?.its !== scene({ ...this.how, now }, cx, redraw)) asksFor("the light on the hills", cx);
    };
    if (scene({ ...this.how, now }, cx, goesOn)) goesOn(cx);
  }
  // Has one of them walk or do its trick when it's time, and whoever is on the way go on. A step draws them and nothing else, but for what can be pointed at
  // while the pointer is there, and the sidebar once as a walk ends.
  strolls(cx, now) {
    const { roam } = this;
    if (this.form !== "town" || hushed() || now - this.scrolled < SETTLES_MS) return;
    // Every step would hold up your letters a little. Words can lie in a box all day and the processor can be full for long, and nobody hangs in
    // the middle of a leap until that's over.
    if (roam.goes && (isTyping() || told(FULL))) {
      roam.lands();
      this.moves.draws("crew", cx);
      asksFor("an animal that walked on the hills", cx);
      return;
    }
    if (!this.mayIdle()) return;
    if (!roam.goes) {
      if (this.others() || isTyping()) return;
      const stays = [this.pointed, this.bubble?.who];
      if (!roam.lives(now, { asleep: (pet) => asleep(pet, now), stays, plain: Boolean(holiday()?.is) })) return;
    } else if (now - this.strodeAt < STUCK_MS) return;
    const chain = ++this.strides,
      next = (cx) => {
        const { ms } = roam;
        this.strodeAt = Date.now();
        cx.timer.after(ms, (cx) => {
          if (chain !== this.strides || !roam.goes) return;
          // Held up, it goes on from there with the next tick that may.
          if (!this.mayIdle() || hushed() || isTyping()) return;
          const isThere = roam.step(ms);
          this.moves.draws("crew", cx);
          // What lives on its own there is to stay clear of where it stands now (`liesOver`), which only the sidebar's own draw does.
          if (isThere) asksFor("an animal that walked on the hills", cx);
          else if (this.over) this.drawPeople(cx);
          if (roam.goes) next(cx);
        });
      };
    next(cx);
  }
  drawPeople(cx) {
    try {
      if (this.peopleView) cx.notify(this.peopleView);
    } catch {
      this.peopleView = undefined;
    }
  }
  // Has one fall when it's time. One that was due while nobody could see it isn't made up for.
  stars(cx, now) {
    const isNight =
      this.form === "town" &&
      this.shown?.its.light === "night" &&
      this.shown.its.own === 1 &&
      !isStill() &&
      window()?.visible !== false;
    if (!isNight || !this.fallsAt || now - this.fallsAt > FALLS.late) {
      this.fallsAt = isNight ? now + FALLS.least + chance(Math.floor(now / 1000), 95) * FALLS.more : null;
      return;
    }
    if (now < this.fallsAt || this.star || told(FULL)) return;
    if (hushed() || isTyping() || now - this.scrolled < SETTLES_MS) return;
    this.fallsAt = null;
    const star = (this.star = { nth: ++this.fallen, isDown: false }),
      draws = (cx, change) => {
        if (this.star !== star) return;
        change();
        this.drawSky(cx);
      };
    this.drawSky(cx);
    cx.timer.after(NEXT, (cx) => draws(cx, () => (star.isDown = true)));
    cx.timer.after(DOWN.duration + 5 * NEXT, (cx) => draws(cx, () => (this.star = null)));
  }
  drawSky(cx) {
    try {
      if (this.skyView) cx.notify(this.skyView);
    } catch {
      this.skyView = undefined; // Gone, and the next draw has another.
    }
  }
  // The sky it falls through, in a view of its own, so nothing else is drawn for it.
  falls(t, wide, tall) {
    this.skyView = t.motion.own?.entity;
    const { star } = this,
      side = -1, // Always from the right, as one shower's do.
      ends = 72, // Over the hills.
      top =
        star &&
        tall - ends - FALLS_BY.y - chance(star.nth, 97) * Math.max(0, Math.min(160, tall - 60 - ends - FALLS_BY.y)),
      left = star && CELL * Math.round((wide * (0.5 - side * (0.08 + 0.3 * chance(star.nth, 98)))) / CELL);
    return div()
      .size_full()
      .overflow_hidden()
      .children(
        star
          ? [
              div()
                .id(`town-star-${star.nth}`)
                .absolute()
                .left(left + (star.isDown ? side * FALLS_BY.x : 0))
                .top(top + (star.isDown ? FALLS_BY.y : 0))
                .size(CELL)
                .opacity(star.isDown ? 0 : 1)
                .transition("left", DOWN)
                .transition("top", DOWN)
                .transition("opacity", BURNS)
                .children(
                  Array.from({ length: TAIL }, (_, i) =>
                    div()
                      .absolute()
                      .left(-side * 2 * CELL * i)
                      .top(-CELL * i)
                      .w(2 * CELL)
                      .h(CELL)
                      .bg("#f4f6ff")
                      .opacity((1 - i / TAIL) ** 1.6),
                  ),
                ),
            ]
          : [],
      );
  }

  // Whether anything may move in it. Memory that's short or words in a box don't hold it still (12/24).
  canMove() {
    return this.form === "town" && !isStill() && inFront();
  }
  // The cars go on by themselves wherever the hills can be seen, also behind the window you're in.
  mayIdle() {
    return (
      this.form === "town" &&
      !isStill() &&
      window()?.visible !== false &&
      !told(FULL) &&
      Date.now() - this.scrolled > SETTLES_MS
    );
  }
  // Its first steps would be felt in a slide or a scroll.
  mayStart(now = Date.now()) {
    return this.canMove() && !this.others() && !hushed() && now - this.scrolled > SETTLES_MS;
  }
  // `why` is "news" or "pointer".
  wakes(cx, why) {
    if (!this.mayStart()) return;
    if (why === "news") {
      if (Date.now() - this.movedAt < APART_MS) return;
      this.movedAt = Date.now();
      cx.timer.after(LASTS_MS, () => this.rests());
    }
    this.moves.go(cx, () => this.canMove());
  }
  checks(cx) {
    // Herdr doesn't say that the pointer left past the window's edge, or onto a card.
    const at = globalThis.window?.mouse_position?.();
    if (this.over && this.box && at && !within(at, this.box)) this.points(false, cx);
    if (this.others()) this.moves.rest();
  }
  // Unless the pointer is there, or something that shipped just now has it move a little longer.
  rests() {
    if (!this.rest?.isLong && Date.now() - this.movedAt >= LASTS_MS - 100) this.moves.rest();
  }
  // The pointer is over it, or left.
  points(over, cx) {
    this.over = over;
    this.turned(cx);
    if (over) this.drawPeople(cx); // Where they are by now.
    if (!over) this.pointed = null;
    const rest = (this.rest = over ? {} : null);
    if (!over) return this.rests();
    cx.timer.after(RESTS_FOR_MS, (cx) => {
      if (this.rest !== rest) return;
      rest.isLong = true;
      this.wakes(cx, "pointer");
    });
  }

  // Before it's drawn, as this `form`, with `shipped` things of today and `pets` as { address, name, app, state, steps, yours, since,
  // finished, wears, hq }, as Home has them (shared/home-data.js), where `yours` is what it asks (YOURS in work-states.js).
  // `shipped` is null until the log has been read, so what it has isn't taken for news.
  set(t, { form, wide, pets, shipped = null, day = null, cx }) {
    if (!form) {
      this.leave();
      return;
    }
    Object.assign(this, { form, pets, day });
    const front = placesIn(wide);
    this.places = placesOf(this.places, pets, front);
    // The rest are out on the land for as long as there's room, with a place past those at the front.
    const outside =
      form === "town"
        ? pets
            .filter(({ address, wears, state }) => !this.places.has(address) && isAnimal(wears) && !asks({ state }))
            .slice(0, MOST - this.places.size)
        : [];
    outside.forEach(({ address }, i) => this.places.set(address, front + i));
    // HQ ends a turn at every message, so that's no news.
    const states = new Map(pets.filter(({ hq }) => !hq).map(({ address, state }) => [address, state])),
      ended = [...states].find(([one, state]) => ENDED.includes(state) && RAN.includes(this.states.get(one)));
    this.states = states;
    this.cameAt ??= Date.now();
    const aside = asideIn(cellsIn(wide)),
      homes = new Map(this.standing().map((pet) => [pet.address, this.homeAt(pet, wide)]));
    if (form !== "town") this.roam.stops();
    else
      this.roam.settle({
        pets: this.standing(),
        outside: outside.map(({ address }) => address),
        all: pets.map(({ address }) => address),
        home: (address) => homes.get(address),
        spots: spotsIn(wide, aside, EDGE),
        land: landIn(wide, aside),
        wide,
        may: this.mayIdle() && !isTyping() && Date.now() - this.cameAt > STANDS_FOR,
        still: isStill(),
      });
    for (const { address } of outside) if (!this.roam.at.has(address)) this.places.delete(address);
    if (ended) this.roam.due = ended[0];
    // A draw has the light they last had, since only `lights` moves that on.
    this.how = { wide: cellsIn(wide), dark: isDark(t), shipped, still: isStill() };
    this.litAt ??= Date.now();
    const was = this.shown,
      its = scene({ ...this.how, now: this.litAt }, cx, redraw);
    if (ended || (was && was.shipped !== null && shipped > was.shipped))
      cx.timer.after(NEXT, (cx) => this.wakes(cx, "news"));
    if (was) was.shipped = shipped;
    if (!its || was?.its === its) return;
    // One step of the light is too little to see, so it's there at once, with one draw. One more oak comes in over what was there, and so does
    // the light after a while away.
    if (was && this.isIn && was.its.lies === its.lies && isNear(was.its.sky, its.sky)) {
      this.shown = { its, shipped };
      this.nth++;
      return;
    }
    this.under = was;
    this.shown = { its, shipped };
    this.nth++;
    this.isIn = false;
    const isMine = () => this.shown?.its === its;
    cx.timer.after(NEXT, (cx) => {
      if (!isMine()) return;
      this.isIn = true;
      asksFor("the hills coming in", cx);
      cx.timer.after(COMES.duration + NEXT, (cx) => {
        if (!isMine()) return;
        this.under = null;
        asksFor("the hills coming in", cx);
      });
    });
  }

  // All that `part` comes from but its clock, which has it drawn itself (town-moves.js), so it isn't drawn again with every draw of the list
  // over it: a press on a section drew all of it twice, 18 ms each time. `people` has no such thing, since a card is never to say what was.
  look(part, wide) {
    if (part === "people") return null;
    if (part === "falls") return JSON.stringify([wide, this.star]);
    return JSON.stringify([
      this.shown && this.nth,
      this.isIn,
      Boolean(this.under),
      wide,
      part === "front" && this.shown?.shipped > 0,
      part === "crew" && [
        holiday()?.name,
        this.roam.cuts,
        ...this.inView().map((pet) => [pet.address, pet.app, pet.state, pet.wears, this.spot(pet, wide)]),
      ],
    ]);
  }
  // Behind the list and all of the hills, in a box that says how far up it goes. Another hour's comes in over the one before.
  sky(wide, tall) {
    const isNight = this.shown?.its.light === "night",
      [was, is] = [this.under?.its, this.shown?.its].map((its) => new Map(its && skiesOf(its)));
    return div()
      .size_full()
      .children(
        [...new Set([...was.keys(), ...is.keys()])].map((file) =>
          image(`mods/tc-side/${file}`)
            .id(`town-sky-${file}`)
            .absolute()
            .top(-SKY_CUT)
            .h_full()
            .left((wide - SKY_ROOM) / 2)
            .w(SKY_ROOM)
            .opacity((this.isIn ? is : was).get(file) ?? 0)
            .transition("opacity", COMES),
        ),
      )
      .children(
        (isNight ? this.starsIn(wide, tall) : [])
          .filter(({ isLive }) => !isLive)
          .map(({ left, up, part }) => div().absolute().left(left).bottom(up).size(CELL).bg("#dfe6ff").opacity(part)),
      );
  }
  // The stars over those the hills have, fewer and fainter the higher, up to where the sky has all but gone. Every fourth is one that's alive.
  starsIn(wide, tall) {
    return Array.from({ length: STARS }, (_, i) => ({
      i,
      left: CELL * Math.round((chance(i, 41) * wide) / CELL),
      up: HIGH * CELL - HORIZON - 24 + i * STAR_UP,
      // Clear of the list's last rows, which the sky goes a little under, and of the next one, which is there a moment before the sky gives way.
      isLive: !isStill() && i % 4 === 1 && HIGH * CELL - HORIZON - 24 + i * STAR_UP < tall - 100,
    }))
      .filter(({ up }) => up < tall * 0.8)
      .map((one) => ({ ...one, part: 0.5 * (1 - one.up / tall) * (this.shown?.its.own ?? 1) }));
  }
  // What Herdr moves by itself (town-alive.js), which belongs in the sidebar's own view: the stars up in the "sky", and all the hills have. There's
  // none with less motion asked for, where only the ground shows, or under what lies over it, and it's still while no agent works.
  lives(where, wide, tall = 0) {
    if (this.form !== "town" || isStill()) return [];
    const over = where === "sky" ? [] : this.liesOver(wide),
      turns = this.pets.some(({ state }) => state === "working"),
      one = (its) => slot({ ...its, turns });
    return [this.under?.its, this.shown?.its].filter(Boolean).map((its) =>
      div()
        .id(`town-lives-${where}-${its.key}`)
        .absolute()
        .inset_0()
        .opacity(Number((its === this.shown.its) === this.isIn))
        .transition("opacity", COMES)
        .children(
          where === "sky"
            ? its.light === "night"
              ? starSlots(
                  this.starsIn(wide, tall).filter(({ isLive }) => isLive),
                  turns,
                )
              : []
            : clearOf(placed(its, wide), over).map(one),
        ),
    );
  }
  // Whoever stands there with what they work on, what one of them says, and the button that folds it all.
  liesOver(wide) {
    const who = this.standing().map((pet) => {
      const { left, up, across } = this.spot(pet, wide);
      return { left: left - 16, bottom: up - 2, wide: across + 24, tall: headOf(pet) + 6 };
    });
    const says = this.bubble && (!this.bubble.who || this.places.has(this.bubble.who)) ? this.saysAt(wide) : null;
    return [
      ...who,
      ...(says ? [{ left: says.left, bottom: says.bottom - 6, wide: says.px, tall: SAYS_HIGH + 14 }] : []),
      {
        left: wide - FOLD.right - FOLD.size,
        bottom: HIGH * CELL - FOLD.top - FOLD.size,
        wide: FOLD.size,
        tall: FOLD.size,
      },
    ];
  }
  // Its layers from the back to the front, each for a view of its own, so a step of the clock draws only the fog and the crew.
  back(_t, wide) {
    return this.land("back", wide);
  }
  fog(t, wide) {
    if (!this.shown) return div();
    const { its } = this.shown;
    return div()
      .size_full()
      .overflow_hidden()
      .child(
        layer(its, fogOf(its, this.moves.seenBy("fog", t, this.moves.on ? 3 * STEP : STEP, { by: "road" })), wide)
          .id("town-fog")
          .opacity(this.isIn || this.under ? 1 : 0)
          .transition("opacity", COMES),
      );
  }
  // `shipped(cx)` goes to all of what shipped.
  front(_t, wide, shipped) {
    return this.land("front", wide)
      .id("town-strip")
      .when(this.shown?.shipped > 0, (el) => el.cursor_pointer().on_click((_e, cx) => shipped(cx)));
  }
  land(part, wide) {
    if (!this.shown) return div();
    const was = this.under?.its,
      comes = (its, isIn) =>
        layer(its, its[part], wide)
          .id(`town-${part}-${its.key}`)
          .opacity(isIn ? 1 : 0)
          .transition("opacity", COMES);
    return (
      div()
        .size_full()
        .overflow_hidden()
        // The old land stays whole under the new, or the sky would show through both halfway. The sky's own top is see-through, so it goes.
        .children(was ? [comes(was, part === "front" || !this.isIn)] : [])
        .child(comes(this.shown.its, this.isIn))
    );
  }
  // The cars on the highway, and the far city's windows.
  cars(t, wide) {
    if (!this.shown) return div();
    const { its } = this.shown;
    return div()
      .size_full()
      .overflow_hidden()
      .child(
        this.traffic(t, its, wide)
          .id("town-cars")
          .opacity(this.isIn || this.under ? 1 : 0)
          .transition("opacity", COMES),
      );
  }
  traffic(t, its, wide) {
    const at = this.moves.seenBy("cars", t, STEP, { by: "road", eases: true });
    this.out = carsOut(its, at, this.out, Date.now());
    return layer(its, carsOf(its, at, { out: this.out, lived: this.moves.lived, pace: paceAt(this.moves.glow) }), wide);
  }
  // Whoever stands there, as a picture alone.
  crew(t, wide) {
    if (!this.shown) return div();
    const at = this.moves.seenBy("crew", t, STEP, { rests: true });
    return div()
      .size_full()
      .overflow_hidden()
      .children(
        this.inView().flatMap((pet) =>
          this.stands(t, this.shown.its, pet, this.spot(pet, wide), this.moves.on ? at : null),
        ),
      );
  }
  stands(t, { casts, isDarkOut }, pet, { left: stood, up, across, pose, next, late, isAfloat = false }, at) {
    const now = beatOf(pet, pose, at, late),
      left = stood + CELL * (now?.on ?? 0),
      long = Math.round(casts * SHADOW), // Longer to one side with the sun low.
      inks = isDarkOut && !isDark(t) ? onDark(t) : t;
    return [
      // What keeps it on the ground, which water has none of.
      ...(isAfloat
        ? []
        : [
            div()
              .absolute()
              .left(left + 2 + Math.min(0, long))
              .bottom(up - 1)
              .w(across - 4 + Math.abs(long))
              .h(3)
              .bg("#1a2a50")
              .opacity(isDark(t) ? 0.34 : 0.2),
          ]),
      div()
        .id(`town-crew-${pet.address}`)
        .absolute()
        .left(left)
        .bottom(up - airOf(pet) + CELL * (now?.up ?? 0))
        // At rest it's the first of what it does, wherever the clock stopped. Herdr has to read the rest once, which is while the clock gets going.
        .child(
          figure(
            inks,
            pet,
            now?.as ?? pose,
            at === null || this.moves.along === 1 ? next : [...next, ...nextOf(pet, pose)],
            isAfloat,
          ),
        ),
    ];
  }
  // Folds the hills away. It's there only while the pointer is on them, or the keyboard is on its stop, up in the sky and so over nobody.
  foldButton(t, does) {
    return div()
      .absolute()
      .top(FOLD.top)
      .right(FOLD.right) // Over the gear in the foot.
      .child(
        trade(t, "town-fold", null, {
          id: "town-fold",
          icon: "mods/tc-docs/chevron-down.svg",
          tip: "Hide the hills",
          does,
          line: ICON,
          keeps: this.over,
        }),
      );
  }
  standing() {
    return this.pets.filter(({ address }) => this.places.has(address));
  }
  // Those and whoever walks off, the furthest back first.
  inView() {
    const all = this.standing(),
      up = ({ address }) => Math.max(ROW_UP, this.roam.where(address).up);
    return this.isOpen ? [...all, ...this.roam.leaving.values()].sort((a, b) => up(b) - up(a)) : all;
  }
  // Whether there's land to be out on.
  get isOpen() {
    return this.form === "town" && this.roam.wide !== null;
  }
  // What of them can be pointed at and pressed, and what one of them says. `open(address, cx)` goes to a session and `answer(pet, cx)` to what it
  // asks. `who(pet, el, how)` puts the card of its row in the list on a session, or gives null, and `menu(pet, e, cx)` opens that row's menu.
  people(t, { wide, open, answer, who = (_pet, _el, _how) => null, menu = (_pet, _e, _cx) => {} }) {
    if (!this.form) return div();
    this.peopleView = t.motion?.own?.entity;
    return (
      div()
        .size_full()
        .overflow_hidden()
        .children(
          this.inView()
            .filter((pet) => this.places.has(pet.address))
            .map((pet) => this.pet(t, pet, wide, { open, who, menu })),
        )
        // One that no longer stands there takes what it said along.
        .children(
          this.bubble && (!this.bubble.who || this.places.has(this.bubble.who)) ? [this.says(t, wide, answer)] : [],
        )
    );
  }
  // Where one stands, in px: its middle `x`, its `left`, how far `up`, and how much it takes `across`.
  spot(pet, wide) {
    const size = sizeOf(pet),
      isHere = this.isOpen && wide === this.roam.wide,
      { as, left, up, next = [] } = isHere ? this.roam.where(pet.address) : this.homeAt(pet, wide),
      pose = as ?? poseOf(pet.hq ? { ...pet, looks: this.gazeOf(wide) } : pet);
    return {
      pose,
      next,
      isAfloat: isHere && this.roam.isAfloat(pet.address),
      late: 3 * (this.places.get(pet.address) ?? 0), // Each goes a little after the one beside it.
      across: size,
      left,
      up,
      x: left + size / 2,
    };
  }
  // Where HQ looks: toward whoever reported last, who is to its right, or up at one that's out on the land.
  gazeOf(wide) {
    const last = reporterOf(this.standing());
    if (!last) return "stands";
    return this.spot(last, wide).up > ROW_UP ? "up" : "right";
  }
  // Its place in the row at the front, as { left, up }.
  homeAt(pet, wide) {
    const place = Math.min(this.places.get(pet.address), placesIn(wide) - 1), // One with none there is never at it.
      step = (wide - 2 * EDGE) / placesIn(wide),
      // By its own body, so it stays where it is as it starts and ends.
      left = CELL * Math.round((EDGE + step * (place + 0.5) - ROOM / 2) / CELL + (pet.hq ? 0 : DOT)),
      up = Math.round(groundAt((left + sizeOf(pet) / 2 - wide / 2) / CELL)) * CELL - FEET - CELL * (place % 2);
    return { left, up };
  }
  pet(t, pet, wide, { open, who, menu }) {
    const { address, name, state, since } = pet,
      { left, up, across } = this.spot(pet, wide),
      head = headOf(pet),
      id = `town-pet-${address}`,
      speaker = this.bubble?.who && this.standing().find((one) => one.address === this.bubble.who),
      // Up to where what one says starts, or pointing at that would point at who's behind it too.
      high = speaker ? Math.min(head, this.sayAt(speaker, wide) - up) : head,
      face = div().id(`${id}-face`).w(across).h(high);
    return (
      div()
        .id(id)
        .absolute()
        .left(left)
        .bottom(up - 2)
        .w(across)
        .h(high + 2)
        .cursor_pointer()
        // The ground lights up under whoever you point at.
        .border_b(2)
        .border_color("#fff4d800")
        .hover((s) => s.border_color("#fff4d8a0"))
        // Its card says as much as its bubble.
        .on_hover((over, cx) => {
          // That it left one can be told after that it's on the next.
          if (over) this.pointed = address;
          else if (this.pointed === address) this.pointed = null;
          if (over && this.bubble?.who === address) this.hush(cx, Date.now());
        })
        .on_click((_e, cx) => {
          cx.stop_propagation();
          open(address, cx);
        })
        .on_mouse_down("right", (e, cx) => menu(pet, e, cx))
        // The card stands beside the sidebar, however far in who it's about stands.
        .child(
          who(pet, face, { past: Math.max(0, wide - left - across) }) ??
            face.map(tipOn(t, id, { title: called(name, address), under: stateSaid(state, { since }) })),
        )
    );
  }
  // How high over the bottom one says something: over its head, or as high as fits where there's only the ground.
  sayAt(pet, wide) {
    return Math.min(this.spot(pet, wide).up + headOf(pet), placeOf(this.form) - SAYS_HIGH - 2);
  }
  // Over whoever says it, or over the town's middle.
  saysAt(wide) {
    const { who, name = "", says } = this.bubble,
      pet = who ? this.pets.find(({ address }) => address === who) : null,
      px = Math.min(wide - 2 * EDGE, textPx(name + says, SAYS_TEXT) + 2 * SAYS_PAD + 2),
      spot = pet ? this.spot(pet, wide) : null,
      hq = pet && !pet.hq && this.standing().find((one) => one.hq),
      // Past HQ, whose hat is higher than what one beside it says, as far as that still points at who says it.
      least = hq ? Math.min(this.spot(hq, wide).left + sizeOf(hq) + 4, spot.x - POINTS) : EDGE,
      left = Math.max(EDGE, Math.min(wide - EDGE - px, Math.max(least, Math.round((spot?.x ?? wide / 2) - px / 2)))),
      bottom =
        pet || this.form === "pets" ? (pet ? this.sayAt(pet, wide) : LOWEST + HEAD) : placeOf("town") - SAYS_HIGH;
    return { pet, px, spot, left, bottom };
  }
  says(t, wide, answer) {
    const { name = "", says, up } = this.bubble,
      { pet, px, spot, left, bottom } = this.saysAt(wide);
    return (
      div()
        .id("town-says")
        .absolute()
        .left(left)
        .bottom(bottom)
        .w(px)
        // What the town itself says is about what shipped, which a press on it opens.
        .when(Boolean(pet), (el) =>
          el.map(
            tipOn(t, "town-says", {
              title: called(pet.name, pet.address),
              under: stateSaid(pet.state, { since: pet.since }),
            }),
          ),
        )
        .child(
          pop(div(), up)
            .id("town-says-in")
            .h(SAYS_HIGH)
            .px(SAYS_PAD)
            .flex()
            .items_center()
            .justify_center()
            .rounded(lookOf(t).corner)
            .border_1()
            .border_color(lookOf(t).rim)
            .bg(t.popover)
            .map(raised.tip)
            .text_size(SAYS_TEXT)
            .text_color(t.foreground)
            .when(Boolean(pet), (el) =>
              el.cursor_pointer().on_click((_e, cx) => {
                cx.stop_propagation();
                answer(pet, cx);
              }),
            )
            // A long name is cut, and what it's there to say only where that wouldn't fit by itself.
            .when(Boolean(name), (el) => el.child(div().min_w(0).truncate().child(name)))
            .child(
              textPx(says, SAYS_TEXT) > px - 2 * SAYS_PAD - 2
                ? div().min_w(0).truncate().child(says)
                : div().flex_none().whitespace_nowrap().child(says),
            )
            // It ends in two steps down to whoever says it, like everything here is made of blocks.
            .children(
              (pet ? [8, 4] : []).map((side, i) =>
                div()
                  .absolute()
                  .left(spot.x - left - 1 - side / 2)
                  .bottom(-3 - 2 * i)
                  .w(side)
                  .h(3 - i)
                  .bg(t.popover)
                  .border_color(lookOf(t).rim)
                  .border_l(1)
                  .border_r(1)
                  .when(i === 1, (el) => el.border_b(1)),
              ),
            ),
        )
    );
  }
}
