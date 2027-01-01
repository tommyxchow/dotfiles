// Draws a Markdown file as a page, in Docs' look, for every mod that shows one. markdown.js turns
// the text into pieces; each is drawn on its own, as a direct child of one scroll area, since
// Herdr's markdown text can't draw images or jump to a heading.

import { div, image, PathBuilder } from "gpui-kit";
import { h_flex, v_flex, TextView } from "gpui-base";
import { BAR_ROOM, withBar } from "./scroll-bar.js";
import { checking, settings, theme, window as app } from "herdr";
import {
  listOf,
  columnsOf,
  headless,
  literal,
  cells,
  codeOf,
  plain,
  wordsOf,
  FILLER,
  isDraft,
  isSource,
  draftBlocks,
  drawnTable,
  FEW_LINES,
} from "./markdown.js";
import { shortButton, textButton, toggleButton, switcher, switchPx } from "./buttons.js";
import { forTheme } from "./doc-images.js";
import { unreadDot } from "./news-dot.js";
import { CodeColors, drawColors, wrapped } from "./code-colors.js";
import { codeBeside, codeFont, codeWords, codeWordsPx } from "./code-font.js";
import { drawnPx, folderIn, forFont, textPx } from "./lines.js";
import { readingBody, readingSection, readingSerif as picked, titleSize } from "./reading-font.js";
import { uiFont } from "./interface-font.js";
import { forHerdr } from "./dollars.js";
import { END_MOST, hearsPlainly, pretty } from "./pretty.js";
import { curly, curlyHeading, exactly, heldWords, neat } from "./quotes.js";
import { facesOf } from "./serifs.js";
import { deadLines } from "./dead-links.js";
import { linkTips } from "./link-spots.js";
import { asSquares, codeMarks, codeStrikes, readIn, readThrough, softMarks, withoutStrikes } from "./soft-marks.js";
import { lit, checkOver, isStill, loadedIn } from "./motion.js";
import {
  TEXT,
  ROW,
  ICON,
  FLOAT_PAD,
  lookOf,
  seenOver,
  typeSize,
  textStyle,
  readingLine,
  subheadingLine,
  tallAt,
  LINE_HIGH,
  LINE_TALL,
  distance,
} from "./look.js";
import { playsBig } from "./saved-picture.js";
import { OVER, PULSE } from "./skeleton.js";
import { partOf } from "./stalls.js";
import { tipOn, tipRoom } from "./tip.js";
import { hushed, scrolling, scrolls } from "./quiet.js";

// Where a full line of docs holds about 81 characters in Allo and 80 in Literata. 45 to 75 is the usual
// advice for reading at length (Bringhurst), and 80 the most (WCAG 1.4.8), but docs are mostly short
// bullets to skim, and 560, at 71, felt narrow (question 264, December 2026). Text is 16 or 17 to
// read, 14 in tables, 18 and 22 in headings, and 30 in a title, 24 in a narrow pane.
export const TEXT_WIDTH = 640;
export { titleSize };

// The font a page's running text is set in: its title, headings, paragraphs and lists. The rest of it, like tables,
// captions and buttons, is in the interface font. A new reader starts in the Settings default (Literata).
// The old "figtree" pick and an empty serif list use Sans.
const faceFor = (part) => {
  const face = picked();
  return face ? facesOf(face, app()?.platform === "windows")[part] : uiFont();
};
export const pageFont = () => faceFor("text");
export const reading = (el) => el.font_family(pageFont());
readIn(reading);
export const headed = (el) => el.font_family(faceFor("headings"));
// A section's heading. In a serif it's larger than a small one and not bold, so the page has fewer dark spots.
export const sectioned = (el) =>
  picked() ? el.font_family(faceFor("section")).map(textStyle.serifSection) : headed(el).map(textStyle.section);
const smallHeading = (el) => headed(el).map(textStyle.section);
// Smaller than any page's own title, one keeps the weight of a small heading.
export const titled = (size) => (size > typeSize.shortTitle ? (el) => el.font_family(faceFor("title")) : headed);
// A table column on average narrower than LEAST breaks ten-letter words, so the table takes FAIR
// for each, what six get beside a session on half of the 4K screen, and scrolls sideways.
const COLUMN_LEAST = 90,
  COLUMN_FAIR = 120;
// The most one column asks for, about 60 letters of a table's text, where a sentence in it reads in
// two or three lines, and what Herdr puts on a cell's sides. `code` in a cell runs wider than textPx says.
const CELL_MOST = 420,
  CELL_SIDES = 20,
  CELL_ROOM = 1.1;
// A picture over this many pixels wide goes past the text's edge by itself. The text's column would
// draw it at under half its size, where 16px words in it are under 8. In the plans folder that's
// the comparison sheets and whole-window shots, from 1868 up; the rest, up to 1200, read well inside it.
const WIDE_IMAGE = 1200;
const SMALL_IMAGE = 200; // A badge or an icon, which a line under it would only crowd.
export const AROUND_IMAGE = 150; // What a wide picture leaves of the page's height: the toolbar, the answers bar and some air.

// Herdr draws a table and a code block with square corners and has no setting for it, so each
// corner is painted over with the page's color and a rounded edge goes on top, in place of the square
// one, which is cut off: Herdr's border color is see-through, so a line over another is stronger
// than the corners. The edge is drawn twice to stand out. Herdr's `window` shadows the global one.
const corner = (x, y) =>
  PathBuilder.fill()
    .move_to(x, y)
    .line_to(x ? 0 : "100%", y)
    .curve_to(x, y ? 0 : "100%", x, y)
    .close()
    .build();
/** @type {["top" | "bottom", "left" | "right", import("gpui-kit").Path][]} */
const CORNERS = [
  ["top", "left", corner(0, 0)],
  ["top", "right", corner("100%", 0)],
  ["bottom", "right", corner("100%", "100%")],
  ["bottom", "left", corner(0, "100%")],
];
const edges = (t) =>
  [0, 1].map(() =>
    div().absolute().top(0).left(0).size_full().rounded(lookOf(t).box).border_1().border_color(t.border),
  );
// The edge over a picture that fills its box, in the color a box on its own page has.
export const boxEdge = (t) =>
  div()
    .absolute()
    .inset_0()
    .size_full()
    .rounded(lookOf(t).box)
    .border_1()
    .border_color(lookOf(t).line ?? t.border);
// The page's color over the four corners of something square, for what's drawn in a box that only cuts straight. `page` is what it's on.
export const cornersOver = (t, page = t.background) =>
  CORNERS.map(([y, x, shape]) =>
    div().absolute()[y](0)[x](0).size(lookOf(t).box).child(globalThis.window.paint_path(shape, page).size_full()),
  );
// It hides what is behind it, since a wide one can pass over the contents list as that fades.
// `cut` is how much of its top goes, its own edge and all, and `page` the color it's on.
const rounded = (t, child, cut = 1, page = t.background) =>
  div()
    .relative()
    .rounded(lookOf(t).box)
    .bg(page)
    .child(div().overflow_hidden().child(div().m(-1).mt(-cut).child(child)))
    .children(cornersOver(t, page))
    .children(edges(t));

// Herdr draws a table's header even when it's blank, as an empty gray strip, so a table with nothing in it is
// drawn without: what's cut is as tall as a table that is only such a header, edges and all. One of those is drawn
// out of sight to say how tall, so it stays right when Herdr's own space around a cell changes.
let blankHead = 16; // What it measures today, for the first frame.
export const blankHeadPx = () => blankHead;
const table = (t, id, block, child, page) =>
  !headless(block)
    ? rounded(t, child, 1, page)
    : rounded(t, child, blankHead, page).child(
        div()
          .id(`head-${id}`)
          .absolute()
          .top(0)
          .left(0)
          .opacity(0)
          .on_size_change(({ height }, cx) => {
            const tall = height / (settings().zoom ?? 1);
            if (Math.abs(tall - blankHead) > 0.01) {
              blankHead = tall;
              cx.notify();
            }
          })
          .child(TextView.markdown(`${id}-head`, "| |\n|-|")),
      );

// What a picture that isn't there says, on the page and enlarged.
export const noPicture = (alt, src) => `Couldn't show the image ${alt ? `“${alt}”` : src}.`;

// The place of a picture that isn't there yet: nothing for a moment, then a light block that gives way as the picture `came`. One whose size isn't
// known yet, which is for as long as its file takes to read, gets the shape of a window.
const WINDOWED = 9 / 16;
export const pictureBlock = (t, id, wide, high, shows) =>
  div()
    .id(`waits-${id}`)
    .w(wide)
    .h(high)
    .flex_none()
    .opacity(shows ? 1 : 0)
    .transition("opacity", OVER)
    .child(
      div()
        .id(`waits-${id}-pulse`)
        .size_full()
        // Lighter than a bar, since it's many times as large.
        .child(div().size_full().rounded(lookOf(t).corner).bg(t.selected).opacity(0.6))
        .when(shows && !isStill(), (e) => e.loop("opacity", PULSE)),
    );

// An image no wider than `width`, its height set from the file where that could be read.
const drawn = (path, size, width) => {
  if (!size) return image(path).max_w(width);
  const w = Math.min(size.width, width);
  return image(path)
    .w(w)
    .h(Math.round((w * size.height) / size.width));
};

// The size a picture has inside a box, all of it, and never larger than it is.
export const within = (size, wide, high) => {
  const scale = Math.min(1, wide / size.width, high / size.height);
  return { wide: Math.round(size.width * scale), high: Math.round(size.height * scale) };
};

// The first and the last of the pictures a piece is among: a group's, or only its own.
const among = (blocks, index) => {
  const first = Math.max(0, index - (blocks[index].nth ?? 0));
  let last = index;
  while (blocks[last + 1]?.nth > 0) last++;
  return [first, last];
};
// What its line takes of that: no wider than the page's text, or a press beside it would be on it.
export const sourceIn = ({ wide, out }, column) => ({ wide: Math.min(wide, column), out, full: 0 });
const sourceBox = (blocks, index, picture, across) => {
  const [first] = among(blocks, index - 1);
  let size = null;
  for (let i = first; i < index; i++) {
    const its = picture(blocks[i])?.size;
    if (its && !(size?.width >= its.width)) size = its;
  }
  return imageBox(size, across);
};

// How wide an image's box is, and how far it starts before the text. A wide one goes up to its real
// size, and as far as all of it still fits in the pane, or up to `least` where the page has that.
// It's centered on the text, and moves off that only as far as the pane's edge makes it. One with only a little more
// room stays as wide as the text, since edges that nearly line up look like a slip. In a doc to look at, where `least` is given,
// each that's wider than the text goes up to its own size instead, since its words get soft and small in anything less.
const WIDER_LEAST = 48;
export function imageBox(size, across) {
  const { column, reach = 0, past = 0, height, least = 0 } = across;
  if (!size || size.width <= (least ? column : WIDE_IMAGE)) return { wide: column, out: 0 };
  const fits = Math.max(least, Math.floor(((height - AROUND_IMAGE) * size.width) / size.height));
  const wide = Math.min(reach + column + past, size.width + 2, fits);
  return centered(!least && wide < column + WIDER_LEAST ? column : wide, across);
}
const centered = (wide, { column, reach = 0, past = 0 }) => ({
  wide,
  out: Math.min(reach, Math.max(wide - column - past, Math.round((wide - column) / 2))),
});

// The same for a table, which has one of two steady widths, so one after another ends at the same edge: the text's column, or STEADY where
// its words need more. A cell or two can wrap for that, so what they'd take on one line can be WRAPS times as much. Only one that needs more than
// both goes on past them, as far on both sides where there's room on both or else to the right, and off that only where its columns would get
// too narrow. Code stays in the text's column, where it scrolls or wraps. `full` is how wide a table is that no room is enough for: it scrolls
// sideways, from edge to edge of the pane.
export const STEADY = 880;
const WRAPS = 1.7;
const tableWidths = forFont(() => new WeakMap()); // Measure only the longest cell of each column.
const longestOf = (column) => {
  let [most] = column,
    long = cells(most);
  for (const cell of column) {
    const its = cells(cell);
    if (its > long) [most, long] = [cell, its];
  }
  return most;
};
const tableWants = (block) => {
  const wanted = tableWidths();
  if (!wanted.has(block))
    wanted.set(
      block,
      Math.ceil(
        columnsOf(block).reduce(
          (sum, column) => sum + Math.min(CELL_MOST, textPx(longestOf(column), typeSize.lead) * CELL_ROOM) + CELL_SIDES,
          0,
        ),
      ),
    );
  return wanted.get(block);
};
export function blockBox(block, across) {
  const { column, reach = 0, past = 0 } = across,
    even = column + (reach ? 2 * Math.min(reach, past) : past);
  const wants = block.kind === "table" ? tableWants(block) : 0;
  const columns = columnsOf(block).length,
    squeezed = (room) => columns > 0 && wants > room && room / columns < COLUMN_LEAST;
  const room = squeezed(even) ? reach + column + past : even,
    full = squeezed(room) ? columns * COLUMN_FAIR : 0;
  const steady = [column, ...(even >= column + WIDER_LEAST ? [Math.max(column, Math.min(even, STEADY))] : [])].find(
    (wide) => wants <= wide * WRAPS && !squeezed(wide),
  );
  return { ...centered(steady ?? Math.max(column, Math.min(room, wants)), across), full };
}

// What a picture shows, from its alt text, for a line under it. None for one that only says its heading
// or its file's name again, or for a small one like a badge.
export function captionOf(blocks, index, size) {
  if (size?.width <= SMALL_IMAGE) return null; // An SVG's size isn't known.
  if (!captions.has(blocks)) captions.set(blocks, new Map());
  const its = captions.get(blocks);
  if (!its.has(index)) its.set(index, captionIn(blocks, index));
  return its.get(index);
}
// Kept, since each draw asks for every picture of a group on the page, and one goes through all of the doc above it.
const captions = new WeakMap();
function captionIn(blocks, index) {
  const { alt, src } = blocks[index],
    said = plain(alt ?? "");
  if (!said) return null;
  const heading = blocks.slice(0, index).findLast((b) => b.kind === "h2" || b.kind === "h3");
  const known = new Set([...FILLER, ...wordsOf(heading?.text ?? ""), ...wordsOf(src.split(/[\\/]/).at(-1))]);
  return wordsOf(said).every((word) => known.has(word)) ? null : said;
}

// Text and tables from every reader go through here, after any changes for display. `marks` are [from, to, color]
// in `words`, and `onSelect` hears its range in them too.
export function markdown(id, words, marks = [], onSelect = null, clear = null) {
  const drawn = forHerdr(clear ? clear.text : words),
    to = clear ? (at) => drawn.to(clear.to(at)) : drawn.to,
    from = clear ? (at) => clear.from(drawn.from(at)) : drawn.from;
  return marks
    .reduce(
      (el, [start, end, color]) => el.highlight_range(to(start), to(end), color),
      TextView.markdown(id, drawn.text),
    )
    .when(Boolean(onSelect), (e) =>
      e.on_selection_change((found, cx) =>
        onSelect(
          found?.range
            ? {
                ...found,
                text: drawn.selected?.(found) ?? found.text,
                range: { start: from(found.range.start), end: from(found.range.end) },
              }
            : found,
          cx,
        ),
      ),
    );
}

// Herdr gives us the size of the table but no cell bounds. Estimate just the pointer targets from
// the same column widths as tableWants. The actual highlights and wrapping are always Herdr's.
const lastCell = new WeakMap();
function cellZones(block, old, room) {
  const width = (s) => drawnPx(s.replace(/~~|\u2060/g, ""), typeSize.lead),
    columns = columnsOf(block),
    wants = columns.map(
      (col) =>
        CELL_SIDES +
        Math.min(
          CELL_MOST,
          col.reduce((w, s) => Math.max(w, width(s)), 0),
        ),
    ),
    sum = wants.reduce((a, b) => a + b, 0),
    widths = wants.map((w) => (w * room) / sum),
    heights = columns[0].map((_, row) => {
      const lines = columns.reduce(
        (n, col, i) => Math.max(n, Math.ceil(width(col[row]) / Math.max(1, widths[i] - CELL_SIDES))),
        1,
      );
      return 14 + 22 * lines;
    }),
    total = heights.reduce((a, b) => a + b, 0),
    rows = block.text.split("\n"),
    align = rows[1]
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|");
  let row = 0,
    start = 0,
    top = 0;
  return old.map(([from, to]) => {
    while (row < rows.length - 1 && start + rows[row].length < from) {
      start += rows[row].length + 1;
      if (row !== 1) top += heights[row ? row - 1 : 0];
      row++;
    }
    const before = block.text.slice(start, from).trimStart().replace(/^\|/, ""),
      col = Math.min(widths.length - 1, before.split(/(?<!\\)\|/).length - 1),
      n = row ? row - 1 : 0,
      left = widths.slice(0, col).reduce((a, b) => a + b, 0),
      cell = width(columns[col][n]),
      shift = /:\s*$/.test(align[col])
        ? Math.max(0, widths[col] - CELL_SIDES - cell) / (/^\s*:/.test(align[col]) ? 2 : 1)
        : 0,
      wide = width(plain(block.text.slice(from, to))) + CELL_SIDES;
    return div()
      .absolute()
      .left(left + shift)
      .w(Math.min(wide, widths[col] - shift))
      .top(`${(100 * top) / total}%`)
      .h(`${(100 * heights[n]) / total}%`);
  });
}
function oldBlock(t, id, words, marks, onSelect, onLink, old, strength = 1, block = null, room = 0) {
  const rest = marks.filter(([, , , look]) => !look?.isGone);
  const show = (ranges) => {
    const red = ranges.map(([from, to]) => [from, to, lookOf(t).marks.lines["-"].over]);
    return markdown(id, words, [...red, ...rest], onSelect, withoutStrikes(words, ranges))
      .selectable(true)
      .on_link_click(onLink);
  };
  // Leave the selectable source alone as the pointer leaves, including during the return fade.
  const cell = (index) => {
    if (index >= 0) lastCell.set(block, index);
    return show([old[lastCell.get(block)] ?? old[0]]);
  };
  return readThrough(
    t,
    id,
    markdown(`${id}-before`, words, rest)
      .selectable(false)
      .on_link_click(() => {}),
    block ? cell : show(old),
    strength,
    block && cellZones(block, old, room),
    old.findIndex(([, , , look]) => look?.quoted),
  );
}

// A press that began on the words under a picture selects them, wherever it's let go, and never enlarges the picture. The words hear it
// first, and then the box around both, whose click comes later.
const onWords = { now: false, began: false };
const asWords = (el) =>
  el.on_mouse_down("left", () => {
    onWords.now = true;
  });
const fromPicture = () => {
  onWords.began = onWords.now;
  onWords.now = false;
};

// Plain words that can be selected, copied and swept over along with the text around them, as Markdown can.
// Herdr draws them in the page's text color, whatever is set around them, so another one is given here.
// `onSelect(selection, cx)` hears what's selected in them, as it does for drawPiece. `drawn` is for a place that holds less of its end together.
export const copyable = (id, text, color = null, onSelect = null, drawn = pretty(text)) =>
  TextView.markdown(id, literal(drawn))
    .selectable(true)
    .when(Boolean(color), (e) => e.text_color(color))
    .when(Boolean(onSelect), (e) => e.on_selection_change(hearsPlainly(onSelect, text, drawn, literal(drawn))));
// A title or heading, with find's matches marked.
export const markedWords = (id, text, found, onSelect = null, drawn = undefined) =>
  found.reduce(
    (el, [from, to, color]) =>
      el.highlight_range(literal(text.slice(0, from)).length, literal(text.slice(0, to)).length, color),
    copyable(`${id}-words`, text, null, onSelect, drawn),
  );

// A title or heading with its copy button right after its last letter, on whichever line that is. Only Herdr
// knows where it breaks a line, and all it says is how tall something came out. So the text is laid out unseen
// up to each place it could break: the first of those as tall as all of it holds the start of the last line, which
// is drawn once more, unseen, to carry the button. A word too long for a line breaks anywhere, so one that the last line
// starts in is tried letter by letter after that. It's all known a frame or two after the first draw, so with `on` false,
// for a button that isn't showing, none of that is done. In the middle of the line's height the button would sit
// over the middle of its letters, so it goes down to between that of the capitals and that of the rest.
export const BUTTON = 24;
const AFTER_WORDS = 4,
  DOT_HIT = 24;
export const BESIDE_WORDS = BUTTON + AFTER_WORDS; // What the button takes of its title's width.
// Where Herdr breaks a line, by the Unicode rules it follows: after a space, after these marks inside a word, and
// beside a Chinese or Japanese letter or an emoji.
const WIDE_LETTER = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Emoji_Presentation}";
const BREAKS = new RegExp(
  `(?<=[^\\S\u00a0])(?=\\S)|(?<=[-/])(?=\\p{L})|(?<=[!?}|–—…])(?=[\\p{L}\\p{N}])|(?<=[\\p{L}\\p{N}])(?=—)|(?<=[\\p{L}\\p{N}${WIDE_LETTER}])(?=[${WIDE_LETTER}])|(?<=[${WIDE_LETTER}])(?=[\\p{L}\\p{N}])`,
  "u",
);
// How tall each came out, by what's drawn and how wide, for the newest few hundred: more than a page shows, and
// every width of a pane being dragged is one. `ends` has the last line as it last was, for the frame before a new width is known.
const LAID = 400,
  laid = new Map(),
  ends = new Map();
const keep = (map, key, value) => {
  map.delete(key);
  map.set(key, value);
  if (map.size > LAID) map.delete(map.keys().next().value);
  return value;
};
export const partsOf = (text) => text.split(BREAKS);
export const lastLineOf = (parts, tall) =>
  parts.slice(parts.findIndex((_part, i) => tall[i] > tall[parts.length - 1] - 1)).join("");
// The parts again with the one the last line starts in as letters, when it's more than a line tall by itself, or null.
export function lettersOf(parts, tall, size) {
  const at = parts.findIndex((_part, i) => tall[i] > tall[parts.length - 1] - 1);
  return tall[at] - (tall[at - 1] ?? 0) > 1.9 * size ? parts.toSpliced(at, 1, ...parts[at]) : null;
}
// `fixed` is for a title that's pressed as a whole, like a row's, so its words can't be selected.
export function withButton(
  id,
  says,
  found,
  { width, size, onSelect = null, fixed = false, on = true, box = BUTTON, soft = null, answerLine = 0 },
  button,
) {
  const room = width - box - AFTER_WORDS,
    // As it's drawn, or it would be measured with other lines than it has. A narrow one holds less together, by letters in bold.
    text = pretty(says, Math.min(END_MOST, Math.floor((1.8 * room) / size) / 2)),
    { behind, square } = soft?.(text, room) ?? { behind: [], square: found },
    words = div()
      .relative()
      .w(room)
      .children(behind)
      .child(fixed ? div().child(text) : markedWords(id, says, square, onSelect, text));
  const end = `${id}|${faceFor("headings")}|${size}|${text}`;
  if (!on && !ends.has(end)) return words;
  const heights = (key) => keep(laid, key, laid.get(key) ?? []),
    whole = `${end}|${room}`,
    pieces = partsOf(text),
    all = (parts, tall) => parts.every((_part, i) => tall[i] > 0);
  const letters = all(pieces, heights(whole)) ? lettersOf(pieces, heights(whole), size) : null;
  const parts = letters ?? pieces,
    key = letters ? `${whole}|letters` : whole,
    tall = heights(key),
    known = all(parts, tall),
    last = known ? keep(ends, end, lastLineOf(parts, tall)) : ends.get(end);
  // An answer is wider than the copy button. Let the layout wrap them together after the last
  // line, without narrowing every line of the heading, and count the extra row in the page.
  return words
    .when(on, (e) =>
      e.children(
        parts.map((_part, i) =>
          div()
            .id(`${key}|${i}`)
            .absolute()
            .top(0)
            .left(0)
            .w(room)
            .opacity(0)
            .child(parts.slice(0, i + 1).join(""))
            .on_size_change((size, cx) => {
              const height = size.height / (settings().zoom ?? 1);
              if (tall[i] !== height) {
                tall[i] = height;
                cx.notify();
              }
            }),
        ),
      ),
    )
    .when(last !== undefined && Boolean(answerLine), (e) =>
      e.child(
        h_flex()
          .id(`after-${id}`)
          .w(width)
          .mt(-answerLine)
          .flex_wrap()
          .gap_x(8)
          .items_center()
          .child(div().flex_none().max_w(room).h(answerLine).whitespace_nowrap().opacity(0).child(last))
          .child(button.flex_none()),
      ),
    )
    .when(last !== undefined && !answerLine, (e) =>
      e.child(
        div()
          .absolute()
          .bottom(0)
          .left(0)
          .max_w(room)
          .whitespace_nowrap()
          .child(div().opacity(0).child(last))
          .child(
            div()
              .absolute()
              .top(0)
              .bottom(0)
              .right(-box - AFTER_WORDS)
              .flex()
              .items_center()
              .child(
                div()
                  .flex_none()
                  .relative()
                  .top(Math.floor(size / 11))
                  .child(button),
              ),
          ),
      ),
    );
}

// A block of code or words: one box, with its name at the left of a row along the top and its buttons at the
// right of that, so none of them takes room from the lines below. The name is its file's, or its language, or "Text",
// since a row with nothing at its left looks like a mistake. The row and the code have the same fill.
// - `copy` is { done, click }. Without it, as where a page is only shown, there are no buttons and long lines wrap.
// - `wrap` is { on, click }, and drawn only for a block with a line too long for it. Off, the block
//   scrolls sideways, with a bar under it that always shows. `char` is how wide one letter of code draws.
// - `act`, { label, tip, click }, is what else its code is for, like typing it into a session.
// - `side`, { handle, from, to }, is the part of the piece's text to show where it scrolls, like a match far along a line.
//   The handle's `scroll_to_item(1)` goes to it.
// - `gone`, { lines, without }, is the lines that aren't in it any more, each [from, to] in the piece's text. `without` is the block, its
//   `marks`, `code` and `onSelect` with none of them.
// - `colors` gives its code's colors for how many letters a line has room for, and null while there are none.
const CODE_PAD = 13,
  CODE_ABOVE = 15, // What Herdr has above its code, past its own edge, and the size it sets it in: neither grows with the window's zoom.
  CODE_CUT = 12, // How much of that space is cut off.
  CODE_LINE = 1.6,
  CLEAR = "#00000000",
  STRIP_IN = 4, // How far its buttons are in from its top and end, where a row's own corner fits the box's.
  STRIP = ROW + 2 * STRIP_IN,
  NAME_LEAST = 56; // Enough of a name to know it by, before a long button takes the rest.
const AROUND_MATCH = 40; // About five letters on each side, so a match isn't against the edge.
const codeWidth = (block, char) => Math.ceil(codeOf(block).longest * char) + 2 * CODE_PAD;
function codeBody(t, id, block, width, page, its, marks, onLink, onSelect) {
  const { wrap = { on: true, click: null }, side = null, char = CHAR, colors = null, heard = null, gone = null } = its;
  // A block still being written can be its first line only.
  const { named } = codeOf(block),
    fence = (block.text.includes("\n") ? block.text.indexOf("\n") : block.text.length) - named,
    starts = fence + named;
  const longest = codeWidth(block, char),
    long = longest > width,
    sideways = long && !wrap.on;
  const fill = theme().hover; // What Herdr puts under the code, which our look's own hover is a few shades off.
  const zoom = settings().zoom ?? 1,
    size = typeSize.markdownCode / zoom;
  const shades = colors?.(sideways ? Infinity : Math.floor((width - 2 * CODE_PAD) / char));
  // What the first line names isn't drawn with the code, so a mark over it covers only the lines below.
  const columns = long && !sideways ? Math.floor((width - 2 * CODE_PAD) / char) : Infinity,
    spots = codeSpots(block.text, starts, columns, marks),
    soft = shades ? spots : null; // Without colors the letters are Herdr's own, and so are the marks behind them.
  const struck =
    gone &&
    codeSpots(
      block.text,
      starts,
      columns,
      gone.lines.map(([from, to], line) => [
        from,
        to,
        null,
        { line, quoted: gone.quote && gone.quote.start < to && gone.quote.end > from },
      ]),
    );
  // Where nobody can say how a line wraps, one that's gone would look like one that's there, so it's drawn without them.
  if (gone && !struck && gone.without)
    return codeBody(
      t,
      id,
      gone.without.block,
      width,
      page,
      { ...its, ...gone.without.code, gone: null },
      gone.without.marks,
      onLink,
      gone.without.onSelect ?? onSelect,
    );
  if (spots && heard) {
    // Each line is a whole number of the screen's pixels.
    const tall = Math.round(size * CODE_LINE * zoom) / zoom,
      over = 1 + STRIP + CODE_ABOVE / zoom + 1 - CODE_CUT;
    heard(spots.map(({ row, look }) => ({ y: over + row * tall, height: tall, first: true, look })));
  }
  const text = (soft ? marks.filter(([, , , look]) => !look) : asSquares(marks))
    .filter(([, to]) => to > starts)
    .reduce(
      (el, [from, to, color]) => el.highlight_range(Math.max(from, starts) - named, to - named, color),
      TextView.markdown(id, block.text.slice(0, fence) + block.text.slice(fence + named))
        .selectable(true)
        .on_link_click(onLink)
        .when(Boolean(onSelect), (e) =>
          e.on_selection_change((found, cx) => {
            const its = found?.range; // Counted in the block as it's written, with what its first line names.
            onSelect(its ? { ...found, range: { start: its.start + named, end: its.end + named } } : found, cx);
          }),
        ),
    );
  // Herdr's own edge around the code is cut off, and some of the space above it, which the row has.
  const body = div()
    .map(codeFont())
    .relative()
    .overflow_hidden()
    .child(
      div()
        .m(-1)
        .mt(1 - CODE_CUT)
        .child(shades ? text.text_color(CLEAR) : text),
    )
    .when(Boolean(shades), (e) =>
      e.child(
        div()
          .absolute()
          .top(CODE_ABOVE / zoom + 1 - CODE_CUT)
          .left(CODE_PAD)
          .right(CODE_PAD)
          .text_size(size)
          .line_height(CODE_LINE)
          .children(soft ? codeMarks(t, id, soft, char) : [])
          .child(drawColors(t, shades)),
      ),
    )
    .when(Boolean(struck), (e) =>
      e.child(
        div()
          .absolute()
          .top(CODE_ABOVE / zoom + 1 - CODE_CUT)
          .left(CODE_PAD)
          .right(CODE_PAD)
          .text_size(size)
          .line_height(CODE_LINE)
          .children(codeStrikes(t, id, struck, char, seenOver(page, fill))),
      ),
    );
  // Both ways are its own to scroll, as a wide table's are. It ends inside the box's line, which is see-through, so
  // letters passing under that would show in it.
  const under = () => div().absolute().top(0).bottom(0).w(1).bg(fill);
  const spot = (el) => {
    const line = block.text.lastIndexOf("\n", side.from - 1) + 1,
      before = cells(block.text.slice(line, side.from)) * char,
      wide = cells(block.text.slice(side.from, side.to).split("\n")[0]) * char,
      left = Math.max(0, CODE_PAD + before - AROUND_MATCH);
    // Never past the code's own end, since that would make the block wider than its code.
    return el.child(
      div()
        .absolute()
        .top(0)
        .h(1)
        .left(left)
        .w(Math.min(longest - 1, CODE_PAD + before + wide + AROUND_MATCH) - left),
    );
  };
  return !sideways
    ? body
    : div()
        .relative()
        .px(1)
        .child(under().left(0))
        .child(under().right(0))
        .map((box) =>
          withBar(
            t,
            `code-${id}`,
            div()
              .id(`code-${id}`)
              .relative()
              .w_full()
              .overflow_scroll()
              .child(div().ml(-1).w(longest).child(body).child(div().h(BAR_ROOM).bg(fill)))
              .when(Boolean(side), spot),
            box,
            { sideways: true, scroll: side?.handle },
          ),
        );
}

// Two pages can read the same blocks. Only the switches and folds survive a
// reread on one page; selections, parsed words and measurements belong to that version.
const drafts = new WeakMap();
// The reader can skip a whole piece but not its children. In the test window
// 150 paragraphs (299 lines) took 4ms to draw; 1,500 took 58ms, under 1ms as code.
const DRAFT_LINES = 300;
function matchDrafts({ shown, choices }, key, blocks) {
  const before = choices.get(key) ?? [],
    current = blocks.filter(isDraft),
    ids = current.map((block) => codeOf(block).id);
  // One edit in place can turn one twin into two different drafts. Otherwise
  // match by text and occurrence, even when a third draft moves past both.
  const inPlace = before.length === ids.length && ids.filter((id, i) => id !== before[i].id).length <= 1;
  const byText = new Map();
  if (!inPlace)
    for (let i = before.length - 1; i >= 0; i--) {
      const { id, choice } = before[i];
      if (!byText.has(id)) byText.set(id, []);
      byText.get(id).push(choice);
    }
  const next = ids.map((id, i) => {
    const choice = inPlace ? before[i].choice : (byText.get(id)?.pop() ?? {});
    shown.set(current[i], { choice });
    return { id, choice };
  });
  choices.set(key, next);
}
function draftAt(owner, key, blocks, original) {
  if (!drafts.has(owner)) drafts.set(owner, { shown: new WeakMap(), choices: new Map() });
  const reader = drafts.get(owner);
  if (!reader.shown.has(original)) matchDrafts(reader, key, blocks);
  const draft = reader.shown.get(original);
  if (!draft.copies) {
    draft.copies = new SectionLinks((words) => words);
    draft.selected = new Map();
    draft.tooLong = codeOf(original).code.split("\n", DRAFT_LINES + 1).length > DRAFT_LINES;
    draft.folded = original.text.split("\n", FEW_LINES + 1).length > FEW_LINES;
  }
  return draft;
}
// A picture read while measuring changes the height of its enclosing piece, too.
export const showsImage = (owner, block, src) => {
  if (block.kind !== "code") return block.src === src;
  const draft = drafts.get(owner)?.shown.get(block);
  return Boolean(
    draft?.preview && (draft.folded && !draft.choice.all ? draft.first : draft.blocks)?.some((b) => b.src === src),
  );
};
const views = [
  { id: "page", label: "Page" },
  { id: "code", label: "Code" },
];
const viewWidth = switchPx(views.map(({ label }) => label));
function codeBox(t, id, block, width, page, its, marks, onLink, onSelect, inside) {
  const original = its.gone?.without?.block ?? block;
  const draft = inside && isDraft(original) && draftAt(inside.owner, inside.key, inside.blocks, original);
  if (draft) {
    // The existing code view knows how to draw highlights and removed lines.
    // Opening it for Find doesn't replace the reader's choice.
    const marked = marks.length || its.gone || its.removed;
    if (!marked) draft.chosePage = false;
    draft.preview = !draft.tooLong && !draft.choice.source && (!marked || draft.chosePage);
  }
  const { file, language, code: source } = codeOf(original),
    { wrap, act, char = CHAR } = its,
    copy = draft ? draft.copies.at(id, source) : its.copy,
    preview = draft?.preview,
    long = !preview && wrap && codeWidth(block, char) > width,
    fill = theme().hover;
  const name = file || language || "Text",
    acts = act ? textPx(act.label, TEXT) + 22 + 4 : 0,
    room =
      width -
      2 -
      CODE_PAD -
      4 -
      (copy ? ROW + 4 : 0) -
      (copy && long ? ROW + 4 : 0) -
      acts -
      (draft && !draft.tooLong ? viewWidth + 4 : 0),
    fits = Math.max(NAME_LEAST, room),
    namePx = file ? codeWordsPx : textPx;
  const nameOfBody = `draft-body-${id}`;
  const change = (cx) => {
    its.hold?.();
    draft.selected.clear();
    onSelect?.(null, cx);
    t.motion?.eases(nameOfBody, cx);
    cx.notify();
  };
  const strip = h_flex()
    .map(tipRoom(t, `strip-${id}`, STRIP_IN))
    .h(STRIP)
    .pl(CODE_PAD)
    .pr(STRIP_IN)
    .gap(4)
    .items_center()
    .bg(fill)
    .text_size(TEXT)
    // A long path loses its first folders, and then its file's name its middle, since that's what tells two apart.
    .child(
      div()
        .id(`name-${id}`)
        .flex_1()
        .min_w(draft ? 0 : Math.min(NAME_LEAST, namePx(name, TEXT)))
        .truncate()
        .text_ellipsis_middle()
        .when(Boolean(file), (e) => e.map(codeBeside()))
        .map(textStyle.label)
        .text_color(t.dim)
        .map(tipOn(t, `name-${id}`, namePx(name, TEXT) > fits ? name : null))
        .child(folderIn(name, fits, TEXT, namePx)),
    )
    .when(Boolean(act), (e) =>
      e.child(
        textButton(`type-${id}`, div().min_w(0).truncate().child(act.label), t, act.click, null, false, true)
          .flex_shrink(1)
          .min_w(0)
          .map(tipOn(t, `type-${id}`, act.tip)),
      ),
    )
    .when(Boolean(copy) && long, (e) =>
      e.child(
        toggleButton(
          `wrap-${id}`,
          "mods/tc-docs/wrap-text.svg",
          wrap.on,
          wrap.on ? "Don't wrap long lines" : "Wrap long lines",
          t,
          (cx) => {
            wrap.click(cx);
            cx.notify();
          },
          false,
        ).when(!wrap.on, (b) => b.text_color(t.dim)),
      ),
    )
    .when(Boolean(draft && !draft.tooLong), (e) =>
      e.child(
        switcher(`draft-${id}`, views, preview ? "page" : "code", t, (view, cx) => {
          cx.stop_propagation();
          draft.choice.source = view === "code";
          draft.chosePage = !draft.choice.source;
          if (preview === !draft.choice.source) return;
          change(cx);
        }),
      ),
    )
    .when(Boolean(copy), (e) => e.child(copyButton(t, `copy-${id}`, { ...copy, on: true, box: ROW }, "Copy")));
  const code = preview
    ? draftPage(t, id, draft, source, width, inside, change)
    : codeBody(t, id, block, width, page, its, marks, onLink, onSelect);
  const body = draft && t.motion && !inside.measuring ? t.motion.eased(nameOfBody, code) : code;
  return rounded(t, v_flex().p(1).child(strip).child(body), 1, page);
}

function draftPage(t, id, draft, source, width, inside, change) {
  const short = draft.folded && !draft.choice.all;
  // Don't lay out the rest off screen. Copy and Code still have the whole source.
  const key = short ? "first" : "blocks";
  if (!draft[key]) {
    const blocks = draftBlocks(source, short ? FEW_LINES - 2 : undefined);
    const last = blocks.at(-1);
    if (short && last?.kind === "code" && !codeOf(last).code) blocks.pop();
    draft[key] = blocks;
  }
  const blocks = draft[key];
  const across = { column: Math.max(1, width - 2 * CODE_PAD), height: inside.height };
  // Each child has its own selection. The containing page knows just one piece.
  const select = inside.onSelect ?? inside.picks;
  const hears = (i) =>
    select &&
    ((found, cx) => {
      const { selected } = draft;
      if (found) selected.set(i, found);
      else selected.delete(i);
      const parts = [...selected.keys()].sort((a, b) => a - b).map((key) => selected.get(key));
      select(
        parts.length
          ? {
              ...(found ?? parts.at(-1)),
              text: parts.map((p) => p.text).join("\n"),
              drawn: parts.map((p) => p.drawn ?? p.text).join("\n"),
            }
          : null,
        cx,
      );
    });
  return v_flex()
    .px(CODE_PAD)
    .pb(STRIP_IN)
    .bg(inside.ground)
    .children(
      blocks.map((_, i) =>
        drawPiece(t, `${id}-draft-${i}`, blocks, i, across, {
          ...inside,
          inDraft: true,
          ...(inside.onSelect ? { onSelect: hears(i) } : { picks: hears(i) }),
        }),
      ),
    )
    .when(draft.folded, (e) =>
      e.child(
        h_flex().child(
          textButton(
            `draft-more-${id}`,
            short ? "Show all" : "Show less",
            t,
            (cx) => {
              cx.stop_propagation();
              draft.choice.all = short;
              change(cx);
            },
            null,
            true,
          ),
        ),
      ),
    );
}
// Where marks are in a block's code, in rows and letters as it's drawn, or null where only Herdr can say how a line wraps. One `whole` runs as
// wide as the block, for a line that's new as it is.
function codeSpots(text, starts, columns, marks) {
  const asked = marks.filter(([, to, , look]) => look && to > starts);
  if (!asked.length) return null;
  const out = [];
  let at = starts + (text[starts] === "\n" ? 1 : 0),
    row = 0;
  for (const line of text.slice(at).split("\n")) {
    const parts = wrapped(line, columns);
    if (!parts) return null;
    let from = at;
    for (const part of parts) {
      const end = from + part.length;
      for (const [start, to, , look] of asked) {
        const a = Math.max(start, from),
          b = Math.min(to, end);
        const empty = start === to && start >= from && (start < end || (start === end && part === parts.at(-1)));
        if (a >= b && !empty) continue;
        const px = (place) => cells(text.slice(from, place));
        out.push({ row, from: look.whole ? 0 : px(a), to: look.whole ? null : px(b), look });
      }
      from = end;
      row++;
    }
    at += line.length + 1;
  }
  // A search's mark stands alone on what's new, or the two colors would mix into another one.
  const found = out.filter(({ look }) => look.found);
  if (!found.length) return out;
  return out.flatMap((spot) => {
    if (spot.look.found || spot.from === spot.to) return [spot];
    let left = [spot];
    for (const { row, from, to } of found)
      if (row === spot.row)
        left = left.flatMap((one) => [
          ...(one.from < from ? [{ ...one, to: one.to === null ? from : Math.min(one.to, from) }] : []),
          ...(one.to === null || one.to > to ? [{ ...one, from: Math.max(one.from, to) }] : []),
        ]);
    return left;
  });
}
// A line of code that is one step for the reader, like words to say to a session: the words as they'd
// read them, a quiet copy, and the one button that does it. With no session to type it into, that is
// Copy. Null when it isn't one line, or is long enough to read better as a block.
const STEP_LINES = 3,
  STEP_LEAST = 200; // Under this the words would wrap every few, so the buttons go beneath any that don't fit.
function stepRow(t, id, block, width, { copy, act, command: isCommand }, marks, onSelect) {
  const { language, code } = codeOf(block),
    words = code.trim(),
    from = block.text.indexOf(code) + code.indexOf(words);
  if (!words || words.includes("\n")) return null;
  const command = isCommand || Boolean(language) || /^[/!$]/.test(words),
    size = command ? typeSize.lead : typeSize.body,
    wide = (command ? 1.25 : 1) * textPx(words, size);
  const buttons = (act ? textPx(act.label, TEXT) + 22 + 4 + BUTTON : copyPx() + 2) + FLOAT_PAD,
    beside = width - 2 - CODE_PAD - 12 - buttons,
    under = beside < Math.min(STEP_LEAST, wide) || wide > STEP_LINES * beside,
    room = under ? width - 2 - 2 * CODE_PAD : beside;
  if (wide > STEP_LINES * room) return null;
  const found = marks
    .map(([a, b, color]) => [Math.max(0, a - from), Math.min(words.length, b - from), color])
    .filter(([a, b]) => a < b);
  const text = div()
    .flex_1()
    .min_w(0)
    .py(under ? 0 : 3)
    .text_size(size)
    .line_height(tallAt(size))
    .when(command, (e) => e.map(codeFont()))
    .child(markedWords(id, words, found, onSelect));
  // A long name is cut short beneath, where it can be wider than the row.
  const acts = h_flex()
    .when(!under, (e) => e.flex_none())
    .min_w(0)
    .gap(4)
    .items_center()
    .when(Boolean(act), (e) =>
      e.child(copyButton(t, `copy-${id}`, { ...copy, on: true }, "Copy")).child(
        textButton(`type-${id}`, div().min_w(0).truncate().child(act.label), t, act.click, null, false, true)
          .flex_shrink(1)
          .min_w(0)
          .map(tipOn(t, `type-${id}`, act.tip)),
      ),
    )
    .when(!act, (e) =>
      e.child(
        textButton(
          `copy-${id}`,
          "Copy",
          t,
          copy.click,
          checkOver(t, `copy-${id}`, "mods/tc-docs/copy.svg", copy.done),
          false,
          true,
        ).when(copy.done, tipOn(t, `copy-${id}`, "Copied")),
      ),
    );
  const box = (under ? v_flex().pt(8).gap(6) : h_flex().gap(12).items_center().py(FLOAT_PAD))
    .pr(FLOAT_PAD)
    .pl(CODE_PAD)
    .rounded(lookOf(t).box)
    .border_1()
    .border_color(t.border)
    .bg(t.hover);
  return under
    ? box.pb(FLOAT_PAD).child(text.flex_none().w(room)).child(h_flex().justify_end().child(acts))
    : box.child(text).child(acts);
}
const copyPx = () => textPx("Copy", TEXT) + ICON + 6 + 20; // With its icon and its sides.

// The header block of a file, as its names and what each says.
const front = (t, rows, width, freshNames) =>
  v_flex()
    .relative()
    .text_size(TEXT)
    .line_height(LINE_TALL)
    .children(
      rows.map(([name, value], i) =>
        h_flex()
          .items_start()
          .px(10)
          .py(7)
          .gap(12)
          .when(i > 0, (e) => e.border_t(1).border_color(t.border))
          .child(
            div()
              .w(width < 400 ? 80 : 110)
              .flex_none()
              .text_color(t.dim)
              .child(name),
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .text_color(t.muted)
              .child(
                freshNames.includes(name)
                  ? h_flex().child(
                      div().min_w(0).px(4).ml(-4).rounded(MARK_ROUND).bg(lookOf(t).marks.fresh.fill).child(value),
                    )
                  : value,
              ),
          ),
      ),
    )
    .children(edges(t));

// What's new has one blue behind it: a piece by itself, or a run of them as one block, from HANG before the text to as far
// after it. `fresh` says whether the piece `above` and the one `below` are in the run, and `lit` that a comment would be on
// this one. `top` and `bottom` are the piece's own space. `wide` is how wide its box is and `out` how far that starts before the text, for one
// that goes past the `column`, and `x` where the box starts in `el`.
export const HANG = 12;
const MARK_ROUND = 5,
  AROUND = 10,
  BETWEEN = 2; // The most blue over and under what's new, and the least page between that and what isn't.
export const freshFill =
  (t, { above = false, below = false, lit: on = false }, top, bottom, { column, wide = column, out = 0, x = 0 }) =>
  (el) => {
    const { corner, over } = lookOf(t),
      { pane } = lookOf(t).marks,
      from = Math.max(top && BETWEEN, top - AROUND),
      to = Math.max(bottom && BETWEEN, bottom - AROUND);
    const block = (left, w, up, down) =>
      div()
        .absolute()
        .left(left - HANG)
        .w(w + 2 * HANG)
        .top(up ? -1 : from)
        .bottom(down ? 0 : to)
        .rounded_t(up ? 0 : corner)
        .rounded_b(down ? 0 : corner)
        .bg(pane) // Up by one, so no seam shows.
        .when(Boolean(on), (e) => e.child(div().size_full().rounded(corner).bg(over)));
    const run = above || below;
    return el
      .relative()
      .when(run, (e) => e.child(block(x + out, column, above, below)))
      .when(!run || wide > column, (e) => e.child(block(x, wide, false, false)));
  };

// Herdr indents list text by 1.375em. Comments and previous wording start under those words.
export const listInset = (size) => Math.round(1.375 * size);

// The space over and under what a piece draws, which is part of it.
// Items of one list sit closer together than paragraphs do.
export function spaceAround(blocks, index, afterOld = false) {
  const { kind, text } = blocks[index],
    big = kind === "h2";
  // The previous heading already has the section gap. Give its replacement the short gap of a first heading.
  if (big) {
    const { over, under } = readingSection();
    return [afterOld || !index ? 12 : over, under];
  }
  if (kind === "h3") return [afterOld ? 12 : 20, 1];
  // A source is as near its picture's words as they are to each other, or as they'd be where the picture has none.
  if (kind === "image") {
    const [first, last] = among(blocks, index);
    if (!isSource(blocks, last + 1)) return [12, 12];
    return [
      12,
      blocks.slice(first, last + 1).some((_b, i) => captionOf(blocks, first + i)) ? distance.near : distance.next,
    ];
  }
  if (isSource(blocks, index)) return [0, 12];
  const inList = (other) =>
    kind === "text" && other?.kind === "text" && listOf(text) && listOf(text) === listOf(other.text);
  const space = (other) => (kind !== "text" ? 12 : inList(other) ? 5 : 9);
  return [space(blocks[index - 1]), space(blocks[index + 1])];
}

// The dot in the margin before a heading, the one an unread doc has in a list, level with its first line however many there are.
const newDot = (t, id, says, top, big) =>
  div()
    .id(`new-in-${id}`)
    .absolute()
    .left(-HANG - DOT_HIT / 2)
    .top(top + (big ? 3 : 1))
    .size(DOT_HIT)
    .flex()
    .items_center()
    .justify_center()
    .accessibility_label(says)
    .map(tipOn(t, `new-in-${id}`, says))
    .child(unreadDot(t));

// One piece of a page. `across` is the text's `column`, how far a wide picture or table may
// go past it, `reach` to the left and `past` to the right, and the pane's `height`, which a picture has to
// fit in. A table too wide for all that scrolls sideways, from `left` before the text, the pane's edge, to
// `bleed` after it. With `afterOld` a heading follows its previous version. The last argument is what the mod adds:
// - `onLink(url, cx)`, and `picture(block)` with an image's { path, light, size, loading, slow } (pictureIn in doc-images.js), which a click opens with `openPicture`. It fades in as its `came` turns true
//   (its `id` says which), after `pressPicture` hears where on screen it is. `away` hides one that is flying,
//   and `framed(el, { id, path, src, wide, high, opens })` adds to the box it's in, like a button. `high` is null where the file's size can't be read
// - `group`, for a picture that shares its room with others (tc-docs/groups.js): { id, wide, out, high } of that room, `stage(picture, ground)`, which puts it there, on the page's color, and
//   `foot(caption)` for what's under it, and `over` for the pointer on either
// - `fresh` puts the blue of what's new behind the whole piece, as freshFill has it. `freshNames` are the names in a header block whose values are new. `marks` and `found` are [from, to, color] in the piece's text
// - `copy`, { on, done, over, click } draws a heading's copy button, and `says`, as { el, picked }, goes right after its words.
//   `newSince` is what resting on the blue dot before it says, which is there where all of its section is new
// - `linkSays(url)` is what a link's tooltip says, and `dead` the links that are known to lead nowhere (dead-links.js)
// - `was(boxes, tall)` gives what stands beside its words, once it's known where the marks are, and its `over` is as softMarks has it
// - `ground` is what it all stands on, as a solid color, where that isn't the page: the corners of code and tables are painted over with it
// - `under`, for where its picture is from, is that picture's box, as { wide, out }, where the page knows it better than from its size
// - `crossed` is the resting opacity of a removed block. Only a heading needs its own strike added here.
// - `onSelect(selection, cx)` hears what's selected in its text, or null once nothing is. Only a page that has it draws quote marks curly,
//   since it's how a copy gets the doc's own (quotes.js). `picks` hears the same on any other page
// - `code`, what codeBox takes, with `step` on one stepRow draws, puts buttons on a block of code; without it the block has only its name
// - `filled`, where a picture or code box meets the page edge, in the coordinates of the piece
export function drawPiece(
  t,
  id,
  blocks,
  index,
  across,
  {
    onLink,
    picture,
    measuring = false,
    openPicture = undefined,
    pressPicture = null,
    filled = null,
    away = false,
    group = null,
    framed = (el, its) => (its.clip ? playsBig(t, its.id, el, its) : el), // Or a video would be a still nobody can play.
    fresh = null,
    freshNames = [],
    marks = [],
    found = [],
    copy = null,
    newSince = null,
    says = null,
    code = null,
    onSelect = null,
    picks = null,
    linkSays = null,
    dead = null,
    was = null,
    crossed = 0,
    under = null,
    ground = t.background,
    inDraft = false,
    owner = blocks,
    key = "",
    originals = blocks,
  },
) {
  const block = blocks[index],
    { column: width, reach = 0, left = reach, bleed = left } = across,
    source = Boolean(under) || isSource(blocks, index),
    box = source ? sourceIn(under ?? sourceBox(blocks, index, picture, across), width) : blockBox(block, across),
    hears = onSelect ?? picks,
    drawnAs = onSelect ? neat : heldWords;
  const behind = (top, bottom, at) => (e) =>
      fresh ? freshFill(t, fresh, top, bottom, { column: width, ...at })(e) : e,
    { marks: tints, over } = lookOf(t),
    page = !fresh ? ground : fresh.lit ? seenOver(tints.pane, over) : tints.pane;
  if (block.kind === "front")
    return div()
      .w(width)
      .pt(12)
      .pb(12)
      .map(behind(12, 12))
      .child(front(t, block.rows, width, freshNames));
  if (headless(block) && block.text.split("\n").length < 3) return div(); // A table with nothing in it at all.
  if (block.kind === "h2" || block.kind === "h3") {
    const big = block.kind === "h2",
      { size, line } = big ? readingSection() : { size: typeSize.subheading, line: subheadingLine },
      face = big ? sectioned : smallHeading,
      words = onSelect ? curlyHeading(block) : block.text,
      heard = exactly(hears, block.text, words, literal(words)),
      [top, bottom] = spaceAround(blocks, index, across.afterOld);
    const el = div()
      .w(width)
      .pt(top)
      .pb(bottom)
      .text_size(size)
      .line_height(line)
      .text_color(t.foreground)
      .map(face)
      .map(behind(top, bottom))
      .when(Boolean(newSince), (e) => e.relative().child(newDot(t, id, newSince, top, big)));
    if (crossed) {
      const said = `~~${literal(pretty(words))}~~`;
      return el.child(oldBlock(t, `${id}-words`, said, [], hears, onLink, [[2, said.length - 2]], crossed));
    }
    const both = [...marks, ...found];
    // As it's drawn, a heading's words are Markdown with nothing in it read, so a place in them is one past the backslashes.
    const soft = (drawnAs, room) => {
      const its = softMarks(
        t,
        id,
        literal(drawnAs),
        both.map(([from, to, color, look]) => [
          literal(words.slice(0, from)).length,
          literal(words.slice(0, to)).length,
          color,
          look,
        ]),
        { room, size, line, font: face },
      );
      return {
        behind: [...its.behind, ...(was?.(its.beside, size * line) ?? [])],
        square: its.boxes ? both.filter(([, , , look]) => !look) : both.filter(([from, to]) => from < to),
      };
    };
    if (!copy) {
      const { behind, square } = soft(pretty(words), width);
      return el.child(
        div()
          .relative()
          .children(behind)
          .child(markedWords(id, words, square, heard)),
      );
    }
    return el.child(
      div()
        .id(`heading-${id}`)
        .on_hover(copy.over)
        .child(
          withButton(
            id,
            words,
            both,
            {
              width,
              soft,
              size,
              onSelect: heard,
              on: Boolean(says) || copy.on || copy.done,
              answerLine: says?.picked ? size * line : 0,
              box: says && !says.picked ? BUTTON + 16 : BUTTON,
            },
            h_flex()
              .items_center()
              .when(says?.picked, (e) => e.relative().top((picked()?.answerTop ?? [0, -1])[big ? 0 : 1]))
              .when(Boolean(says), (e) => e.gap(6).child(says.el))
              .child(
                copyButton(t, `link-${id}`, copy, "Copy a link to this section").when(says?.picked, (e) =>
                  e.relative().top(1),
                ),
              ),
          ),
        ),
    );
  }
  if (block.kind === "image") {
    const { path, size, loading, clip, slow = false, came = true } = forTheme(picture(block), t);
    if (!path && !loading && !group)
      return div()
        .w(width)
        .py(8)
        .map(behind(8, 8))
        .text_size(typeSize.body)
        .text_color(t.dim)
        .child(pretty(noPicture(block.alt, block.src)));
    const { wide, out } = group ?? imageBox(size, across),
      [over, below] = spaceAround(blocks, index),
      said = captionOf(blocks, index, size),
      caption = said && plain(onSelect ? curly(block.alt) : block.alt),
      room = group && size ? within(size, wide - 2, group.high - 2) : null,
      shown = room?.wide ?? (size ? Math.min(size.width, wide - 2) : loading || group ? wide - 2 : wide),
      high =
        room?.high ??
        (group ? group.high - 2 : Math.round(size ? (shown * size.height) / size.width : shown * WINDOWED));
    // A pair shows the larger picture's whole box, a group centers the current one in its room.
    if (filled && size && !away) {
      const w = (group?.shown?.wide ?? shown) + 2,
        h = (group?.shown?.high ?? high) + 2,
        centered = group && !group.shown;
      filled({
        left: left - out + (centered ? (wide - w) / 2 : 0),
        wide: w,
        top: 12 + (centered ? (group.high - h) / 2 : 0),
        high: h,
      });
    }
    // The edge keeps a dark screenshot from melting into a dark page.
    const drawnIn = () =>
      h_flex()
        .relative()
        .children(
          slow
            ? [
                div()
                  .absolute()
                  .top(0)
                  .left(0)
                  .child(pictureBlock(t, id, shown + 2, high + 2, !came)),
              ]
            : [],
        )
        .child(
          loadedIn(h_flex(), `came-${id}`, came).child(
            framed(
              div()
                .id(`frame-${id}`)
                .flex_none()
                .rounded(lookOf(t).corner)
                .border_1()
                .border_color(t.border)
                .when(away, (e) => e.opacity(0))
                .when(Boolean(pressPicture), (e) => e.on_mouse_down("left", (e) => pressPicture(e.bounds)))
                .child(drawn(path, size, size ? shown : wide - 2).rounded(lookOf(t).corner - 1)),
              {
                id,
                path,
                src: block.src,
                clip, // What's known of a video, whose first frame this is.
                size,
                alt: block.alt,
                wide: shown,
                high: size && (room?.high ?? (shown * size.height) / size.width),
                opens: Boolean(openPicture),
              },
            ),
          ),
        );
    // Herdr opens a picture's whole file even where nobody sees it, so only for how tall it is there's an empty box as large.
    const shows = group?.draws // It has a picture of its own.
      ? null
      : measuring && path && size
        ? div()
            .w(shown + 2)
            .h(high + 2)
        : path
          ? drawnIn()
          : loading
            ? h_flex().child(pictureBlock(t, id, shown + 2, high + 2, slow))
            : div()
                .max_w(wide)
                .px(16)
                .text_size(typeSize.body)
                .text_color(t.dim)
                // In a group its caption says which, and there's no room to say it twice.
                .child(pretty(group && caption ? "Couldn't show this image." : noPicture(block.alt, block.src)));
    const words =
      caption &&
      copyable(`${id}-caption`, caption, fresh ? t.muted : t.dim, exactly(hears, said, caption, literal(caption)));
    return (
      div()
        .id(`image-${group?.id ?? id}`)
        .ml(-out)
        .w(Math.max(group ? wide : shown + 2, out + width)) // Or a press beside it, like on the outline, would enlarge it.
        .pt(over)
        .pb(below)
        .map(
          behind(over, below, {
            wide: group ? wide : Math.max(shown + 2, caption ? Math.min(width, textPx(caption, typeSize.ui)) : 0),
            out,
          }),
        )
        .on_mouse_down("left", fromPicture)
        .when(Boolean(openPicture && path && !clip), (e) =>
          e.cursor_pointer().on_click((_e, cx) => {
            if (onWords.began) return;
            openPicture({ path, size, alt: block.alt, id }, cx);
            cx.notify();
          }),
        )
        // The pointer counts as gone from a box that takes presses for as long as the button is down, so this one is its own.
        .child(
          group
            ? div()
                .id(`around-${group.id}`)
                .when(Boolean(group.over), (e) => e.on_hover(group.over))
                .child(group.stage(shows, page))
                .child(asWords(group.foot(words)))
            : shows,
        )
        .when(Boolean(words && !group), (e) =>
          e.child(asWords(div().mt(8).w(width).text_size(typeSize.ui).line_height(LINE_TALL).child(words))),
        )
    );
  }
  const step =
    block.kind === "code" &&
    code?.step &&
    !isDraft(block) &&
    stepRow(t, id, block, width, code, [...marks, ...found], hears);
  if (step)
    return div()
      .w(width)
      .pt(6)
      .pb(14)
      .map(behind(6, 14))
      .text_color(t.foreground)
      .child(
        div()
          .relative()
          .child(step)
          .children(
            was?.(
              marks.map(([, , , look]) => ({ y: 0, height: STRIP, first: true, look })).filter(({ look }) => look),
              STRIP,
            ) ?? [],
          ),
      ); // Nearer the line it belongs to.
  if (block.kind === "code") {
    filled?.({ left, wide: width, top: 12 });
    let placed = null;
    const el = codeBox(
      t,
      id,
      block,
      width,
      page,
      { ...code, heard: (boxes) => (placed = boxes) },
      [...marks, ...found],
      onLink,
      hears,
      inDraft || crossed
        ? null
        : {
            owner,
            key,
            blocks: originals,
            onLink,
            linkSays,
            dead,
            picture,
            measuring,
            onSelect: code?.gone?.without?.onSelect ?? onSelect,
            picks,
            ground,
            height: across.height,
          },
    );
    return div()
      .w(width)
      .py(12)
      .map(behind(12, 12))
      .text_size(typeSize.lead)
      .line_height(readingLine)
      .text_color(t.foreground)
      .child(
        div()
          .relative()
          .child(el)
          .children(was?.(placed, STRIP) ?? []),
      );
  }
  const isTable = block.kind === "table",
    { block: shows, at: inIt } = isTable ? drawnTable(block) : { block, at: null },
    said = drawnAs(shows.text);
  const wide = block.kind !== "text",
    { size, line } = wide
      ? { size: typeSize.lead, line: readingLine }
      : source
        ? { size: typeSize.ui, line: LINE_HIGH / typeSize.ui }
        : readingBody(),
    font = source ? (el) => el : reading,
    both = [...marks, ...found].map((mark) => (inIt ? [inIt(mark[0]), inIt(mark[1]), ...mark.slice(2)] : mark));
  const soft = wide
    ? { behind: [], over: [], square: both.filter(([from, to]) => from < to), beside: null }
    : softMarks(t, id, said, both, { room: box.wide, size, line, font }, was?.over);
  const select = hears && exactly(hears, shows.text, said),
    old = soft.square.filter(([, , , look]) => look?.isGone);
  const text =
    old.length && (isTable || (old.length === 1 && (wide || soft.beside)))
      ? oldBlock(
          t,
          id,
          said,
          soft.square,
          select,
          onLink,
          old,
          crossed || 1,
          isTable ? shows : null,
          box.full || box.wide,
        )
      : markdown(id, said, soft.square, select, soft.clear).selectable(true).on_link_click(onLink);
  const edge = left - reach;
  // It runs to the pane's edges, so the cut shows there's more. Both ways are its own to scroll,
  // with nothing to scroll down, or Herdr would turn a wheel over it sideways.
  if (box.full)
    return div()
      .relative()
      .ml(-left)
      .w(left + width + bleed)
      .map((boxEl) =>
        withBar(
          t,
          `table-${id}`,
          div()
            .id(`table-${id}`)
            .w_full()
            .overflow_scroll()
            .child(
              div()
                .pt(12)
                .pb(14)
                .w(box.full + 2 * edge)
                .px(edge)
                .when(Boolean(fresh), (e) => freshFill(t, {}, 12, 14, { column: box.full, x: edge })(e))
                .text_size(typeSize.lead)
                .line_height(readingLine)
                .text_color(t.foreground)
                .child(table(t, id, block, text, page)),
            ),
          boxEl,
          { sideways: true, table: { edge, room: left + width + bleed, width: box.full } },
        ),
      );
  const [top, bottom] = spaceAround(blocks, index);
  return div()
    .ml(-box.out)
    .w(box.wide)
    .pt(top)
    .pb(bottom)
    .map(behind(top, bottom, box))
    .text_size(size)
    .line_height(line)
    .text_color(t.foreground)
    .when(!wide, font)
    .child(
      block.kind === "table"
        ? table(t, id, block, text, page)
        : wide
          ? rounded(t, text, 1, page)
          : div()
              .relative()
              .children(soft.behind)
              .child(text)
              .children(soft.over)
              .children(was?.(soft.beside, size * line) ?? [])
              .map(deadLines(t, id, said, dead, { size, line, font }))
              .map(linkTips(t, id, said, linkSays)),
    );
}

// Copies where something is, for pasting to a session: a doc, a section of one. It keeps its place while
// hidden, so nothing moves as the pointer comes, and turns to a green check once pressed, as Copy on code does.
// Beside a title it grows with the letters, or it would look like a speck there.
// `among` is for one in a row with other buttons, which is as dark as they are.
export const besideTitle = (size) => ({ icon: Math.round(size / 1.5), box: Math.round(size / 1.5) + 12 });
export function copyButton(t, id, { on = true, done, click, icon = ICON, box = BUTTON, among = false }, tip, side) {
  return shortButton(t, id, box, done ? { color: t.finished, over: t.finished } : { color: among ? t.muted : t.dim })
    .opacity(on || done ? 1 : 0)
    .transition("opacity", 120)
    .map(tipOn(t, id, done ? "Copied" : tip, side))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      click(cx);
      cx.notify();
    })
    .child(checkOver(t, id, "mods/tc-docs/copy.svg", done, undefined, icon));
}

// The heading the pointer is on and the one just copied, for `copy` above. One for each page.
const COPIED_MS = 1500; // Long enough to see the check, short enough to copy the next one.
export class SectionLinks {
  constructor(textOf) {
    this.textOf = textOf;
    this.over = null;
    this.copied = null;
    this.press = null;
  }
  at(id, block) {
    return {
      on: this.over === id,
      done: this.copied === id,
      over: (over, cx) => {
        if (over) this.over = id;
        else if (this.over === id) this.over = null;
        cx.notify();
      },
      click: (cx) => {
        cx.write_to_clipboard(this.textOf(block));
        const press = (this.press = {});
        this.copied = id;
        cx.spawn(async (cx) => {
          await cx.sleep(COPIED_MS);
          if (this.press === press) this.copied = null;
          cx.notify();
        });
      },
    };
  }
}

// The buttons on a page's code blocks: Copy, and one that wraps a block's long lines or lets them run on.
// Code scrolls sideways until it's asked to wrap, as in an editor, since a broken line of it is harder to read, and a
// block that reads as words wraps. Only one set the other way is kept, by its text: words that run on in
// `unwrapped`, code that wraps in `wrapped`. `copies` is a SectionLinks of plain words, and `hold` is what keeps
// the reader's place as a block changes height.
const RULER = "0".repeat(2000), // So many that rounding its width to a pixel says nothing about one letter's.
  CHAR = 7.8; // Near enough for the first frame.
const keptAs = (list) => JSON.parse(localStorage.getItem(list) ?? "[]");
export class CodeButtons {
  constructor(copies, hold = () => {}) {
    this.copies = copies;
    this.hold = hold;
    this.letter = CHAR; // At no zoom.
    this.colors = new CodeColors();
    this.other = { unwrapped: keptAs("unwrapped"), wrapped: keptAs("wrapped") };
  }
  // Herdr's code doesn't grow with the window's zoom, as every width here does.
  get char() {
    return this.letter / (settings().zoom ?? 1);
  }
  at(key, block) {
    const { code, reads, id: text } = codeOf(block),
      id = `${key}|${text}`,
      list = reads ? "unwrapped" : "wrapped",
      turned = this.other[list].includes(id);
    return {
      char: this.char,
      colors: (columns) => this.colors.at(block, columns),
      copy: this.copies.at(id, code),
      // The newest hundred are kept, far more than anyone would set by hand.
      wrap: {
        on: reads !== turned,
        click: () => {
          this.hold();
          const kept = keptAs(list);
          this.other[list] = turned ? kept.filter((l) => l !== id) : [...kept, id].slice(-100);
          localStorage.setItem(list, JSON.stringify(this.other[list]));
        },
      },
    };
  }
  // How wide a letter of code is, which only drawing some says. It's out of sight. A page has it in each draw, so the colors
  // hear of the draw from it too.
  ruler(cx) {
    this.colors.draws(cx);
    const { mono, mono_md } = cx.theme().typography;
    return div()
      .absolute()
      .top(0)
      .left(0)
      .size(1)
      .overflow_hidden()
      .opacity(0)
      .child(
        div()
          .absolute()
          .top(0)
          .left(0)
          .whitespace_nowrap()
          .font_family(mono)
          .text_size(mono_md.size)
          .on_size_change((size, cx) => {
            const letter = size.width / (settings().zoom ?? 1) / RULER.length;
            if (Math.abs(letter - this.letter) > 0.001) {
              this.letter = letter;
              cx.notify();
            }
          })
          .child(RULER),
      );
  }
}

// ---- scrolling to a piece

// Where each piece starts in its scroll area, then the end. `heights` has what each one's last draw measured.
export function topsOf(heights) {
  const tops = [0];
  for (const height of heights) tops.push(tops.at(-1) + (height || 0));
  return tops;
}

// ---- drawing only what's near the view

// Herdr lays out all a mod drew again for each step of a scroll, and cuts off a draw at about 50ms. So a page draws
// what's on screen and half a screen on both sides of it (`room` has less while the wheel turns), however long it is, and the rest is one empty space on each
// side, as tall as what it stands for. A page nobody has drawn whole yet draws the rest a few at a time while it holds
// still, once each, since only drawing a piece says how tall it is.
const AHEAD = 0.5,
  WHEELED = 0.3,
  ENOUGH = 20,
  LATE = 30,
  GUESS = 40,
  FEW = 8,
  AGAIN_FEW = 3;
// How soon the next draw comes while there's more to measure, how often a page at rest looks where it is, since dragging
// the scrollbar tells a mod nothing, and how long after its last move it counts as at rest.
const SOON = 16,
  LOOK = 60,
  RESTS = 150;
// How long the page itself is left alone while a view of its own measures the rest (`apart`): its scroll bar and what's kept in place
// catch up this often. And how often a part that's cut off by itself is tried, before it's taken to be as tall as a guess until it shows.
// That view draws little else, so a step of it stops at `APART_ENOUGH` ms: a full PC can add 30 to any draw, and at 20 many went over.
const CATCH_UP = 700,
  APART_ENOUGH = 8,
  TRIES = 3;
const SENT = 3; // A scroll lands a frame or two after it's asked for, so the last few places count.

// A Map that counts its changes, so what's worked out from it is worked out again only after one.
export class Counted extends Map {
  turn = 0;
  set(key, value) {
    if (this.get(key) !== value || !this.has(key)) this.turn++;
    return super.set(key, value);
  }
  delete(key) {
    this.turn++;
    return super.delete(key);
  }
}

// The first piece that ends below `y`, or the number of pieces past the end. `tops` is from topsOf.
export function pieceAt(tops, y) {
  let from = 0,
    to = tops.length - 1;
  while (from < to) {
    const half = (from + to) >> 1;
    if (tops[half + 1] > y) to = half;
    else from = half + 1;
  }
  return from;
}

export class Pieces {
  constructor() {
    this.enough = ENOUGH;
    this.ahead = AHEAD;
    this.most = Infinity;
    this.span = null;
    this.looking = false;
    this.where = null;
    this.y = null;
    this.movedAt = 0;
    this.wheeledAt = 0;
    this.way = 0; // Which way it last went: 1 is down.
    this.of = null;
    this.sent = [];
    this.bottom = null;
    this.strayed = null;
    this.waits = null; // Whether to hold off for now, from who made it.
    // Has the view that measures draw (unseen.js), from who made that. With none, the page measures in its own draw, and everything on
    // screen is drawn again at each step of it.
    this.apart = null;
    this.trying = null; // What it's drawing there now, which is still here afterwards only if Herdr cut that off.
    this.few = Infinity;
    this.tries = new Map();
  }

  // What to draw. `rows` is the page in order: `{ i, el }` for a piece, with what `make(i)` gave, and `{ from, to }` for a
  // run left out. `unseen` is the ones to draw where nobody sees them, only to learn how tall they are (`make(i, true)`): in
  // the page itself, one above the view would push what's being read down until the next draw.
  // `now()` is where each piece starts and the end, as topsOf has it, the same list until a height changes, and
  // `known(i)` whether a piece's height is from the page as it is now, with `rest` saying some aren't. `views` is where
  // the top of the screen is, and then where it's going, and `aim` the pieces it's going to, since all that have no
  // height yet start at the same place. `keep` lists pieces that have to be there wherever they are.
  // `where()` is where the top of the screen is, or null once another page is up. `of` names the page, and `bottom()` is as far
  // down as it scrolls.
  draw(
    cx,
    motion,
    { now, known, rest = false, views, aim = [], tall, keep = [], where, of = null, bottom = null, covered = false },
    make,
  ) {
    if (this.of !== of) {
      this.of = of;
      this.y = null;
      this.sent = [];
      this.trying = null; // By their number, so they say nothing of another page's.
      this.tries.clear();
    }
    this.bottom = bottom;
    const tops = now(),
      all = tops.length - 1,
      made = new Map(),
      [y] = views,
      // One that Herdr cut off is tried again with less in it, or a computer that's as busy as before would only cut it off again.
      few = motion.missed ? AGAIN_FEW : FEW,
      enough = motion.missed ? this.enough / 2 : this.enough;
    const take = (i) => {
      if (i >= 0 && i < all && !made.has(i)) made.set(i, make(i));
    };
    const high = (i) => (known(i) ? tops[i + 1] - tops[i] : Math.max(GUESS, tops[i + 1] - tops[i]));
    // From the piece at `top` down to `bottom`, and the first one past that, with how far down it starts.
    const start = (y) => {
      const last = pieceAt(tops, y);
      let i = last;
      while (i > 0 && !known(i - 1) && tops[i - 1] === tops[i]) i--;
      return aim.find((at) => at >= i && at <= last) ?? i;
    };
    // One with no height yet, above where the page is going, would push that down, so it's measured out of sight instead.
    const before = (i) => !known(i) && tops[i + 1] === tops[i] && aim.some((to) => to > i);
    // GUESS is low, so a page nobody has drawn yet would draw about twice what fits. Those stop once there's no time left, and the next
    // draw knows how tall they are and goes on. One that had a height before a save or a new width was on screen already, so it stays.
    let guessed = 0;
    // `later` is for where the page is going: what's known there keeps its room, so past LATE it waits for the next draw.
    const fill = (top, bottom, later = false) => {
      let i = start(top),
        at = tops[i];
      for (; i < all && at < bottom; i++)
        if (!before(i)) {
          if (!known(i) && tops[i + 1] === tops[i] && !made.has(i) && guessed++ >= few && motion.spent >= enough) break;
          if (later && known(i) && !made.has(i) && motion.spent >= LATE) break;
          // The other pictures in a group are zero-height pieces, sometimes dozens of them.
          if (!covered || tops[i + 1] !== tops[i] || !known(i)) take(i);
          at += high(i);
        }
      return [i, at];
    };
    this.moves(y);
    let from = start(y),
      [to, end] = fill(y, y + tall);
    for (const view of views.slice(1)) fill(view, view + tall, true);
    keep.forEach(take);
    // Then outward from the screen, the nearest first. One above it with no height yet would push the rest down.
    const [over, under] = this.room(tall);
    while (!covered && (this.ahead === Infinity || motion.spent < enough)) {
      const below = to < all ? end - y - tall : Infinity,
        above = from > 0 && known(from - 1) ? y - tops[from] : Infinity;
      const down = below < under && !(above < over && above < below);
      if (!down && !(above < over)) break; // Written so that a size Herdr hasn't said yet ends it too.
      if (down) {
        take(to);
        end += high(to);
        to++;
      } else take(--from);
    }
    const unseen = [];
    const full = to >= all || end >= y + tall; // What the screen has no time for isn't drawn out of sight either.
    // What's just above comes first, so scrolling up finds it there, and then what's below.
    const near = aim.length ? Math.max(...aim) : from;
    if (!covered && rest && full && !this.apart && this.rests()) {
      let least = few;
      const measure = (i) => {
        if (known(i) || made.has(i)) return true;
        // A few come even in a draw that has taken enough, or a long doc is never done. Past LATE only one does: eight pictures more on a
        // busy computer went over Herdr's 50ms, and then the next draw did the same (2026-12-26).
        if (
          unseen.length >= this.most ||
          (motion.spent >= enough && least <= 0) ||
          (unseen.length && motion.spent >= LATE)
        )
          return false;
        least--;
        unseen.push(make(i, true));
        return true;
      };
      partOf("a page", "its parts out of sight, to measure them", () => {
        let i = near,
          up = near - 1;
        while (up >= 0 && measure(up)) up--;
        if (up < 0) while (i < all && measure(i)) i++;
      });
    }
    this.span = {
      from,
      to,
      all,
      tall,
      y,
      now,
      rest,
      known,
      made,
      full,
      leans: over < tall * this.ahead || under < tall * this.ahead, // Drawn with less than it has at rest.
      up: near - 1,
      down: near,
      news: 0,
      at: Date.now(),
    };
    this.where = where;
    this.look(cx);
    const rows = [];
    let next = 0;
    const gap = (to) => {
      if (to > next) rows.push({ from: next, to });
    };
    for (const i of [...made.keys()].sort((a, b) => a - b)) {
      gap(i);
      rows.push({ i, el: made.get(i) });
      next = i + 1;
    }
    gap(all);
    return { rows, unseen };
  }

  // What the view that measures draws, a few parts at a time: `make(i)` gives each, and `skip(i)` hears of one that Herdr cut off each time it was
  // tried alone. It goes on from where the last of these stopped, so one that's cut off costs only its own few.
  measure(motion, make, skip) {
    const { span, trying } = this;
    this.trying = null;
    if (trying) {
      this.few = Math.max(1, trying.length >> 1);
      if (trying.length === 1) this.tries.set(trying[0], (this.tries.get(trying[0]) ?? 0) + 1);
    }
    if (!this.left()) return [];
    const { all, known, made } = span,
      els = [],
      tried = (this.trying = []);
    // Whether it's dealt with, or null once there's no time for it.
    const one = (i) => {
      if (known(i) || made.has(i)) return true;
      if (els.length && (els.length >= this.few || motion.spent >= Math.min(this.enough, APART_ENOUGH))) return null;
      span.news++;
      if (this.tries.get(i) >= TRIES) {
        this.tries.delete(i);
        skip(i);
        return true;
      }
      tried.push(i);
      els.push(make(i));
      return true;
    };
    partOf("a page", "its parts out of sight, to measure them", () => {
      while (span.up >= 0 && one(span.up)) span.up--;
      if (span.up < 0) while (span.down < all && one(span.down)) span.down++;
    });
    this.trying = null;
    for (const i of tried) this.tries.delete(i);
    this.few = Math.min(Infinity, this.few * 2);
    return els;
  }
  // Whether that view has anything to draw now.
  left() {
    const { span } = this;
    return Boolean(
      span?.rest && span.full && (span.up >= 0 || span.down < span.all) && this.rests() && this.where?.() != null,
    );
  }
  // A page that scrolls itself says where to in `goes`, so that isn't taken for the person scrolling: it would put off the
  // measuring that moved it. Anything else is them, which `strayed` hears, as a drag of the scrollbar says nothing itself.
  goes(top) {
    if (this.sent.at(-1) !== top) this.sent = [...this.sent.slice(1 - SENT), top];
  }
  moves(y) {
    const from = this.y;
    this.y = y;
    if (from === null || from === y) return;
    // One sent past the end stops there, and so does one whose page got shorter.
    const last = this.bottom?.() ?? Infinity,
      ends = y >= last - 1 && (y < from || this.sent.some((top) => top > y));
    if (ends || this.sent.some((top) => Math.abs(top - y) < 2)) return;
    this.way = Math.sign(y - from);
    this.scrolled();
    this.sent = [];
    this.strayed?.(y - from);
  }
  scrolled() {
    this.movedAt = Date.now();
    scrolls();
  }
  // By the wheel. Herdr has us draw in the same frame as a step of it, so nothing is ever missing on screen, however little is drawn past it.
  // A drag of the scroll bar tells us nothing, so that has the usual room again as the wheel rests (`leans`).
  wheeled() {
    this.wheeledAt = Date.now();
    this.scrolled();
  }
  // How much to draw above the screen and below it. Herdr lays out all that's drawn at each step, so while the wheel turns it's little, and
  // nothing on the side it comes from.
  room(tall) {
    const room = tall * this.ahead,
      since = Date.now() - this.wheeledAt;
    if (!this.way || !(since >= 0 && since < RESTS)) return [room, room];
    const front = Math.min(room, tall * WHEELED);
    return this.way > 0 ? [0, front] : [front, 0];
  }
  moving() {
    const since = Date.now() - this.movedAt;
    return (since >= 0 && since < RESTS) || hushed() > 0;
  } // Or while the fill of the page's button slides.
  // Whether what's out of sight can be measured: not while the page scrolls, nor while it's still coming in (`waits`).
  rests() {
    return !this.moving() && !this.waits?.();
  }

  // Another page can come up while it waits, so it asks for the one drawn last.
  look(cx) {
    const { span } = this;
    if (
      !span ||
      (!span.rest && span.from === 0 && span.to === span.all) ||
      this.looking ||
      !cx?.timer?.after ||
      checking()
    )
      return;
    this.looking = true;
    cx.timer.after(span.rest || this.moving() ? SOON : LOOK, (cx) => {
      this.looking = false;
      const y = this.where();
      if (y == null) {
        this.span = null;
        return;
      }
      this.moves(y);
      if (this.near(y)) cx.notify();
      else {
        if (this.apart && this.left()) this.apart(cx);
        this.look(cx);
      }
    });
  }
  // Whether the page at `y` needs what was left out. It asks while there's still some of what was drawn ahead of it.
  near(y) {
    if (!this.span) return false;
    // What was drawn can have come out shorter since, which brings up what's under it.
    const { from, to, all, tall, now, rest, leans } = this.span,
      tops = now(),
      [over, under] = this.room(tall),
      shows = (part) => (from > 0 && tops[from] > y - over * part) || (to < all && tops[to] < y + tall + under * part);
    return (
      shows(0) ||
      (Math.abs(y - this.span.y) > tall / 8 && shows(0.5)) ||
      (leans && !scrolling() && !this.moving() && shows(1)) || // Once, as the wheel rests: a drag of the scroll bar may be next.
      (rest && this.rests() && (this.apart ? this.learned() : true))
    );
  }
  // Whether enough came from the view that measures for the page to be drawn with it. Without anything new it never is.
  learned() {
    const { full, news, up, down, all, at, late } = this.span;
    return !full || (news > 0 && ((up < 0 && down >= all && !late) || Date.now() - at >= CATCH_UP));
  }
  // Says that these parts have to be measured again, like for a picture whose size just came. While none of them is drawn on the page, it can go
  // on as it is until it next catches up. Whether it does: else the page has to be drawn.
  later(parts) {
    const { span } = this;
    if (!this.apart || !span?.rest || !span.full || parts.some((i) => span.made.has(i))) return false;
    span.news++;
    span.late = true; // More of them come one by one, so all that's left being measured is no reason to draw at once.
    return true;
  }
}

// Herdr scrolls a piece into view with the least movement, which leaves one further down at
// the bottom edge. So it first shows whatever sits a screen below it, and coming back up then
// lands it at the top.
export async function scrollToTop(scroll, tops, at, cx) {
  const from = scroll.offset().y;
  if (tops[at] > from) {
    const below = tops.findIndex((_top, i) => i > at && tops[i + 1] >= tops[at] + scroll.viewport_size().height);
    scroll.scroll_to_item(below < 0 ? tops.length - 1 : below); // The space after the last piece.
    cx.notify();
    // It moves with the next frame, and a second request before that would replace this one.
    for (let tries = 0; tries < 30 && scroll.offset().y === from; tries++) await cx.sleep(10);
  }
  scroll.scroll_to_item(at);
  cx.notify();
}

// Slides there instead, so the eye keeps its place. Herdr can't animate a scroll area, so it's stepped: an
// empty child as tall as the view moves a little with each draw, and the area scrolls to it. A space that
// closes by Herdr's own animation would need no draws, but a scroll lands a frame after it's asked for, so the
// page would flash at another place as it starts or ends. A near place is reached sooner, and a far one no later
// than GLIDE_MOST. The page draws `anchor(scroll)` as the child numbered `item`, and calls `stop` when the person
// scrolls or presses a key. `goal` is where it's going, while it is.
const GLIDE_LEAST = 140,
  GLIDE_MOST = 240,
  GLIDE_FAR = 3000,
  STEP = 8,
  LEAD = 30; // LEAD is about a draw, so the first one already moves.
const settling = (part) => 1 - (1 - part) ** 4; // Off at once and slow to stop: "ease-out" is too weak for a way this long.
const LAST = 3; // An area sent to a child that's gone goes to the top, so the child stays for the draws the last step may take to land.
export class Glide {
  constructor() {
    this.turn = 0;
    this.goal = null;
    this.piece = null;
    this.at = new WeakMap();
  }
  // Whether it's moving `scroll` now, and the child to draw in it. Call `anchor` once a draw.
  moving(scroll) {
    return this.goal !== null && this.scroll === scroll;
  }
  anchor(scroll) {
    const anchor = this.at.get(scroll);
    if (anchor && !this.moving(scroll) && ++anchor.drawn > LAST) this.at.delete(scroll);
    return this.at.get(scroll) ?? null;
  }
  stop() {
    this.turn++;
    this.goal = null;
  }
  // `place` says where to: { item, tops, at }, the place in `tops` to go to, and maybe `down`, how far down the
  // view it lands, which the caller sees to when a step is missed. It's asked at each step, since
  // a picture that comes in moves what's under it. A save can take the place away, and then `at` is null, or it's all null once the page is gone.
  // `atOnce` is for a page so slow to draw that a slide would show as a few jerks: it's there in one step.
  async to(scroll, place, cx, { atOnce = false } = {}) {
    this.stop();
    const turn = this.turn,
      first = place();
    if (first?.at == null) return;
    const from = scroll.offset().y,
      tall = scroll.viewport_size().height,
      began = Date.now() - LEAD;
    const aim = ({ tops, at, down = 0 }) => (
      (this.piece = at),
      (this.goal = Math.max(0, Math.min(Math.round(tops[at] - down), scroll.content_size().height - tall)))
    );
    this.scroll = scroll;
    const ms =
      isStill() || atOnce
        ? 0
        : GLIDE_LEAST + (GLIDE_MOST - GLIDE_LEAST) * Math.min(1, Math.abs(aim(first) - from) / GLIDE_FAR);
    for (let part = 0, tries = 0; part < 1 || (tries++ < 30 && Math.abs(scroll.offset().y - this.goal) > 1);) {
      const now = place();
      if (now?.at == null) {
        // The step before asked for a child by the number it had, so it's asked for by its new one, where it is.
        if (now) {
          scroll.scroll_to_item(now.item);
          cx.notify();
        }
        this.stop();
        break;
      }
      const gone = Date.now() - began;
      part = gone < 0 || !ms ? 1 : Math.min(1, gone / ms); // A clock that was set back would keep it going for as long.
      this.at.set(scroll, { top: Math.round(from + (aim(now) - from) * settling(part)), tall, drawn: 0 });
      scroll.scroll_to_item(now.item);
      cx.notify();
      await cx.sleep(STEP);
      if (this.turn !== turn) break;
    }
    if (this.turn === turn) this.stop();
    // Drawn until the child can go, unless another page took this one's place, which lets it go when it's back.
    for (let tries = 0; tries < 10 && this.at.has(scroll) && !this.moving(scroll); tries++) {
      cx.notify();
      await cx.sleep(STEP);
    }
  }
}
export const scrollAnchor = ({ top, tall }) => div().id("scroll-anchor").absolute().left(0).w(1).top(top).h(tall);
