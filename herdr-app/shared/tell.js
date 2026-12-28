// What one panel tells another without Herdr's shared state, which draws every panel in the window at each write
// (docs/mods.md, "What a drawing costs"). All our panels run in one script engine, so what's told is there at once, and the
// one it's for looks for news on its own timer and draws itself. Nothing here outlives Herdr, so what has to goes in shared
// state as well.

import { window } from "herdr";
import { wakeReaders } from "./lists.js";
import { read, startedAt, usesNote, write } from "./one-read.js";

const all = (globalThis.tcTold ??= { news: 0, by: new Map() });

// `value` is plain data, to read and never to change. `quiet` is for what the pages don't show, which draw themselves at any other news.
export function tell(key, value, { quiet = false } = {}) {
  all.by.set(key, value);
  if (quiet) all.quiets = (all.quiets ?? 0) + 1;
  else all.news++;
}
export const told = (key) => all.by.get(key);
// Goes up with each thing told.
export const news = () => all.news;
// And with each told quietly, for a card that's open on what the page leaves out.
export const quiets = () => all.quiets ?? 0;

// ---- facts that outlive Herdr, and that only a panel or two draw

// Told to those panels at once (`hear`), and put in shared state, where the next start finds them, only as someone goes to another
// app, or after a minute: a doc's place is kept each time its page stops moving. While they're there it's done more often, since that's
// when Herdr gets closed. Doing it each second had every panel draw up to twelve times a minute with nothing new to see (2026-12-25).
// Everything draws while Herdr starts, so for its first minute they go out at once: scripts wait for some of them there (photos.sh).
const LATER = 60_000,
  AWAY = 20_000,
  STARTING = 2000;
// `facts` is what shared state doesn't have yet, the first of them since `since` and the first that matters since `matters`, and `hears` who
// listens for a key. What's worked out again at each start anyway doesn't matter: while you're at the window it waits for a save that
// something else needs. Marks and what you can leave to HQ change all the time, and had a save, so every panel draw, about every two minutes.
// Those are held weakly: Herdr never says that a panel is gone, and one held here stayed in memory with every doc it had read.
const kept = (globalThis.tcKept ??= { facts: new Map(), since: 0 });
// The version before `hears` held panels in `ears` for good, so those go here. It's there, and empty, for that version if this one is
// ever undone.
if (!kept.hears) Object.assign(kept, { hears: new Map(), ears: new Map() });

// `reads` is how it is read where shared state has it.
export function toldKept(key, reads = read) {
  usesNote(key);
  return kept.facts.has(key) ? kept.facts.get(key) : reads(key);
}
// `derived` is for what each start works out again.
export function tellKept(key, value, derived = false) {
  if (JSON.stringify(value) === JSON.stringify(toldKept(key))) return;
  keepLater(key, value, derived);
  wake(key);
}
// The same for a note many panels read: each whose last draw read it with `toldKept` is drawn, and no other, so nobody has to `hear` it. One
// that reads it only in a timer isn't. It's for what each start works out again. The first there ever is goes in shared state at once.
export function tellReaders(key, value) {
  if ((toldKept(key) ?? null) === null) return write(key, value);
  keepLater(key, value, true);
  wakeReaders(key);
}
// Only keeps it for the next start, with what else waits for that. Nobody hears of it. A timestamp alone
// waits for another save, even away from the window. It never holds up a change that's already waiting.
const onlyRefresh = () => kept.facts.size === 1 && kept.facts.has(kept.refresh);
export function keepLater(key, value, derived = false, refresh = false) {
  if (!kept.facts.size || onlyRefresh())
    Object.assign(kept, { since: Date.now(), matters: null, refresh: refresh ? key : null });
  // What code from before this kept has none, right after the update that brought it, and may matter.
  else if (kept.matters === undefined) kept.matters = kept.since;
  if (!derived) kept.matters ??= Date.now();
  kept.facts.set(key, value);
}
// For a list that keeps changing in ways no panel has to draw for, like when each doc was saved. `shows` gives what of it they do show:
// with that as it was, the rest is told as above. Read it with `toldKept` where the rest matters.
export function tellOrWrite(key, value, shows) {
  const was = toldKept(key);
  if (was !== undefined && was !== null && JSON.stringify(shows(value)) === JSON.stringify(shows(was)))
    return tellKept(key, value);
  kept.facts.delete(key);
  write(key, value);
}
// The same for whoever knows already that nothing a panel shows differs from `toldKept`, which spares writing a long list out twice to compare.
export function tellSame(key, value) {
  keepLater(key, value);
  wake(key);
}
// When each was saved, which a panel says at its next draw for something else.
// A question's picture has it too, for the Inbox to look at the file again, which it hears of by `toldKept`.
export const withoutTime = (all) => JSON.stringify(all, (key, value) => (key === "at" ? undefined : value));
// Tells those who `hear` this key that there's something new, for what isn't kept here.
export function wake(key) {
  const ears = kept.hears.get(key) ?? new Set();
  for (const weak of ears) {
    const ear = weak.deref();
    if (ear) ear.wake?.();
    else ears.delete(weak);
  }
}
// Made in a view's `init`: `heard(cx)` runs with the view's own `cx` each time one of the keys was told, by whichever panel. All it may
// do is ask for a draw. It still runs in the turn of the panel that told, and so do a sleep and a timer it starts: `localStorage` and
// `props()` there are that panel's. A press on a doc's tab once took the open docs from the storage of the row it was on, and closed
// all the others. What the panel has to do itself goes by a command of Herdr's.
export function hear(view, cx, keys, heard) {
  const ear = { wake: null },
    weak = new WeakRef(ear);
  (view.ears ??= []).push(ear); // It lives as long as its panel does.
  for (const key of keys) {
    if (!kept.hears.has(key)) kept.hears.set(key, new Set());
    kept.hears.get(key).add(weak);
  }
  cx.spawn(async (cx) => {
    for (;;) {
      await new Promise((wake) => (ear.wake = wake));
      heard(cx);
    }
  });
}
// While a page slides in, for `ms` from now, nothing is saved: each write would draw every panel in the middle of it.
const SLIDES = 1000; // None takes longer, so more than this is a clock that was put back.
export const holdStill = (ms) => (kept.stillUntil = Date.now() + ms);
// Every second or so from a panel that's always there, and `now` as one closes.
export function saveKept(now = false) {
  const still = (kept.stillUntil ?? 0) - Date.now();
  if (!now && still > 0 && still <= SLIDES) return;
  const away = window()?.active === false,
    left = away && !kept.away;
  kept.away = away;
  if (!now && onlyRefresh()) return;
  const old = Date.now() - startedAt(),
    starts = old >= 0 && old < LATER,
    waits = starts ? STARTING : away ? AWAY : LATER,
    since = starts || away || kept.matters === undefined ? kept.since : kept.matters;
  if (!kept.facts.size || !(now || left || (since && Date.now() - since >= waits))) return;
  const facts = [...kept.facts];
  kept.facts.clear();
  for (const [key, value] of facts) write(key, value);
}
