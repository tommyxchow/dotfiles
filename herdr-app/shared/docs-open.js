// Opens the page that Home, Agents, Docs and Activity share (pages.js), in a tab of its own or next to the session in
// the shown tab so it can be read while the session works, as Settings > Look says. What to show travels through
// shared state, since a command only reaches a page on screen.

import { panes, spaces, machines, focused, run, shared, setShared, layoutOptions, home, notify } from "herdr";
import { DOC_FOLDERS, taskOf } from "./docs-page.js";
import { pageSending, sendUnderWay } from "./doc-answers.js";
import { HANDOFF, MOD, PAGES, askedFor, pageIn, pageOf, sayPage, shownPage, stillOpen } from "./pages.js";

export const slash = (p) => p.replace(/\\/g, "/");
export const folders = () => DOC_FOLDERS.map((d) => `${slash(home())}/${d}`);
export const keyOf = (path) => path.replace(slash(home()), "~");
const fold = (p) => (/^[a-z]:/i.test(p) ? p.toLowerCase() : p);
// Whether a file is one the page lists, and so can open there.
export const inDocs = (path) => taskOf(slash(path), slash(home())) !== null;

// The doc on screen, or last there, as { path, title, section, at }, so a session can look up what
// "this doc" means. Herdr keeps its shared state in shared.json, which any program can read.
export const HERE = "tc.docs.here";

// The page in the shown tab, as one pane of it or its only one.
export function shownDocs() {
  const here = panes().filter((p) => p.tab === focused()?.tab), page = here.find((p) => p.mod === MOD);
  return page ? { pane: page.pane, alone: here.length === 1 } : null;
}

// The places Settings > Look offers, as the menu at the page's top right names them.
export const PLACES = { tab: ["app-window", "In its own tab"], below: ["panel-bottom", "Below the terminal"], beside: ["panel-right", "Beside the terminal"] };
export const usual = () => layoutOptions().docs_open ?? "tab";
const pane = () => (usual() === "tab" ? "below" : usual()); // With nowhere to go back to.
// Asks the page in `tab` to show something, or the one about to be made with none. The tab says so at once, and its
// button lights with the press. `there` says that tab has a page already, so one made meanwhile leaves it alone.
const ask = (want, tab = null) => { setShared(HANDOFF, { there: within(tab).some((p) => p.mod === MOD), ...want, tab, at: Math.max(Date.now(), (shared(HANDOFF)?.at ?? 0) + 1) }); if (tab) sayPage(tab, askedFor(want)); };
const allTabs = () => spaces().flatMap((s) => s.tabs);
const within = (tab) => panes().filter((p) => p.tab === tab);
const here = () => new Set((spaces().find((s) => s.active)?.tabs ?? []).map((tab) => tab.id));

// For each tab with a page: the place it took and the terminal it's beside, or the one it was beside
// or opened from before it got that tab, which is where its button takes it.
const PLACED = "tc.docs.placed";
const placed = () => shared(PLACED)?.[focused()?.tab] ?? null;
function keepPlaced(tab, at) {
  setShared(PLACED, { ...stillOpen(shared(PLACED)), [tab]: at });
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
export function shownPlace() {
  const shown = shownDocs(), at = placed();
  if (shown?.alone) return "tab";
  return shown && within(focused()?.tab).some((p) => p.pane === at?.session) ? at.place : null;
}
export function canOpen(place) {
  const shown = shownDocs();
  return place === "tab" || !shown || terminalNear(shown.alone) !== null;
}

function split(place, tab, session, beside = {}) {
  run("pane.split", { direction: place === "beside" ? "right" : "down", mod: MOD, ...beside });
  if (session) run("pane.focus", { pane: session });
  keepPlaced(tab, { place, session: session ?? beside.pane ?? null });
}

// The terminal a tab of its own is opened from.
function openedFrom() {
  const session = (panes().find((p) => p.terminal && p.pane === focused()?.pane) ?? terminalNear(false))?.pane;
  return session ? { session } : null;
}

// Beside a session the page takes a pane and the session keeps the keyboard. A tab with only the
// page in it is reused when this space has one. `want` is what to show.
function open(place, want) {
  if (place !== "tab") { ask({ from: null, ...want }, focused()?.tab); split(place, focused()?.tab, focused()?.pane); return; }
  inTab(ownTab(askedFor(want)), want);
}
// In `tab`, or in a new one with none.
function inTab(tab, want) {
  ask({ from: openedFrom(), ...want }, tab);
  if (tab) run("tab.select", { id: tab });
  else run("tab.new", { mod: MOD, name: pageOf(askedFor(want)).name });
}
// A tab the command palette just made for `page` goes to the one this space has already, so there's never a second.
export function giveWay(page) {
  const tab = focused()?.tab, other = ownTab(page);
  if (!other) return;
  ask(page === "docs" ? { path: null } : { page }, other); // Docs is its list here too.
  run("tab.select", { id: other }); run("tab.close", { id: tab });
}

// Home was a mod of its own until 12/2026, and Herdr keeps its panes after the mod is gone. Each gives its place to this
// page, once. This can go when every computer has had an install since.
// Each is replaced once, since one Herdr asks about before closing is still there a second later. One it won't replace
// now is tried again, and said once.
const retired = new Set(), refused = new Set();
export function retireHome() {
  for (const { pane: old, tab } of panes().filter((p) => p.mod === "tc-home" && !retired.has(p.pane))) {
    try { replace(old, tab); } catch (e) { if (!refused.has(old)) console.log(`tc-docs: the old Home in ${tab} stays: ${e?.message ?? e}`); } // Its computer can be out of reach.
    if (!retired.has(old)) refused.add(old);
  }
}
// The new page knows it's Home by its tab: from the name of one of its own, and from what's noted for a half.
function replace(old, tab) {
  const held = within(tab), beside = held.find((p) => p.terminal), here = tab === focused()?.tab;
  // A space with the page in a tab already has a Home: another would be a second one, with nothing to say which is which.
  const space = spaces().find((s) => s.tabs.some((one) => one.id === tab)), other = held.length === 1 && pageTabs(space).find((one) => one !== tab);
  if (other) { if (here) { ask({ page: "home" }, other); run("tab.select", { id: other }); } retired.add(old); run("tab.close", { id: tab }); return; }
  if (held.length === 1) { run("tab.new", { mod: MOD, name: "Home", space: space?.id, focus: here }); retired.add(old); run("tab.close", { id: tab }); return; }
  if (held.some((p) => p.mod === MOD)) { retired.add(old); run("pane.close", { pane: old }); return; }
  // Made first, since Herdr can refuse, and out of the old one's place. Split across the way that one was put there, it has
  // the place to itself once the old one closes: split the same way, it would share that room with the terminal.
  const place = shared("tc.home.placed")?.[tab] === "below" ? "below" : "beside";
  run("pane.split", { direction: place === "beside" ? "down" : "right", mod: MOD, pane: old });
  retired.add(old);
  sayPage(tab, "home"); keepPlaced(tab, { place, session: beside?.pane ?? null });
  run("pane.close", { pane: old });
  if (here && beside) run("pane.focus", { pane: beside.pane });
}
// The tabs of `space` with only the page in them. One that waits with a doc is that doc's.
function pageTabs(space) {
  const waits = new Set((shared(WAITING) ?? []).map((wait) => wait.tab)), all = panes();
  return (space?.tabs ?? []).map((tab) => tab.id).filter((id) => { const held = all.filter((p) => p.tab === id); return !waits.has(id) && held.length === 1 && held[0].mod === MOD; });
}
// The one a press for `page` goes to from another tab of this space, or null: one on that page already, so it never
// makes a second, or else the first.
function ownTab(page) {
  const others = pageTabs(spaces().find((s) => s.active)).filter((id) => id !== focused()?.tab);
  return others.find((id) => pageIn(id) === page) ?? others[0] ?? null;
}

// Home and Agents say the same wherever they are, so a space's second one is only a tab to get lost in: a press on Home
// in the Docs tab makes one. It closes once it's out of sight, never the one on screen, one someone named, or any while
// an answer goes. Docs and Activity stay, since two of those can be two things being read.
const ONE_OF = ["home", "agents"], stuck = new Set();
export function tidyTwins() {
  if (pageSending() || loadingTabs()) return;
  for (const space of spaces()) for (const page of ONE_OF) {
    const twins = pageTabs(space).filter((id) => pageIn(id) === page), keep = twins.find((id) => id === focused()?.tab) ?? twins[0];
    for (const id of twins) if (id !== keep && !stuck.has(id) && gave(space.tabs.find((tab) => tab.id === id), [pageOf(page).name])) {
      // Asked once: Herdr can refuse, or ask before it closes one.
      stuck.add(id);
      try { run("tab.close", { id }); } catch { /* It stays, and is only one tab too many. */ }
    }
  }
}

// Moves the page on screen. Herdr can't move a mod's pane, so another page opens and this one closes. `left` says what
// it showed, and for a doc where in it.
export function moveDocs(place, left) {
  const shown = shownDocs(), tab = focused()?.tab, at = shownPlace();
  if (!shown || place === at) return;
  const beside = terminalNear(shown.alone);
  if (place !== "tab" && !beside) return;
  const want = { ...left, from: place === "tab" && beside ? { place: at ?? pane(), session: beside.pane } : null };
  if (place === "tab") open("tab", want);
  else {
    ask(shown.alone ? want : { ...want, there: false }, beside.tab); // The page there now is the one that closes.
    if (shown.alone) run("tab.select", { id: beside.tab });
    // A page already beside it takes over, since two in one tab would both answer a command.
    if (!shown.alone || !within(beside.tab).some((p) => p.mod === MOD)) split(place, beside.tab, beside.pane, { pane: beside.pane });
  }
  if (shown.alone) run("tab.close", { id: tab });
  else run("pane.close", { pane: shown.pane });
}

// A pane's header says the mod's own name until the pane has one, and then the page in it, unless someone named it.
export function namePanes() {
  const ours = new Set(PAGES.map((page) => page.name));
  for (const { mod, name, pane, tab } of panes()) if (mod === MOD && (!name || ours.has(name))) {
    const says = pageOf(pageIn(tab))?.name ?? LIST;
    if (name !== says) try { run("pane.rename", { pane, name: says }); } catch { /* As for a tab's, below: asked again until it's named. */ }
  }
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
// what a tab not named yet can have been opened as. Any other name is someone's own and stays, "Docs" too.
const NAMED = "tc.docs.named";
const gave = (tab, first) => (shared(NAMED)?.[tab.id] ?? first).includes(tab.name);
const loadingTabs = () => machines().some((m) => m.layout === "loading");
const keepNamed = (id, names) => setShared(NAMED, { ...stillOpen(shared(NAMED)), [id]: names });

// Names the tab `id`, which the page is in, for the doc it shows, or else for the page. False once the page
// isn't in that tab any more. A tab of terminals that a page was put beside keeps its own name.
export function nameTab(id, title, page = "docs") {
  const tabs = allTabs(), tab = tabs.find((one) => one.id === id), held = within(id);
  if (!tab || !held.some((p) => p.mod === MOD)) return false;
  const name = title ? tabName(title) : pageOf(page).name, waits = (shared(WAITING) ?? []).find((wait) => wait.tab === id);
  const said = shared(NAMED)?.[id];
  if (said?.length > 1 && tab.name === said[0]) keepNamed(id, [tab.name]);
  if (tab.name === name || !(gave(tab, waits ? [waits.name] : PAGES.map((one) => one.name)) || (!tab.named && held.length === 1))) return true;
  // Herdr refuses while it can't reach the tab's computer. The page asks again until it's named.
  try { run("tab.rename", { id, name }); } catch { return true; }
  keepNamed(id, [name, tab.name]);
  return true;
}

const askForList = () => ask({ path: null }, focused()?.tab);
// The page at Docs' list, whatever it was left on: what needs you leads it.
export function openList() { if (shownDocs()) askForList(); else open(usual(), { path: null }); }

// The page at the activity log, with one entry open when `id` names it, and its whole report too.
export function openActivity(id = null, report = false) {
  const want = { activity: { id, report } };
  if (shownDocs()) ask(want, focused().tab); else open(usual(), want);
}

// One of the four pages, in place of what the page on screen shows. Docs is always its list, whatever it was left on: the
// doc is one press on its tab or on Back away.
export function openPage(page) {
  if (page === "docs") return openList();
  if (shownDocs()) ask({ page }, focused().tab); else open(usual(), { page });
}

// One of them as a tab, wherever pages usually open: the one this space has on that page already, or else a new one, so no
// other page gives up its tab. Docs is always its list, since the menu says Docs and not a doc.
export function openPageTab(page) {
  const has = pageTabs(spaces().find((s) => s.active)).filter((id) => pageIn(id) === page), docs = page === "docs";
  if (!has.includes(focused()?.tab)) inTab(has[0] ?? null, docs ? { path: null } : { page });
  else if (docs) askForList();
}

// A button's press shows its page and never closes one, so the same press always does the same.
export function pressPage(page) { if (page === "docs" || !shownDocs() || shownPage() !== page) openPage(page); }

// Whether the page in `tab`, or in the shown one, shares it with something else.
export const onHalf = (tab) => within(tab ?? focused()?.tab).length > 1;
// The × of a page on half the window, which closes that half.
export function closeHalf() {
  const shown = shownDocs();
  if (!shown || shown.alone) return;
  // Closing it stops its script before it notes that the answers went, so they could go again.
  if (pageSending()) notify({ title: "Docs is still sending", body: "Close it once that's done.", level: "info" });
  else run("pane.close", { pane: shown.pane });
}

// A doc an agent wants read gets a tab of its own at the end of the bar, named for the doc, and
// the person's screen stays where it is. One waits at a time: a newer one takes its place,
// unless it's the one being read.
const WAITING = "tc.docs.waiting";
const MAKING_MS = 5000;

// The docs a tab waits with: the one it was made for, and then whichever are open in it (`waitsWith`).
const waitsFor = (wait) => [wait.key, ...(wait.also ?? [])].filter(Boolean);
// The page of a waiting tab says which docs are open in it, so the tab stays until each is dealt with, and which one it
// shows, so another tab that waits with only that one isn't needed. `at` is when the tab was made, which its page knows
// before it can tell its `tab`.
export function waitsWith({ at, tab }, open, shown) {
  const all = shared(WAITING) ?? [], mine = all.find((wait) => (at && wait.at === at) || (tab && wait.tab === tab));
  if (!mine) return;
  const [key = null, ...also] = open, next = all.map((wait) => (wait === mine ? { ...wait, key, also } : waitsFor(wait).join() === shown ? { ...wait, replaced: true } : wait));
  if (JSON.stringify(next) !== JSON.stringify(all)) setShared(WAITING, next);
}
// Whether the doc was opened after `since`, with a page still on screen.
export function openedSince(doc, since) {
  const want = shared(HANDOFF), here = shared(HERE), is = (path) => path && fold(slash(path)) === fold(doc.path);
  return Boolean(shownDocs()) && ((is(want?.path) && want.at >= since) || (is(here?.path) && Date.parse(here.at) >= since));
}

// Herdr doesn't say which tab a command made, so it is the new one with the name and a page.
function found(wait) {
  if (wait.tab) return wait;
  const tabs = allTabs(), made = tabs.find((tab) => tab.name === wait.name && !wait.before.includes(tab.id) && within(tab.id).some((p) => p.mod === MOD));
  // The wait can end while the tab stays, and its name is still one Docs gave.
  if (made) keepNamed(made.id, [wait.name]);
  if (!made) return wait;
  const { before, ...kept } = wait;
  return { ...kept, tab: made.id };
}

// Closes the waiting tabs `over` says are finished with, never the one on screen, or any while its doc's answers
// or something from a page are going, since that page would stop before it notes that they went: another doc can
// have been opened in the tab, and nothing says which page is sending. Closing a tab ends its
// terminals, so one the person renamed or put something in is theirs from then on. `newer` is for a doc that takes the
// place of those: one kept for another doc's send, or for words of its own that haven't gone, is `replaced`, and goes after
// them unless it's read meanwhile. `holds` says whether a doc has such words.
export function tidyWaiting(over, newer = false, holds = () => false) {
  const tabs = allTabs(), all = shared(WAITING) ?? [];
  // Herdr has no tabs, or not all of them, while it starts.
  if (!all.length || !tabs.length || loadingTabs()) return;
  const sending = pageSending(), kept = all.map(found).flatMap((wait) => {
    if (!wait.tab) return Date.now() - wait.at < MAKING_MS ? [wait] : [];
    const held = within(wait.tab);
    const tab = tabs.find((one) => one.id === wait.tab);
    if (!tab || !gave(tab, [wait.name]) || held.some((p) => p.mod !== MOD)) return [];
    const { replaced, ...own } = wait;
    if (wait.tab === focused()?.tab) return [own];
    if (!held.length || !(replaced || waitsFor(wait).every(over))) return [wait];
    // Its own send can still fail, and only its page says so.
    if (waitsFor(wait).some((key) => sendUnderWay({ key }))) return [wait];
    if (sending || waitsFor(wait).some(holds)) return [newer ? { ...wait, replaced: true } : wait];
    // One Herdr won't close now is tried again, and holds nothing else up meanwhile.
    try { run("tab.close", { id: wait.tab }); } catch { return [wait]; }
    return [];
  });
  if (JSON.stringify(kept) !== JSON.stringify(all)) setShared(WAITING, kept);
}

// Whether the doc at `path` waits in a tab that isn't the one on screen.
export function waitsOffScreen(path) {
  const wait = (shared(WAITING) ?? []).find((one) => waitsFor(one).some((key) => fold(key) === fold(keyOf(slash(path)))));
  return Boolean(wait?.tab) && wait.tab !== focused()?.tab;
}

export function waitWith(doc, holds) {
  const name = tabName(doc.title);
  tidyWaiting((key) => key !== doc.key, true, holds);
  const all = shared(WAITING) ?? [], at = Date.now();
  const waits = all.find((wait) => waitsFor(wait).includes(doc.key));
  if (waits) { if (waits.replaced) setShared(WAITING, all.map((wait) => (wait === waits ? { ...wait, replaced: false } : wait))); return; }
  const before = allTabs().map((tab) => tab.id);
  // The time gives each waiting tab a storage of its own, since Herdr keeps one per props.
  run("tab.new", { mod: MOD, name, props: { waiting: doc.path, at }, focus: false });
  setShared(WAITING, [...all, { key: doc.key, name, at, before }]);
}

// A doc with a tab waiting for it opens there, which may be in another space.
export function openDoc(path, question = null) {
  const file = fold(slash(path)), tabs = allTabs();
  const waits = (shared(WAITING) ?? []).map(found).find((wait) => waitsFor(wait).some((key) => fold(key.replace(/^~/, slash(home()))) === file) && tabs.some((tab) => tab.id === wait.tab));
  if (!waits && !shownDocs()) return open(usual(), { path, question });
  ask({ path, question, from: waits ? openedFrom() : null }, waits?.tab ?? focused()?.tab);
  if (waits) run("tab.select", { id: waits.tab });
}
