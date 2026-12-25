// Activity by the week and by the month, beside its days (activity-page.js). A week has a row a day with the hours across: who worked when, side by
// side, with dots for what shipped, went wrong and was decided. A month has how much shipped each day and its one big thing.
// activity-week.js and month-days.js work them out. A day's bars are one drawing with nothing to press in it, and what follows the pointer is a small view over it.

import { div } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { settings } from "herdr";
import { ENDED_MS, kindColor, kindIcon, running } from "./shared/activity-view.js";
import { iconButton, switchPx, switcher } from "./shared/buttons.js";
import { clock, count, duration, longDay } from "./shared/format.js";
import { CardParts, HoverCards } from "./shared/hover-card.js";
import { isHq } from "./shared/hq.js";
import { textPx } from "./shared/lines.js";
import { ROW, TEXT, lookOf, mix } from "./shared/look.js";
import { lit, lights } from "./shared/motion.js";
import { only } from "./shared/projects.js";
import { scrollBar } from "./shared/scroll-bar.js";
import { boxes } from "./shared/shapes.js";
import { shownStatus } from "./shared/waiting.js";
import { capital } from "./shared/decision.js";
import { MONTH_MOST, Month } from "./activity-month.js";
import { monthStart, monthWords } from "./month-days.js";
import { BAR, DAYS, DOT, dayIn, later, midnight, under, weekOf, weekWords } from "./activity-week.js";

// How Activity shows what happened. It opens on the days, and what you picked stays until Docs is loaded again.
const VIEWS = [
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
];
export const isView = (id) => VIEWS.some((view) => view.id === id);
// Whether the title, the search's icon and the switch have room side by side on a page this narrow.
export const titleFits = (column) => textPx("Activity", 24) + 12 + 28 + 8 + VIEWS_PX <= column;
export const VIEWS_PX = switchPx(VIEWS.map(({ label }) => label));

const SMALL = 12,
  MINUTE = 60_000,
  DAY = 24 * 60 * MINUTE;
const PAD = 40,
  PAD_TIGHT = 24,
  WEEK_MOST = 3600;
const LABEL = 96,
  LABEL_NARROW = 60,
  NARROW = 700; // Less than this, and a day's name is short and has no count.
const NAME_LEAST = 52; // Less of a name that's cut than this says nothing, and the card has it.
const HOUR_LEAST = 40; // How much room an hour's name needs.
const KEY_ROOM = 290; // What the arrows, the month's key and a gap between them take beside the month's name.
const HEAD = 24; // The hours, or the names of the weekdays.
const LINES_MOST = 6; // In a card.
// One dot for those that would lie over each other, since where a drawing covers itself it's left empty.
const apart = (dots) => {
  const last = new Map();
  return [...dots]
    .sort((a, b) => a.left - b.left)
    .filter(({ left, top }) => left - (last.get(top) ?? -Infinity) >= DOT && last.set(top, left));
};
const hourWords = (hour) => clock(new Date(2026, 0, 1, hour).getTime()).replace(":00", "");
export class Calendar {
  // `page` is the ActivityPage it's part of, which has the log, the views and what a press goes through.
  constructor(page) {
    this.page = page;
    this.view = "day";
    this.end = null; // Midnight the last day of the week starts at, or null for today.
    this.month = new Month(this);
    this.scroll = ScrollHandle.new();
    this.cards = new HoverCards();
    this.cards.redraw = () => page.onPage(() => {});
    this.near = new Map(); // By day: the bars the pointer was on last.
    this.laid = new Map();
    this.stamp = 0;
    this.at = null; // Where it goes, from the page's last draw, whichever view that had.
  }

  // The switch, at the same spot in every view.
  switch(t) {
    return switcher("activity-view", VIEWS, this.view, t, (id, cx) => {
      this.show(id);
      cx.notify();
    });
  }
  show(id) {
    this.view = id;
    this.cards.reset();
    this.near.clear();
    this.scroll.scroll_to_item(0);
    if (this.page.log.ready) this.work();
  }
  // For a page that moved: the view it had, at the week or the month it was on.
  goOn(view, from, cx) {
    this.show(view);
    if (from === null) return;
    if (view === "week") return this.turnTo(from, cx);
    this.month.start = from;
    this.work();
  }
  // Works out what the view shows, at the press or in a timer of its own and never in a draw: Herdr cuts a draw off at 50ms, and one that
  // had this to do on a busy PC would never be whole.
  work() {
    if (this.view === "month") this.month.days();
    if (this.view !== "week") return;
    const { days, hours } = this.week();
    if (this.at) for (const day of days) this.lay(day, hours, this.at);
    const shown = new Set(days.map(({ day }) => day));
    for (const day of this.laid.keys()) if (!shown.has(day)) this.laid.delete(day);
  }
  // What the last of that came to, and it's asked for again where the log has gone on since.
  worked(cx, made, fresh) {
    if (!fresh && !this.asked) {
      this.asked = true;
      cx.timer.after(0, (cx) => {
        this.asked = false;
        this.work();
        cx.notify();
      });
    }
    return made;
  }

  // ---- what it says

  // The same week as long as nothing it's from has changed. A session at work grows by the minute.
  weekFrom() {
    const { log } = this.page,
      told = this.page.told(),
      at = Date.now(),
      now = at - (at % MINUTE),
      end = this.end ?? midnight(at),
      // From the terminals and not from what Home last heard, which nobody keeps up while Activity is on screen.
      crew = [...running()]
        .filter(([, k]) => shownStatus(k) === "working" && !isHq(k))
        .map(([by, { created_ms: born = 0, status_ms: since = 0 }]) => ({ by, born, since }));
    return {
      told,
      at,
      now,
      end,
      crew,
      from: [
        log.closes,
        log.since,
        told,
        end,
        only(),
        now,
        crew.map(({ by, born, since }) => `${by}/${born}/${since}`).join(),
      ],
    };
  }
  isMade = ({ from }) => Boolean(this.made?.from.every((one, i) => one === from[i]));
  week() {
    const now = this.weekFrom();
    if (this.isMade(now)) return this.made;
    const { log } = this.page,
      ours = (list) => this.page.ours(list),
      { told, at, end, crew, from } = now;
    return (this.made = {
      from,
      now: now.now,
      end,
      ...weekOf({
        closes: ours(log.closes),
        entries: ours(log.entries),
        stories: ours(told.stories),
        running: ours(crew),
        since: log.since,
        end,
        now: at,
      }),
    });
  }
  // Where a day's bars go, and a number that changes only when they do, so its row isn't drawn again for another day's.
  widthOf = ({ room, narrow }) => room - (narrow ? LABEL_NARROW : LABEL);
  isLaid(day, at) {
    const was = this.laid.get(day.day);
    return was?.of === day && was.wide === this.widthOf(at);
  }
  lay(day, hours, at) {
    const was = this.laid.get(day.day),
      wide = this.widthOf(at);
    if (this.isLaid(day, at)) return was;
    const { narrow, tight } = at;
    const all = dayIn(day, hours, {
        wide,
        most: tight || narrow ? 12 : 9,
        px: (name) => textPx(name, SMALL),
        now: this.made.now,
      }),
      is = JSON.stringify([
        wide,
        hours,
        all.tall,
        all.bars.map(({ id, by, left, right, top, named, live, story, dots }) => [
          id,
          by,
          left,
          right,
          top,
          named.left,
          named.room,
          live,
          story?.title,
          dots.map(({ kind, left }) => `${kind}${left}`),
        ]),
        all.dots.map(({ kind, left }) => `${kind}${left}`),
      ]),
      one = { ...all, of: day, wide, is, stamp: was?.is === is ? was.stamp : ++this.stamp };
    this.laid.set(day.day, one);
    return one;
  }

  // ---- where it goes

  // Reads as far back as `at` first, so what's there never fills in under the pointer.
  async reach(at, cx) {
    const { log } = this.page;
    if (log.ready && (!log.more || log.since <= at)) return;
    // In one go, since each time it's read all of it is worked out anew. A day with nothing in it has no file, so this is enough.
    log.days = Math.max(log.days, Math.round((midnight(Date.now()) - midnight(at)) / DAY) + 1);
    await log.load(cx);
  }
  turn(by, cx) {
    if (this.view === "month") {
      this.month.turn(by);
      this.cards.reset();
      this.work();
      cx.notify();
      return;
    }
    this.turnTo(later(this.end ?? midnight(Date.now()), by * DAYS), cx);
  }
  turnTo(end, cx) {
    // Herdr can end a task partway on a busy PC, and then it never says it's done, so a press after a while goes ahead.
    if (this.turning && Date.now() - this.turning < ENDED_MS) return;
    const began = (this.turning = Date.now());
    cx.spawn(async (cx) => {
      try {
        await this.reach(later(end, 1 - DAYS), cx);
        this.end = end >= midnight(Date.now()) ? null : end;
        this.cards.reset();
        this.near.clear();
        this.work();
      } finally {
        if (this.turning === began) this.turning = null;
      }
      cx.notify();
    });
  }
  // A day of its own, at the top of the page.
  open(at, cx) {
    cx.spawn(async (cx) => {
      await this.reach(at, cx);
      this.show("day");
      this.page.toDay(at, cx);
    });
  }
  press(it) {
    const { story } = it;
    if (!story) return;
    this.page.onPage((cx) => {
      // The log can have gone on since this was drawn, and then each story is a new one.
      const now = this.page.told().stories.find(({ id }) => id === story.id) ?? story;
      this.show("day");
      this.page.toStory(now, cx);
    });
  }

  // ---- drawing

  // `layout` is as the page's own draw has it, with `width`, all the room there is.
  sized(layout, most) {
    const { tight, width } = layout,
      narrow = width < NARROW,
      pad = tight || narrow ? PAD_TIGHT : PAD,
      room = Math.min(width - 2 * pad, most);
    return { ...layout, narrow, room, side: Math.max(pad, Math.floor((width - room) / 2)) };
  }
  // The page's own draw says it each time, so the week is laid out at the press that asks for it.
  size(layout) {
    this.at = this.sized(layout, WEEK_MOST);
  }
  draw(t, layout, { shows, away }, cx) {
    const { left, column, tight, top } = layout,
      month = this.view === "month",
      at = month ? this.sized(layout, MONTH_MOST) : this.at,
      { room } = at;
    if (month) this.month.fill(cx);
    else this.tick(cx, () => shows() && !away);
    const { over, rows } = month ? this.month.draw(t, at, cx) : this.drawWeek(t, at, cx);
    return v_flex()
      .size_full()
      .child(
        v_flex()
          .flex_none()
          .pl(left)
          .pt(top)
          .child(
            v_flex()
              .w(column)
              .gap(tight ? 12 : 18)
              .child(this.page.title(t, layout)),
          ),
      )
      .child(
        div()
          .flex_none()
          .mt(tight ? 12 : 18)
          .ml(at.side)
          .w(room)
          .child(this.bar(t, at)),
      )
      .child(
        div()
          .relative()
          .flex_none()
          .h(HEAD)
          .mt(tight ? 10 : 18)
          .ml(at.side)
          .w(room)
          .children(over),
      )
      .child(
        div()
          .relative()
          .flex_1()
          .min_h(0)
          .child(
            v_flex()
              .id("activity-calendar")
              .size_full()
              .overflow_y_scroll()
              .track_scroll(this.scroll)
              .on_scroll_wheel((_e, cx) => this.cards.hide(cx))
              .pl(at.side)
              .children(rows)
              .child(div().h(48).flex_none()), // Padding on what scrolls would count twice.
          )
          .children(scrollBar(t, "activity-calendar", this.scroll)),
      );
  }

  // The line at now and the bars of who's at work go on once a minute, only while they're in sight.
  tick(cx, seen) {
    if (this.ticking) return;
    this.ticking = true;
    cx.timer.after(MINUTE - (Date.now() % MINUTE) + 50, (cx) => {
      this.ticking = false;
      if (this.view === "week" && seen()) cx.notify();
    });
  }

  // Which days they are, a step to those before and after, and what the dots mean.
  bar(t, { room }) {
    const month = this.view === "month",
      { log } = this.page,
      now = Date.now(),
      start = month ? (this.month.start ?? monthStart(now)) : later(this.end ?? midnight(now), 1 - DAYS),
      first = this.earliest(month),
      latest = (month ? this.month.start : this.end) === null,
      words = month ? monthWords(start) : weekWords(this.end ?? midnight(now)),
      name = month ? "month" : "week";
    const dots = [
      ["shipped", "Shipped"],
      ["wrong", "Went wrong"],
      ["decided", "You decided"],
    ];
    const legend = dots.reduce((sum, [, says]) => sum + textPx(says, SMALL) + DOT + 6 + 16, 0),
      step = (id, icon, on, by, tip) =>
        iconButton(`activity-${id}`, `mods/tc-docs/${icon}.svg`, on, t, (cx) => this.turn(by, cx), tip);
    return h_flex()
      .h(ROW)
      .justify_between()
      .items_center()
      .child(
        h_flex()
          .gap(2)
          .ml(-7) // So the arrow, and not its button's edge, stands over the grid's.
          .items_center()
          .child(step("before", "arrow-left", first < start || (!month && log.more), -1, `The ${name} before`))
          .child(step("after", "arrow-right", !latest, 1, `The ${name} after`))
          .child(div().ml(6).text_size(14).font_medium().text_color(t.foreground).child(words)),
      )
      .when(month && room >= textPx(words, 14) + KEY_ROOM, (el) => el.children(this.month.key(t)))
      .when(!month && room >= legend + 220, (el) =>
        el.child(
          h_flex()
            .gap(16)
            .text_size(SMALL)
            .text_color(t.dim)
            .children(
              dots.map(([kind, says]) =>
                h_flex()
                  .gap(6)
                  .items_center()
                  .child(div().size(6).rounded_full().bg(kindColor(t, kind)))
                  .child(says),
              ),
            ),
        ),
      );
  }
  // When the first thing it could show happened.
  earliest(month) {
    if (!month) return this.page.log.closes.reduce((first, { at }) => Math.min(first, at), Infinity);
    let first = null;
    for (const days of [this.month.commits(), this.month.came?.days ?? []])
      for (const [day] of days) if (first === null || day < first) first = day;
    return first ? new Date(`${first}T00:00`).getTime() : Infinity;
  }

  drawWeek(t, at, cx) {
    const made = this.worked(
      cx,
      this.made,
      this.isMade(this.weekFrom()) && this.made.days.every((day) => this.isLaid(day, at)),
    );
    if (!made?.days.every(({ day }) => this.laid.has(day))) return { over: [], rows: [] };
    const { days, hours, now } = made,
      { narrow, room } = at,
      side = narrow ? LABEL_NARROW : LABEL,
      wide = room - side,
      px = wide / (hours.last - hours.first),
      every = [1, 2, 3, 6].find((n) => n * px >= HOUR_LEAST) ?? 12,
      marks = Array.from({ length: Math.ceil((hours.last - hours.first) / every) }, (_, i) => i * every),
      today = midnight(now),
      { x } = dayIn({ start: today, bars: [], loose: [] }, hours, { wide, px: () => 0 }),
      line = days[0].start === today && x(now) >= 0 && x(now) <= wide ? x(now) : null,
      pill = clock(now),
      pillPx = textPx(pill, SMALL) + 14,
      pillAt = line === null ? 0 : Math.max(0, Math.min(line - pillPx / 2, wide - pillPx));
    const over = [
      ...marks
        .filter((hour) => line === null || hour * px + 34 < pillAt || hour * px > pillAt + pillPx)
        .map((hour) =>
          div()
            .absolute()
            .left(side + Math.round(hour * px) + 4)
            .top(4)
            .text_size(SMALL)
            .line_height("16px")
            .text_color(t.dim)
            .whitespace_nowrap()
            .child(hourWords(hours.first + hour)),
        ),
      ...(line === null
        ? []
        : [
            h_flex()
              .absolute()
              .left(side + pillAt)
              .top(2)
              .w(pillPx)
              .h(18)
              .justify_center()
              .items_center()
              .rounded(9)
              .bg(t.foreground)
              .text_color(t.background)
              .text_size(SMALL)
              .font_semibold()
              .child(pill),
          ]),
    ];
    const grid = marks.map((hour) => Math.round(hour * px)),
      rows = days.map((day) => {
        const laid = this.laid.get(day.day),
          isToday = day.start === today,
          id = `week-${day.day}`;
        return div()
          .relative()
          .flex_none()
          .w(room)
          .h(laid.tall)
          .child(
            this.page.views.row(t, id, (t) => this.bars(t, laid, { side, wide, grid, line: isToday ? line : null }), {
              look: [laid.stamp, side, every, isToday && line].join("|"),
              tall: laid.tall,
              alone: true, // A day can have sixty sessions.
            }),
          )
          .child(
            this.page.views.part(
              t,
              `${id}-name`,
              (t) => this.label(t, day, narrow, side),
              div().absolute().left(0).top(1),
              {
                look: [day.shipped, narrow, isToday].join("|"),
              },
            ),
          )
          .child(
            this.page.views.part(
              t,
              `${id}-over`,
              (t) => this.pointed(t, day, laid, wide, day === days[0]),
              div().absolute().left(side).top(0).w(wide).h(laid.tall),
              { look: `${laid.stamp}|${day === days[0]}` },
            ),
          );
      });
    const none = days.every(({ bars, loose }) => !bars.length && !loose.length);
    return {
      over,
      rows: none
        ? [
            div()
              .pt(24)
              .text_size(14)
              .text_color(t.muted)
              .child(`Nothing ran ${only() ? `in ${only()} ` : ""}in these seven days.`),
          ]
        : rows,
    };
  }

  // A day's bars and names, which nothing in it changes.
  bars(t, { bars, dots, tall }, { side, wide, grid, line }) {
    const rule = lookOf(t).rule,
      bar = ({ left, right, top }) => ({ x: left, y: top, w: right - left, h: BAR, r: 4 }),
      // One that goes on past midnight has square corners there. A drawing is left empty where it covers itself, so they're one of their own.
      cuts = (some) =>
        some.flatMap(({ left, right, top, cutLeft, cutRight }) => [
          ...(cutLeft ? [{ x: left, y: top, w: 4, h: BAR }] : []),
          ...(cutRight ? [{ x: Math.max(left, right - 4), y: top, w: 4, h: BAR }] : []),
        ]),
      plain = mix(t.background, t.foreground, 0.2),
      working = mix(t.background, t.working, 0.36),
      name = mix(t.background, t.foreground, 0.86),
      all = [...dots, ...bars.flatMap(({ dots, top }) => dots.map((dot) => ({ ...dot, top: top + BAR - DOT - 1 })))],
      [live, over] = [bars.filter((one) => one.live), bars.filter((one) => !one.live)];
    const drawn = (some, fill) => (some.length ? [boxes(some, fill)] : []);
    return div()
      .relative()
      .w(side + wide)
      .h(tall)
      .child(div().absolute().left(0).right(0).top(0).h(1).bg(rule))
      .child(
        div()
          .absolute()
          .left(side)
          .top(0)
          .w(wide)
          .h(tall)
          .children(
            drawn(
              grid.map((x) => ({ x, y: 1, w: 1, h: tall - 1 })),
              mix(t.background, t.foreground, 0.05),
            ),
          )
          .children(drawn(over.map(bar), plain))
          .children(drawn(cuts(over), plain))
          .children(drawn(live.map(bar), working))
          .children(drawn(cuts(live), working))
          .children(
            bars
              .filter(({ named, by }) => named.room >= Math.min(NAME_LEAST, Math.floor(textPx(by, SMALL))))
              .map(({ by, story, left, right, top, named, name: px }) => {
                const inside = right - left >= px,
                  rest = right - left - px - 8;
                return h_flex()
                  .absolute()
                  .left(named.left)
                  .top(top)
                  .h(BAR - 1)
                  .w(Math.max(named.room, inside ? right - named.left - 4 : 0))
                  .gap(8)
                  .items_center()
                  .text_size(SMALL)
                  .line_height("16px")
                  .child(div().min_w(0).truncate().font_medium().text_color(name).child(by))
                  .when(inside && rest > 90 && Boolean(story?.title), (el) =>
                    el.child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(story.title)),
                  );
              }),
          )
          .children(
            ["shipped", "decided", "wrong"].flatMap((kind) =>
              drawn(
                apart(all.filter((dot) => dot.kind === kind)).map(({ left, top }) => ({
                  x: left,
                  y: top,
                  w: DOT,
                  h: DOT,
                  r: DOT / 2,
                })),
                kindColor(t, kind),
              ),
            ),
          )
          .when(line !== null, (el) => el.child(div().absolute().left(line).top(0).w(1).h(tall).bg(t.foreground))),
      );
  }

  label(t, { start, day, shipped }, narrow, side) {
    const today = start === midnight(Date.now()),
      [name, date] = longDay(start).split(", "),
      [month, number] = date.split(" ");
    return lit(t, `activity-on-${day}`, v_flex())
      .ml(-8)
      .px(8)
      .py(5)
      .w(side - (narrow ? 0 : 4))
      .cursor_pointer()
      .on_click(() => this.page.onPage((cx) => this.open(start, cx)))
      .child(
        div()
          .text_size(14)
          .line_height("18px")
          .font_semibold()
          .whitespace_nowrap()
          .text_color(t.foreground)
          .child(today ? "Today" : name.slice(0, 3)),
      )
      .child(
        div()
          .text_size(SMALL)
          .line_height("16px")
          .text_color(t.dim)
          .whitespace_nowrap()
          .child(narrow ? number : `${month.slice(0, 3)} ${number}`),
      )
      .when(shipped > 0 && !narrow, (el) =>
        el.child(
          div()
            .text_size(SMALL)
            .line_height("16px")
            .whitespace_nowrap()
            .text_color(t.finished_words)
            .child(`${shipped} shipped`),
        ),
      );
  }

  // What follows the pointer over a day: only the bar it's on has an element, with its highlight, its card and its press. The one before stays
  // a while, or Herdr would never say that the pointer left it.
  pointed(t, { day }, laid, wide, first) {
    const ids = this.near.get(day) ?? [],
      all = [...laid.bars, ...laid.dots],
      items = ids.map((id) => all.find((one) => one.id === id)).filter(Boolean);
    return div()
      .id(`over-${day}`)
      .relative()
      .w(wide)
      .h(laid.tall)
      .on_mouse_move((e, cx) => {
        const { local_position: spot, pressed_button } = e;
        if (!spot || pressed_button) return;
        const zoom = settings().zoom ?? 1,
          it = under(laid, spot.x / zoom, spot.y / zoom),
          was = this.near.get(day) ?? [];
        if (!it || it.id === was[0]) return;
        this.near.set(day, [it.id, ...was.filter((id) => id !== it.id)].slice(0, 2));
        cx.notify();
      })
      .children(items.map((it) => this.spot(t, day, it, first)));
  }
  // The `first` day's cards open under it, or they'd cover the hours.
  spot(t, day, it, first) {
    const id = `bar-${day}-${it.id}`,
      dot = it.left !== undefined && !it.named,
      goes = Boolean(it.story),
      [left, right] = dot
        ? [it.left - 6, it.left + DOT + 6]
        : [
            Math.min(it.left, it.named.left - 4),
            Math.max(it.right, it.named.room > 0 ? it.named.left + it.named.room : 0),
          ],
      [top, high] = dot ? [it.top - 5, DOT + 10] : [it.top, BAR];
    const el = div()
      .id(id)
      .w(right - left)
      .h(high)
      .rounded(4)
      .map(lights(t, id, { radius: 4, color: `${t.foreground}14`, press: `${t.foreground}24` }))
      .when(goes, (el) => el.cursor_pointer().on_click(() => this.press(it)));
    return div()
      .absolute()
      .left(left)
      .top(top)
      .child(this.cards.card(id, t, el, () => (dot ? dotCard(t, it) : barCard(t, it)), { below: first }));
  }
}

// ---- the cards

const when = ({ from, to, known, live }) =>
  known
    ? `${clock(from)} to ${live ? "now" : clock(to)}, ${duration(to - from)}`
    : live
      ? "At work now"
      : from === to
        ? clock(to)
        : `${clock(from)} to ${clock(to)}`;
const head = (t, title, says) =>
  v_flex()
    .gap(2)
    .child(div().font_semibold().text_color(t.foreground).child(title))
    .child(div().text_color(t.muted).child(says));
const happened = (t, { kind, says, at }) =>
  h_flex()
    .gap(8)
    .items_start()
    .child(h_flex().h(18).items_center().child(kindIcon(t, kind)))
    .child(div().flex_1().min_w(0).child(capital(says)))
    .child(div().flex_none().text_color(t.dim).child(clock(at)));
function things(t, marks) {
  const shown = [...marks].sort((a, b) => b.at - a.at),
    more = shown.length > LINES_MOST ? shown.length - LINES_MOST + 1 : 0,
    lines = more ? shown.slice(0, LINES_MOST - 1) : shown;
  return v_flex()
    .gap(4)
    .children(lines.map((mark) => happened(t, mark)))
    .when(more > 0, (el) =>
      el.child(
        div()
          .pl(22)
          .text_color(t.dim)
          .child(`${count(more, "thing")} before`),
      ),
    );
}
// A session's: what it was for, when it ran, and the last few things that came of it.
function barCard(t, it) {
  const { by, story, marks } = it,
    title = story?.title || by,
    said = new Set(marks.map(({ says }) => says));
  return new CardParts({
    top: head(t, title, title === by ? when(it) : `${by}, ${when(it)}`),
    body: [
      story?.says && !said.has(story.says) && div().text_color(t.foreground).child(story.says),
      marks.length > 0 && things(t, marks),
    ],
  });
}
const WHAT = { shipped: "Shipped", wrong: "Went wrong", decided: "You decided" };
const dotCard = (t, { kind, says, at, by, also }) =>
  new CardParts({
    top: head(t, capital(says), [WHAT[kind], by === "hq" ? "HQ" : by, clock(at)].filter(Boolean).join(", ")),
    body: [also.length > 0 && things(t, also)],
  });
