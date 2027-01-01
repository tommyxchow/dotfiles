// How a doc shows what it said before. A change never alters what a thing is: what was taken out is drawn by the same hand as what's there,
// with its own bullet, number and bold, a step quieter and crossed out, where it stood. Old words stand right before the ones that took their
// place (woven.js), in a narrow pane as in a wide one, and the margin only names what the marks can't say, like "Moved up". was.js works out what
// changed, and shared/soft-marks.js draws the marks.

import { fewOf } from "./shared/format.js";
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { textPx } from "./shared/lines.js";
import { distance, ICON, lookOf, readingLine, typeSize, textStyle } from "./shared/look.js";
import { readingBody, readingSection } from "./shared/reading-font.js";
import { codeOf, FEW_LINES, literal, overSpans, plain } from "./shared/markdown.js";
import { foldArrow } from "./shared/motion.js";
import { HANG, drawPiece, spaceAround } from "./shared/page.js";
import { oldLabel } from "./shared/soft-marks.js";
import { curly } from "./shared/quotes.js";
import { shownLetter } from "./shared/decision.js";
import { tipOn } from "./shared/tip.js";
import { says, shown } from "./shown.js";
import { crossedTable, crossedText, wovenCode, wovenText } from "./woven.js";

const NOTE = typeSize.ui,
  LINE = 18,
  APART = 14, // Between a note and the blue beside it.
  LEAST = 88, // Under this a note is a word or two to a line.
  MOST = 168;
// How wide the notes are in the margin before a text that starts `left` in, or 0 with no room for any.
export const noteRoom = (left) => {
  const room = Math.min(MOST, left - HANG - APART - 8);
  return room >= LEAST ? room : 0;
};

// ---- old words among the new ones

const EMPTY = "#00000000";
const kept = new WeakMap();
// How a changed piece says what it said, worked out once: `woven`, the piece as it's drawn with that in it, or null, and `isOver`, whether it
// stands whole over it, as with one written anew, and with a heading or a picture, which take no other words among their own. A woven one has its
// `block`, the `parts` to mark in it, how a place in its text goes over (`to`, `toEnd`), where the old words are (`olds`) and, in code, which
// lines aren't there any more (`lines`). A choice is drawn in parts of its own, each woven as it's drawn (`wovenWords`).
export function shownAs(was, i, block, isChoice = false) {
  const parts = was?.marks[i];
  if (!parts?.length) return { woven: null, isOver: Boolean(was?.whole[i]?.length) };
  const known = kept.get(parts);
  if (known?.isChoice === isChoice) return known;
  const woven = isChoice ? null : weave(was, i, block, parts),
    says = ({ was, rows, advice }) => Boolean(isChoice ? rows : was) && !advice,
    its = { isChoice, woven, isOver: !woven && Boolean(was.before[i]) && parts.some(says) };
  kept.set(parts, its);
  return its;
}
function weave(was, i, block, parts) {
  const as = (found, left) =>
    found && {
      ...found,
      block: { ...block, text: found.text },
      parts: left.map((part) => ({ ...part, from: found.to(part.from), to: found.toEnd(part.to) })),
    };
  if (block.kind === "table") {
    const found = was.tables[i];
    return found && { ...as(found, []), parts: found.marks };
  }
  if (block.kind === "code") {
    const found = wovenCode(block.text, parts);
    if (!found) return null;
    let at = 0;
    const lines = found.text.split("\n").flatMap((line, n) => {
      const from = at + /^\s*/.exec(line)[0].length;
      at += line.length + 1;
      return found.rows.includes(n) ? [[from, at - 2]] : []; // Without the mark at its end.
    });
    return {
      ...as(
        found,
        parts.filter(({ from, to }) => from < to).map((part) => ({ ...part, was: "" })),
      ),
      lines,
    };
  }
  if (block.kind !== "text") return null;
  return as(wovenText(block.text, parts), unsaid(parts));
}
// The parts as they're marked once what they were is said.
const unsaid = (parts) =>
  parts.flatMap((part) => (part.advice || !part.was ? [part] : part.from < part.to ? [{ ...part, was: "" }] : []));
// The same for some words of a choice, whose `marks` are as marksIn gives them, each at its place in `text`.
export function wovenWords(text, marks) {
  const parts = marks.flatMap(([from, to, , look]) =>
      look?.was && !look.advice ? [{ from, to, was: look.was, old: look.old }] : [],
    ),
    found = parts.length ? wovenText(text, parts) : null;
  if (!found) return { text, marks };
  return {
    text: found.text,
    marks: [
      ...goneMarks(found.olds),
      ...marks
        .filter(([from, to, , look]) => from < to || !look?.was)
        .map(([from, to, ...how]) => [found.to(from), found.toEnd(to), ...how]),
    ],
  };
}

// One piece's marks as markdown() and soft-marks.js take them. `wet` is whether they're still to be read.
// `flat` is for a table, whose cells only Herdr can mark, in one color: the strong one while they're to be read.
export function marksIn(t, parts, tinted, wet, flat = false) {
  const { marks } = lookOf(t),
    fill = (look) => (flat && wet && look.strong ? look.strong : look.fill);
  if (!parts)
    return (tinted ?? [])
      .filter(([from, to]) => from < to)
      .map(([from, to]) => [from, to, fill(marks.fresh), { ...marks.fresh, wet }]);
  return parts
    .filter(({ rows }) => !rows)
    .map(({ from, to, was, small, row, line, link, advice, ticked, shifted, old }) => {
      const look = small || link ? marks.small : marks.fresh, // A link is blue itself.
        its = { ...look, wet, was, old, small, whole: Boolean(row || line), advice: advice?.what };
      if (ticked !== undefined) Object.assign(its, { label: ticked ? "Ticked" : "Unticked", at: aroundBox(its) });
      if (shifted) Object.assign(its, { label: "Moved", at: () => div() });
      return [from, to, fill(look), its];
    });
}
// Behind the box that was ticked, which stands right before the words.
const BOX = { side: 22, before: 24 };
const aroundBox =
  (look) =>
  ({ x, y, height }) =>
    div()
      .absolute()
      .left(x - BOX.before)
      .top(y + Math.round((height - BOX.side) / 2))
      .size(BOX.side)
      .rounded(6)
      .bg(look.wet && look.strong ? look.strong : look.fill);
// The old words among the new ones as marks with no color, so they're found too, and `page` can go over them.
export const goneMarks = (olds = [], quote = null) =>
  olds.map(([from, to]) => [
    from,
    to,
    EMPTY,
    { fill: EMPTY, isGone: true, quoted: quote && quote.start < to && quote.end > from },
  ]);
const VEIL = 0.42;
// What goes over a mark: the page's own color over words that are gone, which quiets them.
export const overMarks =
  (page, veil = VEIL) =>
  (look) =>
    look.isGone ? (el) => el.bg(page).opacity(veil) : null;

// ---- the margin

const inMargin = (el, room, inset = 0) =>
  el
    .absolute()
    .left(-inset - HANG - APART - room)
    .w(room)
    .text_size(NOTE)
    .line_height(LINE / NOTE);
// Blue says something is new, so a label for anything else is gray.
// One that moved has the arrow of where it went.
const ARROWS = { "Moved up": "arrow-up", "Moved down": "arrow-down" };
const labelled = (t, label, wet) => {
  const says = div()
    .map(textStyle.label)
    .text_color(wet && ISNEW.has(label) ? t.unread_words : t.dim)
    .child(label);
  if (!ARROWS[label]) return says;
  return h_flex()
    .gap(distance.near)
    .child(svg(`mods/tc-docs/${ARROWS[label]}.svg`).size(12).flex_none().text_color(t.dim))
    .child(says);
};
const ISNEW = new Set(["New", "New picture", "New caption", "Now", "Ticked"]);
// What stands in the margin beside a piece. `rows` are { y, tall, label, tip }, from the top, each where what it names is.
export function notes(t, id, rows, room, { wet = true, inset = 0 } = {}) {
  let last = -Infinity;
  return rows.map(({ y, tall, label, tip = null }, i) => {
    const top = Math.max(last, Math.round(y + (tall - LINE) / 2));
    last = top + LINE;
    return inMargin(h_flex(), room, inset)
      .id(`${id}-note-${i}`)
      .top(top)
      .justify_end()
      .child(labelled(t, label, wet))
      .map(tipOn(t, `${id}-note-${i}`, tip));
  });
}
// The notes of a piece from where its marks are, one for each line that has any.
export function notesOf(boxes) {
  const rows = new Map();
  for (const { y, height, first, look } of boxes ?? [])
    if (first && look.label && !rows.has(y)) rows.set(y, { y, tall: height, label: look.label });
  return [...rows.values()].sort((a, b) => a.y - b.y);
}
// What the margin calls a piece, or null: where it went, and what it is now with what it was over it.
const WAYS = { up: "Moved up", down: "Moved down", order: "New order", place: "Moved" };
export function labelOf(was, i, block) {
  const moved = was?.moved?.get(i);
  if (moved) return moved.quiet ? null : WAYS[moved.way];
  if (block.kind === "image" && was?.marks[i]?.length) return "New caption";
  if (renamedIn(was, i)) return "Renamed";
  return was?.whole[i]?.length ? "Now" : null;
}
const renamedIn = (was, i) => was?.marks?.[i]?.find(({ renamed }) => renamed !== undefined);
// The same on a line of its own over a piece, where there's no margin: only for one that moved or has another name, since the marks say the rest.
export function movedLine(t, id, was, i, block, column) {
  const label = (was?.moved?.get(i) || renamedIn(was, i)) && labelOf(was, i, block);
  if (!label) return null;
  return h_flex()
    .id(`${id}-moved`)
    .w(column)
    .pt(distance.ends)
    .gap(distance.near)
    .text_size(NOTE)
    .line_height(LINE / NOTE)
    .child(labelled(t, label, false))
    .map(tipOn(t, `${id}-moved`, cameFrom(was, i)));
}
// Where it came from, or what its name was, for a tooltip.
export const cameFrom = (was, i) => {
  const from = was?.moved?.get(i)?.from,
    { renamed } = renamedIn(was, i) ?? {};
  if (renamed) return `It was “${renamed}”`;
  return from ? `It was under “${from}”` : null;
};

// ---- what was taken out

const GONE = 0.62; // How much of the page's own strength it has: 4.5:1 for its words in both looks.
const isHead = ({ kind }) => kind === "h2" || kind === "h3";
const headTall = ({ kind }) => (kind === "h2" ? readingSection().size * readingSection().line : 23);
const crossedAs = new WeakMap();
// crossedLine removes an author's strikes outside code before wrapping each passage. Count only
// those pairs, so a literal `~~` inside the passage never ends it.
const removed = (kind, text) => {
  const hidden = overSpans(text, (code) => " ".repeat(code.length));
  const olds = [...hidden.matchAll(/~~[\s\S]*?~~/g)].map(({ index, 0: all }) => [index + 2, index + all.length - 2]);
  const marks = goneMarks(olds);
  // Herdr draws a list's number before its words. Its own short line belongs to the same passage.
  if (kind === "text") {
    const numbered = shown(text).filter(({ mark, words }) => mark === "1" && words.length);
    for (const { words, number } of numbered) {
      const mark = marks.find(([from, to]) => words[0].from >= from && words[0].from < to);
      if (mark) mark[3].numberWidth = String(number).length * 9 + 4;
    }
  }
  return { kind, text, marks };
};
// The pieces as they were, crossed out.
const struckPieces = (gone) => {
  let its = crossedAs.get(gone);
  if (!its) {
    its = gone.map((piece) =>
      piece.kind === "text"
        ? removed("text", crossedText(piece.text))
        : piece.kind === "table"
          ? removed("table", crossedTable(piece.text))
          : { ...piece },
    );
    crossedAs.set(gone, its);
  }
  return its;
};

// How tall it would be, near enough, in lines of text.
const linesIn = ({ kind, text }, width) => {
  if (kind === "image" || isHead({ kind })) return 1;
  if (kind === "table") return text.split("\n").length;
  if (kind === "code") return text.split("\n").length;
  return shown(text).reduce(
    (sum, { said }) => sum + Math.max(1, Math.ceil(textPx(said, typeSize.body) / Math.max(80, width - 30))),
    0,
  );
};
const FEW = 4; // As many pieces as are read at a glance.
export const isLong = (gone, width) =>
  gone.length > FEW || gone.reduce((sum, piece) => sum + linesIn(piece, width), 0) > FEW_LINES;

// What a folded one says: its heading or its first words, crossed out, and how much more there is.
export function gistOfGone(gone, width = 600) {
  const [first] = gone,
    more = gone.length - 1,
    text =
      first.kind === "code"
        ? (codeOf(first)
            .code.split("\n")
            .find((line) => line.trim())
            ?.trim() ?? "Code")
        : first.kind === "table"
          ? first.text
              .split("\n", 1)[0]
              .replace(/^\s*\||\|\s*$/g, "")
              .split("|")
              .map(says)
              .join(", ")
          : first.kind === "image"
            ? `Picture${plain(first.text) ? `: ${plain(first.text)}` : ""}`
            : isHead(first)
              ? first.text
              : (shown(first.text)[0]?.said ?? "");
  const heads = gone.filter(isHead).length,
    lines = linesIn(first, width) - 1;
  return {
    text,
    more: !more
      ? lines > 0
        ? `and ${lines} more ${lines === 1 ? "line" : "lines"}`
        : ""
      : isHead(first)
        ? heads > 1
          ? `and ${more} more, with ${heads - 1} more ${heads === 2 ? "heading" : "headings"}`
          : `and ${more} more under it`
        : `and ${more} more`,
  };
}

const ROW_LINE = 26;
// The pieces taken out at one place, each as it was, a step quieter and crossed out, where it stood. A long one is folded to a line that says
// how much went, which opens on a press. `label` stands in the margin once, or with no `margin` nowhere, since the line through the words says
// it. `around` are the pieces over and under it now, so a list keeps its spacing. `fold` is { open, press }, and `draws(piece, id, i)` draws one
// where a page's own look doesn't fit.
export function gonePart(t, id, gone, across, more = {}) {
  const {
      wet = true,
      margin = 0,
      inset = 0,
      label = "Taken out",
      around = [],
      fold = null,
      draws = null,
      onSelect = null,
    } = more,
    { column } = across,
    pieces = struckPieces(gone),
    long = Boolean(fold) && isLong(gone, column),
    list = [around[0] ?? { kind: "none", text: "" }, ...pieces, around[1] ?? { kind: "none", text: "" }],
    isImage = !draws && gone[0].kind === "image",
    first = draws ? 3 : isImage ? 0 : spaceAround(list, 1)[0],
    { size, line } = gone[0].kind === "text" ? readingBody() : { size: typeSize.body, line: readingLine },
    tall = draws ? 21 : isImage ? IMAGE_ROW : isHead(gone[0]) ? headTall(gone[0]) : size * line;
  const one = (piece, i) => {
    if (draws) return draws(piece, `${id}-${i}`, i);
    if (piece.kind === "image") return goneImage(t, `${id}-${i}`, piece, column);
    return drawPiece(
      t,
      `${id}-${i}`,
      list,
      i + 1,
      { column, height: across.height ?? 1000 },
      {
        onLink: () => {},
        picture: () => ({}),
        crossed: GONE,
        onSelect: onSelect && ((found, cx) => onSelect(i, found, cx)),
        code: piece.kind === "code" ? { gone: { lines: linesAt(piece.text) } } : null,
        was: Object.assign(() => [], { over: overMarks(t.background, 1 - GONE) }),
        marks: piece.marks,
      },
    );
  };
  const rows = () => [v_flex().id(`${id}-as-it-was`).w_full().children(pieces.map(one))];
  return v_flex()
    .id(`${id}-gone`)
    .relative()
    .w(column)
    .when(Boolean(margin), (e) =>
      e.child(
        inMargin(h_flex(), margin, inset)
          .top(Math.round(long ? 4 + (ROW_LINE - LINE) / 2 : first + (tall - LINE) / 2))
          .justify_end()
          .child(labelled(t, label, wet)),
      ),
    )
    .children(long ? [foldRow(t, id, gone, column, fold)] : [])
    .children(
      long
        ? t.motion?.folded
          ? t.motion.folded(`${id}-fold`, fold.open, rows, 0, { left: HANG, right: HANG, width: column })
          : fold.open
            ? rows()
            : []
        : rows(),
    );
}
function foldRow(t, id, gone, column, { open, press }) {
  const { text, more } = gistOfGone(gone, column),
    look = lookOf(t);
  return div()
    .py(distance.near)
    .child(
      h_flex()
        .id(`${id}-gone-row`)
        .ml(-distance.side)
        .px(distance.side)
        .h(ROW_LINE)
        .w(column + 2 * distance.side)
        .gap(distance.icon)
        .rounded(look.corner)
        .text_size(typeSize.lead)
        .cursor_pointer()
        .hover((e) => e.bg(look.over))
        .accessibility_label(open ? "Hide what was taken out" : "Show what was taken out")
        .on_click((_e, cx) => press(cx))
        .child(foldArrow(t, `${id}-arrow`, open).text_color(t.dim))
        // Open, its first words stand right under it.
        .child(
          (open
            ? div().child("Hide")
            : /[\p{L}\p{N}]/u.test(text)
              ? oldLabel(t, `${id}-summary`, curly(text))
              : div().child(curly(text))
          )
            .min_w(0)
            .truncate()
            .text_color(open ? t.dim : (look.faint ?? t.dim)),
        )
        .when(Boolean(more) && !open, (e) => e.child(div().flex_none().text_color(t.dim).child(more))),
    );
}
const linesAt = (text) => {
  let at = 0;
  return text.split("\n").flatMap((line, i, all) => {
    const from = at + /^\s*/.exec(line)[0].length;
    at += line.length + 1;
    return i && i < all.length - 1 && line.trim() ? [[from, at - 1]] : [];
  });
};
// A picture that went: its icon and what it was called.
const IMAGE_ROW = 34;
const goneImage = (t, id, { text, alt = null }, column) =>
  h_flex()
    .id(id)
    .w(column)
    .h(IMAGE_ROW)
    .gap(distance.next)
    .text_size(typeSize.lead)
    .child(svg("mods/tc-docs/image.svg").size(ICON).flex_none().text_color(t.foreground).opacity(GONE))
    .child(oldLabel(t, `${id}-picture`, curly(alt ?? (plain(text) || "Picture")), GONE).min_w(0));

// A doc that's mostly new, by its headings, in Markdown: which are new, which are gone and which say what they did, since marks on nearly all
// of it would say nothing. `link(i)` is a link to one, and `over` one that isn't drawn. The words are left out where it has no headings.
const NAMED = 5;
export function headsIn(blocks, was, link, over = -1) {
  const parts = { New: [], "Taken out": [], "Not changed": [] };
  const heads = blocks.flatMap((block, i) => (block.kind === "h2" ? [i] : []));
  for (const [n, i] of heads.entries()) {
    if (i === over) continue;
    const end = heads[n + 1] ?? blocks.length,
      its = was.pieces.slice(i, end);
    if (its[0]?.length === 0 && !was.whole[i]) parts.New.push(link(i));
    else if (!its.some(Boolean)) parts["Not changed"].push(link(i));
  }
  for (const gone of was.gone.values())
    for (const { kind, text } of gone) if (kind === "h2") parts["Taken out"].push(`~~${literal(text)}~~`);
  return Object.entries(parts)
    .filter(([, names]) => names.length)
    .map(([what, names]) => {
      const few = fewOf(names, NAMED),
        more = names.length - few.length;
      return `${what}: ${few.join(", ")}${more > 0 ? ` and ${more} more` : ""}.`;
    })
    .join(" ");
}

// The most telling words that changed in a stop, as { was, now }, or null: the first that mean something else and are short enough to
// read at a glance, a number before any other. Advice that moved comes before all of them, as the letters it went from and to, with what
// they're `of`. `blocks` are the doc's.
const GIST = 28;
const adviceOf = ({ at, end }, was) =>
  (was?.marks.slice(at, end + 1) ?? []).flatMap((parts) => parts?.flatMap(({ advice }) => advice ?? []) ?? []);
export function gistOf({ at, end }, blocks, was) {
  let best = null;
  const moved = adviceOf({ at, end }, was),
    letter = (what) => shownLetter(moved.find((advice) => advice.what === what)?.letter ?? "");
  if (moved.length) return { of: "Recommended", was: letter("gone"), now: letter("given") };
  for (let i = at; i <= end; i++)
    for (const part of was?.marks[i] ?? []) {
      const now = plain(blocks[i].text.slice(part.from, part.to));
      if ((part.small && !part.moved) || !part.was || !now || part.was.length > GIST || now.length > GIST) continue;
      const counts = !part.moved && /\d/.test(part.was + now);
      if (!best || (counts && !best.counts)) best = { was: part.was, now, counts };
    }
  return best;
}

// ---- what kind of change a stop is, for the bar that steps through them

const KINDS = {
  new: "New",
  anew: "Rewritten",
  more: "Words added",
  words: "Reworded",
  small: "Small change",
  moved: "Date moved",
  place: "Moved",
  order: "New order",
  out: "Taken out",
  ticked: "Ticked",
  caption: "New caption",
  renamed: "Renamed",
  advice: "New advice",
};
export const MIXED = "Changed";
export const LONGEST = "Small change";
// `was` is whatChanged's, or undefined for a doc whose old words aren't known, where nobody can say whether a piece is new or was reworded.
export function kindOf({ at, end }, pieces, was) {
  if (!was) return MIXED;
  const kinds = new Set();
  for (let i = at; i <= end; i++) {
    const piece = pieces[i],
      parts = was.marks[i];
    if (!piece) continue;
    // Under the last piece is a place of its own.
    if (was.gone.has(i) || (i === pieces.length - 1 && was.gone.has(i + 1))) kinds.add("out");
    const moved = was.moved?.get(i);
    if (moved) kinds.add(moved.way === "order" ? "order" : "place");
    if (!piece.length) kinds.add(was.whole[i] ? "anew" : "new");
    else if (!parts) moved || kinds.add("out"); // As it was, with something gone beside it.
    else if (parts.every(({ caption }) => caption)) kinds.add("caption");
    else if (parts.every(({ renamed }) => renamed !== undefined)) kinds.add("renamed");
    else if (parts.every(({ ticked }) => ticked !== undefined)) kinds.add("ticked");
    else if (parts.every(({ rows }) => rows)) kinds.add("out");
    else if (parts.every(({ small }) => small)) kinds.add(parts.some(({ moved }) => moved) ? "moved" : "small");
    else kinds.add(parts.every(({ was }) => !was) ? "more" : "words");
  }
  if (adviceOf({ at, end }, was).length) return KINDS.advice; // Whatever else changed, it's another decision.
  if (kinds.size > 1) kinds.delete("small");
  return kinds.size === 1 ? KINDS[[...kinds][0]] : MIXED;
}

// ---- what has been on screen

const MOMENT = 2000, // How long a change is on screen before it counts as seen.
  EACH = 400;
export class Seen {
  constructor() {
    this.of = null; // The pieces it goes by, the same list until the doc is saved or read again.
    this.dry = new Set();
    this.lit = new Set(); // The ones you stepped to, which are bright again until they've been on screen a moment.
    this.spent = new Map();
    this.looking = false;
    this.here = null; // The change the bar says you're at, which stays bright until you go on or scroll away.
  }
  // Whether a piece's marks are bright.
  wet(pieces, i) {
    return this.due(pieces, i) || (this.here !== null && i >= this.here.at && i <= this.here.end);
  }
  due(pieces, i) {
    return !this.has(pieces, i) || this.lit.has(i);
  }
  light(pieces, { at, end }) {
    for (let i = at; i <= end; i++)
      if (this.has(pieces, i)) {
        this.lit.add(i);
        this.spent.set(i, 0);
      }
  }
  has(pieces, i) {
    return this.of === pieces && this.dry.has(i);
  }
  // Whether all of a stop has been.
  all(pieces, { at, end }) {
    for (let i = at; i <= end; i++) if (pieces[i] && !this.has(pieces, i)) return false;
    return true;
  }
  // As the page is drawn. `inView()` gives the places of the pieces on screen, or null while nobody's looking, and it's asked again now and
  // then for as long as any is left. The page is drawn again only once some have been there a moment.
  watch(pieces, inView, cx) {
    if (this.of !== pieces) {
      this.of = pieces;
      this.dry = new Set();
      this.lit = new Set();
      this.spent = new Map();
    }
    const left = this.lit.size > 0 || pieces.some((piece, i) => piece && !this.dry.has(i));
    if (this.looking || !cx?.timer?.after || !left) return;
    this.looking = true;
    cx.timer.after(EACH, (cx) => {
      this.looking = false;
      if (this.of !== pieces) return;
      const view = inView();
      if (view === false) return; // The page is gone, or another is up. Its next draw starts this again.
      let dried = false;
      for (const i of view ? this.lit : []) if (!view.includes(i)) dried = this.lit.delete(i);
      for (const i of view ?? []) {
        if (!pieces[i] || !this.due(pieces, i)) continue;
        const spent = (this.spent.get(i) ?? 0) + EACH;
        this.spent.set(i, spent);
        if (spent < MOMENT) continue;
        this.dry.add(i);
        this.lit.delete(i);
        dried = true;
      }
      if (dried) cx.notify();
      else this.watch(pieces, inView, cx);
    });
  }
}
