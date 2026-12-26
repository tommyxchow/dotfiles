// Your requests on Home as a board (board-view.js), and the switch between it and the list. With a second list of work named on this computer
// (board-source.js) the switch has that too, by its name.
//
// To change it: `AS` is what it can show your requests as, and `boardAt` how much of the page a board takes.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings } from "herdr";
import { iconButton, switcher } from "./shared/buttons.js";
import { textPx } from "./shared/lines.js";
import { ROW, TEXT, lookOf } from "./shared/look.js";
import { bar, block, fainter } from "./shared/skeleton.js";
import { tipOn } from "./shared/tip.js";
import { requestsAs } from "./asked-board.js";
import { GAP, MOST, PAD } from "./board-strip.js";
import { MARKS, NAMES, UNDER, barsOf, cornersOf, drawBoard } from "./board-view.js";
import { WORDS, heading, section } from "./home-parts.js";
import { LEAD } from "./home-style.js";

const KEPT = "home.asked";
export const LIST = "list",
  BOARD = "board",
  TIMELINE = "timeline",
  OTHER = "other";
const AS = [
  { id: LIST, label: "List" },
  { id: BOARD, label: "Board" },
  { id: TIMELINE, label: "Timeline" },
];
export const NAME = "Your requests",
  SAYS = "What you asked for in chat, where it stands, and what came of it";
const LABEL_MOST = 18,
  WORDS_LEAST = Math.ceil(textPx(NAME, LEAD) * 1.06 + 8 + textPx("88 open", LEAD)), // So the switch is in one place whichever list is up.
  HEAD_LEAST = 420, // A narrower page has no room for the arrows beside the switch, and a swipe goes on all the same.
  COLUMNS_MOST = 7, // Your requests', with something in each.
  WIDER = 500; // A page wider than its two columns by this has room for more of the board, and lays it out from further left.

// Which of them shows, kept on this computer. One that isn't there any more is the board, since that's the nearest to it.
export const askedAs = (other) => {
  const it = localStorage.getItem(KEPT);
  return it === OTHER ? (other ? OTHER : BOARD) : it === BOARD || it === TIMELINE ? it : LIST;
};
export const keepAskedAs = (id) => localStorage.setItem(KEPT, id);

// How a page lies with a board on it, from `layoutOf`: `board` is { left, room, beyond }, all the page's width from its edge on, and with two columns
// what's over it is as wide as both.
export function boardAt(at, width) {
  const both = at.two ? at.main + at.gap + at.side : at.main,
    edge = Math.min(at.left, 76),
    most = Math.min(width - 2 * edge, COLUMNS_MOST * (MOST + GAP) - GAP),
    room = most >= both + WIDER ? most : both,
    left = room > both ? Math.floor((width - room) / 2) : at.left;
  return { ...at, left, both, board: { left, room, beyond: width - left - room } };
}

// The heading, the same over the list and the board. The switch comes right after the words and not at the page's edge, which is somewhere else in each,
// so it stays under the pointer that pressed it.
export function askedHeading(t, view, { name = NAME, many = null, says = SAYS, line = null }, arrows = []) {
  const { shown, choices, pick } = view.askedAs;
  const words = div()
    .id("asked-heading")
    .flex_none()
    .min_w(WORDS_LEAST)
    .map(tipOn(t, "asked-heading", says))
    .child(heading(t, "asked", name, many));
  return h_flex()
    .flex_wrap()
    .gap_x(16)
    .gap_y(4)
    .items_center()
    .child(words)
    .child(
      switcher("asked-as", choices, shown, t, (id, cx) =>
        view.onPage ? view.onPage((cx) => pick(id, cx)) : pick(id, cx),
      ),
    )
    .children(arrows)
    .children(line ? [div().min_w(0).truncate().text_color(t.dim).child(line)] : []);
}
export const choicesWith = (other) =>
  other
    ? [
        ...AS,
        {
          id: OTHER,
          label: other.name.length > LABEL_MOST ? `${other.name.slice(0, LABEL_MOST - 1).trimEnd()}…` : other.name,
          tip: other.name.length > LABEL_MOST ? other.name : null,
        },
      ]
    : AS;

const OVER = (columns) => new Set(columns.filter(({ mark }) => MARKS[mark]?.quiet).map(({ id }) => id));
export function board(t, view, cx) {
  const { board, askedAs, at } = view,
    isOther = askedAs.shown === OTHER,
    held = isOther ? board.held : view.held,
    live = isOther ? askedAs.other : (view.held.asks ?? view.requests);
  if (isOther && held.asks && held.asks.id !== live.id) held.drop();
  if (isOther) view.notes.look([], cx); // None of your requests is in sight.
  const now = isOther ? (held.asks ?? live) : live,
    source = isOther ? now : requestsAs(view, NAME, cx),
    over = OVER(source.columns),
    open = source.cards.filter((card) => !card.isOver && !over.has(card.state)).length,
    { all, draw, rows } = drawBoard(t, view, source, {
      ...at.board,
      short: at.short,
      tall: at.tall,
      scroll: view.down,
    });
  if (!isOther) view.lists?.("board", () => barsOf(all).slice(Math.round(board.strip.at)).slice(0, board.strip.whole));
  const el = () => {
    const { strip } = board,
      arrows = (t) =>
        h_flex()
          .gap(2)
          .children(
            [
              ["left", "Earlier columns", -1, !strip.atStart],
              ["right", "More columns", 1, !strip.atEnd],
            ].map(([way, says, by, can]) =>
              iconButton(`board-${way}`, `mods/tc-docs/chevron-${way}.svg`, can, t, (cx) => strip.step(by, cx), says),
            ),
          );
    return section(
      "asked",
      div()
        .id("board-head")
        .on_size_change((size) => {
          board.head = size.height / (settings().zoom ?? 1);
        })
        .child(
          askedHeading(
            t,
            view,
            isOther
              ? { name: source.name, many: open ? `${open} open` : null, says: null, line: source.line }
              : { many: open ? `${open} open` : null },
            strip.fits || at.board.room < HEAD_LEAST
              ? []
              : [rows ? rows.part(t, "board-arrows", arrows, div()) : arrows(t)],
          ),
        ),
      draw(),
    )
      .on_mouse_move(() => held.hold(now))
      .on_hover((over, cx) => {
        if (over) held.hold(now);
        else {
          held.drop();
          cx.notify();
        }
      });
  };
  return rows ? rows.drawing(t.motion.cx, el) : el();
}

// What stands for the columns before the log is read (home-skeleton.js).
export const boardBars = (t, { rows = [] }) =>
  h_flex()
    .items_stretch()
    .gap(GAP)
    .overflow_hidden()
    .children(
      rows.map(({ each, cards }, i) =>
        fainter(v_flex(), i)
          .w(each)
          .flex_none()
          .px(PAD)
          .rounded(cornersOf(t).column)
          .bg(lookOf(t).lane.fill)
          .child(
            h_flex()
              .h(NAMES)
              .px(12)
              .items_center()
              .child(bar(t, 110, TEXT, WORDS)),
          )
          .children(
            cards.map((tall) =>
              block(t, each - 2 * PAD, tall, cornersOf(t).card)
                .mb(UNDER)
                .bg(lookOf(t).lane.card)
                .child(
                  div()
                    .px(12)
                    .pt(10)
                    .child(bar(t, Math.round(each * 0.6), LEAD, WORDS)),
                ),
            ),
          ),
      ),
    );
