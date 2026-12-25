// The pull requests that wait for your review, from every GitHub you're signed in to, whether or not an agent is in their
// repo (reviews.mjs asks). sections.js lists them over your own work and Home does the same (shared/home-data.js). With
// none waiting there's nothing to see anywhere. While GitHub gives no answer, what it said last stays.

import { appHome, exec, window } from "herdr";
import { hueName } from "./work.js";
import { stateOf } from "./pipeline.js";
import { warn } from "./tc.js";
import { clock, day, daysAgo } from "./shared/format.js";
import { waitSays } from "./shared/review-card.js";
import { bare } from "./shared/titles.js";
import { asksFor } from "./shared/stalls.js";

// Two minutes: someone who asks for a review waits for hours, and one question to each server is all it takes.
const EVERY_MS = 2 * 60_000;
// How often it checks whether that's due, so a computer that slept asks soon after it wakes.
const TICK_MS = 5000;
// Past the script's own limit on a server, twice, since stopping it would stop a gh that may be renewing your sign-in.
const LOOK_MS = 9 * 60_000;
// A change waits while the pointer is on the rows, so none moves under a press, but not for one left lying there.
const HOLD_MS = 30_000;
// From this old on, the heading says when GitHub last answered. A few misses in a row are only a bad connection.
const OLD_MS = 15 * 60_000;
const KEPT = "reviews";

const ciOf = (state) =>
  state ? { icon: stateOf(state).icon, hue: hueName({ state }), says: stateOf(state).says } : null;

export class Reviews {
  // `isHeld` is whether the pointer is on the rows.
  constructor(cx, persist, isHeld = () => false) {
    this.isHeld = isHeld;
    // Kept, so a new copy of the sidebar draws them on its first frame and doesn't ask again at once.
    try {
      this.found = JSON.parse(localStorage.getItem(KEPT)) ?? {};
    } catch {
      this.found = {};
    }
    if (!persist) return;
    // Signed in to nothing last time, so it's worth asking at once.
    if (!Object.keys(this.found.hosts ?? {}).length) this.found.asked = 0;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    this.tick(cx);
  }

  // Those that ask for you by name first, since a team's can be anyone's, and in each the one that has waited longest.
  get rows() {
    if (this.drawnFrom === this.found) return this.drawn;
    const all = Object.values(this.found.hosts ?? {})
      .flatMap(({ reviews }) => reviews)
      .sort((a, b) => Number(b.mine) - Number(a.mine) || a.asked - b.asked);
    this.drawnFrom = this.found;
    return (this.drawn = all.map((one) => ({
      ...one,
      id: `review-${one.url}`,
      name: bare(one.title),
      ci: ciOf(one.ci),
    })));
  }

  // What the heading has no room for, which is mostly nothing.
  tip(now = Date.now()) {
    const hosts = Object.values(this.found.hosts ?? {}),
      total = hosts.reduce((sum, host) => sum + host.total, 0),
      oldest = Math.min(...hosts.map((host) => host.at));
    const since = daysAgo(oldest, now) > 0 ? day(oldest, { now, time: true, within: true }) : `at ${clock(oldest)}`;
    return [
      total > this.rows.length && `Showing ${this.rows.length} of ${total}.`,
      now - oldest > OLD_MS && `GitHub last answered ${since}.`,
    ]
      .filter(Boolean)
      .join(" ");
  }

  tick(cx, now = Date.now()) {
    if (this.next && (!this.isHeld() || now - this.next.at > HOLD_MS)) this.take(cx);
    // How long each has waited moves on by itself.
    const ages = this.rows.map((row) => waitSays(row, now)).join();
    if (ages !== this.ages) {
      if (this.ages !== undefined) asksFor("how long a review has waited", cx);
      this.ages = ages;
    }
    // One further off than any wait is a changed clock.
    const waited = now - (this.found.asked ?? 0);
    if (this.asking || !window()?.visible || (waited >= 0 && waited < EVERY_MS)) return;
    this.asking = true;
    this.keep({ ...this.found, asked: now });
    cx.spawn(async (cx) => {
      try {
        const said = await this.look();
        if (!said) return;
        for (const { error } of Object.values(said)) if (error) warn("reviews", error);
        // A server you signed out of isn't in the answer, and goes. One that couldn't be asked keeps what it said last.
        const hosts = Object.fromEntries(
          Object.entries(said)
            .map(([host, it]) => [host, it.error ? this.found.hosts?.[host] : { at: Date.now(), ...it }])
            .filter(([, it]) => it),
        );
        this.next = { at: Date.now(), hosts };
        if (!this.isHeld()) this.take(cx);
      } finally {
        this.asking = false;
      }
    });
  }

  // Draws again only when a row did change, and not for each answer that says the same.
  take(cx) {
    const { hosts } = this.next,
      listed = (all) => JSON.stringify(Object.values(all ?? {}).map(({ total, reviews }) => [total, reviews])),
      same = listed(hosts) === listed(this.found.hosts);
    this.next = null;
    this.keep({ ...this.found, hosts });
    if (!same) cx.notify();
  }
  keep(found) {
    this.found = found;
    localStorage.setItem(KEPT, JSON.stringify(found));
  }

  async look() {
    const r = await exec("node", [`${appHome()}/mods/tc-side/reviews.mjs`], { timeout: LOOK_MS }).catch((err) =>
      warn("node reviews.mjs", err),
    );
    if (!r) return null;
    if (r.code !== 0) return warn("reviews.mjs", r.stderr.trim().split("\n")[0]);
    try {
      return JSON.parse(r.stdout).hosts;
    } catch (err) {
      return warn("reviews.mjs output", err);
    }
  }
}
