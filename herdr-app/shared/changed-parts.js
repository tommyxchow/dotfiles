// Where a change you asked for landed, so a small dot can stand on that part until you've seen it (changed.js draws it).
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

// At most this many at once, the newest, and none longer than this after it went live, so what you never pointed at doesn't pile up.
const MOST = 3,
  LASTS_MS = 2 * 86_400_000;
// A file here, since one on the web opens in no page.
const PICTURE = /^(?!https?:).*\.(?:png|jpe?g|gif|webp)$/i;

// Each part with a dot, as { part: { key, title, at, picture } }, from what was asked and the keys of those already seen. `key` is one
// time an ask went live, so one that's changed again gets a dot again.
export function changesIn(asks, seen = [], now = Date.now()) {
  const fresh = asks
    .filter((ask) => ask.stands === "live" && ask.on in PARTS && now - ask.went < LASTS_MS)
    .map((ask) => ({
      part: ask.on,
      key: `${ask.number}-${ask.went}`,
      title: ask.title,
      at: ask.went,
      picture: ask.links.find((link) => PICTURE.test(link)) ?? null,
    }));
  const parts = {};
  // The newest on each part first, and then whether it was seen, or an older one would bring back a dot you just cleared.
  for (const { part, ...one } of fresh.sort((a, b) => b.at - a.at)) parts[part] ??= one;
  return Object.fromEntries(
    Object.entries(parts)
      .filter(([, one]) => !seen.includes(one.key))
      .slice(0, MOST),
  );
}
