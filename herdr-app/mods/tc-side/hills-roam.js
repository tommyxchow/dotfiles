// Where the animals are on the hills (hills-strip.js draws them there). Each has its place in the row at the front, which stays its own, and some are out on
// the land: by the house, under the oaks, and the small ones up the far hill. Those of the sea are out in the bay, and never walk: one dives and comes up where
// it goes. HQ's dragon is always in the air, and so is the eagle while it works. Now and then one goes to another spot, or does what only it does
// (hills-tricks.js). One that needs you goes back to the row, in front of everybody, and is there till that's over.
//
// To change it: SPOTS is the land, SKY the air, OFTEN how much goes on. A walk is a straight line between two drawings, or two or three of them where that would
// cross the highway (`wayTo`), and whoever is further back is drawn first. No Herdr imports, so Node can test it.

import { HQ_ANIMAL, animalOf, isAnimal, isFlying } from "./shared/agent-animals.js";
import { LAND, ROAD, groundAt } from "./hills-bay.js";
import { chance } from "./hills-day.js";
import { farOf, goesFar, trickAt, trickOf } from "./hills-tricks.js";

const CELL = 2;
// Where one can stand, by its middle `x` in the cells of LAND (hills-bay.js) and how far `up` its feet are. Two at once never overlap, as the pointer has 12 cells
// to hit for each, and the row at the front is under all of them. `isHill` is the far hill, past the highway, where only the small ones go. There's none before the highway from the tree
// to the bend, where a body would lie over it. Where it `isSea` only those that live there are, and they're there before anywhere else.
/** @type {Record<string, { x: number, up: number, isSea?: boolean, isHill?: boolean }>} */
export const SPOTS = {
  meadow: { x: -122, up: 24 },
  hedge: { x: -106, up: 29 },
  field: { x: -90, up: 22 },
  slope: { x: -76, up: 30 },
  gate: { x: -62, up: 22 },
  hollow: { x: -46, up: 22 },
  tree: { x: -30, up: 22 },
  bend: { x: 32, up: 22 },
  shore: { x: 44, up: 22 },
  crest: { x: -24, up: 34, isHill: true },
  summit: { x: -9, up: 36, isHill: true },
  rise: { x: 6, up: 34, isHill: true },
  ledge: { x: 20, up: 30, isHill: true },
  cove: { x: 64, up: 22, isSea: true },
  bay: { x: 78, up: 22, isSea: true },
  deep: { x: 92, up: 22, isSea: true },
  swell: { x: 106, up: 22, isSea: true },
  far: { x: 120, up: 22, isSea: true },
  open: { x: 134, up: 22, isSea: true },
  strait: { x: 71, up: 34, isSea: true },
  channel: { x: 85, up: 34, isSea: true },
  reach: { x: 99, up: 34, isSea: true },
  roads: { x: 113, up: 34, isSea: true },
  outer: { x: 127, up: 34, isSea: true },
};
// Where one can be in the air, `at` such a part of the room there is from its left, and how far `up`, over the city. HQ is over everybody else, and in the
// middle only from a sidebar so wide on, in px, since the moon stands there in a narrower one.
/** @type {{ id: string, at: number, up: number, animal: string, least?: number }[]} */
export const SKY = [
  { id: "over city", at: 1, up: 66, animal: HQ_ANIMAL },
  { id: "over land", at: 0, up: 66, animal: HQ_ANIMAL },
  { id: "over bridge", at: 0.5, up: 66, animal: HQ_ANIMAL, least: 400 },
  ...[0, 0.2, 0.4, 0.6, 0.8, 1].map((at, i) => ({ id: `air ${i}`, at, up: 61, animal: "eagle" })),
];
const WINGS = { [HQ_ANIMAL]: 72, eagle: 30 }, // How wide each is there, in px,
  BUTTON = 44; // and what the button that folds the hills takes at the right, up where they are.
export const AT_SEA = new Set(["dolphin", "whale", "narwhal", "octopus", "seal", "penguin", "turtle"]);
// Small enough for the far hill, where the house's door would be as tall as they are.
export const SMALL = new Set(["fox", "cat", "raccoon", "koala", "monkey", "dog", "eagle"]);
const livesAt = (pet, { isSea = false, isHill = false, animal = null }) =>
  isFlying(pet) || animal
    ? isFlying(pet) && animal === pet.animal
    : isSea === AT_SEA.has(pet.animal) && (!isHill || SMALL.has(animalOf(pet.animal)));
// One that has a place of its own out there, and isn't in the row while there's room.
const belongs = (pet) => isFlying(pet) || AT_SEA.has(pet.animal);
const isHere = ({ animal }) => isAnimal(animal) || animal === HQ_ANIMAL;
const AT_FRONT = 40; // In px: the row there is lower than this and every spot is higher.
const LATE = 30_000; // Later than that it's no longer news.
const DIVES = 6; // Steps of the clock a dive takes, half of them where it goes down.
export const OFTEN = {
  walks: 75_000, // From one walk or trick to the next, of whomever, and up to
  more: 30_000, // so much longer.
  trick: 3, // Every so many of those is a trick.
  stays: 3, // One at work goes that much sooner than one at rest,
  flies: 5, // and one in the air sooner still.
};
export const PACE = { ms: 280, px: 6 }; // A step of a walk,
const HURRY = { ms: 140, px: 10 }, // and of one that needs you.
  ROOM = 28, // What each takes, so the pointer finds one and not the next,
  BODY = 28, // and beside one that takes a run. One that is
  CLEAR = 24, // this much higher is behind it, and not on it.
  FAR_OUT = 24; // How far past an edge nobody is seen, or, of one that flies, all but its tail.

// The spots in sight, as { id, x, up } in px, where it's `wide` and has the land `aside` cells further to the left. None is where the house and its fir stand, which
// are at `keeps` as { x, wide } in px. Whoever flies is so far `down` where the hills have less sky.
/** @returns {{ id: string, x: number, up: number, isSea?: boolean, isHill?: boolean, animal?: string }[]} */
export const spotsIn = (wide, aside, edge, { keeps = null, down = 0 } = {}) => [
  ...Object.entries(SPOTS)
    .map(([id, { x, up, ...more }]) => ({
      ...more,
      id,
      x: CELL * Math.round(wide / 2 / CELL + x - aside),
      up: up * CELL,
    }))
    .filter(({ x }) => x >= edge + ROOM / 2 && x <= wide - edge - ROOM / 2)
    .filter(
      ({ x, isSea = false }) => isSea || !keeps || x + ROOM / 2 <= keeps.x || x - ROOM / 2 >= keeps.x + keeps.wide,
    ),
  ...SKY.filter(({ least = 0 }) => wide >= least).map(({ at, up, animal, id }) => {
    const [from, to] = [edge + WINGS[animal] / 2, wide - edge - WINGS[animal] / 2 - BUTTON];
    return { id, animal, x: CELL * Math.round((from + at * Math.max(0, to - from)) / CELL), up: up * CELL - down };
  }),
];

// How high the land is under one whose middle is `at` there, so nobody walks through the air over a valley.
const landAt = (x) => Math.max(LAND.front(x), LAND.domes(x), groundAt(x));
export const landIn = (wide, aside) => (at) => CELL * Math.floor(landAt((at - wide / 2) / CELL + aside));

export const asks = ({ state }) => ["blocked", "wrong"].includes(state);
// The highway as far as the near hill doesn't hide it, from its near edge to its far one.
const isRoad = (x, up) =>
  x > SEEN_FROM && x < ROAD.to && up > ROAD.at(x) - 0.5 && up < ROAD.at(x) + 2 * ROAD.lane(x) + ROAD.grass(x) - 0.5;
const SEEN_FROM = -27,
  // Round its end, where it goes behind the near hill, down on this side of it and up on the other.
  LOW = { x: -32, up: 16 },
  HIGH = { x: -32, up: 30 };
// The corners of the way from one place to another over the land, so nobody walks on the highway.
export function wayTo(from, to, { wide, aside }) {
  const inPx = ({ x, up }) => ({ x: CELL * Math.round(wide / 2 / CELL + x - aside), up: up * CELL }),
    [low, high] = [LOW, HIGH].map(inPx),
    crosses = (a, b) => {
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.up - a.up)) / CELL));
      return Array.from({ length: n + 1 }, (_, i) => i / n).some((part) => {
        const x = (a.x + (b.x - a.x) * part - wide / 2) / CELL + aside;
        return isRoad(x, Math.min((a.up + (b.up - a.up) * part) / CELL, landAt(x)));
      });
    };
  const ways = [[], [low], [high], [low, high], [high, low]].map((over) => [from, ...over, to]);
  return ways.find((way) => way.slice(1).every((one, i) => !crosses(way[i], one))) ?? ways[0];
}
// Each place it's at on such a way, `px` further at a time, in whole cells: on the line, or on the `land` where that is lower.
function pointsOn(way, px, land) {
  const on = (n) => CELL * Math.round(n / CELL),
    points = [];
  for (const [i, to] of way.slice(1).entries()) {
    const from = way[i],
      n = Math.max(1, Math.ceil(Math.max(Math.abs(to.x - from.x), Math.abs(to.up - from.up)) / px));
    for (let k = points.length ? 1 : 0; k <= n; k++) {
      const x = on(from.x + ((to.x - from.x) * k) / n);
      points.push({ x, up: Math.min(on(from.up + ((to.up - from.up) * k) / n), land(x)) });
    }
  }
  points[points.length - 1] = { x: way.at(-1).x, up: way.at(-1).up };
  return points;
}
// The drawings of wings that beat, and of the wave along a dragon, for the `i`th step.
const BEATS = {
  eagle: ["flies", "flies-b", "flies-c", "flies-b"],
  [HQ_ANIMAL]: ["", "-b", "-c", "-d", "-e", "-f"].map((one) => `flies${one}`),
};
export const beatIn = (animal, i) =>
  BEATS[animal][((i % BEATS[animal].length) + BEATS[animal].length) % BEATS[animal].length];

const WAY = 8; // Steps in one of them. Smaller ones would be more to go through in a draw, and larger ones would hide more.
export class Roam {
  constructor() {
    this.at = new Map(); // { address: a spot's id } of those that are out. Any other is in its place at the front.
    this.walks = new Map(); // { address: { from, to, points, i, ms, spot } }
    this.leaving = new Map(); // Those that walk off, as they were.
    this.trick = null; // The one that goes on, as { address, animal, i }.
    this.pets = new Map();
    this.ran = new Set();
    this.outside = new Set();
    this.spots = [];
    /** @type {(address: string) => { x: number, up: number }} */
    this.home = () => ({ x: 0, up: 0 });
    /** @type {(x: number) => number} */
    this.land = () => Infinity;
    this.wide = null;
    this.aside = 0;
    this.nextAt = null;
    this.nth = 0;
    this.cuts = 0; // How often someone was stopped on the way, so what shows them is drawn again.
    this.calls = null; // Where HQ is to fly to, by its `x`: over whoever has just reported.
    this.due = []; // What just happened to one of them, as { address, what, at }: a short `joy` as its work is done, or it `wakes` for more.
  }
  // The hills are gone. Who was out where is kept, and nobody walks in as they come back.
  stops() {
    this.lands();
    this.nextAt = this.wide = this.calls = null;
    this.due = [];
  }
  get goes() {
    return this.walks.size > 0 || this.trick !== null;
  }
  // Everybody is where they were going, at once.
  lands() {
    if (this.goes) this.cuts++;
    this.walks.clear();
    this.leaving.clear();
    this.trick = null;
  }
  // Before each draw: `pets` are those there's a place for and `all` the addresses of everyone who runs, `home(address)` that place as { x, up }, with `x` its middle, and
  // `spots` and `land` as above. With `may` whoever comes, goes or needs you walks, and else they're where they go to, but one that's on its way already
  // is left to it. With `still` nobody is on the way. The first ones are there already. Those `outside` have no place at the front, so they're
  // only ever out on the land, and whoever finds no room there isn't here.
  settle({
    pets,
    outside = [],
    all = pets.map(({ address }) => address),
    home,
    spots,
    land,
    wide,
    aside = 0,
    may,
    still = false,
  }) {
    const isFirst = this.wide === null,
      { pets: was, ran } = this;
    if (isFirst || still || wide !== this.wide) this.lands();
    const moves = may && !still && !isFirst && wide === this.wide,
      stood = new Map([...was.keys(), ...this.leaving.keys()].map((one) => [one, this.where(one)]));
    this.pets = new Map(pets.map((pet) => [pet.address, pet]));
    this.ran = new Set(all);
    this.outside = new Set(outside);
    Object.assign(this, { home, spots, land, wide, aside });
    const isIn = (address) => isHere(this.pets.get(address) ?? {});
    for (const [address, id] of this.at) {
      const spot = spots.find((one) => one.id === id);
      // In a narrower sidebar the places in the air are nearer to each other, and there HQ keeps its own.
      const isTight = spot?.animal && spot.animal !== HQ_ANIMAL && !this.isClear(spot);
      if (isIn(address) && spot && livesAt(this.pets.get(address), spot) && !isTight) continue;
      this.at.delete(address);
      // Down from the air, or HQ has just said that it's HQ.
      if (moves && isIn(address) && spot && !this.outside.has(address))
        this.sets(address, stood.get(address), null, PACE);
    }
    for (const address of this.walks.keys())
      if (!isIn(address) && !(moves && this.leaving.has(address))) this.halts(address);
    if (this.trick && !isIn(this.trick.address)) this.trick = null;
    // The bay is where one of the sea belongs, and the air where HQ does, so each is there whenever there's room.
    for (const pet of pets.toSorted(
      (a, b) =>
        Number(b.animal === HQ_ANIMAL) - Number(a.animal === HQ_ANIMAL) ||
        Number(this.outside.has(b.address)) - Number(this.outside.has(a.address)),
    )) {
      const { address, animal } = pet,
        isOut = this.outside.has(address);
      if (this.at.has(address) || (asks(pet) && !isFlying(pet)) || !(isOut || belongs(pet))) continue;
      // One that has a place at the front makes room for one that has none.
      const back =
        isOut && !isFlying(pet) && !this.freeFor(pet, 0)
          ? [...this.at.keys()].find(
              (one) =>
                !this.outside.has(one) &&
                !isFlying(this.pets.get(one)) &&
                AT_SEA.has(this.pets.get(one).animal) === AT_SEA.has(animal),
            )
          : null;
      if (back) {
        this.halts(back);
        this.at.delete(back);
        if (this.trick?.address === back) this.trick = null;
        if (moves) this.sets(back, stood.get(back) ?? home(back), null, PACE);
      }
      let spot = this.freeFor(pet, 0);
      if (!spot && animal === HQ_ANIMAL) {
        // There's room for one in the air only, and that's HQ.
        for (const [one, id] of this.at) if (spots.find((its) => its.id === id)?.animal) this.at.delete(one);
        spot = this.freeFor(pet, 0);
      }
      if (!spot) {
        if (isOut) this.pets.delete(address);
        continue;
      }
      this.at.set(address, spot.id);
      this.walks.delete(address);
      if (moves && was.has(address)) this.sets(address, stood.get(address), spot.id, PACE);
    }
    if (isFirst) this.spread();
    for (const pet of this.pets.values()) {
      const { address } = pet,
        needs = asks(pet) && !isFlying(pet),
        pace = needs ? HURRY : PACE,
        walk = this.walks.get(address);
      if (!isHere(pet)) continue;
      if (this.leaving.delete(address) || (!was.has(address) && !ran.has(address))) {
        this.walks.delete(address);
        if (moves)
          this.sets(
            address,
            stood.get(address) ?? { x: -FAR_OUT, up: (isFlying(pet) ? this.placeOf(address) : home(address)).up },
            this.at.get(address) ?? null,
            pace,
          );
      } else if (needs && (this.at.has(address) || this.trick?.address === address || (walk && walk.ms > pace.ms))) {
        this.at.delete(address);
        this.walks.delete(address);
        if (this.trick?.address === address) this.trick = null;
        if (moves) this.sets(address, stood.get(address), null, pace);
      }
    }
    if (moves)
      for (const [address, pet] of was)
        // One that only gave its place to another still runs.
        if (!this.pets.has(address) && !this.ran.has(address) && isHere(pet)) {
          const from = stood.get(address);
          this.leaving.set(address, pet);
          this.sets(address, from, null, PACE, {
            x: from.x < wide / 2 || this.isUpHill(from) ? -FAR_OUT : wide + FAR_OUT,
            up: from.up,
          });
          if (!this.walks.has(address)) this.leaving.delete(address); // It had only just started to come in.
        }
  }
  // Past the highway, from where the way out goes round its near end.
  isUpHill({ x, up }) {
    const at = (x - this.wide / 2) / CELL + this.aside;
    return at > SEEN_FROM && at < ROAD.to + 4 && up / CELL > ROAD.at(at) + 1;
  }
  halts(address) {
    this.walks.delete(address);
    this.leaving.delete(address);
  }
  // Every second one is out from the start, so the land is lived in at once, with nobody walking. One that has a spot keeps it.
  spread() {
    const some = [...this.pets.values()].filter((pet) => this.canGo(pet));
    some.forEach((pet, i) => {
      if (i % 2 && !this.at.has(pet.address)) {
        const spot = this.freeFor(pet, 0);
        if (spot) this.at.set(pet.address, spot.id);
      }
    });
  }
  canGo = (pet) =>
    isHere(pet) && (!asks(pet) || isFlying(pet)) && !this.walks.has(pet.address) && this.trick?.address !== pet.address;
  // Whether another kind in the air is so far from that spot that each has its wings out.
  isClear(spot) {
    const taken = new Set(this.at.values());
    return !this.spots.some(
      ({ id, animal, x }) =>
        animal &&
        animal !== spot.animal &&
        taken.has(id) &&
        Math.abs(x - spot.x) < (WINGS[animal] + WINGS[spot.animal]) / 2,
    );
  }
  // A spot nobody is at or on the way to.
  freeFor(pet, nth, only = null) {
    const { address } = pet,
      taken = new Set(this.at.values()),
      free = this.spots.filter(
        (spot) =>
          livesAt(pet, spot) &&
          (!only || spot.id === only) &&
          !taken.has(spot.id) &&
          (!spot.animal || this.isClear(spot)),
      );
    const from = [...address].reduce((sum, letter) => sum + letter.charCodeAt(0), nth);
    return free[from % (free.length || 1)] ?? null;
  }
  sets(address, from, spot, { ms, px }, to = null) {
    const end = to ?? this.placeOf(address, spot);
    if (end.x === from.x && end.up === from.up) return;
    const pet = this.pets.get(address) ?? this.leaving.get(address) ?? {},
      isDive = AT_SEA.has(pet.animal),
      flies = pet.animal === HQ_ANIMAL || pet.animal === "eagle",
      points = isDive
        ? Array.from({ length: DIVES + 1 }, (_, i) => (i < DIVES / 2 ? from : end))
        : flies
          ? pointsOn([from, end], px, () => Infinity)
          : pointsOn(wayTo(from, end, this), px, this.land);
    this.walks.set(address, {
      from,
      to: end,
      points,
      n: points.length - 1,
      i: 0,
      ms,
      spot,
      isDive,
      flies: flies ? pet.animal : null,
    });
  }
  placeOf(address, spot = this.at.get(address) ?? null) {
    return this.spots.find(({ id }) => id === spot) ?? this.home(address);
  }
  // Where one is, as { x, up }, and how it's drawn where that isn't as it stands: `as` one of its drawings.
  // What's left of the way of one that walks, as a few boxes its feet stay in: { left, right, low, high }.
  wayOf(address) {
    const { points = [], i = 0 } = this.walks.get(address) ?? {},
      boxes = [];
    for (let on = i; on < points.length; on += WAY) {
      const some = points.slice(on, on + WAY + 1),
        [xs, ups] = [some.map(({ x }) => x), some.map(({ up }) => up)];
      boxes.push({ left: Math.min(...xs), right: Math.max(...xs), low: Math.min(...ups), high: Math.max(...ups) });
    }
    return boxes;
  }
  where(address) {
    const walk = this.walks.get(address);
    if (walk) {
      const { points, i, isDive, flies } = walk,
        [at, next] = [points[i], points[Math.min(i + 1, points.length - 1)]],
        side = (next.x === at.x ? walk.to.x < walk.from.x : next.x < at.x) ? "-left" : "";
      return {
        ...at,
        as: `${flies ? beatIn(flies, i) : isDive || i % 2 ? "steps" : "stands"}${side}`,
        isUp: Boolean(flies),
      };
    }
    const { x, up, animal } = this.placeOf(address);
    if (animal) return { x, up, as: "flies", isUp: true };
    if (this.trick?.address === address) {
      const { animal, i, what } = this.trick,
        now = trickAt(animal, i, what);
      if (!now) return { x, up };
      const there = x + CELL * now.on;
      return { x: there, up: this.under(animal, up, there) + CELL * now.up, as: now.as };
    }
    return { x, up };
  }
  // Where the pond is of one that lives in the water and is at the front, as { x, up }, or null at sea and past an edge. It stays there as whoever is in it hops.
  pondOf(address) {
    const walk = this.walks.get(address),
      { x, up } = walk ? walk.points[walk.i] : this.placeOf(address);
    return up < AT_FRONT && x >= 0 && x <= this.wide ? { x, up } : null;
  }
  // How high one is that stands `up` and goes to `x`: on the land there, or on the water.
  under(animal, up, x) {
    return AT_SEA.has(animal) ? up : Math.min(up, this.land(x));
  }
  // Every so often one of them goes somewhere or does its trick. `stays` are those who can't, `plain` a day when nobody does a trick. Says if one started.
  lives(now, { asleep, stays = [], plain = false }) {
    if (this.goes) return false;
    const next = () => (this.nextAt = now + OFTEN.walks + chance(++this.nth, 83) * OFTEN.more);
    while (this.due.length) {
      const { address, what, at } = this.due.shift();
      if (now - at > LATE || plain || !this.tricks(address, what)) continue;
      next();
      return true;
    }
    if (this.calls !== null) {
      const { calls } = this,
        hq = [...this.pets.values()].find((pet) => pet.hq && this.at.has(pet.address)),
        over = this.spots
          .filter(({ animal }) => animal && animal === hq?.animal)
          .sort((a, b) => Math.abs(a.x - calls) - Math.abs(b.x - calls))
          .find((spot) => spot.id === this.at.get(hq.address) || this.freeFor(hq, 0, spot.id));
      this.calls = null;
      if (over && this.canGo(hq) && !stays.includes(hq.address) && over.id !== this.at.get(hq.address)) {
        const from = this.where(hq.address);
        this.at.set(hq.address, over.id);
        this.sets(hq.address, from, over.id, PACE);
        next();
        return this.goes;
      }
    }
    if (this.nextAt === null || now < this.nextAt) {
      this.nextAt ??= now + OFTEN.walks / 5;
      return false;
    }
    next();
    const some = [...this.pets.values()].filter(
      (pet) => this.canGo(pet) && !asleep(pet) && !stays.includes(pet.address),
    );
    if (this.nth % OFTEN.trick === 0 && !plain) {
      const can = some.filter((pet) => !isFlying(pet) && this.hasRoom(pet));
      if (can.length) return this.tricks(can[(this.nth / OFTEN.trick) % can.length].address);
    }
    const all = some.flatMap((pet) =>
        Array.from({ length: isFlying(pet) ? OFTEN.flies : pet.state === "working" ? OFTEN.stays : 1 }, () => pet),
      ),
      pet = all[Math.floor(chance(this.nth, 89) * all.length)];
    if (!pet) return false;
    const spot = this.freeFor(pet, this.nth),
      isBack =
        !belongs(pet) && !this.outside.has(pet.address) && this.at.has(pet.address) && (this.nth % 2 === 0 || !spot),
      from = this.where(pet.address);
    if (!isBack && !spot) return false;
    if (isBack) this.at.delete(pet.address);
    else this.at.set(pet.address, spot.id);
    this.sets(pet.address, from, isBack ? null : spot.id, PACE);
    return this.goes;
  }
  // Some take a run at it, which only one that's out has the room for, with nobody where it comes down.
  hasRoom({ address, animal }) {
    if (!trickOf(animal)) return false;
    if (!goesFar(animal)) return true;
    if (!this.at.has(address)) return false;
    const { x, up } = this.placeOf(address),
      ends = x + CELL * farOf(animal),
      low = this.under(animal, up, ends);
    if (wayTo({ x, up }, { x: ends, up: low }, this).length > 2) return false;
    return (
      ends + BODY / 2 <= this.wide &&
      [...this.pets.keys()].every((other) => {
        const at = this.placeOf(other);
        return other === address || at.x + BODY <= x || at.x >= ends + BODY || Math.abs(at.up - low) >= CLEAR;
      })
    );
  }
  tricks(address, what = "trick") {
    const pet = this.pets.get(address);
    if (!pet || isFlying(pet) || !this.canGo(pet) || (what === "trick" && !this.hasRoom(pet))) return false;
    this.trick = { address, animal: pet.animal, i: 0, what };
    return true;
  }
  // How long till the next step, by whoever is quickest.
  get ms() {
    return Math.min(
      ...[...this.walks.values()].map(({ ms }) => ms),
      this.trick ? trickOf(this.trick.animal, this.trick.what).ms : Infinity,
    );
  }
  // One step of all that goes, `ms` long. Says whether somebody got where they were going.
  step(ms) {
    let ends = false;
    for (const [address, walk] of this.walks) {
      walk.late = (walk.late ?? 0) + ms;
      if (walk.late < walk.ms) continue;
      walk.late = 0;
      if (++walk.i < walk.n) continue;
      this.walks.delete(address);
      this.leaving.delete(address);
      ends = true;
    }
    if (this.trick) {
      const { animal, what } = this.trick;
      this.trick.late = (this.trick.late ?? 0) + ms;
      if (this.trick.late >= trickOf(animal, what).ms) {
        this.trick.late = 0;
        if (!trickAt(animal, ++this.trick.i, what)) this.trick = null;
      }
    }
    return ends;
  }
}
