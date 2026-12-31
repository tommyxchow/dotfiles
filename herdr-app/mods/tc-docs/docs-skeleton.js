// The list of docs while it's first read, which takes seconds with a few hundred: the list as it was last, with bars for its
// words. Only sizes are kept of it, never a title. Where a row's parts go is in one place, for the bars and the words.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { ICON, ROW, lookOf, typeSize, titleLine, BODY_TALL } from "./shared/look.js";
import { bar, block, fainter, ROWS } from "./shared/skeleton.js";

// Whether the switch between a list's views goes under the heading it's on, in a pane too narrow for both, with room for a count of three figures.
export const switchUnder = (name, px, column) => name + 8 + 28 + 8 + px > column;

export const rowFrame = (el, { pad, gap }) => el.py(7).gap(gap).px(pad).items_start();
export const headFrame = ({ pad }, words, side) =>
  h_flex()
    .px(pad)
    .gap(24)
    .items_start()
    .justify_between()
    .child(v_flex().flex_1().min_w(0).gap(8).child(words))
    .children(side ? [side] : []);
// The cards that need you go as far past the words at the right as at the left, and stop this short of the page's edges, so a narrow
// page has the same strip on both sides. `cards` is around them all, and `card` is each one's own room, a pixel less for its border.
const NEAR = 6;
export function cardsFrame({ left, pad, tight }) {
  if (tight) return { cards: (el) => el.mr(pad - 14), card: (el) => el.ml(pad - 14).px(13) };
  const less = Math.max(0, NEAR - (left - pad)),
    past = pad - less;
  return {
    cards: (el) => el.ml(less).mr(pad - past),
    card: (el) => el.pl(pad - less - 1).pr(past - 1),
  };
}
// What's beside a title `big` large: the search, and a bar of what's left to read.
export const sideFrame = (big, search, counts) =>
  v_flex()
    .flex_none()
    .items_end()
    .pt(big > 24 ? 4 : 0)
    .child(search)
    .children(counts ? [counts] : []);
export const saysFrame = (el, { pad }) => el.mx(pad).mt(8).min_h(22).text_size(typeSize.body).line_height(BODY_TALL);
export const UNDER_COUNTS = 5 + 16 + 16; // What dayBar takes: its space, its bar and its words.

// Before one was ever shown here.
const FIRST = {
  title: 7,
  parts: [
    {
      head: 90,
      top: true,
      rows: [
        [180, 420],
        [120, 360],
        [210, 460],
        [150, 300],
        [170, 400],
        [130, 340],
      ].map(([title, says]) => ({ title, says, date: 48 })),
    },
  ],
};
export function shapeFrom(kept) {
  try {
    const shape = JSON.parse(kept);
    return shape?.parts?.length || shape?.cards?.length ? shape : FIRST;
  } catch {
    return FIRST;
  }
}
// As much of one as shows before it has faded away.
export function shorten({ cards, under, parts, ...head }) {
  let left = ROWS;
  const some = (rows) => {
    const out = rows.slice(0, left);
    left -= out.length;
    return out;
  };
  const shown = some(cards);
  return {
    ...head,
    cards: shown,
    under,
    parts: parts.flatMap(({ rows, ...part }) => (left > 0 ? [{ ...part, rows: some(rows) }] : [])),
  };
}

// `at` is how the list lies: { left, column, pad, gap, top, big, short, tight, space, search }.
export function docsSkeleton(t, { title, says, counts, cards = [], under = [], parts = [] }, at) {
  const { pad, gap, short, tight, space } = at,
    words = 8 + gap, // A mark, and what's between it and the words.
    column = at.column - words,
    { box, corner } = lookOf(t),
    frame = cardsFrame(at);
  let n = 0;
  const next = (el) => fainter(el, n++);
  const barred = counts && !short && at.column - 24 - Math.max(210, title * at.big) >= at.search;
  const dot = () =>
    h_flex()
      .h(22)
      .w(8)
      .flex_none()
      .child(block(t, 8, 8, 4));
  const card = ({ ask, line, button }) => {
    const under = tight || column - button.wide - gap < button.least,
      two = ask > column - gap - (under ? 2 : button.wide);
    return next(
      h_flex()
        .mt(8)
        .py(short ? 6 : 10)
        .gap(gap)
        .items_start()
        .rounded(box)
        .border_1()
        .border_color(t.selected)
        .map(frame.card)
        .child(dot())
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .child(bar(t, two ? 9999 : ask, typeSize.body, 22))
            .when(two, (e) => e.child(bar(t, ask / 3, typeSize.body, 22)))
            .child(bar(t, line, typeSize.ui, 20))
            .when(under, (e) =>
              e.child(
                div()
                  .pt(8)
                  .child(block(t, button.wide, 28, corner)),
              ),
            ),
        )
        .when(!under, (e) =>
          e.child(
            h_flex()
              .self_start()
              .my(7)
              .child(block(t, button.wide, 28, corner)),
          ),
        ),
    );
  };
  const row = ({ title, says, date, times = 0, stage = 0, chip = 0, kinds = chip, tail = 0 }) => {
    const two = tight && title > column - 66;
    return next(
      rowFrame(h_flex(), at)
        .child(dot())
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .child(
              h_flex()
                .h(22)
                .gap(14)
                .items_center()
                .child(
                  h_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(10)
                    .items_center()
                    .child(bar(t, title, typeSize.body, 22)),
                )
                .when(chip + stage > 0 && !tight, (e) =>
                  e.child(
                    h_flex()
                      .flex_none()
                      .relative()
                      .top(2)
                      .gap(8)
                      .items_center()
                      .when(stage > 0, (el) => el.child(bar(t, stage, typeSize.small, 20)))
                      .when(chip > 0, (el) =>
                        el.child(
                          h_flex()
                            .w(kinds)
                            .child(block(t, chip, 20, 6)),
                        ),
                      ),
                  ),
                )
                .child(
                  h_flex()
                    .flex_none()
                    .min_w(times)
                    .justify_end()
                    .child(bar(t, date, typeSize.ui, 22).flex_none().pt(4)),
                ),
            )
            .when(two, (e) => e.child(bar(t, title / 3, typeSize.body, 22)))
            .when(!short && tight && chip + stage + tail > 0, (e) =>
              e.child(
                h_flex()
                  .h(22)
                  .gap(6)
                  .items_center()
                  .when(chip > 0, (e) => e.child(block(t, chip, 20, 6)))
                  .when(stage > 0, (e) => e.child(bar(t, stage, typeSize.small, 22)))
                  .when(tail > 0, (e) => e.child(bar(t, tail, typeSize.ui, 22).flex_none().ml_auto())),
              ),
            )
            .when(!short, (e) =>
              e.child(
                h_flex()
                  .h(20)
                  .gap(10)
                  .child(
                    h_flex()
                      .flex_1()
                      .min_w(0)
                      .child(bar(t, says, typeSize.lead, 20)),
                  )
                  .when(tail > 0 && !tight, (e) => e.child(bar(t, tail, typeSize.ui, 20).flex_none())),
              ),
            ),
        ),
    );
  };
  // A heading is as faint as the row under it.
  const heading = (el) => fainter(el, n);
  const part = ({ head, top, over, rows, older = 0 }) =>
    v_flex()
      .when(Boolean(over), (e) =>
        e.child(
          heading(v_flex().px(pad).pt(space).pb(6).gap(8))
            .child(
              (switchUnder(over.name, over.switch, at.column) ? v_flex().gap(8) : h_flex().h(ROW).justify_between())
                .child(bar(t, over.name, typeSize.lead, ROW))
                .child(block(t, over.switch, ROW, corner)),
            )
            .when(over.chips.length > 0, (e) =>
              e.child(
                h_flex()
                  .flex_wrap()
                  .gap(6)
                  .children(over.chips.map((wide) => block(t, wide, ROW, corner))),
              ),
            ),
        ),
      )
      .child(
        heading(h_flex())
          .mt(top ? space : over ? 8 : 20)
          .py(6)
          .pl(pad + words)
          .child(bar(t, head, typeSize.lead, 20)),
      )
      .child(
        v_flex()
          .pt(rows.length ? 2 : 0)
          .gap(2)
          .children(rows.map(row))
          .when(older > 0, (e) =>
            e.child(
              heading(h_flex())
                .py(6)
                .pl(pad + words)
                .child(bar(t, older, typeSize.ui, 20)),
            ),
          ),
      );
  return v_flex()
    .pl(at.left - pad)
    .pt(at.top)
    .child(
      v_flex()
        .w(at.column + 2 * pad)
        .child(
          headFrame(
            at,
            bar(t, title * at.big, at.big, Math.round(at.big * titleLine)),
            sideFrame(
              at.big,
              h_flex()
                .size(ROW)
                .items_center()
                .justify_end() // Where the search's own glyph ends (shared/fold-field.js).
                .child(block(t, ICON, ICON, 4)),
              barred &&
                h_flex()
                  .h(UNDER_COUNTS)
                  .items_start()
                  .pt(10)
                  .child(block(t, at.search, 6, 3)),
            ),
          ),
        )
        .when(says > 0, (e) => e.child(saysFrame(div(), at).child(bar(t, says, typeSize.body, 24))))
        .when(cards.length > 0, (e) => e.child(v_flex().pt(12).map(frame.cards).children(cards.map(card))))
        .when(under.length > 0, (e) =>
          e.child(
            heading(h_flex())
              .pl(pad)
              .pt(8)
              .children(
                under.map((wide) =>
                  h_flex()
                    .h(ROW)
                    .pr(20)
                    .child(bar(t, wide, typeSize.ui, ROW)),
                ),
              ),
          ),
        )
        .children(parts.map(part)),
    );
}
