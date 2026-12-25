// The one thing each agent wears, so you can tell them apart by more than their names: glasses, a scarf and so on. It goes by its name, and
// it keeps it for as long as it exists. The sidebar says who wears what (tc-side/main.js), and characters.js in tc-docs draws it.
// No Herdr imports, so Node can test it.
//
// To change it: a thing is its name here and a drawing in tc-docs for each character that wears one, like claude-wears-scarf.svg, on
// the square its standing one is drawn on. It has to read at that size with a hat and a tool, which leave its left side free. And none in
// red or amber: those say how an agent is doing.

import { hash } from "./markdown.js";

export const THINGS = ["glasses", "shades", "headphones", "scarf", "bandana", "mask", "goggles", "flower"];
// { address: thing }, by who came last. Those that are gone stay in it for a while, so one that's only missing for a moment has its own again.
export const WORN = "tc.side.worn";
const KEPT = 60;

// Who wears what now, from `was`. A new one has the thing its name gives it, or where another has that on, the next that the fewest wear, so
// no two are alike until all are taken. One that comes back keeps its own, though a new one may have it on by then. `agents` are { address, name, born }.
export function wornBy(agents, was = {}) {
  const next = { ...was },
    times = new Map(THINGS.map((thing) => [thing, 0])),
    count = (thing) => times.set(thing, times.get(thing) + 1),
    has = ({ address }) => THINGS.includes(was[address]);
  for (const agent of agents) if (has(agent)) count(was[agent.address]);
  const come = agents
    .filter((agent) => !has(agent))
    .sort((a, b) => (a.born ?? 0) - (b.born ?? 0) || (a.address < b.address ? -1 : 1));
  for (const { address, name } of come) {
    const from = parseInt(hash(name ?? address), 36) % THINGS.length,
      inTurn = [...THINGS.slice(from), ...THINGS.slice(0, from)],
      least = Math.min(...times.values()),
      thing = inTurn.find((one) => times.get(one) === least);
    count(thing);
    delete next[address]; // So it goes last.
    next[address] = thing;
  }
  if (!come.length) return was;
  const here = new Set(agents.map(({ address }) => address)),
    gone = Object.keys(next).filter((address) => !here.has(address));
  for (const address of gone.slice(0, Math.max(0, Object.keys(next).length - KEPT))) delete next[address];
  return next;
}
