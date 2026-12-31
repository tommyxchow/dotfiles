// Where a change you asked for landed (changed.js draws its dot).
//
// The session that finishes an ask names its part: `activity ask 12 live "…" --on inbox` (bin/activity.mjs), which takes only a name from
// here. A part is one heading, or a page by its name in the row over it. With no part named, or one that isn't drawn any more, there's no dot.

import { PICTURE, beforeAfter, resultIn } from "./request-pictures.js";

export const PARTS = {
  inbox: "the Inbox",
  spaces: "Spaces in the sidebar",
  agents: "Agents in the sidebar",
  home: "Home as a whole",
  "agents-page": "the Agents page",
  docs: "Docs",
  activity: "Activity",
  "home-asked": "Your requests, on Home",
  "home-agents": "Agents on Home",
  "home-activity": "Activity on Home",
  "home-wrong": "Went wrong, on Home",
  "home-repos": "Where things stand, on Home",
  "home-commits": "Commits, on Home",
};

// At most this many at once, the newest, and none longer than this after it went live, so what you never press doesn't pile up.
const MOST = 3,
  LASTS_MS = 2 * 86_400_000,
  IN_USE_MS = 3_600_000;
// A file here, since one on the web opens in no page.
const isHere = (link) => PICTURE.test(link) && !/^https?:|\.svg$/i.test(link);

// Old presses were just keys and stay dismissed. A new one has the time its hollow dot goes away.
export const opened = (seen, now = Date.now()) =>
  new Map(
    seen
      .map((one) => (typeof one === "string" ? [one, 0] : [one.key, one.until]))
      .filter(([key, until]) => until > now || now - Number(key.split("-")[1]) < LASTS_MS),
  );
// Give time only to the blue dots that had a place at the start of this interval.
// Keep expired keys until the two days are up, or they'd come back with a fresh hour.
function visible(asks, seen, used, now, next = null, elapsed = 0) {
  const read = opened(seen, now),
    shown = [],
    blue = new Set();
  for (const ask of asks
    .filter((ask) => ask.stands === "live" && Object.hasOwn(PARTS, ask.on))
    .sort((a, b) => b.went - a.went)) {
    const { number, on, went } = ask;
    const key = `${number}-${went}`,
      until = read.get(key);
    if (until === undefined) {
      if (now - went >= LASTS_MS) continue;
      const time = used[key] ?? 0;
      if (next && time) next[key] = time;
      if (time >= IN_USE_MS) continue;
      if (!blue.has(on) && blue.size === MOST) continue;
      blue.add(on);
      if (next && went < now) next[key] = Math.min(IN_USE_MS, time + Math.min(elapsed, now - went));
    } else if (now >= until) continue;
    shown.push({ ask, key });
  }
  return shown;
}

export function timeUsed(asks, seen, used, now, elapsed) {
  const next = {};
  visible(asks, seen, used, now, next, elapsed);
  return next;
}

export function changesIn(asks, seen = [], entries = [], now = Date.now(), used = {}) {
  const parts = {};
  for (const { ask, key } of visible(asks, seen, used, now)) {
    const { number, on, title, more, went, links, by } = ask;
    const local = links.filter(isHere),
      picture = resultIn(local),
      pair = beforeAfter(local);
    (parts[on] ??= []).push({
      number,
      key,
      title,
      more: more?.trim().split("\n", 1)[0],
      picture,
      before: pair && pair[1] === picture ? pair[0] : null,
      entry: entryOf(by, went, entries),
    });
  }
  return parts;
}

// An ask doesn't name its entry, so it's the one its session shipped nearest to when the ask went live, told by when that went live too, as
// an entry's own time moves on with each close. One from another day is other work, and this one's may still be waiting on its CI.
const DAY = 86_400_000;
const shippedAt = (entry) => entry.took?.live?.at ?? entry.at;
const entryOf = (by, at, entries) =>
  entries
    .filter((entry) => by && entry.by === by && entry.kind === "shipped")
    .map((entry) => ({ id: entry.id, away: Math.abs(shippedAt(entry) - at) }))
    .filter(({ away }) => away < DAY)
    .sort((a, b) => a.away - b.away)[0]?.id ?? null;
