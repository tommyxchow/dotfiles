// Your requests on Home as a board (board-view.js), and the switch between it and the list. With a second list of work named on this computer
// (board-source.js) the switch has that too, by its name.
//
// To change it: `AS` is what it can show your requests as, and `boardAt` how much of the page a board takes.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings } from "herdr";
import { iconButton, switchPx, switcher } from "./shared/buttons.js";
import { textPx } from "./shared/lines.js";
import { ROW, TEXT, lookOf } from "./shared/look.js";
import { bar, block, fainter } from "./shared/skeleton.js";
import { tipOn } from "./shared/tip.js";
import { requestsAs } from "./asked-board.js";
import { GAP, PAD } from "./board-strip.js";
import { EDGE, MARKS, NAMES, UNDER, barsOf, cornersOf, drawBoard } from "./board-view.js";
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
  WORDS_LEAST = Math.ceil(textPx(NAME, LEAD) * 1.06 + 8 + textPx("888 open", LEAD)), // So the switch is in one place whichever list is up.
  APART = 16;

// Which of them shows, kept on this computer. One that isn't there any more is the board, since that's the nearest to it.
export const askedAs = (other) => {
  const it = localStorage.getItem(KEPT);
  return it === OTHER ? (other ? OTHER : BOARD) : it === BOARD || it === TIMELINE ? it : LIST;
};
export const keepAskedAs = (id) => localStorage.setItem(KEPT, id);

// Your requests take the page, with three columns and the next one's edge. A second list keeps the list layout.
export const boardAt = (at, width) => ({
  ...at,
  board: {
    room: at.wideBoard ? at.full : at.main,
    across: at.wideBoard ? 3 : Infinity,
    ...(at.wideBoard
      ? { left: at.edge, beyond: at.edge }
      : at.two
        ? { left: 0, beyond: 0 }
        : { left: at.left, beyond: width - at.left - at.main }),
  },
});

// The heading, the same over each of them, with the switch at the right edge of what's under it. After the words is what the one that's up has to go
// by, `tools` as { px(room), draw(room), under }, `px` how wide that is in so much room. With no room beside the switch it's left out, or with `under` it has
// a line of its own. On a page too narrow for the words and the switch that one goes under them, in every view alike.
export function askedHeading(t, view, { name = NAME, many = null, says = SAYS, line = null }, tools = null) {
  const { shown, choices, pick } = view.askedAs,
    room = view.at.main,
    switched = switchPx(choices.map(({ label }) => label)),
    isBeside = WORDS_LEAST + APART + switched <= room,
    left = room - WORDS_LEAST - switched - 2 * APART,
    fits = Boolean(tools) && isBeside && tools.px(left) <= left,
    isUnder = Boolean(tools?.under) && !fits;
  const words = div()
      .id("asked-heading")
      .flex_none()
      .map(tipOn(t, "asked-heading", says))
      .child(heading(t, "asked", name, many)),
    change = switcher("asked-as", choices, shown, t, (id, cx) =>
      view.onPage ? view.onPage((cx) => pick(id, cx)) : pick(id, cx),
    ),
    first = h_flex()
      .gap(APART)
      .items_center()
      .child(words)
      .children(fits ? [tools.draw(left)] : [])
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(t.dim)
          .children(line ? [line] : []),
      )
      .children(isBeside ? [change.flex_none()] : []);
  if (isBeside && !isUnder) return first;
  return v_flex()
    .gap(4)
    .child(first)
    .children(isBeside ? [] : [h_flex().justify_end().child(change)])
    .children(isUnder ? [h_flex().child(tools.draw(room))] : []);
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

export const earlierRequests = (t, view) =>
  section("asked", askedHeading(t, view, {}), div().text_color(t.dim).child("Earlier requests are in Timeline"));

const OVER = (columns) => new Set(columns.filter(({ mark }) => MARKS[mark]?.quiet).map(({ id }) => id));
export function board(t, view, cx) {
  const { board, askedAs, at } = view,
    isOther = askedAs.shown === OTHER,
    held = isOther ? board.held : view.held,
    live = isOther ? askedAs.other : (view.held.asks ?? view.requests);
  if (isOther && held.asks && held.asks.id !== live.id) held.drop();
  if (isOther) view.notes.look([], cx); // None of your requests is in sight.
  const now = isOther ? (held.asks ?? live) : live,
    source = isOther ? now : requestsAs(view, NAME, cx);
  if (!isOther && !source.cards.length && view.hasHistory) return earlierRequests(t, view);
  const over = OVER(source.columns),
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
            strip.fits
              ? null
              : {
                  px: () => 2 * ROW + 2,
                  draw: () => (rows ? rows.part(t, "board-arrows", arrows, div()) : arrows(t)),
                },
          ),
        ),
      at.wideBoard && at.full !== at.main
        ? div()
            .ml(at.edge - at.left)
            .w(at.full)
            .child(draw())
        : draw(),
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
              .px(EDGE)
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
