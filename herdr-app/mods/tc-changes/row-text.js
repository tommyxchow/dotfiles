// One line of code as both views draw it: its syntax colors, the words that changed and any find
// matches, broken into several lines where it's too long.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { changeOf, segments, breakPieces, spotsOf, withSquares, wrapIndent, tokensOf } from "./diff.js";
import { SQUARE, SQUARE_IN, colorSquare } from "./shared/color-square.js";
import { SPOT } from "./shared/color-spots.js";
import { codeColors, lookOf } from "./shared/look.js";
import { codeMark } from "./shared/soft-marks.js";

// A wrapped row draws each of its lines (`breaks`, for `columns` of room) as a line of its own, cut
// and colored as one line would be, the later ones after the line's own indent (wrapIndent's `hang` and `least`), drawn as spaces
// so it lines up in any font. `marks` are find matches in the drawn text, and `picked` is a line on the picked blue.
export function rowText(
  row,
  t,
  height,
  { breaks = null, columns = 0, hang = 0, least = 0, marks = [], picked = false } = {},
) {
  const tokens = tokensOf(row),
    change = changeOf(row),
    spots = spotsOf(row);
  if (tokens.length === 1 && tokens[0].kind === "plain" && !change && !marks.length && !spots.length) {
    // Cut without a "…", as a line with colors is: side by side it goes on, and the bar under it scrolls.
    if (!breaks) return div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().child(row.text);
    const starts = [0, ...breaks],
      indent = " ".repeat(wrapIndent(row.text, columns, hang, least));
    return v_flex()
      .flex_1()
      .min_w(0)
      .children(
        starts.map((at, k) =>
          div()
            .h(height)
            .flex_none()
            .truncate()
            .child((k ? indent : "") + row.text.slice(at, starts[k + 1])),
        ),
      );
  }
  const tinted = picked || row.kind !== " ",
    colors = codeColors(t, tinted); // Once a line, since working it out is slow.
  // A find match lies over any word mark.
  const { lines, found, now } = lookOf(t).marks,
    strong = { fill: lines[row.kind === "+" ? "+" : "-"].word },
    lookFor = ({ match }) => (match === "current" ? now : match ? found : strong);
  const same = (a, b) => Boolean(b) && a.match === b.match && (Boolean(a.match) || a.changed === b.changed);
  const ends = (piece, before, after) => ({ first: !same(piece, before), last: !same(piece, after) });
  // On a word's own mark or a match no syntax color reads, 2 to 3:1 in both themes, so it takes the plain text color.
  const words = (piece, i, all) => {
    const { match, changed, text } = piece,
      color = changed || match ? t.foreground : colors[piece.kind],
      e = div().flex_none().text_color(color);
    if (!changed && !match) return e.child(text);
    return e
      .relative()
      .child(codeMark(lookFor(piece), ends(piece, all[i - 1], all[i + 1])))
      .child(text);
  };
  // A word's own mark goes on behind the square, where that's in the middle of it.
  const draw = (piece, i, all) => {
    if (!piece.square) return [words(piece, i, all)];
    const inside = all[i - 1] && same(piece, all[i - 1]) && (piece.match || piece.changed);
    return [
      div()
        .relative()
        .flex_none()
        .when(Boolean(inside), (e) => e.child(codeMark(lookFor(piece), { first: false, last: false })))
        .child(" ".repeat(SPOT))
        .child(
          colorSquare(t, piece.square)
            .absolute()
            .left(SQUARE_IN)
            .top(Math.round((height - SQUARE) / 2)),
        ),
      words(piece, i, all),
    ];
  };
  // Kept with the line where nothing is found in it, since it's drawn again on each frame of a scroll.
  if (row.pieces?.of !== tokens || row.pieces.change !== change)
    row.pieces = { of: tokens, change, all: withSquares(segments(tokens, change), spots) };
  const pieces = marks.length ? withSquares(segments(tokens, change, marks), spots) : row.pieces.all;
  if (!breaks) return h_flex().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().children(pieces.flatMap(draw));
  const indent = " ".repeat(wrapIndent(row.text, columns, hang, least));
  return v_flex()
    .flex_1()
    .min_w(0)
    .children(
      breakPieces(pieces, breaks).map((line, k) =>
        h_flex()
          .h(height)
          .flex_none()
          .overflow_hidden()
          .whitespace_nowrap()
          .when(k > 0 && Boolean(indent), (e) => e.child(div().flex_none().child(indent)))
          .children(line.flatMap(draw)),
      ),
    );
}

// The green or red behind a changed line.
/** @type {(kind: string, t: Theme) => Color | null} */
export const rowTint = (kind, t) => lookOf(t).marks.lines[kind]?.fill ?? null;
// The same under the pointer, where a line can be pressed. A hover style and not a highlight that moves (motion.js), since a page can have
// hundreds of lines.
/** @type {(kind: string, t: Theme) => Color | null} */
export const rowLit = (kind, t) => lookOf(t).marks.lines[kind]?.over ?? t.hover;
