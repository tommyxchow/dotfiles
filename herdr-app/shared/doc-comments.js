// The comments on a doc, from what's kept of them: what still has to be sent, and the message it goes in. Docs writes them
// (tc-docs/comments.js), and they go with any Send of that doc's answers, from its own bar, the Inbox or Home, or with one of their own.

import { commentItem } from "./comments.js";
import { goingSince } from "./doc-answers.js";
import { day } from "./format.js";
import { plain } from "./markdown.js";
import { fresh, read, write } from "./one-read.js";

// By doc, in Herdr's shared state, so every page showing the doc has the same ones and they outlast a restart:
// { [doc's key]: { list: [{ id, on, text, sent, to, copied, was }], drafts: [{ id, on, text, quote }], gone: [{ id, text, sent, to, copied }] } }.
// `on` is the part (`anchorOf`), `sent` when it went, `was` when one edited since had gone, and `drafts` is what's in
// each page's open box, with the id of the comment it edits or its own, so two pages never write over each other,
// and with the words it was opened with (`quote`). `shut` is on one whose box you closed: it goes with a Send from anywhere.
// A comment on one spot of a picture or one area of it has that in `on` too, as `spot` (pins.js).
// `re` in `on` is the id of the comment this one goes on from (doc-threads.js).
// An edited one keeps who had it before as `to`, since they can still reply.
// `gone` are those that went after another page had removed them, whose Undo there has to say so.
export const COMMENTS = "tc.docs.comments";
// What was said on each since, and what's settled (doc-threads.js).
export const THREADS = "tc.docs.threads";
const NONE = { list: [], drafts: [], gone: [] };
export const commentsOn = (doc) => ({ ...NONE, ...read(COMMENTS)?.[doc.key] });
// The same for a change to them, with what another window did a moment ago.
export function commentsNow(doc) {
  fresh(COMMENTS);
  return commentsOn(doc);
}
export function keepComments(doc, change) {
  const { [doc.key]: _was, ...others } = read(COMMENTS) ?? {},
    now = { ...commentsOn(doc), ...change };
  write(COMMENTS, now.list.length || now.drafts.length || now.gone.length ? { ...others, [doc.key]: now } : others);
  putStraight(doc);
}
export const NO_THREAD = { replies: [], seen: 0, settled: null, gone: null, to: null };
// The first comment of the thread one is in. One whose first is gone stands for itself, and can have others on it by the time that's back.
export function rootOf(list, comment) {
  const passed = [comment.id];
  for (let at = comment; ;) {
    const over = at.on.re && list.find((c) => c.id === at.on.re);
    if (!over || passed.includes(over.id)) return at.id;
    passed.push(over.id);
    at = over;
  }
}
// Goes with every change to a doc's comments, so its threads are right however one came back: by Undo, or as another page or window that still
// had it saved it. A comment that's there isn't on its way out, or its replies would go a day later. And what was said on one that stood alone goes
// onto the thread it's in by now, or nothing would draw it.
function putStraight(doc) {
  const all = fresh(THREADS)?.[doc.key];
  if (!all) return;
  const { list, drafts } = commentsOn(doc),
    mine = [...list, ...drafts],
    next = { ...all };
  for (const id of Object.keys(all)) {
    const own = mine.find((c) => c.id === id);
    if (!own) continue;
    const root = rootOf(mine, own),
      { [id]: thread } = next;
    if (root !== id) {
      next[root] = joined({ ...NO_THREAD, ...next[root] }, thread);
      delete next[id];
    } else if (thread.gone) next[id] = { ...thread, gone: null };
  }
  if (Object.keys(all).some((id) => next[id] !== all[id])) write(THREADS, { ...read(THREADS), [doc.key]: next });
}
// Two threads as one, in the order it was said. What's new in either still is.
function joined(one, other) {
  const said = [one, other]
      .flatMap(({ replies, seen }) => replies.map((reply, i) => ({ reply, isNew: i >= seen })))
      .sort((a, b) => a.reply.at - b.reply.at),
    unseen = said.findIndex(({ isNew }) => isNew);
  return { ...one, replies: said.map(({ reply }) => reply), seen: unseen < 0 ? said.length : unseen, gone: null };
}
// What a box says, which is nothing while it only has the words it was opened with (`quote`).
export const saysOf = ({ text, quote }) => (text.trim() === quote?.trim() ? "" : text.trim());
// `list` with what a box says in it. An empty one changes nothing, and one that went and says something else now has to go again.
export function into(list, { id, on, text, quote = null }) {
  const said = saysOf({ text, quote }),
    was = list.find((c) => c.id === id);
  if (!said || was?.text === said) return list;
  return was
    ? list.map((c) =>
        c === was
          ? {
              id,
              on: on.spot ? { ...c.on, spot: on.spot } : c.on,
              text: said,
              was: c.sent ?? c.was,
              ...(c.to && { to: c.to }),
            }
          : c,
      )
    : [...list, { id, on, text: said }];
}
// Something drawn on a picture with nothing said of it yet. It's kept, and it can't be sent.
export const isBare = (box) => Boolean(box.on.spot?.ink?.length) && !saysOf(box);
// The drafts whose box is still open somewhere, or was as its page went.
export const openOn = (doc) => commentsOn(doc).drafts.filter((d) => !d.shut && !isBare(d));
// The comments, with those in a box you closed among them.
export const listOn = (doc) => {
  const { list, drafts } = commentsOn(doc);
  return drafts.filter((d) => d.shut).reduce(into, list);
};
export const isWhole = (on) => on.kind === "doc";

// [{ key, path, title, to }] of the docs with a comment that hasn't gone or that's still being written, told by Docs. `to` is who gets
// them, { address, name }, with `guessed` for one found only by its name.
export const COMMENTED = "tc.docs.commented";
// A comment as a send has it. One edited meanwhile is another, since what goes is the old one.
export const wayOf = ({ id, text }) => `${id} ${text}`;
// Those to send from outside their doc. One whose box is open is still being written, so it stays, and so does one that's on its way.
export function unsentOn(doc) {
  const open = openOn(doc);
  return listOn(doc).filter((c) => !c.sent && !open.some(({ id }) => id === c.id) && !goingSince(doc, wayOf(c)));
}
export const countOf = (docs) => docs.reduce((sum, { list }) => sum + list.length, 0);

// A comment as it is once those in `receipts` went: as sent, or to send again where it says something else by now.
export function received(comment, receipts) {
  const receipt = receipts.find(({ id }) => id === comment.id);
  if (!receipt) return comment;
  return receipt.text === comment.text
    ? { on: comment.on, ...receipt }
    : { ...comment, was: receipt.sent, ...(receipt.to && { to: receipt.to }) };
}
// Marks `sent` as gone. One edited while it was on its way went as it was, so it has to go again.
export function commentsWent(doc, sent, how) {
  if (!sent.length) return;
  const kept = commentsNow(doc),
    { gone } = kept,
    isIn = ({ id }) => sent.some((c) => c.id === id),
    // One that went from a box you'd closed is among the comments from here on, and what its box says stands if you opened that again since.
    drafts = kept.drafts.filter((d) => !(d.shut && isIn(d))),
    // `sent` has only ids and words after a reload, so where one stands comes from its draft.
    list = kept.drafts.filter(isIn).reduce((all, d) => {
      if (d.shut) return into(all, d);
      return all.some((c) => c.id === d.id)
        ? all
        : into(all, { id: d.id, on: d.on, text: sent.find(({ id }) => id === d.id).text });
    }, kept.list),
    receipts = sent.map(({ id, text }) => ({ id, text, sent: how.at, to: how.to, copied: how.copied }));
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
const nameOf = ({ kind, item }) => NAMES[kind] ?? (item ? "list item" : "paragraph");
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
// Which thread a comment goes on with, for a session that may have only this message: how it began, and the last thing said on it.
const SHORT = 160;
const inShort = (words) => {
  const line = words.replace(/\s+/g, " ").trim();
  return line.length > SHORT ? `${line.slice(0, SHORT).trimEnd()}…` : line;
};
function goesOn(doc, { re }) {
  const { list, gone } = commentsOn(doc),
    first = [...list, ...gone].find((c) => c.id === re)?.text,
    last = read(THREADS)?.[doc.key]?.[re]?.replies.at(-1)?.text;
  return first
    ? `going on from my comment "${inShort(first)}"${last ? `, which got the reply "${inShort(last)}"` : ""}, `
    : "";
}
// Every comment in `list` in the order of the doc, each with enough of its part to find it. `beside` is set when answers go in the same
// message: true where its words name the doc, so nothing here can be taken for one of them, and "named" where they can be to more than
// one. `place` says where a part is now, as { index, changed }, and with none each is where it was when it was last seen.
const asSeen = ({ index }) => ({ index, changed: false });
const inOrder = (list, place) =>
  list
    .map((comment) => ({ ...comment, ...place(comment.on) }))
    .sort((a, b) => Number(isWhole(a.on)) - Number(isWhole(b.on)) || a.index - b.index);
export function textOf(
  doc,
  list,
  /** @type {{ beside?: boolean | "named", seen?: object, place?: (on) => { index: number, changed: boolean } }} */
  { beside = false, seen = {}, place = asSeen } = {},
) {
  const items = inOrder(list, place).map(({ id, on, text, was, changed }, i) => {
    const where = on.section ? `in "${on.section}"` : null;
    const head = [
      `Comment ${i + 1}${was ? `, sent before (${day(was, { time: true, within: true })}) and edited since` : ""}: ${on.re ? goesOn(doc, on) : ""}on ${on.spot?.ink ? "what I marked by hand on the" : on.spot ? `one ${on.spot.area ? "area" : "spot"} of the` : "the"} ${nameOf(on)}`,
      on.kind === "verdict" ? null : where,
    ]
      .filter(Boolean)
      .join(" ");
    return commentItem(
      `${head}${changed ? ", which has changed since I wrote this" : ""}`,
      isWhole(on) ? [] : on.spot ? spotLines(on, seen[id]) : on.text.split("\n"),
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

// How the session puts its reply on each comment's thread, at the end of the message they're in, so it takes no rule and no hook. `docs` is each doc
// whose comments are in it, { key, title, list, place }, and `to` who gets it, { address, hq }: one on another computer can't reach this Herdr, so it isn't
// told, and neither is whoever gets a copy.
export function howToReply(docs, { address, hq = false }) {
  if (!address || address.includes("/")) return "";
  const all = docs.flatMap(({ key, title, list, place = asSeen }) =>
    inOrder(list, place).map(({ id, on }, i) => ({
      id: commentsOn({ key }).list.some((c) => c.id === on.re) ? on.re : id,
      n: docs.length > 1 ? `comment ${i + 1} on "${title}"` : `comment ${i + 1}`,
    })),
  );
  if (!all.length) return "";
  return [
    `Answer ${all.length > 1 ? "these" : "this"} here as always. Then put what you said about ${all.length > 1 ? "each comment" : "it"} on its thread in the doc too, with this command, quoted for your shell:`,
    `   herdr-app do 'tc-docs.reply=${all.length > 1 ? "<id>" : all[0].id}${hq ? " from <terminal>" : ""} <your reply>'`,
    ...(all.length > 1 ? [`   The ids: ${all.map(({ id, n }) => `${n} is ${id}`).join(", ")}.`] : []),
    `Where you only changed the doc, say in one line what you changed.${hq ? " The terminal is the one of the session that answers, like t12, so pass this on with the comment." : ""}`,
  ].join("\n");
}
