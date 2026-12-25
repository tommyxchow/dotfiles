// Whether an agent that says it's working gets anywhere, as tmux's monitor-silence does for a pane. A spinner and a clock move on
// by themselves, so its screen says nothing: what counts is a new message, another step, and how full its context is, which grows
// with everything it reads or is told, a finished command included.

import { duration } from "./shared/format.js";
import { isHelped, waitingOnly } from "./shared/waiting.js";

// In 258 sessions of 12/20 to 12/24 a single step took over 5 minutes some 12 to 43 times a day, mostly tests and reviews, and over
// this long about once. So a long test run stays unremarked, and one that hangs shows.
export const QUIET_MS = 20 * 60_000;

// What an agent has done so far, or null for one that doesn't say, which is then never called quiet.
/** @param {{ turn?: number, report?: string | { msg: string }, labels?: Record<string, string> }} agent */
const doneBy = ({ turn, report, labels = {} }) => {
  const context = labels.ctx ?? labels.ctxhigh,
    says = typeof report === "string" ? report : report?.msg;
  return context ? JSON.stringify([turn, says ?? "", context, labels["tc.step"] ?? ""]) : null;
};

export class Progress {
  // Kept over a reload of the panel, or each install would start the count again.
  constructor(known = (globalThis.tcProgress ??= new Map())) {
    this.known = known;
    this.said = "";
  }
  // One look at them all. Says whether another one is quiet now, or one no longer. Its minutes go along with the draw each half minute (agents.js).
  look(terminals, now = Date.now()) {
    const { known } = this,
      here = new Set();
    for (const k of terminals) {
      // While a subagent works inside it, its own words stand still.
      const done = k.status === "working" && !waitingOnly(k) && !isHelped(k) ? doneBy(k) : null;
      if (!done) continue;
      here.add(k.address);
      if (known.get(k.address)?.done !== done) known.set(k.address, { done, at: now });
    }
    for (const address of [...known.keys()]) if (!here.has(address)) known.delete(address);
    const said = [...known.keys()].filter((address) => this.says(address, now)).join("|"),
      changed = said !== this.said;
    this.said = said;
    return changed;
  }
  // "Quiet 22m", or "" for one that gets on.
  says(address, now = Date.now()) {
    const { at } = this.known.get(address) ?? {};
    return at && now - at >= QUIET_MS ? `Quiet ${duration(now - at)}` : "";
  }
}
