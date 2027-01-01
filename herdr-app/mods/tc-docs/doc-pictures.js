// The pictures of a doc as the page draws them: small copies that doc-pictures.mjs makes beside the page and that stay between starts, so a doc
// that was open before has all of them, and how tall each is, in its first draw. No picture's bytes come through here. All panels share 256 MB
// of memory, and a doc of 72 pictures read 275 MB of them only to learn how tall each was (2026-12-30).
//
// What's enlarged is the whole file, which `copyImage` (store.js) copies then.

import { appHome, writeTextFile } from "herdr";
import * as fs from "fs/promises";
import { STRANDED, pictureKind } from "./shared/doc-images.js";
import { isVideo, resolvePath } from "./shared/markdown.js";
import { unlessCut } from "./shared/unless-cut.js";
import { helperOnPc, seenOnPc } from "./shared/where.js";

export const READY = "docs-ready";
const SCRIPT = "tc-docs/doc-pictures.mjs",
  KNOWN = "known.json",
  LOOKS_MS = 25, // Between two looks for the next answer.
  WITHIN_MS = 15_000, // How long one run goes on, and then the next can start with other ones.
  LIMIT_MS = 24_000,
  LATE_MS = 60_000, // It's tidied once Herdr has long started.
  HOUR = 3_600_000,
  MANY = 200, // Sizes asked for in one go, so its answer is read in one short step.
  SIZES_MS = 30 * 24 * HOUR; // A size without a copy is asked for again after this, so those of deleted docs go.

const home = () => appHome().replace(/\\/g, "/"),
  folder = () => `${home()}/${READY}`;
// By the picture's own path: { id, size, name, small, clip, used }, with no name until it's there, and its `light` copy as { of, id, name, small }. All panels share it, and it outlives a reload.
const all = (globalThis.tcDocPictures ??= {
  known: new Map(),
  asked: 0,
  room: 0,
  read: false,
  turn: 0,
  saved: 0,
});
Object.assign(all, { turn: all.turn ?? 1, saved: all.saved ?? 0 }); // One from before the list had these isn't saved.
all.sized ??= new Set(); // Whose size was asked for since the start, there or not.
// By the copy, as the page has its path: where the picture itself is.
const sources = (globalThis.tcDocPictureSources ??= new Map());

const at = (name) => (name ? `${READY}/${name}` : null);
const learn = (path, one) => {
  all.known.set(path, one);
  for (const [its, from] of [
    [one, path],
    [one.light, one.light?.of],
  ])
    if (its?.name) sources.set(at(its.name), { from, small: at(its.small) });
};
// What was kept from the last time Herdr was up. Each page reads it by itself until one has: Herdr can end a read with the page that began it, and
// whoever waited for that one would wait for ever, with no docs.
export const recallPictures = async (cx) => {
  if (!all.read) await unlessCut(cx, recall(), STRANDED).catch(() => {});
};
async function recall() {
  try {
    const { room, pictures } = JSON.parse(await fs.readFile(`${folder()}/${KNOWN}`, "utf8"));
    all.room ||= room;
    for (const [path, one] of pictures) if (!all.known.has(path)) learn(path, one);
  } catch {
    /* There's none yet, or it was cut short: they're looked at again. */
  }
  all.read = true;
}
// Two pages can save at once, so one whose list isn't the newest by the time it's written saves again. One that's cut off by its page closing
// leaves it to the next save.
const keep = async () => {
  if (!all.read) return; // Or it would drop what it hasn't read yet.
  while (all.saved !== all.turn) {
    const { turn } = all,
      pictures = [...all.known].filter(([, { name, size, used }]) => name || (size && Date.now() - used < SIZES_MS));
    try {
      await fs.writeFile(`${folder()}/${KNOWN}`, JSON.stringify({ room: all.room, pictures }));
    } catch (e) {
      console.log(`tc-docs: pictures: can't keep the list: ${e?.message ?? e}`);
      break; // The next change saves it.
    }
    all.saved = turn;
  }
};

// A picture as the page takes it (`imageOf` in main.js), or null before anyone looked at it. Its size can be known before its copy is there.
export function readyPicture(path) {
  const one = all.known.get(path);
  if (!one?.size && !one?.name) return null;
  const { size, name, light, clip } = one;
  return name
    ? {
        path: at(name),
        size,
        loading: false,
        slow: false,
        ...(light?.name && { light: at(light.name) }),
        ...(clip && { clip: { ...clip, file: path } }),
      }
    : { size, loading: true, slow: false };
}
// Another word once any picture is known better than before, for what goes through all of a doc's.
export const picturesAt = () => `${all.turn}|${all.known.size}`;
export const isReady = (copy) => Boolean(copy?.startsWith(`${READY}/`));
// The file a copy is of, for whoever takes the picture itself, and the small one made with it.
export const sourceOf = (copy) => sources.get(copy)?.from ?? null;
export const smallReady = (copy) => sources.get(copy)?.small ?? null;

// Whether it's one the helper takes. Reading `//host/share` would sign in to that host, just from opening the page.
export const canReady = (path) =>
  Boolean(path) && !path.startsWith("//") && (isVideo(path) || Boolean(pictureKind(path)));

// Has these pictures' copies made, the first ones first. `tell(paths)` hears which of them are known better now, several times, and
// `goesOn()` says whether anyone still waits. Comes back with those that are gone and those it couldn't do.
// `scales` is for one that's shown in part: how many pixels each of its own needs.
export async function readyPictures(paths, room, sleep, tell, goesOn = () => true, scales = new Map()) {
  const gone = [],
    failed = [];
  all.room = Math.max(all.room, room);
  let rest = paths;
  while (rest.length && goesOn()) {
    const left = await oneRun(rest, room, sleep, tell, { gone, failed }, { scales });
    if (left.length === rest.length) return { gone, failed: [...failed, ...left] }; // It can't here, so nobody asks for ever.
    rest = left;
  }
  await keep();
  return { gone, failed };
}
async function oneRun(paths, room, sleep, tell, { gone, failed }, { sizes = false, scales = new Map() } = {}) {
  const ask = `${folder()}/ask-${Date.now()}-${++all.asked}.json`,
    by = new Map(paths.map((path) => [seenOnPc(path), path])),
    rest = new Set(paths);
  let ended = null,
    n = 0;
  const hear = async () => {
    const file = `${ask}.${n}`;
    let answer;
    try {
      if (!(await fs.exists(file))) return false;
      answer = JSON.parse(await fs.readFile(file, "utf8"));
    } catch {
      return false;
    }
    n++;
    fs.unlink(file).catch(() => {});
    const news = [];
    for (const { path: seen, id, size, name, small, light, clip, ...one } of answer.seen) {
      const path = by.get(seen);
      if (!rest.has(path)) continue;
      const waits = (its) => its && !its.name && !its.failed;
      if (one.gone || (!name && one.failed)) {
        rest.delete(path);
        (one.gone ? gone : failed).push(path);
        if (one.failed && !one.gone) console.log(`tc-docs: can't make ${path} ready: ${one.failed}`);
        all.known.delete(path);
        if (one.gone) news.push(path); // The other is still on its way another way (readPictures in main.js).
        continue;
      }
      const was = all.known.get(path),
        isWhole = name && !waits(light);
      if (isWhole) rest.delete(path);
      // The copy it has stays up until the new one is there.
      else if (was?.name || !size || was?.id === id) continue;
      const its = {
        id,
        size,
        used: Date.now(),
        ...(clip && { clip }),
        name: isWhole ? name : null,
        small: isWhole ? small : null,
        light: isWhole && light?.name ? { of: light.path, id: light.id, name: light.name, small: light.small } : null,
      };
      const isSame = was?.name === its.name && was?.light?.name === its.light?.name && was?.small === its.small;
      if (!isSame || its.used - was.used > HOUR) all.turn++;
      learn(path, its);
      news.push(path);
    }
    if (news.length) tell(news);
    return true;
  };
  try {
    await fs.mkdir(folder(), { recursive: true });
    await writeTextFile(
      ask,
      JSON.stringify({
        folder: folder(),
        room,
        pictures: [...by.keys()],
        within: WITHIN_MS,
        sizes,
        scales: Object.fromEntries([...scales].map(([path, scale]) => [seenOnPc(path), scale])),
      }),
      null,
    );
    helperOnPc(SCRIPT, [ask], { timeout: LIMIT_MS }).then(
      (said) => (ended = said),
      (e) => (ended = { code: 1, stderr: String(e?.message ?? e) }),
    );
    const until = Date.now() + LIMIT_MS;
    for (;;) {
      const isOver = ended;
      if (await hear()) continue;
      if (isOver || Date.now() > until) break;
      await sleep(LOOKS_MS);
    }
    if (ended?.code) console.log(`tc-docs: pictures: ${ended.stderr?.trim()}`);
  } catch (e) {
    console.log(`tc-docs: pictures: ${e?.message ?? e}`);
  } finally {
    fs.unlink(ask).catch(() => {});
  }
  return [...rest];
}

// Has the pictures of these docs made before anyone opens one, one doc at a time. `room(doc)` is how wide its page draws one at most, asked only
// until a page was up once.
const ahead = (globalThis.tcDocPicturesAhead ??= { did: new Map(), at: 0 });
export async function preparePictures(docs, room, rest) {
  if (Date.now() - ahead.at < LIMIT_MS) return; // Another page is at it, and the next change in any doc asks again.
  ahead.at = Date.now();
  for (const doc of docs) {
    if (ahead.did.get(doc.key) === doc.hash) continue;
    ahead.at = Date.now();
    await rest();
    const paths = [
      ...new Set(doc.blocks.filter(({ kind }) => kind === "image").map(({ src }) => resolvePath(src, doc.path))),
    ].filter(canReady);
    // After a start those that are known were made for this version already, or its page looks again.
    const asks = ahead.did.has(doc.key) ? paths : paths.filter((path) => !all.known.get(path)?.name);
    ahead.did.set(doc.key, doc.hash);
    if (!asks.length) continue;
    const beats = (ms) => {
      ahead.at = Date.now();
      return rest(ms);
    };
    await readyPictures(asks, all.room || room(doc), beats, () => {});
  }
  ahead.at = 0;
}

// Has one picture made that a card is about to show, once at a time for each.
const cards = (globalThis.tcDocPicturesForCards ??= new Set());
export async function preparePicture(path, room, rest) {
  if (cards.has(path) || all.known.get(path)?.name) return;
  cards.add(path);
  try {
    await readyPictures([path], all.room || room, rest, () => {});
  } finally {
    cards.delete(path);
  }
}

// How large every picture in these docs is, so even one nobody opened before has the right heights in its first draw. Those that were looked at
// once aren't asked for again, as opening their doc does that.
export async function learnSizes(docs, rest) {
  const paths = new Set();
  for (const [i, doc] of docs.entries()) {
    if (i % 25 === 24) await rest();
    for (const { kind, src } of doc.blocks) {
      if (kind !== "image") continue;
      const path = resolvePath(src, doc.path);
      if (canReady(path) && !all.known.has(path) && !all.sized.has(path)) paths.add(path);
    }
  }
  const asks = [...paths];
  for (const path of asks) all.sized.add(path);
  for (let i = 0; i < asks.length; i += MANY)
    await oneRun(asks.slice(i, i + MANY), all.room, rest, () => {}, { gone: [], failed: [] }, { sizes: true });
  await keep();
}

// Once a start, and not while anything else is going on.
export async function tidyPictures(sleep) {
  if (all.tidied || !all.read) return; // Without what was kept, every copy would look like one that nothing needs.
  all.tidied = true;
  await sleep(LATE_MS);
  const list = [...all.known].flatMap(([path, { id, used, light }]) => [
    { path: seenOnPc(path), id, used },
    ...(light ? [{ path: light.of, id: light.id, used }] : []),
  ]);
  if (!list.length) return;
  const file = `${folder()}/tidy.json`;
  await fs.writeFile(file, JSON.stringify(list));
  const { code, stdout } = await helperOnPc(SCRIPT, ["tidy", folder(), file], { timeout: LIMIT_MS });
  if (code !== 0) return;
  const gone = new Set(JSON.parse(stdout));
  for (const [path, { id }] of all.known) if (gone.has(id)) all.known.delete(path);
  if (gone.size) all.turn++;
  await keep();
}
