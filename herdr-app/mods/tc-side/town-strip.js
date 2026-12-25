// Today's town at the sidebar's bottom, small, in a place of its own that's always as high: the houses are what shipped (draw-town.mjs draws
// them with the card's), and before them stand the sessions that run now. One at work is in a lit stall, one at rest is asleep, one that
// finished stands there, and one that needs you waves. The list over it gives way (`gives` in sections.js), and where that's too short only
// they're there, on their bit of ground. Under a sky there's always something, with nothing shipped and no session either. It never moves by
// itself: a new picture fades in as something ships, and that's all.
//
// Now and then one of them says a few words, one at a time and each thing once a day (SAYINGS). To stop that, empty the list.

import { div, image } from "gpui-kit";
import { dayOf } from "./shared/activity.js";
import { isTyping } from "./shared/keep-typing.js";
import { textPx } from "./shared/lines.js";
import { isDark, lookOf, raised } from "./shared/look.js";
import { NEXT, pop } from "./shared/motion.js";
import { shippedIn } from "./shared/shipped.js";
import { tipOn } from "./shared/tip.js";
import { at, box, down, solid } from "./shared/shapes.js";
import { stateSaid, urgency } from "./shared/work-states.js";
import { BLOCK, GROUND, PETS, SLOPE, WIDE, skyAt } from "./town.js";

const PICTURE = WIDE * BLOCK,
  CELL = PETS.cell * BLOCK,
  FEET = Math.round((GROUND + SLOPE[1] * PETS.z) * BLOCK), // Up to here there's nothing of them in their picture.
  TALL = PETS.high * BLOCK - FEET,
  QUAY = (GROUND + 1) * BLOCK; // The edge of the quay under the town, which is cut off: the sidebar has a line there.
// On most days the houses stand in this much of the picture's middle. A sidebar as wide as that or wider shows the picture at its own size, up to all
// of it. On a day that takes more room than the sidebar has, the picture is smaller in the same place (`fitOf`).
const HOUSES = 268;
const MOST = 6,
  ROOM = 56, // For each, so the houses show between them.
  EDGE = 8,
  ASIDE = [-3, 4, -5, 3, -2, 5]; // Each place is a little off its middle, or they'd stand there like buttons.
const placesIn = (wide) => Math.min(MOST, Math.floor((wide - 2 * EDGE) / ROOM));
// Blocks of the picture its place has room for: ten floors in one hour, under their roof. Only a busier hour makes it higher.
const ROOF = 75;
const GROUND_TALL = 14; // How much of the picture's bottom is ground, before the first house.
// The sky behind it, from nothing at the top, by the hour its picture was drawn for, and on a dark page at night some stars, each { x, y, big } as
// parts of its room.
const SKY = {
    dark: { night: "#3d4f7d", dawn: "#946c8c", day: "#4a80ad", dusk: "#a85a48" },
    light: { night: "#6a7fb8", dawn: "#efb3a4", day: "#9cc3e6", dusk: "#f0a172" },
  },
  EARTH = { dark: "#5b6377", light: "#c9d3dc" }; // The ground where no picture is drawn yet.
const STARS = [
  [0.05, 0.42, 1],
  [0.14, 0.16, 2],
  [0.27, 0.34, 1],
  [0.38, 0.1, 1],
  [0.52, 0.24, 1],
  [0.63, 0.08, 2],
  [0.74, 0.3, 1],
  [0.86, 0.14, 1],
  [0.95, 0.38, 2],
];
const COMES = { duration: 480, easing: "ease-out" };
const SAYS_TEXT = 12,
  SAYS_PAD = 8,
  SAYS_HIGH = 24,
  HEAD = 28, // How far over its feet it says so, clear of its hand and its hat.
  ALONE = HEAD + SAYS_HIGH + 2; // All of them, and one that says something, over where they stand.

// How each state stands there, and how far back, in blocks: who needs you is out in front, and the stalls are behind everyone.
const POSES = {
  blocked: { pose: "waves", back: 5 },
  wrong: { pose: "stands", back: 5 },
  working: { pose: "works", back: 15 },
  waiting: { pose: "stands", back: 10 },
  shipped: { pose: "stands", back: 10 },
  done: { pose: "stands", back: 10 },
  idle: { pose: "naps", back: 10 },
};

// How high its place is as the "town", as only the "pets" on their ground, or as nothing. `high` is its picture's.
export const placeOf = (form, wide, high = 0) =>
  form === "town" ? tallIn(Math.max(ROOF, high), wide) : form === "pets" ? ALONE + upIn("working", wide) : 0;
// How far up one in this state stands: the furthest back is who's at work.
const upIn = (state, wide) => Math.round(((GROUND + SLOPE[1] * POSES[state].back) * BLOCK - QUAY) * scaleOf(wide));
const tallIn = (high, wide) => Math.ceil((high * BLOCK - QUAY) * scaleOf(wide));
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

const SAID = "town.said";
export class TownStrip {
  // `town` keeps the pictures (town-picture.js).
  constructor(town) {
    this.town = town;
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
  }

  // Four times a second while the sidebar can be seen. `log` is the sidebar's, and `scrolled` when the list last was.
  tick(cx, { log, scrolled }, now = Date.now()) {
    if (this.tickedAt !== null && now - this.tickedAt > GAP_MS) this.leftAt ??= this.tickedAt;
    this.tickedAt = now;
    const isBehind = globalThis.window?.is_window_active?.() === false;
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
    if (picture?.key !== this.shown?.key) {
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
        });
      });
    }
  }

  // `card(el)` puts the card on what shipped on the town, `open(address, cx)` goes to a session, `answer(pet, cx)` to what it asks, and
  // `shipped(cx)` to all of what shipped. `who(pet, el, how)` puts the card of its row in the list on a session, or gives null, and
  // `menu(pet, e, cx)` opens that row's menu.
  draw(t, { wide, card, open, answer, shipped, who = () => null, menu = () => {} }) {
    if (!this.form) return div();
    const scale = scaleOf(wide),
      high = this.high(wide),
      hasShipped = this.shown?.rows.length > 0,
      theme = isDark(t) ? "dark" : "light",
      skyOf = (picture) => skyAt(picture?.now ?? Date.now()),
      hour = skyOf(this.shown);
    // Where only its ground is wanted there's nothing to be cut off.
    const sizeOf = (picture) => (this.form === "pets" || wide > PICTURE ? scale : fitOf(wide, picture));
    const layer = (picture, isIn) => {
      const its = sizeOf(picture);
      return image(`shipped-town/${picture.strip}`)
        .id(`town-strip-${picture.key}`)
        .absolute()
        .left(Math.round((wide - PICTURE * its) / 2))
        .bottom(-QUAY * its)
        .w(PICTURE * its)
        .h(picture.stripHigh * BLOCK * its)
        .opacity(isIn ? 1 : 0)
        .transition("opacity", COMES);
    };
    // One of another size would stick out from behind the new one until it goes, so it fades as that comes in.
    const isSame = this.under && this.shown && sizeOf(this.under) === sizeOf(this.shown);
    const layers = [
      this.under && layer(this.under, isSame || !this.isIn),
      this.shown && layer(this.shown, this.isIn),
    ].filter(Boolean);
    const skyIn = (its, isIn) =>
      div()
        .id(`town-sky-${its}`)
        .absolute()
        .inset_0()
        .opacity(isIn ? 1 : 0)
        .transition("opacity", COMES)
        .child(
          solid(
            box(0, 0, wide, high, 0),
            down(at(SKY[theme][its], 0), at(SKY[theme][its], theme === "dark" ? 0.5 : 0.55)),
          ),
        )
        .children(
          (theme === "dark" && its === "night" ? STARS : []).map(([x, y, size]) =>
            div()
              .absolute()
              .left(Math.round(x * wide))
              .top(Math.round(y * high))
              .size(size)
              .bg("#ffffff")
              .opacity(size > 1 ? 0.55 : 0.4),
          ),
        );
    // Another hour's comes in with its picture.
    const was = this.under && skyOf(this.under) !== hour ? skyOf(this.under) : null;
    const behind = [
      ...(was ? [skyIn(was, !this.isIn)] : []),
      skyIn(hour, !was || this.isIn),
      // The ground: the picture's own where only that is wanted, and a plain one until a picture is all the way in.
      ...(this.form === "pets" || !this.shown || !this.isUp
        ? [
            div()
              .id("town-ground")
              .absolute()
              .left(0)
              .right(0)
              .bottom(0)
              .h(Math.round(GROUND_TALL * scale))
              .overflow_hidden()
              .bg(EARTH[theme])
              .children(this.form === "pets" ? layers : []),
          ]
        : []),
    ];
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
        .on_hover((over) => {
          this.over = over;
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
  // Where a place is, in px: its middle, and how far up.
  spot({ address, state }, wide) {
    const step = (wide - 2 * EDGE) / placesIn(wide),
      place = this.places.get(address);
    return { x: Math.round(EDGE + step * (place + 0.5) + ASIDE[place]), up: upIn(state, wide) };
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
      high = isInStall && !this.bubble ? TALL : upIn("blocked", wide) + HEAD - up;
    // What keeps it on the ground, which its own picture knows nothing of.
    const shade = div()
      .absolute()
      .left(x - wideAt / 2)
      .bottom(up - 1)
      .w(wideAt)
      .h(4)
      .bg("#000000")
      .opacity(isDark(t) ? 0.3 : 0.14);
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
