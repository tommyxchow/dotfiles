// What each doc said the last two times you read it, so a change can show what stood there before. docs-read.json has only short keys of
// the lines, which are enough to say that one is new. This has the words themselves: a file for each version, next to docs-saved, that's
// written once and never changed. The record in docs-read.json says which file is which version, so a doc that moves takes its words along
// with its record, and no file is ever renamed or merged. With no file, or one that can't be read, a change is marked by the keys alone.
//
// A page can close at any moment, and then nothing it had asked for ever comes back. So nobody waits here for what another page asked, a
// list of docs waits for nothing here at all, and what wasn't written is written the next time around.

import { appHome, home, readTextFile, writeTextFile } from "herdr";
import * as fs from "fs/promises";
import { folders, slash } from "./shared/doc-paths.js";
import { readdir } from "./shared/where.js"; // The docs can be in a Linux beside Windows. What's kept here never is.

const FOLDER = "docs-were",
  ID = /^[a-z0-9]+-[a-z0-9]+$/,
  LONGEST = 2 ** 20 / 3, // Herdr reads no file over 1 MiB, and a letter is up to three bytes.
  // A doc that's deleted and written anew, as some editors save, is only gone for a moment.
  GONE_MS = 60_000,
  AGAIN_MS = 60_000, // After a write that failed.
  HERDRS = /^\.herdr-app-write-(\d+)$/, // What Herdr writes before it takes a file's place, by the time in nanoseconds.
  TEXTS = Symbol.for("tc-docs.old-texts");
const folder = () => `${slash(appHome())}/${FOLDER}`,
  fileOf = (id) => `${folder()}/${id}.json`;
// All copies of the code share it, as they do the record (store.js). `known` has the pieces by the file's name, `owed` what's to be
// written still, `missed` since when a doc isn't there, and `due` when to look again.
function texts() {
  const at = appHome();
  if (globalThis[TEXTS]?.home !== at)
    globalThis[TEXTS] = { home: at, known: new Map(), owed: new Map(), missed: new Map(), due: Infinity };
  return globalThis[TEXTS];
}
const isPiece = (piece) => typeof piece?.kind === "string" && typeof piece.text === "string";
// A file's pieces, or null for one that isn't whole.
function piecesIn(text) {
  try {
    const { pieces } = JSON.parse(text);
    return Array.isArray(pieces) && pieces.every(isPiece) ? pieces : null;
  } catch {
    return null;
  }
}

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12) || "0"}`;
// The pieces of a version, once they're here, or null.
export const oldPieces = (id) => texts().known.get(id) ?? null;

// Reads the files of these versions, and says whether that told anything new.
export async function loadOld(ids) {
  const { known } = texts(),
    asked = ids.filter((id) => ID.test(id ?? "") && !known.has(id));
  await Promise.all(
    asked.map(async (id) => {
      const pieces = piecesIn(await readTextFile(fileOf(id)).catch(() => null));
      if (pieces && !known.has(id)) known.set(id, pieces);
    }),
  );
  return asked.some((id) => known.has(id));
}

// Whether these are the words a file has. The short keys of the lines don't say how often one stands there, or where.
export const isKept = (id, blocks) => {
  const pieces = oldPieces(id);
  return (
    pieces?.length === blocks.length &&
    blocks.every(({ kind, text }, i) => pieces[i].kind === kind && pieces[i].text === (text ?? ""))
  );
};

// What a doc says as it's read, under a name of its own. It's known at once, since the next draw can ask for it, and written by `tidyOld`.
export function keepOld(id, blocks) {
  const { known, owed } = texts();
  if (!known.has(id))
    known.set(
      id,
      blocks.map(({ kind, text }) => ({ kind, text: text ?? "" })),
    );
  owed.set(id, JSON.stringify({ pieces: known.get(id) }));
}
// Herdr changes a file in one step, but writes a new one right where it goes, and closing it then leaves half of one. So the file is made
// with nothing in it first, which counts as none.
async function write(id, text) {
  const path = fileOf(id),
    there = await readTextFile(path);
  if (there && piecesIn(there)) return;
  if (there == null) await writeTextFile(path, "", null);
  await writeTextFile(path, text, there ?? "");
}

// Whether a doc was deleted, which only its folder can say: the names in there are without it, or without a folder on its way. A folder
// that can't be read, like one on a drive that's off, says nothing.
async function isDeleted(key) {
  const path = key.replace(/^~(?=\/)/, () => slash(home()));
  let dir = folders().find((one) => path.startsWith(`${one}/`));
  if (!dir) return false;
  try {
    for (const name of path.slice(dir.length + 1).split("/")) {
      if (!(await readdir(dir)).some((one) => isSame(one, name))) return true;
      dir = `${dir}/${name}`;
    }
  } catch {}
  return false;
}
const isSame = (a, b) => a.normalize().toLowerCase() === b.normalize().toLowerCase();

// The names of a doc's files: `text` is the last version read, and `beforeText` the one before it.
export const idsOf = (one) => [one?.text, one?.beforeText].filter(Boolean);

// Writes what's owed, and deletes every file that no doc goes by any more. `record()` gives what docs-read.json has by a doc's key, a new
// object after each change, `isListed` whether a doc is in the list, or null before there's one, and `isSaved` whether the record is on
// disk as it is here. Until it is, a start would go by the older one, so nothing is deleted.
export async function tidyOld({ record, isListed, isSaved }) {
  const all = texts(),
    dir = folder(),
    now = Date.now();
  // Until this is done it's due again, for a page that closes in the middle of it.
  const was = all.due;
  all.due = now + AGAIN_MS;
  // Asked for each file, since you can read a doc meanwhile, and gone through again only then: there are hundreds of docs, all in one step.
  const dead = new Set();
  let from = null,
    names = null;
  const isWanted = (id) => {
    if (record() !== from) {
      from = record();
      names = new Set(Object.entries(from).flatMap(([key, one]) => (dead.has(key) ? [] : idsOf(one))));
    }
    return names.has(id);
  };
  if (all.owed.size) {
    try {
      await fs.mkdir(dir, { recursive: true });
      for (const [id, text] of [...all.owed]) {
        if (text.length <= LONGEST && isWanted(id)) await write(id, text);
        all.owed.delete(id);
      }
    } catch (e) {
      console.log(`tc-docs: can't save what a doc said: ${e?.message ?? e}`);
    }
  }
  // Another copy of the code can have what this one hasn't, so it leaves the rest as due as it was.
  if (!isListed || !isSaved()) return void (all.owed.size || was <= now || (all.due = was));
  try {
    await fs.mkdir(dir, { recursive: true });
    const files = await fs.readdir(dir),
      here = new Set(files),
      docs = record(),
      hasFile = (key) => idsOf(docs[key]).some((id) => here.has(`${id}.json`));
    for (const key of all.missed.keys()) if (!hasFile(key)) all.missed.delete(key);
    for (const key of Object.keys(docs)) {
      // This list can be older than the one another copy missed it in, so then the folder says.
      if (!hasFile(key) || (isListed(key) && !all.missed.has(key))) continue;
      if (!(await isDeleted(key))) all.missed.delete(key);
      else if (now - (all.missed.get(key) ?? all.missed.set(key, now).get(key)) >= GONE_MS) dead.add(key);
    }
    from = null;
    for (const name of files) {
      const theirs = HERDRS.exec(name);
      if (theirs ? now - Number(theirs[1]) / 1e6 < GONE_MS : !name.endsWith(".json")) continue;
      if (theirs || (isSaved() && !isWanted(name.slice(0, -".json".length)))) await fs.unlink(`${dir}/${name}`);
    }
    for (const id of all.known.keys()) if (!isWanted(id)) all.known.delete(id);
    for (const key of dead) all.missed.delete(key);
    if (!all.owed.size) all.due = Math.min(...[...all.missed.values()].map((since) => since + GONE_MS), Infinity);
  } catch (e) {
    console.log(`tc-docs: can't tidy what docs said: ${e?.message ?? e}`);
  }
}
export const isDue = () => Date.now() >= texts().due;
