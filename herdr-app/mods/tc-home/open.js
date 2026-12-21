// Opens Home from the sidebar: in a tab of its own, or on a half of the shown tab, below or beside the terminal
// there. It comes back wherever it was put last, and a space has one of them. What to show travels through shared state, since a command only
// reaches a page on screen.

import { focused, panes, run, setShared, shared, spaces } from "herdr";

export const MOD = "tc-home";
// Where it was put last, and where the one in each tab went, since spaces can differ.
const PLACE = "tc.home.place", PLACED = "tc.home.placed", WANT = "tc.home.want";
// A request older than this is from before a restart.
const WANT_MS = 10_000;
export const PLACES = { tab: ["app-window", "Open in its own tab"], below: ["panel-bottom", "Open below the terminal"], beside: ["panel-right", "Open beside the terminal"] };
export const usual = () => (shared(PLACE) in PLACES ? shared(PLACE) : "tab");

const within = (tab) => panes().filter((p) => p.tab === tab);
// Home in the shown tab, as one pane of it or its only one.
export function shownHome() {
  const here = within(focused()?.tab), page = here.find((p) => p.mod === MOD);
  return page ? { pane: page.pane, alone: here.length === 1 } : null;
}
// Home in this space: in the shown tab, or another of its tabs.
function homeHere() {
  const tabs = new Set((spaces().find((s) => s.active)?.tabs ?? []).map((tab) => tab.id));
  return panes().find((p) => p.mod === MOD && tabs.has(p.tab)) ?? null;
}
// The terminal Home goes next to: the one being typed in, or else the shown tab's first, or the space's.
function terminalNear() {
  const here = within(focused()?.tab).filter((p) => p.terminal), tabs = new Set((spaces().find((s) => s.active)?.tabs ?? []).map((tab) => tab.id));
  return here.find((p) => p.pane === focused()?.pane) ?? here[0] ?? panes().find((p) => p.terminal && tabs.has(p.tab)) ?? null;
}
export const canOpen = (place) => place === "tab" || terminalNear() !== null;

// What a page should show, by its tab's id. Taken once, by whichever page draws next.
export const askFor = (view) => setShared(WANT, { view, at: Date.now() });
export function wanted(since) {
  const want = shared(WANT);
  return want && want.at > since && Date.now() - want.at < WANT_MS ? want : null;
}

function openNew(place) {
  if (place === "tab") return run("tab.new", { mod: MOD, name: "Home" });
  const beside = terminalNear();
  if (!beside) return run("tab.new", { mod: MOD, name: "Home" });
  if (beside.tab !== focused()?.tab) run("tab.select", { id: beside.tab });
  const open = new Set(spaces().flatMap((s) => s.tabs.map((tab) => tab.id)));
  setShared(PLACED, { ...Object.fromEntries(Object.entries(shared(PLACED) ?? {}).filter(([id]) => open.has(id))), [beside.tab]: place });
  run("pane.split", { direction: place === "beside" ? "right" : "down", mod: MOD, pane: beside.pane });
  run("pane.focus", { pane: beside.pane }); // Reading Home never takes the keyboard from the session.
}

// Shows Home, on `view` when one is named, and never a second one in this space.
export function openHome(view = null) {
  if (view) askFor(view);
  const there = homeHere();
  if (!there) openNew(usual());
  else if (there.tab !== focused()?.tab) run("tab.select", { id: there.tab });
}

// The row's click: opens it, puts one on a half away again, and takes one in its own tab back to its first view,
// where closing it would close the tab.
export function toggleHome() {
  const shown = shownHome();
  if (!shown) openHome();
  else if (shown.alone) askFor("home");
  else run("pane.close", { pane: shown.pane });
}

// One of the row's places, which is also where it opens from then on. Herdr can't move a mod's pane, so another opens and
// this one closes. The page keeps its view in its storage.
export function openAt(place) {
  const there = homeHere(), alone = there && within(there.tab).length === 1, at = !there ? null : alone ? "tab" : shared(PLACED)?.[there.tab] ?? null;
  setShared(PLACE, place);
  if (at === place) return there.tab === focused()?.tab ? undefined : run("tab.select", { id: there.tab });
  openNew(place);
  if (!there) return;
  if (alone) run("tab.close", { id: there.tab });
  else run("pane.close", { pane: there.pane });
}

// A tab just opened with a Home of its own, in a space that has one, goes to that one and closes. Whether it did,
// since Herdr draws a new tab's page a moment before that tab counts as shown, so the page asks for a second.
export function oneHome() {
  const shown = shownHome();
  if (!shown?.alone) return false; // On a half, it's also the one already there while the new tab opens.
  const tab = focused().tab, tabs = new Set((spaces().find((s) => s.active)?.tabs ?? []).map(({ id }) => id)), other = panes().find((p) => p.mod === MOD && tabs.has(p.tab) && p.tab !== tab);
  if (!other) return false;
  run("tab.select", { id: other.tab }); run("tab.close", { id: tab });
  return true;
}

// A pane's header says the mod's own name until the pane has one. Named the second time it's seen, since one that
// gave way to another Home is gone by then and Herdr would say it can't be renamed.
let unnamed = new Set();
export function nameHome() {
  const now = panes().filter(({ mod, name }) => mod === MOD && !name).map(({ pane }) => pane);
  for (const pane of now) if (unnamed.has(pane)) run("pane.rename", { pane, name: "Home" });
  unnamed = new Set(now);
}
