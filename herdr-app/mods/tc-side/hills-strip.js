// The Bay's hills at the sidebar's bottom (hills-scene.js), in a place of their own that's always as high, and on them the sessions that run now
// (hills-crew.js), HQ first, as they are on Home: one at work does what only its animal does, one that needs you calls, the rest lie down. Each thing
// that shipped today is an oak. The list over it gives way (`gives` in sections.js), and in a window too short for all of it nothing
// is there. Something small always goes on in it: Herdr itself moves the cars, the ferry, the city's lights, the water, the clouds and the like (hills-alive.js), whoever flies
// and the fog's edge creep, and now and then at night a star falls. All of it is livelier while the pointer rests there, and for a few seconds on
// news (hills-moves.js). The animals live on all of the land, and now and then one walks or does its trick (hills-roam.js).
//
// Now and then one of them says a few words, one at a time and each thing once a day (SAYINGS). To stop that, empty the list.

import { div, image } from "gpui-kit";
import { window } from "herdr";
import { dayOf } from "./shared/activity.js";
import { ROUND } from "./shared/folded.js";
import { isInBox, isTyping } from "./shared/keep-typing.js";
import { hushed } from "./shared/quiet.js";
import { within } from "./shared/hover-card.js";
import { ICON, ROW, isDark } from "./shared/look.js";
import { PIXEL, PIXEL_TAIL, pixelBox, pixelTail, pixelType } from "./shared/pixel-face.js";
import { trade } from "./shared/row-end.js";
import { LIST_END } from "./parts.js";
import { asleep, poseOf, reporterOf } from "./shared/figure.js";
import { holiday } from "./shared/holidays.js";
import { FIRE, fireFile } from "./shared/fireworks.js";
import { landOn } from "./shared/holidays.js";
import { allTurning, gathered } from "./shared/turning.js";
import { NEXT, isStill, pop } from "./shared/motion.js";
import { shippedIn } from "./shared/shipped.js";
import { told } from "./shared/tell.js";
import { tipOn, tipRoom } from "./shared/tip.js";
import { FULL } from "./usage-foot.js";
import { opened, stateColor, stateSaid, stepState, urgency } from "./shared/work-states.js";
import { ROW_PX, blankBefore, endPx, rowEnd } from "./shared/steps-view.js";
import { Plays, moveOf, unseen } from "./shared/plays.js";
import { called } from "./shared/session-name.js";
import { MARK, beatOf, bodyIn, drawnAs, figure, headOf } from "./hills-crew.js";
import { STEP, HillsMoves, paceAt } from "./hills-moves.js";
import { HQ_ANIMAL, isAnimal, isDrawn, isFlying } from "./shared/agent-animals.js";
import { asksFor } from "./shared/stalls.js";
import { HOUSE, SEA, TREE, groundAt } from "./hills-bay.js";
import { clearOf, drifts, placed, slot, starSlots, wheelOf } from "./hills-alive.js";
import { drawAnimal, portrait, waterOf } from "./shared/animals.js";
import { sizeAt } from "./shared/hills-pets.js";
import { AT_SEA, Roam, asks, beatIn, landIn, spotsIn } from "./hills-roam.js";
import {
  CELL,
  HIGH,
  LOST_MS,
  asideIn,
  cellsIn,
  fogOf,
  homeIn,
  keptMore,
  layer,
  mix,
  moreOf,
  plainAt,
  scene,
} from "./hills-scene.js";
import { PONDS, landsOf, skiesOf } from "./shared/sky.js";
import { STAR } from "./hills-sky.js";
import { chance, isNear } from "./hills-day.js";
import { FACT_SPACE } from "./shared/spaced.js";

const MOST = 17, // HQ and sixteen more.
  ROOM = 44, // For each at the front, with room for what it does.
  EDGE = 8,
  LEAST = 24; // What the pointer has to hit is at least so wide and tall, however small who stands there is.
const FOLD = { top: 8, right: 17, size: 24 }; // Where its button is.
const placesIn = (wide) => Math.min(MOST, Math.floor((wide - 2 * EDGE) / ROOM));
/** @type {Transition} */
const COMES = { duration: 480, easing: "ease-out" };
const SAYS_PAD = 8,
  SAYS_HIGH = 22,
  POINTS = 10, // How far in from its end it can point down, clear of its corner.
  SHADOW = 5, // How long one's shadow is with the sun as high as it is, in px.
  BESIDE = 5 * CELL, // How far to the right its pond is of one that only stands at it.
  FEET = 5 * CELL, // How far under the ground's edge they stand,
  ROW_UP = 20; // Nobody in the row at the front stands higher than that.
const inFront = () => globalThis.window?.is_window_active?.() !== false;

// How high its place is as the "hills", as the "low" ones, as its heading alone, or as nothing. The low ones are all of the land, up to just over the
// trees on the far ridge, with less sky: any lower and those were cut off.
const LOW = 60 * CELL;
export const placeOf = (form) =>
  form === "hills" ? HIGH * CELL : form === "low" ? LOW : form === "shut" ? ROW + LIST_END : 0;

// Where the sky over it starts: a little under the water's far edge, which covers its last row (draw-sky.mjs).
export const HORIZON = SEA * CELL - 24;
const SKY_ROOM = 9000, // Wider than the sky ever is, so its height alone says how large it's drawn, also on its way to another.
  SKY_CUT = 4, // Cut off its top, where nothing is yet: between two pixels, Herdr lets a hair of a picture's bottom show there.
  STARS = 28,
  STAR_UP = 10; // From one to the next.
// The color the ground goes on with under it, told to the sidebar's foot, or null with no ground there.
export const GROUND = "tc.hills.ground";
// That ground in the foot, on down to the sidebar's bottom and round its corners. It fades in once the hills are there and out as they fold, for which
// it's `last` what it was. It's in a box that cuts it, as the hills are, or at 120% it ended a pixel past them.
// `meadow` puts what's painted on it in the box it's given.
export const groundUnder = (color, last, { wide, high, free, meadow = null }) =>
  last
    ? [
        div()
          .id("hills-grass")
          .absolute()
          .top(0)
          .left(0)
          .w(wide)
          .h(high)
          .overflow_hidden()
          .child(
            div()
              .absolute()
              .top(-high) // Herdr rounds a box by half its height at most, which in the foot is less than this corner.
              .left(0)
              .w(wide)
              .h(2 * high)
              .rounded_b(free ? ROUND : 0)
              .bg(last)
              .opacity(color ? 1 : 0)
              .transition("opacity", { duration: 160, easing: "ease-out" }),
          )
          .children(meadow && color ? [meadow(div().absolute().inset_0())] : []),
      ]
    : [];
// Which place each has, as a Map from address to place. Whoever had one keeps it, or a session that ends would move all the others. New ones
// start in the middle, and HQ is right there, where it has come down to, but for a place too narrow for more than two. With more of them than places, each
// that needs you has one before anybody else. Then there's one in each pose, or several at work would leave nobody asleep, and then the most urgent.
export function placesOf(was, all, places) {
  const lead = places > 2 ? all.find(({ hq }) => hq) : null,
    head = Math.floor((places - 1) / 2),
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
      picked
        .filter((one) => was.get(one) < places && !(lead && was.get(one) === head))
        .map((one) => [one, was.get(one)]),
    );
  if (lead) has.set(lead.address, head);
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

// All that turns there, clear of what's `over` it, as { slots, text }, with where it is as text to compare, and its `fires` and `others` as they're drawn. Kept for each scene while nothing that it
// comes from changes: each draw of the sidebar asked twice, which took 4 of its 36 ms on a full computer (2026-12-31).
const turning = new WeakMap();
function turnsIn(its, wide, over) {
  const was = turning.get(its),
    by = JSON.stringify(over);
  if (was?.wide === wide && was.by === by) return was;
  const all = was?.wide === wide ? was.all : placed(its, wide),
    slots = clearOf(all, over),
    isFire = ({ wheel }) => wheel.startsWith("fire-"),
    fires = gathered(slots.filter(isFire).map((one) => ({ ...one, ...FIRE, file: fireFile(one.wheel) }))),
    now = {
      wide,
      by,
      all,
      slots,
      fires,
      // What drifts is over the small ones, like the sleigh over the stars, and fades by itself, so it's drawn each time.
      others: slots.filter((one) => !isFire(one)),
      drifting: slots.filter(drifts),
      small: gathered(
        slots.filter((one) => !isFire(one) && !drifts(one)).map((one) => wheelOf(one)),
        { inOrder: true },
      ),
      text: slots.map((one) => `${one.left},${one.bottom},${one.wide},${one.isUnder}`).join(), // What drifts stays, and only fades.
    };
  turning.set(its, now);
  return now;
}
const laidOut = (its, wide, over) => (its ? turnsIn(its, wide, over).text : "");
const redraw = (cx) => asksFor("the hills' pictures", cx); // One for all, so whoever waits for the hills is told once.
const AWAY_MS = 5 * 60_000, // Gone for less than this, you missed nothing, and this long after you're back it's no longer said.
  RESTS_MS = 4 * 60_000, // Between two that can wait,
  SOON_MS = 60_000, // and before one that can't, or several who need you would talk your ear off.
  SHOWS_MS = 6000,
  BUSY_MS = 3000, // This long after the pointer last moved in the sidebar nobody says anything.
  NEWS_MS = 2 * 60_000, // Longer ago than that a turn that ended is no longer news.
  LONGEST = 30, // Letters one says at most.
  GAP_MS = 5000, // With no tick for this long, Herdr was minimized or the computer asleep.
  LOOKS_MS = 20_000,
  LOST_TICKS = 9, // Two seconds and a bit, past LOST_MS.
  LATE_MS = 10 * 60_000,
  SETTLES_MS = 2500; // After the window is back, or after the last one.
// As many whole words as fit in `most` letters.
const cutTo = (words, most) => (words.length <= most ? words : `${words.slice(0, most).replace(/[\s,]+\S*$/, "")}…`);
// A few of an agent's own words: all of its line in the list where that's short, or else its first sentence, or as many whole words as fit.
export function brief(line) {
  const words = (line ?? "").trim().replaceAll(FACT_SPACE, ". ").replace(/\s+/g, " ");
  if (words.length <= LONGEST) return words.replace(/[.:]$/, "");
  // The dot after one letter or number, as in "e.g." or "2.", ends no sentence, and one word, like "CI" or "Done", says nothing alone.
  const ends = [...words.matchAll(/(?<!\b\w)[.!;] |: /g)].map(({ index }) => index),
    first = words.slice(
      0,
      ends.find((end) => words.slice(0, end).includes(" ")),
    );
  return cutTo(first, LONGEST);
}
// Who needs you, by name, since several can and the bubble is often the first you hear of it, and the question's number where it has one.
const needs = ({ name, address, yours }) => {
  const rest = yours?.id ? ` needs you: ${yours.id}` : " needs you";
  return `${cutTo(called(name, address), LONGEST - rest.length)}${rest}`;
};
// What there is to say, the most urgent first, each as a list of { key, who, says }. `who` is an address, or null for the hills'. It's only what is so: what
// one asks, the line it has in the list, or what shipped. One that's `isSoon` waits less for its turn, and one that's `isBrief` is said to its end also once
// that line has changed. A key is said once a day. `day` is what `happens` in hills-day.js made of today, `missed` how many shipped while you were away.
export const SAYINGS = [
  {
    isSoon: true,
    of: ({ pets }) =>
      pets
        .filter(({ state }) => state === "blocked")
        .map((pet) => ({
          key: `asks ${pet.address} ${pet.yours?.id ?? pet.since}`,
          who: pet.address,
          says: needs(pet),
        })),
  },
  {
    isSoon: true,
    of: ({ pets }) =>
      pets
        .filter(({ state }) => state === "wrong")
        .map(({ address, since, line }) => ({
          key: `wrong ${address} ${since}`,
          who: address,
          says: brief(line) || "Something went wrong",
        })),
  },
  {
    isSoon: true,
    isBrief: true,
    // HQ ends a turn at every message, so that's no news.
    of: ({ pets, now }) =>
      pets
        .filter(({ hq = false, state, since }) => !hq && ENDED.includes(state) && now - since < NEWS_MS)
        .map(({ address, since, line }) => ({
          key: `ended ${address} ${since}`,
          who: address,
          says: brief(line) || "Finished",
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
  {
    isBrief: true,
    // Whoever's turn it is by chance, or the one at the head of the list would do all the talking.
    of: ({ pets, now, workingLines }) => {
      const working = pets.filter(({ state }) => state === "working"),
        some = (workingLines && working.length ? workingLines(working) : working).filter(({ line }) => line),
        from = Math.floor(chance(Math.floor(now / RESTS_MS), 71) * some.length);
      return [...some.slice(from), ...some.slice(0, from)].map(({ address, line }) => ({
        key: `works ${address} ${brief(line)}`,
        who: address,
        says: brief(line),
      }));
    },
  },
];
// The one to say now, or null. `said` has the keys of today's, and `rested` how long ago the last one was said, in ms.
export function sayingOf(told, said, rested) {
  for (const { isSoon = false, isBrief = false, of } of SAYINGS) {
    if (rested < (isSoon ? SOON_MS : RESTS_MS)) continue;
    const next = of(told).find(({ key }) => !said.has(key));
    if (next) return { ...next, isBrief };
  }
  return null;
}

// When it moves (hills-moves.js): as something ships, as a session finishes, and for as long as the pointer rests there. The first two come
// many times an hour with several sessions at work, so there's a while between any two.
const RESTS_FOR_MS = 150,
  LASTS_MS = 6000,
  APART_MS = 2 * 60_000;
const ENDED = ["done", "shipped"],
  RAN = ["working", "waiting"];
// The pointer that rests on one this long pats it, and the heart that gives goes up by a cell every so often and then stays a moment.
const PATS_MS = 1200,
  HEART_MS = 140,
  HEART_UP = 3,
  HEART_STAYS = 5;

// A falling star, once in a long while at night. Herdr's own motion takes it down, so it's three small draws, and for the second it falls Herdr lays out
// the sidebar again on each frame, so none falls on a full processor, during a scroll or a slide, or while a box of ours has
// words you haven't sent. Keys that go to a terminal are nothing a panel hears of.
const FALLS = { least: 6 * 60_000, more: 9 * 60_000, late: 60_000 },
  SHOWER = { least: 40_000, more: 80_000 }, // On the nights with a shower of them (`hasShower` in shared/holidays.js).
  FALLS_BY = { x: 92, y: 46 }, // In px, over that second.
  TAIL = 7; // Its blocks, each fainter than the one before.
/** @type {Transition} */
const DOWN = { duration: 750, easing: "linear" },
  /** @type {Transition} */
  BURNS = { duration: 330, delay: 400, easing: "ease-out" };

// As `brief`, but one that asks to run something says what, on two lines at most.
const COMMAND = 72;
const short = (asks) =>
  !/^Approve \w+: /.test(asks)
    ? brief(asks)
    : asks.length > COMMAND
      ? `${asks.slice(0, COMMAND - 1).trimEnd()}…`
      : asks;
// What the card over one of them says: who it is, what it's making, how it stands and since when, and what it waits on you for. The card on its row
// has the rest, and down here one that tall would cover the hills it's about.
export const about = ({ name, address, making = null, state, since, line = null, asks = null }) => ({
  title: called(name, address),
  // "Waiting for CI" says all that "Waiting" does.
  under: [
    making,
    state === "waiting" && line?.startsWith("Waiting") ? line : stateSaid(state, { since }),
    asks && short(asks),
  ],
});

// That card: the animal as it is on Home, which does what only it does once as the card comes up, beside its words, with its five steps as its row has them
// and what it asks in the color of needing you. `frame` is where in that it is (shared/plays.js).
const UNDER_TOP = 3; // How far down its head starts, level with the tall letters beside it.
export function cardOf(t, pet, frame = null) {
  const { title, under } = about(pet),
    [making, says, ask] = under,
    { address, animal, state, steps = null } = pet,
    end = { state, steps, now: stepState(state === "shipped" ? "done" : state, state === "wrong") },
    blank = blankBefore(steps, end.now),
    { size, wide, tall, left, top } = portrait(animal);
  return {
    title,
    under: [
      making,
      {
        text: says,
        mark:
          !steps && state === "idle"
            ? null
            : {
                wide: endPx(steps, ROW_PX) - blank,
                // A card over the hills, so its ring turns as its row's does.
                draw: (t) =>
                  div()
                    .ml(-blank)
                    .child(rowEnd(opened(t), `hills-${address}`, end)),
              },
      },
      ask && { text: ask, color: stateColor(t, state) },
    ],
    onlyRead: true,
    pixel: true,
    beside: isDrawn(animal)
      ? {
          wide,
          tall: UNDER_TOP + tall,
          draw: () =>
            div()
              .relative()
              .w(wide)
              .h(UNDER_TOP + tall)
              .flex_none()
              .child(
                div()
                  .absolute()
                  .left(left)
                  .top(UNDER_TOP + top - (frame?.up ?? 0) * CELL)
                  .size(size)
                  .child(drawAnimal(animal, frame?.as ?? poseOf(pet), size))
                  .children(unseen(animal, frame, size)),
              ),
        }
      : null,
  };
}

const STANDS_FOR = 10_000, // How long after they're first there one that comes in walks. Till then they're only being read.
  STUCK_MS = 1500; // With no step for this long somebody on the way has lost the timer.
const SAID = "hills.said",
  WAS_SAID = "town.said"; // Until 2026-12-31, so nothing is said twice on the day of the update. This can go in January 2027.
export class HillsStrip {
  constructor(workingLines = null) {
    this.workingLines = workingLines;
    this.moreKept = keptMore();
    this.moves = new HillsMoves();
    this.roam = new Roam();
    this.strides = 0; // Which timer is theirs, when they last had a step, and since when they're there.
    this.strodeAt = -Infinity;
    this.cameAt = null;
    this.pointed = null; // Whom the pointer is on, who stays and looks at you,
    this.pat = null; // and the heart of one it has rested on, as { address, i }.
    this.plays = new Plays(); // What the animal in its card does.
    this.busyAt = -Infinity; // When the pointer last moved in the sidebar, and where it was.
    this.pointer = null;
    this.peopleView = undefined;
    this.others = () => false; // Whether something else in the sidebar moves, set by the view.
    this.turned = (_cx) => {}; // As the pointer comes or goes, set by the view, for the fold button.
    this.movedAt = -Infinity;
    this.scrolled = 0;
    this.states = new Map(); // How each session stood at the last draw.
    this.places = new Map();
    this.pets = [];
    this.form = null;
    this.day = null; // What `dayIn` in hills-day.js made of today.
    // Herdr keeps a loaded file through updates. The hills and callbacks waiting for them live only as long as this strip.
    this.scenes = new Map();
    this.shown = null; // The hills as they are, null until the first are made, and `under` them the ones they come in over.
    this.under = null;
    this.plain = null; // The sky and the ground's color till then, as `plainAt` has them.
    this.nth = 0; // Which ones they are.
    this.isIn = true;
    this.cameInAt = 0; // When that last changed,
    this.missed = 0; // and how many ticks in a row found them not there yet.
    this.over = false;
    this.box = null; // Where it is in the window, once the pointer has moved over it.
    this.bubble = null; // { key, who, says, isBrief, at, up, isRead, isCard }, the last two while the pointer is on it and its card is up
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
    this.form =
      this.shown =
      this.under =
      this.plain =
      this.bubble =
      this.star =
      this.fallsAt =
      this.how =
      this.litAt =
        null;
    this.over = false;
    this.cameAt = this.pointed = this.pat = null;
    this.roam.stops();
    this.rest = null; // Nothing says that the pointer left what's no longer there.
    this.moves.rest();
    this.moves.forgets("fog", "more", "crew", "fliers");
    this.reported = undefined;
    this.states = new Map();
  }

  // Four times a second while the sidebar can be seen. `log` is the sidebar's, and `scrolled` when the list last was.
  tick(cx, { log, scrolled }, now = Date.now()) {
    this.scrolled = scrolled;
    this.checks(cx, now);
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
      workingLines: this.workingLines,
      missed: 0,
      day: this.day,
      now,
    };
    if (this.bubble) {
      const { key, who, isBrief, at, up } = this.bubble,
        isLeft = !this.bubble.isRead && !this.bubble.isCard,
        isTrue = !who || isBrief || SAYINGS.some(({ of }) => of(told).some((one) => one.key === key));
      if (up && (!isTrue || (isLeft && now - at > SHOWS_MS))) this.hush(cx, now);
      return;
    }
    if (!this.isThere || this.over || isStill() || now < this.quietTill || now - scrolled < SETTLES_MS) return;
    if (now - this.busyAt < BUSY_MS || isTyping() || isInBox()) return;
    if (this.away) told.missed = shippedIn(log.filter(({ at }) => at > this.away.from && at <= this.away.to)).length;
    const said = this.said(now),
      next = sayingOf(told, said, now - this.lastAt);
    if (!next) return;
    if (next.who && this.roam.walks.has(next.who)) return; // Once it stands.
    if (next.key.startsWith("missed")) this.away = null;
    this.lastAt = now;
    this.keep(now, said.add(next.key));
    this.bubble = { ...next, at: now, up: false };
    this.drawSaid(cx);
    cx.timer.after(NEXT, (cx) => {
      if (this.bubble?.key !== next.key) return;
      this.bubble.up = true;
      this.drawSaid(cx);
    });
  }
  hush(cx, now) {
    const { key } = this.bubble;
    this.bubble.up = false;
    this.quietTill = now + SETTLES_MS;
    this.drawSaid(cx);
    cx.timer.after(200, (cx) => {
      if (this.bubble?.key !== key || this.bubble.up) return;
      this.bubble = null;
      this.drawSaid(cx);
    });
  }
  said(now) {
    try {
      const { day, keys } = JSON.parse(localStorage.getItem(SAID) ?? localStorage.getItem(WAS_SAID));
      if (day === dayOf(now)) return new Set(keys);
    } catch {}
    return new Set();
  }
  keep(now, keys) {
    localStorage.setItem(SAID, JSON.stringify({ day: dayOf(now), keys: [...keys] }));
    localStorage.removeItem(WAS_SAID);
  }

  // With nobody at work nothing draws the sidebar for hours, so while an hour turns the hills for the next step of its light are made here, and the
  // sidebar is drawn once they are: every minute or so, never in between, and not while you type or scroll.
  lights(cx, now) {
    if (this.how && this.isLost()) {
      if (this.shown || scene(this.scenes, { ...this.how, now: this.litAt, isBare: true }, cx, redraw)) redraw(cx);
      return;
    }
    if (!this.how || now - this.lookedAt < LOOKS_MS || now - this.scrolled < SETTLES_MS) return;
    if (isTyping() && now - this.litAt < LATE_MS) return; // Words can lie in a box all day.
    this.lookedAt = now;
    const goesOn = (cx) => {
      if (!this.how) return;
      this.litAt = now;
      if (this.shown?.its !== scene(this.scenes, { ...this.how, now }, cx, redraw))
        asksFor("the light on the hills", cx);
    };
    if (scene(this.scenes, { ...this.how, now }, cx, goesOn)) goesOn(cx);
  }
  // Whether the hills should have been there, or all the way in, by now. Their timers go with the view they came from, as at a start, and with nothing else
  // going on no draw came either: at night the room stood black for 20 seconds and more. A draw does the rest (`set`).
  isLost() {
    if (this.shown && this.isIn && !this.under) this.missed = 0;
    else if (++this.missed > LOST_TICKS) {
      this.missed = 0;
      return true;
    }
    return false;
  }
  // Has one of them walk or do its trick when it's time, and whoever is on the way go on. A step draws them and nothing else, but for what can be pointed at
  // while the pointer is there, and the sidebar once as a walk ends.
  strolls(cx, now) {
    const { roam } = this;
    if (!this.form || hushed() || now - this.scrolled < SETTLES_MS) return;
    // Every step would hold up your letters a little. Words can lie in a box all day and the processor can be full for long, and nobody hangs in
    // the middle of a leap until that's over.
    if (roam.goes && (isTyping() || told(FULL))) {
      roam.lands();
      this.drawCrew(cx);
      asksFor("an animal that walked on the hills", cx);
      return;
    }
    if (!this.mayWalk()) return;
    if (!roam.goes) {
      if (this.others() || isTyping()) return;
      const stays = [this.pointed, this.bubble?.who];
      if (!roam.lives(now, { asleep: (pet) => asleep(pet, now), stays, plain: Boolean(holiday()?.is) })) return;
      // Where its way crosses what lives there, that gives way (`liesOver`). Most ways don't, and a draw of the sidebar is a lot for nothing.
      if (this.givesWay()) asksFor("an animal that walks on the hills", cx);
    } else if (now - this.strodeAt < STUCK_MS) return;
    const chain = ++this.strides,
      next = (cx) => {
        const { ms } = roam;
        this.strodeAt = Date.now();
        cx.timer.after(ms, (cx) => {
          if (chain !== this.strides || !roam.goes) return;
          // Held up, it goes on from there with the next tick that may.
          if (!this.mayWalk() || hushed() || isTyping()) return;
          const isThere = roam.step(ms);
          this.drawCrew(cx);
          // What lives on its own there is to stay clear of where it stands now, and can be back where it went by. Only the sidebar's own draw
          // does that, and with nothing to move, it stood the window still for about 40ms at each walk's end.
          if (isThere && this.givesWay()) asksFor("an animal that walked on the hills", cx);
          else if (isThere || this.over) this.drawPeople(cx);
          if (roam.goes) next(cx);
        });
      };
    next(cx);
  }
  // Whether what lives there would be laid out another way by now, by where everyone stands and walks.
  givesWay() {
    return Boolean(
      this.laid && this.laid.now !== laidOut(this.shown?.its, this.laid.wide, this.liesOver(this.laid.wide)),
    );
  }
  // Those that fly have a view of their own.
  drawCrew(cx) {
    this.moves.draws("crew", cx);
    if (this.inView().some((pet) => this.isUp(pet))) this.moves.draws("fliers", cx);
  }
  drawPeople(cx) {
    try {
      if (this.peopleView) cx.notify(this.peopleView);
    } catch {
      this.peopleView = undefined;
    }
  }
  // The words are over the animals, whose mark of who needs you they stand in for. Only where something that moves has to give way to them, or comes
  // back, is it for the whole list, which takes the window 50ms and did so four times for each thing said (2027-01-02).
  drawSaid(cx) {
    if (!this.peopleView || this.givesWay()) return asksFor("what an animal on the hills says", cx);
    this.drawPeople(cx);
    this.drawCrew(cx);
  }
  // Has one fall when it's time. One that was due while nobody could see it isn't made up for.
  stars(cx, now) {
    const isNight =
      this.form &&
      this.shown?.its.light === "night" &&
      this.shown.its.own === 1 &&
      !isStill() &&
      window()?.visible !== false;
    if (!isNight || !this.fallsAt || now - this.fallsAt > FALLS.late) {
      const { least, more } = isNight && landOn(now).hasShower ? SHOWER : FALLS;
      this.fallsAt = isNight ? now + least + chance(Math.floor(now / 1000), 95) * more : null;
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
                .id(`hills-star-${star.nth}`)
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
    return Boolean(this.form) && !isStill() && inFront();
  }
  // The fog's edge and whoever flies go on by themselves wherever the hills can be seen, also behind the window you're in and with the processor full.
  mayIdle() {
    return this.form && !isStill() && window()?.visible !== false && Date.now() - this.scrolled > SETTLES_MS;
  }
  // A walk is three or four draws a second, which a full processor has no room for.
  mayWalk() {
    return this.mayIdle() && !told(FULL);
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
  checks(cx, now = Date.now()) {
    // Herdr doesn't say that the pointer left past the window's edge, or onto a card.
    const at = globalThis.window?.mouse_position?.(),
      was = this.pointer;
    if (at && (at.x !== was?.x || at.y !== was.y)) {
      const { x, width } = this.box ?? { x: 0, width: this.how ? this.how.wide * CELL : 0 };
      if (at.x >= x && at.x <= x + width) this.busyAt = now;
    }
    this.pointer = at ? { x: at.x, y: at.y } : null;
    if (this.box && at && !within(at, this.box)) {
      if (this.over) this.points(false, cx);
      if (this.bubble) this.bubble.isRead = false;
    }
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
    if (!over) this.looksAt(null, cx);
    const rest = (this.rest = over ? {} : null);
    if (!over) return this.rests();
    cx.timer.after(RESTS_FOR_MS, (cx) => {
      if (this.rest !== rest) return;
      rest.isLong = true;
      this.wakes(cx, "pointer");
    });
  }

  frameOf(pet) {
    return this.plays.frame(pet.address, moveOf(pet.animal, asleep(pet)));
  }
  // The pointer is on the one at `address`, which looks at you, and after a while there it's patted. With null it's on nobody.
  looksAt(address, cx) {
    if (this.pointed === address) return;
    this.pointed = address;
    this.pat = null;
    this.drawCrew(cx);
    const pet = this.pets.find((one) => one.address === address);
    if (pet) this.frameOf(pet);
    this.plays.rests(address, (cx) => this.drawPeople(cx))(Boolean(pet), cx);
    if (!address || isStill()) return;
    const pat = { address, i: 0 },
      goes = (cx) => {
        if (this.pointed !== address || (pat.i && this.pat !== pat)) return;
        const isOver = ++pat.i > HEART_UP + HEART_STAYS;
        this.pat = isOver ? null : pat;
        if (isOver || pat.i <= HEART_UP) this.drawCrew(cx);
        if (!isOver) cx.timer.after(HEART_MS, goes);
      };
    cx.timer.after(PATS_MS, goes);
  }

  // Before it's drawn, as this `form`, with `shipped` things of today and `pets` as { address, name, app, state, steps, yours, since,
  // finished, animal, line, asks, hq }, with `line` its words in the list (for one at work `workingLines` gets them when it speaks), where `yours` is what it asks (YOURS in
  // work-states.js) and `asks` what it needs from you in words, an approval too.
  // `shipped` is null until the log has been read, so what it has isn't taken for news.
  set(t, { form, wide, pets, shipped = null, day = null, cx }) {
    if (!form) {
      this.leave();
      return;
    }
    const slept = new Set(this.pets.filter((pet) => !pet.hq && asleep(pet)).map(({ address }) => address));
    Object.assign(this, { form, pets: [...pets], day });
    const front = placesIn(wide),
      isUp = (pet) => Boolean(pet.hq);
    this.places = placesOf(
      this.places,
      pets.filter((pet) => !isUp(pet)),
      front,
    );
    // The rest are out on the land for as long as there's room, with a place past those at the front.
    const aside = asideIn(cellsIn(wide)),
      from = wide / 2 + CELL * homeIn(cellsIn(wide)),
      spots = spotsIn(wide, aside, EDGE, {
        keeps: { x: from + CELL * (HOUSE - 1), wide: CELL * (TREE + 6 - HOUSE) },
        down: this.down,
      }),
      outside = pets
        .filter(({ address, animal, state }) => !this.places.has(address) && isAnimal(animal) && !asks({ state }))
        .slice(0, MOST - 1 - this.places.size);
    // HQ flies over all of them, with no place in the row.
    for (const pet of pets.filter(isUp)) this.places.set(pet.address, MOST);
    this.beaches(outside, spots.filter(({ isSea }) => isSea).length);
    outside.forEach(({ address }, i) => this.places.set(address, front + i));
    // HQ ends a turn at every message, so that's no news.
    const states = new Map(pets.filter(({ hq }) => !hq).map(({ address, state }) => [address, state])),
      ended = [...states].filter(([one, state]) => ENDED.includes(state) && RAN.includes(this.states.get(one))),
      woke = [...states].filter(([one, state]) => state === "working" && slept.has(one));
    this.states = states;
    // HQ flies over to whoever has just reported.
    const last = reporterOf(this.standing()),
      reported = last?.since ?? 0,
      isNews = this.reported !== undefined && reported > this.reported;
    // One from before, once the last has gone back to work, is no news.
    this.reported = Math.max(this.reported ?? 0, reported);
    this.cameAt ??= Date.now();
    const homes = new Map(this.standing().map((pet) => [pet.address, this.homeAt(pet, wide)]));
    this.roam.settle({
      pets: this.standing(),
      outside: outside.map(({ address }) => address),
      all: pets.map(({ address }) => address),
      home: (address) => homes.get(address),
      spots,
      land: landIn(wide, aside),
      wide,
      aside,
      may: this.mayWalk() && !isTyping() && Date.now() - this.cameAt > STANDS_FOR,
      still: isStill(),
    });
    for (const { address } of outside) if (!this.roam.at.has(address)) this.places.delete(address);
    if (isNews && this.places.has(last.address)) this.roam.calls = this.roam.placeOf(last.address).x;
    for (const [what, some] of /** @type {const} */ ([
      ["joy", ended],
      ["wakes", woke],
    ]))
      for (const [address] of some) this.roam.due.push({ address, what, at: Date.now() });
    // A draw has the light they last had, since only `lights` moves that on.
    this.how = { wide: cellsIn(wide), dark: isDark(t), shipped, still: isStill() };
    this.litAt ??= Date.now();
    if (!this.shown) this.plain = plainAt({ now: this.litAt, dark: this.how.dark });
    const was = this.shown,
      its = scene(this.scenes, { ...this.how, now: this.litAt, isBare: !was }, cx, redraw);
    if (ended.length || (was && was.shipped !== null && shipped > was.shipped))
      cx.timer.after(NEXT, (cx) => this.wakes(cx, "news"));
    if (was) was.shipped = shipped;
    // The timers that bring them in go with the view they came from, and the hills would stay unseen. So a later draw does what each would have.
    if (was && Date.now() - this.cameInAt > LOST_MS) {
      if (this.isIn) this.under = null;
      else this.comesIn();
    }
    if (!its || was?.its === its) return;
    // One step of the light is too little to see, so it's there at once, with one draw. One more oak comes in over what was there, and so does
    // the light after a while away.
    // And cars that come or go as the traffic changes fade, while the others drive on.
    if (was && this.isIn && was.its.lies === its.lies && was.its.many === its.many && isNear(was.its.sky, its.sky)) {
      this.shown = { its, shipped };
      this.nth++;
      return;
    }
    this.under = was;
    this.shown = { its, shipped };
    this.nth++;
    this.isIn = false;
    this.cameInAt = Date.now();
    const isMine = () => this.shown?.its === its;
    cx.timer.after(NEXT, (cx) => {
      if (!isMine()) return;
      if (!this.isIn) this.comesIn();
      asksFor("the hills coming in", cx);
      cx.timer.after(COMES.duration + NEXT, (cx) => {
        if (!isMine()) return;
        this.under = null;
        asksFor("the hills coming in", cx);
      });
    });
  }

  // Whether the land is in sight or coming in. Till then nobody stands there or says anything, or they'd float in an empty room.
  get isThere() {
    return Boolean(this.shown && (this.isIn || this.under));
  }
  get ground() {
    return this.isThere ? this.shown.its.foot : (this.plain?.foot ?? null);
  }
  comesIn() {
    this.isIn = true;
    this.cameInAt = Date.now();
  }

  // With more of the sea out there than it has room for, the others are at the front in their own patch of water, for one of the land that can be anywhere.
  beaches(outside, room) {
    const swims = ({ animal }) => AT_SEA.has(animal),
      onLand = this.standing().filter((pet) => !pet.hq && !swims(pet) && isAnimal(pet.animal) && !asks(pet));
    for (const pet of outside.filter(swims).slice(room)) {
      const other = onLand.pop();
      if (!other) return;
      this.places.set(pet.address, this.places.get(other.address));
      this.places.delete(other.address);
      outside.splice(outside.indexOf(pet), 1, other);
    }
  }

  // All that `part` comes from but its clock, which has it drawn itself (hills-moves.js), so it isn't drawn again with every draw of the list
  // over it: a press on a section drew all of it twice, 18 ms each time. `people` has no such thing, since a card is never to say what was.
  look(part, wide) {
    if (part === "people") return null;
    if (part === "falls") return JSON.stringify([wide, this.star]);
    return JSON.stringify([
      this.shown ? this.nth : this.plain,
      this.isIn,
      Boolean(this.under),
      wide,
      part === "front" && this.shown?.shipped > 0,
      (part === "crew" || part === "fliers") && [
        holiday()?.name,
        this.roam.cuts,
        this.bubble?.up && this.bubble.who,
        ...this.inView().map((pet) => [pet.address, pet.app, pet.state, pet.animal, this.spot(pet, wide)]),
      ],
    ]);
  }
  // Behind the list and all of the hills, in a box that says how far up it goes. Another hour's comes in over the one before.
  sky(wide, tall) {
    // The first ones come in over the sky that's there from the start.
    const isNight = (this.shown?.its ?? this.plain)?.light === "night",
      [was, is] = [this.under?.its ?? this.plain, this.shown?.its ?? this.plain].map(
        (its) => new Map(its && skiesOf(its)),
      );
    return div()
      .size_full()
      .children(
        [...new Set([...was.keys(), ...is.keys()])].map((file) =>
          image(`mods/tc-side/${file}`)
            .id(`hills-sky-${file}`)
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
          .map(({ left, up, part }) => div().absolute().left(left).bottom(up).size(CELL).bg(STAR).opacity(part)),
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
  // What Herdr moves by itself (hills-alive.js), which belongs in the sidebar's own view: the stars up in the "sky", and all the hills have. There's
  // none where they aren't there or under what lies over it. With less motion asked for there are only the cars, which stand.
  lives(where, wide, tall = 0) {
    const turns = !isStill();
    if (!this.form || (where === "sky" && !turns)) return [];
    const over = where === "sky" ? [] : this.liesOver(wide),
      one = (its) => slot({ ...its, turns }),
      lit = ({ others, drifting, small, fires }) => [
        ...(turns ? [...allTurning(small), ...drifting.map(one)] : others.map(one)),
        ...allTurning(fires),
      ];
    if (where !== "sky") this.laid = { wide, now: laidOut(this.shown?.its, wide, over) };
    return [this.under?.its, this.shown?.its].filter(Boolean).map((its) =>
      div()
        .id(`hills-lives-${where}-${its.key}`)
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
            : lit(turnsIn(its, wide, over)),
        ),
    );
  }
  // Whoever stands or walks there with what they work on, what one of them says, and the button that folds it all.
  liesOver(wide) {
    const who = this.inView().flatMap((pet) => {
      const { left, up, across, size, isUp: flies } = this.spot(pet, wide);
      // One on its way goes there without a draw of the sidebar, so what turns stays clear of all of it from the start.
      return [
        { left: left - 10, bottom: up - 2, wide: across + 20, tall: headOf(pet, size) + 8, flies },
        ...(this.isOpen ? this.roam.wayOf(pet.address) : []).map((way) => ({
          left: way.left - across / 2 - 2,
          bottom: way.low - 2,
          wide: way.right - way.left + across + 4,
          tall: way.high - way.low + headOf(pet, "near") + 8,
          flies,
        })),
      ];
    });
    const says = this.isSaid() ? this.saysAt(wide) : null;
    return [
      ...who,
      ...(says ? [{ left: says.left, bottom: says.bottom - 6, wide: says.px, tall: SAYS_HIGH + 14 }] : []),
      {
        left: wide - FOLD.right - FOLD.size,
        bottom: placeOf(this.form) - FOLD.top - FOLD.size,
        wide: FOLD.size,
        tall: FOLD.size,
      },
      // What the low ones have no room for, so no cloud is cut off where they end.
      ...(this.down ? [{ left: 0, bottom: placeOf(this.form), wide, tall: this.down }] : []),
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
          .id("hills-fog")
          .opacity(this.isThere ? 1 : 0)
          .transition("opacity", COMES),
      );
  }
  // `shipped(cx)` goes to all of what shipped.
  front(_t, wide, shipped) {
    return this.land("front", wide)
      .id("hills-strip")
      .when(this.shown?.shipped > 0, (el) => el.cursor_pointer().on_click((_e, cx) => shipped(cx)));
  }
  land(part, wide) {
    // A plain ground till they're made, which then stays under them, or the room would stand black.
    const plain =
      part === "back" && this.plain && !this.under
        ? [
            div()
              .id("hills-plain")
              .absolute()
              .left(0)
              .right(0)
              .bottom(0)
              .h(SEA * CELL)
              .bg(this.plain.foot),
          ]
        : [];
    if (!this.shown) return div().size_full().children(plain);
    const was = this.under?.its,
      comes = (its, isIn) =>
        layer(its, its[part], wide)
          .id(`hills-${part}-${its.key}`)
          .opacity(isIn ? 1 : 0)
          .transition("opacity", COMES);
    return (
      div()
        .size_full()
        .overflow_hidden()
        // The old land stays whole under the new, or the sky would show through both halfway. The sky's own top is see-through, so it goes.
        .children(plain)
        .children(was ? [comes(was, part === "front" || !this.isIn)] : [])
        .child(comes(this.shown.its, this.isIn))
    );
  }
  // What only the pointer adds: more light on the water, more stars and more wind.
  more(t, wide) {
    if (!this.shown) return div();
    const { its } = this.shown,
      { moves } = this;
    moves.seenBy("more", t, STEP, { eases: true });
    return div()
      .size_full()
      .overflow_hidden()
      .child(
        layer(its, moreOf(its, { lived: moves.lived, pace: paceAt(moves.glow), kept: this.moreKept }), wide)
          .id("hills-more")
          .opacity(this.isThere ? 1 : 0)
          .transition("opacity", COMES),
      );
  }
  // Comes in with the land.
  comesAlong(id) {
    return div()
      .id(id)
      .size_full()
      .overflow_hidden()
      .opacity(this.isThere ? 1 : 0)
      .transition("opacity", COMES);
  }
  // Whoever stands there, as a picture alone. One in the air has no shadow: so far under it, that was a smudge in the grass that belonged to nobody.
  crew(t, wide) {
    if (!this.shown) return this.comesAlong("hills-crew");
    const at = this.moves.seenBy("crew", t, STEP, { rests: true }),
      all = this.inView();
    return this.comesAlong("hills-crew").children(
      all
        .filter((pet) => !this.isUp(pet))
        .flatMap((pet) => this.stands(t, this.shown.its, pet, this.spot(pet, wide), this.moves.on ? at : null)),
    );
  }
  // Those in the air. They go by the fog's clock, whose steps draw the window anyway, so a wave along the dragon costs next to nothing.
  fliers(t, wide) {
    if (!this.shown) return this.comesAlong("hills-fliers");
    const all = this.inView().filter((pet) => this.isUp(pet)),
      nth = Math.floor(
        this.moves.seenBy("fliers", t, STEP, { by: "road", there: () => this.pets.some(isFlying) }) / STEP,
      );
    return this.comesAlong("hills-fliers").children(
      all.map((pet) => {
        const { left, up, as, size } = this.spot(pet, wide),
          goes = this.roam.walks.has(pet.address),
          isLong = pet.animal === HQ_ANIMAL,
          // An eagle glides, and beats its wings now and then.
          now =
            goes || isStill()
              ? as
              : isLong
                ? beatIn(pet.animal, nth)
                : this.moves.on && nth % 14 < 4
                  ? beatIn(pet.animal, nth % 14)
                  : "flies-b",
          sways = goes || isStill() ? 0 : CELL * [0, 0, 1, 1, 1, 0][Math.floor(nth / 2) % 6];
        return div()
          .id(`hills-crew-${pet.address}`)
          .absolute()
          .left(left)
          .bottom(up + sways)
          .child(
            figure(t, pet, now, size, {
              says: this.bubble?.who === pet.address && this.bubble.up && this.bubble.key.startsWith("asks "),
              pat: this.pat?.address === pet.address ? Math.min(HEART_UP, this.pat.i) : null,
            }),
          );
      }),
    );
  }
  isUp({ address }) {
    return this.isOpen && Boolean(this.roam.where(address).isUp);
  }
  stands(t, { casts, isDarkOut, sky }, pet, { left: stood, up, across, size, as, late, pond }, at) {
    const now = beatOf(pet, as, at, late),
      left = stood + CELL * (now?.on ?? 0),
      long = CELL * Math.round((casts * SHADOW) / CELL), // Longer to one side with the sun low.
      inks = isDarkOut && !isDark(t) ? onDark(t) : t,
      water = pet.hq ? null : waterOf(pet.animal);
    return [
      // What keeps it on the ground, which water has none of. On land whoever swims is in a pond of its own, and one of the shore stands beside it.
      ...(water
        ? [
            ...(pond ? landsOf(sky) : []).map(([hour, part]) =>
              image(`mods/tc-docs/pond-front-${hour === "day" ? "light" : hour}.png`)
                .absolute()
                .left(pond.x - (CELL * PONDS.front.wide) / 2 + (water === "shore" ? BESIDE : 0))
                .bottom(pond.up - CELL * PONDS.front.down)
                .w(CELL * PONDS.front.wide)
                .h(CELL * (PONDS.front.up + PONDS.front.down))
                .opacity(part),
            ),
          ]
        : [
            div()
              .absolute()
              .left(left + Math.min(0, long))
              .bottom(up - CELL)
              .w(across + Math.abs(long))
              .h(CELL)
              .bg("#1a2a50")
              .opacity(isDark(t) ? 0.34 : 0.2),
          ]),
      div()
        .id(`hills-crew-${pet.address}`)
        .absolute()
        .left(left)
        .bottom(up + CELL * (now?.up ?? 0))
        .child(
          figure(inks, pet, now?.as ?? as, size, {
            says: this.bubble?.who === pet.address && this.bubble.up && this.bubble.key.startsWith("asks "),
            pat: this.pat?.address === pet.address ? Math.min(HEART_UP, this.pat.i) : null,
          }),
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
        trade(t, "hills-fold", null, {
          id: "hills-fold",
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
    return Boolean(this.form) && this.roam.wide !== null;
  }
  // What of them can be pointed at and pressed, and what one of them says. `open(address, cx)` goes to a session and `answer(pet, cx)` to what it
  // asks. `menu(pet, e, cx)` opens the menu of its row in the list.
  people(t, { wide, open, answer, menu = (_pet, _e, _cx) => {} }) {
    this.peopleView = t.motion?.own?.entity;
    if (!this.form || !this.isThere) return div();
    const says = this.isSaid() ? this.saysAt(wide) : null;
    return (
      div()
        .size_full()
        .overflow_hidden()
        .map(tipRoom(t, "hills", EDGE))
        .children(
          this.inView()
            .filter((pet) => this.places.has(pet.address))
            .map((pet) => this.pet(t, pet, wide, { open, menu, says }))
            .filter(Boolean),
        )
        // One that no longer stands there takes what it said along.
        .children(says ? [this.says(t, says, answer)] : [])
    );
  }
  // How much lower the low ones end, and so whoever flies over them.
  get down() {
    return placeOf("hills") - placeOf(this.form ?? "hills");
  }
  // Where one stands, in px: its middle `x`, its `left`, how far `up`, how much it takes `across`, and how large (`size`) and as which drawing it's there.
  spot(pet, wide) {
    const isHere = this.isOpen && wide === this.roam.wide,
      where = isHere ? this.roam.where(pet.address) : this.homeAt(pet, wide),
      { up, x } = where,
      size = where.isUp ? "air" : pet.hq ? "near" : sizeAt(up, { isSea: AT_SEA.has(pet.animal) }),
      { wide: across } = bodyIn(pet, size),
      drawn = drawnAs(pet, poseOf(pet.hq ? { ...pet, looks: "stands" } : pet)),
      // The one you point at looks at you, and one that sleeps only opens its eyes.
      sees = pet.hq ? "stands" : drawn === "naps" || drawn === "lies" ? "lies" : "faces";
    return {
      isUp: Boolean(where.isUp),
      as: where.as ?? (this.pointed === pet.address && isAnimal(pet.animal) ? sees : drawn),
      size,
      pond: isHere ? this.roam.pondOf(pet.address) : where,
      late: 3 * (this.places.get(pet.address) ?? 0), // Each goes a little after the one beside it.
      across,
      left: CELL * Math.round((x - across / 2) / CELL),
      up,
      x,
    };
  }
  // Its place in the row at the front, as { x, up }, with `x` its middle.
  homeAt(pet, wide) {
    if (pet.hq) return { x: CELL * Math.round(wide / 2 / CELL), up: 132 - this.down, isUp: true };
    const place = Math.min(this.places.get(pet.address), placesIn(wide) - 1), // One with none there is never at it.
      step = (wide - 2 * EDGE) / placesIn(wide),
      x = CELL * Math.round((EDGE + step * (place + 0.5)) / CELL),
      up = Math.round(groundAt((x - wide / 2) / CELL)) * CELL - FEET - CELL * (place % 2);
    return { x, up };
  }
  // What of one can be pointed at: itself, or more where it's small, about its middle.
  hitOf(pet, wide) {
    const { x, up, across, size } = this.spot(pet, wide),
      own = Math.max(LEAST, across);
    return { left: x - own / 2, bottom: up - 2, wide: own, tall: Math.max(LEAST, bodyIn(pet, size).tall + 2) };
  }
  pet(t, pet, wide, { open, menu, says }) {
    const { address } = pet,
      hit = this.hitOf(pet, wide),
      { left, wide: across } = hit,
      isUp = this.isUp(pet),
      id = `hills-pet-${address}`,
      isBehind =
        says && left < says.left + says.px && says.left < left + across && hit.bottom < says.bottom + SAYS_HIGH,
      // One in the air over HQ's words has only its feet behind them, and can be pointed at from over them on.
      bottom = isBehind && isUp && hit.bottom >= says.bottom - CELL ? says.bottom + SAYS_HIGH : hit.bottom,
      tall = hit.tall - (bottom - hit.bottom),
      isUnder = isBehind && bottom === hit.bottom,
      // Up to where what one says starts, or pointing at that would point at who's behind it too.
      high = isUnder ? Math.min(tall, says.bottom - bottom) : tall,
      face = div()
        .id(`${id}-face`)
        .w(across)
        .h(high - 2);
    if (high <= CELL) return null; // All of it is behind the words.
    return (
      div()
        .id(id)
        .absolute()
        .left(left)
        .bottom(bottom)
        .w(across)
        .h(high)
        .cursor_pointer()
        // The ground lights up under whoever you point at.
        .border_b(2)
        .border_color("#fff4d800")
        .hover((s) => (isUp ? s : s.border_color("#fff4d8a0")))
        // Its card says as much as its bubble.
        .on_hover((over, cx) => {
          // That it left one can be told after that it's on the next.
          if (over) this.looksAt(address, cx);
          else if (this.pointed === address) this.looksAt(null, cx);
          if (over && this.bubble?.who === address) this.hush(cx, Date.now());
        })
        .on_click((_e, cx) => {
          cx.stop_propagation();
          open(address, cx);
        })
        .on_mouse_down("right", (e, cx) => menu(pet, e, cx))
        .child(
          face.map(
            tipOn(t, id, cardOf(t, pet, this.frameOf(pet)), {
              clear: pet.state === "blocked" ? MARK : 0, // Its red mark isn't in its box.
              press: (cx) => open(address, cx),
            }),
          ),
        )
    );
  }
  // Above its head and the marks of anyone beside it who also needs you.
  sayAt(pet, { up, size, isUp }, wide, left, right) {
    if (isUp) return up - SAYS_HIGH - PIXEL_TAIL - 2 * CELL; // Under one in the air, since the list is over it.
    let bottom = up + headOf(pet, size) + PIXEL_TAIL + CELL;
    for (const other of this.pets) {
      if (other === pet || other.state !== "blocked" || !this.places.has(other.address)) continue;
      const at = this.spot(other, wide);
      if (at.isUp || at.left >= right || at.left + at.across <= left) continue;
      bottom = Math.max(bottom, at.up + headOf(other, at.size) + MARK + CELL);
    }
    return Math.min(bottom, placeOf(this.form) - SAYS_HIGH - CELL);
  }
  // Whether something is said, by one that still stands there.
  isSaid() {
    return Boolean(this.bubble && (!this.bubble.who || this.places.has(this.bubble.who)));
  }
  // Over whoever says it, or over the hills' middle.
  saysAt(wide) {
    const { who, says } = this.bubble,
      pet = who ? this.pets.find(({ address }) => address === who) : null,
      px = Math.min(wide - 2 * EDGE, CELL * Math.ceil((pixelType().px(says) + 2 * (SAYS_PAD + PIXEL)) / CELL)),
      spot = pet ? this.spot(pet, wide) : null,
      left = Math.max(EDGE, Math.min(wide - EDGE - px, Math.round((spot?.x ?? wide / 2) - px / 2))),
      bottom = pet ? this.sayAt(pet, spot, wide, left, left + px) : placeOf(this.form) - SAYS_HIGH;
    return { pet, px, spot, left, bottom };
  }
  // A small bubble in the animals' own squares (pixel-face.js), with a tail to whoever says it. A rest on it turns it into that one's card, in its place.
  says(t, { pet, px, spot, left, bottom }, answer) {
    const { says, up } = this.bubble,
      isUp = Boolean(spot?.isUp),
      { family, size } = pixelType(),
      card = t.motion?.tips?.on ?? "", // Of whoever's it is, one there has the bubble give way, so they never lie over each other.
      isCard = Boolean(pet) && card === "hills-says",
      goes = (cx) => answer(pet, cx),
      tail = pet ? Math.max(POINTS, Math.min(px - POINTS, spot.x - left)) : 0;
    this.bubble.isCard = isCard;
    return (
      div()
        .id("hills-says")
        .absolute()
        .left(left)
        .bottom(bottom)
        .w(px)
        // What the hills themselves say is about what shipped, which a press on it opens.
        .when(Boolean(pet), (el) =>
          el.map(
            tipOn(t, "hills-says", cardOf(t, pet, this.frameOf(pet)), {
              // Under one in the air its words are in the way of nothing, so its card is where it always is, over it.
              ...(isUp ? { clear: spot.up + bodyIn(pet, spot.size).tall - bottom - SAYS_HIGH } : { covers: true }),
              press: goes,
            }),
          ),
        )
        .child(
          pop(div(), up && !isCard && !card.startsWith("hills-pet-"))
            .id("hills-says-in")
            .on_hover((over, cx) => {
              if (this.bubble) this.bubble.isRead = over;
              this.looksAt(over && pet ? pet.address : null, cx);
            })
            .relative()
            .h(SAYS_HIGH)
            .flex()
            .items_center()
            .justify_center()
            .children(pixelBox(t))
            .when(Boolean(pet), (el) =>
              el.cursor_pointer().on_click((_e, cx) => {
                cx.stop_propagation();
                goes(cx);
              }),
            )
            .children(pet ? pixelTail(t, tail, isUp) : [])
            .child(
              div()
                .relative()
                .max_w(px - 2 * (SAYS_PAD + PIXEL))
                .truncate()
                .font_family(family)
                .text_size(size)
                .text_color(t.foreground)
                .child(says),
            ),
        )
    );
  }
}
