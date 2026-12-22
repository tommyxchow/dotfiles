// The pages that take turns in one place, each with a button at the top of the sidebar (tc-docs/pages-row.js): their
// order, names and icons, and which of them each tab shows. The page itself says that, so the sidebar can light its
// button and tell it what only it knows, and a tab can take its name and icon.

import { focused, machines, panes, setShared, shared, spaces } from "herdr";

export const MOD = "tc-docs";
// Home to Activity, in the order the buttons stand. Docs is the list and any doc open from it.
export const PAGES = [
  { id: "home", name: "Home", icon: "mods/tc-docs/house.svg" },
  { id: "agents", name: "Agents", icon: "mods/tc-docs/bot.svg" },
  { id: "docs", name: "Docs", icon: "mods/tc-docs/file-text.svg" },
  { id: "activity", name: "Activity", icon: "mods/tc-docs/history.svg" },
];
export const pageOf = (id) => PAGES.find((page) => page.id === id) ?? null;

// What the page was asked to show last (docs-open.js).
export const HANDOFF = "tc.docs.open";
export const askedFor = (want) => want.page ?? (want.activity ? "activity" : "docs");
// A tab too new to have said: the one just made for what was asked, or else by its name, as the command palette makes one.
const NEW_MS = 3000;
function unsaid(tab) {
  const want = shared(HANDOFF);
  if (want && !want.tab && Date.now() - want.at < NEW_MS && tab === focused()?.tab) return askedFor(want);
  return madeFor(tab) ?? "docs";
}
export function madeFor(tab) {
  const name = spaces().flatMap((s) => s.tabs).find((one) => one.id === tab)?.name;
  return PAGES.find((page) => page.name === name)?.id ?? null;
}

// What's kept by tab, less the tabs that are gone. One not listed is gone only when its computer is there to list it.
// Another computer's name leads its tabs' ids.
export function stillOpen(byTab) {
  const open = new Set(spaces().flatMap((s) => s.tabs.map((one) => one.id))), away = machines().filter((m) => m.layout !== "ready").map((m) => (m.name ? `${m.name}/` : ""));
  const isAway = (id) => away.some((lead) => (lead ? id.startsWith(lead) : !id.includes("/")));
  return Object.fromEntries(Object.entries(byTab ?? {}).filter(([id]) => open.has(id) || isAway(id)));
}

// A tab's id -> the page in it.
const SHOWS = "tc.docs.shows";
export function sayPage(tab, id) {
  const all = shared(SHOWS) ?? {};
  if (all[tab] === id) return;
  setShared(SHOWS, { ...stillOpen(all), [tab]: id });
}

// A tab's id -> the path of the doc open in it, so the tab can say when that doc needs you.
const READS = "tc.docs.reads";
export function sayDoc(tab, path) {
  const all = shared(READS) ?? {};
  if ((all[tab] ?? null) === path) return;
  const { [tab]: _was, ...rest } = stillOpen(all);
  setShared(READS, path ? { ...rest, [tab]: path } : rest);
}
export const docIn = (tab) => shared(READS)?.[tab] ?? null;

// What a tab that has a page showed last, or null for one that never said.
export const keptPage = (tab) => shared(SHOWS)?.[tab] ?? null;
export const pageIn = (tab) => (panes().some((p) => p.mod === MOD && p.tab === tab) ? keptPage(tab) ?? unsaid(tab) : null);
export const shownPage = () => { const tab = focused()?.tab; return tab ? pageIn(tab) : null; };
