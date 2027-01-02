// What a tooltip looks like inside, one shape for all of them. A few words are only that. Anything longer is a strong
// first line and, under it, whichever of these it has:
//
//   title          what it's about, in the ink of the page
//   icon, color    a mark before the title, for a status or a kind of thing, in the color it has everywhere
//   keys           the keys that do the same, as caps at the end of the title's line (shortcut.js)
//   ends           short values after the title, each { text, color }, like the lines added and removed
//   code           what's typed or copied letter for letter, like a command or the folder of a file, one or a list
//   under          one line or a list of them, muted: the reason, or what a press does. One can be { text, color, mark }, with a `mark` before it that's
//                  { wide, draw(t) } and as tall as a line, like the five steps
//   beside         { wide, tall, draw(t) }, a small picture at the left of all the words, like who it's about
//   pixel          set for one that's among the pixel animals, which is in their letters and frame (pixel-face.js). For a title and what's under it
//   onlyRead       set for one with nothing in it to select or copy, which then has no button for that
//   rows           facts to look up, each { label, value }, numbers with their ends on one line, with a `mark`, an element as large as an icon, before the label, a `color`, or an
//                  `icon` in that color before the value
//   looks          what asks for a title that isn't known yet, `(cx, still)`, once the pointer has rested on it (tip.js)
//   picture        { wide, tall, draw(t, up) }, over the words, for what moving explains better than they do
//   lesson         { name, under, picture }, what it teaches, which shows until two reads or presses (lessons.js)
//
// `rich` turns structured previews into hover cards. Short hints and previews share the same type, edge and
// room around the words, and a tooltip keeps the smaller corner and shadow, being the smaller thing. It opens over a card too, so in dark
// its fill is a step lighter (`tipFill`).

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { CODE_TEXT, codeWords, codeWordsPx } from "./code-font.js";
import { figures, figuresPx } from "./figures.js";
import { taught } from "./lessons.js";
import { selectable, copyMark } from "./select.js";
import { evenLines, textPx } from "./lines.js";
import { ICON, ROW, TEXT, cardWidth, inkOn, lookOf, nested, raised, tipFill, typeSize, textStyle } from "./look.js";
import { uiFont } from "./interface-font.js";
import { pixelBox, pixelType } from "./pixel-face.js";
import { windowRoom } from "./place.js";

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
const textOf = (line) => line?.text ?? line;
// Only the caller knows whether words are a path or command.
export function rich(tip) {
  const { title, under, rows, ends, picture, code } = given(tip);
  const lines = [title, ...listOf(under).map(textOf)].filter(Boolean);
  return Boolean(
    tip?.copy ||
    rows?.length ||
    ends?.length ||
    picture ||
    listOf(code).length ||
    lines.length > 2 ||
    lines.some((line) => String(line).includes("\n")),
  );
}
// All of it as text, for a screen reader and a test. A lesson stays in it: heard, it covers nothing.
export function saysOf(tip) {
  if (typeof tip === "string") return tip;
  const { title, keys = [], ends = [], under, code, rows = [] } = given(taught(tip, true));
  return [
    [title, ...ends.map(({ text }) => text), keys.length && `(${keys.join(" ")})`].filter(Boolean).join(" "),
    ...listOf(code),
    ...listOf(under).map(textOf),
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
  /** @type {{ draws?: (words: string, read?: Function) => Iterable<import("gpui-kit").NativeElement>, adds?: number | ((words: string) => number), least?: number, aside?: boolean, preview?: string, view?: ReturnType<typeof windowRoom> }} */
  { draws = null, adds = 0, least = 0, aside = false, preview = null, view = windowRoom() } = {},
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
    beside = null,
    pixel = false,
    whole = false, // For what was cut short in its place, like a long line to paste, which nothing else shows.
  } = given(draws ? tip : parted(tip));
  const type = pixel ? pixelType() : { family: uiFont(), size: TEXT, px: (words) => textPx(words, TEXT) };
  const lead = icon ? ICON + MARK_GAP : 0,
    aboutPx = beside ? beside.wide + FACE_X : 0,
    tail = (keys.length ? keysPx(keys) : 0) + ends.reduce((sum, { text }) => sum + MARK_GAP + textPx(text, TEXT), 0);
  // At the edge of a window use the box's full measure, without the slack evenLines allows between words.
  const most = Math.max(Math.min(LINE, view.right - view.left - 2 * (FACE_X + 1)) - aboutPx, picture?.wide ?? 0),
    measure = most < LINE || pixel ? type.px : undefined,
    short = shortener(aside || whole ? MOST_ASIDE : MOST),
    more = (words) => (typeof adds === "function" ? adds(words) : adds),
    broken = (words, room) =>
      words.split("\n").flatMap((line) => evenLines(line, type.size, room - more(line), measure)),
    heading = title ? short(title) : "",
    heads = title ? broken(heading, most - lead - tail) : [],
    marked = rows.some((row) => row.icon) ? ICON + MARK_GAP : 0, // So the values line up where only some have one.
    values = rows.map(({ value }) => short(value ?? "")),
    commands = listOf(code).map(short),
    codes = commands.flatMap((words) => evenLines(words, CODE_TEXT, most - lead, codeWordsPx)),
    notes = listOf(under).map((one) => {
      const { text, color, mark } = typeof one === "object" ? one : { text: one, color: null, mark: null },
        by = mark ? mark.wide + MARK_GAP : 0,
        said = short(text);
      return { said, color, mark, by, lines: broken(said, most - lead - by) };
    }),
    reasons = notes.map(({ said }) => said),
    unders = notes.flatMap(({ lines }) => lines);
  const name = Math.max(0, ...rows.map(({ label, mark }) => (mark ? ICON + MARK_GAP : 0) + textPx(label, TEXT))),
    facts = rows.map((row, i) => ({
      ...row,
      value: values[i],
      lines: evenLines(values[i], TEXT, most - lead - name - COLUMN - marked, measure),
    }));
  // Numbers are compared by their ends, so they share the right edge, in digits of one width. Facts in words, or with a sign before
  // them, are read from their start and share that.
  const counted =
    !marked && facts.some(({ lines }) => /\d/.test(lines[0] ?? "")) && facts.every(({ lines }) => lines.length <= 1);
  const factPx = counted ? (line) => figuresPx(line, TEXT) : (line) => textPx(line, TEXT);
  // A few words, or a name with its keys, are a pill as tall as a button. The rest have room around them.
  const pill = heads.length === 1 && !unders.length && !codes.length && !rows.length && !picture;
  const px = (lines) => Math.max(0, ...lines.map((line) => type.px(line) + more(line)));
  const wide = Math.max(
    Math.min(least, most),
    lead + px(heads) + tail,
    lead + Math.max(0, ...notes.map(({ by, lines }) => by + px(lines))),
    lead + Math.max(0, ...codes.map(codeWordsPx)),
    rows.length ? lead + name + COLUMN + marked + Math.max(...facts.flatMap(({ lines }) => lines.map(factPx))) : 0,
    picture?.wide ?? 0,
  );
  const plain = heads.length + unders.length + codes.length,
    wordsTall =
      plain * LINE_TALL +
      (heads.length && unders.length + codes.length ? NEXT_LINE : 0) +
      facts.reduce((sum, { lines }, i) => sum + lines.length * LINE_TALL + (i || heads.length ? NEXT_ROW : 0), 0) +
      (picture ? picture.tall + FACE_X : 0),
    tall = Math.max(wordsTall, beside?.tall ?? 0);
  // The last key stands as far from the end as from the line over it.
  const start = pill ? PILL_X : FACE_X,
    end = pill && keys.length ? CAP_IN : start,
    down = pill ? (ROW - LINE_TALL) / 2 - 1 : FACE_Y;

  // With only a title there's nothing for it to stand out from.
  const strong = !pill && !pixel && unders.length + codes.length + rows.length > 0;
  const fill = tipFill(t),
    ink = (color) => inkOn(t, color, fill);
  let part = 0;
  const read = (words, color) => (preview ? selectable(`${preview}-text-${part++}`, String(words), color) : words);
  // Measure the wraps above, but give selection the original line, including its spaces.
  const words = (lines, color, strong = false) => {
    const piece = (one) => read(one, color);
    return v_flex()
      .min_w(0)
      .children(
        lines.map((one) =>
          (draws ? h_flex().children(draws(one, preview ? piece : null)) : div().child(piece(one)))
            .text_color(color)
            .when(strong, textStyle.label),
        ),
      );
  };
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
      .child(words(preview ? [heading] : heads, t.foreground, strong))
      .children(
        ends.map(({ text, color: its }) =>
          div()
            .ml(MARK_GAP)
            .flex_none()
            .text_color(ink(its ?? t.muted))
            .child(read(text, ink(its ?? t.muted))),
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
  const note = ({ said, color: its, mark, by, lines }) =>
    h_flex()
      .items_start()
      .when(Boolean(mark), (el) => el.child(h_flex().w(by).h(LINE_TALL).flex_none().items_center().child(mark.draw(t))))
      .child(words(preview ? [said] : lines, ink(its ?? t.muted)));
  const fact = ({ label, mark, icon: sign, color: its, lines, value }) =>
    h_flex()
      .items_start()
      .child(
        h_flex()
          .w(name + COLUMN)
          .flex_none()
          .items_center()
          .text_color(ink(t.muted))
          .when(Boolean(mark), (el) => el.child(div().mr(MARK_GAP).flex_none().child(mark)))
          .child(read(label, ink(t.muted))),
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
            (preview ? [value] : lines).map((one) =>
              (counted
                ? h_flex()
                    .justify_end()
                    .child(preview ? read(one, ink(its ?? t.foreground)) : figures(one, TEXT))
                : div().child(read(one, ink(its ?? t.foreground)))
              ).text_color(ink(its ?? t.foreground)),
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
                  .children(
                    (preview ? commands : codes).map((one) =>
                      div().child(read(one, ink(heads.length ? t.muted : t.foreground))),
                    ),
                  ),
              ),
            )
            .map((e) =>
              notes.some(({ color, mark }) => color || mark)
                ? e.children(notes.map(note))
                : e.child(words(preview ? reasons : unders, ink(t.muted))),
            ),
        ),
      )
      .children(
        facts.map((row, i) =>
          div()
            .mt(i || heads.length ? NEXT_ROW : 0)
            .pl(lead)
            .child(fact(row)),
        ),
      )
      .when(Boolean(preview), (el) =>
        el.child(
          h_flex()
            .justify_end()
            .children(
              copyMark(
                t,
                `${preview}-copy`,
                () => tip.copy ?? (listOf(code).length ? listOf(code).join("\n") : saysOf(tip)),
                true,
              ),
            ),
        ),
      );
  const { corner, rim } = lookOf(t);
  const boxed = (up) => (el) =>
    el
      .min_h(ROW)
      .when(least > 0 || Boolean(preview), (e) => e.w(aboutPx + wide + start + end + 2))
      .pl(start)
      .pr(end)
      .py(down)
      .map((e) =>
        pixel
          ? e.relative().children(pixelBox(t))
          : e.rounded(corner).border_1().border_color(rim).bg(fill).map(raised.tip),
      )
      .font_family(type.family)
      .text_size(type.size)
      .line_height(`${LINE_TALL}px`)
      .text_color(t.foreground)
      .map(textStyle.detail)
      .whitespace_normal()
      .text_decoration_0()
      .child(beside ? h_flex().items_start().gap(FACE_X).child(beside.draw(t)).child(inside(up)) : inside(up));
  return {
    wide: aboutPx + wide + start + end + 2,
    tall: Math.max(ROW, tall + 2 * down + 2 + (preview ? LINE_TALL : 0)),
    boxed,
  };
}

// ---- the kinds that several panels have

// A file by its name, with the folder under it, and its old path where it was moved or renamed. `under` is what else there is to say.
export function pathTip(path, was = null, under = null) {
  const cut = path.lastIndexOf("/") + 1,
    name = path.slice(cut) || path,
    folder = cut > 0 && cut < path.length ? path.slice(0, cut - 1) : null;
  return folder || was || under ? { title: name, code: [folder, was && `was ${was}`], under, copy: path } : name;
}
