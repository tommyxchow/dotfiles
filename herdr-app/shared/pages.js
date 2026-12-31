// The five pages, each with a button at the top of the sidebar (page-buttons.js): their order, names and icons, and which of
// them each pane shows. A tab has any of them once, on any side of a session or of each other, and one on its own changes in
// place. The page itself says what it shows, so the sidebar can light its button and tell it what only it knows, and a tab
// can take its name and icon.

import { machines } from "herdr";
import { focused, panes, setShared, shared, spaces } from "./one-read.js";
import { tell, tellKept, told, toldKept, wake } from "./tell.js";

export const MOD = "tc-docs";
// Home to Analytics, in the order the buttons stand. Docs is the list and any doc open from it.
export const PAGES = [
  { id: "home", name: "Home", icon: "mods/tc-docs/house.svg" },
  { id: "agents", name: "Agents", icon: "mods/tc-docs/bot.svg" },
  { id: "docs", name: "Docs", icon: "mods/tc-docs/file-text.svg" },
  { id: "activity", name: "Activity", icon: "mods/tc-docs/history.svg" },
  { id: "analytics", name: "Analytics", icon: "mods/tc-docs/chart-bar.svg" },
];
export const pageOf = (id) => PAGES.find((page) => page.id === id) ?? null;

// For each tab the page has named, that name, and until Herdr says it the one before it too. `first` is
// what a tab not named yet can have been opened as, which is nothing of ours for one with a terminal in it. Any other name is
// someone's own and stays, "Docs" too.
export const NAMED = "tc.docs.named";
const openedAs = (tab) => (panes().some((p) => p.tab === tab.id && p.terminal) ? [] : PAGES.map((page) => page.name));
export const gave = (tab, first = openedAs(tab)) => (shared(NAMED)?.[tab.id] ?? first).includes(tab.name);

// What the page was asked to show last (open-page.js), and which page it's for: `pane`, or `key` for one about to be made.
export const HANDOFF = "tc.docs.open";
// Told like which page is up (`SHOWS`), and for the same reason, but never kept: after a restart nobody is waiting for it, and one saved later
// would come over a newer one. What's in shared state is from a panel older than this one, so the newer of the two counts.
export const request = () => {
  const [now, written] = [told(HANDOFF), shared(HANDOFF)];
  return (written?.at ?? 0) > (now?.at ?? 0) ? written : now;
};
export function makeRequest(want) {
  tell(HANDOFF, want, { quiet: true });
  wake(HANDOFF);
}
export const askedFor = (want) => want.page ?? (want.activity ? "activity" : "docs");

// ---- which page is which

// Herdr doesn't tell a page which pane it's in, and an id of its own in its props would give each a localStorage of its own, so a
// new page would know none of the docs you have open. The strip over a pane does know (tc-pane), and when a shared value changes
// Herdr draws every strip right before what's under it. So a page that doesn't know its pane yet changes one (`askWho`), and in
// its next draw the last strip drawn is its own (`stripOver`).
const ASKED = "tc.docs.who";
const strip = () => (globalThis[Symbol.for("tc.strip")] ??= { pane: null, asked: 0 });
export const whoAsked = () => shared(ASKED) ?? 0;
export const askWho = () => setShared(ASKED, Math.max(Date.now(), whoAsked() + 1));
export const stripDrawn = (pane) => Object.assign(strip(), { pane, asked: whoAsked() });
export const stripOver = () => {
  const { pane, asked } = strip();
  return asked === whoAsked() && allPages().some((p) => p.pane === pane) ? pane : null;
};
// One alone in the shown tab has no strip over it, and is the only one it can be.
export const aloneShown = () => {
  const here = panes().filter((p) => p.tab === focused()?.tab);
  return here.length === 1 && here[0].mod === MOD ? here[0].pane : null;
};

// Herdr doesn't say which pane a split made either. So what's to be known of a new page is noted under a key first, with the tab
// it's made in, or null for a new one, and the pages there were before it, and later which pane it became: { tab, not, at, page,
// place, beside } and then `pane`. `place` is the side of `beside` it was put on, or for one in its own tab where its menu
// takes it back to. A page no one gave a key, like one from the command palette, is noted under its pane.
const KEYS = "tc.docs.keys";
const LOST_MS = 60_000; // One that isn't there by then never will be.
const allPages = () => panes().filter((p) => p.mod === MOD);
const isLive = (one, all) => one.pane && all.some((p) => p.pane === one.pane);
// Every note, each with its pane once that's there to see.
function notes() {
  const all = allPages(),
    known = Object.entries(shared(KEYS) ?? {}).map(([key, one]) => [key, { ...one }]),
    taken = new Set(known.filter(([, one]) => isLive(one, all)).map(([, one]) => one.pane));
  for (const [, one] of known.filter(([, one]) => !one.pane).toSorted(([, a], [, b]) => a.at - b.at)) {
    const made = all.find(
      (p) =>
        !taken.has(p.pane) &&
        !one.not?.includes(p.pane) &&
        (one.tab ? p.tab === one.tab : panes().filter((other) => other.tab === p.tab).length === 1),
    );
    if (!made) continue;
    one.pane = made.pane;
    taken.add(made.pane);
  }
  return Object.fromEntries(known);
}
const keepNotes = (all) => {
  const live = stillThere(Object.fromEntries(Object.values(all).map((one) => [one.pane, true])));
  setShared(
    KEYS,
    Object.fromEntries(
      Object.entries(all).filter(([, one]) => (one.pane ? live[one.pane] : Date.now() - one.at < LOST_MS)),
    ),
  );
};
// The key for a page about to be made in `tab`, or in a new one with null.
let made = 0;
export function newKey(tab, page, beside = {}) {
  const key = `${Date.now().toString(36)}-${(made += 1)}${Math.random().toString(36).slice(2, 6)}`;
  keepNotes({ ...notes(), [key]: { tab, page, at: Date.now(), not: allPages().map((p) => p.pane), ...beside } });
  return key;
}
export const dropKey = (key) =>
  keepNotes(Object.fromEntries(Object.entries(shared(KEYS) ?? {}).filter(([one]) => one !== key)));
// A page that found its pane writes down whose key it had, since later which pages were there before it says nothing any more.
export function keepNote(pane) {
  const all = notes(),
    [key] = Object.entries(all).find(([, one]) => one.pane === pane) ?? [];
  if (key && !shared(KEYS)?.[key]?.pane) keepNotes(all);
}
export const noteOn = (pane) =>
  (pane && (Object.values(notes()).find((one) => one.pane === pane) ?? putBefore(pane))) || null;
// Where a page from before was put, kept by its tab then.
function putBefore(pane) {
  const was = kept(shared("tc.docs.placed"), pane);
  return was && { place: was.place ?? null, beside: was.session ?? null };
}
// Once two panes traded places, what stood beside one stands beside the other.
export function tradeNotes(pane, target, places) {
  const all = notes(),
    other = { [pane]: target, [target]: pane };
  for (const one of Object.values(all)) {
    if (one.pane === pane || !other[one.beside]) continue;
    if (one.pane === target) one.place = places[one.place] ?? one.place;
    else one.beside = other[one.beside];
  }
  keepNotes(all);
}
export function noteAt(pane, more) {
  const all = notes(),
    key = Object.keys(all).find((one) => all[one].pane === pane) ?? pane;
  if (JSON.stringify({ ...all[key], ...more }) !== JSON.stringify(all[key]))
    keepNotes({ ...all, [key]: { pane, ...all[key], ...more } });
}
// Whether the page in `pane` is the one that was asked.
export const isFor = (want, pane) =>
  Boolean(want && pane) && (want.pane === pane || Boolean(want.key && notes()[want.key]?.pane === pane));
// The pages in `tab` that have no key: from before there were any, or from the command palette.
export const keyless = (tab) => {
  const known = new Set(Object.entries(notes()).flatMap(([key, one]) => (key === one.pane ? [] : [one.pane])));
  return pagesIn(tab).filter((pane) => !known.has(pane));
};

// ---- which of them a tab has

export const tabOf = (pane) => panes().find((p) => p.pane === pane)?.tab ?? null;
export const pagesIn = (tab) =>
  allPages()
    .filter((p) => p.tab === tab)
    .map((p) => p.pane);
export function madeFor(tab) {
  const name = spaces()
    .flatMap((s) => s.tabs)
    .find((one) => one.id === tab)?.name;
  return PAGES.find((page) => page.name === name)?.id ?? null;
}

// A tab's id -> the page in it you used last, for a tab with more than one. The one with the keyboard is that by itself.
const USED = "tc.docs.used";
export function sayUsed(pane) {
  const tab = tabOf(pane),
    all = shared(USED) ?? {};
  if (tab && all[tab] !== pane && pagesIn(tab).length > 1) setShared(USED, { ...stillThere(all), [tab]: pane });
}
export function usedIn(tab) {
  const here = pagesIn(tab),
    now = focused()?.pane;
  return here.length < 2 ? (here[0] ?? null) : here.includes(now) ? now : lastOf(tab, here);
}
const lastOf = (tab, here) => (here.includes(shared(USED)?.[tab]) ? shared(USED)[tab] : here[0]);
// Where `page` is up in `tab`, or null.
export function pageAt(page, tab) {
  const all = pagesIn(tab).filter((pane) => pageIn(pane) === page),
    used = usedIn(tab);
  return all.includes(used) ? used : (all[0] ?? null);
}

// What's kept by pane, or by tab, less those that are gone. One not listed is gone only when its computer is there to list
// it. Another computer's name leads its ids.
export function stillThere(byId) {
  const there = new Set([...spaces().flatMap((s) => s.tabs.map((one) => one.id)), ...panes().map((p) => p.pane)]),
    away = machines()
      .filter((m) => m.layout !== "ready")
      .map((m) => (m.name ? `${m.name}/` : ""));
  const isAway = (id) => away.some((lead) => (lead ? id.startsWith(lead) : !id.includes("/")));
  return Object.fromEntries(Object.entries(byId ?? {}).filter(([id]) => there.has(id) || isAway(id)));
}
// What `all` has for a page. Until 12/2026 it was kept by tab, with one page in each, so one from then that hasn't said
// anything since goes by its tab's. This can go when every computer has had an install since.
export function kept(all, pane) {
  if (all?.[pane] !== undefined) return all[pane];
  const tab = tabOf(pane);
  return tab && all?.[tab] !== undefined && keyless(tab).includes(pane) ? all[tab] : null;
}

// ---- what each page says of itself, by its pane

// Which of the four it shows. It's told to those that draw it, which `hear` it: the page buttons, the row of tabs and the strip over a
// pane. Written, it had Herdr draw every panel in the window, 25ms of the 65 a press on a page's button took (2026-12-25).
export const SHOWS = "tc.docs.shows";
export function sayPage(pane, id) {
  const all = toldKept(SHOWS) ?? {};
  if (all[pane] === id) return;
  tellKept(SHOWS, { ...stillThere(all), [pane]: id });
}
// What it showed last, or null for one that never said.
export const keptPage = (pane) => kept(toldKept(SHOWS), pane);
// One too new to have said is what it was made for, or else what its tab is called, as the command palette makes one.
export const pageIn = (pane) => {
  const tab = pane && allPages().find((p) => p.pane === pane)?.tab;
  return tab ? (keptPage(pane) ?? noteOn(pane)?.page ?? madeFor(tab) ?? "docs") : null;
};
// The page you used last in the shown tab, and all that are up there.
export const shownPage = () => pageIn(usedIn(focused()?.tab));
export const shownPages = () => pagesIn(focused()?.tab).map(pageIn);

// What the row over it holds, as the page's bar() has it (page-bar.js).
export const BAR = "tc.docs.bar";
// The page says its own a moment later. Said with the press too, both are one draw of the row and not two.
export function turnBar(pane, page) {
  const all = toldKept(BAR) ?? {},
    now = all[pane];
  if (!now || (now.page === page && !now.docs?.some((doc) => doc.on))) return;
  tellKept(BAR, {
    ...stillThere(all),
    [pane]: {
      ...now,
      page,
      back: true,
      toList: false,
      forward: false,
      front: null,
      docs: (now.docs ?? []).map((doc) => ({ ...doc, on: false })),
      tools: null,
      pile: null,
    },
  });
}
