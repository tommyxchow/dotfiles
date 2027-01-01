// The edits you haven't saved, kept so that nothing you typed goes with a closed tab, a reload or a restart. Each is a file in Herdr's
// folder, <hash>.json, with the words, and the file's own words as they were when you began (`base`), which is how a save knows
// whether someone else wrote there since. What's typed is kept in memory at once, where a reload finds it, and on disk a moment later.

import { appHome, writeTextFile } from "herdr";
import * as fs from "fs/promises";
import { joinBoxes } from "./shared/one-box.js";
import { once } from "./shared/doc-images.js";
import { isNotThere } from "./shared/open-file.js";

// One list for every copy of the panel, by file. `drafts` is what's typed, `disk` which of those is on disk by now, and `open` who's typing
// in which. A draft is never changed, only replaced, so the two are told apart at a glance.
const all = (globalThis.tcFileEdits ??= {
  drafts: new Map(),
  disk: new Map(),
  open: new Map(),
  saves: new Map(),
  jobs: new Map(),
  writing: null,
});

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
const fileOf = (key) => `${folder()}/${hash(key)}.json`;

// Herdr throws at once for a file that isn't there, in place of a promise that fails, so a `catch` behind the plain call never hears of it.
const readFile = async (file) => fs.readFile(file, "utf8");
// Once for each script engine. One that can't be read stays on disk for another look, and never keeps the others from showing.
export const loadDrafts = (sleep) => once(all.jobs, "read", readAll, sleep);
async function readAll() {
  let names = [];
  try {
    names = await fs.readdir(folder());
  } catch {
    return; // None yet.
  }
  for (const name of names.filter((name) => name.endsWith(".json"))) {
    try {
      const draft = JSON.parse(await readFile(`${folder()}/${name}`)),
        key = keyOf(draft.path);
      if (typeof draft.text !== "string" || typeof draft.base !== "string") continue;
      if (all.drafts.has(key) || all.disk.has(key)) continue; // What's typed since is newer.
      all.drafts.set(key, draft);
      all.disk.set(key, draft);
    } catch (e) {
      console.log(`tc-files: couldn't read an unsaved edit, ${name}: ${e?.message ?? e}`);
    }
  }
}

export const draftOf = (path) => all.drafts.get(keyOf(path)) ?? null;
export const drafts = () => [...all.drafts.values()];
export function keepDraft(path, base, text) {
  const was = draftOf(path);
  if (was?.base === base && was.text === text) return; // It can be on disk already, and isn't behind again for being asked.
  all.drafts.set(keyOf(path), { path: slash(path), base, text, at: Date.now() });
}
export const dropDraft = (path) => all.drafts.delete(keyOf(path));

const behind = () =>
  [...new Set([...all.drafts.keys(), ...all.disk.keys()])].filter((key) => all.drafts.get(key) !== all.disk.get(key));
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
  if (all.writing && Date.now() - all.writing.at < STRANDED) return;
  const mine = (all.writing = { at: Date.now() });
  try {
    await loadDrafts(sleep);
    for (const key of behind()) {
      // Each by itself, so one the disk refuses holds up no other. It's behind still, and goes with the next.
      try {
        const draft = all.drafts.get(key),
          file = fileOf(key);
        if (draft) {
          await fs.mkdir(folder(), { recursive: true });
          await write(file, draft);
          all.disk.set(key, draft);
        } else {
          await remove(file);
          all.disk.delete(key);
        }
      } catch (e) {
        console.log(`tc-files: an unsaved edit isn't on disk as it is yet: ${e?.message ?? e}`);
      }
      mine.at = Date.now();
    }
  } finally {
    if (all.writing === mine) all.writing = null;
  }
}
// In one step, so a crash halfway leaves the words from before and not half of the new ones. Herdr does that only up to a size.
async function write(file, draft) {
  const text = JSON.stringify(draft),
    had = await readFile(file).catch(() => null);
  try {
    await writeTextFile(file, text, had);
  } catch {
    const now = await readFile(file).catch(() => null);
    if (now === text || (now !== had && isNewer(now, draft))) return; // Another Herdr wrote there a moment ago.
    await fs.writeFile(file, text);
  }
}
function isNewer(text, { at }) {
  try {
    return JSON.parse(text).at > at;
  } catch {
    return false;
  }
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
