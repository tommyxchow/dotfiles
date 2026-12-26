// A board of any list of work: a column for each state, side by side, with a card for each thing in it. It knows nothing of what the work is. What it
// draws is a source, made by whoever has the work (asked-board.js for your requests, board-source.js for what a command prints):
//
//   { id, name, columns: [{ id, name, mark }], cards: [{ id, title, state, number, person, priority, kind, when, link, picture, note }] }
//
// `state` is a column's id and `when` a time in ms, and a card has null for what it doesn't know. One with `isOver` was just settled and isn't counted, and `hasStep`
// says that there's a button under it (`main`, below). A column's `mark` is one of MARKS, and the order of the two lists is the order on screen. A column that shows no more
// than its newest few till you ask for the rest has how many as `most`. A source can have more, for what a plain card can't say:
//   aside       of a column, what its name says at its end where there's room, and `from` of a card, what it says in place of when
//   isOpen(card)                whether it's open, for one that keeps that itself
//   has(card)                   whether it still knows one that has left its cards, which then closes up by the two under this
//   ends        the ids of columns whose emptiness is said nowhere, as another part of the page says what's in them
//   says(card)                  what's said of one besides, over what `plainSays` gives, and plain enough to tell whether it changed
//   does(card, { t, words })    what it does, over what `plainDoes` gives
//
// To change it: SPOTS is where everything on a card goes, the same on every one, REST how much of a long column shows, board-strip.js how wide
// the columns are, and `lane` in shared/look.js the colors of a column and its cards.

import { div, svg } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex, v_virtual_list } from "gpui-base";
import { settings } from "herdr";
import { iconButton, textButton } from "./shared/buttons.js";
import { day, dayAt } from "./shared/format.js";
import { figures } from "./shared/figures.js";
import { PICTURE } from "./shared/request-pictures.js";
import { linkTip } from "./shared/link-says.js";
import { drawnPx, textPx, wordLines } from "./shared/lines.js";
import { ICON, ROW, TEXT, lookOf, nested, onLane } from "./shared/look.js";
import { afterScroll, isStill, lit, more } from "./shared/motion.js";
import { isWeb, openOut, outArrow } from "./shared/outward.js";
import { pieceAt, topsOf } from "./shared/page.js";
import { down } from "./shared/stays-down.js";
import { rowsIn } from "./shared/row-views.js";
import { moreAt, scrollBar } from "./shared/scroll-bar.js";
import { named } from "./shared/session-line.js";
import { headColor, stateMark } from "./shared/work-states.js";
import { HeldList } from "./shared/held-list.js";
import { PEEK, peek, pictureOf } from "./asked-pictures.js";
import { at, box, down as fadeDown, solid } from "./shared/shapes.js";
import { BoardStrip, GAP, PAD, columnsIn } from "./board-strip.js";
import { NUMBER, hasPriority, isWay, numberLine, priorityMark, prioritySaid } from "./ticket-marks.js";
import { NEW, unreadDot } from "./home-parts.js";
import { LEAD, WHEN } from "./home-style.js";

// What a column can be marked as, each with the mark that state has everywhere (work-states.js), and how its cards stand out: what needs you is
// the brightest thing on the board, and what's over is the quietest.
export const MARKS = {
  needs: { mark: "blocked", loud: true }, // On a brighter card, in bolder words, and what to do about it is in sight.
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
  OVER = 8, // From the board's heading to the board (`section` in home-parts.js).
  MEDIUM = 1.06, // How much wider a new one's title is than the weight the lines are measured in.
  WHOLE_MOST = 8, // How many columns can show all they have at once.
  WORDS = 28, // The button under a column's cards, or what's said where there are none.
  FADE = 10, // Under a name that cards go by under.
  AHEAD = 400; // How far past what's in sight a long column is drawn.
// How much of a column shows until you ask for all of it, on a short page, a usual one and one as tall as my screen. At least LEAST_SHOWN, and one
// more rather than a button for a single card.
const REST = [320, 520, 880],
  LEAST_SHOWN = 3;

// What the board keeps between two draws. Home makes one and says when it's left.
export class Board {
  constructor() {
    this.strip = new BoardStrip();
    this.held = new HeldList();
    this.open = new Set(); // The cards unfolded, by the source's id and theirs. Your requests keep their own, which the list has too.
    // The columns that show all they have, each with how far down it is. Herdr lets go of a scroll with the view it was made in, so they come from
    // here, where the whole panel starts, and with all of them in use the first one's goes to the next.
    this.whole = new Map();
    this.spare = Array.from({ length: WHOLE_MOST }, () => ScrollHandle.new());
    this.columns = new Map(); // By column: { had, said, from, to }, `said` what each card said last.
    this.stood = { of: null, ids: new Set() }; // The columns that had something since you came, which stay as they empty.
    this.left = new Map(); // Your requests that were just settled, as they stood (asked-board.js).
    this.lines = new Map();
    this.sizes = new Map(); // How tall each open card is, as Herdr said it.
    this.head = 0; // How tall its heading is, and the columns.
    this.tall = 0;
  }
  column(id) {
    if (!this.columns.has(id)) this.columns.set(id, { had: null, said: new Map(), from: 0, to: 0 });
    return this.columns.get(id);
  }
  showsAll(id, all) {
    const had = this.whole.get(id);
    this.column(id).had = null; // The others don't come in one by one.
    this.whole.delete(id);
    if (had) this.spare.push(had);
    if (!all) return;
    if (!this.spare.length) this.showsAll(this.whole.keys().next().value, false);
    const scroll = this.spare.shift();
    scroll.scroll_to_item(0);
    this.whole.set(id, scroll);
  }
  // As you leave the page or show the list: what moved meanwhile isn't shown moving, and the columns that emptied go.
  leave() {
    for (const one of this.columns.values()) one.had = null;
    this.stood = { of: null, ids: new Set() };
    this.left.clear();
    this.held.drop();
    this.strip.drag = null;
    this.strip.onCard = false;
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

// What's said on a card past its shape, for a source that knows no more of it: { open, isNew, gone, note, person, app, quiet, link }. `gone` is for one
// that was just settled, as what it says till it goes, `app` the program of who's on it, for its icon, `quiet` a second name, and `state` how
// that one stands where the column doesn't say so (work-states.js).
// Its number is the way to where it links, and with none that's in its corner.
const cornerLink = (card) => (isWay(card) ? card.picture : (card.link ?? card.picture));
const keyOf = (of, card) => `${of}/${card.id}`;
const plainSays = (card, board, of) => ({
  open: board.open.has(keyOf(of, card)),
  isNew: false,
  gone: null,
  note: card.note,
  person: card.person,
  app: null,
  state: null,
  quiet: null,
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
            .pt(12)
            .child(peek(t, `${id}-picture`, picture, found)),
        ]
      : []),
    ...(isWeb(link)
      ? [
          h_flex()
            .pt(12)
            .pb(4)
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
// A column's corners, and those of a card in it, which run level with them.
const cornersOf = (t) => ({ column: lookOf(t).box, card: nested(lookOf(t).box, PAD) });
// What stands in the corner takes: what it links to, the dot of a new one and when it changed.
const edgeOf = ({ when, from }) => from ?? (when ? day(when) : null);
// With a dot or a link before it, when has as much room on every card, so those are in one column down the board's. Alone it's as wide as its words.
const whenPx = ({ link, picture = null, isNew = false, when, from }) =>
  when ? Math.max(link || picture || isNew ? WHEN : 0, textPx(edgeOf({ when, from }), TEXT)) : 0;
const cornerPx = ({ link, picture = null, isNew = false, when, from }) =>
  (link || picture ? SPOTS.foot + 6 : 0) + (isNew ? NEW + 6 : 0) + whenPx({ link, picture, isNew, when, from });
// What you do about one is under it, with the corner beside it where nobody is on it.
const BUTTON = 8 + ROW + 4;
// The words of a title, which one that's new or needs you has bolder.
const wordsFor = (words, isBold) => (isBold ? words / MEDIUM : words);
// With nobody on it and nothing said of it, that corner would be a line of its own under the title. It shares the title's last one where that leaves
// room, and it's in the same corner either way. `last` is how wide that line is.
const isShared = (its, lines, last, words) =>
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
  (isShared({ ...card, link: cornerLink(card), picture: null }, lines, last, words) || (card.hasStep && !card.person)
    ? 0
    : SPOTS.gap + SPOTS.foot) +
  (card.hasStep ? BUTTON : 0) +
  SPOTS.low +
  UNDER;

const icons = { doc: "mods/tc-docs/file-text.svg", picture: "mods/tc-docs/image.svg", file: "mods/tc-docs/file.svg" };
const iconFor = (link) =>
  isWeb(link) ? null : PICTURE.test(link) ? icons.picture : /\.md(?:#.*)?$/i.test(link) ? icons.doc : icons.file;

function drawCard(t, card, its, { mark, each, board, view }) {
  const { x, top, low, titles, foot, gap } = SPOTS,
    { card: fill, over, press: pressed, loud: loudFill } = lookOf(t).lane,
    box = cornersOf(t).card,
    { id, open, isNew, gone, person, app, quiet, menu, press, inside, main, behind, wears, state, toldWhen } = its,
    { loud = false, quiet: isOver = false } = MARKS[mark] ?? {},
    does = gone ? behind?.() : main?.(),
    link = does ? null : its.link, // It's where that goes.
    isBold = isNew || loud,
    words = wordsIn(each),
    room = wordsFor(words, isBold),
    all = board.linesOf(card.title, room),
    isCut = all.length > titles,
    folds = t.motion.folds.has(id),
    shows = open || folds,
    first = isCut && !shows ? wordLines(card.title, LEAD, room, titles) : all.slice(0, titles),
    ink = gone ? t.dim : isOver && !isNew && !open ? t.muted : t.foreground,
    note = firstLine(its.note),
    shares =
      !gone &&
      isShared(
        {
          person,
          note: its.note,
          priority: card.priority,
          link,
          isNew,
          when: card.when,
          from: card.from,
          hasStep: does,
        },
        all.length,
        drawnPx(all.at(-1), LEAD) * (isBold ? MEDIUM : 1),
        words,
      );
  const title = (line) =>
    lineOf(line, LEAD)
      .when(isBold, (e) => e.font_medium())
      .text_color(ink);
  const short = () =>
    h_flex().h(SPOTS.note).gap(6).items_center().text_color(t.muted).child(div().min_w(0).truncate().child(note));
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
    ...(card.when && !(toldWhen && shows)
      ? [
          h_flex()
            .min_w(whenPx({ link: gone ? null : link, isNew, when: card.when, from: card.from }))
            .justify_end()
            .flex_none()
            .whitespace_nowrap()
            .text_color(t.dim)
            .child(figures(edgeOf(card), TEXT)),
        ]
      : []),
  ];
  const el = v_flex()
    .w(each - 2 * PAD)
    .flex_none()
    .px(x)
    .pt(top)
    .pb(low)
    .bg(loud && !gone ? loudFill : fill); // Past what the pointer gives any other, or one under it looks like it needs you.
  return (
    gone
      ? el.id(id).rounded(box)
      : lit(t, id, el, { radius: box, ...(loud ? more(t) : { color: over, press: pressed }) })
          .cursor_pointer()
          .on_click((_e, cx) => {
            press(cx);
            cx.notify();
          })
  )
    .on_mouse_down("left", () => {
      board.strip.onCard = true;
    })
    .map(wears)
    .when(menu.length > 0 && !gone, (e) => e.on_mouse_down("right", (e, cx) => view.menu(menu, e, cx)))
    .children(card.number ? [numberLine(t, id, card)] : [])
    .children(
      first.map((line, i) =>
        shares && i === first.length - 1
          ? h_flex().h(SPOTS.line).gap(6).items_center().child(title(line).flex_1().min_w(0)).children(corner())
          : title(line),
      ),
    )
    .child(
      div()
        .id(`${id}-body`)
        .min_h(note ? SPOTS.note : 0) // What it says opens out of this line, so nothing under it moves up first.
        .children(
          shows
            ? t.motion.folded(id, open, () => [...all.slice(titles).map(title), v_flex().pt(4).children(inside())])
            : note
              ? [short()]
              : [],
        ),
    )
    .children(
      shares || (does && !(person && !shows)) || (toldWhen && shows && !corner().length) // Open, who has it is over what they said, so the time stands beside the button.
        ? []
        : [
            h_flex()
              .h(foot)
              .mt(gap)
              .gap(6)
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
                            .mr(6)
                            .flex_none()
                            .child(priorityMark(t, id, card.priority, isOver)),
                        ]
                      : [],
                  )
                  .children(person && !shows ? named(t, person, app ? [{ name: person, app }] : []) : [])
                  .children(
                    state && !shows // Open, the line over what came of it says who has it.
                      ? [
                          div()
                            .ml(person ? 6 : 0)
                            .flex_none()
                            .child(stateMark(t, state, true)),
                        ]
                      : [],
                  )
                  .children(
                    quiet && !state && !shows && fitsBeside(person, quiet, words)
                      ? [div().ml(6).flex_none().whitespace_nowrap().text_color(t.dim).child(quiet)]
                      : [],
                  ),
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
                (person && !shows) || gone ? [] : [h_flex().h(ROW).mt(8).gap(6).items_center().children(corner())],
              ),
          ]
        : [],
    )
    .children(its.rest ? t.motion.folded(`${id}-low`, open && !gone, its.rest) : []);
}
// Its character's name after its task's, where both have room beside the rest of the foot.
const fitsBeside = (person, quiet, words) =>
  ICON + 4 + textPx(person, TEXT) + 6 + textPx(quiet, TEXT) + 2 * 6 + SPOTS.foot + WHEN <= words;

// ---- the columns

// Which columns the board has, each with its cards: those with something, and those that had since you came, so none goes from under your eyes. The
// others take no room and are only named, `empty`.
function filled(board, { id, of = id, columns, cards }) {
  const { stood } = board;
  if (stood.of !== of) {
    Object.assign(stood, { of, ids: new Set() });
    for (const its of board.columns.values()) its.had = null; // Another list's cards don't go one by one.
  }
  const by = new Map(columns.map((column) => [column.id, { ...column, cards: [] }]));
  for (const card of cards) by.get(card.state)?.cards.push(card);
  const all = [...by.values()];
  for (const { id, cards } of all) if (cards.length) stood.ids.add(id);
  return { shown: all.filter(({ id }) => stood.ids.has(id)), empty: all.filter(({ id }) => !stood.ids.has(id)) };
}

// The board under its heading, `at.room` wide with `at.left` and `at.beyond` of the page beside it, which it runs across to both edges. `t` is of
// the part it's drawn in, and `scroll` is how far down the page the top of it is, for the columns' names, which stay in sight.
export function drawBoard(t, view, source, at) {
  const { board } = view,
    rows = view.onPage ? rowsIn(t.motion) : null, // Not before the part has a view of its own.
    { strip } = board,
    { shown, empty } = filled(board, source),
    { whole, each } = columnsIn(at.room, at.beyond, shown.length),
    pitch = each + GAP;
  strip.stands(
    source.id,
    shown.map(({ id }) => id),
    { whole, pitch },
  );
  strip.views = rows?.views ?? null;
  const rest = REST[at.short ? 0 : at.tall ? 2 : 1],
    all = shown.map((column) => columnOf(board, view, source, column, { each, rest }));
  const draw = (t) => drawStrip(t, view, all, { ...at, each, pitch, inOwn: Boolean(rows) });
  const drawing = () =>
    v_flex()
      .child(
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
      )
      .children(
        emptyLine(
          t,
          empty.filter(({ id }) => !source.ends?.includes(id)),
          at.room,
        ),
      );
  return { all, draw: drawing, rows };
}

const MOST_NAMED = 6;
// Nothing in “Working” or “Not started”, each in quotes, since a name can read as part of the sentence.
function emptyLine(t, empty, room) {
  if (!empty.length) return [];
  const names = empty.slice(0, MOST_NAMED).map(({ name }) => `“${name}”`),
    last = names.pop(),
    says = `Nothing in ${names.length ? `${names.join(", ")} or ` : ""}${last}`;
  return [div().id("board-empty").pt(8).max_w(room).truncate().text_color(t.dim).child(says)];
}

// A column as this draw has it: what it shows, how tall that is, and `look`, all of what its view draws from, or null while something in it moves
// or is open.
function columnOf(board, view, source, { id: own, name, mark, aside, cards, most = Infinity }, { each, rest }) {
  const id = `${source.id}-${own}`, // Two lists can both have a "done".
    words = wordsIn(each),
    room = wordsFor(words, MARKS[mark]?.loud),
    guess = (card) => {
      const key = `${room} ${card.title}`,
        // One nobody has seen yet is measured as it comes into sight: a few hundred at once take longer than a draw has.
        all = board.lines.get(key),
        px = pxOf(card.title) * (words / room);
      return all
        ? tallOf(card, all.length, drawnPx(all.at(-1), LEAD) * (words / room), words)
        : tallOf(card, Math.max(1, Math.ceil(px / words)), px % words, words);
    },
    isAll = board.whole.has(id);
  // What's left is one press away, and a button for a single card would take the room that card needs.
  let tall = 0,
    n = 0;
  for (; n < cards.length; n++) {
    board.linesOf(cards[n].title, room);
    const next = guess(cards[n]);
    if ((tall + next > rest || n >= most) && n >= LEAST_SHOWN && cards.length - n > 1) break;
    tall += next;
  }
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
    held = new Set(cards.filter(source.isOpen ?? ((card) => board.open.has(keyOf(source.id, card))))),
    some = cards.filter((card, i) => i < n || held.has(card));
  return {
    id,
    name,
    mark,
    aside,
    cards,
    some,
    left: cards.length - some.length,
    tall,
    isAll: isAll && cards.length > n,
    each,
    held,
    guess,
    says,
    does,
  };
}
// About how wide a title is, by its letters alone.
const pxOf = (title) => title.length * LEAD * 0.52;

function drawStrip(t, view, all, { left, room, beyond, each, pitch, scroll, inOwn }) {
  const { board } = view,
    { strip } = board,
    zoom = settings().zoom ?? 1,
    rows = inOwn ? rowsIn(t.motion) : null,
    // At rest only the columns in sight are drawn, those at the page's edges too.
    inSight = (i) => !strip.isStill || (i > strip.at - 1 - left / pitch && i < strip.at + strip.whole + beyond / pitch);
  const column = (one, i) => {
    const key = `board-column-${one.id}`,
      box = v_flex().id(`${key}-box`).w(each).flex_none().rounded(cornersOf(t).column).bg(lookOf(t).lane.fill),
      draw = (t) => drawColumn(t, view, one);
    if (!inSight(i) && !one.held.size) return box.h(NAMES + one.tall + footOf(one));
    return rows ? rows.part(t, key, draw, box, { look: lookIn(rows, key, view, one) }) : box.child(draw(t));
  };
  const el = () =>
    div()
      .id("board")
      .relative()
      .w_full()
      .overflow_hidden()
      .on_scroll_wheel((e, cx) => strip.wheel(e, cx, zoom))
      .on_mouse_down("left", (e, cx) => strip.down(e, cx))
      .when(Boolean(strip.drag), (e) =>
        e
          .cursor_grabbing()
          .on_window_mouse_move((e, cx) => strip.drags(e, cx, zoom))
          .on_window_mouse_up("left", (_e, cx) => strip.up(cx)),
      )
      .child(
        div()
          .pl(left)
          .child(
            strip.place(
              h_flex()
                .id("board-columns")
                .w(all.length * pitch)
                .gap(GAP)
                .items_stretch() // All as tall as the longest, so they're one board, and an empty one is as much of a place as a full one.
                .on_size_change((size) => {
                  board.tall = size.height / zoom;
                })
                .children(all.map(column))
                .child(names(t, all, { board, pitch, each, scroll })),
            ),
          ),
      );
  return rows ? rows.drawing(t.motion.cx, el) : el();
}

// The columns' names, which go down with the page for as long as their columns do. One row in a list of its own: Herdr asks for it on each frame,
// so they're never a step behind and nothing of ours is drawn for it (shared/scroll-bar.js has its bar the same way).
function names(theme, all, { board, pitch, each, scroll }) {
  const t = onLane(theme),
    { fill } = lookOf(t).lane;
  const name = ({ id, name, mark, aside, cards }, i, isDown) => {
    const many = figures(cards.filter(({ isOver }) => !isOver).length, TEXT),
      taken = ICON + textPx(name, TEXT) * MEDIUM + textPx(String(cards.length), TEXT) + 4 * 8;
    return h_flex()
      .id(`board-name-${id}`)
      .absolute()
      .left(i * pitch + PAD / 2) // A little past its cards at either side, which go by under it.
      .w(each - PAD)
      .h(NAMES)
      .px(SPOTS.x + PAD / 2)
      .gap(8)
      .items_center()
      .when(isDown, (e) =>
        e.bg(fill).child(
          div()
            .absolute()
            .top(NAMES)
            .left(0)
            .w(each - PAD)
            .h(FADE)
            .child(solid(box(0, 0, each - PAD, FADE, 0), fadeDown(fill, at(fill, 0)))),
        ),
      )
      .children(
        [stateMark(t, MARKS[mark]?.mark, true)]
          .filter(Boolean)
          .map((el) => h_flex().size(ICON).flex_none().items_center().justify_center().child(el)),
      )
      .child(
        div()
          .min_w(0)
          .truncate()
          .font_medium()
          .text_color(MARKS[mark] ? headColor(t, MARKS[mark].mark) : t.muted) // As the same group is in a list.
          .child(name),
      )
      .child(div().text_color(t.dim).child(many))
      .children(
        // Whole or not at all, as half of it says nothing.
        aside && taken + textPx(aside, TEXT) <= wordsIn(each)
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
                  .w(all.length * pitch)
                  .h(NAMES)
                  .children(all.map((one, i) => name(one, i, down > 0))),
              ),
          ];
        },
      ).size_full(),
    );
}

// Everything a column's looks come from, as one string, or null for one that has to be drawn each time.
function lookIn(rows, key, view, one) {
  const { board } = view,
    folds = rows.views.get(key)?.motion?.folds;
  if (one.isAll || folds?.size || board.column(one.id).had === null) return null;
  const all = one.some.map((card) => {
    const says = one.says(card);
    return says.open || says.gone ? null : [card, says, card.when && edgeOf(card)];
  });
  return all.includes(null) ? null : JSON.stringify([all, one.each, one.left, one.mark, one.cards.length]);
}

// Whether it ends in its button or in "Nothing here", which has the column's own room under it. A card brings its own.
const endsInWords = ({ some, left, isAll }) => isAll || left > 0 || !some.length;
const footOf = (one) => (endsInWords(one) ? WORDS + PAD : 0);

function drawColumn(theme, view, one) {
  const { board } = view,
    { id, some, left, mark, each } = one,
    t = onLane(theme),
    isAll = one.isAll && board.whole.has(id), // It draws by itself too, as after a press on its own button.
    its = board.column(id),
    list = `board-in-${id}`,
    card = (card) => drawCard(t, card, { ...one.says(card), ...one.does(card, t) }, { mark, each, board, view });
  const button = (label, all) =>
    h_flex()
      .h(WORDS)
      .ml(SPOTS.x - 10) // Its words are 10 in from its own edge, and stand under the cards' words.
      .child(
        textButton(
          `board-${id}-${all ? "all" : "less"}`,
          label,
          t,
          () => {
            board.showsAll(id, all);
            t.motion.forget(list);
            view.onPage?.(() => {}); // What it shows is worked out with the board.
          },
          null,
          true,
        ),
      );
  const inside = isAll ? [longColumn(t, view, one, card), button("Show less", false)] : [];
  if (!isAll) {
    // A card that went to another column closes up here as it opens there. Both know how tall it is, so nothing is measured on the way.
    const { had } = its;
    if (!had) t.motion.forget(list);
    const items = some.map((card) => ({ ...card, key: card.id }));
    for (const card of [...items, ...(had?.values() ?? [])])
      if (!t.motion.sizes.has(`${list}-${card.key}`)) t.motion.sizes.set(`${list}-${card.key}`, one.guess(card));
    if (had && !isStill())
      for (const card of items)
        if (!had.has(card.key) && !t.motion.folds.has(`${list}-${card.key}`))
          t.motion.fold(`${list}-${card.key}`, true, t.motion.cx, one.guess(card));
    const drawn = t.motion.leaving(list, items, t.motion.cx, { done: () => false });
    its.had = new Map(items.map((card) => [card.key, card]));
    its.said = new Map(drawn.map(({ item }) => [item.id, one.says(item)]));
    inside.push(
      ...drawn.flatMap(({ item, open }) =>
        t.motion.spread(`${list}-${item.key}`, open, () => [div().pb(UNDER).child(card(item))]),
      ),
      ...(some.length ? [] : [h_flex().h(WORDS).px(SPOTS.x).text_color(t.dim).child("Nothing here")]),
      ...(left > 0 ? [button(`Show all ${one.cards.length}`, true)] : []),
    );
  }
  return v_flex()
    .w(each)
    .px(PAD)
    .pt(NAMES)
    .pb(endsInWords(one) ? PAD : 0)
    .children(inside);
}

// All of a column's cards in the room its first ones had, so nothing under it moves: it scrolls by itself, with only what's near the middle of
// it drawn, and at either end the wheel goes on to the page.
function longColumn(t, view, one, card) {
  const { board } = view,
    { id, cards, tall, each, held } = one,
    its = board.column(id),
    scroll = board.whole.get(id),
    key = (one) => `${id} ${one.id}`,
    now = () => topsOf(cards.map((card) => board.sizes.get(key(card)) ?? one.guess(card)));
  /** @returns {[number, number, number[]]} */
  const near = () => {
    const tops = now(),
      y = scroll.offset().y;
    return [pieceAt(tops, y - AHEAD), Math.min(cards.length, pieceAt(tops, y + tall + AHEAD) + 1), tops];
  };
  const [from, to, tops] = near();
  Object.assign(its, { from, to });
  // Those near and those open, with the room of the others between them.
  const drawn = cards.map((_card, i) => i).filter((i) => (i >= from && i < to) || held.has(cards[i])),
    room = (from, to) =>
      div()
        .h(tops[to] - tops[from])
        .flex_none();
  const looks = (cx) => {
    const [a, b] = near();
    // Again only once what's drawn ahead is half used up.
    if (Math.abs(a - its.from) > 1 || Math.abs(b - its.to) > 1 || (a === 0) !== (its.from === 0)) cx.notify();
  };
  return div()
    .relative()
    .w(each - 2 * PAD)
    .h(tall)
    .flex_none()
    .on_mouse_down("left", () => {
      board.strip.onCard = true; // Its bar is dragged too, and not the board with it.
    })
    .child(
      v_flex()
        .id(`board-scroll-${id}`)
        .size_full()
        .overflow_y_scroll()
        .track_scroll(scroll)
        .on_scroll_wheel((e, cx) => {
          afterScroll(cx, looks);
          const more = moreAt(scroll),
            { x, y } = e.delta;
          if (Math.abs(x) > Math.abs(y) || e.modifiers?.shift || !more) return; // The board's own.
          if (y < 0 ? more.under : more.over) cx.stop_propagation();
        })
        .on_window_mouse_move((_e, cx) => looks(cx)) // A drag of the bar says nothing by itself.
        .children(down(scroll)) // For one an update brought, which goes on from where it was.
        .children(
          drawn.flatMap((i, n) => [
            room(n ? drawn[n - 1] + 1 : 0, i),
            div()
              .id(`board-row-${id}-${cards[i].id}`)
              .flex_none()
              .pb(UNDER)
              .on_size_change((size) => board.sizes.set(key(cards[i]), size.height / (settings().zoom ?? 1)))
              .child(card(cards[i])),
          ]),
        )
        .child(room(drawn.length ? drawn.at(-1) + 1 : 0, cards.length)),
    )
    .children(scrollBar(t, `board-scroll-${id}`, scroll, { right: -PAD - 1, stays: true, fades: lookOf(t).lane.fill }));
}

// What its bars stand for, before the log is read: how wide a column is and how tall each of its cards (home-skeleton.js).
export const barsOf = (all) =>
  all.map(({ each, some, guess }) => ({ each, cards: some.slice(0, 6).map((card) => guess(card) - UNDER) }));
export { NAMES, UNDER, cornersOf };
