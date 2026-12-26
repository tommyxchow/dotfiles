// How a doc shows what it said before. The text is only ever what's true now, and what it was stands in the margin beside it, small and
// crossed out, at the height of the words that took its place, the way a corrected page is read. What was taken out leaves a line of its own
// where it stood. In a pane with no margin the old words are in a tooltip on the new ones. was.js works out what changed, and
// shared/soft-marks.js draws the marks.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { textPx, wordLines } from "./shared/lines.js";
import { TEXT, lookOf } from "./shared/look.js";
import { literal, plain } from "./shared/markdown.js";
import { HANG } from "./shared/page.js";
import { curly } from "./shared/quotes.js";
import { shownLetter } from "./shared/decision.js";
import { tipOn } from "./shared/tip.js";
import { canLay } from "./shared/word-boxes.js";

const NOTE = 13,
  LINE = 18,
  APART = 14, // Between a note and the blue beside it.
  DOT = 8,
  LEAST = 88, // Under this a note is a word or two to a line.
  MOST = 168;
// How wide the notes are in the margin before a text that starts `left` in, or 0 with no room for any.
export const noteRoom = (left) => {
  const room = Math.min(MOST, left - HANG - APART - 8);
  return room >= LEAST ? room : 0;
};

const TIP = 400;
const before = (words) => `Before: ${words.length > TIP ? `${words.slice(0, TIP).trimEnd()}…` : words}`;

// One piece's marks as markdown() and soft-marks.js take them. `wet` is whether they're still to be read.
// `flat` is for a table, whose cells only Herdr can mark, in one color: the strong one while they're to be read.
export function marksIn(t, parts, tinted, wet, flat = false) {
  const { marks } = lookOf(t),
    fill = (look) => (flat && wet && look.strong ? look.strong : look.fill);
  if (!parts)
    return (tinted ?? [])
      .filter(([from, to]) => from < to)
      .map(([from, to]) => [from, to, fill(marks.fresh), { ...marks.fresh, wet }]);
  return parts.map(({ from, to, was, small, row, advice }) => {
    const look = small ? marks.small : marks.fresh;
    return [from, to, fill(look), { ...look, wet, was, small, whole: Boolean(row), advice: advice?.what }];
  });
}
// A tooltip on new words with what they were, where the margin can't say it.
export const saysBefore = (t, id) => (look, i) =>
  look.was ? (el) => el.map(tipOn(t, `${id}-was-${i}`, before(look.was))) : null;

// A line through a sign by itself would hide which one it was.
const struck = (el, words) => el.when(/[\p{L}\p{N}]/u.test(words), (e) => e.line_through());
const crossed = (t, words) => struck(div(), words).whitespace_nowrap().text_color(t.muted).child(words);
const inMargin = (el, room, inset = 0) =>
  el
    .absolute()
    .left(-inset - HANG - APART - room)
    .w(room)
    .text_size(NOTE)
    .line_height(LINE / NOTE);
const labelled = (t, label, wet) =>
  div()
    .font_medium()
    .text_color(wet ? t.unread_words : t.dim)
    .child(label);
// What stands in the margin beside a piece. `rows` are { y, tall, was, label }, from the top, each where its words are, with `was` a list of
// what each of the changes there was. A row takes no more lines than there are before the next one, and the last has `most`, so none runs into
// another, nor into the next piece's. What doesn't fit is in a tooltip.
export function notes(t, id, rows, room, { most = 2, wet = true, inset = 0 } = {}) {
  return rows.map(({ y, tall, was = [], label }, i) => {
    const next = rows[i + 1],
      lines = next ? Math.min(most, Math.max(1, Math.floor((next.y - y) / LINE))) : most,
      // Two that stood apart have a dot between them, or they'd read as one.
      each = was.length > lines ? [was.join(" · ")] : was,
      said = each.flatMap((words, n) => {
        const rows = wordLines(curly(words), NOTE, room - (each.length > 1 ? DOT : 0), Math.floor(lines / each.length));
        return n < each.length - 1 ? [...rows.slice(0, -1), `${rows.at(-1)} ·`] : rows;
      }),
      cut = said.some((line) => /…( ·)?$/.test(line)) || each.length < was.length;
    return inMargin(v_flex(), room, inset)
      .id(`${id}-note-${i}`)
      .top(Math.round(y + (tall - LINE) / 2))
      .items_end()
      .children(label ? [labelled(t, label, wet)] : [])
      .children(said.map((line) => crossed(t, line)))
      .map(tipOn(t, `${id}-note-${i}`, cut ? before(was.join(" · ")) : null));
  });
}
// The notes of a piece from where its marks are, one for each line that has any.
export function notesOf(boxes) {
  const rows = new Map();
  for (const { y, height, first, look } of boxes ?? []) {
    if (!first || !look.was) continue;
    const row = rows.get(y);
    if (row) row.was.push(look.was);
    else rows.set(y, { y, tall: height, was: [look.was] });
  }
  return [...rows.values()].sort((a, b) => a.y - b.y);
}

// ---- what was taken out

// What stood in a piece that can't have it beside its words, as rows for gonePart: a table, since only Herdr knows where a cell is, and with
// no `room` in the margin one written anew, code, and words that a tooltip has no place on.
export function beforeRows(was, i, block, room) {
  const cell = (text, of = "") => ({ kind: "cell", text, of });
  if (block?.kind === "table")
    return (was?.marks[i] ?? []).filter(({ was }) => was).map(({ was, of }) => cell(was, of));
  const whole = was?.whole[i];
  if (room || !block || block.kind === "image") return [];
  if (whole) return [cell(plain(whole))];
  return block.kind === "code" || !canLay(block.text)
    ? (was?.marks[i] ?? []).filter(({ was, advice }) => was && !advice).map(({ was }) => cell(was))
    : [];
}

// The pieces taken out at one place, as rows of { text, more }: a heading speaks for all that stood under it.
export function goneRows(gone) {
  const rows = [];
  for (const { kind, text, of } of gone) {
    if (kind === "cell") {
      rows.push({ label: "Before", of, text });
      continue;
    }
    const heading = kind === "h2" || kind === "h3",
      last = rows.at(-1);
    if (!heading && last?.heading) {
      last.more++;
      continue;
    }
    rows.push({
      heading,
      more: 0,
      text: kind === "code" ? text.split("\n")[1] || text : kind === "image" ? `Picture: ${plain(text)}` : plain(text),
    });
  }
  return rows;
}
const LISTED = 3;
const LABEL = "Taken out",
  ROW_LINE = 21,
  LABELS = 0.4; // The most of the row its label takes.
// They stand in the text's column, since that's where they were, and what they are stands where "New" does: in the margin, or with no `margin`
// at their start. No fill, since blue behind words is for what's there now. `width` is the column.
export function gonePart(t, id, gone, width, wet, margin = 0, inset = 0) {
  const rows = goneRows(gone),
    shown = rows.slice(0, rows.length > LISTED ? LISTED - 1 : LISTED),
    labels = margin
      ? 0
      : 8 + Math.min(width * LABELS, Math.max(...rows.map(({ label = LABEL }) => textPx(label, TEXT)))),
    room = width - labels;
  const named = (i) => rows[i].label ?? LABEL,
    says = (i) => (i && named(i) === named(i - 1) ? "" : named(i)); // Once for all it's true of.
  const row = ({ text, more, of = "" }, i) => {
    const after = more ? `and ${more} more under it` : "",
      beside = (words) => (words ? textPx(words, TEXT) + 8 : 0),
      cut = textPx(text, TEXT) > room - beside(after) - beside(of);
    return h_flex()
      .id(`${id}-gone-${i}`)
      .relative()
      .w_full()
      .gap(8)
      .child(
        margin
          ? inMargin(h_flex(), margin, inset)
              .top((ROW_LINE - LINE) / 2)
              .justify_end()
              .children(says(i) ? [labelled(t, says(i), wet)] : [])
          : div()
              .w(labels - 8)
              .flex_none()
              .truncate()
              .child(labelled(t, says(i), wet)),
      )
      .when(Boolean(of), (e) =>
        e.child(
          div()
            .flex_none()
            .max_w(room / 2)
            .truncate()
            .text_color(t.muted)
            .child(of),
        ),
      )
      .child(
        struck(div(), text)
          .min_w(0)
          .truncate()
          .text_color(lookOf(t).faint ?? t.dim)
          .child(text),
      )
      .when(Boolean(after), (e) => e.child(div().flex_none().text_color(t.dim).child(after)))
      .map(tipOn(t, `${id}-gone-${i}`, cut ? before(text) : null));
  };
  return v_flex()
    .id(`${id}-gone`)
    .w(width)
    .my(8)
    .text_size(TEXT)
    .line_height(ROW_LINE / TEXT)
    .children(shown.map(row))
    .when(rows.length > shown.length, (e) =>
      e.child(
        div()
          .pl(labels)
          .text_color(t.dim)
          .child(`and ${rows.length - shown.length} more`),
      ),
    );
}

// A doc that's mostly new, by its headings, in Markdown: which are new, which are gone and which say what they did, since marks on nearly all
// of it would say nothing. `link(i)` is a link to one. The words are left out where it has no headings.
const NAMED = 5;
export function headsIn(blocks, was, link) {
  const parts = { New: [], "Taken out": [], "Not changed": [] };
  const heads = blocks.flatMap((block, i) => (block.kind === "h2" ? [i] : []));
  for (const [n, i] of heads.entries()) {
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
      const more = names.length - NAMED;
      return `${what}: ${names.slice(0, NAMED).join(", ")}${more > 0 ? ` and ${more} more` : ""}.`;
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
  more: "Added to",
  words: "Reworded",
  small: "Small change",
  moved: "Date moved",
  out: "Taken out",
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
    if (!piece.length) kinds.add(was.whole[i] ? "anew" : "new");
    else if (!parts) kinds.add("out"); // As it was, with something gone beside it.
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
  }
  // Whether a piece's marks are bright.
  wet(pieces, i) {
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
        if (!pieces[i] || !this.wet(pieces, i)) continue;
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
