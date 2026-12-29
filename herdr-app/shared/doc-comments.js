// The comments on a doc, from what's kept of them: what still has to be sent, and the message it goes in. Docs writes them
// (tc-docs/comments.js), and they go with any Send of that doc's answers, from its own bar, the Inbox or Home, or with one of their own.

import { commentItem } from "./comments.js";
import { ANSWERS, goingAnywhere, keyNow, waitsOf } from "./doc-answers.js";
import { THREADS, answersOn, forgetGone, rootOf } from "./doc-threads.js";
import { day } from "./format.js";
import { hash, inShort as cutShort, plain } from "./markdown.js";
import { isHq } from "./hq.js";
import { read, terminals, write } from "./one-read.js";

// By doc, in Herdr's shared state, so every page showing the doc has the same ones and they outlast a restart:
// { [doc's key]: { list: [{ id, on, text, sent, to, copied, was }], drafts: [{ id, on, text, quote }], gone: [{ id, text, sent, to, copied }] } }.
// `on` is the part (`anchorOf`), `sent` when it went, `was` when one edited since had gone, and `drafts` is what's in
// each page's open box, with the id of the comment it edits or its own, so two pages never write over each other,
// and with the words it was opened with (`quote`). `shut` is on one whose box you closed: it goes with a Send from anywhere.
// A mark on a few words of its part (quick-marks.js) has those in `on` as `words`.
// A comment on one spot of a picture or one area of it has that in `on` too, as `spot` (pins.js).
// `re` in `on` is the first comment of the thread this one goes on with (doc-threads.js), and then it says nothing of a spot.
// `gone` are those that went after another page had removed them, whose Undo there has to say so.
export const COMMENTS = "tc.docs.comments";
const NONE = { list: [], drafts: [], gone: [] };
export const commentsOn = (doc) => ({ ...NONE, ...read(COMMENTS)?.[doc.key] });
export function keepComments(doc, change) {
  const { [doc.key]: _was, ...others } = read(COMMENTS) ?? {},
    now = { ...commentsOn(doc), ...change };
  write(COMMENTS, now.list.length || now.drafts.length || now.gone.length ? { ...others, [doc.key]: now } : others);
}
// What a box says, which is nothing while it only has the words it was opened with (`quote`).
export const saysOf = ({ text, quote }) => (text.trim() === quote?.trim() ? "" : text.trim());
// All there is of a comment's place on a picture: a pin, an area, or each stroke of a mark.
export const spotOf = ({ on }) => JSON.stringify(on.spot ?? null);
// `list` with what a box says in it. An empty one changes nothing, and one that went and says something else now, or is drawn another way,
// has to go again.
export function into(list, { id, on, text, quote = null }) {
  const said = saysOf({ text, quote }),
    was = list.find((c) => c.id === id);
  if (!said || (was?.text === said && (!on.spot || spotOf(was) === spotOf({ on })))) return list;
  return was
    ? list.map((c) =>
        c === was ? { id, on: on.spot ? { ...c.on, spot: on.spot } : c.on, text: said, was: c.sent ?? c.was } : c,
      )
    : [...list, { id, on, text: said }];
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
// Whether a draft goes with a Send from anywhere: one whose box you closed, and a new mark with nothing added to it, which is all there is to say
// whatever became of its box. Docs can have closed or stopped with that open, and nobody would send it then.
const isDone = (list, d) => Boolean(d.shut) || (isMarkAlone(d) && !list.some((c) => c.id === d.id));
// The drafts whose box is still open somewhere, or was as its page went, with something in them that isn't saved.
export function openOn(doc) {
  const { list, drafts } = commentsOn(doc);
  return drafts.filter((d) => !isDone(list, d) && !isBare(d) && !isSaved(list, d));
}
// The comments, with the drafts that are done among them.
export const listOn = (doc) => {
  const { list, drafts } = commentsOn(doc);
  return drafts.filter((d) => isDone(list, d)).reduce(into, list);
};
export const isWhole = (on) => on.kind === "doc";

// ---- threads

const everyList = () => Object.entries(read(COMMENTS) ?? {}).map(([key, { list = [] }]) => [key, list]);
// The docs with a reply you haven't had in view, { [doc's key]: [each reply] }. Asked for each row of a list, and nearly always there's none.
const NO_NEWS = {}; // The same each time, since what goes by it is worked out again for another.
let told = { threads: undefined, comments: undefined, by: NO_NEWS };
export function newReplies() {
  const threads = read(THREADS),
    comments = read(COMMENTS);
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
export const isOnSome = (id) => everyList().some(([, list]) => list.some((c) => c.id === id));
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
      Object.keys(read(COMMENTS) ?? {})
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
  isAsWent = (went, now) => went.text === now.text && (went.drawn === undefined || went.drawn === drawnOf(now));
// Whether a comment is on its way from any place: a doc that moved to another folder has it in two for a while.
export const isGoing = (c) => Boolean(goingAnywhere(wayOf(c)));
// Those to send from outside their doc. One whose box is open is still being written, so it stays, and so does one that's on its way.
export function unsentOn(doc) {
  const open = openOn(doc);
  return listOn(doc).filter((c) => !c.sent && !open.some(({ id }) => id === c.id) && !isGoing(c));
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
    // The old path still holds a copy after a move, even after the words were cleared at the new one.
    doc = { key: keyNow(key) },
    now = listOn(doc).find(is);
  return Boolean(now && !now.sent && wayOf(now) === way && !openOn(doc).some(is));
}

// A comment as it is once those in `receipts` went: as sent, or to send again where it says something else by now.
export function received(comment, receipts) {
  const receipt = receipts.find(({ id }) => id === comment.id);
  if (!receipt) return comment;
  const { drawn: _drawn, ...went } = receipt;
  return isAsWent(receipt, comment) ? { on: comment.on, ...went } : { ...comment, was: receipt.sent };
}
// Marks `sent` as gone, wherever they're kept. A doc that moved to another folder has its comments in both for a while, and a send can know
// of only one, so they go by their own names. One edited while it was on its way went as it was, so it has to go again.
export function commentsWent(doc, sent, how) {
  if (!sent.length) return;
  wentFrom(doc, sent, how);
  for (const [key, { list = [], drafts = [] }] of Object.entries(read(COMMENTS) ?? {})) {
    if (key === doc.key) continue;
    const here = sent.filter(({ id }) => [...list, ...drafts].some((c) => c.id === id));
    if (here.length) wentFrom({ key }, here, how);
  }
}
function wentFrom(doc, sent, how) {
  const kept = commentsOn(doc),
    { gone } = kept,
    isIn = ({ id }) => sent.some((c) => c.id === id),
    // One that went from a box you'd closed is among the comments from here on, and what its box says stands if you opened that again since.
    drafts = kept.drafts.filter((d) => !(isDone(kept.list, d) && isIn(d))),
    // `sent` has only ids and words after a reload, so where one stands comes from its draft.
    list = kept.drafts.filter(isIn).reduce((all, d) => {
      if (isDone(kept.list, d)) return into(all, d);
      return all.some((c) => c.id === d.id)
        ? all
        : into(all, { id: d.id, on: d.on, text: sent.find(({ id }) => id === d.id).text });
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
  keepComments(doc, { list: list.map((c) => received(c, receipts)), drafts, gone: [...gone, ...missing] });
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
    { x, y, of } = spot;
  if (spot.area) {
    const [area, there, cut] = areaLines(spot, { mark, closeUp, ...seen });
    return [
      file && `Picture: ${file}`,
      area,
      there,
      caption && `Caption: ${caption}`,
      cut,
      changed && `The picture was changed or moved after I drew the ${spot.ink ? "mark" : "area"}.`,
    ].filter(Boolean);
  }
  return [
    file && `Picture: ${file}`,
    `Spot: ${x}, ${y} of ${of[0]} × ${of[1]} px${panel ? `, in the panel "${panel}"` : ""}${mark ? `, ${mark.inside ? "inside" : "nearest"} ${markOf(mark)}` : ""}`,
    caption && `Caption: ${caption}`,
    closeUp && `Close-up, the spot ringed in orange: ${closeUp}`,
    changed && "The picture was changed or moved after I put the pin there.",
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
      `Comment ${i + 1}${canReply(to) ? ` (${id})` : ""}${was ? `, sent before (${day(was, { time: true, within: true })}) and edited since` : ""}: ${goesOn(doc, on)}on ${on.spot?.ink ? "what I marked by hand on the" : on.spot ? `one ${on.spot.area ? "area" : "spot"} of the` : "the"} ${nameOf(on, location)}`,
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
