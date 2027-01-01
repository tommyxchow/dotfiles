// Who's who: every agent is one of these animals for as long as it exists, whatever program or model it runs. The sidebar says who is who
// (tc-side/agents.js), animals.js draws it and who.js has its name. No Herdr imports, so Node can test it.
//
// To change it: an animal is its name in CREW, and its drawings are in tc-docs (animals.js). None is red or amber: those say how an agent is doing.
//
// A name is an animal everyone knows, easy to say and type as one word, and no two sound or look alike. It's no person's, and no model's or program's
// that's used around here. Cat is the one that's a command too, which Tommy picked: a name only ever goes into a shell after `tc.character=`, never
// as a word of its own. `was` is what it was called and wore until 12/25, so a session that ran then moves to the new one.

import { hash } from "./markdown.js";

// The common ones first, by how well loved they are: the wild ones as "The twenty most charismatic species" ranks them (PLOS One, 2018), with the
// everyday ones added, and four as famous that stand for a place: the bald eagle of the United States, the kangaroo of Australia, the snow monkey of Japan and
// the sea turtle of the warm seas. Leopard and cheetah are on that list too and left out, since this small they're the tiger and the cat again.
export const COMMON = 19;
export const CREW = [
  { name: "Tiger", was: ["bramble", "bandana"] },
  { name: "Lion", was: ["clover", "flower"] },
  { name: "Elephant", was: ["egret", "ruff"] },
  { name: "Giraffe", was: ["glasses"] },
  { name: "Panda", was: [] },
  { name: "Bear", was: [] },
  { name: "Wolf", was: ["heron", "scarf"] },
  { name: "Gorilla", was: [] },
  { name: "Dog", was: ["warbler", "headphones"] },
  { name: "Cat", was: ["lizard", "shades"] },
  { name: "Dolphin", was: [] },
  { name: "Whale", was: [] },
  { name: "Zebra", was: ["nutmeg", "sweater"] },
  { name: "Horse", was: [] },
  { name: "Rhino", was: ["urchin", "spikes"] },
  { name: "Eagle", was: [] },
  { name: "Kangaroo", was: [] },
  { name: "Monkey", was: [] },
  { name: "Turtle", was: [] },
  // The rare guests.
  { name: "Fox", was: ["fennel", "cape"] },
  { name: "Koala", was: [] },
  { name: "Penguin", was: ["parsnip", "bowtie"] },
  { name: "Seal", was: ["osprey", "goggles"] },
  { name: "Raccoon", was: ["magpie", "mask"] },
  { name: "Capybara", was: ["dandelion", "puff"] },
  { name: "Octopus", was: ["kumquat", "patch"] },
  { name: "Narwhal", was: ["quail", "plume"] },
];
const RARELY = 8, // One new agent in so many is a rare guest,
  AGAIN = 4; // and none is one of the last so many that left, while there's another.
// Each by its animal in small letters, as an agent's `animal` and its label have it.
export const THINGS = CREW.map(({ name }) => name.toLowerCase());
// A dog and a cat come in a few coats, and each keeps its own for life: it's worked out from the agent's address, so nothing is written down, and one from
// before there were any has one too. The usual one comes first and about half the time. An agent's `animal` names its drawings, so it's "collie" there, while
// what's written down and its label say "dog". `says` is for its card, and everywhere else it's Dog or Cat. One that `rests` is drawn and kept, and no agent
// has it: every dog is the golden, and taking those two words out brings the other two back.
export const COATS = {
  dog: [
    { look: "dog", says: "Golden retriever" },
    { look: "eskimo", says: "American Eskimo", rests: true },
    { look: "collie", says: "Border collie", rests: true },
  ],
  cat: [
    { look: "cat", says: "Orange cat" },
    { look: "blackcat", says: "Black cat" },
    { look: "whitecat", says: "White cat" },
  ],
};
// Every animal in each of its coats, by the name of its drawings.
export const LOOKS = THINGS.flatMap((thing) => COATS[thing]?.map(({ look }) => look) ?? [thing]);
const ANIMAL_OF = new Map(
  THINGS.flatMap((thing) => (COATS[thing] ?? [{ look: thing }]).map(({ look }) => [look, thing])),
);
export const isAnimal = (look) => ANIMAL_OF.has(look);
export const animalOf = (look) => ANIMAL_OF.get(look) ?? null;
// A `table` by animal, or by animal and drawing as "cat-looks", with a line for each coat too: its own where it has one, or else the animal's.
export const inCoats = (table) => ({
  ...Object.fromEntries(
    Object.entries(table).flatMap(([key, its]) => {
      const [thing, ...rest] = key.split("-");
      return (COATS[thing] ?? []).map(({ look }) => [[look, ...rest].join("-"), its]);
    }),
  ),
  ...table,
});
// The coat the agent at `address` has as `thing`, or that thing itself where it has none.
export function coatOf(thing, address) {
  const coats = COATS[thing]?.filter(({ rests }) => !rests);
  if (!coats) return thing ?? null;
  if (coats.length === 1) return coats[0].look;
  const roll = parseInt(hash(`coat ${address}`), 36);
  return (roll % 2 ? coats[0] : coats[1 + (Math.floor(roll / 2) % (coats.length - 1))]).look;
}
// HQ is none of them, so what it is stays out of that list: the dragon of the Chinese zodiac, long and
// without wings.
export const HQ_ANIMAL = "dragon";
// Whether one is in the air for as long as it's like this, on the hills and on Home's land: HQ's dragon always, and the eagle as long as it works.
export const isFlying = ({ animal, state = null, hq = false }) =>
  hq || animal === HQ_ANIMAL || (animal === "eagle" && state === "working");
export const isDrawn = (thing) => isAnimal(thing) || thing === HQ_ANIMAL;

// Its character is on its terminal too, as this label with the name in small letters, so `hc ls --label tc.character=wolf` finds it, and it
// has the same one after Herdr starts again.
export const LABEL = "tc.character";
export const characterOf = (look) => CREW[THINGS.indexOf(animalOf(look))]?.name ?? null;
// The same with its coat, "Border collie", where it has one.
export const breedOf = (look) => COATS[animalOf(look)]?.find((coat) => coat.look === look).says ?? characterOf(look);
export const labelOf = (thing) => (isAnimal(thing) ? thing : null);
export const thingOf = (label) =>
  THINGS[CREW.findIndex(({ was }, i) => [THINGS[i], ...was].includes(label?.toLowerCase()))] ?? null;

// { address: thing }, by who came last. Those that are gone stay in it for a while, so one that's only missing for a moment has its own again.
export const WHICH_ANIMAL = "tc.side.animals";
// Where that was until 2026-12-31, when each still wore something instead. The sidebar moves it over (nameAll in tc-side/agents.js). This can go in
// March 2027, with its uses.
export const WAS_WORN = "tc.side.worn";
const KEPT = 60;

// Who is who now, from `was`. No two here are ever the same one: past the last character an agent has none, till one is free. Which one is new is by
// chance and not by its name, but the same chance for whoever asks before it's written down: by its address and when it started. `agents` are
// { address, born }, and `label` its character where its terminal says one, which counts for more than `was`.
export function animalsFor(agents, was = {}) {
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
    lately = gone.slice(-AGAIN).map((address) => thingOf(was[address]));
  for (const { address, born } of older) {
    if (now.has(address)) continue;
    const roll = parseInt(hash(`${address} ${born ?? 0}`), 36),
      [common, rare] = [THINGS.slice(0, COMMON), THINGS.slice(COMMON)].map((some) =>
        some.filter((thing) => !taken.has(thing)),
      ),
      [some, others] = roll % RARELY ? [common, rare] : [rare, common],
      free = some.length ? some : others,
      fresh = free.filter((thing) => !lately.includes(thing)),
      from = fresh.length ? fresh : free;
    if (from.length) has(address, from[Math.floor(roll / RARELY) % from.length]);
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
