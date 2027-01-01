// Today, first in Home's side column and level with the headline. Its heading opens the doc called Today. Under it is the day as a picture: a line from
// midnight to midnight, with a brick over it for each thing that went live and one under it for each thing you decided, at the hour it was, so a busy hour
// stands tall. The hours still to come have a usual day's as a quiet bar, in the color an empty day has among the commits. Then a few numbers of
// the day, large, each with what's usual under it, and a press on one opens the page it's from. It's as tall on every day, so nothing under it moves as
// the day fills up. Over all of that is what the page called Today is headed with. On a page with no side column that's a line of its own under what
// needs you, and nothing else of it.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { home, shared } from "herdr";
import { hue } from "./shared/charts.js";
import { slash } from "./shared/doc-paths.js";
import { openActivity, openDoc, openPage } from "./shared/open-page.js";
import { reading } from "./shared/page.js";
import { DOC_LIST, TODAY } from "./shared/docs-page.js";
import { figures } from "./shared/figures.js";
import { duration } from "./shared/format.js";
import { CardParts } from "./shared/hover-card.js";
import { drawnPx, textPx, wordLines } from "./shared/lines.js";
import { ICON, TEXT, lookOf, textStyle, typeSize, SMALL_TALL, WORDS_TALL, distance } from "./shared/look.js";
import { HOLD, pretty } from "./shared/pretty.js";
import { curly } from "./shared/quotes.js";
import { partOfDay } from "./shared/today-front.js";
import { only } from "./shared/projects.js";
import { rolling } from "./shared/rolling.js";
import { paint, pathOf } from "./shared/shapes.js";
import { tipOn } from "./shared/tip.js";
import { barOf, bricksIn, dayIn, hourAt, hoursIn, mostOf, numbersOf, stackIn } from "./home-day.js";
import { LINE_PAD, WORDS, heading, line, pressable, rows, section } from "./home-parts.js";
import { DAY, HEAD_LINE, HEAD_MOST, REACH, SMALL, dayFill } from "./home-style.js";

const MINUTE = 60_000,
  LONG = 10 * 60, // From this many minutes on, only the hours, or it would run into the next number.
  IN_IT = "What to try, what waits and what went live",
  NONE_YET = "Nothing yet today.";
// The two halves of the picture, each counted and colored as Activity has it, which is where a press on one goes.
const HALVES = [
  { id: "live", kind: "shipped", hue: "shipped", many: (n) => `${n} live`, up: true },
  { id: "decided", kind: "decided", hue: "you", many: (n) => `${n} decided`, up: false },
];
// By this time of day, as the days before had it, and what that is.
const byNow = (_n, usual, before) =>
  usual !== null && {
    title: `Usually ${usual} by this time of day`,
    under: `The middle one of the last ${before} days with anything in them`,
  };
// Each number counts as the page it opens does: Activity's own counts, and Analytics' time from being asked for to being live.
const NUMBERS = {
  live: { says: "live", shown: String, tip: byNow, go: () => openActivity("shipped") },
  took: {
    says: "to ship",
    shown: (n) => duration(n < LONG ? n * MINUTE : Math.round(n / 60) * 60 * MINUTE),
    tip: (n, usual) => ({
      title: `Half of what shipped today was live within ${duration(n * MINUTE)} of being asked for`,
      ...(usual !== null && { under: `On the days before, within ${duration(usual * MINUTE)}` }),
    }),
    go: () => openPage("analytics"),
  },
  decided: { says: "decided", shown: String, tip: byNow, go: () => openActivity("decided") },
  read: { says: "new docs", one: "new doc", shown: String, tip: byNow, go: () => openActivity("read") },
};
// Analytics has all your projects, so its number would be another one than the page it opens shows.
export const numbersIn = (log, now = Date.now()) =>
  numbersOf(dayIn(log, now), now).filter(({ id }) => id !== "took" || !only());

const HEADLINE = 84; // The longest one Today has.
// A number stays on one line with what it counts.
const set = (words) => pretty(curly(words)).replace(/(\d) (?=\p{Ll})/gu, `$1${HOLD}`);
// What the day is headed with, over its picture: the headline Today has, in the same letters. It stands nearer to its heading than to the picture,
// which it says nothing about.
// How far the headline stands up toward the heading, so their two highlights are one pixel apart. Any more and both light up at once.
const HEAD_UP = 7;
function headed(t, title, side, go) {
  return pressable(t, "today-headline", h_flex().items_start().gap(distance.next), go)
    .py(distance.near)
    .mt(-HEAD_UP)
    .line_height(`${HEAD_LINE}px`)
    .child(
      div()
        .flex_1()
        .min_w(0)
        .map(reading)
        .text_size(typeSize.intro)
        .text_color(t.foreground)
        .child(set(title.length > HEADLINE ? wordLines(title, typeSize.intro, side - 40, HEAD_MOST).join(" ") : title)),
    )
    .child(
      svg("mods/tc-docs/chevron-right.svg")
        .size(ICON)
        .mt((HEAD_LINE - ICON) / 2)
        .flex_none()
        .text_color(t.dim),
    );
}
// What's beside the heading: where that line is from, or how much went live on a day with none.
const besideToday = (view, head, now) => {
  if (head) return head.name;
  const live = view.log.ready ? numbersIn(view.log, now).find(({ id }) => id === "live") : null;
  return live ? `${live.n} live` : null;
};
// It stays as it is while the pointer is on the page, since what's under it moves with its lines.
const headIn = (view) => view.rest.keep("today-line", view.dayLine, view.scope);

// The way to Today, once its file exists.
function todayAt() {
  const path = TODAY.replace("~", slash(home()));
  return (shared(DOC_LIST) ?? []).some((doc) => doc.path === path) ? path : null;
}

// ---- the day

const hourName = (hour) => `${hour % 12 || 12}${hour % 24 < 12 ? "am" : "pm"}`;
// All the bricks of a day, once for each reading of the log, hour and room: a day can have two hundred, and the page is drawn often.
const drawn = new WeakMap();
function bricksOf(day, hour, room) {
  const was = drawn.get(day);
  if (was?.hour === hour && was.room === room) return was;
  // With square corners: a round one is a curve that's worked out at each draw, which was half of what the picture took.
  const at = hoursIn(room),
    one = bricksIn(mostOf(day), DAY.half),
    stack = (n, i, up) => stackIn(n, { x: at.x[i], w: at.w, line: DAY.line, up, ...one });
  const halves = HALVES.map((half) => ({
    ...half,
    path: pathOf(day[half.id].flatMap(({ had }, i) => stack(had.length, i, half.up))),
    still: pathOf(day[half.id].flatMap(({ usual }, i) => (i > hour ? barOf(stack(usual, i, half.up)) : []))),
  }));
  const it = { hour, room, at, halves };
  drawn.set(day, it);
  return it;
}
// A brick of one of its halves, before the words that say what that is.
const MARK = 6;
const markOf = (t, name) => div().size(MARK).flex_none().rounded_full().bg(hue(t, name));
const small = (color, words) =>
  div().absolute().whitespace_nowrap().text_size(SMALL).line_height(SMALL_TALL).text_color(color).child(words);

// What an hour's card says: what went live in it and what you decided, each by its mark, or what's usual in one still to come.
const CARD_ROWS = 5;
function hourCard(t, day, hour, now) {
  const isAhead = hour > new Date(now).getHours(),
    halves = HALVES.map((half) => ({ ...half, ...day[half.id][hour] }));
  if (isAhead && !day.isKnown) return null;
  // Nothing under the pointer says as much as a card of zeros (Tommy, 12/29).
  if (halves.every(({ had, usual }) => !(isAhead ? usual : had.length))) return null;
  const listed = halves.flatMap(({ id, had, hue: name }) => {
    const shown = had.length > CARD_ROWS + 1 ? had.slice(0, CARD_ROWS) : had;
    return [
      ...shown.map((one) => ({
        mark: name,
        // What was asked is quiet beside what you picked, where that's known.
        asked: id === "decided" && one.says ? one.title : null,
        words: id === "live" ? one.words : one.says || one.title,
      })),
      ...(shown.length < had.length ? [{ mark: null, asked: null, words: `${had.length - shown.length} more` }] : []),
    ];
  });
  return new CardParts({
    top: v_flex()
      .child(
        div()
          .map(textStyle.section)
          .child(`${isAhead ? "Usually " : ""}${hourName(hour)} to ${hourName(hour + 1)}`),
      )
      .child(
        h_flex()
          .gap(distance.groups)
          .text_color(t.muted)
          .children(
            halves.map(({ had, usual, many, hue }) =>
              h_flex()
                .items_center()
                .gap(distance.icon)
                .child(markOf(t, hue))
                .child(many(isAhead ? usual : had.length)),
            ),
          ),
      ),
    body: listed.map(({ mark, asked, words }) =>
      h_flex()
        .items_start()
        .gap(distance.next)
        .child(
          div()
            .mt(8) // The middle of its first line.
            .child(mark ? markOf(t, mark) : div().size(MARK)),
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .when(!mark, (e) => e.text_color(t.dim))
            .when(Boolean(asked), (e) => e.child(div().text_color(t.dim).child(pretty(asked))))
            .child(pretty(words)),
        ),
    ),
    gap: 4,
  });
}

function picture(t, view, day, now, open) {
  const hour = new Date(now).getHours(),
    { at, halves } = bricksOf(day, hour, view.at.side),
    { line, tall, axis } = DAY;
  const isPointed = () => String(view.day()).startsWith("hour-"),
    pointed = () => (isPointed() ? Number(view.day().slice(5)) : null),
    on = pointed();
  // Where the pointer is, in our own pixels, from the picture's left edge and its top.
  const spot = (e) => {
      const zoom = e.bounds?.width / at.wide;
      return e.local_position && zoom ? { x: e.local_position.x / zoom, y: e.local_position.y / zoom } : null;
    },
    kindAt = ({ x, y }) => {
      const i = hourAt(at, x),
        its = HALVES.filter(({ id }) => day[id][i].had.length);
      return (its.find(({ up }) => up === y <= line) ?? its[0])?.kind;
    };
  const chart = div()
    .id("today-hours")
    .relative()
    .w(at.wide)
    .h(tall + axis) // With the names of its hours, so a pointer that drifts down a little is still on one.
    .when(Boolean(open) || (on !== null && HALVES.some(({ id }) => day[id][on].had.length)), (e) => e.cursor_pointer())
    .on_mouse_move((e, cx) => {
      const its = spot(e),
        to = its && `hour-${hourAt(at, its.x)}`;
      if (to && view.day() !== to) view.point(to, cx);
    })
    .on_hover((over, cx) => {
      if (!over && isPointed()) view.point(null, cx);
    })
    .on_mouse_down("left", (e, cx) => {
      const its = spot(e),
        kind = its && kindAt(its);
      if (!kind && !open) return;
      if (kind) openActivity(kind);
      else open.go(); // An hour with nothing in it is the day itself.
      cx.notify();
    })
    .when(on !== null, (e) =>
      e.child(
        div()
          .absolute()
          .top(0)
          .h(tall)
          .left(at.x[on] - 1)
          .w(at.w + 2)
          .rounded(3)
          .bg(lookOf(t).over),
      ),
    )
    .child(ruled(t))
    .children(halves.map(({ still }) => paint(still, dayFill(t, 0))))
    .children(halves.map(({ path, hue: name }) => paint(path, hue(t, name))))
    .child(nowLine(t, at, hour))
    .child(hourNames(t, at, hour));
  return div()
    .relative()
    .w(at.wide)
    .h(tall + axis)
    .mt(-DAY.closer)
    .text_size(SMALL)
    .child(
      div()
        .absolute()
        .top(0)
        .left(0)
        .child(
          view.cards.card(
            "today",
            t,
            chart,
            () => {
              const i = pointed();
              return i === null ? null : hourCard(t, day, i, now);
            },
            // Under it wherever it fits there. Over it, a short one hid the headline, and grew down over the bricks at an hour with more in it.
            { width: at.wide, below: true },
          ),
        ),
    );
}
// Between what was and what's still to come.
const nowIn = (at, hour) => at.x[hour] + at.w + 1;
function hourNames(t, at, hour) {
  const names = [0, 6, 12, 18].map((i) => ({ says: hourName(i), x: at.x[i] })),
    nowPx = textPx("Now", SMALL),
    nowAt = Math.max(0, Math.min(at.wide - nowPx, nowIn(at, hour) - nowPx / 2)),
    under = names.filter(({ says, x }) => x + textPx(says, SMALL) + 10 < nowAt || x > nowAt + nowPx + 10);
  return div()
    .absolute()
    .left(0)
    .top(DAY.tall + 3)
    .w(at.wide)
    .h(16)
    .children(under.map(({ says, x }) => small(t.dim, says).left(x)))
    .child(small(t.foreground, "Now").left(nowAt));
}
const ruled = (t) => div().absolute().left(0).right(0).top(DAY.line).h(1).bg(lookOf(t).rule),
  nowLine = (t, at, hour) => div().absolute().left(nowIn(at, hour)).top(0).w(1).h(DAY.tall).bg(t.dim);
// What's true of any day, before the log says what was in this one (home-skeleton.js).
export function clock(t, room, now = Date.now()) {
  const at = hoursIn(room),
    hour = new Date(now).getHours();
  return div()
    .id("today-clock")
    .relative()
    .w(at.wide)
    .h(DAY.tall + DAY.axis)
    .text_size(SMALL)
    .child(ruled(t))
    .child(nowLine(t, at, hour))
    .child(hourNames(t, at, hour));
}

// ---- its numbers

const named = ({ says, one = says }, n) => (n === 1 ? one : says);
// A number with its units small, so the eye lands on the number: "1" and "h", "10" and "m".
const UNIT_DOWN = Math.round(0.36 * (DAY.figure - TEXT)); // From where it'd stand in the middle to the number's own line (`onHeadline` in home-parts.js).
const large = (words) =>
  h_flex()
    .h(DAY.number)
    .children(
      [...words.matchAll(/(\d+)([a-z]*)/g)].flatMap(([, n, unit], i) => [
        div()
          .when(i > 0, (e) => e.ml(distance.near))
          .text_size(DAY.figure)
          .line_height(`${DAY.number}px`)
          .map(textStyle.emphasis)
          .child(figures(n, DAY.figure)),
        ...(unit
          ? [
              div()
                .relative()
                .top(UNIT_DOWN)
                .ml(1)
                .text_size(TEXT)
                .line_height(`${DAY.number}px`)
                .map(textStyle.label)
                .child(unit),
            ]
          : []),
      ]),
    );
// As many as have their room, which is four in the column as wide as it gets.
const NUMBER_LEAST = 78,
  NUMBERS_MOST = 4;
const numbers = (t, shown, side, before) => {
  const across = Math.min(NUMBERS_MOST, Math.floor(side / NUMBER_LEAST)),
    px = Math.floor(side / across);
  return h_flex()
    .items_start()
    .children(
      shown.slice(0, across).map(({ id, n, usual }) => {
        const its = NUMBERS[id],
          half = HALVES.find((one) => one.id === id);
        return h_flex()
          .w(px)
          .flex_none()
          .child(
            pressable(t, `today-${id}`, v_flex(), () => its.go())
              .map(tipOn(t, `today-${id}`, its.tip(n, usual, before)))
              .whitespace_nowrap()
              .text_color(t.foreground)
              .child(
                its.shown === String
                  ? div()
                      .h(DAY.number)
                      .map(textStyle.emphasis)
                      .child(rolling(t, `today-${id}-${only() ?? ""}`, n, DAY.figure, DAY.number, { strong: true }))
                  : large(its.shown(n)),
              )
              .child(
                h_flex()
                  .gap(distance.icon)
                  .items_center()
                  .text_color(t.muted)
                  .children(half ? [markOf(t, half.hue)] : [])
                  .child(named(its, n)),
              )
              .child(
                div()
                  .h(18)
                  .line_height(WORDS_TALL)
                  .text_size(SMALL)
                  .text_color(t.dim)
                  .children(usual === null ? [] : [`usual ${its.shown(usual)}`]),
              ),
          );
      }),
    );
};

export function today(view, now = Date.now()) {
  const { at, log } = view;
  if (!log.ready) return null; // Until the log is read it has its bars (home-skeleton.js).
  const path = todayAt(),
    day = dayIn(log, now),
    shown = numbersIn(log, now),
    isDrawn = view.rest.keep("today-chart", day.isKnown || shown.length > 0, view.scope);
  if (!isDrawn && !path)
    return (t) => section("today", heading(t, "today", "Today"), div().text_color(t.dim).child(NONE_YET));
  if (!at.two && path) return null;
  const open = path && { says: "Open", go: () => openDoc(path) },
    head = path && headIn(view),
    over = head && { head: true }; // Its bars have room for it.
  view.lists?.("today", () =>
    !isDrawn
      ? [head ? over : { lines: [drawnPx(IN_IT, TEXT)], up: LINE_PAD }]
      : shown.length
        ? shown.map(({ id, n }) => ({
            day: true,
            ...over,
            lines: [Math.ceil(textPx(NUMBERS[id].shown(n), DAY.figure)), drawnPx(named(NUMBERS[id], n), TEXT)],
          }))
        : [{ day: true, ...over, lines: [drawnPx(NONE_YET, TEXT)] }],
  );
  return (t) =>
    section(
      "today",
      heading(
        t,
        "today",
        "Today",
        head?.name ?? (day.partial ? `Usual from ${day.before.length} days` : null),
        open,
        isDrawn && path && !head ? IN_IT : null,
      ),
      ...(head ? [headed(t, head.title, at.side, open.go).mb(HEAD_UP)] : []),
      ...(isDrawn
        ? [
            picture(t, view, day, now, open),
            div()
              .h(DAY.numbers)
              .pt(DAY.over)
              .child(
                shown.length ? numbers(t, shown, at.side, day.before.length) : div().text_color(t.dim).child(NONE_YET),
              ),
          ]
        : head
          ? []
          : [
              rows(
                LINE_PAD,
                line(t, "today-in-it", open.go).child(div().min_w(0).truncate().text_color(t.dim).child(IN_IT)),
              ),
            ]),
    );
}

// On a page with no side column: the same heading and line under what needs you, without the picture and the numbers.
export function dayLine(view, now = Date.now()) {
  const path = view.at.two ? null : todayAt();
  if (!path) return null;
  const go = () => openDoc(path),
    head = headIn(view);
  return (t) =>
    section(
      "day",
      heading(t, "day", "Today", besideToday(view, head, now), { says: "Open Today", go }, head ? null : IN_IT),
      ...(head ? [headed(t, head.title, view.at.main, go)] : []),
    );
}
