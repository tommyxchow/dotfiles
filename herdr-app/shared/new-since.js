// What came to Activity since you last looked, for its line "New since 10:02am" in the sidebar and on its page. Looking is a visit: it
// goes on while either list is in sight in a window you're using, and a break of AWAY_MS starts the next one. The line stands where the
// last visit ended, and stays put for STAYS_MS, so nothing moves while you read. Then what's above it is old news too.
// Calls nothing of Herdr's, so Node can test it: the sidebar says what's in sight, and keeps it between starts.

import { dayOf } from "./activity.js";

// Long enough that a look at the browser, or a chat you type in, isn't being away.
export const AWAY_MS = 15 * 60_000,
  STAYS_MS = 10 * 60_000,
  // With no move of the pointer for this long nobody is reading.
  STILL_MS = 3 * 60_000,
  // For a file that's older than this, a line would stand under more than anyone reads.
  OLD_MS = 7 * 24 * 60 * 60_000;

// A choice of yours is no news to you. Everything else is.
export const isNews = ({ kind }) => kind !== "decided";
export const newestOf = (entries) => entries.find(isNews)?.at ?? 0;

// One look at `now` with something in sight. `was` is { seen, visit, line }: when you were last there, when this visit began, and
// where its line stands, or null. `newest` is when the last news came, and `held` says the pointer is on the list, so no row may move.
export function looked(was, now, newest, held = false) {
  if (!was?.seen || now < was.seen || now - was.seen > OLD_MS) return { seen: now, visit: now, line: null };
  if (now - was.seen >= AWAY_MS) return { seen: now, visit: now, line: newest > was.seen ? was.seen : null };
  const over = was.line !== null && now - was.visit >= STAYS_MS && !held;
  return { seen: now, visit: was.visit, line: over ? null : was.line };
}

// ---- the one in this window, which both lists share

// Told (tell.js) once the line moves, and where the sidebar keeps it for the next start.
export const SINCE = "activity.since";
const all = (globalThis.tcSince ??= { state: null, spot: "", moved: 0 });
export const since = () => all.state;
export const keepSince = (state) => {
  all.state = Number.isFinite(state?.seen) ? { visit: state.seen, line: null, ...state } : null;
};
// Whether someone is at it: the window is in front, and the pointer moved lately or the window only just came to the front.
export function isThere({ active, spot }, now) {
  const at = active ? `${spot?.x},${spot?.y}` : "";
  if (at && at !== all.spot) all.moved = now;
  all.spot = at;
  return Boolean(active) && now - all.moved < STILL_MS;
}
// Says whether the line moved.
export function look(now, newest, held) {
  const was = all.state;
  all.state = looked(was, now, newest, held);
  return (was?.line ?? null) !== all.state.line;
}

// `rows` in two, { fresh, seen }, by when each last changed, with no line where nothing in them is news.
export function divided(rows, line, atOf = (row) => row.at, news = () => true) {
  const fresh = line === null || line === undefined ? [] : rows.filter((row) => atOf(row) > line);
  return fresh.some(news) ? { fresh, seen: rows.filter((row) => atOf(row) <= line) } : { fresh: [], seen: rows };
}
// The day whose rows the line goes among: the one it falls on, or, with nothing from before it there, the last one that is all new.
export const lineDay = (days, line) => {
  const on = dayOf(line);
  return days.includes(on) ? on : days.findLast((day) => day > on);
};
