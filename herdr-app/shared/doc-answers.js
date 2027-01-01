// What was picked for each doc's questions, kept once, so the Docs page and the sidebar's
// Inbox show the same answer and never send it twice.

import { called } from "./session-name.js";
import { read, write } from "./one-read.js";
import { readForAll } from "./read-words.js";

// By doc, and the session that asked, if it said:
// { [doc's key]: { from: { address, name }, said: { [question's key]: { pick, note, sent, copied } } } }.
// `sent` is when it went, `was` is the answer that went before one changed since, `corrects` is { sent, note, copied } of one opened again in Docs, and `sending` beside `from` is when a send still under way began,
// with `sendId` naming it, "page-..." for one from the Docs page and "side-..." with the doc's key for one from the sidebar, which can be for several docs,
// `goes` which questions' answers are in it, by when their Send was pressed, and `next` the Sends that wait behind it, { [id]: { at, goes, went, chat } }, each kept up by the page
// it's in and nobody else, so `at` says whether that page is still there. `goesTo` is who the Docs page is sending to, `went` those
// answers as they went, each with its question as `ask`, `words` the message, null until it's about to go, and `until` when one that can't be stopped is over, for a reload to finish it by (`takeUp` in answers.js), and `lost`,
// { [answer or comment]: { to, maybe, by, at } }, what it was sending when it closed (`lostSays` in deliver.js), `at` being when that was said.
// `has` is on one from the sidebar, { to, goes }: whom it's to, and what of it has a name, also where the whole doc is held and `goes` is null.
// An answer that went also has `back`, for a question sent back, and `asked` (sent-back.js). `returned` marks
// one whose session has closed since, and `told` is the note its last round was sent back with. `held` is a verdict that waits for the doc's session to
// stop before it asks, `ready` one that session said is ready now, and `settled` what the doc asked when its
// answers made it stop asking: { text, keys }, the verdict and the keys of its questions. `named` is the same for a
// doc that asks for questions on HQ's board (settleNamed in tc-docs/answers.js). `asks` is what the doc asks now and since
// when: { text, questions, at }, its verdict and its questions (noteAsks in tc-docs/store.js). `owes` is the second half of what takes two saves, for the
// next look to finish where Herdr stopped in between: { noted } once it's marked done, or { asks, afresh, at } to ask again.
export const ANSWERS = "tc.docs.answers";
// And to the questions only HQ's board has, which the sidebar keeps, with `open`, the numbers on that board now.
export const BOARD_ANSWERS = "tc.side.answers";
// They go by where the doc is now. A page or the Inbox can have it at its old place for a moment, as another page sees it move first, and what's kept
// there is found by nobody. One `asIs` is that very place, as `sentAs` and `waitingAt` give them: a send is ended in each it's in.
const placeOf = ({ key, asIs }) => (asIs ? key : keyNow(key));
export const answersTo = (doc) => ({ from: null, said: {}, ...read(ANSWERS)?.[placeOf(doc)] });
// When a doc that needs you asked. The time it was saved moves with every small edit, and this one doesn't.
export const askedAt = (doc) => answersTo(doc).asks?.at ?? doc.at;
// The ones of a doc's questions still open, from what DOC_QUESTIONS has of it: not answered yet, or sent back.
export const stillAsked = (asked) => {
  const said = asked ? answersTo(asked).said : {};
  return (asked?.questions ?? []).filter(({ key }) => !said[key]?.sent || said[key].returned);
};
export function keepAnswers(doc, change) {
  const now = { ...answersTo(doc), ...change };
  // One that has gone since, from wherever, has nothing left to say of a send that was cut short.
  if (now.lost && Object.keys(now.lost).some((key) => now.said[key]?.sent))
    now.lost = Object.fromEntries(Object.entries(now.lost).filter(([key]) => !now.said[key]?.sent));
  write(ANSWERS, { ...read(ANSWERS), [placeOf(doc)]: now });
}
// `lost` with `ones` in it as well, { [answer or comment]: { to, maybe, by } }. One that may have arrived stays that until it's sent,
// also where a later try surely didn't go.
export const withLost = (lost, ones) => ({
  ...lost,
  ...Object.fromEntries(
    Object.entries(ones)
      .filter(([key, { maybe }]) => maybe || !lost?.[key]?.maybe)
      .map(([key, how]) => [key, { ...how, at: Date.now() }]),
  ),
});
// Notes which of a doc's answers and comments, `ones`, a send was cut short with.
export function lostTo(doc, ones, how) {
  if (ones.length)
    keepAnswers(doc, { lost: withLost(answersTo(doc).lost, Object.fromEntries(ones.map((one) => [one, how]))) });
}
// Whether an answer or comment may have arrived already, and that was said only after the press at `pressed`. Then it goes with a press of
// its own, and every way of sending asks this right before it sends: a Send can wait, and be finished by another page, for minutes.
export function mayHaveSince(doc, key, pressed) {
  const { maybe, at = 0 } = answersTo(doc).lost?.[key] ?? {};
  return Boolean(maybe) && pressed <= at;
}
export function say(doc, question, change) {
  const { said } = answersTo(doc);
  keepAnswers(doc, { said: { ...said, [question.key]: { ...said[question.key], ...change } } });
}

// Answers HQ got for a doc's questions before Docs had read the doc, left for it to take as it does:
// { [question's number]: { answer, options } }, with the board's own choices. It reads a doc within
// seconds, so later one may be another question with that number.
const EARLY_MS = 10 * 60000;
export function leaveEarly(doc, id, answer, options) {
  keepAnswers(doc, { early: { ...answersTo(doc).early, [id]: { answer, options } } });
}
// The ones for the questions numbered `ids`, which are taken for good. The rest wait: this can be a copy
// of the doc from before a question was added or written another way.
export function takeEarly(doc, ids) {
  const { early } = answersTo(doc);
  if (!early) return [];
  const recent = Object.entries(early).filter(([, { answer }]) => Date.now() - answer.sent < EARLY_MS),
    left = recent.filter(([id]) => !ids.includes(id));
  if (left.length !== Object.keys(early).length)
    keepAnswers(doc, { early: left.length ? Object.fromEntries(left) : undefined });
  return recent.filter(([id]) => ids.includes(id));
}

// Whether a note has these words, as whole lines, since two notes are joined by a line break and a short one, like "no", can
// stand inside another's word.
export function hasWords(note, words) {
  const lines = (text) =>
    `\n${(text ?? "")
      .trim()
      .split("\n")
      .map((line) => line.trim())
      .join("\n")}\n`;
  return Boolean(words?.trim()) && lines(note).includes(lines(words));
}
// `note` with the lines `hasWords` found taken out, or null with nothing left.
export function withoutWords(note, words) {
  const cut = (text) => text.trim().split("\n"),
    lines = cut(note),
    went = cut(words).map((line) => line.trim()),
    at = lines.findIndex((_line, i) => went.every((line, n) => lines[i + n]?.trim() === line));
  if (at >= 0) lines.splice(at, went.length);
  return lines.join("\n").trim() || null;
}
// One answer from the two kept for a question that HQ's board and a doc both ask: the doc's, and the
// sidebar's from before Docs had read the doc. The newest that went is the one that stands, unless it
// was changed since, and a note written in the doc meanwhile still has to go.
// Two notes that both still have to go are both kept, the doc's first, unless one is the other with more typed after it.
export const goesOn = (note, words) =>
  Boolean(words) && note.startsWith(words) && !/[\p{L}\p{N}]/u.test(note[words.length] ?? "");
const both = (there, early) =>
  !there?.trim()
    ? early
    : !early?.trim() || hasWords(there, early) || goesOn(there, early)
      ? there
      : hasWords(early, there) || goesOn(early, there)
        ? early
        : `${there}\n${early}`;
// What a box is kept as, `words` being what's in it and `had` what it last showed of what was kept. The Inbox and the doc each have a
// box for one note, so what came into `now` from the other one since stays, over what's typed here.
export function typedOver(now, had, words) {
  const same = (one) => (one ?? "").trim();
  if (!same(now) || same(now) === same(had)) return words;
  if (hasWords(words, now) || goesOn(words, now)) return words;
  // Each side changed other lines of the same ones, so each line is as whoever changed it has it.
  const [was, theirs, ours] = [had, now, words].map((one) => (one ?? "").split("\n"));
  if (
    [theirs, ours].every(({ length }) => length === was.length) &&
    was.every((line, i) => line === theirs[i] || line === ours[i])
  )
    return was.map((line, i) => (line === ours[i] ? theirs[i] : ours[i])).join("\n");
  // Both went on from the same words, so those are kept once.
  if (same(had) && !hasWords(now, had) && [now, words].every((one) => goesOn(one, had.trim())))
    return `${now}\n${words.slice(had.trim().length).replace(/^[\s,.;:]+/, "")}`;
  const since = hasWords(now, had) ? withoutWords(now, had) : now;
  return since ? both(since, words) : words;
}
// `typedOver` for keys that come one after the other to a box which only hands over what it has: each goes over what the first of them did, not over what the
// one before it made of that, or two windows' words had part of a line twice. Whatever else came since stays.
// Herdr can stop a save right before it or right after, so `tries` has the last few: what each went over and made, and the words it was for.
export function eachOver(tries = []) {
  return (now, had, words) => {
    const last = thereOf(now, [{ as: had, words: had }, ...tries]),
      from = "from" in last && (last.as === now || !hasWords(now, last.words)) ? withoutLast(now, last) : null,
      start = from == null ? { from: now, had: last.words } : { from, had: last.had },
      isIn = last.words === words && hasWords(now, words), // It got through, and lines came from elsewhere since.
      as = isIn ? now : typedOver(start.from, start.had, words),
      again = tries.findIndex((one) => one.as === as && one.words === words);
    if (again >= 0) tries.splice(again, 1); // A busy computer can stop the same one many times, and those before it still count.
    tries.push({ ...start, as, words });
    if (tries.length > TRIES) tries.shift();
    return as;
  };
}
const TRIES = 8;
// Which of all a box had is what `note` has of it, the oldest first in `all`, each `as` it was kept and the `words` it was for. With a line from elsewhere
// in between it's the longest that's there whole: with a line you deleted still in it, the note never got what came after. With none there it's the first.
function thereOf(note, all) {
  const size = ({ words }) => (words ?? "").trim().length,
    longer = (best, one) => (best && size(best) > size(one) ? best : one),
    since = all.slice(all.findLastIndex(({ words }) => words === all[0].words)); // From the last one known to be kept.
  return (
    all.findLast(({ as }) => as === note) ??
    all.filter(({ as, words }) => hasWords(note, as) || hasWords(note, words)).reduce(longer, null) ??
    since.findLast((one) => "from" in one && withoutLast(note, one) != null) ??
    all.findLast(({ words }) => !(words ?? "").trim()) ?? // You had taken out all of it.
    all[0]
  );
}
// `now` without what the key before added to it, or null where that isn't there as it was.
function withoutLast(now, { from, as }) {
  if (now === as) return from ?? "";
  const added = from && as.startsWith(`${from}\n`) ? as.slice(from.length + 1) : null;
  return added && hasWords(now, added) ? (withoutWords(now, added) ?? "") : null;
}
export function merged(there, early) {
  const words = (note) => (note ?? "").trim(),
    went = (answer) => (answer?.copied || answer?.corrects?.copied ? 0 : answer?.sent || correctsAt(answer));
  if (!went(there) && !went(early))
    return {
      ...early,
      ...there,
      pick: there?.pick ?? early.pick,
      note: both(there?.note, early.note),
      read: readForAll(there, early),
    };
  if (went(early) <= went(there)) return went(early) === went(there) && isChanged(early) && there.sent ? early : there;
  // One it was changed from went with that answer, unless that was only copied.
  if (
    !words(there?.note) ||
    [early, there.was, there.corrects].some((one) => one && !one.copied && words(there.note) === words(one.note)) ||
    there.sent
  )
    return early;
  const { pick, note, words: said, sent } = early;
  return {
    ...early,
    note: there.note,
    read: there.read,
    words: null,
    sent: null,
    was: sent ? { pick, note, words: said, sent } : early.was,
  };
}

// What stands once `went` has gone, as `sent`, where an answer typed in chat was heard during the send, which began at
// `from`: one typed since does, with the note that went, and else what went, with any other note still to go. Null where
// none was heard.
export function landed(now, went, sent, from) {
  const words = (note) => (note ?? "").trim(),
    heard = now?.sent || now?.was?.sent;
  if (heard && heard !== went.was?.sent && heard < from)
    return merged({ read: now.read, note: now.sent ? "" : now.note }, sent);
  return now &&
    !now.sent &&
    now.was?.sent >= from &&
    now.pick === now.was.pick &&
    words(now.note) &&
    words(now.note) === words(went.note)
    ? { ...now, sent: now.was.sent, words: now.was.words ?? null, was: null }
    : null;
}

// Changed after it was sent, and not sent again yet.
export const isChanged = (answer) => Boolean(answer?.was && !answer.sent);
// When the answer went that one still to send corrects, or 0.
export const correctsAt = (answer) => (!answer || answer.sent ? 0 : (answer.was?.sent ?? answer.corrects?.sent ?? 0));

// hc holds a message while the session's box has a draft in it, so a send can take minutes. One
// not renewed for this long belongs to a page that closed during it.
export const SEND_LIMIT = 60000;
// Whether anything is being sent anywhere in the window, which a reload would cut off. The installer reads the same (fresh-engine.mjs).
export const anySending = () =>
  [
    ...Object.values(read(ANSWERS) ?? {}).map(({ sending }) => sending),
    ...Object.values(read(BOARD_ANSWERS)?.sending ?? {}),
  ].some((at) => Date.now() - (at ?? 0) < SEND_LIMIT);
// One of a page that closed during it is still under way until the Docs part in the sidebar has found out whether it arrived, which it begins a few
// seconds after that limit (`bringBack` in tc-docs). Taken for over before that, it would be sent again, or its mark written over.
const FOUND_OUT = 15_000;
const underWay = (at, isPages) => Date.now() - (at ?? 0) < SEND_LIMIT + (isPages ? FOUND_OUT : 0);
// The Sends that wait, as [id, { at, goes, went }]. The version before 12/26 had one of them all together, with none of their names.
export const waitsOf = ({ next }) => Object.entries(next ?? {}).filter(([, one]) => one?.goes && one.at);
// Every place that has the one with this id: a doc that moved has it in both.
export const waitingAt = (id) =>
  Object.entries(read(ANSWERS) ?? {})
    .filter(([, { next }]) => next?.[id])
    .map(([key]) => ({ key, asIs: true }));
export function keepWait(doc, id, one) {
  const { [id]: _was, ...others } = answersTo(doc).next ?? {},
    now = one ? { ...others, [id]: one } : others;
  keepAnswers(doc, { next: Object.keys(now).length ? now : null });
}
export function renamesWait(doc, from, id, one) {
  const { [from]: _was, ...others } = answersTo(doc).next ?? {};
  keepAnswers(doc, { next: { ...others, [id]: one } });
}
const isPages = ({ sendId, goes, goesTo }) => Boolean(goes && goesTo && sendId?.startsWith("page-"));
export const unsettled = (doc) => {
  const kept = answersTo(doc);
  return underWay(kept.sending, isPages(kept));
};
// Whether a page's send was cut off and is still to be looked up, though its time is over, as where the sidebar was closed or the computer
// asleep. The next one to send from the doc gives the Docs part in the sidebar this long from its press, `since`, to do that.
export const waitsForLook = (doc, since) =>
  !unsettled(doc) && isPages(answersTo(doc)) && Date.now() - since < FOUND_OUT;
export const NOT_SENDING = {
  sending: null,
  sendId: null,
  goes: null,
  goesTo: null,
  words: null,
  until: null,
  went: null,
  has: null,
};
// What of the sidebar's send in it a doc's mark names, or null with a page's there, or none.
const sides = ({ sendId, has }) => (sendId?.startsWith("side-") && has) || null;
// Whether what a doc is marked with is a send whose time is over with nobody who said how it went.
export const isCut = (doc) => {
  const kept = answersTo(doc);
  return Date.now() - (kept.sending ?? 0) >= SEND_LIMIT && Boolean(kept.goes ?? sides(kept));
};
// Ends a send that was cut off and that nobody could look up, and says that what it had may have arrived. Each way of sending asks this
// before it chooses what goes, or it would send the same again. `now` is who the doc's things go to, for one from before it said whom it was to.
export function endsCut(doc, now) {
  const kept = answersTo(doc),
    { sendId, words, goesTo } = kept,
    side = sides(kept),
    goes = kept.goes ?? side?.goes,
    isPage = isPages(kept),
    whom = isPage ? goesTo : (side?.to ?? now),
    to = called(whom.name, whom.address);
  if (!goes || unsettled(doc)) return;
  for (const at of sentAs(doc, sendId)) {
    if (answersTo(at).sendId !== sendId) continue;
    // A page keeps the words right before they go.
    lostTo(at, Object.keys(goes), { to, maybe: !isPage || words !== null, ...(!isPage && { by: "sidebar" }) });
    keepAnswers(at, NOT_SENDING);
  }
}
// Marks a doc as being sent from, by the send `mark.sendId`. What another one left there is all that knows of that one, so it's ended first.
export function marks(doc, mark, to) {
  if (answersTo(doc).sendId !== mark.sendId) endsCut(doc, to);
  keepAnswers(doc, { ...NOT_SENDING, ...mark });
}
// Docs itself goes on once the limit is over, since it says of a cut-off one that it may have arrived before it sends its own.
export const sendUnderWay = (doc) => sendsStill(answersTo(doc));
// The same of what's kept of one, for whoever has that already.
export const sendsStill = ({ sending }) => underWay(sending);
// An answer looks sent from the press, while what's kept says so only once it has arrived. So each place that shows one asks
// `goingSince` too, which is when its Send was pressed, or 0.
export const goingSince = (doc, key) => {
  const kept = answersTo(doc),
    { sending, goes } = kept;
  return (
    (underWay(sending, isPages(kept)) && goes?.[key]) ||
    waitsOf(kept).find(([, one]) => one.goes[key] && underWay(one.at, true))?.[1].goes[key] ||
    0
  );
};
// The docs with something going, by the copy of the answers they're from, since what `read` gives never changes. A draw asks `goingAnywhere` for
// every comment, once for each picture on screen, and going through all docs each time took 4.7 ms a picture with 23 comments that hadn't gone
// yet: Herdr cut every draw of that doc off (2026-12-31).
const sendingIn = new WeakMap();
const sending = (all) => {
  if (!sendingIn.has(all))
    sendingIn.set(
      all,
      Object.keys(all).filter((at) => all[at].goes || all[at].next),
    );
  return sendingIn.get(all);
};
// The same for one that's its own wherever it's kept, as a comment is.
export const goingAnywhere = (key) => {
  const all = read(ANSWERS);
  return all ? Math.max(0, ...sending(all).map((at) => goingSince({ key: at, asIs: true }, key))) : 0;
};
// Whether a Docs page is sending anything now, or has more waiting its turn, which closing the page would cut short. With `pane`,
// not one known to be another page's, whose id ends in "@" and its pane.
export const pageSending = (pane = null) =>
  Object.values(read(ANSWERS) ?? {}).some((kept) =>
    [[kept.sendId, { at: kept.sending }], ...waitsOf(kept)].some(([sendId, { at }]) => {
      const [id, by] = (sendId ?? "").split("@");
      return id.startsWith("page-") && !(pane && by && by !== pane) && Date.now() - (at || 0) < SEND_LIMIT;
    }),
  );
// Whether the send a doc is held by is another than `id`. That one's mark is its own, so nobody else writes over it or ends it.
export const isAnothers = (doc, id) => unsettled(doc) && answersTo(doc).sendId !== id;
// Where the docs that moved last went, { [from]: to }, for what a page or the Inbox has of one. Shared, since any window's page can be the
// one that sees the move (`followMoves` in tc-docs/store.js).
export const MOVED = "tc.docs.moved";
export function keyNow(key) {
  const to = read(MOVED) ?? {};
  while (to[key]) key = to[key];
  return key;
}
// Every place a doc's send is kept: its own, where that was moved to, and where the send itself was, since the
// answers and the send still under way go with it.
export const sentAs = (doc, id) =>
  [
    ...new Set([
      doc.key,
      keyNow(doc.key),
      ...Object.entries(read(ANSWERS) ?? {})
        .filter(([, kept]) => kept.sendId === id)
        .map(([key]) => key),
    ]),
  ].map((key) => ({ key, asIs: true }));

// The answers in `went` that still say what the message said: a note can be typed during a send.
export const unchanged = (went, now) => (q) =>
  (now[q.key]?.pick ?? null) === (went[q.key].pick ?? null) &&
  (now[q.key]?.note ?? "").trim() === (went[q.key].note ?? "").trim();
