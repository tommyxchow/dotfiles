// Where the docs come from, and what this machine remembers about reading them.

import { readNothing } from "./shared/read-words.js";
import { home, readTextFile, run, shared, appHome, writeTextFile } from "herdr";
import { aboutOf } from "./about.js";
import { capital } from "./shared/decision.js";
import { readsIn } from "./reads.js";
import { sameQuestion } from "./shared/answer-text.js";
import { plain, withoutComments } from "./shared/markdown.js";
import {
  brief,
  readingDoc,
  lineKeys,
  newPictures,
  changedLines,
  changedPieces,
  needsYou,
  isReport,
  unreadCount,
  findRepeats,
  lastAsked,
  verdictIn,
  forgetPieces,
  fileNamed,
  REWRITTEN,
} from "./docs.js";
import { listing, trustNoMore } from "./listing.js";
import { readForCard } from "./next.js";
import { idsOf, isDue, isKept, keepOld, loadOld, newId, oldPieces, tidyOld } from "./old-texts.js";
import { askOf, questionsIn } from "./questions.js";
import { PLACES } from "./places.js";
import { recallQuestions } from "./shared/questions.js";
import { closedDoc, copyLong, docWith, forgetSaved, savedDocs, saveOne, stampOf } from "./saved-docs.js";
import { isAllOnWay, isAtRest } from "./answers.js";
import { restsNow } from "./shared/at-rest.js";
import { ANSWERS, MOVED, answersTo, askedAt, keepAnswers, keyNow } from "./shared/doc-answers.js";
import { isFromBefore, isUnsent } from "./shared/sent-back.js";
import { freeSecondOf } from "./shared/two-versions.js";
import { COMMENTS, allComments, commitComments, commentsOn, newReplies } from "./shared/doc-comments.js";
import { THREADS } from "./shared/doc-threads.js";
import { atMost } from "./shared/at-most.js";
import { together } from "./shared/carry-on.js";
import { DOC_LIST, DOC_WORDS, NEEDS_DOCS, READS, taskOf } from "./shared/docs-page.js";
import { oneRead, read as readShared, usesNote, write } from "./shared/one-read.js";
import { tell, tellOrWrite, tellSame, told, toldKept, withoutTime } from "./shared/tell.js";
import { imageCopier } from "./shared/doc-images.js";
import { folders, keyOf, slash } from "./shared/doc-paths.js";
import { job } from "./shared/stalls.js";
import { readdir } from "./shared/where.js";
import { Words } from "./shared/words.js";
import { wordsIn } from "./search-docs.js";
import { changeSteps, LOST } from "./was.js";

// Files parsed so far by path, shared by every copy of the page, so a refresh reads only
// what was saved since. `turn` is the load that read it.
// The next copy of the same code has all of it from the first draw. It counts its loads on from there, as `turn` does, or what it reads would
// be older than what it was handed.
const holds = () => ({ parsed: new Map(), latest: null, asked: 0, landed: 0 });
let held = together("docs", globalThis.TC_STORE_CODE, holds),
  { parsed } = held;
// Those being read now. The Docs part in the sidebar and each page load them all, so whichever wakes next reads on where the last left off.
const reading = new Map();

const SAME_SECOND = 5000; // With room for a slow listing.

// Whether the file still says what this doc was read from, without listing every folder again, which takes a second on
// Windows. It gives the doc as it was read last, or null.
export async function stillAsRead({ path }) {
  const known = parsed.get(path);
  try {
    return known && (await readTextFile(path)) === known.text ? known.doc : null;
  } catch {
    return null;
  }
}

// The last list any copy loaded. Listing takes up to a second on Windows, so a page that
// opens starts from the list of the part in the sidebar.
let unsaved = Boolean(held.latest); // Whether what's saved for the next start may not have all of it.
export const lastDocs = () => held.latest;

// Herdr keeps the code of every load of a panel in memory until the engine all panels share is replaced, along with all that
// code holds, and never tells it that it's out. Here that's every doc. The part in the sidebar and the pages can be on copies of the same code
// too, each with docs of its own, so a copy is out only once none of its panels runs any more: each says so every second, and one
// that the others don't hear for this many of theirs lets its docs go.
const COPIES = Symbol.for("tc-docs.copies"),
  UNHEARD = 10;
export const HEARD_MS = 1000;
export const LET_GO = new Error("this copy of the code let its docs go"); // What ends a load under way then, wherever it waits.
let life = 0, // Goes up each time it lets go.
  out = false,
  said = -Infinity;
export const lives = () => life;
const mine = {
  missed: 0,
  letGo() {
    life++;
    out = true;
    held = holds();
    ({ parsed } = held);
    reading.clear();
    worked.clear();
    docWords = null;
    forgetPieces();
    forgetSaved();
  },
};
// Says that a panel on this copy runs, and gives how often the copy let go: a panel that sees that change reads its docs again.
export function holdDocs(now = performance.now()) {
  const copies = (globalThis[COPIES] ??= new Set());
  copies.add(mine);
  mine.missed = 0;
  out = false;
  if (now - said < HEARD_MS * 0.9) return life; // Many pages of one copy count as one, or they'd outrun another's.
  said = now;
  copyLong();
  for (const copy of copies)
    if (copy !== mine && ++copy.missed > UNHEARD) {
      copies.delete(copy);
      copy.letGo();
    }
  return life;
}
// For a load, which ends once its copy has let go, or it would fill it again, and tell the others of the few docs it still had.
const lifeline = () => {
  const from = life;
  return () => {
    if (out || from !== life) throw LET_GO;
  };
};

// Herdr cuts off a step at about half a second, and then the list never loads. `rest` waits for real, which is what gives
// the work after it a step of its own.
async function readInSteps(path, text, rest) {
  if (reading.get(path)?.text !== text) reading.set(path, { text, work: null, read: null });
  const mine = reading.get(path);
  while (!mine.read) {
    const work = mine.work ?? readingDoc(fileNamed(path), text);
    mine.work = null; // One that's cut off can't go on, so the next to wake starts again.
    const step = work.next();
    if (step.done) mine.read = step.value;
    else mine.work = work;
    // The last step used to pause before the summary. Packing now computes it too.
    await rest();
  }
  if (reading.get(path) === mine) reading.delete(path);
  return mine.read;
}

// Saves a part of what was read for the next start, if any changed, and gives whether more is left. The Docs part in the sidebar asks each second.
export function saveRead(now) {
  if (unsaved && held.latest)
    unsaved = saveOne(
      held.latest.flatMap(({ path }) => parsed.get(path) ?? []),
      now,
    );
  return unsaved;
}

// The window can't draw while docs are read, so they're read one after another, and once this much time has gone into it
// there's a wait. One after every step would take far longer in all, since a wait can last a whole frame. The Docs part in the sidebar and
// each page load at once, so one whose wait ends right as another stops waits again, or they'd take turns with no gap.
// The very first read, as Herdr starts, holds up an empty page, so it stops less often: two thirds of it was waiting, as each
// wait then takes 50 to 90ms.
const BUSY = 8,
  FIRST = 40,
  GAP = 10;
let stopped = 0; // When the last of them stopped.
function paced(wait, busy = BUSY) {
  const ended = lifeline();
  let since = Date.now();
  const rest = async () => {
    ended();
    if (Date.now() - since < busy) return;
    const mine = (stopped = Date.now());
    do await wait();
    while (stopped !== mine && Date.now() - stopped < GAP);
    since = Date.now();
    ended();
  };
  return Object.assign(rest, { ended });
}
// The same for what nobody waits for: a load doesn't give way to it.
function aside(wait) {
  const ended = lifeline();
  let since = Date.now();
  return async () => {
    ended();
    if (Date.now() - since < BUSY) return;
    await wait();
    since = Date.now();
    ended();
  };
}

// The Docs part in the sidebar and each page ask for the first read at once. One does it and the others wait for that, unless it stops
// getting on, since the page doing it can close midway. Listing alone has taken over two seconds on a full PC. One that asks
// later, or because a file was saved, can want what came after the listing, so it reads again, and `meanwhile` hears of that first list.
// While the disk gives nothing, each that takes over adds its reads to those still waited for, so the next one waits twice as long.
// `opens` is whether it asks as it opens.
const STUCK = 5000,
  TOGETHER = 500;
let firstAt = null, // When the first read last got on, while there's one.
  firstFrom = 0,
  overtaken = 0; // How many stopped getting on before it.
const LOOK = 16; // How often one that waits for another's first read looks, a frame. At each millisecond that was all it did.
export async function loadDocs(wait = async (_ms = 1) => {}, { opens = false, meanwhile = async (_docs) => {} } = {}) {
  const had = held.latest,
    together = opens && firstAt !== null && Date.now() - firstFrom < TOGETHER;
  // Never on a promise the panel that reads keeps: what comes after one goes on with that panel's storage (`hear` in tell.js).
  while (!held.latest && firstAt !== null && Date.now() - firstAt < STUCK * 2 ** overtaken) await wait(LOOK);
  if (held.latest && together) return held.latest;
  if (held.latest) {
    if (!had) await meanwhile(held.latest);
    return readDocs(wait);
  }
  if (firstAt !== null) overtaken++;
  try {
    firstAt = firstFrom = Date.now();
    return await readDocs(async () => {
      await wait();
      if (firstAt !== null) firstAt = Date.now(); // What goes on after the read waits by this too.
    }, FIRST);
  } finally {
    firstAt = null;
    overtaken = 0;
    if (held.latest) run("tc-docs.listed"); // As Herdr starts, no timer runs for most of a second after it's in, and a command does.
  }
}

// One doc before the list says anything of it, from `known`, what the last list said, as Herdr can't say when it was saved.
async function readKnown({ path, at }, rest, coming = readTextFile(path)) {
  const text = await coming;
  rest.ended();
  if (text == null) return null;
  const same = () => (parsed.get(path)?.text === text ? parsed.get(path).doc : null);
  if (same()) return same();
  const read = await readInSteps(path, text, rest);
  if (same()) return same(); // Read by another meanwhile, and two copies would be two docs to the page.
  const doc = closedDoc({ ...read, path, key: keyOf(path), task: taskOf(path, slash(home())), at, size: null }, text);
  // Only the first listing can use this head start. A later one may have already removed the path.
  if (!held.latest && !parsed.has(path)) parsed.set(path, { doc, text, turn: 0, from: 0 });
  return doc;
}
// The doc a page comes up on, before the others.
export async function readAlone(key, wait) {
  const known = (toldKept(DOC_LIST) ?? []).find((one) => keyOf(one.path) === key);
  if (!known) return null;
  await loadLines();
  void loadOld(textsOf(key));
  const rest = paced(wait, FIRST);
  try {
    const doc = await readKnown(known, rest);
    if (doc) await marksReady(doc, rest);
    return doc;
  } catch {
    return null; // The list says what's wrong with it.
  }
}
// One as its file is this moment, for a still that was just put in it (stills.js): the last list has the doc from before that.
export async function readFresh(key, wait) {
  await loadLines();
  const rest = paced(wait, FIRST),
    doc = await readKnown({ path: slash(home()) + key.slice(1), at: Date.now() }, rest);
  if (doc) await marksReady(doc, rest);
  return doc;
}
// A Markdown file outside the docs folders, read to be shown without joining them. It's here to be read, so it asks nothing.
// How many lines of its file stand over a doc's body, for a link to one of them.
export function linesAbove({ path, text = parsed.get(path)?.text, body }) {
  return text == null ? 0 : Math.max(0, text.split("\n").length - body.split("\n").length);
}
// `was` is how it was read last, which it still is with the same words in it.
export async function readVisitor(path, wait, was = null) {
  const text = await readTextFile(path);
  if (text == null) return null;
  if (was?.text === text) return was;
  const read = await readInSteps(path, text, paced(wait, FIRST)),
    { verdict } = read;
  const doc = {
    ...read,
    path,
    text,
    key: keyOf(path),
    task: null,
    at: null,
    size: null,
    visits: true,
    verdict: verdict?.kind === "needs" ? { ...verdict, kind: "other" } : verdict,
    step: null,
  };
  recallQuestions(doc, { found: [], missed: false });
  return doc;
}
// The first time there's nothing saved, or new code reads docs another way, so the docs of the last list are read while the system
// still lists them.
async function readAhead(texts, rest) {
  for (const known of toldKept(DOC_LIST) ?? []) await readKnown(known, rest, texts.get(known.path)).catch(() => null);
}

const AHEAD = 300; // How many files are asked for ahead of the one being read. Only a hundred of them are under way (atMost).
// The texts of the last list's docs, asked for before the system says which there are, since a start keeps the window busy for a
// while and they come meanwhile.
function askEarly(each) {
  const texts = new Map();
  for (const { path } of (toldKept(DOC_LIST) ?? []).slice(0, AHEAD)) {
    const text = each(() => readTextFile(path));
    text.catch(() => {});
    texts.set(path, text);
  }
  return texts;
}
async function readDocs(wait, busy) {
  const turn = ++held.asked,
    from = Date.now(),
    first = !parsed.size,
    each = atMost();
  let rest = paced(wait, busy);
  const before = async () => {
    const saved = await savedDocs(each);
    if (!saved.size) await readAhead(early, rest);
    return saved;
  };
  // They come in the order they're asked for, and the texts are many.
  /** @type {[Promise<Map<string, { text: string, stamp: string, docAt: (where: object, source: string) => object }>> | null, ReturnType<typeof listing>, Promise<void>]} */
  const underWay = [first ? before() : null, listing(folders()), loadLines()],
    early = first ? askEarly(each) : new Map(),
    [saved, { files, sure }] = await Promise.all(underWay);
  rest.ended();
  if (saved?.size) rest = paced(wait, busy); // Nothing was worked out yet, and one pause here is a tenth of a second.
  // The times are whole seconds, so a save in the same second as the last, at the same size,
  // looks like no save at all. A file that was read this soon after its save is read again.
  const kept = (last, { at, size }) => last?.doc.at === at && last.doc.size === size && last.from - at > SAME_SECOND;
  // Asked for well ahead, since each takes a while to come and none of that holds the window up.
  // One that came early counts only while its file is still as it was saved, or it could be from before a change.
  const soon = (file) =>
    saved?.get(file.path)?.stamp === stampOf(file) && from - file.at > SAME_SECOND
      ? early.get(file.path)?.then((text) => text ?? each(() => readTextFile(file.path)))
      : undefined;
  const texts = [];
  const askTo = (end) => {
    for (const file of files.slice(texts.length, end)) {
      const text = kept(parsed.get(file.path), file)
        ? null
        : (async () => soon(file) ?? each(() => readTextFile(file.path)))();
      text?.catch(() => {});
      texts.push(text);
    }
  };
  const docs = [];
  let missing = false;
  const load = async ({ path, at, size }, coming) => {
    const last = parsed.get(path),
      known = last?.doc;
    try {
      if (!coming && last) {
        last.turn = Math.max(last.turn, turn);
        return last.doc;
      }
      // An overlapping listing released the copy we planned to reuse. Only a newer list can rule this file out.
      if (!coming && turn < held.landed) return null;
      const text = await (coming ?? each(() => readTextFile(path)));
      rest.ended();
      if (text == null) {
        missing = true; // Deleted since the listing, or listed under a name that isn't quite its own.
        return null;
      }
      // With the same text it keeps the same blocks, which is how a page knows that nothing changed, so what was read last
      // is asked for only now.
      const same = () => {
        const one = parsed.get(path);
        return one?.text === text ? one.doc : null;
      };
      const had = saved?.get(path)?.text === text && !same() ? saved.get(path) : null,
        where = { path, key: keyOf(path), task: taskOf(path, slash(home())), at, size };
      const previous = same();
      const doc = had
        ? had.docAt(where, text)
        : previous
          ? docWith(previous, where)
          : closedDoc({ ...(await readInSteps(path, text, rest)), ...where }, text);
      const now = parsed.get(path);
      if (now?.text === text && now.doc.at === at && now.doc.size === size) {
        now.from = Math.max(now.from, from);
        return now.doc;
      } // Another page's, from the same save.
      if (turn >= held.landed && !(now?.turn > turn)) parsed.set(path, { doc, text, turn, from });
      return doc;
    } catch (e) {
      if (e === LET_GO) throw e;
      console.log(`tc-docs: can't read ${path}: ${e?.message ?? e}`);
      return known ? docWith(known, { stale: true }) : null; // Often a save still going on, and the next one reads it again.
    }
  };
  for (const [i, file] of files.entries()) {
    askTo(i + AHEAD);
    docs.push(await load(file, texts[i]));
  }
  if (missing && !sure) {
    trustNoMore();
    return readDocs(wait, busy);
  }
  const s = state();
  // What the list asks of each doc is kept with it, so it's worked out here, in steps. Right after an update that's all of them at once.
  for (const doc of docs)
    if (doc && (needsYou(doc, s) || !weighed.has(doc))) {
      if (needsYou(doc, s)) readForCard(doc);
      else readsIn([doc], s, isRewritten);
      weighed.add(doc);
      await rest();
    }
  await rest();
  // Two saves close together list twice, and the older list can land last.
  if (turn > held.landed) {
    held.landed = turn;
    const latest = docs.filter(Boolean);
    job("the list of docs", () => {
      // Each of these on its own is in the minute's line as well.
      job("which docs repeat another", () => findRepeats(latest));
      job("docs that moved", () => followMoves(latest));
      // A second page mustn't open the new path before its words arrive.
      held.latest = latest;
      unsaved = true;
      job("when each doc asked", () => noteAsks(held.latest));
      job("which docs need you", publishNeeds);
      job("their names for the search", publishList);
      job("which docs are worth a read", publishReads);
    });
    listed = new Set(files.map(({ path }) => keyOf(path)));
    for (const [path, one] of parsed) if (one.turn <= turn && !listed.has(one.doc.key)) parsed.delete(path);
    tidying(tidy);
    readyOld(held.latest, aside(wait)).catch(() => {}); // It ends as this copy lets its docs go.
  }
  return held.latest;
}

// Every word of every doc, for the searches (words.js). All copies of the same code share one, and the newest copy's is the one that's told.
let docWords = null;
const newWords = () => new Words();
export const wordsOfDocs = () => (docWords ??= together("docs.words", globalThis.TC_WORDS_CODE, newWords));
// Comments never show on the page. Their lines stay, since a find goes by the number of its line.
const shownIn = (text) => (text.includes("<!--") ? withoutComments(text.split("\n")).join("\n") : text);
// Goes through what's new or changed, once whoever asked for the list has it up. At the first read the titles come first, so a doc is found by its name meanwhile.
let wordsAt = null; // When this last got on, while it does.
export const areWordsReady = () => wordsAt === null || areWordsStuck();
// The page that read them can close midway, and then its wait never ends. Another sees that at its tick and goes on. None waits for it: with
// several pages at each install that was a third more for Herdr to keep track of.
export const areWordsStuck = () => wordsAt !== null && Date.now() - wordsAt > STUCK;
let wordsTurn = 0; // A newer list takes over from one that's still being gone through.
export async function readyWords(docs, wait) {
  const words = wordsOfDocs(),
    turn = (wordsTurn += 1),
    pause = aside(wait);
  wordsAt = Date.now();
  const isOver = async () => {
    await pause();
    if (turn !== wordsTurn) return true;
    wordsAt = Date.now();
    return false;
  };
  words.keepOnly(new Set(docs.map(({ path }) => path)));
  for (const doc of docs)
    if (!words.things.has(doc.path)) {
      words.add({ ...wordsIn(doc, ""), heads: "" });
      if (await isOver()) return;
    }
  // Let go of the old index. A search still on that code can use its title list until it reloads.
  if (told("tc.docs.words")) tell("tc.docs.words", null, { quiet: true });
  if (told(DOC_WORDS) !== words) tell(DOC_WORDS, words, { quiet: true });
  for (const { path } of docs) {
    const { doc, text } = parsed.get(path) ?? {},
      was = words.things.get(path);
    if (!doc || (was?.item === text && was.title === doc.title && was.at === doc.at)) continue;
    const steps = words.adding({ ...wordsIn(doc, shownIn(text)), item: text }); // By which it's known that nothing changed.
    while (!job("the words in docs", () => steps.next().done)) if (await isOver()) return;
    if (await isOver()) return;
  }
  wordsAt = null;
}

// Which docs were read and which verdicts were marked done, in Herdr's shared state so the
// Docs part in the sidebar and every copy of the page agree. `since` is three days before the first run:
// docs older than that start out read, so the first visit isn't a wall of new ones.
const STATE = "tc.docs";
const DAY = 86400000;
export function state() {
  const s = { since: 0, seen: {}, done: {}, sent: {}, waved: {}, ...readShared(STATE) };
  // Kept since 12/19. A doc read before then counts as opened.
  return s.opened ? s : { ...s, opened: Object.fromEntries(Object.keys(s.seen).map((key) => [key, true])) };
}
export function firstRun() {
  if (!shared(STATE)) write(STATE, { since: Date.now() - 3 * DAY, seen: {}, opened: {}, done: {} });
}
// Every doc ever listed, as { key: hash }, kept so a doc that moves while Herdr is closed is
// still followed. A doc moved to another folder keeps its marks: its path is new, and a path
// that's gone last held the same text. Of several with the same text, the one whose folder and
// name match is taken first. A path a doc left is kept as "-" and its hash: the same text back
// there finds its marks, since it was only missing for a moment, and any other doc starts clean.
// A copy whose original is deleted later, or a path once used by another doc, starts over as
// new, since asking twice is better than hiding a question.
const LISTED = "tc.docs.listed";
// `went` is kept just before that record, so one that was stopped in between still has a doc where it was. What's done since is where the doc
// went, so it's from there that the next move carries it.
function caughtUp(last, went) {
  const isLeft = (key) => Boolean(last[key]?.startsWith("-")),
    behind = last ? Object.entries(went).filter(([from]) => !isLeft(from)) : [];
  if (!behind.length) return last;
  const next = { ...last };
  for (const [from, to] of behind) if (last[from] && (!last[to] || isLeft(to))) next[to] = last[from];
  // One it was at only in between isn't in that record at all.
  for (const [from, to] of behind) {
    const hash = last[from] ?? next[to];
    if (hash) next[from] = `-${hash.replace(/^-/, "")}`;
  }
  return next;
}
const MOST_MOVED = 50; // How many of those that moved are remembered (`MOVED`).
// Whether one of `saved` is now what another doc was that isn't there any more. That one moved to where a doc had been before.
function isFromOther(saved, last, docs) {
  const here = new Set(docs.map(({ key }) => key)),
    left = new Set(Object.keys(last).flatMap((key) => (here.has(key) ? [] : [last[key]])));
  return saved.some(({ hash }) => left.has(hash));
}
// What was said of the doc that was there before stays too: nobody sent it or took it away.
const bothDocs = {
  [ANSWERS]: (there, came) => {
    const said = { ...there.said, ...came.said };
    // A note on the same question stays behind under it, to use or dismiss.
    for (const [key, one] of Object.entries(there.said ?? {})) {
      const note = one.note?.trim();
      if (!came.said?.[key] || !note || !isUnsent(one)) continue;
      const isIn = (at) => said[at]?.note?.trim() === note;
      if (!isIn(key)) said[freeSecondOf(key, (at) => !said[at] || isIn(at))] = one;
    }
    return { ...there, ...came, said };
  },
  comments: (there, came) => {
    const all = { ...came };
    for (const field of ["list", "drafts", "gone"]) {
      const its = came[field] ?? [];
      all[field] = [...its, ...(there[field] ?? []).filter((c) => !its.some(({ id }) => id === c.id))];
    }
    return all;
  },
};
export function followMoves(docs) {
  const went = shared(MOVED) ?? {},
    last = caughtUp(toldKept(LISTED), went);
  // Nearly always they're all where they were, with other words in one of them at most, and the rest of this took half the time of a list.
  // One where another moved away from has a "-" there, and is a new doc.
  if (last && docs.every(({ key }) => key in last && !last[key].startsWith("-"))) {
    const saved = docs.filter(({ key, hash }) => last[key] !== hash),
      took = saved.length && isFromOther(saved, last, docs);
    if (!took) {
      if (saved.length) tellSame(LISTED, { ...last, ...Object.fromEntries(saved.map(({ key, hash }) => [key, hash])) });
      return;
    }
  }
  // With no record yet, what was read stands in for it.
  const was = last ?? Object.fromEntries(Object.entries(state().seen).filter(([, read]) => read)),
    now = { ...was, ...Object.fromEntries(docs.map((doc) => [doc.key, doc.hash])) };
  const here = new Set(docs.map((doc) => doc.key)),
    gone = new Set(Object.keys(was).filter((key) => !here.has(key)));
  const tail = (key, parts) => key.split("/").slice(-parts).join("/");
  const moved = new Map(),
    wasThere = ({ key }) => key in was && !was[key].startsWith("-"),
    over = new Set(); // Those that are where another doc was.
  for (const alike of [(a, b) => tail(a, 2) === tail(b, 2), (a, b) => tail(a, 1) === tail(b, 1), () => true]) {
    for (const doc of docs) {
      if ((wasThere(doc) && was[doc.key] === doc.hash) || moved.has(doc.key)) continue;
      const from = [...gone].find((key) => was[key] === doc.hash && alike(key, doc.key));
      if (from) {
        moved.set(doc.key, from);
        if (wasThere(doc)) over.add(doc.key);
        gone.delete(from);
        now[from] = `-${was[from]}`;
      }
    }
  }
  for (const doc of docs)
    if (was[doc.key]?.startsWith("-") && !moved.has(doc.key) && was[doc.key] !== `-${doc.hash}`)
      moved.set(doc.key, null);
  // One that's listed is where it says.
  const going = [
    ...Object.entries(went)
      .filter(([from]) => !here.has(from))
      .slice(-MOST_MOVED),
    ...[...moved].filter(([, from]) => from).map(([to, from]) => [from, to]),
  ];
  // Publish the new path only once all the words are there. Until then
  // writers still use the old one.
  if (moved.size) {
    const s = state(),
      carry = (all, both = null) => {
        const next = { ...all };
        for (const [to, from] of moved) {
          const there = both && over.has(to) ? next[to] : null;
          if (from in next) next[to] = there ? both(there, next[from]) : next[from];
          else if (!there) delete next[to];
        }
        return next;
      };
    write(STATE, {
      ...s,
      seen: carry(s.seen),
      opened: carry(s.opened),
      done: carry(s.done),
      sent: carry(s.sent),
      waved: carry(s.waved),
    });
    if (readShared(ANSWERS)) write(ANSWERS, carry(readShared(ANSWERS), bothDocs[ANSWERS]));
    // An empty set can be the pending removal of the last comment. It
    // must replace the copy left by a stopped move before we publish.
    commitComments(carry(allComments(), bothDocs.comments));
    // Another doc can have been at the new path, and its words aren't this one's.
    for (const [to, from] of moved)
      if (linesOf(from)) {
        keepLines(to, linesOf(from));
        // The words went along, or a name that only changed its capitals would keep them twice.
        if (textsOf(from).length) keepLines(from, { ...linesOf(from), text: undefined, beforeText: undefined });
      } else if (textsOf(to).length) keepLines(to, { ...linesOf(to), text: undefined, beforeText: undefined });
    // Include places waiting for their next save. Rename in reading order and save with the move,
    // or a restart can leave a new doc at the old path partway down the page.
    const places = toldKept(PLACES);
    if (places) {
      const renamed = new Map(),
        kept = { ...places };
      for (const [to, from] of moved) {
        if (from && !places[from]) continue; // On a retry the place may already be at its new path.
        delete kept[to];
        if (from) renamed.set(from, to);
      }
      const next = Object.entries(kept).map(([key, place]) => [renamed.get(key) ?? key, place]);
      tellOrWrite(PLACES, Object.fromEntries(next), Object.keys);
    }
  }
  // Each says where its doc is by now, not the next place it was at: another doc can be there since, and it isn't that one's.
  const next = Object.fromEntries(going),
    endOf = (key) => (next[key] ? endOf(next[key]) : key),
    paths = Object.fromEntries(Object.keys(next).map((from) => [from, endOf(from)]));
  if (JSON.stringify(paths) !== JSON.stringify(went)) write(MOVED, paths);
  // Each save changes a hash here, which no panel shows. Which docs there are and which left goes in at once: with an older record, the
  // next start would carry the answers of one that moved over again, onto what was said since.
  tellOrWrite(LISTED, now, (all) => Object.entries(all).map(([key, hash]) => [key, hash.startsWith("-")]));
}
// A page can still have a doc where it was, as another sees it move first. Its mark goes by both names then: that page reads the old one.
const namesOf = ({ key }) => new Set([key, keyNow(key)]);
// `noted` is what its answers say of it as they settle it. That's kept in another place, so until it is, the doc owes it (`owes`): Herdr can stop a
// panel between two saves, and one that's done with nothing noted looks as if you marked it by hand. answers.js finishes what one still owes.
export function setDone(doc, done, noted = null) {
  setAllDone([doc], done, noted);
}
// Several at once are one write and one word to the sidebar, since each of those takes a few ms.
export function setAllDone(docs, done, noted = null) {
  if (done) markAllRead(docs); // Answered, so they aren't new either.
  const s = state(),
    marks = { ...s.done };
  for (const doc of docs) {
    const { settled, owes } = answersTo(doc);
    if (done) {
      for (const key of namesOf(doc)) marks[key] = doc.verdict.text;
      // Its answers didn't settle it, so nothing they do later brings it back. answers.js says so after this where they did.
      if (settled || owes || noted) keepAnswers(doc, { settled: null, owes: noted && { noted } });
    } else {
      for (const key of namesOf(doc)) delete marks[key];
      reopen(doc);
    }
  }
  write(STATE, { ...s, done: marks });
  // Only now, or one that's still marked would have nothing that says so.
  if (!done) for (const doc of docs) if (answersTo(doc).owes) keepAnswers(doc, { owes: null });
  publishNeeds();
}
// Whether it's marked done as it said `text`.
export const isMarked = (doc, text) => [...namesOf(doc)].some((key) => text != null && state().done[key] === text);
// What a doc owes as it's to ask again, until it does. `at` is since when it asks, which a look that finishes it later doesn't change.
export const asksNext = (afresh = true) => ({ owes: { asks: true, afresh, at: Date.now() } });

export const isDone = (doc) => [...namesOf(doc)].some((key) => state().done[key] != null);
// One marked done while an answer to it was still being typed.
export function askAgain(doc, afresh = true) {
  const s = state(),
    names = [...namesOf(doc)],
    { asks, owes } = answersTo(doc);
  if (!owes && !isDone(doc)) return;
  const done = { ...s.done };
  for (const key of names) delete done[key];
  write(STATE, { ...s, done });
  if (owes || (asks && afresh))
    keepAnswers(doc, { owes: null, ...(asks && afresh && { asks: { ...asks, at: owes?.at ?? Date.now() } }) });
  publishNeeds();
}

// Keeps when each doc asked. What it asks is its verdict and its questions, so another verdict or a question it didn't
// have is a new one, and any other edit isn't. A number with another title is another question, as it is for an answer. One that asks nothing now starts over.
function noteAsks(docs) {
  const all = readShared(ANSWERS) ?? {},
    changed = {};
  for (const doc of docs) {
    const kept = all[doc.key]?.asks ?? null,
      text = doc.verdict?.kind === "needs" ? doc.verdict.text : null,
      questions = text == null ? [] : questionsIn(doc).map((q) => ({ id: q.id ?? null, title: plain(q.title) }));
    if (
      doc.stale ||
      ((text ?? null) === (kept?.text ?? null) &&
        questions.every(({ id, title }) =>
          kept.questions.some((one) => one.id === id && (one.title === title || sameQuestion(one.title, title))),
        ))
    )
      continue;
    changed[doc.key] = { ...all[doc.key], asks: text == null ? null : { text, questions, at: doc.at } };
  }
  if (Object.keys(changed).length) write(ANSWERS, { ...all, ...changed });
}

// The sidebar lists the docs that need you, so a load or a doc marked done tells it. `why` is why they have it, or "",
// and `points` are the first of its summary, both for the card on its row.
// One whose every answer is on its way is left out from the press, and is back in if they don't arrive. So is one whose questions all wait on
// nobody, for as long as they do.
const POINTS = 3;
let leftOut = false;
export function publishNeeds() {
  if (!held.latest) return; // A page can have its one doc before the list, and that alone would say nothing else needs you.
  const s = state(),
    asking = held.latest.filter((d) => needsYou(d, s)),
    left = oneRead(() => asking.filter((doc) => !isAllOnWay(doc) && !isAtRest(doc)));
  leftOut = left.length < asking.length;
  const needs = oneRead(() =>
    lastAsked(left).map((doc) => ({
      path: doc.path,
      title: doc.title,
      ask: askOf(doc),
      why: capital(brief(plain(doc.why))),
      at: doc.at,
      asked: askedAt(doc),
      points: aboutOf(doc)
        .points.slice(0, POINTS)
        .map((point) => brief(point)),
    })),
  );
  tellOrWrite(NEEDS_DOCS, needs, withoutTime);
}

// As answers set off or come back, `now`, and while any are under way, since the page that sent them can be gone.
let rested = "[]"; // What was at rest the last time, which the sidebar can change.
export function followSends(now = false) {
  const rests = restsNow(),
    turned = rests !== rested;
  rested = rests;
  if (now || leftOut || turned) publishNeeds();
}

// Where a doc stands by its verdict, in the words its page has. One that asked for you is only called that while it's in the list of those.
function standsOf(verdict) {
  const { label } = verdictIn(verdict);
  return verdict.kind === "needs" && label === verdict.label ? "Done" : label;
}
// The search over the whole window finds docs by name without reading them all again, and a link to one says how it stands.
const rowOf = new WeakMap(); // By the doc.
function listRow(doc) {
  const { path, title, at, verdict } = doc,
    was = rowOf.get(doc);
  if (was && was.verdict === verdict && was.row.at === at && was.row.title === title) return was.row;
  const row = { path, title, at, ...(verdict && { says: standsOf(verdict) }) };
  rowOf.set(doc, { verdict, row });
  return row;
}
// Whether it's the same docs with the same words, so only the times and the order can differ.
function isSameList(was, now) {
  if (was.length !== now.length) return false;
  const rows = new Map(was.map((row) => [row.path, row]));
  return now.every(({ path, title, says }) => {
    const old = rows.get(path);
    return old && old.title === title && old.says === says;
  });
}
function publishList() {
  const list = [...held.latest].sort((a, b) => b.at - a.at).map(listRow),
    was = toldKept(DOC_LIST);
  // Written out to compare, twice over, 350 docs took 6ms at each save of one.
  if (was && isSameList(was, list)) {
    if (list.some(({ path, at }, i) => path !== was[i].path || at !== was[i].at)) tellSame(DOC_LIST, list);
    return;
  }
  // The newest first, so a save alone moves one, and nobody draws the order.
  tellOrWrite(DOC_LIST, list, (all) => all.map(({ path, title, says }) => [path, title, says]).sort());
}

// The docs worth a read (reads.js), for the Inbox's row and Home. As many as can matter: the Inbox shows two, of one project.
const MOST_READS = 20;
const weighed = new WeakSet(), // Those that were asked about once, after which an answer is kept with each.
  rewritten = new WeakMap();
function isRewritten(doc) {
  const { saw, lines } = linesOf(doc.key) ?? {},
    before = saw ?? lines, // One opened before `saw` was kept has only what was read.
    known = rewritten.get(doc);
  if (known && known.before === before) return known.is;
  const is = changedLines(doc.body, before).rewritten;
  rewritten.set(doc, { before, is });
  return is;
}
// How many of its pictures you haven't had on screen, for the row of a doc that's still being worked on.
const pictured = new WeakMap();
export function picturesNew(doc) {
  const { saw, lines } = linesOf(doc.key) ?? {},
    before = saw ?? lines,
    known = pictured.get(doc);
  if (known && known.before === before) return known.many;
  const many = newPictures(doc.body, before);
  pictured.set(doc, { before, many });
  return many;
}
// Both of these go through every doc, and Home and the Docs part in the sidebar ask at each draw. So what came out is kept until the docs are read
// again, one is opened, read or waved off, or the hour is another, as a doc gets too old by the day.
const HOUR = DAY / 24,
  worked = new Map(); // By what works it out: { now, made }.
function keptWhile(make) {
  return (docs) => {
    const now = [
        docs,
        JSON.stringify(readShared(STATE) ?? null),
        newReplies(),
        kept().lines,
        Math.floor(Date.now() / HOUR),
      ],
      was = worked.get(make);
    if (was && now.every((one, i) => one === was.now[i])) return was.made;
    const made = make(docs, state());
    worked.set(make, { now, made });
    return made;
  };
}
const readsNow = keptWhile((docs, s) => readsIn(docs, s, isRewritten));
export const reads = (docs = held.latest ?? []) => readsNow(docs);
// The button hears changes during the draw, but only reads the docs once the draw has finished.
export function watchUnread() {
  for (const key of [STATE, MOVED, THREADS, COMMENTS]) usesNote(key);
}
export const unread = keptWhile(unreadCount);
function publishReads() {
  if (!held.latest) return; // A page can have a doc up before the list is read, and the Inbox would lose its row till then.
  const list = reads()
    .slice(0, MOST_READS)
    .map(({ doc, pictures, says }) => ({
      path: doc.path,
      title: doc.title,
      says,
      minutes: doc.minutes,
      pictures,
      why: capital(brief(plain(doc.why))),
      at: doc.at,
      points: aboutOf(doc)
        .points.slice(0, POINTS)
        .map((point) => brief(point)),
    }));
  tellOrWrite(READS, list, withoutTime);
}
// Waved off in the Inbox, or taken back. It says nothing of whether the doc was read, so Docs has it as it was.
export function setWaved(doc, away) {
  const { [doc.key]: _was, ...waved } = state().waved;
  write(STATE, { ...state(), waved: away ? { ...waved, [doc.key]: true } : waved });
  publishReads();
}

// Asked again with Undo: what was picked stays, and can be changed and sent again. An answer that went to a question's
// older words goes, since the question has its own by now, and it would come back as a pick nobody made. `corrects` says what
// went, so its note isn't asked for again.
function reopen(doc) {
  const { said } = answersTo(doc),
    here = new Set(questionsIn(doc).map((q) => q.key)),
    // A pick from an earlier round isn't what's undone, unless there's nothing else.
    stays = (answer) => isFromBefore(answer) && ![...here].every((key) => isFromBefore(said[key]));
  if (Object.values(said).some((answer) => answer.sent))
    keepAnswers(doc, {
      said: Object.fromEntries(
        Object.entries(said)
          .filter(([key, answer]) => here.has(key) || !answer.sent)
          .map(([key, answer]) => {
            if (stays(answer)) return [key, answer];
            const { pick, note, asked, read } = answer,
              went = answer.sent ? answer : (answer.was ?? answer.corrects);
            return [
              key,
              {
                pick,
                note,
                asked,
                read: read ?? readNothing, // One from chat doesn't say what was read.
                ...(went?.sent && { corrects: { sent: went.sent, note: went.note, copied: went.copied } }),
              },
            ];
          }),
      ),
    });
}

// The lines each doc had when it was read (`lines`, at `at`) and the time before that (`before`, at `beforeAt`). They are
// too long for the shared state, which every mod reads, and a page's own storage is kept by its
// props, so a doc read in one page would look unread in another: they get a file.
// The sidebar part's copy of the code and a page's can both run (COPIES), and each writes the whole file, so they share what's in it: with a list of
// its own, the last to write took out what the other had read since.
const LINES = "docs-read.json",
  READ_LINES = Symbol.for("tc-docs.read-lines");
// { home, lines, here, saved }, `here` once the file was read, for the one app folder it's from, and `saved` the lines as the file has them.
function kept() {
  const home = appHome();
  if (globalThis[READ_LINES]?.home !== home) globalThis[READ_LINES] = { home, lines: {}, here: false };
  return globalThis[READ_LINES];
}
const linesOf = (key) => kept().lines[key];
// Herdr can drop a read when the mod starts over right after it began, and that one never ends. So every load asks for
// itself until one has it, or all of them would wait for the first.
const loadLines = async () => {
  const all = kept();
  if (all.here) return;
  let text;
  try {
    text = await readTextFile(`${slash(all.home)}/${LINES}`);
  } catch {
    return; // It's there and can't be read now, so the next load tries again, and nothing is written over it till then.
  }
  try {
    const saved = JSON.parse(text ?? "{}");
    if (!all.here) {
      const isAsSaved = !Object.keys(all.lines).length;
      all.lines = Object.fromEntries(
        [...new Set([...Object.keys(saved), ...Object.keys(all.lines)])].map((key) => [
          key,
          { ...saved[key], ...all.lines[key] },
        ]),
      );
      if (isAsSaved) all.saved = all.lines;
    }
  } catch {} // Cut off as it was written.
  all.here = true;
};
// One write at a time, each with everything so far, so of those that queue only the last is made. A page that
// closes stops its script midway, so its write never ends, and the next one waits for it only this long. Herdr has
// no timer without a page, so theirs asks for what waits (`next`).
const STRANDED = 3000;
export function inTurn() {
  let busy = null,
    since = 0,
    waiting = null;
  const next = () => {
    if (!waiting || (busy && Date.now() - since < STRANDED)) return;
    const work = waiting,
      turn = (busy = {});
    waiting = null;
    since = Date.now();
    work().then(() => {
      if (busy === turn) {
        busy = null;
        next();
      }
    });
  };
  return Object.assign(
    (work) => {
      waiting = work;
      next();
    },
    { next },
  );
}
const saving = inTurn();
export const saveNext = () => {
  const { tried, lines, saved } = kept();
  if (tried && saved !== lines && Date.now() - tried > SAVE_AGAIN) saving(saveLines);
  saving.next();
  if (isDue()) tidying(tidy);
  tidying.next();
};
// The words of what you read (old-texts.js), by the names the record has of their files.
const textsOf = (key) => idsOf(linesOf(key));
let listed = null; // The keys of the docs in the last list.
const tidying = inTurn(),
  tidy = () =>
    tidyOld({
      record: () => kept().lines,
      isListed: listed && ((key) => listed.has(key)),
      isSaved: () => kept().here && kept().saved === kept().lines,
    });
// What changed in the docs that did since you read them, so opening one has it with the old words for its first draw.
const READY = 30;
async function readyOld(docs, rest) {
  const changed = docs.filter((doc) => !seenAsIs(doc) && linesOf(doc.key)?.text);
  for (const doc of changed.sort((a, b) => b.at - a.at).slice(0, READY)) await recallMarks(doc, rest);
}
// Reads the words that a doc's marks go by. A doc that says what it said when you read it, with no words kept of
// that, was read before they were, or Herdr closed too soon, so they're kept from here on.
async function recallOld(doc) {
  await loadLines();
  await loadOld(textsOf(doc.key));
  const read = linesOf(doc.key);
  if (read?.lines != null && seenAsIs(doc) && !oldPieces(read.text) && read.lines === keysOf(doc)) {
    const text = read.text ?? newId();
    keepOld(text, doc.blocks);
    if (!read.text) keepLines(doc.key, { ...read, text });
    tidying(tidy);
  }
}
// The same with the marks worked out by them, and whether there's more to draw than when it was asked.
export async function recallMarks(doc, rest) {
  const was = marked.get(doc.blocks);
  await recallOld(doc);
  await marksReady(doc, rest);
  return marked.get(doc.blocks) !== was;
}
// `saw` is the version last on screen, which a glance is enough for, so it's apart from those the change marks go by.
function keepLines(key, lines) {
  const all = kept(),
    saw = all.lines[key]?.saw;
  all.lines = { ...all.lines, [key]: { ...(saw != null && { saw }), ...lines } };
  saving(saveLines);
}
const SAVE_AGAIN = 60_000; // After one that failed, or that ended with its page.
async function saveLines() {
  const all = kept(),
    path = `${slash(all.home)}/${LINES}`;
  all.tried = Date.now();
  await loadLines();
  if (!all.here) return console.log(`tc-docs: can't read ${LINES}, so nothing is written over it`);
  // Again when more came meanwhile, since the other copy's write can end before this one does. Herdr's own write puts the file there
  // in one step: one cut off halfway, as Herdr closed, read as empty at the next start, and the next save wrote over what you'd read.
  for (let wrote; wrote !== all.lines;) {
    try {
      const there = await readTextFile(path);
      wrote = all.lines; // Only now, or it could be older than what another copy wrote while this one read.
      await writeTextFile(path, JSON.stringify(wrote), there);
      all.saved = wrote;
    } catch (e) {
      return console.log(`tc-docs: can't save ${LINES}: ${e?.message ?? e}`);
    }
  }
  tidying(tidy); // What it named before can go now.
}
// Someone had the doc on screen. Its dot or Done in the list can mark it read before that, and
// then nothing in it has been seen, so there's nothing for a change to be marked against.
export function markOpened(doc) {
  const s = state();
  if (s.opened[doc.key]) {
    if (s.opened[doc.key] !== doc.hash) {
      keepLines(doc.key, { ...linesOf(doc.key), saw: keysOf(doc) });
      write(STATE, { ...s, opened: { ...s.opened, [doc.key]: doc.hash } });
      publishReads();
    }
    return;
  }
  const seen = { ...s.seen };
  // A worker's report was read before this, so a glance doesn't make it new.
  if (isReport(doc) && seen[doc.key] !== null && !s.sent[doc.key]) seen[doc.key] = doc.hash;
  // Marked read as a version that has since been replaced, so this one is new, not changed.
  else if (seen[doc.key] != null && seen[doc.key] !== doc.hash) delete seen[doc.key];
  write(STATE, { ...s, seen, opened: { ...s.opened, [doc.key]: doc.hash } });
  keepLines(doc.key, { ...linesOf(doc.key), saw: keysOf(doc) });
  publishReads();
  if (seen[doc.key] === doc.hash) wasRead(doc, {});
}
// What it said is kept too, so the next version can show what stood there (old-texts.js).
function wasRead(doc, before) {
  const lines = keysOf(doc),
    had = linesOf(doc.key),
    text = had?.lines === lines && isKept(had.text, doc.blocks) ? had.text : newId();
  keepOld(text, doc.blocks);
  keepLines(doc.key, { lines, at: Date.now(), text, ...before });
  tidying(tidy);
}
export function markRead(doc) {
  return markAllRead([doc]);
}
function markAllRead(all) {
  const s = state(),
    docs = all.filter((doc) => s.seen[doc.key] !== doc.hash);
  if (!docs.length) return false;
  for (const doc of docs)
    if (s.opened[doc.key]) {
      const { lines: before, at: beforeAt, text: beforeText } = linesOf(doc.key) ?? {};
      wasRead(doc, { before, beforeAt, beforeText });
    }
  const sent = { ...s.sent };
  for (const doc of docs) delete sent[doc.key];
  write(STATE, { ...s, sent, seen: { ...s.seen, ...Object.fromEntries(docs.map((doc) => [doc.key, doc.hash])) } });
  return true;
}
// A session says a doc with nothing to answer is finished. It opens no tab, so the list and the sidebar's count are
// what say it came, until it's read. The version that was read already is no news.
export function markSent(doc) {
  const s = state();
  if (s.seen[doc.key] !== doc.hash && !s.sent[doc.key]) write(STATE, { ...s, sent: { ...s.sent, [doc.key]: true } });
}
// What's kept of a version you read: its text, and what it said had changed, which is no news the next time.
const keysOf = (doc) => lineKeys(`${doc.body}\n${doc.news}`);
// Undoes markRead, so what had changed is marked again too.
export function markUnread(doc) {
  const s = state(),
    read = linesOf(doc.key),
    before = read?.before ?? read?.seenBefore;
  if (before != null) keepLines(doc.key, { lines: before, at: read.beforeAt, text: read.beforeText });
  write(STATE, { ...s, seen: { ...s.seen, [doc.key]: null } });
}
// Opened again with nothing new: last time's marks have been seen. They're kept aside for markUnread.
export const forgetMarks = (doc) => {
  const read = linesOf(doc.key);
  if (read?.before != null)
    keepLines(doc.key, {
      lines: read.lines,
      at: read.at,
      text: read.text,
      seenBefore: read.before,
      beforeAt: read.beforeAt,
      beforeText: read.beforeText,
    });
};

// What changed since the doc was last read. Until this version counts as read, that is the
// last version read; after, the one before it, so the marks stay while it's being read.
// Handed to the next copy of the same code along with the docs, or its first draw would work them out again.
const marked = together("docs.marks", globalThis.TC_STORE_CODE, () => new WeakMap()),
  seenAsIs = (doc) => state().seen[doc.key] === doc.hash;
// A draw takes them as they are, and those that came with no old words yet are worked out anew before the next one (`recallMarks`): comparing
// a long doc's words takes longer than a draw has.
export function marks(doc) {
  const known = marksNow(doc);
  if (known) return known.marks;
  const work = markSteps(doc, null);
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}
// Which version a doc's marks go by.
function markedBy(doc) {
  const read = seenAsIs(doc),
    { [read ? "before" : "lines"]: before, [read ? "beforeText" : "text"]: text } = linesOf(doc.key) ?? {};
  return { before, old: before == null ? null : oldPieces(text) };
}
// The marks as they were last worked out, or undefined when they're of another version. The hash leaves out a header block, and adding one
// moves every piece.
function marksNow(doc) {
  const known = marked.get(doc.blocks);
  return known?.hash === doc.hash && known.before === markedBy(doc).before ? known : undefined;
}
// Whether nothing is left to work out before a draw.
export const areReady = (doc) => {
  const known = marksNow(doc),
    { old } = markedBy(doc);
  return Boolean(known) && (!old || known.old === old);
};
export const SMALL = {}; // A step that's only worth a wait once a few of them took a while.
function* markSteps(doc, old = markedBy(doc).old) {
  const { before } = markedBy(doc);
  const found = changedLines(doc.body, before);
  yield;
  if (old) {
    // With the words themselves it says more: what stood there, what was taken out, and how much of it is really new. By whole lines, a
    // doc with a word changed in most of its paragraphs counted as rewritten.
    const work = changeSteps(old, doc.blocks);
    let step = work.next();
    for (; !step.done; step = work.next()) yield SMALL;
    const was = step.value,
      last = doc.blocks.length - 1;
    for (const at of was.gone.keys()) if (last >= 0) was.pieces[Math.min(at, last)] ??= LOST;
    Object.assign(found, { was, pieces: was.pieces, rewritten: was.share > REWRITTEN });
    // Bold alone, or a piece that moved, is a changed line and no news.
    found.parts = was.pieces.some(Boolean) ? Math.max(found.parts, was.gone.size) : 0;
  } else found.pieces = changedPieces(doc.blocks, found.lines, before);
  found.news = Boolean(doc.news) && changedLines(doc.news, before).parts > 0; // What it says has changed is about this time.
  marked.set(doc.blocks, { hash: doc.hash, before, old, marks: found });
  return found;
}
// The same before the doc is drawn, with a wait between the steps. For a long one it's half of what a first draw takes.
export async function marksReady(doc, rest) {
  if (!areReady(doc)) await inSteps(markSteps(doc), rest, () => areReady(doc)); // Another page can have them meanwhile.
}
// Goes through `steps` with a wait whenever they took a while, or after each that isn't a `SMALL` one, until `isOver`.
export async function inSteps(steps, rest, isOver = () => false) {
  let since = performance.now();
  for (const step of steps) {
    if (step === SMALL && performance.now() - since < BUSY) continue;
    await rest();
    if (isOver()) return;
    since = performance.now();
  }
}
// When the version that marks() compares with was read, or undefined for one read before times were kept.
export const lastRead = (doc) => linesOf(doc.key)?.[seenAsIs(doc) ? "beforeAt" : "at"];

// When you read the doc as it is now, or undefined while it's unread, or was marked read without this version being opened.
// One opened before versions were kept is `true`.
export const readAt = (doc, s = state()) =>
  s.seen[doc.key] === doc.hash && [true, doc.hash].includes(s.opened[doc.key]) ? linesOf(doc.key)?.at : undefined;

// Which docs are open as tabs in the page. Herdr keeps a page's storage by its props, so a tab
// that waits with one doc has a list of its own.
export const openDocs = () => JSON.parse(localStorage.getItem("open") ?? "[]").map(keyNow);
// The open docs nobody has looked at for a day, with nothing left in them to read or answer.
// One with no time yet, from before times were kept, starts from now.
const STALE = DAY;
export const lookedTimes = () => JSON.parse(localStorage.getItem("looked") ?? "{}");
export function staleDocs(docs, finished) {
  const looked = lookedTimes(),
    open = openDocs(),
    now = Date.now();
  const times = Object.fromEntries(open.map((key) => [key, looked[key] ?? now]));
  localStorage.setItem("looked", JSON.stringify(times));
  return docs.filter((doc) => now - times[doc.key] > STALE && finished(doc)).map((doc) => doc.key);
}
export function lookedAt(key) {
  localStorage.setItem("looked", JSON.stringify({ ...lookedTimes(), [key]: Date.now() }));
}

// What a comment was pinned on stays until that's sent, for its close-up, and to tell whether the picture is another by then (pins.js).
const pinnedOn = () =>
  Object.keys(allComments())
    .map((key) => commentsOn({ key }))
    .flatMap(({ list, drafts }) => [...list, ...drafts])
    .flatMap(({ on, sent }) => (on?.spot?.file && !sent ? [on.spot.file] : []));
export const copyImage = imageCopier("docs-images", pinnedOn);

export const folderThere = (dir) =>
  readdir(dir).then(
    () => true,
    () => false,
  );
