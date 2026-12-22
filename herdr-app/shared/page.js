// Draws a Markdown file as a page, in Docs' look, for every mod that shows one. markdown.js turns
// the text into pieces; each is drawn on its own, as a direct child of one scroll area, since
// Herdr's markdown text can't draw images or jump to a heading.

import { div, image, PathBuilder } from "gpui-kit";
import { h_flex, v_flex, TextView, Scrollbar } from "gpui-base";
import { checking, layoutOptions, settings, theme } from "herdr";
import { listOf, columnsOf, headless, literal, cells, codeOf, plain } from "./markdown.js";
import { textButton, toggleButton } from "./buttons.js";
import { codeFont } from "./code-font.js";
import { folderIn, overflows, textPx } from "./lines.js";
import { SERIFS } from "./serifs.js";
import { lit, checkOver, isStill, loadedIn } from "./motion.js";
import { TEXT, ROW, ICON, CARD_RADIUS, FLOAT_PAD, FLOAT_RADIUS, UI_FONT } from "./look.js";
import { tipOn } from "./tip.js";

// Where a full line of docs holds about 81 characters in Allo and 78 in Libron. 45 to 75 is the usual
// advice for reading at length (Bringhurst), and 80 the most (WCAG 1.4.8), but docs are mostly short
// bullets to skim, and 560, at 71, felt narrow (question 264, December 2026). Text is 16 to
// read, 14 in tables and code, 18 and 22 in headings, and 30 in a title, 24 in a narrow pane.
export const TEXT_WIDTH = 640;
export const titleSize = (width) => (width < 560 ? 24 : 30);

// The font a page is set in, title to tables. Settings > Look offers two (make-layout.mjs): Serif,
// saved as "libron" whichever serif it means, and Sans, which is also what a layout without the
// setting gets, and "figtree", a third choice until December 2026. The setting under it says which serif.
export const serif = () => layoutOptions().docs_font === "libron";
const serifFont = () => (SERIFS.find((s) => s.value === layoutOptions().docs_serif) ?? SERIFS[0]).family;
export const pageFont = () => (serif() ? serifFont() : UI_FONT);
// A table column on average narrower than LEAST breaks ten-letter words, so the table takes FAIR
// for each, what six get beside a session on half of the 4K screen, and scrolls sideways.
const COLUMN_LEAST = 90, COLUMN_FAIR = 120;
// The most one column asks for, about 60 letters of a table's text, where a sentence in it reads in
// two or three lines, and what Herdr puts on a cell's sides. `code` in a cell runs wider than textPx says.
const CELL_MOST = 420, CELL_SIDES = 20, CELL_ROOM = 1.1;
// A picture over this many pixels wide goes past the text's edge by itself. The text's column would
// draw it at under half its size, where 16px words in it are under 8. In the plans folder that's
// the comparison sheets and whole-window shots, from 1868 up; the rest, up to 1200, read well inside it.
const WIDE_IMAGE = 1200;
const SMALL_IMAGE = 200; // A badge or an icon, which a line under it would only crowd.
const AROUND_IMAGE = 150; // What a wide picture leaves of the page's height: the toolbar, the answers bar and some air.

// Herdr draws a table and a code block with square corners and has no setting for it, so each
// corner is painted over with the page's color and a rounded edge goes on top, in place of the square
// one, which is cut off: Herdr's border color is see-through, so a line over another is stronger
// than the corners. The edge is drawn twice to stand out. Herdr's `window` shadows the global one.
const ROUND = 8, corner = (x, y) => PathBuilder.fill().move_to(x, y).line_to(x ? 0 : "100%", y).curve_to(x, y ? 0 : "100%", x, y).close().build();
const CORNERS = [["top", "left", corner(0, 0)], ["top", "right", corner("100%", 0)], ["bottom", "right", corner("100%", "100%")], ["bottom", "left", corner(0, "100%")]];
const edges = (t) => [0, 1].map(() => div().absolute().top(0).left(0).size_full().rounded(ROUND).border_1().border_color(t.border));
// It hides what is behind it, since a wide one can pass over the contents list as that fades.
// `cut` is how much of its top goes, its own edge and all.
const rounded = (t, child, cut = 1) => div().relative().rounded(ROUND).bg(t.background).child(div().overflow_hidden().child(div().m(-1).mt(-cut).child(child)))
  .children(CORNERS.map(([y, x, shape]) => div().absolute()[y](0)[x](0).size(ROUND).child(globalThis.window.paint_path(shape, t.background).size_full())))
  .children(edges(t));

// Herdr draws a table's header even when it's blank, as an empty gray strip, so a table with nothing in it is
// drawn without: what's cut is as tall as a table that is only such a header, edges and all. One of those is drawn
// out of sight to say how tall, so it stays right when Herdr's own space around a cell changes.
let blankHead = 16; // What it measures today, for the first frame.
const table = (t, id, block, child) => (!headless(block) ? rounded(t, child) : rounded(t, child, blankHead)
  .child(div().id(`head-${id}`).absolute().top(0).left(0).opacity(0).on_size_change(({ height }, cx) => {
    const tall = height / (settings().zoom ?? 1);
    if (Math.abs(tall - blankHead) > 0.01) { blankHead = tall; cx.notify(); }
  }).child(TextView.markdown(`${id}-head`, "| |\n|-|"))));

// What a picture that isn't there says, on the page and enlarged.
export const noPicture = (alt, src, loading) => (loading ? "Loading image…" : `Couldn't show the image ${alt ? `“${alt}”` : src}.`);

// An image no wider than `width`, its height set from the file where that could be read.
const drawn = (path, size, width) => {
  if (!size) return image(path).max_w(width);
  const w = Math.min(size.width, width);
  return image(path).w(w).h(Math.round((w * size.height) / size.width));
};

// How wide an image's box is, and how far it starts before the text. A wide one goes up to its real
// size, and as far as all of it still fits in the pane.
// It's centered on the text, and moves off that only as far as the pane's edge makes it.
export function imageBox(size, across) {
  const { column, reach = 0, past = 0, height } = across;
  if (!size || size.width <= WIDE_IMAGE) return { wide: column, out: 0 };
  const fits = Math.floor((height - AROUND_IMAGE) * size.width / size.height);
  return centered(Math.max(column, Math.min(reach + column + past, size.width + 2, fits)), across);
}
const centered = (wide, { column, reach = 0, past = 0 }) => ({ wide, out: Math.min(reach, Math.max(wide - column - past, Math.round((wide - column) / 2))) });

// The same for a table, which goes past the text's edges only when its own words need it, as far on both
// sides, and off that only where its columns would get too narrow. Code stays in the text's column, where
// it scrolls or wraps. `full` is how wide a table is that no room is enough for: it scrolls
// sideways, from edge to edge of the pane.
const wanted = new WeakMap(); // Only the longest cell of each column is measured, since a letter at a time is slow in Herdr.
const tableWants = (block) => {
  if (!wanted.has(block)) wanted.set(block, Math.ceil(columnsOf(block).reduce((sum, column) => sum + Math.min(CELL_MOST, textPx(column.reduce((most, cell) => (cells(cell) > cells(most) ? cell : most)), 14) * CELL_ROOM) + CELL_SIDES, 0)));
  return wanted.get(block);
};
export function blockBox(block, across) {
  const { column, reach = 0, past = 0 } = across, even = column + 2 * Math.min(reach, past);
  const wants = block.kind === "table" ? tableWants(block) : 0;
  const columns = columnsOf(block).length, squeezed = (room) => columns > 0 && wants > room && room / columns < COLUMN_LEAST;
  const room = squeezed(even) ? reach + column + past : even, full = squeezed(room) ? columns * COLUMN_FAIR : 0;
  return { ...centered(Math.max(column, Math.min(room, wants)), across), full };
}

const FILLER = new Set(["a", "an", "the", "of", "in", "and", "with", "for", "to", "on", "its", "image", "picture", "screenshot"]);
const wordsOf = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
// Whether an image's alt text says nothing of what's in it, like "Screenshot".
export const isFiller = (alt) => wordsOf(alt).every((word) => FILLER.has(word));
// What a picture shows, from its alt text, for a line under it. None for one that only says its heading
// or its file's name again, or for a small one like a badge.
export function captionOf(blocks, index, size) {
  const { alt, src } = blocks[index], said = plain(alt ?? "");
  if (!said || size?.width <= SMALL_IMAGE) return null; // An SVG's size isn't known.
  const heading = blocks.slice(0, index).findLast((b) => b.kind === "h2" || b.kind === "h3");
  const known = new Set([...FILLER, ...wordsOf(heading?.text ?? ""), ...wordsOf(src.split(/[\\/]/).at(-1))]);
  return wordsOf(said).every((word) => known.has(word)) ? null : said;
}

// Plain words that can be selected, copied and swept over along with the text around them, as Markdown can.
// Herdr draws them in the page's text color, whatever is set around them, so another one is given here.
// `onSelect(selection, cx)` hears what's selected in them, as it does for drawPiece.
export const copyable = (id, text, color = null, onSelect = null) => TextView.markdown(id, literal(text)).selectable(true).when(Boolean(color), (e) => e.text_color(color)).when(Boolean(onSelect), (e) => e.on_selection_change(onSelect));
// A title or heading, with find's matches marked.
export const markedWords = (id, text, found, onSelect = null) => found.reduce((el, [from, to, color]) => el.highlight_range(literal(text.slice(0, from)).length, literal(text.slice(0, to)).length, color), copyable(`${id}-words`, text, null, onSelect));

export const CHANGED = "1f"; // How strong the tint on new words is, in hex: 12%, so they read as easily as the rest. It's the blue of anything unread, since amber means working.

// A title or heading with its copy button right after its last letter, on whichever line that is. Only Herdr
// knows where it breaks a line, and all it says is how tall something came out. So the text is laid out unseen
// up to each place it could break: the first of those as tall as all of it holds the start of the last line, which
// is drawn once more, unseen, to carry the button. A word too long for a line breaks anywhere, so one that the last line
// starts in is tried letter by letter after that. It's all known a frame or two after the first draw, so with `on` false,
// for a button that isn't showing, none of that is done. In the middle of the line's height the button would sit
// over the middle of its letters, so it goes down to between that of the capitals and that of the rest.
const BUTTON = 24, AFTER_WORDS = 4;
export const BESIDE_WORDS = BUTTON + AFTER_WORDS; // What the button takes of its title's width.
// Where Herdr breaks a line, by the Unicode rules it follows: after a space, after these marks inside a word, and
// beside a Chinese or Japanese letter or an emoji.
const WIDE_LETTER = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Emoji_Presentation}";
const BREAKS = new RegExp(`(?<=\\s)(?=\\S)|(?<=[-/])(?=\\p{L})|(?<=[!?}|–—…])(?=[\\p{L}\\p{N}])|(?<=[\\p{L}\\p{N}])(?=—)|(?<=[\\p{L}\\p{N}${WIDE_LETTER}])(?=[${WIDE_LETTER}])|(?<=[${WIDE_LETTER}])(?=[\\p{L}\\p{N}])`, "u");
// How tall each came out, by what's drawn and how wide, for the newest few hundred: more than a page shows, and
// every width of a pane being dragged is one. `ends` has the last line as it last was, for the frame before a new width is known.
const LAID = 400, laid = new Map(), ends = new Map();
const keep = (map, key, value) => { map.delete(key); map.set(key, value); if (map.size > LAID) map.delete(map.keys().next().value); return value; };
export const partsOf = (text) => text.split(BREAKS);
export const lastLineOf = (parts, tall) => parts.slice(parts.findIndex((_part, i) => tall[i] > tall[parts.length - 1] - 1)).join("");
// The parts again with the one the last line starts in as letters, when it's more than a line tall by itself, or null.
export function lettersOf(parts, tall, size) {
  const at = parts.findIndex((_part, i) => tall[i] > tall[parts.length - 1] - 1);
  return tall[at] - (tall[at - 1] ?? 0) > 1.9 * size ? parts.toSpliced(at, 1, ...parts[at]) : null;
}
// `fixed` is for a title that's pressed as a whole, like a row's, so its words can't be selected.
export function withButton(id, text, found, { width, size, onSelect, fixed = false, on = true, box = BUTTON }, button) {
  const room = width - box - AFTER_WORDS, words = div().relative().w(room).child(fixed ? div().child(text) : markedWords(id, text, found, onSelect));
  if (!on && !ends.has(`${id}|${text}`)) return words;
  const heights = (key) => keep(laid, key, laid.get(key) ?? []), whole = `${id}|${size}|${room}|${text}`, pieces = partsOf(text), all = (parts, tall) => parts.every((_part, i) => tall[i] > 0);
  const letters = all(pieces, heights(whole)) ? lettersOf(pieces, heights(whole), size) : null;
  const parts = letters ?? pieces, key = letters ? `${whole}|letters` : whole, tall = heights(key), known = all(parts, tall), last = known ? keep(ends, `${id}|${text}`, lastLineOf(parts, tall)) : ends.get(`${id}|${text}`);
  return words.when(on, (e) => e.children(parts.map((_part, i) => div().id(`${key}|${i}`).absolute().top(0).left(0).w(room).opacity(0).child(parts.slice(0, i + 1).join(""))
    .on_size_change((size, cx) => { const height = size.height / (settings().zoom ?? 1); if (tall[i] !== height) { tall[i] = height; cx.notify(); } }))))
    .when(last !== undefined, (e) => e.child(div().absolute().bottom(0).left(0).max_w(room).whitespace_nowrap().child(div().opacity(0).child(last))
      .child(div().absolute().top(0).bottom(0).right(-box - AFTER_WORDS).flex().items_center().child(div().flex_none().relative().top(Math.floor(size / 11)).child(button)))));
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
const CODE_PAD = 13, STRIP = ROW + 8, NAME_LEAST = 56; // Enough of a name to know it by, before a long button takes the rest.
const AROUND_MATCH = 40; // About five letters on each side, so a match isn't against the edge.
const SCROLLS = 6; // Under the last line of one that scrolls, so its bar isn't on the words.
const codeWidth = (block, char) => Math.ceil(codeOf(block).longest * char) + 2 * CODE_PAD;
function codeBox(t, id, block, width, { copy = null, wrap = { on: true }, act = null, side = null, char = CHAR }, marks, onLink, onSelect) {
  // A block still being written can be its first line only.
  const { language, file, named } = codeOf(block), fence = (block.text.includes("\n") ? block.text.indexOf("\n") : block.text.length) - named, starts = fence + named;
  // What the first line names isn't drawn with the code, so a mark over it covers only the lines below.
  const text = marks.filter(([, to]) => to > starts).reduce((el, [from, to, color]) => el.highlight_range(Math.max(from, starts) - named, to - named, color), TextView.markdown(id, block.text.slice(0, fence) + block.text.slice(fence + named)).selectable(true).on_link_click(onLink).when(Boolean(onSelect), (e) => e.on_selection_change(onSelect)));
  const longest = codeWidth(block, char), long = longest > width, sideways = long && !wrap.on;
  const fill = theme().hover; // What Herdr puts under the code, which our look's own hover is a few shades off.
  // Herdr's own edge around the code is cut off, and some of the space above it, which the row has.
  const body = div().map(codeFont()).overflow_hidden().child(div().m(-1).mt(-11).child(text));
  // Both ways are its own to scroll, as a wide table's are. It ends inside the box's line, which is see-through, so
  // letters passing under that would show in it.
  const under = () => div().absolute().top(0).bottom(0).w(1).bg(fill);
  const spot = (el) => {
    const line = block.text.lastIndexOf("\n", side.from - 1) + 1, before = cells(block.text.slice(line, side.from)) * char, wide = cells(block.text.slice(side.from, side.to).split("\n")[0]) * char, left = Math.max(0, CODE_PAD + before - AROUND_MATCH);
    // Never past the code's own end, since that would make the block wider than its code.
    return el.track_scroll(side.handle).child(div().absolute().top(0).h(1).left(left).w(Math.min(longest - 1, CODE_PAD + before + wide + AROUND_MATCH) - left));
  };
  const code = !sideways ? body : div().relative().px(1).child(under().left(0)).child(under().right(0)).child(div().id(`code-${id}`).relative().w_full().overflow_scroll().child(div().ml(-1).w(longest).child(body).child(div().h(SCROLLS).bg(fill))).when(Boolean(side), spot)).child(Scrollbar.horizontal(`code-${id}`).mode("always").absolute().inset_0());
  const name = file || language || "Text", acts = act ? textPx(act.label, TEXT) + 22 + 4 : 0, room = width - 2 - CODE_PAD - 4 - (copy ? ROW + 4 : 0) - (copy && long ? ROW + 4 : 0) - acts, fits = Math.max(NAME_LEAST, room);
  const strip = h_flex().h(STRIP).pl(CODE_PAD).pr(4).gap(4).items_center().bg(fill).text_size(TEXT).font_family(UI_FONT)
    // A long path loses its first folders, and then its file's name its middle, since that's what tells two apart.
    .child(div().id(`name-${id}`).flex_1().min_w(Math.min(NAME_LEAST, textPx(name, TEXT))).truncate().text_ellipsis_middle().font_medium().text_color(t.dim).map(tipOn(t, `name-${id}`, overflows(name, fits, TEXT) ? name : null)).child(folderIn(name, fits, TEXT)))
    .when(Boolean(act), (e) => e.child(textButton(`type-${id}`, div().min_w(0).truncate().child(act.label), t, act.click, null, false, true).flex_shrink(1).min_w(0).map(tipOn(t, `type-${id}`, act.tip))))
    .when(Boolean(copy) && long, (e) => e.child(toggleButton(`wrap-${id}`, "mods/tc-docs/wrap-text.svg", wrap.on, wrap.on ? "Don't wrap long lines" : "Wrap long lines", t, (cx) => { wrap.click(cx); cx.notify(); }, false, FLOAT_RADIUS).when(!wrap.on, (b) => b.text_color(t.dim))))
    .when(Boolean(copy), (e) => e.child(copyButton(t, `copy-${id}`, { ...copy, on: true, box: ROW, radius: FLOAT_RADIUS }, "Copy")));
  return rounded(t, v_flex().p(1).child(strip).child(code));
}
// A line of code that is one step for the reader, like words to say to a session: the words as they'd
// read them, a quiet copy, and the one button that does it. With no session to type it into, that is
// Copy. Null when it isn't one line, or is long enough to read better as a block.
const STEP_LINES = 3, STEP_LEAST = 200; // Under this the words would wrap every few, so the buttons go beneath any that don't fit.
function stepRow(t, id, block, width, { copy, act, command: isCommand }, marks, onSelect) {
  const { language, code } = codeOf(block), words = code.trim(), from = block.text.indexOf(code) + code.indexOf(words);
  if (!words || words.includes("\n")) return null;
  const command = isCommand || Boolean(language) || /^[/!$]/.test(words), size = command ? 14 : 16, wide = (command ? 1.25 : 1) * textPx(words, size);
  const buttons = (act ? textPx(act.label, TEXT) + 22 + 4 + BUTTON : COPY + 2) + FLOAT_PAD, beside = width - 2 - CODE_PAD - 12 - buttons, under = beside < Math.min(STEP_LEAST, wide) || wide > STEP_LINES * beside, room = under ? width - 2 - 2 * CODE_PAD : beside;
  if (wide > STEP_LINES * room) return null;
  const found = marks.map(([a, b, color]) => [Math.max(0, a - from), Math.min(words.length, b - from), color]).filter(([a, b]) => a < b);
  const text = div().flex_1().min_w(0).py(under ? 0 : 3).text_size(size).line_height(1.5).when(command, (e) => e.map(codeFont())).child(markedWords(id, words, found, onSelect));
  // A long name is cut short beneath, where it can be wider than the row.
  const acts = h_flex().when(!under, (e) => e.flex_none()).min_w(0).gap(4).items_center().font_family(UI_FONT)
    .when(Boolean(act), (e) => e.child(copyButton(t, `copy-${id}`, { ...copy, on: true }, "Copy")).child(textButton(`type-${id}`, div().min_w(0).truncate().child(act.label), t, act.click, null, false, true).flex_shrink(1).min_w(0).map(tipOn(t, `type-${id}`, act.tip))))
    .when(!act, (e) => e.child(textButton(`copy-${id}`, "Copy", t, copy.click, checkOver(t, `copy-${id}`, "mods/tc-docs/copy.svg", copy.done), false, true).when(copy.done, tipOn(t, `copy-${id}`, "Copied"))));
  const box = (under ? v_flex().pt(8).gap(6) : h_flex().gap(12).items_center().py(FLOAT_PAD)).pr(FLOAT_PAD).pl(CODE_PAD).rounded(CARD_RADIUS).border_1().border_color(t.border).bg(t.hover);
  return under ? box.pb(FLOAT_PAD).child(text.flex_none().w(room)).child(h_flex().justify_end().child(acts)) : box.child(text).child(acts);
}
const COPY = textPx("Copy", TEXT) + ICON + 6 + 20; // With its icon and its sides.

// The header block of a file, as its names and what each says.
const front = (t, rows, width, freshNames) => v_flex().relative().text_size(TEXT).line_height(1.5)
  .children(rows.map(([name, value], i) => h_flex().items_start().px(10).py(7).gap(12).when(i > 0, (e) => e.border_t(1).border_color(t.border))
    .child(div().w(width < 400 ? 80 : 110).flex_none().text_color(t.dim).child(name)).child(div().flex_1().min_w(0).text_color(t.muted)
      .child(freshNames.includes(name) ? h_flex().child(div().min_w(0).px(4).ml(-4).rounded(3).bg(`${t.accent}${CHANGED}`).child(value)) : value))))
  .children(edges(t));

// The bar beside what changed, in the margin, so the text it's about stays as easy to read as the rest.
// `top` and `bottom` are the piece's own space, which the bar leaves out at the end of a run, and `x` is
// where its text starts.
const BAR = 2;
export const BAR_OFF = 14;
export const changeBar = (t, fresh, top, bottom, x = 0) => (el) => el.relative().child(div().absolute().left(x - BAR_OFF).w(BAR).top(fresh.above ? 0 : top).bottom(fresh.below ? 0 : bottom).rounded(fresh.above || fresh.below ? 0 : 1).bg(t.accent));

// The space over and under what a piece draws, which is part of it.
// Items of one list sit closer together than paragraphs do.
export function spaceAround(blocks, index) {
  const { kind, text } = blocks[index], big = kind === "h2";
  if (big || kind === "h3") return [big ? (index ? 36 : 12) : 20, big ? 5 : 1];
  const inList = (other) => kind === "text" && other?.kind === "text" && listOf(text) && listOf(text) === listOf(other.text);
  const space = (other) => (kind !== "text" ? 12 : inList(other) ? 5 : 9);
  return [space(blocks[index - 1]), space(blocks[index + 1])];
}

// One piece of a page. `across` is the text's `column`, how far a wide picture or table may
// go past it, `reach` to the left and `past` to the right, and the pane's `height`, which a picture has to
// fit in. A table too wide for all that scrolls sideways, from `left` before the text, the pane's edge, to
// `bleed` after it. The last argument is what the mod adds:
// - `onLink(url, cx)`, and `picture(block)` with an image's { path, size, loading }, which a click opens with `openPicture`. It fades in as its `came` turns true
//   (its `id` says which), after `pressPicture` hears where on screen it is. `away` hides one that is flying,
//   and `framed(el, { id, path, src, wide, high })` adds to the box it's in, like a button. `high` is null where the file's size can't be read
// - `fresh` puts a bar beside a piece that changed, and says whether the one `above` and the one `below` did, so
//   theirs join it. `freshNames` are the names in a header block whose values are new. `marks` and `found` are [from, to, color] in the piece's text
// - `copy`, { on, done, over, click } draws a heading's copy button
// - `onSelect(selection, cx)` hears what's selected in its text, or null once nothing is
// - `code`, what codeBox takes, with `step` on one stepRow draws, puts buttons on a block of code; without it the block has only its name
export function drawPiece(t, id, blocks, index, across, { onLink, picture, openPicture, pressPicture = null, away = false, framed = (el) => el, fresh = null, freshNames = [], marks = [], found = [], copy = null, code = null, onSelect = null }) {
  const block = blocks[index], { column: width, reach = 0, left = reach, bleed = left } = across, box = blockBox(block, across);
  if (block.kind === "front") return div().w(width).pt(12).pb(12).when(Boolean(fresh), (e) => changeBar(t, fresh, 12, 12)(e)).child(front(t, block.rows, width, freshNames));
  if (headless(block) && block.text.split("\n").length < 3) return div(); // A table with nothing in it at all.
  if (block.kind === "h2" || block.kind === "h3") {
    const big = block.kind === "h2", [top, bottom] = spaceAround(blocks, index);
    const el = div().w(width).pt(top).pb(bottom).text_size(big ? 22 : 18).line_height(big ? 1.25 : 1.3).font_semibold().text_color(t.foreground)
      .when(Boolean(fresh), (e) => changeBar(t, fresh, top, bottom)(e));
    if (!copy) return el.child(markedWords(id, block.text, found, onSelect));
    return el.child(div().id(`heading-${id}`).on_hover(copy.over).child(withButton(id, block.text, found, { width, size: big ? 22 : 18, onSelect, on: copy.on || copy.done }, copyButton(t, `link-${id}`, copy, "Copy a link to this section"))));
  }
  if (block.kind === "image") {
    const { path, size, loading, came = true } = picture(block);
    if (!path) return div().w(width).py(8).when(Boolean(fresh), (e) => changeBar(t, fresh, 8, 8)(e)).text_size(16).text_color(t.dim).child(noPicture(block.alt, block.src, loading));
    const { wide, out } = imageBox(size, across), caption = captionOf(blocks, index, size), shown = size ? Math.min(size.width, wide - 2) : wide;
    return div().id(`image-${id}`).ml(-out).py(12).when(Boolean(fresh), (e) => changeBar(t, fresh, 12, 12)(e)).when(Boolean(openPicture), (e) => e.cursor_pointer().on_click((_e, cx) => { openPicture({ path, size, alt: block.alt, id }, cx); cx.notify(); }))
      // The edge keeps a dark screenshot from melting into a dark page.
      .child(loadedIn(h_flex(), `came-${id}`, came).child(framed(div().id(`frame-${id}`).flex_none().rounded(8).border_1().border_color(t.border).when(away, (e) => e.opacity(0))
        .when(Boolean(pressPicture), (e) => e.on_mouse_down("left", (e) => pressPicture(e.bounds))).child(drawn(path, size, wide - 2).rounded(7)), { id, path, src: block.src, wide: shown, high: size && shown * size.height / size.width })))
      .when(Boolean(caption), (e) => e.child(div().ml(out).mt(8).w(width).text_size(13).line_height(1.45).child(copyable(`${id}-caption`, caption, t.dim, onSelect))));
  }
  const step = block.kind === "code" && code?.step && stepRow(t, id, block, width, code, [...marks, ...found], onSelect);
  if (step) return div().w(width).pt(6).pb(14).when(Boolean(fresh), (e) => changeBar(t, fresh, 6, 14)(e)).text_color(t.foreground).child(step); // Nearer the line it belongs to.
  if (block.kind === "code") return div().w(width).py(12).when(Boolean(fresh), (e) => changeBar(t, fresh, 12, 12)(e)).text_size(14).line_height(1.6).text_color(t.foreground).child(codeBox(t, id, block, width, code ?? {}, [...marks, ...found], onLink, onSelect));
  const text = [...marks, ...found].reduce((el, mark) => el.highlight_range(...mark), TextView.markdown(id, block.text).selectable(true).on_link_click(onLink).when(Boolean(onSelect), (e) => e.on_selection_change(onSelect)));
  const wide = block.kind !== "text";
  const edge = left - reach;
  // It runs to the pane's edges, so the cut shows there's more. Both ways are its own to scroll,
  // with nothing to scroll down, or Herdr would turn a wheel over it sideways.
  if (box.full) return div().relative().ml(-left).w(left + width + bleed).child(div().id(`table-${id}`).w_full().overflow_scroll()
    .child(div().pt(12).pb(14).w(box.full + 2 * edge).px(edge).when(Boolean(fresh), (e) => changeBar(t, fresh, 12, 14, edge)(e)).text_size(14).line_height(1.6).text_color(t.foreground).child(table(t, id, block, text))))
    .child(Scrollbar.horizontal(`table-${id}`).mode("always").absolute().inset_0());
  const [top, bottom] = spaceAround(blocks, index);
  return div().ml(-box.out).w(box.wide).pt(top).pb(bottom).when(Boolean(fresh), (e) => changeBar(t, fresh, top, bottom)(e)).text_size(wide ? 14 : 16).line_height(1.6).text_color(t.foreground).child(block.kind === "table" ? table(t, id, block, text) : wide ? rounded(t, text) : text);
}

// Copies where something is, for pasting to a session: a doc, a section of one. It keeps its place while
// hidden, so nothing moves as the pointer comes, and turns to a green check once pressed, as Copy on code does.
// Beside a title it grows with the letters, or it would look like a speck there.
export const besideTitle = (size) => ({ icon: Math.round(size / 1.5), box: Math.round(size / 1.5) + 12 });
export function copyButton(t, id, { on = true, done, click, icon = ICON, box = BUTTON, radius }, tip, side) {
  return lit(t, id, div(), { radius }).size(box).flex_none().flex().items_center().justify_center().cursor_pointer().opacity(on || done ? 1 : 0).transition("opacity", 120)
    .text_color(done ? t.ansi2 : t.dim).map(tipOn(t, id, done ? "Copied" : tip, side))
    .hover((s) => s.text_color(done ? t.ansi2 : t.foreground))
    .on_click((_e, cx) => { cx.stop_propagation(); click(cx); cx.notify(); })
    .child(checkOver(t, id, "mods/tc-docs/copy.svg", done, undefined, icon));
}

// The heading the pointer is on and the one just copied, for `copy` above. One for each page.
const COPIED_MS = 1500; // Long enough to see the check, short enough to copy the next one.
export class SectionLinks {
  constructor(textOf) { this.textOf = textOf; this.over = null; this.copied = null; this.press = null; }
  at(id, block) {
    return {
      on: this.over === id, done: this.copied === id,
      over: (over, cx) => { if (over) this.over = id; else if (this.over === id) this.over = null; cx.notify(); },
      click: (cx) => {
        cx.write_to_clipboard(this.textOf(block));
        const press = this.press = {}; this.copied = id;
        cx.spawn(async (cx) => { await cx.sleep(COPIED_MS); if (this.press === press) this.copied = null; cx.notify(); });
      },
    };
  }
}

// The buttons on a page's code blocks: Copy, and one that wraps a block's long lines or lets them run on.
// Code scrolls sideways until it's asked to wrap, as in an editor, since a broken line of it is harder to read, and a
// block that reads as words wraps. Only one set the other way is kept, by its text: words that run on in
// `unwrapped`, code that wraps in `wrapped`. `copies` is a SectionLinks of plain words, and `hold` is what keeps
// the reader's place as a block changes height.
const RULER = "0".repeat(50), CHAR = 7.8; // Near enough for the first frame.
const keptAs = (list) => JSON.parse(localStorage.getItem(list) ?? "[]");
export class CodeButtons {
  constructor(copies, hold = () => {}) { this.copies = copies; this.hold = hold; this.char = CHAR; this.other = { unwrapped: keptAs("unwrapped"), wrapped: keptAs("wrapped") }; }
  at(key, block) {
    const { code, reads, id: text } = codeOf(block), id = `${key}|${text}`, list = reads ? "unwrapped" : "wrapped", turned = this.other[list].includes(id);
    return {
      char: this.char, copy: this.copies.at(id, code),
      // The newest hundred are kept, far more than anyone would set by hand.
      wrap: { on: reads !== turned, click: () => { this.hold(); const kept = keptAs(list); this.other[list] = turned ? kept.filter((l) => l !== id) : [...kept, id].slice(-100); localStorage.setItem(list, JSON.stringify(this.other[list])); } },
    };
  }
  // How wide a letter of code is, which only drawing some says. It's out of sight.
  ruler(cx) {
    const { mono, mono_md } = cx.theme().typography;
    return div().absolute().top(0).left(0).opacity(0).whitespace_nowrap().font_family(mono).text_size(mono_md.size)
      .on_size_change((size, cx) => { const char = size.width / (settings().zoom ?? 1) / RULER.length; if (Math.abs(char - this.char) > 0.01) { this.char = char; cx.notify(); } }).child(RULER);
  }
}

// ---- scrolling to a piece

// Where each piece starts in its scroll area, then the end. `heights` has what each one's last draw measured.
export function topsOf(heights) {
  const tops = [0];
  for (const height of heights) tops.push(tops.at(-1) + (height ?? 0));
  return tops;
}

// ---- drawing a long page in time

// Herdr cuts off a draw at about 50ms, and a long page on a busy computer takes that. So what's on screen is
// drawn first and the rest while there's time. What didn't fit holds its place, as tall as it was when last
// drawn, until it's drawn again on the way to it.
const ENOUGH = 20, GUESS = 40, LOOK = 60, FEW = 8;

// The pieces in the order to draw them: on screen, not measured as the page is now, then nearest first. `heights` is
// each one's, or undefined, and `views` where the top of the screen is and is going. `seen` is how many are on screen.
export function drawOrder(heights, views, tall, known = (i) => heights[i] != null) {
  const tops = topsOf(heights.map((height) => height ?? GUESS));
  const away = heights.map((_height, i) => Math.min(...views.map((y) => Math.max(0, tops[i] - y - tall, y - tops[i + 1]))));
  const rank = (i) => (away[i] === 0 ? 0 : known(i) ? 2 : 1);
  return { order: [...heights.keys()].sort((a, b) => rank(a) - rank(b) || away[a] - away[b]), seen: away.filter((px) => px === 0).length };
}

export class Pieces {
  constructor() { this.enough = ENOUGH; this.left = null; this.looking = false; this.where = null; }

  // What `make(i)` draws for each piece, and null for one left out. `keep(i)` is one that has to be there.
  // `now()` is each one's height, and `known(i)` whether that's from the page as it is now. A few that aren't are
  // drawn each time even with no time left, so a page that never has any still gets to know them all.
  // `where()` is where the top of the screen is, or null once another page is up.
  draw(cx, motion, { now, known = (i) => now()[i] != null, views, tall, keep, where }, make) {
    const heights = now(), { order, seen } = drawOrder(heights, views, tall, known), made = heights.map(() => null), out = [];
    let few = FEW;
    order.forEach((i, nth) => { if (nth < seen || keep(i) || motion.spent < this.enough || (!known(i) && few-- > 0)) made[i] = make(i); else out.push(i); });
    this.left = out.length ? { out, tall, y: views[0], now, rest: out.some((i) => !known(i)) } : null;
    this.where = where;
    this.look(cx);
    return made;
  }

  // Dragging the scrollbar tells a mod nothing, so while something is left out this looks where the page is.
  // Another page can come up while it waits, so it asks for the one drawn last.
  look(cx) {
    if (!this.left || this.looking || !cx?.timer?.after || checking()) return;
    this.looking = true;
    cx.timer.after(LOOK, (cx) => {
      this.looking = false;
      const y = this.where();
      if (y == null) this.left = null; else if (this.near(y)) cx.notify(); else this.look(cx);
    });
  }
  // Whether the page at `y` needs what was left out. Half a screen early, so it's there before it shows.
  near(y) {
    if (!this.left) return false;
    // What was drawn can have come out shorter since, which brings up what's under it.
    const { out, tall, now, rest } = this.left, tops = topsOf(now()), shows = (room) => out.some((i) => tops[i] < y + tall + room && tops[i + 1] > y - room);
    return rest || shows(0) || (Math.abs(y - this.left.y) > tall / 4 && shows(tall / 2));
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
const GLIDE_LEAST = 140, GLIDE_MOST = 240, GLIDE_FAR = 3000, STEP = 8, LEAD = 30; // LEAD is about a draw, so the first one already moves.
const settling = (part) => 1 - (1 - part) ** 4; // Off at once and slow to stop: "ease-out" is too weak for a way this long.
const LAST = 3; // An area sent to a child that's gone goes to the top, so the child stays for the draws the last step may take to land.
export class Glide {
  constructor() { this.turn = 0; this.goal = null; this.at = new WeakMap(); }
  // Whether it's moving `scroll` now, and the child to draw in it. Call `anchor` once a draw.
  moving(scroll) { return this.goal !== null && this.scroll === scroll; }
  anchor(scroll) {
    const anchor = this.at.get(scroll);
    if (anchor && !this.moving(scroll) && ++anchor.drawn > LAST) this.at.delete(scroll);
    return this.at.get(scroll) ?? null;
  }
  stop() { this.turn++; this.goal = null; }
  // `place` says where to: { item, tops, at }, the place in `tops` to go to, and maybe `down`, how far down the
  // view it lands, which the caller sees to when a step is missed. It's asked at each step, since
  // a picture that comes in moves what's under it. A save can take the place away, and then `at` is null, or it's all null once the page is gone.
  async to(scroll, place, cx) {
    this.stop();
    const turn = this.turn, first = place();
    if (first?.at == null) return;
    if (isStill()) return scrollToTop(scroll, first.tops, first.at, cx);
    const from = scroll.offset().y, tall = scroll.viewport_size().height, began = Date.now() - LEAD;
    const aim = ({ tops, at, down = 0 }) => (this.goal = Math.max(0, Math.min(Math.round(tops[at] - down), scroll.content_size().height - tall)));
    this.scroll = scroll;
    const ms = GLIDE_LEAST + (GLIDE_MOST - GLIDE_LEAST) * Math.min(1, Math.abs(aim(first) - from) / GLIDE_FAR);
    for (let part = 0, tries = 0; part < 1 || (tries++ < 10 && Math.abs(scroll.offset().y - this.goal) > 1);) {
      const now = place();
      if (now?.at == null) {
        // The step before asked for a child by the number it had, so it's asked for by its new one, where it is.
        if (now) { scroll.scroll_to_item(now.item); cx.notify(); }
        this.stop();
        break;
      }
      const gone = Date.now() - began;
      part = gone < 0 ? 1 : Math.min(1, gone / ms); // A clock that was set back would keep it going for as long.
      this.at.set(scroll, { top: Math.round(from + (aim(now) - from) * settling(part)), tall, drawn: 0 });
      scroll.scroll_to_item(now.item);
      cx.notify();
      await cx.sleep(STEP);
      if (this.turn !== turn) break;
    }
    if (this.turn === turn) {
      const missed = Math.abs(scroll.offset().y - this.goal) > 1, last = place();
      this.stop();
      if (missed && last?.at != null && !last.down) return scrollToTop(scroll, last.tops, last.at, cx);
    }
    // Drawn until the child can go, unless another page took this one's place, which lets it go when it's back.
    for (let tries = 0; tries < 10 && this.at.has(scroll) && !this.moving(scroll); tries++) { cx.notify(); await cx.sleep(STEP); }
  }
}
export const scrollAnchor = ({ top, tall }) => div().id("scroll-anchor").absolute().left(0).w(1).top(top).h(tall);
