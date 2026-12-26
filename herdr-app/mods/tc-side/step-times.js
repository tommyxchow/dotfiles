// Which step each agent is at, since when, for how long, and how long that step usually takes, for the card that opens on it: "Review since
// 7:40am, at work for 6m, usually 10 to 30m". Its row has only the step's mark, so the card is where these are. Only the time it was at work counts, so a wait for you or for a review on GitHub isn't in it, and its
// card's head says that one. There's no guess at when the whole job ends: tried on 38 past jobs from halfway through each, a range
// learned from the ones before it was right for 5 of 19.

import { STEPS } from "./shared/steps.js";
import { clock, day, duration } from "./shared/format.js";

// How many minutes the last ones took, from the sessions of 12/21 to 12/23, oldest first. Each new one takes the oldest's place.
// Too few were ever at the other steps to say what's usual there yet.
const PAST = {
  build: [
    22, 7, 28, 18, 17, 23, 4, 6, 27, 3, 13, 21, 9, 8, 34, 21, 5, 12, 41, 10, 17, 19, 3, 17, 8, 15, 12, 48, 9, 22, 9, 11,
    2, 21, 13, 29, 7, 67, 6, 3,
  ],
  review: [
    16, 38, 4, 18, 13, 8, 17, 32, 30, 7, 70, 64, 50, 16, 23, 27, 76, 10, 38, 8, 88, 38, 8, 3, 16, 7, 17, 22, 8, 8, 12,
    7, 9, 5, 17, 50, 6, 8, 10, 4,
  ],
};
const KEPT = 40,
  LEAST = 8,
  MINUTE = 60_000;
// Not the last one: it's only at that while it waits to be merged, which its state says.
const NAME = new Map(STEPS.slice(0, -1).map(({ id, name }) => [id, name]));
// Kept for the next copy of the sidebar, with more agents than run in a day.
const TIMES = "step.times",
  AGENTS_MOST = 100;
// Looked at every few seconds, so a longer gap is a computer asleep or Herdr closed, and what went on then isn't known.
export const EVERY_MS = 5000;
const GAP = MINUTE;
// At work longer than this with nobody able to tell its step, it could have finished one job and be on the next. Git takes up to a
// minute to answer after a reload, so less would lose the time each time.
const UNSEEN = 5 * MINUTE;

// The one `share` of the way through some numbers in order.
function at(all, share) {
  const sorted = [...all].sort((a, b) => a - b),
    place = (sorted.length - 1) * share,
    low = Math.floor(place);
  return sorted[low] + (sorted[Math.ceil(place)] - sorted[low]) * (place - low);
}
// The middle half of the past ones to the nearest five minutes, as { low, high } in minutes, or null with too few to say.
export function usualOf(past = []) {
  if (past.length < LEAST) return null;
  const [low, high] = [0.25, 0.75].map((share) => Math.round(at(past, share) / 5) * 5);
  return { low, high: Math.max(high, low + 5) };
}

// Since when, the clock for half a day, past midnight too, and then the day.
const CLOCK_MS = 12 * 60 * MINUTE;
const from = (at, now) => (now - at < CLOCK_MS ? clock(at) : day(at, { now, within: true }));
// The step, since when (`began`) and how long it's been, in words, next to what's usual. `ms` is left out for one that's at rest, and under a minute.
// Null with neither known.
export function howLong(step, ms, past, began = null, now = Date.now()) {
  if (!NAME.has(step)) return null;
  const since = began && `${NAME.get(step)} since ${from(began, now)}`;
  if (ms === null || ms < MINUTE) return since;
  const usual = usualOf(past),
    so = since ? `${since}, at work for ${duration(ms)}` : `${NAME.get(step)} for ${duration(ms)}`;
  if (!usual) return so;
  const { low, high } = usual,
    most = duration(high * MINUTE);
  if (ms >= (high + 1) * MINUTE) return `${so}, longer than usual`;
  return `${so}, usually ${!low ? `up to ${most}` : high < 60 ? `${low} to ${most}` : `${duration(low * MINUTE)} to ${most}`}`;
}

const stepOf = (id) => (id === null ? STEPS.length : STEPS.findIndex((step) => step.id === id));
const listIn = (value) => (Array.isArray(value) ? value : []);

export class StepTimes {
  constructor(persist) {
    this.persist = persist;
    this.seen = 0;
    this.past = { ...PAST };
    let kept = null;
    try {
      kept = JSON.parse(localStorage.getItem(TIMES));
    } catch {}
    this.on = new Map(listIn(kept?.on).filter((one) => typeof one?.[0] === "string" && typeof one[1]?.at === "number"));
    for (const step of NAME.keys())
      if (Array.isArray(kept?.past?.[step])) this.past[step] = kept.past[step].filter(Number.isFinite);
  }

  // `agents` are { address, step, said, sure, busy, born }. `step` is null once the work is live and "" before it has one. It counts
  // when it's `sure`, or when it's what the session's own label says (`said`). Otherwise the agent stays at the step it was at, and
  // whether it's at work is still known. Each one here is { step, ms, from, known, blind, at }: how long it was at work on its step,
  // since when it is now, when it came to that step (`began`), whether that was seen, whether it could have moved on unseen, how long it's been at work like that
  // (`unseen`), and when it was last looked at.
  look(agents, now = Date.now()) {
    const watching = now - this.seen <= GAP;
    let changed = false;
    this.seen = now;
    for (const { address, step, said, sure, busy, born } of agents) {
      const was = this.on.get(address),
        gone = Boolean(was) && now - was.at > GAP,
        from = busy ? now : null;
      // One with a step doesn't go back to having none: what says so is unknown for now.
      const seen = Boolean(sure) && !(step === "" && was?.step),
        next = seen || (said && said === step) ? step : (was?.step ?? "");
      let one;
      // One that turns up while the others are watched has just started, unless it's another computer that connected.
      if (!was)
        one = {
          step: next,
          ms: 0,
          from,
          began: now,
          known: now - born < GAP || (watching && !address.includes("/")),
          blind: !seen,
        };
      else if (next !== was.step) {
        const saw = !gone && ((seen && !was.blind) || (next === said && stepOf(next) > stepOf(was.step)));
        if (saw && was.known) this.add(was.step, this.spent(was, now));
        one = { step: next, ms: 0, from, began: now, known: saw && (was.step !== "" || was.known), blind: !seen };
      } else if (gone) one = { step: next, ms: 0, from, known: false, blind: !seen };
      else one = { ...was, ...(busy !== (was.from != null) && { ms: this.spent(was, now), from }), blind: !seen };
      one.unseen =
        seen || !was || one.step !== was.step ? 0 : (was.unseen ?? 0) + (busy && next !== said ? now - was.at : 0);
      if (one.unseen > UNSEEN) one.known = false;
      changed ||=
        !was || one.step !== was.step || one.known !== was.known || one.from !== was.from || one.blind !== was.blind;
      this.on.delete(address); // Last, so the oldest go first.
      this.on.set(address, { ...one, at: now });
    }
    // When each was last looked at is kept too, though only once a while, since it's what tells a gap from a reload.
    if (this.persist && (changed || now - (this.savedAt ?? 0) > GAP / 2)) {
      this.savedAt = now;
      localStorage.setItem(TIMES, JSON.stringify({ on: [...this.on].slice(-AGENTS_MOST), past: this.past }));
    }
  }
  spent({ ms, from }, now) {
    return ms + (from == null ? 0 : now - from);
  }
  // Under a minute is a step passed by, like one named late, and says nothing of how long it takes.
  add(step, ms) {
    if (NAME.has(step) && ms >= MINUTE)
      this.past = { ...this.past, [step]: [...(this.past[step] ?? []), Math.round(ms / MINUTE)].slice(-KEPT) };
  }

  // When it came to `step`, or null where nobody saw that.
  began(address, step) {
    const its = this.on.get(address);
    return its?.known && step && its.step === step ? (its.began ?? null) : null;
  }
  // `rests` is one whose turn is over, whose time at work is no news.
  says(address, step, now = Date.now(), rests = false) {
    const its = this.on.get(address);
    return its?.known && step && its.step === step
      ? howLong(step, rests ? null : this.spent(its, now), this.past[step], its.began, now)
      : null;
  }
}
