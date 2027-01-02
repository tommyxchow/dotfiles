// The Analytics page: how the setup did in the last seven days or the last 30, as six questions, each with its answer in a line and its chart under it.
//
// bin/analytics.mjs works all of it out, in a program of its own (`token-spend analytics`), and leaves a finished file for the week and one for
// the month. So the page opens with what's there already and reads nothing large itself. The program runs again once a minute while the page is in
// sight, and one piece after the other while there's more of Claude Code's files to read. analytics-says.js has the words, and shared/charts.js
// the charts. Each question is a view of its own, since the day under the pointer is lit in all of them, and one draw for it all would be long.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, exec, home, readTextFile, window } from "herdr";
import {
  NORMAL,
  STEPS,
  beganOn,
  fasterOn,
  fasterSays,
  WORK,
  fullName,
  hourNames,
  isOld,
  lineOf,
  longestSays,
  middles,
  mins,
  mostWeeks,
  namesUnder,
  normalSays,
  percent,
  lastDays,
  readSays,
  slowSays,
  stepsIn,
  totalsOf,
  usageOn,
  usageParts,
  usageSays,
  usd,
  waitsIn,
  waitsOn,
  waitsSay,
  whenSays,
  workNext,
  workNote,
  workSays,
  workWhen,
} from "./analytics-says.js";
import { effortDrawn, effortIn, effortSays } from "./analytics-effort.js";
import { modelsDrawn } from "./analytics-models.js";
import { edgeOf } from "./home-style.js";
import { iconButton, switchPx, switcher, textButton } from "./shared/buttons.js";
import { earlier } from "./shared/carry-on.js";
import { onLog, slotsIn } from "./shared/chart-math.js";
import {
  Pointed,
  AXIS,
  SMALL,
  barRows,
  dayCells,
  dayColumns,
  dayDots,
  dayNames,
  emptyChart,
  hue,
  partNames,
  tickNames,
  usualLine,
  waitingColumns,
} from "./shared/charts.js";
import { figures } from "./shared/figures.js";
import { clock, count, thousands } from "./shared/format.js";
import { CardParts, HoverCards } from "./shared/hover-card.js";
import { textPx, wordLines } from "./shared/lines.js";
import { FACT_GAP } from "./shared/spaced.js";
import { pressPage } from "./shared/open-page.js";
import { called } from "./shared/session-name.js";
import {
  ICON,
  LINE_HIGH,
  LINE_TALL,
  ROW,
  SMALL_TALL,
  TEXT,
  WORDS_TALL,
  distance,
  textStyle,
  headlineLine,
  typeSize,
} from "./shared/look.js";
import { lights, lightsWords } from "./shared/motion.js";
import { pretty } from "./shared/pretty.js";
import { PERIODS, WEEK, daysSay } from "./shared/periods.js";
import { RowViews } from "./shared/row-views.js";
import { SLOW } from "./shared/skeleton.js";
import { tipOn } from "./shared/tip.js";

export const ANALYTICS = "analytics";

const LEAD = typeSize.lead, // A question, a step over the words under it.
  LINE = 18, // One line of those.
  NAMES = 84, // Beside a chart, for what its marks are.
  LIST_GAP = 64, // From those to the list beside the chart, or they'd read as a part of it.
  COLUMN = 1040, // As wide as one column of questions gets.
  COLUMNS = 2 * distance.page, // Between the two, where there are.
  ABREAST = 1960, // From here on there are two of them.
  STACKED = 812, // Under this a list goes under its chart: beside it, who used the most would have no room for a name, its chats and a bar.
  WHO = 164, // A name with how many chats it's of.
  KIND = 216, // A kind of work with what it was the week before, as long as "Other helpers up from under 1%".
  MOST_LINES = 5, // Of an answer in the narrowest pane.
  KINDS = 5, // How many of those there are, for the room they take before they're counted.
  DOLLARS = 52,
  CLOSE = 14, // A month's days that are closer than this stand a pixel apart, or a third of a narrow pane's chart was gaps.
  CHATS = 260; // The card with one's chats.
const EVERY_MS = 60_000,
  NEXT_MS = 1000, // Between two pieces, so the disk has room for others.
  PIECE_MS = 4000,
  LIMIT = 120_000; // Reading three months of the log the first time takes some seconds too.
// How long a thing took goes from 5 minutes to a day, each doubling as far as the last.
const FROM = 5,
  TO = 1440;
const TICKS = [
  [10, "10m"],
  [30, "30m"],
  [60, "1h"],
  [180, "3h"],
  [600, "10h"],
].map(([minutes, says]) => ({ at: onLog(minutes, FROM, TO), says }));
const LEAST_CELL = 30; // A cell is as strong as there is from this many minutes on, or the one short wait of a quiet week would shout.
const SPANS = Object.keys(PERIODS);
const VERSION = 1; // As the one in bin/analytics.mjs.

// What a step is about, in its color: something worked on it, it waited for you, or it only waited.
const COLORS = (t) => ({ work: hue(t, "shipped", 1), you: hue(t, "you", 1), wait: hue(t, "work", 2) });
const rowTall = (says) => (says ? 34 : 18) + 2 * distance.near; // One in a list, with a line under its name or not.
// What a span's charts are drawn from, made once for each reading of it, since a chart keeps its drawing with the list it's of.
const made = new WeakMap();
const once = (span, key, make) => {
  if (!made.has(span)) made.set(span, new Map());
  const kept = made.get(span);
  if (!kept.has(key)) kept.set(key, make());
  return kept.get(key);
};

export class AnalyticsPage {
  constructor(cx) {
    // Keep the charts up through a reload, but read both files again, including ones written during the reload.
    const last = earlier("analytics", this).findLast((page) => page.spans.size);
    this.spans = new Map([...(last?.spans ?? [])].filter(([, span]) => span.v === VERSION));
    this.texts = new Map();
    this.period = SPANS.find((id) => id === localStorage.getItem("analytics.period")) ?? "week";
    this.split = localStorage.getItem("analytics.split") === "project" ? "project" : "who";
    this.view = localStorage.getItem("analytics.view") === "models" ? "models" : "overview";
    this.picked = null; // The one thing whose time line is up, as { day, nth, it }: which of `ships.days` it is, and what its file says of it.
    this.near = null; // The dot under the pointer, as { day, nth }.
    this.left = 0; // How much is still to be read, by the program's last word.
    this.ranAt = 0;
    this.failed = null; // Why it couldn't, in the program's own words.
    this.isOld = false; // Whether what's on screen was counted a while ago, which it then says.
    this.isSlow = false; // Whether it's been long enough to show that it waits.
    // A cut first draw never reaches settle(), so retrying it inline would draw all six charts together again.
    this.views = new RowViews(["work", "normal", "usage", "faster", "longest", "waits"]);
    if (cx) this.views.ahead(cx);
    this.cards = new HoverCards(); // One's chats.
    this.pointed = new Pointed((cx) => {
      for (const id of ["usage", "faster", "waits"]) {
        const view = this.views.views.get(id);
        if (view) cx.notify(view.entity);
      }
    });
  }

  // ---- what it shows

  // Every second. `isUp` says whether the page is in sight. What's left to read goes on behind another page, or a first reading of many GB would only
  // get anywhere while you watch it.
  tick(cx, isUp, now = Date.now()) {
    if (checking() || this.isRunning || window()?.visible === false || (!isUp && !this.left)) return;
    if (this.isRead && now - this.ranAt < (this.left ? NEXT_MS : EVERY_MS)) return;
    this.isRunning = true;
    cx.spawn(async (cx) => {
      try {
        if (!this.isRead) await this.read(cx);
        await this.run(cx);
      } finally {
        this.isRunning = false;
      }
    });
    if (!this.spans.size && !this.isSlow)
      cx.timer.after(SLOW, (cx) => {
        this.isSlow = true;
        if (!this.spans.size) cx.notify();
      });
  }
  async read(cx, response = null) {
    const was = this.span;
    let isNew = false;
    for (const id of SPANS) {
      const text = await readTextFile(`${home().replace(/\\/g, "/")}/.local/state/analytics/${id}.json`).catch(
        () => null,
      );
      // Each minute's is mostly the same but for its time, and then the page needn't be drawn again.
      if (!text) continue;
      try {
        const span = JSON.parse(text);
        if (span.v !== VERSION) continue; // From before an update. The program writes it anew right after.
        // A different window may have published a newer period since our program finished.
        const prior = this.spans.get(id);
        for (const field of ["models", "jobs"])
          span[field] =
            response?.at === span.at ? response?.[field]?.[id] : prior?.at === span.at ? prior[field] : null;
        const said = text.replace(/"at":\d+/, "") + JSON.stringify([span.models, span.jobs]);
        // Even when nothing needs redrawing, remember which snapshot these models belong to.
        if (said === this.texts.get(id)) {
          prior.at = span.at;
          continue;
        }
        this.spans.set(id, span);
        this.texts.set(id, said);
        isNew = true;
      } catch {
        /* Half a file. The next one is whole. */
      }
    }
    this.isRead = true;
    if (!isNew) return;
    // Herdr never says the pointer left a row that went.
    if (this.cards.on && !this.span?.usage?.sessions?.some((one) => one.chats && cardOf(one) === this.cards.on))
      this.cards.reset();
    // Past midnight each day is another column. Otherwise what you point at or have open stays through each minute's numbers.
    if (was?.days[0] !== this.span?.days[0]) this.pointed.at = this.pointed.over = null;
    const { picked } = this;
    if (picked) {
      const { at = [], days = [] } = this.span?.ships ?? {},
        nth =
          at[picked.day]?.findIndex((at, i) => at === picked.it.at && days[picked.day][i] === picked.it.minutes) ?? -1;
      this.picked = nth < 0 ? null : { ...picked, nth };
    }
    cx.notify();
  }
  // Every thing with its times is a file of some hundred kilobytes for a month, so it's read at a press and only that one is kept.
  async pick(at, cx) {
    const { span, period } = this,
      live = at && span?.ships?.at[at.day]?.[at.nth];
    this.pressed = at;
    if (!live) {
      if (this.picked) this.unpick(cx);
      return;
    }
    const path = `${home().replace(/\\/g, "/")}/.local/state/analytics/${period}-things.json`,
      text = await readTextFile(path).catch(() => null);
    let it = null;
    try {
      it = JSON.parse(text)?.days[at.day]?.[at.nth] ?? null;
    } catch {
      /* Half a file, and the next press has a whole one. */
    }
    if (this.pressed !== at) return; // Another was pressed since, or it was closed.
    // A newer file than what's on screen, which has it at another place.
    if (it?.at !== live || this.span !== span) return void (await this.read(cx));
    this.picked = { ...at, it };
    this.redraw("faster", cx);
  }
  unpick(cx) {
    this.pressed = null;
    this.picked = null;
    this.redraw("faster", cx);
  }
  // Herdr never says the pointer left a page that went, so what it had lit or open goes with it.
  leave(cx) {
    this.cards.reset();
    this.views.away(cx);
    this.views.leave(cx);
  }
  redraw(id, cx) {
    const view = this.views.views.get(id);
    cx.notify(view?.entity);
  }
  async run(cx) {
    let why = null,
      response = null;
    try {
      const { code, stdout, stderr } = await exec(
        "node",
        [`${home()}/.local/bin/token-spend`, "analytics", String(PIECE_MS), "--page"],
        {
          timeout: LIMIT,
        },
      );
      if (code === 0) {
        response = JSON.parse(stdout);
        this.left = response?.left ?? this.left; // It says null while another window has it at work.
      } else {
        const lines = String(stderr).trim().split("\n");
        why = (lines.find((line) => /^\w*Error\b/.test(line)) ?? lines.at(-1)) || `It ended with ${code}`; // Node's last line is its version.
      }
    } catch (e) {
      why = String(e?.message ?? e);
    }
    this.ranAt = Date.now();
    if (why && why !== this.failed) console.log(`tc-docs: analytics: ${why}`);
    if (why) this.left = 0; // So it's tried again in a minute, and not each second.
    const turned = Boolean(why) !== Boolean(this.failed);
    this.failed = why;
    // On a lock, keep the last split and its matching Overview until we can refresh both.
    if (response || why || !this.spans.size) await this.read(cx, response);
    const old = Boolean(this.span) && isOld(this.span.at, Date.now());
    if (turned || old !== this.isOld) cx.notify(); // The same numbers counted anew no longer say when they're from.
    this.isOld = old;
  }
  get span() {
    return this.spans.get(this.period) ?? null;
  }

  // ---- the page

  // `width` and `height` are the pane's, and `top` is where its title starts.
  render(t, { width, top, tight }, cx) {
    return this.views.drawing(cx, () => {
      const { span } = this,
        side = Math.min(distance.page, edgeOf(width)), // Its columns are narrower than a wide pane, so they never need more.
        abreast = width >= ABREAST,
        isTwo = abreast && this.view === "overview",
        // Two of them share what there is, or the second one ran out of the page until it was wide enough for both at their widest.
        room = Math.min(COLUMN, isTwo ? Math.floor((width - 2 * side - COLUMNS) / 2) : width - 2 * side),
        all = isTwo ? 2 * room + COLUMNS : room;
      const column = v_flex()
        .mx_auto()
        .w(all)
        .pt(top)
        .pb(distance.page)
        .gap(tight ? distance.groups : distance.sections)
        .on_scroll_wheel((_e, cx) => this.cards.hide(cx))
        .child(this.title(t, all, tight, span));
      if (span && this.view === "models")
        return column.child(modelsDrawn(t, span, room, this.split, this.splitBy(t, this.split)));
      if (span) return column.child(this.questions(t, span, { room, abreast }));
      return this.failed ? column.child(this.cannot(t)) : column.children(this.isSlow ? [this.waiting(t, room)] : []);
    });
  }
  title(t, room, tight, span) {
    const px = switchPx(Object.values(PERIODS).map(daysSay)),
      tabWidth = switchPx(["Overview", "Models"]) + distance.blocks;
    const old = this.failed && span && isOld(span.at, Date.now());
    const note = old
      ? `From ${clock(span.at)}, since it can't be worked out now`
      : span?.reading
        ? readSays(span.reading)
        : null;
    const big = tight ? typeSize.shortTitle : typeSize.title,
      needed = textPx("Analytics", big) * 1.06 + distance.blocks + px,
      under = needed > room,
      separate = needed + tabWidth > room;
    const views = switcher(
      "analytics-view",
      [
        { id: "overview", label: "Overview" },
        { id: "models", label: "Models" },
      ],
      this.view,
      t,
      (id, cx) => {
        this.cards.reset();
        this.view = id;
        localStorage.setItem("analytics.view", id);
        this.pointed.at = this.pointed.over = null;
        cx.notify();
      },
    );
    const header = (under ? v_flex().gap(distance.blocks).items_start() : h_flex().gap(distance.blocks).items_center())
      .w(room)
      .child(
        div()
          .when(!under, (e) => e.flex_1())
          .min_w(0)
          .text_size(big)
          .line_height(headlineLine)
          .map(textStyle.title)
          .text_color(t.foreground)
          .child("Analytics"),
      )
      .children(
        note && textPx(note, SMALL) + px + (separate ? 0 : tabWidth) + 180 < room
          ? [
              div()
                .flex_none()
                .text_size(SMALL)
                .text_color(t.dim)
                .child(note)
                .map(tipOn(t, "analytics-note", old ? this.failed : null)),
            ]
          : [],
      )
      .children(separate ? [] : [views])
      .child(
        switcher(
          "analytics-period",
          [
            { id: "week", label: daysSay(PERIODS.week) },
            { id: "month", label: daysSay(PERIODS.month) },
          ],
          this.period,
          t,
          (id, cx) => {
            this.cards.reset();
            this.period = id;
            localStorage.setItem("analytics.period", id);
            this.pointed.at = this.pointed.over = this.picked = null;
            cx.notify();
          },
        ),
      );
    return separate ? v_flex().gap(distance.blocks).items_start().child(header).child(views) : header;
  }
  questions(t, span, { room, abreast }) {
    const stacked = room < STACKED,
      wide = stacked ? room : Math.round(room * 0.62) - 16,
      size = { room, wide, stacked, tall: abreast },
      when = workWhen(span.at, Date.now()),
      look = [span.v, span.at, this.period, room, wide, abreast, when].join(" ");
    this.isOld = Boolean(when);
    const one = (id, has, draw) =>
      has
        ? [
            this.views.part(t, id, (t) => draw(t, span, size), v_flex().w(room).flex_none(), {
              look: `${look} ${this.split}`,
            }),
          ]
        : [];
    const work = one("work", span.usage && span.work, (...on) => this.work(...on)),
      normal = one("normal", span.normal.length, (...on) => this.normal(...on)),
      usage = one("usage", span.usage, (...on) => this.usage(...on)),
      faster = one("faster", span.ships, (...on) => this.faster(...on)),
      longest = one("longest", span.steps !== undefined, (...on) => this.longest(...on)),
      waits = one("waits", span.waits, (...on) => this.waits(...on));
    // With little to compare with it's mostly empty lines, so it goes last until there's more.
    const thin = span.normal.filter(({ value, usual }) => value !== null && usual).length * 2 < span.normal.length,
      [first, last] = thin ? [[], normal] : [normal, []];
    const column = (...parts) => v_flex().w(room).flex_none().gap(distance.sections).children(parts.flat());
    if (![work, normal, usage, faster, longest, waits].some((part) => part.length))
      return this.words(
        t,
        "Nothing to show yet",
        "This fills with what your agents use, what they ship and when they wait for you.",
      );
    return abreast
      ? h_flex()
          .items_start()
          .gap(COLUMNS)
          .child(column(work, first, usage, longest, last))
          .child(column(faster, waits))
      : column(work, first, usage, faster, longest, waits, last);
  }
  words(t, says, under) {
    return v_flex()
      .gap(distance.set)
      .child(div().text_size(LEAD).map(textStyle.section).text_color(t.foreground).child(pretty(says)))
      .child(div().text_size(TEXT).line_height(`${LINE}px`).text_color(t.muted).child(pretty(under)));
  }
  cannot(t) {
    return v_flex()
      .gap(distance.blocks)
      .items_start()
      .child(this.words(t, "The numbers couldn't be worked out", this.failed))
      .child(
        textButton("analytics-again", "Try again", t, (cx) => {
          this.failed = null;
          this.ranAt = 0;
          this.tick(cx, true);
        }),
      );
  }
  // The first time ever, there's no file to open with.
  waiting(t, room) {
    const slots = slotsIn(7, room, 14);
    return v_flex()
      .gap(distance.sections)
      .child(
        this.words(
          t,
          "Working these out for the first time",
          `Reading activity and usage for the last ${daysSay(PERIODS[this.period])}.`,
        ),
      )
      .children([150, 170].map((tall) => waitingColumns(t, { room, tall, slots })));
  }

  // ---- a question

  // The question, its answer under it, and while the pointer is on a day what that day had. The answer has the lines the longest of all those
  // needs, so nothing under it moves.
  // `within` is how wide its chart is where a list stands beside that, since words that ran on over the list looked like the list's own.
  ask(t, span, { room, within = room, question, answer, read = null, end = null }, body) {
    // The switch is at the question's right, and its words end before it. Where that leaves the question no room, or the words more than two lines,
    // it goes on a line of its own under them.
    const beside = end ? room - end.px - distance.groups : room,
      { isBeside, wide, lines } = once(span, `lines ${question} ${answer} ${room}`, () => {
        // Broken as they're drawn, since a guess from their whole length kept an empty line under words that just fit.
        const on = read ? span.days.map((day, i) => [textPx(fullName(day, span), TEXT) + distance.next, read(i)]) : [],
          linesIn = (wide) =>
            Math.max(
              ...[[0, answer], ...on].map(([day, words]) => wordLines(words, TEXT, wide - day, MOST_LINES).length),
            ),
          isBeside = textPx(question, LEAD) * 1.06 <= beside && (!end || linesIn(Math.min(beside, within)) <= 2),
          wide = Math.min(isBeside ? beside : room, within);
        return { isBeside, wide, lines: linesIn(wide) };
      }),
      i = read ? this.pointed.at : null;
    const words = div()
      .h(lines * LINE)
      .w(wide)
      .overflow_hidden()
      .text_size(TEXT)
      .line_height(`${LINE}px`)
      .text_color(t.muted);
    return v_flex()
      .w(room)
      .flex_none()
      .child(
        h_flex()
          .h(20)
          .items_center()
          .justify_between()
          .child(
            div()
              .text_size(LEAD)
              .line_height(LINE_TALL)
              .map(textStyle.section)
              .text_color(t.foreground)
              .child(question),
          )
          .children(
            end && isBeside
              ? [
                  div()
                    .flex_none()
                    .my((LINE_HIGH - ROW) / 2)
                    .child(end.of),
                ]
              : [],
          ),
      )
      .child(
        i === null
          ? words.child(pretty(answer))
          : words.child(
              h_flex()
                .items_start()
                .gap(distance.next)
                .child(
                  div().flex_none().map(textStyle.label).text_color(t.foreground).child(fullName(span.days[i], span)),
                )
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .child(pretty(read(i))),
                ),
            ),
      )
      .children(end && !isBeside ? [h_flex().pt(distance.next).child(end.of)] : [])
      .child(div().pt(distance.blocks).child(body));
  }
  label(t, words) {
    return div().whitespace_nowrap().text_size(SMALL).line_height(SMALL_TALL).text_color(t.dim).child(words);
  }
  // A chart by the day, with what its marks are at its right and the days under it.
  days(t, span, slots, chart, names) {
    return v_flex()
      .flex_none()
      .child(h_flex().items_start().child(chart).child(div().w(distance.next).flex_none()).child(names))
      .child(dayNames(t, { slots, names: once(span, "names", () => namesUnder(span)), pointed: this.pointed }));
  }
  beside({ stacked }, chart, list) {
    return stacked
      ? v_flex()
          .gap(distance.groups)
          .child(chart)
          .children(list ? [list] : [])
      : h_flex()
          .items_start()
          .gap(LIST_GAP)
          .child(chart)
          .children(list ? [list] : []);
  }
  sizes(span, { room, wide, stacked }) {
    const plot = wide - NAMES;
    return {
      plot,
      slots: slotsIn(span.days.length, plot, span.days.length <= 7 ? 14 : plot / span.days.length < CLOSE ? 1 : 3),
      list: stacked ? room : room - wide - LIST_GAP,
    };
  }

  // What they used by the kind of work, and the one thing to change where there is one. Its words and room are the same before it's counted.
  work(t, span, { room }) {
    const { rows = null } = span.work,
      TALL = 26,
      isNarrow = room < 400,
      notes = (rows ?? []).map((one) => workNote(one, span, isNarrow)),
      // In a narrow pane the names take only what they need, and the bars have the rest.
      label = isNarrow
        ? Math.max(
            0,
            ...notes.map((note, i) => textPx(WORK[rows[i].id].name, TEXT) + (note ? FACT_GAP + textPx(note, TEXT) : 0)),
          ) + 4
        : KIND,
      next = once(span, "work next", () => workNext(span)),
      when = workWhen(span.at, Date.now()),
      heading = [`Share of the usage in the ${lastDays(span)}`, when].filter(Boolean).join(", ");
    return this.ask(
      t,
      span,
      { room, question: "What kind of work used the most?", answer: workSays(span, Date.now()) },
      v_flex()
        .gap(distance.near)
        .child(this.label(t, heading))
        .child(
          rows
            ? barRows(t, "work", {
                room,
                label,
                value: DOLLARS,
                most: 1, // Each is a part of all of it.
                tall: TALL,
                rows: rows.map((one, i) => ({
                  name: WORK[one.id].name,
                  note: notes[i],
                  says: percent(one.share),
                  parts: [{ value: one.share, color: hue(t, "usage", 1) }],
                })),
              })
            : emptyChart(t, { room, tall: KINDS * TALL, words: "Not counted yet", floor: false }),
        )
        .children(
          next
            ? [
                div()
                  .pt(distance.next)
                  .text_size(TEXT)
                  .line_height(`${LINE}px`)
                  .map(textStyle.label)
                  .text_color(t.foreground)
                  .child(pretty(next)),
              ]
            : [],
        ),
    );
  }

  normal(t, span, { room }) {
    const isMonth = span.days.length > WEEK,
      isNarrow = room < 560,
      NAME = 108,
      VALUE = 60,
      SAYS = isNarrow ? 0 : 176,
      line = room - NAME - VALUE - SAYS - (SAYS ? 2 : 1) * distance.groups,
      spacer = () => div().w(distance.groups).flex_none();
    const row = (it) => {
      const { name, says, tip } = NORMAL[it.id],
        isOff = it.stands === "more" || it.stands === "less",
        than = mostWeeks(it);
      return h_flex()
        .id(`normal-${it.id}`)
        .h(26)
        .items_center()
        .text_size(TEXT)
        .child(
          div()
            .w(NAME)
            .flex_none()
            .text_color(t.foreground)
            .child(name)
            .map(tipOn(t, `normal-${it.id}-name`, isNarrow ? { title: `Most weeks: ${than}`, under: tip } : tip)),
        )
        .child(
          h_flex()
            .w(VALUE)
            .flex_none()
            .justify_end()
            .text_color(isOff ? t.foreground : t.muted)
            .child(figures(it.value === null ? "" : says(it.value), TEXT)),
        )
        .child(spacer())
        .child(
          isNarrow && !it.usual // An empty line would only say that there's nothing, and not why.
            ? h_flex()
                .flex_1()
                .justify_end()
                .whitespace_nowrap()
                .text_color(t.dim)
                .child(textPx(than, TEXT) > line ? mostWeeks(it, true) : than)
            : usualLine(t, { room: line, value: it.value, usual: it.usual, stands: it.stands }),
        )
        .children(SAYS ? [spacer(), div().w(SAYS).flex_none().whitespace_nowrap().text_color(t.dim).child(than)] : []);
    };
    return this.ask(
      t,
      span,
      { room, question: `Are the ${lastDays(span)} normal?`, answer: once(span, "normal", () => normalSays(span)) },
      v_flex()
        .children(
          SAYS || isMonth
            ? [
                h_flex()
                  .justify_between()
                  .pb(distance.near) // As far over its rows as the names over the lists below.
                  .child(
                    // Over the numbers, which is what it says.
                    h_flex()
                      .w(NAME + VALUE)
                      .justify_end()
                      .child(this.label(t, isMonth ? "A week on average" : " ")),
                  )
                  .children(SAYS ? [div().w(SAYS).child(this.label(t, "Most weeks"))] : []),
              ]
            : [],
        )
        .children(span.normal.map(row)),
    );
  }

  usage(t, span, size) {
    const { room, stacked } = size,
      { plot, slots, list: listRoom } = this.sizes(span, size),
      tall = size.tall ? 210 : 150,
      { usage } = span,
      its = effortIn(usage), // It's a few sums, and a word to HQ can have a project in another lane by now.
      hasSplit = Boolean(its) || (usage.projects?.filter(({ name }) => name).length ?? 0) > 1,
      split = hasSplit ? this.split : "who",
      answer = once(span, `usage ${split}`, () => usageSays(span, split)),
      question = split === "project" ? "Which projects used the most?" : "Which days used the most?";
    if (usage.waits)
      return this.ask(
        t,
        span,
        { room, question, answer },
        this.days(t, span, slots, waitingColumns(t, { room: plot, tall, slots }), div()),
      );
    const end = hasSplit ? this.splitBy(t, split) : null;
    if (its && split === "project")
      return this.ask(
        t,
        span,
        { room, within: size.wide, question, answer: effortSays(its, span), end },
        effortDrawn(t, its, span, {
          room,
          chart: size.wide,
          list: listRoom,
          apart: LIST_GAP,
          stacked,
          low: stacked ? 0 : tall + AXIS,
        }),
      );
    const { parts, most, tops } = once(span, `parts ${split} ${hue(t, "usage")}`, () => {
      const parts = usageParts(usage, split).map((part, k) => ({ ...part, color: hue(t, "usage", k) })),
        all = totalsOf(parts, span.days);
      return { parts, most: Math.max(...all), tops: all.map((n) => (n ? usd(n) : "")) };
    });
    const chart = most
      ? dayColumns(t, "usage-days", { room: plot, tall, slots, parts, tops, most, pointed: this.pointed })
      : emptyChart(t, { room: plot, tall, words: "Nothing used" });
    const names = most ? partNames(t, { room: NAMES - distance.next, tall, parts, most }) : div();
    // As tall as the longer of its two lists, so the switch moves nothing under it.
    const tallest = Math.max(
      usage.sessions.length + (usage.others.many ? 1 : 0),
      usage.projects.length > 1 ? usage.projects.length : 0,
    );
    const by = (says, rows) =>
      v_flex()
        .w(listRoom)
        .min_h(16 + distance.near + tallest * 26)
        .gap(distance.near)
        .child(this.label(t, says))
        .child(
          barRows(t, "usage-by", {
            room: listRoom,
            label: WHO,
            value: DOLLARS,
            most: Math.max(...rows.filter(({ isQuiet }) => !isQuiet).map(({ parts }) => parts[0].value)),
            tall: 26,
            rows,
          }),
        );
    const shipped = split === "project" && span.ships ? span.ships.shipped.reduce((all, n) => all + n, 0) : 0;
    const list = shipped
      ? () => {
          const rows = usage.projects.filter(({ name }) => name),
            rest = shipped - rows.reduce((all, one) => all + one.shipped, 0);
          return by("Shipped there", [
            ...rows.map((one) => ({
              name: one.name,
              says: thousands(one.shipped),
              parts: [{ value: one.shipped, color: hue(t, "shipped", 1) }],
            })),
            ...(rest ? [{ name: "Other", says: thousands(rest), isQuiet: true, parts: [] }] : []),
          ]);
        }
      : () =>
          by(`Sessions that used the most in the ${lastDays(span)}`, [
            ...usage.sessions.map((one) => ({
              name: called(one.name),
              where: one.where,
              note: one.chats && count(one.chats.length, "chat"),
              says: usd(one.dollars),
              parts: [{ value: one.dollars, color: hue(t, "usage", 1) }],
              opens: one.chats && ((row) => this.withChats(t, span, one, row)),
            })),
            ...(usage.others.many
              ? [
                  {
                    name: usage.others.many === 1 ? "1 other" : `${thousands(usage.others.many)} others`,
                    says: usd(usage.others.dollars),
                    isQuiet: true,
                    parts: [],
                  },
                ]
              : []),
          ]);
    return this.ask(
      t,
      span,
      { room, within: size.wide, question, answer, end, read: (i) => usageOn(span, split, i) },
      this.beside(size, this.days(t, span, slots, chart, names), usage.sessions.length ? list() : null),
    );
  }

  // A row that stands for several chats, with the card that has each of them.
  withChats(t, span, one, row) {
    const id = cardOf(one);
    return this.cards.card(
      id,
      t,
      row
        .mx(-distance.side)
        .px(distance.side)
        .rounded(6)
        .map(lights(t, id, { radius: 6 })),
      () => chatsCard(t, span, one),
      { width: CHATS },
    );
  }

  splitBy(t, split) {
    const label = this.view === "models" ? "All" : "Who";
    return {
      px: switchPx([label, "Project"]),
      of: switcher(
        "analytics-split",
        [
          { id: "who", label },
          { id: "project", label: "Project" },
        ],
        split,
        t,
        (id, cx) => {
          this.cards.reset();
          this.split = id;
          localStorage.setItem("analytics.split", id);
          cx.notify();
        },
      ),
    };
  }

  faster(t, span, size) {
    const { room } = size,
      { plot, slots, list } = this.sizes(span, size),
      tall = size.tall ? 240 : 170,
      { ships } = span;
    const days = once(span, "dots", () => {
      const mids = middles(ships);
      return ships.days.map((all, i) => ({
        shares: all.map((minutes) => onLog(minutes, FROM, TO)),
        middle: mids[i] === null ? null : onLog(mids[i], FROM, TO),
      }));
    });
    const has = days.some(({ shares }) => shares.length),
      chart = has
        ? dayDots(t, "faster-days", {
            room: plot,
            tall,
            slots,
            days,
            ticks: TICKS,
            color: hue(t, "shipped", 1),
            pointed: this.pointed,
            picked: this.picked,
            onPick: (at, cx) => cx.spawn((cx) => this.pick(at, cx)),
            near: this.near,
            onNear: (at, cx) => {
              if (at?.day === this.near?.day && at?.nth === this.near?.nth) return;
              this.near = at;
              this.redraw("faster", cx);
            },
          })
        : emptyChart(t, { room: plot, tall, words: "Nothing shipped with a known start" });
    return this.ask(
      t,
      span,
      {
        room,
        within: size.wide,
        question: "Is it getting faster to ship?",
        answer: once(span, "faster", () => fasterSays(span)),
        read: (i) => fasterOn(span, i),
      },
      this.beside(
        size,
        this.days(
          t,
          span,
          slots,
          chart,
          has ? tickNames(t, { room: NAMES - distance.next, tall, ticks: TICKS }) : div(),
        ),
        this.picked
          ? this.one(t, list, this.picked.it, ships.slowest)
          : ships.slowest.length
            ? this.list(
                t,
                "slowest",
                list,
                `The slowest in the ${lastDays(span)}`,
                ships.slowest.map(({ title, minutes, slow, day, nth }) => ({
                  name: title,
                  minutes,
                  says: slowSays(slow),
                  press: (cx) => cx.spawn((cx) => this.pick({ day, nth }, cx)),
                })),
              )
            : null,
      ),
    );
  }
  list(t, id, room, name, all) {
    const row = (it, i) =>
      h_flex()
        .id(`${id}-${i}`)
        .h(rowTall(it.says))
        .gap(distance.blocks)
        .items_start()
        .text_size(TEXT)
        .when(Boolean(it.press), (el) =>
          el.map(lightsWords(t, `${id}-${i}`, { x: distance.side, y: 0 })).on_click((_e, cx) => it.press(cx)),
        )
        .pt(distance.near) // After its highlight, which has a top of its own and would put a row that's pressed higher than the rest.
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .child(
              div()
                .truncate()
                .line_height(WORDS_TALL)
                .map(textStyle.name)
                .text_color(t.foreground)
                .child(it.name)
                .map(tipOn(t, `${id}-${i}-name`, it.name, { cut: TEXT })),
            )
            .children(
              it.says
                ? [
                    h_flex()
                      .gap(distance.icon)
                      .text_size(SMALL)
                      .text_color(it.isOpen ? t.muted : t.dim)
                      .children(it.isOpen ? [div().size(6).flex_none().rounded_full().bg(t.needs_words)] : [])
                      .child(div().flex_1().min_w(0).truncate().line_height(SMALL_TALL).child(it.says)),
                  ]
                : [],
            ),
        )
        .child(
          h_flex()
            .flex_none()
            .line_height(WORDS_TALL)
            .text_color(t.muted)
            .child(figures(mins(it.minutes), TEXT)),
        );
    return v_flex()
      .w(room)
      .flex_none()
      .gap(distance.near)
      .child(this.label(t, name))
      .child(v_flex().children(all.map(row)));
  }

  // One thing from asked to live, in place of the list beside the dots, so nothing moves: `instead` are that list's rows, each with its room kept,
  // since heights added up here come out a pixel or two off at some zooms. Its bars share one time line, each from where the last ended.
  one(t, room, it, instead) {
    const color = COLORS(t);
    const kept = v_flex()
      .flex_none()
      .gap(distance.near)
      .child(div().h(16))
      .child(v_flex().children(instead.map((one) => div().h(rowTall(slowSays(one.slow))))));
    const shown = v_flex()
      .flex_1()
      .min_w(0)
      .child(
        h_flex()
          .h(16)
          .justify_between()
          .items_center()
          .child(this.label(t, "Where its time went"))
          .child(
            div()
              .my((16 - ROW) / 2)
              .mr((ICON - ROW) / 2)
              .child(
                iconButton(
                  "thing-close",
                  "mods/tc-docs/x.svg",
                  true,
                  t,
                  (cx) => this.unpick(cx),
                  "Back to the slowest",
                ),
              ),
          ),
      )
      .child(
        div()
          .pt(distance.next)
          .truncate()
          .text_size(TEXT)
          .line_height(WORDS_TALL)
          .text_color(t.foreground)
          .child(it.title)
          .map(tipOn(t, "thing-title", it.title, { cut: TEXT })),
      )
      .child(
        div()
          .pb(distance.next)
          .truncate()
          .text_size(SMALL)
          .line_height(SMALL_TALL)
          .text_color(t.dim)
          .child(`${whenSays(it)}, ${mins(it.minutes)} in all`),
      )
      .child(
        barRows(t, "thing", {
          room,
          label: 124,
          value: 52,
          most: it.minutes,
          tall: 26,
          rows: lineOf(it).map(({ name, kind, from, value }) => ({
            name,
            says: mins(value),
            from,
            parts: [{ value, color: color[kind] }],
          })),
        }),
      );
    return h_flex().w(room).flex_none().items_start().child(kept).child(shown);
  }

  longest(t, span, { room }) {
    const color = COLORS(t),
      rows = span.steps ? stepsIn(span) : [];
    return this.ask(
      t,
      span,
      { room, question: "What takes the longest?", answer: once(span, "longest", () => longestSays(span)) },
      rows.length
        ? barRows(t, "longest", {
            room,
            label: 132,
            value: 52,
            most: Math.max(...rows.flatMap(({ value, usual }) => [value, usual ?? 0])),
            tall: 28,
            thick: 12,
            rows: rows.map(({ id, value, usual }) => ({
              name: STEPS[id].name,
              says: mins(value),
              usual,
              parts: [{ value, color: color[STEPS[id].kind] }],
            })),
          })
        : emptyChart(t, {
            room,
            tall: 60,
            words: span.steps ? "Under a minute each" : "It takes three with every time known",
            floor: false,
          }),
    );
  }

  waits(t, span, size) {
    const { room } = size,
      { plot, slots, list } = this.sizes(span, size),
      { rows, longest } = span.waits,
      cell = size.tall ? 26 : 18,
      tall = rows.length * cell - 2;
    const chart = dayCells(t, "waits-days", {
      room: plot,
      tall,
      slots,
      rows,
      most: Math.max(LEAST_CELL, ...rows.flat()),
      color: hue(t, "you", 0),
      pointed: this.pointed,
    });
    const hours = v_flex()
      .w(NAMES - distance.next)
      .flex_none()
      .children(
        hourNames(rows.length).map((name, i) =>
          div()
            .h(cell)
            .line_height(`${cell - 2}px`)
            .text_size(SMALL)
            .text_color(t.dim)
            .child(i % 2 ? "" : name),
        ),
      );
    return this.ask(
      t,
      span,
      {
        room,
        within: size.wide,
        question: "When do agents wait for you?",
        answer: once(span, "waits", () => waitsSay(span)),
        read: (i) => waitsOn(span, i),
      },
      this.beside(
        size,
        this.days(t, span, slots, chart, hours),
        longest.length
          ? this.list(
              t,
              "waited",
              list,
              `The longest waits in the ${lastDays(span)}`,
              waitsIn(span, (one) => (one.isSession ? called(one.name) : one.name)).map((one) => ({
                name: one.name,
                minutes: one.minutes,
                says: one.began,
                // The one thing on the page that still needs you, so it's marked as that is everywhere, and goes to where you answer.
                ...(one.isOpen && {
                  isOpen: true,
                  says: one.began ? `Still waiting, since ${one.began}` : "Still waiting",
                  press: () => pressPage("home"),
                }),
              })),
            )
          : null,
      ),
    );
  }
}

// By who it is and not by its place in the list, since two can change places while one's card is up.
const cardOf = ({ name, where = "" }) => `who-${name}-${where}`;
function chatsCard(t, span, { name, where, dollars, chats }) {
  return new CardParts({
    top: v_flex()
      .gap(distance.set)
      .pb(distance.near) // So what it is stands apart from its list.
      .child(
        h_flex()
          .items_start()
          .gap(distance.blocks)
          .child(
            div()
              .flex_1()
              .min_w(0)
              .map(textStyle.emphasis)
              .child(pretty(called(name))),
          )
          .child(
            div()
              .flex_none()
              .child(figures(usd(dollars), TEXT)),
          ),
      )
      .child(
        div()
          .text_color(t.muted)
          .child(pretty(`${count(chats.length, "chat")}${where ? ` in ${where}` : ""}, by when each began`)),
      ),
    body: chats.map(({ at, dollars }) => {
      const { day, time } = beganOn(at, span);
      return h_flex()
        .gap(distance.next)
        .child(div().text_color(t.foreground).child(day))
        .child(div().flex_1().text_color(t.dim).child(time))
        .child(
          div()
            .flex_none()
            .text_color(t.muted)
            .child(figures(usd(dollars), TEXT)),
        );
    }),
    gap: 3,
  });
}
