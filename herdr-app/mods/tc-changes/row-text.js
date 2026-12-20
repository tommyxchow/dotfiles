// One line of code as both views draw it: its syntax colors, the words that changed and any find
// matches, broken into several lines where it's too long.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { changeOf, segments, breakPieces, wrapIndent } from "./diff.js";

// Files' syntax palette, so a diff reads like the file preview beside it.
const tokenColor = (kind, t) => ({ keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 }[kind] ?? t.foreground);

// A wrapped row draws each of its lines (`breaks`, for `columns` of room) as a line of its own, cut
// and colored as one line would be, the later ones after the line's own indent (wrapIndent's `hang` and `least`), drawn as spaces
// so it lines up in any font. `marks` are find matches in the drawn text.
export function rowText(row, t, height, { breaks = null, columns = 0, hang = 0, least = 0, marks = [] } = {}) {
  const tokens = row.tokens ?? [{ text: row.text, kind: "plain" }], change = changeOf(row);
  if (tokens.length === 1 && tokens[0].kind === "plain" && !change && !marks.length) {
    if (!breaks) return div().flex_1().min_w(0).truncate().child(row.text);
    const starts = [0, ...breaks], indent = " ".repeat(wrapIndent(row.text, columns, hang, least));
    return v_flex().flex_1().min_w(0).children(starts.map((at, k) => div().h(height).flex_none().truncate().child((k ? indent : "") + row.text.slice(at, starts[k + 1]))));
  }
  const strong = row.kind === "+" ? t.ansi2 + "66" : t.ansi1 + "4d";
  // Find matches in the editor's yellow, over any word mark; the current one stronger, with its
  // text in ansi0, the theme's darkest, since the background color reads poorly on it in light.
  const found = { match: t.ansi3 + "55", current: t.ansi3 + "e0" };
  const draw = (piece) => div().flex_none().text_color(piece.match === "current" ? t.ansi0 : tokenColor(piece.kind, t))
    .when(piece.changed, (e) => e.bg(strong).rounded(2)).when(Boolean(piece.match), (e) => e.bg(found[piece.match]).rounded(2)).child(piece.text);
  const pieces = segments(tokens, change, marks);
  if (!breaks) return h_flex().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().children(pieces.map(draw));
  const indent = " ".repeat(wrapIndent(row.text, columns, hang, least));
  return v_flex().flex_1().min_w(0).children(breakPieces(pieces, breaks).map((line, k) =>
    h_flex().h(height).flex_none().overflow_hidden().whitespace_nowrap()
      .when(k > 0 && Boolean(indent), (e) => e.child(div().flex_none().child(indent))).children(line.map(draw))));
}

// The green or red behind a changed line.
export const rowTint = (kind, t) => (kind === "+" ? t.ansi2 + "2e" : kind === "-" ? t.ansi1 + "24" : null);
