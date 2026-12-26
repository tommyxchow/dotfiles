// Opens Home, Agents, Docs and Activity (pages.js). One that's up in the shown tab is gone to there. Else the page you used last
// there turns to it, and with none up it opens in a tab of its own or next to the session, so it can be read while that works,
// wherever the menu on a page last put one. `openAt` puts one on the side you pick. What to show is told (`makeRequest`), since a command only
// reaches a page on screen.

import { layout, machines, focused, run, home, notify } from "herdr";
import { panes, setShared, shared, spaces } from "./one-read.js";
import { folders, keyOf, slash } from "./doc-paths.js";
import { taskOf } from "./docs-page.js";
import { pageSending } from "./doc-answers.js";
import { leftIn, sayDoc, titleAt } from "./doc-tab.js";
import { windowTall } from "./motion.js";
import { takeOver } from "./once-in-settings.js";
import { findNode } from "./sidebar.js";
import {
  makeRequest,
  request,
  BAR,
  MOD,
  NAMED,
  PAGES,
  askedFor,
  dropKey,
  gave,
  newKey,
  noteAt,
  noteOn,
  pageAt,
  pageIn,
  pageOf,
  pagesIn,
  sayPage,
  sayUsed,
  shownPage,
  stillThere,
  tabOf,
  tradeNotes,
  turnBar,
  usedIn,
} from "./pages.js";
import { toldKept } from "./tell.js";
import { helper } from "./where.js";

// Whether a file is one the page lists, and so can open there.
export const inDocs = (path) => taskOf(slash(path), slash(home())) !== null;

// The doc on screen, or last there, as { path, title, section, at }, so a session can look up what
// "this doc" means. Herdr keeps its shared state in shared.json, which any program can read.
export const HERE = "tc.docs.here";

// Where a page can go, as the menu at its top right and a right click on its button name them. The one picked in that menu is where
// they open from then on.
export const PLACES = {
  tab: ["app-window", "In its own tab"],
  below: ["panel-bottom", "Below"],
  above: ["panel-top", "Above"],
  beside: ["panel-right", "To the right"],
  left: ["panel-left", "To the left"],
};
// Which way Herdr splits for each side. It only splits to the right or down, so for the other two the new page and what it's beside
// change places.
const SIDES = {
  beside: { direction: "right" },
  left: { direction: "right", swap: true },
  below: { direction: "down" },
  above: { direction: "down", swap: true },
};
const OPENS = "tc.docs.opens-in";
export const usual = () => (shared(OPENS) in PLACES ? shared(OPENS) : "tab");
export const setUsual = (place) => setShared(OPENS, place);
export const takeOverPlace = () => takeOver(OPENS, ({ docs_open: place }) => place ?? "tab");
const side = () => (usual() === "tab" ? "below" : usual()); // With nowhere to go back to.
const allTabs = () => spaces().flatMap((s) => s.tabs);
const within = (tab) => panes().filter((p) => p.tab === tab);
const thisSpace = () => spaces().find((s) => s.active);
// The page a request goes to in the shown tab: the one that shows that already, or else the one you used last there.
const upFor = (page) => pageAt(page, focused()?.tab) ?? usedIn(focused()?.tab);

// Asks the page in `pane` to show something, or the one about to be made with `key`. The row over it says so at once, and its
// button lights with the press.
const ask = (want, { pane = null, key = null }) => {
  makeRequest({ ...want, pane, key, at: Math.max(Date.now(), (request()?.at ?? 0) + 1) });
  if (!pane) return;
  run(`tc-docs.to=${pane} asked`); // It turns before the draw that telling brings, which would show the doc you leave once more.
  sayUsed(pane);
  if (want.stays) return;
  sayPage(pane, askedFor(want));
  if (!want.path) turnBar(pane, askedFor(want));
  if (askedFor(want) === "docs")
    sayDoc(pane, { path: want.path, title: want.path && titleAt(want.path), left: leftIn(pane) });
};
// A page behind a zoomed pane isn't on screen, and hears no command either.
const unzoom = (pane) => {
  const over = within(tabOf(pane)).find((p) => p.zoomed && p.pane !== pane);
  if (over) run("pane.zoom", { pane: over.pane });
};
// The same in the shown tab, where it's in sight at once. The keyboard goes along from another page, and never from a session.
function turn(want, pane) {
  ask(want, { pane });
  const now = within(focused()?.tab).find((p) => p.pane === focused()?.pane);
  unzoom(pane);
  if (now?.mod === MOD && now.pane !== pane) run("pane.focus", { pane });
}
const show = (want) => {
  const pane = upFor(askedFor(want));
  if (pane) turn(want, pane);
  else open(usual(), want);
};

// The pane a page is or was beside, or else the first terminal, or with none any other pane: in its tab, or for one alone in it, in
// this space.
function neighbour(pane) {
  const tab = tabOf(pane),
    others = within(tab).filter((p) => p.pane !== pane),
    tabs = new Set((thisSpace()?.tabs ?? []).map((one) => one.id));
  const near = others.length ? others : panes().filter((p) => p.pane !== pane && tabs.has(p.tab));
  return near.find((p) => p.pane === noteOn(pane)?.beside) ?? near.find((p) => p.terminal) ?? near[0] ?? null;
}

// The one other pane of its tab, or null with none or more of them.
const onlyOther = (pane) => {
  const own = within(tabOf(pane));
  return own.length === 2 ? own.find((p) => p.pane !== pane) : null;
};
// How a page `width` by `height` in a split lies: "beside" something, or "below", for over it too. As tall as the room under the row of tabs
// it has nothing over or under it. One that isn't can still be beside something among more than two, and then the longer side says it.
const HEAD = 32, // The row over each pane of a split (HEAD in page-edge.js).
  EDGES = 32; // More than the lines and the gaps around a pane, and less than another one with the row over it.
export function lies(pane, width, height) {
  const room = windowTall() - (findNode(layout(), "tabs")?.size?.px ?? 46) - HEAD;
  if (height >= room - EDGES) return "beside";
  return onlyOther(pane) || width > height ? "below" : "beside";
}
const isAcross = (place) => SIDES[place]?.direction === "right";

// Where the page in `pane` is, or null where that can't be told. Herdr lists a tab's panes from the left and the top as they are now, also
// once one was dragged, and never says which way they're split: that's by the page's own size, which its row has (`lies`). Among more than two
// the side is only known of what it was put beside, while it's still on it.
export function placeOf(pane) {
  const own = within(tabOf(pane)),
    note = noteOn(pane),
    at = own.findIndex((p) => p.pane === pane);
  if (own.length === 1) return "tab";
  if (own.length === 2) {
    const split = toldKept(BAR)?.[pane]?.split ?? note?.place;
    if (!SIDES[split]) return null;
    return isAcross(split) ? (at ? "beside" : "left") : at ? "below" : "above";
  }
  const by = own.findIndex((p) => p.pane === note?.beside);
  if (by >= 0) return Boolean(SIDES[note.place]?.swap) === at < by ? note.place : null;
  // Once what it was put beside has closed it's still on that side of the rest.
  return note?.tab && note.tab === tabOf(pane) ? note.place : null;
}
// Notes where the page in `pane` is beside the only other pane, once one was dragged. `picks` is whether that counts as picking it in the
// menu too, or its tick would be on one side and the page on another. Of two pages each is on its own side, so neither says it.
export function notePlaceOf(pane, picks) {
  const other = onlyOther(pane),
    place = other && placeOf(pane),
    was = noteOn(pane);
  if (!place || (was?.place === place && was.beside === other.pane)) return;
  noteAt(pane, { place, beside: other.pane });
  if (picks && other.mod !== MOD && was?.beside === other.pane) setUsual(place);
}
// Whether its tab has other panes too many for one picture of where it is to be true: each side was one of some other pane.
export const amongMany = (pane) => within(tabOf(pane)).length > 2;
// Why it can't go to `place` now, or null where it can.
export const whyNot = (pane, place) =>
  place === "tab" || neighbour(pane) ? null : "This space has nothing to put it next to";

// What Herdr refused to make has no page to wait for its key, which the next one made would take for its own.
const making = (key, make) => {
  try {
    make();
  } catch (err) {
    dropKey(key);
    throw err;
  }
};
// Makes a page on that side of `by`, in the shown tab. What you were in keeps the keyboard, unless that was a page: then the
// session it's put beside has it, or else the new one.
function split(place, by, want) {
  const { direction, swap } = SIDES[place],
    now = panes().find((p) => p.pane === focused()?.pane),
    key = newKey(by.tab, askedFor(want), { place, beside: by.pane });
  ask(want, { key });
  making(key, () => run("pane.split", { direction, mod: MOD, pane: by.pane }));
  if (swap) run("pane.swap", { target: by.pane });
  const back = now && now.mod !== MOD ? now : by.terminal ? by : null;
  if (back) run("pane.focus", { pane: back.pane });
}
// The pane you're in, or the tab's first where that isn't known.
function inHand() {
  const all = within(focused()?.tab);
  return all.find((p) => p.pane === focused()?.pane) ?? all[0] ?? null;
}
// The pane that `page` goes to a side of, opened or moved, or null with none: the one you're in, and from that page itself the
// one it's beside.
export function besideWhat(page) {
  const up = pageAt(page, focused()?.tab),
    now = inHand();
  return up && (!now || now.pane === up) ? neighbour(up) : now;
}
// Whether the page in `pane` is on that side of `by` already.
export const isThere = (pane, place, by) =>
  placeOf(pane) === place && (place === "tab" || by?.pane === (onlyOther(pane)?.pane ?? noteOn(pane)?.beside));
// `want` is what to show, in a tab of its own or on that side of the pane you're in.
function open(place, want) {
  if (place === "tab") {
    inTab(ownPage(askedFor(want)), want);
    return;
  }
  const by = inHand();
  if (by) split(place, by, want);
  else inTab(null, want);
}
// Where one opened now goes back to: the session you're in, or the one the page you're in is or was beside, or else the first in
// this tab. With none at all nothing is said, so a page keeps the one it knew.
function openedFrom() {
  const { tab, pane } = focused() ?? {},
    all = panes().filter((p) => p.terminal),
    near = [pane, noteOn(pane)?.beside].map((one) => all.find((p) => p.pane === one)).find(Boolean),
    session = near ?? all.find((p) => p.tab === tab);
  return session ? { place: null, beside: session.pane } : {};
}
// In the page in `pane`, alone in its tab, or in a new tab with none. `from` is where its menu takes it back to.
function inTab(pane, want, from = openedFrom()) {
  if (pane) {
    ask(want, { pane });
    noteAt(pane, from);
    run("tab.select", { id: tabOf(pane) });
    return;
  }
  const page = askedFor(want),
    key = newKey(null, page, from);
  ask(want, { key });
  making(key, () => run("tab.new", { mod: MOD, name: pageOf(page).name }));
}
// A tab the command palette just made for `page` goes to the one this space has already, so there's never a second.
export function giveWay(page) {
  const tab = focused()?.tab,
    other = ownPage(page);
  if (!other) return;
  ask(page === "docs" ? { path: null } : { page }, { pane: other }); // Docs is its list here too.
  run("tab.select", { id: tabOf(other) });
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
// The new page knows it's Home by its tab's name, or from what's noted for a half.
function replace(old, tab) {
  const held = within(tab),
    beside = held.find((p) => p.terminal),
    here = tab === focused()?.tab;
  // A space with the page in a tab already has a Home: another would be a second one, with nothing to say which is which.
  const space = spaces().find((s) => s.tabs.some((one) => one.id === tab)),
    other = held.length === 1 && alonePages(space).find((one) => tabOf(one) !== tab);
  if (other) {
    if (here) {
      ask({ page: "home" }, { pane: other });
      run("tab.select", { id: tabOf(other) });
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
  const key = newKey(tab, "home", { place, beside: beside?.pane ?? null });
  making(key, () => run("pane.split", { direction: place === "beside" ? "down" : "right", mod: MOD, pane: old }));
  retired.add(old);
  run("pane.close", { pane: old });
  if (here && beside) run("pane.focus", { pane: beside.pane });
}
// The pages of `space` that have a tab to themselves.
function alonePages(space) {
  const all = panes();
  return (space?.tabs ?? []).flatMap(({ id }) => {
    const held = all.filter((p) => p.tab === id);
    return held.length === 1 && held[0].mod === MOD ? [held[0].pane] : [];
  });
}
// The one a press for `page` goes to from another tab of this space, or null: one on that page already, so it never
// makes a second, or else the first.
function ownPage(page) {
  const others = alonePages(thisSpace()).filter((pane) => tabOf(pane) !== focused()?.tab);
  return others.find((pane) => pageIn(pane) === page) ?? others[0] ?? null;
}

// Each page is the same wherever it is, and every Docs has the same docs open, so a space's second one is only a tab to get
// lost in: a press on Home in the Docs tab makes one. It closes once it's out of sight, never the one on screen, one someone
// named, or any while an answer goes.
const stuck = new Set();
export function tidyTwins() {
  if (pageSending() || loadingTabs()) return;
  for (const space of spaces())
    for (const { id: page } of PAGES) {
      const twins = alonePages(space)
          .filter((pane) => pageIn(pane) === page)
          .map(tabOf),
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

const ACROSS = { left: "beside", beside: "left", above: "below", below: "above" };
// Moves the page in `pane` to a side of the pane it's beside, or of `by`, or to its own tab. Herdr can't move a mod's pane between
// tabs or to another side, so another page opens and this one closes. `left` says what it showed and where in it, and `shape`
// how it lies (`lies`), since among several panes one can have been dragged since its place was noted.
export function movePage(pane, place, left, shape, by = null) {
  const tab = tabOf(pane),
    alone = !onHalf(tab),
    at = placeOf(pane),
    nextTo = onlyOther(pane)?.pane ?? noteOn(pane)?.beside,
    next = by ?? neighbour(pane),
    stays = next?.pane === nextTo; // Among several a side is only known of what it was put beside, while that's there.
  if (!tab || (place === at && (place === "tab" || (stays && SIDES[place].direction === SIDES[shape].direction))))
    return;
  // To the other side of the same pane they trade places, so both keep their size and the page its script.
  const across = next && stays && at && place === ACROSS[at];
  if (across && SIDES[place].direction === SIDES[shape].direction) {
    run("pane.swap", { pane, target: next.pane });
    noteAt(pane, { ...noteOn(pane), place, beside: next.pane });
    tradeNotes(pane, next.pane, ACROSS);
    return;
  }
  if (place === "tab") {
    const own = alonePages(thisSpace()).find((one) => one !== pane && pageIn(one) === askedFor(left));
    inTab(own ?? null, left, { place: at ?? side(), beside: next?.pane ?? null });
  } else {
    if (!next) return;
    // One that's up there already takes over, since a tab has each page once.
    const up = next.tab === tab ? null : pageAt(askedFor(left), next.tab);
    if (next.tab !== tab) run("tab.select", { id: next.tab });
    if (up) ask(left, { pane: up });
    else split(place, next, left);
  }
  if (alone) run("tab.close", { id: tab });
  else run("pane.close", { pane });
}
// Puts `page` on a side of the pane you're in, or in a tab of its own, this time only. One that's up here already goes there.
export function openAt(page, place) {
  const up = pageAt(page, focused()?.tab),
    want = page === "docs" ? { path: null } : { page };
  if (up) {
    unzoom(up);
    run(`tc-docs.to=${up} move=${place}`);
  } else if (place === "tab") openPageTab(page);
  else open(place, want);
}

// A pane's header says the mod's own name until the pane has one, and then the page in it, unless someone named it.
// Every page asks at each of its ticks, and one of them does it for all: with five open it was 80ms of each second.
const naming = (globalThis.tcNaming ??= { at: 0 });
// Herdr draws every panel in the window for a new name, and the strip and the tabs go by the page itself, so a name waits until you stay.
const STAYS_MS = 3000;
const NAMES_MS = 190; // Just under a page's tick (tc-docs/main.js), so its own next one always gets through.
export function namePanes(now = Date.now()) {
  if (Math.abs(now - naming.at) < NAMES_MS) return;
  naming.at = now;
  const ours = new Set(PAGES.map((page) => page.name)),
    was = naming.says ?? new Map();
  naming.says = new Map();
  for (const { mod, name, pane } of panes())
    if (mod === MOD && (!name || ours.has(name))) {
      const says = pageOf(pageIn(pane))?.name ?? LIST,
        since = was.get(pane)?.says === says ? was.get(pane).since : now;
      naming.says.set(pane, { says, since });
      if (name !== says && (!name || now - since >= STAYS_MS))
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
    const { code, stderr } = await helper("tc-docs/no-handle.mjs", ours, {
      timeout: 12000,
    });
    if (code !== 0) throw new Error(String(stderr).trim());
  } catch (err) {
    console.log(`tc-docs: the drag handle stays: ${err?.message ?? err}`);
  }
}

const LIST = "Docs";

const loadingTabs = () => machines().some((m) => m.layout === "loading");
const keepNamed = (id, names) => setShared(NAMED, { ...stillThere(shared(NAMED)), [id]: names });

// Names the tab the page in `pane` is in after it. False once it isn't there any more. A tab of terminals that a page was put
// beside keeps its own name, and of several pages the first one names it, so it doesn't change with each press.
export function nameTab(pane, page) {
  const id = tabOf(pane),
    tab = allTabs().find((one) => one.id === id),
    held = within(id);
  if (!tab) return false;
  if (pagesIn(id)[0] !== pane) return true;
  const { name } = pageOf(page),
    said = shared(NAMED)?.[id];
  if (said?.length > 1 && tab.name === said[0]) keepNamed(id, [tab.name]);
  // One made for a page is the page's to name, also once a terminal is put beside it.
  if (!said && tab.named && tab.name === name && held.every((p) => p.mod === MOD)) keepNamed(id, [name]);
  if (tab.name === name || !(gave(tab) || (!tab.named && held.every((p) => p.mod === MOD)))) return true;
  // Herdr refuses while it can't reach the tab's computer. The page asks again until it's named.
  try {
    run("tab.rename", { id, name });
  } catch {
    return true;
  }
  keepNamed(id, [name, tab.name]);
  return true;
}

// Docs at its list, whatever it was left on: what needs you leads it.
export const openList = () => show({ path: null });
// Where every question that needs you is asked one after the other (tour.js).
export const openTour = () => show({ tour: true });
// The tabs that closed at once. A Docs page on screen brings them back by itself, and with none its list opens with them.
export const openTabsBack = () => {
  const page = pageAt("docs", focused()?.tab);
  if (!page || within(tabOf(page)).some((p) => p.zoomed && p.pane !== page)) show({ path: null, back: true });
};

// The activity log, with one entry open when `id` names it, and its whole report too.
export const openActivity = (id = null, report = false) => show({ activity: { id, report } });

// One of your requests, by its number, unfolded on Home where it stands. `asked` is when, for one from before the days Home has read.
export const openRequest = (number, asked) => show({ page: "home", request: { number, asked } });

// One of the five pages. Docs is always its list: the doc is one press on its tab or on Back away.
export const openPage = (page) => (page === "docs" ? openList() : show({ page }));

// One of them as a tab, wherever pages usually open: the one this space has on that page already, or else a new one, so no
// other page gives up its tab. Docs is always its list, since the menu says Docs and not a doc.
export function openPageTab(page) {
  const has = alonePages(thisSpace()).filter((pane) => pageIn(pane) === page),
    docs = page === "docs";
  if (!has.some((pane) => tabOf(pane) === focused()?.tab)) inTab(has[0] ?? null, docs ? { path: null } : { page });
  else if (docs) openList();
}

// A picture, big over the page you used last in the shown tab, or over Home with none.
export function openPicture(path) {
  const want = { picture: path, page: shownPage() ?? "home" },
    pane = usedIn(focused()?.tab);
  if (pane) turn({ ...want, stays: true }, pane);
  else open(usual(), want);
}

// A button's press shows its page and never closes one, so the same press always does the same.
export function pressPage(page) {
  if (page === "docs" || shownPage() !== page) openPage(page);
}

// Whether the pages in `tab` share it with something else, or with each other.
export const onHalf = (tab) => within(tab ?? focused()?.tab).length > 1;
// The × of a page on half the window, which closes that half.
export function closeHalf(pane) {
  if (!onHalf(tabOf(pane))) return;
  // Closing it stops its script before it notes that the answers went, so they could go again.
  if (pageSending(pane)) notify({ title: "Docs is still sending", body: "Close it once that's done.", level: "info" });
  else run("pane.close", { pane });
}

// The page in `pane`, back in front, turns to the doc its tab named meanwhile (doc-tab.js).
export const turnTo = (pane, path) => ask({ path }, { pane });

// `line` is one of the file's own, for a link that names it.
export const openDoc = (path, question = null, line = null) => show({ path, question, line });
