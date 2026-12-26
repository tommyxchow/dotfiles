// Which doc a tab with Docs in it is about, for its name and mark in the row of tabs (tab.js) and for the page, which turns
// to that doc when the tab is opened again. Both ask here, so a press always lands on the doc the tab names.

import { keepLater, tellKept, toldKept, wake } from "./tell.js";
import { DOC_LIST, NEEDS_DOCS, asksStill, isToday } from "./docs-page.js";
import { keyOf } from "./doc-paths.js";
import { isFor, kept, request, stillThere } from "./pages.js";
import { shared } from "./one-read.js";

// A page's pane -> { path, title, away, left }: the doc in it, with neither on the list of docs, whether its tab is behind
// another one, and the docs you went on from there while they asked, each with when it had asked.
export const SHOWN = "tc.docs.shown";
const NEW_MS = 3000; // How long a page that was just made for a doc can take to say so.
export const docShown = (pane) => kept(toldKept(SHOWN), pane);
const unheard = new Set(); // The panes whose doc was said quietly.
// It's told to those that draw it, the row of tabs and the Inbox. Written, it had Herdr draw every panel in the window, about 60ms, right as the
// next doc slid in (2026-12-25). `quiet` is for a doc you're already on the way from: they hear of the one you come to.
export function sayDoc(pane, said, { quiet = false } = {}) {
  const all = toldKept(SHOWN) ?? {},
    next = { path: null, title: null, away: false, left: {}, ...said },
    isNew = JSON.stringify(all[pane]) !== JSON.stringify(next),
    now = isNew ? { ...stillThere(all), [pane]: next } : all;
  if (quiet) {
    if (isNew) keepLater(SHOWN, now);
    if (isNew) unheard.add(pane);
    return;
  }
  const late = unheard.delete(pane);
  if (isNew) tellKept(SHOWN, now);
  else if (late) wake(SHOWN);
}

const askedOf = (doc) => doc.asked ?? doc.at;
// What needs you, newest first, as the Inbox counts it.
export const waitingDocs = () => (shared(NEEDS_DOCS) ?? []).filter(asksStill);
export const titleAt = (path) =>
  [...(shared(NEEDS_DOCS) ?? []), ...(shared(DOC_LIST) ?? [])].find((doc) => doc.path === path)?.title ?? null;
// A report's tab leaves out the word its title starts with, which would be most of what a short tab shows, and Today's the day it's about.
export const shortTitle = (title, path = "") =>
  isToday({ key: keyOf(path) }) ? "Today" : title.replace(/^report:\s*(?=\S)/i, "");

// What `tab` is about with Docs in `pane` of it, as { path, title, asks, says, turns, waits }: `asks` is whether that doc needs you, `says` for what,
// `turns` its path when the page has yet to turn to it, and `waits` how many docs need you in all. Behind another tab it's the doc you left open while that
// one asks, so you come back to where you were, and else the newest that asks. One you had open here and went on from
// doesn't take the page back from the doc you went on to: it's only counted. The list has no place to lose, so any will do there.
// A page with something beside it (not `alone`) stays on its doc, as it's there to be read next to that.
export function docIn(pane, tab, alone) {
  const said = docShown(pane),
    at = said ?? justAsked(pane),
    waits = waitingDocs(),
    here = at?.path ? waits.find((doc) => doc.path === at.path) : null;
  const away = said ? said.away : !tab.active;
  const next =
    here || !away || !alone
      ? null
      : (waits.find((doc) => said?.left?.[doc.path] !== askedOf(doc)) ?? (at?.path ? null : waits[0]));
  const doc = here ?? next ?? at;
  return {
    path: doc?.path ?? null,
    title: doc?.title ?? null,
    asks: Boolean(here ?? next),
    says: (here ?? next)?.ask ?? null,
    turns: next?.path ?? null,
    waits: waits.length,
  };
}
// One made a moment ago hasn't said yet, and is for what was asked last.
function justAsked(pane) {
  const want = request();
  return want?.path && want.key && Date.now() - want.at < NEW_MS && isFor(want, pane)
    ? { path: want.path, title: titleAt(want.path) }
    : null;
}
// The docs you went on from in `pane` that still ask, with `gone` ({ path, asked }) among them.
export function leftIn(pane, gone = null) {
  const left = { ...docShown(pane)?.left, ...(gone && { [gone.path]: gone.asked }) };
  return Object.fromEntries(
    waitingDocs()
      .filter((doc) => left[doc.path] === askedOf(doc))
      .map((doc) => [doc.path, askedOf(doc)]),
  );
}
