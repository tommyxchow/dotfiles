// One read of every GitHub for To review and Your PRs. While a server can't answer, its last rows stay.

import { window } from "herdr";
import { hueName } from "./work.js";
import { stateOf } from "./pipeline.js";
import { warn } from "./tc.js";
import { clock, day, daysAgo } from "./shared/format.js";
import { bare } from "./shared/titles.js";
import { helper } from "./shared/where.js";
import { SIGNED_OUT, dismissedAt } from "./shared/review-card.js";

// Two minutes: someone who asks for a review waits for hours, and one question to each server is all it takes.
const EVERY_MS = 2 * 60_000;
// How often it checks whether that's due, so a computer that slept asks soon after it wakes.
const TICK_MS = 5000;
// Past the script's own limit on a server, twice, since stopping it would stop a gh that may be renewing your sign-in.
const LOOK_MS = 9 * 60_000;
// A change waits while the pointer is on the rows, so none moves under a press, but not for one left lying there.
const HOLD_MS = 30_000;
// Give a brief outage time to clear, even for a server that has never answered.
const OLD_MS = 15 * 60_000;
const KEPT = "reviews";
const SIGN_IN = "Sign in with gh for reviews and PRs";
const UNAVAILABLE = "Couldn't refresh reviews and PRs";
const lastSignOut = (gone = {}) => Math.max(0, ...Object.values(gone));

// Only one line for both lists, even if several servers failed. Keep server names and raw errors out of the UI.
function noticeOf(said) {
  const answers = Object.values(said);
  if (
    !answers.length ||
    answers.some(({ error }) => /HTTP 401|bad credentials|gh auth login|not logged in|sign in/i.test(error))
  )
    return SIGN_IN;
  if (answers.some(({ more }) => more)) return "Only the latest 100 PRs per server";
  return null;
}

function refreshNotice(notice, missingSince, now) {
  return notice !== SIGN_IN && missingSince != null && now - missingSince >= OLD_MS ? UNAVAILABLE : notice;
}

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
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    this.tick(cx);
  }

  get own() {
    return Object.values(this.found.hosts ?? {}).flatMap(({ own }) => own ?? []);
  }

  get signOut() {
    return lastSignOut(this.found.gone);
  }

  get notice() {
    if (this.signOut && this.found.notice !== SIGN_IN && this.signOut > dismissedAt()) return SIGNED_OUT;
    return this.found.notice ?? null;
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
      !this.notice && this.found.missingSince == null && now - oldest > OLD_MS && `GitHub last answered ${since}.`,
    ]
      .filter(Boolean)
      .join(" ");
  }

  tick(cx, now = Date.now()) {
    if (this.next && (!this.isHeld() || now - this.next.at > HOLD_MS)) this.take(cx);
    // The 15 minutes can be up between two reads.
    const notice = refreshNotice(this.found.notice, this.found.missingSince, now);
    if (notice !== this.found.notice && !this.isHeld()) {
      this.keep({ ...this.found, notice });
      cx.notify();
    }
    // One further off than any wait is a changed clock.
    const waited = now - (this.found.asked ?? 0);
    if (this.asking || !window()?.visible || (waited >= 0 && waited < EVERY_MS)) return;
    this.asking = true;
    this.keep({ ...this.found, asked: now });
    cx.spawn(async (cx) => {
      try {
        const said = await this.look(),
          was = this.found.hosts ?? {};
        for (const { error } of Object.values(said ?? {})) if (error) warn("reviews", error);
        // A server you signed out of isn't in the answer, and goes. One that couldn't be asked keeps what it said last.
        const hosts = {},
          gone = { ...this.found.gone };
        // Time the outage from the first miss, never from before the computer slept.
        let missingSince = said ? Infinity : (this.found.missingSince ?? now);
        for (const host of Object.keys(said ?? was)) {
          const it = said?.[host];
          const last = was[host];
          // Either half of the query can fail. An empty list clears its old rows, a missing one keeps them.
          const failed = !it || it.error || it.partial;
          const reviewsMissing = failed && !it?.reviews ? (last?.reviewsMissing ?? now) : null;
          const ownMissing = failed && !it?.own ? (last?.ownMissing ?? now) : null;
          missingSince = Math.min(missingSince, reviewsMissing ?? Infinity, ownMissing ?? Infinity);
          hosts[host] = {
            at: it?.reviews ? now : (last?.at ?? now),
            reviewsMissing,
            ownMissing,
            reviews: it?.reviews ?? last?.reviews ?? [],
            total: it?.total ?? last?.total ?? 0,
            own: it?.own ?? last?.own,
          };
          if (it && !it.error) delete gone[host];
        }
        // Keep a separate sign-out time per server so one returning can't revive a dismissed notice.
        if (said) {
          for (const host of Object.keys(was)) {
            if (!Object.hasOwn(said, host)) gone[host] ??= now;
          }
        }
        const notice = refreshNotice(said ? noticeOf(said) : (this.found.notice ?? null), missingSince, now);
        this.next = {
          at: Date.now(),
          hosts,
          notice,
          gone,
          missingSince: Number.isFinite(missingSince) ? missingSince : null,
        };
        if (!this.isHeld()) this.take(cx);
      } finally {
        this.asking = false;
      }
    });
  }

  // Draws again only when a row did change, and not for each answer that says the same.
  take(cx) {
    const { hosts, notice, missingSince, gone } = this.next,
      listed = (all) =>
        JSON.stringify(Object.values(all ?? {}).map(({ total, reviews, own }) => [total, reviews, own])),
      same =
        notice === (this.found.notice ?? null) &&
        lastSignOut(gone) === this.signOut &&
        listed(hosts) === listed(this.found.hosts);
    this.next = null;
    this.keep({ ...this.found, hosts, notice, missingSince, gone });
    if (!same) cx.notify();
  }
  keep(found) {
    this.found = found;
    localStorage.setItem(KEPT, JSON.stringify(found));
  }

  async look() {
    const r = await helper("tc-side/reviews.mjs", [], { timeout: LOOK_MS }).catch((err) =>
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
