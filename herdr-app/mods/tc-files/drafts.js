// The edits you haven't saved, kept so that nothing you typed goes with a closed tab, a reload or a restart. Each is a file in Herdr's
// folder, <hash>.json, with the words, and the file's own words as they were when you began (`base`), which is how a save knows
// whether someone else wrote there since. What's typed is kept in memory at once, where a reload finds it, and on disk a moment later.
//
// Another script engine can write there too: for some seconds as Herdr swaps in a fresh one, the old one still gets your keys. So nothing in the folder
// is written over before it was read. Words from there that go on from ours take their place, and otherwise both stay: ours in the box, and the others set
// aside in a file of their own, <hash>-<when they were typed>.aside, until you put them back. One nobody can read is left as it is, and ours go beside it. Those
// don't end in .json, since a version before this one takes each that does for the edit itself.

import { appHome, writeTextFile } from "herdr";
import * as fs from "fs/promises";
import { joinBoxes } from "./shared/one-box.js";
import { once } from "./shared/doc-images.js";
import { startedAt } from "./shared/one-read.js";
import { isNotThere } from "./shared/open-file.js";
import { isSwapping, SWAP_MS } from "./shared/handoff.js";

// One list for every copy of the panel, by file. `drafts` is what's typed, `disk` which of those is on disk by now, and `open` who's typing
// in which. A draft is never changed, only replaced, so the two are told apart at a glance.
//
// By a file's name in the folder: `seen` is what it said as it was last read or written here, `broken` what one says that isn't an edit, `leaves` those
// that aren't needed once the edit they're for is on disk, and `done` those that say their edit is over. By the file you edit: `names` is where its edit is while its
// own place can't be read, with what was last known to be in there (`was`), and `apart` the words set aside. One of those has `over` while the editor that has the
// file open still has to say whether it takes them, and `isMain` while they're in no file of their own.
const all = (globalThis.tcFileEdits ??= {});
for (const [name, its] of Object.entries({
  drafts: new Map(),
  disk: new Map(),
  open: new Map(),
  saves: new Map(),
  jobs: new Map(),
  writing: null,
  seen: new Map(),
  names: new Map(),
  apart: new Map(),
  broken: new Map(),
  leaves: new Map(),
  done: new Set(),
  lookedAt: 0,
  gap: 0,
  news: 0,
  isAsked: false,
}))
  all[name] ??= its; // A build before this one can have made the list, with fewer of them.

// Which load of this code a copy of the panel is from. One from an earlier load has been closed by a reload.
export const BUILD = {};

const slash = (path) => path.replace(/\\/g, "/");
// Windows and a Mac take a file's name in any case, so two ways of writing it are one file.
const keyOf = (path) => slash(path).toLowerCase();
const folder = () => `${slash(appHome())}/unsaved-edits`;
// Two numbers of 32 bits each, so two files never share a name. The path itself can be too long for one.
function hash(words) {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (let i = 0; i < words.length; i++) {
    const code = words.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  return [a, b].map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
}
const ownOf = (key) => `${hash(key)}.json`;
const nameOf = (key) => all.names.get(key)?.name ?? ownOf(key);
// Tells one version of a file from another, without holding on to all of it: its length, and its end, which has when it was typed.
const stampOf = (raw) => `${raw.length} ${raw.slice(-40)}`;
const isSame = (a, b) => Boolean(a && b) && a.text === b.text && a.base === b.base;

const LOOK_MS = 1000, // A guess, as is the next one.
  MOST_MS = 60_000;
// Whether the folder is to be read: until that worked once, and again while an older engine can still write there.
export const needsLook = (now = Date.now()) =>
  all.jobs.has("read")
    ? now - startedAt() < SWAP_MS && now - all.lookedAt >= LOOK_MS
    : now - all.lookedAt >= all.gap || now < all.lookedAt;
// While another engine can write there, no file is deleted: that one counts on what it set aside there, or has just written it. One whose edit is over says so.
const isShared = () => isSwapping() || Date.now() - startedAt() < SWAP_MS;
// Those set aside that are your edit again, which is on disk in its own place.
const twins = (key) => (all.apart.get(key) ?? []).filter((one) => one.name && isSame(one, all.disk.get(key)));
// Whether there's anything to do in the folder, for the panel's timer.
export const isDue = () =>
  isBehind() ||
  needsLook() ||
  all.names.size > 0 ||
  (!isShared() && (all.leaves.size > 0 || all.done.size > 0 || [...all.apart.keys()].some((key) => twins(key).length)));
// Herdr throws at once for a file that isn't there, in place of a promise that fails, so a `catch` behind the plain call never hears of it.
const readFile = async (file) => fs.readFile(file, "utf8");
// What a file says, or null, and whether it's there. One call that fails is no answer, and waiting for the next turn can cost the last letter.
async function says(file) {
  for (let times = 0; times < 3; times++) {
    try {
      return { raw: await readFile(file), isThere: true };
    } catch {}
    try {
      if (!(await fs.exists(file))) return { raw: null, isThere: false };
    } catch {}
  }
  return { raw: null, isThere: true };
}
// Before a file opens, and with each write. What can't be read stays on disk for another look, and never keeps the others from showing.
export async function loadDrafts(sleep) {
  if (!needsLook() && !all.jobs.has("read")) return;
  const isFirst = !all.jobs.has("read");
  try {
    await once(all.jobs, "read", () => looks(true), sleep);
    if (!isFirst && needsLook()) {
      await once(all.jobs, "look", () => looks(false), sleep);
      all.jobs.delete("look");
    }
  } catch {} // It's in the log, and tried again.
}
// The next try waits longer with each that fails, and not with each that waited for it.
async function looks(isFirst) {
  try {
    await readAll(isFirst);
    all.gap = 0;
  } catch (e) {
    if (!all.gap) console.log(`tc-files: the unsaved edits couldn't be looked for yet: ${e?.message ?? e}`);
    all.gap = Math.min(Math.max(2 * all.gap, LOOK_MS), MOST_MS);
    throw e;
  }
}
// Only a folder that isn't there has none. Herdr says the same of one it can't read, so it's made, which does nothing to one that's there.
async function namesIn() {
  try {
    return await fs.readdir(folder());
  } catch {
    await makesFolder();
    return await fs.readdir(folder());
  }
}
const makesFolder = async () => fs.mkdir(folder(), { recursive: true });
async function readAll(isFirst) {
  all.lookedAt = Date.now();
  if (isFirst) for (const name of all.seen.keys()) if (!all.leaves.has(name)) all.seen.delete(name);
  const names = (await namesIn()).filter((name) => /\.(?:json|aside)$/.test(name)),
    isMain = (name) => /^[0-9a-f]{16}\.json$/.test(name),
    others = [];
  for (const name of names) {
    try {
      const was = all.seen.get(name),
        raw = await readFile(`${folder()}/${name}`);
      if (stampOf(raw) === was || all.seen.get(name) !== was) continue; // Nothing new, or it was written from here meanwhile.
      const draft = reads(name, raw);
      if (!draft) continue;
      all.leaves.delete(name); // The other engine went on in it, so it isn't what was put back any more.
      if (name === nameOf(keyOf(draft.path)) || isMain(name)) meets(draft);
      else others.push({ name, draft });
    } catch (e) {
      console.log(`tc-files: couldn't read an unsaved edit, ${name}: ${e?.message ?? e}`);
    }
  }
  for (const { name, draft } of others.sort((a, b) => b.draft.at - a.draft.at)) {
    const key = keyOf(draft.path),
      now = all.drafts.get(key);
    // The edit it was set aside for is done, or couldn't be read and is older. So this is the one you go on with, and it's written in the edit's own place.
    if (!all.open.has(key) && now === all.disk.get(key) && (!now || draft.at > now.at)) {
      all.drafts.set(key, draft);
      all.leaves.set(name, key);
      all.news++;
      if (now) setsAside(key, { ...now, name: null, isMain: true });
    } else setsAside(key, { ...draft, name });
  }
  all.lookedAt = Date.now();
}
// What a file of the folder says, or null where it's no edit.
function reads(name, raw) {
  all.seen.set(name, stampOf(raw));
  try {
    const { path, base, text, at = 0, isDone } = JSON.parse(raw);
    if (isDone) {
      all.done.add(name);
      const key = keyOf(path),
        known = all.disk.get(key);
      if (nameOf(key) !== name) return null;
      // The other engine's Save or Discard came after what was there. Words that were only read from there are over too, and those typed here are
      // written again.
      all.disk.delete(key);
      if (known?.isRead && all.drafts.get(key) === known && !all.open.has(key)) {
        all.drafts.delete(key);
        keepsAll(key); // The other engine can count on words of it that are set aside.
        all.news++;
      }
      return null;
    }
    if (typeof path === "string" && typeof text === "string" && typeof base === "string")
      return { path, base, text, at, isRead: true };
  } catch {}
  console.log(`tc-files: ${name} isn't an unsaved edit`); // Never what's in it.
  all.broken.set(name, raw);
  return null;
}
// What an edit's own file says, that this engine didn't write.
function meets(draft) {
  const key = keyOf(draft.path),
    known = all.disk.get(key),
    ours = all.drafts.get(key);
  if (isSame(draft, ours)) return void all.disk.set(key, ours);
  if (isSame(draft, known)) return;
  // Whoever wrote that had read ours, or has set it aside. So it takes our place, unless you typed here since or it's the older one.
  const goesOn = ours === known && !(known && draft.at < known.at);
  all.disk.set(key, draft);
  // What these take the place of can have words that aren't in them, so a file that could go because ours had its words stays.
  if (goesOn) keepsAll(key);
  if (goesOn && !all.open.has(key)) all.drafts.set(key, draft);
  else setsAside(key, { ...draft, name: null, isMain: true, ...(goesOn && { over: ours ?? null }) });
  all.news++;
}
const keepsAll = (key) => {
  for (const [name, its] of all.leaves) if (its === key) all.leaves.delete(name);
};
function setsAside(key, one) {
  const list = all.apart.get(key) ?? [],
    known = list.find((other) => isSame(other, one));
  if (known?.name && one.name && known.name !== one.name) all.leaves.set(one.name, key);
  else if (known && one.name) Object.assign(known, { name: one.name, isMain: false });
  // They're the edit again, so whoever wrote that can have let go of this copy. It's written once more before anything goes over them.
  else if (known && one.isMain) Object.assign(known, { name: null, isMain: true });
  if (known) return;
  // One that's still in the edit's own file was read by whoever wrote this over it. And in a file of their own, an engine went on from the ones before.
  const isOver = (other) => (one.isMain && other.isMain) || (one.name && one.name === other.name);
  all.apart.set(key, [...list.filter((other) => !isOver(other)), one]);
  all.news++;
}
const apartOf = (path) => all.apart.get(keyOf(path)) ?? [];
// The words set aside for a file, for "Put back" in its strip.
export const asides = (path) => apartOf(path).filter((one) => one.over === undefined && !isSame(one, draftOf(path)));
// What came in from another engine for the file you have open, which nothing was typed over since. Asked once: from then on it's set aside.
export function takesIn(path) {
  const one = apartOf(path).find((one) => one.over !== undefined);
  if (!one) return null;
  const isNext = (draftOf(path) ?? null) === one.over,
    key = keyOf(path);
  delete one.over;
  if (!isNext) return null;
  const next = { path: one.path, base: one.base, text: one.text, at: one.at };
  letsGo(path, [one]);
  all.drafts.set(key, next);
  if (isSame(all.disk.get(key), next)) all.disk.set(key, next);
  return next;
}
// Goes up with everything that came from the folder, for a panel to draw it.
export const news = () => all.news;

export const draftOf = (path) => all.drafts.get(keyOf(path)) ?? null;
export const isUnsaved = (path) => Boolean(draftOf(path)) || apartOf(path).length > 0;
// The file they're in goes once the edit that has them now is on disk.
function letsGo(path, some) {
  if (!some.length) return;
  for (const one of some)
    if (one.name) all.leaves.set(one.name, keyOf(path));
    else one.isLeft = true; // It can be on its way to a file.
  all.apart.set(
    keyOf(path),
    apartOf(path).filter((one) => !some.includes(one)),
  );
}
// One for each file with words that aren't saved.
export const drafts = () => [
  ...all.drafts.values(),
  ...[...all.apart].filter(([key, list]) => list.length && !all.drafts.has(key)).map(([, list]) => list.at(-1)),
];
export function keepDraft(path, base, text) {
  const was = draftOf(path),
    key = keyOf(path);
  // Put back, or typed on from, they're this edit's to keep.
  letsGo(
    path,
    apartOf(path).filter((one) => isSame(one, { base, text }) || isSame(one, was)),
  );
  if (was?.base === base && was.text === text) return; // It can be on disk already, and isn't behind again for being asked.
  all.drafts.set(key, { path: slash(path), base, text, at: Date.now() });
}
export function dropDraft(path) {
  const was = draftOf(path);
  letsGo(
    path,
    apartOf(path).filter((one) => isSame(one, was)),
  );
  all.drafts.delete(keyOf(path));
}

const behind = () =>
  [...new Set([...all.drafts.keys(), ...all.disk.keys(), ...all.names.keys()])].filter(
    // One you threw away is still there while nobody can read its own file.
    (key) => all.drafts.get(key) !== all.disk.get(key) || (!all.drafts.has(key) && all.names.get(key)?.was),
  );
export const isBehind = () => behind().length > 0;
// As Herdr closes. An edit whose file or panel you left can still be on its way, so this is asked with nothing open too, and held here as nobody else does.
export function areWritten() {
  void writeDrafts(() => Promise.resolve());
  return !isBehind(); // That's only started here.
}
joinBoxes((all.asked = { keepsNow: areWritten }));
// Brings the folder up to what's in memory, one file at a time. One that fails is tried again with the next.
// A panel that closes stops its own script midway, so another doesn't wait for it forever.
const STRANDED = 5000;
export async function writeDrafts(sleep) {
  if (all.writing && Date.now() - all.writing.at < STRANDED) {
    all.isAsked = true; // For a letter that came since, which can be the last before a fresh engine takes over.
    return;
  }
  const mine = (all.writing = { at: Date.now() });
  try {
    do {
      all.isAsked = false;
      await loadDrafts(sleep);
      for (const key of all.names.keys()) await tries(() => goesHome(key));
      for (const key of behind()) {
        await tries(() => writeOne(key));
        mine.at = Date.now();
      }
      if (!isShared()) await tidies();
    } while (all.isAsked && all.writing === mine);
  } finally {
    if (all.writing === mine) all.writing = null;
  }
}
async function tidies() {
  for (const key of all.apart.keys()) letsGo(key, twins(key));
  for (const [name, key] of all.leaves)
    await tries(async () => {
      if (behind().includes(key) || !(await isAsKept(key))) return; // What was put back isn't there yet.
      await remove(`${folder()}/${name}`);
      all.leaves.delete(name);
    });
  for (const name of all.done)
    await tries(async () => {
      all.done.delete(name); // One that stays is found at the next start.
      if (JSON.parse(await readFile(`${folder()}/${name}`)).isDone) await remove(`${folder()}/${name}`);
    });
}
// Whether an edit's own file still says what this engine last knew. Another one can have written there since, and then what's set aside is all there is of ours.
async function isAsKept(key) {
  const name = nameOf(key),
    { raw, isThere } = await says(`${folder()}/${name}`);
  if (raw !== null && stampOf(raw) === all.seen.get(name)) return true;
  if (!isThere) return !all.disk.delete(key);
  const draft = raw === null ? null : reads(name, raw);
  if (draft) meets(draft);
  return false;
}
// Back to its own place once that can be read again. What it's in until then goes only when that's done.
async function goesHome(key) {
  const own = `${folder()}/${ownOf(key)}`,
    { name, was } = all.names.get(key);
  let { raw, isThere } = await says(own);
  if (raw === null && isThere) {
    // One you threw away goes unread, once nobody else can have written there, or it would hold up a restart for as long as it can't be read.
    if (!was || all.drafts.has(key) || isShared()) return;
    await remove(own);
    isThere = false;
  }
  if (all.names.get(key)?.name !== name) return; // It moved on meanwhile.
  all.names.delete(key);
  all.leaves.set(name, key);
  if (was && isThere) all.disk.set(key, was);
  else all.disk.delete(key);
}
// Each by itself, so one the disk refuses holds up no other. It's behind still, and goes with the next.
async function tries(does) {
  try {
    await does();
  } catch (e) {
    console.log(`tc-files: an unsaved edit isn't on disk as it is yet: ${e?.message ?? e}`);
  }
}
async function writeOne(key) {
  let isNew = false; // A name that was just made up, so nobody has to say whether it's there.
  for (let times = 0; times < 3; times++) {
    const name = nameOf(key),
      file = `${folder()}/${name}`,
      was = all.seen.get(name),
      isOurs = isNew,
      { raw, isThere } = isOurs ? { raw: null, isThere: false } : await says(file);
    isNew = false;
    if (all.seen.get(name) !== was) continue; // Written from here meanwhile, by a turn that took long.
    if (raw !== null && stampOf(raw) !== was) {
      const draft = reads(name, raw);
      if (draft) meets(draft);
    }
    await makesFolder().catch(() => {}); // It's there but for the first time, and then the write says so.
    for (const one of apartOf(key)) if (!one.name) await writeAside(key, one);
    if (all.broken.has(name)) {
      if (!(await writes(`${file}.${Date.now().toString(36)}.unread`, all.broken.get(name), null))) continue;
      all.broken.delete(name);
    }
    const draft = all.drafts.get(key); // As it is by now.
    if (draft === all.disk.get(key)) return;
    if (isThere && raw === null) {
      // Nobody can read what's there, so it's left alone, and this edit has another file until someone can.
      const was = all.names.has(key) ? all.names.get(key).was : (all.disk.get(key) ?? null);
      if (all.names.has(key)) all.leaves.set(name, key);
      all.names.set(key, {
        name: `${hash(key)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}.aside`,
        was,
      });
      isNew = true;
      continue;
    }
    const text = draft ? textOf(draft) : JSON.stringify({ path: all.disk.get(key).path, isDone: true, at: Date.now() });
    if ((draft || isThere) && !(await writes(file, text, raw, isOurs))) continue; // Another engine wrote there a moment ago.
    all.seen.set(name, stampOf(text));
    if (draft) all.done.delete(name);
    else if (isThere) all.done.add(name);
    if (draft) all.disk.set(key, draft);
    else all.disk.delete(key);
    return;
  }
  throw new Error("another program keeps writing there");
}
const textOf = ({ path, base, text, at }) => JSON.stringify({ path, base, text, at });
async function writeAside(key, one) {
  const text = textOf(one);
  for (let i = 0; ; i++) {
    const name = `${hash(key)}-${one.at.toString(36)}${i ? `-${i}` : ""}.aside`;
    if (!(await writes(`${folder()}/${name}`, text, null))) continue;
    all.seen.set(name, stampOf(text));
    one.name = name;
    one.isMain = false;
    if (one.isLeft) all.leaves.set(name, key); // They were put back, or taken in, while this was written.
    return;
  }
}
// In one step, so a crash halfway leaves the words from before and not half of the new ones, and nothing another engine wrote meanwhile is written over.
// Herdr does that only up to a size. `had` is what it's to say until then, and it says whether that was so.
async function writes(file, text, had, isOurs = false) {
  for (let times = 0; times < 3; times++)
    try {
      await writeTextFile(file, text, had);
      return true;
    } catch {
      const { raw, isThere } = await says(file);
      if (raw === text) return true;
      if (isOurs) continue; // Nobody else knows the name, so nothing of theirs can be there.
      if (raw !== had || (raw === null && isThere)) return false;
    }
  await fs.writeFile(file, text);
  return true;
}
// Gone for sure: one that stayed brought words back that you had discarded, at the next start.
async function remove(file) {
  try {
    await fs.unlink(file);
  } catch (e) {
    if (!isNotThere(e)) throw e; // A program can have it locked, and then it's still there.
  }
}

// ---- who's typing where

// Two copies of the panel can have one file open, and the words of only one can be what's kept. `who` says it's still there with
// each beat, since a panel that closes says nothing.
const LOST_MS = 3000;
export const beat = (who) => {
  who.at = Date.now();
};
const holder = (path) => {
  const who = all.open.get(keyOf(path));
  return who && who.build === BUILD && Date.now() - who.at < LOST_MS ? who : null;
};
export const isElsewhere = (path, me) => {
  const who = holder(path);
  return Boolean(who) && who !== me;
};
export const holds = (path, me) => all.open.get(keyOf(path)) === me;
// Whoever has it now keeps what it had typed first, before its words are read.
export const flush = (path) => holder(path)?.flush();
export function take(path, me) {
  beat(me);
  all.open.set(keyOf(path), me);
}
export function letGo(path, me) {
  if (holds(path, me)) all.open.delete(keyOf(path));
}
// What a copy that a reload ended had open, for the one that starts in its place. Another tab that's still there isn't one.
export function leftOpen(copy) {
  for (const [key, who] of all.open)
    if (who.build !== BUILD && who.copy === copy && who.file && Date.now() - who.at < LOST_MS) {
      all.open.delete(key);
      return who;
    }
  return null;
}

// ---- when it was last saved from here, so that isn't taken for somebody else at work in it

export const noteSave = (path) => all.saves.set(keyOf(path), Date.now());
const OWN_MS = 2000;
export const isOwnSave = (path, at) => Math.abs(at - (all.saves.get(keyOf(path)) ?? 0)) < OWN_MS;
export const samePath = (a, b) => keyOf(a) === keyOf(b);
