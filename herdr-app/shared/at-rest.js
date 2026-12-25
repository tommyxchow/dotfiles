// Questions that wait on nobody: one about a look that's already live with the pick (`live`, by its exact mark in questions.js and
// tc-side/asks.js), and one you set aside for later. Both can still be answered, and neither counts as something that needs you.

import { read, write } from "./one-read.js";
import { slash } from "./docs-open.js";

// What you set aside, in shared state so it outlives Herdr: { [the question's id]: { at, until, who } }. The id is what the sidebar tells the
// pages (homeId in tc-side/inbox.js), which has the question's words and choices in it, so one that's reworded is a new one and back by itself.
const ASIDE = "tc.side.aside";
// The doc questions at rest, as [{ path, key, id }], which the sidebar keeps for the Docs page.
const AT_REST = "tc.side.at-rest";

const DAY_STARTS = 5; // The hour. Late at night "tomorrow" is after you've slept.
export function tomorrow(now = Date.now()) {
  const at = new Date(now);
  if (at.getHours() >= DAY_STARTS) at.setDate(at.getDate() + 1);
  return at.setHours(DAY_STARTS, 0, 0, 0);
}

const kept = () => read(ASIDE) ?? {};
const isOver = ({ until }, now) => now >= until;
// What each session last said it did, by its name, from the log's lines: its closes, and not your answers or requests.
const NEWS = new Set(["shipped", "wrong", "read"]);
export function newsIn(lines) {
  const last = new Map();
  for (const { kind, by, at } of lines)
    if (by && NEWS.has(kind) && at > (last.get(by.toLowerCase()) ?? 0)) last.set(by.toLowerCase(), at);
  return last;
}
// Whether a question is still set aside: until tomorrow, or until its session has something new.
export function isAside(id, news = new Map(), now = Date.now()) {
  const one = kept()[id];
  return Boolean(one) && !isOver(one, now) && !((news.get(one.who?.toLowerCase()) ?? 0) > one.at);
}
// `who` is the name of the session that asked.
export function setAside(id, who, now = Date.now()) {
  const left = Object.entries(kept()).filter(([, one]) => !isOver(one, now));
  write(ASIDE, { ...Object.fromEntries(left), [id]: { at: now, until: tomorrow(now), who: who ?? null } });
}
export function takeBack(id) {
  const { [id]: was, ...left } = kept();
  if (was) write(ASIDE, left);
}

export function sayAtRest(asks) {
  const now = asks.filter(({ path }) => path).map(({ path, key, id }) => ({ path: slash(path), key, id: id ?? null }));
  if (JSON.stringify(now) !== JSON.stringify(read(AT_REST) ?? [])) write(AT_REST, now);
}
export const restsNow = () => JSON.stringify(read(AT_REST) ?? []);
// Whether one of a doc's own questions is at rest, and whether the number `id` in its verdict is, which HQ's board alone has.
export const isResting = (path, { key = null, id, live = false }) =>
  live ||
  (read(AT_REST) ?? []).some(
    (one) => one.path === slash(path) && (one.key === key || (id != null && String(one.id) === String(id))),
  );
