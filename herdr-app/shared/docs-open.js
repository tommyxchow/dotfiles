// Opens the Docs page in a tab of its own, or next to the session in the shown tab so it can be
// read while the session works, as Settings > Look says. What to show travels through
// shared state, since a command only reaches a page on screen.

import { panes, spaces, machines, focused, run, shared, setShared, layoutOptions, home, notify } from "herdr";
import { DOC_FOLDERS, taskOf } from "./docs-page.js";
import { pageSending, sendUnderWay } from "./doc-answers.js";

export const slash = (p) => p.replace(/\\/g, "/");
export const folders = () => DOC_FOLDERS.map((d) => `${slash(home())}/${d}`);
export const keyOf = (path) => path.replace(slash(home()), "~");
const fold = (p) => (/^[a-z]:/i.test(p) ? p.toLowerCase() : p);
// Whether a file is one the page lists, and so can open there.
export const inDocs = (path) => taskOf(slash(path), slash(home())) !== null;

export const HANDOFF = "tc.docs.open";
// The doc on screen, or last there, as { path, title, section, at }, so a session can look up what
// "this doc" means. Herdr keeps its shared state in shared.json, which any program can read.
export const HERE = "tc.docs.here";

// The page in the shown tab, as one pane of it or its only one.
export function shownDocs() {
  const here = panes().filter((p) => p.tab === focused()?.tab), page = here.find((p) => p.mod === "tc-docs");
  return page ? { pane: page.pane, alone: here.length === 1 } : null;
}

// The places Settings > Look offers, as the sidebar row's buttons and the page's own name them.
export const PLACES = { tab: ["app-window", "Open in its own tab"], below: ["panel-bottom", "Open below the terminal"], beside: ["panel-right", "Open beside the terminal"] };
export const usual = () => layoutOptions().docs_open ?? "tab";
const pane = () => (usual() === "tab" ? "below" : usual()); // With nowhere to go back to.
const allTabs = () => spaces().flatMap((s) => s.tabs);
const within = (tab) => panes().filter((p) => p.tab === tab);
const here = () => new Set((spaces().find((s) => s.active)?.tabs ?? []).map((tab) => tab.id));

// For each tab with a page: the place it took and the terminal it's beside, or the one it was beside
// or opened from before it got that tab, which is where its button takes it.
const PLACED = "tc.docs.placed";
const placed = () => shared(PLACED)?.[focused()?.tab] ?? null;
function keepPlaced(tab, at) {
  const open = new Set(allTabs().map((t) => t.id)), kept = Object.entries(shared(PLACED) ?? {}).filter(([id]) => open.has(id));
  setShared(PLACED, { ...Object.fromEntries(kept), [tab]: at });
}
// Whether it could say yet: Herdr draws a new tab's page a moment before that tab counts as shown.
export function cameFrom(from) {
  if (!shownDocs()?.alone) return false;
  keepPlaced(focused().tab, { ...placed(), ...from });
  return true;
}

// The terminal the page is or was beside, or the first one: in the shown tab, or in this space.
function terminalNear(anywhere) {
  const tabs = here(), near = panes().filter((p) => p.terminal && (anywhere ? tabs.has(p.tab) : p.tab === focused()?.tab));
  return near.find((p) => p.pane === placed()?.session) ?? near[0] ?? null;
}

// Where the page in the shown tab is, or null with none there or one put there some other way.
function shownPlace() {
  const shown = shownDocs(), at = placed();
  if (shown?.alone) return "tab";
  return shown && within(focused()?.tab).some((p) => p.pane === at?.session) ? at.place : null;
}
// Where the page's own button would take it, or null in a space with no terminal to go back to.
export function otherPlace() {
  const shown = shownDocs();
  if (!shown) return null;
  return shown.alone ? terminalNear(true) && (placed()?.place ?? pane()) : "tab";
}
export function canOpen(place) {
  const shown = shownDocs();
  return place === "tab" || !shown || terminalNear(shown.alone) !== null;
}

function split(place, tab, session, beside = {}) {
  run("pane.split", { direction: place === "beside" ? "right" : "down", mod: "tc-docs", ...beside });
  if (session) run("pane.focus", { pane: session });
  keepPlaced(tab, { place, session });
}

// The terminal a tab of its own is opened from.
function openedFrom() {
  const session = (panes().find((p) => p.terminal && p.pane === focused()?.pane) ?? terminalNear(false))?.pane;
  return session ? { session } : null;
}

// Beside a session the page takes a pane and the session keeps the keyboard. A tab with only the
// page in it is reused when this space has one. `want` is what to show, or the page stays as it was left.
function open(place = usual(), want = { asLeft: true }) {
  const from = place === "tab" ? openedFrom() : null;
  if (from || !want.asLeft) setShared(HANDOFF, { from, ...want, at: Date.now() });
  if (place === "tab") {
    const tabs = here();
    const waits = new Set((shared(WAITING) ?? []).map((wait) => wait.tab));
    const tab = panes().find((p) => p.mod === "tc-docs" && tabs.has(p.tab) && !waits.has(p.tab) && p.tab !== focused()?.tab && within(p.tab).length === 1)?.tab;
    if (tab) run("tab.select", { id: tab });
    else run("tab.new", { mod: "tc-docs", name: LIST });
    return;
  }
  split(place, focused()?.tab, focused()?.pane);
}

// Moves the page on screen, for this time only: the setting stays. Herdr can't move a mod's pane, so
// another page opens and this one closes. `left` says which doc was open and where in it.
export function moveDocs(place, left) {
  const shown = shownDocs(), tab = focused()?.tab, at = shownPlace();
  if (!shown || place === at) return;
  const beside = terminalNear(shown.alone);
  if (place !== "tab" && !beside) return;
  const want = { ...left, from: place === "tab" && beside ? { place: at ?? pane(), session: beside.pane } : null };
  if (place === "tab") open("tab", want);
  else {
    setShared(HANDOFF, { ...want, at: Date.now() });
    if (shown.alone) run("tab.select", { id: beside.tab });
    // A page already beside it takes over, since two in one tab would both answer a command.
    if (!shown.alone || !within(beside.tab).some((p) => p.mod === "tc-docs")) split(place, beside.tab, beside.pane, { pane: beside.pane });
  }
  if (shown.alone) run("tab.close", { id: tab });
  else run("pane.close", { pane: shown.pane });
}

// One of the sidebar row's places. A page already on screen moves itself there, since only it
// knows where it's being read, and its own place puts it away as the row does.
export function openAt(place) {
  const at = shownPlace();
  if (!shownDocs()) open(place);
  else if (at === place) toggleDocs();
  else run(`tc-docs.move=${place}`);
}

// A pane's header says the mod's own name until the pane has one.
export function namePanes() {
  for (const { mod, name, pane } of panes()) if (mod === "tc-docs" && !name) run("pane.rename", { pane, name: "Docs" });
}

// What a tab says while a doc is read in it. A tab bar cuts a name at its end, so what tells one doc from
// another comes first.
const NAME_MAX = 32, LIST = "Docs";
export function tabName(title) {
  const name = title.replace(/^report:\s*(.+)$/i, "$1 report").replace(/^(?:an?|the)\s+(?!(?:or|and|vs\.?|versus|to)\s)([\p{L}\p{N}"“'`])/iu, (_all, first) => first.toUpperCase());
  const letters = Array.from(name); // Never half of an emoji, which Herdr would keep as another name.
  return letters.length > NAME_MAX ? `${letters.slice(0, NAME_MAX - 1).join("").trimEnd()}…` : name;
}

// For each tab the page has named, that name, and until Herdr says it the one before it too. `first` is
// what a tab not named yet was opened as. Any other name is someone's own and stays, "Docs" too.
const NAMED = "tc.docs.named";
const gave = (tab, first) => (shared(NAMED)?.[tab.id] ?? [first]).includes(tab.name);
const loadingTabs = () => machines().some((m) => m.layout === "loading");
function keepNamed(tabs, id, names) {
  // One not listed is gone only when its computer is there to list it. Another computer's name leads its tabs' ids.
  const open = new Set(tabs.map((one) => one.id)), away = machines().filter((m) => m.layout !== "ready").map((m) => (m.name ? `${m.name}/` : ""));
  const isAway = (one) => away.some((lead) => (lead ? one.startsWith(lead) : !one.includes("/"))), kept = Object.entries(shared(NAMED) ?? {}).filter(([one]) => open.has(one) || isAway(one));
  setShared(NAMED, { ...Object.fromEntries(kept), [id]: names });
}

// Names the tab `id`, which the page is in, for the doc it shows, or "Docs" with none. False once the page
// isn't in that tab any more. A tab of terminals that a page was put beside keeps its own name.
export function nameTab(id, title) {
  const tabs = allTabs(), tab = tabs.find((one) => one.id === id), held = within(id);
  if (!tab || !held.some((p) => p.mod === "tc-docs")) return false;
  const name = title ? tabName(title) : LIST, waits = (shared(WAITING) ?? []).find((wait) => wait.tab === id);
  const said = shared(NAMED)?.[id];
  if (said?.length > 1 && tab.name === said[0]) keepNamed(tabs, id, [tab.name]);
  if (tab.name === name || !(gave(tab, waits?.name ?? LIST) || (!tab.named && held.length === 1))) return true;
  // Herdr refuses while it can't reach the tab's computer. The page asks again until it's named.
  try { run("tab.rename", { id, name }); } catch { return true; }
  keepNamed(tabs, id, [name, tab.name]);
  return true;
}

const askForList = () => setShared(HANDOFF, { path: null, at: Date.now() });
// The page at its list, whatever it was left on: what needs you leads it.
export function openList() { if (shownDocs()) askForList(); else open(usual(), { path: null }); }

// The page at the activity log, with one entry open when `id` names it, and its whole report too.
export function openActivity(id = null, report = false) {
  const want = { activity: { id, report } };
  if (shownDocs()) setShared(HANDOFF, { ...want, at: Date.now() }); else open(usual(), want);
}

// The sidebar row opens the page as it was left and closes it again. In a tab of its own,
// where closing would close the tab, it goes to the list.
export function toggleDocs() {
  const shown = shownDocs();
  if (!shown) open();
  else if (shown.alone) askForList();
  // Closing it stops its script before it notes that the answers went, so they could go again.
  else if (pageSending()) notify({ title: "Docs is still sending your answers", body: "Close it once they've gone.", level: "info" });
  else run("pane.close", { pane: shown.pane });
}

// A doc an agent wants read gets a tab of its own at the end of the bar, named for the doc, and
// the person's screen stays where it is. One waits at a time: a newer one takes its place,
// unless it's the one being read.
const WAITING = "tc.docs.waiting";
const MAKING_MS = 5000;

// Herdr doesn't say which tab a command made, so it is the new one with the name and a page.
function found(wait) {
  if (wait.tab) return wait;
  const tabs = allTabs(), made = tabs.find((tab) => tab.name === wait.name && !wait.before.includes(tab.id) && within(tab.id).some((p) => p.mod === "tc-docs"));
  // The wait can end while the tab stays, and its name is still one Docs gave.
  if (made) keepNamed(tabs, made.id, [wait.name]);
  return made ? { key: wait.key, name: wait.name, tab: made.id } : wait;
}

// Closes the waiting tabs `over` says are finished with, never the one on screen, or one whose
// answers are going, since it would stop before it notes that they went. Closing a tab ends its
// terminals, so one the person renamed or put something in is theirs from then on.
export function tidyWaiting(over) {
  const tabs = allTabs(), all = shared(WAITING) ?? [];
  // Herdr has no tabs, or not all of them, while it starts.
  if (!all.length || !tabs.length || loadingTabs()) return;
  const kept = all.map(found).filter((wait) => {
    if (!wait.tab) return Date.now() - wait.at < MAKING_MS;
    const held = within(wait.tab);
    const tab = tabs.find((one) => one.id === wait.tab);
    if (!tab || !gave(tab, wait.name) || held.some((p) => p.mod !== "tc-docs")) return false;
    if (!held.length || wait.tab === focused()?.tab || sendUnderWay(wait) || !over(wait.key)) return true;
    run("tab.close", { id: wait.tab });
    return false;
  });
  if (JSON.stringify(kept) !== JSON.stringify(all)) setShared(WAITING, kept);
}

// Whether the doc at `path` waits in a tab that isn't the one on screen.
export function waitsOffScreen(path) {
  const wait = (shared(WAITING) ?? []).find((one) => fold(one.key) === fold(keyOf(slash(path))));
  return Boolean(wait?.tab) && wait.tab !== focused()?.tab;
}

export function waitWith(doc) {
  const name = tabName(doc.title);
  tidyWaiting((key) => key !== doc.key);
  const all = shared(WAITING) ?? [], at = Date.now();
  if (all.some((wait) => wait.key === doc.key)) return;
  const before = allTabs().map((tab) => tab.id);
  // The time gives each waiting tab a storage of its own, since Herdr keeps one per props.
  run("tab.new", { mod: "tc-docs", name, props: { waiting: doc.path, at }, focus: false });
  setShared(WAITING, [...all, { key: doc.key, name, at, before }]);
}

// A doc with a tab waiting for it opens there, which may be in another space.
export function openDoc(path, question = null) {
  const file = fold(slash(path)), tabs = allTabs();
  const waits = (shared(WAITING) ?? []).map(found).find((wait) => fold(wait.key.replace(/^~/, slash(home()))) === file && tabs.some((tab) => tab.id === wait.tab));
  if (!waits && !shownDocs()) return open(usual(), { path, question });
  setShared(HANDOFF, { path, question, from: waits ? openedFrom() : null, at: Date.now() });
  if (waits) run("tab.select", { id: waits.tab });
}
