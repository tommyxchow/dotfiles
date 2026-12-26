// Where the animals are on the hills (town-strip.js draws them there). Each has its place in the row at the front, which stays its own, and some are out on
// the land: up a slope, by the tree, on the road. Those of the sea are out in the bay, and never walk: one dives and comes up where it goes. Now and then one goes to another spot, or does what only it does (town-tricks.js). One that needs
// you goes back to the row, in front of everybody, and is there till that's over.
//
// To change it: SPOTS is the land, OFTEN how much goes on. There's no path to find: a walk is a straight line between two drawings, and whoever
// is further back is drawn first. No Herdr imports, so Node can test it.

import { isAnimal } from "./shared/worn.js";
import { LAND } from "./town-bay.js";
import { chance } from "./town.js";
import { drawingsOf, farOf, goesFar, trickAt, trickOf } from "./town-tricks.js";

const CELL = 2;
// Where one can stand, by its middle `x` in the cells of LAND (town-bay.js) and how far `up` its feet are. Two at once never overlap, and the row at the
// front is under all of them. Where it `isSea` only those that live there are, and they're there before anywhere else.
export const SPOTS = {
  field: { x: -102, up: 20 },
  slope: { x: -74, up: 27 },
  tree: { x: -16, up: 24 },
  road: { x: 8, up: 25 },
  summit: { x: 38, up: 40 },
  shore: { x: 58, up: 26 },
  bay: { x: 82, up: 36, isSea: true },
  deep: { x: 104, up: 30, isSea: true },
  far: { x: 136, up: 34, isSea: true },
};
export const AT_SEA = new Set(["dolphin", "whale", "narwhal", "octopus", "seal", "penguin"]);
const DIVES = 6; // Steps of the clock a dive takes, half of them where it goes down.
export const OFTEN = {
  walks: 75_000, // From one walk or trick to the next, of whomever, and up to
  more: 30_000, // so much longer.
  trick: 3, // Every so many of those is a trick.
  stays: 3, // One at work goes that much sooner than one at rest.
};
export const PACE = { ms: 280, px: 6 }; // A step of a walk,
const HURRY = { ms: 140, px: 10 }, // and of one that needs you.
  ROOM = 46, // What each takes, with some air for what it does.
  SWIMS = 38, // One of the sea takes no more than itself, so two have room in the bay at the width the sidebar usually is.
  BODY = 44, // And beside one that takes a run. One that is
  CLEAR = 24, // this much higher is behind it, and not on it.
  OUT = 44; // How far past an edge nobody is seen.

// The spots in sight and clear of HQ, who is as tall as two and stands at the left, as { id, left, up } in px, where it's `wide` and has the land `aside` cells further to the left.
export const spotsIn = (wide, aside, edge) =>
  Object.entries(SPOTS)
    .map(([id, { x, up, isSea = false }]) => ({
      id,
      isSea,
      left: CELL * Math.round((wide / 2 - 15) / CELL + x - aside),
      up: up * CELL,
    }))
    .filter(({ left, isSea }) => left >= edge + ROOM && left + (isSea ? SWIMS : ROOM) <= wide - edge);

// How high the land is under one at `left` there, so nobody walks through the air over a valley.
export const landIn = (wide, aside) => (left) => {
  const x = (left + 15 - wide / 2) / CELL + aside;
  return CELL * Math.floor(Math.max(LAND.front(x), LAND.domes(x)));
};

export const asks = ({ state }) => ["blocked", "wrong"].includes(state);
// Where one is after `i` steps from `from` to `to`, in whole cells: on a straight line, or on the `land` where that is lower.
// One that dives is where it goes down and then where it comes up.
const along = ({ from, to, n, i, isDive }, land) => {
  if (isDive) return i < n / 2 ? { left: from.left, up: from.up } : to;
  const part = Math.min(1, i / n),
    on = (a, b) => CELL * Math.round((a + (b - a) * part) / CELL);
  const left = on(from.left, to.left);
  return { left, up: Math.min(on(from.up, to.up), land(left)) };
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
    /** @type {(address: string) => { left: number, up: number }} */
    this.home = () => ({ left: 0, up: 0 });
    /** @type {(left: number) => number} */
    this.land = () => Infinity;
    this.wide = null;
    this.nextAt = null;
    this.nth = 0;
    this.cuts = 0; // How often someone was stopped on the way, so what shows them is drawn again.
    this.due = null; // Whose work just shipped, so it does its trick.
  }
  // The hills are gone. Who was out where is kept, and nobody walks in as they come back.
  stops() {
    this.lands();
    this.nextAt = this.wide = this.due = null;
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
  // Before each draw: `pets` are those there's a place for and `all` the addresses of everyone who runs, `home(address)` that place as { left, up }, and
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
        isOut && !AT_SEA.has(wears) && !this.freeFor(pet, 0)
          ? [...this.at.keys()].find((one) => !this.outside.has(one) && !AT_SEA.has(this.pets.get(one).wears))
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
            stood.get(address) ?? { left: -OUT, up: home(address).up },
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
          this.sets(address, from, null, PACE, { left: from.left < wide / 2 ? -OUT : wide + OUT, up: from.up });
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
      far = Math.max(Math.abs(end.left - from.left), Math.abs(end.up - from.up));
    if (!far) return;
    const isDive = AT_SEA.has((this.pets.get(address) ?? this.leaving.get(address))?.wears);
    this.walks.set(address, { from, to: end, n: isDive ? DIVES : Math.ceil(far / px), i: 0, ms, spot, isDive });
  }
  placeOf(address, spot = this.at.get(address) ?? null) {
    return this.spots.find(({ id }) => id === spot) ?? this.home(address);
  }
  // Where one is, as { left, up }, and how it's drawn where that isn't as it stands: `as` one of its drawings. `next` are the ones it will be in on its
  // way. Herdr shows nothing for a drawing it still has to read, so each move has them read in its first step, where the animal stands as it did.
  where(address) {
    const walk = this.walks.get(address);
    if (walk) {
      const side = walk.to.left < walk.from.left ? "-left" : "",
        next = [`steps${side}`, `stands${side}`, "stands"];
      return {
        ...along(walk, this.land),
        as: !walk.i ? walk.from.as : walk.isDive ? next[0] : next[(walk.i + 1) % 2],
        next,
      };
    }
    const { left, up } = this.placeOf(address);
    if (this.trick?.address === address) {
      const { wears, i } = this.trick,
        next = [...drawingsOf(wears), "stands"],
        now = trickAt(wears, i);
      if (!now) return { left, up, next };
      const there = left + CELL * now.on;
      return { left: there, up: this.under(wears, up, there) + CELL * now.up, as: now.as, next };
    }
    return { left, up };
  }
  // Whether one is out on the bay now, and not in its own patch of water at the front.
  isAfloat(address) {
    const walk = this.walks.get(address),
      { left, up } = walk ? along(walk, this.land) : this.placeOf(address);
    return this.spots.some((spot) => spot.isSea && spot.left === left && spot.up === up);
  }
  // How high one is that stands `up` and goes to `left`: on the land there, or on the water.
  under(wears, up, left) {
    return AT_SEA.has(wears) ? up : Math.min(up, this.land(left));
  }
  // Every so often one of them goes somewhere or does its trick. `stays` are those who can't, `plain` a day when nobody does a trick. Says if one started.
  lives(now, { asleep, stays = [], plain = false }) {
    if (this.goes) return false;
    const next = () => (this.nextAt = now + OFTEN.walks + chance(++this.nth, 83) * OFTEN.more);
    const { due } = this;
    if (due && !plain && this.tricks(due)) {
      this.due = null;
      next();
      return true;
    }
    this.due = null;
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
    const { left, up } = this.placeOf(address),
      ends = left + CELL * farOf(wears),
      low = this.under(wears, up, ends);
    return (
      ends + BODY <= this.wide &&
      [...this.pets.keys()].every((other) => {
        const at = this.placeOf(other);
        return other === address || at.left + BODY <= left || at.left >= ends + BODY || Math.abs(at.up - low) >= CLEAR;
      })
    );
  }
  tricks(address) {
    const pet = this.pets.get(address);
    if (!pet || !this.canGo(pet) || !this.hasRoom(pet)) return false;
    this.trick = { address, wears: pet.wears, i: -1 };
    return true;
  }
  // How long till the next step, by whoever is quickest.
  get ms() {
    return Math.min(
      ...[...this.walks.values()].map(({ ms }) => ms),
      this.trick ? trickOf(this.trick.wears).ms : Infinity,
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
      const { wears } = this.trick;
      this.trick.late = (this.trick.late ?? 0) + ms;
      if (this.trick.late >= trickOf(wears).ms) {
        this.trick.late = 0;
        if (!trickAt(wears, ++this.trick.i)) this.trick = null;
      }
    }
    return ends;
  }
}
