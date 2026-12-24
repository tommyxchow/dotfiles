// Opens the page that Home, Agents, Docs and Activity share (pages.js), in a tab of its own or next to the session in
// the shown tab so it can be read while the session works, as Settings > Look says. What to show travels through
// shared state, since a command only reaches a page on screen.

import {
  appHome,
  exec,
  panes,
  spaces,
  machines,
  focused,
  run,
  shared,
  setShared,
  layoutOptions,
  home,
  notify,
} from "herdr";
import { DOC_FOLDERS, taskOf } from "./docs-page.js";
import { pageSending } from "./doc-answers.js";
import { leftIn, sayDoc, titleAt } from "./doc-tab.js";
import {
  HANDOFF,
  MOD,
  NAMED,
  PAGES,
  askedFor,
  gave,
  pageIn,
  pageOf,
  sayPage,
  shownPage,
  stillOpen,
  turnBar,
} from "./pages.js";

export const slash = (p) => p.replace(/\\/g, "/");
export const folders = () => DOC_FOLDERS.map((d) => `${slash(home())}/${d}`);
export const keyOf = (path) => path.replace(slash(home()), "~");
// Whether a file is one the page lists, and so can open there.
export const inDocs = (path) => taskOf(slash(path), slash(home())) !== null;

// The doc on screen, or last there, as { path, title, section, at }, so a session can look up what
// "this doc" means. Herdr keeps its shared state in shared.json, which any program can read.
export const HERE = "tc.docs.here";

// The page in the shown tab, as one pane of it or its only one.
export function shownDocs() {
  const here = panes().filter((p) => p.tab === focused()?.tab),
    page = here.find((p) => p.mod === MOD);
  return page ? { pane: page.pane, alone: here.length === 1 } : null;
}

// The places Settings > Look offers, as the menu at the page's top right names them.
export const PLACES = {
  tab: ["app-window", "In its own tab"],
  below: ["panel-bottom", "Below"],
  beside: ["panel-right", "To the right"],
};
export const usual = () => layoutOptions().docs_open ?? "tab";
const pane = () => (usual() === "tab" ? "below" : usual()); // With nowhere to go back to.
// Asks the page in `tab` to show something, or the one about to be made with none. The tab says so at once, and its
// button lights with the press. `there` says that tab has a page already, so one made meanwhile leaves it alone.
const ask = (want, tab = null) => {
  setShared(HANDOFF, {
    there: within(tab).some((p) => p.mod === MOD),
    ...want,
    tab,
    at: Math.max(Date.now(), (shared(HANDOFF)?.at ?? 0) + 1),
  });
  if (tab && !want.stays) {
    sayPage(tab, askedFor(want));
    if (!want.path) turnBar(tab, askedFor(want));
    if (askedFor(want) === "docs")
      sayDoc(tab, { path: want.path, title: want.path && titleAt(want.path), left: leftIn(tab) });
  }
};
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
  const tabs = here(),
    near = panes().filter((p) => p.terminal && (anywhere ? tabs.has(p.tab) : p.tab === focused()?.tab));
  return near.find((p) => p.pane === placed()?.session) ?? near[0] ?? null;
}

// Where the page in the shown tab is, or null with none there or one put there some other way.
export function shownPlace() {
  const shown = shownDocs(),
    at = placed();
  if (shown?.alone) return "tab";
  return shown && within(focused()?.tab).some((p) => p.pane === at?.session) ? at.place : null;
}
// Why the page can't go to `place` now, or null where it can.
export function whyNot(place) {
  const shown = shownDocs();
  if (place === "tab" || !shown || terminalNear(shown.alone)) return null;
  return shown.alone ? "This space has no terminal to put it next to" : "This tab has no terminal to put it next to";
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
  if (place !== "tab") {
    ask({ from: null, ...want }, focused()?.tab);
    split(place, focused()?.tab, focused()?.pane);
    return;
  }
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
  const tab = focused()?.tab,
    other = ownTab(page);
  if (!other) return;
  ask(page === "docs" ? { path: null } : { page }, other); // Docs is its list here too.
  run("tab.select", { id: other });
  run("tab.close", { id: tab });
}

// Home was a mod of its own until 12/2026, and Herdr keeps its panes after the mod is gone. Each gives its place to this
// page, once. This can go when every computer has had an install since.
// Each is replaced once, since one Herdr asks about before closing is still there a second later. One it won't replace
// now is tried again, and said once.
const retired = new Set(),
  refused = new Set();
export function retireHome() {
  for (const { pane: old, tab } of panes().filter((p) => p.mod === "tc-home" && !retired.has(p.pane))) {
    try {
      replace(old, tab);
    } catch (e) {
      if (!refused.has(old)) console.log(`tc-docs: the old Home in ${tab} stays: ${e?.message ?? e}`);
    } // Its computer can be out of reach.
    if (!retired.has(old)) refused.add(old);
  }
}
// The new page knows it's Home by its tab: from the name of one of its own, and from what's noted for a half.
function replace(old, tab) {
  const held = within(tab),
    beside = held.find((p) => p.terminal),
    here = tab === focused()?.tab;
  // A space with the page in a tab already has a Home: another would be a second one, with nothing to say which is which.
  const space = spaces().find((s) => s.tabs.some((one) => one.id === tab)),
    other = held.length === 1 && pageTabs(space).find((one) => one !== tab);
  if (other) {
    if (here) {
      ask({ page: "home" }, other);
      run("tab.select", { id: other });
    }
    retired.add(old);
    run("tab.close", { id: tab });
    return;
  }
  if (held.length === 1) {
    run("tab.new", { mod: MOD, name: "Home", space: space?.id, focus: here });
    retired.add(old);
    run("tab.close", { id: tab });
    return;
  }
  if (held.some((p) => p.mod === MOD)) {
    retired.add(old);
    run("pane.close", { pane: old });
    return;
  }
  // Made first, since Herdr can refuse, and out of the old one's place. Split across the way that one was put there, it has
  // the place to itself once the old one closes: split the same way, it would share that room with the terminal.
  const place = shared("tc.home.placed")?.[tab] === "below" ? "below" : "beside";
  run("pane.split", { direction: place === "beside" ? "down" : "right", mod: MOD, pane: old });
  retired.add(old);
  sayPage(tab, "home");
  keepPlaced(tab, { place, session: beside?.pane ?? null });
  run("pane.close", { pane: old });
  if (here && beside) run("pane.focus", { pane: beside.pane });
}
// The tabs of `space` with only the page in them.
function pageTabs(space) {
  const all = panes();
  return (space?.tabs ?? [])
    .map((tab) => tab.id)
    .filter((id) => {
      const held = all.filter((p) => p.tab === id);
      return held.length === 1 && held[0].mod === MOD;
    });
}
// The one a press for `page` goes to from another tab of this space, or null: one on that page already, so it never
// makes a second, or else the first.
function ownTab(page) {
  const others = pageTabs(spaces().find((s) => s.active)).filter((id) => id !== focused()?.tab);
  return others.find((id) => pageIn(id) === page) ?? others[0] ?? null;
}

// Each page is the same wherever it is, and every Docs has the same docs open, so a space's second one is only a tab to get
// lost in: a press on Home in the Docs tab makes one. It closes once it's out of sight, never the one on screen, one someone
// named, or any while an answer goes.
const stuck = new Set();
export function tidyTwins() {
  if (pageSending() || loadingTabs()) return;
  for (const space of spaces())
    for (const { id: page } of PAGES) {
      const twins = pageTabs(space).filter((id) => pageIn(id) === page),
        keep = twins.find((id) => id === focused()?.tab) ?? twins[0];
      for (const id of twins)
        if (
          id !== keep &&
          !stuck.has(id) &&
          gave(
            space.tabs.find((tab) => tab.id === id),
            [pageOf(page).name],
          )
        ) {
          // Asked once: Herdr can refuse, or ask before it closes one.
          stuck.add(id);
          try {
            run("tab.close", { id });
          } catch {
            /* It stays, and is only one tab too many. */
          }
        }
    }
}

// Moves the page on screen. Herdr can't move a mod's pane, so another page opens and this one closes. `left` says what
// it showed, and for a doc where in it, and `shape` which half it looks like, since one can have been dragged since its place was noted.
export function moveDocs(place, left, shape) {
  const shown = shownDocs(),
    tab = focused()?.tab,
    at = shownPlace();
  if (!shown || (place === at && (place === "tab" || place === shape))) return;
  const beside = terminalNear(shown.alone);
  if (place !== "tab" && !beside) return;
  const want = { ...left, from: place === "tab" && beside ? { place: at ?? pane(), session: beside.pane } : null };
  if (place === "tab") open("tab", want);
  else {
    ask(shown.alone ? want : { ...want, there: false }, beside.tab); // The page there now is the one that closes.
    if (shown.alone) run("tab.select", { id: beside.tab });
    // A page already beside it takes over, since two in one tab would both answer a command.
    if (!shown.alone || !within(beside.tab).some((p) => p.mod === MOD))
      split(place, beside.tab, beside.pane, { pane: beside.pane });
  }
  if (shown.alone) run("tab.close", { id: tab });
  else run("pane.close", { pane: shown.pane });
}

// A pane's header says the mod's own name until the pane has one, and then the page in it, unless someone named it.
export function namePanes() {
  const ours = new Set(PAGES.map((page) => page.name));
  for (const { mod, name, pane, tab } of panes())
    if (mod === MOD && (!name || ours.has(name))) {
      const says = pageOf(pageIn(tab))?.name ?? LIST;
      if (name !== says)
        try {
          run("pane.rename", { pane, name: says });
        } catch {
          /* As for a tab's, below: asked again until it's named. */
        }
    }
}

// A page beside a terminal has no handle of Herdr's (no-handle.mjs says why). Each is asked for once, since where it fails the
// handle only stays. A space on another computer keeps its tabs there, so its pages keep theirs.
const asked = new Set();
export async function dropHandles() {
  const has = panes().filter((p) => p.mod === MOD && p.movable && !asked.has(p.pane));
  if (!has.length) return;
  const away = new Set(
      spaces()
        .filter((space) => space.machine)
        .flatMap((space) => space.tabs.map((tab) => tab.id)),
    ),
    ours = has.filter((p) => !away.has(p.tab)).map((p) => p.pane);
  if (!ours.length) return;
  for (const one of ours) asked.add(one);
  try {
    const { code, stderr } = await exec("node", [`${appHome()}/mods/tc-docs/no-handle.mjs`, ...ours], {
      timeout: 12000,
    });
    if (code !== 0) throw new Error(String(stderr).trim());
  } catch (err) {
    console.log(`tc-docs: the drag handle stays: ${err?.message ?? err}`);
  }
}

const LIST = "Docs";

const loadingTabs = () => machines().some((m) => m.layout === "loading");
const keepNamed = (id, names) => setShared(NAMED, { ...stillOpen(shared(NAMED)), [id]: names });

// Names the tab `id`, which the page is in, for the page it shows. False once the page isn't in that tab any more. A tab of
// terminals that a page was put beside keeps its own name.
export function nameTab(id, page) {
  const tabs = allTabs(),
    tab = tabs.find((one) => one.id === id),
    held = within(id);
  if (!tab || !held.some((p) => p.mod === MOD)) return false;
  const { name } = pageOf(page),
    said = shared(NAMED)?.[id];
  if (said?.length > 1 && tab.name === said[0]) keepNamed(id, [tab.name]);
  if (tab.name === name || !(gave(tab) || (!tab.named && held.length === 1))) return true;
  // Herdr refuses while it can't reach the tab's computer. The page asks again until it's named.
  try {
    run("tab.rename", { id, name });
  } catch {
    return true;
  }
  keepNamed(id, [name, tab.name]);
  return true;
}

const askForList = () => ask({ path: null }, focused()?.tab);
// The page at Docs' list, whatever it was left on: what needs you leads it.
export function openList() {
  if (shownDocs()) askForList();
  else open(usual(), { path: null });
}

// The page at the activity log, with one entry open when `id` names it, and its whole report too.
export function openActivity(id = null, report = false) {
  const want = { activity: { id, report } };
  if (shownDocs()) ask(want, focused().tab);
  else open(usual(), want);
}

// One of the four pages, in place of what the page on screen shows. Docs is always its list, whatever it was left on: the
// doc is one press on its tab or on Back away.
export function openPage(page) {
  if (page === "docs") return openList();
  if (shownDocs()) ask({ page }, focused().tab);
  else open(usual(), { page });
}

// One of them as a tab, wherever pages usually open: the one this space has on that page already, or else a new one, so no
// other page gives up its tab. Docs is always its list, since the menu says Docs and not a doc.
export function openPageTab(page) {
  const has = pageTabs(spaces().find((s) => s.active)).filter((id) => pageIn(id) === page),
    docs = page === "docs";
  if (!has.includes(focused()?.tab)) inTab(has[0] ?? null, docs ? { path: null } : { page });
  else if (docs) askForList();
}

// A picture, big over the page that's on screen, or over Home with none.
export function openPicture(path) {
  const want = { picture: path, page: shownPage() ?? "home" };
  if (shownDocs()) ask({ ...want, stays: true }, focused().tab);
  else open(usual(), want);
}

// A button's press shows its page and never closes one, so the same press always does the same.
export function pressPage(page) {
  if (page === "docs" || !shownDocs() || shownPage() !== page) openPage(page);
}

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

// The page in `tab`, back in front, turns to the doc its tab named meanwhile (doc-tab.js).
export const turnTo = (tab, path) => ask({ path, from: null }, tab);

export function openDoc(path, question = null) {
  if (shownDocs()) ask({ path, question, from: null }, focused()?.tab);
  else open(usual(), { path, question });
}
