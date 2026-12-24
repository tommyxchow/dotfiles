// The pages that take turns in one place, each with a button at the top of the sidebar (page-buttons.js): their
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

// For each tab the page has named, that name, and until Herdr says it the one before it too. `first` is
// what a tab not named yet can have been opened as. Any other name is someone's own and stays, "Docs" too.
export const NAMED = "tc.docs.named";
export const gave = (tab, first = PAGES.map((page) => page.name)) =>
  (shared(NAMED)?.[tab.id] ?? first).includes(tab.name);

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
  const name = spaces()
    .flatMap((s) => s.tabs)
    .find((one) => one.id === tab)?.name;
  return PAGES.find((page) => page.name === name)?.id ?? null;
}

// What's kept by tab, less the tabs that are gone. One not listed is gone only when its computer is there to list it.
// Another computer's name leads its tabs' ids.
export function stillOpen(byTab) {
  const open = new Set(spaces().flatMap((s) => s.tabs.map((one) => one.id))),
    away = machines()
      .filter((m) => m.layout !== "ready")
      .map((m) => (m.name ? `${m.name}/` : ""));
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

// A tab's id -> what the row over the page in it holds, as the page's bar() has it (page-bar.js).
export const BAR = "tc.docs.bar";
// The page says its own a moment later. Said with the press too, both are one draw of the window and not two.
export function turnBar(tab, page) {
  const all = shared(BAR) ?? {},
    now = all[tab];
  if (!now || (now.page === page && !now.docs?.some((doc) => doc.on))) return;
  setShared(BAR, {
    ...stillOpen(all),
    [tab]: {
      ...now,
      page,
      back: true,
      toList: false,
      forward: false,
      docs: (now.docs ?? []).map((doc) => ({ ...doc, on: false })),
      tools: null,
      pile: null,
    },
  });
}

// A tab's id -> the lamp over the page in it (lamp.js), for the row over the page to draw its own part of.
const LAMPS = "tc.docs.lamp";
export const lampIn = (tab) => shared(LAMPS)?.[tab] ?? null;
export function sayLamp(tab, lamp) {
  if (JSON.stringify(lampIn(tab)) !== JSON.stringify(lamp))
    setShared(LAMPS, { ...stillOpen(shared(LAMPS)), [tab]: lamp });
}

// What a tab that has a page showed last, or null for one that never said.
export const keptPage = (tab) => shared(SHOWS)?.[tab] ?? null;
export const pageIn = (tab) =>
  panes().some((p) => p.mod === MOD && p.tab === tab) ? (keptPage(tab) ?? unsaid(tab)) : null;
export const shownPage = () => {
  const tab = focused()?.tab;
  return tab ? pageIn(tab) : null;
};
