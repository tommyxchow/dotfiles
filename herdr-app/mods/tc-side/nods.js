// Since when an agent only waits, for its tests, CI or a command of its own, and so whether it sleeps. It has its dots, and says what it waits for, from
// the first moment, and stays awake and in its place under Working. After DOZES it's asleep everywhere, and under Waiting from that same moment, so
// nobody sleeps among those at work.
// It wakes the moment it works again or needs you. It's five minutes to that, as for one at rest, since a move is what you notice in a list: of 3551
// waits over three days half were over in 64 seconds, and with nine sessions going down after 30 seconds made 23 moves in 20 minutes, after 60
// seconds 17, and after five minutes 4 (2026-12-26).

import { DOZES } from "./shared/figure.js";
import { STARTS_MS } from "./calm-order.js";

export class Nods {
  // `all` is address -> { since, slept, off }: since when it waits, whether that has been long, and since when it does something else again.
  constructor(all = new Map()) {
    this.all = all;
    this.asked = new Set(); // Whom this look at all of them has come to.
  }
  // One look at all of them, by `work`. Those it didn't come to are left out, since one that closed while it waited, or whose terminal goes on as a
  // shell, never gets any further, and the list would be drawn for it over and over. While Herdr `loads` not all are there yet.
  round(work, loads = false) {
    this.asked.clear();
    const got = work();
    if (!loads) for (const address of this.all.keys()) if (!this.asked.has(address)) this.all.delete(address);
    return got;
  }
  // The one at `address` as it is at this look, by whether it only `waits`. `from` is since when, where that's known. One that did something else for only
  // a moment goes on where it was, or each word it says while its tests run would take it up and down again.
  look(address, waits, from, now = Date.now()) {
    this.asked.add(address);
    let its = this.all.get(address);
    if (its?.off && now - its.off >= STARTS_MS) {
      this.all.delete(address);
      its = undefined;
    }
    if (!waits) {
      if (its) its.off ??= now;
      return;
    }
    if (!its) this.all.set(address, (its = { since: Math.min(from ?? now, now), slept: false }));
    delete its.off;
    its.slept ||= now - its.since >= DOZES;
  }
  sleeps(address) {
    const its = this.all.get(address);
    return Boolean(its?.slept && !its.off);
  }
  // Since when it waits, or null where nobody knows.
  since(address) {
    return this.all.get(address)?.since || null;
  }
  // When the next one falls asleep, or null.
  get due() {
    const next = [...this.all.values()].filter(({ slept, off }) => !slept && !off).map(({ since }) => since + DOZES);
    return next.length ? Math.min(...next) : null;
  }
}
