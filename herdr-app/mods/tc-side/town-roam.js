// Where the animals are on the hills (town-strip.js draws them there). Each has its place in the row at the front, which stays its own, and some are out on
// the land: up a slope, by the tree, on the road. Those of the sea are out in the bay, and never walk: one dives and comes up where it goes. Now and then one goes to another spot, or does what only it does (town-tricks.js). One that needs
// you goes back to the row, in front of everybody, and is there till that's over.
//
// To change it: SPOTS is the land, OFTEN how much goes on. There's no path to find: a walk is a straight line between two drawings, and whoever
// is further back is drawn first. No Herdr imports, so Node can test it.

import { isAnimal } from "./shared/worn.js";
import { LAND } from "./town-bay.js";
import { chance } from "./town.js";
import { farOf, goesFar, trickAt, trickOf } from "./town-tricks.js";

const CELL = 2;
// Where one can stand, by its middle `x` in the cells of LAND (town-bay.js) and how far `up` its feet are. Two at once never overlap, as the pointer has 12 cells
// to hit for each, and the row at the front is under all of them. Where it `isSea` only those that live there are, and they're there before anywhere else.
export const SPOTS = {
  meadow: { x: -122, up: 24 },
  hedge: { x: -104, up: 29 },
  field: { x: -84, up: 24 },
  slope: { x: -70, up: 30 },
  yard: { x: -55, up: 23 },
  tree: { x: -41, up: 28 },
  hollow: { x: -27, up: 22 },
  path: { x: -13, up: 25 },
  road: { x: 1, up: 29 },
  bank: { x: 15, up: 22 },
  rise: { x: 22, up: 38 },
  bend: { x: 29, up: 25 },
  summit: { x: 38, up: 41 },
  grove: { x: 43, up: 22 },
  ledge: { x: 52, up: 37 },
  shore: { x: 57, up: 25 },
  dune: { x: 71, up: 22 },
  point: { x: 85, up: 24 },
  cape: { x: 104, up: 23 },
  end: { x: 121, up: 25 },
  bay: { x: 78, up: 37, isSea: true },
  deep: { x: 91, up: 38, isSea: true },
  swell: { x: 107, up: 36, isSea: true },
  far: { x: 126, up: 38, isSea: true },
  open: { x: 146, up: 34, isSea: true },
};
export const AT_SEA = new Set(["dolphin", "whale", "narwhal", "octopus", "seal", "penguin", "turtle"]);
const AT_FRONT = 40; // In px: the row there is lower than this and every spot is higher.
const LATE = 30_000; // Later than that it's no longer news.
const DIVES = 6; // Steps of the clock a dive takes, half of them where it goes down.
export const OFTEN = {
  walks: 75_000, // From one walk or trick to the next, of whomever, and up to
  more: 30_000, // so much longer.
  trick: 3, // Every so many of those is a trick.
  stays: 3, // One at work goes that much sooner than one at rest.
};
export const PACE = { ms: 280, px: 6 }; // A step of a walk,
const HURRY = { ms: 140, px: 10 }, // and of one that needs you.
  ROOM = 28, // What each takes, so the pointer finds one and not the next,
  BODY = 28, // and beside one that takes a run. One that is
  CLEAR = 24, // this much higher is behind it, and not on it.
  OUT = 24; // How far past an edge nobody is seen.

// The spots in sight and clear of HQ, who is as tall as two and stands at the left, as { id, x, up } in px, where it's `wide` and has the land `aside` cells further to the left.
export const spotsIn = (wide, aside, edge) =>
  Object.entries(SPOTS)
    .map(([id, { x, up, isSea = false }]) => ({
      id,
      isSea,
      x: CELL * Math.round(wide / 2 / CELL + x - aside),
      up: up * CELL,
    }))
    .filter(({ x }) => x >= edge + ROOM / 2 && x <= wide - edge - ROOM / 2);

// How high the land is under one whose middle is `at` there, so nobody walks through the air over a valley.
export const landIn = (wide, aside) => (at) => {
  const x = (at - wide / 2) / CELL + aside;
  return CELL * Math.floor(Math.max(LAND.front(x), LAND.domes(x)));
};

export const asks = ({ state }) => ["blocked", "wrong"].includes(state);
// Where one is after `i` steps from `from` to `to`, in whole cells: on a straight line, or on the `land` where that is lower.
// One that dives is where it goes down and then where it comes up.
const along = ({ from, to, n, i, isDive }, land) => {
  if (isDive) return i < n / 2 ? { x: from.x, up: from.up } : to;
  const part = Math.min(1, i / n),
    on = (a, b) => CELL * Math.round((a + (b - a) * part) / CELL);
  const x = on(from.x, to.x);
  return { x, up: Math.min(on(from.up, to.up), land(x)) };
};

export class Roam {
  constructor() {
    this.at = new Map(); // { address: a spot's id } of those that are out. Any other is in its place at the front.
    this.walks = new Map(); // { address: { from, to, n, i, ms, spot } }
    this.leaving = new Map(); // Those that walk off, as they were.
    this.trick = null; // The one that goes on, as { address, wears, i }.
    this.pets = new Map();
    this.ran = new Set();
    this.outside = new Set();
    this.spots = [];
    /** @type {(address: string) => { x: number, up: number }} */
    this.home = () => ({ x: 0, up: 0 });
    /** @type {(x: number) => number} */
    this.land = () => Infinity;
    this.wide = null;
    this.nextAt = null;
    this.nth = 0;
    this.cuts = 0; // How often someone was stopped on the way, so what shows them is drawn again.
    this.due = []; // What just happened to one of them, as { address, what, at }: a short `joy` as its work is done, or it `wakes` for more.
  }
  // The hills are gone. Who was out where is kept, and nobody walks in as they come back.
  stops() {
    this.lands();
    this.nextAt = this.wide = null;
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
    Object.assign(this, { home, spots, land, wide });
    // HQ is one like any other until it says that it's HQ.
    const isIn = (address) => isAnimal(this.pets.get(address)?.wears);
    for (const [address, spot] of this.at)
      if (!isIn(address) || !spots.some(({ id }) => id === spot)) this.at.delete(address);
    for (const address of this.walks.keys())
      if (!isIn(address) && !(moves && this.leaving.has(address))) this.halts(address);
    if (this.trick && !isIn(this.trick.address)) this.trick = null;
    // The bay is where one of the sea belongs, so it's there whenever there's room.
    for (const pet of pets.toSorted(
      (a, b) => Number(this.outside.has(b.address)) - Number(this.outside.has(a.address)),
    )) {
      const { address, wears } = pet,
        isOut = this.outside.has(address);
      if (this.at.has(address) || asks(pet) || !(isOut || AT_SEA.has(wears))) continue;
      // One that has a place at the front makes room for one that has none.
      const back =
        isOut && !this.freeFor(pet, 0)
          ? [...this.at.keys()].find(
              (one) => !this.outside.has(one) && AT_SEA.has(this.pets.get(one).wears) === AT_SEA.has(wears),
            )
          : null;
      if (back) {
        this.halts(back);
        this.at.delete(back);
        if (this.trick?.address === back) this.trick = null;
        if (moves) this.sets(back, stood.get(back) ?? home(back), null, PACE);
      }
      const spot = this.freeFor(pet, 0);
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
        pace = asks(pet) ? HURRY : PACE,
        walk = this.walks.get(address);
      if (!isAnimal(pet.wears)) continue;
      if (this.leaving.delete(address) || (!was.has(address) && !ran.has(address))) {
        this.walks.delete(address);
        if (moves)
          this.sets(
            address,
            stood.get(address) ?? { x: -OUT, up: home(address).up },
            this.at.get(address) ?? null,
            pace,
          );
      } else if (
        asks(pet) &&
        (this.at.has(address) || this.trick?.address === address || (walk && walk.ms > pace.ms))
      ) {
        this.at.delete(address);
        this.walks.delete(address);
        if (this.trick?.address === address) this.trick = null;
        if (moves) this.sets(address, stood.get(address), null, pace);
      }
    }
    if (moves)
      for (const [address, pet] of was)
        // One that only gave its place to another still runs.
        if (!this.pets.has(address) && !this.ran.has(address) && isAnimal(pet.wears)) {
          const from = stood.get(address);
          this.leaving.set(address, pet);
          this.sets(address, from, null, PACE, { x: from.x < wide / 2 ? -OUT : wide + OUT, up: from.up });
          if (!this.walks.has(address)) this.leaving.delete(address); // It had only just started to come in.
        }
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
  // Only an animal does, so HQ stays at their head.
  canGo = (pet) =>
    isAnimal(pet.wears) && !asks(pet) && !this.walks.has(pet.address) && this.trick?.address !== pet.address;
  // A spot nobody is at or on the way to.
  freeFor({ address, wears }, nth) {
    const taken = new Set(this.at.values()),
      isSwimmer = AT_SEA.has(wears),
      free = this.spots.filter(({ id, isSea = false }) => isSea === isSwimmer && !taken.has(id));
    const from = [...address].reduce((sum, letter) => sum + letter.charCodeAt(0), nth);
    return free[from % (free.length || 1)] ?? null;
  }
  sets(address, from, spot, { ms, px }, to = null) {
    const end = to ?? this.placeOf(address, spot),
      far = Math.max(Math.abs(end.x - from.x), Math.abs(end.up - from.up));
    if (!far) return;
    const isDive = AT_SEA.has((this.pets.get(address) ?? this.leaving.get(address))?.wears);
    this.walks.set(address, { from, to: end, n: isDive ? DIVES : Math.ceil(far / px), i: 0, ms, spot, isDive });
  }
  placeOf(address, spot = this.at.get(address) ?? null) {
    return this.spots.find(({ id }) => id === spot) ?? this.home(address);
  }
  // Where one is, as { x, up }, and how it's drawn where that isn't as it stands: `as` one of its drawings.
  where(address) {
    const walk = this.walks.get(address);
    if (walk) {
      const side = walk.to.x < walk.from.x ? "-left" : "";
      return { ...along(walk, this.land), as: `${walk.isDive || walk.i % 2 ? "steps" : "stands"}${side}` };
    }
    const { x, up } = this.placeOf(address);
    if (this.trick?.address === address) {
      const { wears, i, what } = this.trick,
        now = trickAt(wears, i, what);
      if (!now) return { x, up };
      const there = x + CELL * now.on;
      return { x: there, up: this.under(wears, up, there) + CELL * now.up, as: now.as };
    }
    return { x, up };
  }
  // Where the pond is of one that lives in the water and is at the front, as { x, up }, or null at sea and past an edge. It stays there as whoever is in it hops.
  pondOf(address) {
    const walk = this.walks.get(address),
      { x, up } = walk ? along(walk, this.land) : this.placeOf(address);
    return up < AT_FRONT && x >= 0 && x <= this.wide ? { x, up } : null;
  }
  // How high one is that stands `up` and goes to `x`: on the land there, or on the water.
  under(wears, up, x) {
    return AT_SEA.has(wears) ? up : Math.min(up, this.land(x));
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
    if (this.nextAt === null || now < this.nextAt) {
      this.nextAt ??= now + OFTEN.walks / 5;
      return false;
    }
    next();
    const some = [...this.pets.values()].filter(
      (pet) => this.canGo(pet) && !asleep(pet) && !stays.includes(pet.address),
    );
    if (this.nth % OFTEN.trick === 0 && !plain) {
      const can = some.filter((pet) => this.hasRoom(pet));
      if (can.length) return this.tricks(can[(this.nth / OFTEN.trick) % can.length].address);
    }
    const all = some.flatMap((pet) => Array.from({ length: pet.state === "working" ? OFTEN.stays : 1 }, () => pet)),
      pet = all[Math.floor(chance(this.nth, 89) * all.length)];
    if (!pet) return false;
    const spot = this.freeFor(pet, this.nth),
      isBack =
        !AT_SEA.has(pet.wears) &&
        !this.outside.has(pet.address) &&
        this.at.has(pet.address) &&
        (this.nth % 2 === 0 || !spot),
      from = this.where(pet.address);
    if (!isBack && !spot) return false;
    if (isBack) this.at.delete(pet.address);
    else this.at.set(pet.address, spot.id);
    this.sets(pet.address, from, isBack ? null : spot.id, PACE);
    return this.goes;
  }
  // Some take a run at it, which only one that's out has the room for, with nobody where it comes down.
  hasRoom({ address, wears }) {
    if (!trickOf(wears)) return false;
    if (!goesFar(wears)) return true;
    if (!this.at.has(address)) return false;
    const { x, up } = this.placeOf(address),
      ends = x + CELL * farOf(wears),
      low = this.under(wears, up, ends);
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
    if (!pet || !this.canGo(pet) || (what === "trick" && !this.hasRoom(pet))) return false;
    this.trick = { address, wears: pet.wears, i: 0, what };
    return true;
  }
  // How long till the next step, by whoever is quickest.
  get ms() {
    return Math.min(
      ...[...this.walks.values()].map(({ ms }) => ms),
      this.trick ? trickOf(this.trick.wears, this.trick.what).ms : Infinity,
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
      const { wears, what } = this.trick;
      this.trick.late = (this.trick.late ?? 0) + ms;
      if (this.trick.late >= trickOf(wears, what).ms) {
        this.trick.late = 0;
        if (!trickAt(wears, ++this.trick.i, what)) this.trick = null;
      }
    }
    return ends;
  }
}
