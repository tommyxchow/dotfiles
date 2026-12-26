// Who's who: every agent is one of these characters for as long as it exists, with a name of its own and the one thing that one always wears, so
// the one with the scarf is always Wolf. The sidebar says who is who (tc-side/agents.js), figure.js draws it and who.js has its name.
// No Herdr imports, so Node can test it.
//
// To change it: a character is its name and its thing in CREW, and a drawing of that in tc-docs, like claude-wears-scarf.svg, on the square the
// standing Claude is drawn on. OpenCode wears the same one moved (figure.js), or its own where it sits on the face. It has to read at that size with a hat and a
// tool, which leave its left side free. None is red or amber: those say how an agent is doing. A name is an animal everyone
// knows, easy to say and type as one word, and no two sound or look alike. It's no person's, and no model's or program's that's used around here.
// Cat is the one that's a command too, which Tommy picked: a name only ever goes into a shell after `tc.character=`, never as a word of its own.
// `was` is the name its thing had until 12/25, so a session that ran then moves to the new one.

import { hash } from "./markdown.js";

// The first eight are the ones that keep coming back. The rest only come when all of those are here at once.
export const CREW = [
  { name: "Giraffe", thing: "glasses", was: "Turtle" },
  { name: "Cat", thing: "shades", was: "Lizard" },
  { name: "Dog", thing: "headphones", was: "Warbler" },
  { name: "Wolf", thing: "scarf", was: "Heron" },
  { name: "Tiger", thing: "bandana", was: "Bramble" },
  { name: "Rhino", thing: "spikes", was: "Urchin" },
  { name: "Seal", thing: "goggles", was: "Osprey" },
  { name: "Lion", thing: "flower", was: "Clover" },
  { name: "Raccoon", thing: "mask", was: "Magpie" },
  { name: "Capybara", thing: "puff", was: "Dandelion" },
  { name: "Elephant", thing: "ruff", was: "Egret" },
  { name: "Zebra", thing: "sweater", was: "Nutmeg" },
  { name: "Penguin", thing: "bowtie", was: "Parsnip" },
  { name: "Octopus", thing: "patch", was: "Kumquat" },
  { name: "Fox", thing: "cape", was: "Fennel" },
  { name: "Narwhal", thing: "plume", was: "Quail" },
];
export const REGULARS = 8;
export const THINGS = CREW.map(({ thing }) => thing);
// HQ is none of them, so what it wears is no character's and stays out of that list: a captain's cap, since it's the one in charge. Its big
// drawing is on a square of 36, the only size HQ stands at.
export const HQ_WEARS = "cap";

// Its character is on its terminal too, as this label with the name in small letters, so `hc ls --label tc.character=wolf` finds it, and it
// has the same one after Herdr starts again.
export const LABEL = "tc.character";
export const characterOf = (thing) => CREW.find((one) => one.thing === thing)?.name ?? null;
export const labelOf = (thing) => characterOf(thing)?.toLowerCase() ?? null;
export const thingOf = (label) =>
  CREW.find(({ name, was }) => [name, was].some((one) => one.toLowerCase() === label?.toLowerCase()))?.thing ?? null;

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
    if (now.has(address) || !THINGS.includes(thing) || taken.has(thing)) return;
    now.set(address, thing);
    taken.add(thing);
  };
  for (const { address, label } of older) has(address, thingOf(label));
  for (const { address } of older) has(address, was[address]);
  const gone = Object.keys(was).filter((address) => !here.has(address)),
    lately = gone.map((address) => was[address]);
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
