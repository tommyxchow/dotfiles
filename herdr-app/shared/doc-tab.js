// Which doc the tab with Docs in it is about, for its name and mark in the row of tabs (tab.js) and for the page, which turns
// to that doc when the tab is opened again. Both ask here, so a press always lands on the doc the tab names.

import { focused, setShared, shared } from "herdr";
import { DOC_LIST, NEEDS_DOCS, asksStill } from "./docs-page.js";
import { HANDOFF, stillOpen } from "./pages.js";

// A tab's id -> { path, title, away, left }: the doc in it, with neither on the list of docs, whether the tab is behind
// another one, and the docs you went on from there while they asked, each with when it had asked.
const SHOWN = "tc.docs.shown";
const NEW_MS = 3000; // How long a tab that was just made for a doc can take to say so.
export const docShown = (tab) => shared(SHOWN)?.[tab] ?? null;
export function sayDoc(tab, said) {
  const all = shared(SHOWN) ?? {},
    next = { path: null, title: null, away: false, left: {}, ...said };
  if (JSON.stringify(all[tab]) !== JSON.stringify(next)) setShared(SHOWN, { ...stillOpen(all), [tab]: next });
}

const askedOf = (doc) => doc.asked ?? doc.at;
// What needs you, newest first, as the Inbox counts it.
export const waitingDocs = () => (shared(NEEDS_DOCS) ?? []).filter(asksStill);
export const titleAt = (path) =>
  [...(shared(NEEDS_DOCS) ?? []), ...(shared(DOC_LIST) ?? [])].find((doc) => doc.path === path)?.title ?? null;
// A report's tab leaves out the word its title starts with, which would be most of what a short tab shows.
export const shortTitle = (title) => title.replace(/^report:\s*(?=\S)/i, "");

// What `tab` is about, as { path, title, asks, says, turns, waits }: `asks` is whether that doc needs you, `says` for what,
// `turns` its path when the page has yet to turn to it, and `waits` how many docs need you in all. Behind another tab it's the doc you left open while that
// one asks, so you come back to where you were, and else the newest that asks. One you had open here and went on from
// doesn't take the page back from the doc you went on to: it's only counted. The list has no place to lose, so any will do there.
// A page with something beside it (not `alone`) stays on its doc, as it's there to be read next to that.
export function docIn(tab, alone) {
  const said = docShown(tab.id),
    at = said ?? justAsked(tab),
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
function justAsked(tab) {
  const want = shared(HANDOFF);
  return want?.path && !want.tab && Date.now() - want.at < NEW_MS && focused()?.tab === tab.id
    ? { path: want.path, title: titleAt(want.path) }
    : null;
}
// The docs you went on from in `tab` that still ask, with `gone` ({ path, asked }) among them.
export function leftIn(tab, gone = null) {
  const left = { ...docShown(tab)?.left, ...(gone && { [gone.path]: gone.asked }) };
  return Object.fromEntries(
    waitingDocs()
      .filter((doc) => left[doc.path] === askedOf(doc))
      .map((doc) => [doc.path, askedOf(doc)]),
  );
}
