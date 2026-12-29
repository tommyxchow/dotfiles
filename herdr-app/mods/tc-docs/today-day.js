// The whole of a day on Today's front page, set like a newspaper: a block for each thing the day was about, in columns, its biggest news first with the
// picture and the rest as lines under it. What it says is worked out in shared/day-told.js, and this only draws it.

import { h_flex, v_flex } from "gpui-base";
import { div } from "gpui-kit";
import { FULL, foldOf, inColumns, linesIn } from "./shared/day-told.js";
import { ELSE } from "./shared/stories.js";
import { hung, textButton } from "./shared/buttons.js";
import { wordLines } from "./shared/lines.js";
import { TEXT, lookOf, mix, textStyle, typeSize } from "./shared/look.js";
import { isVideo } from "./shared/markdown.js";
import { pretty } from "./shared/pretty.js";
import { curly } from "./shared/quotes.js";
import { seenOf } from "./shared/today-front.js";

export const DAY_WIDE = 1960; // As wide as the page gets with a day on it: four columns that are each read at a glance.
export const GAP = 40; // Between two columns.
const FOUR = 1700, // From this on it has four columns,
  THREE = 1080, // from this on three,
  TWO = 680, // and from this on two.
  BETWEEN = 44, // Two blocks of one column.
  SHAPE = 9 / 16,
  THUMB = { wide: 128, high: 72 },
  FIRST = 1.25, // How much wider the first column is, which has the day's biggest news,
  FIRST_MOST = 760, // and as wide as it gets, so a day of two things isn't two huge pictures.
  ALONE = 720, // As wide as a lone block gets.
  SMALL = 0.82; // How much of the text's color a small line has.
const OPENED = "today.day-open"; // The blocks you opened, of the day you did.
const set = (words) => pretty(curly(words));
const KIND = { wrong: "Still wrong", fixed: "Fixed", read: "Looked into" };
// A commit's words, "Keep the total right", read like something still to do.
const stateOf = ({ kind, rough }) => KIND[kind] ?? (kind === "live" && rough ? "Live" : "");

export const widthsOf = (room, blocks) => {
  const many = Math.min(blocks, room >= FOUR ? 4 : room >= THREE ? 3 : room >= TWO ? 2 : 1);
  if (many === 1) return [blocks === 1 ? Math.min(room, ALONE) : room];
  const gaps = (many - 1) * GAP,
    whole = Math.min(room, gaps + Math.floor((FIRST_MOST * (FIRST + many - 1)) / FIRST)),
    other = Math.floor((whole - gaps) / (FIRST + many - 1));
  return [whole - gaps - (many - 1) * other, ...Array(many - 1).fill(other)];
};
const opened = (day) => {
  try {
    const kept = JSON.parse(localStorage.getItem(OPENED) ?? "null");
    return kept?.day === day ? kept.names : [];
  } catch {
    return [];
  }
};
export function turnOpen(day, name) {
  const names = opened(day);
  localStorage.setItem(
    OPENED,
    JSON.stringify({ day, names: names.includes(name) ? names.filter((one) => one !== name) : [...names, name] }),
  );
}
const noteOf = (one) => [one.note, stateOf(one)].filter(Boolean).join(" · ");
// What stands under a line's own words: how it ended up and what else there is to know, as one line where nothing's wrong.
const underOf = (t, one) =>
  one.kind === "wrong"
    ? [quiet(t, noteOf(one)).text_color(t.wrong), ...(one.says ? [quiet(t, one.says)] : [])]
    : one.says || noteOf(one)
      ? [quiet(t, noteOf(one) && one.says ? `${noteOf(one)}. ${one.says}` : one.says || noteOf(one))]
      : [];
const drawnOf = (one, small) => {
  const its = seenOf(one.picture, small);
  return its && !(small && isVideo(its.src)) ? its : null;
};
export const daySrcs = (page, t, groups) =>
  groups.flatMap(({ lines }) =>
    lines.flatMap((one, i) => (drawnOf(one, i > 0) ? page.srcs(t, drawnOf(one, i > 0)) : [])),
  );

// About how tall a block is, folded, to share the blocks out by.
function tallOf({ name, lines, items, isWay }, wide, isFull) {
  if (isWay) return 44 + items.length * 34 + BETWEEN;
  const { shown, says } = foldOf({ lines }, isFull);
  const heights = shown.map((one, i) => {
    const px = i ? typeSize.summary : typeSize.heading,
      rows = (words, size) => wordLines(words, size, wide - (i && drawnOf(one, true) ? THUMB.wide + 16 : 0), 6).length,
      words =
        rows(one.title, px) * px * 1.35 +
        (one.says || noteOf(one) ? rows(`${noteOf(one)} ${one.says ?? ""}`, typeSize.lead) * 21 : 0) +
        (one.asked ? 21 : 0),
      picture = !i && drawnOf(one) ? wide * SHAPE + 12 : 0;
    return (
      Math.max(words, i && drawnOf(one, true) ? THUMB.high : 0) +
      picture +
      (one.proof ? one.proof.rows.length * 28 + 30 : 0) +
      18
    );
  });
  return (name ? 40 : 0) + heights.reduce((sum, tall) => sum + tall, 0) + (says ? 34 : 0) + BETWEEN;
}

// `on` is the page's own (`draw` in today-front.js), and `told` the id of the line the headline over it says already, whose picture then stands alone.
// `way` is what's still open, as { name, items, el }, and it's a block too.
export function wholeDay(page, on, { day, told, way, of }) {
  const { t, room } = on,
    isFull = linesIn(day) > FULL,
    lead = day.groups.find(({ lines }) => lines.some(({ id }) => id === told)),
    groups = [...(lead ? [lead] : []), ...day.groups.filter((one) => one !== lead)].map((group) =>
      group === lead
        ? { ...group, lines: group.lines.toSorted((a, b) => Number(b.id === told) - Number(a.id === told)) }
        : group,
    ),
    last = groups.filter(({ name }) => name === ELSE),
    blocks = [...groups.filter(({ name }) => name !== ELSE), ...(way ? [{ ...way, isWay: true }] : []), ...last],
    widths = widthsOf(room, blocks.length),
    names = opened(of),
    columns = inColumns(blocks, widths.length, (block, i) => tallOf(block, widths[i], isFull));
  return h_flex()
    .items_start()
    .gap(GAP)
    .children(
      columns.map((some, i) =>
        v_flex()
          .w(widths[i])
          .flex_none()
          .gap(BETWEEN)
          .children(
            some.map((block) =>
              block.isWay
                ? v_flex()
                    .child(heading(t, block.name))
                    .child(div().pt(12).child(block.el(widths[i])))
                : drawBlock(page, on, block, {
                    wide: widths[i],
                    isFull,
                    told,
                    isFirst: block === groups[0],
                    isOpen: names.includes(block.name),
                    turn: (cx) => {
                      turnOpen(of, block.name);
                      cx.notify();
                    },
                  }),
            ),
          ),
      ),
    );
}
const heading = (t, name, many = 0) =>
  h_flex()
    .justify_between()
    .gap(12)
    .pt(8)
    .border_t_1()
    .border_color(t.muted)
    .text_size(TEXT)
    .line_height("20px")
    .child(div().min_w(0).truncate().map(textStyle.name).text_color(t.foreground).child(name))
    .children(many > 1 ? [div().flex_none().text_color(t.muted).child(`${many}`)] : []);

function drawBlock(page, on, { name, lines }, { wide, isFull, told, isFirst, isOpen, turn }) {
  const { t } = on,
    { shown, folded, says } = foldOf({ lines }, isFull),
    // The headline has the words of its line. With no picture there's nothing left of it to show here.
    isSaid = (one) => one.id === told && !drawnOf(one) && !one.proof,
    [first, ...rest] = shown.filter((one) => !isSaid(one)),
    isLarge = first && name !== ELSE && (first.main || drawnOf(first)), // Nothing leads the leftovers.
    all = [...(first && !isLarge ? [first] : []), ...rest, ...(isOpen ? folded : [])],
    key = `day-${name || "all"}`;
  return v_flex()
    .children(name ? [heading(t, name, lines.length)] : [])
    .children(isLarge ? [firstLine(page, on, first, { key, wide, isFirst, isTold: first.id === told })] : [])
    .children(all.map((one, i) => oneLine(page, on, one, `${key}-${i}`, wide, i > 0 || Boolean(isLarge))))
    .children(
      says
        ? [
            hung(textButton(`${key}-more`, isOpen ? "Show fewer" : says, t, turn, null, true))
              .self_start()
              .mt(6)
              .text_color(t.muted),
          ]
        : [],
    );
}
const quiet = (t, words) => div().text_size(typeSize.lead).line_height("21px").text_color(t.muted).child(set(words));
// Where a line leads: a pull request on its server, or its doc, or else its place in Activity.
const goes = (one) => ({ id: one.id, link: one.web ?? one.link });

function firstLine(page, on, one, { key, wide, isFirst, isTold }) {
  const { t } = on,
    its = drawnOf(one),
    isPair = its && (its.was || isVideo(its.src)) && page.srcs(t, its).every((src) => page.asked.has(src)),
    high = its?.size
      ? Math.min(Math.round((wide * its.size[1]) / its.size[0]), Math.round(wide * 0.7))
      : Math.round(wide * SHAPE),
    pair = isPair ? on.pair(its, wide, null) : null,
    drawn = pair ? div().my(-12).child(pair) : its && page.picture(on, key, its, one.title, wide, Math.max(high, 120)),
    px = isFirst ? typeSize.storyNarrow : typeSize.heading;
  return v_flex()
    .pt(12)
    .pb(isTold ? 10 : 0) // A picture with no words under it needs the air they'd have.
    .gap(10)
    .children(drawn ? [drawn] : [])
    .children(
      isTold
        ? []
        : [
            page.words(
              on,
              `front-${key}`,
              goes(one),
              v_flex()
                .gap(4)
                .children(one.asked ? [quiet(t, one.asked)] : [])
                .child(page.titled(div(), px).text_color(t.foreground).child(set(one.title)))
                .children(underOf(t, one)),
            ),
          ],
    )
    .children(one.proof ? [proof(t, one.proof, wide)] : []);
}
function oneLine(page, on, one, key, wide, isRuled) {
  const { t } = on,
    its = one.main ? drawnOf(one, true) : null,
    shot = its && page.picture(on, key, its, one.title, THUMB.wide, THUMB.high);
  return v_flex()
    .children(isRuled ? [div().h(1).w_full().bg(lookOf(t).rule).mt(4)] : [])
    .child(
      h_flex()
        .items_start()
        .gap(16)
        .pt(4)
        .child(
          div()
            .flex_1()
            .min_w(0)
            .child(
              page.words(
                on,
                `front-${key}`,
                goes(one),
                v_flex()
                  .gap(2)
                  .children(one.asked ? [quiet(t, one.asked)] : [])
                  .child(
                    div()
                      .text_size(one.main ? typeSize.summary : typeSize.lead)
                      .line_height("22px")
                      .text_color(one.main || one.asked ? t.foreground : mix(t.background, t.foreground, SMALL))
                      .child(set(one.title)),
                  )
                  .children(underOf(t, one)),
              ),
            ),
        )
        .children(shot ? [div().pt(8).flex_none().child(shot)] : []),
    )
    .children(
      one.proof
        ? [
            div()
              .pt(4)
              .pb(6)
              .child(proof(t, one.proof, wide)),
          ]
        : [],
    );
}
// A few numbers in rows, for work with nothing to look at: what it's of at the left and each number in a column of its own.
function proof(t, { rows: [head, ...rows] }, wide) {
  const many = head.length - 1,
    each = Math.min(104, Math.floor((wide * 0.55) / many));
  const row = (cells, isHead, i) =>
    h_flex()
      .items_start()
      .gap(12)
      .py(4)
      .when(i > 0, (el) => el.border_t_1().border_color(lookOf(t).rule))
      .text_size(isHead ? TEXT : typeSize.lead)
      .line_height("20px")
      .children(
        cells.map((cell, at) =>
          div()
            .when(at === 0, (el) => el.flex_1().min_w(0))
            .when(at > 0, (el) => el.w(each).flex_none().text_right())
            .text_color(isHead || (at > 0 && at < many) ? t.muted : t.foreground)
            .child(set(cell)),
        ),
      );
  return v_flex()
    .w_full()
    .px(14)
    .py(8)
    .rounded(lookOf(t).box)
    .bg(t.selected)
    .children([row(head, true, 0), ...rows.map((cells, i) => row(cells, false, i + 1))]);
}
