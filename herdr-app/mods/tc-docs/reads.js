// Which docs are worth reading in a quiet moment, best first, for the Inbox's "Reads" and Home's list. It reads
// what a doc already has, so nobody has to tag one. No host calls, so Node tests it directly.

import { together } from "./shared/carry-on.js";
import { aboutOf } from "./about.js";
import { brief, isGuide, isReport, needsYou } from "./docs.js";
import { capital } from "./shared/decision.js";
import { plain } from "./shared/markdown.js";

// Docs kept to look things up in, or that say again what a day or a session did, by the folder, the file's name or the title.
const KEPT_FOLDERS = /^(?:picks|retro|upstream-notes?)$/i,
  KEPT =
    /^(?:retro|picks|overview|tonight|morning|decisions|report|upstream[ -](?:note|import)|changed (?:lines|rules)|(?:\S+ ){0,2}log(?:\.md)?$)/i,
  RECORD =
    /\bthis is (?:a record|for the\b)|\b(?:all|both|everything)(?: \w+)?(?: (?:is|are))? (?:picked|answered|settled)\b/i;
const LESSON = /^\s*\*\*worth knowing(?::\*\*|\*\*:)/im;

// What each thing is worth. A picture and a lesson count most, since those are what someone reads for with nothing to do,
// and research that compares things comes next. One or two pictures alone aren't enough, since
// they mostly show a small change that's long been live. Nor is a table, which plenty of plain records have.
const PICTURE = 3,
  MORE_PICTURES = 1,
  LESSON_IS = 3,
  RESEARCH = 2,
  TABLE = 2,
  MARKED = 8, // Its own session said so, which beats pictures with a lesson.
  ENOUGH = 4;
// Over this many minutes it's no longer something for a wait, and under this many words there's nothing to sit down with.
const LONG = 10,
  VERY_LONG = 20,
  THIN = 150;
// A summary's point that says where the work stands, like "Live on this PC since 12/21, as 8331a6ef.", which is no reason to read it.
const STANDS =
  /^(?:(?:it's|it is|it's been|all of it is|now) )?(?:live|built|shipped|merged|installed|landed)\b|\b[0-9a-f]{7,8}\b/i;
const DAY = 86_400_000,
  AGES = 2, // Days that cost a point, since what a doc says of this setup goes out of date that fast.
  OLD = 14; // And from here on it's history.

// { points, pictures, says } for a doc as it stands, or null for one that never belongs here. Kept for each version, since
// the list is sorted on every draw.
const known = together("docs.worth", globalThis.TC_DOCS_CODE, () => new WeakMap());
function worthOf(doc) {
  if (!known.has(doc)) known.set(doc, weighed(doc));
  return known.get(doc);
}
// The same to save, and to take back later (saved-docs.js).
export const worthToSave = worthOf;
export const recallWorth = (doc, worth) => known.set(doc, worth);
function weighed(doc) {
  const file = doc.key.slice(doc.key.lastIndexOf("/") + 1),
    { kind, line, points: said } = aboutOf(doc);
  if (
    isReport(doc) ||
    isGuide(doc) ||
    kind.id === "report" ||
    doc.verdict?.kind === "needs" || // Answered or not, it's about the question.
    KEPT_FOLDERS.test(doc.task ?? "") ||
    [file, doc.title].some((name) => KEPT.test(name)) ||
    doc.verdict?.label === "Applied" ||
    RECORD.test(doc.verdict?.text ?? "") ||
    (doc.words < THIN && !doc.read)
  )
    return null;
  const pictures = doc.blocks.filter((block) => block.kind === "image").length;
  const points =
    (doc.read ? MARKED : 0) +
    (pictures ? PICTURE : 0) +
    (pictures > 2 ? MORE_PICTURES : 0) +
    (LESSON.test(doc.body) ? LESSON_IS : 0) +
    (kind.id === "research" ? RESEARCH : 0) +
    (doc.blocks.some((block) => block.kind === "table") ? TABLE : 0);
  if (points < ENOUGH) return null;
  const why = STANDS.test(line) ? capital(brief(said.find((one) => !STANDS.test(one)) ?? line)) : line,
    long = doc.minutes > VERY_LONG ? 3 : doc.minutes > LONG ? 1 : 0;
  return {
    points: points - long,
    pictures,
    says: doc.read ? capital(brief(plain(doc.read))) : why.replace(/^Worth knowing: /, ""),
  };
}

// Those worth a read, best first, as { doc, pictures, says }. One that was opened is back only once `isRewritten` says most
// of it is new, and one that was waved off never is. One that needs an answer has a place of its own.
export function readsIn(docs, state, isRewritten = (_doc) => false, now = Date.now()) {
  return docs
    .filter(
      (doc) =>
        !state.waved?.[doc.key] &&
        now - doc.at < OLD * DAY &&
        !needsYou(doc, state) &&
        worthOf(doc) &&
        (!state.opened[doc.key] || (state.opened[doc.key] !== doc.hash && isRewritten(doc))),
    )
    .map((doc) => ({ doc, ...worthOf(doc), score: worthOf(doc).points - (now - doc.at) / (AGES * DAY) }))
    .sort((a, b) => b.score - a.score || b.doc.at - a.doc.at)
    .map(({ doc, pictures, says }) => ({ doc, pictures, says }));
}

// Home's list in the same order: the unread ones worth a read, the other unread ones, the best two never opened (the
// Inbox's own), then the newest.
export const SHOWN = 2;
export function readFirst(updated, rest, reads) {
  const order = new Map(reads.map(({ doc }, i) => [doc, i])),
    good = updated.filter((doc) => order.has(doc)).sort((a, b) => order.get(a) - order.get(b)),
    next = reads
      .map(({ doc }) => doc)
      .filter((doc) => rest.includes(doc))
      .slice(0, SHOWN);
  return [...new Set([...good, ...updated, ...next, ...rest])];
}
