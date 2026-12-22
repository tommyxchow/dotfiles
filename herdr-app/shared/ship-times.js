// How long something took to ship, and which part of that was slow, worked out in one place for the card in the
// sidebar, on Home and on Activity, and for the retro. activity.js finds the four times in the log and this says what
// they come to. Like it, this calls nothing of Herdr's.
//
// What shipped has `took`: { asked, started, ready, live }, each { at, by }, where `by` is how it's known (KNOWN). One
// that isn't known, or doesn't fit with the others, isn't there, and nothing is ever filled in for it.

import { clock, daysAgo, duration, longDay } from "./format.js";

const KNOWN = {
  ask: "You asked", typed: "First message", working: "Marked as started",
  close: "Said it was ready", push: "Pushed", merge: "Merged",
};
// The parts in between, by the two times each is from and to.
const PARTS = [
  { id: "start", from: "asked", to: "started", says: "waiting to start", wait: true },
  { id: "build", from: "started", to: "ready", says: "building" },
  { id: "land", from: "ready", to: "live", says: "waiting to go live", wait: true },
];
const ORDER = ["asked", "started", "ready", "live"];
// Under a minute is no length. A wait has a name from 10 minutes and a third of the whole on, when cutting it would show.
const LEAST = 60_000, WAIT = 10 * 60_000, SHARE = 1 / 3;

// The times that go forward, as `took`, or null when they don't come to a length: with no start or no end there's no total.
export function tookOf(times) {
  const { live } = times, before = ORDER.slice(0, 3).filter((name) => times[name]);
  if (!live) return null;
  // One that comes after a later step belongs to other work, so it's doubtful and left out.
  const kept = before.filter((name, i) => times[name].at <= live.at && before.slice(i + 1).every((later) => times[later].at > live.at || times[name].at <= times[later].at));
  const start = kept.find((name) => name !== "ready");
  return start && live.at - times[start].at >= LEAST ? Object.fromEntries([...kept, "live"].map((name) => [name, times[name]])) : null;
}
export const lengthOf = (took) => took.live.at - (took.asked ?? took.started).at;
// How long each part was, for those with both ends known.
export const partsOf = (took) => PARTS.filter(({ from, to }) => took[from] && took[to]).map((part) => ({ ...part, ms: took[part.to].at - took[part.from].at })).filter(({ ms }) => ms >= LEAST);

// "Live in 2h 10m, 1h 20m of it waiting to go live". Building is most of nearly everything, so naming it would say
// nothing: only the longer wait has a name, once it's long enough.
export function tookSays(took) {
  const all = lengthOf(took), [slow] = partsOf(took).filter(({ wait, ms }) => wait && ms >= WAIT && ms >= all * SHARE).sort((a, b) => b.ms - a.ms);
  return `Live in ${duration(all)}${slow ? `, ${duration(slow.ms)} of it ${slow.says}` : ""}`;
}
// Where each time is from, a line for each: "You asked at 5:28pm". One from another day than it went live says which.
export const tookFrom = (took) => ORDER.filter((name) => took[name]).map((name) => {
  const { at, by } = took[name];
  return `${KNOWN[by]}${[" ", " the day before "][daysAgo(at, took.live.at)] ?? ` on ${longDay(at)} `}at ${clock(at)}`;
}).join("\n");
