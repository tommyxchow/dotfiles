// Where a change you asked for landed, so a small dot can stand on that part until you've pressed it (changed.js draws it).
//
// The session that finishes an ask names its part: `activity ask 12 live "…" --on inbox` (bin/activity.mjs), which takes only a name from
// here. A part is one heading, or a page by its name in the row over it. With no part named, or one that isn't drawn any more, there's no dot.

export const PARTS = {
  inbox: "the Inbox",
  spaces: "Spaces in the sidebar",
  agents: "Agents in the sidebar",
  home: "Home as a whole",
  "agents-page": "the Agents page",
  docs: "Docs",
  activity: "Activity",
  "home-asked": "What you asked, on Home",
  "home-agents": "Agents on Home",
  "home-shipped": "Shipped today, on Home",
  "home-today": "Today, on Home",
  "home-wrong": "Went wrong, on Home",
  "home-docs": "Docs on Home",
  "home-decided": "You decided, on Home",
  "home-usage": "Usage, on Home",
  "home-repos": "Repos, on Home",
  "home-commits": "Commits, on Home",
};

// At most this many at once, the newest, and none longer than this after it went live, so what you never press doesn't pile up.
const MOST = 3,
  LASTS_MS = 7 * 86_400_000;
// A file here, since one on the web opens in no page.
const PICTURE = /^(?!https?:).*\.(?:png|jpe?g|gif|webp)$/i;

// Each part with a dot, as { part: { key, title, at, picture, entry } }, from what was asked, the keys of those already pressed and Activity's entries. `key` is one
// time an ask went live, so one that's changed again gets a dot again.
export function changesIn(asks, seen = [], entries = [], now = Date.now()) {
  const fresh = asks
    .filter((ask) => ask.stands === "live" && ask.on in PARTS && now - ask.went < LASTS_MS)
    .map((ask) => ({
      part: ask.on,
      key: `${ask.number}-${ask.went}`,
      title: ask.title,
      at: ask.went,
      picture: ask.links.find((link) => PICTURE.test(link)) ?? null,
      by: ask.by,
    }));
  const parts = {};
  // The newest on each part first, and then whether it was pressed, or an older one would bring back a dot you just cleared.
  for (const { part, ...one } of fresh.sort((a, b) => b.at - a.at)) parts[part] ??= one;
  return Object.fromEntries(
    Object.entries(parts)
      .filter(([, one]) => !seen.includes(one.key))
      .slice(0, MOST)
      .map(([part, { by, ...one }]) => [part, { ...one, entry: entryOf(by, one.at, entries) }]),
  );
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
