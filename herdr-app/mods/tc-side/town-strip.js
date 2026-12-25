// Today's town at the sidebar's bottom, small, in a place of its own that's always as high: the houses are what shipped (draw-town.mjs draws
// them with the card's), and before them stand the sessions that run now. One at work is in a lit stall, one at rest is asleep, one that
// finished stands there, and one that needs you waves. The list over it gives way (`gives` in sections.js), and where that's too short only
// they're there, on their bit of ground. There's always something, with nothing shipped and no session either. A new picture fades in as something ships,
// its chimneys smoke while a session is at work, and now and then more moves in it for a few seconds (town-moves.js).
//
// Now and then one of them says a few words, one at a time and each thing once a day (SAYINGS). To stop that, empty the list.

import { div, image } from "gpui-kit";
import { dayOf } from "./shared/activity.js";
import { isTyping } from "./shared/keep-typing.js";
import { hushed } from "./shared/quiet.js";
import { textPx } from "./shared/lines.js";
import { isDark, lookOf, raised } from "./shared/look.js";
import { NEXT, isStill, pop } from "./shared/motion.js";
import { shippedIn } from "./shared/shipped.js";
import { tipOn } from "./shared/tip.js";
import { at, box, down, solid } from "./shared/shapes.js";
import { stateSaid, urgency } from "./shared/work-states.js";
import { TownMoves } from "./town-moves.js";
import { inFront } from "./town-picture.js";
import { BLOCK, GROUND, MELTS, PETS, SHORE, SLOPE, STRIP_HIGH, WIDE, skyAt } from "./town.js";

const PICTURE = WIDE * BLOCK,
  CELL = PETS.cell * BLOCK,
  FEET = Math.round((GROUND + SLOPE[1] * PETS.z) * BLOCK), // Up to here there's nothing of them in their picture.
  TALL = PETS.high * BLOCK - FEET,
  // What's cut off at the picture's bottom, in px: the last row of the water, and where only the ground is wanted all of it with the quay's edge.
  CUT = { town: BLOCK, pets: (SHORE + GROUND + 1) * BLOCK };
// On most days the houses stand in this much of the picture's middle. A sidebar as wide as that or wider shows the picture at its own size, up to all
// of it. On a day that takes more room than the sidebar has, the picture is smaller in the same place (`fitOf`).
const HOUSES = 268;
const MOST = 6,
  ROOM = 56, // For each, so the houses show between them.
  EDGE = 8,
  ASIDE = [-3, 4, -5, 3, -2, 5]; // Each place is a little off its middle, or they'd stand there like buttons.
const placesIn = (wide) => Math.min(MOST, Math.floor((wide - 2 * EDGE) / ROOM));
const GROUND_TALL = 14; // How much of the picture's bottom is ground, before the first house.
// The sky and the ground while no picture is drawn yet. Every picture has its own.
const SKY = {
    dark: { night: "#3d4f7d", dawn: "#946c8c", day: "#4a80ad", dusk: "#a85a48" },
    light: { night: "#6a7fb8", dawn: "#efb3a4", day: "#9cc3e6", dusk: "#f0a172" },
  },
  EARTH = { dark: "#5b6377", light: "#c9d3dc" };
const COMES = { duration: 480, easing: "ease-out" };
const SAYS_TEXT = 12,
  SAYS_PAD = 8,
  SAYS_HIGH = 24,
  HEAD = 28, // How far over its feet it says so, clear of its hand and its hat.
  ALONE = HEAD + SAYS_HIGH + 2; // All of them, and one that says something, over where they stand.

// How each state stands there, and how far back, in blocks: all of them on the pavement, a step before the houses.
const POSES = {
  blocked: { pose: "waves", back: 15 },
  wrong: { pose: "stands", back: 15 },
  working: { pose: "works", back: 15 },
  waiting: { pose: "stands", back: 16 },
  shipped: { pose: "stands", back: 16 },
  done: { pose: "stands", back: 16 },
  idle: { pose: "naps", back: 16 },
};

// How high its place is as the "town", as only the "pets" on their ground, or as nothing. `high` is its picture's.
export const placeOf = (form, wide, high = 0) =>
  form === "town"
    ? tallIn(Math.max(STRIP_HIGH, high), wide)
    : form === "pets"
      ? ALONE + upIn("working", form, scaleOf(wide))
      : 0;
// How far up one in this state stands.
const upIn = (state, form, its) =>
  Math.round(((SHORE + GROUND + SLOPE[1] * POSES[state].back) * BLOCK - CUT[form]) * its);
const tallIn = (high, wide) => Math.ceil((high * BLOCK - CUT.town) * scaleOf(wide));
export const fitOf = (wide, { stripSpans }) => Math.min(scaleOf(wide), wide / (stripSpans * BLOCK));
export const scaleOf = (wide) => (wide > PICTURE ? wide / PICTURE : wide < HOUSES ? wide / HOUSES : 1);

// Which place each has, as a Map from address to place. Whoever had one keeps it, or a session that ends would move all the others. New ones
// start in the middle. With more of them than places, there's one of each kind first, or several who need you would leave nobody at work and
// nobody asleep, and then the most urgent.
export function placesOf(was, pets, places) {
  const ranked = pets
      .map((pet, i) => ({ ...pet, i, isNew: was.has(pet.address) ? 0 : 1 }))
      .sort((a, b) => urgency(b.state) - urgency(a.state) || a.isNew - b.isNew || a.i - b.i),
    ofEach = new Set(new Map(ranked.toReversed().map((pet) => [POSES[pet.state].pose, pet])).values()),
    picked = [...ranked.filter((pet) => ofEach.has(pet)), ...ranked.filter((pet) => !ofEach.has(pet))]
      .slice(0, places)
      .map(({ address }) => address),
    has = new Map(picked.filter((one) => was.get(one) < places).map((one) => [one, was.get(one)])),
    taken = new Set(has.values()),
    middle = (places - 1) / 2,
    open = Array.from({ length: places }, (_, i) => i)
      .filter((i) => !taken.has(i))
      .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle) || a - b);
  for (const one of picked) if (!has.has(one)) has.set(one, open.shift());
  return has;
}

const AWAY_MS = 5 * 60_000, // Gone for less than this, you missed nothing, and this long after you're back it's no longer said.
  RESTS_MS = 27 * 60_000, // Between two that can wait,
  SOON_MS = 60_000, // and before one that can't, or several who need you would talk your ear off.
  SHOWS_MS = 7000,
  GAP_MS = 5000, // With no tick for this long, Herdr was minimized or the computer asleep.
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
          ...(yours?.id ? { says: `I need you: ${yours.id}` } : { name, says: "\u00a0here, I need you" }),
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
          name,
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

// When more moves in it (town-moves.js): as something ships, as a session finishes, and for as long as the pointer rests there. The first two come
// many times an hour with several sessions at work, so there's a while between any two.
const RESTS_FOR_MS = 400,
  APART_MS = { news: 2 * 60_000, pointer: 1500 };
const ENDED = ["done", "shipped"],
  RAN = ["working", "waiting"];

const SAID = "town.said";
export class TownStrip {
  // `town` keeps the pictures (town-picture.js), and `paint(cx)` draws the sidebar's own view, for what moves (town-moves.js).
  constructor(town, paint = () => {}) {
    this.town = town;
    this.moves = new TownMoves(paint);
    this.others = () => false; // Whether something else in the sidebar moves, set by the view.
    this.movedAt = -Infinity;
    this.scrolled = 0;
    this.smokes = false;
    this.states = new Map(); // How each session stood at the last draw.
    this.places = new Map();
    this.pets = [];
    this.form = null;
    this.shown = null; // The picture that stands there, `under` the one it came in over.
    this.under = null;
    this.isIn = false;
    this.isUp = false; // All the way in.
    this.over = false;
    this.bubble = null; // { key, who, name, says, at, up }
    this.leftAt = null; // When the window went behind another, or was gone.
    this.tickedAt = null;
    this.away = null; // The last time you were gone for a while, as { from, to }, until what you missed is said.
    this.quietTill = 0;
    this.lastAt = 0;
  }
  // The sidebar is folded, or too short for it.
  leave() {
    this.form = this.shown = this.under = this.bubble = null;
    this.over = false;
    this.rest = null; // Nothing says that the pointer left what's no longer there.
    this.states = new Map();
  }

  // What moves goes out and comes back here too, since nothing else draws the sidebar as the window goes behind another, say.
  sees(cx) {
    this.moves.check(cx);
    if (this.smokes === this.maySmoke(cx)) return;
    this.smokes = !this.smokes;
    this.moves.paint(cx);
  }
  // Four times a second while the sidebar can be seen. `log` is the sidebar's, and `scrolled` when the list last was.
  tick(cx, { log, scrolled }, now = Date.now()) {
    this.scrolled = scrolled;
    this.sees(cx);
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
    if (this.town.wants) this.town.wants.at = now; // HQ's row, which says it too, may not be there.
    if (isBehind) {
      if (this.bubble) this.hush(cx, now);
      return;
    }
    const told = {
      pets: this.pets.filter(({ address }) => this.places.has(address)),
      missed: 0,
      day: this.town.asked?.day,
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
    if (next.key.startsWith("missed")) this.away = null;
    this.lastAt = now;
    this.keep(now, said.add(next.key));
    this.bubble = { ...next, at: now, up: false };
    cx.notify();
    cx.timer.after(NEXT, (cx) => {
      if (this.bubble?.key !== next.key) return;
      this.bubble.up = true;
      cx.notify();
    });
  }
  hush(cx, now) {
    const { key } = this.bubble;
    this.bubble.up = false;
    this.quietTill = now + SETTLES_MS;
    cx.notify();
    cx.timer.after(200, (cx) => {
      if (this.bubble?.key !== key || this.bubble.up) return;
      this.bubble = null;
      cx.notify();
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

  // Whether anything may move in it. What moves takes next to nothing, so memory that's short or words in a box don't hold it still (12/24).
  canMove() {
    return (
      this.form === "town" &&
      this.isUp &&
      Boolean(this.shown?.spots) &&
      !isStill() &&
      inFront() &&
      !this.bubble && // Or it would fall over what one of them says.
      !this.others()
    );
  }
  // Coming and going draws the sidebar, which would be felt in a slide or a scroll.
  mayStart(now = Date.now()) {
    return this.canMove() && !hushed() && now - this.scrolled > SETTLES_MS;
  }
  // The smoke never ends by itself, so it's only there while a session is at work, whose ring has the sidebar drawn at each step anyway.
  maySmoke(cx) {
    if (!this.canMove() || !this.pets.some(({ state }) => state === "working")) return false;
    return this.town.isPlugged(cx) === true;
  }
  // `why` is one of APART_MS. What you ask for with the pointer comes on battery too.
  wakes(cx, why) {
    const isFree = () => Date.now() - this.movedAt >= APART_MS[why] && !this.moves.on && this.mayStart();
    if (!isFree()) return;
    if (why === "news" && !this.town.isPlugged(cx)) return;
    if (
      this.moves.start(
        cx,
        () => this.canMove(),
        () => this.over,
      )
    )
      this.movedAt = Date.now();
  }

  // How high its place is.
  high(wide, form = this.form) {
    return placeOf(form, wide, Math.max(this.shown?.stripHigh ?? 0, this.under?.stripHigh ?? 0));
  }
  // Before it's drawn, as this `form`, with `pets` as { address, name, app, state, yours, since }, where `yours` is what it asks (YOURS in
  // work-states.js). Until a picture is drawn there's its ground and its sky.
  set(t, { form, wide, pets, cx }) {
    if (!form) {
      this.leave();
      return;
    }
    const picture = this.town.small(isDark(t));
    this.form = form;
    this.pets = picture ? pets : [];
    this.places = placesOf(this.places, this.pets, placesIn(wide));
    const states = new Map(pets.map(({ address, state }) => [address, state])),
      isEnd = [...states].some(([one, state]) => ENDED.includes(state) && RAN.includes(this.states.get(one)));
    this.states = states;
    if (isEnd) cx.timer.after(NEXT, (cx) => this.wakes(cx, "news"));
    if (picture?.key !== this.shown?.key) {
      const isNews = this.shown && picture?.rows.length > this.shown.rows.length;
      this.under = this.shown;
      this.shown = picture;
      this.isIn = this.isUp = false;
      const key = picture?.key;
      cx.timer.after(NEXT, (cx) => {
        if (this.shown?.key !== key) return;
        this.isIn = true;
        cx.notify();
        cx.timer.after(COMES.duration + NEXT, (cx) => {
          if (this.shown?.key !== key) return;
          this.under = null;
          this.isUp = true;
          cx.notify();
          if (isNews) this.wakes(cx, "news");
        });
      });
    }
  }

  // `card(el)` puts the card on what shipped on the town, `open(address, cx)` goes to a session, `answer(pet, cx)` to what it asks, and
  // `shipped(cx)` to all of what shipped. `who(pet, el, how)` puts the card of its row in the list on a session, or gives null, and
  // `menu(pet, e, cx)` opens that row's menu.
  draw(t, { wide, card, open, answer, shipped, who = () => null, menu = () => {} }) {
    if (!this.form) return div();
    const high = this.high(wide),
      hasShipped = this.shown?.rows.length > 0,
      theme = isDark(t) ? "dark" : "light",
      cut = CUT[this.form];
    const drawing = (picture, name = "") => {
      const its = this.sizeOf(picture, wide);
      return image(`shipped-town/${picture.strip}`)
        .id(`town-strip${name}-${picture.key}`)
        .absolute()
        .left(Math.round((wide - PICTURE * its) / 2))
        .bottom(-cut * its)
        .w(PICTURE * its)
        .h(picture.stripHigh * BLOCK * its);
    };
    const comes = (el, isIn) => el.opacity(isIn ? 1 : 0).transition("opacity", COMES);
    // The one before stays under the new one, or both would be faint halfway. All but the top of its sky, where the page shows through: that
    // goes as the new one's comes, or the two would add up there and drop at the end. One of another size would stick out, so that goes whole.
    const { under, shown } = this,
      isSame =
        under &&
        shown &&
        under.stripHigh === shown.stripHigh &&
        this.sizeOf(under, wide) === this.sizeOf(shown, wide) &&
        this.form === "town";
    const before = () => {
      if (!isSame) return [comes(drawing(under), !this.isIn)];
      const its = this.sizeOf(under, wide),
        melts = Math.max(0, Math.round(high - (under.stripHigh * BLOCK - cut - MELTS * BLOCK) * its));
      const piece = (id, top, tall, name) =>
        div()
          .id(id)
          .absolute()
          .left(0)
          .top(top)
          .w(wide)
          .h(tall)
          .overflow_hidden()
          .child(drawing(under, name).bottom(top + tall - high - cut * its));
      return [
        piece("town-under", melts, high - melts, ""),
        comes(piece("town-under-sky", 0, melts, "-sky"), !this.isIn),
      ];
    };
    const layers = [...(under ? before() : []), ...(shown ? [comes(drawing(shown), this.isIn)] : [])];
    // Where only its ground is wanted, and until the first picture is all the way in, there's a plain sky with a ground.
    const isPlain = this.form === "pets" || !shown || (!this.isUp && !under),
      sky = SKY[theme][skyAt(shown?.now ?? Date.now())];
    const behind = isPlain
      ? [
          solid(box(0, 0, wide, high, 0), down(at(sky, 0), at(sky, theme === "dark" ? 0.5 : 0.55))),
          div()
            .id("town-ground")
            .absolute()
            .left(0)
            .right(0)
            .bottom(0)
            .h(Math.round((CUT.pets - cut + GROUND_TALL) * scaleOf(wide)))
            .overflow_hidden()
            .bg(EARTH[theme])
            .children(this.form === "pets" ? layers : []),
        ]
      : [];
    const houses =
      this.form === "town" &&
      div()
        .id("town-strip")
        .w(wide)
        .h(high)
        .relative()
        .overflow_hidden()
        .children(layers)
        .when(hasShipped, (el) => el.cursor_pointer().on_click((_e, cx) => shipped(cx)));
    return (
      div()
        .id("town-strip-all")
        .relative()
        .w(wide)
        .h(high)
        .on_hover((over, cx) => {
          this.over = over;
          const rest = (this.rest = over ? {} : null);
          if (!over) return;
          cx.timer.after(RESTS_FOR_MS, (cx) => {
            if (this.rest !== rest) return;
            rest.isLong = true;
            this.wakes(cx, "pointer");
          });
        })
        .overflow_hidden()
        .children(behind)
        .when(Boolean(houses), (el) => el.child(hasShipped ? card(houses) : houses))
        .children(
          this.pets
            .filter(({ address }) => this.places.has(address))
            .flatMap((pet) => this.pet(t, pet, wide, { open, who, menu, onHouses: Boolean(houses) && hasShipped })),
        )
        // One that no longer stands there takes what it said along.
        .children(
          this.bubble && (!this.bubble.who || this.places.has(this.bubble.who))
            ? [this.says(t, wide, high, answer)]
            : [],
        )
    );
  }
  // What moves in it, over all of it.
  moving(wide) {
    const picture = this.shown,
      its = this.sizeOf(picture, wide);
    return this.moves.draw(this.form === "town" ? picture : null, this.smokes, {
      left: Math.round((wide - PICTURE * its) / 2),
      bottom: -CUT.town * its,
      its,
    });
  }
  // Where a place is, in px: its middle, and how far up.
  spot({ address, state }, wide) {
    const step = (wide - 2 * EDGE) / placesIn(wide),
      place = this.places.get(address);
    return { x: Math.round(EDGE + step * (place + 0.5) + ASIDE[place]), up: this.upAt(state, wide) };
  }
  upAt(state, wide) {
    return upIn(state, this.form, this.sizeOf(this.shown, wide));
  }
  // How large a picture is shown. Where only its ground is wanted there's nothing to be cut off.
  sizeOf(picture, wide) {
    return !picture || this.form === "pets" || wide > PICTURE ? scaleOf(wide) : fitOf(wide, picture);
  }
  pet(t, pet, wide, { open, who, menu, onHouses }) {
    const { address, name, app, state, since } = pet,
      { pose } = POSES[state],
      { x, up } = this.spot(pet, wide),
      // Every other stall is of the other color.
      its = pose === "works" && this.places.get(address) % 2 ? "works too" : pose,
      nth = PETS.apps.indexOf(app) * PETS.poses.length + PETS.poses.indexOf(its),
      id = `town-pet-${address}`,
      isInStall = pose === "works",
      wideAt = isInStall ? 36 : 22,
      // Up to where what one says starts, or pointing at that would point at who's behind it too. A stall is higher than that.
      high = isInStall && !this.bubble ? TALL : this.upAt("blocked", wide) + HEAD - up;
    // What keeps it on the ground, which its own picture knows nothing of.
    const shade = div()
      .absolute()
      .left(x - wideAt / 2)
      .bottom(up - 1)
      .w(wideAt)
      .h(3)
      .bg("#1a2a50")
      .opacity(isDark(t) ? 0.34 : 0.2);
    const left = x - CELL / 2;
    // In another hour's light they come in with their town, over how they were.
    const was = this.under?.pets,
      sheets =
        was && was !== this.shown.pets
          ? [
              [was, true],
              [this.shown.pets, this.isIn],
            ]
          : [[this.shown.pets, true]];
    const face = div()
      .id(`${id}-face`)
      .w(CELL)
      .h(high)
      .relative()
      .child(
        div()
          .absolute()
          .left(0)
          .bottom(0)
          .w(CELL)
          .h(TALL)
          .overflow_hidden()
          .children(
            sheets.map(([sheet, isIn]) =>
              image(`shipped-town/${sheet}`)
                .id(`${id}-${sheet}`)
                .absolute()
                .left(-nth * CELL)
                .bottom(-FEET)
                .w(PETS.wide * BLOCK)
                .h(TALL + FEET)
                .opacity(isIn ? 1 : 0)
                .transition("opacity", COMES),
            ),
          ),
      );
    const el = div()
      .id(id)
      .absolute()
      .left(left)
      .bottom(up)
      .w(CELL)
      .h(high)
      .cursor_pointer()
      // Its card says as much as its bubble.
      .on_hover((over, cx) => {
        if (over && this.bubble?.who === address) this.hush(cx, Date.now());
      })
      .on_click((_e, cx) => {
        cx.stop_propagation();
        open(address, cx);
      })
      .on_mouse_down("right", (e, cx) => menu(pet, e, cx))
      // The card stands beside the sidebar, however far in who it's about stands.
      .child(
        who(pet, face, { past: Math.max(0, wide - left - CELL), onHouses }) ??
          face.map(tipOn(t, id, { title: name, under: stateSaid(state, { since }) })),
      );
    return [shade, el];
  }
  // Over whoever says it, or over the town's middle.
  says(t, wide, high, answer) {
    const { who, name = "", says, up } = this.bubble,
      pet = who ? this.pets.find(({ address }) => address === who) : null,
      px = Math.min(wide - 2 * EDGE, textPx(name + says, SAYS_TEXT) + 2 * SAYS_PAD + 2),
      spot = pet ? this.spot(pet, wide) : null,
      left = Math.max(EDGE, Math.min(wide - EDGE - px, Math.round((spot?.x ?? wide / 2) - px / 2)));
    return (
      div()
        .id("town-says")
        .absolute()
        .left(left)
        .bottom(spot || this.form === "pets" ? (spot?.up ?? 0) + HEAD : high - SAYS_HIGH)
        .w(px)
        // The card on the houses behind it gives way to a tooltip. What the town itself says is about what's on that card.
        .when(Boolean(pet), (el) =>
          el.map(tipOn(t, "town-says", { title: pet.name, under: stateSaid(pet.state, { since: pet.since }) })),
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
            .border_color(lookOf(t).line)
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
                  .border_color(lookOf(t).line)
                  .border_l(1)
                  .border_r(1)
                  .when(i === 1, (el) => el.border_b(1)),
              ),
            ),
        )
    );
  }
}
