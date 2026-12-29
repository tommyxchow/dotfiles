// What a tooltip looks like inside, one shape for all of them. A few words are only that. Anything longer is a strong
// first line and, under it, whichever of these it has:
//
//   title          what it's about, in the ink of the page
//   icon, color    a mark before the title, for a status or a kind of thing, in the color it has everywhere
//   keys           the keys that do the same, as caps at the end of the title's line (shortcut.js)
//   ends           short values after the title, each { text, color }, like the lines added and removed
//   code           what's typed or copied letter for letter, like a command or the folder of a file, one or a list
//   under          one line or a list of them, muted: the reason, or what a press does
//   rows           facts to look up, each { label, value }, numbers with their ends on one line, with a `mark`, an element as large as an icon, before the label, a `color`, or an
//                  `icon` in that color before the value
//   looks          what asks for a title that isn't known yet, `(cx, still)`, once the pointer has rested on it (tip.js)
//   picture        { wide, tall, draw(t, up) }, over the words, for what moving explains better than they do
//   lesson         { name, under, picture }, what it teaches, which shows until two reads or presses (lessons.js)
//
// It ends where a hover card begins (hover-card.js). A tooltip is about one control, has nothing to press in it and goes with the
// pointer. What has more than about four facts, or a link, is a card. Both have the same type, edge and
// room around the words, and a tooltip keeps the smaller corner and shadow, being the smaller thing. It opens over a card too, so in dark
// its fill is a step lighter (`tipFill`).

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { CODE_TEXT, codeWords, codeWordsPx } from "./code-font.js";
import { figures, figuresPx } from "./figures.js";
import { taught } from "./lessons.js";
import { evenLines, textPx } from "./lines.js";
import { ICON, ROW, TEXT, cardWidth, inkOn, lookOf, nested, raised, tipFill, typeSize, textStyle } from "./look.js";
import { uiFont } from "./interface-font.js";

// The room beside and over the words: tight round a few of them, and nearly a card's round more.
const PILL_X = 9,
  FACE_X = 12,
  FACE_Y = 8;
// The widest line of words. About 45 letters is as long as one is still taken in at a glance.
export const LINE = cardWidth.tip;
const LINE_TALL = 18;
// Between the title and what's under it, and between two facts.
const NEXT_LINE = 4,
  NEXT_ROW = 3;
// After a mark, and between a fact's name and the fact.
const MARK_GAP = 6,
  COLUMN = 14;
// A key: as tall as the line it's in, so a tooltip with one is no taller than one without.
const CAP = 18,
  CAP_X = 5,
  CAP_GAP = 3,
  KEYS_GAP = 10,
  CAP_IN = 4;
// About seven lines, past which it would cover what it's about. Beside that it covers nothing of it, and has far more.
const MOST = 360,
  MOST_ASIDE = 1200;
// It's one allowance for all its parts, in the order they're asked for, so two long ones don't make it twice as tall. What would get
// only a word or two is left out.
const LEAST = 20;
function shortener(most) {
  let left = most;
  return (words) => {
    const letters = [...String(words)],
      room = left;
    left -= letters.length;
    if (letters.length <= room) return String(words);
    return room < LEAST ? "" : `${letters.slice(0, room).join("").trimEnd()}…`;
  };
}

// A long text that came as plain words has its first sentence as the title, so there's something to read first.
function parted(tip) {
  if (typeof tip !== "string" || tip.includes("\n") || textPx(tip, TEXT) <= LINE) return tip;
  const [, title, under] = tip.match(/^(.{6,}?[\p{Ll}\d]{2}[.?!]) (["'(]?\p{Lu}.*)$/u) ?? [];
  return title && textPx(title, TEXT) <= 2 * LINE ? { title, under } : tip;
}
// Words as an object, whatever they came as. A list's empty lines are left out, so a caller can put a condition in one.
const given = (tip) => (typeof tip === "object" && tip ? tip : { title: tip });
const listOf = (some) => [some].flat().filter(Boolean);
// All of it as text, for a screen reader and a test. A lesson stays in it: heard, it covers nothing.
export function saysOf(tip) {
  if (typeof tip === "string") return tip;
  const { title, keys = [], ends = [], under, code, rows = [] } = given(taught(tip, true));
  return [
    [title, ...ends.map(({ text }) => text), keys.length && `(${keys.join(" ")})`].filter(Boolean).join(" "),
    ...listOf(code),
    ...listOf(under),
    ...rows.map(({ label, value }) => [label, value].filter(Boolean).join(" ")),
  ]
    .filter(Boolean)
    .join("\n");
}

const capPx = (key) => Math.max(CAP, textPx(key, typeSize.small) + 2 * CAP_X);
const keysPx = (keys) => keys.reduce((sum, key) => sum + capPx(key) + CAP_GAP, KEYS_GAP - CAP_GAP);
const cap = (t, key, radius) =>
  h_flex()
    .h(CAP)
    .min_w(CAP)
    .px(CAP_X)
    .flex_none()
    .items_center()
    .justify_center()
    .rounded(radius)
    .bg(lookOf(t).key)
    .text_size(typeSize.small)
    .text_color(inkOn(t, t.muted, lookOf(t).key, tipFill(t)))
    .child(key);

// A tooltip measured and ready to draw: how wide and tall it comes out, and `boxed`, which draws it on an element. `draws` gives what
// stands on a line in place of its words, and `adds` how much wider that is, in all or for the words it's given (session-line.js). `up` is false until it shows, for a
// picture that moves once as it comes. `least` is the room its words take however short they are, for one whose words can still change.
//
// It's drawn inside what it names, and Herdr hands that one's text styles down: a name that doesn't wrap, or is cut with
// "…", would do the same to its tooltip, and nothing takes a "…" off again. So the lines are broken here, each short enough
// that neither shows.
export function faceOf(
  t,
  tip,
  /** @type {{ draws?: (words: string) => Iterable<import("gpui-kit").NativeElement>, adds?: number | ((words: string) => number), least?: number, aside?: boolean }} */
  { draws = null, adds = 0, least = 0, aside = false } = {},
) {
  const {
    title,
    icon,
    color,
    keys = [],
    ends = [],
    under,
    code,
    rows = [],
    picture = null,
    whole = false, // For what was cut short in its place, like a long line to paste, which nothing else shows.
  } = given(draws ? tip : parted(tip));
  const lead = icon ? ICON + MARK_GAP : 0,
    tail = (keys.length ? keysPx(keys) : 0) + ends.reduce((sum, { text }) => sum + MARK_GAP + textPx(text, TEXT), 0);
  const short = shortener(aside || whole ? MOST_ASIDE : MOST),
    more = (words) => (typeof adds === "function" ? adds(words) : adds),
    broken = (words, room) =>
      short(words)
        .split("\n")
        .flatMap((line) => evenLines(line, TEXT, room - more(line)));
  const most = Math.max(LINE, picture?.wide ?? 0),
    heads = title ? broken(title, most - lead - tail) : [],
    marked = rows.some((row) => row.icon) ? ICON + MARK_GAP : 0, // So the values line up where only some have one.
    values = rows.map(({ value }) => short(value ?? "")),
    codes = listOf(code).flatMap((words) => evenLines(short(words), CODE_TEXT, most - lead, codeWordsPx)),
    unders = listOf(under).flatMap((words) => broken(words, most - lead));
  const name = Math.max(0, ...rows.map(({ label, mark }) => (mark ? ICON + MARK_GAP : 0) + textPx(label, TEXT))),
    facts = rows.map((row, i) => ({ ...row, lines: evenLines(values[i], TEXT, most - lead - name - COLUMN - marked) }));
  // Numbers are compared by their ends, so they share the right edge, in digits of one width. Facts in words, or with a sign before
  // them, are read from their start and share that.
  const counted =
    !marked && facts.some(({ lines }) => /\d/.test(lines[0] ?? "")) && facts.every(({ lines }) => lines.length <= 1);
  const factPx = counted ? (line) => figuresPx(line, TEXT) : (line) => textPx(line, TEXT);
  // A few words, or a name with its keys, are a pill as tall as a button. The rest have room around them.
  const pill = heads.length === 1 && !unders.length && !codes.length && !rows.length && !picture;
  const px = (lines) => Math.max(0, ...lines.map((line) => textPx(line, TEXT) + more(line)));
  const wide = Math.max(
    least,
    lead + px(heads) + tail,
    lead + px(unders),
    lead + Math.max(0, ...codes.map(codeWordsPx)),
    rows.length ? lead + name + COLUMN + marked + Math.max(...facts.flatMap(({ lines }) => lines.map(factPx))) : 0,
    picture?.wide ?? 0,
  );
  const plain = heads.length + unders.length + codes.length,
    tall =
      plain * LINE_TALL +
      (heads.length && unders.length + codes.length ? NEXT_LINE : 0) +
      facts.reduce((sum, { lines }, i) => sum + lines.length * LINE_TALL + (i || heads.length ? NEXT_ROW : 0), 0) +
      (picture ? picture.tall + FACE_X : 0);
  // The last key stands as far from the end as from the line over it.
  const start = pill ? PILL_X : FACE_X,
    end = pill && keys.length ? CAP_IN : start,
    down = pill ? (ROW - LINE_TALL) / 2 - 1 : FACE_Y;

  // With only a title there's nothing for it to stand out from.
  const strong = !pill && unders.length + codes.length + rows.length > 0;
  const fill = tipFill(t),
    ink = (color) => inkOn(t, color, fill);
  const line = (words) => (draws ? h_flex().children(draws(words)) : div().child(words));
  const words = (lines, look) => v_flex().children(lines.map((one) => look(line(one))));
  const head = () =>
    h_flex()
      .items_start()
      .when(Boolean(icon), (el) =>
        el.child(
          h_flex()
            .h(LINE_TALL)
            .mr(MARK_GAP)
            .flex_none()
            .items_center()
            .child(
              svg(icon)
                .size(ICON)
                .text_color(ink(color ?? t.muted)),
            ),
        ),
      )
      .child(words(heads, (el) => el.text_color(t.foreground).when(strong, textStyle.label)))
      .children(
        ends.map(({ text, color: its }) =>
          div()
            .ml(MARK_GAP)
            .flex_none()
            .text_color(ink(its ?? t.muted))
            .child(text),
        ),
      )
      .when(keys.length > 0, (el) =>
        el.child(
          h_flex()
            .ml(KEYS_GAP)
            .gap(CAP_GAP)
            .flex_none()
            .children(keys.map((key) => cap(t, key, nested(lookOf(t).corner, CAP_IN + 1)))),
        ),
      );
  const fact = ({ label, mark, icon: sign, color: its, lines }) =>
    h_flex()
      .items_start()
      .child(
        h_flex()
          .w(name + COLUMN)
          .flex_none()
          .items_center()
          .text_color(ink(t.muted))
          .when(Boolean(mark), (el) => el.child(div().mr(MARK_GAP).flex_none().child(mark)))
          .child(label),
      )
      .when(marked > 0, (el) =>
        el.child(
          h_flex()
            .w(marked)
            .h(LINE_TALL)
            .flex_none()
            .items_center()
            .children(
              sign
                ? [
                    svg(sign)
                      .size(ICON)
                      .text_color(ink(its ?? t.muted)),
                  ]
                : [],
            ),
        ),
      )
      .child(
        v_flex()
          .when(counted, (el) => el.flex_1())
          .children(
            lines.map((one) =>
              (counted ? h_flex().justify_end().child(figures(one, TEXT)) : div().child(one)).text_color(
                ink(its ?? t.foreground),
              ),
            ),
          ),
      );
  const inside = (up = true) =>
    v_flex()
      .when(Boolean(picture), (el) =>
        el.child(
          div()
            .mt(FACE_X - FACE_Y)
            .mb(FACE_Y)
            .child(picture.draw(t, up)),
        ),
      )
      .when(heads.length > 0, (el) => el.child(head()))
      .when(unders.length + codes.length > 0, (el) =>
        el.child(
          v_flex()
            .when(heads.length > 0, (e) => e.mt(NEXT_LINE))
            .pl(lead)
            .when(codes.length > 0, (e) =>
              e.child(
                v_flex()
                  .text_color(ink(heads.length ? t.muted : t.foreground))
                  .map(codeWords())
                  .children(codes.map((one) => div().child(one))),
              ),
            )
            .child(words(unders, (one) => one.text_color(ink(t.muted)))),
        ),
      )
      .children(
        facts.map((row, i) =>
          div()
            .mt(i || heads.length ? NEXT_ROW : 0)
            .pl(lead)
            .child(fact(row)),
        ),
      );
  const { corner, rim } = lookOf(t);
  const boxed = (up) => (el) =>
    el
      .min_h(ROW)
      .when(least > 0, (e) => e.w(wide + start + end + 2))
      .pl(start)
      .pr(end)
      .py(down)
      .rounded(corner)
      .border_1()
      .border_color(rim)
      .bg(fill)
      .map(raised.tip)
      .font_family(uiFont())
      .text_size(TEXT)
      .line_height(`${LINE_TALL}px`)
      .text_color(t.foreground)
      .map(textStyle.detail)
      .whitespace_normal()
      .text_decoration_0()
      .child(inside(up));
  return { wide: wide + start + end + 2, tall: Math.max(ROW, tall + 2 * down + 2), boxed };
}

// ---- the kinds that several panels have

// A file by its name, with the folder under it, and its old path where it was moved or renamed. `under` is what else there is to say.
export function pathTip(path, was = null, under = null) {
  const cut = path.lastIndexOf("/") + 1,
    name = path.slice(cut) || path,
    folder = cut > 0 && cut < path.length ? path.slice(0, cut - 1) : null;
  return folder || was || under ? { title: name, code: [folder, was && `was ${was}`], under } : name;
}
