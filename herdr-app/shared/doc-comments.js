// The comments on a doc, from what's kept of them: what still has to be sent, and the message it goes in. Docs writes them
// (tc-docs/comments.js), and they go with any Send of that doc's answers, from its own bar, the Inbox or Home, or with one of their own.

import { commentItem } from "./comments.js";
import { ANSWERS, MOVED, goingAnywhere, keyNow, waitsOf } from "./doc-answers.js";
import { THREADS, answersOn, forgetGone, rootOf } from "./doc-threads.js";
import { day } from "./format.js";
import { hash, inShort as cutShort, plain } from "./markdown.js";
import { isHq } from "./session-name.js";
import { forgetCopy, read, shared, terminals, write } from "./one-read.js";
import { freeSecondOf, standing } from "./two-versions.js";
import { offeredUndo } from "./undo-time.js";

// By doc, in Herdr's shared state, so every page showing the doc has the same ones and they outlast a restart:
// { [doc's key]: { list: [{ id, on, text, at, sent, to, copied, was, loose }], drafts: [{ id, on, text, at, quote, was }], gone: [{ id, text, sent, to, copied }] } }.
// `on` is the part (`anchorOf`), `sent` when it went, `was` when one edited since had gone. A draft is one edit
// per comment id across pages (comment-edit.js), with the time of the last change (`at`),
// and with the words it was opened with (`quote`).
// A mark on a few words of its part (quick-marks.js) has those in `on` as `words`.
// A comment on one spot of a picture or one area of it has that in `on` too, as `spot` (pins.js).
// `re` in `on` is the first comment of the thread this one goes on with (doc-threads.js), and then it says nothing of a spot.
// `gone` are those that went after another page had removed them, whose Undo there has to say so.
export const COMMENTS = "tc.docs.comments";
const MAX_WAIT = 2000; // From the first unsaved key, even when typing never pauses.
const NONE = { list: [], drafts: [], gone: [] };
// All panels (including the Inbox) run in the same engine. A panel reload
// replaces its views, but doesn't lose a press whose write was interrupted.
const memory = () => (globalThis.tcComments ??= { now: { undo: new Map() } });
// An older panel or outgoing engine can still save an input during an
// install. Compare with what was on disk before our first pending action.
// A stopped write of our own is never another writer.
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
function alongside(now, disk) {
  if (same(disk, now.base) || same(disk, now.attempt) || same(disk, now.all)) return now.all;
  const all = { ...now.all };
  for (const key of new Set([...Object.keys(now.base), ...Object.keys(disk)])) {
    const before = now.base[key],
      incoming = disk[key];
    if (same(incoming, before) || (now.attempt && same(incoming, now.attempt[key]))) continue;
    if (same(before, all[key])) {
      if (incoming) all[key] = incoming;
      else delete all[key];
      continue;
    }
    // The outgoing writer can remove a comment or cancel a draft. Drop
    // only copies we haven't changed ourselves since the shared read.
    const retained = (field) => (c) =>
      incoming?.[field]?.some((d) => d.id === c.id) ||
      !same(
        c,
        before?.[field]?.find((d) => d.id === c.id),
      );
    const current = { ...NONE, ...all[key] },
      drafts = current.drafts.filter(retained("drafts")),
      list = current.list.filter(retained("list")),
      edits = [...(incoming?.drafts ?? [])],
      added = new Set();
    // Add can move the outgoing editor's words from drafts into the list.
    // Keep that version for Cancel, and its words beside our edit.
    for (const saved of incoming?.list ?? []) {
      const original = before?.list?.find((c) => c.id === saved.id),
        index = list.findIndex((c) => c.id === saved.id);
      if (same(saved, original) || !same(list[index], original)) continue;
      if (index < 0) list.push(saved);
      else list[index] = saved;
      if (
        drafts.some((d) => d.id === saved.id) &&
        !edits.some((d) => d.id === saved.id) &&
        saved.text !== original?.text
      ) {
        edits.push(saved);
        added.add(saved);
      }
    }
    for (const d of edits) {
      const old = before?.drafts?.find((c) => c.id === d.id);
      if (same(old, d) || !saysOf(d)) continue;
      const index = drafts.findIndex((c) => c.id === d.id);
      if (index < 0) drafts.push(d);
      else {
        const had = old?.text ?? before?.list?.find((c) => c.id === d.id)?.text ?? "",
          text = standing(had, drafts[index].text, d.text);
        if (text !== null) drafts[index] = { ...drafts[index], text };
        else {
          const second = added.has(d) ? drafts.splice(index, 1)[0] : d, // Theirs is the comment now, and ours isn't an edit of that.
            its = (id) => drafts.findIndex((c) => c.id === id),
            // One that was made here before goes on with what was typed since.
            withThat = (id) => (its(id) < 0 ? second.text : standing(had, second.text, drafts[its(id)].text)),
            id = freeSecondOf(d.id, (id) => !list.some((c) => c.id === id) && withThat(id) !== null),
            one = { ...second, id, text: withThat(id) };
          if (its(id) < 0) drafts.push(one);
          else drafts[its(id)] = one;
        }
      }
    }
    all[key] = { ...current, list, drafts };
  }
  return all;
}
const empty = {};
// A missing id in an outgoing engine's snapshot can mean Remove, or that
// the snapshot predates our Add. For comments first saved here, keep the
// last successful version until this engine removes it. Inherited comments
// still follow the other writer's removals.
function withAdditions(disk) {
  const m = memory();
  if (!m.added?.size) return disk;
  if (m.seen === disk) return m.combined;
  let all = disk;
  for (const [id, { key, comment }] of m.added) {
    const at = keyNow(key);
    const state = all[at] ?? NONE;
    if (state.list.some((c) => c.id === id)) continue;
    if (all === disk) all = { ...disk };
    all[at] = { ...state, list: [...state.list, comment] };
  }
  m.seen = disk;
  m.combined = all;
  return all;
}
function writeAll(all) {
  write(COMMENTS, all);
  const m = memory();
  m.seen = m.combined = all;
  if (!m.added) return;
  for (const [id, entry] of m.added) {
    const key = keyNow(entry.key);
    const comment = all[key]?.list.find((c) => c.id === id);
    if (comment) m.added.set(id, { key, comment });
    else m.added.delete(id);
  }
}
// Read the outgoing engine's last input and the path it was saved under
// together before deciding what to keep or discard.
export function refreshComments() {
  forgetCopy(MOVED);
  forgetCopy(COMMENTS);
}
// A sidebar can move the last disk copy while our next write is pending.
// Carry the pending version and its comparison copies together, so the
// sidebar's older draft isn't mistaken for fresh typing at the new path.
function pending() {
  const m = memory(),
    { now } = m;
  if (!now.owed) return now;
  const moves = read(MOVED) ?? empty;
  if (moves === now.moves) return now;
  const changed = Object.entries(moves).filter(([from]) => !now.moves?.[from]);
  const carry = (records) => {
    if (!records || !changed.length) return records;
    const next = { ...records },
      came = new Set();
    // The move log is in order. One that moved twice since is in it by both paths it left, and what was written here is by the first: the
    // other can still have what was said of a doc that was there before.
    for (const [from, to] of changed) {
      if (came.has(to)) continue;
      if (from in next) {
        next[to] = next[from];
        came.add(to);
      } else delete next[to];
    }
    return next;
  };
  m.now = { ...now, moves, all: carry(now.all), base: carry(now.base), attempt: carry(now.attempt) };
  return m.now;
}
export function allComments() {
  const m = memory(),
    now = pending(),
    disk = withAdditions(read(COMMENTS) ?? empty);
  if (!now.owed) return disk;
  if (disk !== now.base && disk !== now.attempt) {
    m.now = { ...now, all: alongside(now, disk), base: disk };
  }
  return m.now.all;
}
export const undoRows = (owner) => memory().now.undo.get(owner) ?? [];
export function forgetUndo(owner) {
  const m = memory(),
    undo = new Map(m.now.undo);
  undo.delete(owner);
  m.now = { ...m.now, undo };
}
export function saveComments(force = false) {
  const m = memory();
  if (!m.now.owed || (!force && m.now.due > Date.now())) return;
  forgetCopy(MOVED);
  const now = pending(),
    disk = withAdditions(shared(COMMENTS) ?? empty),
    all = alongside(now, disk);
  m.now = { ...now, base: disk, all, attempt: all, due: 0 };
  writeAll(all);
  m.now = { undo: now.undo };
}
// Save, Add and Send have to finish before they end the edit. If Herdr
// stops either side of that write, the editor and the old Undo still agree.
// Other presses count immediately, even if the writer never returns.
export function commitComments(all, options = {}) {
  const m = memory(),
    { now } = m;
  let undo = now.undo;
  if (options.owner) {
    if (options.rows.length > (undo.get(options.owner)?.length ?? 0)) offeredUndo();
    undo = new Map(undo);
    if (options.rows.length) undo.set(options.owner, options.rows);
    else undo.delete(options.owner);
  }
  if (options.saveFirst) {
    const disk = withAdditions(shared(COMMENTS) ?? empty),
      base = now.owed ? now.base : withAdditions(read(COMMENTS) ?? empty);
    const current = now.owed ? alongside(now, disk) : disk,
      next = alongside({ ...now, base, all }, disk);
    m.now = {
      undo: now.undo,
      all: current,
      owed: true,
      due: 0,
      base: disk,
      attempt: next,
      moves: read(MOVED) ?? empty,
    };
    writeAll(next);
    options.close?.();
    m.now = { undo };
  } else {
    const deadline = now.deadline ?? Date.now() + MAX_WAIT;
    m.now = {
      all,
      undo,
      owed: true,
      deadline,
      due: options.due && !(now.owed && !now.due) ? Math.min(options.due, deadline) : 0,
      base: now.owed ? now.base : withAdditions(read(COMMENTS) ?? empty),
      attempt: now.attempt,
      moves: read(MOVED) ?? empty,
    };
    options.close?.();
    if (!options.due) saveComments();
  }
}
export function commentsOn(doc) {
  const state = { ...NONE, ...allComments()[doc.key] };
  if (!state.drafts.some((d) => d.shut)) return state;
  // A closed draft from before Close and Add became the same save.
  const drafts = [];
  for (const d of state.drafts) {
    if (!d.shut) drafts.push(d);
    else if (isBare(d)) {
      const { shut: _old, ...drawing } = d;
      drafts.push(drawing);
    } else {
      const loose = d.on.kind === "image" && !d.on.spot && !state.list.some((c) => c.id === d.id);
      state.list = into(state.list, d);
      if (loose) state.list = state.list.map((c) => (c.id === d.id ? { ...c, loose: true } : c));
    }
  }
  return { ...state, drafts };
}
// The comments that were taken away in any page, by Cancel, Remove or taking all the words out, and which box it was that had its words taken out.
// A box that goes on through a reload asks it (`isDropped` in tc-docs/comment-store.js): that a comment is nowhere says nothing, since its first save can
// have been stopped, and one that you emptied yourself to write something else is still yours to type in.
const TAKEN = 200;
export function wasTaken(id, by = null) {
  const { taken } = memory();
  return Boolean(taken?.has(id)) && (!by || taken.get(id) !== by);
}
function marksTaken(before, now, emptied = null) {
  const taken = (memory().taken ??= new Map()),
    ids = ({ list, drafts }) => new Set([...list, ...drafts].map((c) => c.id)),
    here = ids(now);
  for (const id of here) taken.delete(id);
  for (const id of ids(before)) if (!here.has(id)) taken.set(id, id === emptied?.id ? emptied.by : null);
  while (taken.size > TAKEN) taken.delete(taken.values().next().value);
}
// `emptied` is the comment whose words are being written, as { id, by }, `by` being the box that writes them.
export function keepComments(doc, change, options = {}) {
  const { [doc.key]: _was, ...others } = allComments(),
    before = commentsOn(doc),
    now = { ...before, ...change };
  marksTaken(before, now, options.emptied); // First, since the save can get through and still be stopped.
  commitComments(
    now.list.length || now.drafts.length || now.gone.length ? { ...others, [doc.key]: now } : others,
    options,
  );
  if (now.list !== before.list)
    for (const comment of now.list)
      if (!before.list.some((c) => c.id === comment.id))
        (memory().added ??= new Map()).set(comment.id, { key: doc.key, comment });
}
// What a box says, which is nothing while it only has the words it was opened with (`quote`).
export const saysOf = ({ text, quote }) => (text.trim() === quote?.trim() ? "" : text.trim());
// All there is of a comment's place on a picture: a pin, an area, or each stroke of a mark.
export const spotOf = ({ on }) => JSON.stringify(on.spot ?? null);
// `list` with what a box says in it. An empty one changes nothing, and one that went and says something else now, or is drawn another way,
// has to go again.
export function into(list, { id, on, text, quote = null, was: previous = null, at = null }) {
  const said = saysOf({ text, quote }),
    was = list.find((c) => c.id === id);
  if (!said || (was?.text === said && (!on.spot || spotOf(was) === spotOf({ on })))) return list;
  const next = { id, on, text: said, ...(at && { at }) };
  return was
    ? list.map((c) =>
        c === was ? { ...next, on: on.spot ? { ...c.on, spot: on.spot } : c.on, was: c.sent ?? c.was } : c,
      )
    : [...list, { ...next, ...(previous && { was: previous }) }];
}
// Something drawn on a picture with nothing said of it yet. It's kept, and it can't be sent.
export const isBare = (box) => Boolean(box.on.spot?.ink?.length) && !saysOf(box);
// Whether what a draft says is among the comments already, so there's nothing in it to keep.
export const isSaved = (list, d) => list.some((c) => c.id === d.id && c.text === saysOf(d) && spotOf(c) === spotOf(d));
// The quick marks (quick-marks.js) and what each says. Its name is in the comment's id, so it's known from the same words typed by hand.
export const MARKS = { love: "Love it", not: "Not this", why: "Don't get it" };
export const markId = (name) => `mark-${name}-`;
export const isMarkAlone = ({ id, text }) =>
  Object.entries(MARKS).some(([name, says]) => id.startsWith(markId(name)) && text.trim() === says);
// A quick mark with no reason can go from anywhere, even with its box open.
const isDone = (list, d) => isMarkAlone(d) && !list.some((c) => c.id === d.id);
// The drafts whose box is still open somewhere, or was as its page went, with something in them that isn't saved.
export function openOn(doc) {
  const { list, drafts } = commentsOn({ key: keyNow(doc.key) });
  return drafts.filter(
    (d) => !isDone(list, d) && saysOf(d) && (!isSaved(list, d) || list.some((c) => c.id === d.id && c.loose)),
  );
}
// The comments, with the drafts that are done among them.
export const listOn = (doc) => {
  const state = commentsOn(doc);
  return state.drafts.filter((d) => isDone(state.list, d)).reduce(into, state.list);
};
export const isWhole = (on) => on.kind === "doc";

// ---- threads

const everyList = () => Object.keys(allComments()).map((key) => [key, listOn({ key })]);
// The docs with a reply you haven't had in view, { [doc's key]: [each reply] }. Asked for each row of a list, and nearly always there's none.
const NO_NEWS = {}; // The same each time, since what goes by it is worked out again for another.
let told = { threads: undefined, comments: undefined, by: NO_NEWS };
export function newReplies() {
  const threads = read(THREADS),
    comments = allComments();
  if (told.threads !== threads || told.comments !== comments) {
    const news = Object.entries(threads ?? {}).filter(([, { replies, seen }]) => replies.length > seen),
      by = news.length ? {} : NO_NEWS;
    if (news.length)
      for (const [key, list] of everyList())
        for (const [id, { replies, seen }] of news)
          if (list.some((c) => c.id === id)) (by[key] ??= []).push(...replies.slice(seen));
    told = { threads, comments, by };
  }
  return told.by;
}
export const isOnSome = (id) =>
  Object.values(allComments()).some(
    ({ list = [], drafts = [] }) => list.some((c) => c.id === id) || drafts.some((d) => d.id === id),
  );
export const forgetReplies = () => forgetGone(isOnSome);

// [{ key, path, title, to }] of the docs with a comment that hasn't gone or that's still being written, told by Docs. `to` is who gets
// them, { address, name }, with `guessed` for one found only by its name.
export const COMMENTED = "tc.docs.commented";
// A comment as a send has it. One edited or drawn another way meanwhile is another, since what goes is the old one.
export const wayOf = (c) => `${c.id}${c.on?.spot ? `~${hash(spotOf(c))}` : ""} ${c.text}`;
// Whether one that a send had is still yours to send, going by its way. One you removed meanwhile is in no list, and counts: Undo brings it back,
// and then it has to say what came of that send.
export function isStillYours(doc, way) {
  const { list, gone } = commentsOn(doc),
    { id } = fromWay(way),
    now = list.find((c) => c.id === id);
  return now ? !now.sent && wayOf(now) === way : !gone.some((c) => c.id === id);
}
// What `commentsWent` needs of one, from its way alone, which is all a send has after a reload.
export function fromWay(way) {
  const at = way.indexOf(" "),
    [id, drawn] = way.slice(0, at).split("~");
  return { id, text: way.slice(at + 1), drawn };
}
// What the version before 12/26 kept: all the Sends that waited as one, which are of the page that was sending as far as anyone knows, and a
// comment drawn on a picture by its words alone, so that gets the name it has now. It can go in 2027.
export function fromBefore() {
  const all = Object.fromEntries(
      Object.entries(read(ANSWERS) ?? {}).map(([key, kept]) => {
        const { next, sendId } = kept,
          id = sendId?.startsWith("page-") ? sendId : `page-${next?.at}-0@`;
        return [key, next?.goes && next.at ? { ...kept, next: { [id]: next } } : kept];
      }),
    ),
    names = new Map(
      Object.keys(allComments())
        .flatMap((key) => listOn({ key }))
        .filter(({ on }) => on?.spot)
        .map((c) => [`${c.id} ${c.text}`, wayOf(c)]),
    ),
    named = (ones) =>
      ones && Object.fromEntries(Object.entries(ones).map(([key, one]) => [names.get(key) ?? key, one])),
    isOld = (ones) => Object.keys(ones ?? {}).some((key) => names.has(key)),
    old = Object.entries(all).filter(
      ([key, kept]) =>
        kept !== read(ANSWERS)[key] || [kept.goes, kept.lost, ...waitsOf(kept).map(([, one]) => one.goes)].some(isOld),
    );
  if (!old.length) return;
  const now = old.map(([key, kept]) => {
    const { goes, next, lost } = kept,
      waits = waitsOf(kept).map(([id, one]) => [id, { ...one, goes: named(one.goes) }]);
    return [key, { ...kept, goes: named(goes), next: next && Object.fromEntries(waits), lost: named(lost) }];
  });
  write(ANSWERS, { ...all, ...Object.fromEntries(now) });
}
// Whether what went is still what a comment is. One kept without how it was drawn goes by its words.
const drawnOf = (c) => c.drawn ?? (c.on?.spot ? hash(spotOf(c)) : undefined),
  isAsWent = (went, now) => went.text === now.text && (drawnOf(went) === undefined || drawnOf(went) === drawnOf(now));
// Whether a comment is on its way from any place: a doc that moved to another folder has it in two for a while.
export const isGoing = (c) => Boolean(goingAnywhere(wayOf(c)));
// Those to send from outside their doc. One whose box is open is still being written, so it stays, and so does one that's on its way.
export function unsentOn(doc) {
  const open = openOn(doc);
  // The Inbox's row can still name the old copy after Docs has edited the new one.
  return listOn({ key: keyNow(doc.key) }).filter((c) => !c.sent && !open.some(({ id }) => id === c.id) && !isGoing(c));
}
export const countOf = (docs) => docs.reduce((sum, { list }) => sum + list.length, 0);

// If the message couldn't be prepared, leave the largest comment for another press.
// A second failure can leave another, but each try must have something left to send.
export function leaveLongest(docs, answers, left) {
  const all = docs.flatMap(({ list }) => list);
  if (all.length + answers < 2 || !all.length) return false;
  const longest = all.reduce((a, b) => (a.text.length >= b.text.length ? a : b));
  left.add(wayOf(longest));
  return true;
}
export const longFailure = (count) => `couldn't prepare ${count === 1 ? "the long comment" : `${count} long comments`}`;

// Whether one is still just what a Send was pressed with: there, not sent, with the same words, and in no box that has others by now.
export function stillSays({ key }, way) {
  const { id } = fromWay(way),
    is = (c) => c.id === id,
    // The old path still holds a copy after a move, even after Remove at the new one.
    doc = { key: keyNow(key) },
    now = listOn(doc).find(is);
  return Boolean(now && !now.sent && wayOf(now) === way && !openOn(doc).some(is));
}

// A comment as it is once those in `receipts` went: as sent, or to send again where it says something else by now.
export function received(comment, receipts) {
  // Two versions can be on their way together. Arrival order doesn't tell us
  // which one Cancel or Undo is putting back.
  const same = ({ id }) => id === comment.id;
  const receipt = receipts.find((r) => same(r) && isAsWent(r, comment)) ?? receipts.find(same);
  if (!receipt) return comment;
  const { drawn: _drawn, ...went } = receipt;
  return isAsWent(receipt, comment)
    ? { on: comment.on, ...(comment.at && { at: comment.at }), ...went }
    : { ...comment, was: receipt.sent };
}
// Marks `sent` as gone, wherever they're kept. A doc that moved to another folder has its comments in both for a while, and a send can know
// of only one, so they go by their own names. One edited while it was on its way went as it was, so it has to go again.
export function commentsWent(doc, sent, how) {
  if (!sent.length) return;
  // The last copy may already have been removed, leaving only its Undo.
  // Record the receipt at both paths in one write, even in that case.
  const current = keyNow(doc.key),
    all = { ...allComments() };
  for (const key of new Set([doc.key, current])) all[key] = wentFrom({ key }, sent, how);
  for (const [key, { list = [], drafts = [] }] of Object.entries(all)) {
    if (key === doc.key || key === current) continue;
    const here = sent.filter(({ id }) => [...list, ...drafts].some((c) => c.id === id));
    if (here.length) all[key] = wentFrom({ key }, here, how);
  }
  commitComments(all);
}
function wentFrom(doc, sent, how) {
  const kept = commentsOn(doc),
    { gone } = kept,
    isIn = ({ id }) => sent.some((c) => c.id === id),
    // The Inbox can take a bare mark while its editor stays open. A reason
    // added since is still an edit, even if the receipt arrives late.
    drafts = kept.drafts.filter((d) => !isDone(kept.list, d) || !sent.some((c) => c.id === d.id && isAsWent(c, d))),
    list = kept.drafts
      .filter((d) => isIn(d) && saysOf(d))
      .reduce((all, d) => {
        if (all.some((c) => c.id === d.id)) return all;
        const taken = sent.find(({ id }) => id === d.id);
        return isMarkAlone(taken) ? into(all, { id: d.id, on: d.on, text: taken.text }) : all;
      }, kept.list),
    receipts = sent.map((c) => ({
      id: c.id,
      text: c.text,
      ...(drawnOf(c) && { drawn: drawnOf(c) }),
      sent: how.at,
      to: how.to,
      copied: how.copied,
    }));
  // One removed meanwhile, here or in another page, went too, so Undo brings it back as sent.
  const missing = receipts.filter(({ id }) => !list.some((c) => c.id === id));
  return {
    ...kept,
    list: list.map((c) =>
      c.sent && !receipts.some((r) => r.id === c.id && isAsWent(r, c)) ? c : received(c, receipts),
    ),
    drafts,
    gone: [...missing, ...gone.filter((c) => !isIn(c) || missing.some((r) => r.id === c.id && !isAsWent(r, c)))],
  };
}

// ---- the message

const NAMES = {
  h2: "heading",
  h3: "heading",
  table: "table",
  code: "code",
  image: "image",
  doc: "whole doc",
  front: "details",
  verdict: "verdict",
};
const nameOf = ({ kind, item, draft }, location) =>
  draft ? `Markdown draft${location ? `, ${location}` : ""}` : (NAMES[kind] ?? (item ? "list item" : "paragraph"));
// Where a pin is, for the session that gets it (pins.js): the picture, the spot, what's marked there, and a close-up of it.
// `seen` is what was found of it, { file, panel, mark, changed, closeUp }.
const markOf = ({ n, says }) => (n ? `mark ${n}${says ? `, "${says}"` : ""}` : `the mark${says ? ` "${says}"` : ""}`);
// A session gets a picture past this shrunk, so it's told which size the numbers are for.
const shrinks = ([wide, high]) => Math.max(wide, high) > 1568 || Math.ceil(wide / 28) * Math.ceil(high / 28) > 1568;
// Where an area is, in the way Claude reads places best: whole pixels from the top left, and a crop for what's small in it.
function areaLines(
  { area, shape, ink, of },
  { panels = [], marks = [], mark = null, closeUp = null, crop = null, size = null } = {},
) {
  const at = panels.length
      ? `In the panel${panels.length > 1 ? "s" : ""} ${panels.map((cap) => `"${cap}"`).join(" and ")}`
      : "",
    what = marks.length
      ? `${at ? "around" : "Around"} ${marks.map(markOf).join("; ")}`
      : mark
        ? `${at ? "nearest" : "Nearest"} ${markOf(mark)}`
        : "";
  const cut = crop && [crop[2] - crop[0], crop[3] - crop[1]];
  return [
    `Area: ${ink ? `the freehand mark${ink.length > 1 ? `, ${ink.length} strokes,` : ""} I drew with a red marker, in ` : shape === "circle" ? "the circle in " : ""}[${area.join(", ")}], as [x1, y1, x2, y2] in pixels from the top left of the full picture, ${of[0]} × ${of[1]} px${shrinks(of) ? ". You may see it shrunk, so scale these to match" : ""}`,
    [at, what].filter(Boolean).join(", "),
    closeUp &&
      `Close-up, ${ink ? "with my red mark on it" : "the area outlined in orange"}${crop ? `, showing [${crop.join(", ")}] of the picture${size && size[0] < cut[0] ? ` at ${size[0]} × ${size[1]} px` : ""}` : ""}: ${closeUp}`,
  ];
}
function spotLines(
  { text, spot },
  { file = null, panel = null, mark = null, changed = false, closeUp = null, ...seen } = {},
) {
  const caption = plain(/^!\[([^\]]*)\]/.exec(text)?.[1] ?? "").trim(),
    { x, y, of, second } = spot,
    what = second === undefined ? "picture" : "video",
    first = [
      file && `${second === undefined ? "Picture" : "Video"}: ${file}`,
      second !== undefined && (second ? `Frame: at ${second} s` : "Frame: the first one"),
    ];
  if (spot.area) {
    const [area, there, cut] = areaLines(spot, { mark, closeUp, ...seen });
    return [
      ...first,
      area,
      there,
      caption && `Caption: ${caption}`,
      cut,
      changed && `The ${what} was changed or moved after I drew the ${spot.ink ? "mark" : "area"}.`,
    ].filter(Boolean);
  }
  return [
    ...first,
    `Spot: ${x}, ${y} of ${of[0]} × ${of[1]} px${panel ? `, in the panel "${panel}"` : ""}${mark ? `, ${mark.inside ? "inside" : "nearest"} ${markOf(mark)}` : ""}`,
    caption && `Caption: ${caption}`,
    closeUp && `Close-up, the spot ringed in orange: ${closeUp}`,
    changed && `The ${what} was changed or moved after I put the pin there.`,
  ].filter(Boolean);
}
// Which thread a comment goes on with, for a session that may have only this message: how it began, and the last thing answered there.
const SHORT = 160;
const inShort = (words) => {
  const line = words.replace(/\s+/g, " ").trim();
  return line.length > SHORT ? `${line.slice(0, SHORT).toWellFormed().trimEnd()}…` : line;
};
function goesOn(doc, { re }) {
  const { list } = commentsOn(doc),
    first = list.find((c) => c.id === re);
  if (!first) return "";
  const last = list
    .filter((c) => rootOf(list, c) === rootOf(list, first))
    .flatMap(({ id }) => answersOn(id).replies)
    .sort((a, b) => a.at - b.at)
    .at(-1);
  return `going on from my comment "${inShort(first.text)}"${last ? `, which got the reply "${inShort(last.text)}"` : ""}, `;
}
// How the session puts its answer under each comment in the doc, at the end of the message they're in, so it takes no rule and no hook. One on
// another computer can't reach this window, so it isn't told, and neither is whoever gets a copy. HQ often passes a comment on.
const canReply = (address) => Boolean(address) && !address.includes("/");
export function howToReply(address) {
  if (!canReply(address)) return "";
  const hq = isHq(terminals().find((k) => k.address === address));
  return [
    "Answer here as always. Then put your answer to each comment under it in the doc too, by the id beside its number, quoted for your shell:",
    `   herdr-app do 'tc-docs.reply=<id>@${hq ? "<terminal>" : address} <your answer>'`,
    `Keep it to what I asked. Where you only changed the doc, say in one line what you changed.${hq ? ` The terminal is the one of whoever answers, ${address} for you, so pass this on with the comment.` : ""}`,
  ].join("\n");
}
// What a comment is on, by line. A part's own words are never this long, only a mark's from before 12/28 on a long selection, and Windows starts
// no command past 32,767 letters, which would hold up everything that goes with it.
const PART_MOST = 500;
const quoteOf = ({ words, text }) => (words ? [words] : text.length > PART_MOST ? [cutShort(text)] : text.split("\n"));
// Every comment in `list` in the order of the doc, each with enough of its part to find it. `beside` is set when answers go in the same
// message: true where its words name the doc, so nothing here can be taken for one of them, and "named" where they can be to more than
// one. `place` says where a part is now, as { index, changed }, and with none each is where it was when it was last seen. `to` is who gets
// it, and one that can reply is given each comment's id.
export function textOf(
  doc,
  list,
  /** @type {{ beside?: boolean | "named", seen?: object, to?: string | null, place?: (on) => { index: number, changed: boolean, location?: string } }} */
  { beside = false, seen = {}, to = null, place = ({ index }) => ({ index, changed: false }) } = {},
) {
  const inOrder = list
    .map((comment) => ({ ...comment, ...place(comment.on) }))
    .sort((a, b) => Number(isWhole(a.on)) - Number(isWhole(b.on)) || a.index - b.index);
  const items = inOrder.map(({ id, on, text, was, changed, location }, i) => {
    const where = on.section ? `in "${on.section}"` : null;
    const head = [
      `Comment ${i + 1}${canReply(to) ? ` (${id})` : ""}${was ? `, sent before (${day(was, { time: true, within: true })}) and edited since` : ""}: ${goesOn(doc, on)}on ${on.spot?.ink ? "what I marked by hand on the" : on.spot ? `one ${on.spot.area ? "area" : "spot"} of the` : "the"} ${on.spot?.second === undefined ? nameOf(on, location) : "video"}`,
      on.kind === "verdict" ? null : where,
    ]
      .filter(Boolean)
      .join(" ");
    return commentItem(
      `${head}${changed ? ", which has changed since I wrote this" : ""}`,
      isWhole(on) ? [] : on.spot ? spotLines(on, seen[id]) : quoteOf(on),
      text,
    );
  });
  return [
    beside
      ? `Apart from those answers, my comments on ${beside === "named" ? `"${doc.title}"` : "parts of that doc"} (${doc.path}):`
      : `My comments on "${doc.title}", from Docs (${doc.path}):`,
    ...items,
  ].join("\n\n");
}
