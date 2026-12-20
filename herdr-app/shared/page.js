// Draws a Markdown file as a page, in Docs' look, for every mod that shows one. markdown.js turns
// the text into pieces; each is drawn on its own, as a direct child of one scroll area, since
// Herdr's markdown text can't draw images or jump to a heading.

import { div, svg, image, PathBuilder } from "gpui-kit";
import { h_flex, v_flex, TextView, Scrollbar } from "gpui-base";
import { layoutOptions } from "herdr";
import { listOf, columnsIn, manyColumns, literal } from "./markdown.js";
import { TEXT, RADIUS, ICON } from "./look.js";

// Where a full line holds about 80 characters, the most that reads comfortably. Text is 16 to
// read, 14 in tables and code, 18 and 22 in headings, and 30 in a title, 24 in a narrow pane.
export const TEXT_WIDTH = 600;
export const titleSize = (width) => (width < 560 ? 24 : 30);

// The fonts Settings > Look offers for a page's text (make-layout.mjs). Figtree is the page's own.
// Each has what it's called and its family.
export const FONTS = { figtree: ["Figtree", "Figtree"], libron: ["Libron", "Libron H"] };
// A table column on average narrower than LEAST breaks ten-letter words, so the table takes FAIR
// for each, what six get beside a session on half of the 4K screen, and scrolls sideways.
const COLUMN_LEAST = 90, COLUMN_FAIR = 120;
// A picture over this many pixels wide goes past the text's edge by itself. The text's column would
// draw it at under half its size, where 16px words in it are under 8. In the plans folder that's
// the comparison sheets and whole-window shots, from 1868 up; the rest, up to 1200, read well inside it.
const WIDE_IMAGE = 2 * TEXT_WIDTH;
const AROUND_IMAGE = 150; // What a wide picture leaves of the page's height: the toolbar, the answers bar and some air.

// Herdr draws a table and a code block with square corners and has no setting for it, so each
// corner is painted over with the page's color and a rounded edge goes on top, in place of the square
// one, which is cut off: Herdr's border color is see-through, so a line over another is stronger
// than the corners. The edge is drawn twice to stand out. Herdr's `window` shadows the global one.
const ROUND = 8, corner = (x, y) => PathBuilder.fill().move_to(x, y).line_to(x ? 0 : "100%", y).curve_to(x, y ? 0 : "100%", x, y).close().build();
const CORNERS = [["top", "left", corner(0, 0)], ["top", "right", corner("100%", 0)], ["bottom", "right", corner("100%", "100%")], ["bottom", "left", corner(0, "100%")]];
const edges = (t) => [0, 1].map(() => div().absolute().top(0).left(0).size_full().rounded(ROUND).border_1().border_color(t.border));
const rounded = (t, child) => div().relative().child(div().overflow_hidden().child(div().m(-1).child(child)))
  .children(CORNERS.map(([y, x, shape]) => div().absolute()[y](0)[x](0).size(ROUND).child(globalThis.window.paint_path(shape, t.background).size_full())))
  .children(edges(t));

// An image no wider than `width`, its height set from the file where that could be read.
const drawn = (path, size, width) => {
  if (!size) return image(path).max_w(width);
  const w = Math.min(size.width, width);
  return image(path).w(w).h(Math.round((w * size.height) / size.width));
};

// How wide an image's box is, and how far it starts before the text. A wide one takes the room a
// table of many columns does, up to its real size and as far as all of it still fits in the pane.
// It's centered on the text, and moves off that only as far as the pane's edge makes it.
export function imageBox(size, { column, reach = 0, past = 0, right = past, height }) {
  if (!size || size.width <= WIDE_IMAGE) return { wide: column, out: 0 };
  const fits = Math.floor((height - AROUND_IMAGE) * size.width / size.height);
  const wide = Math.max(column, Math.min(reach + column + right, size.width + 2, fits));
  return { wide, out: Math.min(reach, Math.max(wide - column - right, Math.round((wide - column) / 2))) };
}

// A title or heading, drawn as text Herdr can mark only while it has a match.
export function markedWords(id, text, found) {
  if (!found.length) return text;
  return found.reduce((el, [from, to, color]) => el.highlight_range(literal(text.slice(0, from)).length, literal(text.slice(0, to)).length, color), TextView.markdown(`${id}-found`, literal(text)));
}

// The header block of a file, as its names and what each says.
const front = (t, rows, width) => v_flex().relative().text_size(TEXT).line_height(1.5)
  .children(rows.map(([name, value], i) => h_flex().items_start().px(10).py(7).gap(12).when(i > 0, (e) => e.border_t(1).border_color(t.border))
    .child(div().w(width < 400 ? 80 : 110).flex_none().text_color(t.dim).child(name)).child(div().flex_1().min_w(0).text_color(t.muted).child(value))))
  .children(edges(t));

// One piece of a page. `across` is the text's `column`, how far a table of many columns may go past
// it, `reach` to the left and `past` to the right, and the pane's `height`, which a wide picture has to
// fit in. The picture goes as far right as `right`, where that isn't `past`. A table too wide for all
// that scrolls sideways, from `left` before the text, the pane's edge, to `bleed` after it. The last argument is what the mod adds:
// - `onLink(url, cx)`, and `picture(block)` with an image's { path, size, loading }, which a click opens with `openPicture`
// - `fresh` tints a heading or an image as changed, `marks` and `found` are [from, to, color] in the piece's text
// - `copy`, { on, done, over, click } draws a heading's link button
export function drawPiece(t, id, blocks, index, across, { onLink, picture, openPicture, fresh = false, marks = [], found = [], copy = null }) {
  const block = blocks[index], { column: width, reach = 0, past = 0, left = reach, bleed = left } = across;
  if (block.kind === "front") return div().w(width).pt(12).pb(12).child(front(t, block.rows, width));
  if (block.kind === "h2" || block.kind === "h3") {
    const big = block.kind === "h2";
    const el = div().w(width).pt(big ? (index ? 36 : 12) : 20).pb(big ? 5 : 1).text_size(big ? 22 : 18).line_height(big ? 1.25 : 1.3).font_semibold().text_color(t.foreground);
    // A heading is tinted behind its words, like changed text.
    const words = div().min_w(0).px(fresh ? 4 : 0).ml(fresh ? -4 : 0).rounded(3).when(fresh, (e) => e.bg(`${t.working}33`)).child(markedWords(id, block.text, found));
    if (!copy) return el.child(h_flex().child(words));
    return el.child(h_flex().id(`heading-${id}`).items_center().gap(4).on_hover(copy.over).child(words).child(linkButton(t, `link-${id}`, copy)));
  }
  if (block.kind === "image") {
    const { path, size, loading } = picture(block);
    if (!path) return div().w(width).py(8).text_size(16).text_color(t.dim).child(loading ? "Loading image…" : `Couldn't show the image ${block.alt ? `“${block.alt}”` : block.src}.`);
    const { wide, out } = imageBox(size, across);
    return div().id(`image-${id}`).ml(-out).py(12).when(Boolean(openPicture), (e) => e.cursor_pointer().on_click((_e, cx) => { openPicture({ path, size, alt: block.alt }); cx.notify(); }))
      // The edge keeps a dark screenshot from melting into a dark page.
      .child(h_flex().child(div().flex_none().rounded(8).border_1().border_color(fresh ? t.working : t.border).child(drawn(path, size, wide - 2).rounded(7))));
  }
  const text = [...marks, ...found].reduce((el, mark) => el.highlight_range(...mark), TextView.markdown(id, block.text).selectable(true).on_link_click(onLink));
  const wide = block.kind !== "text", many = manyColumns(block);
  // Items of one list sit closer together than paragraphs do.
  const inList = (other) => block.kind === "text" && other?.kind === "text" && listOf(block.text) && listOf(block.text) === listOf(other.text);
  const space = (other) => (wide ? 12 : inList(other) ? 5 : 9);
  const picked = layoutOptions().docs_font, font = !wide && picked !== "figtree" && FONTS[picked]?.[1];
  const room = many ? reach + width + past : width, columns = columnsIn(block), full = columns && room / columns < COLUMN_LEAST ? columns * COLUMN_FAIR : 0;
  // It runs to the pane's edges, so the cut shows there's more. Both ways are its own to scroll,
  // with nothing to scroll down, or Herdr would turn a wheel over it sideways.
  if (full) return div().relative().ml(-left).w(left + width + bleed).child(div().id(`table-${id}`).w_full().overflow_scroll().pt(12).pb(14)
    .child(div().w(left + full + left).px(left).text_size(14).line_height(1.6).text_color(t.foreground).child(rounded(t, text))))
    .child(Scrollbar.horizontal(`table-${id}`).mode("always").absolute().inset_0());
  return div().when(Boolean(font), (e) => e.font_family(font)).ml(many ? -reach : 0).w(room).pt(space(blocks[index - 1])).pb(space(blocks[index + 1])).text_size(wide ? 14 : 16).line_height(1.6).text_color(t.foreground).child(wide ? rounded(t, text) : text);
}

// It keeps its place while hidden, so a heading never moves as the pointer comes.
function linkButton(t, id, { on, done, click }) {
  return div().id(id).size(24).flex_none().flex().items_center().justify_center().rounded(RADIUS).cursor_pointer().opacity(on || done ? 1 : 0)
    .text_color(done ? t.ansi2 : t.dim).tooltip(done ? "Copied" : "Copy a link to this section")
    .hover((s) => s.bg(t.hover).text_color(done ? t.ansi2 : t.foreground)).active((s) => s.bg(t.selected))
    .on_click((_e, cx) => { cx.stop_propagation(); click(cx); cx.notify(); })
    .child(svg(done ? "mods/tc-docs/check.svg" : "mods/tc-docs/link.svg").size(ICON));
}

// The heading the pointer is on and the one just copied, for `copy` above. One for each page.
const COPIED_MS = 1500; // Long enough to see the check, short enough to copy the next one.
export class SectionLinks {
  constructor(textOf) { this.textOf = textOf; this.over = null; this.copied = null; }
  at(id, block) {
    return {
      on: this.over === id, done: this.copied === id,
      over: (over, cx) => { if (over) this.over = id; else if (this.over === id) this.over = null; cx.notify(); },
      click: (cx) => {
        cx.write_to_clipboard(this.textOf(block));
        this.copied = id;
        cx.spawn(async (cx) => { await cx.sleep(COPIED_MS); if (this.copied === id) this.copied = null; cx.notify(); });
      },
    };
  }
}

// ---- scrolling to a piece

// Where each piece starts in its scroll area, then the end. `heights` has what each one's last draw measured.
export function topsOf(heights) {
  const tops = [0];
  for (const height of heights) tops.push(tops.at(-1) + (height ?? 0));
  return tops;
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
