// Opens the Docs page next to the session in the shown tab, so it can be read while the
// session works, or in a tab of its own, as Settings > Look says. What to show travels through
// shared state, since a command only reaches a page on screen.

import { panes, spaces, machines, focused, run, shared, setShared, layoutOptions, home } from "herdr";
import { DOC_FOLDERS, taskOf } from "./docs-page.js";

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

// Beside a session the page takes a pane and the session keeps the keyboard. A tab of its own
// is reused when this space has one.
function open() {
  const place = layoutOptions().docs_open ?? "below";
  if (place === "tab") {
    const tabs = new Set((spaces().find((s) => s.active)?.tabs ?? []).map((tab) => tab.id));
    const waits = new Set((shared(WAITING) ?? []).map((wait) => wait.tab));
    const tab = panes().find((p) => p.mod === "tc-docs" && tabs.has(p.tab) && !waits.has(p.tab))?.tab;
    if (tab) run("tab.select", { id: tab });
    else run("tab.new", { mod: "tc-docs", name: "Docs" });
    return;
  }
  const session = focused()?.pane;
  run("pane.split", { direction: place === "beside" ? "right" : "down", mod: "tc-docs" });
  if (session) run("pane.focus", { pane: session });
}

// A pane's header says the mod's own name until the pane has one.
export function namePanes() {
  for (const { mod, name, pane } of panes()) if (mod === "tc-docs" && !name) run("pane.rename", { pane, name: "Docs" });
}

// The sidebar row opens the page as it was left and closes it again. In a tab of its own,
// where closing would close the tab, it goes to the list.
export function toggleDocs() {
  const shown = shownDocs();
  if (!shown) open();
  else if (shown.alone) setShared(HANDOFF, { path: null, at: Date.now() });
  else run("pane.close", { pane: shown.pane });
}

// A doc an agent wants read gets a tab of its own at the end of the bar, named for the doc, and
// the person's screen stays where it is. One waits at a time: a newer one takes its place,
// unless it's the one being read.
const WAITING = "tc.docs.waiting";
const NAME_MAX = 32, MAKING_MS = 5000;
const allTabs = () => spaces().flatMap((s) => s.tabs);
const within = (tab) => panes().filter((p) => p.tab === tab);

// Herdr doesn't say which tab a command made, so it is the new one with the name and a page.
function found(wait) {
  if (wait.tab) return wait;
  const made = allTabs().find((tab) => tab.name === wait.name && !wait.before.includes(tab.id) && within(tab.id).some((p) => p.mod === "tc-docs"));
  return made ? { key: wait.key, name: wait.name, tab: made.id } : wait;
}

// Closes the waiting tabs `over` says are finished with, never the one on screen. Closing a
// tab ends its terminals, so one the person renamed or put something in is theirs from then on.
export function tidyWaiting(over) {
  const tabs = allTabs(), all = shared(WAITING) ?? [];
  // Herdr has no tabs, or not all of them, while it starts.
  if (!all.length || !tabs.length || machines().some((m) => m.layout === "loading")) return;
  const kept = all.map(found).filter((wait) => {
    if (!wait.tab) return Date.now() - wait.at < MAKING_MS;
    const held = within(wait.tab);
    if (tabs.find((tab) => tab.id === wait.tab)?.name !== wait.name || held.some((p) => p.mod !== "tc-docs")) return false;
    if (!held.length || wait.tab === focused()?.tab || !over(wait.key)) return true;
    run("tab.close", { id: wait.tab });
    return false;
  });
  if (JSON.stringify(kept) !== JSON.stringify(all)) setShared(WAITING, kept);
}

export function waitWith(doc) {
  const name = doc.title.length > NAME_MAX ? `${doc.title.slice(0, NAME_MAX - 1).trimEnd()}…` : doc.title;
  tidyWaiting((key) => key !== doc.key);
  const all = shared(WAITING) ?? [], at = Date.now();
  if (all.some((wait) => wait.key === doc.key)) return;
  const before = allTabs().map((tab) => tab.id);
  // The time gives each waiting tab a storage of its own, since Herdr keeps one per props.
  run("tab.new", { mod: "tc-docs", name, props: { waiting: doc.path, at }, focus: false });
  setShared(WAITING, [...all, { key: doc.key, name, at, before }]);
}

// A doc with a tab waiting for it opens there, which may be in another space.
export function openDoc(path) {
  setShared(HANDOFF, { path, at: Date.now() });
  const file = fold(slash(path)), tabs = allTabs();
  const waits = (shared(WAITING) ?? []).map(found).find((wait) => fold(wait.key.replace(/^~/, slash(home()))) === file && tabs.some((tab) => tab.id === wait.tab));
  if (waits) run("tab.select", { id: waits.tab });
  else if (!shownDocs()) open();
}
