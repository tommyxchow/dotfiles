// A board of any list of work: a column for each state, side by side, with a card for each thing in it. It knows nothing of what the work is. What it
// draws is a source, made by whoever has the work (asked-board.js for your requests, board-source.js for what a command prints):
//
//   { id, name, columns: [{ id, name, mark }], cards: [{ id, title, state, number, person, priority, kind, when, link, picture, note }] }
//
// `state` is a column's id and `when` a time in ms, and a card has null for what it doesn't know. One with `isOver` was just settled and isn't counted, and `hasStep`
// says that there's a button under it (`main`, below). A column's `mark` is one of MARKS, and the order of the two lists is the order on screen. A column that makes the board no
// taller than its newest few has how many as `most`. A source can have more, for what a plain card can't say:
//   aside       of a column, what its name says at its end where there's room, and `from` of a card, what it says in place of when
//   isOpen(card)                whether it's open, for one that keeps that itself
//   has(card)                   whether it still knows one that has left its cards, which then closes up by the two under this
//   ends        the ids of columns whose emptiness is said nowhere, as another part of the page says what's in them
//   says(card)                  what's said of one besides, over what `plainSays` gives, and plain enough to tell whether it changed
//   does(card, { t, words })    what it does, over what `plainDoes` gives
//
// To change it: SPOTS is where everything on a card goes, the same on every one, REST how tall the board gets, board-strip.js how wide
// the columns are, board-wheel.js who the wheel moves, and `lane` in shared/look.js the colors of a column and its cards.

import { div } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex, v_virtual_list } from "gpui-base";
import { settings } from "herdr";
import { iconButton, textButton } from "./shared/buttons.js";
import { dragCursor } from "./shared/drag-cursor.js";
import { day, dayAt } from "./shared/format.js";
import { figures } from "./shared/figures.js";
import { PICTURE } from "./shared/request-pictures.js";
import { linkTip } from "./shared/link-says.js";
import { drawnPx, textPx, wordLines } from "./shared/lines.js";
import { ICON, ROW, TEXT, lookOf, nested, onLane, textStyle, distance } from "./shared/look.js";
import { FOLD_MS, afterScroll, isStill, lit, more, putOut } from "./shared/motion.js";
import { isWeb, openOut, outArrow } from "./shared/outward.js";
import { Glide, pieceAt, scrollAnchor, topsOf } from "./shared/page.js";
import { cut } from "./shared/page-edge.js";
import { down } from "./shared/stays-down.js";
import { rowsIn } from "./shared/row-views.js";
import { BAR_ROOM, FADE as SCROLL_FADE, levelWith, moreAt, scrollBar } from "./shared/scroll-bar.js";
import { named } from "./shared/session-line.js";
import { RING, flushMark, headColor, stateColor, stateMark, turningRing } from "./shared/work-states.js";
import { HeldList } from "./shared/held-list.js";
import { PEEK, peek, pictureOf } from "./asked-pictures.js";
import { across, at, box, down as fadeDown, solid } from "./shared/shapes.js";
import { BoardStrip, GAP, LEAST, PAD, columnsIn } from "./board-strip.js";
import { Turns } from "./board-wheel.js";
import { NUMBER, hasPriority, isWay, numberLine, priorityMark, prioritySaid } from "./ticket-marks.js";
import { NEW, unreadDot } from "./home-parts.js";
import { LEAD } from "./home-style.js";

// What a column can be marked as, each with the mark that state has everywhere (work-states.js), and how its cards stand out: what needs you is
// the brightest thing on the board, and what's over is the quietest.
export const MARKS = {
  needs: { mark: "blocked", loud: true }, // On a brighter card, and what to do about it is in sight.
  working: { mark: "working" },
  waiting: { mark: "waiting" },
  next: { mark: "next" },
  done: { mark: "done", quiet: true },
};

// A card, from its top: its number where it has one, the title in up to `titles` lines, one line of what's said of it, and a foot with how much it matters and who's on it at the left and, at the
// right, the one thing it links to and when it last changed. What isn't known leaves no hole.
const SPOTS = { x: 12, top: 10, low: 8, titles: 3, line: 20, note: 20, foot: 20, gap: 4 },
  UNDER = PAD, // Between two cards, as around them.
  NAMES = 36, // A column's name with the space over and under it.
  EDGE = 3, // How far in from its cards' edges that is, at both ends: it's the column's, and not in line with a card's words.
  OVER = 8, // From the board's heading to the board (`section` in home-parts.js).
  MEDIUM = 1.06, // How much wider a column's name is than the weight it's measured in.
  SCROLLS = 16, // As many columns as your requests and another list have together.
  EMPTY = 60, // The place in a column with no cards, as tall as a card with one line and a time.
  FADE = 10, // Under a name that cards go by under.
  CLEAR = Math.max(FADE, SCROLL_FADE) + 4,
  CUT = 44, // How much shows of the first card that doesn't fit: a line of its title, going into the edge.
  LOW = 2, // Under a column that scrolls, where a cut card is still clear of the round corners.
  RESTS_MS = 200, // A column that hasn't moved for this long has stopped.
  KEEPS_MS = 320, // What comes in over a card has opened by then.
  AHEAD = 400; // How far past what's in sight a long column is drawn.
// How tall the board gets on a short page, a usual one and one as tall as my screen. A column with more than that scrolls. It has at least LEAST_SHOWN
// cards, and one more rather than a column that scrolls for a single card.
const REST = [320, 520, 880],
  LEAST_SHOWN = 3;

// What the board keeps between two draws. Home makes one and says when it's left.
export class Board {
  constructor() {
    this.strip = new BoardStrip();
    this.held = new HeldList();
    this.opens = true; // Till its first draw since you came.
    this.kept = null; // How its columns were laid out, which stays while you have a card open.
    this.lies = null; // The columns in sight, for the rings over them.
    this.last = { id: null, column: null }; // The card you opened last, and where it stood.
    this.open = new Set(); // The cards unfolded, by the source's id and theirs. Your requests keep their own, which the list has too.
    // How far down each column is. Herdr lets go of a scroll with the view it was made in, so they come from here, where the whole panel starts.
    this.scrolls = new Map();
    this.spare = Array.from({ length: SCROLLS }, () => ScrollHandle.new());
    this.turns = new Turns();
    this.glide = new Glide();
    /** @type {Map<string, any> | null} */
    this.views = null; // The columns', by which one is drawn again alone.
    this.columns = new Map(); // By column: { now, had, said, from, to, grew }, `now` as the board last had it, `said` what each card said last and `grew` how much taller than shut each one is.
    this.left = new Map(); // Your requests that were just settled, as they stood (asked-board.js).
    this.lines = new Map();
    this.sizes = new Map(); // How tall each open card is, as Herdr said it.
    this.head = 0; // How tall its heading is, and the columns.
    this.tall = 0;
  }
  column(id) {
    if (!this.columns.has(id))
      this.columns.set(id, {
        now: null,
        drew: null,
        had: null,
        said: new Map(),
        grew: new Map(),
        from: 0,
        to: 0,
        here: new Set(),
        saw: new Set(),
        looks: null,
        y: 0, // How far down it was at the last look, and when that last changed.
        slidAt: 0,
      });
    return this.columns.get(id);
  }
  // With all of them in use, the first one's goes to the next.
  scrollOf(id) {
    if (!this.scrolls.has(id)) {
      if (!this.spare.length) {
        const [first, its] = this.scrolls.entries().next().value;
        this.scrolls.delete(first);
        its.scroll_to_item(0);
        this.spare.push(its);
      }
      this.scrolls.set(id, this.spare.shift());
    }
    return this.scrolls.get(id);
  }
  // Has a column drawn again by itself.
  redraw(id, cx) {
    const own = this.views?.get(`board-column-${id}`);
    if (own) cx.notify(own.entity);
    else cx.notify();
  }
  // The wheel turned where no column took it.
  turned(cx) {
    if (!this.views) return;
    this.glide.stop();
    this.turns.onPage(cx, (cx) => {
      // One that isn't drawn has nothing to let go of, and there'd be the whole page to draw for it.
      for (const [id, { now }] of this.columns)
        if (now?.isLong && this.views?.has(`board-column-${id}`)) this.redraw(id, cx);
    });
  }
  // Home may show only the first few cards of a much taller column. For a jump, put the
  // card first in the column and let Home cover whatever the column can't scroll.
  place(id, card) {
    const one = this.columns.get(id)?.now,
      i = one?.cards.findIndex((one) => one.id === card) ?? -1;
    if (i < 0 || !one.held.has(one.cards[i])) return null;
    const tops = topsIn(this, one),
      top = tops[i],
      scroll = one.isLong && this.scrollOf(id);
    if (scroll && !scroll.viewport_size().height) return null;
    const limit = scroll ? Math.max(0, scroll.content_size().height - scroll.viewport_size().height) : 0;
    const inner = Math.min(Math.max(0, top - CLEAR), limit);
    return {
      top: this.head + OVER + NAMES + top - inner,
      inner,
      height: tops[i + 1] - top,
      room: scroll ? scroll.viewport_size().height : 0,
    };
  }
  // Otherwise scroll as little as has one of its cards in sight.
  brings(id, card, cx, destination = null) {
    const { now } = this.columns.get(id) ?? {},
      i = now?.isLong ? now.cards.findIndex((one) => one.id === card) : -1;
    if (i < 0) return;
    const scroll = this.scrollOf(id),
      tops = topsIn(this, now),
      [top, end, { y }, { height }] = [tops[i], tops[i + 1], scroll.offset(), scroll.viewport_size()],
      to = destination ?? (top < y || end - top > height ? top : end > y + height ? end - height : null);
    if (to === null) return;
    cx.spawn((cx) =>
      this.glide.to(
        scroll,
        () => ({ item: 0, tops: [to], at: 0 }),
        {
          notify: () => {
            this.redraw(id, cx);
            this.columns.get(id)?.looks?.(cx);
          },
          sleep: (ms) => cx.sleep(ms),
        },
        { atOnce: destination !== null },
      ),
    );
  }
  // As you leave the page or show the list: what moved meanwhile isn't shown moving.
  leave() {
    for (const one of this.columns.values()) one.had = null;
    this.left.clear();
    this.held.drop();
    this.opens = true;
    this.kept = null;
    this.strip.leave();
    this.views = null;
  }
  // A title's lines, kept since measuring a few hundred takes longer than a draw has.
  linesOf(title, room) {
    const key = `${room} ${title}`;
    if (this.lines.size > 3000) this.lines.clear();
    if (!this.lines.has(key)) this.lines.set(key, wordLines(title, LEAD, room, Infinity));
    return this.lines.get(key);
  }
}

// ---- one card

// Its number is the way to where it links, and with none that's in its corner.
const cornerLink = (card) => (isWay(card) ? card.picture : (card.link ?? card.picture));
const keyOf = (of, card) => `${of}/${card.id}`;
// `gone` is what a settled card says till it goes. `showKind` puts the kind in the foot.
// `state` overrides a card's usual `mark` beside its title, for instance when a session needs you.
const plainSays = (card, board, of) => ({
  open: board.open.has(keyOf(of, card)),
  isNew: false,
  gone: null,
  note: card.note,
  from: card.from,
  person: card.person,
  kind: card.showKind ? card.kind : null,
  state: null,
  link: cornerLink(card),
});
// And what it does: { id, press, menu, inside, main, behind, rest, wears }, `main` the button that stays in sight, `behind` what's there instead once it's
// settled and can still be taken back, `rest` those under it once it's open, and `wears` what else its card needs. A press opens it in its place, with all
// it says, and what it links to is a press away with
// it open or shut. `menu` has what a right click asks.
function plainDoes(card, { t, board, of, words }) {
  const key = keyOf(of, card),
    id = `board-card-${key}`;
  return {
    id,
    menu: [],
    wears: (el) => el,
    undo: null,
    press: (cx) => {
      const on = !board.open.has(key);
      board.open[on ? "add" : "delete"](key);
      t.motion.fold(id, on, cx);
    },
    inside: () => insideOf(card, id, { t, words }),
    main: null,
    behind: null,
    rest: null,
  };
}
function insideOf(card, id, { t, words }) {
  const { note, person, priority, kind, when, link, picture } = card,
    found = picture && pictureOf(picture, t.motion.cx),
    says = [kind, hasPriority(card) && prioritySaid(priority), person && `with ${person}`].filter(Boolean).join(", "),
    dim = (text) => wordLines(text, TEXT, words, Infinity).map((line) => lineOf(line, TEXT).text_color(t.dim));
  return [
    ...(note ? wordLines(note, LEAD, words, 12).map((line) => lineOf(line, LEAD).text_color(t.muted)) : []),
    v_flex()
      .pt(note ? 8 : 0)
      .children([
        ...(says ? dim(says[0].toUpperCase() + says.slice(1)) : []),
        ...(when ? dim(`Changed ${dayAt(when)}`) : []),
      ]),
    ...(picture && found !== null && words >= PEEK
      ? [
          h_flex()
            .pt(distance.blocks)
            .child(peek(t, `${id}-picture`, picture, found)),
        ]
      : []),
    ...(isWeb(link)
      ? [
          h_flex()
            .pt(distance.blocks)
            .pb(distance.near)
            .child(textButton(`${id}-go`, "Open", t, (cx) => openOut(link, cx)).child(outArrow(t))),
        ]
      : []),
  ];
}
const lineOf = (words, size) =>
  div().h(SPOTS.line).line_height(`${SPOTS.line}px`).whitespace_nowrap().text_size(size).child(words);

// The first line of a note: its first sentence says what matters, and what's cut is there once the card is open.
const firstLine = (note) => (note ?? "").split("\n", 1)[0].trim();
const wordsIn = (each) => each - 2 * (PAD + SPOTS.x);
const titleRoom = (words, card) => words - (card.mark ? RING + 6 : 0);
// A column's corners, and those of a card in it, which run level with them.
const cornersOf = (t) => ({ column: lookOf(t).box, card: nested(lookOf(t).box, PAD) });
// What stands in the corner takes: what it links to, the dot of a new one and when it changed.
const edgeOf = ({ when, from }) => from ?? (when ? day(when) : null);
// When takes only the room of its words, so a dot or a link has the same gap to it on every card, and it ends at the card's edge.
const whenPx = ({ when, from }) => (when ? textPx(edgeOf({ when, from }), TEXT) : 0);
const cornerPx = ({ link, picture = null, isNew = false, when, from }) =>
  (link || picture ? SPOTS.foot + 6 : 0) + (when || isNew ? NEW + 6 : 0) + whenPx({ when, from });
// What you do about one is under it, with the corner beside it where nobody is on it.
const BUTTON = 8 + ROW + 4;
// With nobody on it and nothing said of it, that corner would be a line of its own under the title. It shares the title's last one where that leaves
// room, and it's in the same corner either way. `last` is how wide that line is.
const isShared = (its, lines, last, words) =>
  !its.canMove &&
  !its.showKind &&
  !its.person &&
  !its.note &&
  !its.hasStep &&
  !hasPriority(its) &&
  lines <= SPOTS.titles &&
  last + 12 + cornerPx(its) <= words;
// How tall a shut one is, which is known before it's drawn: every line of it is one of ours.
const tallOf = (card, lines, last, words) =>
  SPOTS.top +
  (card.number ? NUMBER : 0) +
  Math.min(lines, SPOTS.titles) * SPOTS.line +
  (card.note ? SPOTS.note : 0) +
  (isShared({ ...card, link: cornerLink(card), picture: null }, lines, last, words) ||
  (card.hasStep && !card.person && !card.showKind)
    ? 0
    : SPOTS.gap + SPOTS.foot) +
  (card.hasStep ? BUTTON : 0) +
  SPOTS.low +
  UNDER;

const icons = { doc: "mods/tc-docs/file-text.svg", picture: "mods/tc-docs/image.svg", file: "mods/tc-docs/file.svg" };
const iconFor = (link) =>
  isWeb(link) ? null : PICTURE.test(link) ? icons.picture : /\.md(?:#.*)?$/i.test(link) ? icons.doc : icons.file;

// One being worked on draws only the circle, and the page what goes around on it (`cardRings`), so a ring that comes or goes draws no card again.
const cardMark = (t, symbol, board) =>
  symbol === "working" && board.rings && !isStill()
    ? turningRing(stateColor(t, symbol), RING, true, "track")
    : stateMark(t, symbol, true);
function drawCard(t, card, its, { mark, each, board, view }) {
  const { x, top, low, titles, foot, gap } = SPOTS,
    { card: fill, over, press: pressed, loud: loudFill } = lookOf(t).lane,
    box = cornersOf(t).card,
    { id, open, isNew, gone, person, kind, menu, press, inside, main, behind, wears, state, step, toldWhen } = its,
    { loud = false, quiet: isOver = false } = MARKS[mark] ?? {},
    does = gone ? behind?.() : main?.(),
    link = does ? null : its.link, // It's where that goes.
    words = wordsIn(each),
    symbol = state ?? card.mark,
    room = titleRoom(words, card),
    all = board.linesOf(card.title, room),
    isCut = all.length > titles,
    folds = t.motion.folds.has(id),
    shows = open || folds,
    first = isCut && !shows ? wordLines(card.title, LEAD, room, titles) : all.slice(0, titles),
    ink = gone ? t.dim : isOver && !isNew && !open ? t.muted : t.foreground,
    note = firstLine(its.note),
    hasFoot = kind || (person && !shows),
    shares =
      !gone &&
      isShared(
        {
          person,
          showKind: card.showKind,
          canMove: card.canMove,
          note: its.note,
          priority: card.priority,
          link,
          isNew,
          when: card.when,
          from: its.from,
          hasStep: does,
        },
        all.length,
        drawnPx(all.at(-1), LEAD),
        words,
      );
  const titleLine = (line) => lineOf(line, LEAD).text_color(ink);
  const title = (line, i) =>
    symbol
      ? h_flex()
          .items_center()
          .gap(distance.icon)
          .child(
            div()
              .w(RING)
              .flex_none()
              .children(i === 0 ? [cardMark(t, symbol, board)] : []),
          )
          .child(titleLine(line))
      : titleLine(line);
  const short = () =>
    h_flex()
      .h(SPOTS.note)
      .gap(distance.icon)
      .items_center()
      .text_color(t.muted)
      .child(div().min_w(0).truncate().child(note));
  const time = () =>
    h_flex()
      .flex_none()
      .items_center()
      .h(foot)
      .whitespace_nowrap()
      .text_color(t.dim)
      .child(figures(step ?? edgeOf({ when: card.when, from: its.from }), TEXT));
  const timeAtEdge = () => {
    if (!its.move && !step && (!card.when || (toldWhen && shows))) return [];
    const piece = its.move ? its.move(time()) : time();
    // Keep the dot's space outside the Do next button.
    return [
      !isNew && card.when
        ? h_flex()
            .flex_none()
            .pl(NEW + 6)
            .child(piece)
        : piece,
    ];
  };
  const corner = () => [
    ...(link && !gone
      ? [
          iconButton(
            `${id}-to`,
            iconFor(link) ?? outArrow(t, t.muted),
            true,
            t,
            (cx) => {
              cx.stop_propagation();
              if (isWeb(link)) openOut(link, cx);
              else view.follow(link, cx);
            },
            linkTip(t, link),
          ).size(foot),
        ]
      : []),
    ...(isNew ? [unreadDot(t, id)] : []),
    ...timeAtEdge(),
  ];
  const el = v_flex()
    .w(each - 2 * PAD)
    .flex_none()
    .px(x)
    .pt(top)
    .pb(low)
    .bg(open && view.list?.marked?.(Number(card.id), t) ? lookOf(t).fresh : loud && !gone ? loudFill : fill);
  return (
    gone
      ? el.id(id).rounded(box)
      : lit(t, id, el, { radius: box, ...(loud ? more(t) : { color: over, press: pressed }) })
          .cursor_pointer()
          .on_click((e, cx) => {
            press(cx, e);
            cx.notify();
          })
  )
    .on_mouse_down("left", () => {
      board.strip.onCard = true;
    })
    .map(wears)
    .when(menu.length > 0 && !gone, (e) =>
      e.on_mouse_down("right", (e, cx) => {
        putOut(t, cx);
        view.menu(menu, e, cx);
      }),
    )
    .children(card.number ? [numberLine(t, id, card)] : [])
    .children(
      first.map((line, i) =>
        shares && i === first.length - 1
          ? h_flex()
              .h(SPOTS.line)
              .gap(distance.icon)
              .items_center()
              .child(title(line, i).flex_1().min_w(0))
              .children(corner())
          : title(line, i),
      ),
    )
    .child(
      div()
        .id(`${id}-body`)
        .min_h(note ? SPOTS.note : 0) // What it says opens out of this line, so nothing under it moves up first.
        .children(
          shows
            ? t.motion.folded(id, open, () => [
                ...all.slice(titles).map((line, i) => title(line, titles + i)),
                v_flex().pt(distance.near).children(inside()),
              ])
            : note
              ? [short()]
              : [],
        ),
    )
    .children(
      shares || (!hasFoot && (does || (toldWhen && shows && !corner().length)))
        ? []
        : [
            h_flex()
              .h(foot)
              .mt(gap)
              .gap(distance.icon)
              .items_center()
              .text_color(t.dim)
              .child(
                h_flex()
                  .flex_1()
                  .min_w(0)
                  .items_center()
                  .overflow_hidden()
                  .text_color(isOver ? t.dim : t.muted)
                  .children(
                    hasPriority(card) && !shows // Open, it's in words.
                      ? [
                          h_flex()
                            .mr(distance.icon)
                            .flex_none()
                            .child(priorityMark(t, id, card.priority, isOver)),
                        ]
                      : [],
                  )
                  .children(kind ? [div().min_w(0).truncate().child(kind)] : [])
                  .children(person && !shows ? named(t, person, []) : []),
              )
              .children(corner()),
          ],
    )
    .children(
      does
        ? [
            h_flex()
              .items_start()
              .child(div().flex_1().min_w(0).child(does))
              .children(
                hasFoot || gone
                  ? []
                  : [h_flex().h(ROW).mt(distance.next).gap(distance.icon).items_center().children(corner())],
              ),
          ]
        : [],
    )
    .children(its.rest ? t.motion.folded(`${id}-low`, open && !gone, its.rest) : []);
}

// ---- the columns

// Keep the source's order even when no card names a column.
function filled(board, { id, of = id, columns, cards }) {
  if (board.kept?.of !== of) {
    for (const its of board.columns.values()) its.had = null; // Another list's cards don't go one by one.
  }
  const by = new Map(columns.map((column) => [column.id, { ...column, cards: [] }]));
  for (const card of cards) by.get(card.state)?.cards.push(card);
  return [...by.values()];
}

// A column that `passes` stands only while it has a card. It comes and goes once that card has landed, so none beside it moves before then. One
// that comes for a card you have open is there at once, since you can be writing on that.
function standing(board, { id, of = id }, all, states, { room }, isOpen, cx) {
  const wanted = all.filter(({ passes, cards }) => !passes || cards.length),
    { kept } = board;
  if (!cx || isStill() || kept?.of !== of || kept.room !== room) return wanted;
  const { ids } = kept;
  if (wanted.length === ids.length && wanted.every(({ id }) => ids.includes(id))) return wanted;
  const moves =
      kept.until > Date.now() || [...states].some(([id, at]) => kept.states.has(id) && kept.states.get(id) !== at),
    opens = wanted.some(({ id, cards }) => !ids.includes(id) && cards.some(isOpen));
  return moves && !opens ? all.filter(({ id }) => ids.includes(id)) : wanted;
}

// How many columns stand in the board's room, and how wide they all are. One with nothing in it is as wide as the rest, so a card that lands there
// moves none of them (Tommy, 2027-01-01: "why is needs you more narrow"). One more than there were makes none narrower while you have a card open,
// which you can be writing on: the last one goes past the edge till you shut it.
function laidOut(board, of, { room, beyond, across }, shown, hasOpen, states, waits, cx) {
  const { kept } = board,
    many = shown.length,
    same = kept?.of === of && kept.room === room,
    layout = columnsIn(room, beyond, many, across),
    each = hasOpen && same ? kept.each : layout.each;
  // The card folds shut in one column and opens in the other. One that leaves the board or gets a place on it waits until that finishes.
  if (
    same &&
    cx &&
    !isStill() &&
    kept.many === many &&
    (waits || each !== kept.each) &&
    shown.every(({ id }, i) => id === board.strip.ids[i])
  ) {
    for (const [id, state] of states) {
      if (!kept.states.has(id) || kept.states.get(id) === state) continue;
      const until = (kept.until = Date.now() + FOLD_MS);
      cx.timer.after(FOLD_MS, (cx) => {
        if (board.kept !== kept || kept.until !== until) return;
        kept.until = 0;
        cx.notify();
      });
      break;
    }
    kept.states = states;
    if (kept.until > Date.now()) return kept;
  }
  return (board.kept = { of, room, many, ids: shown.map(({ id }) => id), each, states, until: 0 });
}
// Which column the board goes by: the one with the card you opened last, wherever that goes, and as you come here the one with what needs you.
function standsBy(board, view, shown, card) {
  const { opens, last } = board,
    has = (test) => shown.find(({ cards }) => cards.some(test))?.id ?? null,
    anchor = card === undefined ? null : has(({ id }) => id === card);
  board.last = { id: card, column: anchor };
  if (view.log?.ready !== false) board.opens = false;
  if (anchor) {
    const aim = view.list?.aim;
    return {
      anchor,
      shows: (aim && String(aim.number) === card) || (last.id === card && last.column !== anchor) ? anchor : null,
    };
  }
  const needs = opens ? shown.find(({ mark, cards }) => mark === "needs" && cards.some((card) => !card.isOver)) : null;
  return { shows: needs?.id ?? null };
}

// The board under its heading, `at.room` wide with `at.left` and `at.beyond` of the page beside it, which it runs across to both edges. `t` is of
// the part it's drawn in, and `scroll` is how far down the page the top of it is, for the columns' names, which stay in sight.
export function drawBoard(t, view, source, at) {
  const { board } = view,
    rows = view.onPage ? rowsIn(t.motion) : null, // Not before the part has a view of its own.
    { strip } = board,
    filling = filled(board, source),
    onIt = new Map();
  for (const column of filling) for (const card of column.cards) onIt.set(card.id, column.id);
  // One that's open and not on the board any more has nothing to shut.
  const open = (
      source.opened ?? source.cards.filter((card) => board.open.has(keyOf(source.id, card))).map(({ id }) => id)
    ).filter((id) => onIt.has(id)),
    { cx } = t.motion ?? {},
    shown = standing(board, source, filling, onIt, at, ({ id }) => open.includes(id), cx),
    waits =
      shown.some(({ passes, cards }) => passes && !cards.length) ||
      filling.some((one) => one.passes && one.cards.length && !shown.includes(one)),
    { each } = laidOut(board, source.of ?? source.id, at, shown, open.length > 0, onIt, waits, cx),
    pitch = each + GAP;
  strip.stands(
    source.id,
    shown.map(({ id }) => id),
    { pitch, room: at.room, ...standsBy(board, view, shown, open.at(-1)) },
  );
  strip.views = rows?.views ?? null;
  const rest = REST[at.short ? 0 : at.tall ? 2 : 1],
    all = shown.map((column) => columnOf(board, view, source, column, { each, rest })),
    tall = Math.max(0, ...all.map(({ asks }) => asks));
  // What one column has no room for can fit once another makes the board taller.
  for (const [i, one] of all.entries())
    Object.assign(one, { x: strip.positions[i], tall, isLong: overflows(one, tall) });
  const draw = (t) => drawStrip(t, view, all, { ...at, each, inOwn: Boolean(rows) });
  const drawing = () =>
    v_flex().child(
      rows
        ? rows.part(
            t,
            "board-strip",
            draw,
            div()
              .ml(-at.left)
              .w(at.left + at.room + at.beyond),
          )
        : div()
            .ml(-at.left)
            .w(at.left + at.room + at.beyond)
            .child(draw(t)),
    );
  return { all, draw: drawing, rows };
}

// A column as this draw has it: `asks`, how tall it would have the board, `first`, how many of its cards are whole in that, and what draws from it.
// `tall` is how tall the board is then, `isLong` whether it has more than that, and `view` what the page has, for a draw of its own.
function columnOf(board, view, source, { id: own, name, mark, aside, cards, most = Infinity }, { each, rest }) {
  const id = `${source.id}-${own}`, // Two lists can both have a "done".
    words = wordsIn(each),
    roomFor = (card) => titleRoom(words, card),
    guess = (card) => {
      const room = roomFor(card),
        key = `${room} ${card.title}`,
        // One nobody has seen yet is measured as it comes into sight: a few hundred at once take longer than a draw has.
        all = board.lines.get(key),
        px = pxOf(card.title);
      return all
        ? tallOf(card, all.length, drawnPx(all.at(-1), LEAD) * (titleRoom(words, card) / room), words)
        : tallOf(card, Math.max(1, Math.ceil(px / room)), px % room, words);
    };
  let asks = 0,
    first = 0;
  for (; first < cards.length; first++) {
    board.linesOf(cards[first].title, roomFor(cards[first]));
    const next = guess(cards[first]);
    if ((asks + next > rest || first >= most) && first >= LEAST_SHOWN && cards.length - first > 1) break;
    asks += next;
  }
  if (first < cards.length) asks += CUT;
  const its = board.column(id),
    here = (source.here ??= new Set(source.cards.map(({ id }) => id))),
    isHere = (card) => here.has(card.id) || Boolean(source.has?.(card)),
    // One that left the list closes up as it last was, and has nothing more to do.
    says = (card) => ({
      ...plainSays(card, board, source.id),
      ...(isHere(card) ? source.says?.(card) : its.said.get(card.id)),
    }),
    does = (card, t) => ({
      ...plainDoes(card, { t, board, of: source.id, words }),
      ...(isHere(card) ? source.does?.(card, { t, words }) : { press() {} }),
    }),
    // One you opened is drawn wherever it stands, as others come over it or its column scrolls on: you can be writing on it, and the keys would
    // go to nobody.
    held = new Set(cards.filter(source.isOpen ?? ((card) => board.open.has(keyOf(source.id, card)))));
  its.now = {
    id,
    name,
    mark,
    aside,
    cards,
    first,
    asks,
    tall: asks,
    isLong: false,
    each,
    held,
    guess,
    says,
    does,
    view,
  };
  return its.now;
}
// Whether its cards, all of them shut, take more than `tall`.
function overflows({ cards, first, asks, guess }, tall) {
  if (first === cards.length) return false;
  let all = asks - CUT;
  for (let i = first; i < cards.length && all <= tall; i++) all += guess(cards[i]);
  return all > tall;
}
const sizeKey = ({ id, each }, card) => `${id} ${each} ${card.id}`;
// Where each card of a column starts, and where the last one ends, by how tall they were drawn.
const topsIn = (board, one) =>
  (one.tops ??= topsOf(one.cards.map((card) => board.sizes.get(sizeKey(one, card)) ?? one.guess(card))));
function cutsCard(board, one, y) {
  const tops = topsIn(board, one),
    i = pieceAt(tops, y);
  return y > tops[i] && y < tops[i + 1] - UNDER;
}
// Which of them are near what's in sight, from and to.
function nearIn(board, one) {
  if (!one.isLong) return [0, one.cards.length];
  const tops = topsIn(board, one),
    scroll = board.scrollOf(one.id),
    { y } = scroll.offset();
  return [
    pieceAt(tops, y - AHEAD),
    Math.min(one.cards.length, pieceAt(tops, y + Math.max(one.tall, scroll.viewport_size().height) + AHEAD) + 1),
  ];
}
// About how wide a title is, by its letters alone.
const pxOf = (title) => title.length * LEAD * 0.52;

const SIDE_FADE = 56, // At 28 it looked like an edge (Tommy, 12/29).
  TALLEST = 20_000; // Of a fade, which its own box cuts.
// Fade only the part of a column clipped at the actual edge, including the page margins.
function sideFades({ all, left, room, beyond }, strip) {
  const start = strip.px - left,
    end = strip.px + room + beyond,
    crosses = (edge) => all.find(({ x, each }) => x < edge - 1 && x + each > edge + 1),
    first = crosses(start),
    last = crosses(end);
  return [first ? Math.min(SIDE_FADE, first.x + first.each - start) : 0, last ? Math.min(SIDE_FADE, end - last.x) : 0];
}
const standsTall = (one) => NAMES + (one.cards.length ? one.tall : EMPTY + PAD) + (one.isLong ? LOW : 0);
function drawStrip(t, view, all, { left, room, beyond, each, scroll, inOwn }) {
  const { board } = view,
    { strip } = board,
    zoom = settings().zoom ?? 1,
    rows = inOwn ? rowsIn(t.motion) : null,
    // At rest only the columns in sight are drawn, those at the page's edges too.
    inSight = (one) => {
      const x = one.x - strip.px;
      return !strip.isStill || (x + one.each > -left && x < room + beyond);
    };
  board.views = rows?.views ?? null;
  board.lies = { all, left, room, beyond, each };
  board.rings = view.rings;
  const column = (one) => {
    const key = `board-column-${one.id}`,
      box = v_flex().id(`${key}-box`).w(one.each).flex_none().rounded(cornersOf(t).column).bg(lookOf(t).lane.fill),
      // It draws by itself too, and a board that changed out of its sight has only told it so.
      draw = (t) => drawColumn(t, board, board.column(one.id).now);
    if (!inSight(one) && !one.held.size) return box.h(standsTall(one));
    return rows ? rows.part(t, key, draw, box, { look: columnLook(rows, key, board, one) }) : box.child(draw(t));
  };
  // A column that goes on past the edge fades out there.
  // It's as wide as what shows of that column at most, so it's never over the next one, and as tall as the board, an open card and all.
  const fade = (side, x, wide, from, to) =>
      div()
        .id(`board-fades-${side}`)
        .absolute()
        .top(0)
        .bottom(0)
        .left(x)
        .w(wide)
        .overflow_hidden()
        .child(solid(box(0, 0, wide, TALLEST, 0), across(from, to))),
    clear = at(t.background, 0),
    [before, after] = sideFades(board.lies, strip);
  const el = () =>
    div()
      .id("board")
      .relative()
      .when(!strip.fits, (el) => el.pb(BAR_ROOM))
      .w_full()
      .overflow_hidden()
      .on_scroll_wheel((e, cx) => {
        view.list?.release?.();
        strip.wheel(e, cx, zoom);
      })
      .on_mouse_down("left", (e, cx) => strip.down(e, cx))
      .when(Boolean(strip.drag), (e) =>
        e
          .cursor_grabbing()
          .on_window_mouse_move((e, cx) => strip.drags(e, cx, zoom))
          .on_window_mouse_up("left", (_e, cx) => strip.up(cx))
          .when(strip.drag.moved, (e) => e.child(dragCursor("grabbing"))),
      )
      .child(
        div()
          .pl(left)
          .child(
            strip.place(
              h_flex()
                .id("board-columns")
                .w(strip.positions.at(-1))
                .gap(GAP)
                .items_stretch() // All as tall as the longest, so they're one board, and an empty one is as much of a place as a full one.
                .on_size_change((size) => {
                  board.tall = size.height / zoom;
                })
                .children(all.map(column))
                .child(names(t, all, { board, scroll })),
            ),
          ),
      )
      .children(before ? [fade("left", 0, before, t.background, clear)] : [])
      .children(after ? [fade("right", left + room + beyond - after, after, clear, t.background)] : [])
      .children(strip.bar(t, "board", room, left));
  return rows ? rows.drawing(t.motion.cx, el) : el();
}

// Where the page draws the rings that turn in the columns' names, from the board's corner: a ring in here would have the whole page laid out at each
// step (home-rings.js). `down` is how far the page is past the board's top. One whose name goes down with the page, or that's cut at the board's edge,
// has a ring that holds still, and so has each while the columns are moved.
export function ringSpots(board, down) {
  const { all, left, room, beyond } = board.lies ?? {},
    { strip } = board,
    top = board.head + OVER;
  if (!strip.isStill) return null; // Till they rest.
  if (!all) return [];
  // It's drawn over the board, so one under a fade would stay clear of it: the name draws its own there.
  const [before, after] = sideFades(board.lies, strip);
  const isClear = (x, ends) => x >= before - left && x + RING <= Math.min(room + beyond - after, ends);
  const names = all.flatMap(({ id, mark, cards, x: from, each }) => {
    const starts = from - strip.px,
      x = starts + PAD + EDGE;
    return down <= top &&
      MARKS[mark]?.mark === "working" &&
      cards.some(({ waits }) => !waits) && // With all in it waiting their turn, nothing moves.
      isClear(x, starts + each)
      ? [{ key: turnsAt(id), x: x + RING / 2, y: top + NAMES / 2 }]
      : [];
  });
  const rings = all.map((one) => {
    const x = one.x - strip.px + PAD + SPOTS.x;
    return isClear(x, one.x - strip.px + one.each)
      ? cardRings(board, one, { x: x + RING / 2, top: top + NAMES, down: Math.max(0, down - top) })
      : [];
  });
  return Object.assign([...names, ...rings.flatMap((some) => some ?? [])], rings.includes(null) && { waits: true });
}
// Those of a column's cards, or null while the cards move: they'd go on without what they stand on. Each is clear of the name over them, with its fade, and of
// what's cut at the column's foot. `top` is where the cards start, and `down` how far the page has gone past that.
function cardRings(board, one, { x, top, down }) {
  const isOn = (card) => {
    const { state, gone } = one.says(card);
    return !gone && (state ?? card.mark) === "working";
  };
  if (!one.cards.some((card) => card.mark === "working")) return [];
  const its = board.column(one.id),
    inner = board.views?.get(`board-column-${one.id}`)?.motion?.rows?.views.get(CARDS)?.motion;
  if (inner?.isFolding || Date.now() - its.slidAt < RESTS_MS) return null;
  const scroll = one.isLong ? board.scrollOf(one.id) : null,
    y = scroll?.offset().y ?? 0,
    tall = scroll?.viewport_size().height ?? Infinity,
    tops = topsIn(board, one),
    from = Math.max(down, 0) + (down || y ? FADE : 0),
    to = tall - (scroll && tops.at(-1) - y > tall + 1 ? SCROLL_FADE : 0),
    [first, last] = nearIn(board, one);
  return one.cards.slice(first, last).flatMap((card, i) => {
    const mid = tops[first + i] - y + SPOTS.top + (card.number ? NUMBER : 0) + SPOTS.line / 2;
    return mid - RING / 2 >= from && mid + RING / 2 <= to && isOn(card)
      ? [{ key: `board-on-${one.id}-${card.id}`, x, y: top + mid, isArc: true }]
      : [];
  });
}
const turnsAt = (id) => `board-name-${id}`;

// The columns' names, which go down with the page for as long as their columns do. One row in a list of its own: Herdr asks for it on each frame,
// so they're never a step behind and nothing of ours is drawn for it (shared/scroll-bar.js has its bar the same way).
function names(theme, all, { board, scroll }) {
  const t = onLane(theme),
    { fill } = lookOf(t).lane;
  const name = (one, down) => {
    const { id, name, mark, aside, cards, each, x } = one,
      many = figures(cards.filter(({ isOver }) => !isOver).length, TEXT),
      taken = ICON + textPx(name, TEXT) * MEDIUM + textPx(String(cards.length), TEXT) + 4 * 8;
    const edge = (el) => {
      const y = down + (one.isLong ? (board.scrolls.get(id)?.offset().y ?? 0) : 0);
      const below = div().absolute().top(NAMES);
      if (cutsCard(board, one, y)) {
        const line = cut(t);
        return line
          ? el.child(
              below
                .id(`board-cut-${id}`)
                .left(PAD / 2)
                .w(each - 2 * PAD)
                .h(1)
                .bg(line),
            )
          : el;
      }
      return el.child(
        below
          .left(0)
          .w(each - PAD)
          .h(FADE)
          .child(solid(box(0, 0, each - PAD, FADE, 0), fadeDown(fill, at(fill, 0)))),
      );
    };
    return h_flex()
      .id(`board-name-${id}`)
      .absolute()
      .left(x + PAD / 2) // A little past its cards at either side, which go by under it.
      .w(each - PAD)
      .h(NAMES)
      .px(EDGE + PAD / 2)
      .gap(distance.next)
      .items_center()
      .when(down > 0, (e) => edge(e.bg(fill)))
      .children(
        !MARKS[mark]
          ? []
          : board.rings?.has(turnsAt(id))
            ? [div().w(RING).flex_none()] // The page turns it there.
            : [flushMark(t, MARKS[mark].mark, true)],
      )
      .child(
        div()
          .min_w(0)
          .truncate()
          .map(textStyle.group)
          .text_color(MARKS[mark] ? headColor(t, MARKS[mark].mark) : t.muted) // As the same group is in a list.
          .child(name),
      )
      .child(div().text_color(t.dim).child(many))
      .children(
        // Whole or not at all, as half of it says nothing.
        aside && taken + textPx(aside, TEXT) <= each - 2 * (PAD + EDGE)
          ? [h_flex().flex_1().justify_end().whitespace_nowrap().text_color(t.dim).child(aside)]
          : [],
      );
  };
  return div()
    .absolute()
    .inset_0()
    .child(
      v_virtual_list(
        "board-names",
        1,
        1,
        () => "names",
        () => {
          const down = Math.max(0, Math.min(scroll() - board.head - OVER, board.tall - 2 * NAMES));
          return [
            div()
              .relative()
              .h(1)
              .child(
                div()
                  .absolute()
                  .top(down)
                  .left(0)
                  .w(board.strip.positions.at(-1))
                  .h(NAMES)
                  .children(all.map((one) => name(one, down))),
              ),
          ];
        },
      ).size_full(),
    );
}

const CARDS = "cards"; // The view of a column's cards, in the one that scrolls them.
// Everything the looks of a column's cards come from, as one string, or null for one that has to be drawn each time.
function cardsLook(motion, board, one) {
  const its = board.column(one.id);
  if (motion?.folds.size || its.had === null) return null;
  const all = one.cards
    .filter((card, i) => (i >= its.from && i < its.to) || one.held.has(card))
    .map((card) => {
      const says = one.says(card);
      return says.open || says.gone ? null : [card, says, card.when && edgeOf(card)];
    });
  return all.includes(null) ? null : JSON.stringify([all, one.each, one.mark, one.cards.length, one.isLong]);
}
function columnLook(rows, key, board, one) {
  const motion = rows.views.get(key)?.motion?.rows?.views.get(CARDS)?.motion,
    look = motion ? cardsLook(motion, board, one) : null;
  return look && `${look} ${one.tall}`;
}

// A column: its cards, which scroll by themselves where they take more than the board is tall. Its cards are a view of their own within it, so what only
// has it take the wheel or let go of it, or grow by what a card opens, draws none of them.
function drawColumn(theme, board, one) {
  const { id, each, cards, isLong, tall } = one,
    t = onLane(theme),
    its = board.column(id),
    scroll = board.scrollOf(id),
    rows = t.motion.own?.id === `board-column-${id}` ? rowsIn(t.motion) : null, // Not before it has a view of its own.
    name = `board-scroll-${id}`,
    isSame = its.drew === one,
    draws = (t) => drawCards(t, board, its.now);
  const inside = () =>
    rows
      ? (isSame && rows.still(CARDS)) ||
        rows.row(theme, CARDS, draws, { look: cardsLook(rows.views.get(CARDS)?.motion, board, one) })
      : draws(theme);
  its.drew = one;
  const looks = (cx) => {
    const { now } = its,
      [from, to] = nearIn(board, now),
      own = rows?.views.get(CARDS);
    if (isLong) slides(board, its, scroll.offset().y, cx);
    // Again only once what's drawn ahead is half used up.
    if (Math.abs(from - its.from) > 1 || Math.abs(to - its.to) > 1 || (from === 0) !== (its.from === 0))
      cx.notify(own?.entity);
  };
  its.looks = looks;
  const list = (el) =>
      el.id(name).child(
        v_flex()
          .id(`${name}-in`)
          .when(isLong, (e) => e.on_scroll_wheel((e, cx) => turnedOver(board, id, scroll, e, cx)))
          .child(inside()),
      ),
    anchor = isLong ? board.glide.anchor(scroll) : null;
  const el = () =>
    v_flex()
      .w(each)
      .flex_1()
      .px(PAD)
      .pt(NAMES)
      .pb(cards.length ? (isLong ? LOW : 0) : PAD)
      .child(
        !isLong
          ? list(v_flex())
          : div()
              .relative()
              .w(each - 2 * PAD)
              .flex_1()
              // Taller by what its cards have open, as a column that fits is by itself.
              .min_h(tall + [...its.grew.values()].reduce((sum, px) => sum + px, 0))
              .on_mouse_down("left", () => {
                board.strip.onCard = true; // Its bar is dragged too, and not the board with it.
              })
              .on_size_change((_size, cx) => {
                looks(cx);
                if (board.rings?.follow) board.rings.soon(cx);
              })
              .child(
                list(
                  v_flex()
                    .absolute()
                    .inset_0()
                    // While the page moves the wheel is the page's, and Herdr would have this take it.
                    .map((e) => (board.turns.isPages ? e.overflow_hidden() : e.overflow_y_scroll()))
                    .track_scroll(scroll)
                    .on_scroll_wheel((_e, cx) => {
                      one.view.list?.release?.();
                      afterScroll(cx, looks);
                      if (board.turns.now === id) cx.stop_propagation(); // It has moved by now, or is at its end.
                    })
                    .on_window_mouse_move((_e, cx) => looks(cx)) // A drag of the bar says nothing by itself.
                    .children(down(scroll, anchor && scrollAnchor(anchor))), // For one an update brought, which goes on from where it was.
                ),
              )
              .children(
                scrollBar(t, name, scroll, {
                  right: -PAD,
                  ends: levelWith(0, UNDER), // From the first card's top to the last one's foot.
                  fades: lookOf(t).lane.fill,
                  filled: (y) => cutsCard(board, its.now, y),
                }),
              ),
      );
  return rows ? rows.drawing(t.motion.cx, el) : el();
}

// The rings over its cards go while it slides, by the wheel, its bar or a jump.
function slides(board, its, y, cx) {
  if (its.y === y) return;
  Object.assign(its, { y, slidAt: Date.now() });
  board.rings?.columnMoved(cx);
}

// A turn of the wheel over the cards, before the column itself hears it.
function turnedOver(board, id, scroll, e, cx) {
  const { x, y } = e.delta;
  if (Math.abs(x) > Math.abs(y) || e.modifiers?.shift) {
    // Sideways it's the board's, and the column would go down by it.
    if (!board.strip.wheel(e, cx, settings().zoom ?? 1) && !y) cx.stop_propagation();
    return;
  }
  const has = moreAt(scroll);
  if (y) board.turns.over(id, Boolean(y < 0 ? has?.under : has?.over));
  if (board.turns.now === id) board.glide.stop();
}

// Where a card would stand in a column that has none.
const emptyPlace = (t, id) =>
  h_flex()
    .id(`board-empty-${id}`)
    .h(EMPTY)
    .items_center()
    .justify_center()
    .rounded(cornersOf(t).card)
    .bg(at(lookOf(t).lane.card, 0.5))
    .text_color(t.dim)
    .child("Nothing here");

// The cards near what's in sight and those open, with the room of the others between them. A card that went to another column closes up here
// as it opens there. Both know how tall it is, so nothing is measured on the way.
function drawCards(theme, board, one) {
  const { id, cards, mark, each, held, isLong, view } = one,
    t = onLane(theme),
    its = board.column(id),
    list = `board-in-${id}`,
    { had } = its,
    tops = topsIn(board, one),
    [from, to] = nearIn(board, one),
    here = new Set(cards.map(({ id }) => id)),
    places = new Map(); // By card, of those that are drawn.
  if (!had) t.motion.forget(list);
  const items = cards
    .filter((card, i) => {
      if ((i < from || i >= to) && !held.has(card)) return false;
      places.set(card.id, i);
      return true;
    })
    .map((card) => ({ ...card, key: card.id }));
  for (const card of [...items, ...(had?.values() ?? [])])
    if (!t.motion.sizes.has(`${list}-${card.key}`)) t.motion.sizes.set(`${list}-${card.key}`, one.guess(card));
  if (had && !isStill())
    for (const card of items)
      if (!its.here.has(card.key) && !t.motion.folds.has(`${list}-${card.key}`))
        t.motion.fold(`${list}-${card.key}`, true, t.motion.cx, one.guess(card));
  const drawn = t.motion.leaving(list, items, t.motion.cx, { done: () => false, stays: ({ key }) => here.has(key) }),
    isOther = had && (here.size !== its.here.size || [...here].some((card) => !its.here.has(card)));
  // What came over a card you have open can't take it out of your sight, nor can another column.
  if (isOther && isLong && held.size) {
    const card = [...held].at(-1);
    if (its.saw.has(card.id) || !its.here.has(card.id))
      t.motion.cx?.timer.after(KEEPS_MS, (cx) => board.brings(id, card.id, cx));
  }
  Object.assign(its, {
    from,
    to,
    here,
    had: new Map(items.map((card) => [card.key, card])),
    said: new Map(drawn.map(({ item }) => [item.id, one.says(item)])),
  });
  its.saw = new Set([...held].filter((card) => isInSight(board, one, places.get(card.id))).map((card) => card.id));
  for (const key of its.grew.keys()) if (!drawn.some(({ item }) => item.id === key)) its.grew.delete(key);
  board.rings?.soon?.(t.motion.cx); // Its cards can stand elsewhere now, or be others.
  let last = 0;
  const rows = drawn.flatMap(({ item, open }) => {
    const i = places.get(item.id),
      over =
        i > last
          ? [
              div()
                .h(tops[i] - tops[last])
                .flex_none(),
            ]
          : [];
    if (i !== undefined) last = i + 1;
    const its = t.motion.spread(`${list}-${item.key}`, open, () => [
      div()
        .pb(UNDER)
        .child(drawCard(t, item, { ...one.says(item), ...one.does(item, t) }, { mark, each, board, view })),
    ]);
    return [
      ...over,
      div()
        .id(`board-row-${id}-${item.id}`)
        .flex_none()
        .on_size_change((size, cx) => sized(board, one, item, size.height / (settings().zoom ?? 1), cx))
        .children(its),
    ];
  });
  return v_flex()
    .children(rows)
    .children(
      last < cards.length
        ? [
            div()
              .h(tops.at(-1) - tops[last])
              .flex_none(),
          ]
        : [],
    )
    .children(cards.length ? [] : [emptyPlace(t, id)]);
}
// How tall a card is drawn, which moves those under it, and has a column that scrolls grow by what's open in it.
function sized(board, one, card, px, cx) {
  const its = board.column(one.id),
    key = sizeKey(one, card);
  if (board.sizes.get(key) === px) return;
  board.sizes.set(key, px);
  if (its.now) its.now.tops = null;
  if (board.rings?.follow) board.rings.soon(cx);
  const more = Math.max(0, px - one.guess(card)),
    was = its.grew.get(card.id) ?? 0;
  if (!was && ![...one.held].some(({ id }) => id === card.id)) return;
  if (more > 1) its.grew.set(card.id, more);
  else its.grew.delete(card.id);
  if (one.isLong && more !== was) board.redraw(one.id, cx);
}
function isInSight(board, one, i) {
  if (!one.isLong) return true;
  const tops = topsIn(board, one),
    scroll = board.scrollOf(one.id),
    { y } = scroll.offset();
  return tops[i + 1] > y && tops[i] < y + scroll.viewport_size().height;
}

// What its bars stand for, before the log is read: how wide a column is and how tall each of its cards (home-skeleton.js).
export const barsOf = (all) =>
  all.map(({ each, cards, first, guess, isLong }) => ({
    each,
    cards: [...cards.slice(0, first).map((card) => guess(card) - UNDER), ...(isLong ? [CUT - UNDER] : [])],
  }));
export { EDGE, NAMES, UNDER, cornersOf };
