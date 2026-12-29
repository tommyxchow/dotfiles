// The comments on the parts of a doc: which part each is on after the doc was saved again. Where they're kept and the message they go
// in are shared with the sidebar (doc-comments.js), and comments.js draws them. No drawing here, so Node tests it directly.

import { codeOf, hash, isDraft, pieceLines, plain } from "./shared/markdown.js";
import {
  commentsOn as keptOn,
  isBare,
  isWhole,
  keepComments as keepOn,
  saysOf,
  textOf,
} from "./shared/doc-comments.js";
import { keyNow } from "./shared/doc-answers.js";

const GONE_MS = 86_400_000; // How long one that went after it was removed is remembered, for an Undo.

// ---- which part

// The verdict is a part too. It isn't one of the doc's blocks, so it has the place before them.
export const VERDICT = -1;
// And all of the doc is one, whose comments go after the last block. It never moves or changes.
export const WHOLE = -2;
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
  const lines = text
      .trimEnd()
      .split("\n")
      .map((line) => line.trimEnd()),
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
    ...(isDraft(partAt(doc, index)) && { draft: true }),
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
  const near = (some, score = /** @returns {number} */ (_i) => 0) =>
    some.sort((a, b) => score(b) - score(a) || Math.abs(a - on.index) - Math.abs(b - on.index))[0];
  const fits = (i) =>
    2 * Number(sectionAt(doc, i) === on.section) +
    Number(keyAt(doc, i - 1) === on.above) +
    Number(keyAt(doc, i + 1) === on.below);
  const same = on.twins ? twinAt(doc, on) : near(all(on.key), fits);
  // The same few words in another place can be another part that says them now. It's still this one next to a part it was
  // next to, in its own section while nothing else is right where it was, or anywhere once its old place closed up. While
  // its section is still there, one in another section has to have a real neighbor of it, not a divider or the doc's end,
  // and nothing else where it was.
  const over = (i) => (keyAt(doc, i - 1) !== on.above && i > 1 && isHeading(doc.blocks[i - 1]) ? i - 2 : i - 1); // Past a heading put right above it.
  const by = (i, counts = (_i) => true) =>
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
  const above = near(all(on.above), (i) => Number(home(i + 1))),
    below = near(
      all(on.below).filter((i) => above === undefined || i > above),
      (i) => Number(home(i - 1)),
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
// A page's comments go by where its doc is now. The sidebar can have seen it move, and taken them along, a moment before the page does, and what's
// saved where it was is found by nobody.
const nowAt = (doc) => ({ key: keyNow(doc.key) });
export const commentsOn = (doc) => keptOn(nowAt(doc));
export const keepComments = (doc, change) => keepOn(nowAt(doc), change);
export const without = (list, id) => list.filter((c) => c.id !== id);
// What a comment says that was typed in at two places since it said `was`: `now`, with what the other one put in after that.
export function bothSaid(was, now, other) {
  if (now.trim() === was.trim() || now === other) return other;
  let from = 0,
    to = 0;
  while (from < other.length && was[from] === other[from]) from++;
  while (to < Math.min(was.length, other.length) - from && was.at(-1 - to) === other.at(-1 - to)) to++;
  const more = other.slice(from, other.length - to).trimStart(); // A space at the end stays, for the word that comes after it.
  return more ? `${now.trimEnd()} ${more}` : now;
}
// What's kept of a comment, in its draft or else among the comments, or null.
export function keptText({ id, key }) {
  const { list, drafts } = commentsOn({ key });
  return [...drafts, ...list].find((c) => c.id === id)?.text ?? null;
}
// What a comment says by now, `words` being what's in a box for it, and `had` what that had as it was last kept or taken from there. Another page can
// have put more in it since. One that was emptied has no draft, so what it `saw` among the comments then doesn't count. A box nobody typed in since
// has nothing to say over what's kept. Herdr can stop a save once it's written, so `keeping` is noted before one: { as, words }, what's about to be
// kept, and what of it is this box's.
export function saysNow(box, words, had, isTyped = true) {
  const now = keptText(box);
  if (box.keeping?.as === now) had = box.keeping.words;
  if (now === null || (now === box.saw && !box.kept)) return isTyped ? words : (now ?? words);
  return isTyped ? bothSaid(had, now, words) : now;
}
// What's typed of `comment` where its box isn't there yet, as a draft, which is what a box is too. `had` is what was kept of it before.
// It comes letter by letter, so where another page's words are in it too, all of it since then goes beside those as one (`beside`).
export function keepTyped(comment, words, had) {
  if (comment.isDropped) return;
  const doc = { key: comment.key },
    { drafts } = commentsOn(doc),
    own = drafts.find((c) => c.id === comment.id),
    kept = own?.text ?? null,
    from = comment.beside?.as === kept ? comment.beside : { had, now: kept },
    isBeside = Boolean(own) && kept !== had && comment.keeping?.as !== kept,
    draft = {
      ...(own ?? { id: comment.id, on: comment.on }),
      text: isBeside ? bothSaid(from.had, from.now, words) : saysNow(comment, words, had),
    },
    { quote = own?.quote } = comment;
  if (quote) draft.quote = quote;
  comment.keeping = { as: draft.text, words };
  comment.beside = isBeside ? { ...from, as: draft.text } : null;
  keepComments(doc, {
    drafts: [...without(drafts, comment.id), ...(saysOf(draft) || isBare(draft) ? [draft] : [])],
  });
  Object.assign(comment, {
    kept: commentsOn(doc).drafts.some((d) => d.id === comment.id),
    saw: keptText(comment),
    keeping: null,
  });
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

// The message they go in (doc-comments.js), with each where its part is now.
// A saved comment can be restored by Undo after a save. Only the sender with the
// current doc can say which lines to look at.
function forMessage(doc, on) {
  const place = placeOf(doc, on);
  if (!on.draft) return place;
  let { index } = place;
  if (place.changed) {
    // New paragraphs can separate a reworded draft from its old neighbours.
    // Only number it when exactly one draft remains between them.
    const above = on.above == null ? -1 : keysOf(doc).indexOf(on.above),
      below = on.below == null ? doc.blocks.length : keysOf(doc).lastIndexOf(on.below);
    if ((on.above != null && above < 0) || below <= above) return place;
    const candidates = doc.blocks.slice(above + 1, below);
    const at = candidates.findIndex(isDraft);
    if (at < 0 || at !== candidates.findLastIndex(isDraft)) return place;
    index = above + 1 + at;
  }
  const block = doc.blocks[index];
  if (!block || !isDraft(block)) return place;
  const lines = (partsIn(doc).lines ??= pieceLines({ above: 0, ...doc })),
    start = lines[index] + 1,
    end = start + codeOf(block).code.split("\n").length - 1;
  return {
    ...place,
    index,
    location: `block ${index + 1}, ${start === end ? `line ${start}` : `lines ${start}–${end}`}`,
  };
}
export const commentsText = (doc, list, beside = false, seen = {}, to = null) =>
  textOf(doc, list, { beside, seen, to, place: (on) => forMessage(doc, on) });
// The words of a part on one line, for the card of a comment whose part has changed.
export const saidOf = ({ text }) => plain(text.replace(FENCE_LINES, "").replace(ITEM, "")).replace(/\s+/g, " ").trim();
