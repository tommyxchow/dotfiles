// The row of open docs looks after itself: it holds the doc you're reading, the one before it, and any that still need you, have
// something you haven't sent, or that you pinned. The rest give up their tab as you open another doc, and are listed as closed in the menu
// of pages. Going between tabs closes none, so nothing moves under the pointer. To take it out, have `spentTabs` return none.
// - Never by the clock while you're away, which is what people minded in Arc: they came back to an empty row.
// - Always one behind you, since what went as the next file opened is why people turn off VS Code's preview tab. It's also the doc a
//   link was in, and the one you were in as a question came.
// - How far you read says nothing here. Of 11 open docs on 2026-12-24, 7 had been left partway, and each opens where it was left anyway.

import { TODAY } from "./shared/docs-page.js";
import { lookedTimes, openDocs } from "./store.js";
import { keyNow } from "./shared/doc-answers.js";

const read = (key) => JSON.parse(localStorage.getItem(key) ?? "[]").map(keyNow); // A doc can have moved since.
const write = (key, all) => localStorage.setItem(key, JSON.stringify(all));

// The docs you pinned, on their tab or in the list, in the order you did. One stays pinned until you let it go, with its tab closed too: the
// list has them first (`pinned` in main.js).
const KEPT = "tabs.kept";
export const keptTabs = () => read(KEPT);
export const isKeptTab = (key) => keptTabs().includes(key);
export function keepTab(key, keeps = true) {
  const others = keptTabs().filter((one) => one !== key);
  write(KEPT, !keeps ? others : key === TODAY ? [key, ...others] : [...others, key]);
}
// Pins Today and opens its tab by itself, once: what you do with that pin later stands. False where that's been done, or where the row has yet to
// be tidied for the first time (`isFirstTidy`).
const PINNED = "today.pinned";
export const isTodayUp = () => localStorage.getItem(PINNED) == null || isKeptTab(TODAY);
export function pinToday() {
  if (localStorage.getItem(PINNED) != null || localStorage.getItem(KEPT) == null) return false;
  localStorage.setItem(PINNED, "1");
  keepTab(TODAY);
  return true;
}
// Writes down where the pinned docs that moved are now, since only the last moves are remembered (MOVED in store.js).
export function followKept() {
  const now = JSON.stringify(keptTabs());
  if (now !== (localStorage.getItem(KEPT) ?? "[]")) localStorage.setItem(KEPT, now);
}
// The docs whose tab you brought back with others that had closed, so the next doc you open doesn't close them again. No pins, or bringing back
// eight would put eight at the top of the list.
const HELD = "tabs.held";
export const isHeldTab = (key) => isKeptTab(key) || read(HELD).includes(key);
export const holdTabs = (keys) => write(HELD, [...new Set([...read(HELD), ...keys])]);
// The open docs with the pinned ones first, each part in the order it had, and Today before them all.
export function pinnedFirst(open) {
  const kept = new Set(keptTabs());
  const rank = (key) => (!kept.has(key) ? 2 : key === TODAY ? 0 : 1);
  return open.toSorted((a, b) => rank(a) - rank(b));
}
// The same for a page that hasn't read them since another one pinned a tab or moved it. A file only this page has keeps its place.
export function asStored(open) {
  const stored = openDocs().filter((key) => open.includes(key)),
    shared = new Set(stored);
  let next = 0;
  return pinnedFirst(open.map((key) => (shared.has(key) ? stored[next++] : key)));
}
// Whether the row has never been tidied, with what was open before it could be still in it. Asked once.
export function isFirstTidy() {
  if (localStorage.getItem(KEPT) != null) return false;
  write(KEPT, []);
  return true;
}

// The docs whose tab closed, newest first. The menu has room for IN_MENU of them beside the pages, and more are kept for when some of those
// are open again or gone.
const CLOSED = "tabs.closed",
  MOST = 100;
export const IN_MENU = 5;
// Each is { key, at }, with when it closed, or its key alone from before times were kept (2026-12-24).
export const closedTimes = () =>
  JSON.parse(localStorage.getItem(CLOSED) ?? "[]")
    .map((one) =>
      typeof one === "string" ? { key: keyNow(one), at: null } : { key: keyNow(one.key), at: one.at ?? null },
    )
    // A page still running the code from before can add one twice.
    .filter((one, i, all) => all.findIndex((other) => other.key === one.key) === i);
export const closedTabs = () => closedTimes().map(({ key }) => key);
export function sayClosed(key) {
  write(CLOSED, [{ key, at: Date.now() }, ...closedTimes().filter((one) => one.key !== key)].slice(0, MOST));
  const held = read(HELD);
  if (held.includes(key))
    write(
      HELD,
      held.filter((one) => one !== key),
    );
}
export function sayOpened(key) {
  const all = closedTimes(),
    others = all.filter((one) => one.key !== key);
  if (others.length < all.length) write(CLOSED, others);
}

// Those that went at once, in the order they had, to be brought back at once. From this many on the row visibly empties, so it's said.
const TOGETHER = "tabs.together";
export const MANY = 3;
export const wentTogether = () => {
  const closed = closedTabs();
  return read(TOGETHER).filter((key) => closed.includes(key));
};
export const sayTogether = (keys) => write(TOGETHER, keys);

// Those of the `open` docs to close, by whether you're done with one. The one on screen isn't asked about, and of the others the one you
// looked at last stays.
export function spentTabs(open, active, isDone) {
  const looked = lookedTimes(),
    done = open.filter((key) => key !== active && isDone(key)),
    last = done.reduce((best, key) => (best === null || (looked[key] ?? 0) >= (looked[best] ?? 0) ? key : best), null);
  return done.filter((key) => key !== last);
}
