// What a panel knew, for the copy of it that comes next. An update starts a panel over, and its new copy had read nothing yet: for four
// seconds the Inbox was empty and Home had no requests, so all under them jumped up and back (2026-12-25). Now the first draw has it all.
//
// The engine all panels share keeps it, and only by a WeakRef: a panel that's closed takes it along. It's on only where a panel is one file,
// since bundle-mods.mjs is what knows which code is the same, and then puts in these names. Tests set them to try it.

const isOn = () => Boolean(globalThis.TC_CARRIES_ON);
const all = () => (globalThis.tcCarriesOn ??= new Map());
const known = (name) => {
  const { code, ref } = all().get(name) ?? {},
    it = ref?.deref();
  return it && { code, it };
};
const keep = (name, code, it) => all().set(name, { code, ref: new WeakRef(it) });

// ---- when what was handed on doesn't fit
//
// What comes from older code may not be what this code draws. A draw that fails on it would lay an error over the panel, so the first
// draws that fail give all of it back, and the panel goes on as at any start (motion.js). What was lent is noted by a WeakRef and only for
// that long, since Herdr keeps whatever a panel's file holds until its engine is replaced: each update left the last copy's docs there.
const FIRST_MS = 10_000, // By then it has read everything itself, and an error is its own.
  GIVES_MS = 2000; // How long after it the rows that still hold what was given back may fail on it too.
let lent = [], // Those that were lent something, each since when: a tab can start its page long after the panel's code came.
  gaveAt = -Infinity;
const marks = new WeakMap(); // Each one's fields: what each was lent, and what it had.
const lately = () => lent.filter(({ ref, at }) => ref.deref() && Date.now() - at < FIRST_MS);
// What `owners` were lent, or all of them lately. Gives whether there was anything.
export function giveBack(...owners) {
  const from = owners.length ? owners : lately().map(({ ref }) => ref.deref());
  let any = false;
  for (const owner of from) {
    for (const [field, { value, was }] of marks.get(owner) ?? []) {
      any = true;
      if (owner[field] === value) owner[field] = was;
    }
    marks.delete(owner);
  }
  lent = lent.filter(({ ref }) => !from.includes(ref.deref()));
  if (any) gaveAt = Date.now();
  return any;
}
export const justGave = () => Date.now() - gaveAt < GIVES_MS;
// Puts `values` in `owner`, until that turns out wrong. What it has read itself since stays.
export function lendTo(owner, values) {
  if (!marks.has(owner)) {
    marks.set(owner, new Map());
    lent = [...lately(), { ref: new WeakRef(owner), at: Date.now() }];
  }
  for (const [field, value] of Object.entries(values)) marks.get(owner).set(field, { value, was: owner[field] });
  Object.assign(owner, values);
}
// How large things were laid out, for good: Herdr says a size once, and again only when it's another. One that was given back stayed out until
// the window was resized. They're numbers, or numbers by a key, and anything else isn't a size.
const isSize = (value) =>
  typeof value === "number" || (value instanceof Map && [...value.values()].every((one) => typeof one === "number"));
export const sizeAs = (owner, sizes) =>
  Object.assign(owner, Object.fromEntries(Object.entries(sizes).filter(([, value]) => isSize(value))));
// For once `owner` has read these fields itself, or everything: they're its own from here on. Gives whether any was still lent, and then what
// was read is kept even where it says the same, or it would be given back with nothing to read it again.
export function reads(owner, ...fields) {
  const its = marks.get(owner);
  if (!its) return false;
  const were = fields.length ? fields.filter((field) => its.delete(field)) : [...its.keys()];
  if (!fields.length || !its.size) marks.delete(owner);
  return were.length > 0;
}
// For what's done with it as a panel starts, where an error would leave the panel out for good.
export function trying(work) {
  try {
    work();
  } catch (e) {
    console.log(`what the last copy knew didn't fit: ${e?.message ?? e}`);
    giveBack();
  }
}

// For what there's one of: `owner` gets what the one before it had in these fields, and hands it on in turn. The code may be newer than
// what's in them, so they're for the first draws only, and each is read again as at any start. `sizes` are the fields that are sizes, and
// `also` gets the one before it, for what can only be asked of it now, like where a list is scrolled (stays-down.js).
export function takeOver(name, owner, fields, sizes = [], also = null) {
  if (!isOn()) return false;
  const was = known(name)?.it;
  keep(name, null, owner);
  if (!was) return false;
  const had = (fields) =>
    Object.fromEntries(fields.flatMap((field) => (was[field] === undefined ? [] : [[field, was[field]]])));
  lendTo(owner, had(fields));
  sizeAs(owner, had(sizes));
  also?.(was);
  return true;
}

// For an engine that starts afresh, as after some updates and with Herdr itself. Nothing is left in memory then, so this has it from disk: what
// `owner` gave `keepLast` under this name goes in its fields until it has read them itself. `made` turns what was kept into them. Gives whether there
// was any.
export function lastKnown(name, owner, made = (was) => was) {
  try {
    const was = JSON.parse(localStorage.getItem(name) ?? "null");
    if (was) lendTo(owner, made(was));
    return Boolean(was);
  } catch (e) {
    console.log(`what was kept of ${name} can't be read: ${e?.message ?? e}`);
    return false;
  }
}
export function keepLast(name, its) {
  const text = JSON.stringify(its);
  if (text !== localStorage.getItem(name)) localStorage.setItem(name, text);
}

// What all copies of the same code keep together, or `make` for the first of them. Whoever asks holds on to it, or it goes. Newer code starts on its own: a first draw that worked out
// 300 docs again would be cut off, and Herdr then has nothing to fall back on.
export function together(name, code, make) {
  if (!isOn() || !code) return make();
  const was = known(name);
  if (was?.code === code) return was.it;
  // A file Herdr keeps can still hold a cache. Let its replacement release the old contents.
  const it = make(was?.it);
  keep(name, code, it);
  return it;
}

// Plain things by a key, for as long as the engine runs. The newest sixty, since nobody says when a pane is gone.
export function lasting(name) {
  if (!isOn()) return new Map();
  const its = all().get(name) ?? new Map();
  all().set(name, its);
  for (const key of [...its.keys()].slice(0, -60)) its.delete(key);
  return its;
}

// For what there can be many of, like pages: those before `owner` that are still in memory, the newest last. Each has to say itself which
// of them it follows, and to copy what it takes, since one still on screen goes on with its own.
export function earlier(name, owner, most = 12) {
  if (!isOn()) return [];
  const were = (all().get(name) ?? []).filter((ref) => ref.deref());
  all().set(name, [...were, new WeakRef(owner)].slice(-most)); // The list itself is held, or closing the newest page would lose the rest.
  return were.map((ref) => ref.deref());
}
