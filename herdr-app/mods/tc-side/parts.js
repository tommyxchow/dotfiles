// What the sidebar's Inbox (inbox.js) and the sections under the agents (sections.js) are both drawn
// with, so their headings and rows line up.

import { fewOf } from "./shared/format.js";
import { ICON_GAP, firstIcon, inkFirst } from "./shared/ink.js";
import { GAP, INDENT_PX, LINE_PX, iconFirst, line } from "./shared/row.js";
export { GAP, INDENT_PX, LINE_PX, iconFirst, line };
// Every row of two lines in the Inbox is as tall, with a button in it or without (Tommy, 12/31): this far between its lines, and this much at
// either end, out of which comes what a button takes past its line.
export const LINES_GAP = 4,
  ROW_PAD = 6,
  TWO_LINES = 2 * LINE_PX + LINES_GAP + 2 * ROW_PAD;
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { home, machines, settings } from "herdr";
import { figures, figuresPx } from "./shared/figures.js";
import { CELL, PAGES_OPEN, PANE_STRIP } from "./shared/folded.js";
import { railWidth } from "./sidebar.js";
import {
  buttonSide,
  distance,
  TEXT,
  ROW,
  ICON,
  RAIL_W,
  FLOAT_CLEAR,
  FLOAT_ENDS,
  WORDS_TALL,
  lookOf,
  nested,
  raised,
  textStyle,
} from "./shared/look.js";
import { windowRoom } from "./shared/place.js";
import { textPx } from "./shared/lines.js";
import { nameRed, nameWeight, rowWeight } from "./shared/names.js";
import { panelKeys, LIT, NO_FILL, foldArrow, lights, shy } from "./shared/motion.js";
import { tipOn, tipRoom } from "./shared/tip.js";
import { spoken } from "./shared/titles.js";
import { SHELLS_ONLY } from "./shared/waiting.js";
import { sectionLine } from "./shared/gaps.js";
import { barRoom, scrollBar } from "./shared/scroll-bar.js";

// No such folder yet, or too many watches: look again this often, like the Docs page does.
export const RETRY_MS = 60_000;
// Often enough that an ended session shows within about 15 seconds; a look only compares lists.
export const TICK_MS = 5000;
// A row's text starts after its icon and its gap; its padding and the list's take 16 a side.
export const SIDES_PX = 32;
// What's between two things in the sidebar is set here alone, and goes by what's next (Tommy, 12/28: "you're supposed to only have spacing between and
// not the same one on the outside edges"):
// - A heading is ROW tall with HEADING_BOTTOM under it, open or folded, so folded ones stand 30 apart, and pressing one never moves it.
// - `underRows` is what's under the last row of an open one. Before another heading it parts the two. Before a line, or the sidebar's end, it's no
//   more than a folded heading has, so the line has the same room over it, from the letters, as under it. It's a part of the rows, so it folds with them.
// - Two sections have a line between them (`lineOver`), SECTION_END under the one and HEADING_TOP over the other. A row's own room under its letters
//   and a heading's over its own come to the rest.
export const HEADING_TOP = 8,
  HEADING_BOTTOM = 2,
  SECTION_END = HEADING_TOP - HEADING_BOTTOM,
  LIST_END = HEADING_TOP; // Under the last thing in the sidebar.
// `next` is "heading", "line", or null at the end of a card, whose own room is under it. `had` is what the last row has under it already, where rows stand a pixel apart.
export const underRows = (next, had = 0) => (next ? (next === "heading" ? 16 : HEADING_BOTTOM) - had : 0);
export const rowsEnd = (id, next, had) => div().id(`rows-end-${id}`).h(underRows(next, had)).flex_none();
// As tall as the line is, among the rows, whose list starts 8px in.
export const lineOver = (id, t) =>
  div().id(`rule-${id}`).relative().flex_none().h(1).mx(-distance.side).mt(SECTION_END).child(sectionLine(t));
// Over the first heading of all, after the part's own pixel, so it's on one line with the row over the page beside it.
export const FIRST_TOP = (PANE_STRIP - ROW) / 2 - PAGES_OPEN;
export const DOCS_ICONS = "mods/tc-docs";

export const userHome = () => home().replace(/\\/g, "/");
export const hqDir = () => `${userHome()}/.local/state/hq`;
// HQ while an agent runs in it. The label outlives the session, so a shell left behind there doesn't count.
export { isHq } from "./shared/session-name.js";
export { nameOf, spoken } from "./shared/titles.js";
// A session's last words, not Claude Code's count of the commands it left running.
export const sayOf = (k) => {
  const msg = typeof k.report === "string" ? k.report : k.report?.msg;
  return msg && !SHELLS_ONLY.test(msg) ? spoken(msg) : null;
};
// Until when HQ starts nothing new, in its words, or null: the Inbox part reads it, and HQ's row is in the Agents part.
export const HOLDING = "tc.side.holding";
// What each session with something to push waits for first, by its name, in HQ's words for what has to land before it.
export const HELD = "tc.side.held";
// Told to the Inbox as a session's words are pressed: the question it waits on, to open there.
export { SHOW } from "./shared/made-for-you.js";
// While Herdr starts, or has lost this computer's terminals, there would seem to be no agents.
export const loading = () => machines().some((m) => m.name === null && m.layout !== "ready");

// Says how tall `el` is, in our px. Herdr knows an element by its id through a reload of the mod, and says nothing of one
// that's still as tall, so what it's asked about is an unseen layer of the same size, new with each load.
const LOAD = `load-${Date.now()}`;
export const sized = (id, tell) => (el) =>
  el.relative().child(
    div()
      .id(LOAD)
      .absolute()
      .inset_0()
      .child(
        div()
          .id(`${id}-size`)
          .size_full()
          .on_size_change((size, cx) => tell(size.height / (settings().zoom ?? 1), cx)),
      ),
  );

// A name in the sidebar (shared/names.js). Its color says whose turn it is: one that needs you or went wrong is red, and
// every other has one brightness (Tommy, 12/25: "maybe they should change color when they need my attention", in place of bold). As it turns, one
// color fades over the other, which takes an `id`.
const TURNED_MS = 2 * LIT.duration;
// `alone` is for a list of one-line rows.
export const nameWords = (t, words, needs = false, id = null, alone = false) => {
  const its = (color) =>
    (alone ? rowWeight : nameWeight)(div().h(LINE_PX).line_height(`${LINE_PX}px`).min_w(0).truncate())
      .text_color(color)
      .child(words);
  if (!id || !t.motion?.aside) return its(needs ? nameRed(t) : t.foreground);
  const key = `needs-${id}`;
  let isUp = false;
  const comes = t.motion.aside(key, needs, "name", (el, up) => {
    isUp = up;
    return el.opacity(up ? 1 : 0).transition("opacity", LIT);
  });
  if (!comes) return its(t.foreground);
  // Both are there only while it turns. At rest the red one keeps its policy, or it would go at once, without a fade.
  const { up, since = 0 } = t.motion.asides.get(key),
    red = comes(its(nameRed(t)).id(key));
  if (needs && up && Date.now() - since > TURNED_MS) return div().relative().min_w(0).child(red);
  return div()
    .relative()
    .min_w(0)
    .child(
      its(t.foreground)
        .id(`calm-${id}`)
        .opacity(isUp ? 0 : 1)
        .transition("opacity", LIT),
    )
    .child(red.absolute().inset_0());
};

// Between the parts of a heading, and between the lead of a question and its words.
export const BESIDE = ICON_GAP;
// A heading's fold arrow, first in it, in the column its rows have their icons in, so its words start where theirs do. A row that has
// a mark of its own there has its arrow at its end.
export const headArrow = (t, id, open) =>
  div()
    .flex_none()
    .map(inkFirst(CHEVRONS.open))
    .child(foldArrow(t, id, open));
// That column with no arrow in it, for a heading that doesn't fold.
export const noArrow = () => div().w(ICON).flex_none();
// The same column in a heading that has an icon: the icon at rest, and the fold arrow in its place while the pointer is on the heading, or
// the keyboard on its stop here, and all the while it's folded. Each is a layer over the whole heading, which Herdr shows and hides by
// itself, so a pointer passing by draws nothing of ours. It's their color that goes, since a hover that changes opacity makes a ring that turns
// anywhere in the panel dear (docs/mods.md, "What a drawing costs"). `press` is null for its look alone, with nothing to press. `says` is its name, and `words`
// what color that has, which both take, or `color` for the icon. One that's closed only since its rows are out of sight isn't `folded`.
export function headMark(t, id, open, { icon, color = null, words = t.muted, folded = !open, press, says }) {
  const arrowUp = folded || pressedHead.get(t.motion) === id;
  const layer = (name, shown, color) =>
      div()
        .id(`${id}-${name}`)
        .absolute()
        .inset_0()
        .pl(distance.side)
        .flex()
        .items_center()
        .text_color(shown ? color : NO_FILL),
    glyph = (path) => svg(path).size(ICON).flex_none();
  // As in row-end.js: it has no size until the keyboard is on it, since a press on it would take the keyboard from your terminal.
  const stop = () =>
    div()
      .id(`${id}-stop`)
      .absolute()
      .top(-STOP_PAST)
      .left(-STOP_PAST)
      .size(0)
      .flex()
      .items_center()
      .justify_center()
      .overflow_hidden()
      .rounded(nested(lookOf(t).corner, STOP_PAST))
      .role("button")
      .accessibility_label(`${open ? "Hide" : "Show"} ${says}`)
      .tab_index(0)
      .focus((s) =>
        s
          .size(ICON + 2 * STOP_PAST)
          .border(2)
          .border_color(t.focus)
          .bg(t.raised),
      )
      .map(
        panelKeys(t, (e, cx) => {
          if (e.is_held || (e.key !== "enter" && e.key !== "space")) return;
          cx.stop_propagation();
          press(cx);
        }),
      )
      .child(
        glyph(open ? CHEVRONS.open : CHEVRONS.closed)
          .map(inkFirst(CHEVRONS.open))
          .text_color(t.foreground),
      );
  return [
    layer("icon", !arrowUp, color ?? words)
      .when(!arrowUp && Boolean(press), (el) => el.hover((s) => s.text_color(NO_FILL)))
      .child(glyph(icon).map(inkFirst(icon))),
    layer("arrow", arrowUp, words)
      .when(!arrowUp && Boolean(press), (el) => el.hover((s) => s.text_color(words)))
      .when(Boolean(press), (el) =>
        el.on_hover((on, cx) => {
          if (on || pressedHead.get(t.motion) !== id) return;
          pressedHead.delete(t.motion);
          cx.notify();
        }),
      )
      .child(
        div()
          .flex_none()
          .map(inkFirst(CHEVRONS.open))
          .child(foldArrow(t, id, open)),
      ),
    div()
      .relative()
      .size(ICON)
      .flex_none()
      .children(press ? [stop()] : []),
  ];
}
// The heading pressed last in each view, until the pointer leaves it. Herdr looks at what's pointed at only as the pointer moves, so one that
// just opened under a pointer that rests would show its icon there and take the arrow away.
const pressedHead = new WeakMap();
export const pressHead = (t, id) => pressedHead.set(t.motion, id);
const STOP_PAST = 4, // Its ring is this far past the arrow, as a button at a row's end is past its icon.
  CHEVRONS = { open: "mods/tc-docs/chevron-down.svg", closed: "mods/tc-docs/chevron-right.svg" };
// The red dot in a heading, and what it takes of the line with the gap beside it.
const DOT = 8;
export const needsDot = (t) => div().size(DOT).flex_none().rounded_full().bg(t.needs);
export const DOT_PX = DOT + 6;

// A heading like the Agents one. `title` takes `label`, `count` takes `color` and has a red `dot` before it while something needs you, when it counts only that, `extra` follows it, and `end` sits at its end.
// `label` is brighter for one of the sidebar's sections than for a group inside one.
// `icon` is the section's own, in the arrow's column (`headMark`), and `iconColor` what it takes in place of the title's color.
// With nothing to fold, `column` keeps the arrow's room, so its words stay where they are when it has, and `lead` is an icon to stand there.
// `copy` tells one drawn over or under the list from the one in it: each has a highlight of its own, or both would light
// up, and the list's would stay lit once the copy went away under the pointer.
export function heading(
  t,
  id,
  title,
  {
    count = 0,
    label = t.dim,
    color = t.dim,
    closed = null,
    folded = closed,
    onClick = null,
    extra = null,
    end = [],
    column = false,
    lead = null,
    icon = null,
    iconColor = null,
    copy = "",
    dot = false,
    mark = null,
    says = null,
  } = {},
) {
  return h_flex()
    .id(`section-${id}`)
    .h(ROW)
    .px(distance.side)
    .gap(BESIDE)
    .flex_none()
    .items_center()
    .rounded(lookOf(t).corner)
    .line_height(WORDS_TALL)
    .map(textStyle.detail)
    .text_color(t.dim)
    .when(Boolean(onClick), (el) =>
      el
        .map(lights(t, `section-${id}${copy}`))
        .cursor_pointer()
        .on_click((e, cx) => {
          if (icon) pressHead(t, `arrow-${id}${copy}`);
          onClick(cx, e);
        }),
    )
    .when(closed !== null, (el) =>
      el.relative().children(
        icon
          ? headMark(t, `arrow-${id}${copy}`, !closed, {
              icon,
              color: iconColor,
              words: label,
              folded,
              press: onClick,
              says: title,
            })
          : [headArrow(t, `arrow-${id}${copy}`, !closed)],
      ),
    )
    .when(closed === null && (column || Boolean(icon)), (el) =>
      el.child(
        div()
          .w(ICON)
          .flex_none()
          .children([lead ?? (icon && firstIcon(icon).text_color(label))].filter(Boolean)),
      ),
    )
    .child(div().min_w(0).truncate().map(textStyle.section).text_color(label).child(title))
    .when(dot, (el) => el.child(needsDot(t)))
    .when(count > 0, (el) => el.child(div().flex_none().text_color(color).child(figures(count, TEXT))))
    .when(Boolean(extra), (el) => el.child(extra))
    .when(Boolean(mark), (el) => el.child(mark))
    .child(div().flex_1())
    .children([...end, says].filter(Boolean));
}
// What's left of a heading's row in a sidebar this wide, after its name, its count and `more`: for what it says while it's folded
// (shared/folded-says.js), which gives way before the name is cut. Semibold words run a little wider than they measure.
export const headRoom = (width, title, count = 0, more = 0) =>
  width -
  SIDES_PX -
  INDENT_PX -
  Math.ceil(textPx(title, TEXT) * 1.04) -
  (count ? BESIDE + figuresPx(count, TEXT) : 0) -
  more;
// One whose count is a day's. At its end stands what `tells` says while it's folded, and the way to all of them while it's open, which shows
// while the pointer is on the heading. Too narrow for both, the count stays and those go. Activity's has no count.
// Without `all` that's only drawn, for a copy that takes no presses.
export const SEE_ALL = "See all";
// `note` is what to say in place of the count, longest first, for a while.
export function dayHeading(
  t,
  id,
  title,
  {
    count = 0,
    tells = null,
    width,
    label = lookOf(t).faint,
    closed,
    folded = closed,
    onClick,
    copy = "",
    icon = null,
    all,
    note = [],
    says: ends = null,
  },
) {
  const fits = (words) => textPx(`${title} ${words} ${SEE_ALL}`, TEXT) + GAP + BESIDE + INDENT_PX <= width - SIDES_PX;
  const said = note.find(fits) ?? note.at(-1),
    tail = (closed && !said && tells?.(count)) || null,
    by = `section-${id}${copy}`,
    room = headRoom(width, title, count) - 2 * BESIDE; // One more each side of what pushes the end over.
  const seeAll = () =>
    shy(
      t,
      by,
      h_flex()
        .id(`${id}-all`)
        .h(ROW - 4)
        .px(buttonSide.short)
        .mr(-buttonSide.short)
        .ml(-buttonSide.short)
        .flex_none()
        .items_center()
        .rounded(lookOf(t).corner)
        .cursor_pointer()
        .map(textStyle.detail)
        .text_color(t.muted)
        .when(Boolean(all), (el) =>
          el
            .map(lights(t, `${id}-all${copy}`, { color: t.selected }))
            .hover((s) => s.text_color(t.foreground))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              all(cx);
            }),
        )
        .child(SEE_ALL),
    );
  return heading(t, id, title, {
    label,
    count: said ? 0 : count,
    closed,
    folded,
    onClick,
    copy,
    icon,
    extra: said && div().map(textStyle.detail).child(said),
    end: closed
      ? tail && figuresPx(tail, TEXT) <= room
        ? [div().id(`${id}-tail`).flex_none().map(textStyle.detail).child(figures(tail, TEXT))]
        : []
      : said || !count || textPx(SEE_ALL, TEXT) <= room
        ? [seeAll()]
        : [],
    says: ends,
  });
}
// One thing on the folded sidebar, over what's `under` it.
// `more` is what stands under it in the same cell, as { tall, kids }.
export const railCell = (t, id, tip, child, under = null, more = null) =>
  v_flex()
    .id(id)
    .relative()
    .w(RAIL_W)
    .h(CELL + (more?.tall ?? 0))
    .flex_none()
    .items_center()
    .rounded(lookOf(t).corner)
    .cursor_pointer()
    .map(lights(t, id))
    .map(tipOn(t, id, tip))
    .children([
      ...(under ? [under] : []),
      h_flex().relative().h(CELL).flex_none().items_center().justify_center().child(child),
      ...(more?.kids ?? []),
    ]);
// What opens beside the folded sidebar, a gap past its edge: how wide it is, and its padding. It hangs
// under what opened it, `high` px tall, and moves back up by that, so its top holds still as what's in it comes and goes. The kit leaves 4px of the gap itself.
export const CARD_PAD = 4;
const CARD_W = 372,
  CARD_LEAST = 280;
// It gives way in a window too narrow for it and the card a row in it opens beside it (`DETAIL`, the widest there is), since a list
// reads as well narrower, as in a narrow sidebar, and what a row says in full doesn't.
const DETAIL = 400;
export const cardWide = () =>
  Math.round(Math.max(CARD_LEAST, Math.min(CARD_W, windowRoom().right - railWidth() - GAP - DETAIL - GAP)));
export const besideCard = (t, el) =>
  floats(
    t,
    el
      .ml((railWidth() - RAIL_W) / 2 + GAP)
      .border_1()
      .rounded(lookOf(t).box),
  );
// The one a press opens grows out of its cell: the two are one surface with one line around both, so it's plain what it belongs
// to. `grown` is the cell's half of it, drawn under what's in the cell. The card's line is two pieces, one beside the cell, which
// is open at that end, and one from there down.
export const grown = (t) =>
  div()
    .absolute()
    .inset_0()
    .bg(t.popover)
    .border_t(1)
    .border_l(1)
    .border_b(1)
    .border_color(lookOf(t).rim)
    .rounded_tl(lookOf(t).corner)
    .rounded_bl(lookOf(t).corner);
// The card is hung from the cell's end, never pulled there by a margin: a press on what a margin pulls out of the box the kit gave it isn't heard, so its
// heading's buttons did nothing and the card shut (2026-12-31).
// `high` is how tall that cell is.
export function grownCard(t, el, high = CELL) {
  const { box, rim } = lookOf(t),
    edge = () => div().absolute().left(0).right(0).border_r(1).border_color(rim);
  return floats(t, el.rounded(box).rounded_tl(0), 1)
    .child(
      edge()
        .top(0)
        .h(high - 1)
        .border_t(1)
        .rounded_tr(box),
    )
    .child(
      edge()
        .top(high - 1)
        .bottom(0)
        .border_l(1)
        .border_b(1)
        .rounded_bl(box)
        .rounded_br(box),
    );
}
const floats = (t, el, line = 0) =>
  el
    .w(cardWide())
    .px(CARD_PAD + line)
    .pt(CARD_PAD + line)
    .pb(FLOAT_CLEAR + line)
    .border_color(lookOf(t).rim)
    .bg(t.popover)
    .map(raised.menu)
    .map(tipRoom(t, "beside-card", CARD_PAD))
    .text_size(TEXT)
    .text_color(t.foreground)
    .on_scroll_wheel((_e, cx) => cx.stop_propagation());
// Its rows, which scroll past `room`, like the sidebar's own. They run on to the card's end, with the last of its padding under them.
export class CardRows {
  constructor() {
    this.scroll = ScrollHandle.new();
  }
  draw(t, id, room, rows) {
    return (
      div()
        .relative()
        .min_h(0)
        .child(
          v_flex()
            .id(id)
            .max_h(room)
            .pr(barRoom(t, this.scroll))
            .overflow_y_scroll()
            .track_scroll(this.scroll)
            .children(rows)
            .child(div().h(FLOAT_ENDS).flex_none()),
        )
        // In the card's own padding, clear of what a row says at its end.
        .children(scrollBar(t, id, this.scroll, { right: -CARD_PAD, fades: t.popover }))
    );
  }
}
// The rows in one measure their room as in a sidebar this wide, whose rows are 8px from its edges.
export const cardAs = () => cardWide() - 2 * (CARD_PAD + 1) + 16;
// Three name what it is without a tooltip taller than the rail's rows.
export const firstFew = (names) =>
  `${fewOf(names, 3).join(", ")}${names.length > 4 ? `, and ${names.length - 3} more` : ""}`;

export { goToSession as goTo } from "./shared/doc-session.js";
