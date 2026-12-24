// The comments on the parts of a doc: where each one is kept, which part it's on after the doc was saved again,
// and the message they go in. comments.js draws them. No drawing here, so Node tests it directly.

import { whenIn } from "./docs.js";
import { hash, plain } from "./shared/markdown.js";
import { commentItem } from "./shared/comments.js";
import { read, write } from "./shared/one-read.js";

// By doc, in Herdr's shared state, so every page showing the doc has the same ones and they outlast a restart:
// { [doc's key]: { list: [{ id, on, text, sent, to, copied, was }], drafts: [{ id, on, text, quote }], gone: [{ id, text, sent, to, copied }] } }.
// `on` is the part (`anchorOf`), `sent` when it went, `was` when one edited since had gone, and `drafts` is what's in
// each page's open box, with the id of the comment it edits or its own, so two pages never write over each other,
// and with the words it was opened with (`quote`).
// A comment on one spot of a picture or one area of it has that in `on` too, as `spot` (pins.js).
// `gone` are those that went after another page had removed them, whose Undo there has to say so.
export const COMMENTS = "tc.docs.comments";
const GONE_MS = 86_400_000; // How long one that went after it was removed is remembered, for an Undo.
const NONE = { list: [], drafts: [], gone: [] };
export const commentsOn = (doc) => ({ ...NONE, ...read(COMMENTS)?.[doc.key] });
export function keepComments(doc, change) {
  const { [doc.key]: _was, ...others } = read(COMMENTS) ?? {},
    now = { ...commentsOn(doc), ...change };
  write(COMMENTS, now.list.length || now.drafts.length || now.gone.length ? { ...others, [doc.key]: now } : others);
}

// ---- which part

// The verdict is a part too. It isn't one of the doc's blocks, so it has the place before them.
export const VERDICT = -1;
// And all of the doc is one, whose comments go after the last block. It never moves or changes.
export const WHOLE = -2;
const isWhole = (on) => on.kind === "doc";
const partAt = (doc, index) =>
  index === VERDICT ? doc.verdict && { kind: "verdict", text: doc.verdict.text } : doc.blocks[index];
const wordsOf = (block) =>
  (block.kind === "front" ? block.rows.map((row) => row.join(": ")).join("\n") : (block.text ?? "")).trim();
const isHeading = ({ kind }) => kind === "h2" || kind === "h3";
// What a part says, however it's written: a wrapped line, a list's new number and a heading a level down are the same part.
const ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/,
  FENCE_LINES = /^\s*(?:`{3,}|~{3,}).*$/gm;
const sameAs = (block) =>
  `${isHeading(block) ? "h" : block.kind}${hash(wordsOf(block).replace(ITEM, "").replace(/\s+/g, " "))}`;
// Code says something else once a line is in another block, so its lines and their indents count too, but not an indent
// they all share, as in a list. It's kept beside the key, which still finds the part.
const exactly = ({ kind, text }) => {
  if (kind !== "code") return undefined;
  const lines = text.split("\n").map((line) => line.trimEnd()),
    shared = Math.min(...lines.filter(Boolean).map((line) => /^\s*/.exec(line)[0].length));
  return hash(lines.map((line) => line.slice(shared)).join("\n"));
};
const partsOf = new WeakMap(); // It's asked on every draw.
// Each part's key, the parts under each key, and the big heading each part is under.
function partsIn(doc) {
  if (!partsOf.has(doc)) {
    const keys = doc.blocks.map(sameAs),
      under = new Map(),
      tops = [];
    let top = null;
    keys.forEach((key, i) => {
      if (under.has(key)) under.get(key).push(i);
      else under.set(key, [i]);
      if (doc.blocks[i].kind === "h2") {
        tops.push(null);
        top = doc.blocks[i].text;
      } else tops.push(top);
    });
    partsOf.set(doc, { keys, under, tops });
  }
  return partsOf.get(doc);
}
const keysOf = (doc) => partsIn(doc).keys,
  withKey = (doc, key) => [...(partsIn(doc).under.get(key) ?? [])],
  topAt = (doc, index) => partsIn(doc).tops[index] ?? null;
const keyAt = (doc, index) =>
  index === VERDICT ? partAt(doc, index) && sameAs(partAt(doc, index)) : (keysOf(doc)[index] ?? null);
function sectionAt(doc, index) {
  const { kind } = doc.blocks[index] ?? {};
  if (kind === "h2") return null; // Nothing is over it.
  if (index >= doc.tldr?.at && index < doc.tldr.to) return "TL;DR";
  return (
    doc.blocks
      .slice(0, Math.max(0, index))
      .findLast((block) => (kind === "h3" ? block.kind === "h2" : isHeading(block)))?.text ?? null
  );
}

const RULE = /^\s*(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/; // A divider, which many parts can be beside.
const LONG = 60; // Words enough that no other part is likely to say the same.
const QUOTE = 400; // How much of a part is kept, which is plenty to find it by. Every mod reads the shared state.
export function anchorOf(doc, index) {
  if (index === WHOLE) return { kind: "doc", key: "doc", text: "", index };
  const block = partAt(doc, index),
    text = wordsOf(block);
  const exact = exactly(block);
  return {
    kind: block.kind,
    ...(exact && { exact }),
    item: block.kind === "text" && ITEM.test(text),
    key: keyAt(doc, index),
    text: text.length > QUOTE ? `${text.slice(0, QUOTE).trimEnd()}…` : text,
    ...around(doc, index),
  };
}
// When others say the same, `twins` is which one it is: "1/3" for the second of three, in the doc, under its big heading
// `top`, and in its own section, and `alone` when no other has the same parts around it.
function around(doc, index) {
  const above = keyAt(doc, index - 1),
    below = keyAt(doc, index + 1),
    same = index === VERDICT ? [] : withKey(doc, keyAt(doc, index)),
    top = topAt(doc, index);
  const nth = (some) => `${some.indexOf(index)}/${some.length}`,
    alone = same.every((i) => i === index || keyAt(doc, i - 1) !== above || keyAt(doc, i + 1) !== below);
  return {
    index,
    section: sectionAt(doc, index),
    top,
    above,
    below,
    twins:
      same.length > 1
        ? [
            nth(same),
            nth(same.filter((i) => topAt(doc, i) === top)),
            nth(same.filter((i) => topAt(doc, i) === top && sectionAt(doc, i) === sectionAt(doc, index))),
            alone ? "alone" : "",
            top ?? "",
          ].join("|")
        : null,
  };
}
// Which of those that say the same now is the one `twins` was: the one with the same parts around it, if only one ever had
// them, or the one that comes at the same turn while as many still do. Words can pass from one part to the next, as a
// status does, so its turn counts only with something else that's the same. Otherwise it may be another.
function twinAt(doc, { key, section, above, below, twins }) {
  const [inDoc, underTop, inSection, alone, ...rest] = twins.split("|"),
    top = rest.join("|"),
    same = withKey(doc, key),
    under = same.filter((i) => (topAt(doc, i) ?? "") === top);
  const has = (text, over) =>
    doc.blocks.some(
      (b, i) => isHeading(b) && b.text === text && (over === undefined || (topAt(doc, i) ?? "") === over),
    );
  const topHere = !top || has(top),
    secHere = topHere && (section === null || section === "TL;DR" || section === top || has(section, top));
  const [some, was] = secHere
      ? [under.filter((i) => sectionAt(doc, i) === section), inSection]
      : topHere
        ? [under, underTop]
        : [same, inDoc],
    [nth, of] = was.split("/").map(Number);
  const like = alone ? some.filter((i) => keyAt(doc, i - 1) === above && keyAt(doc, i + 1) === below) : [];
  if (like.length === 1) return like[0];
  const i = some.length === of ? some[nth] : undefined;
  return i !== undefined &&
    (!alone || (secHere && of === 1) || keyAt(doc, i - 1) === above || keyAt(doc, i + 1) === below)
    ? i
    : undefined;
}

// Where a comment's part is now, as { index, changed }. Of several that say the same now, the one with the same section
// and neighbours, and one that had others like it is told apart by `twins`. When it isn't there, it was reworded or taken
// out, so the comment goes where it was: between the parts that were around it, or under its section's heading, or as far
// down as it was.
const places = new WeakMap(); // Every comment is placed on every draw.
export function placeOf(doc, on) {
  if (isWhole(on)) return { index: WHOLE, changed: false };
  if (!places.has(doc)) places.set(doc, new Map());
  const known = places.get(doc),
    id = [on.key, on.index, on.section, on.top, on.above, on.below, on.twins, on.exact].join("|");
  if (!known.has(id)) known.set(id, find(doc, on));
  return known.get(id);
}
function find(doc, on) {
  const { index, changed: moved } = seek(doc, on),
    { tldr } = doc,
    changed = moved || Boolean(on.exact && on.exact !== exactly(partAt(doc, index)));
  // The card at the top leaves out a label with its words under it, so nothing can show there.
  return {
    index:
      index === tldr?.at && tldr.to > index + 1 && !doc.blocks[index].text.slice(tldr.skip).trim() ? index + 1 : index,
    changed,
  };
}
function seek(doc, on) {
  if (on.kind === "verdict" && doc.verdict) return { index: VERDICT, changed: on.key !== keyAt(doc, VERDICT) };
  const keys = keysOf(doc),
    all = (key) => withKey(doc, key);
  if (!keys.length && doc.verdict) return { index: VERDICT, changed: true };
  const near = (some, score = () => 0) =>
    some.sort((a, b) => score(b) - score(a) || Math.abs(a - on.index) - Math.abs(b - on.index))[0];
  const fits = (i) =>
    2 * (sectionAt(doc, i) === on.section) + (keyAt(doc, i - 1) === on.above) + (keyAt(doc, i + 1) === on.below);
  const same = on.twins ? twinAt(doc, on) : near(all(on.key), fits);
  // The same few words in another place can be another part that says them now. It's still this one next to a part it was
  // next to, in its own section while nothing else is right where it was, or anywhere once its old place closed up. While
  // its section is still there, one in another section has to have a real neighbor of it, not a divider or the doc's end,
  // and nothing else where it was.
  const over = (i) => (keyAt(doc, i - 1) !== on.above && i > 1 && isHeading(doc.blocks[i - 1]) ? i - 2 : i - 1); // Past a heading put right above it.
  const by = (i, counts = () => true) =>
      (keyAt(doc, over(i)) === on.above && counts(over(i))) || (keyAt(doc, i + 1) === on.below && counts(i + 1)),
    closed = () => keys.some((key, i) => key === on.above && keyAt(doc, i + 1) === on.below);
  const real = (i) => keyAt(doc, i) !== null && !RULE.test(doc.blocks[i]?.text ?? ""),
    home = (i) => sectionAt(doc, i) === on.section && (on.top === undefined || topAt(doc, i) === on.top);
  const left = [on.section, on.top].some(
    (words) => words && words !== "TL;DR" && !doc.blocks.some((block) => isHeading(block) && block.text === words),
  );
  const replaced = () =>
    keys.some(
      (key, i) =>
        key !== on.key && (left || home(i)) && keyAt(doc, i - 1) === on.above && keyAt(doc, i + 1) === on.below,
    );
  const stays = (i) => (left || home(i) ? by(i) : by(i, real) && !replaced()) || (home(i) && !replaced());
  if (same !== undefined && (on.text.length >= LONG || closed() || stays(same))) return { index: same, changed: false };
  const above = near(all(on.above), (i) => home(i + 1)),
    below = near(
      all(on.below).filter((i) => above === undefined || i > above),
      (i) => home(i - 1),
    );
  if (above !== undefined)
    return { index: Math.min(above + 1 === below ? above : above + 1, keys.length - 1), changed: true };
  if (below !== undefined) return { index: Math.max(0, below - 1), changed: true };
  const heading = doc.blocks.findIndex((block) => isHeading(block) && block.text === on.section);
  return { index: heading >= 0 ? heading : Math.max(0, Math.min(on.index, keys.length - 1)), changed: true };
}

// The same comment with what's around its part now, while the part is still there, so one reworded in a later save
// is found by neighbours that aren't old themselves.
export function followed(doc, comment) {
  if (isWhole(comment.on)) return comment;
  const { index, changed } = placeOf(doc, comment.on),
    now = changed || keyAt(doc, index) !== comment.on.key ? null : around(doc, index);
  return now && Object.entries(now).some(([name, value]) => comment.on[name] !== value)
    ? { ...comment, on: { ...comment.on, ...now } }
    : comment;
}
export function followParts(doc) {
  const { list, drafts, gone } = commentsOn(doc),
    recent = gone.filter((one) => Date.now() - one.sent < GONE_MS),
    move = (comment) => followed(doc, comment);
  const next = list.map(move),
    open = drafts.map(move);
  if (recent.length < gone.length || [...next, ...open].some((comment, i) => comment !== [...list, ...drafts][i]))
    keepComments(doc, { list: next, drafts: open, gone: recent });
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
function areaLines({ area, shape, ink, of }, { panels = [], marks = [], mark, closeUp, crop, size } = {}) {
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
function spotLines({ text, spot }, { file, panel, mark, changed, closeUp, ...seen } = {}) {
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
// Every comment not sent yet in the order of the doc, each with enough of its part to find it. `beside` is set when answers go in the same
// message, whose words name the doc, so nothing here can be taken for one of them.
export function commentsText(doc, list, beside = false, seen = {}) {
  const inOrder = list
    .map((comment) => ({ ...comment, ...placeOf(doc, comment.on) }))
    .sort((a, b) => isWhole(a.on) - isWhole(b.on) || a.index - b.index);
  const items = inOrder.map(({ id, on, text, was, changed }, i) => {
    const place = on.section ? `in "${on.section}"` : null;
    const head = [
      `Comment ${i + 1}${was ? `, sent before (${whenIn(was)}) and edited since` : ""}: on ${on.spot?.ink ? "what I marked by hand on the" : on.spot ? `one ${on.spot.area ? "area" : "spot"} of the` : "the"} ${nameOf(on)}`,
      on.kind === "verdict" ? null : place,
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
      ? `Apart from those answers, my comments on parts of that doc (${doc.path}):`
      : `My comments on "${doc.title}", from Docs (${doc.path}):`,
    ...items,
  ].join("\n\n");
}
// The words of a part on one line, for the card of a comment whose part has changed.
export const saidOf = ({ text }) => plain(text.replace(FENCE_LINES, "").replace(ITEM, "")).replace(/\s+/g, " ").trim();
