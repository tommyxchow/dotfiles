// Who's who: every agent is one of these animals for as long as it exists, whatever program or model it runs. The sidebar says who is who
// (tc-side/agents.js), animals.js draws it and who.js has its name. No Herdr imports, so Node can test it.
//
// To change it: an animal is its name in CREW, and its drawings are in tc-docs (animals.js). None is red or amber: those say how an agent is doing.
//
// A name is an animal everyone knows, easy to say and type as one word, and no two sound or look alike. It's no person's, and no model's or program's
// that's used around here. Cat is the one that's a command too, which Tommy picked: a name only ever goes into a shell after `tc.character=`, never
// as a word of its own. `was` is what it was called and wore until 12/25, so a session that ran then moves to the new one.

import { hash } from "./markdown.js";

// The first eight are the ones that keep coming back. The rest only come when all of those are here at once.
export const CREW = [
  { name: "Giraffe", was: ["turtle", "glasses"] },
  { name: "Cat", was: ["lizard", "shades"] },
  { name: "Dog", was: ["warbler", "headphones"] },
  { name: "Wolf", was: ["heron", "scarf"] },
  { name: "Tiger", was: ["bramble", "bandana"] },
  { name: "Rhino", was: ["urchin", "spikes"] },
  { name: "Seal", was: ["osprey", "goggles"] },
  { name: "Lion", was: ["clover", "flower"] },
  { name: "Raccoon", was: ["magpie", "mask"] },
  { name: "Capybara", was: ["dandelion", "puff"] },
  { name: "Elephant", was: ["egret", "ruff"] },
  { name: "Zebra", was: ["nutmeg", "sweater"] },
  { name: "Penguin", was: ["parsnip", "bowtie"] },
  { name: "Octopus", was: ["kumquat", "patch"] },
  { name: "Fox", was: ["fennel", "cape"] },
  { name: "Narwhal", was: ["quail", "plume"] },
];
export const REGULARS = 8;
// Each by its animal in small letters, as an agent's `wears` and its label have it.
export const THINGS = CREW.map(({ name }) => name.toLowerCase());
export const isAnimal = (thing) => THINGS.includes(thing);
// HQ is none of them, so what it wears is no character's and stays out of that list: a captain's cap, since it's the one in charge. Its big
// drawing is on a square of 36, the only size HQ stands at.
export const HQ_WEARS = "cap";

// Its character is on its terminal too, as this label with the name in small letters, so `hc ls --label tc.character=wolf` finds it, and it
// has the same one after Herdr starts again.
export const LABEL = "tc.character";
export const characterOf = (thing) => CREW[THINGS.indexOf(thing)]?.name ?? null;
export const labelOf = (thing) => (isAnimal(thing) ? thing : null);
export const thingOf = (label) =>
  THINGS[CREW.findIndex(({ was }, i) => [THINGS[i], ...was].includes(label?.toLowerCase()))] ?? null;

// { address: thing }, by who came last. Those that are gone stay in it for a while, so one that's only missing for a moment has its own again.
export const WORN = "tc.side.worn";
const KEPT = 60;

// Who is who now, from `was`. No two here are ever the same one: past the last character an agent has none, till one is free. A new one is the regular
// its name gives it, or where that's taken or was here lately, the next that wasn't, and then the one that's been gone the longest. `agents`
// are { address, name, born }, and `label` its character where its terminal says one, which counts for more than `was`.
export function wornBy(agents, was = {}) {
  const older = [...agents].sort((a, b) => (a.born ?? 0) - (b.born ?? 0) || (a.address < b.address ? -1 : 1)),
    here = new Set(agents.map(({ address }) => address)),
    now = new Map(),
    taken = new Set();
  const has = (address, thing) => {
    if (now.has(address) || !isAnimal(thing) || taken.has(thing)) return;
    now.set(address, thing);
    taken.add(thing);
  };
  for (const { address, label } of older) has(address, thingOf(label));
  for (const { address } of older) has(address, thingOf(was[address]));
  const gone = Object.keys(was).filter((address) => !here.has(address)),
    lately = gone.map((address) => thingOf(was[address]));
  for (const { address, name } of older) {
    if (now.has(address)) continue;
    const from = parseInt(hash(name ?? address), 36),
      free = [THINGS.slice(0, REGULARS), THINGS.slice(REGULARS)]
        .map((some) => some.map((_one, i) => some[(from + i) % some.length]).filter((thing) => !taken.has(thing)))
        .find((some) => some.length);
    if (free) has(address, free.toSorted((a, b) => lately.lastIndexOf(a) - lately.lastIndexOf(b))[0]);
  }
  if (
    now.size === Object.keys(was).length - gone.length &&
    [...now].every(([address, thing]) => was[address] === thing)
  )
    return was;
  const kept = gone.slice(Math.max(0, gone.length + now.size - KEPT)).map((address) => [address, was[address]]),
    stays = [...now].filter(([address]) => address in was),
    came = [...now].filter(([address]) => !(address in was));
  return Object.fromEntries([...kept, ...stays, ...came]);
}
