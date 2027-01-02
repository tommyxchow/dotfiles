// A before and an after over each other, with a line between them that a drag moves, in the room one of them has alone.
// A doc says it with both on one line, each named at the start of its words: `![Before: …](a.png) ![After: …](b.png)` (`side` in
// shared/markdown.js). To the rest of the page they're a group of two (groups.js). Two of other shapes lie over each other too (`layOver`), each
// whole and never stretched.
//
// The line follows the pointer in a view of its own, so a move draws that and not the doc. Nothing in it but the line and one edge moves:
// the before lies on the after, in a box as wide as the line is far, so each side's name goes under the line by itself.

import { lengthOf } from "./clip-length.js";
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings } from "herdr";
import { showPair } from "./ask-picture.js";
import { forTheme } from "./doc-images.js";
import { dragCursor } from "./drag-cursor.js";
import { Presses } from "./edges.js";
import { textPx } from "./lines.js";
import { LINE_HIGH, LINE_TALL, TEXT, distance, inCorner, lookOf, nested, raised, seenOver, textStyle } from "./look.js";
import { literal, resolvePath } from "./markdown.js";
import { captionOf, copyable, imageBox, pictureBlock, within } from "./page.js";
import { isStill, loadedIn } from "./motion.js";
import { curly, exactly } from "./quotes.js";
import { RowViews } from "./row-views.js";
import { enlargeSign } from "./saved-picture.js";

const GOES = { duration: 200, easing: "ease-out" };
const HANDLE = 40, // As the arrows of a group.
  GRAB = HANDLE / 2 + 4, // How far from the line a press takes hold of it where it is.
  STILL = 3, // A hand's shake, which would cut off the way to a press.
  LINE = 2;
const NAME = 24,
  INSET = 8, // How far the handle stays from either end, and the names from a video's controls.
  CORNER = 88; // What the buttons in the corner take.
// The line, its handle and the names are one light thing in both themes, so none of them passes for part of a screenshot. The shade is
// around them, or they're lost on a light picture.
const PALE = "#eceae4",
  LIT = "#ffffff",
  INK = "#1c1b19",
  SHADE = "#00000066";

// Whether a group's two pictures can lie over each other: both are there, or may still come. `of(i)` is what's known of one.
export function fitsOver(group, of) {
  if (!group.sides) return false;
  return group.all.map((i) => of(i)).every(({ path, loading, size }) => loading || (path && size));
}

// The before and after a page's block is one of, as { first, all, names, sides }, or null. `key` is the page's own.
function pairAt(blocks, index, key) {
  const { nth, side } = blocks[index],
    first = index - nth;
  return side
    ? {
        first,
        all: [first, first + 1],
        names: new Map([[first, `${key}|${first}|${blocks[first].src}`]]),
        sides: [blocks[first].side, blocks[first + 1].side],
      }
    : null;
}
// The frame both are in, in pixels of the larger one (of the taller one, when both are drawn as tall as it), and where each is in it, as { size, boxes }. One shape fills it. Two as wide as each other
// line up at the top, like a page that got longer or two drawings. Any others, like a render and a photo, are as tall as each other, in the middle.
export function layOver(sizes) {
  const whole = ({ width, height }) => ({ x: 0, y: 0, width, height }),
    large = sizes.reduce((most, one) => (one && !(most?.width >= one.width) ? one : most), null),
    shapes = sizes.map((one) => one && one.width / one.height);
  if (!large) return { size: null, boxes: [] };
  if (sizes.some((one) => !one) || Math.abs(shapes[0] / shapes[1] - 1) < 0.01)
    return { size: large, boxes: sizes.map(() => whole(large)) };
  const high = Math.max(...sizes.map(({ height }) => height));
  if (sizes[0].width === sizes[1].width) return { size: { width: large.width, height: high }, boxes: sizes.map(whole) };
  const wide = high * Math.max(...shapes);
  return {
    size: { width: wide, height: high },
    boxes: shapes.map((shape) => ({
      x: Math.round((wide - high * shape) / 2),
      y: 0,
      width: high * shape,
      height: high,
    })),
  };
}
// The room that frame has alone, and how big it's drawn in there.
export function pairRoom(sizes, across) {
  const { size } = layOver(sizes),
    box = imageBox(size, across),
    shown = size
      ? within(size, box.wide - 2, Infinity)
      : { wide: box.wide - 2, high: Math.round(((box.wide - 2) * 9) / 16) };
  return { ...box, high: shown.high + 2, shown };
}

// The handle stays whole at either end, where the line has gone to the edge.
const handleAt = (x, wide) => {
  const inset = Math.min(wide / 2, HANDLE / 2 + INSET);
  return Math.min(wide - inset, Math.max(inset, x));
};
const keyOf = (group) => group.names.get(group.first);

// `lift` px up, over what's at the foot, like a video's controls.
export const pairName = (t, key, name, side, room, lift = 0) => {
  const { gap, corner } = inCorner(lookOf(t).corner),
    inset = lift ? INSET : gap - 1; // Placed inside the picture's line.
  return h_flex()
    .id(`pair-name-${key}-${side}`)
    .absolute()
    .bottom(inset + lift)
    .map((e) => (side ? e.right(inset) : e.left(inset)))
    .h(NAME)
    .px(8)
    .items_center()
    .rounded(corner)
    .border_1()
    .border_color(SHADE)
    .bg(PALE)
    .text_size(TEXT)
    .text_color(INK)
    .whitespace_nowrap()
    .opacity(room < textPx(name, TEXT) + 18 + 2 * inset ? 0 : 1)
    .transition("opacity", 120)
    .child(name);
};

// In the enlarged view these dimensions are only the part of the picture still on screen.
export function divider(key, x, wide, high, dragged, down, moves = (el, _side) => el, corner = 0) {
  const left = Math.round(handleAt(x, wide)) - HANDLE / 2,
    lineLeft = x - LINE / 2 - 1;
  // Herdr clips to a rectangle. Keep each rounded fill in place behind its moving strip.
  const strip = (el, name, color, offset) =>
    corner
      ? el
          .overflow_hidden()
          .child(
            moves(
              div()
                .id(`pair-line-${key}-${name}`)
                .absolute()
                .top(0)
                .left(-offset)
                .w(wide)
                .h(high)
                .rounded(corner)
                .bg(color),
              "left",
            ),
          )
      : el.bg(color);
  return [
    moves(
      div()
        .id(`pair-line-${key}`)
        .absolute()
        .top(0)
        .left(lineLeft)
        .w(LINE + 2)
        .h(high)
        .map((el) => strip(el, "shade", SHADE, lineLeft))
        .opacity(x > 0 && x < wide ? 1 : 0),
      "left",
    ).child(strip(div().absolute().top(0).left(1).w(LINE).h_full(), "pale", PALE, lineLeft + 1)),
    moves(
      h_flex()
        .id(`pair-handle-${key}`)
        .absolute()
        .top(Math.round((high - HANDLE) / 2))
        .left(left)
        .size(HANDLE)
        .items_center()
        .justify_center()
        .rounded_full()
        .border_1()
        .border_color(SHADE)
        .bg(dragged ? LIT : PALE)
        .hover((s) => s.bg(LIT))
        .cursor_ew_resize()
        .on_mouse_down("left", (e, cx) => down(e, cx, { left, wide: HANDLE }))
        .map(raised.tip),
      "left",
    ).child(
      svg("mods/tc-docs/move-horizontal.svg")
        .size(HANDLE / 2)
        .text_color(INK),
    ),
  ];
}

// How many views wait for the next pairs to scroll in. One made after it first showed had the whole page drawn again for it.
const AHEAD = 3;
export class Pairs {
  // `onPage(press)` runs what changes more than the pair, as if on the page itself (`onView`).
  constructor(onPage) {
    this.onPage = onPage;
    this.pressed = null; // Where the last one pressed is in the window, edge and all, for the large one to grow out of.
    // For what a press here opens on the page, like a menu: it comes in with a timer, and this view's own would draw only the pair then.
    this.page = {
      notify: () => onPage(() => {}),
      timer: { after: (ms, then) => onPage((cx) => cx.timer.after(ms, then)) },
    };
    this.views = new RowViews();
    this.views.reserve = AHEAD;
    this.scrolls = () => false; // Whether the page is being scrolled, from who made it.
    this.drew = new Map(); // What each drew last: its pictures and how large.
    this.measures = false; // While one is drawn out of sight, only for how tall it is, as groups.js has it.
    this.at = new Map(); // How much of the before shows, from 0 to 1, by its doc and file, so a save leaves it.
    this.presses = new Presses();
    this.drag = null;
    this.held = null; // The one whose line the last press took hold of.
  }
  takePressed() {
    const at = this.pressed;
    this.pressed = null;
    return at;
  }
  share(group) {
    return this.at.get(keyOf(group)) ?? 0.5;
  }
  split(group, share) {
    this.at.set(keyOf(group), share);
  }
  // For what goes to one of the two from elsewhere, like a comment on it: at least half of it shows then.
  reveal(group, index) {
    const share = this.share(group),
      before = index === group.first;
    if (before ? share < 0.5 : share > 0.5) this.at.set(keyOf(group), 0.5);
  }

  // `on` is where what was pressed is in the picture, which for the handle isn't all of it.
  down(group, row, wide, rest, e, cx, on = { left: 0, wide }) {
    cx.stop_propagation(); // Or it would enlarge the picture, or start to select words.
    if (!e.bounds) return;
    const key = keyOf(group),
      x = on.left + (e.local_position.x * on.wide) / e.bounds.width,
      off = x - this.share(group) * wide,
      near = Math.min(Math.abs(off), Math.abs(x - handleAt(this.share(group) * wide, wide))) <= GRAB,
      again = this.presses.count(e) === 2 && this.held === key;
    this.held = near ? key : null;
    // The window release can come before the click, or both events before the next draw.
    this.clicked = near ? null : key;
    if (near && again) this.at.set(key, 0.5); // As a double click does on every edge that drags.
    else {
      this.drag = { key, row, x, off: near ? off : 0, moved: false };
    }
    if (near && again) rest();
    cx.notify();
  }
  move(group, wide, rest, e, cx) {
    const { drag } = this;
    if (drag?.key !== keyOf(group)) return;
    if (e.pressed_button !== "left") return this.up(group, rest, cx); // It was let go outside the window.
    const x = (e.local_position.x * wide) / e.bounds.width;
    if (!drag.moved && Math.abs(x - drag.x) < STILL) return;
    const share = Math.min(1, Math.max(0, (x - drag.off) / wide));
    if (drag.moved && share === this.share(group)) return;
    drag.moved = true;
    this.clicked = null;
    this.at.set(drag.key, share);
    cx.notify();
  }
  up(group, rest, cx) {
    if (this.drag?.key !== keyOf(group)) return;
    const { moved } = this.drag;
    this.drag = null;
    if (moved) {
      this.pressed = null; // It enlarges nothing, and by the next time the page may have scrolled.
      rest();
    }
    cx.notify();
  }

  // What drawPiece takes as `group`. `picture(i)` is what's known of one, `came(i)` whether it's faded in, `away` whether one flies out of here,
  // `framed(t, el, i, more)` adds the buttons and the menu of picture i, and `pinned(t, el, i, wide, high)` its comments. `rest(i)` hears
  // which of the two shows more once the line is let go, and `open(i, cx)` enlarges both. `words(i)` has the `onSelect` of its words,
  // and whether they're new. `player(t, wide)` is what plays a video among them, as { sides, bar, hover, lift }, and `sides` null before it plays.
  parts(t, { doc, group, room, picture, came, away, framed, pinned, rest, open, words, player = null }) {
    const key = `${doc.key}|${group.first}`,
      [before, after] = group.all,
      both = [before, after].map((i) => picture(i)), // Not `.map(picture)`: a page's own takes a theme second, and would get the index.
      { wide, high } = room.shown,
      laid = layOver(both.map(({ size }) => size)),
      boxes = laid.boxes.map(({ x, y, width, height }) => {
        const by = wide / laid.size.width;
        return {
          x: Math.round(x * by),
          y: Math.round(y * by),
          wide: Math.round(width * by),
          high: Math.round(height * by),
        };
      }),
      now = [wide, high, away, ...both.map(({ path }) => path), player?.up].join("|");
    const more = () => (this.share(group) > 0.5 ? before : after),
      rests = () => this.onPage(() => rest(more()));
    // Of the after, only the comments right of the line: one under the before would take a press that nobody sees it for.
    const layer = (t, i, from = 0, moves = null) => {
      const corner = nested(lookOf(t).corner, 1),
        box = boxes[group.all.indexOf(i)] ?? { x: 0, y: 0, wide, high },
        fills = Math.abs(box.wide - wide) < 2 && Math.abs(box.high - high) < 2;
      if (!fills)
        return div()
          .absolute()
          .top(0)
          .w(wide)
          .h(high)
          .rounded(corner)
          .bg(seenOver(t.background, lookOf(t).over))
          .child(one(t, i, box, from - box.x, moves).left(box.x));
      return one(t, i, { y: 0, wide, high }, from, moves);
    };
    const one = (t, i, { y, wide, high }, from, moves) => {
      const corner = nested(lookOf(t).corner, 1);
      return pinned(
        t,
        div()
          .absolute()
          .top(y)
          .w(wide)
          .h(high)
          // Under a see-through Before, so the After doesn't show through its pixels.
          .when(i === before, (e) => e.rounded(corner).bg(t.background))
          .child(image(picture(i).path).w(wide).h(high).rounded(corner))
          .children(
            moves
              ? [
                  div()
                    .absolute()
                    .top(0)
                    .left(0)
                    .w(wide)
                    .h(high)
                    .child(moves[i === before ? 0 : 1]),
                ]
              : [],
          ),
        i,
        wide,
        high,
        from,
      );
    };
    const draw = (t) => {
      this.drew.set(key, now);
      const plays = player?.(t, wide) ?? null;
      const share = this.share(group),
        x = Math.round(share * wide),
        dragged = this.drag?.key === keyOf(group),
        moves = (el, side) =>
          dragged && this.drag.moved ? el : el.transition(side, isStill() ? { duration: 1 } : GOES);
      const corner = x > wide - CORNER ? before : after,
        down = (e, cx, on = undefined) => {
          if (!on) this.pressed = e.bounds ?? null;
          this.down(group, key, wide, rests, e, cx, on);
        },
        of = (e) => (e.bounds && e.local_position.x / e.bounds.width < share ? before : after);
      const stage = div()
        .id(`pair-${key}`)
        .w(wide + 2)
        .h(high + 2)
        .rounded(lookOf(t).corner)
        .border_1()
        .border_color(t.border)
        .overflow_hidden()
        .cursor_pointer()
        .on_click((_e, cx) => {
          cx.stop_propagation();
          if (this.clicked === keyOf(group)) {
            this.clicked = null;
            this.up(group, rests, cx);
            open(more(), cx);
          }
        })
        .when(away, (e) => e.opacity(0))
        .on_mouse_down("left", down)
        .when(dragged, (e) =>
          e
            .on_window_mouse_move((e, cx) => this.move(group, wide, rests, e, cx))
            .on_window_mouse_up("left", (_e, cx) => this.up(group, rests, cx))
            .when(this.drag.moved, (e) => e.child(dragCursor("sideways"))),
        )
        .child(
          layer(t, after, x, plays?.sides)
            .left(0)
            .child(pairName(t, key, group.sides[1], 1, wide - x, plays?.lift)),
        )
        .child(
          moves(div().id(`pair-before-${key}`).absolute().top(0).left(0).h(high).w(x).overflow_hidden(), "width").child(
            layer(t, before, 0, plays?.sides)
              .left(0)
              .child(pairName(t, key, group.sides[0], 0, x, plays?.lift)),
          ),
        )
        .children(divider(key, x, wide, high, dragged, down, moves, nested(lookOf(t).corner, 1)))
        .when(Boolean(plays), (e) => e.on_hover(plays.hover).child(plays.bar));
      return framed(t, stage, corner, {
        wide,
        high,
        over: `pair-${key}`,
        name: group.sides[corner === before ? 0 : 1],
        opens: () => this.onPage((cx) => open(corner, cx)),
        from: (at) => (this.pressed = at),
        // In the press itself, or the page around it doesn't hear that a menu opened, and where.
        ask: (e) => framed.ask(of(e), e, this.page),
        run: this.onPage, // This view can go while a picture is copied.
      });
    };
    const ready = both.every(({ path }) => path);
    if (ready && !this.measures) this.views.prepare(key);
    return {
      id: key,
      ...room,
      draws: true,
      stage: () =>
        this.measures
          ? div()
              .w(wide + 2)
              .h(high + 2)
          : ready
            ? loadedIn(
                div()
                  .w(wide + 2)
                  .h(high + 2),
                `came-pair-${key}`,
                [before, after].every(came),
              ).child(
                this.views.part(t, key, draw, div(), {
                  rests: this.scrolls() && this.drew.get(key) === now, // Other pictures, or another size, can't wait.
                }),
              )
            : pictureBlock(
                t,
                `pair-${key}`,
                wide + 2,
                high + 2,
                both.some(({ slow }) => slow),
              ),
      foot: () => this.foot(t, { doc, group, wide: wide + 2, picture, words }),
    };
  }
  // The words of both as one block on the picture's left edge.
  foot(t, { doc, group, wide, picture, words: its }) {
    const said = group.all.map((i) => captionOf(doc.blocks, i, picture(i).size)),
      names = group.all.map((i) => doc.blocks[i].side),
      rows = rowsOf(names, said);
    if (!rows.length) return div();
    return div()
      .id(`foot-pair-${doc.key}|${group.first}`)
      .w(wide)
      .mt(distance.next)
      .cursor_default()
      .child(
        pairWords(
          t,
          rows,
          wide,
          ({ words, cut, side }) => {
            const i = group.all[side],
              { onSelect, fresh } = its(i),
              shown = curly(words);
            return copyable(
              `pair-words-${doc.key}|${i}`,
              shown,
              fresh ? t.muted : t.dim,
              exactly(past(onSelect, cut), words, shown, literal(shown)),
            );
          },
          this.share(group),
        ),
      );
  }
}

// What each side says without its own name, which stands beside it, as { name, words, cut, side }. `cut` is how much of what the doc says came
// off. The same words on both are one row with no name.
export function rowsOf(names, said) {
  const rows = said.flatMap((all, side) => {
    const name = names[side];
    if (!all || all === name) return [];
    const cut = all.startsWith(name) ? name.length + /^\s*:?\s*/.exec(all.slice(name.length))[0].length : 0,
      words = all.slice(cut);
    return words ? [{ name, words, cut, side }] : [];
  });
  return rows.length === 2 && rows[0].words === rows[1].words ? [{ ...rows[0], name: "" }] : rows;
}
// A selection in words that start `cut` letters into the doc's own.
const past = (onSelect, cut) =>
  onSelect &&
  ((found, cx) =>
    onSelect(
      found?.range ? { ...found, range: { start: found.range.start + cut, end: found.range.end + cut } } : found,
      cx,
    ));
// Each side's name with its words beside it in one column, no wider than reads well. In a narrow page the words go under their name.
const READS = 560, // About 75 letters a line.
  LEAST = 200; // About 30.
function laidOut(rows, wide) {
  const names = rows.map(({ name }) => (name ? textPx(name, TEXT) * 1.05 : 0)),
    room = Math.max(...names) && Math.ceil(Math.max(...names)) + distance.blocks,
    isBeside = wide - room >= LEAST;
  return { room: isBeside ? room : 0, isBeside, across: Math.min(READS, isBeside ? wide - room : wide) };
}
export function pairWords(t, rows, wide, draw, share = 0.5) {
  const { room, isBeside, across } = laidOut(rows, wide);
  return v_flex()
    .gap(distance.near)
    .text_size(TEXT)
    .line_height(LINE_TALL)
    .children(
      rows.map((row) =>
        div()
          .when(isBeside, (e) => e.flex().flex_row())
          .items_start()
          .children(
            row.name
              ? [
                  div()
                    .flex_none()
                    .when(isBeside, (e) => e.w(room))
                    .map(textStyle.label)
                    .text_color(share === row.side ? t.muted : t.foreground) // Gray once its picture is all covered.
                    .child(row.name),
                ]
              : [],
          )
          .child(div().flex_none().w(across).child(draw(row))),
      ),
    );
}
// How wide and tall that comes out, for a place that has to know before it's drawn.
export function pairWordsSize(rows, wide) {
  const { room, isBeside, across } = laidOut(rows, wide),
    longest = Math.max(...rows.map(({ words }) => Math.ceil(textPx(words, TEXT) * 1.05))),
    lines = rows.reduce(
      (sum, { name, words }) => sum + Math.ceil((textPx(words, TEXT) * 1.05) / across) + (isBeside || !name ? 0 : 1),
      0,
    );
  return {
    wide: room + Math.min(across, longest),
    tall: lines * LINE_HIGH + (rows.length - 1) * distance.near,
  };
}

// The same where a picture has nothing but a press that enlarges it: in a row, on a card, and on a page of Files or Changes. It has no view of
// its own, since what it's in is a small one already, or is drawn again only while the line is dragged.
const none = (_cx) => {};
export class PlainPairs extends Pairs {
  constructor() {
    super((press) => press());
    this.views.part = (t, _key, draw) => draw(t);
    this.viewport = null;
  }
  // The scroll area is below the header. A press stops at the picture, so remember the area's bounds on the way in, as Docs does.
  inReader(el, page) {
    if (this.readerId !== page.id) {
      this.readerId = page.id;
      this.viewport = null;
    }
    if (!page.images.size || !this.drew.size) return el;
    return el.on_mouse_move((e) => {
      this.viewport = e.bounds ?? this.viewport;
    });
  }
  plain(t, { doc, group, room, picture, ahead = none }) {
    const now = (i) => forTheme(picture(i), t);
    const pictures = group.all.map((i, side) => {
      const { path, light, size, file, clip } = picture(i),
        block = doc.blocks[i];
      return {
        path,
        light,
        size,
        clip,
        file: file ?? (block && resolvePath(block.src, doc.path)),
        alt: block?.alt,
        name: group.sides[side],
      };
    });
    const opens = (cx) => {
      ahead(cx);
      showPair({ pictures, share: this.share(group), from: this.takePressed(), within: this.viewport });
    };
    return this.parts(t, {
      doc,
      // A video here is only its first frame, so each name has how long its own is.
      group: {
        ...group,
        sides: group.sides.map((name, side) => {
          const { clip } = pictures[side];
          return clip?.seconds ? `${name} ${lengthOf(clip.seconds)}` : name;
        }),
      },
      room,
      picture: now,
      came: () => true,
      away: false,
      framed: Object.assign(
        (t, el, _i, { over, wide, high, from }) => framed(t, over, el, opens, (at) => from(around(t, at, wide, high))),
        {
          ask: none,
        },
      ),
      pinned: (_t, el) => el,
      rest: none,
      open: (_i, cx) => opens(cx),
      words: () => ({}),
    });
  }
  // One by itself, `wide` and `high` at most. `pictures` are the two as a copier gives them, each with its `file`, undefined while it's read.
  // `ahead(cx)` runs before one is enlarged, like closing the card this is in.
  one(t, id, pictures, { wide, high, ahead = none }) {
    const group = { first: 0, all: [0, 1], names: new Map([[0, id]]), sides: SIDES },
      { size } = layOver(pictures.map((one) => one?.size)),
      shown = size ? within(size, wide - 2, high - 2) : { wide: wide - 2, high: high - 2 };
    return this.plain(t, {
      doc: { key: id, blocks: [] },
      group,
      room: { wide: shown.wide + 2, out: 0, high: shown.high + 2, shown },
      picture: (i) => pictures[i] ?? { loading: true },
      ahead,
    }).stage();
  }
  // What drawPiece takes as `group` for a page's block: a pair where its first picture is, COVERED where its second is, and null for any other.
  inPage(t, key, blocks, index, across, pictureOf, path = key) {
    const group = pairAt(blocks, index, key),
      picture = (i) => pictureOf(blocks[i]);
    if (!group || !fitsOver(group, picture)) return null;
    if (index !== group.first) return COVERED;
    const sizes = group.all.map((i) => picture(i).size);
    return this.plain(t, {
      doc: { key, blocks, path },
      group,
      room: pairRoom(sizes, across),
      picture,
    });
  }
}
export const COVERED = Symbol("under the picture beside it");
const SIDES = ["Before", "After"];
// Where the picture is, from where the mark in its corner is.
const around = (t, at, wide, high) => {
  if (!at) return null;
  const zoom = settings().zoom ?? 1,
    { gap } = inCorner(lookOf(t).corner);
  return {
    x: at.x + at.width + (gap - wide - 2) * zoom,
    y: at.y - gap * zoom,
    width: (wide + 2) * zoom,
    height: (high + 2) * zoom,
  };
};
const framed = (t, over, el, opens, from) => {
  const id = `${over}-frame`;
  return div()
    .id(id)
    .relative()
    .flex_none()
    .on_hover(t.motion?.hovering?.(id) ?? none)
    .when(Boolean(opens), (el) => el.on_click((_e, cx) => cx.stop_propagation())) // Or a press on it would fold the row it's in.
    .child(el)
    .children(
      opens
        ? [
            enlargeSign(t, id, false, opens).on_mouse_down("left", (e, cx) => {
              cx.stop_propagation();
              from(e.bounds);
            }),
          ]
        : [],
    );
};
